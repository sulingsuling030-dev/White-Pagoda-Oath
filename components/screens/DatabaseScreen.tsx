
import React, { useState } from 'react';
import { Character, CharacterId } from '../../types';
import { useTheme } from '../../contexts/ThemeContext';
import { RichText } from '../RichText';
import { charStatLabel } from '../../content/labels';
import { clampMeterPercent, getCharCoreSpecs, getCharPsycheSpecs, isCleanUiTheme } from '../../engine/uiTheme';
import { TacticalSectionDivider } from '../TacticalFrame';

interface StatBarProps {
    label: string;
    value: number;
    max?: number;
    color: string;
    isRetro: boolean;
}

const StatBar: React.FC<StatBarProps> = ({ label, value, max = 100, color, isRetro }) => {
    const percentage = (value / max) * 100;
    return (
        <div className="text-xs">
            <div className="flex justify-between items-baseline mb-1">
                <span className={`origin-left ${isRetro ? 'text-gray-400 font-mono uppercase tracking-wider text-[10px]' : 'text-slate-500 text-xs scale-90'}`}>{label}</span>
                <span className={`font-mono font-bold ${isRetro ? 'text-[#F59E0B]' : 'text-slate-800'}`}>{value}</span>
            </div>
            <div className={`w-full h-1.5 ${isRetro ? 'bg-[#0f172a] border border-[#334155] rounded-none' : 'bg-slate-100 rounded-full'}`}>
                <div className={`h-full ${isRetro ? 'rounded-none' : 'rounded-full'} ${color}`} style={{ width: `${percentage}%` }}></div>
            </div>
        </div>
    );
};

/** 档案条目字段显示名（对应 CharacterProfile 的 key） */
const PROFILE_ENTRY_LABELS: Record<string, string> = {
    age: '年龄',
    height: '身高',
    birthday: '生日',
    likes: '喜欢',
    dislikes: '厌恶',
    quote: '代表台词',
    background: '背景经历',
    secret: '隐藏信息',
};

const getStatColor = (value: number) => {
    if (value > 60) return 'bg-green-500';
    if (value > 30) return 'bg-yellow-500';
    return 'bg-red-500';
};

