// ============================================================
// content/missionRegistry.ts — 任务数据的运行时注册表
//
// 打包时默认使用 content/missions.ts 中的 MISSIONS_DATA；
// 编辑器「▶ 试玩这条」支持传入草稿中尚未落盘的新任务，免打包试玩。
// ============================================================

import type { MissionDefinition, MissionsData } from '../types';
import { MISSIONS_DATA } from './missions';
import type { DataIssue } from './validateContent';
import { sanitizeMissions, validateMissions } from './validateContent';

let current: MissionsData = MISSIONS_DATA;

/** 获取当前生效的任务集合 */
export const getAllMissionsData = (): MissionsData => current;

/** 获取当前生效的任务列表 */
export const getAllMissions = (): MissionDefinition[] => current.missions;

export interface SetAllMissionsResult {
    ok: boolean;
    issues: DataIssue[];
    kept: number;
}

/** 替换运行时任务数据（试玩草稿用） */
export const setAllMissions = (data: unknown): SetAllMissionsResult => {
    const issues = validateMissions(data);
    const safe = sanitizeMissions(data) as MissionsData;
    current = safe;
    return { ok: true, issues, kept: safe.missions.length };
};

/** 恢复打包内置任务数据 */
export const resetAllMissions = (): void => {
    current = MISSIONS_DATA;
};

/** 按 ID 查找当前生效的任务 */
export const findMissionById = (id: string): MissionDefinition | undefined =>
    current.missions.find(m => m.id === id);
