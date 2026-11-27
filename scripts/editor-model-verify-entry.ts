// ============================================================
// scripts/editor-model-verify-entry.ts — esbuild 打包入口（编辑器数据模型断言用）
//
// 为什么需要这个入口：
// editor/model.ts 用的是无后缀 import（'../types' / '../content/labels'），
// 且 content/*.ts 间接 import 了 JSON —— node 的 strip-only 模式装不进来。
// 与 engine-verify-entry.ts 同一路线：esbuild 打成单文件后用 node 实跑。
// ============================================================

export { fillDoc, docToDataFiles, validateDoc } from '../editor/model.ts';
export { validateContentDoc } from '../content/validateContent.ts';
export * from '../editor/tideForm.ts';
