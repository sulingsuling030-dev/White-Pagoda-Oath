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

import type { GameEvent, Character, GameLocation, EventConditions, CalendarData, CombatData, StatLabelsData, ChatsData, TideData } from '../types';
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

const TRIGGER_TYPES = new Set(['ACTION', 'THRESHOLD', 'ENTER', 'NONE']);
const COMPARISONS = new Set(['gte', 'lte', 'gt', 'lt', 'eq']);
const STAGES = new Set(['初识', '试探', '羁绊', '亲密', '誓约']);

// ---------------------------------------------------------------
// 剧情事件
// ---------------------------------------------------------------

/**
 * 战斗引用表：由调用方（编辑器 / 体检脚本）从 combats.json 派生。
 * 不传就只做结构校验 —— 与 CalendarRefs 同一套口径：
 * 校验函数只认识 id 集合，不认识 EditorDoc / 六个文件的形状。
 */
export interface CombatRefs {
    encounterIds?: Iterable<string>;
}

/** 读一个「挂载战斗的载体」上的 startCombatId；类型不对返回 null（由调用方报 error） */
const readCombatId = (holder: Record<string, unknown>): string | null => {
    const raw = holder.startCombatId;
    return isStr(raw) && raw.trim() !== '' ? raw : null;
};

/** 载体的战斗入口死链检查 —— 地点行动与事件选项共用同一份规则（方案 §3.1 / §3.3） */
const validateCombatLink = (
    holder: Record<string, unknown>,
    at: string,
    encounterIds: Set<string> | null,
    issues: DataIssue[],
): void => {
    if (holder.startCombatId === undefined) return;
    const cid = readCombatId(holder);
    if (cid === null) {
        issues.push({
            level: 'error', at,
            text: `startCombatId「${JSON.stringify(holder.startCombatId)}」不是非空字符串——该字段被剔除（删掉它即表示这条载体不挂战斗）`,
        });
        return;
    }
    if (encounterIds === null) return;
    if (!encounterIds.has(cid)) {
        issues.push({
            level: 'error', at,
            text: `startCombatId「${cid}」在 combats.json 里查不到——遭遇被删/改名后这里就成了死链，玩家点了会直接被弹回，必须先修好再保存`,
        });
    }
};

export function validateEvents(raw: unknown, refs?: CombatRefs): DataIssue[] {
    if (!Array.isArray(raw)) return [{ level: 'error', at: 'events', text: '整体不是数组' }];
    const encounterIds = refSet(refs?.encounterIds);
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
            err('trigger.type 缺失或不是 ACTION/THRESHOLD/ENTER/NONE');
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
                // 一次性战斗入口（EventChoice.startCombatId）：与地点行动共用同一份死链规则
                validateCombatLink(c, cat, encounterIds, issues);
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
        for (const k of ['shielding', 'pollution', 'paranoia', 'brutality', 'craving'] as const) {
            if (c[k] !== undefined && !isNum(c[k])) warn(`${k} 不是数字`);
        }
        if (c.currentLocationId !== undefined && !isStr(c.currentLocationId)) warn('currentLocationId 不是字符串');
    });
    return issues;
}

export function sanitizeCharacters(raw: unknown): unknown[] {
    if (!Array.isArray(raw)) return [];
    return raw
        .filter((c): c is Record<string, unknown> => isObj(c) && isStr(c.id) && !!c.id.trim() && isStr(c.name));
}

// ---------------------------------------------------------------
// 地点与行动
// ---------------------------------------------------------------

