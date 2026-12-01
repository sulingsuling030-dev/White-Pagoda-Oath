
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  GameState, Character, CharacterId, LocationId, LinkerModule,
  WeatherType, StatChange, LocationAction, GameEvent, CombatEncounter,
} from './types';
import type { CombatSetup, CombatContext, CombatResolution } from './engine/combat';
import { INITIAL_PLAYER, INITIAL_FURNITURE, THEMES } from './constants';
// 内容数据来自 content/（与可视化开发编辑器同源，改完即生效）
import { LOCATIONS } from './content/locations';
import { INITIAL_CHARACTERS } from './content/characters';
import { StatsPanel } from './components/StatsPanel';
import { MapScreen } from './components/MapScreen';
import { LocationPanel } from './components/LocationPanel';
import { DormPage } from './components/DormPage';
import { NeuralLinker } from './components/NeuralLinker';
import { EventModal } from './components/EventModal';
import { EvaluationModal } from './components/EvaluationModal';
import { ResultModal } from './components/ResultModal';
import { GameLog } from './components/GameLog';
import { LoginScreen } from './components/LoginScreen';
import { SaveLoadModal } from './components/SaveLoadModal';
import { TacticalCorners, TowerCrestIcon } from './components/TacticalFrame';
import {
    CombatOverlay, CombatResultModal,
    CombatOutcomeView, CombatFinishPayload,
} from './components/CombatOverlay';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';

// --- ENGINE ---
import { formatTimeStr, advanceTime } from './engine/time';
import { applyHourTick } from './engine/tick';
import { applyTravel } from './engine/travel';
import { applyLocationAction, applyEventChoice, applyStatChanges, appendLog } from './engine/actions';
import { resolveCombat, applyCombatResult, rewardsFor } from './engine/combat';
import {
    COMBAT_GLOBALS, COMBAT_TIERS, COMBAT_ENCOUNTERS, encounterById,
} from './content/combats';
import type { CombatGateReason } from './engine/combatEntry';
import {
    gateCombat, combatIdFromAction, pickEncounterOnEnter,
    buildCombatSetup, buildCombatContext,
} from './engine/combatEntry';
import { getEventById, getPendingThresholdEvent } from './engine/eventEngine';
import { canExecuteAction, isOverlayOpen } from './engine/actionGate';
import { EVALUATIONS } from './content/evaluations';
import {
    getDueEvaluation, getUpcomingEvaluation, evaluatePlan,
    applyEvaluationOutcome, formatReminderMessage, EvaluationReport,
} from './engine/evaluations';
import { reconcileCharacters } from './engine/saveSchema';
import { buildInitialState } from './engine/initialState';
import { getLockedCharacterIds, getLockedLocations, isCharacterUnlocked } from './engine/unlocks';
import { resetAllEvents, setAllEvents } from './content/eventRegistry';
import { getAllMissionsData, setAllMissions, resetAllMissions } from './content/missionRegistry';
import {
    acceptMission, syncMissionProgressAndAutoTriggers, claimMissionRewards,
    markMissionsRead, getTerminalMissionCounts,
} from './engine/missions';
import {
    PlaytestPayload, PlaytestPatch, applyPlaytestPatch, isPlaytestPayload,
    readPlaytestPayload, PLAYTEST_MESSAGE_TYPE,
} from './playtestBoot';
import {
    isCleanUiTheme, getDesktopColumnOrder, WEATHER_LABELS, getCurrentPlaceLabel,
} from './engine/uiTheme';

