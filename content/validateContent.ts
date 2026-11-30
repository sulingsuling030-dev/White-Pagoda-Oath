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

import type { GameEvent, Character, GameLocation, EventConditions, CalendarData, CombatData, StatLabelsData, ChatsData, EvaluationsData, MissionsData } from '../types';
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
    missionIds?: Iterable<string>;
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
    const missionIds = refSet(refs?.missionIds);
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
                if (c.acceptMissionId !== undefined) {
                    if (!isStr(c.acceptMissionId) || !c.acceptMissionId.trim()) {
                        issues.push({ level: 'error', at: cat, text: 'acceptMissionId 必须是非空字符串' });
                    } else if (missionIds && !missionIds.has(c.acceptMissionId)) {
                        issues.push({ level: 'error', at: cat, text: `acceptMissionId「${c.acceptMissionId}」在 missions.json 里不存在` });
                    }
                }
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
// 月度考核（evaluations.json，第 9 个数据文件）
//
// 低耦合：考核规则、周期、档位与奖惩全部在数据层定义；
// 这里只保证结构合法（不会让引擎崩）、交叉引用提示 warn/error。
// ---------------------------------------------------------------

const EVAL_CRITERION_TYPES = new Set(['PLAYER_STAT', 'CHAR_STAT', 'GROUP_STAT', 'FLAG', 'EVENT_COMPLETED']);
const EVAL_AGGREGATES = new Set(['ALL', 'ANY', 'AVG', 'MAX', 'MIN', 'COUNT']);
const EVAL_SCHEDULE_MODES = new Set(['RECURRING', 'FIXED_DAYS']);

export interface EvaluationsRefs {
    characterIds?: Iterable<string>;
    eventIds?: Iterable<string>;
}

