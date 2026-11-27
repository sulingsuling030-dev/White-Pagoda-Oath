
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
  /**
   * 点这条行动直接进入的虫潮战（第 9 数据文件，与疏导战完全隔离）。
   * 与 startCombatId 并列、互不串：分流由 engine/tideEntry.ts 的 routeBattleIntent 唯一判定。
   * 读取点：tideIdFromAction（纯模块，node 装得进来）。虫潮 UI/编辑器写入点在后续轮次接。
   */
  startTideId?: string;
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
  actionCooldowns: Record<string, number>;
  hasUnreadMail: boolean;
  playerPosition: { x: number; y: number };
  furniture: Furniture[];
  npcInDorm: CharacterId | null;
  npcPosition: { x: number; y: number } | null;
  npcTargetFurnitureId: string | null;
  flags: Record<string, boolean>; // General purpose flags
  completedEventIds: string[]; // 已完成（已触发并作出选择）的剧情事件 ID，用于 once 事件防重复
  // combatDaily 已删除（v1.0 N5）：不保留 null / 缺省值占位。
  // 删字段是**丢弃式**的 —— 老存档里那份由 saveSchema 的顶层白名单自然剥掉，
  // 不发明任何兼容分支（v3 从未对外发布，没有需要兼容的老档）。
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
  /**
   * 选了它就进入这场虫潮战（第 9 数据文件，与疏导战完全隔离）。
   * 与 startCombatId 并列、互不串：分流由 engine/tideEntry.ts 的 routeBattleIntent 唯一判定。
   * 读取点：tideIdFromChoice（纯模块，node 装得进来）。
   */
  startTideId?: string;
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
// 虫潮战斗数据契约（第 9 个数据文件 content/data/tides.json）
//
// 规则内核与精神域疏导战完全隔离：独立引擎 tideCombat.ts / tideEntry.ts，
// 独立入口字段 startTideId，独立 A′ 快照 TideCombatState（只活内存、不入 GameState）。
//
// 【R2】所有指令 / 结局 / 档位 / 攻击模式都是字符串字面量联合，不用 enum ——
//       enum 在 node --experimental-strip-types 下装不进来（verify-combat 已钉死）。
// 【角色增删低耦合】凡按角色索引的配置一律 Record<string, …>，键为角色 id 字符串，
//       不绑 CharacterId 枚举：加角色无配置=合法缺省，删角色孤儿 warn，改名迁键。
// ============================================================

/** 虫潮四条指令（疏导语义=稳住友军，不是攻击；FOCUS 集火为可砍进阶项，P1 不启用） */
export type TideCommand = 'STRIKE' | 'GUARD' | 'SOOTHE' | 'RETREAT';

/** 服从度三档 */
export type ObeyTier = 'OBEY' | 'DISCOUNT' | 'DEFY';

/** 虫潮攻击模式（侵蚀上升的触发源全部来自它） */
export type AttackPattern = 'BITE' | 'MIST' | 'SHRIEK';

/** 抗命行为类型：浪费行动 / 自身侵蚀↑ / 误伤友军 */
export type TideDefyKind = 'WASTE' | 'SELF_POLLUTION' | 'FRIENDLY_FIRE';

/** 胜 / 败（三成因）/ 撤退 */
export type TideOutcome = 'WIN' | 'LOSE' | 'RETREAT';

/** 「败」的三种成因，决定走哪个收益块 */
export type TideLoseReason = 'SANITY' | 'LINE' | 'TIMEOUT';

/**
 * 「胜」的两种成因（v2.2 教程必胜保底）：
 *   CLEARED  = 清完虫潮（⑩ 正常判胜）
 *   HELD_OUT = 教程战回合耗尽判胜（guaranteedWin=true 时 round>roundLimit 的兜底，
 *              教学目标已全部展示完毕，不该因「没打死」在教学关失败）
 */
export type TideWinReason = 'CLEARED' | 'HELD_OUT';

/** 哨兵站位（P2 才生效，P1 退化为无站位平均承伤） */
export type TidePosition = 'FRONT' | 'MID' | 'REAR';

