// ============================================================
// editor/backupStore.ts — 磁盘读写的规则层
//
// 三件事，全是「做反了就悄悄丢数据」的那种：
//   A. 三代 .bak 轮转 + 备份列表 + 恢复
//   B. 四文件保存事务（部分成功要反向补偿）
//   C. 磁盘 vs 内置快照的来源裁决（谁更新不可证，交给用户拍板）
//
// 【为什么是 .ts 而不是 .tsx】
// 这些是最该有自动化断言的规则，写在组件里就只能人工点。
// 本模块不 import React、不碰 window/document —— 所有 IO 都走传进来的
// FSDirHandleLike 接口，所以能被 node --experimental-strip-types 直接实跑。
//
// 【为什么要显式 .ts 扩展名】
// node 的 ESM 解析器不做扩展名补齐，而 vite / tsconfig(allowImportingTsExtensions)
// 都认显式扩展名。为了让同一份文件既能被打包又能被 node 直接 import，只能显式写。
//
// 【注意】本项目未开启 strict，布尔字面量判别式不会被收窄，
// 所以下面一律写 x.status === 'ok' / x.ok === false 的形式。
// ============================================================

import {
    readFileFromDir, removeEntryFromDir, writeFileToDir,
} from './fsStore.ts';
import type { FSDirHandleLike } from './fsStore.ts';
import { canonicalJson, fingerprint, fingerprintOfJsonText } from '../engine/saveSchema.ts';
import type { EditorDoc } from './model.ts';

export { canonicalJson, fingerprint, fingerprintOfJsonText };

// 构建期由 vite define 注入的打包时间戳（可选能力，拿不到就退化成「方向不明」）
declare const __BUILD_TS__: number | undefined;
export const BUILD_TS: number = typeof __BUILD_TS__ === 'number' ? __BUILD_TS__ : 0;

// ---------------------------------------------------------------
// 常量
// ---------------------------------------------------------------

export type DataFileKey = 'events' | 'unlocks' | 'characters' | 'locations' | 'calendar' | 'combats' | 'labels' | 'chats' | 'evaluations' | 'missions';

export interface DataFileMeta {
    key: DataFileKey;
    name: string;      // events.json
    path: string;      // data/events.json
    label: string;     // 剧情事件（界面用）
    /** 顶层 JSON 形状：装载/校验按它判定，别再按 key 名堆特判 */
    shape: 'array' | 'object';
}

/**
 * 数据文件清单。**数组顺序 = 事务写的顺序**（回滚按逆序进行），
 * 备份轮转、sidecar 指纹、磁盘扫描全部按这张表遍历 —— 加新数据文件只需加一行。
 *
 * ⚠️ 加文件时记得同步 scripts/verify-backup.mjs §12/§13 的锚定字面量 ——
 * 那里刻意写死（不引用本常量），就是为了在这张表被改坏时报警；
 * 漏同步会造成「锚定还停在旧清单」的假红。
 */
export const DATA_FILES: DataFileMeta[] = [
    { key: 'events', name: 'events.json', path: 'data/events.json', label: '剧情事件', shape: 'array' },
    { key: 'unlocks', name: 'unlocks.json', path: 'data/unlocks.json', label: '解锁规则', shape: 'object' },
    { key: 'characters', name: 'characters.json', path: 'data/characters.json', label: '角色档案', shape: 'array' },
    { key: 'locations', name: 'locations.json', path: 'data/locations.json', label: '地点数据', shape: 'array' },
    { key: 'calendar', name: 'calendar.json', path: 'data/calendar.json', label: '历法作息', shape: 'object' },
    { key: 'combats', name: 'combats.json', path: 'data/combats.json', label: '疏导战', shape: 'object' },
    { key: 'labels', name: 'labels.json', path: 'data/labels.json', label: '数值显示名', shape: 'object' },
    { key: 'chats', name: 'chats.json', path: 'data/chats.json', label: '通讯对话', shape: 'object' },
    { key: 'evaluations', name: 'evaluations.json', path: 'data/evaluations.json', label: '月度考核', shape: 'object' },
    { key: 'missions', name: 'missions.json', path: 'data/missions.json', label: '任务配置', shape: 'object' },
];

