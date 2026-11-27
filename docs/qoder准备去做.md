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
