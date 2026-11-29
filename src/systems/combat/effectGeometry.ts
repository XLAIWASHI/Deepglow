import type { Vector2 } from './attack';

export const MUZZLE_FORWARD_PX = 14;
export const MUZZLE_HEIGHT_OFFSET_Y = -20;
export const SLASH_FORWARD_PX = 16;
export const SLASH_HEIGHT_OFFSET_Y = -4;
export const SLASH_ARC_BASE_ANGLE = -Math.PI;

export function muzzlePoint(origin: Vector2, aim: Vector2): Vector2 {
  return {
    x: origin.x + aim.x * MUZZLE_FORWARD_PX,
    y: origin.y + aim.y * MUZZLE_FORWARD_PX + MUZZLE_HEIGHT_OFFSET_Y,
  };
}

export function slashPoint(origin: Vector2, aim: Vector2): Vector2 {
  return {
    x: origin.x + aim.x * SLASH_FORWARD_PX,
    y: origin.y + aim.y * SLASH_FORWARD_PX + SLASH_HEIGHT_OFFSET_Y,
  };
}

export function projectileDirectionFromMuzzle(
  muzzle: Vector2,
  target: Vector2,
  fallback: Vector2,
): Vector2 {
  const dx = target.x - muzzle.x;
  const dy = target.y - muzzle.y;
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length === 0) return fallback;
  return { x: dx / length, y: dy / length };
}

export function directionalEffectRotation(aim: Vector2, baseAngle: number): number {
  return Math.atan2(aim.y, aim.x) - baseAngle;
}
