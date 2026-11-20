# Qoder 准备去做（计划记录 · v5.9）

> 本文件是计划的唯一书面记录，放在 `docs/` 目录；**以后每次更新计划，都整体覆盖本文件**（用户 2026-11-20 指示，目录调整后改放 `docs/`）。根目录旧 `qoder准备去做.md` 不再写入。
> 内部计划文件：`C:\Users\XLAIWASHI\.qoder-cn\plans\snowy-lagoon-owl.md`（只是执行摘要；**计划口径以本文件为准**，两者冲突时按本文件执行）。
> 硬约束：不改 `docs/设计大纲.md`、`docs/交互系统设计.md`、`docs/ASSET_CONFIG_SCHEMA.md`、`docs/ASSET_GUIDELINES.md`、`docs/物品列表.md`、`docs/文档修订记录.md`、`docs/实施计划审查意见.md`、`docs/素材清单详细描述.md`、`docs/物品清单.xlsx`、`../参考图/参考图规则.md`；所有偏差只写 `实现差异清单.md`。图片不是我的工作。`docs/物品清单.xlsx` 是唯一设计源；不生成/不重导出 `交互规则表.xlsx`。

> **v5.9（2026-11-20）变更摘要**：
> 1. step 2 已按 `feat: 占位素材管线与 Day-1 静态场景` 提交 `e1af951`（15 文件）；提交后工作树干净。
> 2. step 3 已完成、**待评审未提交**：新增 `AGENTS.md`、`README.md`；Git Bash / cmd / PowerShell 三壳 `build:subpath` 均 exit 0，产物 hash 一致（`index-Dq-aV02j.js`）；`/demo/` preview 与浏览器冒烟通过。
> 3. `validate:assets` 实测：100 条素材、磁盘 0 个、问题 100 个，如实报全缺并 **exit 0**。
> 4. step 4 第一件事固定为「真实素材加载入口（manifest 或 HEAD 探测）」，完成前不做换图测试、不声称换图生效。
>
> **v5.8（2026-11-20）变更摘要**：
> 1. step 2 明确为**占位素材管线**；提交信息定为 `feat: 占位素材管线与 Day-1 静态场景`，不写成完整的「素材管线」。
> 2. 「真实素材加载入口（manifest 或 HEAD 探测）」列为 **step 4 必做子项**；该入口完成前不跑换图测试，也不声称换图生效。
> 3. D14 收紧：仅 `?debug=1` 精确匹配才暴露内部实例，且为只读验收钩子、不提供修改接口；D13 已接受（真实 `player_run` 6×4，单行帧号仍为 0–23，换真图不影响动画）。
> 4. `UIScene` 仍为桩，状态文字移到右上角（`x = LOGICAL_WIDTH - 8`、`origin(1,0)`），不再压住玩家。
>
> **v5.7（2026-11-20）变更摘要**：
> 1. 数据层已提交 `de4fcca`（41 个文件），提交范围经 `git status` 核对；`temp/`、`dist/`、受保护设计文档、PNG、`交互规则表.xlsx` 均未入库。
> 2. step 2 素材管线 + Day-1 场景已实现，**待用户评审，未提交**：内存占位纹理、动画规划、TerrainGrid、SpriteFactory、Boot/Game 场景接线；无移动/输入/战斗/道具。
> 3. 本轮生成 **100 张占位纹理 + 12 条动画**；场景实例化 **2304 个地形 tile + 玩家 idle**；玩家脚点 `(40,40)`、origin `(0.5,1)`；相机 bounds `1024×576`。
> 4. 实测：`tsc --noEmit` 零错误；单测 **154 条全绿**（新增 TerrainGrid 8 / animations 5 / texturePlan 6）；`npm run build` 成功；`npm run build:subpath` 成功。
> 5. `validate:data` **0 error / 100 warning**；`--strict-assets` **100 error / exit 1**（无 PNG，预期）。
> 6. dev 与 `/demo/` preview 实测通过：canvas 缓冲恒 `1024×576`、1×/2× 正常、无滚动条、右键菜单被阻止、切后台 delta 被钳、**零素材请求**、无失败/4xx 响应、无运行时错误。
> 7. 新增 `?debug=1` 查询参数验收钩子（只读，精确匹配才暴露 `__GAME__/__RUN_STATE__`），登记 D14；正常访问不暴露内部实例。

---

## 一、现状（2026-11-20 实测）

**已绿并已提交**