/** 保存成功后写的 sidecar：记录「编辑器上次写盘的内容指纹」。
 *  构建期不会 import 它，check-content.mjs 也只读 DATA_FILES 里登记的文件，不影响流水线。 */
export const SIDECAR_PATH = 'data/.wt-meta.json';

export const BACKUP_GENS = 3;
export const LEGACY_BAK_SUFFIX = '.bak';

export type SaveMode = 'manual' | 'auto';

export const dataPath = (fileName: string): string => `data/${fileName}`;

/** 按 key 拿数据文件元信息（找不到时退回第一个 —— 只在数据本身坏了时发生） */
export const metaOf = (key: DataFileKey): DataFileMeta =>
    DATA_FILES.find(f => f.key === key) ?? DATA_FILES[0];

const errText = (e: unknown): string => (e as Error)?.message ?? String(e);
const errName = (e: unknown): string => (e as Error)?.name ?? 'Error';

// ---------------------------------------------------------------
// A1. 备份代次（纯函数）
// ---------------------------------------------------------------

export const backupNameOf = (baseName: string, gen: number): string => `${baseName}.bak${gen}`;

/** 文件名 → 代次。老的 `xxx.json.bak` 算第 1 代（只在列表里怎么显示，不做文件迁移） */
export const backupGenOf = (baseName: string, fileName: string): number | null => {
    if (fileName === `${baseName}${LEGACY_BAK_SUFFIX}`) return 1;
    const prefix = `${baseName}.bak`;
    if (!fileName.startsWith(prefix)) return null;
    const tail = fileName.slice(prefix.length);
    if (!/^[1-9]$/.test(tail)) return null;
    const gen = Number(tail);
    return gen >= 1 && gen <= BACKUP_GENS ? gen : null;
};

export interface BackupPlanItem { name: string; gen: number; text: string }

/**
 * 算一次写入要落哪些备份文件（纯函数，可断言）。
 *
 * 两条铁律，做反一条整套备份就白做：
 *  1. oldText 必须是「写盘之前从磁盘读出来的旧内容」。
 *     若误传即将写入的新内容，.bak 里存的就是新内容，等于没备份。
 *  2. 自动保存（mode='auto'）只写 bak1，不动 bak2/bak3。
 *     3 秒一次做三代轮转，三次之后三代内容会被冲成同一份。
 */
export const planBackupWrites = (
    baseName: string,
    existing: Partial<Record<number, string>>,
    oldText: string | null,
    mode: SaveMode,
): BackupPlanItem[] => {
    if (oldText === null) return []; // 原文件本就不存在，没有可备份的旧版本
    const out: BackupPlanItem[] = [];
    if (mode === 'manual') {
        // 先推老的：bak2 → bak3、bak1 → bak2，再写新的 bak1
        if (typeof existing[2] === 'string') out.push({ name: backupNameOf(baseName, 3), gen: 3, text: existing[2] });
        if (typeof existing[1] === 'string') out.push({ name: backupNameOf(baseName, 2), gen: 2, text: existing[1] });
    }
    out.push({ name: backupNameOf(baseName, 1), gen: 1, text: oldText });
    return out;
};

/** 「磁盘上这一代的内容 == 编辑器上次写盘的版本」？用于判断用户有没有手改过 */
export const backupsMatchSidecar = (diskFps: Partial<Record<DataFileKey, string>>, sidecar: Sidecar | null): boolean => {
    if (!sidecar) return false;
    const keys = Object.keys(diskFps) as DataFileKey[];
    if (keys.length === 0) return false;
    return keys.every(k => typeof diskFps[k] === 'string' && sidecar.files[k] === diskFps[k]);
};

// ---------------------------------------------------------------
// A2. 读/写备份（IO）
// ---------------------------------------------------------------

