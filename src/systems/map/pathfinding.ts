import type { WalkabilitySource } from './connectivity';
import { TILE_SIZE } from '../../game/scaling';

export type PathfindingStatus = 'found' | 'invalid-start' | 'invalid-goal' | 'unreachable';
export type PathfindingAdjacency = 4 | 8;

export interface PathfindingOptions {
  readonly adjacency?: PathfindingAdjacency;
  /** 8 邻域默认禁止穿过两个相邻墙的夹角。 */
  readonly preventCornerCutting?: boolean;
  readonly tileSizePx?: number;
}

export interface PathfindingResult {
  readonly status: PathfindingStatus;
  /** 含起点与终点；失败时为空。 */
  readonly path: readonly TilePoint[];
  /** 相邻格转移数（path.length - 1）。 */
  readonly tileSteps: number;
  /** 路径格数，含起点与终点。 */
  readonly tileCount: number;
  /** 按 Cardinal=1、Diagonal=√2 累计的格代价。 */
  readonly costTiles: number;
  /** 沿实际折线的像素距离，而非起点终点直线距离。 */
  readonly pixelDistance: number;
  readonly expandedNodes: number;
}

export interface TilePoint {
  readonly xTiles: number;
  readonly yTiles: number;
}

interface HeapEntry {
  readonly index: number;
  readonly f: number;
  readonly g: number;
}

/** 稳定二叉最小堆：f 相同时按格索引排序，不依赖插入先后。 */
class MinHeap {
  private readonly entries: HeapEntry[] = [];

  get size(): number {
    return this.entries.length;
  }

  push(entry: HeapEntry): void {
    this.entries.push(entry);
    let child = this.entries.length - 1;
    while (child > 0) {
      const parent = Math.floor((child - 1) / 2);
      const parentEntry = this.entries[parent];
      const childEntry = this.entries[child];
      if (!parentEntry || !childEntry || comesBefore(parentEntry, childEntry)) break;
      this.entries[parent] = childEntry;
      this.entries[child] = parentEntry;
      child = parent;
    }
  }

  pop(): HeapEntry | undefined {
    const first = this.entries[0];
    const last = this.entries.pop();
    if (!first || !last || this.entries.length === 0) return first;
    this.entries[0] = last;
    let parent = 0;
    while (true) {
      const left = parent * 2 + 1;
      const right = left + 1;
      const parentEntry = this.entries[parent];
      if (!parentEntry) break;
      let child = left;
      let childEntry = this.entries[left];
      const rightEntry = this.entries[right];
      if (rightEntry && (!childEntry || comesBefore(rightEntry, childEntry))) {
        child = right;
        childEntry = rightEntry;
      }
      if (!childEntry || !comesBefore(childEntry, parentEntry)) break;
      this.entries[parent] = childEntry;
      this.entries[child] = parentEntry;
      parent = child;
    }
    return first;
  }
}

function comesBefore(a: HeapEntry, b: HeapEntry): boolean {
  return a.f < b.f || (a.f === b.f && a.index < b.index);
}

// 固定方向顺序；不要用对象/Map 迭代或随机方向打破 A* 的并列优先级。
const CARDINAL_DIRECTIONS: readonly (readonly [number, number, number])[] = [
  [1, 0, 1],
  [0, -1, 1],
  [-1, 0, 1],
  [0, 1, 1],
];
const DIAGONAL_DIRECTIONS: readonly (readonly [number, number, number])[] = [
  [1, 1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
  [1, -1, Math.SQRT2],
];

function failed(status: PathfindingStatus, expandedNodes = 0): PathfindingResult {
  return { status, path: [], tileSteps: 0, tileCount: 0, costTiles: 0, pixelDistance: 0, expandedNodes };
}

function inBounds(source: WalkabilitySource, point: TilePoint): boolean {
  return Number.isInteger(point.xTiles) && Number.isInteger(point.yTiles) &&
    point.xTiles >= 0 && point.yTiles >= 0 &&
    point.xTiles < source.widthTiles && point.yTiles < source.heightTiles;
}

/** 将脚点投影到最近可行走格；正好压在格边时优先上方，避免锚点落在墙格。 */
export function nearestWalkableTile(
  source: WalkabilitySource,
  x: number,
  y: number,
  tileSizePx: number = TILE_SIZE,
): TilePoint | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(tileSizePx) || tileSizePx <= 0) return null;
  const baseX = Math.floor(x / tileSizePx);
  const baseY = Math.floor(y / tileSizePx);
  let best: TilePoint | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const candidate = { xTiles: baseX + dx, yTiles: baseY + dy };
      if (!inBounds(source, candidate) || !source.isWalkable(candidate.xTiles, candidate.yTiles)) continue;
      const centerX = (candidate.xTiles + 0.5) * tileSizePx;
      const centerY = (candidate.yTiles + 0.5) * tileSizePx;
      const distance = (centerX - x) ** 2 + (centerY - y) ** 2;
      if (distance < bestDistance || (distance === bestDistance && best &&
        (candidate.yTiles < best.yTiles || (candidate.yTiles === best.yTiles && candidate.xTiles < best.xTiles)))) {
        best = candidate;
        bestDistance = distance;
      }
    }
  }
  return best;
}

