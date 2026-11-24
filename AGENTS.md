# AGENTS.md

本文件是仓库级协作约束。开始任何任务前先读本文件与 `docs/qoder准备去做.md`。

## 项目与栈

- Phaser 3.90.0 + TypeScript `~5.9.3`（strict）+ Vite 7 + Vitest 4；Node `>= 20.19`。
- 逻辑分辨率 `1024×576`，`TILE_SIZE = 16`，`Scale.NONE + setZoom` 做整数/分数缩放；世界相机叠加 `WORLD_CAMERA_ZOOM = 2`，可见 32×18 格。
- 入口 `src/main.ts`：先创建唯一 `RunState`，通过构造函数注入 `GameScene` 与 `UIScene`；可见性守卫与场景共用该实例。
- 当前为 Day-1 移动、库存、基础攻击、生命与交互沙盒场景：64×36 占位洞穴（单层假 3D 墙：墙顶 + 朝南侧面 + 墙脚阴影，相机 2 倍）+ WASD 八向移动、Arcade 墙体碰撞、相机跟随、六快捷格 + 列表背包 + 手动替换 + 武器切换 + 滚轮选格/滚列表 + 手枪/刀基础攻击 + 一个静止训练靶 + 玩家 HP/受击/死亡重开 + 3 个调试点生成的正式敌人（基础索敌/追击/接触伤害）+ 右键五种使用模式（投掷/放置/吸引/抓钩/食用）+ `rules.json` 29 条规则中 28 条已映射（R13 待补 `contact_tick`，R25 延期）；另有**配置驱动的种子化正式第一层地图生成**（当前 **256×144**，DEV/`?debug=1` 下 `?map=layer1` 选用，16 格分块裁剪），已按 `docs/地图生成设定.md` V1.0 落地 Step A（`growthCarver` 不规则洞穴生长，已提交 `2dd8a4c`）、Step B（`nodePlacer` 抖动网格节点图 + `routeGraph` 随机生成树与概率环路取代固定区域/笔直主路线、配额按面积推导、`sealBorder`、**终端全链路删除**，已提交 `f7beed8`）与 Step C（`pathWalker` 弯曲变宽自然通道，`3da9c2e`）、Step D（`branchCarver` 支路与强制内容，`a28c853`）；Step E 水系、Step F 主题、素材交付（D35）与交互/视觉修复（D36）在待提交工作区；Step G/H/I 未做；正式图敌人遭遇点尚未实例化；无 Boss/正式敌人特技、弹药/换弹。**第二层已永久移除（D37）**；Boss 定为巨大骷髅（D37）。

## 硬约束

1. **只读设计文档**：不得修改 `docs/设计大纲.md`、`docs/交互系统设计.md`、`docs/ASSET_CONFIG_SCHEMA.md`、`docs/ASSET_GUIDELINES.md`、`docs/物品列表.md`、`docs/文档修订记录.md`、`docs/实施计划审查意见.md`、`docs/素材清单详细描述.md`、`docs/物品清单.xlsx`、`参考图/参考图规则.md`。其余 `docs/` 设计文档也默认只读，除非用户明确要求。
2. **唯一设计源**：`docs/物品清单.xlsx`。不生成/不重导出 `交互规则表.xlsx`，不新增 `xlsx` 依赖。
3. **偏差只写 [`实现差异清单.md`](实现差异清单.md)**，不得回写设计文档。
4. **不落假 PNG**：真实素材已部分交付（D35：`public/assets` 149 张 PNG + 19 条 WAV，169 素材条目仅 `enemy_peach_slime` 未交付）；缺失项如实报告，不得用占位图或无关 PNG 重命名冒充。占位纹理仍只在内存生成。
5. **`asset_id` 不是文件名**：真实 URL 只从 assets JSON 的 `path` 读取。
6. **不编造设计数值**：未定项一律 `tbd` + P/D 引用，并在差异清单登记；不要静默拍板设计待定项。
7. **计划口径**：`docs/qoder准备去做.md` 为准；每次更新**整体覆盖**该文件，根目录旧计划不再写入。
8. **不入库**：`temp/`、`dist/`、日志、派生报告；`npm test` / `npm run build` 不得依赖 `temp/`。

## 工作流

1. 大步骤开始前先报告方案；完成一步先报告结果，等用户确认再继续。
2. 每个检查点**只做一个提交**；提交前给出完整 diff（含未跟踪）、类型检查、单测、构建与浏览器结果。
3. 未获明确确认不得提交，也不得连续提交。
4. 提交范围只含本步文件；排除 `temp/`、`dist/`、受保护设计文档、`交互规则表.xlsx`、`素材交付_v1/`（原始交付包，内容已复制到 `public/assets/`）与**占位/伪造 PNG**；用户交付的真实素材 PNG/WAV 按 D35 入库。
5. 新增临时偏差项从 D37 起编号（D20 训练靶、D21 生命、D22 三敌人、D23 交互沙盒、D24 规则映射、D25 第 9 节交互占位、D26 球-球碰撞/磁铁首吸、D27 假 3D 墙/相机倍率、D28 第一层地图生成、D29 地图生成 V1.0 转向/终端废弃/水系口径、D30 Step B 节点图与实测偏差、D31 Step C 自然通道与度量口径、D32 Step D 支路与强制内容、D33 Step E 主湖水系、D34 Step F 生态主题（仅数据层）、D35 素材交付集成、D36 素材接入后的交互与视觉 bug 修复轮、D37 设计裁定合集（V1.0 地图 / 第二层永久移除 / Boss 骷髅 / 教学 / 音频 / 水系折中 / 敌人数值源 / UI / 主题 / 浅水 / R13 / 抓钩 / 黄桃 / 风 / 标记 / 暂停 / 场景拆分）已用）；先检查 `实现差异清单.md` 现有 D 表。

