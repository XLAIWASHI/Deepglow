import { describe, expect, it } from 'vitest';
import { CELL_DEEP_WATER, CELL_FLOOR, CELL_SHALLOW_WATER, CELL_WALL, TileCellGrid } from '../src/systems/map/caveCarver';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';
import { FIRST_LAYER_MAP_CONFIG } from '../src/systems/map/mapConfig';
import { SeededRng } from '../src/systems/map/seededRandom';
import {
  SEA_SIDES,
  edgeDistanceOf,
  guardedCoastDepths,
  nodeAreaForSea,
  pickSeaBand,
  type SeaSide,
} from '../src/systems/map/undergroundSea';

/**
 * 地下海（用户 2026-11-28 09:51 批准）：每张图按 seed 选一条边铺海带；海岸 ≥3 格浅水、再往外深海一直到地图边；
 * 海带在节点放置前预留，节点腔/保护区不进海带；深海当不可走仍全可达；确定性；四条边都会被抽到。
 */

const CONFIG = FIRST_LAYER_MAP_CONFIG;
const SEA = CONFIG.lakes.hydrology.sea;
const RING = CONFIG.lakes.hydrology.deepWater.minShallowRingTiles;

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

function isWater(grid: TileCellGrid, x: number, y: number): boolean {
  const cell = grid.cellAt(x, y);
  return cell === CELL_SHALLOW_WATER || cell === CELL_DEEP_WATER;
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

function edgeCells(grid: TileCellGrid, side: SeaSide): Array<{ x: number; y: number }> {
  const cells: Array<{ x: number; y: number }> = [];
  const horizontal = side === 'left' || side === 'right';
  const length = horizontal ? grid.heightTiles : grid.widthTiles;
  for (let i = 0; i < length; i += 1) {
    if (side === 'left') cells.push({ x: 0, y: i });
    else if (side === 'right') cells.push({ x: grid.widthTiles - 1, y: i });
    else if (side === 'top') cells.push({ x: i, y: 0 });
    else cells.push({ x: i, y: grid.heightTiles - 1 });
  }
  return cells;
}

const OPPOSITE: Record<SeaSide, SeaSide> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };

describe('地下海：纯逻辑', () => {
  it('选边与深度在配置范围内，节点区域按 reserveTiles 让出海带那一侧', () => {
    const seen = new Set<SeaSide>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const band = pickSeaBand(CONFIG, new SeededRng(seed));
      expect(band).not.toBeNull();
      if (!band) continue;
      seen.add(band.side);
      const range = band.side === 'left' || band.side === 'right' ? SEA.depthTilesLeftRight : SEA.depthTilesTopBottom;
      expect(band.depthTiles).toBeGreaterThanOrEqual(range[0]);
      expect(band.depthTiles).toBeLessThanOrEqual(range[1]);
      const area = nodeAreaForSea(CONFIG, band);
      const horizontal = band.side === 'left' || band.side === 'right';
      expect(area.config.widthTiles).toBe(horizontal ? CONFIG.widthTiles - band.reserveTiles : CONFIG.widthTiles);
      expect(area.config.heightTiles).toBe(horizontal ? CONFIG.heightTiles : CONFIG.heightTiles - band.reserveTiles);
      expect(area.offset.xTiles).toBe(band.side === 'left' ? band.reserveTiles : 0);
      expect(area.offset.yTiles).toBe(band.side === 'top' ? band.reserveTiles : 0);
      expect(band.reserveTiles).toBeGreaterThan(band.depthTiles + SEA.coastAmplitudeTiles);
    }
    expect([...seen].sort()).toEqual([...SEA_SIDES].sort());
    expect(pickSeaBand({ ...CONFIG, lakes: { hydrology: { ...CONFIG.lakes.hydrology, sea: { ...SEA, enabled: false } } } }, new SeededRng(1))).toBeNull();
  });

  it('海岸线是弯的（不是直线），并且遇到保护区会退让成岬角', () => {
    const band = { side: 'left' as const, depthTiles: 15, noiseSeed: 12345, reserveTiles: 29 };
    const free = guardedCoastDepths({ widthTiles: 256, heightTiles: 144 }, band, SEA, []);
    const distinct = new Set(Array.from(free));
    expect(distinct.size).toBeGreaterThan(2);
    for (const depth of free) {
      expect(depth).toBeGreaterThanOrEqual(15 - SEA.coastAmplitudeTiles);
      expect(depth).toBeLessThanOrEqual(15 + SEA.coastAmplitudeTiles);
    }
    const zone = { point: { xTiles: 20, yTiles: 70 }, radiusTiles: 10 };
    const guarded = guardedCoastDepths({ widthTiles: 256, heightTiles: 144 }, band, SEA, [zone]);
    for (let y = 60; y <= 80; y += 1) expect(guarded[y]).toBeLessThanOrEqual(20 - 10 - SEA.headlandShoulderTiles);
    expect(guarded[20]).toBe(free[20]);
  });
});

