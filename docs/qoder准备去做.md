# Qoder 准备去做（计划记录 · v6.4）

> 本文件是计划的唯一书面记录，放在 `docs/` 目录；**以后每次更新计划，都整体覆盖本文件**（用户 2026-11-20 指示，目录调整后改放 `docs/`）。根目录旧 `qoder准备去做.md` 不再写入。
> 内部计划文件：`C:\Users\XLAIWASHI\.qoder-cn\plans\snowy-lagoon-owl.md`（只是执行摘要；**计划口径以本文件为准**，两者冲突时按本文件执行）。
> 硬约束：不改 `docs/设计大纲.md`、`docs/交互系统设计.md`、`docs/ASSET_CONFIG_SCHEMA.md`、`docs/ASSET_GUIDELINES.md`、`docs/物品列表.md`、`docs/文档修订记录.md`、`docs/实施计划审查意见.md`、`docs/素材清单详细描述.md`、`docs/物品清单.xlsx`、`../参考图/参考图规则.md`；所有偏差只写 `实现差异清单.md`。图片不是我的工作。`docs/物品清单.xlsx` 是唯一设计源；不生成/不重导出 `交互规则表.xlsx`。

> **v6.4（2026-11-22）变更摘要**：
> 1. step 6 已按 `feat: 六快捷格、列表背包与武器切换` 提交 `0601a6e`（12 文件，+1232/−69）；提交后工作树干净。
> 2. step 7 范围固定：手枪/刀基础攻击 + 一个静止训练靶；不做生命/受击/死亡、敌人 AI、正式遭遇、道具使用、弹药/换弹、真实地图、音效。
> 3. 攻击数值只读 `gameplay/weapons.json`：pistol 8 伤害 / 30 冲量 / 400ms / 240px / 480 弹速；knife 10 伤害 / 60 冲量 / 350ms / 24px。鼠标左键攻击，瞄准用 `pointer.worldX/worldY`；右键不做任何事；冷却按 `interval_ms`，背包打开或 GameScene 暂停时不攻击。
> 4. 手枪生成占位投射物 `effect_projectile_bullet`，从脚点向鼠标方向发射；撞墙/超过射程销毁；命中训练靶只结算一次。刀不生成投射物，在 24px 内做距离 + 瞄准夹角判定，同一目标每次挥刀只结算一次。
> 5. 训练靶（D20）：只在 `cave_test` 场景内硬编码，不写入 `src/data/levels/cave.json`；使用 `enemy_green_slime` 占位纹理，固定位置 `(6,3)` 格脚点 `(104,56)`，HP 20 为工程占位，受击闪白并显示剩余 HP，击破后短暂消失 2000ms 再重置。近战半角 60°、靶 HP、位置、复活时间均为工程占位，挂 P12/D20，不是正式敌人数值。
> 6. 单测新增 `tests/combat.test.ts` 11 条：瞄准归一化、冷却门控、近战距离/夹角、投射物射程/单次命中、训练靶 HP；全量 **15 文件 / 205 条**已跑绿。浏览器验收覆盖手枪扣血/撞墙/单次命中、刀近远、冷却连点、背包暂停不攻击、无 404/运行时错误。
> 7. 弹药/换弹仍挂 P08，本轮不实现；生命/受击/死亡重开、正式 3 个敌人与敌人 AI 留到 step 8。
> 8. 交付门：完整 diff + 全量结果经用户确认后，只做一次 `feat: 手枪/刀基础攻击与训练靶`。

> **v6.3（2026-11-20）变更摘要**：
> 1. step 6 主体已按用户验收通过；暂不提交、不开始 step 7，先补「手动替换快捷格 + D19 鼠标滚轮」两项。
> 2. 手动替换：`assignItemToSlot()` 保持只填空槽；新增 `replaceItemInSlot(itemId, slotIndex)` 显式替换占用槽，返回被替换道具；旧道具仍拥有并回到列表。自动分配/拾取永不替换已有快捷格；同一道具只占一个槽。
> 3. 滚轮（D19）：canvas 非被动监听 + `preventDefault`；`deltaMode` 归一后累积，阈值 80，单事件最多一步；背包关闭时循环快捷格并同步 HUD，打开时滚动列表；不改 1–6 / Q / Tab 键位。
> 4. 测试：`tests/inventoryState.test.ts` 扩到 19 条；全量 **14 文件 / 194 条**。
> 5. 验收：tsc / vitest / build / 三壳 build:subpath / `validate:data` / `validate:assets` / dev + `/demo/?debug=1` 全部通过；构建 `index-D9JG2_b_.js`、`/demo/assets/index-CRBzQoOA.js`。
> 6. 本轮不做「清空快捷格」键；step 7 未开始。
> 7. 交付门：完整 diff + 全量结果经用户确认后，只做一次 `feat: 六快捷格、列表背包与武器切换`。

> **v6.2（2026-11-20）变更摘要**：
> 1. step 5 已按 `feat: 八向移动、脚位相机与地形碰撞` 提交 `71b15d8`（14 文件，+534/−79）；提交后工作树干净。
> 2. step 6 范围固定：六快捷格 + 简单列表背包 + 武器持有/切换；不做攻击、道具使用、敌人、生命/伤害/死亡、真实地图、UI 素材文件、音效。
> 3. 数据：`gameplay/player.json` 的 `slot_count=6`、`weapon_slot_count=2`；物品用 `items.json` 13 条，武器用 `weapons.json` 2 条。新增纯逻辑 `InventoryState`，放进唯一 `RunState`。
> 4. 初始 loadout：`fire_bottle` + `bowling_ball`（设计已确认初始保留）；武器 `pistol` + `knife` 为本轮调试持有；快捷格初始为空，玩家手动装入。所有道具数量暂为 1；数量与武器归属挂 P02 / P08，登记 D17，不当作最终设计值。
> 5. UI：`UIScene` 通过构造函数接收 `RunState`；HUD/背包全部用程序化 Graphics/Text，不建 `assets/ui.json`；图标用 `icon_asset_id` 的占位纹理。
> 6. 交互：Tab 暂停并打开列表背包，Tab/Esc 关闭；打开时 GameScene 暂停（物理、输入与 `RunState` 时间都不推进），UIScene 保持活动；关闭后不补算时间。背包内 Up/Down 选择、1–6 分配到空槽、不自动替换、同一道具只占一个槽；关闭时 1–6 选择快捷格、Q 切换手枪/刀；左右键本轮不攻击、不使用道具。Tab 必须阻止浏览器默认焦点。
> 7. 结构：`InventoryState`/默认 loadout 不依赖 Phaser，保持 Node 单测可跑；UI 只读状态、只发命令；不改移动/碰撞/相机逻辑，保持 step 5 行为。
> 8. 交付：先更新本文件、`AGENTS.md`、`README.md`、`实现差异清单.md`，再写代码；完整 diff + tsc / vitest / build / build:subpath + 浏览器验收经用户确认后，只做一次 `feat: 六快捷格、列表背包与武器切换`。
> 9. **实施结果（2026-11-20）**：step 6 主体已实现并通过 tsc / 189 条单测 / build / 三壳 build:subpath / dev + `/demo/?debug=1` / `/demo/?debug=0` 验收；暂停时额外清零 body 速度，避免恢复首帧残速。主体通过后按 v6.3 追加补充，**189 条为补充前基线**。

