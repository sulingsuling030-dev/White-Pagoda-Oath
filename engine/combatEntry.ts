// ============================================================
// engine/combatEntry.ts — 战斗入口的判定（纯函数）
//
// 【为什么单独一个文件】
// 战斗的唯一入口是「剧情事件的某个选项携带 startCombatId」（设计案 §1.2 T1）。
// 这个字段的读取点如果住在 engine/eventEngine.ts 里，就装不进 node
// （eventEngine.ts 经 ../constants → content/* 间接 import 了 JSON），
// 断言跑不到 —— 那就是第二个 cooldownHours：声明有、校验有、运行时没人读。
//
// 所以字段 / 读取点 / 断言三件套同批落地，读取点放这个只 import type 的纯模块：
//   engine/combatEntry.ts   ← 本文件（node 装得进来，verify-combat.mjs 直接实跑）
//   types.ts                ← EventChoice.startCombatId
//   scripts/verify-combat.mjs ← 断言
//
// 【职责边界】这里只判「进不进得去」，不跑回合（那是 engine/combat.ts），
// 也不碰 UI。战斗是否正在进行由 UI 的覆盖层拦（CombatState 不入 GameState，
// 从存档里查不到「正在战斗中」这件事）。
// ============================================================

import type {
    GameState, GameEvent, EventChoice,
    CombatEncounter, CombatGlobalConfig, CombatTier,
} from '../types.ts';
import type { CombatSetup, CombatContext } from './combat.ts';
import { readCombatQuota, canStartCombat } from './combat.ts';

/**
 * 读一个选项挂载的战斗 id。
 *
 * undefined / 非字符串 / 空串 / 全空白一律返回 null —— 数据是从 JSON 来的，
 * 编辑器里删掉内容、手改成空串都可能，不能让它们变成一场「id 为空的战斗」。
 */
export const combatIdFromChoice = (choice: EventChoice): string | null => {
    // 选项本身也可能是 undefined（下标越界 / 手改档删了选项）—— 一并挡住，
    // 别让「读一个不存在的选项」变成 TypeError 崩在玩家脸上
    if (choice === null || typeof choice !== 'object') return null;
    const raw = choice.startCombatId;
    if (typeof raw !== 'string') return null;
    return raw.trim() === '' ? null : raw;
};

/** 这一次选择是否会进入战斗（只看选项有没有挂战斗；能不能打由 canStartCombat 判） */
export const shouldEnterCombat = (event: GameEvent, choiceIndex: number): boolean => {
    const choice = event.choices[choiceIndex];
    return choice === undefined ? false : combatIdFromChoice(choice) !== null;
};

/**
 * 完整的入场判定：T1（选项挂了战斗）+ T2/T3（数值门槛）+ T4（当日额度）。
 *
 * @param encEntry 该遭遇的 entry（minPollution / minSanity）
 * @param g        combats.json 的 globals
 * @param charPollution 该角色**当前**侵蚀度（敌人强度 100% 读实时档案）
 * @param charId   要判定哪个角色（默认取事件关联的 role，由调用方传）
 */
export const canStartCombatFromEvent = (input: {
    state: GameState;
    event: GameEvent;
    choiceIndex: number;
    /** combats.json 的 globals.dailyCombatLimit */
    dailyLimit: number;
    /** 该遭遇的入场门槛 */
    entry: { minPollution: number; minSanity: number };
    /** 该角色**当前**侵蚀度 —— 敌人强度 100% 读实时档案，战斗不持有自己的数值副本 */
    charPollution: number;
}): boolean => {
    if (!shouldEnterCombat(input.event, input.choiceIndex)) return false;
    const quota = readCombatQuota(input.state, input.dailyLimit);
    return canStartCombat({
        pollution: input.charPollution,
        sanity: input.state.player.sanity,
        used: quota.used,
        entry: input.entry,
        dailyLimit: input.dailyLimit,
    });
};