export function validateEvaluations(raw: unknown, refs?: EvaluationsRefs): DataIssue[] {
    if (!isObj(raw)) return [{ level: 'error', at: 'evaluations', text: '整体不是对象' }];
    const issues: DataIssue[] = [];
    const err = (at: string, text: string) => issues.push({ level: 'error', at, text });
    const warn = (at: string, text: string) => issues.push({ level: 'warn', at, text });

    const charIds = refSet(refs?.characterIds);
    const eventIds = refSet(refs?.eventIds);

    if (raw.enabled !== undefined && !isBool(raw.enabled)) {
        err('evaluations.enabled', 'enabled 必须是布尔值');
    }
    if (!Array.isArray(raw.plans)) {
        err('evaluations.plans', 'plans 不是数组');
        return issues;
    }

    const seenPlanIds = new Set<string>();
    raw.plans.forEach((plan, idx) => {
        const at = `evaluations.plans[${idx}]${isObj(plan) && isStr(plan.id) ? ' ' + plan.id : ''}`;
        if (!isObj(plan)) { err(at, '考核方案不是对象'); return; }
        if (!isStr(plan.id) || !plan.id.trim()) err(at, '缺少方案 id');
        else if (seenPlanIds.has(plan.id)) err(at, `方案 id「${plan.id}」重复`);
        else seenPlanIds.add(plan.id);

        if (!isStr(plan.title) || !plan.title.trim()) warn(at, '缺少 title（显示标题）');
        if (plan.description !== undefined && !isStr(plan.description)) warn(at, 'description 不是字符串');
        if (plan.enabled !== undefined && !isBool(plan.enabled)) err(`${at}.enabled`, 'enabled 必须是布尔值');

        // schedule
        const sched = plan.schedule;
        if (!isObj(sched)) {
            err(`${at}.schedule`, 'schedule 缺失或不是对象');
        } else {
            if (!isStr(sched.mode) || !EVAL_SCHEDULE_MODES.has(sched.mode)) {
                err(`${at}.schedule.mode`, 'mode 必须是 RECURRING 或 FIXED_DAYS');
            } else if (sched.mode === 'RECURRING') {
                if (!isNum(sched.intervalDays) || !Number.isInteger(sched.intervalDays) || sched.intervalDays < 1) {
                    err(`${at}.schedule.intervalDays`, '周期模式 intervalDays 必须是 >= 1 的整数');
                }
                if (!isNum(sched.startDay) || !Number.isInteger(sched.startDay) || sched.startDay < 1) {
                    err(`${at}.schedule.startDay`, '周期模式 startDay 必须是 >= 1 的整数');
                }
                if (sched.maxOccurrences !== undefined && (!isNum(sched.maxOccurrences) || !Number.isInteger(sched.maxOccurrences) || sched.maxOccurrences < 0)) {
                    err(`${at}.schedule.maxOccurrences`, 'maxOccurrences 必须是 >= 0 的整数');
                }
            } else if (sched.mode === 'FIXED_DAYS') {
                if (!Array.isArray(sched.days) || sched.days.length === 0) {
                    warn(`${at}.schedule.days`, '固定日期模式未配置任何触发天数（不会自动触发）');
                } else {
                    sched.days.forEach((d, di) => {
                        if (!isNum(d) || !Number.isInteger(d) || d < 1) {
                            err(`${at}.schedule.days[${di}]`, '触发天数必须是 >= 1 的整数');
                        }
                    });
                }
            }
            if (sched.remindDaysBefore !== undefined && (!isNum(sched.remindDaysBefore) || !Number.isInteger(sched.remindDaysBefore) || sched.remindDaysBefore < 0)) {
                err(`${at}.schedule.remindDaysBefore`, 'remindDaysBefore 必须是 >= 0 的整数');
            }
        }

        // criteria
        if (!Array.isArray(plan.criteria)) {
            err(`${at}.criteria`, 'criteria 不是数组');
        } else {
            const seenCrit = new Set<string>();
            plan.criteria.forEach((cr, ci) => {
                const cat = `${at}.criteria[${ci}]`;
                if (!isObj(cr)) { err(cat, '考核条目不是对象'); return; }
                if (!isStr(cr.id) || !cr.id.trim()) err(cat, '条目缺少 id');
                else if (seenCrit.has(cr.id)) err(cat, `条目 id「${cr.id}」重复`);
                else seenCrit.add(cr.id);

                if (!isStr(cr.label) || !cr.label.trim()) warn(cat, '条目缺少 label');
                if (!isStr(cr.type) || !EVAL_CRITERION_TYPES.has(cr.type)) {
                    err(`${cat}.type`, `type「${String(cr.type)}」无效`);
                    return;
                }
                if (cr.type === 'PLAYER_STAT' || cr.type === 'CHAR_STAT') {
                    if (cr.type === 'CHAR_STAT') {
                        if (!isStr(cr.target) || !cr.target.trim()) err(`${cat}.target`, 'CHAR_STAT 缺少角色 target');
                        else if (charIds && !charIds.has(cr.target)) warn(`${cat}.target`, `角色「${cr.target}」不存在于 characters.json`);
                    }
                    if (!isStr(cr.stat) || !cr.stat.trim()) err(`${cat}.stat`, '缺少数值字段 stat');
                    if (!isStr(cr.comparison) || !COMPARISONS.has(cr.comparison)) err(`${cat}.comparison`, 'comparison 必须是 gte/lte/gt/lt/eq');
                    if (!isNum(cr.value)) err(`${cat}.value`, 'value 必须是数字');
                } else if (cr.type === 'GROUP_STAT') {
                    const agg = cr.aggregate;
                    if (!isStr(agg) || !EVAL_AGGREGATES.has(agg)) err(`${cat}.aggregate`, 'aggregate 必须是 ALL/ANY/AVG/MAX/MIN/COUNT');
                    if (agg !== 'COUNT' && (!isStr(cr.stat) || !cr.stat.trim())) {
                        err(`${cat}.stat`, '群体聚合模式下缺少数值字段 stat');
                    }
                    if (!isStr(cr.comparison) || !COMPARISONS.has(cr.comparison)) err(`${cat}.comparison`, 'comparison 必须是 gte/lte/gt/lt/eq');
                    if (!isNum(cr.value)) err(`${cat}.value`, 'value 必须是数字');
                    if (cr.filter !== undefined && !isObj(cr.filter)) err(`${cat}.filter`, 'filter 必须是对象');
                } else if (cr.type === 'FLAG') {
                    if (!isStr(cr.flagName) || !cr.flagName.trim()) err(`${cat}.flagName`, 'FLAG 条目缺少 flagName');
                    if (cr.flagValue !== undefined && !isBool(cr.flagValue)) err(`${cat}.flagValue`, 'flagValue 必须是布尔值');
                } else if (cr.type === 'EVENT_COMPLETED') {
                    if (!isStr(cr.eventId) || !cr.eventId.trim()) err(`${cat}.eventId`, 'EVENT_COMPLETED 缺少 eventId');
                    else if (eventIds && !eventIds.has(cr.eventId)) warn(`${cat}.eventId`, `事件「${cr.eventId}」不存在于 events.json`);
                }
                if (cr.weight !== undefined && (!isNum(cr.weight) || cr.weight < 0)) err(`${cat}.weight`, 'weight 必须是 >= 0 的数字');
                if (cr.required !== undefined && !isBool(cr.required)) err(`${cat}.required`, 'required 必须是布尔值');
            });
        }

        // tiers
        if (!Array.isArray(plan.tiers) || plan.tiers.length === 0) {
            err(`${at}.tiers`, 'tiers 为空或不是数组（至少需要 1 个结算档位）');
        } else {
            const seenTier = new Set<string>();
            plan.tiers.forEach((tr, ti) => {
                const tat = `${at}.tiers[${ti}]`;
                if (!isObj(tr)) { err(tat, '结算档位不是对象'); return; }
                if (!isStr(tr.id) || !tr.id.trim()) err(tat, '档位缺少 id');
                else if (seenTier.has(tr.id)) err(tat, `档位 id「${tr.id}」重复`);
                else seenTier.add(tr.id);

                if (!isStr(tr.label) || !tr.label.trim()) warn(tat, '档位缺少 label');
                if (!isStr(tr.summary)) warn(tat, 'summary 不是字符串');
                if (tr.minScore !== undefined && !isNum(tr.minScore)) err(`${tat}.minScore`, 'minScore 必须是数字');
                if (tr.minPassed !== undefined && !isNum(tr.minPassed)) err(`${tat}.minPassed`, 'minPassed 必须是数字');
                if (tr.requireAllRequired !== undefined && !isBool(tr.requireAllRequired)) err(`${tat}.requireAllRequired`, 'requireAllRequired 必须是布尔值');
                if (tr.changes !== undefined) {
                    if (!Array.isArray(tr.changes)) err(`${tat}.changes`, 'changes 不是数组');
                    else tr.changes.forEach((ch, chi) => {
                        if (!isObj(ch) || !isStr(ch.target) || !isStr(ch.stat) || !isNum(ch.value)) {
                            err(`${tat}.changes[${chi}]`, 'change 需要 {target, stat, value:number}');
                        }
                    });
                }
                if (tr.setFlags !== undefined && !isObj(tr.setFlags)) err(`${tat}.setFlags`, 'setFlags 不是对象');
                if (tr.nextEventId !== undefined && tr.nextEventId !== null) {
                    if (!isStr(tr.nextEventId)) err(`${tat}.nextEventId`, 'nextEventId 必须是字符串或 null');
                    else if (tr.nextEventId.trim() && eventIds && !eventIds.has(tr.nextEventId)) {
                        err(`${tat}.nextEventId`, `nextEventId「${tr.nextEventId}」不存在于 events.json`);
                    }
                }
            });
        }
    });

    return issues;
}

