# 给 Qoder 的建议（策划评审）

**评审对象**：`docs/qoder准备去做.md`（仓库内 v5.3）与 Qoder 内部计划 v5.4  
**评审日期**：2026-11-20  
**结论**：方向可以批准，但先补 4 个缺口、并等用户拍板 5 项，再进入数据层。不允许用编造的设计值换取 `validate:data` 变绿。

---

## 0. 本次目录调整（先看这条）

设计文档已从仓库根目录移入 `docs/`，根目录只保留代码、配置、`scripts/`、`tests/`、`public/`、`temp/` 和 `参考图/`。

| 原路径 | 新路径 |
|---|---|
| `设计大纲.md` | `docs/设计大纲.md` |
| `交互系统设计.md` | `docs/交互系统设计.md` |
| `物品列表.md` | `docs/物品列表.md` |
| `物品清单.xlsx` | `docs/物品清单.xlsx` |
| `文档修订记录.md` | `docs/文档修订记录.md` |
| `实施计划审查意见.md` | `docs/实施计划审查意见.md` |
| `ASSET_CONFIG_SCHEMA.md` | `docs/ASSET_CONFIG_SCHEMA.md` |
| `ASSET_GUIDELINES.md` | `docs/ASSET_GUIDELINES.md` |
| `素材清单详细描述.md` | `docs/素材清单详细描述.md` |
| `地下世界冒险游戏_设计大纲审查意见.pdf` | `docs/地下世界冒险游戏_设计大纲审查意见.pdf` |
| `qoder准备去做.md` | `docs/qoder准备去做.md` |

对 Qoder 的硬性要求：

1. **计划文件现在位于 `docs/qoder准备去做.md`**。以后整体覆盖仍写这里，不要写回根目录；内部计划 v5.4 里“仓库根目录 qoder准备去做.md”的表述同步改为 `docs/`。
2. 以后脚本、README、AGENTS 提到设计源时一律写 `docs/物品清单.xlsx`，不要再假设它在根目录。
3. `参考图/` 仍在根目录（`.gitignore` 规则未改），引用路径从 `docs/` 出发要用 `../参考图/...`。
4. `docs/` 内文档互相引用（如“见 `物品列表.md`”）仍按同目录处理，不需要加前缀。
5. 这次只移动文件与修正相对路径，**没有改任何设计内容**。设计文档的“不修改”约束仍然有效。

---

## 1. 做得对、应保留的部分

- **数据层前置**（原 step 3/4 对调）的理由成立：占位纹理管线必须从 `src/data/assets/*.json` 枚举素材，先有数据再写管线避免返工。
- **单一检查点提交 + 先给用户看 diff**：符合用户规则，也能防止再次丢失 `src/data` 等未提交产物。
- **白名单改造**：`MAPPED_FIELD_WHITELIST` 目前 39 条且全仓库零引用，是死代码；改成 46 条 `{ path, source, note? }` 并接进测试，方向正确。
- **不擅自拍板**：`player_death` 完全省略、敌人/Boss/特效先按单帧 `image` 登记、objects 路径挂 `D09`、`repulsion_ball.springable` 冲突降 warning，这些处理都比“替用户决定”好。
- **输入可复现**：用 Python 标准库从入库的 xlsx 生成 `temp/xlsx_dump.json`，且 `npm run build` / `npm test` 不依赖 dump，思路正确。

我对照 `temp/xlsx_dump.json` 复核了以下口径，**均与 xlsx 一致**：

- 道具总表 15 行：13 道具 + 2 武器；certainty 实跑 7 confirmed / 6 suggested / 2 tbd。
- `状态表` 15 行 = 表头 + 14 条；`aiming/locked/loaded` 拆三条后为 16 条，无 `preview`。
- 物理属性 0/1 列与 `capabilities` 的双源关系基本一致，唯一冲突是 `repulsion_ball.springable`。
- `assets/items.json` 的 16 world + 15 icon 数量口径自洽。

---

## 2. 执行前必须补的 4 个缺口

### 2.1 `rules.json` 没有映射契约

xlsx 的 `交互规则` 表有 **30 行 = 表头 + R01–R29 共 29 条规则**。第 9 列确定性分布是：

- 纯“确认”：17 条
- “确认 + 油料补充建议”等含建议：多条的 certainty 应为 `suggested`
- 含“待定 / 待确认”：应为 `tbd`

但 v5.4 只写了“rules 29”，没有像 items 那样给出“xlsx 列 → JSON 字段”的 mapping、certainty 解析、selector/effect 的归一规则。**不补这一节，Qoder 只能自己编 29 条规则逻辑。**

要求：

