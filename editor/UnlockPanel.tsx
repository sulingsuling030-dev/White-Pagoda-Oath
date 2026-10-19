// ============================================================
// editor/UnlockPanel.tsx — 解锁管理
// 配置"角色 / 地点 满足什么条件才解锁"。
// 不在列表里的 = 默认解锁（游戏原有内容不受影响）。
// ============================================================

import React from 'react';
import { CharacterId, LocationId, GameEvent } from '../types';
import { UnlockRule } from '../content/progress';
import { UnlockData } from './model';
import { ConditionBuilder } from './ConditionBuilder';

interface Props {
    unlocks: UnlockData;
    onChange: (u: UnlockData) => void;
    events: GameEvent[];
    characters: { id: CharacterId; name: string }[];
    locations: { id: LocationId; name: string }[];
}

const cardClass = 'bg-white border border-slate-200 rounded-lg p-4';

interface RuleCardProps {
    name: string;
    kindLabel: string;
    rule: UnlockRule | undefined;
    hintPlaceholder: string;
    onSet: (rule: UnlockRule | undefined) => void;
    events: GameEvent[];
    characters: { id: CharacterId; name: string }[];
    locations: { id: LocationId; name: string }[];
}

const RuleCard: React.FC<RuleCardProps> = ({
    name, kindLabel, rule, hintPlaceholder, onSet, events, characters, locations,
}) => {
    const locked = rule !== undefined;
    return (
        <div className={cardClass}>
            <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800">{name}</span>
                    <span className="text-[10px] text-slate-400 font-mono">{kindLabel}</span>
                </div>
                <button
                    onClick={() => onSet(locked ? undefined : { conditions: {}, hint: hintPlaceholder })}
                    className={`text-xs px-3 py-1.5 rounded border font-bold transition-colors ${locked
                        ? 'border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100'
                        : 'border-slate-200 text-slate-500 hover:border-indigo-300 hover:text-indigo-600'}`}>
                    {locked ? '🔒 需要解锁（点击改为默认解锁）' : '默认解锁（点击设置解锁条件）'}
                </button>
            </div>

            {locked && rule && (
                <div className="space-y-3 border-t border-slate-100 pt-3">
                    <div>
                        <label className="block text-xs font-bold text-slate-500 mb-1.5">锁定时的提示文案</label>
                        <input className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                            value={rule.hint}
                            placeholder={hintPlaceholder}
                            onChange={e => onSet({ ...rule, hint: e.target.value })} />
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-slate-500 mb-1.5">解锁条件（全部满足即解锁）</label>
                        <ConditionBuilder
                            conditions={rule.conditions}
                            onChange={conds => onSet({ ...rule, conditions: conds })}
                            events={events}
                            characters={characters}
                            locations={locations}
                        />
                    </div>
                </div>
            )}
        </div>
    );
};

export const UnlockPanel: React.FC<Props> = ({ unlocks, onChange, events, characters, locations }) => {
    const setCharRule = (id: CharacterId, rule: UnlockRule | undefined) => {
        const next = { ...unlocks.characters };
        if (rule) next[id] = rule; else delete next[id];
        onChange({ ...unlocks, characters: next });
    };
    const setLocRule = (id: LocationId, rule: UnlockRule | undefined) => {
        const next = { ...unlocks.locations };
        if (rule) next[id] = rule; else delete next[id];
        onChange({ ...unlocks, locations: next });
    };

    return (
        <div className="h-full overflow-y-auto p-6 space-y-8 custom-scrollbar">
            <div className="bg-indigo-50 border border-indigo-100 rounded-lg p-4 text-sm text-indigo-800 leading-relaxed">
                <b>玩法闭环说明：</b>剧情的选项可以「设置剧情标记 / 完成事件」→ 这里的解锁条件引用它们 →
                达成后新角色出现在通讯录/档案、新地点在地图开放。未配置的角色和地点保持默认解锁，不影响原有内容。
            </div>

            <section className="space-y-3">
                <h2 className="font-bold text-slate-700 text-lg">角色解锁</h2>
                {characters.length === 0 && <div className="text-sm text-slate-400">还没有角色，请先去「角色档案」新建。</div>}
                {characters.map(c => (
                    <RuleCard key={c.id} name={c.name} kindLabel={c.id}
                        rule={unlocks.characters[c.id]}
                        hintPlaceholder="未知信号 // 尚未建档"
                        onSet={rule => setCharRule(c.id, rule)}
                        events={events}
                        characters={characters}
                        locations={locations} />
                ))}
            </section>

            <section className="space-y-3 pb-8">
                <h2 className="font-bold text-slate-700 text-lg">地点解锁</h2>
                {locations.map(l => (
                    <RuleCard key={l.id} name={l.name} kindLabel={l.id}
                        rule={unlocks.locations[l.id]}
                        hintPlaceholder="该区域尚未解锁"
                        onSet={rule => setLocRule(l.id, rule)}
                        events={events}
                        characters={characters}
                        locations={locations} />
                ))}
            </section>
        </div>
    );
};
