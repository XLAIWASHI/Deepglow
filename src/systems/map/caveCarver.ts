import type { LakeConfig, LayerOneMapConfig, TilePoint, TileRect } from './mapConfig';
import { SeededRng } from './seededRandom';

/**
 * 洞穴挖空的纯逻辑网格：不读取素材、不依赖 Phaser，输出可直接转成关卡 rows。
 * 固定腔室（补给区 / Boss 场）与随机洞穴（探索区）共用同一套格子写入接口。
 */

export const CELL_WALL = 0;
export const CELL_FLOOR = 1;
export const CELL_DEEP_WATER = 2;
export const CELL_SHALLOW_WATER = 3;
export type CellValue = typeof CELL_WALL | typeof CELL_FLOOR | typeof CELL_DEEP_WATER | typeof CELL_SHALLOW_WATER;

const NEIGHBOURS_4: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const NEIGHBOURS_8: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export interface CellCounts {
  wallTiles: number;
  floorTiles: number;
  deepWaterTiles: number;
  shallowWaterTiles: number;
  walkableTiles: number;
}

export class TileCellGrid {
  readonly widthTiles: number;
  readonly heightTiles: number;
  private readonly cells: Uint8Array;

  constructor(widthTiles: number, heightTiles: number, fill: CellValue = CELL_WALL) {
    this.widthTiles = widthTiles;
    this.heightTiles = heightTiles;
    this.cells = new Uint8Array(widthTiles * heightTiles).fill(fill);
  }

  inBounds(xTiles: number, yTiles: number): boolean {
    return xTiles >= 0 && yTiles >= 0 && xTiles < this.widthTiles && yTiles < this.heightTiles;
  }

  cellAt(xTiles: number, yTiles: number): CellValue {
    if (!this.inBounds(xTiles, yTiles)) return CELL_WALL;
    return (this.cells[yTiles * this.widthTiles + xTiles] ?? CELL_WALL) as CellValue;
  }

  setCell(xTiles: number, yTiles: number, value: CellValue): void {
    if (!this.inBounds(xTiles, yTiles)) return;
    this.cells[yTiles * this.widthTiles + xTiles] = value;
  }

  isWalkable(xTiles: number, yTiles: number): boolean {
    const cell = this.cellAt(xTiles, yTiles);
    return cell === CELL_FLOOR || cell === CELL_SHALLOW_WATER;
  }

  fillRect(rect: TileRect, value: CellValue): void {
    for (let y = rect.yTiles; y < rect.yTiles + rect.heightTiles; y += 1) {
      for (let x = rect.xTiles; x < rect.xTiles + rect.widthTiles; x += 1) {
        this.setCell(x, y, value);
      }
    }
  }

  counts(): CellCounts {
    let wall = 0;
    let floor = 0;
    let deep = 0;
    let shallow = 0;
    for (let index = 0; index < this.cells.length; index += 1) {
      const cell = this.cells[index] ?? CELL_WALL;
      if (cell === CELL_WALL) wall += 1;
      else if (cell === CELL_FLOOR) floor += 1;
      else if (cell === CELL_DEEP_WATER) deep += 1;
      else shallow += 1;
    }
    return {
      wallTiles: wall,
      floorTiles: floor,
      deepWaterTiles: deep,
      shallowWaterTiles: shallow,
      walkableTiles: floor + shallow,
    };
  }

  toRows(palette: { wall: string; floor: string; deepWater: string; shallowWater: string }): string[] {
    const rows: string[] = [];
    for (let y = 0; y < this.heightTiles; y += 1) {
      let row = '';
      for (let x = 0; x < this.widthTiles; x += 1) {
        const cell = this.cellAt(x, y);
        row +=
          cell === CELL_FLOOR
            ? palette.floor
            : cell === CELL_DEEP_WATER
              ? palette.deepWater
              : cell === CELL_SHALLOW_WATER
                ? palette.shallowWater
                : palette.wall;
      }
      rows.push(row);
    }
    return rows;
  }
}