## 常用校验

```bash
npx tsc --noEmit
npm test
npm run assets:manifest       # public/assets → src/assets/publicAssets.generated.json
npm run build
npm run build:subpath
npm run validate:data          # 0 error / 13 warning（素材已交付，缺 enemy_peach_slime 与未登记动画）
npm run validate:data:strict   # 1 error / 12 warning / exit 1（enemy_peach_slime.png 未交付，预期）
npm run validate:assets        # 169 条目 / 磁盘 168 / 1 项缺失
```

- 单测当前 454 条（26 个文件）；step 6 覆盖 `InventoryState` 默认 loadout、空槽分配、显式手动替换、自动分配不替换、同道具唯一、滚轮选槽、选槽与武器切换；step 7 覆盖瞄准归一化、冷却门控、近战距离/夹角、投射物射程/单次命中；step 8 覆盖 `Damageable`/`PlayerHealth` 扣血、击杀、无敌帧边界、死亡后拒绝伤害、重置与重开后 HP/库存/时间复位；step 9 覆盖三敌配置唯一性、可受伤/死亡/重置、索敌范围与归一化追击、每敌接触门控、不同敌人连续接触仍受玩家无敌帧限制；step 10a 覆盖选择器、点燃/烧焦、冻结/融冰/到期/玩家格保护、弹簧参数与伪高度、滚动摩擦、库存消耗/发放/revision；step 10b 覆盖 `rules.json` 匹配（含 `not_states`）、4 条可执行规则与 25 条 tbd 骨架、R19 方向、R20 有符号冲量；第 9 节覆盖 28 条可执行规则、R25 延期、水火油风蒸汽/爆炸/磁铁/抓钩/黄桃/发射器、`throw` / `place` / `attract` / `tether` / `consume` 五种使用模式，以及球-球 R11 碰撞与磁铁首吸倍率；模块 1 覆盖 `planWallFaces` 的墙顶全集、仅南邻可走才出侧面、南邻墙/水不出、最底行无南邻、行主序稳定与空网格；模块 2 覆盖配置自校验与非法配置抛错、7 个种子的尺寸/区域/终端与全部关键点位可达（用运行期同一套 `TerrainGrid`）、同 seed 一致 / 不同 seed 有差异、`maxAttempts: 0` 回退且回退布局与种子无关并自身连通、湖不切断主路线、120×70 与 200×110 仅改配置即可生成、恢复默认仍 160×90、`cave_test` 不受正式配置影响，以及 `planTerrainChunks` / `chunkIndexOf` / `visibleChunkIndices` 的分块铺满、截断、越界与视口可见集；模块 3 Step A（`tests/caveGrowth.test.ts`）覆盖 `caveGrowth` 配置自校验与非法值抛错、团块数量/面积区间、裂隙折线与加宽、`growChance` 凹凸轮廓、跨腔不合并（8 邻域岩壁缓冲）、孤立单格岩点回填、同 seed 逐格复现 / 异 seed 形态与数量差异、区域分离轴间隙不足时抛错；模块 3 Step B（`tests/layerOneMap.test.ts` 重写为 74 条）覆盖配置自校验（含 256×144 为用户确认值、`minNodeDistanceTiles > maxRadius`、`cellJitterRatio`、`minSpawnToBossTiles` 越界、`fillChance` 只能给 minor 等非法配置抛错）、候选格模型公式与面积驱动配额、逐 seed 节点位置（角色数量区间、两两切比雪夫 ≥ 26、中心在边距内、补给→Boss 曼哈顿 ≥ 55、同 seed 一致、不同 seed 指纹不同）、路由图（干线 n−1、环路 ≤ `maxLoopEdges` 且 < n−1、补给到 Boss 与每个节点均有路径、环路不重复干线、<2 节点或缺 Boss 抛错）、逐 seed 生成（无失败无回退、`reachableTiles === walkableTiles`、补给箱/治疗点/Boss 入口/**每个节点中心**/资源/遭遇点全可达、每节点开阔度 ≥ `minNodeOpenRatio`、最外圈全是墙、可行走率区间）、逐字节确定性、`maxAttempts: 0` 回退且回退布局与种子无关、160×96 / 224×128 / 320×180 仅改配置即可生成、120×70 被默认节点布局明确拒绝、`cave_test` 不受正式配置影响；模块 3 Step C（`tests/pathWalker.test.ts` 54 条 + `layerOneMap` 7 条）覆盖 `paths` 段自校验与非法值抛错、骨架逐格 4 连通并终结于目标、`width×width` 落笔 footprint 精确、深水一律填成地板、骨架点不进入 `marginTiles`、预算耗尽仍逐格打通（`finishWalk` 补记回归）、单条直段不超过 `maxStraightTiles + finalApproachTiles`、蜿蜒度与宽度分档/±1 渐变、逐格确定性与跨 seed 形状差异、干线骨架数 == 干线边数、回退图 `trunkSpines` 为空且 `reachableTiles === walkableTiles`；模块 3 Step E（`tests/mapHydrology.test.ts` 10 条）覆盖主湖放置边界约束、尺寸区间、深水核与浅水环、水道起点与长度、桥/结冰点间距、完整水系生成、同 seed 一致/异 seed 差异、正式图包含水系、回退布局不生成水系；模块 3 Step F（`tests/themeDistribution.test.ts` 11 条）覆盖主题区域数量（3-5 个）、主题类型有效性、边界范围、`getThemeAt` 查询、`getThemeTint` 颜色值、同 seed 一致/异 seed 差异、正式图包含主题、回退布局不分配主题、区域允许重叠。
- `dev` / `build` / `build:subpath` 会自动重生成 manifest；`test` / `typecheck` 使用已提交版本。
- 换图流程：放文件 → `npm run assets:manifest` → 重启 dev；删文件后再执行一次 manifest 复原。
- 三壳构建（Git Bash / cmd / PowerShell）都应执行 `npm run build:subpath` 成功，且 `dist/index.html` 引用 `/demo/assets/...`。
- 子路径预览：`npm run preview:subpath` → `http://localhost:4173/demo/`。

