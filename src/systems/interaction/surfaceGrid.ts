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
  /** 1.3 先行（11-28 09:47）：true＝浅水冻成的薄冰（寿命更短，融化后仍是可走浅水）；false＝深水冰层。 */
  thin: boolean;
}

export interface OilCell extends TileCoord {
  amount: number;
  expiresAtMs: number;
}

/** M10：湿地/临时湿润格——生成器播种的湿地是 expiresAtMs=Infinity（不蒸发），水瓶临时弄湿的有寿命。 */
export interface WetCell extends TileCoord {
  expiresAtMs: number;
}

export interface SurfaceChange extends TileCoord {
  state: 'frozen' | 'melted';
}

export interface SurfaceGridOptions {
  iceDurationMs?: number;
  iceFrictionMultiplier?: number;
  thinIceMinCold?: number;
  thinIceDurationRatio?: number;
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
  private readonly thinIceMinCold: number;
  private readonly thinIceDurationMs: number;
  private readonly ice = new Map<string, IceCell>();
  private readonly oil = new Map<string, OilCell>();
  private readonly wet = new Map<string, WetCell>();

  constructor(grid: TerrainGrid, options: SurfaceGridOptions = {}) {
    this.grid = grid;
    this.iceDurationMs = options.iceDurationMs ?? INTERACTION_PLACEHOLDERS.iceDurationMs;
    this.iceFrictionMultiplier =
      options.iceFrictionMultiplier ?? INTERACTION_PLACEHOLDERS.iceFrictionMultiplier;
    this.thinIceMinCold = options.thinIceMinCold ?? INTERACTION_PLACEHOLDERS.thinIceMinCold;
    this.thinIceDurationMs = Math.max(
      1,
      this.iceDurationMs * (options.thinIceDurationRatio ?? INTERACTION_PLACEHOLDERS.thinIceDurationRatio),
    );
  }

  private isDeepWater(x: number, y: number): boolean {
    const definition = this.grid.definitionAt(x, y);
    return definition !== null && !definition.walkable && definition.swimmable;
  }

  /** 可走的水（浅水/浅滩）：1.3 先行起冷量够时冻成薄冰。 */
  private isShallowWater(x: number, y: number): boolean {
    const definition = this.grid.definitionAt(x, y);
    return definition !== null && definition.walkable && definition.swimmable;
  }

  /** M8（蠕虫钻不进浅水/湿地）：公开的浅水判定——只看静态地形（terrain.json 的 walkable+swimmable），
   * 不考虑冰层覆盖（冰面下仍是水，本轮按地形原始属性判定，冰面细节留给以后按需调整）。 */
  isShallowWaterAt(x: number, y: number): boolean {
    return this.isShallowWater(x, y);
  }

