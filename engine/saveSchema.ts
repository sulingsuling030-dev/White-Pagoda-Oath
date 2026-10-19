// ============================================================
// engine/saveSchema.ts — 存档信封格式 / 校验 / 老档合并
//
// 【为什么单独一个文件】
// 存档是唯一跨版本的数据：玩家手里的 .json 可能是三个月前导出的，
// 新版本加了角色、加了字段。规则必须放在一个既能被游戏引用、
// 又能被 node 直接 import 实跑的纯模块里（不 import React、不碰 DOM），
// 这样校验/合并逻辑才有自动化断言，而不是只能人工点。
//
// 【版本号递增规则】（重要，改之前先读）
//   SAVE_VERSION 只在 **GameState 字段结构变更** 时 +1：
//     加/删/改字段名、字段类型变了、语义变了（比如 characters 从数组变对象）。
//   **内容层的新增不 bump 版本号**：
//     新增角色 / 新增剧情 / 新增地点都属于内容层，走 reconcileCharacters
//     按 id 自动补齐即可，不需要动版本号。
//   bump 时必须同步更新 validateImportedSave 的兼容分支。
//
// 【三种可导入形态】
//   1. 新信封   { kind:'WT_SAVE', v, data, check }  —— 「导出存档」的产物
//   2. 裸 GameState —— 编辑器测试沙盒导出就是它（editor/sandbox.ts）
//   3. 旧 v1 数组 / { v:1, slots:[...] } —— 早期把 localStorage 整个倒出来的文件
// ============================================================

import type { GameState, Character, CharacterId } from '../types';

/** 当前存档结构版本（信封版本，不进 GameState） */
export const SAVE_VERSION = 2;

export const SAVE_STORAGE_KEY = 'WT_SAVES_V2';
export const SAVE_FILE_KIND = 'WT_SAVE';
export const SAVE_APP_NAME = '白塔誓约';
export const SAVE_SLOT_COUNT = 3;

// ---------------------------------------------------------------
// 稳定序列化 + 指纹
//
// canonicalJson 递归排序 key，保证「字段顺序不同但内容相同」的两份数据
// 得到同一个字符串 —— 磁盘文件和内置快照一个是 2 空格缩进、一个是压缩的，
// 不规范化就永远比不出「是否一致」。
//
// FNV-1a 32 位：约 12 行、零依赖、同步。
// 不用 crypto.subtle —— 它是异步 WebCrypto API，file:// 下行为不稳定，
// 而且会把纯函数变成 Promise，测试成本翻倍。
// ---------------------------------------------------------------

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);

