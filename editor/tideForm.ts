// ============================================================
// editor/tideForm.ts — 虫潮战（tides.json 第 9 文件）的表单更新逻辑（纯函数）
//
// 【为什么单独一个 .ts】
// 与 combatForm.ts / locationForm.ts 同一个道理：这里每一条都是「改一处、不能把
// 别的字段弄丢」的决策。写在 .tsx 里只能靠打包后点一遍；搬出来之后
// node --experimental-strip-types 可以直接 import 实跑，成为 verify-editor-model
// 的常驻断言（写入 → docToDataFiles → 回读 JSON）。
//
// 【铁律 1：只展开不改形】
// 一律 `{ ...原对象, 要改的字段 }`，绝不逐字段重建。编辑器没建模的字段
// （用户在 JSON 里手写的 setFlags / nextEventId / 其它分区）必须原样带过去。
//
// 【铁律 2：按角色 id 字符串索引，零硬编码角色】
// eligibilityOverrides / tutorialOverrides / perSentinelChanges / sentinelMeta /
// forcedRoster 全部用 Record<string,…> / string[]，键就是角色 id 文本。
// 删角色 → cascadeRemoveCharacter 级联清键；改 id → renameCharacterKey 迁键；
// 残留键 → orphanTideKeys 只 warn 不报错（老档/外部导入不能因此崩）。
//
// 【铁律 3：绝不提供假开关】
// 五收益块没有 pollution 输入（侵蚀走战斗结束值写回）；bondTiers 没有
// obeyBonus（第五轮拍板删除）。setPerSentinelChange / setPlayerChange 在
// 函数层直接拒绝 pollution，UI 的下拉里也不列这一项。
//
// 【三件套】本文件是③编辑器写入点；①engine 读取点在 engine/tideCombat.ts、
// engine/tideEntry.ts 与 App.tsx，②校验点在 content/validateContent.ts、
// scripts/check-content.mjs 与 editor/model.ts 的 validateDoc。
// ============================================================

import type {
    TideData, TideEncounter, TideGlobalConfig, TideBondTier, TideDefy,
    TideDefyKind, TideCommand, AttackPattern, TidePosition, TideStrength,
    TideEligibility, TideWave, TideRewardBlock, TideTutorialOverride,
    TideTutorialSetup, TideTutorialStep, TideSentinelMeta, TideSootheRules,
    TidePollutionRising, StatChange, Character, GameLocation,
    TideFormConfig, TideRoleThresholds, TideSynergyConfig, TideHpConfig, TideLogConfig,
} from '../types.ts';

// ---------------------------------------------------------------
// 字段元数据（UI 只按这张表渲染，加字段必须同时改校验与引擎读取点）
// ---------------------------------------------------------------

export interface TideNumberFieldMeta {
    key: string;
    label: string;
    hint: string;
    min: number;
    max: number;
    /** 整数契约；false 表示允许小数（攻击系数/公式权重） */
    integer: boolean;
    step?: number;
}

/** 表1：全局参数（14 个字段；masteryOn 是布尔位，单独一个开关函数） */
export const TIDE_GLOBAL_FIELDS: readonly TideNumberFieldMeta[] = [
    { key: 'base', label: '服从度 BASE', hint: '服从度公式的起点', min: 0, max: 100, integer: true },
    { key: 'kCraving', label: '好感系数', hint: '好感对服从度的权重', min: 0, max: 2, integer: false, step: 0.05 },
    { key: 'kEmpathy', label: '疏导力系数', hint: '你的疏导力对服从度的权重', min: 0, max: 2, integer: false, step: 0.05 },
    { key: 'kParanoia', label: '固执系数', hint: '固执对服从度是负向权重', min: 0, max: 2, integer: false, step: 0.05 },
    { key: 'kPollution', label: '侵蚀系数', hint: '侵蚀对服从度是负向权重', min: 0, max: 2, integer: false, step: 0.05 },
    { key: 'tierObey', label: '依令阈值', hint: '服从度 ≥ 此值 → 依令；必须严格大于打折阈值', min: 1, max: 100, integer: true },
    { key: 'tierDiscount', label: '打折阈值', hint: '服从度 ≥ 此值 → 打折；再低就是抗命', min: 0, max: 99, integer: true },
    { key: 'teamSize', label: '编队位数', hint: '一场最多几名哨兵上场', min: 1, max: 6, integer: true },
    { key: 'roundLimit', label: '回合上限', hint: '超过还没压回去就判超时', min: 1, max: 50, integer: true },
    { key: 'lineInit', label: '白塔防线初值', hint: '开战时防线的起始值', min: 1, max: 1000, integer: true },
    { key: 'prepWindowDays', label: '备战窗口（天）', hint: '开战前多少天内可以准备', min: 0, max: 30, integer: true },
    { key: 'masteryW1', label: '增强公式 W1', hint: '攻略程度增强项权重 1（masteryOn 打开才生效）', min: 0, max: 1, integer: false, step: 0.05 },
    { key: 'masteryW2', label: '增强公式 W2', hint: '攻略程度增强项权重 2（masteryOn 打开才生效）', min: 0, max: 1, integer: false, step: 0.05 },
];

/** 表13：战场疏导（sootheObeyBonus 是窗口期服从加成，不是羁绊加成） */
export const TIDE_SOOTHE_FIELDS: readonly TideNumberFieldMeta[] = [
    { key: 'sootheWindowRounds', label: '窗口回合数', hint: '默认 4，硬上限 6；填 >6 当场亮红、validateTides 报 error 拦保存', min: 1, max: 6, integer: true },
    { key: 'soothePerRound', label: '每回合降幅', hint: '建议 8–15；窗口内每回合对目标侵蚀 −D', min: 1, max: 30, integer: true },
    { key: 'sootheStaminaCost', label: '体力成本', hint: '建议 6–10；每次疏导消耗', min: 0, max: 50, integer: true },
    { key: 'sootheObeyBonus', label: '服从度加成', hint: '建议 +10/+15；窗口期该目标服从加成（与羁绊无关）', min: 0, max: 50, integer: true },
];

