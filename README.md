# 地下世界 2D 像素探索冒险

Phaser 3.90.0 + TypeScript（strict）+ Vite 7 的 2D 像素探索游戏。
逻辑分辨率固定 `1024×576`，16px 网格；`Scale.NONE + setZoom` 做整数/分数缩放，世界相机再叠加 2 倍，可见 32×18 格。

## 当前进度（2026-11-24）

- 已提交：检查点 0、数据层 25 JSON、占位素材管线、文档与子路径验收、真实素材加载入口、八向移动/地形碰撞/脚位相机、六快捷格/列表背包/武器切换、手枪/刀基础攻击与训练靶、玩家生命/受击/死亡重开、3 个基础 AI 敌人、属性交互沙盒三条链、`rules.json` 运行时与第 9 节交互 `7867917`、模块 1「单层假 3D 墙 + 相机 2 倍」`d6fb80a`、模块 2 配置驱动地图 `d59b4d9`、Step A `2dd8a4c`、Step B `f7beed8`、Step C `3da9c2e`、Step D `a28c853`（分支 `feature/Start`）。
- 待提交工作区：**Step E 水系**（D33，当前 v3 多湖，D37 还要改成折中口径）、**Step F 主题**（D34，仅数据层）、**素材交付集成**（D35，149 张真实 PNG + 19 条 WAV）、**交互/视觉 bug 修复轮**（D36，拾取/回收、扣数、磁铁、抓钩、斥力球、油/冰覆盖等）。
- 地图：`FIRST_LAYER_MAP_CONFIG` 仍是唯一入口，**256×144 是当前配置值**（160×96 / 224×128 / 320×180 同样只改配置即可生成）。结构按 `docs/地图生成设定.md` V1.0：随机节点图、随机路由、支路、水系、生态主题；**终端已取消**，主路线必要节点只剩 出生点 / 补给腔 / Boss 腔。
- 第一层 Boss 定为**巨大骷髅**（重拳/骨臂/地刺 + 半血阶段）；桃金史莱姆是每局唯一特殊怪（随机支路末端），掉黄桃。**第二层永久移除**（文件保留，不再规划/实现）。
- 初始持有 `fire_bottle` + `bowling_ball`，`pistol` + `knife` 为初始武器；快捷格初始为空，玩家在背包中手动放入或替换；数量与武器归属为 P02/P08 工程占位（D17）；训练靶为 D20；三敌为 D22；交互数值为 D23–D25；当前全部裁定见 `docs/设计基线.md`（D37）。
- 当前场景：默认 `cave_test` 64×36 占位洞穴（单层假 3D 墙，2 倍镜头）+ 移动 + 程序化 HUD/背包 + 基础攻击/训练靶 + 生命/死亡 + 3 个调试敌人 + 28 条 `rules.json` 交互规则（R25 延后，R13 的 `contact_tick` 待补）；DEV 或 `?debug=1` 下加 `?map=layer1` 可切到正式第一层生成图（`?seed=` 指定种子）。正式图目前只有地形 + 装饰 + 补给站精灵 + 程序化标记，**敌人遭遇点尚未实例化，无 Boss/出口/结算**。
- 素材：`public/assets` 已有 149 张真实 PNG + 19 条 WAV；169 个素材条目只缺 `enemy_peach_slime`。缺失项回退内存占位，不落假 PNG。
- 验收脚本可读 `scene.playerFoot` / `scene.playerVelocity` / `scene.playerAnimation` / `scene.trainingTarget` / `scene.enemies` / `scene.playerHealth` / `scene.status` / `scene.lastAttack` / `scene.projectiles` / `scene.lastThrow` / `scene.lastPayload` / `scene.lastSpringLaunch` / `scene.springLaunches` / `scene.lastLanding` / `scene.lastBlast` / `scene.lastAttract` / `scene.lastTether` / `scene.lastLauncher` / `scene.lastItemCollision` / `scene.lastStatus` / `scene.lastContact` / `scene.lastSteam` / `scene.sandboxObjects` / `scene.surfaceIce` / `scene.surfaceOil` / `scene.waterBlockersDisabled` / `scene.steamClouds` / `scene.throwables` / `scene.items` / `scene.playerStatus` / `scene.transformed` / `scene.debugSupply`；地图与生成结果可读 `scene.mapSource` / `scene.mapSeed` / `scene.mapSize` / `scene.terrainTiles` / `scene.terrainBlockers` / `scene.terrainChunks` / `scene.visibleChunks` / `scene.visibleTerrainSprites` / `scene.layerOne`（节点、遭遇、资源、counts、failures）；库存与生命状态经 `__RUN_STATE__.inventory` / `__RUN_STATE__.health` 只读检查。
- UI 目前仍是程序化绘制（HP、六格、武器、背包列表）；交付的 15 项 UI 素材（面板/血条/快捷格/按钮）**尚未接入**，属 D37 的模块 8。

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
| `npm run validate:data:strict` | 缺素材按 error（当前缺 `enemy_peach_slime`） |
| `npm run validate:assets` | 真素材检查 |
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
- 当前真实素材：149 张 PNG + 19 条 WAV；169 个条目只缺 `enemy_peach_slime`。`素材交付_v1/` 是原始交付包（gitignored），内容已复制到 `public/assets/`。
- spritesheet 按素材 JSON 的 `frame_size` 与 `sheet` 的 `frame_count` / `margin_px` / `spacing_px` 切格；交付的静态变体表可能没有 `animations` 字段，运行期一律可选链。
- registry `assets.status = { planned, real, generated, failed }` 供验收读取。

