# 《白塔誓约：哨向羁绊》— 精神域疏导战 · 设计案 v0.1.2

> 起草：游有方（创意总监） · 汇编/拍板：范可控（制作人）
> 日期：2026-10-30
> 本版依据 `docs/架构复核-战斗系统-v0.1.md`（柯桥良，2026-10-30 实测复核）修订：命名改小写 snake_case、A11 豁免清单按实测重写、`applyStatChanges` 改走 `engine/statChanges.ts` 抽取、补齐两处三件套未配齐项、补 3 条断言、并入制作人裁定。
> **本文件是战斗数值的唯一真相**。GDD-一页版只引用不复述，所有落地值以本文「§2 参数终值表」为准。
> 事实基线：`types.ts`（玩家 9 项 / 角色 10 项，0–100 截断）· `engine/actions.ts`（`applyLocationAction` / `PLAYER_STAT_MIN=0` / `MAX=100` / `clampStat`）· `engine/tick.ts`（小时 Tick：清洁度/天气/邮件/污染警报）· `engine/eventEngine.ts`（ACTION / THRESHOLD / ENTER 三 trigger）· `CODE-AUDIT §17.6`（17 条接入点）· `CODE-AUDIT §17.7`（types.ts 准入三闸门）。
> 初始事实：玩家 volume 50 / empathy 60 / shielding 40 / sanity 100 / authority 20（`constants.ts:99`）；ALEX stability 60 / compat 40 / pollution 20 / resonance 10，SAMUEL 90/10/5/5，JULIAN 75/60/15/30，ZERO（class=未知）40/5/**40**/50。

---

## §0 核心玩法复述（5 行 · 对齐用，请制作人先过这 5 行）

```
1. 一句话定位：哨向题材的长期恋爱养成，战斗是「把失控的哨兵从狂化里拉回来」，不是打死他。
2. 怎么操作：战斗里每回合点一个指令——疏导（降污染）/ 屏障（减伤回神）/ 共鸣（加持后续疏导）/ 镇压（高输出但有反噬）。
3. 一局怎么玩：他在失控，你进入他的精神域；每回合你降一点污染，他自己涨回去一点、并冲击你的精神；把污染压回冷静区间就赢。
4. 赢的条件：单场＝污染压到 40 以下；整个周目＝和他达成誓约（深度结合 + 契合 ≥ 80 + 污染 ≤ 30 + 赢过他 3 场疏导战）。
5. 一句话亮点：打赢一场，他的共鸣和契合真的涨了、你的共情和量级也真的涨了——战斗本身就是养成渠道。
```

---

## §1 核心规则（写死，不留模糊）

### 1.1 战斗定位

**精神域疏导战**：玩家（向导）进入失控哨兵的精神域，在回合制中把对方的**污染度 pollution** 压回安全区间。目标不是「杀死」，是「疏导」。全程无"敌人 HP"概念，玩家打的是一条会自己回涨的污染条。

### 1.2 回合流程（一个回合的原子顺序，写死）

```
[回合开始]
  ├─ ① 阶段判定：按当前 pollution 查 tier 表 → 得 resist / regen / label
  ├─ ② 玩家行动（PLAYER_FIRST = true，玩家永远先手）
  │     └─ 四选一：SOOTHE / GUARD / RESONATE / SUPPRESS（另有常驻「撤退」按钮）
  ├─ ③ 结算玩家行动（改 pollution / synergy / focus / 角色数值）
  ├─ ④ 【立即判定】pollution ≤ SUCCESS_LINE → WIN，战斗结束（敌人本回合不行动）
  ├─ ⑤ 【立即判定】pollution ≥ 100 → OVERRUN，战斗结束 + 全局失败
  ├─ ⑥ 【立即判定】focus ≤ 0 → FOCUS_OUT，战斗结束
  ├─ ⑦ 敌人行动：按 actionPattern[ (round-1) % pattern.length ] 取招式（确定性，无随机）
  ├─ ⑧ 结算敌人招式（打 focus / 附带效果）
  ├─ ⑨ 污染自然回涨：pollution += tier.regen
  ├─ ⑩ 【判定】focus ≤ 0 → FOCUS_OUT；pollution ≥ 100 → OVERRUN
  ├─ ⑪ 回合数 +1
  └─ ⑫ 【判定】round > ROUND_LIMIT → ROUND_OUT（疏导中断）
[回合结束 → 回到 ①]
```

**关键写死项**：
- **玩家先手**（`PLAYER_FIRST = true`）。理由：玩家是主动进入疏导的一方，先手让「我先伸手」这个主题成立，也给第 1 回合铺 synergy 的空间。
- **敌人招式确定序循环，全程零随机**。`actionPattern: ["psy_strike","howl","psy_strike","flashback"]` 表示第 1/3 回合精神冲击、第 2 回合嘶吼、第 4 回合记忆闪回，第 5 回合回到第 1 个。**这是可断言、可手算、可复现的前提，也是代码小白在编辑器里唯一不会误解的写法**（「他按这个顺序出招，循环」）。
- **胜利后敌人不再行动**：玩家在第 N 回合把污染打到 ≤40，战斗立刻结束，不吃第 N 次伤害。
- **战斗中不推进小时、不跑 `applyHourTick`、不跑 `getPendingThresholdEvent`**。一场战斗无论打 3 回合还是 12 回合，游戏内时间只在**结算后一次性**推进。⚠️ 这是与现有系统的隔离线，违反会让 12 回合 = 12 小时。

### 1.3 五指令（战斗内 UI 4 个指令 + 1 个撤退）

| 指令 | 作用 | 代价 / 副作用 |
|---|---|---|
| **疏导 SOOTHE** | 主输出：降 pollution | 无直接代价（但不防御，白挨一次伤害） |
| **屏障 GUARD** | 本回合承伤 ×0.35 + 回 focus | 不疏导，污染仍回涨（花回合保命） |
| **共鸣 RESONATE** | synergy +8（上限 100），永久提升后续疏导量 | 不疏导、不防御，白挨一次伤害 |
| **镇压 SUPPRESS** | 高输出（疏导量 ×1.6 + 支配力加成） | focus 反噬 −10；角色 paranoia +3 / brutality +2 / stability −2；胜局契合 −1；玩家 authority +2 / mildness −1 |
| **撤退 RETREAT** | 立即结束 | 判 RETREAT；**消耗当日战斗次数**；不给任何成长 |

> 撤退计入每日上限 —— 否则玩家可以「进场就退」零成本试探，或反复进场刷 resonance。**写死：撤退消耗次数、零收益。**

### 1.4 数值公式（全部可手算）

**① 战斗内专注 focus（战斗血条，0–100，不进存档）**
```
focus0 = clamp( round( player.sanity * 0.5 + player.volume * 0.5 ), 20, 100 )
```
例：sanity 100 / volume 50 → 50 + 25 = **75**。
后期 sanity 90 / volume 90 → 45 + 45 = **90**；理智崩坏前夜 sanity 20 / volume 90 → 10 + 45 = **55**。

**② 狂化阶段 tier（由 pollution 查表）**

| tier | pollution 区间 | label | resist（疏导抗性） | regen（每回合自然回涨） |
|---|---|---|---|---|
| 1 | 0 – 39 | 冷静 | 0.00 | 0 |
| 2 | 40 – 59 | 躁动 | 0.10 | +2 |
| 3 | 60 – 79 | 狂化 | 0.20 | +4 |
| 4 | 80 – 100 | 暴走 | 0.25 | +5 |

**③ 疏导量 D（SOOTHE）**
```
base   = SOOTHE_BASE + floor(empathy / 20) + floor(volume / 25)
synMul = 1 + synergy / 200
D      = round( base * synMul * (1 - tier.resist) )
```
- synergy 初值 = 该角色 `resonance`，战斗内由 RESONATE 提升，上限 100。

**手算示例（基础练度：empathy 60 / volume 50 / synergy 10）**
`base = 5 + 3 + 2 = 10`，`synMul = 1.05`
- tier1：`10 × 1.05 × 1.00 = 10.5` → **11**
- tier2：`10 × 1.05 × 0.90 = 9.45` → **9**
- tier3：`10 × 1.05 × 0.80 = 8.40` → **8**
- tier4：`10 × 1.05 × 0.75 = 7.875` → **8**

**手算示例（满练度：empathy 90 / volume 90 / synergy 60）**
`base = 5 + 4 + 3 = 12`，`synMul = 1.30`
- tier3：`12 × 1.30 × 0.80 = 12.48` → **12**
- tier2：`12 × 1.30 × 0.90 = 14.04` → **14**

**④ 镇压量 S（SUPPRESS）**
```
S = round( D * 1.6 + floor(authority / 10) )
```
基础练度 tier3（D=8，authority 20）：`round(12.8 + 2)` = **15**。
对比同回合疏导 8 —— 多 7 点污染，代价 focus −10 + 契合 −1 + 稳定 −2。**这是一个真实的两难，不是无脑最优解。**

**⑤ 承伤（敌人招式打 focus）**
```
raw    = move.power + floor( char.brutality / 10 )
damage = round( raw * (1 - player.shielding / 200) * guardMul )
guardMul = 0.35（本回合用了 GUARD）否则 1.0
```
手算：power 12 / brutality 0 / shielding 40 → `round(12 × 0.8)` = **10**；GUARD 时 `round(12 × 0.8 × 0.35)` = **3**。
shielding 区间映射：0 → ×1.0，100 → ×0.5。**屏障是承伤减半的硬收益。**

**⑥ GUARD 回神**
```
recover = round( 5 + player.shielding / 20 )
```
shielding 40 → **7**；shielding 90 → **10**。

**⑦ RESONATE**
```
synergy = min(100, synergy + 8)
```

### 1.5 胜负判定（战斗内 5 种结局，写死优先级）

| 优先级 | 结局 | 触发条件（同一回合内按此顺序判定） |
|---|---|---|
| 1 | **WIN** 疏导成功 | `pollution ≤ SUCCESS_LINE(40)` |
| 2 | **OVERRUN** 彻底狂化 | `pollution ≥ 100` → **并置全局失败标记 GAME_OVER_RAMPAGE** |
| 3 | **FOCUS_OUT** 精神过载 | `focus ≤ 0` |
| 4 | **ROUND_OUT** 疏导中断 | `round > ROUND_LIMIT(12)` 且 `pollution > 40` |
| 5 | **RETREAT** 主动撤退 | 玩家点撤退 |

