import { CELL_FLOOR, CELL_WALL, TileCellGrid, interiorOf } from './caveCarver';
import type { LayerOneMapConfig, TilePoint, TileRect } from './mapConfig';
import type { SeededRng } from './seededRandom';

/**
 * 洞穴主体（生长层）：在探索区内部投放多个「腔体种子」，让它们在各自的矩形边界内互相竞争
 * 向外生长，因此轮廓天然是 lobed / 不规则的，而不是 CA 那种均匀海绵，也不是矩形房。
 *
 * 只用整数坐标 + SeededRng，不用三角函数：同种子必须逐格可复现（同分数按格索引升序出队）。
 * 本模块不认识 Phaser。它只写 bounds 内的格子；区域之间的可见岩壁靠调用方随后的
 * eraseWallBand（封贴到的边带）与 wallOffInterior（回墙）保证。
 */

export type CaveSizeClass = 'large' | 'medium' | 'small' | 'rift';

/** 腔体贴到的区域内壁方位：调用方据此把该方位的一圈边带重新填回墙，保住区域之间的可见边界。 */
export type WallBand = 'north' | 'east' | 'south' | 'west';

export interface PlacedCave {
  readonly sizeClass: CaveSizeClass;
  /** 包围盒，右下含。 */
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  /** 实际挖开的地板格数（growChance 落选与边界夹住都会让它低于目标）。 */
  readonly areaTiles: number;
  readonly center: TilePoint;
  readonly wallSides: readonly WallBand[];
}

/** 本区域各类腔体的实际配额。 */
export interface CaveBudget {
  readonly large: number;
  readonly medium: number;
  readonly small: number;
  readonly rift: number;
}

const NEIGHBOURS_4: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** 岩壁分隔判定用 8 邻域：只留对角接触会让两间洞在图上「贴着但走不过去」，读起来像贴图错误。 */
const NEIGHBOURS_8: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/** 裂隙宽度的代表格数：一条折线段平均每步贡献的地板量（1 格主脊 + 侧向加宽的期望）。 */
const RIFT_TILES_PER_SEGMENT = 3;

/**
 * 区域 → 腔体配额：按大→中→小→裂隙的顺序，用「剩余目标面积 / 该类平均单价」取整，
 * 再夹到配置区间。因此腔体数量随区域面积自然伸缩，且不会低于配置声明的下限
 * （小区域宁可少挖，也不会塞下 8 个小洞）。
 */
export function regionCaveBudgetFor(rect: TileRect, config: LayerOneMapConfig): CaveBudget {
  const growth = config.caveGrowth;
  const interior = interiorOf(rect, config.regionInsetTiles);
  const specs: readonly [CaveSizeClass, number, readonly [number, number]][] = [
    ['large', (growth.large.targetTiles[0] + growth.large.targetTiles[1]) / 2, growth.large.count],
    ['medium', (growth.medium.targetTiles[0] + growth.medium.targetTiles[1]) / 2, growth.medium.count],
    ['small', (growth.small.targetTiles[0] + growth.small.targetTiles[1]) / 2, growth.small.count],
    ['rift', ((growth.rift.segments[0] + growth.rift.segments[1]) / 2) * RIFT_TILES_PER_SEGMENT, growth.rift.count],
  ];

  let remaining = interior.widthTiles * interior.heightTiles * growth.floorTargetRatio;
  const budget = { large: 0, medium: 0, small: 0, rift: 0 } as Record<CaveSizeClass, number>;
  for (const [sizeClass, unitTiles, count] of specs) {
    const taken = Math.max(count[0], Math.min(count[1], Math.floor(remaining / unitTiles)));
    budget[sizeClass] = taken;
    remaining -= taken * unitTiles;
  }
  return budget;
}

/**
 * 在 bounds（一般是区域内壁）内生长一批腔体，返回每个腔体的包围盒、格数与贴到的边带。
 * 裂隙先长（只占一条细线），然后各类团块**轮流**每回合各扩一格：顺序生长会让第一个大洞把区域吃光、
 * 小洞只抢到几格碎地，图上就只剩「一整片敞开 + 噪点」而不是「大小不一的洞穴 + 岩壁分隔」。
 * 第一个大腔体的种子落在 bounds 中心，让区域中心一定落在一间真正的洞穴里
 * （主路线端点、终端与补给点位都以区域中心为锚）。
 */
