// ============================================================
// engine/tick.ts — 世界时钟 Tick（每次游戏内小时变化时运行）
// 负责：清洁度衰减、天气轮转、随机加密邮件、污染警报
// ============================================================

import { GameState, WeatherType, LocationId, Character, CharacterClass, LogEntry } from '../types.ts';
import { LOCATIONS } from '../constants.ts';
import { formatTimeStr } from './time.ts';

export const rollWeather = (): WeatherType => {
    const rand = Math.random();
    if (rand < 0.5) return WeatherType.SUNNY;
    if (rand < 0.75) return WeatherType.RAINY;
    if (rand < 0.9) return WeatherType.FOGGY;
    return WeatherType.STORM;
};

export const getWeatherLabel = (w: WeatherType): string => {
    switch (w) {
        case WeatherType.SUNNY: return '晴朗';
        case WeatherType.RAINY: return '阴雨';
        case WeatherType.FOGGY: return '浓雾';
        case WeatherType.STORM: return '雷暴';
    }
};

/** 移动时的天气体力修正 */
export const getTravelWeatherMod = (weather: WeatherType): number => {
    if (weather === WeatherType.RAINY) return 2;
    if (weather === WeatherType.STORM) return 5;
    return 0;
};

/** 进入区域时的天气理智修正 */
export const getEntryWeatherMod = (weather: WeatherType, zone?: string): number => {
    if (weather === WeatherType.FOGGY && (zone === 'IRON_CAGE' || zone === 'GRAY_ZONE')) return 3;
    return 0;
};

const getZone = (state: GameState) =>
    LOCATIONS.find(l => l.id === state.currentLocationId)?.zone;

/** 小时 Tick：返回新状态（无变化则返回原状态） */
export const applyHourTick = (prev: GameState): GameState => {
    const newHour = prev.currentHour;
    const currentZone = getZone(prev);
    const newLogs: LogEntry[] = [];

    // 清洁度衰减（在宿舍/医疗中心不衰减）
    let cleanliness = prev.player.cleanliness;
    if (prev.currentScreen !== 'DORM' && prev.currentLocationId !== LocationId.MEDICAL_CENTER) {
        cleanliness = Math.max(0, cleanliness - 1);
    }

    // 随机加密邮件
    let hasUnreadMail = prev.hasUnreadMail;
    if (newHour > 8 && newHour < 22 && newHour % 4 === 0 && Math.random() < 0.3 && !hasUnreadMail) {
        hasUnreadMail = true;
        newLogs.push({
            id: Date.now().toString() + '_mail',
            day: prev.player.day,
            timeStr: formatTimeStr(newHour),
            text: '【系统提示】你的个人终端收到一封加密信息。',
            type: 'system',
            zone: currentZone,
        });
    }

    // 天气轮转（0/6/12/18 点）
    let weather = prev.weather;
    if ([0, 6, 12, 18].includes(newHour)) {
        const rolled = rollWeather();
        if (rolled !== prev.weather) {
            weather = rolled;
            newLogs.push({
                id: Date.now().toString() + '_weather',
                day: prev.player.day,
                timeStr: formatTimeStr(newHour),
                text: `【环境变化】塔外天气转为${getWeatherLabel(weather)}。`,
                type: 'system',
                zone: currentZone,
            });
        }
    }

    // 污染警报
    Object.values(prev.characters).forEach((char: Character) => {
        if (char.class === CharacterClass.SENTINEL && char.pollution > 80 && Math.random() < 0.1) {
            newLogs.push({
                id: Date.now().toString() + `_pollute_${char.id}`,
                day: prev.player.day,
                timeStr: formatTimeStr(newHour),
                text: `【系统警报】检测到 ${char.name} 的精神污染指数 dangerously high。失控风险激增，请尽快进行疏导。`,
                type: 'system',
                zone: currentZone,
            });
        }
    });

    const playerChanged = cleanliness !== prev.player.cleanliness;
    if (newLogs.length === 0 && !playerChanged && hasUnreadMail === prev.hasUnreadMail && weather === prev.weather) {
        return prev;
    }

    return {
        ...prev,
        player: { ...prev.player, cleanliness },
        hasUnreadMail,
        weather,
        logHistory: [...prev.logHistory, ...newLogs],
    };
};
