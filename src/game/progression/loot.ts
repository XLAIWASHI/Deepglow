import { mixSeeds, SeededRng } from '../../systems/map/seededRandom';
import { DROP_CONFIG, type DropSource } from './economyConfig';

/** 纯逻辑：普通道具随机掉落（I14）。不依赖 Phaser；随机只来自本局种子派生的确定性流。 */

export interface TileCoord {
  readonly xTiles: number;
  readonly yTiles: number;
}

export interface DropTable {
  readonly sources: Readonly<Record<DropSource, { readonly chance: number }>>;
  readonly weights: Readonly<Record<string, number>>;
}

/** 按权重抽取；`roll` ∈ [0,1)。权重表按键名排序后累加，和对象键插入顺序无关。 */
export function pickWeighted(weights: Readonly<Record<string, number>>, roll: number): string | null {
  const entries = Object.entries(weights)
    .filter(([, weight]) => Number.isFinite(weight) && weight > 0)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  if (total <= 0) return null;
  let remaining = Math.max(0, Math.min(roll, 1 - Number.EPSILON)) * total;
  for (const [id, weight] of entries) {
    remaining -= weight;
    if (remaining < 0) return id;
  }
  return entries[entries.length - 1]?.[0] ?? null;
}

/** 一次掉落判定固定消耗两次随机（概率＋抽取），让后续事件的随机序列不受本次是否掉落影响。 */
export function rollDrop(
  rng: { next(): number },
  source: DropSource,
  table: DropTable = DROP_CONFIG,
): string | null {
  const chanceRoll = rng.next();
  const pickRoll = rng.next();
  const chance = table.sources[source]?.chance ?? 0;
  if (!(chanceRoll < chance)) return null;
  return pickWeighted(table.weights, pickRoll);
}

/** 本局掉落随机流：同地图种子、同事件顺序得到同样的掉落。 */
export class LootRoller {
  private readonly rng: SeededRng;
  private rolls = 0;

  constructor(mapSeed: number, salt: number = DROP_CONFIG.seedSalt) {
    this.rng = new SeededRng(mixSeeds(mapSeed, salt));
  }

  get rollCount(): number {
    return this.rolls;
  }

  roll(source: DropSource, table: DropTable = DROP_CONFIG): string | null {
    this.rolls += 1;
    return rollDrop(this.rng, source, table);
  }
}

export function tileKey(point: TileCoord): string {
  return `${point.xTiles},${point.yTiles}`;
}

/**
 * 掉落落点：从事件格开始按切比雪夫环向外找第一个「可容纳物品」且未被其它掉落占用的格；
 * 同环内按欧氏距离、再按 y、x 稳定排序。都不满足时返回 null（调用方不生成掉落，而不是塞进墙里）。
 * 掉落物没有碰撞体，只做 overlap/E 拾取，因此不会堵路。
 */
export function pickDropTile(
  origin: TileCoord,
  isOpen: (xTiles: number, yTiles: number) => boolean,
  occupied: ReadonlySet<string>,
  maxRadiusTiles: number = DROP_CONFIG.searchRadiusTiles,
): TileCoord | null {
  const radius = Math.max(0, Math.floor(maxRadiusTiles));
  for (let ring = 0; ring <= radius; ring += 1) {
    const cells: TileCoord[] = [];
    for (let dy = -ring; dy <= ring; dy += 1) {
      for (let dx = -ring; dx <= ring; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        cells.push({ xTiles: origin.xTiles + dx, yTiles: origin.yTiles + dy });
      }
    }
    cells.sort((a, b) => {
      const da = (a.xTiles - origin.xTiles) ** 2 + (a.yTiles - origin.yTiles) ** 2;
      const db = (b.xTiles - origin.xTiles) ** 2 + (b.yTiles - origin.yTiles) ** 2;
      return da - db || a.yTiles - b.yTiles || a.xTiles - b.xTiles;
    });
    for (const cell of cells) {
      if (occupied.has(tileKey(cell))) continue;
      if (isOpen(cell.xTiles, cell.yTiles)) return cell;
    }
  }
  return null;
}
