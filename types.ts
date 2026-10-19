
export enum LocationId {
  DORM = 'DORM',
  TOWER_HALL = 'TOWER_HALL',
  TRAINING_GROUND = 'TRAINING_GROUND',
  MEDICAL_CENTER = 'MEDICAL_CENTER',
  GARDEN = 'GARDEN',
  WASTELAND = 'WASTELAND',
  CONFINEMENT = 'CONFINEMENT',
  CORRIDOR = 'CORRIDOR',
  BLACK_MARKET = 'BLACK_MARKET',
  SEWER_OUTLET = 'SEWER_OUTLET',
  CENTRAL_COMMAND = 'CENTRAL_COMMAND',
  ILLEGAL_CLINIC = 'ILLEGAL_CLINIC'
}

// --- THEME TYPES ---
export type ThemeId = 'WHITE_TOWER' | 'DEEP_DIVE' | 'RETRO_TERMINAL';

export interface ThemeColors {
    // Backgrounds
    bgMain: string;        // App background (e.g. slate-50 or slate-900)
    bgPanel: string;       // Card/Panel background
    bgPanelDim: string;    // Slightly darker/lighter panel accent
    
    // Text
    textMain: string;
    textMuted: string;
    textHighlight: string; // For very important text
    
    // Borders
    borderMain: string;
    borderHighlight: string;

    // Accents (Generic)
    accentColor: string;      // e.g. text-cyan-600
    accentBg: string;         // e.g. bg-cyan-50
    accentBorder: string;     // e.g. border-cyan-200
    
    // Interactive
    buttonPrimary: string;
    buttonSecondary: string;
    
    // Grid/Texture
    gridOpacity: string;      // class for grid opacity
}

export interface ThemeConfig {
    id: ThemeId;
    name: string;
    description: string;
    mode: 'light' | 'dark'; // Helps with conditional logic for zones
    colors: ThemeColors;
}

export enum CharacterId {
  NONE = 'NONE',
  ALEX = 'ALEX', 
  SAMUEL = 'SAMUEL',
  ZERO = 'ZERO',
  JULIAN = 'JULIAN'
}

export enum WeatherType {
  SUNNY = 'SUNNY',
  RAINY = 'RAINY',
  FOGGY = 'FOGGY',
  STORM = 'STORM'
}

export type ZoneId = 'WHITE_CORE' | 'WARM_HEARTH' | 'IRON_CAGE' | 'GRAY_ZONE';

export interface Memory {
  id: string;
  title: string;
  date: string;
  desc: string;
}

// --- NEW Enums based on requirements ---
// 下面三个「枚举」刻意写成 常量对象 + 字面量联合类型，而不是 enum。
// 原因：编辑器保存时会把角色档案序列化回 content/characters.ts，序列化器输出的是
// 运行时的中文字符串（"哨兵"）。如果是 enum，裸字符串字面量无法赋值给枚举类型，
// 每次保存都会让 tsc 报错；改成联合类型后，"哨兵" 本身就是合法值，保存即类型正确。
// 注意：CharacterId / LocationId 在 engine/unlocks.ts 里用到了反向映射（Xxx['值']），
// 所以那两个仍保持 enum，不要照抄这里的写法。

export const CharacterClass = {
  SENTINEL: '哨兵',
  GUIDE: '向导',
  UNKNOWN: '未知'
} as const;
export type CharacterClass = typeof CharacterClass[keyof typeof CharacterClass];

export const Affiliation = {
  TOWER: '白塔',
  REBELS: '反叛军',
  NEUTRAL: '中立',
  UNKNOWN: '不明'
} as const;
export type Affiliation = typeof Affiliation[keyof typeof Affiliation];

export const BindingStatus = {
  UNBOUND: '未结合',
  TEMPORARY_MARK: '临时标记',
  DEEP_LINK: '深度结合'
} as const;
export type BindingStatus = typeof BindingStatus[keyof typeof BindingStatus];

// --- 角色档案（可视化编辑器可编辑的文案层） ---
// 全部字段可选：不填即不显示，不影响任何既有逻辑。
export interface CharacterProfile {
  age?: string;          // 年龄/外表年龄
  height?: string;       // 身高
  birthday?: string;     // 生日
  likes?: string;        // 喜欢
  dislikes?: string;     // 厌恶
  quote?: string;        // 代表台词
  background?: string;   // 背景经历
  secret?: string;       // 隐藏信息（剧情解锁后用）
}

// --- RECONSTRUCTED CHARACTER INTERFACE ---
export interface Character {
  id: CharacterId;
  
  // --- Section 1: Basic Identity ---
  name: string;
  class: CharacterClass;
  rank: 'S' | 'A' | 'B' | 'UNDEFINED';
  affiliation: Affiliation;
  themeColor: string;
  description: string; // Used as a subtitle
  tags: string[];
  profile?: CharacterProfile; // 可编辑档案条目
  
  // --- Section 2: Core Mechanics ---
  stability: number; // 精神阈值 (0-100)
  compatibility: {
    initial: number; // 初始匹配 (0-100)
    current: number; // 当前契合 (0-100)
  };
  shielding: number; // 精神屏障强度 (0-100)
  pollution: number; // 污染度/狂化值 (0-100, Sentinel only)
  
