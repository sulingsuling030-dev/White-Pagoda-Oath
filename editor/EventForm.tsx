// ============================================================
// editor/EventForm.tsx — 剧情事件编辑表单
//
// 设计原则：界面上以「中文标题」为主，英文 ID 只作为灰色兜底显示，
// 新建时自动分配，开发者不需要手写 ID。
// ============================================================

import React from 'react';
import {
    GameEvent, EventChoice, StatChange, Character, GameLocation,
    CharacterId, LocationId, StoryStage, CombatData, MissionsData, MissionDefinition,
} from '../types';
import {
    characterListOf, locationListOf, actionListOf, PLAYER_STATS, CHAR_STATS,
    eventLabel, generateEventId, STAGES,
} from './model';
import { ConditionBuilder } from './ConditionBuilder';
import { RichTextField } from './RichTextInput';

interface Props {
    event: GameEvent;
    allEvents: GameEvent[];
    characters: Character[];
    locations: GameLocation[];
    /** 战斗数据（第 6 个文件）—— 一次性入口的写入点，列出所有 encounter 供挂载 */
    combats: CombatData;
    /** 任务配置（第 10 个文件）—— 剧情选项派发与剧情关联任务一览 */
    missions: MissionsData;
    onChange: (ev: GameEvent) => void;
    /** 选项旁「＋新建后续」：一键建后续剧情并回填该选项的 nextEventId */
    onCreateFollowup: (choiceIndex: number) => void;
    /** 选项旁「＋新建任务」：一键建 STORY_ONLY 任务并绑定 acceptMissionId */
    onCreateMissionForChoice: (choiceIndex: number) => void;
    /** 基于当前剧情新建一条完成本剧情后自动触发的任务 */
    onCreateAutoMissionForEvent: () => void;
    /** 在当前页面内联弹窗编辑指定任务 */
    onEditMission: (missionId: string) => void;
    onDelete: () => void;
    onDuplicate: () => void;
    onPlaytest: () => void;
    repeatPlaytest: boolean;
    onToggleRepeat: () => void;
}

const labelClass = 'block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5';
const inputClass = 'w-full px-3 py-2 border border-slate-300 rounded bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300';
const selectClass = inputClass;
const cardClass = 'bg-white border border-slate-200 rounded-lg p-4 space-y-3';
const addBtnClass = 'text-xs px-2.5 py-1.5 rounded border border-dashed border-indigo-300 text-indigo-600 hover:bg-indigo-50 transition-colors';
const removeBtnClass = 'text-slate-400 hover:text-red-500 px-1.5 text-base leading-none';

const TRIGGER_TYPES = [
    { value: 'ACTION', label: '行动触发 — 玩家执行某个地点行动时弹出' },
    { value: 'THRESHOLD', label: '阈值触发 — 数值/条件达成时自动弹出（核心循环）' },
    { value: 'ENTER', label: '进入触发 — 玩家进入某个地点时弹出' },
    { value: 'NONE', label: '仅由剧情链触发 — 不自动弹出（选项的后续剧情用这个）' },
] as const;

