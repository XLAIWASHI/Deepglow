# Qoder 准备去做（计划记录 · v6.7）

> 本文件是计划的唯一书面记录，放在 `docs/` 目录；**以后每次更新计划，都整体覆盖本文件**（用户 2026-11-20 指示，目录调整后改放 `docs/`）。根目录旧 `qoder准备去做.md` 不再写入。
> 内部计划文件：`C:\Users\XLAIWASHI\.qoder-cn\plans\snowy-lagoon-owl.md`（只是执行摘要；**计划口径以本文件为准**，两者冲突时按本文件执行）。
> 硬约束：不改 `docs/设计大纲.md`、`docs/交互系统设计.md`、`docs/ASSET_CONFIG_SCHEMA.md`、`docs/ASSET_GUIDELINES.md`、`docs/物品列表.md`、`docs/文档修订记录.md`、`docs/实施计划审查意见.md`、`docs/素材清单详细描述.md`、`docs/物品清单.xlsx`、`参考图/参考图规则.md`；所有偏差只写 `实现差异清单.md`。图片不是我的工作。`docs/物品清单.xlsx` 是唯一设计源；不生成/不重导出 `交互规则表.xlsx`。

> **v6.7（2026-11-23）变更摘要**：
> 1. step 9 已按 `feat: 第一层 3 个普通敌人与基础 AI` 提交 `f822140`（8 文件，+441/−145）；不含 `docs/给qoder的建议.md`；提交后工作树只剩本轮 10a 改动。
> 2. step 10 按用户要求拆为 10a/10b，并加两条硬约束：10a 的 runtime recipe 只能用 tags/capabilities/attributes/states/events/calculators/effects 选择，禁止按 `itemId` 分支；10a 不得声称 `rules.json` 已完成，`rules.json` 继续 `tbd`，10b 必须把配方映射回 JSON 规则，不能形成永久第二套逻辑。
> 3. 10a 范围固定为三条浏览器可验证链：火瓶点燃可燃藤蔓并烧焦；冰瓶冻结沙盒深水、玩家可走上冰面，火瓶可融冰；球命中弹簧触发 R19 伪高度弹射与落地。左键攻击、右键投掷当前快捷格道具。
> 4. 数据契约新增可选 `payload`（16 个结构化键）与机关 `component_params`（当前 4 个弹簧键），只从 xlsx 结构化列「元素与能力#使用释放载荷_建议」解析；`form_override` 忽略，未知 token 报错，禁止解析 notes/散文；生成器、类型、校验与测试同步更新。
> 5. 生成器集中写入 D23 占位：可燃藤蔓 `anchored/flammability/fuel`、弹簧组件参数、`cave_test` 深水池 `45..47 × 6..8`；不手改 JSON，静态地形与 `TerrainGrid` 的 walkable/collides 口径不变。
> 6. 新增纯逻辑 `src/systems/interaction/**` 与 5 条运行时配方（R01/R02/R19/R20）；D16 沙盒按「深水阻挡、结冰后通行」：`SurfaceGrid` 仅在内存维护 9 格冰覆盖，逐格启停 blocker body，融化/到期恢复。
> 7. 调试补给只在 DEV 或精确 `?debug=1` 发放 `fire_bottle ×3 + ice_bottle ×3`；默认库存/正式关卡/最终数值不变。`InventoryState` 增加 revision/consumeOne/grantItem，UI 随 revision 刷新，投掷消耗即时反映。
> 8. 单测 **18 文件 / 245 条**全绿；`tsc` 零错误；`npm run build` 成功（`index-Dop9DL2t.js`）；三壳 `build:subpath` 成功（`/demo/assets/index-D0ZIae49.js`）；`validate:data` 0 error / 100 warning；`validate:assets` 100 条目 / 0 存在 / exit 0。
> 9. 浏览器在 dev 与生产 `/demo/?debug=1` 均验证三条链：火链 `heat_payload_burst` + 点燃 + 4s 烧焦；弹簧链 R19 高度 30px 后落地；冰链冻结 9 格、玩家走上冰面、火瓶融掉 5 格并恢复对应 blocker；`/demo/?debug=0` 钩子隐藏，无 404/运行时错误、零素材请求。
> 10. 交付门：完整 diff（含未跟踪）+ 全量结果经用户确认后，只做一次 `feat: 属性交互沙盒三条链`；确认前不开始 10b、Boss 或第一层闭环。

