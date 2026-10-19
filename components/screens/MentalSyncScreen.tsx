
import React, { useState, useEffect, useRef } from 'react';
import { Character, CharacterId, PlayerStats, StatChange, ChatMessage } from '../../types';
import { useTheme } from '../../contexts/ThemeContext';

interface ChatOption {
    text: string;
    response: string;
    nextState: string;
    changes?: StatChange[];
}

interface ChatNode {
    prompt?: string;
    options: ChatOption[];
}

type ChatTree = Record<string, ChatNode>;

const chatTrees: Record<CharacterId, ChatTree> = {
    [CharacterId.ALEX]: {
        'initial': {
            prompt: '有事？',
            options: [
                { text: '没什么，就是想和你说说话。', response: '……无聊。', nextState: 'initial', changes: [{ target: CharacterId.ALEX, stat: 'obedience', value: 2 }] },
                { text: '听说你最近在训练场很烦躁。', response: '和你无关。别多管闲事。', nextState: 'initial', changes: [{ target: CharacterId.ALEX, stat: 'brutality', value: 1 }, { target: CharacterId.ALEX, stat: 'obedience', value: -1 }] },
            ]
        }
    },
    [CharacterId.SAMUEL]: {
        'initial': {
            prompt: '有何贵干？',
            options: [
                { text: '向您问好，指挥官。', response: '收到了。白塔的秩序需要每个人恪尽职守。', nextState: 'initial', changes: [{ target: CharacterId.SAMUEL, stat: 'obedience', value: 2 }, { target: 'PLAYER', stat: 'merit', value: 1 }] },
                { text: '你似乎总是在忙。', response: '维持这座塔的运转需要付出代价。', nextState: 'initial' },
                { text: '你的精神屏障很完美。', response: '谢谢。完美的屏障是抵御一切混乱的基础。', nextState: 'initial', changes: [{ target: CharacterId.SAMUEL, stat: 'obedience', value: 1 }, { target: CharacterId.SAMUEL, stat: 'paranoia', value: 2 }] },
            ]
        }
    },
    [CharacterId.JULIAN]: {
        'initial': {
            prompt: '你联系我了…我很开心。',
            options: [
                { text: '你今天感觉怎么样？', response: '看到你的消息，感觉好多了。你呢，今天累不累？', nextState: 'initial', changes: [{ target: CharacterId.JULIAN, stat: 'craving', value: 3 }] },
                { text: '花园里的花还好吗？', response: '它们都很好，就像我一样，都在等着你来看我们。', nextState: 'initial', changes: [{ target: CharacterId.JULIAN, stat: 'craving', value: 2 }] },
            ]
        }
    },
    [CharacterId.ZERO]: {
        'initial': {
            prompt: '……你是谁。',
            options: [
                { text: '一个想了解你的人。', response: '……了解？在底层，了解是奢侈品，也是最危险的东西。', nextState: 'initial', changes: [{ target: CharacterId.ZERO, stat: 'paranoia', value: 2 }] },
                { text: '你上次提到的“幽灵”是什么？', response: '不该问的别问。', nextState: 'initial' },
            ]
        }
    },
    [CharacterId.NONE]: {} as ChatTree,
};


