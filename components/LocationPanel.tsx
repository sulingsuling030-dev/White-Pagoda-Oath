
import React from 'react';
import { GameLocation, LocationAction, CharacterId, Character, PlayerStats, WeatherType, ZoneId, GameState } from '../types';
import { useTheme } from '../contexts/ThemeContext';
import { evalActionCondition } from '../engine/conditions';
import { getCooldownRemaining } from '../engine/actions';
import { RichText } from './RichText';
import { isCleanUiTheme, ZONE_NAMES } from '../engine/uiTheme';
import { TacticalSectionDivider } from './TacticalFrame';

interface LocationPanelProps {
  location: GameLocation;
  characters: Record<CharacterId, Character>;
  player: PlayerStats;
  gameState: GameState;
  onAction: (action: LocationAction) => void;
  onLeave: () => void;
  weather: WeatherType;
}

const getZoneTheme = (zone: ZoneId, isRetro: boolean, isDark: boolean) => {
    if (isRetro) {
        // Sci-Fi Industrial Override - Multi-color HUD
        return {
            bg: 'bg-[#1F2937]', // Zinc 800
            border: 'border-[#374151]', // Zinc 700
            text: 'text-[#F3F4F6]', // Zinc 100
            accent: 'bg-[#111827] text-[#22d3ee] border border-[#22d3ee]/50', // Cyan accents
            iconColor: 'text-[#F59E0B]' // Amber icon
        };
    }
    
    if (isDark) {
         return {
            bg: 'bg-slate-800',
            border: 'border-slate-700',
            text: 'text-slate-200',
            accent: 'bg-slate-700 text-slate-300 border border-slate-600',
            iconColor: 'text-slate-400'
        };
    }

    switch(zone) {
        case 'WHITE_CORE': return { bg: 'bg-gradient-to-br from-cyan-50 to-white', border: 'border-cyan-100', text: 'text-cyan-800', accent: 'bg-cyan-100 text-cyan-700', iconColor: 'text-cyan-600' };
        case 'WARM_HEARTH': return { bg: 'bg-gradient-to-br from-amber-50 to-white', border: 'border-amber-100', text: 'text-amber-800', accent: 'bg-amber-100 text-amber-700', iconColor: 'text-amber-600' };
        case 'IRON_CAGE': return { bg: 'bg-gradient-to-br from-slate-200 to-slate-100', border: 'border-red-200', text: 'text-red-900', accent: 'bg-red-100 text-red-700', iconColor: 'text-red-700' };
        case 'GRAY_ZONE': return { bg: 'bg-gradient-to-br from-slate-100 to-slate-200', border: 'border-slate-300', text: 'text-slate-800', accent: 'bg-slate-200 text-slate-700', iconColor: 'text-slate-600' };
        default: return { bg: 'bg-white', border: 'border-slate-200', text: 'text-slate-800', accent: 'bg-slate-100 text-slate-600', iconColor: 'text-slate-500' };
    }
}

