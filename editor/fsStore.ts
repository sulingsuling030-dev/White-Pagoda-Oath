// ---------------------------------------------------------------
// 目录句柄持久化
//
// 解决的问题：以前每次保存都要弹 4 次「另存为」对话框，而且选过的路径
// 存在内存变量里，刷新页面就忘。这里改成——
//   1) 用 showDirectoryPicker 只选一次 content/ 目录
//   2) 句柄存进 IndexedDB，下次打开还在
//   3) 之后保存直接写入，一次对话框都不弹
//
// 权限说明：浏览器不会无条件长期放行写入。重开页面后 queryPermission
// 可能返回 'prompt'，此时必须由用户手势触发 requestPermission（一个
// 「允许写入」确认条，不是文件选择框），所以这里提供 reauthorizeDir。
//
// 写入：数据文件在 content/data/ 下（backupStore 的三代轮转会自动进
// 子目录），覆盖前旧版本另存为 <文件名>.bak1/.bak2/.bak3 —— 磁盘上的最后退路。
// ---------------------------------------------------------------

export interface FSBlobLike {
    text(): Promise<string>;
    /** 备份列表要显示「这份是哪天写的」，不能靠我们自己另存元数据 */
    lastModified?: number;
    name?: string;
    size?: number;
}

export interface FSFileHandleLike {
    createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
    /** 读旧内容用（生成 .bak）。mock 句柄可能没有，调用处需容错 */
    getFile?(): Promise<FSBlobLike>;
    remove?(): Promise<void>;
}

export interface FSDirHandleLike {
    name: string;
    queryPermission(opts: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
    requestPermission(opts: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
    getFileHandle(name: string, opts?: { create?: boolean }): Promise<FSFileHandleLike>;
    getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<FSDirHandleLike>;
    /** 删除目录里的条目。事务回滚要用（原文件本不存在时把新建的删回去）；
     *  部分浏览器没有这个方法，标成可选，调用处必须容错 */
    removeEntry?(name: string, opts?: { recursive?: boolean }): Promise<void>;
}

type DirPicker = (opts?: { id?: string; mode?: 'read' | 'readwrite' }) => Promise<FSDirHandleLike>;

const DB_NAME = 'WT_EDITOR_FS';
const STORE = 'handles';
const DIR_KEY = 'contentDir';
const PICKER_ID = 'wt-content-dir';

const RO = { mode: 'readwrite' as const };

/** 内存缓存，避免每次都读 IndexedDB */
let cachedDir: FSDirHandleLike | null = null;

const getPicker = (): DirPicker | null => {
    const w = window as unknown as { showDirectoryPicker?: DirPicker };
    return typeof w.showDirectoryPicker === 'function' ? w.showDirectoryPicker : null;
};

export const supportsDirPicker = (): boolean => getPicker() !== null;

// --- IndexedDB 读写 ---

const openDB = (): Promise<IDBDatabase> =>
    new Promise((res, rej) => {
        let req: IDBOpenDBRequest;
        try {
            req = indexedDB.open(DB_NAME, 1);
        } catch (e) {
            rej(e);
            return;
        }
        req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
        };
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
    });

const idbSet = async (key: string, val: unknown): Promise<void> => {
    const db = await openDB();
    return new Promise((res, rej) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(val, key);
        tx.oncomplete = () => { db.close(); res(); };
        tx.onerror = () => { db.close(); rej(tx.error); };
    });
};

const idbGet = async <T>(key: string): Promise<T | null> => {
    try {
        const db = await openDB();
        return await new Promise<T | null>((res, rej) => {
            const tx = db.transaction(STORE, 'readonly');
            const rq = tx.objectStore(STORE).get(key);
            rq.onsuccess = () => res((rq.result as T) ?? null);
            rq.onerror = () => rej(rq.error);
            tx.oncomplete = () => db.close();
        });
    } catch {
        return null;
    }
};

const idbDel = async (key: string): Promise<void> => {
    try {
        const db = await openDB();
        await new Promise<void>((res, rej) => {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).delete(key);
            tx.oncomplete = () => { db.close(); res(); };
            tx.onerror = () => { db.close(); rej(tx.error); };
        });
    } catch { /* 忽略 */ }
};

