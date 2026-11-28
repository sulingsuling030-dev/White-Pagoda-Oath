// ============================================================
// content/evaluations.ts — 月度考核数据（薄壳，手写、保持稳定）
//
// 数据本体在 ./data/evaluations.json（第 9 个数据文件），
// 由【可视化开发编辑器】「月度考核」页维护。请勿手改本文件。
// ============================================================

import type { EvaluationsData, EvaluationPlan } from '../types';
import { loadEvaluations } from './validateContent';
import rawEvaluations from './data/evaluations.json';

/** 全部考核配置（来自 data/evaluations.json） */
export const EVALUATIONS: EvaluationsData = loadEvaluations(rawEvaluations);

/** 按 id 取一套考核方案；找不到返回 null */
export const evaluationPlanById = (id: string): EvaluationPlan | null =>
    EVALUATIONS.plans.find(p => p.id === id) ?? null;
