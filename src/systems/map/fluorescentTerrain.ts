import type { BiomeSurface } from './biomeSurface';

export const FLUORESCENT_TERRAIN_ASSET_ID = 'terrain_fluorescent_zone';

const SAND_FRAMES = [27, 27, 27, 28] as const;
const ROCK_FRAMES = [24, 24, 24, 25, 33, 26] as const;
const MOSS_FRAMES = [0, 0, 0, 0, 0, 0, 0, 6, 33] as const;

export function terrainHash(xTiles: number, yTiles: number, salt = 0): number {
  let hash = (Math.imul(xTiles + 1, 73856093) ^ Math.imul(yTiles + 1, 19349663) ^ Math.imul(salt + 1, 83492791)) >>> 0;
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b);
  return (hash ^ (hash >>> 16)) >>> 0;
}

function pick<T>(frames: readonly T[], hash: number): T {
  return frames[hash % frames.length] ?? frames[0]!;
}

export function fluorescentGrassFrame(xTiles: number, yTiles: number): number {
  const hash = terrainHash(xTiles, yTiles);
  if (hash % 32 < 29) return 0;
  return 1 + ((hash >>> 8) % 7);
}

export function fluorescentTerrainFrame(options: {
  terrainId: string;
  biome: BiomeSurface | null;
  xTiles: number;
  yTiles: number;
}): number {
  const hash = terrainHash(options.xTiles, options.yTiles, 97);
  if (options.terrainId === 'deep_water') return 8;
  if (options.terrainId === 'shallow_water') {
    if (hash % 401 === 0) return 12;
    if (hash % 251 === 0) return 14;
    return 10;
  }
  if (options.biome === 'sand') return pick(SAND_FRAMES, hash);
  if (options.biome === 'grass') return fluorescentGrassFrame(options.xTiles, options.yTiles);
  if (options.biome === 'moss') return pick(MOSS_FRAMES, hash);
  return pick(ROCK_FRAMES, hash);
}
