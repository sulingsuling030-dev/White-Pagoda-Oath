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
