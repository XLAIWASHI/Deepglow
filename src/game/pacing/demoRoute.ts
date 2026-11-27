import type { EncounterDefinition, LevelDefinition } from '../../types/level';
import type { WalkabilitySource } from '../../systems/map/connectivity';
import { findPath, type PathfindingAdjacency, type PathfindingResult } from '../../systems/map/pathfinding';
import type { TilePoint } from '../../systems/map/pathfinding';

/**
 * I13：地图补给箱已删除，主链不再经过补给阶段。
 * I10（检查点 4a）：主链终点是 Boss 死后出现在 Boss 战区域内的出口（设计 §13#8），不再是 Boss 场入口。
 */
export type DemoRouteStage = 'spawn' | 'resource' | 'encounter' | 'boss' | 'exit';

export interface DemoRoutePoint extends TilePoint {
  readonly id: string;
  readonly stage: DemoRouteStage;
}

/** 只依赖生成结果的只读字段；Candidate 在 finalize 前没有内容点位，不能伪装成完整输入。 */
export interface DemoRouteMap {
  readonly seed: number;
  readonly usedFallback: boolean;
  readonly spawn: TilePoint;
  /** Boss 死后出口（生成器 `exit`）。 */
  readonly exit: TilePoint;
  readonly nodes: readonly { readonly role: string; readonly center: TilePoint }[];
  readonly encounters: readonly Pick<EncounterDefinition, 'encounter_id' | 'x_tiles' | 'y_tiles'>[];
  /** I24：每局唯一的桃金遭遇；全内容路线必须覆盖它。 */
  readonly specialEncounter?: Pick<EncounterDefinition, 'encounter_id' | 'x_tiles' | 'y_tiles'> | null;
  readonly resourcePoints: readonly TilePoint[];
  readonly level: Pick<LevelDefinition, 'goal' | 'tile_size'>;
}

export interface DemoRouteSource extends WalkabilitySource {
  readonly tileSize: number;
}

export interface DemoRouteOptions {
  readonly adjacency?: PathfindingAdjacency;
}

export interface DemoRouteLeg {
  readonly fromPointId: string;
  readonly pointId: string;
  readonly stage: DemoRouteStage;
  readonly status: PathfindingResult['status'];
  readonly path: readonly TilePoint[];
  readonly tileSteps: number;
  readonly tileCount: number;
  readonly pixelDistance: number;
  /** 实际折线像素距离 / 起点终点欧氏理论下界；不可达时为 0。 */
  readonly detourRatio: number;
  readonly expandedNodes: number;
}

export interface DemoRouteSummary {
  readonly totalPixelDistance: number;
  readonly totalTileSteps: number;
  readonly detourRatio: number;
  readonly expandedNodes: number;
  readonly reachableRate: number;
  readonly usedFallback: boolean;
  readonly failure: boolean;
  readonly unreachablePointIds: readonly string[];
}

export interface DemoRoutePlan {
  readonly points: readonly DemoRoutePoint[];
  readonly legs: readonly DemoRouteLeg[];
  readonly stagePixelDistance: Readonly<Record<DemoRouteStage, number>>;
  readonly summary: DemoRouteSummary;
}

export interface DemoRouteResult {
  readonly seed: number;
  readonly mainChain: DemoRoutePlan;
  readonly allContent: DemoRoutePlan;
}

const STAGES: readonly DemoRouteStage[] = ['spawn', 'resource', 'encounter', 'boss', 'exit'];

function emptyStageDistances(): Record<DemoRouteStage, number> {
  return { spawn: 0, resource: 0, encounter: 0, boss: 0, exit: 0 };
}

function comparePoints(a: DemoRoutePoint, b: DemoRoutePoint): number {
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return a.xTiles - b.xTiles || a.yTiles - b.yTiles;
}

function lowerBoundPixels(a: TilePoint, b: TilePoint, tileSize: number): number {
  return Math.hypot(a.xTiles - b.xTiles, a.yTiles - b.yTiles) * tileSize;
}

function ratio(actual: number, lowerBound: number): number {
  return lowerBound === 0 ? 1 : actual / lowerBound;
}

/**
 * 在调用方提供的最终 TerrainGrid 上规划路线；绝不读取节点图边或 trunkSpines 当作路线。
 * 最近邻使用实际 A* 像素距离，距离相同时按目标 ID/坐标稳定决胜。
 */
