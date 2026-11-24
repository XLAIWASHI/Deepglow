import { describe, expect, it } from 'vitest';
import { carveBranches, type BranchInput } from '../src/systems/map/branchCarver';
import {
  FIRST_LAYER_MAP_CONFIG,
  type LayerOneMapConfig,
} from '../src/systems/map/mapConfig';
import { SeededRng } from '../src/systems/map/seededRandom';
import { TileCellGrid, CELL_FLOOR, CELL_WALL } from '../src/systems/map/caveCarver';
import { carveNaturalRoute, type CarvedRoutePath } from '../src/systems/map/pathWalker';
import { rectForCenterRadius } from '../src/systems/map/mapConfig';

const CONFIG: LayerOneMapConfig = FIRST_LAYER_MAP_CONFIG;

function makeEmptyGrid(): TileCellGrid {
  return new TileCellGrid(CONFIG.widthTiles, CONFIG.heightTiles, CELL_WALL);
}

function makeRouteSpine(from: { xTiles: number; yTiles: number }, to: { xTiles: number; yTiles: number }): CarvedRoutePath {
  const rng = new SeededRng(1);
  const grid = makeEmptyGrid();
  const route = carveNaturalRoute(grid, from, to, CONFIG.paths, CONFIG.marginTiles, rng);
  return route;
}