> **v6.1（2026-11-20）变更摘要**：
> 1. step 4 已按 `feat: 真实素材加载入口与换图验收` 提交 `3303f88`（13 文件，469 insertions / 68 deletions）；提交后工作树干净。
> 2. step 5 范围固定：WASD 八向移动、脚点位置、相机跟随、墙体碰撞、idle/run 动画；不做攻击、道具、交互、敌人、UI、真实地图、音效。
> 3. step 5 采用 Arcade Physics（gravity 0）只做 XY 速度/碰撞，不重复积分；玩家 body 按 schema 公式计算，当前应为 `left=10 / top=20`（32×32、anchor 0.5/1、12×12、center_offset 0/-6）。
> 4. 逻辑拆到 `src/systems/input/InputMap.ts`、`src/entities/player/PlayerController.ts`、`src/systems/physics/arcadeBody.ts`；`GameScene` 只接线、写 registry，不把移动逻辑塞进场景。
> 5. 速度直接用 `gameplay/player.json` 的 120；移动播 `player_run:run_<dir>`，停止播 `player_idle:idle`；朝向取主方向，`|dx| == |dy|` 时优先横向。
> 6. 切后台回来不得瞬移。先实测现有 `loop.sleep()/wake()` 下 Arcade 首帧 delta；若仍跳步，做最小 delta/step 守卫并登记差异清单（新增偏差从 D17 起），不静默拍板。
> 7. step 5 完成前不提交；交付门为完整 diff + tsc / vitest / build / build:subpath + 浏览器验收，用户确认后再做唯一一次 `feat: 八向移动、脚位相机与地形碰撞`。
> 8. **实施结果（2026-11-20）**：step 5 已实现并全量实测通过，后续已提交 `71b15d8`；详见 v6.2。

> **v6.0（2026-11-20）变更摘要**：
> 1. step 3 已按 `docs: 补齐协作文档与子路径验收记录` 提交 `fa5d9a2`（4 文件）；工作树干净。
> 2. step 4 采用 **manifest 方案**：`scripts/export-asset-manifest.ts` 扫描 `public/assets`，按字典序生成 `src/assets/publicAssets.generated.json`，不加时间戳；`assets:manifest` 接入 `dev` / `build` / `build:subpath`；`test` / `typecheck` 使用已提交 manifest。
> 3. 新增 `src/assets/assetUrl.ts`（`BASE_URL + path`、防双斜杠）；`AssetLoader.preloadRealAssets()` 只加载 assets JSON 引用且在 manifest 中的 image/spritesheet；`installPlaceholderAssets()` 只补缺失并注册动画；registry 记录 planned / real / generated / failed。
> 4. BootScene：`preload` 加载真实素材，`create` 补占位；失败回退占位、不崩；本轮只做 image/spritesheet，audio/fonts 留到有素材时补。
> 5. 换图测试两道（道具 16×16、玩家 128×32 四帧 sheet），每次测完复原；临时 PNG 只放 `temp/` 与 `public/assets`，不得入库。
> 6. step 4 全量实测：164 条单测全绿；`build` / `build:subpath` 成功；道具与玩家 sheet 换图均生效并可复原；文件缺失/解码失败回退占位且 `failed=1`；`/demo/?debug=1` 浏览器冒烟通过。

> **v5.9（2026-11-20）变更摘要**：
> 1. step 2 已按 `feat: 占位素材管线与 Day-1 静态场景` 提交 `e1af951`（15 文件）。
> 2. step 3 已按 `docs: 补齐协作文档与子路径验收记录` 提交 `fa5d9a2`（4 文件）；新增 `AGENTS.md`、`README.md`；三壳 `build:subpath`、`/demo/` preview 与 `validate:assets` 均通过。
> 3. `validate:assets` 实测：100 条素材、磁盘 0 个、问题 100 个，如实报全缺并 **exit 0**。

> **v5.8（2026-11-20）变更摘要**：
> 1. step 2 明确为**占位素材管线**；提交信息定为 `feat: 占位素材管线与 Day-1 静态场景`。
> 2. 「真实素材加载入口（manifest 或 HEAD 探测）」列为 **step 4 必做子项**；该入口完成前不跑换图测试，也不声称换图生效。
> 3. D14 收紧：仅 `?debug=1` 精确匹配才暴露内部实例，且为只读验收钩子、不提供修改接口；D13 已接受（真实 `player_run` 6×4，单行帧号仍为 0–23，换真图不影响动画）。
> 4. `UIScene` 仍为桩，状态文字移到右上角（`x = LOGICAL_WIDTH - 8`、`origin(1,0)`），不再压住玩家。

> **v5.7（2026-11-20）变更摘要**：
> 1. 数据层已提交 `de4fcca`（41 个文件），提交范围经 `git status` 核对；`temp/`、`dist/`、受保护设计文档、PNG、`交互规则表.xlsx` 均未入库。
> 2. step 2 素材管线 + Day-1 场景已实现：内存占位纹理、动画规划、TerrainGrid、SpriteFactory、Boot/Game 场景接线；无移动/输入/战斗/道具。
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
- 文档与子路径验收：`fa5d9a2`（README、AGENTS、三壳回归与 `validate:assets` 记录；4 文件）。
- 真实素材加载入口：`3303f88`（manifest、assetUrl、真实加载/占位回退、换图验收；13 文件）。
- 八向移动与地形碰撞：`71b15d8`（WASD 八向、斜向不加速、Arcade 墙体碰撞/滑动、脚位相机、idle/run；14 文件，+534/−79）。
- 六快捷格、列表背包与武器切换：`0601a6e`（手动替换、D19 滚轮、程序化 UI、暂停；12 文件，+1232/−69）。
- 基线初始化：`0ee6a7f`。

**step 6 已提交 `0601a6e`**

- 目标：六快捷格 + 简单列表背包 + 手动替换 + 武器持有/切换 + 滚轮选格/滚列表；不做攻击、道具使用、敌人、生命/伤害/死亡、真实地图、UI 素材文件、音效。
- 状态：`InventoryState` 纯逻辑放入唯一 `RunState`；初始 `fire_bottle` + `bowling_ball` 各 1；`pistol` + `knife` 调试持有；快捷格初始为空；统一数量 1 与武器归属挂 P02 / P08（D17）。
- 命令：`assignItemToSlot()` 只填空槽；`replaceItemInSlot()` 显式替换占用槽并返回旧道具；`cycleSlot()` 循环快捷格；自动分配永不替换已有快捷格；同一道具只占一个槽。
- UI：`UIScene` 程序化 HUD 与列表背包，面板不遮挡底部 HUD；Tab 暂停/恢复 GameScene；Tab/Esc 关闭；Up/Down 选择；1–6 放入/替换/选择；Q 切换；滚轮关闭时循环快捷格、打开时滚动列表；Tab 捕获默认焦点。
- 暂停：GameScene 在 `PAUSE` 事件清零玩家 body 速度并切回 idle，避免恢复首帧残速；暂停期间物理、输入与 `RunState` 时间不推进。
- 验证：`npx tsc --noEmit` 零错误；14 文件 / **194 条**单测全绿；`build` 与三壳 `build:subpath` 成功；`validate:data` 0 error / 100 warning；`validate:assets` 100 条目 / 0 存在 / 100 问题 / exit 0；dev 与生产子路径均通过，`?debug=0` 不暴露钩子。
- 提交：`0601a6e feat: 六快捷格、列表背包与武器切换`，12 文件，+1232/−69；提交后工作树干净。

**step 7 已实现并验收（2026-11-22，待确认提交）**