- 检查点 0：`5902965`（严格类型、整数缩放、47 条 provenance、docs 迁移；116 条测试）。
- 数据层：`de4fcca`（25 JSON 骨架、生成管线、验收追踪、规则快照、数据契约测试；41 文件）。
- 占位素材管线：`e1af951`（100 张内存占位纹理、12 条动画、TerrainGrid、SpriteFactory、Day-1 静态场景；15 文件）。
- 基线初始化：`0ee6a7f`。

**step 3 文档与交付物已实现、待评审（未提交）**

- 新增 `AGENTS.md`（仓库级协作约束）与 `README.md`（环境、命令、数据/素材策略、目录）。
- 三壳 `build:subpath` 回归通过：Git Bash / cmd / PowerShell 均 exit 0，产物 hash 一致。
- `validate:assets`：100 条素材、磁盘存在 0 个、问题 100 个，如实报全缺并 exit 0。
- `/demo/` preview HTTP 200；浏览器冒烟（1×/2×、后台 delta、零素材请求、无运行时错误）通过。

**未开始**

- step 4 逐条验收 + **真实素材加载入口（manifest 或 HEAD 探测）** + 真 PNG 换图测试。
- 真实 `cave`/`ocean` 布局、objects 完整路径表仍等用户/策划提供。

---

## 二、先修（已完成，归档）

1. **tsconfig**：`exactOptionalPropertyTypes` 已改为 `false`；其余严格项保留。
2. **整数缩放接线**：`displayZoomFor()` + `Scale.NONE + setZoom` + 100ms 去抖 + 非法值回退 1；单测覆盖 1024×576/2048×1152/3000×1000/1366×768/800×400/0/负/NaN。
3. **白名单 provenance**：结构 `{ path, source, note? }[]`，47 条；`source` 整串正则校验；物理表优先，已删除 `KNOWN_CONFLICTS`。

检查点 0 已按用户要求先报告、再提交；提交范围经 `git status` 核对。

---

## 三、执行顺序

**0. 修正 + 单一检查点提交（已完成）**

- 提交 `5902965`；用户已确认「检查点 0 通过：116 条测试、三档缩放、后台 delta 都符合要求」。
- 后续规则：大步骤完成后先报告，等用户确认再继续；每个检查点只做一个提交，提交前给完整 diff 与测试结果。

**1. 数据层（已完成并提交 `de4fcca`）**

- 输入可复现：`scripts/export-xlsx-dump.py`（仅标准库）→ gitignored `temp/xlsx_dump.json`；`buildFromDesign.ts`（纯函数）+ `xlsx-to-data.ts` + `run-pipeline.ts` 生成 25 JSON。
- 规则 29 条骨架、states 16、attributes 39、items 13 + weapons 2、assets 100 条视觉素材、cave_test 64×36、ocean 空 entries。
- rewards 修复：`supply_exchange_generic` 不引用 R25；仅 `yellow_peach_special_drop` 引用 `r25_unique_special_drop`。
- 测试：`dataContract` 19 条；warning 数按「素材引用总数 − 磁盘已存在数」动态断言，不写死 100。
- 用户复核通过并授权提交；提交信息 `feat: 数据层 25 JSON 骨架与生成管线`。

**2. 占位素材管线 + Day-1 静态场景（已完成并提交 `e1af951`）**

- 范围：本步只做**占位管线**；提交信息 `feat: 占位素材管线与 Day-1 静态场景`，15 文件。
- `texturePlan`：纯函数，`asset_id` 即纹理键；image 单帧，spritesheet 按 `frame_count` 单行切格（D13），支持 margin/spacing。
- `placeholder`：单帧用 Graphics + `generateTexture`；多帧用 CanvasTexture 逐帧画边框和帧号，再 `addSpriteSheet`；全程内存生成，禁止落地假 PNG。
- `AssetLoader`：读取 9 个 assets JSON → 100 条视觉纹理 + 12 条玩家动画；BootScene 只调用这一入口。**本步不含真实 PNG 加载**。
- `TerrainGrid`：`char → terrain_id → 定义/asset_id/first_gid`；提供 `isWalkable/collides/frictionAt`；越界按实心边界（不可走、碰撞、摩擦 1）。
- `SpriteFactory`：只实例化地形与玩家；其他资产仅纹理。
- `GameScene`：64×36 铺满；spawn 格心脚点 `(40,40)`；玩家 `setOrigin(0.5,1)`；相机 bounds `1024×576`；`update()` 只调 `runState.advance(delta)`。
- 占位配色：wall 深灰、ground 暖灰、deep_water 深蓝、shallow_water 青蓝；其他资产按组配色。
- `UIScene` 仍为桩；状态文字移至右上角（`x = LOGICAL_WIDTH - 8`、`setOrigin(1,0)`），不再压住玩家。
- `?debug=1`：生产预览验收时读取内部时间轴的只读钩子，精确匹配才暴露，不提供修改接口（D14）。