export function carveGrownCaves(
  grid: TileCellGrid,
  bounds: TileRect,
  budget: CaveBudget,
  config: LayerOneMapConfig,
  rng: SeededRng,
): PlacedCave[] {
  const growth = config.caveGrowth;
  const placed: PlacedCave[] = [];
  const seeds: TilePoint[] = [];
  // 区域内共享的归属图（-1 = 未占用，否则是腔体序号）：腔体之间因此是「竞争」而不是互相覆盖，
  // 而且生长时会避开别的腔体的 8 邻域，接触面自然留下一圈岩壁分隔。
  const owner = new Int32Array(grid.widthTiles * grid.heightTiles).fill(-1);
  const blobs: BlobGrower[] = [];
  let caveIndex = 0;

  // 第一间大洞先定种子：它落在 bounds 中心，因此区域中心（主路线端点、终端、补给点位的锚）
  // 一定落在一间真正的洞穴里，而不是裂隙或岩壁上。配额为 0 时不凭空多开一间。
  if (budget.large >= 1) {
    const focus = centerOf(bounds);
    const leadSeed = isRockSeed(grid, bounds, focus, owner) ? focus : pickSeed(grid, bounds, growth, rng, seeds, owner);
    seeds.push(leadSeed);
    blobs.push(startBlob(grid, bounds, config, rng, leadSeed, 'large', owner, caveIndex));
    caveIndex += 1;
  }

  for (let index = 0; index < budget.rift; index += 1, caveIndex += 1) {
    const seed = pickSeed(grid, bounds, growth, rng, seeds, owner);
    seeds.push(seed);
    placed.push(growRift(grid, bounds, config, rng, seed, owner, caveIndex));
  }

  for (const sizeClass of ['large', 'medium', 'small'] as const) {
    // 大洞已经先占了一间，这里按配额补齐剩下的名额。
    const remaining = sizeClass === 'large' ? budget.large - 1 : budget[sizeClass];
    for (let index = 0; index < remaining; index += 1, caveIndex += 1) {
      const seed = pickSeed(grid, bounds, growth, rng, seeds, owner);
      seeds.push(seed);
      blobs.push(startBlob(grid, bounds, config, rng, seed, sizeClass, owner, caveIndex));
    }
  }

  let alive = blobs.length;
  while (alive > 0) {
    alive = 0;
    for (const blob of blobs) {
      if (stepBlob(blob, grid, bounds, rng, owner)) alive += 1;
    }
  }
  for (const blob of blobs) placed.push(toPlacedCave(blob.shape, blob.sizeClass));

  fillSmallPockets(grid, bounds, growth.pocketFillMaxTiles);
  return placed;
}

/**
 * 把区域内「四周都是地板、且不超过 maxPocketTiles 格」的岩格填成地板：growChance 的落选会在腔体
 * 内部留下单格噪点。默认只填 1 格，因为 2 格以上的岩体往往正是腔体之间的分隔壁。
 */
function fillSmallPockets(grid: TileCellGrid, bounds: TileRect, maxPocketTiles: number): void {
  if (maxPocketTiles <= 0) return;
  const width = bounds.widthTiles;
  const size = width * bounds.heightTiles;
  const seen = new Uint8Array(size);
  for (let y = bounds.yTiles; y < bounds.yTiles + bounds.heightTiles; y += 1) {
    for (let x = bounds.xTiles; x < bounds.xTiles + bounds.widthTiles; x += 1) {
      const self = (y - bounds.yTiles) * width + (x - bounds.xTiles);
      if (seen[self] !== 0 || grid.cellAt(x, y) !== CELL_WALL) continue;
      const component: number[] = [self];
      const cells: [number, number][] = [[x, y]];
      seen[self] = 1;
      let touchesBoundary = false;
      for (let head = 0; head < component.length; head += 1) {
        const packed = component[head] ?? 0;
        const cx = bounds.xTiles + (packed % width);
        const cy = bounds.yTiles + Math.floor(packed / width);
        for (const [dx, dy] of NEIGHBOURS_4) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!inside(bounds, nx, ny)) {
            touchesBoundary = true;
            continue;
          }
          const next = (ny - bounds.yTiles) * width + (nx - bounds.xTiles);
          if (seen[next] !== 0) continue;
          if (grid.cellAt(nx, ny) !== CELL_WALL) continue;
          seen[next] = 1;
          component.push(next);
          cells.push([nx, ny]);
        }
      }
      if (touchesBoundary || component.length > maxPocketTiles) continue;
      for (const [px, py] of cells) grid.setCell(px, py, CELL_FLOOR);
    }
  }
}

