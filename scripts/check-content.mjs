// ============================================================
// scripts/check-content.mjs — 内容数据体检（离线断言网）
//
// 这是体检报告（CODE-AUDIT-2026-10-19.md）第 4 批「织断言网」的落地：
// 把 QA 清单里的可复跑断言固化成脚本，接进构建链（build-with-log.mjs 步骤 1.5）
// 和 package.json 的 test 脚本。零依赖，node 直接跑。
//
// 断言清单（编号对应体检报告第 7 节）：
//   A1  事件链无死链        choice.nextEventId 必须指向存在的事件
//   A2  stat 名合法          effects/conditions 里的 stat 必须在类型层白名单内
//   A3  引用存在            actionId / locationId / characterId / eventsCompleted / unlocks 键
//   A6  id 唯一             events / characters / locations 各自 id 不重复
//   A7  数值区间            minDay>=1、staminaCost>=0、营业时间合法等
//   A8  内容非空            三个主数据文件都非空
//   A11 engine 硬编码一致   engine/ 源码里的内容 ID 字面量必须能在数据侧找到
//   A13 家具行动可达        constants.ts 家具 actionIds ⊆ 宿舍 actions（warn 级）
//   A14 enum ↔ JSON 差集    LocationId/CharacterId 与 locations/characters.json 双向比对：
//                           enum 有 JSON 无 = error（运行期 undefined）；JSON 有 enum 无 =
//                           warn（用户在编辑器里新增内容是正常高频动作，不卡构建）
//   A15 初始状态装配         App.tsx / editor/sandbox.ts 必须走 buildInitialState(，
//                           且不得再出现整份初始状态字面量（H14 的持久化护栏）
//   A16 行动 special         locations.json 的 special：值不在白名单 = error；
//                           值合法但 engine 里搜不到 = warn（数据已就位、引擎待兑现）
//   A17 历法与作息           calendar.json：seasons 长度≠4 / 节日 month-day 越界 /
//                           id 重复 = error；曜日越界、角色·地点·季节·节日·事件引用
//                           不存在 = warn（内容还没配齐，不卡构建）
//
// 用法：node scripts/check-content.mjs   （error>0 时 exit 1）
// 用法：node scripts/check-content.mjs   （error>0 时 exit 1）
// ============================================================

import { readFileSync, readdirSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'content', 'data');

const errors = [];
const warns = [];
const err = (id, at, text) => errors.push(`[${id}] ${at} — ${text}`);
const warn = (id, at, text) => warns.push(`[${id}] ${at} — ${text}`);

// ---------- 载入数据 ----------
function readJson(name) {
    const text = readFileSync(join(DATA, name), 'utf8');
    try {
        return JSON.parse(text);
    } catch (e) {
        err('JSON', name, `不是合法 JSON：${e.message}`);
        return null;
    }
}
const events = readJson('events.json');
const characters = readJson('characters.json');
const locations = readJson('locations.json');
const unlocks = readJson('unlocks.json');
// 历法与角色作息（第 5 个数据文件）。文件不存在时 readJson 会抛，
// 所以 content/data/calendar.json 必须先建好 —— 它是本轮新增的硬依赖。
const calendar = readJson('calendar.json');
// 战斗（第 6 个数据文件）。硬顺序 O1：必须先建 combats.json 才能动本文件 ——
// readJson 的 readFileSync 在 try 之外，缺文件会直接抛 ENOENT 退出，
// 连「漏登记」都报不出来。
const combats = readJson('combats.json');
// 数值显示名（第 7 个数据文件）。与 combats 同一个硬顺序道理：
// 缺文件会直接抛 ENOENT 退出，连「漏登记」都报不出来。
const labels = readJson('labels.json');
// 通讯对话树（第 8 个数据文件）。同上的硬顺序道理：
// 缺文件会直接抛 ENOENT 退出，连「漏登记」都报不出来。
const chats = readJson('chats.json');
// 月度考核框架（第 9 个数据文件）。同上的硬顺序道理。
const evaluations = readJson('evaluations.json');
// 任务系统配置（第 10 个数据文件）。同上的硬顺序道理。
const missions = readJson('missions.json');

const eventIds = new Set(Array.isArray(events) ? events.map((e) => e && e.id).filter(Boolean) : []);
const charIds = new Set(Array.isArray(characters) ? characters.map((c) => c && c.id).filter(Boolean) : []);
const locIds = new Set(Array.isArray(locations) ? locations.map((l) => l && l.id).filter(Boolean) : []);
const actionIds = new Set();
if (Array.isArray(locations)) {
    for (const l of locations) if (l && Array.isArray(l.actions)) for (const a of l.actions) if (a && a.id) actionIds.add(a.id);
}
// 数据侧能产生的全部 flag 名（事件 setFlags / 条件 flags / unlocks 条件 flags / 战斗结算 setFlags）
// 分源登记：E14 要拿它查「同一个 flag 在两个数据源里各写一遍」。
const flagNames = new Set();
const eventFlagNames = new Set();
const unlockFlagNames = new Set();
if (Array.isArray(events)) {
    for (const e of events) {
        for (const c of (e && e.choices) || []) {
            for (const k of Object.keys((c && c.setFlags) || {})) { flagNames.add(k); eventFlagNames.add(k); }
        }
        for (const k of Object.keys((e && e.conditions && e.conditions.flags) || {})) { flagNames.add(k); eventFlagNames.add(k); }
    }
}
if (unlocks && typeof unlocks === 'object') {
    for (const group of Object.values(unlocks)) {
        for (const k of Object.keys((group && group.conditions && group.conditions.flags) || {})) { flagNames.add(k); unlockFlagNames.add(k); }
    }
}
// 战斗结算的 setFlags 必须并进来：不并的话数据侧的战斗 flag 永远是「黑户」，
// 将来 engine 里出现同一个字面量会被 A11 判成硬编码 ID（假红，而假红的结局是被人关掉）。
const combatFlagNames = new Set();
if (combats && typeof combats === 'object' && Array.isArray(combats.encounters)) {
    for (const ec of combats.encounters) {
        const rw = ec && ec.rewards;
        if (!rw || typeof rw !== 'object') continue;
        for (const block of Object.values(rw)) {
            for (const k of Object.keys((block && block.setFlags) || {})) { flagNames.add(k); combatFlagNames.add(k); }
        }
    }
}
if (evaluations && typeof evaluations === 'object' && Array.isArray(evaluations.plans)) {
    for (const p of evaluations.plans) {
        if (!p || typeof p !== 'object') continue;
        for (const cr of (Array.isArray(p.criteria) ? p.criteria : [])) {
            if (cr && cr.type === 'FLAG' && typeof cr.flagName === 'string' && cr.flagName.trim()) {
                flagNames.add(cr.flagName.trim());
            }
        }
        for (const tr of (Array.isArray(p.tiers) ? p.tiers : [])) {
            for (const k of Object.keys((tr && tr.setFlags) || {})) {
                flagNames.add(k);
            }
        }
    }
}
const missionIds = new Set();
if (missions && typeof missions === 'object' && Array.isArray(missions.missions)) {
    for (const m of missions.missions) {
        if (!m || typeof m !== 'object') continue;
        if (typeof m.id === 'string' && m.id.trim()) missionIds.add(m.id.trim());
        for (const k of Object.keys((m.triggerConditions && m.triggerConditions.flags) || {})) {
            flagNames.add(k);
        }
        for (const obj of (Array.isArray(m.objectives) ? m.objectives : [])) {
            for (const k of Object.keys((obj && obj.conditions && obj.conditions.flags) || {})) {
                flagNames.add(k);
            }
        }
        for (const k of Object.keys((m.rewards && m.rewards.setFlags) || {})) flagNames.add(k);
        for (const k of Object.keys((m.onExpire && m.onExpire.setFlags) || {})) flagNames.add(k);
    }
}

// ---------- A8 内容非空 ----------
if (!Array.isArray(events) || events.length === 0) err('A8', 'events.json', '事件列表为空——游戏将没有任何剧情');
if (!Array.isArray(characters) || characters.length === 0) err('A8', 'characters.json', '角色列表为空');
if (!Array.isArray(locations) || locations.length === 0) err('A8', 'locations.json', '地点列表为空');

// ---------- A6 id 唯一 ----------
function checkUnique(list, label) {
    if (!Array.isArray(list)) return;
    const seen = new Set();
    for (const item of list) {
        const id = item && item.id;
        if (!id) continue;
        if (seen.has(id)) err('A6', `${label} ${id}`, 'id 重复（运行时只有第一条会被使用，其余成为死内容）');
        seen.add(id);
    }
}
checkUnique(events, 'events');
checkUnique(characters, 'characters');
checkUnique(locations, 'locations');

// ---------- A2 stat 白名单 ----------
const PLAYER_STATS = new Set(['stamina', 'sanity', 'empathy', 'shielding', 'merit', 'cleanliness']);
const CHAR_STATS = new Set(['shielding', 'pollution', 'paranoia', 'brutality', 'craving']);
function checkStat(target, stat, at) {
    const ok = target === 'PLAYER' ? PLAYER_STATS.has(stat) : CHAR_STATS.has(stat);
    if (!ok) {
        err('A2', at, `stat「${String(stat)}」拼错或不存在（target=${String(target)}）——条件将永远不满足/效果永远不生效`);
    }
}

