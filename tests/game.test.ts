/**
 * 缩放与时间轴骨架。这两件事是渲染/结算的地基，出错方式是"看起来在跑但数值不对"，
 * 所以放在纯逻辑层钉住，不依赖 Phaser 实例。
 */
import { describe, expect, it } from 'vitest';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  TILE_SIZE,
  WORLD_CAMERA_ZOOM,
  integerZoomFor,
  displayZoomFor,
  cameraBoundsFor,
  tileIndexOf,
} from '../src/game/scaling';
import { MAX_DELTA_MS, RunState } from '../src/game/RunState';

describe('逻辑分辨率', () => {
  it('960x540（1.2 方案 C，用户 11-27 批准）与 16px 网格', () => {
    expect(LOGICAL_WIDTH).toBe(960);
    expect(LOGICAL_HEIGHT).toBe(540);
    expect(TILE_SIZE).toBe(16);
    // 16:9 下高度不能整格：只要求宽度整格，高度 540/16＝33.75 格。
    expect(LOGICAL_WIDTH % TILE_SIZE).toBe(0);
    expect(LOGICAL_WIDTH * 9).toBe(LOGICAL_HEIGHT * 16);
  });

  it('1920×1080 恰好是逻辑尺寸的整数 2 倍（方案 C 的前提）', () => {
    expect(1920 / LOGICAL_WIDTH).toBe(2);
    expect(1080 / LOGICAL_HEIGHT).toBe(2);
  });

  it('世界相机 2 倍下一屏 480×270 逻辑像素＝30×16.875 格（裁剪覆盖见 terrainChunks.test）', () => {
    const viewWidthPx = LOGICAL_WIDTH / WORLD_CAMERA_ZOOM;
    const viewHeightPx = LOGICAL_HEIGHT / WORLD_CAMERA_ZOOM;
    expect([viewWidthPx, viewHeightPx]).toEqual([480, 270]);
    expect(viewWidthPx / TILE_SIZE).toBe(30);
    expect(viewHeightPx / TILE_SIZE).toBeCloseTo(16.875);
  });
});

describe('integerZoomFor', () => {
  it('取能完整放进视口的最大整数倍', () => {
    expect(integerZoomFor(960, 540)).toBe(1);
    expect(integerZoomFor(1920, 1080)).toBe(2);
    expect(integerZoomFor(2880, 1080)).toBe(2); // 高度只够 2 倍
    expect(integerZoomFor(1919, 4000)).toBe(1);
  });

  it('视口小于逻辑尺寸时仍是 1，不缩到不足一屏', () => {
    expect(integerZoomFor(800, 400)).toBe(1);
    expect(integerZoomFor(0, 0)).toBe(1);
  });

  it('非有限值兜底为 1', () => {
    expect(integerZoomFor(Number.NaN, 540)).toBe(1);
    expect(integerZoomFor(960, Number.POSITIVE_INFINITY)).toBe(1);
  });
});

describe('displayZoomFor（1.2：16:9 铺满窗口，正好整数倍时用整数倍）', () => {
  it('正好整数倍：960×540→1、1920×1080→2、2880×1620→3', () => {
    expect(displayZoomFor(960, 540)).toEqual({ zoom: 1, integer: true });
    expect(displayZoomFor(1920, 1080)).toEqual({ zoom: 2, integer: true });
    expect(displayZoomFor(2880, 1620)).toEqual({ zoom: 3, integer: true });
  });

  it('其余窗口按较紧的方向铺满（小数倍），画布不超出窗口', () => {
    for (const [w, h] of [
      [2560, 1440],
      [1366, 768],
      [1280, 720],
      [1919, 1080],
      [1920, 969], // 1080p 浏览器去掉标签栏/地址栏后的常见可用高度
      [987, 639],
      [800, 400],
      [3000, 1000],
    ] as const) {
      const result = displayZoomFor(w, h);
      const expected = Math.min(w / LOGICAL_WIDTH, h / LOGICAL_HEIGHT);
      expect(result.zoom).toBeCloseTo(expected, 9);
      expect(result.zoom * LOGICAL_WIDTH).toBeLessThanOrEqual(w + 1e-6);
      expect(result.zoom * LOGICAL_HEIGHT).toBeLessThanOrEqual(h + 1e-6);
      // 至少一个方向贴满：铺满窗口而不是只占一部分。
      const fillsWidth = Math.abs(result.zoom * LOGICAL_WIDTH - w) < 1e-6;
      const fillsHeight = Math.abs(result.zoom * LOGICAL_HEIGHT - h) < 1e-6;
      expect(fillsWidth || fillsHeight).toBe(true);
    }
    expect(displayZoomFor(2560, 1440)).toEqual({ zoom: 2560 / 960, integer: false });
    expect(displayZoomFor(1919, 1080).integer).toBe(false);
  });

  it('16:9 以外的窗口：另一方向留黑边', () => {
    const wide = displayZoomFor(3000, 1080);
    expect(wide).toEqual({ zoom: 2, integer: true });
    expect(3000 - wide.zoom * LOGICAL_WIDTH).toBe(1080);
  });

  it('0/负值/非有限值一律回退到正数 1', () => {
    for (const [w, h] of [
      [0, 0],
      [-100, -100],
      [Number.NaN, 540],
      [960, Number.POSITIVE_INFINITY],
      [Number.NEGATIVE_INFINITY, 540],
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