/**
 * 把腔体贴到区域内壁时占用的那一圈边带重新填回墙，因此相邻区域之间始终看得见岩壁分隔，
 * 不会「看起来糊成一片」。只回填地板，不动水；主路线在封带之后开挖，需要入口时会自己打通。
 */
export function eraseWallBand(grid: TileCellGrid, rect: TileRect, side: WallBand, thicknessTiles: number): void {
  const thickness = Math.max(0, Math.round(thicknessTiles));
  if (thickness === 0) return;
  const xEnd = rect.xTiles + rect.widthTiles;
  const yEnd = rect.yTiles + rect.heightTiles;
  for (let y = rect.yTiles; y < yEnd; y += 1) {
    for (let x = rect.xTiles; x < xEnd; x += 1) {
      const inBand =
        (side === 'north' && y < rect.yTiles + thickness) ||
        (side === 'south' && y >= yEnd - thickness) ||
        (side === 'west' && x < rect.xTiles + thickness) ||
        (side === 'east' && x >= xEnd - thickness);
      if (inBand && grid.cellAt(x, y) === CELL_FLOOR) grid.setCell(x, y, CELL_WALL);
    }
  }
}

interface CaveShape {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  area: number;
  sides: WallBand[];
}

/** 一个正在生长的团块腔体：前沿堆与状态都归它自己，回合由 carveGrownCaves 统一调度。 */
interface BlobGrower {
  readonly sizeClass: Exclude<CaveSizeClass, 'rift'>;
  /** 在区域归属图里的腔体序号，用于「不贴着别的洞长」的岩壁判定。 */
  readonly caveIndex: number;
  readonly shape: CaveShape;
  readonly target: number;
  readonly branchWanted: number;
  readonly branchEveryCarvedTiles: number;
  readonly growChance: number;
  readonly inset: number;
  readonly heap: MaxIndexHeap;
  readonly assigned: Uint8Array;
  readonly queued: Uint8Array;
  readonly score: Float64Array;
  readonly base: Int32Array;
  readonly carved: number[];
  branches: number;
  pops: number;
}

/**
 * 团块腔体：从种子向外做「生长点数 + 抖动」的竞争生长。
 * - 落选（growChance）的边缘格标记为已处理但保持为墙 → 轮廓出现凹凸与缺口；
 * - 抖动决定同一圈生长点数里的取用顺序 → 出现 lobes 而不是各向同性膨胀；
 * - 每 branchEveryCarvedTiles 格从已挖开的格里另开一簇高优先级前沿 → 偏出支洞；
 * - 目标格数只作上限，不作下限：面积到、队列空、或提前被 growChance 收口都停止。
 */
function startBlob(
  grid: TileCellGrid,
  bounds: TileRect,
  config: LayerOneMapConfig,
  rng: SeededRng,
  seed: TilePoint,
  sizeClass: Exclude<CaveSizeClass, 'rift'>,
  owner: Int32Array,
  caveIndex: number,
): BlobGrower {
  const spec = config.caveGrowth[sizeClass];
  const inset = config.regionInsetTiles;
  const cellCount = grid.widthTiles * grid.heightTiles;
  const grower: BlobGrower = {
    sizeClass,
    caveIndex,
    shape: newCaveShape(seed),
    target: rng.rangeInclusive(spec.targetTiles[0], spec.targetTiles[1]),
    branchWanted: rng.rangeInclusive(spec.branches[0], spec.branches[1]),
    branchEveryCarvedTiles: spec.branchEveryCarvedTiles,
    growChance: spec.growChance,
    inset,
    heap: new MaxIndexHeap(new Float64Array(cellCount)),
    assigned: new Uint8Array(cellCount),
    queued: new Uint8Array(cellCount),
    score: new Float64Array(cellCount),
    base: new Int32Array(cellCount),
    carved: [],
    branches: 0,
    pops: 0,
  };

  const seedCell = index(grid, seed.xTiles, seed.yTiles);
  grid.setCell(seed.xTiles, seed.yTiles, CELL_FLOOR);
  grower.shape.area += 1;
  markShape(grower.shape, seed.xTiles, seed.yTiles, bounds, inset);
  grower.assigned[seedCell] = 1;
  owner[seedCell] = caveIndex;
  grower.carved.push(seedCell);
  for (const [dx, dy] of NEIGHBOURS_4) {
    offerEdge(
      grower.heap,
      grower.assigned,
      grower.queued,
      owner,
      grower.score,
      grower.base,
      grid,
      bounds,
      seed.xTiles + dx,
      seed.yTiles + dy,
      0,
      0,
    );
  }
  return grower;
}

