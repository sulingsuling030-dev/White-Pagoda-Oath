// ============================================================
// editor/EvaluationPanel.tsx — 月度考核系统编辑器面板
//
// 配置考核周期、考核条目（支持玩家/指定角色/群体聚合/flag/事件）、
// 评级分档与奖惩/剧情衔接，所有改动写入 content/data/evaluations.json。
// ============================================================

import React, { useEffect, useMemo, useState } from 'react';
import {
    Affiliation,
    Character,
    CharacterClass,
    CharacterId,
    ComparisonOp,
    EvaluationCriterionType,
    EvaluationGroupAggregate,
    EvaluationPlan,
    EvaluationsData,
    GameEvent,
    StatChange,
} from '../types';
import { CHAR_STATS, COMPARISONS, PLAYER_STATS } from './model';
import { RichTextField } from './RichTextInput';
import { SectionCard } from './SectionCard';
import { FlagInput } from './FlagInput';
import {
    AGGREGATE_OPTIONS,
    CRITERION_TYPE_OPTIONS,
    TIER_TONES,
    addCriterion,
    addPlan,
    addTier,
    addTierChange,
    duplicatePlan,
    moveCriterion,
    moveTier,
    patchCriterion,
    patchCriterionFilter,
    patchPlan,
    patchPlanSchedule,
    patchTier,
    patchTierChange,
    removeCriterion,
    removePlan,
    removeTier,
    removeTierChange,
    removeTierFlag,
    setEvaluationsEnabled,
    setFixedDaysFromText,
    setTierFlag,
} from './evaluationForm';

interface Props {
    evaluations: EvaluationsData;
    characters: Character[];
    events: GameEvent[];
    knownFlags?: readonly string[];
    focusRequest?: { planId?: string; seq: number };
    onJumpToEvent?: (eventId: string) => void;
    onChange: (next: EvaluationsData) => void;
}

const inputCls = 'w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300';
const labelCls = 'block text-xs font-bold text-slate-500 mb-1';
const btnSm = 'px-2.5 py-1 text-xs rounded border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50 text-slate-600 transition-colors';

const CLASS_OPTIONS = Object.values(CharacterClass);
const AFFILIATION_OPTIONS = Object.values(Affiliation);

