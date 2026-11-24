import { describe, expect, it } from 'vitest';
import {
  chunkIndexOf,
  chunkPixelBounds,
  planTerrainChunks,
  visibleChunkIndices,
  visibleWorldRect,
} from '../src/systems/map/terrainChunks';
import { FIRST_LAYER_MAP_CONFIG } from '../src/systems/map/mapConfig';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, TILE_SIZE, WORLD_CAMERA_ZOOM } from '../src/game/scaling';

/**
 * 地形分块与视口裁剪的纯逻辑验收：按配置宽高（当前 176×100）只渲染视口内的块，
 * 块与块不重叠、不留缝。尺寸一律取配置值，改地图大小不需要改本测试。
 */

const CHUNK_TILES = 16;
const WIDTH = FIRST_LAYER_MAP_CONFIG.widthTiles;
const HEIGHT = FIRST_LAYER_MAP_CONFIG.heightTiles;
const COLUMNS = Math.ceil(WIDTH / CHUNK_TILES);
const ROWS = Math.ceil(HEIGHT / CHUNK_TILES);
const LAST_INDEX = COLUMNS * ROWS - 1;
const remainder = (total: number) => (total % CHUNK_TILES === 0 ? CHUNK_TILES : total % CHUNK_TILES);
const EDGE_WIDTH_TILES = remainder(WIDTH);
const EDGE_HEIGHT_TILES = remainder(HEIGHT);

describe('planTerrainChunks', () => {
  it('行主序编号，边缘块按地图尺寸截断', () => {
    const chunks = planTerrainChunks(WIDTH, HEIGHT, CHUNK_TILES);
    expect(chunks).toHaveLength(COLUMNS * ROWS);
    expect(chunks[0]).toEqual({ index: 0, xTiles: 0, yTiles: 0, widthTiles: CHUNK_TILES, heightTiles: CHUNK_TILES });
    expect(chunks[COLUMNS - 1]).toEqual({
      index: COLUMNS - 1,
      xTiles: (COLUMNS - 1) * CHUNK_TILES,
      yTiles: 0,
      widthTiles: EDGE_WIDTH_TILES,
      heightTiles: CHUNK_TILES,
    });
    expect(chunks[(ROWS - 1) * COLUMNS]).toEqual({
      index: (ROWS - 1) * COLUMNS,
      xTiles: 0,
      yTiles: (ROWS - 1) * CHUNK_TILES,
      widthTiles: CHUNK_TILES,
      heightTiles: EDGE_HEIGHT_TILES,
    });
    expect(chunks[LAST_INDEX]).toEqual({
      index: LAST_INDEX,
      xTiles: (COLUMNS - 1) * CHUNK_TILES,
      yTiles: (ROWS - 1) * CHUNK_TILES,
      widthTiles: EDGE_WIDTH_TILES,
      heightTiles: EDGE_HEIGHT_TILES,
    });
  });

  it('分块铺满整张地图且不重叠', () => {
    const chunks = planTerrainChunks(WIDTH, HEIGHT, CHUNK_TILES);
    const seen = new Set<string>();
    let area = 0;
    for (const chunk of chunks) {
      area += chunk.widthTiles * chunk.heightTiles;
      for (let y = chunk.yTiles; y < chunk.yTiles + chunk.heightTiles; y += 1) {
        for (let x = chunk.xTiles; x < chunk.xTiles + chunk.widthTiles; x += 1) {
          const key = `${x},${y}`;
          expect(seen.has(key), `格 ${key} 重复归属`).toBe(false);
          seen.add(key);
        }
      }
    }
    expect(area).toBe(WIDTH * HEIGHT);
    expect(seen.size).toBe(WIDTH * HEIGHT);
  });

  it('尺寸跟随地图配置变化，非法尺寸返回空', () => {
    expect(planTerrainChunks(120, 70, CHUNK_TILES)).toHaveLength(8 * 5);
    expect(planTerrainChunks(200, 110, 20)).toHaveLength(10 * 6);
    expect(planTerrainChunks(0, 10, CHUNK_TILES)).toEqual([]);
    expect(planTerrainChunks(10, 10, 0)).toEqual([]);
  });

  it('chunkPixelBounds 把格矩形换算为逻辑像素矩形', () => {
    const chunks = planTerrainChunks(WIDTH, HEIGHT, CHUNK_TILES);
    const chunk = chunks[COLUMNS]!;
    expect(chunkPixelBounds(chunk, TILE_SIZE)).toEqual({
      xPx: chunk.xTiles * TILE_SIZE,
      yPx: chunk.yTiles * TILE_SIZE,
      widthPx: CHUNK_TILES * TILE_SIZE,
      heightPx: CHUNK_TILES * TILE_SIZE,
    });
  });

  it('chunkIndexOf 命中所属块，越界返回 -1', () => {
    const chunks = planTerrainChunks(WIDTH, HEIGHT, CHUNK_TILES);
    expect(chunkIndexOf(chunks, 0, 0)).toBe(0);
    expect(chunkIndexOf(chunks, CHUNK_TILES, 0)).toBe(1);
    expect(chunkIndexOf(chunks, CHUNK_TILES - 1, CHUNK_TILES - 1)).toBe(0);
    expect(chunkIndexOf(chunks, WIDTH - 1, HEIGHT - 1)).toBe(LAST_INDEX);
    expect(chunkIndexOf(chunks, WIDTH, 0)).toBe(-1);
    expect(chunkIndexOf(chunks, -1, 0)).toBe(-1);
  });
});

