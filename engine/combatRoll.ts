// ============================================================
// engine/combatRoll.ts — 随机战斗的掷骰（纯函数）
//
// 【为什么单独一个文件】
// 随机战斗的判定涉及两个此前全是假开关的字段：
//   CombatEntry.locationId —— 声明了、校验了，但**零处**被 engine 读
//   CombatEntry.chance     —— 本轮新增，没有它就没有随机入口
// 这两个字段的读取点必须住在能被 node 装进来的地方，否则又是一例
// 「存得进去、校验得过、运行时没人读」。所以与 combatEntry.ts 同一套做法：
// 只 import type、数据全部由参数传入。
//
// 【零随机数铁律】
// 三个战斗 engine 文件（combat / combatEntry / combatRoll）全文静态禁止
// Math.random / crypto / Date.now / performance.now，门禁在
// scripts/verify-combat.mjs（Step 18）。随机数只能由 UI 层产生后当参数传进来：
// 引擎自己摇骰子的话，断言就再也复现不出同一场战斗。
// ============================================================

import type { CombatEncounter, LocationId } from '../types.ts';

/**
 * 随机战斗是否触发。
 *
 * @param chance 遭遇的 entry.chance（0–1；缺席表示该遭遇不参与随机）
 * @param roll   由调用方传入的随机数，取值 [0, 1)
 *
 * 非法输入一律返回 false：数据是从 JSON 来的，chance 被手改成 "35" / null
 * 都可能，掷骰是「进入地点时静默跑一次」的路径，绝不能靠抛异常把玩家踢出游戏。
 * 真正的拦截在校验层（validateContent / check-content 判 error），这里只负责不炸。
 */
export const rollEncounter = (chance: number, roll: number): boolean => {
    if (typeof chance !== 'number' || !Number.isFinite(chance)) return false;
    if (typeof roll !== 'number' || !Number.isFinite(roll)) return false;
    // chance = 1 是「必遇」，单独放行：否则 roll 恰好等于 1 时会漏掉一次必遇战斗
    if (chance >= 1) return true;
    // 0 / 负数 / 越界值都不触发（「概率 0」是非法配置，表达它的唯一方式是删掉字段）
    if (chance <= 0) return false;
    return roll < chance;
};

/**
 * 挂在某个地点上的全部遭遇 —— 这是 CombatEntry.locationId 的第一个 engine 读取点。
 *
 * 它把 locationId 从「假开关名单」里摘掉：以前这个字段只被校验读（存在即可），
 * 现在真的有人按它取子集。走进地点时，先拿这份列表，再逐个掷骰。
 *
 * 入参容错的理由同上：遭遇数组可能来自半成品存档/手改的 JSON。
 */
export const encountersAtLocation = (
    encounters: readonly CombatEncounter[],
    locationId: LocationId,
): CombatEncounter[] => {
    if (!Array.isArray(encounters)) return [];
    // typeof 检查是给运行时兜底的：手改档/半成品存档里这个位置可能什么都有。
    // 空串无需单查 —— 任何遭遇的 locationId 都不会是 ''，按它过滤天然得到空集。
    if (typeof locationId !== 'string') return [];
    return encounters.filter((e): e is CombatEncounter =>
        !!e && !!e.entry && e.entry.locationId === locationId);
};
