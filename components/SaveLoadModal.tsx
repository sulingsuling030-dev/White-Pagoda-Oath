
import React, { useState, useEffect } from 'react';
import { GameState } from '../types';
import { useTheme } from '../contexts/ThemeContext';

interface SaveLoadModalProps {
  mode: 'SAVE' | 'LOAD';
  currentGameState?: GameState;
  onClose: () => void;
  onLoad: (state: GameState) => void;
}

interface SaveSlot {
  id: number;
  timestamp: number;
  summary: string;
  data: GameState;
}

const STORAGE_KEY = 'WT_SAVES_V2';

export const SaveLoadModal: React.FC<SaveLoadModalProps> = ({ mode, currentGameState, onClose, onLoad }) => {
  const [slots, setSlots] = useState<(SaveSlot | null)[]>([null, null, null]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const { currentTheme } = useTheme();
  const isRetro = currentTheme.id === 'RETRO_TERMINAL';

  useEffect(() => {
    const savedData = localStorage.getItem(STORAGE_KEY);
    if (savedData) {
      try {
        const parsed = JSON.parse(savedData);
        setSlots(parsed);
      } catch (e) {
        console.error("Failed to parse saves", e);
      }
    }
  }, []);

  const saveToSlot = (index: number) => {
    if (!currentGameState) return;
    
    const newSlot: SaveSlot = {
      id: index,
      timestamp: Date.now(),
      summary: `Day ${currentGameState.player.day} - ${new Date().toLocaleTimeString()}`,
      data: currentGameState
    };

    const newSlots = [...slots];
    newSlots[index] = newSlot;
    
    setSlots(newSlots);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newSlots));
    
    setFeedback(isRetro ? `数据已写入扇区 0${index + 1}` : `存档已成功写入槽位 0${index + 1}`);
    setTimeout(() => setFeedback(null), 2000);
  };

  const loadFromSlot = (index: number) => {
    const slot = slots[index];
    if (slot) {
        setFeedback(isRetro ? "读取记忆核心..." : "正在读取记忆数据...");
        setTimeout(() => {
             onLoad(slot.data);
             onClose();
        }, 500);
    }
  };

  const deleteSlot = (e: React.MouseEvent, index: number) => {
      e.stopPropagation();
      if(!window.confirm(isRetro ? "确认删除？此操作不可逆。" : "确定要删除该存档吗？此操作不可逆。")) return;

      const newSlots = [...slots];
      newSlots[index] = null;
      setSlots(newSlots);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newSlots));
  }

  // --- 从文件导入存档（剧情编辑器「测试沙盒」导出的测试存档走这里） ---
  const importFromFile = (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
          try {
              const parsed = JSON.parse(reader.result as string);
              if (!parsed || !parsed.player || !parsed.characters) {
                  setFeedback('文件格式不正确：这不是有效的存档文件');
                  setTimeout(() => setFeedback(null), 2500);
                  return;
              }
              setFeedback(isRetro ? '外部数据校验通过，载入中...' : '存档文件读取成功，载入中...');
              setTimeout(() => {
                  onLoad(parsed as GameState);
                  onClose();
              }, 500);
          } catch {
              setFeedback('文件解析失败：请确认是编辑器导出的 .json 存档');
              setTimeout(() => setFeedback(null), 2500);
          }
      };
      reader.readAsText(file);
  };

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
                <div className={`px-4 py-2 rounded border text-xs font-bold shadow-md backdrop-blur-md ${isRetro ? 'bg-[#22d3ee]/20 border-[#22d3ee] text-[#22d3ee] font-mono' : 'bg-green-50 text-green-700 border-green-200'}`}>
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
                    
                    {/* Delete Button */}
                    {slot && (
                        <div 
                            onClick={(e) => deleteSlot(e, index)}
                            className={`absolute top-2 right-2 p-1.5 transition-colors z-10 ${isRetro ? 'text-gray-600 hover:text-red-500' : 'text-slate-400 hover:text-red-500'}`}
                            title="删除存档"
                        >
                             <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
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
                    导入存档文件（编辑器测试存档）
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
            <p className={`text-[10px] font-mono ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>WHITE TOWER MEMORY BANK SYSTEM</p>
        </div>
      </div>
    </div>
  );
};
