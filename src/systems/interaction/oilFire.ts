import { TILE_SIZE } from '../../game/scaling';
import { ECOLOGY_REACTION_CONFIG, type OilFireConfig } from './ecologyConfig';
import type { TileCoord } from './surfaceGrid';

/** M3：精确读写油量的最小接口，由 SurfaceGrid 实现（见 oilAmountAt/consumeOilAt）。 */
export interface OilAmountSource {
  oilAmountAt(x: number, y: number): number;
  consumeOilAt(x: number, y: number, amount: number): number;
}

export interface OilFireHazardZone {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
}

export interface OilFireTickResult {
  /** 本次 tick 新着火的格（含外部 ignite 调用产生的）。 */
  readonly ignited: readonly TileCoord[];
  /** 本次 tick 因油耗尽而熄灭的格。 */
  readonly extinguished: readonly TileCoord[];
}

interface BurningCell {
  x: number;
  y: number;
  /** 着火时刻；用于 §2 原则 7「一次点燃形成一条事件链」供 M1 连锁计分复用。 */
  eventId: string;
  lastSpreadAtMs: number;
}

function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

/**
 * M3（玩法与生态升级提案_草案.md §3 M3）：油面燃烧的纯逻辑字段。
 * 只负责「着火格集合、蔓延、油量消耗、数量上限」；不读 Phaser、不算伤害——伤害仍走现有 FireHazardGate
 * （把 hazardZones() 的结果喂给它），油的持久化读写委托给 SurfaceGrid（通过 OilAmountSource 接口注入，
 * 避免本模块对 SurfaceGrid 产生具体类依赖、便于单测）。
 */
export class OilFireField {
  private readonly burning = new Map<string, BurningCell>();
  private readonly config: OilFireConfig;
  private readonly tileSize: number;
  private eventSequence = 0;

  constructor(config: OilFireConfig = ECOLOGY_REACTION_CONFIG.oilFire, tileSize: number = TILE_SIZE) {
    this.config = config;
    this.tileSize = tileSize;
  }

  reset(): void {
    this.burning.clear();
  }

  isBurning(x: number, y: number): boolean {
    return this.burning.has(tileKey(x, y));
  }

  get burningCount(): number {
    return this.burning.size;
  }

  /**
   * 外部热源（火区、燃烧物、爆炸、携热道具）接触到有油的格时调用。
   * 返回新分配的事件链 id（供 M1 KillCreditTracker 的连锁判定复用），已着火/无油/已达上限时返回 null。
   */
  ignite(oil: OilAmountSource, x: number, y: number, nowMs: number, eventId?: string): string | null {
    const key = tileKey(x, y);
    if (this.burning.has(key)) return null;
    if (this.burning.size >= this.config.maxBurningCells) return null;
    if (oil.oilAmountAt(x, y) <= 0) return null;
    const id = eventId ?? `oilfire_${this.eventSequence++}`;
    this.burning.set(key, { x, y, eventId: id, lastSpreadAtMs: nowMs });
    return id;
  }

  /**
   * 推进一次：消耗本格油量（油尽即熄灭）；每格每 spreadDelayMs 尝试把火传给四邻有油且未燃的格
   * （同一事件链 id 延续，供连锁计分）。burnScale 控制燃烧速度；canBurnAt 为 false 时立即熄灭且不蔓延。
   */
  tick(
    oil: OilAmountSource,
    nowMs: number,
    deltaMs: number,
    burnScaleAt: (x: number, y: number) => number = () => 1,
    canBurnAt: (x: number, y: number) => boolean = () => true,
  ): OilFireTickResult {
    const ignited: TileCoord[] = [];
    const extinguished: TileCoord[] = [];
    if (deltaMs <= 0) return { ignited, extinguished };
    const deltaSeconds = deltaMs / 1000;
    for (const [key, cell] of [...this.burning]) {
      if (!canBurnAt(cell.x, cell.y)) {
        this.burning.delete(key);
        extinguished.push({ x: cell.x, y: cell.y });
        continue;
      }
      const scale = Math.max(0, burnScaleAt(cell.x, cell.y));
      const burnAmount = this.config.burnOilPerSecond * scale * deltaSeconds;
      const consumed = oil.consumeOilAt(cell.x, cell.y, burnAmount);
      const remaining = oil.oilAmountAt(cell.x, cell.y);
      if (consumed <= 0 && remaining <= 0) {
        this.burning.delete(key);
        extinguished.push({ x: cell.x, y: cell.y });
        continue;
      }
      if (remaining <= 0) {
        this.burning.delete(key);
        extinguished.push({ x: cell.x, y: cell.y });
        continue;
      }
      if (nowMs - cell.lastSpreadAtMs >= this.config.spreadDelayMs) {
        cell.lastSpreadAtMs = nowMs;
        for (const neighbor of neighborsOf(cell)) {
          if (this.burning.size >= this.config.maxBurningCells) break;
          const neighborKey = tileKey(neighbor.x, neighbor.y);
          if (this.burning.has(neighborKey)) continue;
          if (!canBurnAt(neighbor.x, neighbor.y)) continue;
          if (oil.oilAmountAt(neighbor.x, neighbor.y) <= 0) continue;
          this.burning.set(neighborKey, {
            x: neighbor.x,
            y: neighbor.y,
            eventId: cell.eventId,
            lastSpreadAtMs: nowMs,
          });
          ignited.push({ x: neighbor.x, y: neighbor.y });
        }
      }
    }
    return { ignited, extinguished };
  }

  /** 喂给现有 FireHazardGate.step(nowMs, zones, actors, isClear) 的危险区列表（世界像素坐标）。 */
  hazardZones(): OilFireHazardZone[] {
    const zones: OilFireHazardZone[] = [];
    for (const cell of this.burning.values()) {
      zones.push({
        id: `oilfire_${cell.x}_${cell.y}`,
        x: cell.x * this.tileSize + this.tileSize / 2,
        y: cell.y * this.tileSize + this.tileSize / 2,
        radiusPx: this.config.cellHazardRadiusPx,
      });
    }
    return zones;
  }

  get burningTiles(): readonly TileCoord[] {
    return [...this.burning.values()].map((cell) => ({ x: cell.x, y: cell.y }));
  }

  eventIdAt(x: number, y: number): string | null {
    return this.burning.get(tileKey(x, y))?.eventId ?? null;
  }
}

function neighborsOf(cell: TileCoord): TileCoord[] {
  return [
    { x: cell.x + 1, y: cell.y },
    { x: cell.x - 1, y: cell.y },
    { x: cell.x, y: cell.y + 1 },
    { x: cell.x, y: cell.y - 1 },
  ];
}
