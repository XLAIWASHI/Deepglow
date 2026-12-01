import type {
  ItemDefinition,
  ItemPayload,
  ObjectDefinition,
} from '../../types/gameplay';
import type { RuleEffect, RuleEvent } from '../../types/interaction';
import type { DamageKind } from '../combat/resistance';
import {
  INTERACTION_PLACEHOLDERS,
  attractForce,
  blastDamage,
  blastFalloff,
  clamp,
  collisionDamage,
  freezeBudget,
  frictionMultiplier,
  igniteCheck,
  landingImpulse,
  meltBudget,
  netHeatBudget,
  oilSpread,
  payloadBudget,
  splitBudget,
  splitWaterOnHeat,
  springLaunch,
  steamDamage,
  surfaceHeatTransfer,
  windHeatTransfer,
  type SpringLaunch,
} from './calculators';
import {
  RuleLimiter,
  clampToLimit,
  limitTargets,
  matchingRules,
  orderedEffects,
  ruleLimit,
} from './ruleEngine';
import type { InteractionEntity, RuntimeAttributeValue } from './selector';
import type { OilCell, SurfaceChange, SurfaceGrid, TileCoord } from './surfaceGrid';

export interface ObjectPlacement extends TileCoord {
  objectId: string;
}

export interface RuntimeObjectState {
  definition: ObjectDefinition;
  x: number;
  y: number;
  temperature: number;
  fuelRemaining: number;
  wetness: number;
  oilAmount: number;
  surfaceHeat: number;
  burning: boolean;
  charred: boolean;
  frozen: boolean;
  burningElapsedMs: number;
  statuses: Set<string>;
}

export interface InteractionTickResult {
  charred: string[];
  iceChanges: SurfaceChange[];
}

export interface SteamCloud {
  id: string;
  x: number;
  y: number;
  radiusPx: number;
  heat: number;
  expiresAtMs: number;
}

/** I03：火瓶 payload.fuel 驱动的有限持续火区。heat 是火焰温度（强度），fuel 是有限预算。 */
export interface FireZone {
  id: string;
  x: number;
  y: number;
  radiusPx: number;
  heat: number;
  fuel: number;
  createdAtMs: number;
  expiresAtMs: number;
  ignitions: number;
}

/** I05：冰瓶的 5 秒冷区；后进入且未冻结的活体减速。与冻结时长/冰面寿命分别计时。 */
export interface ColdZone {
  id: string;
  x: number;
  y: number;
  radiusPx: number;
  cold: number;
  createdAtMs: number;
  expiresAtMs: number;
}

/** I05：风瓶沿原投掷方向的有限定向风束；长度在第一堵墙处截断。 */
export interface WindBeam {
  id: string;
  origin: { x: number; y: number };
  direction: { x: number; y: number };
  lengthPx: number;
  widthPx: number;
  impulse: number;
  expiresAtMs: number;
  pushed: string[];
}

export interface ActorRuleEffect {
  targetId: string;
  ruleIds: string[];
  designRuleIds: string[];
  damage: number;
  /** I05：按伤害类别拆分，供场景分别乘伤害抗性；各项之和等于 damage。 */
  damageByKind: Partial<Record<DamageKind, number>>;
  impulse: number;
  statuses: string[];
  wetness: number;
  oilAmount: number;
  surfaceHeat: number;
  frictionMultiplier?: number;
  direction: { x: number; y: number } | null;
}

export interface RuleEffectContext {
  damage?: number;
  impulse?: number;
  heat?: number;
  cold?: number;
  water?: number;
  oil?: number;
  force?: number;
  /** collision_damage：有效质量（设计 §6.1）。 */
  mass?: number;
  /** collision_damage：法线相对接近速度（设计 §6.1）。 */
  speed?: number;
  resistance?: number;
  frictionMultiplier?: number;
  direction?: { x: number; y: number } | null;
}

/** I07：规则去重/上限的执行上下文；不给 limiter 时只执行与时间无关的上限（如 max_damage）。 */
export interface RuleExecutionOptions {
  limiter?: RuleLimiter;
  nowMs?: number;
  eventId?: string;
  /** 区域/接触去重使用的来源 ID；缺省为 source.id。 */
  sourceKey?: string;
}

export interface PayloadReleaseOptions {
  /** I05：原投掷方向；风束沿它释放。 */
  direction?: { x: number; y: number } | null;
}

export interface PayloadReleaseResult {
  ruleIds: string[];
  designRuleIds: string[];
  igniteTargets: string[];
  charredTargets: string[];
  iceChanges: SurfaceChange[];
  wetTargets: string[];
  oiledTargets: string[];
  frozenTargets: string[];
  extinguishedTargets: string[];
  meltedTargets: string[];
  oilTiles: OilCell[];
  steamClouds: SteamCloud[];
  actorEffects: ActorRuleEffect[];
  destroySource: boolean;
  windImpulse: { x: number; y: number } | null;
  fireZones: FireZone[];
  coldZones: ColdZone[];
  windBeams: WindBeam[];
  extinguishedZones: string[];
}

export interface SpringLaunchResult {
  ruleIds: string[];
  designRuleId: string;
  launch: SpringLaunch;
}

export interface LandingResult {
  ruleIds: string[];
  designRuleId: string;
  impulse: number;
}

export interface SteamTickResult {
  ruleIds: string[];
  designRuleIds: string[];
  effects: ActorRuleEffect[];
  expired: string[];
}

export interface AreaRuleResult {
  ruleIds: string[];
  designRuleIds: string[];
  effects: ActorRuleEffect[];
  igniteTargets: string[];
  charredTargets: string[];
}

export interface FireTickResult {
  igniteTargets: string[];
  expired: string[];
  oilConsumed: number;
}

export interface ZoneTickResult {
  ruleIds: string[];
  designRuleIds: string[];
  effects: ActorRuleEffect[];
  expired: string[];
}

export interface CarrierHeatExchange {
  /** 携热物结算后的表面热。 */
  surfaceHeat: number;
  /** 正数：携热物从对象吸热；负数：携热物把热交给对象。 */
  transferred: number;
  ignited: boolean;
  ruleIds: string[];
}

/** 场景注入的墙体视线查询：from→to 之间没有实心墙返回 true。纯逻辑测试可不注入。 */
export type LineClearQuery = (from: { x: number; y: number }, to: { x: number; y: number }) => boolean;

function attributesOfDefinition(
  definition: ItemDefinition | ObjectDefinition,
  state?: RuntimeObjectState,
): Record<string, RuntimeAttributeValue> {
  const attributes: Record<string, RuntimeAttributeValue> = {
    'physical.mass': definition.physical.mass,
    'physical.friction': definition.physical.friction,
    'physical.restitution': definition.physical.restitution,
    'physical.anchored': definition.physical.anchored,
    'physical.impact_threshold': definition.physical.impact_threshold,
    'physical.magnetic_response': definition.physical.magnetic_response,
    'elemental.heat_capacity': definition.elemental.heat_capacity,
    'elemental.flammability': definition.elemental.flammability,
    'elemental.heat_retention': definition.elemental.heat_retention,
    'elemental.wind_exposure': definition.elemental.wind_exposure,
    'initial_state.temperature': definition.initial_state.temperature,
    'initial_state.wetness': definition.initial_state.wetness,
    'initial_state.oil_amount': definition.initial_state.oil_amount,
    'initial_state.surface_heat': definition.initial_state.surface_heat,
  };
  if (definition.elemental.fuel !== undefined) {
    attributes['elemental.fuel'] = definition.elemental.fuel;
  }
  if (state) {
    attributes['elemental.temperature'] = state.temperature;
    attributes['elemental.wetness'] = state.wetness;
    attributes['elemental.oil_amount'] = state.oilAmount;
    attributes['elemental.surface_heat'] = state.surfaceHeat;
    attributes['elemental.fuel'] = Math.max(state.fuelRemaining, state.oilAmount);
  }
  return attributes;
}

export function itemInteractionEntity(
  definition: ItemDefinition,
  x: number,
  y: number,
  payload: ItemPayload | undefined = definition.payload,
  overrides: {
    id?: string;
    tags?: readonly string[];
    states?: InteractionEntity['states'];
    attributes?: Readonly<Record<string, RuntimeAttributeValue>>;
  } = {},
): InteractionEntity {
  return {
    id: overrides.id ?? definition.id,
    tags: overrides.tags ?? definition.tags,
    capabilities: definition.capabilities,
    attributes: { ...attributesOfDefinition(definition), ...overrides.attributes },
    states: overrides.states ?? {},
    position: { x, y },
    ...(payload ? { payload: payload as Readonly<Record<string, number | boolean>> } : {}),
  };
}

