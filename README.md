# 白塔誓约：哨向羁绊

哨兵 × 向导文字养成游戏。玩家是向导兼指挥官，每阶段虫潮来临时与哨兵并肩守护白塔。Vite + React 19 + TypeScript。

**完全离线单文件分发**：产物 `白塔誓约.html` 与 `可视化开发编辑器.html` 双击即玩，file:// 协议可跑，无外部 CDN、不联网、零新增运行时依赖。

---

## 怎么玩

双击根目录的 **`白塔誓约.html`**。

## 怎么改内容（不需要碰代码）

双击 **`可视化开发编辑器.html`**，用 File System Access API 连接项目目录后，可直接编辑 8 个数据文件：

| 文件 | 内容 |
|---|---|
| `content/data/events.json` | 剧情事件 |
| `content/data/characters.json` | 角色档案 |
| `content/data/locations.json` | 地图地点 |
| `content/data/unlocks.json` | 解锁规则 |
| `content/data/calendar.json` | 季节 / 节日 / 角色作息表 |
| `content/data/combats.json` | 精神域疏导战配置 |
| `content/data/labels.json` | 界面标签文案 |
| `content/data/chats.json` | 通讯对话 |

**加内容只改这些 JSON，不用改代码。** 保存是事务写：任一文件失败会整体回滚，并把旧版本存进 `.bak`（手动保存三代轮转）。

---

## 怎么打包

- **打包**：双击 **`重新打包并试玩.bat`**（内置类型检查闸门，全程日志写在 `logs/build-*.log`，出错把日志发给 AI 即可）
- **只体检不打包**：双击 **`只检查类型.bat`**

## 开发命令

```bash
npm install          # 装依赖
npm run dev          # 开发服务器 (http://0.0.0.0:3000)
npm run lint         # 类型检查 + 内容数据体检
npm test             # 内容体检 + 全部常驻回归断言
npm run typecheck    # tsc --noEmit
npm run build        # 同时构建游戏与编辑器
```

`npm test` 与 `npm run typecheck` 都接在打包链里，**任一失败即中止构建**。

---

## 架构

三层分离，数据 / 规则 / 渲染各管一段：

```
content/  数据（content/data/*.json 是唯一真相，content/*.ts 是手写薄壳）
   ↓
engine/   纯函数规则（零 React、零 DOM）
   ↓
components/ + App.tsx   薄壳渲染
```

- 构建期把 JSON 内联进产物，**运行时读不到 JSON**（file:// 下 fetch 不可用）。
- `content/*.ts` 是手写薄壳，**永不重新生成**。
- `editor/` 为独立入口的可视化开发编辑器，通过 `playtestBoot.ts` 与游戏主界面联动试玩。

### 加一个新内容系统要动哪些地方

见 `CODE-AUDIT-2026-10-19.md` 第 17.6 节。要点：17 条登记点里 13 条是机械照抄，**一条硬顺序**是「先建数据文件，再改 `scripts/check-content.mjs`」（否则脚本会因文件不存在直接抛异常退出）。

---

## 已知未完工模块与开发边界

以下模块目前保留原样，暂未接入完整数据驱动或主线联动，后续迭代时请留意边界：

- **宿舍房间与家具（`DormPage.tsx` / `constants.ts` 中的 `INITIAL_FURNITURE`）**：家具只是 `DORM` 地点既有行动的坐标与 UI 投影，本身不持有独立行动数据；沙发上绑定的 `invite_samuel_dorm` 因归属在中央指挥部而刻意不渲染。
- **白塔论坛（`components/screens/ForumScreen.tsx`）**：挂载在终端链接器标签中，目前内部为静态演示帖子，未接入内容数据表与主线逻辑。
- **灰网原型（`components/screens/GrayNetScreen.tsx`）**：独立存在的原型页面，当前未在主应用或终端链接器中接线调用。
- **私密通讯**：主对话树已数据化并接入编辑器（`content/data/chats.json`），但精神体宠物系统与通讯器触发任务属后期规划。

游戏是半成品，功能会持续增删。历史审计与剩余技术债见 `CODE-AUDIT-2026-10-19.md`。

