import { CELL_FLOOR, type CellValue } from './caveCarver';
import type { TilePoint, TileRect } from './mapConfig';
import type { SeededRng } from './seededRandom';

/**
 * I28/I40/I24/I10（检查点 4a）：正式第一层内容落位的纯逻辑。
 *
 * - 体型落位：以锚点格为中心的 (2r+1)² 方块内全部可行走、且从出生点可达（requireFloor 时不能是水）；
 * - 跨类型不重叠：每个内容按自身体型方块占格，另一类内容的方块不得与之相交；
 * - 出生安全腔：敌人锚点到出生点（格中心）的像素距离不得小于配置下限；
 * 全部只依赖格子与可达掩码，不依赖 Phaser，也不读素材。
 */

export type ContentKind = 'spawn' | 'boss' | 'exit' | 'enemy' | 'prop' | 'resource' | 'decor';

const KIND_CODES: Readonly<Record<ContentKind, number>> = {
  spawn: 1,
  boss: 2,
  exit: 3,
  enemy: 4,
  prop: 5,
  resource: 6,
  decor: 7,
};

export interface PlacementGrid {
  readonly widthTiles: number;
  readonly heightTiles: number;
  cellAt(xTiles: number, yTiles: number): CellValue;
  isWalkable(xTiles: number, yTiles: number): boolean;
}

export interface PlacementQuery {
  readonly grid: PlacementGrid;
  /** 从出生点 4 邻域可达的掩码（1=可达）；长度不对时一律视为不可达。 */
  readonly mask: Uint8Array;
  readonly spawn: TilePoint;
  readonly tileSize: number;
}

export interface PlacementRule {
  readonly kind: ContentKind;
  /** 体型方块半径（格，Chebyshev）。 */
  readonly footprintTiles: number;
  /** true：方块内每格都必须可行走且可达；false：只检查锚点格（装饰等非实体内容）。 */
  readonly footprintWalkable: boolean;
  /** true：可行走检查只接受地面，不接受浅水。 */
  readonly requireFloor: boolean;
  /** 锚点到出生点的最小像素距离（敌人用；其余为 0）。 */
  readonly minSpawnDistancePx: number;
  /** 允许与同类内容的方块相交（锚点格仍不得重复）；装饰簇用。 */
  readonly allowSameKindOverlap: boolean;
}

/** 逐格记录被哪类内容的体型方块占用；0 = 空。 */
export class ContentOccupancy {
  private readonly owners: Uint8Array;
  private readonly anchors: Uint8Array;

  constructor(readonly widthTiles: number, readonly heightTiles: number) {
    this.owners = new Uint8Array(Math.max(0, widthTiles * heightTiles));
    this.anchors = new Uint8Array(Math.max(0, widthTiles * heightTiles));
  }

  private index(xTiles: number, yTiles: number): number {
    if (xTiles < 0 || yTiles < 0 || xTiles >= this.widthTiles || yTiles >= this.heightTiles) return -1;
    return yTiles * this.widthTiles + xTiles;
  }

  ownerAt(xTiles: number, yTiles: number): ContentKind | null {
    const index = this.index(xTiles, yTiles);
    const code = index < 0 ? 0 : (this.owners[index] ?? 0);
    if (code === 0) return null;
    return (Object.keys(KIND_CODES) as ContentKind[]).find((kind) => KIND_CODES[kind] === code) ?? null;
  }

  /** 方块与已占格冲突：异类占用一律冲突；同类占用仅在 allowSameKind=false 或锚点重复时冲突。 */
  conflicts(center: TilePoint, radiusTiles: number, kind: ContentKind, allowSameKind: boolean): boolean {
    const own = KIND_CODES[kind];
    const anchorIndex = this.index(center.xTiles, center.yTiles);
    if (anchorIndex >= 0 && this.anchors[anchorIndex] === 1) return true;
    for (let dy = -radiusTiles; dy <= radiusTiles; dy += 1) {
      for (let dx = -radiusTiles; dx <= radiusTiles; dx += 1) {
        const index = this.index(center.xTiles + dx, center.yTiles + dy);
        if (index < 0) continue;
        const owner = this.owners[index] ?? 0;
        if (owner === 0) continue;
        if (owner !== own || !allowSameKind) return true;
      }
    }
    return false;
  }

  /** 占用方块：已被别的内容占的格不改写（先到先得，冲突检查已在 conflicts 完成）。 */
  reserve(center: TilePoint, radiusTiles: number, kind: ContentKind): void {
    const anchorIndex = this.index(center.xTiles, center.yTiles);
    if (anchorIndex >= 0) this.anchors[anchorIndex] = 1;
    for (let dy = -radiusTiles; dy <= radiusTiles; dy += 1) {
      for (let dx = -radiusTiles; dx <= radiusTiles; dx += 1) {
        const index = this.index(center.xTiles + dx, center.yTiles + dy);
        if (index < 0 || (this.owners[index] ?? 0) !== 0) continue;
        this.owners[index] = KIND_CODES[kind];
      }
    }
  }
}

export function tileDistancePx(a: TilePoint, b: TilePoint, tileSize: number): number {
  return Math.hypot(a.xTiles - b.xTiles, a.yTiles - b.yTiles) * tileSize;
}

function reachable(query: PlacementQuery, xTiles: number, yTiles: number): boolean {
  const { grid, mask } = query;
  if (mask.length !== grid.widthTiles * grid.heightTiles) return false;
  if (xTiles < 0 || yTiles < 0 || xTiles >= grid.widthTiles || yTiles >= grid.heightTiles) return false;
  return mask[yTiles * grid.widthTiles + xTiles] === 1;
}

