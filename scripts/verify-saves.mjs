// ============================================================
// scripts/verify-saves.mjs — 存档链路断言网（常驻回归）
//
// 第 2 批整改（堵数据丢失）的固化脚本之一，对应体检报告 H3/H13：
//   1. 导入校验：坏输入必须 {ok:false,reason} 而不是 throw，缺哪个字段说清楚
//   2. 版本策略：v > SAVE_VERSION 硬阻断；更低版本 / 裸 GameState / 旧 v1 数组兼容不阻断
//   3. check 指纹不匹配只警告不阻断（手写改存档是合理需求）
//   4. 老档合并：Record<CharacterId, Character> 按 key 浅合并（不是数组），
//      新角色补齐、旧数值不丢、已下线角色保留
//   5. localStorage 裸数组（v1）→ {v,slots} 信封迁移不丢档
//
// 为什么是 .mjs 却要 --experimental-strip-types：断言直接实跑
// engine/saveSchema.ts（被测对象本身），不引测试框架、零 npm 依赖。
// 该模块是纯逻辑（不 import React、不碰 DOM），node 才装得进来 —— 这是
// 第 2 批硬约束 5 的落点，别把校验逻辑挪回 .tsx。
//
// 用法：node --experimental-strip-types scripts/verify-saves.mjs
//   （失败条数 > 0 时 exit 1；已接进 npm test 与 build-with-log.mjs [1.5]）
// ============================================================

