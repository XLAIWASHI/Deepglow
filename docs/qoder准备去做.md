# Qoder 准备去做（计划记录 · v6.10）

> 本文件是计划的唯一书面记录，放在 `docs/` 目录；**以后每次更新计划，都整体覆盖本文件**（用户 2026-11-20 指示，目录调整后改放 `docs/`）。根目录旧 `qoder准备去做.md` 不再写入。
> 内部计划文件：`C:\Users\XLAIWASHI\.qoder-cn\plans\wistful-hill-rail.md`（只是执行摘要；**计划口径以本文件为准**，两者冲突时按本文件执行）。
> 硬约束：不改 `docs/设计大纲.md`、`docs/交互系统设计.md`、`docs/ASSET_CONFIG_SCHEMA.md`、`docs/ASSET_GUIDELINES.md`、`docs/物品列表.md`、`docs/文档修订记录.md`、`docs/实施计划审查意见.md`、`docs/素材清单详细描述.md`、`docs/物品清单.xlsx`、`参考图/参考图规则.md`；所有偏差只写 `实现差异清单.md`。图片不是我的工作。`docs/物品清单.xlsx` 是唯一设计源；不生成/不重导出 `交互规则表.xlsx`。

> **v6.10（2026-11-23）变更摘要**：
> 1. 用户反馈“保龄球不能和已掉落的球交互”“引力球/斥力球不是瞬发”；确认口径：补全球-球碰撞；磁铁放置当帧强吸一次、之后保持周期吸附；斥力球保持设计（碰撞即发、自然滚停后 1.2s 触发）。
> 2. 新增 `GameScene.tryItemCollision`：投出/滚停的球都参与 R11 球-球碰撞，对冷却 120ms、动量传递 0.5，来源球反冲，`scene.lastItemCollision` 记录规则/冲量/伤害。
> 3. 磁铁 `updateMagnet` 支持 `immediate` + `forceScale`；放置当帧以 3x 首吸立即结算 R17，之后仍每 500ms 吸附；`attractForce` 不再预先除质量，修掉双重除质量。
> 4. 单测 **18 文件 / 257 条**全绿；`tsc` 零错误；`build` 成功（`index-C2w2z6sL.js`）；`build:subpath` 三壳成功（`/demo/assets/index-DKGjIk-t.js`）；`validate:data` 0 error/100 warning；strict 100 error/exit 1；`validate:assets` 100 缺失/exit 0。
> 5. 浏览器（dev `?debug=1`）：滚停球 speed=0 被第二颗球撞动，`lastItemCollision` 为 R11、目标球 speed≈58.7；磁铁放置当帧 `lastAttract` 与 `lastUse` 同时间戳，静止球 speed 0→103，未被捕获；零运行时错误。
> 6. D26 登记球-球碰撞与磁铁首吸工程占位；R25 仍延期待做；仍不声称“交互系统完全完成”；尚未提交，等用户确认后只做一次提交。

> **更早版本（摘要）**：
> - v6.9：第 9 节一次完成交互系统；28/29 条可执行，R25 延期；五种使用模式；18 文件 / 256 条；待确认提交。
> - v6.8：step 10b 映射 R01/R02/R19/R20；D24；18 文件 / 249 条；待确认提交。
> - v6.7：step 9 提交 `f822140`；10a/10b 拆分与硬约束；D23。
> - v6.6：step 8 提交 `f507449`；step 9 三敌人，D22；17 文件 / 221 条。
> - v6.5：step 7 提交 `d2aa3b4`；step 8 玩家生命/受击/死亡重开，D21；16 文件 / 213 条。
> - v6.4：step 6 提交 `0601a6e`；step 7 手枪/刀 + 训练靶，D20；15 文件 / 205 条。
> - v6.3：step 6 补手动替换 + D19 滚轮；14 文件 / 194 条。
> - v6.2：step 5 提交 `71b15d8`；step 6 六快捷格 + 列表背包 + 武器切换。
> - v6.1：step 4 提交 `3303f88`；step 5 WASD 八向、脚位相机、地形碰撞。
> - v6.0：step 3 提交 `fa5d9a2`；step 4 manifest 真实加载 + 占位回退。
> - v5.9：step 2 提交 `e1af951`；step 3 README/AGENTS、三壳回归、`/demo/` 预览。
> - v5.8：step 2 占位素材管线；真实素材入口列为 step 4；D14 收紧为精确 `?debug=1`。
> - v5.7：数据层提交 `de4fcca`；占位纹理/动画/地形/场景接入；只读验收钩子。

