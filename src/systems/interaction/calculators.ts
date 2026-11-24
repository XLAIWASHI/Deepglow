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
  /** D25：以下比例/时长均为工程占位，正式数值等 P 系列。 */
  waterWetnessGain: 80,
  oilFrictionMultiplier: 0.25,
  oilSpreadRadiusScale: 1,
  steamDurationMs: 5000,
  steamRadiusPx: 32,
  steamHeatThreshold: 40,
  steamDamage: 4,
  steamTickMs: 500,
  collisionDamageScale: 0.05,
  blastDamageScale: 0.25,
  blastRadiusScale: 1,
  attractForceScale: 0.9,
  tetherForceScale: 0.9,
  windHeatScale: 0.25,
  slowDurationMs: 800,
  frozenDurationMs: 2400,
  wetDurationMs: 2400,
  oilDurationMs: 60000,
  scaldedDurationMs: 800,
  captureRadiusPx: 20,
  launcherCooldownMs: 300,
  repulsionRestMs: 1200,
  surfaceHeatTransferScale: 0.5,
  attackRotationQuarterTurn: Math.PI / 2,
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

export function oilSpread(dose: number): number {
  return clamp(Math.max(0, dose) * 0.5, 0, 100) * INTERACTION_PLACEHOLDERS.oilSpreadRadiusScale;
}

export function slowFactor(cold: number): number {
  return clamp(1 - Math.max(0, cold) / 200, 0.35, 1);
}

export function windHeatTransfer(impulse: number, sourceHeat: number): number {
  return Math.max(0, impulse) * Math.max(0, sourceHeat) * INTERACTION_PLACEHOLDERS.windHeatScale * 0.01;
}

export function collisionDamage(mass: number, speed: number, resistance = 0): number {
  const raw = Math.max(0, mass) * Math.max(0, speed) * INTERACTION_PLACEHOLDERS.collisionDamageScale;
  return raw * (1 - clamp(resistance, 0, 1));
}

export function blastFalloff(
  impulse: number,
  distance: number,
  radius: number,
  resistance = 0,
): number {
  const radiusPx = Math.max(1, radius);
  const falloff = clamp(1 - Math.max(0, distance) / radiusPx, 0, 1);
  return Math.max(0, impulse) * falloff * (1 - clamp(resistance, 0, 1));
}

export function blastDamage(distance: number, radius: number, resistance = 0): number {
  return blastFalloff(
    100 * INTERACTION_PLACEHOLDERS.blastDamageScale,
    distance,
    radius,
    resistance,
  );
}

export function attractForce(
  force: number,
  distance: number,
  radius: number,
  response: number,
): number {
  const radiusPx = Math.max(1, radius);
  const falloff = clamp(1 - Math.max(0, distance) / radiusPx, 0, 1);
  return (
    Math.max(0, force) *
    falloff *
    clamp(response, 0, 1) *
    INTERACTION_PLACEHOLDERS.attractForceScale
  );
}

export function captureResolve(distance: number, radius: number): boolean {
  return Math.max(0, distance) <= Math.max(0, radius);
}

export function tetherResolve(force: number, mass: number, anchored: boolean): number {
  const effectiveMass = Math.max(0.0001, mass);
  const scale = anchored ? 0.25 : 1;
  return (Math.max(0, force) / effectiveMass) * scale * INTERACTION_PLACEHOLDERS.tetherForceScale;
}

export function launchVelocity(speed: number): number {
  return Math.max(0, speed);
}

export function attackRotation(): number {
  return INTERACTION_PLACEHOLDERS.attackRotationQuarterTurn;
}

export function surfaceHeatTransfer(heat: number, retention: number): number {
  return (
    Math.max(0, heat) *
    clamp(retention, 0, 1) *
    INTERACTION_PLACEHOLDERS.surfaceHeatTransferScale
  );
}

export function steamDamage(heat: number, resistance = 0): number {
  const factor = heat <= 0 ? 0 : 1;
  return INTERACTION_PLACEHOLDERS.steamDamage * factor * (1 - clamp(resistance, 0, 1));
}

/** 水/热共享预算：返回剩余热量，蒸汽生成只消耗这部分。 */
export function consumedSteamBudget(water: number, heat: number): number {
  const waterDose = Math.max(0, water);
  const heatBudget = Math.max(0, heat);
  if (waterDose <= 0 || heatBudget <= 0) return 0;
  return Math.min(waterDose * 0.5, heatBudget * 0.5);
}