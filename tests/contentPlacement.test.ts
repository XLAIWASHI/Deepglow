import { describe, expect, it } from 'vitest';
import enemiesData from '../src/data/gameplay/enemies.json';
import bossesData from '../src/data/gameplay/bosses.json';
import playerData from '../src/data/gameplay/player.json';
import objectsData from '../src/data/gameplay/objects.json';
import terrainData from '../src/data/gameplay/terrain.json';
import type { TerrainFile } from '../src/types/gameplay';
import {
  FIRST_LAYER_MAP_CONFIG,
  LayerOneMapConfigError,
  layerOneDensityCount,
  validateLayerOneMapConfig,
  type LayerOneMapConfig,
  type TilePoint,
} from '../src/systems/map/mapConfig';
import { generateLayerOneMap, type LayerOneMapResult } from '../src/systems/map/layerOneGenerator';
import {
  ContentOccupancy,
  canPlace,
  footprintFits,
  nearestPlaceable,
  pickPlaceableCells,
  pickWeightedObject,
  type PlacementQuery,
  type PlacementRule,
} from '../src/systems/map/contentPlacement';
import { CELL_FLOOR, CELL_SHALLOW_WATER, CELL_WALL, TileCellGrid } from '../src/systems/map/caveCarver';
import { reachableMask } from '../src/systems/map/connectivity';
import { TerrainGrid } from '../src/systems/map/TerrainGrid';
import { getThemeAt } from '../src/systems/map/themeDistribution';
import { SeededRng } from '../src/systems/map/seededRandom';

/**
 * 检查点 4a：I28（体型落位/跨类型不重叠/交互物按面积与主题）、I40（出生安全腔）、I24（桃金在支路末端）、
 * I10（出口在 Boss 战区域内的安全格）。断言的下限一律从 enemies/bosses/player/objects 真实数据推导，
 * 不照抄配置值。
 */

interface Sized { readonly id: string }
interface EnemyEntry extends Sized {
  readonly collision: { readonly radius?: number; readonly width?: number; readonly height?: number };
  readonly behavior?: { readonly params?: { readonly aggro_range_px?: number } };
}
interface RectEntry extends Sized {
  readonly collision: { readonly width?: number; readonly height?: number; readonly radius?: number };
}

const CONFIG = FIRST_LAYER_MAP_CONFIG;
const TILE = CONFIG.tileSize;
const TERRAIN = (terrainData as unknown as TerrainFile).entries;
const ENEMIES = (enemiesData as unknown as { entries: EnemyEntry[] }).entries;
const BOSSES = (bossesData as unknown as { entries: RectEntry[] }).entries;
const PLAYER = (playerData as unknown as { entries: RectEntry[] }).entries[0];
const OBJECTS = (objectsData as unknown as { entries: RectEntry[] }).entries;

function sizeOf(entry: { collision: { radius?: number; width?: number; height?: number } }): number {
  const c = entry.collision;
  if (typeof c.radius === 'number') return c.radius * 2;
  return Math.max(c.width ?? 0, c.height ?? 0);
}

/** 尺寸为 size 的碰撞体以格中心为中心时，完整落在可走格上所需的最小方块半径。 */
function minFootprint(sizePx: number): number {
  return Math.max(0, Math.ceil(sizePx / 2 / TILE - 0.5));
}

function aggroOf(enemyId: string): number {
  const aggro = ENEMIES.find((entry) => entry.id === enemyId)?.behavior?.params?.aggro_range_px;
  if (typeof aggro !== 'number') throw new Error(`enemies.json 缺少 ${enemyId} 的 aggro_range_px`);
  return aggro;
}

function radiusOf(enemyId: string): number {
  const entry = ENEMIES.find((candidate) => candidate.id === enemyId);
  if (!entry) throw new Error(`enemies.json 缺少 ${enemyId}`);
  return sizeOf(entry) / 2;
}

const PLAYER_HALF_DIAGONAL = Math.hypot((PLAYER?.collision.width ?? 0) / 2, (PLAYER?.collision.height ?? 0) / 2);

function chebyshev(a: TilePoint, b: TilePoint): number {
  return Math.max(Math.abs(a.xTiles - b.xTiles), Math.abs(a.yTiles - b.yTiles));
}