---

## 一、现状（2026-11-23 实测）

**已提交**

- 检查点 0：`5902965`（严格类型、整数缩放、provenance、docs 迁移）。
- 数据层：`de4fcca`（25 JSON、生成管线、验收追踪、规则快照、数据契约测试）。
- 占位素材管线：`e1af951`（100 张内存占位纹理、12 条动画、TerrainGrid、SpriteFactory、Day-1 静态场景）。
- 文档与子路径验收：`fa5d9a2`（README、AGENTS、三壳回归与 `validate:assets`）。
- 真实素材加载入口：`3303f88`（manifest、assetUrl、真实加载/占位回退、换图验收）。
- 八向移动/脚位相机/地形碰撞：`71b15d8`。
- 六快捷格/列表背包/武器切换：`0601a6e`（含手动替换与 D19 滚轮）。
- 手枪/刀基础攻击与训练靶：`d2aa3b4`（8 文件）。
- 玩家生命/受击/死亡重开：`f507449`（13 文件，+1087/−801）。
- 第一层 3 个普通敌人与基础 AI：`f822140`（8 文件，+441/−145；D22）。
- 属性交互沙盒三条链：`a8a44f1`（D23；18 文件 / 245 条）。

**工作树（step 10b + 第 9 节交互系统 + v6.10 补充，待确认提交）**

- 新增 `src/systems/interaction/ruleEngine.ts`；删除 `runtimeRecipes.ts`。
- 生成器 `buildFromDesign.ts` 扩展 `RULE_RUNTIME_SPECS` 到 28 条规则；`rules.json` 与规则快照由 `data:build` 重生成。
- 类型/校验：`RuleSelector.not_states`、`release_payload`、`destroy` 无需计算器；规则 value/载荷校验保持。
- 纯逻辑：`calculators.ts` 新增 D25/D26 占位与计算函数；`surfaceGrid.ts` 增加油面；`world.ts` 增加对象状态、蒸汽云、角色规则效果、爆炸/吸引/斥力/抓钩/发射/落地/接触；`attractTick` 支持 `forceScale`。
- 场景：`GameScene` 接入五种使用模式、E 装填发射器、状态/蒸汽/油面/炸弹/磁铁/抓钩/黄桃/武器 R27、道具-目标 R11、旋转 R24；新增球-球 R11 碰撞与磁铁放置首吸；`PlayerController` 支持速度倍率；`UIScene` 更新操作提示。
- 测试：全量 **18 文件 / 257 条**；`tests/interaction.test.ts` 26 条、`tests/dataContract.test.ts` 22 条。
- 文档：本文件 v6.10、`AGENTS.md`、`README.md`、`实现差异清单.md`（§5.16/§5.17 + D25/D26）。
- 不提交：`docs/给qoder的建议.md`（用户文件，工作树中的修改不纳入本步）。

**当前基线**

- 场景为 64×36 占位 `cave_test` 洞穴（1024×576，相机可跟随）；玩家脚点出生 `(40,40)`；WASD 八向、Arcade 墙体碰撞、idle/run。
- 六快捷格 + 列表背包 + 手动替换 + Q 切换手枪/刀 + 滚轮选格/滚列表；Tab 暂停 GameScene 保持 UIScene。
- 左键攻击：手枪 8 伤害 / 400ms / 240px / 480 弹速；刀 10 伤害 / 350ms / 24px + 60° 半角；伤害/冲量走 R27。
- 玩家 HP 100、接触伤害 10、受击闪白 80ms、无敌帧 800ms；死亡暂停 + 失败遮罩，R/Enter 重开。
- 三敌 `glow_beetle` / `green_slime` / `burrowing_worm` 按 D22 在 `cave_test` 生成并追击/接触扣血；训练靶保留。
- 交互沙盒：`flammable_vine (4,4)`、`spring (8,4)`、`grapple_anchor (13,4)`、`metal_scrap`、`glow_mushroom`；深水池 `45..47 × 6..8`；调试补给 13 类道具。
- `rules.json` 29 条中 28 条可执行；R25 延期待做；不再有第二套配方逻辑。
- 球-球碰撞走 R11（D26）；磁铁放置当帧 3x 首吸后每 500ms 吸附；斥力球保持碰撞即发/滚停 1.2s 触发。
- 未实装：Boss、第一层闭环、正式敌人特技/掉落、第二层、道具拾取/回收、弹药/换弹、真实地图、音效。

