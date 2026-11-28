// ============================================================
// engine/richText.ts — 全局轻量富文本解析与编辑工具（纯函数，零 DOM 依赖）
//
// 支持语法（零 HTML 注入，纯文本安全解析）：
//   **加粗**
//   *斜体*
//   __下划线__
//   [hl]高亮[/hl]  或  [highlight]高亮[/highlight]
//   [red]...[/red] / [amber]...[/amber] / [cyan]...[/cyan]
//   [emerald]...[/emerald] / [violet]...[/violet] / [muted]...[/muted]
//   [color=#RRGGBB]...[/color]  或  [c=#RRGGBB]...[/c]
//   反斜杠转义：\* \_ \[ \] \\
//
// 未闭合或未知标签按普通文本原样保留，绝不吞字或抛错。
// ============================================================

export type RichTextColorKey = 'red' | 'amber' | 'cyan' | 'emerald' | 'violet' | 'muted';

export interface RichColorPreset {
    key: RichTextColorKey;
    label: string;
    swatch: string;
    lightClass: string;
    darkClass: string;
}

export const RICH_COLOR_PRESETS: readonly RichColorPreset[] = [
    { key: 'red', label: '警示红', swatch: '#ef4444', lightClass: 'text-rose-600', darkClass: 'text-rose-400' },
    { key: 'amber', label: '重要金', swatch: '#f59e0b', lightClass: 'text-amber-700', darkClass: 'text-amber-300' },
    { key: 'cyan', label: '精神青', swatch: '#06b6d4', lightClass: 'text-cyan-700', darkClass: 'text-cyan-300' },
    { key: 'emerald', label: '安全绿', swatch: '#10b981', lightClass: 'text-emerald-700', darkClass: 'text-emerald-300' },
    { key: 'violet', label: '羁绊紫', swatch: '#8b5cf6', lightClass: 'text-violet-700', darkClass: 'text-violet-300' },
    { key: 'muted', label: '低语灰', swatch: '#64748b', lightClass: 'text-slate-500', darkClass: 'text-slate-400' },
] as const;

const PRESET_SET = new Set<string>(RICH_COLOR_PRESETS.map(p => p.key));

export interface RichTextRun {
    text: string;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    highlight: boolean;
    color?: string;
}

interface ParseStyle {
    bold: boolean;
    italic: boolean;
    underline: boolean;
    highlight: boolean;
    color?: string;
}

const EMPTY_STYLE: ParseStyle = {
    bold: false,
    italic: false,
    underline: false,
    highlight: false,
};

export const isValidHexColor = (raw: string): boolean =>
    /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(raw.trim());

/**
 * 在 src[from..] 中寻找未转义且未跨换行的闭合标记（如 **、__、*）。
 * 允许跨换行吗？对于成对标签 [red]...[/red] 允许跨换行；
 * 对于 markdown 符号 ** / * / __ 限制在同一段落（不跨 \n）可避免误伤孤立星号。
 */
const findClosingInlineMarker = (src: string, from: number, marker: string): number => {
    for (let i = from; i < src.length; i++) {
        const ch = src[i];
        if (ch === '\\') {
            i++;
            continue;
        }
        if (ch === '\n') return -1;
        if (src.startsWith(marker, i)) {
            // 对单星号 *：避免把 ** 当成闭合 *
            if (marker === '*' && src.startsWith('**', i)) {
                i++;
                continue;
            }
            if (i > from) return i;
        }
    }
    return -1;
};

interface OpenTagMatch {
    endIndex: number;       // '[' 对应 ']' 的下一位索引
    closeTag: string;       // 对应的闭合标签（如 '[/red]' 或 '[/color]'）
    patch: Partial<ParseStyle>;
}

