// ============================================================
// engine/evaluations.ts — 月度考核通用框架引擎（纯函数）
//
// 【设计原则：低耦合 / 数据驱动】
// 本模块不写死任何具体数值、具体属性键名、固定 30 天周期或奖惩规则。
// 所有周期模式、考核指标、权重、一票否决、分档条件与奖惩全部来自
// content/data/evaluations.json（由编辑器自由配置）。
//
// 【模块边界】
// 只 `import type` 自 ../types.ts，并仅依赖 pure 引擎模块（./conditions.ts /
// ./statChanges.ts / ./time.ts），可直接被 node --experimental-strip-types 实跑。
// ============================================================

import type {
    Character,
    CharacterId,
    ComparisonOp,
    EvaluationCriterion,
    EvaluationGroupFilter,
    EvaluationPlan,
    EvaluationsData,
    EvaluationSchedule,
    EvaluationTier,
    GameState,
    LogEntry,
} from '../types.ts';
import { compare, getStatValue } from './conditions.ts';
import { applyStatChanges } from './statChanges.ts';
import { formatTimeStr } from './time.ts';

export interface EvaluationCriterionResult {
    id: string;
    label: string;
    type: EvaluationCriterion['type'];
    passed: boolean;
    required: boolean;
    weight: number;
    actualDisplay: string;
    targetDisplay: string;
    detail?: string;
}

export interface EvaluationReport {
    occurrenceId: string;
    plan: EvaluationPlan;
    triggerDay: number;
    results: EvaluationCriterionResult[];
    passedCount: number;
    totalCount: number;
    earnedScore: number;
    maxScore: number;
    allRequiredPassed: boolean;
    matchedTier: EvaluationTier | null;
}

export interface DueEvaluation {
    plan: EvaluationPlan;
    triggerDay: number;
    occurrenceId: string;
}

export interface UpcomingEvaluation {
    plan: EvaluationPlan;
    triggerDay: number;
    daysUntil: number;
    shouldRemind: boolean;
    occurrenceId: string;
}

export const occurrenceKey = (planId: string, triggerDay: number): string =>
    `${planId}#${triggerDay}`;

const CMP_SYMBOL: Record<ComparisonOp, string> = {
    gte: '≥',
    lte: '≤',
    gt: '>',
    lt: '<',
    eq: '=',
};

const symbolOf = (op?: ComparisonOp): string => (op && CMP_SYMBOL[op]) || '≥';

const formatNum = (n: number): string =>
    Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);

/**
 * 列出排期在 [1, maxDay] 范围内的全部触发天数（升序去重）。
 * 为防畸形数据死循环，intervalDays 至少夹到 1。
 */
export const getScheduleDaysUpTo = (schedule: EvaluationSchedule, maxDay: number): number[] => {
    if (!schedule || maxDay < 1) return [];
    if (schedule.mode === 'FIXED_DAYS') {
        const uniq = new Set<number>();
        for (const d of schedule.days ?? []) {
            if (typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= maxDay) {
                uniq.add(d);
            }
        }
        return [...uniq].sort((a, b) => a - b);
    }

    const start = Math.max(1, Math.floor(schedule.startDay ?? 30));
    const interval = Math.max(1, Math.floor(schedule.intervalDays ?? 30));
    const maxOcc = schedule.maxOccurrences && schedule.maxOccurrences > 0
        ? Math.floor(schedule.maxOccurrences)
        : Infinity;

    const out: number[] = [];
    for (let i = 0; i < maxOcc; i++) {
        const day = start + i * interval;
        if (day > maxDay) break;
        out.push(day);
    }
    return out;
};

/** 找出方案从 currentDay 起最近一个未结算的触发日（含当天） */
export const getNextTriggerDay = (
    plan: EvaluationPlan,
    currentDay: number,
    completedIds: readonly string[],
): number | null => {
    const sched = plan.schedule;
    if (!sched) return null;
    const completedSet = new Set(completedIds);

    if (sched.mode === 'FIXED_DAYS') {
        const sorted = [...new Set((sched.days ?? []).filter(d => typeof d === 'number' && Number.isInteger(d) && d >= 1))]
            .sort((a, b) => a - b);
        for (const d of sorted) {
            if (d >= currentDay && !completedSet.has(occurrenceKey(plan.id, d))) return d;
        }
        return null;
    }

    const start = Math.max(1, Math.floor(sched.startDay ?? 30));
    const interval = Math.max(1, Math.floor(sched.intervalDays ?? 30));
    const maxOcc = sched.maxOccurrences && sched.maxOccurrences > 0
        ? Math.floor(sched.maxOccurrences)
        : Infinity;

    const firstIdx = currentDay <= start ? 0 : Math.ceil((currentDay - start) / interval);
    // 最多向前找 256 个周期兜底，防止异常情况下无止境迭代
    const limit = Math.min(maxOcc, firstIdx + 256);
    for (let i = firstIdx; i < limit; i++) {
        const day = start + i * interval;
        if (!completedSet.has(occurrenceKey(plan.id, day))) return day;
    }
    return null;
};

