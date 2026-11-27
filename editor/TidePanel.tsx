// ============================================================
// editor/TidePanel.tsx — 虫潮战配置页签（第 7 个页签）
//
// 用户在本页「自己规定每场虫潮的强度与上场门槛」：
//   · 每场一张卡片，「本场配置」六格 = 强度三格 + 上场条件三格；
//   · 14 张表逐项数字输入 + 滑杆 + 区间提示，全部写 tides.json；
//   · 教程覆盖表按角色 id 字符串索引，侵蚀覆盖值与失能阈值联动报错；
//   · 不提供「结算±侵蚀」输入（假开关），bondTiers 没有服从加成输入。
//
// 所有写回都走 editor/tideForm.ts 的纯函数（本文件只负责渲染与接线），
// 保证「engine 读取点 + 校验点 + 编辑器写入点」三件套逐项对得上。
// ============================================================

import React, { useMemo, useState } from 'react';
import type {
    Character, TideData, TideEncounter, StatChange, TideSootheRules, TidePollutionRising,
} from '../types';
import {
    TIDE_GLOBAL_FIELDS, TIDE_SOOTHE_FIELDS, TIDE_POLLUTION_FIELDS,
    TIDE_BOND_FIELDS, TIDE_STRENGTH_FIELDS, TIDE_ELIGIBILITY_FIELDS,
    TIDE_FORM_FIELDS, TIDE_ROLE_FIELDS, TIDE_SYNERGY_FIELDS, TIDE_HP_FIELDS, TIDE_HP_MODES,
    TIDE_COMMANDS, TIDE_PATTERNS, TIDE_POSITIONS, TIDE_DEFY_KINDS,
    TIDE_REWARD_BLOCKS, TIDE_CHAR_STAT_OPTIONS, TIDE_PLAYER_STAT_OPTIONS,
    TIDE_TUTORIAL_STAT_OPTIONS,
    patchForm, setFormUnlocked, patchRoleThreshold, patchSynergy, patchHpPerUnit, patchHpMode, patchHpTemplate, patchLogConfig,
    patchTideGlobal, setTideGlobalFlag,
    patchBondTier, addBondTier, removeBondTier,
    patchDefy, patchDefyChange, addDefyChange, removeDefyChange,
    patchSootheRule, patchPollutionRule, setSootheOverride, setPollutionOverride,
    tutorialThresholdProblemsOf, setTideLabel,
    addTide, duplicateTide, removeTide, patchTideMeta,
    patchStrengthField, patchEligibilityField, setEligibilityOverride, removeEligibilityOverride,
    addWave, patchWave, removeWave,
    setTutorialOverride, setTutorialStatOverride, setForcedRoster, setTutorialSetup,
    addTutorialStep, patchTutorialStep, removeTutorialStep,
    patchRewardNumber, setRewardNextEvent, setRewardFlag, setPerSentinelChange, setPlayerChange,
    renameRewardStat,
    setSentinelMeta, addSentinelMeta, ensureCharacterConfig,
    renameCharacterKey, cascadeRemoveCharacter, orphanTideKeys,
    type TideNumberFieldMeta, type TideRewardBlockKey,
} from './tideForm';

interface Props {
    tides: TideData;
    characters: Character[];
    onChange: (tides: TideData) => void;
    /** 删/改角色 id 时与 tides 同一事务提交，避免两次 commit 互相覆盖 */
    onRosterChange: (characters: Character[], tides: TideData) => void;
}

// --- 样式：与 CharacterPanel / LocationPanel / SandboxPanel 同一套 slate/indigo 配色 ---
const labelClass = 'block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5';
const inputClass = 'w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300';
const numInputClass = 'w-24 px-2 py-1 border border-slate-300 rounded bg-white text-sm text-right font-mono focus:outline-none focus:ring-2 focus:ring-indigo-300';
const selectClass = 'px-2 py-1 border border-slate-300 rounded bg-white text-sm text-slate-800';
const btnClass = 'text-xs px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-600 hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-40';
const dangerBtn = 'text-xs px-2.5 py-1 rounded border border-red-200 bg-white text-red-500 hover:bg-red-50';
const cardClass = 'bg-white border border-slate-200 rounded-lg p-4 shadow-sm';
const hintClass = 'text-[10px] text-slate-400 leading-relaxed mt-1';
const sectionClass = 'bg-slate-50 border border-slate-200 rounded-lg p-3';

const COMMAND_LABEL: Record<string, string> = {
    STRIKE: '强攻', GUARD: '结阵', SOOTHE: '疏导', RETREAT: '撤退',
};
const PATTERN_LABEL: Record<string, string> = { BITE: '撕咬', MIST: '侵蚀雾', SHRIEK: '尖啸' };
const POSITION_LABEL: Record<string, string> = { FRONT: '前排', MID: '中坚', REAR: '后援' };
const DEFY_LABEL: Record<string, string> = { WASTE: '浪费行动', SELF_POLLUTION: '自身侵蚀', FRIENDLY_FIRE: '误伤友军' };
const REWARD_LABEL: Record<TideRewardBlockKey, string> = {
    onWin: '胜利', onLoseSanity: '失败 · 理智耗尽', onLoseLine: '失败 · 防线告破',
    onLoseTimeout: '失败 · 回合耗尽', onRetreat: '撤退',
};

/** 数字输入 + 滑杆 + 区间提示（14 张表共用一种控件，用户不用猜哪些能填） */
const NumField: React.FC<{
    label: string;
    value: number | undefined;
    meta: TideNumberFieldMeta;
    onChange: (raw: string) => void;
    danger?: boolean;
}> = ({ label, value, meta, onChange, danger }) => (
    <div>
        <label className={labelClass}>{label}</label>
        <div className="flex items-center gap-2">
            <input type="range" min={meta.min} max={meta.max} step={meta.step ?? 1}
                value={typeof value === 'number' && Number.isFinite(value) ? value : meta.min}
                onChange={e => onChange(e.target.value)}
                className="flex-1 min-w-0 accent-indigo-500" />
            <input type="number" step={meta.step ?? 1} className={`${numInputClass} ${danger ? 'border-red-400 text-red-600' : ''}`}
                value={value ?? ''} onChange={e => onChange(e.target.value)} />
        </div>
        <div className={hintClass}>{meta.hint}（护栏 {meta.min}–{meta.max}）</div>
    </div>
);

