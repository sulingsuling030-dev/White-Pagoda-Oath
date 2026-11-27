// ============================================================
// engine/tideCombat.ts — 虫潮战 · 规则内核（纯函数，零 React / 零 DOM / 零 content）
//
// 【模块约定 R1–R5（与疏导战 combat.ts 同款纪律）】
//   1. 只 `import type` 自 ../types.ts；运行时依赖仅同为纯模块的 ./statChanges.ts
//   2. 不建 enum（指令 / 档位 / 结局 / 攻击模式都是字符串字面量联合）
//   3. 数据全部由参数传入（globals / tiers / 波次 / 覆盖表 / 阈值），本文件不认识任何具体角色
//   4. 全程零随机：同一份输入 + 同一串指令 = 同一个结果（禁随机源，静态门禁扫描）
//   5. 结算走 engine/statChanges.ts 的 StatChange 口径（0-100 截断），不另起一套
//
// 【角色增删低耦合·硬保险】全文静态禁出现任何具体角色 id 字面量（含注释）。
//   所有角色相关判定只读传入的 Record<string, …> 与 characterId: string。
//
// 【术语陷阱】本文件的 player.shielding = 玩家屏障（减伤）；哨兵快照刻意不含
//   角色心防字段（心防休眠），createTideCombat 产出的快照没有该键。
//
// 【十二步回合流程】设计案 §2.2 写死，见 stepTideWave。
// ============================================================

import type {
    TideSentinelSnapshot, TidePlayerSnapshot, TideGlobalConfig, TideBondTier,
    TideDefy, TideDefyTable, TideSootheRules, TidePollutionRising,
    ObeyTier, AttackPattern, TideCommand, TideOutcome, TideLoseReason, TideWinReason,
    TideEncounter, TideTutorialOverride, TideSetup, TideContext, TideOrder,
    TideCombatState, TideResolution, GameState, StatChange, TideRewardBlock, TideWave,
    TideFormId, TideFormConfig, TideRole, TideRoleThresholds, TideSynergyId,
    TideSynergyConfig, TideHpConfig, TideIndividualOrder, TideHpView,
} from '../types.ts';
import { clampStat, applyStatChanges } from './statChanges.ts';

// ---------------------------------------------------------------
// 表15/15b/16/17 内置合法缺省（tides.json 未配该表时不崩；正式口径仍以数据为准）
// ---------------------------------------------------------------

const DEFAULT_FORMS: TideFormConfig[] = [
    { formId: 'ASSAULT', name: '强攻阵', outputScale: 1.2, outputRoleBonus: 1.2, lineDamageScale: 1.1, sanityScale: 1.0, pollutionScale: 1.0, defyDrag: 0.8, defySanityScale: 1.0, holdPollutionScale: 0.5, tutorialUnlocked: true },
    { formId: 'AEGIS', name: '守护阵', outputScale: 0.6, outputRoleBonus: 1.0, lineDamageScale: 0.6, sanityScale: 0.7, pollutionScale: 1.0, defyDrag: 0.8, defySanityScale: 0.8, holdPollutionScale: 0.5, tutorialUnlocked: true },
    { formId: 'SKIRMISH', name: '游猎阵', outputScale: 0.9, outputRoleBonus: 1.0, lineDamageScale: 1.0, sanityScale: 1.0, pollutionScale: 0.6, defyDrag: 1.0, defySanityScale: 1.0, holdPollutionScale: 0.5, tutorialUnlocked: false },
];
const DEFAULT_ROLE_THRESHOLDS: TideRoleThresholds = {
    outputRoleMinBrutality: 60, guardRoleMaxPollution: 40, guardRoleMaxParanoia: 70, synergyMinCraving: 50,
};
const DEFAULT_SYNERGY: TideSynergyConfig = {
    pincerScale: 1.3, pincerSynergyBonus: 0.05, doubleSootheMaxTargets: 2,
    rotatePollutionScale: 0.7, steadyReduce: 0.1, steadyGuardBonus: 0.03, soloLineHit: 10,
};
const DEFAULT_HP_CONFIG: TideHpConfig = { presentationMode: 'AGGREGATE', perUnit: 5, waveBannerTemplate: '第{N}波虫潮涌来！' };

/** 三档战术阵查表：缺数据回内置缺省（角色增删/老数据友好） */
const formConfigOf = (forms: TideFormConfig[] | undefined, id: TideFormId): TideFormConfig =>
    (forms ?? DEFAULT_FORMS).find(f => f.formId === id) ?? DEFAULT_FORMS.find(f => f.formId === id)!;

