/**
 * 地图生成用的确定性随机：同一 seed 必须得到完全相同的序列（设计大纲 §3.3 可记录种子）。
 * 只服务纯逻辑生成器，不读取 Math.random，也不依赖 Phaser。
 */

const GOLDEN_GAMMA = 0x9e3779b9;

function hashUint32(value: number): number {
  let x = value >>> 0;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return (x ^ (x >>> 14)) >>> 0;
}

/** 把任意整数（含负数、浮点）稳定折叠成 uint32。 */
export function normalizeSeed(seed: number): number {
  if (!Number.isFinite(seed)) return hashUint32(0);
  const truncated = Math.trunc(seed);
  return hashUint32(truncated < 0 ? -truncated : truncated) ^ GOLDEN_GAMMA;
}

/** 用于派生「同一局内不同用途」的子种子，例如 attempt 编号。 */
export function mixSeeds(...values: number[]): number {
  let accumulator = GOLDEN_GAMMA;
  for (const value of values) {
    accumulator = hashUint32((accumulator ^ normalizeSeed(value)) + 0x165667b1);
  }
  return accumulator >>> 0;
}

export class SeededRng {
  private state: number;

  constructor(seed: number) {
    this.state = normalizeSeed(seed) || 1;
  }

  /** mulberry32：32 位状态、单次乘法混淆，跨平台结果一致。 */
  nextUint32(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  next(): number {
    return this.nextUint32() / 4294967296;
  }

  /** [0, maxExclusive)；非法上界直接返回 0，调用方不需要再防御。 */
  intBelow(maxExclusive: number): number {
    if (!Number.isFinite(maxExclusive) || maxExclusive <= 0) return 0;
    return Math.floor(this.next() * maxExclusive);
  }

  /** [minInclusive, maxInclusive]，允许 min === max。 */
  rangeInclusive(minInclusive: number, maxInclusive: number): number {
    if (maxInclusive <= minInclusive) return minInclusive;
    return minInclusive + this.intBelow(maxInclusive - minInclusive + 1);
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  /** 确定性选取，不修改源数组。 */
  pick<T>(items: readonly T[]): T | null {
    if (items.length === 0) return null;
    const index = this.intBelow(items.length);
    return items[index] ?? null;
  }
}