- 新增一节“交互规则映射”，逐列说明：`规则ID → id`、`规则名 → name`、`事件 → on`、`来源能力或属性 → source`、`目标筛选 → target`、`条件 → conditions`、`结算结果 → effects/design_result`、`边界与去重 → dedup/limits`、`确定性 → certainty`。
- 本轮 `effects` 里的 `calculator_id`、数值参数一律 `tbd` + D/P 引用，只保留 xlsx 原文到 `design_*` 字段，不让实现层解释自然语言。
- 规则 certainty 必须复用道具的同一套关键词规则（建议→suggested，待定/待确认→tbd），并补测试。

### 2.2 `levels/cave.json`、`ocean.json` 没有地图来源

固定主路线是**设计决策**，不能由 Qoder 画。v5.4 让 GameScene 直接读 `levels/cave.json` 画地形，但没说 `rows` 从哪来。

要求：

- 本轮只允许做明确标记的 `cave_test` 占位地图（最小可走空间 + 出生点 + 一个出口），并在差异清单挂 D。
- 真实 `cave.json` / `ocean.json` 的布局由用户/策划提供 rows，或另开“关卡布局”步骤。
- 不把“生成地图”混进数据层，避免为了 `validate:data` 绿而编地形。

### 2.3 验收场景 T01–T31 与交互矩阵没有落点

xlsx 有：

- `验收场景` 31 条（T01–T31），当前全部“未运行”；
- `交互矩阵` 15 行 × 10 列（13 道具 + 2 武器）。

v5.4 完全没提这两张表。要求：

- 本轮生成一张追踪表（可放 `docs/验收追踪.md` 或 `temp/` 后由用户决定是否入库），列 `Txx → 关联 Rxx → 实现状态 → 最后运行时间`，状态初始一律“未运行（设计用例）”。
- **禁止**在未实际运行前把状态改成“通过”。
- 交互矩阵可作为后续“规则覆盖度”检查：每条道具声称关联的 Rxx 必须在 `rules.json` 中存在；本轮至少做引用闭合测试。

### 2.4 rewards / enemies / bosses / objects 同样只有骨架

这四类文件不能只写空 `entries` 让 `validate:data` 变绿。要求按 items 的规格给出：

- `rewards.json`：字段 ← `道具总表` 第 9/10 列 + `字段映射#r18`；只导出已确认条件，价格/数量待定的挂 P02。
- `enemies.json`：行为/数值 ← `待确认项 P17` 等；全部 `certainty: tbd`，行为先用占位策略名，不编具体 AI 参数。
- `bosses.json`：三招已确认，阶段/数值/场地 ← P19，挂 tbd。
- `objects.json`：字段骨架 + 路径 `suggested` + `D09`，不合并 `shell` / `resource_shell`。

---

## 3. 不允许 Qoder 自行决定的设计值

以下内容可以“先放占位”，但必须标 `tbd` 并写入差异清单，不能伪装成设计来源：

- `attack.interval_ms` 的 400/350：P08 只要求“确认射速”，没有给出数值，xlsx 也没有该值。字段来源可挂 `P08`，数值必须写“工程占位”。
- 地图 `rows`、规则 `effects` / `calculator_id`、敌人/Boss 数值、objects 路径、player HP/速度、奖励价格。
- `static_resistance` 统一取 0：属性字典写的是“缺失默认 0 建议”，但示例列是 20。用 0 可以，必须在差异清单说明，别让人误以为采用 20。
- `attack.source_quote` 取 `元素与能力#列7` 原文（pistol `base_damage=8;impulse=30`、knife `base_damage=10;impulse=60`）是对的；武器的中文语义说明仍在 `物理属性` 第 14 列，别在 notes 里丢掉。

---

## 4. 建议用户现在拍板的 5 项

这几项不拍板，数据层一定会写一遍再返工：

1. **`repulsion_ball.springable`**：建议取物理表 `true`，删除 `KNOWN_CONFLICTS` 例外。
2. **“可作抓钩固定端”字段名**：建议新增 `capabilities.grapple_anchor`，与 `grappleable` 对称。
3. **`preview` 状态**：本轮不做，保持 16 个状态、无 preview。
4. **objects 路径表（D09）**：现在给出完整路径，避免一堆 `suggested` 返工。
5. **武器占位**：接受 400/350 射速、Q 切换、刀范围建议值作为 P08 前的工程占位。

---

## 5. 给 Qoder 的执行建议

