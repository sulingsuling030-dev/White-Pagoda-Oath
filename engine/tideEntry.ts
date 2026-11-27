// ============================================================
// engine/tideEntry.ts — 虫潮战入口判定（纯函数，可被 node 直接装进来实跑）
//
// 【职责边界】只判「进不进得去 / 谁上场 / 走哪条战斗分流」，不跑回合（那是 tideCombat.ts），
// 也不碰 UI。战斗是否进行由 UI 的 tideSession 覆盖层拦，不入 GameState。
//
// 【三件套·startTideId 的 engine 读取点】
//   engine/tideEntry.ts       ← 本文件（tideIdFromChoice / tideIdFromAction）
//   types.ts                  ← EventChoice.startTideId / LocationAction.startTideId
//   scripts/verify-tidecombat.mjs ← 断言
//
// 【R1–R5】只 import type；显式 .ts 后缀；数据参数化；零随机；零具体角色 id 字面量。
// ============================================================

import type {
    EventChoice, LocationAction, TideEncounter, TideEligibility,
    TideCharacterView, TideEligibilityResult, TideReasonCode,
    TideGateInput, TideGateResult, TideGateReason, TideBattleIntent,
} from '../types.ts';

/**
 * 读一个选项挂载的虫潮战 id（与 combatIdFromChoice 同款容错）。
 * undefined / 非字符串 / 空串 / 全空白 → null；正常 id → 原样返回。
 */
export const tideIdFromChoice = (choice: EventChoice): string | null => {
    if (choice === null || typeof choice !== 'object') return null;
    const raw = choice.startTideId;
    if (typeof raw !== 'string') return null;
    return raw.trim() === '' ? null : raw;
};

/** 读一个地点行动挂载的虫潮战 id（常驻入口），容错规则同上 */
export const tideIdFromAction = (action: LocationAction): string | null => {
    if (action === null || typeof action !== 'object') return null;
    const raw = action.startTideId;
    if (typeof raw !== 'string') return null;
    return raw.trim() === '' ? null : raw;
};

/**
 * 单角色门槛覆写：本场覆写优先，缺省走全局 eligibility（合法缺省、不硬塞）。
 * 返回合并后的三项门槛。
 */
const eligibilityFor = (
    tide: TideEncounter,
    characterId: string,
    overrides?: Record<string, Partial<TideEligibility>>,
): TideEligibility => {
    const base = tide.eligibility;
    const ov = (overrides ?? tide.eligibilityOverrides)[characterId] ?? {};
    return {
        minCraving: ov.minCraving ?? base.minCraving,
        maxPollution: ov.maxPollution ?? base.maxPollution,
        maxParanoia: ov.maxParanoia ?? base.maxParanoia,
    };
};

/**
 * 门槛过滤（纯函数，不改入参）：按本场 eligibility 叠 eligibilityOverrides 逐角色覆写。
 * 教程战跳过门槛，直接返回 tutorialSetup.forcedRoster（固定 3 人强制上场）。
 * 返回「可上场名单」+「每人不符合原因」，reasons 为写死码：
 *   CRAVING_TOO_LOW / POLLUTION_TOO_HIGH / PARANOIA_TOO_HIGH
 * 引擎只认传入的 characterId: string，零具体角色 id。
 */
export const eligibleSentinels = (
    tide: TideEncounter,
    roster: TideCharacterView[],
    overrides?: Record<string, Partial<TideEligibility>>,
): TideEligibilityResult => {
    if (tide.tutorial && tide.tutorialSetup) {
        return { eligibleIds: [...tide.tutorialSetup.forcedRoster], rejected: [] };
    }
    const eligibleIds: string[] = [];
    const rejected: Array<{ characterId: string; reasons: TideReasonCode[] }> = [];
    for (const c of roster) {
        const e = eligibilityFor(tide, c.characterId, overrides);
        const reasons: TideReasonCode[] = [];
        if (c.craving < e.minCraving) reasons.push('CRAVING_TOO_LOW');
        if (c.pollution > e.maxPollution) reasons.push('POLLUTION_TOO_HIGH');
        if (c.paranoia > e.maxParanoia) reasons.push('PARANOIA_TOO_HIGH');
        if (reasons.length > 0) rejected.push({ characterId: c.characterId, reasons });
        else eligibleIds.push(c.characterId);
    }
    return { eligibleIds, rejected };
};

/**
 * 开战门槛（备战窗口 / 上场资格 / 理智），唯一口径。
 * reason 写死码：UNKNOWN_TIDE / NOT_UNLOCKED / LOW_SANITY / OUT_OF_WINDOW。
 */
export const gateTide = (input: TideGateInput): TideGateResult => {
    const tide = input.tide;
    if (!tide) return { ok: false, reason: 'UNKNOWN_TIDE', tide: null };
    if (input.today < tide.minDay) {
        return { ok: false, reason: 'OUT_OF_WINDOW', tide };
    }
    if (!new Set(input.unlockedIds).has(tide.id)) {
        return { ok: false, reason: 'NOT_UNLOCKED', tide };
    }
    if (input.playerSanity <= 0) {
        return { ok: false, reason: 'LOW_SANITY', tide };
    }
    return { ok: true, reason: null, tide };
};

/**
 * 唯一分流判定：虫潮挂 startTideId、疏导战挂 startCombatId，互不串。
 * 两者同时挂时按唯一裁决——虫潮优先（TIDE），绝不两处都开战。
 * 都没挂 → null（无战斗）。UI 与断言共用这一个函数，不许另写第二套 if。
 */
export const routeBattleIntent = (input: {
    choice?: EventChoice | null;
    action?: LocationAction | null;
}): TideBattleIntent | null => {
    const tideId = tideIdFromChoice(input.choice as EventChoice)
        ?? tideIdFromAction(input.action as LocationAction);
    if (tideId !== null) return { kind: 'TIDE', id: tideId };

    const choice = input.choice;
    const action = input.action;
    const soloFromChoice = choice && typeof choice.startCombatId === 'string'
        && choice.startCombatId.trim() !== '' ? choice.startCombatId : null;
    const soloFromAction = action && typeof action.startCombatId === 'string'
        && action.startCombatId.trim() !== '' ? action.startCombatId : null;
    const soloId = soloFromChoice ?? soloFromAction;
    if (soloId !== null && soloId !== undefined) return { kind: 'SOLO', id: soloId };
    return null;
};