---

## 二、第 9 节覆盖矩阵（29 条规则）

| 规则 | 运行路径/事件 | 关键选择器 | 效果/状态 | 状态 |
|---|---|---|---|---|
| R01 | `projectile_hit` / `range_end` | source `fragile` | `release_payload` + `destroy`；heat/cold/water/oil/wind | 可执行 |
| R02 | `collision` | `heat_source/heat_carrier` → `flammable/oiled`、not burning/frozen | burning | 可执行 |
| R03 | `element_tick` | `cold_source` → `living/water/water_source` | frozen | 可执行 |
| R04 | `element_tick` | `water_source` → `flammable/living/water_source` | extinguish + wet | 可执行 |
| R05 | `element_tick` | `water_source` | 消耗水/热 + 蒸汽云 | 可执行 |
| R06 | `element_tick` | `cold_source` → `water/water_source/wet` | frozen | 可执行 |
| R07 | `element_tick` | `heat_source/heat_carrier` → thermal frozen | 融冰 | 可执行 |
| R08 | `area_tick` / `entered_area` | `cold_source/cold_zone` → living | slowed | 可执行 |
| R09 | `force_applied` | `wind_source` → heat/flammable | 冲量 + 热传递 | 可执行 |
| R10 | `collision` / `melee_hit` / `projectile_hit` | impact/wind/rolling → burning | 熄火 | 可执行 |
| R11 | `collision` / `force_applied` | wind/repulsion/impact/rolling → pushable | 冲量 + 伤害 | 可执行（含球-球） |
| R12 | `payload_release` | `oil_source` | 油面覆盖 | 可执行 |
| R13 | `contact_tick` | ice/oil → player/living/rolling | 摩擦/减速 | 可执行（物品滚动） |
| R14 | `element_tick` / `melee_hit` / `projectile_hit` | impact/heat → detonatable、not triggered/broken | armed/引爆 | 可执行 |
| R15 | `collision` / `landed` | impact/rolling → armed detonatable | activate | 可执行 |
| R16 | `state_changed` | explosive → damageable/flammable/pushable/detonatable | 范围伤害 + 冲量 | 可执行 |
| R17 | `area_tick` | `attraction_source` → magnetic_response > 0 | 吸引冲量 | 可执行（含放置首吸） |
| R18 | `collision` / `near_center` | `attraction_source` → magnetic_response > 0、not locked | locked | 可执行（只锁定） |
| R19 | `collision` | spring → springable | launch | 可执行 |
| R20 | `landed` | motion airborne | 落地冲量 | 可执行 |
| R21 | `collision` / `timer_expired` | `repulsion_source` | 径向冲量 | 可执行 |
| R22 | `projectile_hit` / `tether_tick` | `tether_source` | 拉拽锚点/轻物 | 可执行 |
| R23 | `fire` / `load` | launcher → launchable | 发射载荷 | 可执行（占位） |
| R24 | `melee_hit` / `projectile_hit` | impact_source → rotatable | 改变朝向 | 可执行 |
| R25 | `enemy_death` | once_per_run | `tbd` | **延期待做** |
| R26 | `consume` | `form_source` → player | transformed | 可执行（仅标记） |
| R27 | `melee_hit` / `projectile_hit` | weapon → damageable | 伤害 + 冲量 | 可执行 |
| R28 | `collision` / `element_tick` | heat source/carrier → heat_carrier | 表面热 | 可执行（物品-对象） |
| R29 | `area_tick` | `steam_source` → damageable | 蒸汽伤害 + scalded | 可执行（占位） |

**五种使用模式**

| 模式 | 道具 | 场景行为 |
|---|---|---|
| `throw` | 火/冰/水/油/风瓶、球 | 投出，撞墙/进水/射程结束释放或停住；球滚动/弹簧/落地；球-球走 R11 |
| `place` | 炸弹 | 放置在脚前，armed；命中/热源触发 R14/R15/R16 |
| `attract` | 磁铁 | 放置当帧 3x 首吸 R17，之后每 500ms 吸引；R18 近心锁定 |
| `tether` | 抓钩 | 命中锚点拉玩家；轻物给冲量 |
| `consume` | 黄桃 | R26 transformed；不改形态/攻击 |

- 发射器为 `place` + `E` 装填 + 右键转向/发射；R23。
- 弹簧菇投出/命中弹簧对象走 R19；球落地走 R20。

---

