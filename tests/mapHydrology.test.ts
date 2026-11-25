import { describe, expect, it } from 'vitest';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';
import { FIRST_LAYER_MAP_CONFIG } from '../src/systems/map/mapConfig';
import { CELL_DEEP_WATER, CELL_FLOOR, CELL_SHALLOW_WATER, CELL_WALL, TileCellGrid } from '../src/systems/map/caveCarver';
import { generateHydrology, placeMainLake } from '../src/systems/map/hydrology';
import { SeededRng } from '../src/systems/map/seededRandom';

function floorGrid(): TileCellGrid {
  const grid = new TileCellGrid(256, 144, CELL_FLOOR);
  for (let x = 0; x < grid.widthTiles; x += 1) {
    grid.setCell(x, 0, CELL_WALL);
    grid.setCell(x, grid.heightTiles - 1, CELL_WALL);
  }
  for (let y = 0; y < grid.heightTiles; y += 1) {
    grid.setCell(0, y, CELL_WALL);
    grid.setCell(grid.widthTiles - 1, y, CELL_WALL);
  }
  return grid;
}

function countIn(grid: TileCellGrid, bounds: { xTiles: number; yTiles: number; widthTiles: number; heightTiles: number }): { deep: number; shallow: number; water: number } {
  let deep = 0;
  let shallow = 0;
  for (let y = bounds.yTiles; y < bounds.yTiles + bounds.heightTiles; y += 1) {
    for (let x = bounds.xTiles; x < bounds.xTiles + bounds.widthTiles; x += 1) {
      const cell = grid.cellAt(x, y);
      if (cell === CELL_DEEP_WATER) deep += 1;
      else if (cell === CELL_SHALLOW_WATER) shallow += 1;
    }
  }
  return { deep, shallow, water: deep + shallow };
}

