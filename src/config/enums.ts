/**
 * 运行时可引用的 ID 白名单。校验器拒绝白名单之外的引用，
 * 新增计算器/区域/行为必须同时在这里与 实现差异清单.md 登记。
 */

export const CALCULATOR_IDS = [
  'payload_budget',
  'ignite_check',
  'freeze_budget',
  'net_heat_budget',
  'steam_budget',
  'consumed_steam_budget',
  'ice_form_budget',
  'melt_budget',
  'slow_factor',
  'wind_heat_transfer',
  'flame_disperse',
  'effective_impulse',
  'collision_damage',
  'oil_spread',
  'friction_multiplier',
  'detonate_check',
  'impact_impulse',
  'blast_falloff',
  'attract_force',
  'capture_resolve',
  'spring_launch',
  'landing_impulse',
  'radial_impulse',
  'tether_resolve',
  'launch_velocity',
  'attack_rotation',
  'unique_drop_check',
  'form_override',
  'weapon_damage',
  'surface_heat_transfer',
  'steam_damage',
] as const;

export const AREA_IDS = [
  'flame',
  'steam',
  'cold_zone',
  'oil_slick',
  'water_puddle',
  'blast',
  'wind_burst',
  'repulsion',
] as const;

export const BEHAVIOR_STRATEGY_IDS = [
  'chase_melee',
  'worm_crawl',
  'slime_hop',
  'skeleton_boss',
  'reef_crab',
] as const;

export const COMPONENT_IDS = [
  'spring_launcher',
  'item_launcher_device',
  'supply_station',
  'level_gate',
  'level_exit',
  'breakable',
] as const;

/** 素材清单 §2.4 唯一给出排布表的条目；其余不允许 AI 自行决定行列。 */
export const SPRITE_SHEET_ALLOWED_IDS = [
  'player_idle',
  'player_hurt',
  'player_run',
  'player_throw',
  'player_knife_attack',
  'player_pistol_attack',
  'player_stand',
] as const;

/** 两层资源外观/ID 可不同；本轮只登记兑换表引用到的稳定 ID。 */
export const RESOURCE_IDS = ['cave_resource', 'ocean_resource'] as const;

export const ATTR_GROUPS = [
  'physical',
  'elemental',
  'coating',
  'structural',
  'motion',
  'source',
  'derived',
] as const;

export const RESISTANCE_KEYS = ['freeze', 'fire', 'explosion', 'steam', 'impact'] as const;

export const SELECTOR_ATTRIBUTE_ROOTS = [
  'physical',
  'elemental',
  'initial_state',
  'stats',
  'state',
] as const;
