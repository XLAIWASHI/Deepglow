import { describe, expect, it } from 'vitest';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';
import { FIRST_LAYER_MAP_CONFIG } from '../src/systems/map/mapConfig';
import { distributeThemes, getThemeAt, getThemeTint, type EcologicalTheme } from '../src/systems/map/themeDistribution';
import { TileCellGrid, CELL_WALL } from '../src/systems/map/caveCarver';
import { SeededRng } from '../src/systems/map/seededRandom';

describe('Step F 生态主题', () => {
  it('主题分布生成 3-5 个区域', () => {
    const grid = new TileCellGrid(256, 144, CELL_WALL);
    const rng = new SeededRng(42);
    const distribution = distributeThemes(grid, FIRST_LAYER_MAP_CONFIG, rng);
    
    expect(distribution.regions.length).toBeGreaterThanOrEqual(3);
    expect(distribution.regions.length).toBeLessThanOrEqual(5);
  });

  it('每个区域都有有效的主题类型', () => {
    const grid = new TileCellGrid(256, 144, CELL_WALL);
    const rng = new SeededRng(42);
    const distribution = distributeThemes(grid, FIRST_LAYER_MAP_CONFIG, rng);
    
    const validThemes: EcologicalTheme[] = ['dark_rock', 'luminous_fungus', 'underground_water'];
    for (const region of distribution.regions) {
      expect(validThemes).toContain(region.theme);
    }
  });

  it('区域边界在地图范围内', () => {
    const grid = new TileCellGrid(256, 144, CELL_WALL);
    const rng = new SeededRng(42);
    const distribution = distributeThemes(grid, FIRST_LAYER_MAP_CONFIG, rng);
    
    for (const region of distribution.regions) {
      const { bounds } = region;
      expect(bounds.xTiles).toBeGreaterThanOrEqual(0);
      expect(bounds.yTiles).toBeGreaterThanOrEqual(0);
      expect(bounds.xTiles + bounds.widthTiles).toBeLessThanOrEqual(256);
      expect(bounds.yTiles + bounds.heightTiles).toBeLessThanOrEqual(144);
    }
  });

  it('getThemeAt 返回覆盖该格的主题', () => {
    const grid = new TileCellGrid(256, 144, CELL_WALL);
    const rng = new SeededRng(42);
    const distribution = distributeThemes(grid, FIRST_LAYER_MAP_CONFIG, rng);
    
    // 取第一个区域的中心点
    const firstRegion = distribution.regions[0];
    if (!firstRegion) {
      expect.fail('应该至少有一个区域');
    }
    
    const centerX = firstRegion.bounds.xTiles + Math.floor(firstRegion.bounds.widthTiles / 2);
    const centerY = firstRegion.bounds.yTiles + Math.floor(firstRegion.bounds.heightTiles / 2);
    
    const theme = getThemeAt(distribution, centerX, centerY);
    expect(theme).toBe(firstRegion.theme);
  });

  it('getThemeAt 对未被覆盖的格返回 null', () => {
    const distribution = { regions: [] };
    const theme = getThemeAt(distribution, 100, 100);
    expect(theme).toBeNull();
  });

  it('getThemeTint 返回有效的颜色值', () => {
    const themes: EcologicalTheme[] = ['dark_rock', 'luminous_fungus', 'underground_water'];
    for (const theme of themes) {
      const tint = getThemeTint(theme);
      expect(typeof tint).toBe('number');
      expect(tint).toBeGreaterThanOrEqual(0);
      expect(tint).toBeLessThanOrEqual(0xFFFFFF);
    }
  });

  it('同 seed 主题分布完全一致', () => {
    const grid = new TileCellGrid(256, 144, CELL_WALL);
    const dist1 = distributeThemes(grid, FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const dist2 = distributeThemes(grid, FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    
    expect(JSON.stringify(dist1)).toBe(JSON.stringify(dist2));
  });

  it('不同 seed 主题分布不同', () => {
    const grid = new TileCellGrid(256, 144, CELL_WALL);
    const dist1 = distributeThemes(grid, FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const dist2 = distributeThemes(grid, FIRST_LAYER_MAP_CONFIG, new SeededRng(99));
    
    // 至少有一个区域不同
    const same = JSON.stringify(dist1) === JSON.stringify(dist2);
    expect(same).toBe(false);
  });

  it('正式地图生成包含主题分布', () => {
    const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, 42);
    
    expect(result.themes).toBeDefined();
    expect(result.themes.regions).toBeDefined();
    expect(Array.isArray(result.themes.regions)).toBe(true);
  });

  it('回退布局不生成主题', () => {
    const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, 42, { maxAttempts: 0 });
    
    expect(result.usedFallback).toBe(true);
    expect(result.themes.regions).toHaveLength(0);
  });

  it('主题区域允许重叠交错', () => {
    const grid = new TileCellGrid(256, 144, CELL_WALL);
    const rng = new SeededRng(42);
    const distribution = distributeThemes(grid, FIRST_LAYER_MAP_CONFIG, rng);
    
    // 检查是否有重叠（允许但不是必须）
    let hasOverlap = false;
    for (let i = 0; i < distribution.regions.length; i += 1) {
      for (let j = i + 1; j < distribution.regions.length; j += 1) {
        const r1 = distribution.regions[i];
        const r2 = distribution.regions[j];
        if (!r1 || !r2) continue;
        
        const overlapX = r1.bounds.xTiles < r2.bounds.xTiles + r2.bounds.widthTiles &&
                         r1.bounds.xTiles + r1.bounds.widthTiles > r2.bounds.xTiles;
        const overlapY = r1.bounds.yTiles < r2.bounds.yTiles + r2.bounds.heightTiles &&
                         r1.bounds.yTiles + r1.bounds.heightTiles > r2.bounds.yTiles;
        
        if (overlapX && overlapY) {
          hasOverlap = true;
          break;
        }
      }
      if (hasOverlap) break;
    }
    
    // 重叠是允许的，但不强制要求
    expect(typeof hasOverlap).toBe('boolean');
  });
});
