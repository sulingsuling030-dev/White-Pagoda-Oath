// ============================================================
// content/missions.ts — 任务配置数据（薄壳，手写、保持稳定）
//
// 数据本体在 ./data/missions.json（第 10 个数据文件），
// 由【可视化开发编辑器】维护。请勿手改本文件。
// ============================================================

import type { MissionsData, MissionDefinition } from '../types';
import { loadMissions } from './validateContent';
import rawMissions from './data/missions.json';

/** 全部任务配置（来自 data/missions.json） */
export const MISSIONS_DATA: MissionsData = loadMissions(rawMissions);

/** 按 id 取一条任务定义；找不到返回 null */
export const missionById = (id: string): MissionDefinition | null =>
    MISSIONS_DATA.missions.find(m => m.id === id) ?? null;
