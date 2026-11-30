// ============================================================
// engine/missions.ts — 任务系统纯引擎（数据驱动、低耦合）
//
// 所有任务定义来自 content/data/missions.json：
//   - 支持「剧情选项派发（STORY_ONLY）」与「前置条件自动派发（AUTO）」
//   - 支持多任务同时进行（GameState.missionStates）
//   - 支持目标实时进度计算与「达成后锁定（sticky）」
//   - 支持「不限时（NONE）」与「限时（DAYS_AFTER_ACCEPT / FIXED_DAY）」
//   - 玩家在终端内手动「交付并领取奖励」，不自动暗中结算
// ============================================================

import type {
    EventConditions,
    GameState,
    MissionDeadline,
    MissionDefinition,
    MissionObjective,
    MissionOutcome,
    MissionRecord,
    MissionsData,
    StatCondition,
} from '../types.ts';
import { evalEventConditions, getStatValue } from './conditions.ts';
import { applyStatChanges } from './statChanges.ts';
import { appendLog } from './actions.ts';

/** 根据任务限时配置与接取天数，算出截止游戏日（undefined = 不限时） */
export const computeDeadlineDay = (
    deadline: MissionDeadline | undefined,
    acceptedDay: number,
): number | undefined => {
    if (!deadline || deadline.mode === 'NONE') return undefined;
    if (deadline.mode === 'DAYS_AFTER_ACCEPT') {
        const d = Math.max(0, Math.floor(deadline.days));
        return acceptedDay + d;
    }
    if (deadline.mode === 'FIXED_DAY') {
        return Math.max(1, Math.floor(deadline.day));
    }
    return undefined;
};

/** 距离截止还剩几天（0 = 今日截止，负数 = 已过期，null = 不限时） */
export const getMissionRemainingDays = (
    record: MissionRecord | undefined,
    currentDay: number,
): number | null => {
    if (!record || record.deadlineDay === undefined) return null;
    return record.deadlineDay - currentDay;
};

/** 判断某条目标是否在达成过一次后应保持勾选状态 */
export const isObjectiveSticky = (obj: MissionObjective): boolean => {
    if (obj.sticky !== undefined) return obj.sticky;
    return obj.conditions?.locationId !== undefined;
};

/** 判断单项任务目标当前是否达成 */
export const isObjectiveSatisfied = (
    obj: MissionObjective,
    record: MissionRecord | undefined,
    state: GameState,
): boolean => {
    if (record && isObjectiveSticky(obj) && (record.completedObjectiveIds ?? []).includes(obj.id)) {
        return true;
    }
    return evalEventConditions(state, obj.conditions);
};

export interface MissionObjectiveProgress {
    id: string;
    label: string;
    completed: boolean;
    sticky: boolean;
    numericProgress?: {
        current: number;
        target: number;
        stat: string;
        targetWho: string;
    };
}

const pickPrimaryNumericHint = (
    conds: EventConditions | undefined,
    state: GameState,
): MissionObjectiveProgress['numericProgress'] | undefined => {
    if (!conds) return undefined;
    const stats: StatCondition[] = conds.stats ?? [];
    if (stats.length > 0) {
        const first = stats[0];
        return {
            current: getStatValue(state, first.target, first.stat),
            target: first.value,
            stat: first.stat,
            targetWho: first.target,
        };
    }
    if (conds.minDay !== undefined) {
        return {
            current: state.player.day,
            target: conds.minDay,
            stat: 'day',
            targetWho: 'PLAYER',
        };
    }
    return undefined;
};

/** 获取某项任务的全部目标完成进度列表（供终端 UI 渲染） */
export const getMissionProgressSummary = (
    mission: MissionDefinition,
    record: MissionRecord | undefined,
    state: GameState,
): MissionObjectiveProgress[] =>
    (mission.objectives ?? []).map(obj => ({
        id: obj.id,
        label: obj.label,
        completed: isObjectiveSatisfied(obj, record, state),
        sticky: isObjectiveSticky(obj),
        numericProgress: pickPrimaryNumericHint(obj.conditions, state),
    }));

/** 判断任务是否已满足全部目标，可在终端交付领奖 */
export const isMissionReadyToClaim = (
    mission: MissionDefinition,
    record: MissionRecord | undefined,
    state: GameState,
): boolean => {
    if (!record || record.status !== 'ACTIVE') return false;
    if ((mission.objectives ?? []).length === 0) return false;
    return mission.objectives.every(obj => isObjectiveSatisfied(obj, record, state));
};

