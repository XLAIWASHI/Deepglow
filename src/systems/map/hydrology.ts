import type { HydrologyConfig, LayerOneMapConfig, TilePoint, TileRect } from './mapConfig';
import { CELL_DEEP_WATER, CELL_FLOOR, CELL_SHALLOW_WATER, type TileCellGrid } from './caveCarver';
import type { SeededRng } from './seededRandom';
import { sampleFbm, sampleTerrainNoise } from './terrainNoise';
import { buildDistanceField, type WalkabilitySource } from './connectivity';

export interface LakeBasin {
  readonly bounds: TileRect;
  readonly deepTiles: number;
  readonly shallowTiles: number;
  readonly waterTiles: number;
}

export interface HydrologyResult {
  readonly mainLake: TileRect | null;
  readonly lakes: readonly LakeBasin[];
  readonly waterways: readonly Waterway[];
  readonly bridges: readonly TilePoint[];
  readonly icePoints: readonly TilePoint[];
  readonly waterRatio: number;
}

export interface Waterway {
  readonly spine: readonly TilePoint[];
  readonly widthTiles: number;
}

export interface HydrologyProtectedZone {
  readonly point: TilePoint;
  readonly radiusTiles: number;
}

function countWater(grid: TileCellGrid): number {
  const counts = grid.counts();
  return counts.shallowWaterTiles + counts.deepWaterTiles;
}

/** 所有水文候选共用的真实水格预算；不再用骨架长度或包围盒面积近似。 */
export function waterTileBudget(config: LayerOneMapConfig): number {
  return Math.floor(config.widthTiles * config.heightTiles * config.lakes.hydrology.maxWaterRatio);
}

export function waterSourcePoints(grid: TileCellGrid): TilePoint[] {
  const points: TilePoint[] = [];
  for (let y = 0; y < grid.heightTiles; y += 1) {
    for (let x = 0; x < grid.widthTiles; x += 1) {
      const cell = grid.cellAt(x, y);
      if (cell === CELL_SHALLOW_WATER || cell === CELL_DEEP_WATER) points.push({ xTiles: x, yTiles: y });
    }
  }
  return points;
}

function expanded(rect: TileRect, amount: number): TileRect {
  return {
    xTiles: rect.xTiles - amount,
    yTiles: rect.yTiles - amount,
    widthTiles: rect.widthTiles + amount * 2,
    heightTiles: rect.heightTiles + amount * 2,
  };
}

function overlaps(a: TileRect, b: TileRect): boolean {
  return a.xTiles < b.xTiles + b.widthTiles && b.xTiles < a.xTiles + a.widthTiles &&
    a.yTiles < b.yTiles + b.heightTiles && b.yTiles < a.yTiles + a.heightTiles;
}

function protectedAt(zones: readonly HydrologyProtectedZone[], x: number, y: number): boolean {
  return zones.some((zone) =>
    Math.abs(zone.point.xTiles - x) <= zone.radiusTiles && Math.abs(zone.point.yTiles - y) <= zone.radiusTiles,
  );
}

interface LakeMask {
  readonly bounds: TileRect;
  readonly shallow: TilePoint[];
  readonly floorRatio: number;
}

function makeLakeMask(
  grid: TileCellGrid,
  bounds: TileRect,
  seed: number,
  config: LayerOneMapConfig,
  zones: readonly HydrologyProtectedZone[],
): LakeMask | null {
  const hydro = config.lakes.hydrology;
  const centerX = bounds.xTiles + (bounds.widthTiles - 1) / 2;
  const centerY = bounds.yTiles + (bounds.heightTiles - 1) / 2;
  const radiusX = Math.max(1, bounds.widthTiles / 2);
  const radiusY = Math.max(1, bounds.heightTiles / 2);
  const shallow: TilePoint[] = [];
  let floorTiles = 0;
  let totalTiles = 0;

  for (let y = bounds.yTiles; y < bounds.yTiles + bounds.heightTiles; y += 1) {
    for (let x = bounds.xTiles; x < bounds.xTiles + bounds.widthTiles; x += 1) {
      if (protectedAt(zones, x, y)) continue;
      totalTiles += 1;
      if (grid.cellAt(x, y) === CELL_FLOOR) floorTiles += 1;
      const nx = (x - centerX) / radiusX;
      const ny = (y - centerY) / radiusY;
      const noise = sampleTerrainNoise(x, y, config.noise.lakeScale, seed, config.noise) - 0.5;
      const field = Math.sqrt(nx * nx + ny * ny) + noise * hydro.lakeNoiseAmplitude;
      const point = { xTiles: x, yTiles: y };
      if (field <= hydro.shallowThreshold) shallow.push(point);
    }
  }
  if (shallow.length < 9 || totalTiles === 0) return null;
  return { bounds, shallow, floorRatio: floorTiles / totalTiles };
}