export function sanitizeEvaluations(raw: unknown): unknown {
    if (!isObj(raw)) return { version: 1, enabled: false, plans: [] };
    const plansRaw = Array.isArray(raw.plans) ? raw.plans : [];
    const plans = plansRaw
        .filter((p): p is Record<string, unknown> => isObj(p) && isStr(p.id) && !!p.id.trim())
        .map(p => {
            const sched = isObj(p.schedule) ? p.schedule : { mode: 'RECURRING', intervalDays: 30, startDay: 30, remindDaysBefore: 3 };
            const criteria = Array.isArray(p.criteria)
                ? p.criteria.filter((c): c is Record<string, unknown> => isObj(c) && isStr(c.id) && isStr(c.type) && EVAL_CRITERION_TYPES.has(c.type))
                : [];
            const tiers = Array.isArray(p.tiers)
                ? p.tiers.filter((t): t is Record<string, unknown> => isObj(t) && isStr(t.id))
                : [];
            return {
                ...p,
                enabled: isBool(p.enabled) ? p.enabled : true,
                title: isStr(p.title) ? p.title : p.id,
                description: isStr(p.description) ? p.description : '',
                schedule: sched,
                criteria,
                tiers,
            };
        });
    return {
        ...raw,
        version: isNum(raw.version) ? raw.version : 1,
        enabled: isBool(raw.enabled) ? raw.enabled : true,
        plans,
    };
}

