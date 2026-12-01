// ============================================================
// editor/editorHelpers.ts — 编辑器纯逻辑辅助工具
//
// 从大型 UI 组件抽离可单测逻辑：
//   - 列表项上移 / 下移 / 选项深拷贝
//   - 条件摘要（折叠状态下显示人话概要）
//   - 剧情上游引用反查（哪条剧情选项 / 任务 / 战斗指向本事件）
//   - 剧情列表多维筛选 & 关联任务事件收集
//   - 全局快捷搜索索引（Ctrl+K）
// ============================================================

import {
    Character,
    CombatData,
    EventChoice,
    EventConditions,
    GameEvent,
    GameLocation,
    LocationId,
    MissionsData,
    StoryStage,
} from '../types';
import { EvaluationsData } from '../types';

export interface MinimalEditorDocForSearch {
    events: readonly GameEvent[];
    missions?: MissionsData;
    characters: readonly Character[];
    locations: readonly GameLocation[];
    combats?: CombatData;
    evaluations?: EvaluationsData;
}

/** 将数组中的某一项上移 (-1) 或下移 (+1)，越界时返回原数组拷贝 */
export const moveItem = <T>(list: readonly T[], index: number, delta: -1 | 1): T[] => {
    const target = index + delta;
    if (index < 0 || index >= list.length || target < 0 || target >= list.length) {
        return [...list];
    }
    const next = [...list];
    const [picked] = next.splice(index, 1);
    next.splice(target, 0, picked);
    return next;
};

/** 深拷贝单条剧情选项，避免 effects / setFlags 引用共享 */
export const duplicateChoice = (choice: EventChoice): EventChoice =>
    JSON.parse(JSON.stringify(choice)) as EventChoice;

/** 统计/概括前置条件为紧凑中文摘要 */
export const summarizeConditions = (
    c: EventConditions | undefined,
    locationNames?: ReadonlyMap<string, string>,
): string => {
    if (!c) return '无前置条件';
    const parts: string[] = [];
    const statCount = c.stats?.length ?? 0;
    if (statCount > 0) parts.push(`${statCount}条数值`);
    const flagCount = Object.keys(c.flags ?? {}).length;
    if (flagCount > 0) parts.push(`${flagCount}个标记`);
    if (c.minDay !== undefined) parts.push(`第${c.minDay}天起`);
    if (c.locationId) {
        const locName = locationNames?.get(String(c.locationId)) ?? String(c.locationId);
        parts.push(`位于${locName}`);
    }
    const doneCount = c.eventsCompleted?.length ?? 0;
    if (doneCount > 0) parts.push(`前置${doneCount}条剧情`);
    return parts.length > 0 ? parts.join(' · ') : '无前置条件';
};

export interface UpstreamSource {
    kind: 'EVENT_CHOICE' | 'MISSION_REWARD' | 'MISSION_EXPIRE' | 'COMBAT_REWARD';
    label: string;
    eventId?: string;
    missionId?: string;
    combatId?: string;
    locationId?: LocationId;
}

const COMBAT_OUTCOME_LABEL: Record<string, string> = {
    onWin: '胜利',
    onLoseSanity: '理智耗尽',
    onLoseTimeout: '超时',
    onRetreat: '撤退',
};

/** 反查有哪些剧情选项、任务奖励/过期、战斗结算指向了指定 eventId */
export const findEventUpstreamSources = (
    eventId: string,
    events: readonly GameEvent[],
    missions?: MissionsData,
    combats?: CombatData,
): UpstreamSource[] => {
    const out: UpstreamSource[] = [];
    if (!eventId) return out;

    for (const ev of events) {
        if (ev.id === eventId) continue;
        ev.choices.forEach((c, i) => {
            if (c.nextEventId === eventId) {
                out.push({
                    kind: 'EVENT_CHOICE',
                    label: `剧情「${ev.title || ev.id}」选项 ${i + 1}`,
                    eventId: ev.id,
                });
            }
        });
    }

    for (const m of missions?.missions ?? []) {
        if (m.rewards?.nextEventId === eventId) {
            out.push({
                kind: 'MISSION_REWARD',
                label: `任务「${m.title || m.id}」交付奖励`,
                missionId: m.id,
            });
        }
        if (m.onExpire?.nextEventId === eventId) {
            out.push({
                kind: 'MISSION_EXPIRE',
                label: `任务「${m.title || m.id}」过期后果`,
                missionId: m.id,
            });
        }
    }

    for (const enc of combats?.encounters ?? []) {
        for (const block of ['onWin', 'onLoseSanity', 'onLoseTimeout', 'onRetreat'] as const) {
            if (enc.rewards?.[block]?.nextEventId === eventId) {
                out.push({
                    kind: 'COMBAT_REWARD',
                    label: `战斗「${enc.title || enc.id}」${COMBAT_OUTCOME_LABEL[block]}`,
                    combatId: enc.id,
                    locationId: enc.entry?.locationId,
                });
            }
        }
    }

    return out;
};

