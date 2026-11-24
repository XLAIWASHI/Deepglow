# 地下世界 2D 像素探索冒险

Phaser 3.90.0 + TypeScript（strict）+ Vite 7 的 2D 像素探索游戏。
逻辑分辨率固定 `1024×576`，16px 网格；`Scale.NONE + setZoom` 做整数/分数缩放，世界相机再叠加 2 倍，可见 32×18 格。

## 当前进度（2026-11-23）

- 检查点 0、数据层 25 JSON、占位素材管线、文档与子路径验收、真实素材加载入口、WASD 八向移动/地形碰撞/脚位相机、六快捷格/列表背包/武器切换、手枪/刀基础攻击与训练靶、玩家生命/受击/死亡重开、3 个基础 AI 敌人、属性交互沙盒三条链、`rules.json` 运行时与第 9 节交互 `7867917`、模块 1「单层假 3D 墙 + 相机 2 倍」`d6fb80a` 均已提交（分支 `feature/Start`）。
- 模块 1：`planWallFaces()` 派生墙顶与朝南侧面，`SpriteFactory` 画顶面/墙脚阴影/侧面三层，深度固定为地面 0 → 墙顶 1 → 阴影 2 → 墙面 4 → 地图标记 6 → 敌人 9 → 玩家 10。
- 模块 2/3「配置驱动的正式第一层地图生成」：地图尺寸、节点、路由、连通性、内容分布、世界像素与相机范围全部读 `src/systems/map/mapConfig.ts` 的 `FIRST_LAYER_MAP_CONFIG`，**256×144 只是当前配置值**（160×96 / 224×128 / 320×180 同样只改配置即可生成）。模块 2（`d59b4d9`）与模块 3 Step A（`2dd8a4c`，`growthCarver` 不规则洞穴生长 + V1.0 设计源）已提交；Step B 已提交 `f7beed8`；Step C 已实现并通过全量验收、待用户确认提交：结构从「固定区域 + 笔直主路线」改为**种子化节点图 + 随机路由**（`nodePlacer` 抖动网格角色节点、`routeGraph` 随机化 Prim 干线与概率环路、内容配额按面积推导、`sealBorder` 修复边界挖穿），**终端按用户定案全链路删除**，主路线必要节点只剩 出生点 / 补给腔 / Boss 腔；节点之间的通道改由 `pathWalker.carveNaturalRoute` 逐格开挖（宽度 2–4 连续变化、多次转向、同 seed 逐格复现），等宽直角折线只保留给确定性回退布局。DEV 或 `?debug=1` 下用 `?map=layer1`（可配 `?seed=`）选正式图；支路与有内容死路、主湖水系、生态主题、`mapValidator` 尚未实现（Step D–H，D28/D29/D30/D31）。
- 重开：HP 回满、默认库存重建、时间清零、训练靶/3 个敌人/投射物/沙盒对象/冰/油/蒸汽/放置道具/transformed 重建；UIScene 保持存活；刷新不续玩。
- 初始持有 `fire_bottle` + `bowling_ball`，`pistol` + `knife` 为调试持有；快捷格初始为空，玩家在背包中手动放入或替换；数量 1 与武器归属为 P02/P08 工程占位（D17）；训练靶为 P12/D20；三敌为 P12/P17/D22；交互沙盒与规则数值占位为 D23/D24/D25。
- 当前场景：默认 `cave_test` 64×36 占位洞穴（单层假 3D 墙：墙顶 + 朝南侧面 + 墙脚阴影，2 倍镜头）+ 玩家移动 + 程序化 HUD/背包 + 基础攻击/训练靶 + 玩家生命/死亡重开 + 3 个基础 AI 敌人 + 28 条 `rules.json` 交互规则（R25 延期待做）；DEV 或 `?debug=1` 下加 `?map=layer1` 可切到**正式第一层 160×90 生成图**（可用 `?seed=` 指定种子），该图不生成训练靶、调试敌人与沙盒物体，只用程序化标记显示出生点/补给点/治疗点/终端/Boss 场入口；无 Boss/正式敌人特技、道具拾取/回收、音效，正式图的敌人遭遇点尚未实例化。
- 未交付真实 PNG 时，100 条视觉素材仍为**内存占位纹理**，零素材请求；玩家 7 张 sheet 注册 12 条动画。
- 被 assets JSON 引用的真实文件放入 `public/assets` 并执行 `npm run assets:manifest` 后会优先加载；缺失或加载失败自动回退占位。
- 验收脚本可读 `scene.playerFoot` / `scene.playerVelocity` / `scene.playerAnimation` / `scene.trainingTarget` / `scene.enemies` / `scene.playerHealth` / `scene.status` / `scene.lastAttack` / `scene.projectiles` / `scene.lastThrow` / `scene.lastPayload` / `scene.lastSpringLaunch` / `scene.springLaunches` / `scene.lastLanding` / `scene.lastBlast` / `scene.lastAttract` / `scene.lastTether` / `scene.lastLauncher` / `scene.lastItemCollision` / `scene.lastStatus` / `scene.lastContact` / `scene.lastSteam` / `scene.sandboxObjects` / `scene.surfaceIce` / `scene.surfaceOil` / `scene.waterBlockersDisabled` / `scene.steamClouds` / `scene.throwables` / `scene.items` / `scene.playerStatus` / `scene.transformed` / `scene.debugSupply`；地图与生成结果可读 `scene.mapSource` / `scene.mapSeed` / `scene.mapSize` / `scene.terrainTiles` / `scene.terrainBlockers` / `scene.terrainChunks` / `scene.visibleChunks` / `scene.visibleTerrainSprites` / `scene.layerOne`（区域、终端、遭遇、资源、counts、failures）；库存与生命状态经 `__RUN_STATE__.inventory` / `__RUN_STATE__.health` 只读检查。
- UI 全部程序化绘制，不建 `assets/ui.json`；右上角 HP 条、死亡失败遮罩；Tab 暂停并打开列表背包，Tab/Esc 关闭，Q 切换武器；滚轮关闭时循环快捷格，打开时滚动列表。

