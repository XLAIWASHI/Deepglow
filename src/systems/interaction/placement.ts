/**
 * I22：放置位置（正式设计 1.1 §5.7、§12 已定 3×3）。纯逻辑，不依赖 Phaser。
 *
 * 可放置位置为以玩家所在格为中心的 3×3 格；鼠标选格，拒绝越界、墙、水域、不能容纳物体（不可行走/已被占用）的格。
 * 替换旧的「沿瞄准方向 28px」放置（PLACE_DISTANCE=28）。
 */
import { PLACEMENT_CONFIG } from './gadgetConfig';

export interface PlacementTile {
  readonly x: number;
  readonly y: number;
}

export type PlacementTerrain = 'wall' | 'water' | 'blocked' | 'open' | 'out_of_bounds';

export interface PlacementQuery {
  /** 地形：越界 / 墙 / 水域 / 不可行走 / 可放置。 */
  terrainAt(x: number, y: number): PlacementTerrain;
  /** 该格是否已有道具实例或场景对象（不能叠放）。 */
  isOccupied(x: number, y: number): boolean;
}

export type PlacementRejection = 'out_of_range' | 'out_of_bounds' | 'wall' | 'water' | 'blocked' | 'occupied';

export type PlacementResult =
  | { readonly ok: true; readonly tile: PlacementTile }
  | { readonly ok: false; readonly tile: PlacementTile; readonly reason: PlacementRejection };

export const PLACEMENT_REASON_TEXT: Readonly<Record<PlacementRejection, string>> = {
  out_of_range: '超出放置范围（身边 3×3 格）',
  out_of_bounds: '地图外不能放置',
  wall: '墙上不能放置',
  water: '水域不能放置',
  blocked: '该格容不下物体',
  occupied: '该格已有物体',
};

/** 以玩家所在格为中心的放置格，按行优先稳定排序。 */
export function placementCells(center: PlacementTile, rangeTiles: number = PLACEMENT_CONFIG.rangeTiles): PlacementTile[] {
  const cells: PlacementTile[] = [];
  const range = Math.max(0, Math.floor(rangeTiles));
  for (let dy = -range; dy <= range; dy += 1) {
    for (let dx = -range; dx <= range; dx += 1) cells.push({ x: center.x + dx, y: center.y + dy });
  }
  return cells;
}

export function isWithinPlacementRange(
  center: PlacementTile,
  tile: PlacementTile,
  rangeTiles: number = PLACEMENT_CONFIG.rangeTiles,
): boolean {
  return Math.max(Math.abs(tile.x - center.x), Math.abs(tile.y - center.y)) <= Math.max(0, Math.floor(rangeTiles));
}

/** 复查一个候选格；顺序：范围 → 越界 → 墙 → 水域 → 不可容纳 → 占用。 */
export function validatePlacement(
  center: PlacementTile,
  tile: PlacementTile,
  query: PlacementQuery,
  rangeTiles: number = PLACEMENT_CONFIG.rangeTiles,
): PlacementResult {
  if (!Number.isInteger(tile.x) || !Number.isInteger(tile.y)) return { ok: false, tile, reason: 'out_of_bounds' };
  if (!isWithinPlacementRange(center, tile, rangeTiles)) return { ok: false, tile, reason: 'out_of_range' };
  const terrain = query.terrainAt(tile.x, tile.y);
  if (terrain === 'out_of_bounds') return { ok: false, tile, reason: 'out_of_bounds' };
  if (terrain === 'wall') return { ok: false, tile, reason: 'wall' };
  if (terrain === 'water') return { ok: false, tile, reason: 'water' };
  if (terrain === 'blocked') return { ok: false, tile, reason: 'blocked' };
  if (query.isOccupied(tile.x, tile.y)) return { ok: false, tile, reason: 'occupied' };
  return { ok: true, tile };
}
