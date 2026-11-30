// ============================================================
// scripts/verify-engine.mjs — 核心结算引擎的行为断言网（常驻回归）
//
// 覆盖：actions（行动/选项结算）、eventEngine（剧情触发）、tick（小时钟）、
//   travel（移动结算）、unlocks（解锁判定）、initialState（共享默认值）。
// 这六个模块经 constants/content 间接 import 了 JSON 或用了 enum，
// node 裸装不进来，所以用 esbuild 打包 scripts/engine-verify-entry.ts
// 后实跑（initialState.ts 文件头注释钦定的路线）。
//
// 期望值来源（整改纪律第 1 条）：
//   - 纯逻辑：写死字面量；
//   - 涉及内容数据（locations/unlocks）：测试直接读 content/data/*.json
//     作为独立期望来源，或用一段独立重实现的条件求值器交叉核对 ——
//     绝不引用被测模块的导出常量。
//
// 用法：node scripts/verify-engine.mjs（失败 > 0 时 exit 1；已接进 npm test）
// ============================================================

import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLE = join(ROOT, 'logs', 'engine-verify-bundle.mjs');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
    if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { fail++; console.log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

// ---------------------------------------------------------------
// 打包并装入被测模块
// ---------------------------------------------------------------
await build({
    entryPoints: [join(ROOT, 'scripts', 'engine-verify-entry.ts')],
    bundle: true, format: 'esm', platform: 'node',
    outfile: BUNDLE, logLevel: 'silent',
});
const E = await import(pathToFileURL(BUNDLE).href + '?t=' + Date.now());

// 独立期望来源：直接读数据文件（不经被测模块）
const UNLOCKS_JSON = JSON.parse(readFileSync(join(ROOT, 'content', 'data', 'unlocks.json'), 'utf8'));
const LOC_UNLOCK_RULES = UNLOCKS_JSON.locations ?? {};
const CHR_UNLOCK_RULES = UNLOCKS_JSON.characters ?? {};

// ---------------------------------------------------------------
// 夹具
// ---------------------------------------------------------------
const BASE_PLAYER = {
    name: '测试', role: '向导', day: 1, stamina: 100, sanity: 100, rank: 'A',
    empathy: 60, shielding: 40, merit: 10,
    spirit: { name: 'Mochi', type: '雪貂', description: '' },
    scent: '薄荷', cleanliness: 100, keyItems: [],
};
const mkState = (over = {}) => {
    const { player: pover, ...rest } = over;
    return {
        currentScreen: 'MAP', currentHour: 8, currentLocationId: null,
        logHistory: [], weather: 'SUNNY', conversations: {}, chatStates: {},
        activeMissionId: null, actionCooldowns: {}, hasUnreadMail: false,
        playerPosition: { x: 150, y: 150 }, furniture: [],
        npcInDorm: null, npcPosition: null, npcTargetFurnitureId: null,
        flags: {}, completedEventIds: [], characters: {},
        ...rest,
        player: { ...BASE_PLAYER, ...(pover || {}) },
    };
};

// 独立重实现的条件求值器（交叉核对 unlocks，不 import 被测模块）
const numOf = (v) => (typeof v === 'number' ? v : (v && typeof v === 'object' && typeof v.current === 'number' ? v.current : 0));
const indepCmp = (v, op, t) => ({ lt: v < t, lte: v <= t, gt: v > t, gte: v >= t, eq: v === t })[op] ?? false;
const indepEval = (state, c) => {
    if (!c) return true;
    if (c.minDay !== undefined && state.player.day < c.minDay) return false;
    if (c.locationId !== undefined && state.currentLocationId !== c.locationId) return false;
    for (const id of c.eventsCompleted ?? []) if (!(state.completedEventIds ?? []).includes(id)) return false;
    for (const [f, req] of Object.entries(c.flags ?? {})) if ((state.flags?.[f] ?? false) !== req) return false;
    for (const s of c.stats ?? []) {
        const v = s.target === 'PLAYER' ? numOf(state.player[s.stat]) : numOf(state.characters[s.target]?.[s.stat]);
        if (!indepCmp(v, s.comparison, s.value)) return false;
    }
    return true;
};
// 造一个「恰好满足全部条件」的状态
const satisfyState = (c) => {
    const st = mkState();
    if (c.minDay !== undefined) st.player.day = c.minDay;
    if (c.locationId !== undefined) st.currentLocationId = c.locationId;
    if (c.eventsCompleted) st.completedEventIds = [...c.eventsCompleted];
    if (c.flags) st.flags = { ...c.flags };
    for (const s of c.stats ?? []) {
        const holder = s.target === 'PLAYER' ? st.player : (st.characters[s.target] ??= {});
        holder[s.stat] = s.comparison === 'gt' ? s.value + 1 : s.comparison === 'lt' ? s.value - 1 : s.value;
    }
    return st;
};
// 造一个「第一条条件就不满足」的状态（无条件可违反时返回 null）
const violateState = (c) => {
    const st = mkState();
    if (c.minDay !== undefined && c.minDay > 0) { st.player.day = c.minDay - 1; return st; }
    if (c.eventsCompleted?.length) { st.completedEventIds = []; return st; }
    if (c.flags && Object.keys(c.flags).length) {
        const [f, req] = Object.entries(c.flags)[0];
        st.flags = { [f]: !req }; return st;
    }
    if (c.stats?.length) {
        const s = c.stats[0];
        const holder = s.target === 'PLAYER' ? st.player : (st.characters[s.target] ??= {});
        holder[s.stat] = s.comparison === 'gte' ? s.value - 1 : s.comparison === 'lte' ? s.value + 1
            : s.comparison === 'gt' ? s.value : s.comparison === 'lt' ? s.value : s.value + 1;
        return st;
    }
    if (c.locationId !== undefined) { st.currentLocationId = null; return st; }
    return null;
};

// 剧情注册表夹具（通过 setAllEvents 注入，结束 resetAllEvents）
const FIXTURE_EVENTS = [
    { id: 'EV_DONE', title: '已完成', narrative: 'n', trigger: { type: 'ACTION', actionId: 'probe_act' }, choices: [{ text: '好' }] },
    { id: 'EV_GATED', title: '条件未满足', narrative: 'n', trigger: { type: 'ACTION', actionId: 'probe_act' }, conditions: { minDay: 5 }, choices: [{ text: '好' }] },
    { id: 'EV_HIT', title: '命中', narrative: 'n', trigger: { type: 'ACTION', actionId: 'probe_act' }, choices: [{ text: '好' }] },
    { id: 'EV_REPEAT', title: '可重复', narrative: 'n', once: false, trigger: { type: 'ACTION', actionId: 'probe_repeat' }, choices: [{ text: '好' }] },
    { id: 'EV_THRES', title: '阈值', narrative: 'n', trigger: { type: 'THRESHOLD' }, conditions: { stats: [{ target: 'PLAYER', stat: 'sanity', comparison: 'lte', value: 50 }] }, choices: [{ text: '好' }] },
    { id: 'EV_ENTER', title: '进入', narrative: 'n', trigger: { type: 'ENTER', locationId: 'TEST_LOC' }, choices: [{ text: '好' }] },
    // 只被 nextEventId 拉起的后续剧情：没有前置条件，也不能被任何自动查找捞到
    { id: 'EV_NONE', title: '后续', narrative: 'n', trigger: { type: 'NONE' }, choices: [{ text: '好' }] },
];

const injected = E.setAllEvents(FIXTURE_EVENTS);
if (!injected.ok) {
    console.log('✗ 夹具事件注入注册表失败：' + JSON.stringify(injected.issues));
    process.exit(1);
}

// Math.random 打桩与恢复（tick 的随机分支要可复现）
const origRandom = Math.random;
const stubRandom = (v) => { Math.random = () => v; };

try {
    // -----------------------------------------------------------
    console.log('=== 1. eventEngine：剧情触发 ===');
    {
        ok('isEventCompleted：completedEventIds 缺席 → false',
            E.isEventCompleted(mkState({ completedEventIds: undefined }), 'X') === false);
        ok('isEventCompleted：命中 → true',
            E.isEventCompleted(mkState({ completedEventIds: ['A'] }), 'A') === true);

        const fresh = mkState();
        ok('ACTION：新鲜状态取到列表里第一个匹配（EV_DONE）',
            E.getEventForAction(fresh, 'probe_act')?.id === 'EV_DONE');
        const done = mkState({ completedEventIds: ['EV_DONE'] });
        ok('ACTION：once 已完成被跳过、条件未满足被跳过 → EV_HIT',
            E.getEventForAction(done, 'probe_act')?.id === 'EV_HIT');
        const day5 = mkState({ completedEventIds: ['EV_DONE'], player: { day: 5 } });
        ok('ACTION：day 5 满足 minDay 条件 → EV_GATED',
            E.getEventForAction(day5, 'probe_act')?.id === 'EV_GATED');
        ok('ACTION：无匹配 actionId → null',
            E.getEventForAction(fresh, 'nonexistent') === null);
        const rep = mkState({ completedEventIds: ['EV_REPEAT'] });
        ok('ACTION：once=false 完成后仍再次触发',
            E.getEventForAction(rep, 'probe_repeat')?.id === 'EV_REPEAT');

        ok('THRESHOLD：sanity 60 不满足 lte 50 → null',
            E.getPendingThresholdEvent(mkState({ player: { sanity: 60 } })) === null);
        ok('THRESHOLD：sanity 50 恰好压线（lte 含等号）→ EV_THRES',
            E.getPendingThresholdEvent(mkState({ player: { sanity: 50 } }))?.id === 'EV_THRES');
        ok('THRESHOLD：once 已完成 → null',
            E.getPendingThresholdEvent(mkState({ player: { sanity: 10 }, completedEventIds: ['EV_THRES'] })) === null);

        ok('ENTER：进入 TEST_LOC → EV_ENTER',
            E.getEventForEntering(mkState(), 'TEST_LOC')?.id === 'EV_ENTER');
        ok('ENTER：已完成 → null',
            E.getEventForEntering(mkState({ completedEventIds: ['EV_ENTER'] }), 'TEST_LOC') === null);
        ok('ENTER：别的地点 → null',
            E.getEventForEntering(mkState(), 'ELSEWHERE') === null);

        // NONE：三种自动查找全部跳过。夹具注入成功本身已证明校验层认可 NONE。
        ok('NONE：行动查找只认 ACTION，不会捞到 EV_NONE',
            E.getEventForAction(mkState(), 'probe_act')?.id !== 'EV_NONE');
        ok('NONE：阈值查找不会自动弹出 EV_NONE（它一条前置条件都没配）',
            E.getPendingThresholdEvent(mkState()) === null);
        ok('NONE：进入查找不会捞到 EV_NONE（即便地点匹配也没有）',
            E.getEventForEntering(mkState(), 'TEST_LOC')?.id === 'EV_ENTER');
    }

    // -----------------------------------------------------------
    console.log('\n=== 2. actions：地点行动结算 ===');
    {
        const act = { id: 'plain_act', label: '普通行动', description: '', staminaCost: 10, timeCost: 2, changes: [{ target: 'PLAYER', stat: 'sanity', value: 5 }], resultLog: '做完了' };

        const poor = mkState({ player: { stamina: 5 } });
        const rPoor = E.applyLocationAction(poor, act);
        ok('体力不足 → blocked', rPoor.blocked === true);
        ok('体力不足：体力原样不动', rPoor.state.player.stamina === 5);
        ok('体力不足：时间不推进', rPoor.state.currentHour === 8);
        ok('体力不足：写了一条系统日志', rPoor.state.logHistory.length === 1 && rPoor.state.logHistory[0].text.includes('体力不足'));

        const r1 = E.applyLocationAction(mkState(), act);
        ok('扣体力：100 - 10 = 90', r1.state.player.stamina === 90, '实际 ' + r1.state.player.stamina);
        ok('推进时间：8 + 2 = 10 点', r1.state.currentHour === 10 && r1.state.player.day === 1);
        ok('changes 加值：sanity 100 + 5 截断到 100', r1.state.player.sanity === 100, '实际 ' + r1.state.player.sanity);
        ok('写行动日志', r1.state.logHistory.length === 1 && r1.state.logHistory[0].text === '做完了');
        ok('无冷却配置 → 不登记 actionCooldowns', Object.keys(r1.state.actionCooldowns).length === 0);
        ok('无关联剧情 → eventId undefined', r1.eventId === undefined);

        const rClamp = E.applyLocationAction(mkState({ player: { sanity: 97 } }), act);
        ok('加值越界被夹到 100（97 + 5）', rClamp.state.player.sanity === 100, '实际 ' + rClamp.state.player.sanity);

        const cdAct = { id: 'cd_act', label: '冷却行动', description: '', staminaCost: 0, timeCost: 2, cooldownHours: 3, changes: [], resultLog: 'x' };
        const r2 = E.applyLocationAction(mkState(), cdAct);
        // day 1、结算后 10 点 → 绝对小时 10，+3 = 13
        ok('冷却登记：actionCooldowns[cd_act] = 13（写死字面量）',
            r2.state.actionCooldowns.cd_act === 13, '实际 ' + String(r2.state.actionCooldowns.cd_act));
        ok('getCooldownRemaining：13 - 10 = 3', E.getCooldownRemaining(r2.state, 'cd_act') === 3);
        ok('getCooldownRemaining：没登记过 → 0', E.getCooldownRemaining(r2.state, 'other') === 0);
        const rBlocked = E.applyLocationAction(r2.state, cdAct);
        ok('冷却中再次执行 → blocked', rBlocked.blocked === true);
        ok('冷却拦截日志含「冷却」', rBlocked.state.logHistory[rBlocked.state.logHistory.length - 1].text.includes('冷却'));

        const sleep = { id: 'deep_sleep', label: '深度睡眠', description: '', staminaCost: 0, timeCost: 8, changes: [], resultLog: 'zz' };
        const r3 = E.applyLocationAction(mkState({ player: { stamina: 30, cleanliness: 12 } }), sleep);
        ok('深度睡眠：直接到次日 07:00', r3.state.player.day === 2 && r3.state.currentHour === 7);
        ok('深度睡眠：体力/清洁度回满', r3.state.player.stamina === 100 && r3.state.player.cleanliness === 100);

        const shower = { id: 'take_shower', label: '淋浴', description: '', staminaCost: 0, timeCost: 1, changes: [], resultLog: 'x' };
        const r4 = E.applyLocationAction(mkState({ player: { cleanliness: 33 } }), shower);
        ok('淋浴：清洁度回满', r4.state.player.cleanliness === 100);

        const probeAct = { id: 'probe_act', label: '探针', description: '', staminaCost: 0, timeCost: 1, changes: [], resultLog: 'x' };
        const r5 = E.applyLocationAction(mkState(), probeAct);
        ok('行动结算后返回关联剧情（EV_DONE）', r5.eventId === 'EV_DONE', '实际 ' + String(r5.eventId));
    }

    // -----------------------------------------------------------
    console.log('\n=== 3. actions：剧情选项结算 ===');
    {
        const ev = {
            id: 'EV_CH', title: 't', narrative: 'n',
            trigger: { type: 'ACTION', actionId: 'x' },
            choices: [
                { text: 'A', effects: [{ target: 'PLAYER', stat: 'sanity', value: -10 }], setFlags: { met_x: true }, nextEventId: 'EV_NEXT', resultText: '好' },
                { text: '打', startCombatId: 'combat_test' },
                { text: '空', startCombatId: '   ' },
            ],
        };
        const r1 = E.applyEventChoice(mkState(), ev, 0);
        ok('once 默认 true：事件被标记完成', r1.state.completedEventIds.includes('EV_CH') === true);
        ok('effects 生效：sanity 100 - 10 = 90', r1.state.player.sanity === 90);
        ok('setFlags 写入', r1.state.flags.met_x === true);
        ok('nextEventId 透传', r1.nextEventId === 'EV_NEXT');
        ok('无 startCombatId → null', r1.startCombatId === null);

        const r2 = E.applyEventChoice(mkState(), ev, 1);
        ok('startCombatId 透传', r2.startCombatId === 'combat_test');
        const r3 = E.applyEventChoice(mkState(), ev, 2);
        ok('全空白 startCombatId → null（空字符串不能变成战斗）', r3.startCombatId === null);

        const prev = mkState();
        const r4 = E.applyEventChoice(prev, ev, 9);
        ok('选项下标越界 → 原样返回（不崩、不改状态）', r4.state === prev && r4.nextEventId === undefined);

        const evRepeat = { ...ev, id: 'EV_NR', once: false };
        const r5 = E.applyEventChoice(mkState(), evRepeat, 0);
        ok('once=false：不写入 completedEventIds', r5.state.completedEventIds.includes('EV_NR') === false);
    }

    // -----------------------------------------------------------
    console.log('\n=== 4. tick：小时钟 ===');
    {
        ok('天气文案：SUNNY=晴朗', E.getWeatherLabel('SUNNY') === '晴朗');
        ok('天气文案：RAINY=阴雨', E.getWeatherLabel('RAINY') === '阴雨');
        ok('天气文案：FOGGY=浓雾', E.getWeatherLabel('FOGGY') === '浓雾');
        ok('天气文案：STORM=雷暴', E.getWeatherLabel('STORM') === '雷暴');

        stubRandom(0.4); ok('rollWeather：0.4 → SUNNY', E.rollWeather() === 'SUNNY');
        stubRandom(0.6); ok('rollWeather：0.6 → RAINY', E.rollWeather() === 'RAINY');
        stubRandom(0.8); ok('rollWeather：0.8 → FOGGY', E.rollWeather() === 'FOGGY');
        stubRandom(0.95); ok('rollWeather：0.95 → STORM', E.rollWeather() === 'STORM');
        Math.random = origRandom;

        ok('移动天气修正：RAINY +2', E.getTravelWeatherMod('RAINY') === 2);
        ok('移动天气修正：STORM +5', E.getTravelWeatherMod('STORM') === 5);
        ok('移动天气修正：SUNNY/FOGGY +0', E.getTravelWeatherMod('SUNNY') === 0 && E.getTravelWeatherMod('FOGGY') === 0);
        ok('进入理智修正：FOGGY + IRON_CAGE → 3', E.getEntryWeatherMod('FOGGY', 'IRON_CAGE') === 3);
        ok('进入理智修正：FOGGY + GRAY_ZONE → 3', E.getEntryWeatherMod('FOGGY', 'GRAY_ZONE') === 3);
        ok('进入理智修正：FOGGY + WHITE_CORE → 0', E.getEntryWeatherMod('FOGGY', 'WHITE_CORE') === 0);
        ok('进入理智修正：非 FOGGY → 0', E.getEntryWeatherMod('RAINY', 'IRON_CAGE') === 0);
        ok('进入理智修正：zone 缺席 → 0', E.getEntryWeatherMod('FOGGY', undefined) === 0);

        const decay = E.applyHourTick(mkState({ currentHour: 9, player: { cleanliness: 50 } }));
        ok('非宿舍/医疗：清洁度每小时 -1（50 → 49）', decay.player.cleanliness === 49);
        ok('无其他事件时不产生日志', decay.logHistory.length === 0);

        const dorm = mkState({ currentScreen: 'DORM', currentHour: 9 });
        const rDorm = E.applyHourTick(dorm);
        ok('宿舍内不衰减、无任何变化 → 返回原状态（引用相等）', rDorm === dorm);

        const floor = E.applyHourTick(mkState({ currentHour: 9, player: { cleanliness: 0 } }));
        ok('清洁度不会跌破 0', floor.player.cleanliness === 0);

        stubRandom(0.01);
        const mail = E.applyHourTick(mkState({ currentHour: 12, player: { cleanliness: 50 } }));
        ok('12 点（8<h<22 且 h%4==0）+ 随机 0.01 → 收到加密邮件', mail.hasUnreadMail === true);
        ok('邮件写入一条日志', mail.logHistory.length === 1 && mail.logHistory[0].text.includes('加密信息'));
        const noDup = E.applyHourTick(mkState({ currentHour: 12, hasUnreadMail: true, player: { cleanliness: 50 } }));
        ok('已有未读时不重复发邮件', noDup.logHistory.length === 0);

        const wChange = E.applyHourTick(mkState({ currentHour: 6, weather: 'RAINY', player: { cleanliness: 50 } }));
        ok('6 点天气轮转：RAINY + 随机 0.01 → SUNNY', wChange.weather === 'SUNNY');
        ok('天气变化写日志', wChange.logHistory.some(l => l.text.includes('天气转为晴朗')));

        const alert = E.applyHourTick(mkState({
            currentHour: 9, characters: { ALEX: { id: 'ALEX', class: '哨兵', pollution: 90, name: '测试哨兵' } },
        }));
        ok('哨兵污染 90（>80）+ 随机 0.01 → 污染警报', alert.logHistory.some(l => l.text.includes('测试哨兵')));
        stubRandom(0.99);
        const noMail = E.applyHourTick(mkState({ currentHour: 12, player: { cleanliness: 50 } }));
        ok('随机 0.99（>=0.3）→ 不发邮件', noMail.hasUnreadMail === false);
        Math.random = origRandom;
    }

    // -----------------------------------------------------------
    console.log('\n=== 5. unlocks：解锁判定（独立求值器交叉核对） ===');
    {
        const locIds = E.LOCATIONS.map(l => l.id);
        const noRuleLoc = locIds.find(id => !(id in LOC_UNLOCK_RULES));
        ok('数据前提：存在至少一个无解锁规则的地点', noRuleLoc !== undefined, String(noRuleLoc));
        if (noRuleLoc) {
            ok('无规则地点 → 默认解锁', E.isLocationUnlocked(mkState(), noRuleLoc) === true);
        }

        const ruleLocIds = Object.keys(LOC_UNLOCK_RULES);
        console.log(`  （数据里有 ${ruleLocIds.length} 条地点解锁规则、${Object.keys(CHR_UNLOCK_RULES).length} 条角色解锁规则，逐条交叉核对）`);
        for (const id of ruleLocIds) {
            const cond = LOC_UNLOCK_RULES[id]?.conditions;
            const sSat = satisfyState(cond ?? {});
            ok(`地点 ${id}：满足条件 → 解锁（与独立求值器一致）`,
                E.isLocationUnlocked(sSat, id) === true && indepEval(sSat, cond) === true);
            const sVio = violateState(cond ?? {});
            if (sVio) {
                ok(`地点 ${id}：违反首条条件 → 锁定（与独立求值器一致）`,
                    E.isLocationUnlocked(sVio, id) === false && indepEval(sVio, cond) === false);
            }
        }
        for (const id of Object.keys(CHR_UNLOCK_RULES)) {
            const cond = CHR_UNLOCK_RULES[id]?.conditions;
            const sSat = satisfyState(cond ?? {});
            ok(`角色 ${id}：满足条件 → 解锁（与独立求值器一致）`,
                E.isCharacterUnlocked(sSat, id) === true && indepEval(sSat, cond) === true);
            const sVio = violateState(cond ?? {});
            if (sVio) {
                ok(`角色 ${id}：违反首条条件 → 锁定（与独立求值器一致）`,
                    E.isCharacterUnlocked(sVio, id) === false && indepEval(sVio, cond) === false);
            }
        }

        const probe = mkState();
        const expectLockedLocs = Object.keys(LOC_UNLOCK_RULES).filter(id => !indepEval(probe, LOC_UNLOCK_RULES[id]?.conditions));
        const actualLockedLocs = Object.keys(E.getLockedLocations(probe));
        ok('getLockedLocations：锁定集合与独立求值器一致',
            JSON.stringify(actualLockedLocs.sort()) === JSON.stringify(expectLockedLocs.sort()),
            `实际 [${actualLockedLocs}] 期望 [${expectLockedLocs}]`);
        const expectLockedChrs = Object.keys(CHR_UNLOCK_RULES).filter(id => !indepEval(probe, CHR_UNLOCK_RULES[id]?.conditions));
        const actualLockedChrs = E.getLockedCharacterIds(probe);
        ok('getLockedCharacterIds：锁定集合与独立求值器一致',
            JSON.stringify([...actualLockedChrs].sort()) === JSON.stringify(expectLockedChrs.sort()),
            `实际 [${actualLockedChrs}] 期望 [${expectLockedChrs}]`);
    }

    // -----------------------------------------------------------
    console.log('\n=== 6. travel：移动结算 ===');
    {
        const bogus = mkState();
        const rBogus = E.applyTravel(bogus, 'BOGUS_NOWHERE');
        ok('不存在的地点 → blocked 且原样返回', rBogus.blocked === true && rBogus.state === bogus);

        const unlocked = E.LOCATIONS.find(l => l.id !== 'DORM' && !(l.id in LOC_UNLOCK_RULES));
        ok('数据前提：存在至少一个无解锁规则的非宿舍地点', unlocked !== undefined, unlocked?.id);
        if (unlocked) {
            const cost = (unlocked.travelStaminaCost || 0);
            const sanityCost = (unlocked.entrySanityCost || 0);
            const st = mkState();
            const r = E.applyTravel(st, unlocked.id);
            ok('移动不被拦截', r.blocked !== true);
            ok(`体力：100 - ${cost}（SUNNY 无修正）`, r.state.player.stamina === Math.min(100, Math.max(0, 100 - cost)), '实际 ' + r.state.player.stamina);
            ok(`理智：100 - ${sanityCost}`, r.state.player.sanity === Math.min(100, Math.max(0, 100 - sanityCost)), '实际 ' + r.state.player.sanity);
            ok('时间固定 +1 小时（8 → 9）', r.state.currentHour === 9 && r.state.player.day === 1);
            ok('落地 LOCATION 界面并切换当前地点',
                r.state.currentScreen === 'LOCATION' && r.state.currentLocationId === unlocked.id);
            ok('移动写一条叙事日志', r.state.logHistory.length === 1 && r.state.logHistory[0].type === 'narrative');

            if (cost > 0) {
                const poor = mkState({ player: { stamina: cost - 1 } });
                const rPoor = E.applyTravel(poor, unlocked.id);
                ok('体力不足以支付路费 → blocked', rPoor.blocked === true);
                ok('体力不足：未移动、未扣体力',
                    rPoor.state.currentLocationId === null && rPoor.state.player.stamina === cost - 1);
            }
            const rainy = mkState({ weather: 'RAINY' });
            const rRain = E.applyTravel(rainy, unlocked.id);
            ok('雨天移动：体力多扣 2', rRain.state.player.stamina === Math.min(100, Math.max(0, 100 - cost - 2)), '实际 ' + rRain.state.player.stamina);
        }

        const rDorm = E.applyTravel(mkState(), 'DORM');
        ok('回宿舍 → DORM 界面', rDorm.state.currentScreen === 'DORM');
        ok('回宿舍：站位重置为 {x:350,y:150}',
            rDorm.state.playerPosition.x === 350 && rDorm.state.playerPosition.y === 150);

        const lockedId = Object.keys(LOC_UNLOCK_RULES)[0];
        if (lockedId) {
            const sVio = violateState(LOC_UNLOCK_RULES[lockedId]?.conditions ?? {});
            if (sVio) {
                const rLock = E.applyTravel(sVio, lockedId);
                ok(`未解锁地点（${lockedId}）→ blocked`, rLock.blocked === true);
                ok('未解锁：写提示日志且不移动',
                    rLock.state.logHistory.length === 1 && rLock.state.currentLocationId === sVio.currentLocationId);
            }
        }
    }

    // -----------------------------------------------------------
    console.log('\n=== 7. initialState：共享默认值 ===');
    {
        const P = mkState().player;
        const C = {};
        const st = E.buildInitialState({ player: P, characters: C });
        ok('currentScreen = MAP', st.currentScreen === 'MAP');
        ok('currentHour = 8', st.currentHour === 8);
        ok('currentLocationId = null', st.currentLocationId === null);
        ok('logHistory = []', Array.isArray(st.logHistory) && st.logHistory.length === 0);
        ok('weather = SUNNY', st.weather === 'SUNNY');
        ok('conversations/chatStates = {}', Object.keys(st.conversations).length === 0 && Object.keys(st.chatStates).length === 0);
        ok('activeMissionId = null', st.activeMissionId === null);
        ok('actionCooldowns = {}', Object.keys(st.actionCooldowns).length === 0);
        ok('hasUnreadMail = false', st.hasUnreadMail === false);
        ok('playerPosition = {x:150,y:150}', st.playerPosition.x === 150 && st.playerPosition.y === 150);
        ok('furniture 为 6 件共享默认布局',
            Array.isArray(st.furniture) && st.furniture.length === 6
            && st.furniture.map(f => f.id).join(',') === 'bed,desk,shower,mirror,sofa,display',
            st.furniture.map(f => f.id).join(','));
        ok('npcInDorm/npcPosition/npcTargetFurnitureId = null',
            st.npcInDorm === null && st.npcPosition === null && st.npcTargetFurnitureId === null);
        ok('flags = {} / completedEventIds = [] / completedEvaluationIds = []',
            Object.keys(st.flags).length === 0 && st.completedEventIds.length === 0 && st.completedEvaluationIds.length === 0);
        ok('差异字段由调用方覆盖：player 引用原对象', st.player === P);
        ok('覆盖优先：传 flags 就用传入的',
            E.buildInitialState({ player: P, characters: C, flags: { a: true } }).flags.a === true);
    }
    // -----------------------------------------------------------
    console.log('\n=== 8. labels：数值显示名（第 7 个数据文件） ===');
    {
        // --- 校验层 ---
        const good = { version: 1, player: { stamina: '体力' }, characters: { craving: '好感' } };
        ok('合法 labels → 0 条问题', E.validateLabels(good).length === 0);
        ok('整体不是对象 → error', E.validateLabels([1, 2]).some(i => i.level === 'error'));
        ok('显示名不是字符串 → error', E.validateLabels({ player: { stamina: 5 }, characters: {} }).some(i => i.level === 'error'));
        ok('显示名是空串 → error（空串会顶掉回退逻辑）',
            E.validateLabels({ player: { stamina: '  ' }, characters: {} }).some(i => i.level === 'error'));
        {
            const issues = E.validateLabels({ player: { zzz_unknown: '甲' }, characters: {} });
            ok('未知字段名 → warn（没读者的死内容）且不是 error',
                issues.some(i => i.level === 'warn') && !issues.some(i => i.level === 'error'));
        }
        ok('sanitize：坏值被剔除、未知键保留',
            (() => {
                const s = E.sanitizeLabels({ player: { stamina: '体力', bad: 1, zzz: '丙' }, characters: {} });
                return s.player.stamina === '体力' && s.player.bad === undefined && s.player.zzz === '丙';
            })());
        ok('loadLabels：返回 player/characters 两个区',
            (() => { const d = E.loadLabels(good); return d.player.stamina === '体力' && d.characters.craving === '好感'; })());

        // --- 编辑器写入点 ---
        const L0 = { version: 1, player: { stamina: '体力' }, characters: { craving: '好感' }, zzzProbe: 1 };
        const L1 = E.setStatLabel(L0, 'player', 'sanity', '神志');
        ok('写入新显示名', L1.player.sanity === '神志' && L1.player.stamina === '体力');
        ok('写入不动另一个区与未建模字段', L1.characters.craving === '好感' && L1.zzzProbe === 1);
        ok('覆盖已有显示名', E.setStatLabel(L0, 'player', 'stamina', '精气神').player.stamina === '精气神');
        const L2 = E.setStatLabel(L0, 'player', 'stamina', '   ');
        ok('清空 = 删掉这个键（回退显示字段名），不是写成空串',
            !('stamina' in L2.player));
        ok('键清单锚定：玩家 7 项 / 角色 5 项',
            E.PLAYER_LABEL_KEYS.length === 7 && E.CHAR_LABEL_KEYS.length === 5);
        ok('键清单内容锚定（写死字面量）',
            E.PLAYER_LABEL_KEYS.map(x => x.key).join(',') === 'stamina,sanity,empathy,shielding,merit,cleanliness,day'
            && E.CHAR_LABEL_KEYS.map(x => x.key).join(',') === 'craving,paranoia,pollution,brutality,shielding');

        // --- 落盘管线：10 个文件、顺序一致、labels/chats/evaluations/missions 往返 ---
        const doc = {
            events: [], unlocks: {}, characters: [], locations: [],
            calendar: { seasons: [], festivals: [], schedules: {} },
            combats: { version: 1, globals: {}, tiers: [], encounters: [] },
            labels: { version: 1, player: { stamina: '体力' }, characters: {} },
            chats: { version: 1, chats: { ALEX: { initial: { prompt: '有事？', options: [{ text: '聊聊', reply: '……', nextState: 'initial' }] } } } },
            evaluations: { version: 1, enabled: true, plans: [] },
            missions: { version: 1, missions: [] },
        };
        const files = E.docToDataFiles(doc);
        ok('docToDataFiles 产出 10 个文件', files.length === 10, '实际 ' + files.length);
        ok('文件顺序锚定（事务写顺序）',
            files.map(f => f.key).join(',') === 'events,unlocks,characters,locations,calendar,combats,labels,chats,evaluations,missions',
            files.map(f => f.key).join(','));
        ok('labels.json 内容往返一致',
            JSON.stringify(JSON.parse(files[6].json)) === JSON.stringify(doc.labels));
        ok('chats.json 内容往返一致',
            JSON.stringify(JSON.parse(files[7].json)) === JSON.stringify(doc.chats));
        ok('evaluations.json 内容往返一致',
            JSON.stringify(JSON.parse(files[8].json)) === JSON.stringify(doc.evaluations));
        ok('missions.json 内容往返一致',
            JSON.stringify(JSON.parse(files[9].json)) === JSON.stringify(doc.missions));
        ok('DATA_FILES 与 docToDataFiles 顺序一致',
            E.DATA_FILES.length === 10 && E.DATA_FILES.map(f => f.key).join(',') === files.map(f => f.key).join(','),
            E.DATA_FILES.map(f => f.key).join(','));

        // --- 磁盘载入/备份恢复的组装口 ---
        const replaced = E.substitutePart(doc, 'labels', { version: 1, player: { sanity: '神志' }, characters: {} });
        ok('substitutePart 换 labels：新区生效、其它键引用不动',
            replaced.labels.player.sanity === '神志' && replaced.events === doc.events && replaced.combats === doc.combats);
        const assembled = E.buildDocFromParts({ labels: { version: 1, player: { merit: '功名' }, characters: {} } }, doc);
        ok('buildDocFromParts 组装 labels（磁盘版盖内置版）', assembled.labels.player.merit === '功名');
        const wrongShape = E.buildDocFromParts({ labels: [1, 2, 3] }, doc);
        ok('形状不符（数组）→ 跳过不组装（不吞坏数据）', wrongShape.labels === doc.labels);
    }
} finally {
    Math.random = origRandom;
    E.resetAllEvents();
}

// ---------------------------------------------------------------
// 覆盖层互斥闸（actionGate）—— 三个覆盖层同一判据
// ---------------------------------------------------------------
{
    ok('闸门：三个覆盖层全关 → 可执行行动', E.canExecuteAction({}) === true);
    ok('闸门：仅 activeEvent 开 → 挡住行动',
        E.isOverlayOpen({ activeEvent: { id: 'EV_1' } }) === true
        && E.canExecuteAction({ activeEvent: { id: 'EV_1' } }) === false);
    ok('闸门：仅 combatSession 开 → 挡住行动',
        E.isOverlayOpen({ combatSession: { key: 1 } }) === true
        && E.canExecuteAction({ combatSession: { key: 1 } }) === false);
    ok('闸门：仅 combatView 开 → 挡住行动',
        E.isOverlayOpen({ combatView: { outcome: 'WIN' } }) === true
        && E.canExecuteAction({ combatView: { outcome: 'WIN' } }) === false);
    ok('闸门：仅 activeEvaluation 开 → 挡住行动',
        E.isOverlayOpen({ activeEvaluation: { occurrenceId: 'm#30' } }) === true
        && E.canExecuteAction({ activeEvaluation: { occurrenceId: 'm#30' } }) === false);
    ok('闸门：显式 null 不算覆盖层（缺省与 null 同义）',
        E.canExecuteAction({ activeEvent: null, combatSession: null, combatView: null, activeEvaluation: null }) === true);
}

console.log(`\n===== verify-engine 结果：${pass} 通过 / ${fail} 失败 =====`);
if (fail > 0) {
    console.log('✘ 核心引擎行为断言失败 —— 行动/剧情/时钟/移动/解锁的结算逻辑可能已退化，禁止放行本次构建。');
    process.exit(1);
}
console.log('✔ 核心引擎行为断言全部通过');
process.exit(0);
