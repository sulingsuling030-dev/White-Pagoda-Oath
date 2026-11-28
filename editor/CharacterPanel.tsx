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
    CalendarData, StatLabelsData, ChatsData, StatChange,
} from '../types';
import { emptyCharacter, generateCharacterId, characterListOf, UnlockData, PLAYER_STATS, CHAR_STATS } from './model';
import { ConditionBuilder } from './ConditionBuilder';
import { AppearancePanel } from './AppearancePanel';
import { AppearanceScheduleMap, AppearanceClock } from './appearanceForm';
import { RichTextField } from './RichTextInput';
import {
    renameSeason, addFestival, patchFestivalFields, patchFestivalDate,
    removeFestival, festivalReferrersOf, festivalProblemsOf,
} from './calendarForm';
import { PLAYER_LABEL_KEYS, CHAR_LABEL_KEYS, setStatLabel } from './labelsForm';
import {
    ensureTree, removeTree, rekeyTree, addNode, removeNode, renameNode,
    patchNodePrompt, addOption, removeOption, patchOption, chatProblemsOf, INITIAL_STATE,
} from './chatForm';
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
    /** 历法（季节 / 节日）写回：与作息同一个 calendar.json */
    onCalendarChange: (next: CalendarData) => void;
    /** 全局数值显示名（labels.json）与其写回 */
    labels: StatLabelsData;
    onLabelsChange: (next: StatLabelsData) => void;
    /** 通讯对话树（chats.json）与其写回 —— 按角色 id 字符串挂，删角色级联删、改 id 换键 */
    chats: ChatsData;
    onChatsChange: (next: ChatsData) => void;
}

const labelClass = 'block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5';
const inputClass = 'w-full px-3 py-2 border border-slate-300 rounded bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300';
const selectClass = inputClass;
const cardClass = 'bg-white border border-slate-200 rounded-lg p-4 space-y-3';
const sectionTitleClass = 'text-xs font-bold text-slate-400 uppercase tracking-widest mb-2';
const hintClass = 'text-[11px] text-slate-400 leading-relaxed';
const addBtnClass = 'text-xs px-2.5 py-1.5 rounded border border-dashed border-indigo-300 text-indigo-600 hover:bg-indigo-50 transition-colors';
const removeBtnClass = 'text-slate-400 hover:text-red-500 px-1.5 text-base leading-none';

