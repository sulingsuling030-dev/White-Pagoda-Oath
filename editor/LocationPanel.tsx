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
    StatChange, ActionCondition,
} from '../types';
import { PLAYER_STATS, CHAR_STATS, COMPARISONS } from './model';

interface Props {
    locations: GameLocation[];
    characters: { id: CharacterId; name: string }[];
    onChange: (locations: GameLocation[]) => void;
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

// ---------------------------------------------------------------
// 更新用的纯函数（刻意从 JSX 里提出来）
//
// 理由：上面那条「未建模字段不许被抹掉」的铁律，光靠人眼审稿守不住 ——
// 下一个改这个面板的人很容易顺手写成逐字段重建。提成纯函数后可以被脚本直接
// import 实跑断言（.tsx 里的 JSX 不能被 node 导入，但纯函数可以跟着文件一起
// 被 esbuild 打包后跑）。JSX 里一律只调用这些函数，不自己拼对象。
// ---------------------------------------------------------------

/** 改地点的若干字段 */
export const patchLocationFields = (loc: GameLocation, p: Partial<GameLocation>): GameLocation =>
    ({ ...loc, ...p });

/** 改某个行动的若干字段 */
export const patchActionFields = (
    loc: GameLocation, actionId: string, p: Partial<LocationAction>,
): GameLocation => patchLocationFields(loc, {
    actions: (loc.actions ?? []).map(a => a.id === actionId ? { ...a, ...p } : a),
});

/** 追加一条数值变化 */
export const appendChange = (loc: GameLocation, actionId: string, change: StatChange): GameLocation =>
    patchLocationFields(loc, {
        actions: (loc.actions ?? []).map(a => a.id === actionId
            ? { ...a, changes: [...(a.changes ?? []), change] } : a),
    });

/** 改第 index 条数值变化 */
export const patchChangeAt = (
    loc: GameLocation, actionId: string, index: number, p: Partial<StatChange>,
): GameLocation => patchLocationFields(loc, {
    actions: (loc.actions ?? []).map(a => a.id === actionId
        ? { ...a, changes: (a.changes ?? []).map((c, i) => i === index ? { ...c, ...p } : c) } : a),
});

/** 删掉第 index 条数值变化 */
export const removeChangeAt = (loc: GameLocation, actionId: string, index: number): GameLocation =>
    patchLocationFields(loc, {
        actions: (loc.actions ?? []).map(a => a.id === actionId
            ? { ...a, changes: (a.changes ?? []).filter((_, i) => i !== index) } : a),
    });

/** 设置 / 清除触发条件（传 undefined = 清除） */
export const setActionCondition = (
    loc: GameLocation, actionId: string, condition: ActionCondition | undefined,
): GameLocation => patchActionFields(loc, actionId, { condition });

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

export const LocationPanel: React.FC<Props> = ({ locations, characters = [], onChange }) => {
    const [selectedId, setSelectedId] = useState<string | null>(locations[0]?.id ?? null);
    const selected = locations.find(l => String(l.id) === selectedId) ?? null;
    /** 展开的行动 id（null = 全部收起） */
    const [openActionId, setOpenActionId] = useState<string | null>(null);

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
                                                        <label className={labelClass}>结果日志</label>
                                                        <textarea rows={2} className={inputClass} value={a.resultLog ?? ''}
                                                            onChange={e => patchAction(a.id, { resultLog: e.target.value })} />
                                                        <div className={hintClass}>执行后打在日志里的话</div>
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
