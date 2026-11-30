import React from 'react';
import { RichTextView } from './RichText';
import { useTheme } from '../contexts/ThemeContext';
import { isCleanUiTheme } from '../engine/uiTheme';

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
      <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-150" onClick={onClose}>
        <div
          className="bg-[#1b2944] border border-[#3a5482] rounded-md p-6 max-w-md w-full shadow-2xl text-[#f1f5f9]"
          onClick={(e) => e.stopPropagation()}
        >
          <h3 className="text-base font-semibold mb-3 text-sky-300">行动反馈</h3>
          <div className="text-[#e2e8f0] text-sm leading-relaxed mb-5 font-serif">
              <RichTextView text={log} isDark={true} inline={false} paragraphClassName="mb-2 last:mb-0" />
          </div>
          <button
              onClick={onClose}
              className="w-full py-2 rounded-md text-sm font-semibold bg-[#0284c7] text-white hover:bg-[#0ea5e9] transition-colors"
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