  // --- Section 3: Mental Entity System ---
  quantumBeast: {
    name: string;
    type: string;
    status: string; // 精神体状态
    description: string;
  };
  resonance: number;  // 感官共鸣度 (0-100)

  // --- Section 4: Relationship Dynamics ---
  obedience: number;      // 臣服度 (0-100)
  paranoia: number;       // 偏执度 (0-100)
  brutality: number;      // 暴戾值 (0-100)
  craving: number;        // 渴求度 (0-100)
  bindingStatus: BindingStatus;
  
  // --- Other ---
  memories: Memory[];
  clearanceLevel: number; 
  condition: string; 
  inhibitorEffect: 'NONE' | 'ACTIVE' | 'WITHDRAWAL';
  sanity: number; // Retained for specific story checks, stability is the main mechanic now.
  notes?: string;
  isConfined?: boolean;
  currentLocationId: LocationId;
}

// --- NEW Player Spirit Interface ---
export interface PlayerSpirit {
  name: string;
  type: string;
  description: string;
}

// --- EXPANDED PlayerStats Interface ---
export interface PlayerStats {
  name: string;
  role: string;
  day: number;
  stamina: number;
  sanity: number;
  
  // 1. 核心基础 (Base)
  rank: 'S' | 'A' | 'B' | 'C' | 'D'; // 精神职阶
  volume: number; // 精神量级 (0-100)
  empathy: number; // 共情阈值 (0-100)
  shielding: number; // 屏障强度 (0-100)
  
  // 2. 养成社交 (Social)
  authority: number; // 支配力 (0-100)
  mildness: number; // 温和度 (0-100)
  merit: number; // 白塔名望 (0-100)
  
  // 3. 核心机制 (Sense)
  spirit: PlayerSpirit; // 精神体
  scent: string; // 信息素
  cleanliness: number; // 清洁度
  keyItems: string[]; // 关键物品/收藏品
}


/** 玩家可变更数值字段 */
export type PlayerStatKey =
    | 'stamina' | 'sanity' | 'volume' | 'empathy' | 'shielding'
    | 'authority' | 'mildness' | 'merit' | 'cleanliness';

/** 角色可变更数值字段 */
export type CharacterStatKey =
    | 'stability' | 'compatibility' | 'shielding' | 'pollution'
    | 'resonance' | 'obedience' | 'paranoia' | 'brutality' | 'craving' | 'sanity';

export interface StatChange {
  target: 'PLAYER' | CharacterId;
  stat: PlayerStatKey | CharacterStatKey;
  value: number;
}

export type ComparisonOp = 'lt' | 'lte' | 'gt' | 'gte' | 'eq';

export interface ActionCondition {
  stat?: keyof PlayerStats;
  flag?: string; // Changed from literal type to string to support dynamic flags
  comparison: ComparisonOp;
  value: number | boolean;
}

// 行动的「特殊效果」标记。
// 写法刻意与 CharacterClass / Affiliation 一致（常量 + 字面量联合，不用 enum）：
// 本轮只做数据侧就位、engine 一个字都不改，标记值要能由 JSON 直接给出。
//
// 【为什么现在加】原本判为「以后做」，但升级信号（用户开始在编辑器里自己改 actions）
// 已命中 —— 先让数据契约就位，等 engine 真正实现时再逐个兑现。
// 【为什么只有这 7 个】rest_on_sofa 不是 special，它只有冷却，走 cooldownHours。
// 【为什么没有 npcId / grantItem / setFlags】INVITE_NPC_TO_DORM / GRANT_ITEM 各只用一次，
// 参数形态未定型；现在加三个没人读的字段 = 在数据契约里埋一个「看起来支持、实际不生效」
// 的假开关，那正是前两批全力堵的静默失效。等真的要实现了再一起加。
export const ACTION_SPECIALS = [
  'DEEP_SLEEP',
  'RESTORE_CLEANLINESS',
  'CLEAR_UNREAD_MAIL',
  'CYCLE_SCENT',
  'VIEW_COLLECTION',
  'INVITE_NPC_TO_DORM',
  'GRANT_ITEM',
] as const;
export type ActionSpecial = typeof ACTION_SPECIALS[number];

export interface LocationAction {
  id: string;
  label: string;
  description: string;
  staminaCost: number;
  timeCost: number; 
  changes: StatChange[];
  resultLog: string; 
  condition?: ActionCondition;
  disabledText?: string;
  /** 特殊效果标记；值必须在 ACTION_SPECIALS 内，非法值会被 validateContent 剔除（降级为普通行动） */
  special?: ActionSpecial;
  /** 冷却小时数（如 rest_on_sofa 的 3 小时）；非数字会被剔除 */
  cooldownHours?: number;
}

export interface GameLocation {
  id: LocationId;
  name: string;
  description: string; 
  narrative: string; 
  themeColor: string;
  zone: ZoneId; 
  openHour: number; 
  closeHour: number; 
  actions: LocationAction[];
  travelStaminaCost: number; 
  entrySanityCost: number;   
}

