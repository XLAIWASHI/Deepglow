import { describe, expect, it } from 'vitest';
import caveData from '../src/data/levels/cave.json';
import terrainData from '../src/data/gameplay/terrain.json';
import type { TerrainFile } from '../src/types/gameplay';
import type { LevelFile } from '../src/types/level';
import { countReachable, reachableMask, validateConnectivity } from '../src/systems/map/connectivity';
import {
  FIRST_LAYER_MAP_CONFIG,
  LayerOneMapConfigError,
  layerOneEnemyTotal,
  layerOneRectFor,
  layerOneWorldPixels,
  validateLayerOneMapConfig,
  type LayerOneMapConfig,
} from '../src/systems/map/mapConfig';
import {
  LAYER_ONE_FALLBACK_SEED,
  generateLayerOneMap,
  type LayerOneMapResult,
} from '../src/systems/map/layerOneGenerator';
import { TerrainGrid } from '../src/systems/map/TerrainGrid';
import { TILE_SIZE } from '../src/game/scaling';

/**
 * 模块 2/2b 验收：正式第一层「配置驱动 + 固定主路线 + 区域内随机挖空」的生成契约。
 * 断言一律从配置取值，不写死 176/100；地图尺寸只出现在配置常量里。
 */

const TERRAIN_ENTRIES = (terrainData as unknown as TerrainFile).entries;
const CAVE_FILE = caveData as unknown as LevelFile;
const CAVE_TEST = CAVE_FILE.entries.find((entry) => entry.id === 'cave_test');

/** 生成结果按运行期同一套口径重建地形网格，验证产出的 level 真的可玩。 */
function runtimeGrid(result: LayerOneMapResult): TerrainGrid {
  return new TerrainGrid(result.level, TERRAIN_ENTRIES);
}

function withConfig(overrides: Partial<LayerOneMapConfig>): LayerOneMapConfig {
  return { ...FIRST_LAYER_MAP_CONFIG, ...overrides };
}

const SEEDS = [1, 2, 42, 777, FIRST_LAYER_MAP_CONFIG.defaultSeed, 999_999, 123_456_789];

describe('第一层地图配置', () => {
  it('默认配置通过自身校验，尺寸与区域数量互相自洽', () => {
    expect(() => validateLayerOneMapConfig(FIRST_LAYER_MAP_CONFIG)).not.toThrow();
    expect(FIRST_LAYER_MAP_CONFIG.tileSize).toBe(TILE_SIZE);
    expect(FIRST_LAYER_MAP_CONFIG.regions.filter((region) => region.kind === 'supply')).toHaveLength(1);
    expect(FIRST_LAYER_MAP_CONFIG.regions.filter((region) => region.kind === 'explore').length).toBeGreaterThanOrEqual(3);
    expect(FIRST_LAYER_MAP_CONFIG.regions.filter((region) => region.kind === 'boss')).toHaveLength(1);
  });

  it('世界像素尺寸由配置宽高与 tile 尺寸算出', () => {
    const config = withConfig({ widthTiles: 120, heightTiles: 70 });
    expect(layerOneWorldPixels(config)).toEqual({
      width: 120 * TILE_SIZE,
      height: 70 * TILE_SIZE,
    });
    expect(layerOneWorldPixels(FIRST_LAYER_MAP_CONFIG)).toEqual({
      width: FIRST_LAYER_MAP_CONFIG.widthTiles * TILE_SIZE,
      height: FIRST_LAYER_MAP_CONFIG.heightTiles * TILE_SIZE,
    });
  });

  it('过小地图与越界区域被拒绝', () => {
    expect(() => validateLayerOneMapConfig(withConfig({ widthTiles: 24, heightTiles: 16 }))).toThrow(
      LayerOneMapConfigError,
    );
    expect(() =>
      validateLayerOneMapConfig(
        withConfig({ regions: [{ ...FIRST_LAYER_MAP_CONFIG.regions[0]!, x: 0.9, width: 0.2 } ] }),
      ),
    ).toThrow(LayerOneMapConfigError);
    expect(() => validateLayerOneMapConfig(withConfig({ caveFloorRatio: 0.95 }))).toThrow(
      LayerOneMapConfigError,
    );
  });

  it('区域模板在配置宽高下留有腔体膨胀所需的最小间隙', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    expect(config.minRegionGapTiles).toBeGreaterThan(0);
    for (const region of config.regions) {
      const rect = layerOneRectFor(region, config);
      expect(rect.widthTiles).toBeGreaterThanOrEqual(config.corridorWidthTiles * 2 + 1);
      expect(rect.heightTiles).toBeGreaterThanOrEqual(config.corridorWidthTiles * 2 + 1);
    }
  });

  it('区域分离轴间隙低于 minRegionGapTiles 时被拒绝，收紧到 0 后通过', () => {
    const template = (id: string) => FIRST_LAYER_MAP_CONFIG.regions.find((region) => region.id === id)!;
    const crowded: LayerOneMapConfig = {
      ...FIRST_LAYER_MAP_CONFIG,
      regions: [
        { ...template('supply'), x: 0.1, y: 0.1, width: 0.3, height: 0.3 },
        { ...template('boss_field'), x: 0.1, y: 0.42, width: 0.3, height: 0.3 },
        { ...template('explore_west'), x: 0.6, y: 0.1, width: 0.3, height: 0.3, hasTerminal: true },
      ],
      routes: [
        { from: 'supply', to: 'boss_field' },
        { from: 'boss_field', to: 'explore_west' },
      ],
    };
    expect(() => validateLayerOneMapConfig(crowded)).toThrow(LayerOneMapConfigError);
    expect(() => validateLayerOneMapConfig({ ...crowded, minRegionGapTiles: 0 })).not.toThrow();
  });

  it('敌人数总量由配置的区域数与分布数量推出', () => {
    const exploreRegions = FIRST_LAYER_MAP_CONFIG.regions.filter(
      (region) => region.kind === 'explore',
    ).length;
    expect(layerOneEnemyTotal(FIRST_LAYER_MAP_CONFIG)).toBe(
      exploreRegions * FIRST_LAYER_MAP_CONFIG.enemies.perExploreRegion +
        FIRST_LAYER_MAP_CONFIG.enemies.inBossField,
    );
  });
});

