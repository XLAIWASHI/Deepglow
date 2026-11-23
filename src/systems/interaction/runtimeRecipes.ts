import type { RuleEffect, RuleEvent, RuleSelector } from '../../types/interaction';
import { matchesSelector, type InteractionEntity } from './selector';

/**
 * Step 10a 的临时运行时配方。10b 必须把这些条目映射回 rules.json，
 * 不能长期保留第二套规则逻辑。选择只使用标签/能力/属性/状态/事件/计算器/效果。
 */
export interface RuntimeRecipe {
  id: string;
  designRuleId: string;
  on: readonly RuleEvent[];
  source: RuleSelector;
  target?: RuleSelector;
  effects: readonly RuleEffect[];
}

export const RUNTIME_RECIPES: readonly RuntimeRecipe[] = [
  {
    id: 'heat_payload_burst',
    designRuleId: 'R01',
    on: ['projectile_hit', 'range_end', 'payload_release'],
    source: { all_tags: ['bottle', 'fragile', 'heat_source'] },
    effects: [
      { type: 'spawn_area', area: 'flame', calculator_id: 'payload_budget' },
      { type: 'destroy' },
    ],
  },
  {
    id: 'cold_payload_burst',
    designRuleId: 'R01',
    on: ['projectile_hit', 'range_end', 'payload_release'],
    source: { all_tags: ['bottle', 'fragile', 'cold_source'] },
    effects: [
      { type: 'spawn_area', area: 'cold_zone', calculator_id: 'payload_budget' },
      { type: 'destroy' },
    ],
  },
  {
    id: 'ignite_flammable',
    designRuleId: 'R02',
    on: ['payload_release'],
    source: { all_tags: ['heat_source'] },
    target: {
      all_tags: ['flammable'],
      attributes: [
        { path: 'elemental.flammability', op: 'gt', value: 0 },
        { path: 'elemental.fuel', op: 'gt', value: 0 },
      ],
      states: [{ channel: 'thermal', is: 'normal' }],
    },
    effects: [
      { type: 'change_state', state_id: 'burning', calculator_id: 'ignite_check' },
    ],
  },
  {
    id: 'spring_contact_launch',
    designRuleId: 'R19',
    on: ['collision'],
    source: { all_capabilities: ['springable'] },
    target: { all_tags: ['spring'] },
    effects: [{ type: 'launch', calculator_id: 'spring_launch' }],
  },
  {
    id: 'rolling_landing_impulse',
    designRuleId: 'R20',
    on: ['landed'],
    source: { any_tags: ['rolling_object'] },
    effects: [{ type: 'apply_impulse', calculator_id: 'landing_impulse' }],
  },
];

export function matchingRecipes(
  event: RuleEvent,
  source: InteractionEntity,
  target?: InteractionEntity,
): RuntimeRecipe[] {
  return RUNTIME_RECIPES.filter((recipe) => {
    if (!recipe.on.includes(event)) return false;
    if (!matchesSelector(recipe.source, source)) return false;
    if (target !== undefined && recipe.target !== undefined) {
      return matchesSelector(recipe.target, target);
    }
    return target !== undefined ? true : recipe.target === undefined;
  });
}

export function recipeById(id: string): RuntimeRecipe {
  const recipe = RUNTIME_RECIPES.find((entry) => entry.id === id);
  if (!recipe) throw new Error(`未登记的运行时配方：${id}`);
  return recipe;
}