  /** 统一水域判定：浅水与深水都以静态地形的 swimmable 为准，冰层不改变水域身份。 */
  isWaterAt(x: number, y: number): boolean {
    return this.grid.definitionAt(x, y)?.swimmable === true;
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
    const freezesShallow = cold >= this.thinIceMinCold;
    const changes: SurfaceChange[] = [];
    for (const tile of this.tilesInRadius(center, radiusPx)) {
      const deep = this.isDeepWater(tile.x, tile.y);
      if (!deep && !(freezesShallow && this.isShallowWater(tile.x, tile.y))) continue;
      const key = tileKey(tile.x, tile.y);
      const existing = this.ice.get(key);
      this.ice.set(key, {
        x: tile.x,
        y: tile.y,
        reserve: Math.max(existing?.reserve ?? 0, reserve),
        expiresAtMs: Math.max(existing?.expiresAtMs ?? 0, nowMs + (deep ? this.iceDurationMs : this.thinIceDurationMs)),
        thin: !deep,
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

  /** I03：油瓶的有限油量要在「半径内可覆盖的地面格 + 对象」之间分配，先数出可覆盖格。 */
  walkableTilesInRadius(center: { x: number; y: number }, radiusPx: number): TileCoord[] {
    return this.tilesInRadius(center, radiusPx).filter((tile) => this.grid.isWalkable(tile.x, tile.y));
  }

  /**
   * I03：火区把覆盖油面当燃料烧：从半径内的油格按格平均扣除至多 amount 的油量，
   * 返回实际扣除量（油派生燃料与油面同步减少，不算两份）。扣到 0 的格移除。
   */
  consumeOilInRadius(center: { x: number; y: number }, radiusPx: number, amount: number): number {
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    const cells = this.tilesInRadius(center, radiusPx)
      .map((tile) => this.oil.get(tileKey(tile.x, tile.y)))
      .filter((cell): cell is OilCell => cell !== undefined && cell.amount > 0);
    let remaining = amount;
    let consumed = 0;
    // 多轮均分：油少的格先烧干，剩余额度再分给其它格。
    let active = cells;
    while (remaining > 1e-9 && active.length > 0) {
      const share = remaining / active.length;
      const next: OilCell[] = [];
      for (const cell of active) {
        const take = Math.min(cell.amount, share);
        cell.amount -= take;
        remaining -= take;
        consumed += take;
        if (cell.amount <= 1e-9) this.oil.delete(tileKey(cell.x, cell.y));
        else next.push(cell);
      }
      if (next.length === active.length && share <= 1e-9) break;
      active = next;
    }
    return consumed;
  }

  /**
   * M3（玩法与生态升级提案 §3 M3）：生成器播种的油洼——不随时间蒸发（expiresAtMs=Infinity），
   * 只会被 consumeOilAt/consumeOilInRadius 消耗到 0。只覆盖可走地面格。
   */
  seedOilAt(cells: readonly TileCoord[], amountPerTile: number): void {
    if (amountPerTile <= 0) return;
    for (const tile of cells) {
      if (!this.grid.isWalkable(tile.x, tile.y)) continue;
      const key = tileKey(tile.x, tile.y);
      const existing = this.oil.get(key);
      this.oil.set(key, {
        x: tile.x,
        y: tile.y,
        amount: Math.min(100, (existing?.amount ?? 0) + amountPerTile),
        expiresAtMs: Number.POSITIVE_INFINITY,
      });
    }
  }

  /** M3：精确读取单格油量（蔓延/消耗判定用，不做半径查询）。 */
  oilAmountAt(x: number, y: number): number {
    return this.oil.get(tileKey(x, y))?.amount ?? 0;
  }

  /** M3：精确消耗单格油量（燃烧 tick 用），返回实际消耗量；烧到 0 的格移除。 */
  consumeOilAt(x: number, y: number, amount: number): number {
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    const key = tileKey(x, y);
    const cell = this.oil.get(key);
    if (!cell) return 0;
    const take = Math.min(cell.amount, amount);
    cell.amount -= take;
    if (cell.amount <= 1e-9) this.oil.delete(key);
    return take;
  }

  /** M10：生成器播种的湿地格——不随时间蒸发（expiresAtMs=Infinity），只覆盖可走地面格。 */
  seedWetAt(cells: readonly TileCoord[]): void {
    for (const tile of cells) {
      if (!this.grid.isWalkable(tile.x, tile.y)) continue;
      const key = tileKey(tile.x, tile.y);
      const existing = this.wet.get(key);
      this.wet.set(key, { x: tile.x, y: tile.y, expiresAtMs: Math.max(existing?.expiresAtMs ?? 0, Number.POSITIVE_INFINITY) });
    }
  }

  /** M10：水瓶在落点半径内临时弄湿——寿命 durationMs（ECOLOGY_REACTION_CONFIG.wetland.bottleWetTileMs）。 */
  wetInRadius(center: { x: number; y: number }, radiusPx: number, nowMs: number, durationMs: number): TileCoord[] {
    const changes: TileCoord[] = [];
    for (const tile of this.tilesInRadius(center, radiusPx)) {
      if (!this.grid.isWalkable(tile.x, tile.y)) continue;
      const key = tileKey(tile.x, tile.y);
      const existing = this.wet.get(key);
      this.wet.set(key, { x: tile.x, y: tile.y, expiresAtMs: Math.max(existing?.expiresAtMs ?? 0, nowMs + durationMs) });
      if (!existing) changes.push(tile);
    }
    return changes;
  }

  /** M10：是否视为“湿”（供冻结延长/油火缓烧/蠕虫钻不进判定复用）。 */
  isWetAt(x: number, y: number): boolean {
    return this.wet.has(tileKey(x, y));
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
    for (const [key, cell] of this.wet) {
      if (cell.expiresAtMs <= nowMs) this.wet.delete(key);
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

  /**
   * 角色移动速度倍率（设计 1.1 §6：浅水 ×0.85，离水恢复；1.3 先行：薄冰/冰面上恢复 1，不加惯性滑行）。
   * 只看地形与冰层，不含冻结/减速等状态。
   */
  characterSpeedMultiplierAt(x: number, y: number): number {
    if (this.ice.has(tileKey(x, y))) return 1;
    return this.isShallowWater(x, y) ? INTERACTION_PLACEHOLDERS.shallowWaterSpeedMultiplier : 1;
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

  get wetTiles(): readonly WetCell[] {
    return [...this.wet.values()].map((cell) => ({ ...cell }));
  }

  get size(): number {
    return this.ice.size;
  }

  get oilSize(): number {
    return this.oil.size;
  }
}