describe('第一层地图生成：多 seed 验收', () => {
  it.each(SEEDS)('种子 %i 的地图尺寸、区域与点位符合配置', (seed) => {
    const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
    const config = FIRST_LAYER_MAP_CONFIG;
    expect(result.failures).toEqual([]);
    expect(result.usedFallback).toBe(false);
    expect(result.level.width_tiles).toBe(config.widthTiles);
    expect(result.level.height_tiles).toBe(config.heightTiles);
    expect(result.level.tile_size).toBe(config.tileSize);
    expect(result.level.rows).toHaveLength(config.heightTiles);
    for (const row of result.level.rows) expect(row).toHaveLength(config.widthTiles);
    expect(result.regions).toHaveLength(config.regions.length);
    expect(result.terminals).toHaveLength(
      config.regions.filter((region) => region.hasTerminal).length,
    );
    expect(countReachable(reachableMask(runtimeGrid(result), result.level.spawn.x_tiles, result.level.spawn.y_tiles))).toBe(
      result.reachableTiles,
    );
  });

  it.each(SEEDS)('种子 %i 的出生点可达三终端、Boss 场入口与关键点位', (seed) => {
    const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
    const grid = runtimeGrid(result);
    const required = [
      { label: '补给点', ...result.supplyChest },
      { label: '治疗点', ...result.healPoint },
      { label: 'Boss 场入口', ...result.bossGate },
      { label: 'Boss 场中心', ...result.regions.find((region) => region.kind === 'boss')!.center },
      ...result.terminals.map((terminal, index) => ({ label: `终端 ${index + 1}`, ...terminal })),
      ...result.resourcePoints.map((point, index) => ({ label: `资源点 ${index + 1}`, ...point })),
      ...result.encounters.map((enc, index) => ({
        label: `遭遇点 ${index + 1}`,
        xTiles: enc.x_tiles,
        yTiles: enc.y_tiles,
      })),
    ];
    const report = validateConnectivity(
      grid,
      { label: '出生点', xTiles: result.spawn.xTiles, yTiles: result.spawn.yTiles },
      required,
    );
    expect(report.failures).toEqual([]);
  });

  it.each(SEEDS)('种子 %i 的主路线把区域中心两两连通', (seed) => {
    const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
    const grid = runtimeGrid(result);
    const mask = reachableMask(grid, result.spawn.xTiles, result.spawn.yTiles);
    for (const region of result.regions) {
      const packed = region.center.yTiles * grid.widthTiles + region.center.xTiles;
      expect(mask[packed], `${region.id} 中心`).toBe(1);
    }
  });

  it('敌人、装饰与资源点位数量符合配置', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const result = generateLayerOneMap(config, 4242);
    expect(result.encounters).toHaveLength(layerOneEnemyTotal(config));
    expect(result.resourcePoints).toHaveLength(
      config.regions.filter((region) => region.kind === 'explore').length *
        config.resourcePointsPerExploreRegion,
    );
    const decor = result.level.object_placements.filter((placement) =>
      placement.instance_id.startsWith('decor_'),
    );
    expect(decor).toHaveLength(
      config.regions.filter((region) => region.kind === 'explore').length *
        config.decorPerExploreRegion,
    );
    expect(result.level.object_placements.some((p) => p.instance_id === 'supply_chest')).toBe(true);
    for (const encounter of result.level.encounters) {
      expect(config.enemies.enemyIds).toContain(encounter.enemy_ids[0]);
      expect(encounter.repeatable).toBe(false);
    }
  });

  it('关键点位不落在深水或墙内，且都在地图边界以内', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const result = generateLayerOneMap(config, 555);
    const grid = runtimeGrid(result);
    const points = [
      result.spawn,
      result.supplyChest,
      result.healPoint,
      result.bossGate,
      ...result.terminals,
      ...result.resourcePoints,
    ];
    for (const point of points) {
      expect(point.xTiles).toBeGreaterThanOrEqual(config.marginTiles);
      expect(point.yTiles).toBeGreaterThanOrEqual(config.marginTiles);
      expect(point.xTiles).toBeLessThan(config.widthTiles - config.marginTiles);
      expect(point.yTiles).toBeLessThan(config.heightTiles - config.marginTiles);
      expect(grid.terrainIdAt(point.xTiles, point.yTiles)).not.toBe('deep_water');
      expect(grid.isWalkable(point.xTiles, point.yTiles)).toBe(true);
    }
  });

  it('四周 marginTiles 环恒为墙，通路端点贴边也不会把边界挖穿', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const result = generateLayerOneMap(config, 60_606);
    expect(result.failures).toEqual([]);
    const grid = runtimeGrid(result);
    for (let x = 0; x < config.widthTiles; x += 1) {
      for (let ring = 0; ring < config.marginTiles; ring += 1) {
        expect(grid.terrainIdAt(x, ring)).toBe('wall');
        expect(grid.terrainIdAt(x, config.heightTiles - 1 - ring)).toBe('wall');
      }
    }
    for (let y = 0; y < config.heightTiles; y += 1) {
      for (let ring = 0; ring < config.marginTiles; ring += 1) {
        expect(grid.terrainIdAt(ring, y)).toBe('wall');
        expect(grid.terrainIdAt(config.widthTiles - 1 - ring, y)).toBe('wall');
      }
    }
  });
});

