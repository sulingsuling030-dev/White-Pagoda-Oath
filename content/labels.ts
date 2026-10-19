// ============================================================
// content/labels.ts — 数值显示名（数据层）
//
// 【为什么要有这个文件】
// 内部字段名（如 craving / obedience）是给代码看的，
// 但玩家在游戏里看到的是"显示名"（如 渴求度 / 臣服度）。
// 想换个说法（比如把"渴求度"改成"思念度"）只改这里即可，
// 游戏和编辑器会同时生效，不会碰到任何逻辑代码。
//
// 本文件由【可视化开发编辑器】「角色档案 → 全局数值显示名」维护。
// ============================================================

/** 玩家属性显示名（key 必须与 PlayerStats 字段名一致） */
export const PLAYER_STAT_LABELS: Record<string, string> = {
    stamina: '体力',
    sanity: '理智',
    volume: '精神量级',
    empathy: '共情阈值',
    shielding: '屏障强度',
    authority: '支配力',
    mildness: '温和度',
    merit: '名望',
    cleanliness: '清洁度',
    day: '天数',
};

/** 角色数值显示名（key 必须与 Character 字段名一致） */
export const CHAR_STAT_LABELS: Record<string, string> = {
    compatibility: '契合度',
    resonance: '共鸣度',
    obedience: '臣服度',
    craving: '渴求度',
    paranoia: '偏执度',
    brutality: '暴戾值',
    pollution: '污染度',
    stability: '精神阈值',
    shielding: '屏障强度',
    sanity: '理智',
};

/** 取玩家属性显示名（未配置则回退字段名） */
export const playerStatLabel = (key: string): string => PLAYER_STAT_LABELS[key] ?? key;

/** 取角色数值显示名（未配置则回退字段名） */
export const charStatLabel = (key: string): string => CHAR_STAT_LABELS[key] ?? key;

/** 按目标取显示名；target === 'PLAYER' 时走玩家表 */
export const statLabelOf = (target: string, key: string): string =>
    target === 'PLAYER' ? playerStatLabel(key) : charStatLabel(key);
