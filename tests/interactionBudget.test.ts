import { describe, expect, it } from 'vitest';
import caveRaw from '../src/data/levels/cave.json';
import objectsRaw from '../src/data/gameplay/objects.json';
import terrainRaw from '../src/data/gameplay/terrain.json';
import { ITEM_CATALOG } from '../src/game/inventory/defaultInventory';
import { TILE_SIZE } from '../src/game/scaling';
import {
  INTERACTION_PLACEHOLDERS,
  oilSpread,
  payloadBudget,
  splitWaterOnHeat,
} from '../src/systems/interaction/calculators';
import type { InteractionEntity } from '../src/systems/interaction/selector';
import { SurfaceGrid } from '../src/systems/interaction/surfaceGrid';
import {
  InteractionWorld,
  itemInteractionEntity,
  type ObjectPlacement,
} from '../src/systems/interaction/world';
import { TerrainGrid } from '../src/systems/map/TerrainGrid';
import type { ItemDefinition, ObjectFile, TerrainFile } from '../src/types/gameplay';
import type { LevelDefinition, LevelFile } from '../src/types/level';

const LEVEL = (caveRaw as unknown as LevelFile).entries[0] as LevelDefinition;
const WATER_ROWS = ['#######', '#.....#', '#.==~.#', '#.....#', '#######'];
const WATER_LEVEL = {
  id: 'water_fire_test',
  biome: 'cave',
  tile_size: TILE_SIZE,
  width_tiles: WATER_ROWS[0]?.length ?? 0,
  height_tiles: WATER_ROWS.length,
  terrain_palette: { '#': 'wall', '.': 'ground', '=': 'shallow_water', '~': 'deep_water' },
  rows: WATER_ROWS,
} as unknown as LevelDefinition;
const TERRAIN = (terrainRaw as unknown as TerrainFile).entries;
const OBJECTS = (objectsRaw as unknown as ObjectFile).entries;

function center(tile: { x: number; y: number }): { x: number; y: number } {
  return { x: tile.x * TILE_SIZE + TILE_SIZE / 2, y: tile.y * TILE_SIZE + TILE_SIZE / 2 };
}

function makeWorld(
  placements: ObjectPlacement[],
  level: LevelDefinition = LEVEL,
): { world: InteractionWorld; surface: SurfaceGrid } {
  const grid = new TerrainGrid(level, TERRAIN);
  const surface = new SurfaceGrid(grid);
  return { world: new InteractionWorld(OBJECTS, placements, surface, TILE_SIZE), surface };
}

function item(id: string, at: { x: number; y: number }, tags?: readonly string[]): InteractionEntity {
  const definition = ITEM_CATALOG.get(id) as ItemDefinition;
  expect(definition, id).toBeDefined();
  return itemInteractionEntity(definition, at.x, at.y, definition.payload, tags ? { tags } : {});
}

const VINE_TILE = { x: 4, y: 4 };
const VINE = center(VINE_TILE);

