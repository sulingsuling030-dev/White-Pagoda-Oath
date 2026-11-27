// ============================================================
// scripts/verify-editor-model.mjs — 编辑器数据模型断言（常驻回归）
//
// 起因（线上 bug，2026-11-12）：用户在编辑器里点保存，弹出
//   「数据结构体检发现 1 个错误：· labels: 整体不是对象」
// 根因不是 labels 数据坏了，而是**老草稿迁移漏了一个键**：
// 老草稿（labels 这个第 7 个数据文件存在之前存下的 localStorage 草稿）里没有
// labels 字段，而 editor/model.ts 的 fillDoc 只补了 calendar/combats，
// doc.labels 是 undefined → 保存前的结构校验把这当成「坏数据」。
//
// 这类 bug 的特征：tsc 全绿、npm test 全绿，只有真人在浏览器里点保存才会撞到。
// 所以这里补上网：**拿磁盘上真实的 6 个数据文件拼一份「老草稿」**，
// 断言 ①它会复现用户看到的那条错 ②fillDoc 之后不再有 labels 相关的错。
//
// 期望值来源（整改纪律第 1 条）：直接读 content/data/*.json 与写死字面量，
// 不引用被测模块导出的常量。
//
// 用法：node scripts/verify-editor-model.mjs（失败 > 0 时 exit 1；已接进 npm test）
// ============================================================

