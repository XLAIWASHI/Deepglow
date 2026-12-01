import { describe, expect, it } from 'vitest';
import terrainAssets from '../src/data/assets/terrain.json';
import {
  FLUORESCENT_TERRAIN_ASSET_ID,
  fluorescentGrassFrame,
  fluorescentTerrainFrame,
} from '../src/systems/map/fluorescentTerrain';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';
import { FIRST_LAYER_MAP_CONFIG } from '../src/systems/map/mapConfig';

describe('D41 用户交付荧光地带瓦片', () => {
  it('以真实路径登记 128×80 的 40 帧表', () => {
    const entry = terrainAssets.entries.find((candidate) => candidate.id === FLUORESCENT_TERRAIN_ASSET_ID);
    expect(entry).toMatchObject({
      kind: 'spritesheet',
      path: 'assets/terrain/user/fluorescent_zone.png',
      frame_size: { width: 16, height: 16 },
      sheet: { frame_count: 40, margin_px: 0, spacing_px: 0 },
    });
  });

  it('草地以 0 号为主，装饰变体只占零星比例', () => {
    const frames = Array.from({ length: 4000 }, (_, index) => fluorescentGrassFrame(index % 128, Math.floor(index / 128)));
    expect(frames.every((frame) => frame >= 0 && frame <= 7)).toBe(true);
    expect(frames.filter((frame) => frame === 0).length / frames.length).toBeGreaterThanOrEqual(0.85);
    expect(frames.filter((frame) => frame !== 0).length / frames.length).toBeLessThanOrEqual(0.15);
    expect(new Set(frames).size).toBeGreaterThanOrEqual(4);
  });

  it('水与沙地不再使用岸线过渡帧', () => {
    for (let index = 0; index < 500; index += 1) {
      const sand = fluorescentTerrainFrame({ terrainId: 'ground', biome: 'sand', xTiles: index, yTiles: 8 });
      const water = fluorescentTerrainFrame({ terrainId: 'shallow_water', biome: 'water', xTiles: index, yTiles: 9 });
      expect([27, 28]).toContain(sand);
      expect([10, 12, 14]).toContain(water);
      expect(sand >= 16 && sand <= 23).toBe(false);
    }
  });

  it('深浅水使用静态基础面，水面装饰低于 2%', () => {
    const shallow = Array.from({ length: 10000 }, (_, index) => fluorescentTerrainFrame({
      terrainId: 'shallow_water', biome: 'water', xTiles: index, yTiles: 5,
    }));
    for (let index = 0; index < 500; index += 1) {
      expect(fluorescentTerrainFrame({ terrainId: 'deep_water', biome: 'water', xTiles: index, yTiles: 3 })).toBe(8);
    }
    expect(shallow.every((frame) => [10, 12, 14].includes(frame))).toBe(true);
    const decorations = shallow.filter((frame) => frame === 12 || frame === 14).length / shallow.length;
    expect(decorations).toBeGreaterThan(0);
    expect(decorations).toBeLessThan(0.02);
  });

  it('岩石与苔藓选帧避开透明格 34–39', () => {
    for (let index = 0; index < 200; index += 1) {
      for (const biome of ['rock', 'moss'] as const) {
        expect(fluorescentTerrainFrame({ terrainId: 'ground', biome, xTiles: index, yTiles: 7 })).toBeLessThan(34);
      }
    }
  });

  it('正式地图的非沙滩陆地以草地为主，仍保留岩石与苔藓', () => {
    for (const seed of [1, 5, 42, 99, 777]) {
      const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
      const ecological = result.surface.counts.grass + result.surface.counts.moss + result.surface.counts.rock;
      expect(result.surface.counts.grass / ecological).toBeGreaterThan(0.5);
      expect(result.surface.counts.moss).toBeGreaterThan(0);
      expect(result.surface.counts.rock).toBeGreaterThan(0);
    }
  }, 20_000);
});
