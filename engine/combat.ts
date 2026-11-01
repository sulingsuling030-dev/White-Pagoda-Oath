// ============================================================
// engine/combat.ts — 精神域疏导战 · 回合结算（纯函数）
//
// 【模块约定 R1–R5】
//   1. 只 `import type` 自 ../types.ts —— 不 import content/、不碰 React/DOM
//   2. 不建 enum（CombatCommand / CombatOutcome 都是字符串字面量联合）
//   3. 数据全部由参数传入（角色数值 / 玩家数值 / globals / tiers），本文件不认识任何具体角色
//   4. 全程零随机：同一份输入 + 同一串指令 = 同一个结果（可手算、可复现、可断言）
//   5. 结算走 engine/statChanges.ts 的 StatChange 口径（0-100 截断），不另起一套
//
// 【逐回合结算顺序】照设计案 v0.2 §3 写死，一步都不能挪：
//   ① 判档取回涨 → ② 玩家行动 → ③ 结算玩家行动 → ④ 判胜（敌人本回合不出手）
//   → ⑤ 敌人行动 → ⑥ 判败（理智 ≤ 0）→ ⑦ 侵蚀度回涨 → ⑧ round += 1 → ⑨ 判败（超回合）
//
// 【术语陷阱】shielding 两侧同名不同义，本文件一律写全：
//   ctx.playerShielding = 玩家屏障（减伤 ×(1 − s/200)，屏障回复 +⌊s/25⌋）
//   cs.shielding        = 角色心防（抗性，疏导量 −⌊心防/20⌋，安抚剥的也是它）
// ============================================================

import type {
    CombatCommand, CombatGlobalConfig, CombatTier, CombatState, CombatEncounter,
    CombatRewards, CombatOutcome, CombatLoseReason, CombatDaily, CombatEntry,
    CharacterId, GameState, StatChange,
} from '../types.ts';
import { clampStat, applyStatChanges } from './statChanges.ts';

// ---------------------------------------------------------------
// 输入
// ---------------------------------------------------------------

/** 开战快照：敌人的数值 100% 来自 characters.json 的实时值，战斗不持有自己的副本 */
export interface CombatSetup {
    encounterId: string;
    characterId: CharacterId;
    /** 角色当前侵蚀度 */
    pollution: number;
    /** 角色当前心防 */
    shielding: number;
    /** 玩家当前理智（A′：进战斗时快照一份，出去时一次性写回） */
    sanity: number;
}

/** 一场战斗里不变的输入。角色戾气/好感与玩家疏导力/屏障在战斗中都不变，只有心防会被安抚剥 */
export interface CombatContext {
    g: CombatGlobalConfig;
    tiers: CombatTier[];
    /** 角色戾气 —— 决定每回合承伤 */
    brutality: number;
    /** 角色好感 —— 疏导与安抚的共同输入 */
    craving: number;
    /** 玩家疏导力 */
    empathy: number;
    /** 玩家屏障 */
    playerShielding: number;
}

// ---------------------------------------------------------------
// 单回合的六个量（全部照 §2.1 的公式，取整口径：只有公式里写了 ⌊⌋ 的用 floor，其余 round）
// ---------------------------------------------------------------

/** 查档：取第一档「上界 ≥ 当前侵蚀度」的分档（§2.2：40/60/80/100） */
export const tierOf = (pollution: number, tiers: CombatTier[]): CombatTier | null => {
    const sorted = [...tiers].sort((a, b) => a.maxPollution - b.maxPollution);
    return sorted.find(t => pollution <= t.maxPollution) ?? sorted[sorted.length - 1] ?? null;
};

/** 本回合的侵蚀度回涨量 */
export const regenOf = (pollution: number, tiers: CombatTier[]): number => {
    const t = tierOf(pollution, tiers);
    return t ? t.regen : 0;
};

/**
 * 疏导量 D = max(sootheMin, sootheBase + ⌊疏导力/empathyDiv⌋ + ⌊好感/cravingDiv⌋ − ⌊心防/shieldDiv⌋)
 *
 * @param charShielding 传「本场当前的心防」（安抚会剥它），不是角色档案里的原始值
 */
export const sootheAmount = (ctx: CombatContext, charShielding: number): number => {
    const g = ctx.g;
    const raw = g.sootheBase
        + Math.floor(ctx.empathy / g.empathyDiv)
        + Math.floor(ctx.craving / g.cravingDiv)
        - Math.floor(charShielding / g.shieldDiv);
    // sootheMin 是「不死锁」的数学保证：再高的心防也永远留着一条能推动的路
    return Math.max(g.sootheMin, raw);
};

/** 安抚的直接输出 = pacifyBase + ⌊好感 / pacifyCravingDiv⌋（保底，避免高心防时前几次「白按一下」） */
export const pacifyAmount = (ctx: CombatContext): number =>
    ctx.g.pacifyBase + Math.floor(ctx.craving / ctx.g.pacifyCravingDiv);

