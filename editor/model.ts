// ============================================================
// editor/model.ts — 编辑器数据模型
//
// 职责：
//   1. 目录数据（角色 / 地点 / 行动 / 数值）— 全部来自编辑器文档本身，
//      所以在编辑器里新增角色后，所有下拉框立刻就能选到它
//   2. 分类体系：角色线（由 characterId 推导）× 关系阶段（手动选）
//   3. JSON 数据导出：把文档序列化为 content/data/ 的四个 .json 文件
//      （早期版本曾直接生成 .ts 源码，运行期没有类型信息、靠字段名猜类型，
//      每次保存都可能写坏源码 —— 已废弃，见 content/validateContent.ts 头部说明）
//   4. 文件保存（直写 / 下载兜底）与草稿持久化
//   5. 内容合理性校验（死链、重复 ID、空选项等；结构校验在 content/validateContent.ts）
// ============================================================

import {
    GameEvent, Character, GameLocation, CharacterId, LocationId,
    EventConditions, StatChange, EventChoice, StoryStage,
    CharacterClass, Affiliation, BindingStatus, CalendarData, CombatData,
    StatLabelsData, ChatsData, EvaluationsData,
    MissionsData, MissionDefinition, MissionCategory, MissionTriggerMode,
} from '../types';
import { CHARACTER_ROSTER } from '../content/characters';
import { LOCATIONS } from '../content/locations';
import { CALENDAR } from '../content/calendar';
import { COMBATS } from '../content/combats';
import { LABELS } from '../content/labels';
import { CHATS } from '../content/chats';
import { EVALUATIONS } from '../content/evaluations';
import { MISSIONS_DATA } from '../content/missions';
import { UnlockRule } from '../content/progress';
import { playerStatLabel, charStatLabel, statLabelOf } from '../content/labels';

// ---------------------------------------------------------------
// 关系阶段（分类维度二）
// ---------------------------------------------------------------

export interface StageMeta { value: StoryStage; label: string; hint: string; color: string; }