describe('I03 水/热有限预算', () => {
  it('审计反例：temperature=100、oil=20 连续 3 次水瓶——温度被水降低、不生成三朵 heat=30 蒸汽、油量不变', () => {
    const { world } = makeWorld([{ objectId: 'flammable_vine', ...VINE_TILE }]);
    const vine = world.objectState('flammable_vine');
    vine.temperature = 100;
    vine.wetness = 0;
    vine.oilAmount = 20;
    const clouds: number[] = [];
    const temperatures: number[] = [];
    for (let shot = 0; shot < 3; shot += 1) {
      const release = world.releasePayload(item('water_bottle', VINE), 'projectile_hit', VINE, shot * 50);
      clouds.push(...release.steamClouds.map((cloud) => cloud.heat));
      temperatures.push(vine.temperature);
    }
    // 温度被第一瓶水就降下来，之后单调不升。
    expect(temperatures[0]).toBeLessThan(100);
    expect(temperatures[1]).toBeLessThanOrEqual(temperatures[0] ?? 100);
    expect(temperatures[2]).toBeLessThanOrEqual(temperatures[1] ?? 100);
    // 源变冷后不再免费产汽：三瓶水合计至多一朵蒸汽，且不是旧实现的 3×30。
    expect(clouds.length).toBeLessThanOrEqual(1);
    expect(clouds.reduce((sum, heat) => sum + heat, 0)).toBeLessThan(90);
    expect(clouds).not.toEqual([30, 30, 30]);
    // 水不扣油（I04），且剩余水转成湿度。
    expect(vine.oilAmount).toBe(20);
    expect(vine.wetness).toBeGreaterThan(0);
  });

  it('同一份水只结算一次：汽化水 + 剩余水 = 剂量；汽化后的源再泼水不再产汽', () => {
    const hot = splitWaterOnHeat(60, 100, 1);
    expect(hot.vaporizedWater + hot.residualWater).toBeCloseTo(60, 9);
    expect(hot.steamHeat).toBeGreaterThan(0);
    expect(hot.temperatureAfter).toBeLessThan(100);
    const again = splitWaterOnHeat(60, hot.temperatureAfter, 1);
    expect(again.steamHeat).toBe(0);
    // 冷对象：不产汽，水全部留下，显热冷却不超过对象自身的热。
    const cool = splitWaterOnHeat(60, 20, 1);
    expect(cool.steamHeat).toBe(0);
    expect(cool.residualWater).toBe(60);
    expect(cool.temperatureAfter).toBeGreaterThanOrEqual(0);
  });

  it('一瓶水在多个目标间分配：两株热藤蔓合计降掉的热不超过一株独占整瓶水时', () => {
    const single = makeWorld([{ objectId: 'flammable_vine', ...VINE_TILE }]).world;
    single.objectState('flammable_vine').temperature = 100;
    single.releasePayload(item('water_bottle', VINE), 'projectile_hit', VINE, 0);
    const removedSingle = 100 - single.objectState('flammable_vine').temperature;

    const { world: pair } = makeWorld([
      { objectId: 'flammable_vine', ...VINE_TILE },
      { objectId: 'flammable_vine', x: VINE_TILE.x + 1, y: VINE_TILE.y },
    ]);
    for (const state of pair.objects) state.temperature = 100;
    pair.releasePayload(item('water_bottle', VINE), 'projectile_hit', VINE, 0);
    const removedPair = pair.objects.reduce((sum, state) => sum + (100 - state.temperature), 0);
    // 热容均为 1，降温量即被水带走的热。守恒的是水：两株分一瓶，每株都比独占整瓶时降得少，
    // 合计也不超过一瓶水全部汽化所能带走的热，更不是「每株各吃满一瓶」（2×独占）。
    for (const state of pair.objects) expect(100 - state.temperature).toBeLessThan(removedSingle);
    const dose = payloadBudget(ITEM_CATALOG.get('water_bottle')?.payload).water;
    expect(removedPair).toBeLessThanOrEqual(dose * INTERACTION_PLACEHOLDERS.vaporHeatPerWater + 1e-9);
    expect(removedPair).toBeLessThan(2 * removedSingle);
  });

  it('油瓶的有限油量在对象与地面格之间分配，总量等于一份 oil_spread(oil_dose)', () => {
    const { world, surface } = makeWorld([{ objectId: 'flammable_vine', ...VINE_TILE }]);
    const before = world.objectState('flammable_vine').oilAmount;
    const release = world.releasePayload(item('oil_flask', VINE), 'projectile_hit', VINE, 0);
    const onTiles = surface.oilTiles.reduce((sum, cell) => sum + cell.amount, 0);
    const onVine = world.objectState('flammable_vine').oilAmount - before;
    const dose = payloadBudget(ITEM_CATALOG.get('oil_flask')?.payload).oil;
    expect(release.oilTiles.length).toBeGreaterThan(1);
    expect(onTiles + onVine).toBeCloseTo(oilSpread(dose), 6);
  });
});

