import type { LayerOneMapConfig, TilePoint, TileRect } from './mapConfig';
import { CELL_DEEP_WATER, CELL_FLOOR, CELL_SHALLOW_WATER, type TileCellGrid } from './caveCarver';
import type { SeededRng } from './seededRandom';

/**
 * 水系（v3 过渡版）：当前生成 1–2 个 10–18×8–15 中型湖 + 浅水连通。
 *
 * D37 目标（待改）：
 * - 2–3 个中型湖（20–35 格）+ 深水核 + 1–2 格浅水环
 * - 湖间水道 2–3 格宽、深水、不可徒涉，按间距强制桥/结冰点
 * - 桥/冰点必须真正落图；取消“浅水连通当水道”
 * - 生成后重写 tests/mapHydrology.test.ts（现有水道/桥断言跑在空数组上）
 */

export interface HydrologyResult {
  readonly mainLake: TileRect | null;
  readonly waterways: readonly Waterway[];
  readonly bridges: readonly TilePoint[];
  readonly icePoints: readonly TilePoint[];
}

export interface Waterway {
  readonly spine: readonly TilePoint[];
  readonly widthTiles: number;
}

export interface HydrologyConfig {
  readonly mainLakeWidthTiles: readonly [number, number];
  readonly mainLakeHeightTiles: readonly [number, number];
  readonly mainLakeCoreRatio: number;
  readonly waterwayCount: readonly [number, number];
  readonly waterwayWidthTiles: number;
  readonly waterwayMaxLengthTiles: number;
  readonly crossingEveryTiles: number;
  readonly bridgeRatio: number;
}

export const DEFAULT_HYDROLOGY_CONFIG: HydrologyConfig = {
  mainLakeWidthTiles: [25, 35],
  mainLakeHeightTiles: [20, 30],
  mainLakeCoreRatio: 0.7,
  waterwayCount: [3, 6],
  waterwayWidthTiles: 2,
  waterwayMaxLengthTiles: 40,
  crossingEveryTiles: 8,
  bridgeRatio: 0.5,
};

function generateMediumWaterBodies(
  grid: TileCellGrid,
  config: LayerOneMapConfig,
  rng: SeededRng,
): TileRect[] {
  const margin = config.marginTiles + 8;
  const waterBodyCount = rng.rangeInclusive(1, 2); // 只生成 1-2 个
  const waterBodies: TileRect[] = [];
  
  for (let i = 0; i < waterBodyCount; i += 1) {
    // 小型水域：10-18 格宽，8-15 格高
    const width = rng.rangeInclusive(10, 18);
    const height = rng.rangeInclusive(8, 15);
    
    // 尝试 40 次找到合适位置
    let placed = false;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const x = rng.rangeInclusive(margin, grid.widthTiles - width - margin);
      const y = rng.rangeInclusive(margin, grid.heightTiles - height - margin);
      const box: TileRect = { xTiles: x, yTiles: y, widthTiles: width, heightTiles: height };
      
      // 检查是否有足够多的地板（至少 70%）
      if (!hasEnoughFloor(grid, box, 0.7)) continue;
      
      // 检查是否与其他水域重叠（至少间隔 25 格）
      const overlaps = waterBodies.some((other) => {
        const dx = Math.abs((box.xTiles + box.widthTiles / 2) - (other.xTiles + other.widthTiles / 2));
        const dy = Math.abs((box.yTiles + box.heightTiles / 2) - (other.yTiles + other.heightTiles / 2));
        return dx < (box.widthTiles + other.widthTiles) / 2 + 25 || dy < (box.heightTiles + other.heightTiles) / 2 + 25;
      });
      
      if (!overlaps) {
        carveMediumLake(grid, box, rng);
        waterBodies.push(box);
        placed = true;
        break;
      }
    }
    
     if (!placed) continue;
  }
  
  return waterBodies;
}

function hasEnoughFloor(grid: TileCellGrid, box: TileRect, minRatio: number): boolean {
  let floorCount = 0;
  let totalCount = 0;
  for (let y = box.yTiles; y < box.yTiles + box.heightTiles; y += 1) {
    for (let x = box.xTiles; x < box.xTiles + box.widthTiles; x += 1) {
      const cell = grid.cellAt(x, y);
      if (cell === CELL_FLOOR) floorCount += 1;
      if (cell !== CELL_DEEP_WATER) totalCount += 1;
    }
  }
  return totalCount > 0 && floorCount / totalCount >= minRatio;
}

function carveMediumLake(grid: TileCellGrid, box: TileRect, rng: SeededRng): void {
  // 整个矩形填浅水（只转换地板）
  for (let y = box.yTiles; y < box.yTiles + box.heightTiles; y += 1) {
    for (let x = box.xTiles; x < box.xTiles + box.widthTiles; x += 1) {
      const cell = grid.cellAt(x, y);
      if (cell === CELL_FLOOR) {
        grid.setCell(x, y, CELL_SHALLOW_WATER);
      }
    }
  }
  
  // 中心区域填深水（留 1-2 格浅水边界）
  const shallowBorder = rng.rangeInclusive(1, 2);
  const deepBox: TileRect = {
    xTiles: box.xTiles + shallowBorder,
    yTiles: box.yTiles + shallowBorder,
    widthTiles: box.widthTiles - shallowBorder * 2,
    heightTiles: box.heightTiles - shallowBorder * 2,
  };
  
  if (deepBox.widthTiles < 3 || deepBox.heightTiles < 3) return;
  
  for (let y = deepBox.yTiles; y < deepBox.yTiles + deepBox.heightTiles; y += 1) {
    for (let x = deepBox.xTiles; x < deepBox.xTiles + deepBox.widthTiles; x += 1) {
      const cell = grid.cellAt(x, y);
      if (cell === CELL_SHALLOW_WATER) {
        grid.setCell(x, y, CELL_DEEP_WATER);
      }
    }
  }
}