## 三、第 9 节实现与验收记录（2026-11-23）

### 3.1 范围与预批准

- 用户第 9 节：一次完成整个交互系统，不再把 10b 或批次当验收点；先做覆盖审计，再连续实现可做项，遇到真正不理解的地方集中问；未阻塞部分继续做；最后一次性发完整结果。
- 覆盖审计通过，硬约束：R23 的 E 装载/右键转向发射、R18 不自动拾取、R26 只 transformed 不改攻击、R05/R29 蒸汽数值，接受为 D24/D25 + P 的工程占位；R25 延期，不砍掉；其余可做/占位可做项连续实现；最终一次性发完整 diff、覆盖矩阵、测试结果和未解决/占位清单；不声称“交互系统完全完成”。
- 不扩大范围：Boss 本体、正式第一层教程/补给/遭遇、第二层、真实地图/素材/音频、完整流体/绳索/3D 物理、浏览器存档、多人、第三层均不做。

### 3.2 数据与规则

- `RULE_RUNTIME_SPECS` 扩展 R03–R18、R21–R24、R26–R29，共 28 条可执行；R25 保持 `tbd`。
- 新增/使用效果：`release_payload`、`destroy`、`change_state`、`change_attribute`、`apply_status`、`apply_impulse`、`damage`、`extinguish`、`consume_water_and_heat`、`spawn_area`、`activate`、`launch`；计算器全部走 `calculators.ts`。
- 选择器使用 tags/capabilities/attributes/states/not_states；无 `itemId` 分支；`normal` 仍派生，`charred` 仍运行时标记，`states.json` 16 条不变。
- `rules.json` 与 `tests/fixtures/rulesMatrix.generated.ts` 由 `data:build` 确定性重生成；设计出处文本与 `certainty` 保留；R25 refs 含 D10/D25/P10。

### 3.3 纯逻辑与场景

- `calculators.ts`：蒸汽、油、风、爆炸、磁铁、抓钩、发射、状态时长等 D25 占位；`payloadBudget` / `igniteCheck` / `freezeBudget` / `meltBudget` / `springLaunch` / `landingImpulse` / `rollingStep` / `oilSpread` / `slowFactor` / `windHeatTransfer` / `collisionDamage` / `blastFalloff` / `blastDamage` / `attractForce` / `captureResolve` / `tetherResolve` / `launchVelocity` / `attackRotation` / `surfaceHeatTransfer` / `steamDamage` / `consumedSteamBudget`。
- `surfaceGrid.ts`：冰层 + 油层；`frictionAt` 优先冰，其次油，最后静态地形；油/冰过期清理。
- `world.ts`：对象状态（温度/燃料/湿度/油量/表面热/燃烧/冻结/焦化/状态集合）、蒸汽云、角色规则效果、`releasePayload`、`steamTick`、`blastAt`、`attractTick`（支持 `forceScale`）、`repulsionAt`、`tetherTo`、`springLaunchEntities`、`resolveLanding`、`applyContact`、元素/运动 tick。
- `GameScene`：
  - 道具运行时统一 `ItemRuntime`：placed/armed/triggered/captured/height/gravity/groundY/origin/direction/range/angle/loadedItemId/surfaceHeat。
  - 右键按 `use.mode` 分派；`throw` 消耗可消耗品；`place`/`attract` 放置；`tether` 找锚点/轻物；`consume` 触发 R26。
  - E 在 52px 内装填快捷格 `launchable` 道具；右键对最近发射器转向，已装填则发射。
  - 道具-对象接触 300ms 门控，调用 `world.applyContact(...,'collision')`；道具-目标走 R11；武器/近战/投射物走 R27；炸弹走 R14/R15/R16；磁铁 R17/R18；斥力球 R21；抓钩 R22；旋转 R24；蒸汽 R29。
  - 球-球：`tryItemCollision` 对非 fragile 来源、所有非捕获道具做 R11 检测；对冷却 120ms；动量传递 0.5；目标施加冲量、来源反冲；跳过 R21 以免重复。
  - 磁铁：`updateMagnet` 放置当帧 `immediate` + 3x 首吸，之后每 500ms；R18 近心锁定。
  - 状态：玩家/敌人 frozen/slowed/scalded/knockback；蒸汽云、油面、冰面绘制；registry 快照补齐。
