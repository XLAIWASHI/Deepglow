# 素材与玩法配置契约

**整理版 1.0 / 2026-11-26**。本文件约束工程数据，不定义玩法。玩法只看 [正式设计](第一层Demo正式设计.md)。以下明确区分当前 schema 与待迁移目标。

## 1. 来源和生成所有权

| 输入/产物 | 职责与写入入口 |
|---|---|
| `docs/物品清单.xlsx` | 旧设计编辑输入，当前含过期玩法，迁移前不得当作最新规则 |
| `scripts/export-xlsx-dump.py` | 标准库只读导出到 temp/xlsx_dump.json |
| `src/config/buildFromDesign.ts` | 结构化映射与显式运行规则 specs；禁止 eval 自然语言 |
| `scripts/run-pipeline.ts`＋`scripts/build/xlsx-to-data.ts` | 导出并写 gameplay/interaction/levels 等；构造 25 JSON，九份交付 assets 跳过写盘，实际写 16 JSON |
| `scripts/convert-asset-delivery.ts` | 从本地原包生成 assets；当前依赖 gitignored 原包，完整重建尚不独立 |
| `scripts/build-fluorescent-terrain.mjs` | 从入库真实瓦片补 terrain 条目并复制到 public |
| `scripts/export-asset-manifest.ts` | public/assets → src/assets/publicAssets.generated.json |
| `scripts/export-design-snapshot.ts` | 独立生成三张设计表快照，尚未纳入统一防漂移闭环 |
| `docs/验收追踪.md`、生成 fixtures | 旧 Excel 导出的用例/快照，不手改，不等于当前执行结果 |

当前 assets 共 11 组：player/enemies/bosses/items/objects/terrain/effects/audio/fonts/backgrounds/ui；gameplay 9 组，interaction 4 组（含 globals），levels 3 组。这是现有管线结构，迁移时同步所有清单/校验/测试，不为维持计数保留废弃功能。

**所有生成物不手工改。** 将 Excel/显式结构化输入、生成器、类型、校验、快照、运行消费与验收一起迁移。素材转换后须再补荧光条目；不能让重生成退回旧方案。

## 2. 编码、路径和引用

- JSON：UTF-8 无 BOM，双引号，无表达式/注释/NaN/Infinity；稳定键序、LF、末尾换行。
- 集合使用 `schema_version`＋`entries`，各命名空间 ID 唯一。字段、ID、标签、规则名 snake_case；TS 可用 camelCase。
- 不重复保存实例当前 HP/速度/位置到静态定义。`certainty` 表示设计确认度，不等于实现度；`tbd_refs` 的旧 P/D 是历史出处，不具有当前决策优先级。
- 真实文件位于 public/assets；JSON path 相对 public，无前导 /、无 public/、无反斜杠/.. /绝对路径/外部 URL。
- `asset_id` 是资源键，**不是文件名**。URL 只由 assets JSON path＋Vite BASE_URL 生成。
- 长度/高度 px，速度 px/s，加速度 px/s²；配置时间 `_ms`；角度 `_rad`；格数 `_tiles`。逻辑热量/质量/冲量不宣称现实物理单位。

## 3. 资源字段

- image：id/kind/path/frame_size/anchor。
- spritesheet：上述＋sheet.frame_count/margin_px/spacing_px；按行优先编号，实际尺寸可整除、帧不越界。
- 静态变体 sheet 可以没有 animations；运行消费必须可选读取。动画带 id/frames/frame_rate/repeat，键由 `animationKeyFor(assetId, animationId)` 生成，不做全局索引猜测。
- audio 使用 paths 数组；当前加载计划选 manifest 中首个存在格式。font 使用 path/family，当前字体用系统字；正式字体导入另做真实加载验证。
- anchor 来自实际素材清单；不得由 gameplay 复制另一份素材帧尺寸。逻辑碰撞来自 gameplay，不能由图像色彩/命名推断。
- 当前 converter 对部分 image 仍复制旧 collision 扩展，应在管线迁移中去除重复所有权，不直接手改生成 JSON。

## 4. 地面坐标与碰撞

- 世界 x 右、y 下；角色逻辑位置为脚点，道具为地面中心；显示 y-height，影子和 XY body 在地面。
- rect 碰撞用 width/height/center_offset_x/y，circle 用 radius 和相同中心偏移。
- 未缩放 Arcade rect offset：`left=ax*frameWidth+centerOffsetX-bodyWidth/2`，`top=ay*frameHeight+centerOffsetY-bodyHeight/2`。缩放适配只做一次，不能精灵/body 重复缩放。
- 玩家 32×32 显示，12×12 脚部碰撞是现有工程起点；地图与安全落点按真实 body 检查。
- Arcade 仅积分 XY 一次；自定义冲量只更新速度，伪高度不写物理 y。

## 5. 玩法定义与实例

- items：身份、世界/icon asset、使用模式、库存消耗/保留、tags/capabilities、物理/元素初值和 payload。
- weapons：基础伤害、机械冲量、冷却、近战范围/远程投射参数，独立库存；本版不做弹药。
- enemies/bosses：stats、body、行为配置、抗性、drop；攻击形状/窗口须实际消费。
- objects：材质、能力、body、机关参数；实例使用唯一 instance_id。当前 InteractionWorld 部分仍使用 definition_id 代实例 ID，需按问题清单修正，不能让同定义共享状态或事件去重。
- terrain：基础通行、碰撞和摩擦；运行 overlay 保留底层身份。正式图全浅水；深水规则留沙盒回归。
- rewards/forms：与正式设计同步，旧 supply_exchange 与黄桃攻击变化文本待迁移；点数、配方、回血和默认库存须有明确单一参数所有者。
- 正式地图由 mapConfig＋运行期 seed 生成，不手写到 src/data；教学独立定义完成条件，cave_test 不替代教学。
- 所有权在库存/运动/机关发射/捕获/回收之间转移同一物品，禁止复制或失败扣费。

## 6. 规则契约与迁移要求

- 选择器使用 tags、capabilities、属性、状态和事件；不按道具 ID 两两分支。
- 当前 RuleSelector 有 all/any/none_tags、all_capabilities、states(channel/is)、not_states、attributes(path/op/value)；缺数值不匹配，能力缺省 false。
- **当前单通道单字符串无法表达 wet/oiled 共存**；迁移需设计集合或独立数值派生状态，同步类型/选择器/生成器/校验和快照，不能只修一处。
- effect/calculator 为受控注册名，不允许 eval。事件有唯一 event/root/source/target/owner 信息，先锁定触发再排队连锁。
- dedup/interval/limits/priority 必须真正执行；不支持的字段明确拒绝或标未实现，不能通过校验后被静默忽略。
- 全部世界到期/冷却使用统一模拟时间，固定 tick/步长；UI/R 用真实时间。
- 对有限热水油燃料进行原子预算分配。源/目标实例、事件去重、墙体遮挡与速度/伤害/传播上限须一起验证。

## 7. 验证

- 校验 ID、引用、枚举、计算器、字段范围、正质量/热容量、配置形状、地图尺寸/落位。
- manifest 校验文件集；图片尺寸/切片检查不能证明 alpha 像素真实透明、视觉正确或文件完整解码。当前 validate-assets 只读 PNG 元信息，不能声称识别所有伪透明。
- 普通 validate:data 缺素材 warning；strict/validate-assets 缺素材返回非零，开发例外逐项记录，最终报告不改写退出码。
- 新规则验收不得继续用过期跨层/补给/投射器手动装载测试作为通过证据。
