// ============================================================
// engine/calendar.ts — 季节 / 节日的解析与匹配
//
// 【为什么不 import content/】
// 本文件只认识传进来的 CalendarData，不认识「项目里那份数据」。
// 这样 verify 脚本可以自己造 fixture 实跑（与 editor/locationForm.ts 只 import
// type 是同一个道理），也避免 engine 反向依赖 content 造成环。
// 调用方（将来是游戏侧）负责把 content/calendar.ts 的 CALENDAR 喂进来。
//
// 时间约定：day 从 1 起；月长固定 30 天、一年 12 个月（360 天一轮回）。
// ============================================================

import type { CalendarData, Festival, SeasonId, FestivalId } from '../types.ts';
import { absDayOf, DAYS_PER_YEAR, seasonOf } from './time.ts';

/** 节日起始的「年内绝对天序号」（0 起） */
export const festivalStartAbsDay = (f: Festival): number => absDayOf(f.month, f.day);

/** 节日持续天数（默认 1） */
export const festivalDuration = (f: Festival): number =>
    typeof f.durationDays === 'number' && f.durationDays >= 1 ? Math.floor(f.durationDays) : 1;

/**
 * 某一天是否落在节日区间内。
 * 逐个天比对而不是做区间减法 —— 这样跨月（1月30日连办3天 → 2月1、2日）
 * 和跨年（12月末连办 → 次年初）都是同一个逻辑，不用特判。
 */
export const isFestivalActive = (f: Festival, day: number): boolean => {
    const start = festivalStartAbsDay(f);
    const span = festivalDuration(f);
    const cur = ((day - 1) % DAYS_PER_YEAR + DAYS_PER_YEAR) % DAYS_PER_YEAR;
    for (let k = 0; k < span; k++) {
        if ((start + k) % DAYS_PER_YEAR === cur) return true;
    }
    return false;
};

/** 某天生效的全部节日 id */
export const activeFestivalIdsOf = (calendar: CalendarData, day: number): FestivalId[] =>
    (calendar.festivals ?? []).filter(f => isFestivalActive(f, day)).map(f => f.id);

/** 某天所属季节的 id；seasons 缺项时返回空串（调用方按「无季节」处理） */
export const seasonIdOf = (calendar: CalendarData, day: number): SeasonId =>
    (calendar.seasons ?? [])[seasonOf(day)]?.id ?? '';

/** 按 id 找季节（给 UI 显示中文名用） */
export const seasonById = (calendar: CalendarData, id: SeasonId) =>
    (calendar.seasons ?? []).find(s => s.id === id);

/** 按 id 找节日 */
export const festivalById = (calendar: CalendarData, id: FestivalId) =>
    (calendar.festivals ?? []).find(f => f.id === id);