- 重开：`RunState.reset()` + UIScene `scene.stop(GameScene)` + `scene.launch(GameScene)`；重开后 HP/库存/时间/训练靶/3 敌/投射物/沙盒对象/冰/油/蒸汽/放置道具/transformed 全部复位；新增碰撞/磁铁门控与 `lastItemCollision` 同步复位。

### 3.4 单测

- `tests/interaction.test.ts` 26 条：选择器（含 `not_states`）、rules.json 匹配、R19 方向、R20 airborne、火链/水链/蒸汽 R29、冰链/融冰/过期/玩家格保护、油面/摩擦、风 R09、爆炸 R16、磁铁 R17/首吸倍率、抓钩 R22、黄桃 R26、发射器 R23、球-球 R11、弹簧参数/伪高度/滚动、28 条可执行/R25 延期。
- `tests/dataContract.test.ts` 22 条：25 JSON 契约、29 条规则快照、28 条可执行 + R25 tbd、R01/R02/R19/R20 精确映射、T01–T31 未运行、关卡 D11/D23。
- 全量：**18 文件 / 257 条**全绿（10b 为 249 条，v6.9 为 256 条）。

### 3.5 全量结果

- `npx tsc --noEmit`：零错误。
- `npm test`：18 文件 / 257 条全绿。
- `npm run build`：成功，`dist/assets/index-C2w2z6sL.js`。
- `npm run build:subpath`：Git Bash / cmd / PowerShell 三壳成功；产物 `/demo/assets/index-DKGjIk-t.js`，`dist/index.html` 引用 `/demo/assets/index-DKGjIk-t.js`。
- `npm run validate:data`：0 error / 100 warning（无 PNG）。
- `npm run validate:data:strict`：100 error / exit 1（无 PNG，预期）。
- `npm run validate:assets`：100 条目 / 0 存在 / 100 问题 / exit 0（无 PNG，预期）。
- 无 PNG 入库，未改受保护设计文档。

### 3.6 浏览器验收（dev `?debug=1`，CDP）

- 调试补给：13 类道具全部发放；`scene.debugSupply.enabled=true`。
- 火/水/蒸汽：火瓶点燃藤蔓（`igniteTargets` 含 `flammable_vine`，burning=true）；水瓶熄灭并生成 1 朵蒸汽云；玩家在蒸汽中 HP 100→86、`lastSteam` 为 `r29_steam_damage` / R29、`playerStatus.scalded=true`。
- 冰：冰瓶冻结 9 格，`scene.surfaceIce.count=9`。
- 油：油瓶覆盖 13 格，`scene.surfaceOil.count=13`，油面摩擦降低；油浸对象可见。
- 炸弹：右键放置 `armed=true`；手枪命中后 `lastBlast.kind='bomb'`、`ruleIds=['r16_blast_area']` / R16。
- 磁铁：R17 `r17_attract_responsive` 首次吸引球；随后 R18 锁定，球 `captured=true` 停在磁铁处。
- 抓钩：R22 `r22_tether_pull` 命中 `grapple_anchor`；玩家从 x=168 被拉到 x=248。
- 发射器：E 装填后 `loadedItemId='bomb'`；右键后 `lastLauncher.action='fire'`、`ruleIds=['r23_launch_payload']` / R23、`firedItem='bomb'`。
- 黄桃：右键食用后 `lastUse.mode='consume'`、`transformed=true`；左键攻击伤害与食用前同为 8。
- 回归：WASD 右移 40→90；手枪攻击 8 伤害并产生投射物；死亡后 R 重开，HP 100、出生 `(2,2)`、库存清空、三敌满血、藤蔓/冰/油/道具/transformed 复位、GameScene/UIScene 均存活；零运行时错误。

### 3.7 v6.10 补充浏览器验收（dev `?debug=1`，CDP）

- 球-球：第一颗保龄球滚停后 speed=0；玩家移到其左侧再投第二颗，命中后 `lastItemCollision` 为 `r11_impulse_and_collision` / R11，`relativeSpeed≈156.2`、`impulse≈312.4`、`damage≈31.2`，目标球 speed≈58.7，来源球 speed≈86.3。
- 磁铁首吸：静止球 speed=0；右键放置磁铁后 `lastAttract` 与 `lastUse` 同一时间戳（当帧结算），`ruleIds=['r17_attract_responsive']` / R17，affected 含球，球 speed 0→103，未捕获。
- 零运行时错误；斥力球触发路径未改。

### 3.8 占位与未解决（D25 / D26）