/** 表14：侵蚀上升与失能 */
export const TIDE_POLLUTION_FIELDS: readonly TideNumberFieldMeta[] = [
    { key: 'biteGain', label: '撕咬增幅', hint: '建议 10–18；BITE 单体侵蚀增幅', min: 1, max: 50, integer: true },
    { key: 'mistGain', label: '侵蚀雾增幅', hint: '建议 6–12；MIST 全队侵蚀增幅', min: 1, max: 50, integer: true },
    { key: 'disableThreshold', label: '失能阈值', hint: '建议 65–85；侵蚀 ≥ 此值本场失能。改动会联动校验教程覆盖值', min: 0, max: 100, integer: true },
    { key: 'pollutionMin', label: '侵蚀下限', hint: '侵蚀值下界（通常 0）', min: 0, max: 100, integer: true },
    { key: 'pollutionMax', label: '侵蚀上限', hint: '侵蚀值上界（通常 100），必须大于下限', min: 1, max: 100, integer: true },
];

/** 表2：羁绊分档 —— 只有三字段，绝无 obeyBonus */
export const TIDE_BOND_FIELDS: readonly TideNumberFieldMeta[] = [
    { key: 'minCraving', label: '好感下限', hint: '好感 ≥ 此值进入本档', min: 0, max: 100, integer: true },
    { key: 'strengthScale', label: '强度系数', hint: '本档上场强度倍率，如 0.7 / 1.15', min: 0, max: 3, integer: false, step: 0.05 },
];

/** 表5c：每场强度 */
export const TIDE_STRENGTH_FIELDS: readonly TideNumberFieldMeta[] = [
    { key: 'waveCount', label: '波数', hint: '本场共几波；与下方 waves[] 条数不一致会 warn', min: 1, max: 30, integer: true },
    { key: 'durabilityPerWave', label: '每波耐久', hint: '单波基础耐久；逐波还能再覆写', min: 1, max: 999, integer: true },
    { key: 'attackScale', label: '攻击系数', hint: '本场虫潮侵蚀增幅总倍率，如 1 / 1.2', min: 0.1, max: 5, integer: false, step: 0.05 },
];

/** 表5b：每场上场条件 */
export const TIDE_ELIGIBILITY_FIELDS: readonly TideNumberFieldMeta[] = [
    { key: 'minCraving', label: '好感下限', hint: '好感低于此值 → 不可上场（CRAVING_TOO_LOW）', min: 0, max: 100, integer: true },
    { key: 'maxPollution', label: '侵蚀上限', hint: '侵蚀高于此值 → 不可上场（POLLUTION_TOO_HIGH）', min: 0, max: 100, integer: true },
    { key: 'maxParanoia', label: '固执上限', hint: '固执高于此值 → 不可上场（PARANOIA_TOO_HIGH）', min: 0, max: 100, integer: true },
];

export const TIDE_COMMANDS: readonly TideCommand[] = ['STRIKE', 'GUARD', 'SOOTHE', 'RETREAT'];
export const TIDE_PATTERNS: readonly AttackPattern[] = ['BITE', 'MIST', 'SHRIEK'];
export const TIDE_POSITIONS: readonly TidePosition[] = ['FRONT', 'MID', 'REAR'];
export const TIDE_DEFY_KINDS: readonly TideDefyKind[] = ['WASTE', 'SELF_POLLUTION', 'FRIENDLY_FIRE'];
export const TIDE_REWARD_BLOCKS = ['onWin', 'onLoseSanity', 'onLoseLine', 'onLoseTimeout', 'onRetreat'] as const;
export type TideRewardBlockKey = typeof TIDE_REWARD_BLOCKS[number];

/** 结算变化可选数值（按角色）——故意没有 pollution */
export const TIDE_CHAR_STAT_OPTIONS = [
    { value: 'craving', label: '好感' },
    { value: 'paranoia', label: '固执' },
    { value: 'brutality', label: '戾气' },
] as const;
/** 结算变化可选数值（玩家）——故意没有 pollution */
export const TIDE_PLAYER_STAT_OPTIONS = [
    { value: 'sanity', label: '理智' },
    { value: 'empathy', label: '疏导力' },
    { value: 'shielding', label: '屏障' },
    { value: 'merit', label: '名望' },
    { value: 'stamina', label: '体力' },
] as const;
/** 教程数值覆盖（不写 pollution：失能用独立的 pollutionOverride） */
export const TIDE_TUTORIAL_STAT_OPTIONS = TIDE_CHAR_STAT_OPTIONS;

// ---------------------------------------------------------------
// 内部小工具
// ---------------------------------------------------------------

const isObj = (v: unknown): boolean => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 空串 / 非数字 → null（调用方原样返回，不把输入框的半成品写进数据） */
const readNum = (raw: string, meta?: TideNumberFieldMeta): number | null => {
    const text = (raw ?? '').trim();
    if (text === '') return null;
    const n = Number(text);
    if (!Number.isFinite(n)) return null;
    const v = meta?.integer === false ? Math.round(n * 100) / 100 : Math.round(n);
    return meta ? Math.min(meta.max, Math.max(meta.min, v)) : v;
};

const patchTideAt = (data: TideData, tideId: string, fn: (t: TideEncounter) => TideEncounter): TideData => ({
    ...data,
    tides: (data.tides ?? []).map(t => (t.id === tideId ? fn(t) : t)),
});

const patchRecord = <T,>(
    map: Record<string, T> | undefined, key: string, fn: (old: T | undefined) => T | undefined,
): Record<string, T> => {
    const out: Record<string, T> = { ...(isObj(map) ? map : {}) } as Record<string, T>;
    const next = fn(out[key]);
    if (next === undefined) delete out[key];
    else out[key] = next;
    return out;
};

const defaultMeta = (): TideSentinelMeta => ({ position: 'MID', tags: [], availableAtStart: true });

const defaultTutorialSetup = (data: TideData): TideTutorialSetup => {
    const roster = Object.entries(data.sentinelMeta ?? {})
        .filter(([, m]) => m?.availableAtStart !== false)
        .slice(0, Math.max(1, Math.round(data.globals?.teamSize ?? 3)))
        .map(([id]) => id);
    return { forcedRoster: roster, guaranteedWin: true, teachingTiers: 3 };
};

