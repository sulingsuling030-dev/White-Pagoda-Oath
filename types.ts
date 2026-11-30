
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
export type ThemeId = 'WHITE_TOWER' | 'DEEP_DIVE' | 'RETRO_TERMINAL' | 'TACTICAL_DARK';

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
  shielding: number; // 心防 (0-100) —— 战斗中降低玩家疏导效率的抗性，不是护盾
  pollution: number; // 侵蚀度 (0-100, Sentinel only) —— 触发疏导战的条件之一

  // --- Section 3: Mental Entity System ---
  quantumBeast: {
    name: string;
    type: string;
    status: string; // 精神体状态
    description: string;
  };

  // --- Section 4: Relationship Dynamics ---
  paranoia: number;       // 固执度 (0-100) —— 剧情走向分叉
  brutality: number;      // 戾气 (0-100) —— 战斗中的攻击力
  craving: number;        // 好感 (0-100) —— 养成主数值 / 剧情门槛
  bindingStatus: BindingStatus;
  
  // --- Other ---
  clearanceLevel: number; 
  condition: string; 
  inhibitorEffect: 'NONE' | 'ACTIVE' | 'WITHDRAWAL';
  notes?: string;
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
  empathy: number; // 疏导力 (0-100) —— 战斗中的输出
  shielding: number; // 屏障 (0-100) —— 战斗中的减伤
  
  // 2. 养成社交 (Social)
  merit: number; // 白塔名望 (0-100)
  
  // 3. 核心机制 (Sense)
  spirit: PlayerSpirit; // 精神体
  scent: string; // 信息素
  cleanliness: number; // 清洁度
  keyItems: string[]; // 关键物品/收藏品
}


/** 玩家可变更数值字段 */
export type PlayerStatKey =
    | 'stamina' | 'sanity' | 'empathy' | 'shielding' | 'merit' | 'cleanliness';

/** 角色可变更数值字段 */
export type CharacterStatKey =
    | 'shielding' | 'pollution' | 'paranoia' | 'brutality' | 'craving';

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
  /**
   * 点这条行动直接进入的战斗（常驻战斗入口，方案 §3.1）。
   * 可选：绝大多数行动不是战斗，写必填会让所有现存地点一起报缺字段。
   *
   * 三件套（已全部落地）：
   *   ① engine 读取点 —— engine/combatEntry.ts 的 combatIdFromAction
   *   ② 校验点     —— validateContent / check-content 的跨文件死链检查
   *   ③ 编辑器写入点 —— editor/combatForm.ts，UI 在「地图地点 → 此处战斗」
   */
  startCombatId?: string;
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

// ---------------------------------------------------------------
// 历法与角色作息（数据本体在 content/data/calendar.json）
//
// 【为什么作息不挂在 Character 上】
// characters 整份进存档（engine/saveSchema.ts 的 SAVE_TOP_LEVEL_KEYS 含
// 'characters'），而读档时 reconcileCharacters 是「存档压过内容」。
// 若把作息挂在 Character 上，用户在编辑器里改的作息会被老档静默覆盖 ——
// 零报错、极难排查。所以作息放 calendar.json 的 schedules，按角色 id 索引。
// 编辑器 UI 仍在角色档案页按角色编辑（用户感知不变），只有落盘位置不同。
//
// 【为什么 SeasonId / FestivalId 是 string 宽类型】
// 做成字面量联合的话，用户每加一个季节/节日都得回来改 types.ts，
// 直接违反「加内容不碰代码」的底线。合法性交给数据层校验（validateCalendar）。
// ---------------------------------------------------------------

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type SeasonId = string;
export type FestivalId = string;

/** 一条规则的「什么时候成立」；不填的维度不参与判定（填了的才检查） */
export interface AppearanceWhen {
  /** 跨午夜靠 from > to 表达：from=22,to=2 即 22:00–02:00 */
  fromHour?: number;
  toHour?: number;
  weekdays?: Weekday[];
  season?: SeasonId;
  festivalId?: FestivalId;
  eventsCompleted?: string[];
  flags?: Record<string, boolean>;
  minDay?: number;
}

/** 一条出现规则：满足条件时他在 locationId；absent=true 表示「他不在场」 */
export interface AppearanceRule {
  locationId?: LocationId;
  absent?: boolean;
  /** 不填 = 常驻命中（特异度 0） */
  when?: AppearanceWhen;
  /** 给用户看的备注，如「工作日夜间值班」 */
  label?: string;
}