1. **开写前先整体覆盖 `docs/qoder准备去做.md`**，附“v5.3 → v5.4 变更摘要”，避免内部计划与仓库记录分叉。
2. **把白名单、tsconfig、整数缩放一起放进检查点 0**。三者都是低风险局部改动，先关掉“授权缺口”再动数据层。
3. **diff 分组展示**：即使只做一个提交，也让用户分清“恢复丢失骨架”“修正 tsconfig/缩放”“新增白名单测试”三组，便于验收。
4. **items 数量口径写进差异清单**：world 16 = 12 道具（不含投射器）+ 2 投射器部件 + 2 武器；icon 15 = 13 道具 + 2 武器；`item_launcher` 不得出现 `capabilities.launchable`。
5. **规则 certainty 用关键词规则**，并覆盖“建议补充”“确认；装载键待定”这类混合文本，防止整批被误标 confirmed。
6. **验收计数写死**：`validate:data` 的 warning 数应等于 assets 中 image/sheet 条目数；`--strict-assets` 的 error 数应等于同一数字。否则漏条目也会绿。
7. **`data:build` 输出确定性**：键排序稳定、UTF-8 无 BOM、统一换行，保证 25 个 JSON 的 diff 可审。
8. **dump 防漂移**：`temp/xlsx_dump.json` 是新生成的，`tests/fixtures/designRows.generated.ts` 是已入库快照；加一条一致性校验（行数/关键格/或 hash），防止两边不同步。
9. **占位纹理不落地假 PNG**：按 `frame_count` 逐帧画边框 + 帧号，再 `addSpritesheet`；真图替换测试最后做。
10. **`validate:data` 绿 ≠ 设计完成**：它只证明结构与引用闭合，不证明规则、地图、数值正确。别在报告里写“数据层完成”而不区分“结构完成 / 设计待定”。

---

## 6. 本轮建议的 Definition of Done

- [ ] `docs/qoder准备去做.md` 已整体更新为 v5.4，且路径改为 `docs/`。
- [ ] tsconfig、整数缩放、白名单 + 测试全部落地，三件套（tsc / vitest / build）全绿。
- [ ] 检查点提交已给用户看过 diff 并获批。
- [ ] items / weapons / states / attributes 映射按 v5.4 生成并有测试。
- [ ] rules / levels / rewards / enemies / bosses / objects 只生成骨架，待定项全部挂 `tbd` + P/D，无编造设计值。
- [ ] `validate:data` 0 error；warning 计数与 assets 条目数相等并有记录。
- [ ] `npm run validate:assets` 如实报 0 项、exit 0（无 PNG 阶段）。
- [ ] 验收追踪表已建立，T01–T31 初始状态全部“未运行”。
- [ ] 差异清单记录：目录调整、占位值、D 项、状态通道扩展、缩放实现备注。

---

# 7. Step 10 交互实现评审（属性 / 状态 / 规则）

> 追加日期：2026-11-22。
> 给 Qoder：**先读设计文档和现有数据，再判断本节建议是否合理。本节不是设计文档，不能替代设计源。**
> 如果你认为本节有错误、遗漏或不可实现，请先列出来并说明依据，不要静默照做、不要硬编码、不要自己发明 ID。

## 7.1 你必须先阅读并核对

按顺序读：

1. `docs/交互系统设计.md`：§2 对象模型、§3 属性与公式、§4 事件与顺序、§5 状态、§6 核心交互、§7 规则结构、§8 状态表、§10 模块边界。
2. `docs/物品清单.xlsx` 及其生成物：`src/data/gameplay/{items,objects,terrain}.json`、`src/data/interaction/{attributes,states,rules,globals}.json`。
3. `docs/设计大纲.md`：§三 流程、§六 道具与交互、§七 运行时状态、§十三 阶段计划。
4. `docs/物品列表.md`、`docs/ASSET_CONFIG_SCHEMA.md` §5 地面坐标/碰撞、§7 规则。
5. `src/types/interaction.ts`、`src/config/enums.ts`、`src/config/validate.ts`。

**判断原则**：

- 设计文档和 `物品清单.xlsx` 优先于本节；
- 本节与设计冲突时，按设计文档执行，并把冲突写入 `实现差异清单.md`；
- 本节没有明确规定的设计数值，不得由实现层静默拍板；
- 新增占位项从 **D23** 起编号，先查现有 D 表。

## 7.2 当前属性结构（39 条，已入库）

现有分组：

- `physical`：`mass`、`velocity`、`friction`、`restitution`、`push_resistance`、`static_resistance`、`anchored`、`magnetic_response`、`springable`、`launchable`、`grappleable`、`rotatable`、`heat_carrier`、`heat_retention`
- `source`：`force_strength`、`impulse`、`heat_input`、`cold_input`、`triggered`、`event_id`
- `structural`：`durability`、`impact_threshold`
- `elemental`：`temperature`、`heat_capacity`、`flammability`、`fuel`、`wind_exposure`
- `coating`：`wetness`、`oil_amount`、`water_dose`、`oil_dose`
- `motion`：`height`、`vertical_velocity`
- `derived`：`burn_intensity`、`surface_heat`、`ice_reserve`、`resistance`、`damage_energy_threshold`、`impact_impulse`

Step 10 重点属性与范围：