**3. 文档与交付物（已完成，待评审；未提交）**

- 新增 `AGENTS.md`：只读文档、唯一设计源、无假 PNG、计划口径、工作流、常用校验、代码约定、当前状态。
- 新增 `README.md`：环境、常用命令、数据管线、素材策略、目录结构、设计文档约束、验收钩子、下一步。
- 不生成/不重导出 `交互规则表.xlsx`；派生报告只放 `temp/`，不入库、不加依赖、不进 build。
- `scripts/build-subpath.mjs` 三壳回归：Git Bash / cmd / PowerShell 均 `exit 0`，`dist/index.html` 均引用 `/demo/assets/index-Dq-aV02j.js`。
- `/demo/` preview：页面 200、JS 200（`text/javascript`）、浏览器冒烟通过。
- `npm run validate:assets`：100 条素材、磁盘存在 0、问题 100，如实报全缺并 **exit 0**。
- **交付门**：先发 diff + 结果；**不提交**，等用户评审。

**4. 逐条验收 + 真实加载入口 + 换图测试（未开始）**

- 按第七节逐条过。
- **第一件事（必做）：真实素材加载入口（manifest 或 HEAD 探测）**。Boot 阶段检测 `public/assets` 下真实文件：存在则用真实 PNG 注册纹理并替换同名占位，缺失则保留占位；不落地假 PNG、不改 `src/data/**`。入口完成前不得声称「换图生效」。
- 换图测试在该入口完成后做：临时放 16×16 PNG 到 `assets/items/world/fire_bottle.png` → 不改 `.ts` 生效、占位计数减一 → 删除复原；玩家 sheet 同样一次。

---

## 四、数据映射契约

### 4.1 certainty（道具/武器）
第 12 列原文先逐字进 `notes`；含 `待确认/待定/未定` → tbd；否则含 `建议` → suggested；否则 confirmed；全不命中 → error。

| ID | certainty |
|---|---|
| fire_bottle / wind_bottle / oil_flask / water_bottle / grapple_hook / repulsion_ball | suggested |
| ice_bottle / bomb / magnet / spring_shroom / bowling_ball / knife | confirmed |
| item_launcher（“待确认”）/ yellow_peach（“未定”） | tbd |
| pistol / knife | 武器条目统一 **tbd**（弹药/射速 P08 未定），第 12 列原文仍逐字进 notes |

### 4.2 能力与标签
- 第 14 列按 `;`/`；` 切分、剥括注；含中文的片段整段进 `notes`、不查表、不报未知；只有纯 snake_case 才查表，查不到即 error（如 `magnetizable`）。
- 12 个可查 token：`launchable pushable springable grappleable heat_carrier rotatable` → capabilities（仅 true）；`fragile detonatable retained weapon impact_source tether_source` → tags；`anchored` → `physical.anchored=true`；`consumable` → `use.mode="consume"`。
- 第 6 列 19 token 全进 tags：`bottle device tool rolling_object weapon special heat_source cold_source wind_source oil_source water_source attraction_source tether_source impact_source repulsion_source form_source explosive spring launcher`。两列重叠 token 去重排序。
- **双源优先级（已定案）**：`launchable/springable` 以 `物理属性` 为准；显式结构化值冲突仍 error；**不再有 `KNOWN_CONFLICTS` 例外**。`repulsion_ball.springable=true` 由物理表直接得出。
- **抓钩固定端（已定案）**：`可作抓钩固定端` → `capabilities.grapple_anchor`，source `物理属性#列10`；仅 `item_launcher` 为 true。
- 武器：不生成 `physical`/`elemental` 块；`tags` 去重后为 `["impact_source","weapon"]`。
- `item_launcher`：`tags` 含 `device/launcher`、`capabilities` 含 `rotatable/grappleable/grapple_anchor`、`physical.anchored=true`，**不得有 `capabilities.launchable`**。

### 4.3 第 7 列不解析
整段逐字进 `notes` 与 `design_state_payload`；绝不拆成 state_id。`bomb` 的 notes 必须逐字含 `armed→triggered→destroyed`。

### 4.4 assets 口径
- `assets/items.json`：16 world（`<id>_world`；`spring_shroom_world` 32×16；`item_launcher_base` 32×32、`item_launcher_barrel` 24×16；其余 16×16）+ 15 icon（32×32，投射器为合成单图）。
- `assets/player.json`：恰好 7 条 spritesheet（idle 4×1、hurt 3×1、run 6×4 行序 down/up/left/right、throw 5×1、knife 6×1、pistol 5×1、stand 3×1）；**无 `player_death`**。
- 敌人/Boss/特效/地形/UI：一律 `kind:"image"` 单帧最小下界，排布待定挂 D02。
- `asset_id` 不是文件名，URL 只取 JSON `path`。

