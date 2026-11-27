import { describe, expect, it } from 'vitest';
import { findPath, nearestWalkableTile, type PathfindingAdjacency, type TilePoint } from '../src/systems/map/pathfinding';
import type { WalkabilitySource } from '../src/systems/map/connectivity';

function grid(rows: readonly string[]): WalkabilitySource {
  return {
    widthTiles: rows[0]?.length ?? 0,
    heightTiles: rows.length,
    isWalkable: (x, y) => rows[y]?.[x] === '.',
  };
}

function referenceCost(source: WalkabilitySource, start: TilePoint, goal: TilePoint, adjacency: PathfindingAdjacency): number {
  const distances = new Map<number, number>([[start.yTiles * source.widthTiles + start.xTiles, 0]]);
  const pending = new Set(distances.keys());
  while (pending.size > 0) {
    let current = -1;
    let currentDistance = Infinity;
    for (const index of pending) {
      const distance = distances.get(index) ?? Infinity;
      if (distance < currentDistance || (distance === currentDistance && index < current)) {
        current = index;
        currentDistance = distance;
      }
    }
    if (current < 0) break;
    pending.delete(current);
    if (current === goal.yTiles * source.widthTiles + goal.xTiles) return currentDistance;
    const x = current % source.widthTiles;
    const y = Math.floor(current / source.widthTiles);
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if ((dx === 0 && dy === 0) || (adjacency === 4 && dx !== 0 && dy !== 0)) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (!source.isWalkable(nx, ny)) continue;
        if (dx !== 0 && dy !== 0 && (!source.isWalkable(nx, y) || !source.isWalkable(x, ny))) continue;
        const next = ny * source.widthTiles + nx;
        const nextDistance = currentDistance + (dx !== 0 && dy !== 0 ? Math.SQRT2 : 1);
        if (nextDistance < (distances.get(next) ?? Infinity)) {
          distances.set(next, nextDistance);
          pending.add(next);
        }
      }
    }
  }
  return Infinity;
}

