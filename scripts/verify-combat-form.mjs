// ============================================================
// scripts/verify-combat-form.mjs — 「此处战斗」表单更新断言网（常驻回归）
//
// 与 verify-locationform.mjs 同一个道理，守的是同一个规矩的两条延申：
//   1. 编辑器改一处，绝不能把 JSON 里「编辑器还没建模」的字段抹掉。
//      （落盘管线 docToDataFiles 只做 JSON.stringify，没有任何兜底）
//   2. 「安全」在数据里只有一种表示法：chance 字段不存在。
//      写成 0 是非法值（校验判 error），写成 null 是又一个第三种状态 ——
//      两套写法表达同一件事，正是本项目栽过三次的静默失效源
//      （cooldownHours / isConfined / locationId）。
//
// 为什么是 .mjs + --experimental-strip-types：断言直接实跑被测对象本身
// editor/combatForm.ts（纯模块，只 import type + engine 的纯函数，node 装得进来）。
//
// 用法：node --experimental-strip-types scripts/verify-combat-form.mjs
//   （失败条数 > 0 时 exit 1；已接进 npm test 与 build-with-log.mjs）
// ============================================================

import {
    CHANCE_PRESETS, dangerBadgeOf, listEncountersAt, patchEncounterFields,
    patchEncounterEntry, setEncounterChance, addEncounterAt, duplicateEncounter,
    removeEncounter, mountsOfEncounter, setActionStartCombatId, persistentActionDraftOf,
    orphanEncountersOf,
    COMBAT_GLOBAL_FIELDS, patchCombatGlobal, patchCombatTier, tierProblemsOf,
    REWARD_OUTCOMES, REWARD_FIELDS, patchEncounterReward,
} from '../editor/combatForm.ts';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
    if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { fail++; console.log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

// ---------------------------------------------------------------
// 锚定：期望值一律写死字面量，绝不从被测模块 import
// （断言跟着实现走 = 实现被改坏时断言也跟着变绿 = 门禁形同虚设）
// ---------------------------------------------------------------
const LOC = 'TRAINING_GROUND';
const OTHER_LOC = 'GARDEN';
const PROBE_KEY = 'zzzProbe';   // 模拟「用户在 JSON 里手写的未知字段」

/** 夹具：两场遭遇 + 一场别的地点的，外加一个未建模字段 */
const mkCombats = () => ({
    version: 1,
    globals: { roundLimit: 12 },
    tiers: [{ maxPollution: 40, regen: 0, label: '冷静' }],
    encounters: [
        {
            id: 'combat_alex_01',
            title: '失控边缘：亚历克斯',
            characterId: 'ALEX',
            startNarrative: '……',
            entry: { locationId: LOC, chance: 0.5, minPollution: 55, minSanity: 35 },
            rewards: { onWin: { timeCost: 2 } },
            [PROBE_KEY]: 7,          // 遭遇层的未建模字段
        },
        {
            id: 'combat_alex_02',
            title: '第二场',
            characterId: 'ALEX',
            entry: { locationId: LOC, minPollution: 55, minSanity: 35 },
            rewards: { onWin: { timeCost: 2 } },
        },
        {
            id: 'combat_sam_01',
            title: '别处的一场',
            characterId: 'SAMUEL',
            entry: { locationId: OTHER_LOC, chance: 1, minPollution: 40, minSanity: 20 },
            rewards: { onWin: { timeCost: 2 } },
        },
    ],
});

const find = (c, id) => c.encounters.find(e => e.id === id);

// ===============================================================
console.log('\n=== 1. 概率五档：只有预设，落盘值逐档写死 ===');
// ===============================================================
{
    ok('CHANCE_PRESETS 恰 5 档', CHANCE_PRESETS.length === 5,
        '实际 = ' + CHANCE_PRESETS.length);
    ok('五档的 value 字面量 = null / 0.25 / 0.5 / 0.75 / 1',
        JSON.stringify(CHANCE_PRESETS.map(p => p.value)) === JSON.stringify([null, 0.25, 0.5, 0.75, 1]),
        JSON.stringify(CHANCE_PRESETS.map(p => p.value)));

    // 逐档写进去，再读出来核对
    for (const p of CHANCE_PRESETS) {
        const c = setEncounterChance(mkCombats(), 'combat_alex_01', p.value);
        const entry = find(c, 'combat_alex_01').entry;
        if (p.value === null) {
            ok('「安全」档：chance 键从对象上真的消失了（不是 0 / 不是 null）',
                !('chance' in entry), '实际 = ' + JSON.stringify(entry.chance));
        } else {
            ok(`「${p.label}」档：落盘 chance = ${p.value}`,
                entry.chance === p.value, '实际 = ' + entry.chance);
        }
    }

    // 五档之间来回切，不能残留上一次的状态
    const c1 = setEncounterChance(mkCombats(), 'combat_alex_01', 1);
    const c2 = setEncounterChance(c1, 'combat_alex_01', null);
    ok('必遇 → 安全 再切一次：chance 键仍然消失（不残留）',
        !('chance' in find(c2, 'combat_alex_01').entry));
    const c3 = setEncounterChance(c2, 'combat_alex_01', 0.25);
    ok('安全 → 偶遇：chance 回来了且 = 0.25',
        find(c3, 'combat_alex_01').entry.chance === 0.25);

    // 非法的自定义值（手改 JSON 的人会写出来的）要被夹住
    ok('chance = 2（越界）被夹到 1',
        setEncounterChance(mkCombats(), 'combat_alex_01', 2).encounters[0].entry.chance === 1);
    ok('chance = -1（负数）被夹到 0（校验层会再判 error，这里只保证不写出更怪的值）',
        setEncounterChance(mkCombats(), 'combat_alex_01', -1).encounters[0].entry.chance === 0);
    ok('chance = NaN → 视作「安全」，删键（不写出 NaN 进 JSON）',
        !('chance' in setEncounterChance(mkCombats(), 'combat_alex_01', NaN).encounters[0].entry));

    // 只动目标那一场的 chance，别的不许被碰
    const cOnly = setEncounterChance(mkCombats(), 'combat_alex_01', 0.75);
    ok('改一场的概率不影响别的遭遇',
        find(cOnly, 'combat_alex_02').entry.chance === undefined
        && find(cOnly, 'combat_sam_01').entry.chance === 1);
}

// ===============================================================
console.log('\n=== 2. 新建遭遇：默认概率硬锚 0.5 ===');
// ===============================================================
{
    const before = mkCombats();
    const after = addEncounterAt(before, LOC, 'ALEX');
    ok('新增后 encounters 长度 3 → 4', after.encounters.length === 4,
        '实际 = ' + after.encounters.length);
    const fresh = after.encounters[3];
    ok('新遭遇落在本地点（locationId = 夹具地点）', fresh.entry.locationId === LOC);
    ok('新遭遇默认 chance 写死 0.5 —— 默认 0 是非法值，会当场造出过不了校验的数据',
        fresh.entry.chance === 0.5, '实际 = ' + fresh.entry.chance);
    ok('新遭遇的默认门槛 = minPollution 55 / minSanity 35（照现有内容的口径）',
        fresh.entry.minPollution === 55 && fresh.entry.minSanity === 35);
    ok('新遭遇 id 唯一（不与既有的三场冲突）',
        !before.encounters.some(e => e.id === fresh.id), fresh.id);
    ok('新遭遇 id 非空字符串', typeof fresh.id === 'string' && fresh.id.length > 0);
    ok('新遭遇带完整四块结算（onWin/onLoseSanity/onLoseTimeout/onRetreat）',
        ['onWin', 'onLoseSanity', 'onLoseTimeout', 'onRetreat']
            .every(k => fresh.rewards && typeof fresh.rewards[k] === 'object'));
    ok('新增不改动原有遭遇（前 3 场原样保留）',
        JSON.stringify(after.encounters.slice(0, 3)) === JSON.stringify(before.encounters));

    // 连加两场，id 也不能撞
    const two = addEncounterAt(after, LOC, 'ALEX');
    const ids = two.encounters.map(e => e.id);
    ok('连加两场后 id 仍然两两不同', new Set(ids).size === ids.length, ids.join(' / '));
}

// ===============================================================
console.log('\n=== 3. 未建模字段必须存活（编辑器不认识的字段不许被抹掉）===');
// ===============================================================
{
    const base = mkCombats();
    ok('夹具确实带上了未建模字段 ' + PROBE_KEY, base.encounters[0][PROBE_KEY] === 7);

    ok('改标题后未建模字段存活',
        find(patchEncounterFields(base, 'combat_alex_01', { title: '改过了' }), 'combat_alex_01')[PROBE_KEY] === 7);
    ok('改门槛后未建模字段存活',
        find(patchEncounterEntry(base, 'combat_alex_01', { minPollution: 70 }), 'combat_alex_01')[PROBE_KEY] === 7);
    ok('改概率后未建模字段存活',
        find(setEncounterChance(base, 'combat_alex_01', 0.25), 'combat_alex_01')[PROBE_KEY] === 7);
    ok('设成「安全」后未建模字段仍然存活（删的是 chance，不是整场重建）',
        find(setEncounterChance(base, 'combat_alex_01', null), 'combat_alex_01')[PROBE_KEY] === 7);

    // entry 层同样可能有未建模字段
    const withEntryProbe = structuredClone(base);
    withEntryProbe.encounters[0].entry.zzzEntryProbe = 3;
    ok('entry 层的未建模字段在改概率后存活',
        find(setEncounterChance(withEntryProbe, 'combat_alex_01', 0.75), 'combat_alex_01')
            .entry.zzzEntryProbe === 3);
    ok('entry 层的未建模字段在设「安全」后存活（delete 只删 chance）',
        find(setEncounterChance(withEntryProbe, 'combat_alex_01', null), 'combat_alex_01')
            .entry.zzzEntryProbe === 3);

    // 改门槛不能把 chance 弄丢
    ok('改 minPollution 后 chance 还在（0.5）',
        find(patchEncounterEntry(base, 'combat_alex_01', { minPollution: 60 }), 'combat_alex_01')
            .entry.chance === 0.5);
    ok('改 title 后 entry 原地不动（对象身份之外，值必须一致）',
        JSON.stringify(find(patchEncounterFields(base, 'combat_alex_01', { title: 'x' }), 'combat_alex_01').entry)
        === JSON.stringify(base.encounters[0].entry));

    // combats 顶层的未建模字段
    const withTopProbe = { ...base, zzzTopProbe: 99 };
    ok('combats 顶层的未建模字段在新增遭遇后存活',
        addEncounterAt(withTopProbe, LOC, 'ALEX').zzzTopProbe === 99);
    ok('combats 顶层未建模字段在删除遭遇后存活',
        removeEncounter(withTopProbe, 'combat_alex_01').zzzTopProbe === 99);
}

// ===============================================================
console.log('\n=== 4. 危险徽标由 chance 派生（绝不做成独立开关）===');
// ===============================================================
{
    ok('chance 缺席 → ⚪ 安全区', dangerBadgeOf(undefined).icon === '⚪',
        JSON.stringify(dangerBadgeOf(undefined)));
    ok('chance = 0.25 → 🟢 偶遇', dangerBadgeOf(0.25).icon === '🟢');
    ok('chance = 0.5 → 🟡 常见', dangerBadgeOf(0.5).icon === '🟡');
    ok('chance = 0.75 → 🟡 常见', dangerBadgeOf(0.75).icon === '🟡');
    ok('chance = 1 → 🔴 高危', dangerBadgeOf(1).icon === '🔴');
    ok('四档图标两两不同（⚪/🟢/🟡/🔴 是四个可区分状态）',
        new Set([dangerBadgeOf(undefined).icon, dangerBadgeOf(0.25).icon,
            dangerBadgeOf(0.5).icon, dangerBadgeOf(1).icon]).size === 4);
    // 派生 = 改概率徽标必须跟着变，不需要用户再动一个开关
    ok('同一场战斗改概率后徽标跟着变（派生，不是两个字段）',
        dangerBadgeOf(find(setEncounterChance(mkCombats(), 'combat_alex_01', 1), 'combat_alex_01').entry.chance).icon
        !== dangerBadgeOf(find(setEncounterChance(mkCombats(), 'combat_alex_01', 0.25), 'combat_alex_01').entry.chance).icon);
}

// ===============================================================
console.log('\n=== 5. 列表：直接复用 engine 的 encountersAtLocation（不写第二份 filter）===');
// ===============================================================
{
    const c = mkCombats();
    const at = listEncountersAt(c, LOC);
    ok('本地点取到 2 场', at.length === 2, '实际 = ' + at.length);
    ok('取到的两场 id = combat_alex_01 / combat_alex_02',
        at.map(e => e.id).join(',') === 'combat_alex_01,combat_alex_02', at.map(e => e.id).join(','));
    ok('别的地点只取到 1 场', listEncountersAt(c, OTHER_LOC).length === 1);
    ok('没有遭遇的地点 → 空数组（界面据此显示「未布置战斗（安全区）」）',
        listEncountersAt(c, 'DORM').length === 0);
    ok('地点 id 为空字符串 → 空数组（不抛）', listEncountersAt(c, '').length === 0);
    ok('encounters 缺失 → 空数组（不抛）', listEncountersAt({}, LOC).length === 0);
}

// ===============================================================
console.log('\n=== 6. 删除 / 复制 ===');
// ===============================================================
{
    const base = mkCombats();
    const del = removeEncounter(base, 'combat_alex_01');
    ok('删除后长度 3 → 2', del.encounters.length === 2, '实际 = ' + del.encounters.length);
    ok('被删的那场不在列表里', !del.encounters.some(e => e.id === 'combat_alex_01'));
    ok('删除不改动其它遭遇', JSON.stringify(del.encounters) === JSON.stringify(base.encounters.slice(1)));
    ok('删一个不存在的 id → 原样返回（不抛、不误删）',
        removeEncounter(base, 'NOPE').encounters.length === 3);

    const dup = duplicateEncounter(base, 'combat_alex_01');
    ok('复制后长度 3 → 4', dup.encounters.length === 4);
    const ids = dup.encounters.map(e => e.id);
    ok('复制后 4 个 id 两两不同', new Set(ids).size === 4, ids.join(' / '));
    ok('复制保留了原场（不是「改名」，是「多一场」）', ids.includes('combat_alex_01'), ids.join(' / '));
    const copy = dup.encounters.find(e => e.id.includes('copy'));
    ok('副本带「（副本）」后缀标题', copy && copy.title.includes('（副本）'), copy && copy.title);
    ok('副本带上了原对象的未建模字段', copy && copy[PROBE_KEY] === 7);
    ok('副本的 chance 与原对象一致（0.5）', copy && copy.entry.chance === 0.5);
    ok('副本紧跟在原对象之后（用户能在列表里一眼找到）',
        dup.encounters.findIndex(e => e.id.includes('copy')) === 1);
    // 深拷贝：改副本不能改到原对象
    const mutated = patchEncounterFields(dup, copy.id, { title: '改过的副本' });
    ok('副本是深拷贝：改副本不改原对象',
        find(mutated, 'combat_alex_01').title === '失控边缘：亚历克斯');
    ok('复制一个不存在的 id → 原样返回（不抛）',
        duplicateEncounter(base, 'NOPE').encounters.length === 3);
}

// ===============================================================
console.log('\n=== 7. 常驻入口：行动上的 startCombatId（挂上 / 摘掉）===');
// ===============================================================
{
    const mkLoc = () => ({
        id: LOC, name: '训练场', description: '', narrative: '',
        themeColor: '', zone: 'WARM_HEARTH', openHour: 0, closeHour: 24,
        travelStaminaCost: 0, entrySanityCost: 0,
        zzzLocProbe: 5,
        actions: [
            { id: 'a1', label: '观看训练', description: '', staminaCost: 5, timeCost: 1, changes: [], resultLog: '', zzzActionProbe: 1 },
            { id: 'a2', label: '找亚历克斯', description: '', staminaCost: 5, timeCost: 1, changes: [], resultLog: '（触发剧情）' },
        ],
    });

    const on = setActionStartCombatId(mkLoc(), 'a1', 'combat_alex_01');
    ok('挂上：a1.startCombatId = combat_alex_01', on.actions[0].startCombatId === 'combat_alex_01');
    ok('挂上后行动的未建模字段存活', on.actions[0].zzzActionProbe === 1);
    ok('挂上后地点的未建模字段存活', on.zzzLocProbe === 5);
    ok('挂上后别的行动不动', on.actions[1].startCombatId === undefined);
    ok('挂上改的是 a1，a2 原样', JSON.stringify(on.actions[1]) === JSON.stringify(mkLoc().actions[1]));

    const off = setActionStartCombatId(on, 'a1', '');
    ok('摘掉：startCombatId 键真的消失（不是变成空串）', !('startCombatId' in off.actions[0]),
        '实际 = ' + JSON.stringify(off.actions[0].startCombatId));
    ok('摘掉后行动其余字段原样（staminaCost 5 / id a1）',
        off.actions[0].id === 'a1' && off.actions[0].staminaCost === 5);

    const whitespace = setActionStartCombatId(on, 'a1', '   ');
    ok('只填空格 = 当作没填（不写出一个 id 为空格的战斗引用）',
        !('startCombatId' in whitespace.actions[0]));
    ok('挂一个不存在的行动 id → 原样返回（不抛）',
        JSON.stringify(setActionStartCombatId(mkLoc(), 'NOPE', 'x')) === JSON.stringify(mkLoc()));

    // 常驻草稿：id 唯一 + 自带 startCombatId
    const enc = find(mkCombats(), 'combat_alex_01');
    const draft = persistentActionDraftOf(mkLoc(), enc);
    ok('常驻草稿 id 不与既有行动撞', !mkLoc().actions.some(a => a.id === draft.id), draft.id);
    ok('常驻草稿自带 startCombatId = 该场战斗', draft.startCombatId === enc.id);
    ok('常驻草稿有按钮文字（用户看得见）', typeof draft.label === 'string' && draft.label.length > 0, draft.label);
    ok('常驻草稿 label 带上了战斗名', draft.label.includes(enc.title));
    const locWithDraft = mkLoc();
    locWithDraft.actions = [...locWithDraft.actions, draft];
    ok('同名战斗再挂一次，草稿 id 自动加后缀（不覆盖上一条）',
        persistentActionDraftOf(locWithDraft, enc).id !== draft.id);

    // 挂载情况反查（UI 显示「常驻 / 随机 / 一次性」全靠它）
    const locMounted = setActionStartCombatId(mkLoc(), 'a1', 'combat_alex_01');
    const m = mountsOfEncounter(enc, [locMounted], [{ id: 'E1', choices: [{ text: '进去', startCombatId: 'combat_alex_01' }] }]);
    ok('mountsOfEncounter：查到常驻挂载（行动 a1）', m.persistentActionId === 'a1');
    ok('mountsOfEncounter：查到随机（entry 有 chance）', m.random === true);
    ok('mountsOfEncounter：查到一次性（事件 E1 的选项）',
        m.eventRefs.length === 1 && m.eventRefs[0].eventId === 'E1');
    const mSafe = mountsOfEncounter(find(mkCombats(), 'combat_alex_02'), [locMounted], []);
    ok('没挂任何东西的战斗：常驻 null / 随机 false / 一次性 空',
        mSafe.persistentActionId === null && mSafe.random === false && mSafe.eventRefs.length === 0);
}

// ===============================================================
console.log('\n=== 8. 所在地点（locationId）可挪 + 僵尸遭遇兜底 ===');
// ===============================================================
{
    const base = mkCombats();

    // 挪地点：这场从 LOC 消失、出现在 OTHER_LOC
    const moved = patchEncounterEntry(base, 'combat_alex_01', { locationId: OTHER_LOC });
    ok('改 locationId 后不再出现在原地点列表里',
        listEncountersAt(moved, LOC).every(e => e.id !== 'combat_alex_01'));
    ok('改 locationId 后出现在新地点列表里',
        listEncountersAt(moved, OTHER_LOC).some(e => e.id === 'combat_alex_01'));
    ok('挪地点只动 locationId，chance / 门槛原样',
        find(moved, 'combat_alex_01').entry.chance === 0.5
        && find(moved, 'combat_alex_01').entry.minPollution === 55);
    ok('挪地点后未建模字段存活', find(moved, 'combat_alex_01')[PROBE_KEY] === 7);
    ok('挪地点不动别的遭遇',
        JSON.stringify(find(moved, 'combat_alex_02').entry) === JSON.stringify(base.encounters[1].entry));

    // 僵尸遭遇：locationId 指向一个不存在的地点
    const locs = [{ id: LOC }, { id: OTHER_LOC }];
    ok('没有僵尸时（三场都挂真实地点）→ 空数组', orphanEncountersOf(base, locs).length === 0);
    const zombie = patchEncounterEntry(base, 'combat_alex_01', { locationId: 'NO_SUCH_PLACE' });
    const zo = orphanEncountersOf(zombie, locs);
    ok('locationId 挂到不存在的地点 → 被认成僵尸，列得出',
        zo.length === 1 && zo[0].id === 'combat_alex_01', zo.map(e => e.id).join(','));
    ok('僵尸遭遇不出现在任何真实地点的列表里（所以它才叫僵尸）',
        listEncountersAt(zombie, LOC).every(e => e.id !== 'combat_alex_01')
        && listEncountersAt(zombie, OTHER_LOC).every(e => e.id !== 'combat_alex_01'));
    // 挪回真实地点后不再是僵尸 —— 闸必须双向，不能只进不出
    const healed = patchEncounterEntry(zombie, 'combat_alex_01', { locationId: LOC });
    ok('把僵尸挪回真实地点 → 从僵尸列表里消失（双向）',
        orphanEncountersOf(healed, locs).length === 0);
    ok('治好后重新出现在该地点的列表里',
        listEncountersAt(healed, LOC).some(e => e.id === 'combat_alex_01'));

    // 边界：locationId 缺失 / 空串 同样是僵尸（引擎 roll 不到，编辑器也看不到）
    const noLoc = patchEncounterEntry(base, 'combat_alex_02', { locationId: '' });
    ok('locationId 为空串 → 也算僵尸（不是被当成「已指定」）',
        orphanEncountersOf(noLoc, locs).some(e => e.id === 'combat_alex_02'));
    ok('地点列表为空 → 所有遭遇都是僵尸（不抛）',
        orphanEncountersOf(base, []).length === 3);
    ok('locations 为 undefined → 所有遭遇都是僵尸（不抛）',
        orphanEncountersOf(base, undefined).length === 3);
}

console.log('\n=== 全局系数与档位（globals / tiers 的编辑器写入点） ===');
{
    const base = mkCombats();

    // --- 键清单锚定：契约是 16 个键，多一个少一个都必须红 ---
    // 期望值写死字面量清单（不从被测模块的字段名 import 后再数长度）。
    const EXPECTED_KEYS = [
        'roundLimit', 'successLine',
        'sootheBase', 'empathyDiv', 'cravingDiv', 'shieldDiv', 'sootheMin',
        'pacifyShieldCut', 'pacifyBase', 'pacifyCravingDiv',
        'guardReduce', 'guardRecoverBase', 'guardRecoverShieldDiv',
        'damageBase', 'brutalityDiv', 'shieldingDamageScale',
    ];
    ok('全局系数表单覆盖且只覆盖契约的 16 个键',
        JSON.stringify(COMBAT_GLOBAL_FIELDS.map(f => f.key)) === JSON.stringify(EXPECTED_KEYS),
        COMBAT_GLOBAL_FIELDS.map(f => f.key).join(','));
    ok('唯一允许小数的系数是 guardReduce（契约：其余全部整数）',
        COMBAT_GLOBAL_FIELDS.filter(f => !f.integer).map(f => f.key).join(',') === 'guardReduce');
    ok('每个系数都有中文名与说明（给用户看的，不能留空）',
        COMBAT_GLOBAL_FIELDS.every(f => f.label.trim() !== '' && f.hint.trim() !== ''));

    // --- patchCombatGlobal：输入解析与护栏 ---
    const full = {
        ...base,
        globals: {
            roundLimit: 12, successLine: 40, sootheBase: 2, empathyDiv: 25,
            cravingDiv: 15, shieldDiv: 20, sootheMin: 1, pacifyShieldCut: 25,
            pacifyBase: 1, pacifyCravingDiv: 30, guardReduce: 0.35,
            guardRecoverBase: 2, guardRecoverShieldDiv: 25, damageBase: 8,
            brutalityDiv: 10, shieldingDamageScale: 200, zzzProbe: 9,
        },
    };
    const g1 = patchCombatGlobal(full, 'roundLimit', '20');
    ok('填 20 → roundLimit 变成 20', g1.globals.roundLimit === 20, '实际 ' + g1.globals.roundLimit);
    ok('改一个系数，其余 15 个与未建模字段原样存活',
        g1.globals.successLine === 40 && g1.globals.shieldingDamageScale === 200 && g1.globals.zzzProbe === 9);
    ok('tiers / encounters 不被碰',
        g1.tiers === full.tiers && g1.encounters === full.encounters);

    ok('整数字段填小数 12.7 → 取整 13',
        patchCombatGlobal(full, 'roundLimit', '12.7').globals.roundLimit === 13);
    ok('guardReduce 允许小数 0.5 原样保留',
        patchCombatGlobal(full, 'guardReduce', '0.5').globals.guardReduce === 0.5);
    ok('空串 → 原样返回（输入框半成品不落盘）',
        patchCombatGlobal(full, 'roundLimit', '') === full);
    ok('非数字 → 原样返回', patchCombatGlobal(full, 'roundLimit', 'abc') === full);
    ok('除数填 0 → 夹到护栏下限 1（0 会除零）',
        patchCombatGlobal(full, 'empathyDiv', '0').globals.empathyDiv === 1);
    ok('回合上限填 999 → 夹到护栏上限 50',
        patchCombatGlobal(full, 'roundLimit', '999').globals.roundLimit === 50);
    ok('减伤系数填 2 → 夹到 0.95',
        patchCombatGlobal(full, 'guardReduce', '2').globals.guardReduce === 0.95);

    // --- patchCombatTier：只动目标档 ---
    const t0 = {
        ...base,
        tiers: [
            { maxPollution: 40, regen: 0, label: '冷静', zzzProbe: 1 },
            { maxPollution: 60, regen: 1, label: '躁动' },
            { maxPollution: 80, regen: 2, label: '狂化' },
            { maxPollution: 100, regen: 3, label: '暴走' },
        ],
    };
    const t1 = patchCombatTier(t0, 1, { regen: 5 });
    ok('改第 2 档的 regen → 5，其余档原样',
        t1.tiers[1].regen === 5 && t1.tiers[0].regen === 0 && t1.tiers[3].regen === 3);
    ok('改档位时该档的未建模字段存活', patchCombatTier(t0, 0, { regen: 9 }).tiers[0].zzzProbe === 1);
    ok('globals / encounters 不被碰', t1.globals === t0.globals && t1.encounters === t0.encounters);

    // --- tierProblemsOf：与校验层同口径的派生提示 ---
    ok('合法 4 档 → 无提示', tierProblemsOf(t0.tiers).length === 0);
    ok('3 档 → 报长度', tierProblemsOf(t0.tiers.slice(0, 3)).some(p => p.includes('4 档')));
    const badOrder = patchCombatTier(t0, 1, { maxPollution: 30 }).tiers;
    ok('上界不递增 → 报出来', tierProblemsOf(badOrder).some(p => p.includes('必须大于')));
    const badTop = patchCombatTier(t0, 3, { maxPollution: 99 }).tiers;
    ok('末档上界不是 100 → 报出来', tierProblemsOf(badTop).some(p => p.includes('100')));
}

console.log('\n=== 9. 开场白与结算收益（编辑器写入点） ===');
{
    const base = mkCombats();

    // --- 开场白：走 patchEncounterFields 通用通道，但不许动 rewards / entry ---
    const withNarr = patchEncounterFields(base, 'combat_alex_01', { startNarrative: '新的开场白。' });
    ok('改开场白 → startNarrative 落盘',
        withNarr.encounters[0].startNarrative === '新的开场白。');
    ok('改开场白不动 rewards / entry / 未建模字段',
        withNarr.encounters[0].rewards === base.encounters[0].rewards
        && withNarr.encounters[0].entry === base.encounters[0].entry
        && withNarr.encounters[0][PROBE_KEY] === 7);

    // --- 键清单锚定：4 个结局 × 8 个数值字段，期望值写死字面量 ---
    ok('结局块清单锚定 = onWin / onLoseSanity / onLoseTimeout / onRetreat',
        JSON.stringify(REWARD_OUTCOMES.map(o => o.key))
        === JSON.stringify(['onWin', 'onLoseSanity', 'onLoseTimeout', 'onRetreat']),
        REWARD_OUTCOMES.map(o => o.key).join(','));
    ok('收益字段清单锚定 = 7 项增减 + timeCost（setFlags / nextEventId 明确不建模）',
        JSON.stringify(REWARD_FIELDS.map(f => f.key))
        === JSON.stringify(['pollutionDelta', 'craving', 'paranoia', 'brutality',
            'playerEmpathy', 'playerShielding', 'playerMerit', 'timeCost']),
        REWARD_FIELDS.map(f => f.key).join(','));
    ok('每个结局与字段都有中文名（给用户看的，不能留空）',
        REWARD_OUTCOMES.every(o => o.label.trim() !== '')
        && REWARD_FIELDS.every(f => f.label.trim() !== ''));

    // --- patchEncounterReward：解析 / 护栏 / 未建模字段存活 ---
    const rich = mkCombats();
    rich.encounters[0].rewards = {
        onWin: { pollutionDelta: 0, craving: 3, timeCost: 2, setFlags: { flag_a: true }, nextEventId: 'EVT_X', zzzProbe: 5 },
        onLoseSanity: { pollutionDelta: 8, timeCost: 2 },
        onLoseTimeout: { pollutionDelta: 4, timeCost: 2 },
        onRetreat: { pollutionDelta: 0, timeCost: 1 },
    };
    const r1 = patchEncounterReward(rich, 'combat_alex_01', 'onWin', 'craving', '5');
    ok('胜利块的好感 3 → 5', r1.encounters[0].rewards.onWin.craving === 5);
    ok('同块的 setFlags / nextEventId / 未建模字段原样存活',
        r1.encounters[0].rewards.onWin.setFlags.flag_a === true
        && r1.encounters[0].rewards.onWin.nextEventId === 'EVT_X'
        && r1.encounters[0].rewards.onWin.zzzProbe === 5);
    ok('其余三个结局块不被碰',
        r1.encounters[0].rewards.onLoseSanity === rich.encounters[0].rewards.onLoseSanity
        && r1.encounters[0].rewards.onLoseTimeout === rich.encounters[0].rewards.onLoseTimeout
        && r1.encounters[0].rewards.onRetreat === rich.encounters[0].rewards.onRetreat);
    ok('别的遭遇不被碰', r1.encounters[1] === rich.encounters[1]);

    ok('空串 → 原样返回（输入框半成品不落盘）',
        patchEncounterReward(rich, 'combat_alex_01', 'onWin', 'craving', '') === rich);
    ok('非数字 → 原样返回',
        patchEncounterReward(rich, 'combat_alex_01', 'onWin', 'craving', 'abc') === rich);
    ok('填 12.7 → 取整 13',
        patchEncounterReward(rich, 'combat_alex_01', 'onWin', 'craving', '12.7').encounters[0].rewards.onWin.craving === 13);
    ok('填 -7 → 允许负数（减收益）',
        patchEncounterReward(rich, 'combat_alex_01', 'onWin', 'craving', '-7').encounters[0].rewards.onWin.craving === -7);
    ok('填 999 → 夹到护栏上限 100',
        patchEncounterReward(rich, 'combat_alex_01', 'onWin', 'craving', '999').encounters[0].rewards.onWin.craving === 100);
    ok('耗时填 99 → 夹到 24',
        patchEncounterReward(rich, 'combat_alex_01', 'onWin', 'timeCost', '99').encounters[0].rewards.onWin.timeCost === 24);

    // --- 坏形状兜底：结局块缺失 / rewards 整个缺失都不崩 ---
    const noBlock = mkCombats();   // 夹具的 rewards 只有 onWin 一块
    const r2 = patchEncounterReward(noBlock, 'combat_alex_01', 'onRetreat', 'timeCost', '3');
    ok('撤退块不存在 → 补一块再写入，不崩',
        r2.encounters[0].rewards.onRetreat.timeCost === 3
        && r2.encounters[0].rewards.onWin.timeCost === 2);
    const noRewards = mkCombats();
    delete noRewards.encounters[0].rewards;
    ok('rewards 整个缺失 → 补全再写入，不崩',
        patchEncounterReward(noRewards, 'combat_alex_01', 'onWin', 'craving', '4').encounters[0].rewards.onWin.craving === 4);
}

console.log(`\n===== verify-combat-form 结果：${pass} 通过 / ${fail} 失败 =====`);
if (fail > 0) {
    console.log('✘ 战斗表单断言失败 —— 「此处战斗」的表单更新逻辑有一条不合格，禁止放行本次构建。');
    process.exit(1);
}
console.log('✔ 战斗表单（概率五档 / 新建默认 / 未建模字段存活 / 徽标派生 / 增删改 / 常驻挂载 / 开场白与结算收益）断言全部通过');
process.exit(0);
