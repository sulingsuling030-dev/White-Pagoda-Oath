// ============================================================
// editor/GraphView.tsx — 剧情关系图
//
// 两个视图，各管一件事：
//   1. 内容地图（默认）：角色线 × 关系阶段 的矩阵。
//      用来做长线规划 —— 一眼看出哪个角色哪个阶段还是空的，
//      点空格就能直接在那补一条。
//   2. 连锁图：按角色分道、按连锁深度分列。
//      用来排错 —— 看剧情走向、抓死链、揪出玩家永远碰不到的孤岛。
//
// 数据源直接来自 EditorApp 的 doc.events，所以新增 / 删除 / 改连线
// 后切过来就是最新的。
// ============================================================

import React, { useMemo, useState } from 'react';
import { GameEvent, CharacterId, Character, StoryStage } from '../types';
import { routeKeyOf, STAGES } from './model';

interface Props {
    events: GameEvent[];
    characters: Character[];
    selectedId: string | null;
    onSelect: (id: string) => void;
    onCreate: (characterId: CharacterId, stage: StoryStage) => void;
}

type Mode = 'MAP' | 'CHAIN';

/** 阶段列：五个正式阶段；只有真出现了 stage 留空的事件，才额外加「未分类」列 */
type ColKey = StoryStage | '__NONE__';
const BASE_COLUMNS: { key: ColKey; label: string; head: string }[] =
    STAGES.map(s => ({ key: s.value as ColKey, label: s.label, head: s.color }));

const NONE_COLUMN = {
    key: '__NONE__' as ColKey, label: '未分类', head: 'bg-slate-100 text-slate-500 border-slate-200',
};

const colKeyOf = (ev: GameEvent): ColKey => (ev.stage ?? '__NONE__') as ColKey;

// 角色配色：已知角色用固定色，编辑器里新增的角色按调色板轮转
const FIXED_COLOR: Record<string, string> = {
    [CharacterId.ALEX]: '#ef4444',
    [CharacterId.SAMUEL]: '#3b82f6',
    [CharacterId.JULIAN]: '#22c55e',
    [CharacterId.ZERO]: '#64748b',
};
const PALETTE = ['#f59e0b', '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#8b5cf6', '#14b8a6', '#e11d48'];
const WORLD_COLOR = '#a855f7';

interface Edge {
    fromId: string;
    toId: string;
    label: string;
    dangling: boolean;
}

/** 节点位置（连锁图用） */
interface Placement { x: number; y: number; }

