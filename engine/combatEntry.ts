// ============================================================
// engine/combatEntry.ts — 战斗入口的判定（纯函数）
//
// 【为什么单独一个文件】
// 战斗的唯一入口是「剧情事件的某个选项携带 startCombatId」（设计案 §1.2 T1）。
// 这个字段的读取点如果住在 engine/eventEngine.ts 里，就装不进 node
// （eventEngine.ts 经 ../constants → content/* 间接 import 了 JSON），
// 断言跑不到 —— 那就是第二个 cooldownHours：声明有、校验有、运行时没人读。
//
// 所以字段 / 读取点 / 断言三件套同批落地，读取点放这个只 import type 的纯模块：
//   engine/combatEntry.ts   ← 本文件（node 装得进来，verify-combat.mjs 直接实跑）
//   types.ts                ← EventChoice.startCombatId
//   scripts/verify-combat.mjs ← 断言
//
// 【职责边界】这里只判「进不进得去」，不跑回合（那是 engine/combat.ts），
// 也不碰 UI。战斗是否正在进行由 UI 的覆盖层拦（CombatState 不入 GameState，
// 从存档里查不到「正在战斗中」这件事）。
// ============================================================

import type {
    EventChoice, LocationAction, CombatEncounter, CombatGlobalConfig, CombatTier,
    CharacterId, LocationId,
} from '../types.ts';
import type { CombatSetup, CombatContext } from './combat.ts';
import { canStartCombat } from './combat.ts';
import { rollEncounter, encountersAtLocation } from './combatRoll.ts';

/**
 * 读一个选项挂载的战斗 id。
 *
 * undefined / 非字符串 / 空串 / 全空白一律返回 null —— 数据是从 JSON 来的，
 * 编辑器里删掉内容、手改成空串都可能，不能让它们变成一场「id 为空的战斗」。
 */
export const combatIdFromChoice = (choice: EventChoice): string | null => {
    // 选项本身也可能是 undefined（下标越界 / 手改档删了选项）—— 一并挡住，
    // 别让「读一个不存在的选项」变成 TypeError 崩在玩家脸上
    if (choice === null || typeof choice !== 'object') return null;
    const raw = choice.startCombatId;
    if (typeof raw !== 'string') return null;
    return raw.trim() === '' ? null : raw;
};

/**
 * 读一个地点行动挂载的战斗 id —— 常驻战斗入口（方案 §3.1）的读取点。
 *
 * 与 combatIdFromChoice 同一套容错（两种载体用同一份规则）：
 * 编辑器里删掉内容、手改成空串/非字符串，都不能变成一场「id 为空的战斗」。
 */
export const combatIdFromAction = (action: LocationAction): string | null => {
    if (action === null || typeof action !== 'object') return null;
    const raw = action.startCombatId;
    if (typeof raw !== 'string') return null;
    return raw.trim() === '' ? null : raw;
};

// ---------------------------------------------------------------
// 开战准备：把「实时档案 → 战斗快照」的映射也收在这里
//
// UI 侧一律调这两个函数来开场，好处是：
//   ① UI 不需要知道「哪个角色字段喂给战斗的哪个槽位」，改映射只改一处
//   ② UI 不需要自己再判一遍门槛（once 的 canStartCombat 就是唯一口径）
//   ③ 这两个函数是纯的、只 import type，node 装得进来 → 断言跑得到
// ---------------------------------------------------------------

/** 开战快照：敌人数值 100% 来自**当前**角色档案，战斗不持有自己的副本 */
export const buildCombatSetup = (input: {
    encounter: CombatEncounter;
    /** 角色当前侵蚀度 */
    pollution: number;
    /** 角色当前心防（战斗中会被安抚剥，但档案里的原值不被改写） */
    shielding: number;
    /** 玩家当前理智（A′：进战斗时快照一份，出去时一次性写回） */
    sanity: number;
}): CombatSetup => ({
    encounterId: input.encounter.id,
    characterId: input.encounter.characterId,
    pollution: input.pollution,
    shielding: input.shielding,
    sanity: input.sanity,
});

/** 一场战斗里不变的输入（角色戾气/好感与玩家疏导力/屏障全程不变，只有心防会被安抚剥） */
export const buildCombatContext = (input: {
    g: CombatGlobalConfig;
    tiers: CombatTier[];
    brutality: number;
    craving: number;
    empathy: number;
    /** 玩家屏障（减伤，不是角色心防） */
    playerShielding: number;
}): CombatContext => ({
    g: input.g,
    tiers: input.tiers,
    brutality: input.brutality,
    craving: input.craving,
    empathy: input.empathy,
    playerShielding: input.playerShielding,
});