// --- SUB-COMPONENT: CHARACTER CARD (GRID ITEM) ---
const CharacterCard: React.FC<{ char: Character; onClick: () => void; isRetro: boolean }> = ({ char, onClick, isRetro }) => {
    // Retro: Slate-800 base, Slate-600 border, Hover Orange
    const cardClass = isRetro 
        ? "bg-[#1e293b] border border-[#475569] hover:border-[#F59E0B] hover:bg-[#334155] rounded-none" 
        : "bg-white border border-slate-200 hover:border-amber-400 hover:shadow-lg rounded-xl";
    
    return (
        <button 
            onClick={onClick}
            className={`group relative flex flex-col items-center p-5 transition-all duration-300 hover:-translate-y-1 overflow-hidden ${cardClass}`}
            style={isRetro ? { clipPath: 'polygon(20px 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%, 0 20px)' } : {}}
        >
            {/* Background Decoration */}
            <div className={`absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity ${isRetro ? 'bg-[#F59E0B]/5' : 'bg-gradient-to-b from-transparent to-amber-50/50'}`} />
            
            {/* Rank Badge */}
            <div className="absolute top-2 right-2 flex flex-col items-end gap-1">
                <span className={`text-[10px] font-bold px-1.5 rounded-sm border ${isRetro ? 'bg-[#0f172a] text-[#F59E0B] border-[#F59E0B] font-mono clip-path-slant' : (char.rank === 'S' ? 'bg-yellow-50 text-yellow-600 border-yellow-200' : 'bg-slate-100 text-slate-500 border-slate-200')}`}>
                    {char.rank}
                </span>
            </div>

            {/* Avatar */}
            <div className="relative mb-4 mt-2">
                <div className={`w-16 h-16 md:w-20 md:h-20 rounded-full flex items-center justify-center text-white text-2xl font-bold ${char.themeColor} ring-4 ${isRetro ? 'ring-[#0f172a] rounded-none' : 'ring-white rounded-full shadow-md'} group-hover:scale-105 transition-transform duration-300`}
                     style={isRetro ? { clipPath: 'polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)' } : {}}
                >
                    {char.id === CharacterId.ZERO ? 'Ø' : char.name.charAt(0)}
                </div>
                {/* Status Indicator */}
                <div className={`absolute bottom-0 right-0 w-4 h-4 border-2 ${isRetro ? 'border-[#1e293b] rounded-none rotate-45' : 'border-white rounded-full'} ${char.pollution < 50 ? 'bg-green-500' : 'bg-red-500'}`} />
            </div>

            {/* Text Info */}
            <div className="text-center relative z-10 w-full">
                <h3 className={`text-lg font-bold transition-colors truncate ${isRetro ? 'text-white group-hover:text-[#F59E0B] font-mono tracking-wide' : 'text-slate-800 group-hover:text-amber-700 font-serif'}`}>{char.name}</h3>
                <div className="flex items-center justify-center gap-2 mt-2 opacity-90 group-hover:opacity-100">
                    <span className={`text-[10px] uppercase font-mono px-2 py-0.5 rounded-sm font-bold ${isRetro ? 'bg-[#0f172a] text-gray-300 border border-[#334155]' : 'bg-slate-100 text-slate-500'}`}>{char.class}</span>
                </div>
                <div className={`mt-4 pt-3 border-t w-full flex justify-between items-center px-2 ${isRetro ? 'border-[#334155]' : 'border-slate-100'}`}>
                    <span className={`text-[10px] font-mono font-bold ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>AFFECTION</span>
                    <span className={`text-sm font-mono font-bold ${isRetro ? 'text-[#22d3ee]' : 'text-amber-600'}`}>{char.craving}%</span>
                </div>
            </div>
        </button>
    );
};

// --- SUB-COMPONENT: LOCKED CHARACTER CARD (未解锁角色的剪影占位) ---
const LockedCharacterCard: React.FC<{ isRetro: boolean }> = ({ isRetro }) => {
    const cardClass = isRetro
        ? "bg-[#0f172a] border border-dashed border-[#334155] rounded-none"
        : "bg-slate-50 border border-dashed border-slate-300 rounded-xl";
    return (
        <div className={`relative flex flex-col items-center justify-center p-5 min-h-[220px] cursor-not-allowed select-none ${cardClass}`}
             style={isRetro ? { clipPath: 'polygon(20px 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%, 0 20px)' } : {}}>
            <div className={`w-16 h-16 md:w-20 md:h-20 rounded-full flex items-center justify-center mb-4 ${isRetro ? 'bg-[#1e293b] text-gray-600' : 'bg-slate-200 text-slate-400'}`}>
                <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            </div>
            <h3 className={`text-lg font-bold tracking-widest ${isRetro ? 'text-gray-600 font-mono' : 'text-slate-400 font-serif'}`}>未知信号</h3>
            <span className={`text-[10px] font-mono mt-2 px-2 py-0.5 rounded-sm border ${isRetro ? 'text-gray-600 border-[#334155]' : 'text-slate-400 border-slate-200 bg-white'}`}>UNKNOWN // 未建档</span>
        </div>
    );
};

// --- SUB-COMPONENT: DETAIL VIEW ---
interface CharacterProfileProps {
    char: Character;
    onCharacterUpdate: (charId: CharacterId, updates: Partial<Character>) => void;
    onBack: () => void;
    isRetro: boolean;
}

const CharacterProfile: React.FC<CharacterProfileProps> = ({ char, onCharacterUpdate, onBack, isRetro }) => {
    // Retro Style Overrides
    const bgClass = isRetro ? "bg-[#1e293b]" : "bg-amber-50/30";
    const headerBg = isRetro ? "bg-[#1e293b] border-b border-[#334155]" : "bg-white/80 backdrop-blur-md border-b border-amber-200/50";
    const cardBg = isRetro ? "bg-[#0f172a] border border-[#334155]" : "bg-white border border-slate-200 shadow-sm";
    const textMain = isRetro ? "text-white font-mono tracking-wide" : "text-slate-800 font-serif";
    const textSub = isRetro ? "text-gray-400 font-mono" : "text-slate-500";
    const tagClass = isRetro ? "bg-[#334155] border border-[#475569] text-[#F59E0B] font-bold" : "bg-amber-50 border border-amber-200 text-amber-700";

    return (
        <div className={`h-full flex flex-col animate-in slide-in-from-right-8 duration-300 w-full ${bgClass}`}>
             {/* Navigation Header */}
             <div className={`flex items-center gap-4 p-4 sticky top-0 z-20 shrink-0 ${headerBg}`}>
                <button 
                    onClick={onBack} 
                    className={`p-2 -ml-2 rounded-full transition-colors flex items-center gap-2 group ${isRetro ? 'text-gray-400 hover:text-white hover:bg-[#334155] rounded-none clip-path-slant' : 'text-slate-500 hover:text-amber-800 hover:bg-amber-50'}`}
                >
                     <svg className="w-5 h-5 group-hover:-translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                     <span className="text-sm font-bold">返回 (BACK)</span>
                </button>
                <div className={`h-4 w-px mx-2 opacity-30 ${isRetro ? 'bg-gray-600' : 'bg-slate-300'}`}></div>
                <span className={`text-sm uppercase tracking-widest font-bold ${textSub}`}>{isRetro ? `FILE_ID_${char.id}` : `Confidential File // ${char.id}`}</span>
             </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar">
                <div className="max-w-4xl mx-auto p-4 md:p-8 space-y-8">
                    {/* Header Section */}
                    <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
                         <div className={`w-20 h-20 md:w-24 md:h-24 flex items-center justify-center text-white text-4xl font-bold ${char.themeColor} shrink-0 ring-4 ${isRetro ? 'ring-[#0f172a] rounded-none' : 'ring-white shadow-xl rounded-full'} relative overflow-hidden`}
                              style={isRetro ? { clipPath: 'polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)' } : {}}
                         >
                            <div className="absolute inset-0 bg-gradient-to-tr from-black/20 to-transparent pointer-events-none"></div>
                            {char.id === CharacterId.ZERO ? 'Ø' : char.name.charAt(0)}
                        </div>
                        <div className="flex-1">
                            <h3 className={`text-3xl md:text-4xl font-bold mb-3 ${textMain}`}>{char.name}</h3>
                            <div className="flex flex-wrap gap-2 text-xs font-mono">
                                <span className={`px-2 py-1 rounded-sm ${tagClass}`}>{char.class}</span>
                                <span className={`px-2 py-1 rounded-sm ${tagClass}`}>等级 {char.rank}</span>
                                <span className={`px-2 py-1 rounded-sm ${tagClass}`}>{char.affiliation}</span>
                            </div>
                            <p className={`mt-3 text-sm italic ${textSub}`}>&quot;<RichText text={char.description} inline />&quot;</p>
                        </div>
                        <div className={`${cardBg} p-4 rounded-lg min-w-[140px] text-center`}>
                            <p className={`text-[10px] font-mono uppercase mb-1 font-bold tracking-wider ${isRetro ? 'text-[#F59E0B]' : 'text-amber-600'}`}>好感 (Affection)</p>
                            <p className={`text-3xl font-mono font-bold tracking-tighter ${textMain}`}>{char.craving}<span className="text-sm opacity-50 ml-1">%</span></p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Core Mechanics */}
                        <div className={`${cardBg} p-6 rounded-none space-y-6`} style={isRetro ? { clipPath: 'polygon(0 0, 100% 0, 100% 90%, 90% 100%, 0 100%)' } : {}}>
                            <h4 className={`text-xs font-bold uppercase tracking-widest flex items-center gap-2 ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                                <span className="w-2 h-2 bg-amber-500 rounded-sm"></span>
                                {isRetro ? 'CORE_METRICS' : '核心数据 (Core Metrics)'}
                            </h4>
                            <div className="space-y-5">
                                <StatBar label="侵蚀度" value={char.pollution} color={getStatColor(char.pollution)} isRetro={isRetro} />
                                <StatBar label="心防" value={char.shielding} color="bg-sky-500" isRetro={isRetro} />
                            </div>
                        </div>

                        {/* Psyche Model */}
                        <div className={`${cardBg} p-6 rounded-none space-y-6`} style={isRetro ? { clipPath: 'polygon(0 0, 100% 0, 100% 90%, 90% 100%, 0 100%)' } : {}}>
                            <h4 className={`text-xs font-bold uppercase tracking-widest flex items-center gap-2 ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                                <span className="w-2 h-2 bg-purple-500 rounded-sm"></span>
                                {isRetro ? 'PSYCHE_MODEL' : '心理模型 (Psyche)'}
                            </h4>
                            <div className="grid grid-cols-2 gap-x-8 gap-y-5">
                                <StatBar label="固执度" value={char.paranoia} color="bg-indigo-500" isRetro={isRetro} />
                                <StatBar label="戾气" value={char.brutality} color="bg-red-500" isRetro={isRetro} />
                                <StatBar label="好感" value={char.craving} color="bg-pink-500" isRetro={isRetro} />
                            </div>
                        </div>
                    </div>

                    {/* Quantum Beast */}
                    <div className={`${isRetro ? 'bg-[#0f172a] border-[#334155]' : 'bg-gradient-to-r from-slate-100 to-white border-slate-200'} border rounded-xl p-6 relative overflow-hidden shadow-sm`}
                         style={isRetro ? { clipPath: 'polygon(20px 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%, 0 20px)' } : {}}
                    >
                         <div className="absolute top-0 right-0 p-4 opacity-5 text-current pointer-events-none">
                             <svg className="w-32 h-32" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z"/></svg>
                         </div>
                         <div className="relative z-10 flex items-center gap-6">
                            <div className={`w-16 h-16 flex items-center justify-center shrink-0 shadow-sm ${isRetro ? 'bg-[#1e293b] border border-[#334155] rounded-sm' : 'bg-white border border-slate-200 rounded-lg'}`}
                                 style={isRetro ? { clipPath: 'polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)' } : {}}
                            >
                                <svg className={`w-8 h-8 ${isRetro ? 'text-[#F59E0B]' : 'text-amber-600'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
                            </div>
                            <div>
                                <h4 className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mb-1">Quantum Beast / 精神体</h4>
                                <h3 className={`text-2xl ${isRetro ? 'text-white font-mono' : 'text-slate-800 font-serif'}`}>{char.quantumBeast.name}</h3>
                                <p className={`text-sm ${textSub} mt-1`}><RichText text={char.quantumBeast.description} inline /> <span className="opacity-30 mx-2">|</span> Status: <span className="text-green-500 font-bold">{char.quantumBeast.status}</span></p>
                            </div>
                         </div>
                    </div>

                    {/* Profile Entries（由可视化开发编辑器维护，未填写则不显示） */}
                    {char.profile && Object.entries(char.profile).some(([, v]) => v && String(v).trim()) && (
                        <div className={`${cardBg} p-6 rounded-lg space-y-4`}>
                            <h4 className={`text-xs font-bold uppercase tracking-widest flex items-center gap-2 ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                                <span className="w-2 h-2 bg-emerald-500 rounded-sm"></span>
                                档案条目 (Profile Entries)
                            </h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {(Object.entries(char.profile) as [string, string][])
                                    .filter(([, v]) => v && String(v).trim())
                                    .map(([key, value]) => (
                                        <div key={key} className="border-l-2 pl-3"
                                             style={{ borderColor: isRetro ? '#F59E0B' : '#fbbf24' }}>
                                            <div className="text-[10px] font-mono uppercase tracking-wider opacity-60">
                                                {PROFILE_ENTRY_LABELS[key] ?? key}
                                            </div>
                                            <div className={`text-sm mt-1 whitespace-pre-wrap ${isRetro ? 'text-gray-200 font-mono' : 'font-serif text-slate-800'}`}>
                                                <RichText text={value} inline />
                                            </div>
                                        </div>
                                    ))}
                            </div>
                        </div>
                    )}

                    {/* Notes Area */}
                    <div className="space-y-3 pb-8">
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">
                            {isRetro ? 'NOTES_LOG' : '观察记录 / Notes'}
                        </label>
                        <textarea 
                            className={`w-full p-5 text-sm resize-none focus:outline-none transition-colors leading-relaxed shadow-inner border ${isRetro ? 'bg-[#0f172a] border-[#334155] text-gray-300 focus:border-[#F59E0B] font-mono rounded-none' : 'bg-white border-slate-300 text-slate-700 font-serif focus:border-amber-500 rounded-xl'}`}
                            placeholder="输入备注..."
                            value={char.notes || ''}
                            onChange={(e) => onCharacterUpdate(char.id, { notes: e.target.value })}
                            style={{ height: '160px' }}
                        />
                    </div>
                </div>
            </div>
        </div>
    )
}

