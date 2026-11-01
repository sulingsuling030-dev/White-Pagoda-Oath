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

import type { GameState, GameEvent, EventChoice } from '../types.ts';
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
