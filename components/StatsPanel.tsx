
import React from 'react';
import { PlayerStats, WeatherType } from '../types';
import { useTheme } from '../contexts/ThemeContext';
import { formatTimeStr as formatTime } from '../engine/time';
import type { UpcomingEvaluation } from '../engine/evaluations';
import {
  isCleanUiTheme,
  getPlayerVitalSpecs,
  getPlayerSocialSpecs,
  WEATHER_LABELS,
  clampMeterPercent,
  StatDisplayItem,
} from '../engine/uiTheme';
import { TacticalSectionDivider } from './TacticalFrame';

interface StatsPanelProps {
  player: PlayerStats;
  currentHour: number;
  weather: WeatherType;
  onLogout?: () => void;
  upcomingEvaluation?: UpcomingEvaluation | null;
}

const CLEAN_BAR_COLORS: Record<StatDisplayItem['tone'], string> = {
  ROSE: 'bg-[#fb7185] shadow-[0_0_8px_rgba(251,113,133,0.4)]',
  EMERALD: 'bg-[#34d399] shadow-[0_0_8px_rgba(52,211,153,0.4)]',
  CYAN: 'bg-[#22d3ee] shadow-[0_0_8px_rgba(34,211,238,0.4)]',
  SKY: 'bg-[#22d3ee] shadow-[0_0_8px_rgba(34,211,238,0.4)]',
  INDIGO: 'bg-[#818cf8] shadow-[0_0_8px_rgba(129,140,248,0.4)]',
  AMBER: 'bg-[#F59E0B] shadow-[0_0_8px_rgba(245,158,11,0.4)]',
  VIOLET: 'bg-[#a78bfa] shadow-[0_0_8px_rgba(167,139,250,0.4)]',
};

const CLEAN_TEXT_COLORS: Record<StatDisplayItem['tone'], string> = {
  ROSE: 'text-[#fb7185]',
  EMERALD: 'text-[#34d399]',
  CYAN: 'text-[#22d3ee]',
  SKY: 'text-[#22d3ee]',
  INDIGO: 'text-[#818cf8]',
  AMBER: 'text-[#F59E0B]',
  VIOLET: 'text-[#a78bfa]',
};

const CLEAN_WEATHER_BADGE: Record<WeatherType, string> = {
  [WeatherType.SUNNY]: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/50',
  [WeatherType.RAINY]: 'bg-[#22d3ee]/15 text-[#22d3ee] border-[#22d3ee]/50',
  [WeatherType.FOGGY]: 'bg-[#94A3B8]/15 text-[#CBD5E1] border-[#64748B]/60',
  [WeatherType.STORM]: 'bg-rose-500/15 text-rose-300 border-rose-500/50',
};

const WeatherIcons: Record<WeatherType, { icon: React.ReactNode; label: string; color: string; bg: string; border: string }> = {
    [WeatherType.SUNNY]: { 
        label: '晴朗', 
        color: 'text-amber-500',
        bg: 'bg-amber-500/10',
        border: 'border-amber-500/30',
        icon: <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 2a1 1 0 011 1v1a1 1 0 11-2 0V3a1 1 0 011-1zm4 8a4 4 0 11-8 0 4 4 0 018 0zm-.464 4.95l.707.707a1 1 0 001.414-1.414l-.707-.707a1 1 0 00-1.414 1.414zm2.12-10.607a1 1 0 010 1.414l-.706.707a1 1 0 11-1.414-1.414l.707-.707a1 1 0 011.414 0zM17 11a1 1 0 100-2h-1a1 1 0 100 2h1zm-7 4a1 1 0 011 1v1a1 1 0 11-2 0v-1a1 1 0 011-1zM5.05 6.464A1 1 0 106.465 5.05l-.708-.707a1 1 0 00-1.414 1.414l.707.707zm1.414 8.486l-.707.707a1 1 0 01-1.414-1.414l.707-.707a1 1 0 011.414 1.414zM4 11a1 1 0 100-2H3a1 1 0 000 2h1z" clipRule="evenodd" /></svg>
    },
    [WeatherType.RAINY]: { 
        label: '阴雨', 
        color: 'text-cyan-400',
        bg: 'bg-cyan-400/10',
        border: 'border-cyan-400/30',
        icon: <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path d="M10 2a1 1 0 00-1 1v1a1 1 0 102 0V3a1 1 0 00-1-1zM4.293 4.293a1 1 0 011.414 0L7 5.586A1 1 0 115.586 7L4.293 5.707a1 1 0 010-1.414zM15.707 4.293a1 1 0 010 1.414L14.414 7a1 1 0 11-1.414-1.414l1.293-1.293a1 1 0 011.414 0zm-8.707 10a1 1 0 10-1.414 1.414l1.293 1.293a1 1 0 101.414-1.414l-1.293-1.293zm8.707 1.414a1 1 0 10-1.414-1.414l-1.293 1.293a1 1 0 101.414 1.414l1.293-1.293zM10 11a1 1 0 011 1v1a1 1 0 11-2 0v-1a1 1 0 011-1zM3 10a1 1 0 100 2h1a1 1 0 100-2h-1z" /></svg>
    },
    [WeatherType.FOGGY]: { 
        label: '浓雾', 
        color: 'text-slate-400',
        bg: 'bg-slate-400/10',
        border: 'border-slate-400/30',
        icon: <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clipRule="evenodd" /></svg>
    },
    [WeatherType.STORM]: { 
        label: '雷暴', 
        color: 'text-purple-400',
        bg: 'bg-purple-400/10',
        border: 'border-purple-400/30',
        icon: <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.38z" clipRule="evenodd" /></svg>
    }
};