export const STAGES: StageMeta[] = [
    { value: '初识', label: '初识', hint: '第一次正式接触，建立基本印象', color: 'bg-sky-100 text-sky-700 border-sky-200' },
    { value: '试探', label: '试探', hint: '互相摸索边界，关系开始有张力', color: 'bg-violet-100 text-violet-700 border-violet-200' },
    { value: '羁绊', label: '羁绊', hint: '形成稳定连接，数值进入中期区间', color: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
    { value: '亲密', label: '亲密', hint: '深度信任，可以触碰彼此的弱点', color: 'bg-pink-100 text-pink-700 border-pink-200' },
    { value: '誓约', label: '誓约', hint: '最终阶段，绑定/结合的关键节点', color: 'bg-amber-100 text-amber-700 border-amber-200' },
];

export const stageMeta = (s?: StoryStage): StageMeta | undefined =>
    s ? STAGES.find(x => x.value === s) : undefined;

// ---------------------------------------------------------------
// 数值目录（玩家 / 角色）— 游戏与编辑器共用同一份显示名
// ---------------------------------------------------------------

export interface StatMeta { key: string; label: string; }

/** 玩家属性目录（显示名来自 content/labels.ts，可在编辑器里改） */
export const PLAYER_STATS: StatMeta[] = [
    { key: 'stamina', label: playerStatLabel('stamina') },
    { key: 'sanity', label: playerStatLabel('sanity') },
    { key: 'empathy', label: playerStatLabel('empathy') },
    { key: 'shielding', label: playerStatLabel('shielding') },
    { key: 'merit', label: playerStatLabel('merit') },
    { key: 'cleanliness', label: playerStatLabel('cleanliness') },
    { key: 'day', label: playerStatLabel('day') },
];

/** 角色数值目录（显示名来自 content/labels.ts，可在编辑器里改） */
export const CHAR_STATS: StatMeta[] = [
    { key: 'craving', label: charStatLabel('craving') },
    { key: 'paranoia', label: charStatLabel('paranoia') },
    { key: 'brutality', label: charStatLabel('brutality') },
    { key: 'pollution', label: charStatLabel('pollution') },
    { key: 'shielding', label: charStatLabel('shielding') },
];

/** 取数值显示名（玩家 / 角色 自动分流） */
export const statLabel = (target: string, key: string): string =>
    statLabelOf(target, key);

/** 角色显示名（玩家固定叫"玩家"） */
export const charName = (id: string, characters: Character[] = []): string =>
    id === 'PLAYER' ? '玩家' : (characters.find(c => c.id === id)?.name ?? id);

export const COMPARISONS: { value: string; label: string }[] = [
    { value: 'gte', label: '≥（大于等于）' },
    { value: 'lte', label: '≤（小于等于）' },
    { value: 'gt', label: '＞（大于）' },
    { value: 'lt', label: '＜（小于）' },
    { value: 'eq', label: '＝（等于）' },
];

// ---------------------------------------------------------------
// 目录数据（基于当前编辑器文档动态计算）
// ---------------------------------------------------------------

export interface CharacterMeta { id: CharacterId; name: string; }

export const characterListOf = (characters: Character[]): CharacterMeta[] =>
    characters.map(c => ({ id: c.id, name: c.name }));

/** 打包时内置的默认目录（还没有任何草稿时使用） */
export const DEFAULT_CHARACTER_LIST: CharacterMeta[] =
    CHARACTER_ROSTER.map(c => ({ id: c.id, name: c.name }));

export const locationListOf = (locations: GameLocation[]) =>
    locations.map(l => ({ id: l.id, name: l.name }));

export const DEFAULT_LOCATION_LIST = LOCATIONS.map(l => ({ id: l.id, name: l.name }));

/** 所有地点行动（附带所属地点名，供 ACTION 触发器选择） */
export interface ActionMeta { id: string; label: string; locationName: string; }

export const actionListOf = (locations: GameLocation[]): ActionMeta[] =>
    locations.flatMap(l => l.actions.map(a => ({ id: a.id, label: a.label, locationName: l.name })));

export const DEFAULT_ACTION_LIST: ActionMeta[] = actionListOf(LOCATIONS);

// ---------------------------------------------------------------
// 剧情分类：角色线（route）+ 关系阶段（stage）
// ---------------------------------------------------------------

/** 角色线 = 事件所属角色；NONE 归入「世界线」 */
export const routeKeyOf = (characterId: CharacterId): string =>
    characterId === CharacterId.NONE ? 'WORLD' : characterId;

export const routeLabelOf = (characterId: CharacterId, characters: Character[]): string => {
    if (characterId === CharacterId.NONE) return '世界线';
    return characters.find(c => c.id === characterId)?.name ?? characterId;
};

/** 剧情引用处的显示文案：中文标题在前、英文 ID 灰色兜底 */
export const eventLabel = (id: string, events: GameEvent[]): string => {
    const t = events.find(e => e.id === id)?.title;
    return t ? `${t} · ${id}` : id;
};

/** 自动生成事件 ID：优先用角色前缀，找不到就按顺序编号 */
export const generateEventId = (events: GameEvent[], characterId?: CharacterId): string => {
    const used = new Set(events.map(e => e.id));
    const prefix = characterId && characterId !== CharacterId.NONE ? `${characterId}_` : 'EVENT_';
    let n = 1;
    let id = `${prefix}${String(n).padStart(2, '0')}`;
    while (used.has(id)) id = `${prefix}${String(++n).padStart(2, '0')}`;
    return id;
};

// ---------------------------------------------------------------
// 编辑器文档状态
// ---------------------------------------------------------------

export interface UnlockData {
    characters: Partial<Record<CharacterId, UnlockRule>>;
    locations: Partial<Record<LocationId, UnlockRule>>;
}

export interface EditorDoc {
    events: GameEvent[];
    unlocks: UnlockData;
    characters: Character[];        // 不含 NONE 占位角色
    locations: GameLocation[];
    /**
     * 历法与角色作息。**作息刻意不挂 Character**：characters 整份进存档、
     * 读档时存档压过内容，挂上去的话用户在编辑器改的作息会被老档静默覆盖。
     * 放这里（落盘到 calendar.json）就没有这个问题。
     */
    calendar: CalendarData;
    /**
     * 精神域疏导战（第 6 个数据文件）。必填，且必须与 content/validateContent.ts 的
     * ContentDocLike.combats 同批 —— 只加这里的话 tsc 完全不报错，而 combats.json
     * 永远不进结构校验。
     */
    combats: CombatData;
    /**
     * 数值显示名（第 7 个数据文件）。必填，且必须与 content/validateContent.ts 的
     * ContentDocLike.labels 同批 —— 只加这里的话 tsc 完全不报错，而 labels.json
     * 永远不进结构校验。
     */
    labels: StatLabelsData;
    /** 通讯对话树（第 8 个数据文件）。同批道理同上，必须与 ContentDocLike.chats 一起加 */
    chats: ChatsData;
    /** 月度考核（第 9 个数据文件）。同批道理同上，必须与 ContentDocLike.evaluations 一起加 */
    evaluations: EvaluationsData;
    /** 任务配置（第 10 个数据文件）。同批道理同上，必须与 ContentDocLike.missions 一起加 */
    missions: MissionsData;
}

/** 新建一个角色的默认数据（可攻略角色模板） */
export const emptyCharacter = (id: string, name: string): Character => ({
    id: id as CharacterId,
    name,
    class: CharacterClass.SENTINEL,
    rank: 'A',
    affiliation: Affiliation.TOWER,
    themeColor: 'bg-slate-500',
    description: '',
    tags: [],
    profile: {},
    shielding: 50,
    pollution: 10,
    quantumBeast: { name: '', type: '', status: '稳定', description: '' },
    paranoia: 20,
    brutality: 20,
    craving: 10,
    bindingStatus: BindingStatus.UNBOUND,
    clearanceLevel: 3,
    condition: 'NORMAL',
    inhibitorEffect: 'NONE',
    currentLocationId: LocationId.TOWER_HALL,
});

/** 自动生成角色 ID（英文、大写、递增） */
export const generateCharacterId = (characters: Character[]): string => {
    const used = new Set<string>(characters.map(c => c.id as string));
    let n = 1;
    let id = `NEW_CHAR_${n}`;
    while (used.has(id)) id = `NEW_CHAR_${++n}`;
    return id;
};

// ---------------------------------------------------------------
// JSON 数据导出
//
// 内容数据是「纯数据」，磁盘上的真相是 content/data/*.json。
// JSON 没有类型、没有 cast、没有枚举引用，JSON.stringify 写出的
// 文本物理上不可能是坏源码 —— 这就是它取代旧 TS 代码生成器的原因。
// 结构是否正确由 content/validateContent.ts 在保存前检查。
// ---------------------------------------------------------------

export interface DataFileOut {
    /** 用于记住文件句柄的稳定键 */
    key: string;
    /** 相对 content/ 目录的路径（目录连接模式用） */
    path: string;
    /** 纯文件名（逐个另存为 / 下载兜底用） */
    name: string;
    /** 文件内容（带尾换行的格式化 JSON） */
    json: string;
}

/** 顶层 JSON 形状判定：对象（非数组、非 null） */
const isPlainObj = (v: unknown): boolean =>
    typeof v === 'object' && v !== null && !Array.isArray(v);

const toJson = (value: unknown): string => {
    if (typeof value !== 'object' || value === null) {
        throw new TypeError('无法导出 JSON：顶层数据必须是对象或数组');
    }
    const json = JSON.stringify(value, null, 2);
    if (json === undefined) throw new TypeError('无法导出 JSON：数据不可序列化');
    return json + '\n';
};

/**
 * 把编辑器文档转成要写入磁盘的 8 个数据文件（顺序 = 事务写顺序）。
 * 顺序必须与 editor/backupStore.ts 的 DATA_FILES 一致（回滚按逆序进行）。
 */
export const docToDataFiles = (doc: EditorDoc): DataFileOut[] => [
    { key: 'events', path: 'data/events.json', name: 'events.json', json: toJson(doc.events) },
    { key: 'unlocks', path: 'data/unlocks.json', name: 'unlocks.json', json: toJson(doc.unlocks) },
    { key: 'characters', path: 'data/characters.json', name: 'characters.json', json: toJson(doc.characters) },
    { key: 'locations', path: 'data/locations.json', name: 'locations.json', json: toJson(doc.locations) },
    { key: 'calendar', path: 'data/calendar.json', name: 'calendar.json', json: toJson(doc.calendar) },
    { key: 'combats', path: 'data/combats.json', name: 'combats.json', json: toJson(doc.combats) },
    { key: 'labels', path: 'data/labels.json', name: 'labels.json', json: toJson(doc.labels) },
    { key: 'chats', path: 'data/chats.json', name: 'chats.json', json: toJson(doc.chats) },
    { key: 'evaluations', path: 'data/evaluations.json', name: 'evaluations.json', json: toJson(doc.evaluations) },
    { key: 'missions', path: 'data/missions.json', name: 'missions.json', json: toJson(doc.missions) },
];

// ---------------------------------------------------------------
// 文件保存：优先 File System Access API 直写项目文件，否则降级为下载
// ---------------------------------------------------------------

interface FSHandle {
    createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}
declare global {
    interface Window {
        showSaveFilePicker?: (opts: { suggestedName: string; types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<FSHandle>;
    }
}

/** 会话内记住用户选过的文件位置，第二次保存一键完成 */
const handleStore: Record<string, FSHandle | undefined> = {};

export const supportsDirectSave = (): boolean => typeof window !== 'undefined' && !!window.showSaveFilePicker;

const downloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
};

/** 保存单个文件；storeKey 用于记住句柄。返回 'direct' | 'download' */
export const saveSourceFile = async (storeKey: string, filename: string, content: string): Promise<'direct' | 'download'> => {
    if (supportsDirectSave()) {
        try {
            if (!handleStore[storeKey]) {
                handleStore[storeKey] = await window.showSaveFilePicker!({
                    suggestedName: filename,
                    types: [{ description: 'JSON 数据文件', accept: { 'application/json': ['.json'] } }],
                });
            }
            const writable = await handleStore[storeKey]!.createWritable();
            await writable.write(content);
            await writable.close();
            return 'direct';
        } catch (e) {
            // 用户取消选择 → 不降级，直接抛出由 UI 提示
            if ((e as Error).name === 'AbortError') throw e;
            // 其他错误（权限等）降级为下载
        }
    }
    downloadFile(filename, content);
    return 'download';
};

// ---------------------------------------------------------------
// 草稿持久化：防止误关页面丢失编辑内容
// ---------------------------------------------------------------

const DRAFT_KEY = 'WT_EDITOR_DRAFT_V2';

export const saveDraft = (doc: EditorDoc) => {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(doc)); } catch { /* 忽略容量错误 */ }
};