### 4.5 states
恰好 16 条：`burning frozen slowed wet oiled heat_attached airborne armed resting_pending triggered scalded broken aiming locked loaded transformed`；channel 九值枚举（`feedback/status` → `feedback`）；**无 `preview`**；数量/未知/缺失都 error。

### 4.6 objects
`shell` 与 `resource_shell` 两条独立 definition + 两个独立 `asset_id`；每个对象填最贴近既有目录的 `suggested` 路径（`assets/objects/{plants,minerals,mechanisms}/...`）并挂 `tbd_refs:["D09"]`，**不新造目录**；完整路径表写入差异清单等批准。

### 4.7 武器
`attack.*` 为结构化骨架，节奏/弹药未定 → 全体 tbd + `P08`；不解析散文数值。数值出处：
- `base_damage/impulse/source_quote` ← `元素与能力#列7 使用释放载荷_建议`（pistol `base_damage=8;impulse=30`、knife `base_damage=10;impulse=60`）；
- `range_px/projectile_speed` ← `物理属性` 的 `射程_px/速度_px每秒`；
- `interval_ms` 400/350 为工程占位，仅挂 P08；Q 切换与刀范围（24px）同为 P08 前工程占位；
- 刀的 `source_quote` 从物理表中文句归一为 `base_damage=10;impulse=60`，中文原句仍进 notes。

### 4.8 交互规则映射（29 条）

xlsx `交互规则` 有 9 列、30 行 = 表头 + R01–R29。逐列契约：

| xlsx 列 | JSON 字段 | 规则 |
|---|---|---|
| 规则ID | `design_rule_id` + `id` | `R01`–`R29`；运行 ID = `runtimeRuleId()` 生成 `rNN_规则名` |
| 规则名 | `name` | 逐字等于 xlsx 规则名 |
| 事件 | `design_events` + `on` | `design_events` 原文逐字保留；`on` 由 `normalizeRuleEvents()` 归一（现有 `EVENT_TOKEN_ALIASES` 已覆盖全部 token，未知 token 必须 error） |
| 来源能力或属性 | `design_source` + `source` | 原文进 `design_source`；`source` 本轮一律空对象 `{}`，不解释自然语言 |
| 目标筛选 | `design_target` + `target` | 原文进 `design_target`；`target` 本轮一律空对象 `{}` |
| 条件 | `design_conditions` | 原文逐字保留，永不解析为表达式 |
| 结算结果 | `design_result` + `effects` | 原文进 `design_result`；`effects` 一律 `[{"type":"tbd"}]`，不绑定 calculator、不填数值 |
| 边界与去重 | `design_dedup` + `dedup`/`limits` | 原文进 `design_dedup`；`dedup:"tbd"`，`limits:{}` |
| 确定性 | `certainty` | 复用道具同一套关键词规则 |

- certainty 实跑分布：**confirmed 17 / suggested 11 / tbd 1**。confirmed：R01,R03,R04,R08,R09,R10,R11,R14,R15,R17,R19,R20,R21,R22,R25,R26,R27；suggested：R02,R05,R06,R07,R12,R13,R16,R18,R24,R28,R29；tbd：R23。
- **certainty 只表示设计确认度，不代表实现度**：本轮规则的 `effects`/`dedup` 全部是 `tbd` 占位；即使 certainty 为 confirmed/suggested，也不表示规则逻辑已实现或可运行。
- `EFFECT_TYPES` 与 `DEDUP_MODES` 各增加一个 `"tbd"` 占位值；`checkEffect` 对 `type:"tbd"` 不要求 `calculator_id`。这是 schema 扩展，登记 D10。
- 每条规则 `tbd_refs` 至少含 `D10`；R23（`launch_payload`）另挂 `P06`（装载键/方向待定）。其余规则不硬塞 P 编号。
- `notes` 放该行 `确定性` 原文，并注明「effects/dedup/selectors/limits 本轮只做骨架，待 D10 映射为可执行规则」。
- 测试：29 条、R01–R29 唯一、六列 `design_*` 非空且与入库快照逐字一致、`on` 归一一致、certainty 17/11/1、所有 `effects[0].type==="tbd"`、所有 `dedup==="tbd"`。
- **不做**：按 `design_result` 猜 effect 类型、给 calculator 填 `"tbd"`、给 selectors 猜 tag/attribute、给 limits 猜数值。

