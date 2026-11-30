// ============================================================
// editor/SandboxPanel.tsx — 测试沙盒
// 左：可视化修改数值 / flag / 天数 / 已完成剧情
// 右：触发预览（哪些剧情会弹、还差什么）+ 解锁预览 + 导出测试存档
// ============================================================

import React, { useMemo, useState } from 'react';
import { CharacterId, Character } from '../types';
import {
    SandboxState, previewEvents, previewUnlocks, previewEvaluations, collectKnownFlags,
    exportTestSave, initialSandbox, SANDBOX_DEFAULT_HOUR,
} from './sandbox';
import {
    EditorDoc, characterListOf, locationListOf, charName, statLabel,
    PLAYER_STATS, CHAR_STATS,
} from './model';

interface Props {
    doc: EditorDoc;
    sandbox: SandboxState;
    onSandboxChange: (s: SandboxState) => void;
}

const numInput = 'w-20 px-2 py-1 border border-slate-300 rounded bg-white text-sm text-right font-mono focus:outline-none focus:ring-2 focus:ring-indigo-300';

const STATUS_META = {
    READY: { label: '✅ 会触发', className: 'bg-green-100 text-green-700 border-green-200' },
    BLOCKED: { label: '未满足', className: 'bg-slate-100 text-slate-500 border-slate-200' },
    DONE: { label: '已完成', className: 'bg-indigo-100 text-indigo-500 border-indigo-200' },
} as const;

const StatRow: React.FC<{ label: string; value: number; onChange: (v: number) => void }> = ({ label, value, onChange }) => (
    <div className="flex items-center gap-2 py-0.5">
        <span className="text-xs text-slate-600 flex-1">{label}</span>
        <input type="range" min={0} max={100} value={value}
            onChange={e => onChange(Number(e.target.value))}
            className="w-28 accent-indigo-500" />
        <input type="number" className={numInput} value={value}
            onChange={e => onChange(Number(e.target.value))} />
    </div>
);