> OVERRUN 排第 2 而非第 1：因为 WIN 的判定在玩家行动后立刻执行（④），若玩家这一手把污染从 102 打到 38，算赢 —— 但 102 不可能出现（pollution clamp 100 时已在上一回合判 OVERRUN）。两条同时成立时以「玩家的努力被承认」优先。**但实际不会同时成立，列出仅为消除歧义。**

---

## §2 参数终值表（唯一真相）

### 2.1 战斗全局常量（落 `content/data/combats.json` 的 `globals`，编辑器可调）

| 参数 | 终值 | 单位 | 依据 / 复算 |
|---|---|---|---|
| `FOCUS_MAX` | 100 | 点 | 与项目 0–100 截断惯例一致（`PLAYER_STAT_MAX`） |
| `FOCUS_MIN_START` | 20 | 点 | 下限保护：理智极低时不至于开局即死 |
| `ROUND_LIMIT` | 12 | 回合 | 见 §4.4 可达性推演：常见战 6 回合，极端战 12 回合封顶 |
| `SUCCESS_LINE` | 40 | pollution | = tier1 上界，语义即「压回冷静区间」，见 §4.4 |
| `PLAYER_FIRST` | true | — | §1.2 已论证 |
| `SOOTHE_BASE` | 5 | 点 | 基础疏导，配合 empathy/volume 加成得 10（基础练度） |
| `EMPATHY_SCALE` | 20 | 点/级 | empathy 0→100 贡献 0→5 点 |
| `VOLUME_SCALE` | 25 | 点/级 | volume 0→100 贡献 0→4 点 |
| `SYNERGY_SCALE` | 200 | — | synergy 0→100 得 ×1.0→×1.5 |
| `GUARD_REDUCE` | 0.35 | 倍率 | 承伤 ×0.35，配合 12 回合持久战可达（§4.4） |
| `GUARD_RECOVER_BASE` | 5 | 点 | shielding 40 → 7 点/次 |
| `GUARD_RECOVER_SHIELD_SCALE` | 20 | 点/级 | shielding 100 → +5 |
| `RESONATE_GAIN` | 8 | synergy/次 | 3 次共鸣 ≈ +24 synergy ≈ ×1.12 疏导 |
| `SUPPRESS_MUL` | 1.6 | 倍率 | 见 §1.4 ④ 的两难论证 |
| `SUPPRESS_BACKLASH` | 10 | focus | 约等于一次被打（10） |
| `SUPPRESS_PARANOIA` | +3 | 角色 | 每次镇压 |
| `SUPPRESS_BRUTALITY` | +2 | 角色 | 每次镇压 |
| `SUPPRESS_STABILITY` | −2 | 角色 | 每次镇压 |
| `SUPPRESS_COMPAT` | −1 | 角色 | 每次镇压（仅在胜局结算时抵扣） |
| `SUPPRESS_AUTHORITY` | +2 | 玩家 | 每次镇压 |
| `SUPPRESS_MILDNESS` | −1 | 玩家 | 每次镇压 |
| `SHIELDING_DAMAGE_SCALE` | 200 | — | shielding 0→100 映射承伤 ×1.0→×0.5 |
| `BRUTALITY_DAMAGE_SCALE` | 10 | 点/级 | brutality 100 → 招式 +10 |
| `COMBAT_TIME_COST` | 2 | 小时 | 用户：「一次战斗时间过去几小时就好」 |
| `RETREAT_TIME_COST` | 1 | 小时 | 撤退更快，但零收益 |
| `COMBAT_STAMINA_COST` | 0 | 体力 | 一页 GDD 边界条件① 已定：战斗不耗体力 |
| `DAILY_LIMIT` | 2 | 场/天 | ⚠️ 建议改一页 GDD 初稿的 3 → **2**，理由见 §4.5 |
| `DAILY_EMPATHY_CAP` | 4 | 点/天 | 防刷第一道闸 |
| `DAILY_VOLUME_CAP` | 2 | 点/天 | 防刷第二道闸 |
| `SANITY_LOSS_MAX` | 20 | 点 | 胜局理智损失上限（按 focus 丢失比例折算，见 §3） |
| `OATH_COMPAT` | 80 | 契合 | 誓约门槛 |
| `OATH_POLLUTION_MAX` | 30 | pollution | 誓约门槛 |
| `OATH_COMBAT_MIN` | 3 | 场 | 该角色疏导战胜场门槛 |

### 2.2 tier 表终值

见 §1.4 ② 表（tier1/2/3/4 = 冷静/躁动/狂化/暴走，resist 0/0.10/0.20/0.25，regen 0/2/4/5）。

⚠️ **tier4 的 regen=5 / resist=0.25 是精调结果**：resist 0.30 + regen 7 的初稿会让基础练度在 tier4 净疏导 = 0（8−8），玩家永远打不下来，直接卡死可达性。改成 0.25 / 5 后净疏导 = +3，才跑得通 §4.4 的推演。

---

## §3 触发与消耗 · 与现有「体力 / 时间 / 冷却」的共存

### 3.1 唯一入口：`EventChoice.startCombatId`

**所有战斗入口收敛到一处** —— 剧情事件的选项上新增 `startCombatId?: string`。玩家点了「进入他的精神域」，才开打。

理由：
1. 用户拍板方向 3「战斗是事件，不是随时可刷的副本」—— 挂在选项上天然就是事件。
2. 单点即单断言：负向断言只要守住 `startCombatId` 这一条路径，就能证明「不该触发的战斗计数为 0」。
3. 三种触发方式全部复用现有机制，**不新增 trigger 类型**：

| 入口 | 走现有哪条路 | 数据怎么配 |
|---|---|---|
| 行动触发 | `EventTrigger{type:'ACTION', actionId}` → `getEventForAction` | 在 `locations.json` 加行动（如 `enter_mindscape_alex`），在 `events.json` 挂 ACTION 事件，选项写 `startCombatId` |
| 阈值触发 | `EventTrigger{type:'THRESHOLD'}` → `getPendingThresholdEvent` | 事件 conditions 写「ALEX pollution ≥ 60」，选项 `startCombatId` |
| 剧情触发 | 事件链 `nextEventId` | 誓约前夜等必打战 |

⚠️ **战斗绝不自动开打**。污染再高也只是弹事件让玩家选，选了才进战斗。这条写死 —— 否则污染一高就强制进战斗，直接摧毁「长期养成」的节奏。

### 3.2 消耗

| 资源 | 战斗期间 | 战斗结算后 |
|---|---|---|
| **体力 stamina** | 0 | **0**（`COMBAT_STAMINA_COST`） |
| **时间** | **0（不推进小时、不跑 tick）** | WIN/FOCUS_OUT/ROUND_OUT/OVERRUN：`+2h`；RETREAT：`+1h`，走现有 `advanceTime(day, hour, cost)` |
| **理智 sanity** | 战斗内只掉 focus（缓冲层） | 结算时按结局折算（见 §4.1/§4.2） |
| **当日战斗次数** | — | 全部 5 种结局各 `used += 1`（含撤退） |

### 3.3 与现有系统的共存结论

- **体力**：不冲突。战斗不走 `applyLocationAction`，不触发其体力检查。
- **时间**：不冲突，但**必须只在结算后调用一次 `advanceTime`**，禁止每回合调用。
- **冷却表 `ACTION_COOLDOWNS`**：**不复用**。`actionCooldowns` 的语义是「actionId → 绝对小时」，用它表达「每日 2 次」会退化成「24 小时冷却」的脏写法。改用独立的每日计数（见 §7.3）。
- **进入战斗的行动 timeCost 建议 ≤ 2**：总时长 = 行动 timeCost + 2h。加校验 W4（warn）约束，避免一场战斗吞掉半天。

---

## §4 战斗收益（明收益）· 为什么不会破坏养成节奏

### 4.1 WIN（疏导成功）

| 对象 | 收益 | 值 | 备注 |
|---|---|---|---|
| 角色 | pollution | 降至战斗结束值 | 主目标，clamp 0–100 |
| 角色 | **resonance** | `+ 2 + floor((synergyEnd − synergyStart) / 2)` | **明收益①**：赢了，他以后更好疏导 |
| 角色 | compatibility.current | `+ 3 − (本场镇压次数 × 1)` | 镇压走捷径要付契合代价 |
| 角色 | stability | `+ 3` | |
| **玩家** | **empathy** | `+ 2`（受 `DAILY_EMPATHY_CAP=4` 限制） | **明收益②**：战斗直接养玩家 |
| **玩家** | **volume** | `+ 1`（受 `DAILY_VOLUME_CAP=2` 限制） | **明收益③** |
| 玩家 | shielding | `+ 1`（仅当本场 GUARD ≥ 3 次） | 鼓励真的用屏障 |
| 玩家 | sanity | `− round( (focusLost / 100) × 20 )` | 承伤折算，上限 20 |
| flags | `combat_won_alex_01` = true（命名与生成方式见 §6.2.1） | — | 供终局与后续剧情判定 |
| 剧情 | 自动接 `onWin.nextEventId` | — | 誓约线推进 |

**手算**：基础练度打 6 回合胜（focus 75 → 25，focusLost 50）→ sanity `−round(0.5 × 20)` = **−10**；empathy +2 / volume +1 / resonance +2 / compat +3 / stability +3。

### 4.2 非 WIN 结局

| 结局 | 玩家 sanity | 角色 pollution | 角色 compat | 角色 resonance | 时间 | 计入当日次数 |
|---|---|---|---|---|---|---|
| **FOCUS_OUT** 精神过载 | −25 | **反弹 +8** | −2 | **0** | +2h | ✅ |
| **ROUND_OUT** 疏导中断 | −10 | **保留**战斗结束值（不反弹） | −1 | **半额** `floor((synergyEnd−synergyStart)/2)` | +2h | ✅ |
| **RETREAT** 主动撤退 | −5 | 保留 | 0 | **0** | +1h | ✅ |
| **OVERRUN** 彻底狂化 | — | ≥100 | — | — | — | **全局失败，游戏结束** |

