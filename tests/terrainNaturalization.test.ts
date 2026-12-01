import { describe, expect, it } from 'vitest';
import { relaxCaveWalls } from '../src/systems/map/caveRelaxation';
import { CELL_FLOOR, CELL_WALL, TileCellGrid } from '../src/systems/map/caveCarver';
import { FIRST_LAYER_MAP_CONFIG } from '../src/systems/map/mapConfig';
import { sampleTerrainNoise } from '../src/systems/map/terrainNoise';

describe('D38 地形噪声与洞穴 relaxation', () => {
  it('噪声输出稳定落在 0..1', () => {
    for (let y = 0; y < 40; y += 1) {
      for (let x = 0; x < 40; x += 1) {
        const value = sampleTerrainNoise(x, y, FIRST_LAYER_MAP_CONFIG.noise.ecologyScale, 42, FIRST_LAYER_MAP_CONFIG.noise);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
        expect(sampleTerrainNoise(x, y, FIRST_LAYER_MAP_CONFIG.noise.ecologyScale, 42, FIRST_LAYER_MAP_CONFIG.noise)).toBe(value);
      }
    }
  });

  it('不同 seed 产生不同噪声场', () => {
    const a = Array.from({ length: 20 }, (_, index) => sampleTerrainNoise(index, 7, 0.08, 42, FIRST_LAYER_MAP_CONFIG.noise));
    const b = Array.from({ length: 20 }, (_, index) => sampleTerrainNoise(index, 7, 0.08, 99, FIRST_LAYER_MAP_CONFIG.noise));
    expect(a).not.toEqual(b);
  });

  it('回填洞穴内部的孤立岩点', () => {
    const grid = new TileCellGrid(20, 20, CELL_FLOOR);
    grid.setCell(10, 10, CELL_WALL);
    const result = relaxCaveWalls(grid, 2, FIRST_LAYER_MAP_CONFIG.caveRelaxation);
    expect(result.filledWallTiles).toBe(1);
    expect(grid.cellAt(10, 10)).toBe(CELL_FLOOR);
  });

  it('保留与实心边界相连的岩壁', () => {
    const grid = new TileCellGrid(20, 20, CELL_WALL);
    for (let y = 3; y < 17; y += 1) for (let x = 3; x < 17; x += 1) grid.setCell(x, y, CELL_FLOOR);
    grid.setCell(9, 3, CELL_WALL);
    grid.setCell(10, 3, CELL_WALL);
    grid.setCell(11, 3, CELL_WALL);
    grid.setCell(10, 2, CELL_WALL);
    const result = relaxCaveWalls(grid, 2, FIRST_LAYER_MAP_CONFIG.caveRelaxation);
    expect(result.filledWallTiles).toBe(0);
    expect(grid.cellAt(10, 3)).toBe(CELL_WALL);
  });

  it('削掉连接主岩壁的单格毛刺，但不拆主岩体', () => {
    const grid = new TileCellGrid(20, 20, CELL_FLOOR);
    grid.setCell(10, 10, CELL_WALL);
    grid.setCell(10, 9, CELL_WALL);
    const result = relaxCaveWalls(grid, 2, FIRST_LAYER_MAP_CONFIG.caveRelaxation);
    expect(result.filledWallTiles).toBeGreaterThan(0);
    expect(grid.cellAt(10, 10)).toBe(CELL_FLOOR);
    expect(grid.cellAt(10, 9)).toBe(CELL_FLOOR);
  });

  it('不会挖穿 margin 实心边', () => {
    const grid = new TileCellGrid(20, 20, CELL_WALL);
    for (let y = 2; y < 18; y += 1) for (let x = 2; x < 18; x += 1) grid.setCell(x, y, CELL_FLOOR);
    relaxCaveWalls(grid, 2, FIRST_LAYER_MAP_CONFIG.caveRelaxation);
    for (let x = 0; x < 20; x += 1) {
      expect(grid.cellAt(x, 0)).toBe(CELL_WALL);
      expect(grid.cellAt(x, 19)).toBe(CELL_WALL);
    }
  });

  it('重复执行不会继续改变已稳定的网格', () => {
    const grid = new TileCellGrid(30, 30, CELL_FLOOR);
    grid.setCell(15, 15, CELL_WALL);
    relaxCaveWalls(grid, 2, FIRST_LAYER_MAP_CONFIG.caveRelaxation);
    const before = grid.toRows({ wall: '#', floor: '.', deepWater: '~', shallowWater: '=' });
    const second = relaxCaveWalls(grid, 2, FIRST_LAYER_MAP_CONFIG.caveRelaxation);
    expect(second.filledWallTiles).toBe(0);
    expect(grid.toRows({ wall: '#', floor: '.', deepWater: '~', shallowWater: '=' })).toEqual(before);
  });
});