/** 收集所有「与任务存在双向关联」的事件 ID 集合 */
export const collectMissionLinkedEventIds = (
    events: readonly GameEvent[],
    missions?: MissionsData,
): Set<string> => {
    const set = new Set<string>();
    const missionList = missions?.missions ?? [];
    for (const ev of events) {
        if (ev.choices.some(c => !!c.acceptMissionId)) {
            set.add(ev.id);
        }
    }
    for (const m of missionList) {
        for (const id of m.triggerConditions?.eventsCompleted ?? []) set.add(id);
        for (const obj of m.objectives ?? []) {
            for (const id of obj.conditions?.eventsCompleted ?? []) set.add(id);
        }
        if (m.rewards?.nextEventId) set.add(m.rewards.nextEventId);
        if (m.onExpire?.nextEventId) set.add(m.onExpire.nextEventId);
    }
    return set;
};

export type EventTriggerFilter = 'ALL' | 'ACTION' | 'THRESHOLD' | 'ENTER' | 'NONE';
export type EventFocusFilter = 'ALL' | 'ISSUES' | 'MISSIONS';

export interface EventFilterOptions {
    query: string;
    stageFilter: string;
    triggerFilter: EventTriggerFilter;
    focusFilter: EventFocusFilter;
    issueEventIds?: ReadonlySet<string>;
    missionLinkedEventIds?: ReadonlySet<string>;
}

/** 剧情左栏多维过滤 */
export const filterEvents = (
    events: readonly GameEvent[],
    opts: EventFilterOptions,
): GameEvent[] => {
    const q = opts.query.trim().toLowerCase();
    return events.filter(ev => {
        if (opts.stageFilter !== 'ALL' && (ev.stage ?? '') !== opts.stageFilter) return false;
        if (opts.triggerFilter !== 'ALL' && ev.trigger.type !== opts.triggerFilter) return false;
        if (opts.focusFilter === 'ISSUES' && !opts.issueEventIds?.has(ev.id)) return false;
        if (opts.focusFilter === 'MISSIONS' && !opts.missionLinkedEventIds?.has(ev.id)) return false;
        if (q && !(`${ev.id} ${ev.title} ${ev.narrative ?? ''}`.toLowerCase().includes(q))) return false;
        return true;
    });
};

export type SearchItemKind = 'EVENT' | 'MISSION' | 'CHARACTER' | 'LOCATION' | 'COMBAT' | 'EVALUATION' | 'FLAG';

export interface GlobalSearchItem {
    kind: SearchItemKind;
    kindLabel: string;
    id: string;
    title: string;
    subtitle: string;
    eventId?: string;
    missionId?: string;
    characterId?: string;
    locationId?: string;
    combatId?: string;
    evaluationId?: string;
    flagName?: string;
}

const scoreMatch = (text: string, q: string): number => {
    const lower = text.toLowerCase();
    if (!q) return 1;
    if (lower === q) return 100;
    if (lower.startsWith(q)) return 60;
    if (lower.includes(q)) return 25;
    return 0;
};