> **为什么 ROUND_OUT 给半额 resonance 不会被刷**：赢一场 = 全额 resonance + 2 + empathy + 2 + volume + 1 + 契合 + 3 + 稳定性 + 3 + 剧情解锁。故意拖满 12 回合换半额 resonance，严格劣于赢。**不构成刷法，写死。**
> **为什么 RETREAT 零收益**：否则「进场就退」可零成本试探敌人招式序列。

### 4.3 为什么不会破坏养成节奏（三条闸门）

1. **每日场次闸**：`DAILY_LIMIT = 2`。一天最多 2 场 × 2 小时 = 4 小时，剩下的 20 小时仍归养成。
2. **每日成长闸**：`DAILY_EMPATHY_CAP = 4` / `DAILY_VOLUME_CAP = 2`。**即使打满 2 场，empathy 当日最多 +4**（2 场 × 2 = 4，正好卡住），volume 最多 +2。想靠刷战斗速成共情，天花板是硬的。
3. **理智折算闸**：赢也要掉 sanity（最多 −20），输掉更多（−25）。战斗是**有净消耗的养成渠道**，不是免费午餐。sanity 是全局失败线（≤0 = 精神崩溃），所以「连刷」会自然撞上崩溃风险。

**长线推演**：一周目打 20 场胜仗 → empathy +40、volume +20（加上养成行动本身的成长，从 60/50 走到 100/70 量级是合理的），4 名哨兵的 resonance 各 +10~20。成长曲线不塌、不爆。

### 4.4 可达性推演（判据 4：极值跑一遍）

**场景 A · 常见战（基础练度，pollution 65）**

| 回合 | 起始 P | tier | D | regen | 结束 P | focus |
|---|---|---|---|---|---|---|
| 1 | 65 | 3 | 8 | +4 | 61 | 75−10=65 |
| 2 | 61 | 3 | 8 | +4 | 57 | 55 |
| 3 | 57 | 3 | 8 | +4 | 53 | 45 |
| 4 | 53 | 3 | 8 | +4 | 49 | 35 |
| 5 | 49 | 2 | 9 | +2 | 42 | 25 |
| 6 | 42 | 2 | 9 | +2 | **35 ≤ 40 → WIN** | — |

**6 回合达成胜利，focus 剩 25。✅**（5 次承伤 × 10 = 50）

**场景 B · 极端战（基础练度，pollution 90 → 0）**

第 1 场（12 回合封顶）：玩家必须穿插 GUARD 才活得下来。

| 回合 | 动作 | 结束 P | focus |
|---|---|---|---|
| 1–4 | SOOTHE ×4（tier4 净 −3） | 90→78 | 75 − 4×10 = 35 |
| 5 | GUARD | 78−5=73… 注：tier4 regen 仍 +5 | 73→78 | 35+7−3 = 39 |
| 6–9 | SOOTHE ×4（tier4→tier3） | 78→62 | 39 − 4×10 = −1 ❌ |

⚠️ 纯 8 疏导 + 4 GUARD 也会死。改配比：**6 次 SOOTHE + 6 次 GUARD**
- 污染：tier4 6 次 × −3 = −18 → 90→72；tier3 0 次 → 停在 72。回合耗尽 → **ROUND_OUT**（不是 WIN）
- focus：75 + 6×7 − (6×3 + 5×10) = 75 + 42 − 68 = **49**，活下来 ✅

第 2 场（P=72，tier3）：净 −4/回合疏导，需降 32 点 → 8 回合疏导 + 4 GUARD = 12 回合
- 污染：8 × −4 = −32 → 72→40 → **≤40 → WIN**（第 8 次疏导达成，提前结束）
- focus：75 + 4×7 − (4×3 + 7×10) = 75 + 28 − 82 = **21** ✅

第 3 场（P=40，tier1，regen 0，D=11）：40 → 29 → 18 → 7 → 0，**4 回合 WIN**
- focus：75 − 3×10 = 45 ✅

**结论：pollution 90 → 0 需 3 场 / 跨 2 天（DAILY_LIMIT=2）。✅ 可达，且不卡死在每日上限上。**
**满练度（empathy 90 / volume 90 / synergy 60）可达 2 场 / 1 天。**

> ⚠️ 设计意图（写死告知玩家）：**tier4 暴走状态一场救不回来**。这是「你自己把污染喂到 90 的代价」，不是数值 bug。60–79 就弹阈值事件求疏导，玩家不该放任到 90。

### 4.5 为什么 DAILY_LIMIT 建议 2 而不是 3（待拍板）

- 一天 3 场 × 2h = 6 小时 + 移动 + 行动，会把一天 30% 以上的时间喂给战斗，挤压养成。
- 3 场 × empathy +2 = 6 > `DAILY_EMPATHY_CAP=4` → **上限 3 会让 dailyEmpathyCap 变成真正的瓶颈，两道闸互相打架，玩家看到「打赢了但没涨」的静默失效**。设 2 则 2×2 = 4 正好等于 cap，两道闸同频，UI 上只需提示一次「今日疏导已达上限」。
- **这是「减少玩家困惑」的取舍，不是数值取舍。**

---

## §5 终局条件（长期养成，不设天数限期）

### 5.1 胜利：誓约

五条件**同时**满足 → 触发誓约结局事件（`ENDING_OATH`）：

```
1. bindingStatus === '深度结合'
2. compatibility.current ≥ 80        (OATH_COMPAT)
3. 关系阶段 === '誓约'                (StoryStage)
4. pollution ≤ 30                     (OATH_POLLUTION_MAX)
5. 该角色疏导战胜场 ≥ 3               (OATH_COMBAT_MIN，口径见 §5.1.1)
```

第 5 条是战斗与终局的绑定点 —— **不打疏导战就拿不到誓约**，战斗不是可跳过的内容。

### 5.1.1 胜场统计口径（v0.1.2 制作人裁定 · 唯一真相）

**裁定**：第 5 条的「胜场」= **统计 `state.flags` 中键名以 `combat_won_` 开头的数量**，再按该 encounter 的 `characterId` 筛出角色归属。

```ts
// engine/combatEntry.ts —— 纯函数，只 import type，可被 node 导入（与 §7.4 同文件）
export const countCombatWins = (flags: Record<string, boolean>, characterId: string,
                                encounters: CombatEncounter[]): number
//   算法（写死，不许变通）：
//   ① 取 encounters 中 characterId === characterId 的遭遇 id 集合 S
//   ② 对每个 id，查 flags[`combat_won_${id 去掉 combat_ 前缀后的主体}`] === true → 计 1
//   ③ 返回计数
//   ⚠️ 只数「该角色自己的胜场」，不数其它角色；同名 flag 不存在即计 0（不报错、不兜底）
```

配套三条（同批裁定，一并写死）：

| # | 裁定 | 说明 |
|---|---|---|
| ① | **`combat_won_` 是唯一允许登记进 `ENGINE_INTERNAL_BY_FILE['combat.ts']` 的小写豁免词** | 这是「flag 不拼接」（§6.2.1）换来的代价：算法②要用前缀去查 flags，就必然出现这个小写字面量。**只此一个，不许顺手再登记别的** —— 每多一个豁免词，就等于给未来同名内容 ID 永久开一道免检口 |
| ② | **计数必须是可被 node 导入的纯函数，配断言** | 见 §8 第 40 条：喂两个 ALEX 胜场 flag 得 **2**、喂空得 **0**。不允许把计数写在装不进 node 的 UI/engine 老模块里（否则又是「写了但断言跑不到」） |
| ③ | **不为胜场计数新增 `GameState` 字段** | 存档这轮只动 `combatDaily` 一个（见 §7.3 末尾的硬约束）。胜场数由 `flags` 派生，不落独立计数器 —— 派生即无同步问题 |

### 5.2 失败（两种，均即时结束周目）

| 结局 | 条件 |
|---|---|
| **GAME_OVER_COLLAPSE** 精神崩溃 | `player.sanity ≤ 0`（战斗结算的 sanity 扣减可触发） |
| **GAME_OVER_RAMPAGE** 彻底狂化 | 任一可攻略哨兵 `pollution ≥ 100`（战斗中判 OVERRUN 时置位） |

⚠️ **删除一页 GDD 初稿的「第 30 天结束仍未立誓」条款** —— 用户已明确「长期养成，不设天数限期」。`MAX_DAYS = 无限`。

### 5.3 计分（写死，可手算）

```
score = compat.current × 0.5
      + 累计胜场数 × 5
      + 完成专属事件数 × 2
      + (100 − 终局 pollution) × 0.2
S ≥ 110 | A ≥ 90 | B ≥ 65 | C < 65
```

**手算**：契合 85 / 胜 6 场 / 12 事件 / 终局污染 20 → 42.5 + 30 + 24 + 16 = **112.5 → S**
**手算**：契合 60 / 胜 3 场 / 8 事件 / 终局污染 45 → 30 + 15 + 16 + 11 = **72 → B**

---

## §6 数据文件设计（第 6 个数据文件）

### 6.1 文件名

**`content/data/combats.json`**（现有 5 个：events / characters / locations / unlocks / calendar）

⚠️ **硬顺序**：建数据文件必须**早于**改 `check-content.mjs`（`readJson` 遇文件不存在会抛异常直接退出，CODE-AUDIT §17.6）。

### 6.2 字段结构草案（含类型）

形状判断（§17.6 要重新判断的 4 件事）：
- **① 数据形状**：顶层 object（含 `version` / `globals` / `tiers` / `moves` 三个 object-or-array + `encounters` 一个 array）。`encounters` 用 array —— 编辑器要列表 CRUD，与 `events.json` 一致。
- **② 新增编辑器 TAB**：**是**，第 6 个 TAB「疏导战」。
- **③ warn / error 分档**：见 §6.4。
- **④ 沙盒预览维度**：**是**，加「单场试打推演器」（输入玩家数值 + 选遭遇 → 输出逐回合表）。