export const EventForm: React.FC<Props> = ({
    event, allEvents, characters, locations, combats, missions, onChange, onCreateFollowup,
    onCreateMissionForChoice, onCreateAutoMissionForEvent, onEditMission,
    onDelete, onDuplicate, onPlaytest, repeatPlaytest, onToggleRepeat,
}) => {
    const patch = (p: Partial<GameEvent>) => onChange({ ...event, ...p });

    const charList = characterListOf(characters);
    const locList = locationListOf(locations);
    const actList = actionListOf(locations);

    const otherEvents = allEvents.filter(e => e.id !== event.id);
    const missionList = missions?.missions ?? [];
    const linkedMissions = missionList.filter(m =>
        event.choices.some(c => c.acceptMissionId === m.id) ||
        (m.triggerConditions?.eventsCompleted ?? []).includes(event.id) ||
        m.objectives.some(o => (o.conditions?.eventsCompleted ?? []).includes(event.id)) ||
        m.rewards?.nextEventId === event.id ||
        m.onExpire?.nextEventId === event.id,
    );

    /**
     * 改一个选项。
     *
     * 值 === undefined 一律**删掉那个键**，而不是留一个值为 undefined 的键 ——
     * 与常驻入口（setActionStartCombatId 里 delete startCombatId）同一口径。
     * 落盘时 JSON.stringify 会把 undefined 的键吃掉，两种写法看起来没差别；
     * 但「两套写法表达同一件事」正是本项目栽过三次的形状（cooldownHours /
     * isConfined / locationId），不能留。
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

    return (
        <div className="space-y-4">
            {/* 基本信息 */}
            <div className={cardClass}>
                <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 grid grid-cols-2 gap-3">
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
                                <button onClick={regenerateId} title="按当前角色重新生成 ID"
                                    className="px-2.5 py-1 rounded border border-slate-300 text-slate-500 hover:bg-slate-50 text-xs shrink-0">
                                    🔄
                                </button>
                            </div>
                        </div>
                    </div>
                    <div className="flex gap-2 shrink-0 pt-5">
                        <button onClick={onPlaytest}
                            title="在游戏里从这条剧情的起点直接开演（含未保存的修改）"
                            className="text-xs px-3 py-2 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-bold transition-colors">
                            ▶ 试玩这条
                        </button>
                        <button onClick={onToggleRepeat}
                            title="开启后，选完选项会重新回到这条剧情，方便反复读分支和调文案"
                            className={`text-xs px-3 py-2 rounded border transition-colors ${repeatPlaytest
                                ? 'bg-amber-100 text-amber-700 border-amber-300'
                                : 'border-slate-300 text-slate-500 hover:bg-slate-50'}`}>
                            {repeatPlaytest ? '重复：开' : '重复：关'}
                        </button>
                        <button onClick={onDuplicate} title="复制此事件"
                            className="text-xs px-3 py-2 rounded border border-slate-300 text-slate-600 hover:bg-slate-50">复制</button>
                        <button onClick={onDelete} title="删除此事件"
                            className="text-xs px-3 py-2 rounded border border-red-200 text-red-500 hover:bg-red-50">删除</button>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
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

                <div className="flex items-end pb-1">
                    <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                        <input type="checkbox" checked={event.once ?? true}
                            onChange={e => patch({ once: e.target.checked })}
                            className="w-4 h-4 accent-indigo-600" />
                        只触发一次（勾选后完成后不再弹出）
                    </label>
                </div>
            </div>

            {/* 触发方式 */}
            <div className={cardClass}>
                <label className={labelClass}>触发方式</label>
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
                        <select className={selectClass} value={event.trigger.actionId}
                            onChange={e => patch({ trigger: { type: 'ACTION', actionId: e.target.value } })}>
                            {actList.map(a => (
                                <option key={a.id} value={a.id}>{a.locationName} · {a.label} ({a.id})</option>
                            ))}
                        </select>
                    </div>
                )}
                {event.trigger.type === 'ENTER' && (
                    <div>
                        <label className={labelClass}>进入地点</label>
                        <select className={selectClass} value={event.trigger.locationId}
                            onChange={e => patch({ trigger: { type: 'ENTER', locationId: e.target.value as LocationId } })}>
                            {locList.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                        </select>
                    </div>
                )}
                {event.trigger.type === 'THRESHOLD' && (
                    <p className="text-xs text-slate-400">
                        阈值事件不需要绑定动作：下方「前置条件」满足时自动弹出。请至少配置一条前置条件，
                        否则它会立刻触发。
                    </p>
                )}
                {event.trigger.type === 'NONE' && (
                    <p className="text-xs text-slate-400">
                        这条剧情不会自动弹出，只会在某个选项的「连锁触发下一剧情」或战斗收尾指向它时接着演，
                        因此不需要配前置条件。适合当作上一段剧情的续场。
                    </p>
                )}
            </div>

            {/* 前置条件 */}
            <div className={cardClass}>
                <label className={labelClass}>前置条件（全部满足才会触发；留空 = 无条件）</label>
                <ConditionBuilder
                    conditions={event.conditions ?? {}}
                    onChange={conds => patch({ conditions: Object.keys(conds).length ? conds : undefined })}
                    events={otherEvents}
                    characters={charList}
                    locations={locList}
                />
            </div>

            {/* 剧情正文 */}
            <div className={cardClass}>
                <label className={labelClass}>剧情正文（弹窗中展示的叙述文字，支持选中上色/加粗）</label>
                <RichTextField
                    multiline
                    rows={8}
                    inputClassName={`${inputClass} font-serif leading-relaxed`}
                    value={event.narrative}
                    placeholder="在这里写剧情……&#10;&#10;换行会直接反映到游戏里。选中任意文字后可点上方工具栏加粗或变色。"
                    onChange={val => patch({ narrative: val })}
                />
            </div>

            {/* 选项 */}
            <div className="space-y-3">
                <div className="flex items-center justify-between">
                    <label className={labelClass + ' mb-0'}>玩家选项（{event.choices.length}）</label>
                    <button className={addBtnClass}
                        onClick={() => patch({ choices: [...event.choices, { text: '新选项', effects: [] }] })}>
                        + 添加选项
                    </button>
                </div>

                {event.choices.map((choice, i) => (
                    <ChoiceEditor key={i} index={i} choice={choice}
                        otherEvents={otherEvents}
                        characters={charList}
                        combats={combats}
                        missions={missionList}
                        onChange={p => patchChoice(i, p)}
                        onCreateFollowup={() => onCreateFollowup(i)}
                        onCreateMission={() => onCreateMissionForChoice(i)}
                        onEditMission={onEditMission}
                        onRemove={() => patch({ choices: event.choices.filter((_, idx) => idx !== i) })} />
                ))}
            </div>

            {/* 本剧情关联任务 */}
            <div className={cardClass}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                        <label className={labelClass + ' mb-0'}>本剧情关联任务（{linkedMissions.length}）</label>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                            既可在上方选项里选择「派发任务」，也可在这里添加「完成本剧情后自动触发」的条件任务。
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onCreateAutoMissionForEvent}
                        className={addBtnClass}
                    >
                        ＋ 新增完成本剧情后自动触发的任务
                    </button>
                </div>

                {linkedMissions.length === 0 ? (
                    <div className="text-xs text-slate-400 bg-slate-50 border border-slate-200 rounded p-3">
                        暂无任务关联此剧情。点击上方选项的「＋新建任务」或右上角按钮即可直接配置。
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
                                <div key={m.id} className="flex items-center justify-between gap-3 p-2.5 rounded border border-slate-200 bg-slate-50">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span className="font-bold text-sm text-slate-800 truncate">{m.title || m.id}</span>
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 border border-sky-200 shrink-0">
                                                {relationHint}
                                            </span>
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 border border-amber-200 shrink-0">
                                                {deadlineText}
                                            </span>
                                        </div>
                                        <div className="text-[11px] text-slate-400 font-mono mt-0.5 truncate">{m.id}</div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => onEditMission(m.id)}
                                        className="text-xs px-3 py-1.5 rounded border border-indigo-200 bg-white text-indigo-600 hover:bg-indigo-50 font-medium shrink-0"
                                    >
                                        编辑任务
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
};

