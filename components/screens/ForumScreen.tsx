
import React, { useState } from 'react';
import { ForumPost } from '../../types';
import { useTheme } from '../../contexts/ThemeContext';
import { isCleanUiTheme } from '../../engine/uiTheme';

const INITIAL_POSTS: ForumPost[] = [
    {
        id: '1',
        category: 'GOSSIP',
        authorName: '匿名哨兵1024',
        authorRole: 'SENTINEL',
        authorRank: 'B',
        title: '有没有人觉得塞缪尔长官最近低气压？',
        content: '昨天在训练场路过，感觉他的精神屏障厚得像城墙一样，是不是又有人违反规定了？吓得我的精神体都不敢出来了。',
        likes: 142,
        replies: 28,
        timestamp: '10分钟前'
    },
    {
        id: '2',
        category: 'HELP',
        authorName: '薄荷软糖',
        authorRole: 'GUIDE',
        authorRank: 'C',
        title: '【求助】刚觉醒，如何控制共情范围？',
        content: '每次去食堂吃饭都能听到隔壁桌哨兵在想什么，真的很吵……有没有前辈教教怎么把屏蔽做得更严实一点？',
        likes: 56,
        replies: 12,
        timestamp: '1小时前'
    },
    {
        id: '3',
        category: 'MATCH',
        authorName: '暴躁老哥',
        authorRole: 'SENTINEL',
        authorRank: 'A',
        title: '寻找临时疏导，匹配度50%以上即可',
        content: '最近任务重，污染指数有点压不住了。不用深度结合，只需要简单的精神梳理。报酬面议，可提供稀有矿石。',
        likes: 89,
        replies: 45,
        timestamp: '3小时前'
    },
    {
        id: '4',
        category: 'GENERAL',
        authorName: '白塔后勤部',
        authorRole: 'OFFICIAL',
        title: '关于本周六全塔精神检修的通知',
        content: '请所有S级及A级人员于本周六上午09:00准时前往医疗中心进行季度精神图景扫描。无故缺席者将扣除当月绩效点数。',
        likes: 1205,
        replies: 0,
        timestamp: '置顶'
    },
    {
        id: '5',
        category: 'GOSSIP',
        authorName: '吃瓜群众',
        authorRole: 'GUIDE',
        authorRank: 'B',
        title: '听说尤利安医生养了一株新植物',
        content: '好像是某种会随着情绪变色的花？好想去花园看看啊，但是尤利安医生好像不太喜欢人多的时候去打扰。',
        likes: 230,
        replies: 67,
        timestamp: '5小时前'
    }
];