/** 承伤 = round((damageBase + ⌊戾气/brutalityDiv⌋) × (1 − 玩家屏障/shieldingDamageScale) × (屏障 ? guardReduce : 1)) */
export const damageOf = (ctx: CombatContext, guarded: boolean): number => {
    const raw = ctx.g.damageBase + Math.floor(ctx.brutality / ctx.g.brutalityDiv);
    const scale = 1 - ctx.playerShielding / ctx.g.shieldingDamageScale;
    return Math.round(raw * scale * (guarded ? ctx.g.guardReduce : 1));
};

/**
 * 屏障回复 = min(guardRecoverBase + ⌊玩家屏障/guardRecoverShieldDiv⌋, 本回合实际承伤)
 *
 * 封顶在「本回合承伤」以内是设计案 §4.2 的写死规则（不是第 18 个参数）：
 * 它让屏障的净收益恒 ≤ 0，从数学上杜绝「进战斗按屏障 = 全游戏最便宜的回理智方式」。
 */
export const guardRecoverOf = (ctx: CombatContext, damage: number): number =>
    Math.min(ctx.g.guardRecoverBase + Math.floor(ctx.playerShielding / ctx.g.guardRecoverShieldDiv), damage);

// ---------------------------------------------------------------
// 开战 / 走一回合
// ---------------------------------------------------------------

/** 开战：把实时值快照进 CombatState（此后战斗中只改这份快照） */
export const createCombat = (setup: CombatSetup): CombatState => ({
    encounterId: setup.encounterId,
    characterId: setup.characterId,
    pollution: setup.pollution,
    startPollution: setup.pollution,
    shielding: setup.shielding,
    sanity: setup.sanity,
    round: 1,
    guarded: false,
    outcome: null,
    loseReason: null,
});

/**
 * 走一个回合。纯函数：不改入参，返回新状态。
 * 战斗已结束时（outcome !== null）任何指令都不改变状态 —— 非法调用静默无效。
 */
export const stepCombat = (
    cs: CombatState,
    ctx: CombatContext,
    cmd: CombatCommand,
): CombatState => {
    if (cs.outcome !== null) return cs;

    const g = ctx.g;
    // ① 判档：用回合开始时的侵蚀度（回涨发生在回合末尾 ⑦，所以本回合压下去的量是完整的）
    const regen = regenOf(cs.pollution, ctx.tiers);

    const next: CombatState = { ...cs, guarded: false };

    // ② ③ 玩家行动
    if (cmd === 'RETREAT') {
        // 立刻结算，敌人本回合不行动
        return { ...next, outcome: 'RETREAT' };
    } else if (cmd === 'SOOTHE') {
        next.pollution = cs.pollution - sootheAmount(ctx, cs.shielding);
    } else if (cmd === 'PACIFY') {
        next.shielding = Math.max(0, cs.shielding - g.pacifyShieldCut);
        next.pollution = cs.pollution - pacifyAmount(ctx);
    } else if (cmd === 'GUARD') {
        next.guarded = true;
    }

    // ④ 判胜：达成胜利的这一回合不挨伤害（「你把人拉回来了，就不该再挨一拳」）
    if (next.pollution <= g.successLine) {
        return { ...next, outcome: 'WIN' };
    }

    // ⑤ 敌人行动
    const damage = damageOf(ctx, next.guarded);
    next.sanity = clampStat(cs.sanity - damage);
    if (next.guarded) next.sanity = clampStat(next.sanity + guardRecoverOf(ctx, damage));

    // ⑥ 判败：理智耗尽
    if (next.sanity <= 0) {
        return { ...next, outcome: 'LOSE', loseReason: 'SANITY' };
    }

    // ⑦ 侵蚀度回涨
    next.pollution = Math.min(100, next.pollution + regen);

    // ⑧ ⑨ 回合推进 + 判败：回合耗尽
    next.round = cs.round + 1;
    if (next.round > g.roundLimit) {
        return { ...next, outcome: 'LOSE', loseReason: 'TIMEOUT' };
    }
    return next;
};

// ---------------------------------------------------------------
// 额度（C4 · rollover）
// ---------------------------------------------------------------

/**
 * 读当日额度。**任何地方都不许直读 combatDaily.used**（C4）：
 * 缺省的 day:1 与真实 player.day 必然不一致，必须容忍它；
 * 同时不信任存档里的数字，手改档 used: 999 不能变成负的可用次数。
 */
export const readCombatQuota = (
    state: GameState,
    dailyLimit: number,
): { day: number; used: number; remaining: number } => {
    const raw = state.combatDaily;
    const day = state.player.day;
    const okDay = typeof raw?.day === 'number' && raw.day === day;
    const rawUsed = okDay && typeof raw?.used === 'number' ? raw.used : 0;
    const used = Math.min(Math.max(0, Math.floor(rawUsed)), Math.max(0, dailyLimit));
    return { day, used, remaining: Math.max(0, dailyLimit - used) };
};