export function actorInteractionEntity(
  id: string,
  x: number,
  y: number,
  options: {
    tags: readonly string[];
    capabilities?: InteractionEntity['capabilities'];
    attributes?: Readonly<Record<string, RuntimeAttributeValue>>;
    states?: InteractionEntity['states'];
    payload?: Readonly<Record<string, number | boolean>>;
  },
): InteractionEntity {
  return {
    id,
    tags: [...new Set([...options.tags, 'damageable'])],
    capabilities: options.capabilities ?? {},
    attributes: options.attributes ?? {},
    states: options.states ?? {},
    position: { x, y },
    ...(options.payload ? { payload: options.payload } : {}),
  };
}

export function objectInteractionEntity(state: RuntimeObjectState): InteractionEntity {
  const tags = [...state.definition.tags];
  if (state.burning) tags.push('burning');
  if (state.frozen) tags.push('frozen');
  if (state.wetness > 0) tags.push('wet');
  if (state.oilAmount > 0) tags.push('oiled');
  const states: Record<string, string> = {};
  if (state.burning) states['thermal'] = 'burning';
  else if (state.frozen) states['thermal'] = 'frozen';
  // I04：湿与油可共存。主状态沿用旧口径（有油时为 oiled），完整集合放进 stackedStates。
  const coatings: string[] = [];
  if (state.wetness > 0) coatings.push('wet');
  if (state.oilAmount > 0) coatings.push('oiled');
  const primaryCoating = coatings.at(-1);
  if (primaryCoating) states['coating'] = primaryCoating;
  if (state.statuses.has('slowed')) states['movement_modifier'] = 'slowed';
  if (state.statuses.has('armed')) states['lifecycle'] = 'armed';
  if (state.statuses.has('triggered')) states['lifecycle'] = 'triggered';
  return {
    id: state.definition.id,
    tags: [...new Set(tags)],
    capabilities: state.definition.capabilities,
    attributes: attributesOfDefinition(state.definition, state),
    states,
    ...(coatings.length > 1 ? { stackedStates: { coating: coatings } } : {}),
    position: { x: state.x, y: state.y },
  };
}

/** 计算器 → 伤害类别（I05 伤害抗性按类别生效）。 */
function damageKindOf(effect: RuleEffect): DamageKind {
  switch (effect.calculator_id) {
    case 'steam_damage':
      return 'steam';
    case 'collision_damage':
      return 'impact';
    case 'blast_falloff':
      return 'explosion';
    case 'weapon_damage':
      return 'weapon';
    default:
      return 'generic';
  }
}

function damageForEffect(effect: RuleEffect, context: RuleEffectContext): number {
  switch (effect.calculator_id) {
    case 'steam_damage':
      return steamDamage(context.heat ?? 0, context.resistance ?? 0);
    case 'collision_damage':
      return (
        context.damage ??
        collisionDamage(context.mass ?? 1, context.speed ?? 0, context.resistance ?? 0)
      );
    case 'blast_falloff':
      return context.damage ?? 0;
    case 'weapon_damage':
      return context.damage ?? 0;
    default:
      return context.damage ?? 0;
  }
}

function impulseForEffect(effect: RuleEffect, context: RuleEffectContext): number {
  switch (effect.calculator_id) {
    case 'attract_force':
      return attractForce(
        context.force ?? 0,
        context.damage ?? 0,
        INTERACTION_PLACEHOLDERS.steamRadiusPx * 3,
        1,
      );
    case 'wind_heat_transfer':
      return Math.max(0, context.impulse ?? 0);
    default:
      return Math.max(0, context.impulse ?? 0);
  }
}

function emptyActorEffect(targetId: string, direction: { x: number; y: number } | null): ActorRuleEffect {
  return {
    targetId,
    ruleIds: [],
    designRuleIds: [],
    damage: 0,
    damageByKind: {},
    impulse: 0,
    statuses: [],
    wetness: 0,
    oilAmount: 0,
    surfaceHeat: 0,
    direction,
  };
}

/**
 * 把规则效果翻译成对动态实体（玩家/敌人/投掷物）的可执行结果。
 * I07：匹配后统一执行 dedup（经 limiter）、效果 priority/exclusive_group 与 limits（max_damage/max_speed）。
 */
export function resolveActorRuleEffects(
  event: RuleEvent,
  source: InteractionEntity,
  target: InteractionEntity,
  context: RuleEffectContext = {},
  options: RuleExecutionOptions = {},
): ActorRuleEffect {
  const effect = emptyActorEffect(target.id, context.direction ?? null);
  for (const rule of matchingRules(event, source, target)) {
    if (
      options.limiter &&
      !options.limiter.admit(rule, {
        nowMs: options.nowMs ?? 0,
        sourceId: options.sourceKey ?? source.id,
        targetId: target.id,
        ...(options.eventId ? { eventId: options.eventId } : {}),
      })
    ) {
      continue;
    }
    let ruleDamage = 0;
    const ruleDamageByKind: Partial<Record<DamageKind, number>> = {};
    let ruleImpulse = 0;
    for (const entry of orderedEffects(rule)) {
      if (entry.type === 'damage') {
        const amount = damageForEffect(entry, context);
        ruleDamage += amount;
        const kind = damageKindOf(entry);
        ruleDamageByKind[kind] = (ruleDamageByKind[kind] ?? 0) + amount;
      } else if (entry.type === 'apply_impulse') {
        ruleImpulse += impulseForEffect(entry, context);
      } else if (entry.type === 'apply_status' && entry.state_id) {
        effect.statuses.push(entry.state_id);
      } else if (entry.type === 'change_state' && entry.state_id) {
        effect.statuses.push(entry.state_id);
      } else if (entry.type === 'change_attribute') {
        if (entry.calculator_id === 'surface_heat_transfer') {
          effect.surfaceHeat += surfaceHeatTransfer(
            context.heat ?? 0,
            target.attributes['elemental.heat_retention'] === true ? 1 : 0.8,
          );
        } else if (entry.calculator_id === 'oil_spread') {
          effect.oilAmount += oilSpread(context.oil ?? 0);
        } else if (entry.calculator_id === 'friction_multiplier') {
          effect.frictionMultiplier = frictionMultiplier(
            effect.frictionMultiplier ?? 1,
            context.frictionMultiplier ?? 1,
          );
        }
      } else if (entry.type === 'extinguish') {
        effect.wetness += context.water ?? INTERACTION_PLACEHOLDERS.waterWetnessGain;
      }
    }
    // I07：limits 在规则粒度实际执行。
    const maxDamage = rule.limits?.max_damage;
    if (maxDamage !== undefined && ruleDamage > maxDamage) {
      const scale = ruleDamage > 0 ? maxDamage / ruleDamage : 0;
      for (const kind of Object.keys(ruleDamageByKind) as DamageKind[]) {
        ruleDamageByKind[kind] = (ruleDamageByKind[kind] ?? 0) * scale;
      }
      ruleDamage = maxDamage;
    }
    const maxSpeed = rule.limits?.max_speed;
    if (maxSpeed !== undefined) {
      const mass = Math.max(1, Number(target.attributes['physical.mass'] ?? 1));
      ruleImpulse = Math.min(ruleImpulse, maxSpeed * mass);
    }
    effect.damage += ruleDamage;
    for (const [kind, amount] of Object.entries(ruleDamageByKind) as [DamageKind, number][]) {
      effect.damageByKind[kind] = (effect.damageByKind[kind] ?? 0) + amount;
    }
    effect.impulse += ruleImpulse;
    effect.ruleIds.push(rule.id);
    effect.designRuleIds.push(rule.design_rule_id);
  }
  effect.statuses = [...new Set(effect.statuses)];
  effect.ruleIds = [...new Set(effect.ruleIds)];
  effect.designRuleIds = [...new Set(effect.designRuleIds)];
  return effect;
}

function mergeActorEffects(
  base: ActorRuleEffect,
  next: ActorRuleEffect,
): ActorRuleEffect {
  base.damage += next.damage;
  for (const [kind, amount] of Object.entries(next.damageByKind) as [DamageKind, number][]) {
    base.damageByKind[kind] = (base.damageByKind[kind] ?? 0) + amount;
  }
  base.impulse += next.impulse;
  base.wetness += next.wetness;
  base.oilAmount += next.oilAmount;
  base.surfaceHeat += next.surfaceHeat;
  if (next.frictionMultiplier !== undefined) {
    base.frictionMultiplier = (base.frictionMultiplier ?? 1) * next.frictionMultiplier;
  }
  base.statuses = [...new Set([...base.statuses, ...next.statuses])];
  base.ruleIds = [...new Set([...base.ruleIds, ...next.ruleIds])];
  base.designRuleIds = [...new Set([...base.designRuleIds, ...next.designRuleIds])];
  if (!base.direction && next.direction) base.direction = next.direction;
  return base;
}

const AREA_EVENTS = ['payload_release', 'element_tick', 'collision', 'area_tick', 'force_applied'] as const;