describe('I03 火瓶燃料与火区', () => {
  function fireAt(world: InteractionWorld, at: { x: number; y: number }, nowMs = 0) {
    return world.releasePayload(item('fire_bottle', at), 'projectile_hit', at, nowMs);
  }

  it('火瓶 payload.fuel 生成有限火区，按固定 tick 消耗燃料直至熄灭', () => {
    const { world } = makeWorld([]);
    const release = fireAt(world, VINE);
    const fuel = payloadBudget(ITEM_CATALOG.get('fire_bottle')?.payload).fuel;
    expect(release.fireZones).toHaveLength(1);
    expect(release.fireZones[0]?.fuel).toBe(fuel);
    world.fireTick(1000);
    const afterOneSecond = world.fireZones[0]?.fuel ?? Number.NaN;
    expect(afterOneSecond).toBeCloseTo(fuel - INTERACTION_PLACEHOLDERS.fireZoneFuelPerSecond, 6);
    const expired = world.fireTick(60_000).expired;
    expect(expired).toEqual([release.fireZones[0]?.id]);
    expect(world.fireZones).toHaveLength(0);
  });

  it('火瓶落浅水或深水不生成持续火区、不点燃岸边可燃物；地面仍正常燃烧', () => {
    const { world } = makeWorld([{ objectId: 'flammable_vine', x: 1, y: 2 }], WATER_LEVEL);
    const vine = world.objectState('flammable_vine');
    const shallow = center({ x: 2, y: 2 });
    const shallowRelease = world.releasePayload(item('fire_bottle', shallow), 'projectile_hit', shallow, 0);
    expect(shallowRelease.fireZones).toHaveLength(0);
    expect(shallowRelease.igniteTargets).toHaveLength(0);
    expect(vine.burning).toBe(false);

    const deep = center({ x: 4, y: 2 });
    const deepRelease = world.releasePayload(item('fire_bottle', deep), 'projectile_hit', deep, 100);
    expect(deepRelease.fireZones).toHaveLength(0);
    expect(world.fireZones).toHaveLength(0);

    const ground = center({ x: 1, y: 2 });
    const groundRelease = world.releasePayload(item('fire_bottle', ground), 'projectile_hit', ground, 200);
    expect(groundRelease.fireZones).toHaveLength(1);
  });

  it('火区燃料消耗与帧率无关（30/60/144FPS 一秒后剩余燃料一致）', () => {
    const fuelAfter = (fps: number): number => {
      const { world } = makeWorld([]);
      fireAt(world, VINE);
      for (let frame = 1; frame <= fps; frame += 1) world.fireTick((1000 * frame) / fps);
      return world.fireZones[0]?.fuel ?? Number.NaN;
    };
    const at60 = fuelAfter(60);
    expect(fuelAfter(30)).toBeCloseTo(at60, 9);
    expect(fuelAfter(144)).toBeCloseTo(at60, 9);
  });

  it('火区烧覆盖油面：扣掉的油等于火区额外获得的燃料（油派生燃料不算两份）', () => {
    const { world, surface } = makeWorld([]);
    world.releasePayload(item('oil_flask', VINE), 'projectile_hit', VINE, 0);
    const oilBefore = surface.oilTiles.reduce((sum, cell) => sum + cell.amount, 0);
    fireAt(world, VINE, 0);
    const fuelStart = world.fireZones[0]?.fuel ?? 0;
    const tick = world.fireTick(1000);
    const oilAfter = surface.oilTiles.reduce((sum, cell) => sum + cell.amount, 0);
    const fuelAfter = world.fireZones[0]?.fuel ?? 0;
    expect(tick.oilConsumed).toBeGreaterThan(0);
    expect(oilBefore - oilAfter).toBeCloseTo(tick.oilConsumed, 6);
    const burned = INTERACTION_PLACEHOLDERS.fireZoneFuelPerSecond;
    expect(fuelAfter).toBeCloseTo(fuelStart + tick.oilConsumed - burned, 6);
  });

  it('水压制火区：泼水后火区被扣热/燃料而熄灭，且只产一份有限蒸汽', () => {
    const { world } = makeWorld([]);
    fireAt(world, VINE);
    const water = world.releasePayload(item('water_bottle', VINE), 'projectile_hit', VINE, 100);
    expect(water.extinguishedZones).toHaveLength(1);
    expect(world.fireZones).toHaveLength(0);
    expect(water.steamClouds.length).toBeLessThanOrEqual(1);
  });

  it('燃烧先烧表面油再烧材料燃料；只有油的不可燃物油尽即熄、不标 charred', () => {
    const { world } = makeWorld([
      { objectId: 'flammable_vine', ...VINE_TILE },
      { objectId: 'metal_scrap', x: 10, y: 4 },
    ]);
    const vine = world.objectState('flammable_vine');
    vine.oilAmount = 20;
    vine.burning = true;
    const fuelBefore = vine.fuelRemaining;
    world.tick(1000, 1000);
    expect(vine.oilAmount).toBeCloseTo(20 - INTERACTION_PLACEHOLDERS.burnFuelPerSecond, 6);
    expect(vine.fuelRemaining).toBe(fuelBefore);

    const metal = world.objectState('metal_scrap');
    metal.oilAmount = 1;
    metal.burning = true;
    world.tick(1000, 2000);
    expect(metal.oilAmount).toBe(0);
    expect(metal.burning).toBe(false);
    expect(metal.charred).toBe(false);
  });
});

