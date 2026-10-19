// ============================================================
// content/validateContent.ts — 内容数据的结构体检（唯一校验层）
//
// 背景：内容数据已从「生成的 .ts 源码」改为「data/*.json 纯数据」。
// JSON 不可能写出类型错误，但代价是 TS 编译器不再检查数据内容，
// 所以结构校验统一收在这里，供两侧共用：
//
//   - 游戏侧：四个薄壳（events/characters/locations/progress.ts）
//     启动时调用 loadXxx()，坏数据打印红字并把会让引擎崩溃的条目剔除，
//     保证游戏永远能打开。
//   - 编辑器侧：保存前调用 validateContentDoc()，把问题列给用户。
//
// 职责边界：这里只查「结构对不对」（字段缺失、类型不对）。
// 「内容合不合理」（死链、孤儿、无限弹窗）由编辑器的 validateDoc 负责，
// 因为它需要跨文件引用表，且要给 UI 跳转信息。
// ============================================================

import type { GameEvent, Character, GameLocation, EventConditions } from '../types';
import { ACTION_SPECIALS } from '../types';
import type { ActionSpecial } from '../types';
import type { UnlockRule } from './progress';

export interface DataIssue {
    level: 'error' | 'warn';
    /** 出错位置，如 events[3] MEET_ZERO */
    at: string;
    text: string;
}

// --- 基础判断 ---

const isObj = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';

/** 行动 special 的取值守卫：值来自 JSON，必须运行时校验 */
const isActionSpecial = (v: unknown): v is ActionSpecial =>
    isStr(v) && (ACTION_SPECIALS as readonly string[]).includes(v);

const TRIGGER_TYPES = new Set(['ACTION', 'THRESHOLD', 'ENTER']);
const COMPARISONS = new Set(['gte', 'lte', 'gt', 'lt', 'eq']);
const STAGES = new Set(['初识', '试探', '羁绊', '亲密', '誓约']);

// ---------------------------------------------------------------
// 剧情事件
// ---------------------------------------------------------------

export function validateEvents(raw: unknown): DataIssue[] {
    if (!Array.isArray(raw)) return [{ level: 'error', at: 'events', text: '整体不是数组' }];
    const issues: DataIssue[] = [];
    raw.forEach((e, i) => {
        const at = `events[${i}]${isObj(e) && isStr(e.id) ? ' ' + e.id : ''}`;
        const err = (text: string) => issues.push({ level: 'error', at, text });
        const warn = (text: string) => issues.push({ level: 'warn', at, text });
        if (!isObj(e)) { err('条目不是对象'); return; }
        if (!isStr(e.id) || !e.id.trim()) err('缺少 id（必填，剧情引用全靠它）');
        if (!isStr(e.title) || !e.title.trim()) warn('缺少 title');
        if (!isStr(e.narrative)) warn('narrative 不是字符串');
        if (e.characterId !== undefined && !isStr(e.characterId)) err('characterId 不是字符串');
        if (!isObj(e.trigger) || !isStr(e.trigger.type) || !TRIGGER_TYPES.has(e.trigger.type)) {
            err('trigger.type 缺失或不是 ACTION/THRESHOLD/ENTER');
        } else {
            if (e.trigger.type === 'ACTION' && !isStr(e.trigger.actionId)) err('ACTION 触发器缺少 actionId');
            if (e.trigger.type === 'ENTER' && !isStr(e.trigger.locationId)) err('ENTER 触发器缺少 locationId');
        }
        if (!Array.isArray(e.choices) || e.choices.length === 0) {
            err('choices 为空或不是数组（玩家会卡在弹窗里）');
        } else {
            e.choices.forEach((c, j) => {
                const cat = `${at} 选项${j + 1}`;
                if (!isObj(c)) { issues.push({ level: 'error', at: cat, text: '选项不是对象' }); return; }
                if (!isStr(c.text) || !c.text.trim()) issues.push({ level: 'warn', at: cat, text: '选项文本为空' });
                if (c.nextEventId !== undefined && !isStr(c.nextEventId)) issues.push({ level: 'error', at: cat, text: 'nextEventId 不是字符串' });
                if (c.effects !== undefined && !Array.isArray(c.effects)) issues.push({ level: 'error', at: cat, text: 'effects 不是数组' });
                if (Array.isArray(c.effects)) {
                    c.effects.forEach((ef, k) => {
                        if (!isObj(ef) || !isStr(ef.target) || !isStr(ef.stat) || !isNum(ef.value)) {
                            issues.push({ level: 'error', at: `${cat} 效果${k + 1}`, text: 'effect 需要 {target, stat, value:number}' });
                        }
                    });
                }
            });
        }
        if (e.once !== undefined && !isBool(e.once)) warn('once 应为 true/false');
        if (e.stage !== undefined && (!isStr(e.stage) || !STAGES.has(e.stage))) warn(`stage「${String(e.stage)}」不在五个关系阶段内`);
        if (e.conditions !== undefined) validateConditions(e.conditions, `${at} conditions`, issues);
    });
    return issues;
}