```jsonc
{
  "version": 1,

  "globals": {
    "focusMax": 100, "focusMinStart": 20,
    "roundLimit": 12, "successLine": 40, "playerFirst": true,
    "sootheBase": 5, "empathyScale": 20, "volumeScale": 25, "synergyScale": 200,
    "guardReduce": 0.35, "guardRecoverBase": 5, "guardRecoverShieldScale": 20,
    "resonateGain": 8,
    "suppressMul": 1.6, "suppressBacklash": 10,
    "suppressParanoia": 3, "suppressBrutality": 2, "suppressStability": -2,
    "suppressCompat": -1, "suppressAuthority": 2, "suppressMildness": -1,
    "shieldingDamageScale": 200, "brutalityDamageScale": 10,
    "focusOutSanityLoss": 25, "timeoutSanityLoss": 10, "retreatSanityLoss": 5,
    "timeCost": 2, "retreatTimeCost": 1, "staminaCost": 0,
    "dailyLimit": 2, "dailyEmpathyCap": 4, "dailyVolumeCap": 2, "sanityLossMax": 20,
    "oathCompat": 80, "oathPollutionMax": 30, "oathCombatMin": 3
  },

  "tiers": [
    { "tier": 1, "maxPollution": 39,  "resist": 0.00, "regen": 0, "label": "冷静" },
    { "tier": 2, "maxPollution": 59,  "resist": 0.10, "regen": 2, "label": "躁动" },
    { "tier": 3, "maxPollution": 79,  "resist": 0.20, "regen": 4, "label": "狂化" },
    { "tier": 4, "maxPollution": 100, "resist": 0.25, "regen": 5, "label": "暴走" }
  ],

  "moves": [
    { "id": "psy_strike", "name": "精神冲击", "power": 12, "text": "他的精神域向你压来。",
      "effects": [] },
    { "id": "howl",       "name": "狂乱嘶吼", "power": 6,  "text": "他在嘶吼，污染在你的触碰下回溯。",
      "effects": [ { "target": "SELF", "stat": "pollution", "value": 3 } ] },
    { "id": "flashback",  "name": "记忆闪回", "power": 16, "text": "一段不属于你的记忆灌进来。",
      "effects": [ { "target": "PLAYER", "stat": "sanity", "value": -2 } ] },
    { "id": "erode",      "name": "领域侵蚀", "power": 8,  "text": "你的屏障被他的领域啃掉一层。",
      "effects": [ { "target": "PLAYER_COMBAT", "stat": "shielding", "value": -10 } ] }
  ],
  // effects.target ∈ 'SELF' | 'PLAYER' | 'PLAYER_COMBAT'
  //   SELF          → 改角色数值（pollution / brutality / …），会计入战斗结算
  //   PLAYER        → 直接改玩家长期数值（慎用，建议只给 sanity 小额）
  //   PLAYER_COMBAT → 只改战斗内派生值（shielding 临时削减），战斗结束即失效

  "encounters": [
    {
      "id": "combat_alex_01",                  // string · 全局唯一 · 小写 snake_case（见 §6.2.1）
      "title": "亚力克斯的暴走精神域",           // string · 界面标题
      "characterId": "ALEX",                   // CharacterId
      "startNarrative": "……",                  // string
      "entry": {
        "locationId": "CONFINEMENT",           // LocationId? · 可选，限定触发地点
        "minPollution": 55,                    // number? · 触发所需最低污染
        "unlockStage": "羁绊",                  // StoryStage? · 关系阶段门槛
        "requiredFlags": {},                   // Record<string, boolean>?
        "once": true                           // boolean · 默认 true
      },
      "roundLimit": 12,                        // number? · 不填则用 globals
      "successLine": 40,                       // number? · 不填则用 globals
      "playerFirst": true,                     // boolean? · 不填则用 globals
      "enemy": {
        "name": "失控的亚力克斯",                // string
        "startPollution": null,                // number|null · null=用角色当前值；填了则强制设为该值
        "brutalityBonus": 0,                   // number · 叠加在角色 brutality 上
        "actionPattern": ["psy_strike", "howl", "psy_strike", "flashback"] // string[] · 必须命中 moves[].id
      },
      "rewards": {
        "onWin":     { "resonance": 2, "compat": 3, "stability": 3,
                       "playerEmpathy": 2, "playerVolume": 1, "playerShielding": 1,
                       "setFlags": { "combat_won_alex_01": true },
                       "nextEventId": "EV_ALEX_AFTER_SOOTHE_01" },
        "onLose":    { "pollutionRebound": 8, "compat": -2, "playerSanity": -25, "nextEventId": null },
        "onTimeout": { "playerSanity": -10, "compat": -1, "nextEventId": null },
        "onRetreat": { "playerSanity": -5, "nextEventId": null }
      }
    }
  ]
}
```

### 6.2.1 id 命名规范（v0.1.2 修订 · 采纳架构 §3.3 方案①）

**encounter id / flag / 招式 id 一律小写 snake_case**，与其它 5 个数据文件（events / characters / locations / unlocks / calendar）保持一致。

| 位置 | v0.1（作废） | v0.1.2（生效） |
|---|---|---|
| encounter id | `COMBAT_ALEX_01` | **`combat_alex_01`** |
| 胜利 flag | `combat_won_COMBAT_ALEX_01` | **`combat_won_alex_01`** —— ⚠️ **由 `rewards.onWin.setFlags` 的键直接给出，engine 原样应用、绝不拼接生成**（见下条纪律） |
| 招式 id | `PSY_STRIKE` / `HOWL` / `FLASHBACK` / `ERODE` | **`psy_strike` / `howl` / `flashback` / `erode`** |

**为什么改**（架构实测，不是风格偏好）：`check-content.mjs` 的 A11 扫描正则只认「引号包住 + 首字符小写 + 后续只有小写/数字/下划线」的词。沿用大写 id 时，engine 里写死同名字符串 **A11 完全失明** —— 现有 5 个数据文件全是小写 snake_case，这个盲区从没被踩到过，是战斗系统第一次引入的。

**代价（必须守住，写死成纪律）**：改成小写后，这些 id **会**进 A11 正则。因此：

> 🔒 **纪律：`combats.json` 的任何 id（遭遇 id / 招式 id / flag 名）一律不在 `engine/` 里硬编码。**
> - 遭遇 id 只从数据传入（`stepCombat(cs, cmd, cfg)` 的 `cfg` / `enc` 参数）；
> - **flag 名不生成**：胜利 flag 直接写在 `rewards.onWin.setFlags` 的键里，engine 只做「原样合并进 `state.flags`」，一行拼接代码都不写（连模板字符串都不需要）；
> - 校验侧（`check-content.mjs`）允许出现这些 id，它是数据侧；
> - ⚠️ 若将来非要在 engine 里拼 flag 名，只能用模板字符串（`` `${...}` `` 不产生被扫的字面量），**绝不能**写 `str.replace('combat_', '')` —— 那个 `'combat_'` 是小写引号字面量，会被 A11 抓住，逼你去登记豁免。
>
> 🔑 **本规则的唯一例外（制作人裁定，见 §5.1.1）**：胜场统计要用 `combat_won_` 前缀去查 `state.flags`，因此 `combat_won_` **是唯一允许登记进 `ENGINE_INTERNAL_BY_FILE['combat.ts']` 的小写豁免词**。除此之外一律不登记。

**违反即**：要么 A11 报「疑似硬编码内容 ID」红给你看（这还算好的），要么有人为了让红消失去登记豁免 → 给未来同名内容 ID 永久开一道免检口。**两条路都不可接受，所以源头就是不硬编码。**

### 6.3 编辑器新增入口（第 6 个 TAB「疏导战」）

| # | 面板 | 控件 | 对应字段 |
|---|---|---|---|
| 1 | **招式库** | 列表 CRUD：id / 名称 / power（滑块 0–50）/ 效果（目标下拉 + 数值字段下拉 + 数字框）/ 文本 | `moves[]` |
| 2 | **遭遇列表** | 列表 CRUD：标题 / 角色下拉 / 地点下拉 / 最低污染 / 阶段门槛 / 敌人名 / 起始污染 / 出招序列（可增删的招式下拉排序条） | `encounters[]` |
| 3 | **收益面板** | 4 个 tab（胜/败/中断/撤退）的数字框组 + flag 编辑器 + 后续事件下拉 | `rewards` |
| 4 | **全局参数** | 数字框（带范围校验与单位提示），分组：专注 / 回合 / 公式系数 / 消耗 / 每日上限 / 终局 | `globals` |
| 5 | **狂化阶段** | 4 行固定表格：上界 / 抗性 / 回涨 / 名称 | `tiers[]` |
| 6 | **试打推演器**（沙盒新维度） | 选遭遇 + 填玩家 empathy/volume/shielding/sanity + 填污染 → 输出逐回合推演表（tier / D / regen / 承伤 / focus），直接显示最终结局 | — |

> 「试打推演器」是给**代码小白用户**的核心工具：改完数值立刻看到「这场打不打得赢、要几回合」，不需要跑游戏。这也让 §8 的可达性断言有了可视化对照。

### 6.4 校验规则（`check-content.mjs` 新增）

| 编号 | 规则 | 分档 |
|---|---|---|
| E1 | `combats.json` 存在且可解析 | error |
| E2 | `encounters[].id` 全局唯一 | error |
| E3 | `encounters[].characterId` ∈ CHARACTER_IDS | error |
| E4 | `enemy.actionPattern[]` 每项 ∈ `moves[].id`；`actionPattern` 非空 | error |
| E5 | `moves[].power` ∈ [0, 50] | error |
| E6 | `globals.dailyLimit` ∈ [1, 10] | error |
| E7 | `roundLimit` ∈ [3, 30] | error |
| E8 | `entry.minPollution` ∈ [0, 100] | error |
| E9 | `tiers[].maxPollution` 严格递增，且末项 = 100 | error |
| E10 | `characterId` 对应角色 `class === '向导'` → 不可疏导 | error |
| E11 | `rewards.onWin.nextEventId` 若非 null，必须能在 events.json 中找到 | error |
| W1 | `successLine` ≥ tier4 起点（80） | warn |
| W2 | `characterId` 对应角色 `class === '未知'`（如 ZERO） | warn（允许但提示） |
| W3 | 挂载 `startCombatId` 的 ACTION 事件，其关联行动 `timeCost > 2` | warn（一场战斗会吞掉过多时间） |
| W4 | `encounter.roundLimit` ≠ globals 且未在标题注明 | warn（提醒这是特例） |

