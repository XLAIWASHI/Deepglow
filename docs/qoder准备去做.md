# Qoder 准备去做（计划记录 · v6.5）

> 本文件是计划的唯一书面记录，放在 `docs/` 目录；**以后每次更新计划，都整体覆盖本文件**（用户 2026-11-20 指示，目录调整后改放 `docs/`）。根目录旧 `qoder准备去做.md` 不再写入。
> 内部计划文件：`C:\Users\XLAIWASHI\.qoder-cn\plans\snowy-lagoon-owl.md`（只是执行摘要；**计划口径以本文件为准**，两者冲突时按本文件执行）。
> 硬约束：不改 `docs/设计大纲.md`、`docs/交互系统设计.md`、`docs/ASSET_CONFIG_SCHEMA.md`、`docs/ASSET_GUIDELINES.md`、`docs/物品列表.md`、`docs/文档修订记录.md`、`docs/实施计划审查意见.md`、`docs/素材清单详细描述.md`、`docs/物品清单.xlsx`、`参考图/参考图规则.md`；所有偏差只写 `实现差异清单.md`。图片不是我的工作。`docs/物品清单.xlsx` 是唯一设计源；不生成/不重导出 `交互规则表.xlsx`。

> **v6.5（2026-11-22）变更摘要**：
> 1. step 7 已按 `feat: 手枪/刀基础攻击与训练靶` 提交 `d2aa3b4`（8 文件）；提交后工作树干净。
> 2. step 8 范围固定：玩家生命/受击/死亡重开 + 一个调试史莱姆；不做正式 3 个敌人/Boss/AI 行为、属性交互、第二层、道具使用、弹药/换弹、真实地图、音效。
> 3. 玩家生命：最大 HP 读 `gameplay/player.json` 的 `stats.hp = 100`（P12 工程占位）；UIScene 显示 HP 条与数值。接触伤害先做工程占位 10；受击闪白 80ms、无敌帧 800ms（占位）；无敌帧内不重复扣血。
> 4. 死亡与重开：HP 归零立即禁止移动/攻击、史莱姆停止、GameScene 暂停；UIScene 显示失败遮罩与提示，R 或 Enter 重开。重开调用 `RunState.reset()`，HP 回满、默认库存重建、局内时间清零，GameScene 停止后重新启动并重建投射物/训练靶/史莱姆；刷新不续玩。重开使用 `scene.stop(GameScene)` + `scene.launch(GameScene)`，避免 `ScenePlugin.start` 关闭 UIScene。
> 5. 结构：新增纯逻辑 `src/systems/combat/health.ts`（`Damageable` / `PlayerHealth`）与通用目标组件 `src/systems/combat/CombatTarget.ts`；训练靶与调试史莱姆共用受伤/死亡/显隐/可选复活逻辑，GameScene 不重复目标代码。敌人追击用每帧朝玩家方向向量 + Arcade 速度，撞墙交给现有 blockers。
> 6. 调试史莱姆（D21）：只在 `cave_test` 内硬编码生成，不写入 `src/data/levels/cave.json`；使用 `enemy_green_slime` 占位纹理，固定 `(8,8)` 格脚点 `(136,136)`；HP 20 / 速度 40 / 接触伤害 10，均为工程占位（P12/P17）。只做朝玩家直线追击 + 接触伤害，无正式 AI、跳跃、寻路、掉落、复活；可被手枪/刀击杀。
> 7. 测试与验收：16 文件 / **213 条**单测全绿；`npx tsc --noEmit` 零错误；`npm run build`（`index-DKNFq3ZS.js`）与三壳 `npm run build:subpath`（`/demo/assets/index-CRJAl0CA.js`，`dist/index.html` 引用 `/demo/`）成功；`validate:data` 0 error / 100 warning；`validate:assets` 100 条目 / 0 存在 / exit 0。
> 8. 浏览器：dev 与 `/demo/?debug=1` 的 19 项断言 + 重开 11 项子断言全部通过（史莱姆追击、接触扣血、无敌帧、死亡冻结/遮罩、Enter 与 R 重开、手枪/刀击杀史莱姆、训练靶回归、HUD 重开后存活）；零素材请求、无 404/失败请求、无运行时错误；`/demo/?debug=0` 不暴露 `__GAME__/__RUN_STATE__`。
> 9. 本轮不改 `src/data/**`、不新增 PNG、不改受保护设计文档；新增占位统一登记 D21，下一临时项从 D22 起。
> 10. 交付门：完整 diff（含未跟踪）+ 全量结果经用户确认后，只做一次 `feat: 玩家生命、受击与死亡重开`。

