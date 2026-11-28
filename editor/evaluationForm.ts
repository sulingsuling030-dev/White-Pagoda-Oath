// ============================================================
// editor/evaluationForm.ts — 「月度考核」表单更新逻辑（纯函数）
//
// 铁律：所有不可变更新一律 `{ ...原对象, ...patch }`，
// 绝不手写字段白名单重建对象 —— 保证 JSON 中未建模字段在编辑保存后原样存活。
// 零 React / 零 DOM，支持 node --experimental-strip-types 直接实跑断言。
// ============================================================

import type {
    ComparisonOp,
    EvaluationCriterion,
    EvaluationCriterionType,
    EvaluationGroupAggregate,
    EvaluationGroupFilter,
    EvaluationPlan,
    EvaluationsData,
    EvaluationSchedule,
    EvaluationTier,
    StatChange,
} from '../types.ts';

export const CRITERION_TYPE_OPTIONS: { value: EvaluationCriterionType; label: string; hint: string }[] = [
    { value: 'PLAYER_STAT', label: '玩家属性', hint: '检查玩家自身任意数值字段' },
    { value: 'CHAR_STAT', label: '指定角色数值', hint: '检查某一位特定角色的数值字段' },
    { value: 'GROUP_STAT', label: '群体角色聚合', hint: '按筛选条件对一批角色做全员/任一/均值/极值/人数统计' },
    { value: 'FLAG', label: '剧情标记 (flag)', hint: '检查某个剧情标记是否为真/假' },
    { value: 'EVENT_COMPLETED', label: '已完成剧情', hint: '检查指定剧情事件是否已完成' },
];

export const AGGREGATE_OPTIONS: { value: EvaluationGroupAggregate; label: string }[] = [
    { value: 'ALL', label: '全员达标 (ALL)' },
    { value: 'ANY', label: '任一达标 (ANY)' },
    { value: 'AVG', label: '平均值 (AVG)' },
    { value: 'MAX', label: '最大值 (MAX)' },
    { value: 'MIN', label: '最小值 (MIN)' },
    { value: 'COUNT', label: '符合人数 (COUNT)' },
];

export const TIER_TONES: { value: NonNullable<EvaluationTier['tone']>; label: string }[] = [
    { value: 'emerald', label: '翡翠绿（优异）' },
    { value: 'cyan', label: '青色（良好）' },
    { value: 'amber', label: '琥珀（警示）' },
    { value: 'rose', label: '绯红（危险）' },
    { value: 'slate', label: '冷灰（中性）' },
];

const uniqueId = (existing: readonly { id: string }[], base: string): string => {
    const used = new Set(existing.map(x => x.id));
    if (!used.has(base)) return base;
    let n = 2;
    while (used.has(`${base}_${n}`)) n++;
    return `${base}_${n}`;
};

export const setEvaluationsEnabled = (data: EvaluationsData, enabled: boolean): EvaluationsData => ({
    ...data,
    enabled,
});

export const addPlan = (data: EvaluationsData): { data: EvaluationsData; createdId: string } => {
    const plans = data.plans ?? [];
    const id = uniqueId(plans, 'eval_plan');
    const fresh: EvaluationPlan = {
        id,
        title: '新考核方案',
        description: '可自定义考核周期、多维度指标与分档奖惩。',
        enabled: true,
        sidebarLabel: '考核',
        reminderText: '【考核提醒】距离「{title}」还有 {days} 天。',
        schedule: {
            mode: 'RECURRING',
            intervalDays: 30,
            startDay: 30,
            maxOccurrences: 0,
            remindDaysBefore: 3,
        },
        criteria: [
            {
                id: 'crit_1',
                label: '核心指标',
                type: 'PLAYER_STAT',
                target: 'PLAYER',
                stat: 'merit',
                comparison: 'gte',
                value: 20,
                weight: 1,
                required: false,
            },
        ],
        tiers: [
            {
                id: 'PASS',
                label: '合格达标',
                tone: 'emerald',
                summary: '达成考核要求，白塔予以降级风险解除与嘉奖。',
                minPassed: 1,
                minScore: 1,
                requireAllRequired: true,
                changes: [{ target: 'PLAYER', stat: 'merit', value: 5 }],
                setFlags: {},
                nextEventId: null,
            },
            {
                id: 'FAIL',
                label: '暂未达标',
                tone: 'amber',
                summary: '本次部分指标尚未达标，请继续调整状态。',
                minPassed: 0,
                minScore: 0,
                requireAllRequired: false,
                changes: [],
                setFlags: {},
                nextEventId: null,
            },
        ],
    };
    return {
        data: { ...data, plans: [...plans, fresh] },
        createdId: id,
    };
};