- R25：延期待做，归第一层正式内容；不是砍掉。
- R23：E 装载立即消耗库存、无取消/回滚；右键转向/发射为占位。
- R18：不自动拾取；捕获只锁定/停住。
- R26：只置 transformed，不改形态/攻击。
- R05/R29：蒸汽数值为工程占位。
- R13：玩家/敌人移动摩擦未建模；只影响物品滚动。
- R09：风为爆发点径向近似；R12：油不直接改变玩家/敌人移动。
- R10/R28：只覆盖物品-对象接触；玩家/敌人作为热载体未建模。
- R11 球-球：只结算冲量/记录伤害，道具无耐久不扣血；碎裂物不因被球撞而破碎；R21 不重复结算。
- 磁铁放置首吸 3x、球-球对冷却 120ms/传递 0.5 均为工程占位。
- 道具拾取/回收未实现；放置物持续存在。
- 不声称“交互系统完全完成”。

### 3.9 交付门

- 发完整 diff（含未跟踪文件）+ 覆盖矩阵 + 测试结果 + 未解决/占位清单给用户；用户明确确认后，只做一个提交。
- 建议提交信息：`feat: 交互系统接入 rules.json`。
- 提交范围：本步代码/测试/文档；排除 `temp/`、`dist/`、PNG、受保护设计文档、`docs/给qoder的建议.md`。
- 不连续提交；确认前不开始 Boss、第一层闭环或第二层。

---

## 四、下一步（第 9 节确认后）

1. R25 延期待做：放到第一层正式内容步骤，按 P10 设计确认后补。
2. Boss 与第一层闭环：在交互系统稳定后做；唯一怪/换层快照按设计待定项逐项确认。
3. 道具拾取/回收、弹药/换弹（P08）、道具正式使用、真实 `cave`/`ocean` 地图；objects 完整路径表等用户/策划提供。
4. 发光甲虫俯冲、史莱姆正式行为（P17）、蠕虫钻地等正式敌人特技在对应设计确认后补。
5. 蒸汽/风/油/表面热/磁铁首吸/球-球碰撞等占位数值待 P11/P12/P13/P17 确认后替换；不静默拍板。
6. audio/fonts 真实加载在对应素材交付后补。

---

## 五、工程约定与常用校验

### 5.1 代码约定

- 严格 TypeScript（`noUncheckedIndexedAccess`、`noImplicitOverride`、`noUnusedLocals`）；`exactOptionalPropertyTypes` 关闭。
- 纯规划/查询模块不依赖 Phaser，保持 Node 单测可跑；Phaser 类型用 `import type`。
- JSON 在模块边界用 `unknown` + 类型断言；形状由 `validate:data` 守护，运行时不复制整套校验。
- 占位纹理只在内存生成、不得产生额外素材请求；真实素材仅按 manifest + assets JSON `path` 加载，失败回退占位。
- 玩家 origin 取素材 JSON 的 `anchor`；spritesheet 用 `frame_size` + `sheet` 的 `frame_count` / `margin_px` / `spacing_px`。
- Arcade 只负责 XY 速度与碰撞，不重复积分位置；伪高度只用 `height.ts` 的固定步长。
- `InventoryState` 等库存逻辑不依赖 Phaser；UI 只读 `RunState.inventory` 并调用命令，不直接改内部数组；库存 revision 只用于 UI 同步。
- `Damageable` / `PlayerHealth` 不依赖 Phaser；UI 只读 `RunState.health`；死亡重开用 `RunState.reset()`，不重建实例。
- `CombatTarget` 统一目标受伤/死亡/显隐/复活；训练靶与 3 个敌人共用。
- `src/systems/interaction/**` 不依赖 Phaser；规则选择只能用 tags/capabilities/attributes/states/not_states/events/calculators/effects，不按 `itemId` 分支。
- 运行时只读 `rules.json` 的已映射规则；10a 的 `runtimeRecipes.ts` 已删除，不得恢复第二套规则逻辑。
- 深水按「静态 blocker 阻挡、运行时冰覆盖通行」处理；静态 `terrain.json` / `TerrainGrid` 的 walkable/collides 不改。
- 验收钩子只在 DEV 或精确 `?debug=1` 下暴露 `__GAME__/__RUN_STATE__`，只读、不提供修改接口，不参与游戏逻辑；调试补给同开关。
- 重开从 UIScene 用 `scene.stop(GameScene)` + `scene.launch(GameScene)`；`ScenePlugin.start` 会关闭调用方 UIScene。
- 球-球碰撞只走 R11；不另写按道具名的碰撞逻辑；对冷却/传递系数集中在 `GameScene` 常量并挂 D26。