function pxBetween(a: TilePoint, b: TilePoint): number {
  return Math.hypot(a.xTiles - b.xTiles, a.yTiles - b.yTiles) * TILE;
}

function within(rect: { xTiles: number; yTiles: number; widthTiles: number; heightTiles: number }, p: TilePoint): boolean {
  return p.xTiles >= rect.xTiles && p.yTiles >= rect.yTiles &&
    p.xTiles < rect.xTiles + rect.widthTiles && p.yTiles < rect.yTiles + rect.heightTiles;
}

// ---------- 小网格反例 ----------

function openGrid(width: number, height: number): TileCellGrid {
  return new TileCellGrid(width, height, CELL_FLOOR);
}

function queryFor(grid: TileCellGrid, spawn: TilePoint = { xTiles: 0, yTiles: 0 }): PlacementQuery {
  return { grid, mask: reachableMask(grid, spawn.xTiles, spawn.yTiles), spawn, tileSize: 16 };
}

function rule(overrides: Partial<PlacementRule> = {}): PlacementRule {
  return {
    kind: 'enemy',
    footprintTiles: 1,
    footprintWalkable: true,
    requireFloor: false,
    minSpawnDistancePx: 0,
    allowSameKindOverlap: false,
    ...overrides,
  };
}

describe('内容落位纯逻辑：体型、可达、出生安全距离与跨类型占用', () => {
  it('体型方块里有一格是墙就拒绝，挪开一格就接受；requireFloor 拒绝浅水', () => {
    const grid = openGrid(6, 6);
    grid.setCell(3, 3, CELL_WALL);
    grid.setCell(1, 2, CELL_SHALLOW_WATER);
    const query = queryFor(grid);
    expect(footprintFits(query, { xTiles: 2, yTiles: 2 }, 1, false)).toBe(false);
    expect(footprintFits(query, { xTiles: 1, yTiles: 1 }, 1, false)).toBe(true);
    expect(footprintFits(query, { xTiles: 1, yTiles: 1 }, 1, true)).toBe(false);
    expect(footprintFits(query, { xTiles: 1, yTiles: 1 }, 0, true)).toBe(true);
    // 体型半径 0 只看锚点：墙格本身不可站，旁边的格可以。
    expect(footprintFits(query, { xTiles: 3, yTiles: 3 }, 0, false)).toBe(false);
    expect(footprintFits(query, { xTiles: 3, yTiles: 2 }, 0, false)).toBe(true);
  });

  it('从出生点不可达的格即使是地面也不能放', () => {
    const grid = openGrid(7, 3);
    for (let y = 0; y < 3; y += 1) grid.setCell(3, y, CELL_WALL);
    const query = queryFor(grid, { xTiles: 0, yTiles: 1 });
    const occupancy = new ContentOccupancy(7, 3);
    expect(canPlace(query, occupancy, { xTiles: 1, yTiles: 1 }, rule({ footprintTiles: 0 }))).toBe(true);
    expect(canPlace(query, occupancy, { xTiles: 5, yTiles: 1 }, rule({ footprintTiles: 0 }))).toBe(false);
  });

  it('出生安全距离按格中心像素距离判定：差一格被拒，刚够才放行', () => {
    const grid = openGrid(8, 1);
    const query = queryFor(grid, { xTiles: 0, yTiles: 0 });
    const occupancy = new ContentOccupancy(8, 1);
    const safe = rule({ footprintTiles: 0, minSpawnDistancePx: 48 });
    expect(canPlace(query, occupancy, { xTiles: 2, yTiles: 0 }, safe)).toBe(false);
    expect(canPlace(query, occupancy, { xTiles: 3, yTiles: 0 }, safe)).toBe(true);
  });

  it('异类方块相交即冲突、贴边相邻也算相交；同类装饰可成簇但锚点不能重复', () => {
    const occupancy = new ContentOccupancy(12, 12);
    occupancy.reserve({ xTiles: 5, yTiles: 5 }, 1, 'enemy');
    expect(occupancy.conflicts({ xTiles: 7, yTiles: 5 }, 1, 'prop', false)).toBe(true);
    expect(occupancy.conflicts({ xTiles: 8, yTiles: 5 }, 1, 'prop', false)).toBe(false);
    expect(occupancy.conflicts({ xTiles: 7, yTiles: 5 }, 1, 'enemy', false)).toBe(true);
    occupancy.reserve({ xTiles: 2, yTiles: 9 }, 1, 'decor');
    expect(occupancy.conflicts({ xTiles: 3, yTiles: 9 }, 1, 'decor', true)).toBe(false);
    expect(occupancy.conflicts({ xTiles: 2, yTiles: 9 }, 1, 'decor', true)).toBe(true);
    expect(occupancy.conflicts({ xTiles: 3, yTiles: 9 }, 1, 'resource', false)).toBe(true);
    expect(occupancy.ownerAt(6, 6)).toBe('enemy');
    expect(occupancy.ownerAt(0, 0)).toBeNull();
  });

  it('nearestPlaceable 取最近合法格、同距按扫描顺序稳定；没有合法格返回 null', () => {
    const grid = openGrid(11, 11);
    grid.setCell(5, 5, CELL_WALL);
    const query = queryFor(grid);
    const occupancy = new ContentOccupancy(11, 11);
    const rect = { xTiles: 0, yTiles: 0, widthTiles: 11, heightTiles: 11 };
    const first = nearestPlaceable(query, occupancy, rect, { xTiles: 5, yTiles: 5 }, rule({ footprintTiles: 0 }));
    expect(first).toEqual({ xTiles: 5, yTiles: 4 });
    // 半径 1 的体型必须离开墙格一整圈。
    const big = nearestPlaceable(query, occupancy, rect, { xTiles: 5, yTiles: 5 }, rule({ footprintTiles: 1 }));
    expect(big && chebyshev(big, { xTiles: 5, yTiles: 5 })).toBe(2);
    const blocked = openGrid(3, 3);
    blocked.setCell(1, 1, CELL_WALL);
    expect(nearestPlaceable(queryFor(blocked), new ContentOccupancy(3, 3), { xTiles: 0, yTiles: 0, widthTiles: 3, heightTiles: 3 }, { xTiles: 1, yTiles: 1 }, rule({ footprintTiles: 1 }))).toBeNull();
  });

  it('pickPlaceableCells 同 seed 复现、互不相交；空间不够时宁可不足额也不叠放', () => {
    const grid = openGrid(9, 9);
    const query = queryFor(grid);
    const rect = { xTiles: 0, yTiles: 0, widthTiles: 9, heightTiles: 9 };
    const a = pickPlaceableCells(query, new ContentOccupancy(9, 9), rect, 50, rule({ footprintTiles: 1 }), new SeededRng(3));
    const b = pickPlaceableCells(query, new ContentOccupancy(9, 9), rect, 50, rule({ footprintTiles: 1 }), new SeededRng(3));
    expect(a).toEqual(b);
    // 9×9 里 3×3 方块互不相交最多 9 个，要 50 个也只能给出 ≤9 个。
    expect(a.length).toBeGreaterThan(0);
    expect(a.length).toBeLessThanOrEqual(9);
    for (let i = 0; i < a.length; i += 1) {
      for (let j = i + 1; j < a.length; j += 1) {
        expect(chebyshev(a[i]!, a[j]!)).toBeGreaterThan(2);
      }
    }
  });

  it('权重为 0 的对象永远抽不到，空池返回 null', () => {
    const rng = new SeededRng(11);
    const pool = [{ objectId: 'spring', weight: 0 }, { objectId: 'flammable_vine', weight: 2 }];
    for (let i = 0; i < 200; i += 1) expect(pickWeightedObject(pool, rng)).toBe('flammable_vine');
    expect(pickWeightedObject([], rng)).toBeNull();
    expect(pickWeightedObject([{ objectId: 'spring', weight: 0 }], rng)).toBeNull();
  });

  it('非法落位/交互物配置被拒绝', () => {
    const withPlacement = (placement: Partial<LayerOneMapConfig['placement']>): LayerOneMapConfig => ({
      ...CONFIG,
      placement: { ...CONFIG.placement, ...placement },
    });
    expect(() => validateLayerOneMapConfig(withPlacement({ spawnEnemyExclusionPx: -1 }))).toThrow(LayerOneMapConfigError);
    expect(() => validateLayerOneMapConfig(withPlacement({ spawnClearanceTiles: 1.5 }))).toThrow(LayerOneMapConfigError);
    expect(() => validateLayerOneMapConfig(withPlacement({ footprintTiles: { ...CONFIG.placement.footprintTiles, enemy: -1 } }))).toThrow(LayerOneMapConfigError);
    expect(() => validateLayerOneMapConfig({
      ...CONFIG,
      interactables: { ...CONFIG.interactables, themePools: { ...CONFIG.interactables.themePools, default: [] } },
    })).toThrow(LayerOneMapConfigError);
    expect(() => validateLayerOneMapConfig({ ...CONFIG, specialEnemy: { enemyId: '', encounterId: 'x', count: 5 } })).toThrow(LayerOneMapConfigError);
    expect(() => validateLayerOneMapConfig({ ...CONFIG, specialEnemy: { enemyId: 'peach_slime', encounterId: 'x', count: 0 } })).toThrow(LayerOneMapConfigError);
    expect(() => validateLayerOneMapConfig({ ...CONFIG, specialEnemy: { enemyId: 'peach_slime', encounterId: 'x', count: 1.5 } })).toThrow(LayerOneMapConfigError);
  });
});