### 4.9 关卡（本轮只做占位）
- `levels/cave.json`：唯一一条 `cave_test`，**64×36 格 = 1024×576 逻辑像素（填满视口，不留黑边）**：四周墙、内部地面，出生点 `(2,2)`、出口 `(61,2)`、`goal=null`；`terrain_palette` 只用已登记地形 ID；标记 `certainty:"tbd"`、`tbd_refs:["D11"]`、notes 写明「工程占位地图，非设计布局」。
- `levels/ocean.json`：`entries: []`，不编 rows；真实布局待用户/策划提供。
- `levels/map_config.json`：只给 `cave_test` 一条 `seed_policy`，`fixed_seed=20261120`；不生成随机池/可达性配置。
- 真实 `cave.json`/`ocean.json` 布局由用户/策划提供，或另开「关卡布局」步骤。

### 4.10 rewards / enemies / bosses / objects 骨架
- `rewards.json`：字段 ← `道具总表` 第 9/10 列 + `字段映射#r18`；只导出已确认条件。两条：
  - `supply_exchange_generic`（`supply_exchange`）：`items: []`、`cost: []`、`guaranteed: true`，价格/数量挂 `P02`；**不引用 R25**；
  - `yellow_peach_special_drop`（`encounter_drop`）：`items:[{"item_id":"yellow_peach","count":1}]`（count 为工程占位）、`max_per_run:1`、`related_rule_id:"r25_unique_special_drop"`，挂 `P02`/`P18`。
  - 不编价格、不编兑换表。
- `enemies.json`：行为/数值 ← `P17` 等；全部 `certainty:"tbd"`；行为用 `BEHAVIOR_STRATEGY_IDS` 占位策略名；数值字段用工程占位（0/1）并在 notes 说明。
- `bosses.json`：三招已确认，阶段/数值/场地 ← `P19`，全部 tbd；三招只登记名称与出处，不编 damage/impulse/radius 设计值。
- `objects.json`：字段骨架 + `suggested` 路径 + `D09`；不合并 `shell`/`resource_shell`；机关组件只登记声明，不实现行为；数值 1/0 为工程占位（P11/P12）。

### 4.11 验收追踪与交互矩阵
- `docs/验收追踪.md` **入库**（已定案）：列 `Txx → 关联 Rxx → 操作/前置 → 预期结果 → 执行状态 → 最后运行时间`；T01–T31 初始状态一律 `未运行（设计验收用例）`，最后运行时间留空。**未实际运行前禁止写“通过”。**
- 交互矩阵 15 行（13 道具 + 2 武器）× 10 列：每条被引用的 `Rxx` 必须在 `rules.json` 中存在；引用闭合测试已在 `tests/dataContract.test.ts` 落地；矩阵原文进快照，不手工改写。
- `tests/fixtures/rulesMatrix.generated.ts` 由管线生成，含矩阵、验收与规则设计字段快照。

### 4.12 dump 完整性与防漂移
- `scripts/export-xlsx-dump.py` 用标准库读取 `docs/物品清单.xlsx`，输出 12 张表；`字段映射` 必须 19 行、`交互规则` 30 行、`交互矩阵` 16 行、`验收场景` 32 行。
- 当前状态：dump 为 gitignored 派生文件；`npm test` 不读 dump；入库快照（规则设计字段、矩阵、验收、designRows）用于防手工漂移。**尚未实现**「dump 存在时比对行数/关键格/哈希」的自动测试，留待后续 CI/脚本步骤。
- `data:build` 输出确定性：键排序稳定、UTF-8 无 BOM、统一换行；25 个 JSON 的 diff 可审。

### 4.13 占位素材管线（step 2）
- `texturePlan` 纯函数：`asset_id` 直接作纹理键；image 单帧，spritesheet 按 `frame_count` **单行**切格；支持 `margin_px/spacing_px`；`audio/font` 跳过。单行排布是工程选择，D13 已接受；真实 `player_run` 为 6×4，单行帧号仍 0–23，换真图不影响动画。
- `placeholder`：单帧用 `Graphics.generateTexture`；多帧创建 CanvasTexture，逐帧画填色/边框/帧号，再 `addSpriteSheet`。不调用 Loader，不落 PNG。
- `AssetLoader`：9 个 assets JSON → 100 条视觉纹理 + 12 条动画；BootScene 将计划数/生成数/动画数写入 registry，供验收读取。**本步只有占位入口，不读真实 PNG**。
- 真实素材加载入口（manifest 或 HEAD 探测）是 **step 4 必做子项**：存在真实文件则替换同名占位，缺失保留占位；完成前不跑换图测试。
- `TerrainGrid`：构造时校验行数/列宽/调色板/地形 ID；越界查询返回 `null`/`-1`，`isWalkable=false`、`collides=true`、`friction=1`。
- `SpriteFactory`：地形按格心逐张放置 16×16 image；玩家 origin 取素材 anchor（`0.5,1`）；其他资产不进场景。
- `GameScene`：`cave_test` 全部 2304 格铺满；玩家脚点取 spawn 格心 `(40,40)`；相机 bounds `0,0,1024,576`；`update()` 仅推进 RunState，无移动/输入/战斗/道具。
- `UIScene`：仍为桩，状态文字移右上角（`LOGICAL_WIDTH - 8`、`origin(1,0)`），避免压玩家。
- `?debug=1`：生产预览验收的只读钩子，`get('debug') === '1'` 精确匹配才暴露 `__GAME__/__RUN_STATE__`；`?debug=0` 或其它值不暴露，也不提供修改接口（D14）。