const matchOpenBracketTag = (src: string, pos: number): OpenTagMatch | null => {
    if (src[pos] !== '[') return null;
    const closeBracket = src.indexOf(']', pos + 1);
    if (closeBracket === -1 || closeBracket - pos > 32) return null;

    const rawInside = src.slice(pos + 1, closeBracket).trim();
    if (!rawInside || rawInside.startsWith('/')) return null;

    const lower = rawInside.toLowerCase();
    if (lower === 'hl' || lower === 'highlight') {
        return {
            endIndex: closeBracket + 1,
            closeTag: `[/${lower}]`,
            patch: { highlight: true },
        };
    }

    if (PRESET_SET.has(lower)) {
        return {
            endIndex: closeBracket + 1,
            closeTag: `[/${lower}]`,
            patch: { color: lower },
        };
    }

    const eqIdx = rawInside.indexOf('=');
    if (eqIdx > 0) {
        const key = rawInside.slice(0, eqIdx).trim().toLowerCase();
        const val = rawInside.slice(eqIdx + 1).trim();
        if ((key === 'color' || key === 'c') && isValidHexColor(val)) {
            return {
                endIndex: closeBracket + 1,
                closeTag: `[/${key}]`,
                patch: { color: val },
            };
        }
    }

    return null;
};

/**
 * 寻找与 tag 匹配的闭合标签索引（支持同名嵌套计数，大小写不敏感）。
 */
const findClosingBracketTag = (src: string, from: number, closeTag: string): number => {
    const tagName = closeTag.slice(2, -1).toLowerCase();
    const lowerSrc = src.toLowerCase();
    let depth = 1;
    let i = from;

    while (i < src.length) {
        if (src[i] === '\\') {
            i += 2;
            continue;
        }
        if (src[i] === '[') {
            if (lowerSrc.startsWith(`[/${tagName}]`, i)) {
                depth--;
                if (depth === 0) return i;
                i += tagName.length + 3;
                continue;
            }
            if (
                lowerSrc.startsWith(`[${tagName}]`, i) ||
                lowerSrc.startsWith(`[${tagName}=`, i)
            ) {
                const closeB = src.indexOf(']', i + 1);
                if (closeB !== -1 && closeB - i <= 32) {
                    depth++;
                    i = closeB + 1;
                    continue;
                }
            }
        }
        i++;
    }
    return -1;
};

const pushText = (out: RichTextRun[], text: string, style: ParseStyle) => {
    if (!text) return;
    const prev = out[out.length - 1];
    if (
        prev &&
        prev.bold === style.bold &&
        prev.italic === style.italic &&
        prev.underline === style.underline &&
        prev.highlight === style.highlight &&
        prev.color === style.color
    ) {
        prev.text += text;
    } else {
        out.push({ text, ...style });
    }
};

const parseInto = (src: string, style: ParseStyle, out: RichTextRun[]) => {
    let i = 0;
    let buf = '';

    const flush = () => {
        if (buf) {
            pushText(out, buf, style);
            buf = '';
        }
    };

    while (i < src.length) {
        const ch = src[i];

        // 转义符
        if (ch === '\\' && i + 1 < src.length) {
            const next = src[i + 1];
            if (next === '*' || next === '_' || next === '[' || next === ']' || next === '\\') {
                buf += next;
                i += 2;
                continue;
            }
        }

        // **加粗**
        if (src.startsWith('**', i)) {
            const closeIdx = findClosingInlineMarker(src, i + 2, '**');
            if (closeIdx !== -1) {
                flush();
                parseInto(src.slice(i + 2, closeIdx), { ...style, bold: true }, out);
                i = closeIdx + 2;
                continue;
            }
        }

        // __下划线__
        if (src.startsWith('__', i)) {
            const closeIdx = findClosingInlineMarker(src, i + 2, '__');
            if (closeIdx !== -1) {
                flush();
                parseInto(src.slice(i + 2, closeIdx), { ...style, underline: true }, out);
                i = closeIdx + 2;
                continue;
            }
        }

        // *斜体*
        if (ch === '*' && !src.startsWith('**', i)) {
            const closeIdx = findClosingInlineMarker(src, i + 1, '*');
            if (closeIdx !== -1) {
                flush();
                parseInto(src.slice(i + 1, closeIdx), { ...style, italic: true }, out);
                i = closeIdx + 1;
                continue;
            }
        }

        // [tag]...[/tag]
        if (ch === '[') {
            const openTag = matchOpenBracketTag(src, i);
            if (openTag) {
                const closeIdx = findClosingBracketTag(src, openTag.endIndex, openTag.closeTag);
                if (closeIdx !== -1) {
                    flush();
                    parseInto(
                        src.slice(openTag.endIndex, closeIdx),
                        { ...style, ...openTag.patch },
                        out,
                    );
                    i = closeIdx + openTag.closeTag.length;
                    continue;
                }
            }
        }

        buf += ch;
        i++;
    }

    flush();
};

