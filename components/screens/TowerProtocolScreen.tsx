
import React from 'react';
import { PlayerStats } from '../../types';
import { useTheme } from '../../contexts/ThemeContext';

interface TowerProtocolScreenProps {
  player: PlayerStats;
  activeMissionId: string | null;
  onAcceptMission: (missionId: string) => void;
  onOpenSaveLoad?: (mode: 'SAVE' | 'LOAD') => void;
}

const firstMission = {
  id: 'QUALIFICATION_CERTIFICATION',
  title: '向导资格认证',
  sender: '白塔中央AI',
  objective: '前往白塔大厅报到',
  deadline: '本日 18:00 前',
  details: '欢迎来到白塔，见习向导。你的临时身份凭证已激活。请在规定时限内，前往白塔大厅的中央终端报到，以完成你的初次精神量级评估并获取正式身份认证。逾期将被视为违规。白塔的秩序高于一切。'
};

export const TowerProtocolScreen: React.FC<TowerProtocolScreenProps> = ({ player, activeMissionId, onAcceptMission, onOpenSaveLoad }) => {
  const { currentTheme } = useTheme();
  const isRetro = currentTheme.id === 'RETRO_TERMINAL';
  const missionAccepted = activeMissionId === firstMission.id;

  // --- STYLES ---
  const containerClass = isRetro ? "text-[#f1f5f9] font-mono" : "text-slate-700 font-mono";
  
  const cardClass = isRetro 
    ? "bg-[#1e293b] border-r border-t border-b border-[#475569] p-6 relative overflow-hidden shadow-none border-l-[6px] border-l-[#F59E0B]" 
    : "bg-white p-5 rounded-lg border border-slate-200 shadow-sm";

  const labelClass = isRetro ? "text-[#F59E0B] uppercase font-bold tracking-widest text-xs" : "text-cyan-600 uppercase tracking-widest font-bold";
  
  const valueClass = isRetro ? "text-[#22d3ee] font-bold" : "text-cyan-600";
  const mutedClass = isRetro ? "text-[#94A3B8]" : "text-slate-500";
  const strongTextClass = isRetro ? "text-white tracking-wide" : "text-slate-800";
  const dividerClass = isRetro ? "border-[#334155]" : "border-slate-100";

  const btnPrimaryClass = isRetro
    ? "bg-[#F59E0B] text-[#0f172a] font-bold border-2 border-[#F59E0B] hover:bg-[#D97706] hover:border-[#D97706] rounded-none shadow-none uppercase tracking-wider"
    : "bg-cyan-600 hover:bg-cyan-500 text-white font-bold shadow-md rounded";
    
  const btnSecondaryClass = isRetro
    ? "bg-transparent border-2 border-[#22d3ee] text-[#22d3ee] hover:bg-[#22d3ee] hover:text-[#0f172a] rounded-none uppercase font-bold tracking-wider"
    : "bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 text-cyan-700 rounded";

  return (
    <div className={`h-full overflow-y-auto p-4 md:p-8 text-sm animate-in fade-in duration-500 ${containerClass}`}>
      <div className="flex flex-col md:flex-row gap-8">
        
        {/* Left Column: Directives (Main Content) */}
        <div className="flex-1 space-y-6">
          <div className={`flex items-center gap-3 border-b pb-3 ${isRetro ? 'border-[#334155]' : 'border-cyan-200'}`}>
               <span className={`w-3 h-3 ${isRetro ? 'bg-[#F59E0B] clip-path-triangle' : 'bg-cyan-500 animate-pulse rounded-sm'}`}></span>
               <h3 className={`${labelClass} text-sm`}>强制指令 (Mandatory)</h3>
          </div>
          
          <div className={`${cardClass} space-y-5`} style={isRetro ? { clipPath: 'polygon(0 0, 100% 0, 100% 90%, 95% 100%, 0 100%)' } : {}}>
            {isRetro && <div className="absolute top-0 right-0 w-8 h-8 border-t-2 border-r-2 border-[#F59E0B]"></div>}
            
            {!missionAccepted && (
              <div className={`${isRetro ? 'bg-red-900/20 border border-red-800 text-red-400' : 'bg-red-50 border-red-200 text-red-600'} p-3 rounded-none flex items-start gap-3`}>
                 <svg className="w-5 h-5 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856C18.92 19.62 20 18.257 20 16.5c0-1.576-.92-2.92-2.203-3.664a7.973 7.973 0 00.32-2.094C18.117 7.02 14.54 4 10.117 4 5.922 4 2.5 7.152 2.5 11.5c0 .647.098 1.272.28 1.864C1.58 14.072 1 15.228 1 16.5c0 1.743 1.08 3.12 2.78 3.5H3.75" /></svg>
                 <p className="text-sm font-bold tracking-wide">系统警告：检测到一项高优先级未处理指令。</p>
              </div>
            )}
            
            <div className="space-y-5">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-baseline gap-2">
                    <h4 className={`font-bold text-2xl ${isRetro ? 'text-white font-mono uppercase tracking-wide' : 'text-slate-800 font-serif'}`}>{firstMission.title}</h4>
                    <span className={`text-xs px-2 py-1 font-bold uppercase tracking-widest border ${missionAccepted ? (isRetro ? 'bg-[#0f172a] text-green-500 border-green-800' : 'bg-green-500/10 border-green-500/30 text-green-500 rounded-sm') : (isRetro ? 'bg-[#0f172a] text-[#F59E0B] border-[#F59E0B]' : 'bg-yellow-500/10 border-yellow-500/30 text-yellow-500 animate-pulse rounded-sm')}`}>
                      {missionAccepted ? '状态: 进行中' : '状态: 待处理'}
                    </span>
                </div>
                
                <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 text-sm p-4 border ${isRetro ? 'bg-[#0f172a] border-[#334155] text-gray-300' : 'bg-cyan-50 border-cyan-100 text-slate-600 rounded'}`}>
                    <p className="flex items-center"><span className={`w-28 font-bold ${isRetro ? 'text-[#22d3ee]' : 'text-cyan-700'}`}>发送方:</span> {firstMission.sender}</p>
                    <p className="flex items-center"><span className={`w-28 font-bold ${isRetro ? 'text-[#22d3ee]' : 'text-cyan-700'}`}>截止时间:</span> {firstMission.deadline}</p>
                    <p className="flex items-center col-span-1 md:col-span-2"><span className={`w-28 font-bold shrink-0 ${isRetro ? 'text-[#22d3ee]' : 'text-cyan-700'}`}>目标:</span> {firstMission.objective}</p>
                </div>

                <div className={`relative pl-6 border-l-4 ${isRetro ? 'border-[#F59E0B]' : 'border-cyan-200'}`}>
                    <p className={`text-base leading-8 ${isRetro ? 'text-gray-300 font-mono' : 'font-serif text-slate-700'} opacity-90`}>
                        {firstMission.details}
                    </p>
                </div>

                {!missionAccepted && (
                  <button 
                    onClick={() => onAcceptMission(firstMission.id)}
                    className={`w-full py-4 text-sm transition-all flex items-center justify-center gap-2 group ${btnPrimaryClass}`}
                    style={isRetro ? { clipPath: 'polygon(5% 0, 100% 0, 95% 100%, 0% 100%)' } : {}}
                  >
                    <span>确认接收指令</span>
                    <svg className="w-5 h-5 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
                  </button>
                )}
                 {missionAccepted && (
                  <button 
                    disabled
                    className={`w-full py-4 text-sm border cursor-not-allowed flex items-center justify-center gap-2 uppercase tracking-wider font-bold ${isRetro ? 'bg-transparent border-[#334155] text-gray-500 rounded-none' : 'bg-slate-100 text-slate-400 border-slate-200 rounded'}`}
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                    指令已归档至执行队列
                  </button>
                )}
            </div>
          </div>
        </div>

        {/* Right Column: Vitals & Logs (Sidebar Info) */}
        <div className="w-full md:w-80 space-y-8 shrink-0">
          
          {/* Vitals */}
          <div className="space-y-3">
              <h3 className={`${labelClass} border-b pb-2 ${isRetro ? 'border-[#334155]' : 'border-cyan-200'}`}>身体监测 (Vitals)</h3>
              <div className={`${cardClass} space-y-4 text-xs`} style={isRetro ? { clipPath: 'polygon(0 0, 100% 0, 100% 100%, 10% 100%, 0 90%)' } : {}}>
                  <div className={`flex justify-between items-center border-b pb-3 ${dividerClass}`}>
                      <span className={mutedClass}>受体ID</span>
                      <span className={`${strongTextClass} font-bold text-base`}>{player.name}</span>
                  </div>
                  <div className="space-y-3">
                      <div className="flex justify-between">
                          <span className={mutedClass}>疏导力</span>
                          <span className={valueClass}>{player.empathy}%</span>
                      </div>
                      <div className={`w-full h-2 rounded-full overflow-hidden ${isRetro ? 'bg-[#0f172a] rounded-none border border-[#334155]' : 'bg-slate-100'}`}><div className="bg-cyan-500 h-full" style={{width: `${player.empathy}%`}}></div></div>
                      
                      <div className="flex justify-between mt-1">
                          <span className={mutedClass}>屏障强度</span>
                          <span className={isRetro ? 'text-sky-400 font-bold' : 'text-sky-600'}>{player.shielding}%</span>
                      </div>
                      <div className={`w-full h-2 rounded-full overflow-hidden ${isRetro ? 'bg-[#0f172a] rounded-none border border-[#334155]' : 'bg-slate-100'}`}><div className="bg-sky-500 h-full" style={{width: `${player.shielding}%`}}></div></div>

                       <div className="flex justify-between mt-1">
                          <span className={mutedClass}>理智水平</span>
                          <span className={isRetro ? 'text-purple-400 font-bold' : 'text-purple-600'}>{player.sanity}%</span>
                      </div>
                      <div className={`w-full h-2 rounded-full overflow-hidden ${isRetro ? 'bg-[#0f172a] rounded-none border border-[#334155]' : 'bg-slate-100'}`}><div className="bg-purple-500 h-full" style={{width: `${player.sanity}%`}}></div></div>
                  </div>
                  <div className={`pt-3 mt-3 border-t flex items-center gap-2 ${dividerClass}`}>
                      {isRetro ? <div className="w-2 h-2 bg-green-500 rotate-45"></div> : <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>}
                      <span className="text-green-600 font-bold">系统运转正常</span>
                  </div>
              </div>
          </div>

           {/* System Functions (Save/Load Buttons) */}
           <div className="space-y-3">
                <h3 className={`${labelClass} border-b pb-2 ${isRetro ? 'border-[#334155]' : 'border-cyan-200'}`}>记忆操作 (Memory Ops)</h3>
                <div className="grid grid-cols-2 gap-3">
                    {onOpenSaveLoad && (
                        <>
                            <button 
                                onClick={() => onOpenSaveLoad('SAVE')}
                                className={`${btnSecondaryClass} text-xs py-3 flex flex-col items-center justify-center gap-1 transition-colors group`}
                                style={isRetro ? { clipPath: 'polygon(10% 0, 100% 0, 90% 100%, 0% 100%)' } : {}}
                            >
                                 <svg className="w-5 h-5 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" /></svg>
                                 <span>保存进度</span>
                            </button>
                            <button 
                                onClick={() => onOpenSaveLoad('LOAD')}
                                className={`${isRetro ? 'bg-[#1e293b] border-2 border-[#475569] text-gray-400 hover:text-white hover:border-white rounded-none uppercase font-bold tracking-wider' : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 rounded'} text-xs py-3 flex flex-col items-center justify-center gap-1 transition-colors group`}
                                style={isRetro ? { clipPath: 'polygon(10% 0, 100% 0, 90% 100%, 0% 100%)' } : {}}
                            >
                                 <svg className="w-5 h-5 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                                 <span>读取进度</span>
                            </button>
                        </>
                    )}
                </div>
           </div>

           {/* Logs */}
           <div className="space-y-3 flex-1 min-h-[180px]">
                <h3 className={`${labelClass} border-b pb-2 ${isRetro ? 'border-[#334155]' : 'border-cyan-200'}`}>系统日志 (Logs)</h3>
                <div className={`${isRetro ? 'bg-[#0f172a] border border-[#334155] text-green-500' : 'bg-white border-slate-200 text-slate-500'} p-4 rounded-none space-y-2 text-xs h-48 overflow-y-auto font-mono scrollbar-thin scrollbar-thumb-gray-600 scrollbar-track-transparent shadow-inner leading-relaxed`}>
                    <p className={`opacity-60 border-l-2 pl-2 ${isRetro ? 'border-gray-700 text-gray-500' : 'border-slate-300'}`}>System initialized...</p>
                    <p className={`border-l-2 pl-2 ${isRetro ? 'border-[#22d3ee] text-[#22d3ee]' : 'border-cyan-300'}`}><span className={isRetro ? 'text-white font-bold' : ''}>[08:00]</span> 连接握手成功。</p>
                    <p className={`border-l-2 pl-2 ${isRetro ? 'border-[#22d3ee] text-[#22d3ee]' : 'border-cyan-300'}`}><span className={isRetro ? 'text-white font-bold' : ''}>[08:00]</span> 认证向导权限 (临时)...<span className="text-green-500 font-bold ml-1">OK</span></p>
                    <p className={`border-l-2 pl-2 ${isRetro ? 'border-[#F59E0B] text-[#F59E0B] bg-[#F59E0B]/5' : 'border-yellow-300 bg-yellow-50'}`}><span className={isRetro ? 'text-white font-bold' : ''}>[08:01]</span> <span className={isRetro ? 'text-[#F59E0B] font-bold' : 'text-yellow-600'}>⚠️ 接收到强制指令包 (ID: 001)</span></p>
                    {missionAccepted && (
                         <p className={`border-l-2 pl-2 animate-in slide-in-from-left-2 ${isRetro ? 'border-green-500 text-green-500' : 'border-green-300'}`}><span className={isRetro ? 'text-white font-bold' : ''}>[NOW]</span> <span className="font-bold">指令已确认。任务计时开始。</span></p>
                    )}
                </div>
            </div>
        </div>
      </div>
    </div>
  );
};