function normalized(vector: { x: number; y: number } | null | undefined): { x: number; y: number } | null {
  if (!vector) return null;
  const length = Math.hypot(vector.x, vector.y);
  if (!Number.isFinite(length) || length <= 0) return null;
  return { x: vector.x / length, y: vector.y / length };
}

/** 纯逻辑交互世界：持有沙盒对象运行态、表面覆盖层、热蒸汽、火区、冷区与风束。 */
export class InteractionWorld {
  private readonly objectStates: RuntimeObjectState[] = [];
  private readonly steam: SteamCloud[] = [];
  private readonly fire: FireZone[] = [];
  private readonly cold: ColdZone[] = [];
  private readonly wind: WindBeam[] = [];
  private steamSequence = 0;
  private zoneSequence = 0;
  private eventSequence = 0;
  /** I02：每朵蒸汽最近一次完成冷却结算的时间；按 elementTickMs 固定步长推进，与帧率无关。 */
  private readonly steamCooledAtMs = new Map<string, number>();
  /** I03：火区按 elementTickMs 固定步长燃烧。 */
  private readonly fireTickedAtMs = new Map<string, number>();
  /** I07：规则去重/冷却的统一执行器。 */
  readonly limiter = new RuleLimiter();
  private lineClear: LineClearQuery | null = null;

  constructor(
    definitions: readonly ObjectDefinition[],
    placements: readonly ObjectPlacement[],
    readonly surface: SurfaceGrid,
    private readonly tileSize: number,
  ) {
    const byId = new Map(definitions.map((definition) => [definition.id, definition]));
    for (const placement of placements) {
      const definition = byId.get(placement.objectId);
      if (!definition) throw new Error(`沙盒对象未登记：${placement.objectId}`);
      this.objectStates.push({
        definition,
        x: placement.x * tileSize + tileSize / 2,
        y: placement.y * tileSize + tileSize / 2,
        temperature: definition.initial_state.temperature,
        fuelRemaining: definition.elemental.fuel ?? 0,
        wetness: definition.initial_state.wetness,
        oilAmount: definition.initial_state.oil_amount,
        surfaceHeat: definition.initial_state.surface_heat,
        burning: false,
        charred: false,
        frozen: false,
        burningElapsedMs: 0,
        statuses: new Set<string>(),
      });
    }
  }

  /** I05：注入墙体视线（场景用地形格）；风束据此截断、不隔墙生效。 */
  setLineClearQuery(query: LineClearQuery | null): void {
    this.lineClear = query;
  }

  private isLineClear(from: { x: number; y: number }, to: { x: number; y: number }): boolean {
    return this.lineClear ? this.lineClear(from, to) : true;
  }

  get objects(): readonly RuntimeObjectState[] {
    return this.objectStates;
  }

  get steamClouds(): readonly SteamCloud[] {
    return this.steam.map((cloud) => ({ ...cloud }));
  }

  get fireZones(): readonly FireZone[] {
    return this.fire.map((zone) => ({ ...zone }));
  }

  get coldZones(): readonly ColdZone[] {
    return this.cold.map((zone) => ({ ...zone }));
  }

  get windBeams(): readonly WindBeam[] {
    return this.wind.map((beam) => ({ ...beam, pushed: [...beam.pushed] }));
  }

  objectState(objectId: string): RuntimeObjectState {
    const state = this.objectStates.find((entry) => entry.definition.id === objectId);
    if (!state) throw new Error(`交互对象未实例化：${objectId}`);
    return state;
  }

  objectEntity(objectId: string): InteractionEntity {
    return objectInteractionEntity(this.objectState(objectId));
  }

  private nextEventId(prefix: string): string {
    this.eventSequence += 1;
    return `${prefix}-${this.eventSequence}`;
  }

  private objectsInRadius(
    center: { x: number; y: number },
    radiusPx: number,
  ): RuntimeObjectState[] {
    const radiusSq = radiusPx * radiusPx;
    return this.objectStates
      .filter((state) => {
        const dx = state.x - center.x;
        const dy = state.y - center.y;
        return dx * dx + dy * dy <= radiusSq;
      })
      .sort(
        (a, b) =>
          Math.hypot(a.x - center.x, a.y - center.y) - Math.hypot(b.x - center.x, b.y - center.y),
      );
  }

  private applyHeatToObject(state: RuntimeObjectState, heat: number): void {
    if (!Number.isFinite(heat) || heat <= 0) return;
    const delta = netHeatBudget(heat, state.wetness, state.definition.elemental.heat_capacity);
    state.temperature = clamp(state.temperature + delta, -100, 100);
  }

  /** 火焰接触：把对象加热到不超过火焰温度（温度是强度，不是可无限叠加的热量）。 */
  private heatTowardFlame(state: RuntimeObjectState, heat: number, flameTemperature: number): void {
    if (!Number.isFinite(heat) || heat <= 0) return;
    if (state.temperature >= flameTemperature) return;
    const delta = netHeatBudget(heat, state.wetness, state.definition.elemental.heat_capacity);
    state.temperature = clamp(Math.min(flameTemperature, state.temperature + delta), -100, 100);
  }

  /** 对象按 rules.json 的 target 选择器逐条结算；不再按对象 ID 写分支。 */
  private applyObjectRules(
    source: InteractionEntity,
    state: RuntimeObjectState,
    event: RuleEvent,
    context: RuleEffectContext,
  ): { ignited: boolean; frozen: boolean; wet: boolean; oiled: boolean; extinguished: boolean } {
    const target = objectInteractionEntity(state);
    const rules = matchingRules(event, source, target);
    let ignited = false;
    let frozen = false;
    let wet = false;
    let oiled = false;
    let extinguished = false;
    // I03：一次结算里水量只入账一次；同一规则的 extinguish + apply_status(wet) 不再各加一份湿度。
    let waterApplied = false;
    const applyWater = (): void => {
      if (waterApplied) return;
      waterApplied = true;
      const gain = context.water ?? INTERACTION_PLACEHOLDERS.waterWetnessGain;
      if (gain <= 0) return;
      state.wetness = clamp(state.wetness + gain, 0, 100);
      state.statuses.add('wet');
      wet = true;
    };
    for (const rule of rules) {
      for (const effect of orderedEffects(rule)) {
        if (effect.type === 'change_state' && effect.state_id === 'burning') {
          if (effect.calculator_id === 'ignite_check') {
            const next = igniteCheck({
              temperature: state.temperature,
              flammability: state.definition.elemental.flammability,
              fuel: Math.max(state.fuelRemaining, state.oilAmount),
              wetness: state.wetness,
            });
            if (next) {
              state.burning = true;
              state.frozen = false;
              state.burningElapsedMs = 0;
              ignited = true;
            }
          }
        } else if (effect.type === 'change_state' && effect.state_id === 'frozen') {
          if (!state.burning) {
            state.frozen = true;
            state.statuses.add('frozen');
            frozen = true;
          }
        } else if (effect.type === 'apply_status' && effect.state_id === 'wet') {
          applyWater();
        } else if (effect.type === 'apply_status' && effect.state_id === 'slowed') {
          state.statuses.add('slowed');
        } else if (effect.type === 'extinguish') {
          if (state.burning) {
            state.burning = false;
            extinguished = true;
          }
          // I04：水只熄火、加湿，不直接扣除油量；油与水独立存在。
          // 扰散火焰（R10 flame_disperse：刀/子弹/滚球/风）不带水，不加湿度。
          if (effect.calculator_id !== 'flame_disperse') applyWater();
        } else if (effect.type === 'change_attribute') {
          if (effect.calculator_id === 'oil_spread') {
            state.oilAmount = clamp(state.oilAmount + oilSpread(context.oil ?? 0), 0, 100);
            state.statuses.add('oiled');
            oiled = true;
          } else if (effect.calculator_id === 'surface_heat_transfer') {
            state.surfaceHeat = clamp(
              state.surfaceHeat + surfaceHeatTransfer(context.heat ?? 0, state.definition.elemental.heat_retention),
              0,
              100,
            );
          } else if (effect.calculator_id === 'melt_budget') {
            state.frozen = false;
            state.statuses.delete('frozen');
            state.temperature = clamp(state.temperature + (context.heat ?? 0) / 2, -100, 100);
          }
        } else if (effect.type === 'activate' && state.definition.tags.includes('detonatable')) {
          state.statuses.add('triggered');
        }
      }
    }
    return { ignited, frozen, wet, oiled, extinguished };
  }

  /** R02/R07/R10/R28 等接触规则：场景把滚动/带热物体贴到对象上时调用。 */
  applyContact(
    source: InteractionEntity,
    objectId: string,
    event: RuleEvent,
    context: RuleEffectContext,
  ): { ignited: boolean; frozen: boolean; wet: boolean; oiled: boolean; extinguished: boolean } {
    return this.applyContactToState(source, this.objectState(objectId), event, context);
  }