// --- 目录连接 ---

// 注意：本项目未开启 strict，布尔字面量判别式不会被收窄，
// 所以用字符串 status 做判别，避免调用处类型报错。
export type ConnectResult =
    | { status: 'ok'; name: string; hasEvents: boolean; persisted: boolean }
    | { status: 'error'; cancelled: boolean; reason: string };

/** 弹出目录选择器；浏览器会按 id 记住上次位置，通常直接就停在 content/ */
export const connectContentDir = async (): Promise<ConnectResult> => {
    const picker = getPicker();
    if (!picker) return { status: 'error', cancelled: false, reason: '当前浏览器不支持目录选择（需 Chrome / Edge 新版）' };

    let dir: FSDirHandleLike;
    try {
        dir = await picker({ id: PICKER_ID, mode: 'readwrite' });
    } catch (e) {
        const err = e as Error;
        if (err?.name === 'AbortError') return { status: 'error', cancelled: true, reason: '已取消' };
        return { status: 'error', cancelled: false, reason: err?.message ?? '未知错误' };
    }

    try {
        if (await dir.queryPermission(RO) !== 'granted' && await dir.requestPermission(RO) !== 'granted') {
            return { status: 'error', cancelled: false, reason: '未获得该目录的写入权限' };
        }
    } catch (e) {
        return { status: 'error', cancelled: false, reason: (e as Error).message };
    }

    // 校验是不是真的 content 目录，避免把 4 个 .ts 新建到别处
    let hasEvents = false;
    try {
        await dir.getFileHandle('events.ts');
        hasEvents = true;
    } catch { hasEvents = false; }

    cachedDir = dir;
    // 真实句柄可被结构化克隆，正常都能存下；存不下时本次会话仍可用，但要让用户知道
    let persisted = true;
    try { await idbSet(DIR_KEY, dir); } catch { persisted = false; }
    return { status: 'ok', name: dir.name, hasEvents, persisted };
};

/** 取回可用目录；权限不足返回 null（需调用 reauthorizeDir 重新授权） */
export const getConnectedDir = async (): Promise<FSDirHandleLike | null> => {
    if (cachedDir) {
        try {
            if (await cachedDir.queryPermission(RO) === 'granted') return cachedDir;
        } catch { return null; }
        return null;
    }
    if (!supportsDirPicker()) return null;
    const dir = await idbGet<FSDirHandleLike>(DIR_KEY);
    if (!dir) return null;
    try {
        if (await dir.queryPermission(RO) === 'granted') {
            cachedDir = dir;
            return dir;
        }
    } catch { return null; }
    return null;
};

/** 只看有没有记住过目录，不检查权限（用于区分「没连过」和「连过但需重新授权」） */
export const hasRememberedDir = async (): Promise<boolean> => {
    if (cachedDir) return true;
    if (!supportsDirPicker()) return false;
    return (await idbGet<FSDirHandleLike>(DIR_KEY)) !== null;
};

/** 权限过期时重新授权——必须在用户点击的回调里调用 */
export const reauthorizeDir = async (): Promise<{ ok: boolean; name?: string; reason?: string }> => {
    const dir = cachedDir ?? await idbGet<FSDirHandleLike>(DIR_KEY);
    if (!dir) return { ok: false, reason: '没有已记住的目录' };
    try {
        if (await dir.requestPermission(RO) !== 'granted') return { ok: false, reason: '未获得写入权限' };
        cachedDir = dir;
        return { ok: true, name: dir.name };
    } catch (e) {
        return { ok: false, reason: (e as Error).message };
    }
};

export const disconnectDir = async (): Promise<void> => {
    cachedDir = null;
    await idbDel(DIR_KEY);
};

/** 进入子目录（如 content/ → data/），不存在则创建 */
const enterSubDirs = async (dir: FSDirHandleLike, relPath: string): Promise<{ dir: FSDirHandleLike; name: string }> => {
    const parts = relPath.split('/').filter(Boolean);
    let cur = dir;
    for (const p of parts.slice(0, -1)) {
        cur = await cur.getDirectoryHandle(p, { create: true });
    }
    return { dir: cur, name: parts[parts.length - 1] };
};

