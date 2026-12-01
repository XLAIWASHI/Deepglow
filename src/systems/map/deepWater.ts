import type { DeepWaterConfig, TilePoint, TileRect } from './mapConfig';
import { CELL_DEEP_WATER, CELL_SHALLOW_WATER, type TileCellGrid } from './caveCarver';

/**
 * 1.3 先行（用户 2026-11-28 09:47 批准）：大水体内生成深水。纯逻辑、确定性（不用随机数）。
 *
 * 规则：
 * - 只看 4 连通浅水体；水体里能放下 `minSquareTiles`×`minSquareTiles` 全水正方形才考虑；
 * - 深水 = 该水体中与最近非水格之间隔着 ≥ `minShallowRingTiles` 格水的格（切比雪夫距离 ≥ 环宽＋1，
 *   紧贴非水格的距离记 1）——深水四周至少这么宽一圈浅水，**深水永不与陆地/墙相邻**；越界按非水处理；
 * - 深水块做 `minBlockTiles`×`minBlockTiles` 开运算：容不下这个方块的深水退回浅水；
 * - 单片水深水占比超过 `maxBodyRatio` 时把离岸门槛逐格提高，直到不超；
 * - 保护区（矩形/点半径）与保护格（湖内回填的穿湖涉水路线）及其 `protectBufferTiles` 邻域不放深水；
 * - 主路永远不需要结冰：深水当不可走，出生点出发若有可走格不可达，沿「穿过深水最少」的路径清出
 *   宽 `repairChannelTiles` 的浅水通道，再重新做开运算，直到所有可走格可达。
 */

export interface DeepWaterProtection {
  /** 不放深水的矩形（节点腔、Boss 腔等）。 */
  readonly rects: readonly TileRect[];
  /** 不放深水的点＋切比雪夫半径（出生、支路末端、Boss 场入口等）。 */
  readonly points: readonly { readonly point: TilePoint; readonly radiusTiles: number }[];
  /** 不放深水的单格（例如湖内回填出来的穿湖涉水路线）；长度 = 宽×高，1 = 保护。 */
  readonly cells?: Uint8Array;
}

export interface DeepWaterBodyStat {
  /** 水体格数（4 连通浅水）。 */
  readonly waterTiles: number;
  /** 水体内能放下的最大全水正方形边长。 */
  readonly largestSquareTiles: number;
  /** 最终深水格数。 */
  readonly deepTiles: number;
  /** 实际使用的离岸切比雪夫门槛（＝浅水环宽＋1；占比超限时会提高）；没放深水为 0。 */
  readonly shoreDistanceTiles: number;
}

export interface DeepWaterResult {
  readonly deepTiles: number;
  readonly bodies: readonly DeepWaterBodyStat[];
  /** 带深水的水体数。 */
  readonly bodiesWithDeep: number;
  /** 为保证可达而清出浅水通道的次数。 */
  readonly repairs: number;
  /** 修通道时退回浅水的深水格数（含开运算连带退回）。 */
  readonly repairedTiles: number;
  /** 修通道超过轮数上限时整片撤销深水（理论上不应出现，汇报用）。 */
  readonly abandoned: boolean;
}

export const EMPTY_DEEP_WATER_RESULT: DeepWaterResult = {
  deepTiles: 0,
  bodies: [],
  bodiesWithDeep: 0,
  repairs: 0,
  repairedTiles: 0,
  abandoned: false,
};

const N4: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function isWaterCell(cell: number): boolean {
  return cell === CELL_SHALLOW_WATER || cell === CELL_DEEP_WATER;
}

/** 二维前缀和（宽+1 × 高+1），越界格按 0。 */
function integral(width: number, height: number, value: (index: number) => number): Int32Array {
  const stride = width + 1;
  const sum = new Int32Array(stride * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let row = 0;
    for (let x = 0; x < width; x += 1) {
      row += value(y * width + x);
      sum[(y + 1) * stride + x + 1] = (sum[y * stride + x + 1] ?? 0) + row;
    }
  }
  return sum;
}