  applyContactToState(
    source: InteractionEntity,
    state: RuntimeObjectState,
    event: RuleEvent,
    context: RuleEffectContext,
  ): { ignited: boolean; frozen: boolean; wet: boolean; oiled: boolean; extinguished: boolean } {
    this.applyHeatToObject(state, context.heat ?? 0);
    return this.applyObjectRules(source, state, event, context);
  }

  /** 热对象作为 R28/R09 的来源：燃烧或高于蒸汽阈值时带 heat_source 标签。 */
  private heatSourceEntity(state: RuntimeObjectState): InteractionEntity {
    const entity = objectInteractionEntity(state);
    const hot = state.burning || state.temperature >= INTERACTION_PLACEHOLDERS.steamHeatThreshold;
    return hot ? { ...entity, tags: [...new Set([...entity.tags, 'heat_source'])] } : entity;
  }

  /**
   * I03：携热接触闭环。热从高的一方流向低的一方，转移量从来源扣除：
   * - 对象更热：携热物按 R28 吸热（受表面热上限），对象按热容降温；
   * - 携热物更热：携热物交出一部分表面热，对象按湿度/热容升温，再按 R02 判定点燃。
   * 同一份热不会既留在携热物上又加到对象上。
   */
  exchangeCarrierHeat(
    carrier: InteractionEntity,
    carrierHeat: number,
    carrierRetention: number,
    state: RuntimeObjectState,
    maxSurfaceHeat = 100,
  ): CarrierHeatExchange {
    const capacity = Math.max(0.0001, state.definition.elemental.heat_capacity);
    const objectTemperature = state.burning
      ? Math.max(state.temperature, INTERACTION_PLACEHOLDERS.ignitionTemperature)
      : state.temperature;
    const heat = Math.max(0, carrierHeat);
    const ruleIds: string[] = [];
    if (objectTemperature > heat) {
      const rules = matchingRules('collision', this.heatSourceEntity(state), carrier).filter((rule) =>
        rule.effects.some((effect) => effect.calculator_id === 'surface_heat_transfer'),
      );
      if (rules.length === 0) return { surfaceHeat: heat, transferred: 0, ignited: false, ruleIds };
      ruleIds.push(...rules.map((rule) => rule.id));
      const available = Math.max(0, state.temperature) * capacity;
      const gain = Math.min(
        surfaceHeatTransfer(objectTemperature - heat, carrierRetention),
        Math.max(0, maxSurfaceHeat - heat),
        available,
      );
      if (gain <= 0) return { surfaceHeat: heat, transferred: 0, ignited: false, ruleIds };
      state.temperature = clamp(state.temperature - gain / capacity, -100, 100);
      return { surfaceHeat: heat + gain, transferred: gain, ignited: false, ruleIds };
    }
    if (heat <= 0) return { surfaceHeat: heat, transferred: 0, ignited: false, ruleIds };
    const carrierSource: InteractionEntity = {
      ...carrier,
      tags: [...new Set([...carrier.tags, 'heat_carrier'])],
    };
    const give = Math.min(heat, surfaceHeatTransfer(heat - Math.max(0, objectTemperature), 1));
    if (give <= 0) return { surfaceHeat: heat, transferred: 0, ignited: false, ruleIds };
    this.applyHeatToObject(state, give);
    const result = this.applyObjectRules(carrierSource, state, 'collision', { heat: 0 });
    ruleIds.push(...matchingRules('collision', carrierSource, objectInteractionEntity(state)).map((rule) => rule.id));
    return { surfaceHeat: heat - give, transferred: -give, ignited: result.ignited, ruleIds };
  }

  private applyFlameArea(
    source: InteractionEntity,
    center: { x: number; y: number },
    nowMs: number,
    protectedTile?: TileCoord,
  ): {
    igniteTargets: string[];
    meltedTargets: string[];
    iceChanges: SurfaceChange[];
    zone: FireZone | null;
    suppressed: boolean;
  } {
    const budget = payloadBudget(source.payload);
    const iceChanges = this.surface.meltInRadius(
      center,
      budget.radiusPx,
      budget.heat,
      protectedTile,
    );
    const igniteTargets: string[] = [];
    const meltedTargets: string[] = [];
    const waterAtImpact = this.surface.isWaterAt(
      Math.floor(center.x / this.tileSize),
      Math.floor(center.y / this.tileSize),
    );
    if (waterAtImpact) {
      return { igniteTargets, meltedTargets, iceChanges, zone: null, suppressed: true };
    }
    for (const state of this.objectsInRadius(center, budget.radiusPx)) {
      const ticked = this.applyObjectRules(source, state, 'element_tick', {
        heat: budget.heat,
        cold: budget.cold,
        water: 0,
        oil: 0,
      });
      this.heatTowardFlame(state, budget.heat, budget.heat);
      const touched = this.applyObjectRules(source, state, 'collision', { heat: budget.heat });
      if (ticked.ignited || touched.ignited) igniteTargets.push(state.definition.id);
      if (state.frozen) {
        const result = meltBudget(budget.heat, INTERACTION_PLACEHOLDERS.iceReserveMin);
        if (result.melted) {
          state.frozen = false;
          state.statuses.delete('frozen');
          meltedTargets.push(state.definition.id);
        }
      }
    }
    // I03：payload.fuel 变成有限持续火区，按固定 tick 消耗；fuel 为 0 时不生成。
    let zone: FireZone | null = null;
    if (budget.fuel > 0 && budget.heat > 0) {
      this.zoneSequence += 1;
      // 寿命由燃料决定（耗尽即熄），fireZoneMaxMs 只是硬上限；覆盖油面可在上限内延长燃烧。
      const maxMs = INTERACTION_PLACEHOLDERS.fireZoneMaxMs;
      zone = {
        id: `fire-${this.zoneSequence}`,
        x: center.x,
        y: center.y,
        radiusPx: budget.radiusPx,
        heat: budget.heat,
        fuel: budget.fuel,
        createdAtMs: nowMs,
        expiresAtMs: nowMs + maxMs,
        ignitions: igniteTargets.length,
      };
      this.fire.push(zone);
      this.fireTickedAtMs.set(zone.id, nowMs);
    }
    return { igniteTargets, meltedTargets, iceChanges, zone, suppressed: false };
  }

  private applyColdArea(
    source: InteractionEntity,
    center: { x: number; y: number },
    nowMs: number,
  ): { frozenTargets: string[]; iceChanges: SurfaceChange[]; zone: ColdZone | null } {
    const budget = payloadBudget(source.payload);
    const iceChanges = this.surface.freezeInRadius(center, budget.radiusPx, budget.cold, nowMs);
    const frozenTargets: string[] = [];
    for (const state of this.objectsInRadius(center, budget.radiusPx)) {
      const result = this.applyObjectRules(source, state, 'element_tick', {
        cold: budget.cold,
        heat: 0,
      });
      if (result.frozen) frozenTargets.push(state.definition.id);
    }
    // I05：冷量消掉落点火区（冷与热同一处结算一次）。
    for (let index = this.fire.length - 1; index >= 0; index -= 1) {
      const zone = this.fire[index];
      if (!zone) continue;
      if (Math.hypot(zone.x - center.x, zone.y - center.y) > budget.radiusPx + zone.radiusPx) continue;
      zone.heat = Math.max(0, zone.heat - budget.cold);
      if (zone.heat < INTERACTION_PLACEHOLDERS.ignitionTemperature) this.removeFireZone(index);
    }
    let zone: ColdZone | null = null;
    if (budget.cold > 0) {
      this.zoneSequence += 1;
      zone = {
        id: `cold-${this.zoneSequence}`,
        x: center.x,
        y: center.y,
        radiusPx: budget.radiusPx,
        cold: budget.cold,
        createdAtMs: nowMs,
        expiresAtMs: nowMs + INTERACTION_PLACEHOLDERS.coldZoneDurationMs,
      };
      this.cold.push(zone);
    }
    return { frozenTargets, iceChanges, zone };
  }

  private removeFireZone(index: number): void {
    const [zone] = this.fire.splice(index, 1);
    if (zone) this.fireTickedAtMs.delete(zone.id);
  }

