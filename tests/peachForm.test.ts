import { describe, expect, it } from 'vitest';
import {
  peachFormActive,
  peachRingRadiusPx,
  peachRingTouches,
} from '../src/game/progression/peachForm';

describe('黄桃形态 15s（2026-11-29 用户改定）', () => {
  it('到期判定用世界时间：起始帧有效，到期帧失效，非法时刻不算有效', () => {
    expect(peachFormActive(15_000, 0)).toBe(true);
    expect(peachFormActive(15_000, 14_999)).toBe(true);
    expect(peachFormActive(15_000, 15_000)).toBe(false);
    expect(peachFormActive(15_000, 15_001)).toBe(false);
    expect(peachFormActive(Number.NaN, 0)).toBe(false);
  });
});

describe('环形冲击几何', () => {
  it('半径按速度线性外扩并截断到最大值；负时间/非法值不产生半径', () => {
    expect(peachRingRadiusPx(0, 420, 176)).toBe(0);
    expect(peachRingRadiusPx(100, 420, 176)).toBeCloseTo(42, 5);
    expect(peachRingRadiusPx(500, 420, 176)).toBe(176);
    expect(peachRingRadiusPx(-10, 420, 176)).toBe(0);
    expect(peachRingRadiusPx(Number.NaN, 420, 176)).toBe(0);
  });

  it('环带命中覆盖上一帧到本帧的扩张区间，不命中环带内侧/外侧', () => {
    // 本帧从 100 扩到 110，band 5 → 命中 [95, 115]。
    expect(peachRingTouches(95, 100, 110, 5)).toBe(true);
    expect(peachRingTouches(105, 100, 110, 5)).toBe(true);
    expect(peachRingTouches(115, 100, 110, 5)).toBe(true);
    expect(peachRingTouches(94.9, 100, 110, 5)).toBe(false);
    expect(peachRingTouches(115.1, 100, 110, 5)).toBe(false);
    expect(peachRingTouches(0, 0, 0, 12)).toBe(true);
  });
});
