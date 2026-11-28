import { describe, expect, it } from 'vitest';
import caveRaw from '../src/data/levels/cave.json';
import objectsRaw from '../src/data/gameplay/objects.json';
import terrainRaw from '../src/data/gameplay/terrain.json';
import { ITEM_CATALOG } from '../src/game/inventory/defaultInventory';
import { TILE_SIZE } from '../src/game/scaling';
import { resistanceProfile, resistedDamage, resolveStatusApplication } from '../src/systems/combat/resistance';
import {
  INTERACTION_PLACEHOLDERS,
  collisionDamage,
  effectiveMass,
  impactDamage,
  impactEnergy,
  impactImpulse,
  normalApproachSpeed,
} from '../src/systems/interaction/calculators';
import { launchHeight, stepHeightWithImpact } from '../src/systems/interaction/height';
import {
  EXECUTABLE_RULES,
  RuleLimiter,
  orderedEffects,
  ruleByDesignId,
  ruleExecutionErrors,
} from '../src/systems/interaction/ruleEngine';
import type { InteractionEntity } from '../src/systems/interaction/selector';
import { SurfaceGrid } from '../src/systems/interaction/surfaceGrid';
import {
  InteractionWorld,
  actorInteractionEntity,
  itemInteractionEntity,
  resolveActorRuleEffects,
  type ObjectPlacement,
} from '../src/systems/interaction/world';
import { TerrainGrid } from '../src/systems/map/TerrainGrid';
import type { ItemDefinition, ObjectFile, TerrainFile } from '../src/types/gameplay';
import type { RuleDef } from '../src/types/interaction';
import type { LevelDefinition, LevelFile } from '../src/types/level';

const LEVEL = (caveRaw as unknown as LevelFile).entries[0] as LevelDefinition;
const TERRAIN = (terrainRaw as unknown as TerrainFile).entries;
const OBJECTS = (objectsRaw as unknown as ObjectFile).entries;

function makeWorld(placements: ObjectPlacement[] = []): InteractionWorld {
  const grid = new TerrainGrid(LEVEL, TERRAIN);
  return new InteractionWorld(OBJECTS, placements, new SurfaceGrid(grid), TILE_SIZE);
}

function item(id: string, at: { x: number; y: number }): InteractionEntity {
  const definition = ITEM_CATALOG.get(id) as ItemDefinition;
  expect(definition, id).toBeDefined();
  return itemInteractionEntity(definition, at.x, at.y);
}

function living(id: string, x: number, y: number, states: InteractionEntity['states'] = {}): InteractionEntity {
  return actorInteractionEntity(id, x, y, {
    tags: ['living', 'enemy', 'pushable'],
    capabilities: { pushable: true },
    attributes: { 'physical.mass': 1, 'elemental.heat_capacity': 1 },
    states,
  });
}

const ORIGIN = { x: 4 * TILE_SIZE + 8, y: 4 * TILE_SIZE + 8 };

describe('I05 冰瓶 5 秒冷区', () => {
  it('基础冻结延长到 3.4 秒，与冷区、冰面寿命分别计时', () => {
    expect(INTERACTION_PLACEHOLDERS.frozenDurationMs).toBe(3400);
  });

  it('冷区持续 5 秒，与冻结时长、冰面寿命分别计时', () => {
    const world = makeWorld();
    const release = world.releasePayload(item('ice_bottle', ORIGIN), 'projectile_hit', ORIGIN, 1000);
    expect(release.coldZones).toHaveLength(1);
    const zone = release.coldZones[0];
    expect((zone?.expiresAtMs ?? 0) - (zone?.createdAtMs ?? 0)).toBe(5000);
    expect(INTERACTION_PLACEHOLDERS.coldZoneDurationMs).not.toBe(INTERACTION_PLACEHOLDERS.frozenDurationMs);
    expect(INTERACTION_PLACEHOLDERS.coldZoneDurationMs).not.toBe(INTERACTION_PLACEHOLDERS.iceDurationMs);
    expect(world.coldTick([], 5999).expired).toEqual([]);
    expect(world.coldTick([], 6000).expired).toEqual([zone?.id]);
    expect(world.coldZones).toHaveLength(0);
  });

  it('爆发后才进入、未冻结的活体按 R08 减速；冻结中的不受影响；按 500ms 间隔结算', () => {
    const world = makeWorld();
    const far = living('late', ORIGIN.x + 200, ORIGIN.y);
    const release = world.releasePayload(item('ice_bottle', ORIGIN), 'projectile_hit', ORIGIN, 0, undefined, [far]);
    // 爆发时不在半径内：不被冻结。
    expect(release.actorEffects.find((effect) => effect.targetId === 'late')).toBeUndefined();
    const entered = living('late', ORIGIN.x + 10, ORIGIN.y);
    const first = world.coldTick([entered], 1000);
    expect(first.effects[0]?.statuses).toContain('slowed');
    expect(first.designRuleIds).toContain('R08');
    expect(world.coldTick([entered], 1100).effects).toHaveLength(0);
    expect(world.coldTick([entered], 1500).effects).toHaveLength(1);
    const frozen = living('frozen-one', ORIGIN.x, ORIGIN.y, { thermal: 'frozen' });
    expect(world.coldTick([frozen], 2000).effects).toHaveLength(0);
    // 5 秒后冷区消失，不再减速。
    expect(world.coldTick([entered], 5000).effects).toHaveLength(0);
  });
});

