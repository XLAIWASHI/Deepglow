import { describe, expect, it } from 'vitest';
import {
  SHORE_DIRECTION_BITS as B,
  shoreFrameForMask,
  shoreMaskFor,
} from '../src/systems/map/shoreFrame';

describe('shoreFrame', () => {
  it('四个正方向按对应轮廓取帧', () => {
    expect(shoreFrameForMask(B.n)).toBe(1);
    expect(shoreFrameForMask(B.e)).toBe(5);
    expect(shoreFrameForMask(B.s)).toBe(7);
    expect(shoreFrameForMask(B.w)).toBe(3);
  });

  it('四个外角按对应九宫格角帧取帧', () => {
    expect(shoreFrameForMask(B.n | B.w | B.nw)).toBe(0);
    expect(shoreFrameForMask(B.n | B.e | B.ne)).toBe(2);
    expect(shoreFrameForMask(B.s | B.w | B.sw)).toBe(6);
    expect(shoreFrameForMask(B.s | B.e | B.se)).toBe(8);
  });

  it('没有水或只有对角水时不虚构方向边框', () => {
    expect(shoreFrameForMask(0)).toBe(4);
    expect(shoreFrameForMask(B.nw)).toBe(4);
    expect(shoreFrameForMask(B.ne)).toBe(4);
    expect(shoreFrameForMask(B.sw)).toBe(4);
    expect(shoreFrameForMask(B.se)).toBe(4);
  });

  it('多方向水域选择覆盖最多真实邻水的受支持轮廓', () => {
    expect(shoreFrameForMask(B.n | B.ne | B.nw)).toBe(1);
    expect(shoreFrameForMask(B.n | B.e | B.ne)).toBe(2);
    expect(shoreFrameForMask(B.n | B.s | B.e | B.w | B.ne | B.se | B.sw | B.nw)).toBe(0);
  });

  it('邻接布尔值汇总为稳定 mask', () => {
    expect(shoreMaskFor({ n: true, se: true, w: false })).toBe(B.n | B.se);
    expect(shoreMaskFor({})).toBe(0);
  });
});
