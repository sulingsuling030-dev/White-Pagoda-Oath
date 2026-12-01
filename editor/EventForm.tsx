// ============================================================
// editor/EventForm.tsx — 剧情事件编辑表单
//
// 颜色语义区分 + 吸顶操作栏 + 区块折叠/锚点导航 + 选项排序/复制 +
// 上游引用反查 + 跨模块一键跳转。
// ============================================================

import React, { useMemo, useState } from 'react';
import {
    GameEvent, EventChoice, StatChange, Character, GameLocation,
    CharacterId, LocationId, StoryStage, CombatData, MissionsData, MissionDefinition,
} from '../types';
import {
    characterListOf, locationListOf, actionListOf, PLAYER_STATS, CHAR_STATS,
    generateEventId, STAGES,
} from './model';
import { ConditionBuilder } from './ConditionBuilder';
import { RichTextField } from './RichTextInput';
import { SectionCard } from './SectionCard';
import { FlagInput } from './FlagInput';
import {
    duplicateChoice,
    findEventUpstreamSources,
    moveItem,
    summarizeConditions,
} from './editorHelpers';

interface Props {
    event: GameEvent;
    allEvents: GameEvent[];
    characters: Character[];
    locations: GameLocation[];
    /** 战斗数据（第 6 个文件）—— 一次性入口的写入点，列出所有 encounter 供挂载 */
    combats: CombatData;
    /** 任务配置（第 10 个文件）—— 剧情选项派发与剧情关联任务一览 */
    missions: MissionsData;
    /** 已知 flag，用于选项 setFlags 与条件输入框自动联想 */
    knownFlags?: readonly string[];
    onChange: (ev: GameEvent) => void;
    /** 选项旁「＋新建后续」：一键建后续剧情并回填该选项的 nextEventId */
    onCreateFollowup: (choiceIndex: number) => void;
    /** 选项旁「＋新建任务」：一键建 STORY_ONLY 任务并绑定 acceptMissionId */
    onCreateMissionForChoice: (choiceIndex: number) => void;
    /** 基于当前剧情新建一条完成本剧情后自动触发的任务 */
    onCreateAutoMissionForEvent: () => void;
    /** 在当前页面内联弹窗编辑指定任务 */
    onEditMission: (missionId: string) => void;
    /** 一键跳转到任意目标剧情 / 地点 / 战斗 */
    onJumpToEvent?: (eventId: string) => void;
    onJumpToLocation?: (locationId: LocationId, combatId?: string) => void;
    onDelete: () => void;
    onDuplicate: () => void;
    onPlaytest: () => void;
    repeatPlaytest: boolean;
    onToggleRepeat: () => void;
}

const labelClass = 'block text-xs font-bold text-slate-600 mb-1.5';
const inputClass = 'w-full px-3 py-2 border border-slate-300 rounded bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300';
const selectClass = inputClass;
const addBtnClass = 'text-xs px-2.5 py-1.5 rounded border border-dashed border-violet-300 text-violet-700 hover:bg-violet-50 transition-colors';
const removeBtnClass = 'text-slate-400 hover:text-red-500 px-1.5 text-base leading-none';

const TRIGGER_TYPES = [
    { value: 'ACTION', label: '行动触发 — 玩家执行某个地点行动时弹出' },
    { value: 'THRESHOLD', label: '阈值触发 — 数值/条件达成时自动弹出（核心循环）' },
    { value: 'ENTER', label: '进入触发 — 玩家进入某个地点时弹出' },
    { value: 'NONE', label: '仅由剧情链触发 — 不自动弹出（选项的后续剧情用这个）' },
] as const;