const emptyRewardBlock = (): TideRewardBlock => ({
    perSentinelChanges: {}, playerChanges: [], lineDelta: 0,
    setFlags: {}, nextEventId: null, timeCost: 0,
});

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** 覆盖项清干净：所有字段都没了就删掉整行（不留空壳） */
const pruneTutorialOverride = (ov: TideTutorialOverride | undefined): TideTutorialOverride | undefined => {
    if (!isObj(ov)) return undefined;
    const out: TideTutorialOverride = { ...(ov as TideTutorialOverride) };
    if (out.statOverrides && Object.keys(out.statOverrides).length === 0) delete out.statOverrides;
    return Object.keys(out).length === 0 ? undefined : out;
};

// ---------------------------------------------------------------
// startTideId 的编辑器写入点（与 setActionStartCombatId 同款口径）
// ---------------------------------------------------------------

/** 绑定 / 解绑地点行动上的虫潮。留空 = 普通行动：必须删键，不能写成空串 */
export const setActionStartTideId = (loc: GameLocation, actionId: string, tideId: string): GameLocation => {
    const raw = (tideId ?? '').trim();
    return {
        ...loc,
        actions: (loc.actions ?? []).map(a => {
            if (a.id !== actionId) return a;
            const out: Record<string, unknown> = { ...a };
            if (raw === '') delete out.startTideId;
            else out.startTideId = raw;
            return out as unknown as GameLocation['actions'][number];
        }),
    };
};

// ---------------------------------------------------------------
// 表1 / 表4：全局参数与增强公式开关
// ---------------------------------------------------------------

/** 改一个全局数字系数（raw 为空/非数字 → 原样返回） */
export const patchTideGlobal = (data: TideData, key: keyof TideGlobalConfig, raw: string): TideData => {
    const meta = TIDE_GLOBAL_FIELDS.find(f => f.key === key);
    const v = readNum(raw, meta);
    if (v === null) return data;
    return { ...data, globals: { ...(data.globals ?? {}), [key]: v } as TideGlobalConfig };
};

/** 增强公式开关（默认关；打开了 W1/W2 才有意义） */
export const setTideGlobalFlag = (data: TideData, key: 'masteryOn', value: boolean): TideData => ({
    ...data,
    globals: { ...(data.globals ?? {}), [key]: value } as TideGlobalConfig,
});

// ---------------------------------------------------------------
// 表2：羁绊分档（绝无 obeyBonus）
// ---------------------------------------------------------------

export const patchBondTier = (data: TideData, index: number, p: Partial<TideBondTier>): TideData => ({
    ...data,
    bondTiers: (data.bondTiers ?? []).map((t, i) => (i === index ? { ...t, ...p } : t)),
});

export const addBondTier = (data: TideData): TideData => {
    const last = (data.bondTiers ?? [])[data.bondTiers.length - 1];
    const fresh: TideBondTier = {
        minCraving: Math.min(100, Math.round((last?.minCraving ?? 0) + 10)),
        label: '新分档',
        strengthScale: last?.strengthScale ?? 1,
    };
    return { ...data, bondTiers: [...(data.bondTiers ?? []), fresh] };
};

export const removeBondTier = (data: TideData, index: number): TideData => ({
    ...data,
    bondTiers: (data.bondTiers ?? []).filter((_, i) => i !== index),
});

// ---------------------------------------------------------------
// 表3：抗命行为（指令 × 三档 → 行为 / 变化 / 日志）
// ---------------------------------------------------------------

export const patchDefy = (data: TideData, key: string, p: Partial<TideDefy>): TideData => ({
    ...data,
    defyBehaviors: patchRecord(data.defyBehaviors, key, old => ({ ...(old ?? { kind: 'WASTE', changes: [], log: '' }), ...p })),
});

export const patchDefyChange = (
    data: TideData, key: string, index: number, p: Partial<StatChange>,
): TideData => ({
    ...data,
    defyBehaviors: patchRecord(data.defyBehaviors, key, old => {
        const changes = [...((old?.changes ?? []) as StatChange[])];
        if (!changes[index]) return old;
        changes[index] = { ...changes[index], ...p };
        return { ...(old as TideDefy), changes };
    }),
});

export const addDefyChange = (data: TideData, key: string): TideData => ({
    ...data,
    defyBehaviors: patchRecord(data.defyBehaviors, key, old => ({
        ...(old ?? { kind: 'WASTE' as TideDefyKind, log: '' }),
        changes: [...(old?.changes ?? []), { target: 'PLAYER', stat: 'sanity', value: -1 } as StatChange],
    })),
});

export const removeDefyChange = (data: TideData, key: string, index: number): TideData => ({
    ...data,
    defyBehaviors: patchRecord(data.defyBehaviors, key, old => ({
        ...(old as TideDefy),
        changes: (old?.changes ?? []).filter((_, i) => i !== index),
    })),
});

// ---------------------------------------------------------------
// 表13 / 表14：全局默认 + 逐场覆写
// ---------------------------------------------------------------

export const patchSootheRule = (
    data: TideData, key: keyof TideSootheRules, raw: string,
): TideData => {
    const base = TIDE_SOOTHE_FIELDS.find(f => f.key === key);
    // 窗口回合故意不夹到 3：填 4 必须真的落盘 4，让 UI 当场亮红、validateTides 报错拦保存。
    // 静默夹成 3 就是「用户以为改了、其实没改」的假开关。
    const meta = key === 'sootheWindowRounds' && base ? { ...base, max: 99 } : base;
    const v = readNum(raw, meta);
    if (v === null) return data;
    return { ...data, sootheRules: { ...(data.sootheRules ?? {}), [key]: v } as TideSootheRules };
};

export const patchPollutionRule = (
    data: TideData, key: keyof TidePollutionRising, raw: string,
): TideData => {
    const meta = TIDE_POLLUTION_FIELDS.find(f => f.key === key);
    const v = readNum(raw, meta);
    if (v === null) return data;
    return { ...data, pollutionRising: { ...(data.pollutionRising ?? {}), [key]: v } as TidePollutionRising };
};

