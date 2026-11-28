import type { LayerOneMapConfig, SeaConfig, TilePoint, TileRect } from './mapConfig';
import { CELL_DEEP_WATER, CELL_SHALLOW_WATER, CELL_WALL, type TileCellGrid } from './caveCarver';
import type { SeededRng } from './seededRandom';
import { sampleFbm } from './terrainNoise';

/**
 * 地下海（用户 2026-11-28 09:51 批准）：每张图按 seed 选一条边，沿边一条海带，一直延伸到地图边。
 * 纯逻辑、确定性（只用注入的 rng 与噪声）。规则：
 * - 海带深度：左右边 `depthTilesLeftRight`、上下边 `depthTilesTopBottom`，海岸线 = 深度 ± 低频噪声（不是直线）；
 * - 海带在节点放置**之前**预留：节点只在去掉海带（深度＋噪声幅度＋1）后的区域里放（见 `nodeAreaForSea`）；
 * - 少量离岸礁石（墙）贴近海岸放，礁石外侧也有完整浅水环；
 * - 仍遵守「深水必须在浅水里面」：海岸 ≥ `minShallowRingTiles` 格浅水，再往外才是深海；越界按「海还在继续」处理，
 *   所以深海一直铺到地图边；
 * - 出生/节点腔/支路末端等保护点不进海带；可达校验由 deepWater.ensureReachableAroundDeepWater 统一做。
 */

export type SeaSide = 'top' | 'bottom' | 'left' | 'right';
export const SEA_SIDES: readonly SeaSide[] = ['top', 'bottom', 'left', 'right'];

export interface SeaBand {
  readonly side: SeaSide;
  /** 海岸线基准深度（格，从地图边算起）。 */
  readonly depthTiles: number;
  /** 海岸线噪声种子。 */
  readonly noiseSeed: number;
  /** 节点放置要让出的厚度（基准深度＋噪声幅度＋1＋nodeClearanceTiles）。 */
  readonly reserveTiles: number;
}

export interface SeaResult {
  readonly side: SeaSide;
  readonly depthTiles: number;
  /** 海带格数（实际写成海水的格）。 */
  readonly zoneTiles: number;
  /** 海带里最终的深海格数。 */
  readonly deepTiles: number;
  /** 礁石块数。 */
  readonly reefs: number;
  /** 从节点挖到海岸的通道数。 */
  readonly accessRoutes: number;
}

/** 选边与深度；`rng` 应是只给地下海用的派生随机流（不打乱主流程的随机序列）。 */
export function pickSeaBand(config: LayerOneMapConfig, rng: SeededRng): SeaBand | null {
  const sea = config.lakes.hydrology.sea;
  if (!sea.enabled) return null;
  const side = SEA_SIDES[rng.intBelow(SEA_SIDES.length)] ?? 'left';
  const range = side === 'left' || side === 'right' ? sea.depthTilesLeftRight : sea.depthTilesTopBottom;
  const depthTiles = rng.rangeInclusive(range[0], range[1]);
  const clearance = side === 'left' || side === 'right' ? sea.nodeClearanceTiles : sea.nodeClearanceTilesTopBottom;
  return { side, depthTiles, noiseSeed: rng.nextUint32(), reserveTiles: depthTiles + sea.coastAmplitudeTiles + 1 + clearance };
}

/** 节点放置用的「缩小后的地图」：去掉海带那一侧 reserveTiles 厚度；offset 把放好的节点平移回原图坐标。 */
export function nodeAreaForSea(config: LayerOneMapConfig, band: SeaBand): { config: LayerOneMapConfig; offset: TilePoint } {
  const horizontal = band.side === 'left' || band.side === 'right';
  return {
    config: {
      ...config,
      widthTiles: horizontal ? config.widthTiles - band.reserveTiles : config.widthTiles,
      heightTiles: horizontal ? config.heightTiles : config.heightTiles - band.reserveTiles,
    },
    offset: {
      xTiles: band.side === 'left' ? band.reserveTiles : 0,
      yTiles: band.side === 'top' ? band.reserveTiles : 0,
    },
  };
}

/** 沿边位置（左右边＝y，上下边＝x）。 */
function alongOf(side: SeaSide, x: number, y: number): number {
  return side === 'left' || side === 'right' ? y : x;
}