export interface Season {
  id: SeasonId;
  name: string;
}

export interface Festival {
  id: FestivalId;
  name: string;
  /** 1-12 */
  month: number;
  /** 1-30（月长固定 30 天） */
  day: number;
  /** 持续天数，默认 1；可跨月 */
  durationDays?: number;
}

/** schedules 按角色 id 索引；值为空数组 = 该角色不配作息（走默认位置） */
export interface CalendarData {
  seasons: Season[];
  festivals: Festival[];
  schedules: Record<string, AppearanceRule[]>;
}

// ============================================================
// 战斗数据契约（第 6 个数据文件 content/data/combats.json）
//
// 形状：顶层 object（version + globals + tiers + encounters）。
// 硬顺序（P1）：必须先有 combats.json 才能改 scripts/check-content.mjs ——
// 那边 readJson 的 readFileSync 在 try 之外，缺文件会直接抛 ENOENT 退出，
// 连「漏登记」都报不出来。
//
// 术语陷阱：shielding 在玩家侧是「屏障」（减伤），在角色侧是「心防」（抗性）。
// 战斗里只有这一个对象（CombatGlobalConfig）同时带 shieldDiv（心防）与
// shieldingDamageScale（屏障），读代码时务必看清除的是哪一个。
// ============================================================

/** 入场门槛：四条触发条件里的 T2 / T3 由这里给出（T1 走事件选项、T4 走 dailyCombatLimit） */
export interface CombatEntry {
  locationId: LocationId;
  /**
   * 走进这个地点时撞见本场遭遇的概率（0–1，随机战斗入口，方案 §3.2）。
   *
   * 可选：缺席 = 「不参与随机」，这是**唯一**表示安全地点的方式。
   * `chance = 0` 是非法值（两条写法表达同一件事，两套表示法必生静默失效），
   * 由 validateContent / check-content 判 error。
   *
   * 三件套（已全部落地）：
   *   ① engine 读取点 —— engine/combatRoll.ts 的 rollEncounter
   *   ② 校验点     —— chance=0 / 负数 / >1 / 非数字 一律 error
   *   ③ 编辑器写入点 —— editor/combatForm.ts 的 setEncounterChance，
   *                    UI 在「地图地点 → 此处战斗 → 遇到它的概率」五档预设
   */
  chance?: number;
  /** 必须严格 > globals.successLine —— 否则会出现「进场即胜利」的零回合战斗 */
  minPollution: number;
  minSanity: number;
}

/**
 * 一个结算块的十个字段。四个块（胜 / 败·理智 / 败·回合 / 撤退）字段完全一致、
 * 全部必填 —— 不做「缺了就不改」的缺省兜底，否则编辑器里看到的和实际生效的
 * 不是一件事，而 0 和「没填」在界面上长得一模一样。
 */
export interface CombatRewards {
  /** 叠加在「本场战斗终值」上；撤退块不生效（填 0） */
  pollutionDelta: number;
  /** 角色好感 */
  craving: number;
  /** 角色固执（不进任何战斗公式，纯剧情分叉） */
  paranoia: number;
  /** 角色戾气 */
  brutality: number;
  /** 玩家疏导力 */
  playerEmpathy: number;
  /** 玩家屏障 */
  playerShielding: number;
  /** 玩家名望 */
  playerMerit: number;
  /** 键为 flag 名，由数据直接给出；engine 原样合并，绝不拼接 */
  setFlags: Record<string, boolean>;
  /** 非 null 时必须能在 events.json 里找到 */
  nextEventId: string | null;
  /** 小时。胜/败 2，撤退 1 */
  timeCost: number;
}

/** 一场遭遇。战斗不得持有任何自己的角色数值副本 —— 敌人数值 100% 读实时档案 */
export interface CombatEncounter {
  /** 全局唯一，小写 snake_case；一律不在 engine/ 里硬编码 */
  id: string;
  title: string;
  characterId: CharacterId;
  startNarrative: string;
  entry: CombatEntry;
  rewards: {
    onWin: CombatRewards;
    onLoseSanity: CombatRewards;
    onLoseTimeout: CombatRewards;
    onRetreat: CombatRewards;
  };
}

/** 侵蚀度分档。唯一作用是决定每回合回涨（一个控件只做一件事，抗性已由角色心防承担） */
export interface CombatTier {
  /** 本档闭区间上界：40 / 60 / 80 / 100 */
  maxPollution: number;
  regen: number;
  label: string;
}