describe('I05 风瓶定向有限风束', () => {
  it('只推动投掷方向前方束内的目标；身后、侧旁、超长不受力', () => {
    const world = makeWorld();
    const ahead = living('ahead', ORIGIN.x + 40, ORIGIN.y);
    const behind = living('behind', ORIGIN.x - 40, ORIGIN.y);
    const side = living('side', ORIGIN.x + 40, ORIGIN.y + 40);
    const beyond = living('beyond', ORIGIN.x + 200, ORIGIN.y);
    const release = world.releasePayload(
      item('wind_bottle', ORIGIN),
      'projectile_hit',
      ORIGIN,
      0,
      undefined,
      [ahead, behind, side, beyond],
      { direction: { x: 1, y: 0 } },
    );
    const pushed = release.actorEffects.filter((effect) => effect.impulse > 0).map((effect) => effect.targetId);
    expect(pushed).toEqual(['ahead']);
    expect(release.actorEffects[0]?.direction).toEqual({ x: 1, y: 0 });
    expect(release.windImpulse?.x).toBeGreaterThan(0);
    expect(release.windImpulse?.y).toBe(0);
    expect(release.windBeams[0]).toMatchObject({
      lengthPx: 144,
      widthPx: 36,
      impulse: 360,
    });
  });

  it('沿反方向投掷时风向随之反转（不是玩家原地径向施法）', () => {
    const world = makeWorld();
    const left = living('left', ORIGIN.x - 40, ORIGIN.y);
    const release = world.releasePayload(item('wind_bottle', ORIGIN), 'projectile_hit', ORIGIN, 0, undefined, [left], {
      direction: { x: -1, y: 0 },
    });
    expect(release.actorEffects.map((effect) => effect.targetId)).toEqual(['left']);
    expect(release.actorEffects[0]?.direction).toEqual({ x: -1, y: 0 });
  });

  it('受墙阻挡：风束在第一堵墙处截断，墙后目标不受力', () => {
    const world = makeWorld();
    const wallX = ORIGIN.x + 30;
    world.setLineClearQuery((from, to) => Math.max(from.x, to.x) < wallX);
    const nearSide = living('near', ORIGIN.x + 20, ORIGIN.y);
    const farSide = living('far', ORIGIN.x + 50, ORIGIN.y);
    const release = world.releasePayload(item('wind_bottle', ORIGIN), 'projectile_hit', ORIGIN, 0, undefined, [nearSide, farSide], {
      direction: { x: 1, y: 0 },
    });
    expect(release.windBeams[0]?.lengthPx).toBeLessThan(30);
    expect(release.actorEffects.map((effect) => effect.targetId)).toEqual(['near']);
  });

  it('风束存活期间新进入者也被推一次；每束每目标只推一次，最多 8 个目标', () => {
    const world = makeWorld();
    world.releasePayload(item('wind_bottle', ORIGIN), 'projectile_hit', ORIGIN, 0, undefined, [], { direction: { x: 1, y: 0 } });
    const source = actorInteractionEntity('wind', 0, 0, { tags: ['wind_source'] });
    const crowd = Array.from({ length: 12 }, (_, index) => living(`c${index}`, ORIGIN.x + 5 + index * 7, ORIGIN.y));
    const first = world.windTick(source, crowd, 100);
    expect(first.effects).toHaveLength(INTERACTION_PLACEHOLDERS.windBeamMaxTargets);
    expect(world.windTick(source, crowd, 200).effects).toHaveLength(0);
    // 寿命 duration_ms 到期后移除。
    expect(world.windTick(source, crowd, 600).expired).toHaveLength(1);
  });

  it('风只搬运有限热：上风热源扣多少，下风目标得多少；上风侧目标不得热', () => {
    const world = makeWorld([
      { objectId: 'flammable_vine', x: 4, y: 4 },
      { objectId: 'flammable_vine', x: 6, y: 4 },
    ]);
    const [upwind, downwind] = world.objects;
    if (!upwind || !downwind) throw new Error('fixture');
    upwind.temperature = 70;
    upwind.burning = true;
    const at = { x: upwind.x, y: upwind.y };
    world.releasePayload(item('wind_bottle', at), 'projectile_hit', at, 0, undefined, [], { direction: { x: 1, y: 0 } });
    const lost = 70 - upwind.temperature;
    expect(lost).toBeGreaterThan(0);
    expect(downwind.temperature).toBeCloseTo(lost, 9);

    const reverse = makeWorld([
      { objectId: 'flammable_vine', x: 4, y: 4 },
      { objectId: 'flammable_vine', x: 6, y: 4 },
    ]);
    const [hot, other] = reverse.objects;
    if (!hot || !other) throw new Error('fixture');
    hot.temperature = 70;
    hot.burning = true;
    reverse.releasePayload(item('wind_bottle', hot), 'projectile_hit', { x: hot.x, y: hot.y }, 0, undefined, [], {
      direction: { x: -1, y: 0 },
    });
    expect(other.temperature).toBe(0);
  });
});