export const duplicatePlan = (
    data: EvaluationsData,
    planId: string,
): { data: EvaluationsData; createdId: string | null } => {
    const plans = data.plans ?? [];
    const idx = plans.findIndex(p => p.id === planId);
    if (idx < 0) return { data, createdId: null };
    const src = plans[idx];
    const id = uniqueId(plans, `${src.id}_copy`);
    const copy: EvaluationPlan = JSON.parse(JSON.stringify({
        ...src,
        id,
        title: `${src.title}（副本）`,
    }));
    return {
        data: {
            ...data,
            plans: [...plans.slice(0, idx + 1), copy, ...plans.slice(idx + 1)],
        },
        createdId: id,
    };
};

export const removePlan = (data: EvaluationsData, planId: string): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).filter(p => p.id !== planId),
});

export const patchPlan = (
    data: EvaluationsData,
    planId: string,
    patch: Partial<EvaluationPlan>,
): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => (p.id === planId ? { ...p, ...patch } : p)),
});

export const patchPlanSchedule = (
    data: EvaluationsData,
    planId: string,
    patch: Partial<EvaluationSchedule>,
): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => (p.id === planId
        ? { ...p, schedule: { ...(p.schedule ?? { mode: 'RECURRING' }), ...patch } }
        : p)),
});

export const setFixedDaysFromText = (
    data: EvaluationsData,
    planId: string,
    raw: string,
): EvaluationsData => {
    const days = [...new Set(
        raw
            .split(/[,，\s]+/)
            .map(s => Number(s.trim()))
            .filter(n => Number.isInteger(n) && n >= 1),
    )].sort((a, b) => a - b);
    return patchPlanSchedule(data, planId, { days });
};

const defaultCriterionFields = (type: EvaluationCriterionType): Partial<EvaluationCriterion> => {
    switch (type) {
        case 'PLAYER_STAT':
            return { target: 'PLAYER', stat: 'merit', comparison: 'gte' as ComparisonOp, value: 20 };
        case 'CHAR_STAT':
            return { target: '', stat: 'pollution', comparison: 'lte' as ComparisonOp, value: 60 };
        case 'GROUP_STAT':
            return {
                stat: 'pollution',
                comparison: 'lt' as ComparisonOp,
                value: 80,
                aggregate: 'ALL',
                filter: { unlockedOnly: true },
            };
        case 'FLAG':
            return { flagName: '', flagValue: true };
        case 'EVENT_COMPLETED':
            return { eventId: '' };
    }
};

export const addCriterion = (
    data: EvaluationsData,
    planId: string,
    type: EvaluationCriterionType = 'PLAYER_STAT',
): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => {
        if (p.id !== planId) return p;
        const list = p.criteria ?? [];
        const id = uniqueId(list, 'crit');
        const fresh: EvaluationCriterion = {
            id,
            label: '新考核指标',
            type,
            weight: 1,
            required: false,
            ...defaultCriterionFields(type),
        };
        return { ...p, criteria: [...list, fresh] };
    }),
});

export const removeCriterion = (
    data: EvaluationsData,
    planId: string,
    critId: string,
): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => (p.id === planId
        ? { ...p, criteria: (p.criteria ?? []).filter(c => c.id !== critId) }
        : p)),
});

export const moveCriterion = (
    data: EvaluationsData,
    planId: string,
    index: number,
    delta: -1 | 1,
): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => {
        if (p.id !== planId) return p;
        const list = [...(p.criteria ?? [])];
        const nextIdx = index + delta;
        if (nextIdx < 0 || nextIdx >= list.length) return p;
        const [item] = list.splice(index, 1);
        list.splice(nextIdx, 0, item);
        return { ...p, criteria: list };
    }),
});

export const patchCriterion = (
    data: EvaluationsData,
    planId: string,
    critId: string,
    patch: Partial<EvaluationCriterion>,
): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => {
        if (p.id !== planId) return p;
        return {
            ...p,
            criteria: (p.criteria ?? []).map(c => {
                if (c.id !== critId) return c;
                if (patch.type && patch.type !== c.type) {
                    return { ...defaultCriterionFields(patch.type), ...c, ...patch };
                }
                return { ...c, ...patch };
            }),
        };
    }),
});