/** 门槛过滤的写死原因码，UI 查 labels 显示中文 */
export type TideReasonCode = 'CRAVING_TOO_LOW' | 'POLLUTION_TOO_HIGH' | 'PARANOIA_TOO_HIGH';

/** gateTide 的开战门槛失败原因码 */
export type TideGateReason =
    | 'UNKNOWN_TIDE'   // startTideId 在 tides.json 里查不到（数据死链）
    | 'NOT_UNLOCKED'   // 未解锁（每月事件 once / unlocks 条件）
    | 'LOW_SANITY'     // 玩家理智不够撑
    | 'OUT_OF_WINDOW'; // 不在备战窗口内

/** 表1：全局配置（BASE + 5 系数 + 三档阈值 + 编队位 + 回合上限 + 防线初值 + 备战窗口 + 增强公式开关） */
export interface TideGlobalConfig {
    base: number;
    kCraving: number;
    kEmpathy: number;
    kParanoia: number;
    kPollution: number;
    tierObey: number;
    tierDiscount: number;
    teamSize: number;
    roundLimit: number;
    lineInit: number;
    prepWindowDays: number;
    masteryOn: boolean;
    masteryW1: number;
    masteryW2: number;
}

/** 虫潮三档战术阵（v2.0 两层指令·第一层：全队战术阵，每回合三选一） */
export type TideFormId = 'ASSAULT' | 'AEGIS' | 'SKIRMISH';

/** 数值→定位映射（v2.0 §2.3.4：输出位/护塔位/协同位；判定优先级 OUTPUT > GUARD > SYNERGY） */
export type TideRole = 'OUTPUT' | 'GUARD' | 'SYNERGY';

/** 协同战术四条（v2.0 §2.3.5） */
export type TideSynergyId = 'PINCER' | 'DOUBLE_SOOTHE' | 'ROTATE' | 'STEADY';

/** 表15：战术阵配置（系数全部可配，效果只乘在指令效果层、绝不进服从度公式） */
export interface TideFormConfig {
    formId: TideFormId;
    name: string;
    outputScale: number;        // 全队输出系数（强攻1.2 / 守护0.6 / 游猎0.9）
    outputRoleBonus: number;    // 输出位在该阵的额外系数（强攻1.2，其余1.0）
    lineDamageScale: number;    // 防线承伤系数（强攻1.1 / 守护0.6）
    sanityScale: number;        // 理智冲击系数（守护0.7，其余1.0）
    pollutionScale: number;     // 全队侵蚀增幅系数（游猎0.6，其余1.0）
    defyDrag: number;           // 抗命拖累系数（强攻0.8；游猎1.0=不拖累全阵）
    defySanityScale: number;    // 该阵有人抗命时的理智冲击系数（守护0.8）
    holdPollutionScale: number; // 专守(HOLD)者本回合侵蚀增幅系数（0.5）
    tutorialUnlocked: boolean;  // 教程关是否解锁（formsLocked：教程只开强攻/守护）
}

/** 表15b：定位阈值（v2.0 §2.3.4，全部可配） */
export interface TideRoleThresholds {
    outputRoleMinBrutality: number; // 戾气 ≥ 此值 → 输出位（建议 60，区间 50–70）
    guardRoleMaxPollution: number;  // 侵蚀 ≤ 此值 → 护塔位候选（建议 40，区间 30–50）
    guardRoleMaxParanoia: number;   // 且固执 ≤ 此值（建议 70）
    synergyMinCraving: number;      // 全队最高好感且 ≥ 此值 → 协同位（建议 50）
}

/** 表16：协同战术配置 + 单哨兵脆弱性 */
export interface TideSynergyConfig {
    pincerScale: number;            // 夹击：两名输出位伤害合计 ×1.3（1.2–1.5）
    pincerSynergyBonus: number;     // 协同位在场发动夹击时全队输出再 +N（0.05）
    doubleSootheMaxTargets: number; // 双导：同时疏导目标数（2），体力成本自然 ×2
    rotatePollutionScale: number;   // 交替掩护：行动者侵蚀增幅 ×0.7（0.6–0.8）
    steadyReduce: number;           // 全阵稳压：守护阵减伤额外 +N（0.10）
    steadyGuardBonus: number;       // 协同位在守护阵：护塔位减伤再 +N（0.03）
    soloLineHit: number;            // 单哨兵失能 → 防线直接吃一次冲击（建议 10，区间 5–15）
}

