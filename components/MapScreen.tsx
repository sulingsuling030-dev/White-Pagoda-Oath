
import React, { useState } from 'react';
import { GameLocation, ZoneId, WeatherType, Character, CharacterId, LocationId } from '../types';
import { useTheme } from '../contexts/ThemeContext';
import { formatTimeStr as formatTime } from '../engine/time';
import { RichText } from './RichText';
import { isCleanUiTheme, ZONE_NAMES } from '../engine/uiTheme';

interface MapScreenProps {
  locations: GameLocation[];
  onLocationSelect: (locationId: string) => void;
  currentHour: number;
  weather: WeatherType;
  characters: Record<CharacterId, Character>;
  /** 未解锁地点：ID -> 锁定提示文案（来自 engine/unlocks） */
  lockedLocations?: Partial<Record<LocationId, string>>;
}

// DEFINING ZONE AESTHETICS - TECH THEME
const ZONE_CONFIG: Record<ZoneId, { name: string; subtitle: string; gradient: string; text: string; icon: React.ReactNode; border: string; shadow: string; retroColor: string }> = {
    'WHITE_CORE': { 
        name: '核心枢纽', 
        subtitle: 'WHITE CORE', 
        gradient: 'from-cyan-50/80 to-white/90',
        text: 'text-cyan-800',
        border: 'border-cyan-200',
        shadow: 'shadow-cyan-100',
        retroColor: 'text-cyan-400',
        icon: <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
    },
    'WARM_HEARTH': { 
        name: '生活中心', 
        subtitle: 'LIVING AREA', 
        gradient: 'from-amber-50/80 to-white/90',
        text: 'text-amber-800',
        border: 'border-amber-200',
        shadow: 'shadow-amber-100',
        retroColor: 'text-amber-400',
        icon: <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg>
    },
    'IRON_CAGE': { 
        name: '军事禁区', 
        subtitle: 'RESTRICTED', 
        gradient: 'from-slate-200/50 to-red-50/50',
        text: 'text-red-900',
        border: 'border-red-200',
        shadow: 'shadow-red-100',
        retroColor: 'text-red-500',
        icon: <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856C18.92 19.62 20 18.257 20 16.5c0-1.576-.92-2.92-2.203-3.664a7.973 7.973 0 00.32-2.094C18.117 7.02 14.54 4 10.117 4 5.922 4 2.5 7.152 2.5 11.5c0 .647.098 1.272.28 1.864C1.58 14.072 1 15.228 1 16.5c0 1.743 1.08 3.12 2.78 3.5H3.75" /></svg>
    },
    'GRAY_ZONE': { 
        name: '底层暗域', 
        subtitle: 'GRAY ZONE', 
        gradient: 'from-slate-200 to-slate-300', 
        text: 'text-slate-800',
        border: 'border-slate-400',
        shadow: 'shadow-slate-300',
        retroColor: 'text-purple-400',
        icon: <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" /></svg>
    }
};

