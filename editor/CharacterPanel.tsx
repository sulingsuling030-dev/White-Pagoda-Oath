// ============================================================
// editor/CharacterPanel.tsx — 角色档案编辑器
//
// 左：角色列表（新建 / 复制 / 删除）
// 右：全字段可视化编辑
//   · 基础身份  姓名 / 职阶 / 等级 / 阵营 / 主题色 / 简介 / 标签
//   · 精神体    名称 / 种类 / 状态 / 描述
//   · 档案条目  年龄 / 身高 / 生日 / 喜欢 / 厌恶 / 台词 / 背景 / 秘密
//   · 数值初值  各项养成数值的初始值
//   · 出场设置  权限等级 / 状态 / 常驻地点
//
// 保存后新角色会自动出现在游戏的档案、通讯录和地图 NPC 列表里。
// ============================================================

import React, { useMemo, useState } from 'react';
import {
    Character, CharacterId, CharacterClass, Affiliation, BindingStatus, LocationId,
    CalendarData,
} from '../types';
import { emptyCharacter, generateCharacterId, characterListOf, UnlockData } from './model';
import { ConditionBuilder } from './ConditionBuilder';
import { AppearancePanel } from './AppearancePanel';
import { AppearanceScheduleMap, AppearanceClock } from './appearanceForm';
import { collectKnownFlags } from './sandbox';

interface Props {
    characters: Character[];
    locations: { id: LocationId; name: string }[];
    events: { id: string; title: string }[];
    onChange: (chars: Character[]) => void;
    /** 角色作息（落在 calendar.json，不挂 Character —— 挂上去会被老档静默覆盖） */
    schedules: AppearanceScheduleMap;
    calendar: CalendarData;
    /** 沙盒时钟，供作息卡片做实时预览 */
    clock: AppearanceClock;
    /** 解锁规则（只为收集「剧情标记」候选，让作息卡片的条件下拉有值可选） */
    unlocks: UnlockData;
    onSchedulesChange: (next: AppearanceScheduleMap) => void;
}

const labelClass = 'block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5';
const inputClass = 'w-full px-3 py-2 border border-slate-300 rounded bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300';
const selectClass = inputClass;
const cardClass = 'bg-white border border-slate-200 rounded-lg p-4 space-y-3';
const sectionTitleClass = 'text-xs font-bold text-slate-400 uppercase tracking-widest mb-2';

/** 可编辑的数值字段（左=字段名，右=显示名） */
const EDITABLE_STATS: { key: keyof Character; label: string }[] = [
    { key: 'stability', label: '精神阈值' },
    { key: 'shielding', label: '屏障强度' },
    { key: 'pollution', label: '污染度' },
    { key: 'resonance', label: '共鸣度' },
    { key: 'obedience', label: '臣服度' },
    { key: 'paranoia', label: '偏执度' },
    { key: 'brutality', label: '暴戾值' },
    { key: 'craving', label: '渴求度' },
    { key: 'sanity', label: '理智' },
];

/** 可编辑的档案条目 */
const PROFILE_FIELDS: { key: keyof NonNullable<Character['profile']>; label: string; multiline?: boolean; placeholder: string }[] = [
    { key: 'age', label: '年龄', placeholder: '如 27 / 外表约 27' },
    { key: 'height', label: '身高', placeholder: '如 192cm' },
    { key: 'birthday', label: '生日', placeholder: '如 3月14日' },
    { key: 'likes', label: '喜欢', placeholder: '如 高强度训练、安静的屋顶' },
    { key: 'dislikes', label: '厌恶', placeholder: '如 被怜悯、狭窄的空间' },
    { key: 'quote', label: '代表台词', placeholder: '角色标志性的一句话' },
    { key: 'background', label: '背景经历', multiline: true, placeholder: '角色的过去、加入白塔的缘由……' },
    { key: 'secret', label: '隐藏信息', multiline: true, placeholder: '需要在剧情中逐步揭露的内容……' },
];

