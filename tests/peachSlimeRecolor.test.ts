import { describe, expect, it } from 'vitest';
import { recolorPeachPixel } from '../src/assets/peachSlimeRecolor';

describe('桃金史莱姆运行时重着色', () => {
  it('绿色主体映射为桃粉，暗部保留为深紫红而不是绿色', () => {
    expect(recolorPeachPixel(102, 213, 81)).toEqual({ r: 215, g: 98, b: 142 });
    expect(recolorPeachPixel(44, 152, 60)).toEqual({ r: 163, g: 49, b: 99 });
    expect(recolorPeachPixel(145, 244, 58)).toEqual({ r: 240, g: 81, b: 140 });
    expect(recolorPeachPixel(19, 58, 20)).toEqual({ r: 67, g: 23, b: 45 });
  });

  it('近灰的眼睛与描边像素原样保留', () => {
    expect(recolorPeachPixel(245, 241, 232)).toEqual({ r: 245, g: 241, b: 232 });
    expect(recolorPeachPixel(0, 0, 0)).toEqual({ r: 0, g: 0, b: 0 });
    expect(recolorPeachPixel(40, 50, 45)).toEqual({ r: 40, g: 50, b: 45 });
  });
});
