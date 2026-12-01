import React from 'react';
import { Character, CharacterId, EvaluationTierTone } from '../types';
import { EvaluationReport } from '../engine/evaluations';
import { statLabelOf } from '../content/labels';
import { getEventById } from '../engine/eventEngine';
import { useTheme } from '../contexts/ThemeContext';
import { RichText } from './RichText';
import { isCleanUiTheme } from '../engine/uiTheme';
import { TacticalCorners } from './TacticalFrame';

interface EvaluationModalProps {
  report: EvaluationReport;
  characters: Record<CharacterId, Character>;
  onConfirm: () => void;
}

const getTierStyle = (tone: EvaluationTierTone | undefined, isRetro: boolean, isDark: boolean) => {
  if (isRetro) {
    switch (tone) {
      case 'emerald':
        return { box: 'bg-emerald-950/60 border-emerald-500/60 text-emerald-300', badge: 'bg-emerald-500 text-black' };
      case 'cyan':
        return { box: 'bg-cyan-950/60 border-cyan-400/60 text-cyan-300', badge: 'bg-cyan-400 text-black' };
      case 'amber':
        return { box: 'bg-amber-950/60 border-amber-500/70 text-amber-300', badge: 'bg-amber-500 text-black' };
      case 'rose':
        return { box: 'bg-rose-950/60 border-rose-500/60 text-rose-300', badge: 'bg-rose-500 text-white' };
      default:
        return { box: 'bg-slate-900 border-slate-600 text-slate-200', badge: 'bg-slate-600 text-white' };
    }
  }
  if (isDark) {
    switch (tone) {
      case 'emerald':
        return { box: 'bg-emerald-950/50 border-emerald-700/70 text-emerald-200', badge: 'bg-emerald-600 text-white' };
      case 'cyan':
        return { box: 'bg-cyan-950/50 border-cyan-700/70 text-cyan-200', badge: 'bg-cyan-600 text-white' };
      case 'amber':
        return { box: 'bg-amber-950/50 border-amber-700/70 text-amber-200', badge: 'bg-amber-600 text-white' };
      case 'rose':
        return { box: 'bg-rose-950/50 border-rose-700/70 text-rose-200', badge: 'bg-rose-600 text-white' };
      default:
        return { box: 'bg-slate-800/80 border-slate-600 text-slate-200', badge: 'bg-slate-600 text-white' };
    }
  }
  switch (tone) {
    case 'emerald':
      return { box: 'bg-emerald-50 border-emerald-300 text-emerald-900', badge: 'bg-emerald-600 text-white' };
    case 'cyan':
      return { box: 'bg-cyan-50 border-cyan-300 text-cyan-900', badge: 'bg-cyan-600 text-white' };
    case 'amber':
      return { box: 'bg-amber-50 border-amber-300 text-amber-900', badge: 'bg-amber-600 text-white' };
    case 'rose':
      return { box: 'bg-rose-50 border-rose-300 text-rose-900', badge: 'bg-rose-600 text-white' };
    default:
      return { box: 'bg-slate-100 border-slate-300 text-slate-800', badge: 'bg-slate-600 text-white' };
  }
};