/**
 * 确定性 A*。4 邻域用 Manhattan，8 邻域用 octile 距离（对角步代价 √2）；两者在各自邻域下
 * 都可采纳且一致，所以终点第一次出堆即为最短路（I08：旧版在 8 邻域用 Manhattan 会高估）。
 * 禁切角只会让真实代价更高，不破坏可采纳性。不读取也不生成 RNG。
 */
export function findPath(
  source: WalkabilitySource,
  start: TilePoint,
  goal: TilePoint,
  options: PathfindingOptions = {},
): PathfindingResult {
  if (!inBounds(source, start) || !source.isWalkable(start.xTiles, start.yTiles)) return failed('invalid-start');
  if (!inBounds(source, goal) || !source.isWalkable(goal.xTiles, goal.yTiles)) return failed('invalid-goal');
  if (start.xTiles === goal.xTiles && start.yTiles === goal.yTiles) {
    return { status: 'found', path: [start], tileSteps: 0, tileCount: 1, costTiles: 0, pixelDistance: 0, expandedNodes: 0 };
  }

  const adjacency = options.adjacency ?? 8;
  const tileSizePx = options.tileSizePx ?? TILE_SIZE;
  if (adjacency !== 4 && adjacency !== 8) throw new Error(`不支持的寻路邻域：${adjacency}`);
  if (!Number.isFinite(tileSizePx) || tileSizePx <= 0) throw new Error('tileSizePx 必须为正数');
  const directions = adjacency === 4
    ? CARDINAL_DIRECTIONS
    : [...CARDINAL_DIRECTIONS, ...DIAGONAL_DIRECTIONS];
  const preventCornerCutting = options.preventCornerCutting ?? true;
  const size = source.widthTiles * source.heightTiles;
  const startIndex = start.yTiles * source.widthTiles + start.xTiles;
  const goalIndex = goal.yTiles * source.widthTiles + goal.xTiles;
  const g = new Float64Array(size).fill(Number.POSITIVE_INFINITY);
  const parents = new Int32Array(size).fill(-1);
  const heap = new MinHeap();
  const heuristic = (index: number): number => {
    const dx = Math.abs((index % source.widthTiles) - goal.xTiles);
    const dy = Math.abs(Math.floor(index / source.widthTiles) - goal.yTiles);
    if (adjacency === 4) return dx + dy;
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  g[startIndex] = 0;
  heap.push({ index: startIndex, f: heuristic(startIndex), g: 0 });
  let expandedNodes = 0;

  while (heap.size > 0) {
    const entry = heap.pop();
    if (!entry) break;
    // 同一格可能因更优 g 被多次入堆；只处理与当前最优 g 一致的条目，旧条目直接丢弃。
    if (entry.g !== g[entry.index]) continue;
    expandedNodes += 1;
    if (entry.index === goalIndex) break;
    const x = entry.index % source.widthTiles;
    const y = Math.floor(entry.index / source.widthTiles);
    for (const [dx, dy, stepCost] of directions) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= source.widthTiles || ny >= source.heightTiles) continue;
      const nextIndex = ny * source.widthTiles + nx;
      if (!source.isWalkable(nx, ny)) continue;
      if (dx !== 0 && dy !== 0 && preventCornerCutting &&
        (!source.isWalkable(x + dx, y) || !source.isWalkable(x, y + dy))) continue;
      const tentative = (g[entry.index] ?? Number.POSITIVE_INFINITY) + stepCost;
      if (tentative >= (g[nextIndex] ?? Number.POSITIVE_INFINITY)) continue;
      g[nextIndex] = tentative;
      parents[nextIndex] = entry.index;
      heap.push({ index: nextIndex, f: tentative + heuristic(nextIndex), g: tentative });
    }
  }

  if (!Number.isFinite(g[goalIndex] ?? Number.POSITIVE_INFINITY)) return failed('unreachable', expandedNodes);
  const reversed: TilePoint[] = [];
  let cursor = goalIndex;
  while (cursor >= 0) {
    reversed.push({ xTiles: cursor % source.widthTiles, yTiles: Math.floor(cursor / source.widthTiles) });
    if (cursor === startIndex) break;
    cursor = parents[cursor] ?? -1;
  }
  const path = reversed.reverse();
  let pixelDistance = 0;
  for (let index = 1; index < path.length; index += 1) {
    const previous = path[index - 1];
    const current = path[index];
    if (!previous || !current) continue;
    pixelDistance += Math.hypot(current.xTiles - previous.xTiles, current.yTiles - previous.yTiles) * tileSizePx;
  }
  return {
    status: 'found',
    path,
    tileSteps: path.length - 1,
    tileCount: path.length,
    costTiles: g[goalIndex] ?? 0,
    pixelDistance,
    expandedNodes,
  };
}
