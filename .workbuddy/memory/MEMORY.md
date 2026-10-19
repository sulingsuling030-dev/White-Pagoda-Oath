# 白塔誓约：哨向羁绊 — 长期项目记忆

## 项目本质
哨兵×向导 BL 恋爱养成模拟游戏。Vite + React + TS。完全离线单文件分发。

## 用户画像
- 代码小白，需要可视化工具代替改代码
- 重视：可维护性、长期扩展、随改随玩
- 沟通偏好：先讨论计划再动手；重视架构清晰胜过数值细节

## 架构铁律（2026-10-18 数据化重构后）
- **三层分离**：content/（数据）→ engine/（纯函数规则）→ UI（薄壳渲染）
- **数据的唯一真相是 content/data/*.json**（events/characters/locations/unlocks 共 4 个）。
  content/*.ts 是手写薄壳（类型标注 + 装入校验 + 派生表），**永不重新生成**，改内容只改 JSON。
- **校验层唯一**：content/validateContent.ts 同时服务游戏启动（坏数据红字+剔除，不崩）和编辑器保存前体检。内容合理性（死链/孤儿）仍在 editor/model.ts 的 validateDoc。
- 编辑器保存 = JSON.stringify 写 data/*.json，覆盖前旧版自动存 <文件名>.bak（只留一代）。
- 加剧情/角色/地点/解锁：只用剧情编辑器，不碰代码。
- 旧架构的教训：曾让编辑器生成 .ts 源码，运行期无类型信息靠字段名猜类型，保存即可能写坏源码 —— 严禁恢复代码生成方案。

## 交付方式
- 双击即玩：根目录 `白塔誓约.html`（游戏）、`剧情编辑器.html`（开发工具）
- 打包：双击 `重新打包并试玩.bat`（内置 tsc 类型检查闸门 + 全程日志 logs/build-*.log，出错把日志发给 AI）
- 只体检不打包：双击 `只检查类型.bat`
- 无外部 CDN 依赖，file:// 协议可跑

## 体检结论（2026-10-19 三人并行审查，详见 CODE-AUDIT-2026-10-19.md）
- 总评：架构 6.5 / 代码 6.5 / 质量保障 3.0。**骨架是好的，护栏是坏的**。
- **tsc 闸门是假绿灯**：`package.json` 未装 `@types/react` / `@types/react-dom`，29 个 .tsx（占源码 77%）零类型检查；`tsconfig.json` 未开 strict（实测加 --strict 后 3206~3247 错）。`build-with-log.mjs` 在非 TTY / spawn 失败时会打印「✔ 类型检查通过」并放行。
- **校验层拦不住内容语义错**：stat 名拼错、事件链死链、引用不存在对象 → 实测 0 错且坏数据存活进运行时；只在玩法上表现为「这个事件永不触发」，最难查。
- **内容铁律的破口**：MentalSyncScreen CHAT_TREES / ForumScreen / GrayNetScreen 三组帖子住在 UI；engine/actions.ts 硬编码 8 个 actionId；家具数据在 constants.ts:123-130。改这些必须改代码，编辑器覆盖不到。
- **数据安全隐患**：编辑器保存 4 个 JSON 无事务；`toJson` 可写出字面 `undefined`；`.bak` 只留一代且无任何代码回读；编辑器只写不读磁盘（ORIGIN 基于打包快照，手改 JSON 未重打包会被自动保存覆盖）；**项目根目录无 git**。
- **整改必须先做两件事**：`git init` 建基线 → 装 `@types/react` + 开 `noImplicitAny`（暂不开全量 strict）。这两件做完前不要动架构。
- 验证手段备忘：`node --experimental-strip-types` 可直接实跑项目 .ts（如 validateContent.ts）做已知答案样本验证，零新增依赖。

## 整改进度（2026-10-19，详见 CODE-AUDIT 第 14 节）
- 已完成：第 0 批 git 基线 `6acf609` → 第 0.5 批止血 `e08edc3` → 第 1 批修护栏 `c813926` → 第 2 批堵数据丢失（4 个 commit，末位 `aa11426`）。
- 现状：`npm test` = 内容体检 + 存档 49 条 + 备份 71 条，接进打包链，任一失败即中止构建。tsc 0 错。
- **剩余**：第三批「内容驱动收敛」（engine 8 个硬编码 actionId / 家具与宿舍数据 / UI 侧对话树与帖子 / ZONE_META 与 STAGES 多份拷贝 / 存档 D3·D6）；`noImplicitAny` 清错（2500+ 处，纯加固）；编辑器「连接目录」弹窗需真人点验。

## 整改纪律（本轮实证，后续批次必须遵守）
1. **断言的期望值绝不能来自被测模块的导出常量** —— 初版写成「文件版本 === SAVE_VERSION」，实现改坏时断言跟着变绿、门禁形同虚设。已发布协议号必须写死字面量（BACKUP_GENS=3 / SAVE_SLOT_COUNT=3 / DATA_FILES 键序均有锚定断言）。
2. **备份必须在写盘之前做、用内存里读到的旧文本写**；自动保存只轮转一代（三代轮转会被 3 秒一次冲成同一份，等于白做）。
3. **决策逻辑抽到 `.ts` 纯模块**（不 import React/组件），否则 `node --experimental-strip-types` 装不进来，断言无法自动化。
4. **禁止在脏工作区做 detached checkout / stash / reset** —— 曾导致 11 个 editor 文件从工作区消失。验证历史 commit 一律用 `git worktree add` 隔离目录，用完 prune。
5. 同文件多次编辑必须串行（并行编辑会相互覆盖，出现过编辑未落盘）。

## 环境备忘（本机排查用）
- Edge 无头 CDP 测试：`--headless=new --remote-debugging-port=9224 --user-data-dir=<独立目录>`，Node 22 内置 WebSocket 直连
- **测试产生的浏览器 profile 用完必须立即删除** —— 2026-10-19 清理时发现 `.workbuddy` 堆积了 **5 GB / 5 万个文件**（40+ 个 Edge profile，单个 80~720 MB）。`.workbuddy` 已被 git 忽略，堆积不会报警，只能定期自查。
- 本机 PowerShell 工具不回显输出；Git Bash 缺 ls/grep/tail/sleep；用 Node/python 脚本替代
- 托管 Node: C:\Users\suling\.workbuddy\binaries\node\versions\22.22.2-3\node.exe
