import { describe, expect, it } from 'vitest';
import objectsRaw from '../src/data/gameplay/objects.json';
import terrainRaw from '../src/data/gameplay/terrain.json';
import { ITEM_CATALOG } from '../src/game/inventory/defaultInventory';
import { TILE_SIZE } from '../src/game/scaling';
import { INTERACTION_PLACEHOLDERS } from '../src/systems/interaction/calculators';
import { SurfaceGrid } from '../src/systems/interaction/surfaceGrid';
import { InteractionWorld, itemInteractionEntity } from '../src/systems/interaction/world';
import { TerrainGrid } from '../src/systems/map/TerrainGrid';
import type { ItemDefinition, ObjectFile, TerrainFile } from '../src/types/gameplay';
import type { LevelDefinition } from '../src/types/level';

/**
 * 1.3 先行（用户 2026-11-28 09:47 批准）：浅水也能冻成薄冰——冷量够就冻；薄冰上角色恢复正常速度
 * （浅水 ×0.85 是设计 1.1 已定值），道具低摩擦同冰面；薄冰寿命比深水冰短；融化/火融后恢复浅水。
 * 深水：冻结后可走，融化恢复不可走（沿用 1.1 深水冰层）。
 */

// 15×9：外圈墙，地面里一片浅水，浅水中间 3×3 深水（正式图形态：深水四周是浅水）。
const ROWS = [
  '###############',
  '#.............#',
  '#..=========..#',
  '#..===~~~===..#',
  '#..===~~~===..#',
  '#..===~~~===..#',
  '#..=========..#',
  '#.............#',
  '###############',
];
const LEVEL = {
  id: 'thin_ice_test',
  biome: 'cave',
  tile_size: TILE_SIZE,
  width_tiles: ROWS[0]?.length ?? 0,
  height_tiles: ROWS.length,
  terrain_palette: { '#': 'wall', '.': 'ground', '=': 'shallow_water', '~': 'deep_water' },
  rows: ROWS,
} as unknown as LevelDefinition;
const TERRAIN = (terrainRaw as unknown as TerrainFile).entries;
const OBJECTS = (objectsRaw as unknown as ObjectFile).entries;
const center = (x: number, y: number) => ({ x: x * TILE_SIZE + TILE_SIZE / 2, y: y * TILE_SIZE + TILE_SIZE / 2 });

function fixtures() {
  const grid = new TerrainGrid(LEVEL, TERRAIN);
  const surface = new SurfaceGrid(grid);
  const world = new InteractionWorld(OBJECTS, [], surface, TILE_SIZE);
  return { grid, surface, world };
}

function item(id: string, x: number, y: number) {
  const definition = ITEM_CATALOG.get(id) as ItemDefinition;
  expect(definition, id).toBeDefined();
  return itemInteractionEntity(definition, x, y);
}

