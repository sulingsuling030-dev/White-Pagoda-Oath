// ============================================================
// content/combats.ts — 精神域疏导战（薄壳，手写、保持稳定）
//
// 数据本体在 ./data/combats.json，由【可视化开发编辑器】维护。
// 请勿手改本文件。
//
// 数据字段速查（改 data/combats.json 时参考）：
//   version            固定 1
//   globals            17 个全局系数，全部必填、无缺省回退
//                      分组：回合与胜利线 / 疏导公式 / 安抚 / 屏障 / 承伤 / 每日限制
//   tiers[]            侵蚀度分档，长度必须 = 4（40/60/80/100），只决定每回合回涨
//   encounters[]       遭遇列表（可为空）
//     .id              全局唯一，小写 snake_case，一律不在 engine/ 里硬编码
//     .characterId     ∈ characters.json。战斗不持有任何角色数值副本，
//                      敌人强度 100% 读实时档案（没有 startPollution / brutalityBonus）
//     .entry           { locationId, minPollution, minSanity }
//                      minPollution 必须严格 > globals.successLine（否则进场即胜利）
//     .rewards         四个块（onWin / onLoseSanity / onLoseTimeout / onRetreat）
//                      字段完全一致、全部必填，不做「缺了就不改」的缺省兜底
//
// ⚠️ 术语陷阱：shielding 在玩家侧是「屏障」（减伤除数 shieldingDamageScale），
//    在角色侧是「心防」（抗性除数 shieldDiv）。改这两个数之前先确认是哪一侧。
// ============================================================

import type { CombatData, CombatEncounter, CombatTier, CombatGlobalConfig } from '../types';
import { loadCombats } from './validateContent';
import rawCombats from './data/combats.json';

/** 全部战斗数据（来自 data/combats.json） */
export const COMBATS: CombatData = loadCombats(rawCombats);

/** 全局系数（17 项） */
export const COMBAT_GLOBALS: CombatGlobalConfig = COMBATS.globals;

/** 侵蚀度分档（长度恒为 4，顺序即 冷静→躁动→狂化→暴走） */
export const COMBAT_TIERS: CombatTier[] = COMBATS.tiers;

/** 遭遇列表 */
export const COMBAT_ENCOUNTERS: CombatEncounter[] = COMBATS.encounters;

/** 按 id 取一场遭遇；找不到返回 null（调用方按「这场不存在」处理） */
export const encounterById = (id: string): CombatEncounter | null =>
    COMBAT_ENCOUNTERS.find(e => e.id === id) ?? null;
