// ============================================================
// editor/MissionPanel.tsx — 任务管理独立标签页
//
// 左栏：分类筛选 + 任务列表 + 新建入口
// 右栏：复用 MissionEditorCard 编辑选中任务
// ============================================================

import React, { useMemo, useState } from 'react';
import {
    Character,
    GameEvent,
    GameLocation,
    MissionCategory,
    MissionDefinition,
    MissionsData,
} from '../types';
import { emptyMission, generateMissionId } from './model';
import { MissionEditorCard } from './MissionEditorCard';

interface Props {
    missionsData: MissionsData;
    events: GameEvent[];
    characters: Character[];
    locations: GameLocation[];
    selectedMissionId: string | null;
    onSelectMission: (id: string | null) => void;
    onChange: (next: MissionsData) => void;
    /** 点击跳转到关联它的剧情事件 */
    onJumpToEvent?: (eventId: string) => void;
}

const CAT_BADGE: Record<MissionCategory, { label: string; cls: string }> = {
    MAIN: { label: '主线', cls: 'bg-sky-100 text-sky-700 border-sky-200' },
    CHARACTER: { label: '角色', cls: 'bg-violet-100 text-violet-700 border-violet-200' },
    SIDE: { label: '支线', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const deadlineSummary = (m: MissionDefinition): string => {
    const d = m.deadline;
    if (!d || d.mode === 'NONE') return '不限时';
    if (d.mode === 'DAYS_AFTER_ACCEPT') return `限 ${d.days} 天`;
    return `第 ${d.day} 天止`;
};

export const MissionPanel: React.FC<Props> = ({
    missionsData,
    events,
    characters,
    locations,
    selectedMissionId,
    onSelectMission,
    onChange,
    onJumpToEvent,
}) => {
    const list = missionsData.missions ?? [];
    const [filterCat, setFilterCat] = useState<'ALL' | MissionCategory>('ALL');

    const filtered = useMemo(
        () => (filterCat === 'ALL' ? list : list.filter(m => m.category === filterCat)),
        [list, filterCat],
    );

    const activeMission = useMemo(
        () => list.find(m => m.id === selectedMissionId) ?? filtered[0] ?? list[0] ?? null,
        [list, filtered, selectedMissionId],
    );

    const linkedEvents = useMemo(() => {
        if (!activeMission) return [];
        return events.filter(ev =>
            ev.choices.some(c => c.acceptMissionId === activeMission.id) ||
            (activeMission.triggerConditions?.eventsCompleted ?? []).includes(ev.id) ||
            activeMission.objectives.some(o => (o.conditions?.eventsCompleted ?? []).includes(ev.id)) ||
            activeMission.rewards?.nextEventId === ev.id ||
            activeMission.onExpire?.nextEventId === ev.id,
        );
    }, [activeMission, events]);

    const handleCreate = () => {
        const id = generateMissionId(list);
        const created = emptyMission(id);
        onChange({ ...missionsData, missions: [...list, created] });
        onSelectMission(id);
    };

    const handleUpdate = (updated: MissionDefinition) => {
        const prevId = activeMission?.id;
        onChange({
            ...missionsData,
            missions: list.map(m => (m.id === prevId ? updated : m)),
        });
        if (updated.id !== prevId) onSelectMission(updated.id);
    };

    const handleDuplicate = () => {
        if (!activeMission) return;
        let id = `${activeMission.id}_COPY`;
        let n = 2;
        while (list.some(m => m.id === id)) id = `${activeMission.id}_COPY${n++}`;
        const copy: MissionDefinition = JSON.parse(JSON.stringify({
            ...activeMission,
            id,
            title: `${activeMission.title}（副本）`,
        }));
        onChange({ ...missionsData, missions: [...list, copy] });
        onSelectMission(id);
    };

    const handleDelete = () => {
        if (!activeMission) return;
        if (!window.confirm(`确定删除任务【${activeMission.title}】吗？若剧情选项有引用它，保存校验会提醒。`)) return;
        const nextList = list.filter(m => m.id !== activeMission.id);
        onChange({ ...missionsData, missions: nextList });
        onSelectMission(nextList[0]?.id ?? null);
    };

    return (
        <div className="h-full flex overflow-hidden">
            {/* 左侧任务列表 */}
            <aside className="w-76 shrink-0 border-r border-slate-200 bg-white flex flex-col overflow-hidden">
                <div className="p-4 border-b border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                        <div>
                            <h2 className="font-bold text-slate-800 text-sm">任务管理（{list.length}）</h2>
                            <p className="text-[11px] text-slate-400 mt-0.5">支持剧情派发与条件自动派发</p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={handleCreate}
                        className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded transition-colors"
                    >
                        ＋ 新建任务
                    </button>

                    <div className="flex gap-1">
                        {(['ALL', 'MAIN', 'CHARACTER', 'SIDE'] as const).map(cat => (
                            <button
                                key={cat}
                                type="button"
                                onClick={() => setFilterCat(cat)}
                                className={`flex-1 py-1 text-[11px] rounded border transition-colors ${
                                    filterCat === cat
                                        ? 'bg-indigo-50 border-indigo-300 text-indigo-700 font-bold'
                                        : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                                }`}
                            >
                                {cat === 'ALL' ? '全部' : CAT_BADGE[cat].label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto p-2 space-y-1.5 custom-scrollbar">
                    {filtered.length === 0 && (
                        <div className="p-4 text-center text-xs text-slate-400">
                            暂无任务，点击上方按钮新建
                        </div>
                    )}
                    {filtered.map(m => {
                        const selected = activeMission?.id === m.id;
                        const cat = CAT_BADGE[m.category] ?? CAT_BADGE.SIDE;
                        return (
                            <button
                                key={m.id}
                                type="button"
                                onClick={() => onSelectMission(m.id)}
                                className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                                    selected
                                        ? 'bg-indigo-50 border-indigo-300 text-indigo-950'
                                        : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-sm truncate">{m.title || m.id}</span>
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded border shrink-0 ${cat.cls}`}>
                                        {cat.label}
                                    </span>
                                </div>
                                <div className="mt-1.5 flex items-center justify-between gap-1 text-[11px] text-slate-400">
                                    <span>{m.triggerMode === 'AUTO' ? '条件自动' : '剧情派发'}</span>
                                    <span>·</span>
                                    <span className={m.deadline?.mode !== 'NONE' ? 'text-amber-600 font-medium' : ''}>
                                        {deadlineSummary(m)}
                                    </span>
                                    {m.enabled === false && (
                                        <span className="ml-auto text-slate-400">[停用]</span>
                                    )}
                                </div>
                            </button>
                        );
                    })}
                </div>
            </aside>

            {/* 右侧任务详情 */}
            <main className="flex-1 overflow-y-auto p-6 bg-slate-50 custom-scrollbar space-y-4">
                {!activeMission ? (
                    <div className="h-full flex items-center justify-center text-slate-400 text-sm">
                        从左侧选择一个任务，或点击「＋ 新建任务」
                    </div>
                ) : (
                    <>
                        {linkedEvents.length > 0 && onJumpToEvent && (
                            <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex items-center flex-wrap gap-2">
                                <span className="text-xs font-bold text-slate-500">关联剧情：</span>
                                {linkedEvents.map(ev => (
                                    <button
                                        key={ev.id}
                                        type="button"
                                        onClick={() => onJumpToEvent(ev.id)}
                                        className="text-xs px-2.5 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition-colors"
                                    >
                                        {ev.title} ↗
                                    </button>
                                ))}
                            </div>
                        )}
                        <MissionEditorCard
                            mission={activeMission}
                            allMissions={list}
                            events={events}
                            characters={characters}
                            locations={locations}
                            onChange={handleUpdate}
                            onDuplicate={handleDuplicate}
                            onDelete={handleDelete}
                        />
                    </>
                )}
            </main>
        </div>
    );
};