export const EventForm: React.FC<Props> = ({
    event, allEvents, characters, locations, combats, missions, knownFlags = [],
    onChange, onCreateFollowup,
    onCreateMissionForChoice, onCreateAutoMissionForEvent, onEditMission,
    onJumpToEvent, onJumpToLocation,
    onDelete, onDuplicate, onPlaytest, repeatPlaytest, onToggleRepeat,
}) => {
    const patch = (p: Partial<GameEvent>) => onChange({ ...event, ...p });

    const charList = characterListOf(characters);
    const locList = locationListOf(locations);
    const actList = actionListOf(locations);

    const otherEvents = allEvents.filter(e => e.id !== event.id);
    const missionList = missions?.missions ?? [];

    const locationNameMap = useMemo(
        () => new Map(locations.map(l => [String(l.id), l.name])),
        [locations],
    );

    const linkedMissions = missionList.filter(m =>
        event.choices.some(c => c.acceptMissionId === m.id) ||
        (m.triggerConditions?.eventsCompleted ?? []).includes(event.id) ||
        m.objectives.some(o => (o.conditions?.eventsCompleted ?? []).includes(event.id)) ||
        m.rewards?.nextEventId === event.id ||
        m.onExpire?.nextEventId === event.id,
    );

    const upstreamSources = useMemo(
        () => findEventUpstreamSources(event.id, allEvents, missions, combats),
        [event.id, allEvents, missions, combats],
    );

    const conditionSummary = useMemo(
        () => summarizeConditions(event.conditions, locationNameMap),
        [event.conditions, locationNameMap],
    );

    /**
     * 改一个选项：值 === undefined 一律删掉键，与常驻入口统一口径。
     */
    const patchChoice = (i: number, p: Partial<EventChoice>) =>
        patch({
            choices: event.choices.map((c, idx) => {
                if (idx !== i) return c;
                const next: Record<string, unknown> = { ...c, ...p };
                for (const k of Object.keys(p)) {
                    if ((p as Record<string, unknown>)[k] === undefined) delete next[k];
                }
                return next as unknown as EventChoice;
            }),
        });

    const regenerateId = () => patch({ id: generateEventId(otherEvents, event.characterId) });

    const scrollToSection = (sectionId: string) => {
        const el = document.getElementById(sectionId);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    const triggerActionId = event.trigger.type === 'ACTION' ? event.trigger.actionId : null;
    const actionOwnerLocation = triggerActionId
        ? locations.find(l => (l.actions ?? []).some(a => a.id === triggerActionId))
        : undefined;

    return (
        <div className="space-y-4 pb-8">
            {/* 吸顶操作栏 + 区块快速锚点 */}
            <div className="sticky top-0 z-10 -mx-6 -mt-6 px-6 py-2.5 bg-white/95 backdrop-blur-xs border-b border-slate-200 shadow-xs flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    <span className="font-bold text-sm text-slate-800 truncate max-w-[220px]" title={event.title}>
                        {event.title || event.id}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">|</span>
                    <nav className="flex items-center gap-1 flex-wrap" aria-label="区块快速跳转">
                        {[
                            { id: 'ev-sec-identity', label: '基本', dot: 'bg-indigo-500' },
                            { id: 'ev-sec-trigger', label: '触发', dot: 'bg-amber-500' },
                            { id: 'ev-sec-conditions', label: '条件', dot: 'bg-amber-500' },
                            { id: 'ev-sec-narrative', label: '正文', dot: 'bg-sky-500' },
                            { id: 'ev-sec-choices', label: `选项 (${event.choices.length})`, dot: 'bg-violet-500' },
                            { id: 'ev-sec-missions', label: `任务 (${linkedMissions.length})`, dot: 'bg-teal-500' },
                        ].map(item => (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => scrollToSection(item.id)}
                                className="flex items-center gap-1 text-[11px] px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 transition-colors whitespace-nowrap"
                            >
                                <span className={`w-1.5 h-1.5 rounded-xs ${item.dot}`} aria-hidden="true" />
                                {item.label}
                            </button>
                        ))}
                    </nav>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    <button type="button" onClick={onPlaytest}
                        title="在游戏里从这条剧情的起点直接开演（含未保存的修改）"
                        className="text-xs px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-bold transition-colors whitespace-nowrap">
                        ▶ 试玩这条
                    </button>
                    <button type="button" onClick={onToggleRepeat}
                        title="开启后，选完选项会重新回到这条剧情，方便反复读分支和调文案"
                        className={`text-xs px-2.5 py-1.5 rounded border transition-colors whitespace-nowrap ${repeatPlaytest
                            ? 'bg-amber-100 text-amber-800 border-amber-300 font-semibold'
                            : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>
                        {repeatPlaytest ? '重复：开' : '重复：关'}
                    </button>
                    <button type="button" onClick={onDuplicate} title="复制此事件"
                        className="text-xs px-2.5 py-1.5 rounded border border-slate-300 text-slate-600 hover:bg-slate-50 whitespace-nowrap">
                        复制
                    </button>
                    <button type="button" onClick={onDelete} title="删除此事件"
                        className="text-xs px-2.5 py-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50 whitespace-nowrap">
                        删除
                    </button>
                </div>
            </div>

            {/* 基本信息（靛蓝：身份与定位） */}
            <SectionCard
                id="ev-sec-identity"
                tone="identity"
                title="基本信息"
                badge="身份"
                subtitle="标题、ID、所属角色线与关系阶段"
            >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                        <label className={labelClass}>中文标题（界面上主要看它）</label>
                        <input className={inputClass} value={event.title}
                            onChange={e => patch({ title: e.target.value })} />
                    </div>
                    <div>
                        <label className={labelClass}>内部 ID（自动生成，引用用）</label>
                        <div className="flex gap-1.5">
                            <input className={`${inputClass} font-mono text-xs`} value={event.id}
                                onChange={e => patch({ id: e.target.value.replace(/\s/g, '_').toUpperCase() })} />
                            <button type="button" onClick={regenerateId} title="按当前角色重新生成 ID"
                                className="px-2.5 py-1 rounded border border-slate-300 text-slate-500 hover:bg-slate-50 text-xs shrink-0">
                                🔄
                            </button>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                        <label className={labelClass}>角色线（决定分组，改这里即换线）</label>
                        <select className={selectClass} value={event.characterId}
                            onChange={e => patch({ characterId: e.target.value as CharacterId })}>
                            <option value={CharacterId.NONE}>世界线（无角色 / 系统事件）</option>
                            {charList.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className={labelClass}>关系阶段</label>
                        <select className={selectClass} value={event.stage ?? ''}
                            onChange={e => patch({ stage: (e.target.value || undefined) as StoryStage | undefined })}>
                            <option value="">（未设置）</option>
                            {STAGES.map(s => <option key={s.value} value={s.value}>{s.label} — {s.hint}</option>)}
                        </select>
                    </div>
                </div>

                <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
                    <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                        <input type="checkbox" checked={event.once ?? true}
                            onChange={e => patch({ once: e.target.checked })}
                            className="w-4 h-4 accent-indigo-600" />
                        只触发一次（勾选后完成后不再弹出）
                    </label>
                </div>

                {/* 上游引用反查 */}
                {upstreamSources.length > 0 && (
                    <div className="pt-2 border-t border-indigo-100 flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-bold text-indigo-800 shrink-0">上游来源（谁连向本剧情）：</span>
                        {upstreamSources.map((src, idx) => (
                            <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                    if (src.eventId) onJumpToEvent?.(src.eventId);
                                    else if (src.missionId) onEditMission(src.missionId);
                                    else if (src.locationId) onJumpToLocation?.(src.locationId, src.combatId);
                                }}
                                className="text-[11px] px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 transition-colors"
                            >
                                {src.label} ↗
                            </button>
                        ))}
                    </div>
                )}
            </SectionCard>

            {/* 触发方式（琥珀：时机与条件） */}
            <SectionCard
                id="ev-sec-trigger"
                tone="trigger"
                title="触发方式"
                badge="时机"
                subtitle="决定这条剧情何时在游戏里弹出"
            >
                <select className={selectClass} value={event.trigger.type}
                    onChange={e => {
                        const t = e.target.value;
                        if (t === 'ACTION') patch({ trigger: { type: 'ACTION', actionId: actList[0]?.id ?? '' } });
                        else if (t === 'ENTER') patch({ trigger: { type: 'ENTER', locationId: locList[0]?.id as LocationId } });
                        else if (t === 'NONE') patch({ trigger: { type: 'NONE' } });
                        else patch({ trigger: { type: 'THRESHOLD' } });
                    }}>
                    {TRIGGER_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>

                {event.trigger.type === 'ACTION' && (
                    <div>
                        <label className={labelClass}>绑定行动</label>
                        <div className="flex items-center gap-2">
                            <select className={`${selectClass} flex-1`} value={event.trigger.actionId}
                                onChange={e => patch({ trigger: { type: 'ACTION', actionId: e.target.value } })}>
                                {actList.map(a => (
                                    <option key={a.id} value={a.id}>{a.locationName} · {a.label} ({a.id})</option>
                                ))}
                            </select>
                            {actionOwnerLocation && onJumpToLocation && (
                                <button
                                    type="button"
                                    onClick={() => onJumpToLocation(actionOwnerLocation.id)}
                                    className="text-xs px-2.5 py-2 rounded border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 shrink-0"
                                >
                                    去地点看行动 ↗
                                </button>
                            )}
                        </div>
                    </div>
                )}
                {event.trigger.type === 'ENTER' && (
                    <div>
                        <label className={labelClass}>进入地点</label>
                        <div className="flex items-center gap-2">
                            <select className={`${selectClass} flex-1`} value={event.trigger.locationId}
                                onChange={e => patch({ trigger: { type: 'ENTER', locationId: e.target.value as LocationId } })}>
                                {locList.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                            </select>
                            {onJumpToLocation && (
                                <button
                                    type="button"
                                    onClick={() => onJumpToLocation((event.trigger as { type: 'ENTER'; locationId: LocationId }).locationId)}
                                    className="text-xs px-2.5 py-2 rounded border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 shrink-0"
                                >
                                    跳转地点 ↗
                                </button>
                            )}
                        </div>
                    </div>
                )}
                {event.trigger.type === 'THRESHOLD' && (
                    <p className="text-xs text-slate-500">
                        阈值事件不需要绑定动作：下方「前置条件」满足时自动弹出。请至少配置一条前置条件，否则它会立刻触发。
                    </p>
                )}
                {event.trigger.type === 'NONE' && (
                    <p className="text-xs text-slate-500">
                        这条剧情不会自动弹出，只会在某个选项的「连锁触发下一剧情」或任务/战斗收尾指向它时接着演，适合当作续场。
                    </p>
                )}
            </SectionCard>

            {/* 前置条件（琥珀：可折叠） */}
            <SectionCard
                id="ev-sec-conditions"
                tone="trigger"
                title="前置条件"
                badge="门槛"
                summary={conditionSummary}
                collapsible
                defaultOpen={conditionSummary !== '无前置条件' || event.trigger.type === 'THRESHOLD'}
            >
                <div className="text-xs text-slate-500">全部满足才会触发；留空 = 无条件</div>
                <ConditionBuilder
                    conditions={event.conditions ?? {}}
                    onChange={conds => patch({ conditions: Object.keys(conds).length ? conds : undefined })}
                    events={otherEvents}
                    characters={charList}
                    locations={locList}
                    knownFlags={knownFlags}
                />
            </SectionCard>

            {/* 剧情正文（天青：叙事文案） */}
            <SectionCard
                id="ev-sec-narrative"
                tone="narrative"
                title="剧情正文"
                badge="叙事"
                subtitle="弹窗中展示的叙述文字，支持选中上色、加粗与明暗预览"
            >
                <RichTextField
                    multiline
                    rows={8}
                    inputClassName={`${inputClass} font-serif leading-relaxed`}
                    value={event.narrative}
                    placeholder="在这里写剧情……&#10;&#10;换行会直接反映到游戏里。选中任意文字后可点上方工具栏加粗或变色。"
                    onChange={val => patch({ narrative: val })}
                />
            </SectionCard>

            {/* 玩家选项（紫罗兰：交互分支） */}
            <SectionCard
                id="ev-sec-choices"
                tone="choice"
                title={`玩家选项（${event.choices.length}）`}
                badge="分支"
                subtitle="支持拖拽替代品 ↑↓ 调序、复制分支与挂载后续剧情/战斗/任务"
                actions={
                    <button
                        type="button"
                        className={addBtnClass}
                        onClick={() => patch({ choices: [...event.choices, { text: '新选项', effects: [] }] })}
                    >
                        + 添加选项
                    </button>
                }
            >
                {event.choices.length === 0 && (
                    <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded p-3">
                        当前没有任何选项，玩家打开这条剧情会卡住。请点右上角「+ 添加选项」。
                    </div>
                )}
                {event.choices.map((choice, i) => (
                    <ChoiceEditor
                        key={i}
                        index={i}
                        total={event.choices.length}
                        choice={choice}
                        otherEvents={otherEvents}
                        characters={charList}
                        locations={locations}
                        combats={combats}
                        missions={missionList}
                        knownFlags={knownFlags}
                        onChange={p => patchChoice(i, p)}
                        onMove={delta => patch({ choices: moveItem(event.choices, i, delta) })}
                        onDuplicate={() => {
                            const copy = duplicateChoice(choice);
                            const next = [...event.choices];
                            next.splice(i + 1, 0, copy);
                            patch({ choices: next });
                        }}
                        onCreateFollowup={() => onCreateFollowup(i)}
                        onCreateMission={() => onCreateMissionForChoice(i)}
                        onEditMission={onEditMission}
                        onJumpToEvent={onJumpToEvent}
                        onJumpToLocation={onJumpToLocation}
                        onRemove={() => patch({ choices: event.choices.filter((_, idx) => idx !== i) })}
                    />
                ))}
            </SectionCard>

            {/* 本剧情关联任务（青绿：任务系统联动） */}
            <SectionCard
                id="ev-sec-missions"
                tone="mission"
                title={`本剧情关联任务（${linkedMissions.length}）`}
                badge="任务"
                subtitle="展示选项派发或完成本剧情后自动触发的任务"
                actions={
                    <button
                        type="button"
                        onClick={onCreateAutoMissionForEvent}
                        className="text-xs px-2.5 py-1.5 rounded border border-dashed border-teal-300 text-teal-700 hover:bg-teal-50 transition-colors"
                    >
                        ＋ 新增完成本剧情后自动触发的任务
                    </button>
                }
            >
                {linkedMissions.length === 0 ? (
                    <div className="text-xs text-slate-400 bg-slate-50 border border-slate-200 rounded p-3">
                        暂无任务关联此剧情。可在上方选项里点「＋新建任务」，或点右上角添加完成本剧情后自动触发的任务。
                    </div>
                ) : (
                    <div className="space-y-2">
                        {linkedMissions.map(m => {
                            const deadlineText = !m.deadline || m.deadline.mode === 'NONE'
                                ? '不限时'
                                : m.deadline.mode === 'DAYS_AFTER_ACCEPT'
                                    ? `接取后 ${m.deadline.days} 天`
                                    : `第 ${m.deadline.day} 天止`;
                            const relationHint = event.choices.some(c => c.acceptMissionId === m.id)
                                ? '选项派发'
                                : (m.triggerConditions?.eventsCompleted ?? []).includes(event.id)
                                    ? '前置剧情自动触发'
                                    : '目标/奖惩衔接';
                            return (
                                <div key={m.id} className="flex items-center justify-between gap-3 p-2.5 rounded border border-teal-200/80 bg-teal-50/35">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="font-bold text-sm text-slate-800 truncate">{m.title || m.id}</span>
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 border border-teal-200 shrink-0">
                                                {relationHint}
                                            </span>
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                                                {deadlineText}
                                            </span>
                                        </div>
                                        <div className="text-[11px] text-slate-400 font-mono mt-0.5 truncate">{m.id}</div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => onEditMission(m.id)}
                                        className="text-xs px-3 py-1.5 rounded border border-teal-300 bg-white text-teal-700 hover:bg-teal-50 font-medium shrink-0"
                                    >
                                        编辑任务
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}
            </SectionCard>
        </div>
    );
};

// ---------------------------------------------------------------
// 单个选项的编辑器
// ---------------------------------------------------------------

interface ChoiceEditorProps {
    index: number;
    total: number;
    choice: EventChoice;
    otherEvents: GameEvent[];
    characters: { id: CharacterId; name: string }[];
    locations: GameLocation[];
    /** 战斗数据：一次性入口（选项挂了战斗 = 一次性）的选择来源 */
    combats: CombatData;
    missions: MissionDefinition[];
    knownFlags: readonly string[];
    onChange: (p: Partial<EventChoice>) => void;
    onMove: (delta: -1 | 1) => void;
    onDuplicate: () => void;
    onCreateFollowup: () => void;
    onCreateMission: () => void;
    onEditMission: (missionId: string) => void;
    onJumpToEvent?: (eventId: string) => void;
    onJumpToLocation?: (locationId: LocationId, combatId?: string) => void;
    onRemove: () => void;
}

const ChoiceEditor: React.FC<ChoiceEditorProps> = ({
    index, total, choice, otherEvents, characters, combats, missions, knownFlags,
    onChange, onMove, onDuplicate,
    onCreateFollowup, onCreateMission, onEditMission, onJumpToEvent, onJumpToLocation, onRemove,
}) => {
    const [collapsed, setCollapsed] = useState(false);
    const effects = choice.effects ?? [];
    const flagEntries: [string, boolean][] = Object.entries(choice.setFlags ?? {});

    const setEffects = (list: StatChange[]) => onChange({ effects: list });
    const patchEffect = (i: number, p: Partial<StatChange>) => {
        const next = effects.map((ef, idx) => idx === i ? { ...ef, ...p } : ef);
        if (p.target !== undefined) {
            next[i] = { ...next[i], stat: (p.target === 'PLAYER' ? PLAYER_STATS[0].key : CHAR_STATS[0].key) as StatChange['stat'] };
        }
        setEffects(next);
    };

    const setFlags = (entries: [string, boolean][]) =>
        onChange({ setFlags: entries.length ? Object.fromEntries(entries) : undefined });

    const linkedCombat = choice.startCombatId
        ? (combats?.encounters ?? []).find(enc => enc.id === choice.startCombatId)
        : undefined;

    return (
        <div className="bg-violet-50/25 border border-violet-200 rounded-lg overflow-hidden">
            {/* 选项顶栏 */}
            <div className="px-3.5 py-2 bg-violet-50/80 border-b border-violet-100 flex items-center justify-between gap-2 flex-wrap">
                <button
                    type="button"
                    onClick={() => setCollapsed(v => !v)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left"
                >
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-violet-600 text-white shrink-0">
                        选项 {index + 1}
                    </span>
                    <span className="text-xs font-medium text-slate-700 truncate">
                        {choice.text || '（未填选项文本）'}
                    </span>
                    {choice.nextEventId && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 shrink-0">→ 续场</span>
                    )}
                    {choice.startCombatId && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 shrink-0">⚔ 战斗</span>
                    )}
                    {choice.acceptMissionId && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-teal-100 text-teal-700 shrink-0">📋 任务</span>
                    )}
                    <span className="text-[10px] text-slate-400 shrink-0">{collapsed ? '▼ 展开' : '▲ 收起'}</span>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                    <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => onMove(-1)}
                        title="上移此选项"
                        className="px-1.5 py-0.5 text-xs rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                    >
                        ↑
                    </button>
                    <button
                        type="button"
                        disabled={index >= total - 1}
                        onClick={() => onMove(1)}
                        title="下移此选项"
                        className="px-1.5 py-0.5 text-xs rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                    >
                        ↓
                    </button>
                    <button
                        type="button"
                        onClick={onDuplicate}
                        title="复制此选项到下方"
                        className="px-2 py-0.5 text-xs rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    >
                        复制
                    </button>
                    <button type="button" className={removeBtnClass} title="删除此选项" onClick={onRemove}>×</button>
                </div>
            </div>

            {!collapsed && (
                <div className="p-3.5 space-y-3">
                    <RichTextField
                        compact
                        inputClassName={inputClass}
                        value={choice.text}
                        placeholder="选项文本（按钮上显示，点右侧 Aa 可加粗/变色）"
                        onChange={val => onChange({ text: val })}
                    />
                    <RichTextField
                        compact
                        inputClassName={inputClass}
                        value={choice.effectDescription ?? ''}
                        placeholder="效果提示（按钮下方的小字，可选）"
                        onChange={val => onChange({ effectDescription: val || undefined })}
                    />

                    {/* 数值效果（翠绿小块） */}
                    <div className="space-y-2 rounded-md border border-emerald-200/80 bg-emerald-50/30 p-2.5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-emerald-900">数值效果</span>
                            <button type="button"
                                className="text-xs px-2 py-1 rounded border border-dashed border-emerald-400 text-emerald-700 hover:bg-emerald-50"
                                onClick={() => setEffects([...effects, { target: 'PLAYER', stat: 'sanity', value: 5 }])}>
                                + 添加数值
                            </button>
                        </div>
                        {effects.map((ef, i) => (
                            <div key={i} className="flex items-center gap-2 flex-wrap">
                                <select className="px-2 py-1 border border-slate-300 rounded bg-white text-sm"
                                    value={ef.target}
                                    onChange={e => patchEffect(i, { target: e.target.value as StatChange['target'] })}>
                                    <option value="PLAYER">玩家</option>
                                    {characters.map(ch => <option key={ch.id} value={ch.id}>{ch.name}</option>)}
                                </select>
                                <select className="px-2 py-1 border border-slate-300 rounded bg-white text-sm"
                                    value={ef.stat}
                                    onChange={e => patchEffect(i, { stat: e.target.value as StatChange['stat'] })}>
                                    {(ef.target === 'PLAYER' ? PLAYER_STATS : CHAR_STATS).map(st =>
                                        <option key={st.key} value={st.key}>{st.label}</option>)}
                                </select>
                                <input type="number" className="px-2 py-1 border border-slate-300 rounded bg-white text-sm w-20"
                                    value={ef.value}
                                    onChange={e => patchEffect(i, { value: Number(e.target.value) })} />
                                <span className={`text-xs font-mono font-bold ${ef.value >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                    {ef.value >= 0 ? '+' : ''}{ef.value}
                                </span>
                                <button type="button" className={removeBtnClass} onClick={() => setEffects(effects.filter((_, idx) => idx !== i))}>×</button>
                            </div>
                        ))}
                    </div>

                    {/* 设置 flag（青绿小块） */}
                    <div className="space-y-2 rounded-md border border-teal-200/80 bg-teal-50/25 p-2.5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-teal-900">设置剧情标记（flag，用于解锁与后续条件）</span>
                            <button type="button"
                                className="text-xs px-2 py-1 rounded border border-dashed border-teal-400 text-teal-700 hover:bg-teal-50"
                                onClick={() => setFlags([...flagEntries, ['new_flag', true]])}>
                                + 添加标记
                            </button>
                        </div>
                        {flagEntries.map(([key, val], i) => (
                            <div key={i} className="flex items-center gap-2 flex-wrap">
                                <FlagInput
                                    value={key}
                                    knownFlags={knownFlags}
                                    onChange={nextKey => setFlags(flagEntries.map(([k, v], idx) => idx === i ? [nextKey, v] : [k, v]))}
                                    className="px-2 py-1 border border-slate-300 rounded bg-white text-sm font-mono flex-1 min-w-[150px]"
                                />
                                <select className="px-2 py-1 border border-slate-300 rounded bg-white text-sm"
                                    value={String(val)}
                                    onChange={e => setFlags(flagEntries.map(([k, v], idx) => idx === i ? [k, e.target.value === 'true'] : [k, v]))}>
                                    <option value="true">设立</option>
                                    <option value="false">清除</option>
                                </select>
                                <button type="button" className={removeBtnClass} onClick={() => setFlags(flagEntries.filter((_, idx) => idx !== i))}>×</button>
                            </div>
                        ))}
                    </div>

                    {/* 结果文本 */}
                    <div className="space-y-1 rounded-md border border-sky-200/80 bg-sky-50/25 p-2.5">
                        <div className="text-xs font-bold text-sky-900">选完后写进日志的文字（可选）</div>
                        <RichTextField
                            multiline
                            compact
                            rows={2}
                            inputClassName={`${inputClass} text-xs`}
                            value={choice.resultText ?? ''}
                            placeholder="例：他垂下眼帘，似乎有些失落。【固执 +3】"
                            onChange={val => onChange({ resultText: val || undefined })}
                        />
                        <div className="text-[11px] text-slate-400">
                            日志会自动带上「你选择了：选项文本」前缀，这里只写后半段；留空则日志只显示选项文本。
                        </div>
                    </div>

                    {/* 跨系统联动区：后续剧情 / 战斗 / 任务 */}
                    <div className="space-y-2 pt-1 border-t border-violet-100">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-indigo-800 w-24 shrink-0">连锁下一剧情</span>
                            <select className="px-2 py-1.5 border border-indigo-200 rounded bg-white text-sm flex-1 min-w-[180px]"
                                value={choice.nextEventId ?? ''}
                                onChange={e => onChange({ nextEventId: e.target.value || undefined })}>
                                <option value="">（无）</option>
                                {otherEvents.map(ev => (
                                    <option key={ev.id} value={ev.id}>{ev.title} · {ev.id}</option>
                                ))}
                            </select>
                            {choice.nextEventId && onJumpToEvent && (
                                <button type="button"
                                    onClick={() => onJumpToEvent(choice.nextEventId!)}
                                    className="text-xs px-2.5 py-1.5 rounded border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50 shrink-0">
                                    跳转 ↗
                                </button>
                            )}
                            <button type="button"
                                className="text-xs px-2.5 py-1.5 rounded border border-dashed border-indigo-300 text-indigo-600 hover:bg-indigo-50 transition-colors shrink-0"
                                onClick={onCreateFollowup}
                                title="一键新建后续剧情并自动连上，不用自己配触发条件">＋新建后续</button>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-rose-800 w-24 shrink-0">进入战斗</span>
                            <select className="px-2 py-1.5 border border-rose-200 rounded bg-white text-sm flex-1 min-w-[180px]"
                                value={choice.startCombatId ?? ''}
                                onChange={e => onChange({ startCombatId: e.target.value || undefined })}>
                                <option value="">（不进战斗）</option>
                                {(combats?.encounters ?? []).map(enc => (
                                    <option key={enc.id} value={enc.id}>{enc.title} · {enc.id}</option>
                                ))}
                            </select>
                            {linkedCombat && onJumpToLocation && (
                                <button type="button"
                                    onClick={() => onJumpToLocation(linkedCombat.entry.locationId, linkedCombat.id)}
                                    className="text-xs px-2.5 py-1.5 rounded border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 shrink-0">
                                    跳转战斗 ↗
                                </button>
                            )}
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-teal-800 w-24 shrink-0">派发任务</span>
                            <select className="px-2 py-1.5 border border-teal-200 rounded bg-white text-sm flex-1 min-w-[180px]"
                                value={choice.acceptMissionId ?? ''}
                                onChange={e => onChange({ acceptMissionId: e.target.value || undefined })}>
                                <option value="">（不派发任务）</option>
                                {missions.map(m => (
                                    <option key={m.id} value={m.id}>{m.title} · {m.id}</option>
                                ))}
                            </select>
                            {choice.acceptMissionId && (
                                <button type="button" onClick={() => onEditMission(choice.acceptMissionId!)}
                                    className="text-xs px-2.5 py-1.5 rounded border border-teal-200 bg-white text-teal-700 hover:bg-teal-50 shrink-0">
                                    编辑
                                </button>
                            )}
                            <button type="button"
                                className="text-xs px-2.5 py-1.5 rounded border border-dashed border-teal-300 text-teal-700 hover:bg-teal-50 transition-colors shrink-0"
                                onClick={onCreateMission}
                                title="新建一条任务并自动绑定到此选项，可在弹出的面板内设置限时/目标/奖励">
                                ＋新建任务
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