const THEME_COLORS = [
    'bg-red-500', 'bg-orange-500', 'bg-amber-500', 'bg-green-500',
    'bg-teal-500', 'bg-cyan-500', 'bg-blue-600', 'bg-indigo-500',
    'bg-violet-500', 'bg-purple-500', 'bg-pink-500', 'bg-slate-700',
];

export const CharacterPanel: React.FC<Props> = ({
    characters, locations, events, onChange, schedules, calendar, clock, unlocks, onSchedulesChange,
}) => {
    const [selectedId, setSelectedId] = useState<CharacterId | null>(characters[0]?.id ?? null);
    const selected = characters.find(c => c.id === selectedId) ?? null;
    const knownFlags = useMemo(() => collectKnownFlags(events, unlocks), [events, unlocks]);

    const patch = (p: Partial<Character>) => {
        if (!selected) return;
        onChange(characters.map(c => c.id === selected.id ? { ...c, ...p } : c));
    };

    const patchBeast = (p: Partial<Character['quantumBeast']>) =>
        patch({ quantumBeast: { ...(selected?.quantumBeast ?? { name: '', type: '', status: '', description: '' }), ...p } });

    const patchProfile = (p: Partial<NonNullable<Character['profile']>>) =>
        patch({ profile: { ...(selected?.profile ?? {}), ...p } });

    const createCharacter = () => {
        const id = generateCharacterId(characters);
        const next = emptyCharacter(id, '新角色');
        onChange([...characters, next]);
        setSelectedId(id as CharacterId);
    };

    const duplicateCharacter = () => {
        if (!selected) return;
        const id = generateCharacterId(characters);
        const copy: Character = JSON.parse(JSON.stringify({ ...selected, id, name: selected.name + '（副本）' }));
        onChange([...characters, copy]);
        setSelectedId(id as CharacterId);
    };

    const deleteCharacter = () => {
        if (!selected) return;
        if (!window.confirm(`确定删除角色【${selected.name}】吗？\n\n注意：引用了该角色的剧情（选项效果、解锁条件）会失效，编辑器会在校验区提示。`)) return;
        onChange(characters.filter(c => c.id !== selected.id));
        setSelectedId(characters.find(c => c.id !== selected.id)?.id ?? null);
    };

    return (
        <div className="h-full flex overflow-hidden">
            {/* 左：角色列表 */}
            <div className="w-64 shrink-0 border-r border-slate-200 bg-white flex flex-col">
                <div className="p-3 border-b border-slate-200">
                    <button onClick={createCharacter}
                        className="w-full py-2 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold transition-colors">
                        + 新建角色
                    </button>
                </div>
                <div className="flex-1 overflow-y-auto">
                    {characters.length === 0 && (
                        <div className="p-6 text-center text-xs text-slate-400">还没有角色</div>
                    )}
                    {characters.map(c => (
                        <button key={c.id} onClick={() => setSelectedId(c.id)}
                            className={`w-full text-left px-3 py-2.5 border-b border-slate-100 transition-colors ${c.id === selectedId
                                ? 'bg-indigo-50 border-l-4 border-l-indigo-500'
                                : 'hover:bg-slate-50 border-l-4 border-l-transparent'}`}>
                            <div className="flex items-center gap-2">
                                <span className={`w-6 h-6 rounded-full shrink-0 ${c.themeColor}`} />
                                <span className="font-bold text-sm text-slate-800 truncate">{c.name}</span>
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
                                {c.id} · {c.class} · {c.rank}
                            </div>
                        </button>
                    ))}
                </div>
            </div>

            {/* 右：表单 */}
            <div className="flex-1 overflow-y-auto p-6 custom-scrollbar bg-slate-50">
                {selected ? (
                    <div className="max-w-3xl space-y-4">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <span className={`w-10 h-10 rounded-full shrink-0 ${selected.themeColor}`} />
                                <div>
                                    <h2 className="text-lg font-bold text-slate-800">{selected.name}</h2>
                                    <p className="text-[10px] font-mono text-slate-400">{selected.id}</p>
                                </div>
                            </div>
                            <div className="flex gap-2">
                                <button onClick={duplicateCharacter}
                                    className="text-xs px-3 py-2 rounded border border-slate-300 text-slate-600 hover:bg-slate-50">复制</button>
                                <button onClick={deleteCharacter}
                                    className="text-xs px-3 py-2 rounded border border-red-200 text-red-500 hover:bg-red-50">删除</button>
                            </div>
                        </div>

                        {/* 基础身份 */}
                        <div className={cardClass}>
                            <div className={sectionTitleClass}>基础身份</div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className={labelClass}>姓名</label>
                                    <input className={inputClass} value={selected.name}
                                        onChange={e => patch({ name: e.target.value })} />
                                </div>
                                <div>
                                    <label className={labelClass}>内部 ID</label>
                                    <input className={`${inputClass} font-mono text-xs`} value={selected.id}
                                        onChange={e => patch({ id: e.target.value.replace(/\s/g, '_').toUpperCase() as CharacterId })} />
                                </div>
                                <div>
                                    <label className={labelClass}>职阶</label>
                                    <select className={selectClass} value={selected.class}
                                        onChange={e => patch({ class: e.target.value as CharacterClass })}>
                                        {Object.values(CharacterClass).map(v => <option key={v} value={v}>{v}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className={labelClass}>等级</label>
                                    <select className={selectClass} value={selected.rank}
                                        onChange={e => patch({ rank: e.target.value as Character['rank'] })}>
                                        {['S', 'A', 'B', 'UNDEFINED'].map(v => <option key={v} value={v}>{v}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className={labelClass}>阵营</label>
                                    <select className={selectClass} value={selected.affiliation}
                                        onChange={e => patch({ affiliation: e.target.value as Affiliation })}>
                                        {Object.values(Affiliation).map(v => <option key={v} value={v}>{v}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className={labelClass}>主题色</label>
                                    <div className="flex gap-1.5 items-center">
                                        <select className={selectClass} value={selected.themeColor}
                                            onChange={e => patch({ themeColor: e.target.value })}>
                                            {THEME_COLORS.map(c => <option key={c} value={c}>{c.replace('bg-', '')}</option>)}
                                        </select>
                                        <span className={`w-7 h-7 rounded-full shrink-0 border border-slate-300 ${selected.themeColor}`} />
                                    </div>
                                </div>
                            </div>

                            <div>
                                <label className={labelClass}>简介（列表/档案副标题）</label>
                                <input className={inputClass} value={selected.description}
                                    placeholder="一句话概括这个人"
                                    onChange={e => patch({ description: e.target.value })} />
                            </div>

                            <div>
                                <label className={labelClass}>标签（逗号分隔）</label>
                                <input className={inputClass} value={(selected.tags ?? []).join('、')}
                                    placeholder="强攻、易怒"
                                    onChange={e => patch({
                                        tags: e.target.value.split(/[、,，]/).map(s => s.trim()).filter(Boolean),
                                    })} />
                            </div>
                        </div>

                        {/* 精神体 */}
                        <div className={cardClass}>
                            <div className={sectionTitleClass}>精神体 / 量子兽</div>
                            <div className="grid grid-cols-3 gap-3">
                                <div>
                                    <label className={labelClass}>名称</label>
                                    <input className={inputClass} value={selected.quantumBeast?.name ?? ''}
                                        onChange={e => patchBeast({ name: e.target.value })} />
                                </div>
                                <div>
                                    <label className={labelClass}>种类</label>
                                    <input className={inputClass} value={selected.quantumBeast?.type ?? ''}
                                        onChange={e => patchBeast({ type: e.target.value })} />
                                </div>
                                <div>
                                    <label className={labelClass}>状态</label>
                                    <input className={inputClass} value={selected.quantumBeast?.status ?? ''}
                                        onChange={e => patchBeast({ status: e.target.value })} />
                                </div>
                            </div>
                            <div>
                                <label className={labelClass}>描述</label>
                                <input className={inputClass} value={selected.quantumBeast?.description ?? ''}
                                    onChange={e => patchBeast({ description: e.target.value })} />
                            </div>
                        </div>

                        {/* 档案条目 */}
                        <div className={cardClass}>
                            <div className={sectionTitleClass}>档案条目（会在游戏档案页展示）</div>
                            {PROFILE_FIELDS.map(f => (
                                <div key={String(f.key)}>
                                    <label className={labelClass}>{f.label}</label>
                                    {f.multiline ? (
                                        <textarea className={`${inputClass} font-serif leading-relaxed`} rows={3}
                                            value={selected.profile?.[f.key] ?? ''}
                                            placeholder={f.placeholder}
                                            onChange={e => patchProfile({ [f.key]: e.target.value })} />
                                    ) : (
                                        <input className={inputClass}
                                            value={selected.profile?.[f.key] ?? ''}
                                            placeholder={f.placeholder}
                                            onChange={e => patchProfile({ [f.key]: e.target.value })} />
                                    )}
                                </div>
                            ))}
                        </div>

                        {/* 数值初值 */}
                        <div className={cardClass}>
                            <div className={sectionTitleClass}>数值初始值（开局时的养成基线）</div>
                            <div className="grid grid-cols-3 gap-3">
                                <div>
                                    <label className={labelClass}>契合度</label>
                                    <input type="number" className={inputClass}
                                        value={selected.compatibility?.initial ?? 0}
                                        onChange={e => patch({
                                            compatibility: {
                                                initial: Number(e.target.value),
                                                current: Number(e.target.value),
                                            },
                                        })} />
                                </div>
                                {EDITABLE_STATS.map(s => (
                                    <div key={String(s.key)}>
                                        <label className={labelClass}>{s.label}</label>
                                        <input type="number" className={inputClass}
                                            value={(selected[s.key] as number) ?? 0}
                                            onChange={e => patch({ [s.key]: Number(e.target.value) } as Partial<Character>)} />
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* 出场设置 */}
                        <div className={cardClass}>
                            <div className={sectionTitleClass}>出场设置</div>
                            <div className="grid grid-cols-3 gap-3">
                                <div>
                                    <label className={labelClass}>常驻地点</label>
                                    <select className={selectClass} value={selected.currentLocationId}
                                        onChange={e => patch({ currentLocationId: e.target.value as LocationId })}>
                                        {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className={labelClass}>权限等级</label>
                                    <input type="number" min={0} max={10} className={inputClass}
                                        value={selected.clearanceLevel ?? 0}
                                        onChange={e => patch({ clearanceLevel: Number(e.target.value) })} />
                                </div>
                                <div>
                                    <label className={labelClass}>当前状态</label>
                                    <input className={inputClass} value={selected.condition ?? ''}
                                        placeholder="如 NORMAL / 受伤 / 失控"
                                        onChange={e => patch({ condition: e.target.value })} />
                                </div>
                            </div>
                            <div>
                                <label className={labelClass}>结合状态</label>
                                <select className={selectClass} value={selected.bindingStatus}
                                    onChange={e => patch({ bindingStatus: e.target.value as BindingStatus })}>
                                    {Object.values(BindingStatus).map(v => <option key={v} value={v}>{v}</option>)}
                                </select>
                            </div>
                        </div>

                        {/* 行动逻辑（作息表）—— 整页最底部。数据落在 calendar.json 的
                            schedules 里，不挂在角色档案上：角色数据整份进存档，
                            挂上去的话这里改的作息会被老档静默覆盖。 */}
                        <AppearancePanel
                            characterId={selected.id}
                            characterName={selected.name}
                            defaultLocationId={selected.currentLocationId ?? null}
                            schedules={schedules}
                            calendar={calendar}
                            locations={locations}
                            events={events}
                            clock={clock}
                            knownFlags={knownFlags}
                            onChange={onSchedulesChange} />
                    </div>
                ) : (
                    <div className="h-full flex items-center justify-center text-slate-400 text-sm">
                        从左侧选择一个角色，或点击「新建角色」
                    </div>
                )}
            </div>
        </div>
    );
};
