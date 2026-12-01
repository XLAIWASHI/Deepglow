import { describe, expect, it } from 'vitest';
import { hasLineOfSight, hasPixelLineOfSight, raycastWalls } from '../src/systems/map/lineOfSight';
import type { WalkabilitySource } from '../src/systems/map/connectivity';

function source(walls: string[], widthTiles = 5, heightTiles = 5): WalkabilitySource {
  const blocked = new Set(walls);
  return {
    widthTiles,
    heightTiles,
    isWalkable: (x, y) => !blocked.has(`${x},${y}`),
  };
}

describe('格网视线', () => {
  it('直线与斜线可见，墙格和越界不可见', () => {
    const grid = source(['2,2']);
    expect(hasLineOfSight(grid, { xTiles: 0, yTiles: 0 }, { xTiles: 4, yTiles: 0 })).toBe(true);
    expect(hasLineOfSight(grid, { xTiles: 0, yTiles: 0 }, { xTiles: 4, yTiles: 4 })).toBe(false);
    expect(hasLineOfSight(grid, { xTiles: 0, yTiles: 0 }, { xTiles: 2, yTiles: 2 })).toBe(false);
    expect(hasLineOfSight(grid, { xTiles: 0, yTiles: 0 }, { xTiles: 5, yTiles: 0 })).toBe(false);
  });

  it('对角穿角要求两侧邻格都可走', () => {
    expect(hasLineOfSight(source(['1,0']), { xTiles: 0, yTiles: 0 }, { xTiles: 1, yTiles: 1 })).toBe(false);
    expect(hasLineOfSight(source(['0,1']), { xTiles: 0, yTiles: 0 }, { xTiles: 1, yTiles: 1 })).toBe(false);
    expect(hasLineOfSight(source([]), { xTiles: 0, yTiles: 0 }, { xTiles: 1, yTiles: 1 })).toBe(true);
  });

  it('地图边缘的完整对角线不会越过终点', () => {
    expect(hasLineOfSight(source([]), { xTiles: 0, yTiles: 0 }, { xTiles: 4, yTiles: 4 })).toBe(true);
    expect(hasLineOfSight(source([]), { xTiles: 4, yTiles: 4 }, { xTiles: 0, yTiles: 0 })).toBe(true);
    expect(hasLineOfSight(source([]), { xTiles: 0, yTiles: 4 }, { xTiles: 4, yTiles: 0 })).toBe(true);
  });

  it(' shallow slope 墙角遮挡正反方向一致', () => {
    const grid = source(['13,17'], 15, 20);
    const from = { xTiles: 16, yTiles: 24 };
    const to = { xTiles: 11, yTiles: 9 };
    expect(hasLineOfSight(grid, from, to)).toBe(false);
    expect(hasLineOfSight(grid, to, from)).toBe(false);
  });
});

describe('像素视线', () => {
  it('格中心可见但真实线段穿墙时仍判定遮挡', () => {
    const grid = source(['6,3'], 10, 10);
    const from = { x: 33, y: 55 };
    const to = { x: 127, y: 47 };
    expect(hasPixelLineOfSight(grid, from, to)).toBe(false);
    expect(hasPixelLineOfSight(grid, to, from)).toBe(false);
    expect(hasPixelLineOfSight(source([], 10, 10), from, to)).toBe(true);
  });

  it('实际线段穿过墙格或端点位于墙格时不可见', () => {
    const grid = source(['3,2'], 8, 8);
    expect(hasPixelLineOfSight(grid, { x: 56, y: 40 }, { x: 56, y: 72 })).toBe(false);
    expect(hasPixelLineOfSight(grid, { x: 56, y: 40 }, { x: 56, y: 40 })).toBe(false);
    expect(hasPixelLineOfSight(grid, { x: 40, y: 40 }, { x: 40, y: 40 })).toBe(true);
  });

  it('越界与非法尺寸不可见', () => {
    const grid = source([], 8, 8);
    expect(hasPixelLineOfSight(grid, { x: -1, y: 40 }, { x: 40, y: 40 })).toBe(false);
    expect(hasPixelLineOfSight(grid, { x: 40, y: 40 }, { x: 40, y: 40 }, 0)).toBe(false);
  });
});

describe('I19/I23 墙体射线', () => {
  it('返回到第一堵墙的精确距离；射程内没有墙则不命中', () => {
    const grid = source(['3,0'], 8, 2);
    const hit = raycastWalls(grid, { x: 8, y: 8 }, { x: 1, y: 0 }, 200);
    expect(hit.blocked).toBe(true);
    expect(hit.distance).toBeCloseTo(40, 9);
    expect(hit.tile).toEqual({ xTiles: 3, yTiles: 0 });
    const short = raycastWalls(grid, { x: 8, y: 8 }, { x: 1, y: 0 }, 20);
    expect(short).toMatchObject({ blocked: false, distance: 20 });
  });

  it('起点在墙内为 0；地图外按墙处理', () => {
    const grid = source(['1,1'], 4, 4);
    expect(raycastWalls(grid, { x: 24, y: 24 }, { x: 1, y: 0 }, 50)).toMatchObject({ blocked: true, distance: 0 });
    const edge = raycastWalls(source([], 4, 4), { x: 8, y: 8 }, { x: -1, y: 0 }, 50);
    expect(edge.blocked).toBe(true);
    expect(edge.distance).toBeCloseTo(8, 9);
  });

  it('正好穿过格角时两侧任一为墙即命中，不能从墙角缝隙穿过', () => {
    const grid = source(['1,0'], 4, 4);
    const hit = raycastWalls(grid, { x: 8, y: 8 }, { x: 1, y: 1 }, 100);
    expect(hit.blocked).toBe(true);
    expect(hit.distance).toBeCloseTo(8 * Math.SQRT2, 6);
    expect(raycastWalls(source([], 4, 4), { x: 8, y: 8 }, { x: 1, y: 1 }, 30).blocked).toBe(false);
  });

  it('与像素视线一致：射线未命中的段可见，命中点之后不可见', () => {
    const grid = source(['5,2', '5,3', '2,6', '7,7'], 10, 10);
    const start = { x: 40, y: 40 };
    for (let i = 0; i < 24; i += 1) {
      const angle = (i / 24) * Math.PI * 2;
      const direction = { x: Math.cos(angle), y: Math.sin(angle) };
      const hit = raycastWalls(grid, start, direction, 200);
      const before = { x: start.x + direction.x * Math.max(0, hit.distance - 0.5), y: start.y + direction.y * Math.max(0, hit.distance - 0.5) };
      expect(hasPixelLineOfSight(grid, start, before), `angle ${i}`).toBe(true);
      if (hit.blocked) {
        const after = { x: start.x + direction.x * (hit.distance + 1), y: start.y + direction.y * (hit.distance + 1) };
        expect(hasPixelLineOfSight(grid, start, after), `angle ${i}`).toBe(false);
      }
    }
  });
});
