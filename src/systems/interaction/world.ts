import type {
  ItemDefinition,
  ItemPayload,
  ObjectDefinition,
} from '../../types/gameplay';
import type { RuleEffect, RuleEvent } from '../../types/interaction';
import {
  INTERACTION_PLACEHOLDERS,
  attractForce,
  blastDamage,
  blastFalloff,
  clamp,
  collisionDamage,
  consumedSteamBudget,
  freezeBudget,
  igniteCheck,
  landingImpulse,
  meltBudget,
  netHeatBudget,
  oilSpread,
  payloadBudget,
  springLaunch,
  steamDamage,
  surfaceHeatTransfer,
  type SpringLaunch,
} from './calculators';
import { matchingRules } from './ruleEngine';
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

export interface ActorRuleEffect {
  targetId: string;
  ruleIds: string[];
  designRuleIds: string[];
  damage: number;
  impulse: number;
  statuses: string[];
  wetness: number;
  oilAmount: number;
  surfaceHeat: number;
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
  mass?: number;
  speed?: number;
  resistance?: number;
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
  if (state.wetness > 0) states['coating'] = 'wet';
  if (state.oilAmount > 0) states['coating'] = 'oiled';
  if (state.statuses.has('slowed')) states['movement_modifier'] = 'slowed';
  if (state.statuses.has('armed')) states['lifecycle'] = 'armed';
  if (state.statuses.has('triggered')) states['lifecycle'] = 'triggered';
  return {
    id: state.definition.id,
    tags: [...new Set(tags)],
    capabilities: state.definition.capabilities,
    attributes: attributesOfDefinition(state.definition, state),
    states,
    position: { x: state.x, y: state.y },
  };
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

/** 把规则效果翻译成对动态实体（玩家/敌人/投掷物）的可执行结果。 */
export function resolveActorRuleEffects(
  event: RuleEvent,
  source: InteractionEntity,
  target: InteractionEntity,
  context: RuleEffectContext = {},
): ActorRuleEffect {
  const effect: ActorRuleEffect = {
    targetId: target.id,
    ruleIds: [],
    designRuleIds: [],
    damage: 0,
    impulse: 0,
    statuses: [],
    wetness: 0,
    oilAmount: 0,
    surfaceHeat: 0,
    direction: context.direction ?? null,
  };
  for (const rule of matchingRules(event, source, target)) {
    for (const entry of rule.effects) {
      if (entry.type === 'damage') {
        effect.damage += damageForEffect(entry, context);
      } else if (entry.type === 'apply_impulse') {
        effect.impulse += impulseForEffect(entry, context);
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
        }
      } else if (entry.type === 'extinguish') {
        effect.wetness += context.water ?? INTERACTION_PLACEHOLDERS.waterWetnessGain;
      }
    }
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
  base.impulse += next.impulse;
  base.wetness += next.wetness;
  base.oilAmount += next.oilAmount;
  base.surfaceHeat += next.surfaceHeat;
  base.statuses = [...new Set([...base.statuses, ...next.statuses])];
  base.ruleIds = [...new Set([...base.ruleIds, ...next.ruleIds])];
  base.designRuleIds = [...new Set([...base.designRuleIds, ...next.designRuleIds])];
  if (!base.direction && next.direction) base.direction = next.direction;
  return base;
}

function resolveAreaActorEffect(
  source: InteractionEntity,
  actor: InteractionEntity,
  context: RuleEffectContext,
): ActorRuleEffect {
  const merged: ActorRuleEffect = {
    targetId: actor.id,
    ruleIds: [],
    designRuleIds: [],
    damage: 0,
    impulse: 0,
    statuses: [],
    wetness: 0,
    oilAmount: 0,
    surfaceHeat: 0,
    direction: context.direction ?? null,
  };
  for (const event of ['payload_release', 'element_tick', 'collision', 'area_tick', 'force_applied'] as const) {
    mergeActorEffects(merged, resolveActorRuleEffects(event, source, actor, context));
  }
  return merged;
}

/** 纯逻辑交互世界：持有沙盒对象运行态、表面覆盖层与热蒸汽。 */
export class InteractionWorld {
  private readonly objectStates: RuntimeObjectState[] = [];
  private readonly steam: SteamCloud[] = [];
  private steamSequence = 0;

