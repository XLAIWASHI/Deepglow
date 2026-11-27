import type { ConfigFile, DesignProvenance } from './common';

export type CollisionShape = 'rect' | 'circle';

interface CollisionBase {
  center_offset_x: number;
  center_offset_y: number;
}

export interface RectCollision extends CollisionBase {
  shape: 'rect';
  width: number;
  height: number;
}

export interface CircleCollision extends CollisionBase {
  shape: 'circle';
  radius: number;
}

export type Collision = RectCollision | CircleCollision;

/** 布尔能力白名单；数值属性放 physical / elemental，不复制成标签。 */
export const CAPABILITY_KEYS = [
  'pushable',
  'springable',
  'launchable',
  'grappleable',
  'heat_carrier',
  'rotatable',
  'grapple_anchor',
] as const;

export type CapabilityKey = (typeof CAPABILITY_KEYS)[number];

export type Capabilities = Partial<Record<CapabilityKey, boolean>>;

export interface Physical {
  mass: number;
  friction: number;
  restitution: number;
  push_resistance: number;
  static_resistance: number;
  magnetic_response: number;
  anchored: boolean;
  impact_threshold: number;
  durability?: number;
}

export interface Elemental {
  heat_capacity: number;
  flammability: number;
  /** 有限燃料；D23 沙盒占位只在可燃藤蔓等显式给出。 */
  fuel?: number;
  heat_retention: number;
  wind_exposure: number;
}

export interface InitialState {
  temperature: number;
  wetness: number;
  oil_amount: number;
  surface_heat: number;
}

export const ITEM_PAYLOAD_KEYS = [
  'heat',
  'fuel',
  'cold',
  'water_dose',
  'oil_dose',
  'impulse',
  'blast_impulse',
  'spring_impulse',
  'tether_force',
  'radial_impulse',
  'launch_speed',
  'surface_heat_max',
  'radius_px',
  'length_px',
  'duration_ms',
  'attraction',
] as const;

/** 结构化释放载荷；数值来自「元素与能力#使用释放载荷_建议」，不解析 notes。 */
export interface ItemPayload {
  heat?: number;
  fuel?: number;
  cold?: number;
  water_dose?: number;
  oil_dose?: number;
  impulse?: number;
  blast_impulse?: number;
  spring_impulse?: number;
  tether_force?: number;
  radial_impulse?: number;
  launch_speed?: number;
  surface_heat_max?: number;
  radius_px?: number;
  length_px?: number;
  duration_ms?: number;
  attraction?: boolean;
}

export const COMPONENT_PARAM_KEYS = [
  'spring_impulse',
  'vertical_velocity',
  'gravity',
  'retrigger_ms',
] as const;

/** 机关组件的结构化参数；当前只登记弹簧，其余组件仍待设计。 */
export interface ComponentParams {
  spring_impulse?: number;
  vertical_velocity?: number;
  gravity?: number;
  retrigger_ms?: number;
}

export const USE_MODES = ['throw', 'place', 'attract', 'tether', 'consume'] as const;
export type UseMode = (typeof USE_MODES)[number];

export const USE_AIMS = ['mouse', 'facing'] as const;
export type UseAim = (typeof USE_AIMS)[number];

export interface UseParams {
  mode: UseMode;
  aim?: UseAim;
  speed?: number;
  range_px?: number;
}

export const INVENTORY_MODES = ['consumable', 'recoverable'] as const;
export type InventoryMode = (typeof INVENTORY_MODES)[number];

export interface InventoryPolicy {
  mode: InventoryMode;
}

/** `recovery`：背包内使用的回复消耗品（正式设计 1.1 §3.3/§13#1，I15）。 */
export const ITEM_CATEGORIES = ['bottle', 'functional', 'weapon', 'special', 'recovery'] as const;
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

interface DefinitionBase extends DesignProvenance {
  id: string;
  name: string;
  asset_id: string;
  tags: string[];
  related_rules: string[];
  capabilities: Capabilities;
  collision: Collision;
}

export interface ItemDefinition extends DefinitionBase {
  category: ItemCategory;
  icon_asset_id: string;
  use: UseParams;
  inventory: InventoryPolicy;
  payload?: ItemPayload;
  physical: Physical;
  elemental: Elemental;
  initial_state: InitialState;
  form_id?: string;
}

export type ItemFile = ConfigFile<ItemDefinition>;

export const ATTACK_MODES = ['melee', 'projectile'] as const;
export type AttackMode = (typeof ATTACK_MODES)[number];

export interface WeaponDefinition extends Omit<DefinitionBase, 'collision'> {
  category: 'weapon';
  icon_asset_id: string;
  attack: {
    mode: AttackMode;
    base_damage: number;
    impulse: number;
    interval_ms: number;
    range_px?: number;
    /** 远程武器弹丸速度；近战武器省略。 */
    projectile_speed?: number;
  };
  ammo?: {
    policy: 'tbd';
    magazine_size?: number;
    reserve_max?: number;
  };
}

