/**
 * 缩放与时间轴骨架。这两件事是渲染/结算的地基，出错方式是"看起来在跑但数值不对"，
 * 所以放在纯逻辑层钉住，不依赖 Phaser 实例。
 */
import { describe, expect, it } from 'vitest';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  TILE_SIZE,
  integerZoomFor,
  displayZoomFor,
  cameraBoundsFor,
  tileIndexOf,
} from '../src/game/scaling';
import { MAX_DELTA_MS, RunState } from '../src/game/RunState';

describe('逻辑分辨率', () => {
  it('1024x576 与 16px 网格', () => {
    expect(LOGICAL_WIDTH).toBe(1024);
    expect(LOGICAL_HEIGHT).toBe(576);
    expect(TILE_SIZE).toBe(16);
    expect(LOGICAL_WIDTH % TILE_SIZE).toBe(0);
    expect(LOGICAL_HEIGHT % TILE_SIZE).toBe(0);
  });
});

describe('integerZoomFor', () => {
  it('取能完整放进视口的最大整数倍', () => {
    expect(integerZoomFor(1024, 576)).toBe(1);
    expect(integerZoomFor(2048, 1152)).toBe(2);
    expect(integerZoomFor(3072, 1152)).toBe(2); // 高度只够 2 倍
    expect(integerZoomFor(2047, 4000)).toBe(1);
  });

  it('视口小于逻辑尺寸时仍是 1，不缩到不足一屏', () => {
    expect(integerZoomFor(800, 400)).toBe(1);
    expect(integerZoomFor(0, 0)).toBe(1);
  });

  it('非有限值兜底为 1', () => {
    expect(integerZoomFor(Number.NaN, 576)).toBe(1);
    expect(integerZoomFor(1024, Number.POSITIVE_INFINITY)).toBe(1);
  });
});

describe('displayZoomFor', () => {
  it('视口达到逻辑尺寸时用整数倍', () => {
    expect(displayZoomFor(1024, 576)).toEqual({ zoom: 1, integer: true });
    expect(displayZoomFor(2048, 1152)).toEqual({ zoom: 2, integer: true });
    expect(displayZoomFor(3000, 1000)).toEqual({ zoom: 1, integer: true });
    expect(displayZoomFor(1366, 768)).toEqual({ zoom: 1, integer: true });
  });

  it('装不下 1024×576 时退回分数缩放（FIT 兜底语义）', () => {
    const result = displayZoomFor(800, 400);
    expect(result.integer).toBe(false);
    expect(result.zoom).toBeCloseTo(400 / 576);
  });

  it('0/负值/非有限值一律回退到正数 1', () => {
    for (const [w, h] of [
      [0, 0],
      [-100, -100],
      [Number.NaN, 576],
      [1024, Number.POSITIVE_INFINITY],
      [Number.NEGATIVE_INFINITY, 576],
    ] as const) {
      const result = displayZoomFor(w, h);
      expect(result).toEqual({ zoom: 1, integer: true });
      expect(result.zoom).toBeGreaterThan(0);
    }
  });
});

describe('世界尺寸与栅格索引', () => {
  it('格数 → 逻辑像素', () => {
    expect(cameraBoundsFor(64, 36)).toEqual({ width: 1024, height: 576 });
    expect(cameraBoundsFor(128, 72)).toEqual({ width: 2048, height: 1152 });
  });

  it('逻辑像素向下取整落格，负坐标也落在正确的格', () => {
    expect(tileIndexOf(0)).toBe(0);
    expect(tileIndexOf(15)).toBe(0);
    expect(tileIndexOf(16)).toBe(1);
    expect(tileIndexOf(17.5)).toBe(1);
    expect(tileIndexOf(-1)).toBe(-1);
    expect(tileIndexOf(-16)).toBe(-1);
    expect(tileIndexOf(-17)).toBe(-2);
  });
});

describe('RunState 时间轴', () => {
  it('正常帧原样累计', () => {
    const run = new RunState();
    expect(run.advance(16.7)).toBeCloseTo(16.7);
    expect(run.advance(16.7)).toBeCloseTo(16.7);
    expect(run.elapsedMs).toBeCloseTo(33.4);
  });

  it('超大 delta 钳到上限，切回前台不补算伤害', () => {
    const run = new RunState();
    expect(run.advance(5000)).toBe(MAX_DELTA_MS);
    expect(run.elapsedMs).toBe(MAX_DELTA_MS);
  });

  it('负 delta 钳到 0', () => {
    const run = new RunState();
    expect(run.advance(-100)).toBe(0);
    expect(run.elapsedMs).toBe(0);
  });

  it('隐藏期间不推进，恢复后只从下一帧开始累计', () => {
    const run = new RunState();
    run.advance(32);
    run.markHidden();
    expect(run.isHidden).toBe(true);
    expect(run.advance(4000)).toBe(0);
    expect(run.elapsedMs).toBe(32);
    run.markVisible();
    expect(run.advance(16)).toBe(16);
    expect(run.elapsedMs).toBe(48);
  });

  it('reset 归零并解除隐藏', () => {
    const run = new RunState();
    run.markHidden();
    run.reset();
    expect(run.isHidden).toBe(false);
    expect(run.elapsedMs).toBe(0);
  });

  it('上限 100ms 即 10fps 下限，低于它按真实帧推进', () => {
    expect(MAX_DELTA_MS).toBe(100);
    const run = new RunState();
    expect(run.advance(99)).toBe(99);
    expect(run.advance(101)).toBe(100);
  });
});