describe('地下海：正式图 seed 1–20', () => {
  it('每张图一条边是海：海一直铺到地图边，对边仍是墙；深海外侧 ≥3 格浅水；节点腔不进海带；全可达；四条边都出现过', () => {
    const sides = new Set<SeaSide>();
    for (let seed = 1; seed <= 20; seed += 1) {
      const map = generateLayerOneMap(CONFIG, seed);
      expect(map.failures).toEqual([]);
      const sea = map.hydrology.sea;
      expect(sea).not.toBeNull();
      if (!sea) continue;
      sides.add(sea.side);
      expect(sea.zoneTiles).toBeGreaterThan(1000);
      expect(sea.deepTiles).toBeGreaterThan(500);
      expect(sea.accessRoutes).toBeGreaterThanOrEqual(SEA.accessRoutes);
      const grid = gridFromRows(map.level.rows);

      // 海铺到地图边（岬角可以把少数位置压成岩岸），对边仍是墙。
      const edge = edgeCells(grid, sea.side);
      const wet = edge.filter((cell) => isWater(grid, cell.x, cell.y)).length;
      expect(wet).toBeGreaterThanOrEqual(edge.length * 0.7);
      const deepAtEdge = edge.filter((cell) => grid.cellAt(cell.x, cell.y) === CELL_DEEP_WATER).length;
      // 上下边节点只多让 1 格（不然少一行节点），大腔贴近海时岬角周围是浅水，11-28 实测最低约 43% 的地图边是深海。
      expect(deepAtEdge).toBeGreaterThanOrEqual(edge.length * 0.35);
      for (const cell of edgeCells(grid, OPPOSITE[sea.side])) expect(grid.cellAt(cell.x, cell.y)).toBe(CELL_WALL);

      // 深海（和湖深水）周围 RING 格内没有陆地/墙；越界算海。
      for (let y = 0; y < grid.heightTiles; y += 1) {
        for (let x = 0; x < grid.widthTiles; x += 1) {
          if (grid.cellAt(x, y) !== CELL_DEEP_WATER) continue;
          for (let dy = -RING; dy <= RING; dy += 1) {
            for (let dx = -RING; dx <= RING; dx += 1) {
              if (grid.inBounds(x + dx, y + dy)) expect(isWater(grid, x + dx, y + dy)).toBe(true);
            }
          }
        }
      }

      // 节点中心不在海带里，节点腔保护方块（半径+2）里没有深水。
      for (const node of map.nodes) {
        expect(edgeDistanceOf(sea.side, grid, node.center.xTiles, node.center.yTiles)).toBeGreaterThanOrEqual(sea.depthTiles + SEA.coastAmplitudeTiles);
        expect(isWater(grid, node.center.xTiles, node.center.yTiles)).toBe(false);
        const r = node.radiusTiles + 2;
        for (let y = node.center.yTiles - r; y <= node.center.yTiles + r; y += 1) {
          for (let x = node.center.xTiles - r; x <= node.center.xTiles + r; x += 1) expect(grid.cellAt(x, y)).not.toBe(CELL_DEEP_WATER);
        }
      }

      // 出生/出口/Boss/支路末端/遭遇/资源/物件都不在深水上，物件与装饰不在海水里。
      const points = [
        map.spawn, map.exit, map.bossSpawn, map.bossGate, ...map.branchTips, ...map.resourcePoints,
        ...map.level.encounters.map((enc) => ({ xTiles: enc.x_tiles, yTiles: enc.y_tiles })),
      ];
      for (const point of points) expect(grid.cellAt(point.xTiles, point.yTiles)).not.toBe(CELL_DEEP_WATER);
      for (const object of map.level.object_placements) expect(isWater(grid, object.x_tiles, object.y_tiles)).toBe(false);

      // 深海当不可走：全部可走格仍从出生点可达。
      expect(map.reachableTiles).toBe(map.counts.walkableTiles);
      expect(reachableCount(grid, map.spawn)).toBe(map.counts.walkableTiles);
    }
    expect([...sides].sort()).toEqual([...SEA_SIDES].sort());
  }, 90_000);

  it('同 seed 逐字节一致（含海带）', () => {
    const a = generateLayerOneMap(CONFIG, 5);
    const b = generateLayerOneMap(CONFIG, 5);
    expect(b.level.rows).toEqual(a.level.rows);
    expect(b.hydrology.sea).toEqual(a.hydrology.sea);
  });
});
