import { readFileSync } from 'fs';
import {
  createTideCombat, stepTideWave, obeyTierOf, canBattle,
} from '../engine/tideCombat.ts';

const ROOT = new URL('../', import.meta.url);
const tides = JSON.parse(readFileSync(new URL('content/data/tides.json', ROOT), 'utf8'));
const chars = JSON.parse(readFileSync(new URL('content/data/characters.json', ROOT), 'utf8'));
const tide = tides.tides.find(t => t.id === 'tide_tutorial_night1');
const g = tides.globals;
const ctx = {
  g,
  bondTiers: tides.bondTiers,
  defyBehaviors: tides.defyBehaviors,
  sootheRules: tides.sootheRules,
  pollutionRising: tides.pollutionRising,
  waves: tide.waves,
};
const byId = id => chars.find(c => c.id === id);
const player = { empathy: 60, sanity: 100, stamina: 100, shielding: 60 };
const roster = tide.tutorialSetup.forcedRoster.map(id => {
  const ov = tide.tutorialOverrides[id] ?? {};
  const c = byId(id);
  const vals = {
    craving: ov.statOverrides?.craving ?? c.craving,
    paranoia: ov.statOverrides?.paranoia ?? c.paranoia,
    brutality: ov.statOverrides?.brutality ?? c.brutality,
    pollution: ov.pollutionOverride ?? c.pollution,
  };
  const s = {
    characterId: id, ...vals,
    obey: ov.obeyOverride ?? 0, disabled: false, obeyBonus: 0,
    ...(ov.obeyOverride !== undefined ? { tutorialForcedObey: ov.obeyOverride } : {}),
  };
  s.disabled = !canBattle(s, ctx.pollutionRising);
  return s;
}).sort((a, b) => a.pollution - b.pollution);
const setup = {
  tideId: tide.id, tutorial: true,
  guaranteedWin: tide.tutorialSetup.guaranteedWin,
  roster, player, startSanity: player.sanity, line: g.lineInit,
  firstWaveDurability: tide.waves[0].durability,
};
let cs = createTideCombat(setup);
const teachingId = Object.entries(tide.tutorialOverrides).find(([, v]) => v.sootheTeachingTarget)?.[0];
console.log('开场：', roster.map(s => `${s.characterId} obey=${s.obey}/${obeyTierOf(s.obey,g)} 侵蚀=${s.pollution} 失能=${s.disabled}`).join(' | '));
for (let i = 0; i < g.roundLimit && cs.outcome === null; i++) {
  const step = tide.tutorialSteps.find(s => s.round === cs.round);
  const command = process.argv[2] === 'no-soothe' && cs.round === 1
    ? 'STRIKE'
    : (step?.forceCommand ?? 'SOOTHE');
  const targetId = command === 'SOOTHE' ? teachingId : undefined;
  const before = cs;
  cs = stepTideWave(cs, ctx, { command, targetId });
  const tiers = cs.sentinels.filter(s => !s.disabled).map(s => `${s.characterId}:${obeyTierOf(s.obey,g)}`).join(',');
  const polStr = s => s.map(x => `${x.characterId}=${x.pollution}`).join(',');
  console.log(`R${before.round} ${command}${targetId ? '→'+targetId : ''} | 波${before.waveIndex+1}→${cs.waveIndex+1} 耐久${cs.waveDurability} | 理智${cs.player.sanity} 防线${cs.line} | 侵蚀[${polStr(before.sentinels)}] → [${polStr(cs.sentinels)}] | ${tiers} | 失能=${cs.sentinels.filter(s=>s.disabled).map(s=>s.characterId).join(',')||'无'} | ${cs.logs.slice(before.logs.length).join(' ')}`);
}
console.log('结局：', cs.outcome, cs.loseReason ?? '', '回合', cs.round);