describe('I05 伤害抗性与状态抗性分开', () => {
  it('蒸汽伤害抗性只减蒸汽伤害，不改冻结时长；冻结抗性只改状态，不减伤害', () => {
    const steamResist = resistanceProfile({ steam: 0.5 });
    expect(resistedDamage({ steam: 4 }, steamResist)).toBeCloseTo(2, 9);
    expect(resistedDamage({ impact: 4 }, steamResist)).toBeCloseTo(4, 9);
    expect(resolveStatusApplication('frozen', 2400, steamResist)).toEqual({ status: 'frozen', durationMs: 2400 });

    const freezeResist = resistanceProfile({ freeze: 0.5 });
    expect(resolveStatusApplication('frozen', 2400, freezeResist)).toEqual({ status: 'frozen', durationMs: 1200 });
    expect(resistedDamage({ steam: 4, explosion: 6 }, freezeResist)).toBeCloseTo(10, 9);
  });

  it('高抗冻（Boss 标签默认）把冻结转为短减速；抗性 1 为免疫', () => {
    const boss = resistanceProfile({}, ['boss']);
    const applied = resolveStatusApplication('frozen', 2400, boss);
    expect(applied?.status).toBe('slowed');
    expect(applied?.durationMs).toBeLessThan(2400);
    expect(resolveStatusApplication('frozen', 2400, resistanceProfile({ freeze: 1 }))).toBeNull();
    // 数据显式给出的抗性优先于标签默认值。
    expect(resolveStatusApplication('frozen', 2400, resistanceProfile({ freeze: 0 }, ['boss']))?.status).toBe('frozen');
  });

  it('规则效果按伤害类别拆分：蒸汽→steam，碰撞→impact，爆炸→explosion', () => {
    const world = makeWorld([{ objectId: 'flammable_vine', x: 4, y: 4 }]);
    const vine = world.objectState('flammable_vine');
    vine.temperature = 100;
    world.releasePayload(item('water_bottle', vine), 'projectile_hit', { x: vine.x, y: vine.y }, 0);
    const steam = world.steamTick([living('a', vine.x, vine.y)], 10);
    expect(Object.keys(steam.effects[0]?.damageByKind ?? {})).toEqual(['steam']);

    const blast = world.blastAt(item('bomb', ORIGIN), ORIGIN, 48, 360, [living('b', ORIGIN.x + 4, ORIGIN.y)]);
    expect(blast.effects[0]?.damageByKind.explosion).toBeGreaterThan(0);

    const hit = resolveActorRuleEffects('collision', item('bowling_ball', ORIGIN), living('c', ORIGIN.x, ORIGIN.y), {
      mass: 0.8,
      speed: 200,
      impulse: 100,
    });
    expect(hit.damageByKind.impact).toBeCloseTo(hit.damage, 9);
  });
});