/** 逐场覆写表13；raw 为空 → 删掉这个覆写键，回到全局默认（不留假开关） */
export const setSootheOverride = (
    data: TideData, tideId: string, key: keyof TideSootheRules, raw: string,
): TideData => {
    const base = TIDE_SOOTHE_FIELDS.find(f => f.key === key);
    const meta = key === 'sootheWindowRounds' && base ? { ...base, max: 99 } : base;
    const v = readNum(raw, meta);
    return patchTideAt(data, tideId, t => {
        const next = patchRecord<number>(t.sootheRulesOverride, key, () => (v === null ? undefined : v));
        return { ...t, sootheRulesOverride: Object.keys(next).length ? next : undefined };
    });
};

/** 逐场覆写表14；raw 为空 → 删掉覆写键 */
export const setPollutionOverride = (
    data: TideData, tideId: string, key: keyof TidePollutionRising, raw: string,
): TideData => {
    const meta = TIDE_POLLUTION_FIELDS.find(f => f.key === key);
    const v = readNum(raw, meta);
    return patchTideAt(data, tideId, t => {
        const next = patchRecord<number>(t.pollutionRisingOverride, key, () => (v === null ? undefined : v));
        return { ...t, pollutionRisingOverride: Object.keys(next).length ? next : undefined };
    });
};

/** 表13/14 的一场实际生效阈值（教程覆盖值联动校验要用） */
const effectiveDisableThreshold = (data: TideData, tide: TideEncounter): number => {
    const ov = tide.pollutionRisingOverride?.disableThreshold;
    return typeof ov === 'number' ? ov : (data.pollutionRising?.disableThreshold ?? 0);
};

/**
 * 教程侵蚀覆盖值 vs 失能阈值的联动错误（当场亮红，不等保存）。
 * 标了 sootheTeachingTarget 却压不到阈值 → 回合1演不出失能，疏导教学无从发生。
 */
export const tutorialThresholdProblemsOf = (data: TideData): string[] => {
    const out: string[] = [];
    for (const t of data.tides ?? []) {
        const threshold = effectiveDisableThreshold(data, t);
        for (const [cid, ov] of Object.entries(t.tutorialOverrides ?? {})) {
            if (ov?.sootheTeachingTarget !== true) continue;
            const p = ov.pollutionOverride;
            if (typeof p !== 'number' || p < threshold) {
                out.push(`【${t.title || t.id}】角色 ${cid} 标了疏导教学目标，但教程侵蚀覆盖值 ${String(p)} < 失能阈值 ${threshold}——开局不会失能，教程演不出疏导`);
            }
        }
    }
    return out;
};

// ---------------------------------------------------------------
// 表15 / 15b / 16 / 17 / 18：两层指令与呈现配置（v2.1）
// ---------------------------------------------------------------

/** 表15：战术阵系数（一行一阵） */
export const TIDE_FORM_FIELDS: readonly TideNumberFieldMeta[] = [
    { key: 'outputScale', label: '输出系数', hint: '全队伤害倍率，如强攻 1.2 / 守护 0.6', min: 0.1, max: 3, integer: false, step: 0.05 },
    { key: 'outputRoleBonus', label: '输出位加成', hint: '输出位在本阵的额外倍率，如强攻 1.2、其余 1.0', min: 0.5, max: 2, integer: false, step: 0.05 },
    { key: 'lineDamageScale', label: '承伤系数', hint: '防线被虫潮啃咬的倍率，守护 0.6 / 强攻 1.1', min: 0.1, max: 2, integer: false, step: 0.05 },
    { key: 'sanityScale', label: '理智冲击系数', hint: '尖啸(SHRIEK)对全队理智的倍率，守护 0.7', min: 0.1, max: 2, integer: false, step: 0.05 },
    { key: 'pollutionScale', label: '侵蚀增幅系数', hint: '撕咬/侵蚀雾的倍率，游猎 0.6', min: 0.1, max: 2, integer: false, step: 0.05 },
    { key: 'defyDrag', label: '抗命拖累', hint: '本阵有人抗命时全阵伤害 ×此值（强攻 0.8 / 游猎 1.0=不拖累）', min: 0.5, max: 1, integer: false, step: 0.05 },
    { key: 'defySanityScale', label: '抗命理智系数', hint: '有人抗命时理智冲击 ×此值（守护 0.8，减伤失效半程）', min: 0.5, max: 1, integer: false, step: 0.05 },
    { key: 'holdPollutionScale', label: '专守侵蚀系数', hint: '下专守(HOLD)者本回合侵蚀增幅 ×0.5', min: 0.1, max: 1, integer: false, step: 0.05 },
];

/** 表15b：定位阈值（数值→定位映射的唯一口径） */
export const TIDE_ROLE_FIELDS: readonly TideNumberFieldMeta[] = [
    { key: 'outputRoleMinBrutality', label: '输出位·戾气下限', hint: '戾气 ≥ 此值 → 输出位（建议 60）', min: 0, max: 100, integer: true },
    { key: 'guardRoleMaxPollution', label: '护塔位·侵蚀上限', hint: '侵蚀 ≤ 此值 → 护塔位候选（建议 40）', min: 0, max: 100, integer: true },
    { key: 'guardRoleMaxParanoia', label: '护塔位·固执上限', hint: '且固执 ≤ 此值（建议 70）', min: 0, max: 100, integer: true },
    { key: 'synergyMinCraving', label: '协同位·好感下限', hint: '全队最高好感且 ≥ 此值 → 协同位（建议 50）', min: 0, max: 100, integer: true },
];

/** 表16：协同战术 + 单哨兵脆弱性 */
export const TIDE_SYNERGY_FIELDS: readonly TideNumberFieldMeta[] = [
    { key: 'pincerScale', label: '夹击倍率', hint: '两名输出位伤害合计 ×此值（建议 1.3）', min: 1, max: 2, integer: false, step: 0.05 },
    { key: 'pincerSynergyBonus', label: '夹击·协同位加成', hint: '协同位在场发动夹击，全队输出再 +N（建议 0.05）', min: 0, max: 0.5, integer: false, step: 0.01 },
    { key: 'doubleSootheMaxTargets', label: '双导目标数', hint: '双导可同时疏导的目标数（2），体力成本自然 ×2', min: 1, max: 4, integer: true },
    { key: 'rotatePollutionScale', label: '交替掩护系数', hint: '行动者本回合侵蚀增幅 ×0.7', min: 0.3, max: 1, integer: false, step: 0.05 },
    { key: 'steadyReduce', label: '全阵稳压减伤', hint: '守护阵专属：理智减免再 +N（建议 0.10）', min: 0, max: 0.5, integer: false, step: 0.01 },
    { key: 'steadyGuardBonus', label: '稳压·护塔位加成', hint: '协同位在守护阵发动稳压：护塔位减伤再 +N（建议 0.03）', min: 0, max: 0.2, integer: false, step: 0.01 },
    { key: 'soloLineHit', label: '单哨兵失能冲击', hint: 'roster 只剩 1 人且失能 → 防线直接 −N（建议 10）', min: 0, max: 50, integer: true },
];

