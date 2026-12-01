import { describe, expect, it } from 'vitest';
import terrainData from '../src/data/gameplay/terrain.json';
import type { TerrainFile } from '../src/types/gameplay';
import { generateLayerOneMap, type LayerOneMapResult } from '../src/systems/map/layerOneGenerator';
import { TerrainGrid } from '../src/systems/map/TerrainGrid';
import { planDemoRoutes, type DemoRouteMap, type DemoRoutePoint } from '../src/game/pacing/demoRoute';

const TERRAIN = (terrainData as unknown as TerrainFile).entries;
const RESULTS = [1, 42].map((seed) => generateLayerOneMap(undefined, seed));
const CASES = RESULTS.map((result) => {
  const terrain = runtime(result);
  return { result, terrain, route: planDemoRoutes(result, terrain) };
});

function runtime(result: LayerOneMapResult): TerrainGrid {
  return new TerrainGrid(result.level, TERRAIN);
}

function resourceIds(result: LayerOneMapResult): string[] {
  return [...result.resourcePoints]
    .sort((a, b) => a.xTiles - b.xTiles || a.yTiles - b.yTiles)
    .map((_, index) => `resource_${String(index + 1).padStart(4, '0')}`);
}

function pointsById(plan: ReturnType<typeof planDemoRoutes>['mainChain']): Map<string, DemoRoutePoint> {
  return new Map(plan.points.map((point) => [point.id, point] as const));
}

