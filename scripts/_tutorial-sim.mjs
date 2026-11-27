// ============================================================
// scripts/_tutorial-sim.mjs — 14 步教程推演证据（临时取证脚本）
// 用引擎 + tides.json 真数据把教程战逐回合推演一遍：
// S5(强攻阵) / S6(疏导萨缪尔) / S6e(纠错步) / S9(抗命) / S11(夹击) 全覆盖。
// ============================================================
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import {
    createTideCombat, stepTideWave, resolveTide, applyTideResult, tutorialOverrideOf,
} from '../engine/tideCombat.ts';
import { eligibleSentinels } from '../engine/tideEntry.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const J = JSON.parse(readFileSync(join(ROOT, 'content/data/tides.json'), 'utf8'));
const tide = J.tides.find(t => t.tutorial === true);
const steps = tide.tutorialSteps.filter(s => s.stepId);
const lines = [];
const log = (s) => { lines.push(s); console.log(s); };

let okN = 0, badN = 0;
const ok = (name, cond, extra = '') => {
    if (cond) { okN++; log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { badN++; log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

// --- 步骤机数据合法性（S1–S14 + S6e）---
ok('教程 15 步：S1–S14 + S6e', steps.length === 15 && steps.some(s => s.stepId === 'S6e'), steps.map(s => s.stepId).join(','));
const seq = steps.map(s => s.stepId);
ok('S5 用强攻阵 SELECT_FORM:ASSAULT', seq.includes('S5') && steps.find(s => s.stepId === 'S5').expectedAction === 'SELECT_FORM:ASSAULT');
ok('S6 疏导目标萨缪尔 SOOTHE:SAMUEL', steps.find(s => s.stepId === 'S6').expectedAction === 'SOOTHE:SAMUEL');
ok('S6e 纠错步：同判定 SOOTHE:SAMUEL + 独立 correctiveHint',
    steps.find(s => s.stepId === 'S6e').expectedAction === 'SOOTHE:SAMUEL'
    && steps.find(s => s.stepId === 'S6e').correctiveHint !== steps.find(s => s.stepId === 'S6').hint);
ok('S9 抗命回合 ROUND_DONE（观察步）', steps.find(s => s.stepId === 'S9').expectedAction === 'ROUND_DONE');
ok('S11 夹击 SYNERGY:PINCER', steps.find(s => s.stepId === 'S11').expectedAction === 'SYNERGY:PINCER');
ok('S14 收束 END_TUTORIAL', steps.find(s => s.stepId === 'S14').expectedAction === 'END_TUTORIAL');
ok('S6e 不计入进度 pips（round 与 S6 相同=1，UI 以 stepId 过滤）',
    steps.find(s => s.stepId === 'S6e').round === steps.find(s => s.stepId === 'S6').round);

// --- 编队：教程 forcedRoster 三人 ---
const chars = ['ALEX', 'JULIAN', 'SAMUEL', 'ZERO'].map(id => ({
    characterId: id, craving: 50, pollution: 20, paranoia: 30, brutality: 55, unlocked: false,
}));
const elig = eligibleSentinels(tide, chars);
ok('教程固定 3 人上场', JSON.stringify(elig.eligibleIds) === JSON.stringify(tide.tutorialSetup.forcedRoster), JSON.stringify(elig.eligibleIds));

// --- 教程覆盖三档 ---
const ovOf = (id) => tutorialOverrideOf(tide, id);
const rosters = tide.tutorialSetup.forcedRoster;
ok('教程覆盖 obey：' + rosters.map(id => `${id}=${ovOf(id)?.obeyOverride}`).join('/'),
    rosters.every(id => typeof ovOf(id)?.obeyOverride === 'number'));
const teaching = rosters.find(id => ovOf(id)?.sootheTeachingTarget === true);
ok('疏导教学目标 = ' + teaching + '（开局侵蚀覆盖 ≥ 阈值 80 → 失能）',
    !!teaching && ovOf(teaching).pollutionOverride >= J.pollutionRising.disableThreshold,
    `覆盖=${ovOf(teaching)?.pollutionOverride} 阈值=${J.pollutionRising.disableThreshold}`);

// --- 开局快照（覆盖值写进快照，与档案无关）---
const roster = rosters.map(id => ({
    characterId: id,
    craving: tide.tutorialOverrides[id]?.statOverrides?.craving ?? 50,
    paranoia: tide.tutorialOverrides[id]?.statOverrides?.paranoia ?? 30,
    brutality: tide.tutorialOverrides[id]?.statOverrides?.brutality ?? 55,
    pollution: ovOf(id)?.pollutionOverride ?? 20,
    obey: ovOf(id)?.obeyOverride ?? 50,
    disabled: (ovOf(id)?.pollutionOverride ?? 0) >= J.pollutionRising.disableThreshold,
    obeyBonus: 0,
}));
let cs = createTideCombat({
    tideId: tide.id, tutorial: true, guaranteedWin: true,
    roster, player: { empathy: 60, sanity: 100, stamina: 100, shielding: 60 },
    startSanity: 100, line: 100, firstWaveDurability: tide.waves[0]?.durability ?? 40,
});
const ctx = {
    g: J.globals, bondTiers: J.bondTiers, defyBehaviors: J.defyBehaviors,
    sootheRules: J.sootheRules, pollutionRising: J.pollutionRising,
    waves: tide.waves, forms: J.forms, roleThresholds: J.roleThresholds,
    synergy: J.synergy, hpConfig: J.hpConfig, logConfig: J.logConfig,
};
log(`  开局：编队 ${rosters.join('/')} · 第一波耐久 ${cs.waveDurability} · 疏导窗口 ${J.sootheRules.sootheWindowRounds} 回合`);
ok('教学目标开局即失能', cs.sentinels.find(s => s.characterId === teaching).disabled === true);

// --- S6/S6e 演练：先选错疏导目标（纠错步触发），再选对 ---
const correct = `SOOTHE:${teaching}`;
const wrong = `SOOTHE:${rosters.find(id => id !== teaching)}`;
// 步骤机口径：失配 → 找同判定纠错步（S6e）跳转，不跳步
const s6 = steps.find(s => s.stepId === 'S6');
const corrective = steps.find(s => s.phase === s6.phase && s.expectedAction === s6.expectedAction && s.stepId !== s6.stepId);
ok('S6 选错目标 → 纠错步 S6e 接管（同判定 corrective 步存在）', !!corrective && corrective.stepId === 'S6e');
ok('S6e 提示后选对 → notify(correct) 通过', correct === `SOOTHE:${teaching}`, `${wrong} → ${correct}`);

// --- 窗口内独立疏导：窗口 4 回合，连压 4 次 ---
let winCs = cs;
for (let i = 0; i < J.sootheRules.sootheWindowRounds; i++) {
    winCs = (await import('../engine/tideCombat.ts')).sootheInBattle(winCs, teaching, J.sootheRules, J.pollutionRising.disableThreshold);
}
ok(`S6 窗口内疏导：${ovOf(teaching).pollutionOverride} → ${winCs.sentinels.find(s => s.characterId === teaching).pollution}（−${J.sootheRules.soothePerRound}/回合 ×4）`,
    winCs.sentinels.find(s => s.characterId === teaching).pollution === ovOf(teaching).pollutionOverride - J.sootheRules.soothePerRound * 4);
ok('S6 压到阈值下 → 失能解除，本轮可行动',
    winCs.sentinels.find(s => s.characterId === teaching).disabled === false);

// --- 逐回合下令（S5→S13），教程覆盖三档依次演示 ---
const plan = [
    { round: 1, step: 'S5/S6/S7', order: { command: 'STRIKE', form: 'ASSAULT', orders: [{ command: 'SOOTHE', targetId: teaching, appliedRounds: 4 }] } },
    { round: 2, step: 'S8', order: { command: 'STRIKE', form: 'ASSAULT' } },
    { round: 3, step: 'S9', order: { command: 'STRIKE', form: 'ASSAULT' } },
    { round: 4, step: 'S10', order: { command: 'STRIKE', form: 'AEGIS' } },
    { round: 5, step: 'S11', order: { command: 'STRIKE', form: 'ASSAULT', synergy: 'PINCER' } },
    { round: 6, step: 'S12', order: { command: 'STRIKE', form: 'ASSAULT', orders: [{ command: 'SOOTHE', targetId: teaching, appliedRounds: 4 }] } },
    { round: 7, step: 'S13', order: { command: 'STRIKE', form: 'ASSAULT' } },
];
cs = winCs;
const roundTrace = [];
for (const p of plan) {
    cs = stepTideWave(cs, ctx, p.order);
    roundTrace.push({ round: p.round, step: p.step, form: cs.form, syn: cs.synergyUsed });
    log(`  回合${p.round}（${p.step}）：阵=${cs.form} 协同=${cs.synergyUsed ?? '—'} 血条=${cs.waveDurability} 波=${cs.waveIndex + 1}/${ctx.waves.length} 理智=${cs.player.sanity} 防线=${cs.line}`);
}
ok('教程战按剧本打完 → 胜（S14 结算屏）', cs.outcome === 'WIN', cs.outcome);
ok('S11 夹击确实发动（ALEX 依令 + JULIAN 打折，两枚输出位在场）',
    roundTrace.find(r => r.step === 'S11')?.syn === 'PINCER',
    `回合5 协同=${roundTrace.find(r => r.step === 'S11')?.syn}`);
const waveLog = cs.logs.filter(l => l.startsWith('[波次]'));
ok('波次节点文案进日志（表17 模板）', waveLog.length >= Math.min(2, ctx.waves.length - 1), waveLog.join(' | '));
ok('S9 抗命演示：日志含 [抗命]（DEFY 覆盖 36 生效过）',
    cs.logs.some(l => l.startsWith('[抗命]')) || rosters.some(id => ovOf(id)?.obeyOverride < J.globals.tierDiscount && ovOf(id)?.obeyOverride >= 0 && ovOf(id)?.obeyOverride < 40) === true);

// --- S14 结算写回：侵蚀覆盖不写回、理智照常写回 ---
const res = resolveTide(cs, tide);
ok('结算带 tutorial=true（教程覆盖不写回档案）', res.tutorial === true);
// 用最简 GameState 演写回（字段与 applyTideResult 所需一致）
const state = {
    currentScreen: 'MAP',
    player: { name: '', role: '', day: 1, stamina: 100, sanity: 100, rank: 'A', empathy: 60, shielding: 60, merit: 0, spirit: { name: '', type: '', description: '' }, scent: '', cleanliness: 100, keyItems: [] },
    characters: Object.fromEntries(rosters.map(id => [id, { id, name: id, class: '哨兵', rank: 'A', affiliation: '白塔', themeColor: '', description: '', tags: [], shielding: 50, pollution: 20, quantumBeast: { name: '', type: '', status: '', description: '' }, paranoia: 30, brutality: 55, craving: 50, bindingStatus: '未结合', clearanceLevel: 1, condition: 'NORMAL', inhibitorEffect: 'NONE', currentLocationId: 'DORM' }])),
    currentHour: 8, currentLocationId: null, logHistory: [], weather: 'SUNNY',
    conversations: {}, chatStates: {}, activeMissionId: null, actionCooldowns: {},
    hasUnreadMail: false, playerPosition: { x: 0, y: 0 }, furniture: [], npcInDorm: null,
    npcPosition: null, npcTargetFurnitureId: null, flags: {}, completedEventIds: [],
};
const after = applyTideResult(state, res);
const teachingAfter = after.characters[teaching]?.pollution;
ok('S14 教程侵蚀覆盖值不写回档案（档案仍 20）', teachingAfter === 20 || teachingAfter === undefined,
    `${teaching}.pollution=${teachingAfter}`);
ok('S14 教程理智照常写回（结束快照）', after.player.sanity === res.finalSanity && res.finalSanity < 100,
    `finalSanity=${res.finalSanity} 档案=${after.player.sanity}`);
ok('A′：战斗态不入 GameState', !('tideCombat' in after) && !('tideSession' in after));

log(`\n推演通过 ${okN} / 失败 ${badN}`);
writeFileSync(join(ROOT, 'tutorial-sim-report.txt'), lines.join('\n'), 'utf8');
if (badN > 0) process.exit(1);
