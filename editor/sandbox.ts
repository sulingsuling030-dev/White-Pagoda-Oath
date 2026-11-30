// ============================================================
// editor/sandbox.ts — 测试沙盒
//
// 用编辑器里调整的数值构建一个模拟 GameState，
// 直接复用 engine/conditions.ts 的求值逻辑做触发预览，
// 保证"编辑器里看到的"和"游戏里实际跑的"完全一致。
//
// 角色数值表随编辑器文档动态生成：新增/删除角色后自动同步。
// ============================================================

import {
    GameState, GameEvent, Character, GameLocation, CharacterId, WeatherType,
    StatCondition, EventConditions, EvaluationsData, EvaluationPlan, MissionsData,
} from '../types';
import { INITIAL_PLAYER, INITIAL_FURNITURE } from '../constants';
import { evalEventConditions, evalStatCondition, getStatValue } from '../engine/conditions';
import { buildInitialState } from '../engine/initialState';
import { evaluatePlan, getNextTriggerDay, getScheduleDaysUpTo, EvaluationReport } from '../engine/evaluations';
import { UnlockData, statLabel, COMPARISONS } from './model';
import { UnlockRule } from '../content/progress';

// ---------------------------------------------------------------
// 沙盒状态：玩家在编辑器里调整的数值
// ---------------------------------------------------------------

export interface SandboxState {
    day: number;
    /**
     * 时刻（0-23 整数）。角色作息表要按「几点」判定，所以沙盒得能调钟点。
     * 默认 8 —— 与 engine/initialState.ts 的开局时刻一致，别两边不同步。
     */
    hour: number;
    playerStats: Record<string, number>;                    // stat key -> value
    charStats: Record<string, Record<string, number>>;      // charId -> stat -> value
    flags: Record<string, boolean>;
    completedEventIds: string[];
}

/** 沙盒时刻的默认值。开局是早上 8 点，与 initialState.ts 同源 */
export const SANDBOX_DEFAULT_HOUR = 8;

/** 角色默认数值表（来自编辑器文档里的角色档案） */
const defaultCharStats = (characters: Character[]): Record<string, Record<string, number>> =>
    Object.fromEntries(characters.map(c => [c.id, {
        craving: c.craving,
        paranoia: c.paranoia,
        brutality: c.brutality,
        pollution: c.pollution,
        shielding: c.shielding,
    }]));

/** 玩家默认数值表 */
const defaultPlayerStats = (): Record<string, number> => ({
    stamina: INITIAL_PLAYER.stamina,
    sanity: INITIAL_PLAYER.sanity,
    empathy: INITIAL_PLAYER.empathy,
    shielding: INITIAL_PLAYER.shielding,
    merit: INITIAL_PLAYER.merit,
    cleanliness: INITIAL_PLAYER.cleanliness,
});

export const initialSandbox = (characters: Character[] = []): SandboxState => ({
    day: INITIAL_PLAYER.day,
    hour: SANDBOX_DEFAULT_HOUR,
    playerStats: defaultPlayerStats(),
    charStats: defaultCharStats(characters),
    flags: {},
    completedEventIds: [],
});

/** 把沙盒数值套用到一份完整 GameState 上（供条件求值 / 导出测试存档） */
export const buildGameState = (
    sandbox: SandboxState,
    characters: Character[] = [],
    locations: GameLocation[] = [],
): GameState => {
    const player = {
        ...INITIAL_PLAYER,
        day: sandbox.day,
        ...Object.fromEntries(
            Object.entries(sandbox.playerStats).filter(([k]) => k !== 'day')
        ),
    };

    const roster = Object.fromEntries(characters.map(c => [c.id, { ...c }])) as Record<CharacterId, Character>;

    for (const [charId, stats] of Object.entries(sandbox.charStats)) {
        const base = roster[charId as CharacterId];
        if (!base) continue; // 角色已删除 → 忽略残留数值
        for (const [key, value] of Object.entries(stats)) {
            (base as unknown as Record<string, unknown>)[key] = value;
        }
    }

    // 共享默认值走 engine/initialState.ts（与真实开局同源），
    // 只有这几个字段用沙盒自己的值覆盖 —— 别改成直接用 INITIAL_GAME_STATE，
    // 那会把沙盒面板调过的数值盖掉。
    return buildInitialState({
        player,
        characters: roster,
        currentHour: sandbox.hour ?? SANDBOX_DEFAULT_HOUR,
        flags: { ...sandbox.flags },
        completedEventIds: [...sandbox.completedEventIds],
    });
};

