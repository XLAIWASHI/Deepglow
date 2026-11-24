import { describe, expect, it } from 'vitest';
import { CELL_DEEP_WATER, CELL_FLOOR, CELL_WALL, TileCellGrid, interiorOf } from '../src/systems/map/caveCarver';
import {
  carveGrownCaves,
  eraseWallBand,
  regionCaveBudgetFor,
  type CaveBudget,
  type PlacedCave,
} from '../src/systems/map/growthCarver';
import {
  FIRST_LAYER_MAP_CONFIG,
  layerOneRectFor,
  validateLayerOneMapConfig,
  type LayerOneMapConfig,
  type TileRect,
} from '../src/systems/map/mapConfig';
import { SeededRng } from '../src/systems/map/seededRandom';

/**
 * 模块 2b P1 验收：腔体竞争生长（大小不一的洞穴 + 裂隙 + 岩壁分隔）的纯逻辑契约。
 * 数量区间、目标面积与回填上限一律从 FIRST_LAYER_MAP_CONFIG 取，测试里不写死格数。
 */

const PALETTE = { wall: '#', floor: '.', deepWater: '~', shallowWater: '=' } as const;
const EMPTY_BUDGET: CaveBudget = { large: 0, medium: 0, small: 0, rift: 0 };

function regionById(config: LayerOneMapConfig, id: string): TileRect {
  const template = config.regions.find((region) => region.id === id);
  if (!template) throw new Error(`配置缺少 ${id} 区域`);
  return layerOneRectFor(template, config);
}

/** 探索区 west 的区域内壁：正式生成路径的真实尺寸。 */
function exploreInterior(config: LayerOneMapConfig = FIRST_LAYER_MAP_CONFIG): TileRect {
  return interiorOf(regionById(config, 'explore_west'), config.regionInsetTiles);
}

function grownCaves(
  bounds: TileRect,
  seed: number,
  config: LayerOneMapConfig = FIRST_LAYER_MAP_CONFIG,
): { grid: TileCellGrid; caves: PlacedCave[]; budget: CaveBudget } {
  const grid = new TileCellGrid(config.widthTiles, config.heightTiles, CELL_WALL);
  const budget = regionCaveBudgetFor(bounds, config);
  const caves = carveGrownCaves(grid, bounds, budget, config, new SeededRng(seed));
  return { grid, caves, budget };
}

function floorTilesIn(grid: TileCellGrid, bounds: TileRect): number {
  let count = 0;
  for (let y = bounds.yTiles; y < bounds.yTiles + bounds.heightTiles; y += 1) {
    for (let x = bounds.xTiles; x < bounds.xTiles + bounds.widthTiles; x += 1) {
      if (grid.cellAt(x, y) === CELL_FLOOR) count += 1;
    }
  }
  return count;
}

function caveInsideBounds(bounds: TileRect, cave: PlacedCave): boolean {
  return (
    cave.x0 >= bounds.xTiles &&
    cave.y0 >= bounds.yTiles &&
    cave.x1 < bounds.xTiles + bounds.widthTiles &&
    cave.y1 < bounds.yTiles + bounds.heightTiles
  );
}

describe('腔体配额：数量区间全部来自配置', () => {
  it('每类腔体都夹在配置声明的区间内，因此大小洞穴与裂隙一定同时出现', () => {
    const growth = FIRST_LAYER_MAP_CONFIG.caveGrowth;
    const budget = regionCaveBudgetFor(exploreInterior(), FIRST_LAYER_MAP_CONFIG);
    for (const [sizeClass, count] of [
      ['large', budget.large],
      ['medium', budget.medium],
      ['small', budget.small],
      ['rift', budget.rift],
    ] as const) {
      expect(count, sizeClass).toBeGreaterThanOrEqual(growth[sizeClass].count[0]);
      expect(count, sizeClass).toBeLessThanOrEqual(growth[sizeClass].count[1]);
    }
  });

  it('更大的探索区不会拿到更少的腔体配额', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const small = interiorOf(regionById(config, 'explore_north'), config.regionInsetTiles);
    const large = interiorOf(regionById(config, 'explore_east'), config.regionInsetTiles);
    const total = (budget: CaveBudget) => budget.large + budget.medium + budget.small + budget.rift;
    expect(total(regionCaveBudgetFor(large, config))).toBeGreaterThanOrEqual(total(regionCaveBudgetFor(small, config)));
  });

  it('提高计划挖开比例后配额不减，配额是区域内壁面积的纯函数', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const bounds = exploreInterior();
    const base = regionCaveBudgetFor(bounds, config);
    const richer: LayerOneMapConfig = {
      ...config,
      caveGrowth: { ...config.caveGrowth, floorTargetRatio: 0.8 },
    };
    const more = regionCaveBudgetFor(bounds, richer);
    for (const sizeClass of ['large', 'medium', 'small', 'rift'] as const) {
      expect(more[sizeClass], sizeClass).toBeGreaterThanOrEqual(base[sizeClass]);
    }
    expect(regionCaveBudgetFor(bounds, config)).toEqual(base);
  });
});

