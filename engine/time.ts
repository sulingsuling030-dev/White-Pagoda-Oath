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