export function planDemoRoutes(
  map: DemoRouteMap,
  terrain: DemoRouteSource,
  options: DemoRouteOptions = {},
): DemoRouteResult {
  const tileSize = terrain.tileSize;
  if (!Number.isInteger(tileSize) || tileSize <= 0 || tileSize !== map.level.tile_size) {
    throw new Error('节奏路线要求最终 TerrainGrid 与关卡使用相同的正数 tile_size');
  }
  const bossCenter = map.nodes.find((node) => node.role === 'boss')?.center;
  const bossPoint = map.level.goal
    ? { xTiles: map.level.goal.x_tiles, yTiles: map.level.goal.y_tiles }
    : bossCenter;
  if (!bossPoint) throw new Error('正式图缺少 Boss 中心（level.goal 或 boss 节点）');
  const sortedResources = [...map.resourcePoints].sort((a, b) =>
    a.xTiles - b.xTiles || a.yTiles - b.yTiles);
  const sortedContent = [
    ...sortedResources.map((point, index): DemoRoutePoint => ({
      id: `resource_${String(index + 1).padStart(4, '0')}`,
      stage: 'resource',
      ...point,
    })),
    ...[...map.encounters, ...(map.specialEncounter ? [map.specialEncounter] : [])].map((encounter): DemoRoutePoint => ({
      id: encounter.encounter_id,
      stage: 'encounter',
      xTiles: encounter.x_tiles,
      yTiles: encounter.y_tiles,
    })),
  ].sort(comparePoints);
  const spawn: DemoRoutePoint = { id: 'spawn', stage: 'spawn', ...map.spawn };
  const boss: DemoRoutePoint = { id: 'boss', stage: 'boss', ...bossPoint };
  const gate: DemoRoutePoint = { id: 'exit', stage: 'exit', ...map.exit };
  const allPoints = [spawn, ...sortedContent, boss, gate].sort(comparePoints);
  const byId = new Map(allPoints.map((point) => [point.id, point] as const));
  const pathCache = new Map<string, PathfindingResult>();

  const pathBetween = (from: DemoRoutePoint, to: DemoRoutePoint): PathfindingResult => {
    const key = `${from.id}>${to.id}`;
    const cached = pathCache.get(key);
    if (cached) return cached;
    const result = findPath(terrain, from, to, { adjacency: options.adjacency ?? 8 });
    pathCache.set(key, result);
    return result;
  };

  const buildPlan = (orderedPoints: readonly DemoRoutePoint[]): DemoRoutePlan => {
    const legs: DemoRouteLeg[] = [];
    const stagePixelDistance = emptyStageDistances();
    const visited = new Set<string>();
    const unreachable = new Set<string>();
    const spawnPoint = byId.get('spawn');
    if (spawnPoint && terrain.isWalkable(spawnPoint.xTiles, spawnPoint.yTiles) &&
      spawnPoint.xTiles >= 0 && spawnPoint.yTiles >= 0 &&
      spawnPoint.xTiles < terrain.widthTiles && spawnPoint.yTiles < terrain.heightTiles) visited.add(spawnPoint.id);
    let current = orderedPoints[0];
    let stopped = false;
    for (let index = 1; index < orderedPoints.length; index += 1) {
      const target = orderedPoints[index];
      if (!current || !target) continue;
      if (!stopped) {
        const path = pathBetween(current, target);
        const lowerBound = lowerBoundPixels(current, target, tileSize);
        const leg: DemoRouteLeg = {
          fromPointId: current.id,
          pointId: target.id,
          stage: target.stage,
          status: path.status,
          path: path.path,
          tileSteps: path.tileSteps,
          tileCount: path.tileCount,
          pixelDistance: path.pixelDistance,
          detourRatio: path.status === 'found' ? ratio(path.pixelDistance, lowerBound) : 0,
          expandedNodes: path.expandedNodes,
        };
        legs.push(leg);
        if (path.status === 'found') {
          visited.add(target.id);
          stagePixelDistance[target.stage] += path.pixelDistance;
          current = target;
        } else {
          stopped = true;
          unreachable.add(target.id);
        }
      } else {
        unreachable.add(target.id);
      }
    }
    const totalPixelDistance = legs.reduce((sum, leg) => sum + leg.pixelDistance, 0);
    const lowerBound = legs.reduce((sum, leg) => {
      const from = byId.get(leg.fromPointId);
      const to = byId.get(leg.pointId);
      return sum + (from && to ? lowerBoundPixels(from, to, tileSize) : 0);
    }, 0);
    return {
      points: orderedPoints,
      legs,
      stagePixelDistance,
      summary: {
        totalPixelDistance,
        totalTileSteps: legs.reduce((sum, leg) => sum + leg.tileSteps, 0),
        detourRatio: ratio(totalPixelDistance, lowerBound),
        expandedNodes: legs.reduce((sum, leg) => sum + leg.expandedNodes, 0),
        reachableRate: orderedPoints.length === 0 ? 0 : visited.size / orderedPoints.length,
        usedFallback: map.usedFallback,
        failure: unreachable.size > 0,
        unreachablePointIds: [...unreachable].sort(),
      },
    };
  };

  const mainChain = buildPlan([spawn, boss, gate]);
  // 从出生点出发，对全部资源/遭遇（含桃金）做实际路径最近邻，最后固定收束到 Boss 与出口。
  const remaining = [...sortedContent];
  const allOrder: DemoRoutePoint[] = [spawn];
  let current = spawn;
  while (remaining.length > 0) {
    let bestIndex = -1;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < remaining.length; index += 1) {
      const candidate = remaining[index];
      if (!candidate) continue;
      const path = pathBetween(current, candidate);
      if (path.status !== 'found') continue;
      if (path.pixelDistance < bestDistance ||
        (path.pixelDistance === bestDistance &&
          (bestIndex < 0 || comparePoints(candidate, remaining[bestIndex] ?? candidate) < 0))) {
        bestIndex = index;
        bestDistance = path.pixelDistance;
      }
    }
    const next = bestIndex >= 0 ? remaining.splice(bestIndex, 1)[0] : remaining.shift();
    if (!next) break;
    allOrder.push(next);
    current = next;
  }
  allOrder.push(...remaining, boss, gate);
  return { seed: map.seed, mainChain, allContent: buildPlan(allOrder) };
}

export function demoRouteStages(): readonly DemoRouteStage[] {
  return STAGES;
}
