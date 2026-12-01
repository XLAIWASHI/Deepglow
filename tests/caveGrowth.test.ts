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
  validateLayerOneMapConfig,
  type LayerOneMapConfig,
  type TileRect,
} from '../src/systems/map/mapConfig';
import { placeNodes } from '../src/systems/map/nodePlacer';
import { SeededRng } from '../src/systems/map/seededRandom';

/**
 * 腔体竞争生长（大小不一的洞穴 + 裂隙 + 岩壁分隔）的纯逻辑契约。
 * 数量区间、目标面积与回填上限一律从 FIRST_LAYER_MAP_CONFIG 取，测试里不写死格数；
 * 区域尺寸改由节点布局推导（D29：固定 explore_* 区域已删除）。
 */

const PALETTE = { wall: '#', floor: '.', deepWater: '~', shallowWater: '=' } as const;
const EMPTY_BUDGET: CaveBudget = { large: 0, medium: 0, small: 0, rift: 0 };

/** 正式生成路径的真实尺寸：取一个主枢纽节点的内壁。 */
function hubInterior(config: LayerOneMapConfig = FIRST_LAYER_MAP_CONFIG): TileRect {
  const hub = placeNodes(config, new SeededRng(20261123)).nodes.find((node) => node.role === 'hub');
  if (!hub) throw new Error('配置没有生成 hub 节点');
  return interiorOf(hub.bounds, config.regionInsetTiles);
}

/** 一个比枢纽小的节点内壁，用于验证配额随面积单调。 */
function minorInterior(config: LayerOneMapConfig = FIRST_LAYER_MAP_CONFIG): TileRect {
  const minor = placeNodes(config, new SeededRng(20261123)).nodes.find((node) => node.role === 'minor');
  if (!minor) throw new Error('配置没有生成 minor 节点');
  return interiorOf(minor.bounds, config.regionInsetTiles);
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
    const budget = regionCaveBudgetFor(hubInterior(), FIRST_LAYER_MAP_CONFIG);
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

  it('更大的节点拿到的腔体配额不少于更小的节点', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const total = (budget: CaveBudget) => budget.large + budget.medium + budget.small + budget.rift;
    expect(total(regionCaveBudgetFor(hubInterior(config), config))).toBeGreaterThanOrEqual(
      total(regionCaveBudgetFor(minorInterior(config), config)),
    );
  });

  it('提高计划挖开比例后配额不减，配额是节点内壁面积的纯函数', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const bounds = hubInterior();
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
  it('腔体总数等于配额之和，包围盒全部落在内壁以内', () => {
    const bounds = hubInterior();
    const { grid, caves, budget } = grownCaves(bounds, 4242);
    expect(caves).toHaveLength(budget.large + budget.medium + budget.small + budget.rift);
    for (const cave of caves) {
      expect(caveInsideBounds(bounds, cave)).toBe(true);
      expect(cave.areaTiles).toBeGreaterThanOrEqual(1);
    }
    const carved = caves.reduce((sum, cave) => sum + cave.areaTiles, 0);
    // 差值是被腔体吞掉的孤立岩点回填格：相对于敞开面积只占很小一部分，说明配额确实被长满了。
    const open = floorTilesIn(grid, bounds);
    expect(open - carved).toBeGreaterThanOrEqual(0);
    expect((open - carved) / open).toBeLessThan(0.1);
  });

  it('节点中心落在一间真正的腔体里（主路线端点不会落空）', () => {
    const bounds = hubInterior();
    const { grid, caves } = grownCaves(bounds, 7);
    const center = {
      xTiles: bounds.xTiles + Math.floor(bounds.widthTiles / 2),
      yTiles: bounds.yTiles + Math.floor(bounds.heightTiles / 2),
    };
    expect(grid.cellAt(center.xTiles, center.yTiles)).toBe(CELL_FLOOR);
    expect(
      caves.some(
        (cave) =>
          center.xTiles >= cave.x0 && center.xTiles <= cave.x1 && center.yTiles >= cave.y0 && center.yTiles <= cave.y1,
      ),
    ).toBe(true);
  });

  it('腔体大小明显分档：最大洞远大于最小洞，并且接近大洞目标的一半', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const { caves } = grownCaves(hubInterior(), 99_999, config);
    const areas = caves.map((cave) => cave.areaTiles).sort((a, b) => a - b);
    const smallest = areas[0] ?? 0;
    const largest = areas[areas.length - 1] ?? 0;
    expect(largest).toBeGreaterThan(smallest * 3);
    expect(largest).toBeGreaterThanOrEqual(Math.floor(config.caveGrowth.large.targetTiles[0] / 2));
  });

  it('各类腔体的 wallSides 只记录真正贴到的内壁方位', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const bounds = hubInterior(config);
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
    const bounds = hubInterior();
    const a = grownCaves(bounds, 4242);
    const b = grownCaves(bounds, 4242);
    expect(b.grid.toRows(PALETTE)).toEqual(a.grid.toRows(PALETTE));
    expect(b.caves).toEqual(a.caves);
    expect(grownCaves(bounds, 555).grid.toRows(PALETTE)).not.toEqual(a.grid.toRows(PALETTE));
  });

  it('内壁里只敞开到计划比例附近，剩下的岩壁足以分隔腔体', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const bounds = hubInterior(config);
    const { grid } = grownCaves(bounds, 4242, config);
    const ratio = floorTilesIn(grid, bounds) / (bounds.widthTiles * bounds.heightTiles);
    expect(ratio).toBeGreaterThan(config.minNodeOpenRatio);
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

describe('孤立岩点回填与节点边带', () => {
  /** 手工构造：一块地板里留一个被地板四周包住的单格岩点，以及一个贴着内壁的岩点。 */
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
    // 一道 2 格厚、上下都不贴内壁的隔墙：它是分隔壁，不是 growChance 的落选噪点。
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
