// ============================================================
// editor/ConditionBuilder.tsx — 可视化条件构建器
// 剧情事件的"前置条件"和解锁管理的"解锁条件"共用它。
// 全程下拉 + 数字输入，不需要写任何代码。
// ============================================================

import React from 'react';
import { EventConditions, StatCondition, CharacterId, LocationId, GameEvent } from '../types';
import { PLAYER_STATS, CHAR_STATS, COMPARISONS } from './model';
import { FlagInput } from './FlagInput';

interface Props {
    conditions: EventConditions;
    onChange: (c: EventConditions) => void;
    /** 供「需要先完成某剧情」使用；这里传完整事件对象以便显示中文标题 */
    events: GameEvent[];
    characters: { id: CharacterId; name: string }[];
    locations: { id: LocationId; name: string }[];
    /** 已知 flag 列表，供输入框下拉联想，防止手误拼错 */
    knownFlags?: readonly string[];
}

const selectClass = 'px-2 py-1.5 border border-slate-300 rounded bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-300';
const inputClass = selectClass;
const addBtnClass = 'text-xs px-2.5 py-1.5 rounded border border-dashed border-amber-300 text-amber-700 hover:bg-amber-50 transition-colors';
const removeBtnClass = 'text-slate-400 hover:text-red-500 px-1.5 text-base leading-none';

const Section: React.FC<{ title: string; dotColor: string; children: React.ReactNode }> = ({ title, dotColor, children }) => (
    <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
            <span className={`w-2 h-2 rounded-xs shrink-0 ${dotColor}`} aria-hidden="true" />
            <span>{title}</span>
        </div>
        {children}
    </div>
);