export function validateLocations(raw: unknown, refs?: CombatRefs): DataIssue[] {
    if (!Array.isArray(raw)) return [{ level: 'error', at: 'locations', text: '整体不是数组' }];
    const encounterIds = refSet(refs?.encounterIds);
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
                // 常驻战斗入口（LocationAction.startCombatId）：与事件选项共用同一份死链规则
                validateCombatLink(a, aat, encounterIds, issues);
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
// 历法与角色作息（calendar.json）
// ---------------------------------------------------------------
//
// 分档原则（与上面的文件一致）：
//   error = 不修就跑不了（结构不对、长度契约被破坏、日期越界、id 重复）
//   warn  = 内容还没配齐（引用了不存在的角色/地点/事件、weekday 越界）
//           → 只剔除「那一个字段」，规则本身保留，不整条消失。
//
// 注意：seasons 长度必须正好 4 —— 这是硬契约。seasonOf(day) 按 30 天一段取模，
// 长度变了会让所有已配好的节日/季节规则的日期整体漂移。

const isIntIn = (v: unknown, min: number, max: number): v is number =>
    typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** 引用表：由调用方（编辑器）从当前文档派生；不传就只做结构校验 */
export interface CalendarRefs {
    characterIds?: Iterable<string>;
    locationIds?: Iterable<string>;
    eventIds?: Iterable<string>;
}

const refSet = (it?: Iterable<string>): Set<string> | null =>
    it === undefined ? null : new Set(it);

export function validateCalendar(raw: unknown, refs?: CalendarRefs): DataIssue[] {
    const characterIds = refSet(refs?.characterIds);
    const locationIds = refSet(refs?.locationIds);
    const eventIds = refSet(refs?.eventIds);

    if (!isObj(raw)) return [{ level: 'error', at: 'calendar', text: '整体不是对象' }];
    const issues: DataIssue[] = [];
    const err = (at: string, text: string) => issues.push({ level: 'error', at, text });
    const warn = (at: string, text: string) => issues.push({ level: 'warn', at, text });

    // --- seasons ---
    const seasons = raw['seasons'];
    if (!Array.isArray(seasons)) {
        err('calendar.seasons', 'seasons 不是数组（季节表缺失会让季节类规则全部失效）');
    } else {
        if (seasons.length !== 4) {
            err('calendar.seasons', `seasons 长度必须是 4，现在是 ${seasons.length} —— 季节按「每 30 天一段」取模，长度变了所有已配日期都会漂移`);
        }
        const seen = new Set<string>();
        seasons.forEach((s, i) => {
            const at = `calendar.seasons[${i}]`;
            if (!isObj(s)) { err(at, '季节不是对象'); return; }
            if (!isStr(s.id) || !s.id.trim()) { err(at, '季节缺少 id'); return; }
            if (seen.has(s.id)) err(at, `季节 id「${s.id}」重复`);
            seen.add(s.id);
            if (!isStr(s.name) || !s.name.trim()) warn(at, `季节 ${s.id} 缺少 name`);
        });
    }
    const seasonIds = new Set(
        (Array.isArray(seasons) ? seasons : []).filter(isObj).map(s => String(s.id))
    );

    // --- festivals ---
    const festivals = raw['festivals'];
    if (festivals !== undefined && !Array.isArray(festivals)) {
        err('calendar.festivals', 'festivals 不是数组');
    } else if (Array.isArray(festivals)) {
        const seen = new Set<string>();
        festivals.forEach((f, i) => {
            const at = `calendar.festivals[${i}]`;
            if (!isObj(f)) { err(at, '节日不是对象'); return; }
            if (!isStr(f.id) || !f.id.trim()) { err(at, '节日缺少 id'); return; }
            if (seen.has(f.id)) err(at, `节日 id「${f.id}」重复`);
            seen.add(f.id);
            if (!isStr(f.name) || !f.name.trim()) warn(at, `节日 ${f.id} 缺少 name`);
            // 月长固定 30 天、一年 12 个月：越界的日期算不出来，属「跑不了」
            if (!isIntIn(f.month, 1, 12)) err(at, `节日 ${f.id} 的 month「${String(f.month)}」越界（应为 1-12）`);
            if (!isIntIn(f.day, 1, 30)) err(at, `节日 ${f.id} 的 day「${String(f.day)}」越界（应为 1-30）`);
            if (f.durationDays !== undefined && !isIntIn(f.durationDays, 1, 30)) {
                warn(at, `节日 ${f.id} 的 durationDays 不是 1-30 的整数，已按 1 天处理`);
            }
        });
    }
    const festivalIds = new Set(
        (Array.isArray(festivals) ? festivals : []).filter(isObj).map(f => String(f.id))
    );

    // --- schedules（按角色 id 索引）---
    const schedules = raw['schedules'];
    if (schedules !== undefined && !isObj(schedules)) {
        err('calendar.schedules', 'schedules 不是对象（应为「角色 id → 规则数组」）');
    } else if (isObj(schedules)) {
        for (const [charId, rules] of Object.entries(schedules)) {
            const at = `calendar.schedules.${charId}`;
            if (characterIds && !characterIds.has(charId)) {
                warn(at, `作息指向了不存在的角色「${charId}」（角色已删？这条作息永远不会生效）`);
            }
            if (!Array.isArray(rules)) { err(at, '规则不是数组'); continue; }
            rules.forEach((r, i) => {
                const rat = `${at}[${i}]`;
                if (!isObj(r)) { err(rat, '规则不是对象'); return; }
                const hasLoc = isStr(r.locationId) && !!r.locationId.trim();
                if (!hasLoc && r.absent !== true) {
                    err(rat, '规则既没有 locationId 也没有 absent:true —— 它说了「什么时候」却没说「他在哪 / 在不在」');
                }
                if (hasLoc && locationIds && !locationIds.has(String(r.locationId))) {
                    warn(rat, `地点「${String(r.locationId)}」不存在，这条规则会被忽略`);
                }
                const w = r.when;
                if (w === undefined) return;      // 不填 = 常驻命中
                if (!isObj(w)) { err(rat, 'when 不是对象'); return; }
                const wat = `${rat}.when`;
                if (w.fromHour !== undefined && !isIntIn(w.fromHour, 0, 24)) err(wat, `fromHour「${String(w.fromHour)}」越界（应为 0-24 的整数）`);
                if (w.toHour !== undefined && !isIntIn(w.toHour, 0, 24)) err(wat, `toHour「${String(w.toHour)}」越界（应为 0-24 的整数）`);
                if (Array.isArray(w.weekdays)) {
                    w.weekdays.forEach((d, k) => {
                        if (!isIntIn(d, 0, 6)) warn(`${wat}.weekdays[${k}]`, `曜日「${String(d)}」越界（应为 0-6），已剔除这一项`);
                    });
                } else if (w.weekdays !== undefined) {
                    warn(wat, 'weekdays 不是数组');
                }
                if (isStr(w.season) && seasonIds.size > 0 && !seasonIds.has(w.season)) {
                    warn(wat, `季节「${w.season}」不在 seasons 里，这个条件永远不会成立`);
                }
                if (isStr(w.festivalId) && festivalIds.size > 0 && !festivalIds.has(w.festivalId)) {
                    warn(wat, `节日「${w.festivalId}」不在 festivals 里，这个条件永远不会成立`);
                }
                if (Array.isArray(w.eventsCompleted)) {
                    w.eventsCompleted.forEach((ev, k) => {
                        if (!isStr(ev)) { warn(`${wat}.eventsCompleted[${k}]`, '事件 id 不是字符串'); return; }
                        if (eventIds && !eventIds.has(ev)) {
                            warn(`${wat}.eventsCompleted[${k}]`, `事件「${ev}」不存在，这个条件永远不会成立`);
                        }
                    });
                } else if (w.eventsCompleted !== undefined) {
                    warn(wat, 'eventsCompleted 不是数组');
                }
                if (w.flags !== undefined && !isObj(w.flags)) warn(wat, 'flags 不是对象');
                if (w.minDay !== undefined && !isNum(w.minDay)) warn(wat, 'minDay 不是数字');
            });
        }
    }
    return issues;
}

/** 剔除会让解析崩掉的条目；引用类问题只剔除「那一个字段」，规则本身保留 */
export function sanitizeCalendar(raw: unknown): unknown {
    if (!isObj(raw)) return { seasons: [], festivals: [], schedules: {} };

    const seasonsRaw = Array.isArray(raw['seasons']) ? raw['seasons'] : [];
    const seasons = seasonsRaw.filter((s): s is Record<string, unknown> =>
        isObj(s) && isStr(s.id) && !!s.id.trim() && isStr(s.name));
    // 长度不足 4 时补齐占位，避免 seasonOf() 取模拿到 undefined
    while (seasons.length < 4) {
        const i = seasons.length;
        seasons.push({ id: `SEASON_${i + 1}`, name: `未命名季节${i + 1}` });
    }

    const festivalsRaw = Array.isArray(raw['festivals']) ? raw['festivals'] : [];
    const festivals = festivalsRaw.filter((f): f is Record<string, unknown> =>
        isObj(f) && isStr(f.id) && !!f.id.trim()
        && isIntIn(f.month, 1, 12) && isIntIn(f.day, 1, 30));

    const schedulesRaw = isObj(raw['schedules']) ? raw['schedules'] : {};
    const schedules: Record<string, unknown> = {};
    for (const [charId, rules] of Object.entries(schedulesRaw)) {
        if (!Array.isArray(rules)) continue;
        schedules[charId] = rules.map((r) => {
            if (!isObj(r)) return r;
            const next: Record<string, unknown> = { ...r };
            if (!isStr(r.locationId) && r.absent !== true) return next; // 缺地点也缺 absent：留着等校验报错
            const w = r.when;
            if (!isObj(w)) return next;
            const nw: Record<string, unknown> = { ...w };
            if (nw.weekdays !== undefined) {
                if (!Array.isArray(nw.weekdays)) delete nw.weekdays;
                else {
                    const days = nw.weekdays.filter((d) => isIntIn(d, 0, 6));
                    if (days.length > 0) nw.weekdays = days; else delete nw.weekdays;
                }
            }
            if (nw.fromHour !== undefined && !isIntIn(nw.fromHour, 0, 24)) delete nw.fromHour;
            if (nw.toHour !== undefined && !isIntIn(nw.toHour, 0, 24)) delete nw.toHour;
            next.when = nw;
            return next;
        });
    }
    return { ...raw, seasons, festivals, schedules };
}

// ---------------------------------------------------------------
// 战斗（combats.json —— 第 6 个数据文件）
//
// 分工（别写错地方）：本文件只查「结构对不对」（字段缺失 / 类型不对 / 长度契约破坏 / 越界）。
//   ・跨文件引用（characterId → characters、locationId → locations、nextEventId → events、
//     flag ↔ events）由 editor/model.ts 的 validateDoc 查（它要给 UI 跳转信息）；
//   ・构建门禁（E 族：E6 胜利线 == tiers[0]、E8 触发线 > 胜利线…）由 scripts/check-content.mjs 查。
// ---------------------------------------------------------------

/**
 * globals 的 16 个键 —— 全部必填，缺一项直接报错，不做「缺了就用默认值」的静默兜底。
 * 17 → 16：v1.0 删掉 dailyCombatLimit（不要次数限制）。
 * 键数变化必须三处同批改：本清单 + check-content 的 COMBAT_GLOBAL_KEYS_LITERAL
 * + verify-combat 的 G 参数表，否则数据能过结构校验却被构建门禁判非法。
 */
const COMBAT_GLOBAL_KEYS = [
    'roundLimit', 'successLine',
    'sootheBase', 'empathyDiv', 'cravingDiv', 'shieldDiv', 'sootheMin',
    'pacifyShieldCut', 'pacifyBase', 'pacifyCravingDiv',
    'guardReduce', 'guardRecoverBase', 'guardRecoverShieldDiv',
    'damageBase', 'brutalityDiv', 'shieldingDamageScale',
] as const;

/** 允许小数的系数（倍率）；其余必须是整数 */
const COMBAT_GLOBAL_FLOATS = new Set(['guardReduce']);

/** 长度契约写死字面量：改了会让所有已配数值一起漂移 */
const COMBAT_TIER_COUNT = 4;
const COMBAT_TIER_MAX_TOP = 100;

/** 一个结算块的十个必填字段；四个块的字段完全一致 */
const COMBAT_REWARD_KEYS = [
    'pollutionDelta', 'craving', 'paranoia', 'brutality',
    'playerEmpathy', 'playerShielding', 'playerMerit',
    'setFlags', 'nextEventId', 'timeCost',
] as const;

const COMBAT_REWARD_BLOCKS = ['onWin', 'onLoseSanity', 'onLoseTimeout', 'onRetreat'] as const;

export function validateCombats(raw: unknown): DataIssue[] {
    if (!isObj(raw)) return [{ level: 'error', at: 'combats', text: '整体不是对象' }];
    const issues: DataIssue[] = [];
    const err = (at: string, text: string) => issues.push({ level: 'error', at, text });

    // --- version ---
    if (!isNum(raw['version'])) err('combats.version', 'version 不是数字（应为 1）');

    // --- globals（17 项，全部必填）---
    const globals = raw['globals'];
    if (!isObj(globals)) {
        err('combats.globals', 'globals 不是对象（17 个系数全部必填，没有缺省回退）');
    } else {
        for (const key of COMBAT_GLOBAL_KEYS) {
            const v = globals[key];
            const at = `combats.globals.${key}`;
            if (!isNum(v)) { err(at, `${key} 缺失或不是数字（17 个系数全部必填，缺了不用默认值兜底）`); continue; }
            if (!COMBAT_GLOBAL_FLOATS.has(key) && !Number.isInteger(v)) {
                err(at, `${key}「${String(v)}」必须是整数`);
            }
        }
    }

    // --- tiers（长度契约 = 4，末项上界 = 100）---
    const tiers = raw['tiers'];
    if (!Array.isArray(tiers)) {
        err('combats.tiers', 'tiers 不是数组（分档决定每回合回涨，缺失会让战斗无法推进）');
    } else {
        if (tiers.length !== COMBAT_TIER_COUNT) {
            err('combats.tiers', `tiers 长度必须是 ${COMBAT_TIER_COUNT}，现在是 ${tiers.length} —— 分档按「上界从小到大」查表，长度变了所有已配数值都会漂移`);
        }
        let prev = -Infinity;
        tiers.forEach((t, i) => {
            const at = `combats.tiers[${i}]`;
            if (!isObj(t)) { err(at, '分档不是对象'); return; }
            if (!isNum(t.maxPollution)) { err(at, 'maxPollution 缺失或不是数字'); return; }
            if (!isNum(t.regen)) err(at, 'regen 缺失或不是数字');
            if (!isStr(t.label) || !t.label.trim()) err(at, 'label 缺失或不是非空字符串');
            if (t.maxPollution <= prev) {
                err(at, `maxPollution「${String(t.maxPollution)}」必须严格大于上一档（${prev === -Infinity ? '无' : String(prev)}）—— 不递增的话查表会命中错误的回涨量`);
            }
            prev = t.maxPollution;
        });
        const last = tiers.filter(isObj).pop();
        if (last && last.maxPollution !== COMBAT_TIER_MAX_TOP) {
            err('combats.tiers', `最后一档的 maxPollution 必须是 ${COMBAT_TIER_MAX_TOP}（侵蚀度上限），现在是 ${String(last.maxPollution)}`);
        }
    }

    // --- encounters ---
    const encounters = raw['encounters'];
    if (encounters !== undefined && !Array.isArray(encounters)) {
        err('combats.encounters', 'encounters 不是数组');
    } else if (Array.isArray(encounters)) {
        const seen = new Set<string>();
        encounters.forEach((e, i) => {
            const at = `combats.encounters[${i}]${isObj(e) && isStr(e.id) ? ' ' + e.id : ''}`;
            if (!isObj(e)) { err(at, '条目不是对象'); return; }
            if (!isStr(e.id) || !e.id.trim()) err(at, '缺少 id（必填，事件选项引用全靠它）');
            else if (seen.has(e.id)) err(at, `id「${e.id}」重复（运行时只有第一条会被使用，其余成为死内容）`);
            else seen.add(e.id);
            if (!isStr(e.characterId) || !e.characterId.trim()) err(at, '缺少 characterId');
            if (!isStr(e.title) || !e.title.trim()) err(at, '缺少 title');
            if (!isStr(e.startNarrative)) err(at, 'startNarrative 不是字符串');

            // entry
            const entry = e.entry;
            if (!isObj(entry)) {
                err(`${at}.entry`, 'entry 不是对象（缺少入场门槛，这场将永远无法被触发）');
            } else {
                if (!isStr(entry.locationId) || !entry.locationId.trim()) err(`${at}.entry.locationId`, '缺少 locationId');
                if (!isNum(entry.minPollution)) err(`${at}.entry.minPollution`, 'minPollution 缺失或不是数字');
                if (!isNum(entry.minSanity)) err(`${at}.entry.minSanity`, 'minSanity 缺失或不是数字');

                // chance（随机战斗概率）：缺席 = 不参与随机，这是**唯一**表示安全地点的方式。
                // 所以 0 是非法值 —— 「概率 0」与「没挂战斗」是同一件事，两套表示法
                // 必然长出「配了但永远不触发」的静默失效。
                if (entry.chance !== undefined) {
                    const cAt = `${at}.entry.chance`;
                    const cv = entry.chance;
                    if (!isNum(cv)) {
                        err(cAt, `chance「${String(cv)}」不是有限数字——随机概率必须是 0–1 之间的小数`);
                    } else if (cv === 0) {
                        err(cAt, 'chance 为 0 是非法的：「概率 0」与「这个地点不挂战斗」表达同一件事，两套写法会静默变成另一个游戏。要让遭遇不参与随机，直接删掉 chance 字段');
                    } else if (cv < 0 || cv > 1) {
                        err(cAt, `chance「${cv}」必须在 0（不含）到 1 之间`);
                    }
                }
            }

            // rewards：四个块 × 十个字段，缺一即错
            const rewards = e.rewards;
            if (!isObj(rewards)) {
                err(`${at}.rewards`, 'rewards 不是对象（应为 onWin / onLoseSanity / onLoseTimeout / onRetreat 四块）');
            } else {
                for (const block of COMBAT_REWARD_BLOCKS) {
                    const b = rewards[block];
                    const bat = `${at}.rewards.${block}`;
                    if (!isObj(b)) { err(bat, `结算块 ${block} 缺失或不是对象`); continue; }
                    for (const key of COMBAT_REWARD_KEYS) {
                        const v = b[key];
                        if (key === 'setFlags') {
                            if (!isObj(v)) err(`${bat}.${key}`, 'setFlags 不是对象（键为 flag 名）');
                        } else if (key === 'nextEventId') {
                            if (v !== null && !isStr(v)) err(`${bat}.${key}`, 'nextEventId 必须是字符串或 null');
                        } else if (!isNum(v)) {
                            err(`${bat}.${key}`, `${key} 缺失或不是数字（十项全填，不做「缺了就不改」的缺省兜底）`);
                        }
                    }
                }
            }
        });
    }
    return issues;
}

/** 剔除会让解析崩掉的条目；引用类问题只剔除「那一个字段」，规则本身保留 */
export function sanitizeCombats(raw: unknown): unknown {
    if (!isObj(raw)) return { version: 1, globals: {}, tiers: [], encounters: [] };

    const tiersRaw = Array.isArray(raw['tiers']) ? raw['tiers'] : [];
    const tiers = tiersRaw.filter((t): t is Record<string, unknown> =>
        isObj(t) && isNum(t.maxPollution) && isNum(t.regen) && isStr(t.label));

    const encountersRaw = Array.isArray(raw['encounters']) ? raw['encounters'] : [];
    const encounters = encountersRaw
        .filter((e): e is Record<string, unknown> => isObj(e) && isStr(e.id) && !!e.id.trim())
        .map((e) => {
            const next: Record<string, unknown> = { ...e };
            if (next.entry !== undefined && !isObj(next.entry)) delete next.entry;
            if (next.rewards !== undefined && !isObj(next.rewards)) delete next.rewards;
            return next;
        });

    return { ...raw, tiers, encounters };
}

// ---------------------------------------------------------------
// 虫潮战（tides.json —— 第 9 个数据文件）
//
// 与 combats.json 完全独立的结构体检。error = 不修就跑不了/玩法被破坏；
// warn = 内容还没配齐（孤儿角色 id、区间外的建议值）。
// 五条硬校验（用户点名）：
//   ① bondTiers 每档只能有 minCraving/label/strengthScale 三字段，绝不含 obeyBonus
//   ② 五收益块 perSentinelChanges 均无 pollution 变化（侵蚀走结束值写回）
//   ③ tutorialOverrides 的键必须是非空角色 id 字符串（不绑 CharacterId 枚举）
//   ④ 阈值越界（disableThreshold / obeyOverride / pollutionOverride 等）报错
//   ⑤ 疏导窗口回合数须为整数 1–3，>3 报错（"回合不能太多"）
// ---------------------------------------------------------------

/** globals 的 14 个键，全部必填（base + 5 系数 + 2 阈值 + teamSize/roundLimit/lineInit/prepWindowDays + mastery 三键） */
const TIDE_GLOBAL_KEYS = [
    'base', 'kCraving', 'kEmpathy', 'kParanoia', 'kPollution',
    'tierObey', 'tierDiscount', 'teamSize', 'roundLimit', 'lineInit', 'prepWindowDays',
    'masteryOn', 'masteryW1', 'masteryW2',
] as const;

/** 允许小数的系数（倍率）；其余必须是整数 */
const TIDE_GLOBAL_FLOATS = new Set(['kCraving', 'kEmpathy', 'kParanoia', 'kPollution', 'masteryW1', 'masteryW2']);

const TIDE_COMMANDS = new Set(['STRIKE', 'GUARD', 'SOOTHE', 'RETREAT']);
const TIDE_DEFY_KINDS = new Set(['WASTE', 'SELF_POLLUTION', 'FRIENDLY_FIRE']);
const TIDE_PATTERNS = new Set(['BITE', 'MIST', 'SHRIEK']);
const TIDE_POSITIONS = new Set(['FRONT', 'MID', 'REAR']);
const TIDE_REWARD_BLOCKS = ['onWin', 'onLoseSanity', 'onLoseLine', 'onLoseTimeout', 'onRetreat'] as const;

/** 引用表：现存角色 id（派生自 characters.json），不传则跳过孤儿检查 */
export interface TideRefs {
    characterIds?: Iterable<string>;
}

/** 检查一个 changes 数组里有没有 pollution 项（侵蚀禁止走收益块） */
const hasPollutionChange = (changes: unknown): boolean =>
    Array.isArray(changes) && changes.some(c => isObj(c) && c['stat'] === 'pollution');

export function validateTides(raw: unknown, refs?: TideRefs): DataIssue[] {
    if (!isObj(raw)) return [{ level: 'error', at: 'tides', text: '整体不是对象' }];
    const issues: DataIssue[] = [];
    const err = (at: string, text: string) => issues.push({ level: 'error', at, text });
    const warn = (at: string, text: string) => issues.push({ level: 'warn', at, text });
    const charIds = refs?.characterIds ? new Set(refs.characterIds) : null;

    // --- version ---
    if (!isNum(raw['version'])) err('tides.version', 'version 不是数字（应为 1）');

    // --- globals（14 项，全部必填）---
    const globals = raw['globals'];
    if (!isObj(globals)) {
        err('tides.globals', 'globals 不是对象（14 个参数全部必填，没有缺省回退）');
    } else {
        for (const key of TIDE_GLOBAL_KEYS) {
            const v = globals[key];
            const at = `tides.globals.${key}`;
            if (key === 'masteryOn') {
                if (!isBool(v)) err(at, 'masteryOn 缺失或不是布尔值');
                continue;
            }
            if (!isNum(v)) { err(at, `${key} 缺失或不是数字`); continue; }
            if (!TIDE_GLOBAL_FLOATS.has(key) && !Number.isInteger(v)) err(at, `${key}「${String(v)}」必须是整数`);
        }
        // 三档阈值必须 依令 > 打折 > 0
        if (isNum(globals['tierObey']) && isNum(globals['tierDiscount'])
            && globals['tierObey'] <= globals['tierDiscount']) {
            err('tides.globals', `tierObey(${String(globals['tierObey'])}) 必须严格大于 tierDiscount(${String(globals['tierDiscount'])})`);
        }
    }

    // --- bondTiers：只三字段，无 obeyBonus；minCraving 严格递增 ---
    const bondTiers = raw['bondTiers'];
    if (!Array.isArray(bondTiers)) {
        err('tides.bondTiers', 'bondTiers 不是数组（羁绊分档表决定强度系数）');
    } else {
        if (bondTiers.length === 0) err('tides.bondTiers', 'bondTiers 为空（好感分档缺失，strengthOf 会读不到系数）');
        let prev = -Infinity;
        bondTiers.forEach((t, i) => {
            const at = `tides.bondTiers[${i}]`;
            if (!isObj(t)) { err(at, '分档不是对象'); return; }
            // 硬校验①：羁绊服从加成已删除，出现该字段即报错（防止旧模板/手改带回）
            if (Object.prototype.hasOwnProperty.call(t, 'obeyBonus')) {
                err(at, '出现了 obeyBonus 字段——羁绊服从加成已在第五轮拍板删除，本档只能有 minCraving/label/strengthScale');
            }
            if (!isNum(t['minCraving'])) { err(at, 'minCraving 缺失或不是数字'); return; }
            if (!isStr(t['label']) || !t['label'].trim()) err(at, 'label 缺失或不是非空字符串');
            // strengthScale 必须落合法数字（验收 §4.3 C1：禁 undefined/NaN）
            if (!isNum(t['strengthScale'])) err(at, `strengthScale「${String(t['strengthScale'])}」不是合法数字（禁 undefined/NaN）`);
            if (t['minCraving'] <= prev) err(at, `minCraving「${String(t['minCraving'])}」必须严格大于上一档（${prev === -Infinity ? '无' : String(prev)}）`);
            prev = t['minCraving'] as number;
        });
    }

    // --- defyBehaviors：键为 COMMAND_TIER，值为 {kind, changes, log} ---
    const defyBehaviors = raw['defyBehaviors'];
    if (!isObj(defyBehaviors)) {
        err('tides.defyBehaviors', 'defyBehaviors 不是对象（应为「指令_档 → 行为」表）');
    } else {
        for (const [key, b] of Object.entries(defyBehaviors)) {
            const at = `tides.defyBehaviors.${key}`;
            if (!/^(STRIKE|GUARD|SOOTHE|RETREAT)_(OBEY|DISCOUNT|DEFY)$/.test(key)) {
                warn(at, `键「${key}」不是「指令_档」格式（STRIKE_OBEY 等），引擎按该格式查表，这条可能永远读不到`);
            }
            if (!isObj(b)) { err(at, '行为不是对象'); continue; }
            if (!isStr(b['kind']) || !TIDE_DEFY_KINDS.has(b['kind'])) err(at, `kind「${String(b['kind'])}」不是 WASTE/SELF_POLLUTION/FRIENDLY_FIRE`);
            if (!Array.isArray(b['changes'])) err(at, 'changes 不是数组');
            if (!isStr(b['log'])) warn(at, 'log 不是字符串（抗命台词显示会为空）');
        }
    }

    // --- sootheRules：窗口回合整数 1–3（硬上限 3）---
    const sootheRules = raw['sootheRules'];
    if (!isObj(sootheRules)) {
        err('tides.sootheRules', 'sootheRules 不是对象（战场疏导规则表13缺失）');
    } else {
        const wr = sootheRules['sootheWindowRounds'];
        // 硬校验⑤：整数 1–3，>3 报错
        if (!isIntIn(wr, 1, 6)) {
            err('tides.sootheRules.sootheWindowRounds', `sootheWindowRounds「${String(wr)}」必须是 1–6 的整数（硬上限 6，v2.1 放宽）`);
        }
        if (!isNum(sootheRules['soothePerRound']) || sootheRules['soothePerRound']! <= 0) {
            err('tides.sootheRules.soothePerRound', 'soothePerRound 必须是正数（每回合降幅）');
        } else if (sootheRules['soothePerRound']! < 8 || sootheRules['soothePerRound']! > 15) {
            warn('tides.sootheRules.soothePerRound', `soothePerRound「${sootheRules['soothePerRound']}」不在建议区间 8–15`);
        }
        if (!isNum(sootheRules['sootheStaminaCost']) || sootheRules['sootheStaminaCost']! < 0) {
            err('tides.sootheRules.sootheStaminaCost', 'sootheStaminaCost 必须是非负数（疏导体力成本）');
        }
        if (!isNum(sootheRules['sootheObeyBonus']) || sootheRules['sootheObeyBonus']! < 0) {
            err('tides.sootheRules.sootheObeyBonus', 'sootheObeyBonus 必须是非负数（窗口期服从加成）');
        }
    }

    // --- pollutionRising：阈值 0–100 ---
    const pollutionRising = raw['pollutionRising'];
    if (!isObj(pollutionRising)) {
        err('tides.pollutionRising', 'pollutionRising 不是对象（侵蚀上升与失能阈值表14缺失）');
    } else {
        if (!isNum(pollutionRising['biteGain']) || pollutionRising['biteGain']! <= 0) {
            err('tides.pollutionRising.biteGain', 'biteGain 必须是正数（撕咬侵蚀增幅）');
        }
        if (!isNum(pollutionRising['mistGain']) || pollutionRising['mistGain']! <= 0) {
            err('tides.pollutionRising.mistGain', 'mistGain 必须是正数（侵蚀雾增幅）');
        }
        // 硬校验④：disableThreshold 越界报错
        const dt = pollutionRising['disableThreshold'];
        if (!isNum(dt) || dt < 0 || dt > 100) {
            err('tides.pollutionRising.disableThreshold', `disableThreshold「${String(dt)}」越界（应为 0–100）`);
        }
        if (!isNum(pollutionRising['pollutionMin']) || !isNum(pollutionRising['pollutionMax'])) {
            err('tides.pollutionRising', 'pollutionMin/pollutionMax 必须是数字（侵蚀上下限）');
        } else if (pollutionRising['pollutionMin']! >= pollutionRising['pollutionMax']!) {
            err('tides.pollutionRising', 'pollutionMin 必须小于 pollutionMax');
        }
    }

    // --- forms（表15）：三阵齐全，系数缺一报 error ---
    const forms = raw['forms'];
    if (!Array.isArray(forms)) {
        err('tides.forms', 'forms 不是数组（表15 战术阵系数缺失，两层指令无法结算）');
    } else {
        const FORM_KEYS = ['outputScale', 'outputRoleBonus', 'lineDamageScale', 'sanityScale', 'pollutionScale', 'defyDrag', 'defySanityScale', 'holdPollutionScale'];
        const seenForms = new Set<string>();
        forms.forEach((f, i) => {
            const fat = `tides.forms[${i}]`;
            if (!isObj(f)) { err(fat, '战术阵不是对象'); return; }
            if (!isStr(f['formId']) || !['ASSAULT', 'AEGIS', 'SKIRMISH'].includes(f['formId'])) {
                err(fat, `formId「${String(f['formId'])}」不是 ASSAULT/AEGIS/SKIRMISH`);
            } else if (seenForms.has(f['formId'])) {
                err(fat, `formId「${f['formId']}」重复`);
            } else seenForms.add(f['formId']);
            if (!isStr(f['name']) || !f['name'].trim()) err(fat, 'name 缺失（UI 阵按钮文案）');
            if (!isBool(f['tutorialUnlocked'])) err(fat, 'tutorialUnlocked 缺失或不是布尔值');
            for (const key of FORM_KEYS) {
                if (!isNum(f[key]) || f[key]! <= 0) err(`${fat}.${key}`, `${key} 缺失或不是正数（战术阵效果数据化，缺了引擎回缺省）`);
            }
        });
        for (const need of ['ASSAULT', 'AEGIS', 'SKIRMISH']) {
            if (!seenForms.has(need)) err('tides.forms', `缺少战术阵 ${need} 的系数行`);
        }
    }

    // --- roleThresholds（表15b）/ synergy（表16）：数值齐全 ---
    const ROLE_KEYS = ['outputRoleMinBrutality', 'guardRoleMaxPollution', 'guardRoleMaxParanoia', 'synergyMinCraving'];
    const roleThresholds = raw['roleThresholds'];
    if (!isObj(roleThresholds)) {
        err('tides.roleThresholds', 'roleThresholds 不是对象（表15b 定位阈值缺失）');
    } else {
        for (const key of ROLE_KEYS) {
            const v = roleThresholds[key];
            if (!isNum(v) || v! < 0 || v! > 100) err(`tides.roleThresholds.${key}`, `${key}「${String(v)}」缺失或越界（0–100）`);
        }
    }
    const SYNERGY_KEYS = ['pincerScale', 'pincerSynergyBonus', 'doubleSootheMaxTargets', 'rotatePollutionScale', 'steadyReduce', 'steadyGuardBonus', 'soloLineHit'];
    const synergy = raw['synergy'];
    if (!isObj(synergy)) {
        err('tides.synergy', 'synergy 不是对象（表16 协同战术配置缺失）');
    } else {
        for (const key of SYNERGY_KEYS) {
            const v = synergy[key];
            if (!isNum(v) || v! < 0) err(`tides.synergy.${key}`, `${key}「${String(v)}」缺失或为负数`);
        }
    }

    // --- hpConfig（表17）：口径枚举 + perUnit 正数 ---
    const hpConfig = raw['hpConfig'];
    if (!isObj(hpConfig)) {
        err('tides.hpConfig', 'hpConfig 不是对象（表17 总血条呈现配置缺失）');
    } else {
        if (!isStr(hpConfig['presentationMode']) || !['AGGREGATE', 'WAVE_LOCAL'].includes(hpConfig['presentationMode'])) {
            err('tides.hpConfig.presentationMode', `presentationMode「${String(hpConfig['presentationMode'])}」不是 AGGREGATE/WAVE_LOCAL`);
        }
        if (!isNum(hpConfig['perUnit']) || hpConfig['perUnit']! <= 0) {
            err('tides.hpConfig.perUnit', 'perUnit 必须是正数（剩余虫量折算分母）');
        }
        if (!isStr(hpConfig['waveBannerTemplate'])) err('tides.hpConfig.waveBannerTemplate', 'waveBannerTemplate 不是字符串');
    }

    // --- logConfig（表18）：两清单互斥 ---
    const logConfig = raw['logConfig'];
    if (!isObj(logConfig)) {
        err('tides.logConfig', 'logConfig 不是对象（表18 日志层级配置缺失）');
    } else {
        const logEvents = logConfig['logEvents'];
        const floatEvents = logConfig['floatEvents'];
        if (!Array.isArray(logEvents) || logEvents.some(e => !isStr(e) || !e.trim())) {
            err('tides.logConfig.logEvents', 'logEvents 必须是非空字符串数组');
        }
        if (!Array.isArray(floatEvents) || floatEvents.some(e => !isStr(e) || !e.trim())) {
            err('tides.logConfig.floatEvents', 'floatEvents 必须是非空字符串数组');
        }
        if (Array.isArray(logEvents) && Array.isArray(floatEvents)) {
            const dup = logEvents.filter(e => floatEvents.includes(e));
            if (dup.length) err('tides.logConfig', `同一事件同时出现在 logEvents 与 floatEvents（两清单互斥）：${dup.join(' / ')}`);
        }
        if (!isNum(logConfig['logLineMaxLength']) || logConfig['logLineMaxLength']! <= 0) {
            err('tides.logConfig.logLineMaxLength', 'logLineMaxLength 必须是正数');
        }
    }

    // --- tides[] ---
    const tides = raw['tides'];
    if (!Array.isArray(tides)) {
        err('tides.tides', 'tides 不是数组（每月虫潮配置列表）');
    } else {
        const seen = new Set<string>();
        const disableThreshold = isObj(pollutionRising) && isNum(pollutionRising['disableThreshold'])
            ? pollutionRising['disableThreshold'] as number : null;
        tides.forEach((tide, i) => {
            const at = `tides.tides[${i}]${isObj(tide) && isStr(tide['id']) ? ' ' + tide['id'] : ''}`;
            if (!isObj(tide)) { err(at, '条目不是对象'); return; }
            if (!isStr(tide['id']) || !tide['id'].trim()) err(at, '缺少 id');
            else if (seen.has(tide['id'])) err(at, `id「${tide['id']}」重复（运行时只有第一条会被使用）`);
            else seen.add(tide['id']);
            if (!isStr(tide['title']) || !tide['title'].trim()) warn(at, '缺少 title');
            for (const key of ['tutorial', 'isMain'] as const) {
                if (!isBool(tide[key])) err(`${at}.${key}`, `${key} 缺失或不是布尔值`);
            }
            if (!isNum(tide['minDay']) || tide['minDay']! < 1) err(`${at}.minDay`, 'minDay 必须是 ≥1 的数字');

            // strength：正数 + waveCount 与 waves[] 长度一致（warn）
            const strength = tide['strength'];
            if (!isObj(strength)) {
                err(`${at}.strength`, 'strength 不是对象');
            } else {
                for (const key of ['waveCount', 'durabilityPerWave', 'attackScale'] as const) {
                    if (!isNum(strength[key]) || strength[key]! <= 0) err(`${at}.strength.${key}`, `${key} 必须是正数`);
                }
            }
            // eligibility：三项数值
            const elig = tide['eligibility'];
            if (!isObj(elig)) {
                err(`${at}.eligibility`, 'eligibility 不是对象');
            } else {
                for (const key of ['minCraving', 'maxPollution', 'maxParanoia'] as const) {
                    if (!isNum(elig[key])) err(`${at}.eligibility.${key}`, `${key} 必须是数字`);
                }
            }

            // waves[]：pattern 合法
            const waves = tide['waves'];
            if (!Array.isArray(waves)) {
                err(`${at}.waves`, 'waves 不是数组');
            } else {
                if (isObj(strength) && isNum(strength['waveCount']) && waves.length !== strength['waveCount']) {
                    warn(`${at}.waves`, `waves 长度(${waves.length}) 与 strength.waveCount(${String(strength['waveCount'])}) 不一致`);
                }
                waves.forEach((w, j) => {
                    const wat = `${at}.waves[${j}]`;
                    if (!isObj(w)) { err(wat, '波次不是对象'); return; }
                    if (!isStr(w['pattern']) || !TIDE_PATTERNS.has(w['pattern'])) {
                        err(wat, `pattern「${String(w['pattern'])}」不是 BITE/MIST/SHRIEK`);
                    }
                    if (!isNum(w['durability'])) err(wat, 'durability 不是数字');
                });
            }

            // eligibilityOverrides / tutorialOverrides / perSentinelChanges：角色 id 字符串键 + 孤儿 warn
            const checkCharKeys = (map: unknown, label: string) => {
                if (!isObj(map)) { err(`${at}.${label}`, `${label} 不是对象（应为「角色 id → 配置」）`); return; }
                for (const [cid] of Object.entries(map)) {
                    if (!cid.trim()) err(`${at}.${label}`, '出现了空的角色 id 键');
                    if (charIds && !charIds.has(cid)) warn(`${at}.${label}.${cid}`, `角色「${cid}」在 characters.json 里不存在——这条配置是孤儿（角色被删时编辑器会级联清理）`);
                }
            };
            checkCharKeys(tide['eligibilityOverrides'], 'eligibilityOverrides');

            // 硬校验③：tutorialOverrides 按角色 id 字符串索引
            const to = tide['tutorialOverrides'];
            checkCharKeys(to, 'tutorialOverrides');
            if (isObj(to)) {
                for (const [cid, ov] of Object.entries(to)) {
                    const oat = `${at}.tutorialOverrides.${cid}`;
                    if (!isObj(ov)) { err(oat, '覆盖项不是对象'); continue; }
                    if (ov['forceCommand'] !== undefined && (!isStr(ov['forceCommand']) || !TIDE_COMMANDS.has(ov['forceCommand']))) {
                        err(oat, `forceCommand「${String(ov['forceCommand'])}」不是 STRIKE/GUARD/SOOTHE/RETREAT`);
                    }
                    // 硬校验④：obeyOverride / pollutionOverride 0–100
                    if (ov['obeyOverride'] !== undefined && (!isNum(ov['obeyOverride']) || ov['obeyOverride']! < 0 || ov['obeyOverride']! > 100)) {
                        err(oat, `obeyOverride「${String(ov['obeyOverride'])}」越界（应为 0–100）`);
                    }
                    if (ov['pollutionOverride'] !== undefined && (!isNum(ov['pollutionOverride']) || ov['pollutionOverride']! < 0 || ov['pollutionOverride']! > 100)) {
                        err(oat, `pollutionOverride「${String(ov['pollutionOverride'])}」越界（应为 0–100）`);
                    }
                    // 联动：疏导教学目标须 pollutionOverride ≥ disableThreshold（否则开局不失能，教学演不成）
                    if (ov['sootheTeachingTarget'] === true && isObj(pollutionRising)) {
                        if (!isNum(ov['pollutionOverride']) || (disableThreshold !== null && ov['pollutionOverride']! < disableThreshold)) {
                            err(oat, `标了 sootheTeachingTarget 但 pollutionOverride「${String(ov['pollutionOverride'])}」< disableThreshold(${String(disableThreshold)})——开局无法失能，疏导教学演不成`);
                        }
                    }
                }
            }

            // tutorialSetup（教程战专用参数块）
            if (tide['tutorial'] === true) {
                const ts = tide['tutorialSetup'];
                if (!isObj(ts)) {
                    err(`${at}.tutorialSetup`, 'tutorial=true 但缺少 tutorialSetup（固定上场名单/必胜/教学三档）');
                } else {
                    if (!Array.isArray(ts['forcedRoster']) || ts['forcedRoster'].length === 0) {
                        err(`${at}.tutorialSetup.forcedRoster`, 'forcedRoster 必须是非空的角色 id 数组');
                    } else if (ts['forcedRoster'].length !== (isObj(globals) && isNum(globals['teamSize']) ? globals['teamSize'] : 3)) {
                        warn(`${at}.tutorialSetup.forcedRoster`, `forcedRoster 长度(${ts['forcedRoster'].length}) 与 globals.teamSize 不一致`);
                    }
                    if (ts['guaranteedWin'] !== true) err(`${at}.tutorialSetup.guaranteedWin`, '教程战 guaranteedWin 必须为 true');
                    if (!isNum(ts['teachingTiers']) || ts['teachingTiers'] !== 3) err(`${at}.tutorialSetup.teachingTiers`, '教程战 teachingTiers 必须为 3');
                }
            }

            // tutorialSteps：渐进式教程步骤（v2.1 stepId 机器）
            const steps = tide['tutorialSteps'];
            if (Array.isArray(steps)) {
                steps.forEach((s, j) => {
                    if (!isObj(s)) { err(`${at}.tutorialSteps[${j}]`, '步骤不是对象'); return; }
                    if (s['stepId'] !== undefined) {
                        if (!isStr(s['stepId']) || !s['stepId'].trim()) {
                            err(`${at}.tutorialSteps[${j}].stepId`, 'stepId 出现了但不是非空字符串');
                            return;
                        }
                        const sat = `${at}.tutorialSteps[${j}]`;
                        if (!isStr(s['hint']) || !s['hint'].trim()) warn(sat, `步骤 ${s['stepId']} 缺提示文案`);
                        if (s['phase'] !== undefined && !['FORM', 'BATTLE', 'RESULT'].includes(s['phase'] as string)) {
                            err(sat, `phase「${String(s['phase'])}」不是 FORM/BATTLE/RESULT`);
                        }
                        if (s['expectedAction'] !== undefined && (!isStr(s['expectedAction']) || !(s['expectedAction'] as string).trim())) {
                            err(sat, 'expectedAction 出现了但不是非空字符串（步骤机的完成判定）');
                        }
                        if (s['phase'] === 'FORM' && isStr(s['expectedAction']) && /^(SELECT_FORM|SOOTHE|SYNERGY|ROUND_DONE):/.test(s['expectedAction'])) {
                            err(sat, `步骤 ${s['stepId']} phase=FORM 但 expectedAction 是战斗期动作`);
                        }
                        if (!isStr(s['correctiveHint']) || !(s['correctiveHint'] as string).trim()) {
                            warn(sat, `步骤 ${s['stepId']} 缺 correctiveHint（纠错提示；缺失时步骤机只能泛泛提示）`);
                        }
                    }
                });
            }

            // 硬校验②：五收益块 perSentinelChanges 均无 pollution
            const rewards = tide['rewards'];
            if (!isObj(rewards)) {
                err(`${at}.rewards`, 'rewards 不是对象（应为五结局块）');
            } else {
                for (const block of TIDE_REWARD_BLOCKS) {
                    const b = rewards[block];
                    const bat = `${at}.rewards.${block}`;
                    if (!isObj(b)) { err(bat, `结算块 ${block} 缺失或不是对象`); continue; }
                    const psc = b['perSentinelChanges'];
                    if (!isObj(psc)) { err(`${bat}.perSentinelChanges`, 'perSentinelChanges 不是对象（应为「角色 id → changes」）'); }
                    else {
                        for (const [cid, changes] of Object.entries(psc)) {
                            if (!cid.trim()) warn(`${bat}.perSentinelChanges`, '出现了空的角色 id 键');
                            if (charIds && !charIds.has(cid)) warn(`${bat}.perSentinelChanges.${cid}`, `角色「${cid}」不存在——这组 changes 是孤儿`);
                            if (hasPollutionChange(changes)) {
                                err(`${bat}.perSentinelChanges.${cid}`, '收益块不得含 pollution 变化——侵蚀走战斗结束值写回，收益块再±就是二次改写');
                            }
                        }
                    }
                    if (hasPollutionChange(b['playerChanges'])) {
                        err(`${bat}.playerChanges`, 'playerChanges 不得含 pollution 变化');
                    }
                    if (b['setFlags'] !== undefined && !isObj(b['setFlags'])) err(`${bat}.setFlags`, 'setFlags 不是对象');
                    if (b['nextEventId'] !== undefined && b['nextEventId'] !== null && !isStr(b['nextEventId'])) err(`${bat}.nextEventId`, 'nextEventId 必须是字符串或 null');
                    if (!isNum(b['timeCost'])) err(`${bat}.timeCost`, 'timeCost 不是数字');
                }
            }
        });
    }

    // --- sentinelMeta：角色 id 字符串键 + 站位枚举 + 孤儿 warn ---
    const sentinelMeta = raw['sentinelMeta'];
    if (!isObj(sentinelMeta)) {
        err('tides.sentinelMeta', 'sentinelMeta 不是对象（应为「角色 id → 站位元数据」）');
    } else {
        for (const [cid, meta] of Object.entries(sentinelMeta)) {
            const mat = `tides.sentinelMeta.${cid}`;
            if (charIds && !charIds.has(cid)) warn(mat, `角色「${cid}」不存在——这条编队元数据是孤儿`);
            if (!isObj(meta)) { err(mat, '元数据不是对象'); continue; }
            if (!isStr(meta['position']) || !TIDE_POSITIONS.has(meta['position'])) err(mat, `position「${String(meta['position'])}」不是 FRONT/MID/REAR`);
            if (!Array.isArray(meta['tags'])) err(mat, 'tags 不是数组');
            if (!isBool(meta['availableAtStart'])) err(mat, 'availableAtStart 不是布尔值');
        }
    }

    // --- labels：值为非空字符串 ---
    const labels = raw['labels'];
    if (labels !== undefined && !isObj(labels)) {
        err('tides.labels', 'labels 不是对象（应为「键 → 显示名」）');
    } else if (isObj(labels)) {
        for (const [k, v] of Object.entries(labels)) {
            if (!isStr(v) || !v.trim()) err(`tides.labels.${k}`, '显示名缺失或不是非空字符串');
        }
    }

    return issues;
}

/** 剔除会让解析崩掉的条目；其余字段原样保留（绝不按白名单重建对象，避免抹掉编辑器未建模的字段） */
export function sanitizeTides(raw: unknown): unknown {
    if (!isObj(raw)) {
        return {
            version: 1, globals: {}, bondTiers: [], defyBehaviors: {},
            sootheRules: {}, pollutionRising: {}, tides: [], sentinelMeta: {}, labels: {},
        };
    }

    const bondTiers = (Array.isArray(raw['bondTiers']) ? raw['bondTiers'] : [])
        .filter((t): t is Record<string, unknown> =>
            isObj(t) && isNum(t['minCraving']) && isStr(t['label']) && isNum(t['strengthScale']))
        // obeyBonus 字段若混入（旧模板/手改），剔除它——羁绊服从加成已删除
        .map(t => {
            if (!Object.prototype.hasOwnProperty.call(t, 'obeyBonus')) return t;
            const next = { ...t };
            delete next.obeyBonus;
            return next;
        });

    const tidesRaw = Array.isArray(raw['tides']) ? raw['tides'] : [];
    const tides = tidesRaw
        .filter((t): t is Record<string, unknown> => isObj(t) && isStr(t['id']) && !!t['id'].trim())
        .map(t => {
            const next: Record<string, unknown> = { ...t };
            for (const key of ['strength', 'eligibility', 'rewards', 'tutorialSetup'] as const) {
                if (next[key] !== undefined && !isObj(next[key])) delete next[key];
            }
            if (next['waves'] !== undefined && !Array.isArray(next['waves'])) next['waves'] = [];
            if (next['eligibilityOverrides'] !== undefined && !isObj(next['eligibilityOverrides'])) next['eligibilityOverrides'] = {};
            if (next['tutorialOverrides'] !== undefined && !isObj(next['tutorialOverrides'])) next['tutorialOverrides'] = {};
            return next;
        });

    return { ...raw, bondTiers, tides };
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
// 数值显示名（labels.json —— 第 7 个数据文件）
//
// 显示名是「没读者就是死内容」的典型：key 必须对应一个真实的数值字段，
// 多写一个谁都不认识的 key，用户会以为自己改名成功了，游戏里却毫无变化。
// 所以：值不是非空字符串 = error（坏数据）；key 不在白名单 = warn（没读者）。
// ---------------------------------------------------------------

/** 白名单写死字面量（与 types.ts 的 PlayerStats / Character 数值字段一一对应） */
const PLAYER_LABEL_KEYS = new Set(['stamina', 'sanity', 'empathy', 'shielding', 'merit', 'cleanliness', 'day']);
const CHAR_LABEL_KEYS = new Set(['craving', 'paranoia', 'pollution', 'brutality', 'shielding']);

export function validateLabels(raw: unknown): DataIssue[] {
    if (!isObj(raw)) return [{ level: 'error', at: 'labels', text: '整体不是对象' }];
    const issues: DataIssue[] = [];
    for (const [section, whitelist] of [['player', PLAYER_LABEL_KEYS], ['characters', CHAR_LABEL_KEYS]] as const) {
        const map = raw[section];
        if (!isObj(map)) {
            issues.push({ level: 'error', at: `labels.${section}`, text: '不是对象（应为「字段名 → 显示名」）' });
            continue;
        }
        for (const [k, v] of Object.entries(map)) {
            const at = `labels.${section}.${k}`;
            if (!isStr(v) || !v.trim()) {
                issues.push({ level: 'error', at, text: '显示名缺失或不是非空字符串——该条目被剔除（没填显示名就删掉这个键，回退为显示字段名）' });
                continue;
            }
            if (!whitelist.has(k)) {
                issues.push({ level: 'warn', at, text: `「${k}」不是已知的数值字段——这个显示名没有任何读者，改了游戏里也不会变（多半是写错了字段名）` });
            }
        }
    }
    return issues;
}

/** 剔除坏条目（值不是非空字符串的键）；未知键保留但校验会 warn（没读者） */
export function sanitizeLabels(raw: unknown): unknown {
    if (!isObj(raw)) return { version: 1, player: {}, characters: {} };
    const clean = (m: unknown): Record<string, string> => {
        if (!isObj(m)) return {};
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(m)) {
            if (isStr(v) && v.trim()) out[k] = v;
        }
        return out;
    };
    return { ...raw, player: clean(raw['player']), characters: clean(raw['characters']) };
}

// ---------------------------------------------------------------
// 通讯对话树（chats.json，第 8 个数据文件）
//
// 低耦合设计：树按「角色 id 字符串」挂，不认识 CharacterId 枚举。
// 角色被删 → 树变孤儿 = warn（游戏忽略，不炸）；角色没有树 = 合法（游戏显示「暂无对话」）。
// 真正的硬错误只有两类：结构坏（会让 UI 崩）、nextState 死链（玩家选完断线）。
// ---------------------------------------------------------------

export interface ChatsRefs {
    /** 现存角色 id 集合（从 characters.json 派生）。不传则跳过孤儿树检查 */
    characterIds?: Iterable<string>;
}

export function validateChats(raw: unknown, refs?: ChatsRefs): DataIssue[] {
    if (!isObj(raw)) return [{ level: 'error', at: 'chats', text: '整体不是对象' }];
    const trees = raw.chats;
    if (!isObj(trees)) {
        return [{ level: 'error', at: 'chats.chats', text: '不是对象（应为「角色id → 对话树」）' }];
    }
    const charIds = refs?.characterIds ? new Set(refs.characterIds) : null;
    const issues: DataIssue[] = [];
    for (const [cid, tree] of Object.entries(trees)) {
        const at = `chats.${cid}`;
        if (charIds && !charIds.has(cid)) {
            issues.push({ level: 'warn', at, text: `角色「${cid}」在 characters.json 里不存在——这棵树是孤儿，游戏会忽略它（角色被删时编辑器会级联清理，看到这条说明是手改的 JSON）` });
        }
        if (!isObj(tree)) { issues.push({ level: 'error', at, text: '对话树不是对象——整棵剔除' }); continue; }
        const stateNames = Object.keys(tree);
        if (stateNames.length === 0) { issues.push({ level: 'warn', at, text: '对话树是空的（没有任何状态）——游戏里等同没有树' }); continue; }
        if (!('initial' in tree)) {
            issues.push({ level: 'warn', at, text: '缺少 initial 状态——聊天入口固定从 initial 开始，缺了它玩家点进来会显示「暂无对话」。把入口节点命名为 initial 即可' });
        }
        for (const [state, node] of Object.entries(tree)) {
            const nat = `${at}.${state}`;
            if (!isObj(node)) { issues.push({ level: 'error', at: nat, text: '节点不是对象——被剔除' }); continue; }
            if (node.prompt !== undefined && !isStr(node.prompt)) {
                issues.push({ level: 'error', at: nat, text: 'prompt 不是字符串' });
            }
            if (!Array.isArray(node.options)) { issues.push({ level: 'error', at: nat, text: 'options 不是数组——节点被剔除' }); continue; }
            node.options.forEach((o, j) => {
                const oat = `${nat} 选项${j + 1}`;
                if (!isObj(o)) { issues.push({ level: 'error', at: oat, text: '选项不是对象——被剔除' }); return; }
                if (!isStr(o.text) || !o.text.trim()) issues.push({ level: 'error', at: oat, text: '玩家消息 text 缺失或为空——被剔除' });
                if (!isStr(o.reply) || !o.reply.trim()) issues.push({ level: 'error', at: oat, text: '角色回复 reply 缺失或为空——被剔除' });
                if (!isStr(o.nextState) || !o.nextState.trim()) {
                    issues.push({ level: 'error', at: oat, text: 'nextState 缺失或为空——被剔除' });
                } else if (!stateNames.includes(o.nextState)) {
                    issues.push({ level: 'error', at: oat, text: `nextState「${o.nextState}」在这棵树里不存在——玩家选完会断线（显示「连接已中断」），必须先修好再保存` });
                }
                if (o.changes !== undefined) {
                    if (!Array.isArray(o.changes)) {
                        issues.push({ level: 'error', at: oat, text: 'changes 不是数组' });
                    } else {
                        o.changes.forEach((ef, k) => {
                            if (!isObj(ef) || !isStr(ef.target) || !isStr(ef.stat) || !isNum(ef.value)) {
                                issues.push({ level: 'error', at: `${oat} 效果${k + 1}`, text: 'change 需要 {target, stat, value:number}' });
                            }
                        });
                    }
                }
            });
        }
    }
    return issues;
}

/** 剔除会让 UI 崩的条目（坏树 / 坏节点 / 字段不全的选项）；孤儿树保留（无害，校验层已 warn） */
export function sanitizeChats(raw: unknown): unknown {
    if (!isObj(raw) || !isObj(raw.chats)) return { version: 1, chats: {} };
    const outTrees: Record<string, unknown> = {};
    for (const [cid, tree] of Object.entries(raw.chats)) {
        if (!isObj(tree)) continue;
        const outNodes: Record<string, unknown> = {};
        for (const [state, node] of Object.entries(tree)) {
            if (!isObj(node) || !Array.isArray(node.options)) continue;
            const options = node.options.filter(o =>
                isObj(o) && isStr(o.text) && !!o.text.trim()
                && isStr(o.reply) && !!o.reply.trim()
                && isStr(o.nextState) && !!o.nextState.trim());
            outNodes[state] = { ...node, options };
        }
        outTrees[cid] = outNodes;
    }
    return { ...raw, chats: outTrees };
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
    calendar: unknown;
    /**
     * 战斗（第 6 个数据文件）。必须与 editor/model.ts 的 EditorDoc.combats 同批加：
     * 只加 EditorDoc 那边的话 tsc 不报错（传的是变量，不触发多余属性检查），
     * 而 combats.json 会永远不进结构校验 —— 零报错的静默失效。
     */
    combats: unknown;
    /**
     * 数值显示名（第 7 个数据文件）。与 combats 同批的道理：
     * 必须与 editor/model.ts 的 EditorDoc.labels 同批加，否则 labels.json
     * 永远不进结构校验 —— 零报错的静默失效。
     */
    labels: unknown;
    /** 通讯对话树（第 8 个数据文件）。同批道理同上，必须与 EditorDoc.chats 一起加 */
    chats: unknown;
    /**
     * 虫潮战（第 9 个数据文件）。必须与 editor/model.ts 的 EditorDoc.tides 同批：
     * 只加一边的话 tsc 不报错，而 tides.json 会永远不进结构校验 —— 零报错的静默失效。
     * 轮次 D：编辑器 projectDoc() 已补 tides 快照，EditorDoc.tides 同步收回必填。
     * validateTides(undefined) 仍会如实报「整体不是对象」，老草稿先过 fillDoc 即可。
     */
    tides: unknown;
}

/**
 * 编辑器保存前的整体体检。
 * calendarRefs 由调用方（编辑器）从当前文档派生 —— validateCalendar 只用得到
 * id 集合，不认识 EditorDoc 的形状，所以引用是否存在的活儿交给调用方喂进来。
 */
/** 从 combats 的原始文档里抽出遭遇 id 集合（文档可能还是半成品，所以按 raw 容错读） */
const combatEncounterIds = (raw: unknown): string[] => {
    if (!isObj(raw) || !Array.isArray(raw['encounters'])) return [];
    return raw['encounters']
        .filter((e): e is Record<string, unknown> => isObj(e))
        .map(e => (isStr(e['id']) ? e['id'] : ''))
        .filter(id => id !== '');
};

/** 从 characters 原始文档里抽出角色 id 集合（给 chats 的孤儿树检查喂引用；按 raw 容错读） */
const characterIdsOf = (raw: unknown): string[] => {
    if (!Array.isArray(raw)) return [];
    return raw
        .filter((c): c is Record<string, unknown> => isObj(c))
        .map(c => (isStr(c['id']) ? c['id'] : ''))
        .filter(id => id !== '');
};

export function validateContentDoc(doc: ContentDocLike, calendarRefs?: CalendarRefs): DataIssue[] {
    // 战斗入口横跨三个文件（events / locations / combats），死链检查必须由
    // 同时握有全部文件的一方把引用喂进去 —— 不传的话两个载体只做结构校验，
    // 「遭遇被删了但按钮还指着它」会静默溜过保存。
    const combatRefs: CombatRefs = { encounterIds: combatEncounterIds(doc.combats) };
    return [
        ...validateEvents(doc.events, combatRefs),
        ...validateCharacters(doc.characters),
        ...validateLocations(doc.locations, combatRefs),
        ...validateUnlocks(doc.unlocks),
        ...validateCalendar(doc.calendar, calendarRefs),
        ...validateCombats(doc.combats),
        ...validateLabels(doc.labels),
        ...validateChats(doc.chats, { characterIds: characterIdsOf(doc.characters) }),
        ...validateTides(doc.tides, { characterIds: characterIdsOf(doc.characters) }),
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

export function loadCalendar(raw: unknown): CalendarData {
    reportIssues('calendar.json', validateCalendar(raw));
    return sanitizeCalendar(raw) as unknown as CalendarData;
}

export function loadCombats(raw: unknown): CombatData {
    reportIssues('combats.json', validateCombats(raw));
    return sanitizeCombats(raw) as unknown as CombatData;
}

export function loadLabels(raw: unknown): StatLabelsData {
    reportIssues('labels.json', validateLabels(raw));
    return sanitizeLabels(raw) as unknown as StatLabelsData;
}

export function loadChats(raw: unknown): ChatsData {
    reportIssues('chats.json', validateChats(raw));
    return sanitizeChats(raw) as unknown as ChatsData;
}

export function loadTides(raw: unknown): TideData {
    reportIssues('tides.json', validateTides(raw));
    return sanitizeTides(raw) as unknown as TideData;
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