/**
 * 给「后加的顶层键」补内置快照。
 *
 * 老草稿 / 老历史快照 / 老备份里没有 calendar（第 5 个）、combats（第 6 个）、
 * labels（第 7 个）、chats（第 8 个）这几个键，而 JSON.parse 的返回值是
 * 直接 cast 成 EditorDoc 的 —— 编译器管不到。缺键时第一次读
 * doc.combats.encounters 会抛 TypeError，用户看到的就是
 * 「打开编辑器白屏 / 保存崩」，且 npm test 全程全绿（编辑器不在断言网里）。
 *
 * ⚠️ 加任何新的顶层数据文件时，这里必须同批加一条 fallback ——
 * 漏了不会报错，只会让老草稿在保存时报「整体不是对象」这类看不懂的结构错。
 */
const fillLabels = (raw: unknown): StatLabelsData => {
    const l = (isPlainObj(raw) ? raw : {}) as Partial<StatLabelsData>;
    return {
        ...l,
        version: typeof l.version === 'number' ? l.version : LABELS.version,
        // 两个分区各自兜底：老版本没有 labels 时整块补；手删了某一分区时也只补那一块
        player: (isPlainObj(l.player) ? l.player : LABELS.player) as StatLabelsData['player'],
        characters: (isPlainObj(l.characters) ? l.characters : LABELS.characters) as StatLabelsData['characters'],
    };
};

/** chats 兜底：整块缺失/坏形状 → 内置快照；chats 分区缺失 → 只补分区 */
const fillChats = (raw: unknown): ChatsData => {
    const c = (isPlainObj(raw) ? raw : {}) as Partial<ChatsData>;
    return {
        ...c,
        version: typeof c.version === 'number' ? c.version : CHATS.version,
        chats: (isPlainObj(c.chats) ? c.chats : CHATS.chats) as ChatsData['chats'],
    };
};