// ---------- 配置下限来自真实数据 ----------

describe('落位配置的下限按真实碰撞体与索敌距离校验', () => {
  it('出生安全腔排除距离覆盖每种敌人「索敌距离＋敌人半径＋玩家半对角」', () => {
    const ids = [...CONFIG.enemies.enemyIds, CONFIG.specialEnemy.enemyId];
    const required = Math.max(...ids.map((id) => aggroOf(id) + radiusOf(id))) + PLAYER_HALF_DIAGONAL;
    expect(CONFIG.placement.spawnEnemyExclusionPx).toBeGreaterThanOrEqual(required);
  });

  it('体型半径不小于敌人/Boss/出口门/交互物/装饰的碰撞尺寸', () => {
    const footprint = CONFIG.placement.footprintTiles;
    const enemyIds = [...CONFIG.enemies.enemyIds, CONFIG.specialEnemy.enemyId];
    for (const id of enemyIds) expect(footprint.enemy).toBeGreaterThanOrEqual(minFootprint(radiusOf(id) * 2));
    const boss = BOSSES.find((entry) => entry.id === 'ancient_skeleton');
    expect(boss).toBeDefined();
    expect(footprint.boss).toBeGreaterThanOrEqual(minFootprint(boss ? sizeOf(boss) : Infinity));
    const gate = OBJECTS.find((entry) => entry.id === 'layer_gate');
    expect(footprint.exit).toBeGreaterThanOrEqual(minFootprint(Math.max(gate ? sizeOf(gate) : Infinity, PLAYER ? sizeOf(PLAYER) : Infinity)));
    const propIds = new Set(Object.values(CONFIG.interactables.themePools).flat().map((entry) => entry.objectId));
    for (const id of propIds) {
      const object = OBJECTS.find((entry) => entry.id === id);
      expect(object, id).toBeDefined();
      expect(footprint.prop).toBeGreaterThanOrEqual(minFootprint(object ? sizeOf(object) : Infinity));
    }
    for (const id of ['glow_mushroom', 'crystal_cluster', 'ancient_rubble', 'bone_pile', 'metal_scrap']) {
      const object = OBJECTS.find((entry) => entry.id === id);
      expect(footprint.decor).toBeGreaterThanOrEqual(minFootprint(object ? sizeOf(object) : Infinity));
    }
  });
});

