import type { HydrologyConfig, LayerOneMapConfig, TilePoint, TileRect } from './mapConfig';
import { CELL_DEEP_WATER, CELL_FLOOR, CELL_SHALLOW_WATER, CELL_WALL, type TileCellGrid } from './caveCarver';
import type { SeededRng } from './seededRandom';
import { sampleFbm, sampleTerrainNoise } from './terrainNoise';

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

const DIRECTIONS_4: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function countWater(grid: TileCellGrid): number {
  const counts = grid.counts();
  return counts.deepWaterTiles + counts.shallowWaterTiles;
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
  readonly deep: TilePoint[];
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
  const deep: TilePoint[] = [];
  const shallow: TilePoint[] = [];
  let floorTiles = 0;
  let totalTiles = 0;

  for (let y = bounds.yTiles; y < bounds.yTiles + bounds.heightTiles; y += 1) {
    for (let x = bounds.xTiles; x < bounds.xTiles + bounds.widthTiles; x += 1) {
      if (grid.cellAt(x, y) === CELL_WALL && protectedAt(zones, x, y)) continue;
      totalTiles += 1;
      if (grid.cellAt(x, y) === CELL_FLOOR) floorTiles += 1;
      const nx = (x - centerX) / radiusX;
      const ny = (y - centerY) / radiusY;
      const noise = sampleTerrainNoise(x, y, config.noise.lakeScale, seed, config.noise) - 0.5;
      const field = Math.sqrt(nx * nx + ny * ny) + noise * hydro.lakeNoiseAmplitude;
      const point = { xTiles: x, yTiles: y };
      const insideDeepMargin = x > bounds.xTiles + 1 && y > bounds.yTiles + 1 &&
        x < bounds.xTiles + bounds.widthTiles - 2 && y < bounds.yTiles + bounds.heightTiles - 2;
      if (field <= hydro.deepThreshold && insideDeepMargin) deep.push(point);
      else if (field <= hydro.shallowThreshold) shallow.push(point);
    }
  }
  if (deep.length < 9 || shallow.length < 8 || totalTiles === 0) return null;
  return { bounds, deep, shallow, floorRatio: floorTiles / totalTiles };
}

function placeNoiseLakes(
  grid: TileCellGrid,
  config: LayerOneMapConfig,
  rng: SeededRng,
  zones: readonly HydrologyProtectedZone[],
): LakeBasin[] {
  const hydro = config.lakes.hydrology;
  const count = rng.rangeInclusive(hydro.lakeCount[0], hydro.lakeCount[1]);
  const budget = Math.floor(grid.widthTiles * grid.heightTiles * hydro.maxWaterRatio);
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
      if (countWater(grid) + mask.deep.length + mask.shallow.length > budget) continue;
      const score = mask.floorRatio + rng.next() * 0.08;
      if (!best || score > best.score) best = { mask, score };
    }
    if (!best) continue;
    for (const point of best.mask.shallow) grid.setCell(point.xTiles, point.yTiles, CELL_SHALLOW_WATER);
    for (const point of best.mask.deep) grid.setCell(point.xTiles, point.yTiles, CELL_DEEP_WATER);
    const ring = rng.rangeInclusive(hydro.shallowRingTiles[0], hydro.shallowRingTiles[1]);
    expandShallowRing(grid, best.mask.bounds, ring);
    occupied.push(best.mask.bounds);
    const counts = countCells(grid, best.mask.bounds);
    placed.push({
      bounds: best.mask.bounds,
      deepTiles: counts.deep,
      shallowTiles: counts.shallow,
      waterTiles: counts.deep + counts.shallow,
    });
  }
  return placed;
}

function countCells(grid: TileCellGrid, bounds: TileRect): { deep: number; shallow: number } {
  let deep = 0;
  let shallow = 0;
  for (let y = bounds.yTiles; y < bounds.yTiles + bounds.heightTiles; y += 1) {
    for (let x = bounds.xTiles; x < bounds.xTiles + bounds.widthTiles; x += 1) {
      const cell = grid.cellAt(x, y);
      if (cell === CELL_DEEP_WATER) deep += 1;
      else if (cell === CELL_SHALLOW_WATER) shallow += 1;
    }
  }
  return { deep, shallow };
}

