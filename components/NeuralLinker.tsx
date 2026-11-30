
import React, { useEffect, useState } from 'react';
import { Character, CharacterId, LinkerModule, PlayerStats, StatChange, ChatMessage, GameState, MissionsData } from '../types';
import type { TerminalMissionCounts } from '../engine/missions';
import { TowerProtocolScreen } from './screens/TowerProtocolScreen';
import { DatabaseScreen } from './screens/DatabaseScreen';
import { PrivateCommsScreen } from './screens/MentalSyncScreen';
import { ForumScreen } from './screens/ForumScreen';
import { useTheme } from '../contexts/ThemeContext';
import { isCleanUiTheme } from '../engine/uiTheme';
import { TacticalCorners, TowerCrestIcon } from './TacticalFrame';

interface NeuralLinkerProps {
  characters: Record<CharacterId, Character>;
  player: PlayerStats;
  gameState: GameState;
  missionsData: MissionsData;
  missionCounts: TerminalMissionCounts;
  onClaimMission: (missionId: string) => void;
  onMarkMissionsRead?: () => void;
  onClose: () => void;
  onStatChange: (changes: StatChange[], logText?: string) => void;
  onCharacterUpdate: (charId: CharacterId, updates: Partial<Character>) => void;
  onSendMessage: (characterId: CharacterId, playerMessage: string, characterResponse: string, nextState: string, changes: StatChange[]) => void;
  conversations: Partial<Record<CharacterId, ChatMessage[]>>;
  chatStates: Partial<Record<CharacterId, string>>;
  activeMissionId: string | null;
  onAcceptMission: (missionId: string) => void;
  onUpdateFlag: (flag: string, value: boolean) => void;
  flags: Record<string, boolean>;
  /** 未解锁角色（档案/通讯录中显示为"未知信号"，不可交互） */
  lockedIds?: CharacterId[];
  onOpenSaveLoad?: (mode: 'SAVE' | 'LOAD') => void;
  onSave?: () => void;
  onLogout?: () => void;
  initialModule?: LinkerModule;
}

type ThemeColor = 'cyan' | 'amber' | 'violet' | 'emerald';

const MODULES: { id: LinkerModule; name: string; subtitle: string; icon: React.ReactNode; world_view: string; theme: ThemeColor; disabled?: boolean }[] = [
    { 
        id: 'TOWER_PROTOCOL', 
        name: '终端', 
        subtitle: 'TERMINAL', 
        world_view: 'OFFICIAL_LINK',
        theme: 'cyan',
        icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>,
    },
    { 
        id: 'DATABASE', 
        name: '档案', 
        subtitle: 'DATABASE', 
        world_view: 'PERSONNEL_LOG',
        theme: 'amber',
        icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>,
    },
    { 
        id: 'MENTAL_SYNC', 
        name: '通讯', 
        subtitle: 'COMMS', 
        world_view: 'ENCRYPTED_CH',
        theme: 'violet',
        icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>,
    },
    { 
        id: 'FORUM', 
        name: '论坛', 
        subtitle: 'NET_ACCESS', 
        world_view: 'PUBLIC_NODE',
        theme: 'emerald',
        icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>,
    },
];