| 属性 | 语义 | 范围 |
|---|---|---|
| `temperature` | 游戏温标，不是摄氏度；冻结/点燃阈值带迟滞 | -100～100 |
| `heat_capacity` | 每点温度所需热量，必须 >0 | >0 |
| `heat_input` / `cold_input` | 每次 tick 的热/冷剂量 | >=0 |
| `flammability` | 本体可燃性，不等于油膜可燃性 | 0～1 |
| `fuel` | 有限燃料；没有外来源不能无限燃烧 | 0～100 |
| `wetness` | 潮湿，抑制点燃与火势 | 0～100 |
| `oil_amount` | 油量；水不直接删除油 | 0～100 |
| `surface_heat` | 携热对象附着的有限热量 | 0～100 |
| `ice_reserve` | 冰层预算；归零恢复底层水面 | 0～100 |
| `mass` | 动态物体 >0；`anchored` 不用无穷质量 | >0 |
| `friction` | 每秒衰减系数；冰/油降低耗散，不凭空加速 | >=0 |
| `restitution` | 反弹比例 | 0～1 |
| `push_resistance` / `static_resistance` | 起动冲量门槛 / 持续力起动门槛 | >=0 |
| `impact_threshold` | 与 `impact_impulse` 比较，不与能量混用 | >=0 |
| `height` / `vertical_velocity` | 伪高度；逻辑 XY 仍在地面 | px / px/s |
| `water_dose` / `oil_dose` | 一次性输入剂量，不能每 tick 重播整瓶 | 0～100 |

## 7.3 状态、事件、效果与计算器

**16 个状态**：

`burning`(thermal)、`frozen`(thermal)、`slowed`(movement_modifier)、`wet`(coating)、`oiled`(coating)、`heat_attached`(payload)、`airborne`(motion)、`armed`(lifecycle)、`resting_pending`(lifecycle)、`triggered`(lifecycle)、`scalded`(feedback)、`broken`(lifecycle)、`aiming`(device)、`locked`(device)、`loaded`(device)、`transformed`(form)。

**20 个事件**（`RULE_EVENTS`）：

`use`、`projectile_hit`、`melee_hit`、`collision`、`force_applied`、`entered_area`、`area_tick`、`element_tick`、`state_changed`、`landed`、`timer_expired`、`range_end`、`contact_tick`、`near_center`、`payload_release`、`tether_tick`、`load`、`fire`、`enemy_death`、`consume`。

Step 10 主要使用：

- `projectile_hit` / `range_end`：瓶子破碎释放载荷；
- `element_tick`：温度、燃料、冰层收支；
- `contact` / `collision`：球撞弹簧、碰撞冲击；
- `landed`：伪高度归零；
- `state_changed`：燃烧/冻结/解除；
- `use`：右键使用当前快捷道具。

**效果类型**（`EffectType`）：

`damage`、`apply_status`、`change_state`、`change_attribute`、`apply_impulse`、`spawn_area`、`activate`、`destroy`、`launch`、`extinguish`、`consume_water_and_heat`、`tbd`。

**Step 10 可用计算器**（`CALCULATOR_IDS`）：

- 火：`payload_budget`、`ignite_check`、`net_heat_budget`
- 冰：`payload_budget`、`freeze_budget`、`ice_form_budget`、`melt_budget`、`net_heat_budget`、`slow_factor`（可选）
- 球/弹簧：`effective_impulse`、`collision_damage`、`spring_launch`、`landing_impulse`、`friction_multiplier`（可选）

**区域**（`AREA_IDS`）：`flame`、`steam`、`cold_zone`、`oil_slick`、`water_puddle`、`blast`、`wind_burst`、`repulsion`。

不要新增计算器/区域/效果枚举值；必须使用 `src/config/enums.ts` 白名单。确实需要扩展时，先报告并登记差异清单。

## 7.4 数据缺口（必须先报告，不要硬编码绕过）

| 缺口 | 现状 | 风险 |
|---|---|---|
| `rules.json` 结构化效果 | 29 条 `effects/dedup/selectors/limits` 全 tbd | 规则不可执行 |
| 火/冰瓶 payload | 只有 `notes` / `design_state_payload` 散文，没有结构化热量/冷量/半径 | 没有可靠输入 |
| `flammable_vine` 可燃性 | 标签是 `flammable`，但 `elemental.flammability = 0` | 属性上不能点燃 |
| `globals.json` | 0 条 | 缺元素 tick/上限/预算 |
| `cave_test` 环境 | 只有 ground/wall | 没有水、植物、弹簧、球 |
| 冰面覆盖 | 没有 `ice` 地形/覆盖定义 | 冻结后 walkable/friction 无法表达 |
| 状态解除 | states 没有 `normal`/`charred` | 燃烧/冻结结束后如何回正常需明确 |
| `D16` | `deep_water.collides=false`，但当前阻挡用 `!isWalkable` | 水系步骤需确认碰撞口径 |
| `GameScene` 当前只有敌人/训练靶 | 没有通用交互物实例 | 不能直接验证火/冰/球 |

处理要求：

