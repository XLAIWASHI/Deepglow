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
  /**
   * 1.3 先行（用户 2026-11-28 09:47）：浅水也能冻成薄冰。工程值：冷量 ≥ thinIceMinCold 才冻浅水
   * （冰瓶 cold 80 满足）；薄冰寿命 = iceDurationMs × thinIceDurationRatio（比深水冰短）。冰面摩擦同深水冰。
   */
  thinIceMinCold: 40,
  thinIceDurationRatio: 0.6,
  /** 设计 1.1 §6/§12 已定：角色在浅水（未结冰）里速度 ×0.85，离水/走上冰面恢复。 */
  shallowWaterSpeedMultiplier: 0.85,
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
  /** I02 工程参数：蒸汽热量自然衰减速率（旧实现 60FPS 下每帧 0.25 的等价值），按 elementTickMs 固定步长结算。 */
  steamCoolingPerSecond: 15,
  collisionDamageScale: 0.05,
  blastDamageScale: 0.25,
  blastRadiusScale: 1,
  attractForceScale: 0.9,
  tetherForceScale: 0.9,
  windHeatScale: 0.25,
  slowDurationMs: 800,
  frozenDurationMs: 3400,
  wetDurationMs: 2400,
  oilDurationMs: 60000,
  scaldedDurationMs: 800,
  captureRadiusPx: 20,
  launcherCooldownMs: 300, // 旧口径；检查点 3 起投射器冷却见 gadgetConfig.LAUNCHER_CONFIG。
  repulsionRestMs: 1200, // 旧「停后等待 1–2 秒」口径，设计 1.1 已取消；场景不再使用（I21，停稳立即释放）。
  surfaceHeatTransferScale: 0.5,
  attackRotationQuarterTurn: Math.PI / 2, // 旧「固定 +90°」口径；场景改用 launcher.deflectLauncherAngle（I18）。
  /**
   * I03 工程值（检查点 1，待实玩调参）：水/热/燃料有限预算的换算比例。
   * 「热」以 温度×热容 计；同一份水先汽化高于蒸汽阈值的热，剩余水再做显热冷却并转为湿度。
   */
  waterCoolingPerUnit: 1,
  /** 汽化潜热远大于显热：每汽化 1 单位水消耗 2 单位热。 */
  vaporHeatPerWater: 2,
  /** 汽化耗掉的热里随蒸汽带走、用于蒸汽伤害判定的比例；蒸汽不再凭空拿到一份新热。 */
  steamHeatCarryRatio: 0.5,
  steamCloudMaxHeat: 100,
  /** I03 工程值：火瓶 payload.fuel 驱动的持续火区。燃料耗尽或到上限即熄灭。 */
  fireZoneFuelPerSecond: 8,
  fireZoneHeatPerFuel: 6,
  fireZoneMaxMs: 6000,
  fireZoneMaxIgnitions: 4,
  /** 火区从覆盖油面汲取燃料的速率；油派生燃料同步扣油，不算两份。 */
  fireZoneOilPerSecond: 6,
  /** 未汽化的水每单位压掉的火区燃料（水压制弱火）。 */
  waterFuelSuppressPerUnit: 0.5,
  /** 燃烧对象先烧表面油、再烧材料燃料（每秒扣油量）。 */
  oilBurnPerSecond: 3,
  /** 携热物表面热自然耗散（每秒）。 */
  carryHeatDissipationPerSecond: 4,
  /** 设计 §12 已定：冰瓶冷区 5 秒；与冻结时长、冰面寿命分别命名。 */
  coldZoneDurationMs: 5000,
  /**
   * I05 工程值：风瓶定向风束的基础宽度、长度/冲量倍率与目标上限。
   * 2026-11-29 用户要求「风力拉大、多来点」：宽度 36→48，长度 ×1.5→×2（96→192px），冲量 ×1.5→×3（240→720）。
   */
  windBeamWidthPx: 48,
  windBeamLengthScale: 2,
  windBeamImpulseScale: 3,
  windBeamMaxTargets: 8,
  windBeamStepPx: 4,
  /** I07 工程值：碰撞冲击能量 0.5·m_eff·vn² 超过门槛后换算伤害并限幅（设计 §6.1）。 */
  impactDamageThreshold: 2000,
  impactDamageScale: 0.001,
  impactDamageMax: 20,
  /** I07 工程值：contact_pair_cooldown 规则未给 interval_ms 时的同接触对冷却。 */
  contactPairCooldownMs: 120,
  /** I06 工程值：空中道具伪高度超过该值时从地面角色头顶越过（不与玩家/敌人接触结算），墙体仍阻挡。 */
  airborneActorClearancePx: 12,
  /** I05 工程值：冻结抗性达到该值时，冻结改为同等削减后的短减速（设计 §6「Boss 高抗冻可转短减速」）。 */
  freezeToSlowResistance: 0.7,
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
  /** I03：水瓶 water_dose，有限水量。 */
  water: number;
  /** I03：油瓶 oil_dose，有限油量。 */
  oil: number;
  /** I05：风束长度与寿命。 */
  lengthPx: number;
  durationMs: number;
}

