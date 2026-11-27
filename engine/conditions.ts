// ============================================================
// engine/conditions.ts — 统一条件求值
// 所有"数值够不够 / flag 有没有"的判断都走这里，
// 供行动条件 (ActionCondition)、事件条件 (EventConditions)、
// 阈值触发器 (THRESHOLD) 共用。
// ============================================================

import type { GameState, CharacterId, StatCondition, EventConditions, ActionCondition, ComparisonOp } from '../types.ts';

/** 读取玩家或某个角色的数值字段（不存在返回 0；{initial, current} 结构自动取 current） */
export const getStatValue = (state: GameState, target: 'PLAYER' | CharacterId, stat: string): number => {
    const unwrap = (v: unknown): number => {
        if (typeof v === 'number') return v;
        if (v && typeof v === 'object' && 'current' in (v as object)) {
            const c = (v as { current: unknown }).current;
            return typeof c === 'number' ? c : 0;
        }
        return 0;
    };
    if (target === 'PLAYER') {
        return unwrap((state.player as unknown as Record<string, unknown>)[stat]);
    }
    const char = state.characters[target];
    if (!char) return 0;
    return unwrap((char as unknown as Record<string, unknown>)[stat]);
};

/** 通用比较运算 */
export const compare = (value: number | boolean, op: ComparisonOp, target: number | boolean): boolean => {
    switch (op) {
        case 'lt':  return value < target;
        case 'lte': return value <= target;
        case 'gt':  return value > target;
        case 'gte': return value >= target;
        case 'eq':  return value === target;
        default:    return false;
    }
};

/** 求值单个数值条件 */
export const evalStatCondition = (state: GameState, cond: StatCondition): boolean => {
    return compare(getStatValue(state, cond.target, cond.stat), cond.comparison, cond.value);
};

/** 求值事件前置条件（全部满足才通过） */
export const evalEventConditions = (state: GameState, conditions?: EventConditions): boolean => {
    if (!conditions) return true;

    if (conditions.minDay !== undefined && state.player.day < conditions.minDay) return false;
    if (conditions.locationId !== undefined && state.currentLocationId !== conditions.locationId) return false;

    if (conditions.eventsCompleted) {
        const done = state.completedEventIds ?? [];
        for (const id of conditions.eventsCompleted) {
            if (!done.includes(id)) return false;
        }
    }

    if (conditions.flags) {
        for (const [flag, required] of Object.entries(conditions.flags)) {
            if ((state.flags?.[flag] ?? false) !== required) return false;
        }
    }

    if (conditions.stats) {
        for (const cond of conditions.stats) {
            if (!evalStatCondition(state, cond)) return false;
        }
    }

    return true;
};

/** 求值地点行动的解锁条件（ActionCondition，stat 或 flag 二选一） */
export const evalActionCondition = (state: GameState, condition?: ActionCondition): boolean => {
    if (!condition) return true;

    if (condition.flag) {
        const flagValue = state.flags?.[condition.flag] ?? false;
        return compare(flagValue, condition.comparison, condition.value);
    }

    if (condition.stat) {
        const v = (state.player as unknown as Record<string, unknown>)[condition.stat as string];
        const numValue = typeof v === 'number' ? v : 0;
        return compare(numValue, condition.comparison, condition.value);
    }

    return true;
};