/** 读出某数据文件现存的所有备份代次内容（缺失的代次不出现在结果里） */
export const readExistingBackups = async (
    dir: FSDirHandleLike, meta: DataFileMeta,
): Promise<Partial<Record<number, string>>> => {
    const out: Partial<Record<number, string>> = {};
    for (let gen = 1; gen <= BACKUP_GENS; gen++) {
        const r = await readFileFromDir(dir, dataPath(backupNameOf(meta.name, gen)));
        if (r.status === 'ok') out[gen] = r.text;
    }
    if (out[1] === undefined) {
        const legacy = await readFileFromDir(dir, dataPath(`${meta.name}${LEGACY_BAK_SUFFIX}`));
        if (legacy.status === 'ok') out[1] = legacy.text;
    }
    return out;
};

export interface BackupEntry {
    key: DataFileKey;
    label: string;
    gen: number;
    name: string;          // events.json.bak2
    path: string;          // data/events.json.bak2
    lastModified: number | null;
    text: string;
    count: number | null;  // 条数（解析失败为 null）
    parseOk: boolean;
}

const countOf = (parsed: unknown): number | null => {
    if (Array.isArray(parsed)) return parsed.length;
    if (parsed !== null && typeof parsed === 'object') return Object.keys(parsed).length;
    return null;
};

/** 4 文件 × 3 代，按「文件 → 代数」排序。解析失败的也会列出（至少能看出它在） */
export const listBackups = async (dir: FSDirHandleLike): Promise<BackupEntry[]> => {
    const entries: BackupEntry[] = [];
    for (const meta of DATA_FILES) {
        for (let gen = 1; gen <= BACKUP_GENS; gen++) {
            const name = backupNameOf(meta.name, gen);
            let r = await readFileFromDir(dir, dataPath(name));
            let actualName = name;
            if (r.status !== 'ok' && gen === 1) {
                // 兼容旧的一代备份：磁盘上只有 xxx.json.bak 时当作第 1 代显示
                const legacyName = `${meta.name}${LEGACY_BAK_SUFFIX}`;
                const legacy = await readFileFromDir(dir, dataPath(legacyName));
                if (legacy.status === 'ok') { r = legacy; actualName = legacyName; }
            }
            if (r.status !== 'ok') continue;
            let parseOk = false;
            let count: number | null = null;
            try {
                count = countOf(JSON.parse(r.text));
                parseOk = true;
            } catch { parseOk = false; }
            entries.push({
                key: meta.key, label: meta.label, gen, name: actualName,
                path: dataPath(actualName), lastModified: r.lastModified ?? null,
                text: r.text, count, parseOk,
            });
        }
    }
    return entries;
};

/**
 * 把某个现有的备份代次恢复到磁盘上的正式文件。
 *
 * 顺序绝不能反：先把「磁盘当前版本」推进 bak1，再写目标内容。
 * 这样恢复本身也是可以再退一步的 —— 否则一次误恢复就把最后一份可用内容冲掉。
 */
export const restoreBackupToDisk = async (
    dir: FSDirHandleLike, meta: DataFileMeta, gen: number,
): Promise<{ ok: boolean; reason?: string; backupText?: string; backupWritten?: boolean }> => {
    const source = await readFileFromDir(dir, dataPath(backupNameOf(meta.name, gen)));
    if (source.status !== 'ok') {
        return { ok: false, reason: source.status === 'missing' ? `磁盘上没有第 ${gen} 代备份` : source.reason };
    }
    // 第一步：把磁盘上的当前版本推进 bak1（走完整的三代轮转，给恢复留一条退路）
    const current = await readFileFromDir(dir, meta.path);
    const oldText = current.status === 'ok' ? current.text : null;
    const existing = await readExistingBackups(dir, meta);
    const plan = planBackupWrites(meta.name, existing, oldText, 'manual');
    try {
        for (const item of plan) await writeFileToDir(dir, dataPath(item.name), item.text);
        // 第二步：写目标代次的内容
        await writeFileToDir(dir, meta.path, source.text);
    } catch (e) {
        return { ok: false, reason: errText(e) };
    }
    return { ok: true, backupText: source.text, backupWritten: plan.length > 0 };
};

