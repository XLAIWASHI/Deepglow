import type { BranchConfig, LayerOneMapConfig, PathWalkerConfig, TilePoint, TileRect } from './mapConfig';
import { layerOneBranchTarget } from './mapConfig';
import { CELL_FLOOR, TileCellGrid, countOpenTiles, forceOpenCross, joinBlobsToCenter, keepComponentAt } from './caveCarver';
import { carveGrownCaves, type CaveBudget } from './growthCarver';
import { carveNaturalRoute, type CarvedRoutePath } from './pathWalker';
import type { SeededRng } from './seededRandom';

/**
 * 支路（Step D）：从**已有的通道骨架与腔体地板**向外长出一条窄裂隙，末端接一间小腔。
 * V1.0 §3.3/§3.5 的口径是「支路要有探索价值、死路必须有内容」，因此本模块只负责把空间长出来，
 * 末端内容点由生成器强制绑定（每条支路登记一个末端，内容点位就落在那间小腔里）。
 *
 * 自然性来自复用：通道形状仍走 Step C 的 `carveNaturalRoute`（换成窄档宽度与更短的直段上限），
 * 末端小腔仍走 Step A 的 `carveGrownCaves`（团块 + 裂隙竞争生长），本模块不自己画折线。
 *
 * 保证项：
 * - 末端点离任何节点中心都要超出「该节点腔体半径 + 余量」，否则支路会直接咬进大腔，变成假死路；
 * - 末端小腔一律并入末端点所在连通块（`joinBlobsToCenter` + `keepComponentAt`），因此小腔里不留走不到的碎洞；
 * - 全部坐标夹在实心边以内，支路永不挖穿地图边界；
 * - 逐格确定性：只用整数坐标与 `SeededRng`，同 seed 必然长出同样的支路。
 * 本模块不认识 Phaser。
 */

type Direction = readonly [number, number];