/**
 * 能不能开打：T2 侵蚀度够高 / T3 理智够撑 / T4 当日还有额度。
 * 只收它真正用得到的三个门槛数字，不收整份 globals（免得调用方为了判一次门
 * 去拼一个完整的 CombatEntry —— 那正是「靠 as 强转糊过去」的起手式）。
 */
export const canStartCombat = (input: {
    pollution: number;
    sanity: number;
    used: number;
    /** 该遭遇的入场门槛 */
    entry: Pick<CombatEntry, 'minPollution' | 'minSanity'>;
    dailyLimit: number;
}): boolean =>
    input.pollution >= input.entry.minPollution
    && input.sanity >= input.entry.minSanity
    && input.used < input.dailyLimit;

// ---------------------------------------------------------------
// 结算
// ---------------------------------------------------------------

export interface CombatResolution {
    outcome: CombatOutcome;
    loseReason: CombatLoseReason | null;
    characterId: CharacterId;
    /** 结算后角色的侵蚀度。撤退 = 回滚到进场值（本场进度作废） */
    pollution: number;
    /** 一次性写回玩家的理智（A′：战斗中只改快照，这里才落账） */
    playerSanity: number;
    /** 除侵蚀度与理智外的全部改动，走 StatChange 口径（0-100 截断） */
    changes: StatChange[];
    setFlags: Record<string, boolean>;
    nextEventId: string | null;
    /** 小时。与回合数无关 —— 打满 12 回合也只走一次 advanceTime */
    timeCost: number;
    combatDaily: CombatDaily;
}

/** 按结局挑收益块。败的两种成因走不同块（§5.4：挨打崩了要付更大代价） */
export const rewardsFor = (
    enc: CombatEncounter,
    outcome: CombatOutcome,
    loseReason: CombatLoseReason | null,
): CombatRewards => {
    if (outcome === 'WIN') return enc.rewards.onWin;
    if (outcome === 'RETREAT') return enc.rewards.onRetreat;
    return loseReason === 'SANITY' ? enc.rewards.onLoseSanity : enc.rewards.onLoseTimeout;
};

/**
 * 结算一场已结束的战斗。
 *
 * @param day 开战那一刻的快照天数（C4：额度判定与写入用同一个 day，
 *            避免「23:00 开打、结算时跨天」变成「用今天的额度、扣明天的记录」）
 */
export const resolveCombat = (
    cs: CombatState,
    enc: CombatEncounter,
    quota: { day: number; used: number },
    day: number,
): CombatResolution => {
    const outcome: CombatOutcome = cs.outcome ?? 'RETREAT';
    const r = rewardsFor(enc, outcome, cs.loseReason);

    // 撤退：进度全部作废，侵蚀度回退到进场值；其余三种情形用本场终值
    const base = outcome === 'RETREAT' ? cs.startPollution : cs.pollution;

    const changes: StatChange[] = [
        { target: cs.characterId, stat: 'craving', value: r.craving },
        { target: cs.characterId, stat: 'paranoia', value: r.paranoia },
        { target: cs.characterId, stat: 'brutality', value: r.brutality },
        { target: 'PLAYER', stat: 'empathy', value: r.playerEmpathy },
        { target: 'PLAYER', stat: 'shielding', value: r.playerShielding },
        { target: 'PLAYER', stat: 'merit', value: r.playerMerit },
    ];

    const usedRaw = (typeof quota.used === 'number' && quota.day === day) ? quota.used : 0;

    return {
        outcome,
        loseReason: cs.loseReason,
        characterId: cs.characterId,
        pollution: clampStat(base + r.pollutionDelta),
        playerSanity: clampStat(cs.sanity),
        changes,
        setFlags: { ...r.setFlags },
        nextEventId: r.nextEventId,
        timeCost: r.timeCost,
        // 四种情形一视同仁占额度（撤退也不例外 —— 否则可以零成本试探）
        combatDaily: { day, used: usedRaw + 1 },
    };
};

/**
 * 把结算结果落到 GameState。纯函数，不就地修改入参。
 *
 * 侵蚀度是「设值」不是「增减」（§5.2-1：终值 + pollutionDelta 后 clamp），
 * 所以不走 StatChange 的加法口径；其余全部走 StatChange。
 */
export const applyCombatResult = (state: GameState, res: CombatResolution): GameState => {
    const char = state.characters[res.characterId];
    const characters = char
        ? { ...state.characters, [res.characterId]: { ...char, pollution: clampStat(res.pollution) } }
        : state.characters;

    const withStats = applyStatChanges({ ...state, characters }, res.changes);

    return {
        ...withStats,
        // A′：战斗中只改快照，这里是玩家理智的唯一写入点
        player: { ...withStats.player, sanity: clampStat(res.playerSanity) },
        combatDaily: { ...res.combatDaily },
        flags: { ...withStats.flags, ...res.setFlags },
    };
};