---

## 五、白名单 47 条 provenance

`source` 只放一个精确 token，解释进 `note`（可选）。结构：
`readonly { path: string; source: string; note?: string }[]`，派生 `MAPPED_FIELD_PATHS`。

| # | path | source | note |
|---|---|---|---|
| 1 | `id` | `道具总表#列0` | — |
| 2 | `name` | `道具总表#列1` | — |
| 3 | `category` | `道具总表#列2` | 中文类别按 `CATEGORY_BY_ZH` 归一 |
| 4 | `asset_id` | `设计文档§ASSET_CONFIG_SCHEMA` | 具体文件/尺寸见素材清单 §2–§7；asset_id ≠ 文件名 |
| 5 | `icon_asset_id` | `设计文档§ASSET_CONFIG_SCHEMA` | 图标 32×32；投射器为 base+barrel 合成单图 |
| 6 | `use.mode` | `道具总表#列3` | 关键词归类 throw/place/attract/tether/consume |
| 7 | `use.aim` | `设计文档§ASSET_CONFIG_SCHEMA` | 仅投掷类取 `aim="mouse"`；xlsx 无独立列 |
| 8 | `use.speed` | `字段映射#r8` | 物理属性 `速度_px每秒` |
| 9 | `use.range_px` | `字段映射#r8` | 物理属性 `射程_px` |
| 10 | `inventory.mode` | `道具总表#列8` | 消耗及回收文本归类 |
| 11 | `tags` | `字段映射#r16` | 列5 来源标签 + 列13 tag 类 token，去重排序 |
| 12 | `capabilities.pushable` | `道具总表#列13` | 仅列13 token |
| 13 | `capabilities.springable` | `字段映射#r7` | 物理属性 `可弹起` 优先；冲突默认 error，无白名单例外 |
| 14 | `capabilities.launchable` | `字段映射#r7` | 物理属性 `可发射` 优先；同上 |
| 15 | `capabilities.grappleable` | `道具总表#列13` | 仅列13 token |
| 16 | `capabilities.heat_carrier` | `字段映射#r13` | 元素与能力 `可携热` |
| 17 | `capabilities.rotatable` | `道具总表#列13` | 仅列13 token |
| 18 | `physical.mass` | `字段映射#r1` | — |
| 19 | `physical.friction` | `字段映射#r2` | — |
| 20 | `physical.restitution` | `字段映射#r3` | — |
| 21 | `physical.push_resistance` | `字段映射#r4` | 物理属性 `起动冲量门槛` |
| 22 | `physical.static_resistance` | `属性字典#static_resistance` | xlsx 无逐行数据列；统一默认 0；r4 仅提及其用途 |
| 23 | `physical.magnetic_response` | `字段映射#r6` | — |
| 24 | `physical.anchored` | `字段映射#r5` | — |
| 25 | `physical.impact_threshold` | `字段映射#r9` | — |
| 26 | `elemental.heat_capacity` | `字段映射#r11` | — |
| 27 | `elemental.flammability` | `字段映射#r11` | — |
| 28 | `elemental.heat_retention` | `字段映射#r12` | — |
| 29 | `elemental.wind_exposure` | `字段映射#r12` | — |
| 30 | `initial_state.temperature` | `字段映射#r10` | — |
| 31 | `initial_state.wetness` | `字段映射#r10` | — |
| 32 | `initial_state.oil_amount` | `属性字典#oil_amount` | 无逐行数据列，统一 0 |
| 33 | `initial_state.surface_heat` | `属性字典#surface_heat` | 无逐行数据列，统一 0 |
| 34 | `collision` | `设计文档§ASSET_CONFIG_SCHEMA` | 尺寸下界见素材清单 §2–§7 |
| 35 | `related_rules` | `道具总表#列12` | — |
| 36 | `certainty` | `道具总表#列11` | 关键词顺序见 §4.1；原文逐字进 notes |
| 37 | `tbd_refs` | `设计文档§实施计划审查意见` | 第 7 条：P01–P20 + D 命名空间 |
| 38 | `notes` | `道具总表#列11` | 聚合：列11 原文 + 列6 + 列5/13 中文片段 + 物理属性列14 + 元素与能力列7/8；只存档不解析 |
| 39 | `design_state_payload` | `道具总表#列6` | 逐字保留；禁止拆成 state_id |
| 40 | `attack.mode` | `道具总表#列3` | 手枪“远程射击”→projectile；刀“近距离攻击”→melee |
| 41 | `attack.base_damage` | `元素与能力#列7` | `使用释放载荷_建议`：pistol 8、knife 10；数值为建议，禁止 eval |
| 42 | `attack.impulse` | `元素与能力#列7` | 同格：pistol 30、knife 60 |
| 43 | `attack.interval_ms` | `待确认项#P08` | 设计未给射速；400/350 为工程占位 |
| 44 | `attack.range_px` | `字段映射#r8` | 物理属性 `射程_px` |
| 45 | `attack.projectile_speed` | `字段映射#r8` | 物理属性 `速度_px每秒`；pistol 为子弹速度 |
| 46 | `attack.source_quote` | `元素与能力#列7` | 两武器统一引用该格原文；knife 归一为 `base_damage=10;impulse=60` |
| 47 | `capabilities.grapple_anchor` | `物理属性#列10` | 「可作抓钩固定端」；仅 `item_launcher` 为 true；2026-11-20 定案 |

