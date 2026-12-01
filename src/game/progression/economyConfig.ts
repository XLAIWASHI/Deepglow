import { HEALING_ITEM_ID } from '../../config/supplementaryItems';

/**
 * 检查点 2（I13/I14/I15/I35）经济与库存参数的唯一集中处。
 * 除「规则」注释外，全部数值都是**工程值**（正式设计 1.1 §12 授权集中调参），不是最终平衡，
 * 登记在 docs/实现问题清单.md §6「待用户确认」。
 */

export { HEALING_ITEM_ID };

/** 规则（设计 1.1 §5.1）：普通道具全清单。黄桃、回血药剂与两把武器不在其中。 */
export const NORMAL_ITEM_IDS = [
  'fire_bottle',
  'ice_bottle',
  'wind_bottle',
  'oil_flask',
  'water_bottle',
  'bomb',
  'magnet',
  'spring_shroom',
  'bowling_ball',
  'grapple_hook',
  'repulsion_ball',
  'item_launcher',
] as const;

/** 规则（§3.3/§7）：黄桃只来自桃金史莱姆（每局 5 只各一份），不进普通随机池、不可制作。 */
export const SPECIAL_ITEM_IDS = ['yellow_peach'] as const;

export interface LoadoutItem {
  readonly itemId: string;
  readonly quantity: number;
}

/**
 * 每次正式新局自带的初始库存（设计 §3.1 迁移起点）：原默认火瓶×1、保龄球×1
 * ＋原补给箱火瓶×2、冰瓶×2、炸弹×2 → 火瓶×3、冰瓶×2、炸弹×2、保龄球×1；武器手枪＋刀。
 * 数组顺序同时是开局快捷格的固定填充顺序（§3.2「获得道具只填空快捷格」，同种只占一格；I35）。
 */
export const INITIAL_LOADOUT: {
  readonly items: readonly LoadoutItem[];
  readonly weapons: readonly string[];
  readonly activeWeapon: string;
} = {
  items: [
    { itemId: 'fire_bottle', quantity: 3 },
    { itemId: 'ice_bottle', quantity: 2 },
    { itemId: 'bomb', quantity: 2 },
    { itemId: 'bowling_ball', quantity: 1 },
  ],
  weapons: ['pistol', 'knife'],
  activeWeapon: 'pistol',
};

export interface RecipeConfig {
  readonly id: string;
  readonly itemId: string;
  /** 单次制作产量。 */
  readonly quantity: number;
  /** 点数价格。 */
  readonly cost: number;
}

/**
 * 配方表：覆盖普通道具全清单（I14）＋回血药剂（I15）。前五条沿用 D41 旧配方数值，其余为本轮工程值。
 * 黄桃不可制作。
 */
export const RECIPES: readonly RecipeConfig[] = [
  { id: 'craft_fire', itemId: 'fire_bottle', quantity: 3, cost: 15 },
  { id: 'craft_ice', itemId: 'ice_bottle', quantity: 3, cost: 15 },
  { id: 'craft_bomb', itemId: 'bomb', quantity: 2, cost: 25 },
  { id: 'craft_ball', itemId: 'bowling_ball', quantity: 1, cost: 20 },
  { id: 'craft_magnet', itemId: 'magnet', quantity: 1, cost: 18 },
  { id: 'craft_water', itemId: 'water_bottle', quantity: 3, cost: 12 },
  { id: 'craft_oil', itemId: 'oil_flask', quantity: 3, cost: 12 },
  { id: 'craft_wind', itemId: 'wind_bottle', quantity: 3, cost: 15 },
  { id: 'craft_spring', itemId: 'spring_shroom', quantity: 1, cost: 18 },
  { id: 'craft_grapple', itemId: 'grapple_hook', quantity: 1, cost: 22 },
  { id: 'craft_repulsion', itemId: 'repulsion_ball', quantity: 2, cost: 20 },
  { id: 'craft_launcher', itemId: 'item_launcher', quantity: 1, cost: 30 },
  { id: 'craft_healing', itemId: HEALING_ITEM_ID, quantity: 1, cost: 20 },
];

/** 回血药剂单次恢复量（HP）；玩家最大生命 100（gameplay/player.json）。 */
export const HEALING_CONFIG = {
  healHp: 30,
} as const;

/**
 * 库存上限：只限制「新获得」（制作、掉落拾取）；回收自己放到场上的实例不受限，避免物品被卡在地上。
 * 达到上限时制作失败不扣点，掉落留在原地。
 */
export const STACK_LIMIT_DEFAULT = 9;
export const STACK_LIMITS: Readonly<Record<string, number>> = {
  [HEALING_ITEM_ID]: 3,
  item_launcher: 3,
  grapple_hook: 3,
};

export function stackLimitOf(itemId: string): number {
  const limit = STACK_LIMITS[itemId];
  return typeof limit === 'number' ? limit : STACK_LIMIT_DEFAULT;
}

export type DropSource = 'kill' | 'resource';

/**
 * 普通道具随机掉落（I14，§3.3 与 §13#7）：击杀与资源采集共用同一张种子化奖励表。
 * - chance：每次事件掉落概率；weights：普通道具相对权重（必须覆盖普通道具全清单，黄桃/回血不进池）。
 * - killEnemyIds：会掉普通道具的敌人；桃金史莱姆走自己的唯一掉落，Boss 只给点数与出口。
 * - seedSalt：与本局地图种子混合得到掉落随机流，同 seed 同事件顺序结果可复现。
 * - searchRadiusTiles：掉落点从事件格向外找可行走、未被其它掉落占用的格（切比雪夫半径）。
 */
