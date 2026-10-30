// ============================================================
// editor/AppearancePanel.tsx — 角色行动逻辑（作息表）卡片
//
// 一条规则 =「满足这些条件时，他在○○」。想写「他不在」，就勾「不在场」。
// 多条同时命中时：**条件写得越具体越优先；一样具体则列表靠后的赢** ——
// 所以「剧情推进后」这类更特殊的规则要放最下面，↑↓ 就是这个裁决手段。
//
// 数据落在 calendar.json 的 schedules 里（**不挂 Character**）：characters 整份
// 进存档、读档时存档压过内容，挂上去的话这里改的作息会被老档静默覆盖。
//
// 【防看晕的核心手段】每条规则**只显示已启用的条件行**，没启用的收在
// 卡片底部的「＋ 添加条件」下拉里。空条件不占位。
//
// 【更新逻辑全部走 editor/appearanceForm.ts】表单里不自己拼对象 ——
// 逐字段重建会把「编辑器还没建模」的字段在保存时静默抹掉，
// 那条铁律由 scripts/verify-appearance.mjs 盯着。
// ============================================================

import React, { useMemo, useState } from 'react';
import { AppearanceRule, AppearanceWhen, CalendarData, LocationId, Weekday } from '../types';
import {
    AppearanceScheduleMap, AppearanceLookups, AppearanceClock,
    patchRuleFields, appendRule, removeRuleAt, duplicateRuleAt, moveRule,
    patchWhenFields, clearWhenKey, clearWhen, setRuleAbsent, setRuleLocation,
    whenChipsOf, addableWhenKeys, ruleSummaryOf, previewAppearance, specificityOf,
    WEEKDAY_OPTIONS,
} from './appearanceForm';

interface Props {
    characterId: string;
    characterName: string;
    defaultLocationId: LocationId | null;
    schedules: AppearanceScheduleMap;
    calendar: CalendarData;
    locations: { id: LocationId; name: string }[];
    events: { id: string; title: string }[];
    /** 沙盒时钟（第几天 / 几点 / flag / 已完成剧情） */
    clock: AppearanceClock;
    knownFlags: string[];
    onChange: (next: AppearanceScheduleMap) => void;
}

const cardClass = 'bg-white border border-slate-200 rounded-lg p-4 space-y-3';
const sectionTitleClass = 'text-xs font-bold text-slate-400 uppercase tracking-widest mb-2';
const labelClass = 'block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5';
const inputClass = 'w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300';
const selectClass = inputClass;
const addBtnClass = 'text-xs px-2 py-1 rounded border border-dashed border-slate-300 text-slate-500 hover:border-indigo-400 hover:text-indigo-600';
const iconBtn = 'text-xs px-2 py-1 rounded border border-slate-200 text-slate-500 hover:bg-slate-100 disabled:opacity-30';

const WHEN_KEY_LABELS: Record<string, string> = {
    fromHour: '时间段',
    weekdays: '曜日',
    season: '季节',
    festivalId: '节日',
    eventsCompleted: '已完成剧情',
    flags: '剧情标记',
    minDay: '从第 N 天起',
};

const emptyRule = (defaultLocationId: LocationId | null): AppearanceRule => ({
    locationId: defaultLocationId ?? undefined,
    when: { fromHour: 8, toHour: 18 },
});