/** 表17：总血条呈现（perUnit 用数字，口径/模板单独函数） */
export const TIDE_HP_FIELDS: readonly TideNumberFieldMeta[] = [
    { key: 'perUnit', label: '单虫耐久折算', hint: '剩余虫量 = ceil(总剩余耐久 ÷ 此值)', min: 1, max: 50, integer: true },
];

export const TIDE_HP_MODES: readonly TideHpConfig['presentationMode'][] = ['AGGREGATE', 'WAVE_LOCAL'];

/** 表18：日志层级（两清单逗号分隔编辑，互斥由校验兜底） */
export const patchLogConfig = (data: TideData, p: Partial<TideLogConfig>): TideData => ({
    ...data,
    logConfig: { ...(data.logConfig ?? { logEvents: [], floatEvents: [], logLineMaxLength: 60 }), ...p },
});

export const patchHpMode = (
    data: TideData, mode: TideHpConfig['presentationMode'],
): TideData => ({ ...data, hpConfig: { ...(data.hpConfig ?? { presentationMode: 'AGGREGATE', perUnit: 5, waveBannerTemplate: '' }), presentationMode: mode } });

export const patchHpTemplate = (data: TideData, template: string): TideData => ({
    ...data,
    hpConfig: { ...(data.hpConfig ?? { presentationMode: 'AGGREGATE', perUnit: 5, waveBannerTemplate: '' }), waveBannerTemplate: template },
});

/** 表15：改一阵的系数；不认识的字段直接原样返回（不给假开关） */
export const patchForm = (
    data: TideData, formId: string, p: Partial<TideFormConfig>,
): TideData => ({
    ...data,
    forms: (data.forms ?? []).map(f => (f.formId === formId ? { ...f, ...p } : f)),
});

export const setFormUnlocked = (data: TideData, formId: string, value: boolean): TideData =>
    patchForm(data, formId, { tutorialUnlocked: value });

/** 表15b：改一条定位阈值 */
export const patchRoleThreshold = (
    data: TideData, key: keyof TideRoleThresholds, raw: string,
): TideData => {
    const meta = TIDE_ROLE_FIELDS.find(f => f.key === key);
    const v = readNum(raw, meta);
    if (v === null) return data;
    return { ...data, roleThresholds: { ...(data.roleThresholds ?? {}), [key]: v } as TideRoleThresholds };
};

/** 表16：改一条协同参数 */
export const patchSynergy = (
    data: TideData, key: keyof TideSynergyConfig, raw: string,
): TideData => {
    const meta = TIDE_SYNERGY_FIELDS.find(f => f.key === key);
    const v = readNum(raw, meta);
    if (v === null) return data;
    return { ...data, synergy: { ...(data.synergy ?? {}), [key]: v } as TideSynergyConfig };
};

/** 表17：改 perUnit */
export const patchHpPerUnit = (data: TideData, raw: string): TideData => {
    const v = readNum(raw, TIDE_HP_FIELDS[0]);
    if (v === null) return data;
    return { ...data, hpConfig: { ...(data.hpConfig ?? { presentationMode: 'AGGREGATE' as const, perUnit: 5, waveBannerTemplate: '' }), perUnit: v } };
};

// ---------------------------------------------------------------
// 表10：虫潮 UI 文案（放 tides.json，不塞 labels.json）
// ---------------------------------------------------------------

export const setTideLabel = (data: TideData, key: string, value: string): TideData => {
    const k = (key ?? '').trim();
    if (!k || !value.trim()) return data;
    return { ...data, labels: { ...(data.labels ?? {}), [k]: value } };
};

// ---------------------------------------------------------------
// 表5：虫潮场次增删改
// ---------------------------------------------------------------

export const addTide = (data: TideData): TideData => {
    const used = new Set((data.tides ?? []).map(t => t.id));
    let id = 'tide_new';
    let n = 2;
    while (used.has(id)) id = `tide_new_${n++}`;
    const src = (data.tides ?? [])[0];
    const fresh: TideEncounter = src ? {
        ...clone(src),
        id,
        title: '新虫潮',
        tutorial: false,
        isMain: false,
        minDay: 30,
        eligibilityOverrides: {},
        tutorialOverrides: {},
        sootheRulesOverride: undefined,
        pollutionRisingOverride: undefined,
        tutorialSetup: undefined,
        waves: [],
        tutorialSteps: [],
    } : {
        id, title: '新虫潮', tutorial: false, isMain: false, minDay: 30, startNarrative: '',
        strength: { waveCount: 1, durabilityPerWave: 40, attackScale: 1 },
        eligibility: { minCraving: 0, maxPollution: 100, maxParanoia: 100 },
        eligibilityOverrides: {}, tutorialOverrides: {}, waves: [],
        rewards: {
            onWin: emptyRewardBlock(), onLoseSanity: emptyRewardBlock(), onLoseLine: emptyRewardBlock(),
            onLoseTimeout: emptyRewardBlock(), onRetreat: emptyRewardBlock(),
        },
        tutorialSteps: [],
    };
    return { ...data, tides: [...(data.tides ?? []), fresh] };
};

export const duplicateTide = (data: TideData, tideId: string): TideData => {
    const list = data.tides ?? [];
    const src = list.find(t => t.id === tideId);
    if (!src) return data;
    let id = `${src.id}_copy`;
    let n = 2;
    const used = new Set(list.map(t => t.id));
    while (used.has(id)) id = `${src.id}_copy${n++}`;
    const copy = { ...clone(src), id, title: `${src.title}（副本）`, tutorial: false, tutorialSetup: undefined };
    const at = list.findIndex(t => t.id === tideId);
    return { ...data, tides: [...list.slice(0, at + 1), copy, ...list.slice(at + 1)] };
};