describe('第一层地图生成：确定性与回退', () => {
  it('相同 seed 多次生成完全一致', () => {
    for (const seed of SEEDS) {
      const a = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
      const b = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
      expect(b.level.rows).toEqual(a.level.rows);
      expect(b.level.encounters).toEqual(a.level.encounters);
      expect(b.level.object_placements).toEqual(a.level.object_placements);
      expect(b.terminals).toEqual(a.terminals);
      expect(b.seed).toBe(seed);
    }
  });

  it('不同 seed 产生不同布局', () => {
    const rows = SEEDS.map((seed) => generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed).level.rows.join('|'));
    expect(new Set(rows).size).toBe(rows.length);
  });

  it('尝试次数耗尽时回退到固定布局，且回退布局自身可玩', () => {
    const fallback = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, 7, { maxAttempts: 0 });
    expect(fallback.usedFallback).toBe(true);
    expect(fallback.attempts).toBe(0);
    expect(fallback.failures).toEqual([]);
    expect(fallback.encounters).toHaveLength(layerOneEnemyTotal(FIRST_LAYER_MAP_CONFIG));

    // 回退布局与种子无关：换 seed 也得到同一张固定图。
    const other = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, 99, { maxAttempts: 0 });
    expect(other.level.rows).toEqual(fallback.level.rows);

    const grid = runtimeGrid(fallback);
    const report = validateConnectivity(
      grid,
      { label: '出生点', ...fallback.spawn },
      [
        { label: '补给点', ...fallback.supplyChest },
        { label: '治疗点', ...fallback.healPoint },
        { label: 'Boss 场入口', ...fallback.bossGate },
        ...fallback.terminals.map((terminal, index) => ({ label: `终端 ${index + 1}`, ...terminal })),
      ],
    );
    expect(report.failures).toEqual([]);
    expect(report.reachableTiles).toBeGreaterThan(0);
  });

  it('回退布局使用常量种子，不消耗本局随机', () => {
    const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, LAYER_ONE_FALLBACK_SEED, { maxAttempts: 0 });
    expect(result.usedFallback).toBe(true);
  });

  it('探索区会出现深水湖，但主路线始终连通', () => {
    let lakeSeeds = 0;
    for (const seed of SEEDS) {
      const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
      if (result.counts.deepWaterTiles > 0) lakeSeeds += 1;
      expect(result.failures).toEqual([]);
    }
    expect(lakeSeeds).toBeGreaterThan(0);
  });
});