export type WeaponFile = ConfigFile<WeaponDefinition>;

export interface Resistance {
  freeze?: number;
  fire?: number;
  explosion?: number;
  steam?: number;
  impact?: number;
}

export interface EnemyDefinition extends DefinitionBase {
  stats: {
    hp: number;
    speed: number;
    touch_damage: number;
  };
  physical: Physical;
  elemental: Elemental;
  initial_state: InitialState;
  resistance: Resistance;
  behavior: {
    strategy_id: string;
    params: Record<string, number | string | boolean>;
  };
  drop_id?: string;
  unique_per_run?: boolean;
}

export type EnemyFile = ConfigFile<EnemyDefinition>;

export interface BossPhase {
  id: string;
  trigger: string;
  trigger_hp_ratio: number;
  time_multiplier: number;
  attack_ids: string[];
}

export interface BossAttackDefinition {
  id: string;
  name: string;
  animation_id: string;
  damage: number;
  impulse: number;
  radius_px: number;
  windup_ms: number;
  active_ms: number;
  recovery_ms: number;
}

export interface BossDefinition extends DefinitionBase {
  stats: {
    hp: number;
    speed: number;
    touch_damage: number;
  };
  physical: Physical;
  elemental: Elemental;
  initial_state: InitialState;
  resistance: Resistance;
  phases: BossPhase[];
  attacks: BossAttackDefinition[];
  drop_id?: string;
}

export type BossFile = ConfigFile<BossDefinition>;

export const OBJECT_CATEGORIES = [
  'plant',
  'mineral',
  'mechanism',
  'resource',
  'gate',
  'prop',
] as const;
export type ObjectCategory = (typeof OBJECT_CATEGORIES)[number];

export interface ObjectDefinition extends DefinitionBase {
  category: ObjectCategory;
  material: string;
  physical: Physical;
  elemental: Elemental;
  initial_state: InitialState;
  resistance: Resistance;
  /** 机关组件 ID；本轮只登记声明，不实现行为。 */
  component_id?: string;
  component_params?: ComponentParams;
  resource_amount?: number;
}

export type ObjectFile = ConfigFile<ObjectDefinition>;

export const BASE_TERRAIN_IDS = [
  'ground',
  'wall',
  'deep_water',
  'shallow_water',
] as const;
export type BaseTerrainId = (typeof BASE_TERRAIN_IDS)[number];

export interface TerrainDefinition extends DefinitionBase {
  category: 'terrain';
  /** 覆盖态（如 ice）保留原始底层身份，不丢掉深水/浅滩；非覆盖态必须指向自身。 */
  is_overlay: boolean;
  base_terrain_id: string;
  walkable: boolean;
  collides: boolean;
  swimmable: boolean;
  friction_multiplier: number;
  physical: Physical;
  elemental: Elemental;
  initial_state: InitialState;
  tileset: {
    asset_id: string;
    tile_width: number;
    tile_height: number;
    /** tileset 内左上角起始索引。 */
    first_gid: number;
  };
}

export type TerrainFile = ConfigFile<TerrainDefinition>;

export interface PlayerDefinition extends DesignProvenance {
  id: 'player';
  name: string;
  asset_id: string;
  collision: Collision;
  stats: {
    hp: number;
    speed: number;
    throw_speed_multiplier: number;
  };
  physical: Physical;
  elemental: Elemental;
  initial_state: InitialState;
  resistance: Resistance;
  inventory: {
    slot_count: number;
    weapon_slot_count: number;
  };
  interact_radius_px: number;
  related_rules: string[];
  tags: string[];
  capabilities: Capabilities;
}

export type PlayerFile = ConfigFile<PlayerDefinition>;

export interface FormDefinition extends DesignProvenance {
  id: string;
  name: string;
  source_item_id: string;
  /** 形态专用外观尚未立项交付（素材清单只有玩家 7 张 sheet），未定时省略本字段，不拿默认立绘冒充。 */
  player_asset_id?: string;
  attack_override: {
    weapon_id: string;
  } | null;
  end_conditions: string[];
  stat_overrides: Record<string, never>;
}

export type FormFile = ConfigFile<FormDefinition>;

export const REWARD_KINDS = ['supply_exchange', 'encounter_drop', 'fixed_pickup'] as const;
export type RewardKind = (typeof REWARD_KINDS)[number];

export interface RewardDefinition extends DesignProvenance {
  id: string;
  name: string;
  kind: RewardKind;
  items: Array<{ item_id: string; count: number }>;
  cost: Array<{ resource_id: string; amount: number }>;
  /** 关键通路补给不可耗尽导致无法过水。 */
  guaranteed: boolean;
  max_per_run?: number;
  related_rule_id?: string;
}

export type RewardFile = ConfigFile<RewardDefinition>;
