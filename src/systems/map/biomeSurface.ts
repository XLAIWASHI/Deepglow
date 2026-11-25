import { CELL_DEEP_WATER, CELL_FLOOR, CELL_SHALLOW_WATER, CELL_WALL, type TileCellGrid } from './caveCarver';
import type { EcologyConfig, LayerOneMapConfig, TilePoint } from './mapConfig';
import { layerOneDensityCount } from './mapConfig';
import type { SeededRng } from './seededRandom';
import { getThemeAt, type EcologicalTheme, type ThemeDistribution } from './themeDistribution';
import { sampleTerrainNoise } from './terrainNoise';

export const SURFACE_ROCK = 0;
export const SURFACE_SAND = 1;
export const SURFACE_MOSS = 2;
export const SURFACE_GRASS = 3;
export const SURFACE_WATER = 4;
export const SURFACE_WALL = 5;

export type BiomeSurface = 'rock' | 'sand' | 'moss' | 'grass' | 'water' | 'wall';

export interface DecorClusterSeed {
  readonly point: TilePoint;
  readonly surface: BiomeSurface;
}

export interface BiomeSurfacePlan {
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly cells: Uint8Array;
  readonly counts: Readonly<Record<BiomeSurface, number>>;
  readonly decorClusters: readonly DecorClusterSeed[];
}

const SURFACE_NAMES: readonly BiomeSurface[] = ['rock', 'sand', 'moss', 'grass', 'water', 'wall'];

function emptyCounts(): Record<BiomeSurface, number> {
  return { rock: 0, sand: 0, moss: 0, grass: 0, water: 0, wall: 0 };
}

export function emptyBiomeSurfacePlan(widthTiles: number, heightTiles: number): BiomeSurfacePlan {
  return { widthTiles, heightTiles, cells: new Uint8Array(0), counts: emptyCounts(), decorClusters: [] };
}

export function biomeSurfaceAt(plan: BiomeSurfacePlan, xTiles: number, yTiles: number): BiomeSurface | null {
  if (!plan.cells.length || xTiles < 0 || yTiles < 0 || xTiles >= plan.widthTiles || yTiles >= plan.heightTiles) return null;
  const value = plan.cells[yTiles * plan.widthTiles + xTiles] ?? SURFACE_ROCK;
  return SURFACE_NAMES[value] ?? null;
}

function nearWater(grid: TileCellGrid, x: number, y: number, radius: number): boolean {
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const cell = grid.cellAt(x + dx, y + dy);
      if (cell === CELL_DEEP_WATER || cell === CELL_SHALLOW_WATER) return true;
    }
  }
  return false;
}

function surfaceForTheme(
  theme: EcologicalTheme | null,
  coarse: number,
  fine: number,
  ecology: EcologyConfig,
): typeof SURFACE_ROCK | typeof SURFACE_MOSS | typeof SURFACE_GRASS {
  if (theme === 'luminous_fungus') {
    if (coarse > ecology.grassThreshold - 0.07 && fine > ecology.grassThreshold) return SURFACE_GRASS;
    if (coarse > ecology.mossThreshold - 0.05 && fine > ecology.mossThreshold) return SURFACE_MOSS;
    return SURFACE_ROCK;
  }
  if (theme === 'underground_water') {
    if (coarse > ecology.grassThreshold && fine > ecology.grassThreshold) return SURFACE_GRASS;
    if (coarse > ecology.mossThreshold && fine > ecology.mossThreshold) return SURFACE_MOSS;
    return SURFACE_ROCK;
  }
  if (coarse > ecology.mossThreshold + 0.12 && fine > ecology.mossThreshold) return SURFACE_MOSS;
  return SURFACE_ROCK;
}

export function planBiomeSurfaces(
  grid: TileCellGrid,
  themes: ThemeDistribution,
  config: LayerOneMapConfig,
  rng: SeededRng,
): BiomeSurfacePlan {
  const cells = new Uint8Array(grid.widthTiles * grid.heightTiles);
  const counts = emptyCounts();
  const ecologicalPool: TilePoint[] = [];
  const beachWidth = rng.rangeInclusive(config.ecology.beachWidthTiles[0], config.ecology.beachWidthTiles[1]);
  const seed = rng.nextUint32() ^ config.noise.seedSalt;

  for (let y = 0; y < grid.heightTiles; y += 1) {
    for (let x = 0; x < grid.widthTiles; x += 1) {
      const cell = grid.cellAt(x, y);
      let surface: number;
      if (cell === CELL_WALL) surface = SURFACE_WALL;
      else if (cell === CELL_DEEP_WATER || cell === CELL_SHALLOW_WATER) surface = SURFACE_WATER;
      else if (cell === CELL_FLOOR && nearWater(grid, x, y, beachWidth)) surface = SURFACE_SAND;
      else if (cell === CELL_FLOOR) {
        const coarse = sampleTerrainNoise(x, y, config.noise.ecologyScale, seed, config.noise);
        const fine = sampleTerrainNoise(x, y, config.noise.ecologyDetailScale, seed + 1013, config.noise);
        surface = surfaceForTheme(getThemeAt(themes, x, y), coarse, fine, config.ecology);
        if (surface === SURFACE_MOSS || surface === SURFACE_GRASS) ecologicalPool.push({ xTiles: x, yTiles: y });
      } else surface = SURFACE_ROCK;
      cells[y * grid.widthTiles + x] = surface;
      const name = SURFACE_NAMES[surface];
      if (name) counts[name] += 1;
    }
  }

  const averageClusterSize = (config.ecology.decorClusterSize[0] + config.ecology.decorClusterSize[1]) / 2;
  const targetClusters = Math.ceil(layerOneDensityCount(config, config.content.decorPerThousandTiles) / Math.max(1, averageClusterSize));
  const decorClusters: DecorClusterSeed[] = [];
  const taken = new Set<number>();
  let guard = 0;
  while (decorClusters.length < targetClusters && ecologicalPool.length > 0 && guard < targetClusters * 30) {
    guard += 1;
    const point = ecologicalPool[rng.intBelow(ecologicalPool.length)];
    if (!point) continue;
    const index = point.yTiles * grid.widthTiles + point.xTiles;
    if (taken.has(index)) continue;
    if (decorClusters.some((cluster) => Math.abs(cluster.point.xTiles - point.xTiles) + Math.abs(cluster.point.yTiles - point.yTiles) < 3)) continue;
    const surface = SURFACE_NAMES[cells[index] ?? SURFACE_ROCK];
    if (!surface) continue;
    taken.add(index);
    decorClusters.push({ point, surface });
  }

  return { widthTiles: grid.widthTiles, heightTiles: grid.heightTiles, cells, counts, decorClusters };
}
