// ============================================================
// editor/labelsForm.ts — 「全局数值显示名」的表单更新逻辑（纯函数）
//
// 【为什么单独一个 .ts】与 combatForm / calendarForm 同一个道理：
// 「清空 = 删掉这个键（回退显示字段名），不是写成空串」是决策，
// 空串会顶掉回退逻辑、让玩家看到一个空白的数值名。住在 .tsx 里没法被
// node 直接 import 做断言（断言在 scripts/verify-labels.mjs）。
//
// 【key 为什么只能选不能填】显示名的 key 必须等于一个真实的数值字段名，
// 让用户自由填 key 必然长出「没读者的死内容」（改了游戏里不变）。
// 所以 key 是固定的两张清单，用户只能改每个 key 的显示名。
// ============================================================

import type { StatLabelsData } from '../types.ts';

/** 玩家属性的可命名清单（与 content/validateContent.ts 的白名单同口径，写死字面量） */
export const PLAYER_LABEL_KEYS: readonly { key: string; fallback: string }[] = [
    { key: 'stamina', fallback: '体力' },
    { key: 'sanity', fallback: '理智' },
    { key: 'empathy', fallback: '疏导力' },
    { key: 'shielding', fallback: '屏障' },
    { key: 'merit', fallback: '名望' },
    { key: 'cleanliness', fallback: '清洁度' },
    { key: 'day', fallback: '天数' },
];

/** 角色数值的可命名清单（注意 shielding 在角色侧是「心防」，与玩家「屏障」同名不同义） */
export const CHAR_LABEL_KEYS: readonly { key: string; fallback: string }[] = [
    { key: 'craving', fallback: '好感' },
    { key: 'paranoia', fallback: '固执' },
    { key: 'pollution', fallback: '侵蚀度' },
    { key: 'brutality', fallback: '戾气' },
    { key: 'shielding', fallback: '心防' },
];

/**
 * 改一个显示名。raw 是输入框的字符串：
 *   非空 → 写入（去掉首尾空白）；
 *   清空 → **删掉这个键**（运行时回退为显示字段名），不是写成空串 ——
 *   空串会顶掉回退逻辑，玩家会看到一个空白的数值名。
 */
export const setStatLabel = (
    labels: StatLabelsData, section: 'player' | 'characters', key: string, raw: string,
): StatLabelsData => {
    const text = (raw ?? '').trim();
    const next: Record<string, string> = { ...(labels[section] ?? {}) };
    if (text === '') delete next[key];
    else next[key] = text;
    return { ...labels, [section]: next };
};