// --- APPEARANCE MODAL COMPONENT ---
const AppearanceModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
    const { currentTheme, setTheme, availableThemes } = useTheme();
    const isCleanUi = isCleanUiTheme(currentTheme.id);

    if (isCleanUi) {
        return (
            <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150">
                <div
                    className="relative w-full max-w-lg border-2 border-[#F59E0B]/80 bg-[#1e293b] text-[#F1F5F9] shadow-[0_24px_60px_rgba(0,0,0,0.75)] overflow-hidden"
                    style={{ clipPath: 'polygon(14px 0, 100% 0, 100% calc(100% - 14px), calc(100% - 14px) 100%, 0 100%, 0 14px)' }}
                >
                    <TacticalCorners tone="amber" />
                    <div className="flex items-center justify-between px-5 py-4 border-b border-[#334155] bg-[#0f172a] hud-hatch">
                        <div>
                            <h2 className="text-base font-bold tracking-wide text-[#F8FAFC] flex items-center gap-2">
                                <span aria-hidden="true" className="w-2 h-2 rotate-45 bg-[#F59E0B]" />
                                外观设置
                            </h2>
                            <p className="text-xs text-[#94A3B8] mt-0.5 pl-4">可随时切换回原有界面方案</p>
                        </div>
                        <button
                            onClick={onClose}
                            className="p-1.5 text-[#94A3B8] hover:text-[#F59E0B] hover:bg-[#1e293b] border border-transparent hover:border-[#475569] transition-colors"
                            aria-label="关闭外观设置"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                        </button>
                    </div>

                    <div className="p-5 grid gap-2.5">
                        {availableThemes.map(theme => {
                            const selected = currentTheme.id === theme.id;
                            return (
                                <button
                                    key={theme.id}
                                    onClick={() => setTheme(theme.id)}
                                    className={`flex items-center gap-3.5 p-3.5 border text-left transition-colors relative ${
                                        selected
                                            ? 'border-[#F59E0B] border-l-4 bg-[#0f172a]'
                                            : 'border-[#475569] bg-[#0f172a]/70 hover:border-[#F59E0B]/60 hover:bg-[#263345]'
                                    }`}
                                >
                                    <div className={`w-10 h-10 flex items-center justify-center shrink-0 border ${theme.colors.borderMain} ${theme.colors.bgMain}`}>
                                        <span className={`w-4 h-4 rotate-45 ${theme.colors.accentBg} border ${theme.colors.accentBorder}`} />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2">
                                            <h3 className="text-sm font-bold text-[#F8FAFC]">{theme.name}</h3>
                                            {selected && (
                                                <span className="text-[11px] px-1.5 py-0.5 bg-[#F59E0B] text-[#0f172a] font-bold">
                                                    当前使用
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-xs text-[#94A3B8] mt-0.5 truncate">{theme.description}</p>
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    <div className="px-5 py-3.5 border-t border-[#334155] bg-[#0f172a] flex justify-end">
                        <button
                            onClick={onClose}
                            className="px-5 py-2 text-xs font-bold bg-[#F59E0B] text-[#0f172a] hover:bg-[#D97706] transition-colors tracking-wider"
                        >
                            完成
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
            <div className={`w-full max-w-lg p-6 rounded-lg shadow-2xl border ${currentTheme.colors.bgPanel} ${currentTheme.colors.borderMain} ${currentTheme.colors.textMain} transition-colors duration-300`}>
                <div className="flex justify-between items-center mb-6 border-b pb-4" style={{ borderColor: 'inherit' }}>
                    <h2 className="font-serif font-bold text-lg flex items-center gap-2">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" /></svg>
                        外观设置 (APPEARANCE)
                    </h2>
                    <button onClick={onClose} className="hover:opacity-70">
                         <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                </div>

                <div className="grid gap-4">
                    {availableThemes.map(theme => (
                        <button
                            key={theme.id}
                            onClick={() => setTheme(theme.id)}
                            className={`flex items-center p-4 border rounded-lg transition-all text-left group
                                ${currentTheme.id === theme.id
                                    ? `ring-2 ring-offset-2 ${theme.mode === 'dark' ? 'ring-offset-slate-900' : 'ring-offset-white'} ${theme.colors.borderHighlight}`
                                    : `hover:border-slate-400 opacity-70 hover:opacity-100`
                                }
                                ${theme.colors.bgPanelDim}
                            `}
                        >
                            <div className={`w-12 h-12 rounded-full mr-4 flex items-center justify-center shrink-0 border ${theme.colors.borderMain} ${theme.colors.bgMain}`}>
                                <span className={`w-6 h-6 rounded-full ${theme.colors.accentBg} block border ${theme.colors.accentBorder}`}></span>
                            </div>
                            <div className="flex-1">
                                <h3 className={`font-bold ${theme.colors.textMain}`}>{theme.name}</h3>
                                <p className={`text-xs ${theme.colors.textMuted}`}>{theme.description}</p>
                            </div>
                            {currentTheme.id === theme.id && (
                                <svg className={`w-5 h-5 ${theme.colors.accentColor}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                            )}
                        </button>
                    ))}
                </div>

                <div className="mt-6 text-center">
                    <button
                        onClick={onClose}
                        className={`px-6 py-2 rounded font-bold text-sm ${currentTheme.colors.buttonPrimary}`}
                    >
                        确认更改
                    </button>
                </div>
            </div>
        </div>
    );
};

// --- HELPER FOR RETRO DECORATIONS ---
const RetroCornerDecors = () => (
    <>
        <div className="absolute top-0 left-0 w-2 h-2 border-t-2 border-l-2 border-[#F59E0B] z-30 pointer-events-none opacity-80"></div>
        <div className="absolute top-0 right-0 w-2 h-2 border-t-2 border-r-2 border-[#F59E0B] z-30 pointer-events-none opacity-80"></div>
        <div className="absolute bottom-0 left-0 w-2 h-2 border-b-2 border-l-2 border-[#F59E0B] z-30 pointer-events-none opacity-80"></div>
        <div className="absolute bottom-0 right-0 w-2 h-2 border-b-2 border-r-2 border-[#F59E0B] z-30 pointer-events-none opacity-80"></div>
    </>
);

// 共享默认值在 engine/initialState.ts（editor/sandbox.ts 的沙盒预览也用它）——
// 这里只覆盖真实开局特有的两份数据：玩家与角色表。
export const INITIAL_GAME_STATE: GameState = buildInitialState({
    player: INITIAL_PLAYER,
    characters: INITIAL_CHARACTERS,
});

// 开不了战时的提示文案。原因由 engine/combatEntry.ts 的 gateCombatFromChoice 给，
// 这里只负责翻译成人话 —— 绝不在这里再判一遍门槛（第二套规则必然漂移）。
const COMBAT_BLOCKED_TEXT: Record<CombatGateReason, string> = {
    UNKNOWN_ENCOUNTER: '这场疏导战的数据缺失，无法进入（combats.json 里查不到对应遭遇）。',
    LOW_POLLUTION: '他的侵蚀度还没到需要你硬闯精神域的程度。',
    LOW_SANITY: '你的理智不足以支撑一次精神域疏导，先去休息吧。',
    // NO_QUOTA 已删除（v1.0 N5）：不设次数限制，想多打就多付理智/体力代价
};

/** 结算日志用的结局措辞 */
const combatOutcomeText = (res: CombatResolution): string =>
    res.outcome === 'WIN' ? '疏导成功'
        : res.outcome === 'RETREAT' ? '撤退'
            : res.loseReason === 'SANITY' ? '疏导失败（理智耗尽）'
                : '疏导失败（回合耗尽）';

// --- MAIN APP COMPONENT CONTENT ---
const AppContent = () => {
  const { currentTheme } = useTheme();
  const isRetro = currentTheme.id === 'RETRO_TERMINAL';
  const isCleanUi = isCleanUiTheme(currentTheme.id);
  const columnOrder = getDesktopColumnOrder(currentTheme.id);

  // Login State (supports ?autostart=1 for direct preview)
  const [hasLoggedIn, setHasLoggedIn] = useState(() => {
    try {
      return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1';
    } catch {
      return false;
    }
  });

  // Save/Load Modal State
  const [showSaveLoad, setShowSaveLoad] = useState<{show: boolean, mode: 'SAVE' | 'LOAD'}>({ show: false, mode: 'SAVE' });
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  // Appearance Settings Modal
  const [showAppearance, setShowAppearance] = useState(false);

  const [gameState, setGameState] = useState<GameState>(INITIAL_GAME_STATE);

  const [showNeuralLinker, setShowNeuralLinker] = useState(false);
  const [linkerModule, setLinkerModule] = useState<LinkerModule>('TOWER_PROTOCOL');
  const [showMobileStats, setShowMobileStats] = useState(false);
  const openLinker = useCallback((mod: LinkerModule) => {
    setLinkerModule(mod);
    setShowNeuralLinker(true);
    if (mod === 'TOWER_PROTOCOL') {
      setGameState(prev => markMissionsRead(prev));
    }
  }, []);
  const [activeEvent, setActiveEvent] = useState<GameEvent | null>(null);
  const [activeEvaluation, setActiveEvaluation] = useState<EvaluationReport | null>(null);
  const remindedEvalRef = useRef<Set<string>>(new Set());
  const [resultLog, setResultLog] = useState<string | null>(null);

  // --- 精神域疏导战 ---
  // CombatState 只活在 CombatOverlay 内部的 useState 里（B2 裁定 A′）：
  // 不入 GameState、不进存档。这里只持有「开战所需的不变量」和结算后的展示数据。
  const [combatSession, setCombatSession] = useState<{
    key: number;                 // 换一场战斗就换一次 key，强制覆盖层整体重挂载
    enc: CombatEncounter;
    setup: CombatSetup;
    ctx: CombatContext;
    /** 开战那一刻的 GameState —— 结算以此为基线，避免闭包里读到过期 state */
    base: GameState;
  } | null>(null);
  const [combatView, setCombatView] = useState<CombatOutcomeView | null>(null);

  // 读档合并等「一句话提示」，几秒自动消失，不需要用户点关闭
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
      if (!notice) return;
      const t = setTimeout(() => setNotice(null), 6000);
      return () => clearTimeout(t);
  }, [notice]);

  // --- 编辑器「从这条剧情直接试玩」握手 ---
  // 编辑器会把起点事件 ID、初始覆盖项、以及尚未保存的整份剧情数据送过来，
  // 这里收到后跳过登录页，直接站在该事件的起点开演。
  const [playtest, setPlaytest] = useState<PlaytestPayload | null>(null);
  const playtestBooted = useRef(false);

  useEffect(() => {
      const boot = (p: PlaytestPayload) => {
          if (playtestBooted.current || !p?.eventId) return;
          playtestBooted.current = true;
          // 清掉地址栏里的 #playtest=1，避免刷新时重复触发
          try {
              if (location.hash.includes('playtest')) {
                  history.replaceState(null, '', location.pathname + location.search);
              }
          } catch { /* file:// 下可能不支持，忽略 */ }
          if (p.events !== undefined) {
              const result = setAllEvents(p.events);
              if (!result.ok) console.error('[试玩] 剧情草稿无可用事件，已保留打包内容。', result.issues);
              else if (result.issues.length > 0) console.warn(`[试玩] 已按清洗结果载入 ${result.kept} 条剧情。`, result.issues);
          }
          if (p.missions !== undefined) {
              setAllMissions(p.missions);
          }
          setGameState(prev => applyPlaytestPatch(prev, p));
          setHasLoggedIn(true);
          setActiveEvent(getEventById(p.eventId) ?? null);
          setPlaytest(p);
      };

      const stored = readPlaytestPayload();
      if (stored) boot(stored);

      const onMsg = (e: MessageEvent) => {
          if (isPlaytestPayload(e.data)) boot((e.data as { payload: PlaytestPayload }).payload);
      };
      window.addEventListener('message', onMsg);
      return () => window.removeEventListener('message', onMsg);
  }, []);

  const handleLogin = (username: string) => {
      remindedEvalRef.current.clear();
      setActiveEvaluation(null);
      setGameState(prev => ({
          ...prev,
          player: { ...prev.player, name: username },
          logHistory: [
              ...prev.logHistory,
              {
                  id: 'init_login',
                  day: 1,
                  timeStr: '08:00',
                  text: `【系统提示】欢迎回来，${username}。白塔OS v3.0 已加载完毕。祝您今日工作顺利。`,
                  type: 'system',
                  zone: 'WHITE_CORE'
              }
          ]
      }));
      setHasLoggedIn(true);
  };

  const handleLoadGame = (savedState: GameState) => {
      // 旧存档兼容：
      // 顶层字段浅合并，新增/删减的结构性字段走缺省……
      const flags = savedState.flags ?? {};
      const completedEventIds = savedState.completedEventIds ?? [];
      const completedEvaluationIds = savedState.completedEvaluationIds ?? [];
      const actionCooldowns = savedState.actionCooldowns ?? {};
      const missionStates = savedState.missionStates ?? {};

      // ……但 characters 是 Record<CharacterId, Character>，绝不能整体替换：
      // 新版本加了角色后，读老档会把新角色静默抹掉（表现＝档案/地图上凭空少人）。
      // 所以按 id 逐字段浅合并：老档里有的数值保留，缺失的用新版本缺省补齐。
      const rec = reconcileCharacters(INITIAL_GAME_STATE.characters, savedState.characters);
      if (rec.addedIds.length > 0 || rec.extraIds.length > 0) {
          console.info('[读档] 已按 id 合并角色档案：补齐 ' + rec.addedIds.join('、')
              + (rec.extraIds.length > 0 ? `；存档里还有已下线角色 ${rec.extraIds.join('、')}，已保留` : ''));
      }

      const nextState: GameState = {
          ...INITIAL_GAME_STATE,
          ...savedState,
          player: { ...INITIAL_PLAYER, ...savedState.player },
          characters: rec.merged,
          flags,
          completedEventIds,
          completedEvaluationIds,
          actionCooldowns,
          missionStates,
      };
      remindedEvalRef.current.clear();
      setActiveEvaluation(null);
      setGameState(nextState);
      setHasLoggedIn(true);
      setShowSaveLoad({ show: false, mode: 'LOAD' });

      if (rec.addedIds.length > 0) {
          setNotice(`已补齐 ${rec.addedIds.length} 位新增角色档案（老存档里的数值原样保留）。`);
      }
  };

  const handleLogout = () => {
      setShowLogoutConfirm(true);
  };

  const confirmLogout = (saveFirst: boolean) => {
      if (saveFirst) {
          setShowSaveLoad({ show: true, mode: 'SAVE' });
          setShowLogoutConfirm(false);
      } else {
          remindedEvalRef.current.clear();
          setActiveEvaluation(null);
          setHasLoggedIn(false);
          setShowNeuralLinker(false);
          setShowLogoutConfirm(false);
      }
  };

  // --- 世界时钟 Tick：每次游戏内小时变化时运行 ---
  useEffect(() => {
    if (!hasLoggedIn) return;
    setGameState(prev => applyHourTick(prev));
  }, [gameState.currentHour, hasLoggedIn]);

  // --- 任务系统同步：检查限时超期、锁定已完成目标、自动派发满足前置条件的 AUTO 任务 ---
  useEffect(() => {
    if (!hasLoggedIn) return;
    const sync = syncMissionProgressAndAutoTriggers(gameState, getAllMissionsData());
    if (sync.state !== gameState) {
      setGameState(sync.state);
    }
    if (
      sync.expiredNextEventId &&
      !isOverlayOpen({ activeEvent, combatSession, combatView, activeEvaluation })
    ) {
      setActiveEvent(getEventById(sync.expiredNextEventId) ?? null);
    }
  }, [gameState, hasLoggedIn, activeEvent, combatSession, combatView, activeEvaluation]);

  // --- 阈值剧情与周期考核检查：每次状态变化后运行（严格互斥，一次只开一个覆盖层） ---
  useEffect(() => {
      // 判据与行动入口共用 engine/actionGate.ts 的 isOverlayOpen —— 不各写一遍
      if (!hasLoggedIn || isOverlayOpen({ activeEvent, combatSession, combatView, activeEvaluation })) return;
      const pending = getPendingThresholdEvent(gameState);
      if (pending) {
          setActiveEvent(pending);
          return;
      }
      if (playtest) return;
      const due = getDueEvaluation(EVALUATIONS, gameState);
      if (due) {
          const unlockedSet = new Set(
              Object.keys(gameState.characters).filter(id => isCharacterUnlocked(gameState, id as CharacterId)),
          );
          setActiveEvaluation(evaluatePlan(due.plan, due.triggerDay, gameState, unlockedSet));
          return;
      }
      const upcoming = getUpcomingEvaluation(EVALUATIONS, gameState);
      if (upcoming && upcoming.shouldRemind && upcoming.daysUntil > 0) {
          const key = `${upcoming.occurrenceId}@d${gameState.player.day}`;
          if (!remindedEvalRef.current.has(key)) {
              remindedEvalRef.current.add(key);
              setGameState(prev => appendLog(prev, formatReminderMessage(upcoming.plan, upcoming.daysUntil), 'system'));
          }
      }
  }, [gameState, activeEvent, hasLoggedIn, combatSession, combatView, activeEvaluation, playtest]);

  // --- 开战：三种入口共用的唯一出口 ---
  // 抽出来的原因：三个入口（事件选项 / 地点行动 / 进地点随机）之后要干的事完全一样
  // —— 取角色实时档案 → 建快照 → 进战斗。各写一份的话，改映射只改一处，
  // 另外两处就静默失配（本项目在 locationId / cooldownHours 上栽过这种跟头）。
  // 门槛一律交 gateCombat，这里**不重复判断**任何条件。
  const openCombat = (state: GameState, enc: CombatEncounter): boolean => {
      const gate = gateCombat({
          encounter: enc,
          charPollution: state.characters[enc.characterId]?.pollution ?? 0,
          playerSanity: state.player.sanity,
      });
      if (!gate.ok || !gate.encounter) {
          if (gate.reason) setResultLog(COMBAT_BLOCKED_TEXT[gate.reason]);
          return false;
      }
      const target = gate.encounter;
      const char = state.characters[target.characterId];
      // 判空：遭遇的 characterId 是编辑器里手填的，填错 / 角色下线 / 老档缺人时
      // 这里会取到 undefined。不判空就是开战瞬间白屏（TypeError 崩在玩家脸上）。
      if (!char) {
          setResultLog(COMBAT_BLOCKED_TEXT.UNKNOWN_ENCOUNTER);
          return false;
      }
      setCombatSession({
          key: Date.now(),
          enc: target,
          setup: buildCombatSetup({
              encounter: target,
              pollution: char.pollution,
              shielding: char.shielding,
              sanity: state.player.sanity,
          }),
          ctx: buildCombatContext({
              g: COMBAT_GLOBALS,
              tiers: COMBAT_TIERS,
              brutality: char.brutality,
              craving: char.craving,
              empathy: state.player.empathy,
              playerShielding: state.player.shielding,
          }),
          base: state,
      });
      return true;
  };

  // --- 地点移动 ---
  const handleLocationSelect = useCallback((locationId: string) => {
    // 同一道闸（D-04）：移动也是「会开出覆盖层」的入口 —— 移动可能撞见随机战斗、
    // 也可能撞见 ENTER 事件。判据与行动入口、阈值事件三处共用同一份。
    if (!canExecuteAction({ activeEvent, combatSession, combatView, activeEvaluation })) return;
    setGameState(prev => {
        const result = applyTravel(prev, locationId as LocationId);
        // 随机战斗入口（方案 §3.2）：走进地点时掷一次骰。
        // Math.random 只准出现在 UI 层 —— 三个战斗 engine 文件全文静态禁止随机数
        // （门禁在 scripts/verify-combat.mjs），否则断言复现不出同一场战斗。
        const enc = pickEncounterOnEnter({
            encounters: COMBAT_ENCOUNTERS,
            locationId: locationId as LocationId,
            roll: Math.random(),
            pollutionOf: cid => result.state.characters[cid]?.pollution ?? 0,
            playerSanity: result.state.player.sanity,
        });

        // 同时撞见战斗和 ENTER 事件时让战斗优先：两个覆盖层叠在一起的话，
        // 「谁先关、关了回哪」说不清（见上面阈值事件的拦截注释）。
        if (enc) {
            setTimeout(() => openCombat(result.state, enc), 0);
        } else if (result.eventId) {
            setTimeout(() => setActiveEvent(getEventById(result.eventId!) ?? null), 0);
        }
        return result.state;
    });
    // 覆盖层必须在依赖里：写 [] 的话闭包里永远是初值 null，闸永远不开。
  }, [activeEvent, combatSession, combatView, activeEvaluation]);

  // --- 通用数值变更入口（神经链接器等模块使用） ---
  const handleStatChange = useCallback((changes: StatChange[], logText?: string) => {
    setGameState(prev => {
        let next = applyStatChanges(prev, changes);
        if (logText) next = appendLog(next, logText, 'system');
        return next;
    });
  }, []);

  const handleUpdateFlag = useCallback((flag: string, value: boolean) => {
      setGameState(prev => ({
          ...prev,
          flags: {
              ...prev.flags,
              [flag]: value
          }
      }));
  }, []);

  const handleCharacterUpdate = useCallback((charId: CharacterId, updates: Partial<Character>) => {
    setGameState(prev => ({
        ...prev,
        characters: {
            ...prev.characters,
            [charId]: {
                ...prev.characters[charId],
                ...updates
            }
        }
    }));
  }, []);

  // --- 行动执行入口（地点面板 / 宿舍共用） ---
  const handleActionWithState = (action: LocationAction) => {
      // 覆盖层互斥：剧情弹窗 / 战斗覆盖层 / 战斗结算页开着时，一律不执行行动
      // （不结算、不推进时间、不提示 —— 覆盖层是等用户做决断的，底下不该有东西同时发生）。
      // 判据抽在 engine/actionGate.ts：上面阈值事件那个 useEffect 用的是同一份，
      // 两边不各写一遍，就不会出现「一处改了另一处静默失配」。
      if (!canExecuteAction({ activeEvent, combatSession, combatView, activeEvaluation })) return;

      const result = applyLocationAction(gameState, action);
      setGameState(result.state);

      // 常驻战斗入口（方案 §3.1）：行动挂了 startCombatId，玩家点了就打，
      // 不存在「点了没中」。战斗开起来就交给覆盖层，行动的后续事件不再往下走
      // （两个弹窗叠在一起的后果见上面阈值事件的拦截注释）。
      const combatId = combatIdFromAction(action);
      if (combatId) {
          const enc = encounterById(combatId);
          if (!enc) {
              setResultLog(COMBAT_BLOCKED_TEXT.UNKNOWN_ENCOUNTER);
          } else if (openCombat(result.state, enc)) {
              return;
          }
      }

      if (result.eventId) {
          setActiveEvent(getEventById(result.eventId) ?? null);
      }
  };

  // --- 剧情选项结算入口（含事件链 + 任务派发 + 战斗入口） ---
  const handleEventChoice = (choiceIndex: number) => {
      if (!activeEvent) return;
      const result = applyEventChoice(gameState, activeEvent, choiceIndex);
      if (result.acceptMissionId) {
          result.state = acceptMission(result.state, getAllMissionsData(), result.acceptMissionId).state;
      }
      setGameState(result.state);

      // 一次性战斗入口（方案 §3.3）：选项挂了 startCombatId 就试着开战。
      // 门槛与另两种入口共用同一道 gateCombat，这里不重复判断。
      const combatId = result.startCombatId ?? null;
      if (combatId) {
          const enc = encounterById(combatId);
          if (!enc) {
              setResultLog(COMBAT_BLOCKED_TEXT.UNKNOWN_ENCOUNTER);
          } else if (openCombat(result.state, enc)) {
              // 战后的事件链由战斗收益块的 nextEventId 接管，这里不再往下走
              setActiveEvent(null);
              return;
          }
      }

      const nextId = result.nextEventId;
      const next = nextId ? (getEventById(nextId) ?? null) : null;
      // 试玩「重复」模式：选项结算后重新回到同一事件，方便反复读分支
      setActiveEvent(!next && playtest?.repeat ? activeEvent : next);
  };

  // --- 终端手动交付任务并领取奖励 ---
  const handleClaimMission = useCallback((missionId: string) => {
      const res = claimMissionRewards(gameState, getAllMissionsData(), missionId);
      if (!res.claimed) return;
      setGameState(res.state);
      if (res.nextEventId) {
          setShowNeuralLinker(false);
          setActiveEvent(getEventById(res.nextEventId) ?? null);
      }
  }, [gameState]);

  // --- 战斗结束：一次性落账（A′）—— 战斗中只改内存快照，这里是唯一写入点 ---
  const handleCombatFinish = (payload: CombatFinishPayload) => {
      const session = combatSession;
      if (!session) return;

      const res = resolveCombat(payload.cs, session.enc);

      let next = applyCombatResult(session.base, res);
      // 打满 12 回合也只走一次 advanceTime（timeCost 由收益块给，与回合数无关）
      const t = advanceTime(next.player.day, next.currentHour, res.timeCost);
      next = { ...next, currentHour: t.hour, player: { ...next.player, day: t.day } };
      next = appendLog(
          next,
          `【精神域疏导战】${session.enc.title} —— ${combatOutcomeText(res)}（${payload.rounds} 回合）：`
          + `侵蚀度 ${payload.cs.startPollution} → ${res.pollution}，`
          + `理智 ${payload.startSanity} → ${res.playerSanity}。`,
          'system',
      );

      setGameState(next);
      setCombatSession(null);
      setCombatView({
          encounter: session.enc,
          character: next.characters[session.enc.characterId],
          outcome: res.outcome,
          loseReason: res.loseReason,
          rounds: payload.rounds,
          pollutionFrom: payload.cs.startPollution,
          pollutionTo: res.pollution,
          sanityFrom: payload.startSanity,
          sanityTo: res.playerSanity,
          rewards: rewardsFor(session.enc, res.outcome, res.loseReason),
          rolledBack: res.outcome === 'RETREAT',
      });
  };

  // --- 关闭结算面板：回原界面，并按收益块的 nextEventId 决定有没有后续剧情 ---
  const closeCombatResult = () => {
      const view = combatView;
      setCombatView(null);
      const nid = view?.rewards.nextEventId;
      if (nid) setActiveEvent(getEventById(nid) ?? null);
  };

  // --- 签收月度考核评定：写回奖惩/标记/评级，并按需要衔接后续剧情 ---
  const handleConfirmEvaluation = () => {
      if (!activeEvaluation) return;
      const { state: next, nextEventId } = applyEvaluationOutcome(gameState, activeEvaluation);
      setGameState(next);
      setActiveEvaluation(null);
      if (nextEventId) {
          setActiveEvent(getEventById(nextEventId) ?? null);
      }
  };

  const upcomingEvaluation = getUpcomingEvaluation(EVALUATIONS, gameState);
  const missionsData = getAllMissionsData();
  const missionCounts = getTerminalMissionCounts(gameState, missionsData);

  // --- 解锁状态（content/progress.ts 规则驱动） ---
  const lockedCharacterIds = getLockedCharacterIds(gameState);
  const lockedLocations = getLockedLocations(gameState);
  // 地图上的驻留圆点只显示已解锁角色，避免剧透
  const mapVisibleCharacters = Object.fromEntries(
      Object.entries(gameState.characters).filter(([id]) => isCharacterUnlocked(gameState, id as CharacterId))
  ) as Record<CharacterId, Character>;

  // RENDER LOGIN SCREEN IF NOT LOGGED IN
  if (!hasLoggedIn) {
      return (
        <>
            <LoginScreen
                onLogin={handleLogin}
                onOpenLoad={() => setShowSaveLoad({ show: true, mode: 'LOAD' })}
            />
            {showSaveLoad.show && showSaveLoad.mode === 'LOAD' && (
                <SaveLoadModal
                    mode="LOAD"
                    onClose={() => setShowSaveLoad({ ...showSaveLoad, show: false })}
                    onLoad={handleLoadGame}
                />
            )}
        </>
      );
  }

  // --- UI CONTAINER STYLES ---
  const panelBaseClass = isCleanUi
    ? `rounded-none border border-[#475569] bg-[#1e293b] shadow-[0_12px_32px_rgba(2,6,23,0.55)] relative`
    : isRetro
      ? `border ${currentTheme.colors.borderMain} ${currentTheme.colors.bgPanel} shadow-none`
      : `rounded-lg shadow-sm border ${currentTheme.colors.borderMain} ${currentTheme.colors.bgPanel} backdrop-blur-md ring-1 ring-white/5`;

  const topBarClass = isCleanUi
    ? `h-14 bg-[#0f172a] border-b-2 border-[#F59E0B] relative`
    : isRetro
      ? `h-14 bg-[#0f172a] border-b-2 border-[#F59E0B]`
      : `h-14 ${currentTheme.mode === 'dark' ? 'bg-slate-900 border-b border-slate-700' : 'bg-[#0F172A] border-b border-cyan-900/50'}`;

  return (
    // MAIN BACKGROUND: DYNAMIC THEME
    <div className={`h-screen w-screen ${currentTheme.colors.bgMain} ${currentTheme.colors.textMain} overflow-hidden font-sans select-none flex flex-col relative ${isCleanUi ? 'hud-grid-bg' : 'animate-in fade-in duration-700 bg-tech-grid transition-colors duration-500'}`}>

       {/* 试玩模式指示器（来自可视化开发编辑器的「▶ 试玩这条」） */}
       {playtest && (
           <div className="fixed bottom-4 left-4 z-[140] flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-600 text-white text-[11px] font-bold shadow-lg border border-indigo-400">
               <span>试玩模式</span>
               <span className="opacity-70 font-mono">{playtest.eventId}</span>
               <button onClick={() => setPlaytest(p => (p ? { ...p, repeat: !p.repeat } : p))}
                   className="px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 transition-colors">
                   {playtest.repeat ? '重复：开' : '重复：关'}
               </button>
               <button onClick={() => { resetAllEvents(); resetAllMissions(); setPlaytest(null); }}
                   className="px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 transition-colors">
                   继续正常游玩
               </button>
           </div>
       )}

       {/* Top Bar */}
       {isCleanUi ? (
         <header className={`${topBarClass} flex items-center justify-between px-2.5 sm:px-4 lg:px-5 gap-2 shrink-0 z-50`}>
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#F59E0B]/70 via-[#22d3ee]/35 to-transparent" />
            <div className="flex items-center gap-2 sm:gap-3 shrink-0 md:min-w-0">
               <button
                  onClick={() => setShowMobileStats(true)}
                  className="lg:hidden p-1.5 text-[#F59E0B] hover:text-white hover:bg-[#1e293b] border border-transparent hover:border-[#475569] transition-colors shrink-0"
                  title="个人状态"
               >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" /></svg>
               </button>

               <h1 className="font-bold text-sm sm:text-base tracking-wider text-[#F8FAFC] whitespace-nowrap shrink-0 flex items-center gap-2">
                  <TowerCrestIcon className="w-4 h-4 text-[#F59E0B] drop-shadow-[0_0_6px_rgba(245,158,11,0.55)] shrink-0 hidden sm:block" />
                  <span>白塔誓约</span>
               </h1>

               <div className="hidden md:flex items-center gap-2 text-xs text-[#94A3B8] tabular-nums truncate border-l border-[#334155] pl-3 font-mono">
                  <span className="text-[#F8FAFC] font-bold">第 {gameState.player.day} 天</span>
                  <span className="text-[#475569]">/</span>
                  <span className="text-[#CBD5E1]">{formatTimeStr(gameState.currentHour)}</span>
                  <span className="text-[#475569]">/</span>
                  <span className={
                    gameState.weather === WeatherType.SUNNY ? 'text-[#F59E0B]'
                    : gameState.weather === WeatherType.RAINY ? 'text-[#22d3ee]'
                    : gameState.weather === WeatherType.FOGGY ? 'text-slate-300'
                    : 'text-rose-400'
                  }>{WEATHER_LABELS[gameState.weather]}</span>
                  <span className="text-[#475569]">/</span>
                  <span className="text-[#22d3ee] font-semibold truncate">{getCurrentPlaceLabel(gameState.currentScreen, gameState.currentLocationId, LOCATIONS)}</span>
               </div>

               {missionCounts.claimableCount > 0 ? (
                   <button
                       type="button"
                       onClick={() => openLinker('TOWER_PROTOCOL')}
                       className="hidden xl:inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-400/70 font-bold font-mono shrink-0 hover:bg-emerald-500/30 transition-colors"
                   >
                       <span className="w-1.5 h-1.5 rotate-45 bg-emerald-400 animate-pulse" />
                       可交付 {missionCounts.claimableCount}
                   </button>
               ) : missionCounts.activeCount > 0 ? (
                   <button
                       type="button"
                       onClick={() => openLinker('TOWER_PROTOCOL')}
                       className="hidden xl:inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/60 font-bold font-mono shrink-0 hover:bg-[#F59E0B]/25 transition-colors"
                   >
                       <span className="w-1.5 h-1.5 rotate-45 bg-[#F59E0B]" />
                       进行中 {missionCounts.activeCount}
                   </button>
               ) : null}
            </div>

            <nav className="flex items-center gap-1 sm:gap-1.5 min-w-0 overflow-x-auto no-scrollbar">
               <button
                  onClick={() => setShowSaveLoad({ show: true, mode: 'SAVE' })}
                  className="px-2 py-1 sm:px-2.5 sm:py-1.5 text-[11px] sm:text-xs font-bold text-[#CBD5E1] hover:text-[#F59E0B] hover:bg-[#1e293b] border border-transparent hover:border-[#475569] transition-colors whitespace-nowrap shrink-0"
               >
                  存档
               </button>
               <button
                  onClick={() => setShowSaveLoad({ show: true, mode: 'LOAD' })}
                  className="px-2 py-1 sm:px-2.5 sm:py-1.5 text-[11px] sm:text-xs font-bold text-[#CBD5E1] hover:text-[#F59E0B] hover:bg-[#1e293b] border border-transparent hover:border-[#475569] transition-colors whitespace-nowrap shrink-0"
               >
                  读档
               </button>
               <button
                  onClick={() => openLinker('DATABASE')}
                  className="px-2 py-1 sm:px-2.5 sm:py-1.5 text-[11px] sm:text-xs font-bold text-[#F59E0B] hover:text-[#FCD34D] hover:bg-[#F59E0B]/15 border border-transparent hover:border-[#F59E0B]/50 transition-colors whitespace-nowrap shrink-0"
               >
                  档案
               </button>
               <button
                  onClick={() => openLinker('MENTAL_SYNC')}
                  className={`relative px-2 py-1 sm:px-2.5 sm:py-1.5 text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap shrink-0 border ${
                    gameState.hasUnreadMail
                      ? 'text-violet-200 bg-violet-500/20 border-violet-400/60 hover:bg-violet-500/30'
                      : 'text-[#22d3ee] hover:text-cyan-200 hover:bg-[#22d3ee]/15 border-transparent hover:border-[#22d3ee]/50'
                  }`}
               >
                  通讯
                  {gameState.hasUnreadMail && (
                    <span className="ml-1 inline-block w-1.5 h-1.5 rotate-45 bg-rose-400 align-middle" />
                  )}
               </button>
               <button
                  onClick={() => openLinker('TOWER_PROTOCOL')}
                  className={`relative px-2 py-1 sm:px-2.5 sm:py-1.5 text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap shrink-0 border ${
                    missionCounts.claimableCount > 0
                      ? 'text-emerald-200 bg-emerald-500/20 border-emerald-400/60 hover:bg-emerald-500/30'
                      : 'text-emerald-300 hover:text-emerald-200 hover:bg-emerald-500/15 border-transparent hover:border-emerald-400/50'
                  }`}
               >
                  终端
                  {(missionCounts.claimableCount > 0 || missionCounts.unreadCount > 0) && (
                    <span
                      className={`ml-1 inline-block w-1.5 h-1.5 rotate-45 align-middle ${
                        missionCounts.claimableCount > 0 ? 'bg-emerald-400 animate-pulse' : 'bg-[#F59E0B]'
                      }`}
                    />
                  )}
               </button>
               <button
                  onClick={() => setShowAppearance(true)}
                  className="px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-bold text-[#0f172a] bg-[#F59E0B] hover:bg-[#D97706] border border-[#FBBF24] transition-colors whitespace-nowrap shrink-0"
               >
                  外观
               </button>
            </nav>
         </header>
       ) : (
         <div className={`${topBarClass} flex items-center justify-between px-6 shrink-0 z-50 shadow-md backdrop-blur-md transition-colors duration-500`}>
            <div className="flex items-center gap-4">
               {/* Mobile: Toggle Stats Drawer */}
               <button
                  onClick={() => setShowMobileStats(true)}
                  className="lg:hidden p-1.5 text-slate-400 hover:text-cyan-400 hover:bg-slate-800 rounded transition-colors"
                  title="个人信息"
               >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" /></svg>
               </button>

               <div className="flex flex-col">
                   <h1 className={`font-serif font-bold text-lg tracking-widest leading-none flex items-center gap-2 ${isRetro ? 'text-white font-mono uppercase' : 'text-slate-100'}`}>
                       <span className={`w-2 h-2 ${isRetro ? 'bg-[#F59E0B] rounded-none rotate-45' : `${currentTheme.colors.accentBg} rounded-full`} shadow-[0_0_8px_currentColor] animate-pulse`}></span>
                       {isRetro ? 'WHITE_TOWER_OS' : 'WHITE TOWER'}
                   </h1>
                   <span className={`text-[10px] ${currentTheme.colors.accentColor} font-mono tracking-widest uppercase opacity-70`}>Central Neural Command</span>
               </div>

               {missionCounts.claimableCount > 0 ? (
                   <button
                       type="button"
                       onClick={() => openLinker('TOWER_PROTOCOL')}
                       className={`hidden sm:flex items-center gap-2 text-[10px] px-3 py-1 font-bold shadow-sm ml-4 font-mono ${isRetro ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-400 rounded-none' : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 rounded-sm'}`}
                   >
                       <span className={`w-1.5 h-1.5 ${isRetro ? 'bg-emerald-400 rounded-none' : 'bg-emerald-400 rounded-full animate-pulse'}`}></span>
                       可交付 {missionCounts.claimableCount}
                   </button>
               ) : missionCounts.activeCount > 0 ? (
                   <button
                       type="button"
                       onClick={() => openLinker('TOWER_PROTOCOL')}
                       className={`hidden sm:flex items-center gap-2 text-[10px] px-3 py-1 font-bold shadow-sm ml-4 font-mono ${isRetro ? 'bg-[#F59E0B]/20 text-[#F59E0B] border border-[#F59E0B] rounded-none' : 'bg-amber-500/10 text-amber-400 border border-amber-500/30 rounded-sm'}`}
                   >
                       <span className={`w-1.5 h-1.5 ${isRetro ? 'bg-[#F59E0B] rounded-none' : 'bg-amber-400 rounded-full'}`}></span>
                       进行中 {missionCounts.activeCount}
                   </button>
               ) : null}
            </div>

            <div className="flex items-center gap-4">
               {/* Theme Toggle Button */}
               <button
                  onClick={() => setShowAppearance(true)}
                  className={`p-2 rounded-full transition-all text-slate-400 hover:text-white hover:bg-white/10`}
                  title="外观设置"
               >
                   <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" /></svg>
               </button>

               <button
                  onClick={() => openLinker('TOWER_PROTOCOL')}
                  className={`relative p-2 rounded-full hover:bg-white/10 transition-all ${(gameState.hasUnreadMail || missionCounts.claimableCount > 0 || missionCounts.unreadCount > 0) ? 'text-cyan-400 bg-cyan-900/30 ring-1 ring-cyan-500/50' : `text-slate-400 hover:${currentTheme.colors.accentColor}`}`}
                  title="神经链接器"
               >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                  {(gameState.hasUnreadMail || missionCounts.claimableCount > 0 || missionCounts.unreadCount > 0) && (
                    <span className={`absolute top-1 right-1 w-2 h-2 border border-[#0F172A] rounded-full animate-bounce ${missionCounts.claimableCount > 0 ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]' : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]'}`} />
                  )}
               </button>
               <div className="h-6 w-px bg-slate-700 mx-1 hidden sm:block"></div>
               <div className="text-right hidden sm:block">
                   <div className={`text-xs font-bold ${isRetro ? 'text-[#F59E0B] font-mono' : 'text-slate-200'}`}>{gameState.player.name}</div>
                   <div className={`text-[10px] ${currentTheme.colors.accentColor} font-mono`}>ID: 9527-A</div>
               </div>
            </div>
         </div>
       )}

       {/* Main Content */}
       <div className={`flex-1 flex overflow-hidden relative z-10 ${isCleanUi ? 'p-3 lg:p-4 gap-3 lg:gap-4' : 'p-3 lg:p-6 gap-3 lg:gap-6'}`}>

          {/* Column 1: Stats - Themed */}
          <div
            className={`hidden lg:flex shrink-0 flex-col z-20 overflow-hidden relative ${isCleanUi ? 'w-[276px]' : 'w-72 transition-colors duration-500'} ${panelBaseClass}`}
            style={isRetro ? { clipPath: 'polygon(20px 0, 100% 0, 100% 100%, 0 100%, 0 20px)' } : {}}
          >
              {isCleanUi && <TacticalCorners tone="amber" />}
              {isRetro && <RetroCornerDecors />}
              <StatsPanel
                player={gameState.player}
                currentHour={gameState.currentHour}
                weather={gameState.weather}
                onLogout={handleLogout}
                upcomingEvaluation={upcomingEvaluation}
              />
          </div>

          {/* Mobile Stats Drawer */}
          {showMobileStats && (
            <div className="fixed inset-0 z-[100] flex lg:hidden">
                <div
                    className="absolute inset-0 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
                    onClick={() => setShowMobileStats(false)}
                />
                <div className={`w-[85%] max-w-[320px] ${isCleanUi ? 'bg-[#1e293b] border-r-2 border-[#F59E0B]' : `${currentTheme.colors.bgPanel} border-r ${currentTheme.colors.borderMain}`} h-full relative z-10 shadow-2xl animate-in slide-in-from-left duration-300 flex flex-col`}>
                     <div className={`h-14 flex items-center justify-between px-4 border-b shrink-0 ${isCleanUi ? 'border-[#334155] bg-[#0f172a]' : currentTheme.colors.borderMain}`}>
                        <div className="flex items-center gap-2">
                             <span className={`w-1.5 h-5 ${isCleanUi ? 'bg-[#F59E0B] shadow-[0_0_8px_rgba(245,158,11,0.55)]' : `${currentTheme.colors.accentBg} rounded-sm`}`}></span>
                             <h2 className={`font-bold ${isCleanUi ? 'text-sm text-[#F8FAFC]' : `font-serif font-bold ${currentTheme.colors.textMain}`}`}>{isCleanUi ? '个人状态' : '个人终端'}</h2>
                        </div>
                        <button
                            onClick={() => setShowMobileStats(false)}
                            className={`p-2 ${currentTheme.colors.textMuted} hover:${currentTheme.colors.textMain} ${currentTheme.colors.bgPanelDim} ${isCleanUi ? 'border border-[#475569] hover:border-[#F59E0B]' : 'rounded-full'} transition-colors`}
                        >
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                        </button>
                     </div>

                     <div className="flex-1 overflow-hidden">
                        <StatsPanel
                            player={gameState.player}
                            currentHour={gameState.currentHour}
                            weather={gameState.weather}
                            onLogout={handleLogout}
                            upcomingEvaluation={upcomingEvaluation}
                        />
                     </div>
                </div>
            </div>
          )}

          {/* DORM MODE: Soft Warmth within the Tech Frame */}
          {gameState.currentScreen === 'DORM' ? (
              <div
                className={`flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0 border relative ${isCleanUi ? 'bg-[#1e293b] border-[#475569] rounded-none shadow-[0_12px_32px_rgba(2,6,23,0.55)]' : `bg-[#FDFBF7] shadow-lg ${currentTheme.colors.borderMain} ${isRetro ? 'rounded-none' : 'rounded-lg'}`}`}
                style={isRetro ? { clipPath: 'polygon(0 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%)' } : {}}
              >
                {isCleanUi && <TacticalCorners tone="amber" />}
                {isRetro && <RetroCornerDecors />}
                {/* Stage */}
                <div className={`flex-1 relative flex flex-col min-h-0 z-10 overflow-hidden order-1 ${columnOrder === 'LOG_CENTER' ? 'lg:order-2' : 'lg:order-1 border-r'} ${currentTheme.colors.borderMain}`}>
                     <DormPage
                        gameState={gameState}
                        onAction={handleActionWithState}
                        onLeave={() => setGameState(prev => ({ ...prev, currentScreen: 'MAP', currentLocationId: null }))}
                        onPlayerMove={(pos) => setGameState(prev => ({ ...prev, playerPosition: pos }))}
                        onNpcMove={(pos) => setGameState(prev => ({ ...prev, npcPosition: pos }))}
                        onNpcInteract={(id) => {}}
                        onUpdateFurniture={(f) => setGameState(prev => ({ ...prev, furniture: f }))}
                        onAddLog={(text) => handleStatChange([], text)}
                     />
                </div>
                {/* Game Log */}
                <div className={`w-full h-48 lg:h-auto shrink-0 border-t lg:border-t-0 ${currentTheme.colors.borderMain} ${currentTheme.colors.bgPanel} flex flex-col z-20 order-2 ${columnOrder === 'LOG_CENTER' ? 'lg:flex-1 lg:order-1 lg:border-r' : 'lg:w-[320px] lg:order-2'}`}>
                     <GameLog logs={gameState.logHistory} />
                </div>
              </div>
          ) : (
              /* STANDARD MODE */
              <div className={`flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0 ${isCleanUi ? 'gap-3 lg:gap-4' : 'gap-3 lg:gap-6'}`}>

                {/* Log Area */}
                <div className={`flex-1 min-w-0 relative flex flex-col order-1 min-h-0 ${columnOrder === 'LOG_CENTER' ? 'lg:order-1' : 'lg:order-2'}`}>
                    <div
                        className={`flex-1 h-full overflow-hidden relative z-10 ${panelBaseClass}`}
                        style={isRetro ? { clipPath: 'polygon(0 0, 100% 0, 100% 100%, 20px 100%, 0 calc(100% - 20px))' } : {}}
                    >
                        {isCleanUi && <TacticalCorners tone="amber" />}
                        {isRetro && <RetroCornerDecors />}
                        <GameLog logs={gameState.logHistory} />
                    </div>
                </div>

                {/* Map/Location Panel Area */}
                <div
                    className={`w-full h-[50%] lg:h-auto shrink-0 ${panelBaseClass} relative flex flex-col min-h-0 z-20 order-2 overflow-hidden ${columnOrder === 'LOG_CENTER' ? 'lg:order-2 lg:w-[400px] xl:w-[440px]' : 'lg:order-1 lg:w-[480px]'}`}
                    style={isRetro ? { clipPath: 'polygon(0 0, calc(100% - 20px) 0, 100% 20px, 100% 100%, 20px 100%, 0 calc(100% - 20px))' } : {}}
                >
                    {isCleanUi && <TacticalCorners tone="amber" />}
                    {isRetro && <RetroCornerDecors />}
                    {gameState.currentScreen === 'MAP' && (
                        <div className="flex-1 flex flex-col min-h-0">
                            <MapScreen
                                locations={LOCATIONS}
                                onLocationSelect={handleLocationSelect}
                                currentHour={gameState.currentHour}
                                weather={gameState.weather}
                                characters={mapVisibleCharacters}
                                lockedLocations={lockedLocations}
                            />
                        </div>
                    )}

                    {gameState.currentScreen === 'LOCATION' && gameState.currentLocationId && (
                        <div className="flex-1 flex flex-col min-h-0">
                            <LocationPanel
                                location={LOCATIONS.find(l => l.id === gameState.currentLocationId)!}
                                characters={gameState.characters}
                                player={gameState.player}
                                gameState={gameState}
                                onAction={handleActionWithState}
                                onLeave={() => setGameState(prev => ({ ...prev, currentScreen: 'MAP', currentLocationId: null }))}
                                weather={gameState.weather}
                            />
                        </div>
                    )}
                </div>
              </div>
          )}
       </div>

       {/* Overlays */}
       {showNeuralLinker && (
          <NeuralLinker
             characters={gameState.characters}
             player={gameState.player}
             onClose={() => setShowNeuralLinker(false)}
             onStatChange={handleStatChange}
             onCharacterUpdate={handleCharacterUpdate}
             onSendMessage={(cid, pMsg, cResp, next, changes) => {
                 const newMsgId = Date.now().toString();
                 const pEntry = { id: newMsgId + '_p', sender: 'PLAYER' as const, text: pMsg, timestamp: formatTimeStr(gameState.currentHour) };
                 const cEntry = { id: newMsgId + '_c', sender: cid, text: cResp, timestamp: formatTimeStr(gameState.currentHour) };

                 setGameState(prev => ({
                     ...prev,
                     conversations: {
                         ...prev.conversations,
                         [cid]: [...(prev.conversations[cid] || []), pEntry, cEntry]
                     },
                     chatStates: {
                         ...prev.chatStates,
                         [cid]: next
                     }
                 }));
                 handleStatChange(changes);
             }}
             conversations={gameState.conversations}
             chatStates={gameState.chatStates}
             activeMissionId={gameState.activeMissionId}
             gameState={gameState}
             missionsData={missionsData}
             missionCounts={missionCounts}
             onClaimMission={handleClaimMission}
             onMarkMissionsRead={() => setGameState(prev => markMissionsRead(prev))}
             onAcceptMission={(mid) => setGameState(prev => acceptMission(prev, getAllMissionsData(), mid).state)}
             onUpdateFlag={handleUpdateFlag}
             flags={gameState.flags}
             lockedIds={lockedCharacterIds}
             onOpenSaveLoad={(mode) => setShowSaveLoad({ show: true, mode })}
             initialModule={linkerModule}
          />
       )}

       {showSaveLoad.show && (
           <SaveLoadModal
                mode={showSaveLoad.mode}
                currentGameState={gameState}
                onClose={() => setShowSaveLoad({ ...showSaveLoad, show: false })}
                onLoad={handleLoadGame}
           />
       )}

       {showAppearance && (
           <AppearanceModal onClose={() => setShowAppearance(false)} />
       )}

       {showLogoutConfirm && (
           <div className="fixed inset-0 z-[200] flex items-center justify-center bg-[#0f172a]/85 backdrop-blur-sm animate-in fade-in duration-200 p-4">
               <div className={`relative border p-6 max-w-sm w-full text-center shadow-2xl ${isCleanUi ? 'bg-[#1e293b] border-2 border-[#F59E0B]/80 rounded-none text-[#F1F5F9]' : `${currentTheme.colors.borderMain} ${currentTheme.colors.bgPanel} rounded-xl`}`}>
                   {isCleanUi && <TacticalCorners tone="amber" />}
                   <h3 className={`font-bold text-lg mb-2 ${isCleanUi ? 'text-[#F59E0B]' : 'text-rose-300'}`}>确认退出登录？</h3>
                   <p className={`${currentTheme.colors.textMuted} text-sm mb-6`}>未保存的进度将会丢失，建议在登出前保存当前进度。</p>
                   <div className="flex flex-col gap-2.5">
                       <button onClick={() => confirmLogout(true)} className={`w-full py-2.5 font-semibold text-sm transition-colors ${isCleanUi ? 'rounded-none bg-[#F59E0B] text-[#0f172a] hover:bg-[#D97706] font-bold' : `rounded-md ${currentTheme.colors.buttonPrimary}`}`}>
                           保存当前进度
                       </button>
                       <button onClick={() => confirmLogout(false)} className={`w-full py-2.5 border font-semibold text-sm transition-colors ${isCleanUi ? 'rounded-none bg-[#0f172a] border-rose-500/60 text-rose-300 hover:bg-rose-950/60' : `rounded-md ${currentTheme.colors.bgPanelDim} border-red-500/50 text-red-500 hover:bg-red-500/10`}`}>
                           直接退出（不保存）
                       </button>
                       <button onClick={() => setShowLogoutConfirm(false)} className={`${currentTheme.colors.textMuted} text-xs hover:text-[#f8fafc] mt-1`}>
                           取消
                       </button>
                   </div>
               </div>
           </div>
       )}

       {activeEvent && (
          <EventModal
             event={activeEvent}
             character={gameState.characters[activeEvent.characterId]}
             onChoice={handleEventChoice}
          />
       )}

       {activeEvaluation && (
          <EvaluationModal
             report={activeEvaluation}
             characters={gameState.characters}
             onConfirm={handleConfirmEvaluation}
          />
       )}

       {combatSession && (
          <CombatOverlay
             key={combatSession.key}
             encounter={combatSession.enc}
             character={gameState.characters[combatSession.enc.characterId]}
             setup={combatSession.setup}
             ctx={combatSession.ctx}
             onFinish={handleCombatFinish}
          />
       )}

       {combatView && (
          <CombatResultModal view={combatView} onClose={closeCombatResult} />
       )}

       {resultLog && (
           <ResultModal log={resultLog} onClose={() => setResultLog(null)} />
       )}

       {notice && (
           <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-[300] max-w-md px-4 py-2.5 text-xs font-bold shadow-lg animate-in slide-in-from-top-2 fade-in text-center pointer-events-none ${
             isCleanUi
               ? 'rounded-none bg-[#0f172a] border border-[#F59E0B] text-[#F59E0B]'
               : 'rounded-lg bg-emerald-50 dark:bg-emerald-950 border border-emerald-300 text-emerald-800'
           }`}>
               {notice}
           </div>
       )}
    </div>
  );
};

export default function App() {
    return (
        <ThemeProvider>
            <AppContent />
        </ThemeProvider>
    )
}
