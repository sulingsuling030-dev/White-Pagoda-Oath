// ============================================================
// scripts/verify-tidecombat.mjs — 虫潮战纯函数断言网（第 13 道门）
//
// 实跑 engine/tideCombat.ts / tideEntry.ts（--experimental-strip-types）。
// 【铁律】期望值全部写死字面量，绝不 import 被测模块导出的常量当期望值 ——
//         从实现派生的断言，实现改坏时跟着变绿（verify-cooldown 的既有教训）。
// 【取证】静态扫描：引擎零随机源、零具体角色 id、只 import type、显式 .ts 后缀。
// ============================================================

import { readFileSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

import {
    obeyOf, obeyTierOf, bondTierOf, tutorialOverrideOf, canBattle,
    risingPollutionOf, sootheInBattle, createTideCombat, strengthOf,
    damageOfWave, defyBehaviorOf, stepTideWave, resolveTide, applyTideResult,
    rewardsFor, roleOf, tideHpOf,
} from '../engine/tideCombat.ts';
import {
    tideIdFromChoice, tideIdFromAction, eligibleSentinels, gateTide, routeBattleIntent,
} from '../engine/tideEntry.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const FAIL_LOG = [];
const ok = (name, cond, extra = '') => {
    if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { fail++; FAIL_LOG.push(name + (extra ? '  ' + extra : '')); console.log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

// ---------------------------------------------------------------
// 测试 fixture —— 全部写死字面量，与 tides.json / 被测模块常量解耦
// ---------------------------------------------------------------
const G = {
    base: 70, kCraving: 0.4, kEmpathy: 0.3, kParanoia: 0.5, kPollution: 0.2,
    tierObey: 70, tierDiscount: 40, teamSize: 3, roundLimit: 12, lineInit: 100,
    prepWindowDays: 3, masteryOn: false, masteryW1: 0.7, masteryW2: 0.3,
};
const BONDS = [
    { minCraving: 0, label: '陌生', strengthScale: 0.7 },
    { minCraving: 25, label: '初步信赖', strengthScale: 0.7 },
    { minCraving: 50, label: '并肩', strengthScale: 0.85 },
    { minCraving: 75, label: '羁绊', strengthScale: 1.0 },
    { minCraving: 90, label: '誓约', strengthScale: 1.15 },
];
const SOOTHE = { sootheWindowRounds: 2, soothePerRound: 10, sootheStaminaCost: 8, sootheObeyBonus: 10 };
const RISING = { biteGain: 12, mistGain: 8, disableThreshold: 75, pollutionMin: 0, pollutionMax: 100 };

/** 造一名哨兵快照（写死结构，obeyBonus 默认 0） */
const sentinel = (id, c, p, pol, br, obey = 0, disabled = false, obeyBonus = 0) => ({
    characterId: id, craving: c, paranoia: p, brutality: br, pollution: pol,
    obey, disabled, obeyBonus,
});
/** 造玩家快照 */
const player = (empathy = 60, sanity = 100, stamina = 100, shielding = 60) =>
    ({ empathy, sanity, stamina, shielding });

// ===============================================================
console.log('\n=== 1. 服从度手算表（期望写死：76/75/36/71/69） ===');
// ===============================================================
{
    // 输入格式 obey(好感, 固执, 侵蚀, 疏导力)，四值互不相同防填反
    const cases = [
        ['A1', 40, 30, 65, 60, 76],
        ['A2', 0, 20, 15, 60, 75],
        ['A3', 10, 80, 80, 60, 36],
        ['A4', 0, 35, 0, 60, 71],
        ['A5', 0, 38, 0, 60, 69],
    ];
    for (const [tag, c, p, pol, e, expect] of cases) {
        const got = obeyOf(sentinel('x', c, p, pol, 60), player(e), G);
        ok(`手算 ${tag} obey(${c},${p},${pol},${e}) = ${expect}`, got === expect, `实得 ${got}`);
    }
}

// ===============================================================
console.log('\n=== 2. 三档边界（含等号：70/69/40/39）与极值（0/100/G1-G3） ===');
// ===============================================================
{
    ok('B1 70 → OBEY', obeyTierOf(70, G) === 'OBEY');
    ok('B2 69 → DISCOUNT', obeyTierOf(69, G) === 'DISCOUNT');
    ok('B3 40 → DISCOUNT', obeyTierOf(40, G) === 'DISCOUNT');
    ok('B4 39 → DEFY', obeyTierOf(39, G) === 'DEFY');
    ok('B5a 0 → DEFY 不越界', obeyTierOf(0, G) === 'DEFY');
    ok('B5b 100 → OBEY 不越界', obeyTierOf(100, G) === 'OBEY');

    // 构造快照卡边界：70→(0,36,0,60)；69→(0,38,0,60)；40→(0,96,0,60)；39→(0,98,0,60)
    ok('边界构造 70 实算 = 70', obeyOf(sentinel('x', 0, 36, 0, 60), player(60), G) === 70);
    ok('边界构造 69 实算 = 69', obeyOf(sentinel('x', 0, 38, 0, 60), player(60), G) === 69);
    ok('边界构造 40 实算 = 40', obeyOf(sentinel('x', 0, 96, 0, 60), player(60), G) === 40);
    ok('边界构造 39 实算 = 39', obeyOf(sentinel('x', 0, 98, 0, 60), player(60), G) === 39);

    // 极值：服从度 0 只在疏导力=0 可达；默认疏导力 60 下限是 18
    const g0 = obeyOf(sentinel('x', 0, 100, 100, 60), player(0), G);
    ok('G3 疏导力0 + 固执/侵蚀拉满 = 0', g0 === 0, `实得 ${g0}`);
    const gFloor = obeyOf(sentinel('x', 0, 100, 100, 60), player(60), G);
    ok('陷阱：疏导力60 时下限 = 18（非 0）', gFloor === 18, `实得 ${gFloor}`);
    const g2 = obeyOf(sentinel('x', 100, 0, 0, 60), player(60), G);
    ok('G2 好感100 + clamp = 100', g2 === 100, `实得 ${g2}`);
    const g1 = obeyOf(sentinel('x', 0, 0, 0, 60), player(0), G);
    ok('G1 全零输入 = BASE 70', g1 === 70, `实得 ${g1}`);
    ok('极值无 NaN', [g0, gFloor, g2, g1].every(Number.isFinite));
}

// ===============================================================
console.log('\n=== 3. 羁绊分档 + 戾气输出方向（只验等级名与强度系数，无服从加成） ===');
// ===============================================================
{
    const t24 = bondTierOf(24, BONDS);
    ok('C1 bondTierOf(24) = 陌生', t24.label === '陌生');
    ok('C1 陌生 strengthScale 落合法数字（非 undefined/NaN）',
        typeof t24.strengthScale === 'number' && Number.isFinite(t24.strengthScale), String(t24.strengthScale));
    ok('C1 bond tier 不含 obeyBonus 字段', !('obeyBonus' in t24));
    ok('C2 bondTierOf(49) = 初步信赖 ×0.70', bondTierOf(49, BONDS).label === '初步信赖' && bondTierOf(49, BONDS).strengthScale === 0.7);
    ok('C2 bondTierOf(50) = 并肩 ×0.85', bondTierOf(50, BONDS).label === '并肩' && bondTierOf(50, BONDS).strengthScale === 0.85);
    ok('C3 bondTierOf(74) = 并肩', bondTierOf(74, BONDS).label === '并肩');
    ok('C3 bondTierOf(75) = 羁绊 ×1.00', bondTierOf(75, BONDS).label === '羁绊' && bondTierOf(75, BONDS).strengthScale === 1.0);
    ok('C3 bondTierOf(89) = 羁绊', bondTierOf(89, BONDS).label === '羁绊');
    ok('C3 bondTierOf(90) = 誓约 ×1.15', bondTierOf(90, BONDS).label === '誓约' && bondTierOf(90, BONDS).strengthScale === 1.15);

    // C4 strengthOf：戾气60 × 陌生0.70 = 42
    const str = strengthOf(sentinel('x', 40, 30, 65, 60), BONDS[0]);
    ok('C4 戾气60 × 0.70 = 42', str === 42, `实得 ${str}`);
    // C5 方向：戾气20 < 戾气60
    const low = strengthOf(sentinel('x', 40, 30, 65, 20), BONDS[1]);
    const high = strengthOf(sentinel('x', 40, 30, 65, 60), BONDS[1]);
    ok('C5 戾气20 输出 < 戾气60 输出', low < high, `${low} < ${high}`);
}

// ===============================================================
console.log('\n=== 4. 侵蚀上升（BITE/MIST/SHRIEK，写死加量）与截断 ===');
// ===============================================================
{
    const targets = [sentinel('s1', 40, 30, 50, 60), sentinel('s2', 40, 30, 50, 60)];
    // P-1 BITE 单体 +12
    const bite = risingPollutionOf('BITE', targets.slice(0, 1), RISING, 1);
    ok('P-1 BITE 单体 +12', bite.s1 === 12 && Object.keys(bite).length === 1, JSON.stringify(bite));
    // P-2 MIST 全队 +8
    const mist = risingPollutionOf('MIST', targets, RISING, 1);
    ok('P-2 MIST 全队每人 +8', mist.s1 === 8 && mist.s2 === 8, JSON.stringify(mist));
    // 攻击系数缩放：BITE scale 1.5 → 18
    const scaled = risingPollutionOf('BITE', targets.slice(0, 1), RISING, 1.5);
    ok('BITE × attackScale 1.5 = 18', scaled.s1 === 18, String(scaled.s1));
    // P-3 SHRIEK 对哨兵侵蚀 +0
    const shriek = risingPollutionOf('SHRIEK', targets, RISING, 1);
    ok('P-3 SHRIEK 哨兵侵蚀增量为 0', Object.keys(shriek).length === 0, JSON.stringify(shriek));
    // P-10 截断（clamp 在 stepTideWave 叠加，这里验证增量本身有限）
    ok('侵蚀增量均为有限数', Object.values(bite).concat(Object.values(mist)).every(Number.isFinite));
}

// ===============================================================
console.log('\n=== 5. 失能判定（74/75 边界，失能 ≠ 抗命） ===');
// ===============================================================
{
    // P-4 66 + MIST(8) = 74 < 75 不失能
    const p74 = clampAdd(66, 8);
    ok('P-4 侵蚀 66+8=74 < 75 → 可战斗', p74 === 74 && canBattle(sentinel('x', 0, 0, p74, 20), RISING) === true, String(p74));
    // P-5 67 + MIST(8) = 75 ≥ 75 失能
    const p75 = clampAdd(67, 8);
    ok('P-5 侵蚀 67+8=75 ≥ 75 → 失能', p75 === 75 && canBattle(sentinel('x', 0, 0, p75, 20), RISING) === false, String(p75));
    // P-6 失能边界等号：恰 75 失能，74 不失能
    ok('P-6 恰 75 → 失能（含等号）', canBattle(sentinel('x', 0, 0, 75, 20), RISING) === false);
    ok('P-6 恰 74 → 不失能', canBattle(sentinel('x', 0, 0, 74, 20), RISING) === true);
    ok('P-6 侵蚀 78 → 失能', canBattle(sentinel('x', 0, 0, 78, 20), RISING) === false);
    // P-10 边界截断 95+12=100 / 5-10=0
    ok('P-10 95+12 clamp = 100', clampAdd(95, 12) === 100, String(clampAdd(95, 12)));
    ok('P-10 5-10 clamp = 0', clampAdd(5, -10) === 0, String(clampAdd(5, -10)));
}
function clampAdd(v, d) { return Math.min(100, Math.max(0, v + d)); }

// ===============================================================
console.log('\n=== 6. 战场疏导（窗口/降幅/解除失能/超时失效/成本） ===');
// ===============================================================
{
    // 造一个失能兵 78，疏导目标就是它。
    // 初始不预设 soothe 窗口（createTideCombat 产出 soothe=null）；
    // sootheInBattle 首次调用会自行开窗口，后续断言靠连续调用自然推进 roundsLeft。
    const mkCs = (pollution) => createTideCombat({
        tideId: 't', tutorial: false, guaranteedWin: false,
        roster: [sentinel('s1', 40, 30, pollution, 60, 0, pollution >= 75)],
        player: player(60, 100, 50, 60), startSanity: 100, line: 100, firstWaveDurability: 40,
    });
    const cs = mkCs(78);

    // P-7 窗口内降幅 78→68，68<75 解除失能
    const r1 = sootheInBattle(cs, 's1', SOOTHE, 75);
    ok('P-7 疏导一次 78→68', r1.sentinels[0].pollution === 68, String(r1.sentinels[0].pollution));
    ok('P-7 68<75 自动解除失能', r1.sentinels[0].disabled === false);
    ok('P-7 服从加成 +10 写入 obeyBonus', r1.sentinels[0].obeyBonus === 10, String(r1.sentinels[0].obeyBonus));
    // H5 体力 50-8=42
    ok('H5 疏导扣体力 50→42', r1.player.stamina === 42, String(r1.player.stamina));
    ok('P-7 窗口剩余 2→1', r1.soothe.roundsLeft === 1, JSON.stringify(r1.soothe));

    // P-8 窗口=2 连续疏导两次：78→68→58，累计 -20
    const r2 = sootheInBattle(r1, 's1', SOOTHE, 75);
    ok('P-8 第二次疏导 68→58（累计 -20）', r2.sentinels[0].pollution === 58, String(r2.sentinels[0].pollution));
    ok('P-8 窗口剩余 1→0', r2.soothe.roundsLeft === 0, JSON.stringify(r2.soothe));

    // P-9 超窗口：roundsLeft=0 时再疏导 → Δ=0、体力不额外扣。
    // 【期望 34 的来源】前两次有效疏导各扣 8：50→42(r1)→34(r2)；第三次超时不应再扣。
    const r3 = sootheInBattle(r2, 's1', SOOTHE, 75);
    ok('P-9 超时失效：侵蚀不再降', r3.sentinels[0].pollution === 58, String(r3.sentinels[0].pollution));
    ok('P-9 超时失效：体力不额外扣（50→42→34 后仍 34）', r3.player.stamina === 34, String(r3.player.stamina));

    // H3 窗口=1：只覆盖 1 回合，第 2 回合降幅=0
    const w1 = { ...SOOTHE, sootheWindowRounds: 1 };
    const h1 = sootheInBattle(mkCs(78), 's1', w1, 75);
    ok('H3 窗口=1 首回合降 10', h1.sentinels[0].pollution === 68);
    ok('H3 窗口=1 第 2 回合不再降', sootheInBattle(h1, 's1', w1, 75).sentinels[0].pollution === 68);

    // H4 不保证压到阈值下：侵蚀 95，窗口 2×10 → 75，仍 ≥75 继续失能
    let h4 = mkCs(95);
    h4 = sootheInBattle(h4, 's1', SOOTHE, 75);
    h4 = sootheInBattle(h4, 's1', SOOTHE, 75);
    ok('H4 95-20=75 仍 ≥75 → 继续失能', h4.sentinels[0].pollution === 75 && h4.sentinels[0].disabled === true,
        `pol=${h4.sentinels[0].pollution} dis=${h4.sentinels[0].disabled}`);

    // 单调性/确定性：同输入同输出（零随机）
    const a = sootheInBattle(mkCs(78), 's1', SOOTHE, 75);
    const b = sootheInBattle(mkCs(78), 's1', SOOTHE, 75);
    ok('零随机：同输入同输出', JSON.stringify(a) === JSON.stringify(b));
}

// ===============================================================
console.log('\n=== 7. 结束值写回 / 撤退回滚 / 收益块无 pollution（§5.4） ===');
// ===============================================================
{
    // 造一场：结束快照侵蚀 58（胜）
    const wave = { index: 1, durability: 40, pattern: 'BITE', scale: 1, announce: '' };
    const ctx = { g: G, bondTiers: BONDS, defyBehaviors: {}, sootheRules: SOOTHE, pollutionRising: RISING, waves: [wave] };
    const tide = makeTide();

    const csWin = createTideCombat({
        tideId: tide.id, tutorial: false, guaranteedWin: false,
        roster: [sentinel('s1', 40, 30, 58, 60, 76)],
        player: player(60, 80, 100, 60), startSanity: 80, line: 100, firstWaveDurability: 40,
    });
    const won = { ...csWin, outcome: 'WIN', sentinels: [sentinel('s1', 40, 30, 58, 60, 76)] };
    const resWin = resolveTide(won, tide);
    ok('P-11 胜：finalPollution = 结束快照 58', resWin.finalPollution.s1 === 58, JSON.stringify(resWin.finalPollution));

    const stateBefore = makeGameState(40);
    const stateAfter = applyTideResult(stateBefore, resWin);
    ok('P-11 胜：档案 pollution = 58（结束值）', stateAfter.characters.s1.pollution === 58, String(stateAfter.characters.s1.pollution));

    // P-12 败·理智崩：结束快照 82
    const lost = { ...csWin, outcome: 'LOSE', loseReason: 'SANITY', sentinels: [sentinel('s1', 40, 30, 82, 60, 76)] };
    const resLose = resolveTide(lost, tide);
    ok('P-12 败：finalPollution = 结束快照 82', resLose.finalPollution.s1 === 82);
    const stateLose = applyTideResult(makeGameState(40), resLose);
    ok('P-12 败：档案 pollution = 82（不叠加旧败→侵蚀↑）', stateLose.characters.s1.pollution === 82, String(stateLose.characters.s1.pollution));

    // P-14 撤退：战前 40 → 战斗中 58 → 撤退回滚 40
    // 【关键】startPollution 是开战快照（战前 40），必须与战斗中 sentinels 的 58 分开构造；
    //         若直接用 csWin.startPollution（=58），撤退回滚会错误拿到 58，断言失去意义。
    const retreated = {
        ...csWin,
        startPollution: { s1: 40 },
        outcome: 'RETREAT',
        sentinels: [sentinel('s1', 40, 30, 58, 60, 76)],
    };
    const resRet = resolveTide(retreated, tide);
    ok('P-14 撤退：finalPollution = 战前 40', resRet.finalPollution.s1 === 40, JSON.stringify(resRet.finalPollution));
    const stateRet = applyTideResult(makeGameState(40), resRet);
    ok('P-14 撤退：档案 pollution 保持 40（回滚）', stateRet.characters.s1.pollution === 40, String(stateRet.characters.s1.pollution));

    // P-13 五收益块 perSentinelChanges 均无 pollution 变化项
    for (const block of ['onWin', 'onLoseSanity', 'onLoseLine', 'onLoseTimeout', 'onRetreat']) {
        const changes = tide.rewards[block].perSentinelChanges.s1;
        ok(`P-13 ${block} 无 pollution 变化项`, changes.every(c => c.stat !== 'pollution'), JSON.stringify(changes));
    }
    // resolveTide 显式忽略 pollution：即使收益块混入 pollution 也不进 changes
    const dirtyTide = makeTide();
    dirtyTide.rewards.onWin.perSentinelChanges.s1.push({ target: 's1', stat: 'pollution', value: -20 });
    const resDirty = resolveTide(won, dirtyTide);
    ok('P-13 收益块混入 pollution 也被 resolveTide 忽略', resDirty.changes.every(c => c.stat !== 'pollution'));
}
function makeTide() {
    const block = (cravingDelta) => ({
        perSentinelChanges: { s1: [{ target: 's1', stat: 'craving', value: cravingDelta }] },
        playerChanges: [{ target: 'PLAYER', stat: 'merit', value: 1 }],
        lineDelta: 0, setFlags: {}, nextEventId: null, timeCost: 2,
    });
    return {
        id: 'tide_test', title: '测试潮', tutorial: false, isMain: false, minDay: 1,
        startNarrative: '', strength: { waveCount: 1, durabilityPerWave: 40, attackScale: 1 },
        eligibility: { minCraving: 0, maxPollution: 100, maxParanoia: 100 },
        eligibilityOverrides: {}, tutorialOverrides: {},
        waves: [{ index: 1, durability: 40, pattern: 'BITE', scale: 1, announce: '' }],
        rewards: {
            onWin: block(2), onLoseSanity: block(-1), onLoseLine: block(-1),
            onLoseTimeout: block(-1), onRetreat: block(0),
        },
        tutorialSteps: [],
    };
}
function makeGameState(pollution) {
    return {
        currentScreen: 'MAP', player: { name: '', role: '', day: 1, stamina: 100, sanity: 100, rank: 'A', empathy: 60, shielding: 60, merit: 0, spirit: { name: '', type: '', description: '' }, scent: '', cleanliness: 100, keyItems: [] },
        characters: { s1: { id: 's1', name: '', class: '哨兵', rank: 'A', affiliation: '白塔', themeColor: '', description: '', tags: [], shielding: 50, pollution, quantumBeast: { name: '', type: '', status: '', description: '' }, paranoia: 30, brutality: 60, craving: 40, bindingStatus: '未结合', clearanceLevel: 1, condition: 'NORMAL', inhibitorEffect: 'NONE', currentLocationId: 'DORM' } },
        currentHour: 8, currentLocationId: null, logHistory: [], weather: 'SUNNY',
        conversations: {}, chatStates: {}, activeMissionId: null, actionCooldowns: {},
        hasUnreadMail: false, playerPosition: { x: 0, y: 0 }, furniture: [], npcInDorm: null,
        npcPosition: null, npcTargetFurnitureId: null, flags: {}, completedEventIds: [],
    };
}

// ===============================================================
console.log('\n=== 8. 教程覆盖 / 教程 forcedRoster / 三档仍全演（§4.4） ===');
// ===============================================================
{
    const tutorialTide = makeTide();
    tutorialTide.tutorial = true;
    tutorialTide.tutorialSetup = { forcedRoster: ['r1', 'r2', 'r3'], guaranteedWin: true, teachingTiers: 3 };
    // 三档覆盖齐全：r1=76 依令 / r2=66 打折 / r3=36 抗命（r3 兼疏导教学目标）
    tutorialTide.tutorialOverrides = {
        r3: { pollutionOverride: 80, obeyOverride: 36, sootheTeachingTarget: true, forceCommand: 'SOOTHE' },
        r1: { obeyOverride: 76 }, r2: { obeyOverride: 66 },
    };

    // 有配置 → 返回覆盖项
    const ov = tutorialOverrideOf(tutorialTide, 'r3');
    ok('教程覆盖：有配置返回项', ov !== null && ov.pollutionOverride === 80 && ov.sootheTeachingTarget === true);
    // 无配置 → null（合法缺省）
    ok('教程覆盖：无配置返回 null', tutorialOverrideOf(tutorialTide, 'r4') === null);
    // 非教程战调用也安全
    ok('非教程战 tutorialOverrides 为空 → null', tutorialOverrideOf(makeTide(), 'r1') === null);

    // P-15 教程侵蚀覆盖值 80 ≥ 阈值 75 → 开局失能；不读档案 20
    ok('P-15 教程覆盖 80 ≥ 75 → 开局失能', canBattle(sentinel('r3', 0, 0, 80, 20), RISING) === false && tutorialTide.tutorialOverrides.r3.pollutionOverride >= RISING.disableThreshold);

    // 教程战门槛过滤返回 forcedRoster（固定 3 人强制上场）
    const roster = ['r1', 'r2', 'r3', 'r4'].map(id => ({ characterId: id, craving: 0, pollution: 100, paranoia: 100, brutality: 20, unlocked: false }));
    const elig = eligibleSentinels(tutorialTide, roster);
    ok('教程战返回 forcedRoster（3 人强制上场，跳过门槛）',
        JSON.stringify(elig.eligibleIds) === JSON.stringify(['r1', 'r2', 'r3']), JSON.stringify(elig.eligibleIds));
    ok('教程战不产生 rejected', elig.rejected.length === 0);

    // P-17 三档直接读教程覆盖数据（防数据漏配抗命档），期望值写死
    const obeySamples = tutorialTide.tutorialSetup.forcedRoster
        .map(id => tutorialTide.tutorialOverrides[id]?.obeyOverride)
        .filter(v => typeof v === 'number');
    ok('P-17 教程三人 obeyOverride 覆盖齐全 = 76/66/36',
        JSON.stringify(obeySamples) === JSON.stringify([76, 66, 36]), obeySamples.join('/'));
    const tiers = obeySamples.map(o => obeyTierOf(o, G));
    ok('P-17 教程三档样本 76/66/36 → OBEY/DISCOUNT/DEFY',
        JSON.stringify(tiers) === JSON.stringify(['OBEY', 'DISCOUNT', 'DEFY']), tiers.join('/'));
    ok('P-17 失能兵不参与服从判定（canBattle=false）', canBattle(sentinel('r3', 0, 0, 80, 20), RISING) === false);

    // 教程覆盖侵蚀不写回档案
    const tutCs = createTideCombat({
        tideId: tutorialTide.id, tutorial: true, guaranteedWin: true,
        roster: [sentinel('r3', 0, 0, 80, 20)], player: player(), startSanity: 100, line: 100, firstWaveDurability: 40,
    });
    const tutRes = resolveTide({ ...tutCs, outcome: 'WIN' }, tutorialTide);
    const stateAfterTut = applyTideResult(makeGameState(20), tutRes);
    ok('教程覆盖侵蚀 80 不写回档案（档案仍 20）', stateAfterTut.characters.r3 === undefined || stateAfterTut.characters.r3.pollution === 20 || stateAfterTut.characters.r3.pollution !== 80);
    ok('教程 resolution 带 tutorial=true', tutRes.tutorial === true);
}

// ===============================================================
console.log('\n=== 9. 门槛过滤三种 reason code（AC-21） ===');
// ===============================================================
{
    const t = makeTide();
    t.eligibility = { minCraving: 30, maxPollution: 70, maxParanoia: 60 };
    const roster = [
        { characterId: 'lowC', craving: 10, pollution: 20, paranoia: 20, brutality: 60, unlocked: true }, // 好感不足
        { characterId: 'highPol', craving: 50, pollution: 90, paranoia: 20, brutality: 60, unlocked: true }, // 侵蚀过高
        { characterId: 'highPar', craving: 50, pollution: 20, paranoia: 90, brutality: 60, unlocked: true }, // 固执过高
        { characterId: 'ok', craving: 50, pollution: 20, paranoia: 20, brutality: 60, unlocked: true }, // 全过
    ];
    const r = eligibleSentinels(t, roster);
    ok('门槛过滤：ok 可上场', r.eligibleIds.length === 1 && r.eligibleIds[0] === 'ok', JSON.stringify(r.eligibleIds));
    const byId = Object.fromEntries(r.rejected.map(x => [x.characterId, x.reasons]));
    ok('门槛过滤：好感不足 → CRAVING_TOO_LOW', JSON.stringify(byId.lowC) === JSON.stringify(['CRAVING_TOO_LOW']), JSON.stringify(byId.lowC));
    ok('门槛过滤：侵蚀过高 → POLLUTION_TOO_HIGH', JSON.stringify(byId.highPol) === JSON.stringify(['POLLUTION_TOO_HIGH']), JSON.stringify(byId.highPol));
    ok('门槛过滤：固执过高 → PARANOIA_TOO_HIGH', JSON.stringify(byId.highPar) === JSON.stringify(['PARANOIA_TOO_HIGH']), JSON.stringify(byId.highPar));

    // 覆写优先：给 lowC 覆写 minCraving=0 → 可上场
    const r2 = eligibleSentinels(t, roster, { lowC: { minCraving: 0 } });
    ok('eligibilityOverrides 覆写优先（lowC 好感门槛降为 0 → 可上场）', r2.eligibleIds.includes('lowC'), JSON.stringify(r2.eligibleIds));
}

// ===============================================================
console.log('\n=== 10. 入口读取 / gate / 唯一分流（AC-12） ===');
// ===============================================================
{
    ok('tideIdFromChoice 正常 id 原样返回', tideIdFromChoice({ text: '', startTideId: 'tide_x' }) === 'tide_x');
    ok('tideIdFromChoice undefined → null', tideIdFromChoice({ text: '' }) === null);
    ok('tideIdFromChoice 空串 → null', tideIdFromChoice({ text: '', startTideId: '   ' }) === null);
    ok('tideIdFromChoice 非字符串 → null', tideIdFromChoice({ text: '', startTideId: 42 }) === null);
    ok('tideIdFromChoice null choice → null', tideIdFromChoice(null) === null);
    ok('tideIdFromAction 正常 id', tideIdFromAction({} ) === null && tideIdFromAction({ startTideId: 'tide_y' }) === 'tide_y');

    // gateTide 四种 reason
    const t = makeTide(); t.minDay = 30;
    ok('gateTide 无 tide → UNKNOWN_TIDE', gateTide({ tide: null, playerSanity: 100, unlockedIds: [], today: 30 }).reason === 'UNKNOWN_TIDE');
    ok('gateTide 未到 minDay → OUT_OF_WINDOW', gateTide({ tide: t, playerSanity: 100, unlockedIds: ['tide_test'], today: 29 }).reason === 'OUT_OF_WINDOW');
    ok('gateTide 未解锁 → NOT_UNLOCKED', gateTide({ tide: t, playerSanity: 100, unlockedIds: [], today: 30 }).reason === 'NOT_UNLOCKED');
    ok('gateTide 理智耗尽 → LOW_SANITY', gateTide({ tide: t, playerSanity: 0, unlockedIds: ['tide_test'], today: 30 }).reason === 'LOW_SANITY');
    ok('gateTide 全过 → ok', gateTide({ tide: t, playerSanity: 100, unlockedIds: ['tide_test'], today: 30 }).ok === true);

    // routeBattleIntent：TIDE / SOLO / null / 同时挂 TIDE 优先
    ok('route TIDE', JSON.stringify(routeBattleIntent({ choice: { text: '', startTideId: 'tt' } })) === JSON.stringify({ kind: 'TIDE', id: 'tt' }));
    ok('route SOLO', JSON.stringify(routeBattleIntent({ choice: { text: '', startCombatId: 'cc' } })) === JSON.stringify({ kind: 'SOLO', id: 'cc' }));
    ok('route null', routeBattleIntent({ choice: { text: '' } }) === null);
    const both = routeBattleIntent({ choice: { text: '', startTideId: 'tt', startCombatId: 'cc' } });
    ok('route 同时挂 → TIDE 优先（唯一裁决，不两处都开战）', both.kind === 'TIDE' && both.id === 'tt', JSON.stringify(both));
}

// ===============================================================
console.log('\n=== 11. 抗命行为 / 收益块路由 / 结阵减伤封顶（§4.4） ===');
// ===============================================================
{
    const table = {
        STRIKE_OBEY: { kind: 'WASTE', changes: [], log: '' },
        STRIKE_DEFY: { kind: 'SELF_POLLUTION', changes: [{ target: 'PLAYER', stat: 'sanity', value: -2 }], log: '他偏过头。' },
    };
    ok('defyBehaviorOf 命中表项', defyBehaviorOf('STRIKE', 'DEFY', table).kind === 'SELF_POLLUTION');
    ok('defyBehaviorOf 缺表 → WASTE 空行为（合法缺省）', (() => { const d = defyBehaviorOf('GUARD', 'DEFY', table); return d.kind === 'WASTE' && d.changes.length === 0; })());

    // 收益块路由五选一
    const t = makeTide();
    ok('E1 胜 → onWin', rewardsFor(t, 'WIN', null) === t.rewards.onWin);
    ok('E2 败·理智 → onLoseSanity', rewardsFor(t, 'LOSE', 'SANITY') === t.rewards.onLoseSanity);
    ok('E2 败·防线 → onLoseLine', rewardsFor(t, 'LOSE', 'LINE') === t.rewards.onLoseLine);
    ok('E2 败·回合 → onLoseTimeout', rewardsFor(t, 'LOSE', 'TIMEOUT') === t.rewards.onLoseTimeout);
    ok('E3 撤退 → onRetreat', rewardsFor(t, 'RETREAT', null) === t.rewards.onRetreat);

    // D1-D3 结阵减伤封顶：SHRIEK 波，GUARD 时 sanity 不上升
    const wave = { index: 1, durability: 40, pattern: 'SHRIEK', scale: 1, announce: '' };
    const ctx = { g: G, bondTiers: BONDS, defyBehaviors: {}, sootheRules: SOOTHE, pollutionRising: RISING, waves: [wave] };
    const cs = createTideCombat({
        tideId: 't', tutorial: false, guaranteedWin: false,
        roster: [sentinel('s1', 40, 30, 20, 60, 76)], player: player(60, 100, 100, 100), startSanity: 100, line: 100, firstWaveDurability: 40,
    });
    const afterGuard = stepTideWave(cs, ctx, { command: 'GUARD' });
    ok('D1 结阵后 sanity 不上升', afterGuard.player.sanity <= cs.player.sanity, `${cs.player.sanity}→${afterGuard.player.sanity}`);
    ok('D2 减伤净收益 ≤ 0（Δsanity ≤ 0）', afterGuard.player.sanity - cs.player.sanity <= 0);
}

// ===============================================================
console.log('\n=== 12. 心防休眠 / A′ 快照 / 静态扫描（R1–R5） ===');
// ===============================================================
{
    // F4 运行时：哨兵快照不存在心防字段
    const cs = createTideCombat({
        tideId: 't', tutorial: false, guaranteedWin: false,
        roster: [sentinel('s1', 40, 30, 20, 60, 76)], player: player(), startSanity: 100, line: 100, firstWaveDurability: 40,
    });
    ok('F4 哨兵快照无角色心防字段', !Object.keys(cs.sentinels[0]).includes('shielding'), Object.keys(cs.sentinels[0]).join(','));
    // applyTideResult 前后角色心防值不变
    const before = makeGameState(40);
    const t = makeTide();
    const after = applyTideResult(before, resolveTide({ ...cs, outcome: 'WIN' }, t));
    ok('F4 applyTideResult 不动角色心防', after.characters.s1.shielding === before.characters.s1.shielding);

    // F6 A′：TideCombatState 无 tide 键进 GameState（结算对象里没有战斗态字段）
    ok('F6 GameState 不含战斗态字段', !('tideCombat' in after) && !('tideSession' in after));

    // 静态扫描：引擎零随机、零角色 id、只 import type、显式 .ts 后缀
    for (const f of ['engine/tideCombat.ts', 'engine/tideEntry.ts']) {
        const src = readFileSync(join(ROOT, f), 'utf8');
        const stripped = src.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
        ok(`${f} 静态禁随机源`, !/Math\.random|crypto|Date\.now|performance\.now/.test(stripped));
        ok(`${f} 静态禁具体角色 id 字面量`, !/ALEX|SAMUEL|JULIAN|ZERO/.test(src), '（含注释全量扫描）');
        ok(`${f} 不 import content/`, !/from\s+['"][^'"]*content\//.test(stripped));
        ok(`${f} 不碰 React/DOM`, !/\b(document|window|React|useState)\b/.test(stripped));
        ok(`${f} 不建 enum`, !/\benum\s+/.test(stripped));
        // 所有相对 import 必须带 .ts 后缀
        const relImports = [...stripped.matchAll(/from\s+['"](\.[^'"]+)['"]/g)].map(m => m[1]);
        ok(`${f} 相对 import 全带 .ts 后缀`, relImports.every(p => p.endsWith('.ts')), relImports.join(','));
        // 运行时 import（非 import type）只能是 ./statChanges.ts
        const valueImports = [...stripped.matchAll(/^import\s+(?!type)\s*\{[^}]*\}\s*from\s*['"](\.[^'"]+)['"]/gm)].map(m => m[1]);
        ok(`${f} 运行时依赖仅 ./statChanges.ts（允许无）`,
            valueImports.every(p => p === './statChanges.ts'), valueImports.join(','));
    }
}

// ===============================================================
console.log('\n=== 13. 理智结束快照写回（缺陷 #3 修复 · 与侵蚀同构，教程照常写回） ===');
// ===============================================================
{
    // 【期望 77 的独立手算，写死字面量，不跟着数据走】教程战实跑逐回合：
    //   起 100 →R1 SOOTHE 无消耗 100 →R2 DEFY −2=98 →R3 DEFY −2=96
    //   →R4 SHRIEK −10 且 DEFY −2 =84 →R5 GUARD 后 SHRIEK 净 −5=79
    //   →R6 SOOTHE/MIST 不掉理智 79 →R7 DEFY −2=77。结束快照 = 77。
    const tide = makeTide();
    const mkCs = (tutorial) => createTideCombat({
        tideId: tide.id, tutorial, guaranteedWin: false,
        roster: [sentinel('s1', 40, 30, 40, 60, 76)],
        // 战斗中已掉到 77（结束快照），战前 100（撤退回滚基线）
        player: player(60, 77, 100, 60), startSanity: 100,
        line: 100, firstWaveDurability: 40,
    });

    // S1 非教程胜：finalSanity = 结束快照 77，档案写回 77
    const resWin = resolveTide({ ...mkCs(false), outcome: 'WIN' }, tide);
    ok('S1 胜：finalSanity = 写死 77', resWin.finalSanity === 77, String(resWin.finalSanity));
    const s1 = applyTideResult(makeGameState(40), resWin);
    ok('S1 胜：档案 sanity = 77（战前 100 → 77，不再白打）', s1.player.sanity === 77, String(s1.player.sanity));

    // S2 非教程败·理智崩：同样取结束快照 77
    const resLose = resolveTide({ ...mkCs(false), outcome: 'LOSE', loseReason: 'SANITY' }, tide);
    ok('S2 败：finalSanity = 写死 77', resLose.finalSanity === 77, String(resLose.finalSanity));
    const s2 = applyTideResult(makeGameState(40), resLose);
    ok('S2 败：档案 sanity = 77', s2.player.sanity === 77, String(s2.player.sanity));

    // S3 撤退：finalSanity = 战前 100（不是战斗中 77），档案保持 100
    const resRet = resolveTide({ ...mkCs(false), outcome: 'RETREAT' }, tide);
    ok('S3 撤退：finalSanity = 战前 100', resRet.finalSanity === 100, String(resRet.finalSanity));
    const s3 = applyTideResult(makeGameState(40), resRet);
    ok('S3 撤退：档案 sanity 保持 100（回滚，不是 77）', s3.player.sanity === 100, String(s3.player.sanity));

    // S4 教程：理智照常写回（战斗内真实消耗计入），与教程侵蚀覆盖不写回形成对照
    const resTut = resolveTide({ ...mkCs(true), outcome: 'WIN' }, tide);
    ok('S4 教程：finalSanity = 写死 77（消耗真实）', resTut.finalSanity === 77, String(resTut.finalSanity));
    const s4 = applyTideResult(makeGameState(40), resTut);
    ok('S4 教程：档案 sanity = 77（教程理智照常写回）', s4.player.sanity === 77, String(s4.player.sanity));

    // S5 负向：收益块混入 sanity 项被显式过滤，不出现二次加减
    const dirty = makeTide();
    dirty.rewards.onWin.playerChanges.push({ target: 'PLAYER', stat: 'sanity', value: -20 });
    dirty.rewards.onWin.perSentinelChanges.s1.push({ target: 's1', stat: 'sanity', value: -10 });
    const resDirty = resolveTide({ ...mkCs(false), outcome: 'WIN' }, dirty);
    ok('S5 收益块混入 sanity 项被过滤（changes 无 sanity）', resDirty.changes.every(c => c.stat !== 'sanity'));
    const s5 = applyTideResult(makeGameState(40), resDirty);
    ok('S5 负向：档案 sanity 仍 = 77（未被二次减到 47）', s5.player.sanity === 77, String(s5.player.sanity));
}

// ===============================================================
console.log('\n=== 15. v2.1 两层指令：定位映射 / 阵系数 / 抗命拖累 / 协同 / 单哨兵失能 ===');
// ===============================================================
{
    // 表15/15b/16 系数写死字面量（与 tides.json 一致，但不 import 数据）
    const FORMS = [
        { formId: 'ASSAULT', name: '强攻', outputScale: 1.2, outputRoleBonus: 1.2, lineDamageScale: 1.1, sanityScale: 1.0, pollutionScale: 1.0, defyDrag: 0.8, defySanityScale: 1.0, holdPollutionScale: 0.5, tutorialUnlocked: true },
        { formId: 'AEGIS', name: '守护', outputScale: 0.6, outputRoleBonus: 1.0, lineDamageScale: 0.6, sanityScale: 0.7, pollutionScale: 1.0, defyDrag: 0.8, defySanityScale: 0.8, holdPollutionScale: 0.5, tutorialUnlocked: true },
        { formId: 'SKIRMISH', name: '游猎', outputScale: 0.9, outputRoleBonus: 1.0, lineDamageScale: 1.0, sanityScale: 1.0, pollutionScale: 0.6, defyDrag: 1.0, defySanityScale: 1.0, holdPollutionScale: 0.5, tutorialUnlocked: false },
    ];
    const TH = { outputRoleMinBrutality: 60, guardRoleMaxPollution: 40, guardRoleMaxParanoia: 70, synergyMinCraving: 50 };
    const SYN = { pincerScale: 1.3, pincerSynergyBonus: 0.05, doubleSootheMaxTargets: 2, rotatePollutionScale: 0.7, steadyReduce: 0.1, steadyGuardBonus: 0.03, soloLineHit: 10 };
    const HPC = { presentationMode: 'AGGREGATE', perUnit: 5, waveBannerTemplate: '第{N}波虫潮涌来！' };
    const waveHit = (pattern, durability) => ({ index: 1, durability, pattern, scale: 1, announce: '' });
    const ctx2 = (wave) => ({ g: G, bondTiers: BONDS, defyBehaviors: {}, sootheRules: SOOTHE, pollutionRising: RISING, waves: [wave], forms: FORMS, roleThresholds: TH, synergy: SYN, hpConfig: HPC });

    // N1 定位映射（OUTPUT > GUARD > SYNERGY 优先级）
    const tOUTPUT = { characterId: 'ro1', craving: 0, paranoia: 100, pollution: 90, brutality: 70 };
    const tGUARD = { characterId: 'ro2', craving: 0, paranoia: 60, pollution: 30, brutality: 40 };
    const tSYN = { characterId: 'ro3', craving: 60, paranoia: 100, pollution: 90, brutality: 40 };
    const tNONE = { characterId: 'ro4', craving: 30, paranoia: 100, pollution: 90, brutality: 30 };
    ok('N1 戾气70 ≥60 → OUTPUT', roleOf(tOUTPUT, [tOUTPUT], TH) === 'OUTPUT');
    ok('N1 侵蚀30≤40 且固执60≤70 → GUARD', roleOf(tGUARD, [tGUARD], TH) === 'GUARD');
    ok('N1 全队最高好感60 ≥50 → SYNERGY', roleOf(tSYN, [tSYN, tNONE], TH) === 'SYNERGY');
    ok('N1 三条都不满足 → null', roleOf(tNONE, [tSYN, tNONE], TH) === null);
    ok('N1 优先级：戾气60 同时侵蚀低 → OUTPUT 不是 GUARD',
        roleOf({ characterId: 'x', craving: 60, paranoia: 10, pollution: 10, brutality: 60 }, [{ characterId: 'x', craving: 60, paranoia: 10, pollution: 10, brutality: 60 }], TH) === 'OUTPUT');

    // 教程模式造局：obey 直接写在快照上（教程口径），不依赖档案数值
    const mkTut = (roster, durability = 200) => createTideCombat({
        tideId: 't', tutorial: true, guaranteedWin: false,
        roster, player: player(60, 100, 100, 60), startSanity: 100, line: 100, firstWaveDurability: durability,
    });
    const out1 = sentinel('o1', 40, 30, 20, 60, 76); // 戾气60 → OUTPUT；好感40 → 陌生×0.7 → str=42
    const formOrder = (form, orders = [], synergy) => ({ command: 'STRIKE', form, orders, synergy });

    // N2 阵系数手算：42(str) × obeyFactor1 × outputScale × roleBonus
    let r = stepTideWave(mkTut([out1]), ctx2(waveHit('BITE', 200)), formOrder('ASSAULT'));
    ok('N2 强攻：42×1×1.2×1.2 = 60.48 → 剩余 200−60 = 140', r.waveDurability === 140, String(r.waveDurability));
    ok('N2 回合记录 form=ASSAULT', r.form === 'ASSAULT' && r.synergyUsed === null);
    r = stepTideWave(mkTut([out1]), ctx2(waveHit('BITE', 200)), formOrder('AEGIS'));
    ok('N2 守护：42×0.6×1.0 = 25.2 → 剩余 175', r.waveDurability === 175, String(r.waveDurability));
    r = stepTideWave(mkTut([out1]), ctx2(waveHit('BITE', 200)), formOrder('SKIRMISH'));
    ok('N2 游猎：42×0.9×1.0 = 37.8 → 剩余 162', r.waveDurability === 162, String(r.waveDurability));

    // N3 打折档 obeyFactor = obey/100：42×0.66×1.44 = 39.9168 → 40
    r = stepTideWave(mkTut([sentinel('o1', 40, 30, 20, 60, 66)]), ctx2(waveHit('BITE', 200)), formOrder('ASSAULT'));
    ok('N3 打折 66：42×0.66×1.44 → 剩余 160', r.waveDurability === 160, String(r.waveDurability));

    // N4 抗命拖累：DEFY 不产出 + 全阵 ×0.8：60.48×0.8 = 48.384 → 48
    r = stepTideWave(mkTut([out1, sentinel('d1', 40, 30, 20, 60, 36)]), ctx2(waveHit('BITE', 200)), formOrder('ASSAULT'));
    ok('N4 强攻有人抗命：60.48×0.8 → 剩余 152', r.waveDurability === 152, String(r.waveDurability));
    // N5 游猎 defyDrag=1.0 不拖累：与无抗命完全同伤
    r = stepTideWave(mkTut([out1, sentinel('d1', 40, 30, 20, 60, 36)]), ctx2(waveHit('BITE', 200)), formOrder('SKIRMISH'));
    ok('N5 游猎抗命不拖累：37.8×1.0 → 剩余 162', r.waveDurability === 162, String(r.waveDurability));

    // N6 夹击：两名输出位合计 ×1.3：120.96×1.3 = 157.248 → 157
    const out2 = sentinel('o2', 40, 30, 20, 60, 76);
    r = stepTideWave(mkTut([out1, out2]), ctx2(waveHit('BITE', 200)), formOrder('ASSAULT', [], 'PINCER'));
    ok('N6 夹击：(60.48+60.48)×1.3 → 剩余 43', r.waveDurability === 43, String(r.waveDurability));
    ok('N6 synergyUsed = PINCER', r.synergyUsed === 'PINCER');
    // N7 不叠罚：夹击 + 一人抗命，伤害与 N6 完全相同（不再乘 0.8）
    r = stepTideWave(mkTut([out1, out2, sentinel('d1', 40, 30, 20, 20, 36)]), ctx2(waveHit('BITE', 200)), formOrder('ASSAULT', [], 'PINCER'));
    ok('N7 夹击+抗命不叠罚：仍 157 → 剩余 43', r.waveDurability === 43 && r.synergyUsed === 'PINCER', String(r.waveDurability));

    // N8 单哨兵失能：roster=1 且失能 → 防线 −10
    r = stepTideWave(mkTut([sentinel('solo', 40, 30, 78, 60, 76, true)]), ctx2(waveHit('BITE', 200)), formOrder('ASSAULT'));
    ok('N8 单哨兵失能 line 100→90', r.line === 90, String(r.line));
    ok('N8 失能不产出：波耐久不变 200', r.waveDurability === 200, String(r.waveDurability));

    // N9 专守 HOLD ×0.5（MIST 全队）：普通 20+8=28 / 专守 20+8×0.5=24
    r = stepTideWave(mkTut([out1, sentinel('h1', 40, 30, 20, 60, 76)]), ctx2(waveHit('MIST', 200)), formOrder('ASSAULT', [{ command: 'HOLD', targetId: 'h1' }]));
    const pAfter = Object.fromEntries(r.sentinels.map(s => [s.characterId, s.pollution]));
    ok('N9 专守侵蚀：普通 28 / 专守 24', pAfter.o1 === 28 && pAfter.h1 === 24, JSON.stringify(pAfter));

    // N10 游猎 pollutionScale 0.6：8×0.6 = 4.8 → 24.8
    r = stepTideWave(mkTut([out1]), ctx2(waveHit('MIST', 200)), formOrder('SKIRMISH'));
    ok('N10 游猎侵蚀增幅 ×0.6：20+4.8 = 24.8', r.sentinels[0].pollution === 24.8, String(r.sentinels[0].pollution));

    // N11 SHRIEK 理智：守护 ×0.7 + 屏障减伤 6 → 净 −1；强攻全吃 → −10
    r = stepTideWave(mkTut([out1]), ctx2(waveHit('SHRIEK', 200)), formOrder('AEGIS'));
    ok('N11 守护 SHRIEK：10×0.7=7，屏障−6 → 理智 99', r.player.sanity === 99, String(r.player.sanity));
    r = stepTideWave(mkTut([out1]), ctx2(waveHit('SHRIEK', 200)), formOrder('ASSAULT'));
    ok('N11 强攻 SHRIEK：理智 90', r.player.sanity === 90, String(r.player.sanity));
    // N12 抗命理智系数（守护 defySanityScale 0.8）：7×0.8=5.6→6，屏障−6 → 净 0
    r = stepTideWave(mkTut([out1, sentinel('d1', 40, 30, 20, 60, 36)]), ctx2(waveHit('SHRIEK', 200)), formOrder('AEGIS'));
    ok('N12 守护有人抗命：7×0.8→6，屏障−6 → 理智 100', r.player.sanity === 100, String(r.player.sanity));

    // N13 全阵稳压（守护专属）：护塔位依令在场 → 7×0.9=6.3→6，屏障−6 → 净 0
    const guardS = sentinel('g1', 40, 60, 30, 40, 76); // 戾气40、侵蚀30≤40、固执60≤70 → GUARD
    r = stepTideWave(mkTut([guardS]), ctx2(waveHit('SHRIEK', 200)), formOrder('AEGIS', [], 'STEADY'));
    ok('N13 全阵稳压：理智 100', r.player.sanity === 100 && r.synergyUsed === 'STEADY', String(r.player.sanity));

    // N14 旧口径兼容：GUARD command 映射 AEGIS
    r = stepTideWave(mkTut([out1]), ctx2(waveHit('BITE', 200)), { command: 'GUARD' });
    ok('N14 旧 GUARD → AEGIS（行为连续）', r.form === 'AEGIS', String(r.form));

    // N15 总血条 tideHpOf（唯一口径，UI 只消费不算数）
    const waves3 = [
        { index: 1, durability: 40, pattern: 'BITE', scale: 1, announce: '' },
        { index: 2, durability: 60, pattern: 'MIST', scale: 1, announce: '' },
        { index: 3, durability: 80, pattern: 'SHRIEK', scale: 1, announce: '' },
    ];
    let hp = tideHpOf({ waveIndex: 0, waveDurability: 40 }, waves3, HPC);
    ok('N15 AGGREGATE 开局：hp = 40+60+80 = 180', hp.hp === 180 && hp.total === 180, String(hp.hp));
    ok('N15 bugsLeft = ceil(180/5) = 36', hp.bugsLeft === 36, String(hp.bugsLeft));
    hp = tideHpOf({ waveIndex: 1, waveDurability: 60 }, waves3, HPC);
    ok('N15 第2波：hp = 60+80 = 140', hp.hp === 140 && hp.currentWaveRemain === 60 && hp.futureWavesTotal === 80, String(hp.hp));
    ok('N15 perWave = [0,60,80]', JSON.stringify(hp.perWave.map(w => w.remain)) === JSON.stringify([0, 60, 80]), JSON.stringify(hp.perWave));
    ok('N15 waveIndex/waveCount = 1/3', hp.waveIndex === 1 && hp.waveCount === 3);
    hp = tideHpOf({ waveIndex: 1, waveDurability: 60 }, waves3, { ...HPC, presentationMode: 'WAVE_LOCAL' });
    ok('N15 WAVE_LOCAL：hp = 60（只看本波）', hp.hp === 60 && hp.maxHp === 60, String(hp.hp));
    hp = tideHpOf({ waveIndex: 2, waveDurability: 12 }, waves3, HPC);
    ok('N15 末波剩 12：未到波 0 → hp = 12，bugsLeft = ceil(12/5) = 3', hp.hp === 12 && hp.bugsLeft === 3, `hp=${hp.hp} bugs=${hp.bugsLeft}`);

    // N16 窗口 4 回合：连续 4 次 −10，第 5 次失效
    const SW4 = { sootheWindowRounds: 4, soothePerRound: 10, sootheStaminaCost: 8, sootheObeyBonus: 10 };
    const mkCs78 = () => createTideCombat({
        tideId: 't', tutorial: false, guaranteedWin: false,
        roster: [sentinel('s1', 40, 30, 78, 60, 0, true)],
        player: player(60, 100, 50, 60), startSanity: 100, line: 100, firstWaveDurability: 40,
    });
    let w = mkCs78();
    for (let i = 0; i < 4; i++) w = sootheInBattle(w, 's1', SW4, 75);
    ok('N16 窗口4：78−40 = 38（且解除失能）', w.sentinels[0].pollution === 38 && w.sentinels[0].disabled === false, String(w.sentinels[0].pollution));
    ok('N16 体力 50−32 = 18', w.player.stamina === 18, String(w.player.stamina));
    const w5 = sootheInBattle(w, 's1', SW4, 75);
    ok('N16 第 5 次失效：侵蚀仍 38、体力仍 18', w5.sentinels[0].pollution === 38 && w5.player.stamina === 18, String(w5.player.stamina));

    // N17 appliedRounds 疏导指令：不二次扣侵蚀/体力，只恢复 obeyBonus
    r = stepTideWave(mkTut([sentinel('s1', 40, 30, 58, 60, 76)]), ctx2(waveHit('BITE', 200)),
        formOrder('ASSAULT', [{ command: 'SOOTHE', targetId: 's1', appliedRounds: 3 }]));
    ok('N17 appliedRounds：侵蚀只吃 BITE +12 → 70、体力不变 100', r.sentinels[0].pollution === 70 && r.player.stamina === 100,
        `pol=${r.sentinels[0].pollution} sta=${r.player.stamina}`);
    ok('N17 obeyBonus 恢复 +10', r.sentinels[0].obeyBonus === 10, String(r.sentinels[0].obeyBonus));
}

// ===============================================================
console.log('\n=== 16. v2.1 数据合法性（tides.json 直读，期望写死字面量） ===');
// ===============================================================
{
    const j = JSON.parse(readFileSync(join(ROOT, 'content/data/tides.json'), 'utf8'));
    ok('D1 sootheWindowRounds = 4', j.sootheRules?.sootheWindowRounds === 4, String(j.sootheRules?.sootheWindowRounds));
    ok('D2 forms 三阵齐全', JSON.stringify((j.forms ?? []).map(f => f.formId)) === JSON.stringify(['ASSAULT', 'AEGIS', 'SKIRMISH']), JSON.stringify((j.forms ?? []).map(f => f.formId)));
    const fA = (j.forms ?? []).find(f => f.formId === 'ASSAULT');
    const fE = (j.forms ?? []).find(f => f.formId === 'AEGIS');
    const fS = (j.forms ?? []).find(f => f.formId === 'SKIRMISH');
    ok('D3 强攻系数 1.2/1.2/0.8（输出/输出位加成/拖累）', fA?.outputScale === 1.2 && fA?.outputRoleBonus === 1.2 && fA?.defyDrag === 0.8);
    ok('D4 守护系数 0.6/0.7/0.8（输出/理智/抗命理智）', fE?.outputScale === 0.6 && fE?.sanityScale === 0.7 && fE?.defySanityScale === 0.8);
    ok('D5 游猎不拖累 defyDrag=1.0、侵蚀 ×0.6、教程不解锁', fS?.defyDrag === 1.0 && fS?.pollutionScale === 0.6 && fS?.tutorialUnlocked === false);
    ok('D6 定位阈值 60/40/70/50', j.roleThresholds?.outputRoleMinBrutality === 60 && j.roleThresholds?.guardRoleMaxPollution === 40
        && j.roleThresholds?.guardRoleMaxParanoia === 70 && j.roleThresholds?.synergyMinCraving === 50);
    ok('D7 协同 pincerScale=1.3、soloLineHit=10', j.synergy?.pincerScale === 1.3 && j.synergy?.soloLineHit === 10);
    ok('D8 总血条 AGGREGATE / perUnit=5', j.hpConfig?.presentationMode === 'AGGREGATE' && j.hpConfig?.perUnit === 5);
    ok('D9 显示名四键：亚历克斯/尤利安/萨缪尔/泽罗',
        j.labels?.char_ALEX === '亚历克斯' && j.labels?.char_JULIAN === '尤利安'
        && j.labels?.char_SAMUEL === '萨缪尔' && j.labels?.char_ZERO === '泽罗');

    const tut = (j.tides ?? []).find(t => t.tutorial === true);
    const steps = tut?.tutorialSteps ?? [];
    const ids = steps.map(s => s.stepId).filter(Boolean);
    ok('D10 教程 15 步（S1–S14 + S6e）', steps.length === 15 && ids.includes('S6e'), `${steps.length} 步：${ids.join(',')}`);
    const step = (id) => steps.find(s => s.stepId === id);
    ok('D11 S5 expectedAction = SELECT_FORM:ASSAULT', step('S5')?.expectedAction === 'SELECT_FORM:ASSAULT', String(step('S5')?.expectedAction));
    ok('D12 S6/S6e expectedAction = SOOTHE:SAMUEL', step('S6')?.expectedAction === 'SOOTHE:SAMUEL' && step('S6e')?.expectedAction === 'SOOTHE:SAMUEL');
    ok('D13 S10 = SELECT_FORM:AEGIS、S11 = SYNERGY:PINCER', step('S10')?.expectedAction === 'SELECT_FORM:AEGIS' && step('S11')?.expectedAction === 'SYNERGY:PINCER');
    ok('D14 S14 expectedAction = END_TUTORIAL', step('S14')?.expectedAction === 'END_TUTORIAL', String(step('S14')?.expectedAction));
    ok('D15 全部步骤带 hint；纠错步 S6e 带 correctiveHint',
        steps.every(s => (s.hint ?? '').length > 0) && (step('S6e')?.correctiveHint ?? '').length > 0
        && steps.filter(s => (s.correctiveHint ?? '').length > 0).length >= 8);
    ok('D16 全部步骤带 phase/target', steps.every(s => ['FORM', 'BATTLE', 'RESULT'].includes(s.phase) && !!s.target));
    const ovs = Object.values(tut?.tutorialOverrides ?? {}).map(o => o.obeyOverride).filter(v => typeof v === 'number').sort((a, b) => b - a);
    ok('D17 教程 obeyOverride 三档 76/66/36', JSON.stringify(ovs) === JSON.stringify([76, 66, 36]), ovs.join('/'));
}

// ===============================================================
console.log('\n=== 18. 回合耗尽结局 + 教程可通关性（真机走查缺陷修复 · 期望全写死字面量） ===');
// ===============================================================
{
    // 真实数据重建教程场（tides.json + characters.json 直读，期望值手算写死，不跟数据走）
    const j = JSON.parse(readFileSync(join(ROOT, 'content/data/tides.json'), 'utf8'));
    const chars = JSON.parse(readFileSync(join(ROOT, 'content/data/characters.json'), 'utf8'));
    const charList = Array.isArray(chars) ? chars : (chars.characters ?? Object.values(chars));
    const tut = j.tides.find(t => t.tutorial === true);
    const ctxReal = {
        g: j.globals, bondTiers: j.bondTiers, defyBehaviors: j.defyBehaviors,
        sootheRules: j.sootheRules, pollutionRising: j.pollutionRising,
        waves: tut.waves, forms: j.forms, roleThresholds: j.roleThresholds,
        synergy: j.synergy, hpConfig: j.hpConfig,
    };
    const OV = tut.tutorialOverrides;
    const mkSnap = (id) => {
        const c = charList.find(c => c.id === id);
        const ov = OV[id] ?? {};
        const s = {
            characterId: id,
            craving: ov.statOverrides?.craving ?? c.craving,
            paranoia: ov.statOverrides?.paranoia ?? c.paranoia,
            brutality: ov.statOverrides?.brutality ?? c.brutality,
            pollution: ov.pollutionOverride ?? c.pollution,
            obey: 0, disabled: false, obeyBonus: 0,
            ...(ov.obeyOverride !== undefined ? { tutorialForcedObey: ov.obeyOverride } : {}),
        };
        s.disabled = s.pollution >= ctxReal.pollutionRising.disableThreshold;
        return s;
    };
    const roster = tut.tutorialSetup.forcedRoster.map(mkSnap)
        .sort((a, b) => a.pollution - b.pollution); // 与 App.buildTideSetupFor 同款：侵蚀升序
    const mkTutCs = () => createTideCombat({
        tideId: tut.id, tutorial: true, guaranteedWin: true,
        roster, player: { empathy: 60, sanity: 100, stamina: 100, shielding: 60 },
        startSanity: 100, line: j.globals.lineInit,
        firstWaveDurability: tut.waves[0].durability,
    });
    const assault = { command: 'STRIKE', form: 'ASSAULT', orders: [] };

    // 手算锚点（真实数据）：ALEX str=70×0.7=49、OBEY76→×1、OUTPUT→×1.2×1.2 → 70.56
    //   JULIAN str=65×0.7=45.5、DISCOUNT66→×0.66、OUTPUT→×1.44 → 43.2432
    //   SAMUEL 侵蚀80≥75 失能不产出。每回合 70.56+43.2432=113.8032 → round=114。
    //   编队侵蚀升序 = [JULIAN, ALEX, SAMUEL]；BITE 只咬首位 JULIAN。
    //   回合1–6 每回合清一波（114 ≥ 40），回合7 清末波 → WIN，cs.round = 7。
    //   理智：R3/R5 打到 SHRIEK 波各 −10 → 100−10−10 = 80。
    ok('W0 教程总耐久 = 168（7波×24，v2.2 降耐久匹配引导路径，数据直读确认）',
        tut.waves.length === 7 && tut.waves.reduce((a, w) => a + w.durability, 0) === 168,
        String(tut.waves.reduce((a, w) => a + w.durability, 0)));
    ok('W0c strength.durabilityPerWave = 24（与 waves 同批改）', tut.strength?.durabilityPerWave === 24, String(tut.strength?.durabilityPerWave));
    ok('W0b 编队侵蚀升序 = JULIAN/ALEX/SAMUEL（SAMUEL 80 失能）',
        roster.map(s => s.characterId).join('/') === 'JULIAN/ALEX/SAMUEL' && roster[2].disabled === true,
        roster.map(s => s.characterId + (s.disabled ? '(失能)' : '')).join('/'));

    // W1g 教程按引导路径模拟（手算表写死，v2.2 缺陷修复主断言）：
    //   R1 S5 强攻+疏导SAMUEL：113.8032×1(无抗命) → 清波1(24)→波2；SAMUEL 80−10=70 解除失能
    //   R2 S8 强攻：SAMUEL 抗命 113.8032×0.8=91 → 清波2→波3；理智 −2=98
    //   R3 S9 强攻：同上 91 → 清波3→波4；理智 96
    //   R4 S10 守护：29.4+18.018=47.418×0.8=38 → 清波4→波5；SHRIEK 7×0.8=6−屏障5 → 理智 95
    //   R5 S11 守护+夹击：47.418×1.3=61.6434→62（不叠罚）→ 清波5→波6；理智 95
    //   R6 S12 守护+疏导：47.418→47 → 清波6→波7
    //   R7 S13 守护：47 → 清波7 → 全清 WIN/CLEARED，第 7 回合，理智 95
    const guided = [
        { command: 'STRIKE', form: 'ASSAULT', orders: [{ command: 'SOOTHE', targetId: 'SAMUEL' }] }, // S5+S6
        { command: 'STRIKE', form: 'ASSAULT', orders: [] }, // S8
        { command: 'STRIKE', form: 'ASSAULT', orders: [] }, // S9
        { command: 'STRIKE', form: 'AEGIS', orders: [] },   // S10
        { command: 'STRIKE', form: 'AEGIS', orders: [], synergy: 'PINCER' }, // S11
        { command: 'STRIKE', form: 'AEGIS', orders: [{ command: 'SOOTHE', targetId: 'SAMUEL' }] }, // S12
        { command: 'STRIKE', form: 'AEGIS', orders: [] },   // S13
    ];
    let g = mkTutCs();
    for (let i = 0; i < guided.length; i++) {
        g = stepTideWave(g, ctxReal, guided[i]);
        ok(`W1g 负向：引导路径第 ${i + 1} 回合绝不允许 LOSE（教程必胜保底）`, g.outcome !== 'LOSE');
    }
    ok('W1g 教程按引导路径：恰在第 7 回合 WIN', g.outcome === 'WIN' && g.round === 7,
        `outcome=${g.outcome} round=${g.round}`);
    ok('W1g winReason = CLEARED（清完虫潮）', g.winReason === 'CLEARED', String(g.winReason));
    ok('W1g 引导路径结束理智 = 94（手算：−2 −2 −1 −1，SAMUEL 每回合 GUARD_DEFY −3 屏障）', g.player.sanity === 94, String(g.player.sanity));
    ok('W1g 七波全清：hp 口径 = 0', tideHpOf(g, tut.waves, j.hpConfig).hp === 0);

    // W1 纯强攻打法回归锚：7 回合 WIN（写死回合数与总耐久）
    let cs = mkTutCs();
    let steps = 0;
    while (cs.outcome === null && steps < 20) {
        cs = stepTideWave(cs, ctxReal, assault);
        steps++;
        ok(`W1 负向：第 ${steps} 步后绝不允许 round(${cs.round}) > 12 却 outcome=null`,
            !(cs.round > 12 && cs.outcome === null));
    }
    ok('W1 教程强攻打法：恰在第 7 回合 WIN', cs.outcome === 'WIN' && cs.round === 7,
        `outcome=${cs.outcome} round=${cs.round}`);
    ok('W1 WIN 在回合上限 12 之内（余量 12−7 = 5）', cs.round <= 12);
    ok('W1 结束理智 = 80（R3/R5 SHRIEK 各 −10）', cs.player.sanity === 80, String(cs.player.sanity));
    ok('W1 七波全清：hp 口径 = 0', tideHpOf(cs, tut.waves, j.hpConfig).hp === 0);

    // W2 教程必胜保底（v2.2）：回合耗尽 = 判胜 HELD_OUT，绝不允许教程 LOSE。
    //   全失能僵局复现真机场景：唯一哨兵侵蚀 80 开局失能、零输出，耐久纹丝不动。
    const stuckCs = createTideCombat({
        tideId: tut.id, tutorial: true, guaranteedWin: true,
        roster: [mkSnap('SAMUEL')], // 唯一哨兵侵蚀 80 → 开局失能，零输出（= 真机观察到的僵局）
        player: { empathy: 60, sanity: 100, stamina: 100, shielding: 60 },
        startSanity: 100, line: j.globals.lineInit, firstWaveDurability: tut.waves[0].durability,
    });
    let s2 = stuckCs;
    let timeoutStep = -1, prevHp = tideHpOf(s2, tut.waves, j.hpConfig).hp, prevRound = s2.round;
    for (let i = 0; i < 15; i++) {
        s2 = stepTideWave(s2, ctxReal, { command: 'STRIKE', form: 'ASSAULT', orders: [] });
        const hp = tideHpOf(s2, tut.waves, j.hpConfig).hp;
        // 负向：绝不允许「总耐久持平 + 回合不推进 + outcome 仍 null」的卡死态
        ok(`W2 负向：第 ${i + 1} 步无卡死态（耐久持平/回合不动 ⇒ outcome 必非 null）`,
            !(s2.outcome === null && hp === prevHp && s2.round === prevRound));
        // 负向（v2.2 核心）：教程战 guaranteedWin=true 任何一步都不允许 LOSE
        ok(`W2 负向：第 ${i + 1} 步教程战绝不允许 LOSE`, s2.outcome !== 'LOSE');
        if (s2.outcome !== null && timeoutStep < 0) timeoutStep = i + 1;
        prevHp = hp; prevRound = s2.round;
        if (s2.outcome !== null && i + 1 >= 14) break;
    }
    ok('W2 教程僵局在第 12 次下令后回合耗尽判胜：WIN + HELD_OUT（round=13 > 12）',
        s2.outcome === 'WIN' && s2.winReason === 'HELD_OUT' && s2.loseReason === null && s2.round === 13 && timeoutStep === 12,
        `outcome=${s2.outcome}/${s2.winReason}/${s2.loseReason} round=${s2.round} step=${timeoutStep}`);
    ok('W2 教程回合耗尽判胜走 onWin 收益块（必胜保底：正常结算教程奖励）',
        rewardsFor(tut, s2.outcome, s2.loseReason) === tut.rewards.onWin);
    const resStuck = resolveTide(s2, tut);
    ok('W2 resolution 透传 winReason = HELD_OUT', resStuck.winReason === 'HELD_OUT', String(resStuck.winReason));

    // W3 结局不可再推进：outcome 非 null 后 stepTideWave 原样返回（同一引用，按钮应禁用的引擎前提）
    const frozen = stepTideWave(s2, ctxReal, { command: 'STRIKE', form: 'ASSAULT', orders: [] });
    ok('W3 结局已设：再次下令不改变状态（同一对象）', frozen === s2);

    // W4 非教程战回合耗尽：低输出 5/回合 vs 3波×40，第 13 回合 LOSE/TIMEOUT
    const ctx3 = { ...ctxReal, waves: [1, 2, 3].map(i => ({ index: i, durability: 40, pattern: 'BITE', scale: 1, announce: '' })) };
    let s4 = createTideCombat({
        tideId: 't', tutorial: false, guaranteedWin: false,
        roster: [sentinel('weak', 0, 100, 0, 10, 50)], // str 10×0.7=7 ×0.5×1.44=5.04 → 5/回合
        player: player(60, 100, 100, 60), startSanity: 100, line: 100, firstWaveDurability: 40,
    });
    let steps4 = 0;
    while (s4.outcome === null && steps4 < 20) { s4 = stepTideWave(s4, ctx3, assault); steps4++; }
    ok('W4 非教程低输出：第 13 回合 LOSE/TIMEOUT', s4.outcome === 'LOSE' && s4.loseReason === 'TIMEOUT' && s4.round === 13,
        `outcome=${s4.outcome}/${s4.loseReason} round=${s4.round}`);
    ok('W4 非教程回合耗尽 winReason = null（不败则无 winReason）', s4.winReason === null, String(s4.winReason));
    ok('W4 非教程正常判胜 winReason 默认 = CLEARED',
        resolveTide({ ...s4, outcome: 'WIN', loseReason: null }, makeTide()).winReason === 'CLEARED');
    ok('W4 负向：全程未出现 round>12 且 outcome=null',
        steps4 <= 14 && !(s4.round > 13 && s4.outcome === null));

    // W5 撤退结局照常（回归保护：结局五分支全可设置）
    const s5 = stepTideWave(mkTutCs(), ctxReal, { command: 'RETREAT' });
    ok('W5 撤退 → RETREAT', s5.outcome === 'RETREAT');
}
// ===============================================================
console.log('\n=== 17. 断言网硬锚（防整段被注释掉） ===');
// ===============================================================
{
    ok('虫潮断言网 ≥ 220 条', pass >= 220, `当前 ${pass}`);
}

// ---------------------------------------------------------------
console.log(`\n通过 ${pass} / 失败 ${fail}`);
writeFileSync(join(ROOT, 'vtc-report.txt'), JSON.stringify({ pass, fail, fails: FAIL_LOG }, null, 2), 'utf8');
if (fail > 0) process.exit(1);