#### A11 豁免（`ENGINE_INTERNAL_BY_FILE['combat.ts']`）—— v0.1.2 按架构实测重写

> ⚠️ **v0.1 的那句「必须登记 `COMBAT_ / SOOTHE / GUARD / RESONATE / SUPPRESS` 和结局名，否则构建直接红」方向反了，作废。**
> 架构 §3.1 实测：A11 正则只认小写，这些**大写词连正则都进不去**，登记它们只会污染豁免表，还会触发脚本自己的「豁免过期」warn。真正的风险不是漏登，是**多登** —— 每加一个豁免词，就等于给未来同名的内容 ID 永久开一道免检口。

**结论：最低风险路径 = 豁免表最多只留一个词。**（v0.1.2 修订：胜场统计必须用前缀查 flags，故 `combat_won_` 成为**唯一必须登记**的一项，见 §5.1.1 裁定①；除此之外一律留空。）前提是 `engine/combat.ts` 按下面三条写：

1. **命令 / 结局 / 招式 / 效果目标一律大写**（`SOOTHE` / `WIN` / `SELF` / `RAMPAGE` …）—— 大写不进正则；
2. **id 一律由数据传入、flag 一律由数据 `setFlags` 直接给出**（见 §6.2.1 的硬纪律），不写死字面量、不做字符串拼接；
3. **collection 字段一律点号取值**（`gs.combatDaily.day`），不写 `raw['day']` 这种方括号字面量。

**条件式清单**（只有真的写出下列小写字面量时才需要登记，且每条都给了「不登记也能过」的替代写法）：

| 若 `combat.ts` 里写了… | 才需要登记 | 更推荐的写法（从而**不用**登记） |
|---|---|---|
| `'day'` / `'used'`（方括号取值） | `day`、`used` | 点号取值 `gs.combatDaily.day` |
| 胜场统计查 flags 用的 `'combat_won_'` 前缀 | `combat_won_`（**必须登记**） | ✅ **这是全表唯一必须登记的一项**（§5.1.1 裁定①）。别的写法都不要：flag 名本身由数据 `setFlags` 直接给出（§6.2.1），engine 不拼 |
| 硬编码某个 encounter id | 该 id | **禁止硬编码**，id 只从数据来（§6.2.1） |
| 新造日志 type `'combat'` | `combat` | **不新造**，复用现成的 `'system'`（§12 裁定） |
| `'focus'` / `'synergy'` 等内部词 | 同名登记 | 做成对象属性名（标识符），不写成字符串键 |

> 漏登会不会红得很难受？**不会** —— A11 会直接点名 `字符串「xxx」疑似新的硬编码内容 ID`，按名字改一行就好。所以放心把豁免表留空。

**自动放行（别登记）**：`pollution` / `resonance` / `stability` / `paranoia` / `brutality` / `empathy` / `volume` / `shielding` / `sanity` / `authority` / `mildness` / `compatibility` —— 它们全在 `PLAYER_STATS`(9) / `CHAR_STATS`(10) 白名单里。**前提：结算必须走 `StatChange` 口径**（§7 #12），若有人另起一套字段名，白名单兜不住。

#### N2 双向登记 —— v0.1.2 修正口径

v0.1 写「照 §17.5 第 4 条既有写法照抄一个断言」—— **架构 §4.2 实测：不需要新写绑定断言**。现有 `verify-backup.mjs:336-361` 的第 13 组是**数据驱动**的（拿 `DATA_FILES` 与 `check-content.mjs` 里所有 `readJson(...)` 双向比对），加第 6 个文件会自动覆盖。

真正要做的是同步改 **4 处写死的数字/数组**（不改就 `npm test` 红，这是好事 —— 响得出来）：

| 位置 | 现状 | 改成 |
|---|---|---|
| `verify-backup.mjs:327-328` 键序锚定 | 5 个 | 末尾加 `'combats'` |
| `verify-backup.mjs:330-331` 形状锚定 | `['array','object','array','array','object']` | 加 `'object'`（combats 是顶层 object） |
| `verify-backup.mjs:247` | `d1.useDisk.length === 5` | `6`（前提：`sameFiles` 夹具加第 6 项） |
| `verify-backup.mjs:274` | `Object.keys(sc.files).length === 5` | `6`（前提：`mkFiles` 夹具加第 6 项） |

> ⚠️ **别为了让这 4 个变绿而反向改夹具数量** —— 它们是故意写死的锚。

#### 附带：`flagNames` 要并入战斗 flag

`flagNames` 现在只从 events / unlocks 提取（`check-content.mjs:69-83`）。读 `combats.json` 时把 `rewards.*.setFlags` 的键并进去 —— 一行的事，口径与 events 一致，否则数据侧的战斗 flag 永远是「黑户」。

#### 🔴 硬顺序（P1，先于一切校验改动）

**先建 `content/data/combats.json`，再动 `scripts/check-content.mjs`。** 实测：`readJson` 里的 `readFileSync`（`check-content.mjs:45-53`）**没有被 try/catch 包住**（try 只包了 `JSON.parse`）。只要两处清单登记了而文件还没建 —— 体检脚本一启动就抛 ENOENT 直接退出，**连它本该报的「漏登记」都报不出来**。
最小可用版：`{"version":1,"globals":{},"tiers":[],"moves":[],"encounters":[]}`。

---

## §7 冲突点检查（逐项 + 处置）

| # | 冲突点 | 现状 | 处置 |
|---|---|---|---|
| 1 | **体力结算** | `applyLocationAction` 开头检查 `stamina < staminaCost` 就拦截 | **不冲突**。战斗不走 `applyLocationAction`，走独立入口；`COMBAT_STAMINA_COST = 0` 写死。结算后**不**再扣体力。 |
| 2 | **时间推进** | `advanceTime(day, hour, cost)` 由行动调用；小时 Tick 会跑清洁度/天气/邮件/警报 | **写死隔离线：战斗中不推进小时、不跑 `applyHourTick`**，只在结算后调用**一次** `advanceTime`。违反 = 12 回合变 12 小时。 |
| 3 | **冷却表 `ACTION_COOLDOWNS`** | `Record<actionId, 绝对小时>`，只有 `rest_on_sofa: 4`；`resolveCooldownHours` 数据优先 | **不复用**。「每日 2 次」无法用绝对小时冷却干净表达（会退化成 24h 冷却 + 多 key 脏写法）。改用独立每日计数，见 #7。 |
| 4 | **事件阈值 trigger** | `getPendingThresholdEvent` 每次数值变化后扫描 | **不新增 trigger 类型**，战斗入口统一为 `EventChoice.startCombatId`。战斗结算后**只触发 `nextEventId` 指定的事件，不走阈值扫描**（避免战斗中数值抖动引发连锁弹窗）；回地图后的那次常规扫描是期望行为。 |
| 5 | **THRESHOLD 事件重复触发** | `once: true` 写入 `completedEventIds` | **不冲突**。污染 ≥60 的疏导请求事件 `once:true`，做完即不再弹。 |
| 6 | **存档 schema `SAVE_TOP_LEVEL_KEYS`** | 21 项，`SAVE_VERSION = 2` | **需要扩 1 项**（见 #7）。战斗进行中状态**不进存档**（不入白名单）→ 战斗中刷新 = 按 RETREAT 结算，UI 需提示。 |
| 7 | **每日计数存哪** | 需要跨存档持久的「今日已打几场」 | ✅ **方案 A 已获架构放行**（2026-10-30），附带 **C1–C4 四条约束**（见 §7.3）。<br>v0.1 写的「bump 安全」**只在「不阻断」这个意义上成立** —— 架构 §1.1 实测：`normalizeState` **不会给任何缺失字段补默认值**，v2 老档读进来 `combatDaily` 会直接缺席成 `undefined`。**「字段会自己补」是错的**，兜底必须显式做（C2/C3）。<br>**降级方案 B 已否决**（复用 `actionCooldowns`）。⚠️ v0.1 给的第三条理由「无法断言每日 2 次」**被架构证伪**（数 `Object.keys(...).filter(k=>k.startsWith('__combat_slot_'))` 技术上能做）。正确的两条理由是：① `actionCooldowns` 的值是**绝对小时**，写进战斗 key 会被 `getCooldownRemaining` 当成真实行动冷却参与计算、UI 可能渲染出一条不存在的冷却；② 语义耦合会让冷却表变成每日计数的**后门** —— 将来改成「每周 5 次」或加第二个计数器时，会在这张语义不符的表上继续堆 key。 |
| 8 | **污染自然增长** | `tick.ts` 只有「pollution > 80 → 10% 概率弹警报文案」，**不改污染值** | **写死：污染绝不在小时 Tick 里自然增长**。否则长期养成出现隐性软限期，直接违背用户「不设天数限期」的拍板。污染只由战斗 / 事件 / 行动数据驱动。 |
| 9 | **污染警报文案** | `tick.ts:87-98` 只判 `class === SENTINEL`；ZERO（`class='未知'`）污染 40 也永远不报警 | 战斗接入后，把文案改成「……请前往○○进行疏导」（指向战斗触发地点）。**只改文案不改逻辑**。ZERO 不报警标为已知债，不在本轮修。 |
| 10 | **types.ts 准入（§17.7 三闸门）** | 新增可选字段需①engine 读取点 ②编辑器/校验写入点 ③≥1 条断言 | 见 §7.1 清单，**每一条都配齐三件套**。不新增任何 `cooldownHours` / `isConfined` 式假开关。 |
| 11 | **engine 新模块纪律** | 半数老模块装不进 node。⚠️ **架构 §2.4 修正了上一轮的根因结论**：不是「`from '../types'` 缺 `.ts` 后缀」—— 实测 F3/F4 证明补后缀只会把 `Cannot find module` 换成 `enum SyntaxError`，**仍然装不进来**。真根因是 **值式 import**（把纯类型当值导入）+ **enum 值依赖** | `engine/combat.ts` 守 **R1–R5**（架构 §2.2，实测推导）：<br>**R1** types 只能 `import type`（写成值式 `import { GameState } from …`，哪怕目标是纯 interface，node 也必红；而 `tsc` 两种写法都放行 —— 这条只能靠 node 抓）。<br>**R2** 后缀仍一律写 `../types.ts`（在纯 `import type` 下对 node 无所谓，但将来有人手滑删掉 `type` 时不会回退到 F4）。<br>**R3** 运行时不得依赖 `types.ts` 的任何值导出（enum 不行、const 也不行，types.ts 整体含 enum，一加载就炸）。需要枚举就用**字符串字面量联合类型** —— ⚠️ **若有人顺手把 5 种结局写成 `export enum CombatOutcome`，本模块的 node 断言网当场归零。**<br>**R4** 数据只能由参数传入，不得 `import '../content/*'`（照 `engine/appearance.ts`）。<br>**R5** 结算走 `engine/statChanges.ts`（见 #12）。 |
| 12 | **数值写入复用** | `applyStatChanges` 已处理 PLAYER / Character / `compatibility.current` 特判 + clamp，但**它所在的 `engine/actions.ts` 实测装不进 node**（`Cannot find module '../types'`） | ⚠️ **v0.1.2 改口径**：v0.1 写「复用，零重复实现」——方向对，但**它是不可断言的**。<br>**采纳架构 §2.3 方案①：抽 `engine/statChanges.ts`**（只 `import type` + 纯函数，照上一轮 `engine/cooldown.ts` 的先例），`actions.ts` 改为从这里 re-export / 调用，`combat.ts` 也调它。<br>战斗结算把收益转成 `StatChange[]` 交给它，**零重复实现 + 可断言**二者兼得。<br>若工期紧走方案②（`combat.ts` 只输出 `StatChange[]`、由 UI 层调 `applyStatChanges`），必须显式写明「结算链路不可自动断言」——那是重走 `cooldownHours` 假开关的老路，我不推荐。 |
| 13 | **17 条接入点清单** | `.workbuddy/memory/2026-10-30.md` | 照抄 13 条机械项；需重新判断的 4 项已在 §6.1 给出（形状=object+array / 新增 TAB=是 / warn-error 分档=§6.4 / 沙盒加试打推演器=是）。**硬顺序**：先建 `combats.json` 再改 `check-content.mjs`。 |

