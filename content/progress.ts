// ============================================================
// content/progress.ts — 解锁规则（薄壳，手写、保持稳定）
//
// 数据本体在 ./data/unlocks.json，由【可视化开发编辑器】的「解锁管理」页
// 维护。请勿手改本文件。不出现在数据里的角色/地点 = 默认解锁。
//
// UnlockRule 类型定义留在本文件（手写）：它是游戏与编辑器
// 共用的契约，不属于数据。
// ============================================================

import type { CharacterId, LocationId, EventConditions } from '../types';
import { loadUnlocks } from './validateContent';
import rawUnlocks from './data/unlocks.json';

export interface UnlockRule {
    conditions: EventConditions; // 满足条件即解锁（AND 关系）
    hint: string;                // 锁定时在 UI 上显示的提示文案
}

const data = loadUnlocks(rawUnlocks);

/** 角色解锁规则：未解锁的角色在档案/通讯录中显示为"未知信号" */
export const CHARACTER_UNLOCKS = data.characters as Partial<Record<CharacterId, UnlockRule>>;

/** 地点解锁规则：未解锁的地点在地图上置灰，无法前往 */
export const LOCATION_UNLOCKS = data.locations as Partial<Record<LocationId, UnlockRule>>;