describe('视口可见块', () => {
  const chunks = planTerrainChunks(WIDTH, HEIGHT, CHUNK_TILES);

  it('2 倍缩放下视口覆盖 512×288 逻辑像素', () => {
    const view = visibleWorldRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT, WORLD_CAMERA_ZOOM);
    expect(view).toEqual({ xPx: 0, yPx: 0, widthPx: LOGICAL_WIDTH / 2, heightPx: LOGICAL_HEIGHT / 2 });
  });

  it('非法缩放回退为 1，不产生 0 面积视口', () => {
    const view = visibleWorldRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT, 0);
    expect(view.widthPx).toBe(LOGICAL_WIDTH);
  });

  it('只返回与视口相交的块，且左上角块一定可见', () => {
    const view = visibleWorldRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT, WORLD_CAMERA_ZOOM);
    const visible = visibleChunkIndices(chunks, TILE_SIZE, view, 0);
    expect(visible).toContain(0);
    expect(visible.length).toBeLessThan(chunks.length);
    expect([...visible].sort((a, b) => a - b)).toEqual(visible);
  });

  it('相机移动后可见块集合随之平移，右侧块进入视野', () => {
    const start = visibleChunkIndices(
      chunks,
      TILE_SIZE,
      visibleWorldRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT, WORLD_CAMERA_ZOOM),
      0,
    );
    const moved = visibleChunkIndices(
      chunks,
      TILE_SIZE,
      visibleWorldRect(480, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT, WORLD_CAMERA_ZOOM),
      0,
    );
    expect(moved).not.toEqual(start);
    expect(moved).not.toContain(0);
    expect(moved.some((index) => index > Math.max(...start))).toBe(true);
  });

  it('边缘余量让相邻块提前进入视野', () => {
    const view = visibleWorldRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT, WORLD_CAMERA_ZOOM);
    const tight = visibleChunkIndices(chunks, TILE_SIZE, view, 0);
    const loose = visibleChunkIndices(chunks, TILE_SIZE, view, 256);
    expect(loose.length).toBeGreaterThan(tight.length);
    for (const index of tight) expect(loose).toContain(index);
  });

  it('地图右下角也能取到可见块', () => {
    const view = visibleWorldRect(
      WIDTH * TILE_SIZE - LOGICAL_WIDTH / WORLD_CAMERA_ZOOM,
      HEIGHT * TILE_SIZE - LOGICAL_HEIGHT / WORLD_CAMERA_ZOOM,
      LOGICAL_WIDTH,
      LOGICAL_HEIGHT,
      WORLD_CAMERA_ZOOM,
    );
    expect(visibleChunkIndices(chunks, TILE_SIZE, view, 0)).toContain(LAST_INDEX);
  });
});
