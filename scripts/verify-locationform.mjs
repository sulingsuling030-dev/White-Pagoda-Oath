// ============================================================
// scripts/verify-locationform.mjs — 地点/行动表单更新断言网（常驻回归）
//
// 守的是本轮最容易被改坏、改坏了又最无声的一条规矩：
//   编辑器改一处，绝不能把 JSON 里「编辑器还没建模」的字段抹掉。
// 典型受害者：special（本轮刚在数据侧就位、UI 还没做）、condition、
// disabledText，以及用户在 JSON 里手写的 / AI 加的任意字段。
// 落盘管线（docToDataFiles 只做 JSON.stringify）和编辑器都不提供兜底，
// 全靠表单写成 `{ ...原对象, 要改的字段 }` —— 这条规矩就由本脚本钉住。
//
// 为什么是 .mjs + --experimental-strip-types：断言直接实跑被测对象本身
// editor/locationForm.ts（纯模块，只 import type，node 装得进来），
// 不引测试框架、零 npm 依赖。这也是这些函数当初从 .tsx 搬出来的原因 ——
// 住在 .tsx 里就只能靠 esbuild 打包跑一次性脚本，成不了常驻护栏。
//
// 用法：node --experimental-strip-types scripts/verify-locationform.mjs
//   （失败条数 > 0 时 exit 1；已接进 npm test 与 build-with-log.mjs [1.5]）
// ============================================================