function standable(query: PlacementQuery, xTiles: number, yTiles: number, requireFloor: boolean): boolean {
  if (!query.grid.isWalkable(xTiles, yTiles) || !reachable(query, xTiles, yTiles)) return false;
  return !requireFloor || query.grid.cellAt(xTiles, yTiles) === CELL_FLOOR;
}

/** 体型方块内全部格可站立（可行走＋可达，requireFloor 时为地面）。 */
export function footprintFits(
  query: PlacementQuery,
  center: TilePoint,
  radiusTiles: number,
  requireFloor: boolean,
): boolean {
  for (let dy = -radiusTiles; dy <= radiusTiles; dy += 1) {
    for (let dx = -radiusTiles; dx <= radiusTiles; dx += 1) {
      if (!standable(query, center.xTiles + dx, center.yTiles + dy, requireFloor)) return false;
    }
  }
  return true;
}

/** 单格是否满足某条落位规则（体型、可达、出生安全距离、跨类型占用）。 */
export function canPlace(
  query: PlacementQuery,
  occupancy: ContentOccupancy,
  cell: TilePoint,
  rule: PlacementRule,
): boolean {
  if (!standable(query, cell.xTiles, cell.yTiles, rule.requireFloor)) return false;
  if (rule.footprintWalkable && !footprintFits(query, cell, rule.footprintTiles, rule.requireFloor)) return false;
  if (rule.minSpawnDistancePx > 0 && tileDistancePx(cell, query.spawn, query.tileSize) < rule.minSpawnDistancePx) {
    return false;
  }
  return !occupancy.conflicts(cell, rule.footprintTiles, rule.kind, rule.allowSameKindOverlap);
}

export function place(occupancy: ContentOccupancy, cell: TilePoint, rule: PlacementRule): TilePoint {
  occupancy.reserve(cell, rule.footprintTiles, rule.kind);
  return cell;
}

/**
 * rect 内离 target 最近（欧氏，同距按 y、x 升序）且满足规则的格；没有则返回 null。
 * 用于 Boss 落点、出口（设计 §13#8）与支路末端的桃金落点，结果与随机流无关。
 */
export function nearestPlaceable(
  query: PlacementQuery,
  occupancy: ContentOccupancy,
  rect: TileRect,
  target: TilePoint,
  rule: PlacementRule,
): TilePoint | null {
  let best: TilePoint | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let y = rect.yTiles; y < rect.yTiles + rect.heightTiles; y += 1) {
    for (let x = rect.xTiles; x < rect.xTiles + rect.widthTiles; x += 1) {
      const cell = { xTiles: x, yTiles: y };
      const distance = Math.hypot(x - target.xTiles, y - target.yTiles);
      if (distance >= bestDistance) continue;
      if (!canPlace(query, occupancy, cell, rule)) continue;
      best = cell;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * 在 rect 里按随机顺序挑 count 个满足规则的格并逐个占用（先挑的先占，后挑的据此避让）。
 * 随机不足额时按扫描顺序补齐；整块 rect 都放不下时返回不足额结果，由调用方决定是否把差额挪到别处。
 */
export function pickPlaceableCells(
  query: PlacementQuery,
  occupancy: ContentOccupancy,
  rect: TileRect,
  count: number,
  rule: PlacementRule,
  rng: SeededRng,
  filter: (cell: TilePoint) => boolean = () => true,
): TilePoint[] {
  if (count <= 0) return [];
  const pool: TilePoint[] = [];
  for (let y = rect.yTiles; y < rect.yTiles + rect.heightTiles; y += 1) {
    for (let x = rect.xTiles; x < rect.xTiles + rect.widthTiles; x += 1) {
      const cell = { xTiles: x, yTiles: y };
      if (!filter(cell) || !canPlace(query, occupancy, cell, rule)) continue;
      pool.push(cell);
    }
  }
  const picked: TilePoint[] = [];
  const tried = new Set<number>();
  let guard = 0;
  while (picked.length < count && tried.size < pool.length && guard < count * 40 + 40) {
    guard += 1;
    const index = rng.intBelow(pool.length);
    if (tried.has(index)) continue;
    tried.add(index);
    const cell = pool[index];
    if (!cell || !canPlace(query, occupancy, cell, rule)) continue;
    picked.push(place(occupancy, cell, rule));
  }
  for (let index = 0; index < pool.length && picked.length < count; index += 1) {
    if (tried.has(index)) continue;
    const cell = pool[index];
    if (!cell || !canPlace(query, occupancy, cell, rule)) continue;
    picked.push(place(occupancy, cell, rule));
  }
  return picked;
}

export interface WeightedObject {
  readonly objectId: string;
  readonly weight: number;
}

/** 按权重确定性抽取；权重非正的条目不会被抽到，空池返回 null。 */
export function pickWeightedObject(pool: readonly WeightedObject[], rng: SeededRng): string | null {
  const valid = pool.filter((entry) => Number.isFinite(entry.weight) && entry.weight > 0);
  const total = valid.reduce((sum, entry) => sum + entry.weight, 0);
  if (total <= 0) return null;
  let roll = rng.next() * total;
  for (const entry of valid) {
    roll -= entry.weight;
    if (roll < 0) return entry.objectId;
  }
  return valid[valid.length - 1]?.objectId ?? null;
}
