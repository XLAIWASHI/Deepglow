/** 设计大纲 §三 的逻辑分辨率与网格常量：渲染按整数倍缩放，物理坐标始终用逻辑像素。 */
export const LOGICAL_WIDTH = 1024;
export const LOGICAL_HEIGHT = 576;
export const TILE_SIZE = 16;

/** 世界相机倍率：叠加在 1024×576 逻辑视口上，可见范围固定为 32×18 格。 */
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

/**
 * 视口够大时用整数倍，保证像素画不糊；装不下 1024×576 时退回分数缩放，
 * 承担 FIT 兜底语义。任何非法输入都回退到 1，调用方不需要再防御。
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
  if (viewportWidth >= LOGICAL_WIDTH && viewportHeight >= LOGICAL_HEIGHT) {
    return { zoom: integerZoomFor(viewportWidth, viewportHeight), integer: true };
  }
  const zoom = Math.min(viewportWidth / LOGICAL_WIDTH, viewportHeight / LOGICAL_HEIGHT);
  return zoom > 0 ? { zoom, integer: false } : { zoom: 1, integer: true };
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
