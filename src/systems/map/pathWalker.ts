import { manhattanDistance, type PathWalkerConfig, type TilePoint } from './mapConfig';
import { CELL_FLOOR, type TileCellGrid } from './caveCarver';
import type { SeededRng } from './seededRandom';

/**
 * 自然通道（Step C）：从一个节点中心走到另一个节点中心，逐格决定「继续直行还是转向」，
 * 宽度在配置区间内做 ±1 随机游走，因此通道既不等宽、也不是一条直角折线。
 *
 * 与 `carveMainRoute`（等宽 L 形）的分工：正式路径必须弯曲，而回退布局要求「与种子无关且一定出得来」，
 * 所以只有回退那张图继续用直廊。
 *
 * 保证项：
 * - 通道骨架（每步所站的格子）4 连通并终结于目标，因此两个节点中心必然互通；
 * - 落笔一律改成地板，包括深水——小路在湖泊之后开挖，深水永远不会切断主路线；
 * - 整条路径限制在「两端点包围盒 + 外缩量」内，且不进入 `marginTiles` 实心边。
 */

type Direction = readonly [number, number];

interface Envelope {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

/** 一条通道的骨架：逐格落笔的中心点序列与对应宽度，供连通性断言与验收度量复用。 */
export interface CarvedRoutePath {
  readonly points: readonly TilePoint[];
  readonly widths: readonly number[];
}

export function carveNaturalRoute(
  grid: TileCellGrid,
  from: TilePoint,
  to: TilePoint,
  config: PathWalkerConfig,
  marginTiles: number,
  rng: SeededRng,
): CarvedRoutePath {
  const env = routeEnvelope(grid, from, to, config, marginTiles);
  const start: TilePoint = {
    xTiles: clamp(from.xTiles, env.minX, env.maxX),
    yTiles: clamp(from.yTiles, env.minY, env.maxY),
  };
  const target: TilePoint = {
    xTiles: clamp(to.xTiles, env.minX, env.maxX),
    yTiles: clamp(to.yTiles, env.minY, env.maxY),
  };

  let x = start.xTiles;
  let y = start.yTiles;
  let dir = initialDirection(x, y, target, rng);
  let width = rng.rangeInclusive(config.widthTiles[0], config.widthTiles[1]);
  let straight = 0;
  // 每段自己抽一个长度上限：固定上限会让通道变成 6-6-6 的节拍，读起来仍是人工的。
  let segmentLimit = rng.rangeInclusive(config.minStraightTiles, config.maxStraightTiles);
  const points: TilePoint[] = [];
  const widths: number[] = [];

  // 预算按曼哈顿距离放大；走不完就交给 finishWalk 直穿收尾，因此单条路径长度有硬上界。
  const budget = Math.ceil(manhattanDistance(start, target) * config.stepFactorLimit) + 8;
  for (let step = 0; step < budget; step += 1) {
    stamp(points, widths, grid, x, y, width);
    if (x === target.xTiles && y === target.yTiles) return { points, widths };

    const previous = dir;
    if (manhattanDistance({ xTiles: x, yTiles: y }, target) <= config.finalApproachTiles) {
      dir = advance(x, y, target);
    } else {
      // +1：转向发生在「再走一格就超限」之前，否则实测直段恒为上限值。
      const mustTurn = straight + 1 >= segmentLimit;
      const mayTurn = straight >= config.minStraightTiles;
      if (mustTurn || (mayTurn && rng.chance(config.turnChance))) {
        dir = chooseTurn(x, y, target, env, dir, config, rng);
      }
    }
    // 直行同样不许越出包围盒：一旦出去，包围盒内就再没有合法方向，通道会一路笔直走到预算耗尽
    // （实测最长直段 138 格就是这么来的）。撞线时按「强制转向」处理。
    if (!inside(env, x + dir[0], y + dir[1])) {
      dir = chooseTurn(x, y, target, env, dir, config, rng);
      // 四邻一律出盒 = 这一格被盒子孤列，直接交给 finishWalk 收尾，别让「原地不动」把直段拉长。
      if (!inside(env, x + dir[0], y + dir[1])) break;
    }
    if (dir[0] === 0 && dir[1] === 0) return { points, widths };

    if (dir[0] === previous[0] && dir[1] === previous[1]) {
      straight += 1;
    } else {
      straight = 0;
      segmentLimit = rng.rangeInclusive(config.minStraightTiles, config.maxStraightTiles);
    }
    x += dir[0];
    y += dir[1];

    if (rng.chance(config.widthChangeChance)) {
      width = clamp(width + (rng.chance(0.5) ? 1 : -1), config.widthTiles[0], config.widthTiles[1]);
    }
  }

  finishWalk(grid, x, y, target, width, env, points, widths);
  return { points, widths };
}

/**
 * 收尾：剩余位移逐格直穿到目标，保证预算耗尽时端点照样打通。
 * 主循环把 `stamp` 放在循环开头，所以预算耗尽时最后一步踩到的格子既没刻也没记账（实测出现骨架对角跳 2 格），
 * 这里先补记那一格，再继续推进。
 */
function finishWalk(
  grid: TileCellGrid,
  x: number,
  y: number,
  target: TilePoint,
  width: number,
  env: Envelope,
  points: TilePoint[],
  widths: number[],
): void {
  let cx = x;
  let cy = y;
  const last = points[points.length - 1];
  if (!last || last.xTiles !== cx || last.yTiles !== cy) stamp(points, widths, grid, cx, cy, width);
  // 兜底路径同样有硬上界：夹在包围盒里逐格推进，最坏也就是盒内一次对角折线。
  let guard = (env.maxX - env.minX + env.maxY - env.minY) * 2 + 4;
  while ((cx !== target.xTiles || cy !== target.yTiles) && guard > 0) {
    const step = advance(cx, cy, target);
    cx = clamp(cx + step[0], env.minX, env.maxX);
    cy = clamp(cy + step[1], env.minY, env.maxY);
    stamp(points, widths, grid, cx, cy, width);
    guard -= 1;
  }
}

/** 落笔 + 记账：骨架点序列必须与实际写进网格的格子一一对应，否则度量就不是在量真实通道。 */
function stamp(points: TilePoint[], widths: number[], grid: TileCellGrid, x: number, y: number, width: number): void {
  points.push({ xTiles: x, yTiles: y });
  widths.push(width);
  carveBand(grid, x, y, width);
}

/**
 * 沿剩余位移较大的轴推进（并列时先走 x）。已在目标轴上的那一维返回 0，
 * 因此 `advance` 永远在向目标靠拢，`finishWalk` 必然终止。
 */
function advance(x: number, y: number, target: TilePoint): Direction {
  const dx = target.xTiles - x;
  const dy = target.yTiles - y;
  if (dx === 0 && dy === 0) return [0, 0];
  if (dx === 0) return [0, Math.sign(dy)];
  if (dy === 0) return [Math.sign(dx), 0];
  return Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
}

/** 起点朝向：位移并列时交给 rng 决定，否则所有通道都会带上「先横后竖」的人工味。 */
function initialDirection(x: number, y: number, target: TilePoint, rng: SeededRng): Direction {
  const dx = target.xTiles - x;
  const dy = target.yTiles - y;
  if (dx === 0 && dy === 0) return [1, 0];
  // 位移并列时 dx、dy 必然都非零，可以直接按轴二选一。
  if (Math.abs(dx) === Math.abs(dy)) return rng.chance(0.5) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
  return advance(x, y, target);
}

/**
 * 转向：默认朝「还能推进剩余位移」的轴走，按 `meanderChance` 允许一次垂直方向的绕路。
 * 候选一律排除当前朝向——不排除的话「强制转向」会抽到原来那个方向，直段无限累加，
 * 通道就退化成一条长直线（实测最长直段 55～126 格）。
 * 只接受仍在包围盒内的方向；目标本身在盒内，所以至少一个前进方向通常合法。
 */
function chooseTurn(
  x: number,
  y: number,
  target: TilePoint,
  env: Envelope,
  dir: Direction,
  config: PathWalkerConfig,
  rng: SeededRng,
): Direction {
  const forward: Direction[] = [];
  if (target.xTiles !== x) forward.push([Math.sign(target.xTiles - x), 0]);
  if (target.yTiles !== y) forward.push([0, Math.sign(target.yTiles - y)]);
  const sides: Direction[] = dir[0] !== 0 ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
  const lateral = sides.filter((d) => inside(env, x + d[0], y + d[1]));
  const advancing = forward.filter((d) => inside(env, x + d[0], y + d[1]) && !(d[0] === dir[0] && d[1] === dir[1]));

  if (advancing.length > 0 && (lateral.length === 0 || !rng.chance(config.meanderChance))) {
    return pick(rng, advancing);
  }
  if (lateral.length > 0) return pick(rng, lateral);
  if (advancing.length > 0) return pick(rng, advancing);
  return dir;
}

function pick(rng: SeededRng, options: readonly Direction[]): Direction {
  return rng.pick(options) ?? options[0] ?? [0, 0];
}

function inside(env: Envelope, x: number, y: number): boolean {
  return x >= env.minX && x <= env.maxX && y >= env.minY && y <= env.maxY;
}

/**
 * 通道中心的可活动包围盒：两端点包围盒外扩 `leewayTiles`，再收进「实心边 + 最大半带宽」以内。
 * 按最大宽度收边，所以最宽的一档也不会蹭到地图边界墙。
 */
function routeEnvelope(
  grid: TileCellGrid,
  from: TilePoint,
  to: TilePoint,
  config: PathWalkerConfig,
  marginTiles: number,
): Envelope {
  const halfMax = config.widthTiles[1] >> 1;
  const xLo = Math.min(marginTiles + halfMax, Math.floor((grid.widthTiles - 1) / 2));
  const xHi = Math.max(grid.widthTiles - 1 - marginTiles - halfMax, xLo);
  const yLo = Math.min(marginTiles + halfMax, Math.floor((grid.heightTiles - 1) / 2));
  const yHi = Math.max(grid.heightTiles - 1 - marginTiles - halfMax, yLo);
  return {
    minX: clamp(Math.min(from.xTiles, to.xTiles) - config.leewayTiles, xLo, xHi),
    maxX: clamp(Math.max(from.xTiles, to.xTiles) + config.leewayTiles, xLo, xHi),
    minY: clamp(Math.min(from.yTiles, to.yTiles) - config.leewayTiles, yLo, yHi),
    maxY: clamp(Math.max(from.yTiles, to.yTiles) + config.leewayTiles, yLo, yHi),
  };
}

/** 以骨架格为中心落一块 width×width 的地板。 */
function carveBand(grid: TileCellGrid, x: number, y: number, width: number): void {
  const half = width >> 1;
  for (let dy = 0; dy < width; dy += 1) {
    for (let dx = 0; dx < width; dx += 1) {
      grid.setCell(x - half + dx, y - half + dy, CELL_FLOOR);
    }
  }
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(Math.max(value, lo), hi);
}
