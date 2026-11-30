// ============================================================
// editor/MissionEditorCard.tsx — 单条任务的可视化编辑表单
//
// 同时复用于「任务管理」独立标签页与「剧情编辑器」内联抽屉，
// 保证在两处修改同一任务时字段与校验规则完全一致。
// ============================================================

import React, { useState } from 'react';
import {
    Character,
    CharacterId,
    GameEvent,
    GameLocation,
    MissionCategory,
    MissionDeadline,
    MissionDefinition,
    MissionObjective,
    MissionOutcome,
    StatChange,
} from '../types';
import {
    CHAR_STATS,
    PLAYER_STATS,
    characterListOf,
    locationListOf,
} from './model';
import { ConditionBuilder } from './ConditionBuilder';
import { RichTextField } from './RichTextInput';

interface Props {
    mission: MissionDefinition;
    allMissions: MissionDefinition[];
    events: GameEvent[];
    characters: Character[];
    locations: GameLocation[];
    onChange: (next: MissionDefinition) => void;
    onDuplicate?: () => void;
    onDelete?: () => void;
}

const labelCls = 'block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5';
const inputCls = 'w-full px-3 py-2 border border-slate-300 rounded bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300';
const cardCls = 'bg-white border border-slate-200 rounded-lg p-4 space-y-3';
const addBtnCls = 'text-xs px-2.5 py-1.5 rounded border border-dashed border-indigo-300 text-indigo-600 hover:bg-indigo-50 transition-colors';
const removeBtnCls = 'text-slate-400 hover:text-red-500 px-1.5 text-base leading-none';

const CATEGORY_OPTIONS: { value: MissionCategory; label: string }[] = [
    { value: 'MAIN', label: '主线任务' },
    { value: 'CHARACTER', label: '角色委托' },
    { value: 'SIDE', label: '支线任务' },
];