describe('I07 §6.1 碰撞冲击模型', () => {
  it('法线接近速度：迎面为全速，分离与垂直擦过为 0', () => {
    expect(normalApproachSpeed({ x: 200, y: 0 }, { x: 1, y: 0 })).toBe(200);
    expect(normalApproachSpeed({ x: -200, y: 0 }, { x: 1, y: 0 })).toBe(0);
    expect(normalApproachSpeed({ x: 0, y: 200 }, { x: 1, y: 0 })).toBe(0);
    expect(normalApproachSpeed({ x: 100, y: 100 }, { x: 2, y: 0 })).toBeCloseTo(100, 9);
  });

  it('有效质量 m1m2/(m1+m2)；固定面用运动体质量', () => {
    expect(effectiveMass(4, 1)).toBeCloseTo(0.8, 9);
    expect(effectiveMass(4, 4)).toBeCloseTo(2, 9);
    expect(effectiveMass(4, null)).toBe(4);
  });

  it('能量 0.5·m_eff·vn² 过门槛才有伤害、伤害限幅；冲量与伤害分开', () => {
    expect(impactEnergy(2, 10)).toBe(100);
    expect(impactDamage(INTERACTION_PLACEHOLDERS.impactDamageThreshold)).toBe(0);
    expect(impactDamage(INTERACTION_PLACEHOLDERS.impactDamageThreshold + 1000)).toBeGreaterThan(0);
    expect(impactDamage(1e9)).toBe(INTERACTION_PLACEHOLDERS.impactDamageMax);
    // 慢速滚动球即使冲量不为 0 也不伤人。
    const slow = effectiveMass(4, 1);
    expect(impactImpulse(slow, 20, 0.2)).toBeGreaterThan(0);
    expect(collisionDamage(slow, 20)).toBe(0);
    expect(collisionDamage(slow, 200)).toBeGreaterThan(collisionDamage(slow, 120));
  });

  it('炸弹冲击触发用冲量门槛：高速球撞炸弹够、慢速擦碰不够', () => {
    const bomb = ITEM_CATALOG.get('bomb') as ItemDefinition;
    const ballMass = (ITEM_CATALOG.get('bowling_ball') as ItemDefinition).physical.mass;
    const mEff = effectiveMass(ballMass, bomb.physical.mass);
    expect(impactImpulse(mEff, 200, 0.2)).toBeGreaterThan(bomb.physical.impact_threshold);
    expect(impactImpulse(mEff, 30, 0.2)).toBeLessThan(bomb.physical.impact_threshold);
  });

  it('落地触地速度按精确触地时刻求出，30/60/144FPS 一致（供 mass×|vz|）', () => {
    const impactAt = (fps: number): number => {
      let state = launchHeight(120);
      for (let frame = 0; frame < fps * 2; frame += 1) {
        const step = stepHeightWithImpact(state, 240, 1000 / fps);
        if (step.impactVelocity !== null) return step.impactVelocity;
        state = step.state;
      }
      return Number.NaN;
    };
    expect(impactAt(60)).toBeCloseTo(-120, 6);
    expect(impactAt(30)).toBeCloseTo(impactAt(60), 6);
    expect(impactAt(144)).toBeCloseTo(impactAt(60), 6);
  });
});

