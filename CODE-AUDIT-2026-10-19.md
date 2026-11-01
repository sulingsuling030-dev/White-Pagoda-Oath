# 白塔誓约：哨向羁绊 — 代码与可维护性体检报告

**日期**：2026-10-19
**方式**：三人并行独立审查（架构 / 程序 / 质量）→ 主理人交叉仲裁
**范围**：content 数据层、engine 规则层、editor 读写链路、构建打包链路 **深审**；UI 组件与样式层 **快扫**
**原则**：全程只读，未改动任何一行代码

---

## 0. 结论速读

| 维度 | 评分 | 审查人 |
|---|---|---|
| 架构与可维护性 | **6.5 / 10** | 柯桥良（架构总监） |
| 源码质量 | **6.5 / 10** | 寇豆码（主程序） |
| 质量保障 | **2.5 / 10**（第二轮复核后由 3.0 下调） | 严过关（QA） |

**一句话结论：骨架是好的，护栏是坏的。**

三层分离的意图是真的 —— engine 零 React/DOM 依赖、content 零反向依赖、单一校验层 + 编辑器三重锚点（history / baseline / origin）在同类项目里属上乘。但撑住长期开发的**三道护栏同时是坏的**：类型闸门是假绿灯、校验层对内容语义错误失明、备份形同虚设。

**「适不适合长期开发」的直接回答**：
架构**适合**，现状**不适合**。差的不是设计水平，是安全网。把下面的「第 0 批 + 第 1 批」做完（约半天，几乎零代码逻辑改动），这个项目就能进入可长期开发状态；在此之前，每一次让 AI 改代码都是在没有仪表盘的情况下开车。

---

## 1. 三方共识（三人都独立点名 → 最高优先级）

| 编号 | 共识问题 | 三方各自的证据 |
|---|---|---|
| **C1** | **tsc 闸门对整个 UI 层失明** | 架构：实测加 `--strict` 后 3247 行报错；QA：实测 3206 错，且 `@types/react` 未安装 → 29 个 .tsx（占源码 77%）零类型检查；程序：tsconfig 未开 strict，跨 JSON 边界全靠 `as` 断言 |
| **C2** | **校验层拦不住「内容语义错」** | QA：stat 名拼错、事件链死链、引用不存在对象，实测全部 0 错且坏数据存活进运行时；程序：`validateDoc` 漏 3 类引用检查、validateContent 与 validateDoc 接缝漏雨；架构：`as unknown as X[]` 让内容漂移零成本零告警 |
| **C3** | **备份形同虚设** | 程序：`.bak` 只留一代盖不住连续两次误存；QA：全项目无任何代码回读 `.bak`，恢复=手改后缀；架构：叠加 3 秒自动保存直写源 JSON + 无 git = 一次误操作不可逆 |

---

## 2. 致命问题（合并去重后 10 条）

| # | 问题 | 证据（文件:行） | 来源 |
|---|---|---|---|
| **F1** | **缺 `@types/react`，77% 源码零类型检查** | `package.json:22-30` 未装；`node_modules\@types` 实测只有 babel__*/estree/node/retry | 架构 + QA |
| **F2** | **tsconfig 未开严格模式** | `tsconfig.json` 全文无 `strict`/`noImplicitAny`/`noUnusedLocals`；实测 baseline exit=0，加 strict 后 exit=2 | 架构 + QA + 程序 |
| **F3** | **打包闸门是双重假绿灯**：两种独立故障形态都必须修 | 形态一「有错也放行」：`build-with-log.mjs:197-199` 非 TTY 时 `ask()` 返回 `''` → `goOn=true`。形态二「没查也说查过」：`:93-96` spawn 失败（node_modules 缺失/损坏）只追加 `[spawn error]` 文本，两个正则都匹配不到 → 打印「✔ 类型检查通过」且 **exit 0**——QA 实测复现：tsc 报 MODULE_NOT_FOUND 时 `只检查类型.bat` 仍显示「[OK] Type check passed. No errors.」。**只加 `--strict` 修不了形态二，两条必须同批修** | 架构 + QA 实测 |
| **F4** | **编辑器保存 4 个 JSON 无事务，失败无回滚** | `EditorApp.tsx:300-311` 顺序 await 写 4 个文件，第 3 个失败时 events 新、characters 旧 → 跨文件死链，catch 只弹 toast | 程序 |
| **F5** | **`toJson` 可写出字面 `undefined`，导致构建硬失败** | `editor/model.ts:222` `JSON.stringify(undefined)+'\n'` = `"undefined\n"`。最短触发路径：`importBackup`（`model.ts:561-569`）**只校验 `doc.events` 存在**，不校验其余三字段 → 导入缺 `locations` 的备份 → 写出坏的 `locations.json` → 下次打包 `content/locations.ts:17` 的 JSON import 直接炸。定性修正：自动保存（`EditorApp.tsx:264-266`）会拦住（安全），**手动保存（`:268`）弹确认后用户可强行通过**。根因修复在 `importBackup` 补齐四字段校验 | 程序 + 架构 |
| **F6** | **草稿零校验，损坏即编辑器打不开，无自救入口** | `editor/model.ts:294-301/561-569` + `EditorApp.tsx:70` 启动即 `as EditorDoc` | 程序 |
| **F7** | **试玩握手是校验层唯一破口，且会话内不可恢复** | `App.tsx:163` `setAllEvents(p.events as GameEvent[])` —— `eventRegistry.ts:21-23` 的 `setAllEvents` 是全项目唯一**不经 `validateEvents` + `sanitizeEvents` 直接改写注册表**的入口；试玩一次后，「继续正常游玩」（`App.tsx:356`）期望 `resetAllEvents` 还原，但**全项目对它零调用**（grep 实证）→ 本场会话（含所有原生剧情弹窗）持续使用草稿数据，直到刷新页面 | 程序 + 架构 |
| **F8** | **内容藏在 UI 层，content 铁律在聊天链路上失效** | `MentalSyncScreen.tsx:21-58` CHAT_TREES 四人完整对话树；`ForumScreen.tsx:6` INITIAL_POSTS；`GrayNetScreen.tsx:5` POSTS —— 编辑器不可见不可改、validateContent 不覆盖 | 架构 + 程序 |
| **F9** | **engine 硬编码 8 处 actionId，改名/删除静默失效** | `engine/actions.ts:116/138/152/159/173/176/179` + `:23-25` 冷却表；真相在 `content/data/locations.json`。改名后不报错，只表现为「这个行动没特殊效果」 | 架构 + 程序 |
| **F10** | **无版本控制 + 自动保存直写源 JSON** | 项目根目录实测无 `.git`；`EditorApp.tsx:413` 停编 3 秒即写盘；`fsStore.ts:226-231` 只留一代 `.bak` | 架构 |

---

## 3. 高危问题（合并去重后 16 条）