> **v6.6（2026-11-22）变更摘要**：
> 1. step 8 已提交 `f507449`；step 9 固定 3 个正式敌人替换调试史莱姆，只做出生、索敌/追击、接触伤害、受击、死亡。
> 2. 新增纯逻辑 `src/systems/combat/enemyRoster.ts`，D22 集中占位：三敌 HP 20 / 速度 40 / 接触伤害 10 / 索敌 240px / 接触间隔 800ms；点位 `(12,6)` / `(10,12)` / `(5,10)`；只在 `cave_test` 生成，不写入 `levels/cave.json`。
> 3. 接触伤害先过每敌 `ContactAttackGate`，再由玩家 800ms 无敌帧最终门控；训练靶保留，与三敌共用 `CombatTarget`。
> 4. 重开沿用 `RunState.reset()` + `scene.stop/launch`；registry 用 `scene.enemies` 替代 `scene.slime`。
> 5. 17 文件 / 221 条单测、build / 三壳 build:subpath、数据与素材校验、dev（Enter 与 R）与生产子路径浏览器均通过；用户确认后提交 `f822140`。

> **更早版本（摘要）**：
> - v6.5：step 7 提交 `d2aa3b4`；step 8 玩家生命/受击/死亡重开 + 调试史莱姆，占位 D21；16 文件 / 213 条。
> - v6.4：step 6 提交 `0601a6e`；step 7 手枪/刀 + 训练靶，占位 D20；15 文件 / 205 条。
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
- 玩家生命/受击/死亡重开：`f507449`（13 文件，+1087/−801；HP 条最终位于右上角）。
- 第一层 3 个普通敌人与基础 AI：`f822140`（8 文件，+441/−145；D22）。

**工作树（step 10a，待确认提交）**

- 数据契约：`payload` / `component_params`；`items.json` / `objects.json` / `cave.json` 由 `data:build` 确定性重生成。
- 纯逻辑交互核心：`src/systems/interaction/{selector,calculators,height,surfaceGrid,runtimeRecipes,world}.ts`。
- 场景与 UI：右键投掷、沙盒藤蔓/弹簧、深水/冰覆盖/燃烧视觉、弹簧伪高度、调试补给、库存 revision。
- 测试：`tests/interaction.test.ts` 15 条；库存补 3 条；全量 18 文件 / 245 条。
- 文档：本文件 v6.7、`AGENTS.md`、`README.md`、`实现差异清单.md`（D16 落地口径 + D23 + §5.14）。
- 不提交：`docs/给qoder的建议.md`（用户文件，工作树中的修改不纳入本步）。

**当前基线**

- 场景为 64×36 占位 `cave_test` 洞穴（1024×576，相机不滚动）；玩家脚点出生 `(40,40)`；WASD 八向、Arcade 墙体碰撞、idle/run。
- 六快捷格 + 列表背包 + 手动替换 + Q 切换手枪/刀 + 滚轮选格/滚列表；Tab 暂停 GameScene 保持 UIScene。
- 左键攻击：手枪 8 伤害 / 400ms / 240px / 480 弹速；刀 10 伤害 / 350ms / 24px + 60° 半角；右键投掷当前快捷格道具。
- 玩家 HP 100、接触伤害 10、受击闪白 80ms、无敌帧 800ms；死亡暂停 + 失败遮罩，R/Enter 重开。
- 三敌 `glow_beetle` / `green_slime` / `burrowing_worm` 按 D22 在 `cave_test` 生成并追击/接触扣血；训练靶保留。
- step 10a 沙盒：`flammable_vine (4,4)`、`spring (8,4)`、深水池 `45..47 × 6..8`；火/冰瓶与球可投掷；调试补给只在 DEV/`?debug=1`。
- 未实装：`rules.json` 实体规则（`effects/selectors/limits/dedup` 仍是 D10 `tbd` 骨架，未接入运行时）、Boss、第一层闭环、正式敌人特技/掉落、第二层、道具使用/拾取回收、弹药/换弹、真实地图、音效。