- 目标：手枪/刀基础攻击 + 一个静止训练靶；不做生命/受击/死亡重开、敌人 AI、正式遭遇、道具使用、弹药/换弹、真实地图、音效。
- 数据：攻击数值只读 `gameplay/weapons.json`；`pistol` 8 伤害 / 30 冲量 / 400ms / 240px / 480 弹速；`knife` 10 伤害 / 60 冲量 / 350ms / 24px。当前武器读 `RunState.inventory.currentWeapon`；弹药/换弹仍挂 P08。
- 输入：鼠标左键攻击，瞄准用 `pointer.worldX/worldY`，禁止拿屏幕坐标直接当世界坐标；右键不做任何事；按 `interval_ms` 冷却，冷却中点击不产生攻击；背包打开或 GameScene 暂停时不攻击。
- 手枪：生成占位投射物 `effect_projectile_bullet`，从玩家脚点向鼠标方向发射，速度 480；超过 240px 销毁；撞墙销毁；命中训练靶造成一次伤害并销毁，不重复结算；枪口可用 `effect_muzzle_flash`。
- 刀：不做投射物；在 24px 内按瞄准方向做距离 + 夹角判定；同一目标每次挥刀只结算一次；可用 `effect_slash_arc`。夹角为工程占位。
- 训练靶（D20）：只在 `cave_test` 场景内硬编码，不写入正式 `levels/cave.json`，不实现移动、反击或 AI；使用 `enemy_green_slime` 占位纹理，固定位置 `(6,3)` 格脚点 `(104,56)`；HP 20、近战半角 60°、击破后 2000ms 重置均为工程占位，挂 P12/D20；受击闪白并显示剩余 HP，击破后短暂消失，不做正式掉落。
- 测试：单测覆盖瞄准向量归一化、冷却门控、近战距离/夹角、投射物射程/单次命中、训练靶 HP；浏览器 dev 与 `/demo/?debug=1` 覆盖手枪命中扣 HP、子弹撞墙消失、刀近/远、冷却连点不额外伤害、背包打开点击不攻击且关闭恢复、无 404/运行时错误。
- 实现结果：新增纯逻辑 `src/systems/combat/attack.ts` 与 `tests/combat.test.ts`；GameScene 接入左键攻击、投射物/墙体碰撞、训练靶 overlap、受击/击破/重置与 registry 快照；UIScene HUD 提示补「左键攻击」。Phaser group-vs-sprite 的 overlap 回调以目标在前，已按实际参数顺序接线，避免把训练靶当成投射物。
- 验证结果：`npx tsc --noEmit` 零错误；**15 文件 / 205 条**单测全绿；`npm run build` 成功（`index-CZpd4h23.js`）；三壳 `npm run build:subpath` 成功（`/demo/assets/index-CRtYOStU.js`）；`validate:data` 0 error / 100 warning；`validate:assets` 100 条目 / 0 存在 / exit 0。
- 浏览器结果：dev 与 `/demo/?debug=1` 共 26 项检查全部通过；手枪 HP 20→12→4→0、击破隐藏 2000ms 后重置 20；撞墙/超射程投射物销毁且不扣血；刀远距 `hit=false`、近距 22px 命中 20→10→0；冷却连点不额外伤害；背包打开点击不攻击、关闭后恢复；右键无动作；无素材请求、无 404/失败请求、无运行时错误；生产 `?debug=0` 不暴露 `__GAME__/__RUN_STATE__`。
- 交付：待完整 diff（含未跟踪）+ 全量结果发给用户；确认后只做一次 `feat: 手枪/刀基础攻击与训练靶`，提交前不开始 step 8。

**未开始（后续步骤）**

- 生命/受击/死亡重开、正式 3 个敌人与敌人 AI（step 8）。
- 弹药/换弹（P08）。
- 真实 `cave`/`ocean` 布局、objects 完整路径表仍等用户/策划提供。
- audio/fonts 真实加载在对应素材交付后补。
- 本轮不做「清空快捷格」键；如后续需要清空，再单独登记。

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

**3. 文档与交付物（已完成并提交 `fa5d9a2`）**

- 新增 `AGENTS.md`：只读文档、唯一设计源、无假 PNG、计划口径、工作流、常用校验、代码约定、当前状态。
- 新增 `README.md`：环境、常用命令、数据管线、素材策略、目录结构、设计文档约束、验收钩子、下一步。
- 不生成/不重导出 `交互规则表.xlsx`；派生报告只放 `temp/`，不入库、不加依赖、不进 build。
- `scripts/build-subpath.mjs` 三壳回归：Git Bash / cmd / PowerShell 均 `exit 0`，`dist/index.html` 均引用 `/demo/assets/index-Dq-aV02j.js`。
- `/demo/` preview：页面 200、JS 200（`text/javascript`）、浏览器冒烟通过。
- `npm run validate:assets`：100 条素材、磁盘存在 0、问题 100，如实报全缺并 **exit 0**。
- 用户复核提出 3+1 处文档矛盾，已修正后按 `docs: 补齐协作文档与子路径验收记录` 提交。

**4. 真实素材加载入口 + 换图测试（已完成并提交 `3303f88`）**

- **方案：manifest**，不使用 HEAD 探测。
- 新增 `scripts/export-asset-manifest.ts`：扫描 `public/assets` 下的图片/音频/字体文件（png/jpg/jpeg/webp/gif/ogg/mp3/wav/woff/woff2/ttf/otf），跳过 `.gitkeep`；相对 `public` 的路径统一用 `/`，按字典序排序；输出 `src/assets/publicAssets.generated.json`（`schema_version: 1` + `files`），无时间戳，UTF-8 无 BOM、`\n`、末尾换行。
- `package.json` 增加 `assets:manifest`，并接入：
  - `dev`: `npm run assets:manifest && vite`
  - `build`: `npm run assets:manifest && tsc --noEmit && vite build`
  - `build:subpath`: `npm run assets:manifest && node scripts/build-subpath.mjs build`
  - `test` / `typecheck` 不变，使用已提交 manifest。
- 新增 `src/assets/assetUrl.ts`：`BASE_URL + path`，base 末尾补 `/`、path 去掉前导 `/`，避免 `//`。
- `AssetLoader.preloadRealAssets(scene)`：只请求 assets JSON 引用且存在于 manifest 的 `image`/`spritesheet`；图片用 `load.image`，sheet 用 `load.spritesheet` + `frame_size.width/height`、`sheet.margin_px/spacing_px`、`endFrame = frame_count - 1`。
- `installPlaceholderAssets(scene)`：只给缺失纹理生成占位；动画照常注册；返回并写入 registry 的 `planned / real / generated / failed` 计数，保留既有 `placeholder.*` 键。
- `BootScene.preload`：调用 `preloadRealAssets`；监听 `loaderror`；`create` 中把失败键移除并回退占位，不崩溃。
- 不改 `src/data/**`；不落假 PNG；不改受保护设计文档；audio/fonts 本轮不加载。
- 换图测试两道（每道测完复原）：
  1. 道具：临时 16×16 PNG → `public/assets/items/world/fire_bottle.png` → `assets:manifest` → 重启 dev；确认 `fire_bottle_world` 用真实纹理、`real 0→1`、`generated 100→99`；删除 PNG、重生成 manifest、重启，回到 `real 0 / generated 100`。
  2. 玩家：临时 128×32 四帧 `player_idle.png` → 同样流程；确认 `player_idle:idle` 仍为 0–3 帧且可播放；删除复原。
- 临时 PNG 在 `temp/` 生成后复制到 `public/assets`，测完删除；任何临时 PNG 不得入库。
- 实测结果：
  - `npx tsc --noEmit` 零错误；`npx vitest run` **10 文件 / 164 条全绿**。
  - 无素材：`assets.status = planned 100 / real 0 / generated 100 / failed 0`，素材请求 0。
  - 道具换图：`real 1 / generated 99 / failed 0`；`fire_bottle_world` 为 `HTMLImageElement` 16×16；`validate:assets` 99 项缺失、exit 1；删除并重生成 manifest 后回到 `0 / 100 / 0`、无素材请求。
  - 玩家换图：`real 1 / generated 99 / failed 0`；`player_idle` 为 `HTMLImageElement` 128×32、帧 `[0,1,2,3]`；动画 `player_idle:idle` 可播放、frameCount 4；删除后复原。
  - 失败回退：manifest 指向缺失文件时 Boot 正常启动、`planned 100 / real 0 / generated 100 / failed 1`；原因是解码失败走 Phaser `File.onProcessError()` 而不触发 `loaderror`，`BootScene.create` 已按「请求但纹理不存在」补计，仍回退占位。
  - 构建/预览：`npm run build` 成功（`index-BJhqg3J9.js`）；`npm run build:subpath` 成功（`/demo/assets/index-p4Mb9JzW.js`，sha256 `b91964c3…c409f`）；`/demo/` 页面 200、JS 200（1,255,171 bytes）；`/demo/?debug=1` 计数 100/0/100/0、缩放、右键、后台 delta、零 404/运行时错误均通过；`?debug=0` 不暴露钩子（canvas 仍 1024×576）。
  - `index.html` 增加内联 data-URI SVG favicon，避免浏览器默认 `/favicon.ico` 404；不新增 PNG。

**5. 八向移动、脚位相机与地形碰撞（已完成并提交 `71b15d8`）**

