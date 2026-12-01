# 荧光深境 Glowdeep · 第一层完整可玩版本

A pixel-art underground adventure — bring a pistol and fire bottles, and light up a glowing underworld.

Phaser 3.90 + TypeScript strict + Vite 的 2D 像素地下探索冒险。

## 先读这里

- **[正式设计](docs/第一层Demo正式设计.md)**：当前玩法唯一正文（1.1 冻结，1.2–1.6 见其 §14–§18）。
- **[验收追踪](docs/验收追踪.md)**：生成的设计验收用例与状态。
- [配置规范](docs/ASSET_CONFIG_SCHEMA.md) / [素材制作规范](docs/ASSET_GUIDELINES.md) / [当前素材清单说明](docs/素材清单详细描述.md)。

当前为第一层完整可玩版本：探索、轻动作战斗、Boss、道具制作与教学闭环均已接入；1.2 画面/UI、1.3 水体、1.4 黄桃形态、1.5 移动端触控、1.6 桃金史莱姆按对应版本更新。玩法规则以正式设计为准，实现与验收状态以代码、测试和提交记录为准。

## 开发

Node >=20.19，Python 3 仅数据导出需要。

```bash
npm install
npm run dev
```

访问终端给出的 Local 地址（默认 localhost:5173）。标题选择后进入游戏，调试 `?debug=1&seed=5`；生产仅精确 debug=1 暴露内部实例绑定，绑定不可重赋值不等于对象深度只读。

| 命令 | 用途 |
|---|---|
| `npm run typecheck` / `npm test` | 类型检查 / 全量单测 |
| `npm run build` | manifest＋类型检查＋根路径构建 |
| `npm run build:subpath` | manifest＋Vite 子路径构建，默认 /demo/；另跑类型检查 |
| `npm run preview` / `npm run preview:subpath` | 预览最后一次写入 dist 的匹配路径产物 |
| `npm run validate:data` | 配置/引用校验，缺素材 warning |
| `npm run validate:data:strict` / `npm run validate:assets` | 严格素材存在/规格检查，当前缺桃金运行素材会非零 |
| `npm run assets:manifest` | public/assets → 入库 manifest |
| `npm run assets:terrain:fluorescent` | 校验真实瓦片原件、补 terrain 条目、复制 public 并生成 manifest |
| `npm run data:dump` / `npm run data:build` | 导出旧 Excel / 重生成数据；先读迁移注意，不盲目覆盖 |
| `npm run qa:pacing` | 20 seed 路线长度统计，非实玩时间 |

根/子路径构建共用 dist，后构建覆盖前构建。dev/build 自动生成 manifest；test/typecheck 使用现有版本。

## 工程入口

- `src/main.ts` 创建共享 RunState，场景为 Boot/Title/Game/UI。
- `src/game/`：局状态、流程、库存、制作、UI 纯逻辑、节奏统计。
- `src/systems/map/`：配置、生成、连通性、寻路/视线、生态与分块。
- `src/systems/interaction/`：规则选择、计算、覆盖层与世界状态。
- `src/systems/combat/`：伤害、敌人、Boss、状态与导航。
- `src/world/SpriteFactory.ts` / `src/assets/`：实例化、真实加载、内存回退。
- `src/config/` / `scripts/`：设计数据生成、校验、素材转换与构建工具。
- `src/data/`、`tests/fixtures/` 含生成物；源职责见配置规范。

原始荧光瓦片在 `assets/瓦片/`，正式资源在 `public/assets/`。原包 `素材交付_v1/`、缓存 `temp/`、产物 `dist/` 被忽略。旧方案在 `temp/旧方案/` 仅本地留档；项目运行与接手不依赖它们。