// ---------- 多 seed 统计 ----------

const SEEDS = [1, 5, 8, 42, 777, 4242, CONFIG.defaultSeed];
const RESULTS = SEEDS.map((seed) => generateLayerOneMap(CONFIG, seed));

interface Placed { readonly kind: string; readonly point: TilePoint; readonly radius: number }

function enemyPlacements(result: LayerOneMapResult): Array<{ id: string; point: TilePoint; encounterId: string }> {
  const encounters = [...result.encounters, ...result.specialEncounters];
  return encounters.map((encounter) => ({
    id: encounter.enemy_ids[0] ?? '',
    encounterId: encounter.encounter_id,
    point: { xTiles: encounter.x_tiles, yTiles: encounter.y_tiles },
  }));
}

function allPlacements(result: LayerOneMapResult): Placed[] {
  const f = CONFIG.placement.footprintTiles;
  const decor = result.level.object_placements.filter((p) => p.instance_id.startsWith('decor_'));
  return [
    { kind: 'spawn', point: result.spawn, radius: CONFIG.placement.spawnClearanceTiles },
    { kind: 'boss', point: result.bossSpawn, radius: f.boss },
    { kind: 'exit', point: result.exit, radius: f.exit },
    ...enemyPlacements(result).map((enemy) => ({ kind: 'enemy', point: enemy.point, radius: f.enemy })),
    ...result.props.map((prop) => ({ kind: 'prop', point: prop.point, radius: f.prop })),
    ...result.resourcePoints.map((point) => ({ kind: 'resource', point, radius: f.resource })),
    ...decor.map((p) => ({ kind: 'decor', point: { xTiles: p.x_tiles, yTiles: p.y_tiles }, radius: f.decor })),
  ];
}