export const PrivateCommsScreen: React.FC<{
    characters: Record<CharacterId, Character>;
    player: PlayerStats;
    onSendMessage: (characterId: CharacterId, playerMessage: string, characterResponse: string, nextState: string, changes: StatChange[]) => void;
    conversations: Partial<Record<CharacterId, ChatMessage[]>>;
    chatStates: Partial<Record<CharacterId, string>>;
    /** 未解锁角色：通讯录中显示为"未知信号"，不可发起会话 */
    lockedIds?: CharacterId[];
}> = ({ characters, player, onSendMessage, conversations, chatStates, lockedIds = [] }) => {
    
    const { currentTheme } = useTheme();
    const isRetro = currentTheme.id === 'RETRO_TERMINAL';

    const characterList = (Object.values(characters) as Character[]).filter(c => c.id !== CharacterId.NONE);
    
    const [selectedCharId, setSelectedCharId] = useState<CharacterId | null>(null);
    const [mobileView, setMobileView] = useState<'LIST' | 'CHAT'>('LIST');

    useEffect(() => {
        if (window.matchMedia("(min-width: 768px)").matches && !selectedCharId && characterList.length > 0) {
            setSelectedCharId(characterList[0].id);
        }
    }, []);

    const chatHistory = selectedCharId ? conversations[selectedCharId] || [] : [];
    const currentChatState = selectedCharId ? chatStates[selectedCharId] || 'initial' : 'initial';
    const chatNode = selectedCharId ? chatTrees[selectedCharId]?.[currentChatState] : undefined;
    const selectedChar = selectedCharId ? characters[selectedCharId] : undefined;

    const messagesEndRef = useRef<HTMLDivElement>(null);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    useEffect(() => {
        if (mobileView === 'CHAT' || window.innerWidth >= 768) {
            scrollToBottom();
        }
    }, [chatHistory, mobileView, selectedCharId]);

    const handleContactSelect = (id: CharacterId) => {
        setSelectedCharId(id);
        setMobileView('CHAT');
    };

    const handleBackToList = () => {
        setMobileView('LIST');
    };

    const handleOptionClick = (option: ChatOption) => {
        if (selectedCharId) {
            onSendMessage(selectedCharId, option.text, option.response, option.nextState, option.changes || []);
        }
    };

    // --- STYLES ---
    const bgClass = isRetro ? "bg-[#1e293b] text-gray-200" : "bg-violet-50/20";
    const sidebarClass = isRetro ? "bg-[#0f172a] border-r border-[#1e293b]" : "bg-slate-50 border-r border-slate-200";
    const headerClass = isRetro ? "bg-[#0f172a] text-[#F59E0B] border-[#1e293b]" : "bg-white text-slate-500 font-serif border-slate-200";
    
    const itemClass = (isActive: boolean) => {
        if (isRetro) return isActive ? "bg-[#F59E0B] text-[#0f172a] border-l-4 border-[#fff] font-bold" : "hover:bg-[#1e293b] text-gray-400 border-l-4 border-transparent hover:text-white";
        return isActive ? "bg-violet-50 border-violet-200 text-slate-900" : "hover:bg-slate-50 border-slate-50 text-slate-600";
    }
    
    const chatPaneClass = isRetro ? "bg-[#1e293b]" : "bg-slate-50/50";
    
    const messagePlayerClass = isRetro 
        ? "bg-[#334155] border border-[#475569] text-[#F59E0B] font-mono rounded-none tracking-wide" 
        : "bg-violet-600 border-violet-700 text-white rounded-br-none font-serif";
    
    const messageOtherClass = isRetro 
        ? "bg-[#0f172a] border border-[#1e293b] text-gray-300 font-mono rounded-none" 
        : "bg-white text-slate-700 rounded-bl-none border-slate-200 font-serif";
    
    const optionBtnClass = isRetro 
        ? "bg-[#0f172a] hover:bg-[#F59E0B] text-gray-300 hover:text-[#0f172a] border border-[#334155] hover:border-[#F59E0B] font-mono rounded-none transition-colors duration-0"
        : "bg-white hover:bg-violet-50 text-slate-700 hover:text-violet-700 border border-slate-300 hover:border-violet-300 rounded-lg font-serif";

    return (
        <div className={`h-full flex flex-col md:flex-row animate-in fade-in duration-500 overflow-hidden relative ${bgClass}`}>
            
            {/* Contact List Pane */}
            <div className={`
                flex-col md:w-72 shrink-0
                ${mobileView === 'LIST' ? 'flex w-full h-full' : 'hidden md:flex'}
                ${sidebarClass}
            `}>
                <div className={`p-4 text-xs uppercase tracking-widest flex items-center justify-between shrink-0 border-b ${isRetro ? 'border-[#1e293b] bg-[#0f172a] text-[#94A3B8]' : 'border-slate-200 bg-white'}`}>
                    <span>活跃链接 (Active Links)</span>
                    <span className="font-mono">{characterList.length}</span>
                </div>
                <div className={`flex-1 overflow-y-auto custom-scrollbar ${isRetro ? 'bg-[#0f172a]' : 'bg-white'}`}>
                    {characterList.map(char => {
                        const isLocked = lockedIds.includes(char.id);
                        if (isLocked) {
                            return (
                                <div key={char.id}
                                    className={`w-full p-4 flex items-center gap-4 border-b cursor-not-allowed select-none opacity-60 ${isRetro ? 'border-[#1e293b]' : 'border-slate-50'}`}
                                    title="未知信号：尚未建立链接"
                                >
                                    <div className={`w-10 h-10 flex items-center justify-center text-sm font-bold shrink-0 ring-2 ${isRetro ? 'bg-[#1e293b] text-gray-600 ring-[#1e293b] rounded-none' : 'bg-slate-200 text-slate-400 rounded-full ring-white'}`}>
                                        ?
                                    </div>
                                    <div className="flex-1 min-w-0 text-left">
                                        <h3 className={`font-bold text-sm leading-tight tracking-widest ${isRetro ? 'text-gray-600 font-mono' : 'text-slate-400 font-serif'}`}>未知信号</h3>
                                        <p className={`text-xs truncate mt-1 ${isRetro ? 'text-gray-700 font-mono' : 'text-slate-400'}`}>ENCRYPTED // 尚未建立链接</p>
                                    </div>
                                </div>
                            );
                        }
                        const lastMsg = conversations[char.id]?.slice(-1)[0];
                        const isActive = selectedCharId === char.id;
                        return (
                            <button key={char.id} onClick={() => handleContactSelect(char.id)}
                                className={`w-full p-4 text-left flex items-center gap-4 transition-colors border-b ${isRetro ? 'border-[#1e293b]' : 'border-slate-50'} ${itemClass(isActive)}`}
                            >
                                <div className="relative">
                                    <div className={`w-10 h-10 flex items-center justify-center text-sm font-bold ${char.themeColor} shrink-0 ring-2 ${isRetro ? 'ring-[#1e293b] rounded-none text-white' : 'rounded-full ring-white shadow-sm'}`}>
                                        {char.id === CharacterId.ZERO ? 'Ø' : char.name.charAt(0)}
                                    </div>
                                    {chatStates[char.id] !== 'initial' && <div className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-green-500 border-2 ${isRetro ? 'border-[#0f172a] rounded-sm' : 'border-white rounded-full'}`}></div>}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex justify-between items-baseline mb-1">
                                        <h3 className={`font-bold text-sm leading-tight truncate ${isRetro ? 'font-mono' : 'font-serif'}`}>{char.name}</h3>
                                        <span className="text-[10px] opacity-60 font-mono uppercase tracking-wider">{char.class}</span>
                                    </div>
                                    <p className={`text-xs truncate ${isActive ? 'opacity-90' : 'opacity-60'}`}>
                                        {lastMsg ? (lastMsg.sender === 'PLAYER' ? `你: ${lastMsg.text}` : lastMsg.text) : '无记录'}
                                    </p>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Chat Window Pane */}
            <div className={`
                flex-col flex-1 relative
                ${mobileView === 'CHAT' ? `flex w-full h-full absolute inset-0 z-20 md:static md:inset-auto ${isRetro ? 'bg-[#1e293b]' : 'bg-white'}` : `hidden md:flex ${chatPaneClass}`}
            `}>
                {selectedChar ? (
                <>
                    {/* Chat Header */}
                    <div className={`p-4 border-b shrink-0 flex items-center gap-4 shadow-sm z-10 backdrop-blur-sm ${headerClass}`}>
                        <button onClick={handleBackToList} className={`md:hidden p-1.5 -ml-2 rounded-full transition-colors ${isRetro ? 'text-gray-400 hover:text-white' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'}`}>
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                        </button>
                        <div className={`w-9 h-9 flex items-center justify-center text-white text-sm font-bold ${selectedChar.themeColor} shrink-0 ${isRetro ? 'rounded-none border border-white/20' : 'rounded-full'}`}>
                            {selectedChar.name.charAt(0)}
                        </div>
                        <div>
                             <h2 className={`font-bold text-base leading-tight ${isRetro ? 'text-[#F59E0B] font-mono tracking-wide uppercase' : 'text-slate-800 font-serif'}`}>{selectedChar.name}</h2>
                             <div className="flex items-center gap-2 mt-0.5">
                                 <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></span>
                                 <span className={`text-[10px] opacity-70 font-mono uppercase tracking-widest ${isRetro ? 'text-green-500' : ''}`}>加密连接 (Secure)</span>
                             </div>
                        </div>
                    </div>

                    {/* Chat Messages */}
                    <div className="flex-1 overflow-y-auto p-5 space-y-4 scroll-smooth custom-scrollbar">
                        <div className="text-center mb-6">
                            <span className={`text-[10px] px-3 py-1 font-mono uppercase tracking-wider ${isRetro ? 'bg-[#0f172a] text-[#94A3B8] border border-[#334155]' : 'bg-slate-100 text-slate-500 rounded-full'}`}>会话开始</span>
                        </div>

                        {chatHistory.map(msg => (
                            <div key={msg.id} className={`flex items-end gap-3 animate-in slide-in-from-bottom-2 duration-300 ${msg.sender === 'PLAYER' ? 'justify-end' : 'justify-start'}`}>
                                {msg.sender !== 'PLAYER' && <div className={`w-8 h-8 flex items-center justify-center text-white text-[10px] font-bold ${characters[msg.sender]?.themeColor} shrink-0 shadow-sm ${isRetro ? 'rounded-none opacity-80' : 'rounded-full'}`}>{characters[msg.sender]?.name.charAt(0)}</div>}
                                <div className={`
                                    max-w-[80%] md:max-w-[70%] p-4 text-sm leading-relaxed shadow-sm
                                    ${msg.sender === 'PLAYER' ? messagePlayerClass : messageOtherClass}
                                `}>
                                    {msg.text}
                                </div>
                            </div>
                        ))}
                         <div ref={messagesEndRef} className="h-2" />
                    </div>

                    {/* Chat Options / Input Area */}
                    <div className={`p-5 border-t shrink-0 safe-area-bottom ${isRetro ? 'bg-[#0f172a] border-[#1e293b]' : 'bg-white border-slate-200'}`}>
                         {chatNode ? (chatNode.options.length > 0 ? (
                             <div className="space-y-4 max-w-3xl mx-auto">
                                <p className={`text-center text-xs italic ${isRetro ? 'text-gray-500 font-mono not-italic' : 'text-slate-400'}`}>
                                    {isRetro ? `// INCOMING PROMPT: "${chatNode.prompt}"` : `"${chatNode.prompt}"`}
                                </p>
                                <div className="grid grid-cols-1 gap-2">
                                    {chatNode.options.map((option, index) => (
                                        <button key={index} onClick={() => handleOptionClick(option)} className={`w-full text-left px-5 py-4 text-sm shadow-sm active:scale-[0.99] group ${optionBtnClass}`}>
                                            <span className={`mr-3 font-mono text-xs ${isRetro ? 'text-[#F59E0B] group-hover:text-[#0f172a]' : 'opacity-50'}`}>0{index+1}</span>
                                            {option.text}
                                        </button>
                                    ))}
                                </div>
                             </div>
                         ) : (
                             <div className="text-center py-4">
                                 <p className={`text-[10px] font-mono uppercase tracking-widest ${isRetro ? 'text-gray-600' : 'text-slate-400'}`}>
                                     // 该角色暂无对话树数据，可在可视化开发编辑器中补充
                                 </p>
                             </div>
                         )) : (
                             <div className="text-center py-4">
                                 <p className={`text-xs font-mono uppercase tracking-widest ${isRetro ? 'text-red-500 bg-red-900/10 py-2 border border-red-900/30' : 'text-slate-400'}`}>[ 连接已中断 ]</p>
                             </div>
                         )}
                    </div>
                </>
                ) : (
                    <div className={`flex-1 flex flex-col items-center justify-center font-serif gap-4 opacity-50 ${isRetro ? 'text-[#94A3B8] font-mono' : 'text-slate-400'}`}>
                         <div className={`w-20 h-20 flex items-center justify-center ${isRetro ? 'bg-[#0f172a] text-[#334155] border-2 border-dashed border-[#334155]' : 'bg-slate-100 text-violet-300 rounded-full'}`}>
                            <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
                         </div>
                        <p className="uppercase tracking-widest text-sm">{isRetro ? '等待信号...' : '请选择一个频道建立精神连接'}</p>
                    </div>
                )}
            </div>
        </div>
    );
};
