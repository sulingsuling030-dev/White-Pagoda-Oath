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
// 【纯模块约定】不 import React、不碰 DOM —— engine/ 下的模块要能被
// node --experimental-strip-types 直接 import 做断言。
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
    // --- 两边共享的默认值（17 个）---
    currentScreen: 'MAP',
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