  /**
   * I03：水瓶的 water_dose 是有限水量，平均分给半径内的对象、重叠火区和可被弄湿的活体。
   * 每份水先按 splitWaterOnHeat 汽化高温部分（扣热也扣水，产生有限蒸汽），剩余水冷却并转湿度。
   * 返回每个活体分到的水量，供活体效果使用同一份预算。
   */
  private applyWaterArea(
    source: InteractionEntity,
    center: { x: number; y: number },
    nowMs: number,
    actorShares: number,
  ): {
    wetTargets: string[];
    extinguishedTargets: string[];
    extinguishedZones: string[];
    steamClouds: SteamCloud[];
    actorWater: number;
  } {
    const budget = payloadBudget(source.payload);
    const objects = this.objectsInRadius(center, budget.radiusPx);
    const zones = this.fire.filter(
      (zone) => Math.hypot(zone.x - center.x, zone.y - center.y) <= budget.radiusPx + zone.radiusPx,
    );
    const share = splitBudget(budget.water, objects.length + zones.length + actorShares);
    const wetTargets: string[] = [];
    const extinguishedTargets: string[] = [];
    const extinguishedZones: string[] = [];
    let steamHeat = 0;
    for (const state of objects) {
      const split = splitWaterOnHeat(share, state.temperature, state.definition.elemental.heat_capacity);
      state.temperature = clamp(split.temperatureAfter, -100, 100);
      steamHeat += split.steamHeat;
      const result = this.applyObjectRules(source, state, 'element_tick', {
        water: split.residualWater,
        heat: 0,
      });
      if (result.wet) wetTargets.push(state.definition.id);
      if (result.extinguished) extinguishedTargets.push(state.definition.id);
    }
    for (const zone of zones) {
      const split = splitWaterOnHeat(share, zone.heat, 1);
      steamHeat += split.steamHeat;
      zone.heat = Math.max(0, split.temperatureAfter);
      zone.fuel = Math.max(
        0,
        zone.fuel - split.residualWater * INTERACTION_PLACEHOLDERS.waterFuelSuppressPerUnit,
      );
      if (zone.heat < INTERACTION_PLACEHOLDERS.ignitionTemperature || zone.fuel <= 0) {
        extinguishedZones.push(zone.id);
      }
    }
    for (let index = this.fire.length - 1; index >= 0; index -= 1) {
      const zone = this.fire[index];
      if (zone && extinguishedZones.includes(zone.id)) this.removeFireZone(index);
    }
    const clouds: SteamCloud[] = [];
    if (steamHeat > 0) {
      this.steamSequence += 1;
      const cloud: SteamCloud = {
        id: `steam-${this.steamSequence}`,
        x: center.x,
        y: center.y,
        radiusPx: INTERACTION_PLACEHOLDERS.steamRadiusPx,
        heat: Math.min(INTERACTION_PLACEHOLDERS.steamCloudMaxHeat, steamHeat),
        expiresAtMs: nowMs + INTERACTION_PLACEHOLDERS.steamDurationMs,
      };
      this.steam.push(cloud);
      this.steamCooledAtMs.set(cloud.id, nowMs);
      clouds.push(cloud);
    }
    return { wetTargets, extinguishedTargets, extinguishedZones, steamClouds: clouds, actorWater: share };
  }

  /** I03：油瓶的 oil_dose 平均分给半径内对象与可覆盖地面格，同一份油不复制到每个目标。 */
  private applyOilArea(
    source: InteractionEntity,
    center: { x: number; y: number },
    nowMs: number,
  ): { oiledTargets: string[]; oilTiles: OilCell[]; ruleIds: string[] } {
    const budget = payloadBudget(source.payload);
    const radius = Math.max(16, budget.radiusPx || 32);
    const oiledTargets: string[] = [];
    const ruleIds: string[] = [];
    const objects = this.objectsInRadius(center, radius).filter(
      (state) => matchingRules('payload_release', source, objectInteractionEntity(state)).length > 0,
    );
    const tiles = this.surface.walkableTilesInRadius(center, radius);
    const share = splitBudget(budget.oil, objects.length + tiles.length);
    for (const state of objects) {
      ruleIds.push(
        ...matchingRules('payload_release', source, objectInteractionEntity(state)).map((rule) => rule.id),
      );
      const result = this.applyObjectRules(source, state, 'payload_release', { oil: share });
      if (result.oiled) oiledTargets.push(state.definition.id);
    }
    const oilTiles = this.surface.oilInRadius(
      center,
      radius,
      oilSpread(share),
      nowMs,
      INTERACTION_PLACEHOLDERS.oilDurationMs,
    );
    return { oiledTargets, oilTiles, ruleIds: [...new Set(ruleIds)] };
  }

  /** 风束内某点：返回沿轴距离 t（不在束内返回 null）。 */
  private beamAxisDistance(beam: WindBeam, point: { x: number; y: number }): number | null {
    const rx = point.x - beam.origin.x;
    const ry = point.y - beam.origin.y;
    const t = rx * beam.direction.x + ry * beam.direction.y;
    const perpendicular = Math.abs(rx * beam.direction.y - ry * beam.direction.x);
    if (t < -beam.widthPx / 2 || t > beam.lengthPx) return null;
    if (perpendicular > beam.widthPx / 2) return null;
    if (!this.isLineClear(beam.origin, point)) return null;
    return Math.max(0, t);
  }

  /** 沿方向步进，找到第一堵墙前的有效长度。 */
  private clearLength(origin: { x: number; y: number }, direction: { x: number; y: number }, maxLength: number): number {
    if (!this.lineClear) return maxLength;
    const step = INTERACTION_PLACEHOLDERS.windBeamStepPx;
    let length = 0;
    while (length + step <= maxLength) {
      const next = { x: origin.x + direction.x * (length + step), y: origin.y + direction.y * (length + step) };
      if (!this.isLineClear(origin, next)) break;
      length += step;
    }
    return length;
  }

  /**
   * I05：风瓶在破碎处沿原投掷方向释放有限定向风束。
   * - 长度 = min(payload.length_px, 到第一堵墙的距离)，宽度为工程值；
   * - 束内热源/携热/可燃对象按 R09 只转移有限热：从上风侧热源扣热，平分给下风侧目标；不搬植物；
   * - 推动由 windTick 对束内可移动实体按 R11 结算，每束每目标一次，最多 8 个。
   */
  private applyWindArea(
    source: InteractionEntity,
    center: { x: number; y: number },
    direction: { x: number; y: number } | null | undefined,
    nowMs: number,
  ): { windImpulse: { x: number; y: number } | null; igniteTargets: string[]; ruleIds: string[]; beam: WindBeam | null } {
    const budget = payloadBudget(source.payload);
    if (budget.impulse <= 0) return { windImpulse: null, igniteTargets: [], ruleIds: [], beam: null };
    const axis = normalized(direction) ?? { x: 1, y: 0 };
    const impulse = budget.impulse * INTERACTION_PLACEHOLDERS.windBeamImpulseScale;
    const maxLength = (budget.lengthPx || INTERACTION_PLACEHOLDERS.steamRadiusPx * 3)
      * INTERACTION_PLACEHOLDERS.windBeamLengthScale;
    const length = this.clearLength(center, axis, maxLength);
    this.zoneSequence += 1;
    const beam: WindBeam = {
      id: `wind-${this.zoneSequence}`,
      origin: { x: center.x, y: center.y },
      direction: axis,
      lengthPx: length,
      widthPx: INTERACTION_PLACEHOLDERS.windBeamWidthPx,
      impulse,
      expiresAtMs: nowMs + Math.max(1, budget.durationMs || INTERACTION_PLACEHOLDERS.elementTickMs),
      pushed: [],
    };
    this.wind.push(beam);

    const ruleIds: string[] = [];
    const ignited: string[] = [];
    const inBeam = this.objectStates
      .map((state) => ({ state, t: this.beamAxisDistance(beam, state) }))
      .filter((entry): entry is { state: RuntimeObjectState; t: number } => entry.t !== null)
      .filter((entry) => {
        const rules = matchingRules('force_applied', source, this.heatSourceEntity(entry.state));
        if (rules.length === 0) return false;
        ruleIds.push(...rules.map((rule) => rule.id));
        return true;
      })
      .sort((a, b) => a.t - b.t);
    // 上风侧热源 → 下风侧目标：热量有限、从源扣除。
    for (const { state: hot, t } of inBeam) {
      const sourceTemperature = hot.burning
        ? Math.max(hot.temperature, INTERACTION_PLACEHOLDERS.ignitionTemperature)
        : hot.temperature;
      if (sourceTemperature < INTERACTION_PLACEHOLDERS.steamHeatThreshold) continue;
      const downstream = inBeam.filter((entry) => entry.t > t && entry.state !== hot);
      if (downstream.length === 0) continue;
      const capacity = Math.max(0.0001, hot.definition.elemental.heat_capacity);
      const carried = Math.min(
        windHeatTransfer(beam.impulse, sourceTemperature),
        Math.max(0, hot.temperature) * capacity,
      );
      if (carried <= 0) continue;
      hot.temperature = clamp(hot.temperature - carried / capacity, -100, 100);
      const share = carried / downstream.length;
      for (const { state: target } of downstream) {
        this.heatTowardFlame(target, share, sourceTemperature);
        const result = this.applyObjectRules(this.heatSourceEntity(hot), target, 'element_tick', { heat: 0 });
        if (result.ignited) ignited.push(target.definition.id);
      }
    }
    return {
      windImpulse: { x: axis.x * impulse, y: axis.y * impulse },
      igniteTargets: ignited,
      ruleIds: [...new Set(ruleIds)],
      beam,
    };
  }

