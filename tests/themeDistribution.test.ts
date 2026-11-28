import { describe, expect, it } from 'vitest';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';
import { FIRST_LAYER_MAP_CONFIG, layerOneDensityCount } from '../src/systems/map/mapConfig';
import { distributeThemes, getThemeAt, getThemeTint, type EcologicalTheme } from '../src/systems/map/themeDistribution';
import { biomeSurfaceAt, normalizedWaterMoisture, planBiomeSurfaces } from '../src/systems/map/biomeSurface';
import { TileCellGrid, CELL_FLOOR, CELL_SHALLOW_WATER, CELL_WALL } from '../src/systems/map/caveCarver';
import { SeededRng } from '../src/systems/map/seededRandom';
import { distToWater, WATER_DISTANCE_UNREACHABLE } from '../src/systems/map/connectivity';

function floorGrid(): TileCellGrid {
  return new TileCellGrid(256, 144, CELL_FLOOR);
}

describe('D38 生态主题与地表', () => {
  it('主题分布生成 3–5 个有效区域', () => {
    const distribution = distributeThemes(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const validThemes: EcologicalTheme[] = ['dark_rock', 'luminous_fungus', 'underground_water'];
    expect(distribution.regions.length).toBeGreaterThanOrEqual(3);
    expect(distribution.regions.length).toBeLessThanOrEqual(5);
    for (const region of distribution.regions) {
      expect(validThemes).toContain(region.theme);
      expect(region.bounds.xTiles).toBeGreaterThanOrEqual(0);
      expect(region.bounds.yTiles).toBeGreaterThanOrEqual(0);
      expect(region.bounds.xTiles + region.bounds.widthTiles).toBeLessThanOrEqual(256);
      expect(region.bounds.yTiles + region.bounds.heightTiles).toBeLessThanOrEqual(144);
    }
  });

  it('getThemeAt 返回逐格主主题，越界返回 null', () => {
    const distribution = distributeThemes(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const first = distribution.regions[0];
    expect(first).toBeDefined();
    expect(getThemeAt(distribution, first?.center.xTiles ?? -1, first?.center.yTiles ?? -1)).not.toBeNull();
    expect(getThemeAt(distribution, -1, 0)).toBeNull();
    const empty = { widthTiles: 256, heightTiles: 144, regions: [], cells: new Uint8Array(0) };
    expect(getThemeAt(empty, 100, 100)).toBeNull();
  });

  it('噪声边界不是完整矩形覆盖', () => {
    const distribution = distributeThemes(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    expect(distribution.regions.length).toBeGreaterThan(0);
    for (const region of distribution.regions) {
      let outsideTheme = 0;
      for (let y = region.bounds.yTiles; y < region.bounds.yTiles + region.bounds.heightTiles; y += 1) {
        for (let x = region.bounds.xTiles; x < region.bounds.xTiles + region.bounds.widthTiles; x += 1) {
          if (getThemeAt(distribution, x, y) !== region.theme) outsideTheme += 1;
        }
      }
      expect(outsideTheme).toBeGreaterThan(0);
    }
  });

  it('主题只贴在可行走格，不覆盖墙体', () => {
    const grid = new TileCellGrid(80, 60, CELL_WALL);
    for (let y = 15; y < 45; y += 1) for (let x = 20; x < 60; x += 1) grid.setCell(x, y, CELL_FLOOR);
    const distribution = distributeThemes(grid, FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    expect(distribution.regions.length).toBeGreaterThan(0);
    for (let y = 0; y < grid.heightTiles; y += 1) {
      for (let x = 0; x < grid.widthTiles; x += 1) {
        if (grid.cellAt(x, y) === CELL_WALL) expect(distribution.cells[y * grid.widthTiles + x]).toBe(255);
      }
    }
  });

  it('getThemeTint 返回有效颜色值', () => {
    const themes: EcologicalTheme[] = ['dark_rock', 'luminous_fungus', 'underground_water'];
    for (const theme of themes) {
      const tint = getThemeTint(theme);
      expect(tint).toBeGreaterThanOrEqual(0);
      expect(tint).toBeLessThanOrEqual(0xffffff);
    }
  });

  it('同 seed 主题分布完全一致', () => {
    const a = distributeThemes(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const b = distributeThemes(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('不同 seed 主题分布不同', () => {
    const a = distributeThemes(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const b = distributeThemes(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(99));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });

  it('I29：水边不铺沙滩——紧贴水格的地面与远处地面一样只取岩/苔/草，水格仍是 water', () => {
    const grid = new TileCellGrid(9, 9, CELL_FLOOR);
    grid.setCell(4, 4, CELL_SHALLOW_WATER);
    const themes = { widthTiles: 9, heightTiles: 9, regions: [], cells: new Uint8Array(81).fill(255) };
    // 湿度权重拉满：近水格的生态等级一定被抬高，若仍有沙滩分支，近水带会首先变成 sand。
    const config = {
      ...FIRST_LAYER_MAP_CONFIG,
      ecology: { ...FIRST_LAYER_MAP_CONFIG.ecology, waterMoistureWeight: 1 },
    };
    const distance = distToWater(grid, [{ xTiles: 4, yTiles: 4 }]);
    const surface = planBiomeSurfaces(grid, themes, distance, config, new SeededRng(42));
    expect(surface.counts.sand).toBe(0);
    expect(biomeSurfaceAt(surface, 4, 4)).toBe('water');
    for (let y = 0; y < grid.heightTiles; y += 1) {
      for (let x = 0; x < grid.widthTiles; x += 1) {
        if (x === 4 && y === 4) continue;
        expect(['rock', 'moss', 'grass']).toContain(biomeSurfaceAt(surface, x, y));
      }
    }
    // 紧邻水格（湿度≈1）在湿度权重 1 下必然被抬到草地：证明水边接的是草，而不是沙。
    expect(biomeSurfaceAt(surface, 4, 3)).toBe('grass');
    expect(biomeSurfaceAt(surface, 5, 4)).toBe('grass');
  });

  it('归一化湿度随距离衰减，不可达与越界为 0', () => {
    const source = { widthTiles: 5, heightTiles: 1, isWalkable: () => true };
    const field = distToWater(source, [{ xTiles: 0, yTiles: 0 }]);
    const ecology = FIRST_LAYER_MAP_CONFIG.ecology;
    expect(normalizedWaterMoisture(field, 0, 0, ecology)).toBe(1);
    expect(normalizedWaterMoisture(field, 4, 0, ecology)).toBe(0.75);
    expect(normalizedWaterMoisture(field, 99, 0, ecology)).toBe(0);
    const unreachable = distToWater(source, []);
    expect(unreachable.distanceAt(2, 0)).toBe(WATER_DISTANCE_UNREACHABLE);
    expect(normalizedWaterMoisture(unreachable, 2, 0, ecology)).toBe(0);
  });

  it('距水湿度与 coarse/fine 噪声共同提升生态等级，不覆盖噪声差异', () => {
    const grid = new TileCellGrid(32, 4, CELL_FLOOR);
    grid.setCell(0, 0, CELL_SHALLOW_WATER);
    const themes = { widthTiles: 32, heightTiles: 4, regions: [], cells: new Uint8Array(128).fill(255) };
    const config = {
      ...FIRST_LAYER_MAP_CONFIG,
      ecology: {
        ...FIRST_LAYER_MAP_CONFIG.ecology,
        waterDistanceScaleTiles: 8,
        waterMoistureWeight: 0.4,
        mossThreshold: 0.65,
        grassThreshold: 0.85,
      },
    };
    const wet = planBiomeSurfaces(grid, themes, distToWater(grid, [{ xTiles: 0, yTiles: 0 }]), config, new SeededRng(42));
    const dry = planBiomeSurfaces(grid, themes, distToWater(grid, []), config, new SeededRng(42));
    const rank = { rock: 0, sand: 0, moss: 1, grass: 2, water: 0, wall: 0 } as const;
    let changed = 0;
    for (let y = 0; y < grid.heightTiles; y += 1) {
      for (let x = 1; x <= 8; x += 1) {
        const wetSurface = biomeSurfaceAt(wet, x, y) ?? 'rock';
        const drySurface = biomeSurfaceAt(dry, x, y) ?? 'rock';
        expect(rank[wetSurface]).toBeGreaterThanOrEqual(rank[drySurface]);
        if (rank[wetSurface] > rank[drySurface]) changed += 1;
      }
    }
    expect(changed).toBeGreaterThan(0);
  });

  it('正式地图只有苔藓、草地与岩面生态斑块，没有沙滩（I29），且近水地面与水格直接相接', () => {
    for (const seed of [42, 7, 99, 20261123, 1, 5, 8]) {
      const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
      expect(result.themes.regions.length).toBeGreaterThanOrEqual(3);
      expect(result.surface.counts.sand).toBe(0);
      let shoreFloor = 0;
      for (let y = 0; y < result.level.height_tiles; y += 1) {
        const row = result.level.rows[y] ?? '';
        for (let x = 0; x < row.length; x += 1) {
          const surface = biomeSurfaceAt(result.surface, x, y);
          expect(surface).not.toBe('sand');
          if (row[x] === '.' && result.distToWater.distanceAt(x, y) === 1) {
            shoreFloor += 1;
            expect(['rock', 'moss', 'grass']).toContain(surface);
          }
        }
      }
      expect(shoreFloor).toBeGreaterThan(0);
      expect(result.surface.counts.moss).toBeGreaterThan(100);
      expect(result.surface.counts.grass).toBeGreaterThan(20);
      expect(
        result.surface.counts.rock + result.surface.counts.sand + result.surface.counts.moss + result.surface.counts.grass +
          result.surface.counts.water,
        // 用户 11-28 09:47 批准的规则变化：正式图大水体里会有深水（不可走，但地表仍记为 water），所以加上深水格。
      ).toBe(result.counts.walkableTiles + result.counts.deepWaterTiles);
      const averageClusterSize = (
        FIRST_LAYER_MAP_CONFIG.ecology.decorClusterSize[0] + FIRST_LAYER_MAP_CONFIG.ecology.decorClusterSize[1]
      ) / 2;
      const maxClusters = Math.ceil(layerOneDensityCount(FIRST_LAYER_MAP_CONFIG, FIRST_LAYER_MAP_CONFIG.content.decorPerThousandTiles) / averageClusterSize);
      expect(result.surface.decorClusters.length).toBeLessThanOrEqual(maxClusters);
      expect(result.surface.decorClusters.length).toBeGreaterThan(10);
      for (const cluster of result.surface.decorClusters) {
        expect(['moss', 'grass']).toContain(biomeSurfaceAt(result.surface, cluster.point.xTiles, cluster.point.yTiles));
      }
    }
    // I51：7 个 seed × 逐格断言，正常全量 3.1–4.2s，离默认 5s 太近、并发重跑时超时；放宽到 20s（不改断言）。
  }, 20_000);

  it('装饰定义按生态地表选取，荧光菌林使用蘑菇', () => {
    const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, 42);
    const mushrooms = result.level.object_placements.filter((placement) => placement.definition_id === 'glow_mushroom');
    expect(mushrooms.length).toBeGreaterThan(10);
  });

  it('回退布局不分配主题与生态地表', () => {
    const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, 42, { maxAttempts: 0 });
    expect(result.usedFallback).toBe(true);
    expect(result.themes.regions).toHaveLength(0);
    expect(result.surface.cells).toHaveLength(0);
    expect(result.surface.decorClusters).toHaveLength(0);
  });
});