// ---------------------------------------------------------------
// B. 四文件保存事务
//
// 方案：先全读、后全写、失败反向补偿。
// 不做「写临时文件再原子替换」—— createWritable() 本身已保证单文件原子，
// 真正要解决的是多个文件之间的部分成功。
// ---------------------------------------------------------------

export interface TxFile { key: DataFileKey; name: string; path: string; json: string }

export interface RollbackFailure {
    key: DataFileKey;
    name: string;
    path: string;
    reason: string;
    /** 让用户能手 copy 回来的那个 .bak 路径 */
    bakHint: string;
    /** 回滚没能把它删掉（環境不支持 removeEntry）→ 需要手动删 */
    needsManualDelete: boolean;
}

export interface SaveOutcome {
    ok: boolean;
    failedAt: DataFileKey | null;
    failedName: string | null;
    errorName: string;
    errorText: string;
    written: DataFileKey[];
    rolledBack: DataFileKey[];
    rollbackFailed: RollbackFailure[];
    backupWritten: boolean;
    backupReason: string | null;
}

const okOutcome = (backupWritten: boolean, backupReason: string | null): SaveOutcome => ({
    ok: true, failedAt: null, failedName: null, errorName: '', errorText: '',
    written: DATA_FILES.map(f => f.key), rolledBack: [], rollbackFailed: [],
    backupWritten, backupReason,
});

export const saveDataFilesTransactional = async (
    dir: FSDirHandleLike, files: TxFile[], mode: SaveMode,
): Promise<SaveOutcome> => {
    // ---- 阶段 0：把全部旧文本一次性读进内存 ----
    // 回滚只能靠这批内存里的字节 —— 到那时磁盘上的原文件已经被覆盖了。
    const oldTexts: Partial<Record<DataFileKey, string | null>> = {};
    for (const f of files) {
        const r = await readFileFromDir(dir, f.path);
        oldTexts[f.key] = r.status === 'ok' ? r.text : null;
    }

    // ---- 阶段 1：备份轮转（在所有写入之前） ----
    let backupWritten = false;
    let backupReason: string | null = null;
    try {
        for (const f of files) {
            const meta = metaOf(f.key);
            const existing = await readExistingBackups(dir, meta);
            const plan = planBackupWrites(meta.name, existing, oldTexts[f.key] ?? null, mode);
            for (const item of plan) {
                await writeFileToDir(dir, dataPath(item.name), item.text);
                backupWritten = true;
            }
        }
    } catch (e) {
        // 备份失败不阻断保存：「备份盘存不下」不该升级成「完全存不了」
        backupReason = errText(e);
    }

    // ---- 阶段 2：按 DATA_FILES 顺序逐个写 ----
    const done: DataFileKey[] = [];
    try {
        for (const f of files) {
            await writeFileToDir(dir, f.path, f.json);
            done.push(f.key);
        }
        return okOutcome(backupWritten, backupReason);
    } catch (e) {
        const failedAt = files[done.length]?.key ?? null;
        const failedName = files[done.length]?.name ?? null;
        // ---- 回滚：用阶段 0 内存里的 oldText 反向补偿 ----
        const rolledBack: DataFileKey[] = [];
        const rollbackFailed: RollbackFailure[] = [];
        for (let i = done.length - 1; i >= 0; i--) {
            const key = done[i];
            const f = files.find(x => x.key === key);
            if (!f) continue;
            const meta = metaOf(key);
            const bakHint = dataPath(backupNameOf(meta.name, 1));
            const oldText = oldTexts[key] ?? null;
            if (oldText === null) {
                // 原文件本不存在（这次是新建的）→ 删回去，而不是写个空文件
                const rm = await removeEntryFromDir(dir, f.path);
                if (rm.ok) { rolledBack.push(key); continue; }
                rollbackFailed.push({
                    key, name: f.name, path: f.path,
                    reason: rm.reason ?? '删除失败', bakHint, needsManualDelete: true,
                });
                continue;
            }
            try {
                await writeFileToDir(dir, f.path, oldText);
                rolledBack.push(key);
            } catch (e2) {
                rollbackFailed.push({
                    key, name: f.name, path: f.path,
                    reason: errText(e2), bakHint, needsManualDelete: false,
                });
            }
        }
        return {
            ok: false, failedAt, failedName,
            errorName: errName(e), errorText: errText(e),
            written: done, rolledBack, rollbackFailed, backupWritten, backupReason,
        };
    }
};