export const LocationPanel: React.FC<LocationPanelProps> = ({ location, characters, player, gameState, onAction, onLeave, weather }) => {
  const { currentTheme } = useTheme();
  const isRetro = currentTheme.id === 'RETRO_TERMINAL';
  const isCleanUi = isCleanUiTheme(currentTheme.id);
  const isDark = currentTheme.mode === 'dark';

  if (isCleanUi) {
    const zoneAccent: Record<ZoneId, { text: string; bar: string; borderLeft: string; line: string }> = {
      WHITE_CORE: {
        text: 'text-sky-300',
        bar: 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.7)]',
        borderLeft: 'border-l-sky-400',
        line: 'from-sky-400/50 via-sky-300/15 to-transparent',
      },
      WARM_HEARTH: {
        text: 'text-emerald-300',
        bar: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]',
        borderLeft: 'border-l-emerald-400',
        line: 'from-emerald-400/50 via-emerald-300/15 to-transparent',
      },
      IRON_CAGE: {
        text: 'text-amber-300',
        bar: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]',
        borderLeft: 'border-l-amber-400',
        line: 'from-amber-400/50 via-amber-300/15 to-transparent',
      },
      GRAY_ZONE: {
        text: 'text-violet-300',
        bar: 'bg-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.7)]',
        borderLeft: 'border-l-violet-400',
        line: 'from-violet-400/50 via-violet-300/15 to-transparent',
      },
    };
    const zStyle = zoneAccent[location.zone];

    return (
      <div className="h-full flex flex-col overflow-hidden bg-transparent text-[#f1f5f9]">
        <div className="relative px-4 h-11 border-b border-[#324a73] bg-[#162238] shrink-0 flex items-center justify-between gap-3">
          <span aria-hidden="true" className={`pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r ${zStyle.line}`} />
          <div className="flex items-center gap-2.5 min-w-0">
            <span aria-hidden="true" className={`w-1 h-4 rounded-full shrink-0 ${zStyle.bar}`} />
            <h2 className="text-sm font-semibold text-[#f8fafc] truncate">{location.name}</h2>
            <span className={`text-xs font-medium shrink-0 ${zStyle.text}`}>
              · {ZONE_NAMES[location.zone]}
            </span>
          </div>
          <button
            type="button"
            onClick={onLeave}
            className="px-2.5 py-1 rounded text-xs font-medium text-[#e2e8f0] hover:text-white bg-[#223354] hover:bg-[#2a3f66] border border-[#3a5482] transition-colors whitespace-nowrap shrink-0"
          >
            返回地图
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
          <div className={`relative overflow-hidden rounded-md bg-[#162238]/85 hud-hatch border border-[#2d436b] border-l-2 ${zStyle.borderLeft} px-3.5 py-3`}>
            <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-2.5 h-2.5 border-t border-r border-sky-400/40" />
            <p className="text-xs leading-6 text-[#cbd5e1]">
              <RichText text={location.description} inline />
            </p>
          </div>

          {weather !== WeatherType.SUNNY && (
            <div className="rounded-md bg-gradient-to-r from-amber-500/15 to-[#18253f] border border-amber-400/40 border-l-2 border-l-amber-400 px-3.5 py-2.5 text-xs text-amber-100">
              <span className="font-semibold text-amber-300 mr-2">天气提示</span>
              <span>
                {weather === WeatherType.RAINY && location.id === 'GARDEN'
                  ? '雨水滋润了植物，空气格外清新。'
                  : weather === WeatherType.STORM
                    ? '雷暴干扰了部分设施的运作效率。'
                    : weather === WeatherType.FOGGY
                      ? '浓雾笼罩，视野受限。'
                      : '阴雨连绵。'}
              </span>
            </div>
          )}

          <div className="space-y-2.5">
            <TacticalSectionDivider label="可用行动" tone="sky" />
            {location.actions.map((action) => {
              const canAfford = player.stamina >= action.staminaCost;
              const conditionOk = evalActionCondition(gameState, action.condition);
              const cooldownRemaining = getCooldownRemaining(gameState, action.id);
              const onCooldown = cooldownRemaining > 0;
              const isAvailable = canAfford && conditionOk && !onCooldown;

              let disabledReason: string | null = null;
              if (!conditionOk) {
                disabledReason = action.disabledText || '条件未满足';
              } else if (onCooldown) {
                disabledReason = `冷却中，剩余约 ${Math.ceil(cooldownRemaining)} 小时`;
              } else if (!canAfford) {
                disabledReason = '体力不足';
              }

              return (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => isAvailable && onAction(action)}
                  disabled={!isAvailable}
                  className={`relative overflow-hidden w-full text-left p-3.5 rounded-md border transition-all duration-200 ${
                    isAvailable
                      ? 'bg-gradient-to-r from-[#24385c] to-[#1d2e4c] hover:from-[#2b436e] hover:to-[#223659] border-[#354f7d] border-l-2 border-l-sky-400 hover:border-sky-400/75 hover:shadow-[0_0_16px_rgba(56,189,248,0.14)] cursor-pointer group'
                      : 'bg-[#152036] border-[#293c5e] opacity-60 cursor-not-allowed'
                  }`}
                >
                  {isAvailable && (
                    <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-2.5 h-2.5 border-t border-r border-sky-400/35 group-hover:border-sky-300/80 transition-colors" />
                  )}
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`text-sm font-semibold flex items-center gap-2 ${isAvailable ? 'text-[#f8fafc] group-hover:text-sky-300' : 'text-[#8fa6c9]'}`}>
                      <span aria-hidden="true" className={`w-1.5 h-1.5 rotate-45 shrink-0 transition-transform group-hover:scale-125 ${isAvailable ? 'bg-sky-400' : 'bg-[#6b84ad]'}`} />
                      {action.label}
                    </span>
                    <span className="text-xs font-mono tabular-nums shrink-0 flex items-center gap-1.5">
                      <span className={`px-1.5 py-0.5 rounded-sm border ${
                        action.staminaCost > 0
                          ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-300'
                          : 'bg-[#162238] border-[#2d436b] text-[#8fa6c9]'
                      }`}>
                        -{action.staminaCost} 体力
                      </span>
                      <span className="px-1.5 py-0.5 rounded-sm bg-sky-500/12 border border-sky-400/30 text-sky-300">
                        {action.timeCost} 小时
                      </span>
                    </span>
                  </div>
                  <div className={`text-xs mt-1.5 pl-3.5 leading-relaxed ${isAvailable ? 'text-[#cbd5e1]' : 'text-amber-300/80'}`}>
                    <RichText text={disabledReason ?? action.description} inline />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const theme = getZoneTheme(location.zone, isRetro, isDark);
  
  // Background for content area
  const contentBg = isRetro ? currentTheme.colors.bgMain : (isDark ? 'bg-slate-900' : 'bg-[#f8fafc]');

  return (
    <div className={`h-full flex flex-col overflow-hidden ${contentBg} ${currentTheme.colors.textMain}`}>
        
        {/* Hero Header - COMPACT */}
        <div className={`p-3 ${theme.bg} border-b-2 ${theme.border} flex-shrink-0 flex justify-between items-center shadow-sm relative overflow-hidden transition-colors duration-300`}>
             {/* Sci-Fi Industrial Overlay */}
             {isRetro && (
                 <div className="absolute inset-0 pointer-events-none">
                     <div className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-[#F59E0B]"></div>
                     <div className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-[#F59E0B]"></div>
                     <div className="absolute bottom-0 right-0 w-full h-[1px] bg-gradient-to-l from-[#22d3ee]/50 to-transparent"></div>
                     {/* Scanline grid in header */}
                     <div className="absolute inset-0 opacity-5" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px)', backgroundSize: '10px 10px' }}></div>
                 </div>
             )}

             {/* Abstract Decor - Only show in light/standard modes for aesthetics */}
             {!isRetro && !isDark && <div className="absolute top-0 right-0 w-24 h-24 bg-white opacity-20 rounded-full blur-xl -mr-8 -mt-8 pointer-events-none"></div>}

             <div className="relative z-10 flex gap-3 items-center">
                <div className={`p-2 backdrop-blur border shadow-sm shrink-0 flex items-center justify-center 
                    ${isRetro ? `bg-[#111827] border-[#F59E0B]/30 clip-path-chamfer` : 'bg-white/60 rounded-xl'} ${theme.border}`}
                    style={isRetro ? { clipPath: 'polygon(5px 0, 100% 0, 100% calc(100% - 5px), calc(100% - 5px) 100%, 0 100%, 0 5px)' } : {}}
                >
                    <svg className={`w-5 h-5 ${theme.iconColor}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                </div>
                <div>
                    <div className="flex items-center gap-2">
                        <h2 className={`text-lg font-bold tracking-wide leading-none ${isRetro ? 'font-mono text-white uppercase' : 'font-serif ' + theme.text}`}>
                            {location.name}
                        </h2>
                        {isRetro && <div className="h-3 w-px bg-[#374151]"></div>}
                        <span className={`px-1.5 py-0.5 text-[9px] border font-bold uppercase tracking-wider ${theme.accent} ${isRetro ? 'border-[#22d3ee]/30' : 'rounded-sm border-transparent'}`}>
                            {location.zone.replace('_', ' ')}
                        </span>
                    </div>
                </div>
            </div>

            <button 
                onClick={onLeave} 
                className={`relative z-10 transition-colors p-2 ${!isRetro && 'rounded-full'} ${currentTheme.colors.textMuted} hover:${currentTheme.colors.textMain} hover:bg-white/10`}
                title="返回地图"
                style={isRetro ? { clipPath: 'polygon(20% 0, 100% 0, 100% 100%, 0% 100%, 0% 20%)' } : {}}
            >
                <div className="flex flex-col items-center">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clipRule="evenodd" />
                    </svg>
                </div>
            </button>
        </div>

        {/* Content Area */}
        <div className={`flex-1 overflow-y-auto flex flex-col p-4 md:p-6 ${contentBg} custom-scrollbar`}>
            
            {/* Description as a sub-banner (Moved from header) */}
            <p className={`text-xs mb-4 leading-relaxed opacity-80 ${isRetro ? 'font-mono text-gray-400' : 'font-serif ' + currentTheme.colors.textMuted}`}>
                <RichText text={location.description} inline />
            </p>

            {/* Weather / Env Notice */}
            {(weather !== WeatherType.SUNNY) && (
                <div className={`mb-6 p-3 border text-sm flex items-center gap-4 shadow-sm relative overflow-hidden
                    ${isRetro 
                        ? 'bg-[#1F2937] border-[#F59E0B]/30 text-gray-300' 
                        : `${currentTheme.colors.bgPanel} ${currentTheme.colors.borderMain} ${currentTheme.colors.textMuted} rounded-sm`
                    }`}
                    style={isRetro ? { clipPath: 'polygon(15px 0, 100% 0, 100% 100%, 0 100%, 0 15px)' } : {}}
                >
                    {isRetro && <div className="absolute left-0 top-0 bottom-0 w-1 bg-[#F59E0B] animate-pulse"></div>}
                    <div className={`p-2 shrink-0 ${isRetro ? 'bg-[#F59E0B]/10 text-[#F59E0B]' : `${currentTheme.colors.bgPanelDim} rounded`}`}>
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z" /></svg>
                    </div>
                    <div>
                        <span className={`font-bold block mb-0.5 text-xs uppercase tracking-wider ${isRetro ? 'text-[#F59E0B]' : currentTheme.colors.textMain}`}>
                            {isRetro ? '环境扫描 (ENV_SCAN)' : '环境扫描 (Environmental Scan)'}
                        </span>
                        <span className="leading-snug">
                            {weather === WeatherType.RAINY && location.id === 'GARDEN' ? '雨水滋润了植物，空气格外清新。' : 
                             weather === WeatherType.STORM ? '雷暴干扰了部分设施的运作效率。' : 
                             weather === WeatherType.FOGGY ? '浓雾笼罩，视野受限。' : '阴雨连绵。'}
                        </span>
                    </div>
                </div>
            )}

            <div className="grid gap-2">
                <div className="flex items-center gap-3 mb-2">
                    <div className={`w-2 h-2 ${isRetro ? 'bg-[#34d399] rotate-45' : 'bg-slate-400 rounded-full'}`}></div>
                    <h3 className={`text-xs font-bold uppercase tracking-[0.15em] ${currentTheme.colors.textMuted}`}>
                        {isRetro ? '可用行动 (OPERATIONS)' : '可用行动'}
                    </h3>
                    <div className={`h-px flex-1 ${isRetro ? 'bg-[#374151]' : currentTheme.colors.borderMain.replace('border', 'bg')}`}></div>
                </div>

                {location.actions.map((action) => {
                    const canAfford = player.stamina >= action.staminaCost;
                    const conditionOk = evalActionCondition(gameState, action.condition);
                    const cooldownRemaining = getCooldownRemaining(gameState, action.id);
                    const onCooldown = cooldownRemaining > 0;
                    const isAvailable = canAfford && conditionOk && !onCooldown;

                    // Dynamic button styling
                    let buttonClass = '';
                    let buttonStyle = {};

                    if (isAvailable) {
                        if (isRetro) {
                            // Heavy Industry / Sci-Fi Button Style
                            buttonClass = `bg-[#1F2937] border border-[#374151] hover:bg-[#252e3e] hover:border-[#22d3ee] transition-all group-hover:text-[#22d3ee]`;
                            buttonStyle = { clipPath: 'polygon(0 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%)' };
                        } else {
                            buttonClass = `${currentTheme.colors.bgPanel} ${currentTheme.colors.borderMain} border hover:border-slate-400 hover:shadow-md hover:-translate-y-0.5 rounded-md`;
                        }
                    } else {
                        buttonClass = `${currentTheme.colors.bgPanelDim} ${currentTheme.colors.borderMain} border cursor-not-allowed opacity-60 grayscale`;
                    }

                    // 不可用时的原因说明
                    let disabledReason: string | null = null;
                    if (!conditionOk) {
                        disabledReason = action.disabledText || '条件未满足';
                    } else if (onCooldown) {
                        disabledReason = `冷却中，剩余约 ${Math.ceil(cooldownRemaining)} 小时`;
                    } else if (!canAfford) {
                        disabledReason = '体力不足';
                    }

                    return (
                        <button
                            key={action.id}
                            onClick={() => isAvailable && onAction(action)}
                            disabled={!isAvailable}
                            style={buttonStyle}
                            className={`w-full text-left p-2 group transition-all duration-200 relative overflow-hidden flex items-center gap-3 shadow-sm ${buttonClass}`}
                        >
                            {/* Small Icon / Status Indicator */}
                            <div className={`w-8 h-8 flex items-center justify-center shrink-0 border transition-colors rounded
                                ${isAvailable
                                    ? (isRetro ? 'bg-[#111827] border-[#374151] text-[#34d399] group-hover:bg-[#34d399] group-hover:text-[#111827] group-hover:border-[#34d399]' : `${currentTheme.colors.bgPanelDim} ${currentTheme.colors.borderMain} ${currentTheme.colors.textMuted} group-hover:${currentTheme.colors.textHighlight}`)
                                    : 'bg-transparent border-transparent opacity-20'
                                }`}
                            >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                            </div>

                            <div className="flex-1 min-w-0 flex flex-col justify-center">
                                <div className="flex justify-between items-baseline">
                                    <span className={`block font-bold text-sm ${isAvailable ? (isRetro ? 'text-white group-hover:text-[#22d3ee]' : currentTheme.colors.textMain) : currentTheme.colors.textMuted}`}>
                                        {action.label}
                                    </span>

                                    {/* Cost & Time - Compact Row */}
                                    <div className="flex items-center gap-2 text-[10px] font-mono opacity-80">
                                         {isAvailable && isRetro && <div className="w-1.5 h-1.5 bg-[#22d3ee] rounded-full animate-pulse"></div>}
                                         <span className={isAvailable ? '' : 'line-through opacity-50'}>-{action.staminaCost} SP</span>
                                         <span className="opacity-50">/ {action.timeCost}h</span>
                                    </div>
                                </div>
                                <span className={`text-[10px] leading-tight block opacity-70 truncate ${isRetro ? 'text-gray-400 group-hover:text-gray-300' : currentTheme.colors.textMuted}`}>
                                    <RichText text={disabledReason ?? action.description} inline />
                                </span>
                            </div>
                        </button>
                    );
                })}
            </div>
        </div>
    </div>
  );
};