- **目标**：WASD 八向移动、脚点位置、相机跟随、墙体碰撞、idle/run 动画。
- **不做**：攻击、道具、交互、敌人、UI、真实地图、音效；不改 `src/data/**`、不加 PNG、不动受保护设计文档。
- `src/game/config.ts`：增加 Arcade Physics，`gravity: { x: 0, y: 0 }`；仅用于 XY 速度与碰撞，不重复积分速度。
- 新增 `src/systems/input/InputMap.ts`：
  - 读取 WASD 的持续按下状态。
  - 纯函数 `normalizeMoveVector(left, right, up, down)`：反向同时按下抵消；斜向归一化为单位向量（`1/√2`），确保斜向不加速。
  - 输入层不依赖 Phaser 也可单测；Phaser 键盘对象由调用方传入布尔值。
- 新增 `src/entities/player/PlayerController.ts`：
  - 每帧把归一化向量 × `gameplay/player.json` 的 `stats.speed = 120` 写入 `body.velocity`，不手改坐标。
  - 有输入时播 `player_run:run_down/up/left/right`；停止时播 `player_idle:idle`。
  - 朝向取绝对值较大的主方向；`|dx| == |dy|` 时优先横向（left/right）。
  - 返回或暴露当前脚点、速度、动画键，供 `GameScene` 写 registry。
- 新增 `src/systems/physics/arcadeBody.ts`：
  - 按 `ASSET_CONFIG_SCHEMA` §5 公式计算 Arcade body 左上偏移：
    `left = ax*W + center_offset_x - body_width/2`
    `top = ay*H + center_offset_y - body_height/2`
  - 玩家：W=32、H=32、anchor=(0.5,1)、body 12×12、offset=(0,-6) → **left=10 / top=20**。
  - 不在场景里手写 10/20 魔数；用素材 `anchor`、`frame_size` 与 `gameplay/player.json` 的 `collision` 计算。
- `SpriteFactory`：
  - `createPlayer` 改为 Arcade Physics Sprite（`scene.physics.add.sprite`），仍用素材 `anchor`。
  - `createTerrainLayer` 返回 `{ count, blockers }`；`!grid.isWalkable(x, y)` 的地形 tile 同时注册静态 body，作为墙体碰撞。
- `GameScene` 只接线：
  - 创建地形和 blockers；玩家 body 12×12（由 `arcadeBody` 计算 offset）；`physics.add.collider(player, blockers)`。
  - world bounds 与 camera bounds 均为 `1024×576`。
  - `camera.startFollow(player, true, 1, 1)`。
  - 每帧调用 `PlayerController.update()`，写 registry：`scene.playerFoot`、`scene.playerVelocity`、`scene.playerAnimation`。
  - 相机 bounds 与当前视口等大，占位地图上 scroll 恒 0；本轮验收“follow 已接线且不越界”，真实大地图滚动后续再验。
- 切后台：
  - 现有 `main.ts` 已用 `loop.sleep()` / `wake()` + `RunState.advance()` 钳制 100ms。
  - 实测 Arcade 恢复首帧未出现瞬移；仍在 `main.ts` 的 `wake()` 前显式调用 `game.loop.resetDelta()` 作为工程保护，登记 D15（不改设计值）。
- 测试：
  - 新增 `tests/inputMap.test.ts`：四向、斜向单位长度、反向抵消、无输入。
  - 新增 `tests/arcadeBody.test.ts`：玩家 left/top 公式；用不同 anchor/collision 验证公式而非常量。
  - 新增 `tests/playerController.test.ts`：主方向、相等时横向优先、动画键映射。
  - 实测 13 文件 / **175 条全绿**（164 + 11）。
- 实测结果：
  - 初始脚点 `(40,40)`、origin `(0.5,1)`、body offset `(10,20)`、size `(12,12)`；2304 地形 tile、196 个 blockers。
  - 四向速度 120；四个斜向分量为 `±84.8528`、模长 120；动画 `player_run:run_down/up/left/right` 与 `player_idle:idle` 正确切换。
  - 左侧墙脚点停在 `x=22`（body left=16），按住左+下时 `x` 不变、`y` 继续增加（沿墙滑动）；右下角脚点停在 `(1002,560)`，body right=1008、bottom=560。
  - 相机 `followIsPlayer=true`、bounds `1024×576`、scroll `(0,0)`；占位地图与视口等大，真实滚动留待大地图。
  - 后台隐藏 1.3s 位移 0、RunState 累计 0；恢复 250ms 位移 32px；生产 `/demo/?debug=1` 同样通过；无素材请求、无 4xx/404、无运行时错误。
  - `validate:data` 0 error / 100 warning；`validate:assets` 100 条目 / 0 存在 / 100 问题 / exit 0；`build` 成功（`index-BfhJ5ztg.js`）；三壳 `build:subpath` 成功（`/demo/assets/index-CmK60GO6.js`，sha256 `b3e5107f…39e9ab93`）。
  - D16：本步按指令为所有 `!grid.isWalkable` 地形生成静态 body；`deep_water` 当前「不可走但 `collides=false`」，若后续地图使用深水会被当成墙体，待水系交互步骤确认是否改用 `collides`。
- 提交：`71b15d8 feat: 八向移动、脚位相机与地形碰撞`，14 文件，+534/−79；提交后工作树干净。

**6. 六快捷格、列表背包与武器切换（已完成并提交 `0601a6e`）**

- **目标**：六快捷格 + 简单列表背包 + 手动替换 + 武器持有/切换 + 滚轮选格/滚列表；不做攻击、道具使用、敌人、生命/伤害/死亡、真实地图、UI 素材文件、音效；不做「清空快捷格」键。
- **数据来源**：
  - `gameplay/player.json`：`inventory.slot_count = 6`、`weapon_slot_count = 2`。
  - `gameplay/items.json` 13 条；`gameplay/weapons.json` 2 条。
  - 不改 `src/data/**`；不新增 `assets/ui.json`；不新增 PNG。
- **状态层**：
  - 新增纯逻辑 `InventoryState`（计划路径 `src/game/inventory/InventoryState.ts`）：已拥有道具与数量、六快捷格、当前选中格、当前武器、已拥有武器。
  - 命令：`assignItemToSlot()` 只填空槽；`replaceItemInSlot()` 显式放入/替换占用槽并返回旧道具；`cycleSlot(direction)` 循环快捷格；`selectSlot()`、武器切换。所有失败（槽已占用、道具已在其它槽、槽号非法、未拥有）返回明确结果且不改状态。
  - 同一道具只能占一个快捷格；自动分配/拾取永不替换已有快捷格；快捷格初始为空；当前格初始为 1 号。
  - 默认 loadout 由 `gameplay/player.json`、`items.json`、`weapons.json` 构造：`fire_bottle` + `bowling_ball` 各 1；`pistol` + `knife` 调试持有，当前 `pistol`。数量 1 与武器归属挂 P02 / P08（D17）。
  - `RunState` 增加唯一的 `inventory` 实例；现有 `new RunState()` 行为保持可用。
- **UI/交互**：
  - `UIScene` 构造函数接收 `RunState`；`main.ts` 改成 `new UIScene(runState)`。
  - HUD 用 Graphics/Text 程序化绘制：底部居中六格，显示槽号、`icon_asset_id` 图标、数量、当前槽高亮；独立武器指示 + Q 键提示。
  - Tab 打开列表背包：`this.scene.pause(GAME_SCENE_KEY)`，UIScene 保持活动；Tab/Esc 关闭并 `resume`；关闭不补算时间。
  - 列表显示所有已拥有道具与数量；Up/Down 选择；1–6 放入空槽，占用槽显式替换并提示“已替换快捷格 N”；旧道具仍保留在列表；同一道具只占一个槽。
  - 滚轮（D19）：背包关闭时循环切换快捷格并同步 HUD；打开时滚动列表选择；不切换快捷格、不使用道具；阻止页面滚动，阈值累积避免一格跳多格。
  - 关闭状态 1–6 选择快捷格，Q 切换手枪/刀；左右键不攻击、不使用道具。
  - `addCapture` 阻止 Tab 浏览器默认焦点；背包打开时 WASD 不移动；关闭后恢复。
  - UI 只读 `RunState.inventory` 并调用命令，不直接改内部数组；UI 不参与移动/碰撞/相机逻辑。