| # | 问题 | 证据 | 来源 |
|---|---|---|---|
| **H1** | 编辑器只写不读磁盘，ORIGIN 基于**打包快照** → 手改/AI 改 JSON 未重新打包 → 打开编辑器 3 秒后自动保存**覆盖你的手改** | `fsStore.ts` 无任何读取导出；`EditorApp.tsx:62-67` projectDoc() 取编译进 HTML 的 GAME_EVENTS；`fsStore.ts:139` 用 `events.ts` 判断 content 目录（真相早已是 `data/events.json`） | 架构 + 程序 |
| **H2** | 老存档整体覆盖 `characters`，加新角色后读老档即消失 | `App.tsx:204-211` `{...INITIAL_GAME_STATE, ...savedState}` | 架构 |
| **H3** | 存档只有 localStorage、无导出导入、无 version/schema 校验 | `SaveLoadModal.tsx:20/29/54/78` `WT_SAVES_V2` 3 槽位；`:43-48` SaveSlot 无 version 字段；`:29-37` 只 JSON.parse + try/catch | 架构 + QA |
| **H4** | `.bak` 只出现在写路径——**全项目没有任何实际可执行的回滚手段** | `fsStore.ts:221-233`（写入点 `:215`/`:227`）；grep 实证 `.bak` 仅两处、全在写路径，无任何读取函数；`:232` 备份失败被静默吞。所谓「备份」目前只是「磁盘上躺着一个改后缀才能用的旧文件」 | 程序 + QA + 架构 |
| **H5** | 编辑器 history/baseline 存 localStorage，清浏览数据即归零 | `editor/model.ts:371-373` `WT_EDITOR_HISTORY_V1` / `WT_EDITOR_BASELINE_V1` | QA |
| **H6** | **stat 名拼错 → 事件静默永不触发（最阴的一种坏）** | 实测样本 S1（`stat:"staminaa"`）→ 0 错；`validateContent.ts:204` 只判 `isStr`；`conditions.ts:18` unwrap 返回 0 → compare 恒 false | QA 实测 |
| **H7** | 事件链死链拦不住，运行时静默关窗 | 实测 N1 → error=0 且 `sanitizeEvents` kept=1；`validateContent.ts:69` 只判 isStr；`App.tsx:302` `getEventById ?? null` | QA 实测 + 程序 |
| **H8** | 交叉引用校验只在编辑器，绕开即裸奔 | `validateContent.ts:13-15` 明写「跨文件引用由编辑器负责」 | QA + 程序 |
| **H9** | 「红字提示」只打进 console，单文件 HTML 里玩家看不到 | `validateContent.ts:241-251` reportIssues 仅 console.error/warn，`loadEvents` 不返回 issues | QA |
| **H10** | 内容为空 / 数值越界 / 解锁矛盾 / 事件链成环 / 重复 id 全不报警 | 实测 N3(空数组)、S3(value:99999)、N8(-99999)、N6(minDay999>maxDay1)、N9(成环)、N5(重复id) 全部 0 错 | QA 实测 |
| **H11** | 同一份知识三份拷贝：STAGES / TRIGGER_TYPES / COMPARISONS | `types.ts:335-341`、`validateContent.ts:36-38`、`editor/model.ts:31-37` | 架构 + 程序 |
| **H12** | 数值字段清单 4 份 | `types.ts:211-218`、`editor/model.ts:49-74`、`editor/sandbox.ts:33-45`、`engine/conditions.ts:11` | 程序 |
| **H13** | engine 不是纯函数：`Math.random` 6 处、`Date.now` 5 处、模块级可变全局 | `tick.ts:11/57/88`、`actions.ts:41`、`travel.ts:69`、`eventRegistry.ts:15` | 程序 |
| **H14** | `INITIAL_GAME_STATE` 手抄两份（UI 与 sandbox） | `App.tsx:103-123` 与 `editor/sandbox.ts:96-116` 同一份 18 字段字面量 | 程序 |
| **H15** | enum 与 JSON 双源真相已漂移，`COMMISSARY` 是纯死枚举 | `types.ts:3-17` 有 `COMMISSARY`，`locations.json` 无（12 vs 13）；全项目 grep `LocationId.COMMISSARY` **零引用**（纯死枚举成员、零编译错误）——它同时是 **runtime 事件 `nextLocationId` 白名单和编辑器枚举选项**之外的第三份真相；`validateContent.ts:267` 双重强转让这类漂移永远零报错 | 架构 |
| **H16** | 构建链路环境债 | 两个 .bat 第 8 行 node 兜底路径写死为 `C:\Users\suling\...`（换机即失效）；`重新打包并试玩.bat:16` 启动 `dist\index.html` 而分发用 `白塔誓约.html`（测的不是发的） | 架构 |
| **H17** | `meet_dealer` 的授予物品名硬编码在引擎 | `engine/actions.ts:166-170` 奖励物品名「高纯度抑制剂 (Type-X)」写死在代码（真相在 locations.json 的 logText），且 `:168` flag 字面量 + `editor/sandbox.ts:272` 同一 flag 第二处硬编码；TC-7/TC-8 实证内容可自由漂移、物品名静默失真。随附录 A 本批（grantItem + setFlags 字段）一并解决 | QA |

---

## 4. 一般问题（摘录 10 条）

- `types.ts:2` / `:60` 留有 AI 编辑占位残骸（「... existing enums ...」），会误导下一个接手的 AI
- engine 混用两个数据入口：`tick.ts:7`/`travel.ts:6`/`actions.ts:18` 从 `../constants` 取内容，`App.tsx:9` 从 `./content/locations` 取 —— 声称 content→engine，实际两条路并存
- `applyTravel` 不 clamp（`travel.ts:47-62`），sanity/stamina 可为负
- `evalActionCondition`（`conditions.ts:83-87`）重复实现了同文件 `getStatValue:11-26` 已有的取值逻辑
- 魔法数字与中英混排文案：`tick.ts:57`(0.3) / `:88`(0.1) / `:93`(中文夹 "dangerously high")、`travel.ts:34/53`、`actions.ts:23` 冷却表只配 1 个行动
- UI 渲染期 `Math.random` 生成装饰 ID：`GameLog.tsx:73/216`、`NeuralLinker.tsx:148`、`GrayNetScreen.tsx:84/104/166/192`
- `services/geminiService.ts:19,68-71` 硬编码角色规则 + `process.env.API_KEY`，与「完全离线」定位冲突（推断为死代码路径）
- 「逐个另存为」兜底路径（`model.ts:261-282`）完全无 `.bak`
- `createWritable` 未显式传 `{keepExistingData:false}`，目前靠规范默认值保证「写失败不毁原文件」
- 手动保存最多连弹 3 个 confirm（用户易无脑点穿），而自动保存只看结构错、不看死链错 → 死链草稿被静默写盘

---

## 5. 做得好的地方（整改时别改坏）

1. **engine 零 React/DOM 依赖**（逐文件核实），content 零反向依赖 —— 骨架是真的
2. **加剧情事件 = 0 个代码文件**、**加解锁规则 = 0 个代码文件**，链路最干净
3. **单一校验层** + 编辑器三重锚点（history / baseline / origin）设计意识上乘
4. 全项目 **0 处 `@ts-ignore` / `@ts-expect-error` / 显式 `any`**
5. 引导性注释密度高（薄壳头注释、eventRegistry 间接层说明、`types.ts:84-89` 联合类型决策记录）—— AI 接手友好度良好
6. 构建日志可读性好（`logs/build-*.log` + `latest.txt` + 按文件聚合 + 前 50 条明细）

---

## 6. 整改路线图（按依赖顺序分 4 批）

### 第 0 批 · 零代码改动，先把「不可逆」变成「可撤销」
| 动作 | 说明 | 风险 |
|---|---|---|
| `git init` + 首次提交 | **所有后续整改的前置条件** | 零 |
| `.gitignore` 增补 | 加 `白塔誓约.html`、`剧情编辑器.html`、`dist-editor/`；把 `logs` 从忽略里挪出来只忽略 `*.log`（让报告可回溯） | 零 |

### 第 0.5 批 · 止血（先于修护栏，三处小改动，全部复用现成函数）
> 架构总监与主程序交叉验证后的仲裁调整：这三处应排在「修护栏」之前——改动量极小、收益即时。

| 动作 | 位置 | 说明 | 风险 |
|---|---|---|---|
| `setAllEvents` 强制走 `validateEvents + sanitizeEvents`（均为现成函数） | `eventRegistry.ts:21-23` / `App.tsx:163` | 修复「校验层唯一」铁律的唯一破口 | 低 |
| 「继续正常游玩」分支显式调用 `resetAllEvents()` | `App.tsx:356` | 当前全项目零调用 → 试玩一次后整场会话剧情表被永久替换 | 低 |
| `importBackup` 补齐四字段存在性校验 | `editor/model.ts:561-569` | 目前只查 `doc.events`——这是 `toJson` 写出坏文件（F5）的根因入口 | 低 |

