
import React from 'react';
import { GameEvent, Character } from '../types';
import { useTheme } from '../contexts/ThemeContext';
import { RichText } from './RichText';
import { isCleanUiTheme } from '../engine/uiTheme';
import { TacticalCorners, TacticalSectionDivider } from './TacticalFrame';

interface EventModalProps {
  event: GameEvent;
  character?: Character;
  onChoice: (index: number) => void;
}

export const EventModal: React.FC<EventModalProps> = ({ event, character, onChoice }) => {
  const { currentTheme } = useTheme();
  const isRetro = currentTheme.id === 'RETRO_TERMINAL';
  const isCleanUi = isCleanUiTheme(currentTheme.id);

  if (isCleanUi) {
    return (
      <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-[#091122]/80 backdrop-blur-sm animate-in fade-in duration-200">
        <div className="relative bg-[#1b2944] border border-[#3a5482] rounded-md shadow-[0_20px_50px_rgba(4,9,20,0.65)] max-w-2xl w-full flex flex-col max-h-[85vh] overflow-hidden text-[#f1f5f9]">
          <TacticalCorners tone="sky" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-sky-400/80 to-transparent z-20" />

          <div className="relative shrink-0 bg-[#162238] hud-hatch border-b border-[#324a73] px-6 py-5">
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-sky-400/50 via-indigo-400/25 to-transparent" />
            <div className="flex items-center gap-2 text-xs font-medium text-sky-300 mb-1.5">
              <span aria-hidden="true" className="w-1.5 h-1.5 rotate-45 bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.8)]" />
              <span>剧情事件</span>
            </div>
            <h2 className="text-2xl font-serif font-semibold tracking-wide text-[#f8fafc] leading-snug">
              <RichText text={event.title} inline />
            </h2>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5 bg-[#1b2944] custom-scrollbar">
            {character && character.id !== 'NONE' && (
              <div className="relative overflow-hidden flex items-center gap-3 mb-5 p-3 rounded-md bg-gradient-to-r from-[#162238] to-[#1c2b47] border border-[#324a73] border-l-2 border-l-amber-400 max-w-sm">
                <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-2.5 h-2.5 border-t border-r border-amber-300/45" />
                <div className={`w-9 h-9 rounded-md flex items-center justify-center text-white text-sm font-bold shrink-0 ring-1 ring-white/20 ${character.themeColor}`}>
                  {character.name.charAt(0)}
                </div>
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="font-semibold text-sm text-[#f8fafc]">{character.name}</span>
                    <span className="px-1.5 py-0.5 rounded-sm bg-amber-500/15 border border-amber-400/35 text-[11px] text-amber-200">{character.class}</span>
                  </div>
                </div>
              </div>
            )}

            <div className="max-w-none pl-3 border-l border-[#2d436b]">
              <RichText
                text={event.narrative}
                inline={false}
                paragraphClassName="mb-4 last:mb-0 leading-8 text-[15px] font-serif text-[#e2e8f0]"
              />
            </div>
          </div>

          <div className="px-6 py-4 border-t border-[#324a73] bg-[#162238] shrink-0 flex flex-col gap-2.5">
            <TacticalSectionDivider label="选择行动" tone="sky" />
            {event.choices.map((choice, idx) => (
              <button
                key={idx}
                onClick={() => onChoice(idx)}
                className="relative overflow-hidden w-full text-left p-3 rounded-md bg-gradient-to-r from-[#233557] to-[#1c2b47] border border-[#3a5482] border-l-2 border-l-sky-400/75 hover:border-sky-400 hover:from-[#2b426b] hover:to-[#223456] hover:shadow-[0_0_16px_rgba(56,189,248,0.16)] transition-all group"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="block font-medium text-sm text-[#f8fafc] group-hover:text-sky-300 transition-colors">
                      <span className="mr-2 px-1.5 py-0.5 rounded-sm bg-sky-500/15 border border-sky-400/35 text-xs font-mono tabular-nums text-sky-300">
                        0{idx + 1}
                      </span>
                      <RichText text={choice.text} inline />
                    </span>
                    {choice.effectDescription && (
                      <span className="block text-xs text-emerald-300 pl-9 mt-0.5">
                        <RichText text={choice.effectDescription} inline />
                      </span>
                    )}
                  </div>
                  <svg className="w-4 h-4 text-sky-300/60 group-hover:text-sky-300 group-hover:translate-x-0.5 transition-all shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Styles
  const overlayClass = isRetro ? "bg-black/90 backdrop-blur-md" : "bg-slate-900/80 backdrop-blur-sm";
  const modalClass = isRetro 
    ? "bg-[#0f172a] border-2 border-[#334155] shadow-[0_0_30px_rgba(0,0,0,0.5)] max-w-2xl w-full flex flex-col max-h-[85vh] overflow-hidden relative"
    : "bg-[#f8fafc] border-2 border-slate-200 rounded-sm shadow-2xl max-w-2xl w-full flex flex-col max-h-[85vh] overflow-hidden relative";

  const headerClass = isRetro 
    ? "bg-[#1e293b] border-b border-[#334155] p-6 text-gray-100" 
    : "bg-white border-b border-slate-100 p-8 text-slate-900";

  const contentBg = isRetro ? "bg-[#0f172a] text-gray-300" : "bg-[#f8fafc] text-slate-700";
  
  const choiceBtnClass = isRetro
    ? "bg-[#1e293b] border border-[#334155] hover:border-[#F59E0B] hover:text-[#F59E0B] hover:bg-[#252e3e] text-gray-300 font-mono rounded-none group"
    : "bg-slate-50 hover:bg-slate-800 border border-slate-200 hover:border-slate-800 text-slate-900 hover:text-white rounded-sm group";

  return (
    <div className={`fixed inset-0 z-[130] flex items-center justify-center p-4 animate-in fade-in duration-300 ${overlayClass}`}>
      <div className={modalClass} style={isRetro ? { clipPath: 'polygon(20px 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%, 0 20px)' } : {}}>
        
        {/* Decorative Top Accent for Retro */}
        {isRetro ? (
            <>
                <div className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-[#F59E0B]"></div>
                <div className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-[#F59E0B]"></div>
            </>
        ) : (
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-slate-300 via-slate-400 to-slate-300" />
        )}

        {/* Header */}
        <div className={`shrink-0 flex justify-between items-start ${headerClass}`}>
             <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2 mb-1">
                    <span className={`px-1.5 py-0.5 text-[10px] font-mono tracking-widest uppercase rounded-sm ${isRetro ? 'bg-[#F59E0B] text-black font-bold' : 'bg-slate-800 text-white'}`}>
                        {isRetro ? '突发事件 (INCOMING_EVENT)' : '事件记录 (EVENT LOG)'}
                    </span>
                    <span className={`w-16 h-[1px] ${isRetro ? 'bg-[#334155]' : 'bg-slate-300'}`}></span>
                </div>
                <h2 className={`text-3xl font-bold tracking-wide leading-tight ${isRetro ? 'font-mono uppercase text-white' : 'font-serif'}`}>
                    <RichText text={event.title} inline />
                </h2>
            </div>
             <div className="hidden sm:block text-right">
                <div className={`text-[10px] font-mono ${isRetro ? 'text-[#22d3ee]' : 'text-slate-400'}`}>ID: {event.id}</div>
            </div>
        </div>

        {/* Content */}
        <div className={`flex-1 overflow-y-auto px-8 py-6 ${contentBg} custom-scrollbar`}>
            
            {/* Character Badge */}
            {character && character.id !== 'NONE' && (
                <div className={`flex items-center gap-4 mb-6 p-3 border shadow-sm max-w-sm ${isRetro ? 'bg-[#1e293b] border-[#334155] rounded-none' : 'bg-white border-slate-200 rounded-sm'}`}>
                     <div className={`w-10 h-10 flex items-center justify-center text-white text-lg font-bold shadow-md ${character.themeColor} ${isRetro ? 'rounded-none ring-1 ring-white/20' : 'rounded-full'}`}>
                         {character.name.charAt(0)}
                     </div>
                     <div className="flex flex-col">
                         <div className="flex items-baseline gap-2">
                            <span className={`font-bold text-base ${isRetro ? 'text-white font-mono' : 'text-slate-800'}`}>{character.name}</span>
                            <span className={`text-[10px] uppercase tracking-wider font-bold border px-1 rounded ${isRetro ? 'text-[#F59E0B] border-[#F59E0B]' : 'text-slate-400 border-slate-200'}`}>{character.class}</span>
                         </div>
                     </div>
                </div>
            )}

            <div className="prose prose-slate max-w-none">
                <RichText
                    text={event.narrative}
                    inline={false}
                    paragraphClassName={`mb-4 leading-8 text-[1.05rem] ${isRetro ? 'font-mono text-gray-300 text-sm' : 'font-serif text-slate-700'}`}
                />
            </div>
            
            <div className="mt-8 flex justify-center">
                <span className={`text-xl tracking-[1em] ${isRetro ? 'text-[#334155]' : 'text-slate-300'}`}>***</span>
            </div>
        </div>

        {/* Choices */}
        <div className={`px-6 py-4 border-t shrink-0 flex flex-col gap-2 ${isRetro ? 'bg-[#0f172a] border-[#334155]' : 'bg-white border-slate-200 shadow-[0_-10px_40px_-15px_rgba(0,0,0,0.1)]'}`}>
            <h3 className={`text-[10px] font-bold uppercase tracking-widest mb-0.5 pl-1 ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>响应选项 (Response Options)</h3>
            {event.choices.map((choice, idx) => (
                <button
                    key={idx}
                    onClick={() => onChoice(idx)}
                    className={`w-full text-left p-3 transition-all duration-200 relative overflow-hidden ${choiceBtnClass}`}
                >
                    <div className="relative z-10 flex flex-col gap-0.5">
                        <span className={`block font-bold text-base transition-colors ${isRetro ? 'group-hover:text-[#F59E0B]' : 'group-hover:text-white'}`}>
                            <span className={`mr-2 text-xs font-mono font-normal ${isRetro ? 'text-[#22d3ee]' : 'text-slate-400 group-hover:text-slate-500'}`}>0{idx + 1}.</span>
                            <RichText text={choice.text} inline />
                        </span>
                        {choice.effectDescription && (
                            <span className={`block text-xs font-medium pl-7 transition-colors flex items-center gap-1 ${isRetro ? 'text-gray-500 group-hover:text-[#F59E0B]' : 'text-cyan-700 group-hover:text-cyan-300'}`}>
                                <svg className="w-2.5 h-2.5 opacity-70 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" /></svg>
                                <RichText text={choice.effectDescription} inline />
                            </span>
                        )}
                    </div>
                </button>
            ))}
        </div>
      </div>
    </div>
  );
};
