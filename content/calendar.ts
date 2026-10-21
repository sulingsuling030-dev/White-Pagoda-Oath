// ============================================================
// content/calendar.ts — 历法与角色作息（薄壳，手写、保持稳定）
//
// 数据本体在 ./data/calendar.json，由【可视化开发编辑器】维护。
// 请勿手改本文件。
//
// 数据字段速查（改 data/calendar.json 时参考）：
//   seasons[]            4 个季节（顺序即第 1/2/3/4 季，长度不可改）
//   festivals[]          节日：month 1-12 / day 1-30 / durationDays 可跨月
//   schedules{角色id}   该角色的出现规则数组，越靠后优先级越高（同等具体时）
//   规则.locationId      满足 when 时他在这里
//   规则.absent          true = 他不在场（和 locationId 二选一）
//   规则.when            不填 = 常驻命中；可选 fromHour/toHour（from>to 即跨午夜）、
//                        weekdays 0-6、season、festivalId、eventsCompleted、flags、minDay
// ============================================================

import type { CalendarData, Season, Festival, AppearanceRule } from '../types';
import { loadCalendar } from './validateContent';
import rawCalendar from './data/calendar.json';

/** 全部历法数据（来自 data/calendar.json） */
export const CALENDAR: CalendarData = loadCalendar(rawCalendar);

/** 季节表（顺序 = 第 N 季，长度恒为 4） */
export const SEASONS: Season[] = CALENDAR.seasons;

/** 节日表 */
export const FESTIVALS: Festival[] = CALENDAR.festivals;

/** 角色作息表：角色 id → 规则数组 */
export const SCHEDULES: Record<string, AppearanceRule[]> = CALENDAR.schedules;

/** 取某个角色的作息规则；没配过返回空数组（调用方按「无规则」处理） */
export const scheduleOf = (characterId: string): AppearanceRule[] =>
    SCHEDULES[characterId] ?? [];