---

## 二、step 10a 实现与验收记录（2026-11-23）

### 2.1 范围与硬约束

- 用户批准 10a/10b 拆分，硬约束：
  1. 10a 的 runtime recipe 只能用 tags/capabilities/attributes/states/events/calculators/effects 选择，禁止按 `itemId` 分支；
  2. 10a 不得声称 `rules.json` 已完成，`rules.json` 继续 `tbd`，10b 必须把 recipe 映射回 JSON 规则，不能形成永久第二套逻辑。
- 三条可验收链：火瓶点燃可燃藤蔓并烧焦；冰瓶冻结深水、玩家可走上冰面、火瓶可融冰；球命中弹簧触发 R19 弹射与落地。
- 明确不做：属性抗性、湿润状态、其它对象交互、道具拾取/回收、正式物理、Boss、第二层、真实地图、音效。

### 2.2 数据契约与生成物

- `ItemPayload` 16 键：`heat / fuel / cold / water_dose / oil_dose / impulse / blast_impulse / spring_impulse / tether_force / radial_impulse / launch_speed / surface_heat_max / radius_px / length_px / duration_ms / attraction`。
- `ComponentParams` 4 键：`spring_impulse / vertical_velocity / gravity / retrigger_ms`；当前只登记弹簧。
- 解析规则：只读「元素与能力#使用释放载荷_建议」；`form_override` 忽略；`radius/length` 必须带 `px`；`life` 接受 `s/ms` 并归一为 `duration_ms`；未知字段/重复字段/错误单位均报 error；notes/散文不解析。
- 生成物实测：`fire_bottle {heat:70, fuel:40, radius_px:32}`；`ice_bottle {cold:80, radius_px:48}`；`bowling_ball {surface_heat_max:100}`；`spring_shroom {spring_impulse:420}`。
- 生成器占位（D23，不手改 JSON）：`flammable_vine anchored=true / flammability=0.6 / fuel=6`；`spring component_params {spring_impulse:420, vertical_velocity:120, gravity:240, retrigger_ms:500}`；`cave_test` 池 `45..47 × 6..8`（`~: deep_water`）。
- `tbd_refs`：藤蔓/弹簧/水池均显式含 `D23`；藤蔓/弹簧仍含 `D09/P11/P12`，不当作设计定案。

### 2.3 纯逻辑交互核心

- `selector.ts`：按 `all_tags / none_tags / any_tags / all_capabilities / attributes / states` 组合匹配。
- `calculators.ts`：`netHeatBudget`、`igniteCheck`、`freezeBudget`、`meltBudget`、`payloadBudget`、`springLaunch`、`landingImpulse`、`effectiveImpulse`、`frictionMultiplier`、`rollingStep`；D23 占位集中在 `INTERACTION_PLACEHOLDERS`。
- `height.ts`：固定步长匀加速积分；`heightAtRest()`、`launchHeight()`、`stepHeight()`，仅伪高度，不改 Arcade 的 XY 积分。
- `surfaceGrid.ts`：运行时冰覆盖（9 格以内），`freezeInRadius / meltInRadius / expire / isWalkable / frictionAt / iceAt`；支持玩家所在格保护。
- `runtimeRecipes.ts`：5 条临时配方，全部按标签/能力/属性/状态/事件选择：
  - `heat_payload_burst`（R01）`bottle+fragile+heat_source` → `spawn_area flame` + `destroy`；
  - `cold_payload_burst`（R01）`bottle+fragile+cold_source` → `spawn_area cold_zone` + `destroy`；
  - `ignite_flammable`（R02）`heat_source` → `flammable` + 属性/状态 → `change_state burning`；
  - `spring_contact_launch`（R19）`springable` + `spring` → `launch`；
  - `rolling_landing_impulse`（R20）`rolling_object` → `apply_impulse`。
- `world.ts`：`InteractionWorld` 管理对象放置/状态、`releasePayload`、`tick`（燃烧/烧焦/冰到期）、`springLaunchFor`；不依赖 Phaser。

### 2.4 GameScene / UIScene 接线

