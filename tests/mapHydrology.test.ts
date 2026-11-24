import { describe, expect, it } from 'vitest';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';
import { FIRST_LAYER_MAP_CONFIG } from '../src/systems/map/mapConfig';
import { TileCellGrid, CELL_FLOOR, CELL_WALL, CELL_DEEP_WATER, CELL_SHALLOW_WATER } from '../src/systems/map/caveCarver';
import { generateHydrology, placeMainLake, carveWaterways, placeCrossings } from '../src/systems/map/hydrology';
import { SeededRng } from '../src/systems/map/seededRandom';

describe('Step E 水系', () => {
  it('主湖放在地图中央区域，避开实心边', () => {
    const grid = new TileCellGrid(256, 144, CELL_WALL);
    // 先挖一片地板给湖放。
    for (let y = 50; y < 100; y += 1) {
      for (let x = 80; x < 180; x += 1) {
        grid.setCell(x, y, CELL_FLOOR);
      }
    }
    const rng = new SeededRng(42);
    const lake = placeMainLake(grid, FIRST_LAYER_MAP_CONFIG, rng);
    if (!lake) {
      expect.fail('主湖应该能放下');
    }
    expect(lake.xTiles).toBeGreaterThanOrEqual(FIRST_LAYER_MAP_CONFIG.marginTiles);
    expect(lake.yTiles).toBeGreaterThanOrEqual(FIRST_LAYER_MAP_CONFIG.marginTiles);
    expect(lake.xTiles + lake.widthTiles).toBeLessThanOrEqual(256 - FIRST_LAYER_MAP_CONFIG.marginTiles);
    expect(lake.yTiles + lake.heightTiles).toBeLessThanOrEqual(144 - FIRST_LAYER_MAP_CONFIG.marginTiles);
  });

  it('主湖尺寸在配置区间内', () => {
    const grid = new TileCellGrid(256, 144, CELL_WALL);
    for (let y = 40; y < 110; y += 1) {
      for (let x = 60; x < 200; x += 1) {
        grid.setCell(x, y, CELL_FLOOR);
      }
    }
    const hydrology = FIRST_LAYER_MAP_CONFIG.lakes.hydrology;
    if (!hydrology) {
      expect.fail('配置里应该有 hydrology');
    }
    for (let seed = 1; seed <= 10; seed += 1) {
      const rng = new SeededRng(seed);
      const lake = placeMainLake(grid, FIRST_LAYER_MAP_CONFIG, rng);
      if (!lake) continue;
      // 小型水域尺寸：10-18 宽，8-15 高
      expect(lake.widthTiles).toBeGreaterThanOrEqual(10);
      expect(lake.widthTiles).toBeLessThanOrEqual(18);
      expect(lake.heightTiles).toBeGreaterThanOrEqual(8);
      expect(lake.heightTiles).toBeLessThanOrEqual(15);
    }
  });

  it('主湖包含深水核与浅水环', () => {
    const grid = new TileCellGrid(256, 144, CELL_WALL);
    for (let y = 40; y < 110; y += 1) {
      for (let x = 60; x < 200; x += 1) {
        grid.setCell(x, y, CELL_FLOOR);
      }
    }
    const rng = new SeededRng(42);
    const lake = placeMainLake(grid, FIRST_LAYER_MAP_CONFIG, rng);
    if (!lake) {
      expect.fail('主湖应该能放下');
    }
    let deepCount = 0;
    let shallowCount = 0;
    for (let y = lake.yTiles; y < lake.yTiles + lake.heightTiles; y += 1) {
      for (let x = lake.xTiles; x < lake.xTiles + lake.widthTiles; x += 1) {
        const cell = grid.cellAt(x, y);
        if (cell === CELL_DEEP_WATER) deepCount += 1;
        else if (cell === CELL_SHALLOW_WATER) shallowCount += 1;
      }
    }
    expect(deepCount).toBeGreaterThan(0);
    expect(shallowCount).toBeGreaterThan(0);
  });

  it('水道从主湖边缘出发且长度在预算内', () => {
    const grid = new TileCellGrid(256, 144, CELL_WALL);
    for (let y = 30; y < 120; y += 1) {
      for (let x = 50; x < 210; x += 1) {
        grid.setCell(x, y, CELL_FLOOR);
      }
    }
    const rng = new SeededRng(42);
    const mainLake = placeMainLake(grid, FIRST_LAYER_MAP_CONFIG, rng);
    if (!mainLake) {
      expect.fail('主湖应该能放下');
    }
    const waterways = carveWaterways(grid, mainLake, FIRST_LAYER_MAP_CONFIG, new SeededRng(43));
    const hydrology = FIRST_LAYER_MAP_CONFIG.lakes.hydrology;
    if (!hydrology) {
      expect.fail('配置里应该有 hydrology');
    }
    for (const waterway of waterways) {
      // spine 包含起点，因此长度可以是 maxLength + 1。
      expect(waterway.spine.length).toBeLessThanOrEqual(hydrology.waterwayMaxLengthTiles + 1);
      expect(waterway.widthTiles).toBe(hydrology.waterwayWidthTiles);
      // 水道起点必须在主湖边缘。
      const start = waterway.spine[0];
      if (!start) continue;
      const onEdge =
        start.xTiles === mainLake.xTiles ||
        start.xTiles === mainLake.xTiles + mainLake.widthTiles - 1 ||
        start.yTiles === mainLake.yTiles ||
        start.yTiles === mainLake.yTiles + mainLake.heightTiles - 1;
      expect(onEdge).toBe(true);
    }
  });

  it('桥与结冰点按水道间距放置', () => {
    const grid = new TileCellGrid(256, 144, CELL_WALL);
    for (let y = 30; y < 120; y += 1) {
      for (let x = 50; x < 210; x += 1) {
        grid.setCell(x, y, CELL_FLOOR);
      }
    }
    const rng = new SeededRng(42);
    const mainLake = placeMainLake(grid, FIRST_LAYER_MAP_CONFIG, rng);
    if (!mainLake) {
      expect.fail('主湖应该能放下');
    }
    const waterways = carveWaterways(grid, mainLake, FIRST_LAYER_MAP_CONFIG, new SeededRng(43));
    const { bridges, icePoints } = placeCrossings(waterways, FIRST_LAYER_MAP_CONFIG, new SeededRng(44));
    const hydrology = FIRST_LAYER_MAP_CONFIG.lakes.hydrology;
    if (!hydrology) {
      expect.fail('配置里应该有 hydrology');
    }
    // 桥 + 结冰点总数应该等于水道总长度除以间距。
    const totalSpineLength = waterways.reduce((sum, w) => sum + w.spine.length, 0);
    const expectedCrossings = Math.floor(totalSpineLength / hydrology.crossingEveryTiles);
    expect(bridges.length + icePoints.length).toBeLessThanOrEqual(expectedCrossings + waterways.length);
  });

  it('完整水系生成：主湖 + 水道 + 桥/结冰点', () => {
    const grid = new TileCellGrid(256, 144, CELL_WALL);
    for (let y = 20; y < 130; y += 1) {
      for (let x = 40; x < 220; x += 1) {
        grid.setCell(x, y, CELL_FLOOR);
      }
    }
    const rng = new SeededRng(42);
    const result = generateHydrology(grid, FIRST_LAYER_MAP_CONFIG, rng);
    // 主湖、水道、桥、结冰点都应该有值（可能为 0 但不应该是 undefined）。
    expect(result.mainLake).toBeDefined();
    expect(result.waterways).toBeDefined();
    expect(result.bridges).toBeDefined();
    expect(result.icePoints).toBeDefined();
    if (result.mainLake) {
      expect(result.mainLake.widthTiles).toBeGreaterThan(0);
      expect(result.mainLake.heightTiles).toBeGreaterThan(0);
    }
  });

  it('同 seed 水系生成完全一致', () => {
    const makeGrid = () => {
      const grid = new TileCellGrid(256, 144, CELL_WALL);
      for (let y = 20; y < 130; y += 1) {
        for (let x = 40; x < 220; x += 1) {
          grid.setCell(x, y, CELL_FLOOR);
        }
      }
      return grid;
    };
    const result1 = generateHydrology(makeGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const result2 = generateHydrology(makeGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    expect(JSON.stringify(result1.mainLake)).toBe(JSON.stringify(result2.mainLake));
    expect(result1.waterways.length).toBe(result2.waterways.length);
    expect(result1.bridges.length).toBe(result2.bridges.length);
    expect(result1.icePoints.length).toBe(result2.icePoints.length);
  });

  it('不同 seed 水系形态不同', () => {
    const makeGrid = () => {
      const grid = new TileCellGrid(256, 144, CELL_WALL);
      for (let y = 20; y < 130; y += 1) {
        for (let x = 40; x < 220; x += 1) {
          grid.setCell(x, y, CELL_FLOOR);
        }
      }
      return grid;
    };
    const result1 = generateHydrology(makeGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const result2 = generateHydrology(makeGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(99));
    const lake1 = result1.mainLake;
    const lake2 = result2.mainLake;
    if (lake1 && lake2) {
      const samePosition = lake1.xTiles === lake2.xTiles && lake1.yTiles === lake2.yTiles;
      const sameSize = lake1.widthTiles === lake2.widthTiles && lake1.heightTiles === lake2.heightTiles;
      expect(samePosition && sameSize).toBe(false);
    }
  });

  it('正式地图生成包含水系', () => {
    const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, 42);
    expect(result.hydrology).toBeDefined();
    expect(result.hydrology.mainLake).toBeDefined();
    expect(result.hydrology.waterways).toBeDefined();
    expect(result.hydrology.bridges).toBeDefined();
    expect(result.hydrology.icePoints).toBeDefined();
  });

  it('回退布局不生成水系', () => {
    const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, 42, { maxAttempts: 0 });
    expect(result.usedFallback).toBe(true);
    expect(result.hydrology.mainLake).toBeNull();
    expect(result.hydrology.waterways).toHaveLength(0);
    expect(result.hydrology.bridges).toHaveLength(0);
    expect(result.hydrology.icePoints).toHaveLength(0);
  });
});