const FOUR_DIRECTIONS: readonly Direction[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** 支路起点来源：通道骨架（沿当地走向的法线岔出）或节点腔体地板（四向任选）。 */
export type BranchAnchorSource = 'route' | 'cave';

interface BranchAnchor {
  readonly point: TilePoint;
  readonly source: BranchAnchorSource;
  readonly directions: readonly Direction[];
}

/** 末端必须避开的区域：节点中心 + 其腔体半径。 */
export interface BranchClearanceZone {
  readonly center: TilePoint;
  readonly radiusTiles: number;
}

export interface CarvedBranch {
  readonly anchor: TilePoint;
  readonly source: BranchAnchorSource;
  readonly tip: TilePoint;
  /** 末端小腔包围盒（左上含、右下不含），中心严格等于 `tip`。 */
  readonly box: TileRect;
  /** 支路通道骨架：与主通道同样逐格 4 连通，终结于 `tip`。 */
  readonly spine: CarvedRoutePath;
  /** 末端小腔内实际挖开的地板格数，供内容点位与诊断消费。 */
  readonly openTiles: number;
}

export interface BranchInput {
  /** 主通道骨架（Step C 的真实落笔记录），提供「从通道侧面岔出去」的起点。 */
  readonly spines: readonly CarvedRoutePath[];
  /** 节点腔体内壁矩形，提供「从洞穴边缘长出去」的起点。 */
  readonly caveAreas: readonly TileRect[];
  /** 节点中心与腔体半径：末端点不得落进任何节点腔体。 */
  readonly zones: readonly BranchClearanceZone[];
}

export function carveBranches(
  grid: TileCellGrid,
  input: BranchInput,
  config: LayerOneMapConfig,
  rng: SeededRng,
): CarvedBranch[] {
  const target = layerOneBranchTarget(config);
  if (target <= 0) return [];

  const anchors = collectAnchors(grid, input, config.branches);
  const branches: CarvedBranch[] = [];
  for (const index of shuffledIndices(anchors.length, rng)) {
    if (branches.length >= target) break;
    const anchor = anchors[index];
    if (!anchor) continue;
    const carved = carveOneBranch(grid, anchor, input, branches, config, rng);
    if (carved) branches.push(carved);
  }
  return branches;
}

/**
 * 单个锚点按打乱后的候选方向依次尝试，第一个「末端合法」的方向就用掉。
 * 全部方向都不合法时返回 null，这条支路不落地——宁可不长，也不长出一条咬进大腔的假死路。
 */
function carveOneBranch(
  grid: TileCellGrid,
  anchor: BranchAnchor,
  input: BranchInput,
  accepted: readonly CarvedBranch[],
  config: LayerOneMapConfig,
  rng: SeededRng,
): CarvedBranch | null {
  const branches = config.branches;
  const lengthTiles = rng.rangeInclusive(branches.lengthTiles[0], branches.lengthTiles[1]);
  for (const direction of shuffled(anchor.directions, rng)) {
    const tip: TilePoint = {
      xTiles: anchor.point.xTiles + direction[0] * lengthTiles,
      yTiles: anchor.point.yTiles + direction[1] * lengthTiles,
    };
    if (!isTipLegal(grid, tip, input.zones, accepted, config)) continue;

    const spine = carveNaturalRoute(grid, anchor.point, tip, branchWalkerConfig(branches), config.marginTiles, rng);
    const box = tipBoxFor(grid, tip, config, rng);
    carveGrownCaves(grid, box, tipCaveBudget(branches, rng), config, rng);
    // 小腔可能只长在盒子另一头，因此末端点先补十字、再把块并过来，末端点一定是地板且走得进。
    forceOpenCross(grid, tip);
    joinBlobsToCenter(grid, box, config.minBlobTiles);
    keepComponentAt(grid, box, tip);
    return {
      anchor: anchor.point,
      source: anchor.source,
      tip,
      box,
      spine,
      openTiles: countOpenTiles(grid, box),
    };
  }
  return null;
}

/** 末端小腔配额：大腔一律不给（110 格的大腔塞进支路末端就是「空洞」而不是「隐藏空间」）。 */
function tipCaveBudget(branches: BranchConfig, rng: SeededRng): CaveBudget {
  return {
    large: 0,
    medium: rng.rangeInclusive(branches.tipCave.medium[0], branches.tipCave.medium[1]),
    small: rng.rangeInclusive(branches.tipCave.small[0], branches.tipCave.small[1]),
    rift: rng.rangeInclusive(branches.tipCave.rift[0], branches.tipCave.rift[1]),
  };
}

/** 支路通道用窄档宽度与更短的直段上限：裂隙要比主通道更窄、更弯、宽窄变化更频繁。 */
function branchWalkerConfig(branches: BranchConfig): PathWalkerConfig {
  return {
    widthTiles: branches.widthTiles,
    minStraightTiles: branches.minStraightTiles,
    maxStraightTiles: branches.maxStraightTiles,
    turnChance: branches.turnChance,
    meanderChance: branches.meanderChance,
    widthChangeChance: branches.widthChangeChance,
    finalApproachTiles: branches.finalApproachTiles,
    leewayTiles: branches.leewayTiles,
    stepFactorLimit: branches.stepFactorLimit,
  };
}

/**
 * 末端小腔包围盒：边长取奇数，中心严格等于末端点（`joinBlobsToCenter` 按盒子中心并块，
 * 中心一旦偏移，并块目标就不是末端点而是旁边的岩壁）。贴到实心边时两侧同时收缩而不是平移，
 * 因此收缩后中心仍然落在末端点上。
 */
function tipBoxFor(grid: TileCellGrid, tip: TilePoint, config: LayerOneMapConfig, rng: SeededRng): TileRect {
  const branches = config.branches;
  const requested = makeOdd(rng.rangeInclusive(branches.tipBoxTiles[0], branches.tipBoxTiles[1]));
  const half = Math.max(1, Math.floor(Math.min(requested, maxAvailableSide(grid, tip, config)) / 2));
  return {
    xTiles: tip.xTiles - half,
    yTiles: tip.yTiles - half,
    widthTiles: half * 2 + 1,
    heightTiles: half * 2 + 1,
  };
}

/**
 * 末端点四周最小的净空格数 × 2 + 1：盒子两侧等量收缩，所以中心仍是末端点。
 * `isTipLegal` 已经保证最小盒子放得下，这里只处理「贴到实心边时把大盒子收窄」。
 */
function maxAvailableSide(grid: TileCellGrid, tip: TilePoint, config: LayerOneMapConfig): number {
  const room = Math.min(
    tip.xTiles - config.marginTiles,
    grid.widthTiles - 1 - tip.xTiles - config.marginTiles,
    tip.yTiles - config.marginTiles,
    grid.heightTiles - 1 - tip.yTiles - config.marginTiles,
  );
  return Math.max(1, room) * 2 + 1;
}

function isTipLegal(
  grid: TileCellGrid,
  tip: TilePoint,
  zones: readonly BranchClearanceZone[],
  accepted: readonly CarvedBranch[],
  config: LayerOneMapConfig,
): boolean {
  const branches = config.branches;
  // 末端点四周要放得下最小的末端小腔，否则盒子会被实心边挤扁（奇数中心也就不再是末端点）。
  const halfTip = Math.floor(branches.tipBoxTiles[0] / 2);
  if (
    tip.xTiles < config.marginTiles + halfTip ||
    tip.yTiles < config.marginTiles + halfTip ||
    tip.xTiles > grid.widthTiles - 1 - config.marginTiles - halfTip ||
    tip.yTiles > grid.heightTiles - 1 - config.marginTiles - halfTip
  ) {
    return false;
  }
  for (const zone of zones) {
    if (chebyshev(tip, zone.center) < zone.radiusTiles + branches.minTipFromNodeTiles) return false;
  }
  for (const branch of accepted) {
    if (chebyshev(tip, branch.tip) < branches.minTipSpacingTiles) return false;
  }
  return true;
}

function collectAnchors(grid: TileCellGrid, input: BranchInput, branches: BranchConfig): BranchAnchor[] {
  const anchors: BranchAnchor[] = [];
  for (const spine of input.spines) {
    for (let index = 0; index < spine.points.length; index += branches.routeAnchorEveryTiles) {
      const point = spine.points[index];
      if (!point) continue;
      anchors.push({ point, source: 'route', directions: perpendiculars(spine.points, index) });
    }
  }
  for (const area of input.caveAreas) {
    let cursor = 0;
    for (let y = area.yTiles; y < area.yTiles + area.heightTiles; y += 1) {
      for (let x = area.xTiles; x < area.xTiles + area.widthTiles; x += 1) {
        if (grid.cellAt(x, y) !== CELL_FLOOR) continue;
        cursor += 1;
        if (cursor % branches.caveAnchorEveryTiles !== 0) continue;
        anchors.push({ point: { xTiles: x, yTiles: y }, source: 'cave', directions: FOUR_DIRECTIONS });
      }
    }
  }
  return anchors;
}

/** 通道当地走向的两个法线方向：支路从通道侧面岔出去，而不是沿着通道继续往前挖。 */
function perpendiculars(points: readonly TilePoint[], index: number): readonly Direction[] {
  const current = points[index];
  const next = points[index + 1];
  const previous = points[index - 1];
  let dx = 0;
  let dy = 0;
  if (current && next) {
    dx = Math.sign(next.xTiles - current.xTiles);
    dy = Math.sign(next.yTiles - current.yTiles);
  }
  if (dx === 0 && dy === 0 && current && previous) {
    dx = -Math.sign(previous.xTiles - current.xTiles);
    dy = -Math.sign(previous.yTiles - current.yTiles);
  }
  if (dx === 0 && dy === 0) return FOUR_DIRECTIONS;
  return dx !== 0 ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
}

function chebyshev(a: TilePoint, b: TilePoint): number {
  return Math.max(Math.abs(a.xTiles - b.xTiles), Math.abs(a.yTiles - b.yTiles));
}

function makeOdd(value: number): number {
  return value % 2 === 0 ? Math.max(1, value - 1) : value;
}

function shuffled<T>(items: readonly T[], rng: SeededRng): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = rng.intBelow(index + 1);
    const current = copy[index] as T;
    const other = copy[swap] as T;
    copy[index] = other;
    copy[swap] = current;
  }
  return copy;
}

function shuffledIndices(length: number, rng: SeededRng): number[] {
  const pool: number[] = [];
  for (let index = 0; index < length; index += 1) pool.push(index);
  const order: number[] = [];
  while (pool.length > 0) {
    const picked = rng.intBelow(pool.length);
    const value = pool.splice(picked, 1)[0];
    if (value !== undefined) order.push(value);
  }
  return order;
}
