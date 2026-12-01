// ============================================================
// editor/EditorApp.tsx — 可视化开发编辑器主壳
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
import { GameEvent, Character, GameLocation, CharacterId, LocationId, StoryStage } from '../types';
import { GAME_EVENTS } from '../content/events';
import { CHARACTER_ROSTER } from '../content/characters';
import { LOCATIONS } from '../content/locations';
import { CHARACTER_UNLOCKS, LOCATION_UNLOCKS } from '../content/progress';
import { CALENDAR } from '../content/calendar';
import { COMBATS } from '../content/combats';
import { LABELS } from '../content/labels';
import { CHATS } from '../content/chats';
import { EVALUATIONS } from '../content/evaluations';
import { MISSIONS_DATA } from '../content/missions';
import {
    EditorDoc, emptyEvent, emptyCharacter, emptyMission,
    generateEventId, generateCharacterId, generateMissionId,
    docToDataFiles,
    saveSourceFile, supportsDirectSave,
    saveDraft, loadDraft, clearDraft, validateDoc, ValidationIssue,
    setBaseline, getBaseline, resetBaseline, pushHistory, listHistoryMeta, getHistoryDoc,
    getOrigin, syncOrigin, resetOrigin,
    diffDocs, diffDocsDetail, DocDiffDetail, exportBackup, importBackup,
} from './model';
import { validateContentDoc } from '../content/validateContent';
import { derivePlaytestPatch, describePlaytestPatch } from './playtest';
import { launchPlaytest, PlaytestPayload } from '../playtestBoot';
import { SandboxState, initialSandbox, collectKnownFlags } from './sandbox';
import { EventList } from './EventList';
import { EventForm } from './EventForm';
import { GraphView } from './GraphView';
import { CharacterPanel } from './CharacterPanel';
import { UnlockPanel } from './UnlockPanel';
import { LocationPanel } from './LocationPanel';
import { EvaluationPanel } from './EvaluationPanel';
import { MissionPanel } from './MissionPanel';
import { MissionEditorCard } from './MissionEditorCard';
import { SandboxPanel } from './SandboxPanel';
import { HistoryPanel } from './HistoryPanel';
import { MoreMenu } from './MoreMenu';
import { QuickSearchModal } from './QuickSearchModal';
import type { GlobalSearchItem } from './editorHelpers';
import {
    connectContentDir, getConnectedDir, reauthorizeDir, disconnectDir,
    writeFileToDir, supportsDirPicker, hasRememberedDir,
} from './fsStore';
import type { FSDirHandleLike } from './fsStore';
import {
    BackupEntry, DataFileKey, SourceDecision, TxFile, brokenNameOf, dataPath, metaOf,
    scanDiskSource, decideContentSource, describeSourceConflict, buildDocFromParts,
    substitutePart, listBackups, restoreBackupToDisk, saveDataFilesTransactional,
    describeSaveFailure, writeSidecar, countLabelOf,
} from './backupStore';
import { BackupPanel } from './BackupPanel';

type Tab = 'EVENTS' | 'GRAPH' | 'MISSIONS' | 'CHARACTERS' | 'LOCATIONS' | 'UNLOCKS' | 'EVALUATIONS' | 'SANDBOX';

/** 目录连接状态：unknown=启动检测中 / none=未连接 / connected=可用 / need-auth=已记住但需重新授权 */
type DirState = 'unknown' | 'none' | 'connected' | 'need-auth';

const AUTO_SAVE_KEY = 'WT_EDITOR_AUTOSAVE_V1';

interface TabMeta {
    id: Tab;
    label: string;
    group: string;
    dot: string;
    activeClass: string;
}

const TAB_GROUPS: { group: string; items: TabMeta[] }[] = [
    {
        group: '叙事',
        items: [
            { id: 'EVENTS', label: '剧情事件', group: '叙事', dot: 'bg-sky-400', activeClass: 'bg-sky-600 text-white' },
            { id: 'GRAPH', label: '关系图', group: '叙事', dot: 'bg-sky-400', activeClass: 'bg-sky-600 text-white' },
        ],
    },
    {
        group: '世界',
        items: [
            { id: 'CHARACTERS', label: '角色档案', group: '世界', dot: 'bg-violet-400', activeClass: 'bg-violet-600 text-white' },
            { id: 'LOCATIONS', label: '地图地点', group: '世界', dot: 'bg-indigo-400', activeClass: 'bg-indigo-600 text-white' },
        ],
    },
    {
        group: '规则',
        items: [
            { id: 'MISSIONS', label: '任务管理', group: '规则', dot: 'bg-teal-400', activeClass: 'bg-teal-600 text-white' },
            { id: 'UNLOCKS', label: '解锁管理', group: '规则', dot: 'bg-amber-400', activeClass: 'bg-amber-600 text-white' },
            { id: 'EVALUATIONS', label: '月度考核', group: '规则', dot: 'bg-amber-400', activeClass: 'bg-amber-600 text-white' },
        ],
    },
    {
        group: '验证',
        items: [
            { id: 'SANDBOX', label: '测试沙盒', group: '验证', dot: 'bg-emerald-400', activeClass: 'bg-emerald-600 text-white' },
        ],
    },
];

