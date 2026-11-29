# 第一层 Demo 执行计划与 AI 交接

**2026-11-26 · 文档整理完成后的入口。**

## 1. 必读顺序

1. 根目录 `AGENTS.md`。
2. [第一层 Demo 正式设计 1.1](第一层Demo正式设计.md)：唯一当前玩法正文；§13 为 9 条实现前澄清。
3. [实现问题清单](实现问题清单.md)：I01–I33，含审计复现。
4. [文件整理说明](文件整理说明.md) 和 [配置规范](ASSET_CONFIG_SCHEMA.md)。

旧 D01–D43、旧大纲/基线/交接已移到 gitignored `temp/旧方案/`，仅追溯；不得作为当前指令。不要恢复“Excel 是所有玩法唯一源”或“规则 28 条已经全部完成”的说法。

## 2. 实际代码状态

- 整理开始时分支 `feature/Demo`，HEAD `f9a8014`，既有 D42 大量已修改及未跟踪代码。开始工作必须再查 `git status` / `git log`，不要覆盖或 reset。
- 现有代码有标题、教学模式、256×144 地图、库存、战斗、点数制作、Boss 与出口接线；**尚未符合正式设计 1.1**。
- 本次仅整理文档和归档旧方案，未迁移 Excel/JSON、未实现新输入与机关、未删除运行代码或素材。
- 审计已跑类型检查、39 文件/625 单测通过，validate:data 为 0 error/14 warning；validate:assets 缺 `enemy_peach_slime.png` 返回 1。这是旧实现的结构基线，不是新设计验收。
- 完整真实通关与新规则的浏览器验收不能引用旧报告宣称通过；本轮文档整理检查见 §6。

## 3. 建议检查点

| 顺序 | 工作 | 问题 | 完成门槛 |
|---|---|---|---|
| 1 | 时钟/固定 tick/状态共存/预算/物理基础/寻路修复 | I01–I09 | 有意义的反例、帧率/暂停/慢动作测试；不破坏旧有效交互 |
| 2 | 设计数据迁移与经济 | I13–I16、I31 | Excel/生成器/JSON/fixtures 同步；普通道具获取＋制作、回血、初始物品；无地图补给/治疗 |
| 3 | 两击右键与道具组合 | I17–I23 | 指示与取消、投射器接触发射/受击拨向、球/磁/斥力/弹簧/抓钩及遮挡真实键鼠验收 |
| 4 | 教学、重开、敌人与地图/Boss/UI | I10–I12、I24–I30 | 教学回标题、全局 R、特殊怪位置、Boss 三招、E 出口、正常地图无标签/沙滩 |
| 5 | 废弃代码/资源清理及完整交付 | I32–I33 | 依赖闭合、根/子路径部署、多 seed、完整通关、遗留缺口如实列出 |

每个检查点先给简短方案，完成后报告实际验证；提交须用户明确授权。可连续处理同一已批准范围内工作，不再逐项询问已冻结规则。

## 4. 数据管线注意

- `npm run data:build` 会重新导出 Excel；当前 Excel 含旧玩法，**迁移前不要盲目运行覆盖生成物**。
- xlsx 管线构造 25 JSON，但写盘跳过交付拥有的九份 assets，实际写 16 JSON，另写验收目录和规则快照；两份新增 assets 由交付转换拥有，当前总计 27 JSON。
- `convert-asset-delivery.ts` 依赖本地 `素材交付_v1/`，会覆盖素材 JSON；之后须重新执行荧光瓦片脚本补 terrain 条目。先保留输入或建立入库可复现清单，再清原包。
- `export-design-snapshot.ts` 独立维护三张表快照，目前没有完整 Excel 防漂移闭环；迁移需补上。

## 5. 验证命令与交付

```bash
npx tsc --noEmit
npm test
npm run validate:data
npm run validate:data:strict
npm run validate:assets
npm run build
npm run build:subpath
npm run qa:pacing
```

- `build:subpath` 当前只调用 Vite，不自动类型检查，需独立 tsc。根和子路径写同一个 `dist/`，最后一次构建决定预览路径，不能同时当两份产物。
- `qa:pacing` 是固定 20 seed 路线距离，非时长；寻路修复后旧数值应重新统计。它会写 `temp/demo-pacing.json`。
- 子路径预览：`npm run preview:subpath`，按终端端口访问 `/demo/`。调试指定 `?debug=1&seed=5`，仍从标题显式启动；`?map=layer1` 不自动开始。
- 最终交付完整 diff 含新增/删除、所有检查真实退出码、浏览器操作、未完成项；不自行提交。无需达到固定游玩时长。

## 6. 本轮文档整理结果与检查（2026-11-26）

- 新建正式设计 1.0、I01–I33 实现问题/复现、文件去留说明；重写 README、AGENTS、执行计划及配置/素材规范。
- 旧规则正文、基线、评审、交接、D 清单及重写前版本共 17 份已本地归档，另有归档说明。未改运行源码、Excel、JSON 或 fixtures；先前 D42 工作区继续保留。
- `npx tsc --noEmit`：exit 0。
- `npm test`：exit 0，39 文件/625 测试通过。
- `npm run validate:data`：exit 0，0 error/14 warning。
- `npm run validate:data:strict`：exit 1，1 error/13 warning；唯一 error 为未交付 enemy_peach_slime.png。
- `npm run validate:assets`：exit 1，170 条目/169 存在/缺 1，同一缺失素材。不称全绿。
- `npm run build` 与 `npm run build:subpath`：均 exit 0；有主 chunk >500kB 警告；最后产物为 /demo/ 子路径。
- 活跃 Markdown 链接逐项核查目标存在，归档目录已核实。未运行新的浏览器实玩、qa:pacing 或数据重生成：本轮没有场景修改，且旧 Excel 尚待迁移。
- `git diff --check`：exit 0；Git 有已有 LF/CRLF 转换提示，无空白错误。构建重生成的 manifest 无内容差异。
- 未提交。交给下一位 AI 从 §1 必读和 §3 检查点开始；不要把本文的检查通过理解为新玩法已经实现。

## 7. 实施进度

### 2026-11-26 · 检查点 1（I01–I09）

- 范围：I01 统一模拟时钟收尾、I02 蒸汽固定 tick、I03 水/热/燃料预算、I04 涂层共存与燃烧耗油、I05 冷区/定向风/抗性分离、I06 地面 XY 与显示高度分离、I07 碰撞伤害与规则 limits/dedup、I08 A*、I09 寻路失败缓存。I02/I04（共存部分）/I08/I09 与 I01 的 GameScene 部分为前序完成，本轮复核并补齐其余。逐项证据见[实现问题清单](实现问题清单.md) I01–I09 行尾。
- 改动文件（未提交）：
  - `src/systems/interaction/calculators.ts`：集中工程值（水热换算、火区、冷区 5s、风束、碰撞能量门槛/上限、空中净空、冻结转减速阈值）；`payloadBudget` 增 water/oil/length/duration；新增 `splitBudget`、`splitWaterOnHeat`、`normalApproachSpeed`、`effectiveMass`、`impactEnergy`、`impactDamage`、`impactImpulse`；`landingImpulse` 改为 mass×|vz|；`collisionDamage` 改为能量模型。
  - `src/systems/interaction/world.ts`：水/油按目标分配；火区 `fireTick`、冷区 `coldTick`、风束 `windTick`；`exchangeCarrierHeat` 携热闭环；燃烧先烧油；`ActorRuleEffect.damageByKind`；内置 `RuleLimiter`；爆炸/斥力执行 max_targets/max_radius_px；`resolveLanding(source, vz)`。
  - `src/systems/interaction/ruleEngine.ts`：加载时校验 limits/dedup/effect 字段（不支持即报错）、`orderedEffects`（priority/exclusive_group）、`RuleLimiter`、`ruleLimit/clampToLimit/limitTargets`。
  - `src/systems/interaction/height.ts`：`stepHeightWithImpact`（精确触地速度）。
  - `src/systems/interaction/surfaceGrid.ts`：`walkableTilesInRadius`、`consumeOilInRadius`。
  - `src/systems/combat/resistance.ts`（新）：伤害抗性/状态抗性分离。
  - `src/scenes/GameScene.ts`：显示高度 PRE_RENDER/PRE_UPDATE 钩子与地面投影；空中道具受墙阻挡；落地不再凭空加水平速度；道具冲击走 §6.1（含玩家统一友伤）；炸弹冲击/落地按冲量门槛、连锁受 max_chain；区域效果更新与绘制；抗性分离后的状态/伤害应用；携热接触改用世界闭环；风束注入岩墙视线；修复组-精灵 overlap 回调取错参数（I34）；瓶子撞场上道具不再把任意瓶子当热源。
  - `src/systems/combat/CombatTarget.ts`、`src/entities/player/PlayerController.ts`：仅补 I01 复核注释。
  - 测试：新增 `tests/interactionBudget.test.ts`（12）、`tests/interactionZones.test.ts`（22）；`tests/simulationClock.test.ts` +1；`tests/interaction.test.ts` 落地冲量用例按 §6.1 改写。
  - 文档：本节、实现问题清单 I01–I09 行尾状态、新增 I34–I38 与 §6 待用户确认。
- 检查结果（常驻 watch 日志，非命令退出码）：`temp/qw/tsc.log` 18:59:34 `Found 0 errors`；`temp/qw/vitest.log` 重写 `vite.config.ts` 触发全量重跑，Start at 18:59:59：Test Files 42 passed (42)、Tests 670 passed (670)。未运行 validate:data / build / qa:pacing（本轮不能执行命令）。
- 浏览器实测（`http://localhost:5173/?debug=1&seed=5`，Chrome，读 `__GAME__`/`__RUN_STATE__` 只读数据）：
  - 测试环境：自动化窗口的 requestAnimationFrame 被节流到约 1FPS（游戏逻辑每帧 <5ms），测试时用 run_js 把 Phaser 循环改为 setTimeout 驱动（只换帧驱动，不改游戏代码/状态），之后约 61FPS。
  - 正式第一层（标题按 L）：WASD 各方向 0.4s 位移约 48–52px；左键发射手枪（lastAttack pistol）；Tab 打开背包暂停 9.4s 世界时间 +0，恢复后 518ms 真实推进 503ms；按住右键慢动作期间 `simulation.elapsedMs` 推进比 0.350（physics.timeScale 2.857、time.timeScale 0.35），松开后 0.999；慢动作中玩家位移约为常速 31–35%。控制台无报错。
  - cave_test 沙盒（标题按 T，debug 补给，经背包 Tab/↓/数字键装快捷格）：火瓶点燃藤蔓并生成火区，燃料 35.2→27.2/1005ms；火瓶+水瓶同点：水熄灭火区、只产 1 朵 heat=15 蒸汽；冰瓶生成 5000ms 冷区，玩家事后走入被 R08 减速（速度减半）、到期解除，未被冻结；风瓶向右风束 96px、向上撞墙截断为 8px；保龄球撞弹簧：空中地面 Y 持续积分、显示偏移=高度、撞左墙反弹不穿墙、落地冲量 480（4×120）；保龄球撞训练靶 vn=115、m_eff=1.33、J=153、伤害 6.8、单次结算、玩家不受伤。控制台无报错。截图在会话 artifacts（cp1_sandbox_*.png），未入库。
  - 未完成：修复 I34 与伤害取整后，正式图冒烟复测时浏览器 run_js 权限被拒，未再测；沙盒实测已在 I34 修复后进行。
- 未完成/降级/待确认：见实现问题清单 I35–I38 与 §6（Boss 默认抗冻 0.8、碰撞伤害常数、角色自身速度不计入撞击、水热换算、火区参数、风束参数、空中净空 12px）。燃烧对象之间的蔓延未新增（设计只要求火瓶火区引燃局部可燃物/油）；爆炸/磁铁等的墙体遮挡仍属 I23。未提交。

### 2026-11-26 · 检查点 2（I13–I16、I31、I35）

- 范围：I13 删除地图补给点/补给箱/治疗点并把补给物并入初始库存；I35 开局快捷格按固定顺序填空格；I14 普通道具全配方＋种子化掉落（击杀与采集共用）；I15 回血药剂制作/背包使用与场上状态可读；I16 E 单一目标纯函数选择；I31 新参数集中、补充定义与生成器/校验迁移。顺带：I10 部分（出口只 E 结算）、新修 I39（投掷者被自己的球撞停）。逐项证据见[实现问题清单](实现问题清单.md) I10、I13–I16、I31、I35 行尾与 I39–I41、§6。
- **待用户运行并审 diff（I31）**：`npm run data:dump` → `npm run data:build`。生成器现在会输出 items 14 条（13 Excel 行＋回血药剂补充定义）、objects 22 条（去 supply_station）、rewards 1 条（去 supply_exchange_generic）；本轮没有运行，`src/data/**` 仍是旧生成物，运行时靠源码补充定义拿到回血药剂。旧 Excel 的其余过期内容仍会原样重导出，审 diff 时注意。之后再跑 `npm run validate:data`、`validate:data:strict`、`build`、`qa:pacing`（主链已去掉补给阶段，旧 pacing 数值会变）。迁移后 tests/dataContract.test.ts 自动切到「迁移后」计数；若出现混合态会报错。
- 改动文件（未提交；首改前原件在 `temp/qw/backup/cp2/`，新文件标 `.NEW`）：
  - 新增 `src/config/supplementaryItems.ts`（回血药剂 `healing_tonic` 结构化定义、ICON_REUSE、REMOVED_OBJECT_IDS/REMOVED_REWARD_IDS、mergeItemDefinitions）。
  - 新增 `src/game/progression/economyConfig.ts`（工程值：普通道具清单、INITIAL_LOADOUT、RECIPES 13 条、HEALING_CONFIG、库存上限、DROP_CONFIG、economyConfigIssues 自检）。
  - 新增 `src/game/progression/loot.ts`（pickWeighted/rollDrop/LootRoller/pickDropTile）、`src/game/interaction/interactionTarget.ts`（selectInteractionTarget）。
  - `src/game/inventory/InventoryState.ts`（isSlottable、autoSlot、item_not_slottable）、`defaultInventory.ts`（目录合并补充定义、INITIAL_LOADOUT、开局 autoSlot、isQuickSlotItem）、`src/systems/combat/health.ts`（heal）、`src/game/progression/RunProgress.ts`/`demoConfig.ts`（删补给）、`src/game/ui/demoHud.ts`（原子制作含上限、useHealingFromInventory）、`src/types/gameplay.ts`（ITEM_CATEGORIES 加 recovery）。
  - `src/scenes/GameScene.ts`：删补给交互/registry/标记；E 候选＋每帧提示（scene.interactPrompt）＋目标上方程序文字「E」；出口 E 结算；掉落生成/拾取（scene.loot、scene.lastDrop、scene.lastPickup）；回收只填空格；backpack_only 物品不走右键；scene.fieldItems；I39 ownerGrace。
  - `src/scenes/UIScene.ts`：13 条配方紧凑列表、H/按钮使用回血、背包列表显示场上状态与 0 库存在场物、[E] 提示文字、帮助文案。
  - `src/systems/map/layerOneGenerator.ts`、`src/game/pacing/demoRoute.ts`、`scripts/demo-pacing.ts`、`scripts/mapSheetSvg.ts`：去补给箱/治疗点。
  - `src/config/buildFromDesign.ts`（补充定义追加、删补给对象/奖励、导出 withSupplementaryItems 等）、`src/config/validate.ts`（supplementaryItems 选项、复用图标规则）、`scripts/validate-data.ts`（传入补充定义）。
  - 测试：新增 `tests/economy.test.ts`（15）；改 `tests/dataContract.test.ts`（两态计数＋I31 5 条）、`demoHud`（+3）、`inventoryState`（+3）、`health`（+1）、`demoFlow`（补给用例改为「已删除」断言）、`layerOneMap`、`demoPacing`。
- 检查结果（常驻 watch 日志，非命令退出码）：`temp/qw/tsc.log` 19:44:24 `Found 0 errors`（最后一次源码改动之后）；重写 `vite.config.ts` 触发全量，`temp/qw/vitest.log` Start at 19:48:24：Test Files 43 passed (43)、Tests 696 passed (696)，vitest.json success=true。未运行 validate:data / build / qa:pacing / data:build（不能执行命令）。
- 浏览器实测（`http://localhost:5173/?debug=1&seed=5` 与 `seed=8`，run_js 把帧驱动换成 setTimeout 约 60FPS，读 `__GAME__`/`__RUN_STATE__` 只读数据；键盘多用 run_js 向 window 派发带 keyCode 的 keydown/keyup，Playwright 真实按键可用但其结果要等下一帧才写进 registry）：
  - 开局（seed 5/8）：快捷格 [火瓶, 冰瓶, 炸弹, 保龄球, 空, 空]；库存 火瓶3/冰瓶2/炸弹2/球1；武器 手枪＋刀；场上对象无 supply_station；地图标记只有「出生点」「Boss 场入口」；scene.layerOne 无 supplyChest/healPoint。
  - 掉落：seed 8 刀杀绿史莱姆，第 1 次判定掉水瓶于 (1256,1336)，提示「[E] 拾取 水瓶」，按 E 后水瓶×1 进快捷格 5、掉落列表清空；seed 5 采集两次、击杀一次均未掉（第 1–3 次判定 0.433/0.464/0.723 均高于概率，与离线按同算法推算一致）。
  - E 多目标：seed 5 在资源旁放炸弹，玩家 (2150,1432) 时资源 16.1px/炸弹 28px → 提示「采集资源」；下移 10px 后资源 26.1/炸弹 18 → 提示「回收 炸弹」，按 E 回收炸弹（炸弹 1→2，回到快捷格 3），再按 E 采集资源（点数 15→20），再按 E 无目标、不吞交互。
  - 制作与回血：背包 C 选到回血药剂、Enter 制作（20→0 点，药剂×1，不进快捷格，列表显示「背包内 H 使用」）；再 Enter 提示「点数不足」未扣；放炸弹用手枪引爆自伤 HP 100→89.58；H 使用→HP 100（+10.42，被最大生命截断，药剂 1→0）；再按 H 提示没有药剂、不变化。背包里投出的球显示「场上1可回收」。
  - 检查点 1 未复测的正式图冒烟：seed 8 冰瓶投中绿史莱姆，projectile_hit 在史莱姆处结算 R01，史莱姆与贴身的玩家都被冻结＋减速（统一友伤，§13#6）——道具撞敌人结算在正式图生效。保龄球撞敌人的冲击伤害未在正式图测成：先发现 I39（球被投掷者自己撞停，已修），修后两次投球都先撞上墙被停住（I20 墙回调清速），且正式图敌人贴身伤害高、两次实测中玩家被打死。控制台（window error/unhandledrejection 监听）无报错。
  - 截图只在会话 artifacts（cp2_start.png、cp2_inventory.png），未入库。
- 用户 2026-11-26 19:35 新规则：UI 外观/风格/瓦片/素材选用先不自行决定。本检查点据此撤掉了曾接入的交付素材 `ui_prompt_keycap`，E 提示只用程序文字；背包布局仅为功能做最小改动，视觉取舍记在实现问题清单 §6「待用户确认（视觉）」。
- 未完成/降级：Excel 本身未改、data:build 未跑；I10 只做了「E 才结算」，出口位置未按 §13#8；投射器 E 装填作为过渡候选保留（I18 删除）；I40（出生点附近敌人）属 I28；保龄球撞敌冲击伤害的正式图实测未完成。未提交。
### 2026-11-26 · 检查点 3（I17–I23）

- 范围：I17 两段式右键预备；I18 投射器（攻击拨向、接触自动装填发射、删除 E 装填）；I19 抓钩（道具/地形、安全落点、不抓敌人）；I20 球真实反弹/摩擦停稳/武器推球；I21 磁铁与停稳斥力；I22 3×3 放置与弹簧对象对冷却；I23 近战/磁吸/爆炸/斥力/抓钩/指示线/子弹的墙体遮挡。I37、I38 随之关闭；新登记 I42、I43。逐项证据见[实现问题清单](实现问题清单.md) I17–I23 行尾。
- 现场说明：本检查点代码大部分由前一个后台任务在 19:53–20:30 写成但未收尾、未记录；本轮（21:04 起）逐条对照设计 §4/§5/§6.1/§6.2/§13 审查、修复遗留并完成验证与记录。
- 改动文件（未提交；检查点 3 首改前原件在 `temp/qw/backup/cp3/`，本轮首改前原件在 `temp/qw/backup/cp3b/`）：
  - 新增 `src/game/interaction/aimPreparation.ts`（两段式右键纯逻辑状态机、AIM_CANCEL_EVENT）、`src/systems/interaction/gadgetConfig.ts`（AIM/LAUNCHER/GRAPPLE/BALL/MAGNET/REPULSION/ACTOR_PUSH/PLACEMENT 工程值与 AIM_VISUALS 视觉占位）。
  - `src/systems/interaction/launcher.ts`（deflectLauncherAngle、isLauncherPayload、LauncherContactGate）、`placement.ts`（3×3 校验）、`grapple.ts`（resolveGrapple）、`magnetism.ts`（magnetPullStep/magnetActive）、`src/systems/map/lineOfSight.ts`（raycastWalls）、`src/systems/interaction/world.ts`（爆炸/磁吸/斥力加墙体视线）、`calculators.ts`（仅给已废弃的旧口径加注释）。
  - `src/scenes/GameScene.ts`：两段式右键（beginAim/confirmAim/cancelAim/evaluateAim/指示层），删 220ms/1.2s、PLACE_DISTANCE、LAUNCHER_INTERACT、E 装填/右键发射；投射器接触自动发射与攻击拨向；固定机关不受力（isFixedRuntime/pushItem/wakeItem）；墙面真实反弹；武器推道具；磁铁停稳吸引/捕获/到期释放；斥力球停稳单次释放；抓钩拉道具/拉玩家；3×3 放置；弹簧按对象对冷却；近战/连锁查墙；子弹扫掠。本轮修复见下。
  - `src/scenes/UIScene.ts`（Esc 先取消预备、帮助文案、先写 inventoryOpen 再暂停）、`src/game/progression/demoConfig.ts`（删 rightClickMaxHoldMs）、`src/game/interaction/interactionTarget.ts`（删 'launcher' 种类）。
  - 测试：新增 `tests/aimPreparation`（8）、`launcher`（14）、`placement`（5）、`grapple`（11）、`magnetism`（6）、`occlusion`（4），`lineOfSight` +4；`tests/economy.test.ts` 去掉 'launcher' 候选种类、`tests/demoFlow.test.ts` 断言 DEMO_TIMING_CONFIG 只剩 35%、不再含 rightClickMaxHoldMs。
