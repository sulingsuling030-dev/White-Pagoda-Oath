// ============================================================
// engine/uiTheme.ts — 新版机能 UI 规则与统一数值标签映射（纯函数层）
//
// 所有界面文案标签统一从 content/labels.ts 读取，避免各组件手写
// 「理智指数 / 理智水平 / 屏障强度」等不一致的硬编码字符串。
// ============================================================

import type {
    Character,
    PlayerStatKey,
    PlayerStats,
    ThemeId,
    WeatherType,
    ZoneId,
} from '../types';
import { charStatLabel, playerStatLabel } from '../content/labels';

export type StatTone = 'CYAN' | 'ROSE' | 'EMERALD' | 'SKY' | 'INDIGO' | 'AMBER' | 'VIOLET';

export interface StatDisplayItem {
    key: string;
    label: string;
    value: number;
    max: number;
    isPercent: boolean;
    tone: StatTone;
}

export const WEATHER_LABELS: Record<WeatherType, string> = {
    SUNNY: '晴朗',
    RAINY: '阴雨',
    FOGGY: '浓雾',
    STORM: '雷暴',
};

export const ZONE_NAMES: Record<ZoneId, string> = {
    WHITE_CORE: '核心枢纽',
    WARM_HEARTH: '生活中心',
    IRON_CAGE: '军事禁区',
    GRAY_ZONE: '底层暗域',
};

/** 是否启用新版简洁机能 UI（去多余英文/假遥测，日志居中，统一读取 labels.json） */
export const isCleanUiTheme = (themeId: ThemeId): boolean => themeId === 'TACTICAL_DARK';

/** 桌面端三栏顺序：新版将剧情日志放在中间主阅读位 */
export const getDesktopColumnOrder = (themeId: ThemeId): 'LOG_CENTER' | 'LOG_RIGHT' =>
    isCleanUiTheme(themeId) ? 'LOG_CENTER' : 'LOG_RIGHT';

/** 玩家核心状态栏：严格读取 labels.json 显示名，非百分比数值不加 % */
export const getPlayerVitalSpecs = (player: Pick<PlayerStats, 'sanity' | 'stamina' | 'empathy' | 'shielding'>): StatDisplayItem[] => [
    {
        key: 'sanity',
        label: playerStatLabel('sanity'),
        value: player.sanity,
        max: 100,
        isPercent: true,
        tone: 'CYAN',
    },
    {
        key: 'stamina',
        label: playerStatLabel('stamina'),
        value: player.stamina,
        max: 100,
        isPercent: true,
        tone: 'EMERALD',
    },
    {
        key: 'empathy',
        label: playerStatLabel('empathy'),
        value: player.empathy,
        max: 100,
        isPercent: false,
        tone: 'VIOLET',
    },
    {
        key: 'shielding',
        label: playerStatLabel('shielding'),
        value: player.shielding,
        max: 100,
        isPercent: false,
        tone: 'AMBER',
    },
];

/** 玩家社交与状态指标 */
export const getPlayerSocialSpecs = (player: Pick<PlayerStats, 'merit' | 'cleanliness'>): { key: PlayerStatKey; label: string; value: number }[] => [
    { key: 'merit', label: playerStatLabel('merit'), value: player.merit },
    { key: 'cleanliness', label: playerStatLabel('cleanliness'), value: player.cleanliness },
];

/** 角色档案核心数值（严格读取 labels.json） */
export const getCharCoreSpecs = (char: Pick<Character, 'pollution' | 'shielding'>): StatDisplayItem[] => [
    {
        key: 'pollution',
        label: charStatLabel('pollution'),
        value: char.pollution,
        max: 100,
        isPercent: false,
        tone: char.pollution > 60 ? 'ROSE' : char.pollution > 30 ? 'AMBER' : 'EMERALD',
    },
    {
        key: 'shielding',
        label: charStatLabel('shielding'),
        value: char.shielding,
        max: 100,
        isPercent: false,
        tone: 'SKY',
    },
];

/** 角色档案心理数值（严格读取 labels.json） */
export const getCharPsycheSpecs = (char: Pick<Character, 'paranoia' | 'brutality' | 'craving'>): StatDisplayItem[] => [
    {
        key: 'paranoia',
        label: charStatLabel('paranoia'),
        value: char.paranoia,
        max: 100,
        isPercent: false,
        tone: 'INDIGO',
    },
    {
        key: 'brutality',
        label: charStatLabel('brutality'),
        value: char.brutality,
        max: 100,
        isPercent: false,
        tone: 'ROSE',
    },
    {
        key: 'craving',
        label: charStatLabel('craving'),
        value: char.craving,
        max: 100,
        isPercent: false,
        tone: 'AMBER',
    },
];

/** 顶栏当前位置文案 */
export const getCurrentPlaceLabel = (
    screen: 'MAP' | 'LOCATION' | 'DORM',
    locationId: string | null,
    locations: ReadonlyArray<{ id: string; name: string }>,
): string => {
    if (screen === 'DORM') return '个人宿舍';
    if (screen === 'LOCATION' && locationId) {
        return locations.find(l => l.id === locationId)?.name || '未知地点';
    }
    return '区域总览';
};

/** 数值条安全百分比 */
export const clampMeterPercent = (value: number, max = 100): number => {
    if (!Number.isFinite(value) || max <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((value / max) * 100)));
};