export const patchCriterionFilter = (
    data: EvaluationsData,
    planId: string,
    critId: string,
    patch: Partial<EvaluationGroupFilter>,
): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => {
        if (p.id !== planId) return p;
        return {
            ...p,
            criteria: (p.criteria ?? []).map(c => (c.id === critId
                ? { ...c, filter: { ...(c.filter ?? {}), ...patch } }
                : c)),
        };
    }),
});

export const addTier = (data: EvaluationsData, planId: string): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => {
        if (p.id !== planId) return p;
        const list = p.tiers ?? [];
        const id = uniqueId(list, 'TIER');
        const fresh: EvaluationTier = {
            id,
            label: '新评级档位',
            tone: 'slate',
            summary: '',
            minPassed: 0,
            minScore: 0,
            requireAllRequired: false,
            changes: [],
            setFlags: {},
            nextEventId: null,
        };
        return { ...p, tiers: [...list, fresh] };
    }),
});

export const removeTier = (
    data: EvaluationsData,
    planId: string,
    tierId: string,
): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => (p.id === planId
        ? { ...p, tiers: (p.tiers ?? []).filter(t => t.id !== tierId) }
        : p)),
});

export const moveTier = (
    data: EvaluationsData,
    planId: string,
    index: number,
    delta: -1 | 1,
): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => {
        if (p.id !== planId) return p;
        const list = [...(p.tiers ?? [])];
        const nextIdx = index + delta;
        if (nextIdx < 0 || nextIdx >= list.length) return p;
        const [item] = list.splice(index, 1);
        list.splice(nextIdx, 0, item);
        return { ...p, tiers: list };
    }),
});

export const patchTier = (
    data: EvaluationsData,
    planId: string,
    tierId: string,
    patch: Partial<EvaluationTier>,
): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => (p.id === planId
        ? { ...p, tiers: (p.tiers ?? []).map(t => (t.id === tierId ? { ...t, ...patch } : t)) }
        : p)),
});

export const addTierChange = (
    data: EvaluationsData,
    planId: string,
    tierId: string,
    defaultStat: StatChange['stat'] = 'merit',
): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => {
        if (p.id !== planId) return p;
        return {
            ...p,
            tiers: (p.tiers ?? []).map(t => (t.id === tierId
                ? { ...t, changes: [...(t.changes ?? []), { target: 'PLAYER', stat: defaultStat, value: 0 }] }
                : t)),
        };
    }),
});

export const patchTierChange = (
    data: EvaluationsData,
    planId: string,
    tierId: string,
    changeIdx: number,
    patch: Partial<StatChange>,
): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => {
        if (p.id !== planId) return p;
        return {
            ...p,
            tiers: (p.tiers ?? []).map(t => (t.id === tierId
                ? {
                    ...t,
                    changes: (t.changes ?? []).map((ch, i) => (i === changeIdx ? { ...ch, ...patch } : ch)),
                }
                : t)),
        };
    }),
});

export const removeTierChange = (
    data: EvaluationsData,
    planId: string,
    tierId: string,
    changeIdx: number,
): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => {
        if (p.id !== planId) return p;
        return {
            ...p,
            tiers: (p.tiers ?? []).map(t => (t.id === tierId
                ? { ...t, changes: (t.changes ?? []).filter((_, i) => i !== changeIdx) }
                : t)),
        };
    }),
});

export const setTierFlag = (
    data: EvaluationsData,
    planId: string,
    tierId: string,
    flagName: string,
    value: boolean,
): EvaluationsData => {
    const key = flagName.trim();
    if (!key) return data;
    return patchTier(data, planId, tierId, {
        setFlags: {
            ...((data.plans ?? []).find(p => p.id === planId)?.tiers.find(t => t.id === tierId)?.setFlags ?? {}),
            [key]: value,
        },
    });
};

export const removeTierFlag = (
    data: EvaluationsData,
    planId: string,
    tierId: string,
    flagName: string,
): EvaluationsData => ({
    ...data,
    plans: (data.plans ?? []).map(p => {
        if (p.id !== planId) return p;
        return {
            ...p,
            tiers: (p.tiers ?? []).map(t => {
                if (t.id !== tierId) return t;
                const next = { ...(t.setFlags ?? {}) };
                delete next[flagName];
                return { ...t, setFlags: next };
            }),
        };
    }),
});
