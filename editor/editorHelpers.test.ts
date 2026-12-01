import test from 'node:test';
import assert from 'node:assert/strict';
import {
    CharacterId,
    CombatData,
    GameEvent,
    LocationId,
    MissionsData,
} from '../types';
import {
    buildGlobalSearchItems,
    collectMissionLinkedEventIds,
    duplicateChoice,
    filterEvents,
    findEventUpstreamSources,
    moveItem,
    summarizeConditions,
} from './editorHelpers';

test('moveItem swaps adjacent items and respects bounds', () => {
    assert.deepEqual(moveItem(['a', 'b', 'c'], 0, 1), ['b', 'a', 'c']);
    assert.deepEqual(moveItem(['a', 'b', 'c'], 2, -1), ['a', 'c', 'b']);
    assert.deepEqual(moveItem(['a', 'b', 'c'], 0, -1), ['a', 'b', 'c']);
    assert.deepEqual(moveItem(['a', 'b', 'c'], 2, 1), ['a', 'b', 'c']);
});

test('duplicateChoice returns a deep clone without shared nested references', () => {
    const orig = {
        text: '测试选项',
        effects: [{ target: 'PLAYER' as const, stat: 'sanity' as const, value: 5 }],
        setFlags: { flag_a: true },
    };
    const copy = duplicateChoice(orig);
    copy.effects![0].value = 99;
    copy.setFlags!.flag_a = false;
    assert.equal(orig.effects![0].value, 5);
    assert.equal(orig.setFlags!.flag_a, true);
});

test('summarizeConditions formats concise Chinese summary', () => {
    const locMap = new Map([['TRAINING_GROUND', '训练场']]);
    assert.equal(summarizeConditions(undefined), '无前置条件');
    assert.equal(
        summarizeConditions(
            {
                stats: [{ target: 'PLAYER', stat: 'sanity', comparison: 'gte', value: 40 }],
                flags: { f1: true, f2: false },
                minDay: 3,
                locationId: LocationId.TRAINING_GROUND,
                eventsCompleted: ['EV_1'],
            },
            locMap,
        ),
        '1条数值 · 2个标记 · 第3天起 · 位于训练场 · 前置1条剧情',
    );
});

test('findEventUpstreamSources locates upstream event choices, missions, and combats', () => {
    const events: GameEvent[] = [
        {
            id: 'EV_1',
            title: '序幕',
            characterId: CharacterId.NONE,
            narrative: '内容',
            trigger: { type: 'THRESHOLD' },
            choices: [{ text: '继续', nextEventId: 'EV_2', effects: [] }],
        },
        {
            id: 'EV_2',
            title: '后续',
            characterId: CharacterId.NONE,
            narrative: '内容2',
            trigger: { type: 'NONE' },
            choices: [{ text: '结束', effects: [] }],
        },
    ];
    const missions: MissionsData = {
        version: 1,
        missions: [
            {
                id: 'M1',
                title: '委托',
                category: 'SIDE',
                sender: '白塔终端',
                description: 'desc',
                enabled: true,
                triggerMode: 'STORY_ONLY',
                deadline: { mode: 'NONE' },
                objectives: [],
                rewards: { nextEventId: 'EV_2' },
                onExpire: { nextEventId: 'EV_2' },
            },
        ],
    };
    const combats: CombatData = {
        version: 1,
        globals: {
            turnLimit: 8,
            successLine: 30,
            maxRounds: 8,
            baseStrike: { staminaCost: 8, damage: 12, sanityCost: 4 },
        } as unknown as CombatData['globals'],
        tiers: [],
        encounters: [
            {
                id: 'CB_1',
                title: '净化测试',
                characterId: CharacterId.ALEX,
                entry: { locationId: LocationId.TRAINING_GROUND, minPollution: 60, chance: 1 },
                rewards: {
                    onWin: { nextEventId: 'EV_2', changes: [] },
                },
            } as unknown as CombatData['encounters'][number],
        ],
    };

    const sources = findEventUpstreamSources('EV_2', events, missions, combats);
    assert.equal(sources.length, 4);
    assert.equal(sources[0].kind, 'EVENT_CHOICE');
    assert.equal(sources[0].eventId, 'EV_1');
    assert.equal(sources[1].kind, 'MISSION_REWARD');
    assert.equal(sources[2].kind, 'MISSION_EXPIRE');
    assert.equal(sources[3].kind, 'COMBAT_REWARD');
    assert.equal(sources[3].locationId, LocationId.TRAINING_GROUND);
});