// ---------------------------------------------------------------
// 数值→定位映射（v2.0 §2.3.4）。判定优先级 OUTPUT > GUARD > SYNERGY；
// 全部按传入阈值实时判定，引擎零具体角色 id、零硬编码阈值。
// ---------------------------------------------------------------
export const roleOf = (
    s: TideSentinelSnapshot,
    team: TideSentinelSnapshot[],
    th: TideRoleThresholds | undefined,
): TideRole | null => {
    const t = th ?? DEFAULT_ROLE_THRESHOLDS;
    if (s.brutality >= t.outputRoleMinBrutality) return 'OUTPUT';
    if (s.pollution <= t.guardRoleMaxPollution && s.paranoia <= t.guardRoleMaxParanoia) return 'GUARD';
    const maxCraving = Math.max(...team.map(x => x.craving));
    if (s.craving === maxCraving && s.craving >= t.synergyMinCraving) return 'SYNERGY';
    return null;
};

// ---------------------------------------------------------------
// 虫潮总血条（v2.0 §2.4.1）：唯一口径纯函数，UI 只消费不算数
// ---------------------------------------------------------------
export const tideHpOf = (
    cs: Pick<TideCombatState, 'waveIndex' | 'waveDurability'>,
    waves: TideWave[],
    hpConfig?: TideHpConfig,
): TideHpView => {
    const cfg = hpConfig ?? DEFAULT_HP_CONFIG;
    const idx = Math.min(cs.waveIndex, waves.length - 1);
    // 本波已清空且不是末波时，stepTideWave 已推进 waveIndex；末波清空时剩余按 0 记
    const currentRemain = Math.max(0, cs.waveDurability);
    const future = waves.slice(idx + 1).reduce((sum, w) => sum + w.durability, 0);
    const total = waves.reduce((sum, w) => sum + w.durability, 0);
    const waveDur = waves[idx]?.durability ?? 0;
    const currentCleared = cs.waveDurability <= 0 && idx >= waves.length - 1;
    const aggregate = Math.max(0, currentRemain) + future;
    const hp = cfg.presentationMode === 'WAVE_LOCAL'
        ? Math.max(0, currentRemain)
        : (currentCleared ? 0 : aggregate);
    const maxHp = cfg.presentationMode === 'WAVE_LOCAL' ? waveDur : total;
    const perWave = waves.map((w, i) => ({
        durability: w.durability,
        remain: i < idx ? 0 : i === idx ? (currentCleared ? 0 : Math.max(0, cs.waveDurability)) : w.durability,
    }));
    return {
        currentWaveRemain: Math.max(0, currentRemain),
        futureWavesTotal: future,
        total,
        waveIndex: idx,
        waveCount: waves.length,
        hp,
        maxHp,
        bugsLeft: Math.ceil(hp / (cfg.perUnit > 0 ? cfg.perUnit : 1)),
        perWave,
    };
};

// ---------------------------------------------------------------
// 服从度 / 分档 / 查表（§4.2 前四个函数）
// ---------------------------------------------------------------

/**
 * 服从度 = clamp(round(base + 好感×kCraving + 疏导力×kEmpathy
 *                      − 固执×kParanoia − 侵蚀×kPollution) + 疏导加成, 0, 100)
 *
 * 【羁绊加成已删除】公式只有这五类数值项，好感只通过 kCraving 计入一次。
 * obeyBonus 是战场疏导窗口期的独立加成（sootheObeyBonus），不是羁绊加成；
 * 普通快照 obeyBonus=0 时，本函数严格等于手算表公式。
 * 完全不读角色心防（心防休眠）。
 */
export const obeyOf = (
    s: TideSentinelSnapshot,
    p: TidePlayerSnapshot,
    g: TideGlobalConfig,
): number => {
    const base = g.base
        + s.craving * g.kCraving
        + p.empathy * g.kEmpathy
        - s.paranoia * g.kParanoia
        - s.pollution * g.kPollution;
    return clampStat(Math.round(base) + s.obeyBonus);
};

/** 三档：≥ tierObey 依令 / ≥ tierDiscount 打折 / 其余抗命（含等号） */
export const obeyTierOf = (obey: number, g: TideGlobalConfig): ObeyTier =>
    obey >= g.tierObey ? 'OBEY' : obey >= g.tierDiscount ? 'DISCOUNT' : 'DEFY';

/** 羁绊分档：取 minCraving ≤ 当前好感的最大一档（按阈值升序查）；空表兜底首档 */
export const bondTierOf = (craving: number, tiers: TideBondTier[]): TideBondTier => {
    const sorted = [...tiers].sort((a, b) => a.minCraving - b.minCraving);
    let hit: TideBondTier | null = null;
    for (const t of sorted) {
        if (craving >= t.minCraving) hit = t; else break;
    }
    return hit ?? sorted[0] ?? { minCraving: 0, label: '', strengthScale: 1 };
};

/** 教程覆盖：按角色 id 字符串纯查表，无配置返回 null（合法缺省）；非教程战调用也安全（表为空） */
export const tutorialOverrideOf = (
    tide: TideEncounter,
    characterId: string,
): TideTutorialOverride | null =>
    tide.tutorialOverrides[characterId] ?? null;

