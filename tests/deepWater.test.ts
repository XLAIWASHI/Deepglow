import { describe, expect, it } from 'vitest';
import { CELL_DEEP_WATER, CELL_FLOOR, CELL_SHALLOW_WATER, CELL_WALL, TileCellGrid } from '../src/systems/map/caveCarver';
import { labelWaterBodies, minDeepShallowRing, placeDeepWater } from '../src/systems/map/deepWater';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';
import { FIRST_LAYER_MAP_CONFIG, type DeepWaterConfig } from '../src/systems/map/mapConfig';

/**
 * 1.3 先行（用户 2026-11-28 09:47 批准）：浅水保留、大水体内生成深水。
 * 规则：13×13 全水正方形门槛、≥3 格浅水环（深水永不与陆地/墙相邻）、深水块 ≥5×5、单片占比 ≤40%、
 * 保护区不放、深水当不可走仍全可达（主路永不需要结冰）、确定性。
 */

const DEEP: DeepWaterConfig = FIRST_LAYER_MAP_CONFIG.lakes.hydrology.deepWater;
const NO_PROTECTION = { rects: [], points: [] };

function lakeGrid(width: number, height: number, lake: { x: number; y: number; w: number; h: number }): TileCellGrid {
  const grid = new TileCellGrid(width, height, CELL_FLOOR);
  for (let x = 0; x < width; x += 1) { grid.setCell(x, 0, CELL_WALL); grid.setCell(x, height - 1, CELL_WALL); }
  for (let y = 0; y < height; y += 1) { grid.setCell(0, y, CELL_WALL); grid.setCell(width - 1, y, CELL_WALL); }
  grid.fillRect({ xTiles: lake.x, yTiles: lake.y, widthTiles: lake.w, heightTiles: lake.h }, CELL_SHALLOW_WATER);
  return grid;
}

function isWater(grid: TileCellGrid, x: number, y: number): boolean {
  const cell = grid.cellAt(x, y);
  return cell === CELL_SHALLOW_WATER || cell === CELL_DEEP_WATER;
}

/** 每个深水格都被至少一个 size×size 的全深水方块覆盖。 */
function everyDeepInBlock(grid: TileCellGrid, size: number): boolean {
  const covered = new Uint8Array(grid.widthTiles * grid.heightTiles);
  for (let y = 0; y + size <= grid.heightTiles; y += 1) {
    for (let x = 0; x + size <= grid.widthTiles; x += 1) {
      let full = true;
      for (let dy = 0; dy < size && full; dy += 1) for (let dx = 0; dx < size && full; dx += 1) full = grid.cellAt(x + dx, y + dy) === CELL_DEEP_WATER;
      if (!full) continue;
      for (let dy = 0; dy < size; dy += 1) for (let dx = 0; dx < size; dx += 1) covered[(y + dy) * grid.widthTiles + x + dx] = 1;
    }
  }
  for (let y = 0; y < grid.heightTiles; y += 1) {
    for (let x = 0; x < grid.widthTiles; x += 1) if (grid.cellAt(x, y) === CELL_DEEP_WATER && !covered[y * grid.widthTiles + x]) return false;
  }
  return true;
}

/**
 * 深水格周围 `ring` 格（切比雪夫）内没有任何非水格：深水不与陆地/墙相邻，且外侧至少 ring 格浅水。
 * 越界按「水」处理（地下海一直延伸出地图；湖四周有实心边，不受影响）。
 */
function deepTouchesLand(grid: TileCellGrid, ring = DEEP.minShallowRingTiles): boolean {
  for (let y = 0; y < grid.heightTiles; y += 1) {
    for (let x = 0; x < grid.widthTiles; x += 1) {
      if (grid.cellAt(x, y) !== CELL_DEEP_WATER) continue;
      for (let dy = -ring; dy <= ring; dy += 1) {
        for (let dx = -ring; dx <= ring; dx += 1) {
          if (grid.inBounds(x + dx, y + dy) && !isWater(grid, x + dx, y + dy)) return true;
        }
      }
    }
  }
  return false;
}