export const canonicalJson = (v: unknown): string => {
    if (v === undefined) return 'null';
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
    const obj = v as Record<string, unknown>;
    const body = Object.keys(obj).sort()
        .map(k => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
        .join(',');
    return `{${body}}`;
};

/** FNV-1a 32 位哈希，返回 8 位十六进制 */
export const fnv1a32 = (input: string): string => {
    let h = 0x811c9dc5;
    for (let i = 0; i < input.length; i++) {
        h ^= input.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
        h = h >>> 0;
    }
    return (h >>> 0).toString(16).padStart(8, '0');
};

export const fingerprint = (s: string): string => fnv1a32(s);

/** 对一段 JSON 文本取指纹：先 parse 再规范化，坏 JSON 不抛异常 */
export const fingerprintOfJsonText = (text: string): { ok: true; fp: string } | { ok: false; reason: string } => {
    try {
        return { ok: true, fp: fingerprint(canonicalJson(JSON.parse(text))) };
    } catch (e) {
        return { ok: false, reason: (e as Error).message };
    }
};

// ---------------------------------------------------------------
// 存档槽位
// ---------------------------------------------------------------

export interface SaveSlotMeta {
    id: number;
    timestamp: number;
    summary: string;
    data: GameState;
}

/** localStorage 里存的信封（不再是裸数组） */
export interface SaveBank {
    v: number;
    slots: (SaveSlotMeta | null)[];
}

const emptySlots = (): (SaveSlotMeta | null)[] =>
    Array.from({ length: SAVE_SLOT_COUNT }, () => null);

const usableSlot = (raw: unknown): SaveSlotMeta | null => {
    if (!isPlainObject(raw)) return null;
    const data = raw['data'];
    if (!isPlainObject(data)) return null;
    if (!isPlainObject(data['player'])) return null;
    if (!isPlainObject(data['characters'])) return null;
    const s = raw as unknown as SaveSlotMeta;
    return {
        id: typeof s.id === 'number' ? s.id : 0,
        timestamp: typeof s.timestamp === 'number' ? s.timestamp : Date.now(),
        summary: typeof s.summary === 'string' ? s.summary : '',
        data: data as unknown as GameState,
    };
};

/**
 * 读 localStorage。三种形态都能读：
 *   裸数组（v1 老档）→ 自动迁移为信封，不丢档
 *   { v, slots }    → 正常信封
 *   其它 / 坏 JSON  → 空表（不抛异常）
 */
export const parseSaveBank = (raw: string | null): { slots: (SaveSlotMeta | null)[]; migrated: boolean } => {
    if (!raw) return { slots: emptySlots(), migrated: false };
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { return { slots: emptySlots(), migrated: false }; }

    if (Array.isArray(parsed)) {
        const slots = emptySlots();
        const n = Math.min(parsed.length, SAVE_SLOT_COUNT);
        for (let i = 0; i < n; i++) slots[i] = usableSlot(parsed[i]);
        return { slots, migrated: true };
    }
    if (isPlainObject(parsed) && Array.isArray(parsed['slots'])) {
        const slots = emptySlots();
        const list = parsed['slots'] as unknown[];
        const n = Math.min(list.length, SAVE_SLOT_COUNT);
        for (let i = 0; i < n; i++) slots[i] = usableSlot(list[i]);
        return { slots, migrated: false };
    }
    return { slots: emptySlots(), migrated: false };
};

export const serializeSaveBank = (slots: (SaveSlotMeta | null)[]): string =>
    JSON.stringify({ v: SAVE_VERSION, slots } satisfies SaveBank);

// ---------------------------------------------------------------
// 导出文件
// ---------------------------------------------------------------

export interface SaveFileEnvelope {
    kind: typeof SAVE_FILE_KIND;
    v: number;
    exportedAt: string;
    app: string;
    slotId: number | null;
    summary: string;
    playerName: string;
    day: number;
    data: GameState;
    /** FNV-1a(canonicalJson(data))：对手改过的存档只警告、不阻断 */
    check: string;
}

export const buildSaveFile = (slot: SaveSlotMeta, now = Date.now()): string => {
    const data = slot.data;
    const player = (data.player ?? {}) as Partial<GameState['player']>;
    const env: SaveFileEnvelope = {
        kind: SAVE_FILE_KIND,
        v: SAVE_VERSION,
        exportedAt: new Date(now).toISOString(),
        app: SAVE_APP_NAME,
        slotId: slot.id,
        summary: slot.summary,
        playerName: player.name ?? '',
        day: player.day ?? 0,
        data,
        check: fingerprint(canonicalJson(data)),
    };
    return JSON.stringify(env, null, 2);
};

// ---------------------------------------------------------------
// 导入校验
// ---------------------------------------------------------------

export type ImportedShape = 'envelope' | 'bare' | 'legacy-bank';

export type ImportResult =
    | { ok: true; data: GameState; shape: ImportedShape; checkMatched: boolean | null; warn: string[] }
    | { ok: false; reason: string; hard: boolean };

// 注意：本项目未开启 strict，布尔字面量判别式不会被收窄，
// 所以下面一律写 x.ok === false 而不是 !x.ok —— 后者 tsc 不认，
// 会报 Property reason does not exist。这是 fsStore 里已有约定的延伸。

/** 三种形态都落到这一步：确认它至少是个能用的 GameState */
const normalizeState = (data: unknown): { ok: true; data: GameState } | { ok: false; reason: string } => {
    if (!isPlainObject(data)) {
        return { ok: false, reason: '存档内容为空或不是对象（缺少玩家与角色数据）' };
    }
    if (!isPlainObject(data['player'])) {
        return { ok: false, reason: '存档缺少 player（玩家数据）字段，无法载入 —— 请确认选的是存档文件而不是剧情备份' };
    }
    if (!isPlainObject(data['characters'])) {
        return { ok: false, reason: '存档的 characters 字段不是角色表（应为按 id 索引的对象）' };
    }
    const normalized = { ...data } as unknown as GameState;
    if (!Array.isArray(normalized.logHistory)) normalized.logHistory = [];
    return { ok: true, data: normalized };
};

/** 从旧 v1「整份 localStorage」里挑最后一个还能用的槽位 */
const pickLegacySlot = (list: unknown[]): ImportResult => {
    for (let i = list.length - 1; i >= 0; i--) {
        const slot = usableSlot(list[i]);
        if (!slot) continue;
        const norm = normalizeState(slot.data);
        if (norm.ok === false) continue;
        return {
            ok: true, data: norm.data, shape: 'legacy-bank', checkMatched: null,
            warn: ['这是旧版存档格式（整份槽位表），已自动取最后一个可用槽位'],
        };
    }
    return { ok: false, hard: true, reason: '文件里没有任何可用的存档槽位（可能已全部损坏）' };
};

/**
 * 校验一个刚读进来的 JSON。
 *
 * 版本策略：
 *   v > SAVE_VERSION → 硬阻断（未来的存档，当前版本读不懂，读出来是坏数据）
 *   v < SAVE_VERSION / 裸 GameState / 旧数组 → 兼容合并，不阻断
 */
export const validateImportedSave = (parsed: unknown): ImportResult => {
    if (parsed === null || typeof parsed !== 'object') {
        return { ok: false, hard: true, reason: '文件内容不是有效的 JSON 对象（可能选错了文件，或文件已损坏）' };
    }
    if (Array.isArray(parsed)) return pickLegacySlot(parsed);

    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj['slots'])) return pickLegacySlot(obj['slots'] as unknown[]);

    if (obj['kind'] === SAVE_FILE_KIND) {
        // 信封是「带版本号的导出协议」：kind 对上但 v 缺失/非数字 = 文件构造损坏，
        // 硬拒（QA TC-17）。绝不按 v0 兼容载入——那等于把「坏文件」当「老文件」处理，
        // 文案也不能提 v0（会让人以为存在 v0 这个历史版本）。
        // 注意别误伤另两种合法形态：裸 GameState（无 kind）和旧 v1 槽位数组在前面已分流。
        if (typeof obj['v'] !== 'number' || !Number.isFinite(obj['v'])) {
            return {
                ok: false, hard: true,
                reason: '存档文件缺少版本号（导出文件应为 { kind:"WT_SAVE", v, data } 格式）—— 文件可能被截断或损坏，无法载入',
            };
        }
        const v = obj['v'];
        if (v > SAVE_VERSION) {
            return {
                ok: false, hard: true,
                reason: `存档来自更新版本（文件 v${v} > 当前 v${SAVE_VERSION}），请先更新游戏再载入`,
            };
        }
        const norm = normalizeState(obj['data']);
        if (norm.ok === false) return { ok: false, hard: true, reason: norm.reason };

        const warn: string[] = [];
        let checkMatched: boolean | null = null;
        if (typeof obj['check'] === 'string' && obj['check']) {
            checkMatched = fingerprint(canonicalJson(norm.data)) === String(obj['check']);
            if (!checkMatched) warn.push('校验值不匹配（可能被手改过），已按内容导入');
        }
        if (v !== SAVE_VERSION) warn.push(`存档版本为 v${v}，已按 v${SAVE_VERSION} 的兼容方式载入`);
        return { ok: true, data: norm.data, shape: 'envelope', checkMatched, warn };
    }

    // 裸 GameState（编辑器「测试沙盒」导出的就是这种）
    const bare = normalizeState(obj);
    if (bare.ok === false) return { ok: false, hard: true, reason: bare.reason };
    return {
        ok: true, data: bare.data, shape: 'bare', checkMatched: null,
        warn: ['这是裸 GameState（编辑器沙盒导出格式），已直接载入'],
    };
};