/** 生长一回合：挖到一格返回 true，队列耗尽或已达目标返回 false（因此回合循环一定会终止）。 */
function stepBlob(
  grower: BlobGrower,
  grid: TileCellGrid,
  bounds: TileRect,
  rng: SeededRng,
  owner: Int32Array,
): boolean {
  const inset = grower.inset;
  if (grower.shape.area >= grower.target) return false;
  if (grower.pops >= grower.target * 12 + 96) return false;
  while (grower.heap.size > 0) {
    grower.pops += 1;
    const cell = grower.heap.pop();
    if (cell === null) return false;
    if (grower.assigned[cell] !== 0) continue;
    grower.assigned[cell] = 1;
    if (owner[cell] !== -1) continue;

    const x = cell % grid.widthTiles;
    const y = Math.floor(cell / grid.widthTiles);
    // 岩壁分隔：贴着别的腔体就不往外长，因此两间洞之间始终留得下一圈石头。
    if (touchesForeignCave(grid, owner, x, y, grower.caveIndex)) continue;
    if (rng.next() > grower.growChance) continue;

    grid.setCell(x, y, CELL_FLOOR);
    owner[cell] = grower.caveIndex;
    grower.shape.area += 1;
    markShape(grower.shape, x, y, bounds, inset);
    grower.carved.push(cell);

    const growthValue = (grower.base[cell] ?? 0) + 1;
    for (const [dx, dy] of NEIGHBOURS_4) {
      offerEdge(
        grower.heap,
        grower.assigned,
        grower.queued,
        owner,
        grower.score,
        grower.base,
        grid,
        bounds,
        x + dx,
        y + dy,
        growthValue,
        growthValue + rng.intBelow(2),
      );
    }

    if (
      grower.branches < grower.branchWanted &&
      grower.branchEveryCarvedTiles > 0 &&
      grower.shape.area % grower.branchEveryCarvedTiles === 0
    ) {
      grower.branches += 1;
      const originCell = grower.carved[rng.intBelow(grower.carved.length)] ?? cell;
      const originX = originCell % grid.widthTiles;
      const originY = Math.floor(originCell / grid.widthTiles);
      const originBase = (grower.base[originCell] ?? 0) + 1;
      // 支洞前沿的生长点数明显高于本体，因此会先被取用，长出一条偏出去的耳朵。
      const bonus = originBase + grower.branchEveryCarvedTiles * 2;
      for (const [dx, dy] of NEIGHBOURS_4) {
        offerEdge(
          grower.heap,
          grower.assigned,
          grower.queued,
          owner,
          grower.score,
          grower.base,
          grid,
          bounds,
          originX + dx,
          originY + dy,
          originBase,
          bonus,
        );
      }
    }
    return true;
  }
  return false;
}

/** 裂隙：沿「最后方向带惯性」的折线走，段数与每段长度随机，个别格侧向加宽一格。 */
function growRift(
  grid: TileCellGrid,
  bounds: TileRect,
  config: LayerOneMapConfig,
  rng: SeededRng,
  seed: TilePoint,
  owner: Int32Array,
  caveIndex: number,
): PlacedCave {
  const spec = config.caveGrowth.rift;
  const inset = config.regionInsetTiles;
  const shape = newCaveShape(seed);
  let x = seed.xTiles;
  let y = seed.yTiles;
  let direction: readonly [number, number] = NEIGHBOURS_4[rng.intBelow(4)] ?? [1, 0];
  const segments = rng.rangeInclusive(spec.segments[0], spec.segments[1]);

  for (let segment = 0; segment < segments; segment += 1) {
    const stepTiles = 1 + rng.intBelow(3);
    for (let step = 0; step < stepTiles; step += 1) {
      if (!inside(bounds, x, y)) break;
      const cell = index(grid, x, y);
      if (owner[cell] !== -1) break;
      grid.setCell(x, y, CELL_FLOOR);
      owner[cell] = caveIndex;
      shape.area += 1;
      markShape(shape, x, y, bounds, inset);
      if (rng.next() < spec.widenChance) {
        // 只在垂直于行进方向的侧向加宽，因此裂隙保持「长条」形态，不会变成小洞。
        const sideways: readonly [number, number] = direction[0] === 0 ? [1, 0] : [0, 1];
        const sign = rng.next() < 0.5 ? 1 : -1;
        const wx = x + sideways[0] * sign;
        const wy = y + sideways[1] * sign;
        const wideCell = inside(bounds, wx, wy) ? index(grid, wx, wy) : -1;
        if (wideCell >= 0 && owner[wideCell] === -1) {
          grid.setCell(wx, wy, CELL_FLOOR);
          owner[wideCell] = caveIndex;
          shape.area += 1;
          markShape(shape, wx, wy, bounds, inset);
        }
      }
      x += direction[0];
      y += direction[1];
    }
    if (!inside(bounds, x, y)) break;
    if (rng.next() < spec.turnChance) {
      // 转向只换成与最后方向垂直的两个方向之一（按 4 邻域轴判断，不用三角函数）。
      const candidates: readonly (readonly [number, number])[] =
        direction[1] !== 0 ? ([[1, 0], [-1, 0]] as const) : ([[0, 1], [0, -1]] as const);
      direction = candidates[rng.intBelow(candidates.length)] ?? direction;
    }
  }
  return toPlacedCave(shape, 'rift');
}