/** 区域内部去掉一圈边墙后的可挖矩形。 */
export function interiorOf(rect: TileRect, insetTiles: number): TileRect {
  const width = Math.max(1, rect.widthTiles - insetTiles * 2);
  const height = Math.max(1, rect.heightTiles - insetTiles * 2);
  return {
    xTiles: rect.xTiles + insetTiles,
    yTiles: rect.yTiles + insetTiles,
    widthTiles: Math.min(width, rect.widthTiles),
    heightTiles: Math.min(height, rect.heightTiles),
  };
}

export function wallOffInterior(grid: TileCellGrid, rect: TileRect, insetTiles: number): void {
  for (let y = rect.yTiles; y < rect.yTiles + rect.heightTiles; y += 1) {
    for (let x = rect.xTiles; x < rect.xTiles + rect.widthTiles; x += 1) {
      const inInterior =
        x >= rect.xTiles + insetTiles &&
        x < rect.xTiles + rect.widthTiles - insetTiles &&
        y >= rect.yTiles + insetTiles &&
        y < rect.yTiles + rect.heightTiles - insetTiles;
      if (!inInterior) grid.setCell(x, y, CELL_WALL);
    }
  }
}

/** 补给区与 Boss 场：设计口径要求结构固定，因此整间按矩形敞开，不掺随机。 */
export function carveFixedChamber(grid: TileCellGrid, rect: TileRect, insetTiles: number): number {
  const interior = interiorOf(rect, insetTiles);
  grid.fillRect(interior, CELL_FLOOR);
  wallOffInterior(grid, rect, insetTiles);
  return interior.widthTiles * interior.heightTiles;
}

/**
 * 探索区：先按比例随机填充，做均匀 4-5 元胞自动机平滑，再把所有足够大的地板块
 * 用隧道并入「区域中心所在块」，小块回填为墙。
 * 结果是单一无洞隙的连通洞穴，且中心一定可达 —— 这是主路线一定连通的前提。
 */
export function carveOrganicCave(
  grid: TileCellGrid,
  rect: TileRect,
  config: LayerOneMapConfig,
  rng: SeededRng,
): { openTiles: number; interiorTiles: number } {
  const inset = config.regionInsetTiles;
  const interior = interiorOf(rect, inset);
  wallOffInterior(grid, rect, inset);

  for (let y = interior.yTiles; y < interior.yTiles + interior.heightTiles; y += 1) {
    for (let x = interior.xTiles; x < interior.xTiles + interior.widthTiles; x += 1) {
      grid.setCell(x, y, rng.next() < config.caveFloorRatio ? CELL_FLOOR : CELL_WALL);
    }
  }

  for (let step = 0; step < config.caveSmoothSteps; step += 1) {
    for (let y = interior.yTiles; y < interior.yTiles + interior.heightTiles; y += 1) {
      for (let x = interior.xTiles; x < interior.xTiles + interior.widthTiles; x += 1) {
        let wallNeighbours = 0;
        for (const [dx, dy] of NEIGHBOURS_8) {
          const nx = x + dx;
          const ny = y + dy;
          const inside =
            nx >= interior.xTiles &&
            nx < interior.xTiles + interior.widthTiles &&
            ny >= interior.yTiles &&
            ny < interior.yTiles + interior.heightTiles;
          if (!inside || grid.cellAt(nx, ny) === CELL_WALL) wallNeighbours += 1;
        }
        grid.setCell(x, y, wallNeighbours >= 5 ? CELL_WALL : CELL_FLOOR);
      }
    }
  }

  const center: TilePoint = {
    xTiles: interior.xTiles + Math.floor(interior.widthTiles / 2),
    yTiles: interior.yTiles + Math.floor(interior.heightTiles / 2),
  };
  forceOpenCross(grid, center);
  joinBlobsToCenter(grid, interior, config.minBlobTiles);
  keepComponentAt(grid, interior, center);
  wallOffInterior(grid, rect, inset);

  const openTiles = countOpenTiles(grid, interior);
  return { openTiles, interiorTiles: interior.widthTiles * interior.heightTiles };
}

/** 区域内壁里已经是地板的格数，用于区域开阔度门槛。 */
export function countOpenTiles(grid: TileCellGrid, rect: TileRect): number {
  let openTiles = 0;
  for (let y = rect.yTiles; y < rect.yTiles + rect.heightTiles; y += 1) {
    for (let x = rect.xTiles; x < rect.xTiles + rect.widthTiles; x += 1) {
      if (grid.cellAt(x, y) === CELL_FLOOR) openTiles += 1;
    }
  }
  return openTiles;
}

