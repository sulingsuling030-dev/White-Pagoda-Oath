// ============================================================
// editor/FlagInput.tsx — 带已有标记联想的 Flag 输入框
//
// 保留自由输入（方便随时起新 flag），同时提供原生 datalist + 快速选单，
// 防止因拼写大小写/下划线差一个字符导致条件静默失效。
// ============================================================

import React, { useId } from 'react';

interface Props {
    value: string;
    onChange: (next: string) => void;
    knownFlags?: readonly string[];
    placeholder?: string;
    className?: string;
}

export const FlagInput: React.FC<Props> = ({
    value,
    onChange,
    knownFlags = [],
    placeholder = 'flag 名称，如 dark_net_invited',
    className = 'px-2 py-1.5 border border-slate-300 rounded bg-white text-sm font-mono flex-1 min-w-[160px] focus:outline-none focus:ring-2 focus:ring-indigo-300',
}) => {
    const listId = useId();
    const hasChoices = knownFlags.length > 0;

    return (
        <div className="flex items-center gap-1.5 flex-1 min-w-[190px]">
            <input
                list={hasChoices ? listId : undefined}
                className={className}
                value={value}
                placeholder={placeholder}
                onChange={e => onChange(e.target.value)}
            />
            {hasChoices && (
                <>
                    <datalist id={listId}>
                        {knownFlags.map(f => (
                            <option key={f} value={f} />
                        ))}
                    </datalist>
                    <select
                        aria-label="从已有剧情标记中快速选用"
                        title="从项目里已用过的剧情标记中直接选用"
                        className="px-1.5 py-1.5 border border-slate-200 rounded bg-slate-50 text-xs text-slate-600 max-w-[110px] hover:border-indigo-300 cursor-pointer"
                        value=""
                        onChange={e => {
                            if (e.target.value) onChange(e.target.value);
                        }}
                    >
                        <option value="">已有标记…</option>
                        {knownFlags.map(f => (
                            <option key={f} value={f}>{f}</option>
                        ))}
                    </select>
                </>
            )}
        </div>
    );
};
