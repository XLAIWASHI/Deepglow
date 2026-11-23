import type {
  ItemDefinition,
  ItemPayload,
  ObjectDefinition,
} from '../../types/gameplay';
import type { RuleEvent } from '../../types/interaction';
import {
  INTERACTION_PLACEHOLDERS,
  clamp,
  freezeBudget,
  igniteCheck,
  netHeatBudget,
  payloadBudget,
  springLaunch,
  type SpringLaunch,
} from './calculators';
import { matchingRecipes, recipeById, type RuntimeRecipe } from './runtimeRecipes';
import {
  matchesSelector,
  type InteractionEntity,
  type RuntimeAttributeValue,
} from './selector';
import type { SurfaceChange, SurfaceGrid, TileCoord } from './surfaceGrid';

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
  burningElapsedMs: number;
}

export interface InteractionTickResult {
  charred: string[];
  iceChanges: SurfaceChange[];
}

export interface PayloadReleaseResult {
  recipeIds: string[];
  igniteTargets: string[];
  charredTargets: string[];
  iceChanges: SurfaceChange[];
  destroySource: boolean;
}

function entityAttributesOfItem(
  definition: ItemDefinition,
): Record<string, RuntimeAttributeValue> {
  const attributes: Record<string, RuntimeAttributeValue> = {
    'physical.mass': definition.physical.mass,
    'physical.friction': definition.physical.friction,
    'physical.restitution': definition.physical.restitution,
    'physical.anchored': definition.physical.anchored,
    'physical.impact_threshold': definition.physical.impact_threshold,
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
  return attributes;
}

function entityAttributesOfObject(
  state: RuntimeObjectState,
): Record<string, RuntimeAttributeValue> {
  const { definition } = state;
  return {
    'physical.mass': definition.physical.mass,
    'physical.friction': definition.physical.friction,
    'physical.restitution': definition.physical.restitution,
    'physical.anchored': definition.physical.anchored,
    'physical.impact_threshold': definition.physical.impact_threshold,
    'elemental.heat_capacity': definition.elemental.heat_capacity,
    'elemental.flammability': definition.elemental.flammability,
    'elemental.fuel': state.fuelRemaining,
    'elemental.heat_retention': definition.elemental.heat_retention,
    'elemental.wind_exposure': definition.elemental.wind_exposure,
    'elemental.temperature': state.temperature,
    'elemental.wetness': state.wetness,
  };
}

export function itemInteractionEntity(
  definition: ItemDefinition,
  x: number,
  y: number,
  payload: ItemPayload | undefined = definition.payload,
): InteractionEntity {
  return {
    id: definition.id,
    tags: definition.tags,
    capabilities: definition.capabilities,
    attributes: entityAttributesOfItem(definition),
    states: {},
    position: { x, y },
    ...(payload ? { payload: payload as Readonly<Record<string, number | boolean>> } : {}),
  };
}

export function objectInteractionEntity(state: RuntimeObjectState): InteractionEntity {
  return {
    id: state.definition.id,
    tags: state.definition.tags,
    capabilities: state.definition.capabilities,
    attributes: entityAttributesOfObject(state),
    states: state.burning
      ? { thermal: 'burning' }
      : state.charred
        ? {}
        : { thermal: 'normal' },
    position: { x: state.x, y: state.y },
  };
}

/** 纯逻辑交互世界：持有沙盒对象运行态与表面覆盖层，不依赖 Phaser。 */
export class InteractionWorld {
  private readonly objectStates: RuntimeObjectState[] = [];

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
        burningElapsedMs: 0,
      });
    }
  }

  get objects(): readonly RuntimeObjectState[] {
    return this.objectStates;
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

  private applyHeatToObject(state: RuntimeObjectState, heat: number): boolean {
    if (!Number.isFinite(heat) || heat <= 0) return false;
    const delta = netHeatBudget(heat, state.wetness, state.definition.elemental.heat_capacity);
    state.temperature = clamp(state.temperature + delta, -100, 100);
    if (state.burning || state.charred) return false;
    const ignited = igniteCheck({
      temperature: state.temperature,
      flammability: state.definition.elemental.flammability,
      fuel: state.fuelRemaining,
      wetness: state.wetness,
    });
    if (ignited) {
      state.burning = true;
      state.burningElapsedMs = 0;
    }
    return ignited;
  }

  private applyFlameArea(
    source: InteractionEntity,
    center: { x: number; y: number },
    protectedTile?: TileCoord,
  ): { igniteTargets: string[]; iceChanges: SurfaceChange[] } {
    const budget = payloadBudget(source.payload);
    const iceChanges = this.surface.meltInRadius(
      center,
      budget.radiusPx,
      budget.heat,
      protectedTile,
    );
    const igniteRecipe = recipeById('ignite_flammable');
    const igniteTargets: string[] = [];
    for (const state of this.objectsInRadius(center, budget.radiusPx)) {
      const entity = objectInteractionEntity(state);
      if (!matchesSelector(igniteRecipe.target, entity)) continue;
      if (this.applyHeatToObject(state, budget.heat)) igniteTargets.push(state.definition.id);
    }
    return { igniteTargets, iceChanges };
  }

  private applyColdArea(
    source: InteractionEntity,
    center: { x: number; y: number },
    nowMs: number,
  ): SurfaceChange[] {
    const budget = payloadBudget(source.payload);
    return this.surface.freezeInRadius(center, budget.radiusPx, budget.cold, nowMs);
  }

  releasePayload(
    source: InteractionEntity,
    event: RuleEvent,
    center: { x: number; y: number },
    nowMs: number,
    protectedTile?: TileCoord,
  ): PayloadReleaseResult {
    const result: PayloadReleaseResult = {
      recipeIds: [],
      igniteTargets: [],
      charredTargets: [],
      iceChanges: [],
      destroySource: false,
    };
    for (const recipe of matchingRecipes(event, source)) {
      result.recipeIds.push(recipe.id);
      for (const effect of recipe.effects) {
        if (effect.type === 'destroy') {
          result.destroySource = true;
          continue;
        }
        if (effect.type !== 'spawn_area') continue;
        if (effect.area === 'flame') {
          const area = this.applyFlameArea(source, center, protectedTile);
          result.igniteTargets.push(...area.igniteTargets);
          result.iceChanges.push(...area.iceChanges);
        } else if (effect.area === 'cold_zone') {
          result.iceChanges.push(...this.applyColdArea(source, center, nowMs));
        }
      }
    }
    return result;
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
    }
    const iceChanges = this.surface.expire(nowMs, protectedTile);
    return { charred, iceChanges };
  }

  springLaunchFor(
    source: InteractionEntity,
    targetObjectId: string,
  ): { recipe: RuntimeRecipe; launch: SpringLaunch } | null {
    const target = this.objectEntity(targetObjectId);
    const recipe = matchingRecipes('collision', source, target).find((entry) =>
      entry.effects.some((effect) => effect.type === 'launch'),
    );
    if (!recipe) return null;
    const params = this.objectState(targetObjectId).definition.component_params;
    return { recipe, launch: springLaunch(params) };
  }

  freezeReserveFor(cold: number): number {
    return freezeBudget(cold);
  }
}