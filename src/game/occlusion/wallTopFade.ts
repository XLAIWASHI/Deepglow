/**
 * 1.2 打磨 c：墙顶挡人（用户 2026-11-27 22:57 没指定方式，主对话定默认；方式与参数待用户确认，登记在问题清单 §6「1.2」）。
 * 纯逻辑，不依赖 Phaser；Phaser 层在 src/world/WallTopFade.ts。
 *
 * - 玩家脚点所在格被上移墙顶盖住时，以玩家为中心局部淡出墙顶：圆心附近墙顶只剩 minAlpha（约 35%），
 *   innerRadiusPx 以内保持最低，到 outerRadiusPx 平滑恢复不透明；进入/离开按 fadeInMs/fadeOutMs 渐变，不会突然消失。
 * - 交互物/敌人/出口/Boss 的脚点被墙顶盖住时，在墙顶之上画一圈描边剪影（只在被遮时显示，渐显渐隐）。
 * - WebGL：只给玩家附近的墙顶/亮边分块挂一张反相 BitmapMask（逐像素圆形渐变）；Canvas 不支持位图遮罩，
 *   降级为附近分块整块 alpha（canvasChunkAlpha）。剪影 WebGL 用纯色 tintFill，Canvas 用半透明原图。
 * 全部数值是工程值。
 */

export const WALL_TOP_FADE = {
  /** 圆心处墙顶剩下的不透明度。 */
  minAlpha: 0.35,
  /** 这个半径以内保持 minAlpha。 */
  innerRadiusPx: 14,
  /** 到这个半径恢复完全不透明（用户要求 24–32px）。 */
  outerRadiusPx: 30,
  /**
   * 圆心相对玩家脚点上移，并把圆压扁成横椭圆（竖向半径×verticalScale）：被盖住的只有脚点那一行，
   * 椭圆不往南伸进墙格（墙格下面没有地面，淡出后会露出矩形暗边）。
   */
  centerLiftPx: 6,
  verticalScale: 0.6,
  fadeInMs: 180,
  fadeOutMs: 260,
  /** 判定「脚点被盖住」时左右各探几个像素（玩家碰撞体宽 12px）。 */
  footProbePx: 5,
} as const;

export const OCCLUSION_OUTLINE = {
  /** 描边（四向偏移 offsetPx 的纯色剪影）。 */
  outlineColor: 0xbff6ff,
  outlineAlpha: 0.9,
  /** 内部填充（暗色剪影，让描边内看得出形体）。 */
  fillColor: 0x0b1c26,
  fillAlpha: 0.82,
  offsetPx: 1,
  /** Canvas 降级：半透明原图的不透明度。 */
  canvasAlpha: 0.55,
  fadeMs: 120,
} as const;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** 反相遮罩的 alpha（＝墙顶被「挖掉」的比例）：圆心 1−minAlpha，outerRadiusPx 处及以外 0。 */
export function holeMaskAlpha(distancePx: number): number {
  return (1 - WALL_TOP_FADE.minAlpha) * (1 - smoothstep(WALL_TOP_FADE.innerRadiusPx, WALL_TOP_FADE.outerRadiusPx, Math.abs(distancePx)));
}

/** 淡出强度 strength（0–1）时，离圆心 distancePx 处墙顶的不透明度。 */
export function wallTopAlphaAt(distancePx: number, strength: number): number {
  return 1 - clamp01(strength) * holeMaskAlpha(distancePx);
}

/** Canvas 降级：附近分块整块的不透明度。 */
export function canvasChunkAlpha(strength: number): number {
  return 1 - clamp01(strength) * (1 - WALL_TOP_FADE.minAlpha);
}

/** 按真实毫秒把 current 推向 target（0/1）；进入用 fadeInMs，离开用 fadeOutMs。 */
export function stepFade(current: number, target: number, deltaMs: number, inMs: number = WALL_TOP_FADE.fadeInMs, outMs: number = WALL_TOP_FADE.fadeOutMs): number {
  if (!(deltaMs > 0)) return current;
  if (target > current) return Math.min(target, current + deltaMs / Math.max(1, inMs));
  if (target < current) return Math.max(target, current - deltaMs / Math.max(1, outMs));
  return current;
}

/** 脚点（及左右 probePx）所在格是否被上移墙顶盖住。 */
export function footCovered(
  isCovered: (xTiles: number, yTiles: number) => boolean,
  footX: number,
  footY: number,
  tileSize: number,
  probePx: number = WALL_TOP_FADE.footProbePx,
): boolean {
  const ty = Math.floor(footY / tileSize);
  for (const x of [footX - probePx, footX, footX + probePx]) {
    if (isCovered(Math.floor(x / tileSize), ty)) return true;
  }
  return false;
}

export interface PixelRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** 圆（圆心 cx,cy、半径 r）与矩形是否相交：决定哪些墙顶分块需要挂遮罩/降 alpha。 */
export function circleTouchesRect(cx: number, cy: number, radius: number, rect: PixelRect): boolean {
  const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.width));
  const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.height));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy <= radius * radius;
}