function reachableCount(grid: TileCellGrid, start: { xTiles: number; yTiles: number }): number {
  const seen = new Uint8Array(grid.widthTiles * grid.heightTiles);
  const queue = [start.yTiles * grid.widthTiles + start.xTiles];
  seen[queue[0] ?? 0] = 1;
  for (let head = 0; head < queue.length; head += 1) {
    const index = queue[head] ?? 0;
    const x = index % grid.widthTiles;
    const y = (index - x) / grid.widthTiles;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (!grid.isWalkable(x + dx, y + dy)) continue;
      const next = (y + dy) * grid.widthTiles + x + dx;
      if (seen[next]) continue;
      seen[next] = 1;
      queue.push(next);
    }
  }
  return queue.length;
}

function gridFromRows(rows: readonly string[]): TileCellGrid {
  const grid = new TileCellGrid(rows[0]?.length ?? 0, rows.length, CELL_WALL);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      const ch = row[x];
      grid.setCell(x, y, ch === '.' ? CELL_FLOOR : ch === '=' ? CELL_SHALLOW_WATER : ch === '~' ? CELL_DEEP_WATER : CELL_WALL);
    }
  });
  return grid;
}

function largestSquareByBody(grid: TileCellGrid): { labels: Int32Array; largest: number[]; sizes: number[] } {
  const { labels, sizes } = labelWaterBodies(grid);
  const dp = new Int32Array(grid.widthTiles * grid.heightTiles);
  const largest = new Array<number>(sizes.length).fill(0);
  for (let y = 0; y < grid.heightTiles; y += 1) {
    for (let x = 0; x < grid.widthTiles; x += 1) {
      const index = y * grid.widthTiles + x;
      if (!isWater(grid, x, y)) continue;
      dp[index] = x === 0 || y === 0 ? 1 : Math.min(dp[index - 1] ?? 0, dp[index - grid.widthTiles] ?? 0, dp[index - grid.widthTiles - 1] ?? 0) + 1;
      const id = labels[index] ?? -1;
      if (id >= 0) largest[id] = Math.max(largest[id] ?? 0, dp[index] ?? 0);
    }
  }
  return { labels, largest, sizes };
}

