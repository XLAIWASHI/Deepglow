import type {
  EncounterDefinition,
  LevelDefinition,
  ObjectPlacement,
  TilePoint as LevelTilePoint,
} from '../../types/level';
import type { RegionKind, TilePoint, TileRect } from './mapConfig';
import {
  FIRST_LAYER_MAP_CONFIG,
  layerOneRectFor,
  rectCenter,
  validateLayerOneMapConfig,
  type LayerOneMapConfig,
} from './mapConfig';
import {
  CELL_FLOOR,
  CELL_WALL,
  TileCellGrid,
  carveFixedChamber,
  carveMainRoute,
  carveOrganicCave,
  countOpenTiles,
  forceOpenCross,
  interiorOf,
  joinBlobsToCenter,
  keepComponentAt,
  placeLake,
  sprinkleShallowWater,
  wallOffInterior,
} from './caveCarver';
import { carveGrownCaves, eraseWallBand, regionCaveBudgetFor, type PlacedCave } from './growthCarver';
import { reachableMask, validateConnectivity } from './connectivity';
import { SeededRng, mixSeeds } from './seededRandom';

/**
 * 第一层地图生成编排：固定主路线拓扑（区域模板 + 小路）+ 区域内随机挖空。
 * 每次尝试都做区域开阔度门槛与 4 邻域连通性检查，全部失败回退到与本局种子无关的固定布局。
 * 尺寸、区域、通路、湖泊、敌人、装饰与资源数量全部来自配置，函数体内不出现地图尺寸字面量。
 */

/**
 * 探索区挖空策略：
 * - cellular：CA 平滑（模块 2 的口径），只用于确定性的回退布局，保证「一定有一张能玩的图」。
 * - growth：腔体竞争生长（2b），产出大小不一、轮廓不规则的洞穴，是正式生成路径。
 */
export type ExploreCarveStrategy = 'cellular' | 'growth';

export const LAYER_ONE_TERRAIN_PALETTE = {
  wall: '#',
  floor: '.',
  deepWater: '~',
  shallowWater: '=',
} as const;

/** 回退布局使用的常量种子：不随本局种子变化，保证「验证过的固定布局」始终是同一张图。 */
export const LAYER_ONE_FALLBACK_SEED = 0;

const DECOR_OBJECT_IDS = ['glow_mushroom', 'crystal_cluster', 'ancient_rubble', 'bone_pile', 'metal_scrap'] as const;
const SUPPLY_REWARD_ID = 'supply_exchange_generic';
const ENEMY_PICK_SALT = 7919;
const DECOR_PICK_SALT = 104729;
const RESOURCE_PICK_SALT = 31337;

export interface LayerOneRegionResult {
  readonly id: string;
  readonly kind: RegionKind;
  readonly rect: TileRect;
  readonly center: TilePoint;
  readonly terminal: TilePoint | null;
}

export interface LayerOneMapResult {
  readonly level: LevelDefinition;
  readonly config: LayerOneMapConfig;
  readonly seed: number;
  readonly usedFallback: boolean;
  readonly attempts: number;
  readonly spawn: TilePoint;
  readonly bossGate: TilePoint;
  readonly supplyChest: TilePoint;
  readonly healPoint: TilePoint;
  readonly regions: readonly LayerOneRegionResult[];
  readonly terminals: readonly TilePoint[];
  readonly encounters: readonly EncounterDefinition[];
  readonly resourcePoints: readonly TilePoint[];
  /** 探索区里生长出的腔体（含包围盒与贴到的边带），供校验器统计与自然地貌消费。 */
  readonly caves: readonly PlacedCave[];
  readonly failures: readonly string[];
  readonly reachableTiles: number;
  readonly counts: ReturnType<TileCellGrid['counts']>;
}

interface Candidate {
  readonly grid: TileCellGrid;
  readonly regions: LayerOneRegionResult[];
  readonly caves: PlacedCave[];
  readonly spawn: TilePoint;
  readonly bossGate: TilePoint;
  readonly supplyChest: TilePoint;
  readonly healPoint: TilePoint;
  readonly terminals: readonly TilePoint[];
  readonly failures: string[];
  readonly reachableTiles: number;
  readonly mask: Uint8Array;
  readonly usedFallback: boolean;
}