说明：列号一律 0 起；`rN` 为 `字段映射` 数据行序（r1 = 质量行）。`static_resistance`、`use.aim`、`oil_amount`、`surface_heat` 没有逐行数据列，已按 schema/属性字典落 source 并在 note 说明。

---

## 六、受影响文件

**数据层（已提交 `de4fcca`）**：25 个 `src/data/**` JSON；`src/config/buildFromDesign.ts`；`scripts/build/xlsx-to-data.ts`、`scripts/run-pipeline.ts`、`scripts/export-xlsx-dump.py`；`tests/fixtures/rulesMatrix.generated.ts`；`tests/dataContract.test.ts`；`docs/验收追踪.md`；`实现差异清单.md`；`src/config/xlsxMap.ts`、`src/config/validate.ts`、`src/types/{gameplay,interaction}.ts`、`tests/{xlsxMap,validate}.test.ts`、`package.json`、本文件。

**step 2（已提交 `e1af951`）**：
- 新增：`src/assets/{texturePlan,placeholder,AssetLoader,animations}.ts`、`src/world/SpriteFactory.ts`、`src/systems/map/TerrainGrid.ts`、`tests/{texturePlan,animations,terrainGrid}.test.ts`
- 修改：`src/scenes/{BootScene,GameScene,UIScene}.ts`、`src/main.ts`、`docs/qoder准备去做.md`、`实现差异清单.md`

**step 3 新增（未提交）**：`AGENTS.md`、`README.md`。

**step 3 修改（未提交）**：`docs/qoder准备去做.md`（本文件，v5.9）、`实现差异清单.md`。

**后续新增/修改（step 4）**：真实素材加载入口（manifest 或 HEAD 探测），落在 `src/assets/AssetLoader.ts` 或相邻模块；不改 `src/data/**`。

**不创建**：`public/assets/` 下任何 PNG（仅目录 + `.gitkeep`）；`src/data/assets/ui.json`；`交互规则表.xlsx`。

---

## 七、验收清单

**已通过（2026-11-20）**