- 投掷：右键读当前快捷格；`use.mode === 'throw'` 才可投；速度/射程读 `use.speed / use.range_px`（火/冰 220/160，球 200/240）；工程常量仅 250ms 冷却、12px 命中半径、-8px 出生偏移；Tab 打开/暂停/死亡时不投。
- 命中：瓶子撞墙、进入深水、射程结束即爆开并释放载荷；球撞墙/未冻结深水停住；球与藤蔓/弹簧用线段距离检测，避免高速穿透。
- 冰：`SurfaceGrid` 9 格覆盖；`applySurfaceChanges` 按格启用/禁用 `StaticBody`；冰面绘制半透明覆盖层；融化/到期恢复 blocker；静态地形不改（D16）。
- 燃烧：`burning` 派生；温度 70、燃料 1.5/s、4000ms 上限；`charred` 仅运行时标记，不新增状态 ID；燃烧/烧焦用 tint 与火圈表现。
- 弹簧：桥接 `spring_shroom.spring_impulse=420`，`springLaunch` → `verticalVelocity 120 / gravity 240 / retriggerMs 500`；触发后清零 XY、设置伪高度；落地施加 R20 冲量并按摩擦衰减；`ContactAttackGate` 500ms 防重触发。
- 调试补给：`isDebugEnabled()`（DEV 或精确 `?debug=1`）发放 `fire_bottle ×3 + ice_bottle ×3`；registry `scene.debugSupply`；默认库存不变。
- 库存：`revision / consumeOne / grantItem`；投掷消耗后 UIScene 通过 revision 刷新 HUD 与背包；不直接改内部数组。
- registry（新增）：`scene.lastThrow / lastPayload / lastSpringLaunch / springLaunches / sandboxObjects / surfaceIce / waterBlockersDisabled / throwables / debugSupply`；保留 `scene.enemies / trainingTarget / playerHealth / status / projectiles / lastAttack`。
- 操作提示更新为：「Tab 背包  Q 切换武器  1-6/滚轮 选格  左键攻击  右键投掷道具」。

### 2.5 单测

- 新增 `tests/interaction.test.ts` 15 条：选择器组合；五条配方唯一/按能力选择；火瓶点燃/湿度压制/烧焦；冰瓶冻结/融冰/到期/玩家格保护；弹簧参数与 R19 桥接；伪高度定点/落地；滚动摩擦与冰面乘数；载荷预算。
- `tests/inventoryState.test.ts` 补 3 条：`consumeOne` 扣减/移除并清槽；`grantItem` 累加/拒绝非正数；revision 只在真实变更时增加。
- `tests/xlsxMap.test.ts` 补载荷解析（字段/单位/未知 token/重复/`form_override`）；`tests/dataContract.test.ts` 补载荷与组件参数/藤蔓/弹簧/水池契约。
- 全量：**18 文件 / 245 条**全绿（step 9 为 17 文件 / 221 条）。

### 2.6 全量结果

- `npx tsc --noEmit`：零错误。
- `npm test`：18 文件 / 245 条全绿。
- `npm run build`：成功，`dist/assets/index-Dop9DL2t.js`。
- `npm run build:subpath`：Git Bash / cmd / PowerShell 三壳均成功；产物 `/demo/assets/index-D0ZIae49.js`，`dist/index.html` 引用 `/demo/`。
- `npm run validate:data`：0 error / 100 warning（无 PNG）。
- `npm run validate:assets`：100 条目 / 0 存在 / 100 问题 / exit 0（无 PNG，预期）。
- 无 PNG 入库，未改受保护设计文档。

### 2.7 浏览器验收（dev + 生产子路径）

