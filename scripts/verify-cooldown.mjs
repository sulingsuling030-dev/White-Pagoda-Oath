// ============================================================
// scripts/verify-cooldown.mjs — 行动冷却的取值规则断言网（常驻回归）
//
// 守的是「数据契约不能是假开关」这条底线：
//   types.ts 声明了 LocationAction.cooldownHours?，validateContent 也校验并保留，
//   但 engine/actions.ts 改造前只读自己的常量表 ACTION_COOLDOWNS，从不读数据字段
//   —— 于是内容作者在编辑器里填的冷却小时数存得进去、校验得过、却永远不生效。
//
// 三处必须同时到位才算接线完成，本脚本盯其中两处：
//   ① engine 读数规则（数据优先、回落常量表）  ← 本脚本
//   ② 编辑器写入点（locationForm.setActionCooldownHours）  ← 本脚本
//   ③ 编辑器 UI 有输入框  ← .tsx，无法自动化，需人工点验
//
// 为什么是 .mjs + --experimental-strip-types：直接实跑被测对象本身
// （engine/cooldown.ts 与 editor/locationForm.ts 都只 import type，node 装得进来），
// 不引测试框架、零 npm 依赖。
//
// 用法：node --experimental-strip-types scripts/verify-cooldown.mjs
//   （失败条数 > 0 时 exit 1；已接进 npm test 与 build-with-log.mjs [1.5]）
// ============================================================

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { resolveCooldownHours } from '../engine/cooldown.ts';
import { setActionCooldownHours } from '../editor/locationForm.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
    if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { fail++; console.log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

// ---------------------------------------------------------------
// 锚定：期望值一律写死字面量，不从被测模块 import
// （第 2 批踩过的坑：断言跟着实现走，实现被改坏时断言也跟着变绿）
// ---------------------------------------------------------------
/** 常量表样本：刻意与项目现状一致（rest_on_sofa = 4），但不 import 它 */
const TABLE = { rest_on_sofa: 4 };
const TABLE_DEFAULT = 4;

console.log('=== 1. 数据优先：填了 cooldownHours 就用它 ===');
{
    const a = { id: 'rest_on_sofa', cooldownHours: 3 };
    ok('数据填 3、常量表是 4 → 取 3（不是 4）', resolveCooldownHours(a, TABLE) === 3,
        '实际 = ' + String(resolveCooldownHours(a, TABLE)));
    const b = { id: 'deep_sleep', cooldownHours: 6 };
    ok('常量表里没有的行动也能有自己的冷却', resolveCooldownHours(b, TABLE) === 6,
        '实际 = ' + String(resolveCooldownHours(b, TABLE)));
    const c = { id: 'rest_on_sofa', cooldownHours: 0 };
    ok('填 0 = 明确「不冷却」，不被 ?? 当成没填而回落到 4',
        resolveCooldownHours(c, TABLE) === 0, '实际 = ' + String(resolveCooldownHours(c, TABLE)));
}

console.log('\n=== 2. 回落：没填就用常量表（行为与改造前一致） ===');
{
    const a = { id: 'rest_on_sofa' };
    ok('没填 cooldownHours → 回落常量表的 ' + TABLE_DEFAULT,
        resolveCooldownHours(a, TABLE) === TABLE_DEFAULT,
        '实际 = ' + String(resolveCooldownHours(a, TABLE)));
    const b = { id: 'rest_on_sofa', cooldownHours: undefined };
    ok('显式 undefined 与「没这个键」等价', resolveCooldownHours(b, TABLE) === TABLE_DEFAULT);
    const c = { id: 'take_shower' };
    ok('常量表里也没有 → undefined（不登记冷却）',
        resolveCooldownHours(c, TABLE) === undefined,
        '实际 = ' + String(resolveCooldownHours(c, TABLE)));
}

console.log('\n=== 3. 现状自查：现有数据没人填 cooldownHours，改 engine 是零风险 ===');
{
    // 这条不是断言被测模块，而是把「改造前的实际影响面」钉在明面上：
    // 若将来有人在 locations.json 里填了 cooldownHours，这条会红，
    // 提醒复核「新数据 + 新读数规则」的组合是否符合预期。
    const raw = JSON.parse(readFileSync(join(ROOT, 'content', 'data', 'locations.json'), 'utf8'));
    const used = [];
    for (const l of raw) for (const a of l.actions ?? []) {
        if (a.cooldownHours !== undefined) used.push(l.id + '.' + a.id);
    }
    ok('locations.json 里目前没有行动填 cooldownHours（故回落路径即现状行为）',
        used.length === 0, used.length ? '已填：' + used.join(' / ') : '0 条');
}

console.log('\n=== 4. 编辑器写入点：setActionCooldownHours ===');
{
    // 夹具刻意带上未建模字段，验证写入点不会把它们抹掉
    const mkLoc = () => ({
        id: 'DORM', name: '宿舍', openHour: 0, closeHour: 24, actions: [{
            id: 'rest_on_sofa', label: '沙发休息', description: '', staminaCost: 0,
            timeCost: 1, changes: [], resultLog: '',
            special: 'DEEP_SLEEP', zzzProbe: 1,
        }],
    });
    const actOf = (loc) => loc.actions[0];
    const kept = (a) => a.special === 'DEEP_SLEEP' && a.zzzProbe === 1;

    const r1 = actOf(setActionCooldownHours(mkLoc(), 'rest_on_sofa', '3'));
    ok('填 3 → cooldownHours === 3', r1.cooldownHours === 3, '实际 = ' + String(r1.cooldownHours));
    ok('填值后未建模字段（special / zzzProbe）还在', kept(r1),
        JSON.stringify({ special: r1.special, zzzProbe: r1.zzzProbe }));

    const r2 = actOf(setActionCooldownHours(mkLoc(), 'rest_on_sofa', ''));
    ok('清空 → cooldownHours 被移除（回落常量表）',
        !('cooldownHours' in r2) || r2.cooldownHours === undefined,
        JSON.stringify(r2.cooldownHours));
    ok('清空后未建模字段还在', kept(r2));

    const r3 = actOf(setActionCooldownHours(mkLoc(), 'rest_on_sofa', 'abc'));
    ok('非数字输入 → 当作没填，不写入 NaN', r3.cooldownHours === undefined,
        '实际 = ' + String(r3.cooldownHours));

    const r4 = actOf(setActionCooldownHours(mkLoc(), 'rest_on_sofa', '-5'));
    ok('负数夹到 0', r4.cooldownHours === 0, '实际 = ' + String(r4.cooldownHours));

    const src = mkLoc();
    setActionCooldownHours(src, 'rest_on_sofa', '9');
    ok('纯函数：不就地修改原对象', src.actions[0].cooldownHours === undefined);
}

console.log('\n=== 5. 契约锚定（改了必须红） ===');
{
    // 这两个名字是跨模块的约定，改了必须同步改断言与调用点
    ok('engine/cooldown.ts 导出 resolveCooldownHours',
        typeof resolveCooldownHours === 'function');
    ok('editor/locationForm.ts 导出 setActionCooldownHours',
        typeof setActionCooldownHours === 'function');
}

console.log(`\n===== verify-cooldown 结果：${pass} 通过 / ${fail} 失败 =====`);
if (fail > 0) {
    console.log('✘ 冷却规则断言失败 —— cooldownHours 可能又变成了「能存但不生效」的假开关，禁止放行本次构建。');
    process.exit(1);
}
console.log('✔ 行动冷却取值规则与编辑器写入点断言全部通过');
process.exit(0);
