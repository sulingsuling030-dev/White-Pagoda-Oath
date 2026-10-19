// ============================================================
// playtestBoot.ts — 「从这条剧情直接试玩」握手协议（编辑器与游戏共用）
//
// 目标：在可视化开发编辑器里改完一段剧情，点一下就能在游戏里站在它的起点开演，
// 不需要「保存 → 重新打包 → 手动玩到触发点」这条长链路。
//
// 传递内容：
//   1. 试玩起点事件 ID
//   2. 初始 patch（天数/时刻/flag/已完成事件/数值）——让事件的前置条件默认成立
//   3. 可选的整份剧情数据——用于预览**尚未保存**的修改
//
// 传递渠道（双保险，任一成功即可）：
//   A. localStorage  —— 主通道，两个 file:// 页面共享同一来源时可用
//   B. postMessage   —— 备用通道，由编辑器对新开的窗口直投
// ============================================================

import { GameState, CharacterId, Character } from './types';

export const PLAYTEST_STORAGE_KEY = 'WT_PLAYTEST_BOOT_V1';
export const PLAYTEST_MESSAGE_TYPE = 'WT_PLAYTEST';
export const PLAYTEST_GAME_FILE = '白塔誓约.html';

/** 初始状态覆盖项 */
export interface PlaytestPatch {
    day?: number;
    hour?: number;
    locationId?: string | null;
    flags?: Record<string, boolean>;
    /** 视为已完成的事件（满足 eventsCompleted 前置条件） */
    completed?: string[];
    player?: Record<string, number>;
    characters?: Record<string, Record<string, number>>;
}

export interface PlaytestPayload {
    v: 1;
    eventId: string;
    ts: number;
    /** 选完选项后是否重新弹出同一事件（方便反复读同一分支） */
    repeat?: boolean;
    patch?: PlaytestPatch;
    /** 运行时剧情覆盖（免重新打包预览草稿） */
    events?: unknown[];
}

// ---------------------------------------------------------------
// 编辑器侧
// ---------------------------------------------------------------

/** 游戏文件的启动地址（带标记，便于排错） */
export const buildPlaytestUrl = (file: string = PLAYTEST_GAME_FILE): string => `${file}#playtest=1`;

/** 写入握手数据 + 打开游戏，并尝试直投一份（防止 localStorage 在 file:// 下不可用）。
 *  返回值：游戏窗口是否成功打开（被浏览器拦截时为 false） */
export const launchPlaytest = (payload: PlaytestPayload): boolean => {
    const raw = JSON.stringify(payload);
    try { localStorage.setItem(PLAYTEST_STORAGE_KEY, raw); } catch { /* 配额或隐私模式；走备用通道 */ }

    const win = window.open(buildPlaytestUrl(), '_blank');
    if (!win) return false;

    // 备用通道：目标页加载完成后再投，最多重试约 6 秒
    let tries = 0;
    const timer = setInterval(() => {
        tries += 1;
        try {
            win.postMessage({ type: PLAYTEST_MESSAGE_TYPE, payload }, '*');
        } catch { /* 忽略跨源异常 */ }
        if (tries >= 30) clearInterval(timer);
    }, 200);
    return true;
};

// ---------------------------------------------------------------
// 游戏侧
// ---------------------------------------------------------------

/** 读取并清除握手数据（只生效一次，避免刷新重复触发） */
export const readPlaytestPayload = (): PlaytestPayload | null => {
    try {
        const raw = localStorage.getItem(PLAYTEST_STORAGE_KEY);
        if (!raw) return null;
        localStorage.removeItem(PLAYTEST_STORAGE_KEY);
        return JSON.parse(raw) as PlaytestPayload;
    } catch {
        return null;
    }
};

export const isPlaytestPayload = (data: unknown): boolean =>
    !!data && typeof data === 'object' && (data as { type?: string }).type === PLAYTEST_MESSAGE_TYPE;

/** 把 patch 套用到初始存档上，得到这次试玩的起始状态 */
export const applyPlaytestPatch = (base: GameState, p: PlaytestPayload): GameState => {
    const patch = p.patch ?? {};
    let next: GameState = {
        ...base,
        completedEventIds: [...(patch.completed ?? [])],
        flags: { ...base.flags, ...(patch.flags ?? {}) },
    };

    if (typeof patch.hour === 'number') next.currentHour = patch.hour;
    if (patch.locationId !== undefined) next.currentLocationId = patch.locationId as GameState['currentLocationId'];
    if (patch.locationId === null) next.currentLocationId = null;

    if (patch.day !== undefined || patch.player) {
        const player = { ...next.player };
        if (typeof patch.day === 'number') player.day = patch.day;
        for (const [k, v] of Object.entries(patch.player ?? {})) {
            (player as unknown as Record<string, number>)[k] = v;
        }
        next.player = player;
    }

    if (patch.characters) {
        const chars = { ...next.characters } as Record<string, Character>;
        for (const [cid, stats] of Object.entries(patch.characters)) {
            const cur = chars[cid];
            if (!cur) continue;
            const updated = { ...cur } as unknown as Record<string, unknown>;
            for (const [k, v] of Object.entries(stats)) {
                if (k === 'compatibility' && cur.compatibility) {
                    updated.compatibility = { ...cur.compatibility, current: v };
                } else {
                    updated[k] = v;
                }
            }
            chars[cid] = updated as unknown as Character;
        }
        next.characters = chars as Record<CharacterId, Character>;
    }

    return next;
};