/**
 * 按 'data/events.json' 这类相对路径定位所在目录与文件名。
 * create=false 时不建子目录（只读路径绝对不能顺手建目录）。
 */
export const resolveRelPath = async (dir: FSDirHandleLike, relPath: string, opts: { create?: boolean } = {}):
    Promise<{ dir: FSDirHandleLike; name: string } | null> => {
    const parts = relPath.split('/').filter(Boolean);
    if (parts.length === 0) return null;
    let cur = dir;
    for (const p of parts.slice(0, -1)) {
        try {
            cur = await cur.getDirectoryHandle(p, { create: opts.create });
        } catch {
            return null; // 子目录不存在，且不该新建
        }
    }
    return { dir: cur, name: parts[parts.length - 1] };
};

/**
 * 只读「现有」文件句柄：文件不存在返回 null，不抛异常。
 * 注意 create 千万别传 true —— 「看一下有没有」这个动作不能凭空造文件。
 */
export const getExistingFileHandle = async (dir: FSDirHandleLike, relPath: string): Promise<FSFileHandleLike | null> => {
    const loc = await resolveRelPath(dir, relPath);
    if (!loc) return null;
    try {
        return await loc.dir.getFileHandle(loc.name);
    } catch {
        return null; // NotFoundError：文件不存在
    }
};

export type ReadResult =
    | { status: 'ok'; text: string; lastModified?: number; size?: number }
    | { status: 'missing' }
    | { status: 'error'; reason: string };

/** 读文件内容。文件不存在 → missing；句柄不支持读 → error；一律不抛异常 */
export const readFileFromDir = async (dir: FSDirHandleLike, relPath: string): Promise<ReadResult> => {
    const fh = await getExistingFileHandle(dir, relPath);
    if (!fh) return { status: 'missing' };
    if (typeof fh.getFile !== 'function') {
        return { status: 'error', reason: '当前环境的目录句柄不支持读取文件内容' };
    }
    try {
        const file = await fh.getFile();
        const text = await file.text();
        return { status: 'ok', text, lastModified: file.lastModified, size: file.size };
    } catch (e) {
        return { status: 'error', reason: (e as Error).message };
    }
};

/** 列目录条目名（用于发现遗留的 .bak / .broken-* 等文件）。列不出返回 null，不抛异常 */
export const listDirEntries = async (dir: FSDirHandleLike, relPath: string): Promise<string[] | null> => {
    const loc = relPath === '' ? { dir, name: '' } : await resolveRelPath(dir, relPath);
    if (!loc) return null;
    try {
        const target = relPath === '' ? loc.dir : await loc.dir.getDirectoryHandle(loc.name);
        const names: string[] = [];
        const it = (target as unknown as {
            entries?(): AsyncIterableIterator<[string, { kind?: string }]>;
            keys?(): AsyncIterableIterator<string>;
        });
        if (typeof it.entries === 'function') {
            for await (const [name] of it.entries()) names.push(name);
        } else if (typeof it.keys === 'function') {
            for await (const name of it.keys()) names.push(name);
        } else {
            return null; // 老浏览器没有异步迭代器：备份列表退化为按名逐个探测
        }
        return names;
    } catch {
        return null;
    }
};

/** 删除条目（事务回滚用）。不支持或被拒 → 返回失败原因，不抛异常 */
export const removeEntryFromDir = async (dir: FSDirHandleLike, relPath: string): Promise<{ ok: boolean; reason?: string }> => {
    const loc = await resolveRelPath(dir, relPath);
    if (!loc) return { ok: false, reason: '路径不合法' };
    const targetDir = loc.dir;
    if (typeof targetDir.removeEntry !== 'function') {
        return { ok: false, reason: '当前环境的目录句柄不支持删除条目' };
    }
    try {
        await targetDir.removeEntry(loc.name);
        return { ok: true };
    } catch (e) {
        return { ok: false, reason: (e as Error).message };
    }
};

/** 写入单个文件（支持 'data/events.json' 这类相对路径，不存在则创建） */
export const writeFileToDir = async (dir: FSDirHandleLike, relPath: string, content: string): Promise<void> => {
    const { dir: targetDir, name } = await enterSubDirs(dir, relPath);
    const fh = await targetDir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(content);
    await w.close();
};