- 本轮修复的 bug：
  1. 斥力球撞敌人/训练靶仍当场起爆（`handleItemTarget` 遗留旧 R21 碰撞入口），违反 §5.5「碰撞不立即触发」；改为与保龄球一样只按 R11 碰撞，停稳才释放。
  2. 斥力球撞玩家的碰撞结算仍带 repulsion_source（会匹配 R21 碰撞规则）；改用 `collisionEntity`。
  3. 瓶子的指示线只截到墙，不显示最近阻挡；改为截到墙与第一个有效目标（敌人/靶子/场景对象/场上道具）中较近者，与瓶子破碎判定同口径（§4「最近阻挡」）。
  4. 删除 E 投射器装填的过渡候选种类（I16/I18 遗留）；角色受冲量推动的 180ms 改为集中配置 `ACTOR_PUSH_CONFIG.knockbackMs`（值不变）；`REPULSION_CONFIG.actorKnockbackMs` 之前定义了却没被使用，已移除。
- 检查结果（常驻 watch 日志，非命令退出码）：本轮改动前 21:02:05 全量 49 文件/748 通过、tsc 21:02:09 0 errors（基线，晚于前任 20:30 最后改动）；最后一次源码改动 21:09:13，`temp/qw/tsc.log` 21:09:16 `Found 0 errors`，相关单测 21:09:13 重跑 10 文件/125 通过；重写 `vite.config.ts` 触发全量，`temp/qw/vitest.log` Start at 21:26:02：Test Files 49 passed (49)、Tests 748 passed (748)，vitest.json success=true。未运行 validate:data / build / qa:pacing（不能执行命令）。
- 浏览器实测（Chrome，`http://localhost:5173/?debug=1&seed=5` 标题按 T 进 cave_test 沙盒；`?debug=1&seed=8` 标题按 L 进正式图；run_js 把帧驱动换成 setTimeout；只读 `__GAME__` 钩子取证；鼠标用画布上派发的 mousemove/mousedown/mouseup（右键 button=2），部分左键用 Playwright 真实点击；键盘为向 window 派发带 keyCode 的 keydown/keyup，快捷格/背包分配走 UIScene 真实按键处理）：
  - 两段式右键：预备中世界推进比 0.349、physics.timeScale 2.857；指示线随鼠标更新并截到墙；预备中切快捷格不换锁定道具；Esc 取消不开暂停、不扣数、指示层隐藏；Tab 取消（原因 inventory）；扔球确认扣 2→1、恢复常速；越界放置/已足够近的抓钩确认被拒、保持预备、不扣数；预备中玩家仍可移动（35%）。
  - 投射器：手枪三次拨向 −0.045→−0.831→−1.543（从下往上打）、−1.543→−2.329（从右往左打，炮口向左偏）；保龄球滚入自动发射同一实例，方向 (−0.69,−0.73)、速度 360，不复制、不扣库存；火瓶在投射器处破碎不装填；E 无投射器提示。
  - 球：撞墙 e=0.8 反弹、约 3.5s 摩擦衰减到 0 停稳为场上实例；真实左键手枪推静止球 0→60px/s、再滚停。
  - 磁铁：停稳后才吸，球被吸 0→95px/s 后 20px 捕获无震荡；15s 到期释放捕获物、磁铁留原地，E 回收进空快捷格。
  - 斥力球：撞训练靶只结算 R11（球存活），停稳后单次释放 R21 并消耗；推玩家冲量 250，玩家被上墙挡住、碰撞体不入墙；经弹簧 R19 弹起后空中段正常。
  - 抓钩：拉向上墙，玩家停在墙前（碰撞体顶 17px，墙面 16px）；拉球到玩家身前 15px；钩头留场可 E 回收。
  - 放置/弹簧：3×3 外、墙格、已有物体格都被拒并提示；炸弹合法格放置为 armed 不自爆；玩家直线走过弹簧不被弹。
  - 正式图 seed 8：指示线在内墙处截断（墙 105px、线 104.2px、鼠标 250px）；预备中被开局史莱姆（I40）打死 → 取消原因 death、所有倍率恢复 1、指示层隐藏、火瓶不扣；死亡界面长按 R 重开后无残留慢动作。
  - 控制台（window error/unhandledrejection/console.error 监听）全程无报错。截图只在会话 artifacts（cp3_aim_wall_occlusion_seed8_2.png），未入库。
- 未完成/降级：斥力推敌人、刀/爆炸/斥力隔内墙、双投射器对射、炸弹经投射器空中落地引爆未做浏览器实测（沙盒无敌人、无内墙；由纯逻辑单测与代码审查覆盖，记 I43）；场景级道具行为没有自动化集成测试（I43/I32）；生成数据与 1.1 不符的 launchable/R21/R23/R24 由运行时覆盖，待数据迁移（I42/I31）；死亡后重开的种子未核对（测试 URL 固定了 seed=8，换种子与全局长按 R 属 I12，检查点 4）；视觉只做程序化最小占位（问题清单 §6「待用户确认（视觉）」5–8）。工程值见问题清单 §6 第 15–22 条。未提交。

### 2026-11-26 · 检查点 4a（I12、I10 余项、I24、I25、I28、I40、I29）

- 范围：I12 全局长按 R（游玩/背包/暂停/死亡）与暂停菜单立即重开、换新种子并清空旧局；I10 Boss 死后出口位置改为 Boss 战区域内的安全格（§13#8）；I24 桃金每局一只、落在种子决定的可达支路末端，R25 唯一特殊掉落走数据链路；I25 黄桃形态持续到本局结束、攻击/回血/速度/伤害不变＋最小变身提示；I28 内容按面积/生态主题配置生成、体型落位、跨类型不重叠，删除 formalProps 硬塞；I40 出生安全腔按索敌距离＋体型排除敌人；I29 开发标记只在 `?debug=1`、地表不再生成沙滩。另修 I44（预备中重开时 shutdown 报错）；新登记 I44–I46。**未做 4b（I11/I26/I27/I30）与检查点 5。** 逐项证据见[实现问题清单](实现问题清单.md) I10/I12/I24/I25/I28/I29/I40 行尾。
- 改动文件（未提交；首改前原件在 `temp/qw/backup/cp4a/`，新文件标 `.NEW`；编辑脚本 `temp/qw/cp4a_edit.py`）：
  - 新增 `src/systems/map/contentPlacement.ts`（体型/可达/安全距离/跨类型占用的纯逻辑）、`src/game/progression/specialDrop.ts`（drop_id→必掉、每局 1 次、单物品、R25 的唯一掉落解析）、`src/game/progression/peachForm.ts`（黄桃形态解析，忽略 forms.json 旧覆盖）。
  - `src/systems/map/mapConfig.ts`：新增 `placement`、`interactables`、`specialEnemy` 配置与校验；删除 `ecology.beachWidthTiles`。`biomeSurface.ts`：不再产出 sand。`layerOneGenerator.ts`：finalize 共用占用图按顺序落位，新增结果字段 `exit`/`bossSpawn`/`specialEncounter`/`props`，交互物写入 object_placements（prop_），level.exit/goal 改为出口/Boss 落点，删沙滩装饰分支。
  - `src/game/pacing/demoRoute.ts`（阶段 boss_gate→exit、全内容路线含桃金）、`scripts/demo-pacing.ts`（阶段名）、`scripts/mapSheetSvg.ts`（去沙滩配色、加出口/桃金/交互物与统计）。
  - `src/game/RunState.ts`（restartRun/chooseMapSeed/freshRunSeed/recordActiveMapSeed/restartCount）、`activeMap.ts`（调试种子只用于第一局）、`debug.ts`（isDebugOverlayEnabled）、`ui/demoHud.ts`（RestartHoldTracker）、`progression/demoConfig.ts`（PEACH_FORM_CONFIG/PEACH_FORM_VISUAL）。
  - `src/scenes/UIScene.ts`：全局长按 R、非死亡进度条、重开/回标题前取消预备、形态 HUD 行。`src/scenes/GameScene.ts`：桃金/Boss/出口取生成器结果、删 formalProps、标记 debug 门控、唯一掉落走 SPECIAL_DROPS、变身提示与金色 tint、setSlowMotion 判空（I44）、记录实际地图种子。
  - 测试：新增 `tests/contentPlacement.test.ts`（28）、`tests/runRestart.test.ts`（18）；改 `tests/demoPacing.test.ts`（出口阶段、出口在 Boss 腔内、桃金覆盖）、`tests/themeDistribution.test.ts`（无沙滩的规则断言）。
  - 文档：本节、实现问题清单行尾＋I44–I46＋§6 第 23–31 条与视觉 9–12、根目录 `AI工作记忆.md`。
- 检查结果（常驻 watch 日志，非命令退出码）：基线 tsc 21:09:16 0 errors、全量 21:26:02 49 文件/748 通过；最后一次源码改动 22:05:40，`temp/qw/tsc.log` 22:05:40 `Found 0 errors`；重写 `vite.config.ts` 触发全量，`temp/qw/vitest.log` Start at 22:19:59：Test Files 51 passed (51)、Tests 794 passed (794)，vitest.json success=true。未运行 validate:data / build / qa:pacing / data:build（不能执行命令；qa:pacing 阶段名已改为 exit，待用户运行）。
- 多 seed 统计（浏览器内 import Vite 提供的生成器模块只读计算，seed 1–20）：全部一次或两次尝试通过、0 失败、0 回退、可达格＝可行走格；sand 全 0；每图 66–68 个遭遇（含桃金）、最近敌人距出生点 272–547px（下限 260）；桃金 20/20 在支路末端（支路序号各异）；出口 20/20 在 Boss 腔内；每图 6 个交互物，组合随 seed/主题变化。
- 浏览器实测（Chrome，`http://localhost:5173/?debug=1&seed=8` 与无参数 `http://localhost:5173/`；run_js 把帧驱动换成 setTimeout≈60FPS；只读 `__GAME__`/`__RUN_STATE__` 取证；键盘为向 window 派发带 keyCode 的 keydown/keyup，鼠标为画布上派发的 MouseEvent；移动用 A* 路径换算成 WASD 按键序列，攻击用画布左键点击）：
  - I40：seed 8 开局最近敌人 306px（旧 179px），原地 10s 世界推进 10016ms，HP 100 不变。
  - I12：①预备慢动作中（火瓶 3→2、scale 0.35/physics 2.857）长按 R：500ms 时 restartHoldMs≈496、顶部进度条可见；松开归零不重开；再按住约 1.2–1.45s（含轮询与帧延迟）触发，继续按住不连环；新种子 2119515107、火瓶回 3、HP 100、倍率全 1、aim 关、监听器 1 个。②背包打开（GameScene 暂停）③Esc 暂停 ④死亡（被史莱姆贴身打到 0）各长按 R 均重开换种子并清空；⑤暂停菜单「重新开始」立即重开；⑥回标题后按住 R 无反应。首次 ① 暴露 I44 报错，修复后复测无报错。
  - I24/I25：seed 8 桃金在支路末端 (162,80)；真实左键手枪击杀→lastSpecialDrop 指向 R25、场上 1 个黄桃；E 回收进快捷格 5；按 5 选格、两段式右键食用→scene.form.active、HP 70→70、武器不变、0.4s 位移 50px、玩家 tint #ffd166、HUD 第三行「奶龙形态（持续到本局结束）」；长按 R 重开后形态/tint/奖励记录/掉落全清。截图 `cp4a_peach_form_seed8.png`（会话 artifacts）。
  - I29：无参数地址正式图 scene.debugMarkers=false、标记文字 0、地表 sand 0；走到最近浅水边截图，浅水直接接草（`cp4a_normal_mode_shore_no_sand_no_markers.png`，会话 artifacts）；`?debug=1` 下仍显示出生点/Boss 场入口/出口三个标记。
  - I10：出口精灵坐标＝生成器出口格中心、3×3 全地面、在 Boss 腔内，Boss 存活时隐藏且 canEnterExit=false。**Boss 击杀后出口出现与 E 结算未用真实键鼠完成**：自动化两次打到 Boss 场均死亡（地刺锁定玩家位置，见 I45），debug 下无现成推进手段、未新增作弊入口；该步骤只由单测与代码复核覆盖。
  - 控制台（error/unhandledrejection/console.error 监听）：除已修复的 I44 外全程无报错。
- 未完成/降级：Boss 后出口与 E 结算的真实键鼠实测（I45）；黄桃形态只有整体 tint 没有轮廓描边（视觉待定）；rules.json R25 仍为 tbd 骨架、运行时以 specialDrop 链路执行（I46，待数据迁移）；qa:pacing 等命令未运行。视觉占位见问题清单 §6「待用户确认（视觉）」9–12，工程值见 §6 第 23–31 条。未提交。

### 2026-11-26 · 检查点 4b（I11、I26、I27、I30）

- 范围：I11 标题→独立教学（固定步骤/稳定补给/出口）→完成回标题，正式新局不继承教学；I26 三种普通敌人按设计 §7 的阶段、预警、接触伤害与可受击窗口重做；I27 Boss 三招形状差异化、锁定/命中窗口与绘制一致、火区持续伤害作为 Boss 场环境优势；I30 只做功能最小实现（目标/区域提示、交互提示沿用 I16、侧向攻击降级实测），**未接交付 UI 控件**（视觉类待用户）。顺带完成 I45（真实键鼠击杀 Boss→出口→E 结算）。新登记 I47–I50。**未做检查点 5（I32/I33/I41）。** 逐项证据见[实现问题清单](实现问题清单.md) I11/I26/I27/I30/I45 行尾。
- 改动文件（未提交；首改前原件在 `temp/qw/backup/cp4b/`，新文件标 `.NEW`；编辑脚本 `temp/qw/cp4b_edit.py`）：
  - 新增 `src/systems/combat/combatConfig.ts`（敌人阶段时长/倍率、ENEMY_WINDOWS 受击/接触窗口、BOSS_ATTACK_CONFIG 横扫角度/地刺最短预警、FIRE_HAZARD_CONFIG，全部工程值）、`src/systems/combat/bossAttackShapes.ts`（三招形状锁定、命中窗口/扫过比例、点在形状内）、`src/systems/combat/environmentHazard.ts`（FireHazardGate 火区持续伤害）、`src/game/tutorial/tutorialCourse.ts`（教学步骤、TutorialCourse、稳定补给、TUTORIAL_CONFIG）。
  - 重写 `src/systems/combat/enemyBehaviors.ts`（甲虫 approach/windup/dash/recover、史莱姆 squash/hop/land/recover、蠕虫 burrow/emerge/strike/recover；预警开始锁定方向/落点；快照带 hittable/airborne/progress/locked*）。
  - `src/scenes/GameScene.ts`：教学模式（固定对象、无 debug 补给、计数观测、补给、出口与完成）；敌人行为脑传可见玩家、受击窗口统一拦截、预警提示层；Boss 预警开始锁定形状、绘制与判定共用、窗口内单次命中、删除 y-12 圆心与 bossSpikeTarget；火区持续伤害；目标/区域提示；registry 新增 scene.tutorial/tutorialComplete/lastTutorialSupply/objective/region/bossAttack/lastBossHit/lastFireHazard/enemyBehaviors。
  - `src/scenes/UIScene.ts`：删 N 跳过与 skipTutorial；教学完成回标题；左上目标/区域两行；教学面板与底部帮助文案。`src/scenes/TitleScene.ts`：「开始冒险」(Enter/L)＝正式局、「独立教学」(T)。
  - 测试：新增 `tests/bossAttackShapes.test.ts`（10）、`tests/tutorialCourse.test.ts`（12）；`tests/demoCombatBrains.test.ts` 敌人行为脑部分按新阶段重写（Boss 脑与数据断言不变）。
  - 文档：本节、实现问题清单 I11/I26/I27/I30/I45 行尾＋I47–I50＋§6 第 32–42 条与视觉 13–19、根目录 `AI工作记忆.md`。
  - 未改：`src/data/**`、生成器、fixtures、`docs/验收追踪.md`；地形绘制（SpriteFactory.createTerrainLayer、fluorescentTerrain 选帧、wallFaces、墙 tint、地形层级）。本检查点不需要 data:build。
- 检查结果（常驻 watch 日志，非命令退出码）：基线 tsc 22:05:40 0 errors、全量 22:19:59 51 文件/794 通过；最后一次源码改动 23:05:52，`temp/qw/tsc.log` 23:05:52 `Found 0 errors`；重写 `vite.config.ts` 触发全量，`temp/qw/vitest.log` Start at 23:19:38：Test Files 53 passed (53)、Tests 818 passed (818)，vitest.json success=true。未运行 validate:data / build / qa:pacing（不能执行命令）。
- 浏览器实测（Chrome，`http://localhost:5173/?debug=1&seed=8` 与无参数 `http://localhost:5173/`；run_js 把帧驱动换成 setTimeout≈60FPS；键盘为向 window 派发带 keyCode 的 keydown/keyup，鼠标为画布上的 MouseEvent（右键 button=2）；长距离移动用 A* 路径换算 WASD 按键；只读 `__GAME__`/`__RUN_STATE__` 取证）：
  - I11：标题 T 进教学（mapSource cave_test、debugSupply.enabled=false、对象只有藤蔓/弹簧＋训练靶）；S 移动 72px→手枪命中训练靶→Q 换刀命中→Tab 开关背包→1 选火瓶、两段式右键（先一次被训练靶挡住指示线截断，Esc 取消、换位重瞄）点燃藤蔓→故意把两只冰瓶扔到空地，库存 0 时自动补 2→冰瓶扔进深水池冻 9 格→保龄球撞弹簧 R19 弹起→走到停稳的球按 E 回收→出口出现、提示「[E] 完成教学（返回标题）」→E 回标题（demo.tutorialCompleted=true）→L 正式局：火瓶3/冰瓶2/炸弹2/球1、HP100、点数/击杀 0、手枪，scene.tutorial/tutorialHint 为空。无参数地址：Enter 直接进正式局、T 进教学，暂停菜单「返回标题」从正式局与教学都能回标题。截图 `cp4b_title.png`、`cp4b_tutorial_exit.png`（会话 artifacts）。
  - I26：正式图 seed 8 从出生点自动走到 Boss 门（途中自动开枪），采样玩家 360px 内敌人：甲虫 approach→windup（contact=false）→dash（contact=true）→recover；史莱姆/桃金 squash（contact=true）→hop（contact=false）→land→recover；蠕虫 burrow（hittable=false、物理体关、alpha 0.18）→emerge（仍不可受击）→strike（contact=true、物理体开）→recover（contact=false、可受击）。中途思考时把游戏留在门口没暂停，被 6 只敌人围死一次（记入 AI工作记忆 §5），重开同图后继续。
  - I27：站在 Boss 西侧 82px 不动：11 次出手（重拳/横扫/地刺循环）各命中一次；横扫在 sinceWindup 794–842ms、coverage 0.55–0.74（骨臂扫到玩家所在角度）命中，重拳/地刺在 652–670ms 命中（阶段 1 预警 650ms）；预警首帧 bossEffects 命令缓冲的圆/扇形圆心与半径＝registry 判定形状（(3512,760) r96、(3512,760) r116 起始角 102.5°、地刺 (3430.4,763.5) r58）。火瓶火区对 Boss 结算 `fire-2` 3 点。
  - I45：seed 8 全程真实键鼠：停在 Boss 西侧 150px，自动开枪、Boss 恢复期两次两段式右键扔火瓶、看到地刺预警即纵向躲开（6 次，含阶段 2），28s 击杀 Boss，Boss 三招 0 命中；击杀后 bossDefeated/exitActive=true、出口出现、目标提示切换为「Boss 已击败——到出口按 E 结算」、Boss 条隐藏；走到出口提示「[E] 离开第一层（结算）」且模式仍为 layer_one；E 一次进入结算（点数 268、击杀 11），再按 E 无变化；Enter 回标题。截图 `cp4b_seed8_exit_prompt.png`（会话 artifacts；另两张截图上传 SSL 失败未保存）。
  - I30：手枪向左/右/上攻击时玩家为 `player_stand:attack_pose_left/right/up`（帧 2/1/0），向下为 `player_pistol_attack:pistol_attack`；刀向左/右刀光在玩家左右 14px、对称旋转；lastAttack.aim 与点击方向一致。左上目标/区域文字随模式与位置变化（教学场/洞穴通道/荧光菌林/Boss 区域）。
  - 控制台（error/unhandledrejection/console.error 监听）全程无报错。
