// ============================================================
// content/events.ts — 剧情事件（薄壳，手写、保持稳定）
//
// 数据本体在 ./data/events.json，由【可视化开发编辑器】维护
// （双击项目根目录的 可视化开发编辑器.html）。请勿手改本文件。
//
// 本文件只负责三件事：
//   1. 把 JSON 数据装进类型 GameEvent[]
//   2. 启动时跑结构校验（坏数据红字提示，致命条目剔除，游戏不崩）
//   3. 提供查询帮助函数
//
// 分类方式：角色线（characterId 自动推导）× 关系阶段（stage 字段）
// ============================================================

import type { GameEvent } from '../types';
import { loadEvents } from './validateContent';
import rawEvents from './data/events.json';

/** 全部剧情事件（来自 data/events.json） */
export const GAME_EVENTS: GameEvent[] = loadEvents(rawEvents);

/** 按 ID 查找事件 */
export const getEventById = (id: string): GameEvent | undefined =>
    GAME_EVENTS.find(e => e.id === id);