/** 全局系数 16 项，全部必填、无缺省回退（v1.0 起删掉了 dailyCombatLimit） */
export interface CombatGlobalConfig {
  roundLimit: number;
  /** 恒等于 tiers[0].maxPollution（语义＝「压回冷静档」） */
  successLine: number;
  sootheBase: number;
  empathyDiv: number;
  cravingDiv: number;
  /** 角色心防除数（不是玩家屏障） */
  shieldDiv: number;
  sootheMin: number;
  pacifyShieldCut: number;
  pacifyBase: number;
  pacifyCravingDiv: number;
  guardReduce: number;
  guardRecoverBase: number;
  guardRecoverShieldDiv: number;
  damageBase: number;
  brutalityDiv: number;
  /** 玩家屏障除数（不是角色心防） */
  shieldingDamageScale: number;
  // dailyCombatLimit 已删除（v1.0 N5）：不要次数限制，限制来自「付代价」——
  // 进地点耗理智、移动耗体力、战斗本身掉理智。删它顺带消灭了跨天额度错位、
  // dailyCombatLimit=1 时随机永不触发、额度与天数不同批这三类静默失效。
}

export interface CombatData {
  version: number;
  globals: CombatGlobalConfig;
  tiers: CombatTier[];
  encounters: CombatEncounter[];
}

// ============================================================
// 数值显示名（第 7 个数据文件 content/data/labels.json）
//
// 内部字段名（craving / shielding）是给代码看的，玩家看到的是显示名
// （好感 / 心防）。显示名是内容数据 —— 想换个说法只改 JSON，
// 游戏与编辑器同时生效，不碰逻辑代码。
// key 必须与 PlayerStats / Character 的字段名一致；
// 没有对应字段的 key 是「没读者的死内容」（校验报 warn）。
// ============================================================
export interface StatLabelsData {
  version?: number;
  /** 玩家属性显示名：stamina/sanity/empathy/shielding/merit/cleanliness/day → 中文名 */
  player: Record<string, string>;
  /** 角色数值显示名：craving/paranoia/pollution/brutality/shielding → 中文名 */
  characters: Record<string, string>;
}

// --- 战斗运行时（B2 裁定：A′ 方案）---
//
// CombatState **只活在内存里**：不入 GameState、不进存档、不进 SAVE_TOP_LEVEL_KEYS。
// 战斗全程只改这份快照，结算时一次性写回 player.sanity —— 中途关页面 = 这场没打过。

/** 四个指令。字符串字面量联合，不用 enum（R2：enum 装不进 node 的 strip-only 模式） */
export type CombatCommand = 'SOOTHE' | 'GUARD' | 'PACIFY' | 'RETREAT';

/** 三种结局。理智耗尽与回合耗尽同属「败」，靠 loseReason 路由到不同的收益块 */
export type CombatOutcome = 'WIN' | 'LOSE' | 'RETREAT';

/** 「败」的两种成因，决定走 onLoseSanity 还是 onLoseTimeout 收益块 */
export type CombatLoseReason = 'SANITY' | 'TIMEOUT';