export function generateLayerOneMap(
  config: LayerOneMapConfig = FIRST_LAYER_MAP_CONFIG,
  seed: number = config.defaultSeed,
  options?: { maxAttempts?: number },
): LayerOneMapResult {
  validateLayerOneMapConfig(config);
  const maxAttempts = options?.maxAttempts ?? config.maxAttempts;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidate = buildCandidate(config, mixSeeds(seed, attempt + 1), false, 'growth');
    if (candidate.failures.length === 0) return finalize(config, seed, candidate, attempt + 1);
  }

  // 回退布局走 CA + 直廊：口径与模块 2 相同，是已经验证过能玩的那一张图。
  const fallback = buildCandidate(config, LAYER_ONE_FALLBACK_SEED, true, 'cellular');
  if (fallback.failures.length > 0) {
    throw new Error(`第一层固定回退布局未通过校验：${fallback.failures.join('；')}`);
  }
  return finalize(config, seed, fallback, maxAttempts);
}

/**
 * 探索区挖空：growth 走腔体竞争生长（轮廓不规则、大小不一），cellular 走 CA 平滑。
 * 两条路径共用同一套收尾（补中心十字 → 碎洞并入中心 → 只留中心连通块 → 回写区域边墙），
 * 因此区域中心一定是地板，主路线端点与终端点位不会因为形状不同而落空。
 */
function carveExploreRegion(
  grid: TileCellGrid,
  rect: TileRect,
  config: LayerOneMapConfig,
  rng: SeededRng,
  strategy: ExploreCarveStrategy,
): { openTiles: number; interiorTiles: number; caves: PlacedCave[] } {
  if (strategy === 'cellular') {
    const carved = carveOrganicCave(grid, rect, config, rng);
    return { ...carved, caves: [] };
  }

  const inset = config.regionInsetTiles;
  const interior = interiorOf(rect, inset);
  wallOffInterior(grid, rect, inset);
  const caves = carveGrownCaves(grid, interior, regionCaveBudgetFor(rect, config), config, rng);
  for (const cave of caves) {
    forceOpenCross(grid, cave.center);
    for (const side of cave.wallSides) eraseWallBand(grid, rect, side, inset);
  }

  const center = rectCenter(interior);
  forceOpenCross(grid, center);
  joinBlobsToCenter(grid, interior, config.minBlobTiles);
  keepComponentAt(grid, interior, center);
  wallOffInterior(grid, rect, inset);
  return {
    openTiles: countOpenTiles(grid, interior),
    interiorTiles: interior.widthTiles * interior.heightTiles,
    caves,
  };
}

function buildCandidate(
  config: LayerOneMapConfig,
  attemptSeed: number,
  usedFallback: boolean,
  strategy: ExploreCarveStrategy,
): Candidate {
  const grid = new TileCellGrid(config.widthTiles, config.heightTiles, CELL_WALL);
  const rng = new SeededRng(attemptSeed);
  const inset = config.regionInsetTiles;

  const regions: LayerOneRegionResult[] = [];
  const caves: PlacedCave[] = [];
  const failures: string[] = [];
  for (const template of config.regions) {
    const rect = layerOneRectFor(template, config);
    if (template.kind === 'explore' && !usedFallback) {
      const carved = carveExploreRegion(grid, rect, config, rng, strategy);
      caves.push(...carved.caves);
      const ratio = carved.interiorTiles > 0 ? carved.openTiles / carved.interiorTiles : 0;
      if (ratio < config.minRegionOpenRatio) {
        failures.push(`${template.id} 可行走比例 ${ratio.toFixed(2)} 低于门槛 ${config.minRegionOpenRatio}`);
      }
    } else {
      // 回退布局的探索区也敞开成矩形：形状不如生长自然，但结构与补给区同样已被验证过能走。
      carveFixedChamber(grid, rect, inset);
    }
    const center = rectCenter(rect);
    regions.push({
      id: template.id,
      kind: template.kind,
      rect,
      center,
      terminal: template.hasTerminal ? center : null,
    });
  }

  // 湖泊在小路之前开挖：小路会把湖填出一条通道，因此深水永远不会切断主路线。
  if (!usedFallback) {
    for (const region of regions) {
      if (region.kind !== 'explore') continue;
      if (!rng.chance(config.lakes.chancePerExploreRegion)) continue;
      placeLake(grid, interiorOf(region.rect, inset), rng, config.lakes);
    }
  }

  for (const link of config.routes) {
    const from = regions.find((region) => region.id === link.from);
    const to = regions.find((region) => region.id === link.to);
    if (!from || !to) continue;
    carveMainRoute(grid, from.center, to.center, config.corridorWidthTiles, config.marginTiles);
  }

  if (!usedFallback) sprinkleShallowWater(grid, rng, config.shallowPuddleTiles);

  const supply = requireRegion(regions, 'supply');
  const boss = requireRegion(regions, 'boss');
  const spawn = supply.center;
  const supplyChest = offsetWithin(supply.rect, inset, spawn, 0, -3);
  const healPoint = offsetWithin(supply.rect, inset, spawn, 0, 3);
  const bossGate: TilePoint = {
    xTiles: boss.center.xTiles,
    yTiles: boss.rect.yTiles + boss.rect.heightTiles - inset - 1,
  };
  const terminals = regions.filter((region) => region.terminal !== null).map((region) => region.terminal as TilePoint);

  const required = [
    { label: '补给箱', ...supplyChest },
    { label: '治疗点', ...healPoint },
    { label: 'Boss 场入口', ...bossGate },
    ...terminals.map((point, index) => ({ label: `终端 ${index + 1}`, ...point })),
  ];
  const report = validateConnectivity(grid, { label: '补给区出生点', ...spawn }, required);
  const mask = report.ok ? reachableMask(grid, spawn.xTiles, spawn.yTiles) : new Uint8Array(0);

  return {
    grid,
    regions,
    caves,
    spawn,
    bossGate,
    supplyChest,
    healPoint,
    terminals,
    failures: [...failures, ...report.failures],
    reachableTiles: report.reachableTiles,
    mask,
    usedFallback,
  };
}