/** 闭区间矩形 [x0,x1]×[y0,y1] 的和；越界部分记 0。 */
function rectSum(sum: Int32Array, width: number, height: number, x0: number, y0: number, x1: number, y1: number): number {
  const ax = Math.max(0, x0);
  const ay = Math.max(0, y0);
  const bx = Math.min(width - 1, x1);
  const by = Math.min(height - 1, y1);
  if (bx < ax || by < ay) return 0;
  const stride = width + 1;
  return (sum[(by + 1) * stride + bx + 1] ?? 0) - (sum[ay * stride + bx + 1] ?? 0) - (sum[(by + 1) * stride + ax] ?? 0) + (sum[ay * stride + ax] ?? 0);
}

/** 每格到最近非水格（含越界）的切比雪夫距离：两遍扫描的 chessboard 距离变换。 */
export function chebyshevShoreDistance(grid: TileCellGrid): Int32Array {
  const width = grid.widthTiles;
  const height = grid.heightTiles;
  const big = width + height + 2;
  const dist = new Int32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      if (!isWaterCell(grid.cellAt(x, y))) { dist[index] = 0; continue; }
      // 越界视为非水：边上一格的距离最多为 1。
      let best = Math.min(x + 1, y + 1, width - x, height - y, big);
      if (x > 0) best = Math.min(best, (dist[index - 1] ?? 0) + 1);
      if (y > 0) {
        best = Math.min(best, (dist[index - width] ?? 0) + 1);
        if (x > 0) best = Math.min(best, (dist[index - width - 1] ?? 0) + 1);
        if (x < width - 1) best = Math.min(best, (dist[index - width + 1] ?? 0) + 1);
      }
      dist[index] = best;
    }
  }
  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = width - 1; x >= 0; x -= 1) {
      const index = y * width + x;
      let best = dist[index] ?? 0;
      if (best === 0) continue;
      if (x < width - 1) best = Math.min(best, (dist[index + 1] ?? 0) + 1);
      if (y < height - 1) {
        best = Math.min(best, (dist[index + width] ?? 0) + 1);
        if (x < width - 1) best = Math.min(best, (dist[index + width + 1] ?? 0) + 1);
        if (x > 0) best = Math.min(best, (dist[index + width - 1] ?? 0) + 1);
      }
      dist[index] = best;
    }
  }
  return dist;
}

/** 按 4 连通给水格（浅/深）编号；非水为 -1。 */
export function labelWaterBodies(grid: TileCellGrid): { labels: Int32Array; sizes: number[] } {
  const width = grid.widthTiles;
  const height = grid.heightTiles;
  const labels = new Int32Array(width * height).fill(-1);
  const sizes: number[] = [];
  const queue: number[] = [];
  for (let start = 0; start < labels.length; start += 1) {
    const sx = start % width;
    const sy = (start - sx) / width;
    if (labels[start] !== -1 || !isWaterCell(grid.cellAt(sx, sy))) continue;
    const id = sizes.length;
    let size = 0;
    labels[start] = id;
    queue.length = 0;
    queue.push(start);
    for (let head = 0; head < queue.length; head += 1) {
      const index = queue[head] ?? 0;
      size += 1;
      const cx = index % width;
      const cy = (index - cx) / width;
      for (const [dx, dy] of N4) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!grid.inBounds(nx, ny)) continue;
        const next = ny * width + nx;
        if (labels[next] !== -1 || !isWaterCell(grid.cellAt(nx, ny))) continue;
        labels[next] = id;
        queue.push(next);
      }
    }
    sizes.push(size);
  }
  return { labels, sizes };
}

/** 以每格为右下角的最大全水正方形边长（经典 DP）。 */
function largestWaterSquares(grid: TileCellGrid): Int32Array {
  const width = grid.widthTiles;
  const height = grid.heightTiles;
  const dp = new Int32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!isWaterCell(grid.cellAt(x, y))) continue;
      const index = y * width + x;
      if (x === 0 || y === 0) { dp[index] = 1; continue; }
      dp[index] = Math.min(dp[index - 1] ?? 0, dp[index - width] ?? 0, dp[index - width - 1] ?? 0) + 1;
    }
  }
  return dp;
}

