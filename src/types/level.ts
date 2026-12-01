import type { ConfigFile, DesignProvenance } from './common';

/** 只有第一层洞穴（设计 1.1 §1：第二层永久不做；I33 删除无引用的 ocean）。 */
export const BIOMES = ['cave'] as const;
export type Biome = (typeof BIOMES)[number];

export interface TilePoint {
  x_tiles: number;
  y_tiles: number;
}

export interface ObjectPlacement extends TilePoint {
  instance_id: string;
  definition_id: string;
  facing?: number;
}

export interface EncounterDefinition {
  encounter_id: string;
  enemy_ids: string[];
  x_tiles: number;
  y_tiles: number;
  reward_id?: string;
  /** 一次性奖励：清场后不再刷新。 */
  repeatable: boolean;
}

export interface SupplyPoint extends TilePoint {
  id: string;
  reward_id: string;
}

export interface RandomPointGroup extends TilePoint {
  id: string;
  pool_id: string;
}

export interface MapStateInit {
  terrain_overrides: Array<{ x_tiles: number; y_tiles: number; terrain_id: string }>;
  timers: Array<{ state_id: string; remaining_ms: number }>;
}

/**
 * M3+（玩法与生态升级提案 §3）：生成器播种的生态元素，供 GameScene 在关卡加载时接入
 * SurfaceGrid/OilFireField/ObjectFireSpread。只记落点，不含运行时状态。
 */
export interface EcologyFeaturePlacement {
  readonly oil_pools: readonly { readonly cells: readonly TilePoint[] }[];
  /** M4：Boss 腔保证生成的场地投射器落点（场地固定机关，不进库存，不可 E 回收）。 */
  readonly boss_arena?: { readonly launcher: TilePoint | null };
  /** M10：湿地格（距水 ≤ wetlandDistanceTiles 的地下水域主题可走地面格，静态不蒸发）。 */
  readonly wetland?: { readonly cells: readonly TilePoint[] };
}

export interface LevelDefinition extends DesignProvenance {
  id: string;
  biome: Biome;
  tile_size: number;
  width_tiles: number;
  height_tiles: number;
  /** 单一金字塔字符 → terrain_id 映射；不并存第二份地图数据源。 */
  terrain_palette: Record<string, string>;
  rows: string[];
  spawn: TilePoint;
  entry: TilePoint;
  exit: TilePoint | null;
  goal: TilePoint | null;
  object_placements: ObjectPlacement[];
  encounters: EncounterDefinition[];
  supply_points: SupplyPoint[];
  random_points: RandomPointGroup[];
  initial_map_state: MapStateInit;
  /** M3+：可选字段，旧关卡/测试 fixture 不带这个字段时视为没有生态元素。 */
  ecology_features?: EcologyFeaturePlacement;
}

export type LevelFile = ConfigFile<LevelDefinition>;

export const MAP_CONFIG_KINDS = ['seed_policy', 'random_pool', 'reachability'] as const;
export type MapConfigKind = (typeof MAP_CONFIG_KINDS)[number];

export interface MapConfigEntry extends DesignProvenance {
  id: string;
  kind: MapConfigKind;
  level_id?: string;
  points_group?: string;
  allowed_ids?: string[];
  roll_count?: number;
  fixed_seed?: number;
  max_attempts?: number;
  fallback?: 'fixed_layout';
}

export type MapConfigFile = ConfigFile<MapConfigEntry>;