## 数据管线

```bash
npm run data:dump    # docs/物品清单.xlsx → temp/xlsx_dump.json（gitignored）
npm run data:build   # dump → 25 JSON + docs/验收追踪.md + tests/fixtures/rulesMatrix.generated.ts
```

- `src/data/**`、`docs/验收追踪.md`、`tests/fixtures/rulesMatrix.generated.ts` 是生成物，不手工编辑。
- 25 个 JSON 的 output 必须确定性：稳定键序、UTF-8 无 BOM、`\n` 换行、末尾换行。
- 校验器警告数按「素材引用总数 − 磁盘已存在数」动态计算，不写死。

## 代码约定

- 严格 TypeScript（`noUncheckedIndexedAccess`、`noImplicitOverride`、`noUnusedLocals`）；`exactOptionalPropertyTypes` 关闭。
- JSON 在模块边界用 `unknown` + 类型断言接入；形状由 `validate:data` 守护，运行时不再复制整套校验。
- 纯规划/查询模块（如 `texturePlan`、`TerrainGrid`）不依赖 Phaser，保持 Node 单测可跑；Phaser 类型用 `import type`。
- 占位纹理只在内存生成、不得产生额外素材请求；真实素材仅按 manifest + assets JSON `path` 加载，失败回退占位。
- 玩家 origin 取素材 JSON 的 `anchor`；spritesheet 用 `frame_size` + `sheet` 的 `frame_count` / `margin_px` / `spacing_px`。
- Arcade 只负责 XY 速度与碰撞，不重复积分位置；玩家 body offset 由 `arcadeBody` 按 schema 公式计算。
- `InventoryState` 等库存逻辑不依赖 Phaser；UI 只读 `RunState.inventory` 并调用命令，不直接改内部数组。
- 自动分配只填空槽；暂停时手动按 1–6 可显式替换已占用槽，旧道具保留在背包；同一道具只占一个槽；不自动替换。UI 面板用交付 UI 素材（D37/D35），文字与布局程序化；`assets/ui.json` 已由 D35 建立。
- 鼠标滚轮（D19）只在 canvas 上监听并 `preventDefault`；关闭背包时循环快捷格，打开时滚动列表；阈值 80，单次事件最多走一步。
- Tab 打开背包时只暂停 GameScene，UIScene 保持活动；关闭不补算暂停时间；GameScene 在 `PAUSE` 事件清零玩家 body 速度并切回 idle。
- `TerrainGrid` 越界语义：`null`/`-1`、不可走、碰撞、摩擦 1。
- 单层假 3D 墙（D27）：`planWallFaces()`（纯逻辑，不依赖 Phaser）从静态网格派生墙顶与「南邻可走才有」的朝南侧面；`SpriteFactory` 用同一 `terrain_cave_wall` 纹理 + tint 画顶面/侧面，墙脚阴影用程序化 Graphics。深度固定：地面 0 → 墙顶 1 → 阴影 2 → 墙面 4 → 敌人 9 → 玩家 10。墙格实心，玩家只可能站在墙南侧（永远在墙前），因此不做「墙升起遮挡玩家」的动态遮挡；只有将来加入高于 1 格的前景物体才按脚点 y 排序引入遮挡。
- 正式第一层地图（D28 结构口径已被 D29/D30 取代）由 `src/systems/map/mapConfig.ts` 的 `FIRST_LAYER_MAP_CONFIG` 单一入口驱动：生成器、边界、节点、路由、连通性、内容分布、相机与世界像素一律读配置，**尺寸是配置值不是算法常量**；改宽高只改这份配置（160×96 / 224×128 / 256×144 / 320×180 均只改配置即可生成，120×70 会被节点容量校验拒绝，需同时下调间距与半径）。纯逻辑链 `seededRandom → nodePlacer → caveCarver → growthCarver → routeGraph → connectivity → layerOneGenerator` 不依赖 Phaser；节点用角色（`supply` / `hub` / `boss` / `minor`）+ 抖动网格候选格布置，**间距是结构性保证**（格边长 = `minNodeDistanceTiles + jitterSpan`，中心只在格内抖动），不用拒绝采样；路由用随机化 Prim 生成树 + 概率补环；腔体/水体/内容配额一律**按面积推导**（`regionCaveBudgetFor`、`layerOneDensityCount`），不能写成每区固定条数，否则大图会校验失败回退。校验失败按 `maxAttempts` 重试，全部失败回退到与种子无关的固定布局（`cellular` 策略 + 生成树直廊）。正式图**不写入 `src/data/**`**（那里只能由 xlsx 生成），由 `src/game/activeMap.ts` 的 `resolveActiveMap(runState)` 在运行期按本局种子生成；默认仍是 `cave_test`，只有 DEV/`?debug=1` 且 `?map=layer1` 才走正式图。`cave_test` 64×36 只作沙盒回归，训练靶/调试三敌人与沙盒物体都由 `sandboxMode` 门控。
- 节点腔体编排顺序固定（D30）：逐节点 `carveGrownCaves → 每腔 forceOpenCross + eraseWallBand → 节点中心 forceOpenCross → joinBlobsToCenter → keepComponentAt` → **`sealBorder`**（包围盒按半径外扩会压到地图边缘，生长与边带擦除因此挖穿 `marginTiles` 实心圈） → 湖泊（**先于小路开挖**，所以深水永不切断主路线） → 路由逐条边（正式图 `pathWalker.carveNaturalRoute`，回退图 `carveMainRoute` 直廊） → 从出生点做一次全图 `keepComponentAt`（碎洞与被水切断的分支一律回填，因此不存在走不到的洞穴） → 浅滩 → 内容点位。改动这条顺序前必须重跑 `tests/layerOneMap.test.ts` 的连通性与边界环断言。
- 正式通道形状（D31）：节点之间的路由一律由 `src/systems/map/pathWalker.ts` 的 `carveNaturalRoute()` 逐格开挖（宽度 `[2,4]` 内 ±1 渐变、每段重抽直段上限、`meanderChance` 允许绕路、限制在端点包围盒 + `leewayTiles` 且不进 `marginTiles` 实心边），落笔即地板（含深水，因此水不切断主路线）；`caveCarver.carveMainRoute` 的等宽直角折线**只服务确定性回退布局**（回退要求与种子无关且必出得来，不能随机）。骨架是 4 连通的，所以连通性用 4 邻域是对的；`LayerOneMapResult.trunkSpines` 只是诊断/截图/测试用的真实落笔记录，不参与游戏逻辑，也不得拿节点中心连线代替。直线段度量必须分层报（骨架级 / 通道带内 / 全图含节点矩形边与贴边实心框），单看「全图最长直线段」会把节点裁剪边算进来，误判成通道没弯曲。
- 大地图的渲染规模用 16 格分块裁剪解决（与尺寸无关）：`terrainChunks.ts` 规划块与视口可见集，`SpriteFactory` 把每格对象归块，`GameScene` 每帧只让与视口（+256px 余量）相交的块可见；静态 body 只给「非行走且八邻域内有可行走格」的墙格。裁剪只影响渲染，Arcade body 与可见性无关，隐藏块不会让玩家穿墙。实测 256×144（36864 格 / 144 块 / 可见块随走位 20～25 / 可见对象约 5780 / 4834 blocker）仍 60–61fps。
- 验收钩子只在 DEV 或精确 `?debug=1` 下暴露 `__GAME__/__RUN_STATE__`，属性只读、不提供修改接口；不得参与游戏逻辑。选图参数 `?map=layer1` 与 `?seed=` 同样只在 debug 下生效。
- 攻击只读 `RunState.inventory.currentWeapon` 与 `weapons.json`；瞄准用 `pointer.worldX/worldY`；左键攻击；背包打开或 GameScene 暂停时不攻击。手枪投射物/刀近战的纯数学与冷却在 `src/systems/combat/attack.ts`，不依赖 Phaser。
- 右键按当前快捷格道具的 `use.mode` 分派：`throw` 投掷、`place` 放置（炸弹自动 armed）、`attract` 放置磁铁（放置当帧强吸一次，之后每 500ms 吸附）、`tether` 抓钩、`consume` 食用；速度/射程读 `use.speed / use.range_px`，工程常量集中在 D23/D25/D26。左键攻击与右键使用互不替代；靠近已放置发射器时右键转向，`E` 装填当前快捷格的 `launchable` 道具后再右键发射（R23，D25 占位）。瓶子撞墙/进入深水/射程结束爆开，球撞墙或未冻结深水停住；投出/滚停的球可经 R11 互相撞动（D26）。
- **使用即扣数与回收（D36）**：`throw` / `place` / `attract` / `tether` 四条右键路径必须各调一次 `consumeOnUse()`（失败路径不得扣）；可回收实例落地后由 `E`（`pickupNearestItem()`）取回并回填空快捷格，出界/陷深水/贴墙停稳的实例在 `STRANDED_MS` 后搬回玩家脚边；`settleItem()` 必须清零速度。油面与冰面只铺可行走格（浅滩是可走地板，不得与自己生成的 blocker 冲突）。
- **交付动画取键（D35）**：特效、子弹、水体动画一律用 `animationKeyFor(assetId, animId)` 按 asset_id 拼键并用 `g.anims.exists(key)` 探测，禁止按全局索引推算键或假设交付表有 `animations` 字段（静态变体表本就缺该字段，运行期必须可选链）；表内无动画才回退程序化形状。
- 训练靶（D20）只在 `cave_test` 场景内硬编码，不写入 `src/data/levels/cave.json`；HP/位置/近战半角/复活时间均为工程占位，不当作正式敌人数值。
- 生命/伤害纯逻辑在 `src/systems/combat/health.ts`（`Damageable` / `PlayerHealth`），不依赖 Phaser；玩家生命由唯一 `RunState.health` 持有，重开调用 `RunState.reset()` 重建库存、生命与时间。
- 受伤/死亡/显隐/可选复活的 Phaser 目标统一用 `CombatTarget`；训练靶与 3 个敌人共用，不在 GameScene 复制目标代码。
- 三敌人运行期数值目前集中在 `src/systems/combat/enemyRoster.ts`（D22）：只在 `cave_test` 调试点生成，不写入 `levels/cave.json`；HP/速度/接触伤害/索敌/间隔/点位均为 P12/P17 工程占位；只做索敌范围内直线追击与接触伤害，无发光甲虫俯冲、史莱姆跳跃、蠕虫钻地、寻路、掉落、复活。**D37 要求把数值迁到 `src/data/gameplay/enemies.json`（改生成器重生成），`enemyRoster` 只留行为与点位。**
- 接触伤害先过每敌 `ContactAttackGate`，再由 `PlayerHealth` 的 800ms 无敌帧最终门控；registry 用 `scene.enemies` 提供三敌快照（`scene.slime` 已移除）。
- 玩家受击闪白 80ms、无敌帧 800ms、接触伤害 10 均为工程占位；UIScene 右上角绘制 HP 条与 `HP 当前/最大` 文本，HP 归零暂停 GameScene 并显示失败遮罩，R/Enter 立即重开（D37 改为长按 R 约 1.0 秒）。重开从 UIScene 使用 `scene.stop(GameScene)` + `scene.launch(GameScene)`，不能用 `ScenePlugin.start`（会关闭 UIScene）。
- 交互核心在 `src/systems/interaction/**`，不依赖 Phaser；规则选择只能用 tags/capabilities/attributes/states/not_states/events/calculators/effects，禁止按 `itemId` 分支。运行时只从 `src/data/interaction/rules.json` 读取规则：29 条中 28 条已映射，其中 **R13 的 `contact_tick` 尚未接线（D37 补）**、R25 延期；R01/R02 的事件仍按 D24 收窄；R01 只释放 heat/cold/water/oil/wind，路径仍为 `projectile_hit` / `range_end`；R02 点燃只走 `collision`；10a 的 `runtimeRecipes.ts` 已删除，不得恢复第二套规则逻辑。
- 深水按「静态 blocker 阻挡、运行时冰覆盖通行」处理（D16/D23）；`SurfaceGrid` 仅内存维护冰格，按格启停 blocker body，静态 `terrain.json` / `TerrainGrid` 不改。
- D23 占位集中在 `buildFromDesign.ts`（藤蔓/弹簧/水池）与 `INTERACTION_PLACEHOLDERS`；调试补给与只读验收钩子共用 `isDebugEnabled()`（DEV 或精确 `?debug=1`），不得进入默认库存或参与游戏逻辑。
- 投出的 `recoverable` 球走 D36 的拾取/回收：`E` 取回最近实例并回填空快捷格，出界/深水/贴墙停稳 6 秒搬回脚边；R18 捕获只锁定/停下，不自动拾取。
- 第 9 节交互的工程占位集中在 `INTERACTION_PLACEHOLDERS` 与 D25：蒸汽、油、风、爆炸、磁铁、抓钩、发射器、黄桃 transformed 数值均为占位；R25 延期，不当作设计定案。