// ---------- A1 / A3 / A7 事件遍历 ----------
if (Array.isArray(events)) {
    events.forEach((e, i) => {
        if (!e || typeof e !== 'object') return;
        const at = `events[${i}] ${e.id || '(无id)'}`;
        if (e.characterId !== undefined && e.characterId !== 'NONE' && !charIds.has(e.characterId)) {
            err('A3', at, `characterId「${e.characterId}」不存在于 characters.json（NONE 表示无关联角色，为合法哨兵值）`);
        }
        const tr = e.trigger || {};
        if (tr.type === 'ACTION' && tr.actionId !== undefined && !actionIds.has(tr.actionId)) {
            err('A3', at, `trigger.actionId「${tr.actionId}」不存在于任何地点——事件永远不会触发`);
        }
        if (tr.type === 'ENTER' && tr.locationId !== undefined && !locIds.has(tr.locationId)) {
            err('A3', at, `trigger.locationId「${tr.locationId}」不存在于 locations.json`);
        }
        const cond = e.conditions || {};
        if (cond.minDay !== undefined && !(cond.minDay >= 1)) err('A7', at, `minDay=${cond.minDay} 应 >= 1`);
        if (cond.locationId !== undefined && !locIds.has(cond.locationId)) {
            err('A3', at, `conditions.locationId「${cond.locationId}」不存在`);
        }
        for (const id of cond.eventsCompleted || []) {
            if (!eventIds.has(id)) err('A3', at, `conditions.eventsCompleted「${id}」不存在——条件永远不满足`);
        }
        for (const sc of cond.stats || []) {
            if (sc && sc.stat !== undefined) checkStat(sc.target, sc.stat, `${at} conditions.stats`);
        }
        (e.choices || []).forEach((c, j) => {
            if (!c || typeof c !== 'object') return;
            const cat = `${at} 选项${j + 1}`;
            if (c.nextEventId !== undefined && !eventIds.has(c.nextEventId)) {
                err('A1', cat, `nextEventId「${c.nextEventId}」是死链——玩家点这个选项后剧情静默中断`);
            }
            if (c.acceptMissionId !== undefined && !missionIds.has(c.acceptMissionId)) {
                err('A3', cat, `acceptMissionId「${c.acceptMissionId}」不存在于 missions.json——派发任务将失败`);
            }
            for (const ef of c.effects || []) {
                if (ef && ef.stat !== undefined) checkStat(ef.target, ef.stat, `${cat} effects`);
                if (ef && typeof ef.value === 'number' && ef.value === 0) {
                    warn('A7', `${cat} effects`, 'value=0（数值无变化，可能是忘了填）');
                }
            }
        });
    });
}

// ---------- A3 / A7 地点与行动 ----------
if (Array.isArray(locations)) {
    locations.forEach((l) => {
        if (!l || typeof l !== 'object') return;
        const at = `locations ${l.id || '(无id)'}`;
        // 跨午夜营业（如黑市 20:00-次日 4:00）是合法的；只有 openHour === closeHour 才是错
        if (typeof l.openHour === 'number' && typeof l.closeHour === 'number' && l.openHour === l.closeHour) {
            err('A7', at, `营业时间非法：openHour=${l.openHour} 等于 closeHour=${l.closeHour}（地点永远不开放）`);
        }
        (l.actions || []).forEach((a, k) => {
            if (!a || typeof a !== 'object') return;
            const aat = `${at} actions[${k}] ${a.id || '(无id)'}`;
            if (typeof a.staminaCost === 'number' && a.staminaCost < 0) err('A7', aat, 'staminaCost 为负');
            if (a.condition && a.condition.stat !== undefined) {
                checkStat('PLAYER', a.condition.stat, `${aat} condition`);
            }
            for (const ch of a.changes || []) {
                if (ch && ch.stat !== undefined) checkStat(ch.target, ch.stat, `${aat} changes`);
            }
        });
    });
}

// ---------- A3 unlocks ----------
if (unlocks && typeof unlocks === 'object' && !Array.isArray(unlocks)) {
    for (const [cid, rule] of Object.entries(unlocks.characters || {})) {
        if (!charIds.has(cid)) err('A3', `unlocks.characters`, `键「${cid}」不存在于 characters.json——该解锁规则永不生效`);
        for (const id of (rule && rule.conditions && rule.conditions.eventsCompleted) || []) {
            if (!eventIds.has(id)) err('A3', `unlocks.characters.${cid}`, `eventsCompleted「${id}」不存在`);
        }
    }
    for (const [lid, rule] of Object.entries(unlocks.locations || {})) {
        if (!locIds.has(lid)) err('A3', 'unlocks.locations', `键「${lid}」不存在于 locations.json——该解锁规则永不生效`);
        for (const id of (rule && rule.conditions && rule.conditions.eventsCompleted) || []) {
            if (!eventIds.has(id)) err('A3', `unlocks.locations.${lid}`, `eventsCompleted「${id}」不存在`);
        }
    }
}