  constructor(
    definitions: readonly ObjectDefinition[],
    placements: readonly ObjectPlacement[],
    readonly surface: SurfaceGrid,
    tileSize: number,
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

  get objects(): readonly RuntimeObjectState[] {
    return this.objectStates;
  }

  get steamClouds(): readonly SteamCloud[] {
    return this.steam.map((cloud) => ({ ...cloud }));
  }

  objectState(objectId: string): RuntimeObjectState {
    const state = this.objectStates.find((entry) => entry.definition.id === objectId);
    if (!state) throw new Error(`交互对象未实例化：${objectId}`);
    return state;
  }

  objectEntity(objectId: string): InteractionEntity {
    return objectInteractionEntity(this.objectState(objectId));
  }

  private objectsInRadius(
    center: { x: number; y: number },
    radiusPx: number,
  ): RuntimeObjectState[] {
    const radiusSq = radiusPx * radiusPx;
    return this.objectStates.filter((state) => {
      const dx = state.x - center.x;
      const dy = state.y - center.y;
      return dx * dx + dy * dy <= radiusSq;
    });
  }

  private applyHeatToObject(state: RuntimeObjectState, heat: number): void {
    if (!Number.isFinite(heat) || heat <= 0) return;
    const delta = netHeatBudget(heat, state.wetness, state.definition.elemental.heat_capacity);
    state.temperature = clamp(state.temperature + delta, -100, 100);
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
    for (const rule of rules) {
      for (const effect of rule.effects) {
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
          state.wetness = clamp(state.wetness + INTERACTION_PLACEHOLDERS.waterWetnessGain, 0, 100);
          state.statuses.add('wet');
          wet = true;
        } else if (effect.type === 'apply_status' && effect.state_id === 'slowed') {
          state.statuses.add('slowed');
        } else if (effect.type === 'extinguish') {
          if (state.burning) {
            state.burning = false;
            extinguished = true;
          }
          state.wetness = clamp(state.wetness + INTERACTION_PLACEHOLDERS.waterWetnessGain / 2, 0, 100);
          if (state.oilAmount > 0) state.oilAmount = Math.max(0, state.oilAmount - 5);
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

  private applyFlameArea(
    source: InteractionEntity,
    center: { x: number; y: number },
    protectedTile?: TileCoord,
  ): {
    igniteTargets: string[];
    meltedTargets: string[];
    iceChanges: SurfaceChange[];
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
    for (const state of this.objectsInRadius(center, budget.radiusPx)) {
      const ticked = this.applyObjectRules(source, state, 'element_tick', {
        heat: budget.heat,
        cold: budget.cold,
        water: 0,
        oil: 0,
      });
      this.applyHeatToObject(state, budget.heat);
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
    return { igniteTargets, meltedTargets, iceChanges };
  }

  private applyColdArea(
    source: InteractionEntity,
    center: { x: number; y: number },
    nowMs: number,
  ): { frozenTargets: string[]; iceChanges: SurfaceChange[] } {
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
    return { frozenTargets, iceChanges };
  }

  private applyWaterArea(
    source: InteractionEntity,
    center: { x: number; y: number },
    nowMs: number,
  ): {
    wetTargets: string[];
    extinguishedTargets: string[];
    steamClouds: SteamCloud[];
  } {
    const budget = payloadBudget(source.payload);
    const wetTargets: string[] = [];
    const extinguishedTargets: string[] = [];
    let hot = 0;
    for (const state of this.objectsInRadius(center, budget.radiusPx)) {
      hot = Math.max(hot, state.temperature, state.burning ? 70 : 0);
      const result = this.applyObjectRules(source, state, 'element_tick', {
        water: budget.heat + budget.cold,
        heat: state.temperature,
      });
      if (result.wet) wetTargets.push(state.definition.id);
      if (result.extinguished) extinguishedTargets.push(state.definition.id);
    }
    const clouds: SteamCloud[] = [];
    if (hot >= INTERACTION_PLACEHOLDERS.steamHeatThreshold) {
      const consumed = consumedSteamBudget(60, hot);
      if (consumed > 0) {
        this.steamSequence += 1;
        const cloud: SteamCloud = {
          id: `steam-${this.steamSequence}`,
          x: center.x,
          y: center.y,
          radiusPx: INTERACTION_PLACEHOLDERS.steamRadiusPx,
          heat: consumed,
          expiresAtMs: nowMs + INTERACTION_PLACEHOLDERS.steamDurationMs,
        };
        this.steam.push(cloud);
        clouds.push(cloud);
      }
    }
    return { wetTargets, extinguishedTargets, steamClouds: clouds };
  }

  private applyOilArea(
    source: InteractionEntity,
    center: { x: number; y: number },
    nowMs: number,
  ): { oiledTargets: string[]; oilTiles: OilCell[]; ruleIds: string[] } {
    const payload = source.payload ?? {};
    const dose = Number(payload['oil_dose'] ?? 0);
    const radius = Math.max(16, Number(payload['radius_px'] ?? 32));
    const oiledTargets: string[] = [];
    const ruleIds: string[] = [];
    for (const state of this.objectsInRadius(center, radius)) {
      const rules = matchingRules('payload_release', source, objectInteractionEntity(state));
      if (rules.length === 0) continue;
      ruleIds.push(...rules.map((rule) => rule.id));
      const result = this.applyObjectRules(source, state, 'payload_release', {
        oil: dose,
      });
      if (result.oiled) oiledTargets.push(state.definition.id);
    }
    const oilTiles = this.surface.oilInRadius(
      center,
      radius,
      oilSpread(dose),
      nowMs,
      INTERACTION_PLACEHOLDERS.oilDurationMs,
    );
    return { oiledTargets, oilTiles, ruleIds: [...new Set(ruleIds)] };
  }

  private applyWindArea(
    source: InteractionEntity,
    center: { x: number; y: number },
    _event: RuleEvent,
  ): { windImpulse: { x: number; y: number } | null; igniteTargets: string[]; ruleIds: string[] } {
    const impulse = Number(source.payload?.['impulse'] ?? 0);
    if (impulse <= 0) return { windImpulse: null, igniteTargets: [], ruleIds: [] };
    const heat = this.objectStates.reduce((max, state) => Math.max(max, state.temperature), 0);
    const ignited: string[] = [];
    const ruleIds: string[] = [];
    for (const state of this.objectStates) {
      const rules = matchingRules('force_applied', source, objectInteractionEntity(state));
      if (rules.length === 0) continue;
      ruleIds.push(...rules.map((rule) => rule.id));
      this.applyObjectRules(source, state, 'force_applied', { impulse, heat });
      if (state.burning) ignited.push(state.definition.id);
    }
    return {
      windImpulse: {
        x: heat > 0 ? (center.x >= 0 ? 1 : -1) * impulse : 0,
        y: 0,
      },
      igniteTargets: ignited,
      ruleIds: [...new Set(ruleIds)],
    };
  }

  releasePayload(
    source: InteractionEntity,
    event: RuleEvent,
    center: { x: number; y: number },
    nowMs: number,
    protectedTile?: TileCoord,
    actors: readonly InteractionEntity[] = [],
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
    };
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
        if (source.tags.includes('heat_source')) {
          const area = this.applyFlameArea(source, center, protectedTile);
          result.igniteTargets.push(...area.igniteTargets);
          result.meltedTargets.push(...area.meltedTargets);
          result.iceChanges.push(...area.iceChanges);
        } else if (source.tags.includes('cold_source')) {
          const area = this.applyColdArea(source, center, nowMs);
          result.frozenTargets.push(...area.frozenTargets);
          result.iceChanges.push(...area.iceChanges);
        } else if (source.tags.includes('water_source')) {
          const area = this.applyWaterArea(source, center, nowMs);
          result.wetTargets.push(...area.wetTargets);
          result.extinguishedTargets.push(...area.extinguishedTargets);
          result.steamClouds.push(...area.steamClouds);
        } else if (source.tags.includes('oil_source')) {
          const area = this.applyOilArea(source, center, nowMs);
          result.oiledTargets.push(...area.oiledTargets);
          result.oilTiles.push(...area.oilTiles);
          result.ruleIds.push(...area.ruleIds);
        } else if (source.tags.includes('wind_source')) {
          const area = this.applyWindArea(source, center, event);
          result.windImpulse = area.windImpulse;
          result.igniteTargets.push(...area.igniteTargets);
          result.ruleIds.push(...area.ruleIds);
        }
      }
    }

    const budget = payloadBudget(source.payload);
    for (const actor of actors) {
      const dx = actor.position.x - center.x;
      const dy = actor.position.y - center.y;
      if (dx * dx + dy * dy > budget.radiusPx * budget.radiusPx) continue;
      const length = Math.max(1, Math.hypot(dx, dy));
      const actorEffect = resolveAreaActorEffect(source, actor, {
        heat: budget.heat,
        cold: budget.cold,
        water: budget.heat + budget.cold,
        oil: Number(source.payload?.['oil_dose'] ?? 0),
        impulse: budget.impulse,
        direction: { x: dx / length, y: dy / length },
      });
      if (actorEffect.ruleIds.length > 0) result.actorEffects.push(actorEffect);
    }
    result.ruleIds = [...new Set(result.ruleIds)];
    result.designRuleIds = [...new Set(result.designRuleIds)];
    return result;
  }

  /** R29：蒸汽区域按 area_tick 结算；伤害只在场景应用到玩家/敌人。 */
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
        const effect = resolveActorRuleEffects('area_tick', source, actor, {
          heat: cloud.heat,
          direction: { x: dx, y: dy },
        });
        if (effect.ruleIds.length > 0) {
          result.effects.push(effect);
          result.ruleIds.push(...effect.ruleIds);
          result.designRuleIds.push(...effect.designRuleIds);
        }
      }
      cloud.heat = Math.max(0, cloud.heat - 0.25);
    }
    result.ruleIds = [...new Set(result.ruleIds)];
    result.designRuleIds = [...new Set(result.designRuleIds)];
    return result;
  }