function finalize(config: LayerOneMapConfig, seed: number, candidate: Candidate, attempts: number): LayerOneMapResult {
  const encounters = pickEncounters(config, candidate, mixSeeds(seed, ENEMY_PICK_SALT));
  const decorCells = pickContentCells(config, candidate, config.decorPerExploreRegion, mixSeeds(seed, DECOR_PICK_SALT));
  const resourcePoints = pickContentCells(
    config,
    candidate,
    config.resourcePointsPerExploreRegion,
    mixSeeds(seed, RESOURCE_PICK_SALT),
  );

  const chest = pointToLevel(candidate.supplyChest);
  const objectPlacements: ObjectPlacement[] = [
    { instance_id: 'supply_chest', definition_id: 'supply_station', x_tiles: chest.x_tiles, y_tiles: chest.y_tiles },
    ...decorCells.map(
      (cell, index): ObjectPlacement => ({
        instance_id: `decor_${index + 1}`,
        definition_id: DECOR_OBJECT_IDS[index % DECOR_OBJECT_IDS.length] ?? 'crystal_cluster',
        x_tiles: cell.xTiles,
        y_tiles: cell.yTiles,
      }),
    ),
  ];

  const level: LevelDefinition = {
    id: config.id,
    biome: 'cave',
    tile_size: config.tileSize,
    width_tiles: config.widthTiles,
    height_tiles: config.heightTiles,
    terrain_palette: {
      [LAYER_ONE_TERRAIN_PALETTE.wall]: 'wall',
      [LAYER_ONE_TERRAIN_PALETTE.floor]: 'ground',
      [LAYER_ONE_TERRAIN_PALETTE.deepWater]: 'deep_water',
      [LAYER_ONE_TERRAIN_PALETTE.shallowWater]: 'shallow_water',
    },
    rows: candidate.grid.toRows(LAYER_ONE_TERRAIN_PALETTE),
    spawn: pointToLevel(candidate.spawn),
    entry: pointToLevel(candidate.spawn),
    exit: pointToLevel(candidate.bossGate),
    goal: pointToLevel(requireRegion(candidate.regions, 'boss').center),
    object_placements: objectPlacements,
    encounters,
    supply_points: [
      { id: 'supply_station_main', x_tiles: chest.x_tiles, y_tiles: chest.y_tiles, reward_id: SUPPLY_REWARD_ID },
    ],
    random_points: [],
    initial_map_state: { terrain_overrides: [], timers: [] },
    certainty: 'tbd',
    tbd_refs: ['D11', 'D28', 'D29'],
    notes: candidate.usedFallback
      ? `种子 ${seed} 的随机生成未通过校验，回退到固定敞开布局（D28）`
      : `腔体竞争生长 + 主路线拓扑固定；种子 ${seed}，第 ${attempts} 次尝试通过（D28/D29）`,
  };

  return {
    level,
    config,
    seed,
    usedFallback: candidate.usedFallback,
    attempts,
    spawn: candidate.spawn,
    bossGate: candidate.bossGate,
    supplyChest: candidate.supplyChest,
    healPoint: candidate.healPoint,
    regions: candidate.regions,
    caves: candidate.caves,
    terminals: candidate.terminals,
    encounters,
    resourcePoints,
    failures: candidate.failures,
    reachableTiles: candidate.reachableTiles,
    counts: candidate.grid.counts(),
  };
}