- 未完成/降级：15 个交付 UI 控件未接（视觉，§6 视觉 18）；敌人预警、Boss 招式、目标/区域文字都是程序化占位外观（§6 视觉 13–17）；火区伤害规则不在生成数据里（I47）；地下蠕虫伤害拦截未直接打测（I48）；DemoFlow 旧「教学→正式图」方法未删（I49）；Boss 腔不保证自带可燃环境（I50）；qa:pacing 等命令未运行。未提交。

### 2026-11-26/27 · 检查点 5（I32、I33、I41 清理与交付）

- 范围：I32 依赖闭合与关键集成验收、I33 废弃代码/资源清理、I41 data:build 后清理补丁（只准备、不应用）；顺带 I48 地下蠕虫受击拦截（代码＋浏览器）、I49 删 DemoFlow 旧「教学→正式图」方法、I51 重测试超时；完整交付验收（多 seed、两个地址的完整通关与教学）。11-26 23:41 暂停（部分完成），11-27 12:26–12:56 续做完成。新登记 I51、I52。逐项证据见[实现问题清单](实现问题清单.md) I32/I33/I41/I48/I49/I51/I52 行尾与 §6「检查点 5 选定的工程值」「检查点 5 第二层残留登记」。
- 改动文件（未提交；首改前原件在 `temp/qw/backup/cp5/`，新文件标 `.NEW`；不再引用的文件移到 `temp/qw/backup/cp5/moved/`；编辑脚本 `temp/qw/cp5_edit.py`）：
  - I49：`src/game/flow/DemoFlow.ts`（删 skipTutorial/completeTutorial，startLayerOne 只接受标题）、`tests/demoFlow.test.ts`。
  - I48：新增 `src/systems/combat/enemyHitGate.ts`（纯逻辑 enemyHitDecision）＋`tests/enemyHitGate.test.ts`；`src/scenes/GameScene.ts` 近战/子弹/规则效果/火区四个入口统一走 enemyHitBlocked，被拦记 `scene.lastBlockedHit`，damageCombatTarget 加 source 参数。
  - I33：`src/systems/map/shoreFrame.ts`＋`tests/shoreFrame.test.ts` 移到 `temp/qw/backup/cp5/moved/`（工作区显示 D）；`src/systems/map/hydrology.ts` 删 placeMainLake 包装、`tests/mapHydrology.test.ts` 同步；`src/config/enums.ts` 删 reef_crab/ocean_resource；`src/types/level.ts` BIOMES 删 ocean；`package.json`/`package-lock.json` 删无人 import 的 simplex-noise（无子依赖）。
  - I32：新增 `tests/dependencyClosure.test.ts`（运行时依赖必须被 import、被 import 的包都已声明、playSfx 字面量与 BGM 都能解析到已交付音频、场景素材键都在 assets JSON、缺图只允许 enemy_peach_slime）。
  - I51：`tests/layerOneMap.test.ts`、`tests/themeDistribution.test.ts` 两个重测试加 20s 超时（断言不变）。
  - 只准备、未应用：`temp/qw/cp5_after_databuild/`（`apply_i41.py`、`cp5_patch_lib.py`、`README.md`，见下文命令清单第 6 步）。浏览器辅助脚本 `temp/qw/cp5_browser_helpers.js`、`temp/qw/cp5_autoplay.js`；多 seed 明细 `temp/qw/cp5_seed_stats.json`。
  - 文档：本节、实现问题清单（I32/I33/I41/I48/I49 行尾、I51/I52、§6 第 43 条与第二层残留登记）、根目录 `AI工作记忆.md`。
  - 未改：`src/data/**`、`src/assets/publicAssets.generated.json`、fixtures、`docs/验收追踪.md`、生成器/转换器；地形绘制（SpriteFactory.createTerrainLayer、fluorescentTerrain 选帧、wallFaces、墙 tint、地形层级）；`temp/画面讨论/`；`public/assets` 下任何文件；`art/terrain/original_v1/**`、`vibe_images/**`。
- 检查结果（常驻 watch 日志，非命令退出码）：最后一次源码改动 11-26 23:39；`temp/qw/tsc.log` 23:39:25 `Found 0 errors`，11-27 12:25 用户重启 watch 后整项目首编 12:25:36 `Found 0 errors`（之后无源码改动）；重写 `vite.config.ts` 触发全量，`temp/qw/vitest.log` Start at 12:55:17：Test Files 54 passed (54)、Tests 827 passed (827)，vitest.json success=true（另：重启时 12:25:31 全量与 11-26 23:40:10 全量也都是 54/827）。validate/build/build:subpath/qa:pacing/data:build 未运行（本环境不能执行 npm/node，见下方命令清单）。
- 多 seed 统计（浏览器 `await import('/src/systems/map/layerOneGenerator.ts')`，FIRST_LAYER_MAP_CONFIG，seed 1–20 只读计算，每张 81–181ms）：20/20 生成通过（seed 3 两次尝试，其余一次）、0 回退；从出生点 BFS 可达格＝可行走格＝生成器 reachableTiles（12918–16720 格，可行走率 0.35–0.45）；深水 0、sand 0；遭遇 65–67＋桃金 1；最近敌人距出生点 272–547px（配置下限 260）；桃金 20/20 placement=branch_tip、在该支路包围盒内、距支路末端 0–1.41 格（16 张正好在末端）；出口与 Boss 落点 20/20 在 Boss 腔内；交互物每图 6 个（藤蔓/弹簧/金属残骸组合随 seed 变化）；遭遇/桃金/交互物/资源点/出口/Boss 落点从出生点不可达的 0 个。明细 `temp/qw/cp5_seed_stats.json`。与检查点 4a 的 20 seed 统计一致。
- 浏览器实测（Chrome，run_js 把帧驱动换成 setTimeout≈60FPS；键盘为向 window 派发带 keyCode 的 keydown/keyup，鼠标为画布上的 MouseEvent（右键 button=2）；长距离移动用 A* 路径换算 WASD；只读 `__GAME__`/`__RUN_STATE__` 取证；全程监听 error/unhandledrejection/console.error）：
  - I48（`?debug=1&seed=8`）：刀对出土预警中的蠕虫（hittable=false、物理体关、alpha 0.18）挥两次 → `scene.lastBlockedHit` source=melee、action=emerge，HP 36→36、6→6，击退时间不变；出土后（strike/recover）4 刀全部命中 36→26→16→6→0、每刀有击退。放置 armed 炸弹，蠕虫 emerge 且距炸弹 14px 时刀击引爆 → lastBlast.affected 含蠕虫与玩家，蠕虫 lastBlockedHit source=rule、HP 24 不变、位置不变，玩家吃 20 点。火瓶落在 emerge 中的蠕虫身上 → 碎瓶效果 source=rule 被拦、HP 不变；同帧火区只烫到玩家（不可受击敌人不进火区结算名单，所以不会出现 source=fire 的拦截记录）；蠕虫转 strike 后火区命中 24→21。
  - 正式局完整通关 ①`?debug=1&seed=8`：标题 L→28s 走到 Boss 门（途中自动开枪，HP 97）→Boss 西侧 145px 站位开枪＋三次两段式右键火瓶→24s 击杀（这次躲刺脚本用错招式名，硬吃地刺到 HP 12）；击杀前出口隐藏、exitActive=false；击杀后 exitActive=true、出口可见、目标提示「Boss 已击败——到出口按 E 结算」、Boss 条隐藏；走到出口提示「[E] 离开第一层（结算）」且不自动结算；E→结算（点数 244/击杀 9/用时 01:00），再按 E 不变；结算界面长按 R 1.6s 不重开；Enter 回标题。截图 `cp5_seed8_settlement.png`（会话 artifacts）。②无参数 `http://localhost:5173/`：Enter 进正式局（seed 1645511955；debugMarkers=false、标记文字 0、sand 0、debug 补给关）；第一次打 Boss 时躲刺方向选到墙，HP 0 死亡（Boss 剩 136）→死亡界面长按 R 1.5s 重开：新种子 2555131862、HP 100、restarts=1；改躲刺选向后重跑：29s 到门、24s 击杀 Boss（躲 5 次地刺，Boss 三招 0 命中）→出口提示→E 结算（点数 230/击杀 8），再按 E 不变→Enter 回标题。没有新增任何作弊入口。
  - 教学全流程（两个地址各一遍）：标题 T→cave_test、flow=tutorial、debug 补给关→移动→手枪命中训练靶→Q 刀命中→Tab 开关→火瓶点燃藤蔓→冰瓶冻 9 格→保龄球撞弹簧 R19→停稳后 E 回收→出口「[E] 完成教学（返回标题）」→E 回标题（flow=title，tutorialComplete 9 步）。seed 8 地址之后按 L：库存 火瓶3/冰瓶2/炸弹2/球1、HP 100、点数/击杀 0、手枪，教学状态为空。途中发现 I52：站在训练靶正下方 21px 扔火瓶，指示 valid 但瓶子出手即撞靶。
  - 控制台：四条流程全程 error/unhandledrejection/console.error 0 条。
- 未完成/降级：I32 GameScene 大场景拆分没做（场景接线仍靠浏览器实测，I43 的斥力推敌人、刀/爆炸隔内墙、双投射器对射、炸弹经投射器空中落地仍未实测）；I33 第二层素材/对象、ocean.json、LEVEL_FILE_NAMES 'ocean' 等由生成器/转换器拥有，只登记＋写了改法（`temp/qw/cp5_after_databuild/README.md` §3），等用户定范围并重跑；`art/terrain/original_v1/**`、`vibe_images/**` 待用户决定；I41 补丁只准备未应用；I52 未修；根路径/子路径构建、validate、qa:pacing、data:build 都要用户运行。未提交。

#### 待用户运行的命令清单（按顺序；每条看退出码与输出）

| # | 命令 | 预期 | 要看什么 / 已知非零 |
|---|---|---|---|
| 0 | `npm install`（可选） | exit 0；package-lock.json 不应再变 | 检查点 5 只删了 simplex-noise（无子依赖），不装也能跑；若 lock 有变化要审 diff |
| 1 | `npm run data:dump` | exit 0 | 从 `docs/物品清单.xlsx` 导出 dump；Excel 本身没改 |
| 2 | `npm run data:build` | exit 0 | **审 diff**：items 13→14（加回血药剂）、gameplay objects 23→22（去 supply_station）、rewards 2→1（去 supply_exchange_generic）；旧 Excel 其余过期内容会原样重导（launchable/R21/R23/R24/R25 仍是旧口径，见 I42/I46/I47）。之后 `tests/dataContract.test.ts` 自动切到「迁移后」计数，混合态会报错 |
| 3 | `npm run validate:data` | exit 0 | 应为 0 error；warning 数以实际为准（旧基线 14 条，多为缺素材/待定口径），新出现的 error 要停下来查 |
| 4 | `npm run validate:data:strict` | **已知 exit 1** | 唯一 error 应是未交付的 `enemy_peach_slime.png`；还有别的 error 就不对 |
| 5 | `npm run validate:assets` | **已知 exit 1** | 170 条目/169 存在/缺 1（同一张 enemy_peach_slime.png）；缺的不是它就不对。不得写假 PNG |
| 6 | I41 补丁（data:build 审完、objects.json 已无 supply_station 之后）：`python temp/qw/cp5_after_databuild/apply_i41.py` → 确认「dry-run 通过」→ `python temp/qw/cp5_after_databuild/apply_i41.py --apply` → **再跑 `npm run data:build`** → 重跑第 3–5 步 | dry-run 列 6 个文件「可应用」；第二次 data:build 只让 `src/data/levels/cave.json` 少了 `supply_points` 字段 | 不再跑 data:build 的话 validate 会报「未声明的字段 supply_points」。原件自动备份到 `temp/qw/backup/cp5_after_databuild/`。也可以先不应用，留给下一位 AI |
| 7 | `npx tsc --noEmit` | exit 0 | 0 errors（watch 已是 0；应用 I41 后要再看一次） |
| 8 | `npm test` | exit 0 | 54 文件/827 通过（data:build 后计数分支切换，数量可能小变，但必须全绿；全量单跑约 23s） |
| 9 | `npm run build` | exit 0 | 先 assets:manifest＋tsc 再 vite build；已知有主 chunk >500kB 警告（不是错误）；产物在 `dist/`（根路径） |
| 10 | `npm run build:subpath` | exit 0 | 不跑类型检查（第 7 步已做）；和第 9 步写**同一个 `dist/`**，最后一次构建决定产物；要看根路径就重跑第 9 步。子路径预览 `npm run preview:subpath`，访问终端给的端口 `/demo/` |
| 11 | `npm run qa:pacing` | exit 0 | 写 `temp/demo-pacing.json`；固定 20 seed 路线距离（不是时长），主链现在是 出生→Boss→出口（含桃金全内容路线），寻路修复后旧数值作废，看新数值是否合理即可 |

- 第二层残留（I33）要等用户定范围：交付转换器（`scripts/convert-asset-delivery.ts`，依赖本地 `素材交付_v1/`）过滤后重跑，再跑 `npm run assets:terrain:fluorescent` 补 terrain 条目，再按 README §3 改生成器/enums/测试并 data:build。这一步前先备份 `src/data/assets/`。

#### 全部检查点遗留缺口汇总（详情见实现问题清单对应行）

- I05：Boss 默认抗冻 0.8 等抗性口径待用户确认（§6 第 1 条）。
- I10/I45：已闭环（检查点 4b、5 两次真实键鼠击杀 Boss→出口→E 结算）。
- I25：黄桃形态只有整体金色 tint，没有轮廓描边（视觉 10）。
- I30：15 个交付 UI 控件未接，HUD/背包/Boss 条仍是程序化（视觉 13–19，待 UI 风格讨论）；侧向攻击用站姿降级。
- I31：Excel/生成器迁移未完成，data:dump/data:build 待用户运行并审 diff。
- I32：GameScene 大场景未拆，关键接线仍靠浏览器实测。
- I33：第二层素材/对象/ocean.json 与 LEVEL_FILE_NAMES 'ocean' 待用户定范围＋转换器/生成器重跑；`art/terrain/original_v1/**`、`vibe_images/**` 去留待用户决定。
- I36：慢动作下 Arcade 约 21Hz 步进可能顿挫，待评估。
- I41：清理补丁已准备未应用（data:build 之后）。
- I42：launchable/R21/R23/R24/R17 生成数据仍是旧 Excel 口径，靠运行时覆盖，待数据迁移。
- I43：斥力推敌人、刀/爆炸隔内墙、双投射器对射、炸弹经投射器空中落地未浏览器实测。
- I46：rules.json R25 仍是 tbd 骨架，靠 specialDrop 运行时链路。
- I47：火区伤害规则不在生成数据里，靠 combatConfig.FIRE_HAZARD_CONFIG。
- I50：Boss 腔不保证自带可燃环境（待用户确认是否要求）。
- I52：两段式右键指示线不考虑出手点与目标初始重叠（待修）。
- 素材：`enemy_peach_slime.png` 未交付（validate:assets / strict 已知 exit 1），桃金用绿史莱姆动画＋tint。
- 视觉待用户：§6「待用户确认（视觉）」1–19 条；画面升级（地形/光影/瓦片，另一个对话）未接入、需用户批准并升设计 1.2。
- 未提交：检查点 1–5 全部改动都在工作区，提交须用户授权（每检查点一个提交，先看完整 diff 含未跟踪）。

### 2026-11-27 · 1.2 画面准备（不改外观）

- 范围：只做不改变画面的工程准备与 1.1 基线截图；用户 18:54 已定 1080p 走方案 C（逻辑分辨率 960×540），本次只出改动清单、不改分辨率。未提交。
- 改动文件（首改前原件在 `temp/qw/backup/v12_prep/`，新文件标 `.NEW`）：
  - `src/game/depths.ts`：原 4 个常量不动，追加世界层 25 个常量与 `UI_DEPTH`（22 项）。**数值与 1.1 完全一致**。
  - 调用方改为引用常量，逻辑不变：`src/scenes/GameScene.ts`（删 7 个本地深度常量，20 处字面量/表达式换成常量）、`src/scenes/UIScene.ts`（44 处 `setDepth(数字)`＋长按 R 的 2 处）、`src/world/SpriteFactory.ts`（地面 0 两处、玩家 10 一处；只换引用，不动选帧/瓦片/墙/tint）、`src/systems/combat/CombatTarget.ts`（默认 8、标签偏移 5）、`src/systems/interaction/gadgetConfig.ts`（`AIM_VISUALS.depth` 39）。TitleScene 内部 0–5 是独立场景，没动。
  - 新增 `src/game/renderCaps.ts`（`rendererKindOf`/`isWebGL`/`renderCapsOf`：kind、webgl、postFX/shaders/lights 开关、MAX_TEXTURE_SIZE；非 WebGL 全部关闭；不 import Phaser）。**没有接任何特效**。
  - 新增测试 `tests/depths.test.ts`（数值快照、关键顺序、UI 顺序、5 个调用方文件里不许再出现数字字面量深度）、`tests/renderCaps.test.ts`（常量与 node_modules/phaser/src/const.js 一致、各种 renderer/config 组合、gl 异常时的降级）。
- 检查结果（常驻 watch 日志）：三个 watch 11-27 13:11:27 曾停止（日志尾 `^C`），源码改动在 18:57–19:00 期间没有类型检查；用户 19:20 重启 `temp/qw/启动测试环境.cmd` 后：`temp/qw/tsc.log` 19:20:48 `Found 0 errors`；`temp/qw/vitest.log` 重启首轮 Start at 19:20:44 与原样重写 `vite.config.ts` 触发的全量 Start at 19:21:16 均为 Test Files 56 passed (56)、Tests 842 passed (842)（基线 54/827 ＋ depths 7 ＋ renderCaps 8），vitest.json success=true。另做的核对：逐行比对备份，常量换回数值后除 import 与常量定义行外逐字相同；dev 服务器实跑标题/正式局/背包/暂停/Boss/结算/教学全程控制台 0 报错，运行时深度分布全部落在原数值集合内；renderCaps 实机返回 webgl/16384。未运行 build/validate/qa:pacing（本环境不能执行 npm）。
- 基线截图：`temp/画面讨论/基线_1.1/` 10 张＋`README_基线数据.md`（会话 artifacts 另有一份）。自动化浏览器窗口只有 987×639（屏幕 1600×1000、DPR 2.5），用 CSS 1920×1080 的同源 iframe 承载游戏，按画布实际位置合成整窗图。数据：WebGL（Intel Iris OpenGL，WebGL 1.0，MAX_TEXTURE_SIZE 16384）；zoom 1；画布 1024×576；名义黑边左右 448/上下 252；setTimeout 驱动约 60 FPS（原生 rAF 在自动化窗口被节流到 1 FPS）；一屏 32×18 格；正式图地形瓦片 36,864、分块对象约 38,186、显示对象总数约 38,760；教学场 2,599。
- 新发现（未修，属显示问题，建议 1.2 一起处理并登记问题清单）：**画布双重居中**——`src/game/config.ts` 的 `autoCenter: CENTER_BOTH` 给画布设了 margin-left/top，`index.html` 的 `#app` 又用 flex 居中，结果 1920×1080 下画布在 (672,378)：左 672/右 224、上 378/下 126，画面偏右下；987×639 窗口也偏下 21px。改法二选一：`autoCenter` 改 `NO_CENTER`，或去掉 `#app` 的 flex 居中。
- 1080p 三方案（一屏格数按世界相机 2 倍；「整数」指世界美术像素是否为整数个 CSS 像素）：

| 窗口 | A 1024×576 整数倍 | B 1024×576 小数倍 | C 960×540 整数倍 |
|---|---|---|---|
| 1920×1080 | ×1，黑边 448/252，占屏 28%，32×18 格 | ×1.875 满屏，世界 3.75 不整 | **×2 满屏，世界 4 整**，30×16.875 格 |
| 2560×1440 | ×2，黑边 256/144，占屏 64% | ×2.5 满屏，世界 5 整（UI 2.5 不整） | ×2，黑边 320/180，占屏 56% |
| 1366×768 | ×1，黑边 171/96，占屏 56% | ×1.333 满屏，世界 2.67 不整 | ×1，黑边 203/114，占屏 49% |
| 1280×720 | ×1，黑边 128/72，占屏 64% | ×1.25 满屏，世界 2.5 不整 | ×1，黑边 160/90，占屏 56% |
| 987×639（本机自动化窗口） | ×0.964 小数（装不下） | ×0.964 | ×1 整，黑边 13.5/49.5 |

  注：倍率都按 CSS 像素算；高 DPR 屏（本机 2.5、常见 Windows 1.25/1.5）上物理像素本来就不是整数倍，属问题 7（目标设备）范围。