describe('1.3 先行：浅水薄冰', () => {
  it('冰瓶打在浅水上：半径内浅水格冻成薄冰（thin），角色速度从 0.85 恢复到 1，道具摩擦降为冰面摩擦', () => {
    const { grid, surface, world } = fixtures();
    expect(grid.isWalkable(4, 2)).toBe(true);
    expect(surface.isWaterAt(4, 2)).toBe(true);
    expect(surface.isWaterAt(7, 4)).toBe(true);
    expect(surface.isWaterAt(1, 1)).toBe(false);
    expect(surface.characterSpeedMultiplierAt(4, 2)).toBe(INTERACTION_PLACEHOLDERS.shallowWaterSpeedMultiplier);
    expect(surface.characterSpeedMultiplierAt(1, 1)).toBe(1);
    const at = center(4, 2);
    const result = world.releasePayload(item('ice_bottle', at.x, at.y), 'projectile_hit', at, 0);
    const frozen = result.iceChanges.filter((change) => change.state === 'frozen');
    expect(frozen.length).toBeGreaterThan(0);
    const cell = surface.iceAt(4, 2);
    expect(cell?.thin).toBe(true);
    expect(surface.characterSpeedMultiplierAt(4, 2)).toBe(1);
    expect(surface.frictionAt(4, 2)).toBe(INTERACTION_PLACEHOLDERS.iceFrictionMultiplier);
    // 地面不结冰。
    expect(surface.iceAt(2, 1)).toBeNull();
  });

  it('冷量不够（低于 thinIceMinCold）只冻深水、不冻浅水', () => {
    const { surface } = fixtures();
    surface.freezeInRadius(center(7, 4), 48, INTERACTION_PLACEHOLDERS.thinIceMinCold - 1, 0);
    expect(surface.iceAt(7, 4)?.thin).toBe(false);
    expect(surface.iceAt(4, 4)).toBeNull();
  });

  it('薄冰寿命 = 深水冰 × thinIceDurationRatio（更短）；到期后恢复浅水（仍可走、仍 ×0.85）', () => {
    const { surface } = fixtures();
    surface.freezeInRadius(center(7, 4), 64, 80, 0);
    const thin = surface.iceAt(4, 4);
    const deep = surface.iceAt(7, 4);
    expect(thin?.thin).toBe(true);
    expect(deep?.thin).toBe(false);
    const thinLife = INTERACTION_PLACEHOLDERS.iceDurationMs * INTERACTION_PLACEHOLDERS.thinIceDurationRatio;
    expect(thin?.expiresAtMs).toBe(thinLife);
    expect(deep?.expiresAtMs).toBe(INTERACTION_PLACEHOLDERS.iceDurationMs);
    expect(thinLife).toBeLessThan(INTERACTION_PLACEHOLDERS.iceDurationMs);
    const changes = surface.expire(thinLife + 1);
    expect(changes.length).toBeGreaterThan(0);
    expect(surface.iceAt(4, 4)).toBeNull();
    expect(surface.iceAt(7, 4)).not.toBeNull();
    expect(surface.isWalkable(4, 4)).toBe(true);
    expect(surface.characterSpeedMultiplierAt(4, 4)).toBe(INTERACTION_PLACEHOLDERS.shallowWaterSpeedMultiplier);
  });

  it('火瓶融化薄冰与深水冰：浅水恢复浅水，深水恢复不可走', () => {
    const { surface, world } = fixtures();
    const at = center(7, 4);
    world.releasePayload(item('ice_bottle', at.x, at.y), 'projectile_hit', at, 0);
    expect(surface.isWalkable(7, 4)).toBe(true);
    expect(surface.iceAt(5, 4)?.thin).toBe(true);
    const melt = world.releasePayload(item('fire_bottle', at.x, at.y), 'projectile_hit', at, 1000);
    expect(melt.iceChanges.some((change) => change.state === 'melted')).toBe(true);
    expect(melt.fireZones).toHaveLength(0);
    expect(world.fireZones).toHaveLength(0);
    expect(surface.iceAt(7, 4)).toBeNull();
    expect(surface.iceAt(5, 4)).toBeNull();
    expect(surface.isWalkable(7, 4)).toBe(false);
    expect(surface.isWalkable(5, 4)).toBe(true);
  });

  it('深水冰：冻结后可走、站在上面的格到期也先保留，离开后融化恢复不可走', () => {
    const { surface } = fixtures();
    surface.freezeInRadius(center(7, 4), 20, 80, 0);
    expect(surface.isWalkable(7, 4)).toBe(true);
    expect(surface.characterSpeedMultiplierAt(7, 4)).toBe(1);
    const keep = { x: 7, y: 4 };
    surface.expire(INTERACTION_PLACEHOLDERS.iceDurationMs + 1, keep);
    expect(surface.isWalkable(7, 4)).toBe(true);
    surface.expire(INTERACTION_PLACEHOLDERS.iceDurationMs + 2);
    expect(surface.isWalkable(7, 4)).toBe(false);
  });
});