- 不手工改 `src/data/**`；改 `src/config/buildFromDesign.ts` 或生成脚本，并补校验；
- 新增字段/状态/计算器前先报告，不静默扩展 schema；
- 占位值集中登记 D23/P11/P12/P17，不伪装成设计定案；
- `states.json` 没有 `normal`/`charred`，不要自己造 ID；先提出“移除状态”或等价语义方案并等确认。

## 7.5 三核心交互映射

### A. 火烧植物

**链路**：右键使用火瓶 → 投掷（`use.mode=throw`，速度 220 / 射程 160）→ `projectile_hit` / `range_end` → R01 碎瓶释放载荷 → R02 点燃 → `burning`。

**数据来源**：

- `fire_bottle`：tags `bottle/fragile/heat_source`，`heat=70; fuel=40; radius=32px`，火 4s、最多 6 格（notes/建议值）。
- `flammable_vine`：tags `plant/flammable`；`flammability` 需非 0 占位，`fuel` 需有限值；挂 P11/P12/D23。

**属性/状态**：`heat_input`、`temperature`、`heat_capacity`、`flammability`、`fuel`、`wetness`；`burning`、`wet`。

**规则/计算器**：R01、R02、R04；`payload_budget`、`ignite_check`、`net_heat_budget`。

**不允许**：用 `item_id === 'fire_bottle'` 直接烧植物；必须走标签/属性/规则。

### B. 冰冻水面 / 火融冰

**链路**：右键冰瓶 → 投掷 → R01 释放冷量 → R06 冻结水面 → `frozen` + `ice_reserve`；火/热触发 R07 融冰 → 恢复底层水面与 walkable。

**数据来源**：

- `ice_bottle`：tags `bottle/cold_source/fragile`，`cold=80; radius=48px`；敌人冻结 2s、地形冻结 20s 为建议。
- `terrain`：`deep_water` 不可走/可游泳、`shallow_water` 可走/可游泳；冻结后的 overlay 需定义，不能只换贴图。
- `D16`：深水 `collides=false` 与当前阻挡口径冲突，需先报告。

**属性/状态**：`cold_input`、`temperature`、`heat_capacity`、`ice_reserve`、`wetness`；`frozen`、`wet`。

**规则/计算器**：R01、R03（可选）、R06、R07；`payload_budget`、`freeze_budget`、`ice_form_budget`、`melt_budget`、`net_heat_budget`。

**不允许**：只改贴图不改 walkable/friction；把冰层做成永久地形；用硬编码 tile 坐标判断。

### C. 球撞弹簧

**链路**：右键或交互使用保龄球 → 球获得速度/滚动 → 接触弹簧 → R19 `spring_launch` → `airborne` + `height/vertical_velocity` → `landed` → R20。

**数据来源**：

- `bowling_ball`：mass 4、friction 0.8、restitution 0.8、speed 200、range 240、最大速度 420、停止阈值 6、冰面摩擦乘 0.15、`springable`、heat_capacity 3、heat_retention 0.8、surface_heat<=100。
- `spring`：tags `mechanism/spring`，`component_id=spring_launcher`，`anchored=true`，碰撞 32×16；弹射力度/高度参数当前缺失，需占位。

**属性/状态**：`mass`、`friction`、`restitution`、`push_resistance`、`static_resistance`、`impact_threshold`、`height`、`vertical_velocity`；`airborne`。

**规则/计算器**：R11、R19、R20；`effective_impulse`、`collision_damage`、`spring_launch`、`landing_impulse`。

**不允许**：把画面 Y 当跳跃高度；每帧手动积分两次位置；弹簧无限重触发。

## 7.6 实现边界

- 交互逻辑不依赖 Phaser；用纯逻辑模块 + 规则/计算器注册表。
- 运行时实例状态单独维护，不回写 `src/data/**`。
- 元素 tick 用累积器（设计建议 100ms），运动步长与帧率分离。
- 禁止 `eval`；效果/计算器只用白名单。
- 所有对象/道具用 tags/capabilities/attributes 选择，不按 ID 写特例。
- 新场景道具只放 `cave_test` 调试；不写入正式 `levels/cave.json`。
- 不改设计文档、不加 PNG、不带 `temp/`、`dist/`。
- 不改 `src/data/**` 手工值；需要新字段/新效果时先报告并更新生成器/类型/校验。

## 7.7 Qoder 必须先回答的问题

在写代码前或随实现一起给一份短报告：

1. 本节映射是否与 `交互系统设计.md` / `物品清单.xlsx` 一致？哪些地方你认为不合理？
2. R01/R02/R03/R04/R06/R07/R11/R19/R20 里，哪些字段/效果/计算器现有结构支持不了？
3. `normal`/`charred` 状态解除、冰面 overlay、payload 字段、`globals` 缺失，建议怎么补？
4. 哪些值来自设计表，哪些必须是工程占位？分别挂哪个 P/D？
5. 你是否发现需要新增状态/计算器/效果？如果有，先列出来，不要直接改 schema。
6. 如果认为本节方案会导致返工或违背设计，请直接指出并提出替代方案。

