import React from 'react';
import { RichTextView } from './RichText';
import { useTheme } from '../contexts/ThemeContext';
import { isCleanUiTheme } from '../engine/uiTheme';
import { TacticalCorners } from './TacticalFrame';

interface ResultModalProps {
  log: string;
  onClose: () => void;
}

export const ResultModal: React.FC<ResultModalProps> = ({ log, onClose }) => {
  const { currentTheme } = useTheme();
  const isCleanUi = isCleanUiTheme(currentTheme.id);
  const isDark = currentTheme.mode === 'dark';

  if (isCleanUi) {
    return (
      <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150" onClick={onClose}>
        <div
          className="relative bg-[#1e293b] border-2 border-[#F59E0B]/85 rounded-none p-6 max-w-md w-full shadow-[0_24px_60px_rgba(0,0,0,0.75)] text-[#F1F5F9]"
          onClick={(e) => e.stopPropagation()}
        >
          <TacticalCorners tone="amber" />
          <h3 className="text-base font-bold mb-3 text-[#F59E0B] flex items-center gap-2">
            <span aria-hidden="true" className="w-2 h-2 bg-[#F59E0B]" />
            <span>行动反馈</span>
          </h3>
          <div className="bg-[#0f172a] border border-[#334155] p-4 text-[#E2E8F0] text-sm leading-relaxed mb-5 font-serif">
              <RichTextView text={log} isDark={true} inline={false} paragraphClassName="mb-2 last:mb-0" />
          </div>
          <button
              onClick={onClose}
              className="w-full py-2.5 rounded-none text-sm font-bold bg-[#F59E0B] text-[#0f172a] hover:bg-[#fbbf24] transition-colors"
          >
              确定
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4" onClick={onClose}>
      <div
        className={`p-8 max-w-md w-full shadow-2xl border-l-4 animate-in fade-in zoom-in duration-200 ${
          isDark ? 'bg-slate-900 border-slate-600 text-slate-100' : 'bg-white border-slate-800 text-slate-800'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className={`text-lg font-bold font-serif mb-4 ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>行动反馈</h3>
        <div className={`leading-relaxed mb-6 font-serif ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
            <RichTextView text={log} isDark={isDark} inline={false} paragraphClassName="mb-2 last:mb-0" />
        </div>
        <button 
            onClick={onClose}
            className="w-full bg-slate-800 text-white py-2 hover:bg-slate-700 transition-colors"
        >
            确定
        </button>
      </div>
    </div>
  );
};