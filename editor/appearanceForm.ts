// ============================================================
// editor/appearanceForm.ts — 角色作息（行动逻辑）表单的更新逻辑
//
// 【为什么单独一个 .ts，而且只 import type】
// 判定与更新是本项目最容易改坏、改坏了又最无声的部分：一条规则里
// 「编辑器还没建模」的字段（将来新加的 when 维度、用户手写的备注）一旦被
// 逐字段重建，保存时就静默消失。住在 .tsx 里就只能靠人眼审稿或一次性脚本，
// 提成纯模块后 scripts/verify-appearance.mjs 可以直接 import 实跑 —— 与
// editor/locationForm.ts 是同一条纪律。
//
// 【铁律】所有更新一律 `{ ...原对象, 要改的字段 }`，绝不逐字段重建。
//
// 【作息为什么在 calendar 里而不是 Character 上】
// characters 整份进存档、读档时存档压过内容；挂上去的话用户在编辑器改的作息
// 会被老档静默覆盖。所以 schedules 按角色 id 索引，落在 calendar.json。
// ============================================================

import type {
    AppearanceRule, AppearanceWhen, CalendarData, LocationId, Weekday,
} from '../types.ts';
import {
    buildAppearanceContext as mkCtx, resolveCharacterLocation,
    weekdayNameOf, whenSpecificity,
} from '../engine/appearance.ts';

export type AppearanceScheduleMap = Record<string, AppearanceRule[]>;

// ---------------------------------------------------------------
// 更新：一律 spread
// ---------------------------------------------------------------

const rulesOf = (schedules: AppearanceScheduleMap, characterId: string): AppearanceRule[] =>
    Array.isArray(schedules[characterId]) ? schedules[characterId] : [];

const withRules = (
    schedules: AppearanceScheduleMap, characterId: string, rules: AppearanceRule[],
): AppearanceScheduleMap => ({ ...schedules, [characterId]: rules });

/** 改一条规则的若干字段 */
export const patchRuleFields = (
    schedules: AppearanceScheduleMap, characterId: string, index: number, p: Partial<AppearanceRule>,
): AppearanceScheduleMap => withRules(schedules, characterId,
    rulesOf(schedules, characterId).map((r, i) => i === index ? { ...r, ...p } : r));

/** 追加一条规则（默认「常驻在某个地点」，由调用方决定初值） */
export const appendRule = (
    schedules: AppearanceScheduleMap, characterId: string, rule: AppearanceRule,
): AppearanceScheduleMap => withRules(schedules, characterId, [...rulesOf(schedules, characterId), rule]);

/** 删一条 */
export const removeRuleAt = (
    schedules: AppearanceScheduleMap, characterId: string, index: number,
): AppearanceScheduleMap => withRules(schedules, characterId,
    rulesOf(schedules, characterId).filter((_, i) => i !== index));

/** 复制一条（紧贴在原件后面，新的排后面 = 同等具体时它赢，符合直觉） */
export const duplicateRuleAt = (
    schedules: AppearanceScheduleMap, characterId: string, index: number,
): AppearanceScheduleMap => {
    const rules = rulesOf(schedules, characterId);
    const src = rules[index];
    if (!src) return schedules;
    const copy: AppearanceRule = JSON.parse(JSON.stringify(src));
    return withRules(schedules, characterId, [...rules.slice(0, index + 1), copy, ...rules.slice(index + 1)]);
};

/**
 * 上下移动。↑↓ 不是装饰：特异度相同时**靠后的赢**，
 * 所以「挪到更下面」就是内容作者唯一需要的裁决手段。
 */
export const moveRule = (
    schedules: AppearanceScheduleMap, characterId: string, index: number, delta: number,
): AppearanceScheduleMap => {
    const rules = rulesOf(schedules, characterId);
    const target = index + delta;
    if (index < 0 || index >= rules.length || target < 0 || target >= rules.length) return schedules;
    const next = [...rules];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    return withRules(schedules, characterId, next);
};

/** 改 when 的若干维度 */
export const patchWhenFields = (
    schedules: AppearanceScheduleMap, characterId: string, index: number, p: Partial<AppearanceWhen>,
): AppearanceScheduleMap => {
    const rules = rulesOf(schedules, characterId);
    const rule = rules[index];
    if (!rule) return schedules;
    return patchRuleFields(schedules, characterId, index, { when: { ...(rule.when ?? {}), ...p } });
};