const applyMissionOutcome = (
    prev: GameState,
    outcome: MissionOutcome | undefined,
    fallbackLogText?: string,
): { state: GameState; nextEventId: string | null } => {
    let state = prev;
    if (!outcome) {
        if (fallbackLogText) state = appendLog(state, fallbackLogText, 'system');
        return { state, nextEventId: null };
    }
    if (outcome.changes && outcome.changes.length > 0) {
        state = applyStatChanges(state, outcome.changes);
    }
    if (outcome.setFlags && Object.keys(outcome.setFlags).length > 0) {
        state = {
            ...state,
            flags: { ...state.flags, ...outcome.setFlags },
        };
    }
    const text = outcome.logText?.trim() || fallbackLogText;
    if (text) {
        state = appendLog(state, text, 'system');
    }
    return {
        state,
        nextEventId: outcome.nextEventId ?? null,
    };
};

const ensureMissionMap = (state: GameState): Record<string, MissionRecord> =>
    state.missionStates ?? {};

/** 接取 / 派发指定任务（已接取或已完成的任务不会重复覆盖） */
export const acceptMission = (
    prev: GameState,
    missionsData: MissionsData,
    missionId: string,
    opts?: { silentLog?: boolean },
): { state: GameState; accepted: boolean } => {
    const def = (missionsData.missions ?? []).find(m => m.id === missionId);
    if (!def || def.enabled === false) {
        return { state: prev, accepted: false };
    }

    const currentMap = ensureMissionMap(prev);
    if (currentMap[missionId]) {
        return { state: prev, accepted: false };
    }

    const deadlineDay = computeDeadlineDay(def.deadline, prev.player.day);
    const completedObjectiveIds: string[] = [];
    for (const obj of def.objectives ?? []) {
        if (isObjectiveSticky(obj) && evalEventConditions(prev, obj.conditions)) {
            completedObjectiveIds.push(obj.id);
        }
    }

    const record: MissionRecord = {
        status: 'ACTIVE',
        acceptedDay: prev.player.day,
        acceptedHour: prev.currentHour,
        ...(deadlineDay !== undefined ? { deadlineDay } : {}),
        ...(completedObjectiveIds.length > 0 ? { completedObjectiveIds } : {}),
        unread: true,
    };

    let state: GameState = {
        ...prev,
        activeMissionId: prev.activeMissionId ?? missionId,
        missionStates: {
            ...currentMap,
            [missionId]: record,
        },
    };

    if (!opts?.silentLog) {
        const deadlineHint = deadlineDay !== undefined ? `（第 ${deadlineDay} 天前有效）` : '（不限时）';
        state = appendLog(state, `【新任务】${def.title}${deadlineHint} —— 可在顶部「终端」查看进度。`, 'system');
    }

    return { state, accepted: true };
};

export interface MissionSyncResult {
    state: GameState;
    newlyAcceptedIds: string[];
    expiredIds: string[];
    expiredNextEventId: string | null;
}

/**
 * 同步任务系统状态（纯函数，应在状态变化后轮询调用）：
 *   1. 检查进行中的限时任务是否超期 -> 标记 EXPIRED 并执行 onExpire 结算
 *   2. 锁定本轮新达成的 sticky 目标
 *   3. 自动派发满足 triggerConditions 且尚未接取的 AUTO 任务
 */
export const syncMissionProgressAndAutoTriggers = (
    prev: GameState,
    missionsData: MissionsData,
): MissionSyncResult => {
    const defs = missionsData.missions ?? [];
    const defById = new Map<string, MissionDefinition>(defs.map(m => [m.id, m]));
    const currentMap = ensureMissionMap(prev);

    let nextState = prev;
    let mapChanged = false;
    const nextMap: Record<string, MissionRecord> = { ...currentMap };
    const expiredIds: string[] = [];
    let expiredNextEventId: string | null = null;

    // 1. 推进活跃任务：判定超期 / 锁定已完成目标
    for (const [mid, rec] of Object.entries(currentMap)) {
        if (!rec || rec.status !== 'ACTIVE') continue;
        const def = defById.get(mid);

        if (rec.deadlineDay !== undefined && nextState.player.day > rec.deadlineDay) {
            nextMap[mid] = {
                ...rec,
                status: 'EXPIRED',
                expiredDay: nextState.player.day,
                unread: true,
            };
            mapChanged = true;
            expiredIds.push(mid);
            const fallbackText = `【任务过期】「${def?.title ?? mid}」已超过时限。`;
            const out = applyMissionOutcome(nextState, def?.onExpire, fallbackText);
            nextState = out.state;
            if (!expiredNextEventId && out.nextEventId) {
                expiredNextEventId = out.nextEventId;
            }
            continue;
        }

        if (!def) continue;
        const prevDone = rec.completedObjectiveIds ?? [];
        const added: string[] = [];
        for (const obj of def.objectives ?? []) {
            if (!isObjectiveSticky(obj)) continue;
            if (prevDone.includes(obj.id)) continue;
            if (evalEventConditions(nextState, obj.conditions)) {
                added.push(obj.id);
            }
        }
        if (added.length > 0) {
            nextMap[mid] = {
                ...rec,
                completedObjectiveIds: [...prevDone, ...added],
            };
            mapChanged = true;
        }
    }

    if (mapChanged) {
        const remainingActive = Object.keys(nextMap).find(k => nextMap[k]?.status === 'ACTIVE') ?? null;
        nextState = {
            ...nextState,
            activeMissionId: remainingActive,
            missionStates: nextMap,
        };
    }

    // 2. 自动派发 AUTO 任务
    const newlyAcceptedIds: string[] = [];
    for (const def of defs) {
        if (def.enabled === false) continue;
        if (def.triggerMode !== 'AUTO') continue;
        if (ensureMissionMap(nextState)[def.id]) continue;
        if (!evalEventConditions(nextState, def.triggerConditions)) continue;
        const res = acceptMission(nextState, missionsData, def.id);
        if (res.accepted) {
            nextState = res.state;
            newlyAcceptedIds.push(def.id);
        }
    }

    return {
        state: nextState,
        newlyAcceptedIds,
        expiredIds,
        expiredNextEventId,
    };
};