> **v6.4（2026-11-22）变更摘要**：
> 1. step 6 已按 `feat: 六快捷格、列表背包与武器切换` 提交 `0601a6e`（12 文件，+1232/−69）；提交后工作树干净。
> 2. step 7 范围固定：手枪/刀基础攻击 + 一个静止训练靶；不做生命/受击/死亡、敌人 AI、正式遭遇、道具使用、弹药/换弹、真实地图、音效。
> 3. 攻击数值只读 `gameplay/weapons.json`：pistol 8 伤害 / 400ms / 240px / 480 弹速；knife 10 伤害 / 350ms / 24px。左键攻击，瞄准用 `pointer.worldX/worldY`；右键无动作；冷却中不攻击；背包打开或 GameScene 暂停时不攻击。
> 4. 手枪生成占位投射物，撞墙/超射程销毁，命中训练靶只结算一次；刀在 24px 内做距离 + 瞄准夹角判定，每次挥刀每目标只结算一次。
> 5. 训练靶（D20）：只在 `cave_test` 场景内硬编码，固定 `(6,3)` 脚点 `(104,56)`，HP 20，受击闪白 80ms，击破隐藏 2000ms 后重置；近战半角 60°。均为 P12 工程占位，不写入 `levels/cave.json`。
> 6. 单测 15 文件 / 205 条；浏览器覆盖手枪扣血/撞墙/单次命中、刀近远、冷却连点、背包暂停不攻击、无 404/运行时错误；已提交 `d2aa3b4`。

> **更早版本（摘要）**：
> - v6.3：step 6 补手动替换快捷格 + D19 鼠标滚轮；单测 14 文件 / 194 条。
> - v6.2：step 5 提交 `71b15d8`；step 6 固定六快捷格 + 列表背包 + 武器切换，初始 `fire_bottle` + `bowling_ball`、调试持有 `pistol` + `knife`。
> - v6.1：step 4 提交 `3303f88`；step 5 固定 WASD 八向、脚位相机、地形碰撞、idle/run，不做攻击/道具/敌人/UI。
> - v6.0：step 3 提交 `fa5d9a2`；step 4 采用 manifest 真实素材加载入口 + 占位回退。
> - v5.9：step 2 提交 `e1af951`；step 3 补 README/AGENTS、三壳子路径回归、`/demo/` 预览与 `validate:assets`。
> - v5.8：step 2 明确为占位素材管线；真实素材入口列为 step 4 必做；D14 收紧为精确 `?debug=1`。
> - v5.7：数据层提交 `de4fcca`；占位纹理/动画/地形/场景接入；新增只读验收钩子。

---

## 一、现状（2026-11-22 实测）

**已提交**

- 检查点 0：`5902965`（严格类型、整数缩放、provenance、docs 迁移）。
- 数据层：`de4fcca`（25 JSON、生成管线、验收追踪、规则快照、数据契约测试）。
- 占位素材管线：`e1af951`（100 张内存占位纹理、12 条动画、TerrainGrid、SpriteFactory、Day-1 静态场景）。
- 文档与子路径验收：`fa5d9a2`（README、AGENTS、三壳回归与 `validate:assets`）。
- 真实素材加载入口：`3303f88`（manifest、assetUrl、真实加载/占位回退、换图验收）。
- 八向移动/脚位相机/地形碰撞：`71b15d8`。
- 六快捷格/列表背包/武器切换：`0601a6e`（含手动替换与 D19 滚轮）。
- 手枪/刀基础攻击与训练靶：`d2aa3b4`（8 文件）。

**当前基线**

- 场景为 64×36 占位 `cave_test` 洞穴；玩家脚点出生 `(40,40)`；相机跟随、Arcade 墙体碰撞、WASD 八向、idle/run。
- 六快捷格 + 列表背包 + 手动替换 + Q 切换手枪/刀 + 滚轮选格/滚列表；Tab 暂停 GameScene 保持 UIScene。
- 左键攻击：手枪投射物 8 伤害 / 400ms / 240px / 480 弹速；刀 10 伤害 / 350ms / 24px + 60° 半角；右键无动作。
- 训练靶（D20）：`cave_test` 内 `(104,56)`，HP 20，白闪 80ms，2000ms 复活。
- step 8 已实现：玩家 HP 100、接触伤害 10、闪白 80ms、无敌帧 800ms、死亡暂停/失败遮罩、R/Enter 重开；调试史莱姆（D21）在 `cave_test` 内 `(136,136)`，HP 20 / 速度 40 / 接触伤害 10，朝玩家直线追击，可被枪/刀击杀。
- 未实装：正式敌人/Boss/AI、属性交互、第二层、道具使用、弹药/换弹、真实地图、音效。

