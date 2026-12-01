import { describe, expect, it } from 'vitest';
import {
  buildWaterData,
  isDeepWaterTerrain,
  isWaterTerrain,
  RippleQueue,
  stepIceLevels,
  WATER_CONFIG,
  waterDebugViewOf,
  WaterWakeTracker,
} from '../src/game/water/waterSurface';

const MAP = [
  '..........',
  '.~~~~~~~..',
  '.~~~~~~~..',
  '.~~~##~~..',
  '.~~~~~~~..',
  '..........',
];
const terrainAt = (x: number, y: number): string | null => {
  const ch = MAP[y]?.[x];
  if (ch === '~') return 'shallow_water';
  if (ch === '#') return 'deep_water';
  return 'floor';
};

describe('1.2 水面：格子数据', () => {
  it('识别浅水/深水', () => {
    expect(isWaterTerrain('shallow_water')).toBe(true);
    expect(isWaterTerrain('terrain_cave_water')).toBe(true);
    expect(isWaterTerrain('floor')).toBe(false);
    expect(isWaterTerrain(null)).toBe(false);
    expect(isDeepWaterTerrain('deep_water')).toBe(true);
    expect(isDeepWaterTerrain('shallow_water')).toBe(false);
  });

  it('离岸距离（4 邻域 BFS）与深度编码：岸边最浅、越往里越深、深水格最深', () => {
    const data = buildWaterData(10, 6, terrainAt);
    const at = (x: number, y: number): number => y * 10 + x;
    expect(data.waterCount).toBe(28);
    expect(data.water[at(0, 0)]).toBe(0);
    expect(data.shoreDistance[at(1, 1)]).toBe(1);
    expect(data.shoreDistance[at(3, 2)]).toBe(2);
    expect(data.depth[at(1, 1)]).toBe(0);
    expect(data.depth[at(3, 2)]!).toBeGreaterThan(data.depth[at(1, 1)]!);
    expect(data.depth[at(4, 3)]).toBe(255);
    expect(data.depth[at(3, 2)]!).toBeLessThanOrEqual(Math.round(WATER_CONFIG.shallowMaxDepth * 255));
  });

  it('贴地图边界的水按岸处理（不会因为边界外没有格子就判成最深）', () => {
    const data = buildWaterData(3, 1, () => 'shallow_water');
    expect(Array.from(data.shoreDistance)).toEqual([1, 1, 1]);
  });
});

describe('1.2 水面：涟漪与冰', () => {
  it('涟漪队列：满了挤掉最老的、按世界时间老化、暂停（时间不走）时不变', () => {
    const queue = new RippleQueue(2);
    queue.add({ x: 1, y: 1, startMs: 0, strength: 1 });
    queue.add({ x: 2, y: 2, startMs: 100, strength: 0.5 });
    queue.add({ x: 3, y: 3, startMs: 200, strength: 0.8 });
    expect(queue.size).toBe(2);
    const uniform = queue.toUniform(700);
    const expected = [2, 2, 0.6, 0.5, 3, 3, 0.5, 0.8];
    expected.forEach((value, index) => expect(uniform[index]).toBeCloseTo(value, 5));
    queue.prune(700);
    expect(queue.size).toBe(2);
    queue.prune(100 + WATER_CONFIG.rippleLifeSec * 1000 + 1);
    expect(queue.size).toBe(1);
  });

  it('起涟漪：落水、在水里移动（节流）、在水面上空消失；在岸上不起', () => {
    const tracker = new WaterWakeTracker();
    const isWater = (x: number): boolean => x >= 100;
    const tile = (x: number): number => Math.floor(x / 16);
    expect(tracker.update([{ id: 'ball', x: 120, y: 0, airborne: true, moving: true }], 0, isWater, tile)).toEqual([]);
    const splash = tracker.update([{ id: 'ball', x: 130, y: 0, airborne: false, moving: true }], 16, isWater, tile);
    expect(splash).toHaveLength(1);
    expect(splash[0]!.strength).toBe(WATER_CONFIG.splashStrength);
    // 刚落水后 100ms 内在同一格移动不再起
    expect(tracker.update([{ id: 'ball', x: 131, y: 0, airborne: false, moving: true }], 100, isWater, tile)).toEqual([]);
    // 过了间隔再起一次
    expect(tracker.update([{ id: 'ball', x: 140, y: 0, airborne: false, moving: true }], 16 + WATER_CONFIG.wakeIntervalMs, isWater, tile)).toHaveLength(1);
    // 岸上走不起
    expect(tracker.update([{ id: 'p', x: 10, y: 0, airborne: false, moving: true }], 0, isWater, tile)).toEqual([]);
    expect(tracker.update([{ id: 'p', x: 40, y: 0, airborne: false, moving: true }], 1000, isWater, tile)).toEqual([]);
    // 瓶子在水面上空消失（碎在水上）
    tracker.update([{ id: 'bottle', x: 150, y: 0, airborne: true, moving: true }], 2000, isWater, tile);
    const gone = tracker.update([], 2016, isWater, tile);
    expect(gone.some((r) => r.strength === WATER_CONFIG.shatterStrength)).toBe(true);
  });

  it('冰层渐变：冻结 freezeMs 内到 1、解冻 thawMs 内回 0，到位后不再报告变化', () => {
    const levels = new Float32Array(2);
    const targets = new Uint8Array([1, 0]);
    expect(stepIceLevels(levels, targets, WATER_CONFIG.freezeMs / 2)).toEqual([0]);
    expect(levels[0]).toBeCloseTo(0.5);
    stepIceLevels(levels, targets, WATER_CONFIG.freezeMs);
    expect(levels[0]).toBe(1);
    expect(stepIceLevels(levels, targets, 16)).toEqual([]);
    targets[0] = 0;
    stepIceLevels(levels, targets, WATER_CONFIG.thawMs / 2);
    expect(levels[0]).toBeCloseTo(0.5);
    expect(stepIceLevels(levels, targets, 0)).toEqual([]); // 暂停：不推进
  });

  it('调试视图只在 ?debug=1 时生效', () => {
    expect(waterDebugViewOf('?debug=1&water=depth')).toBe('depth');
    expect(waterDebugViewOf('?debug=1&water=mask')).toBe('mask');
    expect(waterDebugViewOf('?water=depth')).toBe('none');
    expect(waterDebugViewOf('?debug=1')).toBe('none');
  });
});