- [x] `docs/qoder准备去做.md` 已整体更新为 v5.9；本文件为口径基准。
- [x] 数据层提交 `de4fcca`，范围 41 文件；step 2 提交 `e1af951`，范围 15 文件；`temp/`、`dist/` 未入库。
- [x] `npx tsc --noEmit` 零错误；`npx vitest run` **154 条全绿**。
- [x] `npm run build` 成功；`npm run build:subpath` 成功（base `/demo/`）。
- [x] `validate:data` **0 error / 100 warning**；warning 数按磁盘实况动态；`--strict-assets` **100 error / exit 1**。
- [x] states 恰好 16、无 preview；player 恰好 7 sheet、无 player_death；items 16 world + 15 icon；`shell`/`resource_shell` 分开；`item_launcher` 不含 `capabilities.launchable` 且含 `grapple_anchor`；objects 全挂 D09。
- [x] 规则 29 条、certainty 17/11/1、design_* 与入库快照逐字一致、`effects/dedup` 全 tbd；矩阵 15 行 × 10 列，引用的 Rxx 全部闭合。
- [x] `cave_test` 为 64×36（1024×576）、挂 D11；`ocean.json` 空 entries；rewards 两条引用正确。
- [x] 占位纹理 **100 张全部内存生成**；玩家动画 **12 条**；场景 **2304 地形 tile + 玩家 idle**；零素材请求。
- [x] `texturePlan`/`animations`/`TerrainGrid` 单测覆盖帧规格、单行切格、动画键、越界与调色板防御。
- [x] dev + `/demo/?debug=1`：canvas 缓冲 `1024×576`、1×/2× 正确、无滚动条、右键菜单阻止、后台 delta 钳制、RunState 共享实例、无失败/4xx 响应、无运行时错误。
- [x] `?debug=1` 精确匹配才暴露内部实例，`?debug=0` 不暴露；钩子只读、无修改接口。
- [x] `UIScene` 仍为桩；状态文字在右上角（`LOGICAL_WIDTH - 8`、`origin(1,0)`），不再压玩家。
- [x] 截图确认：非黑屏、64×36 占位洞穴 + 玩家 idle；无移动/战斗/交互。
- [x] 差异清单记录：目录调整、六项定案、分数缩放点击误差、1× 无 inline style、headless Edge + CDP、占位值、D 项、状态通道扩展、白名单 provenance、数据管线、规则/关卡/奖励骨架、step 2 占位与 `?debug=1` 钩子。
- [x] `README.md`、`AGENTS.md` 已创建：命令表、当前进度、协作约束与提交纪律。
- [x] `npm run validate:assets` exit 0：100 条目、0 交付、100 项缺失按预期。
- [x] `npm run build:subpath` + preview `/demo/`：Git Bash / cmd / PowerShell 三壳 exit 0、产物哈希一致（`index-Dq-aV02j.js`）；`/demo/` 页面与 JS 均 200，浏览器冒烟通过。

**待后续步骤**

- [ ] **真实素材加载入口（manifest 或 HEAD 探测）**：存在真实 PNG 则替换同名占位，缺失保留占位。
- [ ] 换图测试（须在真实加载入口完成后）：真 PNG 临时放入生效、占位计数减一、删除复原（道具 + 玩家 sheet 各一次）。
- [ ] dump 行数/关键格/哈希防漂移自动检查。
- [ ] 真实 `cave`/`ocean` 布局与 objects 完整路径表。

---

## 八、待用户定案（1–6 已定案，7 仍待提供）

1. ~~`repulsion_ball.springable`~~ **已定案（2026-11-20）**：取物理表 `true`，删除 `KNOWN_CONFLICTS` 例外；已实现并测试。
2. ~~`可作抓钩固定端` 字段名~~ **已定案（2026-11-20）**：`capabilities.grapple_anchor`，仅 `item_launcher`；已实现并测试。
3. ~~`preview` 放置预览态~~ **已定案（2026-11-20）**：本轮不做，保持 16 个状态、无 preview；已实现并测试。
4. ~~objects 路径表（D09）~~ **已定案（2026-11-20）**：先按 suggested 落库并挂 D09，不新造目录；完整路径表后续一次性批。
5. ~~武器占位~~ **已定案（2026-11-20）**：接受 400/350 射速、Q 切换、刀范围作为 P08 前工程占位。
6. ~~`docs/验收追踪.md` 是否入库~~ **已定案（2026-11-20）**：入库，T01–T31 初始全部“未运行”。
7. 真实 `cave`/`ocean` 布局 rows：仍由用户/策划提供，或另开「关卡布局」步骤。
8. ~~D13~~ **已接受（2026-11-20）**：占位 spritesheet 按 `frame_count` 单行排布；真实 `player_run` 为 6×4，单行帧号仍 0–23，换真图不影响动画。D14 已按评审收紧为 `?debug=1` 精确匹配的只读钩子；真实素材加载入口列为 step 4 必做子项。

---

## 九、三条更正（此前口误，已核实）

1. `道具总表` 没有耐久列（14 列）；`属性字典` 的 `durability` 约束是 `>=0`（不是 `>0`），15 行道具无耐久取值——不存在与 xlsx 的冲突。
2. `bowling_ball` 质量 = 4（不是 0）。
3. `速度_px每秒`/`射程_px` 在 `物理属性` 表有出处：bowling_ball 200/240、火/冰/风/油/水 220/160、pistol 480/240、knife 0/24。
