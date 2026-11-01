// ============================================================
// engine/statChanges.ts — 数值变动（纯函数，零 React / 零 DOM / 零 content）
//
// 【为什么单独一个文件】
// engine/combat.ts（Step 9）要用 applyStatChanges 结算战斗收益，而按 R1/R5，
// 它必须是能被 `node --experimental-strip-types` 直接 import 实跑的纯模块 ——
// 否则战斗公式的断言只能人工点验。actions.ts 装不进 node（它 import 了
// constants.ts 与 eventEngine.ts），所以把这段零依赖的数值逻辑原样搬出来。
//
// 【本轮做了什么】纯机械搬运，行为一个字节都没改。原实现在 engine/actions.ts:55-94，
// 那边改为 re-export，所有既有调用方（App.tsx / actions.ts / travel.ts）零改动。
// 抽它的唯一理由是给 combat.ts 一个能裸装的依赖（O10：必须早于 combat.ts）。
//
// 【模块边界】只 `import type` 自 ../types —— 保持可被裸装实跑。
// ============================================================

import type { GameState, StatChange, Character, CharacterId } from '../types';

// 玩家数值（体力/理智/…）的合法区间。
// 取值依据：constants.ts 的 INITIAL_PLAYER 把 stamina/sanity 都初始化为 100，
// 且本项目此前唯一的截断实现（原 engine/actions.ts 的 applyStatChanges 里的 clamp）也是 0-100。
// 现在把它提成显式常量 —— travel.ts 之前直接 `stamina - cost` 不截断，会算出负值。
export const PLAYER_STAT_MIN = 0;
export const PLAYER_STAT_MAX = 100;
/** 夹紧到 [PLAYER_STAT_MIN, PLAYER_STAT_MAX] */
export const clampStat = (v: number): number =>
    Math.min(PLAYER_STAT_MAX, Math.max(PLAYER_STAT_MIN, v));

/** 应用一组数值变化（纯函数，0-100 截断） */
export const applyStatChanges = (state: GameState, changes: StatChange[]): GameState => {
    if (!changes || changes.length === 0) return state;

    const newPlayer = { ...state.player };
    const newChars = { ...state.characters };

    const clamp = clampStat;

    changes.forEach(change => {
        if (change.target === 'PLAYER') {
            const key = change.stat as string;
            const cur = (newPlayer as unknown as Record<string, unknown>)[key];
            if (typeof cur === 'number') {
                (newPlayer as unknown as Record<string, unknown>)[key] = clamp(cur + change.value);
            }
        } else {
            const charId = change.target as CharacterId;
            const char = newChars[charId];
            if (!char) return;
            const key = change.stat as string;

            const cur = (char as unknown as Record<string, unknown>)[key];
            if (typeof cur === 'number') {
                newChars[charId] = {
                    ...char,
                    [key]: clamp(cur + change.value),
                } as Character;
            }
        }
    });

    return { ...state, player: newPlayer, characters: newChars };
};
