
import React, { useState, useEffect } from 'react';
import { PlayerStats, StatChange, GrayNetPost } from '../../types';

const POSTS: GrayNetPost[] = [
    { id: 'p2', author: 'ANONYMOUS', title: 'REQ: S-Class Sentinel Data', content: '高价收购S级哨兵失控时的脑波图谱。不用问来源，只看数据。联络代码：[Encrypted]', isGarbled: true, sanityCost: 5 },
    { id: 'p3', author: 'GHOST', title: 'The "Eye" of the Tower', content: '核心枢纽的监控协议存在底层逻辑漏洞。他们在监视我们，但谁在监视他们？', isGarbled: false },
    { id: 'p4', author: 'VIRUS', title: 'FREE_DOPAMINE_INJECTION', content: '点此链接，获得前所未有的脑叶抚触体验 >> DOWNLOAD_NOW', isGarbled: false },
];

interface MarketItem {
    id: string;
    name: string;
    code: string;
    seller: string;
    desc: string;
    cost: { merit: number; money?: number };
    sanityCost: number;
    stock: number;
    flag: string;
}

const MARKET_ITEMS: MarketItem[] = [
    {
        id: 'item_1',
        name: '高纯度抑制剂 (Type-X)',
        code: 'ITEM_0xA9',
        seller: 'APOTHECARY',
        desc: '非法合成药剂。能强制中断哨兵的感官过载，但会对神经造成不可逆的微损伤。',
        cost: { merit: 5 }, 
        sanityCost: 5,
        stock: 1,
        flag: 'trade_inhibitor_started'
    }
];