export const SandboxPanel: React.FC<Props> = ({ doc, sandbox, onSandboxChange }) => {
    const charList = useMemo(() => characterListOf(doc.characters), [doc.characters]);
    const locList = useMemo(() => locationListOf(doc.locations), [doc.locations]);
    const [activeChar, setActiveChar] = useState<CharacterId>(charList[0]?.id ?? CharacterId.NONE);
    const patch = (p: Partial<SandboxState>) => onSandboxChange({ ...sandbox, ...p });

    const previews = useMemo(
        () => previewEvents(doc.events, sandbox, doc.characters, doc.locations),
        [doc.events, doc.characters, doc.locations, sandbox]);
    const unlocks = useMemo(
        () => previewUnlocks(doc.unlocks, sandbox, doc.characters, doc.locations, doc.events),
        [doc.unlocks, doc.characters, doc.locations, doc.events, sandbox]);
    const evalPreviews = useMemo(
        () => previewEvaluations(doc.evaluations, doc.unlocks, sandbox, doc.characters, doc.locations),
        [doc.evaluations, doc.unlocks, doc.characters, doc.locations, sandbox]);
    const knownFlags = useMemo(() => collectKnownFlags(doc.events, doc.unlocks, doc.evaluations, doc.missions), [doc]);

    const readyThresholds = previews.filter(p => p.status === 'READY' && p.event.trigger.type === 'THRESHOLD');

    return (
        <div className="h-full flex overflow-hidden">
            {/* 左：数值调整 */}
            <div className="w-[380px] shrink-0 border-r border-slate-200 overflow-y-auto p-4 space-y-5 custom-scrollbar bg-white">
                <div className="flex items-center justify-between">
                    <h3 className="font-bold text-slate-700">数值调整</h3>
                    <button onClick={() => onSandboxChange(initialSandbox())}
                        className="text-xs text-slate-400 hover:text-red-500">重置全部</button>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <div className="text-xs font-bold text-slate-500 mb-2">游戏天数</div>
                    <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-600">第</span>
                        <input type="number" min={1} className={numInput} value={sandbox.day}
                            onChange={e => patch({ day: Math.max(1, Number(e.target.value)) })} />
                        <span className="text-xs text-slate-600">天</span>
                    </div>
                </div>

                {/* 时刻：角色作息表按「几点」判定，所以沙盒必须能调钟点 */}
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <div className="text-xs font-bold text-slate-500 mb-2">当前时刻</div>
                    <div className="flex items-center gap-2">
                        <input type="range" min={0} max={23} step={1} value={sandbox.hour ?? SANDBOX_DEFAULT_HOUR}
                            onChange={e => patch({ hour: Number(e.target.value) })}
                            className="flex-1 accent-indigo-500" />
                        <input type="number" min={0} max={23} step={1} className={numInput}
                            value={sandbox.hour ?? SANDBOX_DEFAULT_HOUR}
                            onChange={e => patch({ hour: Math.min(23, Math.max(0, Math.round(Number(e.target.value)))) })} />
                        <span className="text-xs text-slate-600">点</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1.5 leading-relaxed">
                        角色档案页的「行动逻辑」预览按这个时刻算。拖到 23 点、切回角色档案页，
                        就能看到谁下了班、谁还值班。
                    </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <div className="text-xs font-bold text-slate-500 mb-2">玩家属性</div>
                    {PLAYER_STATS.filter(s => s.key !== 'day').map(s => (
                        <StatRow key={s.key} label={s.label}
                            value={sandbox.playerStats[s.key] ?? 0}
                            onChange={v => patch({ playerStats: { ...sandbox.playerStats, [s.key]: v } })} />
                    ))}
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <div className="text-xs font-bold text-slate-500 mb-2">角色数值</div>
                    <div className="flex gap-1 mb-2 flex-wrap">
                        {charList.map(c => (
                            <button key={c.id} onClick={() => setActiveChar(c.id)}
                                className={`text-xs px-2.5 py-1 rounded border transition-colors ${activeChar === c.id
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'border-slate-200 text-slate-500 hover:border-indigo-300'}`}>
                                {c.name}
                            </button>
                        ))}
                    </div>
                    {CHAR_STATS.map(s => (
                        <StatRow key={s.key} label={s.label}
                            value={sandbox.charStats[activeChar]?.[s.key] ?? 0}
                            onChange={v => patch({
                                charStats: {
                                    ...sandbox.charStats,
                                    [activeChar]: { ...sandbox.charStats[activeChar], [s.key]: v },
                                },
                            })} />
                    ))}
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <div className="text-xs font-bold text-slate-500 mb-2">剧情标记（flag）</div>
                    {knownFlags.length === 0 && <div className="text-xs text-slate-400">剧情里还没有使用任何标记</div>}
                    {knownFlags.map(f => (
                        <label key={f} className="flex items-center gap-2 py-1 cursor-pointer">
                            <input type="checkbox" className="w-4 h-4 accent-indigo-600"
                                checked={sandbox.flags[f] ?? false}
                                onChange={e => patch({ flags: { ...sandbox.flags, [f]: e.target.checked } })} />
                            <span className="text-xs font-mono text-slate-600">{f}</span>
                        </label>
                    ))}
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <div className="text-xs font-bold text-slate-500 mb-2">已完成的剧情（once 事件不会再触发）</div>
                    {doc.events.map(ev => (
                        <label key={ev.id} className="flex items-center gap-2 py-1 cursor-pointer">
                            <input type="checkbox" className="w-4 h-4 accent-indigo-600"
                                checked={sandbox.completedEventIds.includes(ev.id)}
                                onChange={e => patch({
                                    completedEventIds: e.target.checked
                                        ? [...sandbox.completedEventIds, ev.id]
                                        : sandbox.completedEventIds.filter(x => x !== ev.id),
                                })} />
                            <span className="text-xs text-slate-600">{ev.title}</span>
                            <span className="text-[10px] font-mono text-slate-400">{ev.id}</span>
                        </label>
                    ))}
                </div>
            </div>

            {/* 右：预览 */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar bg-slate-50">
                {/* 结论横幅 */}
                <div className={`rounded-lg border p-4 ${readyThresholds.length > 0
                    ? 'bg-green-50 border-green-200'
                    : 'bg-white border-slate-200'}`}>
                    <div className="font-bold text-sm text-slate-700 mb-1">当前状态下，进入游戏后会发生什么：</div>
                    {readyThresholds.length > 0 ? (
                        <ul className="text-sm text-green-700 space-y-0.5">
                            {readyThresholds.map(p => (
                                <li key={p.event.id}>▶ 阈值剧情【{p.event.title}】会立即弹出</li>
                            ))}
                        </ul>
                    ) : (
                        <div className="text-sm text-slate-400">没有会自动弹出的阈值剧情</div>
                    )}
                </div>

                {/* 事件逐项预览 */}
                <div className="space-y-2">
                    <h3 className="font-bold text-slate-700 text-sm">全部剧情触发状态</h3>
                    {previews.map(p => {
                        const meta = STATUS_META[p.status];
                        const triggerLabel = p.event.trigger.type === 'ACTION' ? '行动触发'
                            : p.event.trigger.type === 'THRESHOLD' ? '阈值触发' : '进入触发';
                        return (
                            <details key={p.event.id} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                                <summary className="flex items-center gap-2 px-3 py-2.5 cursor-pointer hover:bg-slate-50 select-none">
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded border ${meta.className}`}>{meta.label}</span>
                                    <span className="font-bold text-sm text-slate-800">{p.event.title}</span>
                                    <span className="text-[10px] font-mono text-slate-400">{p.event.id}</span>
                                    <span className="text-[10px] text-slate-400 ml-auto">
                                        {triggerLabel} · {charName(p.event.characterId, doc.characters)}
                                        {p.event.stage ? ` · ${p.event.stage}` : ''}
                                    </span>
                                </summary>
                                <div className="px-3 pb-3 pt-1 border-t border-slate-100">
                                    {p.details.length === 0 ? (
                                        <div className="text-xs text-slate-400">无前置条件</div>
                                    ) : (
                                        <ul className="space-y-1">
                                            {p.details.map((d, i) => (
                                                <li key={i} className={`text-xs ${d.ok ? 'text-green-600' : 'text-red-500'}`}>
                                                    {d.ok ? '✓' : '✗'} {d.text}
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            </details>
                        );
                    })}
                </div>

                {/* 解锁预览 */}
                {unlocks.length > 0 && (
                    <div className="space-y-2">
                        <h3 className="font-bold text-slate-700 text-sm">解锁状态预览</h3>
                        {unlocks.map(u => {
                            const name = u.name;
                            return (
                                <details key={`${u.kind}-${u.id}`} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                                    <summary className="flex items-center gap-2 px-3 py-2.5 cursor-pointer hover:bg-slate-50 select-none">
                                        <span className={`text-[10px] px-1.5 py-0.5 rounded border ${u.unlocked
                                            ? 'bg-green-100 text-green-700 border-green-200'
                                            : 'bg-purple-100 text-purple-600 border-purple-200'}`}>
                                            {u.unlocked ? '已解锁' : '🔒 锁定中'}
                                        </span>
                                        <span className="font-bold text-sm text-slate-800">{name}</span>
                                        <span className="text-[10px] text-slate-400 ml-auto">{u.kind === 'character' ? '角色' : '地点'}</span>
                                    </summary>
                                    <div className="px-3 pb-3 pt-1 border-t border-slate-100">
                                        <ul className="space-y-1">
                                            {u.details.map((d, i) => (
                                                <li key={i} className={`text-xs ${d.ok ? 'text-green-600' : 'text-red-500'}`}>
                                                    {d.ok ? '✓' : '✗'} {d.text}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                </details>
                            );
                        })}
                    </div>
                )}

                {/* 月度考核预览 */}
                {evalPreviews.length > 0 && (
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <h3 className="font-bold text-slate-700 text-sm">月度考核结算预览</h3>
                            {!doc.evaluations.enabled && (
                                <span className="text-[11px] px-2 py-0.5 rounded bg-slate-200 text-slate-500">系统总开关已停用</span>
                            )}
                        </div>
                        {evalPreviews.map(ep => {
                            const tier = ep.report.matchedTier;
                            return (
                                <details key={ep.plan.id} open className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                                    <summary className="flex items-center gap-2 px-3 py-2.5 cursor-pointer hover:bg-slate-50 select-none">
                                        <span className={`text-[10px] px-1.5 py-0.5 rounded border ${
                                            !ep.plan.enabled
                                                ? 'bg-slate-100 text-slate-400 border-slate-200'
                                                : ep.isScheduledToday
                                                    ? 'bg-amber-100 text-amber-800 border-amber-300 font-bold'
                                                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                        }`}>
                                            {!ep.plan.enabled ? '已停用' : ep.isScheduledToday ? '今日触发考核' : ep.nextDay ? `第 ${ep.nextDay} 天` : '无后续排期'}
                                        </span>
                                        <span className="font-bold text-sm text-slate-800">{ep.plan.title}</span>
                                        <span className="text-xs ml-auto font-bold text-indigo-700">
                                            {tier ? tier.label : '未匹配档位'}（{ep.report.passedCount}/{ep.report.totalCount}）
                                        </span>
                                    </summary>
                                    <div className="px-3 pb-3 pt-2 border-t border-slate-100 space-y-1.5">
                                        {ep.report.results.map(r => (
                                            <div key={r.id} className={`text-xs flex items-center justify-between gap-2 ${r.passed ? 'text-green-700' : 'text-red-500'}`}>
                                                <span>
                                                    {r.passed ? '✓' : '✗'} {r.label}
                                                    {r.required && <span className="ml-1 text-[10px] px-1 bg-rose-100 text-rose-700 rounded">必过</span>}
                                                    {r.detail && <span className="ml-1 text-slate-400">({r.detail})</span>}
                                                </span>
                                                <span className="font-mono shrink-0">{r.actualDisplay} / {r.targetDisplay}</span>
                                            </div>
                                        ))}
                                    </div>
                                </details>
                            );
                        })}
                    </div>
                )}

                {/* 导出测试存档 */}
                <div className="bg-indigo-600 rounded-lg p-4 text-white">
                    <div className="font-bold text-sm mb-1">进游戏实测这套数值</div>
                    <p className="text-xs text-indigo-200 mb-3 leading-relaxed">
                        导出测试存档 → 打开游戏 → 神经链接器「终端」→ 读取进度 → 导入存档文件。
                        游戏会以这套数值继续，阈值剧情会按上面的预览真实弹出。
                    </p>
                    <button onClick={() => exportTestSave(sandbox)}
                        className="px-4 py-2 bg-white text-indigo-700 font-bold text-sm rounded hover:bg-indigo-50 transition-colors">
                        导出测试存档 (.json)
                    </button>
                </div>
            </div>
        </div>
    );
};
