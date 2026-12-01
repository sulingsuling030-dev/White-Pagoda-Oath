// ============================================================
// editor/QuickSearchModal.tsx — 全局快捷跳转弹窗 (Ctrl+K)
//
// 跨「剧情事件 / 任务 / 角色 / 地点 / 战斗 / 考核 / Flag」快速检索直达。
// ============================================================

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    GlobalSearchItem,
    SearchItemKind,
    buildGlobalSearchItems,
    MinimalEditorDocForSearch,
} from './editorHelpers';

interface Props {
    open: boolean;
    doc: MinimalEditorDocForSearch;
    knownFlags: readonly string[];
    onClose: () => void;
    onPick: (item: GlobalSearchItem) => void;
}

const KIND_STYLE: Record<SearchItemKind, string> = {
    EVENT: 'bg-sky-100 text-sky-800',
    MISSION: 'bg-teal-100 text-teal-800',
    CHARACTER: 'bg-violet-100 text-violet-800',
    LOCATION: 'bg-indigo-100 text-indigo-800',
    COMBAT: 'bg-rose-100 text-rose-800',
    EVALUATION: 'bg-amber-100 text-amber-800',
    FLAG: 'bg-slate-200 text-slate-700',
};

export const QuickSearchModal: React.FC<Props> = ({
    open,
    doc,
    knownFlags,
    onClose,
    onPick,
}) => {
    const [query, setQuery] = useState('');
    const [activeIdx, setActiveIdx] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);

    const items = useMemo(
        () => buildGlobalSearchItems(doc, query, knownFlags, 30),
        [doc, query, knownFlags],
    );

    useEffect(() => {
        if (!open) return;
        setQuery('');
        setActiveIdx(0);
        const timer = setTimeout(() => inputRef.current?.focus(), 20);
        return () => clearTimeout(timer);
    }, [open]);

    useEffect(() => {
        if (activeIdx >= items.length) setActiveIdx(Math.max(0, items.length - 1));
    }, [items.length, activeIdx]);

    if (!open) return null;

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIdx(i => (items.length ? (i + 1) % items.length : 0));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIdx(i => (items.length ? (i - 1 + items.length) % items.length : 0));
        } else if (e.key === 'Enter' && items[activeIdx]) {
            e.preventDefault();
            onPick(items[activeIdx]);
            onClose();
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-start justify-center pt-20 px-4"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-label="全局快速搜索"
                className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden"
                onClick={e => e.stopPropagation()}
                onKeyDown={handleKeyDown}
            >
                <div className="p-3 border-b border-slate-200 flex items-center gap-2.5 bg-slate-50">
                    <span className="text-slate-400 text-sm shrink-0">🔍</span>
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={e => { setQuery(e.target.value); setActiveIdx(0); }}
                        placeholder="搜索剧情、任务、角色、地点、战斗、考核或 Flag 名称…"
                        className="flex-1 bg-transparent text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
                    />
                    <span className="text-[11px] font-mono text-slate-400 px-1.5 py-0.5 rounded bg-white border border-slate-200 shrink-0">
                        ESC
                    </span>
                </div>

                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 custom-scrollbar">
                    {items.length === 0 ? (
                        <div className="py-10 text-center text-sm text-slate-400">
                            没有匹配的内容，换个关键词试试
                        </div>
                    ) : (
                        items.map((item, idx) => {
                            const selected = idx === activeIdx;
                            return (
                                <button
                                    key={`${item.kind}:${item.id}`}
                                    type="button"
                                    onMouseEnter={() => setActiveIdx(idx)}
                                    onClick={() => { onPick(item); onClose(); }}
                                    className={`w-full text-left px-4 py-2.5 flex items-center gap-3 transition-colors ${
                                        selected ? 'bg-indigo-50' : 'hover:bg-slate-50'
                                    }`}
                                >
                                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded shrink-0 ${KIND_STYLE[item.kind]}`}>
                                        {item.kindLabel}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <div className="text-sm font-semibold text-slate-800 truncate">{item.title}</div>
                                        <div className="text-[11px] text-slate-500 font-mono truncate">{item.subtitle}</div>
                                    </div>
                                    {selected && (
                                        <span className="text-[11px] text-indigo-600 font-medium shrink-0">Enter 跳转 ↵</span>
                                    )}
                                </button>
                            );
                        })
                    )}
                </div>

                <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-400">
                    <span>↑↓ 选择 · Enter 跳转 · Esc 关闭</span>
                    <span>快捷键：Ctrl + K</span>
                </div>
            </div>
        </div>
    );
};