describe('腔体竞争生长：形状与归属', () => {
  it('腔体总数等于配额之和，包围盒全部落在区域内壁以内', () => {
    const bounds = exploreInterior();
    const { grid, caves, budget } = grownCaves(bounds, 4242);
    expect(caves).toHaveLength(budget.large + budget.medium + budget.small + budget.rift);
    for (const cave of caves) {
      expect(caveInsideBounds(bounds, cave)).toBe(true);
      expect(cave.areaTiles).toBeGreaterThanOrEqual(1);
    }
    const carved = caves.reduce((sum, cave) => sum + cave.areaTiles, 0);
    // 差值是孤立岩点回填的格数：只可能是 pocketFillMaxTiles 级别的少量补洞。
    expect(floorTilesIn(grid, bounds) - carved).toBeGreaterThanOrEqual(0);
    expect(floorTilesIn(grid, bounds) - carved).toBeLessThan(caves.length * (FIRST_LAYER_MAP_CONFIG.caveGrowth.pocketFillMaxTiles + 1));
  });

  it('区域中心落在一间真正的腔体里（主路线端点与终端点位不会落空）', () => {
    const bounds = exploreInterior();
    const { grid, caves } = grownCaves(bounds, 7);
    const center = {
      xTiles: bounds.xTiles + Math.floor(bounds.widthTiles / 2),
      yTiles: bounds.yTiles + Math.floor(bounds.heightTiles / 2),
    };
    expect(grid.cellAt(center.xTiles, center.yTiles)).toBe(CELL_FLOOR);
    expect(
      caves.some(
        (cave) => center.xTiles >= cave.x0 && center.xTiles <= cave.x1 && center.yTiles >= cave.y0 && center.yTiles <= cave.y1,
      ),
    ).toBe(true);
  });

  it('腔体大小明显分档：最大洞远大于最小洞，并且接近大洞目标的一半', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const { caves } = grownCaves(exploreInterior(), 99_999, config);
    const areas = caves.map((cave) => cave.areaTiles).sort((a, b) => a - b);
    const smallest = areas[0] ?? 0;
    const largest = areas[areas.length - 1] ?? 0;
    expect(largest).toBeGreaterThan(smallest * 3);
    expect(largest).toBeGreaterThanOrEqual(Math.floor(config.caveGrowth.large.targetTiles[0] / 2));
  });

  it('各类腔体的 wallSides 只记录真正贴到的区域内壁方位', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const bounds = exploreInterior(config);
    const { caves } = grownCaves(bounds, 2026, config);
    for (const cave of caves) {
      expect(new Set(cave.wallSides).size).toBe(cave.wallSides.length);
      const touches = (side: 'north' | 'east' | 'south' | 'west'): boolean => {
        if (side === 'west') return cave.x0 - bounds.xTiles < config.regionInsetTiles;
        if (side === 'east') return bounds.xTiles + bounds.widthTiles - 1 - cave.x1 < config.regionInsetTiles;
        if (side === 'north') return cave.y0 - bounds.yTiles < config.regionInsetTiles;
        return bounds.yTiles + bounds.heightTiles - 1 - cave.y1 < config.regionInsetTiles;
      };
      for (const side of ['north', 'east', 'south', 'west'] as const) {
        if (!touches(side)) expect(cave.wallSides, `${side} 未贴边却登记了`).not.toContain(side);
      }
    }
  });

  it('同种子逐格一致，换种子轮廓不同', () => {
    const bounds = exploreInterior();
    const a = grownCaves(bounds, 4242);
    const b = grownCaves(bounds, 4242);
    expect(b.grid.toRows(PALETTE)).toEqual(a.grid.toRows(PALETTE));
    expect(b.caves).toEqual(a.caves);
    expect(grownCaves(bounds, 555).grid.toRows(PALETTE)).not.toEqual(a.grid.toRows(PALETTE));
  });

  it('区域内壁只敞开到计划比例附近，剩下的岩壁足以分隔腔体', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const bounds = exploreInterior(config);
    const { grid } = grownCaves(bounds, 4242, config);
    const ratio = floorTilesIn(grid, bounds) / (bounds.widthTiles * bounds.heightTiles);
    expect(ratio).toBeGreaterThan(config.minRegionOpenRatio);
    expect(ratio).toBeLessThan(config.caveGrowth.floorTargetRatio + 0.15);
  });

  it('配额为 0 时不生长任何腔体，只执行收尾回填', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const bounds: TileRect = { xTiles: 20, yTiles: 20, widthTiles: 15, heightTiles: 15 };
    const grid = new TileCellGrid(config.widthTiles, config.heightTiles, CELL_WALL);
    expect(carveGrownCaves(grid, bounds, EMPTY_BUDGET, config, new SeededRng(1))).toEqual([]);
    expect(floorTilesIn(grid, bounds)).toBe(0);
  });
});