/** 筛选满足 GROUP_STAT 过滤条件的角色列表 */
export const filterGroupCharacters = (
    state: GameState,
    filter?: EvaluationGroupFilter,
    unlockedCharIds?: ReadonlySet<string>,
): Character[] => {
    const chars = Object.values(state.characters ?? {}) as Character[];
    const exclude = new Set(filter?.excludeCharacterIds ?? []);
    return chars.filter(c => {
        if (!c || exclude.has(String(c.id))) return false;
        if (filter?.unlockedOnly && unlockedCharIds && !unlockedCharIds.has(String(c.id))) {
            return false;
        }
        if (filter?.characterClass && String(c.class) !== filter.characterClass) {
            return false;
        }
        if (filter?.affiliation && String(c.affiliation) !== filter.affiliation) {
            return false;
        }
        return true;
    });
};

/** 求值单条考核指标（不依赖任何硬编码属性表，由数据字段名动态读取） */
export const evaluateCriterion = (
    criterion: EvaluationCriterion,
    state: GameState,
    unlockedCharIds?: ReadonlySet<string>,
): EvaluationCriterionResult => {
    const weight = typeof criterion.weight === 'number' && Number.isFinite(criterion.weight) && criterion.weight >= 0
        ? criterion.weight
        : 1;
    const required = criterion.required === true;
    const op: ComparisonOp = criterion.comparison ?? 'gte';
    const targetVal = typeof criterion.value === 'number' && Number.isFinite(criterion.value) ? criterion.value : 0;
    const label = criterion.label || criterion.id;

    switch (criterion.type) {
        case 'PLAYER_STAT': {
            const stat = criterion.stat ?? '';
            const actual = getStatValue(state, 'PLAYER', stat);
            const passed = stat ? compare(actual, op, targetVal) : false;
            return {
                id: criterion.id,
                label,
                type: criterion.type,
                passed,
                required,
                weight,
                actualDisplay: formatNum(actual),
                targetDisplay: `${symbolOf(op)} ${formatNum(targetVal)}`,
            };
        }

        case 'CHAR_STAT': {
            const target = criterion.target ?? '';
            const stat = criterion.stat ?? '';
            const char = target ? state.characters?.[target as CharacterId] : undefined;
            if (!char) {
                return {
                    id: criterion.id,
                    label,
                    type: criterion.type,
                    passed: false,
                    required,
                    weight,
                    actualDisplay: '未建档',
                    targetDisplay: `${symbolOf(op)} ${formatNum(targetVal)}`,
                    detail: target ? `角色 ${target} 不存在` : '未指定角色',
                };
            }
            const actual = getStatValue(state, target as CharacterId, stat);
            const passed = stat ? compare(actual, op, targetVal) : false;
            return {
                id: criterion.id,
                label,
                type: criterion.type,
                passed,
                required,
                weight,
                actualDisplay: formatNum(actual),
                targetDisplay: `${symbolOf(op)} ${formatNum(targetVal)}`,
                detail: char.name,
            };
        }

        case 'GROUP_STAT': {
            const matched = filterGroupCharacters(state, criterion.filter, unlockedCharIds);
            const agg = criterion.aggregate ?? 'ALL';
            const stat = criterion.stat ?? '';

            if (agg === 'COUNT') {
                const count = matched.length;
                const passed = compare(count, op, targetVal);
                return {
                    id: criterion.id,
                    label,
                    type: criterion.type,
                    passed,
                    required,
                    weight,
                    actualDisplay: `${count} 名`,
                    targetDisplay: `${symbolOf(op)} ${formatNum(targetVal)} 名`,
                    detail: matched.length > 0 ? matched.map(c => c.name).join('、') : '当前无符合条件角色',
                };
            }

            if (matched.length === 0) {
                return {
                    id: criterion.id,
                    label,
                    type: criterion.type,
                    passed: false,
                    required,
                    weight,
                    actualDisplay: '无符合角色 (0)',
                    targetDisplay: `${symbolOf(op)} ${formatNum(targetVal)}`,
                    detail: '当前没有符合筛选条件的角色',
                };
            }

            const vals = matched.map(c => ({
                char: c,
                val: getStatValue(state, c.id, stat),
            }));

            if (agg === 'ALL') {
                const passList = vals.filter(x => compare(x.val, op, targetVal));
                const failedList = vals.filter(x => !compare(x.val, op, targetVal));
                const passed = failedList.length === 0;
                return {
                    id: criterion.id,
                    label,
                    type: criterion.type,
                    passed,
                    required,
                    weight,
                    actualDisplay: `${passList.length}/${vals.length} 名达标`,
                    targetDisplay: `全员 ${symbolOf(op)} ${formatNum(targetVal)}`,
                    detail: failedList.length > 0
                        ? `未达标：${failedList.map(x => `${x.char.name}(${formatNum(x.val)})`).join('、')}`
                        : `达标：${passList.map(x => `${x.char.name}(${formatNum(x.val)})`).join('、')}`,
                };
            }

            if (agg === 'ANY') {
                const passList = vals.filter(x => compare(x.val, op, targetVal));
                const passed = passList.length > 0;
                return {
                    id: criterion.id,
                    label,
                    type: criterion.type,
                    passed,
                    required,
                    weight,
                    actualDisplay: `${passList.length}/${vals.length} 名达标`,
                    targetDisplay: `任一 ${symbolOf(op)} ${formatNum(targetVal)}`,
                    detail: passList.length > 0
                        ? `达标：${passList.map(x => `${x.char.name}(${formatNum(x.val)})`).join('、')}`
                        : `均未达标：${vals.map(x => `${x.char.name}(${formatNum(x.val)})`).join('、')}`,
                };
            }

            const nums = vals.map(x => x.val);
            const aggValue = agg === 'AVG'
                ? nums.reduce((a, b) => a + b, 0) / nums.length
                : agg === 'MAX'
                    ? Math.max(...nums)
                    : Math.min(...nums);
            const passed = compare(aggValue, op, targetVal);
            const aggPrefix = agg === 'AVG' ? '均值 ' : agg === 'MAX' ? '最高 ' : '最低 ';
            return {
                id: criterion.id,
                label,
                type: criterion.type,
                passed,
                required,
                weight,
                actualDisplay: `${aggPrefix}${formatNum(aggValue)}`,
                targetDisplay: `${aggPrefix}${symbolOf(op)} ${formatNum(targetVal)}`,
                detail: `统计 ${vals.length} 名：${vals.map(x => `${x.char.name}(${formatNum(x.val)})`).join('、')}`,
            };
        }

        case 'FLAG': {
            const flagName = criterion.flagName ?? '';
            const expected = criterion.flagValue ?? true;
            const actual = flagName ? Boolean(state.flags?.[flagName]) : false;
            const passed = flagName !== '' && actual === expected;
            return {
                id: criterion.id,
                label,
                type: criterion.type,
                passed,
                required,
                weight,
                actualDisplay: actual ? '已达成' : '未达成',
                targetDisplay: expected ? '需已达成' : '需未达成',
                detail: flagName || undefined,
            };
        }

        case 'EVENT_COMPLETED': {
            const eventId = criterion.eventId ?? '';
            const done = eventId !== '' && (state.completedEventIds ?? []).includes(eventId);
            return {
                id: criterion.id,
                label,
                type: criterion.type,
                passed: done,
                required,
                weight,
                actualDisplay: done ? '已完成' : '未完成',
                targetDisplay: '需完成指定事件',
                detail: eventId || undefined,
            };
        }
    }
};