// ---------------------------------------------------------------
// 触发预览
// ---------------------------------------------------------------

export interface ConditionDetail { ok: boolean; text: string; }

const cmpLabel = (op: string) => COMPARISONS.find(c => c.value === op)?.label.split('（')[0] ?? op;

/** 逐条列出条件的满足情况（人话版） */
export const describeConditions = (
    state: GameState,
    conditions: EventConditions | undefined,
    events: GameEvent[] = [],
    locations: GameLocation[] = [],
): ConditionDetail[] => {
    if (!conditions) return [];
    const details: ConditionDetail[] = [];

    for (const cond of conditions.stats ?? []) {
        const current = getStatValue(state, cond.target, cond.stat);
        const ok = evalStatCondition(state, cond);
        const who = cond.target === 'PLAYER' ? '玩家' : (state.characters[cond.target]?.name ?? cond.target);
        const what = statLabel(cond.target as string, cond.stat);
        details.push({
            ok,
            text: ok
                ? `${who}·${what} ${cmpLabel(cond.comparison)} ${cond.value}（当前 ${current}）`
                : `${who}·${what} 需要 ${cmpLabel(cond.comparison)} ${cond.value}，当前 ${current}`,
        });
    }

    for (const [flag, required] of Object.entries(conditions.flags ?? {})) {
        const current = state.flags?.[flag] ?? false;
        details.push({
            ok: current === required,
            text: `标记 ${flag} 需要为 ${required}（当前 ${current}）`,
        });
    }

    if (conditions.minDay !== undefined) {
        details.push({
            ok: state.player.day >= conditions.minDay,
            text: `天数 ≥ 第${conditions.minDay}天（当前第${state.player.day}天）`,
        });
    }

    if (conditions.locationId !== undefined) {
        const locName = locations.find(l => l.id === conditions.locationId)?.name ?? conditions.locationId;
        details.push({
            ok: state.currentLocationId === conditions.locationId,
            text: `需要身处【${locName}】（沙盒中默认不在任何地点，此项仅作展示）`,
        });
    }

    for (const id of conditions.eventsCompleted ?? []) {
        const title = events.find(e => e.id === id)?.title ?? id;
        const done = (state.completedEventIds ?? []).includes(id);
        details.push({ ok: done, text: `需要已完成剧情【${title}】${done ? '（已完成）' : '（未完成）'}` });
    }

    return details;
};

export interface EventPreview {
    event: GameEvent;
    status: 'READY' | 'BLOCKED' | 'DONE';
    details: ConditionDetail[];
}

export const previewEvents = (
    events: GameEvent[],
    sandbox: SandboxState,
    characters: Character[] = [],
    locations: GameLocation[] = [],
): EventPreview[] => {
    const state = buildGameState(sandbox, characters, locations);
    return events.map(event => {
        const done = (sandbox.completedEventIds ?? []).includes(event.id) && (event.once ?? true);
        const details = describeConditions(state, event.conditions, events, locations);
        const condOk = evalEventConditions(state, event.conditions);
        return {
            event,
            status: done ? 'DONE' : condOk ? 'READY' : 'BLOCKED',
            details,
        };
    });
};

// ---------------------------------------------------------------
// 解锁预览
// ---------------------------------------------------------------

export interface UnlockPreview {
    kind: 'character' | 'location';
    id: string;
    name: string;
    unlocked: boolean;
    hint: string;
    details: ConditionDetail[];
}

const ruleOf = (map: Partial<Record<string, UnlockRule>>, id: string): UnlockRule | undefined =>
    (map as Record<string, UnlockRule | undefined>)[id];

export const previewUnlocks = (
    unlocks: UnlockData,
    sandbox: SandboxState,
    characters: Character[] = [],
    locations: GameLocation[] = [],
    events: GameEvent[] = [],
): UnlockPreview[] => {
    const state = buildGameState(sandbox, characters, locations);
    const result: UnlockPreview[] = [];

    for (const c of characters) {
        const rule = ruleOf(unlocks.characters, c.id);
        if (!rule) continue;
        result.push({
            kind: 'character', id: c.id, name: c.name,
            unlocked: evalEventConditions(state, rule.conditions),
            hint: rule.hint,
            details: describeConditions(state, rule.conditions, events, locations),
        });
    }
    for (const l of locations) {
        const rule = ruleOf(unlocks.locations, l.id);
        if (!rule) continue;
        result.push({
            kind: 'location', id: l.id, name: l.name,
            unlocked: evalEventConditions(state, rule.conditions),
            hint: rule.hint,
            details: describeConditions(state, rule.conditions, events),
        });
    }
    return result;
};