### 7.1 types.ts 新增清单（逐条配三闸门）

| 新增 | 类型 | ① engine 读取点 | ② UI / 校验写入点 | ③ 断言 |
|---|---|---|---|---|
| `CombatCommand` | `'SOOTHE'\|'GUARD'\|'RESONATE'\|'SUPPRESS'\|'RETREAT'` | `stepCombat` 的 switch | 战斗 UI 4 按钮 + 撤退 | 「非法命令不改变 CombatState」 |
| `CombatOutcome` | `'WIN'\|'FOCUS_OUT'\|'ROUND_OUT'\|'RETREAT'\|'OVERRUN'` | `resolveCombat` 分支 | 结算界面 | ⚠️ **v0.1 是空头支票** —— 承诺「5 种结局各 ≥1 条」实际只有 3 条（ROUND_OUT / FOCUS_OUT / OVERRUN）。**WIN 与 RETREAT 各缺一条显式断言**（架构编号 P3）。<br>✅ 本版补齐 → §8 的 **36 / 37 条** |
| `CombatState` | 战斗运行时（round / focus / synergy / pollution / suppressCount / guardCount / outcome） | `createCombat`/`stepCombat` | 战斗 UI 渲染 | 流程断言 6 条 ✅ 配齐（且不入存档，不碰白名单） |
| `CombatMove` / `CombatTier` / `CombatEncounter` / `CombatGlobalConfig` | 数据契约 | `stepCombat(cs, cmd, cfg)` 参数 | 编辑器 TAB + validate | E1–E11 ⚠️ **依赖 P1**：`check-content` 读不到 `combats.json` 时，这 11 条等于 0 条 |
| `EventChoice.startCombatId?` | `string` | ⚠️ **v0.1 未配齐（最高风险）**：读点在 `applyEventChoice`，而 `eventEngine.ts` **实测装不进 node** ⇒ D24 没有可测对象，会退化成「写在纸上」 | 编辑器选项面板 + E11 校验（架构读码确认：`sanitizeEvents` 只整条筛事件、不剔选项内未知键 ⇒ `startCombatId` 能穿过现有清洗活下来，安全） | ✅ 本版补齐方案见 **§7.4**：把「选项 → 是否开战」抽成可被 node 导入的纯函数，D24 立刻可跑 |
| `GameState.combatDaily` | `{ day: number; used: number }` | `canStartCombat` 读 / `resolveCombat` 写 | ⚠️ **v0.1 漏写写入点** —— 「加进 `SAVE_TOP_LEVEL_KEYS`」是**读侧过滤**，不是写入点。<br>✅ 真正写入点三处，见 **§7.3 C1–C4** | 负向断言「used ≥ dailyLimit 时 canStartCombat=false」+ rollover 负向断言（§8 第 38 条）+ v2 老档兜底断言（§8 第 39 条） |

⚠️ **绝不新增**：任何只有声明、没有读取点 + 校验点 + 断言的字段。项目已抓过 `cooldownHours`、`isConfined` 两个假开关，本轮不添第三个。

> **架构 §5.3 的一句提醒（判定标准要改）**：`cooldownHours` / `isConfined` 的共同点是「只有声明和校验、没有读取点」；战斗这一轮是**反过来** —— 读取点写在装不进 node 的文件里，**结果一样：断言跑不到**。
> ➡ **判定标准应是「有没有可被自动断言的读取点」，而不是「代码里有没有出现这个字段」。**

### 7.2 engine/combat.ts 接口（纯函数，零 React 零 DOM）

```ts
// 数据由参数传入，不 import content/；types 一律 import type + '../types.ts' 后缀（R1/R2/R4）
export const canStartCombat = (gs: GameState, enc: CombatEncounter, cfg: CombatGlobalConfig): boolean
export const createCombat  = (gs: GameState, enc: CombatEncounter, cfg: CombatGlobalConfig): CombatState
export const stepCombat    = (cs: CombatState, cmd: CombatCommand, cfg: CombatGlobalConfig): CombatState
export const resolveCombat = (gs: GameState, cs: CombatState, cfg: CombatGlobalConfig): CombatResult
// CombatResult = { state: GameState; outcome: CombatOutcome; timeCost: number; globalFail?: 'RAMPAGE' }

// v0.1.2 新增：额度 rollover 纯函数（对应 C4，可被 node 断言）
export const readCombatQuota = (gs: GameState, cfg: CombatGlobalConfig): { day: number; used: number }
//   规则：gs.combatDaily.day !== gs.player.day ⇒ 视为 { day: player.day, used: 0 }
//        且 used 夹到 [0, cfg.dailyLimit]（不信任存档里的数字，手改档 used:999 不能变成负的可用次数）
```

**额度口径（§12 制作人裁定 + 架构 §6-7）**：`createCombat` 时**快照**开战那一刻的 `player.day`，`resolveCombat` 回写**同一个 day**。
理由：战斗结算时才推进时间 ⇒ 23:00 开打的战斗打完会跨到新的一天。若 rollover 按结算后的 day 判定，会出现「**用今天的额度、扣明天的记录**」。

### 7.3 `GameState.combatDaily` 的四条约束 C1–C4（架构 §1.3，已放行）

| 编号 | 约束 | 不做会怎样 |
|---|---|---|
| **C1** | `combatDaily` 声明为**必填**（`combatDaily: { day: number; used: number }`），**不要**写成可选 `?` | 必填 ⇒ `buildInitialState` 不提供就 `tsc` 红。写成可选，运行时 `undefined` 会静默变成「永不可战斗」或「无限刷」——**比崩还难查** |
| **C2** | `buildInitialState` 加第 20 个共享默认值 `combatDaily: { day: 1, used: 0 }`；`initialState.ts:41` 注释里的「17 个」同步改成「18 个」 | 这是 **v2 老档的唯一兜底**。缺了它，`canStartCombat` 第一次被调用就 TypeError |
| **C3** | `handleLoadGame`（`App.tsx:216-224`）照既有三条（`flags` / `completedEventIds` / `actionCooldowns`）的写法再补一行 `combatDaily: savedState.combatDaily ?? INITIAL_GAME_STATE.combatDaily` | 防止将来有人把那个 spread 改成 `Object.assign(loaded, base)` 之类反向覆盖时静默失效。风格也与现有一致 |
| **C4** | **禁止** `canStartCombat` 直读 `combatDaily.used`；必须过一道 rollover（见上 `readCombatQuota`） | 缺省 `day:1` 与真实 `player.day` 必然不一致 —— **设计必须容忍这个不一致**，否则老档一进门就把 `used` 读成脏值 |

🔴 **第二条硬顺序（架构新提，与 P1 并列）**：`buildInitialState` 的 `combatDaily` 缺省，必须**早于或同批于**任何能摸到 `canStartCombat` 的 UI 上线。二者一旦错位 ⇒ **`npm test` 全绿但玩家点第一场战斗必崩**。

🔒 **本轮存档只准加 `combatDaily` 这一个字段**（制作人裁定，§5.1.1 配套③）：
- `SAVE_TOP_LEVEL_KEYS` 只增 `'combatDaily'` 一项；`SAVE_VERSION` 2→3 **只 bump 这一次**；
- **胜场计数不得新增 `GameState` 字段** —— 它由 `state.flags` 里的 `combat_won_*` 派生（§5.1.1），派生即无同步问题，不需要存档槽位；
- 战斗运行时 `CombatState` 依旧**不入存档**（战斗中刷新 = RETREAT 结算）；
- 任何「再加一个存档字段」的提议，都要重新过架构签字 —— 不要在这轮里夹带。

### 7.4 战斗入口纯函数（补 `EventChoice.startCombatId` 的读取点）

`startCombatId` 的读点原本在 `applyEventChoice`（`engine/eventEngine.ts`，实测装不进 node）。**采纳架构 §5.1 方案①：抽出可被 node 导入的纯函数**，让 D24 立刻有可测对象。