## 7.8 Step 10 验收

- 火烧植物、冰冻水面/火融冰、球撞弹簧三条链路在浏览器中实际可完成。
- 不按道具 ID 硬编码；规则/属性/计算器有单测。
- 背包/武器/HP/死亡重开不回归。
- `tsc` / `vitest` / `build` / 一次浏览器冒烟通过。
- `validate:data` 0 error / 100 warning；`validate:assets` 无 PNG exit 0。
- 临时占位全部登记 D23；不改设计文档、不加 PNG。

---

# 8. 交互系统连续执行授权（2026-11-23）

> **用户授权**：在不违反设计源的前提下，Qoder 可以连续完成交互系统，不必逐道具、逐规则等待确认。
> **但前提是“只做自己完全理解的系统”**：不确定就问，不要猜、不要硬编码、不要把占位行为当作完成。
> 本授权**只覆盖交互系统**；Boss、第一层正式关卡/教学/补给/遭遇、第二层、真实素材/音效仍不在本轮范围。

## 8.1 基本原则

1. **先理解，再实现**。对每一条规则/道具/状态，必须能回答：
   - 设计文档或 `物品清单.xlsx` 是否明确？
   - 现有 `attributes / states / rules / EffectType / CALCULATOR_IDS / AREA_IDS` 是否支持？
   - 是否需要新增字段/效果/状态/计算器？
   - 验收场景能否复现？
2. **不理解就停**。不要用“看起来差不多”的占位行为冒充实现；把问题列出来问用户。
3. **未阻塞的部分继续做**。遇到一个不确定项，不要整批停下；把它加入问题清单，继续做其他已理解的道具/规则。
4. **不按 `itemId` 分支**。只能用 tags/capabilities/attributes/states/events/selectors/calculators/effects 选择。
5. **不改设计文档**；不手改 `src/data/**`；所有偏差只写 `实现差异清单.md`，新增占位从 **D24** 起。
6. **`rules.json` 是最终运行时来源**。10a 的 runtime recipe 只能是过渡；10b 后不能长期保留第二套规则。
7. **每完成一个里程碑先报告**，提交仍由用户确认；不要连续自动提交。

## 8.2 已预批的决定

以下 4 项已由用户预批，遇到时直接用，不要重复问：

1. **允许新增 `release_payload` 效果类型**
   - 用于 R01 按载荷动态生成区域/半径；
   - 不把 R01 拆成火/冰/水/风多条；
   - 使用 `payload_budget`，登记 **D24**。
2. **允许 `RuleSelector` 增加 `not_states`**
   - 用于“未处于 burning/frozen”等条件；
   - **不新增** `normal`/`charred` 状态 ID，`states.json` 仍 16 条；
   - `normal` 是“无热状态”的派生语义，`charred` 是材料耗尽标记；
   - 登记 D24。
3. **未定数值继续用工程占位**
   - 挂 D24 + P11/P12/P17，不当作设计定案；
   - 不手改 JSON；只改生成器/类型/校验/测试；
   - 必须集中登记，不能散落在 GameScene。
4. **10b 必须修掉 10a 的三个缺口**
   - R20 `rolling_landing_impulse` 真正接入落地流程，不能只登记不使用；
   - 球撞弹簧保留合理水平运动，不能原地上下弹再反向；
   - 火瓶 `fuel` 必须参与燃烧/传播，或明确登记为未使用。

除上述 4 项外，新增 effect/calculator/area/state 仍必须先问。

## 8.3 “交互系统完成”的范围

本轮允许连续做：

1. **10b 规则映射**
   - 把 5 条 runtime recipe 映射回 `rules.json`；
   - 补动态载荷效果/schema；
   - 让 `rules.json` 成为运行时来源，remove/retire 临时 recipe 的运行时地位；
   - `rules.json` 不能再只是 tbd 骨架。
2. **全部 12 道具 + 2 武器**的交互侧：
   - 5 瓶子：火/冰/风/油/水；
   - 炸弹、磁铁、弹簧蘑菇、保龄球、抓钩、斥力球、投射器；
   - 手枪/刀已有基础攻击，补齐与交互事件的连接；
   - 黄桃：形态/攻击覆盖的交互侧。
3. **使用方式**：`throw / place / attract / tether / consume`。
4. **环境与状态**：燃烧、冻结、潮湿、油、风、蒸汽、携热、表面覆盖、冲量/碰撞、落地、限速/限幅/去重、元素 tick。
5. **对象/道具/地形**：使用 tags/capabilities/attributes/states；不按 ID。
6. **测试与验收**：每个可理解的道具/规则至少一条纯逻辑测试 + 一条浏览器验收或明确说明为什么无法验收。

不在本轮范围：

