// ============================================================
// editor/combatForm.ts — 「此处战斗」区块的表单更新逻辑（纯函数）
//
// 【为什么单独一个 .ts】
// 与 editor/locationForm.ts 同一个道理：这里的每一条都是「改一处、不能把别的
// 字段弄丢」的决策（什么算「安全」、新建时的默认值、概率怎么落盘），是本轮
// 最该有自动化断言、也最容易被人改坏的逻辑。住在 .tsx 里就只能靠 esbuild 打包
// 后跑一次性脚本，搬出来之后 node --experimental-strip-types 可以直接 import
// 实跑，接进 npm test 成为常驻护栏（见 scripts/verify-combat-form.mjs）。
//
// 【铁律】每一处都必须是 `{ ...原对象, 要改的字段 }`
// 绝不允许 `{ id, title, entry: {...} }` 这种逐字段重建 —— 重建会把
// 编辑器还没建模的字段（以及用户在 JSON 里手写的字段）在保存时静默抹掉。
// 落盘管线（docToDataFiles 只做 JSON.stringify）不提供任何兜底保护，这条全靠写对。
//
// 【概率为什么只有五档】
// 用户（代码小白）不填小数：0.35 / 35 / 35% 三种写法都可能填错，而填错的概率
// 字段不报错，只会静默变成另一个游戏。所以只给五档预设，「安全」是删掉整个
// chance 字段 —— 与「没挂战斗」同一件事只有一种表示法。
//
// 【为什么只 import type + engine 的纯函数】
// 保持零运行时依赖（除 engine/combatRoll.ts 那个纯函数），node 才装得进来；
// 列表也直接复用引擎的 encountersAtLocation —— 编辑器自己再写一份 filter 的话，
// 两份实现必然漂移（引擎改了地点判定、编辑器列表没跟上 = 静默失效）。
// ============================================================

import type {
    CombatData, CombatEncounter, CombatRewards, CombatEntry,
    CombatGlobalConfig, CombatTier,
    GameLocation, GameEvent, LocationId, CharacterId,
} from '../types.ts';
import { encountersAtLocation } from '../engine/combatRoll.ts';

// ---------------------------------------------------------------
// 概率五档（唯一入口：不给自由小数输入）
// ---------------------------------------------------------------

export interface ChancePreset {
    /** null = 安全（不参与随机）→ 落盘时删掉整个 chance 字段 */
    value: number | null;
    label: string;
    hint: string;
}

export const CHANCE_PRESETS: readonly ChancePreset[] = [
    { value: null, label: '安全', hint: '不参与随机。只有挂成地点行动或剧情选项时才会打' },
    { value: 0.25, label: '偶遇 25%', hint: '走进来偶尔撞见' },
    { value: 0.5, label: '常见 50%', hint: '走进来有一半机会撞见' },
    { value: 0.75, label: '高危 75%', hint: '走进来大概率要打' },
    { value: 1, label: '必遇 100%', hint: '每次进来都会撞见' },
];

/** 新建遭遇的默认概率：写死 0.5 —— 默认 0 是非法值，会当场造出一份过不了校验的数据 */
export const DEFAULT_CHANCE_LITERAL = 0.5;

/** 危险徽标：由 chance **派生**，绝不做成独立开关（两个字段表达同一件事必生静默失效） */
export interface DangerBadge { icon: string; label: string; }

export const dangerBadgeOf = (chance: number | undefined): DangerBadge => {
    if (chance === undefined || chance === null) return { icon: '⚪', label: '安全区' };
    if (chance <= 0.25) return { icon: '🟢', label: '偶遇' };
    if (chance <= 0.75) return { icon: '🟡', label: '常见' };
    return { icon: '🔴', label: '高危' };
};

// ---------------------------------------------------------------
// encounter 的增删改
// ---------------------------------------------------------------

const zeroRewards = (): CombatEncounter['rewards'] => {
    const block = (timeCost: number): CombatRewards => ({
        pollutionDelta: 0, craving: 0, paranoia: 0, brutality: 0,
        playerEmpathy: 0, playerShielding: 0, playerMerit: 0,
        setFlags: {}, nextEventId: null, timeCost,
    });
    return {
        onWin: block(2),
        onLoseSanity: block(2),
        onLoseTimeout: block(2),
        onRetreat: block(1),
    };
};

/** 生成唯一的 encounter id（小写 snake_case，与其它 5 个数据文件同口径） */
export const generateEncounterId = (encounters: CombatEncounter[], base: string): string => {
    const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'combat';
    let id = slug;
    let n = 2;
    while (encounters.some(e => e.id === id)) id = `${slug}_${n++}`;
    return id;
};