/** 离该边的距离（0＝最外一行/列）。 */
export function edgeDistanceOf(side: SeaSide, grid: { widthTiles: number; heightTiles: number }, x: number, y: number): number {
  switch (side) {
    case 'left': return x;
    case 'right': return grid.widthTiles - 1 - x;
    case 'top': return y;
    default: return grid.heightTiles - 1 - y;
  }
}

/** 沿边位置 → 海岸线深度（格）：基准 ± 低频噪声，限幅在 ±coastAmplitudeTiles。 */
export function coastDepthAt(band: SeaBand, sea: SeaConfig, along: number): number {
  const noise = sampleFbm(along, 0, sea.coastNoiseScale, band.noiseSeed, 3, 0.5) - 0.5;
  // fbm 的值大多落在 0.5±0.15，放大 5 倍后再限幅，海岸线才看得出弯曲。
  const offset = Math.max(-sea.coastAmplitudeTiles, Math.min(sea.coastAmplitudeTiles, Math.round(noise * 5 * sea.coastAmplitudeTiles)));
  return band.depthTiles + offset;
}

/** 海带掩码：离边距离 < 该处海岸线深度的格。 */
export function seaZoneMask(grid: TileCellGrid, band: SeaBand, sea: SeaConfig): Uint8Array {
  const mask = new Uint8Array(grid.widthTiles * grid.heightTiles);
  for (let y = 0; y < grid.heightTiles; y += 1) {
    for (let x = 0; x < grid.widthTiles; x += 1) {
      if (edgeDistanceOf(band.side, grid, x, y) < coastDepthAt(band, sea, alongOf(band.side, x, y))) mask[y * grid.widthTiles + x] = 1;
    }
  }
  return mask;
}

/** 沿边方向 + 离边距离 → 网格坐标。 */
function cellAt(side: SeaSide, grid: { widthTiles: number; heightTiles: number }, along: number, edgeDistance: number): TilePoint {
  switch (side) {
    case 'left': return { xTiles: edgeDistance, yTiles: along };
    case 'right': return { xTiles: grid.widthTiles - 1 - edgeDistance, yTiles: along };
    case 'top': return { xTiles: along, yTiles: edgeDistance };
    default: return { xTiles: along, yTiles: grid.heightTiles - 1 - edgeDistance };
  }
}

export interface SeaCarveResult {
  readonly zone: Uint8Array;
  readonly zoneTiles: number;
  readonly reefs: number;
  /** 建议从这些节点中心挖通道到海岸（终点是海岸第一格海水）；每段连通的海岸至少一条。 */
  readonly accessTargets: readonly { readonly from: TilePoint; readonly to: TilePoint }[];
}

type GuardZone = { readonly point: TilePoint; readonly radiusTiles: number };

/**
 * 沿边每个位置的实际海岸深度：噪声海岸线，遇到保护区（节点腔/支路末端）就让开——海岸线绕着保护区退后，
 * 形成伸进海里的岬角，而不是在海里挖洞。
 */
export function guardedCoastDepths(
  grid: { widthTiles: number; heightTiles: number },
  band: SeaBand,
  sea: SeaConfig,
  zones: readonly GuardZone[],
): Int32Array {
  const length = band.side === 'left' || band.side === 'right' ? grid.heightTiles : grid.widthTiles;
  const depths = new Int32Array(length);
  for (let along = 0; along < length; along += 1) {
    let depth = coastDepthAt(band, sea, along);
    for (const zone of zones) {
      const zoneAlong = alongOf(band.side, zone.point.xTiles, zone.point.yTiles);
      if (Math.abs(zoneAlong - along) > zone.radiusTiles + sea.headlandShoulderTiles) continue;
      const nearest = edgeDistanceOf(band.side, grid, zone.point.xTiles, zone.point.yTiles) - zone.radiusTiles - sea.headlandShoulderTiles;
      depth = Math.min(depth, nearest);
    }
    depths[along] = Math.max(0, depth);
  }
  return depths;
}

/**
 * 把海带写成浅水，再放少量贴岸礁石（墙）。深海在湖内回填之后由 `placeSeaDeep` 统一放。
 * 海岸是一条连续的浅水带，必须连进洞穴网络：每段连通的海岸至少挖一条从最近节点到岸边的通道，
 * 总数不少于 `accessRoutes`（不做跨海路线）。
 */
