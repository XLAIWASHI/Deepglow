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
  landingImpulse,
  meltBudget,
  netHeatBudget,
  payloadBudget,
  rollingStep,
  springLaunch,
} from '../src/systems/interaction/calculators';
import { heightAtRest, launchHeight, stepHeight } from '../src/systems/interaction/height';
import {
  EXECUTABLE_RULES,
  matchingRules,
  ruleByDesignId,
} from '../src/systems/interaction/ruleEngine';
import { matchesSelector, type InteractionEntity } from '../src/systems/interaction/selector';
import { SurfaceGrid } from '../src/systems/interaction/surfaceGrid';
import {
  InteractionWorld,
  actorInteractionEntity,
  itemInteractionEntity,
  objectInteractionEntity,
  resolveActorRuleEffects,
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
    states: {},
    position: { x: 0, y: 0 },
    ...overrides,
  };
}

describe('规则选择器', () => {
  it('按标签、能力、属性、状态组合匹配', () => {
    expect(
      matchesSelector(
        {
          all_tags: ['plant', 'flammable'],
          attributes: [{ path: 'elemental.flammability', op: 'gte', value: 0.5 }],
          states: [{ channel: 'thermal', is: 'burning' }],
        },
        entity({ capabilities: { springable: true }, states: { thermal: 'burning' } }),
      ),
    ).toBe(true);
    expect(
      matchesSelector({ all_capabilities: ['springable'] }, entity({ capabilities: { springable: true } })),
    ).toBe(true);
    expect(
      matchesSelector({ all_capabilities: ['springable'] }, entity({ capabilities: { springable: false } })),
    ).toBe(false);
  });

  it('none_tags / not_states / 缺失属性 / 状态不符都拒绝', () => {
    expect(matchesSelector({ none_tags: ['plant'] }, entity())).toBe(false);
    expect(matchesSelector({ not_states: ['burning'] }, entity())).toBe(true);
    expect(
      matchesSelector({ not_states: ['burning'] }, entity({ states: { thermal: 'burning' } })),
    ).toBe(false);
    expect(
      matchesSelector({ attributes: [{ path: 'elemental.missing', op: 'gt', value: 0 }] }, entity()),
    ).toBe(false);
    expect(
      matchesSelector({ states: [{ channel: 'thermal', is: 'burning' }] }, entity()),
    ).toBe(false);
  });
});

describe('rules.json 运行时规则只按能力/状态选择', () => {
  it('火瓶/冰瓶都匹配 R01，改 id 不影响结果', () => {
    const heat = matchingRules('projectile_hit', itemEntity('fire_bottle'));
    const cold = matchingRules('projectile_hit', itemEntity('ice_bottle'));
    expect(heat.map((rule) => rule.design_rule_id)).toContain('R01');
    expect(cold.map((rule) => rule.design_rule_id)).toContain('R01');

    const renamed = { ...itemEntity('fire_bottle'), id: 'not_fire_bottle' };
    expect(matchingRules('projectile_hit', renamed).map((rule) => rule.id)).toEqual(
      heat.map((rule) => rule.id),
    );
  });

  it('R19 以弹簧为来源、springable 对象为目标', () => {
    const ball = itemEntity('bowling_ball');
    const { world } = createFixtures();
    const spring = world.objectEntity('spring');
    expect(matchingRules('collision', spring, ball).map((rule) => rule.design_rule_id)).toContain(
      'R19',
    );
    expect(
      matchingRules('collision', ball, spring).map((rule) => rule.design_rule_id),
    ).not.toContain('R19');
    expect(
      matchingRules(
        'collision',
        spring,
        objectInteractionEntity(world.objectState('flammable_vine')),
      ).map((rule) => rule.design_rule_id),
    ).not.toContain('R19');
  });

  it('R20 只匹配 airborne 状态，落地后才结算', () => {
    const grounded = itemEntity('bowling_ball');
    const airborne: InteractionEntity = { ...grounded, states: { motion: 'airborne' } };
    expect(matchingRules('landed', grounded).map((rule) => rule.design_rule_id)).not.toContain(
      'R20',
    );
    expect(matchingRules('landed', airborne).map((rule) => rule.design_rule_id)).toContain('R20');
    expect(ruleByDesignId('R20').effects).toEqual([
      { type: 'apply_impulse', calculator_id: 'landing_impulse' },
    ]);
  });
});