/** 受保护格掩码（矩形、点半径、单格），再按 buffer 切比雪夫外扩。 */
function protectionMask(grid: TileCellGrid, protection: DeepWaterProtection, bufferTiles: number): Uint8Array {
  const width = grid.widthTiles;
  const height = grid.heightTiles;
  const base = new Uint8Array(width * height);
  const mark = (x: number, y: number): void => {
    if (x >= 0 && y >= 0 && x < width && y < height) base[y * width + x] = 1;
  };
  for (const rect of protection.rects) {
    for (let y = rect.yTiles; y < rect.yTiles + rect.heightTiles; y += 1) {
      for (let x = rect.xTiles; x < rect.xTiles + rect.widthTiles; x += 1) mark(x, y);
    }
  }
  for (const zone of protection.points) {
    const r = Math.max(0, Math.floor(zone.radiusTiles));
    for (let y = zone.point.yTiles - r; y <= zone.point.yTiles + r; y += 1) {
      for (let x = zone.point.xTiles - r; x <= zone.point.xTiles + r; x += 1) mark(x, y);
    }
  }
  if (protection.cells) {
    for (let index = 0; index < base.length && index < protection.cells.length; index += 1) {
      if (protection.cells[index]) base[index] = 1;
    }
  }
  const buffer = Math.max(0, Math.floor(bufferTiles));
  if (buffer === 0) return base;
  const sum = integral(width, height, (index) => base[index] ?? 0);
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (rectSum(sum, width, height, x - buffer, y - buffer, x + buffer, y + buffer) > 0) out[y * width + x] = 1;
    }
  }
  return out;
}

/** 开运算：只保留被至少一个 size×size 全候选方块覆盖的格。 */
function openWithSquare(width: number, height: number, candidate: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(width * height);
  if (size <= 1) {
    out.set(candidate);
    return out;
  }
  const sum = integral(width, height, (index) => candidate[index] ?? 0);
  const full = size * size;
  for (let y = 0; y + size <= height; y += 1) {
    for (let x = 0; x + size <= width; x += 1) {
      if (rectSum(sum, width, height, x, y, x + size - 1, y + size - 1) !== full) continue;
      for (let dy = 0; dy < size; dy += 1) {
        for (let dx = 0; dx < size; dx += 1) out[(y + dy) * width + x + dx] = 1;
      }
    }
  }
  return out;
}

/** 深水当不可走：从出生点 4 连通可达的可走格掩码。 */
function reachableFrom(grid: TileCellGrid, start: TilePoint): Uint8Array {
  const width = grid.widthTiles;
  const mask = new Uint8Array(width * grid.heightTiles);
  if (!grid.isWalkable(start.xTiles, start.yTiles)) return mask;
  const queue = [start.yTiles * width + start.xTiles];
  mask[queue[0] ?? 0] = 1;
  for (let head = 0; head < queue.length; head += 1) {
    const index = queue[head] ?? 0;
    const cx = index % width;
    const cy = (index - cx) / width;
    for (const [dx, dy] of N4) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!grid.isWalkable(nx, ny)) continue;
      const next = ny * width + nx;
      if (mask[next]) continue;
      mask[next] = 1;
      queue.push(next);
    }
  }
  return mask;
}

/**
 * 修一条通道：0-1 BFS（走可走格代价 0、穿深水代价 1、墙不可过），从已可达区域出发找到最近的不可达可走格，
 * 沿回溯路径把深水格及其右/下邻格退回浅水（通道宽 ≥ 2）。返回退回的格数；找不到返回 0。
 */
