import { describe, expect, it } from 'vitest';
import caveRaw from '../src/data/levels/cave.json';
import objectsRaw from '../src/data/gameplay/objects.json';
import terrainRaw from '../src/data/gameplay/terrain.json';
import { ITEM_CATALOG } from '../src/game/inventory/defaultInventory';
import { TILE_SIZE } from '../src/game/scaling';
import {
  INTERACTION_PLACEHOLDERS,
  freezeBudget,
  igniteCheck,
  meltBudget,
  netHeatBudget,
  payloadBudget,
  rollingStep,
  springLaunch,
} from '../src/systems/interaction/calculators';
import { heightAtRest, launchHeight, stepHeight } from '../src/systems/interaction/height';
import { matchingRecipes, RUNTIME_RECIPES } from '../src/systems/interaction/runtimeRecipes';
import { matchesSelector, type InteractionEntity } from '../src/systems/interaction/selector';
import { SurfaceGrid } from '../src/systems/interaction/surfaceGrid';
import {
  InteractionWorld,
  itemInteractionEntity,
  objectInteractionEntity,
  type ObjectPlacement,
} from '../src/systems/interaction/world';
import { TerrainGrid } from '../src/systems/map/TerrainGrid';
import type { ItemDefinition, ObjectFile, TerrainFile } from '../src/types/gameplay';
import type { LevelDefinition, LevelFile } from '../src/types/level';

const LEVEL = (caveRaw as unknown as LevelFile).entries[0] as LevelDefinition;
const TERRAIN_FILE = terrainRaw as unknown as TerrainFile;
const OBJECTS = (objectsRaw as unknown as ObjectFile).entries;
const PLACEMENTS: ObjectPlacement[] = [
  { objectId: 'flammable_vine', x: 4, y: 4 },
  { objectId: 'spring', x: 9, y: 5 },
];
const VINE_CENTER = {
  x: (PLACEMENTS[0]?.x ?? 0) * TILE_SIZE + TILE_SIZE / 2,
  y: (PLACEMENTS[0]?.y ?? 0) * TILE_SIZE + TILE_SIZE / 2,
};
const POOL_CENTER = { x: 46 * TILE_SIZE + TILE_SIZE / 2, y: 7 * TILE_SIZE + TILE_SIZE / 2 };

function createFixtures(): {
  grid: TerrainGrid;
  surface: SurfaceGrid;
  world: InteractionWorld;
} {
  const grid = new TerrainGrid(LEVEL, TERRAIN_FILE.entries);
  const surface = new SurfaceGrid(grid);
  const world = new InteractionWorld(OBJECTS, PLACEMENTS, surface, TILE_SIZE);
  return { grid, surface, world };
}

function itemEntity(id: string, x = 0, y = 0): InteractionEntity {
  const definition = ITEM_CATALOG.get(id) as ItemDefinition;
  expect(definition, id).toBeDefined();
  return itemInteractionEntity(definition, x, y);
}

function entity(overrides: Partial<InteractionEntity> = {}): InteractionEntity {
  return {
    id: 'probe',
    tags: ['plant', 'flammable'],
    capabilities: {},
    attributes: {
      'elemental.flammability': 0.6,
      'elemental.fuel': 6,
      'elemental.temperature': 0,
    },
    states: { thermal: 'normal' },
    position: { x: 0, y: 0 },
    ...overrides,
  };
}

describe('规则选择器', () => {
  it('按标签、能力、属性、派生状态组合匹配', () => {
    expect(
      matchesSelector(
        {
          all_tags: ['plant', 'flammable'],
          attributes: [{ path: 'elemental.flammability', op: 'gte', value: 0.5 }],
          states: [{ channel: 'thermal', is: 'normal' }],
        },
        entity({ capabilities: { springable: true } }),
      ),
    ).toBe(true);
    expect(
      matchesSelector({ all_capabilities: ['springable'] }, entity({ capabilities: { springable: true } })),
    ).toBe(true);
    expect(
      matchesSelector({ all_capabilities: ['springable'] }, entity({ capabilities: { springable: false } })),
    ).toBe(false);
  });

  it('none_tags / 缺失属性 / 状态不符都拒绝', () => {
    expect(matchesSelector({ none_tags: ['plant'] }, entity())).toBe(false);
    expect(
      matchesSelector({ attributes: [{ path: 'elemental.missing', op: 'gt', value: 0 }] }, entity()),
    ).toBe(false);
    expect(
      matchesSelector({ states: [{ channel: 'thermal', is: 'burning' }] }, entity()),
    ).toBe(false);
  });
});

