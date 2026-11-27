// ============================================================
// content/chats.ts — 通讯对话树（薄壳，手写、保持稳定）
//
// 数据本体在 ./data/chats.json（第 8 个数据文件），
// 由【可视化开发编辑器】「角色档案 → 通讯对话」维护。
// 请勿手改本文件。
//
// 低耦合约定：
//   · 树按「角色 id 字符串」挂，不 import CharacterId 枚举 ——
//     增删角色不需要动这份数据；
//   · 角色没有树 = 合法（游戏显示「暂无对话」）；
//   · 树挂在不存在的角色头上 = 孤儿，校验层 warn、游戏忽略；
//   · 删除角色时由编辑器级联删掉对应的树。
// ============================================================

import type { ChatsData, ChatTreeData } from '../types';
import { loadChats } from './validateContent';
import rawChats from './data/chats.json';

/** 数据本体（编辑器文档的内置快照也用它） */
export const CHATS: ChatsData = loadChats(rawChats);

/** 按角色 id 取对话树；没有树返回 undefined（游戏显示「暂无对话」） */
export const chatTreeOf = (characterId: string): ChatTreeData | undefined =>
    CHATS.chats[characterId];