/** 剔除会让引擎崩溃的条目，其余原样保留。返回值可直接当 GameEvent[] 用。 */
export function sanitizeEvents(raw: unknown): unknown[] {
    if (!Array.isArray(raw)) return [];
    return raw.filter((e): e is Record<string, unknown> =>
        isObj(e) && isStr(e.id) && !!e.id.trim() && Array.isArray(e.choices) && e.choices.length > 0
        && isObj(e.trigger) && isStr(e.trigger.type) && TRIGGER_TYPES.has(e.trigger.type));
}

// ---------------------------------------------------------------
// 角色档案
// ---------------------------------------------------------------

export function validateCharacters(raw: unknown): DataIssue[] {
    if (!Array.isArray(raw)) return [{ level: 'error', at: 'characters', text: '整体不是数组' }];
    const issues: DataIssue[] = [];
    raw.forEach((c, i) => {
        const at = `characters[${i}]${isObj(c) && isStr(c.id) ? ' ' + c.id : ''}`;
        const err = (text: string) => issues.push({ level: 'error', at, text });
        const warn = (text: string) => issues.push({ level: 'warn', at, text });
        if (!isObj(c)) { err('条目不是对象'); return; }
        if (!isStr(c.id) || !c.id.trim()) err('缺少 id');
        if (!isStr(c.name) || !c.name.trim()) err('缺少 name');
        if (!isObj(c.compatibility) || !isNum(c.compatibility.current)) {
            warn('compatibility 缺少数值（引擎读取 .current 时会出错，已按 0 兜底）');
        }
        for (const k of ['stability', 'shielding', 'pollution', 'resonance', 'obedience', 'paranoia', 'brutality', 'craving', 'sanity'] as const) {
            if (c[k] !== undefined && !isNum(c[k])) warn(`${k} 不是数字`);
        }
        if (c.currentLocationId !== undefined && !isStr(c.currentLocationId)) warn('currentLocationId 不是字符串');
    });
    return issues;
}

export function sanitizeCharacters(raw: unknown): unknown[] {
    if (!Array.isArray(raw)) return [];
    return raw
        .filter((c): c is Record<string, unknown> => isObj(c) && isStr(c.id) && !!c.id.trim() && isStr(c.name))
        .map(c => {
            // compatibility.current 是引擎必读的字段，坏了就兜底成 0，别让游戏崩
            if (!isObj(c.compatibility) || !isNum(c.compatibility.current)) {
                return { ...c, compatibility: { initial: 0, current: 0 } };
            }
            return c;
        });
}

// ---------------------------------------------------------------
// 地点与行动
// ---------------------------------------------------------------