/** 表17：虫潮血条呈现配置 */
export interface TideHpConfig {
    presentationMode: 'AGGREGATE' | 'WAVE_LOCAL';
    perUnit: number;             // 剩余虫量折算：N = ceil(总剩余耐久 / perUnit)
    waveBannerTemplate: string;  // 波次节点文案模板，{N} = 波号
}

/** 表18：日志信息层级配置（§5.4：必进日志清单 / 只飘字清单，两清单互斥） */
export interface TideLogConfig {
    logEvents: string[];
    floatEvents: string[];
    logLineMaxLength: number;    // 每条 ≤1 行的截断长度（字符数）
}

/** 表2：羁绊分档 —— 只有 minCraving / label / strengthScale 三字段，绝无 obeyBonus（第五轮拍板删除） */
export interface TideBondTier {
    minCraving: number;
    label: string;
    strengthScale: number;
}

/** 表3：抗命行为（指令×三档 → 行为类型 / 效果 / 文案） */
export interface TideDefy {
    kind: TideDefyKind;
    changes: StatChange[];
    log: string;
}
/** 键 = `${command}_${tier}`，如 STRIKE_OBEY / STRIKE_DEFY */
export type TideDefyTable = Record<string, TideDefy>;

/** 表13：战场疏导规则（指定目标 + 限时窗口 + 有限降幅 + 成本） */
export interface TideSootheRules {
    sootheWindowRounds: number;   // 窗口回合数，整数 1–3（硬上限 3）
    soothePerRound: number;       // 每回合对目标侵蚀 −D
    sootheStaminaCost: number;    // 体力成本 C
    sootheObeyBonus: number;      // 窗口期该目标服从度 +B（另一机制，非羁绊加成）
}

/** 表14：侵蚀上升与失能阈值 */
export interface TidePollutionRising {
    biteGain: number;        // BITE 单体侵蚀增幅
    mistGain: number;        // MIST 全队侵蚀增幅
    disableThreshold: number;// 侵蚀 ≥ 此值 → 本场失能（≠ 抗命）
    pollutionMin: number;    // 侵蚀下限（0）
    pollutionMax: number;    // 侵蚀上限（100）
}

/** 表5c：每场强度 */
export interface TideStrength {
    waveCount: number;
    durabilityPerWave: number;
    attackScale: number;
}

/** 表5b：每场上场门槛 */
export interface TideEligibility {
    minCraving: number;
    maxPollution: number;
    maxParanoia: number;
}

/** 表6：波次脚本 */
export interface TideWave {
    index: number;
    durability: number;
    pattern: AttackPattern;
    scale: number;
    announce: string;
}

/** 表7：一个结算块（五块字段一致）。perSentinelChanges 禁止 pollution 项（侵蚀走结束值写回） */
export interface TideRewardBlock {
    perSentinelChanges: Record<string, StatChange[]>;
    playerChanges: StatChange[];
    lineDelta: number;
    setFlags: Record<string, boolean>;
    nextEventId: string | null;
    timeCost: number;
}

/** 五结局收益块 */
export interface TideRewards {
    onWin: TideRewardBlock;
    onLoseSanity: TideRewardBlock;
    onLoseLine: TideRewardBlock;
    onLoseTimeout: TideRewardBlock;
    onRetreat: TideRewardBlock;
}

/** 表12：教程覆盖（按角色 id 字符串索引）——独立参数块，不读当前档案值 */
export interface TideTutorialOverride {
    forceCommand?: TideCommand;
    obeyOverride?: number;
    statOverrides?: Record<string, number>;
    pollutionOverride?: number;      // 教程侵蚀覆盖值：≥ disableThreshold → 开局失能
    sootheTeachingTarget?: boolean;  // 疏导教学目标：强制引导【疏导】该兵
}