export const NeuralLinker: React.FC<NeuralLinkerProps> = ({ 
    characters, 
    player, 
    gameState,
    missionsData,
    missionCounts,
    onClaimMission,
    onMarkMissionsRead,
    onClose, 
    onStatChange, 
    onCharacterUpdate,
    onSendMessage,
    conversations,
    chatStates,
    activeMissionId,
    onAcceptMission,
    onOpenSaveLoad,
    lockedIds = [],
    initialModule = 'TOWER_PROTOCOL',
}) => {
  const [activeModule, setActiveModule] = useState<LinkerModule>(initialModule);
  const { currentTheme } = useTheme();
  const isRetro = currentTheme.id === 'RETRO_TERMINAL';
  const isCleanUi = isCleanUiTheme(currentTheme.id);

  useEffect(() => {
    setActiveModule(initialModule);
  }, [initialModule]);

  useEffect(() => {
    if (activeModule === 'TOWER_PROTOCOL') {
      onMarkMissionsRead?.();
    }
  }, [activeModule, onMarkMissionsRead]);

  const selectedModule = MODULES.find(m => m.id === activeModule)!;

  const renderTerminalBadge = () => {
    if (missionCounts.claimableCount > 0) {
      return (
        <span className="px-1.5 py-0.5 rounded-sm text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/50 tabular-nums">
          {missionCounts.claimableCount}
        </span>
      );
    }
    if (missionCounts.unreadCount > 0) {
      return <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />;
    }
    return null;
  };

  if (isCleanUi) {
    const cleanTabStyle: Record<ThemeColor, { active: string; icon: string }> = {
      cyan: {
        active: 'bg-sky-500/20 text-sky-200 border-sky-400/50 font-semibold',
        icon: 'text-sky-300',
      },
      amber: {
        active: 'bg-amber-500/20 text-amber-200 border-amber-400/50 font-semibold',
        icon: 'text-amber-300',
      },
      violet: {
        active: 'bg-violet-500/20 text-violet-200 border-violet-400/50 font-semibold',
        icon: 'text-violet-300',
      },
      emerald: {
        active: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50 font-semibold',
        icon: 'text-emerald-300',
      },
    };

    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center p-0 md:p-5 bg-[#091122]/80 backdrop-blur-sm animate-in fade-in duration-200">
        <div className="relative w-full h-full md:max-w-6xl md:h-[90vh] md:max-h-[820px] flex flex-col md:flex-row overflow-hidden bg-[#1b2944] border border-[#3a5482] md:rounded-lg shadow-[0_20px_50px_rgba(4,9,20,0.65)] text-[#f1f5f9] font-sans">
          <TacticalCorners tone="sky" />
          {/* Desktop Sidebar */}
          <aside className="hidden md:flex w-56 flex-col shrink-0 bg-[#162238] border-r border-[#324a73]">
            <div className="relative px-5 py-4 border-b border-[#324a73] hud-hatch">
              <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-sky-400/50 via-sky-300/15 to-transparent" />
              <div className="flex items-center gap-2">
                <TowerCrestIcon className="w-4 h-4 text-sky-400 drop-shadow-[0_0_6px_rgba(56,189,248,0.65)] shrink-0" />
                <h1 className="text-base font-bold text-[#f8fafc] tracking-wide">白塔终端</h1>
              </div>
              <p className="text-xs text-sky-300/90 mt-1 pl-6">功能面板</p>
            </div>

            <nav className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {MODULES.map(m => {
                const active = activeModule === m.id;
                const tabTone = cleanTabStyle[m.theme];
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => !m.disabled && setActiveModule(m.id)}
                    disabled={m.disabled}
                    className={`w-full px-3.5 py-2.5 rounded-md text-left flex items-center justify-between gap-2 transition-colors border ${
                      active
                        ? `${tabTone.active} border-l-2`
                        : 'text-[#cbd5e1] hover:bg-[#223354] hover:text-white border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span className={`shrink-0 ${active ? tabTone.icon : 'text-[#8fa6c9]'}`}>{m.icon}</span>
                      <span className="text-sm">{m.name}</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {m.id === 'TOWER_PROTOCOL' && renderTerminalBadge()}
                      {active && <span aria-hidden="true" className={`w-1.5 h-1.5 rotate-45 bg-current shrink-0 ${tabTone.icon}`} />}
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="p-3.5 border-t border-[#324a73]">
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2 px-3 rounded-md text-xs font-medium text-[#e2e8f0] hover:text-white bg-[#223354] hover:bg-[#2a3f66] border border-[#3a5482] transition-colors"
              >
                关闭
              </button>
            </div>
          </aside>

          {/* Main Content */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#1b2944]">
            <header className="relative px-5 h-14 border-b border-[#324a73] bg-[#162238] flex items-center justify-between shrink-0">
              <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-sky-400/45 via-sky-300/15 to-transparent" />
              <div className="flex items-center gap-2.5">
                <span className={cleanTabStyle[selectedModule.theme].icon}>{selectedModule.icon}</span>
                <h2 className="text-base font-bold text-[#f8fafc]">{selectedModule.name}</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭终端"
                className="px-3 py-1.5 rounded-md text-xs font-medium text-[#e2e8f0] hover:text-white bg-[#223354] hover:bg-[#2a3f66] border border-[#3a5482] transition-colors md:hidden"
              >
                关闭
              </button>
            </header>

            <main className="flex-1 overflow-y-auto relative custom-scrollbar min-h-0">
              {activeModule === 'TOWER_PROTOCOL' && (
                <TowerProtocolScreen
                  player={player}
                  gameState={gameState}
                  missionsData={missionsData}
                  activeMissionId={activeMissionId}
                  onAcceptMission={onAcceptMission}
                  onClaimMission={onClaimMission}
                  onOpenSaveLoad={onOpenSaveLoad}
                />
              )}
              {activeModule === 'DATABASE' && (
                <DatabaseScreen
                  characters={Object.values(characters).filter((c: Character) => c.id !== CharacterId.NONE)}
                  onCharacterUpdate={onCharacterUpdate}
                  lockedIds={lockedIds}
                />
              )}
              {activeModule === 'MENTAL_SYNC' && (
                <PrivateCommsScreen
                  characters={characters}
                  player={player}
                  onSendMessage={onSendMessage}
                  conversations={conversations}
                  chatStates={chatStates}
                  lockedIds={lockedIds}
                />
              )}
              {activeModule === 'FORUM' && <ForumScreen />}
            </main>

            {/* Mobile Bottom Nav */}
            <nav className="md:hidden flex justify-around items-center p-1.5 bg-[#162238] border-t border-[#324a73] shrink-0">
              {MODULES.map(m => {
                const active = activeModule === m.id;
                const tabTone = cleanTabStyle[m.theme];
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => !m.disabled && setActiveModule(m.id)}
                    className={`relative flex flex-col items-center justify-center py-2 px-3 rounded-md flex-1 transition-colors border ${
                      active ? tabTone.active : 'text-[#8fa6c9] border-transparent'
                    }`}
                  >
                    {m.icon}
                    <span className="text-xs font-medium mt-1">{m.name}</span>
                    {m.id === 'TOWER_PROTOCOL' && (missionCounts.claimableCount > 0 || missionCounts.unreadCount > 0) && (
                      <span className={`absolute top-1.5 right-3 w-2 h-2 rounded-full ${missionCounts.claimableCount > 0 ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </div>
    );
  }

  // --- STYLES CONFIG ---
  // Industrial / Military: Aggressive corners using polygon clip-path
  const chamferStyle = isRetro ? { clipPath: 'polygon(20px 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%, 0 20px)' } : {};

  const containerClass = isRetro 
      ? "bg-[#1e293b] border-2 border-[#F59E0B] shadow-none font-mono relative text-[#f1f5f9]"
      : "bg-slate-50 md:bg-white md:rounded-lg shadow-2xl border-slate-200 md:border backdrop-blur-xl";

  const sidebarClass = isRetro
      ? "bg-[#0f172a] border-r-2 border-[#1e293b]"
      : "bg-slate-50/50 border-r border-slate-200";

  const headerClass = isRetro
      ? "bg-[#0f172a] border-b-2 border-[#1e293b]"
      : "bg-white/50 backdrop-blur-md border-b border-slate-200";

  const contentClass = isRetro
      ? "bg-[#1e293b] relative text-gray-200"
      : "bg-slate-50 md:bg-white text-slate-800";

  const getNavItemClass = (m: typeof MODULES[0], active: boolean) => {
      if (isRetro) {
          if (active) return "bg-[#F59E0B] text-[#0f172a] font-bold shadow-[inset_0_0_10px_rgba(0,0,0,0.2)] skew-x-[-10deg]";
          return "text-gray-400 hover:text-[#F59E0B] hover:bg-[#1e293b] transition-none skew-x-[-10deg] border border-transparent hover:border-[#374151]";
      }
      // Standard Theme
      switch (m.theme) {
          case 'cyan': return active ? 'bg-cyan-50 border-r-4 border-cyan-500 text-cyan-900' : 'text-slate-500 hover:bg-slate-50 hover:text-cyan-600';
          case 'amber': return active ? 'bg-amber-50 border-r-4 border-amber-500 text-amber-900' : 'text-slate-500 hover:bg-slate-50 hover:text-amber-600';
          case 'violet': return active ? 'bg-violet-50 border-r-4 border-violet-500 text-violet-900' : 'text-slate-500 hover:bg-slate-50 hover:text-violet-600';
          case 'emerald': return active ? 'bg-emerald-50 border-r-4 border-emerald-500 text-emerald-900' : 'text-slate-500 hover:bg-slate-50 hover:text-emerald-600';
          default: return '';
      }
  };

  return (
    <div className={`fixed inset-0 z-[100] flex items-center justify-center p-0 md:p-4 animate-in fade-in duration-200 ${isRetro ? 'bg-slate-900/95' : 'bg-slate-900/40 md:bg-slate-900/60 md:backdrop-blur-sm'}`}>
      
      {/* RETRO: Technical Overlay Grid */}
      {isRetro && (
        <div className="absolute inset-0 pointer-events-none z-[110]">
             {/* Center Crosshair */}
             <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-12 h-12 border border-[#F59E0B]/30 flex items-center justify-center">
                 <div className="absolute top-0 left-0 w-2 h-2 border-t border-l border-[#F59E0B]"></div>
                 <div className="absolute top-0 right-0 w-2 h-2 border-t border-r border-[#F59E0B]"></div>
                 <div className="absolute bottom-0 left-0 w-2 h-2 border-b border-l border-[#F59E0B]"></div>
                 <div className="absolute bottom-0 right-0 w-2 h-2 border-b border-r border-[#F59E0B]"></div>
                 <div className="w-0.5 h-4 bg-[#F59E0B]/50"></div>
                 <div className="h-0.5 w-4 bg-[#F59E0B]/50 absolute"></div>
             </div>
             
             {/* Grid */}
             <div className="absolute inset-0 opacity-[0.05]" 
                style={{ 
                    backgroundImage: `linear-gradient(#F59E0B 1px, transparent 1px), linear-gradient(90deg, #F59E0B 1px, transparent 1px)`, 
                    backgroundSize: '50px 50px' 
                }}>
             </div>
             
             {/* Coordinates */}
             <div className="absolute bottom-4 left-4 font-mono text-[9px] text-[#F59E0B]/50 tracking-widest bg-[#0f172a] px-2 py-1 border border-[#F59E0B]/30">
                 COORDS: {Math.floor(Math.random()*100)}.{Math.floor(Math.random()*100)} / SECTOR_09
             </div>
        </div>
      )}

      <div 
        className={`w-full h-full md:max-w-6xl md:h-[90vh] md:max-h-[800px] flex flex-col md:flex-row overflow-hidden relative transition-all duration-300 ${containerClass}`}
        style={chamferStyle}
      >
        
        {/* RETRO: Corner Decors (Brackets) */}
        {isRetro && (
            <>
                <div className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-[#F59E0B] z-20"></div>
                <div className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-[#F59E0B] z-20"></div>
                <div className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-[#F59E0B] z-20"></div>
                <div className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-[#F59E0B] z-20"></div>
                
                {/* Tech Lines */}
                <div className="absolute top-4 left-12 right-12 h-[1px] bg-[#F59E0B]/30 z-20 flex justify-between">
                    <div className="w-2 h-2 bg-[#F59E0B] rotate-45 transform -translate-y-1"></div>
                    <div className="w-2 h-2 bg-[#F59E0B] rotate-45 transform -translate-y-1"></div>
                </div>
            </>
        )}

        {/* DESKTOP SIDEBAR */}
        <div className={`hidden md:flex w-64 flex-col shrink-0 relative z-30 ${sidebarClass}`}>
          <div className={`p-5 ${isRetro ? 'border-b border-[#1e293b] bg-[#0f172a]' : 'border-b border-slate-200'}`}>
            <h1 className={`text-base font-bold tracking-wide ${isRetro ? 'text-white font-mono uppercase tracking-[0.15em] flex items-center gap-2' : 'font-serif text-slate-800'}`}>
                {isRetro && <span className="w-3 h-3 bg-[#F59E0B] clip-path-triangle"></span>}
                {isRetro ? 'NEURAL_LINK' : '神经脉冲链接器'}
            </h1>
            <p className={`text-xs ${isRetro ? 'text-[#94A3B8] font-mono mt-1 tracking-widest' : 'text-slate-400 font-mono'}`}>
                {isRetro ? 'SYS_STATUS: ONLINE' : 'System Status: Online'}
            </p>
          </div>
          
          <div className="flex-1 overflow-y-auto py-4 px-2 space-y-2">
            {MODULES.map(m => (
              <button 
                key={m.id} 
                onClick={() => !m.disabled && setActiveModule(m.id)}
                disabled={m.disabled}
                className={`w-full px-5 py-4 text-left flex items-center gap-3 relative group
                    ${getNavItemClass(m, activeModule === m.id)}
                    ${m.disabled ? 'opacity-30 cursor-not-allowed' : ''}
                `}
              >
                <div className={`shrink-0 transform skew-x-[10deg] ${isRetro && activeModule === m.id ? 'text-[#0f172a]' : ''}`}>{m.icon}</div>
                <div className="transform skew-x-[10deg] flex-1 min-w-0">
                  <div className={`text-sm font-bold truncate ${isRetro ? 'font-mono uppercase tracking-wider' : ''}`}>{m.name}</div>
                  <div className={`text-[10px] font-mono tracking-tighter uppercase opacity-70 ${isRetro && activeModule === m.id ? 'text-[#0f172a]/80 font-bold' : ''}`}>{m.subtitle}</div>
                </div>
                {m.id === 'TOWER_PROTOCOL' && (missionCounts.claimableCount > 0 || missionCounts.unreadCount > 0) && (
                  <span className="transform skew-x-[10deg] shrink-0">{renderTerminalBadge()}</span>
                )}
              </button>
            ))}
          </div>

          <div className={`p-4 ${isRetro ? 'border-t border-[#1e293b] bg-[#0f172a]' : 'border-t border-slate-200'}`}>
            <button 
                onClick={onClose} 
                className={`w-full py-3 px-4 text-xs font-bold transition-colors uppercase tracking-wider flex items-center justify-center gap-2
                    ${isRetro 
                        ? 'bg-transparent border border-red-500/50 text-red-500 hover:bg-red-900/20 font-mono clip-path-trapezoid' 
                        : 'bg-white border border-slate-300 hover:bg-slate-50 text-slate-600 shadow-sm rounded-md'
                    }`}
                style={isRetro ? { clipPath: 'polygon(10% 0, 100% 0, 90% 100%, 0% 100%)' } : {}}
            >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                <span>{isRetro ? 'TERMINATE' : '断开连接'}</span>
            </button>
          </div>
        </div>

        {/* MAIN CONTENT AREA */}
        <div className={`flex-1 flex flex-col relative overflow-hidden h-full z-10 ${contentClass}`}>
          
          {/* HEADER */}
          <header className={`px-5 py-4 flex justify-between items-center shrink-0 z-10 ${headerClass}`}>
            <div className="flex items-center gap-3">
                <div className={`md:hidden ${isRetro ? 'text-[#F59E0B]' : ''}`}>
                    {selectedModule.icon}
                </div>
                <div>
                    <h2 className={`text-lg font-bold leading-tight ${isRetro ? 'text-white font-mono tracking-widest uppercase' : 'font-serif text-slate-800'}`}>
                        {selectedModule.name}
                    </h2>
                    <p className={`text-xs font-mono mt-0.5 ${isRetro ? 'text-[#94A3B8] tracking-wide' : 'text-slate-500'}`}>
                        {isRetro ? `// ${selectedModule.world_view}` : selectedModule.world_view}
                    </p>
                </div>
            </div>
            {isRetro && (
                 <div className="hidden md:flex flex-col items-end">
                     <div className="text-xs text-[#F59E0B] font-mono font-bold tracking-wider px-3 py-1 border border-[#F59E0B] bg-[#F59E0B]/10 clip-path-slant">SEC_LEVEL: 5</div>
                 </div>
            )}
            <button onClick={onClose} className={`md:hidden p-2 ${isRetro ? 'text-red-500' : 'text-slate-500 hover:text-slate-800'}`}>
                 <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </header>

          <main className={`flex-1 overflow-y-auto relative scroll-smooth custom-scrollbar`}>
            {activeModule === 'TOWER_PROTOCOL' && <TowerProtocolScreen 
              player={player}
              gameState={gameState}
              missionsData={missionsData}
              activeMissionId={activeMissionId}
              onAcceptMission={onAcceptMission}
              onClaimMission={onClaimMission}
              onOpenSaveLoad={onOpenSaveLoad}
            />}
            {activeModule === 'DATABASE' && <DatabaseScreen characters={Object.values(characters).filter((c: Character) => c.id !== CharacterId.NONE)} onCharacterUpdate={onCharacterUpdate} lockedIds={lockedIds} />}
            {activeModule === 'MENTAL_SYNC' && <PrivateCommsScreen
                characters={characters}
                player={player}
                onSendMessage={onSendMessage}
                conversations={conversations}
                chatStates={chatStates}
                lockedIds={lockedIds}
            />}
            {activeModule === 'FORUM' && <ForumScreen />}
          </main>
          
           {/* MOBILE BOTTOM NAV */}
           <div className={`md:hidden flex justify-around items-center p-1 shrink-0 safe-area-bottom pb-4 z-20 shadow-lg ${isRetro ? 'bg-[#0f172a] border-t-2 border-[#1e293b]' : 'bg-white border-t border-slate-200'}`}>
              {MODULES.map(m => (
                  <button
                    key={m.id}
                    onClick={() => !m.disabled && setActiveModule(m.id)}
                    disabled={m.disabled}
                    className={`flex flex-col items-center justify-center p-3 rounded-lg flex-1 transition-colors
                        ${activeModule === m.id ? (isRetro ? 'text-[#0f172a] bg-[#F59E0B] clip-path-trapezoid' : 'text-cyan-600') : (isRetro ? 'text-gray-500' : 'text-slate-400')}
                    `}
                    style={isRetro ? { clipPath: 'polygon(10% 0, 90% 0, 100% 100%, 0% 100%)' } : {}}
                  >
                      <div className={`p-1 rounded-full ${activeModule === m.id && !isRetro ? 'bg-white shadow-sm' : ''}`}>
                          {m.icon}
                      </div>
                      <span className="text-[10px] font-bold mt-1 font-mono">{m.name}</span>
                  </button>
              ))}
           </div>
        </div>
      </div>
    </div>
  );
};