```ts
// engine/combatEntry.ts —— 只 import type + 纯函数，零 React 零 DOM，不 import content/
export const combatIdFromChoice = (choice: EventChoice): string | null
//   职责（只做这一件事）：读 choice.startCombatId，非法（undefined / 非字符串 / 空串 / 全空白）一律返回 null。
//   不做：不查 combats.json、不判 canStartCombat、不改任何状态 —— 判定与查表各自独立，便于单独断言。

export const shouldEnterCombat = (state: GameState, event: GameEvent, choiceIndex: number): boolean
//   职责（组合层，仍纯）：combatIdFromChoice(...) !== null && !inCombat(state)
//   —— 这正是 D24「战斗进行中，战斗入口被调用次数 = 0」的可测对象。
```

配套约定：
- `applyEventChoice`（UI 侧）改为调用 `combatIdFromChoice` 并把结果放进 `ChoiceResult.combatId`，业务逻辑零重复；
- 编辑器选项面板负责写入（`startCombatId` 下拉 + 文本框），E11 负责校验 —— 三件套闭合；
- ⚠️ **不允许默认当它已接线**。若工期实在抽不动，必须明确写「本条只能人工点验」并让 QA 记一笔 —— 那是重走假开关老路，我不推荐。

---

## §8 新增断言清单（目标 ~40 条，`npm test` 347 → ~387）

> v0.1 定 35 条；v0.1.2 补 **5 条**：36–39 来自架构（P3 缺 WIN / RETREAT 两条 + §1.3 的 v2 老档兜底 / rollover 两条），40 来自胜场统计口径裁定（§5.1.1 配套②）。
> 41–42 是建议项，由 QA 在验收时定夺是否并入。

分类命名 `combat`，全部挂在现有打包链（任一失败即中止构建）。

**A 组 · 参数自洽（6 条）**
1. tiers 的 maxPollution 严格递增且末项 = 100
2. successLine < tier4 起点
3. dailyLimit ∈ [1, 10]
4. roundLimit ∈ [3, 30]
5. 所有 globals 落在声明区间内
6. focusMax > 0 且 focusMinStart < focusMax

**B 组 · 公式独立复算（8 条，硬编码期望值，不引用被测常量）**
7. 基础练度（e60/v50/syn10）vs tier1 → D = **11**
8. 同上 vs tier2 → D = **9**
9. 同上 vs tier3 → D = **8**
10. 同上 vs tier4 → D = **8**
11. 满练度（e90/v90/syn60）vs tier3 → D = **12**
12. 承伤 power 12 / brutality 0 / shielding 40 → **10**；GUARD 时 → **3**
13. focus 初值（sanity 100 / volume 50）→ **75**
14. 镇压量（基础练度 tier3 / authority 20）→ **15**

**C 组 · 流程（6 条）**
15. 玩家先手：第 1 回合玩家行动后敌人才行动
16. 连打 30 回合疏导，pollution 不为负（clamp 0）
17. focus clamp 0–100
18. round > 12 且 pollution > 40 → ROUND_OUT
19. focus ≤ 0 → FOCUS_OUT
20. pollution ≥ 100 → OVERRUN 且 `globalFail === 'RAMPAGE'`

**D 组 · 负向断言（6 条，不该触发的必须计数为 0）**
21. pollution < entry.minPollution 时 `canStartCombat()` = false，且 `createCombat` 不产出状态
22. 当日 `used ≥ DAILY_LIMIT` 时 `canStartCombat()` = false
23. 关系阶段 < `unlockStage` 时 `canStartCombat()` = false
24. 战斗进行中，战斗入口被调用次数 = **0**
25. RETREAT 场次计入当日 `used`（计数 +1，撤退不免费）
26. pollution > SUCCESS_LINE 却判 WIN 的次数 = **0**

**E 组 · 可达性（4 条）**
27. pollution 65 + 基础练度 → ≤ 6 回合达成 WIN
28. pollution 90 + 基础练度 → 3 场内达成 pollution ≤ 0（跨 2 天，不卡 DAILY_LIMIT）
29. 打满 DAILY_LIMIT 场，当日 empathy 增量 ≤ **4**
30. 打满 DAILY_LIMIT 场，当日 volume 增量 ≤ **2**

**F 组 · 数据 / 接入（5 条）**
31. `combats.json` 在 `backupStore.DATA_FILES` 与 `check-content.mjs` 双向登记（N2 绑定）
32. 所有 `encounters[].actionPattern[]` 能在 `moves` 中找到
33. `engine/combat.ts` 可被 `node --experimental-strip-types` 成功导入
34. `engine/combat.ts` 源码中不出现 `from '../content`（正则扫描）
35. `SAVE_TOP_LEVEL_KEYS` 含 `'combatDaily'`（若采纳 §7 #7 方案 A）

**G 组 · 结局补齐 + 存档兜底（v0.1.2 新增 4 条）**

36. **WIN 显式断言**（补架构 P3）：构造一场「pollution 由 65 疏导到 ≤ `SUCCESS_LINE`」的战斗 → `resolveCombat` 的 `outcome === 'WIN'`，且回写后的 `gs.combatDaily.used` +1、当日 empathy 增量 ≤ `DAILY_EMPATHY_CAP`、数据给出的胜利 flag（如 `combat_won_alex_01`）已置位
37. **RETREAT 显式断言**（补架构 P3）：任意回合调用 `RETREAT` → `outcome === 'RETREAT'`，且 ① `timeCost === RETREAT_TIME_COST(1)` ② `gs.combatDaily.used` +1（撤退不免费）③ 角色 `resonance` / 玩家 `empathy` / `volume` **均无增量**（零收益）
38. **rollover 负向断言**（架构 §1.3）：`combatDaily = { day: 99, used: 2 }` 而 `player.day = 3` ⇒ `canStartCombat === true`（换日清零）。⚠️ 这条同时覆盖 C4 的「必须容忍缺省 day 与真实 day 不一致」，以及手改档 `used: 999` 不得变成负的可用次数
39. **v2 老档兜底断言**（架构 §1.3）：喂一份 **`v: 2`** 的老档信封给 `validateImportedSave`，**走完 `App.handleLoadGame` 的合并口径后**，`gs.combatDaily` 必须是一个**对象**（`typeof === 'object'` 且 `day` / `used` 均为数字）。
   ⚠️ **F35 只盯白名单、盯不到兜底** —— 这条才是真正抓住 C2 / C3 的断言。生成这份 fixture 时不许手动补 `combatDaily`，否则断言恒真、等于没写。

40. **胜场计数纯函数断言**（§5.1.1 裁定②）：`countCombatWins` 三例 —— ① 喂 `flags = { combat_won_alex_01: true, combat_won_alex_02: true }` + `characterId = 'ALEX'` → **2**；② 喂 `flags = {}` → **0**；③ 喂含 SAMUEL 胜场的 flags 但查 `'ALEX'` → **0**（只数本角色）。三例都必须是**可被 node 导入**的调用（这条守的就是「不许写在装不进 node 的模块里」）

**建议追加（架构 §6-6 要求，本版列为建议项，QA 在验收时一并判）**

41. `advanceTime` 只调一次：打满 12 回合，`nextTime − prevTime` 恰等于 `timeCost`，**与回合数无关**（守住 §7 #2 的隔离线）
42. 同一场战斗内角色 `resonance` **只读一次、写一次**（架构 §6-3：一个字段同时当战斗输入与产出，容易变成双向静默）

---

## §9 明确不做（V1 砍什么 / 先砍什么 / 绝不砍什么）

### V1 必做（6 项）
1. 回合制 4 指令战斗 + 5 种结局判定
2. `content/data/combats.json` + 编辑器第 6 个 TAB + 校验规则 + ~35 条断言
3. 誓约终局（含 `OATH_COMBAT_MIN = 3` 场门槛）
4. 每日上限 2 场 + 每日成长上限（empathy 4 / volume 2）
5. 试打推演器（沙盒新维度）
6. 战斗结算走 `engine/statChanges.ts`（v0.1.2：从 `applyStatChanges` 抽出，使其可被 node 断言）

### V1 明确不做（8 项）
- ❌ 精神体参战（`PlayerSpirit` / `quantumBeast` 只做文案，不进战斗计算）
- ❌ 天气 / 时段 / 季节对战斗的影响
- ❌ 装备 / 道具 / 消耗品（抑制剂继续只走剧情 flag）
- ❌ 战斗动画 / 音效 / 立绘差分（纯文本 + 数值条）
- ❌ 多敌人 / 双哨兵同场
- ❌ 战斗中存档（写死：战斗中不可存档，刷新 = RETREAT 结算，UI 明确提示）
- ❌ 战斗内随机性（招式序列确定性循环，可复现可断言）
- ❌ 排行榜 / 多结局分支树（V1 只有 3 个结局：誓约 / 崩溃 / 狂化）

### 先砍顺序（工期紧时，按此序）
1. **精神体参战**（本来就在 V1 外）
2. **天气影响**（本来就在 V1 外）
3. **试打推演器**（编辑器工具，不影响游戏可玩，但它是给代码小白用户的核心改数值工具 → **尽量别砍**）
4. ⚠️ **镇压指令**（若真要砍，3 指令也能跑，但会削弱「抉择不可逆」支柱 → **我不建议砍**，它是唯一让「温和 vs 支配」两个玩家数值在战斗里有分歧点的设计）

### 绝不砍（4 条，砍了就不是这个游戏）
- 🔒 战斗的「疏导」定位 —— 不做成打死对方，没有 HP，只有污染条
- 🔒 战斗收益的成长闭环 —— empathy / volume / resonance 三条明收益
- 🔒 每日上限 —— 没有它，玩家能刷穿养成数值，现有事件阈值条件全部失效
- 🔒 战斗数据进 JSON + 编辑器可调 —— 架构铁律

---

## §10 一页 GDD 回填建议（逐格交付制作人汇编）

> 以下按 `docs/GDD-一页版-v0.1-草案.md` 的 🔴 格子逐条给出。

### 五、核心循环 —— 🔴「循环里没有对抗环节」

