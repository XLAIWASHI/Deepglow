/**
 * 1.2 光影第 1 步（用户 2026-11-27 19:40「光影可以，做的很棒」）的参数与纯函数。
 * 参数基准来自 temp/画面讨论/光影样图/（AI工作记忆 §7 19:35 记录），全部是可调工程值。
 * 实现路线（AI工作记忆 §2）：与相机同大的 RenderTexture 光照贴图，先填环境暗色，再把预生成的
 * 径向渐变光斑按光源颜色 ADD 上去，整层 MULTIPLY 盖在世界上；发光＝ADD 光晕层；暗角/泛光/调色
 * 走 camera.postFX（仅 WebGL）；孢子用粒子。Canvas 回退只保留光照贴图。不对地形精灵用 Light2D。
 * 本文件不依赖 Phaser。
 */

export interface LightColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export interface LightKind {
  readonly radiusPx: number;
  readonly color: LightColor;
  /** 乘在颜色上的强度（0–1+）。 */
  readonly intensity: number;
  /** 是否另画 ADD 核心光晕（玩家不画：避免被泛光冲白）。 */
  readonly coreGlow: boolean;
  /**
   * 整个光斑范围再 ADD 一层很淡的同色光（0＝不加）。MULTIPLY 只能压暗、不能把地面照得比贴图更亮，
   * 玩家暖光用它让脚下一圈地面真正「被照亮」；强度很低，不会把角色冲白。
   */
  readonly wash?: number;
}

export const LIGHTING_CONFIG = {
  /**
   * 环境光（MULTIPLY 底色）。样图基准 (0.16,0.22,0.27) 是按瓦片 v2（更亮、更绿的地面）定的；
   * 现在仍是 1.1 的暗色地表，照搬会让光圈外几乎全黑，所以先用 `ambient`＝(0.30,0.40,0.46)，
   * 接入瓦片 v2 后改回 `ambientForTilesV2`（登记在问题清单 §6「1.2」）。
   */
  ambient: { r: 0.3, g: 0.4, b: 0.46 } as LightColor,
  ambientForTilesV2: { r: 0.16, g: 0.22, b: 0.27 } as LightColor,
  kinds: {
    /** 玩家暖光 110px。 */
    player: { radiusPx: 110, color: { r: 1, g: 0.8, b: 0.55 }, intensity: 1, coreGlow: false, wash: 0.16 },
    /** 灯笼 64px（现有地图还没有灯笼物件，预留）。 */
    lantern: { radiusPx: 64, color: { r: 1, g: 0.6, b: 0.25 }, intensity: 1, coreGlow: true },
    /** 现有荧光地表里的蓝青晶点（帧 2/7）：按「高茎荧光」44px 青绿方向取 40px 偏蓝青。 */
    crystal: { radiusPx: 48, color: { r: 0.35, g: 0.82, b: 1 }, intensity: 1, coreGlow: true, wash: 0.08 },
    /** 荧光地表里的小亮点（帧 1）：按「垂藤尖」16px 取 18px。 */
    spark: { radiusPx: 22, color: { r: 0.3, g: 1, b: 0.8 }, intensity: 0.7, coreGlow: true },
    /** 火区：橙色，半径＝火区半径×1.6＋16。 */
    fire: { radiusPx: 48, color: { r: 1, g: 0.6, b: 0.25 }, intensity: 1, coreGlow: true, wash: 0.12 },
  } satisfies Record<string, LightKind>,
  fire: { radiusScale: 1.6, extraPx: 16, flickerHz: 6, flickerAmount: 0.12 },
  /** ADD 核心光晕半径＝光源半径 × 0.35。 */
  coreGlowRatio: 0.35,
  coreGlowAlpha: 0.55,
  /** 衰减 (1 − d/r)^1.5。 */
  falloffExponent: 1.5,
  /** 渐变纹理直径（像素）与色阶数。 */
  gradientTexturePx: 128,
  gradientSteps: 32,
  /** 孢子数量（视野内同时存在的上限）。 */
  sporeCount: 45,
  /** 暗角强度 0.5；泛光约 6px 模糊（Phaser bloom：blurStrength×steps 近似）；轻微青色调色。 */
  vignette: { x: 0.5, y: 0.5, radius: 0.92, strength: 0.5 },
  bloom: { color: 0xffffff, offsetX: 1, offsetY: 1, blurStrength: 1, strength: 0.55, steps: 3 },
  colorTint: { r: 0.95, g: 1.01, b: 1.05 } as LightColor,
  /** 视野外多留的余量（像素），光源中心在视野外但光斑能照进来时也要画。 */
  cullMarginPx: 4,
} as const;

