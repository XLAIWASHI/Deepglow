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
export const PLAYER_SPRITE_SHEET_IDS = [
  'player_idle',
  'player_hurt',
  'player_run',
  'player_throw',
  'player_knife_attack',
  'player_pistol_attack',
  'player_stand',
] as const;

export const DIRECTIONAL_PLAYER_SPRITE_SHEET_IDS = [
  'player_knife_attack_directional',
  'player_pistol_attack_directional',
] as const;

/** 用户交付黄桃动作表的同源裁剪；布局由生成脚本固定，不开放给任意新增表。 */
export const TRANSFORMED_PLAYER_SPRITE_SHEET_IDS = [
  'player_yellow_peach_idle',
  'player_yellow_peach_run',
  'player_yellow_peach_stand',
] as const;

/** 黄桃身体与已交付武器合成的攻击衍生表；布局只由生成脚本维护。 */
export const TRANSFORMED_PLAYER_ATTACK_SPRITE_SHEET_IDS = [
  'player_yellow_peach_pistol_attack',
  'player_yellow_peach_knife_attack',
] as const;

export const SPRITE_SHEET_ALLOWED_IDS = [
  ...PLAYER_SPRITE_SHEET_IDS,
  ...DIRECTIONAL_PLAYER_SPRITE_SHEET_IDS,
  ...TRANSFORMED_PLAYER_SPRITE_SHEET_IDS,
  ...TRANSFORMED_PLAYER_ATTACK_SPRITE_SHEET_IDS,
  'enemy_glow_beetle',
  'enemy_green_slime',
  'enemy_burrowing_worm',
  'enemy_burrowing_worm_emerge',
  'enemy_peach_slime',
  'boss_ancient_skeleton',
  // 交付清单给出列/行/帧数的地形表：水带动画，地面/岩墙/岸边/墙边是静态变体样张。
  'terrain_cave_ground',
  'terrain_cave_wall',
  'terrain_cave_shore',
  'terrain_cave_wall_edges',
  'terrain_ocean_island_ground',
  'terrain_ocean_wall',
  'terrain_ocean_shore',
  'terrain_ocean_wall_edges',
  'terrain_cave_deep_water',
  'terrain_cave_shallow_water',
  'terrain_ocean_deep_water',
  'terrain_ocean_shallow_water',
  // 用户直接交付并明确 8 列×5 行、逐格语义的《幽暗荧光地带》表（D41）。
  'terrain_fluorescent_zone',
  // 物体状态变体样张（破损/踩踏/补给/层门），帧序由交付清单给定。
  'breakable_rock_states',
  'pressure_plate_states',
  'supply_station_states',
  'layer_gate_states',
  'effect_glass_shatter',
  'effect_fire_burst',
  'effect_fire_loop',
  'effect_fire_burst_v2',
  'effect_fire_loop_v2',
  'effect_impact_spark_v2',
  'effect_muzzle_flash_v2',
  'effect_slash_arc_v2',
  'effect_steam_v2',
  'effect_explosion_v2',
  'effect_ice_burst',
  'effect_ice_crack',
  'effect_water_splash',
  'effect_wind_gust',
  'effect_oil_splash',
  'effect_steam',
  'effect_explosion',
  'effect_impact_spark',
  'effect_slash_arc',
  'effect_enemy_dust',
  'effect_burrow_mound',
  'effect_burrow_emerge',
  'effect_boss_fist_shockwave',
  'effect_boss_arm_sweep',
  'effect_boss_spike_warning',
  'effect_boss_spike_erupt',
  'effect_boss_phase_burst',
  'effect_boss_death',
  'effect_muzzle_flash',
  'effect_repulsion_ring',
  'effect_spring_launch',
  'effect_pickup',
  'effect_transform',
  'effect_heal',
  'effect_launcher_release',
  'effect_boss_warning_fist',
  'effect_boss_warning_arm',
  'effect_boss_warning_spike',
] as const;

/**
 * 本轮只登记兑换表引用到的稳定 ID。第二层永久不做（设计 1.1 §1），检查点 5（I33）删除无引用的 ocean_resource；
 * 同批删除无引用的 BEHAVIOR_STRATEGY_IDS.reef_crab 与 BIOMES.ocean。
 */
export const RESOURCE_IDS = ['cave_resource'] as const;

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
