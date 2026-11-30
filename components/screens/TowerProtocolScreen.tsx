import React, { useMemo, useState } from 'react';
import {
  CharacterId,
  GameState,
  MissionCategory,
  MissionDefinition,
  MissionRecord,
  MissionsData,
  PlayerStats,
  StatChange,
} from '../../types';
import { useTheme } from '../../contexts/ThemeContext';
import { clampMeterPercent, getPlayerVitalSpecs, isCleanUiTheme } from '../../engine/uiTheme';
import {
  getMissionProgressSummary,
  getMissionRemainingDays,
  isMissionReadyToClaim,
  MissionObjectiveProgress,
} from '../../engine/missions';
import { statLabelOf } from '../../content/labels';
import { RichText } from '../RichText';
import { TacticalSectionDivider } from '../TacticalFrame';

interface TowerProtocolScreenProps {
  player: PlayerStats;
  gameState: GameState;
  missionsData: MissionsData;
  activeMissionId: string | null;
  onAcceptMission: (missionId: string) => void;
  onClaimMission: (missionId: string) => void;
  onOpenSaveLoad?: (mode: 'SAVE' | 'LOAD') => void;
}

type MissionTab = 'ACTIVE' | 'CLAIMED' | 'EXPIRED';

const CATEGORY_LABELS: Record<MissionCategory, string> = {
  MAIN: '主线',
  CHARACTER: '角色',
  SIDE: '支线',
};

interface EnrichedMission {
  def: MissionDefinition;
  rec: MissionRecord;
  progress: MissionObjectiveProgress[];
  ready: boolean;
  remainingDays: number | null;
}

const formatDeadlineText = (
  def: MissionDefinition,
  rec: MissionRecord,
  currentDay: number,
): string => {
  if (rec.status === 'CLAIMED') {
    return `第 ${rec.claimedDay ?? currentDay} 天已完成`;
  }
  if (rec.status === 'EXPIRED') {
    return `第 ${rec.expiredDay ?? currentDay} 天已超期`;
  }
  if (rec.deadlineDay === undefined || def.deadline.mode === 'NONE') {
    return '不限时';
  }
  const rem = getMissionRemainingDays(rec, currentDay);
  if (rem === null) return '不限时';
  if (rem < 0) return '已超期';
  if (rem === 0) return `今日截止（第 ${rec.deadlineDay} 天）`;
  return `还剩 ${rem} 天（第 ${rec.deadlineDay} 天截止）`;
};

const formatRewardChange = (c: StatChange, gameState: GameState): string => {
  const label = statLabelOf(c.target, c.stat);
  const sign = c.value > 0 ? `+${c.value}` : `${c.value}`;
  if (c.target === 'PLAYER') {
    return `${label} ${sign}`;
  }
  const charName = gameState.characters[c.target as CharacterId]?.name ?? c.target;
  return `${charName} · ${label} ${sign}`;
};