/** 去重并排除已是水或受保护的格，保证预算计数与实际写入严格一致。 */
function uniqueWaterAdditions(
  grid: TileCellGrid,
  candidates: readonly TilePoint[],
  zones: readonly HydrologyProtectedZone[],
): TilePoint[] {
  const seen = new Set<number>();
  const additions: TilePoint[] = [];
  for (const point of candidates) {
    if (!grid.inBounds(point.xTiles, point.yTiles) || protectedAt(zones, point.xTiles, point.yTiles)) continue;
    const index = point.yTiles * grid.widthTiles + point.xTiles;
    if (seen.has(index)) continue;
    seen.add(index);
    const cell = grid.cellAt(point.xTiles, point.yTiles);
    if (cell === CELL_SHALLOW_WATER || cell === CELL_DEEP_WATER) continue;
    additions.push(point);
  }
  return additions;
}

/** 预演的水格在 BFS 中视为可行走浅水，但不修改原网格。 */
function walkabilityWithPlannedWater(grid: TileCellGrid, planned: readonly TilePoint[]): WalkabilitySource {
  const plannedIndices = new Set(planned.map((point) => point.yTiles * grid.widthTiles + point.xTiles));
  return {
    widthTiles: grid.widthTiles,
    heightTiles: grid.heightTiles,
    isWalkable(xTiles: number, yTiles: number): boolean {
      if (!grid.inBounds(xTiles, yTiles)) return false;
      return grid.isWalkable(xTiles, yTiles) || plannedIndices.has(yTiles * grid.widthTiles + xTiles);
    },
  };
}

/** 定宽多源 BFS 的候选扩张层；lake/waterway/shoreline 共用这一核心。 */
function shallowRingCells(
  grid: TileCellGrid,
  plannedWater: readonly TilePoint[],
  bounds: TileRect,
  widthTiles: number,
  zones: readonly HydrologyProtectedZone[],
): TilePoint[] {
  const width = Math.max(0, Math.floor(widthTiles));
  if (width === 0) return [];
  const sources = [...waterSourcePoints(grid), ...plannedWater];
  if (sources.length === 0) return [];
  const source = walkabilityWithPlannedWater(grid, plannedWater);
  const distance = buildDistanceField(source, sources, width, bounds);
  const candidates: TilePoint[] = [];
  const minX = Math.max(0, bounds.xTiles);
  const minY = Math.max(0, bounds.yTiles);
  const maxX = Math.min(grid.widthTiles, bounds.xTiles + bounds.widthTiles);
  const maxY = Math.min(grid.heightTiles, bounds.yTiles + bounds.heightTiles);
  for (let y = minY; y < maxY; y += 1) {
    for (let x = minX; x < maxX; x += 1) {
      if (grid.cellAt(x, y) !== CELL_FLOOR || protectedAt(zones, x, y)) continue;
      const value = distance.distanceAt(x, y);
      if (value > 0 && value <= width) candidates.push({ xTiles: x, yTiles: y });
    }
  }
  return candidates;
}

function lakeAdditions(
  grid: TileCellGrid,
  mask: LakeMask,
  widthTiles: number,
  zones: readonly HydrologyProtectedZone[],
): TilePoint[] {
  const ring = shallowRingCells(grid, mask.shallow, mask.bounds, widthTiles, zones);
  return uniqueWaterAdditions(grid, [...mask.shallow, ...ring], zones);
}

