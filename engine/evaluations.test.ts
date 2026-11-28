import test from 'node:test';
import assert from 'node:assert/strict';

import type { EvaluationPlan, EvaluationsData, GameState } from '../types.ts';
import { buildInitialState } from './initialState.ts';
import {
    occurrenceKey,
    getScheduleDaysUpTo,
    getNextTriggerDay,
    filterGroupCharacters,
    evaluateCriterion,
    matchEvaluationTier,
    evaluatePlan,
    getDueEvaluation,
    getUpcomingEvaluation,
    formatReminderMessage,
    applyEvaluationOutcome,
} from './evaluations.ts';

function makeChar(
    id: string,
    name: string,
    affiliation: string,
    pollution: number,
    location: string,
) {
    return {
        id,
        name,
        class: '哨兵',
        rank: 'S',
        affiliation,
        themeColor: 'bg-sky-600',
        description: '',
        tags: [],
        shielding: 70,
        pollution,
        quantumBeast: { name: '白狼', type: '狼', status: '稳定', description: '' },
        paranoia: 20,
        brutality: 50,
        craving: 40,
        bindingStatus: '未结合',
        clearanceLevel: 1,
        condition: '正常',
        inhibitorEffect: 'NONE',
        currentLocationId: location,
    };
}

function makeTestState(day = 1): GameState {
    return buildInitialState({
        player: {
            name: '测试向导',
            role: '向导',
            rank: 'B',
            day,
            stamina: 100,
            sanity: 90,
            empathy: 70,
            shielding: 60,
            merit: 35,
            cleanliness: 80,
            scent: '雪松',
            keyItems: [],
            spirit: { name: '白狐', type: '九尾狐', description: '灵巧敏捷的向导精神体' },
        },
        characters: {
            ALEX: makeChar('ALEX', '亚历克斯', '白塔', 45, 'TRAINING_GROUND'),
            SAMUEL: makeChar('SAMUEL', '塞缪尔', '白塔', 85, 'GARDEN'),
            ZERO: makeChar('ZERO', '零', '暗塔', 95, 'BLACK_MARKET'),
        } as unknown as GameState['characters'],
    });
}

function makeSamplePlan(overrides: Partial<EvaluationPlan> = {}): EvaluationPlan {
    return {
        id: 'monthly_test',
        title: '月度执勤评定',
        description: '测试用考核方案',
        enabled: true,
        sidebarLabel: '月度考核',
        schedule: {
            mode: 'RECURRING',
            intervalDays: 30,
            startDay: 30,
            maxOccurrences: 0,
            remindDaysBefore: 3,
        },
        criteria: [
            {
                id: 'c_merit',
                label: '名望达标',
                type: 'PLAYER_STAT',
                target: 'PLAYER',
                stat: 'merit',
                comparison: 'gte',
                value: 30,
                weight: 2,
                required: false,
            },
            {
                id: 'c_alex',
                label: '亚历克斯污染',
                type: 'CHAR_STAT',
                target: 'ALEX',
                stat: 'pollution',
                comparison: 'lt',
                value: 60,
                weight: 1,
                required: true,
            },
        ],
        tiers: [
            {
                id: 'S',
                label: 'S 级优秀',
                tone: 'emerald',
                summary: '全面达标',
                minScore: 3,
                minPassed: 2,
                requireAllRequired: true,
                changes: [{ target: 'PLAYER', stat: 'merit', value: 10 }],
                setRank: 'A',
                setFlags: { eval_s_passed: true },
                nextEventId: 'EV_AFTER_S',
            },
            {
                id: 'B',
                label: 'B 级观察',
                tone: 'amber',
                summary: '部分未达标',
                minScore: 0,
                minPassed: 0,
                requireAllRequired: false,
                changes: [{ target: 'PLAYER', stat: 'merit', value: -5 }],
                setFlags: { eval_warned: true },
                nextEventId: null,
            },
        ],
        ...overrides,
    };
}

test('getScheduleDaysUpTo handles RECURRING, maxOccurrences, and FIXED_DAYS', () => {
    assert.deepEqual(
        getScheduleDaysUpTo({ mode: 'RECURRING', startDay: 30, intervalDays: 30, maxOccurrences: 0 }, 95),
        [30, 60, 90],
    );
    assert.deepEqual(
        getScheduleDaysUpTo({ mode: 'RECURRING', startDay: 10, intervalDays: 15, maxOccurrences: 2 }, 100),
        [10, 25],
    );
    assert.deepEqual(
        getScheduleDaysUpTo({ mode: 'FIXED_DAYS', days: [45, 10, 10, 0, -2, 30] }, 35),
        [10, 30],
    );
});

