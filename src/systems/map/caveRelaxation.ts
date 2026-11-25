import type { CaveRelaxationConfig, TilePoint } from './mapConfig';
import { CELL_FLOOR, CELL_WALL, type TileCellGrid } from './caveCarver';

const NEIGHBOURS_8: readonly (readonly [number, number])[] = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0], [1, 0],
  [-1, 1], [0, 1], [1, 1],
];

export interface CaveRelaxationResult {
  readonly filledWallTiles: number;
}

/** 回填不与实心边界相连的微型岩岛；只挖空、不拆路由，因此不会切断既有连通性。 */
export function relaxCaveWalls(
  grid: TileCellGrid,
  marginTiles: number,
  config: CaveRelaxationConfig,
): CaveRelaxationResult {
  const labels = new Int32Array(grid.widthTiles * grid.heightTiles).fill(-1);
  const sizes: number[] = [];
  const touchesBorder: boolean[] = [];
  let label = 0;

  for (let y = 0; y < grid.heightTiles; y += 1) {
    for (let x = 0; x < grid.widthTiles; x += 1) {
      const start = y * grid.widthTiles + x;
      if (labels[start] !== -1 || grid.cellAt(x, y) !== CELL_WALL) continue;
      const queue = [start];
      labels[start] = label;
      let size = 0;
      let border = false;
      for (let head = 0; head < queue.length; head += 1) {
        const packed = queue[head] ?? 0;
        const cx = packed % grid.widthTiles;
        const cy = Math.floor(packed / grid.widthTiles);
        size += 1;
        if (cx <= marginTiles || cy <= marginTiles || cx >= grid.widthTiles - 1 - marginTiles || cy >= grid.heightTiles - 1 - marginTiles) {
          border = true;
        }
        for (const [dx, dy] of NEIGHBOURS_8) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!grid.inBounds(nx, ny)) continue;
          const index = ny * grid.widthTiles + nx;
          if (labels[index] !== -1 || grid.cellAt(nx, ny) !== CELL_WALL) continue;
          labels[index] = label;
          queue.push(index);
        }
      }
      sizes.push(size);
      touchesBorder.push(border);
      label += 1;
    }
  }

  let filledWallTiles = 0;
  for (let y = marginTiles + 1; y < grid.heightTiles - marginTiles - 1; y += 1) {
    for (let x = marginTiles + 1; x < grid.widthTiles - marginTiles - 1; x += 1) {
      const index = y * grid.widthTiles + x;
      const wallLabel = labels[index] ?? -1;
      if (wallLabel < 0 || touchesBorder[wallLabel]) continue;
      if ((sizes[wallLabel] ?? 0) > config.maxIsolatedWallTiles) continue;
      let walkableNeighbours = 0;
      for (const [dx, dy] of NEIGHBOURS_8) {
        if (grid.isWalkable(x + dx, y + dy)) walkableNeighbours += 1;
      }
      if (walkableNeighbours < config.minWalkableNeighbours) continue;
      grid.setCell(x, y, CELL_FLOOR);
      filledWallTiles += 1;
    }
  }

  for (let pass = 0; pass < 2; pass += 1) {
    const spurs: TilePoint[] = [];
    for (let y = marginTiles + 1; y < grid.heightTiles - marginTiles - 1; y += 1) {
      for (let x = marginTiles + 1; x < grid.widthTiles - marginTiles - 1; x += 1) {
        if (grid.cellAt(x, y) !== CELL_WALL) continue;
        let walkableNeighbours = 0;
        for (const [dx, dy] of NEIGHBOURS_8) {
          if (grid.isWalkable(x + dx, y + dy)) walkableNeighbours += 1;
        }
        if (walkableNeighbours >= config.minWalkableNeighbours) spurs.push({ xTiles: x, yTiles: y });
      }
    }
    for (const point of spurs) {
      grid.setCell(point.xTiles, point.yTiles, CELL_FLOOR);
      filledWallTiles += 1;
    }
  }
  return { filledWallTiles };
}