**step 7 已提交 `d2aa3b4`**

- 目标：手枪/刀基础攻击 + 一个静止训练靶；不含生命/受击/死亡重开。
- 数据：攻击数值只读 `gameplay/weapons.json`；弹药/换弹挂 P08。
- 输入：左键攻击，`pointer.worldX/worldY` 瞄准；右键无动作；按 `interval_ms` 冷却；背包打开/暂停时不攻击。
- 实现：`src/systems/combat/attack.ts` 纯数学 + 冷却；GameScene 投射物组、墙体 collider、训练靶 overlap、闪白/隐藏/重置；训练靶 D20。
- 验收：15 文件 / 205 条单测；dev 与 `/demo/?debug=1` 26 项检查通过；无素材请求/404/运行时错误；`?debug=0` 无钩子。

**step 8 已实现并验收（待用户确认提交）**

- 目标：玩家生命/受击/死亡重开 + 一个调试史莱姆。
- 玩家：HP 100（`player.json`，P12）；接触伤害 10；受击闪白 80ms；无敌帧 800ms；无敌帧内不重复扣血；HP 归零后禁止移动/攻击，史莱姆停止，GameScene 暂停；失败遮罩 + `R / Enter 重新开始`。
- 重开：`RunState.reset()` 重建 HP、默认库存、局内时间与隐藏状态；GameScene 停止后重新启动，目标/投射物/史莱姆由 `create()` 重建；UIScene 保持活动；刷新不续玩。
- 结构：`Damageable` / `PlayerHealth` 纯逻辑；`CombatTarget` 统一目标受伤/死亡/显隐/复活；GameScene 只接线与伤害/状态同步。
- 史莱姆（D21）：`cave_test` 内固定 `(8,8)` 脚点 `(136,136)`；HP 20 / 速度 40 / 接触伤害 10（P12/P17）；追击 + 接触伤害；无正式 AI、跳跃、寻路、掉落、复活；可被手枪/刀击杀；不写入 `levels/cave.json`。

---

## 二、step 8 实现与验收记录（2026-11-22）

### 2.1 纯逻辑与状态

- 新增 `src/systems/combat/health.ts`：
  - `Damageable(maxHp)`：`applyDamage()` 返回 `{ hp, appliedDamage, died }`；死亡后/非法伤害/非法数值不改变状态；`reset()` 回满。
  - `PlayerHealth(maxHp, invulnerabilityMs = 800)`：`tryDamage(amount, nowMs)` 在无敌窗口内返回 `blocked=true` 且不扣血；首次命中开启无敌窗口；正好到达窗口结束时刻允许再次受伤；`reset()` 清空无敌计时并回满。
- `RunState` 持有唯一 `inventory` 与 `health`；`reset()` 重建默认库存与生命、时间清零、隐藏状态清除；`GameScene` / `UIScene` 共读同一实例。
- 目标抽象 `CombatTarget`：封装 sprite、HP、label、闪白、死亡、隐藏、可选复活；训练靶保留 HP 20 / 2000ms 复活；史莱姆不复活。目标快照用于 registry 验收。

### 2.2 GameScene 接线

- 保留 step 7 的手枪/刀攻击、冷却、投射物与训练靶；新增史莱姆和玩家接触 overlap。
- 史莱姆每帧用玩家脚点 - 史莱姆脚点得到归一化方向，设置 Arcade 速度 `40`；撞墙/阻挡交给现有 static blockers。
- `handlePlayerContact()` 调用 `RunState.health.tryDamage(10, this.time.now)`；被无敌帧阻挡时不扣血；成功扣血时玩家闪白 80ms；死亡时清 tint/计时器、停止史莱姆、同步快照并 `this.scene.pause(GAME_SCENE_KEY)`。
- 攻击入口在 GameScene 暂停或玩家死亡时直接返回；训练靶与史莱姆共用 `targets` 列表，近战每次挥刀对每个目标最多结算一次。
- registry：`scene.playerHealth`、`scene.slime`、`scene.status`（`playing`/`dead`）、`scene.playerFoot`、`scene.projectiles`、`scene.trainingTarget`、`scene.lastAttack`。
- 重开从 UIScene 执行 `scene.stop(GameScene)` + `scene.launch(GameScene)`；首轮验收发现 `ScenePlugin.start` 会关闭 UIScene，已改为 `launch` 并复测。