describe('临时运行时配方只按能力选择', () => {
  it('火瓶/冰瓶分别匹配不同载荷配方，改 id 不影响结果', () => {
    const heat = matchingRecipes('projectile_hit', itemEntity('fire_bottle'));
    const cold = matchingRecipes('projectile_hit', itemEntity('ice_bottle'));
    expect(heat.map((recipe) => recipe.id)).toContain('heat_payload_burst');
    expect(heat.map((recipe) => recipe.id)).not.toContain('cold_payload_burst');
    expect(cold.map((recipe) => recipe.id)).toContain('cold_payload_burst');
    expect(cold.map((recipe) => recipe.id)).not.toContain('heat_payload_burst');

    const renamed = { ...itemEntity('fire_bottle'), id: 'not_fire_bottle' };
    expect(matchingRecipes('projectile_hit', renamed).map((recipe) => recipe.id)).toEqual(
      heat.map((recipe) => recipe.id),
    );
  });

  it('弹簧碰撞需要来源带 springable 且目标有 spring 标签', () => {
    const ball = itemEntity('bowling_ball');
    const { world } = createFixtures();
    const spring = world.objectEntity('spring');
    expect(matchingRecipes('collision', ball, spring).map((recipe) => recipe.id)).toContain(
      'spring_contact_launch',
    );
    expect(
      matchingRecipes('collision', itemEntity('fire_bottle'), spring).map((recipe) => recipe.id),
    ).not.toContain('spring_contact_launch');
    expect(
      matchingRecipes('collision', ball, objectInteractionEntity(world.objectState('flammable_vine'))),
    ).not.toContain('spring_contact_launch');
  });
});

describe('火链：热量、点燃与烧焦', () => {
  it('火瓶在藤蔓半径内点燃，燃料耗尽后只标记 charred', () => {
    const { world } = createFixtures();
    const fire = itemEntity('fire_bottle', VINE_CENTER.x, VINE_CENTER.y);
    const release = world.releasePayload(fire, 'projectile_hit', VINE_CENTER, 0);
    expect(release.recipeIds).toContain('heat_payload_burst');
    expect(release.destroySource).toBe(true);
    expect(release.igniteTargets).toEqual(['flammable_vine']);
    expect(world.objectState('flammable_vine').burning).toBe(true);

    const tick = world.tick(INTERACTION_PLACEHOLDERS.burnMaxMs + 1, 5000);
    expect(tick.charred).toEqual(['flammable_vine']);
    const vine = world.objectState('flammable_vine');
    expect(vine.burning).toBe(false);
    expect(vine.charred).toBe(true);
    expect(objectInteractionEntity(vine).states.thermal).toBeUndefined();
  });

  it('湿透的藤蔓被 net_heat_budget 压到点燃阈值以下', () => {
    const { world } = createFixtures();
    const vine = world.objectState('flammable_vine');
    vine.wetness = 100;
    const fire = itemEntity('fire_bottle', VINE_CENTER.x, VINE_CENTER.y);
    const release = world.releasePayload(fire, 'projectile_hit', VINE_CENTER, 0);
    expect(release.igniteTargets).toEqual([]);
    expect(vine.burning).toBe(false);
  });

  it('点燃判定使用温度/可燃性/燃料/湿度四项', () => {
    expect(
      igniteCheck({ temperature: 60, flammability: 0.6, fuel: 6, wetness: 0 }),
    ).toBe(true);
    expect(
      igniteCheck({ temperature: 59, flammability: 0.6, fuel: 6, wetness: 0 }),
    ).toBe(false);
    expect(
      igniteCheck({ temperature: 90, flammability: 0, fuel: 6, wetness: 0 }),
    ).toBe(false);
    expect(
      igniteCheck({ temperature: 90, flammability: 0.6, fuel: 0, wetness: 0 }),
    ).toBe(false);
    expect(netHeatBudget(70, 100, 1)).toBe(0);
  });
});