export const removeTide = (data: TideData, tideId: string): TideData => ({
    ...data,
    tides: (data.tides ?? []).filter(t => t.id !== tideId),
});

/** 表5 的场次元数据；tutorial 由 false 翻 true 时补默认教程参数块 */
export const patchTideMeta = (
    data: TideData, tideId: string, p: Partial<Pick<TideEncounter,
        'title' | 'minDay' | 'tutorial' | 'isMain' | 'startNarrative'>>,
): TideData => patchTideAt(data, tideId, t => {
    const next = { ...t, ...p };
    if (p.tutorial === true && !next.tutorialSetup) next.tutorialSetup = defaultTutorialSetup(data);
    return next;
});

// ---------------------------------------------------------------
// 表5b / 表5c：逐场强度与上场门槛（用户本轮最看重的两组六格）
// ---------------------------------------------------------------

export const patchStrengthField = (
    data: TideData, tideId: string, key: keyof TideStrength, raw: string,
): TideData => {
    const meta = TIDE_STRENGTH_FIELDS.find(f => f.key === key);
    const v = readNum(raw, meta);
    if (v === null) return data;
    return patchTideAt(data, tideId, t => ({
        ...t, strength: { ...(t.strength ?? {}), [key]: v } as TideStrength,
    }));
};

export const patchEligibilityField = (
    data: TideData, tideId: string, key: keyof TideEligibility, raw: string,
): TideData => {
    const meta = TIDE_ELIGIBILITY_FIELDS.find(f => f.key === key);
    const v = readNum(raw, meta);
    if (v === null) return data;
    return patchTideAt(data, tideId, t => ({
        ...t, eligibility: { ...(t.eligibility ?? {}), [key]: v } as TideEligibility,
    }));
};

/** 按角色覆写本场门槛；raw 为空 → 删该字段，整行空了就删整行 */
export const setEligibilityOverride = (
    data: TideData, tideId: string, charId: string, key: keyof TideEligibility, raw: string,
): TideData => {
    const meta = TIDE_ELIGIBILITY_FIELDS.find(f => f.key === key);
    const v = readNum(raw, meta);
    const cid = (charId ?? '').trim();
    if (!cid) return data;
    return patchTideAt(data, tideId, t => ({
        ...t,
        eligibilityOverrides: patchRecord(t.eligibilityOverrides, cid, old => {
            const next: Partial<TideEligibility> = { ...(old ?? {}) };
            if (v === null) delete next[key];
            else next[key] = v;
            return Object.keys(next).length ? next : undefined;
        }),
    }));
};

export const removeEligibilityOverride = (data: TideData, tideId: string, charId: string): TideData =>
    patchTideAt(data, tideId, t => ({
        ...t,
        eligibilityOverrides: patchRecord(t.eligibilityOverrides, charId, () => undefined),
    }));

// ---------------------------------------------------------------
// 表6：波次脚本
// ---------------------------------------------------------------

export const addWave = (data: TideData, tideId: string): TideData =>
    patchTideAt(data, tideId, t => {
        const maxIndex = (t.waves ?? []).reduce((m, w) => Math.max(m, Number(w.index) || 0), 0);
        return {
            ...t,
            waves: [...(t.waves ?? []), {
                index: maxIndex + 1,
                durability: t.strength?.durabilityPerWave ?? 40,
                pattern: 'BITE',
                scale: t.strength?.attackScale ?? 1,
                announce: '',
            }],
        };
    });

export const patchWave = (data: TideData, tideId: string, index: number, p: Partial<TideWave>): TideData =>
    patchTideAt(data, tideId, t => ({
        ...t,
        waves: (t.waves ?? []).map((w, i) => (i === index ? { ...w, ...p } : w)),
    }));

export const removeWave = (data: TideData, tideId: string, index: number): TideData =>
    patchTideAt(data, tideId, t => ({ ...t, waves: (t.waves ?? []).filter((_, i) => i !== index) }));

// ---------------------------------------------------------------
// 表9 / 表9b：教程脚本 + 按角色 id 的独立教程参数块
// ---------------------------------------------------------------

/** 写一行教程覆盖；字段传 undefined = 删掉该字段，整行空了删整行 */
export const setTutorialOverride = (
    data: TideData, tideId: string, charId: string, p: Partial<TideTutorialOverride>,
): TideData => {
    const cid = (charId ?? '').trim();
    if (!cid) return data;
    return patchTideAt(data, tideId, t => ({
        ...t,
        tutorialOverrides: patchRecord<TideTutorialOverride>(t.tutorialOverrides, cid, old => {
            const next: TideTutorialOverride = { ...(old ?? {}) };
            for (const [k, v] of Object.entries(p)) {
                const val: unknown = v;
                if (val === undefined || val === '') delete (next as Record<string, unknown>)[k];
                else (next as Record<string, unknown>)[k] = val;
            }
            return pruneTutorialOverride(next);
        }),
    }));
};

/** 教程数值覆盖（craving/paranoia/brutality；pollution 走 pollutionOverride） */
export const setTutorialStatOverride = (
    data: TideData, tideId: string, charId: string, stat: string, raw: string,
): TideData => {
    if (!TIDE_TUTORIAL_STAT_OPTIONS.some(o => o.value === stat)) return data;
    const v = readNum(raw);
    return patchTideAt(data, tideId, t => ({
        ...t,
        tutorialOverrides: patchRecord<TideTutorialOverride>(t.tutorialOverrides, charId, old => {
            const next: TideTutorialOverride = { ...(old ?? {}), statOverrides: { ...(old?.statOverrides ?? {}) } };
            if (v === null) delete (next.statOverrides as Record<string, number>)[stat];
            else (next.statOverrides as Record<string, number>)[stat] = v;
            return pruneTutorialOverride(next);
        }),
    }));
};

