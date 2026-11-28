import { describe, expect, it } from 'vitest';
import terrainRaw from '../src/data/gameplay/terrain.json';
import { TILE_SIZE } from '../src/game/scaling';
import { SurfaceGrid } from '../src/systems/interaction/surfaceGrid';
import { TerrainGrid } from '../src/systems/map/TerrainGrid';
import type { TerrainFile } from '../src/types/gameplay';
import type { LevelDefinition } from '../src/types/level';

/** M10（湿地/积水格）：SurfaceGrid 的湿层（seedWetAt 静态、wetInRadius 临时、isWetAt 查询）。 */

const ROWS = ['#####', '#...#', '#...#', '#...#', '#####'];
const LEVEL = {
  id: 'wetland_test',
  biome: 'cave',
  tile_size: TILE_SIZE,
  width_tiles: ROWS[0]?.length ?? 0,
  height_tiles: ROWS.length,
  terrain_palette: { '#': 'wall', '.': 'ground' },
  rows: ROWS,
} as unknown as LevelDefinition;
const TERRAIN = (terrainRaw as unknown as TerrainFile).entries;
const center = (x: number, y: number) => ({ x: x * TILE_SIZE + TILE_SIZE / 2, y: y * TILE_SIZE + TILE_SIZE / 2 });

function fixtures() {
  const grid = new TerrainGrid(LEVEL, TERRAIN);
  const surface = new SurfaceGrid(grid);
  return { grid, surface };
}

describe('M10：SurfaceGrid 湿层', () => {
  it('seedWetAt 是静态标记，不随 expire() 的 nowMs 消失（不蒸发）', () => {
    const { surface } = fixtures();
    surface.seedWetAt([{ x: 1, y: 1 }, { x: 2, y: 1 }]);
    expect(surface.isWetAt(1, 1)).toBe(true);
    expect(surface.isWetAt(2, 1)).toBe(true);
    expect(surface.isWetAt(3, 1)).toBe(false);
    surface.expire(10_000_000);
    expect(surface.isWetAt(1, 1)).toBe(true);
  });

  it('seedWetAt 只覆盖可走地面格，墙格不生效', () => {
    const { surface } = fixtures();
    surface.seedWetAt([{ x: 0, y: 0 }]); // 墙
    expect(surface.isWetAt(0, 0)).toBe(false);
  });

  it('wetInRadius 是临时湿润，durationMs 到期后 expire() 会清掉', () => {
    const { surface } = fixtures();
    const changes = surface.wetInRadius(center(1, 1), 20, 1000, 5000);
    expect(changes.some((c) => c.x === 1 && c.y === 1)).toBe(true);
    expect(surface.isWetAt(1, 1)).toBe(true);
    surface.expire(1000 + 5000 - 1);
    expect(surface.isWetAt(1, 1)).toBe(true);
    surface.expire(1000 + 5000 + 1);
    expect(surface.isWetAt(1, 1)).toBe(false);
  });

  it('wetTiles 暴露当前所有湿格快照', () => {
    const { surface } = fixtures();
    surface.seedWetAt([{ x: 1, y: 1 }, { x: 2, y: 2 }]);
    expect(surface.wetTiles.length).toBe(2);
  });
});