// ---------------------------------------------------------------
// 第三轮新增三函数：失能 / 侵蚀上升 / 战场疏导
// ---------------------------------------------------------------

/** 失能判定：侵蚀 ≥ 阈值 → false（本场失能，≠ 抗命）。阈值只读传入 rules */
export const canBattle = (s: TideSentinelSnapshot, rules: TidePollutionRising): boolean =>
    s.pollution < rules.disableThreshold;

/**
 * 按攻击模式算侵蚀上升增量（设计案 §2.4，触发源全部来自攻击模式）：
 *   BITE   → 对传入目标（UI/波次脚本定，站位 P2 才细分，P1 取首位）每人 +biteGain × attackScale
 *   MIST   → 对 targets 每人 +mistGain × attackScale
 *   SHRIEK → 哨兵侵蚀增量为 0（只冲玩家理智，另算）
 * 返回 { [characterId]: 增量 }，由 stepTideWave 叠加后按 pollutionMin/Max 截断。
 * 零随机、零具体角色 id —— 目标由调用方传入的 targets 决定。
 */
export const risingPollutionOf = (
    pattern: AttackPattern,
    targets: TideSentinelSnapshot[],
    rules: TidePollutionRising,
    attackScale: number,
): Record<string, number> => {
    const out: Record<string, number> = {};
    if (pattern === 'SHRIEK') return out;
    const gain = pattern === 'BITE' ? rules.biteGain : rules.mistGain;
    for (const t of targets) {
        out[t.characterId] = gain * attackScale;
    }
    return out;
};

/**
 * 战场疏导（指定目标 + 限时窗口 + 有限降幅，零随机；设计案 §2.3.1）：
 *   · 新目标 / 无窗口 → 开窗口 roundsLeft = sootheWindowRounds
 *   · 窗口已尽（roundsLeft ≤ 0）→ 超时失效：不降侵蚀、不扣体力（Δ 全 0）
 *   · 窗口内：目标侵蚀 −soothePerRound（clamp 到 0）、服从加成 +sootheObeyBonus、
 *             扣体力 sootheStaminaCost（占本回合指令位，由调用方保证）
 *   · 侵蚀被压到阈值下 → 自动解除失能；压不到 → 继续失能（可再次疏导）
 *   · 不保证压到阈值下——"能降多少算多少"
 * targetId 由玩家在 UI 点选传入，引擎只认字符串 id。
 */
export const sootheInBattle = (
    cs: TideCombatState,
    targetId: string,
    rules: TideSootheRules,
    disableThreshold: number,
): TideCombatState => {
    // 窗口判定：同目标沿用、换目标或无窗口则新开
    // 变量名刻意避开 window：静态门禁会把裸 window 当 DOM 触碰扫描
    const sootheWindow = (cs.soothe && cs.soothe.targetId === targetId)
        ? cs.soothe
        : { targetId, roundsLeft: rules.sootheWindowRounds };
    // 超时失效：不动哨兵、不动玩家
    if (sootheWindow.roundsLeft <= 0) return cs;

    const sentinels = cs.sentinels.map(s => {
        if (s.characterId !== targetId) return s;
        const pollution = clampStat(s.pollution - rules.soothePerRound);
        return {
            ...s,
            pollution,
            obeyBonus: s.obeyBonus + rules.sootheObeyBonus,
            disabled: pollution < disableThreshold ? false : s.disabled,
        };
    });
    const player: TidePlayerSnapshot = {
        ...cs.player,
        stamina: clampStat(cs.player.stamina - rules.sootheStaminaCost),
    };
    return {
        ...cs,
        sentinels,
        player,
        soothe: { targetId, roundsLeft: sootheWindow.roundsLeft - 1 },
    };
};

// ---------------------------------------------------------------
// 开战 / 输出 / 抗命（§4.2）
// ---------------------------------------------------------------

/** 开战：把实时/教程值快照进 TideCombatState（A′：此后只改这份快照） */
export const createTideCombat = (setup: TideSetup): TideCombatState => {
    const startPollution: Record<string, number> = {};
    for (const s of setup.roster) startPollution[s.characterId] = s.pollution;
    return {
        tideId: setup.tideId,
        tutorial: setup.tutorial,
        guaranteedWin: setup.guaranteedWin,
        // 快照哨兵：只复制已知字段，刻意不含角色心防字段
        sentinels: setup.roster.map(s => ({
            characterId: s.characterId,
            craving: s.craving,
            paranoia: s.paranoia,
            brutality: s.brutality,
            pollution: s.pollution,
            obey: s.obey,
            disabled: s.disabled,
            obeyBonus: s.obeyBonus,
            // 只在教程写了覆盖值时才带这个键：非教程快照形状保持原样（断言钉死）
            ...(s.tutorialForcedObey !== undefined ? { tutorialForcedObey: s.tutorialForcedObey } : {}),
        })),
        player: { ...setup.player },
        line: setup.line,
        waveIndex: 0,
        waveDurability: setup.firstWaveDurability,
        round: 1,
        soothe: null,
        form: null,
        synergyUsed: null,
        individualOrders: [],
        startPollution,
        startSanity: setup.startSanity,
        startPlayer: { ...setup.player },
        outcome: null,
        loseReason: null,
        winReason: null,
        logs: [],
    };
};