/**
 * 1.2 第 6 步：瓦片 v2 接入后改回 v2 参数（temp/画面讨论/瓦片_v2/README.md §6 与 frames_v2.json light_params）。
 * 与 v1（上面的 LIGHTING_CONFIG，用于 `?tiles=v1` 回退）的区别：环境 (0.21,0.36,0.36)、衰减 (1−d/r)²、
 * 光晕＝光色×0.20×exp(−(d/0.42r)²)、玩家光 (1.00,0.56,0.20) 不画同色光晕而另加橙色光晕 (1.0,0.50,0.12)×0.24、
 * 墙层单独环境 (0.36,0.42,0.50) 且光照×0.55、墙亮边/苔边保底×0.70、暗角 0.38、泛光加回 0.45、孢子 34。
 */
export const LIGHTING_V2 = {
  /**
   * README 的 (0.21,0.36,0.36) 是 numpy 模拟值；实机多了暗角/调色/泛光，同位置截图亮度只有样图的约 63%（22:40 实测：
   * 样图有光照均值 (17.7,46.0,40.8)、本作 (16.8,29.6,29.9)）。按比例上调到 (0.28,0.48,0.48)（主对话 22:4x 转达：调到样图七八成）。
   * 1.2 打磨 d（用户 2026-11-27 22:57「灯光再调亮一点，约样图九成」）：→ (0.34,0.61,0.59)；墙层 (0.46,0.54,0.64)→(0.48,0.57,0.67)
   * 只略提（地面提得比墙多，墙地分界更清楚）、水层 (0.66,0.74,0.84)→(0.68,0.77,0.87) 只略提（水仍是深色）、调色 G 1.01→1.02 B 1.05→1.04
   * （绿意多一点）。seed 8 岩窟/菌林/水域/湖岸同位置整屏 G 均值 36.0–37.0 → 41.5–42.4（样图 45.9），玩家区域最亮 161–162 → 166–167、无纯白像素。
   */
  ambient: { r: 0.34, g: 0.61, b: 0.59 } as LightColor,
  kinds: {
    player: { radiusPx: 110, color: { r: 1, g: 0.56, b: 0.2 }, intensity: 1, coreGlow: false },
    lantern: { radiusPx: 64, color: { r: 1, g: 0.66, b: 0.3 }, intensity: 1, coreGlow: true },
    tall_plant: { radiusPx: 44, color: { r: 0.3, g: 1, b: 0.8 }, intensity: 0.8, coreGlow: true },
    bulb: { radiusPx: 32, color: { r: 0.62, g: 1, b: 0.32 }, intensity: 0.85, coreGlow: true },
    mush_big: { radiusPx: 48, color: { r: 1, g: 0.38, b: 0.85 }, intensity: 0.85, coreGlow: true },
    mush_small_cyan: { radiusPx: 24, color: { r: 0.3, g: 1, b: 0.85 }, intensity: 0.8, coreGlow: true },
    mush_small_mag: { radiusPx: 24, color: { r: 1, g: 0.38, b: 0.85 }, intensity: 0.8, coreGlow: true },
    flower: { radiusPx: 24, color: { r: 0.35, g: 1, b: 0.85 }, intensity: 0.65, coreGlow: true },
    crystal: { radiusPx: 40, color: { r: 0.4, g: 0.85, b: 1 }, intensity: 0.75, coreGlow: true },
    fire: { radiusPx: 48, color: { r: 1, g: 0.6, b: 0.25 }, intensity: 1, coreGlow: true },
  } satisfies Record<string, LightKind>,
  falloffExponent: 2,
  halo: { alpha: 0.2, sigmaRatio: 0.42 },
  playerHalo: { color: { r: 1, g: 0.5, b: 0.12 } as LightColor, alpha: 0.24 },
  wall: { ambient: { r: 0.48, g: 0.57, b: 0.67 } as LightColor, lightScale: 0.55, edgeKeep: 0.7 },
  /**
   * 水面（用户 21:47「光照层对水的提亮要弱，别把水照成一滩亮青色」）：水格单独一层环境光、光照只算 0.35，
   * 水本身颜色很暗（WATER_LOOK），所以远处是看得出轮廓的深靛蓝，玩家灯下也不会变成亮青色。工程值。
   */
  water: { ambient: { r: 0.68, g: 0.77, b: 0.87 } as LightColor, lightScale: 0.35 },
  vignette: { x: 0.5, y: 0.5, radius: 0.92, strength: 0.38 },
  bloom: { color: 0xffffff, offsetX: 1, offsetY: 1, blurStrength: 1, strength: 0.45, steps: 3 },
  colorTint: { r: 0.95, g: 1.02, b: 1.04 } as LightColor,
  sporeCount: 34,
} as const;