function fitsWaterBudget(grid: TileCellGrid, config: LayerOneMapConfig, additions: readonly TilePoint[]): boolean {
  return countWater(grid) + additions.length <= waterTileBudget(config);
}

function applyWaterAdditions(grid: TileCellGrid, additions: readonly TilePoint[]): void {
  for (const point of additions) grid.setCell(point.xTiles, point.yTiles, CELL_SHALLOW_WATER);
}

/**
 * 原子扩张：先按真实新增水格检查预算，超限时整批放弃，不留下半圈岸线。
 * 返回是否实际写入，便于候选生成与测试区分“预算不足”和“扩张成功”。
 */
export function expandShallowRing(
  grid: TileCellGrid,
  bounds: TileRect,
  widthTiles: number,
  zones: readonly HydrologyProtectedZone[] = [],
  maxWaterTiles = Number.POSITIVE_INFINITY,
): boolean {
  const additions = uniqueWaterAdditions(grid, shallowRingCells(grid, [], bounds, widthTiles, zones), zones);
  if (countWater(grid) + additions.length > maxWaterTiles) return false;
  applyWaterAdditions(grid, additions);
  return true;
}

function placeNoiseLakes(
  grid: TileCellGrid,
  config: LayerOneMapConfig,
  rng: SeededRng,
  zones: readonly HydrologyProtectedZone[],
): LakeBasin[] {
  const hydro = config.lakes.hydrology;
  const count = rng.rangeInclusive(hydro.lakeCount[0], hydro.lakeCount[1]);
  const placed: LakeBasin[] = [];
  const occupied: TileRect[] = [];

  for (let lakeIndex = 0; lakeIndex < count; lakeIndex += 1) {
    const width = rng.rangeInclusive(hydro.lakeWidthTiles[0], hydro.lakeWidthTiles[1]);
    const height = rng.rangeInclusive(hydro.lakeHeightTiles[0], hydro.lakeHeightTiles[1]);
    const seed = rng.nextUint32() ^ config.noise.seedSalt ^ Math.imul(lakeIndex + 1, 0x9e37);
    let best: { mask: LakeMask; score: number } | null = null;
    for (let attempt = 0; attempt < 72; attempt += 1) {
      const x = rng.rangeInclusive(config.marginTiles + 2, grid.widthTiles - width - config.marginTiles - 2);
      const y = rng.rangeInclusive(config.marginTiles + 2, grid.heightTiles - height - config.marginTiles - 2);
      const bounds = { xTiles: x, yTiles: y, widthTiles: width, heightTiles: height };
      if (occupied.some((other) => overlaps(expanded(bounds, hydro.lakeSpacingTiles), other))) continue;
      if (occupied.length > 0) {
        const center = { x: x + width / 2, y: y + height / 2 };
        const connected = occupied.some((other) =>
          Math.hypot(center.x - (other.xTiles + other.widthTiles / 2), center.y - (other.yTiles + other.heightTiles / 2)) <= hydro.waterwayMaxLengthTiles,
        );
        if (!connected) continue;
      }
      const mask = makeLakeMask(grid, bounds, seed, config, zones);
      if (!mask || mask.floorRatio < hydro.minFloorRatio) continue;
      // 先按最大环宽预演；随后实选环宽只会更小，因此同一候选不会在提交前意外超预算。
      const additions = lakeAdditions(grid, mask, hydro.shallowRingTiles[1], zones);
      if (!fitsWaterBudget(grid, config, additions)) continue;
      const score = mask.floorRatio + rng.next() * 0.08;
      if (!best || score > best.score) best = { mask, score };
    }
    if (!best) continue;
    const ring = rng.rangeInclusive(hydro.shallowRingTiles[0], hydro.shallowRingTiles[1]);
    const additions = lakeAdditions(grid, best.mask, ring, zones);
    if (!fitsWaterBudget(grid, config, additions)) continue;
    applyWaterAdditions(grid, additions);
    occupied.push(best.mask.bounds);
    const counts = countCells(grid, best.mask.bounds);
    placed.push({
      bounds: best.mask.bounds,
      deepTiles: 0,
      shallowTiles: counts.shallow,
      waterTiles: counts.shallow,
    });
  }
  return placed;
}