### 第 1 批 · 修护栏（让「打包成功」重新代表「没坏」）
| 动作 | 位置 | 风险 |
|---|---|---|
| 装 `@types/react@^19` + `@types/react-dom@^19` | `package.json` devDependencies | 装上后会爆一批错，需分批改 |
| `tsconfig.json` 先只开 `noImplicitAny`（**暂不开全量 strict**），并显式加 `include` 排除 dist | `tsconfig.json` | 同上，分两步走 |
| `spawn` 失败时标记 `code = -1`；`tsc.code !== 0 && tsErrors.length === 0` → 判为「检查未能执行」并 exit 1 | `build-with-log.mjs:93-99` / `:157` | 低 |
| `.bat` 第 11 行改用 `strict` 模式版脚本（或新增 `严格打包.bat`）；node 兜底路径改为遍历常见安装位 + 明确报错 | 两个 `.bat` | 低 |

### 第 2 批 · 堵数据丢失与损坏路径
| 动作 | 位置 | 风险 |
|---|---|---|
| `toJson` 对非对象/非数组输入抛错 | `editor/model.ts:222` | 低 |
| 保存前把 4 个旧文本读入内存，任一失败按副本回写已成功文件 | `EditorApp.tsx:300-311` | 中 |
| `loadDraft` 后跑校验，失败丢弃并提示 | `editor/model.ts:294-301` | 中 |
| `.bak` 轮转三代 + 编辑器加「从 .bak 恢复」按钮 + 备份失败不再静默吞 | `fsStore.ts:221-233` | 低 |
| 新增 `readJsonFromDir`，启动时优先读磁盘、读不到才回退内置快照；目录校验改查 `data/events.json` | `fsStore.ts` / `EditorApp.tsx:62-67` / `fsStore.ts:139` | 中（要处理「磁盘比内置新」提示） |
| 存档写 `version`、加载时校验；加「导出/导入存档 .json」；`characters` 改为按 id 合并而非整体覆盖 | `SaveLoadModal.tsx` / `App.tsx:204-211` | 低（老档需迁移一次） |

### 第 3 批 · 内容驱动收敛（让「加内容」真的不用碰代码）
| 动作 | 位置 | 风险 |
|---|---|---|
| CHAT_TREES / Forum POSTS / GrayNet POSTS 迁 `content/data/*.json`，照抄 `content/characters.ts` 薄壳写法 | `MentalSyncScreen.tsx:21-58` 等 | 中（编辑器页可后做） |
| 8 处 `action.id === 'xxx'` 改为数据驱动：LocationAction 增 `special` 字段，引擎按 special 分派 | `engine/actions.ts` / `types.ts` | 中高（**必须在 git 建好之后做**） |
| INITIAL_FURNITURE 拆到 `content/furniture.ts`（长期迁 JSON） | `constants.ts:123-130` | 中 |
| STAGES / TRIGGER_TYPES / COMPARISONS / 数值字段清单收敛为 `types.ts` 单一来源，其余派生 | `types.ts` / `validateContent.ts` / `editor/model.ts` | 低 |
| 去随机：`GameState` 加 logSeq 递增序号，随机数集中到单一入口注入 | `tick.ts` / `actions.ts:41` | 中 |
| `INITIAL_GAME_STATE` 抽到 `engine/initialState.ts` 共用 | `App.tsx:103-123` / `editor/sandbox.ts:96-116` | 低 |
| 枚举改 const + 联合类型（仿 `types.ts:91-96` 的 CharacterClass 范式，注意 unlocks.ts 用了反向映射） | `types.ts:3-17/58-65` | 中 |

### 第 4 批 · 织断言网（见下节）
新增 `scripts/check-content.mjs`（`node --test`，**零新增依赖**），接到 `package.json` 的 `test` 脚本并接进打包流程。

---

## 7. 该补的可复跑断言清单（QA 核心产出）

| 断言 | 判定条件 | 跑在哪一层 |
|---|---|---|
| **A1** 事件链无死链 | 每条 `choice.nextEventId` ∈ 全部事件 id 集合 | `validateContent.ts`（游戏 + 编辑器共用） |
| **A2** stat 名合法 | `s.stat` ∈ `PlayerStatKey` 或 `CharacterStatKey`（按 target 分派） | 同上 |
| **A3** 引用存在 | ACTION 的 `actionId`、ENTER 的 `locationId`、事件 `characterId`、`eventsCompleted` 均在对应集合中 | 同上 |
| **A4** 事件可达 | 以全部 trigger 入口为根 BFS，孤立事件 = warn | 编辑器保存 + `check-content.mjs` |
| **A5** 解锁可达 | `minDay` ≤ 总天数、stats 阈值 ≤ 上限；矛盾区间 = error | `check-content.mjs`（离线） |
| **A6** id 唯一 | events/characters/locations/actions 各自 id 集合无重复 | `validateContent.ts` |
| **A7** 数值区间 | 数值落在 [min,max]；`effect.value` 非 0；`staminaCost` ≥ 0；`minDay` ≥ 1 | 同上 |
| **A8** 内容非空 | events/characters/locations 三者数量均 > 0 | 同上 |
| **A9** 事件链无环 | DFS 判环；环上任一 `once===false` → error（无限弹窗） | 编辑器保存 + 离线脚本 |
| **A10** 存档 schema | 含 `version` 且匹配、必填字段齐全；不匹配拒绝加载 | `SaveLoadModal.tsx` |
| **A11** 硬编码 actionId 一致 | 扫描 `engine/` 源码中带引号的 actionId 字面量集合 ⊆ locations.json 全部 action id 集合；差集非空 = error | `check-content.mjs`（正则提取源码文本） |
| **A12** 通讯覆盖完整 | characters.json 角色 id 集 ⊆ chatTrees 键集（迁移数据化前的过渡断言） | 同上 |
| **A10-ext** 存档角色集一致 | 读档时 `savedState.characters` 键集 = 当前内容角色键集；不一致 → 拒载/提示合并，而非静默替换 | 运行时 `App.tsx` handleLoadGame |

**落地原则**：A1/A2/A3/A6/A7/A8 放进 `validateContent.ts`（改一次，游戏与编辑器两侧同时生效）；A4/A5/A9 放离线脚本（需全图遍历，启动时不跑）；A10 放存档加载点。
另外：把 `validateContent.ts:241-251` 的 issues 返回给调用方，在 `App.tsx` 顶层渲染可见横幅 —— 否则「红字提示」等于没有。

---

## 8. 两年维度上最先塌的三处

1. **`engine/actions.ts` 的 8 处硬编码 + `MentalSyncScreen` 的对话树** —— 内容会持续膨胀（你最高频的动作），而这两处是「加/改内容必须同步改代码」的暗桩，且**不报错**，只表现为「这个行动/这个角色没反应」，小白和 AI 都极难定位。角色从 4 个涨到 10 个时，CHAT_TREES 会变成谁都不敢碰的大文件。
2. **`CharacterId` / `LocationId` 枚举与 JSON 的双源真相** —— 已经漂移（COMMISSARY 缺失），而 `as unknown as X[]` 让漂移零成本零告警，只在运行时表现为 undefined。
3. **无 git + 自动保存直写 + 只存 localStorage 的存档** —— 内容是项目唯一资产，却同时暴露在三个不可逆通道里。任何一次清缓存 / 误点保存 / 换机，损失都是终局性的。修复成本极低，收益最高。

---

## 9. 最后一句话

**先 `git init` 建基线 → 第 0.5 批止血三处（setAllEvents / resetAllEvents / importBackup，全部复用现成函数）→ 补 `@types/react` + 开 `noImplicitAny`。这三步做完之前，不要动任何架构。**

---

## 10. 附录 A · `actions.ts` 硬编码收敛的落地实现清单（主程序 寇豆码 v1.1 终版，架构 C1–C5 全过预验收）

> 本轮只出方案未改代码。**执行前置条件：git 基线已建、护栏已修（第 6 节第 0/0.5/1 批），且用户明确批准开工。**