### 2.3 UIScene

- 右上角 200×22 HP 条 + `HP 当前/最大` 文本，按比例显示绿/黄/红；与底部六格 HUD、武器面板并列。
- HP 归零后全屏暗色遮罩、失败面板、「失败」标题、「R / Enter 重新开始」提示；UIScene 保持活动，GameScene 暂停。
- R / Enter 仅死亡时触发重开；重开后关闭遮罩、重置背包面板、刷新 HUD 与 HP。
- HP 条/遮罩/文字均为程序化 Graphics/Text，不新增 UI 素材文件。

### 2.4 全量结果

- `npx tsc --noEmit`：零错误。
- `npm test -- --run`：**16 文件 / 213 条**全绿；新增 `tests/health.test.ts` 10 条，覆盖伤害/击杀/无敌帧边界/死亡拒绝/重置/重开复位；`tests/combat.test.ts` 保留 9 条攻击数学测试。
- `npm run build`：成功，`dist/assets/index-DKNFq3ZS.js`。
- `npm run build:subpath`：Git Bash / cmd / PowerShell 三壳均成功；最终产物 `/demo/assets/index-CRJAl0CA.js`，`dist/index.html` 引用 `/demo/`。
- `npm run validate:data`：0 error / 100 warning（无 PNG）。
- `npm run validate:assets`：100 条目 / 0 存在 / 100 问题 / exit 0（无 PNG，预期）。
- dev `http://127.0.0.1:5173/` 与生产 `http://localhost:4173/demo/?debug=1` 浏览器验收：
  - 19 项断言全部通过；重开另含 11 项子断言（HP/存活/场景/UI/HUD/遮罩/库存/史莱姆/训练靶/时间/出生点）。
  - 史莱姆追击、接触扣血 100→90→…→0，每次 10；相邻扣血间隔 ≥776ms（45ms 轮询采样；逻辑无敌窗口 800ms）。
  - 死亡后 GameScene 暂停、时间/脚点冻结、移动/攻击无效、失败遮罩与提示可见。
  - Enter 与 R 均可重开；重开后 HP 100、默认库存（空快捷格、手枪）、时间接近 0、训练靶/史莱姆/投射物复位、HUD 存活。
  - 手枪与刀均可击杀史莱姆；训练靶仍可受伤；零素材请求、无 404/失败请求、无运行时错误。
  - `/demo/?debug=0` 不暴露 `__GAME__/__RUN_STATE__`，canvas 仍为 1024×576。

### 2.5 交付门

- 发完整 diff（含未跟踪文件）+ 全量结果给用户；用户明确确认后，只做一个提交：
  `feat: 玩家生命、受击与死亡重开`。
- 提交范围：本步代码/测试/文档；排除 `temp/`、`dist/`、PNG、受保护设计文档。
- 不连续提交；不提前开始正式敌人/Boss/AI。

---

## 三、下一步（后续步骤，尚未开始）

1. 正式 3 个敌人与敌人 AI：数据驱动生成、仇恨/巡逻/攻击、属性交互；不复用史莱姆的工程占位 AI 当作正式行为。
2. Boss 与第二层、唯一怪/换层快照；按设计文档待定项逐项确认。
3. 弹药/换弹（P08）、道具使用、互动对象与真实 `cave`/`ocean` 地图；objects 完整路径表等用户/策划提供。
4. audio/fonts 真实加载在对应素材交付后补。
5. 任何新设计数值继续 `tbd` + P/D 引用，不静默拍板。

---

## 四、工程约定与常用校验

### 4.1 代码约定

- 严格 TypeScript（`noUncheckedIndexedAccess`、`noImplicitOverride`、`noUnusedLocals`）；`exactOptionalPropertyTypes` 关闭。
- 纯规划/查询模块不依赖 Phaser，保持 Node 单测可跑；Phaser 类型用 `import type`。
- JSON 在模块边界用 `unknown` + 类型断言；形状由 `validate:data` 守护，运行时不复制整套校验。
- 占位纹理只在内存生成、不得产生额外素材请求；真实素材仅按 manifest + assets JSON `path` 加载，失败回退占位。
- 玩家 origin 取素材 JSON `anchor`；spritesheet 用 `frame_size` + `sheet` 的 `frame_count` / `margin_px` / `spacing_px`。
- Arcade 只负责 XY 速度与碰撞，不重复积分位置；body offset 由 `arcadeBody` 按 schema 公式计算。
- `InventoryState` 等库存逻辑不依赖 Phaser；UI 只读 `RunState.inventory` 并调用命令，不直接改内部数组。
- `Damageable` / `PlayerHealth` 不依赖 Phaser；UI 只读 `RunState.health`；死亡重开不得重建 `RunState` 实例，而是 `RunState.reset()`。
- `CombatTarget` 统一目标受伤/死亡/显隐/复活；训练靶与史莱姆不重复实现目标代码。
- 验收钩子只在 DEV 或精确 `?debug=1` 下暴露 `__GAME__/__RUN_STATE__`，只读、不提供修改接口，不参与游戏逻辑。
- 重开从 UIScene 用 `scene.stop(GameScene)` + `scene.launch(GameScene)`；`ScenePlugin.start` 会关闭调用方 UIScene。

