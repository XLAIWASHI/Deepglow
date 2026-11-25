import type { LayerOneMapConfig, TilePoint, TileRect } from './mapConfig';
import { CELL_FLOOR, CELL_SHALLOW_WATER, type TileCellGrid } from './caveCarver';
import type { SeededRng } from './seededRandom';
import { sampleTerrainNoise } from './terrainNoise';

export type EcologicalTheme = 'dark_rock' | 'luminous_fungus' | 'underground_water';

const THEMES: readonly EcologicalTheme[] = ['dark_rock', 'luminous_fungus', 'underground_water'];
const THEME_CODES: Readonly<Record<EcologicalTheme, number>> = { dark_rock: 0, luminous_fungus: 1, underground_water: 2 };

export interface ThemeRegion {
  readonly theme: EcologicalTheme;
  readonly bounds: TileRect;
  readonly center: TilePoint;
  readonly radiusXTiles: number;
  readonly radiusYTiles: number;
}

export interface ThemeDistribution {
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly regions: readonly ThemeRegion[];
  /** 逐格主主题；0=dark_rock，1=luminous_fungus，2=underground_water，255=未覆盖。 */
  readonly cells: Uint8Array;
}

/** 以真实可行走格为种子生成噪声椭圆区域，避免把主题标签贴到纯墙区。 */
export function distributeThemes(
  grid: TileCellGrid,
  config: LayerOneMapConfig,
  rng: SeededRng,
): ThemeDistribution {
  const pool: TilePoint[] = [];
  for (let y = config.marginTiles; y < grid.heightTiles - config.marginTiles; y += 1) {
    for (let x = config.marginTiles; x < grid.widthTiles - config.marginTiles; x += 1) {
      const cell = grid.cellAt(x, y);
      if (cell === CELL_FLOOR || cell === CELL_SHALLOW_WATER) pool.push({ xTiles: x, yTiles: y });
    }
  }

  const count = rng.rangeInclusive(config.ecology.themeRegionCount[0], config.ecology.themeRegionCount[1]);
  const regions: ThemeRegion[] = [];
  for (let index = 0; index < count && pool.length > 0; index += 1) {
    const center = pool[rng.intBelow(pool.length)];
    if (!center) continue;
    const radiusX = rng.rangeInclusive(config.ecology.themeRadiusTiles[0], config.ecology.themeRadiusTiles[1]);
    const radiusY = Math.max(8, Math.round(radiusX * rng.rangeInclusive(60, 90) / 100));
    const bounds = {
      xTiles: Math.max(config.marginTiles, center.xTiles - radiusX),
      yTiles: Math.max(config.marginTiles, center.yTiles - radiusY),
      widthTiles: Math.min(grid.widthTiles - config.marginTiles, center.xTiles + radiusX + 1) - Math.max(config.marginTiles, center.xTiles - radiusX),
      heightTiles: Math.min(grid.heightTiles - config.marginTiles, center.yTiles + radiusY + 1) - Math.max(config.marginTiles, center.yTiles - radiusY),
    };
    if (bounds.widthTiles <= 0 || bounds.heightTiles <= 0) continue;
    regions.push({
      theme: THEMES[index % THEMES.length] ?? 'dark_rock',
      bounds,
      center,
      radiusXTiles: radiusX,
      radiusYTiles: radiusY,
    });
  }

  const cells = new Uint8Array(grid.widthTiles * grid.heightTiles).fill(255);
  const influence = new Float32Array(cells.length);
  for (const region of regions) {
    const seed = rng.nextUint32() ^ config.noise.seedSalt;
    for (let y = region.bounds.yTiles; y < region.bounds.yTiles + region.bounds.heightTiles; y += 1) {
      for (let x = region.bounds.xTiles; x < region.bounds.xTiles + region.bounds.widthTiles; x += 1) {
        const cell = grid.cellAt(x, y);
        if (cell !== CELL_FLOOR && cell !== CELL_SHALLOW_WATER) continue;
        const nx = (x - region.center.xTiles) / Math.max(1, region.radiusXTiles);
        const ny = (y - region.center.yTiles) / Math.max(1, region.radiusYTiles);
        const noise = sampleTerrainNoise(x, y, config.noise.ecologyScale * 1.7, seed, config.noise) - 0.5;
        const distance = Math.sqrt(nx * nx + ny * ny) + noise * config.ecology.themeNoiseAmplitude;
        if (distance > 1) continue;
        const score = 1 - distance;
        const index = y * grid.widthTiles + x;
        if (score <= (influence[index] ?? 0)) continue;
        influence[index] = score;
        cells[index] = THEME_CODES[region.theme];
      }
    }
  }
  return { widthTiles: grid.widthTiles, heightTiles: grid.heightTiles, regions, cells };
}

export function getThemeAt(distribution: ThemeDistribution, xTiles: number, yTiles: number): EcologicalTheme | null {
  if (xTiles < 0 || yTiles < 0 || xTiles >= distribution.widthTiles || yTiles >= distribution.heightTiles) return null;
  if (distribution.cells.length === distribution.widthTiles * distribution.heightTiles) {
    const code = distribution.cells[yTiles * distribution.widthTiles + xTiles] ?? 255;
    return THEMES[code ?? 255] ?? null;
  }
  for (const region of distribution.regions) {
    const { bounds } = region;
    if (xTiles >= bounds.xTiles && xTiles < bounds.xTiles + bounds.widthTiles && yTiles >= bounds.yTiles && yTiles < bounds.yTiles + bounds.heightTiles) {
      return region.theme;
    }
  }
  return null;
}

export function getThemeTint(theme: EcologicalTheme): number {
  switch (theme) {
    case 'dark_rock': return 0x7d8496;
    case 'luminous_fungus': return 0x78cfa4;
    case 'underground_water': return 0x74a8bb;
  }
}