/** 全局快捷搜索索引：匹配剧情 / 任务 / 角色 / 地点 / 战斗 / 考核 / Flag */
export const buildGlobalSearchItems = (
    doc: MinimalEditorDocForSearch,
    query: string,
    knownFlags: readonly string[] = [],
    limit = 28,
): GlobalSearchItem[] => {
    const q = query.trim().toLowerCase();
    const candidates: { score: number; item: GlobalSearchItem }[] = [];

    const pushIfMatch = (item: GlobalSearchItem, ...fields: (string | undefined)[]) => {
        if (!q) {
            candidates.push({ score: 1, item });
            return;
        }
        let best = 0;
        for (const f of fields) {
            if (!f) continue;
            best = Math.max(best, scoreMatch(f, q));
        }
        if (best > 0) candidates.push({ score: best, item });
    };

    for (const ev of doc.events) {
        pushIfMatch(
            {
                kind: 'EVENT',
                kindLabel: '剧情',
                id: ev.id,
                title: ev.title || ev.id,
                subtitle: `${ev.id}${ev.stage ? ` · ${ev.stage as StoryStage}` : ''}`,
                eventId: ev.id,
            },
            ev.title,
            ev.id,
            ev.stage,
        );
    }

    for (const m of doc.missions?.missions ?? []) {
        pushIfMatch(
            {
                kind: 'MISSION',
                kindLabel: '任务',
                id: m.id,
                title: m.title || m.id,
                subtitle: `${m.id} · ${m.triggerMode === 'AUTO' ? '自动触发' : '剧情派发'}`,
                missionId: m.id,
            },
            m.title,
            m.id,
            m.sender,
        );
    }

    for (const c of doc.characters) {
        pushIfMatch(
            {
                kind: 'CHARACTER',
                kindLabel: '角色',
                id: String(c.id),
                title: c.name,
                subtitle: `${c.id} · ${c.class} · ${c.rank}`,
                characterId: String(c.id),
            },
            c.name,
            String(c.id),
            c.class,
        );
    }

    for (const l of doc.locations) {
        pushIfMatch(
            {
                kind: 'LOCATION',
                kindLabel: '地点',
                id: String(l.id),
                title: l.name,
                subtitle: `${l.id} · ${l.actions?.length ?? 0} 行动`,
                locationId: String(l.id),
            },
            l.name,
            String(l.id),
        );
    }

    for (const enc of doc.combats?.encounters ?? []) {
        pushIfMatch(
            {
                kind: 'COMBAT',
                kindLabel: '战斗',
                id: enc.id,
                title: enc.title || enc.id,
                subtitle: `${enc.id} · 地点 ${enc.entry?.locationId ?? '未指定'}`,
                combatId: enc.id,
                locationId: String(enc.entry?.locationId ?? ''),
            },
            enc.title,
            enc.id,
        );
    }

    for (const plan of doc.evaluations?.plans ?? []) {
        pushIfMatch(
            {
                kind: 'EVALUATION',
                kindLabel: '考核',
                id: plan.id,
                title: plan.title || plan.id,
                subtitle: `${plan.id} · ${(plan.criteria ?? []).length} 项指标`,
                evaluationId: plan.id,
            },
            plan.title,
            plan.id,
        );
    }

    for (const flag of knownFlags) {
        // 找到第一个引用该 flag 的剧情或任务，方便直接跳过去
        const evHit = doc.events.find(
            ev => Object.prototype.hasOwnProperty.call(ev.conditions?.flags ?? {}, flag)
                || ev.choices.some(c => Object.prototype.hasOwnProperty.call(c.setFlags ?? {}, flag)),
        );
        const mHit = (doc.missions?.missions ?? []).find(
            m => Object.prototype.hasOwnProperty.call(m.triggerConditions?.flags ?? {}, flag)
                || m.objectives.some(o => Object.prototype.hasOwnProperty.call(o.conditions?.flags ?? {}, flag))
                || Object.prototype.hasOwnProperty.call(m.rewards?.setFlags ?? {}, flag)
                || Object.prototype.hasOwnProperty.call(m.onExpire?.setFlags ?? {}, flag),
        );
        pushIfMatch(
            {
                kind: 'FLAG',
                kindLabel: '标记',
                id: flag,
                title: flag,
                subtitle: evHit
                    ? `首次出现于剧情「${evHit.title}」`
                    : mHit
                        ? `首次出现于任务「${mHit.title}」`
                        : '剧情标记',
                flagName: flag,
                eventId: evHit?.id,
                missionId: evHit ? undefined : mHit?.id,
            },
            flag,
        );
    }

    candidates.sort((a, b) => b.score - a.score);
    return candidates.slice(0, limit).map(x => x.item);
};