/**
 * 小于 minBlobTiles 的地板块回填为墙；其余块挑一个格子挖一条 L 形隧道并入中心块，
 * 保证区域内所有地板最终 4 连通，不会出现「看着有洞但走不进去」的死洞。
 */
export function joinBlobsToCenter(
  grid: TileCellGrid,
  bounds: TileRect,
  minBlobTiles: number,
): void {
  const size = bounds.widthTiles * bounds.heightTiles;
  const labels = new Int32Array(size).fill(-1);
  const sizes: number[] = [];
  const firstCells: TilePoint[] = [];
  let blob = 0;
  for (let y = bounds.yTiles; y < bounds.yTiles + bounds.heightTiles; y += 1) {
    for (let x = bounds.xTiles; x < bounds.xTiles + bounds.widthTiles; x += 1) {
      const self = (y - bounds.yTiles) * bounds.widthTiles + (x - bounds.xTiles);
      if (labels[self] !== -1 || grid.cellAt(x, y) !== CELL_FLOOR) continue;
      let count = 0;
      let nearestX = x;
      let nearestY = y;
      let nearestDistance = Number.POSITIVE_INFINITY;
      const queue: number[] = [self];
      labels[self] = blob;
      for (let head = 0; head < queue.length; head += 1) {
        const packed = queue[head] ?? 0;
        const cx = bounds.xTiles + (packed % bounds.widthTiles);
        const cy = bounds.yTiles + Math.floor(packed / bounds.widthTiles);
        count += 1;
        const distance = Math.abs(cx - centerOfBounds(bounds).xTiles) + Math.abs(cy - centerOfBounds(bounds).yTiles);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestX = cx;
          nearestY = cy;
        }
        for (const [dx, dy] of NEIGHBOURS_4) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (
            nx < bounds.xTiles ||
            nx >= bounds.xTiles + bounds.widthTiles ||
            ny < bounds.yTiles ||
            ny >= bounds.yTiles + bounds.heightTiles
          ) {
            continue;
          }
          const index = (ny - bounds.yTiles) * bounds.widthTiles + (nx - bounds.xTiles);
          if (labels[index] !== -1 || grid.cellAt(nx, ny) !== CELL_FLOOR) continue;
          labels[index] = blob;
          queue.push(index);
        }
      }
      sizes.push(count);
      firstCells.push({ xTiles: nearestX, yTiles: nearestY });
      blob += 1;
    }
  }

  const center = centerOfBounds(bounds);
  const centerLabel = labels[(center.yTiles - bounds.yTiles) * bounds.widthTiles + (center.xTiles - bounds.xTiles)];
  for (let index = 0; index < sizes.length; index += 1) {
    const sizeOfBlob = sizes[index] ?? 0;
    const cell = firstCells[index];
    if (!cell) continue;
    if (index === centerLabel || sizeOfBlob < minBlobTiles) {
      // 中心块保留；碎洞回填为墙。
      if (index !== centerLabel) fillBlobWithWall(grid, labels, bounds, index);
      continue;
    }
    carveTunnel(grid, bounds, cell, center);
  }
}

function fillBlobWithWall(grid: TileCellGrid, labels: Int32Array, bounds: TileRect, label: number): void {
  for (let y = bounds.yTiles; y < bounds.yTiles + bounds.heightTiles; y += 1) {
    for (let x = bounds.xTiles; x < bounds.xTiles + bounds.widthTiles; x += 1) {
      const index = (y - bounds.yTiles) * bounds.widthTiles + (x - bounds.xTiles);
      if (labels[index] === label) grid.setCell(x, y, CELL_WALL);
    }
  }
}

/** 1 格宽 L 形隧道，端点必须已经是地板，因此隧道天然把两端块连起来。 */
function carveTunnel(grid: TileCellGrid, bounds: TileRect, from: TilePoint, to: TilePoint): void {
  const stepX = Math.sign(to.xTiles - from.xTiles);
  let x = from.xTiles;
  while (x !== to.xTiles) {
    carveClamped(grid, bounds, x, from.yTiles);
    x += stepX;
  }
  const stepY = Math.sign(to.yTiles - from.yTiles);
  let y = from.yTiles;
  while (y !== to.yTiles) {
    carveClamped(grid, bounds, to.xTiles, y);
    y += stepY;
  }
  carveClamped(grid, bounds, to.xTiles, to.yTiles);
}

