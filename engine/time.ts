// ============================================================
// engine/time.ts — 时间系统
// 游戏内时间用浮点小时表示（8.5 = 08:30），跨天自动进位。
// ============================================================

/** 把浮点小时格式化为 "HH:MM" */
export const formatTimeStr = (hour: number): string => {
    const h = Math.floor(hour) % 24;
    const m = Math.round((hour - Math.floor(hour)) * 60);
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
};

/** 绝对小时数（用于冷却等跨天比较）：第 N 天 H 点 -> (N-1)*24 + H */
export const getAbsoluteHour = (day: number, hour: number): number => (day - 1) * 24 + hour;

/** 推进时间，返回新的 { day, hour }（自动处理跨天） */
export const advanceTime = (day: number, hour: number, timeCost: number): { day: number; hour: number } => {
    let newHour = hour + timeCost;
    let newDay = day;
    while (newHour >= 24) {
        newHour -= 24;
        newDay += 1;
    }
    return { day: newDay, hour: newHour };
};

// ---------------------------------------------------------------
// 历法派生（纯算术，零数据依赖 —— 不 import content/）
//
// 约定：day 从 1 起（第 1 天 = 游戏开局）。月长固定 30 天、一年 12 个月，
// 季节 = 每 30 天一段、共 4 段。下面每个函数都对 day<=0 做了防负数处理：
// 取模运算在负数上会返回负值，直接拿去当数组下标就变成 undefined。
// ---------------------------------------------------------------

export const DAYS_PER_MONTH = 30;
export const MONTHS_PER_YEAR = 12;
export const DAYS_PER_YEAR = DAYS_PER_MONTH * MONTHS_PER_YEAR; // 360
export const SEASON_COUNT = 4;

/** 曜日：0=曜日一 … 6=曜日七。day 从 1 起，day=1 → 0 */
export const weekdayOf = (day: number): number => ((day - 1) % 7 + 7) % 7;

/** 季节序号 0-3（第 1-30 天 = 0，第 31-60 天 = 1 ……）；day 从 1 起 */
export const seasonOf = (day: number): number =>
    ((Math.floor((day - 1) / DAYS_PER_MONTH) % SEASON_COUNT) + SEASON_COUNT) % SEASON_COUNT;

/** 月份 1-12（月长固定 30 天） */
export const monthOf = (day: number): number =>
    ((Math.floor((day - 1) / DAYS_PER_MONTH) % MONTHS_PER_YEAR) + MONTHS_PER_YEAR) % MONTHS_PER_YEAR + 1;

/** 月内第几天 1-30 */
export const dayOfMonthOf = (day: number): number => ((day - 1) % DAYS_PER_MONTH + DAYS_PER_MONTH) % DAYS_PER_MONTH + 1;

/** (month, day) → 年内绝对天序号（0 起） */
export const absDayOf = (month: number, day: number): number =>
    (month - 1) * DAYS_PER_MONTH + (day - 1);

/**
 * 小时是否落在 [openHour, closeHour) 内。
 *
 * 语义**原样取自 components/MapScreen.tsx 的 isLocationOpen**，不是新发明的：
 *   closeHour > openHour  → 普通区间  [open, close)
 *   closeHour <= openHour → 跨午夜    [open, 24) ∪ [0, close)
 *   openHour === closeHour → 恒真（全天开放）
 * 本轮只做抽取，不换 MapScreen 里的调用点（避免顺手改动游戏行为）。
 */
export const isHourInRange = (hour: number, openHour: number, closeHour: number): boolean => {
    if (closeHour > openHour) return hour >= openHour && hour < closeHour;
    return hour >= openHour || hour < closeHour;
};