/**
 * 开不了战的三种原因。UI 直接用它挑提示文案，不重新判断一遍门槛。
 * v1.0：删掉 NO_QUOTA（T4 当日额度）—— 不要次数限制，
 * 限制来自玩家付的理智/体力代价，不是计数器。
 */
export type CombatGateReason =
    | 'UNKNOWN_ENCOUNTER'   // startCombatId 在 combats.json 里查不到（数据死链）
    | 'LOW_POLLUTION'       // T2：角色侵蚀度还没到入场线
    | 'LOW_SANITY';         // T3：玩家理智不够撑

export interface CombatGateResult {
    ok: boolean;
    reason: CombatGateReason | null;
    /** ok 时必定非 null，UI 直接拿它开场 */
    encounter: CombatEncounter | null;
}

/**
 * **三种入口共用的唯一一道门**（方案 §3：常驻 / 随机 / 一次性）。
 *
 * 一次性：选项挂 startCombatId → combatIdFromChoice → 本函数
 * 常驻：  行动挂 startCombatId → combatIdFromAction → 本函数
 * 随机：  进地点 → pickEncounterOnEnter（内部同样走本函数）
 *
 * 收敛的原因很实在：以前每种入口各写一份判定，改了侵蚀度门槛只改一处，
 * 另外两处就静默失配 —— 本项目在 `cooldownHours` / `isConfined` / `locationId`
 * 上已经栽过三例这种跟头。
 *
 * 门槛判定**复用** canStartCombat（不在这里另写一遍不等式）——
 * 返回 reason 只是为了让 UI 能说出「为什么打不了」，不是第二套规则。
 */
export const gateCombat = (input: {
    /** 由调用方按 startCombatId 查出来；null = 遭遇不存在 */
    encounter: CombatEncounter | null;
    charPollution: number;
    playerSanity: number;
}): CombatGateResult => {
    const enc = input.encounter;
    if (!enc) return { ok: false, reason: 'UNKNOWN_ENCOUNTER', encounter: null };

    const pass = canStartCombat({
        pollution: input.charPollution,
        sanity: input.playerSanity,
        entry: enc.entry,
    });
    if (pass) return { ok: true, reason: null, encounter: enc };

    // 逐个复核，只为给出原因（顺序 = T2 → T3）
    if (input.charPollution < enc.entry.minPollution) {
        return { ok: false, reason: 'LOW_POLLUTION', encounter: enc };
    }
    if (input.playerSanity < enc.entry.minSanity) {
        return { ok: false, reason: 'LOW_SANITY', encounter: enc };
    }
    // 走不到这里：canStartCombat 只有两道门槛，两个都过就是 pass。
    // 留这条是为了「将来加了第三道门槛却忘了给原因」时不会静默返回 ok。
    return { ok: false, reason: 'LOW_SANITY', encounter: enc };
};

/**
 * 走进地点时判定会不会撞见一场战斗（随机入口，方案 §3.2）。
 *
 * 返回 null = 这次没撞见（**正常结果**，不是错误、不该弹提示）——
 * 撞不撞见是概率的事，UI 拿到 null 就继续显示地点界面。
 *
 * 三个判定依次是：
 *   ① 这个地点挂了哪些遭遇（encountersAtLocation —— locationId 的读取点）
 *   ② 逐个掷骰（rollEncounter —— chance 的读取点；没挂 chance 的遭遇不参与随机）
 *   ③ 掷中了还要过门槛（gateCombat —— 与另两种入口同一道门）
 *
 * @param roll 由调用方传入的随机数 [0,1)。本文件不产生随机数（静态门禁见
 *             scripts/verify-combat.mjs），否则断言复现不出同一场战斗。
 * @param pollutionOf 角色**当前**侵蚀度。敌人强度 100% 读实时档案，
 *             所以这里收的是取值函数而不是快照数组 —— 免得调用方拿一份
 *             过期数据喂进来。
 */
export const pickEncounterOnEnter = (input: {
    encounters: readonly CombatEncounter[];
    locationId: LocationId;
    roll: number;
    pollutionOf: (characterId: CharacterId) => number;
    playerSanity: number;
}): CombatEncounter | null => {
    for (const enc of encountersAtLocation(input.encounters, input.locationId)) {
        // 没挂 chance = 不参与随机（安全地点与常驻入口的表示法，只有这一种）
        if (enc.entry.chance === undefined) continue;
        if (!rollEncounter(enc.entry.chance, input.roll)) continue;
        const gate = gateCombat({
            encounter: enc,
            charPollution: input.pollutionOf(enc.characterId),
            playerSanity: input.playerSanity,
        });
        if (gate.ok) return enc;
    }
    return null;
};