**回填**：循环改为「选地点 → 执行行动（扣体力、推进小时）→ 触发事件并做选择 → **（若选了进入精神域）打一场疏导战并结算** → 数值变化 → 回到选地点」。
- 一次**带战斗**的循环约 **3–5 分钟**；30 秒实况那条保持不变（无战斗的普通循环）。
- 插入位置写死在「触发事件做选择」之后 —— 战斗永远是事件的产物。

### 六、操作与输入 —— 🔴「可能新增第 5 条」

**回填：不新增第 5 条。** 战斗内 4 指令（疏导 / 屏障 / 共鸣 / 镇压）+ 撤退按钮属于**子界面操作**，主界面仍是原 4 条。请在模板加一行注：「子界面（战斗）内的操作不计入本表的 ≤4 条限制」。这样既守住模板硬限，又不丢操作。

### 七、规则与胜负 —— 4 个 🔴 格子

| 项 | 回填内容 |
|---|---|
| **胜利** | **无固定天数限期**。与至少 1 名可攻略哨兵同时满足：① 结合状态 = 深度结合 ② 契合 ≥ 80 ③ 关系阶段 = 誓约 ④ 污染 ≤ 30 ⑤ 已赢该角色疏导战 ≥ 3 场 |
| **失败** | ① 玩家理智 ≤ 0（精神崩溃）② 任一可攻略哨兵污染 ≥ 100（彻底狂化）。⚠️ **删除「第 30 天结束仍未立誓」** —— 用户已拍板长期养成不设天数限期 |
| **计分** | `score = 契合×0.5 + 累计胜场×5 + 完成专属事件数×2 + (100−终局污染)×0.2`；**S ≥ 110 / A ≥ 90 / B ≥ 65 / C < 65** |
| **单局时长** | **无固定上限**；一次战斗 = 游戏内 **2 小时**（撤退 1 小时）；一个周目约现实 **3–6 小时** |

### 八、对象数值表

**回填**：玩家侧补一行 —— **专注 focus**：0–100，由 `sanity×0.5 + volume×0.5` 派生，**战斗内专用，不进存档**。备注写「战斗血条；归零 = 本场疏导失败（精神过载），不是游戏失败」。

### 九、边界条件 —— 3 格复核

| # | 情况 | 复核后处理（写死） |
|---|---|---|
| ① | 战斗中体力 / 时间不足 | 战斗**不消耗体力**、**不推进小时**；结束**一次性**推进 2 小时（撤退 1 小时），走现有 `advanceTime`。战斗中不跑小时 Tick |
| ② | 数值溢出或归零 | 所有战斗数值 clamp 0–100；`focus ≤ 0` → 本场 FOCUS_OUT；`pollution ≥ 100` → OVERRUN 且**全局失败**；`sanity ≤ 0` → 精神崩溃结局 |
| ③ | 同一天反复刷战斗 | **每日上限 2 场**（改初稿的 3），且当日 empathy 累计 ≤ 4、volume 累计 ≤ 2；**撤退也计入上限且零收益** |

### 十、范围取舍

**回填**：V1 不做 —— 精神体参战 / 天气对战斗的影响 / 装备道具 / 战斗动画音效 / 多敌人 / 战斗中存档 / 战斗内随机性。
先砍顺序：精神体 → 天气 → 试打推演器。绝不砍：疏导定位 / 战斗成长闭环 / 每日上限 / 数据进 JSON。

---

## §11 待制作人拍板的 6 个点

| # | 待拍板 | 我的建议 | 影响面 |
|---|---|---|---|
| 1 | **每日战斗上限 2 还是 3**（一页 GDD 初稿写 3） | **改 2**。3 会让 `DAILY_EMPATHY_CAP=4` 变成隐形瓶颈，玩家看到「打赢了但没涨」——静默失效 | 只动一个数字 |
| 2 | **`GameState.combatDaily` + `SAVE_VERSION` 2→3**（§7 #7 方案 A） | **采纳 A**。每日上限必须跨存档持久、必须可断言；降级方案 B 语义污染且不可断言 | 本轮唯一结构性改动，需架构（柯桥良）签字 |
| 3 | **战斗中不可存档，刷新 = 撤退结算** | **接受**。战斗状态不进存档是「老档零风险」的前提，代价可接受，UI 提示即可 | 需 UI 加一句提示 |
| 4 | **污染 90+ 一场救不回来，需 3 场 / 跨 2 天**（§4.4 场景 B） | **保留**。这是「放任污染到 90」的代价，60–79 已有阈值事件求疏导。若嫌挫败，可把 tier4 regen 从 5 降到 4 | 一个数字 vs 难度曲线 |
| 5 | **镇压指令是否保留**（首个可砍项） | **保留**。它是唯一让「温和 vs 支配」在战斗里有分歧点的设计，砍了战斗就只剩数值没有抉择 | 一个指令 + 6 个参数 |
| 6 | **ZERO（class='未知'）是否可疏导** | **可疏导**（他初始污染 40，全场最高，不给他战斗入口说不通）。但 `tick.ts` 的警报只判 SENTINEL，他永远不报警 —— 标为已知债，本轮不修 | 无需改动，仅文档标注 |

---

## §12 拍板记录（2026-10-30 · 用户 + 制作人）

| # | 待拍板项 | 裁定 | 谁定的 |
|---|---|---|---|
| §11-1 | 每日战斗上限 | **2 场**（采纳设计案建议，改一页 GDD 初稿的 3） | 制作人 |
| §11-2 | `GameState.combatDaily` + `SAVE_VERSION` 2→3 | ✅ **架构已放行**（2026-10-30），附带 C1–C4 四条约束（见 §7.3）与第二条硬顺序 | 架构 |
| §11-3 | 战斗中不可存档，刷新 = 撤退结算 | **接受**，UI 需加一句明确提示 | 制作人 |
| §11-4 | 污染 90+ 一场救不回来（3 场 / 跨 2 天） | **保留**（用户原话：这是代价） | 用户 |
| §11-5 | 镇压指令 | **保留** | 用户 |
| §11-6 | ZERO（class=未知）可疏导但 tick 不报警 | 可疏导；tick 警报不覆盖他 = **已知债，本轮不修** | 制作人 |
| 补充 | 战斗打输之后 | **可重来，但有代价**：理智 −25 / 污染反弹 +8 / 契合 −2 | 用户 |

### §12.1 制作人裁定 · 架构复核后追加（v0.1.2）

| 项 | 裁定 | 落到哪一节 |
|---|---|---|
| **战斗 UI 形态** | **做成覆盖层（overlay）**，由 UI 局部 state 驱动，**不改 `GameState.currentScreen` 的联合类型**（现为 `'MAP'\|'LOCATION'\|'DORM'`） | §7.2 接口不变；省掉一次 types.ts 联合类型改动，也就省掉一次三闸门 |
| **战斗日志 type** | **复用现成的 `'system'`**（已在 `ENGINE_INTERNAL_COMMON` 豁免里），**不新造 `'combat'`** | §6.4 A11 条件式清单；同时避免 `LogEntry.type` 联合类型改动 |
| **额度判定的 day 口径** | 用「**开战那一刻**」的 day 快照：`createCombat` 时快照、`resolveCombat` 回写**同一个** day | §7.2 `readCombatQuota` + §7.4；防 23:00 开打跨天时「用今天额度、扣明天记录」（架构 §6-7） |
| **遭遇 `once`** | **复用现有事件 `once` 机制**（写进 `completedEventIds`），**不另发明一次性标记** | §3.1 入口表；§6.2 的 `entry.once` 仅作数据侧提示，真落地靠宿主事件的 `once` |
| **命名** | encounter id / flag / 招式 id **一律小写 snake_case**（采纳架构 §3.3 方案①） | §6.2 / §6.2.1（含「id 一律不硬编码」硬纪律） |
| **A11 豁免** | **最低风险路径 = 豁免表留空**，前提是命令/结局/招式/目标用大写、id 与 flag 由数据或模板字符串产出、字段点号取值 | §6.4 |
| **`applyStatChanges`** | **抽 `engine/statChanges.ts`**（架构 §2.3 方案①） | §7 #12 |
| **两处三件套未配齐** | `CombatOutcome` 补 WIN / RETREAT 断言（§8 第 36/37 条）；`startCombatId` 抽 `engine/combatEntry.ts` 纯函数（§7.4）；`combatDaily` 补三处写入点（§7.3 C1–C4） | §7.1 / §7.3 / §7.4 |

**已确认的骨架（用户过目过）**：§0 的 5 行核心玩法复述 —— 定位、四指令、回合流程、胜利条件、明收益。

---

## 版本记录

- v0.1 2026-10-30 · 游有方起草。核心规则 / 参数终值表 / 触发与消耗 / 明收益 / 终局 / 数据文件设计 / 13 项冲突检查 / V1 范围 / 一页 GDD 回填 / 6 个待拍板点。
- v0.1.1 2026-10-30 · 用户逐条拍板（见 §12）。
- v0.1.2 2026-10-30 · 依 `docs/架构复核-战斗系统-v0.1.md`（柯桥良实测复核）修订：① id/flag/招式 id 改小写 snake_case + 「id 一律不硬编码」硬纪律（§6.2 / §6.2.1）② A11 豁免清单按实测重写为条件式、最低风险路径＝留空（§6.4）③ N2 口径修正为「4 处写死数字同步改」+ 补 flagNames 并入 + P1 硬顺序（§6.4）④ §7 #11 根因按架构 §2.4 修正为值式 import + enum 依赖，改列 R1–R5 ⑤ §7 #12 改走 `engine/statChanges.ts` ⑥ §7 #7 修正「bump 安全」口径并换成方案 B 的正确否决理由 ⑦ 新增 §7.3（C1–C4 四条约束 + 第二条硬顺序）、§7.4（`engine/combatEntry.ts` 纯函数职责 + 额度 day 快照）⑧ §7.1 补齐 `CombatOutcome` / `startCombatId` / `combatDaily` 三处未配齐的三件套 ⑨ §8 补 4 条断言（36–39）+ 2 条建议项，总数 35 → 39 ⑩ §12.1 并入制作人 6 条裁定（UI 覆盖层 / 日志复用 `'system'` / 开战 day 快照 / `once` 复用现有机制 / 命名 / A11）。