/** 强度 = 戾气 × 羁绊强度系数（戾气=我方输出，方向断言 C4/C5 依赖它） */
export const strengthOf = (s: TideSentinelSnapshot, bond: TideBondTier): number =>
    s.brutality * bond.strengthScale;

/**
 * 旧口径兼容映射（v1 指令 → v2.0 战术阵；不留第二套结算内核）：
 *   STRIKE → 强攻阵（无个别指令）；GUARD → 守护阵；SOOTHE → 强攻阵 + 疏导个别指令。
 * 旧调用方传入的 command 仍全部可用；回归断言公式输出不变。
 */
const legacyFormOf = (command: TideCommand, targetId?: string):
    { form: TideFormId; orders: TideIndividualOrder[] } => {
    switch (command) {
        case 'GUARD': return { form: 'AEGIS', orders: [] };
        case 'SOOTHE': return targetId
            ? { form: 'ASSAULT', orders: [{ command: 'SOOTHE', targetId }] }
            : { form: 'ASSAULT', orders: [] };
        case 'RETREAT': return { form: 'ASSAULT', orders: [] };
        default: return { form: 'ASSAULT', orders: [] };
    }
};

/**
 * 逐兵基础输出（阵型系数 × 定位加成 × 服从执行率，设计案 §2.2 ⑥）。
 * 失能兵跳过；抗命不出力；HOLD 专守不输出；疏导目标本回合不输出（在管人）。
 * 返回 { [characterId]: 该兵的裸输出 }，由 stepTideWave 汇总乘协同/拖累。
 */
const perSentinelOutput = (
    team: TideSentinelSnapshot[],
    ctx: TideContext,
    form: TideFormConfig,
    holdIds: Set<string>,
    sootheIds: Set<string>,
    tiers: Map<string, ObeyTier>,
): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const s of team) {
        if (s.disabled) continue;
        if (holdIds.has(s.characterId) || sootheIds.has(s.characterId)) continue;
        const tier = tiers.get(s.characterId);
        if (tier === 'DEFY') continue;
        const bond = bondTierOf(s.craving, ctx.bondTiers);
        const str = strengthOf(s, bond);
        const obeyFactor = tier === 'OBEY' ? 1 : (s.obey / 100);
        const role = roleOf(s, team, ctx.roleThresholds);
        const roleBonus = role === 'OUTPUT' ? form.outputRoleBonus : 1;
        out[s.characterId] = str * obeyFactor * form.outputScale * roleBonus;
    }
    return out;
};

/**
 * 本波输出 → 削波次耐久（旧口径兼容包装）。
 * v2.0 起真正口径在 stepTideWave ⑥：阵型系数 × 定位加成 × 协同 × 拖累 × wave.scale。
 * 本函数保留导出供旧调用方/断言用：按强攻阵无个别指令口径汇总。
 */
export const damageOfWave = (
    wave: TideWave,
    team: TideSentinelSnapshot[],
    ctx: TideContext,
): number => {
    const tiers = new Map<string, ObeyTier>(team.map(s =>
        [s.characterId, s.disabled ? 'DEFY' as ObeyTier : obeyTierOf(s.obey, ctx.g)] as const));
    const form = formConfigOf(ctx.forms, 'ASSAULT');
    const outputs = perSentinelOutput(team, ctx, form, new Set(), new Set(), tiers);
    return Math.round(Object.values(outputs).reduce((a, b) => a + b, 0) * wave.scale);
};

/** 抗命行为：零随机按 `${command}_${tier}` 取表；缺表返回合法缺省（浪费行动、无效果） */
export const defyBehaviorOf = (
    command: TideCommand,
    tier: ObeyTier,
    table: TideDefyTable,
): TideDefy =>
    table[`${command}_${tier}`] ?? { kind: 'WASTE', changes: [], log: '' };

// ---------------------------------------------------------------
// 一回合十二步（§2.2）—— 纯函数，不改入参
// ---------------------------------------------------------------

