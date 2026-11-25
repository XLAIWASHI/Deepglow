import type { Vector2 } from './attack';

export const MUZZLE_FORWARD_PX = 14;
export const MUZZLE_HEIGHT_OFFSET_Y = -20;
export const MUZZLE_FLASH_MS = 70;
export const MUZZLE_FLASH_RADIUS_PX = 20;
export const PLAYER_RECOIL_SPEED = 72;

export function muzzlePoint(origin: Vector2, aim: Vector2): Vector2 {
  return {
    x: origin.x + aim.x * MUZZLE_FORWARD_PX,
    y: origin.y + aim.y * MUZZLE_FORWARD_PX + MUZZLE_HEIGHT_OFFSET_Y,
  };
}

export function directionalEffectRotation(aim: Vector2, baseAngle: number): number {
  return Math.atan2(aim.y, aim.x) - baseAngle;
}
