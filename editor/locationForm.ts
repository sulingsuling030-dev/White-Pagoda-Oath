// ============================================================
// editor/locationForm.ts — 地点 / 行动表单的更新逻辑（纯函数）
//
// 【为什么单独一个 .ts】
// 这里的每一条都是「改一处，不能把别的字段弄丢」的规则 —— 是本轮最该有自动化
// 断言、也最容易被人改坏的逻辑。住在 .tsx 里就只能靠 esbuild 打包后跑一次性
// 脚本（.tsx 的 JSX 不能被 node 导入），搬出来之后
// `node --experimental-strip-types` 可以直接 import 实跑，接进 npm test 成为常驻护栏。
// 与 engine/saveSchema.ts 一个道理：决策逻辑放纯模块，才能被断言直接 import。
//
// 【铁律】每一处都必须是 `{ ...原对象, 要改的字段 }`
// 绝不允许 `{ id, label, description, ... }` 这种逐字段重建：
// 重建会把 condition / disabledText / special，以及将来新增但编辑器还没建模的
// 字段（用户在 JSON 里手写的、AI 加的），在保存时被静默抹掉 —— 而落盘管线
// （docToDataFiles 只做 JSON.stringify）与编辑器都不提供任何兜底保护。
// 这条规矩由 scripts/verify-locationform.mjs 盯着，改坏了 npm test 立刻红。
//
// 【为什么只 import type】
// 保持本文件零运行时依赖，node 才装得进来；也防止将来有人图省事往里塞组件。
// ============================================================

import type { GameLocation, LocationAction, StatChange, ActionCondition } from '../types';

/** 改地点的若干字段 */
export const patchLocationFields = (loc: GameLocation, p: Partial<GameLocation>): GameLocation =>
    ({ ...loc, ...p });

/** 改某个行动的若干字段 */
export const patchActionFields = (
    loc: GameLocation, actionId: string, p: Partial<LocationAction>,
): GameLocation => patchLocationFields(loc, {
    actions: (loc.actions ?? []).map(a => a.id === actionId ? { ...a, ...p } : a),
});

/** 追加一条数值变化 */
export const appendChange = (loc: GameLocation, actionId: string, change: StatChange): GameLocation =>
    patchLocationFields(loc, {
        actions: (loc.actions ?? []).map(a => a.id === actionId
            ? { ...a, changes: [...(a.changes ?? []), change] } : a),
    });

/** 改第 index 条数值变化 */
export const patchChangeAt = (
    loc: GameLocation, actionId: string, index: number, p: Partial<StatChange>,
): GameLocation => patchLocationFields(loc, {
    actions: (loc.actions ?? []).map(a => a.id === actionId
        ? { ...a, changes: (a.changes ?? []).map((c, i) => i === index ? { ...c, ...p } : c) } : a),
});

/** 删掉第 index 条数值变化 */
export const removeChangeAt = (loc: GameLocation, actionId: string, index: number): GameLocation =>
    patchLocationFields(loc, {
        actions: (loc.actions ?? []).map(a => a.id === actionId
            ? { ...a, changes: (a.changes ?? []).filter((_, i) => i !== index) } : a),
    });

/** 设置 / 清除触发条件（传 undefined = 清除） */
export const setActionCondition = (
    loc: GameLocation, actionId: string, condition: ActionCondition | undefined,
): GameLocation => patchActionFields(loc, actionId, { condition });

/**
 * 设置行动的冷却小时数（空输入 = 清除，清除了就回落 engine 的常量表）。
 *
 * 为什么把「空字符串 → undefined」这段转换放这里而不写在 JSX 里：
 * 它是决策（什么算「没填」），决策要能被断言 import。.tsx 里的东西测不了。
 */
export const setActionCooldownHours = (loc: GameLocation, actionId: string, raw: string): GameLocation => {
    const n = Number(raw);
    const hours = raw.trim() === '' || !Number.isFinite(n) ? undefined : Math.max(0, n);
    return patchActionFields(loc, actionId, { cooldownHours: hours });
};