/** 按 tiers 顺序匹配第一条满足门槛的评级档位 */
export const matchEvaluationTier = (
    tiers: readonly EvaluationTier[],
    earnedScore: number,
    passedCount: number,
    allRequiredPassed: boolean,
): EvaluationTier | null => {
    for (const tier of tiers ?? []) {
        if (tier.minScore !== undefined && earnedScore < tier.minScore) continue;
        if (tier.minPassed !== undefined && passedCount < tier.minPassed) continue;
        const needReq = tier.requireAllRequired ?? true;
        if (needReq && !allRequiredPassed) continue;
        return tier;
    }
    return null;
};

/** 对指定方案生成一份完整的考核评估报告（纯只读，不修改 state） */
export const evaluatePlan = (
    plan: EvaluationPlan,
    triggerDay: number,
    state: GameState,
    unlockedCharIds?: ReadonlySet<string>,
): EvaluationReport => {
    const results = (plan.criteria ?? []).map(c => evaluateCriterion(c, state, unlockedCharIds));
    const passedCount = results.filter(r => r.passed).length;
    const totalCount = results.length;
    const earnedScore = results.reduce((sum, r) => sum + (r.passed ? r.weight : 0), 0);
    const maxScore = results.reduce((sum, r) => sum + r.weight, 0);
    const allRequiredPassed = results.every(r => !r.required || r.passed);
    const matchedTier = matchEvaluationTier(plan.tiers ?? [], earnedScore, passedCount, allRequiredPassed);

    return {
        occurrenceId: occurrenceKey(plan.id, triggerDay),
        plan,
        triggerDay,
        results,
        passedCount,
        totalCount,
        earnedScore,
        maxScore,
        allRequiredPassed,
        matchedTier,
    };
};

