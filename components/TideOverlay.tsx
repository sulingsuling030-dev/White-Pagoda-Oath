// ============================================================
// components/TideOverlay.tsx — 虫潮战 · 游戏内覆盖层（v2.0/v2.1 改版）
//
// 【本文件的自我约束】（与 CombatOverlay 同款纪律）
//   1. 回合结算一律调 engine/tideCombat.ts 的 stepTideWave / sootheInBattle 纯函数；
//      这里一个战斗公式都没有（总血条口径 tideHpOf、侵蚀、服从三档全在引擎）
//   2. TideCombatState / 教程步骤机 / 飘字队列 / 自动滚动态 只活在本组件 useState
//      —— 不入 GameState、不进存档（A′ 纪律）
//   3. 门槛不在这里判：App 用 gateTide 判完才把 setup/ctx 送进来
//   4. ⚠️ 术语：角色 shielding = 「心防」（休眠，快照无此字段）；玩家 shielding =
//      「屏障」。界面禁止混用。
//
// 【v2.0/v2.1 改版清单】
//   · 顶部虫潮总血条（分段刻度 + 剩余虫量，口径全来自引擎 tideHpOf）
//   · 左战场主体（哨兵卡定位角标 / 战术阵三按钮 / 个别指令区）+ 右日志栏 40%
//   · 两层指令：选阵 → 至多 2 条个别指令（疏导/专守）→ 可发动协同 → 下令
//   · 独立疏导窗口（§7）：全屏接管、战场暂停遮罩、战前→预览侵蚀条、青色 −N 飘字、
//     窗口回合 n/N、返回战场（已压降幅生效，无零损失分支）
//   · 渐进式教程步骤机（表9 S1–S14+S6e）：每步只亮目标其余 opacity-40 禁点、
//     气泡锚定、进度 pips、完成判定失败就地纠正不跳步
//   · 显示名中文化：所有玩家可见文本经 labels.char_<id> 查表，数据键零改动
// ============================================================

import React, { useState, useEffect, useRef } from 'react';
import type {
    TideEncounter, TideSetup, TideContext, TideCombatState, TideCommand,
    TideSentinelSnapshot, TideCharacterView, TideEligibilityResult,
    TideReasonCode, TideOutcome, TideLoseReason, TideResolution,
    TideFormId, TideSynergyId, TideIndividualOrder, TideTutorialStep,
    TideRole,
} from '../types';
import { useTheme } from '../contexts/ThemeContext';
import { TIDES } from '../content/tides';
import {
    createTideCombat, stepTideWave, sootheInBattle, obeyTierOf, bondTierOf,
    canBattle, roleOf, tideHpOf,
} from '../engine/tideCombat';

// ---------------------------------------------------------------
// 对外：战斗结束回传
// ---------------------------------------------------------------

export interface TideFinishPayload {
    /** 终局快照（App 拿它去 resolveTide + applyTideResult） */
    cs: TideCombatState;
}

export interface TideOverlayProps {
    tide: TideEncounter;
    setup: TideSetup;
    ctx: TideContext;
    /** 编队卡用的实时档案投影 */
    rosterView: TideCharacterView[];
    /** eligibleSentinels 的输出：可上场名单 + 逐人原因码 */
    elig: TideEligibilityResult;
    /** true = 教程固定名单，编队阶段只读展示，不许改选 */
    forcedRoster: boolean;
    /** App 已把名单确认写回 setup；此时直接进入下令阶段 */
    battleReady: boolean;
    /** 确认编队：App 按传入 id 重建 setup */
    onConfirmRoster: (ids: string[]) => void;
    onFinish: (payload: TideFinishPayload) => void;
}

// ---------------------------------------------------------------
// 显示名 / 文案查表 —— 数据键（characterId）零改动，只动显示层
// ---------------------------------------------------------------

/** 中文显示名：labels.char_<id> 缺失时回退 id 本身（角色增删友好，不报错） */
export const displayNameOf = (id: string): string =>
    TIDES.labels[`char_${id}`] ?? id;

const REASON_LABEL: Record<TideReasonCode, string> = {
    CRAVING_TOO_LOW: '好感不足',
    POLLUTION_TOO_HIGH: '侵蚀过高',
    PARANOIA_TOO_HIGH: '固执过高',
};

const ROLE_LABEL: Record<TideRole, string> = {
    OUTPUT: '输出位', GUARD: '护塔位', SYNERGY: '协同位',
};

const SYNERGY_LABEL: Record<TideSynergyId, string> = {
    PINCER: '夹击', DOUBLE_SOOTHE: '双导疏导', ROTATE: '交替掩护', STEADY: '全阵稳压',
};

/** 服从三档 → 一眼可辨的符号（设计案 §5.1） */
const obeySymbol = (s: TideSentinelSnapshot, g: TideContext['g']): string => {
    const tier = obeyTierOf(s.obey, g);
    return tier === 'OBEY' ? '●' : tier === 'DISCOUNT' ? '◐' : '○';
};

const obeyLabel = (s: TideSentinelSnapshot, g: TideContext['g']): string =>
    TIDES.labels[`obey_${obeyTierOf(s.obey, g)}`] ?? obeyTierOf(s.obey, g);

// ---------------------------------------------------------------
// 教程步骤机（表9 数据驱动；步骤态只活 useState，不入存档）
// ---------------------------------------------------------------

interface StepMachine {
    steps: TideTutorialStep[];
    stepIdx: number;
    active: TideTutorialStep | null;
    correction: string | null;
    notify: (action: string) => void;
    skip: () => void;
    lit: (...regions: string[]) => string;
}

const useStepMachine = (tide: TideEncounter): StepMachine => {
    const steps = (tide.tutorialSteps ?? []).filter(s => !!s.stepId);
    const [stepIdx, setStepIdx] = useState(tide.tutorial ? 0 : -1);
    const [correction, setCorrection] = useState<string | null>(null);
    const active = tide.tutorial && stepIdx >= 0 && stepIdx < steps.length ? steps[stepIdx] : null;

    const notify = (action: string) => {
        if (!active || !active.expectedAction) return;
        if (action === active.expectedAction) {
            setCorrection(null);
            setStepIdx(i => i + 1);
            return;
        }
        // 完成判定失败：不报错、不跳步——有同判定的纠错步（S6e）就切过去，否则就地显示纠正提示
        const fix = steps.findIndex(s =>
            s.stepId !== active.stepId && s.expectedAction === active.expectedAction
            && !!s.correctiveHint);
        if (fix > stepIdx) { setCorrection(null); setStepIdx(fix); }
        else setCorrection(active.correctiveHint ?? null);
    };
    const skip = () => { setCorrection(null); setStepIdx(steps.length); };
    // 每步只亮 target 列出的区域，其余 opacity-40 禁点（不改交互逻辑与数据）
    const lit = (...regions: string[]): string => {
        if (!active || active.phase === 'RESULT') return '';
        const targets = (active.target ?? '').split(',').map(t => t.trim());
        const highlighted = regions.some(r => targets.includes(r))
            || targets.some(t => t.startsWith('stat:') && regions.includes('cards'));
        return highlighted ? '' : 'opacity-40 pointer-events-none';
    };
    return { steps, stepIdx, active, correction, notify, skip, lit };
};