- **测试与验收**：
  - `tests/inventoryState.test.ts`：槽位数、默认 loadout、空槽分配、自动分配拒绝占用槽、手动替换占用槽、同道具唯一、未拥有/非法槽拒绝、选槽、`cycleSlot` 正反向、切换武器、数量。
  - tsc / vitest / build / build:subpath 全绿；`validate:data` 0 error / 100 warning；`validate:assets` 无 PNG exit 0。
  - dev 与 `/demo/?debug=1`：Tab 暂停、WASD 不动、Up/Down 列表、1–6 放入/替换、滚轮选格/滚列表且页面不滚动、HUD 更新、Q 切换、Tab/Esc 关闭后移动恢复；无 404、无运行时错误；`?debug=0` 不暴露钩子。
  - 不改受保护设计文档；不带 `temp/`、`dist/`；不新增 PNG。
- **实施结果（2026-11-20）**：
  - 新增 `src/game/inventory/InventoryState.ts`（纯逻辑）与 `src/game/inventory/defaultInventory.ts`（从 `gameplay/player.json`、`items.json`、`weapons.json` 构造默认 loadout），`RunState.inventory` 为唯一实例；`src/data/**` 未改。
  - `UIScene` 已改为构造函数注入 `RunState`；HUD 六格、独立武器指示、列表背包与状态提示全部程序化绘制；背包面板上移，打开时 HUD 仍可见。
  - `GameScene` 注册 `PAUSE` 事件并调用 `PlayerController.halt()` 清零 body 速度、切回 idle；暂停期间实测 RunState 时间与脚点均不推进，恢复后移动正常。
  - 手动替换：`assignItemToSlot()` 保持空槽专用；新增 `replaceItemInSlot()`，UI 在目标槽已占用时调用；替换后旧道具仍拥有、列表显示“未装入”，状态提示“已替换快捷格 1”。自动分配路径仍拒绝占用槽。
  - 滚轮：`UIScene` 在 canvas 上注册 `wheel` 非被动监听并在 SHUTDOWN 移除；`preventDefault` 阻止页面滚动；`deltaMode` 换算、阈值 80、单事件最多一步、反向清零；关闭背包调用 `cycleSlot`，打开调用列表选择，打开/关闭时清零累积。
  - 单测：`tests/inventoryState.test.ts` 19 条，含手动替换与循环；全量 **14 文件 / 194 条**。
  - `npx tsc --noEmit` 零错误；`npm run build` 成功（`index-D9JG2_b_.js`）；三壳 `npm run build:subpath` 均成功（`/demo/assets/index-CRBzQoOA.js`）；`validate:data` 0 error / 100 warning；`validate:assets` 100 条目 / 0 存在 / 100 问题 / exit 0。
  - dev 与 `/demo/?debug=1`：Tab 打开后 `gamePaused=true`、`uiActive=true`、RunState 时间增量 0、WASD 位移 0；1–6 放入空槽、同道具唯一、自动分配不替换、手动替换成功且旧道具仍在列表；滚轮关闭时 0→1→2→3→4→5→0、反向回 5，40+40 与单次 300 均只走一格，HUD 高亮同步；打开时列表 1→0→1、选中槽保持 4；`defaultPrevented=true`、`scrollY=0`；Q 切换、Tab/Esc 关闭与移动恢复均通过；Tab 默认焦点被阻止；`?debug=0` 无 `__GAME__/__RUN_STATE__`；无素材请求、无 4xx/404、无运行时错误。
- **交付**：已按 `feat: 六快捷格、列表背包与武器切换` 提交 `0601a6e`，12 文件，+1232/−69；提交后工作树干净。

**7. 手枪/刀基础攻击与训练靶（step 7，已实现并验收，待确认提交）**

- **目标**：手枪/刀基础攻击 + 一个静止训练靶；不做生命/受击/死亡重开、敌人 AI、正式遭遇、道具使用、弹药/换弹、真实地图、音效。
- **数据来源**：`gameplay/weapons.json` 的 `attack.*`；当前武器 `RunState.inventory.currentWeapon`；不新增/不改 `src/data/**`；弹药策略仍为 `tbd` + P08。
- **攻击入口**：GameScene 监听鼠标左键 `pointerdown`；`pointer.worldX/worldY` 与玩家脚点求瞄准向量并归一化；`pointer.button !== 0` 不做任何事；背包打开（registry `ui.inventoryOpen`）或 GameScene 暂停时直接返回。
- **冷却**：按武器的 `interval_ms` 分别计时；冷却中点击不生成投射物、不挥刀、不结算伤害。
- **手枪**：`effect_projectile_bullet` 占位投射物从脚点沿瞄准方向以 480 发射；射程 240px；撞墙销毁；与训练靶 overlap 时只结算一次后销毁；可选 `effect_muzzle_flash`。
- **刀**：不生成投射物；目标脚点距离 ≤ 24px 且瞄准向量与目标方向夹角 ≤ 60°（工程占位）时命中；每次挥刀只结算一次；可选 `effect_slash_arc`。
- **训练靶（D20）**：`cave_test` 内硬编码一个静止靶，使用 `enemy_green_slime` 占位纹理，位置 `(6,3)` 格脚点 `(104,56)`；HP 20；受击闪白、显示剩余 HP；击破后隐藏 2000ms 再重置；不移动、不反击、无 AI、无正式掉落、不写入 `levels/cave.json`。
- **纯逻辑**：新增不依赖 Phaser 的攻击数学/冷却/单次命中/靶 HP 模块，保证 Node 单测可跑；Phaser 只在 GameScene 接线。
- **测试与验收**：单测覆盖瞄准归一化、冷却门控、近战距离/夹角、投射物射程/单次命中、靶 HP；tsc / vitest / build / 三壳 build:subpath / `validate:data` 0/100 / `validate:assets` exit 0；dev 与 `/demo/?debug=1` 验证手枪命中扣血、撞墙消失、刀近/远、冷却连点、背包暂停不攻击、无 404/运行时错误。
- **已实现**：`AttackCooldown`、`HitOnce`、`TrainingTargetState` 与瞄准/射程/近战夹角函数均为纯逻辑；GameScene 负责投射物组、墙体 collider、训练靶 overlap、闪烁/隐藏/重置、registry 快照；训练靶仍在 `cave_test` 内硬编码，`src/data/**` 未改。
- **验收结果**：**15 文件 / 205 条**单测全绿；`npm run build`（`index-CZpd4h23.js`）与三壳 `build:subpath`（`/demo/assets/index-CRtYOStU.js`）成功；`validate:data` 0/100；`validate:assets` exit 0；dev 与生产子路径的 26 项浏览器检查全部通过，`?debug=0` 无验收钩子，零素材请求、无 404/运行时错误。
- **交付**：待完整 diff（含未跟踪）+ 全量结果经用户确认后，只做一次 `feat: 手枪/刀基础攻击与训练靶`。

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
- `placeholder`：单帧用 `Graphics.generateTexture`；多帧创建 CanvasTexture，逐帧画填色/边框/帧号，再 `addSpriteSheet`。不落 PNG。
- `AssetLoader`：9 个 assets JSON → 100 条视觉纹理 + 12 条动画；BootScene 将计划数/生成数/动画数写入 registry，供验收读取。
- `TerrainGrid`：构造时校验行数/列宽/调色板/地形 ID；越界查询返回 `null`/`-1`，`isWalkable=false`、`collides=true`、`friction=1`。
- `SpriteFactory`：地形按格心逐张放置 16×16 image；玩家 origin 取素材 anchor（`0.5,1`）；其他资产不进场景。
- `GameScene`：`cave_test` 全部 2304 格铺满；玩家脚点取 spawn 格心 `(40,40)`；相机 bounds `0,0,1024,576`；`update()` 仅推进 RunState，无移动/输入/战斗/道具。
- `UIScene`：仍为桩，状态文字移右上角（`LOGICAL_WIDTH - 8`、`origin(1,0)`），避免压玩家。
- `?debug=1`：生产预览验收的只读钩子，`get('debug') === '1'` 精确匹配才暴露 `__GAME__/__RUN_STATE__`；`?debug=0` 或其它值不暴露，也不提供修改接口（D14）。

