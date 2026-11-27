// ============================================================
// engine/travel.ts — 地点移动结算（体力/时间/天气修正/进入事件）
// ============================================================

import { GameState, LocationId } from '../types.ts';
import { LOCATIONS } from '../constants.ts';
import { formatTimeStr, advanceTime } from './time.ts';
import { getTravelWeatherMod, getEntryWeatherMod, getWeatherLabel } from './tick.ts';
import { getEventForEntering } from './eventEngine.ts';
import { appendLog, clampStat } from './actions.ts';
import { isLocationUnlocked } from './unlocks.ts';
import { LOCATION_UNLOCKS } from '../content/progress.ts';

export interface TravelResult {
    state: GameState;
    eventId?: string;  // 进入地点触发的剧情事件
    blocked?: boolean; // 体力不足/未解锁无法移动
}

export const applyTravel = (prev: GameState, locationId: LocationId): TravelResult => {
    const loc = LOCATIONS.find(l => l.id === locationId);
    if (!loc) return { state: prev, blocked: true };

    // --- 区域未解锁（content/progress.ts 中的规则） ---
    if (!isLocationUnlocked(prev, locationId)) {
        const hint = LOCATION_UNLOCKS[locationId]?.hint ?? '该区域尚未解锁。';
        return {
            state: appendLog(prev, `【${loc.name}】${hint}`, 'system'),
            blocked: true,
        };
    }

    const travelStaminaMod = getTravelWeatherMod(prev.weather);
    const travelTimeCost = 1;
    const travelStaminaCost = (loc.travelStaminaCost || 0) + travelStaminaMod;

    // --- 体力不足 ---
    if (prev.player.stamina < travelStaminaCost) {
        return {
            state: appendLog(prev, `你太累了，没有力气在${getWeatherLabel(prev.weather)}中前往 ${loc.name}。`, 'system'),
            blocked: true,
        };
    }

    const { day, hour } = advanceTime(prev.player.day, prev.currentHour, travelTimeCost);
    const entrySanityMod = getEntryWeatherMod(prev.weather, loc.zone);
    // 夹紧到合法区间：以前这里是裸减法，体力/理智可以被扣成负数
    // （负数会让进度条、条件判断拿到越界值）
    const newStamina = clampStat(prev.player.stamina - travelStaminaCost);
    const newSanity = clampStat(prev.player.sanity - (loc.entrySanityCost || 0) - entrySanityMod);

    let narrative = `【${loc.name}】\n你抵达了此地。`;
    if (locationId !== LocationId.DORM) {
        narrative = `【${loc.name}】\n${loc.narrative}`;
        narrative += `\n(耗时 1h, 体力 -${travelStaminaCost}${travelStaminaMod > 0 ? ` [因${getWeatherLabel(prev.weather)}+${travelStaminaMod}]` : ''})`;
        if (entrySanityMod > 0) narrative += `\n迷雾缭绕的禁区更显压抑 (理智额外 -${entrySanityMod})`;
    }

    let state: GameState = {
        ...prev,
        currentScreen: locationId === LocationId.DORM ? 'DORM' : 'LOCATION',
        currentLocationId: locationId,
        currentHour: hour,
        player: { ...prev.player, day, stamina: newStamina, sanity: newSanity },
        playerPosition: locationId === LocationId.DORM ? { x: 350, y: 150 } : prev.playerPosition,
    };

    state = {
        ...state,
        logHistory: [...state.logHistory, {
            id: Date.now().toString() + '_move',
            day,
            timeStr: formatTimeStr(hour),
            text: narrative,
            type: 'narrative',
            zone: loc.zone,
        }],
    };

    // --- 进入地点触发的剧情事件 ---
    const event = getEventForEntering(state, locationId);

    return { state, eventId: event?.id };
};