  /**
   * I05：风束存活期间推动束内可移动实体（R11 force_applied）。沿轴衰减，墙后不受力，
   * 每束每目标只推一次，总数受 windBeamMaxTargets 限制。
   */
  windTick(source: InteractionEntity, actors: readonly InteractionEntity[], nowMs: number): ZoneTickResult {
    const result: ZoneTickResult = { ruleIds: [], designRuleIds: [], effects: [], expired: [] };
    for (let index = this.wind.length - 1; index >= 0; index -= 1) {
      const beam = this.wind[index];
      if (!beam) continue;
      const remaining = INTERACTION_PLACEHOLDERS.windBeamMaxTargets - beam.pushed.length;
      const candidates = remaining <= 0
        ? []
        : actors
            .filter((actor) => !beam.pushed.includes(actor.id))
            .map((actor) => ({ actor, t: this.beamAxisDistance(beam, actor.position) }))
            .filter((entry): entry is { actor: InteractionEntity; t: number } => entry.t !== null);
      for (const { actor, t } of limitTargets(candidates, remaining, (entry) => entry.t)) {
        const falloff = beam.lengthPx > 0 ? 1 - 0.5 * clamp(t / beam.lengthPx, 0, 1) : 1;
        const effect = resolveActorRuleEffects(
          'force_applied',
          { ...source, id: beam.id, position: beam.origin },
          actor,
          { impulse: beam.impulse * falloff, direction: beam.direction, mass: 0, speed: 0 },
          { limiter: this.limiter, nowMs, eventId: beam.id },
        );
        beam.pushed.push(actor.id);
        if (effect.ruleIds.length === 0) continue;
        // 设计 §6.1「合力先聚合再限幅」：R11 推动与 R09 携热冲量同属一束风，总推力不超过本束冲量。
        effect.impulse = Math.min(effect.impulse, beam.impulse * falloff);
        result.effects.push(effect);
        result.ruleIds.push(...effect.ruleIds);
        result.designRuleIds.push(...effect.designRuleIds);
      }
      if (beam.expiresAtMs <= nowMs) {
        this.wind.splice(index, 1);
        this.limiter.releaseEvent(beam.id);
        result.expired.push(beam.id);
      }
    }
    result.ruleIds = [...new Set(result.ruleIds)];
    result.designRuleIds = [...new Set(result.designRuleIds)];
    return result;
  }

  releasePayload(
    source: InteractionEntity,
    event: RuleEvent,
    center: { x: number; y: number },
    nowMs: number,
    protectedTile?: TileCoord,
    actors: readonly InteractionEntity[] = [],
    options: PayloadReleaseOptions = {},
  ): PayloadReleaseResult {
    const result: PayloadReleaseResult = {
      ruleIds: [],
      designRuleIds: [],
      igniteTargets: [],
      charredTargets: [],
      iceChanges: [],
      wetTargets: [],
      oiledTargets: [],
      frozenTargets: [],
      extinguishedTargets: [],
      meltedTargets: [],
      oilTiles: [],
      steamClouds: [],
      actorEffects: [],
      destroySource: false,
      windImpulse: null,
      fireZones: [],
      coldZones: [],
      windBeams: [],
      extinguishedZones: [],
    };
    const eventId = this.nextEventId(`payload-${source.id}`);
    const budget = payloadBudget(source.payload);
    const actorsInRadius = actors.filter((actor) => {
      const dx = actor.position.x - center.x;
      const dy = actor.position.y - center.y;
      return dx * dx + dy * dy <= budget.radiusPx * budget.radiusPx;
    });
    const isWater = source.tags.includes('water_source');
    // 水预算的活体份额只算真正会被弄湿的活体（R04 匹配）。
    const wettableActors = isWater
      ? actorsInRadius.filter((actor) =>
          matchingRules('element_tick', source, actor).some((rule) =>
            rule.effects.some((effect) => effect.type === 'extinguish'),
          ),
        )
      : [];
    let actorWater = 0;
    let released = false;
    let heatSuppressedByWater = false;
    for (const rule of matchingRules(event, source)) {
      result.ruleIds.push(rule.id);
      result.designRuleIds.push(rule.design_rule_id);
      for (const effect of rule.effects) {
        if (effect.type === 'destroy') {
          result.destroySource = true;
          continue;
        }
        if (effect.type !== 'release_payload' || effect.calculator_id !== 'payload_budget') {
          continue;
        }
        // R01：载荷只释放一次。
        if (released) continue;
        released = true;
        if (source.tags.includes('heat_source')) {
          const area = this.applyFlameArea(source, center, nowMs, protectedTile);
          heatSuppressedByWater = area.suppressed;
          result.igniteTargets.push(...area.igniteTargets);
          result.meltedTargets.push(...area.meltedTargets);
          result.iceChanges.push(...area.iceChanges);
          if (area.zone) result.fireZones.push({ ...area.zone });
        } else if (source.tags.includes('cold_source')) {
          const area = this.applyColdArea(source, center, nowMs);
          result.frozenTargets.push(...area.frozenTargets);
          result.iceChanges.push(...area.iceChanges);
          if (area.zone) result.coldZones.push({ ...area.zone });
        } else if (isWater) {
          const area = this.applyWaterArea(source, center, nowMs, wettableActors.length);
          result.wetTargets.push(...area.wetTargets);
          result.extinguishedTargets.push(...area.extinguishedTargets);
          result.extinguishedZones.push(...area.extinguishedZones);
          result.steamClouds.push(...area.steamClouds);
          actorWater = area.actorWater;
        } else if (source.tags.includes('oil_source')) {
          const area = this.applyOilArea(source, center, nowMs);
          result.oiledTargets.push(...area.oiledTargets);
          result.oilTiles.push(...area.oilTiles);
          result.ruleIds.push(...area.ruleIds);
        } else if (source.tags.includes('wind_source')) {
          const area = this.applyWindArea(source, center, options.direction, nowMs);
          result.windImpulse = area.windImpulse;
          result.igniteTargets.push(...area.igniteTargets);
          result.ruleIds.push(...area.ruleIds);
          if (area.beam) result.windBeams.push({ ...area.beam, pushed: [] });
        }
      }
    }

    if (source.tags.includes('wind_source')) {
      // 风的推动只沿风束结算（windTick），不做径向近似。
      const tick = this.windTick(source, actors, nowMs);
      result.actorEffects.push(...tick.effects);
    } else {
      for (const actor of actorsInRadius) {
        const dx = actor.position.x - center.x;
        const dy = actor.position.y - center.y;
        const length = Math.max(1, Math.hypot(dx, dy));
        const actorEffect = emptyActorEffect(actor.id, { x: dx / length, y: dy / length });
        const water = isWater && wettableActors.includes(actor) ? actorWater : 0;
        for (const areaEvent of AREA_EVENTS) {
          mergeActorEffects(
            actorEffect,
            resolveActorRuleEffects(
              areaEvent,
              source,
              actor,
              {
                heat: heatSuppressedByWater ? 0 : budget.heat,
                cold: budget.cold,
                water,
                oil: budget.oil,
                impulse: budget.impulse,
                direction: { x: dx / length, y: dy / length },
              },
              { limiter: this.limiter, nowMs, eventId },
            ),
          );
        }
        if (actorEffect.ruleIds.length > 0) result.actorEffects.push(actorEffect);
      }
    }
    this.limiter.releaseEvent(eventId);
    result.ruleIds = [...new Set(result.ruleIds)];
    result.designRuleIds = [...new Set(result.designRuleIds)];
    return result;
  }

  /**
   * I03：火区按 elementTickMs 固定步长燃烧：先从覆盖油面汲取燃料（同步扣油），再按速率耗燃料，
   * 释放的热平分给半径内对象（不超过火焰温度），点燃数受 fireZoneMaxIgnitions 限制。
   */
  fireTick(nowMs: number): FireTickResult {
    const result: FireTickResult = { igniteTargets: [], expired: [], oilConsumed: 0 };
    const tickMs = INTERACTION_PLACEHOLDERS.elementTickMs;
    const dt = tickMs / 1000;
    for (let index = this.fire.length - 1; index >= 0; index -= 1) {
      const zone = this.fire[index];
      if (!zone) continue;
      const last = this.fireTickedAtMs.get(zone.id) ?? nowMs;
      const steps = Math.floor(Math.max(0, Math.min(nowMs, zone.expiresAtMs) - last) / tickMs);
      const zoneSource: InteractionEntity = {
        id: zone.id,
        tags: ['heat_source'],
        capabilities: {},
        attributes: { 'elemental.temperature': zone.heat },
        states: { thermal: 'burning' },
        position: { x: zone.x, y: zone.y },
      };
      for (let step = 0; step < steps && zone.fuel > 0; step += 1) {
        const oil = this.surface.consumeOilInRadius(
          zone,
          zone.radiusPx,
          INTERACTION_PLACEHOLDERS.fireZoneOilPerSecond * dt,
        );
        zone.fuel += oil;
        result.oilConsumed += oil;
        const burned = Math.min(zone.fuel, INTERACTION_PLACEHOLDERS.fireZoneFuelPerSecond * dt);
        zone.fuel -= burned;
        const targets = this.objectsInRadius(zone, zone.radiusPx).filter((state) => !state.charred);
        const share = splitBudget(burned * INTERACTION_PLACEHOLDERS.fireZoneHeatPerFuel, targets.length);
        for (const state of targets) {
          this.heatTowardFlame(state, share, zone.heat);
          if (state.burning || zone.ignitions >= INTERACTION_PLACEHOLDERS.fireZoneMaxIgnitions) continue;
          const ticked = this.applyObjectRules(zoneSource, state, 'element_tick', { heat: 0 });
          if (ticked.ignited) {
            zone.ignitions += 1;
            result.igniteTargets.push(state.definition.id);
          }
        }
      }
      this.fireTickedAtMs.set(zone.id, last + steps * tickMs);
      if (zone.fuel <= 0 || zone.expiresAtMs <= nowMs) {
        this.removeFireZone(index);
        result.expired.push(zone.id);
      }
    }
    return result;
  }