## 环境要求

- Node.js `>= 20.19`（开发使用 24.x）
- Python 3（仅 `data:dump` / `data:build` 需要，只用标准库）

## 快速开始

```bash
npm install
npm run dev
```

打开 http://127.0.0.1:5173/ 。生产预览用 `npm run build` + `npm run preview`。

## 常用命令

| 命令 | 用途 |
|---|---|
| `npm run dev` | 生成素材 manifest + Vite 开发服务器 |
| `npm run build` | 生成 manifest + `tsc --noEmit` + 生产构建（base `/`） |
| `npm run build:subpath` | 生成 manifest + 子路径生产构建（默认 base `/demo/`） |
| `npm run preview` | 预览 `dist/`（base `/`） |
| `npm run preview:subpath` | 预览子路径产物（`/demo/`） |
| `npm run typecheck` | 只跑 `tsc --noEmit`（使用已提交 manifest） |
| `npm test` | Vitest 全量单测（使用已提交 manifest） |
| `npm run assets:manifest` | 扫描 `public/assets` → `src/assets/publicAssets.generated.json` |
| `npm run data:dump` | `docs/物品清单.xlsx` → `temp/xlsx_dump.json`（gitignored） |
| `npm run data:build` | 导出 dump 并生成 25 个 JSON、验收追踪、规则快照 |
| `npm run validate:data` | 数据契约校验（缺素材记 warning） |
| `npm run validate:data:strict` | 缺素材按 error（无 PNG 时应为 100 error） |
| `npm run validate:assets` | 真素材检查（无 PNG 时如实报全缺、exit 0） |
| `npm run validate` | `validate:data` + `validate:assets` |

## 数据管线

- **唯一设计源**：`docs/物品清单.xlsx`。
- `scripts/export-xlsx-dump.py`（仅标准库）→ `temp/xlsx_dump.json`（gitignored）。
- `scripts/run-pipeline.ts` 串联 dump 与生成，产物为：
  - 25 个 `src/data/**` JSON（assets 9、gameplay 9、interaction 4、levels 3）；
  - `docs/验收追踪.md`（T01–T31 初始未运行）；
  - `tests/fixtures/rulesMatrix.generated.ts`（规则矩阵与设计字段快照）。
- `src/data/**` 是生成物，不手工编辑；`npm run build` / `npm test` 不读取 `temp/`。
- 不生成、不重导出 `交互规则表.xlsx`；不新增 `xlsx` 依赖。

## 素材策略

- `asset_id` 不是文件名；真实 URL 只由 assets JSON 的 `path` + Vite `BASE_URL` 生成。
- `scripts/export-asset-manifest.ts` 扫描 `public/assets`，按字典序生成 `src/assets/publicAssets.generated.json`，无时间戳。
- Boot 阶段只加载「assets JSON 引用」且「manifest 存在」的 image/spritesheet；真实纹理优先，缺失或加载失败回退内存占位。
- manifest 由 `dev` / `build` / `build:subpath` 自动重生成；`test` / `typecheck` 使用已提交版本。
- 当前没有真 PNG：`public/assets/` 下只有目录与 `.gitkeep`，不落任何假图。
- spritesheet 按素材 JSON 的 `frame_size` 与 `sheet` 的 `frame_count` / `margin_px` / `spacing_px` 切格（占位按单行，D13）。
- registry `assets.status = { planned, real, generated, failed }` 供验收读取；另有 `placeholder.*` 兼容键。

## 目录结构