describe('D38 自然水系', () => {
  it('生成配置数量的中型湖，边界留在实心边内', () => {
    const grid = floorGrid();
    const result = generateHydrology(grid, FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const config = FIRST_LAYER_MAP_CONFIG.lakes.hydrology;
    expect(result.lakes.length).toBeGreaterThanOrEqual(config.lakeCount[0]);
    expect(result.lakes.length).toBeLessThanOrEqual(config.lakeCount[1]);
    for (const lake of result.lakes) {
      expect(lake.bounds.widthTiles).toBeGreaterThanOrEqual(config.lakeWidthTiles[0]);
      expect(lake.bounds.widthTiles).toBeLessThanOrEqual(config.lakeWidthTiles[1]);
      expect(lake.bounds.heightTiles).toBeGreaterThanOrEqual(config.lakeHeightTiles[0]);
      expect(lake.bounds.heightTiles).toBeLessThanOrEqual(config.lakeHeightTiles[1]);
      expect(lake.bounds.xTiles).toBeGreaterThanOrEqual(FIRST_LAYER_MAP_CONFIG.marginTiles);
      expect(lake.bounds.yTiles).toBeGreaterThanOrEqual(FIRST_LAYER_MAP_CONFIG.marginTiles);
      expect(lake.bounds.xTiles + lake.bounds.widthTiles).toBeLessThanOrEqual(grid.widthTiles - FIRST_LAYER_MAP_CONFIG.marginTiles);
      expect(lake.bounds.yTiles + lake.bounds.heightTiles).toBeLessThanOrEqual(grid.heightTiles - FIRST_LAYER_MAP_CONFIG.marginTiles);
    }
  });

  it('湖形不是实心矩形，深水核与浅水环同时存在', () => {
    const grid = floorGrid();
    generateHydrology(grid, FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const result = generateHydrology(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    for (const lake of result.lakes) {
      const counts = countIn(grid, lake.bounds);
      expect(counts.deep).toBeGreaterThan(0);
      expect(counts.shallow).toBeGreaterThan(0);
      expect(counts.water).toBeLessThan(lake.bounds.widthTiles * lake.bounds.heightTiles * 0.92);
    }
  });

  it('深水边缘有浅水过渡，桥面是明确的例外', () => {
    const grid = floorGrid();
    const result = generateHydrology(grid, FIRST_LAYER_MAP_CONFIG, new SeededRng(7));
    const bridgeCells = new Set(result.bridges.map((point) => `${point.xTiles},${point.yTiles}`));
    let checkedDeep = 0;
    let violations = 0;
    for (let y = 1; y < grid.heightTiles - 1; y += 1) {
      for (let x = 1; x < grid.widthTiles - 1; x += 1) {
        if (grid.cellAt(x, y) !== CELL_DEEP_WATER) continue;
        checkedDeep += 1;
        let hasShallow = false;
        let boundary = false;
        let nearBridge = bridgeCells.has(`${x},${y}`);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const neighbour = grid.cellAt(x + dx, y + dy);
          if (neighbour !== CELL_DEEP_WATER) boundary = true;
          if (neighbour === CELL_SHALLOW_WATER) hasShallow = true;
        }
        if (!boundary) continue;
        for (const bridge of result.bridges) {
          if (Math.max(Math.abs(bridge.xTiles - x), Math.abs(bridge.yTiles - y)) <= 2) nearBridge = true;
        }
        if (!hasShallow && !nearBridge) violations += 1;
      }
    }
    expect(checkedDeep).toBeGreaterThan(100);
    expect(violations / checkedDeep).toBeLessThan(0.02);
  });

  it('全图水域占比不超过配置上限', () => {
    for (let seed = 1; seed <= 10; seed += 1) {
      const result = generateHydrology(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(seed));
      expect(result.waterRatio).toBeLessThanOrEqual(FIRST_LAYER_MAP_CONFIG.lakes.hydrology.maxWaterRatio);
    }
  });

  it('水道为 2–3 格深水曲线，长度受预算约束', () => {
    const grid = floorGrid();
    const result = generateHydrology(grid, FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const config = FIRST_LAYER_MAP_CONFIG.lakes.hydrology;
    expect(result.waterways.length).toBeGreaterThanOrEqual(config.waterwayCount[0]);
    expect(result.waterways.length).toBeLessThanOrEqual(config.waterwayCount[1]);
    for (const waterway of result.waterways) {
      expect(waterway.widthTiles).toBeGreaterThanOrEqual(config.waterwayWidthTiles[0]);
      expect(waterway.widthTiles).toBeLessThanOrEqual(config.waterwayWidthTiles[1]);
      expect(waterway.spine.length).toBeLessThanOrEqual(config.waterwayMaxLengthTiles + 1);
      expect(grid.cellAt(waterway.spine[0]?.xTiles ?? -1, waterway.spine[0]?.yTiles ?? -1)).toBe(CELL_DEEP_WATER);
      const end = waterway.spine.at(-1);
      expect(grid.cellAt(end?.xTiles ?? -1, end?.yTiles ?? -1)).toBe(CELL_DEEP_WATER);
    }
  });

  it('桥真正落成可走地板，冰点保留在深水格', () => {
    const grid = floorGrid();
    const result = generateHydrology(grid, FIRST_LAYER_MAP_CONFIG, new SeededRng(2));
    expect(result.bridges.length).toBeGreaterThan(0);
    for (const bridge of result.bridges) expect(grid.isWalkable(bridge.xTiles, bridge.yTiles)).toBe(true);
    for (const point of result.icePoints) expect(grid.cellAt(point.xTiles, point.yTiles)).toBe(CELL_DEEP_WATER);
  });

  it('同 seed 逐格复现，不同 seed 湖形不同', () => {
    const a = generateHydrology(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const b = generateHydrology(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const c = generateHydrology(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(99));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a.lakes)).not.toBe(JSON.stringify(c.lakes));
  });

  it('placeMainLake 返回首个噪声湖包围盒', () => {
    const lake = placeMainLake(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    expect(lake).not.toBeNull();
    expect(lake?.widthTiles).toBeGreaterThanOrEqual(FIRST_LAYER_MAP_CONFIG.lakes.hydrology.lakeWidthTiles[0]);
  });

  it('正式地图水域受控且全部可行走格可达', () => {
    for (const seed of [42, 7, 99, 20261123]) {
      const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
      expect(result.usedFallback).toBe(false);
      expect(result.hydrology.lakes.length).toBeGreaterThanOrEqual(2);
      expect(result.hydrology.waterRatio).toBeLessThanOrEqual(FIRST_LAYER_MAP_CONFIG.lakes.hydrology.maxWaterRatio);
      expect(result.reachableTiles).toBe(result.counts.walkableTiles);
    }
  });

  it('回退布局不生成水系', () => {
    const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, 42, { maxAttempts: 0 });
    expect(result.usedFallback).toBe(true);
    expect(result.hydrology.lakes).toHaveLength(0);
    expect(result.hydrology.waterways).toHaveLength(0);
    expect(result.hydrology.bridges).toHaveLength(0);
    expect(result.hydrology.icePoints).toHaveLength(0);
  });
});