function standable(result: LayerOneMapResult, mask: Uint8Array, p: TilePoint, floorOnly: boolean): boolean {
  const row = result.level.rows[p.yTiles] ?? '';
  const cell = row[p.xTiles];
  const ok = floorOnly ? cell === '.' : cell === '.' || cell === '=';
  return ok && mask[p.yTiles * result.level.width_tiles + p.xTiles] === 1;
}

function squareStandable(result: LayerOneMapResult, mask: Uint8Array, center: TilePoint, radius: number, floorOnly: boolean): boolean {
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (!standable(result, mask, { xTiles: center.xTiles + dx, yTiles: center.yTiles + dy }, floorOnly)) return false;
    }
  }
  return true;
}

function maskOf(result: LayerOneMapResult): Uint8Array {
  return reachableMask(new TerrainGrid(result.level, TERRAIN), result.spawn.xTiles, result.spawn.yTiles);
}

describe('正式第一层多 seed：出生安全腔（I40）', () => {
  it.each(RESULTS.map((result) => [result.seed, result] as const))(
    '种子 %i：每只敌人（含支路遭遇、Boss 场遭遇、桃金）都在其索敌范围＋体型之外',
    (_seed, result) => {
      const enemies = enemyPlacements(result);
      expect(enemies.length).toBeGreaterThan(0);
      for (const enemy of enemies) {
        const required = aggroOf(enemy.id) + radiusOf(enemy.id) + PLAYER_HALF_DIAGONAL;
        expect(pxBetween(enemy.point, result.spawn), `${enemy.encounterId} ${enemy.id}`).toBeGreaterThan(required);
      }
    },
  );

  it('种子 8 回归：旧实现绿史莱姆遭遇点距出生点约 179px（< 索敌 200px），现在最近的敌人也在 260px 外', () => {
    const result = RESULTS[SEEDS.indexOf(8)]!;
    const nearest = Math.min(...enemyPlacements(result).map((enemy) => pxBetween(enemy.point, result.spawn)));
    expect(nearest).toBeGreaterThanOrEqual(CONFIG.placement.spawnEnemyExclusionPx);
    expect(nearest).toBeGreaterThan(aggroOf('green_slime'));
  });

  it('出生点自身的 3×3 空位不被任何内容占用', () => {
    for (const result of RESULTS) {
      for (const item of allPlacements(result)) {
        if (item.kind === 'spawn') continue;
        expect(chebyshev(item.point, result.spawn), `${result.seed} ${item.kind}`).toBeGreaterThan(
          CONFIG.placement.spawnClearanceTiles + item.radius,
        );
      }
    }
  });
});

describe('正式第一层多 seed：体型落位与跨类型不重叠（I28）', () => {
  it('敌人/Boss/交互物的体型方块全部可站且从出生点可达；出口方块全部是地面', () => {
    const f = CONFIG.placement.footprintTiles;
    for (const result of RESULTS) {
      const mask = maskOf(result);
      for (const enemy of enemyPlacements(result)) {
        expect(squareStandable(result, mask, enemy.point, f.enemy, false), `${result.seed} ${enemy.encounterId}`).toBe(true);
      }
      expect(squareStandable(result, mask, result.bossSpawn, f.boss, false), `${result.seed} boss`).toBe(true);
      expect(squareStandable(result, mask, result.exit, f.exit, true), `${result.seed} exit`).toBe(true);
      for (const prop of result.props) {
        expect(squareStandable(result, mask, prop.point, f.prop, true), `${result.seed} ${prop.instanceId}`).toBe(true);
      }
      for (const point of result.resourcePoints) expect(standable(result, mask, point, true)).toBe(true);
    }
  });

  it('不同类型内容的体型方块两两不相交；同类非装饰内容也不叠放，装饰锚点不重复', () => {
    for (const result of RESULTS) {
      const placed = allPlacements(result);
      const anchors = new Set<string>();
      for (let i = 0; i < placed.length; i += 1) {
        const a = placed[i]!;
        const key = `${a.point.xTiles},${a.point.yTiles}`;
        expect(anchors.has(key), `${result.seed} 锚点重复 ${a.kind}@${key}`).toBe(false);
        anchors.add(key);
        for (let j = i + 1; j < placed.length; j += 1) {
          const b = placed[j]!;
          if (a.kind === 'decor' && b.kind === 'decor') continue;
          expect(
            chebyshev(a.point, b.point) > a.radius + b.radius,
            `${result.seed} ${a.kind}@${key} 与 ${b.kind}@${b.point.xTiles},${b.point.yTiles} 相交`,
          ).toBe(true);
        }
      }
    }
  });
});