export const EvaluationPanel: React.FC<Props> = ({
    evaluations, characters, events, knownFlags = [], focusRequest, onJumpToEvent, onChange,
}) => {
    const plans = evaluations.plans ?? [];
    const [selectedId, setSelectedId] = useState<string | null>(plans[0]?.id ?? null);
    const [flagDrafts, setFlagDrafts] = useState<Record<string, string>>({});

    useEffect(() => {
        if (focusRequest?.planId) setSelectedId(focusRequest.planId);
    }, [focusRequest?.seq, focusRequest?.planId]);

    const activePlan: EvaluationPlan | null = useMemo(
        () => plans.find(p => p.id === selectedId) ?? plans[0] ?? null,
        [plans, selectedId],
    );

    const playerStatOptions = useMemo(() => PLAYER_STATS, []);
    const charStatOptions = useMemo(() => CHAR_STATS, []);

    const handleAddPlan = () => {
        const res = addPlan(evaluations);
        onChange(res.data);
        setSelectedId(res.createdId);
    };

    const handleDupPlan = (id: string) => {
        const res = duplicatePlan(evaluations, id);
        onChange(res.data);
        if (res.createdId) setSelectedId(res.createdId);
    };

    const handleRemovePlan = (id: string) => {
        if (!window.confirm('确定删除这个考核方案吗？')) return;
        const next = removePlan(evaluations, id);
        onChange(next);
        if (selectedId === id) setSelectedId(next.plans[0]?.id ?? null);
    };

    return (
        <div className="h-full flex overflow-hidden">
            {/* 左侧：总开关 + 考核方案列表 */}
            <aside className="w-72 shrink-0 border-r border-slate-200 bg-white flex flex-col overflow-hidden">
                <div className="p-4 border-b border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                        <div>
                            <h2 className="font-bold text-slate-800 text-sm">月度考核系统</h2>
                            <p className="text-[11px] text-slate-400 mt-0.5">纯数据框架 · 随时可增删/停用</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => onChange(setEvaluationsEnabled(evaluations, !evaluations.enabled))}
                            className={`px-2.5 py-1 rounded text-xs font-bold border transition-colors ${
                                evaluations.enabled
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                    : 'bg-slate-100 text-slate-500 border-slate-300'
                            }`}
                        >
                            {evaluations.enabled ? '系统：已启用' : '系统：已停用'}
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={handleAddPlan}
                        className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded transition-colors"
                    >
                        ＋ 新建考核方案
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-2 space-y-1.5 custom-scrollbar">
                    {plans.length === 0 && (
                        <div className="p-4 text-center text-xs text-slate-400">
                            暂无考核方案，点击上方按钮新建
                        </div>
                    )}
                    {plans.map(plan => {
                        const active = activePlan?.id === plan.id;
                        const schedSummary = plan.schedule?.mode === 'FIXED_DAYS'
                            ? `固定第 ${(plan.schedule.days ?? []).join('/') || '—'} 天`
                            : `第 ${plan.schedule?.startDay ?? 30} 天起 · 每 ${plan.schedule?.intervalDays ?? 30} 天`;
                        return (
                            <button
                                key={plan.id}
                                type="button"
                                onClick={() => setSelectedId(plan.id)}
                                className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                                    active
                                        ? 'bg-indigo-50 border-indigo-300 text-indigo-950'
                                        : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-sm truncate">{plan.title || plan.id}</span>
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                                        plan.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'
                                    }`}>
                                        {plan.enabled ? '启用' : '停用'}
                                    </span>
                                </div>
                                <div className="text-[11px] text-slate-400 mt-1 flex items-center justify-between">
                                    <span>{schedSummary}</span>
                                    <span>{(plan.criteria ?? []).length} 项 / {(plan.tiers ?? []).length} 档</span>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </aside>

            {/* 右侧：方案详情编辑器 */}
            <main className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50 custom-scrollbar">
                {!activePlan ? (
                    <div className="h-full flex items-center justify-center text-slate-400 text-sm">
                        请从左侧选择一个考核方案，或点击「＋ 新建考核方案」
                    </div>
                ) : (
                    <>
                        {/* 基础信息 & 方案开关 */}
                        <SectionCard
                            tone="identity"
                            title="方案基础设置"
                            badge="基础"
                            subtitle="所有字段名和数值完全自定义，修改后可在「测试沙盒」即时预览结算结果"
                            bodyClassName="p-5 space-y-4"
                            actions={(
                                <div className="flex items-center gap-2">
                                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer px-2.5 py-1 rounded border border-slate-200 bg-white">
                                        <input
                                            type="checkbox"
                                            className="accent-indigo-600"
                                            checked={activePlan.enabled}
                                            onChange={e => onChange(patchPlan(evaluations, activePlan.id, { enabled: e.target.checked }))}
                                        />
                                        启用本方案
                                    </label>
                                    <button type="button" onClick={() => handleDupPlan(activePlan.id)} className={btnSm}>
                                        复制方案
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleRemovePlan(activePlan.id)}
                                        className="px-2.5 py-1 text-xs rounded border border-red-200 text-red-600 hover:bg-red-50 transition-colors"
                                    >
                                        删除方案
                                    </button>
                                </div>
                            )}
                        >

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div>
                                    <label className={labelCls}>方案 ID（唯一标识）</label>
                                    <input
                                        className={`${inputCls} font-mono`}
                                        value={activePlan.id}
                                        onChange={e => {
                                            const nextId = e.target.value;
                                            onChange(patchPlan(evaluations, activePlan.id, { id: nextId }));
                                            setSelectedId(nextId);
                                        }}
                                    />
                                </div>
                                <div>
                                    <label className={labelCls}>考核标题</label>
                                    <input
                                        className={inputCls}
                                        value={activePlan.title}
                                        onChange={e => onChange(patchPlan(evaluations, activePlan.id, { title: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className={labelCls}>侧栏倒计时短标签</label>
                                    <input
                                        className={inputCls}
                                        placeholder="如：月度考核（留空用标题）"
                                        value={activePlan.sidebarLabel ?? ''}
                                        onChange={e => onChange(patchPlan(evaluations, activePlan.id, { sidebarLabel: e.target.value }))}
                                    />
                                </div>
                            </div>

                            <div>
                                <label className={labelCls}>考核说明（弹窗内展示给玩家）</label>
                                <RichTextField
                                    multiline
                                    compact
                                    rows={2}
                                    inputClassName={inputCls}
                                    value={activePlan.description}
                                    onChange={val => onChange(patchPlan(evaluations, activePlan.id, { description: val }))}
                                />
                            </div>

                            <div>
                                <label className={labelCls}>临近提醒日志模板（支持 {'{title}'}、{'{days}'}）</label>
                                <input
                                    className={inputCls}
                                    placeholder="【考核提醒】距离「{title}」还有 {days} 天。"
                                    value={activePlan.reminderText ?? ''}
                                    onChange={e => onChange(patchPlan(evaluations, activePlan.id, { reminderText: e.target.value }))}
                                />
                            </div>
                        </SectionCard>

                        {/* 周期调度配置 */}
                        <SectionCard tone="trigger" title="触发周期与提醒" badge="周期" bodyClassName="p-5 space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                                <div>
                                    <label className={labelCls}>调度模式</label>
                                    <select
                                        className={inputCls}
                                        value={activePlan.schedule?.mode ?? 'RECURRING'}
                                        onChange={e => onChange(patchPlanSchedule(evaluations, activePlan.id, {
                                            mode: e.target.value as 'RECURRING' | 'FIXED_DAYS',
                                        }))}
                                    >
                                        <option value="RECURRING">周期循环 (RECURRING)</option>
                                        <option value="FIXED_DAYS">固定天数列表 (FIXED_DAYS)</option>
                                    </select>
                                </div>

                                {(activePlan.schedule?.mode ?? 'RECURRING') === 'RECURRING' ? (
                                    <>
                                        <div>
                                            <label className={labelCls}>首次触发天数（第 N 天）</label>
                                            <input
                                                type="number"
                                                min={1}
                                                className={inputCls}
                                                value={activePlan.schedule?.startDay ?? 30}
                                                onChange={e => onChange(patchPlanSchedule(evaluations, activePlan.id, {
                                                    startDay: Math.max(1, Math.round(Number(e.target.value) || 1)),
                                                }))}
                                            />
                                        </div>
                                        <div>
                                            <label className={labelCls}>周期间隔（天）</label>
                                            <input
                                                type="number"
                                                min={1}
                                                className={inputCls}
                                                value={activePlan.schedule?.intervalDays ?? 30}
                                                onChange={e => onChange(patchPlanSchedule(evaluations, activePlan.id, {
                                                    intervalDays: Math.max(1, Math.round(Number(e.target.value) || 1)),
                                                }))}
                                            />
                                        </div>
                                        <div>
                                            <label className={labelCls}>最多触发次数（0=不限）</label>
                                            <input
                                                type="number"
                                                min={0}
                                                className={inputCls}
                                                value={activePlan.schedule?.maxOccurrences ?? 0}
                                                onChange={e => onChange(patchPlanSchedule(evaluations, activePlan.id, {
                                                    maxOccurrences: Math.max(0, Math.round(Number(e.target.value) || 0)),
                                                }))}
                                            />
                                        </div>
                                    </>
                                ) : (
                                    <div className="md:col-span-3">
                                        <label className={labelCls}>触发天数列表（用逗号或空格分隔，如 15, 30, 60）</label>
                                        <input
                                            className={`${inputCls} font-mono`}
                                            value={(activePlan.schedule?.days ?? []).join(', ')}
                                            onChange={e => onChange(setFixedDaysFromText(evaluations, activePlan.id, e.target.value))}
                                        />
                                    </div>
                                )}
                            </div>

                            <div className="max-w-xs">
                                <label className={labelCls}>提前提醒天数（侧栏高亮 + 日志提示）</label>
                                <input
                                    type="number"
                                    min={0}
                                    className={inputCls}
                                    value={activePlan.schedule?.remindDaysBefore ?? 3}
                                    onChange={e => onChange(patchPlanSchedule(evaluations, activePlan.id, {
                                        remindDaysBefore: Math.max(0, Math.round(Number(e.target.value) || 0)),
                                    }))}
                                />
                            </div>
                        </SectionCard>

                        {/* 考核条目列表 */}
                        <SectionCard
                            tone="mission"
                            title={`考核指标 (${activePlan.criteria.length})`}
                            badge="指标"
                            subtitle="可自由组合玩家属性、单个角色、角色群体、flag 与剧情完成度"
                            bodyClassName="p-5 space-y-4"
                            actions={(
                                <button
                                    type="button"
                                    onClick={() => onChange(addCriterion(evaluations, activePlan.id, 'PLAYER_STAT'))}
                                    className="px-3 py-1.5 bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold rounded transition-colors"
                                >
                                    ＋ 添加考核指标
                                </button>
                            )}
                        >

                            {activePlan.criteria.length === 0 && (
                                <div className="p-4 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
                                    暂无考核指标，点击右上角添加
                                </div>
                            )}

                            <div className="space-y-3">
                                {activePlan.criteria.map((cr, idx) => (
                                    <div key={cr.id} className="border border-slate-200 rounded-lg p-4 bg-slate-50/70 space-y-3">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs font-mono text-slate-400">#{idx + 1}</span>
                                                <input
                                                    className="px-2 py-1 border border-slate-300 rounded bg-white text-sm font-bold text-slate-800 w-52"
                                                    value={cr.label}
                                                    placeholder="指标显示名称"
                                                    onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, { label: e.target.value }))}
                                                />
                                                <input
                                                    className="px-2 py-1 border border-slate-300 rounded bg-white text-xs font-mono text-slate-500 w-32"
                                                    value={cr.id}
                                                    placeholder="条目 id"
                                                    onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, { id: e.target.value }))}
                                                />
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <button type="button" onClick={() => onChange(moveCriterion(evaluations, activePlan.id, idx, -1))} disabled={idx === 0} className={`${btnSm} disabled:opacity-40`}>↑</button>
                                                <button type="button" onClick={() => onChange(moveCriterion(evaluations, activePlan.id, idx, 1))} disabled={idx === activePlan.criteria.length - 1} className={`${btnSm} disabled:opacity-40`}>↓</button>
                                                <button
                                                    type="button"
                                                    onClick={() => onChange(removeCriterion(evaluations, activePlan.id, cr.id))}
                                                    className="px-2 py-1 text-xs rounded border border-red-200 text-red-500 hover:bg-red-50"
                                                >
                                                    删除
                                                </button>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                                            <div>
                                                <label className={labelCls}>指标类型</label>
                                                <select
                                                    className={inputCls}
                                                    value={cr.type}
                                                    onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                        type: e.target.value as EvaluationCriterionType,
                                                    }))}
                                                >
                                                    {CRITERION_TYPE_OPTIONS.map(opt => (
                                                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                                                    ))}
                                                </select>
                                            </div>

                                            <div>
                                                <label className={labelCls}>通过权重分</label>
                                                <input
                                                    type="number"
                                                    min={0}
                                                    step={0.5}
                                                    className={inputCls}
                                                    value={cr.weight ?? 1}
                                                    onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                        weight: Math.max(0, Number(e.target.value) || 0),
                                                    }))}
                                                />
                                            </div>

                                            <div className="flex items-end pb-1.5">
                                                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        className="accent-rose-600"
                                                        checked={cr.required === true}
                                                        onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                            required: e.target.checked,
                                                        }))}
                                                    />
                                                    一票否决必过项
                                                </label>
                                            </div>
                                        </div>

                                        {/* 按类型分支配置 */}
                                        {cr.type === 'PLAYER_STAT' && (
                                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-white p-3 rounded border border-slate-200">
                                                <div>
                                                    <label className={labelCls}>玩家属性字段</label>
                                                    <input
                                                        list={`eval-player-stats-${cr.id}`}
                                                        className={`${inputCls} font-mono`}
                                                        value={cr.stat ?? ''}
                                                        placeholder="选择或手输字段名"
                                                        onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                            target: 'PLAYER',
                                                            stat: e.target.value,
                                                        }))}
                                                    />
                                                    <datalist id={`eval-player-stats-${cr.id}`}>
                                                        {playerStatOptions.map(s => (
                                                            <option key={s.key} value={s.key}>{s.label}</option>
                                                        ))}
                                                    </datalist>
                                                </div>
                                                <div>
                                                    <label className={labelCls}>比较方式</label>
                                                    <select
                                                        className={inputCls}
                                                        value={cr.comparison ?? 'gte'}
                                                        onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                            comparison: e.target.value as ComparisonOp,
                                                        }))}
                                                    >
                                                        {COMPARISONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className={labelCls}>目标数值</label>
                                                    <input
                                                        type="number"
                                                        className={inputCls}
                                                        value={cr.value ?? 0}
                                                        onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                            value: Number(e.target.value) || 0,
                                                        }))}
                                                    />
                                                </div>
                                            </div>
                                        )}

                                        {cr.type === 'CHAR_STAT' && (
                                            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-white p-3 rounded border border-slate-200">
                                                <div>
                                                    <label className={labelCls}>目标角色</label>
                                                    <select
                                                        className={inputCls}
                                                        value={cr.target ?? ''}
                                                        onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                            target: e.target.value,
                                                        }))}
                                                    >
                                                        <option value="">-- 选择角色 --</option>
                                                        {characters.map(c => <option key={c.id} value={c.id}>{c.name} ({c.id})</option>)}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className={labelCls}>角色属性字段</label>
                                                    <input
                                                        list={`eval-char-stats-${cr.id}`}
                                                        className={`${inputCls} font-mono`}
                                                        value={cr.stat ?? ''}
                                                        placeholder="选择或手输字段名"
                                                        onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                            stat: e.target.value,
                                                        }))}
                                                    />
                                                    <datalist id={`eval-char-stats-${cr.id}`}>
                                                        {charStatOptions.map(s => (
                                                            <option key={s.key} value={s.key}>{s.label}</option>
                                                        ))}
                                                    </datalist>
                                                </div>
                                                <div>
                                                    <label className={labelCls}>比较方式</label>
                                                    <select
                                                        className={inputCls}
                                                        value={cr.comparison ?? 'lte'}
                                                        onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                            comparison: e.target.value as ComparisonOp,
                                                        }))}
                                                    >
                                                        {COMPARISONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className={labelCls}>目标数值</label>
                                                    <input
                                                        type="number"
                                                        className={inputCls}
                                                        value={cr.value ?? 0}
                                                        onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                            value: Number(e.target.value) || 0,
                                                        }))}
                                                    />
                                                </div>
                                            </div>
                                        )}

                                        {cr.type === 'GROUP_STAT' && (
                                            <div className="space-y-3 bg-white p-3 rounded border border-slate-200">
                                                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                                                    <div>
                                                        <label className={labelCls}>聚合方式</label>
                                                        <select
                                                            className={inputCls}
                                                            value={cr.aggregate ?? 'ALL'}
                                                            onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                                aggregate: e.target.value as EvaluationGroupAggregate,
                                                            }))}
                                                        >
                                                            {AGGREGATE_OPTIONS.map(opt => (
                                                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                                                            ))}
                                                        </select>
                                                    </div>
                                                    {(cr.aggregate ?? 'ALL') !== 'COUNT' && (
                                                        <div>
                                                            <label className={labelCls}>统计字段</label>
                                                            <input
                                                                list={`eval-group-stats-${cr.id}`}
                                                                className={`${inputCls} font-mono`}
                                                                value={cr.stat ?? ''}
                                                                placeholder="选择或手输字段名"
                                                                onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                                    stat: e.target.value,
                                                                }))}
                                                            />
                                                            <datalist id={`eval-group-stats-${cr.id}`}>
                                                                {charStatOptions.map(s => (
                                                                    <option key={s.key} value={s.key}>{s.label}</option>
                                                                ))}
                                                            </datalist>
                                                        </div>
                                                    )}
                                                    <div>
                                                        <label className={labelCls}>比较方式</label>
                                                        <select
                                                            className={inputCls}
                                                            value={cr.comparison ?? 'lt'}
                                                            onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                                comparison: e.target.value as ComparisonOp,
                                                            }))}
                                                        >
                                                            {COMPARISONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                                                        </select>
                                                    </div>
                                                    <div>
                                                        <label className={labelCls}>目标数值</label>
                                                        <input
                                                            type="number"
                                                            className={inputCls}
                                                            value={cr.value ?? 0}
                                                            onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                                value: Number(e.target.value) || 0,
                                                            }))}
                                                        />
                                                    </div>
                                                </div>

                                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                                                    <div>
                                                        <label className={labelCls}>职阶筛选</label>
                                                        <select
                                                            className={inputCls}
                                                            value={cr.filter?.characterClass ?? ''}
                                                            onChange={e => onChange(patchCriterionFilter(evaluations, activePlan.id, cr.id, {
                                                                characterClass: e.target.value || undefined,
                                                            }))}
                                                        >
                                                            <option value="">不限职阶</option>
                                                            {CLASS_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
                                                        </select>
                                                    </div>
                                                    <div>
                                                        <label className={labelCls}>阵营筛选</label>
                                                        <select
                                                            className={inputCls}
                                                            value={cr.filter?.affiliation ?? ''}
                                                            onChange={e => onChange(patchCriterionFilter(evaluations, activePlan.id, cr.id, {
                                                                affiliation: e.target.value || undefined,
                                                            }))}
                                                        >
                                                            <option value="">不限阵营</option>
                                                            {AFFILIATION_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
                                                        </select>
                                                    </div>
                                                    <div className="flex items-end pb-1.5">
                                                        <label className="flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer">
                                                            <input
                                                                type="checkbox"
                                                                className="accent-indigo-600"
                                                                checked={cr.filter?.unlockedOnly === true}
                                                                onChange={e => onChange(patchCriterionFilter(evaluations, activePlan.id, cr.id, {
                                                                    unlockedOnly: e.target.checked,
                                                                }))}
                                                            />
                                                            仅统计当前已解锁角色
                                                        </label>
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {cr.type === 'FLAG' && (
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-white p-3 rounded border border-slate-200">
                                                <div>
                                                    <label className={labelCls}>剧情标记名 (flagName)</label>
                                                    <FlagInput
                                                        value={cr.flagName ?? ''}
                                                        knownFlags={knownFlags}
                                                        placeholder="如: met_julian"
                                                        className={`${inputCls} font-mono flex-1 min-w-[140px]`}
                                                        onChange={val => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                            flagName: val,
                                                        }))}
                                                    />
                                                </div>
                                                <div>
                                                    <label className={labelCls}>期望值</label>
                                                    <select
                                                        className={inputCls}
                                                        value={cr.flagValue === false ? 'false' : 'true'}
                                                        onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                            flagValue: e.target.value === 'true',
                                                        }))}
                                                    >
                                                        <option value="true">为真 (true / 已达成)</option>
                                                        <option value="false">为假 (false / 未达成)</option>
                                                    </select>
                                                </div>
                                            </div>
                                        )}

                                        {cr.type === 'EVENT_COMPLETED' && (
                                            <div className="bg-white p-3 rounded border border-slate-200">
                                                <label className={labelCls}>要求完成的事件</label>
                                                <select
                                                    className={inputCls}
                                                    value={cr.eventId ?? ''}
                                                    onChange={e => onChange(patchCriterion(evaluations, activePlan.id, cr.id, {
                                                        eventId: e.target.value,
                                                    }))}
                                                >
                                                    <option value="">-- 选择剧情事件 --</option>
                                                    {events.map(ev => <option key={ev.id} value={ev.id}>{ev.title} ({ev.id})</option>)}
                                                </select>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </SectionCard>

                        {/* 评级档位与奖惩 */}
                        <SectionCard
                            tone="reward"
                            title={`评级档位与结算奖惩 (${activePlan.tiers.length})`}
                            badge="结算"
                            subtitle="按从高到低顺序匹配首个满足门槛的档位；建议保留一条兜底档位（minScore=0, minPassed=0）"
                            bodyClassName="p-5 space-y-4"
                            actions={(
                                <button
                                    type="button"
                                    onClick={() => onChange(addTier(evaluations, activePlan.id))}
                                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded transition-colors"
                                >
                                    ＋ 添加评级档位
                                </button>
                            )}
                        >

                            <div className="space-y-4">
                                {activePlan.tiers.map((tier, idx) => {
                                    const flagKeyDraft = flagDrafts[`${activePlan.id}:${tier.id}`] ?? '';
                                    return (
                                        <div key={tier.id} className="border border-slate-200 rounded-lg p-4 bg-slate-50/70 space-y-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-xs font-mono text-slate-400">优先级 #{idx + 1}</span>
                                                    <input
                                                        className="px-2 py-1 border border-slate-300 rounded bg-white text-sm font-bold text-slate-800 w-44"
                                                        value={tier.label}
                                                        placeholder="档位显示名称"
                                                        onChange={e => onChange(patchTier(evaluations, activePlan.id, tier.id, { label: e.target.value }))}
                                                    />
                                                    <input
                                                        className="px-2 py-1 border border-slate-300 rounded bg-white text-xs font-mono text-slate-500 w-24"
                                                        value={tier.id}
                                                        placeholder="档位 ID"
                                                        onChange={e => onChange(patchTier(evaluations, activePlan.id, tier.id, { id: e.target.value }))}
                                                    />
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <button type="button" onClick={() => onChange(moveTier(evaluations, activePlan.id, idx, -1))} disabled={idx === 0} className={`${btnSm} disabled:opacity-40`}>↑</button>
                                                    <button type="button" onClick={() => onChange(moveTier(evaluations, activePlan.id, idx, 1))} disabled={idx === activePlan.tiers.length - 1} className={`${btnSm} disabled:opacity-40`}>↓</button>
                                                    <button
                                                        type="button"
                                                        disabled={activePlan.tiers.length <= 1}
                                                        onClick={() => onChange(removeTier(evaluations, activePlan.id, tier.id))}
                                                        className="px-2 py-1 text-xs rounded border border-red-200 text-red-500 hover:bg-red-50 disabled:opacity-40"
                                                    >
                                                        删除
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                                                <div>
                                                    <label className={labelCls}>视觉色调</label>
                                                    <select
                                                        className={inputCls}
                                                        value={tier.tone ?? 'slate'}
                                                        onChange={e => onChange(patchTier(evaluations, activePlan.id, tier.id, {
                                                            tone: e.target.value as NonNullable<typeof tier.tone>,
                                                        }))}
                                                    >
                                                        {TIER_TONES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className={labelCls}>最低权重得分 (minScore)</label>
                                                    <input
                                                        type="number"
                                                        step={0.5}
                                                        className={inputCls}
                                                        value={tier.minScore ?? 0}
                                                        onChange={e => onChange(patchTier(evaluations, activePlan.id, tier.id, {
                                                            minScore: Number(e.target.value) || 0,
                                                        }))}
                                                    />
                                                </div>
                                                <div>
                                                    <label className={labelCls}>最少达标项数 (minPassed)</label>
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        className={inputCls}
                                                        value={tier.minPassed ?? 0}
                                                        onChange={e => onChange(patchTier(evaluations, activePlan.id, tier.id, {
                                                            minPassed: Math.max(0, Math.round(Number(e.target.value) || 0)),
                                                        }))}
                                                    />
                                                </div>
                                                <div className="flex items-end pb-1.5">
                                                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                                                        <input
                                                            type="checkbox"
                                                            className="accent-indigo-600"
                                                            checked={tier.requireAllRequired ?? true}
                                                            onChange={e => onChange(patchTier(evaluations, activePlan.id, tier.id, {
                                                                requireAllRequired: e.target.checked,
                                                            }))}
                                                        />
                                                        要求一票否决项全过
                                                    </label>
                                                </div>
                                            </div>

                                            <div>
                                                <label className={labelCls}>评语文案</label>
                                                <RichTextField
                                                    multiline
                                                    compact
                                                    rows={2}
                                                    inputClassName={inputCls}
                                                    value={tier.summary}
                                                    onChange={val => onChange(patchTier(evaluations, activePlan.id, tier.id, { summary: val }))}
                                                />
                                            </div>

                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                <div>
                                                    <label className={labelCls}>晋升/调整玩家等级 (setRank，留空不改)</label>
                                                    <select
                                                        className={inputCls}
                                                        value={tier.setRank ?? ''}
                                                        onChange={e => onChange(patchTier(evaluations, activePlan.id, tier.id, {
                                                            setRank: (e.target.value || undefined) as typeof tier.setRank,
                                                        }))}
                                                    >
                                                        <option value="">不变</option>
                                                        {(['S', 'A', 'B', 'C'] as const).map(r => (
                                                            <option key={r} value={r}>调整为 {r} 级</option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className={labelCls}>结算确认后触发后续事件 (nextEventId)</label>
                                                    <div className="flex items-center gap-1.5">
                                                        <select
                                                            className={`${inputCls} flex-1`}
                                                            value={tier.nextEventId ?? ''}
                                                            onChange={e => onChange(patchTier(evaluations, activePlan.id, tier.id, {
                                                                nextEventId: e.target.value || null,
                                                            }))}
                                                        >
                                                            <option value="">不触发后续事件</option>
                                                            {events.map(ev => <option key={ev.id} value={ev.id}>{ev.title} ({ev.id})</option>)}
                                                        </select>
                                                        {tier.nextEventId && onJumpToEvent && (
                                                            <button
                                                                type="button"
                                                                onClick={() => onJumpToEvent(tier.nextEventId!)}
                                                                className="text-xs px-2.5 py-1.5 rounded border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 shrink-0"
                                                                title="跳转到该后续剧情"
                                                            >
                                                                跳转 ↗
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* 数值奖惩 */}
                                            <div className="bg-white p-3 rounded border border-slate-200 space-y-2">
                                                <div className="flex items-center justify-between">
                                                    <span className="text-xs font-bold text-slate-600">数值奖惩 ({(tier.changes ?? []).length})</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => onChange(addTierChange(evaluations, activePlan.id, tier.id))}
                                                        className={btnSm}
                                                    >
                                                        ＋ 添加数值变动
                                                    </button>
                                                </div>
                                                {(tier.changes ?? []).map((ch, chi) => {
                                                    const isPlayer = ch.target === 'PLAYER';
                                                    const statChoices = isPlayer ? playerStatOptions : charStatOptions;
                                                    return (
                                                        <div key={chi} className="grid grid-cols-12 gap-2 items-center">
                                                            <select
                                                                className={`${inputCls} col-span-4`}
                                                                value={ch.target}
                                                                onChange={e => onChange(patchTierChange(evaluations, activePlan.id, tier.id, chi, {
                                                                    target: e.target.value as 'PLAYER' | CharacterId,
                                                                    stat: e.target.value === 'PLAYER' ? 'merit' : 'craving',
                                                                }))}
                                                            >
                                                                <option value="PLAYER">玩家 (PLAYER)</option>
                                                                {characters.map(c => <option key={c.id} value={c.id}>{c.name} ({c.id})</option>)}
                                                            </select>
                                                            <input
                                                                list={`tier-stat-${tier.id}-${chi}`}
                                                                className={`${inputCls} col-span-4 font-mono`}
                                                                value={ch.stat}
                                                                onChange={e => onChange(patchTierChange(evaluations, activePlan.id, tier.id, chi, {
                                                                    stat: e.target.value as StatChange['stat'],
                                                                }))}
                                                            />
                                                            <datalist id={`tier-stat-${tier.id}-${chi}`}>
                                                                {statChoices.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                                                            </datalist>
                                                            <input
                                                                type="number"
                                                                className={`${inputCls} col-span-3`}
                                                                value={ch.value}
                                                                onChange={e => onChange(patchTierChange(evaluations, activePlan.id, tier.id, chi, {
                                                                    value: Number(e.target.value) || 0,
                                                                }))}
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => onChange(removeTierChange(evaluations, activePlan.id, tier.id, chi))}
                                                                className="col-span-1 text-xs text-red-500 hover:text-red-700 font-bold"
                                                                aria-label="删除数值变动"
                                                            >
                                                                ✕
                                                            </button>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {/* setFlags */}
                                            <div className="bg-white p-3 rounded border border-slate-200 space-y-2">
                                                <div className="text-xs font-bold text-slate-600">写入剧情标记 (setFlags)</div>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {Object.entries(tier.setFlags ?? {}).map(([fk, fv]) => (
                                                        <span key={fk} className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono bg-indigo-50 border border-indigo-200 rounded text-indigo-800">
                                                            {fk}={String(fv)}
                                                            <button
                                                                type="button"
                                                                onClick={() => onChange(removeTierFlag(evaluations, activePlan.id, tier.id, fk))}
                                                                className="text-red-500 hover:text-red-700 ml-1"
                                                                aria-label={`移除标记 ${fk}`}
                                                            >
                                                                ✕
                                                            </button>
                                                        </span>
                                                    ))}
                                                </div>
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <FlagInput
                                                        value={flagKeyDraft}
                                                        knownFlags={knownFlags}
                                                        placeholder="输入新 flag 名，如 eval_passed"
                                                        className={`${inputCls} font-mono flex-1 min-w-[160px]`}
                                                        onChange={val => setFlagDrafts(prev => ({
                                                            ...prev,
                                                            [`${activePlan.id}:${tier.id}`]: val,
                                                        }))}
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            if (!flagKeyDraft.trim()) return;
                                                            onChange(setTierFlag(evaluations, activePlan.id, tier.id, flagKeyDraft, true));
                                                            setFlagDrafts(prev => ({ ...prev, [`${activePlan.id}:${tier.id}`]: '' }));
                                                        }}
                                                        className={btnSm}
                                                    >
                                                        设为 true
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            if (!flagKeyDraft.trim()) return;
                                                            onChange(setTierFlag(evaluations, activePlan.id, tier.id, flagKeyDraft, false));
                                                            setFlagDrafts(prev => ({ ...prev, [`${activePlan.id}:${tier.id}`]: '' }));
                                                        }}
                                                        className={btnSm}
                                                    >
                                                        设为 false
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </SectionCard>
                    </>
                )}
            </main>
        </div>
    );
};