function pickSeed(
  grid: TileCellGrid,
  bounds: TileRect,
  growth: LayerOneMapConfig['caveGrowth'],
  rng: SeededRng,
  taken: readonly TilePoint[],
  owner: Int32Array,
): TilePoint {
  let best: TilePoint | null = null;
  let bestDistance = -1;
  for (let attempt = 0; attempt < growth.seedAttempts; attempt += 1) {
    const candidate: TilePoint = {
      xTiles: bounds.xTiles + rng.intBelow(bounds.widthTiles),
      yTiles: bounds.yTiles + rng.intBelow(bounds.heightTiles),
    };
    // 只接受「干净的岩格」：落在别的腔体旁边会立刻被岩壁判定卡死，长出一格碎的假洞穴。
    if (!isRockSeed(grid, bounds, candidate, owner)) continue;
    const distance = nearestSeedDistance(candidate, taken);
    if (distance >= growth.seedMinDistanceTiles) return candidate;
    if (distance > bestDistance) {
      bestDistance = distance;
      best = candidate;
    }
  }
  if (best) return best;

  // 拒绝采样没抓到合格种子：按行主序扫描，取离已选种子最远的干净岩格（同距离取先扫到的），仍然可复现。
  let fallback: TilePoint | null = null;
  let fallbackDistance = -1;
  for (let y = bounds.yTiles; y < bounds.yTiles + bounds.heightTiles; y += 1) {
    for (let x = bounds.xTiles; x < bounds.xTiles + bounds.widthTiles; x += 1) {
      const point: TilePoint = { xTiles: x, yTiles: y };
      if (!isRockSeed(grid, bounds, point, owner)) continue;
      const distance = nearestSeedDistance(point, taken);
      if (distance > fallbackDistance) {
        fallbackDistance = distance;
        fallback = point;
      }
    }
  }
  return fallback ?? centerOf(bounds);
}

/** 种子必须落在还没被任何腔体占用、而且八邻域也没人占用的岩格上。 */
function isRockSeed(grid: TileCellGrid, bounds: TileRect, point: TilePoint, owner: Int32Array): boolean {
  if (!inside(bounds, point.xTiles, point.yTiles)) return false;
  if (owner[index(grid, point.xTiles, point.yTiles)] !== -1) return false;
  if (grid.cellAt(point.xTiles, point.yTiles) !== CELL_WALL) return false;
  return !touchesForeignCave(grid, owner, point.xTiles, point.yTiles, -1);
}

/** 8 邻域里是否已经有别的腔体（selfIndex 为 -1 时表示「有任何腔体」）。 */
function touchesForeignCave(grid: TileCellGrid, owner: Int32Array, x: number, y: number, selfIndex: number): boolean {
  for (const [dx, dy] of NEIGHBOURS_8) {
    const nx = x + dx;
    const ny = y + dy;
    if (!grid.inBounds(nx, ny)) continue;
    const cell = owner[index(grid, nx, ny)];
    if (cell !== undefined && cell !== -1 && cell !== selfIndex) return true;
  }
  return false;
}

function nearestSeedDistance(point: TilePoint, taken: readonly TilePoint[]): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (const other of taken) {
    const distance = Math.max(Math.abs(point.xTiles - other.xTiles), Math.abs(point.yTiles - other.yTiles));
    if (distance < nearest) nearest = distance;
  }
  return nearest;
}

function newCaveShape(seed: TilePoint): CaveShape {
  return { x0: seed.xTiles, y0: seed.yTiles, x1: seed.xTiles, y1: seed.yTiles, area: 0, sides: [] };
}

