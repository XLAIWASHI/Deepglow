# 地下世界 2D 像素探索冒险

Phaser 3.90.0 + TypeScript（strict）+ Vite 7 的 2D 像素探索游戏。
逻辑分辨率固定 `1024×576`，16px 网格；`Scale.NONE + setZoom` 做整数/分数缩放。

## 当前进度（2026-11-23）

- 检查点 0、数据层 25 JSON、占位素材管线、文档与子路径验收、真实素材加载入口、WASD 八向移动/地形碰撞/脚位相机、六快捷格/列表背包/武器切换、手枪/刀基础攻击与训练靶、玩家生命/受击/死亡重开、3 个基础 AI 敌人均已提交（最近 `f822140`）。
- step 10a 已实现并通过全量验收，待用户确认提交：右键投掷火/冰瓶与球；火瓶点燃可燃藤蔓并在约 4s 后烧焦；冰瓶冻结沙盒深水池 9 格、玩家可走上冰面、火瓶融冰并恢复对应 blocker；球命中弹簧触发 R19（竖向 120 / 重力 240 / 500ms），伪高度约 30px 后落地。D23 集中工程占位，调试补给只在 DEV/`?debug=1`；`rules.json` 仍是 D10 `tbd` 骨架且未被运行时读取，10b 必须映射回 JSON 规则。18 文件 / 245 条单测、build / 三壳 build:subpath / 数据与素材校验 / dev 完整三条链 + 生产子路径火链、弹簧链与冰冻结冒烟均通过。
- 重开：HP 回满、默认库存重建、时间清零、训练靶/3 个敌人/投射物/沙盒对象/冰覆盖重建；UIScene 保持存活；刷新不续玩。
- 初始持有 `fire_bottle` + `bowling_ball`，`pistol` + `knife` 为调试持有；快捷格初始为空，玩家在背包中手动放入或替换；数量 1 与武器归属为 P02/P08 工程占位（D17）；训练靶为 P12/D20；三敌为 P12/P17/D22；交互沙盒为 D23。
- 当前场景：`cave_test` 64×36 占位洞穴 + 玩家移动 + 程序化 HUD/背包 + 基础攻击/训练靶 + 玩家生命/死亡重开 + 3 个基础 AI 敌人 + 3 条属性交互沙盒链；无 `rules.json` 实体规则/Boss/正式敌人特技、道具拾取/使用、音效。
- 未交付真实 PNG 时，100 条视觉素材仍为**内存占位纹理**，零素材请求；玩家 7 张 sheet 注册 12 条动画。
- 被 assets JSON 引用的真实文件放入 `public/assets` 并执行 `npm run assets:manifest` 后会优先加载；缺失或加载失败自动回退占位。
- 验收脚本可读 `scene.playerFoot` / `scene.playerVelocity` / `scene.playerAnimation` / `scene.trainingTarget` / `scene.enemies` / `scene.playerHealth` / `scene.status` / `scene.lastAttack` / `scene.projectiles` / `scene.lastThrow` / `scene.lastPayload` / `scene.lastSpringLaunch` / `scene.springLaunches` / `scene.sandboxObjects` / `scene.surfaceIce` / `scene.waterBlockersDisabled` / `scene.throwables` / `scene.debugSupply`；库存与生命状态经 `__RUN_STATE__.inventory` / `__RUN_STATE__.health` 只读检查。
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
src/systems/interaction selector / calculators / height / surfaceGrid / runtimeRecipes / world（交互纯逻辑，不依赖 Phaser）
src/systems/input   InputMap（WASD + 归一化移动向量）
src/systems/map     TerrainGrid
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
- `鼠标右键`：投掷当前快捷格道具；只接受 `use.mode='throw'`，速度/射程读设计数据，250ms 冷却；火/冰瓶撞墙/进水/射程结束爆开，球撞墙或未冻结深水停住；背包打开、游戏暂停或玩家死亡时不投掷。
- `R` / `Enter`：死亡后重新开始；HP 回满、默认库存重建、场景目标与时间复位。
- 自动拾取不会顶掉已有快捷格；替换只由背包内的 1–6 手动触发。

## 下一步

1. step 10a 已全量验收，先发完整 diff（含未跟踪）+ 结果，确认后做唯一提交：`feat: 属性交互沙盒三条链`。
2. step 10a 确认后做 10b：把 5 条 runtime recipe 映射回 `rules.json`，补动态载荷效果/schema；`rules.json` 在 10b 前保持 D10 `tbd` 骨架且不接入运行时，不留永久第二套规则逻辑。
3. 10b 后再做 Boss 与第一层闭环；正式敌人特技、掉落、寻路留待对应设计确认。
4. 弹药/换弹仍挂 P08；道具拾取/使用、第二层留到后续步骤。
5. 真实 `cave` / `ocean` 布局与 objects 完整路径表仍等用户/策划提供。
6. audio/fonts 真实加载在对应素材交付后补。
