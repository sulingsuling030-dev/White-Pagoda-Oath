import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInitialState } from './initialState';
import {
    acceptMission,
    claimMissionRewards,
    computeDeadlineDay,
    getMissionProgressSummary,
    getMissionRemainingDays,
    getTerminalMissionCounts,
    isMissionReadyToClaim,
    markMissionsRead,
    syncMissionProgressAndAutoTriggers,
} from './missions';
import { validateImportedSave, SAVE_VERSION } from './saveSchema';
import type { Character, CharacterId, GameState, LocationId, MissionsData } from '../types';

const makeState = (overrides: Partial<GameState> = {}): GameState =>
    buildInitialState({
        player: {
            name: '见习向导',
            role: '见习向导',
            rank: 'C',
            stamina: 80,
            sanity: 90,
            empathy: 30,
            shielding: 40,
            merit: 10,
            cleanliness: 100,
            day: 1,
            spirit: {
                name: 'Mochi',
                type: '雪貂',
                description: '一只灵巧的精神体',
            },
            scent: '海盐白茶',
            keyItems: [],
        },
        characters: {
            ALEX: {
                id: 'ALEX' as CharacterId,
                name: '亚历克斯',
                class: '哨兵' as any,
                rank: 'S',
                affiliation: '白塔' as any,
                themeColor: '',
                description: '',
                tags: [],
                profile: {},
                shielding: 50,
                pollution: 20,
                quantumBeast: { name: '黑豹', type: '', status: '', description: '' },
                paranoia: 15,
                brutality: 10,
                craving: 25,
                bindingStatus: '未结合' as any,
                clearanceLevel: 1,
                condition: 'NORMAL',
                inhibitorEffect: 'NONE',
                currentLocationId: 'TOWER_HALL' as LocationId,
            } as Character,
        } as Record<CharacterId, Character>,
        ...overrides,
    });

const SAMPLE_MISSIONS: MissionsData = {
    version: 1,
    missions: [
        {
            id: 'M_HALL',
            title: '前往报到',
            category: 'MAIN',
            sender: '白塔AI',
            description: '到白塔大厅报到。',
            enabled: true,
            triggerMode: 'AUTO',
            triggerConditions: { minDay: 1 },
            deadline: { mode: 'FIXED_DAY', day: 2 },
            objectives: [
                {
                    id: 'VISIT_HALL',
                    label: '抵达白塔大厅',
                    sticky: true,
                    conditions: { locationId: 'TOWER_HALL' as LocationId },
                },
            ],
            rewards: {
                changes: [{ target: 'PLAYER', stat: 'merit', value: 15 }],
                setFlags: { reported_hall: true },
                nextEventId: 'EV_AFTER_HALL',
                logText: '报到完成！',
            },
            onExpire: {
                changes: [{ target: 'PLAYER', stat: 'merit', value: -5 }],
                setFlags: { missed_hall: true },
                logText: '报到已过期。',
            },
        },
        {
            id: 'M_STORY_SIDE',
            title: '秘密调查',
            category: 'SIDE',
            sender: '匿名线人',
            description: '提升疏导力并完成事件。',
            enabled: true,
            triggerMode: 'STORY_ONLY',
            deadline: { mode: 'NONE' },
            objectives: [
                {
                    id: 'OBJ_EMPATHY',
                    label: '疏导力达到 40',
                    sticky: false,
                    conditions: {
                        stats: [{ target: 'PLAYER', stat: 'empathy', comparison: 'gte', value: 40 }],
                    },
                },
                {
                    id: 'OBJ_EV',
                    label: '完成前置剧情',
                    conditions: { eventsCompleted: ['EV_CLUE'] },
                },
            ],
            rewards: {
                changes: [{ target: 'PLAYER', stat: 'sanity', value: 10 }],
                setFlags: { clue_done: true },
            },
        },
        {
            id: 'M_AFTER_ACCEPT_TIMED',
            title: '限时支援',
            category: 'CHARACTER',
            sender: '亚历克斯',
            description: '3天内完成。',
            enabled: true,
            triggerMode: 'AUTO',
            triggerConditions: { eventsCompleted: ['EV_CLUE'] },
            deadline: { mode: 'DAYS_AFTER_ACCEPT', days: 3 },
            objectives: [
                {
                    id: 'OBJ_FLAG',
                    label: '获得标记',
                    conditions: { flags: { alex_helped: true } },
                },
            ],
            rewards: {
                changes: [{ target: 'ALEX' as CharacterId, stat: 'craving', value: 10 }],
            },
        },
    ],
};