describe('I07 规则 limits/dedup/priority 统一执行', () => {
  const base = ruleByDesignId('R11');

  it('rules.json 全部可执行规则都只用了运行时支持的字段', () => {
    expect(EXECUTABLE_RULES.flatMap((rule) => ruleExecutionErrors(rule))).toEqual([]);
  });

  it('不支持的 limits / dedup / effect 字段明确拒绝', () => {
    const spread = { ...base, limits: { max_spread_tiles: 3 } } as RuleDef;
    expect(ruleExecutionErrors(spread).join()).toContain('max_spread_tiles');
    const dedup = { ...base, dedup: 'per_frame' } as unknown as RuleDef;
    expect(ruleExecutionErrors(dedup).join()).toContain('dedup');
    const area = { ...base, dedup: 'area_target_interval', limits: {} } as RuleDef;
    expect(ruleExecutionErrors(area).join()).toContain('interval_ms');
    const field = { ...base, effects: [{ type: 'damage', calculator_id: 'collision_damage', scale: 2 }] } as unknown as RuleDef;
    expect(ruleExecutionErrors(field).join()).toContain('scale');
  });

  it('priority 大者先、exclusive_group 只留一条', () => {
    const rule = {
      ...base,
      effects: [
        { type: 'apply_impulse', calculator_id: 'a', priority: 1, exclusive_group: 'push' },
        { type: 'apply_impulse', calculator_id: 'b', priority: 5, exclusive_group: 'push' },
        { type: 'damage', calculator_id: 'c' },
      ],
    } as RuleDef;
    expect(orderedEffects(rule).map((effect) => effect.calculator_id)).toEqual(['b', 'c']);
  });

  it('contact_pair_cooldown：同一接触对双向共用冷却，到期后再结算', () => {
    const limiter = new RuleLimiter();
    expect(limiter.admit(base, { nowMs: 0, sourceId: 'a', targetId: 'b' })).toBe(true);
    expect(limiter.admit(base, { nowMs: 50, sourceId: 'b', targetId: 'a' })).toBe(false);
    expect(limiter.admit(base, { nowMs: INTERACTION_PLACEHOLDERS.contactPairCooldownMs, sourceId: 'a', targetId: 'b' })).toBe(true);

    const ball = item('bowling_ball', ORIGIN);
    const target = living('t', ORIGIN.x + 10, ORIGIN.y);
    const context = { mass: 0.8, speed: 200, impulse: 100, direction: { x: 1, y: 0 } };
    const hitLimiter = new RuleLimiter();
    const first = resolveActorRuleEffects('collision', ball, target, context, { limiter: hitLimiter, nowMs: 0 });
    const again = resolveActorRuleEffects('collision', ball, target, context, { limiter: hitLimiter, nowMs: 30 });
    expect(first.designRuleIds).toContain('R11');
    expect(again.designRuleIds).not.toContain('R11');
    expect(again.damage).toBe(0);
  });

  it('event_target_rule：同一事件实例对同一目标只结算一次（风瓶 force_applied+collision 不双推）', () => {
    const limiter = new RuleLimiter();
    const rule = ruleByDesignId('R01');
    expect(limiter.admit(rule, { nowMs: 0, sourceId: 's', targetId: 't', eventId: 'e1' })).toBe(true);
    expect(limiter.admit(rule, { nowMs: 0, sourceId: 's', targetId: 't', eventId: 'e1' })).toBe(false);
    expect(limiter.admit(rule, { nowMs: 0, sourceId: 's', targetId: 't', eventId: 'e2' })).toBe(true);
  });

  it('R29 蒸汽：多朵蒸汽重叠时同一目标每 500ms 只受一次伤害', () => {
    const world = makeWorld([{ objectId: 'flammable_vine', x: 4, y: 4 }]);
    const vine = world.objectState('flammable_vine');
    for (let shot = 0; shot < 2; shot += 1) {
      vine.temperature = 100;
      world.releasePayload(item('water_bottle', vine), 'projectile_hit', { x: vine.x, y: vine.y }, shot);
    }
    expect(world.steamClouds).toHaveLength(2);
    const actor = living('a', vine.x, vine.y);
    expect(world.steamTick([actor], 10).effects).toHaveLength(1);
    expect(world.steamTick([actor], 200).effects).toHaveLength(0);
    expect(world.steamTick([actor], 510).effects).toHaveLength(1);
  });

  it('R16 max_targets / max_radius_px 在爆炸中实际执行', () => {
    const world = makeWorld();
    const crowd = Array.from({ length: 40 }, (_, index) => living(`m${index}`, ORIGIN.x + (index % 8), ORIGIN.y + Math.floor(index / 8)));
    const maxTargets = ruleByDesignId('R16').limits.max_targets ?? 0;
    const maxRadius = ruleByDesignId('R16').limits.max_radius_px ?? 0;
    expect(world.blastAt(item('bomb', ORIGIN), ORIGIN, 48, 360, crowd).effects).toHaveLength(maxTargets);
    const outside = living('outside', ORIGIN.x + maxRadius + 20, ORIGIN.y);
    expect(world.blastAt(item('bomb', ORIGIN), ORIGIN, maxRadius * 3, 360, [outside]).effects).toHaveLength(0);
  });
});
