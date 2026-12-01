import React from 'react';

interface TacticalCornersProps {
  tone?: 'sky' | 'emerald' | 'amber' | 'violet' | 'rose';
  size?: 'sm' | 'md';
}

const CORNER_TONES: Record<NonNullable<TacticalCornersProps['tone']>, string> = {
  sky: 'border-[#22d3ee]/80',
  emerald: 'border-emerald-400/80',
  amber: 'border-[#F59E0B]/85',
  violet: 'border-violet-400/80',
  rose: 'border-rose-400/80',
};

/** 重工协议四角定位角标（纯装饰，不阻挡交互） */
export const TacticalCorners: React.FC<TacticalCornersProps> = ({ tone = 'amber', size = 'md' }) => {
  const color = CORNER_TONES[tone];
  const dim = size === 'sm' ? 'w-2 h-2' : 'w-2.5 h-2.5';

  return (
    <>
      <span aria-hidden="true" className={`pointer-events-none absolute top-0 left-0 ${dim} border-t-2 border-l-2 ${color} z-20`} />
      <span aria-hidden="true" className={`pointer-events-none absolute top-0 right-0 ${dim} border-t-2 border-r-2 ${color} z-20`} />
      <span aria-hidden="true" className={`pointer-events-none absolute bottom-0 left-0 ${dim} border-b-2 border-l-2 ${color} z-20`} />
      <span aria-hidden="true" className={`pointer-events-none absolute bottom-0 right-0 ${dim} border-b-2 border-r-2 ${color} z-20`} />
    </>
  );
};

interface TacticalSectionDividerProps {
  label: string;
  tone?: 'sky' | 'emerald' | 'amber' | 'violet';
  rightSlot?: React.ReactNode;
}

const DIAMOND_TONES: Record<NonNullable<TacticalSectionDividerProps['tone']>, string> = {
  sky: 'bg-[#22d3ee] shadow-[0_0_6px_rgba(34,211,238,0.7)]',
  emerald: 'bg-[#34d399] shadow-[0_0_6px_rgba(52,211,153,0.7)]',
  amber: 'bg-[#F59E0B] shadow-[0_0_6px_rgba(245,158,11,0.7)]',
  violet: 'bg-violet-400 shadow-[0_0_6px_rgba(167,139,250,0.7)]',
};

const LABEL_TONES: Record<NonNullable<TacticalSectionDividerProps['tone']>, string> = {
  sky: 'text-[#22d3ee]',
  emerald: 'text-[#34d399]',
  amber: 'text-[#F59E0B]',
  violet: 'text-violet-300',
};

/** 重工协议风格分区标题：菱形信标 + 硬朗分割线 */
export const TacticalSectionDivider: React.FC<TacticalSectionDividerProps> = ({
  label,
  tone = 'amber',
  rightSlot,
}) => (
  <div className="flex items-center gap-2">
    <span aria-hidden="true" className={`w-2 h-2 rotate-45 shrink-0 ${DIAMOND_TONES[tone]}`} />
    <span className={`text-xs font-bold tracking-wider shrink-0 ${LABEL_TONES[tone]}`}>{label}</span>
    <span aria-hidden="true" className="h-px flex-1 bg-gradient-to-r from-[#475569] via-[#334155] to-transparent" />
    {rightSlot}
  </div>
);

/** 白塔几何徽章（用于顶栏与终端标题） */
export const TowerCrestIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M12 2L17 8.5L14.5 21H9.5L7 8.5L12 2Z"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <path d="M12 6.5V16" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    <path d="M9.5 11.5L12 9.5L14.5 11.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