export const StatsPanel: React.FC<StatsPanelProps> = ({ player, currentHour, weather, onLogout, upcomingEvaluation }) => {
  const { currentTheme } = useTheme();
  const isRetro = currentTheme.id === 'RETRO_TERMINAL';
  const isCleanUi = isCleanUiTheme(currentTheme.id);

  if (isCleanUi) {
    const vitals = getPlayerVitalSpecs(player);
    const socials = getPlayerSocialSpecs(player);
    const hexClip = { clipPath: 'polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)' };

    return (
      <div className="flex flex-col h-full bg-transparent text-[#F1F5F9] font-sans overflow-hidden">
        {/* 身份信息卡 */}
        <div className="p-4 border-b border-[#334155] bg-[#0f172a] hud-hatch shrink-0 relative overflow-hidden">
          <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-0 h-0 border-t-[14px] border-r-[14px] border-t-[#F59E0B] border-r-transparent opacity-85" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[1px] bg-gradient-to-r from-[#F59E0B]/70 via-[#22d3ee]/30 to-transparent" />
          <div className="flex items-center gap-3.5 relative z-10">
            <div className="relative shrink-0">
              <div
                className="w-12 h-12 bg-[#1e293b] border border-[#F59E0B]/70 flex items-center justify-center text-lg font-bold text-[#F59E0B] relative overflow-hidden"
                style={hexClip}
              >
                {player.name.charAt(0)}
                <div className="absolute inset-0 bg-[linear-gradient(45deg,transparent_40%,rgba(245,158,11,0.18)_50%,transparent_60%)] bg-[length:10px_10px]" />
              </div>
              <span
                className="absolute -bottom-1 -right-1 px-1.5 py-0.5 bg-[#F59E0B] text-[#0f172a] text-[10px] font-mono tabular-nums font-bold leading-none"
                style={{ clipPath: 'polygon(10% 0, 100% 0, 90% 100%, 0% 100%)' }}
              >
                {player.rank}级
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold tracking-wider text-[#F8FAFC] truncate">{player.name}</h2>
              <div className="text-xs text-[#94A3B8] mt-1 flex items-center gap-1.5 truncate">
                <span className="text-[#22d3ee] font-medium">{player.role}</span>
                <span aria-hidden="true" className="text-[#F59E0B]/70">/</span>
                <span className="font-mono tabular-nums text-[#E2E8F0]">第 {player.day} 天</span>
              </div>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-dashed border-[#334155] flex items-center justify-between text-xs relative z-10">
            <span className="font-mono tabular-nums font-semibold text-[#E2E8F0] bg-[#1e293b] border border-[#334155] px-2 py-0.5 flex items-center gap-1.5">
              <span aria-hidden="true" className="w-1.5 h-1.5 rotate-45 bg-[#F59E0B]" />
              {formatTime(currentHour)}
            </span>
            <span className={`px-2 py-0.5 rounded-none border font-medium flex items-center gap-1 ${CLEAN_WEATHER_BADGE[weather]}`}>
              {React.cloneElement(WeatherIcons[weather].icon as React.ReactElement<{ className?: string }>, { className: 'w-3.5 h-3.5' })}
              <span>{WEATHER_LABELS[weather]}</span>
            </span>
          </div>
        </div>

        {/* 核心属性与状态 */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
          <div>
            <div className="mb-3">
              <TacticalSectionDivider label="角色状态" tone="amber" />
            </div>
            <div className="space-y-3.5 bg-[#0f172a] border border-[#334155] border-l-[3px] border-l-[#F59E0B] p-3">
              {vitals.map(item => {
                const pct = clampMeterPercent(item.value, item.max);
                return (
                  <div key={item.key} className="group">
                    <div className="flex items-baseline justify-between text-xs mb-1.5">
                      <span className={`font-semibold flex items-center gap-1.5 ${CLEAN_TEXT_COLORS[item.tone]}`}>
                        <span aria-hidden="true" className="w-1.5 h-1.5 bg-current" />
                        {item.label}
                      </span>
                      <span className="font-mono tabular-nums text-[#F8FAFC] font-bold bg-[#1e293b] px-1.5 py-0.5 border border-[#334155]">
                        {item.value}
                        {item.isPercent && <span className="text-[#64748B] font-normal">/{item.max}</span>}
                      </span>
                    </div>
                    <div className="relative h-2.5 w-full rounded-none bg-[#161e2b] border border-[#334155] overflow-hidden p-[1px]">
                      <div
                        className={`h-full rounded-none transition-all duration-300 ${CLEAN_BAR_COLORS[item.tone]}`}
                        style={{ width: `${pct}%` }}
                      />
                      <span aria-hidden="true" className="pointer-events-none absolute inset-0 hud-bar-ticks" />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 社交与日常指标 */}
          <div className="space-y-2.5">
            <TacticalSectionDivider label="履历与协同" tone="amber" />
            <div className="grid grid-cols-2 gap-2.5">
              {socials.map(stat => {
                const isMerit = stat.key === 'merit';
                return (
                  <div
                    key={stat.key}
                    className={`relative overflow-hidden rounded-none bg-[#0f172a] border border-[#334155] border-l-2 px-3 py-2.5 flex items-baseline justify-between ${
                      isMerit ? 'border-l-[#F59E0B]' : 'border-l-[#22d3ee]'
                    }`}
                  >
                    <span className={`text-xs font-medium ${isMerit ? 'text-[#FDE68A]' : 'text-[#A5F3FC]'}`}>
                      {stat.label}
                    </span>
                    <span className={`text-base font-mono tabular-nums font-bold ${isMerit ? 'text-[#F59E0B]' : 'text-[#22d3ee]'}`}>
                      {stat.value}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 精神体 */}
          <div className="relative overflow-hidden rounded-none bg-[#0f172a] border border-[#334155] hover:border-[#F59E0B]/70 border-l-2 border-l-[#F59E0B] p-3 flex items-center gap-3 transition-colors">
            <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-2.5 h-2.5 border-t border-r border-[#F59E0B]/60" />
            <div
              className="w-10 h-10 bg-[#1e293b] border border-[#475569] flex items-center justify-center text-lg shrink-0"
              style={hexClip}
            >
              🦊
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold text-[#F8FAFC] truncate">{player.spirit.name}</span>
                <span className="px-1.5 py-0.5 rounded-none bg-[#F59E0B]/15 border border-[#F59E0B]/45 text-[11px] text-[#F59E0B] font-semibold shrink-0">
                  精神体
                </span>
              </div>
              <div className="text-xs text-[#22d3ee]/85 font-mono mt-0.5 truncate">
                {player.spirit.type} · 信息素：{player.scent}
              </div>
            </div>
          </div>

          {/* 月度考核倒计时 */}
          {upcomingEvaluation && (
            <div
              className={`relative overflow-hidden rounded-none border border-l-2 px-3 py-2.5 ${
                upcomingEvaluation.shouldRemind
                  ? 'bg-[#1f1708] border-[#F59E0B]/70 border-l-[#F59E0B]'
                  : 'bg-[#0f172a] border-[#334155] border-l-[#22d3ee]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className={`text-xs font-semibold truncate ${upcomingEvaluation.shouldRemind ? 'text-[#FDE68A]' : 'text-[#A5F3FC]'}`}>
                    {upcomingEvaluation.plan.sidebarLabel || upcomingEvaluation.plan.title}
                  </div>
                  <div className="text-xs font-mono tabular-nums font-medium text-[#F8FAFC] mt-0.5">
                    第 {upcomingEvaluation.triggerDay} 天评定
                  </div>
                </div>
                <span
                  className={`shrink-0 px-2 py-0.5 rounded-none border text-xs font-mono tabular-nums font-bold ${
                    upcomingEvaluation.shouldRemind
                      ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0f172a]'
                      : 'bg-[#1e293b] border-[#22d3ee]/50 text-[#22d3ee]'
                  }`}
                >
                  {upcomingEvaluation.daysUntil === 0 ? '今日考核' : `剩余 ${upcomingEvaluation.daysUntil} 天`}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* 底部操作 */}
        {onLogout && (
          <div className="p-3.5 border-t border-[#334155] bg-[#0f172a] shrink-0">
            <button
              type="button"
              onClick={onLogout}
              className="w-full py-2 px-3 rounded-none text-xs font-semibold text-rose-300 hover:text-rose-200 bg-[#1e293b] hover:bg-rose-950/50 border border-rose-500/40 hover:border-rose-400/70 transition-colors flex items-center justify-center gap-2 group"
            >
              <span aria-hidden="true" className="w-1.5 h-1.5 bg-rose-500 group-hover:rotate-45 transition-transform" />
              <span>退出登录</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  // Segmented Bar Component
  const TechBar = ({ value, colorClass, emptyClass }: { value: number, colorClass: string, emptyClass: string }) => {
      const segments = 12; // Fewer segments for chunkier look
      const filled = Math.ceil((value / 100) * segments);
      
      return (
          <div className="flex gap-1 h-3 w-full mt-2">
              {[...Array(segments)].map((_, i) => (
                  <div 
                    key={i} 
                    className={`flex-1 transition-all duration-300 transform
                        ${i < filled ? colorClass : emptyClass} 
                        ${isRetro ? 'skew-x-[-25deg]' : 'rounded-[1px]'}
                    `}
                  />
              ))}
          </div>
      )
  }

  // Dynamic grid color based on theme mode
  const gridColor = currentTheme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : 'rgba(203, 213, 225, 0.4)';

  // Clip Path for Hexagon Avatar
  const hexClip = isRetro ? { clipPath: 'polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)' } : {};
  // Clip Path for Card Corners
  const cardClip = isRetro ? { clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)' } : {};

  return (
    <div className={`flex flex-col h-full ${currentTheme.colors.bgPanel} relative font-sans overflow-hidden`} style={isRetro ? { borderLeft: '1px solid #334155' } : {}}>
      {/* Background Grid Pattern */}
       <div className={`absolute inset-0 pointer-events-none ${currentTheme.colors.gridOpacity}`} 
           style={{ backgroundImage: `linear-gradient(${gridColor} 1px, transparent 1px), linear-gradient(90deg, ${gridColor} 1px, transparent 1px)`, backgroundSize: '30px 30px' }}>
      </div>

      {/* Header: Digital ID */}
      <div className="p-4 shrink-0 z-10 relative">
          <div className={`backdrop-blur-sm p-4 relative overflow-hidden group ${isRetro ? 'bg-[#111827] border-t-2 border-b-2 border-[#374151]' : `${currentTheme.colors.bgPanelDim} border ${currentTheme.colors.borderMain} shadow-sm`}`}>
              {/* Retro Tech Decors */}
              {isRetro && (
                  <>
                    <div className="absolute top-0 right-0 w-0 h-0 border-t-[16px] border-r-[16px] border-t-[#F59E0B] border-r-transparent opacity-80"></div>
                    <div className="absolute bottom-0 left-0 w-0 h-0 border-b-[16px] border-l-[16px] border-b-[#22d3ee] border-l-transparent opacity-80"></div>
                    <div className="absolute top-1 right-2 flex gap-0.5">
                        <div className="w-1 h-3 bg-[#F59E0B] skew-x-[-15deg]"></div>
                        <div className="w-1 h-3 bg-[#F59E0B] skew-x-[-15deg] opacity-50"></div>
                    </div>
                  </>
              )}
              
              <div className="flex items-start gap-4 relative z-10">
                  {/* Avatar Box */}
                  <div className="relative shrink-0">
                      <div className={`w-16 h-16 flex items-center justify-center font-bold text-2xl relative overflow-hidden ${isRetro ? 'bg-[#0f172a] text-[#F59E0B]' : `${currentTheme.mode === 'dark' ? 'bg-slate-900 text-slate-200' : 'bg-slate-800 text-white'} border-2 ${currentTheme.colors.borderHighlight} shadow-md`}`}
                           style={hexClip}
                      >
                          {player.name.charAt(0)}
                          {isRetro && <div className="absolute inset-0 bg-[linear-gradient(45deg,transparent_40%,rgba(245,158,11,0.2)_50%,transparent_60%)] bg-[length:10px_10px]"></div>}
                      </div>
                      
                      {/* Rank Tag */}
                      <div className={`absolute -bottom-1 -right-1 text-[9px] font-mono font-bold px-2 py-0.5 ${isRetro ? 'bg-[#F59E0B] text-black clip-path-trapezoid' : 'bg-amber-500 text-white border-white shadow-sm'}`}
                           style={isRetro ? { clipPath: 'polygon(10% 0, 100% 0, 90% 100%, 0% 100%)' } : {}}>
                          LVL.{player.rank}
                      </div>
                  </div>

                  <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-start">
                          <div>
                              <h2 className={`font-bold text-lg leading-tight tracking-widest uppercase ${isRetro ? 'font-mono text-white' : `font-serif ${currentTheme.colors.textMain}`}`}>{player.name}</h2>
                              <div className={`text-[10px] font-mono mt-1 uppercase tracking-wider flex items-center gap-2 ${isRetro ? 'text-gray-500' : currentTheme.colors.textMuted}`}>
                                  <span>ID: 9527-A</span>
                                  <span className="opacity-30">|</span>
                                  <span className={isRetro ? 'text-[#22d3ee]' : ''}>{player.role}</span>
                              </div>
                          </div>
                      </div>
                      
                      {/* Time/Weather Integrated */}
                      <div className={`mt-3 flex items-center justify-between text-[10px] pt-2 border-t ${isRetro ? 'border-dashed border-[#374151]' : currentTheme.colors.borderMain}`}>
                          <div className={`flex items-center gap-1.5 font-mono ${isRetro ? 'text-gray-400' : currentTheme.colors.textMuted}`}>
                              <span className="font-bold bg-[#1e293b] px-1">{formatTime(currentHour)}</span>
                          </div>
                          <div className={`flex items-center gap-1 font-bold ${isRetro ? WeatherIcons[weather].color : WeatherIcons[weather].color}`}>
                              {isRetro && <span className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-b-[6px] border-b-current"></span>}
                              <span>{WeatherIcons[weather].label}</span>
                          </div>
                      </div>
                  </div>
              </div>
          </div>
      </div>

      {/* Main Stats Area */}
      <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-4 custom-scrollbar z-10">
        
        {/* Vitals Section */}
        <div className={`p-4 relative ${isRetro ? 'bg-[#111827] border-l-4 border-[#374151]' : `${currentTheme.colors.bgPanelDim} border ${currentTheme.colors.borderMain} shadow-sm`}`} style={cardClip}>
             {isRetro && (
                 <div className="absolute top-0 right-0 text-[8px] bg-[#374151] text-gray-400 px-2 py-0.5 font-mono tracking-widest clip-path-slant-left">VITALS_SCAN</div>
             )}
             
             <div className="space-y-6 mt-2">
                 {/* Soothing - CYAN */}
                 <div className="group">
                    <div className="flex justify-between text-[10px] mb-1 font-mono uppercase tracking-wider items-end">
                        <span className={`flex items-center gap-1 ${isRetro ? 'text-[#22d3ee]' : 'text-cyan-700 font-bold'}`}>
                            {isRetro && <span className="w-1 h-1 bg-current"></span>}
                            疏导力 (SOOTHING)
                        </span>
                        <span className={isRetro ? 'text-white bg-[#0f172a] px-1' : currentTheme.colors.textMuted}>{player.empathy}%</span>
                    </div>
                    <TechBar value={player.empathy} colorClass={isRetro ? "bg-[#22d3ee]" : "bg-cyan-500"} emptyClass={isRetro ? "bg-[#1e293b] border border-[#22d3ee]/20" : "bg-slate-200"} />
                 </div>
                 
                 {/* Sanity - ROSE/PURPLE */}
                 <div className="group">
                    <div className="flex justify-between text-[10px] mb-1 font-mono uppercase tracking-wider items-end">
                        <span className={`flex items-center gap-1 ${isRetro ? 'text-[#fb7185]' : 'text-purple-700 font-bold'}`}>
                            {isRetro && <span className="w-1 h-1 bg-current"></span>}
                            理智指数 (SANITY)
                        </span>
                        <span className={isRetro ? 'text-white bg-[#0f172a] px-1' : currentTheme.colors.textMuted}>{player.sanity}%</span>
                    </div>
                    <TechBar value={player.sanity} colorClass={isRetro ? "bg-[#fb7185]" : "bg-purple-500"} emptyClass={isRetro ? "bg-[#1e293b] border border-[#fb7185]/20" : "bg-slate-200"} />
                 </div>

                 {/* Stamina - EMERALD */}
                 <div className="group">
                    <div className="flex justify-between text-[10px] mb-1 font-mono uppercase tracking-wider items-end">
                        <span className={`flex items-center gap-1 ${isRetro ? 'text-[#34d399]' : 'text-emerald-700 font-bold'}`}>
                            {isRetro && <span className="w-1 h-1 bg-current"></span>}
                            体力水平 (STAMINA)
                        </span>
                        <span className={isRetro ? 'text-white bg-[#0f172a] px-1' : currentTheme.colors.textMuted}>{player.stamina}%</span>
                    </div>
                    <TechBar value={player.stamina} colorClass={isRetro ? "bg-[#34d399]" : "bg-emerald-500"} emptyClass={isRetro ? "bg-[#1e293b] border border-[#34d399]/20" : "bg-slate-200"} />
                 </div>
                 
                  {/* Shielding - INDIGO/SKY */}
                 <div className="group">
                    <div className="flex justify-between text-[10px] mb-1 font-mono uppercase tracking-wider items-end">
                        <span className={`flex items-center gap-1 ${isRetro ? 'text-[#818cf8]' : 'text-sky-700 font-bold'}`}>
                            {isRetro && <span className="w-1 h-1 bg-current"></span>}
                            屏障强度 (BARRIER)
                        </span>
                        <span className={isRetro ? 'text-white bg-[#0f172a] px-1' : currentTheme.colors.textMuted}>{player.shielding}%</span>
                    </div>
                    <TechBar value={player.shielding} colorClass={isRetro ? "bg-[#818cf8]" : "bg-sky-500"} emptyClass={isRetro ? "bg-[#1e293b] border border-[#818cf8]/20" : "bg-slate-200"} />
                 </div>
             </div>
        </div>

        {/* Social Metrics Section */}
        <div className="grid grid-cols-2 gap-2">
            {[
                { label: '名望', val: player.merit, color: isRetro ? 'text-[#34d399]' : 'text-indigo-600', border: isRetro ? 'border-[#34d399]/30' : 'border-indigo-200', bg: isRetro ? 'bg-[#34d399]/5' : 'bg-indigo-50' },
                { label: '清洁度', val: player.cleanliness, color: isRetro ? 'text-[#22d3ee]' : 'text-teal-600', border: isRetro ? 'border-[#22d3ee]/30' : 'border-teal-200', bg: isRetro ? 'bg-[#22d3ee]/5' : 'bg-teal-50' }
            ].map((stat, i) => (
                <div key={i} className={`flex flex-col items-center p-2 border backdrop-blur-sm ${stat.bg} ${stat.border}`}
                     style={isRetro ? { clipPath: 'polygon(0 0, 100% 0, 100% 85%, 85% 100%, 0 100%)' } : { borderRadius: '0.125rem' }}>
                    <span className={`text-[8px] font-mono uppercase opacity-70 mb-0.5 tracking-wider ${isRetro ? 'text-gray-300' : currentTheme.colors.textMuted}`}>{stat.label}</span>
                    <span className={`text-lg font-bold font-mono ${stat.color}`}>{stat.val}</span>
                </div>
            ))}
        </div>

        {/* Quantum Entity Card */}
        <div className={`border p-3 flex items-center gap-4 relative overflow-hidden group transition-colors ${isRetro ? 'bg-[#111827] border-[#374151] hover:border-[#F59E0B]' : `${currentTheme.colors.borderMain} ${currentTheme.colors.bgPanelDim} hover:${currentTheme.colors.accentBorder} shadow-sm`}`}
             style={cardClip}
        >
            {/* Background Data Stream Effect */}
            <div className={`absolute top-0 right-0 bottom-0 w-1/3 bg-gradient-to-l from-current to-transparent pointer-events-none opacity-5 ${currentTheme.colors.textMain}`}></div>
            
            <div className={`w-12 h-12 flex items-center justify-center text-xl relative z-10 border ${isRetro ? 'bg-[#1F2937] border-[#374151] text-[#F59E0B]' : `${currentTheme.colors.bgMain} ${currentTheme.colors.borderMain} shadow-inner rounded`}`}
                 style={hexClip}
            >
                🦊
            </div>
            
            <div className="relative z-10 flex-1 min-w-0">
                 <div className="flex justify-between items-center">
                    <h4 className={`text-xs font-bold uppercase tracking-wider font-mono ${isRetro ? 'text-gray-400' : currentTheme.colors.textMain}`}>量子兽 / QUANTUM BEAST</h4>
                    {isRetro ? <div className="w-2 h-2 bg-[#34d399] rotate-45"></div> : <span className="w-1.5 h-1.5 rounded-full animate-pulse bg-green-500"></span>}
                 </div>
                 <div className={`text-sm font-bold mt-0.5 ${isRetro ? 'text-white font-mono' : `font-serif ${currentTheme.colors.textHighlight}`}`}>{player.spirit.name}</div>
                 <div className={`text-[10px] truncate font-mono ${isRetro ? 'text-[#22d3ee] opacity-80' : currentTheme.colors.textMuted}`}>{player.spirit.type} :: {player.scent}</div>
            </div>
        </div>

        {/* Upcoming Evaluation Countdown Card */}
        {upcomingEvaluation && (
          <div
            className={`border px-3 py-2.5 relative overflow-hidden transition-colors ${
              upcomingEvaluation.shouldRemind
                ? isRetro
                  ? 'bg-[#1f1708] border-[#F59E0B]/70'
                  : currentTheme.mode === 'dark'
                    ? 'bg-amber-950/30 border-amber-600/60'
                    : 'bg-amber-50/90 border-amber-300 shadow-sm'
                : isRetro
                  ? 'bg-[#111827] border-[#374151]'
                  : `${currentTheme.colors.bgPanelDim} ${currentTheme.colors.borderMain} shadow-sm`
            }`}
            style={cardClip}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className={`text-[10px] font-mono uppercase tracking-wider truncate ${isRetro ? 'text-gray-400' : currentTheme.colors.textMuted}`}>
                  {upcomingEvaluation.plan.sidebarLabel || upcomingEvaluation.plan.title}
                </div>
                <div className={`text-xs font-mono font-bold mt-0.5 ${isRetro ? 'text-white' : currentTheme.colors.textMain}`}>
                  第 {upcomingEvaluation.triggerDay} 天评定
                </div>
              </div>
              <span
                className={`shrink-0 px-2 py-0.5 text-[11px] font-mono font-bold rounded-sm border ${
                  upcomingEvaluation.shouldRemind
                    ? isRetro
                      ? 'bg-[#F59E0B] text-black border-[#F59E0B]'
                      : currentTheme.mode === 'dark'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                        : 'bg-amber-100 text-amber-800 border-amber-300'
                    : isRetro
                      ? 'bg-[#0f172a] text-[#22d3ee] border-[#22d3ee]/40'
                      : currentTheme.mode === 'dark'
                        ? 'bg-slate-800 text-cyan-300 border-slate-700'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {upcomingEvaluation.daysUntil === 0 ? '今日考核' : `还有 ${upcomingEvaluation.daysUntil} 天`}
              </span>
            </div>
          </div>
        )}

      </div>

      {/* Footer Controls */}
      <div className={`p-4 border-t ${isRetro ? 'border-[#374151] bg-[#111827]' : `${currentTheme.colors.borderMain} ${currentTheme.colors.bgPanelDim}`} z-20`}>
         {onLogout && (
            <button 
                onClick={onLogout}
                className={`group w-full flex items-center justify-between px-4 py-2 text-xs font-bold border transition-all ${isRetro ? 'bg-red-900/10 border-red-500/30 text-red-400 hover:bg-red-900/30' : 'text-red-500 bg-red-50/50 hover:bg-red-50 border-red-100 rounded'}`}
                style={isRetro ? { clipPath: 'polygon(0 0, 100% 0, 95% 100%, 5% 100%)' } : {}}
            >
                <span className="font-mono tracking-wider">断开连接 (DISCONNECT)</span>
                <div className={`w-2 h-2 ${isRetro ? 'bg-red-500' : 'bg-current'} transform group-hover:rotate-45 transition-transform`}></div>
            </button>
        )}
      </div>
    </div>
  );
};
