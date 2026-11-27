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
    isFestivalActive, activeFestivalIdsOf, seasonIdOf, festivalById, festivalDuration,
} from '../engine/calendar.ts';
import {
    isWhenSatisfied, whenSpecificity, pickRuleIndex, resolveCharacterLocation,
    APPEARANCE_SOURCES, weekdayNameOf, buildAppearanceContext,
} from '../engine/appearance.ts';
import {
    patchRuleFields, patchWhenFields, clearWhenKey, clearWhen, setRuleAbsent, setRuleLocation,
    appendRule, removeRuleAt, duplicateRuleAt, moveRule,
    whenChipsOf, addableWhenKeys, ruleSummaryOf, previewAppearance,
} from '../editor/appearanceForm.ts';
import {
    renameSeason, addFestival, patchFestivalFields, patchFestivalDate,
    removeFestival, festivalReferrersOf, festivalProblemsOf,
} from '../editor/calendarForm.ts';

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

console.log('\n--- 5b. durationDays 下界：0 / 负数必须钳到 ≥1 ---');
{
    // 为什么单列一节（P4-1）：durationDays=0 或负数时若不做下界钳制，
    // 节日会**永远不命中**且零报错 —— 内容作者只会看到「这个节日没反应」，
    // 查不到原因。这是本项目一直在堵的静默失效形态。
    ok('festivalDuration(durationDays=0) 钳到 1',
        festivalDuration({ id: 'A', name: 'x', month: 3, day: 15, durationDays: 0 }) === 1,
        '实际 ' + festivalDuration({ id: 'A', name: 'x', month: 3, day: 15, durationDays: 0 }));
    ok('festivalDuration(durationDays=-3) 钳到 1',
        festivalDuration({ id: 'A', name: 'x', month: 3, day: 15, durationDays: -3 }) === 1,
        '实际 ' + festivalDuration({ id: 'A', name: 'x', month: 3, day: 15, durationDays: -3 }));
    ok('festivalDuration(durationDays=3) 保持 3',
        festivalDuration({ id: 'A', name: 'x', month: 1, day: 30, durationDays: 3 }) === 3);
    ok('festivalDuration 未写 durationDays → 1',
        festivalDuration({ id: 'A', name: 'x', month: 1, day: 1 }) === 1);
    // 「3 月 15 日」= 游戏第 75 天（第 1 天 = 1 月 1 日）
    const zero = { id: 'ZERO_DAYS', name: '零天节', month: 3, day: 15, durationDays: 0 };
    ok('durationDays=0 的节日：当天仍然生效（不能静默永不命中）',
        isFestivalActive(zero, 75) === true);
    ok('durationDays=0 的节日：次日不生效（按 1 天，不是无限长）',
        isFestivalActive(zero, 76) === false);
    const neg = { id: 'NEG_DAYS', name: '负天节', month: 3, day: 15, durationDays: -3 };
    ok('durationDays=-3 的节日：当天仍然生效', isFestivalActive(neg, 75) === true);
    ok('durationDays=-3 的节日：次日不生效', isFestivalActive(neg, 76) === false);
    ok('activeFestivalIdsOf 也能列出 durationDays=0 的节日',
        activeFestivalIdsOf(mkCalendar([zero]), 75).join() === 'ZERO_DAYS');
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

console.log('\n--- 10. 作息表单：未建模字段不许被抹掉 ---');
{
    // 与 verify-locationform 同一条铁律：表单改一处，绝不能把「编辑器还没建模」
    // 的字段在保存时抹掉。这里 zzzProbe 模拟用户手写 / 将来新加的字段。
    const KEEP_ON_RULE = ['zzzProbe', 'label', 'note'];
    const mkSchedules = () => ({
        JULIAN: [{
            locationId: 'GARDEN',
            when: { fromHour: 8, toHour: 18 },
            label: '白班',
            zzzProbe: 1,
            note: '我手写的备注',
        }, {
            absent: true,
            when: { fromHour: 22, toHour: 2 },
            zzzProbe: 2,
        }],
    });
    const keepOk = (r) => r !== undefined && r.zzzProbe === 1 && r.note === '我手写的备注';

    ok('改 label 后 zzzProbe / note 还在', (() => {
        const r = patchRuleFields(mkSchedules(), 'JULIAN', 0, { label: '改过的白班' }).JULIAN[0];
        return keepOk(r) && r.label === '改过的白班';
    })());
    ok('改 locationId 后未建模字段还在',
        keepOk(patchRuleFields(mkSchedules(), 'JULIAN', 0, { locationId: 'DORM' }).JULIAN[0]));
    ok('改 when 后未建模字段还在',
        keepOk(patchWhenFields(mkSchedules(), 'JULIAN', 0, { fromHour: 9 }).JULIAN[0]));
    ok('改 when 不清掉其它维度',
        patchWhenFields(mkSchedules(), 'JULIAN', 0, { weekdays: [5] }).JULIAN[0].when.toHour === 18);
    ok('clearWhenKey 只删指定维度，其余 + 未建模字段都在', (() => {
        const r = clearWhenKey(mkSchedules(), 'JULIAN', 0, 'fromHour').JULIAN[0];
        return r.when.toHour === 18 && r.when.fromHour === undefined && keepOk(r);
    })());
    ok('删到最后一个维度时 when 整个去掉（不留空对象）',
        (() => {
            let s = mkSchedules();
            s = clearWhenKey(s, 'JULIAN', 0, 'fromHour');
            s = clearWhenKey(s, 'JULIAN', 0, 'toHour');
            return s.JULIAN[0].when === undefined && keepOk(s.JULIAN[0]);
        })());
    ok('clearWhen 后未建模字段还在', keepOk(clearWhen(mkSchedules(), 'JULIAN', 0).JULIAN[0]));
    ok('setRuleAbsent 后未建模字段还在', (() => {
        const r = setRuleAbsent(mkSchedules(), 'JULIAN', 0, true).JULIAN[0];
        return r.absent === true && keepOk(r);
    })());
    ok('setRuleLocation 后未建模字段还在', (() => {
        const r = setRuleLocation(mkSchedules(), 'JULIAN', 0, 'DORM').JULIAN[0];
        return r.locationId === 'DORM' && r.absent === false && keepOk(r);
    })());
    ok('上移后两条的未建模字段都还在', (() => {
        const s = moveRule(mkSchedules(), 'JULIAN', 1, -1).JULIAN;
        return s[0].absent === true && s[1].locationId === 'GARDEN' && keepOk(s[1]);
    })());
    ok('下移后未建模字段都还在', (() => {
        const s = moveRule(mkSchedules(), 'JULIAN', 0, 1).JULIAN;
        return s[0].absent === true && s[1].locationId === 'GARDEN' && keepOk(s[1]);
    })());
    ok('越界移动返回原对象（不动）', moveRule(mkSchedules(), 'JULIAN', 0, -1).JULIAN[0].locationId === 'GARDEN');
    ok('复制后列表变 3 条，副本紧随原件且字段齐全', (() => {
        const s = duplicateRuleAt(mkSchedules(), 'JULIAN', 0).JULIAN;
        return s.length === 3 && s[1].locationId === 'GARDEN' && s[1].zzzProbe === 1;
    })());
    ok('删除后剩余条目的字段没被动过', (() => {
        const s = removeRuleAt(mkSchedules(), 'JULIAN', 0).JULIAN;
        return s.length === 1 && s[0].zzzProbe === 2;
    })());
    ok('追加规则不影响已有条目', (() => {
        const s = appendRule(mkSchedules(), 'JULIAN', { locationId: 'DORM' }).JULIAN;
        return s.length === 3 && s[0].zzzProbe === 1 && s[2].locationId === 'DORM';
    })());
    ok('原对象没被就地修改（纯函数）', (() => {
        const before = mkSchedules();
        patchRuleFields(before, 'JULIAN', 0, { label: 'X' });
        return before.JULIAN[0].label === '白班';
    })());
}

console.log('\n--- 11. 中文标签与预览 ---');
{
    const lookups = {
        locationName: id => ({ GARDEN: '恒温花园', DORM: '宿舍' })[id] ?? id,
        seasonName: id => ({ DEEP_WHITE: '深白', COLD_AWAKEN: '寒醒' })[id] ?? id,
        festivalName: id => ({ WHITE_TOWER_DAY: '白塔纪念日' })[id] ?? id,
        eventTitle: id => ({ MEET_JULIAN: '初见' })[id] ?? id,
    };
    ok('没写条件 → 一条 chip 都没有（空条件不占位）', whenChipsOf(undefined, lookups).length === 0);
    ok('空 when 对象 → 也没有 chip', whenChipsOf({}, lookups).length === 0);
    const chips = whenChipsOf({
        fromHour: 8, toHour: 18, weekdays: [0, 1, 2, 3, 4], season: 'DEEP_WHITE',
        festivalId: 'WHITE_TOWER_DAY', eventsCompleted: ['MEET_JULIAN'], flags: { a: true }, minDay: 3,
    }, lookups);
    ok('7 个维度全启用 → 7 行', chips.length === 7, '实际 ' + chips.length);
    ok('时间段标签', chips.find(c => c.key === 'fromHour')?.label === '时间段 08:00–18:00',
        chips.find(c => c.key === 'fromHour')?.label);
    ok('跨夜时间段带「（跨夜）」',
        whenChipsOf({ fromHour: 22, toHour: 2 }, lookups)[0].label.includes('跨夜'));
    ok('工作日标签', chips.find(c => c.key === 'weekdays')?.label === '仅在 工作日',
        chips.find(c => c.key === 'weekdays')?.label);
    ok('休沐日标签',
        whenChipsOf({ weekdays: [5, 6] }, lookups)[0].label === '仅在 休沐日');
    ok('季节标签用中文名', chips.find(c => c.key === 'season')?.label === '季节 深白');
    ok('节日标签用中文名', chips.find(c => c.key === 'festivalId')?.label === '节日 白塔纪念日');
    ok('剧情标签用标题', chips.find(c => c.key === 'eventsCompleted')?.label === '剧情 已完成【初见】');
    ok('minDay 标签', chips.find(c => c.key === 'minDay')?.label === '第 3 天起');
    ok('addableWhenKeys 只列没启用的', (() => {
        const add = addableWhenKeys({ fromHour: 8, toHour: 18 });
        return add.includes('weekdays') && !add.includes('fromHour');
    })());
    ok('全空时可添加全部 7 个维度', addableWhenKeys(undefined).length === 7);
    ok('ruleSummary：条件 + 结论', (() => {
        const s = ruleSummaryOf({ locationId: 'GARDEN', when: { fromHour: 8, toHour: 18 } }, lookups);
        return s === '时间段 08:00–18:00 → 他在【恒温花园】';
    })(), ruleSummaryOf({ locationId: 'GARDEN', when: { fromHour: 8, toHour: 18 } }, lookups));
    ok('ruleSummary：不在场', ruleSummaryOf({ absent: true }, lookups) === '任何时候 → 他不在场');

    const cal = mkCalendar([], {
        JULIAN: [
            { locationId: 'GARDEN', when: { fromHour: 8, toHour: 18 } },
            { locationId: 'DORM', when: { fromHour: 20, toHour: 23, eventsCompleted: ['MEET_JULIAN'] } },
        ],
    });
    // 第 100 天 = 第 4 季（深白），曜日 = 曜日二
    const p1 = previewAppearance('JULIAN', 'MEDICAL_CENTER', { day: 100, hour: 14 }, cal, lookups);
    ok('预览命中白班规则', p1.ok === true && p1.ruleIndex === 0 && p1.text === '他在【恒温花园】', p1.text);
    ok('预览头部含 天/时刻/曜日/季节', p1.header === '第 100 天 14:00 · 曜日二 · 深白', p1.header);
    const p2 = previewAppearance('JULIAN', 'MEDICAL_CENTER', { day: 12, hour: 21, completedEventIds: ['MEET_JULIAN'] }, cal, lookups);
    ok('夜里 + 已完成羁绊 → 命中第 2 条', p2.ok === true && p2.ruleIndex === 1, JSON.stringify(p2));
    const p3 = previewAppearance('JULIAN', 'MEDICAL_CENTER', { day: 12, hour: 3 }, cal, lookups);
    ok('凌晨无人值班 → 回落默认位置', p3.ok === false && p3.source === 'fallback' && p3.locationId === 'MEDICAL_CENTER', p3.text);
    ok('回落文案说明「用的是默认位置」', p3.text.includes('默认位置'), p3.text);
    const p4 = previewAppearance('JULIAN', 'GARDEN', { day: 12, hour: 23, completedEventIds: ['MEET_JULIAN'] },
        mkCalendar([], { JULIAN: [{ absent: true, when: { fromHour: 22, toHour: 2 } }] }), lookups);
    ok('命中不在场 → 文案说「他不在场」', p4.ok === true && p4.text.includes('他不在场'), p4.text);
}

console.log('\n--- 11b. 沙盒 hour → 预览 链路（滑块改小时，结论必须跟着变）---');
{
    // 为什么单列一节（P4-2）：沙盒面板那根时刻滑块存在的全部意义就是
    // 「拖一下就能看到谁几点在哪」。预览函数若自己另算一套（不读 clock.hour、
    // 或把 hour 写死），滑块就是个装饰 —— 而 125 条里原本没有一条盯着这条链路。
    const look = {
        locationName: id => ({ GARDEN: '恒温花园', MEDICAL_CENTER: '医疗中心', DORM: '宿舍' })[id] ?? id,
        seasonName: id => id,
        festivalName: id => id,
        eventTitle: id => id,
    };
    const rules = [
        { locationId: 'GARDEN', when: { fromHour: 8, toHour: 18 } },
        { locationId: 'MEDICAL_CENTER', when: { fromHour: 18, toHour: 22 } },
    ];
    const cal = mkCalendar([], { JULIAN: rules });
    const at = (hour) => previewAppearance('JULIAN', 'DORM', { day: 12, hour }, cal, look);

    const p08 = at(8);
    const p21 = at(21);
    const p03 = at(3);
    ok('hour=8 → 命中白班（恒温花园）', p08.ruleIndex === 0 && p08.locationId === 'GARDEN', p08.text);
    ok('hour=21 → 命中夜班（医疗中心）', p21.ruleIndex === 1 && p21.locationId === 'MEDICAL_CENTER', p21.text);
    ok('同一角色同一规则集，hour 8→21 的结论确实变了',
        p08.locationId !== p21.locationId && p08.text !== p21.text && p08.ruleIndex !== p21.ruleIndex);
    ok('hour=3 → 都不命中，回落默认位置（宿舍）',
        p03.source === 'fallback' && p03.locationId === 'DORM' && p03.ruleIndex === -1, p03.text);

    // 再往下一层：预览函数不能自己另算一套，必须走引擎同一个 pickRuleIndex
    const ctx8 = buildAppearanceContext({ day: 12, hour: 8, calendar: cal });
    const ctx21 = buildAppearanceContext({ day: 12, hour: 21, calendar: cal });
    ok('引擎层同样：hour 变了 pickRuleIndex 就变',
        pickRuleIndex(rules, ctx8) === 0 && pickRuleIndex(rules, ctx21) === 1,
        pickRuleIndex(rules, ctx8) + ' / ' + pickRuleIndex(rules, ctx21));
    ok('预览的 ruleIndex 与引擎的 pickRuleIndex 一致（没有两套算法）',
        p08.ruleIndex === pickRuleIndex(rules, ctx8) && p21.ruleIndex === pickRuleIndex(rules, ctx21));
    // 边界：小时是 0 也要能算（0 点不是「没设置」）
    ok('hour=0 不是「未设置」，仍按 0 点判定', at(0).source === 'fallback', at(0).text);
}

console.log('\n--- 12. 契约锚定（改了必须红） ---');
ok('source 枚举 = [forced, rule, fallback]（顺序即优先级，forced 位先占好待剧情接入）',
    JSON.stringify(APPEARANCE_SOURCES) === JSON.stringify(SOURCE_LITERAL),
    JSON.stringify(APPEARANCE_SOURCES));
ok('buildAppearanceContext 把 day 派生成 weekday / season / 生效节日（派生只有一份）', (() => {
    const cal = mkCalendar([{ id: 'WHITE_TOWER_DAY', name: '白塔纪念日', month: 3, day: 15, durationDays: 1 }]);
    const c = buildAppearanceContext({ day: 75, hour: 10, calendar: cal });
    return c.weekday === weekdayOf(75) && c.season === seasonIdOf(cal, 75)
        && c.activeFestivalIds.join() === 'WHITE_TOWER_DAY' && c.day === 75 && c.hour === 10;
})());

// ---------------------------------------------------------------
console.log('\n--- 历法编辑（calendarForm：季节改名 / 节日增删改） ---');
{
    const cal0 = mkCalendar(
        [{ id: 'F_SPRING', name: '开塔节', month: 2, day: 10, durationDays: 3 }],
        { ALEX: [{ locationId: 'GARDEN', when: { festivalId: 'F_SPRING' } }, { locationId: 'DORM' }] },
    );

    // 季节：只能改名，数量与 id 不动
    const s1 = renameSeason(cal0, 'DEEP_WHITE', '深白·改');
    ok('季节改名生效', s1.seasons[3].name === '深白·改');
    ok('改名不动其它季节与数量（长度恒 4）',
        s1.seasons.length === 4 && s1.seasons[0].name === '寒醒');
    ok('改名不动 seasons 之外的键（festivals / schedules 引用相等）',
        s1.festivals === cal0.festivals && s1.schedules === cal0.schedules);
    ok('给不存在的季节 id 改名 = 什么都没改',
        renameSeason(cal0, 'NO_SUCH', 'x').seasons.map(s => s.name).join() === '寒醒,绿潮,长烬,深白');

    // 节日：新增
    const f1 = addFestival(cal0);
    ok('新增节日落在列表末尾', f1.festivals.length === 2 && f1.festivals[1].name === '新节日');
    ok('新增节日默认 1 月 1 日、持续 1 天',
        f1.festivals[1].month === 1 && f1.festivals[1].day === 1 && f1.festivals[1].durationDays === 1);
    ok('新增节日 id 唯一（与既有不撞）', f1.festivals[1].id !== 'F_SPRING');
    const f2 = addFestival(addFestival(cal0));
    ok('连续新增 id 也互不重复', f2.festivals[1].id !== f2.festivals[2].id);

    // 节日：改字段（未建模字段存活）
    const calProbe = mkCalendar([{ id: 'F1', name: '甲', month: 1, day: 1, durationDays: 1, zzzProbe: 5 }]);
    const p1 = patchFestivalFields(calProbe, 'F1', { name: '乙' });
    ok('改节日名生效', p1.festivals[0].name === '乙');
    ok('改节日时未建模字段存活', p1.festivals[0].zzzProbe === 5);

    // 节日：日期护栏
    ok('月份填 13 → 夹到 12', patchFestivalDate(calProbe, 'F1', 'month', '13').festivals[0].month === 12);
    ok('日期填 0 → 夹到 1', patchFestivalDate(calProbe, 'F1', 'day', '0').festivals[0].day === 1);
    ok('日期填 31 → 夹到 30（月长固定 30 天）', patchFestivalDate(calProbe, 'F1', 'day', '31').festivals[0].day === 30);
    ok('持续天数填 2.7 → 取整 3', patchFestivalDate(calProbe, 'F1', 'durationDays', '2.7').festivals[0].durationDays === 3);
    ok('日期填非数字 → 原样返回', patchFestivalDate(calProbe, 'F1', 'day', 'abc') === calProbe);
    ok('日期填空串 → 原样返回', patchFestivalDate(calProbe, 'F1', 'day', '') === calProbe);

    // 节日：删除 + 引用可见性
    const refs = festivalReferrersOf(cal0, 'F_SPRING');
    ok('引用者查找：ALEX 的第 1 条规则在引用 F_SPRING',
        refs.length === 1 && refs[0].characterId === 'ALEX' && refs[0].ruleIndex === 0);
    ok('没人引用的节日 → 空数组', festivalReferrersOf(cal0, 'F_NOBODY').length === 0);
    const r1 = removeFestival(cal0, 'F_SPRING');
    ok('删除节日生效', r1.festivals.length === 0);
    ok('删除不做级联：引用它的作息规则还在（由校验报 warn，不静默改数据）',
        r1.schedules.ALEX.length === 2 && r1.schedules.ALEX[0].when.festivalId === 'F_SPRING');

    // 派生问题
    ok('合法节日表 → 无提示', festivalProblemsOf(cal0.festivals).length === 0);
    ok('id 重复 → 报出来', festivalProblemsOf([{ id: 'A', name: 'x', month: 1, day: 1 }, { id: 'A', name: 'y', month: 2, day: 2 }]).some(p => p.includes('重复')));
    ok('月份越界 → 报出来', festivalProblemsOf([{ id: 'A', name: 'x', month: 13, day: 1 }]).some(p => p.includes('月份')));
    ok('日期越界 → 报出来', festivalProblemsOf([{ id: 'A', name: 'x', month: 1, day: 31 }]).some(p => p.includes('日期')));
}

console.log(`\n===== verify-appearance 结果：${pass} 通过 / ${fail} 失败 =====`);
if (fail > 0) {
    console.log('✘ 时间/历法/出现判定断言失败 —— 作息表可能静默失效，禁止放行本次构建。');
    process.exit(1);
}
console.log('✔ 时间系统 / 历法 / 角色出现判定断言全部通过');