// ---------------------------------------------------------------
// 收集已知 flag（供沙盒勾选列表）
// ---------------------------------------------------------------

/**
 * 只用到「选项 setFlags / 条件 flags」，所以参数放宽成结构子类型 ——
 * 这样只拿到 {id,title} 摘要的面板（角色档案的作息卡片）也能复用它，
 * 不必再抄一份 flag 收集逻辑。
 */
type FlagSourceEvent = {
    id: string;   // 不是弱类型：只带可选属性的接口会被 TS 拒绝其它对象类型
    choices?: { setFlags?: Record<string, boolean> }[];
    conditions?: { flags?: Record<string, boolean> };
};

// ---------------------------------------------------------------
// 月度考核预览
// ---------------------------------------------------------------

export interface EvaluationPreview {
    plan: EvaluationPlan;
    nextDay: number | null;
    isScheduledToday: boolean;
    report: EvaluationReport;
}

export const previewEvaluations = (
    evaluations: EvaluationsData | undefined,
    unlocks: UnlockData,
    sandbox: SandboxState,
    characters: Character[] = [],
    locations: GameLocation[] = [],
): EvaluationPreview[] => {
    if (!evaluations || !Array.isArray(evaluations.plans)) return [];
    const state = buildGameState(sandbox, characters, locations);
    const unlockedSet = new Set<string>();
    for (const c of characters) {
        const rule = ruleOf(unlocks.characters, c.id);
        if (!rule || evalEventConditions(state, rule.conditions)) {
            unlockedSet.add(String(c.id));
        }
    }
    return evaluations.plans.map(plan => {
        const nextDay = getNextTriggerDay(plan, sandbox.day, []);
        const scheduledToday = getScheduleDaysUpTo(plan.schedule, sandbox.day).includes(sandbox.day);
        const report = evaluatePlan(plan, nextDay ?? sandbox.day, state, unlockedSet);
        return {
            plan,
            nextDay,
            isScheduledToday: scheduledToday,
            report,
        };
    });
};

export const collectKnownFlags = (
    events: readonly FlagSourceEvent[],
    unlocks: UnlockData,
    evaluations?: EvaluationsData,
    missions?: MissionsData,
): string[] => {
    const flags = new Set<string>();
    for (const ev of events) {
        for (const c of ev.choices) {
            Object.keys(c.setFlags ?? {}).forEach(f => flags.add(f));
        }
        Object.keys(ev.conditions?.flags ?? {}).forEach(f => flags.add(f));
    }
    for (const rule of [...Object.values(unlocks.characters), ...Object.values(unlocks.locations)]) {
        Object.keys(rule?.conditions?.flags ?? {}).forEach(f => flags.add(f));
    }
    for (const plan of evaluations?.plans ?? []) {
        for (const cr of plan.criteria ?? []) {
            if (cr.type === 'FLAG' && cr.flagName) flags.add(cr.flagName);
        }
        for (const t of plan.tiers ?? []) {
            Object.keys(t.setFlags ?? {}).forEach(f => flags.add(f));
        }
    }
    for (const m of missions?.missions ?? []) {
        Object.keys(m.triggerConditions?.flags ?? {}).forEach(f => flags.add(f));
        for (const obj of m.objectives ?? []) {
            Object.keys(obj.conditions?.flags ?? {}).forEach(f => flags.add(f));
        }
        Object.keys(m.rewards?.setFlags ?? {}).forEach(f => flags.add(f));
        Object.keys(m.onExpire?.setFlags ?? {}).forEach(f => flags.add(f));
    }
    // 游戏内置 flag
    flags.add('trade_inhibitor_started');
    return [...flags].sort();
};

/** 导出测试存档（游戏里 终端 -> 读取 -> 导入存档文件 即可载入） */
export const exportTestSave = (
    sandbox: SandboxState,
    characters: Character[] = [],
    locations: GameLocation[] = [],
    filename = `测试存档_Day${sandbox.day}.json`,
) => {
    const state = buildGameState(sandbox, characters, locations);
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
};
