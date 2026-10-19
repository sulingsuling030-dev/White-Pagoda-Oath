// ============================================================
// editor/playtest.ts — 从「这条剧情」直接试玩
//
// 关键设计：根据事件自身的前置条件反推一份初始 patch，
// 让这条剧情在试玩时**必定可以触发**——不需要用户手工配数值。
//   minDay        → 玩家天数
//   flags         → 直接置为该事件要求的取值
//   eventsCompleted → 视为已完成
//   stats[]       → 按比较符反推一个刚好满足条件的数值
// ============================================================

import { GameEvent, ComparisonOp, StatCondition } from '../types';
import { PlaytestPatch } from '../playtestBoot';

const clamp = (n: number): number => Math.max(0, Math.min(100, Math.round(n)));

/** 由条件反推一个刚好满足（且尽量不越界）的数值 */
const valueFor = (op: ComparisonOp, value: number): number => {
    switch (op) {
        case 'gt': return clamp(value + 5);
        case 'gte': return clamp(value);
        case 'lt': return clamp(value - 5);
        case 'lte': return clamp(value);
        case 'eq': return clamp(value);
        default: return clamp(value);
    }
};

/** 按事件的 conditions 生成试玩初始状态 */
export const derivePlaytestPatch = (ev: GameEvent): PlaytestPatch => {
    const c = ev.conditions;
    const patch: PlaytestPatch = {
        day: c?.minDay ?? 1,
        hour: 8,
        flags: { ...(c?.flags ?? {}) },
        completed: [...(c?.eventsCompleted ?? [])],
        player: {},
        characters: {},
    };

    if (c?.locationId) patch.locationId = c.locationId as string;

    for (const s of (c?.stats ?? []) as StatCondition[]) {
        const v = valueFor(s.comparison, s.value);
        if (s.target === 'PLAYER') {
            patch.player![s.stat] = v;
        } else {
            if (!patch.characters![s.target]) patch.characters![s.target] = {};
            patch.characters![s.target][s.stat] = v;
        }
    }

    return patch;
};

/** 给用户的可读提示：这次试玩会自动准备好哪些前置条件 */
export const describePlaytestPatch = (ev: GameEvent): string[] => {
    const patch = derivePlaytestPatch(ev);
    const lines: string[] = [`第 ${patch.day} 天`];

    const flags = Object.keys(patch.flags ?? {});
    if (flags.length) lines.push(`flag：${flags.map(f => `${f}=${patch.flags![f]}`).join('，')}`);

    const done = patch.completed ?? [];
    if (done.length) lines.push(`视为已完成：${done.join('，')}`);

    const player = Object.entries(patch.player ?? {});
    if (player.length) lines.push(`玩家数值：${player.map(([k, v]) => `${k}=${v}`).join('，')}`);

    for (const [cid, stats] of Object.entries(patch.characters ?? {})) {
        const pair = Object.entries(stats).map(([k, v]) => `${k}=${v}`);
        if (pair.length) lines.push(`${cid}：${pair.join('，')}`);
    }

    return lines;
};
