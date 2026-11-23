import { TILE_SIZE } from '../../game/scaling';

/**
 * 第一层地图的统一配置入口：宽高、边距、通路宽度、区域模板与分布数量都只在这里定义。
 * 生成器、连通性校验、相机边界与场景接线一律从本配置取值，不允许散落字面量尺寸。
 */

export type RegionKind = 'supply' | 'explore' | 'boss';

/** 区域矩形按 0..1 归一化给出，实际格数由配置宽高换算，因此改宽高不需要改模板。 */
export interface RegionTemplate {
  readonly id: string;
  readonly kind: RegionKind;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly hasTerminal: boolean;
}

export interface MainRouteLink {
  readonly from: string;
  readonly to: string;
}

export interface LakeConfig {
  readonly minWidthTiles: number;
  readonly maxWidthTiles: number;
  readonly minHeightTiles: number;
  readonly maxHeightTiles: number;
  readonly chancePerExploreRegion: number;
}

export interface EnemyDistribution {
  readonly enemyIds: readonly string[];
  readonly perExploreRegion: number;
  readonly inBossField: number;
}

export interface LayerOneMapConfig {
  readonly id: string;
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly tileSize: number;
  /** 地图四周一律实心；同时用于世界边界与越界语义。 */
  readonly marginTiles: number;
  readonly corridorWidthTiles: number;
  /** 区域挖空时保留的一圈墙体，避免洞穴直接吃掉区域边界。 */
  readonly regionInsetTiles: number;
  readonly caveFloorRatio: number;
  readonly caveSmoothSteps: number;
  /** 平滑后小于该格数的地板碎块直接回填为墙，避免死洞。 */
  readonly minBlobTiles: number;
  /** 区域可行走面积低于该比例时判定本次生成质量不合格。 */
  readonly minRegionOpenRatio: number;
  readonly decorPerExploreRegion: number;
  /** 探索区资源点位数量（模块 4 的补给/制作消费），本版只保证点位存在且可达。 */
  readonly resourcePointsPerExploreRegion: number;
  /** 装饰性浅滩格数：可走，连通性中性，只用于地形变化。 */
  readonly shallowPuddleTiles: number;
  readonly lakes: LakeConfig;
  readonly enemies: EnemyDistribution;
  readonly regions: readonly RegionTemplate[];
  readonly routes: readonly MainRouteLink[];
  readonly maxAttempts: number;
  readonly defaultSeed: number;
}

export interface TileRect {
  readonly xTiles: number;
  readonly yTiles: number;
  readonly widthTiles: number;
  readonly heightTiles: number;
}

export interface TilePoint {
  readonly xTiles: number;
  readonly yTiles: number;
}

export class LayerOneMapConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LayerOneMapConfigError';
  }
}

/**
 * 第一层正式地图（160×90）。区域模板与主路线是设计口径里的「固定主路线」，
 * 探索区内部形状交给种子随机；归一化坐标保证换宽高后结构不变。
 */
export const FIRST_LAYER_MAP_CONFIG: LayerOneMapConfig = {
  id: 'cave_layer_one',
  widthTiles: 160,
  heightTiles: 90,
  tileSize: TILE_SIZE,
  marginTiles: 4,
  corridorWidthTiles: 2,
  regionInsetTiles: 2,
  caveFloorRatio: 0.47,
  caveSmoothSteps: 4,
  minBlobTiles: 4,
  minRegionOpenRatio: 0.3,
  decorPerExploreRegion: 6,
  resourcePointsPerExploreRegion: 2,
  shallowPuddleTiles: 26,
  lakes: {
    minWidthTiles: 4,
    maxWidthTiles: 7,
    minHeightTiles: 3,
    maxHeightTiles: 5,
    chancePerExploreRegion: 0.75,
  },
  enemies: {
    enemyIds: ['glow_beetle', 'green_slime', 'burrowing_worm'],
    perExploreRegion: 5,
    inBossField: 3,
  },
  regions: [
    { id: 'supply', kind: 'supply', x: 0.34, y: 0.74, width: 0.28, height: 0.18, hasTerminal: false },
    { id: 'explore_west', kind: 'explore', x: 0.07, y: 0.34, width: 0.22, height: 0.24, hasTerminal: true },
    { id: 'explore_east', kind: 'explore', x: 0.71, y: 0.33, width: 0.22, height: 0.24, hasTerminal: true },
    { id: 'explore_north', kind: 'explore', x: 0.36, y: 0.07, width: 0.28, height: 0.2, hasTerminal: true },
    { id: 'boss_field', kind: 'boss', x: 0.38, y: 0.4, width: 0.24, height: 0.22, hasTerminal: false },
  ],
  routes: [
    { from: 'supply', to: 'explore_west' },
    { from: 'supply', to: 'explore_east' },
    { from: 'explore_west', to: 'explore_north' },
    { from: 'explore_east', to: 'boss_field' },
    { from: 'explore_north', to: 'boss_field' },
  ],
  maxAttempts: 24,
  defaultSeed: 20261123,
};