export const ConditionBuilder: React.FC<Props> = ({
    conditions, onChange, events = [], characters = [], locations = [], knownFlags = [],
}) => {
    const c = conditions;
    const patch = (p: Partial<EventConditions>) => onChange({ ...c, ...p });

    // --- 数值条件 ---
    const stats = c.stats ?? [];
    const setStats = (list: StatCondition[]) => patch({ stats: list.length ? list : undefined });
    const addStat = () => setStats([...stats, { target: 'PLAYER', stat: 'stamina', comparison: 'gte', value: 50 }]);
    const patchStat = (i: number, p: Partial<StatCondition>) => {
        const next = stats.map((s, idx) => idx === i ? { ...s, ...p } : s);
        // 切换对象时，把属性重置为对方列表的第一个，避免残留非法属性
        if (p.target !== undefined) {
            next[i] = { ...next[i], stat: p.target === 'PLAYER' ? PLAYER_STATS[0].key : CHAR_STATS[0].key };
        }
        setStats(next);
    };

    // --- flag 条件 ---
    const flagEntries: [string, boolean][] = Object.entries(c.flags ?? {});
    const setFlags = (entries: [string, boolean][]) =>
        patch({ flags: entries.length ? Object.fromEntries(entries) : undefined });
    const patchFlagKey = (i: number, newKey: string) => {
        const entries = flagEntries.map(([k, v], idx) => idx === i ? [newKey, v] as [string, boolean] : [k, v] as [string, boolean]);
        setFlags(entries);
    };

    // --- 已完成事件条件 ---
    const doneIds = c.eventsCompleted ?? [];
    const toggleDoneId = (id: string) => {
        const next = doneIds.includes(id) ? doneIds.filter(x => x !== id) : [...doneIds, id];
        patch({ eventsCompleted: next.length ? next : undefined });
    };

    return (
        <div className="space-y-4">
            {/* 数值条件 */}
            <Section title="数值条件（全部满足才触发）" dotColor="bg-emerald-500">
                {stats.map((s, i) => (
                    <div key={i} className="flex items-center gap-2 flex-wrap bg-emerald-50/40 border border-emerald-200/80 rounded p-2">
                        <select className={selectClass} value={s.target}
                            onChange={e => patchStat(i, { target: e.target.value as StatCondition['target'] })}>
                            <option value="PLAYER">玩家</option>
                            {characters.map(ch => <option key={ch.id} value={ch.id}>{ch.name}</option>)}
                        </select>
                        <select className={selectClass} value={s.stat}
                            onChange={e => patchStat(i, { stat: e.target.value })}>
                            {(s.target === 'PLAYER' ? PLAYER_STATS : CHAR_STATS).map(st =>
                                <option key={st.key} value={st.key}>{st.label}</option>)}
                        </select>
                        <select className={selectClass} value={s.comparison}
                            onChange={e => patchStat(i, { comparison: e.target.value as StatCondition['comparison'] })}>
                            {COMPARISONS.map(cp => <option key={cp.value} value={cp.value}>{cp.label}</option>)}
                        </select>
                        <input type="number" className={`${inputClass} w-20`} value={s.value}
                            onChange={e => patchStat(i, { value: Number(e.target.value) })} />
                        <button type="button" className={removeBtnClass} title="删除此条件"
                            onClick={() => setStats(stats.filter((_, idx) => idx !== i))}>×</button>
                    </div>
                ))}
                <button type="button" className={addBtnClass} onClick={addStat}>+ 添加数值条件</button>
            </Section>

            {/* flag 条件 */}
            <Section title="剧情标记（flag）条件" dotColor="bg-teal-500">
                {flagEntries.map(([key, val], i) => (
                    <div key={i} className="flex items-center gap-2 flex-wrap bg-teal-50/40 border border-teal-200/80 rounded p-2">
                        <FlagInput
                            value={key}
                            knownFlags={knownFlags}
                            onChange={nextKey => patchFlagKey(i, nextKey)}
                            className={`${inputClass} flex-1 min-w-[160px] font-mono`}
                        />
                        <span className="text-xs text-slate-500">需要为</span>
                        <select className={selectClass} value={String(val)}
                            onChange={e => {
                                const entries = flagEntries.map(([k, v], idx) => idx === i ? [k, e.target.value === 'true'] as [string, boolean] : [k, v] as [string, boolean]);
                                setFlags(entries);
                            }}>
                            <option value="true">已设立（true）</option>
                            <option value="false">未设立（false）</option>
                        </select>
                        <button type="button" className={removeBtnClass} title="删除此条件"
                            onClick={() => setFlags(flagEntries.filter((_, idx) => idx !== i))}>×</button>
                    </div>
                ))}
                <button type="button" className={addBtnClass} onClick={() => setFlags([...flagEntries, ['new_flag', true]])}>+ 添加标记条件</button>
            </Section>

            {/* 天数 / 地点 */}
            <Section title="时间与地点限制" dotColor="bg-amber-500">
                <div className="flex items-center gap-2 flex-wrap bg-amber-50/40 border border-amber-200/80 rounded p-2">
                    <span className="text-sm text-slate-600">最早第</span>
                    <input type="number" min={1} className={`${inputClass} w-20`}
                        value={c.minDay ?? ''} placeholder="不限"
                        onChange={e => patch({ minDay: e.target.value === '' ? undefined : Number(e.target.value) })} />
                    <span className="text-sm text-slate-600">天触发（留空 = 不限）</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap bg-amber-50/40 border border-amber-200/80 rounded p-2">
                    <span className="text-sm text-slate-600">要求身处</span>
                    <select className={selectClass} value={c.locationId ?? ''}
                        onChange={e => patch({ locationId: (e.target.value || undefined) as LocationId | undefined })}>
                        <option value="">（不限地点）</option>
                        {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                    </select>
                </div>
            </Section>

            {/* 已完成事件 */}
            <Section title="需要先完成的剧情" dotColor="bg-sky-500">
                {events.length === 0 && <div className="text-xs text-slate-400">（暂无其他事件可选）</div>}
                <div className="flex flex-wrap gap-2">
                    {events.map(ev => (
                        <button key={ev.id} type="button" onClick={() => toggleDoneId(ev.id)}
                            className={`text-xs px-2.5 py-1.5 rounded border transition-colors ${doneIds.includes(ev.id)
                                ? 'bg-sky-600 border-sky-600 text-white'
                                : 'border-slate-300 text-slate-600 hover:border-sky-300 hover:text-sky-700'}`}>
                            {ev.title}
                            <span className="ml-1.5 opacity-55 font-mono text-[10px]">{ev.id}</span>
                        </button>
                    ))}
                </div>
            </Section>
        </div>
    );
};
