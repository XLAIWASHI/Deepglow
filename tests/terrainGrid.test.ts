import { describe, expect, it } from 'vitest';
import caveData from '../src/data/levels/cave.json';
import terrainData from '../src/data/gameplay/terrain.json';
import type { TerrainDefinition, TerrainFile } from '../src/types/gameplay';
import type { LevelDefinition, LevelFile } from '../src/types/level';
import { OUT_OF_BOUNDS_FRICTION, TerrainGrid } from '../src/systems/map/TerrainGrid';

const CAVE_FILE = caveData as unknown as LevelFile;
const TERRAIN_FILE = terrainData as unknown as TerrainFile;

function caveTest(): LevelDefinition {
  const level = CAVE_FILE.entries.find((entry) => entry.id === 'cave_test');
  if (!level) throw new Error('缺少 cave_test');
  return level;
}

function terrainById(id: string): TerrainDefinition {
  const terrain = TERRAIN_FILE.entries.find((entry) => entry.id === id);
  if (!terrain) throw new Error(`缺少地形：${id}`);
  return terrain;
}

function syntheticLevel(overrides: Partial<LevelDefinition>): LevelDefinition {
  return {
    width_tiles: 2,
    height_tiles: 2,
    tile_size: 16,
    terrain_palette: { '#': 'wall', '.': 'ground' },
    rows: ['##', '..'],
    ...overrides,
  } as LevelDefinition;
}

describe('TerrainGrid 真实 cave_test', () => {
  const grid = new TerrainGrid(caveTest(), TERRAIN_FILE.entries);

  it('尺寸与格心数据来自 64×36 关卡', () => {
    expect(grid.widthTiles).toBe(64);
    expect(grid.heightTiles).toBe(36);
    expect(grid.tileSize).toBe(16);
  });

  it('墙阻挡、地面可走，asset_id 与 gid 来自地形定义', () => {
    expect(grid.terrainIdAt(0, 0)).toBe('wall');
    expect(grid.assetIdAt(0, 0)).toBe('terrain_cave_wall');
    expect(grid.firstGidAt(0, 0)).toBe(1);
    expect(grid.isWalkable(0, 0)).toBe(false);
    expect(grid.collides(0, 0)).toBe(true);

    expect(grid.terrainIdAt(1, 1)).toBe('ground');
    expect(grid.assetIdAt(1, 1)).toBe('terrain_cave_ground');
    expect(grid.firstGidAt(1, 1)).toBe(0);
    expect(grid.isWalkable(1, 1)).toBe(true);
    expect(grid.collides(1, 1)).toBe(false);
    expect(grid.frictionAt(1, 1)).toBe(1);
  });

  it('出生点 (2,2) 可行走', () => {
    expect(grid.isWalkable(2, 2)).toBe(true);
    expect(grid.collides(2, 2)).toBe(false);
  });

  it('越界与小数坐标返回安全值', () => {
    for (const [x, y] of [
      [-1, 0],
      [64, 0],
      [0, -1],
      [0, 36],
      [1.5, 1],
    ] as const) {
      expect(grid.inBounds(x, y)).toBe(false);
      expect(grid.definitionAt(x, y)).toBeNull();
      expect(grid.terrainIdAt(x, y)).toBeNull();
      expect(grid.assetIdAt(x, y)).toBeNull();
      expect(grid.terrainIndexAt(x, y)).toBe(-1);
      expect(grid.firstGidAt(x, y)).toBe(-1);
      expect(grid.isWalkable(x, y)).toBe(false);
      expect(grid.collides(x, y)).toBe(true);
      expect(grid.frictionAt(x, y)).toBe(OUT_OF_BOUNDS_FRICTION);
    }
  });
});

describe('TerrainGrid 查询语义', () => {
  const level = syntheticLevel({
    terrain_palette: { '#': 'wall', d: 'deep_water', s: 'shallow_water', '.': 'ground' },
    rows: ['#d', 's.'],
  });
  const grid = new TerrainGrid(level, TERRAIN_FILE.entries);

  it('深水不可走但不实心，浅滩可走不实心', () => {
    expect(grid.terrainIdAt(1, 0)).toBe('deep_water');
    expect(grid.isWalkable(1, 0)).toBe(false);
    expect(grid.collides(1, 0)).toBe(false);
    expect(grid.firstGidAt(1, 0)).toBe(2);

    expect(grid.terrainIdAt(0, 1)).toBe('shallow_water');
    expect(grid.isWalkable(0, 1)).toBe(true);
    expect(grid.collides(0, 1)).toBe(false);
    expect(grid.firstGidAt(0, 1)).toBe(3);
  });
});

describe('TerrainGrid 输入防御', () => {
  it('行宽/行数与关卡尺寸不一致时报错', () => {
    expect(
      () => new TerrainGrid(syntheticLevel({ rows: ['#', '..'] }), TERRAIN_FILE.entries),
    ).toThrow(/宽度/);
    expect(
      () => new TerrainGrid(syntheticLevel({ rows: ['##'] }), TERRAIN_FILE.entries),
    ).toThrow(/行数/);
  });

  it('未知地图字符或未登记地形 ID 报错', () => {
    expect(
      () =>
        new TerrainGrid(
          syntheticLevel({ width_tiles: 1, height_tiles: 1, rows: ['X'] }),
          TERRAIN_FILE.entries,
        ),
    ).toThrow(/未在 terrain_palette 中登记/);
    expect(
      () =>
        new TerrainGrid(
          syntheticLevel({
            width_tiles: 1,
            height_tiles: 1,
            rows: ['#'],
            terrain_palette: { '#': 'lava' },
          }),
          TERRAIN_FILE.entries,
        ),
    ).toThrow(/未登记地形/);
  });

  it('地形定义重复时报错', () => {
    const wall = terrainById('wall');
    expect(
      () => new TerrainGrid(caveTest(), [wall, wall]),
    ).toThrow(/地形定义重复/);
  });
});