// ---------- A11 engine 硬编码一致性 ----------
// 引擎源码里的「内容 ID 字面量」必须能在数据侧找到，否则改名/删除后规则静默失效。
// 扫描口径：engine/*.ts 中引号包裹的 snake_case 字符串（=== 比较、表键等硬编码的常见形态），
// 加上一份「已冻结基线」清单（CODE-AUDIT-2026-10-19 附录 B 定案的未引号对象键）。
const ENGINE_DIR = join(ROOT, 'engine');
// 豁免清单【按文件分派】。此前是一份全局 Set：为 saveSchema.ts 一个文件加的 10 个词
// 对所有 engine/*.ts 一律放行 —— 将来 engine/actions.ts 里真出现硬编码的 'characters'
// （哪怕当 flag 用），A11 也不会再报警，守卫自己失明了。
// 每个词都必须能指出它在哪几个文件里出现，说不出来源的一律不放进来。
const ENGINE_INTERNAL_COMMON = new Set([
    // typeof 结果与通用类型标记：actions.ts / conditions.ts / saveSchema.ts 都在用
    'number', 'object',
    // 日志类型标记：actions.ts / tick.ts / travel.ts 都在用
    'system',
]);
const ENGINE_INTERNAL_BY_FILE = {
    // 字段名（字符串访问用）与运算符，均非内容 ID
    // 'compatibility' 曾在这里 —— 阶段 0 删掉这个数值后它就过期了，留着等于给
    // 将来的同名硬编码 ID 永久开一道免检口。删它之前脚本一直在 warn（守卫的守卫生效）。
    'actions.ts': new Set(['action', 'type', 'zone']),
    'conditions.ts': new Set(['current', 'gte', 'lte']),
    'travel.ts': new Set(['narrative']),
    // 存档信封的字段名与形态标记（第 2 批新增）—— 它们是 JSON 属性访问用的键名，
    // 不是剧情/角色/行动 ID，改名不涉及内容数据
    // weather / conversations / furniture / flags：SAVE_TOP_LEVEL_KEYS（D3 白名单）里的
    // GameState 顶层字段名，同样是键名不是内容 ID（camelCase 的那几个不入正则，无需列）
    'saveSchema.ts': new Set([
        'bare', 'characters', 'check', 'data', 'envelope', 'kind', 'null', 'player', 'slots', 'string',
        'weather', 'conversations', 'furniture', 'flags',
    ]),
    // 角色出现逻辑：source 枚举值（'forced'/'rule'/'fallback'）是判定来源标记，
    // 不是内容 ID；weekdays / season / flags 是 AppearanceWhen 的字段名（键名）。
    'appearance.ts': new Set(['forced', 'rule', 'fallback', 'weekdays', 'season', 'flags']),
    // tick.ts / eventEngine.ts / time.ts / unlocks.ts / calendar.ts 只需 COMMON
    // （calendar.ts 里没有引号包裹的内容 ID 字面量，别为它预留豁免 ——
    //  防豁免腐败的自检会把没出现的词报出来）
    //
    // 战斗族：与 engine/combat.ts、engine/combatEntry.ts 首次入库同批登记（O9）。
    // 两个都**故意留空** —— 新公式用到的 6 个数值（empathy / shielding / sanity /
    // craving / pollution / brutality）全在 PLAYER_STATS / CHAR_STATS 白名单里自动放行，
    // 指令与结局（SOOTHE / GUARD / PACIFY / RETREAT / WIN / LOSE / SANITY / TIMEOUT）
    // 是纯大写，A11 的正则根本扫不到。
    // 留空才是正确状态：多登记一个词，就给未来同名的内容 ID 永久开一道免检口。
    'combat.ts': new Set([]),
    // 'string' 是 typeof 的结果（combatIdFromChoice 用它挡住手改成非字符串的 startCombatId），
    // 不是内容 ID —— saveSchema.ts 里同一个词也是这么来的。
    'combatEntry.ts': new Set(['string']),
    // combatRoll.ts 同样只需要 'string'（typeof 的结果）。留空不行：
    // encountersAtLocation 用 typeof 挡手改档，这个词会被 A11 当成疑似 ID。
    'combatRoll.ts': new Set(['string']),
    // evaluations.ts 通用考核框架：默认比较符 'gte'、typeof 结果 'string' 与日志字段 'type'，不含硬编码属性或事件 ID
    'evaluations.ts': new Set(['gte', 'string', 'type']),
    // richText.ts 富文本解析器：格式与色阶内部标记名，非剧情/角色/flag ID
    'richText.ts': new Set([
        'red', 'amber', 'cyan', 'emerald', 'violet', 'muted',
        'highlight', 'color', 'bold', 'italic', 'underline',
    ]),
    // missions.ts 任务进度统计：'day' 为天数条件对应的展示键
    'missions.ts': new Set(['day']),
};
// 已冻结基线：engine 里未加引号的对象键内容引用（泛扫对象键噪音过大，改为清单校验）
// F9 / 附录 A 定案的完整 8 个 —— 其中任何一个在 locations.json 里被改名或删除，
// npm test 立刻红（扩基线前只有 1 个，其余 7 个是零报错静默失效）
const KNOWN_ENGINE_ACTION_REFS = [
    'deep_sleep', 'rest_on_sofa', 'take_shower', 'process_files',
    'check_mirror', 'view_collection', 'invite_samuel_dorm', 'meet_dealer',
]; // ACTION_COOLDOWNS 表键等
const KNOWN_ENGINE_FLAGS = ['trade_inhibitor_started']; // 已知债务：第三批数据化
const engineFiles = readdirSync(ENGINE_DIR).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
const engineScan = engineFiles.map((f) => {
    const src = readFileSync(join(ENGINE_DIR, f), 'utf8');
    const found = new Set();
    for (const m of src.matchAll(/['"]([a-z][a-z0-9_]{2,})['"]/g)) found.add(m[1]);
    return { f, found };
});
for (const { f, found } of engineScan) {
    const allow = new Set([...ENGINE_INTERNAL_COMMON, ...(ENGINE_INTERNAL_BY_FILE[f] || [])]);
    for (const s of found) {
        if (allow.has(s)) continue;
        if (actionIds.has(s) || eventIds.has(s) || locIds.has(s) || charIds.has(s) || PLAYER_STATS.has(s) || CHAR_STATS.has(s) || flagNames.has(s)) continue;
        err('A11', `engine/${f}`, `字符串「${s}」疑似新的硬编码内容 ID（不在任何数据文件里）——若它被当作 id/flag 使用，改名后将静默失效`);
    }
}
// 防豁免腐败（守卫的守卫）：豁免清单自己也会烂。
//   ① 文件专属清单里的词若在该文件里根本没出现 → 这条豁免过期了，留着就是给将来的
//      同名硬编码 ID 开后门。
//   ② COMMON 里的词若只剩一个文件在用 → 它已经不「common」了，应下沉到单文件清单。
for (const { f, found } of engineScan) {
    for (const w of ENGINE_INTERNAL_BY_FILE[f] || []) {
        if (!found.has(w)) {
            warn('A11', `engine/${f}`, `豁免词「${w}」在该文件里已不再出现——这条豁免过期了，请从 ENGINE_INTERNAL_BY_FILE 里删掉`);
        }
    }
}
for (const w of ENGINE_INTERNAL_COMMON) {
    const users = engineScan.filter((s) => s.found.has(w)).map((s) => s.f);
    if (users.length < 2) {
        warn('A11', 'ENGINE_INTERNAL_COMMON', `「${w}」只在 ${users.join('/') || '（无）'} 里出现——已不够「通用」，请下沉到 ENGINE_INTERNAL_BY_FILE 对应文件`);
    }
}
// 已冻结基线清单逐一验证
for (const id of KNOWN_ENGINE_ACTION_REFS) {
    if (!actionIds.has(id)) err('A11', 'engine/actions.ts', `基线引用的行动「${id}」已不存在于 locations.json——引擎内该行动的规则将静默失效`);
}
for (const flag of KNOWN_ENGINE_FLAGS) {
    if (!flagNames.has(flag)) {
        warn('A11', 'engine/actions.ts', `「${flag}」是 engine 写死的 flag（数据侧无登记，已知债务·第三批数据化）`);
    }
}

// ---------- A14 enum ↔ JSON 双向差集 ----------
// types.ts 的 LocationId / CharacterId 与 content/data/*.json 是双源真相，已经漂移过
// 一次（COMMISSARY）。致命方向是「删」：删掉 JSON 里的条目后，代码里 LocationId.X 照常
// 编译通过、运行期拿到 undefined —— content/validateContent.ts 里的 as unknown as X[]
// 双重强转让这类漂移永远零报错，所以只能在这里拿源码正则兜住。
//
// 方向分级（用户是代码小白，判据要贴着他的日常动作）：
//   enum 有 / JSON 无 → error：真漂移，运行期 undefined，必须立刻修
//   JSON 有 / enum 无 → warn：他在编辑器里新增内容是高频正常动作，绝不能卡构建
//                       （设成 error 只会让人把整条断言关掉，那是更坏的结果）
const a14Stats = [];
{
    const typesSrc = readFileSync(join(ROOT, 'types.ts'), 'utf8');
    /** 从 types.ts 源码里解析一个 enum 的「成员名 → 值」表 */
    const parseEnum = (enumName) => {
        const head = typesSrc.indexOf(`export enum ${enumName} {`);
        if (head < 0) return null;
        const bodyStart = typesSrc.indexOf('{', head) + 1;
        let depth = 1, i = bodyStart;
        while (i < typesSrc.length && depth > 0) {
            const c = typesSrc[i];
            if (c === '{') depth++; else if (c === '}') depth--;
            i++;
        }
        const body = typesSrc.slice(bodyStart, i - 1);
        return new Map([...body.matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*=\s*'([^']+)'/g)].map((m) => [m[2], m[1]]));
    };
    // 哨兵值：按设计就不该出现在数据文件里（NONE = 世界线/无角色事件），不参与差集。
    // 注意这不是「把 error 降级成 warn」——其它任何成员缺失照样是 error。
    const ENUM_SENTINELS = { 'CharacterId': new Set(['NONE']) };
    const pairs = [
        { name: 'LocationId', jsonName: 'locations.json', jsonIds: locIds },
        { name: 'CharacterId', jsonName: 'characters.json', jsonIds: charIds },
    ];
    for (const p of pairs) {
        const enumMembers = parseEnum(p.name);
        if (enumMembers === null) {
            err('A14', 'types.ts', `找不到 enum ${p.name}（源码结构变了？）——本条断言已失效，请修解析`);
            continue;
        }
        const sentinel = ENUM_SENTINELS[p.name] || new Set();
        const enumVals = [...enumMembers.keys()];
        const missingInJson = enumVals.filter((v) => !sentinel.has(v) && !p.jsonIds.has(v));
        const missingInEnum = [...p.jsonIds].filter((v) => !enumMembers.has(v));
        for (const v of missingInJson) {
            err('A14', `types.ts ${p.name}`, `enum 成员 ${p.name}.${enumMembers.get(v)} = '${v}' 在 ${p.jsonName} 里没有对应条目——代码引用它会拿到 undefined（是不是刚删了内容却忘了删枚举？）`);
        }
        for (const v of missingInEnum) {
            warn('A14', p.jsonName, `数据里有「${v}」但 types.ts 的 ${p.name} 枚举里没有——编辑器新增内容属正常动作，把成员补进 types.ts 即可（不阻断构建）`);
        }
        a14Stats.push(`${p.name}：enum ${enumVals.length}${sentinel.size > 0 ? `（含 ${sentinel.size} 哨兵）` : ''} ↔ JSON ${p.jsonIds.size}，缺于 JSON ${missingInJson.length} / 缺于 enum ${missingInEnum.length}`);
    }
}

// ---------- A15 初始状态必须走 buildInitialState（H14 的持久化护栏）----------
// H14 把 App.tsx 与 editor/sandbox.ts 各自手抄的 19 字段初始状态合并到了
// engine/initialState.ts。这类「消除重复」的修复最容易被悄悄回滚 ——
// 下一个人（或下一个 AI）在 sandbox.ts 里重新手抄一份字面量，不会报任何错，
// 而两边一旦漂移，「沙盒预览和真实开局行为不一致」这种问题在编辑器里根本看不出来。
// 所以用源码文本级断言钉住两条：
//   ① 两个调用方都必须出现 buildInitialState(
//   ② 同一文件里同时命中几个初始值锚点 → 判定为「疑似又手抄了一份」
// 锚点取 3 个同时命中才报，避免被单个同名字段误伤（App.tsx 里到处都有 playerPosition:）。
const a15Stats = [];
{
    const callers = [
        { label: 'App.tsx', path: join(ROOT, 'App.tsx') },
        { label: 'editor/sandbox.ts', path: join(ROOT, 'editor', 'sandbox.ts') },
    ];
    // 写死字面量：不从模块 import，改坏了才会红
    const handCopyMarkers = ['currentHour: 8', 'weather: WeatherType.SUNNY', 'playerPosition:'];
    for (const c of callers) {
        let src = null;
        try { src = readFileSync(c.path, 'utf8'); } catch { /* 读不到 → 下面报错 */ }
        if (src === null) {
            err('A15', c.label, '读不到文件——无法确认初始状态的装配方式');
            continue;
        }
        const uses = src.includes('buildInitialState(');
        if (!uses) {
            err('A15', c.label, '没有调用 buildInitialState( —— 初始状态必须走 engine/initialState.ts 的 buildInitialState，不要手抄一份');
        }
        const hits = handCopyMarkers.filter((m) => src.includes(m));
        if (hits.length === handCopyMarkers.length) {
            err('A15', c.label, `疑似手抄了一份初始状态字面量（同时出现 ${hits.join(' / ')}）—— 请改用 buildInitialState(...) 只传差异字段`);
        }
        a15Stats.push(`${c.label}：${uses ? '走 buildInitialState' : '★未走★'}，手抄锚点命中 ${hits.length}/${handCopyMarkers.length}`);
    }
}

// ---------- A16 行动 special：取值合法 + 与 engine 实现对齐 ----------
// special 是「数据先就位、引擎后实现」的标记：locations.json 里写了，engine 里可能
// 还没有对应逻辑。两个方向的严重性完全不同，必须分级（判据同 A14）：
//   值不在白名单 → error：手改/编辑器写错了，运行期要么走错分支要么静默无效果，必须立刻修
//   值合法但 engine 里搜不到 → warn：数据已就位、引擎尚未实现，是「待兑现」不是「坏了」
// 设成同级最后一定会被当噪音整条关掉。
//
// 白名单写死字面量（不从模块 import），另加一条「守卫的守卫」：拿 types.ts 里解析出的
// ACTION_SPECIALS 跟它比对，两边不一致立刻报错 —— 否则将来 types.ts 加了第 8 个值、
// 这里还守着旧的 7 个，合法数据会被误判成非法（这正是 A11 那条豁免清单踩过的坑）。
const a16Stats = [];
{
    const ACTION_SPECIALS_LITERAL = [
        'DEEP_SLEEP', 'RESTORE_CLEANLINESS', 'CLEAR_UNREAD_MAIL', 'CYCLE_SCENT',
        'VIEW_COLLECTION', 'INVITE_NPC_TO_DORM', 'GRANT_ITEM',
    ];
    const typesSrc = readFileSync(join(ROOT, 'types.ts'), 'utf8');
    const decl = typesSrc.match(/export const ACTION_SPECIALS\s*=\s*\[([\s\S]*?)\]/);
    const declared = decl ? [...decl[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : null;
    if (declared === null) {
        err('A16', 'types.ts', '解析不到 ACTION_SPECIALS（源码结构变了？）——本条断言已失效，请修解析');
    } else {
        const onlyHere = ACTION_SPECIALS_LITERAL.filter((v) => !declared.includes(v));
        const onlyTypes = declared.filter((v) => !ACTION_SPECIALS_LITERAL.includes(v));
        if (onlyHere.length > 0 || onlyTypes.length > 0) {
            err('A16', 'types.ts', `ACTION_SPECIALS 与本断言写死的白名单不一致（仅本文件有：${onlyHere.join('/') || '无'}；仅 types.ts 有：${onlyTypes.join('/') || '无'}）——两处必须同步改`);
        }
    }
    const engineSrc = readdirSync(ENGINE_DIR).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
        .map((f) => readFileSync(join(ENGINE_DIR, f), 'utf8')).join('\n');
    const used = [];
    for (const l of (Array.isArray(locations) ? locations : [])) {
        if (!l || typeof l !== 'object') continue;
        for (const a of (Array.isArray(l.actions) ? l.actions : [])) {
            if (!a || typeof a !== 'object' || a.special === undefined) continue;
            const v = a.special;
            used.push(v);
            const at = `locations ${l.id || '?'} 行动 ${a.id || '?'}`;
            if (typeof v !== 'string' || !ACTION_SPECIALS_LITERAL.includes(v)) {
                err('A16', at, `special「${String(v)}」不在允许的取值内（合法值：${ACTION_SPECIALS_LITERAL.join(' / ')}）——保存时会被剔除，行动退化成普通行动`);
                continue;
            }
            if (!engineSrc.includes(v)) {
                warn('A16', at, `special「${v}」数据侧已就位，但 engine/ 里搜不到这个字面量——引擎尚未实现，属「待兑现」不是错误`);
            }
        }
    }
    const uniq = [...new Set(used)];
    a16Stats.push(`special 使用 ${used.length} 处（${uniq.length} 种）${uniq.length > 0 ? '：' + uniq.join(' / ') : ''}`);
}

// ---------- A17 历法与角色作息（calendar.json） ----------
// 分档原则同 A16：error 只留给「不修就跑不了」，warn 用于「内容还没配齐」。
// 期望值全部写死字面量（季节长度 4 / month 1-12 / day 1-30 / weekday 0-6），
// 不从被测模块 import —— 从实现派生的断言，实现改坏了它跟着变绿。
const SEASON_COUNT_LITERAL = 4;
const a17Stats = [];
{
    const seasonIds = new Set();
    const festivalIds = new Set();
    if (calendar === null || typeof calendar !== 'object' || Array.isArray(calendar)) {
        err('A17', 'calendar.json', '整体不是对象（应为 { seasons, festivals, schedules }）');
    } else {
        const seasons = calendar.seasons;
        if (!Array.isArray(seasons)) {
            err('A17', 'calendar.seasons', 'seasons 不是数组（季节表缺失会让所有季节类规则失效）');
        } else {
            if (seasons.length !== SEASON_COUNT_LITERAL) {
                err('A17', 'calendar.seasons', `seasons 长度必须是 ${SEASON_COUNT_LITERAL}，现在是 ${seasons.length} —— 季节按「每 30 天一段」取模，长度变了所有已配日期都会漂移`);
            }
            seasons.forEach((s, i) => {
                const at = `calendar.seasons[${i}]`;
                if (!s || typeof s !== 'object') { err('A17', at, '不是对象'); return; }
                if (typeof s.id !== 'string' || !s.id.trim()) { err('A17', at, '缺少 id'); return; }
                if (seasonIds.has(s.id)) err('A17', at, `季节 id「${s.id}」重复`);
                seasonIds.add(s.id);
            });
        }

        const festivals = calendar.festivals;
        if (!Array.isArray(festivals)) {
            err('A17', 'calendar.festivals', 'festivals 不是数组');
        } else {
            festivals.forEach((f, i) => {
                const at = `calendar.festivals[${i}]`;
                if (!f || typeof f !== 'object') { err('A17', at, '不是对象'); return; }
                if (typeof f.id !== 'string' || !f.id.trim()) { err('A17', at, '缺少 id'); return; }
                if (festivalIds.has(f.id)) err('A17', at, `节日 id「${f.id}」重复`);
                festivalIds.add(f.id);
                if (typeof f.month !== 'number' || f.month < 1 || f.month > 12) {
                    err('A17', at, `month 必须是 1-12，现在是 ${String(f.month)}`);
                }
                if (typeof f.day !== 'number' || f.day < 1 || f.day > 30) {
                    err('A17', at, `day 必须是 1-30（月长固定 30 天），现在是 ${String(f.day)}`);
                }
            });
        }

        const schedules = calendar.schedules;
        if (schedules === undefined || schedules === null) {
            warn('A17', 'calendar.schedules', '没有 schedules 键 —— 所有角色都走档案默认位置（功能未启用，不算错误）');
        } else if (typeof schedules !== 'object' || Array.isArray(schedules)) {
            err('A17', 'calendar.schedules', 'schedules 不是对象（应为「角色 id → 规则数组」）');
        } else {
            let ruleCount = 0;
            let absentCount = 0;
            for (const [cid, rules] of Object.entries(schedules)) {
                if (!charIds.has(cid)) {
                    warn('A17', `calendar.schedules.${cid}`, `角色「${cid}」不在 characters.json 里 —— 这份作息永远不会生效（是不是角色改名了？）`);
                    continue;
                }
                if (!Array.isArray(rules)) { err('A17', `calendar.schedules.${cid}`, '规则不是数组'); continue; }
                rules.forEach((r, i) => {
                    const at = `calendar.schedules.${cid}[${i}]`;
                    if (!r || typeof r !== 'object') { err('A17', at, '不是对象'); return; }
                    ruleCount++;
                    if (r.absent === true) absentCount++;
                    else if (r.locationId !== undefined && !locIds.has(r.locationId)) {
                        warn('A17', at, `地点「${String(r.locationId)}」不在 locations.json 里 —— 保存时该字段会被剔除`);
                    }
                    const when = r.when;
                    if (when === undefined || when === null) return;
                    if (typeof when !== 'object' || Array.isArray(when)) { err('A17', at + '.when', '不是对象'); return; }
                    for (const d of (Array.isArray(when.weekdays) ? when.weekdays : [])) {
                        if (typeof d !== 'number' || d < 0 || d > 6) {
                            warn('A17', at + '.when.weekdays', `曜日必须是 0-6，出现「${String(d)}」—— 已剔除该值`);
                        }
                    }
                    if (when.season !== undefined && !seasonIds.has(when.season)) {
                        warn('A17', at + '.when.season', `季节「${String(when.season)}」不在 seasons 里 —— 已剔除该值`);
                    }
                    if (when.festivalId !== undefined && !festivalIds.has(when.festivalId)) {
                        warn('A17', at + '.when.festivalId', `节日「${String(when.festivalId)}」不在 festivals 里 —— 已剔除该值`);
                    }
                    for (const eid of (Array.isArray(when.eventsCompleted) ? when.eventsCompleted : [])) {
                        if (!eventIds.has(eid)) {
                            warn('A17', at + '.when.eventsCompleted', `事件「${String(eid)}」不在 events.json 里 —— 已剔除该值`);
                        }
                    }
                });
            }
            a17Stats.push(`seasons ${seasonIds.size} / festivals ${festivalIds.size} / 作息规则 ${ruleCount} 条（其中不在场 ${absentCount} 条）`);
        }
    }
}

// ---------- 战斗（combats.json，第 6 个数据文件）----------
// E 族 = 设计案 §6.4 的 15 条 error 规则，W 族 = 4 条 warn。
// 期望值（分档数 4 / 末项上界 100 / 参考屏障 40 / 触发线警戒 65 / 胜利线 40）
// 全部写死字面量，不从被测模块 import —— 从实现派生的断言，实现改坏了它跟着变绿。
//
// 分工：跨文件「是否存在」在这里查（构建门禁）；结构由 content/validateContent.ts 查；
// 编辑器侧的跳转信息由 editor/model.ts 的 validateDoc 查。三处都要有，别只写一处。
const COMBAT_TIER_COUNT_LITERAL = 4;
const COMBAT_TIER_TOP_LITERAL = 100;
/** W3 的参考玩家屏障：constants.ts 的 INITIAL_PLAYER.shielding（写死字面量，不读模块） */
const COMBAT_REF_SHIELDING_LITERAL = 40;
const COMBAT_MIN_POLLUTION_WARN_LITERAL = 65;
// 17 → 16：v1.0 删掉 dailyCombatLimit。
// 与 content/validateContent.ts 的 COMBAT_GLOBAL_KEYS 必须同批改 ——
// 只改一处会出现「数据能过结构校验、却被构建门禁判非法」的静默冲突。
const COMBAT_GLOBAL_KEYS_LITERAL = [
    'roundLimit', 'successLine',
    'sootheBase', 'empathyDiv', 'cravingDiv', 'shieldDiv', 'sootheMin',
    'pacifyShieldCut', 'pacifyBase', 'pacifyCravingDiv',
    'guardReduce', 'guardRecoverBase', 'guardRecoverShieldDiv',
    'damageBase', 'brutalityDiv', 'shieldingDamageScale',
];
const COMBAT_REWARD_KEYS_LITERAL = [
    'pollutionDelta', 'craving', 'paranoia', 'brutality',
    'playerEmpathy', 'playerShielding', 'playerMerit',
    'setFlags', 'nextEventId', 'timeCost',
];
const COMBAT_REWARD_BLOCKS_LITERAL = ['onWin', 'onLoseSanity', 'onLoseTimeout', 'onRetreat'];
const combatStats = [];
{
    /** 角色 id → class：E15（向导不可被疏导）与 W1（未知阵营）要用 */
    const charClassById = new Map();
    if (Array.isArray(characters)) {
        for (const c of characters) if (c && c.id) charClassById.set(c.id, c.class);
    }

    // E1 存在且可解析（readJson 解析失败会把 JSON 错误登记在 errors 里并回 null）
    if (combats === null || typeof combats !== 'object' || Array.isArray(combats)) {
        err('E1', 'combats.json', '整体不是对象（应为 { version, globals, tiers, encounters }）');
    } else {
        const globals = combats.globals;
        const tiers = combats.tiers;
        const encounters = combats.encounters;

        // ---- E13 globals 的 17 个键全部存在且类型正确 ----
        if (!globals || typeof globals !== 'object' || Array.isArray(globals)) {
            err('E13', 'combats.globals', 'globals 不是对象（17 个系数全部必填，无缺省回退）');
        } else {
            for (const key of COMBAT_GLOBAL_KEYS_LITERAL) {
                const v = globals[key];
                if (typeof v !== 'number' || !Number.isFinite(v)) {
                    err('E13', `combats.globals.${key}`, `${key} 缺失或不是数字（17 个系数全部必填）`);
                } else if (key !== 'guardReduce' && !Number.isInteger(v)) {
                    err('E13', `combats.globals.${key}`, `${key}「${String(v)}」必须是整数（guardReduce 是唯一允许小数的系数）`);
                }
            }
        }

        // ---- E10 tiers 长度 = 4、严格递增、末项 = 100 ----
        if (!Array.isArray(tiers)) {
            err('E10', 'combats.tiers', 'tiers 不是数组（分档决定每回合回涨，缺失会让战斗无法推进）');
        } else {
            if (tiers.length !== COMBAT_TIER_COUNT_LITERAL) {
                err('E10', 'combats.tiers', `tiers 长度必须是 ${COMBAT_TIER_COUNT_LITERAL}，现在是 ${tiers.length} —— 分档按上界查表，长度变了所有已配数值都会漂移`);
            }
            let prev = -Infinity;
            tiers.forEach((t, i) => {
                const at = `combats.tiers[${i}]`;
                if (!t || typeof t !== 'object') { err('E10', at, '分档不是对象'); return; }
                if (typeof t.maxPollution !== 'number') { err('E10', at, 'maxPollution 缺失或不是数字'); return; }
                if (typeof t.regen !== 'number') err('E10', at, 'regen 缺失或不是数字');
                if (typeof t.label !== 'string' || !t.label.trim()) err('E10', at, 'label 缺失或不是非空字符串');
                if (t.maxPollution <= prev) {
                    err('E10', at, `maxPollution「${String(t.maxPollution)}」必须严格大于上一档（${prev === -Infinity ? '无' : String(prev)}）—— 不递增的话查表会命中错误的回涨量`);
                }
                prev = t.maxPollution;
            });
            const last = tiers.filter(t => t && typeof t === 'object').pop();
            if (last && last.maxPollution !== COMBAT_TIER_TOP_LITERAL) {
                err('E10', 'combats.tiers', `最后一档的 maxPollution 必须是 ${COMBAT_TIER_TOP_LITERAL}（侵蚀度上限），现在是 ${String(last.maxPollution)}`);
            }
        }

        // ---- E6 胜利线恒等于第一档上界（结构性不变量，不是推荐值）----
        if (globals && typeof globals === 'object' && Array.isArray(tiers) && tiers.length > 0 && tiers[0]) {
            if (globals.successLine !== tiers[0].maxPollution) {
                err('E6', 'combats.globals.successLine',
                    `successLine「${String(globals.successLine)}」必须恒等于 tiers[0].maxPollution「${String(tiers[0].maxPollution)}」—— 语义就是「压回冷静档」，手滑改坏会让胜利判定和分档各说各话`);
            }
        }
        // ---- E7 回合上限 ----
        if (globals && typeof globals === 'object') {
            if (typeof globals.roundLimit !== 'number' || globals.roundLimit < 3 || globals.roundLimit > 30) {
                err('E7', 'combats.globals.roundLimit', `roundLimit「${String(globals.roundLimit)}」必须在 3-30 之间`);
            }
        }

        // ---- encounters ----
        if (!Array.isArray(encounters)) {
            err('E1', 'combats.encounters', 'encounters 不是数组');
        } else {
            const seen = new Set();
            let resolveCount = 0;
            encounters.forEach((ec, i) => {
                const at = `combats.encounters[${i}]${ec && ec.id ? ' ' + ec.id : ''}`;
                if (!ec || typeof ec !== 'object') { err('E1', at, '条目不是对象'); return; }

                // E2 / E3 id 唯一 + 小写 snake_case
                if (typeof ec.id !== 'string' || !ec.id) {
                    err('E2', at, '缺少 id');
                } else {
                    if (seen.has(ec.id)) err('E2', at, `id「${ec.id}」重复（运行时只有第一条会被使用，其余成为死内容）`);
                    seen.add(ec.id);
                    if (!/^[a-z][a-z0-9_]*$/.test(ec.id)) {
                        err('E3', at, `id「${ec.id}」不是小写 snake_case —— 与其它 5 个数据文件不一致，且 A11 的扫描正则只认小写，大写 id 会让 engine 里的同名字符串完全失明`);
                    }
                }

                // E4 characterId ∈ characters.json
                if (typeof ec.characterId !== 'string' || !charIds.has(ec.characterId)) {
                    err('E4', at, `characterId「${String(ec.characterId)}」不存在于 characters.json`);
                } else {
                    // E15 向导不可被疏导 / W1 未知阵营提醒
                    const cls = charClassById.get(ec.characterId);
                    if (cls === '向导') {
                        err('E15', at, `角色「${ec.characterId}」是向导，不可被疏导 —— 疏导战的对象只能是失控的哨兵`);
                    } else if (cls === '未知') {
                        warn('W1', at, `角色「${ec.characterId}」阵营/职阶未知 —— 请确认他确实可被疏导（当前按可疏导处理）`);
                    }
                }

                const entry = ec.entry;
                if (!entry || typeof entry !== 'object') {
                    err('E5', `${at}.entry`, 'entry 缺失或不是对象（没有入场门槛，这场永远无法被触发）');
                } else {
                    // E5 locationId ∈ locations.json
                    if (typeof entry.locationId !== 'string' || !locIds.has(entry.locationId)) {
                        err('E5', `${at}.entry.locationId`, `locationId「${String(entry.locationId)}」不存在于 locations.json`);
                    }
                    // E8 触发线必须严格 > 胜利线（否则进场即胜利），且 ≤ 100
                    const successLine = (globals && typeof globals === 'object') ? globals.successLine : undefined;
                    if (typeof entry.minPollution !== 'number') {
                        err('E8', `${at}.entry.minPollution`, 'minPollution 缺失或不是数字');
                    } else {
                        if (typeof successLine === 'number' && entry.minPollution <= successLine) {
                            err('E8', `${at}.entry.minPollution`,
                                `触发线 ${entry.minPollution} 不高于胜利线 ${successLine} —— 进场那一瞬间就已满足胜利条件，会出现零回合战斗（结构性不变量，不是推荐值）`);
                        }
                        if (entry.minPollution > COMBAT_TIER_TOP_LITERAL || entry.minPollution < 1) {
                            err('E8', `${at}.entry.minPollution`, `触发线 ${entry.minPollution} 越界（应在 1-${COMBAT_TIER_TOP_LITERAL}）`);
                        }
                        // W2 超出基础练度可回收上限
                        if (entry.minPollution > COMBAT_MIN_POLLUTION_WARN_LITERAL) {
                            warn('W2', `${at}.entry.minPollution`,
                                `触发线 ${entry.minPollution} 高于 ${COMBAT_MIN_POLLUTION_WARN_LITERAL}（超出基础练度可回收上限）—— 玩家必须先投资养成才够得着`);
                        }
                    }
                    // E9 最低理智
                    if (typeof entry.minSanity !== 'number' || entry.minSanity < 1 || entry.minSanity > 100) {
                        err('E9', `${at}.entry.minSanity`, `minSanity「${String(entry.minSanity)}」必须在 1-100`);
                    } else {
                        // W3 至少要能撑 3 回合看清局势。参考屏障取玩家初值 40（写死）。
                        const brutality = charClassById.has(ec.characterId)
                            ? (Array.isArray(characters) ? (characters.find(c => c && c.id === ec.characterId) || {}).brutality : undefined)
                            : undefined;
                        const g = (globals && typeof globals === 'object') ? globals : {};
                        if (typeof brutality === 'number' && typeof g.damageBase === 'number' && typeof g.brutalityDiv === 'number' && typeof g.shieldingDamageScale === 'number') {
                            const perRound = Math.round(
                                (g.damageBase + Math.floor(brutality / g.brutalityDiv))
                                * (1 - COMBAT_REF_SHIELDING_LITERAL / g.shieldingDamageScale));
                            if (entry.minSanity < Math.ceil(3 * perRound)) {
                                warn('W3', `${at}.entry.minSanity`,
                                    `minSanity ${entry.minSanity} 低于「至少撑 3 回合」的建议值 ${Math.ceil(3 * perRound)}（该敌人每回合约 ${perRound} 点，按参考屏障 ${COMBAT_REF_SHIELDING_LITERAL} 折算）`);
                            }
                        }
                    }

                    // ---- E16 chance：随机战斗概率 ----
                    // 缺席 = 不参与随机（安全地点只有这一种表示法）。
                    // 0 是非法值：「概率 0」与「没挂战斗」表达同一件事，两套写法必生静默失效。
                    if (entry.chance !== undefined) {
                        const cAt = `${at}.entry.chance`;
                        const cv = entry.chance;
                        if (typeof cv !== 'number' || !Number.isFinite(cv)) {
                            err('E16', cAt, `chance「${String(cv)}」不是有限数字（随机概率必须是 0–1 之间的小数）`);
                        } else if (cv === 0) {
                            err('E16', cAt, 'chance 为 0 是非法的 —— 「概率 0」与「这个地点不挂战斗」表达同一件事，两套写法会静默变成另一个游戏。要让它不参与随机，直接删掉 chance 字段');
                        } else if (cv < 0 || cv > 1) {
                            err('E16', cAt, `chance「${cv}」必须在 0（不含）到 1 之间`);
                        }
                    }
                }

                // E11 / E12 结算块
                const rw = ec.rewards;
                if (!rw || typeof rw !== 'object') {
                    err('E12', `${at}.rewards`, 'rewards 缺失或不是对象（应为 onWin / onLoseSanity / onLoseTimeout / onRetreat 四块）');
                } else {
                    for (const block of COMBAT_REWARD_BLOCKS_LITERAL) {
                        const b = rw[block];
                        const bat = `${at}.rewards.${block}`;
                        if (!b || typeof b !== 'object') { err('E12', bat, `结算块 ${block} 缺失或不是对象`); continue; }
                        resolveCount++;
                        for (const key of COMBAT_REWARD_KEYS_LITERAL) {
                            const has = Object.prototype.hasOwnProperty.call(b, key);
                            if (!has) { err('E12', `${bat}.${key}`, `缺少字段 ${key} —— 十项全填，不做「缺了就不改」的缺省兜底`); continue; }
                            const v = b[key];
                            if (key === 'setFlags') {
                                if (typeof v !== 'object' || v === null || Array.isArray(v)) err('E12', `${bat}.${key}`, 'setFlags 不是对象');
                            } else if (key === 'nextEventId') {
                                if (v !== null && typeof v !== 'string') err('E12', `${bat}.${key}`, 'nextEventId 必须是字符串或 null');
                                // E11 非 null 时必须能在 events.json 找到
                                else if (typeof v === 'string' && v && !eventIds.has(v)) {
                                    err('E11', `${bat}.nextEventId`, `后续事件「${v}」不存在于 events.json —— 结算后接不上剧情`);
                                }
                            } else if (typeof v !== 'number' || !Number.isFinite(v)) {
                                err('E12', `${bat}.${key}`, `${key}「${String(v)}」不是数字`);
                            }
                        }
                    }
                }
            });
            combatStats.push(`encounters ${encounters.length}（结算块 ${resolveCount}）/ tiers ${Array.isArray(tiers) ? tiers.length : 0}`);
        }

        // ---- E14 同一 flag 不得在两个数据源里各写一遍 ----
        for (const k of combatFlagNames) {
            const also = [];
            if (eventFlagNames.has(k)) also.push('events.json');
            if (unlockFlagNames.has(k)) also.push('unlocks.json');
            if (also.length > 0) {
                err('E14', `combats.json setFlags「${k}」`, `该 flag 在 ${also.join(' 与 ')} 里也登记了 —— 两个数据源各写一遍，将来改一边另一边静默失配`);
            }
        }
    }
}

// ---------- W4 挂载战斗入口的 ACTION 事件，宿主行动耗时过长 ----------
// 战斗由事件选项进入（EventChoice.startCombatId）。若宿主行动本身就要耗掉大半天，
// 「进战斗 → 结算再 +2h」会把一整天吃掉，玩家会觉得被时间惩罚了两次。
// 本轮 combats.json 已就位而事件侧尚未挂 startCombatId，所以这条当前恒不触发；
// Step 9 给 EventChoice 加 startCombatId 后立刻生效，不需要再改这里。
{
    const COMBAT_TIME_COST_WARN_LITERAL = 2;
    const actionTimeCost = new Map();
    if (Array.isArray(locations)) {
        for (const l of locations) {
            for (const a of (l && Array.isArray(l.actions) ? l.actions : [])) {
                if (a && a.id) actionTimeCost.set(a.id, a.timeCost);
            }
        }
    }
    if (Array.isArray(events)) {
        for (const e of events) {
            if (!e || typeof e !== 'object') continue;
            const tr = e.trigger || {};
            if (tr.type !== 'ACTION') continue;
            for (const c of (e.choices || [])) {
                const cid = c && c.startCombatId;
                if (typeof cid !== 'string' || !cid) continue;
                const tc = actionTimeCost.get(tr.actionId);
                if (typeof tc === 'number' && tc > COMBAT_TIME_COST_WARN_LITERAL) {
                    warn('W4', `events ${e.id || '(无id)'} 行动 ${tr.actionId}`,
                        `宿主行动耗时 ${tc}h 超过 ${COMBAT_TIME_COST_WARN_LITERAL}h，加上结算的 timeCost 会吃掉大半天 —— 战斗入口建议挂在短行动上`);
                }
            }
        }
    }
}

// ---------- E17 战斗入口死链（两种载体：地点行动 + 事件选项）----------
// 遭遇被删 / 改名后，指着它的按钮不会报错，只会「点了没反应」——必须在体检里
// 把它钉成 error。编辑器侧的同名规则在 content/validateContent.ts 的
// validateCombatLink，两处口径必须一致（不一致的话编辑器和体检会互相打架）。
// 三种入口共用同一份 encounters 定义，所以两个载体查的是同一个 id 集合。
{
    const encIds = new Set();
    if (combats && typeof combats === 'object' && Array.isArray(combats.encounters)) {
        for (const ec of combats.encounters) {
            if (ec && typeof ec.id === 'string' && ec.id) encIds.add(ec.id);
        }
    }
    const checkCombatLink = (holder, at) => {
        if (holder.startCombatId === undefined) return;
        const cid = holder.startCombatId;
        if (typeof cid !== 'string' || !cid.trim()) {
            err('E17', at, `startCombatId「${JSON.stringify(cid)}」不是非空字符串（删掉这个字段即表示这条载体不挂战斗）`);
            return;
        }
        if (!encIds.has(cid)) {
            err('E17', at, `startCombatId「${cid}」在 combats.json 里查不到 —— 遭遇被删/改名后这里就是死链，玩家点了会直接被弹回`);
        }
    };
    if (Array.isArray(locations)) {
        for (const l of locations) {
            if (!l || typeof l !== 'object') continue;
            for (const a of (Array.isArray(l.actions) ? l.actions : [])) {
                if (!a || typeof a !== 'object') continue;
                checkCombatLink(a, `locations ${l.id || '(无id)'} 行动 ${a.id || '(无id)'}`);
            }
        }
    }
    if (Array.isArray(events)) {
        for (const e of events) {
            if (!e || typeof e !== 'object') continue;
            (Array.isArray(e.choices) ? e.choices : []).forEach((c, i) => {
                if (!c || typeof c !== 'object') return;
                checkCombatLink(c, `events ${e.id || '(无id)'} 选项${i + 1}`);
            });
        }
    }
}

// ---------- A13 家具行动可达（warn 级：沙发死链待设计终审） ----------
try {
    const constantsSrc = readFileSync(join(ROOT, 'constants.ts'), 'utf8');
    const dorm = Array.isArray(locations) ? locations.find((l) => l && l.id === 'DORM') : null;
    const dormActionIds = new Set((dorm && dorm.actions || []).map((a) => a && a.id).filter(Boolean));
    for (const m of constantsSrc.matchAll(/actionIds:\s*\[([^\]]*)\]/g)) {
        for (const idM of m[1].matchAll(/['"]([^'"]+)['"]/g)) {
            const id = idM[1];
            if (!dormActionIds.has(id)) {
                warn('A13', 'constants.ts INITIAL_FURNITURE', `家具引用的行动「${id}」不在宿舍(DORM)的 actions 里——该家具按钮永远不会渲染`);
            }
        }
    }
} catch {
    warn('A13', 'constants.ts', '无法解析家具数据（文件缺失或结构变化）');
}

// ---------- A18 数值显示名（labels.json）----------
// key 必须对应一个真实数值字段 —— 没读者的显示名改了游戏里也不变（死内容）；
// 值必须是「字段名 → 非空字符串」。白名单写死字面量（与 types.ts 的字段一一对应）。
{
    const PLAYER_LABEL_KEYS = new Set(['stamina', 'sanity', 'empathy', 'shielding', 'merit', 'cleanliness', 'day']);
    const CHAR_LABEL_KEYS = new Set(['craving', 'paranoia', 'pollution', 'brutality', 'shielding']);
    if (!labels || typeof labels !== 'object' || Array.isArray(labels)) {
        err('A18', 'labels.json', '整体不是对象（应为 { player: {}, characters: {} }）');
    } else {
        for (const [section, whitelist] of [['player', PLAYER_LABEL_KEYS], ['characters', CHAR_LABEL_KEYS]]) {
            const map = labels[section];
            if (!map || typeof map !== 'object' || Array.isArray(map)) {
                err('A18', `labels.${section}`, '缺失或不是对象（应为「字段名 → 显示名」）');
                continue;
            }
            for (const [k, v] of Object.entries(map)) {
                if (typeof v !== 'string' || !v.trim()) {
                    err('A18', `labels.${section}.${k}`, '显示名缺失或不是非空字符串（没填就删掉这个键，回退显示字段名）');
                    continue;
                }
                if (!whitelist.has(k)) {
                    warn('A18', `labels.${section}.${k}`, `「${k}」不是已知的数值字段——这个显示名没有任何读者（写错字段名？）`);
                }
            }
        }
    }
}

// ---------- A19 通讯对话树（chats.json，第 8 个数据文件）----------
// 与 content/validateContent.ts 的 validateChats 同口径，但这里是跨文件视角：
// 手里有 characters.json 的 charIds，孤儿树和 changes 的 target 归属都在这里查。
// 分档原则同 A16/A17：error 只留给「不修就跑不了」（结构坏、选项断线、效果落空），
// warn 用于「体验受损但不崩」（孤儿树 / 缺入口 / 空选项 / value=0）。
const a19Stats = [];
{
    if (!chats || typeof chats !== 'object' || Array.isArray(chats)) {
        err('A19', 'chats.json', '整体不是对象（应为 { version, chats: { 角色id: 对话树 } }）');
    } else if (!chats.chats || typeof chats.chats !== 'object' || Array.isArray(chats.chats)) {
        err('A19', 'chats.chats', '不是对象（应为「角色id → 对话树」）');
    } else {
        let treeCount = 0;
        let nodeCount = 0;
        let optionCount = 0;
        for (const [cid, tree] of Object.entries(chats.chats)) {
            const at = `chats.${cid}`;
            if (!charIds.has(cid)) {
                warn('A19', at, `角色「${cid}」不在 characters.json 里——这棵树是孤儿，游戏会忽略它（角色被删时编辑器会级联清理，看到这条说明是手改的 JSON）`);
            }
            if (!tree || typeof tree !== 'object' || Array.isArray(tree)) {
                err('A19', at, '对话树不是对象——整棵剔除');
                continue;
            }
            treeCount++;
            const stateNames = Object.keys(tree);
            if (stateNames.length === 0) {
                warn('A19', at, '对话树是空的（没有任何状态）——游戏里等同没有树');
                continue;
            }
            if (!stateNames.includes('initial')) {
                warn('A19', at, '缺少 initial 状态——聊天入口固定从 initial 开始，缺了它玩家点进来会显示「暂无对话」');
            }
            for (const [state, node] of Object.entries(tree)) {
                const nat = `${at}.${state}`;
                if (!node || typeof node !== 'object' || Array.isArray(node)) {
                    err('A19', nat, '节点不是对象——被剔除');
                    continue;
                }
                nodeCount++;
                if (!Array.isArray(node.options)) {
                    err('A19', nat, 'options 不是数组——节点被剔除');
                    continue;
                }
                if (node.options.length === 0) {
                    warn('A19', nat, '没有任何选项——玩家走到这里会卡住');
                }
                node.options.forEach((o, j) => {
                    const oat = `${nat} 选项${j + 1}`;
                    if (!o || typeof o !== 'object') { err('A19', oat, '选项不是对象——被剔除'); return; }
                    optionCount++;
                    if (typeof o.text !== 'string' || !o.text.trim()) err('A19', oat, '玩家消息 text 缺失或为空——被剔除');
                    if (typeof o.reply !== 'string' || !o.reply.trim()) err('A19', oat, '角色回复 reply 缺失或为空——被剔除');
                    if (typeof o.nextState !== 'string' || !o.nextState.trim()) {
                        err('A19', oat, 'nextState 缺失或为空——被剔除');
                    } else if (!stateNames.includes(o.nextState)) {
                        err('A19', oat, `nextState「${o.nextState}」在这棵树里不存在——玩家选完会断线`);
                    }
                    if (o.changes !== undefined) {
                        if (!Array.isArray(o.changes)) {
                            err('A19', oat, 'changes 不是数组');
                        } else {
                            o.changes.forEach((ef, k) => {
                                const eat = `${oat} 效果${k + 1}`;
                                if (!ef || typeof ef !== 'object' || typeof ef.target !== 'string'
                                    || typeof ef.stat !== 'string'
                                    || typeof ef.value !== 'number' || !Number.isFinite(ef.value)) {
                                    err('A19', eat, 'change 需要 {target, stat, value:number}');
                                    return;
                                }
                                if (ef.target === 'PLAYER') {
                                    checkStat('PLAYER', ef.stat, eat);
                                } else if (charIds.has(ef.target)) {
                                    checkStat(ef.target, ef.stat, eat);
                                } else {
                                    err('A19', eat, `changes 的 target「${ef.target}」既不是 PLAYER 也不在 characters.json 里——效果会静默落空`);
                                }
                                if (ef.value === 0) warn('A19', eat, 'value=0（数值无变化，可能忘了填）');
                            });
                        }
                    }
                });
            }
        }
        a19Stats.push(`对话树 ${treeCount} 棵 / 状态 ${nodeCount} 个 / 选项 ${optionCount} 条`);
    }
}

// ---------- A20 月度考核框架（evaluations.json，第 9 个数据文件）----------
// 低耦合校验原则：不卡未来自定义属性名（未知 stat 仅 warn 不 error），
// 但结构损坏、无效角色/事件死链或重复 id 必须报 error。
const a20Stats = [];
{
    const SCHED_MODES = new Set(['RECURRING', 'FIXED_DAYS']);
    const CRIT_TYPES = new Set(['PLAYER_STAT', 'CHAR_STAT', 'GROUP_STAT', 'FLAG', 'EVENT_COMPLETED']);
    const AGG_MODES = new Set(['ALL', 'ANY', 'AVG', 'MAX', 'MIN', 'COUNT']);
    const CMPS = new Set(['gte', 'lte', 'gt', 'lt', 'eq']);
    if (!evaluations || typeof evaluations !== 'object' || Array.isArray(evaluations)) {
        err('A20', 'evaluations.json', '整体不是对象（应为 { version, enabled, plans }）');
    } else if (!Array.isArray(evaluations.plans)) {
        err('A20', 'evaluations.plans', 'plans 不是数组');
    } else {
        let critCount = 0;
        let tierCount = 0;
        const seenPlans = new Set();
        evaluations.plans.forEach((plan, pi) => {
            const at = `evaluations.plans[${pi}]${plan && plan.id ? ' ' + plan.id : ''}`;
            if (!plan || typeof plan !== 'object') { err('A20', at, '方案不是对象'); return; }
            if (typeof plan.id !== 'string' || !plan.id.trim()) err('A20', at, '缺少方案 id');
            else if (seenPlans.has(plan.id)) err('A20', at, `方案 id「${plan.id}」重复`);
            else seenPlans.add(plan.id);

            const s = plan.schedule;
            if (!s || typeof s !== 'object') {
                err('A20', `${at}.schedule`, 'schedule 缺失或不是对象');
            } else if (!SCHED_MODES.has(s.mode)) {
                err('A20', `${at}.schedule.mode`, `mode「${String(s.mode)}」必须是 RECURRING 或 FIXED_DAYS`);
            } else if (s.mode === 'RECURRING') {
                if (typeof s.intervalDays !== 'number' || !Number.isInteger(s.intervalDays) || s.intervalDays < 1) {
                    err('A20', `${at}.schedule.intervalDays`, 'intervalDays 必须是 >= 1 的整数');
                }
                if (typeof s.startDay !== 'number' || !Number.isInteger(s.startDay) || s.startDay < 1) {
                    err('A20', `${at}.schedule.startDay`, 'startDay 必须是 >= 1 的整数');
                }
            }

            const seenCrits = new Set();
            if (!Array.isArray(plan.criteria)) {
                err('A20', `${at}.criteria`, 'criteria 不是数组');
            } else {
                plan.criteria.forEach((cr, ci) => {
                    const cat = `${at}.criteria[${ci}]`;
                    if (!cr || typeof cr !== 'object') { err('A20', cat, '条目不是对象'); return; }
                    critCount++;
                    if (typeof cr.id !== 'string' || !cr.id.trim()) err('A20', cat, '条目缺少 id');
                    else if (seenCrits.has(cr.id)) err('A20', cat, `条目 id「${cr.id}」重复`);
                    else seenCrits.add(cr.id);
                    if (!CRIT_TYPES.has(cr.type)) { err('A20', `${cat}.type`, `type「${String(cr.type)}」无效`); return; }
                    if (cr.type === 'PLAYER_STAT' || cr.type === 'CHAR_STAT') {
                        if (cr.type === 'CHAR_STAT' && (!cr.target || !charIds.has(cr.target))) {
                            warn('A20', `${cat}.target`, `角色「${String(cr.target)}」不在 characters.json 里`);
                        }
                        if (typeof cr.stat !== 'string' || !cr.stat.trim()) err('A20', `${cat}.stat`, '缺少数值字段 stat');
                        if (!CMPS.has(cr.comparison)) err('A20', `${cat}.comparison`, 'comparison 无效');
                        if (typeof cr.value !== 'number' || !Number.isFinite(cr.value)) err('A20', `${cat}.value`, 'value 必须是数字');
                    } else if (cr.type === 'GROUP_STAT') {
                        if (!AGG_MODES.has(cr.aggregate)) err('A20', `${cat}.aggregate`, 'aggregate 无效');
                        if (cr.aggregate !== 'COUNT' && (typeof cr.stat !== 'string' || !cr.stat.trim())) err('A20', `${cat}.stat`, '缺少数值字段 stat');
                        if (!CMPS.has(cr.comparison)) err('A20', `${cat}.comparison`, 'comparison 无效');
                        if (typeof cr.value !== 'number' || !Number.isFinite(cr.value)) err('A20', `${cat}.value`, 'value 必须是数字');
                    } else if (cr.type === 'FLAG') {
                        if (typeof cr.flagName !== 'string' || !cr.flagName.trim()) err('A20', `${cat}.flagName`, '缺少 flagName');
                    } else if (cr.type === 'EVENT_COMPLETED') {
                        if (typeof cr.eventId !== 'string' || !cr.eventId.trim()) err('A20', `${cat}.eventId`, '缺少 eventId');
                        else if (!eventIds.has(cr.eventId)) warn('A20', `${cat}.eventId`, `事件「${cr.eventId}」不存在于 events.json`);
                    }
                });
            }

            const seenTiers = new Set();
            if (!Array.isArray(plan.tiers) || plan.tiers.length === 0) {
                err('A20', `${at}.tiers`, 'tiers 为空或不是数组');
            } else {
                plan.tiers.forEach((tr, ti) => {
                    const tat = `${at}.tiers[${ti}]`;
                    if (!tr || typeof tr !== 'object') { err('A20', tat, '档位不是对象'); return; }
                    tierCount++;
                    if (typeof tr.id !== 'string' || !tr.id.trim()) err('A20', tat, '档位缺少 id');
                    else if (seenTiers.has(tr.id)) err('A20', tat, `档位 id「${tr.id}」重复`);
                    else seenTiers.add(tr.id);
                    if (Array.isArray(tr.changes)) {
                        tr.changes.forEach((ch, chi) => {
                            if (!ch || typeof ch !== 'object' || typeof ch.target !== 'string' || typeof ch.stat !== 'string' || typeof ch.value !== 'number') {
                                err('A20', `${tat}.changes[${chi}]`, 'change 需要 {target, stat, value:number}');
                            } else if (ch.target !== 'PLAYER' && !charIds.has(ch.target)) {
                                warn('A20', `${tat}.changes[${chi}]`, `target「${ch.target}」不在 characters.json 里`);
                            }
                        });
                    }
                    if (typeof tr.nextEventId === 'string' && tr.nextEventId.trim() && !eventIds.has(tr.nextEventId)) {
                        err('A20', `${tat}.nextEventId`, `nextEventId「${tr.nextEventId}」不存在于 events.json`);
                    }
                });
            }
        });
        a20Stats.push(`考核方案 ${evaluations.plans.length} 套 / 指标 ${critCount} 条 / 档位 ${tierCount} 个`);
    }
}

// ---------- A21 任务系统（missions.json，第 10 个数据文件）----------
const a21Stats = [];
{
    const CATEGORIES = new Set(['MAIN', 'CHARACTER', 'SIDE']);
    const TRIGGER_MODES = new Set(['STORY_ONLY', 'AUTO']);
    const DEADLINE_MODES = new Set(['NONE', 'DAYS_AFTER_ACCEPT', 'FIXED_DAY']);
    if (!missions || typeof missions !== 'object' || Array.isArray(missions)) {
        err('A21', 'missions.json', '整体不是对象（应为 { version, missions }）');
    } else if (!Array.isArray(missions.missions)) {
        err('A21', 'missions.missions', 'missions 不是数组');
    } else {
        const seenMissions = new Set();
        let objectiveCount = 0;
        const checkOutcome = (out, oat) => {
            if (!out || typeof out !== 'object') return;
            if (Array.isArray(out.changes)) {
                out.changes.forEach((ch, ci) => {
                    if (!ch || typeof ch !== 'object' || typeof ch.target !== 'string' || typeof ch.stat !== 'string' || typeof ch.value !== 'number') {
                        err('A21', `${oat}.changes[${ci}]`, 'change 需要 {target, stat, value:number}');
                    } else if (ch.target !== 'PLAYER' && !charIds.has(ch.target)) {
                        warn('A21', `${oat}.changes[${ci}]`, `target「${ch.target}」不在 characters.json 里`);
                    } else {
                        checkStat(ch.target, ch.stat, `${oat}.changes[${ci}]`);
                    }
                });
            }
            if (typeof out.nextEventId === 'string' && out.nextEventId.trim() && !eventIds.has(out.nextEventId)) {
                err('A21', `${oat}.nextEventId`, `nextEventId「${out.nextEventId}」不存在于 events.json`);
            }
        };

        missions.missions.forEach((m, mi) => {
            const at = `missions.missions[${mi}]${m && m.id ? ' ' + m.id : ''}`;
            if (!m || typeof m !== 'object') { err('A21', at, '条目不是对象'); return; }
            if (typeof m.id !== 'string' || !m.id.trim()) err('A21', at, '缺少任务 id');
            else if (seenMissions.has(m.id)) err('A21', at, `任务 id「${m.id}」重复`);
            else seenMissions.add(m.id);

            if (typeof m.title !== 'string' || !m.title.trim()) err('A21', at, '缺少任务标题 title');
            if (!CATEGORIES.has(m.category)) err('A21', `${at}.category`, `category「${String(m.category)}」无效`);
            if (!TRIGGER_MODES.has(m.triggerMode)) err('A21', `${at}.triggerMode`, `triggerMode「${String(m.triggerMode)}」无效`);
            if (m.characterId !== undefined && m.characterId !== 'NONE' && !charIds.has(m.characterId)) {
                warn('A21', `${at}.characterId`, `关联角色「${m.characterId}」不存在于 characters.json`);
            }
            if (!m.deadline || typeof m.deadline !== 'object' || !DEADLINE_MODES.has(m.deadline.mode)) {
                err('A21', `${at}.deadline`, 'deadline.mode 必须是 NONE / DAYS_AFTER_ACCEPT / FIXED_DAY');
            }
            const tc = m.triggerConditions;
            if (tc && typeof tc === 'object') {
                if (tc.locationId !== undefined && !locIds.has(tc.locationId)) {
                    warn('A21', `${at}.triggerConditions.locationId`, `地点「${tc.locationId}」不在 locations.json 里`);
                }
                for (const eid of tc.eventsCompleted || []) {
                    if (!eventIds.has(eid)) err('A21', `${at}.triggerConditions.eventsCompleted`, `事件「${eid}」不存在于 events.json`);
                }
                for (const sc of tc.stats || []) {
                    if (sc && sc.stat !== undefined) checkStat(sc.target, sc.stat, `${at}.triggerConditions.stats`);
                }
            }

            if (!Array.isArray(m.objectives) || m.objectives.length === 0) {
                warn('A21', `${at}.objectives`, 'objectives 为空（任务将无法交付）');
            } else {
                const seenObj = new Set();
                m.objectives.forEach((obj, oi) => {
                    const oat = `${at}.objectives[${oi}]`;
                    if (!obj || typeof obj !== 'object') { err('A21', oat, '目标不是对象'); return; }
                    objectiveCount++;
                    if (typeof obj.id !== 'string' || !obj.id.trim()) err('A21', oat, '目标缺少 id');
                    else if (seenObj.has(obj.id)) err('A21', oat, `目标 id「${obj.id}」重复`);
                    else seenObj.add(obj.id);
                    const oc = obj.conditions;
                    if (oc && typeof oc === 'object') {
                        if (oc.locationId !== undefined && !locIds.has(oc.locationId)) {
                            warn('A21', `${oat}.conditions.locationId`, `地点「${oc.locationId}」不在 locations.json 里`);
                        }
                        for (const eid of oc.eventsCompleted || []) {
                            if (!eventIds.has(eid)) err('A21', `${oat}.conditions.eventsCompleted`, `事件「${eid}」不存在于 events.json`);
                        }
                        for (const sc of oc.stats || []) {
                            if (sc && sc.stat !== undefined) checkStat(sc.target, sc.stat, `${oat}.conditions.stats`);
                        }
                    }
                });
            }

            checkOutcome(m.rewards, `${at}.rewards`);
            checkOutcome(m.onExpire, `${at}.onExpire`);
        });
        a21Stats.push(`任务 ${missions.missions.length} 项 / 目标 ${objectiveCount} 条`);
    }
}

// ---------- 汇总 ----------
console.log('===== 内容数据体检 (check-content) =====');
console.log(`数据规模：${eventIds.size} 事件 / ${charIds.size} 角色 / ${locIds.size} 地点 / ${actionIds.size} 行动 / ${flagNames.size} flag`);
if (a14Stats.length > 0) console.log(`A14 枚举对齐：${a14Stats.join('；')}`);
if (a15Stats.length > 0) console.log(`A15 初始状态装配：${a15Stats.join('；')}`);
if (a16Stats.length > 0) console.log(`A16 行动 special：${a16Stats.join('；')}`);
if (a17Stats.length > 0) console.log(`A17 历法作息：${a17Stats.join('；')}`);
if (combatStats.length > 0) console.log(`战斗（combats.json）：${combatStats.join('；')}`);
if (a19Stats.length > 0) console.log(`A19 通讯对话（chats.json）：${a19Stats.join('；')}`);
if (a20Stats.length > 0) console.log(`A20 月度考核（evaluations.json）：${a20Stats.join('；')}`);
if (a21Stats.length > 0) console.log(`A21 任务系统（missions.json）：${a21Stats.join('；')}`);
if (errors.length > 0) {
    console.log(`\n✘ ${errors.length} 个错误：`);
    for (const e of errors) console.log('  ' + e);
}
if (warns.length > 0) {
    console.log(`\n⚠ ${warns.length} 个提醒：`);
    for (const w of warns) console.log('  ' + w);
}
if (errors.length === 0 && warns.length === 0) console.log('✔ 全部断言通过');
else if (errors.length === 0) console.log('\n✔ 无错误（有提醒，不阻断构建）');

process.exit(errors.length > 0 ? 1 : 0);
