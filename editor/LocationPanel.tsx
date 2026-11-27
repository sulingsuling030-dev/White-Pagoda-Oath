// ============================================================
// editor/LocationPanel.tsx — 地图 / 地点编辑
//
// 左：地点列表（新建 / 复制 / 删除）
// 右：地点字段 + 该地点下的行动（增删改，含数值变化与触发条件）
//
// 【为什么「地点」和「房间」不做成两页】
// 游戏里的宿舍房间并不持有自己的行动数据：DormPage 是拿 LOCATIONS 里 DORM 的
// actions、按家具的 actionIds 过滤后渲染按钮 —— 家具只是 DORM.actions 的一套
// UI 投影。所以这一页（含 DORM）同时覆盖了「地点行动」和「房间行动」。
// 半完成的家具系统不进编辑器：它没有 UI、没有校验、没有 sanitize，塞进来只会
// 在数据契约里造出一个「看起来支持、实际不生效」的假开关。
//
// 【本轮不做 special 的下拉选择】
// special 是本轮刚就位的数据字段，engine 还没实现。保存前有 validateContentDoc
// 兜底：非法值会被剔除并提示，写不出坏数据。等 engine 真正兑现后再补 UI。
//
// ⚠️ 全篇铁律（比上面每一条都重要）
// 每一处改动都必须写成 `{ ...原对象, 要改的字段 }`，
// 绝不允许 `{ id, label, description, ... }` 这种逐字段重建 ——
// 重建会把 condition / disabledText / special，以及将来新增但编辑器还没建模的
// 字段，在保存时被静默抹掉。编辑器对 action 没有任何「未建模字段」保护，
// 这条全靠写对。docToDataFiles 也只是 JSON.stringify，不做字段白名单重建。
// ============================================================

import React, { useState } from 'react';
import {
    GameLocation, LocationAction, LocationId, CharacterId, ZoneId,
    StatChange, ActionCondition, GameEvent, CombatData, CombatEncounter, TideData,
} from '../types';
import { PLAYER_STATS, CHAR_STATS, COMPARISONS } from './model';
// 表单的更新逻辑在 locationForm.ts（纯模块，能被 node 直接 import 做断言）。
// JSX 里一律只调用它们，绝不自己拼对象 —— 理由见该文件头注释。
import {
    patchLocationFields, patchActionFields, appendChange, patchChangeAt,
    removeChangeAt, setActionCondition, setActionCooldownHours,
} from './locationForm';
// 「此处战斗」的表单逻辑同样住在纯模块 editor/combatForm.ts（理由同上）。
// 列表直接用 engine/combatRoll.ts 的 encountersAtLocation —— 编辑器不再写第二份
// 「按地点过滤」，否则引擎改了判定、这里没跟上就是静默失效。
import {
    CHANCE_PRESETS, dangerBadgeOf, listEncountersAt, patchEncounterFields,
    patchEncounterEntry, setEncounterChance, addEncounterAt, duplicateEncounter,
    removeEncounter, mountsOfEncounter, setActionStartCombatId, persistentActionDraftOf,
    orphanEncountersOf,
    COMBAT_GLOBAL_FIELDS, patchCombatGlobal, patchCombatTier, tierProblemsOf,
    REWARD_OUTCOMES, REWARD_FIELDS, patchEncounterReward,
} from './combatForm';
// 虫潮入口的写入点同样住在纯模块里（删键口径与 setActionStartCombatId 一致）。
import { setActionStartTideId } from './tideForm';

interface Props {
    locations: GameLocation[];
    characters: { id: CharacterId; name: string }[];
    /** 战斗数据（第 6 个文件）—— 「此处战斗」区块写它 */
    combats: CombatData;
    /** 虫潮数据（第 9 个文件）—— 常驻虫潮入口的写入点 */
    tides: TideData;
    /** 剧情事件：只为展示「一次性入口」谁在引用这场战斗 */
    events: GameEvent[];
    onChange: (locations: GameLocation[]) => void;
    onCombatsChange: (combats: CombatData) => void;
}

// --- 样式（与 CharacterPanel / UnlockPanel 保持一致）---
const labelClass = 'block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5';
const inputClass = 'w-full px-3 py-2 border border-slate-300 rounded bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300';
const selectClass = inputClass;
const cardClass = 'bg-white border border-slate-200 rounded-lg p-4 space-y-3';
const sectionTitleClass = 'text-xs font-bold text-slate-400 uppercase tracking-widest mb-2';
const hintClass = 'text-[11px] text-slate-400 leading-relaxed';
const addBtnClass = 'text-xs px-2.5 py-1.5 rounded border border-dashed border-indigo-300 text-indigo-600 hover:bg-indigo-50 transition-colors';
const removeBtnClass = 'text-slate-400 hover:text-red-500 px-1.5 text-base leading-none';

/** 分区（中文名取自游戏内 MapScreen 的 ZONE_CONFIG） */
const ZONES: { value: ZoneId; label: string }[] = [
    { value: 'WHITE_CORE', label: '核心枢纽' },
    { value: 'WARM_HEARTH', label: '生活中心' },
    { value: 'IRON_CAGE', label: '军事禁区' },
    { value: 'GRAY_ZONE', label: '底层暗域' },
];

/** 主题色常用值（locations.json 里正在用的那些；也可以手填别的 Tailwind 类） */
const THEME_PRESETS = [
    'border-slate-500 text-slate-500',
    'border-slate-400 text-slate-600',
    'border-red-500 text-red-500',
    'border-red-900 text-red-900',
    'border-green-500 text-green-500',
    'border-blue-500 text-blue-500',
    'border-purple-500 text-purple-500',
    'border-purple-800 text-purple-800',
    'border-teal-500 text-teal-500',
    'border-lime-900 text-lime-900',
    'border-yellow-700 text-yellow-700',
    'border-gray-400 text-gray-500',
];