function expandShallowRing(grid: TileCellGrid, bounds: TileRect, widthTiles: number): void {
  const distance = new Int16Array(bounds.widthTiles * bounds.heightTiles).fill(-1);
  const queue: number[] = [];
  for (let y = bounds.yTiles; y < bounds.yTiles + bounds.heightTiles; y += 1) {
    for (let x = bounds.xTiles; x < bounds.xTiles + bounds.widthTiles; x += 1) {
      if (grid.cellAt(x, y) !== CELL_DEEP_WATER) continue;
      const index = (y - bounds.yTiles) * bounds.widthTiles + (x - bounds.xTiles);
      distance[index] = 0;
      queue.push(index);
    }
  }
  for (let head = 0; head < queue.length; head += 1) {
    const packed = queue[head] ?? 0;
    const x = bounds.xTiles + (packed % bounds.widthTiles);
    const y = bounds.yTiles + Math.floor(packed / bounds.widthTiles);
    const current = distance[packed] ?? 0;
    if (current >= widthTiles) continue;
    for (const [dx, dy] of DIRECTIONS_4) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < bounds.xTiles || ny < bounds.yTiles || nx >= bounds.xTiles + bounds.widthTiles || ny >= bounds.yTiles + bounds.heightTiles) continue;
      const index = (ny - bounds.yTiles) * bounds.widthTiles + (nx - bounds.xTiles);
      if (distance[index] !== -1) continue;
      const cell = grid.cellAt(nx, ny);
      if (cell !== CELL_FLOOR && cell !== CELL_SHALLOW_WATER) continue;
      distance[index] = current + 1;
      grid.setCell(nx, ny, CELL_SHALLOW_WATER);
      queue.push(index);
    }
  }
}

function nearestDeepPoint(grid: TileCellGrid, bounds: TileRect, target: TilePoint): TilePoint | null {
  let nearest: TilePoint | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let y = bounds.yTiles; y < bounds.yTiles + bounds.heightTiles; y += 1) {
    for (let x = bounds.xTiles; x < bounds.xTiles + bounds.widthTiles; x += 1) {
      if (grid.cellAt(x, y) !== CELL_DEEP_WATER) continue;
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

function carveWaterway(
  grid: TileCellGrid,
  spine: readonly TilePoint[],
  widthTiles: number,
  config: LayerOneMapConfig,
): void {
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
      if (x < config.marginTiles || y < config.marginTiles || x >= grid.widthTiles - config.marginTiles || y >= grid.heightTiles - config.marginTiles) continue;
      grid.setCell(x, y, CELL_DEEP_WATER);
    }
  }
}

function connectLakes(
  grid: TileCellGrid,
  lakes: readonly LakeBasin[],
  config: LayerOneMapConfig,
  rng: SeededRng,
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
  const budget = Math.floor(grid.widthTiles * grid.heightTiles * hydro.maxWaterRatio);
  for (const pair of pairs) {
    if (waterways.length >= wanted) break;
    const from = lakes[pair.from];
    const to = lakes[pair.to];
    if (!from || !to || pair.distance > hydro.waterwayMaxLengthTiles) continue;
    const fromCenter = { xTiles: from.bounds.xTiles + Math.floor(from.bounds.widthTiles / 2), yTiles: from.bounds.yTiles + Math.floor(from.bounds.heightTiles / 2) };
    const toCenter = { xTiles: to.bounds.xTiles + Math.floor(to.bounds.widthTiles / 2), yTiles: to.bounds.yTiles + Math.floor(to.bounds.heightTiles / 2) };
    const start = nearestDeepPoint(grid, from.bounds, toCenter);
    const end = nearestDeepPoint(grid, to.bounds, fromCenter);
    if (!start || !end) continue;
    const spine = curvedSpine(start, end, rng.nextUint32(), config);
    const widthTiles = rng.rangeInclusive(hydro.waterwayWidthTiles[0], hydro.waterwayWidthTiles[1]);
    if (countWater(grid) + spine.length * widthTiles > budget) continue;
    carveWaterway(grid, spine, widthTiles, config);
    expandShallowRing(grid, { xTiles: 0, yTiles: 0, widthTiles: grid.widthTiles, heightTiles: grid.heightTiles }, hydro.shallowRingTiles[0]);
    waterways.push({ spine, widthTiles });
  }
  return waterways;
}