/** 教程战专用参数块：固定 3 人强制上场、必胜、教学三档 */
export interface TideTutorialSetup {
    forcedRoster: string[];
    guaranteedWin: boolean;
    teachingTiers: number;
}

/** 表9：教程分步脚本（v2.0 渐进式：S1–S14 + S6e 纠错步；旧"每回合提示"字段保留兼容） */
export interface TideTutorialStep {
    round?: number;              // 旧口径：绑定回合（新口径步骤可缺省）
    hint: string;                // 提示语原文（玩法案 §3.4）
    forceCommand?: TideCommand;
    /** v2.0 新增：步骤 id（S1…S14 / S6e），呈现层与完成判定用 */
    stepId?: string;
    /** 步骤时点：FORM 战前编队 / BATTLE 回合内 / RESULT 结算 */
    phase?: 'FORM' | 'BATTLE' | 'RESULT';
    /** 界面只亮什么：区域键（roster/cards/forms/orders/synergy/log/hp/continue/result/stat:<id>:<key>） */
    target?: string;
    /** 完成判定（字段化）：CONFIRM_ROSTER / CLICK_HIGHLIGHT / SELECT_FORM:<id> /
     *  SOOTHE:<targetId> / CONTINUE / ROUND_DONE / SYNERGY:<id> / END_TUTORIAL */
    expectedAction?: string;
    /** 纠错提示：完成判定失败时就地显示、不报错不跳步（S6e 等纠错步必填） */
    correctiveHint?: string;
}

/** 表8：哨兵编队元数据（按角色 id 字符串索引） */
export interface TideSentinelMeta {
    position: TidePosition;
    tags: string[];
    availableAtStart: boolean;
}

/** 一场虫潮（表5+6+7+9+12） */
export interface TideEncounter {
    id: string;
    title: string;
    tutorial: boolean;
    isMain: boolean;
    minDay: number;
    startNarrative: string;
    strength: TideStrength;
    eligibility: TideEligibility;
    eligibilityOverrides: Record<string, Partial<TideEligibility>>;
    sootheRulesOverride?: Partial<TideSootheRules>;
    pollutionRisingOverride?: Partial<TidePollutionRising>;
    tutorialOverrides: Record<string, TideTutorialOverride>;
    tutorialSetup?: TideTutorialSetup;
    waves: TideWave[];
    rewards: TideRewards;
    tutorialSteps: TideTutorialStep[];
}

/** tides.json 顶层 object（第 9 个数据文件） */
export interface TideData {
    version: number;
    globals: TideGlobalConfig;
    bondTiers: TideBondTier[];
    defyBehaviors: TideDefyTable;
    sootheRules: TideSootheRules;
    pollutionRising: TidePollutionRising;
    tides: TideEncounter[];
    sentinelMeta: Record<string, TideSentinelMeta>;
    labels: Record<string, string>;
    /** 表15：战术阵配置（v2.0 新增；引擎对缺失数据有合法缺省） */
    forms?: TideFormConfig[];
    /** 表15b：定位阈值 */
    roleThresholds?: TideRoleThresholds;
    /** 表16：协同战术 + soloLineHit */
    synergy?: TideSynergyConfig;
    /** 表17：虫潮血条呈现 */
    hpConfig?: TideHpConfig;
    /** 表18：日志层级 */
    logConfig?: TideLogConfig;
}

// ---- 战斗运行时（A′：TideCombatState 只活内存，不入 GameState / 存档）----

/** 玩家快照。shielding = 玩家屏障（减伤，不是角色心防） */
export interface TidePlayerSnapshot {
    empathy: number;
    sanity: number;
    stamina: number;
    shielding: number;
}

/** 哨兵战斗内快照。刻意不含角色 shielding —— 心防休眠，断言检查快照无该字段 */
export interface TideSentinelSnapshot {
    characterId: string;        // 角色 id 字符串，引擎零具体 id 字面量
    craving: number;
    paranoia: number;
    brutality: number;
    pollution: number;          // 战斗内侵蚀副本，结束值写回源
    obey: number;               // 本回合服从度
    disabled: boolean;          // 本场失能（侵蚀 ≥ 阈值），跳过服从判定与输出
    obeyBonus: number;          // 疏导窗口期服从加成（sootheObeyBonus），回合结束清零
    /**
     * 教程专用：覆盖表给的固定服从度。每回合从它重算 obey（叠加窗口加成），
     * 避免上一回合算出的 obey 被当成下一回合的覆盖值，导致三档逐轮漂移。
     * 非教程战不写这个键（合法缺省）。
     */
    tutorialForcedObey?: number;
}