/** 删掉 when 的某一个维度（「添加条件」那一行的 ×） */
export const clearWhenKey = (
    schedules: AppearanceScheduleMap, characterId: string, index: number, key: keyof AppearanceWhen,
): AppearanceScheduleMap => {
    const rules = rulesOf(schedules, characterId);
    const rule = rules[index];
    if (!rule || !rule.when) return schedules;
    const next: AppearanceWhen = { ...rule.when };
    delete next[key];
    // 一个维度都不剩时把 when 整个去掉 —— 空对象留着会让 JSON 里出现 "when": {}
    return patchRuleFields(schedules, characterId, index,
        Object.keys(next).length === 0 ? { when: undefined } : { when: next });
};

/** 整个去掉 when（= 常驻命中，特异度 0） */
export const clearWhen = (
    schedules: AppearanceScheduleMap, characterId: string, index: number,
): AppearanceScheduleMap => patchRuleFields(schedules, characterId, index, { when: undefined });

/** 切换「他在○○ / 他不在场」 */
export const setRuleAbsent = (
    schedules: AppearanceScheduleMap, characterId: string, index: number, absent: boolean,
): AppearanceScheduleMap => patchRuleFields(schedules, characterId, index, { absent });

/** 切回「他在某个地点」（顺手把 absent 去掉，两者互斥） */
export const setRuleLocation = (
    schedules: AppearanceScheduleMap, characterId: string, index: number, locationId: LocationId,
): AppearanceScheduleMap => patchRuleFields(schedules, characterId, index, { absent: false, locationId });

// ---------------------------------------------------------------
// 中文标签（照 CharacterPanel 的 {key,label} 形状）
// ---------------------------------------------------------------

