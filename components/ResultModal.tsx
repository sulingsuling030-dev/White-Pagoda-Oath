import React from 'react';
import { RichTextView } from './RichText';

interface ResultModalProps {
  log: string;
  onClose: () => void;
}

export const ResultModal: React.FC<ResultModalProps> = ({ log, onClose }) => {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/20 backdrop-blur-[2px]" onClick={onClose}>
      <div className="bg-white p-8 max-w-md w-full shadow-2xl border-l-4 border-slate-800 animate-in fade-in zoom-in duration-200">
        <h3 className="text-lg font-bold font-serif mb-4 text-slate-800">行动反馈</h3>
        <div className="text-slate-600 leading-relaxed mb-6 font-serif">
            <RichTextView text={log} isDark={false} inline={false} paragraphClassName="mb-2 last:mb-0" />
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