export const GrayNetScreen: React.FC<{ 
    player: PlayerStats; 
    onStatChange: (changes: StatChange[], logText?: string) => void;
    onUpdateFlag: (flag: string, value: boolean) => void;
    flags: Record<string, boolean>;
}> = ({ player, onStatChange, onUpdateFlag, flags }) => {
    const [activeTab, setActiveTab] = useState<'INTEL' | 'MARKET'>('INTEL');
    const [decrypted, setDecrypted] = useState<Record<string, boolean>>({});
    const [bootLine, setBootLine] = useState(0);

    // Initial "Connect" effect
    useEffect(() => {
        const interval = setInterval(() => {
            setBootLine(prev => (prev < 3 ? prev + 1 : prev));
        }, 200);
        return () => clearInterval(interval);
    }, []);

    const handleDecrypt = (post: GrayNetPost) => {
        if(player.sanity >= (post.sanityCost || 0)) {
            const changes: StatChange[] = [{ target: 'PLAYER', stat: 'sanity', value: -(post.sanityCost || 0) }];
            onStatChange(changes, `> DECRYPTING PACKET... SUCCESS.\n> SANITY COMPROMISED (-${post.sanityCost})`);
            setDecrypted(prev => ({ ...prev, [post.id]: true }));
        } else {
             onStatChange([], `> ERROR: MENTAL STABILITY CRITICAL. DECRYPTION ABORTED.`);
        }
    };
    
    const handleInitiateTrade = (item: MarketItem) => {
        if (flags[item.flag]) {
             onStatChange([], `> ERROR: TRANSACTION PENDING. PROCEED TO [SEWER_OUTLET] FOR EXCHANGE.`);
             return;
        }

        if(player.merit >= item.cost.merit) {
            const changes: StatChange[] = [
                { target: 'PLAYER', stat: 'merit', value: -item.cost.merit },
                { target: 'PLAYER', stat: 'sanity', value: -item.sanityCost },
            ];
            onUpdateFlag(item.flag, true);
            onStatChange(changes, `> CONTRACT ESTABLISHED.\n> COST: ${item.cost.merit} CREDIT.\n> ALERT: OFFLINE RENDEZVOUS REQUIRED AT [SEWER_OUTLET].`);
        } else {
            onStatChange([], `> ACCESS DENIED: INSUFFICIENT REPUTATION.`);
        }
    }

    // Decorator for random hex strings
    const RandomHex = () => <span className="opacity-30 select-none text-[8px] font-mono absolute top-2 right-2">{Math.random().toString(16).substr(2, 8).toUpperCase()}</span>;

    return (
        <div className="relative h-full flex flex-col bg-black text-[#ff3333] font-mono text-sm overflow-hidden p-1">
            {/* CRT Effects */}
            <div className="absolute inset-0 bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%),linear-gradient(90deg,rgba(255,0,0,0.06),rgba(0,255,0,0.02),rgba(0,0,255,0.06))] z-0 pointer-events-none bg-[length:100%_2px,3px_100%] pointer-events-none opacity-20"></div>
            <div className="absolute inset-0 bg-[radial-gradient(circle,transparent_60%,#000_120%)] pointer-events-none z-10"></div>
            
            {/* Header / Status Bar */}
            <div className="relative z-20 flex justify-between items-center border-b border-[#ff3333]/30 p-3 bg-[#1a0505] shrink-0 shadow-[0_0_15px_rgba(255,0,0,0.1)]">
                <div className="flex flex-col">
                    <h1 className="text-lg font-bold tracking-[0.2em] text-glitch text-[#ff3333]" data-text="GRAY_NET://DAEMON">GRAY_NET://DAEMON</h1>
                    <div className="flex items-center gap-2 text-[10px] text-[#ff3333]/60">
                        <span className="animate-pulse">●</span>
                        <span>CONNECTION: UNSECURED</span>
                        <span>IP: MASKED</span>
                    </div>
                </div>
                <div className="text-right hidden sm:block">
                    <div className="text-[10px] opacity-50">SESSION_ID</div>
                    <div className="font-bold">{Math.floor(Date.now() / 1000).toString(16).toUpperCase()}</div>
                </div>
            </div>

            {/* Content Container */}
            <div className="relative z-20 flex-1 flex flex-col md:flex-row overflow-hidden">
                
                {/* Navigation (Sidebar) */}
                <div className="md:w-48 bg-[#0a0000]/80 border-b md:border-b-0 md:border-r border-[#ff3333]/20 flex md:flex-col shrink-0">
                    <button 
                        onClick={() => setActiveTab('INTEL')}
                        className={`flex-1 md:flex-none text-left p-4 hover:bg-[#ff3333]/10 transition-all border-r md:border-r-0 md:border-l-4 ${activeTab === 'INTEL' ? 'border-[#ff3333] bg-[#ff3333]/5 text-white' : 'border-transparent text-[#ff3333]/50'}`}
                    >
                        true
                        <div className="text-[9px] opacity-60">ENCRYPTED_FEEDS</div>
                    </button>
                    <button 
                        onClick={() => setActiveTab('MARKET')}
                        className={`flex-1 md:flex-none text-left p-4 hover:bg-[#ff3333]/10 transition-all border-r md:border-r-0 md:border-l-4 ${activeTab === 'MARKET' ? 'border-[#ff3333] bg-[#ff3333]/5 text-white' : 'border-transparent text-[#ff3333]/50'}`}
                    >
                        true
                        <div className="text-[9px] opacity-60">ILLEGAL_ASSETS</div>
                    </button>
                    
                    {/* Decorative Terminal Output at bottom of sidebar */}
                    <div className="hidden md:block mt-auto p-4 text-[9px] opacity-30 leading-tight break-all">
                        {`> TRACE_ROUTE: ${bootLine > 0 ? 'INIT' : '...'}
> PROXY_CHAIN: ${bootLine > 1 ? 'ESTABLISHED' : '...'}
> PACKET_LOSS: 0.04%
> PING: 402ms
> _`}
                    </div>
                </div>

                {/* Main Viewport */}
                <div className="flex-1 overflow-y-auto p-4 md:p-6 custom-scrollbar relative">
                    
                    {/* Background Noise Image/Pattern */}
                    <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: 'url("data:image/svg+xml,%3Csvg viewBox=\'0 0 200 200\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'noiseFilter\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.65\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23noiseFilter)\'/%3E%3C/svg%3E")' }}></div>

                    {activeTab === 'INTEL' && (
                        <div className="space-y-6 max-w-3xl">
                            <div className="text-xs opacity-50 mb-4 pb-2 border-b border-[#ff3333]/20 flex justify-between">
                                <span>Directory: /public/leaks</span>
                                <span>{POSTS.length} FILES FOUND</span>
                            </div>

                            {POSTS.map((post, idx) => (
                                <div key={post.id} className="relative group border border-[#ff3333]/20 bg-[#100505] p-1 hover:border-[#ff3333]/50 transition-colors">
                                    <RandomHex />
                                    {/* Header Line */}
                                    <div className="flex items-center gap-2 bg-[#ff3333]/10 p-2 mb-2">
                                        <span className="text-xs font-bold text-white">[{idx.toString().padStart(3, '0')}]</span>
                                        <span className="text-[#ff3333] font-bold text-xs uppercase tracking-wider">{post.title}</span>
                                        <span className="ml-auto text-[9px] bg-[#ff3333] text-black px-1 font-bold">{post.author}</span>
                                    </div>

                                    {/* Body */}
                                    <div className="p-2 pt-0">
                                        {post.isGarbled && !decrypted[post.id] ? (
                                            <div className="flex flex-col gap-2">
                                                <div className="font-mono text-xs text-[#ff3333]/60 break-all leading-relaxed blur-[0.5px] select-none">
                                                    {post.content.split('').map(c => Math.random() > 0.5 ? String.fromCharCode(33 + Math.random() * 90) : c).join('')}
                                                </div>
                                                <button 
                                                    onClick={() => handleDecrypt(post)}
                                                    className="mt-2 w-full border border-dashed border-[#ff3333]/40 hover:border-[#ff3333] hover:bg-[#ff3333]/10 text-[#ff3333] py-2 text-xs font-bold flex items-center justify-center gap-2 group-hover:animate-pulse"
                                                >
                                                    <span>[ EXECUTE_DECRYPTION_PROTOCOL ]</span>
                                                    <span className="opacity-50">COST: {post.sanityCost} SAN</span>
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="text-xs text-[#ff3333]/90 leading-relaxed font-sans border-l-2 border-[#ff3333]/40 pl-3">
                                                {decrypted[post.id] ? (
                                                    <>
                                                        <span className="text-green-500 block mb-1 text-[10px]">{'>'} DECRYPTION COMPLETE:</span>
                                                        <span>联络方式：jackdaw@gray.net</span>
                                                    </>
                                                ) : (
                                                    post.content
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    
                                    {/* Footer */}
                                    <div className="mt-2 flex justify-end">
                                        <span className="text-[8px] opacity-30">HASH: {Math.random().toString(36).substring(7)}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {activeTab === 'MARKET' && (
                        <div className="space-y-6 max-w-3xl">
                             <div className="bg-[#ff0000]/10 border-l-2 border-[#ff3333] p-3 text-xs text-[#ff3333]/80 mb-6 font-sans">
                                <strong className="text-white block mb-1">WARNING: UNREGULATED ZONE</strong>
                                所有交易记录已被混淆。请在建立物理连接（线下）前确认环境安全。白塔监控等级：<span className="animate-pulse font-bold">HIGH</span>
                            </div>

                            <div className="grid gap-4">
                                {MARKET_ITEMS.map(item => (
                                    <div key={item.id} className="relative border border-[#ff3333]/30 bg-black hover:bg-[#1a0505] transition-colors p-4 flex flex-col md:flex-row gap-4 group">
                                        {/* Glitch Overlay on Hover */}
                                        <div className="absolute inset-0 bg-[#ff3333] opacity-0 group-hover:opacity-5 pointer-events-none mix-blend-overlay transition-opacity"></div>
                                        
                                        {/* Image Placeholder */}
                                        <div className="w-full md:w-24 h-24 bg-[#0a0000] border border-[#ff3333]/20 flex flex-col items-center justify-center shrink-0 relative overflow-hidden">
                                            <div className="absolute inset-0 grid grid-cols-4 grid-rows-4 opacity-20">
                                                {[...Array(16)].map((_,i) => <div key={i} className="border-[0.5px] border-[#ff3333]/50"></div>)}
                                            </div>
                                            <svg className="w-8 h-8 text-[#ff3333]/50" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
                                            <div className="absolute bottom-1 right-1 text-[8px] text-[#ff3333]/50">{item.code}</div>
                                        </div>

                                        {/* Info */}
                                        <div className="flex-1">
                                            <div className="flex justify-between items-start mb-2">
                                                <h3 className="text-base font-bold text-white group-hover:text-[#ff3333] transition-colors">{item.name}</h3>
                                                <span className="text-[10px] border border-[#ff3333]/30 px-1 text-[#ff3333]/60">STOCK: {item.stock}</span>
                                            </div>
                                            <div className="text-[10px] text-[#ff3333]/50 mb-2 font-bold tracking-wider">{'>'} VENDOR: {item.seller}</div>
                                            <p className="text-xs text-[#ff3333]/80 leading-relaxed font-sans">{item.desc}</p>
                                        </div>

                                        {/* Actions */}
                                        <div className="w-full md:w-40 shrink-0 flex flex-col justify-center gap-2 border-t md:border-t-0 md:border-l border-[#ff3333]/20 pt-4 md:pt-0 md:pl-4">
                                            <div className="flex justify-between text-xs text-[#ff3333]/70">
                                                <span>COST:</span>
                                                <span className="text-white font-bold">{item.cost.merit} M</span>
                                            </div>
                                            <div className="flex justify-between text-xs text-[#ff3333]/70 mb-2">
                                                <span>RISK:</span>
                                                <span className="text-white font-bold">{item.sanityCost} SAN</span>
                                            </div>

                                            {flags[item.flag] ? (
                                                <button disabled className="w-full py-2 bg-[#ff3333]/10 text-green-500 border border-green-500/50 text-[10px] font-bold tracking-wider flex items-center justify-center gap-1 cursor-not-allowed">
                                                    <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></span>
                                                    ACTIVE
                                                </button>
                                            ) : (
                                                <button 
                                                    onClick={() => handleInitiateTrade(item)}
                                                    className="w-full py-2 bg-[#ff3333] hover:bg-[#cc0000] text-black font-bold text-[10px] tracking-widest uppercase transition-all hover:shadow-[0_0_10px_rgba(255,0,0,0.5)] clip-path-slant"
                                                    style={{ clipPath: 'polygon(10% 0, 100% 0, 100% 90%, 90% 100%, 0 100%, 0 10%)' }}
                                                >
                                                    INJECT_CREDIT
                                                </button>
                                            )}
                                            
                                            {flags[item.flag] && (
                                                <div className="text-[9px] text-center text-green-400/80 animate-bounce mt-1">
                                                    {'>'} DROP_POINT: SEWER
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};