// ---------------------------------------------------------------
// 开战准备：把「实时档案 → 战斗快照」的映射也收在这里
//
// UI 侧一律调这两个函数来开场，好处是：
//   ① UI 不需要知道「哪个角色字段喂给战斗的哪个槽位」，改映射只改一处
//   ② UI 不需要自己再判一遍门槛（once 的 canStartCombat 就是唯一口径）
//   ③ 这两个函数是纯的、只 import type，node 装得进来 → 断言跑得到
// ---------------------------------------------------------------

/** 开战快照：敌人数值 100% 来自**当前**角色档案，战斗不持有自己的副本 */
export const buildCombatSetup = (input: {
    encounter: CombatEncounter;
    /** 角色当前侵蚀度 */
    pollution: number;
    /** 角色当前心防（战斗中会被安抚剥，但档案里的原值不被改写） */
    shielding: number;
    /** 玩家当前理智（A′：进战斗时快照一份，出去时一次性写回） */
    sanity: number;
}): CombatSetup => ({
    encounterId: input.encounter.id,
    characterId: input.encounter.characterId,
    pollution: input.pollution,
    shielding: input.shielding,
    sanity: input.sanity,
});

/** 一场战斗里不变的输入（角色戾气/好感与玩家疏导力/屏障全程不变，只有心防会被安抚剥） */
export const buildCombatContext = (input: {
    g: CombatGlobalConfig;
    tiers: CombatTier[];
    brutality: number;
    craving: number;
    empathy: number;
    /** 玩家屏障（减伤，不是角色心防） */
    playerShielding: number;
}): CombatContext => ({
    g: input.g,
    tiers: input.tiers,
    brutality: input.brutality,
    craving: input.craving,
    empathy: input.empathy,
    playerShielding: input.playerShielding,
});

/** 开不了战的四种原因。UI 直接用它挑提示文案，不重新判断一遍门槛 */
export type CombatGateReason =
    | 'UNKNOWN_ENCOUNTER'   // startCombatId 在 combats.json 里查不到（数据死链）
    | 'LOW_POLLUTION'       // T2：角色侵蚀度还没到入场线
    | 'LOW_SANITY'          // T3：玩家理智不够撑
    | 'NO_QUOTA';           // T4：当日额度用完了

export interface CombatGateResult {
    ok: boolean;
    reason: CombatGateReason | null;
    /** ok 时必定非 null，UI 直接拿它开场 */
    encounter: CombatEncounter | null;
}

/**
 * 点了一个挂了战斗的选项之后，到底开不开得起来。
 *
 * 门槛判定**复用** canStartCombat（不在这里另写一遍不等式）——
 * 返回 reason 只是为了让 UI 能说出「为什么打不了」，不是第二套规则。
 */
export const gateCombatFromChoice = (input: {
    /** 由调用方按 startCombatId 查出来；null = 遭遇不存在 */
    encounter: CombatEncounter | null;
    charPollution: number;
    playerSanity: number;
    used: number;
    dailyLimit: number;
}): CombatGateResult => {
    const enc = input.encounter;
    if (!enc) return { ok: false, reason: 'UNKNOWN_ENCOUNTER', encounter: null };

    const pass = canStartCombat({
        pollution: input.charPollution,
        sanity: input.playerSanity,
        used: input.used,
        entry: enc.entry,
        dailyLimit: input.dailyLimit,
    });
    if (pass) return { ok: true, reason: null, encounter: enc };

    // 逐个复核，只为给出原因（顺序 = T2 → T3 → T4）
    if (input.charPollution < enc.entry.minPollution) {
        return { ok: false, reason: 'LOW_POLLUTION', encounter: enc };
    }
    if (input.playerSanity < enc.entry.minSanity) {
        return { ok: false, reason: 'LOW_SANITY', encounter: enc };
    }
    return { ok: false, reason: 'NO_QUOTA', encounter: enc };
};