describe('确定性 A*', () => {
  it('脚点落在墙格或格边时投影到最近可行走格', () => {
    const source = grid(['.....', '..#..', '.....']);
    expect(nearestWalkableTile(source, 40, 24, 16)).toEqual({ xTiles: 2, yTiles: 0 });
    expect(nearestWalkableTile(source, 40, 16, 16)).toEqual({ xTiles: 2, yTiles: 0 });
    expect(nearestWalkableTile(source, -100, 8, 16)).toBeNull();
  });

  it('4/8 邻域结果与独立 Dijkstra 参考代价一致（含绕墙与对角）', () => {
    const source = grid([
      '.......',
      '..#....',
      '..#.#..',
      '....#..',
      '.#...#.',
      '.......',
    ]);
    const start = { xTiles: 0, yTiles: 0 };
    const goal = { xTiles: 6, yTiles: 5 };
    for (const adjacency of [4, 8] as const) {
      const result = findPath(source, start, goal, { adjacency, tileSizePx: 16 });
      expect(result.status).toBe('found');
      expect(result.costTiles).toBeCloseTo(referenceCost(source, start, goal, adjacency), 10);
      expect(result.tileCount).toBe(result.path.length);
      expect(result.tileSteps).toBe(result.path.length - 1);
      expect(result.path[0]).toEqual(start);
      expect(result.path.at(-1)).toEqual(goal);
      for (let index = 1; index < result.path.length; index += 1) {
        const a = result.path[index - 1];
        const b = result.path[index];
        expect(a && b && source.isWalkable(b.xTiles, b.yTiles)).toBe(true);
        if (a && b && a.xTiles !== b.xTiles && a.yTiles !== b.yTiles) {
          expect(source.isWalkable(b.xTiles, a.yTiles) && source.isWalkable(a.xTiles, b.yTiles)).toBe(true);
        }
      }
    }
  });

  it('墙、越界、非整数和起终点不可走都有明确失败状态', () => {
    const source = grid(['...', '.#.', '...']);
    expect(findPath(source, { xTiles: 0, yTiles: 0 }, { xTiles: 1, yTiles: 1 }).status).toBe('invalid-goal');
    expect(findPath(source, { xTiles: 1, yTiles: 1 }, { xTiles: 2, yTiles: 2 }).status).toBe('invalid-start');
    expect(findPath(source, { xTiles: -1, yTiles: 0 }, { xTiles: 2, yTiles: 2 }).status).toBe('invalid-start');
    expect(findPath(source, { xTiles: 0, yTiles: 0 }, { xTiles: 3, yTiles: 2 }).status).toBe('invalid-goal');
    expect(findPath(source, { xTiles: 0.5, yTiles: 0 }, { xTiles: 2, yTiles: 2 }).status).toBe('invalid-start');
  });

  it('不可达返回空路径并报告已扩展节点', () => {
    const result = findPath(grid(['.#.', '.#.', '.#.']), { xTiles: 0, yTiles: 1 }, { xTiles: 2, yTiles: 1 });
    expect(result.status).toBe('unreachable');
    expect(result.path).toEqual([]);
    expect(result.pixelDistance).toBe(0);
    expect(result.expandedNodes).toBeGreaterThan(0);
  });

  it('8 邻域默认禁切角，显式关闭后才允许穿过墙夹角', () => {
    const source = grid(['.#.', '#..', '...']);
    const start = { xTiles: 0, yTiles: 0 };
    const goal = { xTiles: 1, yTiles: 1 };
    const blocked = findPath(source, start, goal, { adjacency: 8 });
    expect(blocked.status).toBe('unreachable');
    const allowed = findPath(source, start, goal, { adjacency: 8, preventCornerCutting: false });
    expect(allowed.status).toBe('found');
    expect(allowed.tileSteps).toBe(1);
    expect(allowed.pixelDistance).toBeCloseTo(16 * Math.SQRT2);
  });

  it('I08 审计反例：8 邻域返回最短路（旧 Manhattan 启发式得到 12.243）', () => {
    const source = grid([
      '....#...',
      '#.#..#..',
      '.......#',
      '.#......',
      '##...#.#',
      '#.......',
      '..#.....',
      '#.#..#..',
    ]);
    const start = { xTiles: 0, yTiles: 0 };
    const goal = { xTiles: 7, yTiles: 7 };
    const result = findPath(source, start, goal, { adjacency: 8 });
    expect(result.status).toBe('found');
    expect(result.costTiles).toBeCloseTo(6 + 4 * Math.SQRT2, 9); // 11.657，独立 Dijkstra 同值
    expect(result.costTiles).toBeCloseTo(referenceCost(source, start, goal, 8), 9);
  });

  it('随机地图上 4/8 邻域代价均与独立 Dijkstra 一致', () => {
    let seed = 20261126;
    const random = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    let compared = 0;
    for (let round = 0; round < 60; round += 1) {
      const rows = Array.from({ length: 10 }, () =>
        Array.from({ length: 12 }, () => (random() < 0.28 ? '#' : '.')).join(''));
      const source = grid(rows);
      const open: TilePoint[] = [];
      rows.forEach((row, y) => [...row].forEach((cell, x) => { if (cell === '.') open.push({ xTiles: x, yTiles: y }); }));
      const start = open[0];
      const goal = open.at(-1);
      if (!start || !goal) continue;
      for (const adjacency of [4, 8] as const) {
        const expected = referenceCost(source, start, goal, adjacency);
        const result = findPath(source, start, goal, { adjacency });
        if (!Number.isFinite(expected)) {
          expect(result.status).toBe('unreachable');
          continue;
        }
        expect(result.status).toBe('found');
        expect(result.costTiles).toBeCloseTo(expected, 9);
        compared += 1;
      }
    }
    expect(compared).toBeGreaterThan(40);
  });

  it('同点为零步；并列路径与扩展数逐次稳定', () => {
    const source = grid(['.....', '.....', '.....']);
    expect(findPath(source, { xTiles: 2, yTiles: 1 }, { xTiles: 2, yTiles: 1 })).toMatchObject({
      status: 'found', tileSteps: 0, tileCount: 1, pixelDistance: 0,
    });
    const first = findPath(source, { xTiles: 0, yTiles: 2 }, { xTiles: 4, yTiles: 0 });
    for (let index = 0; index < 5; index += 1) expect(findPath(source, { xTiles: 0, yTiles: 2 }, { xTiles: 4, yTiles: 0 })).toEqual(first);
  });
});