export const setForcedRoster = (data: TideData, tideId: string, ids: string[]): TideData =>
    patchTideAt(data, tideId, t => ({
        ...t,
        tutorialSetup: { ...(t.tutorialSetup ?? defaultTutorialSetup(data)), forcedRoster: [...ids] },
    }));

export const setTutorialSetup = (
    data: TideData, tideId: string, key: 'guaranteedWin' | 'teachingTiers', raw: string | boolean,
): TideData => patchTideAt(data, tideId, t => {
    const setup: TideTutorialSetup = { ...(t.tutorialSetup ?? defaultTutorialSetup(data)) };
    if (key === 'guaranteedWin') setup.guaranteedWin = raw === true || raw === 'true';
    else {
        const v = readNum(String(raw), { key, label: '', hint: '', min: 1, max: 10, integer: true });
        if (v === null) return t;
        setup.teachingTiers = v;
    }
    return { ...t, tutorialSetup: setup };
});

export const addTutorialStep = (data: TideData, tideId: string): TideData =>
    patchTideAt(data, tideId, t => {
        const maxRound = (t.tutorialSteps ?? []).reduce((m, s) => Math.max(m, Number(s.round) || 0), 0);
        return { ...t, tutorialSteps: [...(t.tutorialSteps ?? []), { round: maxRound + 1, hint: '' }] };
    });

export const patchTutorialStep = (
    data: TideData, tideId: string, index: number, p: Partial<TideTutorialStep>,
): TideData => patchTideAt(data, tideId, t => ({
    ...t,
    tutorialSteps: (t.tutorialSteps ?? []).map((s, i) => (i === index ? { ...s, ...p } : s)),
}));

export const removeTutorialStep = (data: TideData, tideId: string, index: number): TideData =>
    patchTideAt(data, tideId, t => ({ ...t, tutorialSteps: (t.tutorialSteps ?? []).filter((_, i) => i !== index) }));

// ---------------------------------------------------------------
// 表7：五收益块（无 pollution 输入，侵蚀走结束值写回）
// ---------------------------------------------------------------

const patchRewardAt = (
    data: TideData, tideId: string, block: TideRewardBlockKey,
    fn: (b: TideRewardBlock) => TideRewardBlock,
): TideData => patchTideAt(data, tideId, t => ({
    ...t,
    rewards: ({
        ...(t.rewards ?? {}),
        [block]: fn((t.rewards?.[block] ?? emptyRewardBlock()) as TideRewardBlock),
    } as unknown as TideEncounter['rewards']),
}));

export const patchRewardNumber = (
    data: TideData, tideId: string, block: TideRewardBlockKey, key: 'lineDelta' | 'timeCost', raw: string,
): TideData => {
    const meta: TideNumberFieldMeta = key === 'lineDelta'
        ? { key, label: '', hint: '', min: -100, max: 100, integer: true }
        : { key, label: '', hint: '', min: 0, max: 24, integer: true };
    const v = readNum(raw, meta);
    if (v === null) return data;
    return patchRewardAt(data, tideId, block, b => ({ ...b, [key]: v }));
};

/** 空串 = null（不是空串：空串会被运行时当成「有个 id 为空的剧情」） */
export const setRewardNextEvent = (
    data: TideData, tideId: string, block: TideRewardBlockKey, raw: string,
): TideData => patchRewardAt(data, tideId, block, b => ({ ...b, nextEventId: raw.trim() || null }));

export const setRewardFlag = (
    data: TideData, tideId: string, block: TideRewardBlockKey, key: string, value: boolean,
): TideData => {
    const k = (key ?? '').trim();
    if (!k) return data;
    return patchRewardAt(data, tideId, block, b => ({ ...b, setFlags: { ...(b.setFlags ?? {}), [k]: value } }));
};

/**
 * 按角色的结算变化。stat 不在白名单（尤其 pollution）直接原样返回 ——
 * 函数层就不给假开关留门，UI 下拉里也没有这一项。
 */
export const setPerSentinelChange = (
    data: TideData, tideId: string, block: TideRewardBlockKey,
    charId: string, stat: string, raw: string,
): TideData => {
    if (!TIDE_CHAR_STAT_OPTIONS.some(o => o.value === stat)) return data;
    const cid = (charId ?? '').trim();
    if (!cid) return data;
    const v = readNum(raw);
    return patchRewardAt(data, tideId, block, b => {
        const list = [...((b.perSentinelChanges?.[cid] ?? []) as StatChange[])];
        const at = list.findIndex(c => c.stat === stat);
        if (v === null) {
            if (at >= 0) list.splice(at, 1);
        } else {
            const next = { target: cid, stat, value: v } as unknown as StatChange;
            if (at >= 0) list[at] = next;
            else list.push(next);
        }
        return { ...b, perSentinelChanges: { ...(b.perSentinelChanges ?? {}), [cid]: list } };
    });
};

/** 玩家结算变化；pollution 同样被白名单拒绝 */
export const setPlayerChange = (
    data: TideData, tideId: string, block: TideRewardBlockKey, stat: string, raw: string,
): TideData => {
    if (!TIDE_PLAYER_STAT_OPTIONS.some(o => o.value === stat)) return data;
    const v = readNum(raw);
    return patchRewardAt(data, tideId, block, b => {
        const list = [...(b.playerChanges ?? [])];
        const at = list.findIndex(c => c.stat === stat);
        if (v === null) {
            if (at >= 0) list.splice(at, 1);
        } else {
            const next = { target: 'PLAYER', stat, value: v } as unknown as StatChange;
            if (at >= 0) list[at] = next;
            else list.push(next);
        }
        return { ...b, playerChanges: list };
    });
};

/**
 * 换一条已有收益项的数值类型（下拉改名）。同样走白名单：
 * pollution 不在任何选项里，函数也只接受白名单 stat。
 */