- 生产地址：`http://localhost:4176/demo/?debug=1`，实际加载 `/demo/assets/index-D0ZIae49.js`；`/demo/?debug=0` 不暴露 `__GAME__ / __RUN_STATE__`，canvas 1024×576。生产冒烟覆盖火链、弹簧链与冰冻结；走上冰面与融冰只在 dev 复验。
- 火链（dev 与生产）：右键火瓶命中 `flammable_vine` → `lastPayload.recipeIds=['heat_payload_burst']`、`igniteTargets=['flammable_vine']`、`destroySource=true`；`burning=true`（温度 70、燃料 5.941）；约 4s 后 `charred=true`；火瓶 4→3。
- 弹簧链（dev 与生产）：`lastThrow.speed=200 / rangePx=240`；`lastSpringLaunch.designRuleId='R19'`、`verticalVelocity=120 / gravity=240`；高度采样 1→14→23→29→30→28→22→13→0，约 960ms 落地；`springLaunches=1`。
- 冰链（dev）：冰瓶在 `(745,98)` 爆开 → `frozenTiles=9`、`surfaceIce.count=9`、`waterBlockersDisabled=9`；玩家从 `y=40` 走到 `y=104`，站上冰面且 HP 100；火瓶在 `(748,96)` 爆开 → `meltedTiles=5`、`waterBlockersDisabled=4`。火焰载荷半径 32 且玩家所在格受保护，从池边爆开无法一次融掉整池；完整 9 格融化与 20s 到期已由纯逻辑单测覆盖，运行时以边界爆开为准。
- 输入实测：Phaser 3.90 鼠标管理器监听 `mousedown`（不是 `pointerdown`）；浏览器验收需先 `mousemove` 再 `mousedown/mouseup`。背包内按 1–6 只分配、不改变当前选中格；关闭背包后需再按数字键选中该格才能右键投掷。
- 控制台仅 Phaser banner；无 404/失败请求/运行时错误；真实素材请求 0（仅内存 `data:image` 占位）。
- 备注：投出的 `recoverable` 球数量保持 1，但当前不实现拾取/回收，球只作为运行时对象存在；这是 10b 前边界，不声称已完成。

### 2.8 交付门

- 发完整 diff（含未跟踪文件）+ 全量结果给用户；用户明确确认后，只做一个提交：`feat: 属性交互沙盒三条链`。
- 提交范围：本步代码/测试/文档；排除 `temp/`、`dist/`、PNG、受保护设计文档、`docs/给qoder的建议.md`。
- 不连续提交；确认前不开始 10b、Boss 或第一层闭环。

---

## 三、下一步（后续步骤，尚未开始）

1. **step 10b：把 5 条 runtime recipe 映射回 `rules.json`**：补动态载荷效果/schema，保持设计表唯一源；不得留下永久第二套规则逻辑；`rules.json` 在 10b 完成前保持 D10 `tbd` 骨架且不接入运行时。
2. **step 11：Boss 与第一层闭环**：在属性交互稳定后再做；唯一怪/换层快照按设计待定项逐项确认。
3. 道具拾取/回收、弹药/换弹（P08）、道具使用、其它对象交互与真实 `cave`/`ocean` 地图；objects 完整路径表等用户/策划提供。
4. 发光甲虫俯冲、史莱姆正式行为（P17）、蠕虫钻地等正式敌人特技在对应设计确认后补。
5. audio/fonts 真实加载在对应素材交付后补。
6. 任何新设计数值继续 `tbd` + P/D 引用，不静默拍板。

---

## 四、工程约定与常用校验

### 4.1 代码约定

- 严格 TypeScript（`noUncheckedIndexedAccess`、`noImplicitOverride`、`noUnusedLocals`）；`exactOptionalPropertyTypes` 关闭。
- 纯规划/查询模块不依赖 Phaser，保持 Node 单测可跑；Phaser 类型用 `import type`。
- JSON 在模块边界用 `unknown` + 类型断言；形状由 `validate:data` 守护，运行时不复制整套校验。
- 占位纹理只在内存生成、不得产生额外素材请求；真实素材仅按 manifest + assets JSON `path` 加载，失败回退占位。
- 玩家 origin 取素材 JSON `anchor`；spritesheet 用 `frame_size` + `sheet` 的 `frame_count` / `margin_px` / `spacing_px`。
- Arcade 只负责 XY 速度与碰撞，不重复积分位置；伪高度只用 `height.ts` 的固定步长。
- `InventoryState` 等库存逻辑不依赖 Phaser；UI 只读 `RunState.inventory` 并调用命令，不直接改内部数组；库存 revision 只用于 UI 同步。
- `Damageable` / `PlayerHealth` 不依赖 Phaser；UI 只读 `RunState.health`；死亡重开用 `RunState.reset()`，不重建实例。
- `CombatTarget` 统一目标受伤/死亡/显隐/复活；训练靶与 3 个敌人共用。
- `src/systems/interaction/**` 不依赖 Phaser；运行时配方只能用标签/能力/属性/状态/事件选择，不按 `itemId` 分支。
- 深水按「静态 blocker 阻挡、运行时冰覆盖通行」处理；静态 `terrain.json` / `TerrainGrid` 的 walkable/collides 不改。
- 验收钩子只在 DEV 或精确 `?debug=1` 下暴露 `__GAME__/__RUN_STATE__`，只读、不提供修改接口，不参与游戏逻辑；调试补给同开关。
- 重开从 UIScene 用 `scene.stop(GameScene)` + `scene.launch(GameScene)`；`ScenePlugin.start` 会关闭调用方 UIScene。