export function carveUndergroundSea(
  grid: TileCellGrid,
  config: LayerOneMapConfig,
  band: SeaBand,
  zones: readonly GuardZone[],
  nodeCenters: readonly TilePoint[],
  rng: SeededRng,
): SeaCarveResult {
  const sea = config.lakes.hydrology.sea;
  const width = grid.widthTiles;
  const depths = guardedCoastDepths(grid, band, sea, zones);
  const zone = new Uint8Array(width * grid.heightTiles);
  let zoneTiles = 0;
  for (let y = 0; y < grid.heightTiles; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (edgeDistanceOf(band.side, grid, x, y) >= (depths[alongOf(band.side, x, y)] ?? 0)) continue;
      zone[y * width + x] = 1;
      grid.setCell(x, y, CELL_SHALLOW_WATER);
      zoneTiles += 1;
    }
  }

  // 贴岸礁石：礁石内侧离海岸正好一圈浅水环，所以礁石周围的浅水和海岸浅水连成一片（可达、不需要冰）。
  const ring = config.lakes.hydrology.deepWater.minShallowRingTiles;
  const length = depths.length;
  const reefCount = rng.rangeInclusive(sea.reefCount[0], sea.reefCount[1]);
  let reefs = 0;
  const pad = config.marginTiles + sea.reefEndPaddingTiles;
  for (let index = 0; index < reefCount && length - pad * 2 > 0; index += 1) {
    const along = rng.rangeInclusive(pad, length - pad - 1);
    const radius = rng.rangeInclusive(sea.reefRadiusTiles[0], sea.reefRadiusTiles[1]);
    const coast = depths[along] ?? 0;
    const centerDepth = coast - 1 - ring - radius;
    if (centerDepth - radius < ring + 1) continue;
    let placed = false;
    for (let da = -radius; da <= radius; da += 1) {
      for (let dd = -radius; dd <= radius; dd += 1) {
        if (da * da + dd * dd > radius * radius + radius) continue;
        const point = cellAt(band.side, grid, along + da, centerDepth + dd);
        const index2 = point.yTiles * width + point.xTiles;
        if (!grid.inBounds(point.xTiles, point.yTiles) || !zone[index2]) continue;
        grid.setCell(point.xTiles, point.yTiles, CELL_WALL);
        zone[index2] = 0;
        zoneTiles -= 1;
        placed = true;
      }
    }
    if (placed) reefs += 1;
  }

  // 海岸分段：沿边连续、深度 ≥1 的一段算一段（保护区把海岸线压到 0 的地方会断开）。
  const segments: Array<{ start: number; end: number }> = [];
  for (let along = 0; along < length; along += 1) {
    if ((depths[along] ?? 0) <= 0) continue;
    const last = segments[segments.length - 1];
    if (last && last.end === along - 1) last.end = along;
    else segments.push({ start: along, end: along });
  }
  const targetsFor = (along: number): { from: TilePoint; to: TilePoint } | null => {
    const to = cellAt(band.side, grid, along, Math.max(0, (depths[along] ?? 1) - 1));
    let best: TilePoint | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const center of nodeCenters) {
      const distance = Math.abs(center.xTiles - to.xTiles) + Math.abs(center.yTiles - to.yTiles);
      if (distance < bestDistance) { bestDistance = distance; best = center; }
    }
    return best ? { from: best, to } : null;
  };
  const accessTargets: { from: TilePoint; to: TilePoint }[] = [];
  const used: number[] = [];
  // 每段一条（取段中点）；再给最长的一段按间距补到 accessRoutes 条。
  for (const segment of segments) {
    const along = Math.floor((segment.start + segment.end) / 2);
    const target = targetsFor(along);
    if (target) { accessTargets.push(target); used.push(along); }
  }
  const longest = [...segments].sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
  if (longest) {
    const span = longest.end - longest.start;
    for (let k = 1; accessTargets.length < sea.accessRoutes && k <= 8; k += 1) {
      for (const fraction of [0.25, 0.75, 0.125, 0.875, 0.375, 0.625]) {
        if (accessTargets.length >= sea.accessRoutes) break;
        const along = longest.start + Math.round(span * fraction);
        if (used.some((other) => Math.abs(other - along) < sea.accessRouteSpacingTiles / k)) continue;
        const target = targetsFor(along);
        if (target) { accessTargets.push(target); used.push(along); }
      }
    }
  }
  return { zone, zoneTiles, reefs, accessTargets };
}

