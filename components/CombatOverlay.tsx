// ============================================================
// components/CombatOverlay.tsx — 精神域疏导战 · 覆盖层
//
// 【本文件的自我约束】
//   1. 回合结算**一律调 engine/combat.ts 的 stepCombat**，这里一个公式都没有
//      （架构 §4.8-h 点名过的坑：UI 里另抄一份公式 = 两份实现必然漂移）
//   2. CombatState 只活在这个组件的 useState 里 —— 不入 GameState、不进存档。
//      结算由 App 调 applyCombatResult 一次性落账（B2 裁定 A′）
//   3. 门槛不在这里判：App 用 engine/combatEntry.ts 的 gateCombatFromChoice
//      判完才把 setup/ctx 送进来，本组件只负责「已经能打了，打吧」
//   4. ⚠️ 术语：角色 shielding = 「心防」，玩家 shielding = 「屏障」。
//      界面上禁止裸写 shielding，也禁止用「屏障」指角色那条
// ============================================================

import React, { useRef, useState } from 'react';
import type {
    CombatCommand, CombatEncounter, CombatOutcome,
    CombatLoseReason, CombatRewards, CombatState, Character,
} from '../types';
import type { CombatSetup, CombatContext } from '../engine/combat';
import { useTheme } from '../contexts/ThemeContext';
import { RichText } from './RichText';
import { charStatLabel, playerStatLabel } from '../content/labels';
import { isCleanUiTheme } from '../engine/uiTheme';
import { TacticalCorners } from './TacticalFrame';
import {
    createCombat, stepCombat, tierOf, sootheAmount, pacifyAmount, damageOf, guardRecoverOf,
} from '../engine/combat';

// ---------------------------------------------------------------
// 对外：战斗结束回传
// ---------------------------------------------------------------

export interface CombatFinishPayload {
    /** 终局快照（App 拿它去 resolveCombat + applyCombatResult） */
    cs: CombatState;
    /** 进场时的玩家理智 —— 用于结算文案里的「理智 X → Y」 */
    startSanity: number;
    /** 实际用了几回合（超时败按回合上限记） */
    rounds: number;
}

interface CombatOverlayProps {
    encounter: CombatEncounter;
    character: Character;
    setup: CombatSetup;
    ctx: CombatContext;
    onFinish: (payload: CombatFinishPayload) => void;
}

// ---------------------------------------------------------------
// 四个指令
// ---------------------------------------------------------------

const COMMANDS: { cmd: CombatCommand; label: string; hint: string }[] = [
    { cmd: 'SOOTHE', label: '疏导', hint: '压低侵蚀度（主力输出）' },
    { cmd: 'GUARD', label: '屏障', hint: '本回合减伤并回复少量理智' },
    { cmd: 'PACIFY', label: '安抚', hint: '剥一层心防，之后疏导更痛' },
    { cmd: 'RETREAT', label: '撤退', hint: '进度作废，已付出的代价不返还' },
];

/** 指令 → 本回合的「做了什么」短语。数字一律取自 combat.ts 的导出函数 */
const describeCommand = (cmd: CombatCommand, before: CombatState, ctx: CombatContext): string => {
    if (cmd === 'SOOTHE') return `疏导 −${sootheAmount(ctx, before.shielding)}`;
    if (cmd === 'PACIFY') return `安抚 心防 −${ctx.g.pacifyShieldCut}、侵蚀 −${pacifyAmount(ctx)}`;
    if (cmd === 'GUARD') {
        const d = damageOf(ctx, true);
        return `屏障 承伤 ${d}、回复 ${guardRecoverOf(ctx, d)}`;
    }
    return '撤退';
};