const CleanCharacterProfile: React.FC<{
    char: Character;
    onCharacterUpdate: (charId: CharacterId, updates: Partial<Character>) => void;
    onBack: () => void;
}> = ({ char, onCharacterUpdate, onBack }) => {
    const coreSpecs = getCharCoreSpecs(char);
    const psycheSpecs = getCharPsycheSpecs(char);
    const hexClip = { clipPath: 'polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)' };

    return (
        <div className="h-full flex flex-col w-full bg-[#1e293b] text-[#F1F5F9] font-sans">
            <div className="flex items-center gap-3 px-5 h-13 border-b border-[#334155] bg-[#0f172a] shrink-0">
                <button
                    type="button"
                    onClick={onBack}
                    className="px-3 py-1.5 rounded-none text-xs font-semibold bg-[#1e293b] hover:bg-[#263345] text-[#E2E8F0] hover:text-[#F59E0B] border border-[#475569] hover:border-[#F59E0B]/70 transition-colors"
                >
                    返回
                </button>
                <span className="text-sm font-bold text-[#F8FAFC]">人员档案 · <span className="text-[#F59E0B]">{char.name}</span></span>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar">
                <div className="max-w-4xl mx-auto p-5 md:p-7 space-y-6">
                    {/* 顶部名片 */}
                    <div className="relative overflow-hidden rounded-none bg-[#0f172a] hud-hatch border border-[#334155] border-l-[4px] border-l-[#F59E0B] p-5 flex flex-col sm:flex-row sm:items-center gap-5">
                        <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-[#F59E0B]/70" />
                        <div
                            className={`w-16 h-16 flex items-center justify-center text-white text-2xl font-bold shrink-0 shadow-md ${char.themeColor}`}
                            style={hexClip}
                        >
                            {char.id === CharacterId.ZERO ? 'Ø' : char.name.charAt(0)}
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-baseline gap-2.5">
                                <h3 className="text-2xl font-bold text-[#F8FAFC]">{char.name}</h3>
                                <span className="px-2 py-0.5 rounded-none bg-[#1e293b] border border-[#F59E0B]/50 text-xs font-semibold text-[#F59E0B]">
                                    {char.class} · {char.rank}级 · {char.affiliation}
                                </span>
                            </div>
                            <p className="mt-2 text-sm text-[#CBD5E1]">
                                <RichText text={char.description} inline />
                            </p>
                        </div>
                        <div className="rounded-none bg-[#1e293b] border border-[#F59E0B]/60 px-4 py-3 text-center shrink-0">
                            <div className="text-xs font-bold text-[#F59E0B]">{charStatLabel('craving')}</div>
                            <div className="text-2xl font-mono tabular-nums font-bold text-[#22d3ee] mt-0.5">{char.craving}</div>
                        </div>
                    </div>

                    {/* 数值区 */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div className="rounded-none bg-[#0f172a] border border-[#334155] p-5 space-y-4">
                            <TacticalSectionDivider label="核心状态" tone="amber" />
                            <div className="space-y-3.5">
                                {coreSpecs.map(s => (
                                    <div key={s.key}>
                                        <div className="flex items-baseline justify-between text-xs mb-1">
                                            <span className="text-[#CBD5E1]">{s.label}</span>
                                            <span className="font-mono tabular-nums font-bold text-[#F59E0B]">{s.value}</span>
                                        </div>
                                        <div className="relative h-2.5 w-full rounded-none bg-[#161e2b] border border-[#334155] overflow-hidden p-[1px]">
                                            <div
                                                className={`h-full rounded-none ${s.tone === 'ROSE' ? 'bg-[#fb7185]' : s.tone === 'AMBER' ? 'bg-[#F59E0B]' : s.tone === 'EMERALD' ? 'bg-[#34d399]' : 'bg-[#22d3ee]'}`}
                                                style={{ width: `${clampMeterPercent(s.value, s.max)}%` }}
                                            />
                                            <span aria-hidden="true" className="pointer-events-none absolute inset-0 hud-bar-ticks" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="rounded-none bg-[#0f172a] border border-[#334155] p-5 space-y-4">
                            <TacticalSectionDivider label="关系与倾向" tone="violet" />
                            <div className="space-y-3.5">
                                {psycheSpecs.map(s => (
                                    <div key={s.key}>
                                        <div className="flex items-baseline justify-between text-xs mb-1">
                                            <span className="text-[#CBD5E1]">{s.label}</span>
                                            <span className="font-mono tabular-nums font-bold text-[#F59E0B]">{s.value}</span>
                                        </div>
                                        <div className="relative h-2.5 w-full rounded-none bg-[#161e2b] border border-[#334155] overflow-hidden p-[1px]">
                                            <div
                                                className={`h-full rounded-none ${s.tone === 'INDIGO' ? 'bg-[#818cf8]' : s.tone === 'ROSE' ? 'bg-[#fb7185]' : 'bg-[#F59E0B]'}`}
                                                style={{ width: `${clampMeterPercent(s.value, s.max)}%` }}
                                            />
                                            <span aria-hidden="true" className="pointer-events-none absolute inset-0 hud-bar-ticks" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* 精神体 */}
                    <div className="relative overflow-hidden rounded-none bg-[#0f172a] border border-[#334155] border-l-[3px] border-l-[#F59E0B] p-5 flex items-center gap-4">
                        <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t border-r border-[#F59E0B]/55" />
                        <div
                            className="w-12 h-12 bg-[#1e293b] border border-[#475569] flex items-center justify-center text-[#F59E0B] shrink-0"
                            style={hexClip}
                        >
                            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
                        </div>
                        <div className="min-w-0">
                            <div className="text-xs text-[#22d3ee]">精神体 · 状态：{char.quantumBeast.status}</div>
                            <div className="text-lg font-bold text-[#F8FAFC] mt-0.5">{char.quantumBeast.name}</div>
                            <p className="text-sm text-[#CBD5E1] mt-1"><RichText text={char.quantumBeast.description} inline /></p>
                        </div>
                    </div>

                    {/* 档案条目 */}
                    {char.profile && Object.entries(char.profile).some(([, v]) => v && String(v).trim()) && (
                        <div className="rounded-none bg-[#0f172a] border border-[#334155] p-5 space-y-4">
                            <TacticalSectionDivider label="档案条目" tone="amber" />
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {(Object.entries(char.profile) as [string, string][])
                                    .filter(([, v]) => v && String(v).trim())
                                    .map(([key, value]) => (
                                        <div key={key} className="rounded-none bg-[#1e293b] border border-[#334155] border-l-2 border-l-[#F59E0B] p-3">
                                            <div className="text-xs text-[#94A3B8]">{PROFILE_ENTRY_LABELS[key] ?? key}</div>
                                            <div className="text-sm text-[#F8FAFC] mt-1 whitespace-pre-wrap">
                                                <RichText text={value} inline />
                                            </div>
                                        </div>
                                    ))}
                            </div>
                        </div>
                    )}

                    {/* 观察记录 */}
                    <div className="space-y-2 pb-4">
                        <label className="text-xs font-bold text-[#94A3B8] block">观察记录</label>
                        <textarea
                            className="w-full h-36 p-4 rounded-none bg-[#0f172a] border border-[#334155] focus:border-[#F59E0B] text-sm text-[#F8FAFC] leading-relaxed focus:outline-none resize-none"
                            placeholder="输入备注..."
                            value={char.notes || ''}
                            onChange={(e) => onCharacterUpdate(char.id, { notes: e.target.value })}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};

// --- MAIN SCREEN COMPONENT ---
interface DatabaseScreenProps {
    characters: Character[];
    onCharacterUpdate: (charId: CharacterId, updates: Partial<Character>) => void;
    /** 未解锁角色：显示为"未知信号"剪影，不可查看 */
    lockedIds?: CharacterId[];
}

export const DatabaseScreen: React.FC<DatabaseScreenProps> = ({ characters, onCharacterUpdate, lockedIds = [] }) => {
    const [selectedId, setSelectedId] = useState<CharacterId | null>(null);
    const { currentTheme } = useTheme();
    const isRetro = currentTheme.id === 'RETRO_TERMINAL';
    const isCleanUi = isCleanUiTheme(currentTheme.id);

    const selectedCharacter = characters.find(c => c.id === selectedId);

    if (isCleanUi) {
        if (selectedCharacter) {
            return (
                <CleanCharacterProfile
                    char={selectedCharacter}
                    onCharacterUpdate={onCharacterUpdate}
                    onBack={() => setSelectedId(null)}
                />
            );
        }

        const unlockedCount = characters.filter(c => !lockedIds.includes(c.id)).length;
        const hexClip = { clipPath: 'polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)' };
        return (
            <div className="h-full flex flex-col bg-[#1e293b] text-[#F1F5F9] font-sans overflow-hidden">
                <div className="px-5 py-4 border-b border-[#334155] bg-[#0f172a] flex items-baseline justify-between shrink-0">
                    <h2 className="text-base font-bold text-[#F59E0B]">人员档案库</h2>
                    <span className="text-xs font-mono tabular-nums text-[#22d3ee]">
                        已收录 {unlockedCount} / {characters.length}
                    </span>
                </div>

                <div className="flex-1 overflow-y-auto p-5 custom-scrollbar">
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                        {characters.map(char =>
                            lockedIds.includes(char.id) ? (
                                <div
                                    key={char.id}
                                    className="rounded-none bg-[#0f172a] border border-dashed border-[#334155] p-5 flex flex-col items-center justify-center min-h-[200px] opacity-65 select-none"
                                >
                                    <div
                                        className="w-14 h-14 bg-[#1e293b] text-[#64748B] flex items-center justify-center text-lg font-bold mb-3"
                                        style={hexClip}
                                    >
                                        ?
                                    </div>
                                    <div className="text-sm font-semibold text-[#94A3B8]">未知信号</div>
                                    <div className="text-xs text-[#64748B] mt-1">尚未建档</div>
                                </div>
                            ) : (
                                <button
                                    key={char.id}
                                    type="button"
                                    onClick={() => setSelectedId(char.id)}
                                    className="relative overflow-hidden rounded-none bg-[#0f172a] hover:bg-[#243244] border border-[#475569] hover:border-[#F59E0B] p-5 flex flex-col items-center text-center transition-all group"
                                >
                                    <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t border-r border-[#F59E0B]/45 group-hover:border-[#F59E0B] transition-colors" />
                                    <div
                                        className={`w-14 h-14 flex items-center justify-center text-white text-xl font-bold mb-3 shadow-md ${char.themeColor}`}
                                        style={hexClip}
                                    >
                                        {char.id === CharacterId.ZERO ? 'Ø' : char.name.charAt(0)}
                                    </div>
                                    <div className="text-base font-bold text-[#F8FAFC] group-hover:text-[#F59E0B] transition-colors truncate w-full">
                                        {char.name}
                                    </div>
                                    <div className="text-xs text-[#CBD5E1] mt-1 flex items-center justify-center gap-1.5">
                                        <span>{char.class}</span>
                                        <span aria-hidden="true">·</span>
                                        <span className={char.rank === 'S' ? 'text-[#F59E0B] font-bold' : 'text-[#22d3ee] font-semibold'}>
                                            {char.rank}级
                                        </span>
                                    </div>
                                    <div className="mt-4 pt-3 border-t border-dashed border-[#334155] w-full flex items-baseline justify-between text-xs">
                                        <span className="text-[#94A3B8]">{charStatLabel('craving')}</span>
                                        <span className="font-mono tabular-nums font-bold text-[#22d3ee]">{char.craving}</span>
                                    </div>
                                </button>
                            )
                        )}
                    </div>
                </div>
            </div>
        );
    }

    if (selectedCharacter) {
        return (
            <CharacterProfile 
                char={selectedCharacter} 
                onCharacterUpdate={onCharacterUpdate}
                onBack={() => setSelectedId(null)}
                isRetro={isRetro}
            />
        );
    }

    return (
        <div className={`h-full flex flex-col relative overflow-hidden ${isRetro ? 'bg-[#1e293b]' : 'bg-amber-50/20 md:bg-transparent'}`}>
             {/* Header */}
             <div className={`p-5 md:p-6 shrink-0 backdrop-blur-sm ${isRetro ? 'border-b border-[#334155] bg-[#0f172a]' : 'border-b border-amber-200/50 bg-white/50'}`}>
                <h2 className={`text-xl font-bold tracking-wide ${isRetro ? 'text-[#F59E0B] font-mono uppercase' : 'font-serif text-slate-800'}`}>
                    {isRetro ? 'PERSONNEL_DB' : '人员档案库'} <span className={`font-mono text-xs ml-2 ${isRetro ? 'text-[#22d3ee]' : 'text-amber-600'}`}>DATABASE_V2</span>
                </h2>
                <p className={`text-xs mt-1.5 font-mono ${isRetro ? 'text-gray-400' : 'text-slate-500'}`}>
                    档案数: {characters.length} // 权限: S-CLASS
                </p>
             </div>
             
             {/* Grid Content */}
             <div className="flex-1 overflow-y-auto p-4 md:p-8 custom-scrollbar">
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6 pb-8">
                    {characters.map(char => (
                        lockedIds.includes(char.id)
                            ? <LockedCharacterCard key={char.id} isRetro={isRetro} />
                            : <CharacterCard
                                key={char.id}
                                char={char}
                                onClick={() => setSelectedId(char.id)}
                                isRetro={isRetro}
                            />
                    ))}
                    
                    {/* Placeholder for "Add" visual */}
                    <div className={`border-2 border-dashed rounded-xl flex flex-col items-center justify-center p-4 min-h-[220px] opacity-40 hover:opacity-80 transition-opacity cursor-pointer ${isRetro ? 'border-[#475569] bg-[#0f172a] rounded-none clip-path-chamfer' : 'border-amber-200/50 bg-white/50'}`}
                         style={isRetro ? { clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)' } : {}}
                    >
                        <svg className={`w-8 h-8 mb-3 ${isRetro ? 'text-[#555]' : 'text-amber-300'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                        <span className={`text-xs font-mono font-bold tracking-widest ${isRetro ? 'text-[#555]' : 'text-amber-400'}`}>加密槽位 (LOCKED)</span>
                    </div>
                </div>
            </div>
        </div>
    );
};
