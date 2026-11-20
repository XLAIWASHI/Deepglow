# ASSET_CONFIG_SCHEMA.md — 素材与玩法 JSON 配置规范

**版本：V2.0（统一目录、属性及规则契约）**  
目标：Phaser 3 + TypeScript + Vite。本文定义未来工程配置，不表示当前已有这些 JSON 或代码。

## 1. 职责、目录与单一来源

统一使用《设计大纲》工程目录：

```text
src/data/
├── assets/{player,enemies,bosses,items,objects,terrain,effects,audio,fonts}.json
├── gameplay/{player,items,weapons,enemies,bosses,objects,terrain,forms,rewards}.json
├── interaction/{attributes,states,rules}.json
└── levels/{cave,ocean,map_config}.json
```

- `assets/`：文件路径、纹理类型、单帧尺寸、显示锚点、动画和图集切片；不定义生命、碰撞体、质量或伤害。
- `gameplay/`：身份、`asset_id`、逻辑碰撞体、使用方式、属性默认值、能力、抗性、敌人行为/武器/奖励参数。
- `interaction/`：属性声明、分通道状态、通用事件/能力规则、受控计算器及共享参数。
- `levels/`：固定主线数据、白名单随机点、入口、Boss/目标、地图状态初值。不在 `world/levels/` 重复存一份配置。
- `src/world/`：加载与运行时世界实例；`src/systems/`：行为与计算；`src/types/`：契约类型。

`物品清单.xlsx` 是设计编辑源；经审核导出/录入上述 JSON 后，运行时只读 JSON。导出必须校验，不能将自然语言矩阵自动当可执行脚本。一次参数修改同时更新 Excel 的说明/建议状态与运行配置，不维护两份互相冲突的运行值。

数据层最少包含 `gameplay/player.json`、`items.json`、`weapons.json`、`enemies.json`、`bosses.json`、`objects.json`、`terrain.json`；本轮 UI 由 Phaser Graphics 程序绘制，暂不建 `assets/ui.json`。实现期如新增 `interaction/globals.json` 或 `certainty`/`tbd_refs` 字段，必须在 `实现差异清单.md` 登记。

## 2. 通用编码、名称与单位

- JSON UTF-8，双引号，无注释/尾逗号；禁止 NaN、Infinity、表达式及函数。
- **JSON 字段、ID、标签、事件、效果、计算器 ID 统一 `snake_case`**；TypeScript 成员可用 camelCase，由加载适配器单次转换。文档和 Excel 的参数键使用 snake_case。
- 集合文件统一 `schema_version` + `entries` 数组；对象本身拥有 `id`，不再在外层重复维护一份同义字典键。
- ID 在各自命名空间唯一：asset、item、weapon、entity、rule、state、level 可分别使用同名 ID，但跨文件引用必须用 `asset_id`/`item_id`/`rule_id` 等明确类型。
- 布尔能力放 `capabilities`，不要把数值属性同时复制为标签。`tags` 仅作材料/类别筛选；`capabilities` 表示是否有该行为。
- 长度/碰撞/高度为 px，速度 px/s，加速度 px/s²；时间字段统一 `_ms`，模拟内部换算一次为秒；角度统一弧度 `_rad`，网格数量字段 `_tiles`。质量、冲量、力、热量使用游戏单位，必须在属性字典声明，不称现实物理单位。
- `null` 只允许 schema 明确声明的未定设计字段；发布配置关键字段不能用 null 或中文“待确认”蒙混通过。

## 3. 资源路径与基地址

素材真实位置统一 `public/assets/`，相对路径如 `assets/items/world/fire_bottle.png`，**不带前导 `/` 或 `public/`**，使用正斜杠。