/** 开战快照：roster 的每名哨兵数值来自教程覆盖或当前档案（由调用方组装） */
export interface TideSetup {
    tideId: string;
    tutorial: boolean;
    /** 教程战的必胜保底（由调用方从 tutorialSetup.guaranteedWin 传入，引擎不写死） */
    guaranteedWin: boolean;
    roster: TideSentinelSnapshot[];
    player: TidePlayerSnapshot;
    /** 战前理智快照（撤退回滚用；与侵蚀 startPollution 同构） */
    startSanity: number;
    line: number;               // 白塔防线初值
    /** 第一波耐久（由调用方从 waves[0].durability 传入，引擎不 import content） */
    firstWaveDurability: number;
}

/** 一场战斗里不变的规则上下文（全部由参数传入，引擎不 import content） */
export interface TideContext {
    g: TideGlobalConfig;
    bondTiers: TideBondTier[];
    defyBehaviors: TideDefyTable;
    sootheRules: TideSootheRules;
    pollutionRising: TidePollutionRising;
    waves: TideWave[];
    /** v2.0：表15 战术阵（缺失时引擎用内置合法缺省，不崩） */
    forms?: TideFormConfig[];
    /** v2.0：表15b 定位阈值 */
    roleThresholds?: TideRoleThresholds;
    /** v2.0：表16 协同战术 + soloLineHit */
    synergy?: TideSynergyConfig;
    /** v2.0：表17 血条呈现 */
    hpConfig?: TideHpConfig;
    /** v2.0：表18 日志层级 */
    logConfig?: TideLogConfig;
}

/** 第二层·个别指令（v2.0：每回合至多 2 条；疏导 SOOTHE / 专守 HOLD） */
export interface TideIndividualOrder {
    command: 'SOOTHE' | 'HOLD';
    targetId: string;
    /**
     * v2.1 独立疏导窗口：窗口内已按操作回合结算过的疏导（侵蚀/体力/窗口回合都在
     * 弹窗期走 sootheInBattle 扣完）。带此标记的指令，回合 ④ 只恢复被 ② 清零的
     * 窗口服从加成，不再二次扣侵蚀/体力——"提前结束=已压降幅生效，无零损失分支"。
     */
    appliedRounds?: number;
}

/** 一回合的指令（含可选的疏导目标，缺省由 UI 算好传入） */
export interface TideOrder {
    command: TideCommand;
    targetId?: string;
    /** v2.0 两层指令·第一层：全队战术阵（给出时走两层结算；缺省按 command 旧口径兼容映射） */
    form?: TideFormId;
    /** v2.0 两层指令·第二层：个别指令（至多 2 条） */
    orders?: TideIndividualOrder[];
    /** v2.0：本回合要发动的协同战术（null = 不发动） */
    synergy?: TideSynergyId | null;
    /** 抗命花样随机的骰值由 UI 传入，引擎默认不读 —— 保持零随机 */
    dice?: number;
}