function countCells(grid: TileCellGrid, bounds: TileRect): { shallow: number } {
  let shallow = 0;
  for (let y = bounds.yTiles; y < bounds.yTiles + bounds.heightTiles; y += 1) {
    for (let x = bounds.xTiles; x < bounds.xTiles + bounds.widthTiles; x += 1) {
      if (grid.cellAt(x, y) === CELL_SHALLOW_WATER) shallow += 1;
    }
  }
  return { shallow };
}

function nearestWaterPoint(grid: TileCellGrid, bounds: TileRect, target: TilePoint): TilePoint | null {
  let nearest: TilePoint | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let y = bounds.yTiles; y < bounds.yTiles + bounds.heightTiles; y += 1) {
    for (let x = bounds.xTiles; x < bounds.xTiles + bounds.widthTiles; x += 1) {
      if (grid.cellAt(x, y) !== CELL_SHALLOW_WATER) continue;
      const distance = Math.abs(x - target.xTiles) + Math.abs(y - target.yTiles);
      if (distance < bestDistance) {
        bestDistance = distance;
        nearest = { xTiles: x, yTiles: y };
      }
    }
  }
  return nearest;
}

function curvedSpine(start: TilePoint, end: TilePoint, seed: number, config: LayerOneMapConfig): TilePoint[] {
  const dx = end.xTiles - start.xTiles;
  const dy = end.yTiles - start.yTiles;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  const length = Math.hypot(dx, dy);
  const normalX = length > 0 ? -dy / length : 0;
  const normalY = length > 0 ? dx / length : 0;
  const amplitude = Math.min(14, length * 0.18);
  const spine: TilePoint[] = [];
  const seen = new Set<string>();
  for (let index = 0; index <= steps; index += 1) {
    const t = steps === 0 ? 0 : index / steps;
    const bend = (sampleFbm(t * 7, 0, config.noise.waterwayScale * 8, seed, config.noise.octaves, config.noise.persistence) - 0.5) * amplitude * 2;
    const point = {
      xTiles: Math.round(start.xTiles + dx * t + normalX * bend),
      yTiles: Math.round(start.yTiles + dy * t + normalY * bend),
    };
    const key = `${point.xTiles},${point.yTiles}`;
    if (seen.has(key)) continue;
    seen.add(key);
    spine.push(point);
  }
  return spine;
}

function waterwayCells(
  grid: TileCellGrid,
  spine: readonly TilePoint[],
  widthTiles: number,
  config: LayerOneMapConfig,
  zones: readonly HydrologyProtectedZone[],
): TilePoint[] {
  const cells: TilePoint[] = [];
  for (let index = 0; index < spine.length; index += 1) {
    const point = spine[index];
    if (!point) continue;
    const previous = spine[Math.max(0, index - 1)] ?? point;
    const next = spine[Math.min(spine.length - 1, index + 1)] ?? point;
    const dx = next.xTiles - previous.xTiles;
    const dy = next.yTiles - previous.yTiles;
    const length = Math.max(1, Math.hypot(dx, dy));
    const normalX = Math.round(-dy / length);
    const normalY = Math.round(dx / length);
    const half = Math.floor(widthTiles / 2);
    for (let offset = -half; offset <= half; offset += 1) {
      const x = point.xTiles + normalX * offset;
      const y = point.yTiles + normalY * offset;
      if (protectedAt(zones, x, y)) continue;
      if (x < config.marginTiles || y < config.marginTiles || x >= grid.widthTiles - config.marginTiles || y >= grid.heightTiles - config.marginTiles) continue;
      cells.push({ xTiles: x, yTiles: y });
    }
  }
  return cells;
}