/** 项目打包时内置的数据（即当前 content/ 文件的真实内容） */
const projectDoc = (): EditorDoc => ({
    events: GAME_EVENTS,
    unlocks: { characters: CHARACTER_UNLOCKS, locations: LOCATION_UNLOCKS },
    characters: CHARACTER_ROSTER,
    locations: LOCATIONS,
    calendar: CALENDAR,
    combats: COMBATS,
    labels: LABELS,
    chats: CHATS,
    evaluations: EVALUATIONS,
    missions: MISSIONS_DATA,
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
    /** 异步回调里要拿「此刻的文档」，用 state 闭包会读到旧值 */
    const docRef = useRef<EditorDoc>(doc);
    docRef.current = doc;
    /** 上次压入历史快照的时间，用于给自动保存节流 */
    const lastPushRef = useRef(0);
    const [tab, setTab] = useState<Tab>('EVENTS');
    const [selectedEventId, setSelectedEventId] = useState<string | null>(doc.events[0]?.id ?? null);
    const [selectedMissionId, setSelectedMissionId] = useState<string | null>(doc.missions?.missions?.[0]?.id ?? null);
    /** 在剧情编辑页点「＋新建任务 / 编辑任务」时打开的轻量浮层 */
    const [missionDrawerId, setMissionDrawerId] = useState<string | null>(null);
    /** 全局快捷搜索弹窗 (Ctrl+K) */
    const [showSearch, setShowSearch] = useState(false);
    /** 跨模块定向跳转焦点信号 */
    const [locFocus, setLocFocus] = useState<{ locationId?: string; combatId?: string; seq: number } | undefined>();
    const [charFocus, setCharFocus] = useState<{ characterId?: string; seq: number } | undefined>();
    const [evalFocus, setEvalFocus] = useState<{ planId?: string; seq: number } | undefined>();
    const [sandbox, setSandbox] = useState<SandboxState>(() => initialSandbox((loadDraft() ?? projectDoc()).characters));
    const [toast, setToast] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [showIssues, setShowIssues] = useState(false);
    const [showHistory, setShowHistory] = useState(false);
    const [historyMeta, setHistoryMeta] = useState(() => listHistoryMeta(doc));
    const [repeatPlaytest, setRepeatPlaytest] = useState(false);
    /** 「磁盘版 / 内置版」还没裁决完 —— 期间自动保存必须挂起，一个字都不能写盘 */
    const [sourcePending, setSourcePending] = useState(false);
    /** 磁盘备份抽屉 */
    const [showBackups, setShowBackups] = useState(false);
    const [backupEntries, setBackupEntries] = useState<BackupEntry[]>([]);
    /** 自动保存时备份没写成 → 顶栏琥珀圆点（不打断用户） */
    const [backupWarn, setBackupWarn] = useState<string | null>(null);

    // --- content 目录连接 ---
    const [dirState, setDirState] = useState<DirState>('unknown');
    const [dirName, setDirName] = useState<string>('');
    const dirStateRef = useRef<DirState>('unknown');
    dirStateRef.current = dirState;
    /** 自动保存：连上目录后，停止编辑 3 秒自动写盘 */
    const [autoSave, setAutoSave] = useState<boolean>(() => {
        try { return localStorage.getItem(AUTO_SAVE_KEY) === '1'; } catch { return false; }
    });
    /** 保存互斥：3 秒定时器能在上一次异步写盘未完成时重入，光靠 setSaving 拦不住 */
    const savingRef = useRef(false);
    /** 自动保存连续失败计数：连续 2 次就自动关掉，别让它每秒重试把磁盘搅乱 */
    const autoFailRef = useRef(0);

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

    /** ms 传大值给失败提示用 —— 三段式文案不是一眼能读完的 */
    const showToast = (msg: string, ms = 6000) => {
        setToast(msg);
        setTimeout(() => setToast(null), ms);
    };

    /** 把内置快照转成事务写需要的形状（docToDataFiles 的 key 是 string） */
    const builtinFiles = (): TxFile[] =>
        docToDataFiles(projectDoc()).map(f => ({
            key: f.key as DataFileKey, name: f.name, path: f.path, json: f.json,
        }));

    const issues = useMemo(() => validateDoc(doc), [doc]);
    const errorCount = issues.filter(i => i.level === 'error').length;
    const warnCount = issues.length - errorCount;
    const knownFlags = useMemo(
        () => collectKnownFlags(doc.events, doc.unlocks, doc.evaluations, doc.missions),
        [doc],
    );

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

    /** 选项旁「＋新建后续」：一键建一个不自动弹出的后续剧情，自动回填 nextEventId 并跳过去写正文 */
    const createFollowupEvent = (choiceIndex: number) => {
        if (!selectedEvent) return;
        const cid = selectedEvent.characterId ?? CharacterId.NONE;
        const id = generateEventId(doc.events, cid);
        const followup: GameEvent = {
            ...emptyEvent(id, cid, selectedEvent.stage ?? '初识'),
            title: `${selectedEvent.title} · 续`,
            trigger: { type: 'NONE' },
        };
        const source: GameEvent = {
            ...selectedEvent,
            choices: selectedEvent.choices.map((c, i) =>
                i === choiceIndex ? { ...c, nextEventId: id } : c),
        };
        commit({
            ...doc,
            events: [...doc.events.map(e => e.id === source.id ? source : e), followup],
        });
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

    const jumpToLocation = (locationId: LocationId | string, combatId?: string) => {
        setLocFocus({ locationId: String(locationId), combatId, seq: Date.now() + Math.random() });
        setTab('LOCATIONS');
    };

    const jumpToMission = (missionId: string) => {
        setSelectedMissionId(missionId);
        setTab('MISSIONS');
    };

    const jumpToCharacter = (characterId: string) => {
        setCharFocus({ characterId, seq: Date.now() + Math.random() });
        setTab('CHARACTERS');
    };

    const jumpToEvaluation = (planId: string) => {
        setEvalFocus({ planId, seq: Date.now() + Math.random() });
        setTab('EVALUATIONS');
    };

    const handleJumpToIssue = (i: ValidationIssue) => {
        if (i.eventId) { selectAndEdit(i.eventId); return; }
        if (i.missionId) { jumpToMission(i.missionId); return; }
        if (i.locationId || i.combatId) { jumpToLocation(i.locationId ?? '', i.combatId); return; }
        if (i.characterId) { jumpToCharacter(i.characterId); return; }
        if (i.planId) { jumpToEvaluation(i.planId); return; }
        if (i.targetTab) setTab(i.targetTab);
    };

    const handlePickSearchItem = (item: GlobalSearchItem) => {
        switch (item.kind) {
            case 'EVENT':
                if (item.eventId) selectAndEdit(item.eventId);
                break;
            case 'MISSION':
                if (item.missionId) jumpToMission(item.missionId);
                break;
            case 'CHARACTER':
                if (item.characterId) jumpToCharacter(item.characterId);
                break;
            case 'LOCATION':
                if (item.locationId) jumpToLocation(item.locationId);
                break;
            case 'COMBAT':
                jumpToLocation(item.locationId ?? '', item.combatId);
                break;
            case 'EVALUATION':
                if (item.evaluationId) jumpToEvaluation(item.evaluationId);
                break;
            case 'FLAG':
                if (item.eventId) selectAndEdit(item.eventId);
                else if (item.missionId) jumpToMission(item.missionId);
                else setTab('SANDBOX');
                break;
        }
    };

    /** 选项旁「＋新建任务」：一键建 STORY_ONLY 任务、回填 acceptMissionId，并在抽屉内直接编辑 */
    const createMissionForChoice = (choiceIndex: number) => {
        if (!selectedEvent) return;
        const list = doc.missions?.missions ?? [];
        const id = generateMissionId(list, selectedEvent.characterId);
        const created = emptyMission(id, {
            title: `${selectedEvent.title} · 委托`,
            characterId: selectedEvent.characterId,
            triggerMode: 'STORY_ONLY',
        });
        const source: GameEvent = {
            ...selectedEvent,
            choices: selectedEvent.choices.map((c, i) =>
                i === choiceIndex ? { ...c, acceptMissionId: id } : c),
        };
        commit({
            ...doc,
            events: doc.events.map(e => e.id === source.id ? source : e),
            missions: {
                ...(doc.missions ?? { version: 1, missions: [] }),
                missions: [...list, created],
            },
        });
        setSelectedMissionId(id);
        setMissionDrawerId(id);
    };

    /** 「＋ 新增完成本剧情后自动触发的任务」 */
    const createAutoMissionForEvent = () => {
        if (!selectedEvent) return;
        const list = doc.missions?.missions ?? [];
        const id = generateMissionId(list, selectedEvent.characterId);
        const created = {
            ...emptyMission(id, {
                title: `${selectedEvent.title} · 后续任务`,
                characterId: selectedEvent.characterId,
                triggerMode: 'AUTO',
            }),
            triggerConditions: { eventsCompleted: [selectedEvent.id] },
        };
        commit({
            ...doc,
            missions: {
                ...(doc.missions ?? { version: 1, missions: [] }),
                missions: [...list, created],
            },
        });
        setSelectedMissionId(id);
        setMissionDrawerId(id);
    };

    const handleEditMissionInline = (missionId: string) => {
        setSelectedMissionId(missionId);
        setMissionDrawerId(missionId);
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
            missions: doc.missions,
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
    // 落盘的是 content/data/ 下的 .json（纯数据，文件清单见 backupStore 的 DATA_FILES）；
    // 结构校验规则在 content/validateContent.ts，与游戏启动时跑的是同一套。

    /**
     * 执行保存。silent=true 用于自动保存：不弹任何确认框。
     * 优先写进「已连接的 content 目录」（一次对话框都不弹，且覆盖前自动留 .bak）；
     * 没连接时才退回逐个文件另存为 / 下载。
     */
    const doSave = async (opts: { silent?: boolean } = {}): Promise<void> => {
        const silent = !!opts.silent;

        // 并发互斥：3 秒一次的定时器能在上一次异步写盘还没落地时重入，
        // 光靠 setSaving 拦不住（state 更新是异步的）
        if (savingRef.current) return;
        savingRef.current = true;

        try {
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
        const dataFileCount = docToDataFiles(doc).length;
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
                    `即将覆盖项目里 content/data/ 下的 ${dataFileCount} 个 JSON 数据文件：\n\n${detail}\n\n`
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
            const dataFiles = docToDataFiles(doc);
            const txFiles: TxFile[] = dataFiles.map(f => ({
                key: f.key as DataFileKey, name: f.name, path: f.path, json: f.json,
            }));
            const dir = await getConnectedDir();
            if (dir) {
                // 所有文件要么全成，要么全回到原样 —— 不做「写到一半留个跨文件死链」
                const out = await saveDataFilesTransactional(dir, txFiles, silent ? 'auto' : 'manual');
                if (out.ok === false) {
                    showToast(describeSaveFailure(out), 15000);
                    if (silent) {
                        autoFailRef.current += 1;
                        if (autoFailRef.current >= 2) {
                            disableAutoSave('连续两次自动保存失败，已自动关闭自动保存。\n'
                                + '原因：' + out.errorText + '（' + out.errorName + '）\n'
                                + '修好之后可以在顶栏重新勾选「自动保存」，期间请手动点「保存到项目」。');
                        } else {
                            showToast(`⚠ 自动保存失败（第 ${autoFailRef.current} 次）：${out.errorText}\n`
                                + '磁盘内容没有被改写（已回滚）。再失败一次会自动关闭自动保存。', 15000);
                        }
                    }
                    return;
                }
                autoFailRef.current = 0;
                // 写 sidecar：记录这次写出的指纹，下次打开就知道磁盘是自己写的那份
                await writeSidecar(dir, txFiles);
                markSaved();
                setDirState('connected');
                if (!dirName) setDirName(dir.name);

                const warn = out.backupWritten
                    ? ''
                    : `⚠ 备份写入失败${out.backupReason ? `（${out.backupReason}）` : ''}：本次保存已生效，`
                        + `但磁盘上没有新的 .bak（旧的那几代还在，需要时用「磁盘备份」找回）。\n`;
                if (warn && silent) {
                    // 自动保存每 3 秒一次，备份失败不能每次都弹窗打扰 → 只在顶栏留个琥珀点
                    setBackupWarn(warn);
                    console.warn('[自动保存] 备份未写成：' + (out.backupReason ?? '未知原因'));
                }
                showToast(`${warn}✅ 已写入 ${dir.name}/data/ 下的 ${dataFiles.length} 个 JSON 数据文件${silent ? '（自动保存）' : ''}，`
                    + `旧版本已留 3 代 .bak。\n`
                    + 'dev 服务器运行时游戏已自动热更新；双击版请运行「重新打包并试玩.bat」。', 8000);
                return;
            }

            const results: string[] = [];
            for (const f of dataFiles) {
                results.push(await saveSourceFile(f.key, f.name, f.json));
            }
            markSaved();
            if (results.every(r => r === 'direct')) {
                showToast(`✅ 已写入 ${dataFiles.length} 个 JSON 数据文件（${dataFiles.map(f => f.name.replace('.json', '')).join(' / ')}）。\n`
                    + '请确认它们落在项目的 content/data/ 目录下；双击版请运行「重新打包并试玩.bat」。\n\n'
                    + '提示：点顶栏「连接目录」可以让以后每次保存都不用再选路径，还会自动留 .bak 备份。');
            } else {
                showToast(`已下载 ${dataFiles.length} 个 JSON 数据文件，请将它们放入项目的 content/data/ 目录替换同名文件，然后重新打包。`);
            }
        } catch (e) {
            if ((e as Error).name === 'AbortError') {
                showToast('已取消保存。');
            } else {
                showToast('保存失败：' + (e as Error).message, 15000);
            }
        } finally {
            setSaving(false);
        }
        } finally {
            // 互斥锁最后释放：任何一条出口（早退/异常/成功）都不能把锁带出去
            savingRef.current = false;
        }
    };

    // --- 磁盘 vs 内置快照：连上目录后决定「该用哪份」 ---
    //
    // 为什么必须问：本编辑器只写不读磁盘，内置的是打包那一刻的快照。
    // 你（或 AI）可能直接手改了 content/data/*.json 却没重新打包，
    // 这时候 3 秒一次的自动保存会把磁盘上的手改内容冲掉 —— 真正的丢失路径。
    // 「谁更新」在时间上不可证，能证明的只有「是否一致」，所以方向交给用户。

    /** 按裁决结果把磁盘内容读进编辑器（不一致时才读，别做无谓 IO） */
    const applySourceDecision = (decision: SourceDecision, loadDisk: boolean): void => {
        if (!loadDisk) return; // 用户选了「保持编辑器当前内容」→ 什么都不动
        const proj = projectDoc();
        const parts: Partial<Record<DataFileKey, unknown>> = {};
        for (const f of decision.files) {
            if (!decision.useDisk.includes(f.key)) continue;   // 缺失/损坏的留内置
            if (typeof f.text !== 'string') continue;
            try { parts[f.key] = JSON.parse(f.text); } catch { /* 解析不了就用内置 */ }
        }
        const next = buildDocFromParts(parts, proj);
        if (JSON.stringify(next) === JSON.stringify(docRef.current)) return;
        // commit 会把它压进撤销栈 —— 载入错了 Ctrl+Z 能退回
        commit(next);
        const loaded = decision.useDisk.length;
        showToast(`已载入磁盘上的 ${loaded} 个数据文件内容。\n`
            + (decision.useBuiltin.length > 0 ? `磁盘上没有/读不出的部分已改用内置快照：${decision.useBuiltin.join('、')}。\n` : '')
            + `如果这不对，按 Ctrl+Z 可以退回，或者点顶栏「历史」回滚。`);
    };

    const srcBusyRef = useRef(false);
    const runSourceCheck = async (dir: FSDirHandleLike): Promise<void> => {
        if (srcBusyRef.current) return;
        srcBusyRef.current = true;
        setSourcePending(true);   // 挂起自动保存：裁决没出结果前绝不写盘
        try {
            const scan = await scanDiskSource(dir, builtinFiles());

            // 坏 JSON 先挪到一边（只写不读）：留给用户手修，别被下一次保存覆盖
            for (const b of scan.broken) {
                const name = brokenNameOf(b.name, Date.now());
                try {
                    await writeFileToDir(dir, dataPath(name), b.text);
                    const f = scan.files.find(x => x.key === b.key);
                    if (f) f.brokenPath = dataPath(name);
                } catch { /* 挪不动就算了，弹窗里会说清楚 */ }
            }

            const draft = loadDraft();
            const hasDraft = draft !== null && JSON.stringify(draft) !== JSON.stringify(projectDoc());
            const decision = decideContentSource(scan.files, scan.sidecar, {
                forcePrompt: hasDraft,
                forceReason: '浏览器里有尚未保存的草稿，需要你先确认用哪份内容（选错了 Ctrl+Z 能退回）',
            });

            if (decision.needPrompt) {
                // window.confirm 的「确定」= 载入磁盘版（默认），「取消」= 保持编辑器当前内容
                applySourceDecision(decision, window.confirm(describeSourceConflict(decision, dir.name)));
            } else {
                applySourceDecision(decision, true);
            }
        } catch (e) {
            // 裁决本身出问题（读不了目录等）也不能卡住编辑，但要让用户知道磁盘那边没被比较过
            showToast(`没能比对磁盘上的内容：${(e as Error).message}\n`
                + `本次没有改动磁盘上的任何文件。`);
        } finally {
            srcBusyRef.current = false;
            setSourcePending(false);
        }
    };

    // --- 磁盘备份抽屉 ---
    const refreshBackups = async (): Promise<void> => {
        const dir = await getConnectedDir();
        if (!dir) { setBackupEntries([]); return; }
        try {
            setBackupEntries(await listBackups(dir));
        } catch (e) {
            showToast('读取磁盘备份失败：' + (e as Error).message);
        }
    };

    const handleOpenBackups = async (): Promise<void> => {
        if (showBackups) { setShowBackups(false); return; }
        await refreshBackups();
        setShowBackups(true);
    };

    const handleRestoreBackup = async (entry: BackupEntry) => {
        const dir = await getConnectedDir();
        if (!dir) { showToast('目录已断开，请先重新连接 content 目录。'); return; }
        const change = describeBackupChange(entry);
        if (!window.confirm(
            `把「${entry.label}」恢复到第 ${entry.gen} 代备份的内容？\n\n`
            + `恢复后相对当前：${change}\n\n`
            + `现在磁盘上的内容会先被推进 .bak1（所以这次恢复本身也能再退一步），`
            + `当前编辑器里的内容会进入撤销历史，可以用 Ctrl+Z 找回。`)) return;
        pushHistory(docRef.current);
        const r = await restoreBackupToDisk(dir, metaOf(entry.key), entry.gen);
        if (!r.ok) { showToast('恢复失败：' + (r.reason ?? '未知原因')); return; }
        // 同步进编辑器文档 —— 否则 3 秒后自动保存会把刚恢复的内容又覆盖回去
        try {
            const next = buildDocFromParts({ [entry.key]: JSON.parse(entry.text) }, docRef.current);
            if (JSON.stringify(next) !== JSON.stringify(docRef.current)) commit(next);
        } catch { /* 备份内容解析不了就只恢复磁盘，不动文档 */ }
        setHistoryMeta(listHistoryMeta(docRef.current));
        await refreshBackups();
        showToast(`已把磁盘上的 ${entry.name} 恢复为第 ${entry.gen} 代备份。\n`
            + `编辑器内容已同步。确认无误后点「保存到项目」写回全部数据文件，`
            + `然后运行「重新打包并试玩.bat」让游戏读到新内容。`);
    };

    /** 用一句话说清「恢复后会变成什么」，复用历史面板那套差异摘要 */
    const describeBackupChange = (entry: BackupEntry): string => {
        try {
            const parsed = JSON.parse(entry.text);
            const candidate = substitutePart(docRef.current, entry.key, parsed);
            const d = diffDocsDetail(docRef.current, candidate);
            return describeChange(d);
        } catch {
            return `${entry.label} 第 ${entry.gen} 代（${countLabelOf(entry.key, entry.count)}）`;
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
            if (dir) {
                setDirName(dir.name);
                setDirState('connected');
                // 连上就先比对「磁盘 vs 内置快照」，裁决出来之前不写盘
                void runSourceCheck(dir);
                return;
            }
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
        // 选完目录立刻裁决「用磁盘版还是内置版」—— 裁决前自动保存处于挂起状态
        const connected = await getConnectedDir();
        if (connected) void runSourceCheck(connected);
        const tail = r.persisted
            ? '以后每次打开、每次保存都不用再选路径。'
            : '本次会话内保存不用选路径，但没能记住它，下次打开要重新连接。';
        if (!r.hasEvents) {
            showToast(`已连接「${r.name}」，但这个目录里没找到 events.ts。\n`
                + `如果选错了目录，保存时会在那里新建一整套数据文件 —— 建议点「断开」后重选项目的 content 目录。`);
        } else {
            showToast(`已连接 content 目录「${r.name}」。\n${tail}`);
        }
    };

    const handleReauthDir = async () => {
        const r = await reauthorizeDir();
        if (r.ok) {
            setDirState('connected');
            if (r.name) setDirName(r.name);
            // 重新拿到权限的目录还没比对过「磁盘 vs 内置」—— 先裁决再允许自动保存
            const dir = await getConnectedDir();
            if (dir) void runSourceCheck(dir);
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
        if (backupWarn) setBackupWarn(null);
    };

    /** 自动保存连续失败时由程序自动关掉，并说明为什么 —— 别让坏状态默默每 3 秒重试一次 */
    const disableAutoSave = (reason: string) => {
        setAutoSave(false);
        try { localStorage.setItem(AUTO_SAVE_KEY, '0'); } catch { /* 忽略 */ }
        autoFailRef.current = 0;
        showToast(reason, 15000);
    };

    // --- 自动保存：停止编辑 3 秒后静默写盘 ---
    const doSaveRef = useRef(doSave);
    doSaveRef.current = doSave;
    useEffect(() => {
        if (!autoSave) return;
        if (dirStateRef.current !== 'connected') return;
        if (!dirtyRef.current) return;
        // 冲突未裁决 / 上一次写盘还没落地 → 挂起，绝不写盘（这是最容易静默丢内容的一步）
        if (sourcePending || savingRef.current) return;
        const t = setTimeout(() => { void doSaveRef.current({ silent: true }); }, 3000);
        return () => clearTimeout(t);
    }, [doc, autoSave, dirState, sourcePending]);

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
        push(d.missions.added.length, '新增', '任务');
        push(d.missions.changed.length, '修改', '任务');
        push(d.missions.removed.length, '删除', '任务');
        if (d.unlocks) parts.push('解锁规则有调整');
        if (d.evaluations) parts.push('考核方案有调整');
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
            else if (k === 'k') { e.preventDefault(); setShowSearch(s => !s); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [doc]);

    const idleTabClass = 'text-slate-300 hover:text-white hover:bg-slate-800/90';

    return (
        <div className="h-screen w-screen flex flex-col bg-slate-100 text-slate-800 select-none">
            {/* 顶栏 */}
            <header className="h-14 bg-slate-900 flex items-center px-4 gap-2.5 shrink-0 shadow-md z-20 whitespace-nowrap overflow-x-auto">
                <div className="flex items-center gap-2 shrink-0">
                    <span className="w-2 h-2 bg-indigo-400 rounded-full animate-pulse" />
                    <h1 className="font-bold text-sm text-slate-100 tracking-wide">白塔誓约 · 开发编辑器</h1>
                    <span className="text-[10px] font-mono text-indigo-300 uppercase tracking-widest hidden xl:inline">DEV TOOL</span>
                </div>

                <nav className="flex items-center gap-0.5 ml-2 shrink-0" aria-label="功能分区导航">
                    {TAB_GROUPS.map((grp, gi) => (
                        <React.Fragment key={grp.group}>
                            {gi > 0 && <span className="w-px h-5 bg-slate-700/80 mx-1 shrink-0" aria-hidden="true" />}
                            <div className="flex items-center gap-0.5">
                                {grp.items.map(t => {
                                    const active = tab === t.id;
                                    return (
                                        <button
                                            key={t.id}
                                            type="button"
                                            onClick={() => setTab(t.id)}
                                            title={`${grp.group} · ${t.label}`}
                                            className={`px-2.5 py-1.5 rounded text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                                                active ? t.activeClass : idleTabClass
                                            }`}
                                        >
                                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${active ? 'bg-white' : t.dot}`} />
                                            <span>{t.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </React.Fragment>
                    ))}
                </nav>

                {/* 顶栏右侧只留「搜索 / 状态 + 高频操作」 */}
                <div className="ml-auto flex items-center gap-1.5 shrink-0">
                    <button
                        type="button"
                        onClick={() => setShowSearch(true)}
                        title="全局快速搜索跳转 (Ctrl+K)"
                        className="text-xs px-2.5 py-1.5 rounded border border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700 hover:text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                        <span>🔍 搜索</span>
                        <kbd className="text-[10px] font-mono text-slate-400 bg-slate-900 px-1 rounded">Ctrl+K</kbd>
                    </button>
                    {(errorCount > 0 || warnCount > 0) && (
                        <button onClick={() => setShowIssues(s => !s)}
                            className={`text-xs font-bold px-2 py-1 rounded ${errorCount > 0 ? 'text-red-400 hover:bg-red-900/30' : 'text-amber-400 hover:bg-amber-900/30'}`}>
                            {errorCount > 0 ? `${errorCount} 错误` : ''}
                            {errorCount > 0 && warnCount > 0 ? ' / ' : ''}
                            {warnCount > 0 ? `${warnCount} 警告` : ''}
                        </button>
                    )}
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

                    {backupWarn && (
                        <button onClick={() => { showToast(backupWarn, 15000); }}
                            title="自动保存的备份没写上 —— 点开看详情。保存本身是成功的"
                            className="relative w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse shrink-0"
                        />
                    )}
                    {/* 隐藏的文件选择框：不占横向空间，由「⋯ 更多 → 导入备份」触发点击 */}
                    <input ref={backupInputRef} type="file" accept="application/json,.json" className="hidden"
                        onChange={e => { const f = e.target.files?.[0]; if (f) void handleImportBackup(f); e.target.value = ''; }} />

                    <MoreMenu
                        buttonTitle="更多操作：撤销 / 重做 / 版本历史 / 备份 / 重置"
                        highlight={showHistory || showBackups}
                        groups={[
                            {
                                title: '编辑',
                                items: [
                                    { label: '撤销', hint: 'Ctrl+Z', onClick: undo, disabled: !canUndo },
                                    { label: '重做', hint: 'Ctrl+Shift+Z', onClick: redo, disabled: !canRedo },
                                    {
                                        label: '版本历史',
                                        onClick: () => { setHistoryMeta(listHistoryMeta(doc)); setShowHistory(s => !s); },
                                    },
                                    {
                                        label: '重置为项目数据',
                                        title: '丢弃当前所有改动，回到打包进项目的那份数据',
                                        onClick: handleResetToProject,
                                        danger: true,
                                    },
                                ],
                            },
                            {
                                title: '备份',
                                items: [
                                    { label: '导出备份', title: '导出完整备份 .json', onClick: () => exportBackup(doc) },
                                    { label: '导入备份', title: '导入备份 .json', onClick: () => backupInputRef.current?.click() },
                                    {
                                        label: '磁盘备份',
                                        title: dirState === 'connected'
                                            ? '磁盘上 content/data/ 留的 3 代 .json 备份，可一键恢复'
                                            : '需要先连接目录才能读写磁盘备份',
                                        onClick: handleOpenBackups,
                                        disabled: dirState !== 'connected',
                                    },
                                    ...(dirState === 'connected'
                                        ? [{
                                            label: '断开目录',
                                            title: `已连接「${dirName}」，断开后保存将改为逐个文件另存为`,
                                            onClick: handleDisconnectDir,
                                            danger: true as const,
                                        }]
                                        : []),
                                ],
                            },
                        ]} />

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

            {/* 磁盘备份抽屉 */}
            {showBackups && (
                <BackupPanel
                    entries={backupEntries}
                    current={doc}
                    onRefresh={() => { void refreshBackups(); }}
                    onRestore={e => { void handleRestoreBackup(e); }}
                    onClose={() => setShowBackups(false)} />
            )}

            {/* 校验问题展开区 */}
            {showIssues && issues.length > 0 && (
                <div className="bg-white border-b border-slate-200 px-5 py-3 max-h-48 overflow-y-auto custom-scrollbar shrink-0">
                    <ul className="space-y-1">
                        {issues.map((i, idx) => {
                            const clickable = Boolean(i.eventId || i.missionId || i.locationId || i.characterId || i.combatId || i.planId || i.targetTab);
                            return (
                                <li key={idx}>
                                    <button
                                        type="button"
                                        onClick={() => clickable && handleJumpToIssue(i)}
                                        className={`text-xs text-left ${i.level === 'error' ? 'text-red-600' : 'text-amber-600'} ${clickable ? 'hover:underline cursor-pointer' : ''}`}>
                                        {i.level === 'error' ? '✗' : '!'} {i.text}{clickable ? ' ↗' : ''}
                                    </button>
                                </li>
                            );
                        })}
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
                                missions={doc.missions}
                                selectedId={selectedEventId} issues={issues}
                                onSelect={setSelectedEventId} onCreate={createEvent} />
                        </div>
                        <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
                            {selectedEvent ? (
                                <EventForm event={selectedEvent} allEvents={doc.events}
                                    characters={doc.characters} locations={doc.locations}
                                    combats={doc.combats}
                                    missions={doc.missions}
                                    knownFlags={knownFlags}
                                    onChange={updateEvent} onCreateFollowup={createFollowupEvent}
                                    onCreateMissionForChoice={createMissionForChoice}
                                    onCreateAutoMissionForEvent={createAutoMissionForEvent}
                                    onEditMission={handleEditMissionInline}
                                    onJumpToEvent={selectAndEdit}
                                    onJumpToLocation={jumpToLocation}
                                    onDelete={deleteEvent} onDuplicate={duplicateEvent}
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

                {tab === 'MISSIONS' && (
                    <MissionPanel
                        missionsData={doc.missions}
                        events={doc.events}
                        characters={doc.characters}
                        locations={doc.locations}
                        knownFlags={knownFlags}
                        selectedMissionId={selectedMissionId}
                        onSelectMission={setSelectedMissionId}
                        onChange={missions => commit({ ...doc, missions })}
                        onJumpToEvent={selectAndEdit}
                    />
                )}

                {tab === 'CHARACTERS' && (
                    <CharacterPanel characters={doc.characters} locations={doc.locations}
                        events={doc.events} onChange={characters => commit({ ...doc, characters })}
                        schedules={doc.calendar?.schedules ?? {}}
                        calendar={doc.calendar}
                        unlocks={doc.unlocks}
                        knownFlags={knownFlags}
                        focusRequest={charFocus}
                        clock={{ day: sandbox.day, hour: sandbox.hour, flags: sandbox.flags, completedEventIds: sandbox.completedEventIds }}
                        onSchedulesChange={schedules => commit({ ...doc, calendar: { ...doc.calendar, schedules } })}
                        onCalendarChange={calendar => commit({ ...doc, calendar })}
                        labels={doc.labels}
                        onLabelsChange={labels => commit({ ...doc, labels })}
                        chats={doc.chats}
                        onChatsChange={chats => commit({ ...doc, chats })} />
                )}

                {tab === 'LOCATIONS' && (
                    <LocationPanel locations={doc.locations} characters={doc.characters}
                        combats={doc.combats} events={doc.events}
                        knownFlags={knownFlags}
                        focusRequest={locFocus}
                        onJumpToEvent={selectAndEdit}
                        onChange={locations => commit({ ...doc, locations })}
                        onCombatsChange={combats => commit({ ...doc, combats })} />
                )}

                {tab === 'UNLOCKS' && (
                    <UnlockPanel unlocks={doc.unlocks}
                        onChange={unlocks => commit({ ...doc, unlocks })}
                        events={doc.events}
                        characters={doc.characters}
                        locations={doc.locations}
                        knownFlags={knownFlags} />
                )}

                {tab === 'EVALUATIONS' && (
                    <EvaluationPanel evaluations={doc.evaluations}
                        characters={doc.characters}
                        events={doc.events}
                        knownFlags={knownFlags}
                        focusRequest={evalFocus}
                        onJumpToEvent={selectAndEdit}
                        onChange={evaluations => commit({ ...doc, evaluations })} />
                )}

                {tab === 'SANDBOX' && (
                    <SandboxPanel doc={doc} sandbox={sandbox} onSandboxChange={setSandbox} />
                )}
            </div>

            {/* 剧情页内联任务编辑抽屉 */}
            {missionDrawerId && (() => {
                const targetMission = (doc.missions?.missions ?? []).find(m => m.id === missionDrawerId);
                if (!targetMission) return null;
                return (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4">
                        <div className="w-full max-w-4xl max-h-[90vh] bg-slate-50 border border-slate-300 rounded-xl shadow-2xl flex flex-col overflow-hidden">
                            <header className="px-5 py-3 bg-slate-900 text-slate-100 flex items-center justify-between shrink-0">
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="text-xs px-2 py-0.5 rounded bg-teal-600 text-white font-bold">任务配置</span>
                                    <span className="font-bold text-sm truncate">{targetMission.title || targetMission.id}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setMissionDrawerId(null);
                                            setSelectedMissionId(targetMission.id);
                                            setTab('MISSIONS');
                                        }}
                                        className="text-xs px-2.5 py-1 rounded border border-slate-600 text-slate-300 hover:text-white hover:bg-slate-800"
                                    >
                                        转到任务管理页 ↗
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setMissionDrawerId(null)}
                                        className="text-xs px-3 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-bold"
                                    >
                                        完成并返回剧情
                                    </button>
                                </div>
                            </header>
                            <div className="flex-1 overflow-y-auto p-5 custom-scrollbar">
                                <MissionEditorCard
                                    mission={targetMission}
                                    allMissions={doc.missions?.missions ?? []}
                                    events={doc.events}
                                    characters={doc.characters}
                                    locations={doc.locations}
                                    knownFlags={knownFlags}
                                    onJumpToEvent={id => {
                                        setMissionDrawerId(null);
                                        selectAndEdit(id);
                                    }}
                                    onChange={updated => {
                                        const prevId = targetMission.id;
                                        const nextMissions = (doc.missions?.missions ?? []).map(m => (m.id === prevId ? updated : m));
                                        let nextEvents = doc.events;
                                        if (updated.id !== prevId) {
                                            nextEvents = doc.events.map(ev => ({
                                                ...ev,
                                                choices: ev.choices.map(c =>
                                                    c.acceptMissionId === prevId ? { ...c, acceptMissionId: updated.id } : c),
                                            }));
                                            setMissionDrawerId(updated.id);
                                            setSelectedMissionId(updated.id);
                                        }
                                        commit({
                                            ...doc,
                                            events: nextEvents,
                                            missions: { ...(doc.missions ?? { version: 1, missions: [] }), missions: nextMissions },
                                        });
                                    }}
                                />
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* 全局快速搜索弹窗 */}
            <QuickSearchModal
                open={showSearch}
                doc={doc}
                knownFlags={knownFlags}
                onClose={() => setShowSearch(false)}
                onPick={handlePickSearchItem}
            />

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
