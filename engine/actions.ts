// ============================================================
// engine/actions.ts — 行动与结算引擎（纯函数）
// App.tsx 只负责调用这里并 setState，所有游戏规则集中于此。
//
// 主流程：
//   applyLocationAction()  执行地点行动（扣体力/推进时间/加数值/写日志）
//      -> 返回关联的 ACTION 剧情事件 ID
//   applyEventChoice()     玩家做出剧情选项（加数值/设 flag/写日志）
//      -> 返回事件链的下一个事件 ID
//   之后由 eventEngine.getPendingThresholdEvent() 检查阈值剧情，
//   形成 "行动 -> 剧情 -> 数值 -> 新剧情" 的完整闭环。
// ============================================================

import {
    GameState, LocationAction, StatChange, LogEntry, Character,
    CharacterId, LocationId, GameEvent
} from '../types';
import { SCENTS } from '../constants';
import { formatTimeStr, advanceTime, getAbsoluteHour } from './time';
import { getEventForAction } from './eventEngine';
import { resolveCooldownHours } from './cooldown';

// --- 冷却配置：行动 ID -> 冷却小时数 ---
export const ACTION_COOLDOWNS: Record<string, number> = {
    rest_on_sofa: 4,
};

/** 检查行动是否处于冷却中，返回剩余小时（0 = 可用） */
export const getCooldownRemaining = (state: GameState, actionId: string): number => {
    const availableAt = state.actionCooldowns?.[actionId];
    if (availableAt === undefined) return 0;
    const now = getAbsoluteHour(state.player.day, state.currentHour);
    return Math.max(0, availableAt - now);
};

// --- 通用工具 ---

/** 追加一条日志 */
export const appendLog = (state: GameState, text: string, type: LogEntry['type'], zone?: LogEntry['zone']): GameState => ({
    ...state,
    logHistory: [...state.logHistory, {
        id: Date.now().toString() + '_' + Math.random().toString(36).slice(2, 6),
        day: state.player.day,
        timeStr: formatTimeStr(state.currentHour),
        text,
        type,
        zone: zone ?? state.logHistory[state.logHistory.length - 1]?.zone,
    }],
});

// 玩家数值（体力/理智/…）的合法区间。
// 取值依据：constants.ts 的 INITIAL_PLAYER 把 stamina/sanity 都初始化为 100，
// 且本项目此前唯一的截断实现（本文件 applyStatChanges 里的 clamp）也是 0-100。
// 现在把它提成显式常量 —— travel.ts 之前直接 `stamina - cost` 不截断，会算出负值。
export const PLAYER_STAT_MIN = 0;
export const PLAYER_STAT_MAX = 100;
/** 夹紧到 [PLAYER_STAT_MIN, PLAYER_STAT_MAX] */
export const clampStat = (v: number): number =>
    Math.min(PLAYER_STAT_MAX, Math.max(PLAYER_STAT_MIN, v));

/** 应用一组数值变化（纯函数，0-100 截断；compatibility 写入 current） */
export const applyStatChanges = (state: GameState, changes: StatChange[]): GameState => {
    if (!changes || changes.length === 0) return state;

    const newPlayer = { ...state.player };
    const newChars = { ...state.characters };

    const clamp = clampStat;

    changes.forEach(change => {
        if (change.target === 'PLAYER') {
            const key = change.stat as string;
            const cur = (newPlayer as unknown as Record<string, unknown>)[key];
            if (typeof cur === 'number') {
                (newPlayer as unknown as Record<string, unknown>)[key] = clamp(cur + change.value);
            }
        } else {
            const charId = change.target as CharacterId;
            const char = newChars[charId];
            if (!char) return;
            const key = change.stat as string;

            if (key === 'compatibility') {
                newChars[charId] = {
                    ...char,
                    compatibility: { ...char.compatibility, current: clamp(char.compatibility.current + change.value) }
                };
                return;
            }

            const cur = (char as unknown as Record<string, unknown>)[key];
            if (typeof cur === 'number') {
                newChars[charId] = {
                    ...char,
                    [key]: clamp(cur + change.value),
                } as Character;
            }
        }
    });

    return { ...state, player: newPlayer, characters: newChars };
};

export interface ActionResult {
    state: GameState;
    eventId?: string;   // 行动关联的剧情事件
    blocked?: boolean;  // 体力不足等原因被拦截
}