export function placeCrossings(
  grid: TileCellGrid,
  waterways: readonly Waterway[],
  config: LayerOneMapConfig,
  rng: SeededRng,
): { bridges: TilePoint[]; icePoints: TilePoint[] } {
  const hydro = config.lakes.hydrology;
  const bridges: TilePoint[] = [];
  const icePoints: TilePoint[] = [];
  for (const waterway of waterways) {
    for (let index = hydro.crossingEveryTiles; index < waterway.spine.length - 2; index += hydro.crossingEveryTiles) {
      const point = waterway.spine[index];
      const previous = waterway.spine[index - 1] ?? point;
      const next = waterway.spine[index + 1] ?? point;
      if (!point || !previous || !next) continue;
      const dx = next.xTiles - previous.xTiles;
      const dy = next.yTiles - previous.yTiles;
      const length = Math.max(1, Math.hypot(dx, dy));
      const normalX = Math.round(-dy / length);
      const normalY = Math.round(dx / length);
      const half = Math.floor(waterway.widthTiles / 2);
      const isBridge = rng.chance(hydro.bridgeRatio);
      if (isBridge) bridges.push({ xTiles: point.xTiles, yTiles: point.yTiles });
      for (let offset = -half; offset <= half; offset += 1) {
        const x = point.xTiles + normalX * offset;
        const y = point.yTiles + normalY * offset;
        if (grid.cellAt(x, y) !== CELL_DEEP_WATER) continue;
        if (isBridge) {
          grid.setCell(x, y, CELL_FLOOR);
        } else {
          icePoints.push({ xTiles: x, yTiles: y });
        }
      }
    }
  }
  return { bridges, icePoints };
}

/** 路由开挖后补回深水浅滩，桥面保持地板；只把地板变可走浅水，不会切断通路。 */
export function reinforceShoreline(
  grid: TileCellGrid,
  config: LayerOneMapConfig,
  bridges: readonly TilePoint[],
): void {
  const bridgeCells = new Set(bridges.map((point) => `${point.xTiles},${point.yTiles}`));
  const width = config.lakes.hydrology.shallowRingTiles[1];
  for (let y = config.marginTiles; y < grid.heightTiles - config.marginTiles; y += 1) {
    for (let x = config.marginTiles; x < grid.widthTiles - config.marginTiles; x += 1) {
      if (grid.cellAt(x, y) !== CELL_FLOOR || bridgeCells.has(`${x},${y}`)) continue;
      for (let radius = 1; radius <= width; radius += 1) {
        let nearDeep = false;
        for (const [dx, dy] of DIRECTIONS_4) {
          if (grid.cellAt(x + dx * radius, y + dy * radius) === CELL_DEEP_WATER) {
            nearDeep = true;
            break;
          }
        }
        if (nearDeep) {
          grid.setCell(x, y, CELL_SHALLOW_WATER);
          break;
        }
      }
    }
  }
}

export function generateHydrology(
  grid: TileCellGrid,
  config: LayerOneMapConfig,
  rng: SeededRng,
  protectedZones: readonly HydrologyProtectedZone[] = [],
): HydrologyResult {
  const lakes = placeNoiseLakes(grid, config, rng, protectedZones);
  const waterways = connectLakes(grid, lakes, config, rng);
  const { bridges, icePoints } = placeCrossings(grid, waterways, config, rng);
  return {
    mainLake: lakes[0]?.bounds ?? null,
    lakes,
    waterways,
    bridges,
    icePoints,
    waterRatio: countWater(grid) / (grid.widthTiles * grid.heightTiles),
  };
}

export function placeMainLake(
  grid: TileCellGrid,
  config: LayerOneMapConfig,
  rng: SeededRng,
): TileRect | null {
  return generateHydrology(grid, config, rng).mainLake;
}

export type { HydrologyConfig };
