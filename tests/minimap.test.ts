import { describe, expect, it } from 'vitest';
import { HUD_LAYOUT } from '../src/game/ui/caveTheme';
import {
  buildMinimapTerrain,
  classifyTerrain,
  ExplorationGrid,
  isMinimapTerrain,
  MINIMAP_CELL,
  MINIMAP_CONFIG,
  minimapMarker,
} from '../src/game/ui/minimap';

describe('1.2 圆形小地图：地形', () => {
  it('墙/地面/浅水/深水分类：浅水按 id，深水＝不可走的水，其余按可走性', () => {
    expect(classifyTerrain('terrain_shallow_water', true)).toBe(MINIMAP_CELL.shallow);
    expect(classifyTerrain('terrain_cave_water', false)).toBe(MINIMAP_CELL.deep);
    expect(classifyTerrain('terrain_cave_water', true)).toBe(MINIMAP_CELL.shallow);
    expect(classifyTerrain('terrain_cave_floor', true)).toBe(MINIMAP_CELL.floor);
    expect(classifyTerrain('terrain_cave_wall', false)).toBe(MINIMAP_CELL.wall);
    expect(classifyTerrain(null, false)).toBe(MINIMAP_CELL.wall);
  });

  it('按格采样成一字节一格，行优先', () => {
    const terrain = buildMinimapTerrain(3, 2, (x, y) => ({
      id: x === 2 ? 'terrain_shallow_water' : null,
      walkable: y === 1 || x === 2,
    }));
    expect(isMinimapTerrain(terrain)).toBe(true);
    expect(Array.from(terrain.cells)).toEqual([0, 0, 2, 1, 1, 2]);
    expect(isMinimapTerrain({ widthTiles: 2, heightTiles: 2, cells: new Uint8Array(3) })).toBe(false);
    expect(isMinimapTerrain(null)).toBe(false);
  });
});

describe('1.2 圆形小地图：迷雾', () => {
  it('按半径揭开圆形区域；同一格再走不重复返回；越界自动裁剪', () => {
    const grid = new ExplorationGrid(40, 30);
    const first = grid.reveal(20, 15, 3);
    expect(first.length).toBeGreaterThan(20);
    expect(first.length).toBeLessThan(49);
    expect(grid.isRevealed(20, 15)).toBe(true);
    expect(grid.isRevealed(23, 15)).toBe(true);
    expect(grid.isRevealed(23, 18)).toBe(false); // 角上在圆外
    expect(grid.reveal(20, 15, 3)).toEqual([]);
    const step = grid.reveal(21, 15, 3);
    expect(step.length).toBeGreaterThan(0);
    expect(step.length).toBeLessThan(10);
    const corner = new ExplorationGrid(5, 5).reveal(0, 0, 3);
    for (const index of corner) {
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(25);
    }
    expect(grid.revealedCount).toBe(first.length + step.length);
    expect(grid.isRevealed(-1, 0)).toBe(false);
  });
});

describe('1.2 圆形小地图：标记', () => {
  it('圆内目标按比例偏移；圆外目标贴在圆边并给出方向', () => {
    const player = { x: 1000, y: 1000 };
    const near = minimapMarker(player, { x: 1000 + 16 * 5, y: 1000 }, 16);
    expect(near.onRim).toBe(false);
    expect(near.x).toBeCloseTo(MINIMAP_CONFIG.centerX + 5 * MINIMAP_CONFIG.tilePx);
    expect(near.y).toBeCloseTo(MINIMAP_CONFIG.centerY);
    const far = minimapMarker(player, { x: 1000, y: 1000 - 16 * 200 }, 16);
    expect(far.onRim).toBe(true);
    expect(far.x).toBeCloseTo(MINIMAP_CONFIG.centerX);
    expect(far.y).toBeCloseTo(MINIMAP_CONFIG.centerY - (MINIMAP_CONFIG.radiusPx - 4));
    expect(far.angle).toBeCloseTo(-Math.PI / 2);
  });

  it('小地图圆（含 4px 外环）落在 HUD 预留的左上区块内', () => {
    const { centerX, centerY, radiusPx } = MINIMAP_CONFIG;
    const outer = radiusPx + 4;
    const box = HUD_LAYOUT.minimap;
    expect(centerX - outer).toBeGreaterThanOrEqual(box.x);
    expect(centerY - outer).toBeGreaterThanOrEqual(box.y);
    expect(centerX + outer).toBeLessThanOrEqual(box.x + box.width);
    expect(centerY + outer).toBeLessThanOrEqual(box.y + box.height);
    expect(MINIMAP_CONFIG.radiusPx * 2).toBe(96);
  });
});
