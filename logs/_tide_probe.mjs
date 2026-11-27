// 临时诊断：扫描教程场不同波耐久下 R1..R7 的波次/侵蚀/理智演化
import { readFileSync } from 'fs';
import { createTideCombat, stepTideWave, canBattle } from '../engine/tideCombat.ts';

const ROOT = new URL('../', import.meta.url);
const tides = JSON.parse(readFileSync(new URL('content/data/tides.json', ROOT), 'utf8'));
const chars = JSON.parse(readFileSync(new URL('content/data/characters.json', ROOT), 'utf8'));
const tide = tides.tides.find(t => t.id === 'tide_tutorial_night1');
const g = tides.globals;
const byId = id => chars.find(c => c.id === id);

function run(dur) {
  const waves = tide.waves.map(w => ({ ...w, durability: dur }));
  const ctx = { g, bondTiers: tides.bondTiers, defyBehaviors: tides.defyBehaviors,
    sootheRules: tides.sootheRules, pollutionRising: tides.pollutionRising, waves };
  const player = { empathy: 60, sanity: 100, stamina: 100, shielding: 60 };
  const roster = tide.tutorialSetup.forcedRoster.map(id => {
    const ov = tide.tutorialOverrides[id] ?? {};
    const c = byId(id);
    const vals = { craving: ov.statOverrides?.craving ?? c.craving, paranoia: ov.statOverrides?.paranoia ?? c.paranoia,
      brutality: ov.statOverrides?.brutality ?? c.brutality, pollution: ov.pollutionOverride ?? c.pollution };
    const s = { characterId: id, ...vals, obey: ov.obeyOverride ?? 0, disabled: false, obeyBonus: 0,
      ...(ov.obeyOverride !== undefined ? { tutorialForcedObey: ov.obeyOverride } : {}) };
    s.disabled = !canBattle(s, ctx.pollutionRising);
    return s;
  }).sort((a, b) => a.pollution - b.pollution);
  const setup = { tideId: tide.id, tutorial: true, guaranteedWin: tide.tutorialSetup.guaranteedWin,
    roster, player, startSanity: player.sanity, line: g.lineInit, firstWaveDurability: waves[0].durability };
  let cs = createTideCombat(setup);
  const teachingId = Object.entries(tide.tutorialOverrides).find(([, v]) => v.sootheTeachingTarget)?.[0];
  const lines = [];
  for (let i = 0; i < g.roundLimit && cs.outcome === null; i++) {
    const step = tide.tutorialSteps.find(s => s.round === cs.round);
    const command = step?.forceCommand ?? 'SOOTHE';
    const targetId = command === 'SOOTHE' ? teachingId : undefined;
    const before = cs;
    cs = stepTideWave(cs, ctx, { command, targetId });
    const pol = cs.sentinels.map(s => `${s.characterId}=${s.pollution}`).join(',');
    lines.push(`  R${before.round} ${command}: 波${before.waveIndex+1}→${cs.waveIndex+1} 耐久${cs.waveDurability} 理智${cs.player.sanity} 侵蚀[${pol}]`);
  }
  console.log(`耐久=${dur} → ${cs.outcome} @R${cs.round}`);
  console.log(lines.join('\n'));
}

for (const d of [8, 30, 40, 45, 48, 50, 55, 60]) run(d);