export const EvaluationModal: React.FC<EvaluationModalProps> = ({ report, characters, onConfirm }) => {
  const { currentTheme } = useTheme();
  const isRetro = currentTheme.id === 'RETRO_TERMINAL';
  const isCleanUi = isCleanUiTheme(currentTheme.id);
  const isDark = currentTheme.mode === 'dark';

  const overlayClass = isRetro || isCleanUi ? 'bg-black/80 backdrop-blur-sm' : 'bg-slate-950/75 backdrop-blur-sm';
  const modalClass = isCleanUi
    ? 'bg-[#1e293b] border-2 border-[#F59E0B]/85 text-[#F1F5F9] rounded-none shadow-[0_24px_60px_rgba(0,0,0,0.75)] max-w-2xl w-full flex flex-col max-h-[88vh] overflow-hidden relative'
    : isRetro
      ? 'bg-[#0f172a] border-2 border-[#334155] shadow-[0_0_32px_rgba(0,0,0,0.6)] max-w-2xl w-full flex flex-col max-h-[88vh] overflow-hidden relative'
      : `${isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-[#f8fafc] border-slate-200 text-slate-900'} border-2 rounded-sm shadow-2xl max-w-2xl w-full flex flex-col max-h-[88vh] overflow-hidden relative`;

  const headerClass = isCleanUi
    ? 'bg-[#0f172a] hud-hatch border-b border-[#334155] px-6 py-5 text-[#F1F5F9]'
    : isRetro
      ? 'bg-[#1e293b] border-b border-[#334155] px-6 py-5 text-gray-100'
      : `${isDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'} border-b px-6 sm:px-8 py-5`;

  const bodyClass = isCleanUi
    ? 'bg-[#1e293b] text-[#E2E8F0]'
    : isRetro
      ? 'bg-[#0f172a] text-gray-200'
      : isDark
        ? 'bg-slate-900 text-slate-200'
        : 'bg-[#f8fafc] text-slate-800';

  const footerClass = isCleanUi
    ? 'bg-[#0f172a] border-t border-[#334155]'
    : isRetro
      ? 'bg-[#0f172a] border-t border-[#334155]'
      : isDark
        ? 'bg-slate-950 border-t border-slate-800'
        : 'bg-white border-t border-slate-200 shadow-[0_-10px_30px_-15px_rgba(0,0,0,0.08)]';

  const tier = report.matchedTier;
  const tierStyle = getTierStyle(tier?.tone, isRetro || isCleanUi, isDark);
  const nextEventTitle = tier?.nextEventId ? getEventById(tier.nextEventId)?.title : undefined;

  const formatTargetName = (target: string): string => {
    if (target === 'PLAYER') return '自身';
    return characters[target as CharacterId]?.name || target;
  };

  return (
    <div
      className={`fixed inset-0 z-[135] flex items-center justify-center p-4 animate-in fade-in duration-300 ${overlayClass}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="evaluation-modal-title"
    >
      <div
        className={modalClass}
        style={isRetro ? { clipPath: 'polygon(20px 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%, 0 20px)' } : {}}
      >
        {isCleanUi ? (
          <TacticalCorners tone="amber" />
        ) : isRetro ? (
          <>
            <div className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-[#F59E0B]" />
            <div className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-[#F59E0B]" />
          </>
        ) : (
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-cyan-500 via-indigo-500 to-cyan-500" />
        )}

        {/* Header */}
        <div className={`shrink-0 flex flex-wrap justify-between items-start gap-3 ${headerClass}`}>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-1.5">
              <span className={`px-2 py-0.5 text-[11px] font-bold ${isCleanUi ? 'bg-[#F59E0B] text-[#0f172a] rounded-none' : isRetro ? 'font-mono uppercase tracking-widest bg-[#F59E0B] text-black font-bold rounded-sm' : 'font-mono uppercase tracking-widest bg-slate-800 text-white rounded-sm'}`}>
                {isRetro ? 'EVALUATION_REPORT' : '周期考核评定'}
              </span>
              <span className={`px-2 py-0.5 text-[11px] font-mono tabular-nums border ${isCleanUi ? 'border-[#475569] text-[#22d3ee] bg-[#1e293b] rounded-none' : isRetro ? 'border-[#22d3ee]/40 text-[#22d3ee] bg-[#0f172a] rounded-sm' : isDark ? 'border-slate-700 text-cyan-300 bg-slate-900 rounded-sm' : 'border-slate-300 text-slate-600 bg-slate-100 rounded-sm'}`}>
                第 {report.triggerDay} 天
              </span>
            </div>
            <h2
              id="evaluation-modal-title"
              className={`text-2xl font-bold tracking-wide leading-tight ${isRetro ? 'font-mono text-white' : 'font-serif'}`}
            >
              <RichText text={report.plan.title} inline />
            </h2>
            {report.plan.description && (
              <p className={`text-xs mt-1.5 leading-relaxed ${isCleanUi ? 'text-[#94A3B8]' : isRetro ? 'text-slate-400 font-mono' : currentTheme.colors.textMuted}`}>
                <RichText text={report.plan.description} inline />
              </p>
            )}
          </div>

          <div className={`shrink-0 px-3 py-2 border text-right ${isCleanUi ? 'bg-[#1e293b] border-[#475569] rounded-none' : isRetro ? 'bg-[#0f172a] border-[#334155] rounded-md' : isDark ? 'bg-slate-900 border-slate-700 rounded-md' : 'bg-slate-50 border-slate-200 rounded-md'}`}>
            <div className={`text-[11px] ${isCleanUi ? 'text-[#94A3B8]' : `font-mono uppercase ${currentTheme.colors.textMuted}`}`}>综合成绩</div>
            <div className={`text-lg font-bold font-mono tabular-nums ${isCleanUi || isRetro ? 'text-[#22d3ee]' : currentTheme.colors.accentColor}`}>
              {report.passedCount}/{report.totalCount} 项
            </div>
            <div className={`text-[11px] font-mono tabular-nums ${isCleanUi ? 'text-[#CBD5E1]' : currentTheme.colors.textMuted}`}>
              得分 {report.earnedScore} / {report.maxScore}
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className={`flex-1 overflow-y-auto px-6 sm:px-8 py-5 space-y-5 custom-scrollbar ${bodyClass}`}>
          {/* Criteria Breakdown */}
          <div>
            <h3 className={`text-[11px] font-bold uppercase tracking-wider mb-2.5 ${isCleanUi ? 'text-[#F59E0B]' : `font-mono ${currentTheme.colors.textMuted}`}`}>
              考核指标明细 ({report.results.length})
            </h3>
            {report.results.length === 0 ? (
              <div className={`p-4 border text-xs ${isCleanUi ? 'border-[#334155] bg-[#0f172a] text-[#94A3B8] rounded-none' : isRetro ? 'border-[#334155] bg-[#1e293b]/50 text-slate-400 rounded-sm' : isDark ? 'border-slate-700 bg-slate-800/40 text-slate-400 rounded-sm' : 'border-slate-200 bg-white text-slate-500 rounded-sm'}`}>
                本次考核方案暂未配置具体指标条目。
              </div>
            ) : (
              <div className="space-y-2">
                {report.results.map(r => (
                  <div
                    key={r.id}
                    className={`p-3 border flex items-start justify-between gap-3 transition-colors ${
                      isCleanUi
                        ? r.passed
                          ? 'bg-[#0f172a] border-[#334155] border-l-[3px] border-l-[#34d399] rounded-none'
                          : 'bg-[#0f172a] border-[#334155] border-l-[3px] border-l-rose-500 rounded-none'
                        : isRetro
                          ? r.passed
                            ? 'bg-[#1e293b]/80 border-emerald-500/40 rounded-sm'
                            : 'bg-[#1e293b]/80 border-rose-500/40 rounded-sm'
                          : isDark
                            ? r.passed
                              ? 'bg-slate-800/70 border-emerald-800/60 rounded-sm'
                              : 'bg-slate-800/70 border-rose-800/60 rounded-sm'
                            : r.passed
                              ? 'bg-white border-emerald-200 rounded-sm'
                              : 'bg-white border-rose-200 rounded-sm'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <span
                        className={`mt-0.5 w-5 h-5 shrink-0 flex items-center justify-center text-xs font-bold ${
                          isCleanUi ? 'rounded-none' : 'rounded-sm'
                        } ${
                          r.passed
                            ? isRetro || isCleanUi
                              ? 'bg-[#34d399]/20 text-[#34d399] border border-[#34d399]/50'
                              : 'bg-emerald-100 text-emerald-700'
                            : isRetro || isCleanUi
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/50'
                              : 'bg-rose-100 text-rose-700'
                        }`}
                        aria-label={r.passed ? '已达标' : '未达标'}
                      >
                        {r.passed ? '✓' : '✗'}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm">{r.label}</span>
                          {r.required && (
                            <span className={`px-1.5 py-0.5 text-[10px] font-mono ${isCleanUi ? 'rounded-none bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/45' : isRetro ? 'rounded-sm bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'rounded-sm bg-amber-100 text-amber-800 border border-amber-300'}`}>
                              关键项
                            </span>
                          )}
                          <span className={`text-[10px] font-mono ${isCleanUi ? 'text-[#94A3B8]' : currentTheme.colors.textMuted}`}>
                            权重 {r.weight}
                          </span>
                        </div>
                        {r.detail && (
                          <div className={`text-xs mt-1 break-words ${isCleanUi ? 'text-[#94A3B8]' : currentTheme.colors.textMuted}`}>
                            {r.detail}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-right font-mono">
                      <div className={`text-sm font-bold ${r.passed ? (isCleanUi ? 'text-[#34d399]' : isDark || isRetro ? 'text-emerald-400' : 'text-emerald-700') : (isDark || isRetro ? 'text-rose-400' : 'text-rose-700')}`}>
                        {r.actualDisplay}
                      </div>
                      <div className={`text-[11px] ${isCleanUi ? 'text-[#94A3B8]' : currentTheme.colors.textMuted}`}>
                        目标 {r.targetDisplay}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Matched Tier Summary & Outcome Preview */}
          <div className={`p-4 border ${isCleanUi ? 'rounded-none' : 'rounded-sm'} ${tierStyle.box}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 text-xs font-mono font-bold ${isCleanUi ? 'rounded-none' : 'rounded-sm'} ${tierStyle.badge}`}>
                  {tier ? tier.label : '未匹配档位'}
                </span>
                {!report.allRequiredPassed && (
                  <span className="text-[11px] font-mono opacity-85">
                    存在未通过的关键指标
                  </span>
                )}
              </div>
            </div>

            <p className="text-sm leading-relaxed">
              {tier?.summary ? <RichText text={tier.summary} inline /> : '当前未命中任何已配置的评定档位，本次考核将以无附加奖惩方式结案。'}
            </p>

            {tier && ((tier.changes && tier.changes.length > 0) || tier.setRank || (tier.setFlags && Object.keys(tier.setFlags).length > 0) || tier.nextEventId) && (
              <div className="mt-3 pt-3 border-t border-current/20 flex flex-wrap gap-2 text-xs font-mono">
                {(tier.changes ?? []).map((ch, idx) => (
                  <span
                    key={`${ch.target}_${ch.stat}_${idx}`}
                    className={`px-2 py-0.5 bg-black/20 border border-current/25 ${isCleanUi ? 'rounded-none' : 'rounded-sm'}`}
                  >
                    {formatTargetName(ch.target)} · {statLabelOf(ch.target, ch.stat)} {ch.value >= 0 ? `+${ch.value}` : ch.value}
                  </span>
                ))}
                {tier.setRank && (
                  <span className={`px-2 py-0.5 bg-black/20 border border-current/25 ${isCleanUi ? 'rounded-none' : 'rounded-sm'}`}>
                    评级调整 → {tier.setRank}
                  </span>
                )}
                {Object.entries(tier.setFlags ?? {}).map(([fk, fv]) => (
                  <span
                    key={fk}
                    className={`px-2 py-0.5 bg-black/20 border border-current/25 ${isCleanUi ? 'rounded-none' : 'rounded-sm'}`}
                  >
                    标记 {fk} = {fv ? '是' : '否'}
                  </span>
                ))}
                {tier.nextEventId && (
                  <span className={`px-2 py-0.5 bg-black/20 border border-current/25 ${isCleanUi ? 'rounded-none' : 'rounded-sm'}`}>
                    后续事件：{nextEventTitle || tier.nextEventId}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className={`px-6 py-4 shrink-0 flex justify-end ${footerClass}`}>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-6 py-2.5 text-sm font-bold tracking-wider transition-all ${
              isCleanUi
                ? 'bg-[#F59E0B] text-[#0f172a] hover:bg-[#fbbf24] rounded-none'
                : isRetro
                  ? 'bg-[#F59E0B] text-black hover:bg-[#fbbf24] font-mono rounded-none'
                  : `${currentTheme.colors.buttonPrimary} rounded-sm`
            }`}
          >
            签收考核评定
          </button>
        </div>
      </div>
    </div>
  );
};
