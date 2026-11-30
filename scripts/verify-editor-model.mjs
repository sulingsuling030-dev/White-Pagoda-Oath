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

/**
 * 老草稿 = chats 出现之前的老草稿形状：7 个键（含 labels）。
 * 这是真实形状 —— chats 入库前一版的编辑器保存草稿时正是写这 7 个键，
 * 之后新增的 chats 必须由 fillDoc 兜底，否则老草稿保存就报「整体不是对象」。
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
    ok('fillDoc({}) 六个后加键全部兜底（calendar / combats / labels / chats / evaluations / missions）',
        !!empty.calendar && !!empty.combats && !!empty.labels && !!empty.chats && !!empty.evaluations && !!empty.missions);
    const fixedLegacy = M.fillDoc(LEGACY_DOC);
    const evalIssues = M.validateContentDoc(fixedLegacy).filter(i => i.at === 'evaluations' || i.at.startsWith('evaluations.'));
    ok('fillDoc(LEGACY_DOC) 迁移后 evaluations 无 error/warn', evalIssues.length === 0, JSON.stringify(evalIssues));
    const missionIssues = M.validateContentDoc(fixedLegacy).filter(i => i.at === 'missions' || i.at.startsWith('missions.'));
    ok('fillDoc(LEGACY_DOC) 迁移后 missions 无 error/warn', missionIssues.length === 0, JSON.stringify(missionIssues));
    const files = M.docToDataFiles(fixedLegacy);
    ok('导出文件数 = 10（第 10 个是 missions.json）', files.length === 10, String(files.length));
    ok('导出清单里有 data/labels.json', files.some(f => f.path === 'data/labels.json'));
    ok('导出清单里有 data/chats.json', files.some(f => f.path === 'data/chats.json'));
    ok('导出清单里有 data/evaluations.json', files.some(f => f.path === 'data/evaluations.json'));
    ok('导出清单里有 data/missions.json', files.some(f => f.path === 'data/missions.json'));
    const labelsFile = files.find(f => f.key === 'labels');
    ok('labels.json 文本可 JSON.parse，且 stamina 显示名 = 体力',
        !!labelsFile && JSON.parse(labelsFile.json).player.stamina === '体力');
    const chatsFile = files.find(f => f.key === 'chats');
    ok('chats.json 文本可 JSON.parse，且 ALEX.initial.prompt = 「有事？」',
        !!chatsFile && JSON.parse(chatsFile.json).chats.ALEX.initial.prompt === '有事？');
    const evalFile = files.find(f => f.key === 'evaluations');
    ok('evaluations.json 文本可 JSON.parse 且包含 plans 数组',
        !!evalFile && Array.isArray(JSON.parse(evalFile.json).plans));
    const missionFile = files.find(f => f.key === 'missions');
    ok('missions.json 文本可 JSON.parse 且包含 missions 数组',
        !!missionFile && Array.isArray(JSON.parse(missionFile.json).missions));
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

console.log(`\n===== verify-editor-model 结果：${pass} 通过 / ${fail} 失败 =====`);
if (fail > 0) {
    console.log('✘ 编辑器文档迁移断言失败 —— 老草稿可能再次在保存时报「labels/chats: 整体不是对象」');
    process.exit(1);
}
console.log('✔ 编辑器文档迁移（老草稿补键）断言全部通过');