function connectLakes(
  grid: TileCellGrid,
  lakes: readonly LakeBasin[],
  config: LayerOneMapConfig,
  rng: SeededRng,
  zones: readonly HydrologyProtectedZone[],
): Waterway[] {
  const hydro = config.lakes.hydrology;
  const waterways: Waterway[] = [];
  const pairs: Array<{ from: number; to: number; distance: number }> = [];
  for (let from = 0; from < lakes.length; from += 1) {
    for (let to = from + 1; to < lakes.length; to += 1) {
      const a = lakes[from]?.bounds;
      const b = lakes[to]?.bounds;
      if (!a || !b) continue;
      pairs.push({
        from,
        to,
        distance: Math.hypot(a.xTiles + a.widthTiles / 2 - b.xTiles - b.widthTiles / 2, a.yTiles + a.heightTiles / 2 - b.yTiles - b.heightTiles / 2),
      });
    }
  }
  pairs.sort((a, b) => a.distance - b.distance);
  const wanted = rng.rangeInclusive(hydro.waterwayCount[0], hydro.waterwayCount[1]);
  const innerBounds = {
    xTiles: config.marginTiles,
    yTiles: config.marginTiles,
    widthTiles: grid.widthTiles - config.marginTiles * 2,
    heightTiles: grid.heightTiles - config.marginTiles * 2,
  };
  for (const pair of pairs) {
    if (waterways.length >= wanted) break;
    const from = lakes[pair.from];
    const to = lakes[pair.to];
    if (!from || !to || pair.distance > hydro.waterwayMaxLengthTiles) continue;
    const fromCenter = { xTiles: from.bounds.xTiles + Math.floor(from.bounds.widthTiles / 2), yTiles: from.bounds.yTiles + Math.floor(from.bounds.heightTiles / 2) };
    const toCenter = { xTiles: to.bounds.xTiles + Math.floor(to.bounds.widthTiles / 2), yTiles: to.bounds.yTiles + Math.floor(to.bounds.heightTiles / 2) };
    const start = nearestWaterPoint(grid, from.bounds, toCenter);
    const end = nearestWaterPoint(grid, to.bounds, fromCenter);
    if (!start || !end) continue;
    const spine = curvedSpine(start, end, rng.nextUint32(), config);
    const widthTiles = rng.rangeInclusive(hydro.waterwayWidthTiles[0], hydro.waterwayWidthTiles[1]);
    const carved = uniqueWaterAdditions(grid, waterwayCells(grid, spine, widthTiles, config, zones), zones);
    const ring = shallowRingCells(grid, carved, innerBounds, hydro.shallowRingTiles[0], zones);
    const additions = uniqueWaterAdditions(grid, [...carved, ...ring], zones);
    if (!fitsWaterBudget(grid, config, additions)) continue;
    applyWaterAdditions(grid, additions);
    waterways.push({ spine, widthTiles });
  }
  return waterways;
}

/** 路由开挖后按固定距离场补回浅水岸线；超预算时整批放弃，不会切断通路。 */
export function reinforceShoreline(
  grid: TileCellGrid,
  config: LayerOneMapConfig,
  zones: readonly HydrologyProtectedZone[] = [],
): boolean {
  const innerBounds = {
    xTiles: config.marginTiles,
    yTiles: config.marginTiles,
    widthTiles: grid.widthTiles - config.marginTiles * 2,
    heightTiles: grid.heightTiles - config.marginTiles * 2,
  };
  const additions = uniqueWaterAdditions(
    grid,
    shallowRingCells(grid, [], innerBounds, config.lakes.hydrology.shallowRingTiles[1], zones),
    zones,
  );
  if (!fitsWaterBudget(grid, config, additions)) return false;
  applyWaterAdditions(grid, additions);
  return true;
}

export function generateHydrology(
  grid: TileCellGrid,
  config: LayerOneMapConfig,
  rng: SeededRng,
  protectedZones: readonly HydrologyProtectedZone[] = [],
): HydrologyResult {
  const lakes = placeNoiseLakes(grid, config, rng, protectedZones);
  const waterways = connectLakes(grid, lakes, config, rng, protectedZones);
  return {
    mainLake: lakes[0]?.bounds ?? null,
    lakes,
    waterways,
    bridges: [],
    icePoints: [],
    waterRatio: countWater(grid) / (grid.widthTiles * grid.heightTiles),
  };
}

export type { HydrologyConfig };