/** evaluations 兜底：老草稿缺 evaluations 或形状坏掉时补内置快照 */
const fillEvaluations = (raw: unknown): EvaluationsData => {
    const e = (isPlainObj(raw) ? raw : {}) as Partial<EvaluationsData>;
    return {
        ...e,
        version: typeof e.version === 'number' ? e.version : EVALUATIONS.version,
        enabled: typeof e.enabled === 'boolean' ? e.enabled : EVALUATIONS.enabled,
        plans: Array.isArray(e.plans) ? e.plans : EVALUATIONS.plans,
    };
};

/** missions 兜底：老草稿缺 missions 或形状坏掉时补内置快照 */
const fillMissions = (raw: unknown): MissionsData => {
    const m = (isPlainObj(raw) ? raw : {}) as Partial<MissionsData>;
    return {
        ...m,
        version: typeof m.version === 'number' ? m.version : MISSIONS_DATA.version,
        missions: Array.isArray(m.missions) ? m.missions : MISSIONS_DATA.missions,
    };
};

/** 导出给断言脚本（scripts/verify-editor-model.mjs）——旧草稿迁移是回归高发区 */
export const fillDoc = (doc: unknown): EditorDoc => {
    const d = doc as Record<string, unknown> | null;
    return {
        ...(doc as EditorDoc),
        calendar: (isPlainObj(d?.calendar) ? d.calendar : CALENDAR) as CalendarData,
        combats: (isPlainObj(d?.combats) ? d.combats : COMBATS) as CombatData,
        labels: fillLabels(d?.labels),
        chats: fillChats(d?.chats),
        evaluations: fillEvaluations(d?.evaluations),
        missions: fillMissions(d?.missions),
    };
};

export const loadDraft = (): EditorDoc | null => {
    try {
        const raw = localStorage.getItem(DRAFT_KEY);
        return raw ? fillDoc(JSON.parse(raw)) : null;
    } catch {
        return null;
    }
};

export const clearDraft = () => localStorage.removeItem(DRAFT_KEY);

// ---------------------------------------------------------------
// 校验：找出数据问题（死链、重复 ID 等）
// ---------------------------------------------------------------

export type ValidationTargetTab = 'EVENTS' | 'MISSIONS' | 'CHARACTERS' | 'LOCATIONS' | 'UNLOCKS' | 'EVALUATIONS';

export interface ValidationIssue {
    level: 'error' | 'warn';
    text: string;
    /** 点击可跳转到对应事件 / 任务 / 地点 / 战斗 / 考核 */
    eventId?: string;
    missionId?: string;
    locationId?: string;
    characterId?: string;
    combatId?: string;
    planId?: string;
    targetTab?: ValidationTargetTab;
}

