// ============================================================
// components/RichText.tsx — 全局安全富文本渲染器
//
// 提供两套出口：
//   - RichTextView：不依赖 ThemeContext，可在编辑器预览区等无 Provider 环境复用
//   - RichText：自动读取当前游戏主题（亮色/暗色/Retro），自适应文字颜色对比度
// ============================================================

import React from 'react';
import { useTheme } from '../contexts/ThemeContext';
import { parseRichText, RICH_COLOR_PRESETS, RichTextRun } from '../engine/richText';

const PRESET_CLASS_MAP: Record<string, { light: string; dark: string }> = Object.fromEntries(
    RICH_COLOR_PRESETS.map(p => [p.key, { light: p.lightClass, dark: p.darkClass }]),
);

const renderRun = (run: RichTextRun, idx: number, isDark: boolean) => {
    const classes: string[] = [];
    let style: React.CSSProperties | undefined;

    if (run.bold) classes.push('font-bold');
    if (run.italic) classes.push('italic');
    if (run.underline) classes.push('underline underline-offset-4');

    if (run.highlight) {
        classes.push(
            isDark
                ? 'px-1 py-0.5 rounded-sm bg-amber-500/20 text-amber-200 border border-amber-400/30'
                : 'px-1 py-0.5 rounded-sm bg-amber-200/75 text-slate-900',
        );
    }

    if (run.color) {
        const preset = PRESET_CLASS_MAP[run.color];
        if (preset) {
            classes.push(isDark ? preset.dark : preset.light);
        } else {
            style = { color: run.color };
        }
    }

    if (classes.length === 0 && !style) {
        return <React.Fragment key={idx}>{run.text}</React.Fragment>;
    }

    return (
        <span key={idx} className={classes.join(' ') || undefined} style={style}>
            {run.text}
        </span>
    );
};

export interface RichTextViewProps {
    text?: string | null;
    isDark?: boolean;
    inline?: boolean;
    className?: string;
    paragraphClassName?: string;
}

export const RichTextView: React.FC<RichTextViewProps> = ({
    text,
    isDark = false,
    inline = true,
    className,
    paragraphClassName,
}) => {
    if (!text) return null;

    if (inline) {
        const lines = text.split('\n');
        return (
            <span className={className}>
                {lines.map((line, lineIdx) => {
                    const runs = parseRichText(line);
                    return (
                        <React.Fragment key={lineIdx}>
                            {lineIdx > 0 && <br />}
                            {runs.map((run, idx) => renderRun(run, idx, isDark))}
                        </React.Fragment>
                    );
                })}
            </span>
        );
    }

    const paragraphs = text.split('\n');
    return (
        <div className={className}>
            {paragraphs.map((para, pIdx) => {
                if (!para.trim()) {
                    return <div key={pIdx} className="h-3" aria-hidden="true" />;
                }
                const runs = parseRichText(para);
                return (
                    <p key={pIdx} className={paragraphClassName ?? 'mb-3 leading-7'}>
                        {runs.map((run, idx) => renderRun(run, idx, isDark))}
                    </p>
                );
            })}
        </div>
    );
};

export interface RichTextProps {
    text?: string | null;
    inline?: boolean;
    className?: string;
    paragraphClassName?: string;
}

/** 游戏侧主题自适应富文本组件（需位于 ThemeProvider 内） */
export const RichText: React.FC<RichTextProps> = (props) => {
    const { currentTheme } = useTheme();
    const isDark = currentTheme.mode === 'dark';
    return <RichTextView {...props} isDark={isDark} />;
};