import {
    patchLocationFields, patchActionFields, appendChange, patchChangeAt,
    removeChangeAt, setActionCondition,
} from '../editor/locationForm.ts';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
    if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { fail++; console.log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

// ---------------------------------------------------------------
// 锚定：期望值一律写死字面量，不从被测模块 import（第 2 批踩过的坑：
// 断言跟着实现走，实现被改坏时断言也跟着变绿，等于没有断言）
// ---------------------------------------------------------------
const EXPORT_NAMES = [
    'patchLocationFields', 'patchActionFields', 'appendChange',
    'patchChangeAt', 'removeChangeAt', 'setActionCondition',
];
/** 必须活下来的字段：前三个是数据契约里真实存在的，最后一个模拟「用户手写的未知字段」 */
const KEEP_KEYS = ['special', 'zzzProbe', 'condition', 'disabledText'];
const ACTION_ID = 'deep_sleep';

// ---------------------------------------------------------------
// 夹具：一个带着未建模字段的行动
// ---------------------------------------------------------------
const mkLoc = () => ({
    id: 'DORM',
    name: '宿舍',
    description: '你的房间',
    narrative: '推开门……',
    themeColor: 'border-slate-500 text-slate-500',
    zone: 'WARM_HEARTH',
    openHour: 0,
    closeHour: 24,
    travelStaminaCost: 0,
    entrySanityCost: 0,
    // ↓ 地点层同样可能有未建模字段（改地点时也不许被抹掉）
    zzzLocationProbe: 7,
    actions: [
        {
            id: ACTION_ID,
            label: '深度睡眠',
            description: '恢复全部体力',
            staminaCost: 0,
            timeCost: 8,
            changes: [],
            resultLog: '你睡得很沉。',
            // ↓ 下面四个是「编辑器可能还没建模」的字段，一个都不许丢
            special: 'DEEP_SLEEP',
            zzzProbe: 1,
            condition: { stat: 'stamina', comparison: 'gte', value: 10 },
            disabledText: '你还不困',
        },
        { id: 'other_action', label: '别的行动', description: '', staminaCost: 0, timeCost: 1, changes: [], resultLog: '' },
    ],
});

const actOf = (loc) => loc.actions.find(a => a.id === ACTION_ID);
const keepOk = (loc) => {
    const a = actOf(loc);
    return !!a && KEEP_KEYS.every(k => Object.prototype.hasOwnProperty.call(a, k));
};
const missingOf = (loc) => {
    const a = actOf(loc);
    return KEEP_KEYS.filter(k => !Object.prototype.hasOwnProperty.call(a, k));
};

console.log('--- 1. 模块契约 ---');
for (const n of EXPORT_NAMES) {
    ok(`导出 ${n} 是函数`, typeof { patchLocationFields, patchActionFields, appendChange, patchChangeAt, removeChangeAt, setActionCondition }[n] === 'function');
}

console.log('\n--- 2. 改地点字段 ---');
{
    const loc = mkLoc();
    const next = patchLocationFields(loc, { name: '宿舍（改过的）' });
    ok('改名生效', next.name === '宿舍（改过的）');
    ok('改名后行动的四个未建模字段都还在', keepOk(next), missingOf(next).join('/'));
    ok('改名后地点层的未建模字段也还在', next.zzzLocationProbe === 7);
    ok('原对象没被就地修改（纯函数）', loc.name === '宿舍');
    ok('未改的字段一个都不少', next.openHour === 0 && next.zone === 'WARM_HEARTH');
    ok('另一个行动没被动过', next.actions[1].id === 'other_action' && next.actions[1].label === '别的行动');
}

console.log('\n--- 3. 改行动字段 ---');
{
    const loc = mkLoc();
    const next = patchActionFields(loc, ACTION_ID, { label: '深度睡眠（改过的）' });
    ok('改 label 生效', actOf(next).label === '深度睡眠（改过的）');
    ok('改 label 后四个字段都还在', keepOk(next), missingOf(next).join('/'));
    ok('special 值未被改写', actOf(next).special === 'DEEP_SLEEP');
    ok('zzzProbe 值未被改写', actOf(next).zzzProbe === 1);
    ok('condition 内容未被改写', actOf(next).condition.value === 10);
    ok('disabledText 未被改写', actOf(next).disabledText === '你还不困');
    ok('原对象没被就地修改', actOf(loc).label === '深度睡眠');
}
{
    const loc = mkLoc();
    const next = patchActionFields(loc, '不存在的行动', { label: 'X' });
    ok('改不存在的行动 → 不动任何东西、不抛异常', actOf(next).label === '深度睡眠' && next.actions.length === 2);
}

console.log('\n--- 4. 数值变化 增 / 改 / 删 ---');
{
    let loc = mkLoc();
    loc = appendChange(loc, ACTION_ID, { target: 'PLAYER', stat: 'stamina', value: 5 });
    ok('追加后四个字段都还在', keepOk(loc), missingOf(loc).join('/'));
    ok('追加生效', actOf(loc).changes.length === 1 && actOf(loc).changes[0].value === 5);

    loc = patchChangeAt(loc, ACTION_ID, 0, { value: 9 });
    ok('改数值后四个字段都还在', keepOk(loc), missingOf(loc).join('/'));
    ok('改数值生效', actOf(loc).changes[0].value === 9);
    ok('改数值时 target/stat 未被清掉',
        actOf(loc).changes[0].target === 'PLAYER' && actOf(loc).changes[0].stat === 'stamina');

    loc = removeChangeAt(loc, ACTION_ID, 0);
    ok('删除后四个字段都还在', keepOk(loc), missingOf(loc).join('/'));
    ok('删除生效', actOf(loc).changes.length === 0);

    const loc2 = patchChangeAt(mkLoc(), ACTION_ID, 99, { value: 1 });
    ok('改不存在的下标 → 不动、不抛异常', actOf(loc2).changes.length === 0 && keepOk(loc2));
}

console.log('\n--- 5. 触发条件 设置 / 清除 ---');
{
    let loc = mkLoc();
    loc = setActionCondition(loc, ACTION_ID, { stat: 'sanity', comparison: 'lte', value: 20 });
    ok('重设条件后另外三个字段都还在',
        ['special', 'zzzProbe', 'disabledText'].every(k => k in actOf(loc)));
    ok('重设条件生效', actOf(loc).condition.stat === 'sanity' && actOf(loc).condition.value === 20);

    loc = setActionCondition(loc, ACTION_ID, undefined);
    ok('清除条件后 special 还在', 'special' in actOf(loc));
    ok('清除条件后 zzzProbe 还在', 'zzzProbe' in actOf(loc));
    ok('清除条件后 disabledText 还在', 'disabledText' in actOf(loc));
    ok('条件确实被清除（不再作为自有属性存在）',
        !Object.prototype.hasOwnProperty.call(actOf(loc), 'condition') || actOf(loc).condition === undefined);
}

console.log('\n--- 6. 落盘：JSON.stringify 之后字段还在（docToDataFiles 就是这一步）---');
{
    const loc = patchActionFields(mkLoc(), ACTION_ID, { label: '改过了' });
    const text = JSON.stringify([loc], null, 2) + '\n';
    const back = JSON.parse(text)[0];
    const a = back.actions.find(x => x.id === ACTION_ID);
    ok('落盘文本里 special 还在', a.special === 'DEEP_SLEEP');
    ok('落盘文本里 zzzProbe 还在', a.zzzProbe === 1);
    ok('落盘文本里 condition 还在', a.condition && a.condition.value === 10);
    ok('落盘文本里 disabledText 还在', a.disabledText === '你还不困');
    ok('落盘文本里地点层的 zzzLocationProbe 还在', back.zzzLocationProbe === 7);
}

console.log(`\n===== verify-locationform 结果：${pass} 通过 / ${fail} 失败 =====`);
if (fail > 0) {
    console.log('✘ 表单更新会丢字段 —— 未建模字段会在保存时被静默抹掉');
    process.exit(1);
}
console.log('✔ 地点/行动表单不会丢字段');
