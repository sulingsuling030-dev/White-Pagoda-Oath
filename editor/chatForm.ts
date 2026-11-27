// ============================================================
// editor/chatForm.ts — 「通讯对话」区块的表单更新逻辑（纯函数）
//
// 与 editor/combatForm.ts 同一套规矩：
//   · 每一处都是 `{ ...原对象, 要改的字段 }`，绝不逐字段重建 ——
//     重建会把未建模字段在保存时静默抹掉；
//   · 零运行时依赖（只 import type），node --experimental-strip-types
//     可以直接装进来实跑，接进 scripts/verify-chats.mjs 做常驻断言。
//
// 低耦合约定（与 content/chats.ts 一致）：
//   · 树按「角色 id 字符串」挂，本模块不认识 CharacterId 枚举；
//   · 删角色时由 CharacterPanel 调 removeTree 级联；改角色 id 时调 rekeyTree 换键；
//   · 不存在的角色一律视为「没有树」，ensureTree 负责创建。
// ============================================================

import type { ChatsData, ChatTreeData, ChatNodeData, ChatOptionData } from '../types.ts';

/** 聊天入口状态名（与 GameState.chatStates 的缺省值一致） */
export const INITIAL_STATE = 'initial';

// ---------------------------------------------------------------
// 内部工具
// ---------------------------------------------------------------

const treeOf = (chats: ChatsData, charId: string): ChatTreeData =>
    chats.chats[charId] ?? {};

const withTree = (chats: ChatsData, charId: string, tree: ChatTreeData): ChatsData => ({
    ...chats,
    chats: { ...chats.chats, [charId]: tree },
});

const withNode = (chats: ChatsData, charId: string, state: string, node: ChatNodeData): ChatsData =>
    withTree(chats, charId, { ...treeOf(chats, charId), [state]: node });

const nodeOf = (chats: ChatsData, charId: string, state: string): ChatNodeData =>
    treeOf(chats, charId)[state] ?? { options: [] };

// ---------------------------------------------------------------
// 树的增删（跟随角色生命周期）
// ---------------------------------------------------------------

/** 为角色创建对话树（已存在则原样返回）。初始形态：一个 initial 节点、一条占位选项 */
export const ensureTree = (chats: ChatsData, charId: string): ChatsData => {
    if (chats.chats[charId]) return chats;
    return withTree(chats, charId, {
        [INITIAL_STATE]: {
            prompt: '……',
            options: [{ text: '你好。', reply: '……', nextState: INITIAL_STATE }],
        },
    });
};

/** 整棵删除（角色被删时的级联；或用户手动「清空 TA 的对话」） */
export const removeTree = (chats: ChatsData, charId: string): ChatsData => {
    if (!chats.chats[charId]) return chats;
    const rest = { ...chats.chats };
    delete rest[charId];
    return { ...chats, chats: rest };
};

/** 角色改 id 时把树跟着换键；目标键已被占用时不动（避免两棵树合并丢数据） */
export const rekeyTree = (chats: ChatsData, fromId: string, toId: string): ChatsData => {
    if (fromId === toId || !chats.chats[fromId] || chats.chats[toId]) return chats;
    const next: Record<string, ChatTreeData> = {};
    for (const [k, v] of Object.entries(chats.chats)) {
        next[k === fromId ? toId : k] = v;
    }
    return { ...chats, chats: next };
};

// ---------------------------------------------------------------
// 节点（对话状态）的增删改
// ---------------------------------------------------------------

/** 生成不与现有状态冲突的新状态名：state_2 / state_3 / … */
export const generateStateName = (tree: ChatTreeData): string => {
    let i = Object.keys(tree).length + 1;
    while (tree[`state_${i}`]) i += 1;
    return `state_${i}`;
};

export const addNode = (chats: ChatsData, charId: string): ChatsData => {
    const tree = treeOf(chats, charId);
    const name = generateStateName(tree);
    return withNode(chats, charId, name, { prompt: '', options: [] });
};

/**
 * 删除一个状态。**不做级联改写**：其他选项的 nextState 还指着它时，
 * 由 chatProblemsOf / validateChats 报死链，让用户自己看见、自己选去向
 * （与 removeEncounter 不级联删除同一口径）。
 */
export const removeNode = (chats: ChatsData, charId: string, state: string): ChatsData => {
    const tree = treeOf(chats, charId);
    if (!tree[state]) return chats;
    const rest = { ...tree };
    delete rest[state];
    return withTree(chats, charId, rest);
};

