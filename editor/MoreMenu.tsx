// ============================================================
// editor/MoreMenu.tsx — 顶栏「⋯ 更多」下拉菜单
//
// 为什么要有它：
//   顶栏右侧原本挤了十几个按钮（撤销/重做/历史/磁盘备份/备份/导入/重置…），
//   窄屏下会把标题和标签页顶没。现在只把高频项（错误徽标 / 连接状态 /
//   自动保存 / 保存）留在顶栏，低频项全部收进这个「⋯」菜单。
//
// 加菜单项的正确姿势：
//   改 EditorApp.tsx 里传给 <MoreMenu groups={...}> 的那个数组即可，
//   本文件不用动。菜单的开关、点外部关闭、Esc 关闭都在这里统一处理。
// ============================================================

import React, { useEffect, useRef, useState } from 'react';

export interface MoreMenuItem {
    /** 菜单项文字 */
    label: string;
    /** 点击后做什么；不传就是纯展示项 */
    onClick?: () => void;
    /** 置灰不可点（如「还没连目录」时的磁盘备份） */
    disabled?: boolean;
    /** 右侧灰色小字，一般写快捷键，如 'Ctrl+Z' */
    hint?: string;
    /** 鼠标悬停时的说明文字，用来解释为什么置灰、或者这一步会干什么 */
    title?: string;
    /** 破坏性操作（重置 / 断开目录），文字标红以示警告 */
    danger?: boolean;
}

export interface MoreMenuGroup {
    /** 分组标题，如「编辑」「备份」；不传就不显示 */
    title?: string;
    items: MoreMenuItem[];
}

interface Props {
    groups: MoreMenuGroup[];
    /** 「⋯」按钮的悬停说明 */
    buttonTitle?: string;
    /** 外部有相关面板打开时（如版本历史抽屉），「⋯」保持高亮，提示入口在这里 */
    highlight?: boolean;
}

export const MoreMenu: React.FC<Props> = ({ groups, buttonTitle = '更多操作', highlight = false }) => {
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        // 点组件外面 → 关。注意用 mousedown 而非 click，
        // 否则页面上的按钮会先被这次点击触发，行为会很怪。
        const onDown = (e: MouseEvent) => {
            if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const lit = open || highlight;

    return (
        <div className="relative" ref={rootRef}>
            <button
                type="button"
                onClick={() => setOpen(o => !o)}
                title={buttonTitle}
                aria-haspopup="menu"
                aria-expanded={open}
                className={`px-2.5 py-1.5 rounded text-sm leading-none transition-colors ${
                    lit ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}>
                ⋯
            </button>

            {open && (
                <div role="menu"
                    className="absolute right-0 top-full mt-1 z-50 min-w-[13rem] bg-slate-800 border border-slate-700 rounded-lg shadow-xl py-1">
                    {groups.map((g, gi) => (
                        <div key={g.title ?? gi} className={gi > 0 ? 'border-t border-slate-700 mt-1 pt-1' : ''}>
                            {g.title && (
                                <div className="px-3 py-1 text-[10px] uppercase tracking-widest text-slate-500">
                                    {g.title}
                                </div>
                            )}
                            {g.items.map(it => (
                                <button
                                    key={it.label}
                                    type="button"
                                    role="menuitem"
                                    title={it.title}
                                    disabled={it.disabled}
                                    onClick={() => {
                                        if (it.disabled) return;
                                        setOpen(false);
                                        it.onClick?.();
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-xs flex items-baseline gap-3 text-slate-300 hover:bg-slate-700 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-slate-300">
                                    <span className={it.danger ? 'text-red-400' : ''}>{it.label}</span>
                                    {it.hint && (
                                        <span className="ml-auto text-[10px] text-slate-500 shrink-0">{it.hint}</span>
                                    )}
                                </button>
                            ))}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};
