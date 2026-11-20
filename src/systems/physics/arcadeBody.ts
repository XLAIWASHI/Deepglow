import type { Anchor, FrameSize } from '../../types/common';
import type { Collision } from '../../types/gameplay';

export interface ArcadeBodyGeometry {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * ASSET_CONFIG_SCHEMA §5：未缩放 Arcade body 左上偏移。
 * 圆形碰撞使用直径，仍按同一 center_offset 公式换算。
 */
export function arcadeBodyGeometry(
  anchor: Anchor,
  frameSize: FrameSize,
  collision: Collision,
): ArcadeBodyGeometry {
  const width = collision.shape === 'rect' ? collision.width : collision.radius * 2;
  const height = collision.shape === 'rect' ? collision.height : collision.radius * 2;
  return {
    left: anchor.x * frameSize.width + collision.center_offset_x - width / 2,
    top: anchor.y * frameSize.height + collision.center_offset_y - height / 2,
    width,
    height,
  };
}