// ---------------------------------------------------------------
// 单个选项的编辑器
// ---------------------------------------------------------------

interface ChoiceEditorProps {
    index: number;
    choice: EventChoice;
    otherEvents: GameEvent[];
    characters: { id: CharacterId; name: string }[];
    /** 战斗数据：一次性入口（选项挂了战斗 = 一次性）的选择来源 */
    combats: CombatData;
    missions: MissionDefinition[];
    onChange: (p: Partial<EventChoice>) => void;
    onCreateFollowup: () => void;
    onCreateMission: () => void;
    onEditMission: (missionId: string) => void;
    onRemove: () => void;
}

const ChoiceEditor: React.FC<ChoiceEditorProps> = ({
    index, choice, otherEvents, characters, combats, missions, onChange,
    onCreateFollowup, onCreateMission, onEditMission, onRemove,
}) => {
    const effects = choice.effects ?? [];
    const flagEntries: [string, boolean][] = Object.entries(choice.setFlags ?? {});

    const setEffects = (list: StatChange[]) => onChange({ effects: list });
    const patchEffect = (i: number, p: Partial<StatChange>) => {
        const next = effects.map((ef, idx) => idx === i ? { ...ef, ...p } : ef);
        // 切换对象时，把属性重置为对方列表的第一个，避免残留非法属性
        if (p.target !== undefined) {
            next[i] = { ...next[i], stat: (p.target === 'PLAYER' ? PLAYER_STATS[0].key : CHAR_STATS[0].key) as StatChange['stat'] };
        }
        setEffects(next);
    };

    const setFlags = (entries: [string, boolean][]) =>
        onChange({ setFlags: entries.length ? Object.fromEntries(entries) : undefined });

    return (
        <div className="bg-indigo-50/40 border border-indigo-100 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-indigo-500">选项 {index + 1}</span>
                <button className={removeBtnClass} title="删除此选项" onClick={onRemove}>×</button>
            </div>

            <RichTextField
                compact
                inputClassName={inputClass}
                value={choice.text}
                placeholder="选项文本（按钮上显示，支持加粗/变色）"
                onChange={val => onChange({ text: val })}
            />
            <RichTextField
                compact
                inputClassName={inputClass}
                value={choice.effectDescription ?? ''}
                placeholder="效果提示（按钮下方的小字，可选）"
                onChange={val => onChange({ effectDescription: val || undefined })}
            />

            {/* 数值效果 */}
            <div className="space-y-2">
                <div className="text-xs font-bold text-slate-500">数值效果</div>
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
                        <span className={`text-xs font-mono ${ef.value >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                            {ef.value >= 0 ? '+' : ''}{ef.value}
                        </span>
                        <button className={removeBtnClass} onClick={() => setEffects(effects.filter((_, idx) => idx !== i))}>×</button>
                    </div>
                ))}
                <button className={addBtnClass}
                    onClick={() => setEffects([...effects, { target: 'PLAYER', stat: 'sanity', value: 5 }])}>
                    + 添加数值效果
                </button>
            </div>

            {/* 设置 flag */}
            <div className="space-y-2">
                <div className="text-xs font-bold text-slate-500">设置剧情标记（用于解锁/后续条件）</div>
                {flagEntries.map(([key, val], i) => (
                    <div key={i} className="flex items-center gap-2 flex-wrap">
                        <input className="px-2 py-1 border border-slate-300 rounded bg-white text-sm font-mono flex-1 min-w-[160px]"
                            value={key} placeholder="flag 名称"
                            onChange={e => setFlags(flagEntries.map(([k, v], idx) => idx === i ? [e.target.value, v] : [k, v]))} />
                        <select className="px-2 py-1 border border-slate-300 rounded bg-white text-sm"
                            value={String(val)}
                            onChange={e => setFlags(flagEntries.map(([k, v], idx) => idx === i ? [k, e.target.value === 'true'] : [k, v]))}>
                            <option value="true">设立</option>
                            <option value="false">清除</option>
                        </select>
                        <button className={removeBtnClass} onClick={() => setFlags(flagEntries.filter((_, idx) => idx !== i))}>×</button>
                    </div>
                ))}
                <button className={addBtnClass}
                    onClick={() => setFlags([...flagEntries, ['new_flag', true]])}>
                    + 添加标记
                </button>
            </div>

            {/* 结果文本 + 连锁事件 */}
            <div className="space-y-1">
                <div className="text-xs font-bold text-slate-500">选完后写进日志的文字（可选）</div>
                <RichTextField
                    multiline
                    compact
                    rows={3}
                    inputClassName={`${inputClass} text-xs`}
                    value={choice.resultText ?? ''}
                    placeholder="例：他垂下眼帘，似乎有些失落。【固执 +3】"
                    onChange={val => onChange({ resultText: val || undefined })}
                />
                <div className="text-[11px] text-slate-400">
                    日志会自动带上「你选择了：选项文本」前缀，这里只写后半段；留空则日志只显示选项文本。
                </div>
            </div>
            <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 shrink-0">连锁触发下一剧情：</span>
                <select className="px-2 py-1 border border-slate-300 rounded bg-white text-sm flex-1"
                    value={choice.nextEventId ?? ''}
                    onChange={e => onChange({ nextEventId: e.target.value || undefined })}>
                    <option value="">（无）</option>
                    {otherEvents.map(ev => (
                        <option key={ev.id} value={ev.id}>{ev.title} · {ev.id}</option>
                    ))}
                </select>
                <button className={addBtnClass + ' shrink-0'} onClick={onCreateFollowup}
                    title="一键新建后续剧情并自动连上，不用自己配触发条件">＋新建后续</button>
            </div>
            {/* 一次性战斗入口 —— 选项挂了 startCombatId = 一次性战斗。
                留空 = 不进战斗（数据里删掉这个键，不是写成空串）。 */}
            <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 shrink-0">进入战斗：</span>
                <select className="px-2 py-1 border border-slate-300 rounded bg-white text-sm flex-1"
                    value={choice.startCombatId ?? ''}
                    onChange={e => onChange({ startCombatId: e.target.value || undefined })}>
                    <option value="">（不进战斗）</option>
                    {(combats?.encounters ?? []).map(enc => (
                        <option key={enc.id} value={enc.id}>{enc.title} · {enc.id}</option>
                    ))}
                </select>
            </div>
            {choice.startCombatId && (
                <div className="text-[11px] text-slate-400 leading-relaxed">
                    选了之后，玩家点这个选项就直接开打 —— 这就是「一次性战斗」。
                    战斗本身在地点页的「此处战斗」里改。
                </div>
            )}
            {/* 派发任务 */}
            <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 shrink-0">派发任务：</span>
                <select className="px-2 py-1 border border-slate-300 rounded bg-white text-sm flex-1"
                    value={choice.acceptMissionId ?? ''}
                    onChange={e => onChange({ acceptMissionId: e.target.value || undefined })}>
                    <option value="">（不派发任务）</option>
                    {missions.map(m => (
                        <option key={m.id} value={m.id}>{m.title} · {m.id}</option>
                    ))}
                </select>
                {choice.acceptMissionId && (
                    <button type="button" onClick={() => onEditMission(choice.acceptMissionId!)}
                        className="text-xs px-2.5 py-1.5 rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 shrink-0">
                        编辑
                    </button>
                )}
                <button type="button" className={addBtnClass + ' shrink-0'} onClick={onCreateMission}
                    title="新建一条任务并自动绑定到此选项，可在弹出的面板内设置限时/目标/奖励">
                    ＋新建任务
                </button>
            </div>
        </div>
    );
};