## 目录结构

```text
src/assets       纹理规划、内存占位、素材清单入口、动画注册
src/config       xlsx 映射、数据校验、设计数据生成
src/data         27 个生成 JSON（assets 11 / gameplay 9 / interaction 4 / levels 3）
src/entities     PlayerController（速度、朝向、idle/run 动画）
src/game         缩放、RunState（库存/生命/时间/重开）、全局配置；inventory/ 库存纯逻辑与默认 loadout
src/scenes       BootScene / GameScene（移动、碰撞、攻击/目标/敌人/受击/交互/拾取接线）/ UIScene（HP、死亡遮罩、程序化 HUD 与背包）
src/systems/combat attack（瞄准数学、冷却、单次命中）、health（伤害/玩家无敌帧）、CombatTarget（目标受伤/死亡/显隐）、enemyRoster（三敌占位配置/AI 纯逻辑）
src/systems/interaction selector / calculators / height / surfaceGrid / ruleEngine / world（交互纯逻辑，不依赖 Phaser；运行时执行 rules.json 中 28 条已映射规则，R25 延期）
src/systems/input   InputMap（WASD + 归一化移动向量）
src/systems/map     TerrainGrid、wallFaces、terrainChunks、mapConfig、seededRandom / nodePlacer / routeGraph /
                    caveCarver / growthCarver / pathWalker / branchCarver / hydrology / themeDistribution /
                    connectivity / layerOneGenerator（种子化地图生成，均不依赖 Phaser）
src/systems/physics arcadeBody（schema body 偏移）
src/world        SpriteFactory
scripts          数据管线、校验、子路径构建
docs             设计文档与计划（只读约束见下）
tests            Vitest 单测与生成快照
```

## 设计文档与偏差记录

- 以下文件**只读**：`docs/设计大纲.md`、`docs/交互系统设计.md`、`docs/ASSET_CONFIG_SCHEMA.md`、`docs/ASSET_GUIDELINES.md`、`docs/物品列表.md`、`docs/文档修订记录.md`、`docs/实施计划审查意见.md`、`docs/素材清单详细描述.md`、`docs/物品清单.xlsx`、`参考图/参考图规则.md`。
- 所有实现偏差、占位、待定项只写 [`实现差异清单.md`](实现差异清单.md)；本轮全部裁定登记为 **D37**。
- 设计与范围的当前口径见 [`docs/设计基线.md`](docs/设计基线.md)（v3），它只做索引，不替代设计源。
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
- `鼠标右键`：当前是**一次右键直接使用**——按当前快捷格道具的 `use.mode` 分派投掷/放置/吸引/抓钩/食用；靠近已放置发射器时右键转向。D37 已定改为**两段式右键 + 35% 慢动作**，属模块 7，尚未实现。
- `E`：靠近已放置发射器时装填 `launchable` 道具；否则拾取最近的可回收道具（D36）。
- `R` / `Enter`：死亡后**立即**重开；D37 已定改为**长按 R 约 1.0 秒**，尚未实现。
- `Esc`：当前只在背包打开时关闭背包；D37 已定补**暂停面板**（继续/重开/回标题），尚未实现。
- 自动拾取不会顶掉已有快捷格；替换只由背包内的 1–6 手动触发。

## 下一步

1. 把工作区（Step E/F + 素材集成 + D36 修复）收口为一个检查点提交，再按 `docs/设计基线.md` 的 D37 口径开工。
2. Step G：正式图敌人/资源/交互物按面积与主题实例化；主题 tint + 装饰接渲染。
3. 模块 4/6 合流：标题/独立教学/正式入口/暂停/长按 R/出口结算 + 三敌正式行为 + 巨大骷髅 Boss + 桃金史莱姆/黄桃。
4. 模块 5：点数/制作/补给箱/治疗；模块 7：统一虚拟时钟 → 两段式右键 + 35% 慢动作；模块 8：交付 UI 素材 + 目标指引；音频最小接入。
5. 全量回归、数据/素材校验、三壳构建、浏览器完整流程实玩。
