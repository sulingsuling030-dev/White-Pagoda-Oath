// ============================================================
// editor/EventList.tsx — 剧情事件列表（左栏）
//
// 分组 = 角色线（由 characterId 自动推导，NONE → 世界线）
// 支持搜索、阶段筛选、触发方式筛选、问题/任务关联筛选；
// 组标题可点击折叠，折叠状态记在 localStorage。
// ============================================================

import React, { useState, useEffect, useMemo } from 'react';
import { GameEvent, Character, CharacterId, MissionsData } from '../types';
import { routeKeyOf, STAGES, stageMeta, ValidationIssue } from './model';
import {
    collectMissionLinkedEventIds,
    EventFocusFilter,
    EventTriggerFilter,
    filterEvents,
} from './editorHelpers';

interface Props {
    events: GameEvent[];
    characters: Character[];
    missions?: MissionsData;
    selectedId: string | null;
    issues: ValidationIssue[];
    onSelect: (id: string) => void;
    onCreate: (characterId?: CharacterId) => void;
}

const COLLAPSE_KEY = 'WT_EDITOR_COLLAPSE_V1';

const TRIGGER_BADGE: Record<string, { label: string; className: string }> = {
    ACTION: { label: '行动', className: 'bg-sky-100 text-sky-700 border-sky-200' },
    THRESHOLD: { label: '阈值', className: 'bg-amber-100 text-amber-700 border-amber-200' },
    ENTER: { label: '进入', className: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
    NONE: { label: '后续', className: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const TRIGGER_FILTERS: { value: EventTriggerFilter; label: string }[] = [
    { value: 'ALL', label: '全触发' },
    { value: 'ACTION', label: '行动' },
    { value: 'THRESHOLD', label: '阈值' },
    { value: 'ENTER', label: '进入' },
    { value: 'NONE', label: '后续' },
];

const loadCollapsed = (): string[] => {
    try {
        const raw = localStorage.getItem(COLLAPSE_KEY);
        return raw ? JSON.parse(raw) as string[] : [];
    } catch { return []; }
};

const saveCollapsed = (keys: string[]) => {
    try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify(keys)); } catch { /* 忽略 */ }
};

export const EventList: React.FC<Props> = ({
    events, characters, missions, selectedId, issues, onSelect, onCreate,
}) => {
    const [query, setQuery] = useState('');
    const [stageFilter, setStageFilter] = useState<string>('ALL');
    const [triggerFilter, setTriggerFilter] = useState<EventTriggerFilter>('ALL');
    const [focusFilter, setFocusFilter] = useState<EventFocusFilter>('ALL');
    const [collapsed, setCollapsed] = useState<string[]>(loadCollapsed);

    const routeOptions = useMemo(() => [
        { key: 'WORLD', label: '世界线' },
        ...characters.map(c => ({ key: c.id as string, label: c.name })),
    ], [characters]);

    const issueEventIds = useMemo(() => {
        const s = new Set<string>();
        for (const i of issues) {
            if (i.eventId) s.add(i.eventId);
        }
        return s;
    }, [issues]);

    const missionLinkedEventIds = useMemo(
        () => collectMissionLinkedEventIds(events, missions),
        [events, missions],
    );

    const filtered = useMemo(
        () => filterEvents(events, {
            query,
            stageFilter,
            triggerFilter,
            focusFilter,
            issueEventIds,
            missionLinkedEventIds,
        }),
        [events, query, stageFilter, triggerFilter, focusFilter, issueEventIds, missionLinkedEventIds],
    );

    /** 每个分组的校验问题条数（收起时也能一眼看见哪里待补） */
    const issueCountByRoute = useMemo(() => {
        const map = new Map<string, number>();
        const routeOf = new Map<string, string>(
            events.map(e => [e.id, routeKeyOf(e.characterId)] as [string, string]));
        for (const i of issues) {
            if (!i.eventId) continue;
            const r = routeOf.get(i.eventId);
            if (r) map.set(r, (map.get(r) ?? 0) + 1);
        }
        return map;
    }, [issues, events]);

    const groups = routeOptions
        .map(r => ({
            key: r.key,
            label: r.label,
            characterId: r.key === 'WORLD' ? CharacterId.NONE : r.key as CharacterId,
            items: filtered
                .filter(ev => routeKeyOf(ev.characterId) === r.key)
                .slice()
                .sort((a, b) => {
                    const sa = STAGES.findIndex(s => s.value === a.stage);
                    const sb = STAGES.findIndex(s => s.value === b.stage);
                    return (sa < 0 ? 99 : sa) - (sb < 0 ? 99 : sb);
                }),
        }));

    const hasActiveFilter = !!query.trim() || stageFilter !== 'ALL' || triggerFilter !== 'ALL' || focusFilter !== 'ALL';
    const visibleGroups = hasActiveFilter ? groups.filter(g => g.items.length > 0) : groups;

    // 从别处（关系图、校验列表）选中某条剧情时，自动展开它所在的分组
    useEffect(() => {
        if (!selectedId) return;
        const ev = events.find(e => e.id === selectedId);
        if (!ev) return;
        const key = routeKeyOf(ev.characterId);
        setCollapsed(prev => {
            if (!prev.includes(key)) return prev;
            const next = prev.filter(k => k !== key);
            saveCollapsed(next);
            return next;
        });
    }, [selectedId, events]);

    const toggleGroup = (key: string) => {
        setCollapsed(prev => {
            const next = prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key];
            saveCollapsed(next);
            return next;
        });
    };

    const allCollapsed = visibleGroups.length > 0 && visibleGroups.every(g => collapsed.includes(g.key));

    const toggleAll = () => {
        const keys = allCollapsed ? [] : visibleGroups.map(g => g.key);
        saveCollapsed(keys);
        setCollapsed(keys);
    };

    return (
        <div className="h-full flex flex-col">
            <div className="p-3 space-y-2 border-b border-slate-200 bg-slate-50/50">
                <div className="flex gap-1.5">
                    <input
                        className="flex-1 min-w-0 px-3 py-1.5 border border-slate-300 rounded bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                        placeholder="搜索标题 / ID / 正文…"
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                    />
                    <button type="button" onClick={toggleAll} title={allCollapsed ? '展开全部分组' : '收起全部分组'}
                        className="px-2 py-1.5 rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 text-xs shrink-0">
                        {allCollapsed ? '展开' : '收起'}
                    </button>
                </div>

                {/* 阶段筛选 */}
                <div className="flex gap-1">
                    <button type="button" onClick={() => setStageFilter('ALL')}
                        className={`flex-1 text-[10px] py-1 rounded border transition-colors ${stageFilter === 'ALL'
                            ? 'bg-indigo-600 text-white border-indigo-600 font-bold'
                            : 'bg-white text-slate-500 border-slate-200 hover:border-indigo-300'}`}>
                        全阶段
                    </button>
                    {STAGES.map(s => (
                        <button key={s.value} type="button" onClick={() => setStageFilter(s.value)}
                            className={`flex-1 text-[10px] py-1 rounded border transition-colors ${stageFilter === s.value
                                ? 'bg-indigo-600 text-white border-indigo-600 font-bold'
                                : 'bg-white text-slate-500 border-slate-200 hover:border-indigo-300'}`}>
                            {s.label}
                        </button>
                    ))}
                </div>

                {/* 触发方式筛选 */}
                <div className="flex gap-1">
                    {TRIGGER_FILTERS.map(tf => (
                        <button key={tf.value} type="button" onClick={() => setTriggerFilter(tf.value)}
                            className={`flex-1 text-[10px] py-1 rounded border transition-colors ${triggerFilter === tf.value
                                ? 'bg-amber-600 text-white border-amber-600 font-bold'
                                : 'bg-white text-slate-500 border-slate-200 hover:border-amber-300'}`}>
                            {tf.label}
                        </button>
                    ))}
                </div>

                {/* 快捷聚焦筛选 */}
                <div className="flex gap-1">
                    <button type="button" onClick={() => setFocusFilter('ALL')}
                        className={`flex-1 text-[10px] py-1 rounded border transition-colors ${focusFilter === 'ALL'
                            ? 'bg-slate-700 text-white border-slate-700 font-bold'
                            : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'}`}>
                        全部 ({events.length})
                    </button>
                    <button type="button" onClick={() => setFocusFilter(f => f === 'ISSUES' ? 'ALL' : 'ISSUES')}
                        className={`flex-1 text-[10px] py-1 rounded border transition-colors ${focusFilter === 'ISSUES'
                            ? 'bg-rose-600 text-white border-rose-600 font-bold'
                            : 'bg-white text-rose-600 border-slate-200 hover:border-rose-300'}`}>
                        待修 ({issueEventIds.size})
                    </button>
                    <button type="button" onClick={() => setFocusFilter(f => f === 'MISSIONS' ? 'ALL' : 'MISSIONS')}
                        className={`flex-1 text-[10px] py-1 rounded border transition-colors ${focusFilter === 'MISSIONS'
                            ? 'bg-teal-600 text-white border-teal-600 font-bold'
                            : 'bg-white text-teal-700 border-slate-200 hover:border-teal-300'}`}>
                        含任务 ({missionLinkedEventIds.size})
                    </button>
                </div>

                <button type="button" onClick={() => onCreate(CharacterId.NONE)}
                    className="w-full py-2 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold transition-colors">
                    + 新建剧情事件
                </button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar">
                {visibleGroups.length === 0 && (
                    <div className="p-6 text-center text-xs text-slate-400 space-y-2">
                        <div>没有匹配的剧情事件</div>
                        {hasActiveFilter && (
                            <button
                                type="button"
                                onClick={() => {
                                    setQuery('');
                                    setStageFilter('ALL');
                                    setTriggerFilter('ALL');
                                    setFocusFilter('ALL');
                                }}
                                className="text-indigo-600 hover:underline"
                            >
                                清空筛选条件
                            </button>
                        )}
                    </div>
                )}

                {visibleGroups.map(g => {
                    const isOpen = !collapsed.includes(g.key);
                    const bad = issueCountByRoute.get(g.key) ?? 0;
                    return (
                        <div key={g.key}>
                            <div className="sticky top-0 z-10 bg-slate-100 border-y border-slate-200 flex items-stretch">
                                <button type="button" onClick={() => toggleGroup(g.key)}
                                    className="flex-1 flex items-center gap-2 px-3 py-2 text-left hover:bg-slate-200 transition-colors">
                                    <svg width="10" height="10" viewBox="0 0 10 10"
                                        className={`shrink-0 transition-transform ${isOpen ? '' : '-rotate-90'}`}>
                                        <path d="M2 3 L5 7 L8 3" fill="none" stroke="#64748b"
                                            strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                                    </svg>
                                    <span className="text-[11px] font-bold tracking-wider text-slate-600">{g.label}</span>
                                    {bad > 0 && (
                                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-600 border border-red-200">
                                            {bad} 待补
                                        </span>
                                    )}
                                    <span className="ml-auto font-mono text-[10px] text-slate-500">{g.items.length}</span>
                                </button>
                                <button type="button" onClick={() => onCreate(g.characterId)}
                                    title={`在「${g.label}」下新增剧情`}
                                    className="px-2 text-slate-400 hover:text-indigo-600 hover:bg-slate-200 text-sm transition-colors">+</button>
                            </div>

                            {isOpen && (g.items.length === 0 ? (
                                <div className="px-3 py-2.5 text-[11px] text-slate-400">（这条线还没有剧情，点右侧 + 添加）</div>
                            ) : g.items.map(ev => {
                                const badge = TRIGGER_BADGE[ev.trigger.type];
                                const st = stageMeta(ev.stage);
                                const active = ev.id === selectedId;
                                const hasIssue = issueEventIds.has(ev.id);
                                const hasMission = missionLinkedEventIds.has(ev.id);
                                return (
                                    <button key={ev.id} type="button" onClick={() => onSelect(ev.id)}
                                        className={`w-full text-left px-3 py-2.5 border-b border-slate-100 transition-colors ${active
                                            ? 'bg-indigo-50 ring-1 ring-inset ring-indigo-300'
                                            : 'hover:bg-slate-50'}`}>
                                        <div className="flex items-center gap-1.5">
                                            {hasIssue && <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" title="有待处理校验项" />}
                                            <span className={`text-[10px] px-1.5 py-0.5 rounded border shrink-0 ${badge.className}`}>{badge.label}</span>
                                            <span className="font-bold text-sm text-slate-800 truncate">{ev.title}</span>
                                            {hasMission && (
                                                <span className="ml-auto text-[10px] text-teal-700 font-medium shrink-0">任务</span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-2 mt-1">
                                            {st && (
                                                <span className={`text-[10px] px-1.5 py-0.5 rounded border ${st.color}`}>{st.label}</span>
                                            )}
                                            <span className="text-[10px] font-mono text-slate-400 truncate">{ev.id}</span>
                                        </div>
                                    </button>
                                );
                            }))}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};