### 5.2 常用命令

```bash
npx tsc --noEmit
npm test
npm run assets:manifest       # public/assets → src/assets/publicAssets.generated.json
npm run build
npm run build:subpath
npm run preview:subpath       # http://localhost:4173/demo/（端口占用时自动顺延）
npm run validate:data          # 0 error / 100 warning（无 PNG）
npm run validate:data:strict   # 100 error / exit 1（无 PNG，预期）
npm run validate:assets        # 无 PNG 时如实报 0 项、exit 0
```

- `dev` / `build` / `build:subpath` 自动重生成 manifest；`test` / `typecheck` 使用已提交版本。
- 三壳构建（Git Bash / cmd / PowerShell）都必须成功，且 `dist/index.html` 引用 `/demo/assets/...`。
- `public/assets/` 当前只有目录与 `.gitkeep`；无真实 PNG，零素材请求。

---

## 六、D 项登记（当前实际使用）

| 编号 | 含义 | 涉及产物 |
|---|---|---|
| D01 | 「可作抓钩固定端」字段落为 `capabilities.grapple_anchor` | 已定案，不再是待定项 |
| D02 | 敌人/Boss/特效/地形/对象素材先按单帧 `image` 登记，动画/排布待定 | 多个 assets 条目 |
| D07 | 场景保留物库存 `recoverable`，与消耗品库存区分 | `gameplay/items.json` |
| D08 | 工程数值占位（hp/speed/伤害/碰撞等），非设计表数值 | player/enemies/bosses/objects/terrain |
| D09 | objects 路径为 suggested，完整路径表待一次性批 | object assets + definitions |
| D10 | 29 条规则骨架来源；第 9 节后仅 R25 保留 tbd（延期待做），其余 28 条已映射并由运行时读取 | `interaction/rules.json` |
| D11 | `cave_test` 为工程占位布局；真实 cave/ocean 待提供 | cave/map_config |
| D12 | 状态通道口径扩展：xlsx `feedback/status` 归一到 `feedback`，channel 固定九值 | states/attributes 校验 |
| D13 | 占位 spritesheet 按 `frame_count` 单行切格；素材 JSON 无行数信息（已接受） | texturePlan/placeholder |
| D14 | `?debug=1` 精确匹配的只读验收钩子：生产预览暴露 `__GAME__/__RUN_STATE__`，不提供修改接口 | main.ts |
| D15 | 后台恢复显式重置 Phaser 时间基准：`main.ts` 在自定义 `wake()` 前调用 `loop.resetDelta()` | main.ts |
| D16 | 地形静态碰撞体按 `!grid.isWalkable` 生成；step 10a 沙盒按「深水阻挡、结冰后通行」落地，静态 terrain 不改，冰覆盖仅运行时；`collides=false` 差异留待正式水系确认 | SpriteFactory/GameScene/SurfaceGrid |
| D17 | step 6 初始持有/数量/武器归属为调试占位：`fire_bottle` + `bowling_ball` 各 1；`pistol` + `knife` 调试持有；快捷格初始为空；挂 P02 / P08 | InventoryState/默认 loadout |
| D18 | step 6 UI 程序化 Graphics/Text，不建 `assets/ui.json`；Tab 只暂停 GameScene、UIScene 保持活动；暂停清零 body 速度 | UIScene/GameScene/PlayerController/main.ts |
| D19 | 鼠标滚轮技术输入：关闭背包循环快捷格、打开滚动列表；canvas 非被动监听 + `preventDefault`，阈值 80、单事件最多一步 | UIScene/操作说明 |
| D20 | step 7 训练靶与攻击工程占位：靶只在 `cave_test`、固定 `(6,3)` 脚点 `(104,56)`、HP 20、白闪 80ms、2000ms 重置；近战半角 60°；按武器计时；挂 P12 | GameScene/attack.ts |
| D21 | step 8 玩家生命/受击/死亡重开工程占位：玩家 HP 100 读 `player.json`（P12）；接触伤害 10、无敌帧 800ms、受击闪白 80ms；死亡遮罩、R/Enter 与 HP 条位置为工程选择 | RunState/health.ts/CombatTarget.ts/GameScene/UIScene |
| D22 | step 9 三敌人基础 AI 工程占位：`glow_beetle` / `green_slime` / `burrowing_worm` 的 HP 20、速度 40、接触伤害 10、索敌 240px、接触间隔 800ms；点位 `(12,6)` / `(10,12)` / `(5,10)`；无俯冲/跳跃/钻地，不写入 `levels/cave.json`；挂 P12/P17 | enemyRoster.ts/GameScene |
| D23 | step 10a 交互沙盒工程占位：藤蔓 `anchored/flammability/fuel`、弹簧 4 参数、`cave_test` 池 `45..47 × 6..8`、`INTERACTION_PLACEHOLDERS`、调试补给、投掷工程常量、`recoverable` 球不拾取；挂 P11/P12/P17 | buildFromDesign.ts/interaction/**/GameScene/InventoryState |
| D24 | step 10b 规则运行时映射工程占位：R01/R02/R19/R20 的 selectors/effects/dedup/limits；新增 `release_payload` 与 `not_states`；R01 只识别 heat/cold、`landed` 未接释放、火瓶 `fuel` 未使用；R02 走 `collision`；R19 保留水平运动、R20 有符号垂直速度；D25 已扩展至 28 条；挂 D10/D23/P11/P12/P17 | buildFromDesign.ts/interaction/{ruleEngine,world,selector}.ts/types/interaction.ts/validate.ts/GameScene/rules.json |
| D25 | 第 9 节交互系统工程占位：R03–R18、R21–R24、R26–R29 的规则映射；蒸汽/油/风/爆炸/磁铁/抓钩/状态时长等 `INTERACTION_PLACEHOLDERS`；R23 无取消/回滚、R18 不自动拾取、R26 只 transformed、R05/R29 蒸汽数值；R13 玩家/敌人移动摩擦、R09 风向、R12 油对角色移动、R10/R28 玩家/敌人热载体未建模；道具拾取/回收未实现；挂 P01/P05/P06/P07/P10/P11/P12/P13/P17 | buildFromDesign.ts/interaction/**/GameScene/UIScene/rules.json |
| D26 | 第 9 节补充工程占位：球-球碰撞半径 12px、对冷却 120ms、动量传递 0.5；只对非 fragile 来源生效；R11 对道具只结算冲量/记录伤害，道具无耐久不扣血，碎裂物不因被撞而破碎；斥力球来源不走该路径以免重复 R21；磁铁放置当帧首吸 3x，随后仍 500ms 周期吸附；`attractForce` 改为不预先除质量，由应用层统一按目标质量换算；斥力球触发路径未改；挂 P11/P12/P13/P17 | calculators.ts/world.ts/GameScene.ts |