describe('支路 carving：Step D', () => {
  it('无输入时返回空支路列表', () => {
    const grid = makeEmptyGrid();
    const branches = carveBranches(grid, { spines: [], caveAreas: [], zones: [] }, CONFIG, new SeededRng(1));
    expect(branches).toHaveLength(0);
  });

  it('支路数量在面积推导的目标范围内', () => {
    const grid = makeEmptyGrid();
    const spine = makeRouteSpine({ xTiles: 50, yTiles: 50 }, { xTiles: 100, yTiles: 50 });
    const input: BranchInput = {
      spines: [spine],
      caveAreas: [rectForCenterRadius({ xTiles: 50, yTiles: 50 }, 10)],
      zones: [{ center: { xTiles: 50, yTiles: 50 }, radiusTiles: 10 }],
    };
    const branches = carveBranches(grid, input, CONFIG, new SeededRng(42));
    expect(branches.length).toBeGreaterThan(0);
    expect(branches.length).toBeLessThanOrEqual(Math.round(CONFIG.widthTiles * CONFIG.heightTiles * CONFIG.branches.perThousandTiles / 1000) + 5);
  });

  it('每条支路的 tip 都在地图边距以内', () => {
    const grid = makeEmptyGrid();
    const spine = makeRouteSpine({ xTiles: 50, yTiles: 50 }, { xTiles: 100, yTiles: 50 });
    const input: BranchInput = {
      spines: [spine],
      caveAreas: [rectForCenterRadius({ xTiles: 50, yTiles: 50 }, 10)],
      zones: [{ center: { xTiles: 50, yTiles: 50 }, radiusTiles: 10 }],
    };
    const branches = carveBranches(grid, input, CONFIG, new SeededRng(42));
    for (const branch of branches) {
      expect(branch.tip.xTiles).toBeGreaterThanOrEqual(CONFIG.marginTiles);
      expect(branch.tip.yTiles).toBeGreaterThanOrEqual(CONFIG.marginTiles);
      expect(branch.tip.xTiles).toBeLessThan(CONFIG.widthTiles - CONFIG.marginTiles);
      expect(branch.tip.yTiles).toBeLessThan(CONFIG.heightTiles - CONFIG.marginTiles);
    }
  });

  it('支路 tip 不落在节点腔体内', () => {
    const grid = makeEmptyGrid();
    const spine = makeRouteSpine({ xTiles: 50, yTiles: 50 }, { xTiles: 100, yTiles: 50 });
    const nodeCenter = { xTiles: 50, yTiles: 50 };
    const nodeRadius = 10;
    const input: BranchInput = {
      spines: [spine],
      caveAreas: [rectForCenterRadius(nodeCenter, nodeRadius)],
      zones: [{ center: nodeCenter, radiusTiles: nodeRadius }],
    };
    const branches = carveBranches(grid, input, CONFIG, new SeededRng(42));
    for (const branch of branches) {
      const dx = Math.abs(branch.tip.xTiles - nodeCenter.xTiles);
      const dy = Math.abs(branch.tip.yTiles - nodeCenter.yTiles);
      const chebyshev = Math.max(dx, dy);
      expect(chebyshev).toBeGreaterThanOrEqual(nodeRadius + CONFIG.branches.minTipFromNodeTiles);
    }
  });

  it('支路 tip 之间保持最小间距', () => {
    const grid = makeEmptyGrid();
    const spine = makeRouteSpine({ xTiles: 50, yTiles: 50 }, { xTiles: 100, yTiles: 50 });
    const input: BranchInput = {
      spines: [spine],
      caveAreas: [rectForCenterRadius({ xTiles: 50, yTiles: 50 }, 10)],
      zones: [{ center: { xTiles: 50, yTiles: 50 }, radiusTiles: 10 }],
    };
    const branches = carveBranches(grid, input, CONFIG, new SeededRng(42));
    for (let i = 0; i < branches.length; i += 1) {
      for (let j = i + 1; j < branches.length; j += 1) {
        const a = branches[i];
        const b = branches[j];
        if (!a || !b) continue;
        const dx = Math.abs(a.tip.xTiles - b.tip.xTiles);
        const dy = Math.abs(a.tip.yTiles - b.tip.yTiles);
        const chebyshev = Math.max(dx, dy);
        expect(chebyshev).toBeGreaterThanOrEqual(CONFIG.branches.minTipSpacingTiles);
      }
    }
  });

  it('每条支路的 spine 都是 4 连通的可行走路径', () => {
    const grid = makeEmptyGrid();
    const spine = makeRouteSpine({ xTiles: 50, yTiles: 50 }, { xTiles: 100, yTiles: 50 });
    const input: BranchInput = {
      spines: [spine],
      caveAreas: [rectForCenterRadius({ xTiles: 50, yTiles: 50 }, 10)],
      zones: [{ center: { xTiles: 50, yTiles: 50 }, radiusTiles: 10 }],
    };
    const branches = carveBranches(grid, input, CONFIG, new SeededRng(42));
    for (const branch of branches) {
      expect(branch.spine.points.length).toBeGreaterThanOrEqual(2);
      for (const point of branch.spine.points) {
        expect(grid.cellAt(point.xTiles, point.yTiles)).toBe(CELL_FLOOR);
      }
      for (let i = 1; i < branch.spine.points.length; i += 1) {
        const prev = branch.spine.points[i - 1];
        const curr = branch.spine.points[i];
        if (!prev || !curr) continue;
        const dx = Math.abs(prev.xTiles - curr.xTiles);
        const dy = Math.abs(prev.yTiles - curr.yTiles);
        expect(dx + dy).toBe(1);
      }
    }
  });

  it('支路 tip 周围有开阔空间（tip box 内至少有一个可行走格）', () => {
    const grid = makeEmptyGrid();
    const spine = makeRouteSpine({ xTiles: 50, yTiles: 50 }, { xTiles: 100, yTiles: 50 });
    const input: BranchInput = {
      spines: [spine],
      caveAreas: [rectForCenterRadius({ xTiles: 50, yTiles: 50 }, 10)],
      zones: [{ center: { xTiles: 50, yTiles: 50 }, radiusTiles: 10 }],
    };
    const branches = carveBranches(grid, input, CONFIG, new SeededRng(42));
    for (const branch of branches) {
      const box = branch.box;
      let openCount = 0;
      for (let y = box.yTiles; y < box.yTiles + box.heightTiles; y += 1) {
        for (let x = box.xTiles; x < box.xTiles + box.widthTiles; x += 1) {
          if (grid.cellAt(x, y) === CELL_FLOOR) openCount += 1;
        }
      }
      expect(openCount).toBeGreaterThan(0);
    }
  });

  it('同 seed 多次生成得到完全相同的支路集合', () => {
    const spine = makeRouteSpine({ xTiles: 50, yTiles: 50 }, { xTiles: 100, yTiles: 50 });
    const input: BranchInput = {
      spines: [spine],
      caveAreas: [rectForCenterRadius({ xTiles: 50, yTiles: 50 }, 10)],
      zones: [{ center: { xTiles: 50, yTiles: 50 }, radiusTiles: 10 }],
    };
    const grid1 = makeEmptyGrid();
    const branches1 = carveBranches(grid1, input, CONFIG, new SeededRng(42));
    const grid2 = makeEmptyGrid();
    const branches2 = carveBranches(grid2, input, CONFIG, new SeededRng(42));
    expect(branches1).toHaveLength(branches2.length);
    for (let i = 0; i < branches1.length; i += 1) {
      const a = branches1[i];
      const b = branches2[i];
      if (!a || !b) continue;
      expect(a.tip).toEqual(b.tip);
      expect(a.spine).toEqual(b.spine);
    }
  });

  it('不同 seed 的支路拓扑不同（tip 位置集合不同）', () => {
    const spine = makeRouteSpine({ xTiles: 50, yTiles: 50 }, { xTiles: 100, yTiles: 50 });
    const input: BranchInput = {
      spines: [spine],
      caveAreas: [rectForCenterRadius({ xTiles: 50, yTiles: 50 }, 10)],
      zones: [{ center: { xTiles: 50, yTiles: 50 }, radiusTiles: 10 }],
    };
    const grid1 = makeEmptyGrid();
    const branches1 = carveBranches(grid1, input, CONFIG, new SeededRng(42));
    const grid2 = makeEmptyGrid();
    const branches2 = carveBranches(grid2, input, CONFIG, new SeededRng(99));
    const tips1 = branches1.map((b) => `${b.tip.xTiles},${b.tip.yTiles}`).sort();
    const tips2 = branches2.map((b) => `${b.tip.xTiles},${b.tip.yTiles}`).sort();
    expect(tips1).not.toEqual(tips2);
  });

  it('支路增加可行走面积（相比无支路）', () => {
    const spine = makeRouteSpine({ xTiles: 50, yTiles: 50 }, { xTiles: 100, yTiles: 50 });
    const input: BranchInput = {
      spines: [spine],
      caveAreas: [rectForCenterRadius({ xTiles: 50, yTiles: 50 }, 10)],
      zones: [{ center: { xTiles: 50, yTiles: 50 }, radiusTiles: 10 }],
    };
    const gridWithout = makeEmptyGrid();
    const gridWith = makeEmptyGrid();
    carveBranches(gridWith, input, CONFIG, new SeededRng(42));
    let countWithout = 0;
    let countWith = 0;
    for (let y = 0; y < CONFIG.heightTiles; y += 1) {
      for (let x = 0; x < CONFIG.widthTiles; x += 1) {
        if (gridWithout.cellAt(x, y) === CELL_FLOOR) countWithout += 1;
        if (gridWith.cellAt(x, y) === CELL_FLOOR) countWith += 1;
      }
    }
    expect(countWith).toBeGreaterThan(countWithout);
  });
});