/** 把一组 StatChange 施加到战斗快照（走 clampStat 口径），返回新的 sentinels / player */
const applyChangesToCombat = (
    sentinels: TideSentinelSnapshot[],
    player: TidePlayerSnapshot,
    changes: StatChange[],
): { sentinels: TideSentinelSnapshot[]; player: TidePlayerSnapshot } => {
    let nextPlayer = player;
    let nextSentinels = sentinels;
    for (const ch of changes) {
        if (ch.target === 'PLAYER') {
            const key = ch.stat as string;
            const cur = (nextPlayer as unknown as Record<string, unknown>)[key];
            if (typeof cur === 'number') {
                nextPlayer = { ...nextPlayer, [key]: clampStat(cur + ch.value) } as TidePlayerSnapshot;
            }
        } else {
            const cid = ch.target as string;
            const key = ch.stat as string;
            nextSentinels = nextSentinels.map(s => {
                if (s.characterId !== cid) return s;
                const cur = (s as unknown as Record<string, unknown>)[key];
                if (typeof cur !== 'number') return s;
                return { ...s, [key]: clampStat(cur + ch.value) } as TideSentinelSnapshot;
            });
        }
    }
    return { sentinels: nextSentinels, player: nextPlayer };
};

/**
 * 走一个波次回合（v2.0 两层指令：选阵 ③a → 个别指令(≤2) ③b/④ → 协同 ③c → 结算）。
 * 战斗已结束时任何指令都不改变状态。纯函数：不改入参。
 * 旧口径 command（STRIKE/GUARD/SOOTHE/RETREAT）经 legacyFormOf 兼容映射到战术阵，行为连续。
 * 独立疏导窗口（v2.1）：弹窗期战斗暂停，UI 在窗口内逐次调 sootheInBattle（−D/次），
 * 关窗后本回合的 SOOTHE 个别指令照常走 ④（已压降幅生效，无零损失分支）。
 */
