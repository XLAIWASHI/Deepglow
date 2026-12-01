import type { TileRect } from './mapConfig';

/**
 * 地形分块与视口裁剪的纯逻辑：176×100 共 17600 格，全部提交渲染会拖垮帧率，
 * 因此按 chunkTiles×chunkTiles 分块，只渲染与相机视口（含边缘余量）相交的块。
 * 这里只算矩形与可见块编号，不接触 Phaser 对象，方便 Node 单测覆盖。
 */

export interface ChunkRect extends TileRect {
  readonly index: number;
}

/**
 * 墙侧面与阴影要越过分块边界显示，因此视口向四周多留一段余量再判定可见块（1.1 起 256，原在 GameScene）。
 * 注意：visibleWorldRect 以 scrollX/scrollY 为左上角，而 Phaser 相机按视口中心缩放，真实可见区域是
 * 「滚动位置＋(视口−视口/zoom)/2」起的一块；这段余量同时兜住了这个偏移（960×540、2 倍时右/下各余 16/121px）。
 */
export const TERRAIN_CULL_MARGIN_PX = 256;

export interface ViewRect {
  readonly xPx: number;
  readonly yPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
}

/** 行主序生成分块矩形；边缘块按地图尺寸截断。 */
export function planTerrainChunks(widthTiles: number, heightTiles: number, chunkTiles: number): ChunkRect[] {
  if (widthTiles <= 0 || heightTiles <= 0 || chunkTiles <= 0) return [];
  const chunks: ChunkRect[] = [];
  let index = 0;
  for (let y = 0; y < heightTiles; y += chunkTiles) {
    for (let x = 0; x < widthTiles; x += chunkTiles) {
      chunks.push({
        index,
        xTiles: x,
        yTiles: y,
        widthTiles: Math.min(chunkTiles, widthTiles - x),
        heightTiles: Math.min(chunkTiles, heightTiles - y),
      });
      index += 1;
    }
  }
  return chunks;
}

export function chunkPixelBounds(chunk: ChunkRect, tileSize: number): ViewRect {
  return {
    xPx: chunk.xTiles * tileSize,
    yPx: chunk.yTiles * tileSize,
    widthPx: chunk.widthTiles * tileSize,
    heightPx: chunk.heightTiles * tileSize,
  };
}

/** 格 → 分块编号；越界返回 -1，调用方按“不归块”处理。 */
export function chunkIndexOf(chunks: readonly ChunkRect[], xTiles: number, yTiles: number): number {
  for (const chunk of chunks) {
    if (
      xTiles >= chunk.xTiles &&
      xTiles < chunk.xTiles + chunk.widthTiles &&
      yTiles >= chunk.yTiles &&
      yTiles < chunk.yTiles + chunk.heightTiles
    ) {
      return chunk.index;
    }
  }
  return -1;
}

/** 相机滚动位置 + 逻辑视口 + 缩放倍率 → 世界像素可见矩形。 */
export function visibleWorldRect(
  scrollX: number,
  scrollY: number,
  viewportWidthPx: number,
  viewportHeightPx: number,
  zoom: number,
): ViewRect {
  const safeZoom = zoom > 0 ? zoom : 1;
  return {
    xPx: scrollX,
    yPx: scrollY,
    widthPx: viewportWidthPx / safeZoom,
    heightPx: viewportHeightPx / safeZoom,
  };
}

/** 返回与视口（向四周扩展 marginPx）相交的分块编号，顺序与 planTerrainChunks 一致。 */
export function visibleChunkIndices(
  chunks: readonly ChunkRect[],
  tileSize: number,
  view: ViewRect,
  marginPx: number,
): number[] {
  const left = view.xPx - marginPx;
  const top = view.yPx - marginPx;
  const right = view.xPx + view.widthPx + marginPx;
  const bottom = view.yPx + view.heightPx + marginPx;
  const visible: number[] = [];
  for (const chunk of chunks) {
    const bounds = chunkPixelBounds(chunk, tileSize);
    if (bounds.xPx >= right || bounds.xPx + bounds.widthPx <= left) continue;
    if (bounds.yPx >= bottom || bounds.yPx + bounds.heightPx <= top) continue;
    visible.push(chunk.index);
  }
  return visible;
}