/** 执行一个地点行动（主入口） */
export const applyLocationAction = (prev: GameState, action: LocationAction): ActionResult => {
    // --- 体力检查 ---
    if (prev.player.stamina < action.staminaCost) {
        return { state: appendLog(prev, '你的体力不足以执行此操作。', 'system'), blocked: true };
    }

    // --- 冷却检查 ---
    const cooldownRemaining = getCooldownRemaining(prev, action.id);
    if (cooldownRemaining > 0) {
        return { state: appendLog(prev, `该行动尚在冷却中（剩余约 ${Math.ceil(cooldownRemaining)} 小时）。`, 'system'), blocked: true };
    }

    let state = prev;
    let logText = action.resultLog;

    // --- 特殊行动：邀请塞缪尔到宿舍（切换场景 + NPC 入住） ---
    if (action.id === 'invite_samuel_dorm') {
        const newChars = { ...state.characters };
        newChars[CharacterId.SAMUEL] = { ...newChars[CharacterId.SAMUEL], currentLocationId: LocationId.DORM };
        state = {
            ...state,
            currentScreen: 'DORM',
            currentLocationId: LocationId.DORM,
            npcInDorm: CharacterId.SAMUEL,
            npcPosition: { x: 380, y: 150 },
            playerPosition: { x: 350, y: 150 },
            characters: newChars,
            player: { ...state.player, stamina: state.player.stamina - action.staminaCost },
        };
        state = appendLog(state, action.resultLog, 'action');
        return { state };
    }

    // --- 扣体力 ---
    state = { ...state, player: { ...state.player, stamina: state.player.stamina - action.staminaCost } };

    // --- 推进时间 ---
    let timeResult: { day: number; hour: number };
    if (action.id === 'deep_sleep') {
        // 深度睡眠：直接到次日 07:00
        timeResult = { day: state.player.day + 1, hour: 7 };
        state = { ...state, player: { ...state.player, cleanliness: 100, stamina: 100 } };
    } else {
        timeResult = advanceTime(state.player.day, state.currentHour, action.timeCost);
    }
    state = {
        ...state,
        currentHour: timeResult.hour,
        player: { ...state.player, day: timeResult.day },
    };

    // --- 特殊行动效果 ---
    if (action.id === 'view_collection') {
        const items = state.player.keyItems || [];
        logText = items.length === 0
            ? '展示柜里空空如也。'
            : `【收藏品清单】\n${items.map(i => `◈ ${i}`).join('\n')}`;
    }

    if (action.id === 'meet_dealer') {
        const inhibitorName = '高纯度抑制剂 (Type-X)';
        const keyItems = [...(state.player.keyItems || [])];
        if (!keyItems.includes(inhibitorName)) {
            keyItems.push(inhibitorName);
            logText += `\n【系统提示】获得物品：${inhibitorName}`;
            state = {
                ...state,
                player: { ...state.player, keyItems },
                flags: { ...state.flags, trade_inhibitor_started: false },
            };
        }
    }

    if (action.id === 'take_shower') {
        state = { ...state, player: { ...state.player, cleanliness: 100 } };
    }
    if (action.id === 'process_files') {
        state = { ...state, hasUnreadMail: false };
    }
    if (action.id === 'check_mirror') {
        const currentScentIndex = SCENTS.indexOf(state.player.scent);
        const nextScent = SCENTS[(currentScentIndex + 1) % SCENTS.length];
        state = { ...state, player: { ...state.player, scent: nextScent } };
        logText += `\n你的向导素气味切换为【${nextScent}】。`;
    }

    // --- 通用数值结算 ---
    state = applyStatChanges(state, action.changes);

    // --- 冷却登记 ---
    // 数据优先：行动自己在 locations.json 里写了 cooldownHours 就用它，
    // 没写才回落常量表。改造前只读常量表 —— 于是 types.ts 声明的
    // cooldownHours? 是一个「能存、能通过校验、但永远不生效」的假开关。
    const cooldownHours = resolveCooldownHours(action, ACTION_COOLDOWNS);
    if (cooldownHours !== undefined) {
        state = {
            ...state,
            actionCooldowns: {
                ...state.actionCooldowns,
                [action.id]: getAbsoluteHour(state.player.day, state.currentHour) + cooldownHours,
            },
        };
    }

    // --- 写日志（使用结算后的时间） ---
    state = appendLog(state, logText, 'action');

    // --- 检查行动关联的剧情事件 ---
    const event = getEventForAction(state, action.id);

    return { state, eventId: event?.id };
};

export interface ChoiceResult {
    state: GameState;
    nextEventId?: string; // 事件链：紧接着触发的下一个事件
}

/** 玩家对剧情事件做出选择（主入口） */
export const applyEventChoice = (prev: GameState, event: GameEvent, choiceIndex: number): ChoiceResult => {
    const choice = event.choices[choiceIndex];
    if (!choice) return { state: prev };

    let state = prev;

    // --- 标记事件完成（once 事件防重复） ---
    if ((event.once ?? true) && !isCompleted(state, event.id)) {
        state = { ...state, completedEventIds: [...(state.completedEventIds ?? []), event.id] };
    }

    // --- 数值效果 ---
    if (choice.effects && choice.effects.length > 0) {
        state = applyStatChanges(state, choice.effects);
    }

    // --- 设置 flag ---
    if (choice.setFlags) {
        state = { ...state, flags: { ...state.flags, ...choice.setFlags } };
    }

    // --- 写日志 ---
    const logText = choice.resultText
        ? `你选择了: ${choice.text}\n${choice.resultText}`
        : `你选择了: ${choice.text}`;
    state = appendLog(state, logText, 'action');

    return { state, nextEventId: choice.nextEventId };
};

const isCompleted = (state: GameState, eventId: string): boolean =>
    (state.completedEventIds ?? []).includes(eventId);