#### 960×540（方案 C）改动清单——下一个实现任务按此改（本次未改；行号为 11-27 19:15 当前文件）

1. 常量与缩放
   - `src/game/scaling.ts:2` `LOGICAL_WIDTH = 1024` → `960`；`:3` `LOGICAL_HEIGHT = 576` → `540`；`:6`、`:30` 注释里的 1024×576/32×18 同步。
   - `:7` `WORLD_CAMERA_ZOOM = 2` **建议保持 2**：1920×1080 下世界每个美术像素正好 4×4 屏幕像素；一屏变成 480×270 逻辑像素＝30×16.875 格。想保留 32×18 格只能用 1.875 倍（不整，否决）；16:9 下 16px 格无法得到整数行，16.875 行可接受（相机本来就按小数滚动）。
   - `src/game/config.ts`、`src/main.ts:41`：都从常量推导，无需改。画布双重居中（见上）建议同批修。
2. `src/scenes/UIScene.ts`
   - 已从 LOGICAL_* 推导、自动适配（不用改）：`PANEL_X`:40、`HP_BAR_X`:59、`BOSS_BAR_X`:63、`slotsLeft`:107、E 提示 x:518、Boss 名 x:561、死亡层 :662–691、长按 R :744/:765、死亡进度条 :778–779、暂停/结算/背包遮罩 :792/:862/:1021、教学面板 x:913、底部帮助 y（`LOGICAL_HEIGHT − 18/− 34`）:497/:507。背包面板 720×460 在 y 24 起，底边 484 < 540，内部全部按 PANEL_* 推导，不用改。
   - 必须改的写死坐标（13 处）：`:37 SLOT_TOP = 506` → `470`（底边原 550 会出界；470 保持与底边距离不变，帮助文字压在快捷栏上的现状原样保留；想顺手消除重叠就用 460，属外观，需用户点头）；`:914` 教学面板 `y = 392` → `356`（与快捷栏间距不变）；暂停 `:799` 164→146、`:802` 202→184、`:806–808` 按钮 250/306/362→232/288/344；结算 `:872` 142→124、`:876` 205→187、`:877` 254→236、`:878` 303→285、`:880` 378→360。建议都改写成 `LOGICAL_HEIGHT / 2 ± 偏移`，以后再改分辨率不用逐个找。
3. `src/scenes/TitleScene.ts`（全部是 1024×576 设计坐标，约 40 个数字、30 行）：`:84/:92` 按钮 y 220/308、`:211` 按钮 x 512；`:117–118` 萤火虫范围 968/454（→ `LOGICAL_WIDTH − 56`/`LOGICAL_HEIGHT − 122`）；`:138` 阴影 (156,46,712,500)；`:142` 面板 nineslice(512,288,704×496)；`:148–159` 面板矩形 170/50/684/476、178/58/668/96、四角 170/846×50/518；`:162/:173` 标题 (512,91)/(512,136)；`:184–188` 分隔线 244–490/534–780、y 155–163、x 507/511；`:191/:199` 页脚 y 491/514；`:275–290` 上次结算框 (244,370,536×92)、文字 (512,398)/(512,429)；`:301` (262,383)；`:317` `322 + index*128`；`:319/:327/:337` y 411/438/407–447。改法：全部 x −32、y −18（704×496 面板放得下，纵向 28–528）。省事做法二选一：① 定义 `TITLE_OFFSET_X = (LOGICAL_WIDTH − 1024) / 2`、`TITLE_OFFSET_Y = (LOGICAL_HEIGHT − 576) / 2` 加到每个字面量上（约 40 处）；② TitleScene 相机 `setScroll(32, 18)`、背景放在设计中心 (512,288)，侧边暗条/萤火虫改用设计尺寸 1024×576（约 5 处，输入坐标随相机自动换算）。`:107` 背景 `bg_title` 是 1024×576：按 1:1 放中心会自动裁掉左右各 32、上下各 18；**不要缩放到 0.9375**（像素会糊）。
4. 素材：`public/assets/backgrounds/` 6 张都是 1024×576（只有 bg_title 在用，其余 5 张零引用）；960×540 下裁边即可，或以后按 960×540 重出。`ui_menu_panel` 64×64 九宫格不受影响。
5. 世界与玩法影响（不改代码，需用户知道）：一屏面积 −12%（半屏宽 256→240、半屏高 144→135 逻辑像素）。普通敌人 `aggroRangePx: 240`（`src/systems/combat/enemyRoster.ts:28/37/46`）正好等于新半屏宽；Boss 警戒 `DEMO_BOSS_AGGRO_RANGE_PX = 280`（GameScene.ts:241）、出生安全距离 260（I40）都大于半屏宽——屏幕外的敌人先发现玩家的情况会略多。地形裁剪按相机自动算；GameScene 没有 `setScrollFactor(0)` 的屏幕坐标元素。
6. 测试：`tests/game.test.ts:19–20` 期望 1024/576 → 960/540；`:23` `LOGICAL_HEIGHT % TILE_SIZE === 0` 会失败（540/16 = 33.75），改为只断言宽度整除并注明高度不是整格；`:29–32` integerZoomFor 用例 (1024,576)/(2048,1152)/(3072,1152)/(2047,4000) → (960,540)/(1920,1080)/(2880,1080)/(1919,4000)；`:48–51` displayZoomFor (1024,576)/(2048,1152) → (960,540)/(1920,1080)，(3000,1000)/(1366,768) 仍为 1；`:54–57` 标题「装不下 1024×576」与 `400/576` → 960×540、`400/540`；`:77–78` cameraBoundsFor 是纯格数换算，不用改。`tests/terrainChunks.test.ts:105` 用例标题「512×288」→「480×270」，其余按常量推导、`:133` 平移 480 仍成立。`temp/qw/cp5_browser_helpers.js` 的 `__qw_w2c` 写死 1024/576，浏览器实测前要改成读 `g.scale.width/height`。
7. 文档：`docs/第一层Demo正式设计.md:207`（1.2 正文更新分辨率与可见格数）、`docs/ASSET_GUIDELINES.md:7`、`AGENTS.md`「工程与验证」第一条的 1024×576。
8. 改动量估算：代码约 5 个文件、60–70 处（scaling 3、UIScene 13、TitleScene ~40＋背景处理、双重居中 1–2、测试 ~15）；纯坐标平移，半天内能改完；风险在 TitleScene 漏改和 UI 叠层，改后要按本节基线图逐张对比 1920×1080 与 1280×720。

### 2026-11-27 · 1.2 第 1 步：960×540 收尾＋铺满窗口＋全屏

- 范围：核对 19:28–19:30 已改的 960×540（scaling/config/UIScene/TitleScene/GameScene/terrainChunks＋两份测试，按上节清单逐项对过；TitleScene 改为「1024×576 设计画布＋相机滚动 (32,18) 居中裁边」而不是逐个改坐标，等效）；新增用户 19:42 要求的铺满与全屏。未提交。备份 `temp/qw/backup/v12_fill/`（960×540 本身的备份在 `v12_res/`）。
- 改动：
  - `src/game/scaling.ts`：`displayZoomFor` 改为 16:9 铺满（`min(宽/960, 高/540)`，允许小数倍；与整数的差 < `INTEGER_ZOOM_EPSILON`=1e-6 时取整数并标 integer）。`integerZoomFor` 保留未用。
  - 新增 `src/game/fullscreen.ts`：`isFullscreenToggleKey`（只认物理 KeyF，忽略重复与 Ctrl/Alt/Meta）、`toggleFullscreen`、`installFullscreenHotkey`（window 原生 keydown，保证在用户手势内请求全屏）。F 在游戏里未被占用（WASD/E/Q/R/C/H/Tab/Esc/1-6/Enter/T/L 已查）。
  - `src/game/config.ts`：`scale.fullscreenTarget: 'app'`（全屏的是 #app，flex 居中与黑底不变）；`index.html` #app 加黑底。
  - `src/main.ts`：zoom 守卫改为按新 `displayZoomFor` 重算并在进出全屏时立即重算；装 F 键监听。
  - `src/scenes/UIScene.ts`：暂停菜单加第 4 个按钮「全屏 / 退出全屏（F）」，面板加高 56（顶边不动）。`src/scenes/TitleScene.ts`：两个入口按钮与上次结算框之间加一行可点的「按 F 全屏 · 点此切换」（进出全屏时文字切换）。
  - 测试：`tests/game.test.ts` displayZoomFor 用例改为铺满语义（整数倍、8 种窗口至少一边贴满且不超出、非 16:9 留黑边）；新增 `tests/fullscreen.test.ts`（3 条）。
  - 文档：正式设计第 1 行版本说明、§9 分辨率行、§12 记录、新增 §14「1.2 画面/UI 升级」裁定表；`docs/ASSET_GUIDELINES.md` 两行；`AGENTS.md` 工程第一条。
- 检查：tsc 19:57:30 Found 0 errors（之后只改文档）；重写 vite.config.ts 触发全量 Start at 19:58:37：Test Files 57 passed、Tests 849 passed（基线 56/842 ＋ fullscreen 3 ＋ displayZoomFor 用例净增 4），vitest.json success=true。
- 浏览器（http://localhost:5174/ ，自动化窗口 987×639）：画布 987×555（zoom 1.028125，宽贴满，上下各 42 黑边）；1366×768 iframe → zoom 1.4222、画布 1365×768 贴满；1920×969 → 1.7944、1722×969 贴满高；1920×1080 → 整数 2、1920×1080 满屏（resize 后由去抖＋下一帧刷新生效）。小数倍下鼠标换算实测：真实左键点在 (700,200) 后 GameScene `activePointer` 逻辑坐标 (680.75,153.67)/世界坐标 (1356.38,1277.84) 与按画布矩形手算的值完全一致，手枪按该方向开火；暂停菜单「继续」「全屏」按钮真实点击命中。全屏：真实 F 键（isTrusted、userActivation 有效）与标题/暂停的全屏按钮都调用了 `#app.requestFullscreen()`，但自动化 Chrome 一律回 `fullscreenerror`（"not granted"，自动化环境拒绝全屏权限），**真实全屏效果需用户在自己浏览器里按 F 验证**。
- 未做：960×540 旧 UI 下的 08 Boss 战/09 结算/10 教学截图——下一步 UI 全部换成 D 轻量版，改为在 UI 接入后统一拍「之后」图（与 `基线_1.1/` 同编号对比），旧 UI 的这三张不再补。

### 2026-11-27 · 1.2 第 2 步：UI「D 轻量版」接入

- 范围：用户 19:37 拍板的 D 轻量（B 布局＋D 荧光洞穴外观，平滑中文字体，红色血条），覆盖 HUD、快捷栏、背包制作、标题、暂停、结算、死亡、长按 R、教学面板、E 提示、Boss 条、已锁定标记。只换外观与布局，逻辑与 registry 契约不变（`ui.interactPrompt` 仍是「[E] …」、`ui.objective/ui.region` 原文不变）。未提交。备份 `temp/qw/backup/v12_ui/`。
- 新文件：`src/game/ui/caveTheme.ts`（纯逻辑：D 配色、字体栈 `"Microsoft YaHei","PingFang SC","Noto Sans SC","Source Han Sans SC",sans-serif`、文字样式、`HUD_LAYOUT` 与 `hotbarGeometry`、岩板轮廓/杂点/苔藓的确定性生成）；`src/ui/caveSkin.ts`（Phaser：岩板/晶簇/符文键帽画成运行时纹理并按尺寸缓存、台阶发光框、已锁定晶片、像素进度条、文字发光补 padding）；`tests/caveTheme.test.ts`（8 条：布局在画面内且互不重叠、快捷栏几何、目标前缀、字体栈且两场景不再用 monospace、血条为红、随机/轮廓/杂点/苔藓确定性与边界）。不写任何 PNG，Canvas/WebGL 都能显示（`Graphics.generateTexture`）。
- 改动：`src/scenes/UIScene.ts`（按方法整段换外观：快捷栏 40px 晶槽嵌带苔岩架、选中格发光＋顶部小晶簇、「场上」苔字、预备中锁定格 4 枚晶片＋「已锁定」；左上状态板＝红色血条＋数值、区域名、目标（换行时板子加高）；右上点数板＝点数＋击杀·资源（黄桃形态第三行）；Boss 条居中靠上、红晶两端、台阶红光；E 提示＝符文键帽＋文字；暂停/结算/死亡/背包/教学都换岩板＋晶簇；HUD 底部两行长说明移到暂停菜单，HUD 只留一行入口提示；背包打开时隐藏上方 HUD 与 Boss 条）；`src/scenes/TitleScene.ts`（岩板面板、发光标题、岩质按钮＋符文键帽，坐标仍是设计画布）；`src/game/depths.ts` 新增 `UI_DEPTH.minimap 28 / hudBackdrop 29 / hudOverlay 34`，`tests/depths.test.ts` 同步。
- 检查：tsc 20:37:27 Found 0 errors；全量 Start at 20:37:30：Test Files 58 passed、Tests 857 passed，vitest.json success=true。
- 浏览器（1920×1080 同源 iframe，整数 2 倍；setTimeout 驱动）：标题→L 正式局→Tab 背包（4 行库存、13 条配方、点数不足显示红价）→右键预备火瓶后按 2 切格（`ui.lockedSlot`=0、选中=1，锁定标记留在 1 号格）→Esc 取消预备→Esc 暂停（四按钮＋按键说明）→继续→自动驾驶走到 Boss（Boss 条显示）→击杀→出口 `[E] 离开第一层（结算）`→E 结算→Enter 标题→T 教学（教学面板）。两次完整通关都 settled，控制台无报错。
- 截图：`temp/画面讨论/UI_D轻量_之后/` 01 标题、02 正式局 HUD、03 背包与制作、04 预备已锁定、05 暂停菜单、06 Boss 战、07 结算、08 教学（对照 `基线_1.1/` 同类图）。截图办法：宿主页 `temp/qw/v12_res_host.html`＋`temp/qw/v12_host_helpers.js` 合成→`browser_download_file` 存到 `C:/Users/XLAIWASHI/.quickwork/profiles/social-2d2ff2510f93/downloads/`→`file_copy` 到项目。
- 未做/未实测：死亡界面只验证了创建与显示逻辑未改，外观没有在浏览器里实际死一次截图；字体文件未打包（系统字体栈）。

### 2026-11-27 · 1.2 第 3 步：圆形小地图

- 范围：用户 19:42（圆形、左上或左下）＋19:53 默认标记范围（只标玩家、出口〔Boss 死后〕、Boss 区方向；不标敌人/桃金/补给）。放在左上 `HUD_LAYOUT.minimap`（8,8,104×104），与 D 轻量状态板不冲突。未提交。备份 `temp/qw/backup/v12_minimap/`。
- 新文件：`src/game/ui/minimap.ts`（纯逻辑：`MINIMAP_CONFIG` 圆心 (60,60)、半径 48、每格 2 逻辑像素、迷雾揭开半径 12 格；`classifyTerrain`/`buildMinimapTerrain` 墙/地/浅水/深水一字节一格；`ExplorationGrid.reveal` 只返回新揭开的格子；`minimapMarker` 圆内按比例、圆外贴圆边并给方向角）；`tests/minimap.test.ts`（5 条）。
- 改动：`src/scenes/GameScene.ts` 开局写 `scene.minimapTerrain`（只读快照，紧跟 `scene.mapSize`）；`src/scenes/UIScene.ts` 新增小地图：深色圆底→1 格 1 像素的 RenderTexture（放大 2 倍、`GeometryMask` 圆形裁切、跟随玩家脚点平移）→标记 Graphics（玩家暖色点＋朝向短线；Boss 区红色、出口金色，圆内菱形、圆外圆边小三角）→暗岩外环纹理（`caveSkin.minimapFrameTexture`，上沿荧光苔、右下小晶簇）；只在走进新格时把新揭开的格子用一次 draw 增量画进贴图；背包/暂停/结算时隐藏；GameScene 重开（新地形对象）时重建贴图与迷雾。registry 只读调试键 `ui.minimapVisible/ui.minimapRevealed/ui.minimapMarkers`。
- 检查：tsc 20:54:18 Found 0 errors；全量 Start at 20:54:17：Test Files 59 passed、Tests 862 passed。
- 浏览器（1920×1080 iframe，seed 8）：开局揭开 489 格、标记 ["boss"]（Boss 区在圆外 → 圆边红三角）；按 D 1.5s＋S 1.2s 后 780 格；Tab 背包 / Esc 暂停时 `ui.minimapVisible`=false，恢复后 true；自动驾驶打 Boss 期间揭开到 5466 格，Boss 死后 `scene.exitActive`=true、标记变成 ["exit"]；E 结算后小地图隐藏；本局 settled（第三次完整通关）。截图 `temp/画面讨论/UI_D轻量_之后/09_小地图_1920x1080.png`。

### 2026-11-27 · 1.2 第 4 步：光影第 1 步

- 范围：用户 19:40 通过的光影方向（`temp/画面讨论/光影样图/`），按 AI工作记忆 §2 的 Phaser 路线实现；只接现有地形与物件，不换瓦片、不用 Light2D。未提交。备份 `temp/qw/backup/v12_light/`。
- 新文件：`src/game/lighting/lightingConfig.ts`（纯逻辑：全部参数、衰减 (1−d/r)^1.5、渐变色阶、视野裁剪、火光半径与闪烁、荧光地表帧→光源种类）；`src/world/LightingLayer.ts`（与视野同大的光照 RenderTexture：每帧填环境色→把视野内光源的按色预生成径向渐变 ADD 上去→整层 MULTIPLY；WebGL 下另有 ADD 发光层（核心光晕 r×0.35＋很淡的整圈 wash）、45 个 ADD 孢子粒子（视野内出生、在世界里上飘）、camera.postFX 泛光＋暗角 0.5＋轻微青色调色矩阵；Canvas 只保留光照贴图）；`tests/lighting.test.ts`（5 条）。
- 改动：`src/world/SpriteFactory.ts` 只额外记录荧光地表里帧 1/2/7 的格（`glowTiles`），选帧与绘制不变；`src/scenes/GameScene.ts` 建图后创建 LightingLayer（`?lighting=0` 可关闭对照）、每帧在 update 里喂玩家位置、火区（interactionWorld.fireZones）与世界时间（暂停时不动）；`src/game/depths.ts` 新增 LIGHT_MAP 30 / LIGHT_GLOW 31 / SPORE 32（实体之上、两段式指示层 39 与 E 提示 40 之下，指示线与交互提示不被压暗），`tests/depths.test.ts` 同步。
- 光源：玩家暖光 110px（不画核心光晕，只加 0.16 wash，避免冲白）；荧光地表晶点（帧 2/7）48px 蓝青、小亮点（帧 1）22px 青绿；火区 半径×1.6＋16 橙色、两路正弦闪烁 ±12%。灯笼 64px 参数已备但地图里还没有灯笼物件；高茎荧光/球茎/蘑菇/垂藤的光要等瓦片 v2 装饰物接入后加。斜光束未做（可选）。
- 环境光取舍：样图 (0.16,0.22,0.27) 是按瓦片 v2 更亮的地面定的，套在 1.1 暗色地表上光圈外几乎全黑；现用 (0.30,0.40,0.46)，样图值保留为 `ambientForTilesV2`，接瓦片 v2 后切换。
- 检查：tsc 21:07:54 Found 0 errors；全量 Start at 21:12:19：Test Files 60 passed、Tests 867 passed。
- 浏览器（1920×1080 iframe，WebGL，seed 8）：`scene.lighting`={enabled:true, webgl:true}，相机 postPipelines 3 个；出生点视野内光源 8、核心光晕 7；两段式右键扔火瓶后火区 1 个、光源 9；控制台无报错。帧率（自动化窗口 setTimeout 驱动）有光影 45/51、`?lighting=0` 45/52，几乎无差别。截图 `temp/画面讨论/光影_之后/`：00 无光影（lighting=0）、01 有光影、02 火瓶火光。

### 2026-11-27 · 1.2 第 5 步：水面 shader