/** A′ 内存态：整场只改它，结算时一次性写回；撤退用 start 快照回滚 */
export interface TideCombatState {
    tideId: string;
    tutorial: boolean;
    /** 教程战必胜保底（来自 tutorialSetup.guaranteedWin，参数传入） */
    guaranteedWin: boolean;
    sentinels: TideSentinelSnapshot[];
    player: TidePlayerSnapshot;
    line: number;
    waveIndex: number;          // 当前波次下标（0-based），指向 waves[]
    waveDurability: number;     // 当前波剩余耐久（本波清空后置入下一波耐久）
    round: number;              // 当前回合序号，从 1 开始
    /** 疏导窗口状态：targetId 为当前疏导目标，roundsLeft 为剩余窗口回合 */
    soothe: { targetId: string; roundsLeft: number } | null;
    /** v2.0：本回合战术阵（两层指令第一层）；null = 旧口径未选阵 */
    form: TideFormId | null;
    /** v2.0：本回合实际发动的协同战术（未发动 = null） */
    synergyUsed: TideSynergyId | null;
    /** v2.0：本回合个别指令（至多 2 条） */
    individualOrders: TideIndividualOrder[];
    /** 开战时的哨兵侵蚀快照，撤退回滚用（键 = 角色 id 字符串） */
    startPollution: Record<string, number>;
    /** 开战时的玩家理智快照，撤退回滚用（与 startPollution 同构） */
    startSanity: number;
    /** 战前的完整玩家快照，撤退回滚用 */
    startPlayer: TidePlayerSnapshot;
    outcome: TideOutcome | null;
    loseReason: TideLoseReason | null;
    /** 仅 outcome === 'WIN' 时有意义：CLEARED=清完虫潮 / HELD_OUT=教程回合耗尽判胜 */
    winReason: TideWinReason | null;
    logs: string[];             // 战斗日志（抗命台词等）
}

/** 虫潮总血条视图（v2.0 §2.4.1：引擎唯一口径，UI 只消费不算数） */
export interface TideHpView {
    currentWaveRemain: number;   // 本波剩余耐久
    futureWavesTotal: number;    // 未到波耐久合计
    total: number;               // 全场总耐久（各波耐久合计 = 满值）
    waveIndex: number;           // 当前波下标（0-based）
    waveCount: number;           // 总波数
    /** 主血条当前值：AGGREGATE = 本波剩余+未到波合计；WAVE_LOCAL = 本波剩余 */
    hp: number;
    /** 主血条满值：AGGREGATE = total；WAVE_LOCAL = 本波满值 */
    maxHp: number;
    bugsLeft: number;            // 剩余虫量 = ceil(hp / perUnit)
    /** 分段刻度：每波 {durability 满值, remain 剩余}，UI 按比例画分格 */
    perWave: Array<{ durability: number; remain: number }>;
}

/** 结算结果：finalPollution / finalSanity 分别是侵蚀与理智写回的唯一来源（结束快照，撤退=战前） */
export interface TideResolution {
    tideId: string;
    tutorial: boolean;
    outcome: TideOutcome;
    loseReason: TideLoseReason | null;
    /** 可选：区分「清完虫潮」与「守到天黑」（教程回合耗尽判胜）；非胜局为 null */
    winReason?: TideWinReason | null;
    /** 结束快照各兵侵蚀（键 = 角色 id 字符串）—— 侵蚀写回唯一来源 */
    finalPollution: Record<string, number>;
    /** 结束快照玩家理智 —— 理智写回唯一来源（撤退=战前；教程照常写回） */
    finalSanity: number;
    /** 除侵蚀与理智外的全部改动，走 StatChange 口径（0-100 截断） */
    changes: StatChange[];
    lineDelta: number;
    setFlags: Record<string, boolean>;
    nextEventId: string | null;
    timeCost: number;
}

/** 编队界面读到的角色数值视图（由调用方从 GameState.characters 投影而来） */
export interface TideCharacterView {
    characterId: string;
    craving: number;
    pollution: number;
    paranoia: number;
    brutality: number;
}

/** eligibleSentinels 的输出：可上场名单 + 每人不符合原因 */
export interface TideEligibilityResult {
    eligibleIds: string[];
    rejected: Array<{ characterId: string; reasons: TideReasonCode[] }>;
}

/** gateTide 的输入输出 */
export interface TideGateInput {
    tide: TideEncounter | null;
    playerSanity: number;
    unlockedIds: Iterable<string>;
    today: number;
}
export interface TideGateResult {
    ok: boolean;
    reason: TideGateReason | null;
    tide: TideEncounter | null;
}

/** 唯一分流判定的输出：虫潮 / 疏导战 / 无战斗 */
export type TideBattleIntent =
    | { kind: 'TIDE'; id: string }
    | { kind: 'SOLO'; id: string };