// ---------------------------------------------------------------
// 任务系统（missions.json，第 10 个数据文件）
// ---------------------------------------------------------------

const MISSION_CATEGORIES = new Set(['MAIN', 'CHARACTER', 'SIDE']);
const MISSION_TRIGGER_MODES = new Set(['STORY_ONLY', 'AUTO']);
const MISSION_DEADLINE_MODES = new Set(['NONE', 'DAYS_AFTER_ACCEPT', 'FIXED_DAY']);

export interface MissionsRefs {
    characterIds?: Iterable<string>;
    locationIds?: Iterable<string>;
    eventIds?: Iterable<string>;
}

const validateOutcomeBlock = (
    block: unknown,
    at: string,
    charIds: Set<string> | null,
    eventIds: Set<string> | null,
    issues: DataIssue[],
) => {
    if (!isObj(block)) {
        issues.push({ level: 'error', at, text: '结算块不是对象' });
        return;
    }
    if (block.changes !== undefined) {
        if (!Array.isArray(block.changes)) {
            issues.push({ level: 'error', at: `${at}.changes`, text: 'changes 不是数组' });
        } else {
            block.changes.forEach((ch, ci) => {
                if (!isObj(ch) || !isStr(ch.target) || !isStr(ch.stat) || !isNum(ch.value)) {
                    issues.push({ level: 'error', at: `${at}.changes[${ci}]`, text: 'change 需要 {target, stat, value:number}' });
                } else if (ch.target !== 'PLAYER' && charIds && !charIds.has(ch.target)) {
                    issues.push({ level: 'warn', at: `${at}.changes[${ci}]`, text: `目标角色「${ch.target}」不存在于 characters.json` });
                }
            });
        }
    }
    if (block.setFlags !== undefined && !isObj(block.setFlags)) {
        issues.push({ level: 'error', at: `${at}.setFlags`, text: 'setFlags 不是对象' });
    }
    if (block.nextEventId !== undefined && block.nextEventId !== null) {
        if (!isStr(block.nextEventId)) {
            issues.push({ level: 'error', at: `${at}.nextEventId`, text: 'nextEventId 必须是字符串或 null' });
        } else if (block.nextEventId.trim() && eventIds && !eventIds.has(block.nextEventId)) {
            issues.push({ level: 'error', at: `${at}.nextEventId`, text: `nextEventId「${block.nextEventId}」不存在于 events.json` });
        }
    }
    if (block.logText !== undefined && !isStr(block.logText)) {
        issues.push({ level: 'warn', at: `${at}.logText`, text: 'logText 不是字符串' });
    }
};