/** 失败提示的三段式文案（写死，不允许退化成一句「保存失败」） */
export const describeSaveFailure = (o: SaveOutcome): string => {
    if (o.ok) return '';
    const head = (() => {
        const n = o.errorName;
        // 三段式的第一段必须同时交代「哪个文件」和「什么错」，方便用户自己判断下一步
        if (n === 'AbortError') return `① 写到「${o.failedName}」时被取消（AbortError）—— 多半是你在系统的保存对话框里点了取消。`;
        if (n === 'NotAllowedError') return `① 写到「${o.failedName}」时权限被拒绝（NotAllowedError）—— 浏览器收回了这个目录的写入授权，请点顶栏「重新授权」后重试。`;
        if (n === 'QuotaExceededError') return `① 磁盘空间不足（QuotaExceededError），写到「${o.failedName}」时失败。`;
        return `① 写到「${o.failedName}」时失败（${n}）：${o.errorText}`;
    })();
    const lines: string[] = [head, `② 已回滚 ${o.rolledBack.length} 个文件。`];
    if (o.rollbackFailed.length > 0) {
        lines.push(`   回滚失败 ${o.rollbackFailed.length} 个：`);
        for (const f of o.rollbackFailed) {
            lines.push(f.needsManualDelete
                ? `   · ${f.name} 是本次新建的，没能自动删除，请手动删掉 ${f.path}`
                : `   · ${f.name} 没能写回原内容；可从 ${f.bakHint} 手动 copy 回来`);
        }
    }
    lines.push(o.written.length === o.rolledBack.length
        ? `③ 磁盘最终状态：${o.written.length} 个文件都没被动过（已回到保存前）。`
        : `③ 磁盘最终状态：${o.written.length} 个文件曾被写入，其中 ${o.rolledBack.length} 个已还原、${o.rollbackFailed.length} 个需人工处理。`);
    if (!o.backupWritten && o.backupReason) {
        lines.push(`　另外：本次备份也没写成（${o.backupReason}）。`);
    }
    return lines.join('\n');
};

// ---------------------------------------------------------------
// C. sidecar（编辑器自己写的元数据，只写不进构建）
// ---------------------------------------------------------------

export interface Sidecar {
    savedAt: string;
    files: Partial<Record<DataFileKey, string>>;
}

export const buildSidecar = (files: TxFile[]): Sidecar => {
    const fps: Partial<Record<DataFileKey, string>> = {};
    for (const f of files) {
        const fp = fingerprintOfJsonText(f.json);
        if (fp.ok) fps[f.key] = fp.fp;
    }
    return { savedAt: new Date().toISOString(), files: fps };
};

export const writeSidecar = async (dir: FSDirHandleLike, files: TxFile[]): Promise<boolean> => {
    try {
        await writeFileToDir(dir, SIDECAR_PATH, JSON.stringify(buildSidecar(files), null, 2) + '\n');
        return true;
    } catch { return false; }
};

export const readSidecar = async (dir: FSDirHandleLike): Promise<Sidecar | null> => {
    const r = await readFileFromDir(dir, SIDECAR_PATH);
    if (r.status !== 'ok') return null;
    try {
        const parsed = JSON.parse(r.text) as Sidecar;
        if (!parsed || typeof parsed.files !== 'object' || parsed.files === null) return null;
        return parsed;
    } catch { return null; }
};

// ---------------------------------------------------------------
// C2. 磁盘 vs 内置快照：来源裁决
//
// 「谁更新」在时间上不可证 —— 我们只能证明「是否一致」，
// 方向交给用户。所以：一致→静默；不一致→一律弹窗，默认载入磁盘版。
// ---------------------------------------------------------------

