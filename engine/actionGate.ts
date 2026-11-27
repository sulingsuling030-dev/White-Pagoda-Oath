// ============================================================
// engine/actionGate.ts — 覆盖层互斥闸（纯函数）
//
// 【守的是什么】
// 同一时刻只允许一个覆盖层：剧情事件弹窗 / 战斗覆盖层 / 战斗结算页。
// 任一开着时，地点行动一律不执行。
//
// 【为什么单独一个 .ts】
// 这条规则以前散在两处各写一遍：
//   · App.tsx 的阈值事件 useEffect —— 写了 `activeEvent || combatSession || combatView`
//     才去弹下一个事件；
//   · 行动执行入口 handleActionWithState —— 什么都没写。
// 两处判据不一致，将来谁改了一处另一处就静默失配：这正是本项目栽过三次的
// 那一类（cooldownHours / isConfined / locationId）。抽成一个函数，两边都调它，
// 「什么算覆盖层开着」就只剩一个答案。
//
// 住在 .ts 而不是 .tsx 里，是为了能被 node --experimental-strip-types 直接
// import 实跑 —— 断言网就能真的验证「弹窗开着时行动没执行」，而不只是静态
// 检查源码里有没有那行 if。
//
// 【为什么不含 resultLog / notice】
// 那两个是几秒自动消失的浮层提示，不拦截用户操作，不构成「等待用户决断」的
// 覆盖层。把它们算进来会把闸开得过大，反而制造新的假阴性。
// ============================================================

export interface OverlayState {
    /** 剧情事件弹窗（null / undefined = 没开） */
    activeEvent?: unknown;
    /** 战斗覆盖层（null / undefined = 没开） */
    combatSession?: unknown;
    /** 战斗结算页（null / undefined = 没开） */
    combatView?: unknown;
    /** 虫潮战覆盖层（null / undefined = 没开）—— 与疏导战互斥，同一时刻只准一个 */
    tideSession?: unknown;
    /** 虫潮结算页（null / undefined = 没开） */
    tideView?: unknown;
}

const isOn = (v: unknown): boolean => v !== null && v !== undefined;

/** 有没有覆盖层正开着（等用户做决断的那种） */
export const isOverlayOpen = (ui: OverlayState): boolean =>
    isOn(ui.activeEvent) || isOn(ui.combatSession) || isOn(ui.combatView)
    || isOn(ui.tideSession) || isOn(ui.tideView);

/** 此刻能不能执行地点行动 */
export const canExecuteAction = (ui: OverlayState): boolean => !isOverlayOpen(ui);