export const validateDoc = (doc: EditorDoc): ValidationIssue[] => {
    const issues: ValidationIssue[] = [];
    const ids = new Set<string>();
    const charIds = new Set(doc.characters.map(c => c.id));
    const locIds = new Set(doc.locations.map(l => l.id));
    const actionIds = new Set(doc.locations.flatMap(l => l.actions.map(a => a.id)));

    for (const ev of doc.events) {
        if (!ev.id.trim()) issues.push({ level: 'error', text: `存在 ID 为空的事件（${ev.title || '未命名'}）`, targetTab: 'EVENTS' });
        if (ids.has(ev.id)) issues.push({ level: 'error', text: `事件 ID 重复：${ev.id}`, eventId: ev.id, targetTab: 'EVENTS' });
        ids.add(ev.id);
    }

    for (const ev of doc.events) {
        if (ev.choices.length === 0) {
            issues.push({ level: 'error', text: `【${ev.title}】没有任何选项，玩家会卡在弹窗里`, eventId: ev.id, targetTab: 'EVENTS' });
        }
        ev.choices.forEach((c, i) => {
            if (!c.text.trim()) issues.push({ level: 'warn', text: `【${ev.title}】选项 ${i + 1} 文本为空`, eventId: ev.id, targetTab: 'EVENTS' });
            if (c.nextEventId && !ids.has(c.nextEventId)) {
                issues.push({ level: 'error', text: `【${ev.title}】选项 ${i + 1} 指向了不存在的事件：${c.nextEventId}`, eventId: ev.id, targetTab: 'EVENTS' });
            }
        });
        if (ev.trigger.type === 'ACTION' && !actionIds.has(ev.trigger.actionId)) {
            issues.push({ level: 'warn', text: `【${ev.title}】绑定的行动「${ev.trigger.actionId}」在当前地图数据中不存在`, eventId: ev.id, targetTab: 'EVENTS' });
        }
        if (ev.trigger.type === 'ENTER' && !locIds.has(ev.trigger.locationId)) {
            issues.push({ level: 'warn', text: `【${ev.title}】绑定的地点在当前地图数据中不存在`, eventId: ev.id, targetTab: 'EVENTS' });
        }
        if (ev.characterId !== CharacterId.NONE && !charIds.has(ev.characterId)) {
            issues.push({ level: 'warn', text: `【${ev.title}】关联的角色「${ev.characterId}」已被删除`, eventId: ev.id, targetTab: 'EVENTS' });
        }
        if ((ev.once ?? true) === false) {
            // 重复触发事件的选项若不改变任何条件，会立刻再次弹出
            const changesCondition = ev.choices.some(c =>
                (c.setFlags && Object.keys(c.setFlags).length > 0) || (c.effects && c.effects.length > 0));
            if (!changesCondition) {
                issues.push({ level: 'warn', text: `【${ev.title}】once=false 但选项不改变任何数值/flag，可能无限弹窗`, eventId: ev.id, targetTab: 'EVENTS' });
            }
        }
    }

    // --- 战斗（跨文件引用：结构由 content/validateContent.ts 查，这里只查引用）---
    const eventIds = new Set(doc.events.map(e => e.id));
    const combatIds = new Set<string>();
    for (const ec of doc.combats.encounters) {
        const at = `【${ec.title || ec.id}】`;
        const locStr = ec.entry?.locationId ? String(ec.entry.locationId) : undefined;
        if (!ec.id.trim()) issues.push({ level: 'error', text: `存在 ID 为空的战斗遭遇（${ec.title || '未命名'}）`, targetTab: 'LOCATIONS', locationId: locStr, combatId: ec.id });
        if (combatIds.has(ec.id)) issues.push({ level: 'error', text: `战斗遭遇 ID 重复：${ec.id}`, targetTab: 'LOCATIONS', locationId: locStr, combatId: ec.id });
        combatIds.add(ec.id);
        if (!charIds.has(ec.characterId)) {
            issues.push({ level: 'error', text: `${at} 关联的角色「${ec.characterId}」已被删除`, targetTab: 'LOCATIONS', locationId: locStr, combatId: ec.id });
        }
        if (!locIds.has(ec.entry.locationId)) {
            issues.push({ level: 'warn', text: `${at} 触发地点「${ec.entry.locationId}」在当前地图数据中不存在`, targetTab: 'LOCATIONS', combatId: ec.id });
        }
        // E8 的编辑器侧镜像：触发线必须严格高于胜利线，否则进场即胜利
        const successLine = doc.combats.globals.successLine;
        if (typeof successLine === 'number' && ec.entry.minPollution <= successLine) {
            issues.push({
                level: 'error',
                text: `${at} 触发侵蚀度 ${ec.entry.minPollution} 不高于胜利线 ${successLine} —— 进场那一瞬间就已满足胜利条件，会出现零回合战斗`,
                targetTab: 'LOCATIONS',
                locationId: locStr,
                combatId: ec.id,
            });
        }
        for (const block of ['onWin', 'onLoseSanity', 'onLoseTimeout', 'onRetreat'] as const) {
            const r = ec.rewards[block];
            if (!r) continue;
            if (r.nextEventId && !eventIds.has(r.nextEventId)) {
                issues.push({ level: 'error', text: `${at} 结算块 ${block} 指向了不存在的后续事件：${r.nextEventId}`, targetTab: 'LOCATIONS', locationId: locStr, combatId: ec.id });
            }
        }
    }

    // --- 事件选项挂载的战斗入口（EventChoice.startCombatId 的校验写入点）---
    for (const ev of doc.events) {
        ev.choices.forEach((c, i) => {
            const cid = c.startCombatId;
            if (typeof cid !== 'string' || !cid.trim()) return;
            if (!combatIds.has(cid)) {
                issues.push({
                    level: 'error',
                    text: `【${ev.title}】选项 ${i + 1} 挂载的战斗「${cid}」不存在于 combats.json —— 点了之后没有战斗可进`,
                    eventId: ev.id,
                    targetTab: 'EVENTS',
                });
            }
        });
    }

    // --- 月度考核跨文件引用检查 ---
    const evalPlanIds = new Set<string>();
    for (const plan of doc.evaluations?.plans ?? []) {
        const at = `【考核：${plan.title || plan.id}】`;
        if (!plan.id.trim()) issues.push({ level: 'error', text: `${at} 缺少方案 ID`, targetTab: 'EVALUATIONS', planId: plan.id });
        else if (evalPlanIds.has(plan.id)) issues.push({ level: 'error', text: `考核方案 ID 重复：${plan.id}`, targetTab: 'EVALUATIONS', planId: plan.id });
        evalPlanIds.add(plan.id);

        for (const cr of plan.criteria ?? []) {
            if (cr.type === 'CHAR_STAT' && cr.target && !charIds.has(cr.target as CharacterId)) {
                issues.push({ level: 'warn', text: `${at} 指标「${cr.label || cr.id}」引用的角色「${cr.target}」不存在`, targetTab: 'EVALUATIONS', planId: plan.id });
            }
            if (cr.type === 'EVENT_COMPLETED' && cr.eventId && !eventIds.has(cr.eventId)) {
                issues.push({ level: 'warn', text: `${at} 指标「${cr.label || cr.id}」引用的事件「${cr.eventId}」不存在`, targetTab: 'EVALUATIONS', planId: plan.id });
            }
        }
        for (const tier of plan.tiers ?? []) {
            if (tier.nextEventId && !eventIds.has(tier.nextEventId)) {
                issues.push({ level: 'error', text: `${at} 档位「${tier.label || tier.id}」指向了不存在的后续事件：${tier.nextEventId}`, targetTab: 'EVALUATIONS', planId: plan.id });
            }
            for (const ch of tier.changes ?? []) {
                if (ch.target !== 'PLAYER' && !charIds.has(ch.target as CharacterId)) {
                    issues.push({ level: 'warn', text: `${at} 档位「${tier.label || tier.id}」奖惩引用的角色「${ch.target}」不存在`, targetTab: 'EVALUATIONS', planId: plan.id });
                }
            }
        }
    }

    // --- 任务系统跨文件引用检查 ---
    const missionList = doc.missions?.missions ?? [];
    const missionIds = new Set<string>();
    for (const m of missionList) {
        const at = `【任务：${m.title || m.id}】`;
        if (!m.id.trim()) issues.push({ level: 'error', text: `${at} 缺少任务 ID`, targetTab: 'MISSIONS', missionId: m.id });
        else if (missionIds.has(m.id)) issues.push({ level: 'error', text: `任务 ID 重复：${m.id}`, targetTab: 'MISSIONS', missionId: m.id });
        missionIds.add(m.id);

        if (!m.title.trim()) issues.push({ level: 'error', text: `${at} 缺少任务标题`, targetTab: 'MISSIONS', missionId: m.id });
        if (!m.objectives || m.objectives.length === 0) {
            issues.push({ level: 'warn', text: `${at} 没有配置任何目标，玩家将无法在终端交付领奖`, targetTab: 'MISSIONS', missionId: m.id });
        }
        if (m.characterId && m.characterId !== CharacterId.NONE && !charIds.has(m.characterId)) {
            issues.push({ level: 'warn', text: `${at} 关联角色「${m.characterId}」不存在`, targetTab: 'MISSIONS', missionId: m.id });
        }
        if (m.triggerMode === 'AUTO') {
            const c = m.triggerConditions;
            const hasCond = !!c && (
                (c.stats?.length ?? 0) > 0 ||
                Object.keys(c.flags ?? {}).length > 0 ||
                c.minDay !== undefined ||
                c.locationId !== undefined ||
                (c.eventsCompleted?.length ?? 0) > 0
            );
            if (!hasCond) {
                issues.push({ level: 'warn', text: `${at} 为自动触发任务但未配置任何条件，开局将立即派发`, targetTab: 'MISSIONS', missionId: m.id });
            }
            for (const eid of c?.eventsCompleted ?? []) {
                if (!eventIds.has(eid)) issues.push({ level: 'error', text: `${at} 触发条件引用了不存在的事件：${eid}`, targetTab: 'MISSIONS', missionId: m.id });
            }
            if (c?.locationId && !locIds.has(c.locationId)) {
                issues.push({ level: 'warn', text: `${at} 触发条件引用的地点「${c.locationId}」不存在`, targetTab: 'MISSIONS', missionId: m.id });
            }
        }
        for (const obj of m.objectives ?? []) {
            if (!obj.label.trim()) issues.push({ level: 'warn', text: `${at} 存在未命名目标（${obj.id}）`, targetTab: 'MISSIONS', missionId: m.id });
            const oc = obj.conditions;
            if (oc?.locationId && !locIds.has(oc.locationId)) {
                issues.push({ level: 'warn', text: `${at} 目标「${obj.label || obj.id}」引用的地点「${oc.locationId}」不存在`, targetTab: 'MISSIONS', missionId: m.id });
            }
            for (const eid of oc?.eventsCompleted ?? []) {
                if (!eventIds.has(eid)) issues.push({ level: 'error', text: `${at} 目标「${obj.label || obj.id}」引用的事件「${eid}」不存在`, targetTab: 'MISSIONS', missionId: m.id });
            }
        }
        for (const [blockName, outcome] of [['完成奖励', m.rewards], ['过期后果', m.onExpire]] as const) {
            if (!outcome) continue;
            if (outcome.nextEventId && !eventIds.has(outcome.nextEventId)) {
                issues.push({ level: 'error', text: `${at} ${blockName}指向了不存在的后续事件：${outcome.nextEventId}`, targetTab: 'MISSIONS', missionId: m.id });
            }
            for (const ch of outcome.changes ?? []) {
                if (ch.target !== 'PLAYER' && !charIds.has(ch.target as CharacterId)) {
                    issues.push({ level: 'warn', text: `${at} ${blockName}引用的角色「${ch.target}」不存在`, targetTab: 'MISSIONS', missionId: m.id });
                }
            }
        }
    }

    for (const ev of doc.events) {
        ev.choices.forEach((c, i) => {
            const mid = c.acceptMissionId;
            if (typeof mid !== 'string' || !mid.trim()) return;
            if (!missionIds.has(mid)) {
                issues.push({
                    level: 'error',
                    text: `【${ev.title}】选项 ${i + 1} 派发的任务「${mid}」不存在于 missions.json`,
                    eventId: ev.id,
                    targetTab: 'EVENTS',
                });
            }
        });
    }

    return issues;
};