export function validateLocations(raw: unknown): DataIssue[] {
    if (!Array.isArray(raw)) return [{ level: 'error', at: 'locations', text: '整体不是数组' }];
    const issues: DataIssue[] = [];
    raw.forEach((l, i) => {
        const at = `locations[${i}]${isObj(l) && isStr(l.id) ? ' ' + l.id : ''}`;
        const err = (text: string) => issues.push({ level: 'error', at, text });
        const warn = (text: string) => issues.push({ level: 'warn', at, text });
        if (!isObj(l)) { err('条目不是对象'); return; }
        if (!isStr(l.id) || !l.id.trim()) err('缺少 id');
        if (!isStr(l.name) || !l.name.trim()) err('缺少 name');
        if (!isStr(l.zone)) warn('缺少 zone（分区）');
        if (!Array.isArray(l.actions)) {
            err('actions 不是数组');
        } else {
            l.actions.forEach((a, j) => {
                const aat = `${at} 行动${j + 1}`;
                if (!isObj(a)) { issues.push({ level: 'error', at: aat, text: '行动不是对象' }); return; }
                if (!isStr(a.id) || !a.id.trim()) issues.push({ level: 'error', at: aat, text: '行动缺少 id（剧情 ACTION 触发器引用它）' });
                if (!isStr(a.label)) issues.push({ level: 'warn', at: aat, text: '行动缺少 label' });
                if (a.staminaCost !== undefined && !isNum(a.staminaCost)) issues.push({ level: 'warn', at: aat, text: 'staminaCost 不是数字' });
                if (a.condition !== undefined) validateConditions(a.condition, `${aat} condition`, issues);
                // special 是「数据先就位、引擎后实现」的标记：值不在白名单 → 降级为普通行动
                // （剔除该字段、行动本身保留），而不是把整条行动丢掉。
                if (a.special !== undefined && !isActionSpecial(a.special)) {
                    issues.push({ level: 'warn', at: aat, text: `special「${String(a.special)}」不在允许的取值内——已按普通行动处理（该字段被剔除）` });
                }
                if (a.cooldownHours !== undefined && !isNum(a.cooldownHours)) {
                    issues.push({ level: 'warn', at: aat, text: 'cooldownHours 不是数字——该字段被剔除' });
                }
            });
        }
    });
    return issues;
}

export function sanitizeLocations(raw: unknown): unknown[] {
    if (!Array.isArray(raw)) return [];
    return raw
        .filter((l): l is Record<string, unknown> => isObj(l) && isStr(l.id) && !!l.id.trim() && isStr(l.name))
        .map(l => {
            const actions = (Array.isArray(l.actions) ? l.actions : []).map(a => {
                // 只剔除「值非法」的那一个字段，行动本身与其余未建模字段一律保留
                // （这里绝不能按字段白名单重建对象，否则 JSON 里编辑器没有建模的
                //  字段会在保存时被静默抹掉）
                if (!isObj(a)) return a;
                if ((a.special === undefined || isActionSpecial(a.special))
                    && (a.cooldownHours === undefined || isNum(a.cooldownHours))) return a;
                const next: Record<string, unknown> = { ...a };
                if (a.special !== undefined && !isActionSpecial(a.special)) delete next.special;
                if (a.cooldownHours !== undefined && !isNum(a.cooldownHours)) delete next.cooldownHours;
                return next;
            });
            return { ...l, actions };
        });
}

// ---------------------------------------------------------------
// 解锁规则
// ---------------------------------------------------------------

export function validateUnlocks(raw: unknown): DataIssue[] {
    if (!isObj(raw)) return [{ level: 'error', at: 'unlocks', text: '整体不是对象' }];
    const issues: DataIssue[] = [];
    for (const section of ['characters', 'locations'] as const) {
        const map = raw[section];
        if (map === undefined) continue;
        if (!isObj(map)) { issues.push({ level: 'error', at: `unlocks.${section}`, text: '不是对象' }); continue; }
        for (const [id, rule] of Object.entries(map)) {
            const at = `unlocks.${section}.${id}`;
            if (!isObj(rule)) { issues.push({ level: 'error', at, text: '规则不是对象' }); continue; }
            if (!isObj(rule.conditions)) issues.push({ level: 'error', at, text: '缺少 conditions' });
            else validateConditions(rule.conditions, `${at}.conditions`, issues);
            if (!isStr(rule.hint)) issues.push({ level: 'warn', at, text: '缺少 hint 提示文案' });
        }
    }
    return issues;
}