export const CombatOverlay: React.FC<CombatOverlayProps> = ({
    encounter, character, setup, ctx, onFinish,
}) => {
    const { currentTheme } = useTheme();
    const isRetro = currentTheme.id === 'RETRO_TERMINAL';
    const isCleanUi = isCleanUiTheme(currentTheme.id);

    const [cs, setCs] = useState<CombatState>(() => createCombat(setup));
    const [feed, setFeed] = useState<string[]>([]);
    // 进场理智只取一次：战斗中它只能降，出口那次写回要拿它做对比
    const startSanity = useRef(setup.sanity).current;

    // 判档一律走 engine 的 tierOf（它内部先 sort 再 find）。
    // 这里曾经自己写过一份 find —— 与 engine 两份实现，tiers 顺序一乱
    // 界面档位标签就会和实际取用的回涨档对不上。
    const tier = tierOf(cs.pollution, ctx.tiers);

    const runCommand = (cmd: CombatCommand) => {
        if (cs.outcome !== null) return;
        const before = cs;
        const next = stepCombat(cs, ctx, cmd);
        setCs(next);
        setFeed(prev => [...prev,
            `第 ${before.round} 回合 · ${describeCommand(cmd, before, ctx)}`
            + ` —— 侵蚀度 ${before.pollution} → ${next.pollution}，理智 ${before.sanity} → ${next.sanity}`]);
        if (next.outcome !== null) {
            onFinish({
                cs: next,
                startSanity,
                rounds: Math.min(next.round, ctx.g.roundLimit),
            });
        }
    };

    const barClass = isCleanUi
        ? 'bg-[#0f172a] border border-[#475569] rounded-none'
        : isRetro ? 'bg-[#1e293b] border border-[#334155]' : 'bg-slate-100 border border-slate-200';
    const btnBase = isCleanUi
        ? 'bg-[#1e293b] border border-[#475569] border-l-[3px] border-l-[#F59E0B]/80 hover:border-[#F59E0B] hover:bg-[#243244] hover:text-[#F59E0B] text-[#F1F5F9] rounded-none'
        : isRetro
          ? 'bg-[#1e293b] border border-[#334155] hover:border-[#F59E0B] hover:text-[#F59E0B] text-gray-300 font-mono rounded-none'
          : 'bg-white border border-slate-200 hover:border-slate-800 hover:bg-slate-800 hover:text-white text-slate-800 rounded-sm';

    return (
        <div className={`fixed inset-0 z-[140] flex items-center justify-center p-4 animate-in fade-in duration-200 ${isRetro || isCleanUi ? 'bg-black/80 backdrop-blur-sm' : 'bg-slate-950/75 backdrop-blur-sm'}`}>
            <div className={`${isCleanUi ? 'bg-[#1e293b] border-2 border-[#F59E0B]/85 rounded-none text-[#F1F5F9]' : isRetro ? 'bg-[#0f172a] border-2 border-[#334155] text-gray-100' : 'bg-[#f8fafc] border-2 border-slate-200 text-slate-900'} shadow-[0_24px_60px_rgba(0,0,0,0.75)] max-w-4xl w-full flex flex-col max-h-[92vh] overflow-hidden relative`}
                style={isRetro ? { clipPath: 'polygon(20px 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%, 0 20px)' } : {}}>
                {isCleanUi && <TacticalCorners tone="amber" />}

                {/* Header */}
                <div className={`shrink-0 p-6 ${isCleanUi ? 'bg-[#0f172a] hud-hatch border-b border-[#334155]' : isRetro ? 'bg-[#1e293b] border-b border-[#334155]' : 'bg-white border-b border-slate-100'}`}>
                    {!isCleanUi && (
                      <div className="flex items-center gap-2 mb-1.5">
                          <span className={`px-2 py-0.5 text-xs font-mono tracking-widest uppercase rounded-sm ${isRetro ? 'bg-[#F59E0B] text-black font-bold' : 'bg-slate-800 text-white'}`}>
                              {isRetro ? 'MENTAL_DOMAIN' : '精神域疏导战'}
                          </span>
                          <span className={`w-16 h-[1px] ${isRetro ? 'bg-[#334155]' : 'bg-slate-300'}`}></span>
                          <span className={`text-xs font-mono ${isRetro ? 'text-[#22d3ee]' : 'text-slate-400'}`}>{encounter.id}</span>
                      </div>
                    )}
                    {isCleanUi && (
                      <div className="text-xs font-bold text-[#F59E0B] mb-1 flex items-center gap-2">
                        <span aria-hidden="true" className="w-2 h-2 bg-[#F59E0B]" />
                        <span>精神域疏导战 · {character.name}</span>
                      </div>
                    )}
                    <div className="flex items-end justify-between gap-3">
                        <h2 className={`text-2xl sm:text-3xl font-bold tracking-wide ${isRetro ? 'font-mono uppercase text-white' : 'font-serif'}`}>
                            <RichText text={encounter.title} inline />
                        </h2>
                        <div className={`text-sm sm:text-base font-mono tabular-nums font-bold shrink-0 ${isCleanUi ? 'text-[#22d3ee]' : isRetro ? 'text-[#F59E0B]' : 'text-slate-500'}`}>
                            回合 {cs.round}/{ctx.g.roundLimit}
                        </div>
                    </div>
                </div>

                {/* Body */}
                <div className={`flex-1 overflow-y-auto px-6 py-5 custom-scrollbar ${isCleanUi ? 'bg-[#1e293b] text-[#E2E8F0]' : isRetro ? 'bg-[#0f172a] text-gray-300' : 'bg-[#f8fafc] text-slate-700'}`}>

                    {/* 开场白 */}
                    {feed.length === 0 && (
                        <div className={`mb-5 leading-7 text-sm ${isCleanUi ? 'font-serif text-[#CBD5E1] pl-3 border-l-2 border-[#475569]' : isRetro ? 'font-mono text-gray-400' : 'font-serif text-slate-600'}`}>
                            <RichText text={encounter.startNarrative} inline={false} paragraphClassName="mb-2 last:mb-0" />
                        </div>
                    )}

                    {/* 侵蚀度 */}
                    <div className="mb-4">
                        <div className="flex justify-between items-baseline mb-1">
                            <span className="text-xs font-bold tracking-wider">
                                {charStatLabel('pollution')}
                                <span className={`ml-2 text-[10px] font-normal ${isRetro || isCleanUi ? 'text-[#F59E0B]' : 'text-amber-600'}`}>
                                    {tier ? tier.label : ''}
                                </span>
                            </span>
                            <span className="text-sm font-mono tabular-nums font-bold">{cs.pollution} / 100</span>
                        </div>
                        <div className={`relative h-4 w-full overflow-hidden ${barClass}`}>
                            <div className="h-full bg-gradient-to-r from-[#F59E0B] to-rose-500 transition-all duration-300"
                                style={{ width: `${cs.pollution}%` }} />
                            {isCleanUi && <div aria-hidden="true" className="absolute inset-0 hud-bar-ticks pointer-events-none" />}
                            {/* 胜利线：把侵蚀度压到这条线左边就赢了 */}
                            <div className="absolute top-0 bottom-0 w-[2px] bg-[#34d399]"
                                style={{ left: `${ctx.g.successLine}%` }} />
                        </div>
                        <div className={`mt-1 text-[10px] ${isCleanUi ? 'text-[#94A3B8]' : isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                            目标：压到 {ctx.g.successLine} 以下（绿线左侧）
                        </div>
                    </div>

                    {/* 理智 */}
                    <div className="mb-4">
                        <div className="flex justify-between items-baseline mb-1">
                            <span className="text-xs font-bold tracking-wider">{playerStatLabel('sanity')}</span>
                            <span className="text-sm font-mono tabular-nums font-bold">{cs.sanity} / 100</span>
                        </div>
                        <div className={`relative h-4 w-full overflow-hidden ${barClass}`}>
                            <div className={`h-full transition-all duration-300 ${isCleanUi ? 'bg-[#22d3ee]' : 'bg-gradient-to-r from-cyan-500 to-blue-600'}`}
                                style={{ width: `${cs.sanity}%` }} />
                            {isCleanUi && <div aria-hidden="true" className="absolute inset-0 hud-bar-ticks pointer-events-none" />}
                        </div>
                        <div className={`mt-1 text-[10px] ${isCleanUi ? 'text-[#94A3B8]' : isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                            归零即疏导失败
                        </div>
                    </div>

                    {/* 状态条：角色心防 / 玩家数值 */}
                    <div className={`grid grid-cols-3 gap-2 mb-4 text-center text-[11px] ${isRetro ? 'font-mono' : ''}`}>
                        <div className={`p-2 ${barClass}`}>
                            <div className={`${isCleanUi ? 'text-[#94A3B8]' : isRetro ? 'text-gray-500' : 'text-slate-400'}`}>{charStatLabel('shielding')}</div>
                            <div className={`text-base font-bold tabular-nums ${isCleanUi ? 'text-[#F59E0B]' : ''}`}>{cs.shielding}</div>
                        </div>
                        <div className={`p-2 ${barClass}`}>
                            <div className={`${isCleanUi ? 'text-[#94A3B8]' : isRetro ? 'text-gray-500' : 'text-slate-400'}`}>{playerStatLabel('empathy')}</div>
                            <div className={`text-base font-bold tabular-nums ${isCleanUi ? 'text-[#22d3ee]' : ''}`}>{ctx.empathy}</div>
                        </div>
                        <div className={`p-2 ${barClass}`}>
                            <div className={`${isCleanUi ? 'text-[#94A3B8]' : isRetro ? 'text-gray-500' : 'text-slate-400'}`}>{playerStatLabel('shielding')}</div>
                            <div className={`text-base font-bold tabular-nums ${isCleanUi ? 'text-[#34d399]' : ''}`}>{ctx.playerShielding}</div>
                        </div>
                    </div>

                    {/* 回合流水 */}
                    {feed.length > 0 && (
                        <div className={`p-3 text-[11px] leading-6 max-h-32 overflow-y-auto custom-scrollbar font-mono ${isCleanUi ? 'bg-[#0f172a] border border-[#334155] rounded-none text-[#E2E8F0]' : isRetro ? 'bg-[#1e293b] border border-[#334155]' : 'bg-white border border-slate-200'}`}>
                            {feed.map((line, i) => (
                                <div key={i}>{line}</div>
                            ))}
                        </div>
                    )}
                </div>

                {/* 指令 */}
                <div className={`px-6 py-5 border-t shrink-0 grid grid-cols-2 sm:grid-cols-4 gap-3 ${isCleanUi ? 'bg-[#0f172a] border-[#334155]' : isRetro ? 'bg-[#0f172a] border-[#334155]' : 'bg-white border-slate-200'}`}>
                    {COMMANDS.map(({ cmd, label, hint }) => (
                        <button
                            key={cmd}
                            disabled={cs.outcome !== null}
                            onClick={() => runCommand(cmd)}
                            title={hint}
                            className={`p-4 text-center transition-all duration-150 disabled:opacity-40 ${btnBase}`}
                        >
                            <div className="font-bold text-lg">{label}</div>
                            <div className={`text-xs mt-1 ${isCleanUi ? 'text-[#94A3B8]' : isRetro ? 'text-gray-500' : 'text-slate-400'}`}>{hint}</div>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
};

// ---------------------------------------------------------------
// 结算面板（战斗结束后弹出；数据全部来自 App 已经结算好的 CombatResolution）
// ---------------------------------------------------------------

export interface CombatOutcomeView {
    encounter: CombatEncounter;
    character: Character;
    outcome: CombatOutcome;
    loseReason: CombatLoseReason | null;
    /** 实际用了几回合 */
    rounds: number;
    /** 进场侵蚀度 */
    pollutionFrom: number;
    /** 结算后写回角色的侵蚀度 */
    pollutionTo: number;
    /** 进场玩家理智 */
    sanityFrom: number;
    /** 一次性写回后的玩家理智 */
    sanityTo: number;
    rewards: CombatRewards;
    /** 撤退时本场进度作废（侵蚀度回滚到进场值） */
    rolledBack: boolean;
}

const outcomeLabel = (v: CombatOutcomeView): string => {
    if (v.outcome === 'WIN') return '疏导成功';
    if (v.outcome === 'RETREAT') return '撤退';
    return v.loseReason === 'SANITY' ? '疏导失败 · 理智耗尽' : '疏导失败 · 回合耗尽';
};

const outcomeTone = (v: CombatOutcomeView, isDarkSurface: boolean): string => {
    if (v.outcome === 'WIN') return isDarkSurface ? 'text-[#34d399]' : 'text-emerald-600';
    if (v.outcome === 'RETREAT') return isDarkSurface ? 'text-[#F59E0B]' : 'text-amber-600';
    return isDarkSurface ? 'text-rose-400' : 'text-red-600';
};

/** 收益块里非零的项才显示（全 0 的撤退块就直接写「无收益」） */
const rewardLines = (r: CombatRewards): string[] => {
    const out: string[] = [];
    if (r.craving !== 0) out.push(`${charStatLabel('craving')} ${r.craving > 0 ? '+' : ''}${r.craving}`);
    if (r.brutality !== 0) out.push(`${charStatLabel('brutality')} ${r.brutality > 0 ? '+' : ''}${r.brutality}`);
    if (r.paranoia !== 0) out.push(`${charStatLabel('paranoia')} ${r.paranoia > 0 ? '+' : ''}${r.paranoia}`);
    if (r.playerEmpathy !== 0) out.push(`${playerStatLabel('empathy')} ${r.playerEmpathy > 0 ? '+' : ''}${r.playerEmpathy}`);
    if (r.playerShielding !== 0) out.push(`${playerStatLabel('shielding')} ${r.playerShielding > 0 ? '+' : ''}${r.playerShielding}`);
    if (r.playerMerit !== 0) out.push(`${playerStatLabel('merit')} ${r.playerMerit > 0 ? '+' : ''}${r.playerMerit}`);
    return out;
};

export const CombatResultModal: React.FC<{ view: CombatOutcomeView; onClose: () => void }> = ({ view, onClose }) => {
    const { currentTheme } = useTheme();
    const isRetro = currentTheme.id === 'RETRO_TERMINAL';
    const isCleanUi = isCleanUiTheme(currentTheme.id);
    const lines = rewardLines(view.rewards);

    return (
        <div className={`fixed inset-0 z-[145] flex items-center justify-center p-4 animate-in fade-in duration-200 ${isRetro || isCleanUi ? 'bg-black/80 backdrop-blur-sm' : 'bg-slate-950/75 backdrop-blur-sm'}`}>
            <div className={`${isCleanUi ? 'bg-[#1e293b] border-2 border-[#F59E0B]/85 rounded-none text-[#F1F5F9]' : isRetro ? 'bg-[#0f172a] border-2 border-[#334155] text-gray-100' : 'bg-white border-2 border-slate-200 text-slate-900'} shadow-[0_24px_60px_rgba(0,0,0,0.75)] max-w-xl w-full p-8 relative`}>
                {isCleanUi && <TacticalCorners tone="amber" />}
                <div className={`text-xs mb-1.5 flex items-center gap-2 ${isCleanUi ? 'text-[#F59E0B] font-bold' : `font-mono tracking-widest uppercase ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}`}>
                    {isCleanUi && <span aria-hidden="true" className="w-2 h-2 bg-[#F59E0B]" />}
                    <span>{isCleanUi ? '疏导战结算' : 'COMBAT_RESULT'}</span>
                </div>
                <h3 className={`text-3xl font-bold mb-5 ${isRetro ? 'font-mono uppercase' : 'font-serif'} ${outcomeTone(view, isRetro || isCleanUi)}`}>
                    {outcomeLabel(view)}
                </h3>

                <div className={`text-base leading-8 mb-5 tabular-nums ${isRetro ? 'font-mono' : 'font-serif'}`}>
                    <div>{view.character.name} · {charStatLabel('pollution')} {view.pollutionFrom} → {view.pollutionTo}
                        {view.rolledBack && <span className="text-sm opacity-70">（撤退：本场进度作废）</span>}
                    </div>
                    <div>{playerStatLabel('sanity')} {view.sanityFrom} → {view.sanityTo}</div>
                    <div>耗时 {view.rounds} 回合</div>
                </div>

                <div className={`mb-6 p-4 text-sm ${isCleanUi ? 'bg-[#0f172a] border border-[#334155] rounded-none text-[#E2E8F0]' : isRetro ? 'bg-[#1e293b] border border-[#334155] font-mono' : 'bg-slate-50 border border-slate-200'}`}>
                    {lines.length === 0
                        ? <span className="opacity-60">无收益</span>
                        : lines.map((l, i) => <span key={i} className="mr-3 inline-block">{l}</span>)}
                </div>

                <button
                    onClick={onClose}
                    className={`w-full py-3 font-bold text-base transition-colors ${isCleanUi
                        ? 'bg-[#F59E0B] text-[#0f172a] hover:bg-[#fbbf24] rounded-none'
                        : isRetro
                          ? 'bg-[#F59E0B] text-black hover:bg-amber-400 rounded-none font-mono'
                          : 'bg-slate-800 text-white hover:bg-slate-700 rounded-sm'}`}
                >
                    返回
                </button>
            </div>
        </div>
    );
};