test('filterEvents & collectMissionLinkedEventIds filter across stage, trigger, issues, and missions', () => {
    const events: GameEvent[] = [
        {
            id: 'EV_A',
            title: '行动事件',
            characterId: CharacterId.ALEX,
            stage: '初识',
            narrative: 'n',
            trigger: { type: 'ACTION', actionId: 'act1' },
            choices: [{ text: '接取', acceptMissionId: 'M1', effects: [] }],
        },
        {
            id: 'EV_B',
            title: '后续事件',
            characterId: CharacterId.NONE,
            stage: '试探',
            narrative: 'n',
            trigger: { type: 'NONE' },
            choices: [{ text: 'ok', effects: [] }],
        },
    ];
    const linked = collectMissionLinkedEventIds(events, {
        version: 1,
        missions: [
            {
                id: 'M1',
                title: '任务一',
                category: 'MAIN',
                sender: '白塔终端',
                description: 'd',
                enabled: true,
                triggerMode: 'STORY_ONLY',
                deadline: { mode: 'NONE' },
                objectives: [],
                rewards: { nextEventId: 'EV_B' },
            },
        ],
    });
    assert.equal(linked.has('EV_A'), true);
    assert.equal(linked.has('EV_B'), true);

    assert.deepEqual(
        filterEvents(events, {
            query: '',
            stageFilter: 'ALL',
            triggerFilter: 'NONE',
            focusFilter: 'ALL',
        }).map(e => e.id),
        ['EV_B'],
    );
    assert.deepEqual(
        filterEvents(events, {
            query: '',
            stageFilter: 'ALL',
            triggerFilter: 'ALL',
            focusFilter: 'ISSUES',
            issueEventIds: new Set(['EV_A']),
        }).map(e => e.id),
        ['EV_A'],
    );
});

test('buildGlobalSearchItems finds events, missions, and flags', () => {
    const items = buildGlobalSearchItems(
        {
            events: [
                {
                    id: 'EV_ALPHA',
                    title: '白塔登记',
                    characterId: CharacterId.NONE,
                    narrative: 'n',
                    trigger: { type: 'THRESHOLD' },
                    choices: [{ text: '好', setFlags: { registered_tower: true }, effects: [] }],
                },
            ],
            missions: {
                version: 1,
                missions: [
                    {
                        id: 'MSN_1',
                        title: '登记报到',
                        category: 'MAIN',
                        sender: '白塔终端',
                        description: 'd',
                        enabled: true,
                        triggerMode: 'STORY_ONLY',
                        deadline: { mode: 'NONE' },
                        objectives: [],
                        rewards: {},
                    },
                ],
            },
            characters: [],
            locations: [],
        },
        '登记',
        ['registered_tower'],
    );
    assert.equal(items.some(i => i.kind === 'EVENT' && i.id === 'EV_ALPHA'), true);
    assert.equal(items.some(i => i.kind === 'MISSION' && i.id === 'MSN_1'), true);

    const flagItems = buildGlobalSearchItems(
        {
            events: [
                {
                    id: 'EV_ALPHA',
                    title: '白塔登记',
                    characterId: CharacterId.NONE,
                    narrative: 'n',
                    trigger: { type: 'THRESHOLD' },
                    choices: [{ text: '好', setFlags: { registered_tower: true }, effects: [] }],
                },
            ],
            characters: [],
            locations: [],
        },
        'registered',
        ['registered_tower'],
    );
    assert.equal(flagItems[0]?.kind, 'FLAG');
    assert.equal(flagItems[0]?.eventId, 'EV_ALPHA');
});