/** 改某个遭遇的若干字段 */
export const patchEncounterFields = (
    combats: CombatData, encounterId: string, p: Partial<CombatEncounter>,
): CombatData => ({
    ...combats,
    encounters: (combats.encounters ?? []).map(e => e.id === encounterId ? { ...e, ...p } : e),
});

/**
 * 所在地点不在当前地点列表里的遭遇（僵尸遭遇）。
 *
 * 手改 JSON 把 locationId 写错一个字，这场遭遇就会从**所有**地点的「此处战斗」
 * 列表里消失（列表按地点过滤）—— 可引擎照常按那个错误的 id 去 roll 它。
 * 结果是一场「编辑不到、但真的会发生」的战斗。所以列表下面要单独把它们列出来，
 * 让用户能看见、能改回来。
 */
export const orphanEncountersOf = (
    combats: CombatData, locations: GameLocation[],
): CombatEncounter[] => {
    const ids = new Set((locations ?? []).map(l => String(l.id)));
    return (combats?.encounters ?? []).filter(e => !ids.has(String(e.entry?.locationId)));
};

/** 改某个遭遇的入场门槛（locationId / chance / minPollution / minSanity） */
export const patchEncounterEntry = (
    combats: CombatData, encounterId: string, p: Partial<CombatEntry>,
): CombatData => ({
    ...combats,
    encounters: (combats.encounters ?? []).map(e => e.id === encounterId
        ? { ...e, entry: { ...(e.entry ?? {}), ...p } as CombatEntry } : e),
});

/**
 * 设置触发概率。
 *
 * 传 null = 「安全」：必须**真的把 chance 这个键删掉**，而不是写成 0 ——
 * chance = 0 是非法值（校验判 error），而且是「配了但永远不触发」的假开关。
 * 「不参与随机」在数据里只有一种表示法：字段不存在。
 */
export const setEncounterChance = (
    combats: CombatData, encounterId: string, chance: number | null,
): CombatData => ({
    ...combats,
    encounters: (combats.encounters ?? []).map(e => {
        if (e.id !== encounterId) return e;
        const entry: Record<string, unknown> = { ...(e.entry ?? {}) };
        if (chance === null || chance === undefined || !Number.isFinite(chance)) {
            delete entry.chance;
        } else {
            // 滑块给的是 5 的倍数，理论上落在 0-1；这里兜住越界值，
            // 免得「手改 JSON 改成 2」变成一场必遇战斗之外的怪东西
            entry.chance = Math.min(1, Math.max(0, chance));
        }
        return { ...e, entry: entry as unknown as CombatEntry };
    }),
});

/** 在这个地点新增一场战斗（默认概率 = 0.5，绝不默认 0） */
export const addEncounterAt = (
    combats: CombatData,
    locationId: LocationId,
    characterId: CharacterId,
): CombatData => {
    const list = combats.encounters ?? [];
    const id = generateEncounterId(list, `combat_${String(characterId).toLowerCase()}_new`);
    const fresh: CombatEncounter = {
        id,
        title: '新战斗',
        characterId,
        startNarrative: '',
        entry: {
            locationId,
            chance: DEFAULT_CHANCE_LITERAL,
            minPollution: 55,
            minSanity: 35,
        },
        rewards: zeroRewards(),
    };
    return { ...combats, encounters: [...list, fresh] };
};

/** 复制一场战斗（新 id，标题加「（副本）」；原对象其余字段原样带过来） */
export const duplicateEncounter = (combats: CombatData, encounterId: string): CombatData => {
    const list = combats.encounters ?? [];
    const src = list.find(e => e.id === encounterId);
    if (!src) return combats;
    const id = generateEncounterId(list, `${src.id}_copy`);
    const copy: CombatEncounter = JSON.parse(JSON.stringify({ ...src, id, title: src.title + '（副本）' }));
    const at = list.findIndex(e => e.id === encounterId);
    return { ...combats, encounters: [...list.slice(0, at + 1), copy, ...list.slice(at + 1)] };
};

/** 删除一场战斗。挂载它的行动 / 事件选项由校验层报死链，这里不做级联删除 ——
 *  级联会静默改掉别的文件里的内容，而「谁在引用它」应该由用户自己看见。 */
export const removeEncounter = (combats: CombatData, encounterId: string): CombatData => ({
    ...combats,
    encounters: (combats.encounters ?? []).filter(e => e.id !== encounterId),
});