- 范围：没有旧源码，按 AI工作记忆 §8 11-26 22:51 的记录（整片水一个连续表面：圆角＋亮边、焦散、离岸越远越深、蓝绿色；涟漪、冻结/解冻；跟随世界时间）和瓦片 v1/v2 README 约定重新实现。只换显示，不改碰撞与冻结规则。仅 WebGL；Canvas 不建，保留原静态水瓦片与旧冰面方块。未提交。备份 `temp/qw/backup/v12_water/`。
- 新文件：`src/game/water/waterSurface.ts`（纯逻辑：`buildWaterData` 多源 BFS 求离岸距离、深度编码（浅水按离岸 1→5 格线性加深到 0.72，深水 1）；`RippleQueue`（上限 8、寿命 1.3s、按世界时间老化）；`WaterWakeTracker`（落水＝空中→落地且在水上、走水＝在水里移动进入新格或每 420ms、瓶子在水面上空消失＝碎在水上）；`stepIceLevels`（冻结 450ms、解冻 700ms 渐变）；`waterDebugViewOf`（只认 `?debug=1&water=depth|mask`））；`src/world/WaterSurface.ts`（Phaser：1 格 1 像素的数据贴图 R＝水、G＝深度、B＝冰，线性采样、×16 铺在世界上，挂自定义 PostFX 管线 `WaterSurfacePostFX`：阈值得到圆角软岸线、贴岸亮边、3 层迭代焦散、细噪声闪烁、浅→深蓝绿渐变、涟漪环、冰面（浅青白＋颗粒＋裂纹，同样保留软岸线）、两种调试视图）；`tests/waterSurface.test.ts`（7 条）。
- 改动：`src/scenes/GameScene.ts`（建图后 `WaterSurface.tryCreate`；每帧 `updateWaterSurface` 喂世界时间、玩家与场上道具位置/空中状态、`surfaceGrid.frozenTiles`；有 shader 时不再画旧的冰面方块；shutdown 时销毁并移除数据贴图；registry 只读 `scene.water`）；`src/game/depths.ts` 新增 `WATER_SURFACE_DEPTH = 0.5`（地面 0 之上、墙顶 1 与冰/墙脚阴影 2 之下），`tests/depths.test.ts` 同步。
- 踩坑：最初用 `Phaser.GameObjects.Shader` + iChannel0 采样，实测采样恒为 0（贴图没绑定上，原因未查清），改为 Image＋PostFX 管线（uMainSampler 就是数据图本身）后正常。
- 检查：tsc 21:41:58 Found 0 errors（之后只改了 shader 字符串里两处系数，watch 未报错）；全量 Start at 21:41:59：Test Files 61 passed、Tests 874 passed，vitest.json success=true。
- 浏览器（1920×1080 iframe，WebGL）：教学深水池 9 格显示为圆角连续水面并有焦散；冰瓶两段式右键扔进池子 → `scene.water.frozen`=9、碎瓶起 1 个涟漪，冰面渐变出现，冰层到期后回到 0；正式图 seed 8 水格 1181，A* 走进浅水最多同时 5 个涟漪；Esc 暂停期间 shader 时间不变（12.5149→12.5149），恢复后继续；`?debug=1&water=depth` 显示深度＋格线。控制台无报错。
- 截图 `temp/画面讨论/水面_之后/`：01 教学深水池、02 正式图浅水走水涟漪、03 调试深度＋格线。
- 未做：鼠标点击起涟漪（记录里的预览有此调试功能，游戏里没有对应玩法，未加）；浮萍（接瓦片 v2 时加）；慢动作 35% 未单独测（时间取 worldNow，与其他世界动画同源）。

### 2026-11-27 · 1.2 第 6 步：瓦片 v2 接入（＋用户 21:47/22:10 水面重做并入）

- 范围：用户 21:31 批准「按 v2 现在的样子接」`temp/画面讨论/瓦片_v2/`（三主题绿法、只用深蓝灰岩墙＋苔边、18 个装饰精灵全接）；21:47 把「水面重做」并入本步、22:10 修正水位只低 1/3 格。只改显示与湖内地形回填，不改玩法规则/碰撞语义。未提交。备份 `temp/qw/backup/v12_tiles/`。
- 素材：`public/assets/terrain/v2/terrain_v2_ground|wall|decal|sprites.png`（瓦片_v2 原图原样复制，用户批准的原创程序绘制素材；生成脚本仍在 `temp/画面讨论/瓦片_v2/draw_tiles_v2.py`）；登记在新文件 `src/assets/terrainV2.assets.json`（不进 src/data），`AssetLoader.TERRAIN_V2_ASSET_SOURCES` 按 manifest 真实加载、URL＝assetUrl(path)＋BASE_URL，不生成占位——缺失/加载失败时 GameScene 回退 1.1 地形并在 registry `scene.tilesV2.reason` 写 `textures_missing`。`publicAssets.generated.json` 由 assets:manifest 的同一个函数重新生成（本环境跑不了 npm：临时测试文件调用 `writePublicAssetsManifest()` 一次后删除，22:10:50），现含 4 个 v2 文件。
- 新文件：`src/systems/map/tilesV2.ts`（纯逻辑：帧表、双网格 code/选帧〔code15 主帧 30%、直边 50/50〕、主题→材质与湿泥/墙继承、深墙距离与压暗、扁墙〔1 格高横向通道〕、正面/阴影编码、墙层与水层光照合成、发光/墙边调色板、点缀与装饰精灵分布）；`src/world/TerrainV2Layer.ts`（每 16×16 格块用 Blitter 画 地面/点缀/浮萍/阴影＋正面/墙顶，ADD 发光与墙边保底层；装饰精灵按实际尺寸切帧；输出光源与墙/水光照遮罩）；`src/game/tilesMode.ts`（`?tiles=v1` 回退）；测试 `tests/tilesV2.test.ts`（19 条）、`tests/waterV2.test.ts`（5 条）。
- 改动：`SpriteFactory.createTerrainLayer` 加 `collisionOnly`（v2 只建隐藏碰撞体；无 shader 时显示 1.1 静态水）；`GameScene`（建 v2 层、保护区＝出生 4 格＋已建交互物/敌人/资源/出口等对象 2 格＋Boss 入口/落点、Boss 腔内部不放精灵；PRE_RENDER 做 Y 排序＝玩家/敌人/Boss/装饰按脚点；v2 分块按 worldView＋48px 余量显隐；Blitter 参与显隐）；`LightingLayer` 支持 v1/v2 两套参数＋墙层/水层遮罩；`lightingConfig` 新增 `LIGHTING_V2`/`LIGHTING_PROFILE_V1/V2`（v2：衰减平方、光晕 0.20×exp(−(d/0.42r)²)、玩家 (1,0.56,0.20)＋橙色光晕 0.24、墙边保底 0.70、暗角 0.38、泛光 0.45、孢子 34；环境/墙/水层先按 README 的 (0.21,0.36,0.36)/(0.36,0.42,0.50)/(0.5,0.58,0.68)，22:4x 按主对话转达「有光照太暗」对照光影样图实测后上调为 (0.28,0.48,0.48)/(0.46,0.54,0.64)/(0.66,0.74,0.84)：同位置有光照截图均值从 (16.8,29.6,29.9) 升到 (17–19,33–39,35–42)，样图 (17.7,46.0,40.8)，约七八成；水岸北沿亮边提亮）；`depths.ts` 新增 v2 层级与 `ySortDepth`；`WaterSurface` shader 重写（见下）；`waterSurface.ts` 新增 `WATER_BANK`/`WATER_LOOK`/`classifyBankPixel`；`hydrology.ts` 新增 `fillLakeCauseways`/`fillEnclosedLakeIslands`，`layerOneGenerator` 在补岸线前后调用；`tests/depths.test.ts` 同步。
- 层级：地面叠层 0 → 水面 shader 0.5 → 点缀 0.6／浮萍 0.62 → 墙脚阴影＋墙正面 4 → Y 排序带 9–9.98（玩家/敌人/Boss/装饰）→ 墙顶 10.5 → 空中投掷物 11、特效 12–13 → 光照 30、发光 30.2、墙边 30.3、光晕 31、孢子 32。v1 路径层级不变。
- 水面重做：shader 不透明（岸线＝数据图线性插值 0.5 等值线，外 discard、内 alpha 1，水格下不再画任何旧水帧/地面帧——v2 下水格只有湿泥双网格边角垫在岸线下）；深暗靛蓝/深青、离岸越远越暗、贴岸内阴影、淡细波纹与稀疏闪点，不画焦散/水底；南向岸 5px 苔石/土崖面＋3px 接触暗影、东西 2px 侧沿、北岸 1px 亮边；冰面同为连续一片（B 通道线性插值）；涟漪、冻结/解冻、暂停、debug 视图保留。与 11-26 那张预览的差别：预览是半透明亮蓝绿＋焦散、能看到水底；现在按用户 21:47 改为近不透明的深色池塘、有岸沿高差、无焦散。
- 湖内空洞：原因是湖全是浅水，路线/支路之后按地板开挖穿湖、节点保护区（半径＋2）不放水，留下 2–5 格宽的地板条与小块。回填规则：保护区外、只经过地板 ≤3 格就在相对两侧（南北或东西）碰到水的地板 → 浅水（最多 4 轮）；四邻全是水、≤64 格的非水小块 → 浅水；都受原水量预算约束。浅水可走，连通不变。
- 检查：最后源码改动 22:43:48（光影/水岸亮边调参），tsc 22:43:48 Found 0 errors；重写 vite.config.ts 触发全量 Start at 22:54:10：Test Files 63 passed、Tests 898 passed，vitest.json success=true（基线 21:48:53 61/874；中间 22:24:10 也是 63/898）。
- 多 seed 1–20（浏览器 import 生成器只读计算，2.1s）：20/20 failures 0、无回退（seed 3 两次尝试，同改前）、可达格＝可走格、深水 0、封闭小岛 0（含保护区内保留的 0 个）、遭遇 65–67、交互物 6。
- 浏览器（1920×1080 同源 iframe，WebGL，setTimeout 驱动，真实键鼠＝向 iframe 派发 KeyboardEvent/MouseEvent）：`/?seed=8` 标题 L→WASD 走一段（位移 (1256,1336)→(1290,1274)）；无参数地址 Enter→新种子 3491502841 走一段；Boss 区：传送到 Boss 入口后真实 W 走进 Boss 腔（region＝Boss 区域，Boss 出招）、左键开枪；教学 T→走一段；冰瓶两段式右键扔进教学深水池 → frozen 9、冻结过渡截图。全程控制台 0 报错。`scene.tilesV2`：seed 8 Blitter 652、Bob 64198、点缀 1025、装饰精灵 314（18 种里 15 种在本图出现，seed 8/1/2 合计 18 种全有，测试钉住）、光源 43、扁墙 109；保护对象落在墙顶遮挡格 4 个（`scene.tilesV2Covered`）。
- 性能：显示对象 seed 8 v2 5752（其中约 4.6 千是隐藏碰撞体）对 `?tiles=v1` 38552；教学 316。帧率（自动化 setTimeout 驱动，仅作相对比较）v2 47/47/51/51、v1 47/47/50/50、教学 49–52，与第 4 步 45/51 持平。没有用 RenderTexture 烘焙（Blitter 已足够）。
- 截图（22:45–22:52 调光后全部重拍）：`temp/画面讨论/瓦片v2_接入后/` 01 岩窟、02 荧光菌林、03 地下水域、04 水边、05 窄通道（扁墙）、06 教学场（均为同位置「1.1／v2 无光照／v2 有光照」三联）、07 Boss 腔；`temp/画面讨论/水面_v2/` 01 正式图湖岸（无/有光照）、02 教学深水池（无光照/有光照/冻结过渡中）。「改前」水面用第 5 步存档 `temp/画面讨论/水面_之后/` 与用户 21:47 截图（旧 shader 已替换，未保留可切换的旧版）。
- 未做/待用户：见问题清单 §6「1.2」11–22。旧 1.1 地形选帧（`?tiles=v1`）与旧素材都保留，等用户确认再删。

### 2026-11-27/28 · 1.2 打磨（用户 22:57：冰面 / 岩面 / 墙顶挡人 / 灯光）

- 范围：用户验收 1.2 第 6 步后拍板——穿湖路线变浅水、涉水通过**接受**；另做 4 项打磨（仍属 1.2，不改玩法规则/碰撞/地图生成可走性）。`?tiles=v1` 回退与旧素材按用户意思暂不删。未提交。备份 `temp/qw/backup/v12_polish/`（含 v2 四张 PNG、draw_tiles_v2.py、三份 docs、AI工作记忆）。基线 tsc 22:43:48 0、全量 22:54:10 63/898。按 a→b→c→d 串行，每项 tsc 0＋单独触发全量＋浏览器实测＋同位置前后对比图后再做下一项。
- **a 冰面像冰**（`src/game/water/waterSurface.ts` 新增 `ICE_LOOK`＋`iceInterior/iceRevealThreshold/iceCoverage`；`src/world/WaterSurface.ts` shader）：冰仍由 B 通道线性插值成连续一片（无格线）；世界坐标程序生成：厚薄不均（深度×0.7＋两层噪声，薄白 (0.80,0.91,0.95)→厚深青 (0.30,0.57,0.70)）、两层 Voronoi 细裂纹（主 21px/细 8px，按噪声只显示部分边，下方 1px 暗影）、贴岸霜白边（岸线 0.5→0.76）、斜向「/」反光宽带＋细线（周期 52px）、稀疏气泡；冻结/解冻从岸向内扩散（每像素阈值＝离岸程度与噪声混合，冰缘一道霜白），冰层 level 仍按 freezeMs 450/thawMs 700 渐变。Canvas 回退不变。检查：tsc 23:18:07 0；全量 Start 23:22:32 63 文件/901 通过（新增 3 条在 tests/waterV2.test.ts）。浏览器：教学深水池两段式右键扔冰瓶（真实键鼠派发）冻结 9 格；扩散序列像素统计——冻上的像素 0/150/300/450ms 占 10/21/70/82%，其中贴边 10px 内的占比 56/45/25/24%（先岸后心）；站 6 格外扔、等状态解除后按 D 从 x660 走过冰面到 x814（走冰规则不变）；17.6s 后自动解冻；控制台 0 报错。图：`temp/画面讨论/1.2打磨/a_冰面_教学深水池_改前改后_扩散序列.png`（改前图是临时把备份 shader 换回拍的，拍完已换回）。
- **b 岩面和墙拉开**：瓦片脚本复制为 `temp/画面讨论/瓦片_v2.1/draw_tiles_v2_1.py`（README 同目录），只改「岩面(苔斑)」：新调色板 r0–r4 暖灰褐 `#2f2a22 #443c31 #574d3f #6c604f #8a7b64`、卵石/南沿换 r 色、每变体多 1–2 处苔斑（独立随机源）；脚本自检其余材质/墙/点缀/精灵与 v2 逐像素相同（地面.png 只有第 16–47 行变化）。`地面.png` 覆盖 `public/assets/terrain/v2/terrain_v2_ground.png`（同名，manifest 无需重生成；浏览器读纹理像素确认新色 (87,77,63) 已加载）。`src/systems/map/tilesV2.ts`：新噪声 `MATERIAL_NOISE.rockScale 0.4`（2 层 fbm）＋`ROCK_PATCH`（岩窟 rock<0.42 且 patch<0.62；无主题 rock<0.30 且 patch<0.45），`themeMaterial` 加可选 rock 参数——只改显示用材质分配。120×80 开阔测试图（seed 42/8/5）岩面连通块平均 95–111 格→14–26 格（无主题 21–25→8–9）、面积 30–34%→24–28%；新测试钉住平均≤20、最大≤260。墙保持深蓝灰＋苔边。检查：tsc 23:28:31 0；全量 Start 23:35:38 63/902 通过。图（seed 8 岩窟 (169,42)／菌林 (16,17)／水域 (19,44)／教学场 (20,12)，改前改后同位置）：`b_岩面_三主题＋教学场_无光照_改前改后.png`、`b_岩面_三主题＋教学场_有光照_改前改后.png`。
- **c 墙顶挡人**（主对话定默认，待用户确认）：新 `src/game/occlusion/wallTopFade.ts`（纯逻辑：`WALL_TOP_FADE`、`OCCLUSION_OUTLINE`、渐变/判定函数）＋`src/world/WallTopFade.ts`；`TerrainV2Layer` 输出 `wallTopLayers`（墙顶与亮边分块 Blitter）；`GameScene` 加 PRE_RENDER `applyWallTopFade`（在伪高度与 Y 排序之后；registry `scene.wallTopFade`）；`depths.ts` 新增 `WALL_OCCLUSION_OUTLINE_DEPTH` 30.25。玩家脚点（左右各探 5px）所在格被上移墙顶盖住时，以脚点上方 6px 为心的横椭圆（横半径 30px、竖×0.6；14px 内保持最低）把墙顶淡到 35%，淡入 180ms/淡出 260ms；WebGL 用 64×64 渐变图做反相 BitmapMask，只挂在玩家附近的墙顶/亮边分块上、强度回 0 时摘掉；Canvas 降级为附近分块整块 alpha（未在真实 Canvas 实测）。交互物件/资源点/掉落/场上道具/敌人与训练靶/出口/Boss 的脚点格被盖住时，画 4 向 1px 浅青描边＋暗色填充的剪影（光照之上、亮边之下，只在被遮时显示，120ms 渐显渐隐）。检查：tsc 23:51:32 0；全量 Start 23:53:51 64 文件/907 通过（新 tests/wallTopFade.test.ts 5 条＋depths 一项）。浏览器 seed 8：(158,48) 墙顶下 strength=1、挂遮罩 8 块；真实 S/W 键走进走出 strength 0→0.18→0.55→0.92→1 / 1→0.74→0.49→0.23→0，碰撞不变；4 个被遮保护点（资源 (91,61)、发光蘑菇 (90,41)/(116,73)、古代残骸 (77,16)）剪影都可见。帧率（setTimeout 驱动，相对值）挂遮罩 37–47、不挂 50–55。图：`c_墙顶挡人_玩家淡出＋4个被遮保护点_改前改后.png`（改前＝临时换回备份 GameScene 拍）。
- **d 灯光再调亮**（`src/game/lighting/lightingConfig.ts` `LIGHTING_V2`）：环境 (0.28,0.48,0.48)→(0.34,0.61,0.59)；墙层 (0.46,0.54,0.64)→(0.48,0.57,0.67)（只略提，墙地分界更清楚）；水层 (0.66,0.74,0.84)→(0.68,0.77,0.87)（水仍深色）；调色 (0.95,1.01,1.05)→(0.95,1.02,1.04)；玩家光/光晕/泛光/暗角不变。同位置有光照整屏均值 G：岩窟 36.1→42.1、菌林 36.0→41.5、水域 36.1→42.4、湖岸 (127,22) 37.0→41.8（样图 45.9，约九成）；教学场 42.7→50.4。玩家区域（32×40）最亮 161–162→166–167、无纯白像素；偏蓝暗像素（水＋墙）B 41.9→43.2。检查：最后源码改动 00:06:03（注释），tsc 00:06:04 0；**全量 Start 00:06:06 64 文件/907 通过**。图：`d_灯光_四处同位置_改前改后_均值.png`、`d_灯光_湖岸同位置_改前改后.png`（湖岸改前＝临时换回备份 lightingConfig 拍）。
- 收尾冒烟（d 之后）：`/?seed=8` L、无参数地址 Enter（新种子 1843616228）、教学 T 各走一段，控制台 0 报错，帧率 47/47/51/51、教学 49–52（与第 6 步持平），显示对象 seed 8 5771。
- 未做/待用户：问题清单 §6「1.2」23–30。没做：删 `?tiles=v1` 与旧素材、玩法 1.3、git 提交。辅助脚本 `temp/qw/v12_polish_helpers.js`，换回备份拍「改前」用的暂存在 `temp/qw/v12_polish_stash/`。

### 2026-11-28 · 水体规则（浅水可冻＋深水＋地下海；1.3 先行）