export const renameRewardStat = (
    data: TideData, tideId: string, block: TideRewardBlockKey,
    scope: 'perSentinel' | 'player', charId: string, index: number, stat: string,
): TideData => {
    const allowed = scope === 'perSentinel' ? TIDE_CHAR_STAT_OPTIONS : TIDE_PLAYER_STAT_OPTIONS;
    if (!allowed.some(o => o.value === stat)) return data;
    return patchRewardAt(data, tideId, block, b => {
        if (scope === 'perSentinel') {
            const list = [...((b.perSentinelChanges?.[charId] ?? []) as StatChange[])];
            if (!list[index]) return b;
            list[index] = { ...list[index], stat: stat as StatChange['stat'] };
            return { ...b, perSentinelChanges: { ...(b.perSentinelChanges ?? {}), [charId]: list } };
        }
        const list = [...(b.playerChanges ?? [])];
        if (!list[index]) return b;
        list[index] = { ...list[index], stat: stat as StatChange['stat'] };
        return { ...b, playerChanges: list };
    });
};

// ---------------------------------------------------------------
// 表8：哨兵编队元数据 + 角色增删/改名联动
// ---------------------------------------------------------------

export const setSentinelMeta = (
    data: TideData, charId: string, p: Partial<TideSentinelMeta>,
): TideData => ({
    ...data,
    sentinelMeta: patchRecord(data.sentinelMeta, charId, old => ({ ...(old ?? defaultMeta()), ...p })),
});

export const addSentinelMeta = (data: TideData, charId: string): TideData => {
    const cid = (charId ?? '').trim();
    if (!cid || data.sentinelMeta?.[cid]) return data;
    return { ...data, sentinelMeta: { ...(data.sentinelMeta ?? {}), [cid]: defaultMeta() } };
};

/**
 * 「为该角色创建虫潮配置」：补 sentinelMeta，并把每场非教程虫潮的
 * eligibilityOverrides[角色id] 初始化为本场全局门槛（用户随后逐项改）。
 * 不配的新角色也合法：引擎按全局门槛判定，不会崩。
 */
export const ensureCharacterConfig = (data: TideData, charId: string): TideData => {
    const cid = (charId ?? '').trim();
    if (!cid) return data;
    const withMeta = addSentinelMeta(data, cid);
    return {
        ...withMeta,
        tides: (withMeta.tides ?? []).map(t => (t.tutorial || t.eligibilityOverrides?.[cid]
            ? t
            : {
                ...t,
                eligibilityOverrides: {
                    ...(t.eligibilityOverrides ?? {}),
                    [cid]: { ...(t.eligibility ?? { minCraving: 0, maxPollution: 100, maxParanoia: 100 }) },
                },
            })),
    };
};

/** 改角色 id：四张按角色索引的表 + forcedRoster 同步迁键（旧键归零） */
export const renameCharacterKey = (data: TideData, from: string, to: string): TideData => {
    const a = (from ?? '').trim();
    const b = (to ?? '').trim();
    if (!a || !b || a === b) return data;

    const move = <T,>(map: Record<string, T> | undefined): Record<string, T> => {
        const out: Record<string, T> = { ...(isObj(map) ? map : {}) } as Record<string, T>;
        if (!Object.prototype.hasOwnProperty.call(out, a)) return out;
        if (!Object.prototype.hasOwnProperty.call(out, b)) out[b] = out[a];
        delete out[a];
        return out;
    };

    return {
        ...data,
        sentinelMeta: move(data.sentinelMeta),
        tides: (data.tides ?? []).map(t => ({
            ...t,
            eligibilityOverrides: move(t.eligibilityOverrides),
            tutorialOverrides: move(t.tutorialOverrides),
            tutorialSetup: t.tutorialSetup
                ? { ...t.tutorialSetup, forcedRoster: (t.tutorialSetup.forcedRoster ?? []).map(id => (id === a ? b : id)) }
                : t.tutorialSetup,
            rewards: (Object.keys(t.rewards ?? {}) as TideRewardBlockKey[]).reduce((acc, block) => {
                const rb = t.rewards[block];
                acc[block] = { ...rb, perSentinelChanges: move(rb?.perSentinelChanges) };
                return acc;
            }, {} as unknown as TideRewardsMap),
        })),
    };
};
type TideRewardsMap = TideEncounter['rewards'];

/** 删角色：所有按角色索引的键级联清除，forcedRoster 里的字符串也一并去掉 */
export const cascadeRemoveCharacter = (data: TideData, charId: string): TideData => {
    const cid = (charId ?? '').trim();
    if (!cid) return data;
    const del = <T,>(map: Record<string, T> | undefined): Record<string, T> => {
        const out: Record<string, T> = { ...(isObj(map) ? map : {}) } as Record<string, T>;
        delete out[cid];
        return out;
    };
    const sentinelMeta = del(data.sentinelMeta);
    return {
        ...data,
        sentinelMeta,
        tides: (data.tides ?? []).map(t => ({
            ...t,
            eligibilityOverrides: del(t.eligibilityOverrides),
            tutorialOverrides: del(t.tutorialOverrides),
            tutorialSetup: t.tutorialSetup
                ? { ...t.tutorialSetup, forcedRoster: (t.tutorialSetup.forcedRoster ?? []).filter(id => id !== cid) }
                : t.tutorialSetup,
            rewards: (Object.keys(t.rewards ?? {}) as TideRewardBlockKey[]).reduce((acc, block) => {
                const rb = t.rewards[block];
                acc[block] = { ...rb, perSentinelChanges: del(rb?.perSentinelChanges) };
                return acc;
            }, {} as unknown as TideRewardsMap),
        })),
    };
};

/**
 * 残留的孤儿角色 id（不为 error、只提示清理）。
 * 来源：四张 Record + forcedRoster；老档/外部导入有孤儿也不许崩。
 */
export const orphanTideKeys = (data: TideData, characters: Character[]): string[] => {
    const valid = new Set((characters ?? []).map(c => String(c.id)));
    const found = new Set<string>();
    const note = (id: string) => { if (id && !valid.has(id)) found.add(id); };
    Object.keys(data.sentinelMeta ?? {}).forEach(note);
    for (const t of data.tides ?? []) {
        Object.keys(t.eligibilityOverrides ?? {}).forEach(note);
        Object.keys(t.tutorialOverrides ?? {}).forEach(note);
        (t.tutorialSetup?.forcedRoster ?? []).forEach(note);
        for (const block of TIDE_REWARD_BLOCKS) {
            Object.keys(t.rewards?.[block]?.perSentinelChanges ?? {}).forEach(note);
        }
    }
    return [...found].sort();
};