/** 敌人遭遇点：每个探索区 perExploreRegion 个、Boss 场 inBossField 个，按 enemyIds 轮转。 */
function pickEncounters(config: LayerOneMapConfig, candidate: Candidate, rngSeed: number): EncounterDefinition[] {
  const rng = new SeededRng(rngSeed);
  const encounters: EncounterDefinition[] = [];
  for (const region of candidate.regions) {
    const count =
      region.kind === 'explore'
        ? config.enemies.perExploreRegion
        : region.kind === 'boss'
          ? config.enemies.inBossField
          : 0;
    if (count <= 0) continue;
    const picked = pickCells(config, candidate, region.rect, count, rng, region.kind === 'boss' ? 2 : 3);
    for (let index = 0; index < picked.length; index += 1) {
      const cell = picked[index];
      const enemyId = config.enemies.enemyIds[index % config.enemies.enemyIds.length];
      if (!cell || !enemyId) continue;
      encounters.push({
        encounter_id: `enc_${region.id}_${index + 1}`,
        enemy_ids: [enemyId],
        x_tiles: cell.xTiles,
        y_tiles: cell.yTiles,
        repeatable: false,
      });
    }
  }
  return encounters;
}

/** 装饰与资源点只落在探索区，模块 4/5 之前不进交互逻辑，仅保证点位可达。 */
function pickContentCells(
  config: LayerOneMapConfig,
  candidate: Candidate,
  perExploreRegion: number,
  rngSeed: number,
): TilePoint[] {
  const rng = new SeededRng(rngSeed);
  const cells: TilePoint[] = [];
  for (const region of candidate.regions) {
    if (region.kind !== 'explore') continue;
    cells.push(...pickCells(config, candidate, region.rect, perExploreRegion, rng, 2));
  }
  return cells;
}

/**
 * 内容点位只从「区域内、离区域中心足够远、且从出生点可达的地板格」里取，
 * 因此敌人、装饰与资源天然不会被地形封死，也不会落进深水。
 * 随机不足额时按扫描顺序补齐，保证配置声明的数量一定被满足。
 */
function pickCells(
  config: LayerOneMapConfig,
  candidate: Candidate,
  rect: TileRect,
  count: number,
  rng: SeededRng,
  minDistanceFromCenter: number,
): TilePoint[] {
  const pool: TilePoint[] = [];
  const inset = config.regionInsetTiles;
  const center = rectCenter(rect);
  for (let y = rect.yTiles + inset; y < rect.yTiles + rect.heightTiles - inset; y += 1) {
    for (let x = rect.xTiles + inset; x < rect.xTiles + rect.widthTiles - inset; x += 1) {
      if (candidate.grid.cellAt(x, y) !== CELL_FLOOR) continue;
      if (Math.abs(x - center.xTiles) + Math.abs(y - center.yTiles) < minDistanceFromCenter) continue;
      if (candidate.mask[y * config.widthTiles + x] !== 1) continue;
      pool.push({ xTiles: x, yTiles: y });
    }
  }
  const wanted = Math.min(count, pool.length);
  const taken = new Set<number>();
  const picked: TilePoint[] = [];
  let guard = 0;
  while (picked.length < wanted && guard < wanted * 40 + 40) {
    guard += 1;
    const index = rng.intBelow(pool.length);
    if (taken.has(index)) continue;
    taken.add(index);
    const cell = pool[index];
    if (cell) picked.push(cell);
  }
  for (let index = 0; index < pool.length && picked.length < wanted; index += 1) {
    if (taken.has(index)) continue;
    const cell = pool[index];
    if (cell) picked.push(cell);
  }
  return picked;
}

function requireRegion(regions: readonly LayerOneRegionResult[], kind: RegionKind): LayerOneRegionResult {
  const region = regions.find((entry) => entry.kind === kind);
  if (!region) throw new Error(`第一层配置缺少 ${kind} 区域`);
  return region;
}

function offsetWithin(rect: TileRect, inset: number, from: TilePoint, dx: number, dy: number): TilePoint {
  return {
    xTiles: clamp(from.xTiles + dx, rect.xTiles + inset, rect.xTiles + rect.widthTiles - inset - 1),
    yTiles: clamp(from.yTiles + dy, rect.yTiles + inset, rect.yTiles + rect.heightTiles - inset - 1),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function pointToLevel(point: TilePoint): LevelTilePoint {
  return { x_tiles: point.xTiles, y_tiles: point.yTiles };
}
