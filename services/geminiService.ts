
// FIX: Removed Schema from import as it is not needed when letting TypeScript infer the type.
import { GoogleGenAI, Type } from "@google/genai";
import { Character, GameLocation, PlayerStats, TimeOfDay, CharacterId, GameEvent } from '../types';

const getClient = () => {
    const apiKey = process.env.API_KEY;
    if (!apiKey) {
        throw new Error("API Key not found");
    }
    return new GoogleGenAI({ apiKey });
};

const storyResponseSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: "事件的简短标题" },
    narrative: { type: Type.STRING, description: "事件的详细剧情描述，使用第二人称'你'，包含环境描写、心理描写和对话。" },
    characterId: { type: Type.STRING, description: "主要互动的角色ID (ALEX, SAMUEL, JULIAN, ZERO)，如果没有特定角色则为 NONE" },
    choices: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING, description: "选项文本" },
          effectDescription: { type: Type.STRING, description: "预期的简短效果描述，例如'亚历克斯好感度上升'" }
        }
      }
    }
  },
  required: ["title", "narrative", "choices"]
};

export const generateLocationEvent = async (
  location: GameLocation,
  player: PlayerStats,
  time: TimeOfDay,
  characters: Character[]
): Promise<GameEvent> => {
  const ai = getClient();

  const characterContext = characters.map(c => 
    `${c.name} (${c.class}): ${c.description}, 臣服度: ${c.obedience}, 偏执度: ${c.paranoia}, 暴戾值: ${c.brutality}, 渴求度: ${c.craving}`
  ).join('\n');

  const prompt = `
    你是一个BL（Boy's Love）恋爱养成游戏的剧情生成器。
    背景设定：哨兵向导（Sentinel & Guide）世界观。
    
    世界观关键词：
    - 哨兵：五感极度敏锐，战斗力强，但容易陷入"神游"或"狂暴"，需要向导安抚。拥有"量子兽"（精神体）。
    - 向导：拥有强大的精神力，可以建立精神图景，安抚哨兵的情绪，清理精神垃圾。
    - 白塔：管理所有觉醒者的机构，等级森严。
    
    当前情况：
    - 玩家身份：${player.role}，精神量级 ${player.volume}，体力 ${player.stamina}。
    - 当前地点：${location.name} (${location.description})。
    - 当前时间：${time}。
    
    可攻略角色（可能出现在剧情中）：
    ${characterContext}
    
    请根据地点和时间生成一个随机互动剧情。
    
    规则：
    1. 必须使用中文。
    2. 文风唯美、细腻，带有一定的张力（如果是战斗场景则紧张，如果是日常场景则暧昧）。
    3. 如果在"模拟训练场"，可能会遇到亚历克斯（Alex）。
    4. 如果在"恒温花园"或"医疗中心"，可能会遇到尤利安（Julian）。
    5. 如果在"中央指挥部"或"共鸣连廊"，可能会遇到塞缪尔（Samuel）。
    6. 如果在"底层暗域"的地点，可能会遇到零（Zero）。
    7. 剧情要有沉浸感，描述玩家感知的精神波动或量子兽的互动。
    8. 提供2-3个行动选项给玩家。
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: storyResponseSchema,
        systemInstruction: "你是一位擅长这类题材的资深小说家。请专注于角色之间的情感流动和精神层面的羁绊。",
      }
    });

    const text = response.text;
    if (!text) throw new Error("No response text");
    const parsedJson = JSON.parse(text);
    return {
        ...parsedJson,
        id: `AI_${Date.now()}`,
        trigger: { type: 'THRESHOLD' as const },
        once: true,
        characterId: parsedJson.characterId as CharacterId
    };

  } catch (error) {
    console.error("Error generating story:", error);
    // Fallback in case of API error
    return {
      id: `AI_FALLBACK_${Date.now()}`,
      title: "通信干扰",
      narrative: "白塔的精神网络似乎受到了某种干扰，你暂时无法感知周围的情况……(API Error)",
      characterId: CharacterId.NONE,
      trigger: { type: 'THRESHOLD' as const },
      once: true,
      choices: [{ text: "离开这里", effectDescription: "返回" }]
    };
  }
};