/** 可编辑的数值字段（左=字段名，右=显示名） */
const EDITABLE_STATS: { key: keyof Character; label: string }[] = [
    { key: 'shielding', label: '心防' },
    { key: 'pollution', label: '侵蚀度' },
    { key: 'paranoia', label: '固执度' },
    { key: 'brutality', label: '戾气' },
    { key: 'craving', label: '好感' },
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
    characters, locations, events, onChange, schedules, calendar, clock, unlocks, onSchedulesChange, onCalendarChange,
    labels, onLabelsChange, chats, onChatsChange,
}) => {
    const [selectedId, setSelectedId] = useState<CharacterId | null>(characters[0]?.id ?? null);
    const [showCalendar, setShowCalendar] = useState(false);
    const [showLabels, setShowLabels] = useState(false);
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
        const hasChats = !!chats.chats[selected.id];
        if (!window.confirm(`确定删除角色【${selected.name}】吗？\n\n`
            + `注意：引用了该角色的剧情（选项效果、解锁条件）会失效，编辑器会在校验区提示。`
            + (hasChats ? `\nTA 的通讯对话树会一并删除。` : ''))) return;
        // 级联删对话树：树按角色 id 挂在 chats.json，角色没了树留着就是孤儿
        if (hasChats) onChatsChange(removeTree(chats, selected.id));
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
                {/* 历法（季节 / 节日）—— 与作息同一个 calendar.json，但不属于任何
                    单个角色，所以放在右栏最上方、不随角色选择变化。
                    季节只能改名：长度 = 4 是硬契约（seasonOf 按 30 天一段取模，
                    增删会让所有已配日期漂移）；id 都不可改（作息规则按 id 引用）。 */}
                <div className="max-w-3xl mb-4">
                    <div className={cardClass}>
                        <button className="w-full flex items-center justify-between"
                            onClick={() => setShowCalendar(v => !v)}>
                            <span className={sectionTitleClass + ' mb-0'}>历法：季节与节日（作息条件里引用它们）</span>
                            <span className="text-[10px] text-slate-400">{showCalendar ? '▲ 收起' : '▼ 展开'}</span>
                        </button>
                        {showCalendar && (
                            <>
                                <div>
                                    <div className={sectionTitleClass}>季节（固定 4 个，只能改名）</div>
                                    {(calendar.seasons ?? []).map(s => (
                                        <div key={s.id} className="flex items-center gap-2 mb-1.5">
                                            <span className="text-[10px] font-mono text-slate-400 w-28 shrink-0">{s.id}</span>
                                            <input className={inputClass} value={s.name}
                                                onChange={e => onCalendarChange(renameSeason(calendar, s.id, e.target.value))} />
                                        </div>
                                    ))}
                                    <div className={hintClass}>
                                        季节按「每 30 天一段」轮转，数量与 id 都动不得 —— 动了所有已配的节日和季节规则会整体漂移。
                                    </div>
                                </div>
                                <div className="pt-1 border-t border-slate-100">
                                    <div className="flex items-center justify-between mb-2">
                                        <div className={sectionTitleClass + ' mb-0'}>节日（{calendar.festivals?.length ?? 0}）</div>
                                        <button className={addBtnClass}
                                            onClick={() => onCalendarChange(addFestival(calendar))}>+ 新增节日</button>
                                    </div>
                                    {(calendar.festivals ?? []).map(f => {
                                        const refs = festivalReferrersOf(calendar, f.id);
                                        return (
                                            <div key={f.id} className="flex items-center gap-2 flex-wrap bg-slate-50 border border-slate-200 rounded p-2 mb-1.5">
                                                <input className={`${inputClass} flex-1 min-w-[120px]`} value={f.name} title="节日名"
                                                    onChange={e => onCalendarChange(patchFestivalFields(calendar, f.id, { name: e.target.value }))} />
                                                <span className="text-xs text-slate-500">每年</span>
                                                <input type="number" min={1} max={12} className={`${inputClass} w-16`} value={f.month} title="月份（1-12）"
                                                    onChange={e => onCalendarChange(patchFestivalDate(calendar, f.id, 'month', e.target.value))} />
                                                <span className="text-xs text-slate-500">月</span>
                                                <input type="number" min={1} max={30} className={`${inputClass} w-16`} value={f.day} title="日期（1-30）"
                                                    onChange={e => onCalendarChange(patchFestivalDate(calendar, f.id, 'day', e.target.value))} />
                                                <span className="text-xs text-slate-500">日，持续</span>
                                                <input type="number" min={1} max={30} className={`${inputClass} w-16`} value={f.durationDays ?? 1} title="持续天数（1-30）"
                                                    onChange={e => onCalendarChange(patchFestivalDate(calendar, f.id, 'durationDays', e.target.value))} />
                                                <span className="text-xs text-slate-500">天</span>
                                                {refs.length > 0 && (
                                                    <span className="text-[10px] px-1.5 rounded bg-amber-100 text-amber-700"
                                                        title={refs.map(r => `${r.characterId} 的第 ${r.ruleIndex + 1} 条规则`).join('；')}>
                                                        {refs.length} 条作息在引用
                                                    </span>
                                                )}
                                                <button className={removeBtnClass} title="删除这个节日"
                                                    onClick={() => {
                                                        const tip = refs.length > 0
                                                            ? `\n\n注意：${refs.map(r => `${r.characterId} 的第 ${r.ruleIndex + 1} 条作息`).join('、')} 还引用着它，删除后那些「节日期间」条件永远不会成立。`
                                                            : '';
                                                        if (window.confirm(`确定删除节日【${f.name}】吗？${tip}`)) {
                                                            onCalendarChange(removeFestival(calendar, f.id));
                                                        }
                                                    }}>×</button>
                                            </div>
                                        );
                                    })}
                                    {(calendar.festivals ?? []).length === 0 && (
                                        <div className="text-xs text-slate-400">还没有节日。节日可以作为作息规则的条件（「节日期间他在○○」）。</div>
                                    )}
                                    {festivalProblemsOf(calendar.festivals ?? []).map((p, i) => (
                                        <div key={i} className="text-xs text-red-600">⚠ {p}</div>
                                    ))}
                                    <div className={hintClass}>
                                        日期一律按游戏历法：一年 12 个月、每月固定 30 天；持续天数可跨月。
                                        节日的 id 创建后不可改（作息规则按 id 引用）。
                                    </div>
                                </div>
                            </>
                        )}
                    </div>
                </div>

                {/* 全局数值显示名（labels.json）—— 玩家在界面看到的数值叫法。
                    与历法一样不属于任何单个角色，放在右栏顶部。 */}
                <div className="max-w-3xl mb-4">
                    <div className={cardClass}>
                        <button className="w-full flex items-center justify-between"
                            onClick={() => setShowLabels(v => !v)}>
                            <span className={sectionTitleClass + ' mb-0'}>全局数值显示名（玩家看到的叫法）</span>
                            <span className="text-[10px] text-slate-400">{showLabels ? '▲ 收起' : '▼ 展开'}</span>
                        </button>
                        {showLabels && (
                            <>
                                <div className={hintClass}>
                                    改的是 labels.json：游戏与编辑器里的数值叫法一起变（比如把「好感」改成「思念」）。
                                    <b>清空 = 删掉这条改名</b>，回退为默认叫法；字段名本身（英文 key）动不得。
                                </div>
                                <div>
                                    <div className={sectionTitleClass}>玩家属性</div>
                                    <div className="grid grid-cols-2 gap-3">
                                        {PLAYER_LABEL_KEYS.map(({ key, fallback }) => (
                                            <div key={key}>
                                                <label className={labelClass}>
                                                    {key}
                                                    {key === 'shielding' && <span className="ml-1 normal-case text-slate-400">（玩家侧 = 屏障）</span>}
                                                </label>
                                                <input className={inputClass}
                                                    value={labels.player?.[key] ?? ''}
                                                    placeholder={fallback}
                                                    onChange={e => onLabelsChange(setStatLabel(labels, 'player', key, e.target.value))} />
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div className="pt-1 border-t border-slate-100">
                                    <div className={sectionTitleClass}>角色数值</div>
                                    <div className="grid grid-cols-2 gap-3">
                                        {CHAR_LABEL_KEYS.map(({ key, fallback }) => (
                                            <div key={key}>
                                                <label className={labelClass}>
                                                    {key}
                                                    {key === 'shielding' && <span className="ml-1 normal-case text-slate-400">（角色侧 = 心防）</span>}
                                                </label>
                                                <input className={inputClass}
                                                    value={labels.characters?.[key] ?? ''}
                                                    placeholder={fallback}
                                                    onChange={e => onLabelsChange(setStatLabel(labels, 'characters', key, e.target.value))} />
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div className={hintClass}>
                                    shielding 在两侧同名不同义：玩家侧是「屏障」（减伤），角色侧是「心防」（抗性），可以分别起名。
                                </div>
                            </>
                        )}
                    </div>
                </div>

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
                                        onChange={e => {
                                            const newId = e.target.value.replace(/\s/g, '_').toUpperCase() as CharacterId;
                                            // 对话树按 id 挂在 chats.json：改 id 必须把树跟着换键，否则 TA 的对话变孤儿
                                            if (newId !== selected.id) onChatsChange(rekeyTree(chats, selected.id, newId));
                                            patch({ id: newId });
                                        }} />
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
                                <RichTextField compact inputClassName={inputClass} value={selected.description}
                                    placeholder="一句话概括这个人"
                                    onChange={val => patch({ description: val })} />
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
                                <RichTextField compact inputClassName={inputClass} value={selected.quantumBeast?.description ?? ''}
                                    onChange={val => patchBeast({ description: val })} />
                            </div>
                        </div>

                        {/* 档案条目 */}
                        <div className={cardClass}>
                            <div className={sectionTitleClass}>档案条目（会在游戏档案页展示）</div>
                            {PROFILE_FIELDS.map(f => (
                                <div key={String(f.key)}>
                                    <label className={labelClass}>{f.label}</label>
                                    {f.multiline ? (
                                        <RichTextField multiline compact rows={3}
                                            inputClassName={`${inputClass} font-serif leading-relaxed`}
                                            value={selected.profile?.[f.key] ?? ''}
                                            placeholder={f.placeholder}
                                            onChange={val => patchProfile({ [f.key]: val })} />
                                    ) : (
                                        <RichTextField compact inputClassName={inputClass}
                                            value={selected.profile?.[f.key] ?? ''}
                                            placeholder={f.placeholder}
                                            onChange={val => patchProfile({ [f.key]: val })} />
                                    )}
                                </div>
                            ))}
                        </div>

                        {/* 数值初值 */}
                        <div className={cardClass}>
                            <div className={sectionTitleClass}>数值初始值（开局时的养成基线）</div>
                            <div className="grid grid-cols-3 gap-3">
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

                        {/* 通讯对话（chats.json）—— 树按角色 id 字符串挂，不挂角色档案对象：
                            新角色没有树 = 合法（游戏显示「暂无对话」）；删角色级联删树、
                            改 id 换键（见 deleteCharacter / 内部 ID 输入框）。 */}
                        <ChatsCard
                            charId={selected.id}
                            chats={chats}
                            characters={characters}
                            onChatsChange={onChatsChange} />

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

// ---------------------------------------------------------------
// 通讯对话编辑卡（chats.json）
//
// 结构：角色 → 对话树 → 状态（节点）→ 选项（玩家消息 / 角色回复 / 跳转状态 / 数值效果）。
// 入口状态固定叫 initial；选项的「跳转到」决定聊天下一步停在哪个状态。
// ---------------------------------------------------------------

interface ChatsCardProps {
    charId: string;
    chats: ChatsData;
    characters: Character[];
    onChatsChange: (next: ChatsData) => void;
}

const ChatsCard: React.FC<ChatsCardProps> = ({ charId, chats, characters, onChatsChange }) => {
    const tree = chats.chats[charId];
    const problems = chatProblemsOf(chats, charId);

    const setOptChanges = (state: string, i: number, next: StatChange[]) =>
        onChatsChange(patchOption(chats, charId, state, i, { changes: next.length ? next : undefined }));

    return (
        <div className={cardClass}>
            <div className="flex items-center justify-between">
                <div className={sectionTitleClass + ' mb-0'}>通讯对话（聊天树）</div>
                {tree && (
                    <button className="text-xs px-2.5 py-1.5 rounded border border-red-200 text-red-500 hover:bg-red-50"
                        onClick={() => {
                            if (window.confirm('确定清空 TA 的全部对话吗？（角色本身保留，游戏里的通讯器会显示「暂无对话」）')) {
                                onChatsChange(removeTree(chats, charId));
                            }
                        }}>
                        清空对话
                    </button>
                )}
            </div>

            {!tree ? (
                <>
                    <div className={hintClass}>
                        TA 还没有对话内容 —— 游戏通讯器里会显示「暂无对话」。对话按「状态」组织：
                        每个状态有一句开场白和若干选项，选项可以跳转到别的状态（做成多轮话题），也可以留在原地（闲聊）。
                    </div>
                    <div>
                        <button className={addBtnClass} onClick={() => onChatsChange(ensureTree(chats, charId))}>
                            + 为 TA 创建对话
                        </button>
                    </div>
                </>
            ) : (
                <>
                    <div className={hintClass}>
                        入口状态固定叫 <b>{INITIAL_STATE}</b>（玩家点开聊天看到的第一个状态）。
                        状态名可以改，改动会自动同步所有「跳转到」引用。
                    </div>

                    {Object.entries(tree).map(([state, node]) => (
                        <div key={state} className="bg-indigo-50/40 border border-indigo-100 rounded-lg p-3 space-y-2.5">
                            {/* 状态头：改名 + 删除 */}
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-indigo-500 shrink-0">状态</span>
                                <input
                                    className={`px-2 py-1 border border-slate-300 rounded bg-white text-sm font-mono flex-1 min-w-[120px] ${state === INITIAL_STATE ? 'border-indigo-300' : ''}`}
                                    value={state}
                                    title={state === INITIAL_STATE ? '入口状态（玩家点开聊天看到的第一个状态）' : '状态名（选项的「跳转到」引用它）'}
                                    onChange={e => onChatsChange(renameNode(chats, charId, state, e.target.value.replace(/\s/g, '_')))} />
                                {state === INITIAL_STATE && (
                                    <span className="text-[10px] px-1.5 rounded bg-indigo-100 text-indigo-600 shrink-0">入口</span>
                                )}
                                <button className={removeBtnClass} title="删除这个状态（其他选项若跳转会报死链）"
                                    onClick={() => {
                                        if (window.confirm(`确定删除状态「${state}」吗？\n跳转到它的选项会失效（保存前的体检会指出来）。`)) {
                                            onChatsChange(removeNode(chats, charId, state));
                                        }
                                    }}>×</button>
                            </div>

                            {/* 开场白 */}
                            <div>
                                <label className="block text-[11px] text-slate-500 mb-1">开场白（选项上方，角色说的话）</label>
                                <RichTextField compact inputClassName={inputClass} value={node.prompt ?? ''}
                                    placeholder="例：有事？"
                                    onChange={val => onChatsChange(patchNodePrompt(chats, charId, state, val))} />
                            </div>

                            {/* 选项 */}
                            <div className="space-y-2">
                                {(node.options ?? []).map((opt, i) => {
                                    const setChanges = (next: StatChange[]) => setOptChanges(state, i, next);
                                    const effects = opt.changes ?? [];
                                    return (
                                        <div key={i} className="bg-white border border-slate-200 rounded p-2.5 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[11px] font-bold text-slate-400">选项 {i + 1}</span>
                                                <button className={removeBtnClass} title="删除这个选项"
                                                    onClick={() => onChatsChange(removeOption(chats, charId, state, i))}>×</button>
                                            </div>
                                            <RichTextField compact inputClassName={inputClass} value={opt.text}
                                                placeholder="玩家发出的消息（按钮文本）"
                                                onChange={val => onChatsChange(patchOption(chats, charId, state, i, { text: val }))} />
                                            <RichTextField multiline compact rows={2} inputClassName={`${inputClass} text-xs`} value={opt.reply}
                                                placeholder="角色的回复"
                                                onChange={val => onChatsChange(patchOption(chats, charId, state, i, { reply: val }))} />
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs text-slate-500 shrink-0">选完跳转到：</span>
                                                <select className="px-2 py-1 border border-slate-300 rounded bg-white text-sm flex-1"
                                                    value={opt.nextState}
                                                    onChange={e => onChatsChange(patchOption(chats, charId, state, i, { nextState: e.target.value }))}>
                                                    {Object.keys(tree).map(s => (
                                                        <option key={s} value={s}>{s === state ? `${s}（留在本状态）` : s}</option>
                                                    ))}
                                                </select>
                                            </div>

                                            {/* 数值效果 */}
                                            {effects.map((ef, k) => (
                                                <div key={k} className="flex items-center gap-2 flex-wrap">
                                                    <select className="px-2 py-1 border border-slate-300 rounded bg-white text-sm"
                                                        value={ef.target}
                                                        onChange={e => {
                                                            const target = e.target.value as StatChange['target'];
                                                            setChanges(effects.map((x, xi) => xi === k
                                                                ? { ...x, target, stat: (target === 'PLAYER' ? PLAYER_STATS[0].key : CHAR_STATS[0].key) as StatChange['stat'] }
                                                                : x));
                                                        }}>
                                                        <option value="PLAYER">玩家</option>
                                                        {characters.map(ch => <option key={ch.id} value={ch.id}>{ch.name}</option>)}
                                                    </select>
                                                    <select className="px-2 py-1 border border-slate-300 rounded bg-white text-sm"
                                                        value={ef.stat}
                                                        onChange={e => setChanges(effects.map((x, xi) => xi === k ? { ...x, stat: e.target.value as StatChange['stat'] } : x))}>
                                                        {(ef.target === 'PLAYER' ? PLAYER_STATS : CHAR_STATS).map(st =>
                                                            <option key={st.key} value={st.key}>{st.label}</option>)}
                                                    </select>
                                                    <input type="number" className="px-2 py-1 border border-slate-300 rounded bg-white text-sm w-20"
                                                        value={ef.value}
                                                        onChange={e => setChanges(effects.map((x, xi) => xi === k ? { ...x, value: Number(e.target.value) } : x))} />
                                                    <button className={removeBtnClass}
                                                        onClick={() => setChanges(effects.filter((_, xi) => xi !== k))}>×</button>
                                                </div>
                                            ))}
                                            <button className={addBtnClass}
                                                onClick={() => setChanges([...effects, { target: charId as StatChange['target'], stat: CHAR_STATS[0].key as StatChange['stat'], value: 1 }])}>
                                                + 数值效果
                                            </button>
                                        </div>
                                    );
                                })}
                                <button className={addBtnClass} onClick={() => onChatsChange(addOption(chats, charId, state))}>
                                    + 添加选项
                                </button>
                            </div>
                        </div>
                    ))}

                    <div>
                        <button className={addBtnClass} onClick={() => onChatsChange(addNode(chats, charId))}>
                            + 添加状态（新话题 / 新阶段）
                        </button>
                    </div>

                    {problems.length > 0 && (
                        <div className="space-y-1">
                            {problems.map((p, i) => (
                                <div key={i} className="text-xs text-red-600">⚠ {p}</div>
                            ))}
                        </div>
                    )}
                </>
            )}
        </div>
    );
};