export function validateMissions(raw: unknown, refs?: MissionsRefs): DataIssue[] {
    if (!isObj(raw)) return [{ level: 'error', at: 'missions', text: '整体不是对象' }];
    const issues: DataIssue[] = [];
    const err = (at: string, text: string) => issues.push({ level: 'error', at, text });
    const warn = (at: string, text: string) => issues.push({ level: 'warn', at, text });

    const charIds = refSet(refs?.characterIds);
    const locIds = refSet(refs?.locationIds);
    const eventIds = refSet(refs?.eventIds);

    if (!Array.isArray(raw.missions)) {
        err('missions.missions', 'missions 不是数组');
        return issues;
    }

    const seenIds = new Set<string>();
    raw.missions.forEach((m, idx) => {
        const at = `missions.missions[${idx}]${isObj(m) && isStr(m.id) ? ' ' + m.id : ''}`;
        if (!isObj(m)) { err(at, '任务条目不是对象'); return; }
        if (!isStr(m.id) || !m.id.trim()) err(at, '缺少任务 id');
        else if (seenIds.has(m.id)) err(at, `任务 id「${m.id}」重复`);
        else seenIds.add(m.id);

        if (!isStr(m.title) || !m.title.trim()) warn(at, '缺少 title（任务标题）');
        if (m.category !== undefined && (!isStr(m.category) || !MISSION_CATEGORIES.has(m.category))) {
            err(`${at}.category`, 'category 必须是 MAIN / CHARACTER / SIDE');
        }
        if (m.sender !== undefined && !isStr(m.sender)) warn(`${at}.sender`, 'sender 不是字符串');
        if (m.characterId !== undefined && m.characterId !== 'NONE' && charIds && !charIds.has(String(m.characterId))) {
            warn(`${at}.characterId`, `关联角色「${String(m.characterId)}」不存在于 characters.json`);
        }
        if (m.description !== undefined && !isStr(m.description)) warn(`${at}.description`, 'description 不是字符串');
        if (m.enabled !== undefined && !isBool(m.enabled)) err(`${at}.enabled`, 'enabled 必须是布尔值');

        if (!isStr(m.triggerMode) || !MISSION_TRIGGER_MODES.has(m.triggerMode)) {
            err(`${at}.triggerMode`, 'triggerMode 必须是 STORY_ONLY 或 AUTO');
        }
        if (m.triggerConditions !== undefined) {
            validateConditions(m.triggerConditions, `${at}.triggerConditions`, issues);
        }

        const dl = m.deadline;
        if (!isObj(dl)) {
            err(`${at}.deadline`, 'deadline 缺失或不是对象');
        } else if (!isStr(dl.mode) || !MISSION_DEADLINE_MODES.has(dl.mode)) {
            err(`${at}.deadline.mode`, 'deadline.mode 必须是 NONE / DAYS_AFTER_ACCEPT / FIXED_DAY');
        } else if (dl.mode === 'DAYS_AFTER_ACCEPT') {
            if (!isNum(dl.days) || !Number.isInteger(dl.days) || dl.days < 0) {
                err(`${at}.deadline.days`, 'days 必须是 >= 0 的整数');
            }
        } else if (dl.mode === 'FIXED_DAY') {
            if (!isNum(dl.day) || !Number.isInteger(dl.day) || dl.day < 1) {
                err(`${at}.deadline.day`, 'day 必须是 >= 1 的整数');
            }
        }

        if (!Array.isArray(m.objectives) || m.objectives.length === 0) {
            err(`${at}.objectives`, 'objectives 至少需要 1 项任务目标');
        } else {
            const seenObjIds = new Set<string>();
            m.objectives.forEach((obj, oi) => {
                const oat = `${at}.objectives[${oi}]`;
                if (!isObj(obj)) { err(oat, '目标不是对象'); return; }
                if (!isStr(obj.id) || !obj.id.trim()) err(oat, '目标缺少 id');
                else if (seenObjIds.has(obj.id)) err(oat, `目标 id「${obj.id}」重复`);
                else seenObjIds.add(obj.id);
                if (!isStr(obj.label) || !obj.label.trim()) warn(oat, '目标缺少说明文案 label');
                if (obj.sticky !== undefined && !isBool(obj.sticky)) err(`${oat}.sticky`, 'sticky 必须是布尔值');
                if (!isObj(obj.conditions)) {
                    err(`${oat}.conditions`, '目标缺少 conditions 条件对象');
                } else {
                    validateConditions(obj.conditions, `${oat}.conditions`, issues);
                    if (isStr(obj.conditions.locationId) && locIds && !locIds.has(obj.conditions.locationId)) {
                        warn(`${oat}.conditions.locationId`, `地点「${obj.conditions.locationId}」不存在`);
                    }
                    if (Array.isArray(obj.conditions.eventsCompleted) && eventIds) {
                        obj.conditions.eventsCompleted.forEach((eid: unknown) => {
                            if (isStr(eid) && !eventIds.has(eid)) {
                                warn(`${oat}.conditions.eventsCompleted`, `事件「${eid}」不存在`);
                            }
                        });
                    }
                }
            });
        }

        if (m.rewards === undefined) {
            err(`${at}.rewards`, '缺少 rewards 奖励配置');
        } else {
            validateOutcomeBlock(m.rewards, `${at}.rewards`, charIds, eventIds, issues);
        }

        if (m.onExpire !== undefined) {
            validateOutcomeBlock(m.onExpire, `${at}.onExpire`, charIds, eventIds, issues);
        }
    });

    return issues;
}

