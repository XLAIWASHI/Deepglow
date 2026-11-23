/**
 * 可行走连通性检查：4 邻域 BFS，越界与非地板格视为不可走。
 * 设计大纲 §3.3 要求生成后检查出口、关键道具与补给点可达性，这里给出唯一实现。
 */

export interface WalkabilitySource {
  readonly widthTiles: number;
  readonly heightTiles: number;
  isWalkable(xTiles: number, yTiles: number): boolean;
}

export interface RequiredPoint {
  readonly label: string;
  readonly xTiles: number;
  readonly yTiles: number;
}

export interface ConnectivityReport {
  readonly ok: boolean;
  readonly failures: readonly string[];
  readonly reachableTiles: number;
}

const DIRECTIONS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function reachableMask(source: WalkabilitySource, startXTiles: number, startYTiles: number): Uint8Array {
  const mask = new Uint8Array(source.widthTiles * source.heightTiles);
  if (!source.isWalkable(startXTiles, startYTiles)) return mask;
  const queue: number[] = [startYTiles * source.widthTiles + startXTiles];
  mask[startYTiles * source.widthTiles + startXTiles] = 1;
  for (let head = 0; head < queue.length; head += 1) {
    const packed = queue[head] ?? 0;
    const x = packed % source.widthTiles;
    const y = Math.floor(packed / source.widthTiles);
    for (const [dx, dy] of DIRECTIONS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= source.widthTiles || ny >= source.heightTiles) continue;
      const index = ny * source.widthTiles + nx;
      if (mask[index] === 1) continue;
      if (!source.isWalkable(nx, ny)) continue;
      mask[index] = 1;
      queue.push(index);
    }
  }
  return mask;
}

export function countReachable(mask: Uint8Array): number {
  let total = 0;
  for (let index = 0; index < mask.length; index += 1) {
    if (mask[index] === 1) total += 1;
  }
  return total;
}

/**
 * 出生点必须能走到所有必需点。返回逐条失败原因，调用方据此决定重试或回退固定布局。
 */
export function validateConnectivity(
  source: WalkabilitySource,
  spawn: RequiredPoint,
  required: readonly RequiredPoint[],
): ConnectivityReport {
  const failures: string[] = [];
  if (!source.isWalkable(spawn.xTiles, spawn.yTiles)) {
    failures.push(`出生点不可行走：${spawn.label} (${spawn.xTiles},${spawn.yTiles})`);
    return { ok: false, failures, reachableTiles: 0 };
  }
  const mask = reachableMask(source, spawn.xTiles, spawn.yTiles);
  for (const point of required) {
    if (!source.isWalkable(point.xTiles, point.yTiles)) {
      failures.push(`${point.label} 落在不可行走格：(${point.xTiles},${point.yTiles})`);
      continue;
    }
    if (mask[point.yTiles * source.widthTiles + point.xTiles] !== 1) {
      failures.push(`${point.label} 从出生点不可达：(${point.xTiles},${point.yTiles})`);
    }
  }
  return { ok: failures.length === 0, failures, reachableTiles: countReachable(mask) };
}