export type DiskFileState = 'same' | 'missing' | 'broken' | 'different';

export interface FileCompare {
    key: DataFileKey;
    label: string;
    name: string;
    state: DiskFileState;
    diskFp: string | null;
    builtinFp: string;
    /** 坏 JSON 已经被挪到这里，给人手修 */
    brokenPath: string | null;
    /** 坏 JSON 的语法错误摘要（截断的 e.message），手修时知道去哪找 */
    parseError: string | null;
    /** 磁盘文件修改时间 vs 打包时间（辅助方向信息，可能拿不到） */
    hint: 'newer' | 'older' | 'unknown';
    lastModified: number | null;
    /** 磁盘上的原始文本（只在读得到时才有）—— 裁决后直接拿来载入，避免二次读盘造成读到的不是刚才比的那一版 */
    text?: string;
}

export interface SourceDecision {
    needPrompt: boolean;
    /** true = 默认按钮是「载入磁盘版」 */
    defaultDisk: boolean;
    /** 建议从磁盘载入的文件 */
    useDisk: DataFileKey[];
    /** 必须退回内置快照的文件（磁盘缺失 / 语法坏） */
    useBuiltin: DataFileKey[];
    files: FileCompare[];
    reason: string;
}

export interface DiskScanResult {
    files: FileCompare[];
    sidecar: Sidecar | null;
    /** 坏 JSON 的文本，调用方决定要不要另存 */
    broken: { key: DataFileKey; name: string; text: string }[];
}

const stampOf = (d: Date): string => d.toISOString().replace(/[:.]/g, '-').slice(0, 19);
/** 语法错误摘要截断：e.message 可能带整段上下文，弹窗里放不下 */
const truncateErr = (msg: string | null | undefined, max = 120): string | null => {
    if (typeof msg !== 'string' || msg === '') return null;
    return msg.length <= max ? msg : msg.slice(0, max) + '…';
};
export const brokenNameOf = (baseName: string, ts: number): string =>
    `${baseName.replace(/\.json$/, '')}.broken-${stampOf(new Date(ts))}.json`;

/**
 * 扫描磁盘上 DATA_FILES 登记的全部数据文件，与「内置快照的指纹」逐文件比对。
 * 坏输入不抛出：文件不存在 → missing；JSON 语法坏 → broken。
 */
export const scanDiskSource = async (
    dir: FSDirHandleLike, builtinFiles: TxFile[],
): Promise<DiskScanResult> => {
    const files: FileCompare[] = [];
    const broken: { key: DataFileKey; name: string; text: string }[] = [];
    for (const bf of builtinFiles) {
        const meta = metaOf(bf.key);
        const builtinFp = fingerprintOfJsonText(bf.json);
        const base: Omit<FileCompare, 'state' | 'diskFp' | 'brokenPath' | 'parseError' | 'hint' | 'lastModified'> = {
            key: bf.key, label: meta.label, name: meta.name,
            builtinFp: builtinFp.ok ? builtinFp.fp : '',
        };
        const r = await readFileFromDir(dir, bf.path);
        if (r.status === 'missing') {
            files.push({ ...base, state: 'missing', diskFp: null, brokenPath: null, parseError: null, hint: 'unknown', lastModified: null });
            continue;
        }
        if (r.status !== 'ok') {
            files.push({ ...base, state: 'broken', diskFp: null, brokenPath: null, parseError: r.status === 'error' ? truncateErr(r.reason) : null, hint: 'unknown', lastModified: null });
            continue;
        }
        const fp = fingerprintOfJsonText(r.text);
        if (fp.ok === false) {
            broken.push({ key: bf.key, name: meta.name, text: r.text });
            // D4：把 JSON 语法错误的原始 e.message（截断）带出来 —— 用户手修时
            // 靠「Unexpected token } at position 1234」才知道去哪找，只给文件名等于让他盲修
            files.push({ ...base, state: 'broken', diskFp: null, brokenPath: null, parseError: truncateErr(fp.reason), hint: 'unknown', lastModified: r.lastModified ?? null });
            continue;
        }
        let hint: FileCompare['hint'] = 'unknown';
        if (r.lastModified && BUILD_TS > 0) hint = r.lastModified > BUILD_TS ? 'newer' : 'older';
        files.push({
            ...base, diskFp: fp.fp, brokenPath: null, parseError: null, hint, text: r.text,
            lastModified: r.lastModified ?? null,
            state: fp.fp === base.builtinFp ? 'same' : 'different',
        });
    }
    const sidecar = await readSidecar(dir);
    return { files, sidecar, broken };
};