/**
 * 状态改名：**连带改写同树内所有指向旧名的 nextState** ——
 * 「同一个东西改了名字」必须全树一致，否则等于制造死链。
 * 新名为空 / 与现有状态冲突 / 旧名不存在时原样返回。
 */
export const renameNode = (chats: ChatsData, charId: string, oldState: string, newState: string): ChatsData => {
    const tree = treeOf(chats, charId);
    const name = newState.trim();
    if (!tree[oldState] || !name || name === oldState || tree[name]) return chats;
    const next: ChatTreeData = {};
    for (const [k, node] of Object.entries(tree)) {
        const renamedNode: ChatNodeData = {
            ...node,
            options: (node.options ?? []).map(o =>
                o.nextState === oldState ? { ...o, nextState: name } : o),
        };
        next[k === oldState ? name : k] = renamedNode;
    }
    return withTree(chats, charId, next);
};

export const patchNodePrompt = (chats: ChatsData, charId: string, state: string, prompt: string): ChatsData =>
    withNode(chats, charId, state, { ...nodeOf(chats, charId, state), prompt });

// ---------------------------------------------------------------
// 选项的增删改
// ---------------------------------------------------------------

/** 新选项默认「留在当前状态」（nextState = 自己）——最常见的形态是闲聊不推进状态 */
export const addOption = (chats: ChatsData, charId: string, state: string): ChatsData => {
    const node = nodeOf(chats, charId, state);
    const opt: ChatOptionData = { text: '新消息', reply: '……', nextState: state };
    return withNode(chats, charId, state, { ...node, options: [...node.options, opt] });
};

export const removeOption = (chats: ChatsData, charId: string, state: string, index: number): ChatsData => {
    const node = nodeOf(chats, charId, state);
    return withNode(chats, charId, state, {
        ...node,
        options: node.options.filter((_, i) => i !== index),
    });
};

/**
 * 改选项的任意字段（text / reply / nextState / changes）。
 * 展开合并，未提及的字段原样保留（含未来新增字段）；
 * 显式传 undefined = **删掉那个键**（与 EventForm.patchChoice 同一口径，
 * 「没有数值效果」只保留「键不存在」这一种表示法）。
 */
export const patchOption = (
    chats: ChatsData, charId: string, state: string, index: number,
    patch: Partial<ChatOptionData>,
): ChatsData => {
    const node = nodeOf(chats, charId, state);
    return withNode(chats, charId, state, {
        ...node,
        options: node.options.map((o, i) => {
            if (i !== index) return o;
            const next: Record<string, unknown> = { ...o, ...patch };
            for (const k of Object.keys(patch)) {
                if ((patch as Record<string, unknown>)[k] === undefined) delete next[k];
            }
            return next as unknown as ChatOptionData;
        }),
    });
};

// ---------------------------------------------------------------
// 内联问题检测（编辑卡片上直接亮出来；保存前的结构体检在 validateChats）
// ---------------------------------------------------------------

/** 一棵树的可见问题（面向用户的措辞，与 validateChats 同口径但更口语） */
export const chatProblemsOf = (chats: ChatsData, charId: string): string[] => {
    const tree = chats.chats[charId];
    if (!tree) return [];
    const problems: string[] = [];
    const states = Object.keys(tree);
    if (states.length === 0) return ['对话树是空的：至少加一个状态，或整棵删除'];
    if (!tree[INITIAL_STATE]) problems.push(`缺少入口状态 ${INITIAL_STATE}：玩家点开聊天会看到「暂无对话」。把入口状态命名为 ${INITIAL_STATE}`);
    for (const [state, node] of Object.entries(tree)) {
        (node.options ?? []).forEach((o, i) => {
            const at = `状态「${state}」选项 ${i + 1}`;
            if (!o.text?.trim()) problems.push(`${at}：玩家消息为空`);
            if (!o.reply?.trim()) problems.push(`${at}：角色回复为空`);
            if (o.nextState && !tree[o.nextState]) {
                problems.push(`${at}：跳转的状态「${o.nextState}」不存在——玩家选完会断线`);
            }
        });
        if ((node.options ?? []).length === 0) {
            problems.push(`状态「${state}」没有任何选项——玩家走到这里会卡住`);
        }
    }
    return problems;
};
