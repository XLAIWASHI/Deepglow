import type { WalkabilitySource } from './connectivity';
import { TILE_SIZE } from '../../game/scaling';
import type { TilePoint } from './pathfinding';

export interface PixelPoint {
  readonly x: number;
  readonly y: number;
}

function segmentIntersectsTile(
  start: PixelPoint,
  goal: PixelPoint,
  left: number,
  top: number,
  size: number,
): boolean {
  let enter = 0;
  let exit = 1;
  for (const [origin, delta, min, max] of [
    [start.x, goal.x - start.x, left, left + size],
    [start.y, goal.y - start.y, top, top + size],
  ] as const) {
    if (delta === 0) {
      if (origin < min || origin > max) return false;
      continue;
    }
    const first = (min - origin) / delta;
    const second = (max - origin) / delta;
    enter = Math.max(enter, Math.min(first, second));
    exit = Math.min(exit, Math.max(first, second));
    if (enter > exit) return false;
  }
  return exit >= 0 && enter <= 1;
}

/** 按真实像素线段检测墙体，避免格中心投影绕过墙角。 */
export function hasPixelLineOfSight(
  source: WalkabilitySource,
  start: PixelPoint,
  goal: PixelPoint,
  tileSizePx: number = TILE_SIZE,
): boolean {
  if (![start.x, start.y, goal.x, goal.y, tileSizePx].every(Number.isFinite) || tileSizePx <= 0) return false;
  if (start.x < 0 || start.y < 0 || goal.x < 0 || goal.y < 0 ||
      start.x > source.widthTiles * tileSizePx || start.y > source.heightTiles * tileSizePx ||
      goal.x > source.widthTiles * tileSizePx || goal.y > source.heightTiles * tileSizePx) return false;
  const minX = Math.max(0, Math.floor(Math.min(start.x, goal.x) / tileSizePx));
  const maxX = Math.min(source.widthTiles - 1, Math.floor(Math.max(start.x, goal.x) / tileSizePx));
  const minY = Math.max(0, Math.floor(Math.min(start.y, goal.y) / tileSizePx));
  const maxY = Math.min(source.heightTiles - 1, Math.floor(Math.max(start.y, goal.y) / tileSizePx));
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      if (source.isWalkable(x, y)) continue;
      if (segmentIntersectsTile(start, goal, x * tileSizePx, y * tileSizePx, tileSizePx)) return false;
    }
  }
  return true;
}

export interface WallRayHit {
  /** 沿射线到第一堵墙（或越界）的像素距离；未命中时等于 maxLength。 */
  readonly distance: number;
  readonly blocked: boolean;
  readonly tile: TilePoint | null;
  readonly point: PixelPoint;
}

/**
 * I19/I23：像素空间 DDA 射线，返回第一堵墙（不可走格或地图外）的命中距离。
 * 起点所在格不可走时距离为 0；正好穿过格角时两侧任一为墙即算命中，不能从墙角缝隙穿过。
 */