describe('正式第一层多 seed：交互物按面积与生态主题生成（I28）', () => {
  it('数量按面积密度推导，对象来自落点主题的权重池，只落在探索腔，并写入 level.object_placements', () => {
    const expected = layerOneDensityCount(CONFIG, CONFIG.interactables.perThousandTiles);
    expect(expected).toBeGreaterThan(0);
    for (const result of RESULTS) {
      expect(result.props).toHaveLength(expected);
      const explore = result.nodes.filter((node) => node.role === 'hub' || node.role === 'minor');
      for (const prop of result.props) {
        const theme = getThemeAt(result.themes, prop.point.xTiles, prop.point.yTiles);
        expect(prop.theme).toBe(theme);
        const pool = theme ? CONFIG.interactables.themePools[theme] : CONFIG.interactables.themePools.default;
        expect(pool.filter((entry) => entry.weight > 0).map((entry) => entry.objectId)).toContain(prop.objectId);
        expect(explore.some((node) => within(node.interior, prop.point)), `${result.seed} ${prop.instanceId}`).toBe(true);
        expect(result.level.object_placements).toContainEqual({
          instance_id: prop.instanceId,
          definition_id: prop.objectId,
          x_tiles: prop.point.xTiles,
          y_tiles: prop.point.yTiles,
        });
      }
    }
  });

  it('交互物不再与前几个遭遇点同格（旧 formalProps 做法的反例）', () => {
    for (const result of RESULTS) {
      const encounterTiles = new Set(result.encounters.map((enc) => `${enc.x_tiles},${enc.y_tiles}`));
      for (const placement of result.level.object_placements) {
        expect(encounterTiles.has(`${placement.x_tiles},${placement.y_tiles}`)).toBe(false);
      }
    }
  });

  it('换成更小的地图配置，交互物数量随面积变少（不是写死 6 个）', () => {
    const small: LayerOneMapConfig = {
      ...CONFIG,
      widthTiles: 120,
      heightTiles: 70,
      nodes: {
        ...CONFIG.nodes,
        roles: [
          { role: 'supply', count: [1, 1], radiusTiles: [7, 9] },
          { role: 'hub', count: [3, 4], radiusTiles: [11, 14] },
          { role: 'boss', count: [1, 1], radiusTiles: [11, 13] },
          { role: 'minor', count: [2, 6], radiusTiles: [5, 7], fillChance: 0.6 },
        ],
        minNodeDistanceTiles: 22,
        minSpawnToBossTiles: 35,
      },
    };
    const smallCount = layerOneDensityCount(small, small.interactables.perThousandTiles);
    expect(smallCount).toBeLessThan(layerOneDensityCount(CONFIG, CONFIG.interactables.perThousandTiles));
    expect(generateLayerOneMap(small, 31_337).props.length).toBe(smallCount);
  });
});