const emptyLocation = (id: string): GameLocation => ({
    id: id as LocationId,
    name: '新地点',
    description: '',
    narrative: '',
    themeColor: 'border-slate-500 text-slate-500',
    zone: 'WARM_HEARTH',
    openHour: 0,
    closeHour: 24,
    actions: [],
    travelStaminaCost: 0,
    entrySanityCost: 0,
});

const emptyAction = (id: string): LocationAction => ({
    id,
    label: '新行动',
    description: '',
    staminaCost: 0,
    timeCost: 1,
    changes: [],
    resultLog: '',
});

const generateLocationId = (locations: GameLocation[]): string => {
    let n = 1;
    let id = 'NEW_LOCATION_1';
    while (locations.some(l => String(l.id) === id)) { n++; id = `NEW_LOCATION_${n}`; }
    return id;
};

const generateActionId = (loc: GameLocation): string => {
    const base = String(loc.id).toLowerCase();
    let n = 1;
    let id = `${base}_action_1`;
    while ((loc.actions ?? []).some(a => a.id === id)) { n++; id = `${base}_action_${n}`; }
    return id;
};

const zoneLabel = (z: string): string => ZONES.find(x => x.value === z)?.label ?? z;

// ---------------------------------------------------------------
// 数值变化（StatChange[]）
// ---------------------------------------------------------------

