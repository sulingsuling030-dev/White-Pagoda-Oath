// ============================================================
// scripts/verify-backup.mjs — 备份轮转 / 四文件事务 / 来源裁决断言网（常驻回归）
//
// 第 2 批整改（堵数据丢失）的固化脚本之二，对应体检报告 H1/H4/F1。
// 断言的是「做反了就悄悄丢数据」的三件事，全用内存 mock 的目录句柄实跑
// editor/backupStore.ts（被测对象本身），不碰真实磁盘、零 npm 依赖：
//
//   1. 三代轮转：备份的必须是「写盘前读到的旧内容」——
//      连续 3 次保存后 bak3 必须等于开工前的原始字节（证明不是新内容）
//   2. 自动保存只写 bak1，不动 bak2/bak3（三代不被冲成同一份）
//   3. 事务写：第 3 个文件 createWritable 抛错 → 前 2 个字节不变、
//      第 4 个写入计数为 0、新建文件被 removeEntry 删回、
//      不支持删除时标记 needsManualDelete 并带 .bak 路径，如实上报
//   4. 坏输入不抛：语法坏的 JSON / 文件缺失 → 返回状态
//   5. 来源裁决：一致/sidecar 对上 → 不弹窗；有差异/缺失/坏 → 弹窗，
//      缺失与坏文件绝不参与「载入磁盘」
//   6. sidecar 指纹 round-trip：写盘后磁盘指纹 === sidecar 记录
//
// 用法：node --experimental-strip-types scripts/verify-backup.mjs
//   （失败条数 > 0 时 exit 1；已接进 npm test 与 build-with-log.mjs [1.5]）
// ============================================================

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
    planBackupWrites, backupGenOf, backupNameOf, readExistingBackups, listBackups,
    saveDataFilesTransactional, describeSaveFailure, scanDiskSource, decideContentSource,
    buildDocFromParts, substitutePart, DATA_FILES, BACKUP_GENS, buildSidecar,
} from '../editor/backupStore.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
    if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { fail++; console.log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

// ---------------- mock 目录句柄（内存文件系统；形状对齐 fsStore 的接口） ----------------
class MockDir {
    constructor(opts = {}) {
        this.opts = opts;
        this.files = new Map();
        this.mtime = new Map();
        this.writes = [];
        this.removed = [];
        this.counter = 0;
    }
    handle(relPath) {
        const self = this;
        return {
            createWritable: async () => {
                if (self.opts.failOn && self.opts.failOn.includes(relPath)) {
                    throw self.opts.errorFactory ? self.opts.errorFactory(relPath) : new Error('mock write fail: ' + relPath);
                }
                self.writes.push(relPath);
                let buf = '';
                return {
                    write: async (d) => { buf += d; },
                    close: async () => { self.files.set(relPath, buf); self.mtime.set(relPath, Date.now() + (++self.counter)); },
                };
            },
            getFile: async () => {
                const text = self.files.get(relPath);
                if (text === undefined) { const e = new Error('not found'); e.name = 'NotFoundError'; throw e; }
                return { text: async () => text, lastModified: self.mtime.get(relPath) ?? 0, name: relPath, size: text.length };
            },
            remove: async () => { self.removed.push(relPath); self.files.delete(relPath); },
        };
    }
    asDir() {
        const self = this;
        const d = {
            name: 'content',
            queryPermission: async () => 'granted',
            requestPermission: async () => 'granted',
            getFileHandle: async (name, o) => {
                if (name.includes('/')) throw new Error('unexpected');
                if (!self.files.has(name) && !o?.create) { const e = new Error('nf'); e.name = 'NotFoundError'; throw e; }
                return self.handle(name);
            },
            getDirectoryHandle: async (_n, _o) => d,
        };
        if (!self.opts.noRemoveEntry) {
            d.removeEntry = async (name) => { self.removed.push(name); self.files.delete(name); };
        }
        return d;
    }
    /** 直接铺设初始文件内容 */
    seed(map) {
        for (const [k, v] of Object.entries(map)) { this.files.set(k, v); this.mtime.set(k, Date.now()); }
    }
}

const EVENTS_V1 = JSON.stringify([{ id: 'E1', title: '开工前的剧情', characterId: 'NONE', narrative: 'v1', choices: [{ text: 'go' }], trigger: { type: 'THRESHOLD' } }], null, 2) + '\n';
const EVENTS_V2 = JSON.stringify([{ id: 'E1', title: '第一次保存后', characterId: 'NONE', narrative: 'v2', choices: [{ text: 'go' }], trigger: { type: 'THRESHOLD' } }], null, 2) + '\n';
const EVENTS_V3 = JSON.stringify([{ id: 'E1', title: '第二次保存后', characterId: 'NONE', narrative: 'v3', choices: [{ text: 'go' }], trigger: { type: 'THRESHOLD' } }], null, 2) + '\n';
const mkFiles = (events) => ([
    { key: 'events', name: 'events.json', path: 'data/events.json', json: events },
    { key: 'unlocks', name: 'unlocks.json', path: 'data/unlocks.json', json: '{"characters":{},"locations":{}}\n' },
    { key: 'characters', name: 'characters.json', path: 'data/characters.json', json: '[]\n' },
    { key: 'locations', name: 'locations.json', path: 'data/locations.json', json: '[]\n' },
    { key: 'calendar', name: 'calendar.json', path: 'data/calendar.json', json: '{"seasons":[],"festivals":[],"schedules":{}}\n' },
    { key: 'combats', name: 'combats.json', path: 'data/combats.json', json: '{"version":1,"globals":{},"tiers":[],"encounters":[]}\n' },
    { key: 'labels', name: 'labels.json', path: 'data/labels.json', json: '{"version":1,"player":{},"characters":{}}\n' },
    { key: 'chats', name: 'chats.json', path: 'data/chats.json', json: '{"version":1,"chats":{}}\n' },
    { key: 'evaluations', name: 'evaluations.json', path: 'data/evaluations.json', json: '{"version":1,"enabled":true,"plans":[]}\n' },
    { key: 'missions', name: 'missions.json', path: 'data/missions.json', json: '{"version":1,"missions":[]}\n' },
]);

console.log('\n=== 1. 备份轮转：备份的必须是「旧内容」 ===');
{
    const d = new MockDir();
    d.seed({
        'events.json': EVENTS_V1,
        'unlocks.json': '{"characters":{},"locations":{}}\n',
        'characters.json': '[]\n',
        'locations.json': '[]\n',
    });
    const out1 = await saveDataFilesTransactional(d.asDir(), mkFiles(EVENTS_V2), 'manual');
    ok('第 1 次保存成功', out1.ok === true, JSON.stringify(out1.errorText));
    ok('第 1 次保存后 bak1 === 开工前原始字节', d.files.get('events.json.bak1') === EVENTS_V1);
    ok('第 1 次保存后磁盘主文件 === 新内容', d.files.get('events.json') === EVENTS_V2);

    const out2 = await saveDataFilesTransactional(d.asDir(), mkFiles(EVENTS_V3), 'manual');
    ok('第 2 次保存成功', out2.ok === true, JSON.stringify(out2.errorText));
    ok('第 2 次后 bak1 === 第 1 次保存的内容', d.files.get('events.json.bak1') === EVENTS_V2);
    ok('第 2 次后 bak2 === 开工前原始字节', d.files.get('events.json.bak2') === EVENTS_V1);

    const out3 = await saveDataFilesTransactional(d.asDir(), mkFiles(EVENTS_V3), 'manual');
    ok('第 3 次保存成功', out3.ok === true, JSON.stringify(out3.errorText));
    ok('第 3 次后 bak3 === 开工前原始字节', d.files.get('events.json.bak3') === EVENTS_V1,
        String(d.files.get('events.json.bak3') === EVENTS_V1));
    const bak = await listBackups(d.asDir());
    ok('listBackups 至少可得 ≥2 代 events 备份', bak.filter(b => b.key === 'events').length >= 2,
        bak.filter(b => b.key === 'events').map(b => 'bak' + b.gen).join(','));
    ok('每一代内容互不相同（没被冲成同一份）',
        new Set([d.files.get('events.json.bak1'), d.files.get('events.json.bak2'), d.files.get('events.json.bak3')]).size === 3);
}

console.log('\n=== 2. 自动保存只写 bak1，不动 bak2/bak3 ===');
{
    const d = new MockDir();
    d.seed({ 'events.json': EVENTS_V1, 'unlocks.json': '{}', 'characters.json': '[]', 'locations.json': '[]' });
    await saveDataFilesTransactional(d.asDir(), mkFiles(EVENTS_V2), 'manual');
    await saveDataFilesTransactional(d.asDir(), mkFiles(EVENTS_V3), 'manual');
    const bak2Before = d.files.get('events.json.bak2');
    const bak3Before = d.files.get('events.json.bak3');
    await saveDataFilesTransactional(d.asDir(), mkFiles(EVENTS_V3), 'auto');
    ok('自动保存后 bak1 被更新', d.files.get('events.json.bak1') === EVENTS_V3);
    ok('自动保存后 bak2 原封不动', d.files.get('events.json.bak2') === bak2Before);
    ok('自动保存后 bak3 原封不动', d.files.get('events.json.bak3') === bak3Before);
    ok('磁盘上没有产生 bak4', !d.files.has('events.json.bak4'));
}

console.log('\n=== 3. planBackupWrites 纯函数 ===');
{
    const planManual = planBackupWrites('events.json', { 1: 'A', 2: 'B' }, 'NEW', 'manual');
    ok('手动轮转：bak3←旧bak2', planManual.find(p => p.gen === 3)?.text === 'B');
    ok('手动轮转：bak2←旧bak1', planManual.find(p => p.gen === 2)?.text === 'A');
    ok('手动轮转：bak1←旧主文件内容', planManual.find(p => p.gen === 1)?.text === 'NEW');
    const planAuto = planBackupWrites('events.json', { 1: 'A', 2: 'B' }, 'NEW', 'auto');
    ok('自动保存只产出 1 个写入', planAuto.length === 1 && planAuto[0].gen === 1);
    ok('oldText 为 null（原文件不存在）→ 不产出任何备份', planBackupWrites('events.json', {}, null, 'manual').length === 0);
    ok('首次保存（无旧备份）→ 只写 bak1', planBackupWrites('events.json', {}, 'ORIGIN', 'manual').length === 1);
}

console.log('\n=== 4. 事务写：第 3 个文件写失败 → 前 2 个必须回到原样 ===');
{
    const d = new MockDir({
        failOn: ['characters.json'],
        errorFactory: () => { const e = new Error('boom'); e.name = 'QuotaExceededError'; return e; },
    });
    d.seed({ 'events.json': EVENTS_V1, 'unlocks.json': '{"a":1}', 'characters.json': 'OLDCHARS', 'locations.json': 'OLDLOCS' });
    const before = new Map(d.files);
    const out = await saveDataFilesTransactional(d.asDir(), mkFiles(EVENTS_V2), 'manual');
    ok('返回 ok=false', out.ok === false);
    ok('failedAt = characters', out.failedAt === 'characters', String(out.failedAt));
    ok('errorName = QuotaExceededError', out.errorName === 'QuotaExceededError', out.errorName);
    ok('前 2 个文件已回滚（events 字节不变）', d.files.get('events.json') === EVENTS_V1);
    ok('前 2 个文件已回滚（unlocks 字节不变）', d.files.get('unlocks.json') === '{"a":1}');
    ok('第 3 个文件保持原样（写入被拒）', d.files.get('characters.json') === 'OLDCHARS');
    ok('第 4 个文件根本没被写', d.files.get('locations.json') === 'OLDLOCS' && d.writes.filter(w => w === 'locations.json').length === 0);
    ok('rolledBack 含 events/unlocks', out.rolledBack.includes('events') && out.rolledBack.includes('unlocks'), out.rolledBack.join(','));
    ok('rollbackFailed 为空（本次回滚全成功）', out.rollbackFailed.length === 0);
    const unchanged = [...before.keys()].every(k => d.files.get(k) === before.get(k));
    ok('整体：磁盘回到保存前状态', unchanged);
    const msg = describeSaveFailure(out);
    ok('失败文案含①文件名+错误类型', msg.includes('characters.json') && msg.includes('QuotaExceededError'));
    ok('失败文案含②已回滚 N 个', /② 已回滚 2 个文件/.test(msg), msg.split('\n')[1]);
    ok('失败文案含③磁盘最终状态', msg.includes('③'));
    console.log('---- describeSaveFailure 输出 ----\n' + msg + '\n----------------------------------');
}

console.log('\n=== 5. 事务写：原文件本不存在 → 回滚要删掉新建的文件 ===');
{
    const d = new MockDir({ failOn: ['locations.json'] });
    d.seed({ 'events.json': EVENTS_V1, 'unlocks.json': '{}' });   // characters/locations 不存在
    const out = await saveDataFilesTransactional(d.asDir(), mkFiles(EVENTS_V2), 'manual');
    ok('返回 ok=false', out.ok === false);
    ok('新建的 characters.json 已被回滚删除', !d.files.has('characters.json'), d.removed.join(','));
    ok('rolledBack 含 characters', out.rolledBack.includes('characters'), out.rolledBack.join(','));
    ok('locations.json 未被创建或已被处理', !d.files.has('locations.json') || d.files.get('locations.json') === '[]\n');
}
{
    const d = new MockDir({ failOn: ['locations.json'], noRemoveEntry: true });
    d.seed({ 'events.json': EVENTS_V1, 'unlocks.json': '{}' });
    const out = await saveDataFilesTransactional(d.asDir(), mkFiles(EVENTS_V2), 'manual');
    ok('不支持 removeEntry → 标记需手动删除', out.rollbackFailed.some(f => f.needsManualDelete && f.name === 'characters.json'),
        JSON.stringify(out.rollbackFailed));
    ok('磁盘最终状态文案如实上报', describeSaveFailure(out).includes('③'));
}

console.log('\n=== 6. 用户取消保存（AbortError）也能回滚 ===');
{
    const d = new MockDir({ failOn: ['unlocks.json'], errorFactory: () => { const e = new Error('aborted'); e.name = 'AbortError'; return e; } });
    d.seed({ 'events.json': EVENTS_V1, 'unlocks.json': 'OLD_U', 'characters.json': 'C', 'locations.json': 'L' });
    const out = await saveDataFilesTransactional(d.asDir(), mkFiles(EVENTS_V2), 'manual');
    ok('ok=false 且 errorName=AbortError', out.ok === false && out.errorName === 'AbortError');
    ok('events 已回滚', d.files.get('events.json') === EVENTS_V1);
    ok('文案识别出「取消」', describeSaveFailure(out).includes('取消'));
}

console.log('\n=== 7. 磁盘 JSON 语法坏 / 文件缺失 → 返回状态，不抛异常 ===');
{
    const d = new MockDir();
    d.seed({ 'events.json': '{ 这不是 JSON', 'characters.json': '[]' });  // unlocks/locations 缺失
    const scan = await scanDiskSource(d.asDir(), mkFiles(EVENTS_V1));
    ok('坏 JSON 不抛异常 → state=broken', scan.files.find(f => f.key === 'events')?.state === 'broken');
    ok('坏 JSON 带出语法错误摘要（D4：手修时才知道错在哪）',
        typeof scan.files.find(f => f.key === 'events')?.parseError === 'string'
            && scan.files.find(f => f.key === 'events').parseError.length > 0,
        String(scan.files.find(f => f.key === 'events')?.parseError));
    ok('正常文件 parseError 为 null', scan.files.find(f => f.key === 'characters')?.parseError === null);
    ok('缺失文件 → state=missing', scan.files.find(f => f.key === 'unlocks')?.state === 'missing');
    ok('坏文件内容被带出来给人另存', scan.broken.some(b => b.key === 'events' && b.text === '{ 这不是 JSON'));
    ok('正常文件 → state=same', scan.files.find(f => f.key === 'characters')?.state === 'same');
}

console.log('\n=== 8. 来源裁决 decision ===');
{
    const mkCompare = (state, key, fp = 'fp-' + key) => ({
        key, label: key, name: key + '.json', state,
        diskFp: state === 'same' || state === 'different' ? fp : null,
        builtinFp: state === 'same' ? fp : 'builtin-' + key,
        brokenPath: null, parseError: null, hint: 'unknown', lastModified: null,
    });
    const sameFiles = [mkCompare('same', 'events'), mkCompare('same', 'unlocks'), mkCompare('same', 'characters'), mkCompare('same', 'locations'), mkCompare('same', 'calendar'), mkCompare('same', 'combats'), mkCompare('same', 'labels'), mkCompare('same', 'chats'), mkCompare('same', 'evaluations'), mkCompare('same', 'missions')];
    const d1 = decideContentSource(sameFiles, null);
    ok('全部一致 → 不弹窗', d1.needPrompt === false, d1.reason);
    // 10 = 数据文件总数。写死而不是取 DATA_FILES.length：这里的语义是「用户看得见的
    // 文件个数」，实现少登记一个文件时必须在这里红，而不是跟着实现一起变绿。
    ok('全部一致 → 默认载入磁盘', d1.defaultDisk === true && d1.useDisk.length === 10, '实际 = ' + d1.useDisk.length);

    const diffFiles = [mkCompare('different', 'events'), mkCompare('same', 'unlocks'), mkCompare('same', 'characters'), mkCompare('same', 'locations'), mkCompare('same', 'calendar'), mkCompare('same', 'combats'), mkCompare('same', 'labels'), mkCompare('same', 'chats'), mkCompare('same', 'evaluations'), mkCompare('same', 'missions')];
    const d2 = decideContentSource(diffFiles, null);
    ok('有文件不同 + 无 sidecar → 弹窗', d2.needPrompt === true, d2.reason);
    ok('弹窗默认按钮 = 载入磁盘', d2.defaultDisk === true);

    const fps = { events: 'fp-events', unlocks: 'fp-unlocks', characters: 'fp-characters', locations: 'fp-locations', calendar: 'fp-calendar', combats: 'fp-combats', labels: 'fp-labels', chats: 'fp-chats', evaluations: 'fp-evaluations', missions: 'fp-missions' };
    const sidecar = { savedAt: 'x', files: fps };
    const d3 = decideContentSource(diffFiles, sidecar);
    ok('有文件不同 但 sidecar 对得上 → 不弹窗（磁盘就是编辑器上次写的）', d3.needPrompt === false, d3.reason);

    const d4 = decideContentSource([mkCompare('missing', 'events'), mkCompare('same', 'unlocks'), mkCompare('same', 'characters'), mkCompare('same', 'locations'), mkCompare('same', 'calendar'), mkCompare('same', 'combats'), mkCompare('same', 'labels'), mkCompare('same', 'chats'), mkCompare('same', 'evaluations'), mkCompare('same', 'missions')], sidecar);
    ok('有文件缺失 → 一律弹窗（偏向多弹一次）', d4.needPrompt === true, d4.reason);
    ok('缺失文件走内置快照，不参与「载入磁盘」', d4.useBuiltin.includes('events') && !d4.useDisk.includes('events'));

    const d5 = decideContentSource([mkCompare('broken', 'events'), mkCompare('same', 'unlocks'), mkCompare('same', 'characters'), mkCompare('same', 'locations'), mkCompare('same', 'calendar'), mkCompare('same', 'combats'), mkCompare('same', 'labels'), mkCompare('same', 'chats'), mkCompare('same', 'evaluations'), mkCompare('same', 'missions')], sidecar);
    ok('坏文件 → 弹窗 + 绝不载入', d5.needPrompt === true && d5.useBuiltin.includes('events') && !d5.useDisk.includes('events'));

    const d6 = decideContentSource(sameFiles, null, { forcePrompt: true, forceReason: '存在未保存草稿' });
    ok('forcePrompt（有草稿）→ 即使内容一致也弹窗', d6.needPrompt === true && d6.reason.includes('草稿'));
}

console.log('\n=== 9. sidecar 指纹 round-trip ===');
{
    const files = mkFiles(EVENTS_V1);
    const sc = buildSidecar(files);
    ok('sidecar 记录 10 个文件指纹', Object.keys(sc.files).length === 10, JSON.stringify(sc.files));
    const d = new MockDir();
    d.seed({ 'events.json': EVENTS_V1, 'unlocks.json': '{"characters":{},"locations":{}}\n', 'characters.json': '[]\n', 'locations.json': '[]\n' });
    await saveDataFilesTransactional(d.asDir(), files, 'manual');
    const scan = await scanDiskSource(d.asDir(), files);
    const diskFps = {};
    for (const f of scan.files) diskFps[f.key] = f.diskFp ?? '';
    ok('写盘后磁盘指纹 === sidecar 指纹', Object.keys(sc.files).every(k => sc.files[k] === diskFps[k]),
        JSON.stringify({ sidecar: sc.files, disk: diskFps }));
}

console.log('\n=== 10. 文档拼装 / 片段替换 ===');
{
    const fallback = {
        events: [{ id: 'BUILTIN' }], characters: [{ id: 'C_BUILTIN' }], locations: [],
        unlocks: { characters: {}, locations: {} },
        calendar: { seasons: [], festivals: [], schedules: {} },
    };
    const doc = buildDocFromParts({ events: [{ id: 'FROM_DISK' }], characters: 'BAD', locations: undefined }, fallback);
    ok('events 取自磁盘', doc.events[0].id === 'FROM_DISK');
    ok('非法的 characters（字符串）不采纳，用内置', doc.characters[0].id === 'C_BUILTIN');
    ok('undefined 的 locations 不采纳', Array.isArray(doc.locations) && doc.locations.length === 0);
    const sub = substitutePart(fallback, 'unlocks', { characters: { X: 1 }, locations: {} });
    ok('substitutePart 只替换一类', Array.isArray(sub.events) && 'X' in sub.unlocks.characters);

    // calendar 是对象形状：旧判定「不是 unlocks 就必须 Array」会把它整份跳过
    const cal = { seasons: [{ id: 'S1', name: '寒醒' }], festivals: [], schedules: { JULIAN: [{ locationId: 'GARDEN' }] } };
    const doc2 = buildDocFromParts({ calendar: cal }, fallback);
    ok('calendar（对象形状）能被采纳，不被静默丢弃', doc2.calendar.seasons.length === 1, JSON.stringify(doc2.calendar));
    ok('substitutePart 支持 calendar', substitutePart(fallback, 'calendar', cal).calendar.schedules.JULIAN.length === 1);
    const doc3 = buildDocFromParts({ calendar: [{ id: 'WRONG_SHAPE' }] }, fallback);
    ok('形状不对的 calendar（数组）不采纳', doc3.calendar.seasons.length === 0);
    const ev = { version: 1, enabled: true, plans: [{ id: 'P1' }] };
    ok('substitutePart 支持 evaluations', substitutePart(fallback, 'evaluations', ev).evaluations.plans[0].id === 'P1');
}

console.log('\n=== 11. 备份列表：老一代 .bak 当作 bak1 ===');
{
    const d = new MockDir();
    d.seed({ 'events.json': EVENTS_V2, 'events.json.bak': EVENTS_V1 });
    const existing = await readExistingBackups(d.asDir(), DATA_FILES[0]);
    ok('旧 .bak 被识别为第 1 代', existing[1] === EVENTS_V1);
    const list = await listBackups(d.asDir());
    const e1 = list.find(b => b.key === 'events' && b.gen === 1);
    ok('列表里显示为第 1 代，文件名为 .bak', e1 !== undefined && e1.name === 'events.json.bak');
    ok('条数解析成功', e1 !== undefined && e1.count === 1);
    ok('backupGenOf 解析代次', backupGenOf('events.json', backupNameOf('events.json', 2)) === 2 && backupGenOf('events.json', 'events.json.bak') === 1);
    ok('不相关文件名返回 null', backupGenOf('events.json', 'locations.json.bak1') === null);
}

console.log('\n=== 12. 契约锚定（常量改坏必须红） ===');
// 契约锚定断言：BACKUP_GENS / DATA_FILES 之前没有任何断言盯着，改成 2/4 或调换顺序
// 门禁照样全绿（QA D5 指出的「假绿」）。备份深度和事务写入顺序都是承诺给用户的
// 行为，必须写死字面量，不能跟随实现 —— 要改，连这里和用户可见文案一起改。
ok('BACKUP_GENS 锚定 = 3（三代备份是承诺给用户的恢复深度）', BACKUP_GENS === 3, '实际值 = ' + BACKUP_GENS);
ok('DATA_FILES 键序锚定 = events→unlocks→characters→locations→calendar→combats→labels→chats→evaluations→missions（事务写顺序/文案/差异摘要都依赖它）',
    JSON.stringify(DATA_FILES.map(f => f.key)) === JSON.stringify(['events', 'unlocks', 'characters', 'locations', 'calendar', 'combats', 'labels', 'chats', 'evaluations', 'missions']),
    JSON.stringify(DATA_FILES.map(f => f.key)));
ok('DATA_FILES 形状锚定 = 第 1/3/4 个数组 + unlocks/calendar/combats/labels/chats/evaluations/missions 对象（形状判错会被静默丢弃）',
    JSON.stringify(DATA_FILES.map(f => f.shape)) === JSON.stringify(['array', 'object', 'array', 'array', 'object', 'object', 'object', 'object', 'object', 'object']),
    JSON.stringify(DATA_FILES.map(f => f.shape)));
ok('DATA_FILES 路径锚定 = data/<key>.json', DATA_FILES.every(f => f.path === 'data/' + f.key + '.json'),
    DATA_FILES.map(f => f.path).join(', '));

console.log('\n=== 13. 两份数据文件清单必须互相登记（N2） ===');
// editor/backupStore.ts 的 DATA_FILES 与 scripts/check-content.mjs 里 readJson('x.json')
// 是**两份独立清单**。加新数据文件时，只改一边（尤其漏改 check-content）
// 是静默的：内容体检会整个跳过那个文件，而没有任何报错。这正是本项目一直在堵的
// 失效形态 —— 所以这里做双向绑定。
//
// 为什么允许用源码文本扫描：匹配的是**文件名字面量**（calendar.json 这种），
// 不是内容结构也不是代码写法。改文件名/加文件必然要动它，不会因为重排 JSX
// 或改个变量名就假红，不属于「脆弱的���本匹配」。
{
    const ccPath = join(ROOT, 'scripts', 'check-content.mjs');
    const ccSrc = readFileSync(ccPath, 'utf8');
    // 单双引号都试一次：readJson('x.json') 与 readJson("x.json") 在 JS 里完全等价，
    // 写死一种引号会把「换个引号风格」判成漏登记 —— 那是假红，而假红的最终命运
    // 是被人当噪音关掉。这里只认文件名字面量本身。
    const missing = DATA_FILES.filter(f =>
        !ccSrc.includes(`'${f.name}'`) && !ccSrc.includes(`"${f.name}"`)).map(f => f.name);
    ok('DATA_FILES 里每个文件都在 check-content.mjs 里登记过',
        missing.length === 0,
        missing.length > 0 ? '漏登记：' + missing.join(' / ') : DATA_FILES.map(f => f.name).join(' / '));
    // 反向：check-content 里登记的每个数据文件，DATA_FILES 里也得有
    // 同理，反向提取也接受单引号 / 双引号 / 反引号，且不限制 readJson( 与引号之间有无空格
    const ccNames = [...ccSrc.matchAll(/readJson\(\s*['"`]([^'"`]+\.json)['"`]\s*\)/g)].map(m => m[1]);
    const unknown = ccNames.filter(n => !DATA_FILES.some(f => f.name === n));
    ok('check-content.mjs 里 readJson 的每个文件都在 DATA_FILES 里',
        unknown.length === 0,
        unknown.length > 0 ? 'DATA_FILES 缺：' + unknown.join(' / ') : ccNames.join(' / '));
    ok('两份清单数量一致（加新数据文件时两边必须同步）',
        ccNames.length === DATA_FILES.length,
        `check-content ${ccNames.length} / DATA_FILES ${DATA_FILES.length}`);
}

console.log(`\n===== verify-backup 结果：${pass} 通过 / ${fail} 失败 =====`);
if (fail > 0) {
    console.log('✘ 备份/事务断言失败 —— .bak 或保存事务可能形同虚设，禁止放行本次构建。');
    process.exit(1);
}
console.log('✔ 备份/事务/来源裁决断言全部通过');
process.exit(0);
