
import React, { useState, useEffect, useRef } from 'react';
import { GameState } from '../types';
import { useTheme } from '../contexts/ThemeContext';
import {
    SaveSlotMeta, SAVE_STORAGE_KEY, SAVE_SLOT_COUNT, SAVE_APP_NAME, SAVE_VERSION,
    parseSaveBank, serializeSaveBank, buildSaveFile, validateImportedSave,
} from '../engine/saveSchema';
import { isCleanUiTheme, getCurrentPlaceLabel } from '../engine/uiTheme';
import { LOCATIONS } from '../content/locations';
import { TacticalCorners } from './TacticalFrame';

interface SaveLoadModalProps {
  mode: 'SAVE' | 'LOAD';
  currentGameState?: GameState;
  onClose: () => void;
  onLoad: (state: GameState) => void;
}

const STORAGE_KEY = SAVE_STORAGE_KEY;

/** 把文本另存为文件（file:// 双击版已验证可用的 Blob + a.download 路径） */
const downloadText = (filename: string, content: string): void => {
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
};

const stampOf = (d: Date): string =>
    `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
    + `-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;

export const SaveLoadModal: React.FC<SaveLoadModalProps> = ({ mode, currentGameState, onClose, onLoad }) => {
  const [slots, setSlots] = useState<(SaveSlotMeta | null)[]>(() => parseSaveBank(localStorage.getItem(STORAGE_KEY)).slots);
  const [feedback, setFeedback] = useState<string | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { currentTheme } = useTheme();
  const isRetro = currentTheme.id === 'RETRO_TERMINAL';
  const isCleanUi = isCleanUiTheme(currentTheme.id);
  const [confirmDeleteIdx, setConfirmDeleteIdx] = useState<number | null>(null);

  useEffect(() => {
      // 旧格式（裸数组）在这里被自动迁移成信封，存档一条不丢
      const bank = parseSaveBank(localStorage.getItem(STORAGE_KEY));
      if (bank.migrated) console.info('[存档] 检测到旧版存档格式，已迁移为 v' + SAVE_VERSION + ' 信封，槽位内容未改动。');
      setSlots(bank.slots);
      return () => { if (feedbackTimer.current) clearTimeout(feedbackTimer.current); };
  }, []);

  const showFeedback = (msg: string, ms = 2500) => {
      setFeedback(msg);
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
      feedbackTimer.current = setTimeout(() => setFeedback(null), ms);
  };

  const persist = (next: (SaveSlotMeta | null)[]) => {
      setSlots(next);
      localStorage.setItem(STORAGE_KEY, serializeSaveBank(next));
  };

  const saveToSlot = (index: number) => {
    if (!currentGameState) return;

    const newSlot: SaveSlotMeta = {
      id: index,
      timestamp: Date.now(),
      summary: `Day ${currentGameState.player.day} - ${new Date().toLocaleTimeString()}`,
      data: currentGameState
    };

    const newSlots = [...slots];
    newSlots[index] = newSlot;

    persist(newSlots);

    showFeedback(isRetro ? `数据已写入扇区 0${index + 1}（可直接导出到文件长期保存）` : `存档已成功写入槽位 0${index + 1}（可直接导出到文件长期保存）`);
  };

  const loadFromSlot = (index: number) => {
    const slot = slots[index];
    if (slot) {
        showFeedback(isRetro ? "读取记忆核心..." : "正在读取记忆数据...");
        setTimeout(() => {
             onLoad(slot.data);
             onClose();
        }, 500);
    }
  };

  const deleteSlot = (e: React.MouseEvent, index: number) => {
      e.stopPropagation();
      if (isCleanUi) {
          if (confirmDeleteIdx !== index) {
              setConfirmDeleteIdx(index);
              return;
          }
          setConfirmDeleteIdx(null);
      } else {
          if(!window.confirm(isRetro ? "确认删除？此操作不可逆。" : "确定要删除该存档吗？此操作不可逆。")) return;
      }

      const newSlots = [...slots];
      newSlots[index] = null;
      persist(newSlots);
  };

  // --- 导出存档到文件（唯一的「离线拷贝」入口，防止清浏览数据全丢）---
  const exportSlot = (e: React.MouseEvent, index: number) => {
      e.stopPropagation();
      const slot = slots[index];
      if (!slot) return;
      const now = new Date();
      const name = (slot.data?.player?.name || '未命名').replace(/[\\/:*?"<>|]/g, '');
      downloadText(
          `${SAVE_APP_NAME}-存档-槽${index + 1}-Day${slot.data?.player?.day ?? 0}-${name}-${stampOf(now)}.json`,
          buildSaveFile(slot, now.getTime()));
      showFeedback(isRetro ? `扇区 0${index + 1} 已导出为文件` : `槽位 0${index + 1} 已导出为文件，拷到别处即可长期保存`);
  };

  // --- 从文件导入存档（编辑器「测试沙盒」导出 / 本作导出 / 旧版导出 都走这里）---
  const importFromFile = (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
          let parsed: unknown;
          try {
              parsed = JSON.parse(reader.result as string);
          } catch {
              showFeedback('文件解析失败：请确认是 .json 存档文件（不是剧情备份）', 4000);
              return;
          }
          const result = validateImportedSave(parsed);
          if (result.ok === false) {
              // 缺哪个字段要说清楚，而不是一句「格式不正确」
              showFeedback(result.reason, 6000);
              return;
          }
          const tail = result.warn.length > 0 ? `\n${result.warn.join('\n')}` : '';
          showFeedback(isRetro ? `外部数据校验通过，载入中...${tail}` : `存档文件读取成功，载入中...${tail}`, 6000);
          setTimeout(() => {
              onLoad(result.data);
              onClose();
          }, 600);
      };
      reader.onerror = () => showFeedback('文件读取失败：换个文件再试一次', 4000);
      reader.readAsText(file);
  };

  if (isCleanUi) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150">
        <div className="w-full max-w-lg rounded-none border-2 border-[#F59E0B]/85 bg-[#1e293b] text-[#F1F5F9] shadow-[0_24px_60px_rgba(0,0,0,0.75)] overflow-hidden relative">
          <TacticalCorners tone="amber" />
          <div className="px-5 py-4 flex justify-between items-center bg-[#0f172a] hud-hatch border-b border-[#334155]">
            <h2 className="text-base font-bold tracking-wide text-[#F8FAFC] flex items-center gap-2">
              <span aria-hidden="true" className="w-2 h-2 bg-[#F59E0B]" />
              <span>{mode === 'SAVE' ? '保存进度' : '读取进度'}</span>
            </h2>
            <button
              onClick={onClose}
              className="p-1.5 rounded-none border border-transparent text-[#94A3B8] hover:text-[#F59E0B] hover:border-[#F59E0B]/50 hover:bg-[#1e293b] transition-colors"
              aria-label="关闭存档窗口"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>

          {feedback && (
            <div className="mx-5 mt-4 px-3.5 py-2 rounded-none border border-[#22d3ee]/60 bg-[#0f172a] text-[#22d3ee] text-xs font-medium whitespace-pre-line">
              {feedback}
            </div>
          )}

          <div className="p-5 space-y-2.5">
            {slots.map((slot, index) => {
              const placeLabel = slot
                ? getCurrentPlaceLabel(slot.data.currentScreen, slot.data.currentLocationId, LOCATIONS)
                : '';
              return (
                <div
                  key={index}
                  role="button"
                  tabIndex={0}
                  onClick={() => (mode === 'SAVE' ? saveToSlot(index) : loadFromSlot(index))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (mode === 'SAVE') saveToSlot(index);
                      else loadFromSlot(index);
                    }
                  }}
                  className={`w-full p-4 rounded-none border transition-colors text-left cursor-pointer ${
                    slot
                      ? 'bg-[#0f172a] border-[#475569] border-l-[3px] border-l-[#F59E0B]/80 hover:border-[#F59E0B] hover:bg-[#243244]'
                      : 'bg-[#0f172a]/70 border-dashed border-[#475569] hover:border-[#F59E0B]/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <span className="text-[11px] font-bold text-[#F59E0B] block mb-1 font-mono tabular-nums">
                        槽位 0{index + 1}
                      </span>
                      {slot ? (
                        <div>
                          <div className="font-semibold text-sm text-[#F8FAFC] truncate">{slot.data.player.name}</div>
                          <div className="text-xs text-[#CBD5E1] mt-1 tabular-nums">
                            第 {slot.data.player.day} 天 · {placeLabel} · {new Date(slot.timestamp).toLocaleString()}
                          </div>
                        </div>
                      ) : (
                        <span className="text-sm text-[#94A3B8]">
                          {mode === 'SAVE' ? '空槽位 — 点击写入当前进度' : '空槽位'}
                        </span>
                      )}
                    </div>

                    {slot && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => exportSlot(e, index)}
                          title="导出为 .json 存档文件"
                          className="px-2 py-1 rounded-none text-xs text-[#CBD5E1] bg-[#1e293b] hover:text-[#F59E0B] hover:border-[#F59E0B] border border-[#475569] transition-colors"
                        >
                          导出
                        </button>
                        <button
                          type="button"
                          onClick={(e) => deleteSlot(e, index)}
                          className={`px-2 py-1 rounded-none text-xs border transition-colors ${
                            confirmDeleteIdx === index
                              ? 'bg-rose-500/20 border-rose-400 text-rose-200 font-bold'
                              : 'text-[#CBD5E1] bg-[#1e293b] border-[#475569] hover:text-rose-300 hover:border-rose-400/70'
                          }`}
                        >
                          {confirmDeleteIdx === index ? '确认删除' : '删除'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-5 py-4 border-t border-[#334155] bg-[#0f172a] text-center">
            {mode === 'LOAD' && (
              <label className="inline-block mb-2.5 px-4 py-2 text-xs font-bold cursor-pointer transition-colors rounded-none border border-[#F59E0B]/70 text-[#F59E0B] bg-[#1e293b] hover:bg-[#F59E0B] hover:text-[#0f172a]">
                导入本地存档文件 (.json)
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) importFromFile(file);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            <p className="text-[11px] text-[#94A3B8]">
              存档保存在当前浏览器本地，建议定期点击“导出”留存备份（共 {SAVE_SLOT_COUNT} 槽）。
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Styles
  const bgClass = isRetro ? "bg-[#0f172a] border border-[#334155] text-gray-200" : "bg-white border border-slate-200";
  const headerBg = isRetro ? "bg-[#1e293b] border-b border-[#334155]" : "bg-slate-50 border-b border-slate-100";
  const slotClass = (hasData: boolean) => {
      if (isRetro) {
          return hasData
            ? "bg-[#1e293b] border border-[#475569] hover:border-[#22d3ee] hover:shadow-[0_0_15px_rgba(34,211,238,0.2)]"
            : "bg-[#0f172a] border border-dashed border-[#334155] hover:border-[#F59E0B]";
      }
      return hasData
        ? "bg-white border-slate-200 hover:border-cyan-400 hover:shadow-md"
        : "bg-slate-50 border-dashed border-slate-300 hover:border-slate-400";
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className={`w-full max-w-lg rounded-lg shadow-2xl overflow-hidden relative ${bgClass}`}>

        {/* Header */}
        <div className={`p-4 flex justify-between items-center ${headerBg}`}>
          <h2 className={`font-bold tracking-wider flex items-center gap-2 ${isRetro ? 'font-mono text-white uppercase' : 'text-slate-700 font-serif'}`}>
             <span className={`w-2 h-2 rounded-full animate-pulse ${isRetro ? 'bg-[#F59E0B]' : 'bg-cyan-500'}`}></span>
             {mode === 'SAVE' ? (isRetro ? '写入数据 (WRITE)' : '保存进度 (SAVE)') : (isRetro ? '读取数据 (READ)' : '读取进度 (LOAD)')}
          </h2>
          <button onClick={onClose} className={`transition-colors ${isRetro ? 'text-gray-500 hover:text-white' : 'text-slate-400 hover:text-slate-700'}`}>
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        {/* Feedback Toast */}
        {feedback && (
            <div className="absolute top-16 left-0 right-0 z-20 flex justify-center animate-in slide-in-from-top-2 fade-in">
                <div className={`px-4 py-2 rounded border text-xs font-bold shadow-md backdrop-blur-md whitespace-pre-line max-w-[90%] ${isRetro ? 'bg-[#22d3ee]/20 border-[#22d3ee] text-[#22d3ee] font-mono' : 'bg-green-50 text-green-700 border-green-200'}`}>
                    {feedback}
                </div>
            </div>
        )}

        {/* Slots */}
        <div className="p-6 space-y-3">
            {slots.map((slot, index) => (
                <button
                    key={index}
                    onClick={() => mode === 'SAVE' ? saveToSlot(index) : loadFromSlot(index)}
                    className={`w-full p-4 rounded transition-all duration-200 relative group text-left shadow-sm ${slotClass(!!slot)}`}
                >
                    <div className="flex justify-between items-center">
                        <div>
                            <span className={`text-[10px] font-mono font-bold uppercase tracking-widest block mb-1 ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                                记忆槽位 (Memory Slot) 0{index + 1}
                            </span>
                            {slot ? (
                                <div>
                                    <div className={`font-bold text-sm ${isRetro ? 'text-[#22d3ee] font-mono' : 'text-slate-800'}`}>{slot.data.player.name}</div>
                                    <div className={`text-xs font-mono mt-1 ${isRetro ? 'text-gray-400' : 'text-slate-500'}`}>{slot.summary}</div>
                                    <div className={`text-[10px] mt-1 ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                                        LOC: {slot.data.currentLocationId || 'Unknown'}
                                    </div>
                                </div>
                            ) : (
                                <span className={`text-sm italic ${isRetro ? 'text-gray-600 font-mono not-italic uppercase' : 'text-slate-400 font-serif'}`}>
                                    {mode === 'SAVE' ? (isRetro ? '[ 空槽位 - 写入 ]' : '< 点击写入数据 >') : (isRetro ? '[ 无数据 ]' : '< 空数据槽 >')}
                                </span>
                            )}
                        </div>

                        {/* Action Icons */}
                        <div className="opacity-0 group-hover:opacity-100 transition-opacity">
                             {mode === 'SAVE' ? (
                                 <div className={`w-8 h-8 rounded-full flex items-center justify-center border ${isRetro ? 'bg-[#F59E0B]/10 border-[#F59E0B] text-[#F59E0B]' : 'bg-cyan-50 text-cyan-600 border-cyan-100'}`}>
                                     <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" /></svg>
                                 </div>
                             ) : (
                                 slot && (
                                     <div className={`w-8 h-8 rounded-full flex items-center justify-center border ${isRetro ? 'bg-[#22d3ee]/10 border-[#22d3ee] text-[#22d3ee]' : 'bg-green-50 text-green-600 border-green-100'}`}>
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                                     </div>
                                 )
                             )}
                        </div>
                    </div>

                    {/* 导出 / 删除 */}
                    {slot && (
                        <div className="absolute top-2 right-2 flex items-center gap-1 z-10">
                            <div
                                onClick={(e) => exportSlot(e, index)}
                                title="导出为存档文件（拷到别处长期保存，防止清浏览数据全丢）"
                                className={`p-1.5 rounded transition-colors ${isRetro ? 'text-gray-600 hover:text-[#22d3ee]' : 'text-slate-400 hover:text-cyan-600'}`}
                            >
                                 <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V3" /></svg>
                            </div>
                            <div
                                onClick={(e) => deleteSlot(e, index)}
                                title="删除存档"
                                className={`p-1.5 rounded transition-colors ${isRetro ? 'text-gray-600 hover:text-red-500' : 'text-slate-400 hover:text-red-500'}`}
                            >
                                 <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                            </div>
                        </div>
                    )}
                </button>
            ))}
        </div>

        {/* Footer */}
        <div className={`p-4 text-center border-t ${isRetro ? 'bg-[#0f172a] border-[#334155]' : 'bg-slate-50 border-slate-100'}`}>
            {mode === 'LOAD' && (
                <label className={`inline-block mb-3 px-4 py-2 text-xs font-bold cursor-pointer transition-colors rounded border
                    ${isRetro
                        ? 'border-[#22d3ee] text-[#22d3ee] hover:bg-[#22d3ee]/10 font-mono uppercase'
                        : 'border-cyan-200 text-cyan-700 bg-cyan-50 hover:bg-cyan-100'}`}>
                    导入存档文件（编辑器测试存档 / 导出的存档）
                    <input
                        type="file"
                        accept=".json,application/json"
                        className="hidden"
                        onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) importFromFile(file);
                            e.target.value = '';
                        }}
                    />
                </label>
            )}
            <p className={`text-[10px] font-mono ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>
                WHITE TOWER MEMORY BANK SYSTEM · 槽位只存在本机浏览器，
                建议每个槽位右上角↓导出一份 .json 留底（共 {SAVE_SLOT_COUNT} 槽）
            </p>
        </div>
      </div>
    </div>
  );
};
