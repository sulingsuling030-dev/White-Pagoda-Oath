// ============================================================
// editor/EditorApp.tsx — 剧情编辑器主壳
//
// 五个功能页：
//   剧情事件  事件增删改 + 可折叠分类（角色线）+ 触发条件 + 选项效果 + 一键试玩
//   关系图    事件链节点图，随增删改实时同步，死链自动标红
//   角色档案  角色增删改 + 全字段可视化编辑
//   解锁管理  角色 / 地点的解锁条件
//   测试沙盒  改数值、预览触发、导出测试存档
//
// 安全网：Ctrl+Z / Ctrl+Shift+Z 撤销重做、Ctrl+S 保存、
//        保存前差量确认 + 自动历史快照 + 完整备份导出。
// ============================================================

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { GameEvent, Character, GameLocation, CharacterId, StoryStage } from '../types';
import { GAME_EVENTS } from '../content/events';
import { CHARACTER_ROSTER } from '../content/characters';
import { LOCATIONS } from '../content/locations';
import { CHARACTER_UNLOCKS, LOCATION_UNLOCKS } from '../content/progress';
import {
    EditorDoc, emptyEvent, emptyCharacter, generateEventId, generateCharacterId,
    docToDataFiles,
    saveSourceFile, supportsDirectSave,
    saveDraft, loadDraft, clearDraft, validateDoc,
    setBaseline, getBaseline, resetBaseline, pushHistory, listHistoryMeta, getHistoryDoc,
    getOrigin, syncOrigin, resetOrigin,
    diffDocs, diffDocsDetail, DocDiffDetail, exportBackup, importBackup,
} from './model';
import { validateContentDoc } from '../content/validateContent';
import { derivePlaytestPatch, describePlaytestPatch } from './playtest';
import { launchPlaytest, PlaytestPayload } from '../playtestBoot';
import { SandboxState, initialSandbox } from './sandbox';
import { EventList } from './EventList';
import { EventForm } from './EventForm';
import { GraphView } from './GraphView';
import { CharacterPanel } from './CharacterPanel';
import { UnlockPanel } from './UnlockPanel';
import { SandboxPanel } from './SandboxPanel';
import { HistoryPanel } from './HistoryPanel';
import {
    connectContentDir, getConnectedDir, reauthorizeDir, disconnectDir,
    writeDataFileWithBackup, supportsDirPicker, hasRememberedDir,
} from './fsStore';

type Tab = 'EVENTS' | 'GRAPH' | 'CHARACTERS' | 'UNLOCKS' | 'SANDBOX';

/** 目录连接状态：unknown=启动检测中 / none=未连接 / connected=可用 / need-auth=已记住但需重新授权 */
type DirState = 'unknown' | 'none' | 'connected' | 'need-auth';

const AUTO_SAVE_KEY = 'WT_EDITOR_AUTOSAVE_V1';

const TABS: { id: Tab; label: string }[] = [
    { id: 'EVENTS', label: '剧情事件' },
    { id: 'GRAPH', label: '关系图' },
    { id: 'CHARACTERS', label: '角色档案' },
    { id: 'UNLOCKS', label: '解锁管理' },
    { id: 'SANDBOX', label: '测试沙盒' },
];

/** 项目打包时内置的数据（即当前 content/ 文件的真实内容） */
const projectDoc = (): EditorDoc => ({
    events: GAME_EVENTS,
    unlocks: { characters: CHARACTER_UNLOCKS, locations: LOCATION_UNLOCKS },
    characters: CHARACTER_ROSTER,
    locations: LOCATIONS,
});