export const TowerProtocolScreen: React.FC<TowerProtocolScreenProps> = ({
  player,
  gameState,
  missionsData,
  onClaimMission,
  onOpenSaveLoad,
}) => {
  const { currentTheme } = useTheme();
  const isRetro = currentTheme.id === 'RETRO_TERMINAL';
  const isCleanUi = isCleanUiTheme(currentTheme.id);
  const [activeTab, setActiveTab] = useState<MissionTab>('ACTIVE');

  const { activeMissions, claimedMissions, expiredMissions } = useMemo(() => {
    const defMap = new Map<string, MissionDefinition>(
      (missionsData.missions ?? []).map(m => [m.id, m]),
    );
    const records = gameState.missionStates ?? {};

    const active: EnrichedMission[] = [];
    const claimed: EnrichedMission[] = [];
    const expired: EnrichedMission[] = [];

    for (const [id, rec] of Object.entries(records)) {
      if (!rec) continue;
      const def = defMap.get(id);
      if (!def) continue;
      const item: EnrichedMission = {
        def,
        rec,
        progress: getMissionProgressSummary(def, rec, gameState),
        ready: isMissionReadyToClaim(def, rec, gameState),
        remainingDays: getMissionRemainingDays(rec, gameState.player.day),
      };
      if (rec.status === 'ACTIVE') active.push(item);
      else if (rec.status === 'CLAIMED') claimed.push(item);
      else if (rec.status === 'EXPIRED') expired.push(item);
    }

    // 可交付的任务置顶，其次按接取天数倒序
    active.sort((a, b) => {
      if (a.ready !== b.ready) return a.ready ? -1 : 1;
      return b.rec.acceptedDay - a.rec.acceptedDay;
    });
    claimed.sort((a, b) => (b.rec.claimedDay ?? 0) - (a.rec.claimedDay ?? 0));
    expired.sort((a, b) => (b.rec.expiredDay ?? 0) - (a.rec.expiredDay ?? 0));

    return {
      activeMissions: active,
      claimedMissions: claimed,
      expiredMissions: expired,
    };
  }, [gameState, missionsData]);

  const displayedMissions =
    activeTab === 'ACTIVE'
      ? activeMissions
      : activeTab === 'CLAIMED'
      ? claimedMissions
      : expiredMissions;

  if (isCleanUi) {
    const vitals = getPlayerVitalSpecs(player);
    const barToneColor: Record<string, string> = {
      CYAN: 'bg-sky-400',
      EMERALD: 'bg-emerald-400',
      VIOLET: 'bg-violet-400',
      AMBER: 'bg-amber-400',
      ROSE: 'bg-rose-400',
      SKY: 'bg-cyan-400',
      INDIGO: 'bg-indigo-400',
    };
    const labelToneColor: Record<string, string> = {
      CYAN: 'text-sky-300',
      EMERALD: 'text-emerald-300',
      VIOLET: 'text-violet-300',
      AMBER: 'text-amber-300',
      ROSE: 'text-rose-300',
      SKY: 'text-cyan-300',
      INDIGO: 'text-indigo-300',
    };
    const categoryStyle: Record<MissionCategory, string> = {
      MAIN: 'bg-sky-500/15 text-sky-200 border-sky-400/40',
      CHARACTER: 'bg-violet-500/15 text-violet-200 border-violet-400/40',
      SIDE: 'bg-slate-500/20 text-slate-200 border-slate-400/35',
    };

    return (
      <div className="h-full overflow-y-auto p-5 md:p-7 text-sm bg-[#1b2944] text-[#f1f5f9] font-sans custom-scrollbar">
        <div className="flex flex-col lg:flex-row gap-6 max-w-5xl mx-auto">
          {/* 左侧：任务列表 */}
          <div className="flex-1 space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <TacticalSectionDivider label="任务中心" tone="sky" />

              <div className="inline-flex rounded-md bg-[#162238] border border-[#324a73] p-0.5 gap-0.5" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'ACTIVE'}
                  onClick={() => setActiveTab('ACTIVE')}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                    activeTab === 'ACTIVE'
                      ? 'bg-[#223354] text-sky-200 border border-sky-400/45'
                      : 'text-[#8fa6c9] hover:text-white border border-transparent'
                  }`}
                >
                  进行中 ({activeMissions.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'CLAIMED'}
                  onClick={() => setActiveTab('CLAIMED')}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                    activeTab === 'CLAIMED'
                      ? 'bg-[#223354] text-emerald-200 border border-emerald-400/45'
                      : 'text-[#8fa6c9] hover:text-white border border-transparent'
                  }`}
                >
                  已完成 ({claimedMissions.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'EXPIRED'}
                  onClick={() => setActiveTab('EXPIRED')}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                    activeTab === 'EXPIRED'
                      ? 'bg-[#223354] text-rose-200 border border-rose-400/45'
                      : 'text-[#8fa6c9] hover:text-white border border-transparent'
                  }`}
                >
                  已过期 ({expiredMissions.length})
                </button>
              </div>
            </div>

            {displayedMissions.length === 0 ? (
              <div className="rounded-lg bg-[#162238] border border-[#324a73] p-8 text-center text-[#8fa6c9] text-sm">
                {activeTab === 'ACTIVE'
                  ? '当前暂无进行中的任务，继续推进剧情或探索地点以触发新指派。'
                  : activeTab === 'CLAIMED'
                  ? '暂无已交付完成的任务记录。'
                  : '暂无超期失效的任务。'}
              </div>
            ) : (
              <div className="space-y-4">
                {displayedMissions.map(({ def, rec, progress, ready, remainingDays }) => {
                  const deadlineText = formatDeadlineText(def, rec, gameState.player.day);
                  const isUrgent = rec.status === 'ACTIVE' && remainingDays !== null && remainingDays <= 0;
                  const rewardChanges = def.rewards?.changes ?? [];
                  const rewardFlags = Object.entries(def.rewards?.setFlags ?? {}).filter(([, v]) => v);
                  const hasRewards = rewardChanges.length > 0 || rewardFlags.length > 0 || Boolean(def.rewards?.nextEventId);

                  const borderLeftTone =
                    rec.status === 'CLAIMED'
                      ? 'border-l-emerald-400'
                      : rec.status === 'EXPIRED'
                      ? 'border-l-rose-400'
                      : ready
                      ? 'border-l-emerald-400'
                      : 'border-l-sky-400';

                  return (
                    <div
                      key={def.id}
                      className={`relative overflow-hidden rounded-lg bg-[#162238] border border-[#324a73] border-l-2 ${borderLeftTone} p-5 space-y-4`}
                    >
                      <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t border-r border-sky-400/45" />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className={`px-2 py-0.5 rounded-sm text-[11px] font-medium border ${categoryStyle[def.category]}`}>
                            {CATEGORY_LABELS[def.category]}
                          </span>
                          <h4 className="text-lg font-bold text-[#f8fafc] truncate">{def.title}</h4>
                        </div>

                        <span
                          className={`px-2 py-0.5 rounded-sm text-xs font-medium border ${
                            rec.status === 'CLAIMED'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
                              : rec.status === 'EXPIRED'
                              ? 'bg-rose-500/15 text-rose-300 border-rose-400/40'
                              : ready
                              ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                              : 'bg-sky-500/15 text-sky-200 border-sky-400/40'
                          }`}
                        >
                          {rec.status === 'CLAIMED'
                            ? '已交付'
                            : rec.status === 'EXPIRED'
                            ? '已过期'
                            : ready
                            ? '可交付领奖'
                            : '进行中'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs p-3 rounded-md bg-[#223354] hud-hatch border border-[#354f7d] text-[#e2e8f0]">
                        <div>
                          <span className="text-[#8fa6c9] mr-1.5">发送方：</span>
                          <span>{def.sender || '白塔系统'}</span>
                        </div>
                        <div>
                          <span className="text-[#8fa6c9] mr-1.5">期限：</span>
                          <span className={isUrgent ? 'text-amber-300 font-semibold' : remainingDays === null ? 'text-sky-200' : 'text-amber-200'}>
                            {deadlineText}
                          </span>
                        </div>
                      </div>

                      {def.description && (
                        <div className="text-sm leading-7 text-[#dbe7f5] font-serif pl-3 border-l border-[#2d436b]">
                          <RichText text={def.description} inline={false} paragraphClassName="mb-1.5 last:mb-0 leading-7" />
                        </div>
                      )}

                      {/* 目标清单 */}
                      <div className="space-y-2 pt-1">
                        <div className="text-xs font-medium text-[#8fa6c9]">任务目标</div>
                        <div className="space-y-2">
                          {progress.map(obj => {
                            const np = obj.numericProgress;
                            const pct =
                              np && np.target > 0
                                ? Math.min(100, Math.max(0, Math.round((np.current / np.target) * 100)))
                                : null;
                            return (
                              <div
                                key={obj.id}
                                className={`rounded-md px-3 py-2 border text-xs ${
                                  obj.completed
                                    ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-100'
                                    : 'bg-[#1d2d4a] border-[#324a73] text-[#dbe7f5]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={`inline-flex items-center justify-center w-4 h-4 rounded-sm border text-[10px] font-bold shrink-0 ${
                                        obj.completed
                                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                                          : 'bg-[#162238] border-[#4c6fa8] text-transparent'
                                      }`}
                                      aria-hidden="true"
                                    >
                                      ✓
                                    </span>
                                    <span className={obj.completed ? 'line-through opacity-85' : 'font-medium'}>
                                      {obj.label}
                                    </span>
                                    {obj.sticky && obj.completed && (
                                      <span className="text-[10px] text-emerald-300/80 shrink-0">（已锁定达成）</span>
                                    )}
                                  </div>
                                  {np && (
                                    <span className="font-mono tabular-nums text-[11px] text-sky-200 shrink-0">
                                      {np.current} / {np.target}
                                    </span>
                                  )}
                                </div>
                                {pct !== null && (
                                  <div className="mt-1.5 h-1.5 w-full rounded-sm bg-[#0f172a] overflow-hidden">
                                    <div
                                      className={`h-full transition-all ${obj.completed ? 'bg-emerald-400' : 'bg-sky-400'}`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* 奖励预览 */}
                      {hasRewards && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
                          <span className="text-[#8fa6c9] mr-1">任务奖励：</span>
                          {rewardChanges.map((c, i) => (
                            <span
                              key={i}
                              className="px-2 py-0.5 rounded-sm bg-[#223354] border border-[#3a5482] text-amber-200 font-medium"
                            >
                              {formatRewardChange(c, gameState)}
                            </span>
                          ))}
                          {rewardFlags.map(([flagKey]) => (
                            <span
                              key={flagKey}
                              className="px-2 py-0.5 rounded-sm bg-violet-500/15 border border-violet-400/35 text-violet-200"
                            >
                              解锁标记
                            </span>
                          ))}
                          {def.rewards?.nextEventId && (
                            <span className="px-2 py-0.5 rounded-sm bg-sky-500/15 border border-sky-400/35 text-sky-200">
                              触发后续剧情
                            </span>
                          )}
                        </div>
                      )}

                      {rec.status === 'ACTIVE' && (
                        <button
                          type="button"
                          disabled={!ready}
                          onClick={() => onClaimMission(def.id)}
                          className={`w-full py-2.5 px-4 rounded-md text-sm font-semibold transition-all ${
                            ready
                              ? 'bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white shadow-[0_0_16px_rgba(16,185,129,0.3)]'
                              : 'bg-[#223354] text-[#8fa6c9] border border-[#354f7d] cursor-not-allowed'
                          }`}
                        >
                          {ready ? '交付任务并领取奖励' : '请先完成全部目标'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 右侧：状态概览 & 存档管理 */}
          <div className="w-full lg:w-72 shrink-0 space-y-5">
            <div className="space-y-3">
              <TacticalSectionDivider label="状态概览" tone="sky" />
              <div className="rounded-lg bg-[#162238] border border-[#324a73] p-4 space-y-3">
                <div className="flex items-baseline justify-between pb-2.5 border-b border-[#2b4066]">
                  <span className="text-xs text-[#8fa6c9]">向导</span>
                  <span className="text-sm font-semibold text-[#f8fafc]">{player.name}</span>
                </div>

                {vitals.map(v => (
                  <div key={v.key}>
                    <div className="flex items-baseline justify-between text-xs mb-1">
                      <span className={`font-medium ${labelToneColor[v.tone] ?? 'text-[#cbd5e1]'}`}>{v.label}</span>
                      <span className="font-mono tabular-nums text-[#f8fafc] font-medium">
                        {v.value}{v.isPercent ? ' / 100' : ''}
                      </span>
                    </div>
                    <div className="relative h-2.5 w-full rounded-sm bg-[#0f172a] border border-[#2d436b] overflow-hidden p-[1px]">
                      <div
                        className={`h-full rounded-[1px] ${barToneColor[v.tone] ?? 'bg-sky-400'}`}
                        style={{ width: `${clampMeterPercent(v.value, v.max)}%` }}
                      />
                      <span aria-hidden="true" className="pointer-events-none absolute inset-0 hud-bar-ticks" />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {onOpenSaveLoad && (
              <div className="space-y-3">
                <TacticalSectionDivider label="存档管理" tone="emerald" />
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenSaveLoad('SAVE')}
                    className="py-2.5 px-3 rounded-md text-xs font-medium bg-[#223354] hover:bg-[#2a3f66] text-[#f8fafc] border border-[#3a5482] hover:border-sky-400/60 transition-colors"
                  >
                    保存进度
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSaveLoad('LOAD')}
                    className="py-2.5 px-3 rounded-md text-xs font-medium bg-[#223354] hover:bg-[#2a3f66] text-[#f8fafc] border border-[#3a5482] hover:border-sky-400/60 transition-colors"
                  >
                    读取进度
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- LEGACY THEMES (WHITE_TOWER / DEEP_DIVE / RETRO_TERMINAL) ---
  const containerClass = isRetro ? 'text-[#f1f5f9] font-mono' : 'text-slate-700 font-mono';
  const cardClass = isRetro
    ? 'bg-[#1e293b] border-r border-t border-b border-[#475569] p-6 relative overflow-hidden shadow-none border-l-[6px] border-l-[#F59E0B]'
    : 'bg-white p-5 rounded-lg border border-slate-200 shadow-sm';
  const labelClass = isRetro ? 'text-[#F59E0B] uppercase font-bold tracking-widest text-xs' : 'text-cyan-600 uppercase tracking-widest font-bold';
  const valueClass = isRetro ? 'text-[#22d3ee] font-bold' : 'text-cyan-600';
  const mutedClass = isRetro ? 'text-[#94A3B8]' : 'text-slate-500';
  const strongTextClass = isRetro ? 'text-white tracking-wide' : 'text-slate-800';
  const dividerClass = isRetro ? 'border-[#334155]' : 'border-slate-100';
  const btnPrimaryClass = isRetro
    ? 'bg-[#F59E0B] text-[#0f172a] font-bold border-2 border-[#F59E0B] hover:bg-[#D97706] hover:border-[#D97706] rounded-none shadow-none uppercase tracking-wider'
    : 'bg-emerald-600 hover:bg-emerald-500 text-white font-bold shadow-md rounded';
  const btnSecondaryClass = isRetro
    ? 'bg-transparent border-2 border-[#22d3ee] text-[#22d3ee] hover:bg-[#22d3ee] hover:text-[#0f172a] rounded-none uppercase font-bold tracking-wider'
    : 'bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 text-cyan-700 rounded';

  return (
    <div className={`h-full overflow-y-auto p-4 md:p-8 text-sm animate-in fade-in duration-500 ${containerClass}`}>
      <div className="flex flex-col md:flex-row gap-8">
        {/* Left Column: Missions */}
        <div className="flex-1 space-y-5 min-w-0">
          <div className={`flex flex-wrap items-center justify-between gap-3 border-b pb-3 ${isRetro ? 'border-[#334155]' : 'border-cyan-200'}`}>
            <div className="flex items-center gap-3">
              <span className={`w-3 h-3 ${isRetro ? 'bg-[#F59E0B] clip-path-triangle' : 'bg-cyan-500 animate-pulse rounded-sm'}`}></span>
              <h3 className={`${labelClass} text-sm`}>任务中心 (Missions)</h3>
            </div>

            <div className={`inline-flex p-0.5 gap-1 ${isRetro ? 'bg-[#0f172a] border border-[#334155]' : 'bg-slate-100 rounded border border-slate-200'}`} role="tablist">
              {([
                ['ACTIVE', `进行中 (${activeMissions.length})`],
                ['CLAIMED', `已完成 (${claimedMissions.length})`],
                ['EXPIRED', `已过期 (${expiredMissions.length})`],
              ] as const).map(([key, text]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === key}
                  onClick={() => setActiveTab(key)}
                  className={`px-3 py-1 text-xs font-bold transition-colors ${
                    activeTab === key
                      ? isRetro
                        ? 'bg-[#F59E0B] text-[#0f172a]'
                        : 'bg-white text-cyan-700 shadow-sm rounded-sm'
                      : isRetro
                        ? 'text-gray-400 hover:text-white'
                        : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>

          {displayedMissions.length === 0 ? (
            <div className={`${cardClass} text-center py-10 ${mutedClass}`}>
              {activeTab === 'ACTIVE'
                ? '当前暂无进行中的任务。'
                : activeTab === 'CLAIMED'
                ? '暂无已交付完成的任务。'
                : '暂无已过期的任务。'}
            </div>
          ) : (
            <div className="space-y-5">
              {displayedMissions.map(({ def, rec, progress, ready }) => {
                const deadlineText = formatDeadlineText(def, rec, gameState.player.day);
                const rewardChanges = def.rewards?.changes ?? [];
                const rewardFlags = Object.entries(def.rewards?.setFlags ?? {}).filter(([, v]) => v);
                const hasRewards = rewardChanges.length > 0 || rewardFlags.length > 0 || Boolean(def.rewards?.nextEventId);

                return (
                  <div
                    key={def.id}
                    className={`${cardClass} space-y-4`}
                    style={isRetro ? { clipPath: 'polygon(0 0, 100% 0, 100% 94%, 97% 100%, 0 100%)' } : {}}
                  >
                    {isRetro && <div className="absolute top-0 right-0 w-8 h-8 border-t-2 border-r-2 border-[#F59E0B]"></div>}

                    <div className="flex flex-col md:flex-row justify-between items-start md:items-baseline gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-[11px] px-2 py-0.5 font-bold border ${isRetro ? 'bg-[#0f172a] text-[#22d3ee] border-[#334155]' : 'bg-cyan-50 text-cyan-700 border-cyan-200 rounded-sm'}`}>
                          {CATEGORY_LABELS[def.category]}
                        </span>
                        <h4 className={`font-bold text-xl ${isRetro ? 'text-white font-mono uppercase tracking-wide' : 'text-slate-800 font-serif'}`}>
                          {def.title}
                        </h4>
                      </div>
                      <span
                        className={`text-xs px-2 py-1 font-bold border ${
                          rec.status === 'CLAIMED'
                            ? isRetro ? 'bg-[#0f172a] text-green-400 border-green-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700 rounded-sm'
                            : rec.status === 'EXPIRED'
                            ? isRetro ? 'bg-[#0f172a] text-red-400 border-red-800' : 'bg-rose-50 border-rose-200 text-rose-600 rounded-sm'
                            : ready
                            ? isRetro ? 'bg-[#0f172a] text-green-400 border-green-500' : 'bg-emerald-50 border-emerald-300 text-emerald-700 rounded-sm'
                            : isRetro ? 'bg-[#0f172a] text-[#F59E0B] border-[#F59E0B]' : 'bg-amber-50 border-amber-200 text-amber-700 rounded-sm'
                        }`}
                      >
                        {rec.status === 'CLAIMED'
                          ? '已交付'
                          : rec.status === 'EXPIRED'
                          ? '已过期'
                          : ready
                          ? '可交付领奖'
                          : '进行中'}
                      </span>
                    </div>

                    <div className={`grid grid-cols-1 md:grid-cols-2 gap-3 text-xs p-3.5 border ${isRetro ? 'bg-[#0f172a] border-[#334155] text-gray-300' : 'bg-cyan-50 border-cyan-100 text-slate-600 rounded'}`}>
                      <p className="flex items-center flex-wrap gap-x-1.5">
                        <span className={`font-bold shrink-0 ${isRetro ? 'text-[#22d3ee]' : 'text-cyan-700'}`}>发送方:</span>
                        <span>{def.sender || '白塔系统'}</span>
                      </p>
                      <p className="flex items-center flex-wrap gap-x-1.5">
                        <span className={`font-bold shrink-0 ${isRetro ? 'text-[#22d3ee]' : 'text-cyan-700'}`}>期限:</span>
                        <span>{deadlineText}</span>
                      </p>
                    </div>

                    {def.description && (
                      <div className={`relative pl-5 border-l-4 ${isRetro ? 'border-[#F59E0B]' : 'border-cyan-200'}`}>
                        <div className={`text-sm leading-7 ${isRetro ? 'text-gray-300 font-mono' : 'font-serif text-slate-700'}`}>
                          <RichText text={def.description} inline={false} paragraphClassName="mb-1.5 last:mb-0 leading-7" />
                        </div>
                      </div>
                    )}

                    <div className="space-y-2">
                      {progress.map(obj => {
                        const np = obj.numericProgress;
                        const pct =
                          np && np.target > 0
                            ? Math.min(100, Math.max(0, Math.round((np.current / np.target) * 100)))
                            : null;
                        return (
                          <div
                            key={obj.id}
                            className={`p-2.5 border text-xs ${
                              isRetro
                                ? obj.completed
                                  ? 'bg-[#0f172a] border-green-700 text-green-300'
                                  : 'bg-[#0f172a] border-[#334155] text-gray-200'
                                : obj.completed
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 rounded'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 rounded'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold">
                                [{obj.completed ? '✓' : ' '}] {obj.label}
                              </span>
                              {np && (
                                <span className="tabular-nums font-bold">
                                  {np.current} / {np.target}
                                </span>
                              )}
                            </div>
                            {pct !== null && (
                              <div className={`mt-1.5 h-1.5 w-full overflow-hidden ${isRetro ? 'bg-[#1e293b]' : 'bg-slate-200 rounded-full'}`}>
                                <div
                                  className={`h-full ${obj.completed ? 'bg-emerald-500' : isRetro ? 'bg-[#F59E0B]' : 'bg-cyan-500'}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {hasRewards && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className={mutedClass}>奖励:</span>
                        {rewardChanges.map((c, i) => (
                          <span
                            key={i}
                            className={`px-2 py-0.5 border font-bold ${isRetro ? 'bg-[#0f172a] border-[#475569] text-[#F59E0B]' : 'bg-amber-50 border-amber-200 text-amber-700 rounded'}`}
                          >
                            {formatRewardChange(c, gameState)}
                          </span>
                        ))}
                        {rewardFlags.map(([fk]) => (
                          <span
                            key={fk}
                            className={`px-2 py-0.5 border ${isRetro ? 'bg-[#0f172a] border-[#475569] text-[#22d3ee]' : 'bg-violet-50 border-violet-200 text-violet-700 rounded'}`}
                          >
                            解锁标记
                          </span>
                        ))}
                        {def.rewards?.nextEventId && (
                          <span className={`px-2 py-0.5 border ${isRetro ? 'bg-[#0f172a] border-[#475569] text-green-400' : 'bg-cyan-50 border-cyan-200 text-cyan-700 rounded'}`}>
                            触发后续剧情
                          </span>
                        )}
                      </div>
                    )}

                    {rec.status === 'ACTIVE' && (
                      <button
                        type="button"
                        disabled={!ready}
                        onClick={() => onClaimMission(def.id)}
                        className={`w-full py-3 text-sm transition-all flex items-center justify-center gap-2 ${
                          ready
                            ? btnPrimaryClass
                            : isRetro
                              ? 'bg-transparent border border-[#334155] text-gray-500 cursor-not-allowed'
                              : 'bg-slate-100 text-slate-400 border border-slate-200 rounded cursor-not-allowed'
                        }`}
                      >
                        {ready ? '交付任务并领取奖励' : '请先完成全部目标'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Vitals & Logs */}
        <div className="w-full md:w-80 space-y-8 shrink-0">
          <div className="space-y-3">
            <h3 className={`${labelClass} border-b pb-2 ${isRetro ? 'border-[#334155]' : 'border-cyan-200'}`}>身体监测 (Vitals)</h3>
            <div className={`${cardClass} space-y-4 text-xs`} style={isRetro ? { clipPath: 'polygon(0 0, 100% 0, 100% 100%, 10% 100%, 0 90%)' } : {}}>
              <div className={`flex justify-between items-center border-b pb-3 ${dividerClass}`}>
                <span className={mutedClass}>受体ID</span>
                <span className={`${strongTextClass} font-bold text-base`}>{player.name}</span>
              </div>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className={mutedClass}>疏导力</span>
                  <span className={valueClass}>{player.empathy}%</span>
                </div>
                <div className={`w-full h-2 rounded-full overflow-hidden ${isRetro ? 'bg-[#0f172a] rounded-none border border-[#334155]' : 'bg-slate-100'}`}><div className="bg-cyan-500 h-full" style={{ width: `${player.empathy}%` }}></div></div>

                <div className="flex justify-between mt-1">
                  <span className={mutedClass}>屏障强度</span>
                  <span className={isRetro ? 'text-sky-400 font-bold' : 'text-sky-600'}>{player.shielding}%</span>
                </div>
                <div className={`w-full h-2 rounded-full overflow-hidden ${isRetro ? 'bg-[#0f172a] rounded-none border border-[#334155]' : 'bg-slate-100'}`}><div className="bg-sky-500 h-full" style={{ width: `${player.shielding}%` }}></div></div>

                <div className="flex justify-between mt-1">
                  <span className={mutedClass}>理智</span>
                  <span className={isRetro ? 'text-purple-400 font-bold' : 'text-purple-600'}>{player.sanity}%</span>
                </div>
                <div className={`w-full h-2 rounded-full overflow-hidden ${isRetro ? 'bg-[#0f172a] rounded-none border border-[#334155]' : 'bg-slate-100'}`}><div className="bg-purple-500 h-full" style={{ width: `${player.sanity}%` }}></div></div>
              </div>
              <div className={`pt-3 mt-3 border-t flex items-center gap-2 ${dividerClass}`}>
                {isRetro ? <div className="w-2 h-2 bg-green-500 rotate-45"></div> : <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>}
                <span className="text-green-600 font-bold">系统运转正常</span>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className={`${labelClass} border-b pb-2 ${isRetro ? 'border-[#334155]' : 'border-cyan-200'}`}>记忆操作 (Memory Ops)</h3>
            <div className="grid grid-cols-2 gap-3">
              {onOpenSaveLoad && (
                <>
                  <button
                    onClick={() => onOpenSaveLoad('SAVE')}
                    className={`${btnSecondaryClass} text-xs py-3 flex flex-col items-center justify-center gap-1 transition-colors group`}
                    style={isRetro ? { clipPath: 'polygon(10% 0, 100% 0, 90% 100%, 0% 100%)' } : {}}
                  >
                    <svg className="w-5 h-5 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" /></svg>
                    <span>保存进度</span>
                  </button>
                  <button
                    onClick={() => onOpenSaveLoad('LOAD')}
                    className={`${isRetro ? 'bg-[#1e293b] border-2 border-[#475569] text-gray-400 hover:text-white hover:border-white rounded-none uppercase font-bold tracking-wider' : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 rounded'} text-xs py-3 flex flex-col items-center justify-center gap-1 transition-colors group`}
                    style={isRetro ? { clipPath: 'polygon(10% 0, 100% 0, 90% 100%, 0% 100%)' } : {}}
                  >
                    <svg className="w-5 h-5 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                    <span>读取进度</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="space-y-3 flex-1 min-h-[180px]">
            <h3 className={`${labelClass} border-b pb-2 ${isRetro ? 'border-[#334155]' : 'border-cyan-200'}`}>系统日志 (Logs)</h3>
            <div className={`${isRetro ? 'bg-[#0f172a] border border-[#334155] text-green-500' : 'bg-white border-slate-200 text-slate-500'} p-4 rounded-none space-y-2 text-xs h-48 overflow-y-auto font-mono scrollbar-thin scrollbar-thumb-gray-600 scrollbar-track-transparent shadow-inner leading-relaxed`}>
              <p className={`opacity-60 border-l-2 pl-2 ${isRetro ? 'border-gray-700 text-gray-500' : 'border-slate-300'}`}>System initialized...</p>
              <p className={`border-l-2 pl-2 ${isRetro ? 'border-[#22d3ee] text-[#22d3ee]' : 'border-cyan-300'}`}><span className={isRetro ? 'text-white font-bold' : ''}>[SYNC]</span> 进行中任务：{activeMissions.length} 项；已完成：{claimedMissions.length} 项。</p>
              {activeMissions.map(item => (
                <p
                  key={item.def.id}
                  className={`border-l-2 pl-2 ${
                    item.ready
                      ? isRetro ? 'border-green-500 text-green-400' : 'border-emerald-400 text-emerald-700 bg-emerald-50/50'
                      : isRetro ? 'border-[#F59E0B] text-[#F59E0B]' : 'border-amber-300 text-amber-700 bg-amber-50/50'
                  }`}
                >
                  [{item.ready ? '可交付' : '进行中'}] {item.def.title}
                </p>
              ))}
              {claimedMissions.map(item => (
                <p key={item.def.id} className={`border-l-2 pl-2 ${isRetro ? 'border-green-700 text-green-500' : 'border-emerald-300 text-emerald-700'}`}>
                  [已交付] {item.def.title}
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