// ---------------------------------------------------------------
// 保存安全：基线快照 + 历史版本 + 完整备份
// ---------------------------------------------------------------
// 「保存到项目」是直接用 File System Access 覆盖磁盘上的源文件，
// 一旦误操作会把之前的内容冲掉。这里在本地留三道防线：
//   1. 基线 baseline —— 本次打开编辑器时项目文件的样子
//   2. 历史 history  —— 每次保存前的自动快照（可一键回滚）
//   3. 备份导出      —— 手动导出完整 .json，随便存哪都行
// ---------------------------------------------------------------

const HISTORY_KEY = 'WT_EDITOR_HISTORY_V1';
const BASELINE_KEY = 'WT_EDITOR_BASELINE_V1';
const HISTORY_MAX = 10;

export interface HistoryEntry { ts: number; doc: EditorDoc; }
export interface HistoryMeta {
    ts: number;
    events: number;
    characters: number;
    locations: number;
    /** 这次保存相对上一份快照改了什么；最老的一份没有可比对象，为 null */
    sincePrev: DocDiffDetail | null;
    /** 回滚到这一份，相对「当前编辑器内容」会发生什么 */
    vsCurrent: DocDiffDetail;
}

const readJSON = <T>(key: string): T | null => {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) as T : null;
    } catch { return null; }
};

/** 记录基线（每个编辑会话只记一次，代表「项目文件原本的样子」） */
export const setBaseline = (doc: EditorDoc): void => {
    try {
        if (!localStorage.getItem(BASELINE_KEY)) {
            localStorage.setItem(BASELINE_KEY, JSON.stringify({ ts: Date.now(), doc } as HistoryEntry));
        }
    } catch { /* 忽略配额错误 */ }
};

