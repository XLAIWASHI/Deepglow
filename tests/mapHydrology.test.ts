import { describe, expect, it } from 'vitest';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';
import { FIRST_LAYER_MAP_CONFIG } from '../src/systems/map/mapConfig';
import { CELL_DEEP_WATER, CELL_FLOOR, CELL_SHALLOW_WATER, CELL_WALL, TileCellGrid } from '../src/systems/map/caveCarver';
import { generateHydrology, expandShallowRing, reinforceShoreline, waterTileBudget } from '../src/systems/map/hydrology';
import { SeededRng } from '../src/systems/map/seededRandom';
import { distToWater, WATER_DISTANCE_UNREACHABLE } from '../src/systems/map/connectivity';
import type { LayerOneMapConfig } from '../src/systems/map/mapConfig';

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

describe('多源距水场', () => {
  it('4 邻域距离正确，墙体、不可达区域与越界返回 sentinel', () => {
    const source = {
      widthTiles: 5,
      heightTiles: 3,
      isWalkable: (x: number, y: number) => x >= 0 && y >= 0 && x < 5 && y < 3 && x !== 2,
    };
    const field = distToWater(source, [{ xTiles: 1, yTiles: 1 }]);
    expect(field.distances).toHaveLength(15);
    expect(field.distanceAt(1, 1)).toBe(0);
    expect(field.distanceAt(0, 1)).toBe(1);
    expect(field.distanceAt(1, 0)).toBe(1);
    expect(field.distanceAt(0, 0)).toBe(2);
    expect(field.distanceAt(2, 1)).toBe(WATER_DISTANCE_UNREACHABLE);
    expect(field.distanceAt(3, 1)).toBe(WATER_DISTANCE_UNREACHABLE);
    expect(field.distanceAt(-1, 0)).toBe(WATER_DISTANCE_UNREACHABLE);
    expect(field.distanceAt(5, 0)).toBe(WATER_DISTANCE_UNREACHABLE);
    expect(field.distanceAt(1.5, 1)).toBe(WATER_DISTANCE_UNREACHABLE);
  });

  it('多源取最小值，重复/越界水源被忽略，无水时全不可达', () => {
    const source = { widthTiles: 4, heightTiles: 1, isWalkable: () => true };
    const field = distToWater(source, [
      { xTiles: 0, yTiles: 0 },
      { xTiles: 3, yTiles: 0 },
      { xTiles: 3, yTiles: 0 },
      { xTiles: 99, yTiles: 0 },
    ]);
    expect(Array.from(field.distances)).toEqual([0, 1, 1, 0]);
    const empty = distToWater(source, []);
    expect(Array.from(empty.distances)).toEqual(Array(4).fill(WATER_DISTANCE_UNREACHABLE));
  });
});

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

  it('全图水域占比不超过配置上限', () => {
    for (let seed = 1; seed <= 10; seed += 1) {
      const result = generateHydrology(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(seed));
      expect(result.waterRatio).toBeLessThanOrEqual(FIRST_LAYER_MAP_CONFIG.lakes.hydrology.maxWaterRatio);
    }
  }, 20_000);

  it('低预算时按实际新增水格放弃候选，waterRatio 与最终网格严格一致', () => {
    let waterways = 0;
    for (const maxWaterRatio of [0.01, 0.05]) {
      const config: LayerOneMapConfig = {
        ...FIRST_LAYER_MAP_CONFIG,
        lakes: {
          hydrology: {
            ...FIRST_LAYER_MAP_CONFIG.lakes.hydrology,
            maxWaterRatio,
          },
        },
      };
      for (const seed of [1, 42, 99]) {
        const grid = floorGrid();
        const result = generateHydrology(grid, config, new SeededRng(seed));
        const water = grid.counts().shallowWaterTiles + grid.counts().deepWaterTiles;
        expect(water).toBeLessThanOrEqual(waterTileBudget(config));
        expect(result.waterRatio).toBe(water / (grid.widthTiles * grid.heightTiles));
        waterways += result.waterways.length;
      }
    }
    expect(waterways).toBeGreaterThan(0);
  }, 20_000);

  it('定宽环扩张严格只有距离 1..width，超预算时整批回滚', () => {
    const grid = new TileCellGrid(9, 9, CELL_FLOOR);
    grid.setCell(4, 4, CELL_SHALLOW_WATER);
    const bounds = { xTiles: 0, yTiles: 0, widthTiles: 9, heightTiles: 9 };
    const before = grid.toRows({ wall: '#', floor: '.', deepWater: '~', shallowWater: '=' });
    expect(expandShallowRing(grid, bounds, 2, [], 5)).toBe(false);
    expect(grid.toRows({ wall: '#', floor: '.', deepWater: '~', shallowWater: '=' })).toEqual(before);

    expect(expandShallowRing(grid, bounds, 2, [], 13)).toBe(true);
    expect(grid.counts().shallowWaterTiles).toBe(13);
    for (let y = 0; y < grid.heightTiles; y += 1) {
      for (let x = 0; x < grid.widthTiles; x += 1) {
        const distance = Math.abs(x - 4) + Math.abs(y - 4);
        expect(grid.cellAt(x, y)).toBe(distance <= 2 ? CELL_SHALLOW_WATER : CELL_FLOOR);
      }
    }
  });

  it('reinforceShoreline 使用固定宽度 BFS，不会被扫描顺序链式放大', () => {
    const config: LayerOneMapConfig = {
      ...FIRST_LAYER_MAP_CONFIG,
      widthTiles: 9,
      heightTiles: 9,
      marginTiles: 1,
      lakes: { hydrology: { ...FIRST_LAYER_MAP_CONFIG.lakes.hydrology, shallowRingTiles: [1, 1] } },
    };
    const grid = new TileCellGrid(9, 9, CELL_FLOOR);
    grid.setCell(4, 4, CELL_SHALLOW_WATER);
    expect(reinforceShoreline(grid, config)).toBe(true);
    expect(grid.counts().shallowWaterTiles).toBe(5);
    expect(grid.cellAt(6, 4)).toBe(CELL_FLOOR);
    expect(grid.cellAt(5, 5)).toBe(CELL_FLOOR);
  });

  it('reinforceShoreline 的真实候选超预算时不留部分岸线', () => {
    const config: LayerOneMapConfig = {
      ...FIRST_LAYER_MAP_CONFIG,
      widthTiles: 7,
      heightTiles: 7,
      marginTiles: 1,
      lakes: {
        hydrology: {
          ...FIRST_LAYER_MAP_CONFIG.lakes.hydrology,
          maxWaterRatio: 0.2,
          shallowRingTiles: [2, 2],
        },
      },
    };
    const grid = new TileCellGrid(7, 7, CELL_FLOOR);
    grid.setCell(3, 3, CELL_SHALLOW_WATER);
    expect(reinforceShoreline(grid, config)).toBe(false);
    expect(grid.counts().shallowWaterTiles).toBe(1);
    expect(grid.counts().floorTiles).toBe(48);
  });

  it('湖形不是实心矩形，全部水域都是可行走浅水', () => {
    const grid = floorGrid();
    const result = generateHydrology(grid, FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    for (const lake of result.lakes) {
      const counts = countIn(grid, lake.bounds);
      expect(counts.deep).toBe(0);
      expect(lake.deepTiles).toBe(0);
      expect(counts.shallow).toBeGreaterThan(0);
      expect(counts.water).toBeLessThan(lake.bounds.widthTiles * lake.bounds.heightTiles * 0.92);
    }
    expect(grid.counts().deepWaterTiles).toBe(0);
  });

  it('水道为 2–3 格浅水曲线，长度受预算约束', () => {
    const grid = floorGrid();
    const result = generateHydrology(grid, FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const config = FIRST_LAYER_MAP_CONFIG.lakes.hydrology;
    expect(result.waterways.length).toBeGreaterThanOrEqual(config.waterwayCount[0]);
    expect(result.waterways.length).toBeLessThanOrEqual(config.waterwayCount[1]);
    for (const waterway of result.waterways) {
      expect(waterway.widthTiles).toBeGreaterThanOrEqual(config.waterwayWidthTiles[0]);
      expect(waterway.widthTiles).toBeLessThanOrEqual(config.waterwayWidthTiles[1]);
      expect(waterway.spine.length).toBeLessThanOrEqual(config.waterwayMaxLengthTiles + 1);
      expect(grid.cellAt(waterway.spine[0]?.xTiles ?? -1, waterway.spine[0]?.yTiles ?? -1)).toBe(CELL_SHALLOW_WATER);
      const end = waterway.spine.at(-1);
      expect(grid.cellAt(end?.xTiles ?? -1, end?.yTiles ?? -1)).toBe(CELL_SHALLOW_WATER);
    }
  });

  it('浅水可直接通行，不再生成桥和冰点', () => {
    const grid = floorGrid();
    const result = generateHydrology(grid, FIRST_LAYER_MAP_CONFIG, new SeededRng(2));
    expect(result.bridges).toHaveLength(0);
    expect(result.icePoints).toHaveLength(0);
    for (const point of result.lakes.flatMap((lake) =>
      Array.from({ length: lake.bounds.heightTiles }, (_, y) =>
        Array.from({ length: lake.bounds.widthTiles }, (_, x) => ({
          xTiles: lake.bounds.xTiles + x,
          yTiles: lake.bounds.yTiles + y,
        })),
      ).flat(),
    )) {
      if (grid.cellAt(point.xTiles, point.yTiles) === CELL_SHALLOW_WATER) {
        expect(grid.isWalkable(point.xTiles, point.yTiles)).toBe(true);
      }
    }
  });

  it('同 seed 逐格复现，不同 seed 湖形不同', () => {
    const gridA = floorGrid();
    const gridB = floorGrid();
    const gridC = floorGrid();
    const a = generateHydrology(gridA, FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const b = generateHydrology(gridB, FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    const c = generateHydrology(gridC, FIRST_LAYER_MAP_CONFIG, new SeededRng(99));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(gridB.toRows({ wall: '#', floor: '.', deepWater: '~', shallowWater: '=' })).toEqual(
      gridA.toRows({ wall: '#', floor: '.', deepWater: '~', shallowWater: '=' }),
    );
    expect(JSON.stringify(a.lakes)).not.toBe(JSON.stringify(c.lakes));
  });

  it('mainLake 为首个噪声湖包围盒（原 placeMainLake 兼容包装已于检查点 5 删除，I33）', () => {
    const result = generateHydrology(floorGrid(), FIRST_LAYER_MAP_CONFIG, new SeededRng(42));
    expect(result.mainLake).not.toBeNull();
    expect(result.mainLake).toEqual(result.lakes[0]?.bounds);
    expect(result.mainLake?.widthTiles).toBeGreaterThanOrEqual(FIRST_LAYER_MAP_CONFIG.lakes.hydrology.lakeWidthTiles[0]);
  });

  it('正式地图水域受控且全部可行走格可达', () => {
    for (const seed of [42, 7, 99, 20261123]) {
      const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
      expect(result.usedFallback).toBe(false);
      expect(result.hydrology.lakes.length).toBeGreaterThanOrEqual(2);
      // 用户 11-28 09:51 批准的地下海不占湖的水量预算：上限加上海带面积。
      const seaRatio = (result.hydrology.sea?.zoneTiles ?? 0) / (FIRST_LAYER_MAP_CONFIG.widthTiles * FIRST_LAYER_MAP_CONFIG.heightTiles);
      expect(result.hydrology.waterRatio).toBeLessThanOrEqual(FIRST_LAYER_MAP_CONFIG.lakes.hydrology.maxWaterRatio + seaRatio);
      expect(result.hydrology.waterRatio).toBe(
        (result.counts.shallowWaterTiles + result.counts.deepWaterTiles) /
          (FIRST_LAYER_MAP_CONFIG.widthTiles * FIRST_LAYER_MAP_CONFIG.heightTiles),
      );
      // 用户 11-28 09:47 批准的规则变化：正式图不再「深水 0」——大水体内可以有深水（规则见 tests/deepWater.test.ts），
      // 但统计必须与网格一致，且深水当不可走后全部可走格仍可达（下面 reachable==walkable）。
      // 09:51 起深水＝湖里的深水＋地下海的深海。
      expect(result.counts.deepWaterTiles).toBe(result.hydrology.deepWater.deepTiles + (result.hydrology.sea?.deepTiles ?? 0));
      expect(result.hydrology.bridges).toHaveLength(0);
      expect(result.hydrology.icePoints).toHaveLength(0);
      expect(result.reachableTiles).toBe(result.counts.walkableTiles);
    }
  }, 20_000);

  it('回退布局不生成水系', () => {
    const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, 42, { maxAttempts: 0 });
    expect(result.usedFallback).toBe(true);
    expect(result.hydrology.lakes).toHaveLength(0);
    expect(result.hydrology.waterways).toHaveLength(0);
    expect(result.hydrology.bridges).toHaveLength(0);
    expect(result.hydrology.icePoints).toHaveLength(0);
  });
});