describe('冰链：深水覆盖层', () => {
  it('冰瓶冻结半径内的深水，全部 tile 变为可走', () => {
    const { grid, surface } = createFixtures();
    const ice = itemEntity('ice_bottle', POOL_CENTER.x, POOL_CENTER.y);
    const release = new InteractionWorld(OBJECTS, PLACEMENTS, surface, TILE_SIZE).releasePayload(
      ice,
      'projectile_hit',
      POOL_CENTER,
      0,
    );
    expect(release.iceChanges.filter((change) => change.state === 'frozen')).toHaveLength(9);
    expect(surface.size).toBe(9);
    expect(grid.isWalkable(45, 6)).toBe(false);
    expect(surface.isWalkable(45, 6)).toBe(true);
    expect(surface.frictionAt(45, 6)).toBe(INTERACTION_PLACEHOLDERS.iceFrictionMultiplier);
    expect(freezeBudget(80)).toBe(60);
  });

  it('火瓶热量融冰并恢复底层碰撞；冰层超时也会自行恢复', () => {
    const { surface } = createFixtures();
    const world = new InteractionWorld(OBJECTS, PLACEMENTS, surface, TILE_SIZE);
    world.releasePayload(
      itemEntity('ice_bottle', POOL_CENTER.x, POOL_CENTER.y),
      'projectile_hit',
      POOL_CENTER,
      0,
    );
    expect(surface.size).toBe(9);
    const melt = world.releasePayload(
      itemEntity('fire_bottle', POOL_CENTER.x, POOL_CENTER.y),
      'projectile_hit',
      POOL_CENTER,
      1000,
    );
    expect(melt.iceChanges.filter((change) => change.state === 'melted')).toHaveLength(9);
    expect(surface.size).toBe(0);
    expect(surface.isWalkable(46, 7)).toBe(false);

    world.releasePayload(
      itemEntity('ice_bottle', POOL_CENTER.x, POOL_CENTER.y),
      'projectile_hit',
      POOL_CENTER,
      2000,
    );
    const expired = surface.expire(2000 + INTERACTION_PLACEHOLDERS.iceDurationMs + 1);
    expect(expired).toHaveLength(9);
    expect(surface.isWalkable(45, 6)).toBe(false);
  });

  it('玩家站在冰上时保留该格，离开后下一 tick 再融化', () => {
    const { surface } = createFixtures();
    surface.freezeInRadius(POOL_CENTER, 48, 80, 0);
    const keep = { x: 46, y: 7 };
    expect(surface.expire(INTERACTION_PLACEHOLDERS.iceDurationMs + 1, keep)).toHaveLength(8);
    expect(surface.iceAt(keep.x, keep.y)).not.toBeNull();
    expect(surface.expire(INTERACTION_PLACEHOLDERS.iceDurationMs + 2)).toHaveLength(1);
  });

  it('melt_budget 不足时只扣冰层预算，不直接删除', () => {
    expect(meltBudget(10, 60)).toEqual({ melted: false, reserve: 50 });
    expect(meltBudget(60, 60)).toEqual({ melted: true, reserve: 0 });
  });
});

describe('球/弹簧链', () => {
  it('弹簧参数桥接 spring_impulse，retrigger 来自 D23', () => {
    const { world } = createFixtures();
    const result = world.springLaunchFor(itemEntity('bowling_ball'), 'spring');
    expect(result?.recipe.designRuleId).toBe('R19');
    expect(result?.launch).toEqual({ verticalVelocity: 120, gravity: 240, retriggerMs: 500 });
    expect(springLaunch({ spring_impulse: 420, vertical_velocity: 120, gravity: 240, retrigger_ms: 500 })).toEqual(
      result?.launch,
    );
  });

  it('伪高度固定步长上升后落地，不依赖画面 Y', () => {
    const launch = launchHeight(120);
    const apex = stepHeight(launch, 240, 500);
    expect(apex.airborne).toBe(true);
    expect(apex.height).toBeGreaterThan(29);
    expect(apex.height).toBeLessThan(31);
    const landed = stepHeight(launch, 240, 1000);
    expect(landed).toEqual(heightAtRest());

    let frameByFrame = launch;
    for (let i = 0; i < 10; i += 1) frameByFrame = stepHeight(frameByFrame, 240, 100);
    expect(frameByFrame.height).toBeCloseTo(landed.height, 5);
  });

  it('滚动物摩擦衰减不凭空加速，冰面乘数更低', () => {
    expect(rollingStep(200, 100, 0.8, 1)).toBeLessThan(200);
    expect(rollingStep(200, 100, 0.8, 0.15)).toBeGreaterThan(rollingStep(200, 100, 0.8, 1));
    expect(rollingStep(6, 100, 0.8, 1)).toBe(0);
    expect(payloadBudget(ITEM_CATALOG.get('bowling_ball')?.payload).radiusPx).toBe(16);
  });

  it('运行时配方表只含本轮登记的五条', () => {
    expect(RUNTIME_RECIPES.map((recipe) => recipe.id)).toEqual([
      'heat_payload_burst',
      'cold_payload_burst',
      'ignite_flammable',
      'spring_contact_launch',
      'rolling_landing_impulse',
    ]);
  });
});