export function sanitizeMissions(raw: unknown): unknown {
    if (!isObj(raw)) return { version: 1, missions: [] };
    const list = Array.isArray(raw.missions) ? raw.missions : [];
    const missions = list
        .filter((m): m is Record<string, unknown> => isObj(m) && isStr(m.id) && !!m.id.trim())
        .map(m => {
            const triggerMode = isStr(m.triggerMode) && MISSION_TRIGGER_MODES.has(m.triggerMode) ? m.triggerMode : 'STORY_ONLY';
            const dl = isObj(m.deadline) && isStr(m.deadline.mode) && MISSION_DEADLINE_MODES.has(m.deadline.mode)
                ? m.deadline
                : { mode: 'NONE' };
            const objectives = Array.isArray(m.objectives)
                ? m.objectives.filter((o): o is Record<string, unknown> => isObj(o) && isStr(o.id) && !!o.id.trim() && isObj(o.conditions))
                : [];
            return {
                ...m,
                title: isStr(m.title) ? m.title : m.id,
                category: isStr(m.category) && MISSION_CATEGORIES.has(m.category) ? m.category : 'SIDE',
                sender: isStr(m.sender) ? m.sender : '白塔系统',
                description: isStr(m.description) ? m.description : '',
                enabled: isBool(m.enabled) ? m.enabled : true,
                triggerMode,
                deadline: dl,
                objectives,
                rewards: isObj(m.rewards) ? m.rewards : {},
            };
        });
    return {
        ...raw,
        version: isNum(raw.version) ? raw.version : 1,
        missions,
    };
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
    /** 月度考核（第 9 个数据文件）。同批道理同上，必须与 EditorDoc.evaluations 一起加 */
    evaluations: unknown;
    /** 任务系统（第 10 个数据文件）。同批道理同上，必须与 EditorDoc.missions 一起加 */
    missions: unknown;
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

const eventIdsOf = (raw: unknown): string[] => {
    if (!Array.isArray(raw)) return [];
    return raw
        .filter((e): e is Record<string, unknown> => isObj(e))
        .map(e => (isStr(e['id']) ? e['id'] : ''))
        .filter(id => id !== '');
};

const locationIdsOf = (raw: unknown): string[] => {
    if (!Array.isArray(raw)) return [];
    return raw
        .filter((l): l is Record<string, unknown> => isObj(l))
        .map(l => (isStr(l['id']) ? l['id'] : ''))
        .filter(id => id !== '');
};

const missionIdsOf = (raw: unknown): string[] => {
    if (!isObj(raw) || !Array.isArray(raw['missions'])) return [];
    return raw['missions']
        .filter((m): m is Record<string, unknown> => isObj(m))
        .map(m => (isStr(m['id']) ? m['id'] : ''))
        .filter(id => id !== '');
};

export function validateContentDoc(doc: ContentDocLike, calendarRefs?: CalendarRefs): DataIssue[] {
    // 战斗入口横跨三个文件（events / locations / combats），死链检查必须由
    // 同时握有全部文件的一方把引用喂进去 —— 不传的话两个载体只做结构校验，
    // 「遭遇被删了但按钮还指着它」会静默溜过保存。
    const combatRefs: CombatRefs = {
        encounterIds: combatEncounterIds(doc.combats),
        missionIds: missionIdsOf(doc.missions),
    };
    const charIds = characterIdsOf(doc.characters);
    const evIds = eventIdsOf(doc.events);
    const locIds = locationIdsOf(doc.locations);
    return [
        ...validateEvents(doc.events, combatRefs),
        ...validateCharacters(doc.characters),
        ...validateLocations(doc.locations, combatRefs),
        ...validateUnlocks(doc.unlocks),
        ...validateCalendar(doc.calendar, calendarRefs),
        ...validateCombats(doc.combats),
        ...validateLabels(doc.labels),
        ...validateChats(doc.chats, { characterIds: charIds }),
        ...validateEvaluations(doc.evaluations, { characterIds: charIds, eventIds: evIds }),
        ...validateMissions(doc.missions, { characterIds: charIds, locationIds: locIds, eventIds: evIds }),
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

export function loadEvaluations(raw: unknown): EvaluationsData {
    reportIssues('evaluations.json', validateEvaluations(raw));
    return sanitizeEvaluations(raw) as unknown as EvaluationsData;
}

export function loadMissions(raw: unknown): MissionsData {
    reportIssues('missions.json', validateMissions(raw));
    return sanitizeMissions(raw) as unknown as MissionsData;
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