### 4.14 真实素材加载（step 4）
- **manifest 是唯一真伪来源**：`public/assets` 下存在的文件由脚本生成到 `src/assets/publicAssets.generated.json`；`test`/`typecheck` 不重新生成，使用已提交版本。
- 运行期只加载「assets JSON 引用」且「manifest 中存在」的 image/spritesheet；manifest 中有但未被引用的文件不请求。audio/fonts 本轮跳过。
- URL 由 `assetUrl(path)` 生成：`import.meta.env.BASE_URL` + 去前导斜杠的 path；`/` → `/assets/...`，`/demo/` → `/demo/assets/...`。
- 真实纹理先由 Loader 注册；占位只补 `textures.exists(key) === false` 的键。因此真实文件存在时不会被占位覆盖，缺失时仍有占位可跑。
- 加载失败（缺失/解码失败）记录到 `failed`，并在 `create` 前移除同名纹理、回退占位；不得因单个文件缺失中断 Boot。解码失败不会触发 Phaser `loaderror`，因此以「请求过但 `textures.exists(key) === false`」补计失败键。
- registry `assets.status = { planned, real, generated, failed }`：planned 为视觉素材总数（当前 100）；real 为真实加载成功数；generated 为本次生成占位数；failed 为加载失败数。另保留 `placeholder.*` 兼容键。
- 换图流程固定为：放文件 → `npm run assets:manifest` → 重启 dev → 验收 → 删文件 → 重生成 manifest → 重启复原。临时 PNG 不得入库。

### 4.15 八向移动与地形碰撞（step 5）
- **输入**：仅 WASD；`normalizeMoveVector` 为纯函数。左右、上下同时按下各自抵消；斜向向量归一化为 `(±1/√2, ±1/√2)`，速度模长仍为 120，不出现斜向加速。
- **速度**：`gameplay/player.json` 的 `stats.speed = 120` 是唯一来源；工程占位身份不变（D08/P12），本步不新增设计数值。
- **动画**：移动按键有效时用 `player_run:run_<down|up|left|right>`；停止用 `player_idle:idle`。朝向按 `|dx|` 与 `|dy|` 比较，相等时优先横向；斜向只选一个四向动画，不新增八向动画素材。
- **玩家 body**：严格按 schema §5 公式计算；32×32 素材、anchor `(0.5,1)`、12×12 碰撞体、center_offset `(0,-6)` → `left=10 / top=20`。公式在 `src/systems/physics/arcadeBody.ts`，不得在 GameScene 写死。
- **碰撞**：所有 `!grid.isWalkable(x,y)` 的 tile 生成 16×16 静态 body；玩家与 blockers 碰撞。Arcade 负责分离与沿墙滑动，不用手写位移/滑动。
- **世界与相机**：physics world bounds 与 camera bounds 都是 `0,0,1024,576`；`camera.startFollow(player, true, 1, 1)`。当前占位地图与视口等大，相机 scroll 恒 0，follow 为后续大地图接线。
- **验收 registry**：`scene.playerFoot`（脚点 x/y）、`scene.playerVelocity`（body velocity x/y）、`scene.playerAnimation`（当前动画键）每帧刷新覆盖，供验收脚本读取；不参与游戏逻辑。
- **切后台**：沿用 `loop.sleep()/wake()` 与 `RunState.advance()` 的 100ms 上限；实测 Arcade 恢复首帧未跳步，仍以 `wake()` 前 `loop.resetDelta()` 作为工程保护并登记 D15。
- **不做**：攻击、道具、交互、敌人、UI、真实地图、音效；不修改 `src/data/**`。

### 4.16 六快捷格、列表背包与武器切换（step 6）
- **唯一状态**：`RunState.inventory` 是唯一库存实例；`InventoryState` 不依赖 Phaser，UI 只读快照、只调用命令。
- **槽位**：长度严格等于 `slot_count = 6`；快捷格初始全空；当前选中格初始为 1 号；`selectSlot` 只接受 0–5；`cycleSlot(direction)` 在 0–5 间环绕。
- **自动分配**：`assignItemToSlot(itemId, slotIndex)` 只接受已拥有且未在快捷格中的道具，且目标槽必须为空；目标槽已占用时返回 `slot_occupied`，不替换；同一道具已在其它槽时返回失败；成功仅用于自动分配/空槽放入。
- **手动替换**：`replaceItemInSlot(itemId, slotIndex)` 为显式手动命令，空槽或占用槽均可；占用槽返回 `{ ok:true, replacedItemId }`，旧道具只离开快捷格、仍保留在已拥有列表与数量表中；同一道具不能占第二个槽，未拥有/非法槽拒绝且不改状态。UI 只在背包内 1–6 命中占用槽时调用。
- **不自动替换**：获得新道具或自动分配永远不会顶掉已有快捷格；替换只由背包内的 1–6 手动触发。
- **数量**：本轮所有已拥有道具数量为 1 的工程占位；状态支持读取数量，后续拾取/使用再补增减命令。数量最终值挂 P02。
- **武器**：`pistol` + `knife` 为本轮调试持有，当前武器为 `pistol`；Q 在已拥有武器间切换；武器不占道具格。武器归属与切换规则最终值挂 P08。
- **初始 loadout**：设计已确认保留 `fire_bottle` + `bowling_ball`；初始快捷格为空，玩家在背包中手动装入。
- **UI**：`UIScene` 用程序化 Graphics/Text，不建 `assets/ui.json`；HUD 底部六格显示图标、数量、槽号、当前槽高亮；独立武器指示 + Q 提示；列表背包显示已拥有道具与数量，1–6 空槽提示“已放入快捷格 N”、占用槽提示“已替换快捷格 N”。
- **暂停**：Tab 打开时 `this.scene.pause(GAME_SCENE_KEY)`，GameScene 的物理、输入与 `RunState` 时间不推进，UIScene 保持活动；`PAUSE` 事件调用 `PlayerController.halt()` 清零 body 速度并切回 idle，避免恢复首帧残速；Tab/Esc 关闭时 `resume`，不补算暂停时间。Tab 用 `addCapture` 阻止浏览器默认焦点。
- **按键**：背包打开时 Up/Down 选择列表项、1–6 放入/替换；关闭时 1–6 选择快捷格、Q 切换武器；左右键本轮无动作。
- **鼠标滚轮（D19）**：canvas 非被动 `wheel` 监听 + `preventDefault`；`deltaMode` 行/页换算为像素，阈值 80，单次事件最多一步，反向滚动清零累积；背包关闭时 `cycleSlot(direction)` 循环快捷格并刷新 HUD；打开时滚动列表选择，不改快捷格；打开/关闭背包时清零累积；场景 SHUTDOWN 移除监听。不改 1–6 / Q / Tab 键位，不使用道具。
- **不做**：攻击、道具使用、敌人、生命/伤害/死亡、真实地图、UI 素材文件、音效、清空快捷格键；不改移动/碰撞/相机逻辑。

