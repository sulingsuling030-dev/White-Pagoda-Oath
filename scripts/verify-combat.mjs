// ============================================================
// scripts/verify-combat.mjs — 精神域疏导战的断言网（常驻回归）
//
// 【守什么】
//   ① 战斗公式与 GDD v0.2 §8.8 的手算总表**逐格对齐**（11 个样本，一个都不能漏）
//   ② B2 = A′：CombatState 只活在内存里，玩家理智在结算时一次性写回
//   ③ C4 rollover：任何地方都不许直读 combatDaily.used
//   ④ startCombatId 三件套（字段 / 读取点 / 断言）真的接上了
//
// 【两条死规定】
//   1. 期望值**全部写成字面量**，来源只有 GDD v0.2 §8.8 的手算表与 §2.1 的参数终值表。
//      绝不 import 被测模块的常量或函数当期望值 —— 从实现派生的断言，
//      实现被改坏时跟着变绿，门禁形同虚设（verify-cooldown.mjs:37-42 的教训）。
//   2. combats.json / characters.json 只用来做「数据锚定」（第 9 组），
//      不拿它们当公式断言的期望值 —— 数据是可以改的，改了断言跟着变绿就是假绿。
//
// 用法：node --experimental-strip-types scripts/verify-combat.mjs
//   （失败条数 > 0 时 exit 1；已接进 package.json 的 test 链）
// ============================================================

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
    tierOf, regenOf, sootheAmount, pacifyAmount, damageOf, guardRecoverOf,
    createCombat, stepCombat, readCombatQuota, canStartCombat,
    resolveCombat, applyCombatResult, rewardsFor,
} from '../engine/combat.ts';
import {
    combatIdFromChoice, shouldEnterCombat, canStartCombatFromEvent,
    gateCombatFromChoice, buildCombatSetup, buildCombatContext,
} from '../engine/combatEntry.ts';
import { SAVE_TOP_LEVEL_KEYS } from '../engine/saveSchema.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
    if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { fail++; console.log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

// ---------------------------------------------------------------
// 参数字面量：GDD v0.2 §2.1（17 项）+ §2.2（4 档）
// 不从 combats.json 读 —— 这份是「手算表用的数」，第 9 组再拿它去锚定数据本身
// ---------------------------------------------------------------
const G = {
    roundLimit: 12, successLine: 40,
    sootheBase: 2, empathyDiv: 25, cravingDiv: 15, shieldDiv: 20, sootheMin: 1,
    pacifyShieldCut: 25, pacifyBase: 1, pacifyCravingDiv: 30,
    guardReduce: 0.35, guardRecoverBase: 2, guardRecoverShieldDiv: 25,
    damageBase: 8, brutalityDiv: 10, shieldingDamageScale: 200,
    dailyCombatLimit: 2,
};
const TIERS = [
    { maxPollution: 40, regen: 0, label: '冷静' },
    { maxPollution: 60, regen: 1, label: '躁动' },
    { maxPollution: 80, regen: 2, label: '狂化' },
    { maxPollution: 100, regen: 3, label: '暴走' },
];

// 角色真实数值：GDD §8.1 通用换算表（也是 characters.json 里的值，第 9 组会锚定）
//   ALEX 心防50 戾气60 好感40 · SAMUEL 心防95 戾气20 好感10
//   JULIAN 心防60 戾气10 好感60 · ZERO 心防80 戾气50 好感5
const P0 = { empathy: 60, playerShielding: 40, sanity: 100 };   // 玩家基础练度

const ctxOf = (brutality, craving, over = {}) => ({
    g: G, tiers: TIERS, brutality, craving,
    empathy: over.empathy ?? P0.empathy,
    playerShielding: over.playerShielding ?? P0.playerShielding,
});

/** 跑一场：前缀指令各按一次，最后一个指令一直按到分出结果（安全上限 40） */
const play = (setup, ctx, cmds) => {
    let cs = createCombat(setup);
    let n = 0;
    const minP = [cs.pollution];
    for (const c of cmds) {
        cs = stepCombat(cs, ctx, c);
        n++;
        minP.push(cs.pollution);
        if (cs.outcome !== null) break;
    }
    const last = cmds[cmds.length - 1];
    while (cs.outcome === null && n < 40) {
        cs = stepCombat(cs, ctx, last);
        n++;
        minP.push(cs.pollution);
    }
    return { cs, rounds: n, minPollution: Math.min(...minP) };
};

// ===============================================================
console.log('=== 1. §8.8 手算总表：11 个样本逐格对齐 ===');
// 期望值来源：GDD v0.2 §8.8「手算总表（一眼看完）」，全部写死字面量。
// 每个样本断言四件事：结局 / 回合数 / 剩余理智 / 不变量（侵蚀度非负）
// ===============================================================
const SAMPLES = [
    { id: 'A', who: 'ALEX', setup: { pollution: 55, shielding: 50 }, ctx: ctxOf(60, 40), cmds: ['SOOTHE'],
      outcome: 'WIN', lose: null, rounds: 5, sanity: 56 },
    { id: 'B', who: 'ALEX', setup: { pollution: 65, shielding: 50 }, ctx: ctxOf(60, 40), cmds: ['SOOTHE'],
      outcome: 'WIN', lose: null, rounds: 9, sanity: 12 },
    { id: 'C', who: 'ALEX', setup: { pollution: 75, shielding: 50 }, ctx: ctxOf(60, 40), cmds: ['SOOTHE'],
      outcome: 'LOSE', lose: 'SANITY', rounds: 10, sanity: 0 },
    { id: "C′", who: 'ALEX', setup: { pollution: 75, shielding: 50 }, ctx: ctxOf(60, 75), cmds: ['SOOTHE'],
      outcome: 'WIN', lose: null, rounds: 7, sanity: 34 },
    { id: 'D-0', who: 'SAMUEL', setup: { pollution: 55, shielding: 95 }, ctx: ctxOf(20, 10), cmds: ['SOOTHE'],
      outcome: 'LOSE', lose: 'TIMEOUT', rounds: 12, sanity: 4 },
    { id: 'D-1', who: 'SAMUEL', setup: { pollution: 55, shielding: 95 }, ctx: ctxOf(20, 10), cmds: ['PACIFY', 'PACIFY', 'PACIFY', 'SOOTHE'],
      outcome: 'WIN', lose: null, rounds: 10, sanity: 28 },
    { id: 'D-2', who: 'SAMUEL', setup: { pollution: 55, shielding: 95 }, ctx: ctxOf(20, 45), cmds: ['SOOTHE'],
      outcome: 'WIN', lose: null, rounds: 7, sanity: 52 },
    { id: 'D-3', who: 'SAMUEL', setup: { pollution: 55, shielding: 95 }, ctx: ctxOf(20, 60), cmds: ['PACIFY', 'SOOTHE'],
      outcome: 'WIN', lose: null, rounds: 4, sanity: 76 },
    { id: 'E-1', who: 'JULIAN', setup: { pollution: 50, shielding: 60 }, ctx: ctxOf(10, 60), cmds: ['SOOTHE'],
      outcome: 'WIN', lose: null, rounds: 3, sanity: 86 },
    { id: 'E-2', who: 'ZERO', setup: { pollution: 60, shielding: 80 }, ctx: ctxOf(50, 45), cmds: ['PACIFY', 'PACIFY', 'SOOTHE'],
      outcome: 'WIN', lose: null, rounds: 6, sanity: 50 },
    { id: 'F', who: 'SAMUEL', setup: { pollution: 100, shielding: 95 }, ctx: ctxOf(20, 100, { empathy: 100, playerShielding: 100 }), cmds: ['SOOTHE'],
      outcome: 'WIN', lose: null, rounds: 11, sanity: 50 },
];

const tally = { WIN: 0, LOSE: 0, RETREAT: 0 };
let winAboveLine = 0;      // 「污染 > 胜利线却判 WIN」的次数，必须为 0
for (const s of SAMPLES) {
    const r = play({ ...s.setup, encounterId: 'x', characterId: s.who, sanity: P0.sanity }, s.ctx, s.cmds);
    tally[r.cs.outcome] = (tally[r.cs.outcome] ?? 0) + 1;
    if (r.cs.outcome === 'WIN' && r.cs.pollution > G.successLine) winAboveLine++;
    ok(`战例 ${s.id}（${s.who}）结局 = ${s.outcome}${s.lose ? '·' + s.lose : ''}`,
        r.cs.outcome === s.outcome && r.cs.loseReason === s.lose,
        `实际 = ${r.cs.outcome}${r.cs.loseReason ? '·' + r.cs.loseReason : ''}`);
    ok(`战例 ${s.id} 回合数 = ${s.rounds}`, r.rounds === s.rounds, '实际 = ' + r.rounds);
    ok(`战例 ${s.id} 剩余理智 = ${s.sanity}`, r.cs.sanity === s.sanity, '实际 = ' + r.cs.sanity);
    ok(`战例 ${s.id} 全程侵蚀度非负（clamp 口径）`, r.minPollution >= 0, '实际最小 = ' + r.minPollution);
}

// ===============================================================
console.log('\n=== 2. 负向：不该触发的结局必须计数为 0 ===');
// ===============================================================
ok('11 个样本里「胜」恰 9 场（其余 2 场是设计意图的明确「不行」）', tally.WIN === 9, '实际 = ' + tally.WIN);
ok('11 个样本里「败」恰 2 场（C 理智耗尽 / D-0 回合耗尽）', tally.LOSE === 2, '实际 = ' + tally.LOSE);
ok('11 个样本里「撤退」恰 0 场（没有任何样本按撤退）', tally.RETREAT === 0, '实际 = ' + tally.RETREAT);
ok('「污染 > 胜利线却判 WIN」的次数 = 0', winAboveLine === 0, '实际 = ' + winAboveLine);
{
    // C′ 是「只刷好感就由败转胜」的证明：同一场战斗，好感 40 是败、好感 75 是胜
    const lose = play({ pollution: 75, shielding: 50, encounterId: 'x', characterId: 'ALEX', sanity: 100 }, ctxOf(60, 40), ['SOOTHE']);
    const win = play({ pollution: 75, shielding: 50, encounterId: 'x', characterId: 'ALEX', sanity: 100 }, ctxOf(60, 75), ['SOOTHE']);
    ok('练度一项没动，只把好感 40 → 75：败 → 胜', lose.cs.outcome === 'LOSE' && win.cs.outcome === 'WIN',
        `好感40 = ${lose.cs.outcome} / 好感75 = ${win.cs.outcome}`);
    ok('刷好感后不再出现「败」', win.cs.outcome !== 'LOSE');
}

// ===============================================================
console.log('\n=== 3. 极值可达性：sootheMin 的「不死锁」保证 ===');
// ===============================================================
{
    // 最坏输入：疏导力 0 / 好感 0 / 心防 100 → 公式值 2+0+0−5 = −3，必须被夹到下限 1
    const worst = ctxOf(0, 0);
    const d = sootheAmount(worst, 100);
    ok('心防 100（最高）+ 疏导力 0 + 好感 0 → 疏导量 = 1（不是 0 / 不是负数）', d === 1, '实际 = ' + d);
    ok('任何配置下疏导量都 > 0（再高的心防也永远留着一条能推动的路）', d > 0);
    // SAMUEL 的实战值：心防 95 / 好感 10 → §8.5 给出 D = 1
    ok('SAMUEL（心防 95 / 好感 10）疏导量 = 1（§8.5 路线 D-0 的起点）',
        sootheAmount(ctxOf(20, 10), 95) === 1, '实际 = ' + sootheAmount(ctxOf(20, 10), 95));
    // 上限侧：满练度对心防 0 → 2 + 4 + 6 − 0 = 12
    ok('疏导力 100 / 好感 100 / 心防 0 → 疏导量 = 12', sootheAmount(ctxOf(0, 100, { empathy: 100 }), 0) === 12,
        '实际 = ' + sootheAmount(ctxOf(0, 100, { empathy: 100 }), 0));
}

// ===============================================================
console.log('\n=== 4. 承伤与屏障（§8.1 通用换算表 + §4.2 封顶规则）===');
// ===============================================================
{
    // 每回合承伤 round((8+⌊戾气/10⌋) × 0.8)：ALEX 11 / SAMUEL 8 / JULIAN 7 / ZERO 10
    const dmg = (brut) => damageOf(ctxOf(brut, 0), false);
    ok('ALEX（戾气 60）每回合承伤 = 11', dmg(60) === 11, '实际 = ' + dmg(60));
    ok('SAMUEL（戾气 20）每回合承伤 = 8', dmg(20) === 8, '实际 = ' + dmg(20));
    ok('JULIAN（戾气 10）每回合承伤 = 7', dmg(10) === 7, '实际 = ' + dmg(10));
    ok('ZERO（戾气 50）每回合承伤 = 10', dmg(50) === 10, '实际 = ' + dmg(50));
    // 屏障回合 ×0.35
    const gdmg = (brut) => damageOf(ctxOf(brut, 0), true);
    ok('ALEX 屏障回合承伤 = 4（round(11.2 × 0.35) = round(3.92)）', gdmg(60) === 4, '实际 = ' + gdmg(60));
    ok('SAMUEL 屏障回合承伤 = 3', gdmg(20) === 3, '实际 = ' + gdmg(20));
    ok('JULIAN 屏障回合承伤 = 3', gdmg(10) === 3, '实际 = ' + gdmg(10));
    ok('ZERO 屏障回合承伤 = 4', gdmg(50) === 4, '实际 = ' + gdmg(50));
    // 满屏障：F 战例的承伤 round(10 × 0.5) = 5
    ok('屏障 100 时承伤 = 5（§8.7 战例 F）', damageOf(ctxOf(20, 100, { playerShielding: 100 }), false) === 5,
        '实际 = ' + damageOf(ctxOf(20, 100, { playerShielding: 100 }), false));
    // 屏障回复封顶：min(2+⌊40/25⌋, 承伤) = min(3, 11) = 3
    ok('屏障回复 = 3（min(2+⌊40/25⌋, 11)）', guardRecoverOf(ctxOf(60, 0), 11) === 3, '实际 = ' + guardRecoverOf(ctxOf(60, 0), 11));
    ok('屏障回复永不超过本回合实际承伤（净收益恒 ≤ 0）', guardRecoverOf(ctxOf(60, 0), 2) === 2,
        '实际 = ' + guardRecoverOf(ctxOf(60, 0), 2));
    // §4.2 验收标准：屏障永远不能让 sanity 比回合开始时更高
    const cs0 = createCombat({ encounterId: 'x', characterId: 'ALEX', pollution: 55, shielding: 50, sanity: 100 });
    // §4.2 净收益判据：ALEX 屏障回合承伤 4、回复 3 → 净 −1，理智 100 → 99
    const afterGuard = stepCombat(cs0, ctxOf(60, 40), 'GUARD');
    ok('屏障回合结束时 sanity 不高于回合开始时（100 → 99，净 −1）',
        afterGuard.sanity <= cs0.sanity && afterGuard.sanity === 99, '实际 = ' + afterGuard.sanity);
    ok('屏障的净收益恒 ≤ 0（它救的是命，不是进度）', afterGuard.sanity - cs0.sanity <= 0,
        '实际净收益 = ' + (afterGuard.sanity - cs0.sanity));
    // 安抚的直接输出 = 1 + ⌊好感/30⌋
    ok('安抚输出（好感 10）= 1', pacifyAmount(ctxOf(20, 10)) === 1, '实际 = ' + pacifyAmount(ctxOf(20, 10)));
    ok('安抚输出（好感 60）= 3', pacifyAmount(ctxOf(20, 60)) === 3, '实际 = ' + pacifyAmount(ctxOf(20, 60)));
    ok('安抚输出（好感 45）= 2', pacifyAmount(ctxOf(50, 45)) === 2, '实际 = ' + pacifyAmount(ctxOf(50, 45)));
}

// ===============================================================
console.log('\n=== 5. 分档与一致性（E6 结构性不变量）===');
// ===============================================================
{
    ok('侵蚀度 40 → 冷静档（回涨 0）', regenOf(40, TIERS) === 0, '实际 = ' + regenOf(40, TIERS));
    ok('侵蚀度 55 → 躁动档（回涨 1）', regenOf(55, TIERS) === 1, '实际 = ' + regenOf(55, TIERS));
    ok('侵蚀度 60 → 躁动档（回涨 1，区间 41–60 的闭区间上界）', regenOf(60, TIERS) === 1, '实际 = ' + regenOf(60, TIERS));
    ok('侵蚀度 61 → 狂化档（回涨 2）', regenOf(61, TIERS) === 2, '实际 = ' + regenOf(61, TIERS));
    ok('侵蚀度 81 → 暴走档（回涨 3）', regenOf(81, TIERS) === 3, '实际 = ' + regenOf(81, TIERS));
    ok('侵蚀度 100 → 暴走档（回涨 3）', regenOf(100, TIERS) === 3, '实际 = ' + regenOf(100, TIERS));
    ok('档位对象可取到（tierOf 命中上界）', tierOf(55, TIERS)?.maxPollution === 60, '实际 = ' + String(tierOf(55, TIERS)?.maxPollution));
    // E6：胜利线恒等于第一档上界 —— 语义就是「压回冷静档」
    ok('E6：successLine === tiers[0].maxPollution（40）',
        G.successLine === TIERS[0].maxPollution && G.successLine === 40,
        `successLine = ${G.successLine} / tiers[0] = ${TIERS[0].maxPollution}`);
    // 胜利判定发生在敌人出手之前（§3 ④ 在 ⑤ 之前）
    const winRound = play({ encounterId: 'x', characterId: 'ALEX', pollution: 43, shielding: 50, sanity: 100 }, ctxOf(60, 40), ['SOOTHE']);
    ok('达成胜利的那一回合敌人不出手（理智不减）', winRound.cs.sanity === 100 && winRound.cs.outcome === 'WIN',
        `理智 = ${winRound.cs.sanity} / 结局 = ${winRound.cs.outcome}`);
}

// ===============================================================
console.log('\n=== 6. B2 = A′：CombatState 不入存档，理智一次性写回 ===');
// ===============================================================
{
    ok('SAVE_TOP_LEVEL_KEYS 里除 combatDaily 外没有任何 combat 开头的键（战斗状态不入存档）',
        SAVE_TOP_LEVEL_KEYS.filter(k => k.startsWith('combat') && k !== 'combatDaily').length === 0,
        SAVE_TOP_LEVEL_KEYS.filter(k => k.startsWith('combat')).join(' / '));
    ok('SAVE_TOP_LEVEL_KEYS 含 combatDaily（额度要跨存档持久）', SAVE_TOP_LEVEL_KEYS.includes('combatDaily'));

    const enc = mkEncounter('combat_alex_01', 'ALEX');
    // 打满战例 A：5 回合胜，理智 56
    const r = play({ encounterId: 'combat_alex_01', characterId: 'ALEX', pollution: 55, shielding: 50, sanity: 100 }, ctxOf(60, 40), ['SOOTHE']);
    const res = resolveCombat(r.cs, enc, { day: 1, used: 0 }, 1);
    ok('结算把战斗中累计的承伤一次性写回（playerSanity = 56）', res.playerSanity === 56, '实际 = ' + res.playerSanity);

    const st = mkState('ALEX', { shielding: 50, pollution: 55, paranoia: 30, brutality: 60, craving: 40 });
    const before = JSON.stringify(st);
    const next = applyCombatResult(st, res);
    ok('applyCombatResult 不就地修改入参（纯函数）', JSON.stringify(st) === before);
    ok('写回后 player.sanity = 56', next.player.sanity === 56, '实际 = ' + next.player.sanity);
    ok('写回后角色侵蚀度 = 本场终值 39（胜块 pollutionDelta = 0）', next.characters.ALEX.pollution === 39,
        '实际 = ' + next.characters.ALEX.pollution);
    // §5.3 胜利收益：好感 +3 / 戾气 −2 / 偏执 0 / 疏导力 +2 / 屏障 +1 / 名望 +1
    ok('胜利收益 · 角色好感 40 → 43', next.characters.ALEX.craving === 43, '实际 = ' + next.characters.ALEX.craving);
    ok('胜利收益 · 角色戾气 60 → 58', next.characters.ALEX.brutality === 58, '实际 = ' + next.characters.ALEX.brutality);
    ok('胜利收益 · 角色偏执 30 → 30（赢了不该让他更疑心）', next.characters.ALEX.paranoia === 30,
        '实际 = ' + next.characters.ALEX.paranoia);
    ok('胜利收益 · 玩家疏导力 60 → 62', next.player.empathy === 62, '实际 = ' + next.player.empathy);
    ok('胜利收益 · 玩家屏障 40 → 41', next.player.shielding === 41, '实际 = ' + next.player.shielding);
    ok('胜利收益 · 玩家名望 10 → 11', next.player.merit === 11, '实际 = ' + next.player.merit);
    ok('胜利 flag 由数据给出并原样合入（combat_won_alex_01）', next.flags.combat_won_alex_01 === true);
    ok('额度 +1（combatDaily.used 0 → 1）', next.combatDaily.used === 1, '实际 = ' + next.combatDaily.used);
    ok('结算时间 = 2h，与回合数无关（§6-1：打 5 回合也是 2h）', res.timeCost === 2, '实际 = ' + res.timeCost);
    const rB = play({ encounterId: 'combat_alex_01', characterId: 'ALEX', pollution: 65, shielding: 50, sanity: 100 }, ctxOf(60, 40), ['SOOTHE']);
    ok('打 9 回合的战例 B 结算时间同样是 2h', resolveCombat(rB.cs, enc, { day: 1, used: 0 }, 1).timeCost === 2);
}

// ===============================================================
console.log('\n=== 7. 撤退 / 败：收益块路由与「进度作废」闸门 ===');
// ===============================================================
{
    const enc = mkEncounter('combat_alex_01', 'ALEX');
    ok('结局 → 收益块路由：WIN → onWin（timeCost 2）', rewardsFor(enc, 'WIN', null).timeCost === 2);
    ok('结局 → 收益块路由：LOSE·SANITY → onLoseSanity', rewardsFor(enc, 'LOSE', 'SANITY').pollutionDelta === 8);
    ok('结局 → 收益块路由：LOSE·TIMEOUT → onLoseTimeout', rewardsFor(enc, 'LOSE', 'TIMEOUT').pollutionDelta === 4);
    ok('结局 → 收益块路由：RETREAT → onRetreat（timeCost 1）', rewardsFor(enc, 'RETREAT', null).timeCost === 1);

    // 撤退：打了 2 回合疏导（污染 55 → 49，理智 78）后撤退
    let cs = createCombat({ encounterId: 'combat_alex_01', characterId: 'ALEX', pollution: 55, shielding: 50, sanity: 100 });
    cs = stepCombat(cs, ctxOf(60, 40), 'SOOTHE');
    cs = stepCombat(cs, ctxOf(60, 40), 'SOOTHE');
    ok('撤退前已推进 2 回合（污染 49、理智 78）', cs.pollution === 49 && cs.sanity === 78,
        `污染 = ${cs.pollution} / 理智 = ${cs.sanity}`);
    cs = stepCombat(cs, ctxOf(60, 40), 'RETREAT');
    ok('撤退立刻结束战斗，敌人本回合不行动（理智仍是 78）', cs.outcome === 'RETREAT' && cs.sanity === 78);

    const res = resolveCombat(cs, enc, { day: 1, used: 0 }, 1);
    const st = mkState('ALEX', { shielding: 50, pollution: 55, paranoia: 30, brutality: 60, craving: 40 });
    const next = applyCombatResult(st, res);
    ok('撤退：本场进度全部作废，侵蚀度回退到进场值 55', next.characters.ALEX.pollution === 55,
        '实际 = ' + next.characters.ALEX.pollution);
    ok('撤退：已承受的理智损失照算不退（78）', next.player.sanity === 78, '实际 = ' + next.player.sanity);
    ok('撤退：零收益 · 角色好感不变（40）', next.characters.ALEX.craving === 40, '实际 = ' + next.characters.ALEX.craving);
    ok('撤退：零收益 · 玩家疏导力不变（60）', next.player.empathy === 60, '实际 = ' + next.player.empathy);
    ok('撤退：零收益 · 不给任何 flag', Object.keys(next.flags).length === 0, JSON.stringify(next.flags));
    ok('撤退照样占额度（used 0 → 1）', next.combatDaily.used === 1, '实际 = ' + next.combatDaily.used);
    ok('撤退结算时间 = 1h（比胜/败快）', res.timeCost === 1, '实际 = ' + res.timeCost);
}

// ===============================================================
console.log('\n=== 8. C4 rollover：任何地方都不许直读 combatDaily.used ===');
// ===============================================================
{
    const base = mkState('ALEX', { shielding: 50, pollution: 55, paranoia: 30, brutality: 60, craving: 40 });
    // 换日清零：存档里是第 99 天 / 已用 2，玩家现在是第 3 天
    const roll = { ...base, player: { ...base.player, day: 3 }, combatDaily: { day: 99, used: 2 } };
    const q1 = readCombatQuota(roll, G.dailyCombatLimit);
    ok('day 不一致 → used 归 0（换日清零 + 容忍缺省 day 不一致）', q1.used === 0 && q1.day === 3,
        `used = ${q1.used} / day = ${q1.day}`);
    ok('清零后额度剩余 2 场', q1.remaining === 2, '实际 = ' + q1.remaining);
    ok('换日后可以开打', canStartCombat({ pollution: 55, sanity: 100, used: q1.used, entry: { minPollution: 55, minSanity: 35 }, dailyLimit: G.dailyCombatLimit }));

    // 手改档：used 999 不能变成负的可用次数
    const cheat = { ...base, player: { ...base.player, day: 1 }, combatDaily: { day: 1, used: 999 } };
    const q2 = readCombatQuota(cheat, G.dailyCombatLimit);
    ok('手改档 used:999 被夹到 dailyLimit（2）', q2.used === 2, '实际 = ' + q2.used);
    ok('手改档剩余额度不为负（0）', q2.remaining === 0, '实际 = ' + q2.remaining);
    ok('手改档不能再开打', canStartCombat({ pollution: 55, sanity: 100, used: q2.used, entry: { minPollution: 55, minSanity: 35 }, dailyLimit: G.dailyCombatLimit }) === false);

    // 负数也要夹住
    const neg = { ...base, player: { ...base.player, day: 1 }, combatDaily: { day: 1, used: -5 } };
    ok('存档里 used 为负 → 夹到 0', readCombatQuota(neg, G.dailyCombatLimit).used === 0,
        '实际 = ' + readCombatQuota(neg, G.dailyCombatLimit).used);

    // T2 / T3 / T4 三条门槛各自都能单独拦住
    const gate = (o) => canStartCombat({
        pollution: 55, sanity: 100, used: 0, entry: { minPollution: 55, minSanity: 35 }, dailyLimit: 2, ...o,
    });
    ok('T2 侵蚀度不足（54 < 55）→ 不开战', gate({ pollution: 54 }) === false);
    ok('T3 理智不足（34 < 35）→ 不开战', gate({ sanity: 34 }) === false);
    ok('T4 当日额度用满（2）→ 不开战', gate({ used: 2 }) === false);
    ok('T2/T3/T4 全满足 → 开战', gate({}) === true);
}

// ===============================================================
console.log('\n=== 9. startCombatId 三件套（字段 / 读取点 / 断言）===');
// ===============================================================
{
    ok('选项是 undefined → null', combatIdFromChoice(undefined) === null);
    ok('选项没挂 startCombatId → null', combatIdFromChoice({ text: '继续' }) === null);
    ok('startCombatId 是非字符串（手改档）→ null', combatIdFromChoice({ text: 'x', startCombatId: 42 }) === null);
    ok('startCombatId 是空串 → null', combatIdFromChoice({ text: 'x', startCombatId: '' }) === null);
    ok('startCombatId 全空白 → null', combatIdFromChoice({ text: 'x', startCombatId: '   ' }) === null);
    ok('startCombatId 正常 → 原样返回', combatIdFromChoice({ text: 'x', startCombatId: 'combat_alex_01' }) === 'combat_alex_01');

    const ev = { id: 'E1', choices: [{ text: '算了' }, { text: '进入他的精神域', startCombatId: 'combat_alex_01' }] };
    ok('shouldEnterCombat：没挂战斗的选项 → false', shouldEnterCombat(ev, 0) === false);
    ok('shouldEnterCombat：挂了战斗的选项 → true', shouldEnterCombat(ev, 1) === true);
    ok('shouldEnterCombat：越界下标 → false（不抛）', shouldEnterCombat(ev, 9) === false);

    const st = mkState('ALEX', { shielding: 50, pollution: 55, paranoia: 30, brutality: 60, craving: 40 });
    const gate = (o) => canStartCombatFromEvent({
        state: st, event: ev, choiceIndex: 1, dailyLimit: 2,
        entry: { minPollution: 55, minSanity: 35 }, charPollution: 55, ...o,
    });
    ok('T1 没挂战斗 → 直接 false', canStartCombatFromEvent({ state: st, event: ev, choiceIndex: 0, dailyLimit: 2, entry: { minPollution: 55, minSanity: 35 }, charPollution: 55 }) === false);
    ok('T1+T2+T3+T4 全满足 → true', gate({}) === true);
    ok('T2 侵蚀度不足 → false', gate({ charPollution: 54 }) === false);
    ok('T3 理智不足 → false', gate({ state: { ...st, player: { ...st.player, sanity: 34 } } }) === false);
    ok('T4 额度用满 → false', gate({ state: { ...st, combatDaily: { day: st.player.day, used: 2 } } }) === false);
}

// ===============================================================
console.log('\n=== 10. 模块准入（R1–R4）与纯函数性 ===');
// ===============================================================
{
    for (const f of ['combat.ts', 'combatEntry.ts']) {
        const src = readFileSync(join(ROOT, 'engine', f), 'utf8');
        ok(`${f} 不 import content/（数据全部由参数传入）`, !/from\s+['"][^'"]*content/.test(src));
        ok(`${f} 不建 enum（指令与结局都用字符串字面量联合）`, !/export\s+enum/.test(src));
        ok(`${f} 不碰 React / DOM`, !/from\s+['"]react/.test(src) && !/\bdocument\./.test(src));
        // 多行的 import type { ... } from '../types.ts' 跨了好几行，
        // 按行 grep 会把收尾的 `} from '../types.ts';` 判成「没带 import type」（假红）。
        // 所以整段匹配，只看 `import` 与 `{` 之间有没有 type。
        const typeImports = [...src.matchAll(/import\s+(type\s+)?\{[\s\S]*?\}\s*from\s*['"][^'"]*types\.ts['"]/g)];
        ok(`${f} 的 ../types.ts 导入全部带 import type（${typeImports.length} 处）`,
            typeImports.length > 0 && typeImports.every(m => (m[1] ?? '').trim() === 'type'),
            typeImports.map(m => m[0].replace(/\s+/g, ' ')).join(' | '));
    }
    // 纯函数：stepCombat 不改入参
    const cs = createCombat({ encounterId: 'x', characterId: 'ALEX', pollution: 55, shielding: 50, sanity: 100 });
    const snap = JSON.stringify(cs);
    const after = stepCombat(cs, ctxOf(60, 40), 'SOOTHE');
    ok('stepCombat 不改入参（返回新对象）', JSON.stringify(cs) === snap && after !== cs);
    ok('一步之后：污染 51 / 理智 89 / 回涨后 52（§8.2 第 1 回合）',
        after.pollution === 52 && after.sanity === 89, `污染 = ${after.pollution} / 理智 = ${after.sanity}`);
    // 战斗已结束后任何指令都不改变状态
    const ended = { ...after, outcome: 'WIN' };
    ok('战斗已结束后下指令不改变状态', stepCombat(ended, ctxOf(60, 40), 'SOOTHE') === ended);
}

// ===============================================================
console.log('\n=== 11. 数据锚定：combats.json / characters.json 必须等于手算表用的数 ===');
// 这一组是**数据的锚**（数据改了必须连手算表一起改），不是公式断言的期望值来源。
// ===============================================================
{
    const combats = JSON.parse(readFileSync(join(ROOT, 'content', 'data', 'combats.json'), 'utf8'));
    const chars = JSON.parse(readFileSync(join(ROOT, 'content', 'data', 'characters.json'), 'utf8'));
    const byId = Object.fromEntries(chars.map(c => [c.id, c]));

    const gKeys = Object.keys(G);
    ok(`globals 恰 17 项（实际 ${Object.keys(combats.globals).length}）`, Object.keys(combats.globals).length === 17);
    const diffs = gKeys.filter(k => combats.globals[k] !== G[k]);
    ok('combats.json 的 globals 与 §2.1 终值表逐项一致', diffs.length === 0,
        diffs.length ? '不一致：' + diffs.map(k => `${k} 手算 ${G[k]} / 数据 ${combats.globals[k]}`).join('、') : '');

    ok('tiers 长度 = 4', combats.tiers.length === 4);
    const tierDiff = combats.tiers.filter((t, i) => t.maxPollution !== TIERS[i].maxPollution || t.regen !== TIERS[i].regen);
    ok('tiers 与 §2.2 分档表逐档一致', tierDiff.length === 0, JSON.stringify(combats.tiers));
    ok('末档上界 = 100', combats.tiers[3].maxPollution === 100);
    ok('E6：数据里的 successLine === tiers[0].maxPollution', combats.globals.successLine === combats.tiers[0].maxPollution);

    // §8.1 的角色真实值
    const expect = {
        ALEX: { shielding: 50, brutality: 60, craving: 40 },
        SAMUEL: { shielding: 95, brutality: 20, craving: 10 },
        JULIAN: { shielding: 60, brutality: 10, craving: 60 },
        ZERO: { shielding: 80, brutality: 50, craving: 5 },
    };
    for (const [id, e] of Object.entries(expect)) {
        const c = byId[id];
        ok(`${id} 心防/戾气/好感 = ${e.shielding}/${e.brutality}/${e.craving}（§8.1 手算表用的数）`,
            !!c && c.shielding === e.shielding && c.brutality === e.brutality && c.craving === e.craving,
            c ? `实际 = ${c.shielding}/${c.brutality}/${c.craving}` : '角色不存在');
    }
}

// ===============================================================
console.log('\n=== 12. 开战门槛与快照构建（UI 侧唯一入口，不许另判一遍）===');
// ===============================================================
{
    const enc = mkEncounter('combat_alex_01', 'ALEX');
    const base = { encounter: enc, charPollution: 55, playerSanity: 100, used: 0, dailyLimit: 2 };

    const dead = gateCombatFromChoice({ ...base, encounter: null });
    ok('startCombatId 死链（查不到遭遇）→ UNKNOWN_ENCOUNTER，且不带回遭遇',
        dead.ok === false && dead.reason === 'UNKNOWN_ENCOUNTER' && dead.encounter === null);
    ok('T2 侵蚀度不足 → LOW_POLLUTION', gateCombatFromChoice({ ...base, charPollution: 54 }).reason === 'LOW_POLLUTION');
    ok('T3 理智不足 → LOW_SANITY', gateCombatFromChoice({ ...base, playerSanity: 34 }).reason === 'LOW_SANITY');
    ok('T4 当日额度用满 → NO_QUOTA', gateCombatFromChoice({ ...base, used: 2 }).reason === 'NO_QUOTA');
    // 原因的优先级固定（T2 → T3 → T4），UI 的文案才不会随机跳
    ok('T2/T3 同时不满足 → 先报 T2（顺序固定）',
        gateCombatFromChoice({ ...base, charPollution: 1, playerSanity: 1 }).reason === 'LOW_POLLUTION');
    const passGate = gateCombatFromChoice(base);
    ok('四门全过 → ok，且把遭遇带回给 UI 开场',
        passGate.ok === true && passGate.reason === null && passGate.encounter === enc);

    const setup = buildCombatSetup({ encounter: enc, pollution: 80, shielding: 50, sanity: 100 });
    ok('buildCombatSetup：id 取自遭遇、数值取自实时档案（敌人强度 100% 读档案）',
        setup.encounterId === 'combat_alex_01' && setup.characterId === 'ALEX'
        && setup.pollution === 80 && setup.shielding === 50 && setup.sanity === 100,
        JSON.stringify(setup));

    const ctx = buildCombatContext({ g: G, tiers: TIERS, brutality: 60, craving: 40, empathy: 60, playerShielding: 40 });
    ok('buildCombatContext：戾气/好感/疏导力/屏障按位落槽（玩家屏障 ≠ 角色心防）',
        ctx.brutality === 60 && ctx.craving === 40 && ctx.empathy === 60 && ctx.playerShielding === 40
        && ctx.g === G && ctx.tiers === TIERS);

    // 全链路：builders → createCombat → stepCombat，第一回合必须等于 §8.2 的手算值
    const cs0 = createCombat(buildCombatSetup({ encounter: enc, pollution: 55, shielding: 50, sanity: 100 }));
    const r1 = stepCombat(cs0, ctx, 'SOOTHE');
    ok('builders → createCombat → stepCombat 第 1 回合 = 侵蚀 52 / 理智 89（§8.2）',
        r1.pollution === 52 && r1.sanity === 89, `实际 = ${r1.pollution} / ${r1.sanity}`);
}

// ===============================================================
console.log('\n=== 13. UI 接线：startCombatId 的消费者真的存在 ===');
// 三件套缺一就是假开关 —— 这里是「消费者」那一半（另两半在第 9 组和第 12 组）。
// 静态断言：UI 与 React 生命周期绑死，装不进 node，只能查源码里有没有这条线。
// ===============================================================
{
    const app = readFileSync(join(ROOT, 'App.tsx'), 'utf8');
    const actions = readFileSync(join(ROOT, 'engine', 'actions.ts'), 'utf8');
    const overlay = readFileSync(join(ROOT, 'components', 'CombatOverlay.tsx'), 'utf8');

    ok('engine 侧读取点：applyEventChoice 把 startCombatId 回传给调用方',
        /startCombatId:\s*combatIdFromChoice\(/.test(actions));
    ok('UI 侧消费者：App 读 result.startCombatId 并拿它去过门槛',
        /result\.startCombatId/.test(app) && /gateCombatFromChoice\(/.test(app));
    ok('UI 侧消费者：App 真的渲染了战斗覆盖层与结算面板',
        /<CombatOverlay/.test(app) && /<CombatResultModal/.test(app));
    ok('A′ 落账：战斗结束走 applyCombatResult 一次性写回（战斗中不碰 GameState）',
        /applyCombatResult\(/.test(app) && /resolveCombat\(/.test(app));
    ok('覆盖层一律调 stepCombat，没在 UI 里另抄一份公式（无 floor/round）',
        /stepCombat\(/.test(overlay) && !/Math\.(floor|round)\(/.test(overlay));
    ok('术语纪律：角色侧走 charStatLabel(心防)、玩家侧走 playerStatLabel(屏障)',
        /charStatLabel\('shielding'\)/.test(overlay) && /playerStatLabel\('shielding'\)/.test(overlay));
    // 界面上禁止出现裸字段名（玩家看得到的地方不能写 shielding）
    ok('术语纪律：界面文本里没有裸写 shielding',
        !/>\s*shielding\s*</.test(overlay) && !/>\s*pollution\s*</.test(overlay));

    // 内容侧：至少有一个事件真的挂了战斗，且指向 combats.json 里存在的遭遇
    const events = JSON.parse(readFileSync(join(ROOT, 'content', 'data', 'events.json'), 'utf8'));
    const combats = JSON.parse(readFileSync(join(ROOT, 'content', 'data', 'combats.json'), 'utf8'));
    const combatIds = new Set(combats.encounters.map(e => e.id));
    const mounted = events.flatMap(e => (e.choices ?? []).map(c => c.startCombatId).filter(Boolean));
    ok('events.json 至少挂了一个战斗入口（否则战斗永远不可达）',
        mounted.length > 0, mounted.join('、') || '一个都没挂');
    ok('挂上去的战斗全部指向 combats.json 里存在的遭遇',
        mounted.length > 0 && mounted.every(id => combatIds.has(id)), mounted.join('、'));
}

console.log(`\n===== verify-combat 结果：${pass} 通过 / ${fail} 失败 =====`);
if (fail > 0) {
    console.log('✘ 战斗断言失败 —— 公式/结算/额度有一条与设计案手算表对不上，禁止放行本次构建。');
    process.exit(1);
}
console.log('✔ 战斗（回合结算 / 结算写回 / 额度 / 入口）断言全部通过');
process.exit(0);

// ---------------------------------------------------------------
// 夹具：收益块照 GDD v0.2 §6.3 的落盘示例写成字面量（不读 combats.json）
// ---------------------------------------------------------------
function mkEncounter(id, characterId) {
    const zero = { pollutionDelta: 0, craving: 0, paranoia: 0, brutality: 0, playerEmpathy: 0, playerShielding: 0, playerMerit: 0, setFlags: {}, nextEventId: null, timeCost: 2 };
    return {
        id, title: 't', characterId, startNarrative: '',
        entry: { locationId: 'TRAINING_GROUND', minPollution: 55, minSanity: 35 },
        rewards: {
            onWin: { pollutionDelta: 0, craving: 3, paranoia: 0, brutality: -2, playerEmpathy: 2, playerShielding: 1, playerMerit: 1, setFlags: { combat_won_alex_01: true }, nextEventId: null, timeCost: 2 },
            onLoseSanity: { ...zero, pollutionDelta: 8, paranoia: 2, timeCost: 2 },
            onLoseTimeout: { ...zero, pollutionDelta: 4, timeCost: 2 },
            onRetreat: { ...zero, timeCost: 1 },
        },
    };
}

function mkState(charId, charStats) {
    return {
        player: {
            name: 'T', role: '', day: 1, stamina: 100, sanity: 100, rank: 'A',
            empathy: 60, shielding: 40, merit: 10,
            spirit: { name: '', type: '', description: '' }, scent: '', cleanliness: 100, keyItems: [],
        },
        characters: { [charId]: { id: charId, paranoia: 30, ...charStats } },
        combatDaily: { day: 1, used: 0 },
        flags: {},
    };
}
