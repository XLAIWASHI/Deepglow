import { describe, expect, it } from 'vitest';
import { OilFireField } from '../src/systems/interaction/oilFire';
import type { OilAmountSource } from '../src/systems/interaction/oilFire';

/** 简单的内存油量表，实现 OilAmountSource，方便纯逻辑单测（不依赖 SurfaceGrid/TerrainGrid）。 */
class FakeOil implements OilAmountSource {
  private readonly amounts = new Map<string, number>();
  constructor(seed: Array<[number, number, number]>) {
    for (const [x, y, amount] of seed) this.amounts.set(`${x},${y}`, amount);
  }
  oilAmountAt(x: number, y: number): number {
    return this.amounts.get(`${x},${y}`) ?? 0;
  }
  consumeOilAt(x: number, y: number, amount: number): number {
    const key = `${x},${y}`;
    const current = this.amounts.get(key) ?? 0;
    const take = Math.min(current, amount);
    const next = current - take;
    if (next <= 1e-9) this.amounts.delete(key);
    else this.amounts.set(key, next);
    return take;
  }
}

const CONFIG = {
  spreadDelayMs: 100,
  burnOilPerSecond: 10,
  cellHazardRadiusPx: 10,
  maxBurningCells: 4,
  seedOilPerTile: 60,
  seepIntervalMs: 20_000,
  seepAmountPerTile: 30,
  seepMaxTotal: 600,
};

describe('OilFireField', () => {
  it('ignite 需要该格有油，且不会对已燃格重复分配事件链', () => {
    const field = new OilFireField(CONFIG, 16);
    const oil = new FakeOil([[1, 1, 60]]);
    const id = field.ignite(oil, 1, 1, 0);
    expect(id).not.toBeNull();
    expect(field.isBurning(1, 1)).toBe(true);
    expect(field.ignite(oil, 1, 1, 10)).toBeNull();
    expect(field.ignite(oil, 2, 2, 10)).toBeNull(); // 无油
  });

  it('只会把火传给相邻有油的格，蔓延延迟生效', () => {
    const field = new OilFireField(CONFIG, 16);
    const oil = new FakeOil([
      [1, 1, 100],
      [2, 1, 100],
      [5, 5, 100], // 不相邻，不应被点燃
    ]);
    field.ignite(oil, 1, 1, 0);
    // 延迟未到：不蔓延
    let result = field.tick(oil, 50, 50);
    expect(result.ignited).toHaveLength(0);
    expect(field.isBurning(2, 1)).toBe(false);
    // 延迟已到：蔓延到相邻有油格
    result = field.tick(oil, 150, 100);
    expect(result.ignited.some((cell) => cell.x === 2 && cell.y === 1)).toBe(true);
    expect(field.isBurning(5, 5)).toBe(false);
  });

  it('消耗与油量守恒：不复制油，消耗量不超过该格剩余量', () => {
    const field = new OilFireField(CONFIG, 16);
    const oil = new FakeOil([[1, 1, 5]]);
    field.ignite(oil, 1, 1, 0);
    // burnOilPerSecond=10，1 秒消耗 10，但该格只有 5，应该只扣到 0 并熄灭，不出现负数。
    const result = field.tick(oil, 1000, 1000);
    expect(oil.oilAmountAt(1, 1)).toBe(0);
    expect(result.extinguished.some((cell) => cell.x === 1 && cell.y === 1)).toBe(true);
    expect(field.isBurning(1, 1)).toBe(false);
  });

  it('同时着火格数量有上限（maxBurningCells）', () => {
    const field = new OilFireField(CONFIG, 16);
    const oil = new FakeOil([
      [0, 0, 1000],
      [1, 0, 1000],
      [2, 0, 1000],
      [3, 0, 1000],
      [4, 0, 1000],
      [5, 0, 1000],
    ]);
    field.ignite(oil, 0, 0, 0);
    let now = 0;
    for (let i = 0; i < 10; i += 1) {
      now += 150;
      field.tick(oil, now, 150);
    }
    expect(field.burningCount).toBeLessThanOrEqual(CONFIG.maxBurningCells);
  });

  it('湿地等 burnScale<1 的格烧得更慢（M10 衔接点）', () => {
    const fieldWet = new OilFireField(CONFIG, 16);
    const oilWet = new FakeOil([[1, 1, 100]]);
    fieldWet.ignite(oilWet, 1, 1, 0);
    fieldWet.tick(oilWet, 1000, 1000, () => 0.5);
    expect(oilWet.oilAmountAt(1, 1)).toBeCloseTo(95, 5); // 10*0.5*1s = 5 消耗

    const fieldDry = new OilFireField(CONFIG, 16);
    const oilDry = new FakeOil([[1, 1, 100]]);
    fieldDry.ignite(oilDry, 1, 1, 0);
    fieldDry.tick(oilDry, 1000, 1000, () => 1);
    expect(oilDry.oilAmountAt(1, 1)).toBeCloseTo(90, 5); // 10*1*1s = 10 消耗
  });

  it('水域等 canBurnAt=false 的格立即熄灭，不消耗油也不生成危险区', () => {
    const field = new OilFireField(CONFIG, 16);
    const oil = new FakeOil([[1, 1, 100]]);
    field.ignite(oil, 1, 1, 0);
    const result = field.tick(oil, 100, 100, () => 1, () => false);
    expect(result.extinguished).toContainEqual({ x: 1, y: 1 });
    expect(field.isBurning(1, 1)).toBe(false);
    expect(field.hazardZones()).toHaveLength(0);
    expect(oil.oilAmountAt(1, 1)).toBe(100);
  });

  it('火势不会蔓延到 canBurnAt=false 的邻格', () => {
    const field = new OilFireField(CONFIG, 16);
    const oil = new FakeOil([
      [1, 1, 100],
      [2, 1, 100],
    ]);
    field.ignite(oil, 1, 1, 0);
    field.tick(oil, 150, 150, () => 1, (x) => x !== 2);
    expect(field.isBurning(1, 1)).toBe(true);
    expect(field.isBurning(2, 1)).toBe(false);
  });

  it('hazardZones 输出世界像素坐标（格中心），供现有 FireHazardGate 复用', () => {
    const field = new OilFireField(CONFIG, 16);
    const oil = new FakeOil([[2, 3, 60]]);
    field.ignite(oil, 2, 3, 0);
    const zones = field.hazardZones();
    expect(zones).toHaveLength(1);
    expect(zones[0]).toMatchObject({ x: 2 * 16 + 8, y: 3 * 16 + 8, radiusPx: CONFIG.cellHazardRadiusPx });
  });
});