## 当前状态（2026-11-24）

- 设计基线与 22 条裁定：`docs/设计基线.md`（v3）；本轮全部裁定登记为 **D37**（见差异清单）。
- 已提交：检查点 0 `5902965`、数据层 `de4fcca`、占位素材管线 `e1af951`、文档与子路径验收 `fa5d9a2`、真实素材加载 `3303f88`、八向移动/脚位相机/地形碰撞 `71b15d8`、六快捷格/列表背包/武器切换 `0601a6e`、手枪/刀基础攻击与训练靶 `d2aa3b4`、玩家生命/受击/死亡重开 `f507449`、第一层 3 个普通敌人与基础 AI `f822140`、属性交互沙盒三条链 `a8a44f1`、`rules.json` 运行时与第 9 节交互 `7867917`、模块 1 单层假 3D 墙与相机 2 倍 `d6fb80a`、模块 2 配置驱动第一层地图生成 `d59b4d9`、模块 3 Step A 洞穴生长与 V1.0 设计源 `2dd8a4c`、模块 3 Step B 节点图与随机路由 `f7beed8`、模块 3 Step C 自然通道 `3da9c2e`、Step D 支路死路 `a28c853`（均在 `feature/Start`）。
- step 9 已提交 `f822140`：`glow_beetle` / `green_slime` / `burrowing_worm` 从 `gameplay/enemies.json` 按 ID 生成，复用 `CombatTarget` / `Damageable` / `RunState.health`；D22 集中占位 HP 20/速度 40/接触伤害 10/索敌 240px/接触间隔 800ms，点位 `(12,6)` / `(10,12)` / `(5,10)`；只在 `cave_test` 生成，调试史莱姆已移除，训练靶保留；接触伤害先过每敌门控再过玩家无敌帧；registry 为 `scene.enemies`。
- step 10a 已提交 `a8a44f1`：右键投掷火/冰瓶与球；可燃藤蔓点燃/4s 烧焦；沙盒深水池 `45..47 × 6..8` 冻结 9 格、可走上冰面、火瓶融冰恢复 blocker；球命中弹簧触发 R19（120/240/500）、伪高度约 30px 后落地。数据契约补可选 `payload` / `component_params`，D23 集中占位；调试补给只在 DEV/`?debug=1`。
- step 10b + 第 9 节交互已提交 `7867917`（`feature/Start` 基线）：删除 `runtimeRecipes.ts`，R01/R02/R19/R20 改由 `rules.json` 驱动；第 9 节连续补齐 R03–R18、R21–R24、R26–R29，共 28 条可执行，R25 延期待做；新增 `release_payload` 效果与 `not_states` 选择器；右键五种使用模式、E 装填发射器、蒸汽/油面/爆炸/磁铁/抓钩/黄桃 transformed 全部接入。不声称“交互系统完全完成”。
- 第 9 节浏览器验收（dev）：火瓶点燃藤蔓后水熄灭并生成蒸汽、玩家被蒸汽扣血且 scalded；冰冻结 9 格；油覆盖 13 格且降低摩擦；炸弹放置后被手枪击中爆炸 R16；磁铁 R17 吸引并 R18 锁定球；抓钩 R22 把玩家拉向锚点；E 装填炸弹后右键发射 R23；黄桃 R26 transformed 且攻击伤害不变；移动/攻击/死亡重开回归通过，重开后 HP/库存/时间/敌人/沙盒/冰/油/道具/transformed 全部复位，无运行时错误。
- 第 9 节补充已提交 `7867917`：球-球碰撞走 R11，已滚停的保龄球可被第二颗球撞动，`scene.lastItemCollision` 记录冲量/伤害；磁铁放置当帧以 3x 首吸立即触发 R17，随后每 500ms 周期吸附；`attractForce` 不再重复除质量。斥力球保持原设计路径。
- 模块 1 已提交 `d6fb80a`：新增纯逻辑 `planWallFaces()` + `src/game/depths.ts`，`SpriteFactory` 产出墙顶面/墙脚阴影/朝南侧面三层假 3D 墙；`WORLD_CAMERA_ZOOM = 2` 使逻辑视口内可见 32×18 格；玩家 depth 10 恒高于墙面 4，因此不做墙体动态遮挡（D27）。
- 模块 2 已提交 `d59b4d9`：配置驱动的正式第一层地图生成（`src/systems/map/{mapConfig,seededRandom,caveCarver,connectivity,layerOneGenerator,terrainChunks}.ts` + `src/game/activeMap.ts`），160×90 是配置值不是常量；16 格分块裁剪 + 只给贴着可行走区域的墙格建 body；正式图不生成训练靶/调试三敌人与沙盒物体（D28，其「固定区域 + 笔直主路线」与终端口径已被 D29 取代）。
- 模块 3 Step A 已提交 `2dd8a4c`：`docs/地图生成设定.md` V1.0 作为地图设计源入库；P0 尺寸 176×100 + `caveGrowth` 配置段 + `minRegionGapTiles` 分离轴校验；P1 新增纯逻辑 `src/systems/map/growthCarver.ts`（大/中/小团块 + 裂隙竞争生长，二叉堆前沿 + 8 邻域岩壁缓冲，整数格坐标、不用三角函数，同 seed 逐格复现）；`scripts/mapSheetSvg.ts` 提供 1 格=1px 的全图截图管线。22 文件 / 328 条单测全绿，浏览器 176×100 fps 61、零错误（D29）。
- 模块 3 Step B 已提交 `f7beed8`：尺寸 **256×144**；新增纯逻辑 `nodePlacer.ts`（角色配额 + 抖动网格候选格，间距结构性 ≥26 切比雪夫）、`routeGraph.ts`（随机化 Prim 干线 n−1 + 概率补环）、`specialCaves.ts`（特殊腔接口，`specialMax: 0` 默认不启用）；`caveCarver.ts` 新增 `sealBorder()`；`layerOneGenerator.ts` 改为「节点 → 腔体 → 封边 → 湖泊 → 路由 → 全局连通清理 → 内容点位」编排；腔体/水体/内容配额改按面积推导（`regionCaveBudgetFor` / `layerOneDensityCount`），`floorTargetRatio 0.6`；**终端全链路删除**（`hasTerminal`、点位、标记、HUD 进度、单测、其它系统引用）。22 文件 / **362 条**单测、tsc、build、build:subpath、浏览器实测（36864 格 / 4834 blocker / 144 块可见 20–25 / 可行走 == 可达 == 7150 / fps 61→60 / 0 边界泄漏 / 0 运行时错误 / 六点位实际走到 / 同 seed 一致 / 跨 seed 拓扑不同）均通过（D30）。
- 模块 3 Step C 已提交 `3da9c2e`：新增纯逻辑 `src/systems/map/pathWalker.ts` 的 `carveNaturalRoute()` —— 逐格决定直行/转向、宽度 `[2,4]` 内 ±1 连续变化、每段重抽直段上限、限制在端点包围盒 + `leewayTiles` 且不进 `marginTiles` 实心边、落笔即地板（含深水）；`mapConfig.ts` 新增 `paths` 段与 `validatePathWalker()`；`layerOneGenerator.ts` 正式路径改走 walker 并暴露 `trunkSpines` 诊断，`carveMainRoute` 只留确定性回退；`scripts/mapSheetSvg.ts` 画出橙色通道骨架。10 seed：最长直段（骨架级）11 格、绕路系数平均 ×2.22、全图 ≥10 格直线段 28.2 → 11.4 / 最长 41.3 → 20.6、可行走率 19.7% → **26.0%**、平均尝试 1.20、0 回退。23 文件 / **423 条**单测、tsc、build、三壳 build:subpath、浏览器实测（4383 blocker / 144 块可见 25 / 5825 可见对象 / 可行走 == 可达 == 9545 / 0 边界泄漏 / fps 平均 61 / 0 运行时错误 / 8 点位实际走到且 HP 100 / 同 seed 一致 / 跨 seed 节点 22-20-18、路由 29-27-23、环路 8-8-6 全不同）均通过（D31）。Step A 时 320×180 因配额按「每区固定条数」而 24 次全失败，Step B 面积化后 **320×180 与 160×96 / 224×128 均 0 回退**，「尺寸只是配置值」现已真正成立（120×70 仍会被节点容量校验拒绝）。
- 模块 3 Step D 已提交 `a28c853`：`branchCarver.ts` 支路从腔体与主通道自然长出 + 大量有内容的死路（死路末端必须放资源/遭遇/装饰），环路改为面积化 `loopsPerThousandTiles 0.22`（D32）。
- 模块 3 Step E 已实现并通过全量验收（待提交，D33）：`src/systems/map/hydrology.ts` 当前是 **v3 多湖版**（`generateMediumWaterBodies` 1–2 个 10–18×8–15 中型湖 + 浅水连通 + `connectWaterBodies`，`carveWaterways` 已退化为返回空数组的占位）；桥/结冰点只算坐标，尚未落图。**D37 要求改为折中口径**：2–3 个 20–35 格湖 + 深水核/1–2 格浅水环 + 湖间 2–3 格深水水道 + 强制桥/冰点，并重写水系测试（现有“水道/桥”断言跑在空数组上，不算验证）。25 文件 / 443 单测是改动前状态。
- 模块 3 Step F 已实现并通过全量验收（待提交，D34）：新增纯逻辑 `src/systems/map/themeDistribution.ts` 三生态主题（幽暗岩窟 / 荧光菌林 / 地下水域）作为可交错标签随机分布（3-5 个区域），`getThemeAt()` 查询格主题，`getThemeTint()` 提供渲染 tint；回退布局不分配主题。11 条单元测试全绿，同 seed 逐字节一致、不同 seed 区域数量/位置/主题均不同。**渲染层尚未接线**（D37 要求接地形 tint + 主题装饰）。
- 其他改进：`widenNarrowPassages()` 加宽窄通道（可行走率从 26% 提升到约 41%）；角色显示尺寸与碰撞体同步缩放（`CHARACTER_SCALE` 在 `src/game/scaling.ts`，本轮回改为 **1** 使 32×32 帧按 2 格显示，见 D36）。
- **素材交付集成（待提交，D35）**：`scripts/convert-asset-delivery.ts` 把交付格式（`assets` 数组 + `asset_id`）转成游戏格式（`entries` + `id`）并生成 `src/data/assets/**`；新增 `backgrounds` / `ui` 素材组，`public/assets` 现有 149 张真实 PNG（169 素材条目里只有 `enemy_peach_slime` 未交付）；交付的**静态变体表可以完全没有 `animations` 字段**，因此运行期读取必须走可选链（`SpriteFactory` 与 `GameScene.EFFECT_ANIMATIONS`），不得假设字段存在；特效动画键一律按 `animationKeyFor(assetId, animId)` 拼 asset_id，不做全局索引平移。
- **交互与视觉 bug 修复轮（待提交，D36）**：`throw` / `place` / `attract` / `tether` 四条右键路径统一 `consumeOnUse()`；`E` 通过 `pickupNearestItem()` 取回最近可回收实例并回填空快捷格，出界/陷深水/贴墙停稳的实例在 `STRANDED_MS = 6000` 后搬回玩家脚边；磁铁改为「投掷落地再吸附」（保留放置当帧 ×3 首吸）；抓钩补绳索 Graphics + `projectile_hook` 钩头且命中当帧停拉并留下可拾取实例；斥力球按 R21 走「碰撞触发 + 停留触发」双入口并播放 `effect_repulsion_ring`；`settleItem()` 清零速度；油/冰只覆盖可行走格（浅滩是可走地板，不得与自己生成的 blocker 冲突）且油面 TTL 读 `oilDurationMs = 60000`；手枪子弹/枪口火光、深水 4 帧动画、浅滩静态纹理改用真实交付纹理；HUD HP 用 `Math.ceil`；`decorPerThousandTiles` 1.1 → 4.5。
- 尺寸裁定：**256×144**（世界 `4096×2304px`）为正式第一层尺寸，224×128 与 256×144 实测均 59–61fps；Step A 时 320×180 因配额按「每区固定条数」而 24 次全失败，Step B 面积化后 **320×180 与 160×96 / 224×128 均 0 回退**，「尺寸只是配置值」现已真正成立（120×70 仍会被节点容量校验拒绝）。
- **终端正式取消**（用户 2026-11-24 定案，Step B 已落地）：不再生成 3 个终端，`hasTerminal`、终端点位生成逻辑、终端地图标记、HUD 终端进度、相关单测与其它系统依赖已全部删除；主路线必要节点只剩 出生点 / 补给腔 / Boss 腔。Boss 出口是第一层最终结算入口，击败 Boss 后生成出口，玩家可继续探索也可主动进入触发结算，不强制立即离开——**第二层已永久移除（D37），不再有下一层入口/解锁表现**；出口生成与结算界面属模块 4，当前只有 `bossGate` 点位与标记。
- 重开保持 UIScene 存活（stop + launch），HP/库存/时间/训练靶/3 个敌人/投射物/沙盒对象/冰/油/蒸汽/放置道具/transformed 全部复位；刷新不续玩。
- 本大轮（V1.0 地图 + 完整可玩 Demo）**已纳入范围**：Boss 巨大骷髅（三招 + 半血阶段）、桃金史莱姆特殊怪 + 黄桃、独立教学关、标题/正式流程串接、点数制作与补给、三敌正式行为、两段式右键与 35% 慢动作、交付 UI 素材、最小音频（BGM + 关键 SFX）。**永久不做**：第二层与第三层（文件保留，不再规划/实现）、第二 Boss、三种 Boss 召唤材料；**仍不做**：R25、弹药/换弹、道具建造桥、完整流体/潜水氧气/动态生态、浏览器续玩存档、复杂任务与科技树。真实 `cave` 布局与 objects 完整路径表仍等用户/策划提供；fonts 待素材交付后补。玩法功能、交互规则或设计意图不明确时**先提问、不自行猜测**；普通技术实现自主决定。