export interface CombatState {
  encounterId: string;
  characterId: CharacterId;
  /** 战斗内侵蚀度副本。结算时才写回角色（打了一半不认账） */
  pollution: number;
  /** 进场时的侵蚀度 —— 撤退时回滚到它（进度全部作废，防碎片化刷取） */
  startPollution: number;
  /** 战斗内心防副本。安抚剥的是它，角色档案里的心防在战斗中不被改写 */
  shielding: number;
  /** 玩家理智快照。它就是这场战斗的血条（没有中间血条，v0.1 的 focus 已删） */
  sanity: number;
  /** 当前回合序号，从 1 开始 */
  round: number;
  /** 本回合是否处于屏障 */
  guarded: boolean;
  /** null = 战斗仍在进行 */
  outcome: CombatOutcome | null;
  /** 仅 outcome === 'LOSE' 时有值；另两种结局为 null */
  loseReason: CombatLoseReason | null;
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
  missionStates?: Record<string, MissionRecord>;
  actionCooldowns: Record<string, number>;
  hasUnreadMail: boolean;
  playerPosition: { x: number; y: number };
  furniture: Furniture[];
  npcInDorm: CharacterId | null;
  npcPosition: { x: number; y: number } | null;
  npcTargetFurnitureId: string | null;
  flags: Record<string, boolean>; // General purpose flags
  completedEventIds: string[]; // 已完成（已触发并作出选择）的剧情事件 ID，用于 once 事件防重复
  completedEvaluationIds: string[]; // 已结算过的月度考核节点 ID（格式如 planId#day），防重复触发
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
  | { type: 'ENTER'; locationId: LocationId }   // 进入某个地点时触发
  | { type: 'NONE' };                           // 不自动触发，只由选项的 nextEventId / 战斗收尾的 nextEventId 拉起（后续剧情专用）

/** 剧情选项：文本 + 实际数值效果 + 可选的后续事件链 */
export interface EventChoice {
  text: string;
  effectDescription?: string;          // 选项按钮上显示的预期效果提示
  effects?: StatChange[];              // 实际数值变化
  setFlags?: Record<string, boolean>;  // 设置的剧情 flag
  resultText?: string;                 // 选择后写入日志的文本
  nextEventId?: string;                // 紧接着触发的后续事件（事件链）
  /**
   * 选了它就进入这场疏导战（战斗的唯一入口，T1）。
   * 读取点是 engine/combatEntry.ts 的 combatIdFromChoice ——
   * 刻意抽在能被 node 装进来的纯模块里，不放 eventEngine.ts（那边装不进来，断言跑不到）。
   * 能不能真的开打（T2/T3 两道门槛）由 gateCombat 判，不是这个字段的事。
   */
  startCombatId?: string;
  /** 选了它即在终端派发/接取指定任务 */
  acceptMissionId?: string;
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

// --- 通讯对话树（chats.json，第 8 个数据文件） ---

/** 一个聊天选项：玩家发一句、角色回一句，然后跳到同树内的另一个状态 */
export interface ChatOptionData {
    text: string;               // 玩家发出的消息（按钮文本）
    reply: string;              // 角色的回复
    nextState: string;          // 选完进入的对话状态名（同一棵树内）
    changes?: StatChange[];     // 数值效果（可选）
}

/** 对话树的一个节点（= 一个对话状态） */
export interface ChatNodeData {
    prompt?: string;            // 选项上方展示的角色开场白
    options: ChatOptionData[];
}

/**
 * 一棵对话树：状态名 → 节点。
 * 入口状态名约定为 'initial'（GameState.chatStates 的缺省值就是它）。
 */
export type ChatTreeData = Record<string, ChatNodeData>;

export interface ChatsData {
    version: number;
    /**
     * 角色 id → 对话树。键刻意用 string 而不是 CharacterId 枚举：
     * 增删角色、改枚举都不用动这份数据，孤儿树由校验层 warn、游戏忽略。
     */
    chats: Record<string, ChatTreeData>;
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

// ============================================================
// 月度考核框架（第 9 个数据文件 content/data/evaluations.json）
//
// 低耦合设计：所有周期规则、考核维度、分档条件、奖惩与剧情衔接
// 全部数据驱动，由编辑器维护；engine/evaluations.ts 不硬编码任何数值或字段名。
// ============================================================

export type EvaluationCriterionType =
  | 'PLAYER_STAT'
  | 'CHAR_STAT'
  | 'GROUP_STAT'
  | 'FLAG'
  | 'EVENT_COMPLETED';

export type EvaluationGroupAggregate = 'ALL' | 'ANY' | 'AVG' | 'MAX' | 'MIN' | 'COUNT';

export interface EvaluationGroupFilter {
  /** true = 只统计当前已解锁角色；false/未填 = 全部角色 */
  unlockedOnly?: boolean;
  /** 按职阶筛选（如 哨兵 / 向导），留空不限 */
  characterClass?: string;
  /** 按阵营筛选（如 白塔），留空不限 */
  affiliation?: string;
  /** 排除指定角色 ID */
  excludeCharacterIds?: string[];
}

export interface EvaluationCriterion {
  id: string;
  /** 考核报告中展示给玩家的条目名称 */
  label: string;
  type: EvaluationCriterionType;
  /** PLAYER_STAT 固定 'PLAYER'；CHAR_STAT 填角色 id */
  target?: string;
  /** 数值字段名（来自 PlayerStats 或 Character） */
  stat?: string;
  comparison?: ComparisonOp;
  value?: number;
  /** GROUP_STAT 群体筛选与聚合方式 */
  filter?: EvaluationGroupFilter;
  aggregate?: EvaluationGroupAggregate;
  /** FLAG 检查 */
  flagName?: string;
  flagValue?: boolean;
  /** EVENT_COMPLETED 检查 */
  eventId?: string;
  /** 通过该项获得的权重分（用于按分数分档，默认 1） */
  weight?: number;
  /** 是否为一票否决项（true 时若未通过，标有 requireAllRequired 的高档位不可命中） */
  required?: boolean;
}

export type EvaluationTierTone = 'emerald' | 'cyan' | 'amber' | 'rose' | 'slate';

export interface EvaluationTier {
  id: string;
  label: string;
  tone?: EvaluationTierTone;
  summary: string;
  /** 至少达到多少加权分 */
  minScore?: number;
  /** 至少通过多少项考核条目 */
  minPassed?: number;
  /** 是否要求所有标记 required=true 的条目全部通过（默认 true） */
  requireAllRequired?: boolean;
  /** 通用数值变化（与事件选项/行动同构） */
  changes?: StatChange[];
  /** 可选：调整玩家评级 */
  setRank?: PlayerStats['rank'];
  /** 可选：设置剧情 flag */
  setFlags?: Record<string, boolean>;
  /** 可选：结算确认后紧接着拉起的剧情/任务事件 ID */
  nextEventId?: string | null;
}

export type EvaluationScheduleMode = 'RECURRING' | 'FIXED_DAYS';

export interface EvaluationSchedule {
  mode: EvaluationScheduleMode;
  /** RECURRING: 周期天数（如 30 表示每 30 天） */
  intervalDays?: number;
  /** RECURRING: 首次考核天数（如第 30 天） */
  startDay?: number;
  /** RECURRING: 最多考核次数（0 或不填 = 无限循环） */
  maxOccurrences?: number;
  /** FIXED_DAYS: 固定触发天数列表（如 [15, 30, 60]） */
  days?: number[];
  /** 提前几天在侧栏/日志提醒（0 = 不提前，仅当天） */
  remindDaysBefore?: number;
}

export interface EvaluationPlan {
  id: string;
  title: string;
  description: string;
  enabled: boolean;
  schedule: EvaluationSchedule;
  criteria: EvaluationCriterion[];
  tiers: EvaluationTier[];
  /** 侧栏倒计时短标题（未填则用 title） */
  sidebarLabel?: string;
  /** 临近提醒文案模板，支持 {title}、{days} */
  reminderText?: string;
}

export interface EvaluationsData {
  version: number;
  enabled: boolean;
  plans: EvaluationPlan[];
}

// ============================================================
// 任务系统框架（第 10 个数据文件 content/data/missions.json）
//
// 支持剧情派发与前置条件自动触发、多任务并行、终端手动交付领奖、
// 以及不限时 / 限时（接取后 X 天 / 固定第 X 天）双模式。
// ============================================================

export type MissionCategory = 'MAIN' | 'CHARACTER' | 'SIDE';

export type MissionTriggerMode = 'STORY_ONLY' | 'AUTO';

export type MissionDeadline =
  | { mode: 'NONE' }
  | { mode: 'DAYS_AFTER_ACCEPT'; days: number }
  | { mode: 'FIXED_DAY'; day: number };

export interface MissionObjective {
  id: string;
  label: string;
  /** true 时在任务进行中达成过一次即锁定完成（地点抵达类建议开启） */
  sticky?: boolean;
  conditions: EventConditions;
}

export interface MissionOutcome {
  changes?: StatChange[];
  setFlags?: Record<string, boolean>;
  nextEventId?: string | null;
  logText?: string;
}

export interface MissionDefinition {
  id: string;
  title: string;
  category: MissionCategory;
  sender: string;
  characterId?: CharacterId;
  description: string;
  enabled: boolean;
  triggerMode: MissionTriggerMode;
  triggerConditions?: EventConditions;
  deadline: MissionDeadline;
  objectives: MissionObjective[];
  rewards: MissionOutcome;
  onExpire?: MissionOutcome;
}

export interface MissionsData {
  version: number;
  missions: MissionDefinition[];
}

export type MissionRuntimeStatus = 'ACTIVE' | 'CLAIMED' | 'EXPIRED';

export interface MissionRecord {
  status: MissionRuntimeStatus;
  acceptedDay: number;
  acceptedHour: number;
  deadlineDay?: number;
  completedObjectiveIds?: string[];
  claimedDay?: number;
  expiredDay?: number;
  unread?: boolean;
}


