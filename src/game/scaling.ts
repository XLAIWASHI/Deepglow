/**
 * 设计大纲 §三 的逻辑分辨率与网格常量：渲染按整数倍缩放，物理坐标始终用逻辑像素。
 * 2026-11-27 用户批准 1.2 方案 C：1024×576 → 960×540，1920×1080 正好整数 2 倍满屏。
 * 540 不是 16 的整数倍（33.75 格）：只有宽度按整格对齐，高度方向的相机/裁剪按向上取整覆盖。
 */
export const LOGICAL_WIDTH = 960;
export const LOGICAL_HEIGHT = 540;
export const TILE_SIZE = 16;

/** 世界相机倍率：叠加在 960×540 逻辑视口上，一屏可见 480×270 逻辑像素＝30×16.875 格。 */
export const WORLD_CAMERA_ZOOM = 2;

/**
 * 角色显示缩放：玩家/敌人素材帧是 32×32，用户裁定按 2 格尺寸显示，因此取 1。
 * 碰撞体必须乘同一系数（见 GameScene），否则实体比视觉小，会穿进墙里。
 */
export const CHARACTER_SCALE = 1;

/** 取能完整放进视口的最大整数倍缩放；小于 1 时返回 1，避免画面缩到逻辑尺寸以下。 */
export function integerZoomFor(viewportWidth: number, viewportHeight: number): number {
  const zoom = Math.min(
    Math.floor(viewportWidth / LOGICAL_WIDTH),
    Math.floor(viewportHeight / LOGICAL_HEIGHT),
  );
  return Math.max(1, Number.isFinite(zoom) ? zoom : 1);
}

export interface DisplayZoom {
  zoom: number;
  integer: boolean;
}

/** 「正好整数倍」的判定容差：浮点误差以内才算整数，差 1px 也按小数倍铺满。 */
export const INTEGER_ZOOM_EPSILON = 1e-6;

/**
 * 1.2（用户 11-27 19:42）：画布按 16:9 铺满窗口——取宽、高两个方向能放下的最大倍率（允许小数），
 * 正好是整数倍（如 1920×1080 → 2）时标记 integer，像素画每个美术像素是整数个 CSS 像素。
 * 另一方向的余量留黑边（窗口不是 16:9 时）。任何非法输入都回退到 1，调用方不需要再防御。
 */
export function displayZoomFor(viewportWidth: number, viewportHeight: number): DisplayZoom {
  if (
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    viewportWidth <= 0 ||
    viewportHeight <= 0
  ) {
    return { zoom: 1, integer: true };
  }
  const fit = Math.min(viewportWidth / LOGICAL_WIDTH, viewportHeight / LOGICAL_HEIGHT);
  if (!(fit > 0) || !Number.isFinite(fit)) return { zoom: 1, integer: true };
  const nearest = Math.round(fit);
  if (nearest >= 1 && Math.abs(fit - nearest) < INTEGER_ZOOM_EPSILON) {
    return { zoom: nearest, integer: true };
  }
  return { zoom: fit, integer: false };
}

/** 世界尺寸（格）→ 相机可移动范围，单位是逻辑像素。 */
export function cameraBoundsFor(tilesX: number, tilesY: number): {
  width: number;
  height: number;
} {
  return { width: tilesX * TILE_SIZE, height: tilesY * TILE_SIZE };
}

/** 逻辑像素 → 栅格索引（向下取整，负坐标也能落在正确的格上）。 */
export function tileIndexOf(logicalPixel: number): number {
  return Math.floor(logicalPixel / TILE_SIZE);
}