export const EditorApp: React.FC = () => {
    const [doc, setDoc] = useState<EditorDoc>(() => loadDraft() ?? projectDoc());
    /**
     * 顶部黄条的含义 =「当前内容还没写回磁盘」。
     * 注意不能用「有没有草稿」判断：草稿每次改动都会自动存，保存成功后它依然存在，
     * 那样黄条就永远消不掉。所以改成拿草稿内容与项目内置数据做比较。
     */
    const [isDraft, setIsDraft] = useState(() => {
        const d = loadDraft();
        return d !== null && JSON.stringify(d) !== JSON.stringify(projectDoc());
    });
    /** 本次会话是否真的改过东西（撤销/重做也算） */
    const dirtyRef = useRef(false);
    /** 上次压入历史快照的时间，用于给自动保存节流 */
    const lastPushRef = useRef(0);
    const [tab, setTab] = useState<Tab>('EVENTS');
    const [selectedEventId, setSelectedEventId] = useState<string | null>(doc.events[0]?.id ?? null);
    const [sandbox, setSandbox] = useState<SandboxState>(() => initialSandbox((loadDraft() ?? projectDoc()).characters));
    const [toast, setToast] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [showIssues, setShowIssues] = useState(false);
    const [showHistory, setShowHistory] = useState(false);
    const [historyMeta, setHistoryMeta] = useState(() => listHistoryMeta(doc));
    const [repeatPlaytest, setRepeatPlaytest] = useState(false);

    // --- content 目录连接 ---
    const [dirState, setDirState] = useState<DirState>('unknown');
    const [dirName, setDirName] = useState<string>('');
    const dirStateRef = useRef<DirState>('unknown');
    dirStateRef.current = dirState;
    /** 自动保存：连上目录后，停止编辑 3 秒自动写盘 */
    const [autoSave, setAutoSave] = useState<boolean>(() => {
        try { return localStorage.getItem(AUTO_SAVE_KEY) === '1'; } catch { return false; }
    });

    // --- 撤销 / 重做 ---
    const undoRef = useRef<{ past: EditorDoc[]; future: EditorDoc[]; lastTs: number }>(
        { past: [], future: [], lastTs: 0 });
    const [canUndo, setCanUndo] = useState(false);
    const [canRedo, setCanRedo] = useState(false);

    /** 所有会修改数据的入口都走这里：自动入撤销栈，连续输入会被合并成一步 */
    const commit = (next: EditorDoc) => {
        if (next === doc) return;
        const now = Date.now();
        const st = undoRef.current;
        const coalesce = st.past.length > 0 && now - st.lastTs < 900;
        st.lastTs = now;
        if (!coalesce) st.past = [...st.past, doc].slice(-60);
        st.future = [];
        setCanUndo(true);
        setCanRedo(false);
        dirtyRef.current = true;
        setDoc(next);
    };

    const undo = () => {
        const st = undoRef.current;
        if (!st.past.length) return;
        const prev = st.past[st.past.length - 1];
        st.past = st.past.slice(0, -1);
        st.future = [doc, ...st.future].slice(0, 60);
        setCanUndo(st.past.length > 0);
        setCanRedo(true);
        dirtyRef.current = true;
        setDoc(prev);
    };

    const redo = () => {
        const st = undoRef.current;
        if (!st.future.length) return;
        const next = st.future[0];
        st.future = st.future.slice(1);
        st.past = [...st.past, doc].slice(-60);
        setCanUndo(true);
        setCanRedo(st.future.length > 0);
        dirtyRef.current = true;
        setDoc(next);
    };

    // 每次改动自动存草稿（改过才标「未保存」，保存成功后会被清掉）
    useEffect(() => {
        saveDraft(doc);
        setIsDraft(dirtyRef.current);
    }, [doc]);

    // 记录基线（项目文件的初始样子，用于保存前的差量确认）
    // 并推进安全锚点：只有「草稿与磁盘上的项目文件一致」时才会刷新，
    // 所以未保存的修改不会把这条「回到开工前」的退路冲掉。
    useEffect(() => {
        const proj = projectDoc();
        setBaseline(proj);
        syncOrigin(proj, doc);
    }, []);

    const showToast = (msg: string) => {
        setToast(msg);
        setTimeout(() => setToast(null), 6000);
    };

    const issues = useMemo(() => validateDoc(doc), [doc]);
    const errorCount = issues.filter(i => i.level === 'error').length;
    const warnCount = issues.length - errorCount;

    const selectedEvent = doc.events.find(e => e.id === selectedEventId) ?? null;

    // --- 事件操作 ---
    const updateEvent = (updated: GameEvent) => {
        commit({ ...doc, events: doc.events.map(e => e.id === selectedEventId ? updated : e) });
        if (updated.id !== selectedEventId) setSelectedEventId(updated.id);
    };

    /** 从剧情列表或关系图的空格新建；带 stage 时直接落在对应的关系阶段上 */
    const createEvent = (characterId?: CharacterId, stage?: StoryStage) => {
        const cid = characterId ?? CharacterId.NONE;
        const id = generateEventId(doc.events, cid);
        commit({ ...doc, events: [...doc.events, emptyEvent(id, cid, stage ?? '初识')] });
        setSelectedEventId(id);
        setTab('EVENTS');
    };

    const deleteEvent = () => {
        if (!selectedEvent) return;
        if (!window.confirm(`确定删除剧情【${selectedEvent.title}】吗？`)) return;
        commit({ ...doc, events: doc.events.filter(e => e.id !== selectedEvent.id) });
        setSelectedEventId(null);
    };

    const duplicateEvent = () => {
        if (!selectedEvent) return;
        let id = `${selectedEvent.id}_COPY`;
        let n = 2;
        while (doc.events.some(e => e.id === id)) id = `${selectedEvent.id}_COPY${n++}`;
        const copy: GameEvent = JSON.parse(JSON.stringify({ ...selectedEvent, id, title: selectedEvent.title + '（副本）' }));
        commit({ ...doc, events: [...doc.events, copy] });
        setSelectedEventId(id);
    };

    const selectAndEdit = (id: string) => {
        setSelectedEventId(id);
        setTab('EVENTS');
    };

    // --- 从这条剧情直接试玩 ---
    const handlePlaytest = () => {
        if (!selectedEvent) return;
        const payload: PlaytestPayload = {
            v: 1,
            eventId: selectedEvent.id,
            ts: Date.now(),
            repeat: repeatPlaytest,
            // 按前置条件反推初始状态，保证这条剧情一定能触发
            patch: derivePlaytestPatch(selectedEvent),
            // 带上草稿本身，未保存的修改也能立刻看到
            events: doc.events,
        };
        const opened = launchPlaytest(payload);
        const lines = describePlaytestPatch(selectedEvent);
        showToast(`已启动试玩：${selectedEvent.title}\n自动备好的前置条件 —— ${lines.join('；')}\n\n（未保存的修改也会在试玩中生效，无需重新打包）`
            + (opened ? '' : `\n\n⚠ 浏览器拦截了新窗口。请直接双击项目文件夹里的 白塔誓约.html —— 数据已经备好，打开即进入试玩。`));
    };

    // --- 角色操作 ---
    const createCharacter = () => {
        const id = generateCharacterId(doc.characters);
        commit({ ...doc, characters: [...doc.characters, emptyCharacter(id, '新角色')] });
    };

    // --- 保存到项目 ---
    // 落盘的是 content/data/ 下的四个 .json（纯数据）；
    // 结构校验规则在 content/validateContent.ts，与游戏启动时跑的是同一套。

    /**
     * 执行保存。silent=true 用于自动保存：不弹任何确认框。
     * 优先写进「已连接的 content 目录」（一次对话框都不弹，且覆盖前自动留 .bak）；
     * 没连接时才退回逐个文件另存为 / 下载。
     */
    const doSave = async (opts: { silent?: boolean } = {}): Promise<void> => {
        const silent = !!opts.silent;

        if (!silent && !dirtyRef.current) {
            showToast('没有需要保存的改动。');
            return;
        }
        if (!silent && errorCount > 0 && !window.confirm(
            `存在 ${errorCount} 个错误（如剧情死链、空 ID），保存后游戏可能会出问题。\n\n仍要保存吗？`)) return;

        // 结构体检：与游戏启动时跑的是同一套规则。
        // 结构性错误会让引擎崩溃，所以自动保存直接跳过本次写入，
        // 手动保存则列出错误让用户决定。
        const dataIssues = validateContentDoc(doc);
        const dataErrors = dataIssues.filter(i => i.level === 'error');
        if (dataErrors.length > 0) {
            const listing = dataErrors.slice(0, 6).map(i => `· ${i.at}: ${i.text}`).join('\n')
                + (dataErrors.length > 6 ? `\n· …另有 ${dataErrors.length - 6} 条` : '');
            if (silent) {
                showToast(`⚠ 自动保存已跳过：数据结构有 ${dataErrors.length} 个错误，修好后再存。\n${listing}`);
                return;
            }
            if (!window.confirm(
                `数据结构体检发现 ${dataErrors.length} 个错误：\n\n${listing}\n\n`
                + `这些错误可能导致游戏无法运行。仍要保存吗？`)) return;
        }

        // 差量确认：让用户清楚这次覆盖会改掉什么（自动保存时跳过，否则会一直弹窗）
        const baseline = getBaseline()?.doc;
        if (!silent && baseline) {
            const d = diffDocs(baseline, doc);
            const total = d.added.length + d.removed.length + d.changed.length;
            if (total > 0) {
                const detail = [
                    `新增剧情 ${d.added.length} 条`,
                    `删除剧情 ${d.removed.length} 条`,
                    `修改剧情 ${d.changed.length} 条`,
                ].join('　');
                if (!window.confirm(
                    `即将覆盖项目里 content/data/ 下的 4 个 JSON 数据文件：\n\n${detail}\n\n`
                    + `覆盖前的版本会自动存入「历史」，磁盘上也会留 .bak 备份，随时可回滚。\n\n继续保存吗？`)) return;
            }
        }

        // 写盘前先留一份快照。
        // 自动保存会高频触发，这里做节流：静默保存最多每分钟留一份，
        // 否则 10 个历史槽位会被几秒钟内的连续改动冲光，回滚就失效了。
        if (!silent || Date.now() - lastPushRef.current > 60_000) {
            pushHistory(doc);
            lastPushRef.current = Date.now();
        }
        setSaving(true);
        try {
            const files = docToDataFiles(doc);
            const dir = await getConnectedDir();
            if (dir) {
                for (const f of files) {
                    await writeDataFileWithBackup(dir, f.path, f.json);
                }
                markSaved();
                setDirState('connected');
                if (!dirName) setDirName(dir.name);
                showToast(`✅ 已写入 ${dir.name}/data/ 下的 4 个 JSON 数据文件${silent ? '（自动保存）' : ''}，旧版本已留 .bak。\n`
                    + 'dev 服务器运行时游戏已自动热更新；双击版请运行「重新打包并试玩.bat」。');
                return;
            }

            const results: string[] = [];
            for (const f of files) {
                results.push(await saveSourceFile(f.key, f.name, f.json));
            }
            markSaved();
            if (results.every(r => r === 'direct')) {
                showToast('✅ 已写入 4 个 JSON 数据文件（events / unlocks / characters / locations）。\n'
                    + '请确认它们落在项目的 content/data/ 目录下；双击版请运行「重新打包并试玩.bat」。\n\n'
                    + '提示：点顶栏「连接目录」可以让以后每次保存都不用再选路径，还会自动留 .bak 备份。');
            } else {
                showToast('已下载 4 个 JSON 数据文件，请将它们放入项目的 content/data/ 目录替换同名文件，然后重新打包。');
            }
        } catch (e) {
            if ((e as Error).name === 'AbortError') {
                showToast('已取消保存。');
            } else {
                showToast('保存失败：' + (e as Error).message);
            }
        } finally {
            setSaving(false);
        }
    };

    /** 落盘成功后的收尾：清掉「未保存」提示、推进基线、刷新历史列表 */
    const markSaved = () => {
        resetBaseline(doc);
        setHistoryMeta(listHistoryMeta(doc));
        dirtyRef.current = false;
        setIsDraft(false);
    };

    const handleSave = () => { void doSave(); };

    // --- 启动/重连：取回上次记住的目录 ---
    useEffect(() => {
        let alive = true;
        void (async () => {
            if (!supportsDirPicker()) { if (alive) setDirState('none'); return; }
            const dir = await getConnectedDir();
            if (!alive) return;
            if (dir) { setDirName(dir.name); setDirState('connected'); return; }
            // 句柄还在但权限被浏览器收回 → 需要用户点一下授权
            setDirState(await hasRememberedDir() ? 'need-auth' : 'none');
        })();
        return () => { alive = false; };
    }, []);

    const handleConnectDir = async () => {
        const r = await connectContentDir();
        if (r.status === 'error') {
            if (r.cancelled) return;
            showToast('连接失败：' + r.reason);
            return;
        }
        setDirName(r.name);
        setDirState('connected');
        const tail = r.persisted
            ? '以后每次打开、每次保存都不用再选路径。'
            : '本次会话内保存不用选路径，但没能记住它，下次打开要重新连接。';
        if (!r.hasEvents) {
            showToast(`已连接「${r.name}」，但这个目录里没找到 events.ts。\n`
                + `如果选错了目录，保存时会在那里新建 4 个文件 —— 建议点「断开」后重选项目的 content 目录。`);
        } else {
            showToast(`已连接 content 目录「${r.name}」。\n${tail}`);
        }
    };

    const handleReauthDir = async () => {
        const r = await reauthorizeDir();
        if (r.ok) {
            setDirState('connected');
            if (r.name) setDirName(r.name);
            showToast('授权成功，可以直接保存了。');
        } else {
            showToast('授权失败：' + (r.reason ?? '未知原因'));
        }
    };

    const handleDisconnectDir = async () => {
        await disconnectDir();
        setDirState('none');
        setDirName('');
        showToast('已断开目录，下次保存会重新询问位置。');
    };

    const toggleAutoSave = () => {
        setAutoSave(prev => {
            const next = !prev;
            try { localStorage.setItem(AUTO_SAVE_KEY, next ? '1' : '0'); } catch { /* 忽略 */ }
            return next;
        });
    };

    // --- 自动保存：停止编辑 3 秒后静默写盘 ---
    const doSaveRef = useRef(doSave);
    doSaveRef.current = doSave;
    useEffect(() => {
        if (!autoSave) return;
        if (dirStateRef.current !== 'connected') return;
        if (!dirtyRef.current) return;
        const t = setTimeout(() => { void doSaveRef.current({ silent: true }); }, 3000);
        return () => clearTimeout(t);
    }, [doc, autoSave, dirState]);

    const handleResetToProject = () => {
        if (!window.confirm('放弃当前草稿，恢复为项目文件（打包时内置）的数据？')) return;
        clearDraft();
        const fresh = projectDoc();
        commit(fresh);
        // 已回到项目文件的状态，不算「有未保存改动」
        dirtyRef.current = false;
        setIsDraft(false);
        resetBaseline(fresh);
        resetOrigin(fresh);
        setSandbox(initialSandbox(fresh.characters));
        setSelectedEventId(null);
        setIsDraft(false);
        showToast('已恢复为项目数据。');
    };

    /** 把差异摘要拼成一句话，回滚前让用户看清会变成什么 */
    const describeChange = (d: DocDiffDetail): string => {
        if (d.total === 0) return '内容完全一致，没有差异';
        const parts: string[] = [];
        const push = (n: number, verb: string, unit: string) => { if (n) parts.push(`${verb}${unit} ${n} 条`); };
        push(d.events.added.length, '新增', '剧情');
        push(d.events.changed.length, '修改', '剧情');
        push(d.events.removed.length, '删除', '剧情');
        push(d.characters.added.length, '新增', '角色');
        push(d.characters.changed.length, '修改', '角色');
        push(d.characters.removed.length, '删除', '角色');
        push(d.locations.added.length, '新增', '地点');
        push(d.locations.changed.length, '修改', '地点');
        push(d.locations.removed.length, '删除', '地点');
        if (d.unlocks) parts.push('解锁规则有调整');
        return parts.join('　');
    };

    const handleRestoreHistory = (ts: number) => {
        const old = getHistoryDoc(ts);
        if (!old) return;
        const change = describeChange(diffDocsDetail(doc, old));
        if (!window.confirm(
            `回滚到 ${new Date(ts).toLocaleString('zh-CN', { hour12: false })}？\n\n`
            + `回滚后相对当前会：${change}\n\n`
            + `当前未保存的改动会进入撤销历史，可以用 Ctrl+Z 找回来。`)) return;
        commit(old);
        setShowHistory(false);
        showToast('已回滚到所选版本（记得点「保存到项目」写回文件）。');
    };

    const handleRestoreOrigin = () => {
        const b = getOrigin();
        if (!b || !b.doc) return;
        const change = describeChange(diffDocsDetail(doc, b.doc));
        if (!window.confirm(
            `回到安全锚点（最近一次与项目文件同步的版本）？\n\n`
            + `回滚后相对当前会：${change}\n\n`
            + `当前未保存的改动会进入撤销历史，可以用 Ctrl+Z 找回来。`)) return;
        commit(b.doc);
        setShowHistory(false);
        showToast('已回到安全锚点（记得点「保存到项目」写回文件）。');
    };

    const backupInputRef = useRef<HTMLInputElement>(null);
    const handleImportBackup = async (file: File) => {
        const text = await file.text();
        const imported = importBackup(text);
        if (!imported) { showToast('导入失败：文件不是有效的剧情备份。'); return; }
        commit(imported);
        showToast('已导入备份内容（还需要点「保存到项目」才会写回文件）。');
    };

    // --- 快捷键 ---
    const saveRef = useRef(handleSave);
    saveRef.current = handleSave;
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (!(e.ctrlKey || e.metaKey)) return;
            const k = e.key.toLowerCase();
            if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
            else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); }
            else if (k === 's') { e.preventDefault(); void saveRef.current(); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [doc]);

    const activeTabClass = 'bg-indigo-600 text-white';
    const idleTabClass = 'text-slate-400 hover:text-white hover:bg-slate-800';
    const iconBtn = 'px-2 py-1.5 rounded text-xs transition-colors disabled:opacity-30';

    return (
        <div className="h-screen w-screen flex flex-col bg-slate-100 text-slate-800 select-none">
            {/* 顶栏 */}
            <header className="h-14 bg-slate-900 flex items-center px-5 gap-3 shrink-0 shadow-md z-20">
                <div className="flex items-center gap-2">
                    <span className="w-2 h-2 bg-indigo-400 rounded-full animate-pulse" />
                    <h1 className="font-bold text-slate-100 tracking-wide">白塔誓约 · 剧情编辑器</h1>
                    <span className="text-[10px] font-mono text-indigo-300 uppercase tracking-widest">DEV TOOL</span>
                </div>

                <nav className="flex gap-1 ml-4">
                    {TABS.map(t => (
                        <button key={t.id} onClick={() => setTab(t.id)}
                            className={`px-4 py-1.5 rounded text-sm font-bold transition-colors ${tab === t.id ? activeTabClass : idleTabClass}`}>
                            {t.label}
                        </button>
                    ))}
                </nav>

                <div className="ml-auto flex items-center gap-1.5">
                    <button onClick={undo} disabled={!canUndo} title="撤销 (Ctrl+Z)"
                        className={`${iconBtn} text-slate-300 hover:bg-slate-800`}>↶ 撤销</button>
                    <button onClick={redo} disabled={!canRedo} title="重做 (Ctrl+Shift+Z)"
                        className={`${iconBtn} text-slate-300 hover:bg-slate-800`}>↷ 重做</button>

                    <span className="w-px h-5 bg-slate-700 mx-1" />

                    {(errorCount > 0 || warnCount > 0) && (
                        <button onClick={() => setShowIssues(s => !s)}
                            className={`text-xs font-bold px-2 py-1 rounded ${errorCount > 0 ? 'text-red-400 hover:bg-red-900/30' : 'text-amber-400 hover:bg-amber-900/30'}`}>
                            {errorCount > 0 ? `${errorCount} 错误` : ''}
                            {errorCount > 0 && warnCount > 0 ? ' / ' : ''}
                            {warnCount > 0 ? `${warnCount} 警告` : ''}
                        </button>
                    )}
                    <button onClick={() => { setHistoryMeta(listHistoryMeta(doc)); setShowHistory(s => !s); }}
                        className={`${iconBtn} ${showHistory ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}>
                        历史
                    </button>
                    <button onClick={() => exportBackup(doc)}
                        title="导出完整备份 .json"
                        className={`${iconBtn} text-slate-400 hover:text-white hover:bg-slate-800`}>备份</button>
                    <button onClick={() => backupInputRef.current?.click()}
                        title="导入备份 .json"
                        className={`${iconBtn} text-slate-400 hover:text-white hover:bg-slate-800`}>导入</button>
                    <input ref={backupInputRef} type="file" accept="application/json,.json" className="hidden"
                        onChange={e => { const f = e.target.files?.[0]; if (f) void handleImportBackup(f); e.target.value = ''; }} />
                    <button onClick={handleResetToProject}
                        className="text-xs text-slate-400 hover:text-white px-2 py-1.5">重置为项目数据</button>
                    <span className="w-px h-5 bg-slate-700 mx-1" />

                    {dirState === 'connected' ? (
                        <button onClick={handleDisconnectDir}
                            title={`已连接目录「${dirName}」，保存会直接写入。点击断开。`}
                            className="text-xs text-emerald-300 hover:text-white hover:bg-slate-800 px-2 py-1.5 rounded flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                            {dirName || 'content'}
                        </button>
                    ) : dirState === 'need-auth' ? (
                        <button onClick={handleReauthDir}
                            title="浏览器收回了这个目录的写入权限，点一下即可恢复（不会让你重新找路径）"
                            className="text-xs px-2 py-1.5 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/30">
                            重新授权
                        </button>
                    ) : (
                        <button onClick={handleConnectDir} disabled={!supportsDirPicker()}
                            title={supportsDirPicker()
                                ? '选一次项目的 content 目录，以后保存直接写入，不用再找路径'
                                : '当前浏览器不支持，只能用逐个文件另存为'}
                            className="text-xs px-2 py-1.5 rounded text-amber-300 hover:bg-slate-800 disabled:opacity-40">
                            连接目录
                        </button>
                    )}

                    <button onClick={toggleAutoSave}
                        title={dirState === 'connected'
                            ? '开启后，停止编辑 3 秒自动写入已连接的目录'
                            : '需要先连接目录才能自动保存'}
                        className={`text-xs px-2 py-1.5 rounded flex items-center gap-1.5 transition-colors ${
                            autoSave && dirState === 'connected'
                                ? 'text-emerald-300 hover:bg-slate-800'
                                : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}>
                        <span className={`w-3 h-3 rounded-sm border flex items-center justify-center ${
                            autoSave ? 'bg-emerald-500 border-emerald-500' : 'border-slate-500'}`}>
                            {autoSave && <span className="text-[9px] text-white leading-none">✓</span>}
                        </span>
                        自动保存
                    </button>

                    <button onClick={handleSave} disabled={saving}
                        className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-bold rounded transition-colors">
                        {saving ? '保存中…' : supportsDirectSave() ? '保存到项目' : '导出数据文件'}
                    </button>
                </div>
            </header>

            {/* 版本历史抽屉 */}
            {showHistory && (
                <HistoryPanel
                    history={historyMeta}
                    baseline={getOrigin()}
                    current={doc}
                    onRestore={handleRestoreHistory}
                    onRestoreBaseline={handleRestoreOrigin}
                    onClose={() => setShowHistory(false)} />
            )}

            {/* 校验问题展开区 */}
            {showIssues && issues.length > 0 && (
                <div className="bg-white border-b border-slate-200 px-5 py-3 max-h-48 overflow-y-auto custom-scrollbar shrink-0">
                    <ul className="space-y-1">
                        {issues.map((i, idx) => (
                            <li key={idx}>
                                <button
                                    onClick={() => i.eventId && selectAndEdit(i.eventId)}
                                    className={`text-xs text-left ${i.level === 'error' ? 'text-red-600' : 'text-amber-600'} ${i.eventId ? 'hover:underline' : ''}`}>
                                    {i.level === 'error' ? '✗' : '!'} {i.text}
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {/* 草稿提示 */}
            {isDraft && (
                <div className="bg-amber-50 border-b border-amber-200 px-5 py-1.5 text-xs text-amber-700 flex items-center gap-2 shrink-0">
                    <span>
                        有未保存的改动（已自动存为本浏览器草稿，随时可撤销/回滚）。
                        点「保存到项目」会把它们写入 <b>content/data/ 下的 .json 文件</b>（旧版本自动留 .bak）；
                        之后需运行「重新打包并试玩.bat」，游戏才会看到新版。
                        「▶ 试玩这条」可直接预览草稿，不用打包。
                    </span>
                </div>
            )}

            {/* 主体 */}
            <div className="flex-1 overflow-hidden">
                {tab === 'EVENTS' && (
                    <div className="h-full flex">
                        <div className="w-72 shrink-0 border-r border-slate-200 bg-white">
                            <EventList events={doc.events} characters={doc.characters}
                                selectedId={selectedEventId} issues={issues}
                                onSelect={setSelectedEventId} onCreate={createEvent} />
                        </div>
                        <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
                            {selectedEvent ? (
                                <EventForm event={selectedEvent} allEvents={doc.events}
                                    characters={doc.characters} locations={doc.locations}
                                    onChange={updateEvent} onDelete={deleteEvent} onDuplicate={duplicateEvent}
                                    onPlaytest={handlePlaytest}
                                    repeatPlaytest={repeatPlaytest}
                                    onToggleRepeat={() => setRepeatPlaytest(v => !v)} />
                            ) : (
                                <div className="h-full flex items-center justify-center text-slate-400 text-sm">
                                    从左侧选择一个事件，或点击「新建剧情事件」
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {tab === 'GRAPH' && (
                    <GraphView events={doc.events} characters={doc.characters}
                        selectedId={selectedEventId} onSelect={selectAndEdit} onCreate={createEvent} />
                )}

                {tab === 'CHARACTERS' && (
                    <CharacterPanel characters={doc.characters} locations={doc.locations}
                        events={doc.events} onChange={characters => commit({ ...doc, characters })} />
                )}

                {tab === 'UNLOCKS' && (
                    <UnlockPanel unlocks={doc.unlocks}
                        onChange={unlocks => commit({ ...doc, unlocks })}
                        events={doc.events}
                        characters={doc.characters}
                        locations={doc.locations} />
                )}

                {tab === 'SANDBOX' && (
                    <SandboxPanel doc={doc} sandbox={sandbox} onSandboxChange={setSandbox} />
                )}
            </div>

            {/* Toast */}
            {toast && (
                <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-xl">
                    <div className="bg-slate-900 text-slate-100 text-sm px-5 py-3 rounded-lg shadow-2xl border border-slate-700 leading-relaxed whitespace-pre-line">
                        {toast}
                    </div>
                </div>
            )}
        </div>
    );
};
