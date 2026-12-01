/**
 * I21：磁铁吸引的单步速度更新（正式设计 1.1 §5.5）。纯逻辑，不依赖 Phaser。
 *
 * 吸引按响应、质量、距离与阻力计算：加速度 = strength × response × (1 − d/r) / mass，朝磁铁中心；
 * 场内速度每秒按 exp(−drag·dt) 衰减，并限制在 maxSpeed 内——不瞬移、不无限加速。
 * 距中心 ≤ captureRadius 即捕获（停止、锁定，停止震荡），不自动收入背包；隔墙与固定机关由调用方排除。
 */
import { MAGNET_CONFIG } from './gadgetConfig';

export interface MagnetVec {
  readonly x: number;
  readonly y: number;
}

export interface MagnetPullInput {
  readonly position: MagnetVec;
  readonly velocity: MagnetVec;
  readonly magnet: MagnetVec;
  readonly radiusPx: number;
  readonly mass: number;
  /** physical.magnetic_response（0 表示不响应）。 */
  readonly response?: number;
  readonly dtMs: number;
  readonly strength?: number;
  readonly dragPerSecond?: number;
  readonly maxSpeed?: number;
  readonly captureRadiusPx?: number;
}

export interface MagnetPullResult {
  readonly velocity: MagnetVec;
  readonly distance: number;
  readonly inField: boolean;
  readonly captured: boolean;
}

export function magnetPullStep(input: MagnetPullInput): MagnetPullResult {
  const strength = input.strength ?? MAGNET_CONFIG.strength;
  const drag = Math.max(0, input.dragPerSecond ?? MAGNET_CONFIG.dragPerSecond);
  const maxSpeed = Math.max(0, input.maxSpeed ?? MAGNET_CONFIG.maxSpeed);
  const capture = Math.max(0, input.captureRadiusPx ?? MAGNET_CONFIG.captureRadiusPx);
  const response = Math.max(0, input.response ?? 1);
  const dx = input.magnet.x - input.position.x;
  const dy = input.magnet.y - input.position.y;
  const distance = Math.hypot(dx, dy);
  const dt = Math.max(0, input.dtMs) / 1000;
  if (!Number.isFinite(distance) || distance > input.radiusPx || response <= 0 || !(input.radiusPx > 0)) {
    return { velocity: input.velocity, distance, inField: false, captured: false };
  }
  if (distance <= capture) {
    return { velocity: { x: 0, y: 0 }, distance, inField: true, captured: true };
  }
  const accel = (strength * response * Math.max(0, 1 - distance / input.radiusPx)) / Math.max(0.0001, input.mass);
  let vx = input.velocity.x + (dx / distance) * accel * dt;
  let vy = input.velocity.y + (dy / distance) * accel * dt;
  const decay = Math.exp(-drag * dt);
  vx *= decay;
  vy *= decay;
  const speed = Math.hypot(vx, vy);
  if (speed > maxSpeed && speed > 0) {
    vx = (vx / speed) * maxSpeed;
    vy = (vy / speed) * maxSpeed;
  }
  return { velocity: { x: vx, y: vy }, distance, inField: true, captured: false };
}

/** 磁铁是否仍在吸引期：停稳开始计时，到期停止吸引但实例留在原地（§13#4）。 */
export function magnetActive(startedAtMs: number | null, nowMs: number, lifetimeMs: number = MAGNET_CONFIG.lifetimeMs): boolean {
  return startedAtMs !== null && nowMs >= startedAtMs && nowMs - startedAtMs < lifetimeMs;
}