export interface LogEntry {
  id: string;
  day: number;
  timeStr: string; 
  text: string;
  type: 'narrative' | 'action' | 'system';
  zone?: ZoneId; // Added zone to LogEntry
}

export interface Furniture {
  id: string;
  type: 'sofa' | 'mirror' | 'desk' | 'shower' | 'bed' | 'display_case';
  name: string;
  label: string;
  emoji: string;
  x: number;
  y: number;
  width: number;
  height: number;
  interactionPoint: { x: number, y: number };
  actionIds: string[];
}

export interface GameState {
  currentScreen: 'MAP' | 'LOCATION' | 'DORM';
  player: PlayerStats;
  characters: Record<CharacterId, Character>;
  currentHour: number; 
  currentLocationId: LocationId | null;
  logHistory: LogEntry[];
  weather: WeatherType;
  conversations: Partial<Record<CharacterId, ChatMessage[]>>;
  chatStates: Partial<Record<CharacterId, string>>;
  activeMissionId: string | null;
  actionCooldowns: Record<string, number>;
  hasUnreadMail: boolean;
  playerPosition: { x: number; y: number };
  furniture: Furniture[];
  npcInDorm: CharacterId | null;
  npcPosition: { x: number; y: number } | null;
  npcTargetFurnitureId: string | null;
  flags: Record<string, boolean>; // General purpose flags
  completedEventIds: string[]; // 已完成（已触发并作出选择）的剧情事件 ID，用于 once 事件防重复
}

export type TimeOfDay = string;

// ============================================================
// EVENT / TRIGGER SYSTEM (数据驱动剧情管线)
// 核心循环: 行动 -> 剧情 -> 数值变化 -> 数值阈值 -> 触发新剧情
// 所有剧情内容定义在 content/events.ts，引擎在 engine/ 目录
// ============================================================

/** 数值条件：检查玩家或角色的某项数值 */
export interface StatCondition {
  target: 'PLAYER' | CharacterId;
  stat: string; // PlayerStats 或 Character 的数值字段名
  comparison: ComparisonOp;
  value: number;
}

/** 事件触发所需满足的全部条件（AND 关系，均可选） */
export interface EventConditions {
  stats?: StatCondition[];             // 数值条件列表
  flags?: Record<string, boolean>;     // 要求的 flag 状态
  minDay?: number;                     // 最早第几天
  locationId?: LocationId;             // 要求玩家身处某地
  eventsCompleted?: string[];          // 要求这些剧情事件已完成
}

/**
 * 剧情分类 · 维度二：关系阶段
 * 维度一（角色线 route）由 characterId 自动推导，不单独存字段，避免数据打架。
 */
export type StoryStage = '初识' | '试探' | '羁绊' | '亲密' | '誓约';

export const STORY_STAGES: StoryStage[] = ['初识', '试探', '羁绊', '亲密', '誓约'];

/** 事件触发方式 */
export type EventTrigger =
  | { type: 'ACTION'; actionId: string }        // 执行某个地点行动时触发
  | { type: 'THRESHOLD' }                       // 数值/flag 达成条件即自动触发（核心循环的关键）
  | { type: 'ENTER'; locationId: LocationId };  // 进入某个地点时触发

/** 剧情选项：文本 + 实际数值效果 + 可选的后续事件链 */
export interface EventChoice {
  text: string;
  effectDescription?: string;          // 选项按钮上显示的预期效果提示
  effects?: StatChange[];              // 实际数值变化
  setFlags?: Record<string, boolean>;  // 设置的剧情 flag
  resultText?: string;                 // 选择后写入日志的文本
  nextEventId?: string;                // 紧接着触发的后续事件（事件链）
}

/** 一个完整的剧情事件（数据） */
export interface GameEvent {
  id: string;                          // 全局唯一，如 'MEET_JULIAN'（机器用，界面上以中文标题为主）
  title: string;                       // 中文标题，界面上所有引用都显示它
  characterId: CharacterId;            // 主要互动角色，无则 NONE → 归入「世界线」
  narrative: string;
  choices: EventChoice[];
  trigger: EventTrigger;
  conditions?: EventConditions;        // 额外前置条件
  once?: boolean;                      // 是否只触发一次，默认 true
  stage?: StoryStage;                  // 分类维度二：关系阶段
}

export type LinkerModule = 'MENTAL_SYNC' | 'TOWER_PROTOCOL' | 'FORUM' | 'DATABASE';

export interface ChatMessage {
    id: string;
    sender: 'PLAYER' | CharacterId;
    text: string;
    timestamp: string;
}

export interface ForumPost {
    id: string;
    category: 'GENERAL' | 'HELP' | 'MATCH' | 'GOSSIP';
    authorName: string;
    authorRole: 'SENTINEL' | 'GUIDE' | 'OFFICIAL';
    authorRank?: string; // e.g. "A-Class"
    title: string;
    content: string;
    likes: number;
    replies: number;
    isLiked?: boolean;
    timestamp: string;
}

export interface GrayNetPost {
  id: string;
  author: string;
  title: string;
  content: string;
  isGarbled: boolean;
  sanityCost?: number;
}