- 范围：用户 11-28 09:47 批准「浅水可冻＋大水体内生成深水」、09:51 批准「地图一侧的地下海」（正式设计 §6/§8 已改，§15 记录）。未做：其他 1.3 玩法、删 `?tiles=v1`、提交。未提交。备份 `temp/qw/backup/v13_water/`（扁平命名 `a__b__c`）。基线：用户 09:49 重启 watch，全量 Start 09:49:30 64/907。
- 新文件：`src/systems/map/deepWater.ts`（湖深水：水体标号、最大全水正方形、切比雪夫离岸距离、5×5 开运算、占比上限、保护掩码、深水当不可走 0-1 BFS 清浅水通道）；`src/systems/map/undergroundSea.ts`（选边/深度、节点区域让出、弯曲海岸线绕开保护区成岬角、贴岸礁石、每段海岸一条通道、深海越界算海）；测试 `tests/deepWater.test.ts`（9）、`tests/thinIce.test.ts`（5）、`tests/undergroundSea.test.ts`（4）。
- 改动：`mapConfig.ts`（`lakes.hydrology.deepWater`、`lakes.hydrology.sea` 及校验）；`layerOneGenerator.ts`（海带预留→节点平移、relax 后写海带与通道、回填预算加海带面积、湖内回填后放湖深水与深海、统一可达修复）；`hydrology.ts`（HydrologyResult 加 `deepWater`/`sea`）；`calculators.ts`（`thinIceMinCold`/`thinIceDurationRatio`/`shallowWaterSpeedMultiplier`）；`surfaceGrid.ts`（浅水薄冰 `thin`、`characterSpeedMultiplierAt`）；`GameScene.ts`（玩家速度乘地形倍率，registry `scene.playerStatus.terrainSpeed`）；`waterSurface.ts`/`WaterSurface.ts`（`DEEP_LOOK` 深浅区分＋交界渐变、`SEA_LOOK` 地图边渐暗与远海闪点、uniform `uWorld`）；`minimap.ts`（深水色）。测试断言按批准的规则变化改了 mapHydrology、themeDistribution、layerOneMap 各一处（注释写明）。
- 检查：tsc 10:32:37 Found 0 errors（最后源码改动 10:29）；**全量 Start 10:34:11 67 文件/925 通过**（单独触发，vitest.json success=true）。
- 多 seed 1–20：湖深水 16/20 张有（每张 1–2 个水体、68–363 格），最小浅水环 3；地下海四边都抽到（右 5／下 5／上 6／左 4），海带 1824–3404 格、深海 804–2504 格；可达格＝可走格全部成立，修通道 0 次；attempts 仅 seed 2 多一次、无回退。详见问题清单 §6「水体规则」2、9、10。
- 浏览器（宿主页 v12_res_host.html＋`temp/qw/v13_water_helpers.js`，派发键鼠）：seed 8 浅水按 D 速度 ×0.86（terrainSpeed 0.85）；冰瓶两段式右键冻浅水 29 格薄冰，走上去恢复 1；深海边被挡在最后一格浅水，冻出 14 格深海冰后走上冰面；67 个敌人 804 次采样未站在未冻深水上；教学深水池 9 格冻结、可走过；控制台 0 报错。
- 截图 `temp/画面讨论/水体规则/`：01 湖深水 无光照/有光照/冻结；02 地下海 右(seed8)/下(seed2)；03 上(seed5)/左(seed6)（各无光照/有光照）；04 小地图；05 站在海边往外看；06 早版（交界渐变前）湖＋深海冻结走冰。01 之后又改了远海闪点（更小更暗），02–06 是改前拍的。
- 待用户确认：问题清单 §6「水体规则」4（敌人要不要也吃浅水 ×0.85）、5（深水落物沿用 6 秒搬回）、6（深水冰上的敌人）、7/10/11（深水形状偏方正、上下边海岸岬角处浅水连到地图边、地图外做成渐暗）以及全部工程值。

### 2026-11-28 · 特效 V2 第 1 阶段：紧凑火焰

- 范围：按用户「特效太大、必须更贴合现有像素风格」的要求，先重做持续火区与火焰爆发；结冰素材与逻辑保持不变。采用版本化 V2 文件，不覆盖旧火焰素材，便于回滚。
- 素材：`public/assets/effects/v2/effect_fire_loop_v2.png`、`effect_fire_burst_v2.png` 均为 96×24 透明 spritesheet（4 帧×24×24），实际焰体约 18px；生成候选与浏览器截图只留在 `temp/effects_v2/`，不入库。
- 接入：新增 `src/assets/effectsV2.assets.json` 与 `src/game/effectVisuals.ts`；`AssetLoader` 增加 V2 运行时资产源，`enums` 放行两个纹理键，manifest 重新生成。`GameScene` 火区/火焰爆发切到 V2；一次性特效基准直径乘 0.7、范围爆发乘 0.65、火区直径由半径×1.6 收到×0.95；冰区倍率保持 1.3。
- 检查：`npm run assets:manifest` exit 0（175 files）；`npm run build` exit 0（含 tsc 0 errors，仅有主 chunk >500kB 警告）；`npm test` exit 0，77 文件/1041 测试通过；`npm run validate:assets` exit 1，仍只有既有 `enemy_peach_slime.png` 缺失（170 条目/169 存在/1 问题），不称全绿。
- 浏览器实测（Vite dev＋独立 headless Edge/CDP，真实右键输入）：标题点击开始冒险，快捷栏火瓶两段式右键生成 `fire-1`，`effect_fire_loop_v2:fire_loop` 动画与纹理生效；半径 32px 的火区精灵显示尺寸 60.8px，旧框体约为 102.4px。另在玩家旁触发 V2 火焰循环/爆发并截图，像素硬边、尺寸克制，与现有场景风格一致；控制台无新增报错。
- 未做：枪口闪光、刀光、命中火花、蒸汽/爆炸的 V2 重做；P0 组合击杀/黄桃免疫与文档校正仍待后续阶段。本阶段单独提交，不推送远端。

### 2026-11-28 · 特效 V2 第 2 阶段：紧凑攻击表现

- 范围：重做枪口闪光、刀光、命中火花，延续第 1 阶段的紧凑像素风；只使用 V2 版本文件，旧素材与结冰素材保留。
- 素材：新增 `public/assets/effects/v2/effect_muzzle_flash_v2.png`（48×16，3 帧×16×16）、`effect_slash_arc_v2.png`（96×32，3 帧×32×32）、`effect_impact_spark_v2.png`（48×16，3 帧×16×16），均为透明背景；实际显示直径约 12.6/25.2/14px。生成候选和预览截图只留在 `temp/effects_v2/`，不入库。
- 接入：扩展 `src/assets/effectsV2.assets.json`，`AssetLoader` 自动注册纹理与动画，`enums` 放行三个纹理键，manifest 重新生成。`GameScene` 手枪发射在炮口显示枪焰，近战显示定向刀光，近战/子弹命中增加火花；攻击行为与伤害规则不变。
- 检查：`npm run assets:manifest` exit 0（178 files）；`npm run typecheck` exit 0；`npm test` exit 0，77 文件/1041 测试通过；`npm run build` exit 0（含 tsc 与 manifest，仅有主 chunk >500kB 警告）。上阶段后未再重跑 `validate:assets`，其已知阻塞仍是 `enemy_peach_slime.png` 缺失。
- 浏览器实测（Vite dev＋独立 headless Edge/CDP）：真实左键出手枪，记录到 `effect_muzzle_flash_v2:muzzle_flash` 12.6×12.6px 与 `effect_impact_spark_v2:impact_spark` 14×14px；真实 Q 切刀后左键记录到 `effect_slash_arc_v2:slash_arc` 25.2×25.2px，`pistolHits` 正常增长。暂停放大预览确认三者清晰、无深色边框且尺寸克制；控制台与 Runtime 无报错。
- 未做：蒸汽/爆炸 V2、P0 组合击杀/黄桃免疫及状态文档校正。本阶段单独提交，不推送远端。

### 2026-11-28 · 特效 V2 第 3 阶段：紧凑蒸汽与爆炸

- 范围：重做蒸汽与爆炸，延续紧凑像素风与 V2 版本化策略；结冰素材、旧蒸汽/爆炸素材和已有规则保持不变。
- 素材：新增 `public/assets/effects/v2/effect_steam_v2.png`、`effect_explosion_v2.png`，均为 96×24 透明 spritesheet（4 帧×24×24）。蒸汽云团最大 18px、末帧缩淡；爆炸实际爆发最大 20px。生成候选与浏览器截图只留在 `temp/effects_v2/`，不入库。
- 接入：扩展 `src/assets/effectsV2.assets.json`、`enums` 和 manifest；`GameScene` 蒸汽改用 V2（触发尺寸 36→30px），爆炸纹理切到 V2。沿用第 1 阶段的一次性特效缩放与范围爆发缩放，不改伤害、范围、状态或触发规则。
- 检查：`npm run assets:manifest` exit 0（180 files）；`npm run typecheck` exit 0；`npm test` exit 0，77 文件/1041 测试通过；`npm run validate:assets` exit 1，仍只有既有 `enemy_peach_slime.png` 缺失（170 条目/169 存在/1 问题），不称全绿。
- 浏览器实测（Vite dev＋独立 headless Edge/CDP，真实 Enter 进入第一层）：`effect_steam_v2:steam` 与 `effect_explosion_v2:explosion` 均注册并播放，显示尺寸分别为 21×21px、22.4×22.4px；同屏截图确认透明背景、硬边像素和克制尺寸，控制台无报错。
- 本阶段单独提交，不推送远端。后续仍需 P0 组合击杀、黄桃史莱姆免疫与状态文档校正。

### 2026-11-28 · P0：修复 M1 组合击杀被武器伤害覆盖

- 根因：`KillCreditTracker.recordDamage` 原先每次伤害都覆盖目标记录；`GameScene.damageCombatTarget` 会在致命武器伤害结算前记录该次伤害，使此前的 fire/rule 辅助记录丢失，组合击杀 ×1.5 实际无法触发。
- 修复：`src/game/progression/killCredit.ts` 只记录道具/环境（rule/fire）伤害，武器伤害不再覆盖辅助记录；连锁与上限规则不变。`tests/killCredit.test.ts` 增加两条反例，覆盖场景实际调用顺序和纯武器不产生辅助记录，现 14 条定向测试通过。
- 浏览器实测：绿史莱姆先受 1 点火伤、再受武器致命伤害后仍存活；随后用 9999 近战伤害补刀，`scene.lastKillCredit` 为 `source=melee, multiplier=1.5, awarded=15`，证明组合击杀生效。
- 检查：`npm run typecheck` exit 0；`npm run build` exit 0（manifest 180 files，仅主 chunk >500kB 警告）；`npm test` 单独重跑 exit 0，77 文件/1043 测试通过。此前全量测试与构建并行曾造成 8 个地图重测试超时，未记为通过，单独重跑后通过。
- 未做：`validate:assets` 的既有 `enemy_peach_slime.png` 缺失仍未解决，不称全绿。本阶段只提交 M1 修复，不推送远端。

### 2026-11-28 · 投掷指示线终点与炸弹/爆炸视觉放大（已完成）

- 用户要求：两段式投掷指示线终点跟随鼠标，长度取玩家到鼠标距离，但不超过各道具当前最大预览长度；炸弹与爆炸素材适度放大。
- 方案：投掷/吸引模式改为从实际出手点朝鼠标计算方向，预览距离＝min(出手点到鼠标距离, 原最大预览长度)；仍由墙、瓶子首个命中目标截断，不改变投掷、伤害与使用规则。放置 3×3 与抓钩保持各自规则。
- 视觉：炸弹快捷栏图标由 26px 调到 32px，场上炸弹显示放大到 1.25 倍并同步碰撞半径；V2 爆炸显示单独乘 1.25，不影响其他爆发特效。旧素材与尺寸配置保留，便于回滚。
- 定向检查：`tests/aimPreparation.test.ts` 16/16 通过，覆盖鼠标在范围内、超出上限与重合三种端点距离。
- 浏览器实测：真实右键近处指示线终点与鼠标重合（1296, 1336）；远处指针（1436, 1336）时终点（1416, 1335），长度约 160px，保持原上限；遇墙时指针（1176, 1368）而终点提前截断至（1184, 1364）。真实放置炸弹 scale=1.25、显示 20×20、body/半径 17.5/8.75px，快捷栏图标 32×32；真实手枪引爆后 `effect_explosion_v2` 的 sizePx=78、显示约 54.6×54.6，无浏览器异常。临时脚本与截图仅在 gitignored `temp/effects_v2/`，不入库。
- 检查：`npm run typecheck` exit 0；`npm run build` exit 0（manifest 180 files，仅主 chunk >500kB 警告）；`git diff --check` exit 0。默认并发全量测试曾出现 2 个地图重测试 5 秒超时（75 文件/1044 测试通过），未记为通过；两个文件单独重跑 21/21 通过后，`npx vitest run --maxWorkers=1` 全量 77 文件/1046 测试通过，确认是并发资源争用而非规则回归。
- 未做：`validate:assets` 的既有 `enemy_peach_slime.png` 缺失仍未解决，不称全绿。本轮单独提交，不推送远端。

### 2026-11-28 · 投掷实际落点跟随鼠标＋黄桃变身素材接入（已完成）

- 用户要求：不仅指示线终点跟随鼠标，投掷道具实际落点也必须在鼠标位置；保留原最大距离、墙体/目标截断与滚动表现。黄桃变身先使用用户提供的黄色小龙同源素材，不改变攻击数值与命中规则。
- 投掷实现：`AimPreparation.endMark` 作为明确落点传入道具运行时；近距离按摩擦降低初速，滚动过程中持续朝向落点，到达阈值后瞬移并精确停稳。易碎瓶子以选定距离作为破裂距离，到达鼠标落点后破裂；弹簧、抓钩、推动唤醒和磁铁捕获会清除落点目标，交还外部控制。放置与抓钩规则不变。
- 黄桃素材：新增 `scripts/build-milk-dragon-assets.py`，从用户交付包的同源草案生成待机、跑动、站姿，并从 4×4 动作表裁剪四向攻击；右侧攻击镜像、左侧保持原方向。新增四张 PNG 到 `public/assets/characters/player/`，同步生成 `src/data/assets/player.json` 与 manifest。重建脚本仍依赖 gitignored 原始交付包，属已知素材迁移事项。
- 运行时接入：黄桃形态替换旧金色 tint 占位，实际切换待机/跑动/站姿与四向攻击动画；受击结束恢复素材原色。只替换攻击表现，伤害、命中、回血、速度与增伤规则不变。数据契约由“恰好 7 张玩家表”改为“7 张基础表＋4 张明确登记的同源变身表”，没有放宽成任意数量。
- 浏览器实测（Vite dev＋独立 headless Edge/CDP，真实右键/左键输入）：保龄球 aim 终点与实际 `scene.lastThrowLanding` 均为 `(1304,1336)`；冰瓶 aim 终点与实际 `scene.lastPayload.center` 均为 `(1342,1328)`。食用黄桃后待机为 `player_milk_dragon_idle:idle`，跑动为 `player_milk_dragon_run:run_right`；真实鼠标四向攻击依次为 `attack_down/up/left/right`，无浏览器异常。临时脚本与截图仅在 gitignored `temp/effects_v2/`。
- 检查：`npm run typecheck` exit 0；`npm run build` exit 0（manifest 184 files，仅主 chunk >500kB 警告）；`npx vitest run --maxWorkers=1` exit 0，77 文件/1052 测试通过；`git diff --check` exit 0。`npm run validate:data` 为 0 error/14 warning；`npm run validate:assets` exit 1，仍只有既有 `enemy_peach_slime.png` 缺失（174 条目/173 存在），不称全绿。
- 本轮单独提交，不推送远端；未改正式设计正文，未伪造缺失素材。

### 2026-11-28 · 投掷规则修正：仅瓶子跟随鼠标，其他道具恢复原初速

- 用户复核后修正：指示线恢复原来的固定最大长度；只有瓶子继续按鼠标位置预览并实际在落点破裂。保龄球等其他道具不设置鼠标落点，初始速度、射程与滚动/反弹行为全部恢复原配置。
- 实现：`throwPreviewDistance` 仅对 fragile 瓶子取 `min(鼠标距离, 最大射程)`，其他道具固定返回原最大预览长度；删除按距离降低初速的 `throwSpeedForDistance`。瓶子仍使用原配置初速并在选定落点破裂；磁铁恢复原初速且不设置落点目标。
- 定向检查：`tests/aimPreparation.test.ts` 17/17 通过，覆盖瓶子近距离/远距离/重合预览，以及其他道具固定最大长度。
- 浏览器实测（Vite dev＋独立 headless Edge/CDP，真实右键）：保龄球在开阔方向指示线固定约 242px，不随 48px 近处鼠标缩短；出手记录 `speed=200`、`rangePx=240`、`throwTarget=null`，初速恢复。冰瓶近处指示线终点与鼠标重合，出手记录 `speed=220` 且 `throwTarget` 为鼠标落点，最终 `lastPayload.center=(1298,1328)` 与瞄准终点一致；控制台无异常。
- 检查：`npm run typecheck` exit 0；`npm run build` exit 0（manifest 184 files，仅主 chunk >500kB 警告）；`npx vitest run --maxWorkers=1` exit 0，77 文件/1050 测试通过；`npm run validate` exit 1，数据部分 0 error/14 warning，素材部分仍只有既有 `enemy_peach_slime.png` 缺失（174 条目/173 存在）。本轮单独提交，不推送远端。

### 2026-11-28 · 撤下黄桃攻击素材并缩短冰冻瓶破碎表现

- 用户复核附件后判定：现有 3×2 黄桃动作只有捂肚子、弯腰、笑和弹动，没有攻击内容，且 512px 大图缩到 32×32 会损失细节、脚点不稳、抗锯齿偏重，不能作为攻击动画。
- 实现：删除 `player_milk_dragon_attack` 图集、生成脚本中的攻击裁剪逻辑、assets 登记与变身攻击分支。黄桃形态保留同源待机/跑动/站姿，攻击统一回退现有手枪/近战动作；变身飘字和 registry 不再声称替换攻击动作。
- 冰冻瓶：一次性冰爆与玻璃碎片视觉寿命压到 240ms/180ms；持续冷区不再全程循环播放高亮动画，而是在约 400ms 后停留在 alpha=0.22 的静态冰痕。冷区 5 秒、伤害、冻结时长、半径或规则均不变。
- 浏览器实测（Vite dev＋独立 headless Edge/CDP，真实键鼠）：黄桃待机为 `player_milk_dragon_idle`，攻击当帧为 `player_pistol_attack:pistol_attack`，结束后回到黄桃待机；冰冻瓶在 `(1320,1328)` 正常释放载荷并生成冷区，一次性冰爆/碎片实测约 233ms/153ms，随后冷区为 `repeat=0、alpha=0.22` 的静态冰痕；控制台无异常。
- 检查：`npm run build` exit 0（含 `tsc --noEmit`，manifest 183 files，仅主 chunk >500kB 警告）；`npx vitest run --maxWorkers=1` exit 0，77 文件/1049 测试通过；`npm run validate` exit 1，数据部分 0 error/14 warning，素材部分仍只有既有 `enemy_peach_slime.png` 缺失（173 条目/172 存在）。本轮单独提交，不推送远端。

### 2026-11-28–29 · 战斗收益与 Boss 移动集中优化（完成）

- 用户要求：投射器发射的保龄球有伤害收益；Boss 不能完全不动；风道与推力加大；确认角色是否有温度体系，没有就不新增；若冻结不靠温度累积则延长 1–2 秒；实拍黄桃变身效果。
- 已核实并实施：玩家/敌人没有持续累积的体温属性，只有对象热预算与独立计时状态；沿用定时冻结，不新增温度体系。基础冻结从 2400ms 调至 3400ms，冷区仍独立为 5 秒。
- 已实施：投射器保龄球成功发射时授予首个活体接触 +8 `impact`，不叠乘，首次结算后清零；普通投掷不加成。Boss 只在恢复阶段按 36/46px/s 调整站位（逼近/后撤/侧移），预警/生效阶段零速且攻击形状仍在预警开始时锁定；CombatTarget 的 `immovable` 默认关闭 `body.moves`，Boss 显式恢复物理积分。风束基础宽度 24→36px，长度与冲量各 ×1.5，仍执行墙体截断、每束每目标一次与 8 目标上限。
- 浏览器实测（seed 8、独立 Edge/CDP，无异常）：冻结 `frozenUntil-now=3380.01ms`；开阔风道实测 `144×36px / 360 冲量`，推动 1 个目标；Boss 恢复期位移 10.8px，预警期位移 0；投射器真实发射时 `bonusAtFire=8`，随后将同一载荷置于目标接触位并调用场景实际碰撞处理器，结算 `damage=28`（原碰撞 20＋8）、`launcherBonus=8`、消费后归零。**限制**：最后一项是成功发射后的运行时碰撞处理验收，不是完整自然飞行 overlap 复现，因此不声称已端到端验证飞行命中。
- 黄桃实拍截图已保存并逐张查看：`temp/画面讨论/黄桃变身_2026-11-28/01_黄桃待机.png`、`02_黄桃跑动.png`、`03_黄桃攻击.png`；只在 temp，不提交。
- 检查：`npm run typecheck` exit 0；`npx vitest run --maxWorkers=1` exit 0，77 文件/1054 测试通过；`npm run build` exit 0（manifest 183 files，仅主 chunk >500kB 警告）；`npm run validate` exit 1，数据 0 error/14 warning，素材仍只有既有 `public/assets/enemies/cave/enemy_peach_slime.png` 缺失（173 条目/172 存在）。未手改生成数据，按用户既有授权做单个检查点提交，不推送远端。

### 2026-11-29 · 黄桃素材纠正与左右真实攻击（已完成，待用户画面确认）

