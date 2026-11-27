// ============================================================
// engine/unlocks.ts — 解锁判定（纯函数）
// 读取 content/progress.ts 中的解锁规则，结合当前游戏状态
// 判断角色/地点是否已解锁。未配置规则的 = 默认解锁。
// ============================================================

import type { GameState, CharacterId, LocationId } from '../types.ts';
import { CHARACTER_UNLOCKS, LOCATION_UNLOCKS } from '../content/progress.ts';
import { evalEventConditions } from './conditions.ts';

/** 角色是否已解锁（无规则 = 默认解锁） */
export const isCharacterUnlocked = (state: GameState, charId: CharacterId): boolean => {
    const rule = CHARACTER_UNLOCKS[charId];
    if (!rule) return true;
    return evalEventConditions(state, rule.conditions);
};

/** 地点是否已解锁（无规则 = 默认解锁） */
export const isLocationUnlocked = (state: GameState, locationId: LocationId): boolean => {
    const rule = LOCATION_UNLOCKS[locationId];
    if (!rule) return true;
    return evalEventConditions(state, rule.conditions);
};

/** 当前所有未解锁的角色 ID 列表 */
export const getLockedCharacterIds = (state: GameState): CharacterId[] =>
    (Object.keys(CHARACTER_UNLOCKS) as CharacterId[]).filter(id => !isCharacterUnlocked(state, id));

/** 当前所有未解锁的地点（ID + 提示文案） */
export const getLockedLocations = (state: GameState): Partial<Record<LocationId, string>> => {
    const result: Partial<Record<LocationId, string>> = {};
    for (const id of Object.keys(LOCATION_UNLOCKS) as LocationId[]) {
        if (!isLocationUnlocked(state, id)) {
            result[id] = LOCATION_UNLOCKS[id]!.hint;
        }
    }
    return result;
};