const ChangeRow: React.FC<{
    change: StatChange;
    characters: { id: CharacterId; name: string }[];
    onPatch: (p: Partial<StatChange>) => void;
    onRemove: () => void;
}> = ({ change, characters, onPatch, onRemove }) => {
    const statList = change.target === 'PLAYER' ? PLAYER_STATS : CHAR_STATS;
    return (
        <div className="flex items-center gap-2 flex-wrap bg-slate-50 border border-slate-200 rounded p-2">
            <select className={selectClass} value={change.target}
                onChange={e => {
                    const target = e.target.value as StatChange['target'];
                    // 换对象时把属性重置为对方列表的第一个，避免残留非法属性
                    onPatch({ target, stat: (target === 'PLAYER' ? PLAYER_STATS[0].key : CHAR_STATS[0].key) as StatChange['stat'] });
                }}>
                <option value="PLAYER">玩家</option>
                {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select className={selectClass} value={change.stat}
                onChange={e => onPatch({ stat: e.target.value as StatChange['stat'] })}>
                {statList.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
            <input type="number" className={`${inputClass} w-20`} value={change.value}
                onChange={e => onPatch({ value: Number(e.target.value) })} />
            <span className="text-xs text-slate-400">（负数 = 减少）</span>
            <button className={removeBtnClass} title="删除这条变化" onClick={onRemove}>×</button>
        </div>
    );
};

// ---------------------------------------------------------------
// 触发条件（ActionCondition：单个数值判断 或 剧情标记判断）
// ---------------------------------------------------------------

const ConditionEditor: React.FC<{
    condition: ActionCondition;
    onChange: (c: ActionCondition) => void;
    onRemove: () => void;
}> = ({ condition, onChange, onRemove }) => {
    const byFlag = condition.flag !== undefined;
    return (
        <div className="space-y-2 bg-slate-50 border border-slate-200 rounded p-2">
            <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-slate-500 w-16">判断方式</span>
                <select className={selectClass} value={byFlag ? 'flag' : 'stat'}
                    onChange={e => {
                        // 两种方式互斥：切换时把另一种的字段清掉（undefined 会被 JSON 丢掉）
                        onChange(e.target.value === 'flag'
                            ? { ...condition, stat: undefined, flag: condition.flag ?? 'new_flag', value: true }
                            : { ...condition, flag: undefined, stat: condition.stat ?? 'stamina', value: 0 });
                    }}>
                    <option value="stat">按数值判断</option>
                    <option value="flag">按剧情标记判断</option>
                </select>
                <select className={selectClass} value={condition.comparison}
                    onChange={e => onChange({ ...condition, comparison: e.target.value as ActionCondition['comparison'] })}>
                    {COMPARISONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
                <button className={removeBtnClass} title="删除条件" onClick={onRemove}>×</button>
            </div>
            {byFlag ? (
                <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-slate-500 w-16">标记名</span>
                    <input className={`${inputClass} flex-1 min-w-[180px] font-mono`} value={condition.flag ?? ''}
                        placeholder="如 dark_net_invited"
                        onChange={e => onChange({ ...condition, flag: e.target.value })} />
                    <span className="text-xs text-slate-500">为</span>
                    <select className={selectClass} value={String(condition.value === true)}
                        onChange={e => onChange({ ...condition, value: e.target.value === 'true' })}>
                        <option value="true">已设立（true）</option>
                        <option value="false">未设立（false）</option>
                    </select>
                </div>
            ) : (
                <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-slate-500 w-16">属性</span>
                    <select className={selectClass} value={condition.stat ?? 'stamina'}
                        onChange={e => onChange({ ...condition, stat: e.target.value as ActionCondition['stat'] })}>
                        {PLAYER_STATS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                    </select>
                    <span className="text-xs text-slate-500">阈值</span>
                    <input type="number" className={`${inputClass} w-24`} value={Number(condition.value)}
                        onChange={e => onChange({ ...condition, value: Number(e.target.value) })} />
                </div>
            )}
        </div>
    );
};

// ---------------------------------------------------------------
// 主面板
// ---------------------------------------------------------------

export const LocationPanel: React.FC<Props> = ({
    locations, characters = [], combats, tides, events = [], onChange, onCombatsChange,
}) => {
    const [selectedId, setSelectedId] = useState<string | null>(locations[0]?.id ?? null);
    const selected = locations.find(l => String(l.id) === selectedId) ?? null;
    /** 展开的行动 id（null = 全部收起） */
    const [openActionId, setOpenActionId] = useState<string | null>(null);
    /** 展开的战斗 id（null = 全部收起） */
    const [openCombatId, setOpenCombatId] = useState<string | null>(null);
    /** 战斗全局数值卡片的展开状态（默认收起：它影响所有战斗，不常改） */
    const [showGlobals, setShowGlobals] = useState(false);

    const actions = selected?.actions ?? [];
    /** 面板上唯一写回 onChange 的出口：所有改动都经由它落到选中的地点 */
    const applyToSelected = (fn: (loc: GameLocation) => GameLocation) => {
        if (!selected) return;
        onChange(locations.map(l => String(l.id) === String(selected.id) ? fn(l) : l));
    };
    const patch = (p: Partial<GameLocation>) => applyToSelected(loc => patchLocationFields(loc, p));
    const setActions = (list: LocationAction[]) => patch({ actions: list });
    const patchAction = (id: string, p: Partial<LocationAction>) => applyToSelected(loc => patchActionFields(loc, id, p));

    const createLocation = () => {
        const id = generateLocationId(locations);
        onChange([...locations, emptyLocation(id)]);
        setSelectedId(id);
        setOpenActionId(null);
    };

    const duplicateLocation = () => {
        if (!selected) return;
        const id = generateLocationId(locations);
        const copy: GameLocation = JSON.parse(JSON.stringify({ ...selected, id: id as LocationId, name: selected.name + '（副本）' }));
        onChange([...locations, copy]);
        setSelectedId(id);
        setOpenActionId(null);
    };

    const deleteLocation = () => {
        if (!selected) return;
        if (!window.confirm(`确定删除地点【${selected.name}】吗？\n\n注意：剧情（ENTER 触发器）、解锁规则、角色常驻地点都可能引用它，编辑器会在校验区提示。`)) return;
        onChange(locations.filter(l => String(l.id) !== String(selected.id)));
        setSelectedId(locations.find(l => String(l.id) !== String(selected.id))?.id ?? null);
        setOpenActionId(null);
    };

    const addAction = () => {
        if (!selected) return;
        const id = generateActionId(selected);
        setActions([...actions, emptyAction(id)]);
        setOpenActionId(id);
    };

    const duplicateAction = (a: LocationAction) => {
        if (!selected) return;
        const id = generateActionId(selected);
        const copy: LocationAction = JSON.parse(JSON.stringify({ ...a, id, label: a.label + '（副本）' }));
        setActions([...actions, copy]);
        setOpenActionId(id);
    };

    const deleteAction = (a: LocationAction) => {
        if (!window.confirm(`确定删除行动【${a.label}】吗？\n\n注意：剧情的 ACTION 触发器、家具按钮都可能引用这个 id，删了会失效。`)) return;
        setActions(actions.filter(x => x.id !== a.id));
    };

    // --- 此处战斗（写的是第 6 个数据文件 combats.json）---
    const combatsAt = selected ? listEncountersAt(combats, selected.id) : [];
    /** 手改 JSON 写错 locationId 的遭遇：它们不出现在任何地点的列表里，但引擎照 roll */
    const orphans = orphanEncountersOf(combats, locations);
    /** 面板上写回 combats 的唯一出口 */
    const patchCombats = (fn: (c: CombatData) => CombatData) => onCombatsChange(fn(combats));
    const charName = (id: CharacterId): string =>
        characters.find(c => c.id === id)?.name ?? String(id);

    const addCombat = () => {
        if (!selected || characters.length === 0) return;
        const next = addEncounterAt(combats, selected.id, characters[0].id);
        onCombatsChange(next);
        // 新建的那一场默认展开：否则用户点完「新增」什么都没发生
        const fresh = next.encounters?.[next.encounters.length - 1];
        if (fresh) setOpenCombatId(fresh.id);
    };

    const duplicateCombat = (enc: CombatEncounter) => patchCombats(c => duplicateEncounter(c, enc.id));

    const deleteCombat = (enc: CombatEncounter) => {
        const m = mountsOfEncounter(enc, locations, events);
        const usedBy = [
            m.persistentActionId ? `地点行动 ${m.persistentActionId}` : '',
            ...m.eventRefs.map(r => `剧情 ${r.eventId}`),
        ].filter(Boolean).join('、');
        if (!window.confirm(`确定删除战斗【${enc.title}】吗？\n\n`
            + (usedBy ? `注意：${usedBy} 还挂在这场战斗上，删掉后它们会变成死链（编辑器会在校验区标红）。\n\n` : '')
            + '这是「此处战斗」里的删除，不会动地点行动和剧情本身。')) return;
        patchCombats(c => removeEncounter(c, enc.id));
    };

    /** 常驻入口：把这场战斗挂成本地点的一条行动（玩家点了就打，不存在「点了没中」） */
    const mountPersistent = (enc: CombatEncounter) => {
        if (!selected) return;
        const draft = persistentActionDraftOf(selected, enc);
        onChange(locations.map(l => String(l.id) === String(selected.id)
            ? { ...l, actions: [...(l.actions ?? []), draft] } : l));
        setOpenActionId(draft.id);
    };

    /** 取消常驻挂载：把行动恢复成普通行动（删掉 startCombatId 这个键，不是写成空串） */
    const unmountPersistent = (actionId: string) => {
        if (!selected) return;
        onChange(locations.map(l => String(l.id) === String(selected.id)
            ? setActionStartCombatId(l, actionId, '') : l));
    };

    const dupId = locations.some(l => l !== selected && String(l.id) === String(selected?.id));

    return (
        <div className="h-full flex overflow-hidden">
            {/* 左：地点列表 */}
            <div className="w-64 shrink-0 border-r border-slate-200 bg-white flex flex-col">
                <div className="p-3 border-b border-slate-200 space-y-2">
                    <button onClick={createLocation}
                        className="w-full py-2 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold transition-colors">
                        + 新建地点
                    </button>
                </div>
                <div className="flex-1 overflow-y-auto">
                    {locations.length === 0 && (
                        <div className="p-6 text-center text-xs text-slate-400">还没有地点</div>
                    )}
                    {locations.map(l => (
                        <button key={String(l.id)} onClick={() => { setSelectedId(String(l.id)); setOpenActionId(null); }}
                            className={`w-full text-left px-3 py-2.5 border-b border-slate-100 transition-colors ${String(l.id) === selectedId
                                ? 'bg-indigo-50 border-l-4 border-l-indigo-500'
                                : 'hover:bg-slate-50 border-l-4 border-l-transparent'}`}>
                            <div className="text-sm font-bold text-slate-800 truncate">{l.name}</div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[10px] text-slate-400 font-mono truncate">{String(l.id)}</span>
                                <span className="text-[10px] px-1.5 rounded bg-slate-100 text-slate-500 shrink-0">{zoneLabel(String(l.zone))}</span>
                                <span className="text-[10px] text-slate-400 shrink-0">{l.actions?.length ?? 0} 行动</span>
                            </div>
                        </button>
                    ))}
                </div>
            </div>

            {/* 右：编辑区 */}
            <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
                {!selected ? (
                    <div className="h-full flex items-center justify-center text-slate-400 text-sm">
                        从左侧选择一个地点，或点击「新建地点」
                    </div>
                ) : (
                    <div className="max-w-3xl space-y-5">
                        {/* 基本信息 */}
                        <div className={cardClass}>
                            <div className={sectionTitleClass}>基本信息</div>
                            <div>
                                <label className={labelClass}>地点 id</label>
                                <input className={`${inputClass} font-mono`} value={String(selected.id)}
                                    onChange={e => patch({ id: e.target.value as LocationId })} />
                                <div className={hintClass}>
                                    英文大写 + 下划线，全项目唯一。改名后游戏里所有引用它的地方都要跟着改；
                                    新增的 id 若还没在 types.ts 的 LocationId 里登记，运行 npm test 会提醒你（A14）。
                                </div>
                                {dupId && <div className="text-xs text-red-500 mt-1">⚠ 与其它地点 id 重复了</div>}
                            </div>
                            <div>
                                <label className={labelClass}>地点名称</label>
                                <input className={inputClass} value={selected.name}
                                    onChange={e => patch({ name: e.target.value })} />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className={labelClass}>所属分区</label>
                                    <select className={selectClass} value={String(selected.zone)}
                                        onChange={e => patch({ zone: e.target.value as ZoneId })}>
                                        {ZONES.map(z => <option key={z.value} value={z.value}>{z.label}</option>)}
                                    </select>
                                    <div className={hintClass}>决定地图上的分组与配色</div>
                                </div>
                                <div>
                                    <label className={labelClass}>主题色</label>
                                    <input className={`${inputClass} font-mono`} value={selected.themeColor}
                                        onChange={e => patch({ themeColor: e.target.value })} />
                                    <div className="flex flex-wrap gap-1 mt-1.5">
                                        {THEME_PRESETS.map(t => (
                                            <button key={t} title={t}
                                                onClick={() => patch({ themeColor: t })}
                                                className={`w-5 h-5 rounded border-2 ${t} ${selected.themeColor === t ? 'ring-2 ring-indigo-400' : ''}`}>
                                            </button>
                                        ))}
                                    </div>
                                    <div className={hintClass}>Tailwind 类名（边框色 + 文字色），点上方色块可快速选用</div>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className={labelClass}>开放时间（0-24）</label>
                                    <input type="number" className={inputClass} value={selected.openHour}
                                        onChange={e => patch({ openHour: Number(e.target.value) })} />
                                </div>
                                <div>
                                    <label className={labelClass}>关闭时间（0-24）</label>
                                    <input type="number" className={inputClass} value={selected.closeHour}
                                        onChange={e => patch({ closeHour: Number(e.target.value) })} />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className={labelClass}>前往消耗体力</label>
                                    <input type="number" className={inputClass} value={selected.travelStaminaCost}
                                        onChange={e => patch({ travelStaminaCost: Number(e.target.value) })} />
                                </div>
                                <div>
                                    <label className={labelClass}>进入消耗理智</label>
                                    <input type="number" className={inputClass} value={selected.entrySanityCost}
                                        onChange={e => patch({ entrySanityCost: Number(e.target.value) })} />
                                </div>
                            </div>
                        </div>

                        {/* 文案 */}
                        <div className={cardClass}>
                            <div className={sectionTitleClass}>文案</div>
                            <div>
                                <label className={labelClass}>简介（列表 / 卡片上显示）</label>
                                <textarea rows={2} className={inputClass} value={selected.description}
                                    onChange={e => patch({ description: e.target.value })} />
                            </div>
                            <div>
                                <label className={labelClass}>进入时的氛围描写</label>
                                <textarea rows={4} className={inputClass} value={selected.narrative}
                                    onChange={e => patch({ narrative: e.target.value })} />
                                <div className={hintClass}>进入地点时打在日志里的一段文字</div>
                            </div>
                        </div>

                        {/* 战斗全局数值（所有战斗共用）—— 写的是 combats.json 的
                            globals 与 tiers。与「此处战斗」同页（N2：战斗的事都在
                            地图地点页办），但它不属于任何单个地点，所以放在卡片最上方。 */}
                        <div className={cardClass}>
                            <button className="w-full flex items-center justify-between"
                                onClick={() => setShowGlobals(v => !v)}>
                                <span className={sectionTitleClass + ' mb-0'}>战斗全局数值（所有战斗共用）</span>
                                <span className="text-[10px] text-slate-400">{showGlobals ? '▲ 收起' : '▼ 展开'}</span>
                            </button>
                            {showGlobals && (
                                <>
                                    <div className={hintClass}>
                                        改的是 combats.json 的 globals 与 tiers：16 个系数 + 侵蚀度回涨档位，对<b>全部</b>战斗生效。
                                        除「防御·减伤系数」外都必须是整数；留空或填非数字不会被写入。
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        {COMBAT_GLOBAL_FIELDS.map(f => (
                                            <div key={f.key}>
                                                <label className={labelClass}>{f.label}</label>
                                                <input type="number" step={f.integer ? 1 : 0.05} className={inputClass}
                                                    value={combats.globals?.[f.key] ?? ''}
                                                    onChange={e => patchCombats(c => patchCombatGlobal(c, f.key, e.target.value))} />
                                                <div className={hintClass}>{f.hint}（护栏 {f.min}–{f.max}）</div>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="pt-1 border-t border-slate-100">
                                        <div className={sectionTitleClass}>侵蚀度回涨档位（每回合他自动回涨多少）</div>
                                        {(combats.tiers ?? []).map((t, i) => (
                                            <div key={i} className="flex items-center gap-2 flex-wrap bg-slate-50 border border-slate-200 rounded p-2 mb-1.5">
                                                <input className={`${inputClass} w-24`} value={t.label} title="档位名"
                                                    onChange={e => patchCombats(c => patchCombatTier(c, i, { label: e.target.value }))} />
                                                <span className="text-xs text-slate-500">侵蚀度 ≤</span>
                                                <input type="number" className={`${inputClass} w-20`} value={t.maxPollution}
                                                    onChange={e => patchCombats(c => patchCombatTier(c, i, { maxPollution: Number(e.target.value) }))} />
                                                <span className="text-xs text-slate-500">每回合回涨</span>
                                                <input type="number" className={`${inputClass} w-20`} value={t.regen}
                                                    onChange={e => patchCombats(c => patchCombatTier(c, i, { regen: Number(e.target.value) }))} />
                                            </div>
                                        ))}
                                        {tierProblemsOf(combats.tiers ?? []).map((p, i) => (
                                            <div key={i} className="text-xs text-red-600">⚠ {p}</div>
                                        ))}
                                        <div className={hintClass}>
                                            契约：固定 4 档、上界严格递增、最后一档上界 = 100；
                                            上面的「胜利线」必须恒等于第一档的上界（保存前体检会查）。
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>

                        {/* 此处战斗 —— 写的是第 6 个数据文件 combats.json。
                            主语是「地点」：用户在这里增删的是「这个地点上会发生什么战斗」，
                            不是「战斗列表 + 选一个地点挂上去」（方案 §8）。 */}
                        <div className={cardClass}>
                            <div className="flex items-center justify-between">
                                <div className={sectionTitleClass + ' mb-0'}>此处战斗（{combatsAt.length}）</div>
                                <button className={addBtnClass} onClick={addCombat}>+ 在此布置战斗</button>
                            </div>

                            {combatsAt.length === 0 ? (
                                <div className="flex items-center justify-between px-3 py-2.5 rounded border border-dashed border-slate-300 bg-slate-50">
                                    <span className="text-xs text-slate-500">
                                        未布置战斗（安全区）—— 玩家走进来不会撞见任何遭遇。
                                    </span>
                                    <button className={addBtnClass} onClick={addCombat}>+ 在此布置战斗</button>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    {combatsAt.map(enc => {
                                        const open = openCombatId === enc.id;
                                        const badge = dangerBadgeOf(enc.entry?.chance);
                                        const m = mountsOfEncounter(enc, locations, events);
                                        // 类型是「挂在哪」的副产品，底层没有 kind 字段：
                                        // 挂成地点行动 = 常驻（点了就打）；挂了 chance = 随机；事件选项挂它 = 一次性。
                                        const kinds = [
                                            m.persistentActionId ? '常驻' : '',
                                            m.random ? '随机' : '',
                                            m.eventRefs.length > 0 ? '一次性' : '',
                                        ].filter(Boolean);
                                        const presetValue = enc.entry?.chance === undefined
                                            ? 'SAFE'
                                            : String(CHANCE_PRESETS.find(p => p.value === enc.entry?.chance)?.value ?? enc.entry?.chance);
                                        return (
                                            <div key={enc.id} className="border border-slate-200 rounded-lg overflow-hidden">
                                                <div className="flex items-center gap-2 px-3 py-2 bg-slate-50">
                                                    <button className="flex-1 text-left flex items-center gap-2"
                                                        onClick={() => setOpenCombatId(open ? null : enc.id)}>
                                                        <span className="text-sm">{badge.icon}</span>
                                                        <span className="text-sm font-bold text-slate-800">{enc.title}</span>
                                                        <span className="text-[10px] text-slate-400 font-mono">{enc.id}</span>
                                                        <span className="text-[10px] px-1.5 rounded bg-slate-200 text-slate-600">{charName(enc.characterId)}</span>
                                                        {kinds.length > 0
                                                            ? <span className="text-[10px] px-1.5 rounded bg-indigo-100 text-indigo-700">{kinds.join(' / ')}</span>
                                                            : <span className="text-[10px] px-1.5 rounded bg-amber-100 text-amber-700">未挂载</span>}
                                                    </button>
                                                    <span className="text-[10px] text-slate-400">{open ? '▲' : '▼'}</span>
                                                </div>
                                                {open && (
                                                    <div className="p-3 space-y-3 border-t border-slate-200">
                                                        <div className="grid grid-cols-2 gap-3">
                                                            <div>
                                                                <label className={labelClass}>战斗名</label>
                                                                <input className={inputClass} value={enc.title}
                                                                    onChange={e => patchCombats(c => patchEncounterFields(c, enc.id, { title: e.target.value }))} />
                                                            </div>
                                                            <div>
                                                                <label className={labelClass}>战斗 id</label>
                                                                <input className={`${inputClass} font-mono`} value={enc.id}
                                                                    onChange={e => patchCombats(c => patchEncounterFields(c, enc.id, { id: e.target.value }))} />
                                                                <div className={hintClass}>地点行动 / 剧情选项按这个 id 引用它</div>
                                                            </div>
                                                        </div>

                                                        <div>
                                                            <label className={labelClass}>对手</label>
                                                            <select className={selectClass} value={String(enc.characterId)}
                                                                onChange={e => patchCombats(c => patchEncounterFields(c, enc.id, { characterId: e.target.value as CharacterId }))}>
                                                                {characters.map(ch => (
                                                                    <option key={String(ch.id)} value={String(ch.id)}>{ch.name}</option>
                                                                ))}
                                                            </select>
                                                        </div>

                                                        {/* 开场白 —— startNarrative，玩家进战斗时看到的那段话。
                                                            新建的战斗默认是空串（进场一片空白），所以放在显眼位置。 */}
                                                        <div>
                                                            <label className={labelClass}>开场白（进战斗时显示）</label>
                                                            <textarea rows={4} className={inputClass} value={enc.startNarrative ?? ''}
                                                                placeholder="例：训练场的金属撞击声停了。他背对着你站着，肩膀在抖……"
                                                                onChange={e => patchCombats(c => patchEncounterFields(c, enc.id, { startNarrative: e.target.value }))} />
                                                            <div className={hintClass}>留空的话，玩家进战斗时这里会是一片空白。</div>
                                                        </div>

                                                        {/* 所在地点 —— 「由编辑器在地图内安排战斗」的
                                                            另一半：只能增删改、不能挪，不算安排完。 */}
                                                        <div>
                                                            <label className={labelClass}>所在地点</label>
                                                            <select className={selectClass} value={String(enc.entry?.locationId ?? '')}
                                                                onChange={e => patchCombats(c => patchEncounterEntry(c, enc.id, { locationId: e.target.value as LocationId }))}>
                                                                <option value="">（未指定 —— 这场不会出现在任何地点的列表里）</option>
                                                                {locations.map(l => (
                                                                    <option key={String(l.id)} value={String(l.id)}>{l.name}（{String(l.id)}）</option>
                                                                ))}
                                                            </select>
                                                            <div className={hintClass}>
                                                                挪到别的地点，这场就从当前列表移到那边去。
                                                            </div>
                                                        </div>

                                                        {/* 概率：只有五档预设，不给自由小数输入 ——
                                                            0.35 / 35 / 35% 三种写法都可能填错，而填错不报错，
                                                            只会静默变成另一个游戏。 */}
                                                        <div>
                                                            <label className={labelClass}>遇到它的概率</label>
                                                            <select className={selectClass} value={presetValue}
                                                                onChange={e => {
                                                                    const v = e.target.value;
                                                                    const chance = v === 'SAFE' ? null : Number(v);
                                                                    patchCombats(c => setEncounterChance(c, enc.id, chance));
                                                                }}>
                                                                {CHANCE_PRESETS.map(p => (
                                                                    <option key={p.label} value={p.value === null ? 'SAFE' : String(p.value)}>
                                                                        {p.label} — {p.hint}
                                                                    </option>
                                                                ))}
                                                                {!CHANCE_PRESETS.some(p => p.value === enc.entry?.chance) && enc.entry?.chance !== undefined && (
                                                                    <option value={String(enc.entry?.chance)}>
                                                                        自定义 {Math.round((enc.entry?.chance ?? 0) * 100)}%
                                                                    </option>
                                                                )}
                                                            </select>
                                                            <div className={hintClass}>
                                                                徽标 {badge.icon} {badge.label} 由这个概率算出来，不是单独设的开关。
                                                                选「安全」＝ 不参与随机（数据里会删掉这个概率字段），但仍然可以被挂成地点行动或剧情选项。
                                                            </div>
                                                        </div>

                                                        <div className="grid grid-cols-2 gap-3">
                                                            <div>
                                                                <label className={labelClass}>他的侵蚀度至少</label>
                                                                <input type="number" className={inputClass} value={enc.entry?.minPollution ?? 0}
                                                                    onChange={e => patchCombats(c => patchEncounterEntry(c, enc.id, { minPollution: Number(e.target.value) }))} />
                                                                <div className={hintClass}>低于这个数就打不起来</div>
                                                            </div>
                                                            <div>
                                                                <label className={labelClass}>你的理智至少</label>
                                                                <input type="number" className={inputClass} value={enc.entry?.minSanity ?? 0}
                                                                    onChange={e => patchCombats(c => patchEncounterEntry(c, enc.id, { minSanity: Number(e.target.value) }))} />
                                                                <div className={hintClass}>低于这个数就打不起来</div>
                                                            </div>
                                                        </div>

                                                        {/* 结算收益 —— rewards 四结局块的数值字段。
                                                            剧情标记（setFlags）与后续剧情（nextEventId）暂不建模：
                                                            编辑器不碰它们，保存时原样保留（patchEncounterReward 是
                                                            展开合并，不会抹掉未建模字段）。 */}
                                                        <div className="pt-1 border-t border-slate-100">
                                                            <div className={sectionTitleClass}>结算收益（四种结局各一份）</div>
                                                            <div className={hintClass + ' mb-2'}>
                                                                填 0 = 这一项不变；正数加、负数减。剧情标记、后续剧情这两个进阶字段暂需手改 JSON，这里改了别的也不会丢。
                                                            </div>
                                                            {REWARD_OUTCOMES.map(o => (
                                                                <div key={o.key} className="mb-2 rounded border border-slate-200 bg-slate-50 p-2.5">
                                                                    <div className="text-xs font-bold text-slate-600 mb-1.5">
                                                                        {o.label}
                                                                        <span className="ml-2 font-normal text-slate-400">{o.hint}</span>
                                                                    </div>
                                                                    <div className="grid grid-cols-4 gap-2">
                                                                        {REWARD_FIELDS.map(f => (
                                                                            <div key={f.key}>
                                                                                <label className="block text-[10px] text-slate-400 mb-0.5" title={f.hint}>{f.label}</label>
                                                                                <input type="number" step={1} className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                                                    value={Number((enc.rewards?.[o.key] as unknown as Record<string, unknown> | undefined)?.[f.key] ?? 0)}
                                                                                    onChange={e => patchCombats(c => patchEncounterReward(c, enc.id, o.key, f.key, e.target.value))} />
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>

                                                        {/* 常驻入口：挂成本地点的一条行动 */}
                                                        <div className="pt-1 border-t border-slate-100">
                                                            <div className={sectionTitleClass}>常驻入口（点了就打）</div>
                                                            {m.persistentActionId ? (
                                                                <div className="flex items-center justify-between text-xs">
                                                                    <span className="text-slate-600">
                                                                        已挂在本地点行动 <b>{m.persistentActionId}</b> 上。
                                                                    </span>
                                                                    <button className="text-xs px-2.5 py-1 rounded border border-slate-200 text-slate-500 hover:border-red-300 hover:text-red-500"
                                                                        onClick={() => unmountPersistent(m.persistentActionId!)}>取消挂载</button>
                                                                </div>
                                                            ) : (
                                                                <button className={addBtnClass} onClick={() => mountPersistent(enc)}>
                                                                    + 在本地点加一个「进入这场战斗」的行动
                                                                </button>
                                                            )}
                                                            <div className={hintClass}>
                                                                常驻 = 玩家点了那个行动就直接开打，不存在「点了没中」。
                                                            </div>
                                                        </div>

                                                        {m.eventRefs.length > 0 && (
                                                            <div className="pt-1 border-t border-slate-100">
                                                                <div className={sectionTitleClass}>一次性入口（剧情选项）</div>
                                                                <div className="text-xs text-slate-600">
                                                                    {m.eventRefs.map(r => `剧情 ${r.eventId}：${r.choiceText}`).join('；')}
                                                                </div>
                                                                <div className={hintClass}>在「剧情事件」页的选项里改。</div>
                                                            </div>
                                                        )}

                                                        <div className="flex gap-2 pt-1 border-t border-slate-100">
                                                            <button className="text-xs px-3 py-1.5 rounded border border-slate-200 text-slate-500 hover:border-indigo-300 hover:text-indigo-600"
                                                                onClick={() => duplicateCombat(enc)}>复制这场</button>
                                                            <button className="text-xs px-3 py-1.5 rounded border border-slate-200 text-red-500 hover:border-red-300 hover:bg-red-50"
                                                                onClick={() => deleteCombat(enc)}>删除这场</button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            {/* 僵尸遭遇：locationId 不在地点列表里 —— 它们不出现在任何
                                「此处战斗」列表里（列表按地点过滤），但引擎照常 roll。
                                不单独列出来，用户根本不知道自己有这么一场编辑不到的战斗。 */}
                            {orphans.length > 0 && (
                                <div className="mt-2 rounded border border-red-300 bg-red-50 p-3 space-y-2">
                                    <div className="text-xs font-bold text-red-700">
                                        ⚠ {orphans.length} 场战斗挂在不存在的地点上（编辑不到，但引擎仍会触发）
                                    </div>
                                    {orphans.map(enc => (
                                        <div key={enc.id} className="flex items-center gap-2">
                                            <span className="text-xs text-red-700 shrink-0">
                                                {enc.title}
                                                <span className="ml-1 text-[10px] font-mono text-red-500">
                                                    {String(enc.entry?.locationId ?? '（空）')}
                                                </span>
                                            </span>
                                            <select className="flex-1 px-2 py-1 border border-red-300 rounded bg-white text-xs"
                                                value={String(enc.entry?.locationId ?? '')}
                                                onChange={e => patchCombats(c => patchEncounterEntry(c, enc.id, { locationId: e.target.value as LocationId }))}>
                                                <option value="">（未指定）</option>
                                                {locations.map(l => (
                                                    <option key={String(l.id)} value={String(l.id)}>{l.name}（{String(l.id)}）</option>
                                                ))}
                                            </select>
                                        </div>
                                    ))}
                                    <div className="text-[11px] text-red-600 leading-relaxed">
                                        选一个真实地点把它挪回去，它才会重新出现在那个地点的「此处战斗」列表里。
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* 行动 */}
                        <div className={cardClass}>
                            <div className="flex items-center justify-between">
                                <div className={sectionTitleClass + ' mb-0'}>可执行行动（{actions.length}）</div>
                                <button className={addBtnClass} onClick={addAction}>+ 新建行动</button>
                            </div>
                            {actions.length === 0 && (
                                <div className="text-xs text-slate-400">这个地点还没有行动，玩家进来会无事可做。</div>
                            )}
                            <div className="space-y-2">
                                {actions.map(a => {
                                    const open = openActionId === a.id;
                                    return (
                                        <div key={a.id} className="border border-slate-200 rounded-lg overflow-hidden">
                                            <div className="flex items-center gap-2 px-3 py-2 bg-slate-50">
                                                <button className="flex-1 text-left flex items-center gap-2"
                                                    onClick={() => setOpenActionId(open ? null : a.id)}>
                                                    <span className="text-sm font-bold text-slate-800">{a.label}</span>
                                                    <span className="text-[10px] text-slate-400 font-mono">{a.id}</span>
                                                    {a.condition && <span className="text-[10px] px-1.5 rounded bg-amber-100 text-amber-700">有条件</span>}
                                                    {a.changes?.length > 0 && <span className="text-[10px] px-1.5 rounded bg-emerald-100 text-emerald-700">改 {a.changes.length} 项数值</span>}
                                                </button>
                                                <span className="text-[10px] text-slate-400">{open ? '▲' : '▼'}</span>
                                            </div>
                                            {open && (
                                                <div className="p-3 space-y-3 border-t border-slate-200">
                                                    <div className="grid grid-cols-2 gap-3">
                                                        <div>
                                                            <label className={labelClass}>行动 id</label>
                                                            <input className={`${inputClass} font-mono`} value={a.id}
                                                                onChange={e => patchAction(a.id, { id: e.target.value })} />
                                                            <div className={hintClass}>剧情的 ACTION 触发器按这个 id 引用它</div>
                                                        </div>
                                                        <div>
                                                            <label className={labelClass}>按钮文字</label>
                                                            <input className={inputClass} value={a.label}
                                                                onChange={e => patchAction(a.id, { label: e.target.value })} />
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <label className={labelClass}>行动说明</label>
                                                        <input className={inputClass} value={a.description ?? ''}
                                                            onChange={e => patchAction(a.id, { description: e.target.value })} />
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-3">
                                                        <div>
                                                            <label className={labelClass}>消耗体力</label>
                                                            <input type="number" className={inputClass} value={a.staminaCost}
                                                                onChange={e => patchAction(a.id, { staminaCost: Number(e.target.value) })} />
                                                        </div>
                                                        <div>
                                                            <label className={labelClass}>消耗小时</label>
                                                            <input type="number" step="0.5" className={inputClass} value={a.timeCost}
                                                                onChange={e => patchAction(a.id, { timeCost: Number(e.target.value) })} />
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <label className={labelClass}>冷却小时数</label>
                                                        <input type="number" min={0} step={1} className={inputClass}
                                                            value={a.cooldownHours ?? ''}
                                                            placeholder="留空 = 不冷却（或用引擎默认）"
                                                            onChange={e => applyToSelected(loc => setActionCooldownHours(loc, a.id, e.target.value))} />
                                                        <p className="mt-1 text-[11px] text-slate-400 leading-snug">
                                                            做完后要等几小时才能再做一次。<b>留空</b>表示不冷却；
                                                            少数行动（如沙发休息）引擎里有默认值，这里填了就以这里为准。
                                                        </p>
                                                    </div>
                                                    <div>
                                                        <label className={labelClass}>结果日志</label>
                                                        <textarea rows={2} className={inputClass} value={a.resultLog ?? ''}
                                                            onChange={e => patchAction(a.id, { resultLog: e.target.value })} />
                                                        <div className={hintClass}>执行后打在日志里的话</div>
                                                    </div>

                                                    {/* 常驻战斗入口 —— 这就是「挂成地点行动 = 常驻」的写入点。
                                                        留空 = 普通行动（数据里删掉这个键，不是写成空串）。 */}
                                                    <div>
                                                        <label className={labelClass}>进入战斗（可选）</label>
                                                        <select className={selectClass} value={a.startCombatId ?? ''}
                                                            onChange={e => applyToSelected(loc => setActionStartCombatId(loc, a.id, e.target.value))}>
                                                            <option value="">（不进战斗 — 普通行动）</option>
                                                            {(combats?.encounters ?? []).map(enc => (
                                                                <option key={enc.id} value={enc.id}>
                                                                    {enc.title}（{enc.id}）
                                                                </option>
                                                            ))}
                                                        </select>
                                                        <div className={hintClass}>
                                                            选了之后，玩家点这个行动就直接开打 —— 这就是「常驻战斗」，
                                                            不存在「点了没中」。战斗本身在上面的「此处战斗」里改。
                                                        </div>
                                                    </div>
                                                    {/* 常驻虫潮入口 —— 挂 startTideId，与 startCombatId 并列。
                                                        留空 = 普通行动（删键，不写空串）。 */}
                                                    <div>
                                                        <label className={labelClass}>进入虫潮（可选）</label>
                                                        <select className={selectClass} value={a.startTideId ?? ''}
                                                            onChange={e => applyToSelected(loc => setActionStartTideId(loc, a.id, e.target.value))}>
                                                            <option value="">（不进虫潮 — 普通行动）</option>
                                                            {(tides?.tides ?? []).map(t => (
                                                                <option key={t.id} value={t.id}>
                                                                    {t.title || t.id}（{t.id}）
                                                                </option>
                                                            ))}
                                                        </select>
                                                        <div className={hintClass}>
                                                            点这个行动直接进入虫潮战；强度 / 门槛在「虫潮配置」页签改。
                                                            id 查不到 tides.json 时校验区报死链。
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <label className={labelClass}>不可用时的提示（可选）</label>
                                                        <input className={inputClass} value={a.disabledText ?? ''}
                                                            placeholder="留空 = 不显示提示"
                                                            onChange={e => patchAction(a.id, { disabledText: e.target.value || undefined })} />
                                                    </div>

                                                    {/* 数值变化 */}
                                                    <div>
                                                        <div className={sectionTitleClass}>数值变化</div>
                                                        {(a.changes ?? []).map((c, ci) => (
                                                            <div key={ci} className="mb-1.5">
                                                                <ChangeRow change={c} characters={characters}
                                                                    onPatch={p => applyToSelected(loc => patchChangeAt(loc, a.id, ci, p))}
                                                                    onRemove={() => applyToSelected(loc => removeChangeAt(loc, a.id, ci))} />
                                                            </div>
                                                        ))}
                                                        <button className={addBtnClass}
                                                            onClick={() => applyToSelected(loc => appendChange(loc, a.id, { target: 'PLAYER', stat: 'stamina', value: 0 }))}>+ 添加数值变化</button>
                                                    </div>

                                                    {/* 触发条件 */}
                                                    <div>
                                                        <div className={sectionTitleClass}>触发条件（可选）</div>
                                                        {a.condition ? (
                                                            <ConditionEditor condition={a.condition}
                                                                onChange={c => applyToSelected(loc => setActionCondition(loc, a.id, c))}
                                                                onRemove={() => applyToSelected(loc => setActionCondition(loc, a.id, undefined))} />
                                                        ) : (
                                                            <button className={addBtnClass}
                                                                onClick={() => applyToSelected(loc => setActionCondition(loc, a.id, { stat: 'stamina', comparison: 'gte', value: 0 }))}>+ 添加触发条件</button>
                                                        )}
                                                        <div className={hintClass}>不满足条件时按钮变灰（并显示上面的「不可用提示」）</div>
                                                    </div>

                                                    <div className="flex gap-2 pt-1 border-t border-slate-100">
                                                        <button className="text-xs px-3 py-1.5 rounded border border-slate-200 text-slate-500 hover:border-indigo-300 hover:text-indigo-600"
                                                            onClick={() => duplicateAction(a)}>复制这个行动</button>
                                                        <button className="text-xs px-3 py-1.5 rounded border border-slate-200 text-red-500 hover:border-red-300 hover:bg-red-50"
                                                            onClick={() => deleteAction(a)}>删除行动</button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* 地点级操作 */}
                        <div className="flex gap-2 pb-4">
                            <button className="text-xs px-3 py-1.5 rounded border border-slate-200 text-slate-500 hover:border-indigo-300 hover:text-indigo-600"
                                onClick={duplicateLocation}>复制这个地点</button>
                            <button className="text-xs px-3 py-1.5 rounded border border-slate-200 text-red-500 hover:border-red-300 hover:bg-red-50"
                                onClick={deleteLocation}>删除地点</button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};
