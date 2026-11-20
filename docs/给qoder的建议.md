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