// ---------------------------------------------------------------
// 结算收益（rewards 四结局块的数值字段）
//
// 【建模范围】每个结局块只建模 8 个数值字段（7 项增减 + timeCost 耗时）。
// setFlags（剧情标记）与 nextEventId（后续剧情）暂不建模 —— 编辑器不碰它们，
// 但 { ...块, [key]: v } 的写法会把它们原样带过去，手改 JSON 配的不会丢。
//
// 【输入护栏】与 patchCombatGlobal 同口径：空串 / 非数字 → 原样返回；
// 合法数字取整并夹到区间。区间是防手滑，不是契约（契约只有「是数字」）。
// ---------------------------------------------------------------

export interface CombatRewardOutcomeMeta {
    key: keyof CombatEncounter['rewards'];
    label: string;
    hint: string;
}

export const REWARD_OUTCOMES: readonly CombatRewardOutcomeMeta[] = [
    { key: 'onWin', label: '胜利（压回冷静档）', hint: '疏导成功的结算' },
    { key: 'onLoseSanity', label: '失败 · 理智耗尽', hint: '你的理智先归零的结算' },
    { key: 'onLoseTimeout', label: '失败 · 回合耗尽', hint: '超过回合上限还没压回去的结算' },
    { key: 'onRetreat', label: '撤退', hint: '主动撤退的结算（本场进度作废，pollutionDelta 不生效）' },
];

export interface CombatRewardFieldMeta {
    key: 'pollutionDelta' | 'craving' | 'paranoia' | 'brutality'
        | 'playerEmpathy' | 'playerShielding' | 'playerMerit' | 'timeCost';
    label: string;
    hint: string;
    min: number;
    max: number;
}

export const REWARD_FIELDS: readonly CombatRewardFieldMeta[] = [
    { key: 'pollutionDelta', label: '他的侵蚀度增减', hint: '叠加在本场战斗的终值上；撤退块填了也不生效', min: -100, max: 100 },
    { key: 'craving', label: '他的好感', hint: '正数加、负数减', min: -100, max: 100 },
    { key: 'paranoia', label: '他的固执', hint: '纯剧情分叉用，不进战斗公式', min: -100, max: 100 },
    { key: 'brutality', label: '他的戾气', hint: '戾气会加敌方伤害', min: -100, max: 100 },
    { key: 'playerEmpathy', label: '你的疏导力', hint: '疏导力加疏导量', min: -100, max: 100 },
    { key: 'playerShielding', label: '你的屏障', hint: '屏障提供减伤与防御回复', min: -100, max: 100 },
    { key: 'playerMerit', label: '你的名望', hint: '名望是长线资源', min: -100, max: 100 },
    { key: 'timeCost', label: '耗时（小时）', hint: '这场结局消耗几小时', min: 0, max: 24 },
];

/**
 * 改某场战斗某个结局块的一个数值字段。raw 是输入框的字符串：
 * 空串 / 非数字 → 原样返回；合法数字取整并夹到护栏区间。
 * 结局块不存在时先补一个全 0 的块（容忍手改 JSON 删了某个结局块的数据）。
 */
export const patchEncounterReward = (
    combats: CombatData, encounterId: string,
    outcome: keyof CombatEncounter['rewards'],
    field: CombatRewardFieldMeta['key'], raw: string,
): CombatData => {
    const meta = REWARD_FIELDS.find(f => f.key === field);
    if (!meta) return combats;
    const text = (raw ?? '').trim();
    if (text === '') return combats;
    const n = Number(text);
    if (!Number.isFinite(n)) return combats;
    const v = Math.min(meta.max, Math.max(meta.min, Math.round(n)));
    return {
        ...combats,
        encounters: (combats.encounters ?? []).map(e => {
            if (e.id !== encounterId) return e;
            const prev = (e.rewards?.[outcome] ?? {}) as Record<string, unknown>;
            return {
                ...e,
                rewards: {
                    ...(e.rewards ?? {}),
                    [outcome]: { ...prev, [field]: v },
                } as CombatEncounter['rewards'],
            };
        }),
    };
};

/** 某地点上的全部遭遇 —— 直接复用 engine 的实现（编辑器不写第二份） */
export const listEncountersAt = (combats: CombatData, locationId: LocationId): CombatEncounter[] =>
    encountersAtLocation(combats?.encounters ?? [], locationId);

// ---------------------------------------------------------------
// 挂载方式（三种入口彼此的区分是「载体住在哪个文件里」，不加 kind 字段）
// ---------------------------------------------------------------

