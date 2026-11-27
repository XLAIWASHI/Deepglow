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
  return stepHeightWithImpact(state, gravity, deltaMs, stepMs).state;
}

export interface HeightStepResult {
  state: HeightState;
  /** 本次推进中触地时的竖直速度（带符号，向下为负）；未落地为 null。 */
  impactVelocity: number | null;
}

/**
 * I06/I07：与 stepHeight 相同的固定步长积分，但在触地的那一步解出精确触地时刻，
 * 返回触地瞬间的竖直速度，供落地冲量 mass×|vz| 使用（旧实现落地后速度清零，只能拿到上一步速度）。
 */
export function stepHeightWithImpact(
  state: HeightState,
  gravity: number,
  deltaMs: number,
  stepMs: number = INTERACTION_PLACEHOLDERS.motionStepMs,
): HeightStepResult {
  if (!state.airborne) return { state, impactVelocity: null };
  const g = Math.max(0, gravity);
  let height = state.height;
  let verticalVelocity = state.verticalVelocity;
  let remaining = Math.max(0, deltaMs);
  const safeStep = Math.max(1, stepMs);
  while (remaining > 0) {
    const dt = Math.min(safeStep, remaining) / 1000;
    remaining -= safeStep;
    const nextHeight = height + (verticalVelocity - 0.5 * g * dt) * dt;
    if (nextHeight <= 0) {
      // 解 h + v·t − ½·g·t² = 0 的正根，得到触地瞬间的速度。
      let tHit = dt;
      if (g > 0) {
        const disc = verticalVelocity * verticalVelocity + 2 * g * Math.max(0, height);
        tHit = Math.min(dt, Math.max(0, (verticalVelocity + Math.sqrt(disc)) / g));
      }
      return { state: heightAtRest(), impactVelocity: verticalVelocity - g * tHit };
    }
    height = nextHeight;
    verticalVelocity -= g * dt;
  }
  return { state: { height, verticalVelocity, airborne: true }, impactVelocity: null };
}