export const getBaseline = (): HistoryEntry | null => readJSON<HistoryEntry>(BASELINE_KEY);

/** 保存成功后把基线推进到最新，避免下次打开时 diff 全是无意义的旧差异 */
export const resetBaseline = (doc: EditorDoc): void => {
    try {
        localStorage.setItem(BASELINE_KEY, JSON.stringify({ ts: Date.now(), doc } as HistoryEntry));
    } catch { /* 忽略配额错误 */ }
};

// ---------------------------------------------------------------
// 安全锚点 ORIGIN —— 「最近一次与项目文件同步的版本」
//
// 与 baseline 的区别：
//   baseline 每次保存都会推进，用来算「这次保存会改掉什么」；
//   ORIGIN   只在「编辑器内容与磁盘上的项目文件完全一致」时才推进，
//            所以它是真正能救命的那条线：就算连着保存了好几次，
//            也永远有一个「回到开工前」的退路。
// ---------------------------------------------------------------

const ORIGIN_KEY = 'WT_EDITOR_ORIGIN_V1';

export const getOrigin = (): HistoryEntry | null => readJSON<HistoryEntry>(ORIGIN_KEY);

/** 打开编辑器时调用：没有草稿、或草稿与项目文件一致时才推进锚点 */
export const syncOrigin = (project: EditorDoc, draft: EditorDoc | null): void => {
    const inSync = !draft || JSON.stringify(draft) === JSON.stringify(project);
    if (!inSync) return;
    try {
        localStorage.setItem(ORIGIN_KEY, JSON.stringify({ ts: Date.now(), doc: project } as HistoryEntry));
    } catch { /* 忽略配额错误 */ }
};

/** 用户明确放弃全部改动时用新的项目状态重建锚点 */
export const resetOrigin = (doc: EditorDoc): void => {
    try {
        localStorage.setItem(ORIGIN_KEY, JSON.stringify({ ts: Date.now(), doc } as HistoryEntry));
    } catch { /* 忽略配额错误 */ }
};

/** 保存前调用：把当前 doc 压入历史；超出上限或配额不足时丢弃最旧的 */
export const pushHistory = (doc: EditorDoc): void => {
    const list = readJSON<HistoryEntry[]>(HISTORY_KEY) ?? [];
    // 与上一份完全相同就不重复记录（避免连续保存刷屏）
    const last = list[list.length - 1];
    if (last && JSON.stringify(last.doc) === JSON.stringify(doc)) return;

    list.push({ ts: Date.now(), doc });
    let trimmed = list.slice(-HISTORY_MAX);
    while (trimmed.length > 1) {
        try {
            localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
            return;
        } catch {
            trimmed = trimmed.slice(1); // 配额不足 → 丢最旧的再试
        }
    }
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed)); } catch { /* 放弃 */ }
};

/**
 * 历史列表。传入 current（当前编辑器内容）时会一并算出「回滚到每一份会发生什么」，
 * 这是回档时真正需要的信息——光看份数没法决定该不该回滚。
 */
export const listHistoryMeta = (current?: EditorDoc): HistoryMeta[] => {
    const list = readJSON<HistoryEntry[]>(HISTORY_KEY) ?? [];
    return list.map((h, i) => ({
        ts: h.ts,
        events: h.doc.events.length,
        characters: h.doc.characters.length,
        locations: h.doc.locations.length,
        sincePrev: i > 0 ? diffDocsDetail(list[i - 1].doc, h.doc) : null,
        vsCurrent: current ? diffDocsDetail(current, h.doc) : emptyDiffDetail(),
    })).reverse();
};

export const getHistoryDoc = (ts: number): EditorDoc | null => {
    const doc = (readJSON<HistoryEntry[]>(HISTORY_KEY) ?? []).find(h => h.ts === ts)?.doc ?? null;
    // 老快照里没有 calendar / combats，回滚后会立刻炸在 validateDoc 上
    return doc ? fillDoc(doc) : null;
};

// --- 差量预览：让用户看清这次保存会改掉什么 ---

export interface DocDiff { added: string[]; removed: string[]; changed: string[]; }

// ---------------------------------------------------------------
// 详细差异：给历史面板用
//
// diffDocs 只比 events 且只给 id，历史面板上没法看。这里改成
// 覆盖剧情 / 角色 / 地点 / 解锁四类，并且直接给出可读标题，
// 让用户一眼看清「这次保存动了什么」「回滚会发生什么」。
// ---------------------------------------------------------------

export interface DiffItem { id: string; label: string; }
export interface ListDiff { added: DiffItem[]; removed: DiffItem[]; changed: DiffItem[]; }
export interface DocDiffDetail {
    events: ListDiff;
    characters: ListDiff;
    locations: ListDiff;
    missions: ListDiff;
    unlocks: boolean;
    evaluations: boolean;
    total: number;
}

const diffList = <T extends { id: string }>(
    base: T[], next: T[], labelOf: (x: T) => string,
): ListDiff => {
    const bMap = new Map(base.map(x => [x.id, x]));
    const nMap = new Map(next.map(x => [x.id, x]));
    const added: DiffItem[] = [];
    const removed: DiffItem[] = [];
    const changed: DiffItem[] = [];
    nMap.forEach((x, id) => {
        const b = bMap.get(id);
        if (!b) added.push({ id, label: labelOf(x) });
        else if (JSON.stringify(b) !== JSON.stringify(x)) changed.push({ id, label: labelOf(x) });
    });
    bMap.forEach((x, id) => { if (!nMap.has(id)) removed.push({ id, label: labelOf(x) }); });
    return { added, removed, changed };
};