export const MapScreen: React.FC<MapScreenProps> = ({ locations, onLocationSelect, currentHour, weather, characters, lockedLocations = {} }) => {
  const [activeZone, setActiveZone] = useState<ZoneId | null>(null);
  const { currentTheme } = useTheme();

  // Check if we are in Retro/Industrial theme
  const isRetro = currentTheme.id === 'RETRO_TERMINAL';
  const isCleanUi = isCleanUiTheme(currentTheme.id);

  const isLocationOpen = (loc: GameLocation) => {
      if (loc.closeHour > loc.openHour) {
          return currentHour >= loc.openHour && currentHour < loc.closeHour;
      }
      return currentHour >= loc.openHour || currentHour < loc.closeHour;
  };

  const getTravelMod = () => {
    if (weather === WeatherType.RAINY) return 2;
    if (weather === WeatherType.STORM) return 5;
    return 0;
  };
  
  const getCharactersAtLocation = (locationId: string): Character[] => {
    return (Object.values(characters) as Character[]).filter(char => char.currentLocationId === locationId);
  };

const CLEAN_ZONE_THEMES: Record<ZoneId, {
  card: string;
  topLine: string;
  corner: string;
  iconBox: string;
  title: string;
  meta: string;
  arrow: string;
  leftStrip: string;
}> = {
    'WHITE_CORE': {
        card: 'bg-gradient-to-br from-[#1d3559] to-[#162742] hover:from-[#23416e] hover:to-[#1a2f50] border-sky-400/45 hover:border-sky-300/80 hover:shadow-[0_0_20px_rgba(56,189,248,0.16)]',
        topLine: 'from-sky-400/80 via-cyan-300/35 to-transparent',
        corner: 'border-sky-300/60',
        iconBox: 'bg-sky-500/20 border-sky-400/45 text-sky-300 shadow-[0_0_12px_rgba(56,189,248,0.2)]',
        title: 'text-sky-100 group-hover:text-sky-300',
        meta: 'text-sky-200/80',
        arrow: 'text-sky-300/80 group-hover:text-sky-200',
        leftStrip: 'border-l-sky-400',
    },
    'WARM_HEARTH': {
        card: 'bg-gradient-to-br from-[#193a47] to-[#152b3b] hover:from-[#1f4959] hover:to-[#183447] border-emerald-400/45 hover:border-emerald-300/80 hover:shadow-[0_0_20px_rgba(52,211,153,0.16)]',
        topLine: 'from-emerald-400/80 via-teal-300/35 to-transparent',
        corner: 'border-emerald-300/60',
        iconBox: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.2)]',
        title: 'text-emerald-100 group-hover:text-emerald-300',
        meta: 'text-emerald-200/80',
        arrow: 'text-emerald-300/80 group-hover:text-emerald-200',
        leftStrip: 'border-l-emerald-400',
    },
    'IRON_CAGE': {
        card: 'bg-gradient-to-br from-[#332c42] to-[#23223b] hover:from-[#403752] hover:to-[#2b2947] border-amber-400/45 hover:border-amber-300/80 hover:shadow-[0_0_20px_rgba(251,191,36,0.16)]',
        topLine: 'from-amber-400/80 via-orange-300/35 to-transparent',
        corner: 'border-amber-300/60',
        iconBox: 'bg-amber-500/20 border-amber-400/45 text-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.2)]',
        title: 'text-amber-100 group-hover:text-amber-300',
        meta: 'text-amber-200/80',
        arrow: 'text-amber-300/80 group-hover:text-amber-200',
        leftStrip: 'border-l-amber-400',
    },
    'GRAY_ZONE': {
        card: 'bg-gradient-to-br from-[#2a264f] to-[#1e1f40] hover:from-[#342f61] hover:to-[#25264f] border-violet-400/45 hover:border-violet-300/80 hover:shadow-[0_0_20px_rgba(167,139,250,0.16)]',
        topLine: 'from-violet-400/80 via-purple-300/35 to-transparent',
        corner: 'border-violet-300/60',
        iconBox: 'bg-violet-500/20 border-violet-400/45 text-violet-300 shadow-[0_0_12px_rgba(167,139,250,0.2)]',
        title: 'text-violet-100 group-hover:text-violet-300',
        meta: 'text-violet-200/80',
        arrow: 'text-violet-300/80 group-hover:text-violet-200',
        leftStrip: 'border-l-violet-400',
    },
};

  if (isCleanUi) {
    const travelMod = getTravelMod();

    if (!activeZone) {
      return (
        <div className="h-full flex flex-col bg-transparent text-[#f1f5f9] min-h-0">
          <div className="relative px-4 h-11 shrink-0 border-b border-[#324a73] bg-[#162238] flex justify-between items-center">
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-emerald-400/45 via-sky-300/15 to-transparent" />
            <div className="flex items-center gap-2.5">
              <span aria-hidden="true" className="w-1 h-4 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]" />
              <h2 className="text-sm font-semibold text-[#f8fafc] tracking-wide">区域导航</h2>
            </div>
            <span className="px-2 py-0.5 rounded-sm bg-[#223354] border border-[#354f7d] text-xs text-sky-300">选择前往区域</span>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 custom-scrollbar">
            <div className="grid grid-cols-2 gap-3">
              {(Object.keys(ZONE_CONFIG) as ZoneId[]).map(zoneKey => {
                const config = ZONE_CONFIG[zoneKey];
                const zTheme = CLEAN_ZONE_THEMES[zoneKey];
                const zoneLocs = locations.filter(l => l.zone === zoneKey);
                const presentCount = zoneLocs.reduce((acc, l) => acc + getCharactersAtLocation(l.id).length, 0);

                return (
                  <button
                    key={zoneKey}
                    type="button"
                    onClick={() => setActiveZone(zoneKey)}
                    className={`relative overflow-hidden text-left p-4 rounded-md border transition-all duration-200 flex flex-col gap-3 group ${zTheme.card}`}
                  >
                    <span aria-hidden="true" className="pointer-events-none absolute inset-0 hud-radar-bg opacity-65" />
                    <span aria-hidden="true" className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r ${zTheme.topLine}`} />
                    <span aria-hidden="true" className={`pointer-events-none absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 ${zTheme.corner} opacity-55 group-hover:opacity-100 transition-opacity`} />

                    <div className="relative z-10 flex items-center justify-between">
                      <div className={`w-9 h-9 rounded-md border flex items-center justify-center transition-colors ${zTheme.iconBox}`}>
                        {React.cloneElement(config.icon as React.ReactElement<{ className?: string }>, { className: 'w-5 h-5' })}
                      </div>
                      <svg className={`w-4 h-4 group-hover:translate-x-1 transition-all ${zTheme.arrow}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </div>
                    <div className="relative z-10">
                      <div className={`text-sm font-semibold tracking-wide transition-colors ${zTheme.title}`}>
                        {ZONE_NAMES[zoneKey]}
                      </div>
                      <div className={`text-xs mt-1 font-mono tabular-nums ${zTheme.meta}`}>
                        {zoneLocs.length} 个地点{presentCount > 0 ? ` · ${presentCount} 人在场` : ''}
                      </div>
                    </div>
                    <div className="relative z-10 pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-[#cbd5e1]/80">
                      <span>点击进入</span>
                      <span aria-hidden="true" className={`w-1.5 h-1.5 rotate-45 border-t border-r ${zTheme.corner}`} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    const filteredLocs = locations.filter(l => l.zone === activeZone);
    const activeZoneTheme = CLEAN_ZONE_THEMES[activeZone];
    return (
      <div className="h-full flex flex-col bg-transparent text-[#f1f5f9] min-h-0">
        <div className="relative px-4 h-11 shrink-0 border-b border-[#324a73] bg-[#162238] flex justify-between items-center gap-2">
          <span aria-hidden="true" className={`pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r ${activeZoneTheme.topLine}`} />
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setActiveZone(null)}
              className="px-2.5 py-1 rounded text-xs font-medium text-[#e2e8f0] hover:text-white bg-[#223354] hover:bg-[#2a3f66] border border-[#3a5482] transition-colors whitespace-nowrap shrink-0"
            >
              返回
            </button>
            <h2 className={`text-sm font-semibold truncate ${activeZoneTheme.title}`}>{ZONE_NAMES[activeZone]}</h2>
          </div>
          {travelMod > 0 && (
            <span className="px-2 py-0.5 rounded-sm bg-amber-500/15 border border-amber-400/40 text-xs text-amber-300 whitespace-nowrap shrink-0">
              天气影响 · 额外消耗 {travelMod} 体力
            </span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 custom-scrollbar">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {filteredLocs.map(loc => {
              const lockHint = lockedLocations[loc.id];
              const isLocked = lockHint !== undefined;
              const isOpen = !isLocked && isLocationOpen(loc);
              const presentCharacters = getCharactersAtLocation(loc.id);
              const totalCost = loc.travelStaminaCost + travelMod;

              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => isOpen && onLocationSelect(loc.id)}
                  disabled={!isOpen}
                  className={`relative overflow-hidden flex flex-col text-left p-3.5 rounded-md border transition-all duration-200 ${
                    isOpen
                      ? `bg-gradient-to-br from-[#243659] to-[#1c2b47] hover:from-[#2b4069] hover:to-[#223456] border-[#354f7d] border-l-2 ${activeZoneTheme.leftStrip} hover:border-sky-400/70 hover:shadow-[0_0_16px_rgba(56,189,248,0.14)] cursor-pointer group`
                      : 'bg-[#152036] border-[#293c5e] opacity-65 cursor-not-allowed'
                  }`}
                >
                  {isOpen && (
                    <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-2.5 h-2.5 border-t border-r border-sky-400/35 group-hover:border-sky-300/80 transition-colors" />
                  )}
                  <div className="flex items-baseline justify-between gap-2 mb-1.5">
                    <span className={`text-sm font-semibold truncate ${isOpen ? 'text-[#f8fafc] group-hover:text-sky-300' : 'text-[#8fa6c9]'}`}>
                      {loc.name}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded-sm text-[11px] shrink-0 font-mono tabular-nums border ${
                      isLocked
                        ? 'bg-slate-800/70 border-slate-600/50 text-slate-300'
                        : !isOpen
                          ? 'bg-rose-500/10 border-rose-400/35 text-rose-300'
                          : travelMod > 0
                            ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                            : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                    }`}>
                      {isLocked ? '未解锁' : !isOpen ? '未开放' : `消耗 ${totalCost} 体力`}
                    </span>
                  </div>

                  <p className="text-xs text-[#cbd5e1] leading-relaxed line-clamp-2 mb-2.5">
                    <RichText text={isLocked ? lockHint : loc.description} inline />
                  </p>

                  <div className="mt-auto pt-2 border-t border-[#2f456e] flex items-center justify-between gap-2 text-xs text-[#8fa6c9]">
                    <span className="font-mono tabular-nums flex items-center gap-1">
                      <svg className="w-3 h-3 opacity-75" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      {formatTime(loc.openHour)} - {formatTime(loc.closeHour)}
                    </span>
                    {presentCharacters.length > 0 && (
                      <span className="flex items-center gap-1.5 text-sky-200 truncate">
                        <span className="flex items-center -space-x-1 shrink-0">
                          {presentCharacters.slice(0, 3).map(c => (
                            <span key={c.id} className={`w-2 h-2 rounded-full ${c.themeColor} ring-1 ring-[#1b2944]`} />
                          ))}
                        </span>
                        <span className="truncate">{presentCharacters.map(c => c.name).join('、')}</span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // --- ZONE SELECTION VIEW ---
  if (!activeZone) {
    return (
      <div className={`h-full flex flex-col ${currentTheme.colors.bgMain} relative min-h-0 bg-tech-grid`}>
        <div className={`py-2 px-3 shrink-0 z-10 border-b flex justify-between items-center ${isRetro ? currentTheme.colors.borderMain : 'border-transparent'}`}>
             <div className="flex items-center gap-2">
                 <span className={`w-1.5 h-4 ${isRetro ? 'bg-cyan-500 shadow-[0_0_8px_rgba(34,211,238,0.8)] skew-x-[-15deg]' : `${currentTheme.colors.accentBg.replace('bg-', 'bg-')} shadow-[0_0_8px_rgba(8,145,178,0.5)] rounded-sm`}`}></span>
                 <h2 className={`text-base font-serif font-bold ${currentTheme.colors.textMain} tracking-wide`}>区域导航</h2>
             </div>
             <span className={`text-[9px] ${isRetro ? currentTheme.colors.textHighlight : currentTheme.colors.accentColor} font-mono opacity-80 tracking-widest`}>SECTOR_MAP</span>
        </div>
        
        <div className="flex-1 overflow-y-auto p-2 md:p-4 z-10 custom-scrollbar">
            <div className="grid grid-cols-2 gap-2 md:gap-4">
            {(Object.keys(ZONE_CONFIG) as ZoneId[]).map(zoneKey => {
                const config = ZONE_CONFIG[zoneKey];
                
                // Determine styling based on theme
                let cardClass = '';
                let iconWrapperClass = '';
                let textClass = '';
                let subTextClass = '';
                let iconColorClass = '';
                let style = {};

                if (isRetro) {
                    // Heavy Industry / Sci-Fi Look
                    cardClass = `${currentTheme.colors.bgPanel} border-0 hover:bg-[#374151] transition-colors relative group overflow-visible`;
                    iconWrapperClass = `${currentTheme.colors.bgPanelDim} border border-dashed ${currentTheme.colors.borderMain} group-hover:border-white/50 flex items-center justify-center`;
                    textClass = currentTheme.colors.textMain;
                    subTextClass = currentTheme.colors.textMuted;
                    iconColorClass = config.retroColor;
                    
                    // Chamfered Corners using Clip Path
                    style = { 
                        clipPath: 'polygon(20px 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%, 0 20px)',
                    };
                } else if (currentTheme.mode === 'dark') {
                    cardClass = 'bg-slate-800 border border-slate-700 hover:border-cyan-500/50 rounded-xl';
                    iconWrapperClass = 'bg-slate-700 text-slate-300';
                    textClass = 'text-slate-200 group-hover:text-cyan-400';
                    subTextClass = 'text-slate-500';
                    iconColorClass = '';
                } else {
                    cardClass = `${config.border} bg-white hover:shadow-lg border rounded-xl`;
                    iconWrapperClass = `bg-white/60 ${config.text}`;
                    textClass = `text-slate-800 group-hover:${config.text}`;
                    subTextClass = currentTheme.colors.textMuted;
                    iconColorClass = '';
                }
                
                return (
                    <button
                        key={zoneKey}
                        onClick={() => setActiveZone(zoneKey)}
                        className={`overflow-hidden text-left p-3 md:p-5 ${cardClass}`}
                        style={style}
                    >
                        {/* Sci-Fi Decorative Overlays for Retro */}
                        {isRetro && (
                            <>
                                {/* Corner Decorations - Colored by Zone Type */}
                                <div className={`absolute top-0 right-0 w-8 h-8 border-t-2 border-r-2 ${config.retroColor.replace('text-', 'border-')} opacity-50`}></div>
                                <div className={`absolute bottom-0 left-0 w-8 h-8 border-b-2 border-l-2 ${config.retroColor.replace('text-', 'border-')} opacity-50`}></div>
                                
                                {/* Background Grid Texture */}
                                <div className="absolute inset-0 opacity-5 bg-[radial-gradient(circle_at_center,#fff_1px,transparent_1px)] bg-[length:4px_4px]"></div>
                                
                                {/* Label Tag */}
                                <div className={`absolute top-2 left-2 text-[8px] font-mono ${config.retroColor} opacity-70 tracking-widest`}>ZONE_{zoneKey.substring(0,3)}</div>
                            </>
                        )}

                        {/* Standard Gradient Background (Fade) - Hide for Retro to keep industrial look */}
                        {!isRetro && (
                            <div className={`absolute inset-0 bg-gradient-to-br ${config.gradient} ${currentTheme.mode === 'dark' ? 'opacity-10' : 'opacity-50'} transition-opacity group-hover:opacity-80 rounded-xl`} />
                        )}
                        
                        <div className="relative z-10 flex flex-col h-full pl-1 md:pl-2">
                            <div className={`mb-2 p-1.5 w-9 h-9 md:w-12 md:h-12 md:mb-3 md:p-2 backdrop-blur-sm shadow-sm ${!isRetro ? 'rounded-lg' : ''} ${iconWrapperClass}`}
                                style={isRetro ? { clipPath: 'polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)' } : {}}
                            >
                                {isRetro ? 
                                    React.cloneElement(config.icon as React.ReactElement<{ className?: string }>, { className: `w-5 h-5 md:w-6 md:h-6 ${iconColorClass}` }) 
                                    : config.icon
                                }
                            </div>
                            <div className={`font-bold text-sm md:text-lg transition-colors ${textClass}`}>
                                {config.name}
                            </div>
                            <div className={`text-[9px] md:text-[10px] font-mono mt-0.5 md:mt-1 uppercase tracking-wider ${subTextClass}`}>
                                {config.subtitle}
                            </div>
                            
                            <div className={`mt-auto pt-2 md:pt-4 flex justify-end opacity-0 group-hover:opacity-100 transition-opacity duration-300 transform translate-x-2 group-hover:translate-x-0`}>
                                <svg className={`w-4 h-4 md:w-5 md:h-5 ${isRetro ? config.retroColor : config.text}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                            </div>
                        </div>
                    </button>
                );
            })}
            </div>
        </div>
      </div>
    );
  }

  // --- LOCATION LIST VIEW (GRID LAYOUT) ---
  const zoneConfig = ZONE_CONFIG[activeZone];
  const filteredLocs = locations.filter(l => l.zone === activeZone);
  const travelMod = getTravelMod();
  
  // Theme Overrides for List View
  let listBg = '';
  let headerClass = '';
  
  if (isRetro) {
      listBg = currentTheme.colors.bgMain;
      headerClass = `${currentTheme.colors.bgPanel} border-b ${currentTheme.colors.borderMain}`;
  } else if (currentTheme.mode === 'dark') {
      listBg = 'bg-slate-900';
      headerClass = 'from-slate-900 to-slate-800 border-b border-slate-700 bg-gradient-to-r';
  } else {
      listBg = 'bg-slate-50';
      headerClass = `bg-gradient-to-r ${zoneConfig.gradient} border-b ${zoneConfig.border}`;
  }

  return (
    <div className={`h-full flex flex-col overflow-hidden relative ${listBg} transition-colors duration-500`}>
      
      {/* Header - Themed per Zone - COMPACT */}
      <div className={`py-2 px-3 shrink-0 z-10 shadow-sm flex justify-between items-center relative overflow-hidden ${headerClass}`}>
         {/* Noise overlay for texture */}
         <div className="absolute inset-0 opacity-5 bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0IiBoZWlnaHQ9IjQiPgo8cmVjdCB3aWR0aD0iNCIgaGVpZ2h0PSI0IiBmaWxsPSIjZmZmIi8+CjxyZWN0IHdpZHRoPSIxIiBoZWlnaHQ9IjEiIGZpbGw9IiMwMDAiLz4KPC9zdmc+')]"></div>

         <div className="flex items-center gap-2 relative z-10">
            <button 
                onClick={() => setActiveZone(null)} 
                className={`p-1.5 transition-colors shadow-sm 
                    ${isRetro 
                        ? `${currentTheme.colors.bgPanelDim} border border-gray-600 hover:text-white text-gray-400` 
                        : currentTheme.mode === 'dark' 
                            ? 'bg-slate-800 hover:bg-slate-700 text-slate-400 rounded-full' 
                            : 'bg-white/50 hover:bg-white text-slate-500 rounded-full'
                    }`}
                style={isRetro ? { clipPath: 'polygon(20% 0, 100% 0, 80% 100%, 0% 100%)' } : {}}
            >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
            </button>
            <div className="flex items-baseline gap-2">
                <h2 className={`font-serif font-bold text-base leading-none ${isRetro ? currentTheme.colors.textMain : (currentTheme.mode === 'dark' ? 'text-slate-100' : zoneConfig.text)}`}>{zoneConfig.name}</h2>
                <span className={`text-[9px] font-mono tracking-wider uppercase ${isRetro ? zoneConfig.retroColor : currentTheme.colors.textMuted}`}>{zoneConfig.subtitle}</span>
            </div>
         </div>
         {travelMod > 0 && (
            <div className="text-[8px] font-bold text-orange-600 bg-orange-50 px-1.5 py-0.5 rounded border border-orange-200 animate-pulse relative z-10 whitespace-nowrap">
                ⚠️ 预警
            </div>
         )}
      </div>

      <div className="flex-1 overflow-y-auto p-2 md:p-4 z-10 custom-scrollbar">
        <div className="grid grid-cols-2 gap-2 md:gap-3">
            {filteredLocs.map(loc => {
              const lockHint = lockedLocations[loc.id];
              const isLocked = lockHint !== undefined;
              const isOpen = !isLocked && isLocationOpen(loc);
              const presentCharacters = getCharactersAtLocation(loc.id);
              
              // Extract accent color based on zone for the left border strip
              let accentColorClass = 'bg-slate-600';
              if (!isRetro) {
                  accentColorClass = activeZone === 'WHITE_CORE' ? 'bg-cyan-500' :
                                       activeZone === 'WARM_HEARTH' ? 'bg-amber-500' :
                                       activeZone === 'IRON_CAGE' ? 'bg-red-600' : 
                                       'bg-slate-600';
              } else {
                  // For Retro, use Zone Specific Color
                  const zoneColor = zoneConfig.retroColor.replace('text-', 'bg-');
                  accentColorClass = isOpen ? zoneColor : 'bg-[#374151]';
              }

              // Card styling
              let cardStyle = '';
              let retroOverlay = null;

              if (isOpen) {
                  cardStyle = isRetro 
                      ? `${currentTheme.colors.bgPanel} ${currentTheme.colors.borderMain} border hover:border-white/40 hover:shadow-[0_0_10px_rgba(255,255,255,0.05)]`
                      : `${currentTheme.colors.bgPanel} ${currentTheme.colors.borderMain} border rounded-lg hover:shadow-md hover:${currentTheme.colors.borderHighlight}`;
              } else {
                  cardStyle = isRetro
                      ? `${currentTheme.colors.bgPanelDim} border border-slate-700 opacity-60`
                      : `${currentTheme.colors.bgPanelDim} border ${currentTheme.colors.borderMain} rounded-lg opacity-60 grayscale`;
              }

              if (isRetro && isOpen) {
                  const lineColor = zoneConfig.retroColor.replace('text-', 'bg-'); // e.g. bg-cyan-400
                  retroOverlay = (
                      <>
                        <div className="absolute top-0 right-0 p-1 opacity-50">
                            <div className={`w-8 h-1 ${lineColor} opacity-50`}></div>
                        </div>
                        <div className="absolute bottom-1 right-1 text-[8px] font-mono text-[#52525b]">#{loc.id.substring(0,3)}</div>
                      </>
                  );
              }

              return (
                <button
                  key={loc.id}
                  onClick={() => isOpen && onLocationSelect(loc.id)}
                  disabled={!isOpen}
                  className={`
                    relative flex flex-col p-3 text-left transition-all duration-300 shadow-sm
                    ${cardStyle}
                    ${isOpen ? 'group cursor-pointer pl-4' : 'cursor-not-allowed'}
                    h-full
                  `}
                  style={isRetro ? { clipPath: 'polygon(0 0, 100% 0, 100% 90%, 90% 100%, 0 100%)' } : {}}
                >
                  {retroOverlay}
                  {/* Colored Accent Strip */}
                  {isOpen && <div className={`absolute left-0 top-0 bottom-0 w-1 ${accentColorClass} opacity-80 group-hover:opacity-100 transition-opacity`} />}

                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                        <div className={`text-sm font-bold font-serif truncate ${isOpen ? currentTheme.colors.textMain : currentTheme.colors.textMuted}`}>{loc.name}</div>
                        {/* Occupancy Dot */}
                        {presentCharacters.length > 0 && (
                             <div className="flex -space-x-1 shrink-0">
                                {presentCharacters.map(char => (
                                    <div key={char.id} title={char.name} className={`w-2 h-2 ${char.themeColor} ring-1 ring-white shadow-sm ${isRetro ? 'clip-path-triangle' : 'rounded-full'}`}></div>
                                ))}
                             </div>
                        )}
                    </div>
                  </div>
                  
                  <p className={`text-[10px] leading-snug mb-2 pr-1 line-clamp-2 ${currentTheme.colors.textMuted}`}><RichText text={loc.description} inline /></p>
                  
                  <div className={`flex flex-wrap items-center justify-between pt-1.5 w-full mt-auto border-t gap-1 ${currentTheme.colors.borderMain}`}>
                       <div className={`flex items-center gap-1 text-[9px] font-mono ${currentTheme.colors.textMuted}`}>
                           <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                           <span>{formatTime(loc.openHour)}-{formatTime(loc.closeHour)}</span>
                       </div>
                       
                       {isOpen && (
                           <div className="flex items-center gap-1">
                               <span className={`text-[8px] font-bold px-1.5 py-0.5 ${!isRetro && 'rounded-full'} ${currentTheme.colors.bgPanelDim} ${isRetro ? currentTheme.colors.textHighlight : currentTheme.colors.textMuted}`}>
                                   -{loc.travelStaminaCost + travelMod}SP
                               </span>
                           </div>
                       )}
                  </div>
                  
                  {isLocked && (
                      <div className={`absolute right-2 top-2 flex items-center gap-1 text-[8px] font-bold px-1.5 py-0.5 rounded border
                          ${isRetro ? 'text-purple-400 border-purple-500/50 bg-purple-500/10' : 'text-purple-600 border-purple-200 bg-purple-50'}`}
                          title={lockHint}>
                          🔒 未解锁
                      </div>
                  )}
                  {!isLocked && !isOpen && <div className={`absolute right-2 top-2 text-[8px] font-bold ${currentTheme.colors.textMuted} border ${currentTheme.colors.borderMain} px-1.5 py-0.5 rounded`}>关闭</div>}
                  {isLocked && (
                      <p className={`text-[9px] mt-1 italic ${isRetro ? 'text-purple-400/70' : 'text-purple-500/80'}`}>{lockHint}</p>
                  )}
                </button>
              );
            })}
        </div>
      </div>
    </div>
  );
};
