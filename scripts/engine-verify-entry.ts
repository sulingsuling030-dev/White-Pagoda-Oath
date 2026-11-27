// ============================================================
// scripts/engine-verify-entry.ts — verify-engine.mjs 的打包入口
//
// 这些模块经 constants/content 间接 import 了 JSON（或用了 enum 值），
// node --experimental-strip-types 裸装不进来，所以由 verify-engine.mjs
// 用 esbuild 把本入口打包成单个 ESM 后实跑（initialState.ts 文件头
// 注释钦定的路线）。打包会把 content/*.json 内联，跑的是真实数据链路。
//
// 本文件只做 re-export，没有任何逻辑。
// ============================================================

export {
    applyLocationAction, applyEventChoice, getCooldownRemaining,
} from '../engine/actions.ts';
export {
    getEventForAction, getPendingThresholdEvent, getEventForEntering, isEventCompleted,
} from '../engine/eventEngine.ts';
export { setAllEvents, resetAllEvents } from '../content/eventRegistry.ts';
export {
    applyHourTick, rollWeather, getWeatherLabel, getTravelWeatherMod, getEntryWeatherMod,
} from '../engine/tick.ts';
export { applyTravel } from '../engine/travel.ts';
export {
    isCharacterUnlocked, isLocationUnlocked, getLockedCharacterIds, getLockedLocations,
} from '../engine/unlocks.ts';
export { buildInitialState } from '../engine/initialState.ts';
export { isOverlayOpen, canExecuteAction } from '../engine/actionGate.ts';
export { LOCATIONS } from '../constants.ts';
// labels（第 7 个数据文件）的断言对象：校验层 / 落盘管线 / 编辑器写入点
export { validateLabels, sanitizeLabels, loadLabels } from '../content/validateContent.ts';
export { docToDataFiles } from '../editor/model.ts';
export { DATA_FILES, substitutePart, buildDocFromParts } from '../editor/backupStore.ts';
export { setStatLabel, PLAYER_LABEL_KEYS, CHAR_LABEL_KEYS } from '../editor/labelsForm.ts';
