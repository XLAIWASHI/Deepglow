import { describe, expect, it } from 'vitest';
import { MAGNET_CONFIG } from '../src/systems/interaction/gadgetConfig';
import { magnetActive, magnetPullStep } from '../src/systems/interaction/magnetism';

const MAGNET = { x: 0, y: 0 };

function simulate(start: number, mass: number, dtMs = 16, maxSteps = 2000) {
  let position = { x: start, y: 0 };
  let velocity = { x: 0, y: 0 };
  let maxSpeed = 0;
  let previousDistance = start;
  let monotonic = true;
  for (let step = 0; step < maxSteps; step += 1) {
    const result = magnetPullStep({ position, velocity, magnet: MAGNET, radiusPx: 96, mass, dtMs });
    if (result.captured) return { captured: true, steps: step, maxSpeed, monotonic };
    velocity = result.velocity;
    maxSpeed = Math.max(maxSpeed, Math.hypot(velocity.x, velocity.y));
    position = { x: position.x + (velocity.x * dtMs) / 1000, y: position.y + (velocity.y * dtMs) / 1000 };
    const distance = Math.hypot(position.x, position.y);
    if (distance > previousDistance + 1e-9) monotonic = false;
    previousDistance = distance;
  }
  return { captured: false, steps: maxSteps, maxSpeed, monotonic };
}

describe('I21 磁铁吸引：按质量/距离/阻力，不瞬移、不无限加速', () => {
  it('半径外、无磁响应不受力', () => {
    const outside = magnetPullStep({ position: { x: 200, y: 0 }, velocity: { x: 3, y: 0 }, magnet: MAGNET, radiusPx: 96, mass: 4, dtMs: 16 });
    expect(outside.inField).toBe(false);
    expect(outside.velocity).toEqual({ x: 3, y: 0 });
    const inert = magnetPullStep({ position: { x: 50, y: 0 }, velocity: { x: 0, y: 0 }, magnet: MAGNET, radiusPx: 96, mass: 4, response: 0, dtMs: 16 });
    expect(inert.inField).toBe(false);
  });

  it('朝磁铁加速；越近越强、越重越慢', () => {
    const near = magnetPullStep({ position: { x: 40, y: 0 }, velocity: { x: 0, y: 0 }, magnet: MAGNET, radiusPx: 96, mass: 4, dtMs: 16 });
    const far = magnetPullStep({ position: { x: 80, y: 0 }, velocity: { x: 0, y: 0 }, magnet: MAGNET, radiusPx: 96, mass: 4, dtMs: 16 });
    const heavy = magnetPullStep({ position: { x: 40, y: 0 }, velocity: { x: 0, y: 0 }, magnet: MAGNET, radiusPx: 96, mass: 8, dtMs: 16 });
    expect(near.velocity.x).toBeLessThan(0);
    expect(Math.abs(near.velocity.x)).toBeGreaterThan(Math.abs(far.velocity.x));
    expect(Math.abs(heavy.velocity.x)).toBeLessThan(Math.abs(near.velocity.x));
  });

  it('从静止起步最终被捕获，全程速度不超过上限、距离单调减小（不震荡）', () => {
    const run = simulate(80, 4);
    expect(run.captured).toBe(true);
    expect(run.maxSpeed).toBeLessThanOrEqual(MAGNET_CONFIG.maxSpeed + 1e-9);
    expect(run.monotonic).toBe(true);
    expect((run.steps * 16) / 1000).toBeLessThan(5);
  });

  it('帧率不同结果接近（30/60/144FPS 捕获用时差距 < 15%）', () => {
    const times = [1000 / 30, 1000 / 60, 1000 / 144].map((dt) => {
      const run = simulate(80, 4, dt, 10000);
      expect(run.captured).toBe(true);
      return run.steps * dt;
    });
    const min = Math.min(...times);
    const max = Math.max(...times);
    expect((max - min) / min).toBeLessThan(0.15);
  });

  it('捕获半径内：速度清零并锁定', () => {
    const result = magnetPullStep({ position: { x: 12, y: 0 }, velocity: { x: -80, y: 0 }, magnet: MAGNET, radiusPx: 96, mass: 4, dtMs: 16 });
    expect(result.captured).toBe(true);
    expect(result.velocity).toEqual({ x: 0, y: 0 });
  });

  it('寿命：停稳后开始计时，到期停止吸引（实例留地由场景保证）', () => {
    expect(magnetActive(null, 1000)).toBe(false);
    expect(magnetActive(1000, 1000)).toBe(true);
    expect(magnetActive(1000, 1000 + MAGNET_CONFIG.lifetimeMs - 1)).toBe(true);
    expect(magnetActive(1000, 1000 + MAGNET_CONFIG.lifetimeMs)).toBe(false);
  });
});
