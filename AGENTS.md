# AGENTS.md

本文件是仓库级协作约束。开始任何任务前先读本文件与 `docs/qoder准备去做.md`。

## 项目与栈

- Phaser 3.90.0 + TypeScript `~5.9.3`（strict）+ Vite 7 + Vitest 4；Node `>= 20.19`。
- 逻辑分辨率 `1024×576`，`TILE_SIZE = 16`，`Scale.NONE + setZoom` 做整数/分数缩放。
- 入口 `src/main.ts`：先创建唯一 `RunState`，通过构造函数注入 `GameScene` 与 `UIScene`；可见性守卫与场景共用该实例。
- 当前为 Day-1 移动与库存场景：64×36 占位洞穴 + WASD 八向移动、Arcade 墙体碰撞、相机跟随、六快捷格 + 列表背包 + 手动替换 + 武器切换 + 滚轮选格/滚列表；无战斗/道具使用/敌人。

## 硬约束

1. **只读设计文档**：不得修改 `docs/设计大纲.md`、`docs/交互系统设计.md`、`docs/ASSET_CONFIG_SCHEMA.md`、`docs/ASSET_GUIDELINES.md`、`docs/物品列表.md`、`docs/文档修订记录.md`、`docs/实施计划审查意见.md`、`docs/素材清单详细描述.md`、`docs/物品清单.xlsx`、`参考图/参考图规则.md`。其余 `docs/` 设计文档也默认只读，除非用户明确要求。
2. **唯一设计源**：`docs/物品清单.xlsx`。不生成/不重导出 `交互规则表.xlsx`，不新增 `xlsx` 依赖。
3. **偏差只写 [`实现差异清单.md`](实现差异清单.md)**，不得回写设计文档。
4. **不落假 PNG**：真实素材交付前，`public/assets/` 只保留目录与 `.gitkeep`；占位纹理只在内存生成。禁止用占位图冒充真实素材。
5. **`asset_id` 不是文件名**：真实 URL 只从 assets JSON 的 `path` 读取。
6. **不编造设计数值**：未定项一律 `tbd` + P/D 引用，并在差异清单登记；不要静默拍板设计待定项。
7. **计划口径**：`docs/qoder准备去做.md` 为准；每次更新**整体覆盖**该文件，根目录旧计划不再写入。
8. **不入库**：`temp/`、`dist/`、日志、派生报告；`npm test` / `npm run build` 不得依赖 `temp/`。

## 工作流

1. 大步骤开始前先报告方案；完成一步先报告结果，等用户确认再继续。
2. 每个检查点**只做一个提交**；提交前给出完整 diff（含未跟踪）、类型检查、单测、构建与浏览器结果。
3. 未获明确确认不得提交，也不得连续提交。
4. 提交范围只含本步文件；排除 `temp/`、`dist/`、受保护设计文档、PNG、`交互规则表.xlsx`。
5. 新增临时偏差项从 D20 起编号；先检查 `实现差异清单.md` 现有 D 表。

## 常用校验

```bash
npx tsc --noEmit
npm test
npm run assets:manifest       # public/assets → src/assets/publicAssets.generated.json
npm run build
npm run build:subpath
npm run validate:data          # 0 error / 100 warning（无 PNG）
npm run validate:data:strict   # 100 error / exit 1（无 PNG，预期）
npm run validate:assets        # 无 PNG 时如实报 0 项、exit 0
```

- 单测当前 194 条（14 个文件）；step 6 新增 `InventoryState` 默认 loadout、空槽分配、显式手动替换、自动分配不替换、同道具唯一、滚轮选槽、选槽与武器切换覆盖。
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
- 自动分配只填空槽；暂停时手动按 1–6 可显式替换已占用槽，旧道具保留在背包；同一道具只占一个槽；不自动替换。UI 用程序化 Graphics/Text，不建 `assets/ui.json`。
- 鼠标滚轮（D19）只在 canvas 上监听并 `preventDefault`；关闭背包时循环快捷格，打开时滚动列表；阈值 80，单次事件最多走一步。
- Tab 打开背包时只暂停 GameScene，UIScene 保持活动；关闭不补算暂停时间；GameScene 在 `PAUSE` 事件清零玩家 body 速度并切回 idle。
- `TerrainGrid` 越界语义：`null`/`-1`、不可走、碰撞、摩擦 1。
- 验收钩子只在 DEV 或精确 `?debug=1` 下暴露 `__GAME__/__RUN_STATE__`，属性只读、不提供修改接口；不得参与游戏逻辑。

## 当前状态（2026-11-20）

- 已提交：检查点 0 `5902965`、数据层 `de4fcca`、占位素材管线 `e1af951`、文档与子路径验收 `fa5d9a2`、真实素材加载 `3303f88`、八向移动/脚位相机/地形碰撞 `71b15d8`。
- step 6 主体与补充均已实现并通过全量验收，待用户确认提交：六快捷格 + 列表背包 + 手动替换 + 武器切换 + 滚轮选格/滚列表；初始 `fire_bottle` + `bowling_ball`，`pistol` + `knife` 调试持有；快捷格初始为空；数量/归属为 P02/P08 工程占位（D17），程序化 UI/暂停口径为 D18，滚轮技术输入为 D19。单测 194 条（14 文件）；build 与三壳 build:subpath 成功；生产 `?debug=0` 不暴露钩子。
- 真实 `cave`/`ocean` 布局与 objects 完整路径表仍等用户/策划提供；audio/fonts 待素材交付后补。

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
- 地形查询：`src/systems/map/TerrainGrid.ts`
- 场景：`src/scenes/{BootScene,GameScene,UIScene}.ts`
