
import React, { useState, useEffect, useRef } from 'react';
import { Character, CharacterId, PlayerStats, StatChange, ChatMessage, ChatOptionData } from '../../types';
import { useTheme } from '../../contexts/ThemeContext';
import { chatTreeOf } from '../../content/chats';
import { RichText } from '../RichText';
import { isCleanUiTheme } from '../../engine/uiTheme';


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
    const isCleanUi = isCleanUiTheme(currentTheme.id);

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
    // 对话树来自 content/data/chats.json（编辑器「角色档案 → 通讯对话」维护）。
    // 角色没有树 = 正常状态（显示「暂无对话」），树里状态死链才是「连接已中断」。
    const chatTree = selectedCharId ? chatTreeOf(selectedCharId) : undefined;
    const hasTree = !!chatTree && Object.keys(chatTree).length > 0;
    const chatNode = hasTree ? chatTree[currentChatState] : undefined;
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

    const handleOptionClick = (option: ChatOptionData) => {
        if (selectedCharId) {
            onSendMessage(selectedCharId, option.text, option.reply, option.nextState, option.changes || []);
        }
    };

    if (isCleanUi) {
      return (
        <div className="h-full flex flex-col md:flex-row overflow-hidden relative bg-[#1e293b] text-[#F1F5F9] font-sans">
          {/* 联系人列表 */}
          <div
            className={`flex-col md:w-72 shrink-0 bg-[#0f172a] border-r border-[#334155] ${
              mobileView === 'LIST' ? 'flex w-full h-full' : 'hidden md:flex'
            }`}
          >
            <div className="px-4 py-3 text-xs font-bold text-[#F59E0B] flex items-center justify-between border-b border-[#334155] shrink-0">
              <span>联系人</span>
              <span className="font-mono tabular-nums text-[#22d3ee]">{characterList.length}</span>
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[#1e293b]">
              {characterList.map(char => {
                const isLocked = lockedIds.includes(char.id);
                if (isLocked) {
                  return (
                    <div
                      key={char.id}
                      className="w-full p-4 flex items-center gap-3.5 cursor-not-allowed select-none opacity-60"
                    >
                      <div className="w-10 h-10 rounded-none bg-[#1e293b] text-[#64748B] border border-[#334155] flex items-center justify-center text-sm font-bold shrink-0">
                        ?
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#94A3B8]">未知信号</div>
                        <div className="text-xs text-[#64748B] mt-0.5">尚未建立链接</div>
                      </div>
                    </div>
                  );
                }

                const lastMsg = conversations[char.id]?.slice(-1)[0];
                const isActive = selectedCharId === char.id;
                return (
                  <button
                    key={char.id}
                    type="button"
                    onClick={() => handleContactSelect(char.id)}
                    className={`w-full p-4 text-left flex items-center gap-3.5 transition-colors border-l-4 ${
                      isActive ? 'bg-[#1e293b] text-[#F8FAFC] border-l-[#F59E0B]' : 'hover:bg-[#1e293b]/70 text-[#CBD5E1] border-l-transparent'
                    }`}
                  >
                    <div className={`w-10 h-10 rounded-none flex items-center justify-center text-sm font-bold text-white shrink-0 border border-[#475569] ${char.themeColor}`}>
                      {char.id === CharacterId.ZERO ? 'Ø' : char.name.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-baseline gap-2 mb-0.5">
                        <span className="text-sm font-bold truncate">{char.name}</span>
                        <span className="text-xs text-[#F59E0B] shrink-0">{char.class}</span>
                      </div>
                      <p className="text-xs text-[#94A3B8] truncate">
                        {lastMsg ? (lastMsg.sender === 'PLAYER' ? `你：${lastMsg.text}` : lastMsg.text) : '无对话记录'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 聊天区 */}
          <div
            className={`flex-col flex-1 relative bg-[#1e293b] ${
              mobileView === 'CHAT' ? 'flex w-full h-full absolute inset-0 z-20 md:static' : 'hidden md:flex'
            }`}
          >
            {selectedChar ? (
              <>
                <div className="px-5 py-3.5 border-b border-[#334155] bg-[#0f172a] shrink-0 flex items-center gap-3.5">
                  <button
                    type="button"
                    onClick={handleBackToList}
                    className="md:hidden px-2.5 py-1 rounded-none text-xs font-semibold bg-[#1e293b] text-[#E2E8F0] border border-[#475569]"
                  >
                    返回
                  </button>
                  <div className={`w-9 h-9 rounded-none flex items-center justify-center text-white text-sm font-bold shrink-0 border border-[#475569] ${selectedChar.themeColor}`}>
                    {selectedChar.name.charAt(0)}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#F59E0B]">{selectedChar.name}</div>
                    <div className="text-xs text-[#34d399]">加密频道</div>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar">
                  <div className="text-center pb-2">
                    <span className="text-xs text-[#94A3B8] bg-[#0f172a] border border-[#334155] px-3 py-1">会话开始</span>
                  </div>
                  {chatHistory.map(msg => (
                    <div key={msg.id} className={`flex items-end gap-3 ${msg.sender === 'PLAYER' ? 'justify-end' : 'justify-start'}`}>
                      {msg.sender !== 'PLAYER' && (
                        <div className={`w-8 h-8 rounded-none flex items-center justify-center text-white text-xs font-bold shrink-0 border border-[#475569] ${characters[msg.sender]?.themeColor}`}>
                          {characters[msg.sender]?.name.charAt(0)}
                        </div>
                      )}
                      <div
                        className={`max-w-[80%] md:max-w-[70%] px-4 py-3 rounded-none text-sm leading-relaxed border ${
                          msg.sender === 'PLAYER'
                            ? 'bg-[#334155] border-[#F59E0B]/70 text-[#FDE68A]'
                            : 'bg-[#0f172a] border-[#334155] text-[#F1F5F9]'
                        }`}
                      >
                        <RichText text={msg.text} inline />
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} className="h-2" />
                </div>

                <div className="p-4 border-t border-[#334155] bg-[#0f172a] shrink-0">
                  {!hasTree ? (
                    <div className="text-center py-3 text-xs text-[#94A3B8]">
                      该角色暂无可用对话，可在可视化开发编辑器中配置。
                    </div>
                  ) : chatNode ? (
                    chatNode.options.length > 0 ? (
                      <div className="space-y-3 max-w-3xl mx-auto">
                        {chatNode.prompt && (
                          <p className="text-center text-xs text-[#F59E0B]">
                            “<RichText text={chatNode.prompt} inline />”
                          </p>
                        )}
                        <div className="grid grid-cols-1 gap-2">
                          {chatNode.options.map((option, index) => (
                            <button
                              key={index}
                              type="button"
                              onClick={() => handleOptionClick(option)}
                              className="w-full text-left px-4 py-3 rounded-none text-sm bg-[#1e293b] hover:bg-[#243244] text-[#F1F5F9] hover:text-[#F59E0B] border border-[#475569] hover:border-[#F59E0B] transition-colors group"
                            >
                              <span className="mr-2.5 font-mono tabular-nums text-xs font-bold text-[#F59E0B]">{index + 1}.</span>
                              <RichText text={option.text} inline />
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="text-center py-3 text-xs text-[#94A3B8]">当前对话节点暂无后续选项。</div>
                    )
                  ) : (
                    <div className="text-center py-3 text-xs text-rose-400">连接已中断</div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-sm text-[#94A3B8]">
                请选择一位联系人开始通讯
              </div>
            )}
          </div>
        </div>
      );
    }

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
                                    <RichText text={msg.text} inline />
                                </div>
                            </div>
                        ))}
                         <div ref={messagesEndRef} className="h-2" />
                    </div>

                    {/* Chat Options / Input Area */}
                    <div className={`p-5 border-t shrink-0 safe-area-bottom ${isRetro ? 'bg-[#0f172a] border-[#1e293b]' : 'bg-white border-slate-200'}`}>
                         {!hasTree ? (
                             <div className="text-center py-4">
                                 <p className={`text-[10px] font-mono uppercase tracking-widest ${isRetro ? 'text-gray-600' : 'text-slate-400'}`}>
                                     // 该角色暂无对话 —— 可在可视化开发编辑器「角色档案 → 通讯对话」中为 TA 创建
                                 </p>
                             </div>
                         ) : chatNode ? (chatNode.options.length > 0 ? (
                             <div className="space-y-4 max-w-3xl mx-auto">
                                <p className={`text-center text-xs italic ${isRetro ? 'text-gray-500 font-mono not-italic' : 'text-slate-400'}`}>
                                    {isRetro ? <>// INCOMING PROMPT: &quot;<RichText text={chatNode.prompt} inline />&quot;</> : <>&quot;<RichText text={chatNode.prompt} inline />&quot;</>}
                                </p>
                                <div className="grid grid-cols-1 gap-2">
                                    {chatNode.options.map((option, index) => (
                                        <button key={index} onClick={() => handleOptionClick(option)} className={`w-full text-left px-5 py-4 text-sm shadow-sm active:scale-[0.99] group ${optionBtnClass}`}>
                                            <span className={`mr-3 font-mono text-xs ${isRetro ? 'text-[#F59E0B] group-hover:text-[#0f172a]' : 'opacity-50'}`}>0{index+1}</span>
                                            <RichText text={option.text} inline />
                                        </button>
                                    ))}
                                </div>
                             </div>
                         ) : (
                             <div className="text-center py-4">
                                 <p className={`text-[10px] font-mono uppercase tracking-widest ${isRetro ? 'text-gray-600' : 'text-slate-400'}`}>
                                     // 这个状态还没有选项 —— 在编辑器里补上，或删掉这个状态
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
