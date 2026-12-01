
import React, { useEffect, useRef } from 'react';
import { LogEntry } from '../types';
import { useTheme } from '../contexts/ThemeContext';
import { RichText } from './RichText';
import { stripRichText } from '../engine/richText';
import { isCleanUiTheme } from '../engine/uiTheme';

interface GameLogProps {
  logs: LogEntry[];
}

// Zone styles need to adapt slightly or be kept as "accent pops"
const ZONE_STYLES: Record<string, { bg: string; text: string; border: string; dot: string }> = {
    'WHITE_CORE':  { bg: 'bg-cyan-50', text: 'text-cyan-700', border: 'border-cyan-200', dot: 'bg-cyan-400' },
    'WARM_HEARTH': { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-400' },
    'IRON_CAGE':   { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200', dot: 'bg-red-500' },
    'GRAY_ZONE':   { bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300', dot: 'bg-slate-500' },
    'DEFAULT':     { bg: 'bg-slate-50', text: 'text-slate-600', border: 'border-slate-200', dot: 'bg-slate-300' }
};

export const GameLog: React.FC<GameLogProps> = ({ logs }) => {
  const bottomRef = useRef<HTMLDivElement>(null);
  const { currentTheme } = useTheme();
  const isRetro = currentTheme.id === 'RETRO_TERMINAL';
  const isCleanUi = isCleanUiTheme(currentTheme.id);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  if (isCleanUi) {
    return (
      <div className="bg-transparent text-[#F1F5F9] flex flex-col h-full min-h-0 overflow-hidden font-sans">
        <div className="relative px-5 h-11 border-b border-[#334155] bg-[#0f172a] flex justify-between items-center shrink-0">
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[1px] bg-gradient-to-r from-[#F59E0B]/70 via-[#22d3ee]/25 to-transparent" />
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className="w-1.5 h-4 bg-[#F59E0B] skew-x-[-15deg]" />
            <h2 className="text-sm font-bold text-[#F8FAFC] tracking-wide">剧情日志</h2>
          </div>
          <span className="px-2 py-0.5 rounded-none bg-[#1e293b] border border-[#475569] text-xs font-mono tabular-nums text-[#F59E0B]">
            共 {logs.length} 条记录
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-5 scroll-smooth custom-scrollbar">
          {logs.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-[#94A3B8] text-sm gap-3">
              <div className="w-8 h-8 rounded-none bg-[#0f172a] border border-[#F59E0B]/60 flex items-center justify-center">
                <span aria-hidden="true" className="w-2.5 h-2.5 rotate-45 bg-[#F59E0B]" />
              </div>
              <span>暂无剧情记录，点击右侧地点或行动开始探索。</span>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-3 pb-4">
              {logs.map((log, index) => {
                const plainText = stripRichText(log.text);
                const isNew = index === logs.length - 1;
                const animClass = isNew ? 'animate-in fade-in duration-300' : '';

                if (log.type === 'system') {
                  const isWarning =
                    plainText.includes('警报') ||
                    plainText.includes('失败') ||
                    plainText.includes('危险') ||
                    plainText.includes('撤离') ||
                    plainText.includes('侵蚀');
                  const isSuccess =
                    plainText.includes('获得') ||
                    plainText.includes('成功') ||
                    plainText.includes('提升') ||
                    plainText.includes('恢复') ||
                    plainText.includes('确认');

                  const toneClass = isWarning
                    ? 'border-rose-500/60 border-l-rose-500 bg-[#1a090c] text-rose-100'
                    : isSuccess
                      ? 'border-[#22d3ee]/50 border-l-[#22d3ee] bg-[#0b1922] text-cyan-50'
                      : 'border-[#475569] border-l-[#F59E0B] bg-[#0f172a] text-[#F1F5F9]';
                  const tagLabel = isWarning ? '系统警报' : isSuccess ? '执行确认' : '系统提示';
                  const tagColor = isWarning
                    ? 'text-rose-400'
                    : isSuccess
                      ? 'text-[#22d3ee]'
                      : 'text-[#F59E0B]';
                  const dotColor = isWarning
                    ? 'bg-rose-500'
                    : isSuccess
                      ? 'bg-[#22d3ee]'
                      : 'bg-[#F59E0B]';

                  return (
                    <div key={log.id} className={`relative overflow-hidden rounded-none border border-l-[3px] px-4 py-3 ${toneClass} ${animClass}`}>
                      {isWarning && (
                        <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-5 h-5 bg-rose-500/25" style={{ clipPath: 'polygon(100% 0, 0 0, 100% 100%)' }} />
                      )}
                      {!isWarning && (
                        <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-2.5 h-2.5 border-t border-r border-current opacity-40" />
                      )}
                      <div className="flex items-baseline justify-between gap-3 mb-1">
                        <span className={`text-xs font-bold flex items-center gap-1.5 ${tagColor}`}>
                          <span aria-hidden="true" className={`w-1.5 h-1.5 rotate-45 ${dotColor}`} />
                          {tagLabel}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-[#64748B] shrink-0">
                          第{log.day}天 {log.timeStr}
                        </span>
                      </div>
                      <div className="text-sm leading-6 pl-3">
                        <RichText text={log.text} inline />
                      </div>
                    </div>
                  );
                }

                if (log.type === 'action') {
                  return (
                    <div
                      key={log.id}
                      className={`relative flex items-baseline justify-between gap-4 rounded-none border border-[#334155] border-l-[3px] border-l-[#34d399] bg-[#0f172a] px-3.5 py-2.5 ${animClass}`}
                    >
                      <div className="flex items-baseline gap-2.5 min-w-0">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#34d399] shrink-0">
                          <span aria-hidden="true" className="w-1.5 h-1.5 rotate-45 bg-[#34d399]" />
                          行动
                        </span>
                        <span className="text-sm text-[#F8FAFC] break-words">
                          <RichText text={log.text} inline />
                        </span>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[#64748B] shrink-0">
                        {log.timeStr}
                      </span>
                    </div>
                  );
                }

                const isDialogue = plainText.includes('“') || plainText.includes('”');
                return (
                  <div
                    key={log.id}
                    className={`relative flex items-baseline gap-3.5 ${
                      isDialogue
                        ? 'rounded-none bg-[#243244] border border-[#475569] border-l-[3px] border-l-[#F59E0B] px-3.5 py-2.5'
                        : 'py-1.5 pl-1'
                    } ${animClass}`}
                  >
                    {isDialogue && (
                      <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-2.5 h-2.5 border-t border-r border-[#F59E0B]/55" />
                    )}
                    <div className="w-14 shrink-0 flex items-center justify-end gap-2">
                      <span className="text-xs font-mono tabular-nums text-[#64748B]">
                        {log.timeStr}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`w-1.5 h-1.5 rotate-45 shrink-0 ${
                          isDialogue
                            ? 'bg-[#F59E0B]'
                            : 'bg-[#475569]'
                        }`}
                      />
                    </div>
                    <div
                      className={`flex-1 min-w-0 text-[15px] leading-7 font-serif pl-3 border-l border-dashed border-[#334155] ${
                        isDialogue ? 'text-[#F8FAFC]' : 'text-[#CBD5E1]'
                      }`}
                    >
                      <RichText text={log.text} inline={false} paragraphClassName="mb-1.5 last:mb-0" />
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} className="h-2" />
            </div>
          )}
        </div>
      </div>
    );
  }

  const getLogConfig = (log: LogEntry) => {
    const plainText = stripRichText(log.text);
    // === RETRO THEME LOGIC (HEAVY INDUSTRY / MILITARY SCI-FI) ===
    if (isRetro) {
        // 1. CRITICAL / ALERT - [Black/Red Hazard Block]
        if (log.type === 'system' && (plainText.includes('警报') || plainText.includes('失败') || plainText.includes('危险') || plainText.includes('Warning') || plainText.includes('撤离') || plainText.includes('污染'))) {
            return {
                timeline: { dot: null, line: 'hidden' },
                content: (
                    <div className="relative mb-4 mt-2 w-full font-mono pl-2">
                        {/* Hazard Strip Line */}
                        <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-[repeating-linear-gradient(45deg,#EF4444,#EF4444_5px,transparent_5px,transparent_10px)]"></div>
                        
                        <div className="bg-[#1a0505] border border-[#EF4444]/50 p-3 relative overflow-hidden" style={{ clipPath: 'polygon(0 0, 100% 0, 100% 85%, 95% 100%, 0 100%)' }}>
                             {/* Decorative Triangles */}
                             <div className="absolute top-0 right-0 w-6 h-6 bg-[#EF4444] opacity-30" style={{ clipPath: 'polygon(100% 0, 0 0, 100% 100%)' }}></div>

                            <div className="relative z-10 flex flex-col gap-1.5">
                                <div className="flex justify-between items-center border-b border-[#EF4444]/30 pb-1.5 mb-1">
                                    <span className="text-[#EF4444] font-bold tracking-[0.2em] uppercase text-xs flex items-center gap-2">
                                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" /></svg>
                                        CRITICAL_ERR
                                    </span>
                                    <span className="text-[#EF4444]/60 text-xs font-mono">{log.timeStr}</span>
                                </div>
                                <div className="text-[#fca5a5] font-bold leading-relaxed tracking-wide text-sm">
                                    <RichText text={log.text} inline />
                                </div>
                            </div>
                        </div>
                    </div>
                )
            };
        } 
        
        // 2. SUCCESS / DATA ACQUISITION - [Cyan/Deep Blue Tech Box]
        if (log.type === 'system' && (plainText.includes('获得') || plainText.includes('成功') || plainText.includes('提升') || plainText.includes('恢复') || plainText.includes('已确认'))) {
            return {
                timeline: { dot: null, line: 'hidden' },
                content: (
                    <div className="relative mb-3 w-full font-mono pl-1">
                        <div className="bg-[#0c1218] border border-[#22d3ee]/40 p-3 relative shadow-[0_0_10px_rgba(34,211,238,0.05)]"
                             style={{ clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)' }}>
                            
                            <div className="flex items-center gap-2 mb-1.5">
                                 <span className="text-[#0c1218] font-bold text-[10px] bg-[#22d3ee] px-1.5 py-0.5" style={{ clipPath: 'polygon(10% 0, 100% 0, 90% 100%, 0% 100%)' }}>DATA_GET</span>
                                 <span className="text-[#22d3ee]/40 text-[10px] font-mono tracking-widest">SEQ_{Math.floor(Math.random()*999)}</span>
                                 <span className="ml-auto text-[#22d3ee]/40 text-xs">{log.timeStr}</span>
                            </div>
                            <div className="text-[#a5f3fc] leading-snug tracking-wide text-sm pl-2 border-l-2 border-[#22d3ee]">
                                 <RichText text={log.text} inline />
                            </div>
                        </div>
                    </div>
                )
            };
        }

        // 3. STANDARD SYSTEM - [Amber Indicator]
        if (log.type === 'system') {
            return {
                timeline: { dot: null, line: 'hidden' },
                content: (
                    <div className="flex flex-col gap-1 mb-3 font-mono pl-3 border-l-[3px] border-[#F59E0B] bg-[#111827]/60 py-2 pr-2"
                         style={{ clipPath: 'polygon(0 0, 100% 0, 98% 100%, 0 100%)' }}>
                        <div className="flex items-center gap-2 opacity-80">
                             <span className="text-[9px] text-[#0f172a] bg-[#F59E0B] px-1.5 font-bold tracking-wider">SYS</span>
                             <span className="text-[10px] text-[#9CA3AF]">T-{log.timeStr}</span>
                        </div>
                        <div className="text-gray-300 text-sm">
                            <RichText text={log.text} inline />
                        </div>
                    </div>
                )
            };
        }

        // 4. ACTION - [Command Line Look]
        if (log.type === 'action') {
            return {
                timeline: { dot: null, line: 'hidden' },
                content: (
                    <div className="mb-2 font-mono bg-transparent border-b border-[#374151]/50 pb-2 pt-1 flex flex-col gap-1 relative">
                        <div className="flex items-start gap-3">
                             <span className="text-[#34d399] font-bold mt-0.5 select-none text-sm">{'>'}</span>
                             <div className="text-[#E5E7EB] font-medium tracking-wide text-sm">
                                <RichText text={log.text} inline />
                             </div>
                        </div>
                        <div className="text-[9px] text-[#6B7280] ml-5 font-mono select-none flex justify-between mt-0.5">
                            <span>EXEC_CMD_SUCCESS</span>
                            <span className="opacity-50">HASH: {log.id.slice(-4).toUpperCase()}</span>
                        </div>
                    </div>
                )
            };
        }

        // 5. NARRATIVE / DEFAULT - [Transmission Log]
        return {
            timeline: { dot: null, line: 'hidden' },
            content: (
                <div className="relative mb-5 font-mono pl-5 border-l border-dashed border-[#4B5563]/40 py-1">
                    <div className="absolute left-[-2.5px] top-0 w-1 h-1 bg-[#4B5563]"></div>
                    <div className="text-[10px] text-[#6B7280] mb-2 select-none flex items-center gap-2">
                        <span>INCOMING_TRANSMISSION</span>
                        <div className="flex gap-0.5">
                            <div className="w-1 h-1 bg-[#6B7280] animate-pulse"></div>
                            <div className="w-1 h-1 bg-[#6B7280] animate-pulse delay-75"></div>
                            <div className="w-1 h-1 bg-[#6B7280] animate-pulse delay-150"></div>
                        </div>
                    </div>
                    <div className="text-[#9CA3AF] leading-7 text-sm text-justify tracking-wide">
                        <RichText text={log.text} inline={false} paragraphClassName="mb-1.5 last:mb-0" />
                    </div>
                </div>
            )
        };
    }

    // === STANDARD THEME LOGIC ===
    
    // 1. SYSTEM LOGS - "Light Tech" Style
    if (log.type === 'system') {
        const isWarning = plainText.includes('警报') || plainText.includes('危险') || plainText.includes('失败');
        const isSuccess = plainText.includes('获得') || plainText.includes('成功') || plainText.includes('恢复');
        
        // Base theme colors
        let theme = {
            border: currentTheme.colors.borderMain,
            bar: currentTheme.colors.bgPanelDim.replace('bg-', 'bg-'), // kinda hacky, rely on simpler logic
            text: currentTheme.colors.textMuted,
            bg: currentTheme.colors.bgPanelDim,
            header: '系统通告',
            headerColor: currentTheme.colors.textMuted
        };
        
        // Overrides based on status (keep these colorful regardless of theme for utility)
        if (isWarning) {
            theme = {
                border: 'border-red-200',
                bar: 'bg-red-500',
                text: 'text-red-600',
                bg: currentTheme.mode === 'dark' ? 'bg-red-900/10' : 'bg-red-50/30',
                header: '系统警报',
                headerColor: 'text-red-500'
            };
        } else if (isSuccess) {
            theme = {
                border: 'border-emerald-200',
                bar: 'bg-emerald-500',
                text: 'text-emerald-600',
                bg: currentTheme.mode === 'dark' ? 'bg-emerald-900/10' : 'bg-emerald-50/30',
                header: '执行确认',
                headerColor: 'text-emerald-500'
            };
        } else {
            // Default Info - Uses Theme Accent
            theme = {
                border: currentTheme.colors.accentBorder,
                bar: currentTheme.colors.accentBg.replace('bg-', 'bg-'), // Just using a color
                text: currentTheme.colors.accentColor,
                bg: currentTheme.mode === 'dark' ? 'bg-white/5' : 'bg-cyan-50/20',
                header: '系统信息',
                headerColor: currentTheme.colors.accentColor
            };
        }

        return {
            timeline: {
                // Diamond shape for tech feel
                dot: <div className={`w-2 h-2 rotate-45 border ${currentTheme.colors.borderMain} shadow-sm ${theme.bar}`} />,
                line: currentTheme.mode === 'dark' ? 'bg-slate-700' : 'bg-slate-200'
            },
            content: (
                <div className={`relative font-mono text-xs p-3 rounded-sm border ${theme.border} ${theme.bg} shadow-[0_1px_2px_rgba(0,0,0,0.05)] overflow-hidden group`}>
                    {/* Decorative Tech Bar on Left */}
                    <div className={`absolute top-0 bottom-0 left-0 w-[3px] ${theme.bar}`} />
                    
                    {/* Background Pattern (Micro-grid) */}
                    <div className="absolute inset-0 opacity-[0.03] pointer-events-none" 
                         style={{ backgroundImage: 'linear-gradient(#000 1px, transparent 1px), linear-gradient(90deg, #000 1px, transparent 1px)', backgroundSize: '8px 8px' }}>
                    </div>

                    <div className={`flex justify-between items-baseline mb-1.5 pl-2 border-b ${currentTheme.colors.borderMain} pb-1`}>
                        <span className={`text-[10px] tracking-[0.1em] font-bold ${theme.headerColor}`}>
                            //{theme.header}
                        </span>
                        <span className={`text-[9px] ${currentTheme.colors.textMuted} font-sans tracking-tight opacity-0 group-hover:opacity-100 transition-opacity`}>
                            指令ID_{Math.floor(Math.random()*1000)}
                        </span>
                    </div>
                    
                    <div className={`pl-2 leading-relaxed text-sm ${theme.text} relative z-10`}>
                        <span className="opacity-50 mr-1 select-none">{'>'}</span>
                        <RichText text={log.text} inline />
                    </div>
                </div>
            )
        };
    }
    
    // 2. ACTION LOGS - "Light Data Strip" Style
    if (log.type === 'action') {
        const zoneKey = log.zone || 'DEFAULT';
        const styles = ZONE_STYLES[zoneKey] || ZONE_STYLES['DEFAULT'];

        return {
            timeline: {
                // Simple hollow dot
                dot: <div className={`w-1.5 h-1.5 rounded-full border ${styles.border.replace('border-', 'border-')} ${currentTheme.colors.bgPanel}`} />,
                line: currentTheme.mode === 'dark' ? 'bg-slate-700' : 'bg-slate-200'
            },
            content: (
                <div className={`
                    relative flex items-center gap-3 py-2 px-3 rounded-md
                    border border-transparent transition-all duration-300
                `}>
                    {/* Background Tint - Very subtle color based on zone */}
                    <div className={`absolute inset-0 ${styles.bg} opacity-40 rounded-md pointer-events-none mix-blend-multiply ${currentTheme.mode === 'dark' ? 'invert opacity-10' : ''}`} />

                    {/* Left Accent Bar */}
                    <div className={`w-0.5 h-4 ${styles.dot} rounded-full opacity-70`} />

                    {/* Meta Info */}
                    <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-mono font-bold uppercase tracking-widest ${currentTheme.colors.textMuted} opacity-70`}>
                            [执行]
                        </span>
                        <span className={`text-[9px] ${currentTheme.colors.textMuted}`}>|</span>
                    </div>

                    {/* Main Content */}
                    <span className={`text-sm ${currentTheme.colors.textMain} font-medium tracking-wide z-10`}>
                        <RichText text={log.text} inline />
                    </span>
                </div>
            )
        };
    }

    // 3. NARRATIVE LOGS - Clean Book Style
    const isDialogue = plainText.includes('“') || plainText.includes('”');
    
    return {
        timeline: {
            dot: <div className={`w-2 h-2 rounded-full border-2 ${currentTheme.colors.bgPanel} ${isDialogue ? 'border-violet-400' : currentTheme.colors.borderMain}`} />,
            line: currentTheme.mode === 'dark' ? 'bg-slate-700' : 'bg-slate-200'
        },
        content: (
            <div className={`
                relative pl-4 py-1 group transition-all duration-300
                ${isDialogue ? 'border-l-2 border-violet-500/30 pl-5' : ''}
            `}>
                 <div className={`
                    text-sm leading-7 font-serif text-justify relative z-10
                    ${isDialogue ? currentTheme.colors.textHighlight : currentTheme.colors.textMuted}
                 `}>
                     <RichText text={log.text} inline={false} paragraphClassName="mb-1.5" />
                 </div>
            </div>
        )
    };
  };

  // Dynamic grid color based on theme mode
  const gridColor = currentTheme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : 'rgba(203, 213, 225, 0.4)';

  return (
    <div className={`${currentTheme.colors.bgPanel} flex flex-col h-full min-h-0 overflow-hidden relative font-sans transition-colors duration-500`}>
      
      {/* Background Texture - Grid */}
      <div className={`absolute inset-0 pointer-events-none ${currentTheme.colors.gridOpacity}`} 
           style={{ backgroundImage: `linear-gradient(${gridColor} 1px, transparent 1px), linear-gradient(90deg, ${gridColor} 1px, transparent 1px)`, backgroundSize: '30px 30px' }}>
      </div>

      {/* Header - Compact Tech Style */}
      <div className={`px-4 py-2 border-b ${currentTheme.colors.borderMain} ${currentTheme.colors.bgPanelDim} flex justify-between items-center shrink-0 z-20 backdrop-blur-md h-9 shadow-sm`}>
        <div className="flex items-center gap-2">
            <div className={`w-1.5 h-1.5 ${isRetro ? 'bg-[#F59E0B] rounded-none rotate-45' : 'bg-cyan-500 rounded-full'} animate-pulse`}></div>
            <span className={`${currentTheme.colors.textMuted} font-bold text-[10px] tracking-[0.1em] uppercase font-mono`}>
                数据流 // DATA_STREAM
            </span>
        </div>
        <div className="flex items-center gap-1 opacity-30">
             <div className={`w-1 h-1 ${isRetro ? 'bg-gray-500 rounded-none' : 'bg-slate-400 rounded-full'}`}></div>
             <div className={`w-1 h-1 ${isRetro ? 'bg-gray-500 rounded-none' : 'bg-slate-400 rounded-full'}`}></div>
             <div className={`w-1 h-1 ${isRetro ? 'bg-gray-500 rounded-none' : 'bg-slate-400 rounded-full'}`}></div>
        </div>
      </div>

      {/* Log Content */}
      <div className="flex-1 overflow-y-auto px-4 py-4 scroll-smooth custom-scrollbar relative z-10">
        
        {logs.length === 0 && (
            <div className={`h-full flex flex-col items-center justify-center ${currentTheme.colors.textMuted} gap-2 opacity-60`}>
                 <div className="animate-spin duration-[3000ms]">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                 </div>
                 <p className="text-xs font-mono tracking-widest">系统初始化中...</p>
            </div>
        )}
        
        <div className="relative z-10 pb-4">
            {logs.map((log, index) => {
                const config = getLogConfig(log);
                const isNew = index === logs.length - 1;
                
                return (
                  <div 
                    key={log.id} 
                    className={`flex gap-3 mb-2 group ${isNew ? 'animate-in slide-in-from-bottom-2 fade-in duration-500' : ''} ${isRetro ? 'items-start' : ''}`}
                  >
                    {/* Column 1: Time (Hidden for Retro since it's integrated or redundant) */}
                    {!isRetro && (
                        <div className="w-[48px] shrink-0 pt-2 text-right">
                            <span className={`text-xs font-mono ${currentTheme.colors.textMuted} leading-none block opacity-70 group-hover:opacity-100 transition-opacity`}>
                                {log.timeStr}
                            </span>
                        </div>
                    )}

                    {/* Column 2: Timeline (Hidden for Retro) */}
                    <div className={`w-4 relative shrink-0 flex flex-col items-center ${config.timeline.line === 'hidden' ? 'hidden' : ''}`}>
                         {/* Line connecting to next */}
                         {config.timeline.dot && (
                             <>
                                <div className={`absolute top-3 bottom-[-20px] w-[1px] group-last:hidden transition-colors ${config.timeline.line}`}></div>
                                {/* Dot */}
                                <div className="relative z-10 mt-2.5 transition-transform duration-300 group-hover:scale-110">
                                    {config.timeline.dot}
                                </div>
                             </>
                         )}
                    </div>

                    {/* Column 3: Content */}
                    <div className="flex-1 min-w-0 pb-1">
                        {config.content}
                    </div>
                  </div>
                );
            })}
        </div>
        <div ref={bottomRef} className="h-2" />
      </div>
    </div>
  );
};
