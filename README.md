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
| `content/data/combats.json` | 战斗配置 |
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
npm run dev          # 开发服务器
npm test             # 内容体检 + 1020 条常驻断言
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

### 加一个新内容系统要动哪些地方

见 `CODE-AUDIT-2026-10-19.md` 第 17.6 节。要点：17 条登记点里 13 条是机械照抄，**一条硬顺序**是「先建数据文件，再改 `scripts/check-content.mjs`」（否则脚本会因文件不存在直接抛异常退出）。

---

## 已知未完工模块

房间与宿舍家具未做；论坛与灰网、精神体宠物系统、通讯器触发任务属后期规划（当前论坛帖子是死代码）。私密通讯已实现——通讯对话已编辑器化（`content/data/chats.json`），在角色档案页维护。

游戏是半成品，功能会持续增删。剩余技术债与触发条件见 `CODE-AUDIT-2026-10-19.md`。
"# White-Pagoda-Oath" 