export const stepTideWave = (
    cs: TideCombatState,
    ctx: TideContext,
    order: TideOrder,
    _dice?: number,
): TideCombatState => {
    if (cs.outcome !== null) return cs;

    const wave = ctx.waves[cs.waveIndex];
    if (!wave) {
        // 没有波次脚本（数据不全）：防御性判胜，不推进到越界
        return { ...cs, outcome: 'WIN' };
    }
    const syn = ctx.synergy ?? DEFAULT_SYNERGY;

    // ② 刷新失能：侵蚀 ≥ 阈值 → disabled（失能 ≠ 抗命）
    let sentinels = cs.sentinels.map(s => ({
        ...s,
        obeyBonus: 0, // 每回合重置疏导服从加成（窗口期由步骤④重新叠加）
        disabled: !canBattle(s, ctx.pollutionRising),
    }));
    let player = { ...cs.player };
    let logs = [...cs.logs];
    let soothe = cs.soothe;
    let line = cs.line;

    // 撤退：旧口径 RETREAT 独立按钮，不占阵型位
    if (order.command === 'RETREAT' && !order.form) {
        return { ...cs, sentinels, player, logs, outcome: 'RETREAT' };
    }

    // ③a 全队战术阵（旧 command 兼容映射）
    const legacy = legacyFormOf(order.command, order.targetId);
    const formId: TideFormId = order.form ?? legacy.form;
    const orders: TideIndividualOrder[] =
        (order.form ? (order.orders ?? []) : legacy.orders).slice(0, 2); // 个别指令 ≤2
    const form = formConfigOf(ctx.forms, formId);
    const holdIds = new Set(orders.filter(o => o.command === 'HOLD').map(o => o.targetId));
    const sootheOrders = orders.filter(o => o.command === 'SOOTHE');
    const sootheIds = new Set(sootheOrders.map(o => o.targetId));

    // 单哨兵脆弱性（表16 soloLineHit）：编队仅 1 人且开局即失能 → 防线直接吃一次额外冲击
    if (cs.sentinels.length === 1 && sentinels.every(s => s.disabled)) {
        line = Math.max(0, line - syn.soloLineHit);
        logs.push(`[失能] 唯一的哨兵倒下了——防线直接吃了一次冲击（−${syn.soloLineHit}）。`);
    }

    // ③b/④ 个别指令·疏导结算（窗口内每回合 −D，超窗口失效；双导=两条疏导指令、体力自然 ×2）
    for (const so of sootheOrders) {
        if (typeof so.appliedRounds === 'number') {
            // v2.1 独立疏导窗口已结算的指令：弹窗期已扣侵蚀/体力/窗口回合，
            // 这里只恢复被 ② 清零的窗口服从加成，不二次扣侵蚀与体力。
            sentinels = sentinels.map(s =>
                s.characterId === so.targetId
                    ? { ...s, obeyBonus: s.obeyBonus + ctx.sootheRules.sootheObeyBonus }
                    : s);
            continue;
        }
        const after = sootheInBattle(
            { ...cs, sentinels, player, soothe, line },
            so.targetId,
            ctx.sootheRules,
            ctx.pollutionRising.disableThreshold,
        );
        sentinels = after.sentinels;
        player = after.player;
        soothe = after.soothe;
    }

    // ⑤ 逐兵算服从 → 判定（失能兵跳过：不参与判定、不出力、无抗命日志）
    // 教程战例外：服从度取教程覆盖块写进快照的 obey 值（叠加窗口加成），三档与档案无关。
    const tiers = new Map<string, ObeyTier>();
    let defyCount = 0;
    for (const s of sentinels) {
        if (s.disabled) continue;
        const obey = cs.tutorial
            ? clampStat((s.tutorialForcedObey ?? s.obey) + s.obeyBonus)
            : obeyOf(s, player, ctx.g);
        const tier = obeyTierOf(obey, ctx.g);
        s.obey = obey;
        tiers.set(s.characterId, tier);
        if (tier === 'DEFY') {
            defyCount += 1;
            // 抗命行为表按「指令_档」查：疏导个别指令抗命 → SOOTHE_*，守护阵随阵 → GUARD_*，其余 → STRIKE_*
            const defyKey: TideCommand = sootheIds.has(s.characterId)
                ? 'SOOTHE'
                : formId === 'AEGIS' ? 'GUARD' : 'STRIKE';
            const behavior = defyBehaviorOf(defyKey, tier, ctx.defyBehaviors);
            const applied = applyChangesToCombat(sentinels, player, behavior.changes);
            sentinels = applied.sentinels;
            player = applied.player;
            if (behavior.log) logs.push(`[抗命] ${behavior.log}`);
        }
    }

    // ③c 协同战术（游猎阵禁协同；单人编队一项都没有）
    let synergyUsed: TideSynergyId | null = null;
    const outputs = perSentinelOutput(sentinels, ctx, form, holdIds, sootheIds, tiers);
    let totalOut = Object.values(outputs).reduce((a, b) => a + b, 0);
    const acting = sentinels.filter(s =>
        !s.disabled && !holdIds.has(s.characterId) && !sootheIds.has(s.characterId));
    // 夹击对：两名在场输出位（打折档也算在场出力；抗命不出力、专守/疏导不在场）
    const pincerPair = acting.filter(s =>
        roleOf(s, sentinels, ctx.roleThresholds) === 'OUTPUT');
    if (formId !== 'SKIRMISH' && sentinels.length > 1) {
        if (order.synergy === 'PINCER' && pincerPair.length >= 2) {
            synergyUsed = 'PINCER';
            // 两名输出位伤害合计 ×pincerScale；协同位在场再 ×(1+pincerSynergyBonus)
            const pairSum = pincerPair.slice(0, 2)
                .reduce((a, s) => a + (outputs[s.characterId] ?? 0), 0);
            const hasSyn = acting.some(s => roleOf(s, sentinels, ctx.roleThresholds) === 'SYNERGY');
            const pairMul = syn.pincerScale * (hasSyn ? 1 + syn.pincerSynergyBonus : 1);
            totalOut -= pairSum;
            totalOut += pairSum * pairMul;
        } else if (order.synergy === 'ROTATE' && holdIds.size >= 1 && acting.length >= 1) {
            synergyUsed = 'ROTATE';
        }
    }
    if (formId === 'AEGIS' && order.synergy === 'STEADY') {
        const guardActing = acting.filter(s => roleOf(s, sentinels, ctx.roleThresholds) === 'GUARD');
        if (guardActing.length >= 1 && tiers.get(guardActing[0].characterId) === 'OBEY') {
            synergyUsed = 'STEADY';
        }
    }
    if (sootheOrders.length >= Math.max(2, syn.doubleSootheMaxTargets)) {
        synergyUsed = 'DOUBLE_SOOTHE';
    }

    // ⑥ 结算我方输出 → 虫潮总血条明显↓
    // 抗命拖累（表15 defyDrag）：强攻阵一人抗命全阵 ×0.8；游猎阵 defyDrag=1.0 不拖累；
    // 不叠罚（§2.5）：夹击已发动（前提无抗命 pair）时不再乘拖累系数。
    const dragged = defyCount >= 1 && synergyUsed !== 'PINCER';
    let waveDurability = cs.waveDurability
        - Math.round(totalOut * (dragged ? form.defyDrag : 1) * wave.scale);

    // ⑦ 判清波：耐久 ≤ 0 → 波次节点文案（表17 模板）→ 下一波（末波清完留原位，由⑩判胜）
    let waveIndex = cs.waveIndex;
    if (waveDurability <= 0 && waveIndex < ctx.waves.length - 1) {
        waveIndex += 1;
        waveDurability = ctx.waves[waveIndex].durability;
        const tpl = ctx.hpConfig?.waveBannerTemplate ?? DEFAULT_HP_CONFIG.waveBannerTemplate;
        logs.push(`[波次] ${tpl.replace('{N}', String(waveIndex + 1))}`);
    }

    // ⑧ 虫潮行动：SHRIEK 冲理智（守护阵 ×sanityScale + 屏障减伤封顶 + 全阵稳压追加 + 抗命失效半程）；
    //    BITE/MIST 侵蚀↑（游猎阵 ×pollutionScale；专守者 ×holdPollutionScale；交替掩护行动者 ×rotatePollutionScale）
    if (waveDurability > 0) {
        if (wave.pattern === 'SHRIEK') {
            const rawHit = Math.round(10 * wave.scale);
            let scaled = rawHit * form.sanityScale;
            if (synergyUsed === 'STEADY') scaled *= (1 - syn.steadyReduce);
            if (defyCount >= 1) scaled *= form.defySanityScale;
            const scaledR = Math.round(scaled);
            const reduce = formId === 'AEGIS'
                ? Math.min(Math.floor(player.shielding / 10), scaledR)
                : 0;
            player = { ...player, sanity: clampStat(player.sanity - (scaledR - reduce)) };
        } else {
            // BITE 单体（取编队首位）；MIST 全队
            const targets = wave.pattern === 'BITE'
                ? sentinels.slice(0, 1)
                : sentinels;
            const inc = risingPollutionOf(wave.pattern, targets, ctx.pollutionRising, wave.scale);
            sentinels = sentinels.map(s => {
                const base = inc[s.characterId];
                if (base === undefined) return s;
                let v = base * form.pollutionScale;
                if (holdIds.has(s.characterId)) v *= form.holdPollutionScale;
                if (synergyUsed === 'ROTATE' && !holdIds.has(s.characterId)
                    && !sootheIds.has(s.characterId) && !s.disabled) {
                    v *= syn.rotatePollutionScale;
                }
                return { ...s, pollution: clampStat(s.pollution + v) };
            });
        }
    }

    // ⑨ 再判失能：⑧ 中越阈者本回合起失能
    sentinels = sentinels.map(s => ({
        ...s,
        disabled: !canBattle(s, ctx.pollutionRising),
    }));

    // ⑩ 判胜：所有波清空 且 理智>0 且 防线>0
    const cleared = waveDurability <= 0 && waveIndex >= ctx.waves.length - 1;
    if (cleared && player.sanity > 0 && line > 0) {
        return {
            ...cs, sentinels, player, logs, soothe, waveDurability, waveIndex,
            line, form: formId, synergyUsed, individualOrders: orders,
            outcome: 'WIN',
            winReason: 'CLEARED',
        };
    }

    // ⑪ 判败（教程必胜保底：guaranteedWin 时忽略败北）
    if (!cs.guaranteedWin) {
        if (player.sanity <= 0) {
            return {
                ...cs, sentinels, player, logs, soothe, waveDurability, waveIndex,
                line, form: formId, synergyUsed, individualOrders: orders,
                outcome: 'LOSE', loseReason: 'SANITY',
            };
        }
        if (line <= 0) {
            return {
                ...cs, sentinels, player, logs, soothe, waveDurability, waveIndex,
                line, form: formId, synergyUsed, individualOrders: orders,
                outcome: 'LOSE', loseReason: 'LINE',
            };
        }
    }

    // ⑫ 回合 += 1，判回合耗尽。
    // 【缺陷修复 · 真机走查 2026-11（v2.2 二修）】回合耗尽必须终止战斗（否则教程后期全阵失能
    //   会无限循环、outcome 永远为 null、UI 确认按钮永远不禁用），但结局按 guaranteedWin 分流：
    //   · 教程战 guaranteedWin=true → 判胜 WIN + winReason='HELD_OUT'（守到天黑）：
    //     教学目标（认数值/三档/疏导/协同/换阵）在回合耗尽前已全部展示完毕，
    //     玩家不该因为「没打死」而在教学关失败——这是 tutorialSetup 必胜保底承诺的语义。
    //   · 非教程场保持原修复：outcome='LOSE' + loseReason='TIMEOUT'
    //     （UI 结果卡「败 · 回合耗尽」、rewardsFor 路由 onLoseTimeout 均按此口径）。
    const round = cs.round + 1;
    if (round > ctx.g.roundLimit) {
        if (cs.guaranteedWin) {
            return {
                ...cs, sentinels, player, logs, soothe, waveDurability, waveIndex,
                line, form: formId, synergyUsed, individualOrders: orders, round,
                outcome: 'WIN', winReason: 'HELD_OUT', loseReason: null,
            };
        }
        return {
            ...cs, sentinels, player, logs, soothe, waveDurability, waveIndex,
            line, form: formId, synergyUsed, individualOrders: orders, round,
            outcome: 'LOSE', loseReason: 'TIMEOUT', winReason: null,
        };
    }
    return {
        ...cs, sentinels, player, logs, soothe, waveDurability, waveIndex,
        line, form: formId, synergyUsed, individualOrders: orders, round,
    };
};

