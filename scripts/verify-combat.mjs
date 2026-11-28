// ============================================================
// scripts/verify-combat.mjs — 精神域疏导战的断言网（常驻回归）
//
// 【守什么】
//   ① 战斗公式与 GDD v0.2 §8.8 的手算总表**逐格对齐**（11 个样本，一个都不能漏）
//   ② B2 = A′：CombatState 只活在内存里，玩家理智在结算时一次性写回
//   ③ 入场门槛 T2/T3 与三种入口（v1.0 删掉 T4 额度：不设次数限制）
//   ④ startCombatId 三件套（字段 / 读取点 / 断言）真的接上了
//
// 【两条死规定】
//   1. 期望值**全部写成字面量**，来源只有 GDD v0.2 §8.8 的手算表与 §2.1 的参数终值表。
//      绝不 import 被测模块的常量或函数当期望值 —— 从实现派生的断言，
//      实现被改坏时跟着变绿，门禁形同虚设（verify-cooldown.mjs:37-42 的教训）。
//   2. 数据锚定只钉「公式参数」与「手算表前提」，不钉开发者可改的内容数值：
//      combats.json 的 globals / tiers / successLine 仍在第 11 组逐项锚定
//      （它们是 §2.1 / §2.2 的参数终值表，改了手算表就对不上）；
//      characters.json 只锚 ALEX 一条（现行 v1.0 §2.3 实跑手算表前提），
//      其余角色的初始数值由开发者在可视化编辑器里自由配置，不逐位钉死。
//      但「数值不许写坏」另有护栏（第 11 组负向断言）：全体角色的 5 个数值
//      字段必须齐全、有限、整数且在 0–100 内 —— App.tsx 直接取这些值喂
//      buildCombatContext、没有兜底，写坏了就是「断言全绿但游戏按错数算」。
//      绝不拿数据当公式断言的期望值 —— 数据可以改，改了断言跟着变绿就是假绿。
//
// 用法：node --experimental-strip-types scripts/verify-combat.mjs
//   （失败条数 > 0 时 exit 1；已接进 package.json 的 test 链）
// ============================================================

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
    tierOf, regenOf, sootheAmount, pacifyAmount, damageOf, guardRecoverOf,
    createCombat, stepCombat, canStartCombat,
    resolveCombat, applyCombatResult, rewardsFor,
} from '../engine/combat.ts';
import {
    combatIdFromChoice, combatIdFromAction, gateCombat,
    buildCombatSetup, buildCombatContext, pickEncounterOnEnter,
} from '../engine/combatEntry.ts';
import { rollEncounter, encountersAtLocation } from '../engine/combatRoll.ts';
import { SAVE_TOP_LEVEL_KEYS } from '../engine/saveSchema.ts';
import { isOverlayOpen, canExecuteAction } from '../engine/actionGate.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
    if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { fail++; console.log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

// ---------------------------------------------------------------
// 参数字面量：战斗系统完整方案 v1.0 §7（16 项）+ 4 档分档
// 不从 combats.json 读 —— 这份是「手算表用的数」，第 11 组再拿它去锚定数据本身。
// 17 → 16：v1.0 删掉 dailyCombatLimit（N5：不要次数限制）。
// ---------------------------------------------------------------
const G = {
    roundLimit: 12, successLine: 40,
    sootheBase: 2, empathyDiv: 25, cravingDiv: 15, shieldDiv: 20, sootheMin: 1,
    pacifyShieldCut: 25, pacifyBase: 1, pacifyCravingDiv: 30,
    guardReduce: 0.35, guardRecoverBase: 2, guardRecoverShieldDiv: 25,
    damageBase: 8, brutalityDiv: 10, shieldingDamageScale: 200,
};
const TIERS = [
    { maxPollution: 40, regen: 0, label: '冷静' },
    { maxPollution: 60, regen: 1, label: '躁动' },
    { maxPollution: 80, regen: 2, label: '狂化' },
    { maxPollution: 100, regen: 3, label: '暴走' },
];

// 角色数值口径：只有 ALEX 的心防50 / 戾气60 / 好感40 是现行《战斗系统-完整方案-v1.0》
//   §2.3 实跑手算表（入场 55 → 胜 5 回合 / 68 → 必败）的前提，第 11 组仍锚定它。
//   SAMUEL / JULIAN / ZERO 及后续新增角色的初始数值由开发者在可视化编辑器里
//   自由配置，不再逐位锚定；SAMPLES 里的 ctxOf 数值是脚本内写死的手算输入，
//   不是 characters.json 的期望值。旧 GDD v0.2 §8.1 的四角色表已作废，仅 ALEX 有效。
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
    // v1.0 N5：combatDaily 整个删掉了，所以条件从「除它之外没有」收紧为「一个都没有」
    ok('SAVE_TOP_LEVEL_KEYS 里没有任何 combat 开头的键（战斗状态不入存档）',
        SAVE_TOP_LEVEL_KEYS.filter(k => k.startsWith('combat')).length === 0,
        SAVE_TOP_LEVEL_KEYS.filter(k => k.startsWith('combat')).join(' / '));
    ok('删掉的 combatDaily 不在白名单里（v1.0 N5：不要次数限制）',
        !SAVE_TOP_LEVEL_KEYS.includes('combatDaily'));

    const enc = mkEncounter('combat_alex_01', 'ALEX');
    // 打满战例 A：5 回合胜，理智 56
    const r = play({ encounterId: 'combat_alex_01', characterId: 'ALEX', pollution: 55, shielding: 50, sanity: 100 }, ctxOf(60, 40), ['SOOTHE']);
    const res = resolveCombat(r.cs, enc);
    ok('结算把战斗中累计的承伤一次性写回（playerSanity = 56）', res.playerSanity === 56, '实际 = ' + res.playerSanity);

    const st = mkState('ALEX', { shielding: 50, pollution: 55, paranoia: 30, brutality: 60, craving: 40 });
    const before = JSON.stringify(st);
    const next = applyCombatResult(st, res);
    ok('applyCombatResult 不就地修改入参（纯函数）', JSON.stringify(st) === before);
    ok('写回后 player.sanity = 56', next.player.sanity === 56, '实际 = ' + next.player.sanity);
    ok('写回后角色侵蚀度 = 本场终值 39（胜块 pollutionDelta = 0）', next.characters.ALEX.pollution === 39,
        '实际 = ' + next.characters.ALEX.pollution);
    // §5.3 胜利收益：好感 +3 / 戾气 −2 / 固执 0 / 疏导力 +2 / 屏障 +1 / 名望 +1
    ok('胜利收益 · 角色好感 40 → 43', next.characters.ALEX.craving === 43, '实际 = ' + next.characters.ALEX.craving);
    ok('胜利收益 · 角色戾气 60 → 58', next.characters.ALEX.brutality === 58, '实际 = ' + next.characters.ALEX.brutality);
    ok('胜利收益 · 角色固执 30 → 30（赢了不该让他更疑心）', next.characters.ALEX.paranoia === 30,
        '实际 = ' + next.characters.ALEX.paranoia);
    ok('胜利收益 · 玩家疏导力 60 → 62', next.player.empathy === 62, '实际 = ' + next.player.empathy);
    ok('胜利收益 · 玩家屏障 40 → 41', next.player.shielding === 41, '实际 = ' + next.player.shielding);
    ok('胜利收益 · 玩家名望 10 → 11', next.player.merit === 11, '实际 = ' + next.player.merit);
    ok('胜利 flag 由数据给出并原样合入（combat_won_alex_01）', next.flags.combat_won_alex_01 === true);
    // 结算不记账（v1.0 N5）：删掉额度后，GameState 里没有任何战斗计数器
    ok('结算后 GameState 里没有战斗计数器（不设次数限制）',
        !Object.keys(next).some(k => k.startsWith('combat') && k !== 'completedEventIds'),
        Object.keys(next).filter(k => k.startsWith('combat')).join(' / '));
    ok('结算时间 = 2h，与回合数无关（§6-1：打 5 回合也是 2h）', res.timeCost === 2, '实际 = ' + res.timeCost);
    const rB = play({ encounterId: 'combat_alex_01', characterId: 'ALEX', pollution: 65, shielding: 50, sanity: 100 }, ctxOf(60, 40), ['SOOTHE']);
    ok('打 9 回合的战例 B 结算时间同样是 2h', resolveCombat(rB.cs, enc).timeCost === 2);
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

    const res = resolveCombat(cs, enc);
    const st = mkState('ALEX', { shielding: 50, pollution: 55, paranoia: 30, brutality: 60, craving: 40 });
    const next = applyCombatResult(st, res);
    ok('撤退：本场进度全部作废，侵蚀度回退到进场值 55', next.characters.ALEX.pollution === 55,
        '实际 = ' + next.characters.ALEX.pollution);
    ok('撤退：已承受的理智损失照算不退（78）', next.player.sanity === 78, '实际 = ' + next.player.sanity);
    ok('撤退：零收益 · 角色好感不变（40）', next.characters.ALEX.craving === 40, '实际 = ' + next.characters.ALEX.craving);
    ok('撤退：零收益 · 玩家疏导力不变（60）', next.player.empathy === 60, '实际 = ' + next.player.empathy);
    ok('撤退：零收益 · 不给任何 flag', Object.keys(next.flags).length === 0, JSON.stringify(next.flags));
    ok('撤退结算时间 = 1h（比胜/败快）', res.timeCost === 1, '实际 = ' + res.timeCost);
}

