// ============================================================
// content/tides.ts — 虫潮战（薄壳，手写、保持稳定）
//
// 数据本体在 ./data/tides.json，由【可视化开发编辑器】维护。
// 请勿手改本文件（数据本体改 data/tides.json）。
//
// 规则内核在 engine/tideCombat.ts / engine/tideEntry.ts，与本文件完全隔离：
// 引擎只 import type、数据全部由参数传入，不认识任何具体角色或波次。
//
// 字段速查（改 data/tides.json 时参考）：
//   version             固定 1
//   globals             14 个全局参数（BASE + 5 系数 + 三档阈值 + 编队/回合/防线/备战 + 增强公式）
//   bondTiers[]         好感分档，只 minCraving/label/strengthScale 三字段，绝无 obeyBonus
//   defyBehaviors       「指令_档 → 抗命行为」表（STRIKE_OBEY 等）
//   sootheRules         表13 战场疏导规则（窗口回合 1-3 / 每回合降幅 / 体力成本 / 服从加成）
//   pollutionRising     表14 侵蚀上升与失能阈值（撕咬/雾增幅 / 失能阈值 / 侵蚀上下限）
//   tides[]             每月虫潮（强度 / 门槛 / 波次脚本 / 五收益块 / 教程覆盖 + 参数块）
//   sentinelMeta        「角色 id → 站位/标签/开局可用」（按字符串索引，不绑 CharacterId）
//   labels              虫潮专属文案显示名
//
// ⚠️ 术语陷阱：shielding 在玩家侧是「屏障」，在角色侧是「心防」。
//    虫潮战角色心防休眠（快照不含该字段），玩家屏障照常生效。
// ============================================================

import type {
    TideData, TideEncounter, TideGlobalConfig, TideBondTier, TideDefyTable,
    TideSootheRules, TidePollutionRising, TideSentinelMeta,
} from '../types';
import { loadTides } from './validateContent';
import rawTides from './data/tides.json';

/** 全部虫潮数据（来自 data/tides.json，经结构校验 + 剔除致命条目） */
export const TIDES: TideData = loadTides(rawTides);

/** 全局参数 */
export const TIDE_GLOBALS: TideGlobalConfig = TIDES.globals;

/** 羁绊分档（按好感阈值） */
export const TIDE_BOND_TIERS: TideBondTier[] = TIDES.bondTiers;

/** 抗命行为表 */
export const TIDE_DEFY_BEHAVIORS: TideDefyTable = TIDES.defyBehaviors;

/** 战场疏导规则（表13，全局默认） */
export const TIDE_SOOTHE_RULES: TideSootheRules = TIDES.sootheRules;

/** 侵蚀上升与失能阈值（表14，全局默认） */
export const TIDE_POLLUTION_RISING: TidePollutionRising = TIDES.pollutionRising;

/** 哨兵编队元数据（按角色 id 字符串索引） */
export const TIDE_SENTINEL_META: Record<string, TideSentinelMeta> = TIDES.sentinelMeta;

/** 全部虫潮场次 */
export const TIDE_ENCOUNTERS: TideEncounter[] = TIDES.tides;

/** 按 id 取一场虫潮；找不到返回 null（调用方按「这场不存在」处理） */
export const tideById = (id: string): TideEncounter | null =>
    TIDE_ENCOUNTERS.find(t => t.id === id) ?? null;
