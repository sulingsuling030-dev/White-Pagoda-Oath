// ============================================================
// editor/SectionCard.tsx — 语义色标功能区块容器
//
// 用「浅底白卡 + 2px 顶部语义色条 + 轻染色标题栏」区分功能职责，
// 保持表单高可读性的同时一眼识别“基础/条件/文本/选项/数值/联动”。
// ============================================================

import React, { useState } from 'react';

export type SectionTone =
    | 'identity'   // 靛蓝：基本信息 / 身份 / 基础设置
    | 'trigger'    // 琥珀：触发方式 / 前置条件 / 限时 / 解锁
    | 'narrative'  // 天青：剧情正文 / 文案 / 对白描写
    | 'choice'     // 紫罗兰：玩家选项 / 对话树
    | 'reward'     // 翠绿：数值变化 / 奖励 / 档位
    | 'mission'    // 青绿：任务联动 / 目标 / 指标
    | 'combat';    // 玫瑰红：战斗遭遇 / 过期惩罚

const TONE_STYLES: Record<SectionTone, {
    card: string;
    header: string;
    marker: string;
    title: string;
    summary: string;
    tag: string;
}> = {
    identity: {
        card: 'bg-white border border-indigo-200/80 border-t-2 border-t-indigo-500 rounded-lg overflow-hidden shadow-xs',
        header: 'bg-indigo-50/60 border-b border-indigo-100',
        marker: 'bg-indigo-500',
        title: 'text-indigo-950',
        summary: 'text-indigo-700/80',
        tag: 'text-indigo-700 bg-indigo-100/70',
    },
    trigger: {
        card: 'bg-white border border-amber-200/90 border-t-2 border-t-amber-500 rounded-lg overflow-hidden shadow-xs',
        header: 'bg-amber-50/65 border-b border-amber-100',
        marker: 'bg-amber-500',
        title: 'text-amber-950',
        summary: 'text-amber-800/80',
        tag: 'text-amber-800 bg-amber-100/80',
    },
    narrative: {
        card: 'bg-white border border-sky-200/90 border-t-2 border-t-sky-500 rounded-lg overflow-hidden shadow-xs',
        header: 'bg-sky-50/65 border-b border-sky-100',
        marker: 'bg-sky-500',
        title: 'text-sky-950',
        summary: 'text-sky-800/80',
        tag: 'text-sky-800 bg-sky-100/80',
    },
    choice: {
        card: 'bg-white border border-violet-200/90 border-t-2 border-t-violet-500 rounded-lg overflow-hidden shadow-xs',
        header: 'bg-violet-50/65 border-b border-violet-100',
        marker: 'bg-violet-500',
        title: 'text-violet-950',
        summary: 'text-violet-800/80',
        tag: 'text-violet-800 bg-violet-100/80',
    },
    reward: {
        card: 'bg-white border border-emerald-200/90 border-t-2 border-t-emerald-500 rounded-lg overflow-hidden shadow-xs',
        header: 'bg-emerald-50/65 border-b border-emerald-100',
        marker: 'bg-emerald-500',
        title: 'text-emerald-950',
        summary: 'text-emerald-800/80',
        tag: 'text-emerald-800 bg-emerald-100/80',
    },
    mission: {
        card: 'bg-white border border-teal-200/90 border-t-2 border-t-teal-500 rounded-lg overflow-hidden shadow-xs',
        header: 'bg-teal-50/65 border-b border-teal-100',
        marker: 'bg-teal-500',
        title: 'text-teal-950',
        summary: 'text-teal-800/80',
        tag: 'text-teal-800 bg-teal-100/80',
    },
    combat: {
        card: 'bg-white border border-rose-200/90 border-t-2 border-t-rose-500 rounded-lg overflow-hidden shadow-xs',
        header: 'bg-rose-50/65 border-b border-rose-100',
        marker: 'bg-rose-500',
        title: 'text-rose-950',
        summary: 'text-rose-800/80',
        tag: 'text-rose-800 bg-rose-100/80',
    },
};

export interface SectionCardProps {
    id?: string;
    tone: SectionTone;
    title: string;
    subtitle?: string;
    /** 折叠或标题右侧展示的紧凑摘要文字 */
    summary?: string;
    /** 语义标签名，如「基础」「条件」「文本」 */
    badge?: string;
    collapsible?: boolean;
    defaultOpen?: boolean;
    open?: boolean;
    onToggle?: (nextOpen: boolean) => void;
    actions?: React.ReactNode;
    bodyClassName?: string;
    children: React.ReactNode;
}

export const SectionCard: React.FC<SectionCardProps> = ({
    id,
    tone,
    title,
    subtitle,
    summary,
    badge,
    collapsible = false,
    defaultOpen = true,
    open: controlledOpen,
    onToggle,
    actions,
    bodyClassName = 'p-4 space-y-3',
    children,
}) => {
    const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
    const isOpen = controlledOpen !== undefined ? controlledOpen : uncontrolledOpen;
    const style = TONE_STYLES[tone];

    const toggle = () => {
        if (!collapsible) return;
        const next = !isOpen;
        if (controlledOpen === undefined) setUncontrolledOpen(next);
        onToggle?.(next);
    };

    return (
        <section id={id} className={style.card}>
            <div className={`px-4 py-2.5 flex items-center justify-between gap-3 ${style.header} ${!isOpen ? 'border-b-0' : ''}`}>
                {collapsible ? (
                    <button
                        type="button"
                        onClick={toggle}
                        aria-expanded={isOpen}
                        className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer group"
                    >
                        <span className={`w-2 h-2 rounded-xs shrink-0 ${style.marker}`} aria-hidden="true" />
                        <span className={`text-xs font-bold tracking-wide shrink-0 ${style.title}`}>
                            {title}
                        </span>
                        {badge && (
                            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0 ${style.tag}`}>
                                {badge}
                            </span>
                        )}
                        {summary && (
                            <span className={`text-[11px] truncate ${style.summary}`}>
                                {summary}
                            </span>
                        )}
                        <span className="text-[11px] text-slate-500 group-hover:text-slate-800 ml-1 shrink-0">
                            {isOpen ? '▲ 收起' : '▼ 展开'}
                        </span>
                    </button>
                ) : (
                    <div className="flex-1 min-w-0 flex items-center gap-2 flex-wrap">
                        <span className={`w-2 h-2 rounded-xs shrink-0 ${style.marker}`} aria-hidden="true" />
                        <span className={`text-xs font-bold tracking-wide ${style.title}`}>
                            {title}
                        </span>
                        {badge && (
                            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0 ${style.tag}`}>
                                {badge}
                            </span>
                        )}
                        {subtitle && (
                            <span className="text-[11px] text-slate-500 truncate">
                                {subtitle}
                            </span>
                        )}
                    </div>
                )}

                {actions && (
                    <div className="flex items-center gap-1.5 shrink-0">
                        {actions}
                    </div>
                )}
            </div>

            {isOpen && (
                <div className={bodyClassName}>
                    {children}
                </div>
            )}
        </section>
    );
};
