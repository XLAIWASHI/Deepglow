import { TILE_SIZE } from '../../game/scaling';
import type { WalkabilitySource } from '../map/connectivity';
import { hasLineOfSight } from '../map/lineOfSight';
import {
  findPath,
  nearestWalkableTile,
  type TilePoint,
} from '../map/pathfinding';

export interface NavigationPoint {
  x: number;
  y: number;
}

export interface EnemyNavigationOptions {
  repathIntervalMs?: number;
  arrivalRadiusPx?: number;
  tileSizePx?: number;
}

export interface EnemyNavigationSnapshot {
  target: NavigationPoint | null;
  direct: boolean;
  repathed: boolean;
  pathTileCount: number;
}

function sameTile(a: TilePoint, b: TilePoint): boolean {
  return a.xTiles === b.xTiles && a.yTiles === b.yTiles;
}

function tileCenter(tile: TilePoint, tileSizePx: number): NavigationPoint {
  return {
    x: (tile.xTiles + 0.5) * tileSizePx,
    y: (tile.yTiles + 0.5) * tileSizePx,
  };
}

/** 正式敌人的低频寻路缓存；直线可见时直接追击，Arcade 仍负责实际移动。 */
export class EnemyNavigator {
  private readonly repathIntervalMs: number;
  private readonly arrivalRadiusPx: number;
  private readonly tileSizePx: number;
  private path: readonly TilePoint[] = [];
  private pathIndex = 0;
  private goalTile: TilePoint | null = null;
  private lastRepathMs = Number.NEGATIVE_INFINITY;
  /** 最近一次寻路失败的目标格；同一目标在重算间隔内不再重复搜索（I09）。 */
  private failedGoalTile: TilePoint | null = null;

  constructor(
    private readonly grid: WalkabilitySource,
    options: EnemyNavigationOptions = {},
  ) {
    this.repathIntervalMs = options.repathIntervalMs ?? 450;
    this.arrivalRadiusPx = options.arrivalRadiusPx ?? (options.tileSizePx ?? TILE_SIZE) * 0.45;
    this.tileSizePx = options.tileSizePx ?? TILE_SIZE;
  }

  update(
    nowMs: number,
    from: NavigationPoint,
    to: NavigationPoint,
    aggroRangePx: number,
  ): EnemyNavigationSnapshot {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    if (!Number.isFinite(distance) || distance > Math.max(0, aggroRangePx)) {
      this.clearPath();
      return { target: null, direct: false, repathed: false, pathTileCount: 0 };
    }

    const startTile = nearestWalkableTile(this.grid, from.x, from.y, this.tileSizePx);
    const nextGoalTile = nearestWalkableTile(this.grid, to.x, to.y, this.tileSizePx);
    if (!startTile || !nextGoalTile) {
      this.clearPath();
      return { target: null, direct: false, repathed: false, pathTileCount: 0 };
    }
    if (
      startTile.xTiles >= 0 && startTile.yTiles >= 0 &&
      startTile.xTiles < this.grid.widthTiles && startTile.yTiles < this.grid.heightTiles &&
      nextGoalTile.xTiles >= 0 && nextGoalTile.yTiles >= 0 &&
      nextGoalTile.xTiles < this.grid.widthTiles && nextGoalTile.yTiles < this.grid.heightTiles &&
      hasLineOfSight(this.grid, startTile, nextGoalTile)
    ) {
      this.clearPath();
      this.failedGoalTile = null;
      return { target: { ...to }, direct: true, repathed: false, pathTileCount: 0 };
    }

    const now = Number.isFinite(nowMs) ? nowMs : 0;
    if (
      this.failedGoalTile !== null && sameTile(this.failedGoalTile, nextGoalTile) &&
      now - this.lastRepathMs < this.repathIntervalMs
    ) {
      return { target: null, direct: false, repathed: false, pathTileCount: 0 };
    }

    const goalChanged = this.goalTile === null ||
      this.goalTile.xTiles !== nextGoalTile.xTiles || this.goalTile.yTiles !== nextGoalTile.yTiles;
    const pathExpired = this.pathIndex >= this.path.length;
    const repathed = goalChanged || pathExpired || now - this.lastRepathMs >= this.repathIntervalMs;
    if (repathed) {
      const result = findPath(this.grid, startTile, nextGoalTile, {
        adjacency: 8,
        preventCornerCutting: true,
        tileSizePx: this.tileSizePx,
      });
      this.path = result.path;
      this.pathIndex = result.path.length > 1 ? 1 : 0;
      this.goalTile = nextGoalTile;
      this.lastRepathMs = now;
      if (result.status !== 'found') {
        this.clearPath();
        this.failedGoalTile = nextGoalTile;
        return { target: null, direct: false, repathed: true, pathTileCount: 0 };
      }
      this.failedGoalTile = null;
    }

    while (this.pathIndex < this.path.length) {
      const waypoint = this.path[this.pathIndex];
      if (!waypoint) break;
      const center = tileCenter(waypoint, this.tileSizePx);
      if (Math.hypot(center.x - from.x, center.y - from.y) > this.arrivalRadiusPx) {
        return { target: center, direct: false, repathed, pathTileCount: this.path.length };
      }
      this.pathIndex += 1;
    }
    this.clearPath();
    return { target: null, direct: false, repathed, pathTileCount: 0 };
  }

  /** 地图或可走性变化时调用：丢弃路径与失败缓存，下一帧立即重算。 */
  reset(): void {
    this.clearPath();
    this.failedGoalTile = null;
    this.lastRepathMs = Number.NEGATIVE_INFINITY;
  }

  private clearPath(): void {
    this.path = [];
    this.pathIndex = 0;
    this.goalTile = null;
  }
}
