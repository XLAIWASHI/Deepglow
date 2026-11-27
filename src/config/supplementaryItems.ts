import type { ItemDefinition } from '../types/gameplay';

/**
 * I31 数据迁移的「结构化设计输入」：正式设计 1.1 新增、而旧 Excel（docs/物品清单.xlsx）没有的物品定义。
 *
 * 为什么放在源码而不是直接写进 src/data：src/data/** 是生成物，不能手改；旧 Excel 含过期玩法，
 * 现在运行 data:build 会把旧方案整体重导出。因此在迁移完成前采用「源码补充定义」的过渡方案：
 * - 运行时：道具目录 = gameplay/items.json + 本表中 JSON 尚未包含的条目（mergeItemDefinitions）。
 * - 生成器：buildFromDesign 在 13 条 Excel 道具行之后追加本表，data:build 后 items.json 为 14 条。
 * - 校验：validate:data 通过 Validator 的 supplementaryItems 选项按 items 规则校验本表；
 *   JSON 已含同 ID 时必须与本表逐字段一致，防止两份定义漂移。
 * 待用户运行 data:dump / data:build 并审 diff 后，本表仍是该条目的唯一编辑入口。
 */
export const SUPPLEMENTARY_ITEMS_LABEL = 'src/config/supplementaryItems.ts';

/** 回血消耗品的稳定 ID（设计 1.1 §3.3、§12 要求在数据迁移步骤明确记录）。 */
export const HEALING_ITEM_ID = 'healing_tonic';

/** 生成 JSON 的道具条目还带逐字保留的 design_state_payload（validate:data 必填），运行时类型不含它。 */
export type SupplementaryItemDefinition = ItemDefinition & { readonly design_state_payload: string };

/**
 * 回血药剂：只在背包中使用（§13#1），不进快捷格、不走右键；不进普通随机掉落池，只能制作。
 * 图标复用既有真实素材 effect_heal（交付的回血特效表，首帧作图标），不新造 PNG。
 * 物理/元素块只为满足通用道具 schema（该物品不会出现在场上），取与黄桃相同的保守值。
 */
export const SUPPLEMENTARY_ITEM_DEFINITIONS: readonly SupplementaryItemDefinition[] = [
  {
    id: HEALING_ITEM_ID,
    name: '回血药剂',
    category: 'recovery',
    asset_id: 'effect_heal',
    icon_asset_id: 'effect_heal',
    use: { mode: 'consume' },
    inventory: { mode: 'consumable' },
    physical: {
      mass: 0.5,
      friction: 1,
      restitution: 0.1,
      push_resistance: 0,
      static_resistance: 0,
      magnetic_response: 1,
      anchored: false,
      impact_threshold: 0,
    },
    elemental: {
      heat_capacity: 1,
      flammability: 0,
      heat_retention: 0,
      wind_exposure: 1,
    },
    initial_state: {
      temperature: 0,
      wetness: 0,
      oil_amount: 0,
      surface_heat: 0,
    },
    tags: ['recovery', 'backpack_only'],
    capabilities: {},
    collision: { shape: 'circle', radius: 6, center_offset_x: 0, center_offset_y: 0 },
    related_rules: [],
    design_state_payload: '背包内使用：恢复生命，不超过最大生命（正式设计 1.1 §3.3、§13#1）',
    certainty: 'suggested',
    tbd_refs: [],
    notes: 'I15 新增（2026-11-26）；恢复量/成本/库存上限为工程值，集中在 src/game/progression/economyConfig.ts；图标复用 effect_heal 真实素材',
  },
];

/**
 * 复用既有真实素材作图标的物品：豁免 `${id}_icon` 命名约定（该约定针对交付的道具图标），
 * 但所引用的素材 ID 必须存在于 assets JSON。
 */
export const ICON_REUSE: Readonly<Record<string, string>> = {
  [HEALING_ITEM_ID]: 'effect_heal',
};

/** I13：正式设计 1.1 删除地图补给点/补给箱/治疗点；生成器不再输出这些对象与奖励定义。 */
export const REMOVED_OBJECT_IDS: readonly string[] = ['supply_station'];
export const REMOVED_REWARD_IDS: readonly string[] = ['supply_exchange_generic'];

/** 运行时合并：JSON 已有同 ID（迁移后）以 JSON 为准，否则补入源码定义；顺序为 JSON 在前。 */
export function mergeItemDefinitions(
  jsonEntries: readonly ItemDefinition[],
  supplementary: readonly ItemDefinition[] = SUPPLEMENTARY_ITEM_DEFINITIONS,
): ItemDefinition[] {
  const known = new Set(jsonEntries.map((entry) => entry.id));
  return [...jsonEntries, ...supplementary.filter((entry) => !known.has(entry.id))];
}