describe('I03 携热接触闭环', () => {
  function ball(heatCarrier = true): InteractionEntity {
    const definition = ITEM_CATALOG.get('bowling_ball') as ItemDefinition;
    const tags = heatCarrier ? [...definition.tags, 'heat_carrier'] : definition.tags;
    return item('bowling_ball', VINE, tags);
  }

  it('从燃烧藤蔓吸热：携热物得到多少，藤蔓就按热容失去多少', () => {
    const { world } = makeWorld([{ objectId: 'flammable_vine', ...VINE_TILE }]);
    const vine = world.objectState('flammable_vine');
    vine.temperature = 70;
    vine.burning = true;
    const exchange = world.exchangeCarrierHeat(ball(), 0, 0.8, vine);
    expect(exchange.transferred).toBeGreaterThan(0);
    expect(exchange.surfaceHeat).toBeCloseTo(exchange.transferred, 9);
    expect(70 - vine.temperature).toBeCloseTo(exchange.transferred / vine.definition.elemental.heat_capacity, 9);
    expect(exchange.ruleIds).toContain('r28_carry_heat');
  });

  it('把热交给冷对象：携热物扣掉的热等于对象获得的热（干燥、热容 1）', () => {
    const { world } = makeWorld([{ objectId: 'flammable_vine', ...VINE_TILE }]);
    const vine = world.objectState('flammable_vine');
    vine.temperature = 0;
    const exchange = world.exchangeCarrierHeat(ball(), 50, 0.8, vine);
    expect(exchange.transferred).toBeLessThan(0);
    expect(50 - exchange.surfaceHeat).toBeCloseTo(-exchange.transferred, 9);
    expect(vine.temperature).toBeCloseTo(-exchange.transferred, 9);
  });

  it('表面热到上限后不再吸热、也不白扣来源；同一份热不能无限复制', () => {
    const { world } = makeWorld([{ objectId: 'flammable_vine', ...VINE_TILE }]);
    const vine = world.objectState('flammable_vine');
    vine.temperature = 90;
    const full = world.exchangeCarrierHeat(ball(), 100, 0.8, vine, 100);
    expect(full.transferred).toBeLessThanOrEqual(0);
    expect(vine.temperature).toBeGreaterThanOrEqual(90);
    // 来回接触多次：携热物 + 对象的总热不增加。
    let carrier = 0;
    vine.temperature = 80;
    for (let contact = 0; contact < 10; contact += 1) {
      carrier = world.exchangeCarrierHeat(ball(), carrier, 0.8, vine).surfaceHeat;
      expect(carrier + vine.temperature).toBeLessThanOrEqual(80 + 1e-9);
    }
  });
});