function carveClamped(grid: TileCellGrid, bounds: TileRect, xTiles: number, yTiles: number): void {
  const x = Math.min(bounds.xTiles + bounds.widthTiles - 1, Math.max(bounds.xTiles, xTiles));
  const y = Math.min(bounds.yTiles + bounds.heightTiles - 1, Math.max(bounds.yTiles, yTiles));
  grid.setCell(x, y, CELL_FLOOR);
}

function centerOfBounds(bounds: TileRect): TilePoint {
  return {
    xTiles: bounds.xTiles + Math.floor(bounds.widthTiles / 2),
    yTiles: bounds.yTiles + Math.floor(bounds.heightTiles / 2),
  };
}

export function forceOpenCross(grid: TileCellGrid, center: TilePoint): void {
  grid.setCell(center.xTiles, center.yTiles, CELL_FLOOR);
  for (const [dx, dy] of NEIGHBOURS_4) {
    grid.setCell(center.xTiles + dx, center.yTiles + dy, CELL_FLOOR);
  }
}

/** 只保留 start 所在的 4 连通地板块，其余地板回填为墙，消除孤立小岛。 */
export function keepComponentAt(grid: TileCellGrid, bounds: TileRect, start: TilePoint): void {
  const keep = new Uint8Array(bounds.widthTiles * bounds.heightTiles);
  const queue: number[] = [start.yTiles * grid.widthTiles + start.xTiles];
  keep[(start.yTiles - bounds.yTiles) * bounds.widthTiles + (start.xTiles - bounds.xTiles)] = 1;
  for (let head = 0; head < queue.length; head += 1) {
    const packed = queue[head] ?? 0;
    const x = packed % grid.widthTiles;
    const y = Math.floor(packed / grid.widthTiles);
    for (const [dx, dy] of NEIGHBOURS_4) {
      const nx = x + dx;
      const ny = y + dy;
      if (
        nx < bounds.xTiles ||
        nx >= bounds.xTiles + bounds.widthTiles ||
        ny < bounds.yTiles ||
        ny >= bounds.yTiles + bounds.heightTiles
      ) {
        continue;
      }
      const index = (ny - bounds.yTiles) * bounds.widthTiles + (nx - bounds.xTiles);
      if (keep[index] === 1) continue;
      if (grid.cellAt(nx, ny) !== CELL_FLOOR) continue;
      keep[index] = 1;
      queue.push(ny * grid.widthTiles + nx);
    }
  }
  for (let y = bounds.yTiles; y < bounds.yTiles + bounds.heightTiles; y += 1) {
    for (let x = bounds.xTiles; x < bounds.xTiles + bounds.widthTiles; x += 1) {
      const index = (y - bounds.yTiles) * bounds.widthTiles + (x - bounds.xTiles);
      if (grid.cellAt(x, y) === CELL_FLOOR && keep[index] !== 1) grid.setCell(x, y, CELL_WALL);
    }
  }
}

/**
 * 等宽直角折线小路：先横后竖，按 widthTiles 加厚，因此走廊自身 4 连通，且一定把两端中心接起来。
 * 走廊在湖泊之后开挖，所以深水永远不会切断主路线；`marginTiles` 是四周必须保留的实心边，
 * 端点贴着边界时也不会把边界挖穿。
 * Step C 之后正式路径改用 `pathWalker.carveNaturalRoute`（弯曲 + 变宽），本函数只服务
 * 「与种子无关、必须出得来」的确定性回退布局。
 */
export function carveMainRoute(
  grid: TileCellGrid,
  from: TilePoint,
  to: TilePoint,
  widthTiles: number,
  marginTiles = 1,
): void {
  const width = Math.max(1, widthTiles);
  const margin = Math.max(1, marginTiles);
  carveCorridorSegment(grid, from, { xTiles: to.xTiles, yTiles: from.yTiles }, width, margin);
  carveCorridorSegment(grid, { xTiles: to.xTiles, yTiles: from.yTiles }, to, width, margin);
}

