// ============================================================
// content/locations.ts — 地图与地点行动（薄壳，手写、保持稳定）
//
// 数据本体在 ./data/locations.json，由【可视化开发编辑器】维护。
// 请勿手改本文件。
//
// 数据字段速查（改 data/locations.json 时参考）：
//   travelStaminaCost  移动到这里的体力消耗
//   entrySanityCost    进入时额外扣除的理智
//   openHour/closeHour 开放时段（支持跨零点，如 20 点到次日 4 点）
//   actions[].condition     行动的前置条件（体力外的门槛）
//   actions[].disabledText  不满足条件时按钮上显示的提示
// ============================================================

import type { GameLocation, LocationId } from '../types';
import { loadLocations } from './validateContent';
import rawLocations from './data/locations.json';

/** 全部地点（来自 data/locations.json） */
export const LOCATIONS: GameLocation[] = loadLocations(rawLocations);

/** 按 ID 查找地点 */
export const getLocationById = (id: LocationId): GameLocation | undefined =>
    LOCATIONS.find(l => l.id === id);

/** 全部地点行动（供剧情 ACTION 触发器下拉使用） */
export const ALL_ACTIONS = LOCATIONS.flatMap(l =>
    l.actions.map(a => ({ id: a.id, label: a.label, locationName: l.name }))
);