test('computeDeadlineDay calculates NONE, DAYS_AFTER_ACCEPT, and FIXED_DAY', () => {
    assert.equal(computeDeadlineDay({ mode: 'NONE' }, 3), undefined);
    assert.equal(computeDeadlineDay({ mode: 'DAYS_AFTER_ACCEPT', days: 2 }, 3), 5);
    assert.equal(computeDeadlineDay({ mode: 'FIXED_DAY', day: 4 }, 1), 4);
});

test('multi-mission concurrency: accepts story & auto missions simultaneously without overwriting', () => {
    let state = makeState();
    const sync1 = syncMissionProgressAndAutoTriggers(state, SAMPLE_MISSIONS);
    state = sync1.state;
    assert.deepEqual(sync1.newlyAcceptedIds, ['M_HALL']);

    const storyRes = acceptMission(state, SAMPLE_MISSIONS, 'M_STORY_SIDE');
    assert.equal(storyRes.accepted, true);
    state = storyRes.state;

    // 两个任务同时处于 ACTIVE
    assert.equal(state.missionStates?.M_HALL?.status, 'ACTIVE');
    assert.equal(state.missionStates?.M_STORY_SIDE?.status, 'ACTIVE');

    // 重复接取同一任务应幂等返回 false
    const dupRes = acceptMission(state, SAMPLE_MISSIONS, 'M_STORY_SIDE');
    assert.equal(dupRes.accepted, false);

    const counts = getTerminalMissionCounts(state, SAMPLE_MISSIONS);
    assert.equal(counts.activeCount, 2);
    assert.equal(counts.unreadCount, 2);
});

test('sticky location objective persists even after leaving the location, until claimed', () => {
    let state = makeState({ currentLocationId: 'TOWER_HALL' as LocationId });
    state = syncMissionProgressAndAutoTriggers(state, SAMPLE_MISSIONS).state;
    assert.equal(isMissionReadyToClaim(SAMPLE_MISSIONS.missions[0], state.missionStates?.M_HALL, state), true);

    // 离开白塔大厅回到地图
    state = { ...state, currentLocationId: null };
    state = syncMissionProgressAndAutoTriggers(state, SAMPLE_MISSIONS).state;
    assert.equal(isMissionReadyToClaim(SAMPLE_MISSIONS.missions[0], state.missionStates?.M_HALL, state), true);

    const summary = getMissionProgressSummary(SAMPLE_MISSIONS.missions[0], state.missionStates?.M_HALL, state);
    assert.equal(summary[0].completed, true);
});

test('manual turn-in gates rewards until all objectives met, then applies rewards & nextEventId', () => {
    let state = makeState();
    state = acceptMission(state, SAMPLE_MISSIONS, 'M_STORY_SIDE').state;

    // 仅满足其一，不可交付
    state = { ...state, player: { ...state.player, empathy: 45 } };
    const earlyClaim = claimMissionRewards(state, SAMPLE_MISSIONS, 'M_STORY_SIDE');
    assert.equal(earlyClaim.claimed, false);

    // 两个目标都满足后可交付
    state = { ...state, completedEventIds: ['EV_CLUE'] };
    const claim = claimMissionRewards(state, SAMPLE_MISSIONS, 'M_STORY_SIDE');
    assert.equal(claim.claimed, true);
    assert.equal(claim.state.missionStates?.M_STORY_SIDE?.status, 'CLAIMED');
    assert.equal(claim.state.player.sanity, 100);
    assert.equal(claim.state.flags.clue_done, true);

    // 不可重复领奖
    const dupClaim = claimMissionRewards(claim.state, SAMPLE_MISSIONS, 'M_STORY_SIDE');
    assert.equal(dupClaim.claimed, false);
});

