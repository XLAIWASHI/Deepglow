import { TILE_SIZE } from '../../game/scaling';
import type { TerrainGrid } from '../map/TerrainGrid';
import {
  INTERACTION_PLACEHOLDERS,
  freezeBudget,
  meltBudget,
} from './calculators';

export interface TileCoord {
  x: number;
  y: number;
}

export interface IceCell extends TileCoord {
  reserve: number;
  expiresAtMs: number;
}

export interface OilCell extends TileCoord {
  amount: number;
  expiresAtMs: number;
}

export interface SurfaceChange extends TileCoord {
  state: 'frozen' | 'melted';
}

export interface SurfaceGridOptions {
  iceDurationMs?: number;
  iceFrictionMultiplier?: number;
}

function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

function distanceSquared(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

/** 静态地形之上的运行时覆盖层；深水结冰/融化不改 terrain.json。 */
export class SurfaceGrid {
  private readonly grid: TerrainGrid;
  private readonly iceDurationMs: number;
  private readonly iceFrictionMultiplier: number;
  private readonly ice = new Map<string, IceCell>();
  private readonly oil = new Map<string, OilCell>();

  constructor(grid: TerrainGrid, options: SurfaceGridOptions = {}) {
    this.grid = grid;
    this.iceDurationMs = options.iceDurationMs ?? INTERACTION_PLACEHOLDERS.iceDurationMs;
    this.iceFrictionMultiplier =
      options.iceFrictionMultiplier ?? INTERACTION_PLACEHOLDERS.iceFrictionMultiplier;
  }

  private isDeepWater(x: number, y: number): boolean {
    const definition = this.grid.definitionAt(x, y);
    return definition !== null && !definition.walkable && definition.swimmable;
  }

  private tilesInRadius(center: { x: number; y: number }, radiusPx: number): TileCoord[] {
    const radius = Math.max(0, radiusPx);
    const tileSize = this.grid.tileSize || TILE_SIZE;
    const minX = Math.floor((center.x - radius) / tileSize);
    const maxX = Math.floor((center.x + radius) / tileSize);
    const minY = Math.floor((center.y - radius) / tileSize);
    const maxY = Math.floor((center.y + radius) / tileSize);
    const radiusSq = radius * radius;
    const tiles: TileCoord[] = [];
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if (!this.grid.inBounds(x, y)) continue;
        const centerX = x * tileSize + tileSize / 2;
        const centerY = y * tileSize + tileSize / 2;
        if (distanceSquared(center.x, center.y, centerX, centerY) <= radiusSq) {
          tiles.push({ x, y });
        }
      }
    }
    return tiles;
  }

  freezeInRadius(
    center: { x: number; y: number },
    radiusPx: number,
    cold: number,
    nowMs: number,
  ): SurfaceChange[] {
    const reserve = freezeBudget(cold);
    if (reserve <= 0) return [];
    const changes: SurfaceChange[] = [];
    for (const tile of this.tilesInRadius(center, radiusPx)) {
      if (!this.isDeepWater(tile.x, tile.y)) continue;
      const key = tileKey(tile.x, tile.y);
      const existing = this.ice.get(key);
      this.ice.set(key, {
        x: tile.x,
        y: tile.y,
        reserve: Math.max(existing?.reserve ?? 0, reserve),
        expiresAtMs: nowMs + this.iceDurationMs,
      });
      if (!existing) changes.push({ ...tile, state: 'frozen' });
    }
    return changes;
  }

  meltInRadius(
    center: { x: number; y: number },
    radiusPx: number,
    heat: number,
    protectedTile?: TileCoord,
  ): SurfaceChange[] {
    if (heat <= 0) return [];
    const changes: SurfaceChange[] = [];
    for (const tile of this.tilesInRadius(center, radiusPx)) {
      if (protectedTile && tile.x === protectedTile.x && tile.y === protectedTile.y) continue;
      const key = tileKey(tile.x, tile.y);
      const existing = this.ice.get(key);
      if (!existing) continue;
      const result = meltBudget(heat, existing.reserve);
      if (result.melted) {
        this.ice.delete(key);
        changes.push({ ...tile, state: 'melted' });
      } else {
        this.ice.set(key, { ...existing, reserve: result.reserve });
      }
    }
    return changes;
  }

  /** R12：油量按格累积；只覆盖可走地面，不改变静态地形。 */
  oilInRadius(
    center: { x: number; y: number },
    radiusPx: number,
    dose: number,
    nowMs: number,
    durationMs: number,
  ): OilCell[] {
    if (dose <= 0) return [];
    const changes: OilCell[] = [];
    for (const tile of this.tilesInRadius(center, radiusPx)) {
      if (!this.grid.isWalkable(tile.x, tile.y)) continue;
      const key = tileKey(tile.x, tile.y);
      const existing = this.oil.get(key);
      const next: OilCell = {
        x: tile.x,
        y: tile.y,
        amount: Math.min(100, (existing?.amount ?? 0) + dose),
        expiresAtMs: nowMs + durationMs,
      };
      this.oil.set(key, next);
      changes.push(next);
    }
    return changes;
  }

  /** 过期冰层；玩家脚点所在的格先保留，离开后下个 tick 再恢复水面碰撞。 */
  expire(nowMs: number, protectedTile?: TileCoord): SurfaceChange[] {
    const changes: SurfaceChange[] = [];
    for (const [key, cell] of this.ice) {
      if (cell.expiresAtMs > nowMs) continue;
      if (protectedTile && cell.x === protectedTile.x && cell.y === protectedTile.y) continue;
      this.ice.delete(key);
      changes.push({ x: cell.x, y: cell.y, state: 'melted' });
    }
    for (const [key, cell] of this.oil) {
      if (cell.expiresAtMs <= nowMs) this.oil.delete(key);
    }
    return changes;
  }

  iceAt(x: number, y: number): IceCell | null {
    return this.ice.get(tileKey(x, y)) ?? null;
  }

  oilAt(x: number, y: number): OilCell | null {
    return this.oil.get(tileKey(x, y)) ?? null;
  }

  isWalkable(x: number, y: number): boolean {
    return this.ice.has(tileKey(x, y)) || this.grid.isWalkable(x, y);
  }

  frictionAt(x: number, y: number): number {
    if (this.ice.has(tileKey(x, y))) return this.iceFrictionMultiplier;
    if (this.oil.has(tileKey(x, y))) return INTERACTION_PLACEHOLDERS.oilFrictionMultiplier;
    return this.grid.frictionAt(x, y);
  }

  get frozenTiles(): readonly IceCell[] {
    return [...this.ice.values()].map((cell) => ({ ...cell }));
  }

  get oilTiles(): readonly OilCell[] {
    return [...this.oil.values()].map((cell) => ({ ...cell }));
  }

  get size(): number {
    return this.ice.size;
  }

  get oilSize(): number {
    return this.oil.size;
  }
}