import {
    SAVE_VERSION, canonicalJson, fnv1a32, fingerprintOfJsonText,
    validateImportedSave, reconcileCharacters, buildSaveFile,
    parseSaveBank, serializeSaveBank, SAVE_SLOT_COUNT,
    SAVE_TOP_LEVEL_KEYS, deepMergePlain,
} from '../engine/saveSchema.ts';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
    if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { fail++; console.log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

// ---- 构造一个最小的合法 GameState（不 import types.ts：它有 enum，node 装不进来；
//      校验层本来就只认「字段形状」，不认类型标注，所以形状对就够了） ----
const mkState = (charExtra = {}) => ({
    currentScreen: 'MAP',
    player: { name: '向导A', day: 3, stamina: 80, role: '向导' },
    characters: { ALEX: { id: 'ALEX', name: '亚力克斯', craving: 42, paranoia: 50 }, ...charExtra },
    currentHour: 8,
    currentLocationId: null,
    logHistory: [{ id: 'l1', day: 1, timeStr: '08:00', text: 'x', type: 'system' }],
    weather: 'SUNNY',
    flags: {},
});

console.log('\n--- 1. canonicalJson / fnv1a32 ---');
ok('canonicalJson 排序 key 稳定',
    canonicalJson({ b: 1, a: 2 }) === canonicalJson({ a: 2, b: 1 }),
    canonicalJson({ b: 1, a: 2 }));
ok('canonicalJson 递归排序', canonicalJson({ z: { d: 1, c: [3, { y: 1, x: 2 }] } }) === '{"z":{"c":[3,{"x":2,"y":1}],"d":1}}');
ok('顺序不同但内容相同 → 指纹相同',
    fingerprintOfJsonText('{"b":1,"a":2}').fp === fingerprintOfJsonText('{"a": 2,\n "b": 1}').fp);
ok('内容不同 → 指纹不同',
    fingerprintOfJsonText('{"b":1,"a":2}').fp !== fingerprintOfJsonText('{"b":1,"a":3}').fp);
ok('fnv1a32 是 8 位十六进制', /^[0-9a-f]{8}$/.test(fnv1a32('hello')), fnv1a32('hello'));
ok('坏 JSON 不抛异常，返回 ok:false', fingerprintOfJsonText('{oops').ok === false);

console.log('\n--- 2. 存档导入校验 ---');
const cases = [
    ['null', null],
    ['数字', 42],
    ['字符串', 'abc'],
    ['缺 player', { characters: { ALEX: {} } }],
    ['缺 characters', { player: { name: 'x' } }],
    ['characters 是数组', { player: { name: 'x' }, characters: [{ id: 'ALEX' }] }],
    ['characters 是 null', { player: { name: 'x' }, characters: null }],
    ['未来版本信封', { kind: 'WT_SAVE', v: SAVE_VERSION + 1, data: mkState(), check: 'x' }],
    // D2 / QA TC-17：信封缺 v 或 v 非数字 = 构造损坏，必须硬拒（data 本身是合法的，
    // 拒绝只能来自版本号——这正是这条断言要钉死的点）
    ['信封缺 v 字段', { kind: 'WT_SAVE', data: mkState(), check: 'x' }],
    ['信封 v 是字符串', { kind: 'WT_SAVE', v: '2', data: mkState(), check: 'x' }],
    ['信封 v 是 null', { kind: 'WT_SAVE', v: null, data: mkState(), check: 'x' }],
];
for (const [name, input] of cases) {
    const r = validateImportedSave(input);
    ok(`拒绝：${name}`, r.ok === false, r.ok === false ? '' : '（竟然放行了）');
    if (r.ok === false) console.log('      reason: ' + r.reason);
}

const goodEnv = { kind: 'WT_SAVE', v: SAVE_VERSION, exportedAt: '2026-01-01T00:00:00.000Z', app: '白塔誓约', data: mkState() };
goodEnv.check = fingerprintOfJsonText(JSON.stringify(goodEnv.data)).fp;
const rEnv = validateImportedSave(goodEnv);
ok('合法新信封 → true', rEnv.ok === true, rEnv.ok ? 'checkMatched=' + String(rEnv.checkMatched) : String(rEnv));

const tampered = JSON.parse(JSON.stringify(goodEnv));
tampered.data.player.day = 999;
const rTamper = validateImportedSave(tampered);
ok('被手改的存档只警告不阻断', rTamper.ok === true && rTamper.checkMatched === false && rTamper.warn.some(w => w.includes('手改')),
    rTamper.ok ? JSON.stringify(rTamper.warn) : String(rTamper));

const rBare = validateImportedSave(mkState());
ok('裸 GameState → true', rBare.ok === true && rBare.shape === 'bare', rBare.ok ? rBare.shape : String(rBare));

const rOld = validateImportedSave({ v: 1, slots: [null, { id: 1, timestamp: 1, summary: 's', data: mkState() }] });
ok('旧 v1 槽位表 → true', rOld.ok === true && rOld.shape === 'legacy-bank', rOld.ok ? rOld.shape : String(rOld));

const rArr = validateImportedSave([{ id: 0, timestamp: 1, summary: 's', data: mkState() }]);
ok('旧 v1 裸数组 → true', rArr.ok === true, rArr.ok ? rArr.shape : String(rArr));

const rNoV = validateImportedSave({ kind: 'WT_SAVE', data: mkState(), check: 'x' });
ok('信封缺 v：文案说「缺少版本号」、不提 v0（D2）',
    rNoV.ok === false && rNoV.reason.includes('缺少版本号') && !rNoV.reason.includes('v0'),
    rNoV.ok === false ? rNoV.reason : '（竟然放行了）');
ok('信封缺 v：是硬拒（hard），不是走兼容分支', rNoV.ok === false && rNoV.hard === true);

const rLowV = validateImportedSave({ kind: 'WT_SAVE', v: 1, data: mkState() });
ok('低版本信封 → 兼容不阻断', rLowV.ok === true && rLowV.warn.some(w => w.includes('兼容')), rLowV.ok ? JSON.stringify(rLowV.warn) : String(rLowV));

const rNoLog = validateImportedSave((({ logHistory, ...rest }) => rest)(mkState()));
ok('缺 logHistory → 自动补 []', rNoLog.ok === true && Array.isArray(rNoLog.data.logHistory) && rNoLog.data.logHistory.length === 0);

console.log('\n--- 3. 角色合并（Record 按 key，不是数组）---');
const INITIAL = {
    ALEX: { id: 'ALEX', name: '亚力克斯', craving: 0, paranoia: 50, shielding: 10 },
    SAMUEL: { id: 'SAMUEL', name: '塞缪尔', craving: 0, paranoia: 50, shielding: 10 },
    ZERO: { id: 'ZERO', name: '零', craving: 0, paranoia: 50, shielding: 10 },
    NEWONE: { id: 'NEWONE', name: '新角色', craving: 0, paranoia: 50, shielding: 10 },
};
const oldSave = {
    ALEX: { id: 'ALEX', name: '亚力克斯', craving: 77, paranoia: 20 },   // 改过的值要保留
    RETIRED: { id: 'RETIRED', name: '已下线角色', craving: 5 },            // 基准里没有 → 保留
};
const rec = reconcileCharacters(INITIAL, oldSave);
const keys = Object.keys(rec.merged);
ok('key 集合 ⊇ INITIAL 全部 key', Object.keys(INITIAL).every(k => keys.includes(k)), keys.join(','));
ok('旧档已有的值被保留（ALEX.craving=77）', rec.merged.ALEX.craving === 77 && rec.merged.ALEX.paranoia === 20);
ok('新增字段走缺省（ALEX.shielding=10）', rec.merged.ALEX.shielding === 10);
ok('缺失的角色被补齐（addedIds 含 SAMUEL/ZERO/NEWONE）',
    ['SAMUEL', 'ZERO', 'NEWONE'].every(k => rec.addedIds.includes(k)), rec.addedIds.join(','));
ok('已下线角色保留不删', rec.merged.RETIRED && rec.merged.RETIRED.craving === 5 && rec.extraIds.includes('RETIRED'));
ok('合并结果不是数组', !Array.isArray(rec.merged));
const recNull = reconcileCharacters(INITIAL, null);
ok('saved 为 null → 全部走基准', Object.keys(recNull.merged).length === Object.keys(INITIAL).length);
const recArr = reconcileCharacters(INITIAL, [{ id: 'ALEX' }]);
ok('saved 是数组 → 不崩，全部走基准', Object.keys(recArr.merged).length === Object.keys(INITIAL).length);

console.log('\n--- 4. localStorage 信封 v1→v2 迁移不丢档 ---');
// 契约锚定断言：SAVE_VERSION 是「已经发布到玩家手里的存档文件协议号」，
// 不是实现内部常量 —— 误改它会让老档全部走错分支。所以这里必须写死协议号，
// 绝不能写 SAVE_VERSION 跟随实现（那就成了「实现改错、门禁跟着变绿」，
// 红=红自验时正是这条暴露了这个问题）。要 bump 版本，必须连这里一起改。
//
// v2 → v3：GameState 新增顶层字段 combatDaily（战斗当日额度）。
// v3 → v4：**删除**该字段（v1.0 N5：不要次数限制）。删顶层字段名一样要 bump ——
// 这条锚的意义就是逼改的人想一遍。本次不需要迁移逻辑：v3 从未对外发布，
// 老档里那份 combatDaily 由 D3 白名单自然剥掉。
// v4 → v5：GameState 新增顶层字段 completedEvaluationIds（已结算月度考核节点）。
// v5 → v6：GameState 新增顶层字段 missionStates（多任务并行与时限状态表）。
ok('SAVE_VERSION 锚定 = 6（信封协议号，bump 版本须连本断言与迁移逻辑一起改）', SAVE_VERSION === 6,
    '实际值 = ' + SAVE_VERSION);
// D5 锚定：槽位数是玩家可见的 UI 契约（存/读档界面画了几个格子），
// 也是本文件多处 slots.length 断言的基准。之前只有跟随实现的 === SAVE_SLOT_COUNT
//（实现改错门禁不红），这里必须写死 3。
ok('SAVE_SLOT_COUNT 锚定 = 3（存档槽位数是玩家可见的 UI 契约，改动须连 UI 与本断言一起）',
    SAVE_SLOT_COUNT === 3, '实际值 = ' + SAVE_SLOT_COUNT);
const legacy = JSON.stringify([null, { id: 1, timestamp: 111, summary: 'Day 2', data: mkState() }, null]);
const bank = parseSaveBank(legacy);
ok('裸数组被识别为 v1 旧档', bank.migrated === true);
ok('迁移后槽位 2 仍在', bank.slots[1] !== null && bank.slots[1].summary === 'Day 2');
ok('槽位数量补齐到 ' + SAVE_SLOT_COUNT, bank.slots.length === SAVE_SLOT_COUNT);
const round = parseSaveBank(serializeSaveBank(bank.slots));
ok('往返无损（summary 一致）', round.slots[1] && round.slots[1].summary === 'Day 2');
ok('新信封带 v=6（写死：这是已发布协议号，不跟随 SAVE_VERSION）', JSON.parse(serializeSaveBank(bank.slots)).v === 6);
ok('坏 JSON 不抛异常', parseSaveBank('{bad').slots.length === SAVE_SLOT_COUNT);
ok('null 不抛异常', parseSaveBank(null).slots.length === SAVE_SLOT_COUNT);

console.log('\n--- 5. 导出文件内容 ---');
const file = JSON.parse(buildSaveFile({ id: 1, timestamp: 2, summary: 'Day 3', data: mkState() }, 1700000000000));
ok('导出含 kind/WT_SAVE', file.kind === 'WT_SAVE');
ok('导出含 v=6（写死：同上，协议号不跟随实现）', file.v === 6);
ok('导出含 exportedAt ISO', typeof file.exportedAt === 'string' && !Number.isNaN(Date.parse(file.exportedAt)));
ok('导出含 check', /^[0-9a-f]{8}$/.test(file.check));
ok('导出含 playerName/day/summary', file.playerName === '向导A' && file.day === 3 && file.summary === 'Day 3');
ok('导出 check 能通过 round-trip 校验', validateImportedSave(file).checkMatched === true);

console.log('\n--- 6. D3 未知顶层字段剥离 ---');
// 锚定：白名单长度写死 19 —— 它决定了「哪些字段会被写回 localStorage」，
// 多一个少一个都是静默丢/脏数据，必须盯着（不能跟随实现长度）
// 19 → 20：v3 新增 combatDaily → 20 → 19：v4 删除它。
// ⚠️ 这条锚本身就是「删字段必须显式改白名单」的守卫，绝不能因为
// 「反正断言数会少一条」而把它删掉 —— 拆守卫换绿，门禁立刻失效。
// 21 个顶层键（v6 新增 missionStates）。
ok('SAVE_TOP_LEVEL_KEYS 长度锚定 = 21（GameState 顶层键白名单，增删字段须连本断言一起改）',
    SAVE_TOP_LEVEL_KEYS.length === 21, '实际 = ' + SAVE_TOP_LEVEL_KEYS.length);
for (const key of ['player', 'characters', 'flags', 'completedEventIds', 'completedEvaluationIds', 'missionStates', 'logHistory']) {
    ok('白名单含「' + key + '」', SAVE_TOP_LEVEL_KEYS.includes(key));
}
// 负向：删掉的字段不许再出现在白名单里（留着 = 脏数据一代代传下去）
ok('白名单不含已删除的 combatDaily（v1.0 N5：不要次数限制）',
    !SAVE_TOP_LEVEL_KEYS.includes('combatDaily'));
ok('白名单无重复键', new Set(SAVE_TOP_LEVEL_KEYS).size === SAVE_TOP_LEVEL_KEYS.length);

// 阳性对照：一份「当前版本完整存档」round-trip 后必须一个字段都不丢
const fullState = { ...mkState() };
for (const key of SAVE_TOP_LEVEL_KEYS) if (!(key in fullState)) fullState[key] = null;
const fullKeysBefore = Object.keys(fullState).sort().join(',');
const rFull = validateImportedSave(fullState);
ok('完整存档：剥离数 = 0（不能误伤正常存档）',
    rFull.ok === true && rFull.droppedKeys.length === 0,
    rFull.ok ? JSON.stringify(rFull.droppedKeys) : String(rFull));
ok('完整存档：白名单 20 个键一个都不少',
    rFull.ok === true && SAVE_TOP_LEVEL_KEYS.every(k => k in rFull.data));
ok('完整存档：键集合与输入完全一致',
    rFull.ok === true && Object.keys(rFull.data).sort().join(',') === fullKeysBefore);

// 负例：未知字段必须被剥离，且要如实告诉用户丢了什么
const junkState = { ...mkState(), zzzJunk: 1, anotherJunk: 'x' };
const rJunk = validateImportedSave(junkState);
ok('未知字段被剥离（zzzJunk / anotherJunk 不在结果里）',
    rJunk.ok === true && !('zzzJunk' in rJunk.data) && !('anotherJunk' in rJunk.data));
ok('droppedKeys 如实上报被丢的键名',
    rJunk.ok === true && rJunk.droppedKeys.includes('zzzJunk') && rJunk.droppedKeys.includes('anotherJunk'),
    rJunk.ok ? JSON.stringify(rJunk.droppedKeys) : '');
ok('warn 里有「N 个不认识的字段已忽略」且点名',
    rJunk.ok === true && rJunk.warn.some(w => w.includes('不认识的字段已忽略') && w.includes('zzzJunk')),
    rJunk.ok ? JSON.stringify(rJunk.warn) : '');
const junkEnv = { kind: 'WT_SAVE', v: SAVE_VERSION, data: { ...mkState(), zzzJunk: 1 } };
junkEnv.check = fingerprintOfJsonText(JSON.stringify(junkEnv.data)).fp;
const rJunkEnv = validateImportedSave(junkEnv);
ok('信封形态同样剥离未知字段', rJunkEnv.ok === true && !('zzzJunk' in rJunkEnv.data) && rJunkEnv.droppedKeys.includes('zzzJunk'));

console.log('\n--- 7. D6 角色深合并（嵌套对象不再被整体覆盖）---');
const baseChar = { id: 'A', name: 'base', shield: 1, profile: { age: 20, tag: 'base-tag' }, tags: [1, 2, 3] };
const rec2 = reconcileCharacters({ A: baseChar }, { A: { id: 'A', name: 'saved', profile: { age: 33 } } });
ok('顶层：老档值覆盖（name=saved）', rec2.merged.A.name === 'saved');
ok('顶层：基准新字段补上（shield=1）', rec2.merged.A.shield === 1);
ok('嵌套对象：老档值覆盖（profile.age=33）', rec2.merged.A.profile.age === 33);
ok('嵌套对象：基准新增子字段保留（profile.tag=base-tag）', rec2.merged.A.profile.tag === 'base-tag');
const rec3 = reconcileCharacters({ A: { ...baseChar, tags: [1, 2, 3] } }, { A: { id: 'A', tags: [9] } });
ok('数组整体替换，不逐元素合并（tags=[9]）', JSON.stringify(rec3.merged.A.tags) === '[9]',
    JSON.stringify(rec3.merged.A.tags));
ok('deepMergePlain：两边非对象 → 取 saved', deepMergePlain(1, 2) === 2);
ok('deepMergePlain：saved 是数组 → 整体替换', JSON.stringify(deepMergePlain({ a: 1 }, [7, 8])) === '[7,8]');
ok('deepMergePlain：saved 的 undefined 不冲掉 base', deepMergePlain({ a: 1 }, { a: undefined }).a === 1);
ok('deepMergePlain：base 有、saved 无的键保留', deepMergePlain({ a: 1, b: 2 }, { a: 9 }).b === 2);
ok('deepMergePlain：三层也合并', deepMergePlain({ x: { y: { z: 1, w: 2 } } }, { x: { y: { z: 9 } } }).x.y.w === 2);

console.log(`\n===== verify-saves 结果：${pass} 通过 / ${fail} 失败 =====`);
if (fail > 0) {
    console.log('✘ 存档链路断言失败 —— 存档可能在静默丢数据，禁止放行本次构建。');
    process.exit(1);
}
console.log('✔ 存档链路断言全部通过');
process.exit(0);
