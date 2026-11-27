// ============================================================
// editor/calendarForm.ts — 历法（季节 / 节日）的表单更新逻辑（纯函数）
//
// 【为什么单独一个 .ts】与 locationForm / combatForm / appearanceForm 同一个
// 道理：「改一处、不能把别的字段弄丢」是决策，住在 .tsx 里就没法被 node 直接
// import 做断言。本模块只 import type，node --experimental-strip-types 装得进来，
// 断言在 scripts/verify-appearance.mjs 的历法编辑区。
//
// 【季节为什么不能增删】seasons 长度 = 4 是硬契约（content/validateContent.ts）：
// seasonOf(day) 按 30 天一段取模，长度变了所有已配日期整体漂移。所以这里只提供
// 改名，不提供增删；id 也不给改 —— 作息规则的 when.season 按 id 引用，改 id
// 会让已配规则静默失效。
//
// 【节日为什么可以增删】festivals 是按 id 引用的独立条目，没有长度契约。
// 但 id 同样不给改（when.festivalId 按 id 引用）；删除前用
// festivalReferrersOf 把「还有哪些作息规则在用它」亮给用户。
// ============================================================

import type { CalendarData, Festival } from '../types.ts';

// ---------------------------------------------------------------
// 季节（固定 4 个：只改名，不增删、不改 id）
// ---------------------------------------------------------------

/** 给某个季节改名（id 不可变 —— 作息规则按 id 引用它） */
export const renameSeason = (
    calendar: CalendarData, seasonId: string, name: string,
): CalendarData => ({
    ...calendar,
    seasons: (calendar.seasons ?? []).map(s => (s.id === seasonId ? { ...s, name } : s)),
});

// ---------------------------------------------------------------
// 节日（可增删改；id 创建后不可变）
// ---------------------------------------------------------------

/** 生成唯一的节日 id（小写 snake_case，与其它数据文件同口径） */
export const generateFestivalId = (festivals: readonly Festival[], base: string): string => {
    const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'festival';
    let id = slug;
    let n = 2;
    while (festivals.some(f => f.id === id)) id = `${slug}_${n++}`;
    return id;
};

/** 新增一个节日（默认 1 月 1 日、持续 1 天，用户随后自己改） */
export const addFestival = (calendar: CalendarData): CalendarData => {
    const list = calendar.festivals ?? [];
    const fresh: Festival = {
        id: generateFestivalId(list, 'festival_new'),
        name: '新节日',
        month: 1,
        day: 1,
        durationDays: 1,
    };
    return { ...calendar, festivals: [...list, fresh] };
};

/** 改某个节日的若干字段（name / month / day / durationDays；id 不在这里改） */
export const patchFestivalFields = (
    calendar: CalendarData, festivalId: string, p: Partial<Festival>,
): CalendarData => ({
    ...calendar,
    festivals: (calendar.festivals ?? []).map(f => (f.id === festivalId ? { ...f, ...p } : f)),
});

/** 改节日的日期字段：夹到历法硬边界（月 1-12、日 1-30、持续 1-30），非数字不动 */
export const patchFestivalDate = (
    calendar: CalendarData, festivalId: string, key: 'month' | 'day' | 'durationDays', raw: string,
): CalendarData => {
    const text = (raw ?? '').trim();
    if (text === '') return calendar;
    const n = Number(text);
    if (!Number.isFinite(n)) return calendar;
    const max = key === 'month' ? 12 : 30;
    const v = Math.min(max, Math.max(1, Math.round(n)));
    return patchFestivalFields(calendar, festivalId, { [key]: v });
};

/**
 * 删除一个节日。
 * 引用它的作息规则由 festivalReferrersOf 在删除前亮给用户，
 * 保存前的校验也会把「引用了不存在节日」报成 warn —— 这里不做级联删除，
 * 级联会静默改掉别的角色作息里的内容。
 */
export const removeFestival = (calendar: CalendarData, festivalId: string): CalendarData => ({
    ...calendar,
    festivals: (calendar.festivals ?? []).filter(f => f.id !== festivalId),
});

/** 哪些角色的哪几条作息规则还在引用这个节日（删除前的可见性） */
export const festivalReferrersOf = (
    calendar: CalendarData, festivalId: string,
): { characterId: string; ruleIndex: number }[] => {
    const out: { characterId: string; ruleIndex: number }[] = [];
    for (const [characterId, rules] of Object.entries(calendar.schedules ?? {})) {
        (rules ?? []).forEach((r, i) => {
            if (r && r.when && r.when.festivalId === festivalId) out.push({ characterId, ruleIndex: i });
        });
    }
    return out;
};

/** 节日数据的派生问题（不写回数据，只在界面上亮出来；拦截交给保存前体检） */
export const festivalProblemsOf = (festivals: readonly Festival[]): string[] => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const f of festivals) {
        if (!f.id || !f.id.trim()) out.push('存在 id 为空的节日');
        else if (seen.has(f.id)) out.push(`节日 id「${f.id}」重复`);
        else seen.add(f.id);
        if (!Number.isInteger(f.month) || f.month < 1 || f.month > 12) out.push(`节日「${f.name || f.id}」的月份越界（1-12）`);
        if (!Number.isInteger(f.day) || f.day < 1 || f.day > 30) out.push(`节日「${f.name || f.id}」的日期越界（1-30）`);
    }
    return out;
};