function finiteOrZero(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function payloadBudget(payload: ItemPayload | undefined): PayloadBudget {
  return {
    radiusPx: Math.max(0, payload?.radius_px ?? 16),
    heat: Math.max(0, payload?.heat ?? 0),
    fuel: Math.max(0, payload?.fuel ?? 0),
    cold: Math.max(0, payload?.cold ?? 0),
    impulse: Math.max(0, payload?.impulse ?? 0),
    water: finiteOrZero(payload?.water_dose),
    oil: finiteOrZero(payload?.oil_dose),
    lengthPx: finiteOrZero(payload?.length_px),
    durationMs: finiteOrZero(payload?.duration_ms),
  };
}

/** 把一份有限预算平均分给 n 个接收者；n≤0 时不分配。 */
export function splitBudget(total: number, recipients: number): number {
  if (!Number.isFinite(total) || total <= 0 || recipients <= 0) return 0;
  return total / recipients;
}

export interface WaterOnHeatResult {
  /** 被汽化（离开系统）的水量。 */
  vaporizedWater: number;
  /** 未汽化、转为湿度的水量。 */
  residualWater: number;
  /** 汽化消耗的热（温度×热容）。 */
  vaporHeat: number;
  /** 剩余水的显热冷却量（温度×热容）。 */
  coolingHeat: number;
  /** 随蒸汽带走的热，用于生成蒸汽云；为 0 表示不产汽。 */
  steamHeat: number;
  temperatureAfter: number;
}

/**
 * I03：同一份水与同一份热只结算一次。
 * 1. 高于蒸汽阈值的热先汽化水（扣热也扣水）；
 * 2. 剩余水再做显热冷却（只扣热，水留下变湿度）；
 * 3. 温度据此下降，源变冷后再次泼水不会继续免费产汽。
 */
export function splitWaterOnHeat(
  water: number,
  temperature: number,
  heatCapacity: number,
): WaterOnHeatResult {
  const dose = Math.max(0, Number.isFinite(water) ? water : 0);
  const capacity = Math.max(0.0001, heatCapacity);
  const temp = Number.isFinite(temperature) ? temperature : 0;
  const heat = Math.max(0, temp) * capacity;
  const hotHeat = Math.max(0, temp - INTERACTION_PLACEHOLDERS.steamHeatThreshold) * capacity;
  const vaporizedWater = Math.min(dose, hotHeat / INTERACTION_PLACEHOLDERS.vaporHeatPerWater);
  const vaporHeat = vaporizedWater * INTERACTION_PLACEHOLDERS.vaporHeatPerWater;
  const residualWater = dose - vaporizedWater;
  const coolingHeat = Math.min(
    Math.max(0, heat - vaporHeat),
    residualWater * INTERACTION_PLACEHOLDERS.waterCoolingPerUnit,
  );
  const temperatureAfter = temp - (vaporHeat + coolingHeat) / capacity;
  return {
    vaporizedWater,
    residualWater,
    vaporHeat,
    coolingHeat,
    steamHeat: vaporHeat * INTERACTION_PLACEHOLDERS.steamHeatCarryRatio,
    temperatureAfter,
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

/** I07 / 设计 §6.1：落地冲量 = mass × |verticalVelocity|；不与碰撞能量比较。 */
export function landingImpulse(mass: number, verticalVelocity: number): number {
  if (!Number.isFinite(mass) || !Number.isFinite(verticalVelocity)) return 0;
  return Math.max(0, mass) * Math.abs(verticalVelocity);
}

export interface Vec2Like {
  x: number;
  y: number;
}

/**
 * I07：接触前法线相对接近速度。normal 从 A 指向 B；relativeVelocity = vA − vB。
 * 返回值 > 0 表示正在接近；分离或同向擦过返回 0（不产生虚假正面撞击）。
 */
export function normalApproachSpeed(relativeVelocity: Vec2Like, normal: Vec2Like): number {
  const length = Math.hypot(normal.x, normal.y);
  if (!Number.isFinite(length) || length <= 0) return 0;
  const vn = (relativeVelocity.x * normal.x + relativeVelocity.y * normal.y) / length;
  return Number.isFinite(vn) ? Math.max(0, vn) : 0;
}

/** I07：动态体有效质量 m1·m2/(m1+m2)；固定面（m2 为 null/非有限/锚定）使用运动体质量。 */
export function effectiveMass(movingMass: number, otherMass: number | null): number {
  const m1 = Math.max(0.0001, Number.isFinite(movingMass) ? movingMass : 0.0001);
  if (otherMass === null || !Number.isFinite(otherMass) || otherMass <= 0) return m1;
  return (m1 * otherMass) / (m1 + otherMass);
}

/** I07：冲击能量 0.5·m_eff·vn²。 */
export function impactEnergy(effectiveMassValue: number, approachSpeed: number): number {
  const m = Math.max(0, effectiveMassValue);
  const vn = Math.max(0, approachSpeed);
  return 0.5 * m * vn * vn;
}

/**
 * I07：能量超过门槛后线性换算伤害并限幅，取整（与武器整数伤害一致，避免 HP 出现长小数）；
 * 伤害抗性只乘在这里，与冲量无关。
 */
export function impactDamage(energy: number, resistance = 0): number {
  const over = Math.max(0, energy - INTERACTION_PLACEHOLDERS.impactDamageThreshold);
  if (over <= 0) return 0;
  const raw = Math.min(
    INTERACTION_PLACEHOLDERS.impactDamageMax,
    over * INTERACTION_PLACEHOLDERS.impactDamageScale,
  );
  return Math.round(raw * (1 - clamp(resistance, 0, 1)));
}

/** I07：法向冲量 J = (1+e)·m_eff·vn，与伤害分开计算；炸弹冲击触发拿它与 impact_threshold 比较。 */
export function impactImpulse(
  effectiveMassValue: number,
  approachSpeed: number,
  restitution = 0,
): number {
  return (1 + clamp(restitution, 0, 1)) * Math.max(0, effectiveMassValue) * Math.max(0, approachSpeed);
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

/**
 * I07：collision_damage 计算器。mass 为有效质量、speed 为法线接近速度（由调用方按 §6.1 求出），
 * 不再用 mass×speed 近似。
 */
export function collisionDamage(mass: number, speed: number, resistance = 0): number {
  return impactDamage(impactEnergy(mass, speed), resistance);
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