**改造内容（7 个文件，每步独立可验证，中断不留半成品）**：
- `types.ts`：新增 `ActionSpecial` const 对象 + 联合类型（照抄项目自己的 CharacterClass 范式 types.ts:91-96）；`LocationAction` 扩展 `special?` / `npcId?` / `grantItem?` / `cooldownHours?`（替代整个 ACTION_COOLDOWNS 表）/ `setFlags?`。
- 新建 `content/scents.ts`：SCENTS 从 constants.ts:96 迁入，constants 转发导出保持 UI 兼容。
- `content/validateContent.ts`：校验非法 special / INVITE 缺 npcId / GRANT 缺 grantItem（SPECIAL_SET 从 types.ts 单一来源派生，不拷贝第四份）；`sanitizeLocations` 对非法字段降级剔除（不崩）。
- `engine/actions.ts`：applyLocationAction 重写为 `switch (action.special)` 分派，删除 7 处 id 字面量判断；invite 分支 `CharacterId.SAMUEL` 改读 `action.npcId`；tick/travel 的 LOCATIONS import 同批改直连 `../content/locations`。
- `content/data/locations.json`：按下方映射表加字段。

**数据迁移映射表（qa-lead 回归对照基准）**：

| # | actionId | 所在位置 | 新增字段 | 行为核对点 |
|---|---|---|---|---|
| 1 | deep_sleep | DORM | special: DEEP_SLEEP | 睡后次日07:00，体力/清洁=100 |
| 2 | rest_on_sofa | DORM | cooldownHours: 4 | 4小时冷却 |
| 3 | take_shower | DORM | special: RESTORE_CLEANLINESS | 清洁度=100 |
| 4 | process_files | DORM | special: CLEAR_UNREAD_MAIL | 未读邮件清空 |
| 5 | check_mirror | DORM | special: CYCLE_SCENT | 信息素轮换+日志 |
| 6 | view_collection | DORM | special: VIEW_COLLECTION | 日志列收藏品 |
| 7 | invite_samuel_dorm | CENTRAL_COMMAND | special: INVITE_NPC_TO_DORM, npcId: "SAMUEL" | 切宿舍+塞缪尔入住 |
| 8 | meet_dealer | BLACK_MARKET | special: GRANT_ITEM, grantItem: "高纯度抑制剂 (Type-X)", setFlags | 获得物品（不重复）+日志 |

**架构总监签字确认（含两道防返工约束）**：
- 约束 1：`sanitizeLocations` 剔除非法 `special` 后，该 action 必须仍能执行（降级为通用结算），**不得整个 action 消失**——否则从「静默失效」劣化成「行动消失」。
- 约束 2：`special === 'INVITE'` 缺 `npcId` 时必须报 error 并**拦住执行**，不能只报错还照旧跑半截。

**执行步骤要点**：每步跑 `npx tsc --noEmit`；第 4 步设 grep 门禁（`engine/` 目录无字面 actionId、无 CharacterId.SAMUEL）；第 6 步编辑器 round-trip 验证新字段零丢失；第 7 步交 qa-lead 按 8 条映射表回归；第 8 步双击打包验证 file:// 构建。**编辑器侧零改动**（当前无地点编辑页，special 等新字段经 round-trip 自然存活，保存前有 validateContentDoc 拦截）。

**三批排期（架构总监与主程序共同确认）**：
- **P0 快修**（≈30 行）＝本报告第 0.5 批止血三处，先行。
- **本批**：git init → ActionSpecial + npcId + setFlags 数据模型与 engine 改造（上表）。
- **第二批**：`LocationSpecial`（GameLocation 加 special 字段，与 ActionSpecial 同构）+ setFlags 编辑器 UI；invite 坐标 `{380,150}` 登记低优先级技术债。
- **第三批**：宿舍家具数据整块进 content/EditorDoc（DormPage 2 处 UI 硬编码在此一并解决）。

