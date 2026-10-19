import React, { useMemo, useState } from 'react';
import { EditorDoc, diffDocsDetail } from './model';
import { BackupEntry, substitutePart, countLabelOf } from './backupStore';
import { DiffChips } from './HistoryPanel';

const timeOf = (ms: number | null): string =>
    ms ? new Date(ms).toLocaleString('zh-CN', { hour12: false }) : '（时间未知）';

/** 恢复到这份备份，相对当前编辑器内容会差什么 */
const diffOf = (current: EditorDoc, entry: BackupEntry) => {
    try {
        const candidate = substitutePart(current, entry.key, JSON.parse(entry.text));
        return diffDocsDetail(current, candidate);
    } catch {
        return null;
    }
};

interface Props {
    entries: BackupEntry[];
    current: EditorDoc;
    onRefresh: () => void;
    onRestore: (entry: BackupEntry) => void;
    onClose: () => void;
}

/**
 * 磁盘备份面板：content/data/ 下的 3 代 .json.bak1/.bak2/.bak3（外加旧版 .bak）。
 *
 * 这是在浏览器历史、localStorage 草稿全部失效之后，磁盘上最后的退路 ——
 * 清浏览数据、换电脑都不受影响。每次保存之前，旧内容会被推进 bak1。
 */
export const BackupPanel: React.FC<Props> = ({ entries, current, onRefresh, onRestore, onClose }) => {
    const [busy, setBusy] = useState(false);
    const grouped = useMemo(() => {
        const map = new Map<string, BackupEntry[]>();
        for (const e of entries) {
            const list = map.get(e.label) ?? [];
            list.push(e);
            map.set(e.label, list);
        }
        return [...map.entries()];
    }, [entries]);

    const handleRestore = (e: BackupEntry) => {
        setBusy(true);
        try { onRestore(e); } finally { setBusy(false); }
    };

    return (
        <div className="absolute right-4 top-16 z-40 w-96 bg-white border border-slate-200 rounded-lg shadow-2xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-700">磁盘备份（.bak）</span>
                <div className="flex items-center gap-2">
                    <button onClick={onRefresh} disabled={busy}
                        className="text-[10px] text-slate-400 hover:text-indigo-600 disabled:opacity-40">刷新</button>
                    <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-sm">✕</button>
                </div>
            </div>

            <div className="px-4 py-2 bg-amber-50/60 border-b border-amber-100 text-[10px] text-amber-700 leading-relaxed">
                这是磁盘上 content/data/ 里的 .bak 文件 —— 清浏览器数据、换电脑都还在。
                手动保存做三代轮转（bak1 最新），自动保存只更新 bak1。
                点「⟲ 恢复」时磁盘当前内容会先被推进 bak1，所以恢复错了也能再退一步。
            </div>

            <div className="max-h-[62vh] overflow-y-auto custom-scrollbar">
                {grouped.length === 0 && (
                    <div className="p-4 text-xs text-slate-400">
                        磁盘上还没有 .bak 备份（或者目录已断开）。
                        连接 content 目录并保存一次之后，这里就会出现 4 个文件 × 最多 3 代备份。
                    </div>
                )}
                {grouped.map(([label, list]) => (
                    <div key={label} className="border-b border-slate-100">
                        <div className="px-4 pt-2.5 pb-1 text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                            {label}
                        </div>
                        {list.map(e => {
                            const d = diffOf(current, e);
                            return (
                                <div key={e.path} className="flex items-start gap-1 px-4 py-2 hover:bg-indigo-50 transition-colors">
                                    <div className="flex-1 min-w-0">
                                        <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                                            <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono">
                                                第 {e.gen} 代
                                            </span>
                                            <span className="text-[10px] font-normal text-slate-400 font-mono">
                                                {e.name}
                                            </span>
                                        </div>
                                        <div className="text-[10px] text-slate-400 mt-0.5">
                                            {timeOf(e.lastModified)} · {countLabelOf(e.key, e.count)}
                                        </div>
                                        {e.parseOk
                                            ? <DiffChips d={d} />
                                            : <div className="text-[10px] text-red-500 mt-1">内容不是合法 JSON（旧版或手改坏的备份）</div>}
                                    </div>
                                    <button
                                        onClick={() => handleRestore(e)}
                                        title="把这份备份恢复到磁盘上的正式文件（磁盘当前内容会先推进 bak1）"
                                        className="shrink-0 text-[10px] text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 px-1.5 py-1 rounded">
                                        ⟲
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                ))}
            </div>
        </div>
    );
};