export interface EncounterMounts {
    /** 常驻：本地点里挂了 startCombatId 的行动（玩家点了就打） */
    persistentActionId: string | null;
    /** 随机：挂了 chance（走进来掷骰） */
    random: boolean;
    /** 一次性：哪些事件选项挂了它 */
    eventRefs: { eventId: string; choiceText: string }[];
}

export const mountsOfEncounter = (
    enc: CombatEncounter, locations: GameLocation[], events: GameEvent[],
): EncounterMounts => {
    let persistentActionId: string | null = null;
    for (const l of locations ?? []) {
        for (const a of (l.actions ?? [])) {
            if (a && a.startCombatId === enc.id) { persistentActionId = a.id; break; }
        }
        if (persistentActionId) break;
    }
    const eventRefs: { eventId: string; choiceText: string }[] = [];
    for (const ev of events ?? []) {
        for (const c of (ev.choices ?? [])) {
            if (c && c.startCombatId === enc.id) {
                eventRefs.push({ eventId: ev.id, choiceText: c.text ?? '' });
            }
        }
    }
    return { persistentActionId, random: enc.entry?.chance !== undefined, eventRefs };
};

// ---------------------------------------------------------------
// 常驻入口的写入点：让一个普通行动「点了就进战斗」
// ---------------------------------------------------------------

/**
 * 绑定 / 解绑行动上的战斗。留空（''）= 普通行动 —— 必须**删掉键**，
 * 不能写成空串（空串在运行时会被当成「有一场 id 为空的战斗」）。
 */
export const setActionStartCombatId = (
    loc: GameLocation, actionId: string, combatId: string,
): GameLocation => {
    const raw = (combatId ?? '').trim();
    const next: Partial<GameLocation>['actions'] = (loc.actions ?? []).map(a => {
        if (a.id !== actionId) return a;
        const out: Record<string, unknown> = { ...a };
        if (raw === '') delete out.startCombatId;
        else out.startCombatId = raw;
        return out as unknown as GameLocation['actions'][number];
    });
    return { ...loc, actions: next };
};

/** 常驻入口推荐挂在「新建的行动」上：给一个 id 与默认文案（用户随时可改） */
export const persistentActionDraftOf = (loc: GameLocation, enc: CombatEncounter) => {
    const base = String(loc.id).toLowerCase();
    let id = `${base}_enter_combat`;
    let n = 2;
    while ((loc.actions ?? []).some(a => a.id === id)) id = `${base}_enter_combat_${n++}`;
    return {
        id,
        label: `进入${enc.title ? `「${enc.title}」` : '战斗'}`,
        description: '进入他的精神域，展开一场疏导战。',
        staminaCost: 0,
        timeCost: 0,
        changes: [],
        resultLog: '',
        startCombatId: enc.id,
    };
};

// ---------------------------------------------------------------
// 全局系数与档位（combats.json 的 globals / tiers —— 所有战斗共用）
//
// 【键清单为什么写死】globals 的 16 个键是「全部必填、无缺省回退」的契约
// （content/validateContent.ts 的 COMBAT_GLOBAL_KEYS）。键数变化必须四处同批改：
// 这里 + validateContent + check-content 的 COMBAT_GLOBAL_KEYS_LITERAL
// + verify-combat 的 G 参数表。
//
// 【min/max 是编辑器的输入护栏，不是契约】契约只有「是数字、除 guardReduce
// 外是整数」；这里的区间是防手滑（把除数填成 0 会除零、把回合上限填成 0
// 会永远打不赢），不影响校验层判定。
// ---------------------------------------------------------------

export interface CombatGlobalFieldMeta {
    key: keyof CombatGlobalConfig;
    label: string;
    hint: string;
    min: number;
    max: number;
    /** true = 只允许整数（契约：除 guardReduce 外全部整数） */
    integer: boolean;
}

