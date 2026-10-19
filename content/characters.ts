// ============================================================
// content/characters.ts — 角色档案（薄壳，手写、保持稳定）
//
// 数据本体在 ./data/characters.json，由【可视化开发编辑器】的
// 「角色档案」页维护。请勿手改本文件。
//
// 本文件只负责：
//   1. 系统占位角色 NONE（代码常量，不属于数据）
//   2. 把 JSON 数据装进类型 Character[]（含结构校验与兜底）
//   3. 派生出游戏运行时用的 INITIAL_CHARACTERS 表
//
// 【怎么加一个新角色】用编辑器「角色档案」页点「+ 新建角色」，
// 保存后新角色会自动出现在档案、通讯录、地图 NPC、剧情下拉框。
// ============================================================

import {
    Character, CharacterId, CharacterClass, Affiliation, BindingStatus, LocationId,
} from '../types';
import { loadCharacters } from './validateContent';
import rawCharacters from './data/characters.json';

/** NONE 是系统占位角色，不出现在档案/通讯录里，请勿删除 */
export const NONE_CHARACTER: Character = {
    id: CharacterId.NONE,
    name: 'Unknown',
    class: CharacterClass.UNKNOWN,
    rank: 'UNDEFINED',
    affiliation: Affiliation.UNKNOWN,
    themeColor: 'bg-gray-500',
    description: '',
    tags: [],
    stability: 0,
    compatibility: { initial: 0, current: 0 },
    shielding: 0,
    pollution: 0,
    quantumBeast: { name: '', type: '', status: '', description: '' },
    resonance: 0,
    obedience: 0,
    paranoia: 0,
    brutality: 0,
    craving: 0,
    bindingStatus: BindingStatus.UNBOUND,
    memories: [],
    clearanceLevel: 0,
    condition: '',
    inhibitorEffect: 'NONE',
    sanity: 0,
    currentLocationId: LocationId.DORM,
};

/** 可攻略 / 可互动角色列表（来自 data/characters.json） */
export const CHARACTER_ROSTER: Character[] = loadCharacters(rawCharacters);

/** 游戏运行时使用的角色表（NONE + 全部可互动角色） */
export const INITIAL_CHARACTERS: Record<CharacterId, Character> = {
    [CharacterId.NONE]: NONE_CHARACTER,
    ...Object.fromEntries(CHARACTER_ROSTER.map(c => [c.id, c])),
} as Record<CharacterId, Character>;