export type LightKindId = keyof typeof LIGHTING_CONFIG.kinds | keyof typeof LIGHTING_V2.kinds;

/** LightingLayer 用的一套参数；v1＝1.1 地形下的第 4 步参数，v2＝瓦片 v2 参数。 */
export interface LightingProfile {
  readonly id: 'v1' | 'v2';
  readonly ambient: LightColor;
  readonly kinds: Readonly<Partial<Record<LightKindId, LightKind>>>;
  readonly falloffExponent: number;
  /** core：r×ratio 的同款渐变 ADD（v1）；gaussian：光色×alpha×exp(−(d/σr)²)（v2）。 */
  readonly halo: { readonly mode: 'core'; readonly ratio: number; readonly alpha: number } | { readonly mode: 'gaussian'; readonly sigmaRatio: number; readonly alpha: number };
  readonly playerHalo: { readonly color: LightColor; readonly alpha: number } | null;
  readonly wall: { readonly ambient: LightColor; readonly lightScale: number; readonly edgeKeep: number } | null;
  readonly vignette: { readonly x: number; readonly y: number; readonly radius: number; readonly strength: number };
  readonly bloom: { readonly color: number; readonly offsetX: number; readonly offsetY: number; readonly blurStrength: number; readonly strength: number; readonly steps: number };
  readonly colorTint: LightColor;
  readonly sporeCount: number;
}

export const LIGHTING_PROFILE_V1: LightingProfile = {
  id: 'v1',
  ambient: LIGHTING_CONFIG.ambient,
  kinds: LIGHTING_CONFIG.kinds,
  falloffExponent: LIGHTING_CONFIG.falloffExponent,
  halo: { mode: 'core', ratio: LIGHTING_CONFIG.coreGlowRatio, alpha: LIGHTING_CONFIG.coreGlowAlpha },
  playerHalo: null,
  wall: null,
  vignette: LIGHTING_CONFIG.vignette,
  bloom: LIGHTING_CONFIG.bloom,
  colorTint: LIGHTING_CONFIG.colorTint,
  sporeCount: LIGHTING_CONFIG.sporeCount,
};

export const LIGHTING_PROFILE_V2: LightingProfile = {
  id: 'v2',
  ambient: LIGHTING_V2.ambient,
  kinds: LIGHTING_V2.kinds,
  falloffExponent: LIGHTING_V2.falloffExponent,
  halo: { mode: 'gaussian', sigmaRatio: LIGHTING_V2.halo.sigmaRatio, alpha: LIGHTING_V2.halo.alpha },
  playerHalo: LIGHTING_V2.playerHalo,
  wall: LIGHTING_V2.wall,
  vignette: LIGHTING_V2.vignette,
  bloom: LIGHTING_V2.bloom,
  colorTint: LIGHTING_V2.colorTint,
  sporeCount: LIGHTING_V2.sporeCount,
};

/** 光晕亮度：exp(−(d/σ)²)，d、σ 都按光源半径归一。 */
export function gaussianHalo(offset: number, sigmaRatio: number): number {
  if (!(sigmaRatio > 0)) return 0;
  const t = Math.max(0, offset) / sigmaRatio;
  return Math.exp(-t * t);
}

export function haloStops(sigmaRatio: number, steps: number = LIGHTING_CONFIG.gradientSteps): Array<{ offset: number; value: number }> {
  const count = Math.max(2, Math.floor(steps));
  const stops: Array<{ offset: number; value: number }> = [];
  for (let index = 0; index <= count; index += 1) {
    const offset = index / count;
    stops.push({ offset, value: index === count ? 0 : gaussianHalo(offset, sigmaRatio) });
  }
  return stops;
}