export const MissionEditorCard: React.FC<Props> = ({
    mission,
    allMissions,
    events,
    characters,
    locations,
    onChange,
    onDuplicate,
    onDelete,
}) => {
    const [showExpireEditor, setShowExpireEditor] = useState(
        () => !!mission.onExpire && (
            (mission.onExpire.changes?.length ?? 0) > 0 ||
            Object.keys(mission.onExpire.setFlags ?? {}).length > 0 ||
            !!mission.onExpire.nextEventId ||
            !!mission.onExpire.logText
        ),
    );

    const charList = characterListOf(characters);
    const locList = locationListOf(locations);
    const patch = (p: Partial<MissionDefinition>) => onChange({ ...mission, ...p });

    const deadline: MissionDeadline = mission.deadline ?? { mode: 'NONE' };

    const handleDeadlineMode = (mode: MissionDeadline['mode']) => {
        if (mode === 'NONE') {
            patch({ deadline: { mode: 'NONE' } });
        } else if (mode === 'DAYS_AFTER_ACCEPT') {
            patch({
                deadline: {
                    mode: 'DAYS_AFTER_ACCEPT',
                    days: deadline.mode === 'DAYS_AFTER_ACCEPT' ? deadline.days : 3,
                },
            });
        } else {
            patch({
                deadline: {
                    mode: 'FIXED_DAY',
                    day: deadline.mode === 'FIXED_DAY' ? deadline.day : 3,
                },
            });
        }
    };

    // --- 目标列表 ---
    const objectives = mission.objectives ?? [];
    const setObjectives = (list: MissionObjective[]) => patch({ objectives: list });

    const addObjective = () => {
        const used = new Set(objectives.map(o => o.id));
        let n = objectives.length + 1;
        let id = `OBJ_${n}`;
        while (used.has(id)) id = `OBJ_${++n}`;
        setObjectives([
            ...objectives,
            { id, label: '新任务目标', sticky: false, conditions: {} },
        ]);
    };

    const patchObjective = (idx: number, p: Partial<MissionObjective>) => {
        setObjectives(objectives.map((o, i) => (i === idx ? { ...o, ...p } : o)));
    };

    const regenerateId = () => {
        const others = allMissions.filter(m => m.id !== mission.id);
        const used = new Set(others.map(m => m.id));
        const prefix = mission.characterId && mission.characterId !== CharacterId.NONE
            ? `MSN_${mission.characterId}_`
            : 'MISSION_';
        let n = 1;
        let id = `${prefix}${String(n).padStart(2, '0')}`;
        while (used.has(id)) id = `${prefix}${String(++n).padStart(2, '0')}`;
        patch({ id });
    };

    return (
        <div className="space-y-4">
            {/* 基础信息 */}
            <div className={cardCls}>
                <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-3 min-w-[260px]">
                        <div>
                            <label className={labelCls}>任务标题</label>
                            <input
                                className={inputCls}
                                value={mission.title}
                                placeholder="例如：向导资格认证"
                                onChange={e => patch({ title: e.target.value })}
                            />
                        </div>
                        <div>
                            <label className={labelCls}>内部 ID（英文大写标识）</label>
                            <div className="flex gap-1.5">
                                <input
                                    className={`${inputCls} font-mono text-xs`}
                                    value={mission.id}
                                    onChange={e => patch({ id: e.target.value.replace(/\s/g, '_').toUpperCase() })}
                                />
                                <button
                                    type="button"
                                    onClick={regenerateId}
                                    title="按当前角色重新生成 ID"
                                    className="px-2.5 py-1 rounded border border-slate-300 text-slate-500 hover:bg-slate-50 text-xs shrink-0"
                                >
                                    🔄
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 pt-5 shrink-0">
                        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer px-2.5 py-1.5 rounded border border-slate-200 bg-slate-50">
                            <input
                                type="checkbox"
                                checked={mission.enabled ?? true}
                                onChange={e => patch({ enabled: e.target.checked })}
                                className="accent-indigo-600"
                            />
                            启用任务
                        </label>
                        {onDuplicate && (
                            <button
                                type="button"
                                onClick={onDuplicate}
                                className="text-xs px-3 py-1.5 rounded border border-slate-300 text-slate-600 hover:bg-slate-50"
                            >
                                复制
                            </button>
                        )}
                        {onDelete && (
                            <button
                                type="button"
                                onClick={onDelete}
                                className="text-xs px-3 py-1.5 rounded border border-red-200 text-red-500 hover:bg-red-50"
                            >
                                删除
                            </button>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                        <label className={labelCls}>任务分类</label>
                        <select
                            className={inputCls}
                            value={mission.category}
                            onChange={e => patch({ category: e.target.value as MissionCategory })}
                        >
                            {CATEGORY_OPTIONS.map(opt => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className={labelCls}>发布人 / 署名前缀</label>
                        <input
                            className={inputCls}
                            value={mission.sender ?? ''}
                            placeholder="例如：白塔中央AI / 塞缪尔"
                            onChange={e => patch({ sender: e.target.value })}
                        />
                    </div>
                    <div>
                        <label className={labelCls}>关联角色</label>
                        <select
                            className={inputCls}
                            value={mission.characterId ?? CharacterId.NONE}
                            onChange={e => patch({ characterId: e.target.value as CharacterId })}
                        >
                            <option value={CharacterId.NONE}>无（全局 / 白塔系统）</option>
                            {charList.map(c => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <div>
                    <label className={labelCls}>任务详情（终端内展示给玩家的委托描述，支持富文本）</label>
                    <RichTextField
                        multiline
                        rows={4}
                        inputClassName={`${inputCls} font-serif leading-relaxed`}
                        value={mission.description}
                        placeholder="写清楚任务背景、提示或注意事项；选中文本可用上方工具栏加粗/变色。"
                        onChange={val => patch({ description: val })}
                    />
                </div>
            </div>

            {/* 触发方式 & 限时规则 */}
            <div className={cardCls}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* 触发方式 */}
                    <div className="space-y-2">
                        <label className={labelCls}>触发 / 派发方式</label>
                        <select
                            className={inputCls}
                            value={mission.triggerMode}
                            onChange={e => patch({ triggerMode: e.target.value as MissionDefinition['triggerMode'] })}
                        >
                            <option value="STORY_ONLY">剧情选项派发（由事件选项指定派发）</option>
                            <option value="AUTO">条件自动派发（满足下方条件立即接取）</option>
                        </select>
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                            {mission.triggerMode === 'STORY_ONLY'
                                ? '推荐用于剧情推进任务：可在「剧情事件」任意选项中勾选派发此任务。'
                                : '只要游戏内达成下方触发条件（例如完成前置剧情、达到某数值/天数），系统会自动将任务发到玩家终端。'}
                        </p>
                    </div>

                    {/* 限时设置 */}
                    <div className="space-y-2">
                        <label className={labelCls}>时间限制（开发者可选限时或不限时）</label>
                        <select
                            className={inputCls}
                            value={deadline.mode}
                            onChange={e => handleDeadlineMode(e.target.value as MissionDeadline['mode'])}
                        >
                            <option value="NONE">不限时 — 长期有效，随时可在终端交付</option>
                            <option value="DAYS_AFTER_ACCEPT">限时 · 接取后 X 天内完成</option>
                            <option value="FIXED_DAY">限时 · 固定第 X 天前完成</option>
                        </select>

                        {deadline.mode === 'DAYS_AFTER_ACCEPT' && (
                            <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded p-2.5 text-xs text-amber-900">
                                <span>接取后</span>
                                <input
                                    type="number"
                                    min={0}
                                    className="w-20 px-2 py-1 border border-amber-300 rounded bg-white text-sm font-mono"
                                    value={deadline.days}
                                    onChange={e => patch({
                                        deadline: {
                                            mode: 'DAYS_AFTER_ACCEPT',
                                            days: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                                        },
                                    })}
                                />
                                <span>天内有效（0 = 须当天完成，超期标记为已过期）</span>
                            </div>
                        )}

                        {deadline.mode === 'FIXED_DAY' && (
                            <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded p-2.5 text-xs text-amber-900">
                                <span>必须在游戏第</span>
                                <input
                                    type="number"
                                    min={1}
                                    className="w-20 px-2 py-1 border border-amber-300 rounded bg-white text-sm font-mono"
                                    value={deadline.day}
                                    onChange={e => patch({
                                        deadline: {
                                            mode: 'FIXED_DAY',
                                            day: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                                        },
                                    })}
                                />
                                <span>天结束前完成（超过该天自动过期）</span>
                            </div>
                        )}
                    </div>
                </div>

                {mission.triggerMode === 'AUTO' && (
                    <div className="pt-3 border-t border-slate-200">
                        <label className={labelCls}>自动触发前置条件（全部满足时派发给玩家）</label>
                        <ConditionBuilder
                            conditions={mission.triggerConditions ?? {}}
                            onChange={conds => patch({ triggerConditions: Object.keys(conds).length ? conds : undefined })}
                            events={events}
                            characters={charList}
                            locations={locList}
                        />
                    </div>
                )}
            </div>

            {/* 任务目标（支持多条目标 + sticky 达成锁定） */}
            <div className={cardCls}>
                <div className="flex items-center justify-between">
                    <div>
                        <label className={labelCls + ' mb-0'}>完成目标（全部达成后，玩家可在终端点击「交付领奖」）</label>
                    </div>
                    <button type="button" className={addBtnCls} onClick={addObjective}>
                        + 添加目标
                    </button>
                </div>

                {objectives.length === 0 && (
                    <div className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded p-3">
                        当前没有任何目标。请至少添加一条目标，否则玩家无法交付此任务。
                    </div>
                )}

                <div className="space-y-3">
                    {objectives.map((obj, idx) => (
                        <div key={obj.id} className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3">
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold text-indigo-600 shrink-0">目标 {idx + 1}</span>
                                <input
                                    className="flex-1 min-w-[200px] px-2.5 py-1.5 border border-slate-300 rounded bg-white text-sm"
                                    value={obj.label}
                                    placeholder="例如：前往白塔大厅报到 / 塞缪尔好感达到 40"
                                    onChange={e => patchObjective(idx, { label: e.target.value })}
                                />
                                <label
                                    className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer shrink-0"
                                    title="开启后，只要达成过一次（如到达过某地点），离开该地点后目标仍保持勾选完成状态"
                                >
                                    <input
                                        type="checkbox"
                                        checked={obj.sticky ?? (obj.conditions?.locationId !== undefined)}
                                        onChange={e => patchObjective(idx, { sticky: e.target.checked })}
                                        className="accent-indigo-600"
                                    />
                                    达成一次后锁定完成
                                </label>
                                <button
                                    type="button"
                                    className={removeBtnCls}
                                    title="删除此目标"
                                    onClick={() => setObjectives(objectives.filter((_, i) => i !== idx))}
                                >
                                    ×
                                </button>
                            </div>

                            <ConditionBuilder
                                conditions={obj.conditions ?? {}}
                                onChange={conds => patchObjective(idx, { conditions: conds })}
                                events={events}
                                characters={charList}
                                locations={locList}
                            />
                        </div>
                    ))}
                </div>
            </div>

            {/* 任务交付奖励 */}
            <OutcomeEditor
                title="交付奖励（玩家在终端点击「交付并领取奖励」时发放）"
                tone="emerald"
                outcome={mission.rewards}
                events={events}
                characters={charList}
                onChange={next => patch({ rewards: next })}
            />

            {/* 过期后果（仅限时任务显示折叠入口） */}
            {deadline.mode !== 'NONE' && (
                <div className={cardCls}>
                    <div className="flex items-center justify-between">
                        <div>
                            <div className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                                过期惩罚 / 后果（可选）
                            </div>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                                超过期限仍未交付时触发（如扣名望、写标记或触发惩罚剧情）
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                if (showExpireEditor) {
                                    setShowExpireEditor(false);
                                    patch({ onExpire: undefined });
                                } else {
                                    setShowExpireEditor(true);
                                    if (!mission.onExpire) patch({ onExpire: {} });
                                }
                            }}
                            className={`text-xs px-2.5 py-1 rounded border ${
                                showExpireEditor
                                    ? 'border-red-200 text-red-600 hover:bg-red-50'
                                    : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                            }`}
                        >
                            {showExpireEditor ? '清除过期后果' : '+ 配置过期后果'}
                        </button>
                    </div>

                    {showExpireEditor && (
                        <OutcomeEditor
                            title="过期时执行"
                            tone="amber"
                            outcome={mission.onExpire}
                            events={events}
                            characters={charList}
                            onChange={next => patch({ onExpire: next })}
                        />
                    )}
                </div>
            )}
        </div>
    );
};

// ---------------------------------------------------------------
// 复用：奖励 / 过期后果编辑器
// ---------------------------------------------------------------

interface OutcomeEditorProps {
    title: string;
    tone: 'emerald' | 'amber';
    outcome: MissionOutcome | undefined;
    events: GameEvent[];
    characters: { id: CharacterId; name: string }[];
    onChange: (next: MissionOutcome | undefined) => void;
}

const OutcomeEditor: React.FC<OutcomeEditorProps> = ({
    title,
    tone,
    outcome,
    events,
    characters,
    onChange,
}) => {
    const out: MissionOutcome = outcome ?? {};
    const changes = out.changes ?? [];
    const flagEntries: [string, boolean][] = Object.entries(out.setFlags ?? {});

    const patchOut = (p: Partial<MissionOutcome>) => {
        const merged: MissionOutcome = { ...out, ...p };
        if (merged.nextEventId === undefined) delete merged.nextEventId;
        if (merged.logText === undefined) delete merged.logText;
        if (!merged.changes?.length) delete merged.changes;
        if (!merged.setFlags || Object.keys(merged.setFlags).length === 0) delete merged.setFlags;
        onChange(Object.keys(merged).length > 0 ? merged : undefined);
    };

    const setChanges = (list: StatChange[]) => patchOut({ changes: list });
    const patchChange = (i: number, p: Partial<StatChange>) => {
        const next = changes.map((c, idx) => (idx === i ? { ...c, ...p } : c));
        if (p.target !== undefined) {
            next[i] = {
                ...next[i],
                stat: (p.target === 'PLAYER' ? PLAYER_STATS[0].key : CHAR_STATS[0].key) as StatChange['stat'],
            };
        }
        setChanges(next);
    };

    const setFlags = (entries: [string, boolean][]) =>
        patchOut({ setFlags: entries.length ? Object.fromEntries(entries) : undefined });

    const borderTone = tone === 'emerald'
        ? 'border-emerald-200 bg-emerald-50/30'
        : 'border-amber-200 bg-amber-50/30';

    return (
        <div className={`border rounded-lg p-4 space-y-3 ${borderTone}`}>
            <div className="text-xs font-bold text-slate-600 uppercase tracking-wider">{title}</div>

            {/* 数值变更 */}
            <div className="space-y-2">
                <div className="text-xs font-bold text-slate-500">数值增减</div>
                {changes.map((ef, i) => (
                    <div key={i} className="flex items-center gap-2 flex-wrap">
                        <select
                            className="px-2 py-1 border border-slate-300 rounded bg-white text-sm"
                            value={ef.target}
                            onChange={e => patchChange(i, { target: e.target.value as StatChange['target'] })}
                        >
                            <option value="PLAYER">玩家</option>
                            {characters.map(ch => <option key={ch.id} value={ch.id}>{ch.name}</option>)}
                        </select>
                        <select
                            className="px-2 py-1 border border-slate-300 rounded bg-white text-sm"
                            value={ef.stat}
                            onChange={e => patchChange(i, { stat: e.target.value as StatChange['stat'] })}
                        >
                            {(ef.target === 'PLAYER' ? PLAYER_STATS : CHAR_STATS).map(st => (
                                <option key={st.key} value={st.key}>{st.label}</option>
                            ))}
                        </select>
                        <input
                            type="number"
                            className="px-2 py-1 border border-slate-300 rounded bg-white text-sm w-20"
                            value={ef.value}
                            onChange={e => patchChange(i, { value: Number(e.target.value) })}
                        />
                        <span className={`text-xs font-mono ${ef.value >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                            {ef.value >= 0 ? '+' : ''}{ef.value}
                        </span>
                        <button
                            type="button"
                            className={removeBtnCls}
                            onClick={() => setChanges(changes.filter((_, idx) => idx !== i))}
                        >
                            ×
                        </button>
                    </div>
                ))}
                <button
                    type="button"
                    className={addBtnCls}
                    onClick={() => setChanges([...changes, { target: 'PLAYER', stat: 'merit', value: tone === 'emerald' ? 10 : -5 }])}
                >
                    + 添加数值增减
                </button>
            </div>

            {/* 设置 flag */}
            <div className="space-y-2">
                <div className="text-xs font-bold text-slate-500">设置剧情标记（flag）</div>
                {flagEntries.map(([key, val], i) => (
                    <div key={i} className="flex items-center gap-2 flex-wrap">
                        <input
                            className="px-2 py-1 border border-slate-300 rounded bg-white text-sm font-mono flex-1 min-w-[160px]"
                            value={key}
                            placeholder="flag 名称"
                            onChange={e => setFlags(flagEntries.map(([k, v], idx) => (idx === i ? [e.target.value, v] : [k, v])))}
                        />
                        <select
                            className="px-2 py-1 border border-slate-300 rounded bg-white text-sm"
                            value={String(val)}
                            onChange={e => setFlags(flagEntries.map(([k, v], idx) => (idx === i ? [k, e.target.value === 'true'] : [k, v])))}
                        >
                            <option value="true">设立</option>
                            <option value="false">清除</option>
                        </select>
                        <button
                            type="button"
                            className={removeBtnCls}
                            onClick={() => setFlags(flagEntries.filter((_, idx) => idx !== i))}
                        >
                            ×
                        </button>
                    </div>
                ))}
                <button
                    type="button"
                    className={addBtnCls}
                    onClick={() => setFlags([...flagEntries, ['mission_flag', true]])}
                >
                    + 添加标记
                </button>
            </div>

            {/* 后续衔接剧情 */}
            <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 shrink-0">触发后续剧情：</span>
                <select
                    className="px-2 py-1 border border-slate-300 rounded bg-white text-sm flex-1"
                    value={out.nextEventId ?? ''}
                    onChange={e => patchOut({ nextEventId: e.target.value || undefined })}
                >
                    <option value="">（无）</option>
                    {events.map(ev => (
                        <option key={ev.id} value={ev.id}>{ev.title} · {ev.id}</option>
                    ))}
                </select>
            </div>

            {/* 结算日志 */}
            <div>
                <div className="text-xs font-bold text-slate-500 mb-1">写入日志提示（可选）</div>
                <RichTextField
                    compact
                    inputClassName={inputCls}
                    value={out.logText ?? ''}
                    placeholder="留空则写入默认任务完成/过期日志"
                    onChange={val => patchOut({ logText: val || undefined })}
                />
            </div>
        </div>
    );
};