- Boss、第一层正式地图/教学/补给/遭遇；
- 第二层海洋；
- 真实 PNG/音频；
- 完整流体/绳索/3D 物理；
- 浏览器续玩档、联机、第三层。

## 8.4 建议执行顺序（仅内部参考；最终按第 9 节一次性执行，不作为分批验收）

1. 先提交 10a：`feat: 属性交互沙盒三条链`。
2. **10b**：规则/schema、R20/弹簧/燃料缺口、runtime recipe 收回 `rules.json`。
3. **批次 A**：火/冰/水/风/油/蒸汽 + 表面覆盖 + 携热。
4. **批次 B**：炸弹/弹簧/球/磁铁/斥力/抓钩/投射器。
5. **批次 C**：黄桃形态、剩余状态、剩余联动。
6. 最后统一回归：背包/武器/HP/死亡重开、三条核心链、`rules.json` 运行时、`tsc`/`vitest`/`build`/浏览器。

每个批次可以连续做，不必逐道具等确认；但每批次结束要报告。

## 8.5 什么时候必须停下来问

出现以下任一情况，把问题集中写出来，不要猜：

- 设计文档 / `物品清单.xlsx` / 现有 schema 互相冲突；
- 某个行为、数值、持续时间、范围、抗性、掉落没有出处，且不能用已批准的占位方式处理；
- 需要新增预批之外的 effect/calculator/area/state/字段；
- `rules.json` 无法表达某条设计语义；
- 需要真实关卡地图、素材或音频才能继续；
- 道具使用方式、友伤、敌人/玩家是否受影响等设计问题没有定案；
- 你不确定某条实现是否会被 10b/正式系统完全推翻。

询问格式固定：

```text
【阻塞项】...
【相关文档/数据】...
【为什么现在不能确定】...
【可选方案 A/B/C + 后果】...
【我的建议】...
【可以继续做的未阻塞部分】...
```

不要因为一个阻塞项停下整个交互系统；继续做其他已理解内容。

## 8.6 交付与验收

- 10b 完成：发 diff + `rules.json` 运行时结果 + 10a 三项缺口修复结果。
- 交互系统完成：发完整 diff + 全量测试 + 浏览器验收 + 未解决/占位清单。
- 不得声称“交互系统完成”而仍有未登记的 tbd/未实现项。
- 不改受保护设计文档、不手改 `src/data/**`、不加 PNG、不带 `temp/`、`dist/`。
- 提交仍由用户确认；未经确认不得自动连续提交。

---

# 9. 交互系统一次性完成授权（最终指令，2026-11-23）

> **本节覆盖第 8 节中的“10b 单独交付 / 批次 A/B/C / 逐批验收”安排。**
> 第 8 节的理解门槛、预批决定、停问原则仍然有效。
> 目标不再是“做完 10b”，而是：**把整个交互系统一次做完，直到遇到真正不理解的地方才询问。**

## 9.1 当前基线

- step 10a 已提交：`a8a44f1 feat: 属性交互沙盒三条链`。
- step 10b 已实现但未提交：R01/R02/R19/R20、ruleEngine、`release_payload`、`not_states`、D24。
- 当前只有：火 / 冰 / 球弹簧三条链；4/29 条规则；只有 `throw` 一种使用方式。
- **10b 不是终点，也不再单独作为一次验收。** 它只是交互系统中的一个中间产物。

## 9.2 本轮“交互系统完成”的范围

**必须做：**

1. **全部 29 条规则中有设计依据的部分**：
   - 不要求 29 条都无脑填；能理解、能测试的必须做；
   - 不理解或设计缺失的，列入问题清单，不编造。
2. **全部 12 道具 + 2 武器 + 黄桃的交互侧**：
   - 5 瓶子：火、冰、风、油、水；
   - 炸弹、磁铁、弹簧蘑菇、保龄球、抓钩、斥力球、投射器；
   - 手枪/刀与交互事件的连接；
   - 黄桃形态/攻击覆盖的交互侧。
3. **5 种使用方式**：`throw / place / attract / tether / consume`。
4. **状态与表现**：燃烧、冻结、潮湿、油、携热、空中、武装/待触发/触发、烫伤、破碎、投射器 device 状态、变身。
5. **环境与物理**：火/冰/水/油/风/蒸汽、表面覆盖、摩擦、冲量/碰撞、落地、限速/限幅、去重、元素 tick。
6. **数据/规则**：`rules.json` 成为运行时唯一规则来源；删除临时 runtime recipe；生成器、类型、校验、测试同步。
7. **验收**：每个可理解项有纯逻辑测试；完整交互有浏览器验收；沙盒可调试验证。

**不做：**

- Boss 本体、第一层正式关卡/教学/补给/遭遇、第二层；
- 真实地图、真实 PNG/音频；
- 完整流体/绳索/3D 物理、浏览器续玩档、联机、第三层。

## 9.3 你必须先做的覆盖审计（一次完成，不写代码）

