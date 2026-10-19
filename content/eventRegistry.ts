// ============================================================
// content/eventRegistry.ts — 剧情数据的运行时注册表
//
// 打包时游戏直接使用 content/events.ts 里的数据；但可视化开发编辑器
// 「试玩这条剧情」需要让玩家立刻看到**尚未保存、尚未重新打包**的修改，
// 因此这里提供一个可替换的间接层：
//   默认 → GAME_EVENTS（content/events.ts 的真实内容）
//   被替换 → 编辑器传来的草稿数据（仅本次试玩会话有效）
// 引擎只读这个注册表，不直接引用 GAME_EVENTS。
// ============================================================

import type { GameEvent } from '../types';
import { GAME_EVENTS } from './events';
import type { DataIssue } from './validateContent';
import { sanitizeEvents, validateEvents } from './validateContent';

let current: GameEvent[] = GAME_EVENTS;

/** 获取当前生效的剧情数据（引擎唯一入口） */
export const getAllEvents = (): GameEvent[] => current;

/** 替换运行时剧情数据（试玩用；任何外部数据都先经过统一校验与清洗） */
export interface SetAllEventsResult {
    ok: boolean;
    issues: DataIssue[];
    kept: number;
}

export const setAllEvents = (list: unknown): SetAllEventsResult => {
    const issues = validateEvents(list);
    const safe = sanitizeEvents(list) as unknown as GameEvent[];
    if (safe.length === 0) return { ok: false, issues, kept: 0 };
    current = safe;
    return { ok: true, issues, kept: safe.length };
};

/** 恢复为打包时的数据 */
export const resetAllEvents = (): void => { current = GAME_EVENTS; };

/** 按 ID 查找当前生效的剧情事件 */
export const findEventById = (id: string): GameEvent | undefined =>
    current.find(e => e.id === id);