test('getNextTriggerDay skips completed occurrences and respects mode bounds', () => {
    const recurring = makeSamplePlan();
    assert.equal(getNextTriggerDay(recurring, 1, []), 30);
    assert.equal(getNextTriggerDay(recurring, 30, [occurrenceKey('monthly_test', 30)]), 60);

    const fixed = makeSamplePlan({
        id: 'fixed_plan',
        schedule: { mode: 'FIXED_DAYS', days: [15, 45] },
    });
    assert.equal(getNextTriggerDay(fixed, 15, [occurrenceKey('fixed_plan', 15)]), 45);
    assert.equal(getNextTriggerDay(fixed, 46, []), null);
});

test('evaluateCriterion supports all 5 criterion types and GROUP_STAT aggregates', () => {
    const state = makeTestState(30);
    state.flags = { tower_cleared: true };
    state.completedEventIds = ['EV_INTRO'];
    const unlocked = new Set(['ALEX', 'SAMUEL']);

    const p = evaluateCriterion({
        id: 'p1', label: '名望', type: 'PLAYER_STAT', target: 'PLAYER', stat: 'merit', comparison: 'gte', value: 30,
    }, state, unlocked);
    assert.equal(p.passed, true);

    const c = evaluateCriterion({
        id: 'c1', label: '角色污染', type: 'CHAR_STAT', target: 'ALEX', stat: 'pollution', comparison: 'lte', value: 45,
    }, state, unlocked);
    assert.equal(c.passed, true);

    const cMissing = evaluateCriterion({
        id: 'c2', label: '缺失角色', type: 'CHAR_STAT', target: 'NO_SUCH', stat: 'pollution', comparison: 'lte', value: 50,
    }, state, unlocked);
    assert.equal(cMissing.passed, false);
    assert.equal(cMissing.actualDisplay, '未建档');

    assert.equal(filterGroupCharacters(state, { unlockedOnly: true, affiliation: '白塔' }, unlocked).length, 2);

    const gAllFail = evaluateCriterion({
        id: 'g_all', label: '白塔全员控污', type: 'GROUP_STAT', stat: 'pollution', comparison: 'lt', value: 80,
        aggregate: 'ALL', filter: { unlockedOnly: true, affiliation: '白塔' },
    }, state, unlocked);
    assert.equal(gAllFail.passed, false);
    assert.match(gAllFail.detail ?? '', /塞缪尔/);

    const gAnyPass = evaluateCriterion({
        id: 'g_any', label: '任一低污染', type: 'GROUP_STAT', stat: 'pollution', comparison: 'lt', value: 50,
        aggregate: 'ANY', filter: { unlockedOnly: true, affiliation: '白塔' },
    }, state, unlocked);
    assert.equal(gAnyPass.passed, true);

    const gAvg = evaluateCriterion({
        id: 'g_avg', label: '均值', type: 'GROUP_STAT', stat: 'pollution', comparison: 'lte', value: 65,
        aggregate: 'AVG', filter: { unlockedOnly: true, affiliation: '白塔' },
    }, state, unlocked);
    assert.equal(gAvg.passed, true); // (45+85)/2 = 65

    const gMax = evaluateCriterion({
        id: 'g_max', label: '最高值', type: 'GROUP_STAT', stat: 'pollution', comparison: 'gte', value: 85,
        aggregate: 'MAX', filter: { unlockedOnly: true, affiliation: '白塔' },
    }, state, unlocked);
    assert.equal(gMax.passed, true);

    const gMin = evaluateCriterion({
        id: 'g_min', label: '最低值', type: 'GROUP_STAT', stat: 'pollution', comparison: 'eq', value: 45,
        aggregate: 'MIN', filter: { unlockedOnly: true, affiliation: '白塔' },
    }, state, unlocked);
    assert.equal(gMin.passed, true);

    const gCount = evaluateCriterion({
        id: 'g_cnt', label: '人数统计', type: 'GROUP_STAT', comparison: 'gte', value: 2,
        aggregate: 'COUNT', filter: { unlockedOnly: true, characterClass: '哨兵' },
    }, state, unlocked);
    assert.equal(gCount.passed, true);

    const gEmptyNonCount = evaluateCriterion({
        id: 'g_empty', label: '空筛选', type: 'GROUP_STAT', stat: 'pollution', comparison: 'lt', value: 50,
        aggregate: 'ALL', filter: { characterClass: '不存在的职阶' },
    }, state, unlocked);
    assert.equal(gEmptyNonCount.passed, false);

    const fPass = evaluateCriterion({
        id: 'f1', label: '标记检查', type: 'FLAG', flagName: 'tower_cleared', flagValue: true,
    }, state, unlocked);
    assert.equal(fPass.passed, true);

    const ePass = evaluateCriterion({
        id: 'e1', label: '事件检查', type: 'EVENT_COMPLETED', eventId: 'EV_INTRO',
    }, state, unlocked);
    assert.equal(ePass.passed, true);
});

