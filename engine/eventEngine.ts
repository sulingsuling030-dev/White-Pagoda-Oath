// ============================================================
// engine/eventEngine.ts — 剧情触发引擎
// 负责回答两个问题：
//   1. 这个行动是否关联剧情事件？（ACTION 触发）
//   2. 当前数值状态下有没有该弹出的剧情？（THRESHOLD 触发，
//      每次数值变化后由 App 调用检查 —— 核心循环的驱动器）
// ============================================================

import type { GameState, GameEvent } from '../types.ts';
// 走注册表而不是直接读 getAllEvents()：编辑器「试玩这条剧情」可在运行时替换整份剧情数据
import { getAllEvents, findEventById } from '../content/eventRegistry.ts';
import { evalEventConditions } from './conditions.ts';

export { findEventById as getEventById };

/** 判断事件是否已完成（once 事件完成后不再触发） */
export const isEventCompleted = (state: GameState, eventId: string): boolean =>
    (state.completedEventIds ?? []).includes(eventId);

/** 查找某个行动关联的待触发事件（行动成功执行后调用） */
export const getEventForAction = (state: GameState, actionId: string): GameEvent | null => {
    for (const ev of getAllEvents()) {
        if (ev.trigger.type !== 'ACTION' || ev.trigger.actionId !== actionId) continue;
        if ((ev.once ?? true) && isEventCompleted(state, ev.id)) continue;
        if (!evalEventConditions(state, ev.conditions)) continue;
        return ev;
    }
    return null;
};

/** 检查当前是否有满足条件的阈值事件（每次数值变化后调用） */
export const getPendingThresholdEvent = (state: GameState): GameEvent | null => {
    for (const ev of getAllEvents()) {
        if (ev.trigger.type !== 'THRESHOLD') continue;
        if ((ev.once ?? true) && isEventCompleted(state, ev.id)) continue;
        if (evalEventConditions(state, ev.conditions)) return ev;
    }
    return null;
};

/** 查找进入某地时应触发的事件 */
export const getEventForEntering = (state: GameState, locationId: string): GameEvent | null => {
    for (const ev of getAllEvents()) {
        if (ev.trigger.type !== 'ENTER' || ev.trigger.locationId !== locationId) continue;
        if ((ev.once ?? true) && isEventCompleted(state, ev.id)) continue;
        if (!evalEventConditions(state, ev.conditions)) continue;
        return ev;
    }
    return null;
};