  /**
   * I05：冷区 5 秒。存活期间对进入半径、未冻结的活体按 R08（area_tick，interval_ms=500）施加减速；
   * 冻结中的目标被 not_states 排除。到期移除，不改冻结时长与冰面寿命。
   */
  coldTick(actors: readonly InteractionEntity[], nowMs: number): ZoneTickResult {
    const result: ZoneTickResult = { ruleIds: [], designRuleIds: [], effects: [], expired: [] };
    for (let index = this.cold.length - 1; index >= 0; index -= 1) {
      const zone = this.cold[index];
      if (!zone) continue;
      if (zone.expiresAtMs <= nowMs) {
        this.cold.splice(index, 1);
        result.expired.push(zone.id);
        continue;
      }
      const source: InteractionEntity = {
        id: zone.id,
        tags: ['cold_zone'],
        capabilities: {},
        attributes: {},
        states: {},
        position: { x: zone.x, y: zone.y },
        payload: { cold: zone.cold, radius_px: zone.radiusPx },
      };
      for (const actor of actors) {
        const dx = actor.position.x - zone.x;
        const dy = actor.position.y - zone.y;
        if (dx * dx + dy * dy > zone.radiusPx * zone.radiusPx) continue;
        const effect = resolveActorRuleEffects(
          'area_tick',
          source,
          actor,
          { cold: zone.cold },
          { limiter: this.limiter, nowMs },
        );
        if (effect.ruleIds.length === 0) continue;
        result.effects.push(effect);
        result.ruleIds.push(...effect.ruleIds);
        result.designRuleIds.push(...effect.designRuleIds);
      }
    }
    result.ruleIds = [...new Set(result.ruleIds)];
    result.designRuleIds = [...new Set(result.designRuleIds)];
    return result;
  }

  /**
   * R29：蒸汽区域按 area_tick 结算；伤害只在场景应用到玩家/敌人。
   * I07：每目标间隔由 R29 limits.interval_ms 经 limiter 执行；多朵蒸汽共用同一来源键，不叠伤害。
   */
  steamTick(actors: readonly InteractionEntity[], nowMs: number): SteamTickResult {
    const result: SteamTickResult = {
      ruleIds: [],
      designRuleIds: [],
      effects: [],
      expired: [],
    };
    for (let index = this.steam.length - 1; index >= 0; index -= 1) {
      const cloud = this.steam[index];
      if (!cloud) continue;
      if (cloud.expiresAtMs <= nowMs) {
        this.steam.splice(index, 1);
        this.steamCooledAtMs.delete(cloud.id);
        result.expired.push(cloud.id);
        continue;
      }
      const source: InteractionEntity = {
        id: cloud.id,
        tags: ['steam_source'],
        capabilities: {},
        attributes: { 'elemental.temperature': 70 },
        states: { thermal: 'scalded' },
        position: { x: cloud.x, y: cloud.y },
        payload: { heat: cloud.heat, radius_px: cloud.radiusPx },
      };
      for (const actor of actors) {
        const dx = actor.position.x - cloud.x;
        const dy = actor.position.y - cloud.y;
        if (dx * dx + dy * dy > cloud.radiusPx * cloud.radiusPx) continue;
        if (cloud.heat <= 0) continue;
        const effect = resolveActorRuleEffects(
          'area_tick',
          source,
          actor,
          { heat: cloud.heat, direction: { x: dx, y: dy } },
          { limiter: this.limiter, nowMs, sourceKey: 'steam_area' },
        );
        if (effect.ruleIds.length > 0) {
          result.effects.push(effect);
          result.ruleIds.push(...effect.ruleIds);
          result.designRuleIds.push(...effect.designRuleIds);
        }
      }
      this.coolSteam(cloud, nowMs);
    }
    result.ruleIds = [...new Set(result.ruleIds)];
    result.designRuleIds = [...new Set(result.designRuleIds)];
    return result;
  }

  /** I02：按固定 elementTickMs 步长衰减蒸汽热量；不足一步的时间留到下次，结果不随帧率变化。 */
  private coolSteam(cloud: SteamCloud, nowMs: number): void {
    const tickMs = INTERACTION_PLACEHOLDERS.elementTickMs;
    const last = this.steamCooledAtMs.get(cloud.id) ?? nowMs;
    if (!this.steamCooledAtMs.has(cloud.id)) this.steamCooledAtMs.set(cloud.id, nowMs);
    const steps = Math.floor(Math.max(0, nowMs - last) / tickMs);
    if (steps <= 0) return;
    const perStep = (INTERACTION_PLACEHOLDERS.steamCoolingPerSecond * tickMs) / 1000;
    cloud.heat = Math.max(0, cloud.heat - perStep * steps);
    this.steamCooledAtMs.set(cloud.id, last + steps * tickMs);
  }

  /** R16：爆炸半径内按距离衰减伤害与冲量；I07：执行 max_radius_px / max_targets。场景负责应用和连锁。 */
  blastAt(
    source: InteractionEntity,
    center: { x: number; y: number },
    radiusPx: number,
    impulse: number,
    actors: readonly InteractionEntity[],
  ): AreaRuleResult {
    const result: AreaRuleResult = {
      ruleIds: [],
      designRuleIds: [],
      effects: [],
      igniteTargets: [],
      charredTargets: [],
    };
    const radius = clampToLimit(radiusPx, ruleLimit('R16', 'max_radius_px'));
    // I23：爆炸按半径形状 + 实际墙体遮挡，不隔墙生效。
    const inRange = actors.filter(
      (actor) =>
        Math.hypot(actor.position.x - center.x, actor.position.y - center.y) <= radius &&
        this.isLineClear(center, actor.position),
    );
    const limited = limitTargets(inRange, ruleLimit('R16', 'max_targets'), (actor) =>
      Math.hypot(actor.position.x - center.x, actor.position.y - center.y),
    );
    for (const actor of limited) {
      const distance = Math.hypot(actor.position.x - center.x, actor.position.y - center.y);
      const effect = resolveActorRuleEffects('state_changed', source, actor, {
        damage: blastDamage(distance, radius),
        impulse: blastFalloff(impulse, distance, radius),
        heat: 50,
        direction:
          distance === 0
            ? { x: 0, y: -1 }
            : { x: (actor.position.x - center.x) / distance, y: (actor.position.y - center.y) / distance },
      });
      if (effect.ruleIds.length > 0) {
        result.effects.push(effect);
        result.ruleIds.push(...effect.ruleIds);
        result.designRuleIds.push(...effect.designRuleIds);
      }
    }
    for (const state of this.objectsInRadius(center, radius)) {
      if (!this.isLineClear(center, state)) continue;
      this.applyHeatToObject(state, 50);
      const object = objectInteractionEntity(state);
      const effect = resolveActorRuleEffects('state_changed', source, object, {
        damage: blastDamage(Math.hypot(state.x - center.x, state.y - center.y), radius),
        heat: 50,
        impulse,
      });
      if (effect.ruleIds.length > 0) {
        if (effect.statuses.includes('burning') && !state.burning) {
          state.burning = true;
          result.igniteTargets.push(state.definition.id);
        }
        if (state.burning) result.igniteTargets.push(state.definition.id);
      }
    }
    result.ruleIds = [...new Set(result.ruleIds)];
    result.designRuleIds = [...new Set(result.designRuleIds)];
    result.igniteTargets = [...new Set(result.igniteTargets)];
    return result;
  }