export const DROP_CONFIG = {
  sources: {
    kill: { chance: 0.35 },
    resource: { chance: 0.25 },
  },
  weights: {
    fire_bottle: 12,
    ice_bottle: 10,
    water_bottle: 10,
    oil_flask: 10,
    wind_bottle: 8,
    bomb: 8,
    repulsion_ball: 6,
    bowling_ball: 5,
    magnet: 5,
    spring_shroom: 5,
    grapple_hook: 4,
    item_launcher: 3,
  } as Readonly<Record<string, number>>,
  quantity: 1,
  killEnemyIds: ['glow_beetle', 'green_slime', 'burrowing_worm'] as readonly string[],
  seedSalt: 0x10070,
  searchRadiusTiles: 3,
} as const;

/**
 * 配置自检：返回问题列表（空表示通过）。单测断言为空；`knownItemIds` 传入运行时道具目录。
 */
export function economyConfigIssues(knownItemIds: ReadonlySet<string>): string[] {
  const issues: string[] = [];
  const normal = new Set<string>(NORMAL_ITEM_IDS);
  const special = new Set<string>(SPECIAL_ITEM_IDS);
  for (const id of [...NORMAL_ITEM_IDS, ...SPECIAL_ITEM_IDS, HEALING_ITEM_ID]) {
    if (!knownItemIds.has(id)) issues.push(`道具目录缺少 ${id}`);
  }
  const recipeItems = new Set<string>();
  const recipeIds = new Set<string>();
  for (const recipe of RECIPES) {
    if (recipeIds.has(recipe.id)) issues.push(`配方 ID 重复：${recipe.id}`);
    recipeIds.add(recipe.id);
    if (recipeItems.has(recipe.itemId)) issues.push(`同一产物有多条配方：${recipe.itemId}`);
    recipeItems.add(recipe.itemId);
    if (special.has(recipe.itemId)) issues.push(`黄桃类特殊物品不可制作：${recipe.itemId}`);
    if (!normal.has(recipe.itemId) && recipe.itemId !== HEALING_ITEM_ID) issues.push(`配方产物不在普通道具/回血清单：${recipe.itemId}`);
    if (!Number.isInteger(recipe.quantity) || recipe.quantity <= 0) issues.push(`配方产量必须是正整数：${recipe.id}`);
    if (!Number.isInteger(recipe.cost) || recipe.cost <= 0) issues.push(`配方价格必须是正整数：${recipe.id}`);
    if (recipe.quantity > stackLimitOf(recipe.itemId)) issues.push(`配方单次产量超过库存上限：${recipe.id}`);
  }
  for (const id of NORMAL_ITEM_IDS) {
    if (!recipeItems.has(id)) issues.push(`普通道具缺少配方：${id}`);
    const weight = DROP_CONFIG.weights[id];
    if (typeof weight !== 'number' || !(weight > 0)) issues.push(`普通道具缺少掉落权重：${id}`);
  }
  if (!recipeItems.has(HEALING_ITEM_ID)) issues.push('回血药剂缺少配方');
  for (const id of Object.keys(DROP_CONFIG.weights)) {
    if (!normal.has(id)) issues.push(`掉落池只允许普通道具：${id}`);
  }
  for (const [source, entry] of Object.entries(DROP_CONFIG.sources)) {
    if (!(entry.chance >= 0 && entry.chance <= 1)) issues.push(`掉落概率越界：${source}`);
  }
  const loadoutIds = new Set<string>();
  for (const item of INITIAL_LOADOUT.items) {
    if (loadoutIds.has(item.itemId)) issues.push(`初始库存重复：${item.itemId}`);
    loadoutIds.add(item.itemId);
    if (!knownItemIds.has(item.itemId)) issues.push(`初始道具不存在：${item.itemId}`);
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) issues.push(`初始数量必须是正整数：${item.itemId}`);
  }
  if (!INITIAL_LOADOUT.weapons.includes(INITIAL_LOADOUT.activeWeapon)) issues.push('初始武器未持有');
  if (!(HEALING_CONFIG.healHp > 0)) issues.push('回血量必须为正');
  return issues;
}

/**
 * M1（玩法与生态升级提案 §3.0 A1，草案 2026-11-27 的「建议初始工程值」；2026-11-28 用户授权「直接做」后落地，
 * 登记见 docs/实现问题清单.md 本轮条目）：道具/环境击杀点数加成与连锁加分。工程值，非最终平衡。
 * 判定与结算逻辑见 src/game/progression/killCredit.ts。
 */
export const KILL_BONUS_CONFIG = {
  /** 致命一击来自道具/环境（rule、fire）的基础倍率。 */
  itemKillMultiplier: 2,
  /** 致命一击来自武器，但目标在 assistWindowMs 内受过道具/环境伤害（组合击杀）。 */
  assistMultiplier: 1.5,
  assistWindowMs: 3000,
  /** 同一事件链窗口内，连续命中的第 n 只额外 +chainStepBonus×(n-1)。 */
  chainWindowMs: 1500,
  chainStepBonus: 0.5,
  maxMultiplier: 4,
} as const;