export const COMBAT_GLOBAL_FIELDS: readonly CombatGlobalFieldMeta[] = [
    { key: 'roundLimit', label: '回合上限', hint: '超过这个回合数还没压回冷静档就判超时', min: 1, max: 50, integer: true },
    { key: 'successLine', label: '胜利线（侵蚀度）', hint: '把他的侵蚀度压到这个数以下就赢。契约：必须恒等于第一档的上界', min: 0, max: 100, integer: true },
    { key: 'sootheBase', label: '疏导·基础量', hint: '疏导量 = 基础 + ⌊疏导力/除数⌋ + ⌊好感/除数⌋ − ⌊心防/除数⌋', min: 0, max: 50, integer: true },
    { key: 'empathyDiv', label: '疏导·疏导力除数', hint: '你的疏导力每满这个数，疏导量 +1', min: 1, max: 100, integer: true },
    { key: 'cravingDiv', label: '疏导·好感除数', hint: '他的好感每满这个数，疏导量 +1', min: 1, max: 100, integer: true },
    { key: 'shieldDiv', label: '疏导·心防除数', hint: '他的心防每满这个数，疏导量 −1（是角色心防，不是你的屏障）', min: 1, max: 100, integer: true },
    { key: 'sootheMin', label: '疏导·下限', hint: '算出来再低也至少疏导这么多', min: 0, max: 20, integer: true },
    { key: 'pacifyShieldCut', label: '安抚·剥心防', hint: '每次安抚把他的心防削掉这个数', min: 0, max: 100, integer: true },
    { key: 'pacifyBase', label: '安抚·基础量', hint: '安抚量 = 基础 + ⌊好感/除数⌋', min: 0, max: 50, integer: true },
    { key: 'pacifyCravingDiv', label: '安抚·好感除数', hint: '他的好感每满这个数，安抚量 +1', min: 1, max: 100, integer: true },
    { key: 'guardReduce', label: '防御·减伤系数', hint: '防御时受到的伤害乘以这个系数（0.35 = 只受 35%）。唯一允许小数的系数', min: 0, max: 0.95, integer: false },
    { key: 'guardRecoverBase', label: '防御·理智回复基础', hint: '防御成功挡下伤害时，理智回复 = 基础 + ⌊你的屏障/除数⌋（不超过挡下的伤害）', min: 0, max: 50, integer: true },
    { key: 'guardRecoverShieldDiv', label: '防御·屏障除数', hint: '你的屏障每满这个数，防御理智回复 +1（是你的屏障，不是他的心防）', min: 1, max: 100, integer: true },
    { key: 'damageBase', label: '敌方伤害·基础', hint: '敌方伤害 = 基础 + ⌊戾气/除数⌋，再乘（1 − 你的屏障/缩放）', min: 0, max: 50, integer: true },
    { key: 'brutalityDiv', label: '敌方伤害·戾气除数', hint: '他的戾气每满这个数，伤害 +1', min: 1, max: 100, integer: true },
    { key: 'shieldingDamageScale', label: '减伤·屏障缩放', hint: '你的屏障除以这个数就是减伤比例（屏障 100、缩放 200 = 减伤 50%）', min: 1, max: 1000, integer: true },
];

/**
 * 改一个全局系数。raw 是输入框的字符串：
 * 空串 / 非数字 → 原样返回（不把输入框的半成品变成数据）；
 * 合法数字 → 按 meta 取整并夹到护栏区间。
 */
export const patchCombatGlobal = (
    combats: CombatData, key: keyof CombatGlobalConfig, raw: string,
): CombatData => {
    const meta = COMBAT_GLOBAL_FIELDS.find(f => f.key === key);
    const text = (raw ?? '').trim();
    if (text === '') return combats;
    const n = Number(text);
    if (!Number.isFinite(n)) return combats;
    let v = meta?.integer === false ? n : Math.round(n);
    if (meta) v = Math.min(meta.max, Math.max(meta.min, v));
    return { ...combats, globals: { ...(combats.globals ?? {}), [key]: v } as CombatGlobalConfig };
};

/** 改某一档的若干字段（maxPollution / regen / label） */
export const patchCombatTier = (
    combats: CombatData, index: number, p: Partial<CombatTier>,
): CombatData => ({
    ...combats,
    tiers: (combats.tiers ?? []).map((t, i) => (i === index ? { ...t, ...p } : t)),
});

/**
 * 档位问题的派生提示（不写回数据，只在界面上亮出来）。
 * 与 validateContent 的 tiers 规则同口径：长度 = 4、maxPollution 严格递增、
 * 末档上界 = 100。这里只做「看得见」，拦截交给保存前的 validateContentDoc。
 */
export const tierProblemsOf = (tiers: readonly CombatTier[]): string[] => {
    const out: string[] = [];
    if (tiers.length !== 4) out.push(`档位必须是 4 档（现在是 ${tiers.length} 档）—— 长度变了所有已配数值都会漂移`);
    for (let i = 1; i < tiers.length; i++) {
        if (!(tiers[i].maxPollution > tiers[i - 1].maxPollution)) {
            out.push(`第 ${i + 1} 档的上界（${tiers[i].maxPollution}）必须大于第 ${i} 档（${tiers[i - 1].maxPollution}）`);
        }
    }
    if (tiers.length > 0 && tiers[tiers.length - 1].maxPollution !== 100) {
        out.push(`最后一档的上界必须是 100（现在是 ${tiers[tiers.length - 1].maxPollution}）`);
    }
    return out;
};
