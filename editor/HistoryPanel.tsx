import React, { useState } from 'react';
import { EditorDoc, HistoryEntry, HistoryMeta, DocDiffDetail, diffDocsDetail } from './model';

const timeOf = (ts: number) => new Date(ts).toLocaleString('zh-CN', { hour12: false });

const UNITS: { key: 'events' | 'characters' | 'locations'; label: string }[] = [
    { key: 'events', label: '剧情' },
    { key: 'characters', label: '角色' },
    { key: 'locations', label: '地点' },
];

const KIND = {
    added: { sign: '+', cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
    changed: { sign: '~', cls: 'text-blue-700 bg-blue-50 border-blue-200' },
    removed: { sign: '-', cls: 'text-red-700 bg-red-50 border-red-200' },
};

const Chip: React.FC<{ kind: 'added' | 'changed' | 'removed'; n: number; unit: string }> =
    ({ kind, n, unit }) => {
        if (!n) return null;
        const k = KIND[kind];
        return (
            <span className={`text-[10px] px-1.5 py-0.5 rounded border ${k.cls}`}>{k.sign}{n} {unit}</span>
        );
    };

/** 一行彩色徽标摘要：+2 剧情 ~1 角色 -1 地点 解锁规则（磁盘备份面板也复用） */
export const DiffChips: React.FC<{ d: DocDiffDetail | null }> = ({ d }) => {
    if (!d || d.total === 0) return <span className="text-[10px] text-slate-400">无变化</span>;
    return (
        <div className="flex flex-wrap gap-1 mt-1">
            {UNITS.map(u => (
                <React.Fragment key={u.key}>
                    <Chip kind="added" n={d[u.key].added.length} unit={u.label} />
                    <Chip kind="changed" n={d[u.key].changed.length} unit={u.label} />
                    <Chip kind="removed" n={d[u.key].removed.length} unit={u.label} />
                </React.Fragment>
            ))}
            {d.unlocks && (
                <span className="text-[10px] px-1.5 py-0.5 rounded border text-purple-700 bg-purple-50 border-purple-200">
                    解锁规则
                </span>
            )}
        </div>
    );
};

const namesOf = (items: { label: string }[], max = 6): string => {
    const s = items.slice(0, max).map(x => x.label).join('、');
    return items.length > max ? `${s} 等 ${items.length} 项` : s;
};

/** 展开后的逐项明细，带具体名字 */
const DiffDetail: React.FC<{ d: DocDiffDetail | null; title: string }> = ({ d, title }) => {
    if (!d || d.total === 0) {
        return (
            <div className="mt-2">
                <div className="text-[10px] font-bold text-slate-500 mb-1">{title}</div>
                <div className="text-[10px] text-slate-400">无变化</div>
            </div>
        );
    }
    const rows: { sign: string; cls: string; text: string }[] = [];
    for (const u of UNITS) {
        const L = d[u.key];
        if (L.added.length) rows.push({ sign: '+', cls: 'text-emerald-700', text: `新增${u.label}：${namesOf(L.added)}` });
        if (L.changed.length) rows.push({ sign: '~', cls: 'text-blue-700', text: `修改${u.label}：${namesOf(L.changed)}` });
        if (L.removed.length) rows.push({ sign: '-', cls: 'text-red-700', text: `删除${u.label}：${namesOf(L.removed)}` });
    }
    if (d.unlocks) rows.push({ sign: '~', cls: 'text-purple-700', text: '解锁规则有调整' });
    return (
        <div className="mt-2">
            <div className="text-[10px] font-bold text-slate-500 mb-1">{title}</div>
            <ul className="space-y-0.5">
                {rows.map((r, i) => (
                    <li key={i} className={`text-[10px] ${r.cls} flex gap-1 items-start`}>
                        <span className="shrink-0 w-2">{r.sign}</span>
                        <span className="min-w-0 break-words">{r.text}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
};

interface Props {
    history: HistoryMeta[];
    baseline: HistoryEntry | null;
    current: EditorDoc;
    onRestore: (ts: number) => void;
    onRestoreBaseline: () => void;
    onClose: () => void;
}

export const HistoryPanel: React.FC<Props> = ({
    history, baseline, current, onRestore, onRestoreBaseline, onClose,
}) => {
    const [openTs, setOpenTs] = useState<number | null>(null);

    return (
        <div className="absolute right-4 top-16 z-40 w-96 bg-white border border-slate-200 rounded-lg shadow-2xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-700">版本历史</span>
                <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-sm">✕</button>
            </div>

            <div className="max-h-[70vh] overflow-y-auto custom-scrollbar">
                {/* 安全锚点：本次打开时的项目版本 */}
                <div className="px-4 py-2.5 border-b border-slate-100 bg-indigo-50/40">
                    <div className="text-[10px] font-bold text-indigo-600 mb-1">原始版本（安全锚点）</div>
                    {baseline ? (
                        <>
                            <button onClick={onRestoreBaseline} className="w-full text-left">
                                <div className="text-xs font-bold text-slate-700">
                                    本次打开编辑器时的项目版本
                                </div>
                                <div className="text-[10px] text-slate-400 mt-0.5">
                                    剧情 {baseline.doc.events.length} · 角色 {baseline.doc.characters.length} · 地点 {baseline.doc.locations.length}
                                </div>
                                <DiffChips d={diffDocsDetail(current, baseline.doc)} />
                            </button>
                            <div className="text-[10px] text-slate-400 mt-1">
                                保存多少次它都不会变，永远有一条「回到开工前」的退路
                            </div>
                        </>
                    ) : (
                        <div className="text-[10px] text-slate-400">（暂无）</div>
                    )}
                </div>

                {history.length === 0 && (
                    <div className="p-4 text-xs text-slate-400">
                        还没有历史快照。保存一次之后就会自动记录，并标明每次改了什么。
                    </div>
                )}

                {history.map(h => {
                    const open = openTs === h.ts;
                    return (
                        <div key={h.ts} className={`border-b border-slate-100 ${open ? 'bg-slate-50' : ''}`}>
                            <div className="flex items-start gap-1 px-4 py-2.5 hover:bg-indigo-50 transition-colors">
                                <button
                                    onClick={() => setOpenTs(open ? null : h.ts)}
                                    className="flex-1 text-left min-w-0">
                                    <div className="text-xs font-bold text-slate-700">{timeOf(h.ts)}</div>
                                    <div className="text-[10px] text-slate-400 mt-0.5">
                                        剧情 {h.events} · 角色 {h.characters} · 地点 {h.locations}
                                    </div>
                                    <DiffChips d={h.sincePrev} />
                                </button>
                                <button
                                    onClick={() => onRestore(h.ts)}
                                    title="不看详情，直接回滚到这一版"
                                    className="shrink-0 text-[10px] text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 px-1.5 py-1 rounded">
                                    ⟲
                                </button>
                            </div>

                            {open && (
                                <div className="px-4 pb-3">
                                    <DiffDetail d={h.sincePrev} title="这次保存做了什么" />
                                    <DiffDetail d={h.vsCurrent} title="回滚到这里，相对当前会" />
                                    <button
                                        onClick={() => onRestore(h.ts)}
                                        className="mt-2 w-full text-xs py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-bold">
                                        回滚到这里
                                    </button>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};