describe('正式第一层多 seed：桃金在支路末端（I24）与 Boss 后出口（I10）', () => {
  it('每局恰好 5 只桃金，各占不同支路末端内容半径，末端标记 special 且不再放普通内容', () => {
    const tipsUsed = new Set<number>();
    for (const result of RESULTS) {
      const specials = result.specialEncounters;
      expect(specials, String(result.seed)).toHaveLength(CONFIG.specialEnemy.count);
      expect(new Set(specials.map((special) => special.encounter_id)).size).toBe(specials.length);
      const tipsThisSeed = new Set<number>();
      for (const special of specials) {
        expect(special.enemy_ids).toEqual([CONFIG.specialEnemy.enemyId]);
        expect(special.encounter_id.startsWith(`${CONFIG.specialEnemy.encounterId}_`)).toBe(true);
        expect(special.placement).toBe('branch_tip');
        const tipIndex = special.tipIndex ?? -1;
        expect(tipsThisSeed.has(tipIndex)).toBe(false);
        tipsThisSeed.add(tipIndex);
        const tip = result.branchTips[tipIndex];
        expect(tip).toBeDefined();
        if (tip) {
          expect(chebyshev(tip, { xTiles: special.x_tiles, yTiles: special.y_tiles })).toBeLessThanOrEqual(
            CONFIG.branches.tipContentRadiusTiles,
          );
        }
        const forTip = result.tipContents.filter((content) => content.tipIndex === tipIndex);
        expect(forTip.map((content) => content.kind)).toEqual(['special']);
        // 不计入普通遭遇，也不在第一个 hub 中心（旧实现位置）。
        const firstHub = result.nodes.find((node) => node.role === 'hub');
        expect(firstHub && firstHub.center.xTiles === special.x_tiles && firstHub.center.yTiles === special.y_tiles).toBe(false);
        expect(result.level.encounters.filter((enc) => enc.encounter_id === special.encounter_id)).toHaveLength(1);
        tipsUsed.add(tipIndex);
      }
      expect(result.encounters.some((enc) => enc.enemy_ids.includes(CONFIG.specialEnemy.enemyId))).toBe(false);
    }
    // 种子决定：多个 seed 不会总是同一组支路序号。
    expect(tipsUsed.size).toBeGreaterThan(1);
  });

  it('同 seed 桃金与出口位置完全复现', () => {
    const again = generateLayerOneMap(CONFIG, 42);
    const first = RESULTS[SEEDS.indexOf(42)]!;
    expect(again.specialEncounters).toEqual(first.specialEncounters);
    expect(again.exit).toEqual(first.exit);
    expect(again.props).toEqual(first.props);
  });

  it('出口在 Boss 腔内、与 Boss 落点不重叠、写入 level.exit；Boss 场入口只作为调试标记保留', () => {
    for (const result of RESULTS) {
      const boss = result.nodes.find((node) => node.role === 'boss');
      expect(boss).toBeDefined();
      if (!boss) continue;
      expect(within(boss.interior, result.exit), String(result.seed)).toBe(true);
      expect(within(boss.interior, result.bossSpawn)).toBe(true);
      expect(chebyshev(result.exit, result.bossSpawn)).toBeGreaterThan(
        CONFIG.placement.footprintTiles.exit + CONFIG.placement.footprintTiles.boss,
      );
      expect(result.level.exit).toEqual({ x_tiles: result.exit.xTiles, y_tiles: result.exit.yTiles });
      expect(result.level.goal).toEqual({ x_tiles: result.bossSpawn.xTiles, y_tiles: result.bossSpawn.yTiles });
    }
  });

  it('回退布局没有支路：5 只桃金退到探索腔中步行最远的可放格，出口仍在 Boss 腔内', () => {
    const fallback = generateLayerOneMap(CONFIG, 7, { maxAttempts: 0 });
    expect(fallback.usedFallback).toBe(true);
    expect(fallback.branchTips).toHaveLength(0);
    expect(fallback.specialEncounters).toHaveLength(CONFIG.specialEnemy.count);
    const required = aggroOf(CONFIG.specialEnemy.enemyId) + radiusOf(CONFIG.specialEnemy.enemyId) + PLAYER_HALF_DIAGONAL;
    const occupied = new Set<string>();
    for (const special of fallback.specialEncounters) {
      expect(special.placement).toBe('farthest_reachable');
      expect(pxBetween({ xTiles: special.x_tiles, yTiles: special.y_tiles }, fallback.spawn)).toBeGreaterThan(required);
      occupied.add(`${special.x_tiles},${special.y_tiles}`);
    }
    expect(occupied.size).toBe(fallback.specialEncounters.length);
    const boss = fallback.nodes.find((node) => node.role === 'boss');
    expect(boss && within(boss.interior, fallback.exit)).toBe(true);
  });
});