- 回滚基线：用户要求画面改动前先提交；已核对工作区干净，HEAD 为 `5177ded`，不制造空提交。本轮若不满意，以该提交为回滚基线。
- 素材复查：`player_pistol_attack` 与 `player_knife_attack` 原始 3×2 图集均只有正面动作（手枪 5 个有效帧、刀 6 帧），没有左右/背面逐帧；此前“侧向只有站姿”的判断成立，但不能继续把站姿晃动当攻击。
- 本轮方案：①用户最新黄色六帧图替换灰紫色奶龙，统一生成 `player_yellow_peach_idle/run/stand`，形态名改回“黄桃形态”；②四向攻击统一播放真实手枪/刀逐帧，左右用水平镜像区分，向上保持正面逐帧，删除角度/缩放摆动降级；③攻击判定、伤害、速度和变身规则不变。黄桃源图只有正面动作，方向衍生属于明确登记的占位，不声称交付了侧向专属帧。
- 浏览器实测（Vite＋独立 Edge/CDP，真实键鼠，控制台 0 error）：手枪四向均为 `player_pistol_attack:pistol_attack`，刀四向均为 `player_knife_attack:knife_attack`；左向 `flipX=true`，右/上/下 `flipX=false`，帧索引持续推进，不再出现 `player_stand:attack_pose_*`。食用黄桃后待机为 `player_yellow_peach_idle:idle`，按住 D 后贴图与动画同步切到 `player_yellow_peach_run` / `player_yellow_peach_run:run_right`。
- 截图已逐张查看并保存：`temp/画面讨论/黄桃与左右攻击_2026-11-29/01_手枪左攻_中帧.png`、`02_手枪右攻_中帧.png`、`03_刀左攻_中帧.png`、`04_刀右攻_中帧.png`、`05_黄桃待机.png`、`06_黄桃跑动.png`；另生成同帧放大的 `08_左右攻击对比.png`。截图只在 temp，不提交。
- 检查：`npm run typecheck` exit 0；`npx vitest run --maxWorkers=1` exit 0，77 文件/1054 测试通过；`npm run build` exit 0（manifest 183 files，仅主 chunk >500kB 警告）；黄桃脚本可重复重建三张 PNG。`npm run validate` exit 1：数据 0 error/14 warning，素材仍只有既有 `public/assets/enemies/cave/enemy_peach_slime.png` 缺失（173 条目/172 存在），不是本轮回归。
- 提交边界：本轮只提交黄桃素材纠正、真实左右攻击、生成数据/清单/测试与交接记录；环境可读性、定向风助燃、藤蔓墙宝藏尚未开始，不混入本提交。

### 2026-11-29 · 浅水燃烧与放置规则修复（完成，未提交）

- 用户复核口径：燃烧瓶不能在浅水继续燃烧，放置类道具不能放在浅水。正式设计 §6 的“燃烧需要干燥条件”与 §5.7 的放置约束已足够，本轮不新增玩法数值。
- 实现：`SurfaceGrid.isWaterAt` 以静态地形 `swimmable` 统一浅/深水身份，冰层不改变水域身份；`placement.ts` 新增独立 `water` 拒绝原因，`GameScene.placementQuery` 拒绝未结冰水域但允许已有冰面；`InteractionWorld.applyFlameArea` 先融冰再按落点水域抑制火区、物体点燃和角色受热；火瓶不再仅因视觉爆裂连锁附近炸弹；`OilFireField.tick` 增加禁燃格回调，水域油火立即熄灭且不耗油、不蔓延。
- 改动源码：`src/systems/interaction/surfaceGrid.ts`、`placement.ts`、`world.ts`、`oilFire.ts`、`src/scenes/GameScene.ts`；回归测试：`tests/placement.test.ts`、`interactionBudget.test.ts`、`thinIce.test.ts`、`oilFire.test.ts`。定向 4 文件/32 测试通过。
- 浏览器实测（Vite dev＋独立 Edge/CDP 9224，正式第一层 seed 8；角色用 `body.reset` 摆到浅水 (51,92) 的邻格 (52,92)，选格、投放、放置、取消全部走真实键盘/鼠标）：炸弹/弹簧/投射器在浅水均显示“水域不能放置”，二次右键后库存不扣且不生成实例；炸弹在地面邻格 (51,91) 正常放置并扣 1。火瓶在浅水 `(824,1480)` 释放后 `fireZones=[]`、`igniteTargets=[]`，附近已武装炸弹仍 `armed=true/triggered=false`、`lastBlast=null`；油瓶铺到浅水后再投火瓶，`oilBurningCount=0`；冰瓶冻结浅水后投火瓶，目标冰格融化但 `fireZones=[]`；地面对照火瓶生成有限火区并在燃料耗尽后清零。控制台 0 error。
- 截图已逐张查看：`temp/画面讨论/浅水交互修复_2026-11-29/放置拒绝_bomb.png`、`浅水火瓶_无持续火区.png`、`冰上火瓶_融冰无火区.png`、`地面火瓶_正常有限火区.png`；报告为同目录 `report.json`。只在 temp，不提交。
- 检查：`npm run typecheck` exit 0；首次全量因与 build/validate 并发导致 `fluorescentTerrain.test.ts` 5 秒超时（1/1058），单独复跑 6/6 通过，随后顺序全量 exit 0，77 文件/1058 测试通过；`npm run build` exit 0（manifest 183 files，仅主 chunk >500kB 警告）。`npm run validate` exit 1：数据 0 error/14 warning，素材仍只有既有 `public/assets/enemies/cave/enemy_peach_slime.png` 缺失（173 条目/172 存在），不是本轮回归。
- 边界：保留瓶子破裂的一次性视觉爆裂，只取消水域上的持续燃烧/点燃/受热；冰面按实体表面处理，允许放置。草案 M10 已同步用户本次裁定，`wetFireBurnScale` 仍只属于湿地地面提案参数，本轮未接线、未改数值。未提交、未推送。

### 2026-11-29 · 四向攻击动画修复（已提交 `e07230d`，二次修正见下）

- 根因：`PlayerController` 对四个方向都选择同一张正面攻击表，仅靠朝向字段无法让身体、枪口和刀刃真正转向。
- 实现：保留原正面攻击表；新增脚本 `scripts/build-directional-player-attacks.py`，以原始攻击首帧为中性底图，只提取后续帧相对首帧发生变化的手臂/武器像素，再合成到上/左/右站姿身体，左向预镜像。生成手枪 15 帧、刀 18 帧方向表，并通过数据管线登记为 2 张独立衍生表；运行时按 facing 选择对应动画，攻击判定、伤害和时序不变。
- 浏览器实测（Vite dev＋独立 Edge/CDP 9224，真实键鼠，控制台 0 error）：手枪左/上/右/下分别为 `player_pistol_attack_directional:pistol_attack_left/up/right` 与 `player_pistol_attack:pistol_attack`；刀左/上/右/下分别为 `player_knife_attack_directional:knife_attack_left/up/right` 与 `player_knife_attack:knife_attack`。左向帧已预镜像，运行时 `flipX=false`。
- 截图已逐张查看：`temp/画面讨论/方向攻击修复_2026-11-29/pistol_left.png`、`pistol_up.png`、`pistol_right.png`、`pistol_down.png`、`knife_left.png`、`knife_up.png`、`knife_right.png`、`knife_down.png`；报告为同目录 `report.json`。只在 temp，不提交。
- 检查：`npm run typecheck` exit 0；`npx vitest run --maxWorkers=1` exit 0，77 文件/1059 测试通过；`npm run build` exit 0（manifest 185 files，仅主 chunk >500kB 警告）。`npm run validate` exit 1：数据 0 error/14 warning，素材仍只有既有 `public/assets/enemies/cave/enemy_peach_slime.png` 缺失（175 条目/174 存在），不是本轮回归。
- 提交边界：只提交方向攻击源码、生成脚本/PNG、生成数据与清单、相关测试和本节记录；前一轮浅水交互源码/测试与文档改动继续保留为未提交，不混入本提交。

### 2026-11-29 · 方向攻击二次修正与出生点标记清理（已完成，未提交）

- 用户复核：第一次修正后侧向/向上攻击时身体仍会转回正面。根因是合成脚本不仅复制了武器变化像素，也复制了正面攻击帧里头部、身体姿势的变化像素，覆盖了方向站姿。
- 修正：方向攻击表不再覆盖正面身体，只使用 `player_stand` 的上/左/右站姿，并按攻击帧做 1px 后坐位移；左/右/上身体始终保持对应朝向。手枪枪口火光与弹丸、刀光仍由现有战斗特效按瞄准方向播放。向下继续使用原正面攻击表，伤害、判定、冷却不变。
- 出生点：删除 `GameScene.drawLayerOneMarkers` 的“出生点”文字与圆点；Boss 入口/出口仍只在显式 `?debug=1` 下显示。用户截图中的标记来自验收用的调试 URL，不是正式地图内容。
- 浏览器实测：Vite dev＋独立 Edge/CDP 9224，真实键鼠验证手枪/刀各左、上、右、下 8 组；动画键与纹理全部匹配，控制台 0 error；运行时标记列表只剩“Boss 场入口”“出口（Boss 后）”，无“出生点”。近景对比图 `temp/画面讨论/方向攻击二次修复_2026-11-29/00_六向攻击近景.png`，原图与 `report.json` 同目录，仅留 temp。
- 检查：`npm run typecheck` exit 0；`npx vitest run --maxWorkers=1` exit 0，77 文件/1062 测试通过；`npm run build` exit 0（manifest 185 files，仅主 chunk >500kB 警告）。`npm run validate` exit 1：数据 0 error/14 warning，仍只有既有 `public/assets/enemies/cave/enemy_peach_slime.png` 缺失（175 条目/174 存在），不是本轮回归。
- 边界：按用户要求停止地图生成改动；本地此前地图生态与浅水修复仍保持未提交。二次攻击修正也未提交，等待用户确认。

### 2026-11-29 · 方向攻击三次修正：抬手、举枪与举刀（已完成，未提交）

- 用户复核：二次修正虽然保留了身体朝向，但向右攻击仍只有枪口火光，角色没有抬手，视觉上等同于站桩。
- 实现：继续使用上/左/右站姿身体，不复制正面帧；生成脚本在侧向帧上叠加可见手臂与 `pistol_world` / `knife_world` 缩小最近邻武器，按“待机 → 抬手 → 举枪/举刀 → 后坐 → 收手”播放。向上武器与手臂置于背部身体之后，避免遮住头部；向下仍使用原正面攻击表。伤害、命中、冷却和弹丸/刀光方向不变。
- 浏览器实测：Vite dev＋独立 Edge/CDP 9224，真实键鼠验证手枪/刀各左、上、右、下 8 组；纹理、动画键和 `flipX=false` 全部匹配，运行时无“出生点”标记，控制台 0 error。逐张截图、近景拼图与向右攻击逐帧图位于 `temp/画面讨论/方向攻击三次修复_2026-11-29/`（`00_六向攻击近景.png`、`01_向右攻击逐帧.png`），仅留 temp。
- 检查：`npm run typecheck` exit 0；首次全量测试与生产构建并行时两个地图用例发生 5s 并发超时，按仓库既有方式 `npx vitest run --maxWorkers=1` 重跑后 77 文件/1062 测试全部通过；最终抬手幅度调整后复跑素材清单/动画/玩家控制器 3 文件/20 测试通过；`npm run build` exit 0（仅主 chunk >500kB 警告）。`npm run validate` exit 1：数据 0 error/14 warning，仍只有既有 `public/assets/enemies/cave/enemy_peach_slime.png` 缺失（175 条目/174 存在），不是本轮回归。
- 边界：地图生成未再改动；本轮仅修正方向攻击表现、生成脚本、生成数据和本记录，未提交。

### 2026-11-29 · 遭遇房间生态绑定（已完成，未提交）

- 用户批准顺序：先提交四向攻击修复，再改进地图；本阶段只改地图，不提交，完成后提供真实截图。攻击修复已提交 `e07230d`；本地地图与浅水修复仍为未提交改动。
- 方案：沿用 M11 现有遭遇房间，不新开几何房间。`dark_rock` 房间在锚点周围生成一片连通油洼，`luminous_fungus` 房间生成一丛 `flammable_vine`，`underground_water` 房间在主题一致的合法地面格标记湿地；无主题房间不强制生态。环境湿地仍沿用原距水规则，房间湿地的主题绑定不额外要求距水阈值，避免水域主题房间因噪声主题与真实水体错位而永久缺生态。
- 约束：生态只落房间节点内部、敌人散布半径内、可达且可走的合法格；油/湿地是地表标记不占实体，菌丛走 decor 占用并避开敌人。房间生态先合并，环境生态继续保留并对油/湿地去重。放不下时记录 unmet，不强占非法格、不阻断地图生成。
- 参数：不新增玩法数值，房间油池与菌丛复用 `ecologyFeatures.oilPools.poolSizeTiles`、`fungusClumps.clumpSize`，落位范围复用 `encounterRooms.roomEnemySpreadTiles`；环境湿地仍使用 `wetland.wetlandDistanceTiles`。Boss 场油池/投射器逻辑不变。
- 实现：生成器新增 `encounterRoomEcologies` 诊断，逐房记录 `placed/unmet/not_applicable`；主题匹配生态实际合并进 `level.ecology_features` 与 `fungus_*` 对象，不是只改诊断。新增主题映射、落位范围、跨类型占用、合并去重与失败边界回归测试。
- 多种子检查：seed 1–20 共 294 个遭遇房间；油房 28 间、菌房 12 间、湿房间 16 间全部 `placed`，0 间 `unmet`；其余 238 间无主题，按规则 `not_applicable`。
- 浏览器实看：Vite dev＋独立 Edge/CDP 9224，种子 2；使用真实标题键鼠进入正式第一层，再在受控诊断中暂停模拟并移到各房间锚点截图（不代表从出生点自然跑图抵达）。已逐张查看油房、菌房、两处湿房间及全图总览；控制台 0 error。截图与报告位于 `temp/画面讨论/遭遇房间生态绑定_2026-11-29/`，其中 `00_三类房间生态对比_诊断描边.png` 仅叠加生态格描边便于核对，原图分别为 `10_oil_pool_room10.png`、`02_fungus_clump_room2.png`、`07_wetland_room7.png`。所有截图仅留 temp，不提交。
- 检查：`npm run typecheck` exit 0；`npx vitest run --maxWorkers=1` exit 0，77 文件/1062 测试通过；`npm run build` exit 0（manifest 185 files，仅主 chunk >500kB 警告）；`git diff --check` exit 0。`npm run validate` exit 1：数据 0 error/14 warning，素材仍只有既有 `public/assets/enemies/cave/enemy_peach_slime.png` 缺失（175 条目/174 存在），不是本轮地图回归。

### 2026-11-29 · 近战刀光方向、持续蒸汽 V2 与教学黄桃（已完成，未提交）

- 用户要求：修正疑似放反的近战特效；蒸汽改用更明显的 V2 动画；教学关卡给角色一个黄桃。地图生成未改动。
- 刀光：新增独立 `slashPoint`，不再复用抬高 20px 的枪口点；近战特效前移 16px、仅上抬 4px，旋转基准由 `-Math.PI/2` 改为 `-Math.PI`。左/上/右/下分别落在玩家左侧/上方/右侧/下方，伤害、距离、冷却与命中规则不变。`tests/combatFeedback.test.ts` 增加位置与四向旋转断言。
- 蒸汽：确认规则仍存在且执行——水与足够热量相遇生成持续蒸汽云，`steamTick` 继续按世界时间结算伤害/状态。按用户要求把持续云的 Graphics 圆环替换为 `effect_steam_v2` 循环动画，按云半径缩放、到期前 240ms 缩淡；火焰/冰冻等一次性蒸汽仍沿用原 V2 触发特效。蒸汽半径、热量、5 秒寿命与规则效果均未改。
- 教学黄桃：`TUTORIAL_CONFIG.initialItems` 配置教学专属黄桃×1，场景创建时发放一次并自动填入第一个空快捷格；不加入步骤补给，不加入正式 `INITIAL_LOADOUT`。
- 浏览器实测（Vite dev＋独立 Edge/CDP 9224，真实键鼠，控制台 0 error）：Q 切刀后左/上/右/下刀光中心相对玩家分别为 (-16,-4)/(0,-20)/(+16,-4)/(0,+12)，旋转与动画键正确；受控补给一瓶水后，真实右键投火瓶再投水瓶生成持续云，记录到 `effect_steam_v2:steam`、`repeat=-1`、scale=2.933、alpha=0.9；教学开局黄桃数量 1、快捷格第 5 格，真实两次右键使用后数量 0、`transformed=true`、贴图切到黄桃形态；非 debug 正式新局黄桃数量 0。**边界**：蒸汽验收的额外水瓶由运行时补给用于复现，不是自然拾取路径。
- 截图与报告已保存并查看：`temp/画面讨论/刀光教学桃与蒸汽_2026-11-29/01_刀光_down.png`、`02_持续蒸汽_V2.png`、`03_教学开局_黄桃一格.png`、`04_教学黄桃变身.png`、`report.json`；仅留 temp，不提交。
- 检查：`npm run typecheck` exit 0；定向 4 文件/62 测试通过；`npx vitest run --maxWorkers=1` 全量 exit 0，77 文件/1063 测试通过；`npm run build` exit 0（manifest 185 files，仅主 chunk >500kB 警告）。`npm run validate` exit 1：数据 0 error/14 warning，素材仍只有既有 `public/assets/enemies/cave/enemy_peach_slime.png` 缺失（175 条目/174 存在），不是本轮回归。
- 边界：未提交、未推送；保留工作区其它未提交改动。蒸汽显示比例与到期缩淡是视觉工程值，已登记实现问题清单 §6，最终观感待用户复核。

### 2026-11-29 · 黄桃攻击保持变身、近战举刀与斩击开口（已完成，未提交）

- 用户复核：黄桃攻击时短暂恢复普通角色；近战动作仍像拿枪；月牙斩击缺口应朝玩家、外侧弧线朝攻击目标。本轮不改地图、伤害、距离、冷却或命中规则。
- 黄桃攻击：根因是 `playAttack` 选择动画时未传入变身状态。新增 `player_yellow_peach_pistol_attack` 与 `player_yellow_peach_knife_attack` 两张四向攻击衍生表（各 24 帧、12fps、单次播放），由生成脚本用黄桃四向站姿与真实武器素材合成；运行时按武器、朝向和形态选择动画，攻击期间不再切回普通身体。
- 近战轮廓：方向刀的世界素材放大显示尺寸由 12×4px 调整为 20×9px，并同步调整刀柄与手的位置；保留抬手、举刀、后坐、收手时序。生成源、白名单、数据契约与生成 JSON 同步更新，未手改生成数据。
- 斩击：将原始图集向右的开口向量旋转为 `-aim`，即缺口朝玩家、外侧弧线朝目标。`SLASH_ARC_BASE_ANGLE = -Math.PI` 集中登记在 `effectGeometry.ts`；`GameScene.spawnSlashArc` 使用该基准与独立 `slashPoint`，单测直接断言旋转后的原始开口向量等于 `-aim`。
- 浏览器实测（Vite dev＋独立 Edge/CDP 9224，教学 seed 8，WebGL，真实键盘/鼠标，控制台 0 error）：普通手枪四向、普通刀四向、食用黄桃后手枪四向、黄桃刀四向共 16 组均捕获到第 2 攻击帧。普通动画使用原角色表，黄桃两种攻击贴图均以 `player_yellow_peach_` 开头；刀光均存在，四向开口向量与 `-aim` 点积为 1 或约 0.99997。
- 截图与报告已保存并查看：`temp/画面讨论/变身近战与刀光_2026-11-29/04_普通近战四向_攻击中帧.png`、`05_黄桃近战四向_攻击中帧.png`、`06_黄桃手枪四向_攻击中帧.png`；逐组原图及机器可读结果在同目录，最终报告为 `final_probe_report.json`。仅留 temp，不提交。
- 检查：`npm test` exit 0，77 文件/1064 测试通过；`npm run build` exit 0（含 `tsc --noEmit` 与 manifest 187 files，仅主 chunk >500kB 警告）；`npm run validate:data` exit 0，0 error/14 warning；`git diff --check` exit 0。`npm run validate:assets` exit 1：177 条目中 176 存在，唯一缺失仍为既有 `assets/enemies/cave/enemy_peach_slime.png`，不是本轮回归。
- 边界：地图生成未改动；保留工作区其它未提交改动。本轮未提交、未推送。

### 2026-11-29 · 投射器接触发射修复与双机关对射（已完成，未提交）

- 用户反馈：保龄球碰到投射器应该发射，当前偶尔不触发，并询问两台投射器互相投射是否可行。本轮不改地图、不改载荷清单、不允许投射器装填投射器。
- 根因：`GameScene.tryLauncherContact` 原先在低速且位于离开余量内时直接 `continue`，跳过 `LauncherContactGate.observe`。载荷已发射后在离开区撞停，`inside` 接触记录无法清理，之后再次进入会永久返回 `same_contact`；原 20px/s 门槛也让慢速滚动漏触发。
- 实现：将速度判断移入 `LauncherContactGate.observe` 并新增 `too_slow`；离开判定仍在低速/静止帧执行，低速进入不占用接触记录。`LAUNCHER_CONFIG.minArrivalSpeed` 从 20 调为 0.1px/s：完全静止不触发，任何可辨识移动均可触发。实际发射仍复用同一实例、不扣库存，失败不提交冷却。
- 回归测试：`tests/launcher.test.ts` 新增“静止进入不占用接触记录，开始移动即可发射”和“发射后在离开区撞停仍会清理接触记录，再次进入可发射”；定向 18 条通过。
- 浏览器实测（Vite dev＋独立 Edge/CDP 9224，`?debug=1&seed=8`，Phaser 3.90 WebGL，控制台 0 error）：正常滚入以 360px/s 发射；速度 0 返回 `too_slow` 不发射；速度 0.1px/s 发射；复现序列“首次发射→离开区 26px 撞停→29px 离开→模拟时间 +1000ms→100px/s 再进入”成功第二次发射。两台临时投射器相距 192px、相向放置，同一保龄球实例按 A→B→A→B 连续发射 4 次，随后返回 `chain_limit` 停止；未复制实例、未二次扣库存。对射使用正常场景更新，其余接触边界为受控同步诊断，不代表自然跑图命中。
- 证据：`temp/画面讨论/投射器接触修复_2026-11-29/report.json`（仅留 temp，不提交）。
- 检查：`npm run typecheck` exit 0；`npm test` exit 0，77 文件/1066 测试通过（含 launcher 18 条）；`npm run build` exit 0（manifest 187 files，仅主 chunk >500kB 警告）；`npm run validate:data` exit 0，0 error/14 warning；`git diff --check` exit 0。`npm run validate:assets` exit 1：177 条目中 176 存在，唯一缺失仍为既有 `assets/enemies/cave/enemy_peach_slime.png`，不是本轮回归。
- 边界：地图生成未改动；保留工作区其它未提交改动。本轮未提交、未推送。

