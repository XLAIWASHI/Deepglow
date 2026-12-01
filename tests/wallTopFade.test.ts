import { describe, expect, it } from 'vitest';
import { LIGHT_GLOW_DEPTH, LIGHT_MAP_DEPTH, WALL_OCCLUSION_OUTLINE_DEPTH, WALL_RIM_DEPTH, WALL_TOP_V2_DEPTH } from '../src/game/depths';
import {
  canvasChunkAlpha,
  circleTouchesRect,
  footCovered,
  holeMaskAlpha,
  stepFade,
  WALL_TOP_FADE,
  wallTopAlphaAt,
} from '../src/game/occlusion/wallTopFade';

describe('墙顶挡人（1.2 打磨 c）：局部淡出', () => {
  it('完全淡出时圆心处墙顶约 35% 不透明，半径 24–32px 外恢复不透明，中间单调平滑', () => {
    expect(WALL_TOP_FADE.outerRadiusPx).toBeGreaterThanOrEqual(24);
    expect(WALL_TOP_FADE.outerRadiusPx).toBeLessThanOrEqual(32);
    expect(wallTopAlphaAt(0, 1)).toBeCloseTo(WALL_TOP_FADE.minAlpha, 6);
    expect(WALL_TOP_FADE.minAlpha).toBeCloseTo(0.35, 6);
    expect(wallTopAlphaAt(WALL_TOP_FADE.outerRadiusPx, 1)).toBe(1);
    expect(wallTopAlphaAt(WALL_TOP_FADE.outerRadiusPx + 10, 1)).toBe(1);
    let previous = 0;
    for (let d = 0; d <= WALL_TOP_FADE.outerRadiusPx; d += 1) {
      const alpha = wallTopAlphaAt(d, 1);
      expect(alpha).toBeGreaterThanOrEqual(previous - 1e-9);
      // 相邻 1px 的变化不超过 0.1：不是硬边。
      if (d > 0) expect(alpha - previous).toBeLessThan(0.1);
      previous = alpha;
    }
    expect(holeMaskAlpha(0)).toBeCloseTo(1 - WALL_TOP_FADE.minAlpha, 6);
  });

  it('强度 0 时墙顶完全不透明；淡入/淡出按时长渐变，不会一帧跳变', () => {
    expect(wallTopAlphaAt(0, 0)).toBe(1);
    let strength = 0;
    strength = stepFade(strength, 1, 16);
    expect(strength).toBeGreaterThan(0);
    expect(strength).toBeLessThan(0.2);
    for (let i = 0; i < 40; i += 1) strength = stepFade(strength, 1, 16);
    expect(strength).toBe(1);
    strength = stepFade(strength, 0, 16);
    expect(strength).toBeGreaterThan(0.9);
    expect(stepFade(0.5, 1, 0)).toBe(0.5);
    expect(stepFade(0.5, 1, Number.NaN)).toBe(0.5);
  });

  it('Canvas 降级：整块 alpha 在强度 1 时等于 minAlpha，强度 0 时为 1', () => {
    expect(canvasChunkAlpha(1)).toBeCloseTo(WALL_TOP_FADE.minAlpha, 6);
    expect(canvasChunkAlpha(0)).toBe(1);
  });

  it('脚点判定：脚点或左右探针所在格被墙顶盖住才算；圆与分块矩形相交判定', () => {
    const covered = (x: number, y: number) => x === 3 && y === 2;
    expect(footCovered(covered, 3 * 16 + 8, 2 * 16 + 10, 16)).toBe(true);
    expect(footCovered(covered, 4 * 16 + 2, 2 * 16 + 10, 16)).toBe(true);
    expect(footCovered(covered, 4 * 16 + 8, 2 * 16 + 10, 16)).toBe(false);
    expect(footCovered(covered, 4 * 16 + 2, 2 * 16 + 10, 16, 0)).toBe(false);
    expect(footCovered(covered, 3 * 16 + 8, 3 * 16 + 1, 16)).toBe(false);
    const rect = { x: 0, y: 0, width: 100, height: 100 };
    expect(circleTouchesRect(50, 50, 10, rect)).toBe(true);
    expect(circleTouchesRect(120, 50, 25, rect)).toBe(true);
    expect(circleTouchesRect(140, 50, 30, rect)).toBe(false);
  });

  it('描边剪影在墙顶与光照层之上（不被压暗）、墙顶亮边与光晕之下', () => {
    expect(WALL_OCCLUSION_OUTLINE_DEPTH).toBeGreaterThan(WALL_TOP_V2_DEPTH);
    expect(WALL_OCCLUSION_OUTLINE_DEPTH).toBeGreaterThan(LIGHT_MAP_DEPTH);
    expect(WALL_OCCLUSION_OUTLINE_DEPTH).toBeLessThan(WALL_RIM_DEPTH);
    expect(WALL_OCCLUSION_OUTLINE_DEPTH).toBeLessThan(LIGHT_GLOW_DEPTH);
  });
});