import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLE = join(ROOT, 'logs', 'editor-model-verify-bundle.mjs');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
    if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { fail++; console.log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

await build({
    entryPoints: [join(ROOT, 'scripts', 'editor-model-verify-entry.ts')],
    bundle: true, format: 'esm', platform: 'node',
    outfile: BUNDLE, logLevel: 'silent',
});
const M = await import(pathToFileURL(BUNDLE).href + '?t=' + Date.now());

// 独立期望来源：磁盘上的 data/*.json（不经被测模块）
const readJson = (name) => JSON.parse(readFileSync(join(ROOT, 'content', 'data', name), 'utf8'));
const LABELS_JSON = readJson('labels.json');
const CHATS_JSON = readJson('chats.json');
const TIDES_JSON = readJson('tides.json');

/**
 * 老草稿 = chats/tides 这些数据文件出现之前的老草稿形状：7 个键（含 labels）。
 * 这是真实形状 —— chats 入库前一版的编辑器保存草稿时正是写这 7 个键，
 * 之后新增的 chats / tides 都必须由 fillDoc 兜底，否则老草稿保存就报「整体不是对象」。
 */
const LEGACY_DOC = {
    events: readJson('events.json'),
    unlocks: readJson('unlocks.json'),
    characters: readJson('characters.json'),
    locations: readJson('locations.json'),
    calendar: readJson('calendar.json'),
    combats: readJson('combats.json'),
    labels: readJson('labels.json'),
};

const labelsIssues = (issues) => issues.filter(i => i.at === 'labels' || i.at.startsWith('labels.'));
const chatsIssues = (issues) => issues.filter(i => i.at === 'chats' || i.at.startsWith('chats.'));
const tidesIssues = (issues) => issues.filter(i => i.at === 'tides' || i.at.startsWith('tides.'));

// ---------------------------------------------------------------
console.log('=== 1. 老草稿体检：labels 已就位，chats 缺键必须被如实报出来 ===');
// ---------------------------------------------------------------
{
    const issues = M.validateContentDoc(LEGACY_DOC);
    ok('未迁移的老草稿 labels 相关 error = 0（老草稿本身已带 labels）',
        labelsIssues(issues).filter(i => i.level === 'error').length === 0,
        JSON.stringify(labelsIssues(issues).slice(0, 2)));
    const bad = chatsIssues(issues);
    ok('未迁移的老草稿确实有 chats 结构错误（且只有「整体不是对象」这一条）',
        bad.length === 1 && bad[0].text === '整体不是对象',
        JSON.stringify(bad.map(i => `${i.level}:${i.at}:${i.text}`).slice(0, 2)));
    ok('该错误被标成 error（会拦保存，不是 warn）',
        bad.every(i => i.level === 'error'));
}

// ---------------------------------------------------------------
console.log('\n=== 2. fillDoc 迁移后：labels 相关错误必须归零 ===');
// ---------------------------------------------------------------
{
    const fixed = M.fillDoc(LEGACY_DOC);
    ok('fillDoc 后 labels 是对象', fixed.labels !== null && typeof fixed.labels === 'object' && !Array.isArray(fixed.labels));
    const issues = labelsIssues(M.validateContentDoc(fixed));
    ok('fillDoc 后 labels 相关 error = 0', issues.filter(i => i.level === 'error').length === 0,
        JSON.stringify(issues.slice(0, 2)));
    ok('fillDoc 后 labels 相关 warn = 0', issues.filter(i => i.level === 'warn').length === 0,
        JSON.stringify(issues.slice(0, 2)));
    ok('补上来的内容 = 磁盘 labels.json（内置快照）',
        JSON.stringify(fixed.labels) === JSON.stringify(LABELS_JSON));
    ok('写死字面量交叉核对：player.stamina 的显示名是「体力」',
        fixed.labels.player.stamina === '体力',
        fixed.labels.player.stamina);
    ok('写死字面量交叉核对：characters.craving 的显示名是「好感」',
        fixed.labels.characters.craving === '好感',
        fixed.labels.characters.craving);
    ok('迁移不动原有内容：events 条数保持',
        fixed.events.length === LEGACY_DOC.events.length,
        `期望 ${LEGACY_DOC.events.length} / 实际 ${fixed.events.length}`);
    ok('迁移不动原有内容：calendar / combats 保持磁盘值',
        JSON.stringify(fixed.calendar) === JSON.stringify(LEGACY_DOC.calendar)
        && JSON.stringify(fixed.combats) === JSON.stringify(LEGACY_DOC.combats));
}

// ---------------------------------------------------------------
console.log('\n=== 3. 用户改过的 labels 不能被内置快照盖掉 ===');
// ---------------------------------------------------------------
{
    const customized = M.fillDoc({
        ...LEGACY_DOC,
        labels: { version: 2, player: { stamina: '耐力值' }, characters: { craving: '眷恋' } },
    });
    ok('自定义 player 分区保留', customized.labels.player.stamina === '耐力值', customized.labels.player.stamina);
    ok('自定义 characters 分区保留', customized.labels.characters.craving === '眷恋', customized.labels.characters.craving);
    ok('自定义 version 保留', customized.labels.version === 2, String(customized.labels.version));

    const onlyPlayer = M.fillDoc({ ...LEGACY_DOC, labels: { player: { stamina: '耐力值' } } });
    ok('只写了 player、缺 characters → 只补缺失的那一块',
        onlyPlayer.labels.player.stamina === '耐力值'
        && onlyPlayer.labels.characters.craving === '好感',
        JSON.stringify(onlyPlayer.labels.characters));

    const badVersion = M.fillDoc({ ...LEGACY_DOC, labels: { version: 'x', player: {}, characters: {} } });
    ok('version 不是数字 → 回落到内置版本号（1）', badVersion.labels.version === 1, String(badVersion.labels.version));
}

// ---------------------------------------------------------------
console.log('\n=== 4. 坏形状兜底：不能让编辑器白屏 / 保存崩 ===');
// ---------------------------------------------------------------
{
    for (const [name, value] of [['字符串', 'oops'], ['数组', []], ['null', null], ['数字', 7]]) {
        let threw = false;
        let got = null;
        try { got = M.fillDoc({ ...LEGACY_DOC, labels: value }).labels; } catch { threw = true; }
        ok(`labels = ${name} 不抛错且补成内置快照`,
            !threw && got && got.player && got.player.stamina === '体力',
            threw ? '抛错' : JSON.stringify(got && got.player));
    }
}

// ---------------------------------------------------------------
console.log('\n=== 5. chats：fillDoc 迁移后，chats 相关错误必须归零 ===');
// ---------------------------------------------------------------
{
    const fixed = M.fillDoc(LEGACY_DOC);
    ok('fillDoc 后 chats 是对象', fixed.chats !== null && typeof fixed.chats === 'object' && !Array.isArray(fixed.chats));
    const issues = chatsIssues(M.validateContentDoc(fixed));
    ok('fillDoc 后 chats 相关 error = 0', issues.filter(i => i.level === 'error').length === 0,
        JSON.stringify(issues.slice(0, 2)));
    ok('fillDoc 后 chats 相关 warn = 0', issues.filter(i => i.level === 'warn').length === 0,
        JSON.stringify(issues.slice(0, 2)));
    ok('补上来的内容 = 磁盘 chats.json（内置快照）',
        JSON.stringify(fixed.chats) === JSON.stringify(CHATS_JSON));
    ok('写死字面量交叉核对：ALEX.initial.prompt = 「有事？」',
        fixed.chats.chats.ALEX.initial.prompt === '有事？',
        fixed.chats.chats.ALEX.initial.prompt);
    ok('迁移不动原有内容：events 条数保持',
        fixed.events.length === LEGACY_DOC.events.length,
        `期望 ${LEGACY_DOC.events.length} / 实际 ${fixed.events.length}`);
    ok('迁移不动原有内容：labels 保持磁盘值',
        JSON.stringify(fixed.labels) === JSON.stringify(LEGACY_DOC.labels));
}

// ---------------------------------------------------------------
console.log('\n=== 6. chats：用户改过的树不被盖掉 / 坏形状兜底 ===');
// ---------------------------------------------------------------
{
    const customized = M.fillDoc({
        ...LEGACY_DOC,
        chats: { version: 1, chats: { ALEX: { initial: { prompt: '自定义的开场白', options: [{ text: '早', reply: '嗯', nextState: 'initial' }] } } } },
    });
    ok('自定义对话树保留（不被内置快照盖掉）',
        customized.chats.chats.ALEX.initial.prompt === '自定义的开场白',
        customized.chats.chats.ALEX.initial.prompt);
    ok('自定义里没有的树不会被塞回来（SAMUEL 仍缺席）',
        customized.chats.chats.SAMUEL === undefined);

    for (const [name, value] of [['字符串', 'oops'], ['数组', []], ['null', null], ['数字', 7]]) {
        let threw = false;
        let got = null;
        try { got = M.fillDoc({ ...LEGACY_DOC, chats: value }).chats; } catch { threw = true; }
        ok(`chats = ${name} 不抛错且补成内置快照`,
            !threw && got && got.chats && got.chats.ALEX && got.chats.ALEX.initial.prompt === '有事？',
            threw ? '抛错' : JSON.stringify(got && got.chats && Object.keys(got.chats)));
    }
}

// ---------------------------------------------------------------
console.log('\n=== 7. 空草稿 / 导出文件清单 ===');
// ---------------------------------------------------------------
{
    const empty = M.fillDoc({});
    ok('fillDoc({}) 五个后加键全部兜底（calendar / combats / labels / chats / tides）',
        !!empty.calendar && !!empty.combats && !!empty.labels && !!empty.chats && !!empty.tides);
    const files = M.docToDataFiles(M.fillDoc(LEGACY_DOC));
    ok('导出文件数 = 9（第 9 个是 tides.json）', files.length === 9, String(files.length));
    ok('导出清单里有 data/labels.json', files.some(f => f.path === 'data/labels.json'));
    ok('导出清单里有 data/chats.json', files.some(f => f.path === 'data/chats.json'));
    ok('导出清单里有 data/tides.json', files.some(f => f.path === 'data/tides.json'));
    const labelsFile = files.find(f => f.key === 'labels');
    ok('labels.json 文本可 JSON.parse，且 stamina 显示名 = 体力',
        !!labelsFile && JSON.parse(labelsFile.json).player.stamina === '体力');
    const chatsFile = files.find(f => f.key === 'chats');
    ok('chats.json 文本可 JSON.parse，且 ALEX.initial.prompt = 「有事？」',
        !!chatsFile && JSON.parse(chatsFile.json).chats.ALEX.initial.prompt === '有事？');
    const tidesFile = files.find(f => f.key === 'tides');
    ok('tides.json 文本可 JSON.parse，且 version=1、含 tides 数组',
        !!tidesFile && JSON.parse(tidesFile.json).version === 1 && Array.isArray(JSON.parse(tidesFile.json).tides));
}

// ---------------------------------------------------------------
console.log('\n=== 7b. tides 老草稿迁移：缺 tides 键必须被 fillDoc 兜底（D-03） ===');
// ---------------------------------------------------------------
{
    // 未迁移：LEGACY_DOC 缺 tides，validateTides 会如实报「整体不是对象」
    const bad = tidesIssues(M.validateContentDoc(LEGACY_DOC));
    ok('未迁移老草稿有 tides 结构错误（整体不是对象）',
        bad.length === 1 && bad[0].text === '整体不是对象' && bad[0].level === 'error',
        JSON.stringify(bad.map(i => `${i.level}:${i.at}:${i.text}`)));

    const fixed = M.fillDoc(LEGACY_DOC);
    ok('fillDoc 后 tides 是对象', fixed.tides !== null && typeof fixed.tides === 'object' && !Array.isArray(fixed.tides));
    const after = tidesIssues(M.validateContentDoc(fixed));
    ok('fillDoc 后 tides 相关 error = 0', after.filter(i => i.level === 'error').length === 0,
        JSON.stringify(after.filter(i => i.level === 'error').slice(0, 3)));
    ok('补上来的 tides = 磁盘 tides.json（内置快照）',
        JSON.stringify(fixed.tides) === JSON.stringify(TIDES_JSON));
    ok('迁移不动原有内容：events / chats 保持磁盘值',
        fixed.events.length === LEGACY_DOC.events.length && JSON.stringify(fixed.chats) === JSON.stringify(CHATS_JSON));

    // 用户改过的 tides 不被盖掉
    const custom = M.fillDoc({ ...LEGACY_DOC, tides: { version: 1, globals: {}, bondTiers: [], defyBehaviors: {}, sootheRules: {}, pollutionRising: {}, tides: [], sentinelMeta: {}, labels: {} } });
    ok('用户改过的 tides 不被内置快照盖掉', (custom.tides.tides || []).length === 0);

    // 坏形状兜底
    for (const value of [null, [], 'x', 42]) {
        let threw = false;
        let got;
        try { got = M.fillDoc({ ...LEGACY_DOC, tides: value }).tides; } catch { threw = true; }
        ok(`tides = ${JSON.stringify(value)} 不抛错且补成内置快照`,
            !threw && got && got.version === 1 && Array.isArray(got.tides),
            threw ? '抛错' : JSON.stringify(got && got.version));
    }
}

// ---------------------------------------------------------------
console.log('\n=== 8. 后续剧情一键新建：枚举一致性 + 写入点 ===');
// 期望值全写死字面量，不引用被测模块的导出常量（整改纪律第 1 条）。
// ---------------------------------------------------------------
{
    const typesSrc = readFileSync(join(ROOT, 'types.ts'), 'utf8');
    const validateSrc = readFileSync(join(ROOT, 'content', 'validateContent.ts'), 'utf8');
    const formSrc = readFileSync(join(ROOT, 'editor', 'EventForm.tsx'), 'utf8');
    const appSrc = readFileSync(join(ROOT, 'editor', 'EditorApp.tsx'), 'utf8');
    const listSrc = readFileSync(join(ROOT, 'editor', 'EventList.tsx'), 'utf8');

    ok('types.ts：EventTrigger 写死含 NONE 分支', /\{\s*type:\s*'NONE'\s*\}/.test(typesSrc));
    ok('validateContent.ts：TRIGGER_TYPES 写死含 NONE',
        /new Set\(\['ACTION',\s*'THRESHOLD',\s*'ENTER',\s*'NONE'\]\)/.test(validateSrc));
    ok('EventForm：触发下拉有 NONE 档（锚到 value 字面量）', /value:\s*'NONE'/.test(formSrc));
    ok('EventForm：下拉 onChange 有 NONE 分支', /t === 'NONE'[\s\S]{0,80}type:\s*'NONE'/.test(formSrc));
    ok('EventForm：「＋新建后续」按钮的 onClick 绑到 onCreateFollowup',
        /onClick=\{onCreateFollowup\}[\s\S]{0,200}?＋新建后续/.test(formSrc));
    ok('EditorApp：createFollowupEvent 写死 trigger NONE',
        /createFollowupEvent[\s\S]{0,1000}?trigger:\s*\{\s*type:\s*'NONE'\s*\}/.test(appSrc));
    ok('EditorApp：createFollowupEvent 自动回填 nextEventId',
        /createFollowupEvent[\s\S]{0,800}?nextEventId:\s*id/.test(appSrc));
    ok('EditorApp：EventForm 调用处传入 onCreateFollowup',
        /onCreateFollowup=\{createFollowupEvent\}/.test(appSrc));
    ok('EventList：NONE 徽标存在（缺了会在列表里渲染 undefined）',
        /NONE:\s*\{\s*label:/.test(listSrc));

    const doc = M.fillDoc({
        events: [
            { id: 'EV_A', title: '前', narrative: 'n', trigger: { type: 'NONE' }, choices: [{ text: 'go', nextEventId: 'EV_B' }] },
            { id: 'EV_B', title: '后', narrative: 'n', trigger: { type: 'NONE' }, choices: [{ text: 'ok' }] },
        ],
    });
    const evErrors = M.validateContentDoc(doc).filter(i => i.level === 'error' && /^events\[/.test(i.at));
    ok('校验层：NONE 事件 + nextEventId 链不产生 events 错误',
        evErrors.length === 0, JSON.stringify(evErrors));
}

// ---------------------------------------------------------------
console.log('\n=== 9. 轮次 D：tideForm 原子写入 → docToDataFiles → 回读 tides.json（四件套闭环） ===');
// 独立期望值全部写死字面量，不引用被测模块导出的常量。
// ---------------------------------------------------------------
{
    const tid = 'tide_tutorial_night1';
    let t = JSON.parse(JSON.stringify(TIDES_JSON));
    const tideOf = (x, id = tid) => x.tides.find(z => z.id === id);
    const allCharKeys = (x, id) => {
        const found = [];
        if (x.sentinelMeta?.[id]) found.push('sentinelMeta');
        for (const z of x.tides ?? []) {
            if (z.eligibilityOverrides?.[id]) found.push(`${z.id}.eligibilityOverrides`);
            if (z.tutorialOverrides?.[id]) found.push(`${z.id}.tutorialOverrides`);
            if (z.tutorialSetup?.forcedRoster?.includes(id)) found.push(`${z.id}.forcedRoster`);
            for (const b of ['onWin', 'onLoseSanity', 'onLoseLine', 'onLoseTimeout', 'onRetreat']) {
                if (z.rewards?.[b]?.perSentinelChanges?.[id]) found.push(`${z.id}.${b}.perSentinelChanges`);
            }
        }
        return found;
    };

    // --- 表1 / 表4 全局参数 ---
    t = M.patchTideGlobal(t, 'base', '60');
    ok('patchTideGlobal：BASE 70 → 60', t.globals.base === 60, String(t.globals.base));
    t = M.patchTideGlobal(t, 'kCraving', '0.45');
    ok('patchTideGlobal：小数系数按两位落盘', t.globals.kCraving === 0.45, String(t.globals.kCraving));
    const kept = t.globals.base;
    t = M.patchTideGlobal(t, 'base', '');
    ok('patchTideGlobal：空串不写（输入框半成品不落盘）', t.globals.base === kept);
    t = M.setTideGlobalFlag(t, 'masteryOn', true);
    ok('setTideGlobalFlag：增强公式开关 = true', t.globals.masteryOn === true);

    // --- 表2 羁绊分档：无 obeyBonus ---
    t = M.patchBondTier(t, 0, { label: '陌生·改', strengthScale: 0.66 });
    ok('patchBondTier：档位名 + 强度系数写入', t.bondTiers[0].label === '陌生·改' && t.bondTiers[0].strengthScale === 0.66);
    const bondLen = t.bondTiers.length;
    t = M.addBondTier(t);
    ok('addBondTier：分档 +1', t.bondTiers.length === bondLen + 1);
    t = M.removeBondTier(t, bondLen);
    ok('removeBondTier：分档恢复', t.bondTiers.length === bondLen);
    ok('bondTiers 全程无 obeyBonus（第五轮拍板删除）',
        t.bondTiers.every(x => !Object.prototype.hasOwnProperty.call(x, 'obeyBonus')));

    // --- 表3 抗命行为 ---
    const dkey = 'STRIKE_DEFY';
    t = M.patchDefy(t, dkey, { log: '自定义抗命文案' });
    ok('patchDefy：抗命文案写入', t.defyBehaviors[dkey].log === '自定义抗命文案');
    const changeLen = t.defyBehaviors[dkey].changes.length;
    t = M.addDefyChange(t, dkey);
    ok('addDefyChange：效果 +1', t.defyBehaviors[dkey].changes.length === changeLen + 1);
    t = M.patchDefyChange(t, dkey, changeLen, { value: -7 });
    ok('patchDefyChange：效果数值 = -7', t.defyBehaviors[dkey].changes[changeLen].value === -7);
    t = M.removeDefyChange(t, dkey, changeLen);
    ok('removeDefyChange：效果恢复', t.defyBehaviors[dkey].changes.length === changeLen);

    // --- 表13 / 表14 全局默认 ---
    t = M.patchSootheRule(t, 'soothePerRound', '12');
    ok('patchSootheRule：每回合降幅 = 12', t.sootheRules.soothePerRound === 12);
    t = M.patchSootheRule(t, 'sootheObeyBonus', '15');
    ok('patchSootheRule：sootheObeyBonus = 15（非羁绊加成）', t.sootheRules.sootheObeyBonus === 15);
    t = M.patchSootheRule(t, 'sootheWindowRounds', '4');
    ok('patchSootheRule：窗口填 4 确实落盘 4（当场报错，不静默夹成 3）', t.sootheRules.sootheWindowRounds === 4);
    t = M.patchSootheRule(t, 'sootheWindowRounds', '3');
    ok('patchSootheRule：窗口 3 合法', t.sootheRules.sootheWindowRounds === 3);
    t = M.patchPollutionRule(t, 'biteGain', '14');
    ok('patchPollutionRule：撕咬增幅 = 14', t.pollutionRising.biteGain === 14);
    t = M.patchPollutionRule(t, 'disableThreshold', '80');
    ok('patchPollutionRule：失能阈值 = 80', t.pollutionRising.disableThreshold === 80);

    // --- 表10 文案 ---
    t = M.setTideLabel(t, 'obey', '服从度·改');
    ok('setTideLabel：改已有文案', t.labels.obey === '服从度·改');
    t = M.setTideLabel(t, 'new_label', '新文案');
    ok('setTideLabel：加新文案键', t.labels.new_label === '新文案');
    const labelLen = Object.keys(t.labels).length;
    t = M.setTideLabel(t, '', '无效');
    ok('setTideLabel：空键不写', Object.keys(t.labels).length === labelLen);

    // --- 表8 / 角色增删联动 ---
    const NEW = 'TEST_NEW_CHAR';
    t = M.addSentinelMeta(t, NEW);
    ok('addSentinelMeta：新角色默认中坚', t.sentinelMeta[NEW]?.position === 'MID');
    t = M.setSentinelMeta(t, NEW, { position: 'FRONT', tags: ['测试'], availableAtStart: false });
    ok('setSentinelMeta：站位/标签/开局可用写入',
        t.sentinelMeta[NEW].position === 'FRONT' && t.sentinelMeta[NEW].tags[0] === '测试' && t.sentinelMeta[NEW].availableAtStart === false);
    t = M.ensureCharacterConfig(t, NEW);
    ok('ensureCharacterConfig：每场非教程虫潮都有该角色的门槛覆写',
        t.tides.filter(z => !z.tutorial).every(z => !!z.eligibilityOverrides?.[NEW]));
    ok('ensureCharacterConfig：覆写初值 = 本场全局门槛',
        t.tides.filter(z => !z.tutorial).every(z => z.eligibilityOverrides[NEW].minCraving === z.eligibility.minCraving));

    // --- 表5 / 5c / 5b 每场六格 ---
    t = M.patchTideMeta(t, tid, { title: '第一夜·改', minDay: 2 });
    ok('patchTideMeta：标题 + minDay 写入', tideOf(t).title === '第一夜·改' && tideOf(t).minDay === 2);
    t = M.patchStrengthField(t, tid, 'waveCount', '4');
    t = M.patchStrengthField(t, tid, 'durabilityPerWave', '55');
    t = M.patchStrengthField(t, tid, 'attackScale', '1.3');
    ok('patchStrengthField：强度三格逐项写入',
        tideOf(t).strength.waveCount === 4 && tideOf(t).strength.durabilityPerWave === 55 && tideOf(t).strength.attackScale === 1.3);
    t = M.patchEligibilityField(t, tid, 'minCraving', '40');
    t = M.patchEligibilityField(t, tid, 'maxPollution', '65');
    t = M.patchEligibilityField(t, tid, 'maxParanoia', '70');
    ok('patchEligibilityField：上场条件三格逐项写入',
        tideOf(t).eligibility.minCraving === 40 && tideOf(t).eligibility.maxPollution === 65 && tideOf(t).eligibility.maxParanoia === 70);

    t = M.setEligibilityOverride(t, tid, 'ZERO', 'maxParanoia', '75');
    ok('setEligibilityOverride：按角色覆写固执上限', tideOf(t).eligibilityOverrides.ZERO?.maxParanoia === 75);
    t = M.removeEligibilityOverride(t, tid, 'ZERO');
    ok('removeEligibilityOverride：留空删整行（回到本场门槛）', !tideOf(t).eligibilityOverrides.ZERO);
    t = M.setEligibilityOverride(t, tid, 'GHOST', 'minCraving', '10');
    const roster = M.fillDoc(LEGACY_DOC).characters.concat([{ id: NEW }]);
    ok('orphanTideKeys：残留角色 id 只 warn 可查', M.orphanTideKeys(t, roster).includes('GHOST'));
    t = M.removeEligibilityOverride(t, tid, 'GHOST');

    // --- 表6 波次脚本 ---
    const waves0 = tideOf(t).waves.length;
    t = M.addWave(t, tid);
    ok('addWave：波次 +1', tideOf(t).waves.length === waves0 + 1);
    t = M.patchWave(t, tid, waves0, { pattern: 'MIST', durability: 50, announce: '测试波次' });
    ok('patchWave：攻击模式 / 耐久 / 文案写入',
        tideOf(t).waves[waves0].pattern === 'MIST' && tideOf(t).waves[waves0].durability === 50 && tideOf(t).waves[waves0].announce === '测试波次');
    t = M.removeWave(t, tid, waves0);
    ok('removeWave：波次恢复', tideOf(t).waves.length === waves0);

    // --- 表13/14 逐场覆写：清空 = 删键，不是写 0 ---
    t = M.setSootheOverride(t, tid, 'soothePerRound', '11');
    t = M.setPollutionOverride(t, tid, 'disableThreshold', '78');
    ok('逐场覆写 soothePerRound=11 / disableThreshold=78',
        tideOf(t).sootheRulesOverride?.soothePerRound === 11 && tideOf(t).pollutionRisingOverride?.disableThreshold === 78);
    t = M.setSootheOverride(t, tid, 'soothePerRound', '');
    ok('setSootheOverride：清空删键，不给 0 假开关', !('soothePerRound' in (tideOf(t).sootheRulesOverride ?? {})));

    // --- 表9 / 9b 教程覆盖 + 阈值联动 ---
    t = M.setTutorialOverride(t, tid, 'SAMUEL', {
        pollutionOverride: 90, sootheTeachingTarget: true, forceCommand: 'SOOTHE', obeyOverride: 36,
    });
    ok('setTutorialOverride：侵蚀覆盖 / 教学目标 / 强制档 / 服从覆盖写入',
        tideOf(t).tutorialOverrides.SAMUEL.pollutionOverride === 90
        && tideOf(t).tutorialOverrides.SAMUEL.sootheTeachingTarget === true
        && tideOf(t).tutorialOverrides.SAMUEL.forceCommand === 'SOOTHE'
        && tideOf(t).tutorialOverrides.SAMUEL.obeyOverride === 36);
    ok('联动校验：覆盖 90 ≥ 本场阈值 78 → 0 错', M.tutorialThresholdProblemsOf(t).length === 0);
    t = M.setTutorialOverride(t, tid, 'SAMUEL', { pollutionOverride: 60 });
    ok('联动校验：覆盖 60 < 阈值 78 → 当场报错', M.tutorialThresholdProblemsOf(t).length === 1,
        JSON.stringify(M.tutorialThresholdProblemsOf(t)));
    t = M.setTutorialOverride(t, tid, 'SAMUEL', { pollutionOverride: 90 });
    ok('联动校验：改回 90 → 报错归零', M.tutorialThresholdProblemsOf(t).length === 0);
    t = M.setTutorialStatOverride(t, tid, 'SAMUEL', 'paranoia', '55');
    ok('setTutorialStatOverride：固执覆盖 = 55', tideOf(t).tutorialOverrides.SAMUEL.statOverrides.paranoia === 55);
    t = M.setTutorialOverride(t, tid, 'SAMUEL', { pollutionOverride: 5 });
    ok('setTutorialOverride：pollution 不能从 statOverrides 侧门写入',
        tideOf(t).tutorialOverrides.SAMUEL.statOverrides.pollution === undefined);
    t = M.setTutorialOverride(t, tid, 'SAMUEL', { pollutionOverride: 90 });
    t = M.setForcedRoster(t, tid, ['ALEX', 'JULIAN', 'SAMUEL']);
    ok('setForcedRoster：强制名单写入', JSON.stringify(tideOf(t).tutorialSetup.forcedRoster) === JSON.stringify(['ALEX', 'JULIAN', 'SAMUEL']));
    t = M.setTutorialSetup(t, tid, 'teachingTiers', '3');
    t = M.setTutorialSetup(t, tid, 'guaranteedWin', true);
    ok('setTutorialSetup：教学三档 = 3 / 必胜 = true',
        tideOf(t).tutorialSetup.teachingTiers === 3 && tideOf(t).tutorialSetup.guaranteedWin === true);
    const steps0 = tideOf(t).tutorialSteps.length;
    t = M.addTutorialStep(t, tid);
    ok('addTutorialStep：教程回合 +1', tideOf(t).tutorialSteps.length === steps0 + 1);
    t = M.patchTutorialStep(t, tid, steps0, { hint: '测试提示' });
    ok('patchTutorialStep：提示文案写入', tideOf(t).tutorialSteps[steps0].hint === '测试提示');
    t = M.removeTutorialStep(t, tid, steps0);
    ok('removeTutorialStep：教程回合恢复', tideOf(t).tutorialSteps.length === steps0);

    // --- 表15 / 15b / 16 / 17 / 18（v2.1 两层指令与呈现配置）---
    t = M.patchForm(t, 'ASSAULT', { outputScale: 1.25 });
    ok('patchForm：强攻输出系数 1.2 → 1.25', t.forms.find(f => f.formId === 'ASSAULT').outputScale === 1.25);
    t = M.patchForm(t, 'ASSAULT', { outputScale: 1.2 });
    ok('patchForm：改回 1.2', t.forms.find(f => f.formId === 'ASSAULT').outputScale === 1.2);
    t = M.setFormUnlocked(t, 'SKIRMISH', true);
    ok('setFormUnlocked：游猎教程解锁翻 true', t.forms.find(f => f.formId === 'SKIRMISH').tutorialUnlocked === true);
    t = M.setFormUnlocked(t, 'SKIRMISH', false);
    ok('setFormUnlocked：改回 false', t.forms.find(f => f.formId === 'SKIRMISH').tutorialUnlocked === false);
    t = M.patchRoleThreshold(t, 'outputRoleMinBrutality', '65');
    ok('patchRoleThreshold：输出位戾气阈值 → 65', t.roleThresholds.outputRoleMinBrutality === 65);
    t = M.patchRoleThreshold(t, 'outputRoleMinBrutality', '60');
    t = M.patchSynergy(t, 'pincerScale', '1.35');
    ok('patchSynergy：夹击倍率 → 1.35', t.synergy.pincerScale === 1.35);
    t = M.patchSynergy(t, 'pincerScale', '1.3');
    t = M.patchHpPerUnit(t, '6');
    ok('patchHpPerUnit：单虫耐久折算 → 6', t.hpConfig.perUnit === 6);
    t = M.patchHpPerUnit(t, '5');
    t = M.patchHpMode(t, 'WAVE_LOCAL');
    ok('patchHpMode：口径切 WAVE_LOCAL', t.hpConfig.presentationMode === 'WAVE_LOCAL');
    t = M.patchHpMode(t, 'AGGREGATE');
    ok('patchHpMode：口径切回 AGGREGATE', t.hpConfig.presentationMode === 'AGGREGATE');
    t = M.patchHpTemplate(t, '第{N}波来袭·改');
    ok('patchHpTemplate：波次横幅模板写入', t.hpConfig.waveBannerTemplate === '第{N}波来袭·改');
    t = M.patchHpTemplate(t, '第{N}波虫潮涌来！');
    t = M.patchLogConfig(t, { logEvents: ['DAMAGE', 'DEFY', 'SOOTHE', 'WAVE'] });
    ok('patchLogConfig：logEvents 写入', JSON.stringify(t.logConfig.logEvents) === JSON.stringify(['DAMAGE', 'DEFY', 'SOOTHE', 'WAVE']));
    t = M.patchLogConfig(t, { logEvents: t.logConfig.logEvents.concat('DISABLE') });
    ok('patchLogConfig：追加 DISABLE', t.logConfig.logEvents.length === 5);

    // --- 表9 步骤机字段（v2.1）：stepId/phase/target/expectedAction/correctiveHint ---
    t = M.patchTutorialStep(t, tid, 0, {
        stepId: 'T1', phase: 'FORM', target: 'roster',
        expectedAction: 'CONFIRM_ROSTER', correctiveHint: '点【确认编队】',
    });
    const step0 = tideOf(t).tutorialSteps[0];
    ok('patchTutorialStep：步骤机五字段一次写入',
        step0.stepId === 'T1' && step0.phase === 'FORM' && step0.target === 'roster'
        && step0.expectedAction === 'CONFIRM_ROSTER' && step0.correctiveHint === '点【确认编队】');
    t = M.patchTutorialStep(t, tid, 0, { stepId: undefined, phase: undefined, target: undefined, expectedAction: undefined, correctiveHint: undefined });
    const cleared = tideOf(t).tutorialSteps[0];
    ok('patchTutorialStep：传 undefined 逐字段清除（值归 undefined）',
        cleared.stepId === undefined && cleared.phase === undefined && cleared.expectedAction === undefined);

    // --- 表7 五收益块（无 pollution）---
    t = M.patchRewardNumber(t, tid, 'onWin', 'lineDelta', '7');
    t = M.patchRewardNumber(t, tid, 'onWin', 'timeCost', '3');
    ok('patchRewardNumber：防线变化 7 / 耗时 3',
        tideOf(t).rewards.onWin.lineDelta === 7 && tideOf(t).rewards.onWin.timeCost === 3);
    t = M.setRewardNextEvent(t, tid, 'onWin', 'EV_TEST');
    ok('setRewardNextEvent：后续剧情 id 写入', tideOf(t).rewards.onWin.nextEventId === 'EV_TEST');
    t = M.setRewardNextEvent(t, tid, 'onWin', '');
    ok('setRewardNextEvent：留空 = null（不是空串）', tideOf(t).rewards.onWin.nextEventId === null);
    t = M.setRewardFlag(t, tid, 'onWin', 'test_flag', true);
    ok('setRewardFlag：flag 写入', tideOf(t).rewards.onWin.setFlags.test_flag === true);
    t = M.setPerSentinelChange(t, tid, 'onWin', 'ALEX', 'craving', '8');
    ok('setPerSentinelChange：好感 +8 写入',
        tideOf(t).rewards.onWin.perSentinelChanges.ALEX.some(c => c.stat === 'craving' && c.value === 8));
    const at = tideOf(t).rewards.onWin.perSentinelChanges.ALEX.findIndex(c => c.stat === 'craving');
    t = M.renameRewardStat(t, tid, 'onWin', 'perSentinel', 'ALEX', at, 'paranoia');
    ok('renameRewardStat：收益项换数值类型',
        tideOf(t).rewards.onWin.perSentinelChanges.ALEX[at].stat === 'paranoia');
    const beforePollution = JSON.stringify(tideOf(t).rewards.onWin.perSentinelChanges.ALEX);
    t = M.setPerSentinelChange(t, tid, 'onWin', 'ALEX', 'pollution', '5');
    ok('setPerSentinelChange：拒绝 pollution（假开关在函数层就堵死）',
        JSON.stringify(tideOf(t).rewards.onWin.perSentinelChanges.ALEX) === beforePollution);
    t = M.setPlayerChange(t, tid, 'onWin', 'merit', '9');
    ok('setPlayerChange：玩家名望 +9 写入',
        tideOf(t).rewards.onWin.playerChanges.some(c => c.stat === 'merit' && c.value === 9));
    const beforePlayer = JSON.stringify(tideOf(t).rewards.onWin.playerChanges);
    t = M.setPlayerChange(t, tid, 'onWin', 'pollution', '5');
    ok('setPlayerChange：拒绝 pollution', JSON.stringify(tideOf(t).rewards.onWin.playerChanges) === beforePlayer);
    const pi = tideOf(t).rewards.onWin.playerChanges.findIndex(c => c.stat === 'merit');
    t = M.renameRewardStat(t, tid, 'onWin', 'player', '', pi, 'empathy');
    ok('renameRewardStat：玩家收益换数值类型', tideOf(t).rewards.onWin.playerChanges[pi].stat === 'empathy');

    // --- 入口写入点：地点行动挂 tide id（留空删键）---
    const loc = { id: 'L_TEST', name: '测试地点', actions: [{ id: 'A_TEST', label: '行动' }] };
    const bound = M.setActionStartTideId(loc, 'A_TEST', tid);
    ok('setActionStartTideId：地点行动挂虫潮', bound.actions[0].startTideId === tid);
    const unbound = M.setActionStartTideId(bound, 'A_TEST', '');
    ok('setActionStartTideId：留空删键（不写空串）', !('startTideId' in unbound.actions[0]));

    // --- 角色改名 / 删除级联 ---
    const OLD = 'ALEX';
    const NEWID = 'ALEX_RENAMED';
    t = M.renameCharacterKey(t, OLD, NEWID);
    ok('renameCharacterKey：旧键在四张表 + forcedRoster 全部归零',
        allCharKeys(t, OLD).length === 0, JSON.stringify(allCharKeys(t, OLD)));
    ok('renameCharacterKey：新键在原值上继续生效',
        allCharKeys(t, NEWID).length >= 4 && !!t.sentinelMeta[NEWID]
        && tideOf(t).tutorialOverrides[NEWID].obeyOverride === 76);
    ok('renameCharacterKey：forcedRoster 字符串同步迁移',
        tideOf(t).tutorialSetup.forcedRoster.includes(NEWID));
    t = M.cascadeRemoveCharacter(t, NEWID);
    ok('cascadeRemoveCharacter：删角色后该 id 的所有配置键清空',
        allCharKeys(t, NEWID).length === 0, JSON.stringify(allCharKeys(t, NEWID)));
    ok('cascadeRemoveCharacter：其它角色配置不受影响', !!t.tutorialOverrides?.SAMUEL || !!tideOf(t).tutorialOverrides.SAMUEL);

    // --- startTideId 死链的编辑器 UI 提示（validateDoc）---
    const deadDoc = M.fillDoc({
        ...LEGACY_DOC,
        tides: t,
        events: [{ id: 'EV_DEAD', title: '死链事件', narrative: '', choices: [{ text: 'go', startTideId: 'NO_SUCH_TIDE' }], trigger: { type: 'NONE' } }],
        locations: [{ id: 'L_DEAD', name: '死链地点', actions: [{ id: 'A_DEAD', label: '按钮', startTideId: 'NO_SUCH_TIDE' }] }],
    });
    const deadIssues = M.validateDoc(deadDoc).filter(i => i.level === 'error' && /虫潮/.test(i.text));
    ok('validateDoc：事件选项 + 地点行动的 tide 死链各报 1 条 error',
        deadIssues.length === 2, JSON.stringify(deadIssues.map(i => i.text)));

    // --- 写入 → docToDataFiles → 回读落盘 JSON（闭环）---
    const finalDoc = { ...M.fillDoc(LEGACY_DOC), tides: t };
    const files = M.docToDataFiles(finalDoc);
    const out = JSON.parse(files.find(f => f.key === 'tides').json);
    ok('回读：globals.base = 60 / kCraving = 0.45 / masteryOn = true',
        out.globals.base === 60 && out.globals.kCraving === 0.45 && out.globals.masteryOn === true);
    ok('回读：bondTiers[0] = 陌生·改 + 0.66', out.bondTiers[0].label === '陌生·改' && out.bondTiers[0].strengthScale === 0.66);
    ok('回读：抗命文案 / 表13 / 表14 全部是改后的值',
        out.defyBehaviors[dkey].log === '自定义抗命文案'
        && out.sootheRules.soothePerRound === 12 && out.sootheRules.sootheObeyBonus === 15
        && out.pollutionRising.biteGain === 14 && out.pollutionRising.disableThreshold === 80);
    const outTide = out.tides.find(z => z.id === tid);
    ok('回读：本场强度三格 = 4 / 55 / 1.3',
        outTide.strength.waveCount === 4 && outTide.strength.durabilityPerWave === 55 && outTide.strength.attackScale === 1.3);
    ok('回读：本场上场门槛三格 = 40 / 65 / 70',
        outTide.eligibility.minCraving === 40 && outTide.eligibility.maxPollution === 65 && outTide.eligibility.maxParanoia === 70);
    ok('回读：教程侵蚀覆盖 90 / 教学目标 true / 强制档 SOOTHE / 固执覆盖 55',
        outTide.tutorialOverrides.SAMUEL.pollutionOverride === 90
        && outTide.tutorialOverrides.SAMUEL.sootheTeachingTarget === true
        && outTide.tutorialOverrides.SAMUEL.forceCommand === 'SOOTHE'
        && outTide.tutorialOverrides.SAMUEL.statOverrides.paranoia === 55);
    ok('回读：表14 逐场覆写 disableThreshold = 78（全局仍 80）',
        outTide.pollutionRisingOverride.disableThreshold === 78 && out.pollutionRising.disableThreshold === 80);
    ok('回读：五收益块改动落盘且无 pollution 变化项',
        outTide.rewards.onWin.lineDelta === 7 && outTide.rewards.onWin.timeCost === 3
        && outTide.rewards.onWin.setFlags.test_flag === true
        && !JSON.stringify(outTide.rewards).includes('"stat":"pollution"'));
    ok('回读：新角色 sentinelMeta 落盘', out.sentinelMeta[NEW]?.position === 'FRONT');
    ok('回读：tides.json 仍是第 9 个文件且可解析', files.length === 9 && files[8].key === 'tides' && !!out.tides.length);

    // --- 静态三件套：每个 tideForm 原子函数都有编辑器 UI 调用点 ---
    const formSrc = readFileSync(join(ROOT, 'editor', 'tideForm.ts'), 'utf8');
    const panelSrc = readFileSync(join(ROOT, 'editor', 'TidePanel.tsx'), 'utf8');
    const locSrc = readFileSync(join(ROOT, 'editor', 'LocationPanel.tsx'), 'utf8');
    const evSrc = readFileSync(join(ROOT, 'editor', 'EventForm.tsx'), 'utf8');
    const uiSrc = panelSrc + locSrc + evSrc;
    const exported = [...formSrc.matchAll(/export const (\w+)\s*=/g)].map(m => m[1]);
    const deadFns = exported.filter(name => !new RegExp(`\\b${name}\\b`).test(uiSrc));
    ok(`tideForm 全部 ${exported.length} 个原子函数都有编辑器 UI 调用点（无死函数）`,
        deadFns.length === 0, JSON.stringify(deadFns));
    ok('TidePanel：本场配置六格齐全（波数/耐久/系数 + 好感/侵蚀/固执）',
        ['TIDE_STRENGTH_FIELDS', 'TIDE_ELIGIBILITY_FIELDS', 'patchStrengthField', 'patchEligibilityField']
            .every(s => panelSrc.includes(s)));
    ok('TidePanel：没有结算±侵蚀输入（不提供假开关）',
        !/结算[^\n]{0,8}±\s*侵蚀\s*[（(]?\s*输入/.test(panelSrc));
    ok('bondTiers 表单元数据无 obeyBonus 输入',
        !/TIDE_BOND_FIELDS[\s\S]{0,400}?['"]obeyBonus['"]/.test(formSrc));
}

console.log(`\n===== verify-editor-model 结果：${pass} 通过 / ${fail} 失败 =====`);
if (fail > 0) {
    console.log('✘ 编辑器文档迁移断言失败 —— 老草稿可能再次在保存时报「labels/chats: 整体不是对象」');
    process.exit(1);
}
console.log('✔ 编辑器文档迁移（老草稿补键）断言全部通过');