  /** R16：爆炸半径内按距离衰减伤害与冲量；场景负责应用和连锁。 */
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
    for (const actor of actors) {
      const distance = Math.hypot(actor.position.x - center.x, actor.position.y - center.y);
      if (distance > radiusPx) continue;
      const effect = resolveActorRuleEffects('state_changed', source, actor, {
        damage: blastDamage(distance, radiusPx),
        impulse: blastFalloff(impulse, distance, radiusPx),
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
    for (const state of this.objectsInRadius(center, radiusPx)) {
      this.applyHeatToObject(state, 50);
      const object = objectInteractionEntity(state);
      const effect = resolveActorRuleEffects('state_changed', source, object, {
        damage: blastDamage(Math.hypot(state.x - center.x, state.y - center.y), radiusPx),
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

  /** R21：径向冲量；对象不移动，动态实体由场景应用。 */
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
    for (const actor of actors) {
      const distance = Math.hypot(actor.position.x - center.x, actor.position.y - center.y);
      if (distance > radiusPx) continue;
      const effect = resolveActorRuleEffects('timer_expired', source, actor, {
        impulse: blastFalloff(impulse, distance, radiusPx),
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

  tick(deltaMs: number, nowMs: number, protectedTile?: TileCoord): InteractionTickResult {
    const charred: string[] = [];
    const deltaSeconds = Math.max(0, deltaMs) / 1000;
    for (const state of this.objectStates) {
      if (state.burning) {
        state.burningElapsedMs += Math.max(0, deltaMs);
        state.fuelRemaining = Math.max(
          0,
          state.fuelRemaining - INTERACTION_PLACEHOLDERS.burnFuelPerSecond * deltaSeconds,
        );
        state.temperature = Math.max(state.temperature, 60);
        if (
          state.fuelRemaining <= 0 ||
          state.burningElapsedMs >= INTERACTION_PLACEHOLDERS.burnMaxMs
        ) {
          state.burning = false;
          state.charred = true;
          state.fuelRemaining = 0;
          charred.push(state.definition.id);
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
      if (state.oilAmount > 0) {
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

  /** R20：落地事件只由 rules.json 的 apply_impulse/landing_impulse 结算；verticalVelocity 带符号。 */
  resolveLanding(
    source: InteractionEntity,
    height: number,
    verticalVelocity: number,
  ): LandingResult | null {
    const ruleIds: string[] = [];
    let designRuleId = '';
    let impulse = 0;
    for (const rule of matchingRules('landed', source)) {
      for (const effect of rule.effects) {
        if (effect.type !== 'apply_impulse' || effect.calculator_id !== 'landing_impulse') {
          continue;
        }
        impulse += landingImpulse(height, verticalVelocity);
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