/**
 * 解析全局文本为扁平化的样式片段列表。
 */
export const parseRichText = (input: string): RichTextRun[] => {
    if (!input) return [];
    const out: RichTextRun[] = [];
    parseInto(input, EMPTY_STYLE, out);
    return out;
};

/**
 * 去除所有富文本标记，还原纯文本（供关键词判断/字符统计/清格式使用）。
 */
export const stripRichText = (input: string): string => {
    if (!input) return '';
    return parseRichText(input).map(r => r.text).join('');
};

export const hasRichTextMarkup = (input: string): boolean => {
    if (!input) return false;
    return parseRichText(input).some(
        r => r.bold || r.italic || r.underline || r.highlight || r.color !== undefined,
    );
};

// ---------------------------------------------------------------
// 编辑器工具栏辅助函数（纯函数，可直接单测）
// ---------------------------------------------------------------

export type RichWrapKind =
    | 'bold'
    | 'italic'
    | 'underline'
    | 'highlight'
    | { color: string };

const wrapperForKind = (kind: RichWrapKind): { open: string; close: string; placeholder: string } => {
    if (kind === 'bold') return { open: '**', close: '**', placeholder: '加粗重点' };
    if (kind === 'italic') return { open: '*', close: '*', placeholder: '斜体文本' };
    if (kind === 'underline') return { open: '__', close: '__', placeholder: '下划线内容' };
    if (kind === 'highlight') return { open: '[hl]', close: '[/hl]', placeholder: '高亮关键词' };
    const color = kind.color.trim();
    if (PRESET_SET.has(color)) {
        return { open: `[${color}]`, close: `[/${color}]`, placeholder: '重点文本' };
    }
    const safeColor = isValidHexColor(color) ? color : '#ef4444';
    return { open: `[color=${safeColor}]`, close: '[/color]', placeholder: '自定义色文本' };
};

/**
 * 对选中文本套用富文本格式标签：
 * - 若有选中范围：直接包裹选中内容，并把选区保持在内层文本上（方便连点加粗+变色）
 * - 若当前为无选区光标：插入默认占位词并全选该占位词，作者可直接打字替换
 */
export const applyRichWrap = (
    value: string,
    selStart: number,
    selEnd: number,
    kind: RichWrapKind,
): { value: string; selectionStart: number; selectionEnd: number } => {
    const start = Math.max(0, Math.min(selStart, value.length));
    const end = Math.max(start, Math.min(selEnd, value.length));
    const { open, close, placeholder } = wrapperForKind(kind);

    const selected = value.slice(start, end);
    const inner = selected.length > 0 ? selected : placeholder;
    const nextValue = value.slice(0, start) + open + inner + close + value.slice(end);
    const nextStart = start + open.length;
    const nextEnd = nextStart + inner.length;

    return { value: nextValue, selectionStart: nextStart, selectionEnd: nextEnd };
};

/**
 * 清除选区（若无选区则清除整段文本）内的富文本标记，保留纯文字。
 */
export const clearRichTextSelection = (
    value: string,
    selStart: number,
    selEnd: number,
): { value: string; selectionStart: number; selectionEnd: number } => {
    const start = Math.max(0, Math.min(selStart, value.length));
    const end = Math.max(start, Math.min(selEnd, value.length));

    if (start === end) {
        const cleaned = stripRichText(value);
        return { value: cleaned, selectionStart: 0, selectionEnd: cleaned.length };
    }

    const cleaned = stripRichText(value.slice(start, end));
    const nextValue = value.slice(0, start) + cleaned + value.slice(end);
    return { value: nextValue, selectionStart: start, selectionEnd: start + cleaned.length };
};