test('matchEvaluationTier enforces requireAllRequired veto and ordered fallback', () => {
    const plan = makeSamplePlan();
    const state = makeTestState(30);
    // Pass required item -> matches S
    const rPass = evaluatePlan(plan, 30, state);
    assert.equal(rPass.earnedScore, 3);
    assert.equal(rPass.allRequiredPassed, true);
    assert.equal(rPass.matchedTier?.id, 'S');

    // Fail required item even if high score -> vetoed out of S, falls back to B
    state.characters.ALEX.pollution = 90;
    const vetoTier = matchEvaluationTier(plan.tiers, 5, 3, false);
    assert.equal(vetoTier?.id, 'B');
    const rFailReq = evaluatePlan(plan, 30, state);
    assert.equal(rFailReq.allRequiredPassed, false);
    assert.equal(rFailReq.matchedTier?.id, 'B');
});

test('getDueEvaluation catches skipped days, respects completedEvaluationIds and toggles', () => {
    const data: EvaluationsData = {
        version: 1,
        enabled: true,
        plans: [makeSamplePlan()],
    };

    const stateDay32 = makeTestState(32); // jumped past day 30 via sleep/travel
    const due = getDueEvaluation(data, stateDay32);
    assert.equal(due?.triggerDay, 30);
    assert.equal(due?.occurrenceId, 'monthly_test#30');

    // Once settled, no longer due until day 60
    const settledState = { ...stateDay32, completedEvaluationIds: ['monthly_test#30'] };
    assert.equal(getDueEvaluation(data, settledState), null);

    // Master switch off disables triggers
    assert.equal(getDueEvaluation({ ...data, enabled: false }, stateDay32), null);
    // Plan switch off disables triggers
    assert.equal(getDueEvaluation({ ...data, plans: [makeSamplePlan({ enabled: false })] }, stateDay32), null);
});

test('getUpcomingEvaluation & formatReminderMessage compute countdown and custom templates', () => {
    const data: EvaluationsData = {
        version: 1,
        enabled: true,
        plans: [makeSamplePlan({ reminderText: '距离{title}只剩{days}天' })],
    };

    const day27 = getUpcomingEvaluation(data, makeTestState(27));
    assert.equal(day27?.daysUntil, 3);
    assert.equal(day27?.shouldRemind, true);
    assert.equal(formatReminderMessage(day27!.plan, day27!.daysUntil), '距离月度执勤评定只剩3天');

    const day20 = getUpcomingEvaluation(data, makeTestState(20));
    assert.equal(day20?.daysUntil, 10);
    assert.equal(day20?.shouldRemind, false);
    assert.match(formatReminderMessage(makeSamplePlan(), 0), /今日将进行/);
});

test('applyEvaluationOutcome applies changes, rank, flags, log, completedEvaluationIds, and returns nextEventId', () => {
    const plan = makeSamplePlan();
    const state = makeTestState(30);
    const report = evaluatePlan(plan, 30, state);
    const { state: next, nextEventId } = applyEvaluationOutcome(state, report);

    assert.equal(next.player.merit, 45); // 35 + 10
    assert.equal(next.player.rank, 'A');
    assert.equal(next.flags.eval_s_passed, true);
    assert.deepEqual(next.completedEvaluationIds, ['monthly_test#30']);
    assert.equal(nextEventId, 'EV_AFTER_S');
    assert.match(next.logHistory[next.logHistory.length - 1].text, /S 级优秀/);
});