// ===============================================================
console.log('\n=== 8. 入场门槛：T2 / T3（v1.0 起没有 T4 额度）===');
// 这一组原本叫「C4 rollover」：守卫 combatDaily 的换日清零、手改档夹取、
// 负数夹取。v1.0 把次数限制整个删掉后，那三条连同它们守的对象一起消失 ——
// 没有计数器，就不需要「计数器被改坏了怎么办」的守卫。
// 保留的是 T2/T3 两道真门槛（它们限制的是数值够不够，不是次数）。
// ===============================================================
{
    const gate = (o) => canStartCombat({
        pollution: 55, sanity: 100, entry: { minPollution: 55, minSanity: 35 }, ...o,
    });
    ok('T2 侵蚀度不足（54 < 55）→ 不开战', gate({ pollution: 54 }) === false);
    ok('T3 理智不足（34 < 35）→ 不开战', gate({ sanity: 34 }) === false);
    ok('T2/T3 全满足 → 开战', gate({}) === true);
    // 负向 + 边界：门槛是「≥」不是「>」，卡在阈值上必须能打
    ok('侵蚀度刚好卡在门槛（55）→ 能打（门槛是 ≥ 不是 >）', gate({ pollution: 55 }) === true);
    ok('理智刚好卡在门槛（35）→ 能打', gate({ sanity: 35 }) === true);
    // 行为级负向：连问 5 次「能不能打」，第 2 场之后也必须还是能打。
    // T4 在的时候，第 2 场会被额度拦住 —— 这条断言就是「T4 真的没了」的证明。
    let allFive = true;
    for (let i = 0; i < 5; i++) allFive = allFive && gate({}) === true;
    ok('连打 5 场都能开（不设次数限制：第 2 场不会被额度拦住）', allFive);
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

    // 「这个选项挂没挂战斗」只由 combatIdFromChoice 判（engine 侧唯一的读取点，
    // engine/actions.ts 直接用它）。曾经还有 shouldEnterCombat / canStartCombatFromEvent
    // 两个包装：它们是第二套入场判定，engine 与 UI 都没有调用点（UI 用的是
    // 第 12 组的 gateCombat），留着就是规则漂移的源头 —— 已连断言一起删。
}

