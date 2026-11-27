// ============================================================
// content/labels.ts — 数值显示名（薄壳，手写、保持稳定）
//
// 【为什么要有这层】
// 内部字段名（如 craving / brutality）是给代码看的，
// 但玩家在游戏里看到的是"显示名"（如 好感 / 戾气）。
// 想换个说法（比如把"渴求度"改成"思念度"）只改数据即可，
// 游戏和编辑器会同时生效，不会碰到任何逻辑代码。
//
// 数据本体在 ./data/labels.json（第 7 个数据文件），
// 由【可视化开发编辑器】「角色档案 → 全局数值显示名」维护。
// 请勿手改本文件。没配的字段回退为显示字段名本身。
// ============================================================

import type { StatLabelsData } from '../types';
import { loadLabels } from './validateContent';
import rawLabels from './data/labels.json';

const data: StatLabelsData = loadLabels(rawLabels);

/** 数据本体（编辑器文档的内置快照、存档兜底都用它） */
export const LABELS: StatLabelsData = data;

/** 玩家属性显示名（key 必须与 PlayerStats 字段名一致） */
export const PLAYER_STAT_LABELS: Record<string, string> = data.player;

/** 角色数值显示名（key 必须与 Character 字段名一致） */
export const CHAR_STAT_LABELS: Record<string, string> = data.characters;

/** 取玩家属性显示名（未配置则回退字段名） */
export const playerStatLabel = (key: string): string => PLAYER_STAT_LABELS[key] ?? key;

/** 取角色数值显示名（未配置则回退字段名） */
export const charStatLabel = (key: string): string => CHAR_STAT_LABELS[key] ?? key;

/** 按目标取显示名；target === 'PLAYER' 时走玩家表 */
export const statLabelOf = (target: string, key: string): string =>
    target === 'PLAYER' ? playerStatLabel(key) : charStatLabel(key);
