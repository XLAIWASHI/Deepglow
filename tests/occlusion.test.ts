import { describe, expect, it } from 'vitest';
import caveRaw from '../src/data/levels/cave.json';
import objectsRaw from '../src/data/gameplay/objects.json';
import terrainRaw from '../src/data/gameplay/terrain.json';
import { ITEM_CATALOG } from '../src/game/inventory/defaultInventory';
import { TILE_SIZE } from '../src/game/scaling';
import type { InteractionEntity } from '../src/systems/interaction/selector';
import { SurfaceGrid } from '../src/systems/interaction/surfaceGrid';
import { InteractionWorld, actorInteractionEntity, itemInteractionEntity } from '../src/systems/interaction/world';
import { TerrainGrid } from '../src/systems/map/TerrainGrid';
import { hasPixelLineOfSight } from '../src/systems/map/lineOfSight';
import type { WalkabilitySource } from '../src/systems/map/connectivity';
import type { ItemDefinition, ObjectFile, TerrainFile } from '../src/types/gameplay';
import type { LevelDefinition, LevelFile } from '../src/types/level';

const LEVEL = (caveRaw as unknown as LevelFile).entries[0] as LevelDefinition;
const TERRAIN = (terrainRaw as unknown as TerrainFile).entries;
const OBJECTS = (objectsRaw as unknown as ObjectFile).entries;

/** 一列实心墙在 x = 6 格（96–112px）；其余可视。 */
const WALLS: WalkabilitySource = { widthTiles: 20, heightTiles: 12, isWalkable: (x) => x !== 6 };
const CENTER = { x: 72, y: 72 };

function makeWorld(withWalls: boolean): InteractionWorld {
  const world = new InteractionWorld(OBJECTS, [], new SurfaceGrid(new TerrainGrid(LEVEL, TERRAIN)), TILE_SIZE);
  if (withWalls) world.setLineClearQuery((from, to) => hasPixelLineOfSight(WALLS, from, to));
  return world;
}

function item(id: string, at: { x: number; y: number }, overrides: { id?: string } = {}): InteractionEntity {
  const definition = ITEM_CATALOG.get(id) as ItemDefinition;
  expect(definition, id).toBeDefined();
  return itemInteractionEntity(definition, at.x, at.y, definition.payload, overrides);
}

function living(id: string, x: number, y: number): InteractionEntity {
  return actorInteractionEntity(id, x, y, {
    tags: ['living', 'enemy', 'pushable'],
    capabilities: { pushable: true },
    attributes: { 'physical.mass': 1, 'elemental.heat_capacity': 1 },
  });
}

/** 同距离：一个在墙这侧，一个在墙后。 */
const NEAR_SIDE = living('near', CENTER.x - 40, CENTER.y);
const BEHIND_WALL = living('behind', CENTER.x + 40, CENTER.y);

describe('I23 区域效果按形状 + 实际墙体遮挡', () => {
  it('爆炸：同半径内墙后目标不受伤害/冲量；无墙对照两者都受', () => {
    const open = makeWorld(false).blastAt(item('bomb', CENTER), CENTER, 48, 360, [NEAR_SIDE, BEHIND_WALL]);
    expect(open.effects.map((effect) => effect.targetId).sort()).toEqual(['behind', 'near']);
    const walled = makeWorld(true).blastAt(item('bomb', CENTER), CENTER, 48, 360, [NEAR_SIDE, BEHIND_WALL]);
    expect(walled.effects.map((effect) => effect.targetId)).toEqual(['near']);
  });

  it('斥力：墙后目标不被推；推力方向为径向向外', () => {
    const source = item('repulsion_ball', CENTER);
    const open = makeWorld(false).repulsionAt(source, CENTER, 64, 360, [NEAR_SIDE, BEHIND_WALL]);
    expect(open.effects).toHaveLength(2);
    const walled = makeWorld(true).repulsionAt(source, CENTER, 64, 360, [NEAR_SIDE, BEHIND_WALL]);
    expect(walled.effects.map((effect) => effect.targetId)).toEqual(['near']);
    expect(walled.effects[0]?.direction?.x).toBeLessThan(0);
    expect(walled.effects[0]?.impulse).toBeGreaterThan(0);
  });

  it('磁吸：墙后的球不被吸引', () => {
    const magnet = item('magnet', CENTER, { id: 'magnet-1' });
    const nearBall = item('bowling_ball', { x: CENTER.x - 40, y: CENTER.y }, { id: 'ball-near' });
    const farBall = item('bowling_ball', { x: CENTER.x + 40, y: CENTER.y }, { id: 'ball-behind' });
    const open = makeWorld(false).attractTick(magnet, CENTER, 96, [nearBall, farBall]);
    expect(open.effects.map((effect) => effect.targetId).sort()).toEqual(['ball-behind', 'ball-near']);
    const walled = makeWorld(true).attractTick(magnet, CENTER, 96, [nearBall, farBall]);
    expect(walled.effects.map((effect) => effect.targetId)).toEqual(['ball-near']);
  });

  it('沿墙平行的目标（视线不穿墙）仍然受影响', () => {
    const below = living('below', CENTER.x, CENTER.y + 30);
    const walled = makeWorld(true).blastAt(item('bomb', CENTER), CENTER, 48, 360, [below]);
    expect(walled.effects.map((effect) => effect.targetId)).toEqual(['below']);
  });
});
