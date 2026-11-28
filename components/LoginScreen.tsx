
import React, { useState, useEffect, useRef } from 'react';

interface LoginScreenProps {
  onLogin: (username: string) => void;
  onOpenLoad: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLogin, onOpenLoad }) => {
  const [step, setStep] = useState<'BOOT' | 'INPUT' | 'CONNECTING'>('BOOT');
  const [username, setUsername] = useState('指挥官');
  const [logs, setLogs] = useState<string[]>([]);
  const logContainerRef = useRef<HTMLDivElement>(null);

  // Boot Sequence Animation - ACCELERATED
  useEffect(() => {
    const bootSequence = [
      "INITIALIZING WHITE TOWER OS KERNEL...",
      "LOADING NEURAL PROTOCOLS...",
      "CHECKING BIOMETRIC SIGNATURE...",
      "CONNECTING TO CENTRAL DOGMA...",
      "STATUS: ONLINE",
      "WAITING FOR USER INPUT..."
    ];

    let delay = 0;
    bootSequence.forEach((text, index) => {
      delay += Math.random() * 40 + 20;
      setTimeout(() => {
        setLogs(prev => [...prev, `[SYS] ${text}`]);
        if (index === bootSequence.length - 1) {
          setTimeout(() => setStep('INPUT'), 100);
        }
      }, delay);
    });
  }, []);

  // Auto-scroll logs
  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs]);

  const handleConnect = () => {
    if (!username.trim()) return;
    setStep('CONNECTING');
    
    const connectSequence = [
      `AUTHENTICATING USER: ${username}...`,
      "VERIFYING GUIDE CLEARANCE: CLASS-A...",
      "ESTABLISHING MENTAL SYNC...",
      "SYNC RATE: 100%",
      "WELCOME BACK, GUIDE."
    ];

    let delay = 0;
    connectSequence.forEach((text, index) => {
      delay += 100;
      setTimeout(() => {
        setLogs(prev => [...prev, `[AUTH] ${text}`]);
        if (index === connectSequence.length - 1) {
          setTimeout(() => onLogin(username), 200);
        }
      }, delay);
    });
  };

  return (
    <div className="fixed inset-0 bg-[#020617] text-cyan-50 font-mono flex flex-col items-center justify-center p-4 z-[50] overflow-hidden select-none">
      {/* Background Effects - Dark Tech */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-slate-900 via-[#020617] to-black pointer-events-none"></div>
      <div className="absolute inset-0 opacity-20 pointer-events-none" style={{ backgroundImage: 'linear-gradient(rgba(6,182,212,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(6,182,212,0.1) 1px, transparent 1px)', backgroundSize: '30px 30px' }}></div>
      <div className="scanline absolute inset-0 pointer-events-none opacity-20"></div>

      <div className="max-w-md w-full relative z-10 flex flex-col gap-6">
        
        {/* Header Logo Area */}
        <div className="text-center space-y-4 mb-4 animate-in fade-in duration-500">
          <div className="w-20 h-20 border-2 border-cyan-500/30 rounded-full mx-auto flex items-center justify-center relative bg-slate-900 shadow-[0_0_30px_rgba(6,182,212,0.2)]">
            <div className="w-16 h-16 border border-cyan-400/20 rounded-full animate-ping absolute"></div>
            <div className="w-16 h-16 border border-cyan-400/20 rounded-full animate-reverse-spin absolute"></div>
            <svg className="w-10 h-10 text-cyan-400 drop-shadow-[0_0_5px_rgba(6,182,212,0.8)]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
          </div>
          <div>
              <h1 className="text-3xl font-bold tracking-[0.3em] text-white text-glitch" data-text="WHITE TOWER">
                WHITE TOWER
              </h1>
              <p className="text-[10px] text-cyan-500/60 tracking-widest uppercase mt-2">Central Neural Command System // v3.0</p>
          </div>
        </div>

        {/* Terminal Log */}
        <div 
          ref={logContainerRef}
          className="h-32 bg-black/50 border border-slate-800 rounded p-3 overflow-y-auto text-[10px] leading-relaxed shadow-inner font-mono backdrop-blur-sm"
        >
          {logs.map((log, i) => (
            <div key={i} className="animate-in slide-in-from-left-2 duration-100">
              <span className="text-slate-600 mr-2">{new Date().toLocaleTimeString('en-GB')}</span>
              <span className="text-cyan-400/80">{log}</span>
            </div>
          ))}
          {step === 'CONNECTING' && (
             <div className="animate-pulse text-cyan-400">_</div>
          )}
        </div>

        {/* Input Form */}
        {step !== 'BOOT' && (
           <div className={`space-y-6 transition-all duration-300 ${step === 'CONNECTING' ? 'opacity-50 pointer-events-none grayscale' : 'opacity-100'}`}>
              
              {/* Login Block */}
              <div className="space-y-4">
                  <div className="space-y-1">
                     <label className="text-xs text-slate-500 uppercase tracking-wider font-bold block ml-1">身份识别代号 (Identity)</label>
                     <div className="relative group">
                        <input 
                          type="text" 
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          className="w-full bg-slate-900/50 border border-slate-700 text-cyan-50 px-4 py-3 rounded focus:outline-none focus:border-cyan-500 focus:shadow-[0_0_15px_rgba(34,211,238,0.2)] transition-all font-serif tracking-widest text-center uppercase placeholder-slate-700 shadow-sm"
                          placeholder="请输入您的代号"
                          spellCheck={false}
                          onKeyDown={(e) => e.key === 'Enter' && handleConnect()}
                        />
                     </div>
                  </div>

                  <div className="flex flex-col gap-3">
                      <button
                        onClick={handleConnect}
                        className="w-full bg-cyan-700 hover:bg-cyan-600 text-white border border-cyan-500/50 py-3 rounded uppercase tracking-[0.2em] font-bold text-sm transition-all duration-300 relative group overflow-hidden shadow-[0_0_15px_rgba(6,182,212,0.3)] hover:shadow-[0_0_25px_rgba(6,182,212,0.5)]"
                      >
                         <span className="relative z-10">建立精神链接 (LINK START)</span>
                      </button>

                      <button
                        onClick={onOpenLoad}
                        className="w-full bg-transparent hover:bg-slate-800 text-slate-500 hover:text-cyan-400 border border-slate-700 py-2 rounded uppercase tracking-widest font-bold text-xs transition-all duration-200 flex items-center justify-center gap-2"
                      >
                         <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                         <span>读取记忆档案 (LOAD MEMORY)</span>
                      </button>
                  </div>
              </div>
           </div>
        )}
        
        {/* Footer */}
        <div className="absolute bottom-4 left-0 right-0 text-center pointer-events-none">
            <p className="text-[9px] text-slate-700 uppercase">未经授权的访问将被视为一级重罪 // White Tower Security Protocol</p>
        </div>
      </div>
    </div>
  );
};
