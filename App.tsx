
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  GameState, Character, CharacterId, LocationId,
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
import {
    PlaytestPayload, PlaytestPatch, applyPlaytestPatch, isPlaytestPayload,
    readPlaytestPayload, PLAYTEST_MESSAGE_TYPE,
} from './playtestBoot';

// --- APPEARANCE MODAL COMPONENT ---
const AppearanceModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
    const { currentTheme, setTheme, availableThemes } = useTheme();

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

  // Login State
  const [hasLoggedIn, setHasLoggedIn] = useState(false);

  // Save/Load Modal State
  const [showSaveLoad, setShowSaveLoad] = useState<{show: boolean, mode: 'SAVE' | 'LOAD'}>({ show: false, mode: 'SAVE' });
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  // Appearance Settings Modal
  const [showAppearance, setShowAppearance] = useState(false);

  const [gameState, setGameState] = useState<GameState>(INITIAL_GAME_STATE);

  const [showNeuralLinker, setShowNeuralLinker] = useState(false);
  const [showMobileStats, setShowMobileStats] = useState(false);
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

  // --- 剧情选项结算入口（含事件链 + 战斗入口） ---
  const handleEventChoice = (choiceIndex: number) => {
      if (!activeEvent) return;
      const result = applyEventChoice(gameState, activeEvent, choiceIndex);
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
  const panelBaseClass = isRetro
    ? `border ${currentTheme.colors.borderMain} ${currentTheme.colors.bgPanel} shadow-none`
    : `rounded-lg shadow-sm border ${currentTheme.colors.borderMain} ${currentTheme.colors.bgPanel} backdrop-blur-md ring-1 ring-white/5`;

  const topBarClass = isRetro
    ? `h-14 bg-[#0f172a] border-b-2 border-[#F59E0B]`
    : `h-14 ${currentTheme.mode === 'dark' ? 'bg-slate-900 border-b border-slate-700' : 'bg-[#0F172A] border-b border-cyan-900/50'}`;

  return (
    // MAIN BACKGROUND: DYNAMIC THEME
    <div className={`h-screen w-screen ${currentTheme.colors.bgMain} ${currentTheme.colors.textMain} overflow-hidden font-sans select-none flex flex-col animate-in fade-in duration-700 relative bg-tech-grid transition-colors duration-500`}>

       {/* 试玩模式指示器（来自可视化开发编辑器的「▶ 试玩这条」） */}
       {playtest && (
           <div className="fixed bottom-4 left-4 z-[140] flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-600 text-white text-[11px] font-bold shadow-lg border border-indigo-400">
               <span>试玩模式</span>
               <span className="opacity-70 font-mono">{playtest.eventId}</span>
               <button onClick={() => setPlaytest(p => (p ? { ...p, repeat: !p.repeat } : p))}
                   className="px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 transition-colors">
                   {playtest.repeat ? '重复：开' : '重复：关'}
               </button>
               <button onClick={() => { resetAllEvents(); setPlaytest(null); }}
                   className="px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 transition-colors">
                   继续正常游玩
               </button>
           </div>
       )}

       {/* Top Bar */}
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

             {gameState.activeMissionId && (
                 <div className={`hidden sm:flex items-center gap-2 text-[10px] px-3 py-1 font-bold shadow-sm animate-pulse ml-4 font-mono ${isRetro ? 'bg-[#F59E0B]/20 text-[#F59E0B] border border-[#F59E0B] rounded-none' : 'bg-amber-500/10 text-amber-400 border border-amber-500/30 rounded-sm'}`}>
                     <span className={`w-1.5 h-1.5 ${isRetro ? 'bg-[#F59E0B] rounded-none' : 'bg-amber-400 rounded-full'}`}></span>
                     MISSION_ACTIVE
                 </div>
             )}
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
                onClick={() => setShowNeuralLinker(true)}
                className={`relative p-2 rounded-full hover:bg-white/10 transition-all ${gameState.hasUnreadMail ? 'text-cyan-400 bg-cyan-900/30 ring-1 ring-cyan-500/50' : `text-slate-400 hover:${currentTheme.colors.accentColor}`}`}
                title="神经链接器"
             >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                {gameState.hasUnreadMail && <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 border border-[#0F172A] rounded-full animate-bounce shadow-[0_0_8px_rgba(239,68,68,0.8)]" />}
             </button>
             <div className="h-6 w-px bg-slate-700 mx-1 hidden sm:block"></div>
             <div className="text-right hidden sm:block">
                 <div className={`text-xs font-bold ${isRetro ? 'text-[#F59E0B] font-mono' : 'text-slate-200'}`}>{gameState.player.name}</div>
                 <div className={`text-[10px] ${currentTheme.colors.accentColor} font-mono`}>ID: 9527-A</div>
             </div>
          </div>
       </div>

       {/* Main Content */}
       <div className="flex-1 flex overflow-hidden relative z-10 p-3 lg:p-6 gap-3 lg:gap-6">

          {/* Column 1: Stats - Themed */}
          <div
            className={`hidden lg:flex w-72 shrink-0 flex-col z-20 overflow-hidden transition-colors duration-500 relative ${panelBaseClass}`}
            style={isRetro ? { clipPath: 'polygon(20px 0, 100% 0, 100% 100%, 0 100%, 0 20px)' } : {}}
          >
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
                    className="absolute inset-0 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200"
                    onClick={() => setShowMobileStats(false)}
                />
                <div className={`w-[85%] max-w-[320px] ${currentTheme.colors.bgPanel} h-full relative z-10 shadow-2xl animate-in slide-in-from-left duration-300 flex flex-col border-r ${currentTheme.colors.borderMain}`}>
                     <div className={`h-14 flex items-center justify-between px-4 border-b ${currentTheme.colors.borderMain} shrink-0`}>
                        <div className="flex items-center gap-2">
                             <span className={`w-1.5 h-6 ${currentTheme.colors.accentBg} rounded-sm`}></span>
                             <h2 className={`font-serif font-bold ${currentTheme.colors.textMain}`}>个人终端</h2>
                        </div>
                        <button
                            onClick={() => setShowMobileStats(false)}
                            className={`p-2 ${currentTheme.colors.textMuted} hover:${currentTheme.colors.textMain} ${currentTheme.colors.bgPanelDim} rounded-full transition-colors`}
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
                className={`flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0 bg-[#FDFBF7] shadow-lg border relative ${currentTheme.colors.borderMain} ${isRetro ? 'rounded-none' : 'rounded-lg'}`}
                style={isRetro ? { clipPath: 'polygon(0 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%)' } : {}}
              >
                {isRetro && <RetroCornerDecors />}
                {/* Center: Stage */}
                <div className={`flex-1 relative flex flex-col min-h-0 z-10 overflow-hidden order-1 lg:order-1 border-r ${currentTheme.colors.borderMain}`}>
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
                {/* Right/Bottom: Game Log */}
                <div className={`w-full h-48 lg:h-auto lg:w-[320px] shrink-0 border-t lg:border-t-0 ${currentTheme.colors.borderMain} ${currentTheme.colors.bgPanel} flex flex-col z-20 order-2 lg:order-2`}>
                     <GameLog logs={gameState.logHistory} />
                </div>
              </div>
          ) : (
              /* STANDARD MODE */
              <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0 gap-3 lg:gap-6">

                {/* Log Area */}
                <div className="flex-1 min-w-0 relative flex flex-col order-1 lg:order-2 min-h-0">
                    <div
                        className={`flex-1 h-full overflow-hidden relative z-10 ${panelBaseClass}`}
                        style={isRetro ? { clipPath: 'polygon(0 0, 100% 0, 100% 100%, 20px 100%, 0 calc(100% - 20px))' } : {}}
                    >
                        {isRetro && <RetroCornerDecors />}
                        <GameLog logs={gameState.logHistory} />
                    </div>
                </div>

                {/* Map/Location Panel Area */}
                <div
                    className={`w-full h-[50%] lg:h-auto lg:w-[480px] shrink-0 ${panelBaseClass} relative flex flex-col min-h-0 z-20 order-2 lg:order-1 overflow-hidden`}
                    style={isRetro ? { clipPath: 'polygon(0 0, calc(100% - 20px) 0, 100% 20px, 100% 100%, 20px 100%, 0 calc(100% - 20px))' } : {}}
                >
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
             onAcceptMission={(mid) => setGameState(prev => ({ ...prev, activeMissionId: mid }))}
             onUpdateFlag={handleUpdateFlag}
             flags={gameState.flags}
             lockedIds={lockedCharacterIds}
             onOpenSaveLoad={(mode) => setShowSaveLoad({ show: true, mode })}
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
           <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/80 backdrop-blur-sm animate-in fade-in duration-200">
               <div className={`border ${currentTheme.colors.borderMain} ${currentTheme.colors.bgPanel} p-6 rounded-xl max-w-sm w-full text-center shadow-2xl`}>
                   <h3 className="text-red-500 font-bold text-lg mb-2">确认断开连接?</h3>
                   <p className={`${currentTheme.colors.textMuted} text-sm mb-6`}>未保存的进度将会丢失。建议在登出前保存当前记忆数据。</p>
                   <div className="flex flex-col gap-3">
                       <button onClick={() => confirmLogout(true)} className={`w-full py-3 ${currentTheme.colors.buttonPrimary} rounded transition-colors`}>
                           保存当前进度
                       </button>
                       <button onClick={() => confirmLogout(false)} className={`w-full py-2 ${currentTheme.colors.bgPanelDim} border-red-500/50 text-red-500 font-bold rounded hover:bg-red-500/10 transition-colors border`}>
                           直接登出 (不保存)
                       </button>
                       <button onClick={() => setShowLogoutConfirm(false)} className={`${currentTheme.colors.textMuted} text-xs hover:${currentTheme.colors.textMain} mt-2`}>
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
           <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[300] max-w-md px-4 py-2.5 rounded-lg
               bg-emerald-50 dark:bg-emerald-950 border border-emerald-300 text-emerald-800 text-xs font-bold shadow-lg
               animate-in slide-in-from-top-2 fade-in text-center pointer-events-none">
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