export function validateLayerOneMapConfig(config: LayerOneMapConfig): void {
  requirePositiveInt(config.widthTiles, 'widthTiles');
  requirePositiveInt(config.heightTiles, 'heightTiles');
  requirePositiveInt(config.tileSize, 'tileSize');
  if (config.marginTiles < 1) throw new LayerOneMapConfigError('marginTiles 至少 1');
  if (config.corridorWidthTiles < 1) throw new LayerOneMapConfigError('corridorWidthTiles 至少 1');
  if (config.regionInsetTiles < 1) throw new LayerOneMapConfigError('regionInsetTiles 至少 1');
  if (config.caveFloorRatio <= 0.2 || config.caveFloorRatio >= 0.85) {
    throw new LayerOneMapConfigError(`caveFloorRatio 必须在 0.2～0.85 之间：${config.caveFloorRatio}`);
  }
  if (config.caveSmoothSteps < 1) throw new LayerOneMapConfigError('caveSmoothSteps 至少 1');
  if (config.minBlobTiles < 1) throw new LayerOneMapConfigError('minBlobTiles 至少 1');
  if (config.maxAttempts < 0) throw new LayerOneMapConfigError('maxAttempts 不能为负');

  const usableWidth = config.widthTiles - config.marginTiles * 2;
  const usableHeight = config.heightTiles - config.marginTiles * 2;
  const minRegionTiles = config.regionInsetTiles * 2 + 5;
  if (usableWidth < minRegionTiles * 2 || usableHeight < minRegionTiles * 2) {
    throw new LayerOneMapConfigError(
      `地图过小，无法容纳区域与通路：可用 ${usableWidth}×${usableHeight}，单侧至少 ${minRegionTiles * 2}`,
    );
  }

  const counts: Record<RegionKind, number> = { supply: 0, explore: 0, boss: 0 };
  const seen = new Set<string>();
  for (const region of config.regions) {
    if (seen.has(region.id)) throw new LayerOneMapConfigError(`区域 id 重复：${region.id}`);
    seen.add(region.id);
    counts[region.kind] += 1;
    if (region.x < 0 || region.y < 0 || region.width <= 0 || region.height <= 0) {
      throw new LayerOneMapConfigError(`区域归一化坐标非法：${region.id}`);
    }
    if (region.x + region.width > 1 || region.y + region.height > 1) {
      throw new LayerOneMapConfigError(`区域归一化坐标越出 0..1：${region.id}`);
    }
    const rect = layerOneRectFor(region, config);
    if (
      rect.xTiles < config.marginTiles ||
      rect.yTiles < config.marginTiles ||
      rect.xTiles + rect.widthTiles > config.widthTiles - config.marginTiles ||
      rect.yTiles + rect.heightTiles > config.heightTiles - config.marginTiles
    ) {
      throw new LayerOneMapConfigError(
        `区域越出安全边界：${region.id} → (${rect.xTiles},${rect.yTiles}) ${rect.widthTiles}×${rect.heightTiles}`,
      );
    }
    if (rect.widthTiles < minRegionTiles || rect.heightTiles < minRegionTiles) {
      throw new LayerOneMapConfigError(
        `区域过小，无法容纳洞穴与通路：${region.id} → ${rect.widthTiles}×${rect.heightTiles}，至少 ${minRegionTiles}`,
      );
    }
  }
  if (counts.supply !== 1) throw new LayerOneMapConfigError(`补给区必须恰好 1 个，当前 ${counts.supply}`);
  if (counts.explore < 1) throw new LayerOneMapConfigError('至少需要 1 个探索区');
  if (counts.boss !== 1) throw new LayerOneMapConfigError(`Boss 场必须恰好 1 个，当前 ${counts.boss}`);

  const rects = config.regions.map((region) => ({ id: region.id, rect: layerOneRectFor(region, config) }));
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i];
      const b = rects[j];
      if (a && b && rectsOverlap(a.rect, b.rect)) {
        throw new LayerOneMapConfigError(`区域互相重叠：${a.id} 与 ${b.id}`);
      }
    }
  }

  for (const link of config.routes) {
    if (!seen.has(link.from) || !seen.has(link.to)) {
      throw new LayerOneMapConfigError(`主路线引用未知区域：${link.from} → ${link.to}`);
    }
    if (link.from === link.to) throw new LayerOneMapConfigError(`主路线自环：${link.from}`);
  }
  if (config.enemies.enemyIds.length === 0) throw new LayerOneMapConfigError('敌人分布缺少 enemyIds');
  if (config.enemies.perExploreRegion < 0 || config.enemies.inBossField < 0) {
    throw new LayerOneMapConfigError('敌人分布数量不能为负');
  }
  const lake = config.lakes;
  if (lake.minWidthTiles < 2 || lake.minHeightTiles < 2) throw new LayerOneMapConfigError('深水湖最小尺寸至少 2×2');
  if (lake.minWidthTiles > lake.maxWidthTiles || lake.minHeightTiles > lake.maxHeightTiles) {
    throw new LayerOneMapConfigError('深水湖最大尺寸不能小于最小尺寸');
  }
  if (lake.chancePerExploreRegion < 0 || lake.chancePerExploreRegion > 1) {
    throw new LayerOneMapConfigError('chancePerExploreRegion 必须在 0..1');
  }
  if (config.decorPerExploreRegion < 0) throw new LayerOneMapConfigError('装饰数量不能为负');
  if (config.resourcePointsPerExploreRegion < 0) throw new LayerOneMapConfigError('资源点位数量不能为负');
  if (config.shallowPuddleTiles < 0) throw new LayerOneMapConfigError('浅滩格数不能为负');
  if (config.minRegionOpenRatio <= 0 || config.minRegionOpenRatio > 1) {
    throw new LayerOneMapConfigError(`minRegionOpenRatio 必须在 (0,1]：${config.minRegionOpenRatio}`);
  }
}