/**
 * 海带里放深海：海水格里与最近非水格隔着 ≥ 环宽 格水的变深海；**越界当作海水**（海一直延伸出地图），
 * 再做最小块开运算。不处理可达（调用方随后统一做 ensureReachableAroundDeepWater）。返回深海格数。
 */
export function placeSeaDeep(grid: TileCellGrid, zone: Uint8Array, ringTiles: number, blockTiles: number): number {
  const width = grid.widthTiles;
  const height = grid.heightTiles;
  const isWater = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= width || y >= height) return true;
    const cell = grid.cellAt(x, y);
    return cell === CELL_SHALLOW_WATER || cell === CELL_DEEP_WATER;
  };
  // 切比雪夫离「非水」距离（越界＝水）：两遍扫描。
  const big = width + height + 2;
  const dist = new Int32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      if (!isWater(x, y)) { dist[index] = 0; continue; }
      let best = big;
      if (x > 0) best = Math.min(best, (dist[index - 1] ?? 0) + 1);
      if (y > 0) {
        best = Math.min(best, (dist[index - width] ?? 0) + 1);
        if (x > 0) best = Math.min(best, (dist[index - width - 1] ?? 0) + 1);
        if (x < width - 1) best = Math.min(best, (dist[index - width + 1] ?? 0) + 1);
      }
      dist[index] = best;
    }
  }
  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = width - 1; x >= 0; x -= 1) {
      const index = y * width + x;
      let best = dist[index] ?? 0;
      if (best === 0) continue;
      if (x < width - 1) best = Math.min(best, (dist[index + 1] ?? 0) + 1);
      if (y < height - 1) {
        best = Math.min(best, (dist[index + width] ?? 0) + 1);
        if (x < width - 1) best = Math.min(best, (dist[index + width + 1] ?? 0) + 1);
        if (x > 0) best = Math.min(best, (dist[index + width - 1] ?? 0) + 1);
      }
      dist[index] = best;
    }
  }
  const candidate = new Uint8Array(width * height);
  for (let index = 0; index < candidate.length; index += 1) {
    if (zone[index] && (dist[index] ?? 0) >= ringTiles + 1) candidate[index] = 1;
  }
  // 开运算（越界不算候选，但海带贴边处方块照样放得下，因为海带本身贴着地图边）。
  const kept = new Uint8Array(width * height);
  for (let y = 0; y + blockTiles <= height; y += 1) {
    for (let x = 0; x + blockTiles <= width; x += 1) {
      let full = true;
      for (let dy = 0; dy < blockTiles && full; dy += 1) for (let dx = 0; dx < blockTiles && full; dx += 1) full = candidate[(y + dy) * width + x + dx] === 1;
      if (!full) continue;
      for (let dy = 0; dy < blockTiles; dy += 1) for (let dx = 0; dx < blockTiles; dx += 1) kept[(y + dy) * width + x + dx] = 1;
    }
  }
  let deep = 0;
  for (let index = 0; index < kept.length; index += 1) {
    if (!kept[index]) continue;
    const x = index % width;
    const y = (index - x) / width;
    if (grid.cellAt(x, y) !== CELL_SHALLOW_WATER) continue;
    grid.setCell(x, y, CELL_DEEP_WATER);
    deep += 1;
  }
  return deep;
}

/** 海带覆盖的矩形（统计/测试用）：沿边整条、厚度＝基准深度＋噪声幅度。 */
export function seaBandRect(grid: { widthTiles: number; heightTiles: number }, band: SeaBand, sea: SeaConfig): TileRect {
  const thick = band.depthTiles + sea.coastAmplitudeTiles;
  switch (band.side) {
    case 'left': return { xTiles: 0, yTiles: 0, widthTiles: thick, heightTiles: grid.heightTiles };
    case 'right': return { xTiles: grid.widthTiles - thick, yTiles: 0, widthTiles: thick, heightTiles: grid.heightTiles };
    case 'top': return { xTiles: 0, yTiles: 0, widthTiles: grid.widthTiles, heightTiles: thick };
    default: return { xTiles: 0, yTiles: grid.heightTiles - thick, widthTiles: grid.widthTiles, heightTiles: thick };
  }
}