function carveRepairChannel(grid: TileCellGrid, reachable: Uint8Array, channelTiles: number): number {
  const width = grid.widthTiles;
  const height = grid.heightTiles;
  const total = width * height;
  const cost = new Int32Array(total).fill(-1);
  const parent = new Int32Array(total).fill(-1);
  const deque = new Int32Array(total * 2 + 2);
  let head = total;
  let tail = total;
  for (let index = 0; index < total; index += 1) {
    if (!reachable[index]) continue;
    cost[index] = 0;
    deque[tail] = index;
    tail += 1;
  }
  let target = -1;
  const settled = new Uint8Array(total);
  while (head < tail) {
    const index = deque[head] ?? 0;
    head += 1;
    if (settled[index]) continue;
    settled[index] = 1;
    const cx = index % width;
    const cy = (index - cx) / width;
    if (!reachable[index] && grid.isWalkable(cx, cy)) { target = index; break; }
    for (const [dx, dy] of N4) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!grid.inBounds(nx, ny)) continue;
      const cell = grid.cellAt(nx, ny);
      const step = cell === CELL_DEEP_WATER ? 1 : grid.isWalkable(nx, ny) ? 0 : -1;
      if (step < 0) continue;
      const next = ny * width + nx;
      const nextCost = (cost[index] ?? 0) + step;
      const known = cost[next] ?? -1;
      if (known !== -1 && known <= nextCost) continue;
      cost[next] = nextCost;
      parent[next] = index;
      if (step === 0) { head -= 1; deque[head] = next; } else { deque[tail] = next; tail += 1; }
    }
  }
  if (target < 0) return 0;
  let changed = 0;
  const widen = Math.max(1, Math.floor(channelTiles)) - 1;
  for (let index = target; index >= 0 && !reachable[index]; index = parent[index] ?? -1) {
    const cx = index % width;
    const cy = (index - cx) / width;
    for (let dy = 0; dy <= widen; dy += 1) {
      for (let dx = 0; dx <= widen; dx += 1) {
        if (grid.cellAt(cx + dx, cy + dy) !== CELL_DEEP_WATER) continue;
        grid.setCell(cx + dx, cy + dy, CELL_SHALLOW_WATER);
        changed += 1;
      }
    }
  }
  return changed;
}

/** 剩余深水再做一次开运算（修通道后可能留下容不下最小方块的碎块），返回退回格数。 */
function pruneSmallDeep(grid: TileCellGrid, blockTiles: number): number {
  const width = grid.widthTiles;
  const height = grid.heightTiles;
  const deep = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) if (grid.cellAt(x, y) === CELL_DEEP_WATER) deep[y * width + x] = 1;
  }
  const kept = openWithSquare(width, height, deep, blockTiles);
  let reverted = 0;
  for (let index = 0; index < deep.length; index += 1) {
    if (!deep[index] || kept[index]) continue;
    const x = index % width;
    grid.setCell(x, (index - x) / width, CELL_SHALLOW_WATER);
    reverted += 1;
  }
  return reverted;
}

/**
 * 深水当不可走做可达校验并修通道，直到出生点能到所有可走格；超过轮数上限就撤销全部深水（保守兜底）。
 * 地下海（09:51）与湖内深水共用。返回修通道次数与退回格数。
 */
export function ensureReachableAroundDeepWater(
  grid: TileCellGrid,
  spawn: TilePoint,
  options: { readonly repairChannelTiles: number; readonly minBlockTiles: number; readonly maxRepairRounds: number },
): { repairs: number; repairedTiles: number; abandoned: boolean } {
  let repairs = 0;
  let repairedTiles = 0;
  for (let round = 0; round <= options.maxRepairRounds; round += 1) {
    const reachable = reachableFrom(grid, spawn);
    const walkable = grid.counts().walkableTiles;
    let reached = 0;
    for (const value of reachable) reached += value;
    if (reached >= walkable) return { repairs, repairedTiles, abandoned: false };
    if (round === options.maxRepairRounds) break;
    const changed = carveRepairChannel(grid, reachable, options.repairChannelTiles);
    if (changed === 0) break;
    repairs += 1;
    repairedTiles += changed + pruneSmallDeep(grid, options.minBlockTiles);
  }
  // 兜底：撤销所有深水（只会让可走格更多、连通更好）。
  for (let y = 0; y < grid.heightTiles; y += 1) {
    for (let x = 0; x < grid.widthTiles; x += 1) {
      if (grid.cellAt(x, y) === CELL_DEEP_WATER) {
        grid.setCell(x, y, CELL_SHALLOW_WATER);
        repairedTiles += 1;
      }
    }
  }
  return { repairs, repairedTiles, abandoned: true };
}

/**
 * 在已经定型的浅水里放深水（见文件头规则）。只把 CELL_SHALLOW_WATER 改成 CELL_DEEP_WATER 或改回去，
 * 不动地面/墙，因此不会改变总水量预算。`spawn` 用于可达校验。
 */