  /** R17/R18：磁铁按间隔吸引；足够近时锁定并停止加速。 */
  attractTick(
    source: InteractionEntity,
    center: { x: number; y: number },
    radiusPx: number,
    actors: readonly InteractionEntity[],
    forceScale = 1,
  ): AreaRuleResult {
    const result: AreaRuleResult = {
      ruleIds: [],
      designRuleIds: [],
      effects: [],
      igniteTargets: [],
      charredTargets: [],
    };
    const force =
      Number(source.payload?.['attraction'] === true ? 260 : 0) * Math.max(0, forceScale);
    for (const actor of actors) {
      if (actor.id === source.id) continue;
      const distance = Math.hypot(actor.position.x - center.x, actor.position.y - center.y);
      if (distance > radiusPx) continue;
      // I23：磁吸受墙体遮挡。
      if (!this.isLineClear(center, actor.position)) continue;
      const effect = resolveActorRuleEffects('area_tick', source, actor, {
        force,
        damage: distance,
        mass: Number(actor.attributes['physical.mass'] ?? 1),
        impulse: force * Math.max(0, 1 - distance / radiusPx),
        direction: distance === 0 ? { x: 0, y: 0 } : { x: (center.x - actor.position.x) / distance, y: (center.y - actor.position.y) / distance },
      });
      if (effect.ruleIds.length > 0) {
        result.effects.push(effect);
        result.ruleIds.push(...effect.ruleIds);
        result.designRuleIds.push(...effect.designRuleIds);
      }
    }
    result.ruleIds = [...new Set(result.ruleIds)];
    result.designRuleIds = [...new Set(result.designRuleIds)];
    return result;
  }

  /** R21：径向冲量；对象不移动，动态实体由场景应用。I07：执行 max_radius_px / max_targets。 */
  repulsionAt(
    source: InteractionEntity,
    center: { x: number; y: number },
    radiusPx: number,
    impulse: number,
    actors: readonly InteractionEntity[],
  ): AreaRuleResult {
    const result: AreaRuleResult = {
      ruleIds: [],
      designRuleIds: [],
      effects: [],
      igniteTargets: [],
      charredTargets: [],
    };
    const radius = clampToLimit(radiusPx, ruleLimit('R21', 'max_radius_px'));
    // I23：斥力按半径形状 + 实际墙体遮挡，不隔墙推动。
    const inRange = actors.filter(
      (actor) =>
        Math.hypot(actor.position.x - center.x, actor.position.y - center.y) <= radius &&
        this.isLineClear(center, actor.position),
    );
    for (const actor of limitTargets(inRange, ruleLimit('R21', 'max_targets'), (entry) =>
      Math.hypot(entry.position.x - center.x, entry.position.y - center.y),
    )) {
      const distance = Math.hypot(actor.position.x - center.x, actor.position.y - center.y);
      const effect = resolveActorRuleEffects('timer_expired', source, actor, {
        impulse: blastFalloff(impulse, distance, radius),
        direction: distance === 0 ? { x: 0, y: -1 } : { x: (actor.position.x - center.x) / distance, y: (actor.position.y - center.y) / distance },
      });
      if (effect.ruleIds.length > 0) {
        result.effects.push(effect);
        result.ruleIds.push(...effect.ruleIds);
        result.designRuleIds.push(...effect.designRuleIds);
      }
    }
    result.ruleIds = [...new Set(result.ruleIds)];
    result.designRuleIds = [...new Set(result.designRuleIds)];
    return result;
  }

  /** R22：轻目标拉近；锚定/重目标反向拉玩家（反向由场景处理）。 */
  tetherTo(
    source: InteractionEntity,
    target: InteractionEntity,
    force: number,
  ): ActorRuleEffect {
    const anchored = target.attributes['physical.anchored'] === true;
    const mass = Number(target.attributes['physical.mass'] ?? 1);
    const effect = resolveActorRuleEffects('projectile_hit', source, target, {
      force,
      mass,
      impulse: anchored ? 0 : Math.min(900, force / Math.max(1, mass)),
      direction:
        target.position.x === source.position.x && target.position.y === source.position.y
          ? { x: 0, y: 0 }
          : {
              x: (source.position.x - target.position.x) /
                Math.max(1, Math.hypot(source.position.x - target.position.x, source.position.y - target.position.y)),
              y: (source.position.y - target.position.y) /
                Math.max(1, Math.hypot(source.position.x - target.position.x, source.position.y - target.position.y)),
            },
    });
    if (anchored) {
      effect.direction = effect.direction
        ? { x: -effect.direction.x, y: -effect.direction.y }
        : null;
    }
    return effect;
  }

  /**
   * 对象元素状态推进。I03：燃烧先烧表面油（油派生燃料同步扣油），再烧材料燃料；
   * 两者都耗尽才熄灭，只有烧掉了材料燃料的对象标记 charred。
   */
  tick(deltaMs: number, nowMs: number, protectedTile?: TileCoord): InteractionTickResult {
    const charred: string[] = [];
    const deltaSeconds = Math.max(0, deltaMs) / 1000;
    for (const state of this.objectStates) {
      if (state.burning) {
        state.burningElapsedMs += Math.max(0, deltaMs);
        let demand = INTERACTION_PLACEHOLDERS.burnFuelPerSecond * deltaSeconds;
        const oilBurn = Math.min(state.oilAmount, demand);
        state.oilAmount -= oilBurn;
        demand -= oilBurn;
        if (state.oilAmount <= 0) state.statuses.delete('oiled');
        state.fuelRemaining = Math.max(0, state.fuelRemaining - demand);
        state.temperature = Math.max(state.temperature, INTERACTION_PLACEHOLDERS.ignitionTemperature);
        const exhausted = state.fuelRemaining <= 0 && state.oilAmount <= 0;
        if (exhausted || state.burningElapsedMs >= INTERACTION_PLACEHOLDERS.burnMaxMs) {
          state.burning = false;
          const hadMaterialFuel = (state.definition.elemental.fuel ?? 0) > 0;
          if (hadMaterialFuel) {
            state.charred = true;
            state.fuelRemaining = 0;
            charred.push(state.definition.id);
          }
        }
      } else if (!state.charred && state.temperature > 0) {
        state.temperature = Math.max(0, state.temperature - 4 * deltaSeconds);
      }
      if (state.surfaceHeat > 0 && !state.burning) {
        state.surfaceHeat = Math.max(0, state.surfaceHeat - 2 * deltaSeconds);
      }
      if (state.wetness > 0) {
        state.wetness = Math.max(0, state.wetness - 6 * deltaSeconds);
        if (state.wetness === 0) state.statuses.delete('wet');
      }
      if (state.oilAmount > 0 && !state.burning) {
        state.oilAmount = Math.max(0, state.oilAmount - 0.5 * deltaSeconds);
        if (state.oilAmount === 0) state.statuses.delete('oiled');
      }
    }
    const iceChanges = this.surface.expire(nowMs, protectedTile);
    return { charred, iceChanges };
  }

  /** R19：弹簧是来源，被弹对象是目标；冷却来自对象的 retrigger_ms。 */
  springLaunchFor(
    itemSource: InteractionEntity,
    springObjectId: string,
  ): SpringLaunchResult | null {
    return this.springLaunchEntities(this.objectEntity(springObjectId), itemSource, this.objectState(springObjectId).definition.component_params);
  }

  /** 场景放置的 spring_shroom 没有 ObjectDefinition，用 payload 桥接同一规则。 */
  springLaunchEntities(
    springEntity: InteractionEntity,
    itemSource: InteractionEntity,
    params?: { spring_impulse?: number; vertical_velocity?: number; gravity?: number; retrigger_ms?: number },
  ): SpringLaunchResult | null {
    const rule = matchingRules('collision', springEntity, itemSource).find((entry) =>
      entry.effects.some(
        (effect) => effect.type === 'launch' && effect.calculator_id === 'spring_launch',
      ),
    );
    if (!rule) return null;
    return {
      ruleIds: [rule.id],
      designRuleId: rule.design_rule_id,
      launch: springLaunch(params),
    };
  }

  /**
   * R20：落地事件只由 rules.json 的 apply_impulse/landing_impulse 结算。
   * I07 / 设计 §6.1：落地冲量 = 质量 × |触地竖直速度|（质量取实体 physical.mass）。
   */
  resolveLanding(
    source: InteractionEntity,
    verticalVelocity: number,
  ): LandingResult | null {
    const ruleIds: string[] = [];
    let designRuleId = '';
    let impulse = 0;
    const mass = Number(source.attributes['physical.mass'] ?? 1);
    for (const rule of matchingRules('landed', source)) {
      for (const effect of rule.effects) {
        if (effect.type !== 'apply_impulse' || effect.calculator_id !== 'landing_impulse') {
          continue;
        }
        impulse += landingImpulse(mass, verticalVelocity);
        ruleIds.push(rule.id);
        if (!designRuleId) designRuleId = rule.design_rule_id;
      }
    }
    return ruleIds.length > 0 ? { ruleIds, designRuleId, impulse } : null;
  }

  freezeReserveFor(cold: number): number {
    return freezeBudget(cold);
  }

}
