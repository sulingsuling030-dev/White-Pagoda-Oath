// ============================================================
// scripts/verify-appearance.mjs — 时间系统 / 历法 / 角色出现判定 断言网
//
// 守的是什么：
//   角色作息表是「内容作者写规则、引擎按规则判人在哪」的契约。这类契约
//   最典型的失效方式是**静默**：跨午夜算错 → 他半夜出现在不该在的地方；
//   特异度裁决写反 → 「剧情推进后」的规则永远赢不了；absent 与未配置
//   分不开 → 内容作者以为写了「他不在」结果他还在老地方。全部零报错。
//
// 为什么是「已知答案样本」而不是「不报错」：
//   只断言「函数跑完了没抛异常」，那实现返回什么都能过。下面每一条都是
//   given → expected 的字面量对照。
//
// 为什么期望值写死字面量、不从被测模块 import：
//   第 2 批踩过的坑 —— 断言跟着实现走，实现被改坏时断言也跟着变绿。
//
// 用法：node --experimental-strip-types scripts/verify-appearance.mjs
//   （失败条数 > 0 时 exit 1；已接进 npm test 与 build-with-log.mjs [1.5]）
// ============================================================

import {
    weekdayOf, seasonOf, monthOf, dayOfMonthOf, absDayOf, isHourInRange,
    DAYS_PER_MONTH, MONTHS_PER_YEAR, SEASON_COUNT,
} from '../engine/time.ts';
import {
    isFestivalActive, activeFestivalIdsOf, seasonIdOf, festivalById,
} from '../engine/calendar.ts';
import {
    isWhenSatisfied, whenSpecificity, pickRuleIndex, resolveCharacterLocation,
    APPEARANCE_SOURCES, weekdayNameOf,
} from '../engine/appearance.ts';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
    if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { fail++; console.log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

// ---------------------------------------------------------------
// 锚定：全部写死字面量
// ---------------------------------------------------------------
const SOURCE_LITERAL = ['forced', 'rule', 'fallback'];
const SEASONS = [
    { id: 'COLD_AWAKEN', name: '寒醒' },
    { id: 'GREEN_TIDE', name: '绿潮' },
    { id: 'LONG_ASH', name: '长烬' },
    { id: 'DEEP_WHITE', name: '深白' },
];

const mkCalendar = (festivals = [], schedules = {}) => ({
    seasons: SEASONS, festivals, schedules,
});

const mkCtx = (over = {}) => ({
    day: 12, hour: 14,
    weekday: 5,
    season: 'DEEP_WHITE',
    activeFestivalIds: [],
    flags: {},
    completedEventIds: [],
    calendar: mkCalendar(),
    ...over,
});

// ---------------------------------------------------------------
console.log('\n--- 1. 曜日派生（day 从 1 起，0=曜日一） ---');
ok('day=1 → 曜日一(0)', weekdayOf(1) === 0, '实际 ' + weekdayOf(1));
ok('day=7 → 曜日七(6)', weekdayOf(7) === 6, '实际 ' + weekdayOf(7));
ok('day=8 → 回到曜日一(0)', weekdayOf(8) === 0, '实际 ' + weekdayOf(8));
ok('day=0 不返回负数（取模负数是经典 bug）', weekdayOf(0) >= 0 && weekdayOf(0) <= 6, '实际 ' + weekdayOf(0));
ok('day=-6 不返回负数', weekdayOf(-6) >= 0 && weekdayOf(-6) <= 6, '实际 ' + weekdayOf(-6));
ok('曜日中文名 = 曜日一..曜日七', [0, 1, 2, 3, 4, 5, 6].map(weekdayNameOf).join('')
    === '曜日一曜日二曜日三曜日四曜日五曜日六曜日七',
    [0, 1, 2, 3, 4, 5, 6].map(weekdayNameOf).join('/'));

console.log('\n--- 2. 季节派生（4 季 × 30 天） ---');
ok('SEASON_COUNT 锚定 = 4', SEASON_COUNT === 4, '实际 ' + SEASON_COUNT);
ok('DAYS_PER_MONTH 锚定 = 30', DAYS_PER_MONTH === 30, '实际 ' + DAYS_PER_MONTH);
ok('MONTHS_PER_YEAR 锚定 = 12', MONTHS_PER_YEAR === 12, '实际 ' + MONTHS_PER_YEAR);
ok('day=1 → 第 0 季', seasonOf(1) === 0, '实际 ' + seasonOf(1));
ok('day=30 → 仍是第 0 季（第 30 天是这一季最后一天）', seasonOf(30) === 0, '实际 ' + seasonOf(30));
ok('day=31 → 第 1 季', seasonOf(31) === 1, '实际 ' + seasonOf(31));
ok('day=121 → 轮回回第 0 季', seasonOf(121) === 0, '实际 ' + seasonOf(121));
ok('day=0 不返回负数', seasonOf(0) >= 0 && seasonOf(0) <= 3, '实际 ' + seasonOf(0));

console.log('\n--- 3. 月 / 日派生 ---');
ok('day=1 → 1 月 1 日', monthOf(1) === 1 && dayOfMonthOf(1) === 1);
ok('day=30 → 1 月 30 日（月长 30）', monthOf(30) === 1 && dayOfMonthOf(30) === 30,
    monthOf(30) + '/' + dayOfMonthOf(30));
ok('day=31 → 2 月 1 日', monthOf(31) === 2 && dayOfMonthOf(31) === 1,
    monthOf(31) + '/' + dayOfMonthOf(31));
ok('absDayOf(1,1) = 0', absDayOf(1, 1) === 0);
ok('absDayOf(1,30) = 29', absDayOf(1, 30) === 29);
ok('absDayOf(3,15) = 74', absDayOf(3, 15) === 74, '实际 ' + absDayOf(3, 15));

console.log('\n--- 4. isHourInRange：语义原样取自 MapScreen，含跨午夜与全天 ---');
ok('普通区间 [8,18)：hour=8 ✓', isHourInRange(8, 8, 18) === true);
ok('普通区间 [8,18)：hour=18 ✗（右开）', isHourInRange(18, 8, 18) === false);
ok('普通区间 [8,18)：hour=12 ✓', isHourInRange(12, 8, 18) === true);
ok('跨午夜 from=22,to=2：hour=23 ✓', isHourInRange(23, 22, 2) === true);
ok('跨午夜 from=22,to=2：hour=1 ✓', isHourInRange(1, 22, 2) === true);
ok('跨午夜 from=22,to=2：hour=2 ✗（右开）', isHourInRange(2, 22, 2) === false);
ok('跨午夜 from=22,to=2：hour=12 ✗', isHourInRange(12, 22, 2) === false);
ok('open===close 时恒真（全天开放）', isHourInRange(0, 0, 0) === true && isHourInRange(23, 0, 0) === true);

console.log('\n--- 5. 节日：跨月连办 ---');
{
    const f = { id: 'F1', name: '跨月节', month: 1, day: 30, durationDays: 3 };
    ok('起始日 day=30 ✓', isFestivalActive(f, 30) === true);
    ok('第 2 天 day=31（2 月 1 日）✓', isFestivalActive(f, 31) === true);
    ok('第 3 天 day=32（2 月 2 日）✓', isFestivalActive(f, 32) === true);
    ok('第 4 天 day=33 ✗', isFestivalActive(f, 33) === false);
    ok('前一日 day=29 ✗', isFestivalActive(f, 29) === false);
    // 第 1 天 = 1 月 1 日，所以「3 月 15 日」= 年内第 74 天序号 = 游戏第 75 天
    const f1 = { id: 'WHITE_TOWER_DAY', name: '白塔纪念日', month: 3, day: 15, durationDays: 1 };
    ok('单日节日：第 75 天（3 月 15 日）✓', isFestivalActive(f1, 75) === true);
    ok('单日节日：第 76 天 ✗', isFestivalActive(f1, 76) === false);
    ok('未写 durationDays 时按 1 天', isFestivalActive({ id: 'X', month: 3, day: 15 }, 75) === true);
    const cal = mkCalendar([f1]);
    ok('activeFestivalIdsOf 命中时返回 id', activeFestivalIdsOf(cal, 75).join() === 'WHITE_TOWER_DAY');
    ok('activeFestivalIdsOf 未命中返回空', activeFestivalIdsOf(cal, 76).length === 0);
    ok('festivalById 能按 id 找到', festivalById(cal, 'WHITE_TOWER_DAY')?.name === '白塔纪念日');
}

console.log('\n--- 6. 季节 id 解析 ---');
{
    const cal = mkCalendar();
    ok('day=1 → COLD_AWAKEN', seasonIdOf(cal, 1) === 'COLD_AWAKEN', seasonIdOf(cal, 1));
    ok('day=31 → GREEN_TIDE', seasonIdOf(cal, 31) === 'GREEN_TIDE', seasonIdOf(cal, 31));
    ok('day=61 → LONG_ASH', seasonIdOf(cal, 61) === 'LONG_ASH', seasonIdOf(cal, 61));
    ok('day=91 → DEEP_WHITE（第 91-120 天）', seasonIdOf(cal, 91) === 'DEEP_WHITE', seasonIdOf(cal, 91));
    ok('seasons 缺项时返回空串而非 undefined', seasonIdOf({ seasons: [], festivals: [] }, 1) === '');
}

console.log('\n--- 7. when 判定与特异度 ---');
{
    const ctx = mkCtx({ day: 12, hour: 14, weekday: 5, season: 'DEEP_WHITE' });
    ok('when 不填 → 常驻命中', isWhenSatisfied(undefined, ctx) === true);
    ok('when 不填 → 特异度 0', whenSpecificity(undefined) === 0);
    ok('空 when 对象 → 命中且特异度 0', isWhenSatisfied({}, ctx) === true && whenSpecificity({}) === 0);
    ok('时间段命中', isWhenSatisfied({ fromHour: 8, toHour: 18 }, ctx) === true);
    ok('时间段不命中', isWhenSatisfied({ fromHour: 18, toHour: 22 }, ctx) === false);
    ok('weekdays 命中', isWhenSatisfied({ weekdays: [0, 5] }, ctx) === true);
    ok('weekdays 不命中', isWhenSatisfied({ weekdays: [0, 1] }, ctx) === false);
    ok('season 命中', isWhenSatisfied({ season: 'DEEP_WHITE' }, ctx) === true);
    ok('season 不命中', isWhenSatisfied({ season: 'COLD_AWAKEN' }, ctx) === false);
    ok('festivalId 命中（ctx 里 activeFestivalIds 有）',
        isWhenSatisfied({ festivalId: 'F1' }, mkCtx({ activeFestivalIds: ['F1'] })) === true);
    ok('festivalId 不命中', isWhenSatisfied({ festivalId: 'F1' }, ctx) === false);
    ok('eventsCompleted 要求全部完成',
        isWhenSatisfied({ eventsCompleted: ['MEET_JULIAN'] }, mkCtx({ completedEventIds: ['MEET_JULIAN'] })) === true);
    ok('eventsCompleted 缺一个就不成立',
        isWhenSatisfied({ eventsCompleted: ['MEET_JULIAN', 'X'] }, mkCtx({ completedEventIds: ['MEET_JULIAN'] })) === false);
    ok('flags 按值比对', isWhenSatisfied({ flags: { a: true } }, mkCtx({ flags: { a: true } })) === true);
    ok('flags 值不符不成立', isWhenSatisfied({ flags: { a: true } }, mkCtx({ flags: { a: false } })) === false);
    ok('minDay 满足', isWhenSatisfied({ minDay: 10 }, ctx) === true);
    ok('minDay 不满足', isWhenSatisfied({ minDay: 20 }, ctx) === false);
    ok('多维度必须全部成立（有一个不成立即失败）',
        isWhenSatisfied({ fromHour: 8, toHour: 18, weekdays: [0] }, ctx) === false);
    ok('特异度 = 填了几个维度', whenSpecificity({ fromHour: 8, toHour: 18, weekdays: [5] }) === 3,
        '实际 ' + whenSpecificity({ fromHour: 8, toHour: 18, weekdays: [5] }));
    ok('多个维度命中 → 成立',
        isWhenSatisfied({ fromHour: 8, toHour: 18, weekdays: [5] }, ctx) === true);
}

console.log('\n--- 8. 规则裁决：越具体越优先，同样具体则靠后的赢 ---');
{
    const ctx = mkCtx({ day: 12, hour: 14, weekday: 5 });
    const twoPlain = [{ locationId: 'GARDEN' }, { locationId: 'MEDICAL_CENTER' }];
    ok('两条都常驻命中（特异度相同）→ 取靠后的那条', pickRuleIndex(twoPlain, ctx) === 1,
        '实际 ' + pickRuleIndex(twoPlain, ctx));

    const specWins = [
        { locationId: 'GARDEN' },
        { locationId: 'MEDICAL_CENTER', when: { fromHour: 8, toHour: 18 } },
    ];
    ok('第 2 条更具体 → 它赢', pickRuleIndex(specWins, ctx) === 1);

    const specWinsReverse = [
        { locationId: 'MEDICAL_CENTER', when: { fromHour: 8, toHour: 18 } },
        { locationId: 'GARDEN' },
    ];
    ok('第 1 条更具体 → 靠后但更不具体的赢不了', pickRuleIndex(specWinsReverse, ctx) === 0);

    const noneHit = [{ locationId: 'GARDEN', when: { fromHour: 0, toHour: 6 } }];
    ok('都不命中 → -1', pickRuleIndex(noneHit, ctx) === -1);
    ok('空规则表 → -1', pickRuleIndex([], ctx) === -1);

    // 用户要的用法：「剧情推进后」的规则放最下面
    const bondRules = [
        { locationId: 'GARDEN', when: { fromHour: 8, toHour: 18 } },
        { locationId: 'DORM', when: { eventsCompleted: ['MEET_JULIAN'], fromHour: 20, toHour: 23 } },
        { locationId: 'DORM', when: { eventsCompleted: ['MEET_JULIAN'], fromHour: 20, toHour: 23, weekdays: [5] } },
    ];
    const bonded = mkCtx({ day: 12, hour: 21, weekday: 5, completedEventIds: ['MEET_JULIAN'] });
    ok('夜里 + 已完成羁绊 → 命中最后一条（最具体的那条）', pickRuleIndex(bondRules, bonded) === 2,
        '实际 ' + pickRuleIndex(bondRules, bonded));
    const notBonded = mkCtx({ day: 12, hour: 21, weekday: 5, completedEventIds: [] });
    ok('没完成羁绊 → 羁绊规则不成立，一条都不命中', pickRuleIndex(bondRules, notBonded) === -1);
}

console.log('\n--- 9. resolveCharacterLocation：四种结果必须能区分 ---');
{
    const JULIAN = { id: 'JULIAN', currentLocationId: 'GARDEN' };
    const ctx = mkCtx({ day: 12, hour: 14, weekday: 5 });

    // ⑥ 全不命中 → fallback
    const noRules = resolveCharacterLocation('JULIAN', JULIAN, ctx);
    ok('没配规则 → source=fallback', noRules.source === 'fallback', noRules.source);
    ok('没配规则 → locationId = 档案里的默认位置', noRules.locationId === 'GARDEN', String(noRules.locationId));
    ok('没配规则 → ruleIndex = -1', noRules.ruleIndex === -1);
    ok('没配规则 → absent = false', noRules.absent === false);

    // ⑦ 命中 absent
    const calAbsent = mkCalendar([], { JULIAN: [{ absent: true, when: { fromHour: 22, toHour: 2 } }] });
    const night = mkCtx({ day: 12, hour: 23, calendar: calAbsent });
    const absentRes = resolveCharacterLocation('JULIAN', JULIAN, night);
    ok('命中 absent → locationId = null', absentRes.locationId === null, String(absentRes.locationId));
    ok('命中 absent → absent = true', absentRes.absent === true);
    ok('命中 absent → source = rule（不是 fallback！）', absentRes.source === 'rule', absentRes.source);
    ok('命中 absent → ruleIndex = 0', absentRes.ruleIndex === 0);
    // 与 ⑥ 的可区分性（这是「返回值不能用裸 null」的全部理由）：
    // 构造一个「默认位置也是 null」的角色，两种情形 locationId 都是 null，
    // 唯一能区分的就只剩 absent + source —— 裸 null 会把这两种彻底混为一谈。
    // 注意这里用「没有配任何作息」的 ctx —— 否则会命中 absent 规则，就不是 fallback 了
    const noDefault = resolveCharacterLocation('JULIAN', { id: 'JULIAN', currentLocationId: null }, ctx);
    ok('fallback 到「没有默认位置」的角色 → locationId 也是 null', noDefault.locationId === null);
    ok('两者 locationId 都是 null，只能靠 absent+source 区分（裸 null 会混为一谈）',
        noDefault.absent === false && noDefault.source === 'fallback'
        && absentRes.absent === true && absentRes.source === 'rule');

    // 命中普通规则
    const calRule = mkCalendar([], { JULIAN: [{ locationId: 'MEDICAL_CENTER', when: { fromHour: 8, toHour: 18 } }] });
    const hit = resolveCharacterLocation('JULIAN', JULIAN, mkCtx({ hour: 14, calendar: calRule }));
    ok('命中规则 → source=rule', hit.source === 'rule');
    ok('命中规则 → locationId 来自规则（盖掉默认位置）', hit.locationId === 'MEDICAL_CENTER', String(hit.locationId));
    ok('命中规则 → absent=false', hit.absent === false);

    // 不在配置表里的角色
    const other = resolveCharacterLocation('NOBODY', JULIAN, mkCtx({ calendar: calRule }));
    ok('没配过作息的角色 → fallback 到默认位置', other.source === 'fallback' && other.locationId === 'GARDEN');

    // 规则命中但没写 locationId 也没写 absent
    const calBare = mkCalendar([], { JULIAN: [{ when: { fromHour: 8, toHour: 18 } }] });
    const bare = resolveCharacterLocation('JULIAN', JULIAN, mkCtx({ hour: 14, calendar: calBare }));
    ok('规则既无 locationId 也无 absent → locationId=null 但 absent=false（判定命中了，只是没说在哪）',
        bare.locationId === null && bare.absent === false && bare.source === 'rule');
}

console.log('\n--- 10. 契约锚定（改了必须红） ---');
ok('source 枚举 = [forced, rule, fallback]（顺序即优先级，forced 位先占好待剧情接入）',
    JSON.stringify(APPEARANCE_SOURCES) === JSON.stringify(SOURCE_LITERAL),
    JSON.stringify(APPEARANCE_SOURCES));

console.log(`\n===== verify-appearance 结果：${pass} 通过 / ${fail} 失败 =====`);
if (fail > 0) {
    console.log('✘ 时间/历法/出现判定断言失败 —— 作息表可能静默失效，禁止放行本次构建。');
    process.exit(1);
}
console.log('✔ 时间系统 / 历法 / 角色出现判定断言全部通过');