export const emptyDiffDetail = (): DocDiffDetail => {
    const z = (): ListDiff => ({ added: [], removed: [], changed: [] });
    return { events: z(), characters: z(), locations: z(), missions: z(), unlocks: false, evaluations: false, total: 0 };
};

export const diffDocsDetail = (base: EditorDoc, next: EditorDoc): DocDiffDetail => {
    const events = diffList(base.events, next.events, e => e.title || e.id);
    const characters = diffList(base.characters, next.characters, c => c.name || c.id);
    const locations = diffList(base.locations, next.locations, l => l.name || l.id);
    const missions = diffList(base.missions?.missions ?? [], next.missions?.missions ?? [], m => m.title || m.id);
    const unlocks = JSON.stringify(base.unlocks) !== JSON.stringify(next.unlocks);
    const evaluations = JSON.stringify(base.evaluations) !== JSON.stringify(next.evaluations);
    const total =
        events.added.length + events.removed.length + events.changed.length +
        characters.added.length + characters.removed.length + characters.changed.length +
        locations.added.length + locations.removed.length + locations.changed.length +
        missions.added.length + missions.removed.length + missions.changed.length +
        (unlocks ? 1 : 0) +
        (evaluations ? 1 : 0);
    return { events, characters, locations, missions, unlocks, evaluations, total };
};

export const diffDocs = (base: EditorDoc, next: EditorDoc): DocDiff => {
    const baseMap = new Map(base.events.map(e => [e.id, JSON.stringify(e)]));
    const nextMap = new Map(next.events.map(e => [e.id, JSON.stringify(e)]));
    const added: string[] = [];
    const removed: string[] = [];
    const changed: string[] = [];

    for (const id of nextMap.keys()) {
        if (!baseMap.has(id)) added.push(id);
        else if (baseMap.get(id) !== nextMap.get(id)) changed.push(id);
    }
    for (const id of baseMap.keys()) if (!nextMap.has(id)) removed.push(id);

    return { added, removed, changed };
};

// --- 完整备份导出 / 导入 ---

export const exportBackup = (doc: EditorDoc): void => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    downloadFile(`白塔剧情备份-${stamp}.json`, JSON.stringify({ v: 1, ts: Date.now(), doc }, null, 2));
};

export const importBackup = (text: string): EditorDoc | null => {
    try {
        const parsed = JSON.parse(text) as { doc?: unknown };
        const doc = parsed?.doc;
        if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
            console.error('[剧情备份] 导入失败：缺少有效的 doc 对象。');
            return null;
        }
        const required = ['events', 'characters', 'locations', 'unlocks', 'combats'] as const;
        const missing = required.filter(key => !Object.prototype.hasOwnProperty.call(doc, key));
        if (missing.length > 0) {
            console.error(`[剧情备份] 导入失败：缺少必填字段 ${missing.join('、')}。`);
            return null;
        }
        // calendar / combats 不进 required、改用内置快照兜底：
        // 『第 5 / 第 6 个数据文件之前』导出的老备份里根本没有这两个键，
        // 只把它们塞进 required 是没用的（老备份会直接被判「导入失败」），
        // 而不兜底的话 docToDataFiles → toJson(undefined) 会抛 TypeError，保存当场崩。
        return fillDoc(doc);
    } catch {
        return null;
    }
};

// ---------------------------------------------------------------
// 空模板
// ---------------------------------------------------------------

export const emptyEvent = (
    id: string,
    characterId: CharacterId = CharacterId.NONE,
    stage: StoryStage = '初识',
): GameEvent => ({
    id,
    title: '新剧情事件',
    characterId,
    narrative: '',
    choices: [{ text: '继续', effects: [], resultText: '' }],
    trigger: { type: 'THRESHOLD' },
    once: true,
    stage,
});

export const emptyConditions = (): EventConditions => ({});

/** 自动生成任务 ID：优先角色前缀，否则 MISSION_ */
export const generateMissionId = (missions: MissionDefinition[], characterId?: CharacterId): string => {
    const used = new Set(missions.map(m => m.id));
    const prefix = characterId && characterId !== CharacterId.NONE ? `MSN_${characterId}_` : 'MISSION_';
    let n = 1;
    let id = `${prefix}${String(n).padStart(2, '0')}`;
    while (used.has(id)) id = `${prefix}${String(++n).padStart(2, '0')}`;
    return id;
};

/** 新建一条任务定义模板 */
export const emptyMission = (
    id: string,
    opts?: {
        title?: string;
        category?: MissionCategory;
        characterId?: CharacterId;
        triggerMode?: MissionTriggerMode;
    },
): MissionDefinition => ({
    id,
    title: opts?.title ?? '新委托任务',
    category: opts?.category ?? (opts?.characterId && opts.characterId !== CharacterId.NONE ? 'CHARACTER' : 'SIDE'),
    sender: '白塔终端',
    characterId: opts?.characterId ?? CharacterId.NONE,
    description: '',
    enabled: true,
    triggerMode: opts?.triggerMode ?? 'STORY_ONLY',
    deadline: { mode: 'NONE' },
    objectives: [
        {
            id: 'OBJ_1',
            label: '完成目标条件',
            sticky: false,
            conditions: {},
        },
    ],
    rewards: {
        changes: [{ target: 'PLAYER', stat: 'merit', value: 10 }],
    },
});

export type { StatChange, EventChoice, CharacterClass, Affiliation, BindingStatus };