describe('1.3 先行：大水体内的深水（纯逻辑）', () => {
  it('20×20 湖：生成深水，外侧浅水环 ≥3 格，深水不碰陆地/墙，块 ≥5×5，占比 ≤40%', () => {
    const grid = lakeGrid(40, 40, { x: 10, y: 10, w: 20, h: 20 });
    const result = placeDeepWater(grid, DEEP, NO_PROTECTION, { xTiles: 2, yTiles: 2 });
    expect(result.deepTiles).toBeGreaterThan(0);
    expect(result.bodiesWithDeep).toBe(1);
    expect(minDeepShallowRing(grid)).toBeGreaterThanOrEqual(DEEP.minShallowRingTiles);
    expect(deepTouchesLand(grid)).toBe(false);
    expect(everyDeepInBlock(grid, DEEP.minBlockTiles)).toBe(true);
    expect(result.deepTiles).toBeLessThanOrEqual(400 * DEEP.maxBodyRatio);
    expect(grid.counts().deepWaterTiles).toBe(result.deepTiles);
    // 深水只把浅水改深，不改水量。
    expect(grid.counts().deepWaterTiles + grid.counts().shallowWaterTiles).toBe(400);
  });

  it('放不下 13×13 全水正方形的水体（12×30 长湖）不放深水', () => {
    const grid = lakeGrid(40, 44, { x: 10, y: 6, w: 12, h: 30 });
    const result = placeDeepWater(grid, DEEP, NO_PROTECTION, { xTiles: 2, yTiles: 2 });
    expect(result.deepTiles).toBe(0);
    expect(result.bodies[0]?.largestSquareTiles).toBe(12);
  });

  it('13×13 刚好够门槛：扣掉 3 格浅水环剩中间 7×7；伸出去的 9 格宽水湾核心只有 3 格宽，容不下 5×5，退回浅水', () => {
    const square = lakeGrid(30, 30, { x: 8, y: 8, w: 13, h: 13 });
    expect(placeDeepWater(square, DEEP, NO_PROTECTION, { xTiles: 2, yTiles: 2 }).deepTiles).toBe(49);
    const grid = lakeGrid(44, 30, { x: 8, y: 8, w: 13, h: 13 });
    grid.fillRect({ xTiles: 21, yTiles: 10, widthTiles: 14, heightTiles: 9 }, CELL_SHALLOW_WATER);
    const result = placeDeepWater(grid, DEEP, NO_PROTECTION, { xTiles: 2, yTiles: 2 });
    expect(result.deepTiles).toBeGreaterThan(0);
    expect(everyDeepInBlock(grid, DEEP.minBlockTiles)).toBe(true);
    for (let y = 0; y < grid.heightTiles; y += 1) {
      for (let x = 24; x < grid.widthTiles; x += 1) expect(grid.cellAt(x, y)).not.toBe(CELL_DEEP_WATER);
    }
  });

  it('占比超过上限时提高离岸门槛（深水缩小），直到 ≤ maxBodyRatio', () => {
    const grid = lakeGrid(60, 60, { x: 5, y: 5, w: 50, h: 50 });
    const result = placeDeepWater(grid, { ...DEEP, maxBodyRatio: 0.2 }, NO_PROTECTION, { xTiles: 2, yTiles: 2 });
    expect(result.deepTiles).toBeGreaterThan(0);
    expect(result.deepTiles).toBeLessThanOrEqual(2500 * 0.2);
    expect(result.bodies[0]?.shoreDistanceTiles).toBeGreaterThan(DEEP.minShallowRingTiles + 1);
  });

  it('保护区（点半径＋外扩）与保护格内不放深水', () => {
    const grid = lakeGrid(40, 40, { x: 10, y: 10, w: 20, h: 20 });
    const cells = new Uint8Array(40 * 40);
    for (let y = 10; y < 30; y += 1) cells[y * 40 + 19] = 1; // 一条纵穿湖心的涉水路线
    placeDeepWater(grid, DEEP, { rects: [], points: [{ point: { xTiles: 14, yTiles: 14 }, radiusTiles: 1 }], cells }, { xTiles: 2, yTiles: 2 });
    for (let y = 0; y < 40; y += 1) {
      for (let x = 0; x < 40; x += 1) {
        if (grid.cellAt(x, y) !== CELL_DEEP_WATER) continue;
        expect(Math.abs(x - 19)).toBeGreaterThan(DEEP.protectBufferTiles);
        expect(Math.max(Math.abs(x - 14), Math.abs(y - 14))).toBeGreaterThan(1 + DEEP.protectBufferTiles);
      }
    }
  });

  it('湖心小岛会被深水环隔断：沿穿深水最少的路径清出浅水通道，直到全部可走格可达', () => {
    const grid = lakeGrid(50, 50, { x: 4, y: 4, w: 41, h: 41 });
    grid.fillRect({ xTiles: 23, yTiles: 23, widthTiles: 3, heightTiles: 3 }, CELL_FLOOR);
    const spawn = { xTiles: 2, yTiles: 2 };
    // 放宽占比，让深水在小岛外围成完整的一圈（否则占比上限会先把深水缩没）。
    const result = placeDeepWater(grid, { ...DEEP, maxBodyRatio: 0.7 }, NO_PROTECTION, spawn);
    expect(result.repairs).toBeGreaterThanOrEqual(1);
    expect(result.abandoned).toBe(false);
    expect(result.deepTiles).toBeGreaterThan(0);
    expect(reachableCount(grid, spawn)).toBe(grid.counts().walkableTiles);
    expect(deepTouchesLand(grid)).toBe(false);
    expect(everyDeepInBlock(grid, DEEP.minBlockTiles)).toBe(true);
  });

  it('enabled=false 时不改网格', () => {
    const grid = lakeGrid(40, 40, { x: 10, y: 10, w: 20, h: 20 });
    const before = grid.toRows({ wall: '#', floor: '.', deepWater: '~', shallowWater: '=' });
    expect(placeDeepWater(grid, { ...DEEP, enabled: false }, NO_PROTECTION, { xTiles: 2, yTiles: 2 }).deepTiles).toBe(0);
    expect(grid.toRows({ wall: '#', floor: '.', deepWater: '~', shallowWater: '=' })).toEqual(before);
  });
});