在改代码前，先给出一张覆盖矩阵：

```text
规则 29 条 × 道具/武器 15 个 × 使用方式 5 种 × 状态 16 个
```

每项标记：

- **可做**：设计文档/xlsx/schema 能完整解释，且有可复现验收；
- **占位可做**：有设计方向但数值未定，可用 D24/P11/P12/P17 工程占位；
- **阻塞**：设计冲突、缺关键行为、需预批外的新 schema、缺地图/素材。

同时列出：

- 哪些 10a/10b 已有实现可以复用；
- 哪些现有实现会被正式交互推翻、需要在本轮重构；
- 哪些规则/道具只能做一半，为什么；
- 所有需要用户回答的问题。

**这一步不是分批验收，只是实现前的自检。** 审计后直接继续实现可做项。

## 9.4 实现要求

1. **只做自己完全理解的系统**
   - 能解释输入、状态变化、结算、边界、测试；
   - 不能解释的不要写“差不多”的占位行为，列入阻塞问题。
2. **不按 itemId 分支**
   - 只能使用 tags/capabilities/attributes/states/events/selectors/calculators/effects。
3. **`rules.json` 是唯一运行时规则源**
   - 不得恢复 `runtimeRecipes.ts` 或第二套规则逻辑；
   - 未映射的规则继续 `tbd`，但不能把临时逻辑留在运行时。
4. **数据结构**
   - 已预批：`release_payload`、`RuleSelector.not_states`、可选 `payload` / `component_params`；
   - 新增其它 effect/calculator/area/state 必须先问。
5. **设计值**
   - xlsx/设计文档有建议值的，按建议值并标 certainty/占位；
   - 没有出处的，用 D24/P11/P12/P17 工程占位；
   - 不手改 `src/data/**`，只改生成器/类型/校验/测试。
6. **状态口径**
   - `normal` 是派生语义，不新增状态 ID；
   - `charred` 是运行时耗尽标记，不写入 `states.json`；
   - `states.json` 仍 16 条。
7. **表面与物理**
   - 冰覆盖用运行时 `SurfaceGrid/IceOverlay`，不改静态地形；
   - 伪高度不把屏幕 Y 当跳跃高度；
   - 冲量/碰撞/落地/限幅/去重必须一致、可测试。
8. **10a/10b 已发现缺口**
   - R20 落地冲量必须继续走 `rules.json`；
   - 弹簧保留水平运动，不能原地上下弹或反向；
   - 火瓶 `fuel` 要么参与燃烧/蔓延，要么继续明确登记未使用；
   - 其它已登记 D24 的限制必须逐项处理或保留说明。

## 9.5 执行方式（一次性）

1. 先读设计文档、xlsx、现有 data/types/validate/tests。
2. 完成 9.3 覆盖审计，集中列出阻塞问题。
3. **不停下来等逐项确认**；继续实现所有“可做 / 占位可做”项。
4. 遇到阻塞项：
   - 加入问题清单；
   - 继续做其他未阻塞项；
   - 不要因为一个问题停掉整个交互系统。
5. 全部可做项完成后：
   - 跑全量测试、build、浏览器验收；
   - 修回归；
   - 输出最终覆盖矩阵。
6. 最后一次性发：完整 diff、测试结果、覆盖矩阵、未解决/占位清单。
7. **提交仍由用户确认**；不自动连续提交。

## 9.6 什么时候必须停下来问

- 设计文档 / xlsx / schema 冲突；
- 某个行为、数值、范围、持续时间、抗性、掉落没有出处；
- 需要预批之外的 effect/calculator/area/state/字段；
- `rules.json` 无法表达某条设计语义；
- 需要正式关卡/敌人/Boss/素材/音频才能继续；
- 你不确定当前实现是否会被正式系统完全推翻；
- 你无法向用户清楚解释某条交互的输入/状态/结算/边界。

询问格式：

```text
【阻塞项】...
【相关文档/数据】...
【为什么现在不能确定】...
【可选方案 A/B/C + 后果】...
【我的建议】...
【可以继续做的未阻塞部分】...
```

## 9.7 最终 Definition of Done

- 覆盖矩阵中所有“可做 / 占位可做”项已实现并有测试；
- `rules.json` 是运行时唯一规则源，临时 recipe 已删除；
- 12 道具 + 2 武器 + 黄桃的交互侧已覆盖，或明确列为阻塞；
- 5 种使用方式、16 状态中与交互有关的部分已覆盖；
- 火/冰/水/油/风/蒸汽/携热/冲量/落地/表面覆盖可实际验收；
- 全量 `tsc` / `vitest` / `build` / 浏览器验收通过；
- 所有工程占位登记 D24+，不伪装成设计定案；
- 未解决项集中列出，不声称“交互系统完成”而仍有未登记项；
- 不改受保护设计文档、不手改 `src/data/**`、不加 PNG、不带 `temp/`、`dist/`。