export const GraphView: React.FC<Props> = ({ events, characters, selectedId, onSelect, onCreate }) => {
    const [mode, setMode] = useState<Mode>('MAP');
    const [hiddenRoutes, setHiddenRoutes] = useState<string[]>([]);
    const [showEdgesOnMap, setShowEdgesOnMap] = useState(false);

    // ---------------- 图的拓扑：边 + 入度 / 出度 ----------------
    const { edges, outDeg, inDeg } = useMemo(() => {
        const ids = new Set(events.map(e => e.id));
        const edges: Edge[] = [];
        const outDeg = new Map<string, number>();
        const inDeg = new Map<string, number>();

        for (const ev of events) {
            ev.choices.forEach((c, i) => {
                if (!c.nextEventId) return;
                const dangling = !ids.has(c.nextEventId);
                edges.push({ fromId: ev.id, toId: c.nextEventId, label: `选项${i + 1}`, dangling });
                outDeg.set(ev.id, (outDeg.get(ev.id) ?? 0) + 1);
                if (!dangling) inDeg.set(c.nextEventId, (inDeg.get(c.nextEventId) ?? 0) + 1);
            });
        }
        return { edges, outDeg, inDeg };
    }, [events]);

    // ---------------- 角色线 ----------------
    const routes = useMemo(() => [
        { key: 'WORLD', label: '世界线', characterId: CharacterId.NONE },
        ...characters.map(c => ({ key: c.id as string, label: c.name, characterId: c.id as CharacterId })),
    ], [characters]);

    const colorOf = (key: string): string => {
        if (key === 'WORLD') return WORLD_COLOR;
        if (FIXED_COLOR[key]) return FIXED_COLOR[key];
        const idx = characters.findIndex(c => c.id === key);
        return PALETTE[(idx < 0 ? key.length : idx) % PALETTE.length];
    };

    const visibleRoutes = routes.filter(r => !hiddenRoutes.includes(r.key));
    const toggleRoute = (key: string) =>
        setHiddenRoutes(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]);

    /** 有事件落在「未分类」时才显示那一列，避免右侧永远挂一个空列 */
    const columns = useMemo(() =>
        events.some(e => !e.stage) ? [...BASE_COLUMNS, NONE_COLUMN] : BASE_COLUMNS
        , [events]);

    const danglingCount = edges.filter(e => e.dangling).length;
    const realEdges = edges.length - danglingCount;
    const isolatedCount = events.filter(e => !inDeg.get(e.id) && !outDeg.get(e.id)).length;

    /** 每个（角色线 × 阶段）格子里有哪些事件 */
    const cellMap = useMemo(() => {
        const m = new Map<string, GameEvent[]>();
        for (const ev of events) {
            const k = `${routeKeyOf(ev.characterId)}|${colKeyOf(ev)}`;
            if (!m.has(k)) m.set(k, []);
            m.get(k)!.push(ev);
        }
        return m;
    }, [events]);

    // 内容空洞：可见角色线中，没有任何事件的格子数
    const holeCount = visibleRoutes.reduce((acc, r) =>
        acc + columns.filter(c => !(cellMap.get(`${r.key}|${c.key}`) ?? []).length).length, 0);

    // ---------------- 连锁图布局：行 = 角色线，列 = 连锁深度 ----------------
    const chain = useMemo(() => {
        const ids = new Set(events.map(e => e.id));
        // 入边只统计真实存在的目标
        const incoming = new Map<string, number>();
        for (const e of edges) if (!e.dangling) incoming.set(e.toId, (incoming.get(e.toId) ?? 0) + 1);

        const depth = new Map<string, number>();
        const queue: string[] = [];
        for (const ev of events) if (!incoming.get(ev.id)) { depth.set(ev.id, 0); queue.push(ev.id); }
        while (queue.length) {
            const id = queue.shift()!;
            const d = depth.get(id)!;
            for (const e of edges) {
                if (e.fromId === id && !e.dangling && !depth.has(e.toId)) {
                    depth.set(e.toId, d + 1);
                    queue.push(e.toId);
                }
            }
        }
        for (const ev of events) if (!depth.has(ev.id)) depth.set(ev.id, 0);

        const COL_W = 208, NODE_W = 176, NODE_H = 52, ROW_PAD = 14, TOP = 16, LEFT = 16, STACK = 60;

        // 与内容地图共用同一套角色筛选：被隐藏的角色线不布局、不渲染
        const activeRoutes = routes.filter(r =>
            !hiddenRoutes.includes(r.key) && events.some(e => routeKeyOf(e.characterId) === r.key));
        const pos = new Map<string, Placement>();
        let y = TOP;
        let maxRight = 0;

        for (const r of activeRoutes) {
            const mine = events.filter(e => routeKeyOf(e.characterId) === r.key);
            const byDepth = new Map<number, GameEvent[]>();
            for (const ev of mine) {
                const d = depth.get(ev.id)!;
                if (!byDepth.has(d)) byDepth.set(d, []);
                byDepth.get(d)!.push(ev);
            }
            let tallest = 1;
            for (const [, list] of byDepth) tallest = Math.max(tallest, list.length);

            for (const [d, list] of byDepth) {
                list.forEach((ev, i) => {
                    const x = LEFT + d * COL_W;
                    pos.set(ev.id, { x, y: y + i * STACK });
                    maxRight = Math.max(maxRight, x + NODE_W);
                });
            }
            y += (tallest - 1) * STACK + NODE_H + ROW_PAD;
        }

        return {
            pos, NODE_W, NODE_H,
            width: Math.max(maxRight + 60, 400),
            height: Math.max(y + 24, 200),
            activeRouteKeys: activeRoutes.map(r => r.key),
        };
    }, [events, edges, routes, hiddenRoutes]);

    // ---------------- 复用渲染 ----------------
    const triggerLabel = (t: GameEvent['trigger']) =>
        t.type === 'ACTION' ? '行动' : t.type === 'THRESHOLD' ? '阈值' : '进入';

    const renderCard = (ev: GameEvent, color: string, opts: { compact?: boolean } = {}) => {
        const o = outDeg.get(ev.id) ?? 0;
        const i = inDeg.get(ev.id) ?? 0;
        const isSelected = ev.id === selectedId;
        const isolated = o === 0 && i === 0;
        return (
            <button key={ev.id} onClick={() => onSelect(ev.id)}
                title={`${ev.title}\n${ev.id}\n触发：${triggerLabel(ev.trigger)}　阶段：${ev.stage ?? '未分类'}\n入 ${i} 条 · 出 ${o} 条${isolated ? '\n⚠ 孤岛：没有任何剧情连到它，它也不连向别处' : ''}`}
                className={`w-full text-left bg-white rounded-md border transition-all overflow-hidden ${isSelected
                    ? 'ring-2 ring-indigo-400 ring-offset-1 shadow-md'
                    : 'shadow-sm hover:shadow-md hover:-translate-y-px'} ${isolated ? 'border-dashed' : ''}`}
                style={{ borderColor: isolated ? '#cbd5e1' : color }}>
                <div className="h-1 w-full" style={{ backgroundColor: color }} />
                <div className="px-2 py-1">
                    <div className="font-bold text-[11px] text-slate-800 truncate leading-tight">{ev.title}</div>
                    {!opts.compact && (
                        <div className="flex items-center justify-between mt-0.5">
                            <span className="text-[9px] font-mono text-slate-400 truncate max-w-[86px]">{ev.id}</span>
                            <span className="text-[9px] shrink-0 flex items-center gap-1">
                                {isolated
                                    ? <span className="px-1 rounded bg-amber-100 text-amber-700 font-bold">孤岛</span>
                                    : <>
                                        {i > 0 && <span className="text-slate-400" title={`被 ${i} 条剧情引入`}>↘{i}</span>}
                                        {o > 0 && <span className="text-indigo-500 font-bold" title={`连出 ${o} 条剧情`}>→{o}</span>}
                                    </>}
                                <span className="text-slate-300">·</span>
                                <span className="text-slate-400">{triggerLabel(ev.trigger)}</span>
                            </span>
                        </div>
                    )}
                </div>
            </button>
        );
    };

    // ---------------- 渲染 ----------------
    return (
        <div className="h-full flex flex-col bg-slate-50">
            {/* 工具栏 */}
            <div className="shrink-0 border-b border-slate-200 bg-white">
                <div className="px-4 py-2 flex items-center gap-3 flex-wrap text-xs">
                    <div className="flex rounded border border-slate-200 overflow-hidden">
                        <button onClick={() => setMode('MAP')}
                            className={`px-3 py-1.5 font-bold transition-colors ${mode === 'MAP'
                                ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-50'}`}>
                            内容地图
                        </button>
                        <button onClick={() => setMode('CHAIN')}
                            className={`px-3 py-1.5 font-bold transition-colors ${mode === 'CHAIN'
                                ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-50'}`}>
                            连锁图
                        </button>
                    </div>

                    <span className="w-px h-4 bg-slate-200" />
                    <span className="font-bold text-slate-700">共 {events.length} 条剧情 · {realEdges} 条连锁</span>
                    {danglingCount > 0 && <span className="text-red-600 font-bold">{danglingCount} 条死链</span>}
                    {isolatedCount > 0 && <span className="text-amber-600 font-bold">{isolatedCount} 条孤岛</span>}
                    {mode === 'MAP' && holeCount > 0 && (
                        <span className="text-slate-500">{holeCount} 处阶段空缺</span>
                    )}

                    {mode === 'MAP' && (
                        <label className="flex items-center gap-1.5 text-slate-500 cursor-pointer select-none">
                            <input type="checkbox" checked={showEdgesOnMap}
                                onChange={e => setShowEdgesOnMap(e.target.checked)}
                                className="accent-indigo-600" />
                            在地图上画连线
                        </label>
                    )}

                    <span className="ml-auto text-slate-400">
                        {mode === 'MAP' ? '点空格即可在那补一条 · 点卡片去编辑' : '点击节点跳去编辑'}
                    </span>
                </div>

                {/* 角色线筛选 */}
                <div className="px-4 pb-2 flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] text-slate-400 mr-0.5">只看：</span>
                    {routes.map(r => {
                        const hidden = hiddenRoutes.includes(r.key);
                        const n = events.filter(e => routeKeyOf(e.characterId) === r.key).length;
                        const c = colorOf(r.key);
                        return (
                            <button key={r.key} onClick={() => toggleRoute(r.key)}
                                className={`flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold transition-colors ${hidden
                                    ? 'bg-white text-slate-300 border-slate-200'
                                    : 'border-transparent text-slate-700'}`}
                                style={hidden ? undefined : { backgroundColor: `${c}1a`, borderColor: `${c}55` }}>
                                <span className="w-2 h-2 rounded-sm shrink-0"
                                    style={{ backgroundColor: hidden ? '#cbd5e1' : c }} />
                                {r.label}
                                <span className={hidden ? 'text-slate-300' : 'text-slate-400'}>{n}</span>
                            </button>
                        );
                    })}
                    {(hiddenRoutes.length > 0 || true) && (
                        <button onClick={() => setHiddenRoutes([])}
                            className="text-[10px] text-indigo-500 hover:underline ml-1">全选</button>
                    )}
                </div>
            </div>

            {/* ============ 视图一：内容地图 ============ */}
            {mode === 'MAP' && (
                <div className="flex-1 overflow-auto custom-scrollbar">
                    {visibleRoutes.length === 0 ? (
                        <div className="p-8 text-center text-sm text-slate-400">上方把所有角色线都隐藏了</div>
                    ) : (
                        <table className="border-separate border-spacing-0 text-xs">
                            <thead>
                                <tr>
                                    <th className="sticky top-0 left-0 z-30 bg-slate-100 border-b border-r border-slate-200 px-2 py-1.5 w-[104px] min-w-[104px] text-left text-[10px] font-bold text-slate-500">
                                        角色线
                                    </th>
                                    {columns.map(c => {
                                        const n = visibleRoutes.reduce((acc, r) =>
                                            acc + (cellMap.get(`${r.key}|${c.key}`)?.length ?? 0), 0);
                                        return (
                                            <th key={String(c.key)}
                                                className="sticky top-0 z-20 bg-white border-b border-r border-slate-200 px-2 py-1.5 min-w-[158px]">
                                                <div className="flex items-center justify-center gap-1.5">
                                                    <span className={`px-1.5 py-0.5 rounded border font-bold text-[10px] ${c.head}`}>
                                                        {c.label}
                                                    </span>
                                                    <span className="text-[10px] text-slate-400">{n} 条</span>
                                                </div>
                                            </th>
                                        );
                                    })}
                                </tr>
                            </thead>
                            <tbody>
                                {visibleRoutes.map(r => {
                                    const c = colorOf(r.key);
                                    const total = events.filter(e => routeKeyOf(e.characterId) === r.key).length;
                                    const filled = columns.filter(col => (cellMap.get(`${r.key}|${col.key}`) ?? []).length).length;
                                    return (
                                        <tr key={r.key}>
                                            <td className="sticky left-0 z-10 bg-white border-b border-r border-slate-200 px-2 py-2 align-top">
                                                <div className="flex items-start gap-1.5">
                                                    <span className="w-1 h-9 rounded shrink-0 mt-0.5" style={{ backgroundColor: c }} />
                                                    <div className="min-w-0">
                                                        <div className="font-bold text-[11px] text-slate-700 truncate">{r.label}</div>
                                                        <div className="text-[9px] text-slate-400">{total} 条</div>
                                                        {/* 阶段覆盖进度：五个小方块 */}
                                                        <div className="flex gap-0.5 mt-1">
                                                            {columns.map(col => {
                                                                const has = (cellMap.get(`${r.key}|${col.key}`) ?? []).length > 0;
                                                                return (
                                                                    <span key={String(col.key)} title={`${col.label}：${has ? '有内容' : '空缺'}`}
                                                                        className={`w-2.5 h-1.5 rounded-sm ${has ? '' : 'border'}`}
                                                                        style={has
                                                                            ? { backgroundColor: c }
                                                                            : { borderColor: `${c}55` }} />
                                                                );
                                                            })}
                                                        </div>
                                                        <div className="text-[9px] text-slate-400 mt-0.5">
                                                            {filled}/{columns.length} 阶段
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            {columns.map(col => {
                                                const list = cellMap.get(`${r.key}|${col.key}`) ?? [];
                                                return (
                                                    <td key={String(col.key)}
                                                        className="border-b border-r border-slate-200 p-1.5 align-top">
                                                        {list.length > 0 ? (
                                                            <div className="space-y-1">
                                                                {list.map(ev => renderCard(ev, c))}
                                                            </div>
                                                        ) : (
                                                            <button
                                                                onClick={() => onCreate(r.characterId, (col.key === '__NONE__' ? '初识' : col.key) as StoryStage)}
                                                                title={`在【${r.label} · ${col.label}】新建一条剧情`}
                                                                className="w-full h-[38px] rounded-md border border-dashed border-slate-200 text-slate-300 hover:border-indigo-400 hover:text-indigo-500 hover:bg-indigo-50/50 text-[10px] transition-colors">
                                                                ＋ 补一条
                                                            </button>
                                                        )}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}

                    {showEdgesOnMap && (
                        <div className="px-4 py-2 text-[10px] text-slate-400">
                            提示：连线的完整走向在「连锁图」视图里看得更清楚
                            （当前 {realEdges} 条连锁{danglingCount > 0 ? ` · ${danglingCount} 条死链` : ''}）
                        </div>
                    )}
                </div>
            )}

            {/* ============ 视图二：连锁图 ============ */}
            {mode === 'CHAIN' && (
                <div className="flex-1 overflow-auto custom-scrollbar">
                    {realEdges === 0 && (
                        <div className="sticky top-0 z-10 px-4 py-2 border-b border-amber-200 bg-amber-50 text-xs text-amber-700">
                            目前还没有任何选项指向其他剧情，所以每条都是孤立的。
                            在「剧情事件」里编辑某个选项的「后续剧情」，选完另一个事件后就会出现连线 ——
                            本图会按角色分道、按连锁顺序自动排列。
                        </div>
                    )}
                    <div className="relative" style={{ width: chain.width, height: chain.height }}>
                        {/* 角色分道底色 */}
                        {chain.activeRouteKeys.map((k, ri) => {
                            const r = routes.find(x => x.key === k)!;
                            const c = colorOf(k);
                            const nodes = events.filter(e => routeKeyOf(e.characterId) === k);
                            if (!nodes.length) return null;
                            const ys = nodes.map(e => chain.pos.get(e.id)?.y ?? 0);
                            const top = Math.min(...ys) - 6;
                            const bottom = Math.max(...ys) + chain.NODE_H + 6;
                            return (
                                <div key={k} className="absolute rounded-md"
                                    style={{
                                        left: 4, top, width: chain.width - 8, height: bottom - top,
                                        backgroundColor: `${c}08`, borderLeft: `3px solid ${c}`,
                                    }}>
                                    <span className="absolute left-1.5 top-1 text-[9px] font-bold" style={{ color: c }}>
                                        {r.label}
                                    </span>
                                </div>
                            );
                        })}

                        {/* 边 */}
                        <svg className="absolute inset-0 pointer-events-none" width={chain.width} height={chain.height}>
                            <defs>
                                <marker id="arw" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                                    <path d="M0,0 L8,4 L0,8" fill="none" stroke="#94a3b8" strokeWidth="1.5" />
                                </marker>
                                <marker id="arw-x" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                                    <path d="M0,0 L8,4 L0,8" fill="none" stroke="#f97316" strokeWidth="2" />
                                </marker>
                                <marker id="arw-red" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                                    <path d="M0,0 L8,4 L0,8" fill="none" stroke="#ef4444" strokeWidth="1.5" />
                                </marker>
                            </defs>
                            {edges.map((e, i) => {
                                const from = chain.pos.get(e.fromId);
                                if (!from) return null; // 起点所属角色被隐藏
                                const to = chain.pos.get(e.toId);
                                // 目标存在但被隐藏（筛选掉了）→ 不画；目标根本不存在 → 才是死链
                                const targetHidden = !to && events.some(v => v.id === e.toId);
                                if (targetHidden) return null;
                                const x1 = from.x + chain.NODE_W, y1 = from.y + chain.NODE_H / 2;
                                if (!to) {
                                    // 死链：画到右侧幽灵点
                                    const gx = x1 + 90, gy = y1 + 26;
                                    return (
                                        <g key={i}>
                                            <path d={`M ${x1} ${y1} L ${gx - 6} ${gy}`} fill="none" stroke="#ef4444"
                                                strokeWidth="2" strokeDasharray="6 4" markerEnd="url(#arw-red)" />
                                            <text x={gx} y={gy + 4} style={{ fontSize: 10 }} className="fill-red-500 font-bold">
                                                {e.toId} 不存在
                                            </text>
                                        </g>
                                    );
                                }
                                const x2 = to.x, y2 = to.y + chain.NODE_H / 2;
                                const fromEv = events.find(v => v.id === e.fromId);
                                const toEv = events.find(v => v.id === e.toId);
                                const cross = fromEv && toEv && routeKeyOf(fromEv.characterId) !== routeKeyOf(toEv.characterId);
                                const mx = (x1 + x2) / 2;
                                const stroke = cross ? '#f97316' : '#94a3b8';
                                return (
                                    <g key={i}>
                                        <path d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2 - 4} ${y2}`}
                                            fill="none" stroke={stroke} strokeWidth={cross ? 2 : 1.5}
                                            strokeDasharray={cross ? '5 3' : undefined}
                                            markerEnd={`url(#${cross ? 'arw-x' : 'arw'})`} />
                                        <text x={mx} y={(y1 + y2) / 2 - 4} textAnchor="middle"
                                            style={{ fontSize: 9 }} className={cross ? 'fill-orange-500' : 'fill-slate-400'}>
                                            {e.label}
                                        </text>
                                    </g>
                                );
                            })}
                        </svg>

                        {/* 节点 */}
                        {events.map(ev => {
                            const p = chain.pos.get(ev.id);
                            if (!p) return null;
                            return (
                                <div key={ev.id} className="absolute"
                                    style={{ left: p.x, top: p.y, width: chain.NODE_W }}>
                                    {renderCard(ev, colorOf(routeKeyOf(ev.characterId)), { compact: true })}
                                </div>
                            );
                        })}
                    </div>

                    {events.length === 0 && (
                        <div className="p-10 text-center text-sm text-slate-400">
                            还没有剧情事件，去「剧情事件」页新建一个吧
                        </div>
                    )}

                    <div className="px-4 py-2 text-[10px] text-slate-400">
                        橙色虚线 = 跨角色线的跳转　红色虚线 = 死链（指向不存在的剧情）
                    </div>
                </div>
            )}
        </div>
    );
};
