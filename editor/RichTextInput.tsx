// ============================================================
// editor/RichTextInput.tsx — 编辑器富文本可编辑组件
//
// 让作者在可视化编辑器里像用轻量文档工具一样编辑剧情、选项、日志、档案与考核文案：
//   - 选中文字点工具栏一键套用：加粗、斜体、下划线、高亮、预设语义色、自定义取色
//   - 支持一键「清除格式」
//   - 支持「实时效果预览」（可切换亮底/暗底预览，贴合游戏多种主题）
// ============================================================

import React, { useRef, useState } from 'react';
import {
    RICH_COLOR_PRESETS,
    RichWrapKind,
    applyRichWrap,
    clearRichTextSelection,
    hasRichTextMarkup,
} from '../engine/richText';
import { RichTextView } from '../components/RichText';

interface Props {
    value: string;
    onChange: (next: string) => void;
    multiline?: boolean;
    rows?: number;
    placeholder?: string;
    inputClassName?: string;
    /** 紧凑模式（用于单行选项/提示等，把颜色按钮与预览折叠或做小） */
    compact?: boolean;
    /** 默认展开预览（或当文本已经包含标记时自动亮出预览按钮） */
    defaultPreview?: boolean;
}

export const RichTextField: React.FC<Props> = ({
    value,
    onChange,
    multiline = false,
    rows = 4,
    placeholder,
    inputClassName,
    compact = false,
    defaultPreview = false,
}) => {
    const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
    const hasMarkup = hasRichTextMarkup(value);
    const [toolbarOpen, setToolbarOpen] = useState(!compact);
    const [showPreview, setShowPreview] = useState(() => defaultPreview || (!compact && hasMarkup));
    const [darkPreview, setDarkPreview] = useState(true);
    const [customColor, setCustomColor] = useState('#e11d48');

    const applyWrap = (kind: RichWrapKind) => {
        const el = inputRef.current;
        const selStart = el?.selectionStart ?? value.length;
        const selEnd = el?.selectionEnd ?? value.length;
        const res = applyRichWrap(value, selStart, selEnd, kind);
        onChange(res.value);
        if (!showPreview) setShowPreview(true);

        requestAnimationFrame(() => {
            const target = inputRef.current;
            if (!target) return;
            target.focus();
            target.setSelectionRange(res.selectionStart, res.selectionEnd);
        });
    };

    const handleClear = () => {
        const el = inputRef.current;
        const selStart = el?.selectionStart ?? 0;
        const selEnd = el?.selectionEnd ?? 0;
        const res = clearRichTextSelection(value, selStart, selEnd);
        onChange(res.value);

        requestAnimationFrame(() => {
            const target = inputRef.current;
            if (!target) return;
            target.focus();
            target.setSelectionRange(res.selectionStart, res.selectionEnd);
        });
    };

    const baseInputCls = inputClassName
        ?? 'w-full px-3 py-2 border border-slate-300 rounded bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300';

    const toolBtnCls = compact
        ? 'px-1.5 py-0.5 text-[11px] rounded border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-300 text-slate-700 transition-colors leading-none'
        : 'px-2 py-1 text-xs rounded border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-300 text-slate-700 transition-colors leading-none';

    const toolbarEl = (
        <div className={`flex flex-wrap items-center gap-1 bg-slate-50 border border-slate-200 rounded px-2 ${compact ? 'py-1' : 'py-1.5'}`}>
            <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => applyWrap('bold')}
                title="加粗 (**文字**)"
                className={`${toolBtnCls} font-bold`}
            >
                B
            </button>
            <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => applyWrap('italic')}
                title="斜体 (*文字*)"
                className={`${toolBtnCls} italic font-serif`}
            >
                I
            </button>
            <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => applyWrap('underline')}
                title="下划线 (__文字__)"
                className={`${toolBtnCls} underline`}
            >
                U
            </button>
            <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => applyWrap('highlight')}
                title="荧光高亮 ([hl]文字[/hl])"
                className={`${toolBtnCls} bg-amber-100/70 text-amber-900 border-amber-300`}
            >
                高亮
            </button>

            <span className="w-px h-4 bg-slate-200 mx-0.5" aria-hidden="true" />

            {RICH_COLOR_PRESETS.map(p => (
                <button
                    key={p.key}
                    type="button"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => applyWrap({ color: p.key })}
                    title={`${p.label} ([${p.key}]文字[/${p.key}])`}
                    className={`${toolBtnCls} flex items-center gap-1`}
                >
                    <span
                        className="w-2.5 h-2.5 rounded-full inline-block border border-black/15"
                        style={{ backgroundColor: p.swatch }}
                    />
                    {!compact && <span>{p.label.slice(-1)}</span>}
                </button>
            ))}

            {/* 自定义颜色 */}
            <span
                title="先在左侧色块选色，再点右侧「自定义色」套用到选中文字"
                className={`${toolBtnCls} flex items-center gap-1`}
            >
                <input
                    type="color"
                    aria-label="选择自定义文字颜色"
                    value={customColor}
                    onChange={e => setCustomColor(e.target.value)}
                    className="w-3.5 h-3.5 p-0 border-0 bg-transparent cursor-pointer"
                />
                <button
                    type="button"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => applyWrap({ color: customColor })}
                    className="text-[11px] font-medium hover:text-indigo-600 cursor-pointer"
                >
                    {compact ? '色' : '自定义色'}
                </button>
            </span>

            <span className="w-px h-4 bg-slate-200 mx-0.5" aria-hidden="true" />

            <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={handleClear}
                title="清除选中内容（无选区则清除整段）的颜色与加粗格式"
                className={`${toolBtnCls} text-slate-500 hover:text-rose-600 hover:border-rose-200`}
            >
                清格式
            </button>

            <button
                type="button"
                onClick={() => setShowPreview(v => !v)}
                className={`ml-auto px-2 py-0.5 text-[11px] rounded border transition-colors ${
                    showPreview
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
            >
                {showPreview ? '收起预览' : '预览效果'}
            </button>
        </div>
    );

    const inputEl = multiline ? (
        <textarea
            ref={el => { inputRef.current = el; }}
            rows={rows}
            className={baseInputCls}
            value={value}
            placeholder={placeholder}
            onChange={e => onChange(e.target.value)}
        />
    ) : (
        <input
            ref={el => { inputRef.current = el; }}
            className={baseInputCls}
            value={value}
            placeholder={placeholder}
            onChange={e => onChange(e.target.value)}
        />
    );

    return (
        <div className="space-y-1.5">
            {compact ? (
                <>
                    <div className="flex items-start gap-1.5">
                        <div className="flex-1 min-w-0">{inputEl}</div>
                        <button
                            type="button"
                            onMouseDown={e => e.preventDefault()}
                            onClick={() => setToolbarOpen(v => !v)}
                            title={toolbarOpen ? '收起文本格式工具栏' : '展开加粗/变色/预览工具栏'}
                            className={`px-2 py-1.5 rounded border text-xs font-semibold shrink-0 transition-colors ${
                                toolbarOpen
                                    ? 'bg-sky-600 text-white border-sky-600'
                                    : hasMarkup
                                        ? 'bg-sky-50 text-sky-700 border-sky-300 hover:bg-sky-100'
                                        : 'bg-white text-slate-500 border-slate-200 hover:text-sky-700 hover:border-sky-300'
                            }`}
                        >
                            Aa{hasMarkup && !toolbarOpen ? ' · 已上色' : ''}
                        </button>
                        {hasMarkup && !toolbarOpen && (
                            <button
                                type="button"
                                onClick={() => setShowPreview(v => !v)}
                                title={showPreview ? '收起预览' : '预览富文本效果'}
                                className={`px-2 py-1.5 rounded border text-xs shrink-0 transition-colors ${
                                    showPreview
                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                        : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                                }`}
                            >
                                预览
                            </button>
                        )}
                    </div>
                    {toolbarOpen && toolbarEl}
                </>
            ) : (
                <>
                    {toolbarEl}
                    {inputEl}
                </>
            )}

            {/* 实时预览区 */}
            {showPreview && (
                <div className={`rounded border p-3 text-sm transition-colors ${
                    darkPreview
                        ? 'bg-[#0f172a] border-slate-700 text-slate-200'
                        : 'bg-white border-slate-200 text-slate-800'
                }`}>
                    <div className="flex items-center justify-between mb-1.5 pb-1 border-b border-current/10 text-[10px] font-mono opacity-75">
                        <span>玩家视角效果预览</span>
                        <button
                            type="button"
                            onClick={() => setDarkPreview(d => !d)}
                            className="px-1.5 py-0.5 rounded border border-current/25 hover:opacity-100"
                        >
                            {darkPreview ? '切换亮底预览' : '切换暗底预览'}
                        </button>
                    </div>
                    {value ? (
                        <RichTextView
                            text={value}
                            isDark={darkPreview}
                            inline={!multiline}
                            paragraphClassName="mb-1.5 leading-7 last:mb-0"
                        />
                    ) : (
                        <span className="text-xs opacity-50">（当前为空，输入文字或选中后点上方按钮试试）</span>
                    )}
                </div>
            )}
        </div>
    );
};