/** (1 − d/r)^exp，d ≥ r 时为 0。 */
export function lightFalloff(distance: number, radius: number, exponent: number = LIGHTING_CONFIG.falloffExponent): number {
  if (!(radius > 0) || distance >= radius) return 0;
  const t = 1 - Math.max(0, distance) / radius;
  return Math.pow(t, exponent);
}

/** 径向渐变色阶：offset 0（中心）→ 1（边缘），value 为亮度 0–1。 */
export function gradientStops(steps: number = LIGHTING_CONFIG.gradientSteps, exponent: number = LIGHTING_CONFIG.falloffExponent): Array<{ offset: number; value: number }> {
  const count = Math.max(2, Math.floor(steps));
  const stops: Array<{ offset: number; value: number }> = [];
  for (let index = 0; index <= count; index += 1) {
    const offset = index / count;
    stops.push({ offset, value: lightFalloff(offset, 1, exponent) });
  }
  return stops;
}

export function scaleColor(color: LightColor, intensity: number): LightColor {
  const clamp = (value: number): number => Math.max(0, Math.min(1, value));
  return { r: clamp(color.r * intensity), g: clamp(color.g * intensity), b: clamp(color.b * intensity) };
}

export function colorToHex(color: LightColor): number {
  const channel = (value: number): number => Math.round(Math.max(0, Math.min(1, value)) * 255);
  return (channel(color.r) << 16) | (channel(color.g) << 8) | channel(color.b);
}

export function colorToCss(color: LightColor): string {
  const channel = (value: number): number => Math.round(Math.max(0, Math.min(1, value)) * 255);
  return `${channel(color.r)}, ${channel(color.g)}, ${channel(color.b)}`;
}

/** 荧光地表帧 → 光源种类（帧号见 temp/画面讨论/fluorescent_tileset_x8.png：2、7 为蓝青晶点，1 为小亮点）。 */
export function glowKindForFluorescentFrame(frame: number): LightKindId | null {
  if (frame === 2 || frame === 7) return 'crystal';
  if (frame === 1) return 'spark';
  return null;
}

export interface LightSource {
  readonly x: number;
  readonly y: number;
  readonly kind: LightKindId;
  /** 覆盖半径（缺省用种类半径）。 */
  readonly radiusPx?: number;
  /** 强度倍率（闪烁等）。 */
  readonly intensity?: number;
}

export interface ViewRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export function lightRadius(
  source: LightSource,
  kinds: Readonly<Partial<Record<LightKindId, LightKind>>> = LIGHTING_CONFIG.kinds,
): number {
  return source.radiusPx ?? kinds[source.kind]?.radiusPx ?? 0;
}

/** 只留光斑与视野相交的光源（圆与矩形相交）。 */
export function visibleLights<T extends LightSource>(
  lights: readonly T[],
  view: ViewRect,
  margin: number = LIGHTING_CONFIG.cullMarginPx,
  kinds: Readonly<Partial<Record<LightKindId, LightKind>>> = LIGHTING_CONFIG.kinds,
): T[] {
  const left = view.x - margin;
  const top = view.y - margin;
  const right = view.x + view.width + margin;
  const bottom = view.y + view.height + margin;
  return lights.filter((light) => {
    const r = lightRadius(light, kinds);
    const nearestX = Math.max(left, Math.min(light.x, right));
    const nearestY = Math.max(top, Math.min(light.y, bottom));
    return (light.x - nearestX) ** 2 + (light.y - nearestY) ** 2 <= r * r;
  });
}

export function fireLightRadius(zoneRadiusPx: number): number {
  return Math.max(0, zoneRadiusPx) * LIGHTING_CONFIG.fire.radiusScale + LIGHTING_CONFIG.fire.extraPx;
}

/** 火光闪烁：两个不同频率的正弦叠加，结果在 1 ± amount 内，按 seed 错开相位；只依赖世界时间（暂停时不动）。 */
export function flicker(timeMs: number, seed: number, amount: number = LIGHTING_CONFIG.fire.flickerAmount, hz: number = LIGHTING_CONFIG.fire.flickerHz): number {
  const t = (timeMs / 1000) * hz * Math.PI * 2;
  const phase = (seed % 997) * 0.731;
  const wave = 0.6 * Math.sin(t + phase) + 0.4 * Math.sin(t * 2.37 + phase * 1.9);
  return 1 + amount * wave;
}