export const ForumScreen: React.FC = () => {
    const [posts, setPosts] = useState<ForumPost[]>(INITIAL_POSTS);
    const [activeCategory, setActiveCategory] = useState<'ALL' | 'GENERAL' | 'HELP' | 'MATCH' | 'GOSSIP'>('ALL');
    const { currentTheme } = useTheme();
    const isRetro = currentTheme.id === 'RETRO_TERMINAL';
    const isCleanUi = isCleanUiTheme(currentTheme.id);

    const handleLike = (id: string) => {
        setPosts(prev => prev.map(p => {
            if (p.id === id) {
                return { ...p, likes: p.isLiked ? p.likes - 1 : p.likes + 1, isLiked: !p.isLiked };
            }
            return p;
        }));
    };

    const filteredPosts = activeCategory === 'ALL' ? posts : posts.filter(p => p.category === activeCategory);

    const getRoleBadgeColor = (role: string) => {
        if (isRetro) return 'bg-[#334155] text-gray-300 border-[#475569] rounded-none font-mono';
        switch (role) {
            case 'SENTINEL': return 'bg-red-50 text-red-600 border-red-200';
            case 'GUIDE': return 'bg-emerald-50 text-emerald-600 border-emerald-200';
            case 'OFFICIAL': return 'bg-slate-100 text-slate-600 border-slate-200';
            default: return 'bg-slate-100 text-slate-500';
        }
    };

    const getCategoryLabel = (cat: string) => {
        switch (cat) {
            case 'GENERAL': return '综合';
            case 'HELP': return '求助';
            case 'MATCH': return '匹配';
            case 'GOSSIP': return '闲聊';
            default: return cat;
        }
    };

    if (isCleanUi) {
      return (
        <div className="h-full flex flex-col relative overflow-hidden bg-[#1e293b] text-[#F1F5F9] font-sans">
          <div className="px-5 py-3.5 shrink-0 flex items-center justify-between border-b border-[#334155] bg-[#0f172a]">
            <h1 className="text-base font-bold text-[#F59E0B]">白塔内网论坛</h1>
            <span className="text-xs font-medium text-[#34d399]">白塔内部社区</span>
          </div>

          <div className="flex-1 flex overflow-hidden">
            <aside className="w-52 border-r border-[#334155] bg-[#0f172a] flex-col shrink-0 hidden md:flex">
              <div className="p-3 space-y-1">
                {(['ALL', 'GENERAL', 'GOSSIP', 'HELP', 'MATCH'] as const).map(cat => {
                  const active = activeCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveCategory(cat)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-none text-xs font-bold transition-colors border ${
                        active
                          ? 'bg-[#F59E0B] text-[#0f172a] border-[#F59E0B]'
                          : 'text-[#CBD5E1] hover:bg-[#1e293b] hover:text-[#F59E0B] border-transparent'
                      }`}
                    >
                      {cat === 'ALL' ? '全部主题' : getCategoryLabel(cat)}
                    </button>
                  );
                })}
              </div>
              <div className="mt-auto p-4 border-t border-dashed border-[#334155]">
                <div className="p-3 rounded-none bg-[#1e293b] border border-[#334155] text-xs leading-relaxed text-[#CBD5E1]">
                  <span className="font-bold text-[#F59E0B] block mb-1">社区守则</span>
                  严禁讨论越塔、私奔、量子兽非法改造等违禁话题。
                </div>
              </div>
            </aside>

            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="md:hidden border-b border-[#334155] bg-[#0f172a] p-2 flex gap-2 overflow-x-auto shrink-0">
                {(['ALL', 'GENERAL', 'GOSSIP', 'HELP', 'MATCH'] as const).map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`px-3 py-1.5 rounded-none text-xs font-bold whitespace-nowrap border ${
                      activeCategory === cat
                        ? 'bg-[#F59E0B] text-[#0f172a] border-[#F59E0B]'
                        : 'text-[#94A3B8] border-[#334155]'
                    }`}
                  >
                    {cat === 'ALL' ? '全部' : getCategoryLabel(cat)}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4 custom-scrollbar">
                {filteredPosts.map(post => {
                  const roleAvatarTone =
                    post.authorRole === 'SENTINEL'
                      ? 'bg-rose-950/70 border-rose-500/60 text-rose-300'
                      : post.authorRole === 'GUIDE'
                        ? 'bg-emerald-950/70 border-[#34d399]/60 text-[#34d399]'
                        : 'bg-[#1e293b] border-[#22d3ee]/60 text-[#22d3ee]';
                  return (
                    <div
                      key={post.id}
                      className="rounded-none bg-[#0f172a] border border-[#334155] p-5 transition-colors hover:border-[#F59E0B] group"
                    >
                      <div className="flex justify-between items-start mb-3 gap-3">
                        <div className="flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-none border flex items-center justify-center text-xs font-bold ${roleAvatarTone}`}>
                            {post.authorRole === 'SENTINEL' ? '哨' : post.authorRole === 'GUIDE' ? '导' : '官'}
                          </div>
                          <div>
                            <div className="flex items-baseline gap-2">
                              <span className="text-sm font-bold text-[#F8FAFC]">{post.authorName}</span>
                              {post.authorRank && (
                                <span className="text-xs font-mono text-[#F59E0B] border border-[#334155] px-1">{post.authorRank}级</span>
                              )}
                            </div>
                            <div className="text-xs text-[#94A3B8]">{post.timestamp}</div>
                          </div>
                        </div>
                        <span className="text-xs bg-[#1e293b] border border-[#334155] px-2 py-0.5 text-[#22d3ee] font-semibold shrink-0">{getCategoryLabel(post.category)}</span>
                      </div>

                      <div className="pl-12">
                        <h3 className="text-base font-bold text-[#F59E0B] group-hover:text-white transition-colors mb-1.5">{post.title}</h3>
                        <p className="text-sm leading-relaxed text-[#CBD5E1]">{post.content}</p>
                        <div className="flex items-center gap-5 mt-4 pt-3 border-t border-[#334155]">
                          <button
                            type="button"
                            onClick={() => handleLike(post.id)}
                            className={`flex items-center gap-1.5 text-xs transition-colors ${
                              post.isLiked ? 'text-rose-400' : 'text-[#94A3B8] hover:text-[#F59E0B]'
                            }`}
                          >
                            <svg className={`w-4 h-4 ${post.isLiked ? 'fill-current' : 'fill-none'}`} stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                            </svg>
                            <span className="font-mono tabular-nums">{post.likes}</span>
                          </button>
                          <span className="flex items-center gap-1.5 text-xs text-[#94A3B8]">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                            </svg>
                            <span className="font-mono tabular-nums">{post.replies}</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div className="text-center py-4 text-xs text-[#64748B]">已到底部</div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // --- STYLES ---
    const bgClass = isRetro ? "bg-[#1e293b] text-gray-300 font-mono" : "bg-emerald-50/20 text-slate-700 font-sans";
    const headerClass = isRetro ? "bg-[#0f172a] border-[#1e293b]" : "bg-white border-slate-200 shadow-sm";
    const sidebarClass = isRetro ? "bg-[#0f172a] border-[#1e293b]" : "bg-white/50 border-slate-200";
    // Retro post bg lightened to Slate-800
    const postClass = isRetro 
        ? "bg-[#0f172a] border border-[#334155] hover:border-[#F59E0B] text-gray-200 rounded-none" 
        : "bg-white border-slate-200 hover:border-emerald-300 shadow-sm";
    
    const activeCatClass = isRetro ? "bg-[#F59E0B] text-[#0f172a] font-bold border-[#F59E0B] rounded-none" : "bg-emerald-50 text-emerald-700 border-emerald-100 shadow-sm";
    const inactiveCatClass = isRetro ? "text-gray-400 hover:bg-[#1e293b] hover:text-white border-transparent" : "text-slate-500 hover:bg-emerald-50/50 hover:text-slate-800 border-transparent";

    return (
        <div className={`h-full flex flex-col relative overflow-hidden ${bgClass}`}>
            {/* Header */}
            <div className={`p-4 shrink-0 flex items-center justify-between z-10 border-b ${headerClass}`}>
                <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 flex items-center justify-center border ${isRetro ? 'bg-[#1e293b] border-[#334155] text-[#F59E0B] rounded-none' : 'bg-emerald-50 text-emerald-600 border-emerald-100 rounded'}`}>
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>
                    </div>
                    <div>
                        <h1 className={`text-sm font-bold tracking-wide ${isRetro ? 'text-[#F59E0B] uppercase' : 'text-slate-800'}`}>{isRetro ? 'WT_INTRANET' : '白塔内网论坛'}</h1>
                        <p className={`text-xs font-mono ${isRetro ? 'text-gray-500' : 'text-slate-400'}`}>Zone A // Node #442</p>
                    </div>
                </div>
                <div className={`text-[10px] px-2 py-0.5 border flex items-center gap-1.5 ${isRetro ? 'bg-[#0f172a] text-red-500 border-red-900 rounded-none' : 'text-emerald-600 bg-emerald-50 border-emerald-200 rounded'}`}>
                    <span className={`w-1.5 h-1.5 rounded-full animate-pulse ${isRetro ? 'bg-red-500' : 'bg-emerald-500'}`}></span>
                    监控中 (MONITORED)
                </div>
            </div>

            <div className="flex-1 flex overflow-hidden">
                {/* Sidebar Categories */}
                <div className={`w-24 md:w-56 border-r flex-col shrink-0 hidden md:flex ${sidebarClass}`}>
                    <div className="p-3 space-y-1">
                        {(['ALL', 'GENERAL', 'GOSSIP', 'HELP', 'MATCH'] as const).map(cat => (
                            <button
                                key={cat}
                                onClick={() => setActiveCategory(cat)}
                                className={`w-full text-left px-4 py-3 rounded text-xs font-bold transition-all flex justify-between items-center border
                                    ${activeCategory === cat ? activeCatClass : inactiveCatClass}
                                `}
                            >
                                <span>{cat === 'ALL' ? (isRetro ? '全部主题' : '全部帖子') : getCategoryLabel(cat)}</span>
                                {activeCategory === cat && <span className={`w-1.5 h-1.5 rounded-full ${isRetro ? 'bg-[#0f172a]' : 'bg-emerald-500'}`}></span>}
                            </button>
                        ))}
                    </div>
                    <div className="mt-auto p-4 border-t border-dashed border-gray-700/50">
                         <div className={`p-3 rounded text-[10px] leading-relaxed border ${isRetro ? 'bg-[#0f172a] border-[#334155] text-gray-500 rounded-none' : 'bg-blue-50 border-blue-100 text-blue-600/80'}`}>
                            <span className="font-bold block mb-1">{isRetro ? '> SYS_MSG' : '📢 社区守则'}</span>
                            {isRetro ? '严禁讨论违禁话题。' : '严禁讨论越塔、私奔、量子兽非法改造等违禁话题。'}
                         </div>
                    </div>
                </div>

                {/* Mobile Categories */}
                <div className={`md:hidden absolute top-0 left-0 right-0 border-b p-2 flex gap-2 overflow-x-auto z-20 scrollbar-none ${headerClass}`}>
                     {(['ALL', 'GENERAL', 'GOSSIP', 'HELP', 'MATCH'] as const).map(cat => (
                        <button
                            key={cat}
                            onClick={() => setActiveCategory(cat)}
                            className={`px-3 py-1.5 text-[10px] font-bold whitespace-nowrap border
                                ${activeCategory === cat ? activeCatClass : inactiveCatClass}
                                ${isRetro ? 'rounded-none' : 'rounded-full'}
                            `}
                        >
                            {cat === 'ALL' ? '全部' : getCategoryLabel(cat)}
                        </button>
                    ))}
                </div>

                {/* Feed */}
                <div className={`flex-1 overflow-y-auto p-4 md:p-8 space-y-4 pt-12 md:pt-8 ${isRetro ? 'bg-[#1e293b]' : 'bg-emerald-50/10'}`}>
                    {filteredPosts.map(post => (
                        <div key={post.id} className={`p-5 transition-colors group border ${postClass} ${isRetro ? 'rounded-none' : 'rounded-lg'}`}>
                            {/* Post Header */}
                            <div className="flex justify-between items-start mb-3">
                                <div className="flex items-center gap-3">
                                    <div className={`w-9 h-9 flex items-center justify-center text-[10px] font-bold border ${getRoleBadgeColor(post.authorRole)} ${isRetro ? 'rounded-none' : 'rounded-full'}`}>
                                        {post.authorRole === 'SENTINEL' ? 'S' : post.authorRole === 'GUIDE' ? 'G' : 'O'}
                                    </div>
                                    <div className="flex flex-col">
                                        <div className="flex items-baseline gap-2">
                                            <span className={`text-sm font-bold ${isRetro ? 'text-gray-200' : 'text-slate-800'}`}>{post.authorName}</span>
                                            {post.authorRank && (
                                                <span className={`text-[9px] font-mono border px-1 rounded-sm ${isRetro ? 'border-[#334155] text-gray-500 rounded-none' : 'text-slate-500 border-slate-200'}`}>Lv.{post.authorRank}</span>
                                            )}
                                        </div>
                                        <span className="text-[10px] opacity-50">{post.timestamp}</span>
                                    </div>
                                </div>
                                <span className={`text-[9px] px-2 py-1 font-bold ${
                                    isRetro ? 'bg-[#0f172a] text-gray-400 rounded-none border border-[#334155]' :
                                    (post.category === 'GENERAL' ? 'bg-slate-100 text-slate-500 rounded' :
                                    post.category === 'MATCH' ? 'bg-pink-50 text-pink-600 rounded' :
                                    post.category === 'HELP' ? 'bg-orange-50 text-orange-600 rounded' :
                                    'bg-purple-50 text-purple-600 rounded')
                                }`}>
                                    {getCategoryLabel(post.category)}
                                </span>
                            </div>

                            {/* Post Content */}
                            <div className="pl-12">
                                <h3 className={`text-base font-bold mb-2 transition-colors ${isRetro ? 'text-[#F59E0B] group-hover:text-white' : 'text-slate-800 group-hover:text-emerald-700'}`}>{post.title}</h3>
                                <p className={`text-sm leading-relaxed ${isRetro ? 'text-gray-400 font-mono' : 'text-slate-600 font-serif'}`}>{post.content}</p>

                                {/* Footer Actions */}
                                <div className={`flex items-center gap-5 mt-4 pt-4 border-t ${isRetro ? 'border-[#334155]' : 'border-slate-100'}`}>
                                    <button 
                                        onClick={() => handleLike(post.id)}
                                        className={`flex items-center gap-1.5 text-xs transition-colors ${post.isLiked ? 'text-pink-500' : 'opacity-50 hover:opacity-100'}`}
                                    >
                                        <svg className={`w-4 h-4 ${post.isLiked ? 'fill-current' : 'fill-none'}`} stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" /></svg>
                                        <span>{post.likes}</span>
                                    </button>
                                    <button className={`flex items-center gap-1.5 text-xs transition-colors opacity-50 hover:opacity-100 ${isRetro ? 'hover:text-[#F59E0B]' : 'hover:text-emerald-600'}`}>
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
                                        <span>{post.replies}</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))}

                    <div className="text-center py-6 text-[10px] opacity-30 font-mono">
                        -- End of Feed --
                    </div>
                </div>
            </div>
        </div>
    );
};