export function raycastWalls(
  source: WalkabilitySource,
  start: PixelPoint,
  direction: PixelPoint,
  maxLength: number,
  tileSizePx: number = TILE_SIZE,
): WallRayHit {
  const length = Math.hypot(direction.x, direction.y);
  const free = (distance: number): WallRayHit => ({
    distance,
    blocked: false,
    tile: null,
    point: start,
  });
  if (![start.x, start.y, maxLength, tileSizePx].every(Number.isFinite) || tileSizePx <= 0) return free(0);
  if (!Number.isFinite(length) || length === 0 || maxLength <= 0) return free(0);
  const dx = direction.x / length;
  const dy = direction.y / length;
  const open = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < source.widthTiles && y < source.heightTiles && source.isWalkable(x, y);
  const hit = (distance: number, x: number, y: number): WallRayHit => ({
    distance,
    blocked: true,
    tile: { xTiles: x, yTiles: y },
    point: { x: start.x + dx * distance, y: start.y + dy * distance },
  });
  let tx = Math.floor(start.x / tileSizePx);
  let ty = Math.floor(start.y / tileSizePx);
  if (!open(tx, ty)) return hit(0, tx, ty);
  const stepX = Math.sign(dx);
  const stepY = Math.sign(dy);
  let tMaxX = dx > 0 ? ((tx + 1) * tileSizePx - start.x) / dx : dx < 0 ? (tx * tileSizePx - start.x) / dx : Infinity;
  let tMaxY = dy > 0 ? ((ty + 1) * tileSizePx - start.y) / dy : dy < 0 ? (ty * tileSizePx - start.y) / dy : Infinity;
  const tDeltaX = dx !== 0 ? tileSizePx / Math.abs(dx) : Infinity;
  const tDeltaY = dy !== 0 ? tileSizePx / Math.abs(dy) : Infinity;
  for (let guard = 0; guard < 100000; guard += 1) {
    const t = Math.min(tMaxX, tMaxY);
    if (t > maxLength) {
      return { distance: maxLength, blocked: false, tile: null, point: { x: start.x + dx * maxLength, y: start.y + dy * maxLength } };
    }
    if (Math.abs(tMaxX - tMaxY) < 1e-9) {
      if (!open(tx + stepX, ty)) return hit(t, tx + stepX, ty);
      if (!open(tx, ty + stepY)) return hit(t, tx, ty + stepY);
      tx += stepX;
      ty += stepY;
      tMaxX += tDeltaX;
      tMaxY += tDeltaY;
    } else if (tMaxX < tMaxY) {
      tx += stepX;
      tMaxX += tDeltaX;
    } else {
      ty += stepY;
      tMaxY += tDeltaY;
    }
    if (!open(tx, ty)) return hit(t, tx, ty);
  }
  return free(maxLength);
}

function walkable(source: WalkabilitySource, point: TilePoint): boolean {
  return point.xTiles >= 0 && point.yTiles >= 0 &&
    point.xTiles < source.widthTiles && point.yTiles < source.heightTiles &&
    source.isWalkable(point.xTiles, point.yTiles);
}

/** 从格中心做 DDA 视线检测；对角穿角时同时检查两侧邻格，禁止穿墙角。 */
export function hasLineOfSight(
  source: WalkabilitySource,
  start: TilePoint,
  goal: TilePoint,
): boolean {
  if (!walkable(source, start) || !walkable(source, goal)) return false;
  if (start.xTiles === goal.xTiles && start.yTiles === goal.yTiles) return true;

  const dx = goal.xTiles - start.xTiles;
  const dy = goal.yTiles - start.yTiles;
  const stepX = Math.sign(dx);
  const stepY = Math.sign(dy);
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  const current = { xTiles: start.xTiles, yTiles: start.yTiles };
  let crossedX = 0;
  let crossedY = 0;

  while (current.xTiles !== goal.xTiles || current.yTiles !== goal.yTiles) {
    // 从格中心出发时，比较整数叉积即可精确判断先后穿过的格边。
    const xFirst = (crossedX * 2 + 1) * absY <= (crossedY * 2 + 1) * absX;
    const yFirst = (crossedY * 2 + 1) * absX <= (crossedX * 2 + 1) * absY;
    if (xFirst && yFirst) {
      const horizontal = { xTiles: current.xTiles + stepX, yTiles: current.yTiles };
      const vertical = { xTiles: current.xTiles, yTiles: current.yTiles + stepY };
      if (!walkable(source, horizontal) || !walkable(source, vertical)) return false;
      current.xTiles += stepX;
      current.yTiles += stepY;
      crossedX += 1;
      crossedY += 1;
    } else if (xFirst) {
      current.xTiles += stepX;
      crossedX += 1;
    } else {
      current.yTiles += stepY;
      crossedY += 1;
    }
    if (!walkable(source, current)) return false;
  }
  return true;
}