function carveCorridorSegment(
  grid: TileCellGrid,
  from: TilePoint,
  to: TilePoint,
  widthTiles: number,
  marginTiles: number,
): void {
  const stepX = Math.sign(to.xTiles - from.xTiles);
  const stepY = Math.sign(to.yTiles - from.yTiles);
  let x = from.xTiles;
  let y = from.yTiles;
  for (;;) {
    carveBlock(grid, x, y, widthTiles, marginTiles);
    if (x === to.xTiles && y === to.yTiles) return;
    if (x !== to.xTiles) x += stepX;
    else if (y !== to.yTiles) y += stepY;
  }
}

function carveBlock(grid: TileCellGrid, xTiles: number, yTiles: number, widthTiles: number, marginTiles: number): void {
  for (let dy = 0; dy < widthTiles; dy += 1) {
    for (let dx = 0; dx < widthTiles; dx += 1) {
      const x = xTiles + dx;
      const y = yTiles + dy;
      if (
        x < marginTiles ||
        y < marginTiles ||
        x >= grid.widthTiles - marginTiles ||
        y >= grid.heightTiles - marginTiles
      ) {
        continue;
      }
      grid.setCell(x, y, CELL_FLOOR);
    }
  }
}

/**
 * 重新封死地图四周的实心边。节点包围盒按半径外扩，可以一路压到边界，
 * 腔体生长与边带擦除因此会把 `marginTiles` 那一圈挖穿；不补回来最外圈会出现可行走格，
 * 相机与墙面派生都会看到「洞穴贴在地图边缘外」的缺口。
 */
export function sealBorder(grid: TileCellGrid, marginTiles: number): void {
  const margin = Math.max(0, Math.min(marginTiles, Math.floor(Math.min(grid.widthTiles, grid.heightTiles) / 2)));
  for (let x = 0; x < grid.widthTiles; x += 1) {
    for (let ring = 0; ring < margin; ring += 1) {
      grid.setCell(x, ring, CELL_WALL);
      grid.setCell(x, grid.heightTiles - 1 - ring, CELL_WALL);
    }
  }
  for (let y = margin; y < grid.heightTiles - margin; y += 1) {
    for (let ring = 0; ring < margin; ring += 1) {
      grid.setCell(ring, y, CELL_WALL);
      grid.setCell(grid.widthTiles - 1 - ring, y, CELL_WALL);
    }
  }
}

/**
 * 探索区深水湖：湖体 + 一圈岸线必须全部是地板，才允许填成深水。
 * 主路线小路在湖之后开挖，小路会把挡路的深水填成地板，因此深水永远不会切断主路线。
 */
export function placeLake(
  grid: TileCellGrid,
  regionInterior: TileRect,
  rng: SeededRng,
  lake: LakeConfig,
): boolean {
  const coreWidth = rng.rangeInclusive(lake.minWidthTiles, lake.maxWidthTiles);
  const coreHeight = rng.rangeInclusive(lake.minHeightTiles, lake.maxHeightTiles);
  const spanX = regionInterior.widthTiles - (coreWidth + 2) + 1;
  const spanY = regionInterior.heightTiles - (coreHeight + 2) + 1;
  if (spanX <= 0 || spanY <= 0) return false;

  for (let attempt = 0; attempt < 24; attempt += 1) {
    const offsetX = rng.intBelow(spanX);
    const offsetY = rng.intBelow(spanY);
    const core: TileRect = {
      xTiles: regionInterior.xTiles + offsetX,
      yTiles: regionInterior.yTiles + offsetY,
      widthTiles: coreWidth,
      heightTiles: coreHeight,
    };
    if (coreIsShoreSafe(grid, core)) {
      grid.fillRect(core, CELL_DEEP_WATER);
      return true;
    }
  }
  return false;
}