export const decideContentSource = (
    files: FileCompare[],
    sidecar: Sidecar | null,
    opts: { forcePrompt?: boolean; forceReason?: string } = {},
): SourceDecision => {
    const pick = (s: DiskFileState) => files.filter(f => f.state === s).map(f => f.key);
    const missing = pick('missing');
    const broken = pick('broken');
    const different = pick('different');
    // 「能一股脑从磁盘载入」的文件：内容相同的自然不必说，不同的交给用户，
    // 但两者都可以从磁盘读 —— 缺失和语法坏的不行，它们没有可读内容。
    const loadableFromDisk = files
        .filter(f => f.state === 'same' || f.state === 'different')
        .map(f => f.key);
    const useBuiltin = [...missing, ...broken];
    const clean = missing.length === 0 && broken.length === 0 && different.length === 0;

    if (clean) {
        return {
            needPrompt: opts.forcePrompt === true,
            defaultDisk: true, useDisk: loadableFromDisk, useBuiltin, files,
            reason: opts.forcePrompt === true
                ? (opts.forceReason ?? '内容一致，但存在需要用户确认的情况')
                : '磁盘内容与内置快照完全一致',
        };
    }

    const fps: Partial<Record<DataFileKey, string>> = {};
    for (const f of files) if (f.state === 'same' || f.state === 'different') fps[f.key] = f.diskFp ?? '';
    // sidecar 一致说明「磁盘就是编辑器上次写的那份、用户没手改」→ 不必打扰用户。
    // 但有文件缺失/损坏时不走这条捷径：那意味着磁盘状态已经不等于我们上次写出的样子，
    // 必须告诉用户（用户需要知道「保存时会新建 / 有份坏 JSON 在」）。
    if (missing.length === 0 && broken.length === 0 && backupsMatchSidecar(fps, sidecar)) {
        return {
            needPrompt: opts.forcePrompt === true,
            defaultDisk: true, useDisk: loadableFromDisk, useBuiltin, files,
            reason: '磁盘内容与编辑器上次保存的指纹一致（sidecar 对得上）',
        };
    }

    return {
        needPrompt: true, defaultDisk: true, useDisk: loadableFromDisk, useBuiltin, files,
        reason: opts.forcePrompt === true && opts.forceReason
            ? opts.forceReason
            : '磁盘内容与内置快照不一致，方向由用户决定',
    };
};

/** 组装确认弹窗文案（window.confirm 只能二选一，所以把两个按钮的含义写清楚） */
export const describeSourceConflict = (decision: SourceDecision, dirName: string): string => {
    const lines: string[] = [];
    for (const f of decision.files) {
        if (f.state === 'same') continue;
        if (f.state === 'missing') {
            lines.push(`· 磁盘上没有 ${f.name}（${f.label}）：这一份会用编辑器内置快照，保存时才会在磁盘新建`);
            continue;
        }
        if (f.state === 'broken') {
            // D4：带上截断的语法错误原文（如「Unexpected token } in JSON at position 1234」），
            // 用户手修时才知道问题出在哪个位置
            const err = f.parseError ? `\n  语法错误提示：${f.parseError}` : '';
            lines.push(`· ${f.name}（${f.label}）读不出来（不是合法 JSON）：已改用内置快照，原文件原样保留，没有覆盖${err}`);
            continue;
        }
        const tail = f.hint === 'newer' ? '磁盘文件的修改时间晚于本编辑器打包时间（更像你手改过）'
            : f.hint === 'older' ? '磁盘文件的修改时间早于本编辑器打包时间（更像内置版较新）'
                : '';
        lines.push(`· ${f.name}（${f.label}）：磁盘版与内置版内容不同${tail ? ` —— ${tail}` : ''}`);
    }
    if (lines.length === 0) lines.push('· 两份内容完全一致（无需选择）');

    const head: string[] = [`目录「${dirName}」里的 JSON 与本编辑器打包时内置的快照不一致。`];
    if (BUILD_TS > 0) {
        head.push(`本编辑器打包时间：${new Date(BUILD_TS).toLocaleString('zh-CN', { hour12: false })}`);
    }
    return [
        ...head,
        '',
        ...lines,
        '',
        '【确定】= 载入磁盘版（以磁盘上的内容为准）',
        '【取消】= 保留内置快照（以打包进编辑器的数据为准）',
        '',
        '选错了不要紧：另一份内容不会被删除，随时可以再从顶栏「磁盘备份」或「历史」里找回来。',
    ].join('\n');
};

