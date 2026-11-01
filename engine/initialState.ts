// ============================================================
// engine/initialState.ts — GameState 的共享默认值
//
// 【为什么有这个文件】
// 之前 App.tsx（真实开局）和 editor/sandbox.ts（沙盒预览）各手抄了一份
// 19 字段的初始状态。两份一旦漂移，最容易出现的是「沙盒预览和真实开局行为
// 不一致」——而这类不一致在编辑器里根本看不出来。
//
// 【为什么是 buildInitialState(overrides) 而不是一个共用的常量对象】
// 这两处有 4 个字段本来就不是共享的：
//   player          沙盒里是「按沙盒面板调过的数值」，不是 INITIAL_PLAYER
//   characters      沙盒里是当前编辑的角色表 roster
//   flags           沙盒里是 sandbox.flags
//   completedEventIds 沙盒里是 sandbox.completedEventIds
// 所以这里只放「两边相同的那 17 个默认字段」，差异部分由调用方传进来覆盖。
// 抽成一个导出的常量对象再两边直接用的做法，会把沙盒值盖掉 —— 别那么做。
//
// 【模块边界】不 import React、不碰 DOM —— 这是 engine/ 层的约定。
// 但它**不能**被 `node --experimental-strip-types` 直接 import 实跑：
// 本文件 import 了 constants.ts 的 INITIAL_FURNITURE 和 types.ts 的 WeatherType
// （enum），而 node 的 strip-only 模式不支持 enum，且项目里的 type-only 具名
// import（如 `import { Character } from '../types'`）在 node 下会报
// "does not provide an export named"。
// 需要跑断言时请走 esbuild 打包后实跑（项目自带 esbuild，见 vite 依赖）：
//   esbuild 打包 → node 跑打包产物
// 能被裸装的是「决策逻辑」模块（如 engine/saveSchema.ts，只 import type），
// 本文件是装配，不是决策 —— 别为了能被裸装而把 furniture 改成调用方传入，
// 那会把「共享默认值」拆散到两处。
// ============================================================

import { GameState, WeatherType } from '../types';
import { INITIAL_FURNITURE } from '../constants';

/**
 * 生成一份初始 GameState：共享默认值 + 调用方覆盖。
 *
 * player / characters 没有共享默认值（两边本就不同），由 overrides 必传；
 * flags / completedEventIds 默认空，沙盒会覆盖成自己的值。
 */
export const buildInitialState = (overrides: Partial<GameState>): GameState => ({
    // --- 两边共享的默认值（18 个）---
    currentScreen: 'MAP',
    /**
     * 当日战斗额度。这是 v2 老档读进来时 combatDaily 的唯一兜底
     * （normalizeState 只做白名单过滤，不给任何缺失字段补默认值）。
     * 缺了它，canStartCombat 第一次被调用就是 TypeError。
     * day 故意写 1 —— rollover 按「day !== player.day ⇒ used 归 0」处理，
     * 所以这个初值跟任何真实天数对不上都不会读成脏值。
     */
    combatDaily: { day: 1, used: 0 },
    currentHour: 8,
    currentLocationId: null,
    logHistory: [],
    weather: WeatherType.SUNNY,
    conversations: {},
    chatStates: {},
    activeMissionId: null,
    actionCooldowns: {},
    hasUnreadMail: false,
    playerPosition: { x: 150, y: 150 },
    furniture: INITIAL_FURNITURE,
    npcInDorm: null,
    npcPosition: null,
    npcTargetFurnitureId: null,
    flags: {},
    completedEventIds: [],
    // --- 差异部分：由调用方覆盖（沙盒会传自己的 player/roster/flags/…）---
    ...overrides,
    // player / characters 没有默认值，类型上由 overrides 保证；断言只是为了
    // 让「共享默认值里没有它们」这件事不报错（缺了会立刻在调用方暴露）
} as GameState);