function coreIsShoreSafe(grid: TileCellGrid, core: TileRect): boolean {
  for (let y = core.yTiles - 1; y <= core.yTiles + core.heightTiles; y += 1) {
    for (let x = core.xTiles - 1; x <= core.xTiles + core.widthTiles; x += 1) {
      const insideCore =
        x >= core.xTiles && x < core.xTiles + core.widthTiles && y >= core.yTiles && y < core.yTiles + core.heightTiles;
      if (insideCore) {
        if (grid.cellAt(x, y) !== CELL_FLOOR) return false;
        continue;
      }
      const cell = grid.cellAt(x, y);
      if (cell !== CELL_FLOOR && cell !== CELL_WALL) return false;
    }
  }
  return true;
}

/** 装饰性浅滩：只把地板换成可走的浅滩，连通性中性。 */
export function sprinkleShallowWater(grid: TileCellGrid, rng: SeededRng, count: number): void {
  let placed = 0;
  let guard = 0;
  while (placed < count && guard < count * 40) {
    guard += 1;
    const x = rng.intBelow(grid.widthTiles);
    const y = rng.intBelow(grid.heightTiles);
    if (grid.cellAt(x, y) !== CELL_FLOOR) continue;
    const neighbours = NEIGHBOURS_4.filter(
      ([dx, dy]) => grid.cellAt(x + dx, y + dy) === CELL_FLOOR || grid.cellAt(x + dx, y + dy) === CELL_SHALLOW_WATER,
    ).length;
    if (neighbours < 2) continue;
    grid.setCell(x, y, CELL_SHALLOW_WATER);
    placed += 1;
  }
}

/**
 * 单格通道加宽：扫描全图，把只有 1-2 个地板邻居的窄通道加宽到至少 2 格。
 * 算法：对每个地板格，如果它的 4 邻域地板数 ≤ 2，则尝试把相邻的墙格转成地板。
 * 优先级：选择能连接到更多地板的墙格，避免产生新的孤立通道。
 */
export function widenNarrowPassages(grid: TileCellGrid, marginTiles: number): void {
  const toWiden: Array<{ x: number; y: number }> = [];
  
  // 第一遍：找出所有需要加宽的窄通道格
  for (let y = marginTiles; y < grid.heightTiles - marginTiles; y += 1) {
    for (let x = marginTiles; x < grid.widthTiles - marginTiles; x += 1) {
      if (grid.cellAt(x, y) !== CELL_FLOOR) continue;
      
      const floorNeighbors = NEIGHBOURS_4.filter(([dx, dy]) => {
        const nx = x + dx;
        const ny = y + dy;
        return grid.cellAt(nx, ny) === CELL_FLOOR;
      }).length;
      
      // 只有 1-2 个地板邻居 = 窄通道或死路末端
      if (floorNeighbors <= 2) {
        toWiden.push({ x, y });
      }
    }
  }
  
  // 第二遍：对每个窄通道格，尝试加宽
  for (const { x, y } of toWiden) {
    // 找出相邻的墙格
    const wallNeighbors: Array<{ x: number; y: number; floorScore: number }> = [];
    
    for (const [dx, dy] of NEIGHBOURS_4) {
      const nx = x + dx;
      const ny = y + dy;
      
      if (nx < marginTiles || nx >= grid.widthTiles - marginTiles) continue;
      if (ny < marginTiles || ny >= grid.heightTiles - marginTiles) continue;
      
      if (grid.cellAt(nx, ny) !== CELL_WALL) continue;
      
      // 计算这个墙格转成地板后能连接到多少现有地板
      let floorScore = 0;
      for (const [ddx, ddy] of NEIGHBOURS_4) {
        const nnx = nx + ddx;
        const nny = ny + ddy;
        if (grid.cellAt(nnx, nny) === CELL_FLOOR) {
          floorScore += 1;
        }
      }
      
      wallNeighbors.push({ x: nx, y: ny, floorScore });
    }
    
    // 选择能连接到最多地板的墙格（优先加宽到已有区域，避免产生新的孤立通道）
    wallNeighbors.sort((a, b) => b.floorScore - a.floorScore);
    
    // 至少加宽一格，如果有多个选择且都连接到地板，可以加宽更多
    const widenCount = Math.min(wallNeighbors.length, Math.max(1, wallNeighbors.filter(w => w.floorScore >= 2).length));
    
    for (let i = 0; i < widenCount; i += 1) {
      const wall = wallNeighbors[i];
      if (!wall) break;
      grid.setCell(wall.x, wall.y, CELL_FLOOR);
    }
  }
}