/** 一行结算变化：target 固定，stat 由白名单下拉给（没有 pollution） */
const ChangeLine: React.FC<{
    change: StatChange;
    options: readonly { value: string; label: string }[];
    onStat: (stat: string) => void;
    onValue: (raw: string) => void;
    onRemove: () => void;
}> = ({ change, options, onStat, onValue, onRemove }) => (
    <div className="flex items-center gap-1.5 mb-1">
        <select className={selectClass} value={String(change.stat)} onChange={e => onStat(e.target.value)}>
            {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            {!options.some(o => o.value === change.stat) && (
                <option value={String(change.stat)}>{String(change.stat)}</option>
            )}
        </select>
        <input type="number" className={numInputClass} value={change.value}
            onChange={e => onValue(e.target.value)} />
        <button className={dangerBtn} title="清空输入即删除这一项" onClick={onRemove}>×</button>
    </div>
);

/** 五收益块：只编辑真实字段；侵蚀没有输入控件（结束值写回） */
const RewardBlockEditor: React.FC<{
    data: TideData;
    tide: TideEncounter;
    block: TideRewardBlockKey;
    onChange: (d: TideData) => void;
}> = ({ data, tide, block, onChange }) => {
    const [newCharId, setNewCharId] = useState('');
    const [newFlag, setNewFlag] = useState('');
    const rb = tide.rewards?.[block];
    const flags = Object.entries(rb?.setFlags ?? {});
    const charIds = Object.keys(rb?.perSentinelChanges ?? {});
    const playerChanges = rb?.playerChanges ?? [];

    return (
        <div className="border border-slate-200 rounded p-3 bg-white">
            <div className="flex items-center justify-between mb-2">
                <div className="text-xs font-bold text-indigo-600">{REWARD_LABEL[block]}</div>
                <span className="text-[10px] text-slate-400">perSentinelChanges / playerChanges / lineDelta / setFlags / nextEventId / timeCost</span>
            </div>
            <div className="grid grid-cols-3 gap-3 mb-3">
                <NumField label="防线变化" value={rb?.lineDelta} meta={{ key: 'lineDelta', label: '', hint: '', min: -100, max: 100, integer: true }}
                    onChange={v => onChange(patchRewardNumber(data, tide.id, block, 'lineDelta', v))} />
                <NumField label="耗时（小时）" value={rb?.timeCost} meta={{ key: 'timeCost', label: '', hint: '', min: 0, max: 24, integer: true }}
                    onChange={v => onChange(patchRewardNumber(data, tide.id, block, 'timeCost', v))} />
                <div>
                    <label className={labelClass}>后续剧情 id</label>
                    <input className={inputClass} value={rb?.nextEventId ?? ''} placeholder="留空 = 无后续"
                        onChange={e => onChange(setRewardNextEvent(data, tide.id, block, e.target.value))} />
                </div>
            </div>

            <div className="text-xs font-bold text-slate-500 mb-1">各哨兵收益（无侵蚀输入）</div>
            {charIds.map(cid => (
                <div key={cid} className="bg-slate-50 border border-slate-200 rounded p-2 mb-1.5">
                    <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-mono text-slate-600">{cid}</span>
                        <span className="text-[10px] text-slate-400">角色 id 字符串</span>
                    </div>
                    {(rb?.perSentinelChanges?.[cid] ?? []).map((c, i) => (
                        <ChangeLine key={i} change={c} options={TIDE_CHAR_STAT_OPTIONS}
                            onStat={s => onChange(renameRewardStat(data, tide.id, block, 'perSentinel', cid, i, s))}
                            onValue={raw => onChange(setPerSentinelChange(data, tide.id, block, cid, String(c.stat), raw))}
                            onRemove={() => onChange(setPerSentinelChange(data, tide.id, block, cid, String(c.stat), ''))} />
                    ))}
                    <select className={selectClass} value=""
                        onChange={e => {
                            if (!e.target.value) return;
                            // 新增一项：先写一个 0，用户再改数值（0 是合法落盘值，不是假开关）
                            onChange(setPerSentinelChange(data, tide.id, block, cid, e.target.value, '0'));
                        }}>
                        <option value="">＋ 增加收益项</option>
                        {TIDE_CHAR_STAT_OPTIONS.filter(o => !(rb?.perSentinelChanges?.[cid] ?? []).some(c => c.stat === o.value))
                            .map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                </div>
            ))}
            <div className="flex gap-1.5 mb-3">
                <input className={`${inputClass} max-w-[180px]`} value={newCharId} placeholder="角色 id（字符串）"
                    onChange={e => setNewCharId(e.target.value)} />
                <button className={btnClass} disabled={!newCharId.trim()}
                    onClick={() => {
                        onChange(setPerSentinelChange(data, tide.id, block, newCharId.trim(), TIDE_CHAR_STAT_OPTIONS[0].value, '0'));
                        setNewCharId('');
                    }}>＋ 为该角色建一组</button>
            </div>

            <div className="text-xs font-bold text-slate-500 mb-1">玩家收益（无侵蚀输入）</div>
            {playerChanges.map((c, i) => (
                <ChangeLine key={i} change={c} options={TIDE_PLAYER_STAT_OPTIONS}
                    onStat={s => onChange(renameRewardStat(data, tide.id, block, 'player', '', i, s))}
                    onValue={raw => onChange(setPlayerChange(data, tide.id, block, String(c.stat), raw))}
                    onRemove={() => onChange(setPlayerChange(data, tide.id, block, String(c.stat), ''))} />
            ))}
            <select className={`${selectClass} mb-3`} value=""
                onChange={e => { if (e.target.value) onChange(setPlayerChange(data, tide.id, block, e.target.value, '0')); }}>
                <option value="">＋ 增加玩家收益</option>
                {TIDE_PLAYER_STAT_OPTIONS.filter(o => !playerChanges.some(c => c.stat === o.value))
                    .map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>

            <div className="text-xs font-bold text-slate-500 mb-1">剧情标记（flags）</div>
            <div className="flex flex-wrap gap-2 mb-1">
                {flags.map(([k, v]) => (
                    <label key={k} className="flex items-center gap-1 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded px-2 py-1">
                        <input type="checkbox" className="accent-indigo-600" checked={!!v}
                            onChange={e => onChange(setRewardFlag(data, tide.id, block, k, e.target.checked))} />
                        <span className="font-mono">{k}</span>
                    </label>
                ))}
            </div>
            <div className="flex gap-1.5">
                <input className={`${inputClass} max-w-[180px]`} value={newFlag} placeholder="新 flag 键"
                    onChange={e => setNewFlag(e.target.value)} />
                <button className={btnClass} disabled={!newFlag.trim()}
                    onClick={() => { onChange(setRewardFlag(data, tide.id, block, newFlag.trim(), true)); setNewFlag(''); }}>＋ 添加 flag</button>
            </div>
        </div>
    );
};

export const TidePanel: React.FC<Props> = ({ tides, characters, onChange, onRosterChange }) => {
    const [selectedId, setSelectedId] = useState<string | null>(tides.tides?.[0]?.id ?? null);
    const [newCharId, setNewCharId] = useState('');
    const [renameFrom, setRenameFrom] = useState('');
    const [renameTo, setRenameTo] = useState('');
    const [newTutorialCharId, setNewTutorialCharId] = useState('');
    const [newLabelKey, setNewLabelKey] = useState('');
    const [newLabelValue, setNewLabelValue] = useState('');

    const selected = tides.tides?.find(t => t.id === selectedId) ?? null;
    const rosterIds = useMemo(() => (characters ?? []).map(c => String(c.id)), [characters]);
    const orphans = useMemo(() => orphanTideKeys(tides, characters), [tides, characters]);
    const thresholdProblems = useMemo(() => tutorialThresholdProblemsOf(tides), [tides]);
    const windowProblem = (n: number | undefined) => typeof n === 'number' && n > 6;

    /** 只改 tides：所有表单一律走这里，commit 由 EditorApp 统一收口 */
    const patch = (next: TideData) => onChange(next);

    // --- 角色增删 / 改 id（与 characters.json 同一事务）---
    const doRename = () => {
        const a = renameFrom.trim();
        const b = renameTo.trim();
        if (!a || !b || a === b) return;
        if (!window.confirm(`把角色 id「${a}」改成「${b}」？\n\n该角色在虫潮里的门槛覆写、教程覆盖、奖励变化、编队元数据与强制上场名单会一起迁键（旧键归零）。`)) return;
        onRosterChange(
            characters.map(c => (String(c.id) === a ? { ...c, id: b as Character['id'] } : c)),
            renameCharacterKey(tides, a, b),
        );
        setRenameFrom(''); setRenameTo('');
    };
    const doDelete = (id: string) => {
        if (!window.confirm(`删除角色「${id}」？\n\n其在全部虫潮里的门槛覆写 / 教程覆盖 / 奖励变化 / 编队元数据会级联删除，强制上场名单同步移除。`)) return;
        onRosterChange(characters.filter(c => String(c.id) !== id), cascadeRemoveCharacter(tides, id));
    };

    return (
        <div className="h-full flex overflow-hidden">
            {/* 左：虫潮场次列表 + 角色键维护 */}
            <div className="w-[260px] shrink-0 border-r border-slate-200 bg-white overflow-y-auto p-3 custom-scrollbar">
                <div className="flex items-center justify-between mb-2">
                    <h3 className="font-bold text-slate-700 text-sm">虫潮场次（{tides.tides?.length ?? 0}）</h3>
                    <button className={btnClass} onClick={() => {
                        const next = addTide(tides);
                        setSelectedId(next.tides[next.tides.length - 1].id);
                        patch(next);
                    }}>＋ 新建</button>
                </div>
                <div className="space-y-1 mb-4">
                    {(tides.tides ?? []).map(t => (
                        <button key={t.id} onClick={() => setSelectedId(t.id)}
                            className={`w-full text-left px-2 py-2 rounded border text-xs transition-colors ${selectedId === t.id
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-indigo-300'}`}>
                            <div className="font-bold truncate">{t.title || t.id}</div>
                            <div className={`font-mono text-[10px] truncate ${selectedId === t.id ? 'text-indigo-200' : 'text-slate-400'}`}>
                                第 {t.minDay} 天 · {t.tutorial ? '教程' : t.isMain ? '主线' : '普通'} · {t.id}
                            </div>
                        </button>
                    ))}
                </div>

                <div className={sectionClass}>
                    <div className="text-xs font-bold text-slate-600 mb-2">角色键维护（低耦合）</div>
                    <input className={`${inputClass} mb-1.5`} value={newCharId} placeholder="角色 id（文本）"
                        onChange={e => setNewCharId(e.target.value)} />
                    <button className={btnClass + ' w-full'} disabled={!newCharId.trim()}
                        onClick={() => { patch(ensureCharacterConfig(tides, newCharId.trim())); setNewCharId(''); }}>
                        为该角色创建虫潮配置
                    </button>
                    <div className={hintClass}>补编队元数据 + 每场门槛覆写（复制当前门槛，随后逐项改）。新角色不配也合法。</div>
                    <div className="mt-3 text-[11px] font-bold text-slate-500">改角色 id → 配置键迁移</div>
                    <div className="flex flex-col gap-1 mt-1">
                        <input className={inputClass} value={renameFrom} placeholder="旧 id"
                            onChange={e => setRenameFrom(e.target.value)} />
                        <input className={inputClass} value={renameTo} placeholder="新 id"
                            onChange={e => setRenameTo(e.target.value)} />
                        <button className={btnClass} disabled={!renameFrom.trim() || !renameTo.trim()} onClick={doRename}>迁移配置键</button>
                    </div>
                    {orphans.length > 0 && (
                        <div className="mt-3 bg-amber-50 border border-amber-200 rounded p-2">
                            <div className="text-[11px] text-amber-700 font-bold mb-1">⚠ 孤儿角色 id（只提示，不阻断）</div>
                            {orphans.map(id => (
                                <div key={id} className="flex items-center justify-between gap-1 mb-1">
                                    <span className="font-mono text-[10px] text-amber-700 truncate">{id}</span>
                                    <button className="text-[10px] text-amber-700 underline" onClick={() => patch(cascadeRemoveCharacter(tides, id))}>清理</button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* 右：14 张表 */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar bg-slate-50">
                {thresholdProblems.length > 0 && (
                    <div className="bg-red-50 border border-red-300 rounded-lg p-3">
                        <div className="text-xs font-bold text-red-700 mb-1">✗ 教程疏导教学会被演砸（当场报错，保存体检也会拦）</div>
                        {thresholdProblems.map((p, i) => <div key={i} className="text-[11px] text-red-600">· {p}</div>)}
                    </div>
                )}

                {/* 表1 / 表4：全局参数 */}
                <details className={cardClass} open>
                    <summary className="cursor-pointer font-bold text-slate-700 text-sm">① 全局参数（表1）+ 增强公式开关（表4）</summary>
                    <div className="mt-3 grid grid-cols-2 gap-4">
                        {TIDE_GLOBAL_FIELDS.map(f => (
                            <NumField key={f.key} label={f.label} meta={f}
                                value={(tides.globals as unknown as Record<string, number>)?.[f.key]}
                                onChange={v => patch(patchTideGlobal(tides, f.key as keyof typeof tides.globals, v))} />
                        ))}
                    </div>
                    <label className="flex items-center gap-2 mt-3 text-xs text-slate-600">
                        <input type="checkbox" className="accent-indigo-600" checked={!!tides.globals?.masteryOn}
                            onChange={e => patch(setTideGlobalFlag(tides, 'masteryOn', e.target.checked))} />
                        启用攻略程度增强公式（默认关；W1/W2 见上）
                    </label>
                    <div className={hintClass}>tierObey 必须严格大于 tierDiscount，否则三档失去意义；保存前体检会查。</div>
                </details>

                {/* 表2：羁绊分档 */}
                <details className={cardClass}>
                    <summary className="cursor-pointer font-bold text-slate-700 text-sm">② 羁绊分档表（表2）· 只有好感→强度系数，无服从加成</summary>
                    <div className="mt-3 space-y-2">
                        {(tides.bondTiers ?? []).map((t, i) => (
                            <div key={i} className={sectionClass}>
                                <div className="flex items-center gap-2 mb-2">
                                    <span className="text-[11px] font-mono text-slate-400 w-6">#{i + 1}</span>
                                    <input className={inputClass} value={t.label} placeholder="档位名"
                                        onChange={e => patch(patchBondTier(tides, i, { label: e.target.value }))} />
                                    <button className={dangerBtn} onClick={() => patch(removeBondTier(tides, i))}>删除</button>
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    {TIDE_BOND_FIELDS.map(f => (
                                        <NumField key={f.key} label={f.label} meta={f}
                                            value={(t as unknown as Record<string, number>)[f.key]}
                                            onChange={v => {
                                                if (v === '') return; // 空串=输入框半成品，不写
                                                patch(patchBondTier(tides, i,
                                                    { [f.key]: Number(v) } as unknown as Partial<typeof t>));
                                            }} />
                                    ))}
                                </div>
                            </div>
                        ))}
                        <button className={btnClass} onClick={() => patch(addBondTier(tides))}>＋ 加分档</button>
                        <div className={hintClass}>服从加成（obeyBonus）第五轮已删除：这里没有该输入，bondTiers 里也不许有该字段。</div>
                    </div>
                </details>

                {/* 表3：抗命行为 */}
                <details className={cardClass}>
                    <summary className="cursor-pointer font-bold text-slate-700 text-sm">③ 抗命行为表（表3）· 指令 × 三档</summary>
                    <div className="mt-3 space-y-2">
                        {Object.entries(tides.defyBehaviors ?? {}).map(([key, defy]) => (
                            <div key={key} className={sectionClass}>
                                <div className="flex items-center gap-2 mb-2 flex-wrap">
                                    <span className="font-mono text-xs font-bold text-indigo-600">{key}</span>
                                    <select className={selectClass} value={defy.kind}
                                        onChange={e => patch(patchDefy(tides, key, { kind: e.target.value as typeof defy.kind }))}>
                                        {TIDE_DEFY_KINDS.map(k => <option key={k} value={k}>{DEFY_LABEL[k]}（{k}）</option>)}
                                    </select>
                                    <input className={`${inputClass} flex-1 min-w-[160px]`} value={defy.log} placeholder="战斗日志文案"
                                        onChange={e => patch(patchDefy(tides, key, { log: e.target.value }))} />
                                </div>
                                {(defy.changes ?? []).map((c, i) => (
                                    <div key={i} className="flex items-center gap-1.5 mb-1">
                                        <input className={`${inputClass} max-w-[110px]`} value={String(c.target)} title="目标（PLAYER 或角色 id）"
                                            onChange={e => patch(patchDefyChange(tides, key, i, { target: e.target.value as StatChange['target'] }))} />
                                        <input className={`${inputClass} max-w-[110px]`} value={String(c.stat)} title="数值键"
                                            onChange={e => patch(patchDefyChange(tides, key, i, { stat: e.target.value as StatChange['stat'] }))} />
                                        <input type="number" className={numInputClass} value={c.value}
                                            onChange={e => patch(patchDefyChange(tides, key, i, { value: Number(e.target.value) }))} />
                                        <button className={dangerBtn} onClick={() => patch(removeDefyChange(tides, key, i))}>×</button>
                                    </div>
                                ))}
                                <button className={btnClass} onClick={() => patch(addDefyChange(tides, key))}>＋ 效果</button>
                            </div>
                        ))}
                    </div>
                </details>

                {/* 表13 / 表14：全局默认 */}
                <details className={cardClass} open>
                    <summary className="cursor-pointer font-bold text-slate-700 text-sm">⑬ 战场疏导（表13）+ ⑭ 侵蚀上升与失能（表14）· 全局默认</summary>
                    <div className="mt-3 grid grid-cols-2 gap-6">
                        <div className={sectionClass}>
                            <div className="text-xs font-bold text-indigo-600 mb-2">表13 · 战场疏导</div>
                            <div className="space-y-3">
                                {TIDE_SOOTHE_FIELDS.map(f => (
                                    <div key={f.key}>
                                        <NumField label={f.label} meta={f}
                                            value={(tides.sootheRules as unknown as Record<string, number>)?.[f.key]}
                                            danger={f.key === 'sootheWindowRounds' && windowProblem((tides.sootheRules as unknown as Record<string, number>)?.[f.key])}
                                            onChange={v => patch(patchSootheRule(tides, f.key as keyof typeof tides.sootheRules, v))} />
                                        {f.key === 'sootheWindowRounds' && windowProblem((tides.sootheRules as unknown as Record<string, number>)?.[f.key]) && (
                                            <div className="text-[11px] text-red-600 mt-1">✗ 窗口回合硬上限 6，填 &gt;6 保存会被拦下。</div>
                                        )}
                                    </div>
                                ))}
                            </div>
                            <div className={hintClass}>sootheObeyBonus 是窗口期服从加成，与羁绊加成无关。</div>
                        </div>
                        <div className={sectionClass}>
                            <div className="text-xs font-bold text-indigo-600 mb-2">表14 · 侵蚀上升 / 失能</div>
                            <div className="space-y-3">
                                {TIDE_POLLUTION_FIELDS.map(f => (
                                    <NumField key={f.key} label={f.label} meta={f}
                                        value={(tides.pollutionRising as unknown as Record<string, number>)?.[f.key]}
                                        onChange={v => patch(patchPollutionRule(tides, f.key as keyof typeof tides.pollutionRising, v))} />
                                ))}
                            </div>
                            <div className={hintClass}>改失能阈值会立即联动校验教程侵蚀覆盖值（见上方红条）。</div>
                        </div>
                    </div>
                </details>

                {/* 表15 / 15b / 16 / 17 / 18：两层指令与呈现配置 */}
                <details className={cardClass} open>
                    <summary className="cursor-pointer font-bold text-slate-700 text-sm">⑮ 战术阵（表15）+ ⑮b 定位阈值（表15b）+ ⑯ 协同战术（表16）+ ⑰ 总血条（表17）+ ⑱ 日志层级（表18）</summary>
                    <div className="mt-3 grid grid-cols-2 gap-6">
                        <div className={sectionClass}>
                            <div className="text-xs font-bold text-indigo-600 mb-2">表15 · 战术阵系数</div>
                            <div className="space-y-2">
                                {(tides.forms ?? []).map(f => (
                                    <div key={f.formId} className="bg-white border border-slate-200 rounded p-2">
                                        <div className="flex items-center gap-2 mb-2">
                                            <span className="font-mono text-xs font-bold text-indigo-600">{f.formId}</span>
                                            <input className={`${inputClass} max-w-[120px]`} value={f.name}
                                                onChange={e => patch(patchForm(tides, f.formId, { name: e.target.value }))} />
                                            <label className="flex items-center gap-1 text-xs text-slate-600">
                                                <input type="checkbox" className="accent-indigo-600" checked={!!f.tutorialUnlocked}
                                                    onChange={e => patch(setFormUnlocked(tides, f.formId, e.target.checked))} />
                                                教程解锁
                                            </label>
                                        </div>
                                        <div className="grid grid-cols-2 gap-2">
                                            {TIDE_FORM_FIELDS.map(m => (
                                                <NumField key={m.key} label={m.label} meta={m}
                                                    value={(f as unknown as Record<string, number>)[m.key]}
                                                    onChange={v => {
                                                        if (v === '') return;
                                                        patch(patchForm(tides, f.formId, { [m.key]: Number(v) } as unknown as Partial<typeof f>));
                                                    }} />
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <div className={hintClass}>defyDrag 0.8=强攻拖累、1.0=游猎不拖累；协同战术「夹击」发动时不再乘拖累（引擎固定口径，不叠罚）。</div>
                        </div>
                        <div className={sectionClass}>
                            <div className="text-xs font-bold text-indigo-600 mb-2">表15b · 定位阈值</div>
                            <div className="space-y-3">
                                {TIDE_ROLE_FIELDS.map(m => (
                                    <NumField key={m.key} label={m.label} meta={m}
                                        value={(tides.roleThresholds as unknown as Record<string, number>)?.[m.key]}
                                        onChange={v => patch(patchRoleThreshold(tides, m.key as keyof typeof tides.roleThresholds, v))} />
                                ))}
                            </div>
                            <div className="mt-3 text-xs font-bold text-indigo-600 mb-2">表16 · 协同战术 / 单哨兵脆弱性</div>
                            <div className="space-y-3">
                                {TIDE_SYNERGY_FIELDS.map(m => (
                                    <NumField key={m.key} label={m.label} meta={m}
                                        value={(tides.synergy as unknown as Record<string, number>)?.[m.key]}
                                        onChange={v => patch(patchSynergy(tides, m.key as keyof typeof tides.synergy, v))} />
                                ))}
                            </div>
                        </div>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-6">
                        <div className={sectionClass}>
                            <div className="text-xs font-bold text-indigo-600 mb-2">表17 · 总血条呈现</div>
                            <div className="flex items-center gap-2 mb-2">
                                <span className="text-[11px] text-slate-500">口径</span>
                                <select className={selectClass} value={tides.hpConfig?.presentationMode ?? 'AGGREGATE'}
                                    onChange={e => patch(patchHpMode(tides, e.target.value as 'AGGREGATE' | 'WAVE_LOCAL'))}>
                                    {TIDE_HP_MODES.map(m => <option key={m} value={m}>{m}</option>)}
                                </select>
                            </div>
                            <NumField label={TIDE_HP_FIELDS[0].label} meta={TIDE_HP_FIELDS[0]}
                                value={tides.hpConfig?.perUnit}
                                onChange={v => patch(patchHpPerUnit(tides, v))} />
                            <label className={labelClass}>波次横幅模板（{'{N}'}=波号）</label>
                            <input className={inputClass} value={tides.hpConfig?.waveBannerTemplate ?? ''}
                                onChange={e => patch(patchHpTemplate(tides, e.target.value))} />
                        </div>
                        <div className={sectionClass + ' col-span-2'}>
                            <div className="text-xs font-bold text-indigo-600 mb-2">表18 · 日志层级（必进日志 / 只飘字，两清单互斥）</div>
                            <label className={labelClass}>logEvents（逗号分隔）</label>
                            <input className={inputClass} value={(tides.logConfig?.logEvents ?? []).join(', ')}
                                onChange={e => patch(patchLogConfig(tides, {
                                    logEvents: e.target.value.split(/[、,，]/).map(s => s.trim()).filter(Boolean),
                                }))} />
                            <label className={labelClass}>floatEvents（逗号分隔）</label>
                            <input className={inputClass} value={(tides.logConfig?.floatEvents ?? []).join(', ')}
                                onChange={e => patch(patchLogConfig(tides, {
                                    floatEvents: e.target.value.split(/[、,，]/).map(s => s.trim()).filter(Boolean),
                                }))} />
                            <div className="mt-2">
                                <NumField label="日志截断长度" meta={{ key: 'logLineMaxLength', label: '', hint: '每条 ≤1 行的截断字符数', min: 20, max: 200, integer: true }}
                                    value={tides.logConfig?.logLineMaxLength}
                                    onChange={v => {
                                        if (v === '') return;
                                        patch(patchLogConfig(tides, { logLineMaxLength: Number(v) || 60 }));
                                    }} />
                            </div>
                        </div>
                    </div>
                </details>

                {/* 表8 + 角色键维护 */}
                <details className={cardClass}>
                    <summary className="cursor-pointer font-bold text-slate-700 text-sm">⑧ 哨兵编队元数据（表8）· 按角色 id 索引</summary>
                    <div className="mt-3 space-y-2">
                        {Object.entries(tides.sentinelMeta ?? {}).map(([cid, meta]) => (
                            <div key={cid} className={sectionClass + ' flex items-center gap-2 flex-wrap'}>
                                <span className="font-mono text-xs text-slate-600 w-28 truncate" title={cid}>{cid}</span>
                                <select className={selectClass} value={meta.position}
                                    onChange={e => patch(setSentinelMeta(tides, cid, { position: e.target.value as typeof meta.position }))}>
                                    {TIDE_POSITIONS.map(p => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
                                </select>
                                <input className={`${inputClass} max-w-[200px]`} value={(meta.tags ?? []).join('、')} placeholder="标签（顿号分隔）"
                                    onChange={e => patch(setSentinelMeta(tides, cid, { tags: e.target.value.split(/[、,，]/).map(s => s.trim()).filter(Boolean) }))} />
                                <label className="flex items-center gap-1 text-xs text-slate-600">
                                    <input type="checkbox" className="accent-indigo-600" checked={!!meta.availableAtStart}
                                        onChange={e => patch(setSentinelMeta(tides, cid, { availableAtStart: e.target.checked }))} />
                                    开局可用
                                </label>
                                <button className={dangerBtn} onClick={() => doDelete(cid)}>删角色配置</button>
                            </div>
                        ))}
                        <div className="flex gap-1.5">
                            <select className={selectClass} value="" onChange={e => {
                                if (e.target.value) patch(addSentinelMeta(tides, e.target.value));
                            }}>
                                <option value="">＋ 选角色加编队元数据</option>
                                {rosterIds.filter(id => !tides.sentinelMeta?.[id]).map(id => (
                                    <option key={id} value={id}>{characters.find(c => String(c.id) === id)?.name ?? id} · {id}</option>
                                ))}
                            </select>
                            <button className={btnClass} disabled={!newCharId.trim()}
                                onClick={() => { patch(addSentinelMeta(tides, newCharId.trim())); setNewCharId(''); }}>
                                ＋ 按文本 id 添加
                            </button>
                        </div>
                    </div>
                </details>

                {/* 表10：文案 */}
                <details className={cardClass}>
                    <summary className="cursor-pointer font-bold text-slate-700 text-sm">⑩ UI 文案表（表10）· 改完全局生效</summary>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                        {Object.entries(tides.labels ?? {}).map(([k, v]) => (
                            <div key={k} className="flex items-center gap-2">
                                <span className="font-mono text-[11px] text-slate-500 w-28 truncate" title={k}>{k}</span>
                                <input className={inputClass} value={v}
                                    onChange={e => patch(setTideLabel(tides, k, e.target.value))} />
                            </div>
                        ))}
                    </div>
                    <div className={hintClass}>char_前缀键是显示名映射（如 char_ALEX=亚历克斯）：改的是 UI 显示名，数据键与引擎键完全不动。改完全局生效。</div>
                    <div className="flex gap-1.5 mt-3">
                        <input className={`${inputClass} max-w-[160px]`} value={newLabelKey} placeholder="新键，如 obey_XXX"
                            onChange={e => setNewLabelKey(e.target.value)} />
                        <input className={`${inputClass} max-w-[160px]`} value={newLabelValue} placeholder="显示名"
                            onChange={e => setNewLabelValue(e.target.value)} />
                        <button className={btnClass} disabled={!newLabelKey.trim() || !newLabelValue.trim()}
                            onClick={() => { patch(setTideLabel(tides, newLabelKey, newLabelValue)); setNewLabelKey(''); setNewLabelValue(''); }}>＋ 添加文案</button>
                    </div>
                </details>

                {/* 每场虫潮卡片 */}
                {!selected && (
                    <div className={cardClass + ' text-sm text-slate-400'}>左侧选择一场虫潮，或点「＋ 新建」。</div>
                )}
                {selected && (
                    <div className="space-y-4">
                        <div className={cardClass}>
                            <div className="flex items-center gap-2 flex-wrap mb-3">
                                <input className={`${inputClass} flex-1 min-w-[180px]`} value={selected.title}
                                    onChange={e => patch(patchTideMeta(tides, selected.id, { title: e.target.value }))} />
                                <span className="font-mono text-[11px] text-slate-400">{selected.id}</span>
                                <button className={btnClass}
                                    onClick={() => { const next = duplicateTide(tides, selected.id); setSelectedId(next.tides[next.tides.length - 1].id); patch(next); }}>复制本场</button>
                                <button className={dangerBtn} onClick={() => {
                                    if (!window.confirm(`删除虫潮【${selected.title}】？引用它的 startTideId 会变死链，编辑器会在校验区标红。`)) return;
                                    const next = removeTide(tides, selected.id);
                                    setSelectedId(next.tides[0]?.id ?? null);
                                    patch(next);
                                }}>删除本场</button>
                            </div>
                            <div className="grid grid-cols-3 gap-3 mb-3">
                                <NumField label="最早天数（minDay）" value={selected.minDay}
                                    meta={{ key: 'minDay', label: '', hint: '', min: 1, max: 999, integer: true }}
                                    onChange={v => {
                                        if (v === '') return;
                                        patch(patchTideMeta(tides, selected.id, { minDay: Math.max(1, Number(v) || 1) }));
                                    }} />
                                <label className="flex items-center gap-2 text-xs text-slate-600 pt-5">
                                    <input type="checkbox" className="accent-indigo-600" checked={!!selected.tutorial}
                                        onChange={e => patch(patchTideMeta(tides, selected.id, { tutorial: e.target.checked }))} />
                                    教程战（跳过门槛、固定名单）
                                </label>
                                <label className="flex items-center gap-2 text-xs text-slate-600 pt-5">
                                    <input type="checkbox" className="accent-indigo-600" checked={!!selected.isMain}
                                        onChange={e => patch(patchTideMeta(tides, selected.id, { isMain: e.target.checked }))} />
                                    月度主线
                                </label>
                            </div>
                            <label className={labelClass}>开战旁白</label>
                            <textarea className={inputClass} rows={2} value={selected.startNarrative}
                                onChange={e => patch(patchTideMeta(tides, selected.id, { startNarrative: e.target.value }))} />
                        </div>

                        {/* 用户本轮最看重：本场配置六格 */}
                        <div className={cardClass + ' border-indigo-300'}>
                            <div className="text-sm font-bold text-indigo-700 mb-3">本场配置 · 强度三格 + 上场条件三格（逐场不同，保存即落盘）</div>
                            <div className="grid grid-cols-3 gap-5">
                                <div className={sectionClass}>
                                    <div className="text-xs font-bold text-slate-600 mb-2">强度（表5c）</div>
                                    <div className="space-y-3">
                                        {TIDE_STRENGTH_FIELDS.map(f => (
                                            <NumField key={f.key} label={f.label} meta={f}
                                                value={(selected.strength as unknown as Record<string, number>)?.[f.key]}
                                                onChange={v => patch(patchStrengthField(tides, selected.id, f.key as keyof typeof selected.strength, v))} />
                                        ))}
                                    </div>
                                    {selected.waves?.length !== selected.strength?.waveCount && (
                                        <div className="text-[11px] text-amber-600 mt-2">⚠ 波数 {selected.strength?.waveCount} 与 waves[] {selected.waves?.length} 条不一致</div>
                                    )}
                                </div>
                                <div className={sectionClass + ' col-span-2'}>
                                    <div className="text-xs font-bold text-slate-600 mb-2">上场条件（表5b）· 好感 / 侵蚀 / 固执，本场各自一份</div>
                                    <div className="grid grid-cols-3 gap-4">
                                        {TIDE_ELIGIBILITY_FIELDS.map(f => (
                                            <NumField key={f.key} label={f.label} meta={f}
                                                value={(selected.eligibility as unknown as Record<string, number>)?.[f.key]}
                                                onChange={v => patch(patchEligibilityField(tides, selected.id, f.key as keyof typeof selected.eligibility, v))} />
                                        ))}
                                    </div>
                                    <div className="mt-3 border-t border-slate-200 pt-2">
                                        <div className="text-xs font-bold text-slate-500 mb-1">按角色覆写门槛（留空即删掉该条，回到本场全局门槛）</div>
                                        <EligibilityOverrideTable data={tides} tide={selected} onChange={patch}
                                            rosterIds={rosterIds} />
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* 表13/14 逐场覆写 */}
                        <details className={cardClass}>
                            <summary className="cursor-pointer font-bold text-slate-700 text-sm">本场覆写：表13 战场疏导 / 表14 侵蚀与失能（不填走全局默认）</summary>
                            <div className="mt-3 grid grid-cols-2 gap-6">
                                <div className={sectionClass}>
                                    <div className="text-xs font-bold text-indigo-600 mb-2">sootheRulesOverride</div>
                                    {TIDE_SOOTHE_FIELDS.map(f => (
                                        <div key={f.key} className="mb-2">
                                            <NumField label={f.label} meta={f}
                                                value={(selected.sootheRulesOverride as unknown as Record<string, number> | undefined)?.[f.key]}
                                                onChange={v => patch(setSootheOverride(tides, selected.id, f.key as keyof TideSootheRules, v))} />
                                        </div>
                                    ))}
                                    <div className={hintClass}>清空数字输入 = 删除该覆写键（不是写 0 假开关）。</div>
                                </div>
                                <div className={sectionClass}>
                                    <div className="text-xs font-bold text-indigo-600 mb-2">pollutionRisingOverride</div>
                                    {TIDE_POLLUTION_FIELDS.map(f => (
                                        <div key={f.key} className="mb-2">
                                            <NumField label={f.label} meta={f}
                                                value={(selected.pollutionRisingOverride as unknown as Record<string, number> | undefined)?.[f.key]}
                                                onChange={v => patch(setPollutionOverride(tides, selected.id, f.key as keyof TidePollutionRising, v))} />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </details>

                        {/* 表6：波次脚本 */}
                        <details className={cardClass} open>
                            <summary className="cursor-pointer font-bold text-slate-700 text-sm">⑥ 波次脚本（表6）· {selected.waves?.length ?? 0} 波</summary>
                            <div className="mt-3 space-y-2">
                                {(selected.waves ?? []).map((w, i) => (
                                    <div key={i} className={sectionClass}>
                                        <div className="flex items-center gap-2 flex-wrap mb-2">
                                            <span className="text-xs font-bold text-slate-400">第 {w.index} 波</span>
                                            <input type="number" className={numInputClass} value={w.index} title="波次序号"
                                                onChange={e => patch(patchWave(tides, selected.id, i, { index: Number(e.target.value) }))} />
                                            <select className={selectClass} value={w.pattern}
                                                onChange={e => patch(patchWave(tides, selected.id, i, { pattern: e.target.value as typeof w.pattern }))}>
                                                {TIDE_PATTERNS.map(p => <option key={p} value={p}>{PATTERN_LABEL[p]}（{p}）</option>)}
                                            </select>
                                            <input type="number" className={numInputClass} value={w.durability} title="本波耐久"
                                                onChange={e => patch(patchWave(tides, selected.id, i, { durability: Number(e.target.value) }))} />
                                            <input type="number" step={0.05} className={numInputClass} value={w.scale} title="本波系数"
                                                onChange={e => patch(patchWave(tides, selected.id, i, { scale: Number(e.target.value) }))} />
                                            <button className={dangerBtn} onClick={() => patch(removeWave(tides, selected.id, i))}>删除</button>
                                        </div>
                                        <input className={inputClass} value={w.announce} placeholder="播报文案"
                                            onChange={e => patch(patchWave(tides, selected.id, i, { announce: e.target.value }))} />
                                    </div>
                                ))}
                                <button className={btnClass} onClick={() => patch(addWave(tides, selected.id))}>＋ 加一波</button>
                            </div>
                        </details>

                        {/* 表9 / 表9b：教程参数块（按角色 id 字符串） */}
                        {selected.tutorial && (
                            <details className={cardClass + ' border-amber-300'} open>
                                <summary className="cursor-pointer font-bold text-amber-700 text-sm">⑨ 教程脚本 + ⑨b 教程数值覆盖（按角色 id，独立参数块）</summary>
                                <div className="mt-3 space-y-3">
                                    <div className={sectionClass}>
                                        <div className="text-xs font-bold text-slate-600 mb-1">强制上场名单（tutorialSetup.forcedRoster）</div>
                                        <div className="flex flex-wrap gap-1.5">
                                            {rosterIds.map(id => {
                                                const on = selected.tutorialSetup?.forcedRoster?.includes(id) ?? false;
                                                return (
                                                    <label key={id} className={`flex items-center gap-1 text-xs px-2 py-1 rounded border ${on ? 'bg-amber-100 border-amber-300 text-amber-700' : 'bg-white border-slate-200 text-slate-500'}`}>
                                                        <input type="checkbox" className="accent-amber-600" checked={on}
                                                            onChange={e => patch(setForcedRoster(tides, selected.id,
                                                                e.target.checked
                                                                    ? [...(selected.tutorialSetup?.forcedRoster ?? []), id]
                                                                    : (selected.tutorialSetup?.forcedRoster ?? []).filter(x => x !== id)))} />
                                                        {characters.find(c => String(c.id) === id)?.name ?? id} · {id}
                                                    </label>
                                                );
                                            })}
                                        </div>
                                        <div className="flex items-center gap-4 mt-2">
                                            <label className="flex items-center gap-1 text-xs text-slate-600">
                                                <input type="checkbox" className="accent-amber-600" checked={selected.tutorialSetup?.guaranteedWin !== false}
                                                    onChange={e => patch(setTutorialSetup(tides, selected.id, 'guaranteedWin', e.target.checked))} />
                                                教程必胜保底
                                            </label>
                                            <label className="flex items-center gap-1 text-xs text-slate-600">
                                                教学三档
                                                <input type="number" className={numInputClass} value={selected.tutorialSetup?.teachingTiers ?? 3}
                                                    onChange={e => patch(setTutorialSetup(tides, selected.id, 'teachingTiers', e.target.value))} />
                                            </label>
                                        </div>
                                    </div>

                                    <div className={sectionClass}>
                                        <div className="text-xs font-bold text-slate-600 mb-1">每回合提示（表9）</div>
                                        {(selected.tutorialSteps ?? []).map((s, i) => (
                                            <div key={i} className="flex items-center gap-2 mb-1.5">
                                                <input type="number" className={numInputClass} value={s.round} title="回合"
                                                    onChange={e => patch(patchTutorialStep(tides, selected.id, i, { round: Number(e.target.value) }))} />
                                                <input className={`${inputClass} flex-1`} value={s.hint} placeholder="提示文案"
                                                    onChange={e => patch(patchTutorialStep(tides, selected.id, i, { hint: e.target.value }))} />
                                                <select className={selectClass} value={s.forceCommand ?? ''}
                                                    onChange={e => patch(patchTutorialStep(tides, selected.id, i, {
                                                        forceCommand: (e.target.value || undefined) as typeof s.forceCommand,
                                                    }))}>
                                                    <option value="">（不强制）</option>
                                                    {TIDE_COMMANDS.map(c => <option key={c} value={c}>{COMMAND_LABEL[c]}</option>)}
                                                </select>
                                                <button className={dangerBtn} onClick={() => patch(removeTutorialStep(tides, selected.id, i))}>×</button>
                                            </div>
                                        ))}
                                        {(selected.tutorialSteps ?? []).some(s => s.stepId) && (selected.tutorialSteps ?? []).map((s, i) => (
                                            s.stepId ? (
                                                <div key={`m-${i}`} className="bg-white border border-amber-200 rounded p-2 mb-1.5">
                                                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                                                        <span className="font-mono text-[11px] font-bold text-amber-700 w-8">{s.stepId}</span>
                                                        <select className={selectClass} value={s.phase ?? ''}
                                                            onChange={e => patch(patchTutorialStep(tides, selected.id, i, {
                                                                phase: (e.target.value || undefined) as typeof s.phase,
                                                            }))}>
                                                            <option value="">（阶段未定）</option>
                                                            <option value="FORM">编队期</option>
                                                            <option value="BATTLE">战斗期</option>
                                                            <option value="RESULT">结算期</option>
                                                        </select>
                                                        <input className={`${inputClass} max-w-[160px]`} value={s.target ?? ''} placeholder="target（高亮区域）"
                                                            onChange={e => patch(patchTutorialStep(tides, selected.id, i, { target: e.target.value || undefined }))} />
                                                        <input className={`${inputClass} flex-1 min-w-[140px]`} value={s.expectedAction ?? ''} placeholder="expectedAction，如 SELECT_FORM:ASSAULT / SOOTHE:SAMUEL"
                                                            onChange={e => patch(patchTutorialStep(tides, selected.id, i, { expectedAction: e.target.value || undefined }))} />
                                                    </div>
                                                    <input className={inputClass} value={s.correctiveHint ?? ''} placeholder="correctiveHint（纠错提示；缺失会 warn）"
                                                        onChange={e => patch(patchTutorialStep(tides, selected.id, i, { correctiveHint: e.target.value || undefined }))} />
                                                    {!s.correctiveHint && (
                                                        <div className="text-[11px] text-amber-600 mt-1">⚠ 缺 correctiveHint：步骤机只能泛泛提示，建议补一句纠错文案。</div>
                                                    )}
                                                </div>
                                            ) : null
                                        ))}
                                        <button className={btnClass} onClick={() => patch(addTutorialStep(tides, selected.id))}>＋ 加一回合</button>
                                    </div>

                                    <div className={sectionClass}>
                                        <div className="text-xs font-bold text-slate-600 mb-1">教程覆盖表（表9b）· 行 = 角色 id 文本 + 数值 + 强制档 + 疏导教学目标</div>
                                        <div className="flex gap-1.5 mb-2">
                                            <input className={`${inputClass} max-w-[200px]`} value={newTutorialCharId} placeholder="角色 id（字符串）"
                                                onChange={e => setNewTutorialCharId(e.target.value)} />
                                            <button className={btnClass} disabled={!newTutorialCharId.trim()}
                                                onClick={() => { patch(setTutorialOverride(tides, selected.id, newTutorialCharId.trim(), { obeyOverride: 50 })); setNewTutorialCharId(''); }}>
                                                ＋ 新建覆盖行
                                            </button>
                                        </div>
                                        {Object.entries(selected.tutorialOverrides ?? {}).map(([cid, ov]) => {
                                            const threshold = selected.pollutionRisingOverride?.disableThreshold ?? tides.pollutionRising?.disableThreshold ?? 0;
                                            const bad = ov.sootheTeachingTarget === true
                                                && (typeof ov.pollutionOverride !== 'number' || ov.pollutionOverride < threshold);
                                            return (
                                                <div key={cid} className={`border rounded p-2 mb-2 ${bad ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white'}`}>
                                                    <div className="flex items-center gap-2 mb-2 flex-wrap">
                                                        <span className="font-mono text-xs font-bold text-slate-600">{cid}</span>
                                                        <button className={dangerBtn}
                                                            onClick={() => patch(setTutorialOverride(tides, selected.id, cid, {
                                                                forceCommand: undefined, obeyOverride: undefined, pollutionOverride: undefined,
                                                                sootheTeachingTarget: undefined, statOverrides: undefined,
                                                            }))}>删该行</button>
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-3">
                                                        <NumField label="服从度覆盖" value={ov.obeyOverride}
                                                            meta={{ key: 'obeyOverride', label: '', hint: '', min: 0, max: 100, integer: true }}
                                                            onChange={v => patch(setTutorialOverride(tides, selected.id, cid, { obeyOverride: v === '' ? undefined : Number(v) }))} />
                                                        <NumField label="教程侵蚀覆盖值" value={ov.pollutionOverride} danger={bad}
                                                            meta={{ key: 'pollutionOverride', label: '', hint: '', min: 0, max: 100, integer: true }}
                                                            onChange={v => patch(setTutorialOverride(tides, selected.id, cid, { pollutionOverride: v === '' ? undefined : Number(v) }))} />
                                                    </div>
                                                    <div className="flex items-center gap-3 mt-2 flex-wrap">
                                                        <label className="flex items-center gap-1 text-xs text-slate-600">
                                                            强制档
                                                            <select className={selectClass} value={ov.forceCommand ?? ''}
                                                                onChange={e => patch(setTutorialOverride(tides, selected.id, cid, {
                                                                    forceCommand: (e.target.value || undefined) as typeof ov.forceCommand,
                                                                }))}>
                                                                <option value="">（按公式判）</option>
                                                                {TIDE_COMMANDS.map(c => <option key={c} value={c}>{COMMAND_LABEL[c]}</option>)}
                                                            </select>
                                                        </label>
                                                        <label className="flex items-center gap-1 text-xs text-slate-600">
                                                            <input type="checkbox" className="accent-amber-600" checked={!!ov.sootheTeachingTarget}
                                                                onChange={e => patch(setTutorialOverride(tides, selected.id, cid, { sootheTeachingTarget: e.target.checked }))} />
                                                            疏导教学目标（开局失能）
                                                        </label>
                                                    </div>
                                                    {TIDE_TUTORIAL_STAT_OPTIONS.map(o => (
                                                        <div key={o.value} className="flex items-center gap-2 mt-1">
                                                            <span className="text-[11px] text-slate-500 w-16">{o.label}覆盖</span>
                                                            <input type="number" className={numInputClass} value={ov.statOverrides?.[o.value] ?? ''}
                                                                onChange={e => patch(setTutorialStatOverride(tides, selected.id, cid, o.value, e.target.value))} />
                                                        </div>
                                                    ))}
                                                    {bad && (
                                                        <div className="text-[11px] text-red-600 mt-1">✗ 覆盖值 {String(ov.pollutionOverride)} &lt; 本场失能阈值 {threshold}，开局不会失能，疏导教学演不成。</div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            </details>
                        )}

                        {/* 表7：五收益块 */}
                        <details className={cardClass}>
                            <summary className="cursor-pointer font-bold text-slate-700 text-sm">⑦ 五收益块（表7）· 侵蚀走结束值写回，无 ±侵蚀输入</summary>
                            <div className="mt-3 space-y-3">
                                {TIDE_REWARD_BLOCKS.map(block => (
                                    <RewardBlockEditor key={block} data={tides} tide={selected} block={block} onChange={patch} />
                                ))}
                                <div className={hintClass}>方案明令禁止「结算±侵蚀」控件：胜/败块配了也不会生效，所以这里不提供。</div>
                            </div>
                        </details>
                    </div>
                )}
            </div>
        </div>
    );
};

/** 每场门槛的按角色覆写表：角色 id 文本输入 + 三项数字，留空删行 */
const EligibilityOverrideTable: React.FC<{
    data: TideData;
    tide: TideEncounter;
    onChange: (d: TideData) => void;
    rosterIds: string[];
}> = ({ data, tide, onChange, rosterIds }) => {
    const [draft, setDraft] = useState('');
    return (
        <div>
            {Object.entries(tide.eligibilityOverrides ?? {}).map(([cid, ov]) => (
                <div key={cid} className="flex items-center gap-2 mb-1.5 flex-wrap bg-white border border-slate-200 rounded px-2 py-1.5">
                    <span className="font-mono text-[11px] text-slate-600 w-28 truncate" title={cid}>{cid}</span>
                    {TIDE_ELIGIBILITY_FIELDS.map(f => (
                        <label key={f.key} className="flex items-center gap-1 text-[11px] text-slate-500">
                            {f.label}
                            <input type="number" className={numInputClass} value={ov[f.key as keyof typeof ov] as number | undefined}
                                onChange={e => onChange(setEligibilityOverride(data, tide.id, cid, f.key as keyof typeof ov, e.target.value))} />
                        </label>
                    ))}
                    <button className={dangerBtn} onClick={() => onChange(removeEligibilityOverride(data, tide.id, cid))}>删</button>
                </div>
            ))}
            <div className="flex gap-1.5">
                <input className={`${inputClass} max-w-[180px]`} value={draft} placeholder="角色 id（可手填）"
                    onChange={e => setDraft(e.target.value)} list="tide-elig-roster" />
                <datalist id="tide-elig-roster">
                    {rosterIds.map(id => <option key={id} value={id} />)}
                </datalist>
                <button className={btnClass} disabled={!draft.trim()} onClick={() => {
                    // 复制本场全局门槛作为新行的初值，用户随后逐项改
                    for (const f of TIDE_ELIGIBILITY_FIELDS) {
                        onChange(setEligibilityOverride(data, tide.id, draft.trim(), f.key as keyof typeof tide.eligibility,
                            String((tide.eligibility as unknown as Record<string, number>)[f.key])));
                    }
                    setDraft('');
                }}>＋ 为该角色建覆写</button>
            </div>
        </div>
    );
};