### 4.2 常用命令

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

## 五、D 项登记（当前实际使用）

| 编号 | 含义 | 涉及产物 |
|---|---|---|
| D01 | 「可作抓钩固定端」字段落为 `capabilities.grapple_anchor` | 已定案，不再是待定项 |
| D02 | 敌人/Boss/特效/地形/对象素材先按单帧 `image` 登记，动画/排布待定 | 多个 assets 条目 |
| D07 | 场景保留物库存 `recoverable`，与消耗品库存区分 | `gameplay/items.json` |
| D08 | 工程数值占位（hp/speed/伤害/碰撞等），非设计表数值 | player/enemies/bosses/objects/terrain |
| D09 | objects 路径为 suggested，完整路径表待一次性批 | object assets + definitions |
| D10 | 规则 `effects`/`dedup`/selectors/limits 只做 tbd 骨架 | 29 条规则 |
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
| D22 | step 9 三敌人基础 AI 工程占位：`glow_beetle` / `green_slime` / `burrowing_worm` 的 HP 20、速度 40、接触伤害 10、索敌 240px、接触间隔 800ms 集中在 `ENEMY_PLACEHOLDERS`；调试点位 `(12,6)` / `(10,12)` / `(5,10)`；只做索敌范围内直线追击 + 接触伤害，无俯冲/跳跃/钻地，不写入 `levels/cave.json`；挂 P12/P17 | enemyRoster.ts/GameScene |
| D23 | step 10a 交互沙盒工程占位：藤蔓 `anchored/flammability/fuel`、弹簧 4 参数、`cave_test` 池 `45..47 × 6..8`、`INTERACTION_PLACEHOLDERS`（点火 60、燃烧 1.5/s/4000ms、冰 20s/摩擦 0.15、弹簧系数 3.5/最低速度 20、落地冲量 0.2 等）、调试补给、投掷工程常量、5 条临时 runtime recipe、`recoverable` 球不拾取；挂 P11/P12/P17，10b 前 `rules.json` 保持 D10 tbd 骨架、未接入运行时 | buildFromDesign.ts/interaction/**/GameScene/InventoryState |

说明：D03–D06 当前没有引用，未分配；D13/D14 为 step 2 新增；D15/D16 为 step 5 新增，D16 在 step 10a 按沙盒口径落地；D17/D18/D19 为 step 6 新增；D20 为 step 7 新增；D21 为 step 8 新增；D22 为 step 9 新增；D23 为 step 10a 新增。以上均为工程占位/实现选择，不是设计定案；后续新增临时项从 D24 起。

---

## 六、未做 / 不创建

- 不创建任何占位/伪造 PNG；无真实素材时 `public/assets/` 只有目录与 `.gitkeep`。
- 不生成 `ui.json`；不生成/不重导出 `交互规则表.xlsx`；不新增 `xlsx` 依赖。
- 未实现 dump 行数/哈希防漂移测试：当前以入库规则字段快照 + 25 JSON 契约测试防止手工漂移；`npm test` 不依赖 gitignored 的 `temp/`。
- 未开始：step 10b 的 `rules.json` 映射、Boss、第一层闭环、第二层、道具拾取/回收、道具使用、弹药/换弹、真实 `cave`/`ocean` 布局、audio/fonts。
- step 10a 不实现属性抗性、湿润状态、其它对象交互、正式球类物理、冰块正式素材表现；不声称 `rules.json` 已完成。
- 训练靶（D20）保留；不属于正式敌人，也不写入 `levels/cave.json`。