// ---------------------------------------------------------------
// 文档片段拼装（供 UI 复用 model.diffDocsDetail 做差异摘要）
// ---------------------------------------------------------------

/** 把某一类数据替换进现有文档 —— 用来对「单个文件的备份」算差异摘要 */
export const substitutePart = (doc: EditorDoc, key: DataFileKey, value: unknown): EditorDoc => {
    switch (key) {
        case 'events': return { ...doc, events: value as EditorDoc['events'] };
        case 'characters': return { ...doc, characters: value as EditorDoc['characters'] };
        case 'locations': return { ...doc, locations: value as EditorDoc['locations'] };
        case 'unlocks': return { ...doc, unlocks: value as EditorDoc['unlocks'] };
        case 'calendar': return { ...doc, calendar: value as EditorDoc['calendar'] };
        // ⚠️ 必须与 DATA_FILES 同批加：buildDocFromParts 遍历 DATA_FILES 后调这里，
        // 少了这个 case 就走 default: return doc —— 磁盘上的 combats.json 被静默丢弃、
        // 读回来的是内置快照。表现是「用户在编辑器里改的战斗配置，每次打开都没了」，
        // 而 tsc 和 npm test 全程零报错。
        case 'combats': return { ...doc, combats: value as EditorDoc['combats'] };
        // 与 combats 同批的道理：少了这个 case，磁盘上的 labels.json 会被静默丢弃、
        // 读回来的是内置快照（「改的显示名每次打开都没了」），tsc 和 npm test 零报错。
        case 'labels': return { ...doc, labels: value as EditorDoc['labels'] };
        // 同批道理 ×3：少了这个 case，磁盘上的 chats.json 会被静默丢弃
        case 'chats': return { ...doc, chats: value as EditorDoc['chats'] };
        case 'evaluations': return { ...doc, evaluations: value as EditorDoc['evaluations'] };
        case 'missions': return { ...doc, missions: value as EditorDoc['missions'] };
        default: return doc;
    }
};

/** 把磁盘上读到的若干文件组装成文档；没读到 / 解析失败的部分用 fallback 顶上 */
export const buildDocFromParts = (
    parts: Partial<Record<DataFileKey, unknown>>,
    fallback: EditorDoc,
): EditorDoc => {
    let doc = fallback;
    for (const meta of DATA_FILES) {
        const v = parts[meta.key];
        if (v === undefined || v === null) continue;
        // 按 meta.shape 判定，而不是「不是 unlocks 就必须是个数组」——
        // 后者会让 calendar 这种对象形状的文件被静默跳过（从磁盘载入时整份作息丢失）
        const shapeOk = meta.shape === 'array' ? Array.isArray(v) : (typeof v === 'object' && !Array.isArray(v));
        if (!shapeOk) continue;
        doc = substitutePart(doc, meta.key, v);
    }
    return doc;
};

export const countLabelOf = (key: DataFileKey, count: number | null): string =>
    count === null ? '无法解析' : `${count} 条`;

export const canonicalJsonOf = (v: unknown): string => canonicalJson(v);