// ---------------------------------------------------------------
// 条件块（事件 conditions / 行动 condition / 解锁 conditions 共用）
// ---------------------------------------------------------------

function validateConditions(raw: unknown, at: string, issues: DataIssue[]): void {
    if (!isObj(raw)) { issues.push({ level: 'error', at, text: '条件块不是对象' }); return; }
    const warn = (text: string) => issues.push({ level: 'warn', at, text });
    if (raw.stats !== undefined) {
        if (!Array.isArray(raw.stats)) warn('stats 不是数组');
        else raw.stats.forEach((s, i) => {
            const sat = `${at}.stats[${i}]`;
            if (!isObj(s) || !isStr(s.stat) || !isStr(s.comparison) || !isNum(s.value)) {
                issues.push({ level: 'error', at: sat, text: '需要 {stat, comparison, value:number}' });
            } else if (!COMPARISONS.has(s.comparison)) {
                issues.push({ level: 'error', at: sat, text: `comparison「${s.comparison}」只能是 gte/lte/gt/lt/eq` });
            }
        });
    }
    if (raw.flags !== undefined && !isObj(raw.flags)) warn('flags 不是对象');
    if (raw.minDay !== undefined && !isNum(raw.minDay)) warn('minDay 不是数字');
    if (raw.eventsCompleted !== undefined && !Array.isArray(raw.eventsCompleted)) warn('eventsCompleted 不是数组');
    if (raw.locationId !== undefined && !isStr(raw.locationId)) warn('locationId 不是字符串');
}

// ---------------------------------------------------------------
// 汇总入口
// ---------------------------------------------------------------

export interface ContentDocLike {
    events: unknown;
    characters: unknown;
    locations: unknown;
    unlocks: unknown;
}

/** 编辑器保存前的整体体检 */
export function validateContentDoc(doc: ContentDocLike): DataIssue[] {
    return [
        ...validateEvents(doc.events),
        ...validateCharacters(doc.characters),
        ...validateLocations(doc.locations),
        ...validateUnlocks(doc.unlocks),
    ];
}

export const countErrors = (issues: DataIssue[]): number => issues.filter(i => i.level === 'error').length;

/** 控制台汇报；没有问题时不输出任何内容 */
function reportIssues(file: string, issues: DataIssue[]): void {
    if (issues.length === 0) return;
    const errors = countErrors(issues);
    const head = `[内容数据] ${file} 有 ${errors} 个错误、${issues.length - errors} 个警告`;
    if (errors > 0) console.error(head); else console.warn(head);
    for (const i of issues.slice(0, 20)) {
        const line = `  [${i.level}] ${i.at}: ${i.text}`;
        if (i.level === 'error') console.error(line); else console.warn(line);
    }
    if (issues.length > 20) console.warn(`  ... 另有 ${issues.length - 20} 条`);
}

// ---------------------------------------------------------------
// 薄壳专用装载器：校验 + 汇报 + 剔除致命条目 + 类型标注
// ---------------------------------------------------------------

export function loadEvents(raw: unknown): GameEvent[] {
    reportIssues('events.json', validateEvents(raw));
    return sanitizeEvents(raw) as unknown as GameEvent[];
}

export function loadCharacters(raw: unknown): Character[] {
    reportIssues('characters.json', validateCharacters(raw));
    return sanitizeCharacters(raw) as unknown as Character[];
}

export function loadLocations(raw: unknown): GameLocation[] {
    reportIssues('locations.json', validateLocations(raw));
    return sanitizeLocations(raw) as unknown as GameLocation[];
}

export interface UnlocksData {
    characters: Partial<Record<string, UnlockRule>>;
    locations: Partial<Record<string, UnlockRule>>;
}

export function loadUnlocks(raw: unknown): UnlocksData {
    reportIssues('unlocks.json', validateUnlocks(raw));
    if (!isObj(raw)) return { characters: {}, locations: {} };
    return {
        characters: (isObj(raw.characters) ? raw.characters : {}) as UnlocksData['characters'],
        locations: (isObj(raw.locations) ? raw.locations : {}) as UnlocksData['locations'],
    };
}