export function placeDeepWater(
  grid: TileCellGrid,
  config: DeepWaterConfig,
  protection: DeepWaterProtection,
  spawn: TilePoint,
): DeepWaterResult {
  if (!config.enabled) return EMPTY_DEEP_WATER_RESULT;
  const width = grid.widthTiles;
  const height = grid.heightTiles;
  const { labels, sizes } = labelWaterBodies(grid);
  const squares = largestWaterSquares(grid);
  const shore = chebyshevShoreDistance(grid);
  const guarded = protectionMask(grid, protection, config.protectBufferTiles);

  const largest = new Array<number>(sizes.length).fill(0);
  for (let index = 0; index < labels.length; index += 1) {
    const id = labels[index] ?? -1;
    if (id >= 0) largest[id] = Math.max(largest[id] ?? 0, squares[index] ?? 0);
  }

  const deepMask = new Uint8Array(width * height);
  const chosenDistance = new Array<number>(sizes.length).fill(0);
  for (let id = 0; id < sizes.length; id += 1) {
    if ((largest[id] ?? 0) < config.minSquareTiles) continue;
    const bodySize = sizes[id] ?? 0;
    const cap = Math.floor(bodySize * config.maxBodyRatio);
    // 门槛从配置值开始逐格提高，直到占比不超上限（或已容不下最小深水块）。
    for (let distance = config.minShallowRingTiles + 1; distance <= Math.max(width, height); distance += 1) {
      const candidate = new Uint8Array(width * height);
      let any = 0;
      for (let index = 0; index < labels.length; index += 1) {
        if (labels[index] !== id || guarded[index] || (shore[index] ?? 0) < distance) continue;
        const x = index % width;
        if (grid.cellAt(x, (index - x) / width) !== CELL_SHALLOW_WATER) continue;
        candidate[index] = 1;
        any += 1;
      }
      if (any === 0) break;
      const opened = openWithSquare(width, height, candidate, config.minBlockTiles);
      let count = 0;
      for (const value of opened) count += value;
      if (count === 0) break;
      if (count > cap) continue;
      for (let index = 0; index < opened.length; index += 1) if (opened[index]) deepMask[index] = 1;
      chosenDistance[id] = distance;
      break;
    }
  }

  for (let index = 0; index < deepMask.length; index += 1) {
    if (!deepMask[index]) continue;
    const x = index % width;
    grid.setCell(x, (index - x) / width, CELL_DEEP_WATER);
  }

  const repair = ensureReachableAroundDeepWater(grid, spawn, config);

  const deepPerBody = new Array<number>(sizes.length).fill(0);
  let deepTiles = 0;
  for (let index = 0; index < labels.length; index += 1) {
    const x = index % width;
    if (grid.cellAt(x, (index - x) / width) !== CELL_DEEP_WATER) continue;
    deepTiles += 1;
    const id = labels[index] ?? -1;
    if (id >= 0) deepPerBody[id] = (deepPerBody[id] ?? 0) + 1;
  }
  const bodies: DeepWaterBodyStat[] = sizes.map((waterTiles, id) => ({
    waterTiles,
    largestSquareTiles: largest[id] ?? 0,
    deepTiles: deepPerBody[id] ?? 0,
    shoreDistanceTiles: chosenDistance[id] ?? 0,
  }));
  return {
    deepTiles,
    bodies,
    bodiesWithDeep: bodies.filter((body) => body.deepTiles > 0).length,
    repairs: repair.repairs,
    repairedTiles: repair.repairedTiles,
    abandoned: repair.abandoned,
  };
}

/**
 * 统计/测试用：所有深水格外侧浅水环的最小宽度（＝到最近非水格的切比雪夫距离−1；无深水返回 Infinity）。
 */
export function minDeepShallowRing(grid: TileCellGrid): number {
  const shore = chebyshevShoreDistance(grid);
  let best = Number.POSITIVE_INFINITY;
  for (let y = 0; y < grid.heightTiles; y += 1) {
    for (let x = 0; x < grid.widthTiles; x += 1) {
      if (grid.cellAt(x, y) === CELL_DEEP_WATER) best = Math.min(best, (shore[y * grid.widthTiles + x] ?? 0) - 1);
    }
  }
  return best;
}

