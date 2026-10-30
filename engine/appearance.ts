// ============================================================
// engine/appearance.ts — 角色出现位置判定（角色作息表）
//
// 【优先级顺序（钉死，不得改）】
//   1. forced   —— 剧情强制在场（典型来源：npcInDorm，被邀请来宿舍的人）
//   2. rule     —— calendar.json 里该角色的出现规则命中
//   3. fallback —— 一条都没命中，回落到角色档案里的 currentLocationId
//
// 本轮**只实现 2 和 3**：forced 位先占好（source 枚举里保留），
// 逻辑待剧情邀请真正接入时再实现，避免现在写一半变成假开关。
//
// 【为什么返回值不是裸 null】
// 「命中了 absent 规则」和「根本没配规则」都会导致「人在哪 = 没有」，
// 裸 null 区分不了这两种 —— 前者是内容作者有意为之，后者是没配。
// 所以返回 { locationId, absent, ruleIndex, source } 四元组。
//
// 【为什么不 import content/】
// 日历数据由调用方通过 ctx.calendar 传进来，本文件只认数据结构。
// 好处：verify 脚本能自己造 fixture 实跑，不必加载整个项目。
// ============================================================

import type {
    AppearanceWhen, AppearanceRule, CalendarData, LocationId, Weekday,
} from '../types.ts';
import { isHourInRange, weekdayOf } from './time.ts';
import { seasonIdOf, activeFestivalIdsOf } from './calendar.ts';

/** 判定输入：全部由调用方派生好再传进来（这里不做任何派生，也不持有 GameState） */
export interface AppearanceContext {
    day: number;
    hour: number;
    /** 0=曜日一 … 6=曜日七 */
    weekday: number;
    season: string;
    activeFestivalIds: string[];
    flags: Record<string, boolean>;
    completedEventIds: string[];
    calendar: CalendarData;
}

/**
 * 调用方只需要给「第几天 / 几点」+ 日历数据，曜日 / 季节 / 生效节日由这里派生。
 * 派生逻辑只有一份（本函数），编辑器预览和将来的游戏侧必须都走它 ——
 * 各派生一次迟早会不一致。
 */
export interface AppearanceClockInput {
    day: number;
    hour: number;
    flags?: Record<string, boolean>;
    completedEventIds?: string[];
    calendar: CalendarData;
}

export const buildAppearanceContext = (input: AppearanceClockInput): AppearanceContext => ({
    day: input.day,
    hour: input.hour,
    weekday: weekdayOf(input.day),
    season: seasonIdOf(input.calendar, input.day),
    activeFestivalIds: activeFestivalIdsOf(input.calendar, input.day),
    flags: input.flags ?? {},
    completedEventIds: input.completedEventIds ?? [],
    calendar: input.calendar,
});

export type AppearanceSource = 'forced' | 'rule' | 'fallback';

/** source 取值全集（顺序即优先级；断言脚本锚定它，改了会红） */
export const APPEARANCE_SOURCES: AppearanceSource[] = ['forced', 'rule', 'fallback'];

export interface AppearanceResult {
    /** null = 不在任何地点（命中 absent 规则，或连默认位置都没有） */
    locationId: LocationId | null;
    /** true = 内容作者明确写了「他不在场」 */
    absent: boolean;
    /** 命中的规则下标；fallback 时为 -1 */
    ruleIndex: number;
    source: AppearanceSource;
}

// ---------------------------------------------------------------
// 条件维度注册表
//
// 用户明确说过「后面会不断改动和增加」，所以维度做成注册表遍历而不是一串 if：
// 将来加一个维度 = AppearanceWhen 加一个可选字段 + 下面 WHEN_MATCHERS 加一条，
// 引擎主体（isWhenSatisfied / whenSpecificity / resolveCharacterLocation）一个字都不用改。
//
// 约定：match 只在该字段**有值**时才被调用，所以里面不用判 undefined。
// ---------------------------------------------------------------

type WhenMatcher = {
    key: keyof AppearanceWhen;
    match: (w: AppearanceWhen, ctx: AppearanceContext) => boolean;
};