### 2026-11-29 · 投射器初始朝向与近距离对射复核（已完成，未提交）

- 用户实测反馈：两台投射器对射不了；放置后的炮口一直是歪的，初始角度应和网格对齐。本轮不改地图、不改载荷清单、不新增机关种类。
- 初始朝向：新增 `cardinalLauncherAngle`，把「玩家脚点→放置格中心」吸附到最近的四向（右/下/左/上）；对角线按主导轴决定，完全重合朝右。`GameScene.executeAim` 的 place 分支统一用它生成炮口和 `runtime.angle`，不再保留 45° 斜角。
- 参数：`LAUNCHER_CONFIG.turnStepRad` 从 `Math.PI / 4` 调为 `Math.PI / 8`（单次受击 22.5°）；`itemRefireMs` 从 400 调为 150ms。后者针对实际跑图 128–160px 间距：球以 360px/s 出发并受摩擦减速，400ms 时还没到对端，对端只能跳过；150ms 仍高于同帧双机关循环所需的下限，并由投射器 300ms 冷却和连发上限 4 继续兜底（2026-11-29 五格复核后两者已下调为 50ms，见下条）。
- 回归：`tests/launcher.test.ts` 增至 22 条，新增四向吸附（含 45° 对角输入）、零/非法向量回退、22.5° 步长、160px 间距 311ms 先后发射；修正近距离对射用例，显式模拟载荷离开 A 的余量后再返回。定向 22/22 通过。
- 浏览器实测（Vite dev＋独立 Edge/CDP 9224，正式第一层图，Phaser 3.90 WebGL，真实键鼠）：seed 8 下把投射器放在玩家右下 45° 的格子 (77,82)，`lastUse.angle === 3.14`（π，水平向左），不是 45°；真实手枪命中同一台机关一次，`scene.lastRotation` 记录炮口从 π 变为 −2.749 rad，归一化步长 +22.5°。长按 R 重开得到 seed 108077469，在开阔地以真实移动和右键两段放置两台相距 128px 的水平机关：A tile(10,113) 朝右 0，B tile(18,113) 朝左 π；玩家在 B 右侧投出保龄球，同一 runtimeId `item-4` 依次被 B、A 反向发射，采样到向右 349/360px/s 与向左 −360px/s 的往返；最终 `scene.lastLauncher` 为 `skipped / chain_limit`，球停稳在 x≈380，未复制实例、库存未二次扣减。
- 边界：机关与保龄球库存通过 debug run state 补给，避免等待随机掉落；玩家移动、放置、真实手枪攻击和投掷都是真实输入，未传送、未直接写角度或速度。前置 seed 8 布置期间角色被地图敌人击杀，重开后重新完成；没有改敌人或地图。
- 证据：`temp/画面讨论/投射器接触修复_2026-11-29/report_real_pingpong.json` 与已查看截图 `temp/qw/launcher_pingpong_actual.png`（仅留 temp，不提交）。
- 检查：`npm run typecheck` exit 0；`npx vitest run tests/launcher.test.ts` 22/22；`npm test` 首轮 77 文件/1070 测试中 1068 通过、2 条既有地图生成用例在并发下 5s 超时（`fluorescentTerrain`、`mapHydrology`），单独重跑这两个文件 21/21 通过；`npm run build` exit 0（manifest 187 files，仅主 chunk >500kB 警告）；`npm run validate:data` exit 0，0 error/14 warning；`git diff --check` exit 0。`npm run validate:assets` exit 1：177 条目中 176 存在，唯一缺失仍为既有 `assets/enemies/cave/enemy_peach_slime.png`，不是本轮回归。
- 边界：地图生成未改动；保留工作区其它未提交改动。本轮未提交、未推送。

### 2026-11-29 · 五格投射器对射冷却复核（已完成，未提交）

- 用户复核：把保龄球投向上方投射器后，上方朝下发射，但球穿过下方投射器，没有再次反射回来。本轮不改地图、不改载荷清单、不改发射速度与连发上限。
- 根因：不是穿透或漏判。80px（5 格）间距下单程约 117–133ms；旧 `launcherCooldownMs=300` 与 `itemRefireMs=150` 会分别拦掉下方首次回射和第二段回程，`LauncherContactGate` 返回 `launcher_cooldown`/`item_cooldown`，球继续飞过。临时脚本直接驱动 gate 复现：100ms 时 `item_cooldown`，180ms 时 `same_contact`。
- 实现：`LAUNCHER_CONFIG.launcherCooldownMs` 300→50，`itemRefireMs` 150→50；同帧双机关仍被 50ms 拦下，未停稳连发上限 4 继续防无限循环；接触半径、离开余量、`minArrivalSpeed`、`maxChainWithoutRest` 均未改。
- 回归：`tests/launcher.test.ts` 新增“默认间隔允许约 5 格（80px）的双机关对射”和“默认短冷却仍拦同一帧的双机关发射”，24/24 通过。
- 浏览器实测（Vite dev＋独立 Edge/CDP 9224，`?debug=1`，Phaser 3.90 WebGL，真实键鼠，控制台 0 error）：正式第一层图放置上/下两台相距 80px、炮口相对的投射器，真实右键投出保龄球；同一 `item-4` 依次被上、下、上、下发射 4 次，世界时间 2752.971 / 2869.641 / 2999.601 / 3132.951ms（单程 116.7 / 130.0 / 133.4ms），每次速度 360px/s；第 5 次接触返回 `skipped / chain_limit`。场上仍只有 1 个保龄球，库存未二次扣减。
- 边界：为在开阔地复现，布置阶段用 debug 传送玩家并补给两台投射器与保龄球；放置和投掷是真实右键输入，发射由正常场景接触逻辑驱动，不是直接调用发射或写速度。截图只作辅助，关键证据是上述世界时间与实例记录。
- 截图：`temp/画面讨论/投射器5格对射_2026-11-29/01_五格对射进行中.png`、`02_五格对射结束.png`；脚本 `temp/qw/verify_launcher_5tile.mjs`，仅留 temp，不提交。
- 检查：`npm run typecheck` exit 0；`npx vitest run tests/launcher.test.ts` 24/24；`npx vitest run --maxWorkers=1` 全量 77 文件/1072 测试通过；`npm run build` exit 0（manifest 187 files，仅主 chunk >500kB 警告）；`npm run validate:data` exit 0，0 error/14 warning；`git diff --check` exit 0。`npm run validate:assets` exit 1：177 条目中 176 存在，唯一缺失仍为既有 `assets/enemies/cave/enemy_peach_slime.png`，不是本轮回归。
- 边界：地图生成未改动；保留工作区其它未提交改动。本轮未提交、未推送。

### 2026-11-29 · 投射器无时间冷却与连发上限 8（已完成，已提交 `a66e1a4`）

- 用户裁定：时间冷却不够好玩，要求取消冷却；随后确认方案为“无时间冷却＋同一颗球同一帧最多发射一次＋未停稳连发上限 8”，并实测 1/3/5 格。
- 实现：删除 `LAUNCHER_CONFIG.launcherCooldownMs` 与 `itemRefireMs`，删除 `launcher_cooldown`/`item_cooldown` 决策和按机关/载荷的时间记录；`LauncherContactGate.observe` 新增 `same_frame`：同一载荷同一模拟帧被一台机关发射后，其他机关本帧不再发射，且不记接触，下一帧仍在接触内可接手。`commit(itemId, nowMs)` 只记录载荷发射帧并累计连发；`maxChainWithoutRest` 4→8。接触半径、离开余量、`minArrivalSpeed`、炮口间隙、发射速度均未改。
- 回归：`tests/launcher.test.ts` 更新为无冷却语义，新增 3 格 48px、5 格 80px、160px 间隔、同帧只发射一次、默认上限 8 的断言；24/24 通过。
- 浏览器实测（Vite dev＋独立 Edge/CDP 9224，Phaser 3.90 WebGL，真实键鼠，控制台 0 error）：在正式第一层图分别以 1/3/5 格垂直间距放置炮口相对的投射器并真实右键投球，同一 `item-4` 保龄球：
  - 5 格 80px：上→下→上→下交替发射 8 次，世界时间 2560.241 / 2657.211 / 2760.261 / 2857.211 / 2960.281 / 3057.221 / 3160.271 / 3257.191ms，单程约 96.9–103.1ms，每次 360px/s；第 9 次接触返回 `skipped / chain_limit`。场上仍只有 1 个保龄球，库存未二次扣减。
  - 3 格 48px：只完成上→下 1 次交换（2559.674 / 2565.744ms），球从下机关向上飞出并停在上方，未再反射。
  - 1 格 16px：同样只完成上→下 1 次交换（2629.835 / 2635.895ms），球向上飞出。
- 近距离限制原因：接触半径 24px（投射器 15＋球 7＋2px），离开判定再加 4px；3 格时下机关的接触点距上机关正好 24px，仍在上机关 28px 的离开区内，上机关的接触记录没有清空，所以球经过时只返回 `same_contact`。1 格时炮口间距 24px 已超过 16px 的中心距，接触区直接重叠。两者都不是冷却或漏判；若要让 3 格及以内也连续对射，需要另定“对端重新发射时清空本端接触记录”一类规则，本轮未改。
- 截图与报告：`temp/画面讨论/投射器无冷却对射_2026-11-29/`（1/3/5 格各自的对射中/结束截图与 `report.json`）；脚本 `temp/qw/verify_launcher_spacings.mjs`，仅留 temp，不提交。
- 检查：`npm run typecheck` exit 0；`npx vitest run tests/launcher.test.ts` 24/24；`npx vitest run --maxWorkers=1` 全量 77 文件/1072 测试通过；`npm run build` exit 0（manifest 187 files，仅主 chunk >500kB 警告）；`npm run validate:data` exit 0，0 error/14 warning；`git diff --check` exit 0。`npm run validate:assets` exit 1：177 条目中 176 存在，唯一缺失仍为既有 `assets/enemies/cave/enemy_peach_slime.png`，不是本轮回归。
- 边界：地图生成未改动；保留工作区其它未提交改动。本轮未提交、未推送。

### 2026-11-29 · 风瓶风力加强（已完成，已提交 `a66e1a4`）

- 用户要求：把风瓶风力拉大、多来点。只调集中工程值，不改规则：风束宽 36→48px，长度倍率 ×1.5→×2（风瓶 96→192px），冲量倍率 ×1.5→×3（240→720）；每束每目标一次、≤8 目标、墙体截断、沿轴衰减至 50% 均保持不变（`src/systems/interaction/calculators.ts`）。
- 回归：`tests/interactionZones.test.ts` 风束断言更新为 192×48px / 720 冲量；该文件 23/23、interaction 30/30 通过。
- 浏览器实测（Vite dev＋独立 Edge/CDP 9224，Phaser 3.90 WebGL，真实右键投掷，控制台 0 error）：先在正式第一层图真实投出保龄球并等它停稳，再用 debug 把球和玩家摆到同一条开阔长通道两端（摆位是受控诊断，风瓶投掷与破碎是真实输入），真实右键把风瓶砸在球上风侧 24px。风束实测 192×48px、冲量 720、完整展开；球被从 x=717.3 推到 x=876.2（+158.9px），1.8s 时仍有 31.7px/s 余速，`lastPayload.windImpulse≈(684, 223)`。
- 截图（逐张查看，非黑图）：`temp/画面讨论/风瓶加强_2026-11-29/01_风吹前.png`、`02_风束.png`、`03_风吹后.png`；脚本 `temp/qw/verify_wind_boost.mjs`，仅留 temp，不提交。
- 检查：`npm run typecheck` exit 0；全量 77 文件/1072 测试通过；`npm run build` exit 0（仅主 chunk >500kB 警告）；`npm run validate:data` 0 error/14 warning；`npm run validate:assets` 仍只缺既有 `assets/enemies/cave/enemy_peach_slime.png`，不是本轮回归。
- 边界：未新增元素反应或风的新规则；地图生成未改动；保留工作区其它未提交改动。本轮未提交、未推送。

### 2026-11-29 · M 键大地图（已完成，随检查点提交）

- 用户要求：加一个可以打开的地图；按 M 打开，**保留迷雾**，不暴露未探索区域。
- 实现：`src/game/ui/minimap.ts` 新增纯函数 `buildExploredPixels`，把已有 `ExplorationGrid` 的已揭开格写成 256×144 RGBA 像素，未揭开 alpha=0；`UIScene` 用 `CanvasTexture` 承载并整数倍最近邻放大（本次 3×，位置 96,66）。M 打开/关闭，Esc 也可关闭；地图打开时 `GameScene` 暂停、`worldNow` 不推进，Tab 等热键不生效，背包打开时 M 不打开；大地图打开时隐藏小地图，registry `ui.mapOpen`，摘要显示「已探索 N% · M / Esc 关闭」。`src/game/depths.ts` 新增地图层深度，HUD 底部提示加入「M 地图」；`tests/minimap.test.ts` 补 31 行、`tests/depths.test.ts` 同步。
- 浏览器实测（Vite dev＋独立 Edge/CDP 9224，真实键盘，控制台 0 error）：先真实向右/向下走一段，已揭开格 489→714；M 打开后 `paused=true`、`worldNow` 700ms 不变、`opaquePixels=714`、覆盖率 1.9%、`cornerAlpha=0`（未探索区域透明）、`minimapVisible=false`、`mapRegistry=true`；地图打开时 Tab 不会打开背包；M 关闭后世界恢复推进，Esc 也能关闭；背包打开时 M 不打开。
- 证据：`temp/画面讨论/大地图M_2026-11-29/report.json` 与已查看截图 `01_地图_打开.png`、`02_地图_关闭.png`、`03_地图_再次打开.png`；脚本 `temp/qw/verify_map_m.mjs`，仅留 temp，不提交。
- 边界：地图只显示已探索地形，1.9% 是本次只走了很短一段的真实结果，不是渲染缺失；没有新增标记/敌人/桃金显示，未改地图生成。

### 2026-11-29 · 黄桃形态 15 秒、无敌与环形冲击（已完成，随检查点提交）

- 用户要求（原话要点）：把这个音频放到使用黄桃时；黄桃效果时间改成 10s；期间一直播放这个音乐；玩家无敌；攻击模式类似 Boss 的从内向外一个圈，可以打到敌人，且只有这一种攻击模式；10s 后结束，回到普通形态，攻击模式也变回来。同日后续要求：**时长改为 15s，环形攻击冷却缩短**。
- 音频：用户附件 `D:\XLAIWASHI\Videos\2twzn-e3pz4.mp3` 复制为 `public/assets/audio/music/music_peach_form.mp3`（237,393 bytes，实测 15.204s，覆盖 15s 形态全程，loop 无害）；新增手写 `src/assets/peachForm.assets.json` 注册 asset_id `music_peach_form`（与 terrainV2/effectsV2 同型，不进 `src/data`），`src/assets/AssetLoader.ts` 纳入音频规划，`npm run assets:manifest` 重生成 `src/assets/publicAssets.generated.json`（188 files）。`AudioDirector` 新增 `playSpecialMusic/stopSpecialMusic`：形态期间压制模式 BGM，到期恢复当前 mode，`settlement`/`off` 强制结束形态曲。
- 规则与工程值：`PEACH_FORM_CONFIG` 为 `durationMs 15_000`、`invulnerable true`、`musicAssetId music_peach_form`、`ringAttack { damage 14, cooldownMs 400, expandSpeedPxPerSec 420, maxRadiusPx 176, bandPx 12, fadeMs 160 }`；外观 `PEACH_FORM_VISUAL` 暖金环带＋细高光＋外发光。15s/无敌/音乐/只有环形攻击是规则，其余是工程值（冷却由 600ms 按用户要求缩到 400ms）。
- 场景：`GameScene` 新增 `peachUntilMs`、`peachRings`、`peachNextRingAtMs` 等状态；食用时设置 15s、清旧环、播形态曲；`updatePeachForm` 每帧到期恢复普通形态/普通攻击/恢复 BGM/清环；`damagePlayer` 在形态期间统一拦截伤害并记 `scene.peachBlockedHit`；左键在形态期间只走 `tryPeachRingAttack`，不进入手枪/刀分支；环形冲击圆心锁食用时脚点，按 420px/s 扩张到 176px，用扫掠环带＋`hasPixelLineOfSight` 查墙，每目标每环一次，伤害走 `damageCombatTarget(..., 'rule')`，到最大半径后淡出 160ms。registry 新增 `scene.lastPeachRing`/`scene.lastPeachRingHit`/`scene.form`（含 untilMs/durationMs/invulnerable/ringAttack）/`scene.playerStatus.peachRemainingMs`。
- 数据缺口：`src/data/gameplay/forms.json` 仍是旧 `end_conditions`（P10）、`attack_override: null`、`certainty: tbd`；运行时以 demoConfig 为准，未手改 `src/data/**`；下次数据迁移须同步并关闭 P10。详见问题清单「黄桃形态」小节第 6 条。
- 回归：`tests/runRestart.test.ts` 黄桃组改为 15s/无敌/音乐/环形配置；`tests/audioDirector.test.ts` 交付音频 20 条（3 BGM 含 `music_peach_form`＋17 SFX）、加载 20 条；新增 `tests/peachForm.test.ts`（到期边界、半径线性/截断、环带扫掠）；`tests/fluorescentTerrain.test.ts` 与 `tests/mapHydrology.test.ts` 两个既有重地图用例加 20s 超时；`tests/themeDistribution.test.ts` 7-seed 重图用例在深水/海域后并发已超 20s，超时放宽到 30s；以上断言均未改。
- 浏览器实测（Vite dev＋独立 Edge/CDP 9224，Phaser 3.90 WebGL，真实键鼠，控制台 0 error）：
  - 功能（15s/400ms 终版）：教学黄桃槽 5，两次真实右键食用后 `scene.form` 15s/invulnerable/`music_peach_form`，普通 `music_cave_ambient` 停止；受控 `damagePlayer(30)` HP 100→100、`peachBlockedHit` 记录 30/剩 14.6s；真实左键第一环命中训练靶 20→6（−14）、`lastAttack=null`、0 投射物；满 400ms 后点击 serial 1→2，106ms 内再点仍为 2，再等 500ms 点击→3；以 `peachUntilMs - 15000` 推算形态起点、到 `formEndedAt` 为 15006ms（世界时间）后 `transformed=false`、形态曲停止并恢复 `music_cave_ambient`、环清空；到期左键恢复 `mode='projectile'`。
  - 外观：真实键盘离开出生点让相机居中，环扩张到 62/176px 时暖金环可见；另一组临时隐藏 UI 并运行时把玩家移到空地，仅用于看清环形状（`visual2.json`，未改规则/命中）。
- 证据：15s 功能报告与截图在 `temp/画面讨论/黄桃形态_15s_2026-11-29/`（`report.json`、01–02），脚本 `temp/qw/verify_peach_15s.mjs`；10s 首版证据保留在同日 `黄桃形态_10s_2026-11-29/`（`report.json`、`cooldown.json`、`visual2.json` 与截图 01–03/07–11，环视觉未改）。均仅留 temp，不提交。
- 检查（2026-11-29 15s/400ms 终版，单独串行重跑）：`npm test` 全绿，78 文件 / 1076 用例（总 42.09s；最慢 `undergroundSea` 28.8s、`layerOneMap` 22.2s、`deepWater` 16.9s、`demoPacing` 10.0s）。`npm run validate:data` 0 error/14 warning，无新增音频 warning；`npm run build` 通过（assets:manifest 188 files、tsc 通过、vite 构建成功，仅既有主 chunk >500kB 警告）。
- 边界：15s 是世界模拟时间，暂停不推进、35% 慢动作下真实时长会超过 15s；`selfImmune` 与 `healOnItemKill 5` 是既有 M2 实现，未在本轮改动，待数据迁移时核对设计口径；形态结束会清空未到最大半径的环。
- 本轮未推送；与 M 键大地图同属本检查点提交（用户 2026-11-29 已确认）。