export const AppearancePanel: React.FC<Props> = ({
    characterId, characterName, defaultLocationId, schedules, calendar,
    locations, events, clock, knownFlags, onChange,
}) => {
    const rules = useMemo(
        () => (Array.isArray(schedules[characterId]) ? schedules[characterId] : []),
        [schedules, characterId]);
    const [addingFor, setAddingFor] = useState<number | null>(null);

    const lookups = useMemo<AppearanceLookups>(() => ({
        locationName: id => locations.find(l => l.id === id)?.name ?? id,
        seasonName: id => calendar.seasons?.find(s => s.id === id)?.name ?? id,
        festivalName: id => calendar.festivals?.find(f => f.id === id)?.name ?? id,
        eventTitle: id => events.find(e => e.id === id)?.title ?? id,
    }), [locations, events, calendar]);

    const preview = useMemo(
        () => previewAppearance(characterId, defaultLocationId, clock, calendar, lookups),
        [characterId, defaultLocationId, clock, calendar, lookups]);

    const patchRule = (i: number, p: Partial<AppearanceRule>) =>
        onChange(patchRuleFields(schedules, characterId, i, p));
    const patchWhen = (i: number, p: Partial<AppearanceWhen>) =>
        onChange(patchWhenFields(schedules, characterId, i, p));

    const addDim = (i: number, key: keyof AppearanceWhen) => {
        const seed: Partial<AppearanceWhen> =
            key === 'fromHour' ? { fromHour: 8, toHour: 18 }
                : key === 'weekdays' ? { weekdays: [0, 1, 2, 3, 4] as Weekday[] }
                    : key === 'season' ? { season: calendar.seasons?.[0]?.id ?? '' }
                        : key === 'festivalId' ? { festivalId: calendar.festivals?.[0]?.id ?? '' }
                            : key === 'eventsCompleted' ? { eventsCompleted: [] }
                                : key === 'flags' ? { flags: {} }
                                    : { minDay: 1 };
        patchWhen(i, seed);
        setAddingFor(null);
    };

    const defaultName = defaultLocationId
        ? (locations.find(l => l.id === defaultLocationId)?.name ?? defaultLocationId)
        : '（档案里没写默认位置）';

    return (
        <div className={cardClass}>
            <div className={sectionTitleClass}>行动逻辑（作息表）</div>

            {/* 1. 默认行为必须先讲清楚 —— 没配规则时行为不变，这是最重要的一行 */}
            <div className="bg-slate-50 border border-slate-200 rounded px-3 py-2 text-xs text-slate-600 leading-relaxed">
                没配任何规则时，<b>{characterName}</b> 会在：【{defaultName}】
                <span className="text-slate-400">（和现在完全一样，不会因为配了作息就消失）</span>
            </div>

            {/* 半成品阶段的诚实告知：规则现在只活在编辑器里，配完别以为坏了 */}
            <div className="bg-amber-50 border border-amber-200 rounded px-3 py-2 text-xs text-amber-700 leading-relaxed">
                当前作息规则<b>尚未在游戏内生效</b>，仅用于编辑器配置与下方沙盒预览。
            </div>

            {/* 5. 实时预览 */}
            <div className={`rounded px-3 py-2 text-xs leading-relaxed border ${preview.ok
                ? 'bg-green-50 border-green-200 text-green-700'
                : 'bg-amber-50 border-amber-200 text-amber-700'}`}>
                按沙盒时间（{preview.header}）→ <b>{preview.text}</b>
                <div className="text-[10px] opacity-70 mt-0.5">
                    {preview.source === 'rule'
                        ? `命中第 ${preview.ruleIndex + 1} 条规则`
                        : '没有规则命中（走的是上面的默认位置）'}
                </div>
            </div>

            {/* 2. 规则列表 */}
            <div className="space-y-2">
                {rules.length === 0 && (
                    <div className="text-xs text-slate-400 py-2">
                        还没有任何规则 —— 他现在就是一直待在默认位置。
                    </div>
                )}
                {rules.map((rule, i) => {
                    const chips = whenChipsOf(rule.when, lookups);
                    const addable = addableWhenKeys(rule.when);
                    const hit = preview.ruleIndex === i;
                    return (
                        <div key={i}
                            className={`rounded-lg border p-3 space-y-2 ${hit
                                ? 'border-green-400 bg-green-50/40'
                                : 'border-slate-200 bg-white'}`}>
                            {/* 卡片头：序号 + 特异度 + 四个操作 */}
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-slate-500">规则 {i + 1}</span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500"
                                    title="填了几个条件。多条同时命中时，数字大的赢；一样大则靠后的赢">
                                    具体度 {specificityOf(rule)}
                                </span>
                                {hit && <span className="text-[10px] text-green-600 font-bold">◀ 当前命中</span>}
                                <div className="ml-auto flex gap-1">
                                    <button className={iconBtn} title="上移（越靠后越优先）"
                                        disabled={i === 0}
                                        onClick={() => onChange(moveRule(schedules, characterId, i, -1))}>↑</button>
                                    <button className={iconBtn} title="下移（越靠后越优先）"
                                        disabled={i === rules.length - 1}
                                        onClick={() => onChange(moveRule(schedules, characterId, i, 1))}>↓</button>
                                    <button className={iconBtn} title="复制这条"
                                        onClick={() => onChange(duplicateRuleAt(schedules, characterId, i))}>复制</button>
                                    <button className={`${iconBtn} text-red-500 border-red-200`} title="删除这条"
                                        onClick={() => onChange(removeRuleAt(schedules, characterId, i))}>删除</button>
                                </div>
                            </div>

                            {/* 他在哪 / 他不在场 */}
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className={labelClass}>他在哪</label>
                                    <select className={selectClass}
                                        value={rule.absent === true ? '' : (rule.locationId ?? '')}
                                        disabled={rule.absent === true}
                                        onChange={e => onChange(
                                            setRuleLocation(schedules, characterId, i, e.target.value as LocationId))}>
                                        <option value="">（没填）</option>
                                        {locations.map(l => (
                                            <option key={l.id} value={l.id}>{l.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="flex items-end pb-1.5">
                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input type="checkbox" className="w-4 h-4 accent-indigo-600"
                                            checked={rule.absent === true}
                                            onChange={e => onChange(
                                                setRuleAbsent(schedules, characterId, i, e.target.checked))} />
                                        <span className="text-xs text-slate-600">
                                            不在场（勾上 = 这段时间他不在任何地点）
                                        </span>
                                    </label>
                                </div>
                            </div>

                            <div>
                                <label className={labelClass}>备注（给自己看的，如「工作日夜间值班」）</label>
                                <input className={inputClass} value={rule.label ?? ''} placeholder="可选"
                                    onChange={e => patchRule(i, { label: e.target.value })} />
                            </div>

                            {/* 3. 只显示已启用的条件行 */}
                            <div>
                                <div className={labelClass}>满足这些条件时生效</div>
                                {chips.length === 0 && (
                                    <div className="text-xs text-slate-400 mb-2">
                                        任何时候（没写条件 = 常驻命中，但具体度最低，会被更具体的规则盖掉）
                                    </div>
                                )}
                                <div className="space-y-2">
                                    {chips.map(c => (
                                        <div key={String(c.key)} className="flex items-center gap-2">
                                            <span className="flex-1 text-xs text-slate-700">{c.label}</span>
                                            <button className="text-[10px] text-slate-400 hover:text-red-500"
                                                title="去掉这个条件"
                                                onClick={() => onChange(
                                                    clearWhenKey(schedules, characterId, i, c.key))}>×</button>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* 各维度的编辑器（只为已启用维度渲染） */}
                            {rule.when && (
                                <div className="border-t border-slate-100 pt-2 space-y-2">
                                    {(rule.when.fromHour !== undefined || rule.when.toHour !== undefined) && (
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs text-slate-500 w-16">时间段</span>
                                            <input type="number" min={0} max={23} className={inputClass + ' w-20'}
                                                value={rule.when.fromHour ?? 0}
                                                onChange={e => patchWhen(i, { fromHour: Number(e.target.value) })} />
                                            <span className="text-xs text-slate-400">点 到</span>
                                            <input type="number" min={0} max={24} className={inputClass + ' w-20'}
                                                value={rule.when.toHour ?? 24}
                                                onChange={e => patchWhen(i, { toHour: Number(e.target.value) })} />
                                            <span className="text-[10px] text-slate-400">
                                                点（起点 &gt; 终点表示跨夜，如 22→2）
                                            </span>
                                        </div>
                                    )}
                                    {rule.when.weekdays !== undefined && (
                                        <div className="flex items-start gap-2">
                                            <span className="text-xs text-slate-500 w-16 pt-1.5">曜日</span>
                                            <div className="flex flex-wrap gap-1 flex-1">
                                                <button className={addBtnClass}
                                                    onClick={() => patchWhen(i, { weekdays: [0, 1, 2, 3, 4] })}>工作日</button>
                                                <button className={addBtnClass}
                                                    onClick={() => patchWhen(i, { weekdays: [5, 6] })}>休沐日</button>
                                                {WEEKDAY_OPTIONS.map(o => {
                                                    const on = (rule.when?.weekdays ?? []).includes(o.value);
                                                    return (
                                                        <button key={o.value}
                                                            className={`text-xs px-2 py-1 rounded border ${on
                                                                ? 'bg-indigo-600 text-white border-indigo-600'
                                                                : 'border-slate-200 text-slate-500 hover:border-indigo-300'}`}
                                                            onClick={() => patchWhen(i, {
                                                                weekdays: on
                                                                    ? (rule.when?.weekdays ?? []).filter(d => d !== o.value)
                                                                    : [...(rule.when?.weekdays ?? []), o.value].sort(),
                                                            })}>{o.label}</button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                    {rule.when.season !== undefined && (
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs text-slate-500 w-16">季节</span>
                                            <select className={selectClass} value={rule.when.season}
                                                onChange={e => patchWhen(i, { season: e.target.value })}>
                                                {(calendar.seasons ?? []).map(s => (
                                                    <option key={s.id} value={s.id}>{s.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                    {rule.when.festivalId !== undefined && (
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs text-slate-500 w-16">节日</span>
                                            <select className={selectClass} value={rule.when.festivalId}
                                                onChange={e => patchWhen(i, { festivalId: e.target.value })}>
                                                {(calendar.festivals ?? []).map(f => (
                                                    <option key={f.id} value={f.id}>{f.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                    {rule.when.eventsCompleted !== undefined && (
                                        <div className="flex items-start gap-2">
                                            <span className="text-xs text-slate-500 w-16 pt-1">已完成</span>
                                            <div className="flex flex-wrap gap-1 flex-1">
                                                {events.map(ev => {
                                                    const on = (rule.when?.eventsCompleted ?? []).includes(ev.id);
                                                    return (
                                                        <button key={ev.id}
                                                            className={`text-xs px-2 py-1 rounded border ${on
                                                                ? 'bg-indigo-600 text-white border-indigo-600'
                                                                : 'border-slate-200 text-slate-500 hover:border-indigo-300'}`}
                                                            onClick={() => patchWhen(i, {
                                                                eventsCompleted: on
                                                                    ? (rule.when?.eventsCompleted ?? []).filter(x => x !== ev.id)
                                                                    : [...(rule.when?.eventsCompleted ?? []), ev.id],
                                                            })}>{ev.title}</button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                    {rule.when.flags !== undefined && (
                                        <div className="flex items-start gap-2">
                                            <span className="text-xs text-slate-500 w-16 pt-1">标记</span>
                                            <div className="flex flex-wrap gap-2 flex-1">
                                                {knownFlags.map(f => {
                                                    const cur = rule.when?.flags?.[f];
                                                    const on = cur !== undefined;
                                                    return (
                                                        <button key={f}
                                                            className={`text-[10px] font-mono px-2 py-1 rounded border ${on
                                                                ? (cur ? 'bg-green-100 text-green-700 border-green-300'
                                                                    : 'bg-red-100 text-red-600 border-red-300')
                                                                : 'border-slate-200 text-slate-400'}`}
                                                            title="点一下循环：不检查 → 需要为开 → 需要为关"
                                                            onClick={() => {
                                                                const next = { ...(rule.when?.flags ?? {}) };
                                                                if (cur === undefined) next[f] = true;
                                                                else if (cur === true) next[f] = false;
                                                                else delete next[f];
                                                                patchWhen(i, { flags: next });
                                                            }}>{f}{on ? (cur ? '=开' : '=关') : ''}</button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                    {rule.when.minDay !== undefined && (
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs text-slate-500 w-16">起始天</span>
                                            <input type="number" min={1} className={inputClass + ' w-24'}
                                                value={rule.when.minDay}
                                                onChange={e => patchWhen(i, { minDay: Number(e.target.value) })} />
                                            <span className="text-[10px] text-slate-400">第几天起生效</span>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* ＋ 添加条件：未启用的维度收在这里，不占位 */}
                            <div className="flex items-center gap-2 pt-1">
                                {addable.length > 0 && (
                                    addingFor === i ? (
                                        <div className="flex flex-wrap gap-1">
                                            {addable.map(k => (
                                                <button key={String(k)} className={addBtnClass}
                                                    onClick={() => addDim(i, k)}>{WHEN_KEY_LABELS[String(k)] ?? String(k)}</button>
                                            ))}
                                            <button className="text-[10px] text-slate-400" onClick={() => setAddingFor(null)}>取消</button>
                                        </div>
                                    ) : (
                                        <button className={addBtnClass} onClick={() => setAddingFor(i)}>
                                            ＋ 添加条件
                                        </button>
                                    )
                                )}
                                {rule.when && (
                                    <button className="text-[10px] text-slate-400 hover:text-red-500"
                                        title="清空全部条件（变成常驻命中）"
                                        onClick={() => onChange(clearWhen(schedules, characterId, i))}>
                                        清空条件
                                    </button>
                                )}
                                <span className="ml-auto text-[10px] text-slate-400 truncate max-w-[45%]"
                                    title={ruleSummaryOf(rule, lookups)}>
                                    {ruleSummaryOf(rule, lookups)}
                                </span>
                            </div>
                        </div>
                    );
                })}
            </div>

            <button className="w-full py-2 rounded border border-dashed border-indigo-300 text-indigo-600 text-sm font-bold hover:bg-indigo-50"
                onClick={() => onChange(appendRule(schedules, characterId, emptyRule(defaultLocationId)))}>
                ＋ 添加一条规则
            </button>

            <div className="text-[10px] text-slate-400 leading-relaxed">
                多条同时命中时：<b>条件写得越具体越优先</b>；一样具体则<b>列表靠后的赢</b>。
                所以「剧情推进之后才出现」这类规则要放最下面 —— 用卡片右上角的 ↑ ↓ 调整顺序。
                时间段的「起点 &gt; 终点」表示跨夜，比如 22 → 2 就是晚上 10 点到凌晨 2 点。
            </div>
        </div>
    );
};