// ---------------------------------------------------------------
// 老档合并：新版本加了角色，读老档不能把新角色抹掉
//
// characters 是 Record<CharacterId, Character>，不是数组 ——
// 必须按 key 合并，不能 concat。
// ---------------------------------------------------------------

export interface ReconcileResult {
    merged: Record<CharacterId, Character>;
    /** 基准有、老档缺 → 本次补齐的角色 id */
    addedIds: string[];
    /** 老档有、基准没有（角色已下线）→ 保留不删 */
    extraIds: string[];
}

export const reconcileCharacters = (
    base: Record<CharacterId, Character>,
    saved: unknown,
): ReconcileResult => {
    const savedObj: Record<string, unknown> | null = isPlainObject(saved) ? saved : null;
    const merged = {} as Record<CharacterId, Character>;
    const addedIds: string[] = [];
    const extraIds: string[] = [];

    for (const key of Object.keys(base) as CharacterId[]) {
        const baseChar = base[key];
        const savedChar = savedObj ? savedObj[key as string] : undefined;
        if (isPlainObject(savedChar)) {
            // 逐字段浅合并：新字段有缺省、旧数值不丢
            merged[key] = { ...baseChar, ...(savedChar as unknown as Character) };
        } else {
            merged[key] = baseChar;
            addedIds.push(key as string);
        }
    }

    if (savedObj) {
        for (const key of Object.keys(savedObj)) {
            if (Object.prototype.hasOwnProperty.call(base, key)) continue;
            extraIds.push(key);
            merged[key as CharacterId] = savedObj[key] as unknown as Character;
        }
    }

    return { merged, addedIds, extraIds };
};
