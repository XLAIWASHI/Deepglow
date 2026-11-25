import { describe, expect, it } from 'vitest';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';
import { FIRST_LAYER_MAP_CONFIG } from '../src/systems/map/mapConfig';
import { distributeThemes, getThemeAt, getThemeTint, type EcologicalTheme } from '../src/systems/map/themeDistribution';
import { biomeSurfaceAt } from '../src/systems/map/biomeSurface';
import { TileCellGrid, CELL_FLOOR, CELL_WALL } from '../src/systems/map/caveCarver';
import { SeededRng } from '../src/systems/map/seededRandom';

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

  it('正式地图包含沙滩、苔藓和草地式生态斑块', () => {
    for (const seed of [42, 7, 99, 20261123, 1, 5]) {
      const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
      expect(result.themes.regions.length).toBeGreaterThanOrEqual(3);
      expect(result.surface.counts.sand).toBeGreaterThan(0);
      expect(result.surface.counts.moss).toBeGreaterThan(100);
      expect(result.surface.counts.grass).toBeGreaterThan(20);
      expect(result.surface.decorClusters.length).toBeGreaterThan(10);
      for (const cluster of result.surface.decorClusters) {
        expect(['moss', 'grass']).toContain(biomeSurfaceAt(result.surface, cluster.point.xTiles, cluster.point.yTiles));
      }
    }
  });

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