function connectWaterBodies(
  grid: TileCellGrid,
  waterBodies: TileRect[],
  rng: SeededRng,
): Waterway[] {
  const waterways: Waterway[] = [];
  
  if (waterBodies.length < 2) return waterways;
  
  for (let i = 0; i < waterBodies.length - 1; i += 1) {
    const from = waterBodies[i];
    const to = waterBodies[i + 1];
    
    if (!from || !to) continue;
    
    const start = pickEdgePoint(from, to);
    const end = pickEdgePoint(to, from);
    const spine = generateStraightWaterway(start, end);
    
    if (spine.length >= 2) {
      const width = rng.rangeInclusive(2, 3);
      for (const point of spine) {
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const x = point.xTiles + dx;
            const y = point.yTiles + dy;
            if (x >= 0 && x < grid.widthTiles && y >= 0 && y < grid.heightTiles) {
              const cell = grid.cellAt(x, y);
              if (cell === CELL_FLOOR || cell === CELL_SHALLOW_WATER) {
                grid.setCell(x, y, CELL_SHALLOW_WATER);
              }
            }
          }
        }
      }
      waterways.push({ spine, widthTiles: width });
    }
  }
  
  return waterways;
}

function pickEdgePoint(from: TileRect, to: TileRect): TilePoint {
  const fromCenterX = from.xTiles + from.widthTiles / 2;
  const fromCenterY = from.yTiles + from.heightTiles / 2;
  const toCenterX = to.xTiles + to.widthTiles / 2;
  const toCenterY = to.yTiles + to.heightTiles / 2;
  
  const dx = toCenterX - fromCenterX;
  const dy = toCenterY - fromCenterY;
  
  let x: number;
  let y: number;
  
  if (Math.abs(dx) > Math.abs(dy)) {
    x = dx > 0 ? from.xTiles + from.widthTiles - 1 : from.xTiles;
    y = from.yTiles + Math.floor(from.heightTiles / 2);
  } else {
    y = dy > 0 ? from.yTiles + from.heightTiles - 1 : from.yTiles;
    x = from.xTiles + Math.floor(from.widthTiles / 2);
  }
  
  return { xTiles: x, yTiles: y };
}

function generateStraightWaterway(start: TilePoint, end: TilePoint): TilePoint[] {
  const spine: TilePoint[] = [];
  const dx = end.xTiles - start.xTiles;
  const dy = end.yTiles - start.yTiles;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  
  for (let i = 0; i <= steps; i += 1) {
    const t = steps > 0 ? i / steps : 0;
    spine.push({
      xTiles: Math.round(start.xTiles + dx * t),
      yTiles: Math.round(start.yTiles + dy * t),
    });
  }
  
  return spine;
}

export function placeMainLake(
  grid: TileCellGrid,
  config: LayerOneMapConfig,
  rng: SeededRng,
): TileRect | null {
  const waterBodies = generateMediumWaterBodies(grid, config, rng);
  return waterBodies[0] ?? null;
}

export function carveWaterways(
  _grid: TileCellGrid,
  _mainLake: TileRect,
  _config: LayerOneMapConfig,
  _rng: SeededRng,
): Waterway[] {
  return [];
}

export function placeCrossings(
  waterways: readonly Waterway[],
  config: LayerOneMapConfig,
  rng: SeededRng,
): { bridges: TilePoint[]; icePoints: TilePoint[] } {
  const lakeConfig = config.lakes.hydrology ?? DEFAULT_HYDROLOGY_CONFIG;
  const bridges: TilePoint[] = [];
  const icePoints: TilePoint[] = [];
  
  for (const waterway of waterways) {
    for (let i = 0; i < waterway.spine.length; i += lakeConfig.crossingEveryTiles) {
      const point = waterway.spine[i];
      if (!point) continue;
      
      if (rng.chance(lakeConfig.bridgeRatio)) {
        bridges.push({ xTiles: point.xTiles, yTiles: point.yTiles });
      } else {
        icePoints.push({ xTiles: point.xTiles, yTiles: point.yTiles });
      }
    }
  }
  
  return { bridges, icePoints };
}

export function generateHydrology(
  grid: TileCellGrid,
  config: LayerOneMapConfig,
  rng: SeededRng,
): HydrologyResult {
  const waterBodies = generateMediumWaterBodies(grid, config, rng);
  const mainLake = waterBodies[0] ?? null;
  const waterways = connectWaterBodies(grid, waterBodies, rng);
  const { bridges, icePoints } = placeCrossings(waterways, config, rng);
  
  return { mainLake, waterways, bridges, icePoints };
}