describe('火链：热量、点燃与烧焦', () => {
  it('火瓶在藤蔓半径内点燃，燃料耗尽后只标记 charred', () => {
    const { world } = createFixtures();
    const fire = itemEntity('fire_bottle', VINE_CENTER.x, VINE_CENTER.y);
    const release = world.releasePayload(fire, 'projectile_hit', VINE_CENTER, 0);
    expect(release.ruleIds).toEqual(['r01_release_payload']);
    expect(release.designRuleIds).toEqual(['R01']);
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

  it('normal 不是状态 ID；R02 拒绝已燃烧目标', () => {
    const { world } = createFixtures();
    expect(objectInteractionEntity(world.objectState('flammable_vine')).states).toEqual({});
    expect(ruleByDesignId('R02').target.not_states).toEqual(['burning', 'frozen']);

    const fire = itemEntity('fire_bottle', VINE_CENTER.x, VINE_CENTER.y);
    expect(world.releasePayload(fire, 'projectile_hit', VINE_CENTER, 0).igniteTargets).toEqual([
      'flammable_vine',
    ]);
    expect(world.releasePayload(fire, 'projectile_hit', VINE_CENTER, 10).igniteTargets).toEqual([]);
  });

  it('同定义对象的逐实例接触只修改命中的那一份状态', () => {
    const { grid, surface } = createFixtures();
    const world = new InteractionWorld(
      OBJECTS,
      [
        { objectId: 'flammable_vine', x: 4, y: 4 },
        { objectId: 'flammable_vine', x: 8, y: 4 },
      ],
      surface,
      TILE_SIZE,
    );
    expect(grid).toBeDefined();
    const [first, second] = world.objects;
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    if (!first || !second) return;
    world.applyContactToState(
      itemEntity('fire_bottle', second.x, second.y),
      second,
      'collision',
      { heat: 80 },
    );
    expect(first.burning).toBe(false);
    expect(second.burning).toBe(true);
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
    expect(result?.designRuleId).toBe('R19');
    expect(result?.ruleIds).toEqual(['r19_spring_launch']);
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

  it('落地由 R20 结算，冲量 = 质量 × |竖直速度|（设计 §6.1）', () => {
    const { world } = createFixtures();
    const airborne: InteractionEntity = {
      ...itemEntity('bowling_ball'),
      states: { motion: 'airborne' },
    };
    const soft = world.resolveLanding(airborne, -20);
    const hard = world.resolveLanding(airborne, -120);
    expect(soft?.designRuleId).toBe('R20');
    expect(soft?.ruleIds).toEqual(['r20_resolve_landing']);
    // 保龄球 mass=4。
    expect(soft?.impulse).toBeCloseTo(80);
    expect(hard?.impulse).toBeCloseTo(480);
    expect(landingImpulse(4, -120)).toBeCloseTo(480);
    expect(landingImpulse(4, 120)).toBeCloseTo(480);
    expect(landingImpulse(4, 0)).toBe(0);
    // 炸弹 mass=2、弹簧竖直初速 120：2×120=240 > impact_threshold 180（rules R15 注释的建议口径）。
    const bomb = ITEM_CATALOG.get('bomb') as ItemDefinition;
    expect(landingImpulse(bomb.physical.mass, -120)).toBeGreaterThan(bomb.physical.impact_threshold);
    expect(world.resolveLanding(itemEntity('bowling_ball'), -120)).toBeNull();
  });

  it('第 9 节 28 条可执行；R25 留 tbd', () => {
    const ids = EXECUTABLE_RULES.map((rule) => rule.design_rule_id);
    expect(ids).toHaveLength(28);
    expect(ids).not.toContain('R25');
    expect(ids).toContain('R23');
    expect(ids).toContain('R29');
  });
});

describe('第 9 节：水火油风与状态', () => {
  function livingActor(id: string, x: number, y: number): InteractionEntity {
    return actorInteractionEntity(id, x, y, {
      tags: ['living', 'enemy'],
      attributes: {
        'physical.mass': 1,
        'elemental.heat_capacity': 1,
        'elemental.heat_retention': 0.8,
      },
    });
  }

  it('水熄灭燃烧对象并生成蒸汽；蒸汽按 R29 伤害并附加 scalded', () => {
    const { world } = createFixtures();
    world.releasePayload(itemEntity('fire_bottle', VINE_CENTER.x, VINE_CENTER.y), 'projectile_hit', VINE_CENTER, 0);
    expect(world.objectState('flammable_vine').burning).toBe(true);

    const water = world.releasePayload(
      itemEntity('water_bottle', VINE_CENTER.x, VINE_CENTER.y),
      'projectile_hit',
      VINE_CENTER,
      100,
    );
    expect(water.extinguishedTargets).toContain('flammable_vine');
    expect(water.wetTargets).toContain('flammable_vine');
    expect(water.steamClouds).toHaveLength(1);
    expect(world.objectState('flammable_vine').burning).toBe(false);

    const actor = livingActor('dummy', VINE_CENTER.x, VINE_CENTER.y);
    const steam = world.steamTick([actor], 200);
    expect(steam.ruleIds).toContain('r29_steam_damage');
    expect(steam.effects[0]?.damage).toBeGreaterThan(0);
    expect(steam.effects[0]?.statuses).toContain('scalded');
  });

  it('I02：蒸汽冷却按固定步长结算，30/60/144FPS 一秒后热量一致', () => {
    const steamAfterOneSecond = (fps: number): { initial: number; after: number } => {
      const { world } = createFixtures();
      world.releasePayload(itemEntity('fire_bottle', VINE_CENTER.x, VINE_CENTER.y), 'projectile_hit', VINE_CENTER, 0);
      world.releasePayload(itemEntity('water_bottle', VINE_CENTER.x, VINE_CENTER.y), 'projectile_hit', VINE_CENTER, 100);
      expect(world.steamClouds).toHaveLength(1);
      const initial = world.steamClouds[0]?.heat ?? Number.NaN;
      for (let frame = 1; frame <= fps; frame += 1) world.steamTick([], 100 + (1000 * frame) / fps);
      return { initial, after: world.steamClouds[0]?.heat ?? Number.NaN };
    };
    const at60 = steamAfterOneSecond(60);
    expect(steamAfterOneSecond(30).after).toBeCloseTo(at60.after, 9);
    expect(steamAfterOneSecond(144).after).toBeCloseTo(at60.after, 9);
    expect(at60.initial - at60.after).toBeCloseTo(
      Math.min(at60.initial, INTERACTION_PLACEHOLDERS.steamCoolingPerSecond),
      6,
    );
  });

  it('I04：水熄火不扣油；湿与油在选择器中共存', () => {
    const { world } = createFixtures();
    const vine = world.objectState('flammable_vine');
    vine.oilAmount = 20;
    world.releasePayload(itemEntity('fire_bottle', VINE_CENTER.x, VINE_CENTER.y), 'projectile_hit', VINE_CENTER, 0);
    const oilBefore = vine.oilAmount;
    expect(oilBefore).toBeGreaterThan(0);
    for (let shot = 0; shot < 3; shot += 1) {
      world.releasePayload(itemEntity('water_bottle', VINE_CENTER.x, VINE_CENTER.y), 'projectile_hit', VINE_CENTER, 100 + shot * 50);
    }
    expect(vine.wetness).toBeGreaterThan(0);
    expect(vine.oilAmount).toBe(oilBefore);

    const entity = objectInteractionEntity(vine);
    expect(entity.tags).toEqual(expect.arrayContaining(['wet', 'oiled']));
    expect(matchesSelector({ states: [{ channel: 'coating', is: 'wet' }] }, entity)).toBe(true);
    expect(matchesSelector({ states: [{ channel: 'coating', is: 'oiled' }] }, entity)).toBe(true);
    expect(matchesSelector({ not_states: ['wet'] }, entity)).toBe(false);
  });

  it('冰瓶冻结活体与油瓶覆盖地表', () => {
    const { world, surface } = createFixtures();
    const actor = livingActor('dummy', VINE_CENTER.x, VINE_CENTER.y);
    const cold = world.releasePayload(
      itemEntity('ice_bottle', VINE_CENTER.x, VINE_CENTER.y),
      'projectile_hit',
      VINE_CENTER,
      0,
      undefined,
      [actor],
    );
    expect(cold.actorEffects[0]?.statuses).toContain('frozen');

    const oil = world.releasePayload(
      itemEntity('oil_flask', VINE_CENTER.x, VINE_CENTER.y),
      'projectile_hit',
      VINE_CENTER,
      10,
    );
    expect(oil.oilTiles.length).toBeGreaterThan(0);
    expect(world.objectState('flammable_vine').oilAmount).toBeGreaterThan(0);
    const cell = surface.oilAt(4, 4);
    expect(cell?.amount).toBeGreaterThan(0);
    expect(surface.frictionAt(4, 4)).toBe(INTERACTION_PLACEHOLDERS.oilFrictionMultiplier);
  });

  it('风瓶按 R09 产出风向冲量', () => {
    const { world } = createFixtures();
    const wind = world.releasePayload(
      itemEntity('wind_bottle', VINE_CENTER.x, VINE_CENTER.y),
      'projectile_hit',
      VINE_CENTER,
      0,
    );
    expect(wind.ruleIds).toContain('r09_wind_transport_heat');
    expect(wind.windImpulse).not.toBeNull();
  });

  it('爆炸按距离衰减并输出 R16', () => {
    const { world } = createFixtures();
    const bomb = itemEntity('bomb', VINE_CENTER.x, VINE_CENTER.y);
    const actor = livingActor('dummy', VINE_CENTER.x + 8, VINE_CENTER.y);
    const blast = world.blastAt(bomb, VINE_CENTER, 48, 360, [actor]);
    expect(blast.ruleIds).toContain('r16_blast_area');
    expect(blast.effects[0]?.damage).toBeGreaterThan(0);
    expect(blast.effects[0]?.impulse).toBeGreaterThan(0);
  });

  it('磁铁吸引可响应对象；抓钩对锚点给出反向拉力', () => {
    const { world } = createFixtures();
    const magnet = itemEntity('magnet', VINE_CENTER.x, VINE_CENTER.y);
    const ball = itemEntity('bowling_ball', VINE_CENTER.x + 20, VINE_CENTER.y);
    const attract = world.attractTick(magnet, VINE_CENTER, 96, [ball]);
    expect(attract.ruleIds).toContain('r17_attract_responsive');
    expect(attract.effects[0]?.impulse).toBeGreaterThan(0);

    const hook = itemEntity('grapple_hook', VINE_CENTER.x, VINE_CENTER.y);
    const anchor = objectInteractionEntity(world.objectState('flammable_vine'));
    const tether = world.tetherTo(hook, anchor, 800);
    expect(tether.ruleIds).toContain('r22_tether_pull');
    expect(tether.impulse).toBe(0);
    expect(tether.direction).not.toBeNull();
  });

  it('球-球碰撞走 R11，磁铁放置首吸倍率放大冲量（D26）', () => {
    const ball = itemEntity('bowling_ball', 0, 0);
    const other = itemEntity('bowling_ball', 12, 0);
    const rules = matchingRules('collision', ball, other);
    expect(rules.map((rule) => rule.design_rule_id)).toContain('R11');
    const effect = resolveActorRuleEffects('collision', ball, other, {
      mass: 4,
      speed: 200,
      impulse: 400,
      direction: { x: 1, y: 0 },
    });
    expect(effect.impulse).toBeGreaterThan(0);
    expect(effect.damage).toBeGreaterThan(0);

    const { world } = createFixtures();
    const magnet = itemEntity('magnet', VINE_CENTER.x, VINE_CENTER.y);
    const target = itemEntity('bowling_ball', VINE_CENTER.x + 20, VINE_CENTER.y);
    const normal = world.attractTick(magnet, VINE_CENTER, 96, [target]);
    const boosted = world.attractTick(magnet, VINE_CENTER, 96, [target], 3);
    expect(boosted.effects[0]?.impulse).toBeCloseTo(
      (normal.effects[0]?.impulse ?? 0) * 3,
    );
  });

  it('R13 contact_tick 解析冰面/油面摩擦倍率', () => {
    const ball = itemEntity('bowling_ball', 0, 0);
    const oil = actorInteractionEntity('surface-oil', 0, 0, { tags: ['oil'] });
    const effect = resolveActorRuleEffects('contact_tick', oil, ball, { frictionMultiplier: 0.35 });
    expect(effect.designRuleIds).toContain('R13');
    expect(effect.frictionMultiplier).toBeCloseTo(0.35);

    const ground = actorInteractionEntity('surface-ground', 0, 0, { tags: ['ground'] });
    expect(resolveActorRuleEffects('contact_tick', ground, ball).designRuleIds).not.toContain('R13');
  });

  it('黄桃 consume 触发 R26 transformed', () => {
    const peach = itemEntity('yellow_peach');
    const player = actorInteractionEntity('player', 0, 0, {
      tags: ['player'],
      attributes: { 'physical.mass': 2 },
    });
    const rules = matchingRules('consume', peach, player);
    expect(rules.map((rule) => rule.design_rule_id)).toContain('R26');
  });

  it('发射器 fire 事件匹配 R23 launchable 载荷', () => {
    const launcher = itemEntity('item_launcher');
    const bomb = itemEntity('bomb');
    const rules = matchingRules('fire', launcher, bomb);
    expect(rules.map((rule) => rule.design_rule_id)).toContain('R23');
  });
});