说明：D03–D06 当前没有引用，未分配；D13/D14 为 step 2 新增；D15/D16 为 step 5 新增，D16 在 step 10a 按沙盒口径落地；D17/D18/D19 为 step 6 新增；D20 为 step 7 新增；D21 为 step 8 新增；D22 为 step 9 新增；D23 为 step 10a 新增；D24 为 step 10b 新增；D25 为第 9 节新增；D26 为 v6.10 补充新增。以上均为工程占位/实现选择，不是设计定案；后续新增临时项从 D27 起。

---

## 七、未做 / 不创建

- 不创建任何占位/伪造 PNG；无真实素材时 `public/assets/` 只有目录与 `.gitkeep`。
- 不生成 `ui.json`；不生成/不重导出 `交互规则表.xlsx`；不新增 `xlsx` 依赖。
- 未实现 dump 行数/哈希防漂移测试：当前以入库规则字段快照 + 25 JSON 契约测试防止手工漂移；`npm test` 不依赖 gitignored 的 `temp/`。
- 未做：R25（延期待做）、Boss、第一层闭环、第二层、道具拾取/回收、弹药/换弹、真实 `cave`/`ocean` 布局、audio/fonts。
- 第 9 节仍为占位或未建模：R23 装载无取消/回滚、R18 不自动拾取、R26 只置 transformed、R05/R29 蒸汽数值、R13 玩家/敌人移动摩擦、R09 风向、R12 油对角色移动、R10/R28 玩家/敌人热载体、R11 道具伤害不扣血、磁铁首吸/球-球参数；不声称“交互系统完全完成”。
- 训练靶（D20）保留；不属于正式敌人，也不写入 `levels/cave.json`。
- 10b/第 9 节/v6.10 的浏览器验收为 dev 通道；生产子路径构建与 `/demo/` 引用已校验，本轮未重新做生产子路径浏览器冒烟。
- 尚未提交；等用户确认后只做一次提交。