function markShape(shape: CaveShape, x: number, y: number, bounds: TileRect, inset: number): void {
  shape.x0 = Math.min(shape.x0, x);
  shape.y0 = Math.min(shape.y0, y);
  shape.x1 = Math.max(shape.x1, x);
  shape.y1 = Math.max(shape.y1, y);
  if (inset <= 0) return;
  const mark = (side: WallBand): void => {
    if (!shape.sides.includes(side)) shape.sides.push(side);
  };
  if (x - bounds.xTiles < inset) mark('west');
  if (bounds.xTiles + bounds.widthTiles - 1 - x < inset) mark('east');
  if (y - bounds.yTiles < inset) mark('north');
  if (bounds.yTiles + bounds.heightTiles - 1 - y < inset) mark('south');
}

function toPlacedCave(shape: CaveShape, sizeClass: CaveSizeClass): PlacedCave {
  return {
    sizeClass,
    x0: shape.x0,
    y0: shape.y0,
    x1: shape.x1,
    y1: shape.y1,
    areaTiles: shape.area,
    center: {
      xTiles: Math.floor((shape.x0 + shape.x1) / 2),
      yTiles: Math.floor((shape.y0 + shape.y1) / 2),
    },
    wallSides: shape.sides,
  };
}

/** 只有当前优先级更高时才重新入队；过期条目由 assigned 位在出队时丢弃。 */
function offerEdge(
  heap: MaxIndexHeap,
  assigned: Uint8Array,
  queued: Uint8Array,
  owner: Int32Array,
  score: Float64Array,
  base: Int32Array,
  grid: TileCellGrid,
  bounds: TileRect,
  x: number,
  y: number,
  baseValue: number,
  priority: number,
): void {
  if (!inside(bounds, x, y)) return;
  const cell = index(grid, x, y);
  if (assigned[cell] !== 0) return;
  // 别的腔体已经占用的格是竞争边界：到这里为止，两间洞之间留下岩壁而不是互相覆盖。
  if (owner[cell] !== -1) return;
  if (queued[cell] === 1 && (score[cell] ?? 0) >= priority) return;
  score[cell] = priority;
  base[cell] = baseValue;
  queued[cell] = 1;
  heap.push(cell);
}

function inside(bounds: TileRect, x: number, y: number): boolean {
  return (
    x >= bounds.xTiles &&
    y >= bounds.yTiles &&
    x < bounds.xTiles + bounds.widthTiles &&
    y < bounds.yTiles + bounds.heightTiles
  );
}

function centerOf(bounds: TileRect): TilePoint {
  return {
    xTiles: bounds.xTiles + Math.floor(bounds.widthTiles / 2),
    yTiles: bounds.yTiles + Math.floor(bounds.heightTiles / 2),
  };
}

function index(grid: TileCellGrid, x: number, y: number): number {
  return y * grid.widthTiles + x;
}

/** 二叉最大堆：分数高先出，同分按格索引小先出，因此跨次运行与平台无关地可复现。 */
class MaxIndexHeap {
  private readonly items: number[] = [];

  constructor(private readonly score: Float64Array) {}

  get size(): number {
    return this.items.length;
  }

  push(item: number): void {
    this.items.push(item);
    let child = this.items.length - 1;
    while (child > 0) {
      const parent = (child - 1) >> 1;
      if (!this.ranksHigher(this.items[child]!, this.items[parent]!)) break;
      const swap = this.items[child]!;
      this.items[child] = this.items[parent]!;
      this.items[parent] = swap;
      child = parent;
    }
  }

  pop(): number | null {
    if (this.items.length === 0) return null;
    const top = this.items[0]!;
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let parent = 0;
      for (;;) {
        const left = parent * 2 + 1;
        const right = left + 1;
        let best = parent;
        if (left < this.items.length && this.ranksHigher(this.items[left]!, this.items[best]!)) best = left;
        if (right < this.items.length && this.ranksHigher(this.items[right]!, this.items[best]!)) best = right;
        if (best === parent) break;
        const swap = this.items[parent]!;
        this.items[parent] = this.items[best]!;
        this.items[best] = swap;
        parent = best;
      }
    }
    return top;
  }

  private ranksHigher(a: number, b: number): boolean {
    const scoreA = this.score[a] ?? 0;
    const scoreB = this.score[b] ?? 0;
    if (scoreA !== scoreB) return scoreA > scoreB;
    return a < b;
  }
}