describe('第一层地图生成：尺寸跟随配置', () => {
  const resized = [
    { widthTiles: 120, heightTiles: 70 },
    { widthTiles: 200, heightTiles: 110 },
  ];

  it.each(resized)('$widthTiles×$heightTiles 只需要改配置即可生成并通过校验', ({ widthTiles, heightTiles }) => {
    const config = withConfig({ widthTiles, heightTiles });
    const result = generateLayerOneMap(config, 31_337);
    expect(result.failures).toEqual([]);
    expect(result.level.width_tiles).toBe(widthTiles);
    expect(result.level.height_tiles).toBe(heightTiles);
    expect(result.level.rows).toHaveLength(heightTiles);
    for (const row of result.level.rows) expect(row).toHaveLength(widthTiles);
    const grid = runtimeGrid(result);
    expect(grid.widthTiles).toBe(widthTiles);
    expect(grid.heightTiles).toBe(heightTiles);
    expect(layerOneWorldPixels(config)).toEqual({ width: widthTiles * TILE_SIZE, height: heightTiles * TILE_SIZE });
    const report = validateConnectivity(
      grid,
      { label: '出生点', ...result.spawn },
      [
        { label: 'Boss 场入口', ...result.bossGate },
        ...result.terminals.map((terminal, index) => ({ label: `终端 ${index + 1}`, ...terminal })),
      ],
    );
    expect(report.failures).toEqual([]);
  });

  it('改回默认配置后地图尺寸回到配置声明的 176×100', () => {
    expect(FIRST_LAYER_MAP_CONFIG.widthTiles).toBe(176);
    expect(FIRST_LAYER_MAP_CONFIG.heightTiles).toBe(100);
    const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, 31_337);
    expect(result.level.width_tiles).toBe(FIRST_LAYER_MAP_CONFIG.widthTiles);
    expect(result.level.height_tiles).toBe(FIRST_LAYER_MAP_CONFIG.heightTiles);
  });
});

describe('cave_test 沙盒回归图不受正式地图配置影响', () => {
  it('cave_test 尺寸来自 levels/cave.json，与第一层配置无关', () => {
    expect(CAVE_TEST).toBeDefined();
    expect(CAVE_TEST!.width_tiles).toBe(64);
    expect(CAVE_TEST!.height_tiles).toBe(36);
    expect(CAVE_TEST!.id).not.toBe(FIRST_LAYER_MAP_CONFIG.id);

    const config = withConfig({ widthTiles: 150, heightTiles: 80 });
    const other = generateLayerOneMap(config, 1);
    expect(CAVE_FILE.entries.find((entry) => entry.id === 'cave_test')!.width_tiles).toBe(64);
    expect(other.level.width_tiles).toBe(150);
    expect(other.level.height_tiles).toBe(80);
  });

  it('cave_test 自身的连通性仍可运行期校验', () => {
    const cave = CAVE_TEST!;
    const grid = new TerrainGrid(cave, TERRAIN_ENTRIES);
    expect(grid.isWalkable(cave.spawn.x_tiles, cave.spawn.y_tiles)).toBe(true);
    expect(countReachable(reachableMask(grid, cave.spawn.x_tiles, cave.spawn.y_tiles))).toBeGreaterThan(50);
  });
});