### 4.17 手枪/刀基础攻击与训练靶（step 7）
- **当前武器**：每次左键攻击时从 `RunState.inventory.currentWeapon` 读取；Q 切换沿用 step 6 逻辑，不新增武器槽/弹药状态。
- **瞄准**：`pointer.worldX/worldY` 是唯一世界坐标来源；玩家脚点到指针的向量归一化后作为攻击方向；零向量不攻击、不进入冷却。
- **冷却**：以武器 ID 为键分别记录最后攻击时间，间隔取该武器 `attack.interval_ms`；冷却中的左键不产生任何攻击；暂停/背包打开时也不攻击。
- **手枪**：投射物纹理 `effect_projectile_bullet`（8×8，anchor 0.5/0.5），生成于玩家脚点；速度 `attack.projectile_speed = 480`；射程 `attack.range_px = 240`；每帧按生成点距离 > 240 销毁；与 blockers 碰撞即销毁；与训练靶 overlap 只结算一次伤害并销毁。枪口 `effect_muzzle_flash` 仅视觉、80ms 淡出。
- **刀**：不生成投射物；目标脚点到玩家脚点距离 ≤ `attack.range_px = 24`，且瞄准单位向量与目标方向单位向量点积 ≥ `cos(60°)`（半角 60° 为工程占位）时命中；每次挥刀最多结算一次；`effect_slash_arc` 仅视觉。
- **命中反馈**：训练靶受击 `setTintFill(0xffffff)` 80ms 后清除，世界文本显示 `HP 当前/20`；不新增 UI 素材。
- **训练靶（D20）**：只在 GameScene 内创建，不写入 `levels/cave.json`、不进入 `object_placements`；固定脚点 `(104,56)`（格 `(6,3)`）；HP 20 为工程占位（P12/D20）；不移动、不反击、无 AI；击破后隐藏、禁用 body，2000ms 后重置 HP 并恢复显示；不做掉落。
- **不做**：玩家生命/受击/死亡重开、正式敌人与敌人 AI、弹药/换弹、道具使用、真实地图、音效；不改 `src/data/**`、不新增 PNG。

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

**step 3（已提交 `fa5d9a2`）**：
- 新增：`AGENTS.md`、`README.md`
- 修改：`docs/qoder准备去做.md`、`实现差异清单.md`

**step 4（已提交 `3303f88`）**：
- 新增：`scripts/export-asset-manifest.ts`、`src/assets/publicAssets.generated.json`、`src/assets/assetUrl.ts`、`tests/{assetManifest,assetUrl}.test.ts`
- 修改：`src/assets/AssetLoader.ts`、`src/scenes/BootScene.ts`、`package.json`、`index.html`（内联 favicon，消除 404）、`README.md`、`AGENTS.md`、`docs/qoder准备去做.md`、`实现差异清单.md`
- 不改：`src/data/**`、受保护设计文档。

**step 5（已提交 `71b15d8`）**：
- 新增：`src/systems/input/InputMap.ts`、`src/entities/player/PlayerController.ts`、`src/systems/physics/arcadeBody.ts`、`tests/inputMap.test.ts`、`tests/arcadeBody.test.ts`、`tests/playerController.test.ts`
- 修改：`src/game/config.ts`、`src/main.ts`（`wake()` 前 `loop.resetDelta()`，D15）、`src/world/SpriteFactory.ts`、`src/scenes/GameScene.ts`、`README.md`、`AGENTS.md`、`docs/qoder准备去做.md`、`实现差异清单.md`
- 不改：`src/data/**`、受保护设计文档；不新增 PNG。

**step 6（已提交 `0601a6e`）**：
- 新增：`src/game/inventory/InventoryState.ts`（纯逻辑）、`src/game/inventory/defaultInventory.ts`（从 gameplay JSON 构造默认 loadout 与 UI 目录）、`tests/inventoryState.test.ts`
- 修改：`src/game/RunState.ts`（唯一 `inventory` 实例）、`src/scenes/UIScene.ts`（构造注入、HUD、列表背包、手动替换、D19 滚轮、按键与暂停）、`src/entities/player/PlayerController.ts`（`halt()` 清零速度并回 idle）、`src/scenes/GameScene.ts`（`PAUSE` 事件接线，不改移动/碰撞/相机）、`src/main.ts`（`new UIScene(runState)`）、`README.md`、`AGENTS.md`、`docs/qoder准备去做.md`、`实现差异清单.md`
- 不改：`src/game/config.ts`、`src/data/**`、受保护设计文档；不新增 PNG、`assets/ui.json`。

**step 7（已实现并验收，待确认提交）**：
- 新增：`src/systems/combat/attack.ts`（瞄准数学、冷却、单次命中、训练靶 HP 纯逻辑）、`tests/combat.test.ts`
- 修改：`src/scenes/GameScene.ts`（左键攻击、手枪投射物、刀近战、训练靶、命中反馈、registry、overlap 参数顺序）、`src/scenes/UIScene.ts`（HUD 提示补左键攻击）、`README.md`、`AGENTS.md`、`docs/qoder准备去做.md`、`实现差异清单.md`
- 不改：`src/data/**`（含 `levels/cave.json`）、受保护设计文档；不新增 PNG、`assets/ui.json`。

**不创建**：任何占位/伪造 PNG；`src/data/assets/ui.json`；`交互规则表.xlsx`。

---

## 七、验收清单

**已通过（2026-11-20）**

- [x] 数据层提交 `de4fcca`，范围 41 文件；step 2 提交 `e1af951`，范围 15 文件；step 3 提交 `fa5d9a2`，范围 4 文件；step 4 提交 `3303f88`，范围 13 文件；`temp/`、`dist/` 未入库。
- [x] states 恰好 16、无 preview；player 恰好 7 sheet、无 player_death；items 16 world + 15 icon；`shell`/`resource_shell` 分开；`item_launcher` 不含 `capabilities.launchable` 且含 `grapple_anchor`；objects 全挂 D09。
- [x] 规则 29 条、certainty 17/11/1、design_* 与入库快照逐字一致、`effects/dedup` 全 tbd；矩阵 15 行 × 10 列，引用的 Rxx 全部闭合。
- [x] `cave_test` 为 64×36（1024×576）、挂 D11；`ocean.json` 空 entries；rewards 两条引用正确。
- [x] 占位纹理 **100 张全部内存生成**；玩家动画 **12 条**；场景 **2304 地形 tile + 玩家 idle**；无真实素材时零素材请求。
- [x] `texturePlan`/`animations`/`TerrainGrid` 单测覆盖帧规格、单行切格、动画键、越界与调色板防御。
- [x] dev + `/demo/?debug=1`：canvas 缓冲 `1024×576`、1×/2× 正确、无滚动条、右键菜单阻止、后台 delta 钳制、RunState 共享实例、无失败/4xx 响应、无运行时错误。
- [x] `?debug=1` 精确匹配才暴露内部实例，`?debug=0` 不暴露；钩子只读、无修改接口。
- [x] `UIScene` 在 step 5 及以前仍为桩；状态文字在右上角（`LOGICAL_WIDTH - 8`、`origin(1,0)`），不再压玩家。
- [x] `README.md`、`AGENTS.md` 已创建并提交；命令表、当前进度、协作约束与提交纪律齐全。
- [x] `npm run validate:assets`（无 PNG）exit 0：100 条目、0 交付、100 项缺失按预期。
- [x] `npm run build:subpath` + preview `/demo/`：三壳 exit 0、产物哈希一致（step 3 记录 `index-Dq-aV02j.js`）；`/demo/` 页面与 JS 均 200。
- [x] step 4 `assets:manifest` 幂等；`.gitkeep` 不入清单；manifest 与磁盘一致（6 条测试）。
- [x] step 4 `assetUrl` 在 `/` 与 `/demo/` 下正确、无双斜杠（4 条测试）。
- [x] step 4 无素材基线 `100 / 0 / 100 / 0`、零素材请求；道具/玩家 sheet 换图及复原均通过；临时 PNG 时 99 项缺失 exit 1，移除后 100 项缺失 exit 0。
- [x] step 4 失败回退 `failed=1`，Boot 不崩；`index.html` 内联 favicon，无 `/favicon.ico` 404。
- [x] step 4 全量：`npx tsc --noEmit` 零错误、164 条单测全绿、`npm run build` / `npm run build:subpath` 成功。
- [x] step 4 提交 `3303f88`；提交后工作树干净。
- [x] step 5 全部功能与浏览器验收通过；提交 `71b15d8`，提交后工作树干净。

**step 6 验收（已通过并提交 `0601a6e`）**