describe('孤立岩点回填与区域边带', () => {
  /** 手工构造：一块地板里留一个被地板四周包住的单格岩点，以及一个贴着区域内壁的岩点。 */
  function pocketGrid(): { grid: TileCellGrid; bounds: TileRect } {
    const bounds: TileRect = { xTiles: 10, yTiles: 10, widthTiles: 9, heightTiles: 9 };
    const grid = new TileCellGrid(FIRST_LAYER_MAP_CONFIG.widthTiles, FIRST_LAYER_MAP_CONFIG.heightTiles, CELL_WALL);
    grid.fillRect(bounds, CELL_FLOOR);
    grid.setCell(14, 14, CELL_WALL);
    grid.setCell(bounds.xTiles, bounds.yTiles + 4, CELL_WALL);
    return { grid, bounds };
  }

  it('上限为 1 时只填掉被地板包住的单格岩点，贴边界的岩体保留', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    expect(config.caveGrowth.pocketFillMaxTiles).toBe(1);
    const { grid, bounds } = pocketGrid();
    carveGrownCaves(grid, bounds, EMPTY_BUDGET, config, new SeededRng(1));
    expect(grid.cellAt(14, 14)).toBe(CELL_FLOOR);
    expect(grid.cellAt(bounds.xTiles, bounds.yTiles + 4)).toBe(CELL_WALL);
  });

  it('上限为 0 时完全不回填', () => {
    const config: LayerOneMapConfig = {
      ...FIRST_LAYER_MAP_CONFIG,
      caveGrowth: { ...FIRST_LAYER_MAP_CONFIG.caveGrowth, pocketFillMaxTiles: 0 },
    };
    validateLayerOneMapConfig(config);
    const { grid, bounds } = pocketGrid();
    carveGrownCaves(grid, bounds, EMPTY_BUDGET, config, new SeededRng(1));
    expect(grid.cellAt(14, 14)).toBe(CELL_WALL);
  });

  it('成片的岩体不当作噪点：腔体之间的分隔壁不会被填掉', () => {
    const bounds: TileRect = { xTiles: 10, yTiles: 10, widthTiles: 11, heightTiles: 9 };
    const grid = new TileCellGrid(FIRST_LAYER_MAP_CONFIG.widthTiles, FIRST_LAYER_MAP_CONFIG.heightTiles, CELL_WALL);
    grid.fillRect(bounds, CELL_FLOOR);
    // 一道 2 格厚、上下都不贴区域内壁的隔墙：它是分隔壁，不是 growChance 的落选噪点。
    for (let y = bounds.yTiles + 1; y < bounds.yTiles + bounds.heightTiles - 1; y += 1) {
      grid.setCell(15, y, CELL_WALL);
      grid.setCell(16, y, CELL_WALL);
    }
    carveGrownCaves(grid, bounds, EMPTY_BUDGET, FIRST_LAYER_MAP_CONFIG, new SeededRng(3));
    for (let y = bounds.yTiles + 1; y < bounds.yTiles + bounds.heightTiles - 1; y += 1) {
      expect(grid.cellAt(15, y)).toBe(CELL_WALL);
      expect(grid.cellAt(16, y)).toBe(CELL_WALL);
    }
  });

  it('eraseWallBand 把贴到的边带恢复为墙，且只回填地板、不动深水', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const inset = config.regionInsetTiles;
    const rect: TileRect = { xTiles: 8, yTiles: 8, widthTiles: 12, heightTiles: 10 };
    const grid = new TileCellGrid(config.widthTiles, config.heightTiles, CELL_WALL);
    grid.fillRect(interiorOf(rect, inset), CELL_FLOOR);
    const waterX = rect.xTiles + inset;
    const waterY = rect.yTiles + inset;
    grid.setCell(waterX, waterY, CELL_DEEP_WATER);

    eraseWallBand(grid, rect, 'west', inset);

    for (let y = rect.yTiles; y < rect.yTiles + rect.heightTiles; y += 1) {
      for (let x = rect.xTiles; x < rect.xTiles + inset; x += 1) {
        expect(grid.cellAt(x, y)).toBe(CELL_WALL);
      }
    }
    expect(grid.cellAt(waterX, waterY)).toBe(CELL_DEEP_WATER);
    expect(grid.cellAt(waterX + 1, waterY + 1)).toBe(CELL_FLOOR);
  });
});