// ---------------------------------------------------------------
// 结算（§5：A′ 唯一落账点）
// ---------------------------------------------------------------

/** 按结局挑收益块：败的三成因走不同块（含防线崩 onLoseLine） */
export const rewardsFor = (
    tide: TideEncounter,
    outcome: TideOutcome,
    loseReason: TideLoseReason | null,
): TideRewardBlock => {
    if (outcome === 'WIN') return tide.rewards.onWin;
    if (outcome === 'RETREAT') return tide.rewards.onRetreat;
    if (loseReason === 'SANITY') return tide.rewards.onLoseSanity;
    if (loseReason === 'LINE') return tide.rewards.onLoseLine;
    return tide.rewards.onLoseTimeout;
};

/** 过滤掉 changes 里的 pollution 项（收益块不含侵蚀；侵蚀只走结束快照写回） */
const withoutPollution = (changes: StatChange[]): StatChange[] =>
    (changes ?? []).filter(c => c.stat !== 'pollution');

/** 过滤掉 changes 里的 sanity 项（收益块不含理智；理智只走结束快照写回，避免二次加减） */
const withoutSanity = (changes: StatChange[]): StatChange[] =>
    (changes ?? []).filter(c => c.stat !== 'sanity');

/**
 * 结算一场已结束的战斗。
 * 【侵蚀例外】finalPollution = 结束快照各兵侵蚀（唯一写回来源）；撤退 = 战前快照。
 * 【理智例外】finalSanity = 结束快照玩家理智（唯一写回来源）；撤退 = 战前 startSanity。
 *   教程战照常取结束值——教程覆盖只隔离角色数值与侵蚀覆盖，战斗内掉的理智是真实代价。
 * 收益块的 pollution / sanity 变化显式忽略（即使旧数据混入也不生效）。
 */