## 关键文件

- 计划：`docs/qoder准备去做.md`
- 差异与占位登记：`实现差异清单.md`
- 验收用例：`docs/验收追踪.md`
- 素材入口：`src/assets/AssetLoader.ts`（manifest → 真实 image/spritesheet，缺失回退占位）
- 素材清单生成：`scripts/export-asset-manifest.ts` → `src/assets/publicAssets.generated.json`
- URL 拼接：`src/assets/assetUrl.ts`
- 输入：`src/systems/input/InputMap.ts`
- 玩家控制：`src/entities/player/PlayerController.ts`
- body 偏移：`src/systems/physics/arcadeBody.ts`
- 库存状态：`src/game/inventory/InventoryState.ts`
- 默认 loadout：`src/game/inventory/defaultInventory.ts`
- 攻击纯逻辑：`src/systems/combat/attack.ts`
- 生命/伤害纯逻辑：`src/systems/combat/health.ts`
- 通用战斗目标：`src/systems/combat/CombatTarget.ts`
- 三敌人占位配置/追击/接触门控：`src/systems/combat/enemyRoster.ts`
- 交互纯逻辑：`src/systems/interaction/{selector,calculators,height,surfaceGrid,ruleEngine,world}.ts`
- 调试开关：`src/game/debug.ts`（DEV 或精确 `?debug=1`；验收钩子与 D23/D25 调试补给）
- 局内状态：`src/game/RunState.ts`（库存、生命、时间、重开）
- 地形查询：`src/systems/map/TerrainGrid.ts`
- 墙面派生（纯逻辑）：`src/systems/map/wallFaces.ts`
- 第一层地图唯一配置：`src/systems/map/mapConfig.ts`（`FIRST_LAYER_MAP_CONFIG`，尺寸/节点角色与间距/路由/湖泊/洞穴生长/内容密度都在这里）
- 地图设计源（V1.0，只读方向确认稿）：`docs/地图生成设定.md`
- 洞穴生长纯逻辑：`src/systems/map/growthCarver.ts`
- 节点布置纯逻辑：`src/systems/map/nodePlacer.ts`（角色配额 + 抖动网格候选格 + 补给↔Boss 距离约束）
- 路由图纯逻辑：`src/systems/map/routeGraph.ts`（随机化 Prim 干线 + 概率补环）
- 自然通道纯逻辑：`src/systems/map/pathWalker.ts`（`carveNaturalRoute` 逐格转向 + 变宽，正式路径唯一入口；回退仍用 `caveCarver.carveMainRoute`）
- 水系纯逻辑：`src/systems/map/hydrology.ts`（当前 v3 多湖；D37 改为 2–3 湖 + 深水水道 + 桥/冰点）
- 生态主题分布纯逻辑：`src/systems/map/themeDistribution.ts`（`distributeThemes` + `getThemeAt` + `getThemeTint`，Step F）
- 特殊腔接口：`src/systems/map/specialCaves.ts`（默认 `specialMax: 0` 不启用）
- 全图截图管线：`scripts/mapSheetSvg.ts`
- 地图生成纯逻辑：`src/systems/map/{seededRandom,caveCarver,growthCarver,connectivity,layerOneGenerator}.ts`
- 分块裁剪规划（纯逻辑）：`src/systems/map/terrainChunks.ts`
- 本局地图选择：`src/game/activeMap.ts`（`cave_test` 沙盒 / `layer_one` 正式图）
- 渲染层次常量：`src/game/depths.ts`
- 缩放/相机：`src/game/scaling.ts`（`TILE_SIZE`、`WORLD_CAMERA_ZOOM`、`cameraBoundsFor`）
- 场景：`src/scenes/{BootScene,GameScene,UIScene}.ts`