test('claiming M_HALL grants merit, sets flag, and returns nextEventId', () => {
    let state = makeState({ currentLocationId: 'TOWER_HALL' as LocationId });
    state = syncMissionProgressAndAutoTriggers(state, SAMPLE_MISSIONS).state;
    const claim = claimMissionRewards(state, SAMPLE_MISSIONS, 'M_HALL');
    assert.equal(claim.claimed, true);
    assert.equal(claim.nextEventId, 'EV_AFTER_HALL');
    assert.equal(claim.state.player.merit, 25);
    assert.equal(claim.state.flags.reported_hall, true);
});

test('timed mission expires when past deadline while untimed mission stays active forever', () => {
    let state = makeState({ completedEventIds: ['EV_CLUE'] });
    state = syncMissionProgressAndAutoTriggers(state, SAMPLE_MISSIONS).state;
    state = acceptMission(state, SAMPLE_MISSIONS, 'M_STORY_SIDE').state;

    // 第 2 天（M_HALL deadlineDay = 2，还剩 0 天 -> 今日截止，不过期）
    state = { ...state, player: { ...state.player, day: 2 } };
    assert.equal(getMissionRemainingDays(state.missionStates?.M_HALL, 2), 0);
    assert.equal(getMissionRemainingDays(state.missionStates?.M_STORY_SIDE, 2), null);
    let sync = syncMissionProgressAndAutoTriggers(state, SAMPLE_MISSIONS);
    state = sync.state;
    assert.equal(sync.expiredIds.length, 0);

    // 第 3 天（M_HALL deadlineDay = 2 -> 已过期；M_AFTER_ACCEPT_TIMED 1+3=4 -> 仍在；M_STORY_SIDE 不限时 -> 仍在）
    state = { ...state, player: { ...state.player, day: 3 } };
    sync = syncMissionProgressAndAutoTriggers(state, SAMPLE_MISSIONS);
    state = sync.state;
    assert.deepEqual(sync.expiredIds, ['M_HALL']);
    assert.equal(state.missionStates?.M_HALL?.status, 'EXPIRED');
    assert.equal(state.player.merit, 5); // 10 - 5
    assert.equal(state.flags.missed_hall, true);
    assert.equal(state.missionStates?.M_AFTER_ACCEPT_TIMED?.status, 'ACTIVE');
    assert.equal(state.missionStates?.M_STORY_SIDE?.status, 'ACTIVE');
});

test('markMissionsRead clears unread indicator', () => {
    let state = makeState();
    state = syncMissionProgressAndAutoTriggers(state, SAMPLE_MISSIONS).state;
    assert.equal(getTerminalMissionCounts(state, SAMPLE_MISSIONS).unreadCount, 1);
    state = markMissionsRead(state);
    assert.equal(getTerminalMissionCounts(state, SAMPLE_MISSIONS).unreadCount, 0);
});

test('saveSchema migrates legacy v5 activeMissionId into missionStates', () => {
    const legacyState = makeState({ activeMissionId: 'LEGACY_M1' });
    delete (legacyState as unknown as Record<string, unknown>).missionStates;
    const envelope = {
        kind: 'WT_SAVE',
        v: SAVE_VERSION - 1,
        data: legacyState,
    };
    const res = validateImportedSave(envelope);
    assert.equal(res.ok, true);
    if (res.ok) {
        assert.equal(res.data.missionStates?.LEGACY_M1?.status, 'ACTIVE');
    }
});