export interface MissionClaimResult {
    state: GameState;
    claimed: boolean;
    nextEventId: string | null;
}

/** 玩家在终端内手动交付任务并领取奖励 */
export const claimMissionRewards = (
    prev: GameState,
    missionsData: MissionsData,
    missionId: string,
): MissionClaimResult => {
    const def = (missionsData.missions ?? []).find(m => m.id === missionId);
    const currentMap = ensureMissionMap(prev);
    const rec = currentMap[missionId];
    if (!def || !rec || !isMissionReadyToClaim(def, rec, prev)) {
        return { state: prev, claimed: false, nextEventId: null };
    }

    const updatedRecord: MissionRecord = {
        ...rec,
        status: 'CLAIMED',
        claimedDay: prev.player.day,
        unread: false,
    };

    const nextMap: Record<string, MissionRecord> = {
        ...currentMap,
        [missionId]: updatedRecord,
    };

    const remainingActive = Object.keys(nextMap).find(k => nextMap[k]?.status === 'ACTIVE') ?? null;

    let state: GameState = {
        ...prev,
        activeMissionId: remainingActive,
        missionStates: nextMap,
    };

    const out = applyMissionOutcome(
        state,
        def.rewards,
        `【任务完成】「${def.title}」已交付。`,
    );
    state = out.state;

    return {
        state,
        claimed: true,
        nextEventId: out.nextEventId,
    };
};

/** 玩家打开终端任务面板时，清除新任务未读红点 */
export const markMissionsRead = (prev: GameState): GameState => {
    const map = prev.missionStates;
    if (!map) return prev;
    let changed = false;
    const nextMap: Record<string, MissionRecord> = {};
    for (const [id, rec] of Object.entries(map)) {
        if (rec?.unread) {
            nextMap[id] = { ...rec, unread: false };
            changed = true;
        } else {
            nextMap[id] = rec;
        }
    }
    return changed ? { ...prev, missionStates: nextMap } : prev;
};

export interface TerminalMissionCounts {
    activeCount: number;
    claimableCount: number;
    unreadCount: number;
    claimedCount: number;
    expiredCount: number;
}

/** 统计终端内任务角标与分栏数量 */
export const getTerminalMissionCounts = (
    state: GameState,
    missionsData: MissionsData,
): TerminalMissionCounts => {
    const defs = missionsData.missions ?? [];
    const defById = new Map<string, MissionDefinition>(defs.map(m => [m.id, m]));
    const map = ensureMissionMap(state);

    let activeCount = 0;
    let claimableCount = 0;
    let unreadCount = 0;
    let claimedCount = 0;
    let expiredCount = 0;

    for (const [id, rec] of Object.entries(map)) {
        if (!rec) continue;
        if (rec.unread) unreadCount++;
        if (rec.status === 'ACTIVE') {
            activeCount++;
            const def = defById.get(id);
            if (def && isMissionReadyToClaim(def, rec, state)) {
                claimableCount++;
            }
        } else if (rec.status === 'CLAIMED') {
            claimedCount++;
        } else if (rec.status === 'EXPIRED') {
            expiredCount++;
        }
    }

    return { activeCount, claimableCount, unreadCount, claimedCount, expiredCount };
};