export const resolveTide = (cs: TideCombatState, tide: TideEncounter): TideResolution => {
    const outcome: TideOutcome = cs.outcome ?? 'RETREAT';
    const r = rewardsFor(tide, outcome, cs.loseReason);

    const finalSanity = outcome === 'RETREAT'
        ? clampStat(cs.startSanity)
        : clampStat(cs.player.sanity);
    const finalPollution: Record<string, number> = {};
    const changes: StatChange[] = [...withoutSanity(withoutPollution(r.playerChanges))];
    for (const s of cs.sentinels) {
        const endPollution = outcome === 'RETREAT'
            ? (cs.startPollution[s.characterId] ?? s.pollution)
            : s.pollution;
        finalPollution[s.characterId] = clampStat(endPollution);
        const per = r.perSentinelChanges[s.characterId] ?? [];
        changes.push(...withoutSanity(withoutPollution(per)));
    }

    return {
        tideId: cs.tideId,
        tutorial: cs.tutorial,
        outcome,
        loseReason: cs.loseReason,
        winReason: (outcome === 'WIN' ? cs.winReason ?? 'CLEARED' : null) as TideWinReason | null,
        finalPollution,
        finalSanity,
        changes,
        lineDelta: r.lineDelta,
        setFlags: { ...r.setFlags },
        nextEventId: r.nextEventId,
        timeCost: r.timeCost,
    };
};

/**
 * 把结算结果落到 GameState（A′ 唯一落账点），纯函数不就地改入参。
 * 【侵蚀写回】非撤退且非教程：characters[].pollution = finalPollution（结束快照值，clamp 截断）。
 *   撤退：跳过（档案保持战前值 = 回滚）；教程：跳过（教程覆盖值不写回长期养成）。
 * 【理智写回】非撤退：player.sanity = finalSanity（结束快照值，clamp 截断）。
 *   教程照常写回——教程覆盖只隔离角色数值与侵蚀覆盖，战斗内掉的理智是真实代价，无"覆盖虚构值"一说。
 *   撤退：跳过（档案保持战前理智 = 回滚）。
 * 其余字段走 applyStatChanges 的 StatChange 口径。
 */
export const applyTideResult = (state: GameState, res: TideResolution): GameState => {
    const shouldWritePollution = res.outcome !== 'RETREAT' && !res.tutorial;
    let characters = state.characters;
    if (shouldWritePollution) {
        characters = { ...state.characters };
        for (const [cid, pollution] of Object.entries(res.finalPollution)) {
            const key = cid as keyof typeof characters;
            const char = characters[key];
            if (char) {
                characters[key] = { ...char, pollution: clampStat(pollution) };
            }
        }
    }
    // 理智：与侵蚀同构的结束快照写回，但教程不隔离（教程内消耗是真实战斗代价）
    let player = state.player;
    if (res.outcome !== 'RETREAT') {
        player = { ...state.player, sanity: clampStat(res.finalSanity) };
    }
    const withStats = applyStatChanges({ ...state, characters, player }, res.changes);
    return {
        ...withStats,
        flags: { ...withStats.flags, ...res.setFlags },
    };
};
