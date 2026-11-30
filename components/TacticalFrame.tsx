import React from 'react';

interface TacticalCornersProps {
  tone?: 'sky' | 'emerald' | 'amber' | 'violet' | 'rose';
  size?: 'sm' | 'md';
}

const CORNER_TONES: Record<NonNullable<TacticalCornersProps['tone']>, string> = {
  sky: 'border-sky-400/55',
  emerald: 'border-emerald-400/55',
  amber: 'border-amber-400/55',
  violet: 'border-violet-400/55',
  rose: 'border-rose-400/55',
};

/** 战术面板四角微光 L 型定位角标（纯装饰，不阻挡交互） */
export const TacticalCorners: React.FC<TacticalCornersProps> = ({ tone = 'sky', size = 'md' }) => {
  const color = CORNER_TONES[tone];
  const dim = size === 'sm' ? 'w-2 h-2' : 'w-2.5 h-2.5';

  return (
    <>
      <span aria-hidden="true" className={`pointer-events-none absolute top-0 left-0 ${dim} border-t-2 border-l-2 ${color} rounded-tl-md z-20`} />
      <span aria-hidden="true" className={`pointer-events-none absolute top-0 right-0 ${dim} border-t-2 border-r-2 ${color} rounded-tr-md z-20`} />
      <span aria-hidden="true" className={`pointer-events-none absolute bottom-0 left-0 ${dim} border-b-2 border-l-2 ${color} rounded-bl-md z-20`} />
      <span aria-hidden="true" className={`pointer-events-none absolute bottom-0 right-0 ${dim} border-b-2 border-r-2 ${color} rounded-br-md z-20`} />
    </>
  );
};

interface TacticalSectionDividerProps {
  label: string;
  tone?: 'sky' | 'emerald' | 'amber' | 'violet';
  rightSlot?: React.ReactNode;
}

const DIAMOND_TONES: Record<NonNullable<TacticalSectionDividerProps['tone']>, string> = {
  sky: 'bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.75)]',
  emerald: 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]',
  amber: 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.75)]',
  violet: 'bg-violet-400 shadow-[0_0_6px_rgba(167,139,250,0.75)]',
};

/** 带菱形微光节点与渐隐延伸线的分区标题 */
export const TacticalSectionDivider: React.FC<TacticalSectionDividerProps> = ({
  label,
  tone = 'sky',
  rightSlot,
}) => (
  <div className="flex items-center gap-2">
    <span aria-hidden="true" className={`w-1.5 h-1.5 rotate-45 shrink-0 ${DIAMOND_TONES[tone]}`} />
    <span className="text-xs font-semibold tracking-wider text-[#cbd5e1] shrink-0">{label}</span>
    <span aria-hidden="true" className="h-px flex-1 bg-gradient-to-r from-[#3a5482] via-[#324a73]/50 to-transparent" />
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
