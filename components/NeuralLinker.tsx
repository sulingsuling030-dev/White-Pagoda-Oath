
import React, { useState } from 'react';
import { Character, CharacterId, LinkerModule, PlayerStats, StatChange, ChatMessage } from '../types';
import { TowerProtocolScreen } from './screens/TowerProtocolScreen';
import { DatabaseScreen } from './screens/DatabaseScreen';
import { PrivateCommsScreen } from './screens/MentalSyncScreen';
import { ForumScreen } from './screens/ForumScreen';
import { useTheme } from '../contexts/ThemeContext';

interface NeuralLinkerProps {
  characters: Record<CharacterId, Character>;
  player: PlayerStats;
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
    onClose, 
    onStatChange, 
    onCharacterUpdate,
    onSendMessage,
    conversations,
    chatStates,
    activeMissionId,
    onAcceptMission,
    onOpenSaveLoad,
    lockedIds = []
}) => {
  const [activeModule, setActiveModule] = useState<LinkerModule>('TOWER_PROTOCOL');
  const { currentTheme } = useTheme();
  const isRetro = currentTheme.id === 'RETRO_TERMINAL';
  
  const selectedModule = MODULES.find(m => m.id === activeModule)!;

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
                <div className="transform skew-x-[10deg]">
                  <div className={`text-sm font-bold truncate ${isRetro ? 'font-mono uppercase tracking-wider' : ''}`}>{m.name}</div>
                  <div className={`text-[10px] font-mono tracking-tighter uppercase opacity-70 ${isRetro && activeModule === m.id ? 'text-[#0f172a]/80 font-bold' : ''}`}>{m.subtitle}</div>
                </div>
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
              activeMissionId={activeMissionId}
              onAcceptMission={onAcceptMission}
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