```ts
function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path}`;
}
```

配置路径禁止 `..`、反斜杠、本机绝对路径和任意外部 URL。Vite 的 base 根据部署地址设置，根域与子路径都用同一加载器；不得在部分场景硬编码 `/assets/` 绕过 base。公开托管方式在第 1 天以最小构建验证。

### 3.1 asset_id 与 path

`asset_id` 是纹理/动画键，不是文件名。路径以 assets JSON 的 `path` 为准：

- `fire_bottle_world` → `assets/items/world/fire_bottle.png`
- `fire_bottle_icon` → `assets/items/icons/fire_bottle.png`
- `player_idle` → `assets/characters/player/player_idle.png`

不要用 `asset_id + '.png'` 拼路径；文件可按功能命名，asset_id 只用于引用和加载键。

## 4. 素材清单格式

静态图片：

```json
{
  "schema_version": 2,
  "entries": [
    {
      "id": "fire_bottle_world",
      "kind": "image",
      "path": "assets/items/world/fire_bottle.png",
      "frame_size": { "width": 16, "height": 16 },
      "anchor": { "x": 0.5, "y": 0.5 }
    },
    {
      "id": "fire_bottle_icon",
      "kind": "image",
      "path": "assets/items/icons/fire_bottle.png",
      "frame_size": { "width": 32, "height": 32 },
      "anchor": { "x": 0.5, "y": 0.5 }
    }
  ]
}
```

规则尺寸 Sprite Sheet：

```json
{
  "schema_version": 2,
  "entries": [
    {
      "id": "player_default",
      "kind": "spritesheet",
      "path": "assets/characters/player/player_default.png",
      "frame_size": { "width": 32, "height": 32 },
      "anchor": { "x": 0.5, "y": 1 },
      "sheet": { "frame_count": 6, "margin_px": 0, "spacing_px": 0 },
      "animations": [
        { "id": "idle_down", "frames": [0, 1], "frame_rate": 4, "repeat": -1 },
        { "id": "walk_down", "frames": [2, 3, 4, 5], "frame_rate": 8, "repeat": -1 }
      ]
    }
  ]
}
```

`frame_size` 是单帧，不是整张 sheet。按行优先、左到右上到下编号；`frame_count` 不能大于图片实际可切帧数。行列数由图片尺寸、margin、spacing推导并整除验证，不另外重复存 `columns`。动画实际加载键用 `asset_id + animation.id` 命名空间，避免所有敌人都叫 idle 的全局冲突。

第一版交付格式使用 PNG 静态图或规则 sheet。独立 PNG 帧是制作中间产物，导入前整理为 sheet。需要 atlas 时再明确新增 `kind=atlas`、图像和 frame JSON；未声明的格式不能让加载器自行猜。

音效/音乐 `kind=audio` 使用 `paths` 数组（OGG/MP3/WAV 兼容文件），字体 `kind=font` 记录 path/family；不使用图片帧属性。材质动画可以替换为程序反馈，但不假造不存在的帧。

## 5. 地面坐标、显示锚点与逻辑碰撞

世界 X 向右，Y 向下。逻辑 `(x,y)` 是角色脚部中心或道具地面中心；伪高度 `height` 向上，精灵显示在 `(x, y-height)`，影子仍在地面。显示 anchor 不改变逻辑碰撞位置。

碰撞配置在 `gameplay/`，不用模糊的“offset 相对素材锚点，程序自己解释”：

```json
{
  "shape": "rect",
  "width": 12,
  "height": 12,
  "center_offset_x": 0,
  "center_offset_y": -6
}
```

此矩形中心在逻辑脚点上方6px，范围为 `[x-6,x+6] × [y-12,y]`。对象空中时 XY 碰撞体保持地面投影，高度另用于碰撞资格。圆形用 `radius` 与同样的 center_offset；不要同时填 rect 尺寸和 radius。

若静态帧 W×H、显示 anchor 为 ax/ay，适配到未缩放 Arcade body 左上角偏移：

```text
left = ax*W + center_offset_x - body_width/2
top  = ay*H + center_offset_y - body_height/2
```

翻转/渲染缩放不得重复缩放逻辑参数。玩家32×32、脚部12×12为初始规格；普通敌16×16和Boss64×64碰撞为初始参考，不强制覆盖装饰。

## 6. 道具、武器与实例

普通道具使用 `gameplay/items.json`，武器用 `gameplay/weapons.json`，黄桃可在 items 中作为 `special` 条目并引用 forms；不得同时为同一黄桃建两个库存身份。

```json
{
  "schema_version": 2,
  "entries": [
    {
      "id": "bowling_ball",
      "name": "保龄球",
      "category": "functional",
      "asset_id": "bowling_ball_world",
      "icon_asset_id": "bowling_ball_icon",
      "use": { "mode": "throw", "aim": "mouse", "speed": 200, "range_px": 240 },
      "inventory": { "mode": "recoverable" },
      "tags": ["retained"],
      "capabilities": { "pushable": true, "springable": true, "launchable": true, "grappleable": true, "heat_carrier": true },
      "physical": { "mass": 4, "friction": 0.8, "restitution": 0.8, "push_resistance": 10, "static_resistance": 20, "magnetic_response": 1, "anchored": false },
      "elemental": { "heat_capacity": 3, "flammability": 0, "heat_retention": 0.8, "wind_exposure": 1 },
      "initial_state": { "temperature": 0, "wetness": 0, "oil_amount": 0, "surface_heat": 0 },
      "collision": { "shape": "circle", "radius": 7, "center_offset_x": 0, "center_offset_y": 0 }
    }
  ]
}
```

本例数值均为建议初值。`use.mode` 允许 throw/place/attract/tether/consume；投射器自己的放置与后续 load/fire 由受控设备组件处理，不额外写成自动炮台。

定义不保存当前速度/剩余HP/世界坐标；这些属于实例。可回收物的库存与场景实例必须关联：从背包放出后标为 deployed，不能既留在背包可无限使用，又在地上复制。装载投射器时移动同一实例或扣除一份消耗库存；发射失败要回滚，不重复扣量。具体回收键/范围仍待确认。

武器配置包含 `asset_id`、`attack.mode`、`base_damage`、`impulse`、`interval_ms`、近战 range_px 或远程 projectile 参数，以及独立弹药策略。手枪弹药/换弹方案未确认前不可擅自实现无限或稀缺弹药；普通子弹热载荷默认0。

## 7. 敌人、场景物与地形

`gameplay/enemies.json` / `bosses.json`：`id`、`asset_id`、stats（hp、speed等）、collision、capabilities/physical/elemental/resistance、behavior（注册的FSM策略ID及参数）、drop_id。生命和移动参数不塞进素材清单。

`gameplay/objects.json`：材料和属性原型、碰撞、机关组件ID。场景中多个物体用同一 definition_id 和不同 instance_id。可燃性与可推动性属于对象定义，不只存在于规则文件。

`gameplay/terrain.json`：base terrain（ground/wall/deep_water/shallow_water）记录 walkable、collision、friction_multiplier、元素能力和 `asset_id`。区域皮肤以 biome 映射 asset，不让第一层水只能引用海洋皮肤。`assets/terrain.json` 只登记图块与tileset尺寸/映射。

运行状态单独保留 `base_terrain_id`、水/油量、temperature、ice_reserve、thermal/overlay_state；冻结切换有效通行与摩擦，融化恢复底层。**ice 是覆盖状态，不覆盖/丢掉原始深水或浅滩身份。** 不把每次冻结写回静态 terrain.json。

`gameplay/forms.json` 是黄桃形态覆盖配置（player_asset_id、attack_override、结束条件等）；未确定项保持设计待确认，不发布缺失攻击效果的伪实现。

## 8. 属性、状态与规则契约

### 8.1 属性声明

`interaction/attributes.json` 定义字段类型、单位、范围、缺省策略和归属通道，例如：

```json
{
  "schema_version": 2,
  "entries": [
    { "id": "mass", "type": "number", "unit": "game_mass", "min_exclusive": 0, "group": "physical" },
    { "id": "wetness", "type": "number", "unit": "normalized", "min": 0, "max": 100, "group": "coating" }
  ]
}
```

`mass`、`heat_capacity` 在参与该计算的对象上必填且>0；能力缺省 false，磁响应缺省0。静态对象不用 Infinity 质量而用 anchored。范围外输入必须错误，不静默 clamp 错误配置；运行计算结果允许按上限 clamp。

### 8.2 状态与运行属性

`interaction/states.json` 按channel、进入/退出条件、允许转换、计时/叠加策略定义。thermal、coating、motion、lifecycle、device、form独立；wet/oiled是派生标记，不互斥。wetness为保留水量，water_dose是新增事件剂量，不另存water_amount。oil_amount与wetness独立；fuel若从油量派生，要同步消费，不算两份燃料。extinguished是事件；scalded只作烫伤反馈，不重复伤害。运行属性还包括velocity、height、vertical_velocity、timers、owner_id、root_event_id。

### 8.3 规则格式

```json
{
  "schema_version": 2,
  "entries": [
    {
      "id": "r11_wind_impulse",
      "on": ["force_applied"],
      "source": { "all_tags": ["wind_source"] },
      "target": { "all_capabilities": ["pushable"], "attributes": [{ "path": "physical.anchored", "op": "eq", "value": false }] },
      "effects": [{ "type": "apply_impulse", "calculator_id": "effective_impulse" }],
      "limits": { "max_targets": 8, "max_speed": 420 },
      "dedup": "event_target_rule"
    }
  ]
}
```

Excel的R01～R29是稳定展示编号，运行ID用r01_～r29_加snake_case名称，可细分。来源/目标selector允许all_tags、any_tags、none_tags、all_capabilities、states（channel+is）、attributes（path/op/value）；op限eq/gt/gte/lt/lte，禁止表达式。空selector匹配全部，缺失数值不匹配。source的wind_source等是事件载荷标签；target的pushable等是对象能力，不重复维护同义标签。

效果/计算器使用 TypeScript 注册表枚举，详见交互设计；`calculator_id` 不是 JSON 函数。兼容效果一并结算；相斥分支用 `exclusive_group`、`priority`，同优先级按ID排序；元素收支仍先汇总，不能靠规则顺序决定结果。`dedup` 支持 event_target_rule / contact_pair_cooldown / area_target_interval（需 interval_ms）。一次命中不把相同来源基础伤害与碰撞伤害双算。

## 9. 关卡、奖励与局内快照

`levels/cave.json` / `ocean.json`：level_id、biome、width_tiles、height_tiles、tile_size=16、基础地形数据/引用、spawn、固定对象与碰撞、教学/补给点、encounters、入口/出口/终点、白名单随机点。格式选择Tiled或原生网格后只保留一个地图数据源，不能维护两份不同地图。

`levels/map_config.json`：种子策略、白名单随机池、固定演示种子、可达性验证与失败fallback；不启用复杂随机地形。

`gameplay/rewards.json`：资源ID、固定补给兑换、encounter一次性奖励、固定道具/补给。关键通路补给不能耗尽导致无法过水。具体价格、初始数量和物品分布仍待设计，不伪造平衡已确定。

运行 `RunState`：run_id、seed、玩家生命、库存与六快捷格、独立武器、资源、Boss/唯一怪/奖励记录、每层快照。换层保留；非活动层冻结计时，移除场景对象前保存快照，避免旧场景回调继续伤害。返回恢复同一实例，不重新roll奖励。

死亡结束本局，重新开始清空局内状态；刷新网页不续玩。设置可单独保存，但不能把局内快照误当localStorage存档。黄桃特殊怪与掉落记录归局级，第一层每局一次。

## 10. 校验与验收边界

**构建/导出期**：JSON结构/引用、ID唯一、枚举/计算器、数值范围、素材文件存在、图片真实尺寸、sheet切片整除与帧索引、地图尺寸/可达性、保留物实例约束。未实现的配置字段/能力必须报错或明确标记该内容未实现，不能静默忽略。

**加载期**：加载器错误显示具体 asset_id/path，动画帧与 Phaser key 不冲突，配置错误清晰阻断相关场景。浏览器不做本机 stat，也不对每张图片额外发 HEAD 请求验证一次。

**纯逻辑测试**：解析器选择、冲量/限幅、湿热收支与预算、融冰恢复、连锁去重、关键可达性、快照及唯一掉落。

**实机验收**：`物品清单.xlsx` 场景逐条运行；缩放、输入状态、碰撞锚点、高速穿透、换层/死亡/通关和部署资源加载。文档示例通过 JSON 解析不代表这些玩法已经运行通过。