**主理人仲裁（两项待决口径，架构总监已裁决，主理人复核采纳）**：
1. 本批只清除 `action.id` 字面量与 `CharacterId.SAMUEL` 枚举值；`LocationId.DORM` / `LocationId.MEDICAL_CENTER` 放第二批。判据统一为「**该字面量在 content/data/*.json 里有无对应条目**：有 → 内容引用（违规）；无 → 引擎内部场景常量（可缓）」。**第二批的正确形态**：给 `GameLocation` 加 `special?: LocationSpecial`（与 ActionSpecial 同构、types.ts 单一来源）——**不是**简单替换 LocationId 字面引用（那只是换个马甲）。
2. `meet_dealer` 的 flag 写死改为 `LocationAction.setFlags?` 字段驱动，**与 `EventChoice.setFlags`（types.ts:350）完全同构、零新概念**；本批做数据模型 + engine，编辑器 UI 延后第二批。
3. invite 分支坐标 `{380,150}`：不是内容 ID，不违反 C1，登记低优先级技术债，本批不动。

## 11. 附录 B · 交叉验证中新发现的技术债与疑似缺陷

- `components/DormPage.tsx:785` 附近的 2 处硬编码（`['talk_to_samuel','observe_samuel']` 过滤等）：**重新归类**——不是 F9（engine 行动硬编码）的外溢，而是「致命 3 · 家具/宿舍数据住在 constants.ts」的同一病灶在 UI 侧的延伸。宿舍数据整块进 content 时一并解决（第三批），不单独开整改项。
- **新发现 · zone 六份拷贝（主程序基线扫描发现 → 架构总监重新定性，主理人采纳）**：`engine/tick.ts:36` 硬编码 `zone === 'IRON_CAGE' || zone === 'GRAY_ZONE'`。**定性修正**：不按 C1 内容引用违规处理——C1 只针对**实例级标识**（id 字段，40+ 且随内容增删）；zone/class/affiliation 是**分类级契约**（闭合值域、定义在类型层），属「单一来源」问题，且失效方向相反（actionId 硬编码 → 改名即规则失联【坏】；zone 硬编码 → 改 zone 规则正确跟随【设计意图】）。**真问题**：zone 取值全项目被抄 6 份（types.ts:74、tick.ts:36、MapScreen.tsx:18-59/257-259、LocationPanel.tsx:40-44、GameLog.tsx:12-15、App.tsx:195），加/改一个区域要碰 5~6 处。**仲裁归第三批**：收敛为 `ZONE_META` 单表 + ZoneId 改 const 联合范式；**不放 LocationSpecial**（规则绑区域不绑地点，放地点上会导致新增地点漏标即静默失效）。
- **新登（一般级）**：`engine/tick.ts:18-25` getWeatherLabel 返回中文显示文案、`tick.ts:93` 混英文 "dangerously high" —— 显示文案住在 engine 层，应迁 `content/labels.ts` 或 UI 层。归第三批与 UI 侧内容整理同批。
- **改造前基线扫描（主程序预工作，架构总监预裁决）**：engine/ 字面量全量基线已定案——10 处待删（含 2 处此前 grep 漏掉的未加引号对象键 `rest_on_sofa`、`trade_inhibitor_started`）、6 处第二批保留、9 类引擎内部常量（含坐标 `{380,150}`）逐条给出保留理由。实施后重跑同款扫描即可机械对照验收：**预期 = 待删清单清零、保留清单原样，任何偏差即门禁失败**。
- **配置死链（架构总监定性，待你按设计预期定夺）**：`constants.ts:128` 把 `invite_samuel_dorm` 绑在沙发家具上，但 `DormPage.tsx:793` 按 location=DORM 过滤，而该 action 实际定义在 CENTRAL_COMMAND（locations.json）→ **功能本身没丢（中央指挥部入口仍可用），丢的是沙发这个入口**，按钮永远不渲染。是 bug 还是有意设计，取决于「邀请塞缪尔」的预期入口在哪——需你实机确认后定性。

---

## 12. 附录 C · 回归用例表（TC-1~TC-8，QA 两轮实测后整理，整改后逐条验收用）

| 用例 | 前置条件 | 步骤 | 期望结果 | 当前实际（已实测/预判） | 优先级 | 对应缺陷 |
|---|---|---|---|---|---|---|
| TC-1 | 4 角色版本存档；characters.json 加第 5 角色并重新打包 | 读档 | 新角色存在可用 | characters 被整体替换，新角色消失、无提示 | P0 | H2 |
| TC-2 | 编辑器把 `invite_samuel_dorm` 改名；重新打包 | 在宿舍入口执行该行动 | 切宿舍+NPC 入住，或报「未知行动」 | 照常扣体力推时间，不切场景不进 NPC，零报错零日志 | P0 | F9 |
| TC-3 | 临时使 `node_modules/typescript` 不可用 | 双击 `只检查类型.bat` | 失败并明确指出 tsc 没运行 | 「[OK] Type check passed. No errors.」exit 0（**已实测复现**） | P0 | F3 |
| TC-4 | 加第 5 角色并打包；开新档 | 进「私密通讯」选新角色 | 有对话或明确占位提示 | 无选项、无报错、无提示（静默空白，不崩） | P1 | F8 |
| TC-5 | 存一个档 | 清浏览数据（或换浏览器）再开 | 有导出/导入兜底 | 进度全丢（实证：存档只在 profile 的 localStorage，`.workbuddy` 下 5 个 profile 的 leveldb 物理检出 `WT_SAVES_V2`） | P1 | H3 |
| TC-6 | 手改 `content/data/events.json` 后**不打包**；打开编辑器 | 随意改一处，等 3 秒 | 不覆盖磁盘手改内容，或弹确认 | 静默写盘，手改被旧快照覆盖（.bak 仅一代） | P1 | H1 |
| TC-7 | locations.json 把 `meet_dealer` 从 BLACK_MARKET 挪到其他地点；重新打包 | 在该地点执行交易 | 照常获得抑制剂 | 引擎按 CharacterId.SAMUEL 兜底匹配、物品照常获得（引擎猜的）——内容可自由漂移 | P1 | H18 |
| TC-8 | 让 `meet_dealer` 的 logText 含「抑制剂」，grantItem 写成别的物品；重新打包 | 执行交易 | 引擎按 grantItem 结算，提示文案按 logText 显示 | 旧引擎硬编码「高纯度抑制剂 (Type-X)」，若只有 logText 描述新物品而 grantItem 未同步，物品名会静默失真 | P1 | H18 |

---

## 13. 附录 D · 沙发死链的 QA 终审口径（待用户一项确认）

QA 交叉复核三方证据后的判定：`constants.ts:128` 把 `invite_samuel_dorm` 绑在沙发，但该 action 实际定义在 CENTRAL_COMMAND，`DormPage.tsx:793` 按 location=DORM 过滤 → 沙发上的「邀请塞缪尔」按钮**从未渲染过**。归类为**配置死链**（若玩家确实能从中央指挥部正常邀请，不构成功能缺失，只是死配置）。

**唯一需要用户终审的设计问题**：玩家是否应该能从宿舍沙发上邀请萨缪尔入住？
- 若「本来就该从指挥部邀请」→ 建议死链按附录 A 第三批（宿舍数据进 content）顺带清理，闭案不修。
- 若「沙发才是预期入口」→ 属存量 bug，TC-2 的范围扩大到「沙发入口恢复」，需单独修复。

---

---

## 14. 整改执行记录（第 0 ~ 2 批，已完成）

| 批次 | commit | 内容 | 验收 |
|---|---|---|---|
| 第 0 批 | `6acf609` | `git init` 建基线（83 文件；排除 node_modules / dist / 两个构建 HTML / `.workbuddy` 测试缓存） | — |
| 第 0.5 批 | `e08edc3` | 三处止血：`toJson` 防物理坏文件、`importBackup` 四字段校验、试玩走校验层 + `resetAllEvents` 接回 | QA 独立验收**通过**（83 条断言 + 阳性对照） |
| 第 1 批 | `c813926` | 装 `@types/react`（77% 源码恢复类型检查，只爆 1 个真实错）、tsconfig 显式 include、修双重假绿灯、新增断言网 `scripts/check-content.mjs` | 负例实测通过（tsc 缺失时报失败而非假绿） |
| 第 2 批 | `c1b5985` + `f12e467` + `8d77372` + `aa11426` | 三代备份轮转 + 恢复面板、四文件保存事务、磁盘来源裁决（默认载入磁盘版）、存档信封 + 导出/导入 + 老档按 id 合并、109 条断言固化接进 `npm test` 与构建链 | QA **有条件通过**（135/135 独立断言，真实磁盘逐字节比对）+ 主理人真实浏览器验证 |

### 第 1 批顺带修掉的真 bug
`SEWER_OUTLET` 的 `hide_item` 行动把角色专属属性 `paranoia` 用在 PLAYER 身上 —— **效果从未生效过**，且不报错不崩溃。已按文案意图改为 `sanity +5`。

### 第 2 批两条通用教训
1. **断言的期望值绝不能来自被测模块的导出常量**。初版写成「文件版本 === 代码里的 SAVE_VERSION」，实现被改坏时断言跟着变绿、门禁形同虚设。已改为写死协议号字面量（`BACKUP_GENS=3` / `SAVE_SLOT_COUNT=3` / `DATA_FILES` 键序均有锚定断言）。
2. **备份必须在写盘之前做、用内存里读到的旧文本写**。做成「写成功后再备份」则 `.bak` 存的是新内容；自动保存若也做三代轮转，会把三代全冲成同一份。

### 状态
- 已可自动化的部分全部通过；`npm test` = 内容体检 + 存档 49 条 + 备份 71 条，接进打包链，任一失败即中止构建。
- **仍须真人点**：编辑器「连接目录」弹窗（`showDirectoryPicker` 需用户手势，无头浏览器驱动不了）与「弹窗出现后干等 10 秒确认自动保存不抢跑」—— 两项可合并为一次操作。
- ~~待办：D3（未知字段剥离）/ D6（角色嵌套对象浅合并）~~ **已于第 3 批完成**（`dba0ce9`，见第 15 节）。
- 待办：QA 成员因额度用尽中断，`commit 4` 的独立复核待补（该批已由主理人独立复核替代，见 15.6）。

---

## 15. 半成品前提下 · 剩余整改项裁决（2026-10-19 补记）

> 第 0~2 批做完后，用户补了一条改变排序的前提，本节据此重排剩余项。
> 裁决：柯桥良（架构）· 执行：寇豆码（程序）· 汇编：范可控（制作人）。

### 15.1 用户补充的前提

1. **游戏是半成品，功能会持续删改** —— 「现在改了以后可能被整个删掉」是真实风险，不再是假设。
2. **以下三块 = 未完工，明确不维护**：房间 / 宿舍家具（DormPage、INITIAL_FURNITURE）；论坛与灰网（ForumScreen、GrayNetScreen 的 POSTS）；私密通讯（MentalSyncScreen 的 CHAT_TREES）。

### 15.2 总判据（一句话）

**只加「会立刻报错的引用完整性护栏」，不加「内容图完整性断言」，不搬任何可能被删的内容。**

> 半成品阶段要的是「**引用断了立刻红**」，不是「内容图不完整就红」。
> 后者（A4 可达 / A5 解锁可达 / A9 成环）在内容天天增删时会持续红灯，最终命运是被当噪音关掉 —— 现在做等于白做。

### 15.3 裁决表

| 项 | 裁决 | 依据 / 触发条件 |
|---|---|---|
| A11 `ENGINE_INTERNAL` 改**按文件分派** | **现在做 · 必须** | 守卫自己失明：为 `saveSchema.ts` 一个文件加的 10 个词对**所有** engine/ 文件一律放行 |
| A11 行动基线扩编（1 → 8） | **现在做 · 必须** | F9 的 8 个 actionId 全量纳入基线 → 改名/删除立刻 `npm test` 红 |
| 新增 A14 · enum ↔ JSON 双向差集 | **现在做 · 必须** | 见 15.5，20 行买断「删了静默失效」 |
| 删死枚举 `COMMISSARY` | **现在做 · 必须** | 全项目零引用 |
| 清 `types.ts` 两处 AI 占位残骸 | **现在做 · 必须** | 2 行，留着会误导下一个接手的 AI |
| D3 未知顶层字段剥离 | **现在做 · 必须** | 老字段残留会随下次存档写回并污染新逻辑 |
| D6 `reconcileCharacters` 深合并 | **现在做 · 必须** | 角色嵌套对象被老档整体覆盖 |
| H14 `INITIAL_GAME_STATE` 抽共用 | **现在做 · 建议** | 字段在半成品阶段一定还会增删，漏改一处 = 沙盒与游戏静默不一致 |
| `applyTravel` 补 clamp | **现在做 · 建议** | 真 bug（sanity/stamina 可为负），3 行，与玩法去留无关 |
| H16 两个 `.bat` 写死 node 兜底路径 | **建议** | 换机失效。**定性纠正**：`dist\index.html` 与 `白塔誓约.html` 由 `postbuild.mjs` 复制、**字节相同**，不是「测发不一致」的实质风险 |
| `services/geminiService.ts` 删死文件 | **现在做 · 可选** | 全项目零 import，与「完全离线单文件」定位冲突 |
| H9 issues 只 console | **以后做** | 触发：开始把 html 发给别人玩，或出现一次「数据坏但只看到白屏」 |
| H11 / H12 常量与字段清单多份拷贝 | **以后做** | 实测 H11 还有第四份（`editor/EventForm.tsx:39`）。四份当前内容一致 → 今天无 bug。触发：任一处需新增取值，或出现一次「编辑器能选、游戏不认」 |
| A4 / A5 / A9（内容图完整性） | **以后做** | 半成品阶段持续红灯，必被当噪音关掉。触发：内容冻结或首次对外发布前；若现在加必须 warn 级 |
| F9 七文件数据化 | **以后做** | 判据见 15.4 |
| CHAT_TREES 数据化 | **以后做** | 触发：私密通讯定为攻略线必经内容，或要加第 5 位可攻略角色 |
| zone 六份拷贝 | **以后做** | 触发：要新增/改名第 5 个区域，或出现一次「地图与日志区域不一致」 |
| H17 `meet_dealer` 物品名双写 | **以后做** | 属黑市/灰网链路，已被划为未完工；模块若删本条自动消失 |
| 房间 / 论坛灰网 / 私密通讯 的数据化 | **永久不做** | 用户已定：模块未完工不维护；数据会随模块一起删，且编辑器 UI 成本是数据搬迁的 3 倍。**挡代理由**：前提未变（模块仍未完工）前不得重提 |
| H15 的 enum 改 const + 联合 | **永久不做** | 涉及 `engine/unlocks.ts` 反向映射、≥20 处 `as CharacterId`；漂移已被 A14 断言兜住，边际收益为零。**挡代理由**：本条已否决，若再提须先证明「断言拦不住的漂移已实际发生」 |
| H13 engine 纯函数化（去 `Math.random` / `Date.now`） | **永久不做** | 唯一收益是「可重放 / 确定性测试」，单人离线养成无此需求；6 处 `Math.random` 就是玩法随机本身，改掉是削足适履 |
| 沙发死链（`constants.ts:128` ↔ `DormPage.tsx:793`） | **永久不做** | 按钮从未渲染 = 该交互从未存在；修它的前提是「决定这个交互要不要存在」。**挡代理由**：属玩法定性决策，不是技术债 |

### 15.4 F9 的折中：只做 8 行，不做 7 个文件

「半成品」这个前提对 F9 的两个方向**同时成立**，因为它们是两件事：
- **「7 文件数据化改造」更不值得** —— 系统可能被重写，改造全废。
- **「静默失效护栏」更值得** —— 改名最频繁的阶段，恰恰最需要「改了立刻红」。

**折中方案（已执行）**：只做零结构变更的护栏 —— `KNOWN_ENGINE_ACTION_REFS` 从 1 个扩到 8 个。8 行买到数据化约 90% 的收益，成本 1/10，且系统重写时随手可删。

| 升级为完整数据化的信号（任一） | 永久放弃的信号（任一） |
|---|---|
| ① 8 个特殊行动里出现第 9 个（系统在扩张而非重写） | ① 决定重写或移除地点行动系统 |
| ② 发生过一次 actionId 改名/删除而 `npm test` 没红 | ② 一轮玩法调整里 8 个行动被删 ≥3 个（说明是临时占位） |
| ③ 用户开始在编辑器里自己改 actions | ③ 至今一次没改过这 8 个名字、未来两轮也无改名计划 |

### 15.5 A14：enum ↔ JSON 双向差集**必须分两级**

这是本批最容易做错的一处，单独记：

| 差集方向 | 级别 | 理由 |
|---|---|---|
| enum 有而 JSON 无（＝**删了内容**） | **error** | 代码引用它运行期拿到 undefined，必须立刻红 |
| JSON 有而 enum 无（＝**新增内容**） | **warn** | 用户在编辑器加内容是高频正常动作；设成 error 会让他每次加地点都被构建卡住，**最后整条断言会被人关掉** |

关于 H15 双源真相反问（半成品阶段是加速恶化还是无关紧要）：**加速恶化，且致命方向是「删」**。
内容是编辑器里持续增删的 —— 加一个地点产生「JSON 有 enum 无」，删一个地点产生「enum 有 JSON 无」，两个方向同时发生，而 `validateContent.ts` 的 `as unknown as X[]` 让**双向都零报错**。删掉地点后 `LocationId.DORM` 之类引用照样编译通过（enum 还在），运行期拿到 undefined。
处置：加双向差集断言 + 删 `COMMISSARY`，20 行买断这个风险类别 —— **不要**现在做 enum → const+联合，那是拿 20 处断言去换一个已被断言兜住的收益。

### 15.6 执行记录（第 3 批 · 已收口）

| commit | 内容 | 验收 |
|---|---|---|
| `5d38725` | **护栏批**：A11 豁免改按文件分派（COMMON 仅 `number`/`object`/`system` 3 词 + 按文件清单）、行动基线 1→8、新增 **A14** enum↔JSON 双向差集、删死枚举 `COMMISSARY`、清 `types.ts` 两处 AI 占位残骸（第 2 行 / 第 60 行） | 主理人独立复核 5/5 PASS |
| `dba0ce9` | **存档兼容**：D3 未知顶层字段按白名单剥离（19 键字面量 + `droppedKeys` 上报）、D6 `reconcileCharacters` 改深合并（对象递归 / 数组整体替换） | 新增 24 条断言，verify-saves **49 → 73** |
| `38a6788` | **整洁**：H14 新建 `engine/initialState.ts` 的 `buildInitialState(overrides)`（17 个共享默认值 + 调用方覆盖）、`applyTravel` 体力/理智夹紧 | 16 条行为断言全绿（esbuild 打包实跑真实模块） |
| `3b8ce74` | **工具链**：两个 `.bat` 的 node 路径兜底（`where node` → ProgramFiles → ProgramFiles(x86) → LOCALAPPDATA → `%USERPROFILE%\.workbuddy\binaries\node\versions\*`）、`git rm services/geminiService.ts` | 两文件字节级纯 ASCII，各自行尾（CRLF / LF）保持原样 |
| `2e2e77d` | **A15 初始状态装配护栏**：`App.tsx` / `editor/sandbox.ts` 必须调用 `buildInitialState(`；同文件同时命中 3 个初始值锚点即判「疑似手抄」；并修正 `initialState.ts` 头注释 | 主理人独立探针 PASS（改名 → 报 A15 error → 字节还原回绿） |

**本批顺带修掉的真 bug**：`applyTravel` 不截断 —— 实测 **7 个地点会把理智算成负数**（禁闭室 −19 / 荒原 −14 / 黑市 −9 / 地下诊所 −9 / 训练场 −4 / 中央指挥部 −4 / 下水道口 −4）。截断用的是项目自己原有的 0–100 实现，提成显式常量 `PLAYER_STAT_MIN` / `PLAYER_STAT_MAX` + `clampStat`，未新拍数值。

**主理人独立复核（不采信回报，自己写脚本跑）**：
- 护栏批 5 用例全 PASS：`actions.ts` 写死 `characters` → 报错（旧版放行）；`saveSchema.ts` 写死 `characters` → 放行（不误伤）；enum 有 JSON 无 → error；JSON 有 enum 无 → warn 不阻断；全还原基线干净。
- A15 探针 PASS。
- `npm test` = check-content（A14 全 0）+ verify-saves **73** + verify-backup **71** 全绿；`build-with-log.mjs --strict` 全链通过。

**复核过程的一条教训（记下来）**：第一版复核脚本自己制造了 2 个**假 FAIL** —— ① 用例之间没还原上一探针，误判成 saveSchema 误报；② 用字符串硬拼往 `locations.json` 追加对象，把 JSON 写坏了（统计行显示 `JSON 0` 才暴露）。**破坏性测试脚本本身必须先自证：看到 FAIL 先怀疑脚本，再怀疑被测代码。**

### 15.7 遗留与待决

| 项 | 处置 | 触发条件 |
|---|---|---|
| `@google/genai` 依赖（删 `geminiService.ts` 后全项目零引用） | **暂不动** —— 移除会牵动 lockfile，属独立决策 | 决定要瘦身 `node_modules` 时，单独一次 `npm uninstall` + 重跑构建 |
| A15 挡不住「走了 `buildInitialState` 却漏传某个 override」（如 sandbox 漏传 `flags`） | **暂不做** —— 文本级匹配函数调用实参过于脆弱，脆弱断言的最终命运是被当噪音关掉（同 15.2 对 A4/A5/A9 的判断） | 真实出现一次「沙盒预览与真实开局不一致」时，再做 `scripts/verify-initialstate.mjs` 用 esbuild 实跑钉住 4 个差异字段 |
| H14 的 16 条行为断言未持久化（临时脚本已清理） | **部分覆盖** —— A15 已钉住「必须走共享装配」，结构上使 17 个共享字段不可能漂移 | 同上 |
| `engine/initialState.ts` 不能被 `node --experimental-strip-types` 裸装 | **不改** —— 它 import 了 `WeatherType` enum（strip-only 不支持）+ type-only 具名 import；「能被裸装」这条纪律针对**决策逻辑**（如 `engine/saveSchema.ts`），本文件是**装配**不是决策 | 头注释已写明，别为了「能被裸装」把 `furniture` 改成调用方传入、把共享默认值又拆散两处 |

---

## 16. 附：编辑器「地图/地点」编辑系统与改名（2026-10-19）

> 本节是功能开发记录，不是缺陷整改。放在这里的原因是它澄清了一条长期会被误解的结构事实。

### 16.1 关键结构澄清：房间不持有行动数据

用户提问：「个人房间的行动」和「地图地点上的行动」是不是同一类？房间是半成品，以后可能删也可能完善。

**核查结论：不是「同一类」，而是房间根本不持有行动数据。**

- `DormPage.tsx:793-794` 是拿 `LOCATIONS.find(DORM).actions` 按家具的 `actionIds` 过滤后渲染按钮 —— **家具只是 `DORM.actions` 的一套 UI 投影**。
- 实测对照（`locations.json` 的 DORM 8 个行动 ↔ `constants.ts:124-129` 家具的 8 个 actionId 引用）：**7 个指向 DORM、1 个越界** —— `invite_samuel_dorm` 实际定义在 `CENTRAL_COMMAND`，却被绑在沙发上，而 `DormPage` 按 DORM 过滤 → 该按钮从未渲染过（即附录 D 的「沙发死链」）。
- 8 个 engine 硬编码行动里，**6 个在 DORM**，`invite_samuel_dorm` 在 `CENTRAL_COMMAND`、`meet_dealer` 在 `BLACK_MARKET`（名字与实际位置不符）。

**由此得到的两条设计决定**：
1. 编辑器**不区分**「房间行动 / 地点行动」，一个统一地点编辑页（含 DORM）覆盖两者。删房间 = 删 `DormPage` + 删 `INITIAL_FURNITURE`，`locations.json` 里的 DORM 及 8 个行动照旧，被 `LocationPanel` 当普通地点渲染 —— **不存在「UI 死了数据就废」的耦合**。
2. **不为「房间以后被完善」预留 `GameLocation.furniture?` 字段**。加一个没有 UI、没有编辑器支持、没有 sanitize、没有校验的可选字段 = 在数据契约里埋一个「看起来支持、实际不生效」的**假开关**，正是前两批全力堵的静默失效。真到那天的正确形态是新建 `content/data/furniture.json` + 扩 EditorDoc。

### 16.2 `special` 字段：信号命中，升级为「现在做」（但只做数据侧）

F9 的升级信号第三条「用户开始在编辑器里自己改 actions」已命中，故从「以后做」升级。但**只加数据模型，engine 一个字未改**：

- `types.ts` 新增 `ACTION_SPECIALS`（**7 个**：DEEP_SLEEP / RESTORE_CLEANLINESS / CLEAR_UNREAD_MAIL / CYCLE_SCENT / VIEW_COLLECTION / INVITE_NPC_TO_DORM / GRANT_ITEM）+ `ActionSpecial` 类型（照抄 `CharacterClass` 的 const+联合写法，不用 enum）；`LocationAction` 加 `special?` / `cooldownHours?`。
- **`rest_on_sofa` 不是 special**（它只有冷却，走 `cooldownHours`）→ 是「7 个 special + 1 个 cooldown」，不是 8 个 special。
- `npcId` / `grantItem` / `setFlags` **本轮不加** —— 各只被用一次、参数形态未定型，现在加三个没人读的字段就是假契约。
- 校验放 `content/validateContent.ts`：`special` 非白名单 → warn + `sanitizeLocations` 剔除该字段（行动本身保留）；`cooldownHours` 非数字 → 同样处理。
- **新增 A16**（A15 已被初始状态装配护栏占用）：非法值 → **error**；合法但 `engine/` 搜不到该字面量 → **warn**（「数据已就位、引擎未实现」）。两级必须分开，理由同 15.5。
- A16 附带「守卫的守卫」：白名单只能写死在 `.mjs`（import 不了 `.ts`），故加一条解析 `types.ts` 比对的自检 —— 否则 types.ts 将来加了第 8 个值而断言还守旧的 7 个，**合法数据会被误判成非法**（同 A11 豁免清单踩过的坑）。

### 16.3 本轮最容易做错的一处（已加常驻护栏）

**新写的地点/行动编辑表单若逐字段重建对象（`{ id, label, ... }`），所有未建模字段会在保存时被静默抹掉**，而编辑器对 action 没有任何未建模字段保护。

处置：把 6 个更新函数（`patchLocationFields` / `patchActionFields` / `appendChange` / `patchChangeAt` / `removeChangeAt` / `setActionCondition`）搬到**纯模块 `editor/locationForm.ts`**（只 `import type`，node 可直接装），新建 `scripts/verify-locationform.mjs` 直接 import 实跑 **39 条常驻断言**，接进 `npm test` 与 `build-with-log.mjs` 的 [1.5] 门禁。

> 为什么不做「文本级检查 JSX 里有没有 `changes:` 之类的重建特征」：文本匹配 JSX 写法太脆，改个变量名就假红，而**脆弱断言的最终命运是被当噪音关掉**（同 15.2 对 A4/A5/A9、15.7 对 override 实参的判断）。

**护栏覆盖边界的教训**：第一版只在「行动层」验未建模字段，漏了「地点层」—— 将来有人把地点对象也改成逐字段重建完全不会被抓。**护栏要按对象层级分别想一遍，不能只验最里层。**

### 16.4 执行记录

| commit | 内容 |
|---|---|
| `d265eed` | 行动 special 数据侧就位（types.ts + validateContent + A16），engine 零改动 |
| `e09ac34` | 编辑器新增「地图地点」编辑页（`editor/LocationPanel.tsx` + TABS 接页） |
| `4598095` | `剧情编辑器` → `可视化开发编辑器` 全量改名（**21 处**）+ 删除旧产物 |
| `22813e7` | 表单更新逻辑搬进 `editor/locationForm.ts` 纯模块 + 常驻断言 `verify-locationform`（39 条）接进 `npm test` 与构建门禁 |

**改名范围**：`editor.html` `<title>`、`EditorApp.tsx` 标题与头注释、`postbuild.mjs`、`build-with-log.mjs`、`.gitignore`、`vite.config.editor.ts`，以及 6 个 `content/*.ts` 与 `constants.ts` / `App.tsx` / `playtestBoot.ts` / 2 个 `components/screens/*` 的指代注释。（`README.md` 是 AI Studio 默认模板，不含编辑器名，无需改。）

**验证**：`tsc` 0 错；`npm test` = check-content（A1–A3/A6–A8/A11/A13–A16）+ verify-saves 73 + verify-backup 71 + **verify-locationform 39** = **183 条常驻断言**；`build-with-log.mjs --strict` 全链通过。主理人独立复核：A16 三级判定（非法→阻断 / 合法未实现→warn / 还原字节一致）PASS；产物 `<title>` 与旧名残留检查 PASS。

**仍需人工点验**（无头浏览器驱动不了）：地点页的点击行为（展开/收起、下拉、确认弹窗、色块）；顶栏 6 个页签的拥挤度；`special` 目前无下拉 UI，手写非法值时的保存提示。

---

## 17. 角色行动逻辑（作息表）+ 时间系统 + 第 5 个数据文件（2026-10-21 ~ 10-30 补记）

### 17.1 玩法口径（用户已确认的 5 行）
```
1. 这是「角色作息表」——规定每个角色在什么时间、在哪个地点、以及剧情推进到哪一步之后才出现。
2. 角色档案页底部新增「行动逻辑」卡片，一条规则 =「满足这些条件时，他在○○」；想写"他不在"，就勾「不在场」。
3. 多条同时命中时，条件写得越具体越优先；一样具体则列表靠后的赢——所以「剧情推进后」的规则放最下面。
4. 一条都没配时，他仍在档案里那个默认位置，和你今天看到的完全一样，不会因为升级就消失。
5. 以后要改"他周二下午不在指挥部"，只需在卡片上拖一条规则，不用碰代码。
```
**本轮范围：只做数据模型 + 编辑器配置，游戏内暂不生效。** 编辑器入口 = 角色档案页。

### 17.2 关键架构裁决（推翻了设计稿一条）
**作息数据不能挂 `Character`，必须放 `calendar.json` 的 `schedules` 键。**
- `SAVE_TOP_LEVEL_KEYS`（`engine/saveSchema.ts:210-215`）第 211 行含 `'characters'` → 角色数据整份进存档
- `reconcileCharacters`（`saveSchema.ts:362`）在 `:378` 做 `deepMergePlain(baseChar, savedChar)` → **存档压过内容**
- 若挂 `Character` 上：编辑器改了作息 → 读老档仍是旧的 → **静默失效、零报错**。本轮功能在真实存档里不生效

**时间系统一律「由 `day` 派生」，不进 GameState**（→ 不进白名单 → 老存档零影响）：
`weekdayOf(day) = ((day-1)%7+7)%7`（**必须防负数**）；`seasonOf(day) = floor((day-1)/30)%4`；月长固定 30 天。
**节日用「月+日」定位，不用「第 N 天」** —— 按第 N 天的节日一辈子只发生一次，生日/纪念日必须每年循环。

### 17.3 执行记录
| commit | 内容 |
|---|---|
| `5d6d3a3` | 数据模型 + 时间系统 + 第 5 个数据文件全链路登记（15 files, +1081/-29） |
| `1072032` | 角色档案页「行动逻辑」卡片 + 沙盒时刻滑块（8 files, +928/-10） |
| `047e808` | 补 5 处护栏（P4-1 节日 durationDays 下界 / P4-2 沙盒时刻链路 / N2 双清单绑定 / N3 未生效提示 / N5 memory 去跟踪） |
| `cdae439` | 删 `isConfined` 假开关 + 删 0 字节 `components/NPCAtlas.tsx` |
| `58570ca` | `cooldownHours` 完整接线（新建 `engine/cooldown.ts` + engine 读数 + 编辑器输入框 + 16 条断言） |
| `6a40085` | N2 双清单断言放宽引号匹配（消除假红） |

`npm test` 最终 **347 条**（saves 73 / backup 78 / locationform 39 / appearance 141 / cooldown 16）+ check-content；`tsc --noEmit` 0 错；strict 构建 exit=0。
**P4 验收：初验不通过（fail 2）→ 补件 → 复验通过（blocked 0 + fail 0 = 0）。**

### 17.4 ⚠️ 事故：`components/` 15 个文件曾整体消失（第三次同类）
执行 `git rm components/NPCAtlas.tsx` 后，`components/` **整个目录（含 screens/）从工作区消失**，15 个文件全为 ` D`（工作区删除、未暂存）。
**恢复方式（未用 checkout/reset/stash）**：`git ls-files -z` 取清单 → `git status --porcelain -z` 筛 `^ D` → `git cat-file blob HEAD:"<path>"` 取原始字节 → `writeFileSync` 写回 → tsc 回 0 错、测试全绿。
**根因未证实**：假设 ① 同一时段另一 agent 在同一工作区跑 git 写操作（并发踩踏）；② 本机 shell shim 不稳定（每次报 `dirname: command not found` 但命令仍执行）。
**新增纪律**：同一工作区**同一时刻只允许一个 agent 执行 git 写操作**（前两次同类事故：第 2 批 11 个 editor 文件 → 本次 15 个 components 文件）。

### 17.5 新发现的债（不在 §15.3 清单里）
1. **engine 半数模块无法被 node 导入** —— `actions/travel/unlocks/eventEngine/conditions/initialState` 写的是 `from '../types'`（**无 `.ts` 扩展名**），node ESM 不补齐 → **永远进不了断言网**。这是「6 个 engine 文件零行为断言」的根因。新模块一律显式 `.ts`。
2. **engine → content 数据依赖**（`travel`/`unlocks` → `content/progress`；`eventEngine` → `content/eventRegistry`）→ 永远装不进 node。新系统照 `appearance.ts`：**数据由参数传入**。
3. **假开关 2 个**（首次出现在数据契约层）：`cooldownHours` 声明+校验通过但 engine 从不读（已接线）；`isConfined` 全项目 0 引用（已删）。
4. **N2：两份数据文件清单无断言绑定** —— `backupStore.DATA_FILES` 与 `check-content.mjs` 的 `readJson` 互相无绑定，加第 6 个文件漏登记是**静默**的（已加双向登记断言）。

### 17.6 加新系统的「标准接入点」清单（17 条，13 条机械照抄）
见 `.workbuddy/memory/2026-10-30.md`。**每次需重新判断的只有 4 件事**：① 数据形状 array 还是 object ② 要不要新增编辑器 TAB ③ warn/error 分档 ④ 沙盒要不要加预览维度。
**一条硬顺序**：建数据文件必须早于改 `check-content.mjs`（`readJson` 遇文件不存在会抛异常直接退出）。
**最容易漏**：`check-content.mjs` 的 `ENGINE_INTERNAL_BY_FILE` 要给新 engine 文件登记豁免词，否则 A11 会把新文件里的字符串字面量判成「疑似硬编码内容 ID」→ **构建直接红**。

### 17.7 types.ts 准入规则（柯桥良裁决：不拆分，改立闸门）
`types.ts` 现 489 行**不拆**。新增**可选字段**必须同时具备：① engine 有读取点 ② 编辑器 UI 或 validate/sanitize 有写入/校验点 ③ 至少一条断言。**三者缺一不得进 `types.ts`**。

---

审查人：柯桥良（架构，两轮）· 寇豆码（程序）· 严过关（QA，两轮）
汇编：范可控（制作人）

_§17 补记于 2026-10-30：角色行动逻辑 + 时间系统 + 第 5 个数据文件 + 假开关修复 + components 事故。审查人：游有方（设计）· 柯桥良（架构）· 寇豆码（程序）· 严过关（QA）。_