export interface AppearanceLookups {
    locationName: (id: string) => string;
    seasonName: (id: string) => string;
    festivalName: (id: string) => string;
    eventTitle: (id: string) => string;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** 曜日分组的中文名：工作日(0-4) / 休沐日(5-6) */
const weekdayText = (days: number[]): string => {
    const sorted = [...days].sort((a, b) => a - b);
    const isWorkweek = sorted.length === 5 && sorted.every((d, i) => d === i);
    const isWeekend = sorted.length === 2 && sorted[0] === 5 && sorted[1] === 6;
    if (isWorkweek) return '工作日';
    if (isWeekend) return '休沐日';
    return sorted.map(weekdayNameOf).join('、');
};

/**
 * 一条规则里「已启用的条件」各一行的中文描述。
 * **只返回已启用的** —— 空条件不占位，这是防看晕的核心手段。
 */
export const whenChipsOf = (
    when: AppearanceWhen | undefined, lookups: AppearanceLookups,
): { key: keyof AppearanceWhen; label: string }[] => {
    if (!when) return [];
    const chips: { key: keyof AppearanceWhen; label: string }[] = [];
    if (when.fromHour !== undefined || when.toHour !== undefined) {
        const from = when.fromHour ?? 0;
        const to = when.toHour ?? 24;
        chips.push({
            key: 'fromHour',
            label: `时间段 ${pad2(from)}:00–${to === 24 ? '24' : pad2(to)}:00${from > to ? '（跨夜）' : ''}`,
        });
    }
    if (when.weekdays !== undefined) {
        chips.push({ key: 'weekdays', label: `仅在 ${weekdayText(when.weekdays)}` });
    }
    if (when.season !== undefined) {
        chips.push({ key: 'season', label: `季节 ${lookups.seasonName(when.season)}` });
    }
    if (when.festivalId !== undefined) {
        chips.push({ key: 'festivalId', label: `节日 ${lookups.festivalName(when.festivalId)}` });
    }
    if (when.eventsCompleted !== undefined) {
        const names = when.eventsCompleted.map(lookups.eventTitle);
        chips.push({ key: 'eventsCompleted', label: `剧情 已完成【${names.join('】【')}】` });
    }
    if (when.flags !== undefined) {
        const pairs = Object.entries(when.flags).map(([k, v]) => `${k}=${v ? '开' : '关'}`);
        chips.push({ key: 'flags', label: `标记 ${pairs.join('、')}` });
    }
    if (when.minDay !== undefined) {
        chips.push({ key: 'minDay', label: `第 ${when.minDay} 天起` });
    }
    return chips;
};

/** 可添加但当前没启用的维度（「＋ 添加条件」下拉的候选） */
export const addableWhenKeys = (when: AppearanceWhen | undefined): (keyof AppearanceWhen)[] => {
    const enabled = new Set(whenChipsOf(when, {
        locationName: x => x, seasonName: x => x, festivalName: x => x, eventTitle: x => x,
    }).map(c => c.key));
    const all: (keyof AppearanceWhen)[] = [
        'fromHour', 'weekdays', 'season', 'festivalId', 'eventsCompleted', 'flags', 'minDay',
    ];
    return all.filter(k => !enabled.has(k));
};

/** 一条规则的一句话摘要（列表用） */
export const ruleSummaryOf = (
    rule: AppearanceRule, lookups: AppearanceLookups,
): string => {
    const chips = whenChipsOf(rule.when, lookups);
    const head = rule.absent === true
        ? '他不在场'
        : (rule.locationId ? `他在【${lookups.locationName(rule.locationId)}】` : '（没写地点）');
    const cond = chips.length === 0 ? '任何时候' : chips.map(c => c.label).join(' · ');
    return `${cond} → ${head}`;
};

// ---------------------------------------------------------------
// 实时预览（复用 editor/sandbox.ts 的 ConditionDetail {ok,text}「人话版」约定）
// ---------------------------------------------------------------

export interface AppearanceClock {
    day: number;
    hour: number;
    flags?: Record<string, boolean>;
    completedEventIds?: string[];
}

export interface AppearancePreview {
    /** 时间头信息 */
    header: string;
    /** 结论：ok=true 表示这条规则命中了（不是「条件成立与否」，命中 fallback 也算 ok=false） */
    ok: boolean;
    text: string;
    /** 命中的规则下标；-1 = 回落默认位置 */
    ruleIndex: number;
    source: 'forced' | 'rule' | 'fallback';
    locationId: LocationId | null;
}

/** 由沙盒时钟 + 日历数据派生判定上下文（UI 与未来的游戏侧共用同一条派生） */
export const buildAppearanceContextFor = (
    clock: AppearanceClock, calendar: CalendarData,
): ReturnType<typeof mkCtx> => mkCtx({
    day: clock.day,
    hour: clock.hour,
    flags: clock.flags ?? {},
    completedEventIds: clock.completedEventIds ?? [],
    calendar,
});

export const previewAppearance = (
    characterId: string,
    fallbackLocationId: LocationId | null,
    clock: AppearanceClock,
    calendar: CalendarData,
    lookups: AppearanceLookups,
): AppearancePreview => {
    const ctx = buildAppearanceContextFor(clock, calendar);
    const res = resolveCharacterLocation(characterId, { currentLocationId: fallbackLocationId }, ctx);
    const header = `第 ${clock.day} 天 ${pad2(clock.hour)}:00 · ${weekdayNameOf(ctx.weekday)} · ${lookups.seasonName(ctx.season) || '无季节'}`;
    let text: string;
    if (res.source === 'rule' && res.absent) {
        text = '他不在场（命中了你写的「不在场」规则）';
    } else if (res.source === 'rule' && res.locationId) {
        text = `他在【${lookups.locationName(res.locationId)}】`;
    } else if (res.source === 'rule') {
        text = '命中了一条规则，但这条规则既没写地点也没勾「不在场」';
    } else if (res.locationId) {
        text = `他在【${lookups.locationName(res.locationId)}】（没配规则，用的是档案里的默认位置）`;
    } else {
        text = '他不在任何地点（没配规则，档案里也没有默认位置）';
    }
    return {
        header,
        ok: res.source === 'rule',
        text,
        ruleIndex: res.ruleIndex,
        source: res.source,
        locationId: res.locationId,
    };
};

/** 规则的特异度（= 填了几个条件）。列表里显示出来，「越具体越优先」才看得见 */
export const specificityOf = (rule: AppearanceRule): number => whenSpecificity(rule.when);

/** 曜日候选（给多选按钮用） */
export const WEEKDAY_OPTIONS: { value: Weekday; label: string }[] =
    [0, 1, 2, 3, 4, 5, 6].map(d => ({ value: d as Weekday, label: weekdayNameOf(d) }));
