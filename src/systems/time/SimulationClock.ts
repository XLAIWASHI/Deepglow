import { DEMO_TIMING_CONFIG } from '../../game/progression/demoConfig';

const MAX_REAL_DELTA_MS = 100;

/** 统一模拟时钟：先限制真实帧 delta，再应用慢动作比例。 */
export class SimulationClock {
  scale = 1;
  elapsedMs = 0;

  setSlowMotion(active: boolean): void {
    this.scale = active ? DEMO_TIMING_CONFIG.rightClickSlowMotionScale : 1;
  }

  advance(realDeltaMs: number): number {
    const clamped = Number.isFinite(realDeltaMs)
      ? Math.max(0, Math.min(realDeltaMs, MAX_REAL_DELTA_MS))
      : 0;
    const simulationDeltaMs = clamped * this.scale;
    this.elapsedMs += simulationDeltaMs;
    return simulationDeltaMs;
  }

  reset(): void {
    this.scale = 1;
    this.elapsedMs = 0;
  }
}