- [x] `InventoryState` 为纯逻辑，Node 单测可跑；`RunState.inventory` 为唯一实例。
- [x] 六快捷格长度严格为 6；快捷格初始为空；当前格初始为 1 号。
- [x] 初始持有 `fire_bottle` + `bowling_ball` 各 1；`pistol` + `knife` 调试持有；数量与归属登记 D17（P02/P08）。
- [x] 自动分配只进空槽；同一道具只占一个槽；不自动替换；非法/未拥有/占用均拒绝且不改状态。
- [x] 手动替换：占用槽可显式换入，旧道具仍拥有并回到列表；空槽手动放入返回 `replacedItemId:null`；同道具唯一、未拥有/非法槽拒绝。
- [x] `cycleSlot` 正反向环绕 0–5；关闭背包时 1–6 选择快捷格、Q 切换武器；左右键无动作。
- [x] Tab 打开背包时 GameScene 暂停，WASD 不移动，RunState 时间不推进；UIScene 保持活动；`PAUSE` 时清零 body 速度。
- [x] Tab/Esc 关闭后 GameScene 恢复、移动恢复；不补算暂停时间；Tab 阻止浏览器默认焦点。
- [x] HUD 六格显示槽号、图标、数量、当前槽高亮；独立武器指示 + Q 提示；背包打开时 HUD 仍可见。
- [x] 列表背包显示所有已拥有道具与数量；Up/Down 选择；1–6 放入/替换；状态提示“已放入快捷格 N”/“已替换快捷格 N”；HUD 同步更新。
- [x] 滚轮关闭时循环快捷格并同步高亮；打开时滚动列表且选中槽不变；页面不滚动；阈值 80、单事件最多一步；不改 1–6 / Q / Tab。
- [x] UI 全部程序化，无 `assets/ui.json`、无新增 PNG、无素材请求；图标取 `icon_asset_id` 占位纹理。
- [x] `npx tsc --noEmit` 零错误；库存单测 19 条，覆盖默认 loadout、空槽分配、自动分配拒绝占用、手动替换、同道具唯一、未拥有/非法槽、选槽、循环、切换武器、数量；全量 vitest **14 文件 / 194 条**全绿。
- [x] `npm run build` 与三壳 `npm run build:subpath` 成功（`index-D9JG2_b_.js`、`/demo/assets/index-CRBzQoOA.js`）；`validate:data` 0 error / 100 warning；`validate:assets` 无 PNG exit 0。
- [x] dev 与 `/demo/?debug=1` 浏览器验收通过：Tab 暂停、WASD 不动、列表、1–6 放入/替换、旧道具保留、滚轮选格/滚列表且页面不滚动、HUD、Q、关闭恢复、无 404、无运行时错误；`?debug=0` 不暴露钩子。
- [x] 完整 diff（含未跟踪）+ 全量结果经用户确认后，单次提交 `feat: 六快捷格、列表背包与武器切换`（`0601a6e`，12 文件）；提交后工作树干净。

**step 7 验收（已通过，待确认提交）**

- [x] 左键攻击；右键无动作；瞄准使用 `pointer.worldX/worldY`，不从屏幕坐标直接取世界坐标。
- [x] 当前武器读 `RunState.inventory.currentWeapon`；数值来自 `weapons.json`；弹药/换弹未实现且仍挂 P08。
- [x] 手枪投射物从脚点发射，速度 480、射程 240、撞墙销毁、命中靶只结算一次；冷却 400ms。
- [x] 刀无投射物，24px 距离 + 半角 60° 工程夹角判定，同次挥刀只结算一次；冷却 350ms。
- [x] 训练靶仅在 `cave_test` 场景内，固定 `(6,3)`，HP 20；受击闪白/显示剩余 HP；击破隐藏 2000ms 后重置；不写入 `levels/cave.json`、无 AI/移动/反击/掉落（D20）。
- [x] 背包打开或 GameScene 暂停时点击不攻击；关闭/恢复后可按冷却继续攻击。
- [x] 单测覆盖瞄准归一化、冷却门控、近战距离/夹角、投射物射程/单次命中、靶 HP；全量 **15 文件 / 205 条**全绿。
- [x] tsc / build / 三壳 build:subpath / `validate:data` 0/100 / `validate:assets` exit 0。
- [x] dev 与 `/demo/?debug=1` 浏览器验收 26 项全部通过：手枪扣血/撞墙/单次命中、刀近/远、冷却连点、背包暂停不攻击、无 404/运行时错误；`?debug=0` 不暴露钩子。
- [ ] 完整 diff（含未跟踪）+ 全量结果经用户确认后，单次提交 `feat: 手枪/刀基础攻击与训练靶`。

**待后续步骤**

- [ ] dump 行数/关键格/哈希防漂移自动检查。
- [ ] 真实 `cave`/`ocean` 布局与 objects 完整路径表。
- [ ] audio/fonts 真实加载（素材交付后）。

---

## 八、待用户定案（1–6 已定案，7 仍待提供）

1. ~~`repulsion_ball.springable`~~ **已定案（2026-11-20）**：取物理表 `true`，删除 `KNOWN_CONFLICTS` 例外；已实现并测试。
2. ~~`可作抓钩固定端` 字段名~~ **已定案（2026-11-20）**：`capabilities.grapple_anchor`，仅 `item_launcher`；已实现并测试。
3. ~~`preview` 放置预览态~~ **已定案（2026-11-20）**：本轮不做，保持 16 个状态、无 preview；已实现并测试。
4. ~~objects 路径表（D09）~~ **已定案（2026-11-20）**：先按 suggested 落库并挂 D09，不新造目录；完整路径表后续一次性批。
5. ~~武器占位~~ **已定案（2026-11-20）**：接受 400/350 射速、Q 切换、刀范围作为 P08 前工程占位。
6. ~~`docs/验收追踪.md` 是否入库~~ **已定案（2026-11-20）**：入库，T01–T31 初始全部“未运行”。
7. 真实 `cave`/`ocean` 布局 rows：仍由用户/策划提供，或另开「关卡布局」步骤。
8. ~~D13~~ **已接受（2026-11-20）**：占位 spritesheet 按 `frame_count` 单行排布；真实 `player_run` 为 6×4，单行帧号仍 0–23，换真图不影响动画。D14 已按评审收紧为 `?debug=1` 精确匹配的只读钩子；真实素材加载入口已在 step 4 以 manifest 实现并实测。
9. **step 5 无新增设计待定项**：速度 120、碰撞体 12×12、center_offset (0,-6) 均取自已入库数据/只读 schema。工程差异已登记 D15（`wake()` 前 `loop.resetDelta()`，防止 Arcade 积分离开期间的大 delta）与 D16（`deep_water` 的 `collides=false` 与 `!isWalkable` 碰撞口径冲突，待水系交互步骤确认）；不改设计值。
10. **step 6 无新增设计定案**：初始保留 `fire_bottle` + `bowling_ball` 是设计已确认项；所有道具数量暂为 1、`pistol` + `knife` 调试持有、快捷格初始为空均为工程占位，登记 D17，最终数量/初始库存待 P02、武器归属/切换规则待 P08。UI 程序化、Tab 暂停行为与暂停清零 body 速度登记 D18；鼠标滚轮 D19 为技术输入（设计操作表未列），阈值 80 可试玩调整。手动替换已按设计“暂停时手动换入”修正；本轮不做清空快捷格键。不静默拍板设计待定项。
11. **step 7 无新增设计定案**：武器伤害/射程/弹速取自已入库 `weapons.json`；射速 400/350 仍按 v6.3 的 P08 工程占位。训练靶 HP 20、位置 `(6,3)`、近战半角 60°、击破后 2000ms 重置、攻击冷却按武器分别计时均为工程占位/实现选择，登记 D20；不当作正式敌人或设计数值，不写入 `levels/cave.json`。弹药/换弹仍挂 P08。

---

## 九、三条更正（此前口误，已核实）

1. `道具总表` 没有耐久列（14 列）；`属性字典` 的 `durability` 约束是 `>=0`（不是 `>0`），15 行道具无耐久取值——不存在与 xlsx 的冲突。
2. `bowling_ball` 质量 = 4（不是 0）。
3. `速度_px每秒`/`射程_px` 在 `物理属性` 表有出处：bowling_ball 200/240、火/冰/风/油/水 220/160、pistol 480/240、knife 0/24。