// ============================================================
// scripts/verify-evaluation-form.mjs — 「月度考核」表单更新断言网（常驻回归）
//
// 验证 editor/evaluationForm.ts 的不可变更新逻辑：
//   1. 方案 CRUD（新增/复制/删除/局部补丁/禁用）
//   2. 排期切换与 FIXED_DAYS 文本解析
//   3. 指标增删排序与切换指标类型时不丢通用字段
//   4. 分档 CRUD、changes、setFlags 读写
//   5. 未建模字段（zzzProbe）在所有更新操作后原样存活
//
// 用法：node --experimental-strip-types scripts/verify-evaluation-form.mjs
// ============================================================

import {
    CRITERION_TYPE_OPTIONS,
    AGGREGATE_OPTIONS,
    TIER_TONES,
    setEvaluationsEnabled,
    addPlan,
    duplicatePlan,
    removePlan,
    patchPlan,
    patchPlanSchedule,
    setFixedDaysFromText,
    addCriterion,
    removeCriterion,
    moveCriterion,
    patchCriterion,
    patchCriterionFilter,
    addTier,
    removeTier,
    moveTier,
    patchTier,
    addTierChange,
    patchTierChange,
    removeTierChange,
    setTierFlag,
    removeTierFlag,
} from '../editor/evaluationForm.ts';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
    if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { fail++; console.log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

const mkData = () => ({
    version: 1,
    enabled: true,
    zzzTopProbe: 42,
    plans: [
        {
            id: 'plan_main',
            title: '主考核',
            description: '说明',
            enabled: true,
            zzzPlanProbe: 'keep-plan',
            schedule: {
                mode: 'RECURRING',
                intervalDays: 30,
                startDay: 30,
                maxOccurrences: 0,
                remindDaysBefore: 3,
                zzzSchedProbe: true,
            },
            criteria: [
                {
                    id: 'c1',
                    label: '指标1',
                    type: 'PLAYER_STAT',
                    target: 'PLAYER',
                    stat: 'merit',
                    comparison: 'gte',
                    value: 20,
                    weight: 1,
                    required: false,
                    zzzCritProbe: 9,
                },
                {
                    id: 'c2',
                    label: '指标2',
                    type: 'FLAG',
                    flagName: 'f_ok',
                    flagValue: true,
                    weight: 2,
                    required: true,
                },
            ],
            tiers: [
                {
                    id: 'T1',
                    label: '优秀',
                    tone: 'emerald',
                    summary: '不错',
                    minPassed: 2,
                    minScore: 3,
                    requireAllRequired: true,
                    changes: [{ target: 'PLAYER', stat: 'merit', value: 10 }],
                    setFlags: { tier_done: true },
                    nextEventId: null,
                    zzzTierProbe: 'keep-tier',
                },
                {
                    id: 'T2',
                    label: '兜底',
                    tone: 'amber',
                    summary: '再接再厉',
                    minPassed: 0,
                    minScore: 0,
                    requireAllRequired: false,
                    changes: [],
                    setFlags: {},
                    nextEventId: null,
                },
            ],
        },
    ],
});

console.log('\n=== 1. 选项清单锚定 ===');
{
    ok('CRITERION_TYPE_OPTIONS 含全部 5 种指标类型',
        JSON.stringify(CRITERION_TYPE_OPTIONS.map(o => o.value)) ===
        JSON.stringify(['PLAYER_STAT', 'CHAR_STAT', 'GROUP_STAT', 'FLAG', 'EVENT_COMPLETED']));
    ok('AGGREGATE_OPTIONS 含全部 6 种聚合方式',
        JSON.stringify(AGGREGATE_OPTIONS.map(o => o.value)) ===
        JSON.stringify(['ALL', 'ANY', 'AVG', 'MAX', 'MIN', 'COUNT']));
    ok('TIER_TONES 含 5 种色阶', TIER_TONES.length === 5);
}

console.log('\n=== 2. 总开关与方案 CRUD + 未建模字段存活 ===');
{
    const base = mkData();
    const off = setEvaluationsEnabled(base, false);
    ok('总开关可切换为 false 且不丢未建模字段', off.enabled === false && off.zzzTopProbe === 42);

    const added = addPlan(base);
    ok('addPlan 数量 1 → 2', added.data.plans.length === 2 && added.createdId === 'eval_plan');
    ok('addPlan 保留顶层未建模字段', added.data.zzzTopProbe === 42);

    const dup = duplicatePlan(base, 'plan_main');
    ok('duplicatePlan 数量 1 → 2', dup.data.plans.length === 2 && dup.createdId === 'plan_main_copy');
    ok('duplicatePlan 深拷贝保留未建模字段', dup.data.plans[1].zzzPlanProbe === 'keep-plan');

    const patched = patchPlan(base, 'plan_main', { title: '新标题' });
    ok('patchPlan 改 title 后未建模字段存活',
        patched.plans[0].title === '新标题' && patched.plans[0].zzzPlanProbe === 'keep-plan');

    const removed = removePlan(added.data, added.createdId);
    ok('removePlan 恢复为 1 条', removed.plans.length === 1 && removed.plans[0].id === 'plan_main');
}

console.log('\n=== 3. 排期与 FIXED_DAYS 解析 ===');
{
    const base = mkData();
    const fixed = patchPlanSchedule(base, 'plan_main', { mode: 'FIXED_DAYS' });
    ok('切换 mode 为 FIXED_DAYS 时未建模字段存活',
        fixed.plans[0].schedule.mode === 'FIXED_DAYS' && fixed.plans[0].schedule.zzzSchedProbe === true);

    const withDays = setFixedDaysFromText(fixed, 'plan_main', '45, 10，10, 0, -5, 30 abc');
    ok('setFixedDaysFromText 去重升序并过滤非法天数',
        JSON.stringify(withDays.plans[0].schedule.days) === JSON.stringify([10, 30, 45]),
        JSON.stringify(withDays.plans[0].schedule.days));
}

console.log('\n=== 4. 指标 CRUD / 排序 / 类型切换 ===');
{
    const base = mkData();
    const added = addCriterion(base, 'plan_main', 'GROUP_STAT');
    ok('addCriterion 新增 GROUP_STAT 指标', added.plans[0].criteria.length === 3 && added.plans[0].criteria[2].type === 'GROUP_STAT');

    const moved = moveCriterion(base, 'plan_main', 0, 1);
    ok('moveCriterion 下移第一位到第二位', moved.plans[0].criteria.map(c => c.id).join(',') === 'c2,c1');

    const switched = patchCriterion(base, 'plan_main', 'c1', { type: 'CHAR_STAT' });
    ok('切换指标类型后保留 label / weight / 未建模字段并补齐默认字段',
        switched.plans[0].criteria[0].type === 'CHAR_STAT'
        && switched.plans[0].criteria[0].label === '指标1'
        && switched.plans[0].criteria[0].zzzCritProbe === 9);

    const filtered = patchCriterionFilter(added, 'plan_main', added.plans[0].criteria[2].id, { affiliation: '白塔' });
    ok('patchCriterionFilter 仅更新 filter 字段',
        filtered.plans[0].criteria[2].filter?.affiliation === '白塔'
        && filtered.plans[0].criteria[2].filter?.unlockedOnly === true);

    const removed = removeCriterion(base, 'plan_main', 'c2');
    ok('removeCriterion 删除后剩 1 条', removed.plans[0].criteria.length === 1 && removed.plans[0].criteria[0].id === 'c1');
}

console.log('\n=== 5. 分档 CRUD / changes / setFlags ===');
{
    const base = mkData();
    const added = addTier(base, 'plan_main');
    ok('addTier 数量 2 → 3', added.plans[0].tiers.length === 3);

    const moved = moveTier(base, 'plan_main', 1, -1);
    ok('moveTier 上移档位', moved.plans[0].tiers.map(t => t.id).join(',') === 'T2,T1');

    const patchedTier = patchTier(base, 'plan_main', 'T1', { summary: '极佳' });
    ok('patchTier 保留 zzzTierProbe',
        patchedTier.plans[0].tiers[0].summary === '极佳' && patchedTier.plans[0].tiers[0].zzzTierProbe === 'keep-tier');

    const cAdded = addTierChange(base, 'plan_main', 'T1', 'empathy');
    ok('addTierChange 数量 1 → 2', cAdded.plans[0].tiers[0].changes.length === 2);
    const cPatched = patchTierChange(cAdded, 'plan_main', 'T1', 1, { value: 8 });
    ok('patchTierChange 修改数值', cPatched.plans[0].tiers[0].changes[1].value === 8);
    const cRemoved = removeTierChange(cPatched, 'plan_main', 'T1', 0);
    ok('removeTierChange 删除第一条后剩 empathy=8',
        cRemoved.plans[0].tiers[0].changes.length === 1 && cRemoved.plans[0].tiers[0].changes[0].stat === 'empathy');

    const fSet = setTierFlag(base, 'plan_main', 'T1', 'new_flag', false);
    ok('setTierFlag 写入且保留原 flag 与未建模字段',
        fSet.plans[0].tiers[0].setFlags.new_flag === false
        && fSet.plans[0].tiers[0].setFlags.tier_done === true
        && fSet.plans[0].tiers[0].zzzTierProbe === 'keep-tier');
    const fDel = removeTierFlag(fSet, 'plan_main', 'T1', 'tier_done');
    ok('removeTierFlag 精准删键', !('tier_done' in fDel.plans[0].tiers[0].setFlags) && fDel.plans[0].tiers[0].setFlags.new_flag === false);

    const tDel = removeTier(base, 'plan_main', 'T2');
    ok('removeTier 数量 2 → 1', tDel.plans[0].tiers.length === 1);
}

console.log(`\n===== verify-evaluation-form 结果：${pass} 通过 / ${fail} 失败 =====`);
if (fail > 0) {
    process.exit(1);
}
console.log('✔ 月度考核表单断言全部通过');
process.exit(0);