/** 教程气泡：锚定在当前目标区域内，双主题，末行灰字「完成后自动继续」 */
const TutorialBubble: React.FC<{ m: StepMachine; isRetro: boolean; phase?: string }> = ({ m, isRetro, phase }) => {
    if (!m.active) return null;
    const total = m.steps.filter(s => s.stepId !== 'S6e').length;
    return (
        <div className={`mb-3 p-3 text-sm leading-[22px] shadow-xl ${isRetro
            ? 'bg-[#1e293b] border border-[#F59E0B] text-[#F59E0B] font-mono'
            : 'bg-white border border-amber-300 text-amber-800'}`}>
            <div className={`text-xs font-bold mb-1 ${isRetro ? 'text-gray-400' : 'text-amber-600'}`}>
                【教程 · 步骤 {m.stepIdx + 1}/{total}】{phase ?? ''}
            </div>
            <div>{m.active.hint}</div>
            {m.correction && (
                <div className={`mt-1 text-xs font-bold ${isRetro ? 'text-red-400' : 'text-red-600'}`}>
                    ✗ {m.correction}
                </div>
            )}
            <div className={`mt-1 text-[10px] ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>完成后自动继续</div>
        </div>
    );
};

// ---------------------------------------------------------------
// 编队阶段
// ---------------------------------------------------------------

interface FormPhaseProps {
    tide: TideEncounter;
    ctx: TideContext;
    setup: TideSetup;
    rosterView: TideCharacterView[];
    elig: TideEligibilityResult;
    forcedRoster: boolean;
    onConfirm: (ids: string[]) => void;
    m: StepMachine;
}

const FormPhase: React.FC<FormPhaseProps> = ({
    tide, ctx, rosterView, elig, forcedRoster, onConfirm, m,
}) => {
    const { currentTheme } = useTheme();
    const isRetro = currentTheme.id === 'RETRO_TERMINAL';
    const teamSize = ctx.g.teamSize;
    const tu = m.active;

    const confirm = () => {
        if (tide.tutorial && tu?.expectedAction === 'CONFIRM_ROSTER') { m.notify('CONFIRM_ROSTER'); return; }
        onConfirm(selected);
    };

    // 可上场者默认全选（≤ 编队位），教程战直接用强制名单
    const initial = tide.tutorial && tide.tutorialSetup
        ? [...tide.tutorialSetup.forcedRoster]
        : elig.eligibleIds.slice(0, teamSize);
    const [selected, setSelected] = useState<string[]>(initial);

    const toggle = (id: string) => {
        if (forcedRoster) return;
        setSelected(prev =>
            prev.includes(id)
                ? prev.filter(x => x !== id)
                : prev.length < teamSize ? [...prev, id] : prev);
    };

    const cardBase = isRetro
        ? 'bg-[#1e293b] border border-[#334155] text-gray-300'
        : 'bg-white border border-slate-200 text-slate-700';
    const okBtn = isRetro
        ? 'bg-[#F59E0B] text-black hover:bg-amber-400 font-mono rounded-none'
        : 'bg-slate-800 text-white hover:bg-slate-700 rounded-sm';

    // 战前编队提示：教程用 narrative，非教程用「本场门槛」摊开给玩家看
    const e = tide.eligibility;

    /** 定位实时判定（表15b 阈值）：编队卡与战斗卡同口径 */
    const roleBadge = (view: TideCharacterView): TideRole | null => {
        const snap = {
            characterId: view.characterId, craving: view.craving, paranoia: view.paranoia,
            brutality: view.brutality, pollution: view.pollution, obey: 0, disabled: false, obeyBonus: 0,
        } as TideSentinelSnapshot;
        const team = rosterView.map(v => ({
            characterId: v.characterId, craving: v.craving, paranoia: v.paranoia,
            brutality: v.brutality, pollution: v.pollution, obey: 0, disabled: false, obeyBonus: 0,
        } as TideSentinelSnapshot));
        return roleOf(snap, team, ctx.roleThresholds);
    };

    /** S2–S4 高亮：target = stat:<id>:<key> */
    const isStatTarget = (id: string, key: string): boolean =>
        tu?.target === `stat:${id}:${key}`;

    return (
        <div className={`flex-1 overflow-y-auto px-6 py-5 custom-scrollbar ${isRetro ? 'bg-[#0f172a] text-gray-300' : 'bg-[#f8fafc] text-slate-700'}`}>
            {tu && <TutorialBubble m={m} isRetro={isRetro} />}

            <div className={m.lit('narrative')}>
                <p className={`mb-5 leading-7 text-sm ${isRetro ? 'font-mono text-gray-400' : 'font-serif text-slate-600'}`}>
                    {tide.startNarrative}
                </p>

                <div className={`mb-4 p-3 text-[11px] leading-6 ${isRetro ? 'bg-[#1e293b] border border-[#334155] font-mono' : 'bg-white border border-slate-200 font-mono'}`}>
                    {tide.tutorial
                        ? '教程关：三人强制上场，不受门槛、必胜保底。戾气＝输出，固执＝听不听你的，侵蚀＝有多接近失控。'
                        : `上场需：好感≥${e.minCraving} / 侵蚀≤${e.maxPollution} / 固执≤${e.maxParanoia}　·　最多 ${teamSize} 人`}
                </div>
            </div>

            <div className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${m.lit('roster')}`}>
                {rosterView.map(view => {
                    const rejected = elig.rejected.find(r => r.characterId === view.characterId);
                    const ok = rejected === undefined;
                    const picked = selected.includes(view.characterId);
                    const bond = bondTierOf(view.craving, ctx.bondTiers);
                    const role = roleBadge(view);
                    return (
                        <button
                            key={view.characterId}
                            onClick={() => toggle(view.characterId)}
                            disabled={!ok || forcedRoster}
                            className={`p-4 text-left transition-all ${cardBase} ${picked ? (isRetro ? 'ring-2 ring-[#F59E0B]' : 'ring-2 ring-slate-800') : ''} ${ok ? '' : 'opacity-60'} ${forcedRoster ? 'cursor-default' : ''}`}
                        >
                            <div className="flex items-center justify-between mb-2">
                                <span className="font-bold text-sm font-mono">{displayNameOf(view.characterId)}</span>
                                <span className={`text-[10px] font-bold ${ok ? (isRetro ? 'text-emerald-400' : 'text-emerald-600') : 'text-red-500'}`}>
                                    {ok ? (picked ? '可上场 ✓ 已选' : '可上场 ✓') : '不可上场 ✗'}
                                </span>
                            </div>
                            {!ok && rejected && (
                                <div className="mb-2 text-[11px] text-red-500 font-mono">
                                    {rejected.reasons.map(r => REASON_LABEL[r]).join(' / ')}
                                </div>
                            )}
                            <div className="grid grid-cols-3 gap-1 text-[11px] font-mono">
                                <div>好感 <b>{view.craving}</b></div>
                                <div>
                                    固执{' '}
                                    <b className={isStatTarget(view.characterId, 'paranoia')
                                        ? (isRetro ? 'text-[#F59E0B] ring-2 ring-[#F59E0B] px-1' : 'text-amber-700 ring-2 ring-amber-500 px-1') : ''}
                                        onClick={ev => { if (isStatTarget(view.characterId, 'paranoia')) { ev.stopPropagation(); m.notify('CLICK_HIGHLIGHT'); } }}>
                                        {view.paranoia}
                                    </b>
                                </div>
                                <div>
                                    侵蚀{' '}
                                    <b className={isStatTarget(view.characterId, 'pollution')
                                        ? (isRetro ? 'text-red-400 ring-2 ring-red-500 px-1' : 'text-red-600 ring-2 ring-red-500 px-1') : ''}
                                        onClick={ev => { if (isStatTarget(view.characterId, 'pollution')) { ev.stopPropagation(); m.notify('CLICK_HIGHLIGHT'); } }}>
                                        {view.pollution}
                                    </b>
                                </div>
                            </div>
                            <div className={`mt-2 text-[10px] ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                                羁绊 {bond.label} ×{bond.strengthScale}　·　{' '}
                                <span className={isStatTarget(view.characterId, 'brutality')
                                    ? (isRetro ? 'text-[#F59E0B] ring-2 ring-[#F59E0B] px-1' : 'text-amber-700 ring-2 ring-amber-500 px-1') : ''}
                                    onClick={ev => { if (isStatTarget(view.characterId, 'brutality')) { ev.stopPropagation(); m.notify('CLICK_HIGHLIGHT'); } }}>
                                    戾气 {view.brutality}
                                </span>
                                {role && <span className={`ml-1 ${isRetro ? 'text-[#22d3ee]' : 'text-cyan-700'}`}>· {ROLE_LABEL[role]}</span>}
                            </div>
                        </button>
                    );
                })}
            </div>

            <div className={`mt-6 p-4 border-t ${m.lit('roster')} ${isRetro ? 'border-[#334155]' : 'border-slate-200'}`}>
                <div className={`mb-3 text-xs ${isRetro ? 'text-gray-500 font-mono' : 'text-slate-400'}`}>
                    已选 {selected.length} / {teamSize}　·　本场 {tide.waves.length} 波　·　回合上限 {ctx.g.roundLimit}
                </div>
                <button
                    disabled={selected.length === 0}
                    onClick={confirm}
                    className={`w-full py-3 font-bold text-sm transition-colors disabled:opacity-40 ${okBtn}`}
                >
                    {tide.tutorial ? '进入教程 · 开始下令' : '出战 · 开始下令'}
                </button>
            </div>
        </div>
    );
};

// ---------------------------------------------------------------
// 日志条目 + 右侧日志栏（呈现案 §4：40% 宽、12px/行高20、前缀染色、60 条折叠）
// ---------------------------------------------------------------

interface FeedEntry { tag?: string; text: string; }

const tagColor = (tag: string | undefined, isRetro: boolean): string => {
    switch (tag) {
        case 'DEFY': return isRetro ? 'text-red-400 font-bold' : 'text-red-600 font-bold';
        case 'DISABLE': return isRetro ? 'text-red-500' : 'text-red-700';
        case 'SOOTHE': return isRetro ? 'text-[#22d3ee]' : 'text-cyan-700';
        case 'WAVE': return isRetro ? 'text-[#F59E0B] font-bold' : 'text-slate-800 font-bold';
        case 'DISCOUNT': return isRetro ? 'text-[#F59E0B]' : 'text-amber-600';
        case 'SYNERGY': return isRetro ? 'text-[#22d3ee] font-bold' : 'text-cyan-700 font-bold';
        default: return '';
    }
};

const LogColumn: React.FC<{
    feed: FeedEntry[]; foldedCount: number; isRetro: boolean; m: StepMachine;
}> = ({ feed, foldedCount, isRetro, m }) => {
    const ref = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
    }, [feed.length]);
    // 抗命/波次永不折叠：即使被挤出 60 条窗口也保留
    const pinned = feed.filter(e => e.tag === 'DEFY' || e.tag === 'WAVE');
    const rest = feed.filter(e => e.tag !== 'DEFY' && e.tag !== 'WAVE');
    const visible = [...pinned.slice(-10), ...rest.slice(-Math.max(0, 60 - pinned.slice(-10).length))];
    return (
        <div className={m.lit('log')}>
            <div className={`text-[10px] font-bold mb-1 ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                战斗日志（{TIDES.labels['wave'] ?? '波次'} / 抗命条目永不折叠）
            </div>
            {foldedCount > 0 && (
                <div className={`text-[10px] ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                    ⋯ 更早的 {foldedCount} 条已折叠
                </div>
            )}
            <div ref={ref}
                className={`p-3 text-xs leading-5 overflow-y-auto custom-scrollbar max-h-48 lg:max-h-none lg:h-full ${isRetro ? 'bg-[#1e293b] border border-[#334155] font-mono' : 'bg-white border border-slate-200 font-mono'}`}>
                {visible.map((e, i) => (
                    <div key={i} className={tagColor(e.tag, isRetro)}>{e.text}</div>
                ))}
                {visible.length === 0 && (
                    <div className={isRetro ? 'text-gray-500' : 'text-slate-400'}>（回合开始后，这里写着谁做了什么。）</div>
                )}
            </div>
        </div>
    );
};

// ---------------------------------------------------------------
// 独立疏导窗口（呈现案 §7：接近全屏接管、战场暂停遮罩、战前→预览、青色飘字、n/N、返回战场）
// ---------------------------------------------------------------

const SootheWindow: React.FC<{
    cs: TideCombatState;
    ctx: TideContext;
    targetId: string;
    roundsUsed: number;
    isRetro: boolean;
    onRound: () => void;
    onClose: () => void;
}> = ({ cs, ctx, targetId, roundsUsed, isRetro, onRound, onClose }) => {
    const target = cs.sentinels.find(s => s.characterId === targetId);
    const startPol = cs.startPollution[targetId] ?? target?.pollution ?? 0;
    const curPol = target?.pollution ?? 0;
    const total = ctx.sootheRules.sootheWindowRounds;
    const exhausted = roundsUsed >= total;
    return (
        <div className={`absolute inset-0 z-10 flex items-center justify-center p-4 animate-in fade-in duration-200 ${isRetro ? 'bg-black/90 backdrop-blur-md' : 'bg-slate-900/80 backdrop-blur-sm'}`}>
            <div className={`${isRetro
                ? 'bg-[#0f172a] border-2 border-[#334155] text-gray-100'
                : 'bg-[#f8fafc] border-2 border-slate-200 text-slate-900'} shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-hidden relative`}
                style={isRetro ? { clipPath: 'polygon(20px 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%, 0 20px)' } : {}}>
                <div className={`shrink-0 p-4 flex items-center justify-between ${isRetro ? 'bg-[#1e293b] border-b border-[#334155]' : 'bg-white border-b border-slate-100'}`}>
                    <span className={`px-2 py-0.5 text-xs font-mono tracking-widest uppercase rounded-sm ${isRetro ? 'bg-[#F59E0B] text-black font-bold' : 'bg-slate-800 text-white'}`}>
                        {isRetro ? 'MENTAL_DOMAIN' : '精神域疏导'}
                    </span>
                    <span className={`text-xs font-mono font-bold ${isRetro ? 'text-[#22d3ee]' : 'text-cyan-700'}`}>
                        窗口回合 {Math.min(roundsUsed + 1, total)}/{total}
                    </span>
                </div>
                <div className={`p-6 ${isRetro ? 'bg-[#0f172a] text-gray-300 font-mono' : 'bg-[#f8fafc] text-slate-700'}`}>
                    <p className={`mb-4 text-sm ${isRetro ? 'font-mono text-gray-400' : 'font-serif text-slate-600'}`}>
                        战斗暂停了。你进入{nameOf(targetId)}的精神域——每回合 −{ctx.sootheRules.soothePerRound} 侵蚀，能压多少算多少。
                    </p>
                    <div className={`text-xs font-bold mb-1 ${isRetro ? 'text-[#22d3ee]' : 'text-cyan-700'}`}>
                        {nameOf(targetId)} · 侵蚀（战前 → 疏导预览）
                    </div>
                    <div className="font-mono text-base mb-1">{startPol} → {curPol}</div>
                    <div className={`relative h-5 w-full overflow-hidden mb-4 ${isRetro ? 'bg-[#1e293b] border border-[#334155]' : 'bg-slate-100 border border-slate-200'}`}>
                        <div className="h-full bg-gradient-to-r from-amber-500 to-red-600 transition-all duration-300"
                            style={{ width: `${curPol}%` }} />
                        <div className="absolute top-0 bottom-0 w-[2px] bg-red-300"
                            style={{ left: `${ctx.pollutionRising.disableThreshold}%` }} />
                    </div>
                    {curPol < ctx.pollutionRising.disableThreshold && (target?.disabled ?? false) === false && startPol >= ctx.pollutionRising.disableThreshold && (
                        <div className={`mb-3 text-xs font-bold ${isRetro ? 'text-emerald-400' : 'text-emerald-600'}`}>
                            ✓ 侵蚀已压到失能阈值下——下回合起解除失能。
                        </div>
                    )}
                    <div className="flex gap-3">
                        <button disabled={exhausted} onClick={onRound}
                            className={`flex-1 py-3 font-bold text-sm disabled:opacity-40 ${isRetro
                                ? 'bg-[#22d3ee] text-black hover:bg-cyan-300 font-mono rounded-none'
                                : 'bg-cyan-600 text-white hover:bg-cyan-500 rounded-sm'}`}>
                            压低侵蚀（−{ctx.sootheRules.soothePerRound}）
                        </button>
                        <button onClick={onClose}
                            className={`flex-1 py-3 font-bold text-sm ${isRetro
                                ? 'bg-[#1e293b] border border-[#334155] text-gray-300 hover:border-[#22d3ee] font-mono rounded-none'
                                : 'bg-white border border-slate-300 text-slate-700 hover:border-cyan-600 rounded-sm'}`}>
                            返回战场（已压降幅生效）
                        </button>
                    </div>
                    <div className={`mt-2 text-[10px] ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                        窗口 {total} 回合（可在 4–6 间配置）· 体力 −{ctx.sootheRules.sootheStaminaCost}/回合 · 提前结束不作废
                    </div>
                </div>
            </div>
        </div>
    );
};

const nameOf = displayNameOf;

// ---------------------------------------------------------------
// 下令阶段（两层指令 + 总血条 + 右日志栏 + 教程聚焦）
// ---------------------------------------------------------------

const BattlePhase: React.FC<Omit<TideOverlayProps, 'rosterView' | 'elig' | 'forcedRoster' | 'battleReady' | 'onConfirmRoster'> & {
    m: StepMachine;
}> = ({ tide, setup, ctx, onFinish, m }) => {
    const { currentTheme } = useTheme();
    const isRetro = currentTheme.id === 'RETRO_TERMINAL';
    const tu = m.active;

    // A′：整场只改这份内存快照
    const [cs, setCs] = useState<TideCombatState>(() => createTideCombat(setup));
    const [feed, setFeed] = useState<FeedEntry[]>([]);
    const [foldedCount, setFoldedCount] = useState(0);
    const [floats, setFloats] = useState<Array<{ id: number; text: string; cls: string }>>([]);
    const [banner, setBanner] = useState<string | null>(null);
    const floatSeq = useRef(0);

    // 两层指令待发区
    const [selectedForm, setSelectedForm] = useState<TideFormId>('ASSAULT');
    const [pendingOrders, setPendingOrders] = useState<TideIndividualOrder[]>([]);
    const [pendingSynergy, setPendingSynergy] = useState<TideSynergyId | null>(null);

    // 独立疏导窗口
    const teachingId = tide.tutorial
        ? (Object.entries(tide.tutorialOverrides).find(([, v]) => v.sootheTeachingTarget)?.[0] ?? '')
        : '';
    const [windowTarget, setWindowTarget] = useState<string | null>(null);
    const [windowRounds, setWindowRounds] = useState(0);

    const barClass = isRetro ? 'bg-[#1e293b] border border-[#334155]' : 'bg-slate-100 border border-slate-200';
    const btnBase = isRetro
        ? 'bg-[#1e293b] border border-[#334155] hover:border-[#F59E0B] hover:text-[#F59E0B] text-gray-300 font-mono rounded-none'
        : 'bg-white border border-slate-200 hover:border-slate-800 hover:bg-slate-800 hover:text-white text-slate-800 rounded-sm';
    const okBtn = isRetro
        ? 'bg-[#F59E0B] text-black hover:bg-amber-400 font-mono rounded-none'
        : 'bg-slate-800 text-white hover:bg-slate-700 rounded-sm';

    // 教程关 formsLocked：只开放 tutorialUnlocked 的阵（强攻/守护；游猎教程后解锁）
    const forms = (ctx.forms ?? []).filter(f => !tide.tutorial || f.tutorialUnlocked);

    const pushFloat = (text: string, cls: string) => {
        const id = ++floatSeq.current;
        setFloats(prev => [...prev.slice(-2), { id, text, cls }]);
        setTimeout(() => setFloats(prev => prev.filter(f => f.id !== id)), 600);
    };

    const pushFeed = (entries: FeedEntry[]) => {
        setFeed(prev => {
            const next = [...prev, ...entries];
            if (next.length <= 60) return next;
            setFoldedCount(c => c + (next.length - 60));
            return next.slice(next.length - 60);
        });
    };

    const waveNo = (s: TideCombatState) => Math.min(s.waveIndex + 1, ctx.waves.length);

    /** 下令：两层指令一次性交给引擎（选阵 → 个别指令 → 协同 → 结算） */
    const execute = () => {
        if (cs.outcome !== null) return;
        const before = cs;
        const order = {
            command: 'STRIKE' as TideCommand,
            form: selectedForm,
            orders: pendingOrders,
            synergy: pendingSynergy,
        };
        const next = stepTideWave(cs, ctx, order);
        setCs(next);
        setPendingOrders([]);
        setPendingSynergy(null);

        const hpBefore = tideHpOf(before, ctx.waves, ctx.hpConfig);
        const hpAfter = tideHpOf(next, ctx.waves, ctx.hpConfig);
        const hpDrop = hpBefore.hp - hpAfter.hp;
        const entries: FeedEntry[] = [];
        const formName = (ctx.forms ?? []).find(f => f.formId === (next.form ?? selectedForm))?.name ?? selectedForm;
        const orderText = next.individualOrders.length
            ? ` · 个别指令：${next.individualOrders.map(o => `${o.command === 'SOOTHE' ? '疏导' : '专守'}·${nameOf(o.targetId)}`).join('、')}`
            : '';
        entries.push({
            text: `[回合${before.round}] ${formName}${orderText}${next.synergyUsed ? ` · 协同【${SYNERGY_LABEL[next.synergyUsed]}】` : ''}`
                + ` · 总耐久 ${hpBefore.hp} → ${hpAfter.hp}${hpDrop > 0 ? `（−${hpDrop}）` : ''}`
                + ` · 剩余虫量 ${hpAfter.bugsLeft}`,
        });
        if (hpDrop > 0) pushFloat(`−${hpDrop}`, isRetro ? 'text-[#F59E0B]' : 'text-amber-600');
        if (next.player.sanity < before.player.sanity) {
            pushFloat(`理智 −${before.player.sanity - next.player.sanity}`, isRetro ? 'text-red-400' : 'text-red-600');
        }
        for (const line of next.logs.slice(before.logs.length)) {
            const tag = line.startsWith('[抗命]') ? 'DEFY'
                : line.startsWith('[波次]') ? 'WAVE'
                : line.startsWith('[失能]') ? 'DISABLE'
                : line.startsWith('[疏导]') ? 'SOOTHE' : undefined;
            entries.push({ tag, text: line });
        }
        // 波次切换横幅（教程回合内降级为 14px 横幅，不抢教学焦点）
        if (waveNo(next) !== waveNo(before)) {
            const tpl = ctx.hpConfig?.waveBannerTemplate ?? '第{N}波虫潮涌来！';
            const text = tpl.replace('{N}', String(waveNo(next)));
            setBanner(text);
            setTimeout(() => setBanner(null), 1200);
        }
        pushFeed(entries);
        if (tu?.expectedAction === 'ROUND_DONE') m.notify('ROUND_DONE');
        if (next.outcome !== null) onFinish({ cs: next });
    };

    /** 独立疏导窗口：每点一次 = 窗口内一个操作回合（弹窗期战斗暂停，虫潮不攻击不推进） */
    const windowRound = () => {
        if (!windowTarget || windowRounds >= ctx.sootheRules.sootheWindowRounds) return;
        const next = sootheInBattle(cs, windowTarget, ctx.sootheRules, ctx.pollutionRising.disableThreshold);
        setCs(next);
        setWindowRounds(n => n + 1);
        const t = next.sentinels.find(s => s.characterId === windowTarget);
        pushFloat(`−${ctx.sootheRules.soothePerRound}`, isRetro ? 'text-[#22d3ee]' : 'text-cyan-600');
        pushFeed([{ tag: 'SOOTHE', text: `[疏导] ${nameOf(windowTarget)} 侵蚀 −${ctx.sootheRules.soothePerRound}（${t?.pollution}）· 窗口剩余 ${ctx.sootheRules.sootheWindowRounds - windowRounds - 1}` }]);
    };

    const closeWindow = () => {
        if (!windowTarget) return;
        // 进入窗口 = 疏导指令已下达；提前结束 = 已压降幅一律生效（无零损失分支）。
        // appliedRounds 标记：回合④不再二次扣侵蚀/体力，只恢复被②清零的窗口服从加成。
        setPendingOrders(prev => ([
            ...prev.filter(o => !(o.command === 'SOOTHE' && o.targetId === windowTarget)),
            { command: 'SOOTHE', targetId: windowTarget, appliedRounds: Math.max(1, windowRounds) },
        ] as TideIndividualOrder[]).slice(0, 2));
        if (tu?.expectedAction?.startsWith('SOOTHE:')) m.notify(`SOOTHE:${windowTarget}`);
        setWindowTarget(null);
        setWindowRounds(0);
    };

    const openWindow = (targetId?: string) => {
        const t = targetId ?? teachingId
            ?? [...cs.sentinels].sort((a, b) => b.pollution - a.pollution)[0]?.characterId;
        if (!t) return;
        setWindowRounds(0);
        setWindowTarget(t);
    };

    const toggleHold = (id: string) => {
        setPendingOrders(prev => {
            const has = prev.find(o => o.command === 'HOLD' && o.targetId === id);
            if (has) return prev.filter(o => o !== has);
            return [...prev.filter(o => o.command === 'HOLD'), { command: 'HOLD', targetId: id } as TideIndividualOrder].slice(0, 2);
        });
    };

    const trySynergy = (id: TideSynergyId) => {
        setPendingSynergy(prev => (prev === id ? null : id));
        if (tu?.expectedAction === `SYNERGY:${id}`) m.notify(`SYNERGY:${id}`);
    };

    const hp = tideHpOf(cs, ctx.waves, ctx.hpConfig);
    const wave = ctx.waves[cs.waveIndex];

    return (
        <div className={`relative flex-1 flex flex-col lg:flex-row overflow-hidden ${isRetro ? 'bg-[#0f172a] text-gray-300' : 'bg-[#f8fafc] text-slate-700'}`}>
            {/* 战场暂停遮罩：独立疏导窗口开启时整体压暗禁点（纯视觉，回合推进仍由引擎管） */}
            <div className={`flex-1 flex flex-col overflow-y-auto px-6 py-5 custom-scrollbar ${windowTarget ? 'opacity-40 pointer-events-none' : ''}`}>
                {tu && <TutorialBubble m={m} isRetro={isRetro} />}

                {/* 波次横幅：教程回合内降级为 14px 横幅；非教程为居中大字（36px）节奏提示 */}
                {banner && (
                    tu
                        ? <div className={`mb-2 text-sm font-bold ${isRetro ? 'text-[#F59E0B] font-mono' : 'text-amber-700'}`}>{banner}</div>
                        : (
                            <div className="fixed inset-0 z-10 flex flex-col items-center justify-center pointer-events-none">
                                <div className={`text-5xl font-bold ${isRetro ? 'font-mono uppercase text-[#F59E0B]' : 'font-serif text-slate-900'}`}>{banner}</div>
                                <div className={`mt-2 text-sm ${isRetro ? 'text-gray-400 font-mono' : 'text-slate-500'}`}>{wave?.announce ?? ''}</div>
                            </div>
                        )
                )}

                {/* 顶部：虫潮总血条（口径全来自引擎 tideHpOf，UI 不算数） */}
                <div className={m.lit('hp')}>
                    <div className="flex items-end justify-between mb-1">
                        <span className={`text-xs font-bold ${isRetro ? 'font-mono text-gray-300' : 'text-slate-700'}`}>虫潮耐久</span>
                        <span className={`text-base font-mono font-bold ${isRetro ? 'text-[#F59E0B]' : 'text-slate-700'}`}>
                            本波 {hp.currentWaveRemain}/{ctx.waves[cs.waveIndex]?.durability ?? 0} · 第 {hp.waveIndex + 1}/{hp.waveCount} 波 · 剩余虫量 {hp.bugsLeft}
                        </span>
                    </div>
                    <div className={`relative flex h-5 w-full gap-[2px] ${barClass}`}>
                        {hp.perWave.map((w, i) => {
                            const pct = w.durability > 0 ? Math.round((w.remain / w.durability) * 100) : 0;
                            const cleared = w.remain <= 0;
                            return (
                                <div key={i} className="relative flex-1 overflow-hidden">
                                    {cleared ? (
                                        <div className={`h-full w-full ${isRetro ? 'bg-gray-600' : 'bg-slate-300'} flex items-center justify-center text-[10px] ${isRetro ? 'text-gray-300' : 'text-slate-500'}`}>✓</div>
                                    ) : (
                                        <div className={`h-full transition-all duration-300 bg-gradient-to-r ${isRetro ? 'from-[#F59E0B] to-red-500' : 'from-amber-500 to-red-600'}`}
                                            style={{ width: `${pct}%` }} />
                                    )}
                                    {i === hp.waveIndex && <div className={`absolute inset-0 ring-1 ${isRetro ? 'ring-[#F59E0B]' : 'ring-amber-500'}`} />}
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* 波次 / 理智 / 防线 */}
                <div className={`grid grid-cols-3 gap-2 mt-3 mb-4 text-center text-[11px] ${isRetro ? 'font-mono' : ''}`}>
                    <div className={`p-2 ${barClass}`}>
                        <div className={isRetro ? 'text-gray-500' : 'text-slate-400'}>{TIDES.labels['wave'] ?? '波次'}</div>
                        <div className="text-base font-bold">{hp.waveIndex + 1} / {hp.waveCount}</div>
                    </div>
                    <div className={`p-2 ${barClass}`}>
                        <div className={isRetro ? 'text-gray-500' : 'text-slate-400'}>理智</div>
                        <div className="text-base font-bold">{cs.player.sanity}</div>
                    </div>
                    <div className={`p-2 ${barClass}`}>
                        <div className={isRetro ? 'text-gray-500' : 'text-slate-400'}>{TIDES.labels['line'] ?? '白塔防线'}</div>
                        <div className="text-base font-bold">{cs.line}</div>
                    </div>
                </div>

                {/* 左：逐哨兵卡（定位角标 + 侵蚀条 + 服从符号 + 专守开关） */}
                <div className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-4 ${m.lit('cards')}`}>
                    {cs.sentinels.map(s => {
                        const disabled = !canBattle(s, ctx.pollutionRising);
                        const role = roleOf(s, cs.sentinels, ctx.roleThresholds);
                        const holding = pendingOrders.some(o => o.command === 'HOLD' && o.targetId === s.characterId);
                        return (
                            <div key={s.characterId} className={`p-3 ${barClass} ${holding ? 'ring-1 ring-cyan-500' : ''}`}>
                                <div className="flex items-center justify-between mb-1">
                                    <span className="font-bold text-xs font-mono">{nameOf(s.characterId)}</span>
                                    {role && !disabled && (
                                        <span className={`text-[10px] font-bold ${isRetro ? 'text-[#22d3ee]' : 'text-cyan-700'}`}>{ROLE_LABEL[role]}</span>
                                    )}
                                    <span className={`text-sm ${disabled ? 'text-red-500 font-bold' : ''}`}>
                                        {disabled ? `失能 · ${TIDES.labels['disable'] ?? '无法战斗'}` : obeySymbol(s, ctx.g)}
                                        {!disabled && <span className="ml-1 text-[10px]">{obeyLabel(s, ctx.g)}</span>}
                                    </span>
                                </div>
                                <div className="flex justify-between text-[10px] font-mono mb-1">
                                    <span>服从 {s.obey}</span>
                                    <span className={disabled ? 'text-red-500' : ''}>侵蚀 {s.pollution}</span>
                                </div>
                                <div className={`relative h-3 w-full overflow-hidden ${barClass}`}>
                                    <div className={`h-full transition-all duration-300 ${disabled ? 'bg-red-600' : 'bg-gradient-to-r from-amber-500 to-red-500'}`}
                                        style={{ width: `${s.pollution}%` }} />
                                    <div className="absolute top-0 bottom-0 w-[2px] bg-red-300"
                                        style={{ left: `${ctx.pollutionRising.disableThreshold}%` }} />
                                </div>
                                <div className={`mt-1 flex items-center justify-between text-[10px] ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                                    <span>红线 = 失能阈值 {ctx.pollutionRising.disableThreshold}　·　戾气 {s.brutality}</span>
                                    {!disabled && (
                                        <button onClick={() => toggleHold(s.characterId)}
                                            className={`px-1.5 py-0.5 border ${holding ? (isRetro ? 'border-[#22d3ee] text-[#22d3ee]' : 'border-cyan-600 text-cyan-700') : ''}`}>
                                            专守
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>

                {/* 左：第一层·战术阵（教程 formsLocked 只亮解锁阵） */}
                <div className={`mb-4 ${m.lit('forms')}`}>
                    {tu && tu.target === 'forms' && <TutorialBubble m={m} isRetro={isRetro} />}
                    <div className={`text-xs font-bold mb-2 ${isRetro ? 'text-[#F59E0B]' : 'text-amber-700'}`}>战术阵（每回合三选一，全队生效）</div>
                    <div className="grid grid-cols-3 gap-2">
                        {forms.map(f => (
                            <button key={f.formId}
                                onClick={() => {
                                    setSelectedForm(f.formId);
                                    if (tu?.expectedAction === `SELECT_FORM:${f.formId}`) m.notify(`SELECT_FORM:${f.formId}`);
                                }}
                                className={`p-3 text-left transition-all ${btnBase} ${selectedForm === f.formId ? (isRetro ? 'ring-2 ring-[#F59E0B]' : 'ring-2 ring-slate-800') : ''}`}>
                                <div className="font-bold text-sm">{f.name}</div>
                                <div className={`text-[10px] mt-1 ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                                    输出 ×{f.outputScale} · 防线承伤 ×{f.lineDamageScale}
                                </div>
                            </button>
                        ))}
                    </div>
                </div>

                {/* 左：第二层·个别指令（至多 2 条：疏导 / 专守已在卡片上） */}
                <div className={`mb-4 p-3 ${m.lit('orders')} ${isRetro ? 'bg-[#1e293b] border border-[#334155]' : 'bg-white border border-slate-200'}`}>
                    {tu && tu.target === 'orders' && <TutorialBubble m={m} isRetro={isRetro} />}
                    <div className={`text-xs font-bold mb-2 ${isRetro ? 'text-[#22d3ee]' : 'text-cyan-700'}`}>
                        个别指令（至多 2 条）· 已下 {pendingOrders.length}/2
                    </div>
                    <div className="flex flex-wrap gap-2 items-center">
                        <button onClick={() => openWindow()}
                            disabled={pendingOrders.length >= 2}
                            className={`px-3 py-1.5 text-[11px] font-mono transition-colors disabled:opacity-40 ${isRetro
                                ? 'bg-[#1e293b] border border-[#334155] hover:border-[#22d3ee] hover:text-[#22d3ee] text-gray-300'
                                : 'bg-white border border-slate-200 hover:border-cyan-600 hover:text-cyan-700 text-slate-700'}`}>
                            【疏导】指定一名哨兵（独立窗口 · 窗口 {ctx.sootheRules.sootheWindowRounds} 回合 · 每回合 −{ctx.sootheRules.soothePerRound}）
                        </button>
                        {pendingOrders.map((o, i) => (
                            <span key={i} className={`px-2 py-1 text-[10px] font-mono ${isRetro ? 'bg-[#0f172a] border border-[#334155] text-gray-300' : 'bg-slate-50 border border-slate-200 text-slate-600'}`}>
                                {o.command === 'SOOTHE' ? '疏导' : '专守'} · {nameOf(o.targetId)}
                            </span>
                        ))}
                    </div>
                </div>

                {/* 左：协同战术（多人编队限定；游猎阵禁协同；单哨兵一项都没有） */}
                <div className={`mb-4 ${m.lit('synergy')}`}>
                    {tu && tu.target === 'synergy' && <TutorialBubble m={m} isRetro={isRetro} />}
                    <div className={`text-xs font-bold mb-2 ${isRetro ? 'text-[#22d3ee]' : 'text-cyan-700'}`}>协同战术（多人编队限定）</div>
                    <div className="flex flex-wrap gap-2">
                        {(['PINCER', 'ROTATE', 'STEADY'] as TideSynergyId[]).map(id => {
                            const off = selectedForm === 'SKIRMISH' || cs.sentinels.length < 2
                                || (id === 'STEADY' && selectedForm !== 'AEGIS');
                            return (
                                <button key={id} disabled={off}
                                    onClick={() => trySynergy(id)}
                                    className={`px-3 py-1.5 text-[11px] font-mono transition-all disabled:opacity-40 ${btnBase} ${pendingSynergy === id ? (isRetro ? 'ring-1 ring-[#22d3ee] text-[#22d3ee]' : 'ring-1 ring-cyan-600 text-cyan-700') : ''}`}>
                                    【{SYNERGY_LABEL[id]}】
                                </button>
                            );
                        })}
                        <span className={`text-[10px] self-center ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                            双导疏导 = 对两人各下一份疏导指令（体力 ×2）
                        </span>
                    </div>
                </div>

                {/* 左：S7 继续 / 下令 / 撤退 */}
                <div className="mt-auto grid grid-cols-2 gap-3 mb-2">
                    {tu?.expectedAction === 'CONTINUE' && (
                        <button onClick={() => m.notify('CONTINUE')}
                            className={`py-3 font-bold text-sm ${okBtn}`}>
                            继续
                        </button>
                    )}
                    <button disabled={cs.outcome !== null || tu?.expectedAction === 'CONTINUE'} onClick={execute}
                        className={`py-3 font-bold text-sm transition-colors disabled:opacity-40 ${okBtn}`}>
                        确认下令（{forms.find(f => f.formId === selectedForm)?.name ?? selectedForm}
                        {pendingOrders.length ? ` + ${pendingOrders.length} 条个别指令` : ''})
                    </button>
                    <button disabled={cs.outcome !== null}
                        onClick={() => { const next = stepTideWave(cs, ctx, { command: 'RETREAT' }); onFinish({ cs: next }); }}
                        className={`p-3 text-center transition-all duration-150 disabled:opacity-40 ${btnBase} ${isRetro ? 'border-red-700/60 text-red-400' : 'border-red-200 text-red-600'}`}>
                        <div className="font-bold">撤退</div>
                        <div className={`text-xs mt-1 ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>撤离本场，侵蚀回滚到战前</div>
                    </button>
                </div>
            </div>

            {/* 右：日志栏 40%（窄屏退到底部，独立滚动） */}
            <div className="w-full lg:w-2/5 shrink-0 lg:h-full lg:pl-3 pt-3 lg:pt-5 lg:pr-6 pb-5">
                <LogColumn feed={feed} foldedCount={foldedCount} isRetro={isRetro} m={m} />
            </div>

            {/* 飘字队列（最多同屏 3 枚） */}
            <div className="pointer-events-none fixed top-24 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1">
                {floats.map(f => (
                    <div key={f.id} className={`text-base font-mono font-bold animate-in fade-in duration-300 ${f.cls}`}>{f.text}</div>
                ))}
            </div>

            {/* 独立疏导窗口（内部栈顶；战场侧已压暗禁点） */}
            {windowTarget && (
                <SootheWindow cs={cs} ctx={ctx} targetId={windowTarget} roundsUsed={windowRounds}
                    isRetro={isRetro} onRound={windowRound} onClose={closeWindow} />
            )}
        </div>
    );
};

// ---------------------------------------------------------------
// 主覆盖层：编队 → 下令（教程步骤机活在这里，编队/下令两阶段共享）
// ---------------------------------------------------------------

export const TideOverlay: React.FC<TideOverlayProps> = (props) => {
    const { currentTheme } = useTheme();
    const isRetro = currentTheme.id === 'RETRO_TERMINAL';
    const m = useStepMachine(props.tide);

    // 教程：S1 完成后推进到 BATTLE 步（S5）时，自动确认固定名单进入下令阶段
    useEffect(() => {
        if (props.tide.tutorial && m.active?.phase === 'BATTLE' && !props.battleReady && props.setup.roster.length) {
            props.onConfirmRoster(props.setup.roster.map(s => s.characterId));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [m.active?.stepId, props.battleReady]);

    return (
        <div className={`fixed inset-0 z-[140] flex items-center justify-center p-4 animate-in fade-in duration-200 ${isRetro ? 'bg-black/90 backdrop-blur-md' : 'bg-slate-900/80 backdrop-blur-sm'}`}>
            <div className={`${isRetro ? 'bg-[#0f172a] border-2 border-[#334155] text-gray-100' : 'bg-[#f8fafc] border-2 border-slate-200 text-slate-900'} shadow-2xl max-w-4xl w-full flex flex-col max-h-[92vh] overflow-hidden relative`}
                style={isRetro ? { clipPath: 'polygon(20px 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%, 0 20px)' } : {}}>

                <div className={`shrink-0 p-6 ${isRetro ? 'bg-[#1e293b] border-b border-[#334155]' : 'bg-white border-b border-slate-100'}`}>
                    <div className="flex items-center gap-2 mb-1.5">
                        <span className={`px-2 py-0.5 text-xs font-mono tracking-widest uppercase rounded-sm ${isRetro ? 'bg-[#F59E0B] text-black font-bold' : 'bg-slate-800 text-white'}`}>
                            {isRetro ? 'TIDE_FRONT' : '虫潮防线'}
                        </span>
                        <span className={`w-16 h-[1px] ${isRetro ? 'bg-[#334155]' : 'bg-slate-300'}`}></span>
                        <span className={`text-xs font-mono ${isRetro ? 'text-[#22d3ee]' : 'text-slate-400'}`}>{props.tide.id}</span>
                        {/* 教程进度：教程 n/N + N 枚圆点 pips（动态渲染，不写死步数） */}
                        {m.active && (
                            <span className={`ml-auto flex items-center gap-1.5 text-[10px] font-mono ${isRetro ? 'text-[#F59E0B]' : 'text-slate-800'}`}>
                                教程 {m.stepIdx + 1}/{m.steps.filter(s => s.stepId !== 'S6e').length}
                                <span className="flex gap-0.5">
                                    {m.steps.filter(s => s.stepId !== 'S6e').map((s, i) => (
                                        <span key={s.stepId} className={`w-1.5 h-1.5 rounded-full ${i < m.stepIdx
                                            ? (isRetro ? 'bg-[#F59E0B]' : 'bg-slate-800')
                                            : i === m.stepIdx
                                                ? `border ${isRetro ? 'border-[#F59E0B]' : 'border-slate-800'}`
                                                : (isRetro ? 'bg-[#334155]' : 'bg-slate-300')}`} />
                                    ))}
                                </span>
                                <button onClick={m.skip} className="opacity-60 hover:opacity-100 underline">跳过教程</button>
                            </span>
                        )}
                    </div>
                    <div className="flex items-end justify-between gap-3">
                        <h2 className={`text-3xl font-bold tracking-wide ${isRetro ? 'font-mono uppercase text-white' : 'font-serif'}`}>
                            {props.tide.title}
                        </h2>
                        <div className={`text-base font-mono font-bold shrink-0 ${isRetro ? 'text-[#F59E0B]' : 'text-slate-500'}`}>
                            {props.battleReady ? '下令阶段' : '编队阶段'}
                        </div>
                    </div>
                </div>

                {props.battleReady ? (
                    <BattlePhase tide={props.tide} setup={props.setup} ctx={props.ctx} onFinish={props.onFinish} m={m} />
                ) : (
                    <FormPhase
                        tide={props.tide} ctx={props.ctx} setup={props.setup}
                        rosterView={props.rosterView} elig={props.elig}
                        forcedRoster={props.forcedRoster} onConfirm={props.onConfirmRoster}
                        m={m}
                    />
                )}
            </div>
        </div>
    );
};

// ---------------------------------------------------------------
// 结算面板（六结局块：胜·清完 / 胜·守到天黑 / 理智崩 / 防线崩 / 回合耗尽 / 撤退）
// ---------------------------------------------------------------

export interface TideOutcomeView {
    tide: TideEncounter;
    outcome: TideOutcome;
    loseReason: TideLoseReason | null;
    rounds: number;
    tutorial: boolean;
    startPollution: Record<string, number>;
    finalPollution: Record<string, number>;
    startSanity: number;
    finalSanity: number;
    resolution: TideResolution;
}

const ENDINGS: Array<{ key: string; label: string; match: (v: TideOutcomeView) => boolean }> = [
    { key: 'WIN', label: '胜 · 天亮了，塔还在', match: v => v.outcome === 'WIN' },
    { key: 'SANITY', label: '败 · 理智崩', match: v => v.outcome === 'LOSE' && v.loseReason === 'SANITY' },
    { key: 'LINE', label: '败 · 防线崩', match: v => v.outcome === 'LOSE' && v.loseReason === 'LINE' },
    { key: 'TIMEOUT', label: '败 · 回合耗尽', match: v => v.outcome === 'LOSE' && v.loseReason === 'TIMEOUT' },
    { key: 'RETREAT', label: '撤退 · 进度作废', match: v => v.outcome === 'RETREAT' },
];

export const TideResultModal: React.FC<{ view: TideOutcomeView; onClose: () => void }> = ({ view, onClose }) => {
    const { currentTheme } = useTheme();
    const isRetro = currentTheme.id === 'RETRO_TERMINAL';
    const active = ENDINGS.find(x => x.match(view))?.key ?? 'RETREAT';

    return (
        <div className={`fixed inset-0 z-[145] flex items-center justify-center p-4 animate-in fade-in duration-200 ${isRetro ? 'bg-black/90 backdrop-blur-md' : 'bg-slate-900/80 backdrop-blur-sm'}`}>
            <div className={`${isRetro ? 'bg-[#0f172a] border-2 border-[#334155] text-gray-100' : 'bg-white border-2 border-slate-200 text-slate-900'} shadow-2xl max-w-2xl w-full p-8 relative`}>
                <div className={`text-xs font-mono tracking-widest uppercase mb-1.5 ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>TIDE_RESULT</div>
                <h3 className={`text-3xl font-bold mb-5 ${isRetro ? 'font-mono uppercase' : 'font-serif'} ${active.startsWith('WIN') ? 'text-emerald-600' : active === 'RETREAT' ? 'text-amber-600' : 'text-red-600'}`}>
                    {ENDINGS.find(x => x.key === active)?.label}
                </h3>

                {/* 五结局块：当前结局高亮，其余淡出 —— 玩家一眼看到「走到了哪一块」 */}
                <div className={`grid grid-cols-2 sm:grid-cols-5 gap-2 mb-5 ${view.tutorial ? 'opacity-40' : ''}`}>
                    {ENDINGS.map(x => (
                        <div key={x.key}
                            className={`p-2 text-center text-[10px] font-mono border ${x.key === active
                                ? (isRetro ? 'border-[#F59E0B] text-[#F59E0B] bg-[#F59E0B]/10' : 'border-slate-800 text-slate-900 bg-slate-100')
                                : (isRetro ? 'border-[#334155] text-gray-600' : 'border-slate-200 text-slate-400')}`}>
                            {x.label}
                        </div>
                    ))}
                </div>

                <div className={`text-sm leading-8 mb-5 ${isRetro ? 'font-mono' : 'font-serif'}`}>
                    <div>耗时 {view.rounds} 回合　·　理智 {view.startSanity} → {view.finalSanity}</div>
                    {view.tutorial && <div className={isRetro ? 'text-[#F59E0B]' : 'text-amber-600'}>教程覆盖值不写回档案，仅展示账本。</div>}
                </div>

                {/* 账本：侵蚀 = 战后结束值 − 战前值；撤退回滚。教程 S14 只亮这一块（其余已降透明） */}
                <div className={`mb-6 p-4 text-[12px] font-mono ${isRetro ? 'bg-[#1e293b] border border-[#334155]' : 'bg-slate-50 border border-slate-200'}`}>
                    <div className="font-bold mb-2">侵蚀账本（前 → 后）</div>
                    {Object.keys(view.finalPollution).map(cid => (
                        <div key={cid} className="mb-1">
                            {nameOf(cid)}：{view.startPollution[cid]} → {view.finalPollution[cid]}
                            {view.outcome === 'RETREAT' && <span className="opacity-70">（撤退回滚）</span>}
                        </div>
                    ))}
                </div>

                <button onClick={onClose}
                    className={`w-full py-3 font-bold text-base transition-colors ${isRetro ? 'bg-[#F59E0B] text-black hover:bg-amber-400 rounded-none font-mono' : 'bg-slate-800 text-white hover:bg-slate-700 rounded-sm'}`}>
                    {view.tutorial ? '结束教程' : '返回'}
                </button>
            </div>
        </div>
    );
};
