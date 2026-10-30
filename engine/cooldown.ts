// ============================================================
// engine/cooldown.ts — 行动冷却小时数的取值规则
//
// 【为什么单独一个文件】
// 这条规则是「数据优先、回落常量表」的二选一决策，属于最该有自动化断言的逻辑。
// 但它原本写在 engine/actions.ts 里，而 actions.ts 经 ../constants → content/*
// 间接 import 了 JSON，node 的 strip-only 模式装不进来 —— 写在里面就只能靠人眼审，
// 退化一次没人知道（types.ts 早就声明了 cooldownHours?，engine 却一直只读常量表，
// 这就是「看起来支持、实际不生效」的假开关）。
//
// 【纯模块约定】只 import type，不 import content/、不碰 React/DOM，
// 因此能被 node --experimental-strip-types 直接 import 做断言。
// engine/actions.ts 保留 ACTION_COOLDOWNS 常量表并调用本函数。
// ============================================================

import type { LocationAction } from '../types.ts';

/**
 * 行动的冷却小时数。
 *
 * 取值顺序：**数据优先，回落常量表** ——
 *   1. 行动自己在 locations.json 里写了 `cooldownHours` → 用它
 *      （内容作者在编辑器里改的数就是准的，改完不用再动代码）
 *   2. 没写 → 用 engine/actions.ts 的 ACTION_COOLDOWNS 常量表
 *      （现状：只有 rest_on_sofa = 4）
 *
 * @returns 冷却小时数；undefined = 这个行动没有冷却，不登记 actionCooldowns
 */
export const resolveCooldownHours = (
    action: Pick<LocationAction, 'id' | 'cooldownHours'>,
    fallbackTable: Record<string, number>,
): number | undefined => action.cooldownHours ?? fallbackTable[action.id];