### 4.2 常用命令

```bash
npx tsc --noEmit
npm test
npm run assets:manifest       # public/assets → src/assets/publicAssets.generated.json
npm run build
npm run build:subpath
npm run preview:subpath       # http://localhost:4173/demo/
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
| D13 | 占位 spritesheet 按 `frame_count` 单行切格；素材 JSON 无行数信息（已接受：真实 `player_run` 6×4 单行帧号仍 0–23） | texturePlan/placeholder |
| D14 | `?debug=1` 精确匹配的只读验收钩子：生产预览暴露 `__GAME__/__RUN_STATE__`，不提供修改接口 | main.ts |
| D15 | 后台恢复显式重置 Phaser 时间基准：`main.ts` 在自定义 `wake()` 前调用 `loop.resetDelta()`，避免离开期间大 delta 积分 | main.ts |
| D16 | 地形静态碰撞体按 `!grid.isWalkable` 生成；`deep_water` 的 `collides=false` 与之冲突，当前 `cave_test` 无深水，待水系交互步骤确认 | SpriteFactory/GameScene |
| D17 | step 6 初始持有/数量/武器归属为调试占位：`fire_bottle` + `bowling_ball` 各 1；`pistol` + `knife` 调试持有；快捷格初始为空；挂 P02 / P08 | InventoryState/默认 loadout |
| D18 | step 6 UI 程序化 Graphics/Text，不建 `assets/ui.json`；Tab 只暂停 GameScene、UIScene 保持活动；暂停清零 body 速度；Tab 捕获默认焦点 | UIScene/GameScene/PlayerController/main.ts |
| D19 | 鼠标滚轮技术输入：关闭背包循环快捷格、打开滚动列表；canvas 非被动监听 + `preventDefault`，阈值 80、单事件最多一步 | UIScene/操作说明 |
| D20 | step 7 训练靶与攻击工程占位：靶只在 `cave_test`、固定 `(6,3)` 脚点 `(104,56)`、HP 20、白闪 80ms、2000ms 重置；近战半角 60°；按武器计时；挂 P12 | GameScene/attack.ts |
| D21 | step 8 玩家生命/受击/死亡重开与调试史莱姆工程占位：玩家 HP 100 读 `player.json`（P12）；接触伤害 10、无敌帧 800ms、受击闪白 80ms；史莱姆只在 `cave_test`、固定 `(8,8)` 脚点 `(136,136)`、HP 20 / 速度 40 / 接触伤害 10（P12/P17），只做直线追击 + 接触伤害，无正式 AI/跳跃/寻路/掉落/复活；死亡遮罩、R/Enter 与 HP 条位置为工程选择 | RunState/health.ts/CombatTarget.ts/GameScene/UIScene |

说明：D03–D06 当前没有引用，未分配；D13/D14 为 step 2 新增；D15/D16 为 step 5 新增；D17/D18/D19 为 step 6 新增；D20 为 step 7 新增；D21 为 step 8 新增。以上均为工程占位/实现选择，不是设计定案；后续新增临时项从 D22 起。

---

## 六、未做 / 不创建

- 不创建任何占位/伪造 PNG；无真实素材时 `public/assets/` 只有目录与 `.gitkeep`。
- 不生成 `ui.json`；不生成/不重导出 `交互规则表.xlsx`；不新增 `xlsx` 依赖。
- 未实现 dump 行数/哈希防漂移测试：当前以入库规则字段快照 + 25 JSON 契约测试防止手工漂移；`npm test` 不依赖 gitignored 的 `temp/`。
- 未开始：正式 3 个敌人/Boss/AI、属性交互、第二层、道具使用、弹药/换弹、真实 `cave`/`ocean` 布局、audio/fonts。
- step 8 不做「清空快捷格」键；如后续需要清空，再单独登记。