/** 归一化模板 → 实际格数矩形（左上含、右下不含）。 */
export function layerOneRectFor(region: RegionTemplate, config: LayerOneMapConfig): TileRect {
  return {
    xTiles: Math.round(region.x * config.widthTiles),
    yTiles: Math.round(region.y * config.heightTiles),
    widthTiles: Math.round(region.width * config.widthTiles),
    heightTiles: Math.round(region.height * config.heightTiles),
  };
}

export function rectsOverlap(a: TileRect, b: TileRect): boolean {
  return (
    a.xTiles < b.xTiles + b.widthTiles &&
    b.xTiles < a.xTiles + a.widthTiles &&
    a.yTiles < b.yTiles + b.heightTiles &&
    b.yTiles < a.yTiles + a.heightTiles
  );
}

export function rectCenter(rect: TileRect): TilePoint {
  return {
    xTiles: rect.xTiles + Math.floor(rect.widthTiles / 2),
    yTiles: rect.yTiles + Math.floor(rect.heightTiles / 2),
  };
}

export function rectContains(rect: TileRect, point: TilePoint): boolean {
  return (
    point.xTiles >= rect.xTiles &&
    point.xTiles < rect.xTiles + rect.widthTiles &&
    point.yTiles >= rect.yTiles &&
    point.yTiles < rect.yTiles + rect.heightTiles
  );
}

/** 世界像素尺寸：相机边界、物理边界与地图边界统一从这里取。 */
export function layerOneWorldPixels(config: LayerOneMapConfig): { width: number; height: number } {
  return {
    width: config.widthTiles * config.tileSize,
    height: config.heightTiles * config.tileSize,
  };
}

export function layerOneEnemyTotal(config: LayerOneMapConfig): number {
  const exploreRegions = config.regions.filter((region) => region.kind === 'explore').length;
  return exploreRegions * config.enemies.perExploreRegion + config.enemies.inBossField;
}

export function layerOneRegionById(config: LayerOneMapConfig, kind: RegionKind): RegionTemplate {
  const region = config.regions.find((entry) => entry.kind === kind);
  if (!region) throw new LayerOneMapConfigError(`配置缺少 ${kind} 区域`);
  return region;
}

function requirePositiveInt(value: number, label: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new LayerOneMapConfigError(`${label} 必须是正整数：${value}`);
  }
}
