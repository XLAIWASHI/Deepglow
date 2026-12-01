import { describe, expect, it } from 'vitest';
import { planWallFaces, type WallFaceGrid } from '../src/systems/map/wallFaces';

function gridFromRows(rows: readonly string[]): WallFaceGrid {
  return {
    widthTiles: rows[0]?.length ?? 0,
    heightTiles: rows.length,
    isWall: (x, y) => rows[y]?.[x] === '#',
    isWalkable: (x, y) => rows[y]?.[x] === '.',
  };
}

describe('planWallFaces', () => {
  it('每个墙格都登记一个顶面', () => {
    const plan = planWallFaces(gridFromRows(['##', '..']));
    expect(plan.tops).toEqual([
      { xTiles: 0, yTiles: 0 },
      { xTiles: 1, yTiles: 0 },
    ]);
  });

  it('只在南邻可走时生成朝南侧面', () => {
    const plan = planWallFaces(gridFromRows(['#.', '..']));
    expect(plan.southSides).toEqual([{ xTiles: 0, yTiles: 0, southTiles: 1 }]);
  });

  it('南侧是墙或水时不生成侧面', () => {
    expect(planWallFaces(gridFromRows(['#', '#'])).southSides).toEqual([]);
    expect(planWallFaces(gridFromRows(['#', '~'])).southSides).toEqual([]);
  });

  it('最底行墙格没有南邻，不生成侧面', () => {
    const plan = planWallFaces(gridFromRows(['..', '##']));
    expect(plan.tops).toHaveLength(2);
    expect(plan.southSides).toEqual([]);
  });

  it('按行主序输出，供渲染层稳定遍历', () => {
    const plan = planWallFaces(gridFromRows(['#.#', '...']));
    expect(plan.tops).toEqual([
      { xTiles: 0, yTiles: 0 },
      { xTiles: 2, yTiles: 0 },
    ]);
    expect(plan.southSides).toEqual([
      { xTiles: 0, yTiles: 0, southTiles: 1 },
      { xTiles: 2, yTiles: 0, southTiles: 1 },
    ]);
  });

  it('空网格得到空计划', () => {
    expect(planWallFaces(gridFromRows(['..', '..']))).toEqual({ tops: [], southSides: [] });
  });
});