/** 查找当前游戏天数下最早一个已到期但尚未结算的考核节点 */
export const getDueEvaluation = (
    data: EvaluationsData,
    state: GameState,
): DueEvaluation | null => {
    if (!data || !data.enabled) return null;
    const currentDay = state.player?.day ?? 1;
    const completed = new Set(state.completedEvaluationIds ?? []);
    let best: DueEvaluation | null = null;

    for (const plan of data.plans ?? []) {
        if (!plan.enabled) continue;
        const days = getScheduleDaysUpTo(plan.schedule, currentDay);
        for (const day of days) {
            const occId = occurrenceKey(plan.id, day);
            if (completed.has(occId)) continue;
            if (!best || day < best.triggerDay) {
                best = { plan, triggerDay: day, occurrenceId: occId };
            }
            break; // 该方案取最早一条未结算的即可
        }
    }
    return best;
};

/** 查找距离当前天数最近的一次未结算考核（供侧栏倒计时与临近提醒用） */
export const getUpcomingEvaluation = (
    data: EvaluationsData,
    state: GameState,
): UpcomingEvaluation | null => {
    if (!data || !data.enabled) return null;
    const currentDay = state.player?.day ?? 1;
    const completed = state.completedEvaluationIds ?? [];
    let nearest: UpcomingEvaluation | null = null;

    for (const plan of data.plans ?? []) {
        if (!plan.enabled) continue;
        const nextDay = getNextTriggerDay(plan, currentDay, completed);
        if (nextDay === null) continue;
        const daysUntil = Math.max(0, nextDay - currentDay);
        const remindDaysBefore = Math.max(0, Math.floor(plan.schedule?.remindDaysBefore ?? 0));
        const shouldRemind = daysUntil <= remindDaysBefore;
        if (!nearest || daysUntil < nearest.daysUntil) {
            nearest = {
                plan,
                triggerDay: nextDay,
                daysUntil,
                shouldRemind,
                occurrenceId: occurrenceKey(plan.id, nextDay),
            };
        }
    }
    return nearest;
};

/** 格式化临近提醒日志文案 */
export const formatReminderMessage = (plan: EvaluationPlan, daysUntil: number): string => {
    const tpl = (plan.reminderText ?? '').trim();
    if (tpl) {
        return tpl
            .replace(/\{title\}/g, plan.title)
            .replace(/\{days\}/g, String(daysUntil));
    }
    if (daysUntil <= 0) {
        return `【考核通知】今日将进行「${plan.title}」。`;
    }
    return `【考核提醒】距离「${plan.title}」还有 ${daysUntil} 天。`;
};

/** 确认考核报告并写回状态（标记已结算、应用档位奖励/惩罚、写系统日志） */
export const applyEvaluationOutcome = (
    state: GameState,
    report: EvaluationReport,
): { state: GameState; nextEventId: string | null } => {
    const prevCompleted = state.completedEvaluationIds ?? [];
    const completedEvaluationIds = prevCompleted.includes(report.occurrenceId)
        ? prevCompleted
        : [...prevCompleted, report.occurrenceId];

    let next: GameState = {
        ...state,
        completedEvaluationIds,
    };

    const tier = report.matchedTier;
    if (tier) {
        if (tier.changes && tier.changes.length > 0) {
            next = applyStatChanges(next, tier.changes);
        }
        if (typeof tier.setRank === 'string' && tier.setRank.trim() !== '') {
            next = {
                ...next,
                player: { ...next.player, rank: tier.setRank },
            };
        }
        if (tier.setFlags && Object.keys(tier.setFlags).length > 0) {
            next = {
                ...next,
                flags: { ...(next.flags ?? {}), ...tier.setFlags },
            };
        }
    }

    const tierLabel = tier ? tier.label : '未匹配档位';
    const logEntry: LogEntry = {
        id: `eval_${report.occurrenceId}_${(next.logHistory ?? []).length}`,
        day: next.player.day,
        timeStr: formatTimeStr(next.currentHour),
        text: `【考核结算】${report.plan.title}（第 ${report.triggerDay} 天）—— 评定：${tierLabel}（达标 ${report.passedCount}/${report.totalCount} 项，得分 ${formatNum(report.earnedScore)}/${formatNum(report.maxScore)}）。`,
        type: 'system',
    };

    next = {
        ...next,
        logHistory: [...(next.logHistory ?? []), logEntry],
    };

    return {
        state: next,
        nextEventId: tier?.nextEventId ?? null,
    };
};