export const WHEN_MATCHERS: WhenMatcher[] = [
    {
        // 时间段：from > to 即跨午夜（22 → 2 表示 22:00–02:00）
        key: 'fromHour',
        match: (w, ctx) => isHourInRange(ctx.hour, w.fromHour ?? 0, w.toHour ?? 24),
    },
    {
        // 只写了 toHour、没写 fromHour 时，按 [0, toHour) 处理
        key: 'toHour',
        match: (w, ctx) => (w.fromHour !== undefined
            ? true
            : isHourInRange(ctx.hour, 0, w.toHour ?? 24)),
    },
    {
        key: 'weekdays',
        match: (w, ctx) => (w.weekdays ?? []).some(d => (d as number) === ctx.weekday),
    },
    {
        key: 'season',
        match: (w, ctx) => w.season === ctx.season,
    },
    {
        key: 'festivalId',
        match: (w, ctx) => ctx.activeFestivalIds.includes(w.festivalId ?? ''),
    },
    {
        // 列出的事件必须**全部**已完成（「羁绊后夜访」这类）
        key: 'eventsCompleted',
        match: (w, ctx) => (w.eventsCompleted ?? []).every(id => ctx.completedEventIds.includes(id)),
    },
    {
        key: 'flags',
        match: (w, ctx) => Object.entries(w.flags ?? {}).every(([k, v]) => (ctx.flags[k] ?? false) === v),
    },
    {
        key: 'minDay',
        match: (w, ctx) => ctx.day >= (w.minDay ?? 0),
    },
];

/** 条件是否成立：填了的维度全部满足，没填的维度不参与判定 */
export const isWhenSatisfied = (when: AppearanceWhen | undefined, ctx: AppearanceContext): boolean => {
    if (!when) return true; // 不填 = 常驻命中
    return WHEN_MATCHERS.every(m => (when[m.key] !== undefined ? m.match(when, ctx) : true));
};

/** 特异度 = 填了几个维度。填得越多越具体，多条命中时优先 */
export const whenSpecificity = (when: AppearanceWhen | undefined): number => {
    if (!when) return 0;
    return WHEN_MATCHERS.filter(m => when[m.key] !== undefined).length;
};

/**
 * 在规则列表里挑出该用的那条：
 *   特异度高的赢；一样具体则**靠后的赢**（用户要的裁决手段：把「剧情推进后」
 *   这类更特殊的规则放列表最下面）。都不命中返回 -1。
 */
export const pickRuleIndex = (rules: AppearanceRule[], ctx: AppearanceContext): number => {
    let best = -1;
    let bestSpec = -1;
    rules.forEach((rule, i) => {
        if (!isWhenSatisfied(rule.when, ctx)) return;
        const spec = whenSpecificity(rule.when);
        if (spec > bestSpec || (spec === bestSpec && i > best)) {
            best = i;
            bestSpec = spec;
        }
    });
    return best;
};

/**
 * 判定某个角色此刻在哪。
 * @param fallback 角色档案里的默认位置（currentLocationId），没配规则时用它
 */
export const resolveCharacterLocation = (
    characterId: string,
    fallback: { currentLocationId?: LocationId | null } | undefined,
    ctx: AppearanceContext,
): AppearanceResult => {
    const rules = ctx.calendar?.schedules?.[characterId] ?? [];
    const idx = pickRuleIndex(rules, ctx);
    if (idx >= 0) {
        const rule = rules[idx];
        const absent = rule.absent === true;
        return {
            locationId: absent ? null : (rule.locationId ?? null),
            absent,
            ruleIndex: idx,
            source: 'rule',
        };
    }
    return {
        locationId: fallback?.currentLocationId ?? null,
        absent: false,
        ruleIndex: -1,
        source: 'fallback',
    };
};

/** 给 UI 用：曜日中文名（曜日一 ~ 曜日七） */
export const WEEKDAY_NAMES: string[] = ['曜日一', '曜日二', '曜日三', '曜日四', '曜日五', '曜日六', '曜日七'];

/** 给 UI 用：语义分组 */
export const WEEKDAY_GROUPS: { label: string; days: Weekday[] }[] = [
    { label: '工作日', days: [0, 1, 2, 3, 4] },
    { label: '休沐日', days: [5, 6] },
];

export const weekdayNameOf = (w: number): string => WEEKDAY_NAMES[w] ?? `曜日${w + 1}`;
