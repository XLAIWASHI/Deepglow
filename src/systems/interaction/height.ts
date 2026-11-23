import { INTERACTION_PLACEHOLDERS } from './calculators';

export interface HeightState {
  height: number;
  verticalVelocity: number;
  airborne: boolean;
}

export function heightAtRest(): HeightState {
  return { height: 0, verticalVelocity: 0, airborne: false };
}

export function launchHeight(verticalVelocity: number): HeightState {
  return {
    height: 0,
    verticalVelocity: Math.max(0, verticalVelocity),
    airborne: verticalVelocity > 0,
  };
}

/**
 * 伪高度只做纵向运动；逻辑 XY 由 Arcade 负责，不在这里再次积分位置。
 * 用固定步长切分本帧 delta，避免不同刷新率下高度曲线明显不同。
 */
export function stepHeight(
  state: HeightState,
  gravity: number,
  deltaMs: number,
  stepMs: number = INTERACTION_PLACEHOLDERS.motionStepMs,
): HeightState {
  if (!state.airborne) return state;
  let height = state.height;
  let verticalVelocity = state.verticalVelocity;
  let remaining = Math.max(0, deltaMs);
  const safeStep = Math.max(1, stepMs);
  while (remaining > 0) {
    const dt = Math.min(safeStep, remaining) / 1000;
    remaining -= safeStep;
    height += (verticalVelocity - 0.5 * Math.max(0, gravity) * dt) * dt;
    verticalVelocity -= Math.max(0, gravity) * dt;
    if (height <= 0) {
      return { height: 0, verticalVelocity: 0, airborne: false };
    }
  }
  return { height, verticalVelocity, airborne: true };
}