// ===============================================================
console.log('\n=== 10. 模块准入（R1–R4）与纯函数性 ===');
// ===============================================================
{
    // 三个战斗 engine 文件全部过同一组准入检查（combatRoll.ts 是 v1.0 新增，同批纳入）
    for (const f of ['combat.ts', 'combatEntry.ts', 'combatRoll.ts', 'actionGate.ts']) {
        const src = readFileSync(join(ROOT, 'engine', f), 'utf8');
        ok(`${f} 不 import content/（数据全部由参数传入）`, !/from\s+['"][^'"]*content/.test(src));
        ok(`${f} 不建 enum（指令与结局都用字符串字面量联合）`, !/export\s+enum/.test(src));
        ok(`${f} 不碰 React / DOM`, !/from\s+['"]react/.test(src) && !/\bdocument\./.test(src));
        // Step 18 静态门禁（方案 §3.2）：随机数只准出现在 UI 层。
        // 引擎自己摇骰子的话，断言就再也复现不出同一场战斗 —— 这不是风格偏好，
        // 是「可测性」本身。时间 API 同理（时间也是随机源）。
        // 扫描前先剥掉注释 —— 本规则自己的说明文字里就写着这些词，
        // 连注释一起扫会把「守卫的说明书」误判成「违禁使用」。
        const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
        ok(`${f} 全文禁 Math.random / crypto / Date.now / performance.now（随机与时钟只准出现在 UI 层）`,
            !/Math\.random|crypto|Date\.now|performance\.now/.test(codeOnly));
        // 多行的 import type { ... } from '../types.ts' 跨了好几行，
        // 按行 grep 会把收尾的 `} from '../types.ts';` 判成「没带 import type」（假红）。
        // 所以整段匹配，只看 `import` 与 `{` 之间有没有 type。
        // actionGate.ts 不引 types.ts（它的入参是 UI 状态，不是数据契约），
        // 所以这里判的是「凡引了 types.ts 的，必须全部带 import type」，不是「必须引」。
        const typeImports = [...src.matchAll(/import\s+(type\s+)?\{[\s\S]*?\}\s*from\s*['"][^'"]*types\.ts['"]/g)];
        ok(`${f} 的 ../types.ts 导入全部带 import type（${typeImports.length} 处）`,
            typeImports.every(m => (m[1] ?? '').trim() === 'type'),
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
console.log('\n=== 11. 数据锚定：combats.json 全局参数 + ALEX 手算表前提 / 全角色数值合法性 ===');
// combats.json 的全局参数是公式参数终值表（§2.1 / §2.2），继续逐项锚定；
// characters.json 只锚 ALEX 一条（现行 v1.0 §2.3 实跑手算表前提），其余角色
// 的初始数值由开发者在可视化编辑器里自由配置，不逐位钉死。
// 但「不许写坏」仍要守住：全体角色 5 个数值字段做负向断言（见组内 illegalCharStats）。
// ===============================================================
{
    const combats = JSON.parse(readFileSync(join(ROOT, 'content', 'data', 'combats.json'), 'utf8'));
    const chars = JSON.parse(readFileSync(join(ROOT, 'content', 'data', 'characters.json'), 'utf8'));
    const byId = Object.fromEntries(chars.map(c => [c.id, c]));

    const gKeys = Object.keys(G);
    ok(`globals 恰 16 项（实际 ${Object.keys(combats.globals).length}）`, Object.keys(combats.globals).length === 16);
    const diffs = gKeys.filter(k => combats.globals[k] !== G[k]);
    ok('combats.json 的 globals 与 §2.1 终值表逐项一致', diffs.length === 0,
        diffs.length ? '不一致：' + diffs.map(k => `${k} 手算 ${G[k]} / 数据 ${combats.globals[k]}`).join('、') : '');

    ok('tiers 长度 = 4', combats.tiers.length === 4);
    const tierDiff = combats.tiers.filter((t, i) => t.maxPollution !== TIERS[i].maxPollution || t.regen !== TIERS[i].regen);
    ok('tiers 与 §2.2 分档表逐档一致', tierDiff.length === 0, JSON.stringify(combats.tiers));
    ok('末档上界 = 100', combats.tiers[3].maxPollution === 100);
    ok('E6：数据里的 successLine === tiers[0].maxPollution', combats.globals.successLine === combats.tiers[0].maxPollution);

    // 现行《战斗系统-完整方案-v1.0》§2.3 实跑手算表（入场 55 → 胜 5 回合 /
    // 68 → 必败）只用到 ALEX 这一组数，必须继续锚定；其余角色的初始数值
    // 由开发者在可视化编辑器里自由配置，不再逐位钉死（旧 v0.2 §8.1 那三组
    // 数出自 docs/_作废/，无现行手算场景）。
    const expect = {
        ALEX: { shielding: 50, brutality: 60, craving: 40 },
    };
    for (const [id, e] of Object.entries(expect)) {
        const c = byId[id];
        ok(`${id} 心防/戾气/好感 = ${e.shielding}/${e.brutality}/${e.craving}（现行 v1.0 §2.3 手算表前提）`,
            !!c && c.shielding === e.shielding && c.brutality === e.brutality && c.craving === e.craving,
            c ? `实际 = ${c.shielding}/${c.brutality}/${c.craving}` : '角色不存在');
    }

    // -----------------------------------------------------------
    // 负向护栏：characters.json 全体角色的 5 个数值字段必须
    // 「齐全 + 有限 + 整数 + 0–100」。App.tsx:338/344/345 直接取
    // char.shielding / brutality / craving 喂 buildCombatContext，没有兜底；
    // 战斗公式拿这些数做 floor 与除法，缺字段 / NaN / Infinity / 小数 /
    // 越界都会让战斗算错或卡死。字段名与阈值 0 / 100 全部写死字面量，
    // 不 import 任何模块常量，也不引用被测模块的导出。
    // -----------------------------------------------------------
    const illegalCharStats = (chars) => {
        const problems = [];
        const FIELDS = ['shielding', 'pollution', 'paranoia', 'brutality', 'craving'];
        const list = Array.isArray(chars) ? chars : [];
        if (!Array.isArray(chars)) {
            problems.push('(根节点) · characters.json · 实际值 非数组 · 角色列表必须是数组');
        }
        for (const c of list) {
            const id = c && c.id !== undefined ? String(c.id) : '(缺 id)';
            for (const f of FIELDS) {
                const v = c ? c[f] : undefined;
                let why = '';
                if (v === undefined) why = '字段缺失';
                else if (typeof v !== 'number' || !Number.isFinite(v)) why = '不是有限数（非 number / NaN / Infinity）';
                else if (!Number.isInteger(v)) why = '不是整数';
                else if (v < 0 || v > 100) why = '越界（须 0–100）';
                if (why) problems.push(`${id} · ${f} · 实际值 ${String(v)} · ${why}`);
            }
        }
        return problems;
    };

    // 磁盘数据：传的是 characters.json 全体角色（含后来新增的 NEW_CHAR_1），
    // 不是只传上面锚定的那几个写死 id —— 以后再加角色也照样被覆盖。
    const diskProblems = illegalCharStats(chars);
    ok('全角色数值合法性：characters.json 全体角色 5 字段无非法值（期望 0 条问题）',
        diskProblems.length === 0,
        diskProblems.length ? `共 ${diskProblems.length} 条，逐条明细如下` : '');
    // 失败时把「角色 id · 字段名 · 实际值 · 违规原因」逐条打出来，方便在编辑器里定位；
    // 通过时 diskProblems 为空，一行都不会多打印。
    for (const p of diskProblems) console.log('      · ' + p);

    // 变异保护：JSON 文件里写不出 NaN / Infinity，坏样本只能用 JS 对象直接构造；
    // 每条都断言检测器「恰抓到 1 条」，防止检测器空转（永远返回 [] 也会全绿）。
    // 样本字段与期望计数全部写死字面量。
    const BAD_SAMPLES = [
        ['缺 craving',              { id: 'P1', shielding: 0, pollution: 0, paranoia: 0, brutality: 0 }],
        ['craving = NaN',           { id: 'P2', shielding: 0, pollution: 0, paranoia: 0, brutality: 0, craving: NaN }],
        ['craving = Infinity',      { id: 'P3', shielding: 0, pollution: 0, paranoia: 0, brutality: 0, craving: Infinity }],
        ['craving = 1.5（非整数）', { id: 'P4', shielding: 0, pollution: 0, paranoia: 0, brutality: 0, craving: 1.5 }],
        ['craving = -1（越下界）',  { id: 'P5', shielding: 0, pollution: 0, paranoia: 0, brutality: 0, craving: -1 }],
        ['craving = 101（越上界）', { id: 'P6', shielding: 0, pollution: 0, paranoia: 0, brutality: 0, craving: 101 }],
    ];
    for (const [label, c] of BAD_SAMPLES) {
        const problems = illegalCharStats([c]);
        ok(`自检 · ${label} → 恰 1 条问题`, problems.length === 1, problems.join(' | '));
    }
    ok('自检 · 全合法样本（5 字段都是 0）→ 0 条问题',
        illegalCharStats([{ id: 'P0', shielding: 0, pollution: 0, paranoia: 0, brutality: 0, craving: 0 }]).length === 0);
    ok('自检 · 坏值出现在第 2 个角色也抓得到（遍历全体，不是只看首个 / 只认写死 id）',
        illegalCharStats([
            { id: 'P7', shielding: 0, pollution: 0, paranoia: 0, brutality: 0, craving: 0 },
            { id: 'P8', shielding: 0, pollution: 0, paranoia: 0, brutality: 0, craving: 101 },
        ]).length === 1);
}

// ===============================================================
console.log('\n=== 12. 开战门槛与快照构建（UI 侧唯一入口，不许另判一遍）===');
// ===============================================================
{
    const enc = mkEncounter('combat_alex_01', 'ALEX');
    const base = { encounter: enc, charPollution: 55, playerSanity: 100 };

    const dead = gateCombat({ ...base, encounter: null });
    ok('startCombatId 死链（查不到遭遇）→ UNKNOWN_ENCOUNTER，且不带回遭遇',
        dead.ok === false && dead.reason === 'UNKNOWN_ENCOUNTER' && dead.encounter === null);
    ok('T2 侵蚀度不足 → LOW_POLLUTION', gateCombat({ ...base, charPollution: 54 }).reason === 'LOW_POLLUTION');
    ok('T3 理智不足 → LOW_SANITY', gateCombat({ ...base, playerSanity: 34 }).reason === 'LOW_SANITY');
    // 原因的优先级固定（T2 → T3），UI 的文案才不会随机跳
    ok('T2/T3 同时不满足 → 先报 T2（顺序固定）',
        gateCombat({ ...base, charPollution: 1, playerSanity: 1 }).reason === 'LOW_POLLUTION');
    const passGate = gateCombat(base);
    ok('四门全过 → ok，且把遭遇带回给 UI 开场',
        passGate.ok === true && passGate.reason === null && passGate.encounter === enc);

    const setup = buildCombatSetup({ encounter: enc, pollution: 80, shielding: 50, sanity: 100 });
    ok('buildCombatSetup：id 取自遭遇、数值取自实时档案（敌人强度 100% 读档案）',
        setup.encounterId === 'combat_alex_01' && setup.characterId === 'ALEX'
        && setup.pollution === 80 && setup.shielding === 50 && setup.sanity === 100,
        JSON.stringify(setup));

    // 四个槽位取**互不相同**的值（11 / 22 / 33 / 44）。
    // 之前用 60 / 40 —— 正好是 ALEX 真实戾气与玩家基础练度，于是
    // 「戾气↔疏导力」「好感↔玩家屏障」两两同值：这两组恰恰同名不同义、
    // 最容易填反，而填反了断言照样全绿（QA 实测）。改成各不相同的数后，
    // 任何一槽填反都会立刻变红。
    const ctx = buildCombatContext({ g: G, tiers: TIERS, brutality: 11, craving: 22, empathy: 33, playerShielding: 44 });
    ok('buildCombatContext：戾气/好感/疏导力/屏障按位落槽（四槽互不相同，任一填反必红）',
        ctx.brutality === 11 && ctx.craving === 22 && ctx.empathy === 33 && ctx.playerShielding === 44
        && ctx.g === G && ctx.tiers === TIERS);

    // 全链路：builders → createCombat → stepCombat。
    // 期望值是按上面四个新输入**重新手算**的字面量（不引用任何被测模块的导出）：
    //   疏导量 = 2 + ⌊33/25⌋ + ⌊22/15⌋ − ⌊50/20⌋ = 2 + 1 + 1 − 2 = 2   → 侵蚀 55 → 53
    //   承伤   = round((8 + ⌊11/10⌋) × (1 − 44/200)) = round(9 × 0.78) = 7  → 理智 100 → 93
    //   回涨   = +1（55 落在 41–60 那一档）                                  → 侵蚀 53 → 54
    const cs0 = createCombat(buildCombatSetup({ encounter: enc, pollution: 55, shielding: 50, sanity: 100 }));
    const r1 = stepCombat(cs0, ctx, 'SOOTHE');
    ok('builders → createCombat → stepCombat 第 1 回合 = 侵蚀 54 / 理智 93（按 11/22/33/44 手算）',
        r1.pollution === 54 && r1.sanity === 93, `实际 = ${r1.pollution} / ${r1.sanity}`);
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
    // 下面每一条都锚「读点 → 实际调用」这条链，不只锚函数名 ——
    // 只查 `gateCombat(` 这种裸标识符会被 import 行骗过：把调用删掉、留着 import，
    // 断言照样绿（QA 的 M23 就是在概率五档上这么验出来的）。
    ok('UI 侧消费者（一次性入口）：App 读 result.startCombatId 后真的拿它去开战',
        /result\.startCombatId[\s\S]{0,400}?openCombat\(result\.state, enc\)/.test(app));
    // 常驻入口（方案 §3.1）：行动挂 startCombatId → combatIdFromAction → 同一道 gate
    ok('UI 侧消费者（常驻入口）：App 用 combatIdFromAction 读行动上的战斗并真的去开战',
        /combatIdFromAction\(action\)[\s\S]{0,400}?openCombat\(result\.state, enc\)/.test(app));
    // 随机入口（方案 §3.2）：进地点掷骰，随机数只准出现在 UI 层
    ok('UI 侧消费者（随机入口）：App 进地点时构造 pickEncounterOnEnter 调用，Math.random 在 UI 层产生',
        /pickEncounterOnEnter\(\{[\s\S]{0,300}?encounters: COMBAT_ENCOUNTERS[\s\S]{0,300}?roll: Math\.random\(\)/.test(app));
    ok('UI 侧消费者：App 真的渲染了战斗覆盖层与结算面板',
        /<CombatOverlay/.test(app) && /<CombatResultModal/.test(app));
    ok('A′ 落账：战斗结束走 applyCombatResult 一次性写回（战斗中不碰 GameState）',
        /resolveCombat\(payload\.cs, session\.enc\)/.test(app)
        && /applyCombatResult\(session\.base, res\)/.test(app));
    ok('覆盖层一律调 stepCombat，没在 UI 里另抄一份公式（无 floor/round）',
        /stepCombat\(cs, ctx, cmd\)/.test(overlay) && !/Math\.(floor|round)\(/.test(overlay));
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

// ===============================================================
console.log('\n=== 14. 随机入口：rollEncounter 四条边界（方案 §10）===');
// 期望值全是写死的字面量。roll 由参数传入 —— 本组顺带证明引擎不自己摇骰子。
// ===============================================================
{
    ok('rollEncounter(0.35, 0.34) === true（0.34 落在 0.35 以内）', rollEncounter(0.35, 0.34) === true);
    ok('rollEncounter(0.35, 0.36) === false（0.36 超出 0.35）', rollEncounter(0.35, 0.36) === false);
    ok('rollEncounter(1, 0.99) === true（chance=1 必遇）', rollEncounter(1, 0.99) === true);
    ok('rollEncounter(1, 1) === true（必遇对 roll 取值域外的兜底）', rollEncounter(1, 1) === true);
    ok('chance 为负 → 不触发（非法配置不炸、不判中）', rollEncounter(-0.5, 0) === false);
    ok('chance = 0 → 不触发（「概率 0」是非法配置，唯一合法表示是删掉字段）', rollEncounter(0, 0.001) === false);
    ok('chance = NaN → 不触发', rollEncounter(NaN, 0.5) === false);
    ok('chance 非数字（字符串 "0.5"）→ 不触发', rollEncounter('0.5', 0.2) === false);
    ok('roll = NaN → 不触发', rollEncounter(0.5, NaN) === false);
    ok('roll 非数字（null）→ 不触发', rollEncounter(0.5, null) === false);
}

// ===============================================================
console.log('\n=== 15. locationId 的读取点：encountersAtLocation ===');
// CombatEntry.locationId 从前是「校验读、运行时没人读」的假开关，这组是它的赎罪券。
// ===============================================================
{
    const encAt = (id, locationId, chance) => ({
        ...mkEncounter(id, 'ALEX'),
        entry: { locationId, chance, minPollution: 55, minSanity: 35 },
    });
    const list = [
        encAt('combat_alex_01', 'TRAINING_GROUND', 0.35),
        encAt('combat_alex_02', 'DORM'),            // 同列表、别的地点
        encAt('combat_alex_03', 'TRAINING_GROUND'),  // 同地点、没挂 chance（常驻载体不参与随机）
    ];

    const hit = encountersAtLocation(list, 'TRAINING_GROUND');
    ok('按地点取子集：TRAINING_GROUND 上恰 2 场（chance 挂不挂都算「挂在这」）',
        hit.length === 2 && hit.map(e => e.id).join() === 'combat_alex_01,combat_alex_03',
        '实际 = ' + hit.map(e => e.id).join());
    ok('按地点隔离：DORM 只取到挂在 DORM 的那 1 场（不含训练场的）',
        (() => { const d = encountersAtLocation(list, 'DORM'); return d.length === 1 && d[0].id === 'combat_alex_02'; })(),
        '实际 = ' + encountersAtLocation(list, 'DORM').map(e => e.id).join());
    ok('整个列表没有的地点 → 空数组', encountersAtLocation(list, 'CANTEEN').length === 0);
    ok('encounters 非数组（半成品数据）→ 空数组不抛', Array.isArray(encountersAtLocation(null, 'DORM')));
    ok('返回的是子集（不改原数组）', list.length === 3);
}

// ===============================================================
console.log('\n=== 16. 三种入口收敛到同一道门（gateCombat / pickEncounterOnEnter）===');
// 每种入口一条「能打到」+ 一条「打不到」（方案 §10 验收）。
// 一次性入口的正负向在 12 组已覆盖（gateCombat 本体），这里补常驻与随机。
// ===============================================================
{
    const enc = mkEncounter('combat_alex_01', 'ALEX');
    const list = [
        { ...enc, entry: { locationId: 'TRAINING_GROUND', chance: 0.35, minPollution: 55, minSanity: 35 } },
    ];
    const mk = (over = {}) => ({
        encounters: list, locationId: 'TRAINING_GROUND',
        roll: 0.3, pollutionOf: () => 55, playerSanity: 100, ...over,
    });

    // 随机入口：能打到（掷中 + 门槛全过）
    ok('随机入口「能打到」：roll 0.3 < chance 0.35 且门槛全过 → 带回遭遇',
        pickEncounterOnEnter(mk()) === list[0]);
    // 随机入口：打不到（没掷中 —— 正常结果，不是错误）
    ok('随机入口「打不到」：roll 0.9 ≥ chance 0.35 → null（这次没撞见）',
        pickEncounterOnEnter(mk({ roll: 0.9 })) === null);
    // 随机入口：打不到（掷中了但 T2 不过）
    ok('随机入口「打不到」：掷中但侵蚀度 54 < 55 → null（同一道 gate 拦住）',
        pickEncounterOnEnter(mk({ pollutionOf: () => 54 })) === null);
    // 没挂 chance 的遭遇不参与随机
    const noChance = [{ ...enc, entry: { locationId: 'TRAINING_GROUND', minPollution: 55, minSanity: 35 } }];
    ok('没挂 chance 的遭遇不参与随机（roll=0 也轮不到它）',
        pickEncounterOnEnter({ encounters: noChance, locationId: 'TRAINING_GROUND', roll: 0, pollutionOf: () => 55, playerSanity: 100 }) === null);

    // 常驻入口：读取点与 gate 的收敛 —— combatIdFromAction 与 combatIdFromChoice 同一套容错
    const act = { id: 'a1', label: '进入他的精神域', startCombatId: 'combat_alex_01' };
    ok('常驻入口「能打到」：combatIdFromAction 读出行动上的战斗 id',
        combatIdFromAction(act) === 'combat_alex_01');
    ok('常驻入口「打不到」：空串/空白 startCombatId → null（= 这条行动不挂战斗）',
        combatIdFromAction({ ...act, startCombatId: '   ' }) === null);
    ok('常驻入口「打不到」：非字符串（手改档写成数字）→ null',
        combatIdFromAction({ ...act, startCombatId: 42 }) === null);
    ok('常驻入口「打不到」：行动没挂 startCombatId → null',
        combatIdFromAction({ id: 'a1', label: '普通行动' }) === null);
    ok('两种载体同一套容错：combatIdFromAction 与 combatIdFromChoice 对同一份坏数据判定一致',
        combatIdFromAction({ startCombatId: 'x' }) === combatIdFromChoice({ startCombatId: 'x' })
        && combatIdFromAction({ startCombatId: '' }) === combatIdFromChoice({ startCombatId: '' }));
}

// ===============================================================
console.log('\n=== 17. 数值边界（方案 §2.3，删次数限制后的可达域）===');
// ALEX 心防50/戾气60/好感40，玩家疏导力60/屏障40/理智100，纯 SOOTHE。
// 期望值全部写死字面量 —— 68 是「纯疏导必败」的第一格（再高一格就赢了）。
// ===============================================================
{
    const ctx = ctxOf(60, 40);
    const runAt = (pollution) =>
        play({ pollution, shielding: 50, encounterId: 'x', characterId: 'ALEX', sanity: 100 }, ctx, ['SOOTHE']);

    // 胜侧四格
    const r55 = runAt(55);
    ok('入场 55：胜 · 5 回合 · 理智剩 56（=战例 A）',
        r55.cs.outcome === 'WIN' && r55.rounds === 5 && r55.cs.sanity === 56,
        `实际 = ${r55.cs.outcome}/${r55.rounds}/${r55.cs.sanity}`);
    ok('入场 55：终值侵蚀 39', r55.cs.pollution === 39, '实际 = ' + r55.cs.pollution);
    const r65 = runAt(65);
    ok('入场 65：胜 · 9 回合 · 理智剩 12',
        r65.cs.outcome === 'WIN' && r65.rounds === 9 && r65.cs.sanity === 12,
        `实际 = ${r65.cs.outcome}/${r65.rounds}/${r65.cs.sanity}`);
    for (const p of [66, 67]) {
        const r = runAt(p);
        ok(`入场 ${p}：胜 · 10 回合 · 理智剩 1（悬崖边最后一格可胜）`,
            r.cs.outcome === 'WIN' && r.rounds === 10 && r.cs.sanity === 1,
            `实际 = ${r.cs.outcome}/${r.rounds}/${r.cs.sanity}`);
    }
    // 败侧两格：负向断言（不该出现胜）
    const r68 = runAt(68);
    ok('入场 68：必败 · 理智耗尽（SANITY）—— 纯疏导可达域的上界',
        r68.cs.outcome === 'LOSE' && r68.cs.loseReason === 'SANITY',
        `实际 = ${r68.cs.outcome}${r68.cs.loseReason ? '·' + r68.cs.loseReason : ''}`);
    const r80 = runAt(80);
    ok('入场 80：必败（不许因为「高侵蚀」反而能赢）',
        r80.cs.outcome === 'LOSE' && r80.cs.outcome !== 'WIN',
        `实际 = ${r80.cs.outcome}${r80.cs.loseReason ? '·' + r80.cs.loseReason : ''}`);
}

// ===============================================================
console.log('\n=== 18. N4：数值只随玩家的选择变（小时 Tick 零增减）===');
// tick.ts 经 constants → content 间接 import JSON，node 装不进来（实测
// ERR_MODULE_NOT_FOUND），所以按项目既有口径（13 组对 UI 的做法）守源码。
// 既有 Tick 行为登记：cleanliness 清洁度衰减（宿舍/医疗中心除外）——
// 它不是养成/战斗属性，是既有设计，单独保留、不误伤。
// ===============================================================
{
    const src = readFileSync(join(ROOT, 'engine', 'tick.ts'), 'utf8');
    const m = src.match(/export const applyHourTick[\s\S]*?\n\};/);
    ok('N4：applyHourTick 存在且函数体可取到（守卫挂上钩子）', m !== null);
    const body = m ? m[0] : '';
    if (m) {
        ok('N4：玩家侧唯一的 Tick 写点是 cleanliness（清洁度衰减，既有设计保留）',
            /player:\s*\{\s*\.\.\.prev\.player,\s*cleanliness\s*\}/.test(body));
        ok('N4：角色侧零写点（characters 不出现在任何赋值目标上）',
            !/characters\s*[:=]/.test(body));
        const PROTECTED = ['sanity', 'stamina', 'empathy', 'shielding', 'merit',
            'pollution', 'craving', 'paranoia', 'brutality'];
        // 只匹配「键:」或「=」的写形态 —— char.pollution > 80 这类只读判定不在此列
        const hits = PROTECTED.filter(k => new RegExp(`\\b${k}\\s*[:=]`).test(body));
        ok(`N4：九个养成/战斗属性在 Tick 里零赋值（9 项逐一扫）`, hits.length === 0,
            hits.length ? '越界写入：' + hits.join('、') : '');
    }
}

// ===============================================================
console.log('\n=== 19. 三件套：三种入口的编辑器写入点已在位（Step 19-20 已落地）===');
// 这三条原先是「标红登记」（写死「写入点当前缺席」），本阶段落地后翻成正断言。
// 翻的方式不是「存在字符串」就算数 —— 那太松了（注释里提一句也会绿）。
// 下面每条都同时查三样：① 控件真的渲染了 ② 绑的是对的字段 ③ 留空时删键而不是写空串。
// ===============================================================
{
    const editorDir = join(ROOT, 'editor');
    const combatFormSrc = readFileSync(join(editorDir, 'combatForm.ts'), 'utf8');
    const locPanel = readFileSync(join(editorDir, 'LocationPanel.tsx'), 'utf8');
    const evFormSrc = readFileSync(join(editorDir, 'EventForm.tsx'), 'utf8');
    const editorApp = readFileSync(join(editorDir, 'EditorApp.tsx'), 'utf8');

    // ① chance 的写入点（地点页「此处战斗」区块）
    ok('写入点①：combatForm 有 setEncounterChance（概率五档落盘）',
        /export const setEncounterChance/.test(combatFormSrc));
    ok('写入点①：设「安全」是真的 delete 掉 chance 键，不是写成 0 或 null',
        /delete\s+entry\.chance/.test(combatFormSrc));
    // D-12：QA 的 M23 —— 把概率下拉改成「不绑定的死控件」，这条原来的写法
    // （/setEncounterChance\(/ 裸标识符）全绿，因为 import 行里也有这个字符串。
    // 必须锚「概率标签 → select → onChange → setEncounterChance」整条链。
    ok('写入点①：概率下拉的 onChange 真的绑到 setEncounterChance（锚到「遇到它的概率」标签 → select → onChange）',
        /遇到它的概率[\s\S]{0,500}?onChange=\{[\s\S]{0,400}?setEncounterChance\(c, enc\.id,/.test(locPanel),
        locPanel.match(/onChange=\{[\s\S]{0,400}?setEncounterChance\([^\n]*/)?.[0] ?? '（没找到绑定）');
    ok('写入点①：概率只给五档预设（CHANCE_PRESETS），不给自由小数输入框',
        /export const CHANCE_PRESETS/.test(combatFormSrc)
        && !/type="number"[^>]*chance/i.test(locPanel));
    ok('写入点①：新建遭遇默认概率写死 0.5（默认 0 是非法值，会当场造出过不了校验的数据）',
        /DEFAULT_CHANCE_LITERAL\s*=\s*0\.5/.test(combatFormSrc));
    ok('写入点①：危险徽标由 chance 派生（dangerBadgeOf 是函数，不是数据字段）',
        /export const dangerBadgeOf/.test(combatFormSrc)
        && !/dangerBadge\s*[:?]/.test(combatFormSrc));

    // ② 常驻入口：地点行动上的 startCombatId
    // D-06：光有字符串不算写入点 —— 一个只渲染不绑定的下拉同样是假开关。
    // 必须同时证明「onChange 真的调了 setActionStartCombatId」。
    ok('写入点②：LocationPanel 有行动级「进入战斗」下拉（常驻入口）',
        /进入战斗（可选）/.test(locPanel) && /startCombatId/.test(locPanel));
    // 不能只查 `setActionStartCombatId(` —— 那个字符串在 import 行里也有，
    // 把 onChange 绑定删掉照样绿（实测过）。必须锚到「进入战斗」标签 → select → onChange
    // 这条链上，才证明下拉真的绑了写入函数。
    ok('写入点②：下拉的 onChange 真的绑到 setActionStartCombatId（锚到「进入战斗」标签 → select → onChange）',
        /进入战斗（可选）[\s\S]{0,400}?onChange=\{[\s\S]{0,200}?setActionStartCombatId\(/.test(locPanel),
        locPanel.match(/onChange=\{[\s\S]{0,200}?setActionStartCombatId\([^\n]*/)?.[0] ?? '（没找到绑定）');
    ok('写入点②：留空 = 删键（setActionStartCombatId 里 delete startCombatId），不是写空串',
        /delete\s+out\.startCombatId/.test(combatFormSrc));

    // ③ 一次性入口：事件选项上的 startCombatId
    // 同样不查裸字符串 —— 锚到「进入战斗」标签 → select → onChange → startCombatId
    ok('写入点③：EventForm 选项上有「进入战斗」下拉，且 onChange 真绑到 startCombatId',
        /进入战斗[\s\S]{0,400}?onChange=\{e => onChange\(\{ startCombatId: e\.target\.value \|\| undefined \}\)\}/.test(evFormSrc),
        evFormSrc.match(/onChange=\{e => onChange\(\{ startCombatId[^\n]*/)?.[0] ?? '（没找到绑定）');
    // D-07：口径必须与常驻入口一致 —— 留空是「删键」，不是「写成 undefined」。
    // 落盘两者都被 JSON.stringify 吃掉，看不出差别，但「两套写法表达同一件事」
    // 正是本项目栽过三次的形状，不能让断言把它固化成规范。
    ok('写入点③：留空走删键（patchChoice 里 delete 掉未定义的字段），与常驻入口同口径',
        /delete\s+next\[k\]|delete\s+next\.startCombatId/.test(evFormSrc),
        evFormSrc.match(/delete\s+next[^\n]*/)?.[0] ?? '（没找到删键）');
    ok('写入点③：删键是通用的（对 p 的每个 undefined 键都删），不是只盯 startCombatId 一处',
        /for \(const k of Object\.keys\(p\)\)[\s\S]{0,160}?delete next\[k\]/.test(evFormSrc),
        evFormSrc.match(/for \(const k of Object\.keys\(p\)\)[\s\S]{0,160}?delete next\[k\]/)?.[0] ?? '（没找到）');

    // D-03：locationId 的编辑器写入点。只查 `locationId` 这串不算 ——
    // 它在 combatForm.ts 里到处都是。必须锚到「所在地点」标签 → select → onChange
    // → patchEncounterEntry({ locationId }) 这条链，才证明用户真能挪。
    ok('写入点④：「此处战斗」里有「所在地点」下拉，且 onChange 绑到 patchEncounterEntry 的 locationId',
        /所在地点[\s\S]{0,400}?onChange=\{[\s\S]{0,300}?patchEncounterEntry\([\s\S]{0,120}?locationId/.test(locPanel),
        locPanel.match(/onChange=\{[\s\S]{0,300}?patchEncounterEntry\([^\n]*/)?.[0] ?? '（没找到绑定）');
    // 同样不查裸标识符（import 行会骗过），锚到实际那一行调用
    ok('写入点④：LocationPanel 真的调用 orphanEncountersOf 取僵尸列表',
        /orphanEncountersOf\(combats, locations\)/.test(locPanel));
    ok('写入点④：僵尸遭遇是「标红 + 可改回」，不是只提示（有把 locationId 改回去的下拉）',
        /挂在不存在的地点上[\s\S]{0,2000}?onChange=\{[\s\S]{0,300}?patchEncounterEntry\([\s\S]{0,120}?locationId/.test(locPanel));
    ok('combatForm 导出 orphanEncountersOf（判定逻辑在纯模块里，不在 JSX 里）',
        /export const orphanEncountersOf/.test(combatFormSrc));

    // 数据通到编辑器：EditorApp 必须把第 6 个文件喂给两个面板，否则控件永远是空的
    ok('EditorApp 给 LocationPanel 传 combats 且 onCombatsChange 回写第 6 个文件',
        /combats=\{doc\.combats\}/.test(editorApp) && /onCombatsChange=\{combats => commit\(\{ \.\.\.doc, combats \}\)\}/.test(editorApp));
    // D-05：这行原来用的正则和上面那行一模一样，而 `combats={doc.combats}` 在
    // EditorApp 里出现 2 次（LocationPanel / EventForm）—— 删掉 EventForm 那一处，
    // 断言照样绿。所以必须带上下文锚定到 EventForm 这个 JSX 标签上。
    ok('EditorApp 给 EventForm 传 combats（锚定到 EventForm 标签，不是全文搜同一串）',
        /<EventForm[\s\S]{0,400}?combats=\{doc\.combats\}/.test(editorApp));
    ok('EditorApp 里 combats={doc.combats} 至少出现 2 处（两个面板各一）',
        (editorApp.match(/combats=\{doc\.combats\}/g) ?? []).length >= 2,
        '实际 = ' + (editorApp.match(/combats=\{doc\.combats\}/g) ?? []).length);

    // 三种入口在数据里都至少有一个真实例子（用户要照着改）
    const combats = JSON.parse(readFileSync(join(ROOT, 'content/data/combats.json'), 'utf8'));
    const locations = JSON.parse(readFileSync(join(ROOT, 'content/data/locations.json'), 'utf8'));
    const events = JSON.parse(readFileSync(join(ROOT, 'content/data/events.json'), 'utf8'));
    const hasPersistent = (locations ?? []).some(l => (l.actions ?? []).some(a => a.startCombatId));
    const hasRandom = (combats.encounters ?? []).some(e => e.entry?.chance !== undefined);
    const hasOnce = (events ?? []).some(ev => (ev.choices ?? []).some(c => c.startCombatId));
    ok('数据侧：常驻入口（地点行动挂 startCombatId）至少 1 例', hasPersistent);
    ok('数据侧：随机入口（encounter 挂 chance）至少 1 例', hasRandom);
    ok('数据侧：一次性入口（事件选项挂 startCombatId）至少 1 例', hasOnce);
}

// ===============================================================
console.log('\n=== 20. 覆盖层互斥闸（弹窗开着时不许执行行动）===');
// 行为断言组：判据抽在 engine/actionGate.ts（纯模块，node 装得进来），
// 所以这里是**真的跑一遍**「覆盖层开着 → 行动不许执行」，不是扫源码里的 if。
// 下面最后一小段是静态检查（钉住 App.tsx 两个入口确实都调了这个函数），
// 名字里写明「静态」—— 不许拿静态检查冒充行为断言。
// ===============================================================
{
    // --- 行为 ---
    const nothing = {};
    ok('什么都没开 → 覆盖层没开 → 行动可执行',
        isOverlayOpen(nothing) === false && canExecuteAction(nothing) === true);
    ok('三个字段全是 null → 覆盖层没开',
        isOverlayOpen({ activeEvent: null, combatSession: null, combatView: null }) === false);

    // 剧情弹窗（塞一个真的事件对象，模拟 EventModal 正在等用户点选项）
    const fakeEvent = { id: 'ALEX_POLLUTION_80', title: '失控边缘', choices: [] };
    ok('剧情弹窗开着 → isOverlayOpen 为 true',
        isOverlayOpen({ activeEvent: fakeEvent }) === true);
    ok('剧情弹窗开着 → 行动不可执行（canExecuteAction 为 false）',
        canExecuteAction({ activeEvent: fakeEvent }) === false);

    // 战斗覆盖层
    ok('战斗覆盖层开着 → 行动不可执行',
        canExecuteAction({ combatSession: { key: 1 } }) === false);
    // 战斗结算页
    ok('战斗结算页开着 → 行动不可执行',
        canExecuteAction({ combatView: { outcome: 'WIN' } }) === false);
    // 叠加：多个同时开着依然是「不可执行」（不留「两个都开着反而放行」的缝）
    ok('三个覆盖层同时开着 → 行动不可执行',
        canExecuteAction({ activeEvent: fakeEvent, combatSession: { key: 1 }, combatView: {} }) === false);

    // 反向：关掉之后必须放行（闸不能是单向的，关不掉就会永久锁死行动）
    ok('弹窗关掉（null）→ 立刻放行',
        canExecuteAction({ activeEvent: null, combatSession: null, combatView: null }) === true);
    ok('undefined 与 null 等价（useState 初值两种写法都能过）',
        canExecuteAction({ activeEvent: undefined, combatSession: undefined, combatView: undefined }) === true);

    // 假阴性：falsy 但不是 null/undefined 的值不能被当成「关」——
    // 覆盖层状态都是对象，但 0 和空串若被当成「开着」就会误锁，若被当成「关着」
    // 又与 null 不一致。这里钉住：覆盖层状态只看 null/undefined，不看真假值。
    ok('falsy 但不是 null/undefined 的值（0）不视为「关」—— 口径与 null 判定一致',
        isOverlayOpen({ activeEvent: 0 }) === true);
    ok('空字符串同样不视为「关」', isOverlayOpen({ combatView: '' }) === true);

    ok('canExecuteAction 与 isOverlayOpen 恒为反相（两条路不能给出相反答案）',
        [nothing, { activeEvent: fakeEvent }, { combatSession: {} }, { combatView: {} }]
            .every(u => canExecuteAction(u) === !isOverlayOpen(u)));

    // --- 静态（钉住接线，不是行为）---
    const app = readFileSync(join(ROOT, 'App.tsx'), 'utf8');
    ok('【静态】行动入口 handleActionWithState 在 applyLocationAction 之前先过闸',
        /const handleActionWithState = \(action: LocationAction\) => \{[\s\S]{0,600}?canExecuteAction\(\{[\s\S]{0,80}?\}\)[\s\S]{0,200}?applyLocationAction\(/.test(app));
    // D-04：移动也是会开出覆盖层的入口（随机战斗 / ENTER 事件），必须走同一道闸。
    // 只守行动不守移动 = 自己立的 engine/actionGate.ts 被一条路径绕开。
    ok('【静态】地点移动 handleLocationSelect 在 applyTravel 之前先过闸',
        /const handleLocationSelect = useCallback\([\s\S]{0,600}?canExecuteAction\(\{[\s\S]{0,80}?\}\)[\s\S]{0,200}?applyTravel\(/.test(app));
    // 闭包陷阱：deps 写 [] 的话三个覆盖层状态永远是初值 null，闸永远不开 ——
    // 代码看着有闸、运行时没有，是最难查的那种假绿灯。
    ok('【静态】handleLocationSelect 的 useCallback 依赖里带上了覆盖层状态',
        /\}, \[activeEvent, combatSession, combatView, activeEvaluation\]\);/.test(app));
    ok('【静态】阈值事件那个 useEffect 用的是同一个 isOverlayOpen（两处不各写一遍）',
        /isOverlayOpen\(\{\s*activeEvent,\s*combatSession,\s*combatView,\s*activeEvaluation\s*\}\)/.test(app)
        && !/hasLoggedIn \|\| activeEvent \|\| combatSession \|\| combatView/.test(app));
    ok('【静态】App 从 engine/actionGate 导入这两个函数（不是本地重写一份）',
        /import \{[^}]*canExecuteAction[^}]*\} from '\.\/engine\/actionGate'/.test(app));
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
        flags: {},
        // combatDaily 已删除（v1.0 N5）：夹具里也不留这个键，
        // 留着会让「删掉的字段」在测试里继续活着，掩盖真实缺失。
    };
}
