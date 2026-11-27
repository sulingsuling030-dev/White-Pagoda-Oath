// ============================================================
// scripts/verify-conditions.mjs — 统一条件求值的行为断言网（常驻回归）
//
// 守的是什么：
//   conditions.ts 是全项目唯一的条件求值口径 —— 事件前置、行动解锁、
//   阈值触发、区域解锁全部走它。它写错一个方向（比如 gte/lte 写反），
//   所有「数值够不够」的判断会静默反转，且游戏不会报任何错。
//
// 装载方式：engine/conditions.ts 只 import type（../types.ts），
//   node --experimental-strip-types 直接装得进来，无需 esbuild。
//
// 期望值一律写死字面量，不从被测模块 import 常量。
//
// 用法：node --experimental-strip-types scripts/verify-conditions.mjs
//   （失败条数 > 0 时 exit 1；已接进 npm test）
// ============================================================

import {
    getStatValue, compare, evalStatCondition, evalEventConditions, evalActionCondition,
} from '../engine/conditions.ts';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
    if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { fail++; console.log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

// --- 夹具 ---
const mkState = (over = {}) => {
    const { player: pover, ...rest } = over;
    return {
        currentLocationId: null,
        flags: {},
        completedEventIds: [],
        characters: {},
        ...rest,
        player: {
            day: 1, stamina: 100, sanity: 100, empathy: 60, shielding: 40, merit: 10,
            ...(pover || {}),
        },
    };
};

console.log('=== 1. getStatValue：取数口径 ===');
{
    const s = mkState({ player: { sanity: 42 } });
    ok('玩家普通数字字段直接取', getStatValue(s, 'PLAYER', 'sanity') === 42);
    ok('玩家不存在的字段 → 0', getStatValue(s, 'PLAYER', 'nonexistent') === 0);
    const s2 = mkState({ player: { bond: { initial: 10, current: 33 } } });
    ok('{initial,current} 结构自动取 current', getStatValue(s2, 'PLAYER', 'bond') === 33);
    const s3 = mkState({ characters: { ALEX: { pollution: 77 } } });
    ok('角色字段按 id 取', getStatValue(s3, 'ALEX', 'pollution') === 77);
    ok('角色不存在 → 0（不抛错）', getStatValue(s3, 'ZERO', 'pollution') === 0);
    const s4 = mkState({ characters: { ALEX: { pollution: { initial: 5, current: 61 } } } });
    ok('角色的 {initial,current} 也取 current', getStatValue(s4, 'ALEX', 'pollution') === 61);
}

console.log('\n=== 2. compare：五种比较符 + 未知符 ===');
{
    ok('gte：5 >= 5', compare(5, 'gte', 5) === true);
    ok('gte：4 >= 5 不成立', compare(4, 'gte', 5) === false);
    ok('lte：5 <= 5', compare(5, 'lte', 5) === true);
    ok('lte：6 <= 5 不成立', compare(6, 'lte', 5) === false);
    ok('gt：6 > 5', compare(6, 'gt', 5) === true);
    ok('gt：5 > 5 不成立', compare(5, 'gt', 5) === false);
    ok('lt：4 < 5', compare(4, 'lt', 5) === true);
    ok('lt：5 < 5 不成立', compare(5, 'lt', 5) === false);
    ok('eq：5 === 5', compare(5, 'eq', 5) === true);
    ok('eq：4 === 5 不成立', compare(4, 'eq', 5) === false);
    ok('eq 布尔：true === true', compare(true, 'eq', true) === true);
    ok('未知比较符 → false（不放行）', compare(5, 'between', 5) === false);
}

console.log('\n=== 3. evalStatCondition ===');
{
    const s = mkState({ player: { sanity: 40 } });
    ok('sanity 40 lte 50 → 满足', evalStatCondition(s, { target: 'PLAYER', stat: 'sanity', comparison: 'lte', value: 50 }) === true);
    ok('sanity 40 gte 50 → 不满足', evalStatCondition(s, { target: 'PLAYER', stat: 'sanity', comparison: 'gte', value: 50 }) === false);
}

console.log('\n=== 4. evalEventConditions：AND 语义 ===');
{
    ok('undefined 条件 → true（无条件即放行）', evalEventConditions(mkState(), undefined) === true);
    ok('空对象 → true', evalEventConditions(mkState(), {}) === true);

    ok('minDay：day 3 >= 3', evalEventConditions(mkState({ player: { day: 3 } }), { minDay: 3 }) === true);
    ok('minDay：day 2 < 3 → false', evalEventConditions(mkState({ player: { day: 2 } }), { minDay: 3 }) === false);

    ok('locationId 匹配', evalEventConditions(mkState({ currentLocationId: 'DORM' }), { locationId: 'DORM' }) === true);
    ok('locationId 不匹配 → false', evalEventConditions(mkState({ currentLocationId: 'GARDEN' }), { locationId: 'DORM' }) === false);

    ok('eventsCompleted 全部完成', evalEventConditions(mkState({ completedEventIds: ['A', 'B'] }), { eventsCompleted: ['A', 'B'] }) === true);
    ok('eventsCompleted 缺一个 → false', evalEventConditions(mkState({ completedEventIds: ['A'] }), { eventsCompleted: ['A', 'B'] }) === false);
    ok('completedEventIds 字段缺席时按空数组处理', evalEventConditions(mkState({ completedEventIds: undefined }), { eventsCompleted: ['A'] }) === false);

    ok('flags 全对', evalEventConditions(mkState({ flags: { a: true, b: false } }), { flags: { a: true, b: false } }) === true);
    ok('flags 缺 key 按 false 处理', evalEventConditions(mkState({ flags: {} }), { flags: { a: false } }) === true);
    ok('flags 值不对 → false', evalEventConditions(mkState({ flags: { a: false } }), { flags: { a: true } }) === false);

    ok('stats 全部满足', evalEventConditions(mkState({ player: { sanity: 40, merit: 10 } }),
        { stats: [{ target: 'PLAYER', stat: 'sanity', comparison: 'lte', value: 50 }, { target: 'PLAYER', stat: 'merit', comparison: 'gte', value: 10 }] }) === true);
    ok('stats 有一条不满足 → false', evalEventConditions(mkState({ player: { sanity: 60, merit: 10 } }),
        { stats: [{ target: 'PLAYER', stat: 'sanity', comparison: 'lte', value: 50 }, { target: 'PLAYER', stat: 'merit', comparison: 'gte', value: 10 }] }) === false);

    ok('组合：minDay 过了但 flags 没过 → false（AND，不是 OR）',
        evalEventConditions(mkState({ player: { day: 9 }, flags: {} }), { minDay: 5, flags: { x: true } }) === false);
}

console.log('\n=== 5. evalActionCondition：stat 或 flag 二选一 ===');
{
    ok('undefined → true', evalActionCondition(mkState(), undefined) === true);
    ok('flag 路径：true eq true', evalActionCondition(mkState({ flags: { f: true } }), { flag: 'f', comparison: 'eq', value: true }) === true);
    ok('flag 缺席按 false', evalActionCondition(mkState(), { flag: 'f', comparison: 'eq', value: false }) === true);
    ok('stat 路径：merit 10 gte 10', evalActionCondition(mkState(), { stat: 'merit', comparison: 'gte', value: 10 }) === true);
    ok('stat 非数字字段按 0 处理', evalActionCondition(mkState({ player: { name: 'x' } }), { stat: 'name', comparison: 'eq', value: 0 }) === true);
    ok('空条件对象 → true（两条路都没走）', evalActionCondition(mkState(), {}) === true);
}

console.log(`\n===== verify-conditions 结果：${pass} 通过 / ${fail} 失败 =====`);
if (fail > 0) {
    console.log('✘ 条件求值断言失败 —— 全项目的「数值够不够」判断可能已静默反转，禁止放行本次构建。');
    process.exit(1);
}
console.log('✔ 统一条件求值断言全部通过');
process.exit(0);
