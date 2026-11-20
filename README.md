# 地下世界 2D 像素探索冒险

Phaser 3.90.0 + TypeScript（strict）+ Vite 7 的 2D 像素探索游戏。
逻辑分辨率固定 `1024×576`，16px 网格；`Scale.NONE + setZoom` 做整数/分数缩放。

## 当前进度（2026-11-20）

- 检查点 0、数据层 25 JSON、占位素材管线、文档与子路径验收、真实素材加载入口均已提交。
- step 5 已实现 WASD 八向移动、Arcade 地形碰撞、脚点相机跟随、idle/run 动画；全量实测通过，待用户确认后提交。
- 当前场景：`cave_test` 64×36 占位洞穴 + 玩家移动；无攻击/道具/交互/敌人/UI 交互/音效。
- 未交付真实 PNG 时，100 条视觉素材仍为**内存占位纹理**，零素材请求；玩家 7 张 sheet 注册 12 条动画。
- 被 assets JSON 引用的真实文件放入 `public/assets` 并执行 `npm run assets:manifest` 后会优先加载；缺失或加载失败自动回退占位。
- 验收脚本可读 `scene.playerFoot` / `scene.playerVelocity` / `scene.playerAnimation`，均每帧刷新覆盖。
- `UIScene` 仍是桩，只在右上角显示画布尺寸与 `schema_version`。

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
src/game          缩放、RunState、全局配置
src/scenes       BootScene / GameScene（移动与碰撞接线）/ UIScene（桩）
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

## 下一步

1. step 5 结果经用户确认后做唯一提交：`feat: 八向移动、脚位相机与地形碰撞`。
2. 真实 `cave` / `ocean` 布局与 objects 完整路径表仍等用户/策划提供。
3. audio/fonts 真实加载在对应素材交付后补。