describe('Demo 节奏路线', () => {
  it('主链阶段固定为出生→Boss→出口（I13 删除补给箱），每腿都落在最终可行走地形', () => {
    for (const { result, terrain, route } of CASES) {
      expect(route.mainChain.summary.failure).toBe(false);
      expect(route.mainChain.summary.reachableRate).toBe(1);
      expect(route.mainChain.legs.map((leg) => `${leg.fromPointId}>${leg.pointId}`)).toEqual([
        'spawn>boss', 'boss>exit',
      ]);
      // I10 / §13#8：主链终点是 Boss 战区域内的出口，而不是 Boss 场入口。
      const exitPoint = pointsById(route.mainChain).get('exit');
      const bossNode = result.nodes.find((node) => node.role === 'boss');
      expect(exitPoint).toEqual(expect.objectContaining(result.exit));
      expect(bossNode).toBeDefined();
      if (bossNode && exitPoint) {
        expect(exitPoint.xTiles).toBeGreaterThanOrEqual(bossNode.bounds.xTiles);
        expect(exitPoint.yTiles).toBeGreaterThanOrEqual(bossNode.bounds.yTiles);
        expect(exitPoint.xTiles).toBeLessThan(bossNode.bounds.xTiles + bossNode.bounds.widthTiles);
        expect(exitPoint.yTiles).toBeLessThan(bossNode.bounds.yTiles + bossNode.bounds.heightTiles);
      }
      const points = pointsById(route.mainChain);
      for (const leg of route.mainChain.legs) {
        const from = points.get(leg.fromPointId);
        const to = points.get(leg.pointId);
        expect(from && to && leg.path[0]).toEqual(from && { xTiles: from.xTiles, yTiles: from.yTiles });
        expect(leg.path.at(-1)).toEqual(to && { xTiles: to.xTiles, yTiles: to.yTiles });
        expect(leg.path.every((point) => terrain.isWalkable(point.xTiles, point.yTiles))).toBe(true);
        expect(leg.detourRatio).toBeGreaterThanOrEqual(1);
        expect(leg.tileSteps).toBe(leg.path.length - 1);
        const lowerBound = from && to
          ? Math.hypot(from.xTiles - to.xTiles, from.yTiles - to.yTiles) * terrain.tileSize
          : 0;
        expect(leg.detourRatio).toBeCloseTo(lowerBound === 0 ? 1 : leg.pixelDistance / lowerBound);
      }
    }
  });

  it('全内容路线覆盖每个资源/遭遇/桃金/Boss/出口，且从出生点起确实做实际路径最近邻', () => {
    for (const { result, route } of CASES) {
      const targets = route.allContent.legs.map((leg) => leg.pointId);
      expect(new Set(targets).size).toBe(targets.length);
      expect(result.specialEncounters).toHaveLength(5);
      expect(targets.slice(0, -2)).toEqual(expect.arrayContaining([
        ...resourceIds(result),
        ...result.encounters.map((encounter) => encounter.encounter_id),
        ...result.specialEncounters.map((encounter) => encounter.encounter_id),
      ]));
      expect(targets.slice(-2)).toEqual(['boss', 'exit']);
      expect(route.allContent.summary.totalPixelDistance).toBe(
        route.allContent.legs.reduce((sum, leg) => sum + leg.pixelDistance, 0),
      );
      expect(route.allContent.summary.failure).toBe(false);
      expect(route.allContent.summary.reachableRate).toBe(1);
    }
  });

  it('同 seed 路线完全稳定，输入点位乱序不改变排序；跨 seed 路线有差异', () => {
    const firstCase = CASES[0]!;
    const first = firstCase.route;
    const shuffled = {
      ...firstCase.result,
      encounters: [...firstCase.result.encounters].reverse(),
      specialEncounters: [...firstCase.result.specialEncounters].reverse(),
      resourcePoints: [...firstCase.result.resourcePoints].reverse(),
    };
    expect(planDemoRoutes(shuffled, firstCase.terrain)).toEqual(first);
    const other = CASES[1]!.route;
    expect(other.mainChain.legs).not.toEqual(first.mainChain.legs);
    expect(other.seed).not.toBe(first.seed);
  }, 20_000);

  it('最近邻按实际路径而非直线距离选择，墙后近点不能插队', () => {
    const rows = ['...#...', '..#....', '.#.....', '.......', '.......'];
    const terrain = {
      widthTiles: 7,
      heightTiles: 5,
      tileSize: 16,
      isWalkable: (x: number, y: number) => rows[y]?.[x] === '.',
    };
    const map: DemoRouteMap = {
      seed: 10,
      usedFallback: false,
      spawn: { xTiles: 0, yTiles: 2 },
      exit: { xTiles: 6, yTiles: 3 },
      nodes: [{ role: 'boss', center: { xTiles: 6, yTiles: 4 } }],
      encounters: [],
      // resource_0001 实际距离 2 步；resource_0002 直线更近但被墙逼到 8 步。
      resourcePoints: [{ xTiles: 2, yTiles: 0 }, { xTiles: 1, yTiles: 3 }],
      level: { goal: { x_tiles: 6, y_tiles: 4 }, tile_size: 16 },
    };
    const route = planDemoRoutes(map, terrain);
    expect(route.allContent.legs[0]).toMatchObject({ fromPointId: 'spawn', pointId: 'resource_0001', tileSteps: 2 });
    expect(route.allContent.summary.failure).toBe(false);
  });

  it('不可走/不可达点不伪造距离，汇总 failure 与可达率', () => {
    const terrain = {
      widthTiles: 5,
      heightTiles: 1,
      tileSize: 16,
      isWalkable: (x: number) => x < 2,
    };
    const map: DemoRouteMap = {
      seed: 9,
      usedFallback: false,
      spawn: { xTiles: 0, yTiles: 0 },
      exit: { xTiles: 4, yTiles: 0 },
      nodes: [{ role: 'boss', center: { xTiles: 1, yTiles: 0 } }],
      encounters: [],
      resourcePoints: [],
      level: { goal: { x_tiles: 1, y_tiles: 0 }, tile_size: 16 },
    };
    const route = planDemoRoutes(map, terrain);
    expect(route.mainChain.legs[0]).toMatchObject({ status: 'found', pixelDistance: 16 });
    expect(route.mainChain.legs[1]).toMatchObject({ status: 'invalid-goal', pixelDistance: 0, path: [] });
    expect(route.mainChain.summary).toMatchObject({ failure: true, totalPixelDistance: 16 });
    expect(route.mainChain.summary.reachableRate).toBeCloseTo(2 / 3);
    expect(route.mainChain.summary.unreachablePointIds).toEqual(['exit']);
  });
});
