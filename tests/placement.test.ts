import { describe, expect, it } from 'vitest';
import { PLACEMENT_CONFIG } from '../src/systems/interaction/gadgetConfig';
import {
  PLACEMENT_REASON_TEXT,
  isWithinPlacementRange,
  placementCells,
  validatePlacement,
  type PlacementQuery,
} from '../src/systems/interaction/placement';

/** '#' 墙、'=' 浅水、'~' 深水、'x' 不可容纳、'.' 地面、'o' 已有物体。 */
function query(rows: string[]): PlacementQuery {
  return {
    terrainAt: (x, y) => {
      const row = rows[y];
      const char = row?.[x];
      if (row === undefined || char === undefined || x < 0 || y < 0) return 'out_of_bounds';
      if (char === '#') return 'wall';
      if (char === '=' || char === '~') return 'water';
      if (char === 'x') return 'blocked';
      return 'open';
    },
    isOccupied: (x, y) => rows[y]?.[x] === 'o',
  };
}

const MAP = [
  '#####',
  '#.#.#',
  '#~.o#',
  '#...#',
  '#####',
];
const CENTER = { x: 2, y: 2 };

describe('I22 放置：以玩家所在格为中心的 3×3', () => {
  it('设计已定 3×3：候选 9 格，含玩家所在格', () => {
    expect(PLACEMENT_CONFIG.rangeTiles).toBe(1);
    const cells = placementCells(CENTER);
    expect(cells).toHaveLength(9);
    expect(cells).toContainEqual(CENTER);
    expect(cells).toContainEqual({ x: 1, y: 1 });
    expect(cells).toContainEqual({ x: 3, y: 3 });
    expect(cells).not.toContainEqual({ x: 4, y: 2 });
  });

  it('玩家脚下与相邻空地有效', () => {
    expect(validatePlacement(CENTER, CENTER, query(MAP)).ok).toBe(true);
    expect(validatePlacement(CENTER, { x: 3, y: 3 }, query(MAP)).ok).toBe(true);
    expect(validatePlacement(CENTER, { x: 1, y: 3 }, query(MAP)).ok).toBe(true);
  });

  it('拒绝墙、浅水、深水、已有物体、越界与 3×3 之外，并给出原因', () => {
    const q = query(MAP);
    expect(validatePlacement(CENTER, { x: 2, y: 1 }, q)).toMatchObject({ ok: false, reason: 'wall' });
    expect(validatePlacement(CENTER, { x: 1, y: 2 }, q)).toMatchObject({ ok: false, reason: 'water' });
    expect(validatePlacement(CENTER, { x: 3, y: 2 }, q)).toMatchObject({ ok: false, reason: 'occupied' });
    expect(validatePlacement({ x: 0, y: 0 }, { x: -1, y: 0 }, q)).toMatchObject({ ok: false, reason: 'out_of_bounds' });
    expect(validatePlacement(CENTER, { x: 4, y: 2 }, q)).toMatchObject({ ok: false, reason: 'out_of_range' });
    for (const reason of ['wall', 'water', 'blocked', 'occupied', 'out_of_bounds', 'out_of_range'] as const) {
      expect(PLACEMENT_REASON_TEXT[reason].length).toBeGreaterThan(0);
    }
  });

  it('浅水即使可涉水行走也拒绝放置；不可容纳格仍走 blocked', () => {
    const q = query(['#####', '#.=x.#', '#....#', '#####']);
    expect(validatePlacement({ x: 2, y: 1 }, { x: 2, y: 1 }, q)).toMatchObject({ ok: false, reason: 'water' });
    expect(validatePlacement({ x: 2, y: 1 }, { x: 3, y: 1 }, q)).toMatchObject({ ok: false, reason: 'blocked' });
  });

  it('范围先于地形判定：远处空地也不能放（不是旧的「沿瞄准方向 28px」）', () => {
    const open = query(['.......', '.......', '.......']);
    expect(validatePlacement({ x: 1, y: 1 }, { x: 3, y: 1 }, open)).toMatchObject({ ok: false, reason: 'out_of_range' });
    expect(isWithinPlacementRange({ x: 1, y: 1 }, { x: 2, y: 2 })).toBe(true);
    expect(isWithinPlacementRange({ x: 1, y: 1 }, { x: 3, y: 2 })).toBe(false);
  });

  it('非整数格坐标不合法', () => {
    expect(validatePlacement(CENTER, { x: 2.5, y: 2 }, query(MAP)).ok).toBe(false);
  });
});
