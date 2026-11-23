import type { ComponentParams, ItemPayload } from '../../types/gameplay';

/**
 * D23 沙盒工程占位：用于让三条交互链可验收，不是设计定案。
 * 正式数值仍由 P11/P12/P17 等待策划确认。
 */
export const INTERACTION_PLACEHOLDERS = {
  ignitionTemperature: 60,
  minIgnitionFlammability: 0.05,
  minIgnitionFuel: 0.1,
  burnFuelPerSecond: 1.5,
  burnMaxMs: 4000,
  iceReserveMin: 20,
  iceReserveScale: 0.75,
  iceDurationMs: 20000,
  iceFrictionMultiplier: 0.15,
  rollingStopSpeed: 6,
  springLaunchScale: 3.5,
  springMinSourceSpeed: 20,
  landingImpulseScale: 0.2,
  elementTickMs: 100,
  motionStepMs: 16,
} as const;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function netHeatBudget(heat: number, wetness: number, heatCapacity: number): number {
  const capacity = Math.max(0.0001, heatCapacity);
  const dryness = 1 - clamp(wetness, 0, 100) / 100;
  return (Math.max(0, heat) * dryness) / capacity;
}

export interface IgniteInput {
  temperature: number;
  flammability: number;
  fuel: number;
  wetness: number;
}

export function igniteCheck(input: IgniteInput): boolean {
  return (
    input.flammability >= INTERACTION_PLACEHOLDERS.minIgnitionFlammability &&
    input.fuel >= INTERACTION_PLACEHOLDERS.minIgnitionFuel &&
    input.wetness < 100 &&
    input.temperature >= INTERACTION_PLACEHOLDERS.ignitionTemperature
  );
}

export function freezeBudget(cold: number): number {
  if (cold <= 0) return 0;
  return clamp(cold * INTERACTION_PLACEHOLDERS.iceReserveScale, INTERACTION_PLACEHOLDERS.iceReserveMin, 100);
}

export interface MeltBudgetResult {
  melted: boolean;
  reserve: number;
}

export function meltBudget(heat: number, reserve: number): MeltBudgetResult {
  const applied = Math.max(0, heat);
  if (applied >= reserve) return { melted: true, reserve: 0 };
  return { melted: false, reserve: Math.max(0, reserve - applied) };
}

export interface PayloadBudget {
  radiusPx: number;
  heat: number;
  fuel: number;
  cold: number;
  impulse: number;
}

export function payloadBudget(payload: ItemPayload | undefined): PayloadBudget {
  return {
    radiusPx: Math.max(0, payload?.radius_px ?? 16),
    heat: Math.max(0, payload?.heat ?? 0),
    fuel: Math.max(0, payload?.fuel ?? 0),
    cold: Math.max(0, payload?.cold ?? 0),
    impulse: Math.max(0, payload?.impulse ?? 0),
  };
}

export interface SpringLaunch {
  verticalVelocity: number;
  gravity: number;
  retriggerMs: number;
}

/** spring_impulse 来自 spring_shroom 建议值；其余来自 D23 组件占位。 */
export function springLaunch(params: ComponentParams | undefined): SpringLaunch {
  const impulse = Math.max(0, params?.spring_impulse ?? 420);
  const desired = Math.max(0, params?.vertical_velocity ?? 120);
  return {
    verticalVelocity: Math.min(desired, impulse / INTERACTION_PLACEHOLDERS.springLaunchScale),
    gravity: Math.max(1, params?.gravity ?? 240),
    retriggerMs: Math.max(0, params?.retrigger_ms ?? 500),
  };
}

export function landingImpulse(height: number, verticalVelocity: number): number {
  return (
    Math.max(0, height) * INTERACTION_PLACEHOLDERS.landingImpulseScale +
    Math.max(0, -verticalVelocity) * 0.1
  );
}

export function effectiveImpulse(impulse: number, mass: number): number {
  return Math.max(0, impulse) / Math.max(0.0001, mass);
}

export function frictionMultiplier(baseFriction: number, surfaceFriction: number): number {
  return Math.max(0, baseFriction) * Math.max(0, surfaceFriction);
}

export function rollingStep(
  speed: number,
  deltaMs: number,
  friction: number,
  surfaceMultiplier: number,
): number {
  if (speed <= 0) return 0;
  const decay = Math.exp(-Math.max(0, friction) * Math.max(0, surfaceMultiplier) * (deltaMs / 1000));
  const next = speed * decay;
  return next < INTERACTION_PLACEHOLDERS.rollingStopSpeed ? 0 : next;
}