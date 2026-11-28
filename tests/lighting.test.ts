import { describe, expect, it } from 'vitest';
import {
  colorToHex,
  fireLightRadius,
  flicker,
  glowKindForFluorescentFrame,
  gradientStops,
  LIGHTING_CONFIG,
  lightFalloff,
  visibleLights,
} from '../src/game/lighting/lightingConfig';

describe('1.2 光影：参数与样图一致', () => {
  it('环境光 (0.16,0.22,0.27)、玩家暖光 110px (1,0.8,0.55)、灯笼 64px、核心光晕 r×0.35、孢子 45、暗角 0.5', () => {
    // 样图基准留给瓦片 v2；1.1 暗色地表先用提亮的环境光（见 lightingConfig 注释）。
    expect(LIGHTING_CONFIG.ambientForTilesV2).toEqual({ r: 0.16, g: 0.22, b: 0.27 });
    expect(colorToHex(LIGHTING_CONFIG.ambientForTilesV2)).toBe(0x293845);
    expect(LIGHTING_CONFIG.ambient.g).toBeGreaterThan(LIGHTING_CONFIG.ambientForTilesV2.g);
    expect(LIGHTING_CONFIG.kinds.player.radiusPx).toBe(110);
    expect(LIGHTING_CONFIG.kinds.player.color).toEqual({ r: 1, g: 0.8, b: 0.55 });
    expect(LIGHTING_CONFIG.kinds.player.coreGlow).toBe(false); // 玩家不被泛光冲白
    expect(LIGHTING_CONFIG.kinds.lantern.radiusPx).toBe(64);
    expect(LIGHTING_CONFIG.coreGlowRatio).toBe(0.35);
    expect(LIGHTING_CONFIG.sporeCount).toBe(45);
    expect(LIGHTING_CONFIG.vignette.strength).toBe(0.5);
  });
});

describe('1.2 光影：纯函数', () => {
  it('衰减 (1−d/r)^1.5：中心 1、边缘与外部 0、单调递减', () => {
    expect(lightFalloff(0, 100)).toBe(1);
    expect(lightFalloff(100, 100)).toBe(0);
    expect(lightFalloff(150, 100)).toBe(0);
    expect(lightFalloff(50, 100)).toBeCloseTo(Math.pow(0.5, 1.5));
    expect(lightFalloff(10, 0)).toBe(0);
    const stops = gradientStops(8);
    expect(stops[0]).toEqual({ offset: 0, value: 1 });
    expect(stops[stops.length - 1]).toEqual({ offset: 1, value: 0 });
    for (let index = 1; index < stops.length; index += 1) {
      expect(stops[index]!.value).toBeLessThan(stops[index - 1]!.value);
    }
  });

  it('荧光地表帧 2/7 是晶点光源、1 是小亮点，其余不发光', () => {
    expect(glowKindForFluorescentFrame(2)).toBe('crystal');
    expect(glowKindForFluorescentFrame(7)).toBe('crystal');
    expect(glowKindForFluorescentFrame(1)).toBe('spark');
    for (const frame of [0, 3, 4, 5, 6, 8, 10, 24, 33]) expect(glowKindForFluorescentFrame(frame)).toBeNull();
  });

  it('视野裁剪：光斑与视野相交才保留（含视野外但光斑照进来的光源）', () => {
    const view = { x: 100, y: 100, width: 480, height: 270 };
    const lights = [
      { x: 300, y: 200, kind: 'spark' as const },
      { x: 100 - 30, y: 200, kind: 'crystal' as const }, // 中心在左外 30px，半径 48 → 照进来
      { x: 100 - 60, y: 200, kind: 'crystal' as const }, // 左外 60px → 照不到
      { x: 1000, y: 1000, kind: 'player' as const },
    ];
    expect(visibleLights(lights, view, 0)).toEqual([lights[0], lights[1]]);
  });

  it('火光半径＝火区半径×1.6＋16；闪烁在 1±12% 内、同时刻同 seed 相同', () => {
    expect(fireLightRadius(20)).toBe(48);
    expect(fireLightRadius(-5)).toBe(16);
    for (let t = 0; t < 3000; t += 37) {
      const value = flicker(t, 42);
      expect(value).toBeGreaterThanOrEqual(1 - LIGHTING_CONFIG.fire.flickerAmount - 1e-9);
      expect(value).toBeLessThanOrEqual(1 + LIGHTING_CONFIG.fire.flickerAmount + 1e-9);
      expect(flicker(t, 42)).toBe(value);
    }
    expect(flicker(500, 1)).not.toBe(flicker(500, 2));
  });
});