```
src/assets       纹理规划、内存占位、素材清单入口、动画注册
src/config       xlsx 映射、数据校验、设计数据生成
src/data         25 个生成 JSON
src/entities     PlayerController（速度、朝向、idle/run 动画）
src/game          缩放、RunState（库存/生命/时间/重开）、全局配置；inventory/ 库存纯逻辑与默认 loadout
src/scenes       BootScene / GameScene（移动、碰撞、攻击/目标/敌人/受击接线）/ UIScene（HP、死亡遮罩、程序化 HUD 与背包）
src/systems/combat attack（瞄准数学、冷却、单次命中）、health（伤害/玩家无敌帧）、CombatTarget（目标受伤/死亡/显隐）、enemyRoster（三敌占位配置/AI 纯逻辑）
src/systems/interaction selector / calculators / height / surfaceGrid / ruleEngine / world（交互纯逻辑，不依赖 Phaser；运行时执行 rules.json 中 28 条已映射规则，R25 延期）
src/systems/input   InputMap（WASD + 归一化移动向量）
src/systems/map     TerrainGrid、wallFaces（假 3D 墙派生）、terrainChunks（分块裁剪）、
                    mapConfig（第一层唯一地图配置）、seededRandom / caveCarver / connectivity /
                    layerOneGenerator（种子化地图生成，均不依赖 Phaser）
src/systems/physics arcadeBody（schema body 偏移）
src/world        SpriteFactory
scripts          数据管线、校验、子路径构建
docs             设计文档与计划（只读约束见下）
tests            Vitest 单测与生成快照
```

## 设计文档与偏差记录

- 以下文件**只读**：`docs/设计大纲.md`、`docs/交互系统设计.md`、`docs/ASSET_CONFIG_SCHEMA.md`、`docs/ASSET_GUIDELINES.md`、`docs/物品列表.md`、`docs/文档修订记录.md`、`docs/实施计划审查意见.md`、`docs/素材清单详细描述.md`、`docs/物品清单.xlsx`、`参考图/参考图规则.md`。
- 所有实现偏差、占位、待定项只写 [`实现差异清单.md`](实现差异清单.md)。
- 计划口径以 [`docs/qoder准备去做.md`](docs/qoder准备去做.md) 为准；每次更新整体覆盖该文件。
- 不编造设计数值；未定项一律 `tbd` + P/D 引用。

## 验收钩子

- DEV 下始终暴露 `window.__GAME__` / `window.__RUN_STATE__`。
- 生产预览只在 URL 精确带 `?debug=1` 时暴露，且两个属性为只读绑定；`?debug=0` 或其它值不暴露。
- 钩子仅用于验收脚本读取画布、场景与时间轴，不参与游戏逻辑。

## 操作

- `WASD`：八向移动。
- `1–6`：关闭背包时选择快捷格；打开背包时把当前列表道具放入对应快捷格；目标槽已占用则显式替换，旧道具仍保留在列表。
- `Q`：切换手枪/刀。
- `Tab`：暂停并打开列表背包；`Tab` / `Esc` 关闭并恢复。
- `↑` / `↓`：背包列表选择。
- `鼠标滚轮`：关闭背包时循环切换快捷格（1→6→1）；打开背包时滚动列表选择；不切换快捷格，也不使用道具。滚轮事件会阻止页面滚动，阈值累积避免一格跳多格（D19）。
- `鼠标左键`：使用当前武器攻击；手枪向鼠标方向发射投射物，刀做近距离判定；冷却期间点击无效；背包打开、游戏暂停或玩家死亡时不攻击。
- `鼠标右键`：按当前快捷格道具的 `use.mode` 分派——投掷火/冰/水/油/风瓶与球、放置炸弹/磁铁、抓钩锚点、食用黄桃；靠近已放置发射器时右键转向。速度/射程读设计数据；火/冰瓶撞墙/进水/射程结束爆开，球撞墙或未冻结深水停住；背包打开、游戏暂停或玩家死亡时不使用。
- `E`：靠近已放置发射器时，把当前快捷格中 `launchable` 的道具装填进去，再右键发射（R23，D25 占位）。
- `R` / `Enter`：死亡后重新开始；HP 回满、默认库存重建、场景目标/交互对象/状态与时间复位。
- 自动拾取不会顶掉已有快捷格；替换只由背包内的 1–6 手动触发。

## 下一步

1. 模块 3 Step B 已提交 `f7beed8`；Step C（`pathWalker` 弯曲变宽自然通道 + `trunkSpines` 诊断与全图骨架截图）已全量验收，先发完整 diff（含未跟踪）+ 验收报告，确认后做唯一一次检查点提交。
2. 模块 3 Step D–H：支路与有内容死路（含环路密度校准）→ `hydrology` 主湖/水道/桥或结冰点 → 三生态主题随机分布 → 内容与敌人按面积/主题分布 → `mapValidator` hard/soft 与回退 → 多种子完整地图截图验收 + **≥10 seed 统计复测**（用户要求）。
3. 模块 4：标题菜单 → 可跳过教学试炼 → 正式第一层 → **击败 Boss 后生成出口，玩家自选「继续探索」或进入出口触发结算**（终端已取消）；含长按 R 约 1.0 秒重开换新种子新图、暂停、点数/制作/补给箱/治疗点，以及把正式图约 58 个敌人遭遇点实例化为运行期敌人（含正式行为）。
4. 模块 5：两段式右键 + 35% 慢动作与真实阻碍指示线（前置：统一虚拟时钟）；模块 6：奇幻地底风 UI 与目标指引。
5. R25 延期待做；Boss 本体 AI、第二/三层、道具拾取/回收、弹药/换弹、audio/fonts 与真实素材不在当前范围。