describe('1.3 先行：正式图深水（seed 1–20 全部断言）', () => {
  it('深水只在 ≥13×13 的水体里、永不碰陆地/墙、块 ≥5×5、单片占比 ≤40%、保护点不是深水、深水当不可走全可达', () => {
    let withDeep = 0;
    for (let seed = 1; seed <= 20; seed += 1) {
      const map = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
      expect(map.failures).toEqual([]);
      const grid = gridFromRows(map.level.rows);
      // 09:51 起：网格深水＝湖里深水＋地下海深海；地下海那片水贴着地图边（湖不会，四周有实心边），统计时排除。
      expect(grid.counts().deepWaterTiles).toBe(map.hydrology.deepWater.deepTiles + (map.hydrology.sea?.deepTiles ?? 0));
      if (map.hydrology.deepWater.deepTiles > 0) withDeep += 1;
      expect(deepTouchesLand(grid)).toBe(false);
      expect(everyDeepInBlock(grid, DEEP.minBlockTiles)).toBe(true);
      const bodies = largestSquareByBody(grid);
      const touchesEdge = new Set<number>();
      for (let x = 0; x < grid.widthTiles; x += 1) for (const y of [0, grid.heightTiles - 1]) touchesEdge.add(bodies.labels[y * grid.widthTiles + x] ?? -1);
      for (let y = 0; y < grid.heightTiles; y += 1) for (const x of [0, grid.widthTiles - 1]) touchesEdge.add(bodies.labels[y * grid.widthTiles + x] ?? -1);
      const deepPerBody = new Array<number>(bodies.sizes.length).fill(0);
      for (let index = 0; index < bodies.labels.length; index += 1) {
        const x = index % grid.widthTiles;
        if (grid.cellAt(x, (index - x) / grid.widthTiles) !== CELL_DEEP_WATER) continue;
        const id = bodies.labels[index] ?? -1;
        deepPerBody[id] = (deepPerBody[id] ?? 0) + 1;
      }
      deepPerBody.forEach((count, id) => {
        if (count === 0 || touchesEdge.has(id)) return;
        expect(bodies.largest[id]).toBeGreaterThanOrEqual(DEEP.minSquareTiles);
        expect(count).toBeLessThanOrEqual((bodies.sizes[id] ?? 0) * DEEP.maxBodyRatio);
      });
      // 去掉深水（当不可走）后仍全可达。
      expect(map.reachableTiles).toBe(map.counts.walkableTiles);
      expect(reachableCount(grid, map.spawn)).toBe(map.counts.walkableTiles);
      // 出生、出口、Boss、支路末端、遭遇、资源、交互物都不在深水上。
      const points = [
        map.spawn, map.exit, map.bossSpawn, map.bossGate, ...map.branchTips, ...map.resourcePoints,
        ...map.level.encounters.map((enc) => ({ xTiles: enc.x_tiles, yTiles: enc.y_tiles })),
        ...map.level.object_placements.map((obj) => ({ xTiles: obj.x_tiles, yTiles: obj.y_tiles })),
      ];
      for (const point of points) expect(grid.cellAt(point.xTiles, point.yTiles)).not.toBe(CELL_DEEP_WATER);
    }
    // 统计（11-28 实测 16/20 张图有深水）：至少一半的图出现深水，否则门槛形同虚设。
    expect(withDeep).toBeGreaterThanOrEqual(10);
  }, 60_000);

  it('同 seed 逐字节一致（含深水与统计）', () => {
    const a = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, 12);
    const b = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, 12);
    expect(b.level.rows).toEqual(a.level.rows);
    expect(JSON.stringify(b.hydrology.deepWater)).toBe(JSON.stringify(a.hydrology.deepWater));
    expect(a.hydrology.deepWater.deepTiles).toBeGreaterThan(0);
  });
});
