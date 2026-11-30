
import { 
    PlayerStats, 
    Furniture, ThemeConfig, ThemeId
} from './types';

// ---------------------------------------------------------------
// 内容数据（角色 / 地点）已迁至 content/ 目录，由可视化开发编辑器维护。
// 这里做转发导出，保证既有 `from '../constants'` 的引用全部照常工作。
// ---------------------------------------------------------------
export { INITIAL_CHARACTERS, CHARACTER_ROSTER } from './content/characters';
export { LOCATIONS, getLocationById, ALL_ACTIONS } from './content/locations';

// --- THEME DEFINITIONS ---
export const THEMES: Record<ThemeId, ThemeConfig> = {
    'WHITE_TOWER': {
        id: 'WHITE_TOWER',
        name: '白塔默认',
        description: '标准制式界面 / Standard OS',
        mode: 'light',
        colors: {
            bgMain: 'bg-[#F0F4F8]',
            bgPanel: 'bg-[#F8FAFC]',
            bgPanelDim: 'bg-slate-50',
            textMain: 'text-slate-800',
            textMuted: 'text-slate-500',
            textHighlight: 'text-cyan-700',
            borderMain: 'border-slate-200',
            borderHighlight: 'border-cyan-200',
            accentColor: 'text-cyan-600',
            accentBg: 'bg-cyan-50',
            accentBorder: 'border-cyan-200',
            buttonPrimary: 'bg-cyan-600 hover:bg-cyan-500 text-white',
            buttonSecondary: 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200',
            gridOpacity: 'opacity-[0.4]'
        }
    },
    'DEEP_DIVE': {
        id: 'DEEP_DIVE',
        name: '深渊潜行',
        description: '夜间战术模式 / Night Watch',
        mode: 'dark',
        colors: {
            bgMain: 'bg-[#0f172a]', // Slate 900
            bgPanel: 'bg-[#1e293b]', // Slate 800
            bgPanelDim: 'bg-[#020617]', // Slate 950
            textMain: 'text-slate-200',
            textMuted: 'text-slate-400',
            textHighlight: 'text-emerald-400',
            borderMain: 'border-slate-700',
            borderHighlight: 'border-emerald-700',
            accentColor: 'text-emerald-400',
            accentBg: 'bg-emerald-900/20',
            accentBorder: 'border-emerald-800',
            buttonPrimary: 'bg-emerald-600 hover:bg-emerald-500 text-white',
            buttonSecondary: 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600',
            gridOpacity: 'opacity-[0.1]'
        }
    },
    'RETRO_TERMINAL': {
        id: 'RETRO_TERMINAL',
        name: '重工协议', 
        description: '军工级战术终端 / MIL-SPEC',
        mode: 'dark',
        colors: {
            // Backgrounds: Lighter Gunmetal/Slate instead of pure black for better visibility
            bgMain: 'bg-[#1e293b]', // Slate 800 (Base)
            bgPanel: 'bg-[#334155]', // Slate 700 (Panels)
            bgPanelDim: 'bg-[#0f172a]', // Slate 900 (Deep recessed areas)
            
            // Text: High Contrast Industrial White & Safety Orange
            textMain: 'text-[#F1F5F9]', // Slate 100
            textMuted: 'text-[#94A3B8]', // Slate 400
            textHighlight: 'text-[#F59E0B]', // Amber 500 (Safety Orange)
            
            // Borders: Distinct, thick, functional
            borderMain: 'border-[#475569]', // Slate 600
            borderHighlight: 'border-[#F59E0B]', // Amber 500
            
            // Accents
            accentColor: 'text-[#F59E0B]', // Amber
            accentBg: 'bg-[#1e293b]', 
            accentBorder: 'border-[#F59E0B]', 
            
            // Interactive: Flat, Boxy, Mechanical
            buttonPrimary: 'bg-[#F59E0B] hover:bg-[#D97706] text-black font-bold uppercase tracking-widest border border-white/20 active:translate-y-[1px] transition-none',
            
            // Secondary: Wireframe Style
            buttonSecondary: 'bg-transparent text-[#F59E0B] border-2 border-[#F59E0B] hover:bg-[#F59E0B] hover:text-black font-mono font-bold uppercase', 
            
            gridOpacity: 'opacity-[0.15]'
        }
    },
    'TACTICAL_DARK': {
        id: 'TACTICAL_DARK',
        name: '暗夜机能（新版）',
        description: '深海军蓝机能 · 剧情日志居中 · 统一简明中文',
        mode: 'dark',
        colors: {
            bgMain: 'bg-[#111a2e]',
            bgPanel: 'bg-[#1b2944]',
            bgPanelDim: 'bg-[#162238]',
            textMain: 'text-[#f1f5f9]',
            textMuted: 'text-[#8fa6c9]',
            textHighlight: 'text-[#f8fafc]',
            borderMain: 'border-[#324a73]',
            borderHighlight: 'border-[#38bdf8]/60',
            accentColor: 'text-[#38bdf8]',
            accentBg: 'bg-[#38bdf8]/15',
            accentBorder: 'border-[#38bdf8]/45',
            buttonPrimary: 'bg-[#0284c7] hover:bg-[#0ea5e9] text-white font-semibold',
            buttonSecondary: 'bg-[#223354] hover:bg-[#2a3f66] text-[#f1f5f9] border border-[#3a5482]',
            gridOpacity: 'opacity-0'
        }
    }
};

export const SCENTS = ['薄荷', '雪松', '柑橘', '白檀', '海盐'];

// --- 玩家初始状态 ---
export const INITIAL_PLAYER: PlayerStats = {
  name: '指挥官', 
  role: '首席向导',
  day: 1,
  stamina: 100,
  sanity: 100,
  rank: 'A',
  empathy: 60,
  shielding: 40,
  merit: 10,
  spirit: {
    name: 'Mochi',
    type: '雪貂',
    description: '一只灵巧的精神体'
  },
  scent: SCENTS[0],
  cleanliness: 100,
  keyItems: []
};

// --- 宿舍家具布局 ---
export const INITIAL_FURNITURE: Furniture[] = [
    { id: 'bed', type: 'bed', name: '单人床', label: '床', emoji: '🛏️', x: 50, y: 50, width: 100, height: 100, interactionPoint: { x: 100, y: 125 }, actionIds: ['deep_sleep', 'rest_on_sofa'] },
    { id: 'desk', type: 'desk', name: '工作台', label: '工作台', emoji: '💻', x: 300, y: 50, width: 100, height: 100, interactionPoint: { x: 350, y: 100 }, actionIds: ['process_files'] },
    { id: 'shower', type: 'shower', name: '淋浴间', label: '浴室', emoji: '🚿', x: 50, y: 300, width: 75, height: 75, interactionPoint: { x: 90, y: 340 }, actionIds: ['take_shower'] },
    { id: 'mirror', type: 'mirror', name: '全身镜', label: '镜子', emoji: '🪞', x: 400, y: 300, width: 75, height: 75, interactionPoint: { x: 425, y: 350 }, actionIds: ['check_mirror'] },
    { id: 'sofa', type: 'sofa', name: '休息区', label: '沙发', emoji: '🛋️', x: 200, y: 200, width: 100, height: 100, interactionPoint: { x: 250, y: 250 }, actionIds: ['rest_on_sofa', 'invite_samuel_dorm'] },
    { id: 'display', type: 'display_case', name: '收藏柜', label: '收藏柜', emoji: '🏆', x: 400, y: 150, width: 75, height: 75, interactionPoint: { x: 440, y: 200 }, actionIds: ['view_collection'] },
];
