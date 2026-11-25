import type {
  EncounterDefinition,
  LevelDefinition,
  ObjectPlacement,
  TilePoint as LevelTilePoint,
} from '../../types/level';
import type { NodeRole, SpecialCaveType, TilePoint, TileRect } from './mapConfig';
import {
  FIRST_LAYER_MAP_CONFIG,
  layerOneDensityCount,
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
  countOpenTiles,
  forceOpenCross,
  interiorOf,
  joinBlobsToCenter,
  keepComponentAt,
  sealBorder,
} from './caveCarver';
import { carveGrownCaves, eraseWallBand, regionCaveBudgetFor, type PlacedCave } from './growthCarver';
import { carveNaturalRoute, type CarvedRoutePath } from './pathWalker';
import { carveBranches, type CarvedBranch, type BranchClearanceZone } from './branchCarver';
import { generateHydrology, reinforceShoreline, type HydrologyResult } from './hydrology';
import { distributeThemes, getThemeAt, type ThemeDistribution } from './themeDistribution';
import { relaxCaveWalls } from './caveRelaxation';
import { biomeSurfaceAt, emptyBiomeSurfacePlan, planBiomeSurfaces, type BiomeSurfacePlan } from './biomeSurface';
import { reachableMask, validateConnectivity } from './connectivity';
import { SeededRng, mixSeeds } from './seededRandom';
import { placeNodes, type PlacedNode } from './nodePlacer';
import { buildRouteGraph, type RouteEdge } from './routeGraph';

/**
 * 第一层地图生成编排（V1.0 口径）：节点位置、数量与连接关系全部由本局种子推导，
 * 唯一固定的是逻辑关系——每局必有补给腔（出生点）与 Boss 腔，且两者必然连通。
 * 每次尝试都做「节点开阔度 + 4 邻域连通性 + 关键点位可达」校验，全部失败回退到与种子无关的固定布局。
 * 尺寸、区域、通路、湖泊、敌人、装饰与资源数量都来自配置，函数体内不出现地图尺寸字面量。
 */

/**
 * 腔体挖空策略：
 * - cellular：矩形敞开腔（模块 2 的口径），只用于确定性的回退布局，保证「一定有一张能玩的图」。
 * - growth：腔体竞争生长（Step A），产出大小不一、轮廓不规则的洞穴，是正式生成路径。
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
const TIP_CONTENT_PICK_SALT = 1299709;

/** 生成结果里的节点：布局 + 半径 + 实际内壁面积，供内容分布、点位与诊断消费。 */
export interface LayerOneNodeResult {
  readonly id: string;
  readonly role: NodeRole;
  readonly bounds: TileRect;
  readonly interior: TileRect;
  readonly center: TilePoint;
  readonly radiusTiles: number;
  readonly special: SpecialCaveType | null;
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
  readonly nodes: readonly LayerOneNodeResult[];
  readonly routes: readonly RouteEdge[];
  /** 干线通道骨架（环路不记录）：Step C 用来自证「通道自身弯曲」，不受洞穴轮廓干扰。 */
  readonly trunkSpines: readonly CarvedRoutePath[];
  /** 支路（Step D）：窄裂隙 + 末端小腔 + 强制内容点。 */
  readonly branches: readonly CarvedBranch[];
  /** 每条支路的末端点（与 `branches` 一一对应）。 */
  readonly branchTips: readonly TilePoint[];
  /** 每条支路末端强制绑定的内容点（与 `branches` 一一对应）。 */
  readonly tipContents: readonly BranchTipContent[];
  /** 水系（Step E）：主湖 + 水道 + 桥/结冰点。 */
  readonly hydrology: HydrologyResult;
  /** 生态主题（Step F）：幽暗岩窟 / 荧光菌林 / 地下水域的区域分布。 */
  readonly themes: ThemeDistribution;
  /** 沙滩、苔藓与草地式生态地表；只影响表现，不改变地面碰撞语义。 */
  readonly surface: BiomeSurfacePlan;
  readonly encounters: readonly EncounterDefinition[];
  readonly resourcePoints: readonly TilePoint[];
  /** 节点里生长出的腔体（含包围盒与贴到的边带），供校验器统计与自然地貌消费。 */
  readonly caves: readonly PlacedCave[];
  readonly failures: readonly string[];
  readonly reachableTiles: number;
  /** 可行走格占全图比例，V1.0 用来看「岩壁/洞穴」的大致比例是否合理。 */
  readonly walkableRatio: number;
  readonly counts: ReturnType<TileCellGrid['counts']>;
}

export type BranchTipContentKind = 'resource' | 'encounter' | 'decor';

export interface BranchTipContent {
  readonly tipIndex: number;
  readonly point: TilePoint;
  readonly kind: BranchTipContentKind;
}

interface Candidate {
  readonly grid: TileCellGrid;
  readonly nodes: LayerOneNodeResult[];
  readonly routes: RouteEdge[];
  readonly trunkSpines: CarvedRoutePath[];
  readonly branches: CarvedBranch[];
  readonly branchTips: TilePoint[];
  readonly tipContents: BranchTipContent[];
  readonly hydrology: HydrologyResult;
  readonly themes: ThemeDistribution;
  readonly surface: BiomeSurfacePlan;
  readonly caves: PlacedCave[];
  readonly spawn: TilePoint;
  readonly bossGate: TilePoint;
  readonly supplyChest: TilePoint;
  readonly healPoint: TilePoint;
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

  // 回退布局走矩形敞开腔 + 生成树直廊：结构与补给点位同样已被验证过能走。
  const fallback = buildCandidate(config, LAYER_ONE_FALLBACK_SEED, true, 'cellular');
  if (fallback.failures.length > 0) {
    throw new Error(`第一层固定回退布局未通过校验：${fallback.failures.join('；')}`);
  }
  return finalize(config, seed, fallback, maxAttempts);
}

/**
 * 单个节点的腔体：growth 走腔体竞争生长（轮廓不规则、大小不一），cellular 走矩形敞开腔。
 * 两条路径都在节点中心补一个十字地板，因此节点中心一定是地板：主路线端点与补给点位不会落空。
 */
function carveNodeCaves(
  grid: TileCellGrid,
  node: PlacedNode,
  config: LayerOneMapConfig,
  rng: SeededRng,
  strategy: ExploreCarveStrategy,
): PlacedCave[] {
  const inset = config.regionInsetTiles;
  if (strategy === 'cellular') {
    carveFixedChamber(grid, node.bounds, inset);
    forceOpenCross(grid, node.center);
    return [];
  }

  const interior = interiorOf(node.bounds, inset);
  const caves = carveGrownCaves(grid, interior, regionCaveBudgetFor(node.bounds, config), config, rng);
  for (const cave of caves) {
    forceOpenCross(grid, cave.center);
    for (const side of cave.wallSides) eraseWallBand(grid, node.bounds, side, inset);
  }
  // 节点中心是主路线端点，因此腔体必须先并到中心这一块：只留中心连通块，其余碎洞回填。
  // 少了这一步，全图连通性清理会把「长在节点里但没连上中心」的腔体整片抹掉，洞穴覆盖率因此腰斩。
  forceOpenCross(grid, node.center);
  joinBlobsToCenter(grid, interior, config.minBlobTiles);
  keepComponentAt(grid, interior, node.center);
  return caves;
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
  const failures: string[] = [];

  const placement = placeNodes(config, rng);
  failures.push(...placement.failures);
  if (!placement.nodes.some((node) => node.role === 'supply') || !placement.nodes.some((node) => node.role === 'boss')) {
    failures.push('节点布置缺少 supply 或 boss，本次候选作废');
    return {
      grid,
      nodes: [],
      routes: [],
      trunkSpines: [],
      branches: [],
      branchTips: [],
      tipContents: [],
      hydrology: { mainLake: null, lakes: [], waterways: [], bridges: [], icePoints: [], waterRatio: 0 },
      themes: { widthTiles: grid.widthTiles, heightTiles: grid.heightTiles, regions: [], cells: new Uint8Array(grid.widthTiles * grid.heightTiles).fill(255) },
      surface: emptyBiomeSurfacePlan(grid.widthTiles, grid.heightTiles),
      caves: [],
      spawn: { xTiles: 0, yTiles: 0 },
      bossGate: { xTiles: 0, yTiles: 0 },
      supplyChest: { xTiles: 0, yTiles: 0 },
      healPoint: { xTiles: 0, yTiles: 0 },
      failures,
      reachableTiles: 0,
      mask: new Uint8Array(0),
      usedFallback,
    };
  }
  const caves: PlacedCave[] = [];
  const nodes: LayerOneNodeResult[] = [];
  for (const node of placement.nodes) {
    caves.push(...carveNodeCaves(grid, node, config, rng, strategy));
    nodes.push({
      id: node.id,
      role: node.role,
      bounds: node.bounds,
      interior: interiorOf(node.bounds, inset),
      center: node.center,
      radiusTiles: node.radiusTiles,
      special: node.special,
    });
  }

  // 节点包围盒按半径外扩会压到地图边缘，生长与边带擦除因此可能挖穿实心边：先补回来再开湖泊与小路。
  sealBorder(grid, config.marginTiles);

  // 噪声湖泊在路由之前开挖；路由落笔为地板，因此主路线永远不会被深水截断。
  const hydrologyZones = nodes.map((node) => ({ point: node.center, radiusTiles: node.radiusTiles + 2 }));
  let hydrology: HydrologyResult = usedFallback
    ? { mainLake: null, lakes: [], waterways: [], bridges: [], icePoints: [], waterRatio: 0 }
    : generateHydrology(grid, config, rng, hydrologyZones);

  const trunkSpines: CarvedRoutePath[] = [];
  const routeSpines: CarvedRoutePath[] = [];
  const graph = buildRouteGraph(placement.nodes, config, rng);
  failures.push(...graph.failures);
  const nodeIdByRole = new Map(nodes.map((node) => [node.id, node] as const));
  for (const edge of graph.edges) {
    const from = nodeIdByRole.get(edge.fromId);
    const to = nodeIdByRole.get(edge.toId);
    if (!from || !to) continue;
    // 正式路径走弯曲变宽的步行器；回退布局保持等宽直廊，那张图要的是「与种子无关且一定出得来」。
    if (usedFallback) {
      carveMainRoute(grid, from.center, to.center, config.paths.widthTiles[0], config.marginTiles);
    } else {
      const spine = carveNaturalRoute(grid, from.center, to.center, config.paths, config.marginTiles, rng);
      routeSpines.push(spine);
      if (edge.kind === 'trunk') trunkSpines.push(spine);
    }
  }

  // 支路（Step D）：从通道骨架与腔体地板向外长出窄裂隙，末端接小腔并强制绑定内容点。
  // 回退布局不长支路——那张图要的是「与种子无关且一定出得来」，支路会引入随机性。
  const branches: CarvedBranch[] = usedFallback
    ? []
    : carveBranches(
        grid,
        {
          spines: routeSpines,
          caveAreas: nodes.map((node) => node.interior),
          zones: nodes.map<BranchClearanceZone>((node) => ({ center: node.center, radiusTiles: node.radiusTiles })),
        },
        config,
        rng,
      );
  const branchTips = branches.map((branch) => branch.tip);

  // 只回填微型岩岛，不再全图盲目加宽洞穴边缘；保留支路和自然裂隙的轮廓。
  if (!usedFallback) relaxCaveWalls(grid, config.marginTiles, config.caveRelaxation);

  const supply = nodeByRole(nodes, 'supply');
  const boss = nodeByRole(nodes, 'boss');
  const spawn = nearestFloorPoint(grid, supply.center, config.marginTiles);
  // 只保留从出生点连得上的一块：生长残留的碎洞、被湖切断的分支都回填成墙，因此不存在走不到的洞穴。
  keepComponentAt(grid, { xTiles: 0, yTiles: 0, widthTiles: grid.widthTiles, heightTiles: grid.heightTiles }, spawn);
  if (!usedFallback) {
    reinforceShoreline(grid, config, hydrologyZones);
    const finalCounts = grid.counts();
    hydrology = {
      ...hydrology,
      waterRatio: finalCounts.shallowWaterTiles / (grid.widthTiles * grid.heightTiles),
    };
  }
  const themes: ThemeDistribution = usedFallback
    ? { widthTiles: grid.widthTiles, heightTiles: grid.heightTiles, regions: [], cells: new Uint8Array(grid.widthTiles * grid.heightTiles).fill(255) }
    : distributeThemes(grid, config, rng);
  const surface = usedFallback
    ? emptyBiomeSurfacePlan(grid.widthTiles, grid.heightTiles)
    : planBiomeSurfaces(grid, themes, config, rng);

  for (const node of nodes) {
    const open = countOpenTiles(grid, node.interior);
    const ratio = node.interior.widthTiles * node.interior.heightTiles > 0
      ? open / (node.interior.widthTiles * node.interior.heightTiles)
      : 0;
    if (ratio < config.minNodeOpenRatio) {
      failures.push(`${node.id} 可行走比例 ${ratio.toFixed(2)} 低于门槛 ${config.minNodeOpenRatio}`);
    }
  }

  const supplyChest = nearestFloorPoint(grid, offset(spawn, 0, -3), config.marginTiles);
  const healPoint = nearestFloorPoint(grid, offset(spawn, 0, 3), config.marginTiles);
  // Boss 场入口 = Boss 腔南侧边缘最近的可行走格；击败 Boss 后出口在这里生成（D29）。
  const bossGate = nearestFloorPoint(grid, offset(boss.center, 0, boss.radiusTiles), config.marginTiles);

  const required = [
    { label: '补给箱', ...supplyChest },
    { label: '治疗点', ...healPoint },
    { label: 'Boss 场入口', ...bossGate },
  ];
  const report = validateConnectivity(grid, { label: '补给区出生点', ...spawn }, required);
  const mask = report.ok ? reachableMask(grid, spawn.xTiles, spawn.yTiles) : new Uint8Array(0);

  // 支路末端必须从出生点可达：不可达的末端 = 走不进去的假死路，整张图回退重试。
  if (mask.length > 0) {
    for (const tip of branchTips) {
      if (mask[tip.yTiles * grid.widthTiles + tip.xTiles] !== 1) {
        failures.push(`支路末端 (${tip.xTiles}, ${tip.yTiles}) 从出生点不可达`);
      }
    }
  }

  return {
    grid,
    nodes,
    routes: [...graph.edges],
    trunkSpines,
    branches,
    branchTips,
    tipContents: [],
    hydrology,
    themes,
    surface,
    caves,
    spawn,
    bossGate,
    supplyChest,
    healPoint,
    failures: [...failures, ...report.failures],
    reachableTiles: report.reachableTiles,
    mask,
    usedFallback,
  };
}

function finalize(config: LayerOneMapConfig, seed: number, candidate: Candidate, attempts: number): LayerOneMapResult {
  const encounters = pickEncounters(config, candidate, mixSeeds(seed, ENEMY_PICK_SALT));
  const decorRng = new SeededRng(mixSeeds(seed, DECOR_PICK_SALT + 1));
  const decorCells = pickClusteredDecorCells(config, candidate, mixSeeds(seed, DECOR_PICK_SALT));
  const resourcePoints = pickContentCells(
    config,
    candidate,
    config.content.resourcePointsPerThousandTiles,
    mixSeeds(seed, RESOURCE_PICK_SALT),
    ['hub', 'minor'],
  );

  // 支路末端内容点：每条支路强制绑定一个资源/遭遇/装饰点（V1.0 §3.5「死路必须有内容」）。
  const tipContents = placeTipContents(config, candidate, mixSeeds(seed, TIP_CONTENT_PICK_SALT));

  const chest = pointToLevel(candidate.supplyChest);
  const objectPlacements: ObjectPlacement[] = [
    { instance_id: 'supply_chest', definition_id: 'supply_station', x_tiles: chest.x_tiles, y_tiles: chest.y_tiles },
    ...decorCells.map(
      (cell, index): ObjectPlacement => ({
        instance_id: `decor_${index + 1}`,
        definition_id: decorDefinitionFor(candidate, cell, decorRng),
        x_tiles: cell.xTiles,
        y_tiles: cell.yTiles,
      }),
    ),
    // 支路末端的装饰点：instance_id 前缀 `decor_branch_` 区分于常规 decor。
    ...tipContents
      .map((content, index): ObjectPlacement | null =>
        content.kind === 'decor'
          ? {
              instance_id: `decor_branch_${index + 1}`,
              definition_id: decorDefinitionFor(candidate, content.point, decorRng),
              x_tiles: content.point.xTiles,
              y_tiles: content.point.yTiles,
            }
          : null,
      )
      .filter((placement): placement is ObjectPlacement => placement !== null),
  ];

  const tipEncounters = tipContents
    .map((content, index): EncounterDefinition | null =>
      content.kind === 'encounter'
        ? {
            encounter_id: `enc_branch_${index + 1}`,
            enemy_ids: [config.enemies.enemyIds[index % config.enemies.enemyIds.length] ?? 'glow_beetle'],
            x_tiles: content.point.xTiles,
            y_tiles: content.point.yTiles,
            repeatable: false,
          }
        : null,
    )
    .filter((encounter): encounter is EncounterDefinition => encounter !== null);

  const tipResources = tipContents
    .filter((content) => content.kind === 'resource')
    .map((content) => content.point);

  const counts = candidate.grid.counts();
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
    goal: pointToLevel(nodeByRole(candidate.nodes, 'boss').center),
    object_placements: objectPlacements,
    encounters: [...encounters, ...tipEncounters],
    supply_points: [
      { id: 'supply_station_main', x_tiles: chest.x_tiles, y_tiles: chest.y_tiles, reward_id: SUPPLY_REWARD_ID },
    ],
    random_points: [],
    initial_map_state: { terrain_overrides: [], timers: [] },
    certainty: 'tbd',
    tbd_refs: ['D11', 'D28', 'D29', 'D38'],
    notes: candidate.usedFallback
      ? `种子 ${seed} 的随机生成未通过校验，回退到固定敞开布局（D28/D29）`
      : `节点与拓扑由种子随机推导 + 腔体竞争生长；种子 ${seed}，第 ${attempts} 次尝试通过（D29）`,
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
    nodes: candidate.nodes,
    routes: candidate.routes,
    trunkSpines: candidate.trunkSpines,
    branches: candidate.branches,
    branchTips: candidate.branchTips,
    tipContents,
    hydrology: candidate.hydrology,
    themes: candidate.themes,
    surface: candidate.surface,
    encounters: [...encounters, ...tipEncounters],
    resourcePoints: [...resourcePoints, ...tipResources],
    caves: candidate.caves,
    failures: candidate.failures,
    reachableTiles: candidate.reachableTiles,
    walkableRatio: counts.walkableTiles / (config.widthTiles * config.heightTiles),
    counts,
  };
}

/**
 * 敌人遭遇点按节点面积分配：总条数由「每千格密度」推导，再按各节点内壁面积做最大余数法，
 * Boss 腔额外拿到 `bossFieldEnemies` 条。因此敌人天然聚集在洞穴里、数量随地图尺寸伸缩。
 */
function pickEncounters(config: LayerOneMapConfig, candidate: Candidate, rngSeed: number): EncounterDefinition[] {
  const rng = new SeededRng(rngSeed);
  const hostNodes = candidate.nodes.filter((node) => node.role !== 'supply');
  const exploratory = layerOneDensityCount(config, config.content.enemiesPerThousandTiles);
  const quota = allocateByArea(hostNodes, exploratory);
  const boss = nodeByRole(candidate.nodes, 'boss');
  quota.set(boss.id, (quota.get(boss.id) ?? 0) + config.content.bossFieldEnemies);

  const encounters: EncounterDefinition[] = [];
  let rotation = 0;
  for (const node of hostNodes) {
    const count = quota.get(node.id) ?? 0;
    if (count <= 0) continue;
    const picked = pickCells(candidate, node.interior, count, rng, 3);
    for (let index = 0; index < picked.length; index += 1) {
      const cell = picked[index];
      const enemyId = config.enemies.enemyIds[rotation % config.enemies.enemyIds.length];
      rotation += 1;
      if (!cell || !enemyId) continue;
      encounters.push({
        encounter_id: `enc_${node.id}_${index + 1}`,
        enemy_ids: [enemyId],
        x_tiles: cell.xTiles,
        y_tiles: cell.yTiles,
        repeatable: false,
      });
    }
  }
  return encounters;
}

function pickClusteredDecorCells(
  config: LayerOneMapConfig,
  candidate: Candidate,
  rngSeed: number,
): TilePoint[] {
  const rng = new SeededRng(rngSeed);
  const hostNodes = candidate.nodes.filter((node) => node.role === 'hub' || node.role === 'minor');
  const quota = allocateByArea(hostNodes, layerOneDensityCount(config, config.content.decorPerThousandTiles));
  const cells: TilePoint[] = [];
  const taken = new Set<number>();
  for (const node of hostNodes) {
    const wanted = quota.get(node.id) ?? 0;
    if (wanted <= 0) continue;
    const clusters = candidate.surface.decorClusters.filter((cluster) =>
      cluster.point.xTiles >= node.interior.xTiles && cluster.point.xTiles < node.interior.xTiles + node.interior.widthTiles &&
      cluster.point.yTiles >= node.interior.yTiles && cluster.point.yTiles < node.interior.yTiles + node.interior.heightTiles,
    );
    for (let index = clusters.length - 1; index > 0; index -= 1) {
      const swap = rng.intBelow(index + 1);
      const temp = clusters[index];
      const other = clusters[swap];
      if (temp && other) {
        clusters[index] = other;
        clusters[swap] = temp;
      }
    }
    const before = cells.length;
    for (const cluster of clusters) {
      if (cells.length - before >= wanted) break;
      const radius = rng.rangeInclusive(config.ecology.decorClusterRadiusTiles[0], config.ecology.decorClusterRadiusTiles[1]);
      const clusterSize = rng.rangeInclusive(config.ecology.decorClusterSize[0], config.ecology.decorClusterSize[1]);
      const nearby: TilePoint[] = [];
      for (let y = cluster.point.yTiles - radius; y <= cluster.point.yTiles + radius; y += 1) {
        for (let x = cluster.point.xTiles - radius; x <= cluster.point.xTiles + radius; x += 1) {
          if (x < node.interior.xTiles || y < node.interior.yTiles || x >= node.interior.xTiles + node.interior.widthTiles || y >= node.interior.yTiles + node.interior.heightTiles) continue;
          const index = y * candidate.grid.widthTiles + x;
          if (taken.has(index) || candidate.mask[index] !== 1 || candidate.grid.cellAt(x, y) !== CELL_FLOOR) continue;
          nearby.push({ xTiles: x, yTiles: y });
        }
      }
      nearby.sort((a, b) =>
        Math.abs(a.xTiles - cluster.point.xTiles) + Math.abs(a.yTiles - cluster.point.yTiles) -
        Math.abs(b.xTiles - cluster.point.xTiles) - Math.abs(b.yTiles - cluster.point.yTiles),
      );
      for (const point of nearby.slice(0, clusterSize)) {
        if (cells.length - before >= wanted) break;
        const index = point.yTiles * candidate.grid.widthTiles + point.xTiles;
        if (taken.has(index)) continue;
        taken.add(index);
        cells.push(point);
      }
    }
    if (cells.length - before < wanted) {
      for (let y = node.interior.yTiles; y < node.interior.yTiles + node.interior.heightTiles && cells.length - before < wanted; y += 1) {
        for (let x = node.interior.xTiles; x < node.interior.xTiles + node.interior.widthTiles && cells.length - before < wanted; x += 1) {
          const index = y * candidate.grid.widthTiles + x;
          if (taken.has(index) || candidate.mask[index] !== 1 || candidate.grid.cellAt(x, y) !== CELL_FLOOR) continue;
          taken.add(index);
          cells.push({ xTiles: x, yTiles: y });
        }
      }
    }
  }
  return cells;
}

function decorDefinitionFor(candidate: Candidate, point: TilePoint, rng: SeededRng): string {
  const surface = biomeSurfaceAt(candidate.surface, point.xTiles, point.yTiles);
  const theme = getThemeAt(candidate.themes, point.xTiles, point.yTiles);
  let pool: readonly string[] = DECOR_OBJECT_IDS;
  if (surface === 'grass' || surface === 'moss') pool = ['glow_mushroom', 'crystal_cluster', 'ancient_rubble'];
  else if (surface === 'sand') pool = ['bone_pile', 'ancient_rubble', 'metal_scrap'];
  else if (theme === 'underground_water') pool = ['crystal_cluster', 'metal_scrap', 'ancient_rubble'];
  return rng.pick(pool) ?? 'crystal_cluster';
}

/** 装饰与资源点只落在探索节点，模块 4/5 之前不进交互逻辑，仅保证点位可达。 */
function pickContentCells(
  config: LayerOneMapConfig,
  candidate: Candidate,
  perThousandTiles: number,
  rngSeed: number,
  roles: readonly NodeRole[],
): TilePoint[] {
  const rng = new SeededRng(rngSeed);
  const hostNodes = candidate.nodes.filter((node) => roles.includes(node.role));
  const total = layerOneDensityCount(config, perThousandTiles);
  const quota = allocateByArea(hostNodes, total);
  const cells: TilePoint[] = [];
  for (const node of hostNodes) {
    const count = quota.get(node.id) ?? 0;
    if (count <= 0) continue;
    cells.push(...pickCells(candidate, node.interior, count, rng, 2));
  }
  return cells;
}

/** 最大余数法：先按面积比例取整，再把余下的名额给小数部分最大的节点，保证总数不多不少。 */
function allocateByArea(nodes: readonly LayerOneNodeResult[], total: number): Map<string, number> {
  const quota = new Map<string, number>();
  if (nodes.length === 0 || total <= 0) {
    for (const node of nodes) quota.set(node.id, 0);
    return quota;
  }
  const areas = nodes.map((node) => node.interior.widthTiles * node.interior.heightTiles);
  const areaSum = areas.reduce((sum, area) => sum + area, 0);
  if (areaSum <= 0) {
    for (const node of nodes) quota.set(node.id, 0);
    return quota;
  }
  const fractions: { id: string; whole: number; fraction: number }[] = [];
  let assigned = 0;
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    const area = areas[index] ?? 0;
    if (!node) continue;
    const exact = (area / areaSum) * total;
    const whole = Math.floor(exact);
    quota.set(node.id, whole);
    assigned += whole;
    fractions.push({ id: node.id, whole, fraction: exact - whole });
  }
  fractions.sort((a, b) => b.fraction - a.fraction || a.id.localeCompare(b.id));
  let remaining = total - assigned;
  for (const entry of fractions) {
    if (remaining <= 0) break;
    quota.set(entry.id, (quota.get(entry.id) ?? 0) + 1);
    remaining -= 1;
  }
  return quota;
}

/**
 * 内容点位只从「节点内、离节点中心足够远、且从出生点可达的地板格」里取，
 * 因此敌人、装饰与资源天然不会被地形封死，也不会落进深水。
 * 随机不足额时按扫描顺序补齐，保证配额一定被满足。
 */
function pickCells(
  candidate: Candidate,
  interior: TileRect,
  count: number,
  rng: SeededRng,
  minDistanceFromCenter: number,
): TilePoint[] {
  const center = rectCenter(interior);
  const pool: TilePoint[] = [];
  for (let y = interior.yTiles; y < interior.yTiles + interior.heightTiles; y += 1) {
    for (let x = interior.xTiles; x < interior.xTiles + interior.widthTiles; x += 1) {
      if (candidate.grid.cellAt(x, y) !== CELL_FLOOR) continue;
      if (Math.abs(x - center.xTiles) + Math.abs(y - center.yTiles) < minDistanceFromCenter) continue;
      if (candidate.mask[y * candidate.grid.widthTiles + x] !== 1) continue;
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

/**
 * 支路末端内容点：每条支路强制绑定一个资源/遭遇/装饰点（V1.0 §3.5「死路必须有内容」）。
 * 在末端小腔内搜索可行走格，按轮换顺序分配三种内容类型，确保每条支路都有探索价值。
 */
function placeTipContents(
  config: LayerOneMapConfig,
  candidate: Candidate,
  rngSeed: number,
): BranchTipContent[] {
  const rng = new SeededRng(rngSeed);
  const contents: BranchTipContent[] = [];
  const kinds: BranchTipContentKind[] = ['resource', 'encounter', 'decor'];
  for (let index = 0; index < candidate.branchTips.length; index += 1) {
    const tip = candidate.branchTips[index];
    if (!tip) continue;
    const kind = kinds[index % kinds.length] ?? 'resource';
    const point = pickTipContentPoint(candidate, tip, config.branches.tipContentRadiusTiles);
    if (point) {
      contents.push({ tipIndex: index, point, kind });
    }
  }
  // 打乱顺序避免资源/遭遇/装饰总是按固定模式出现（比如第一条支路总是资源）。
  for (let i = contents.length - 1; i > 0; i -= 1) {
    const j = rng.intBelow(i + 1);
    const temp = contents[i];
    const swap = contents[j];
    if (temp && swap) {
      contents[i] = swap;
      contents[j] = temp;
    }
  }
  return contents;
}

/**
 * 在末端小腔内找一个可行走格作为内容点：优先末端点本身，否则在搜索半径内螺旋搜索。
 * 找不到就返回 null（这条支路没有内容点，但不会导致生成失败）。
 */
function pickTipContentPoint(candidate: Candidate, tip: TilePoint, radius: number): TilePoint | null {
  if (
    candidate.grid.isWalkable(tip.xTiles, tip.yTiles) &&
    candidate.mask[tip.yTiles * candidate.grid.widthTiles + tip.xTiles] === 1
  ) {
    return tip;
  }
  for (let r = 1; r <= radius; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = tip.xTiles + dx;
        const y = tip.yTiles + dy;
        if (
          candidate.grid.isWalkable(x, y) &&
          candidate.mask[y * candidate.grid.widthTiles + x] === 1
        ) {
          return { xTiles: x, yTiles: y };
        }
      }
    }
  }
  return null;
}

/**
 * 从 target 起找最近的可行走格：节点位置随机后，固定偏移可能落在岩壁或深水上，
 * 因此关键点位（出生点/补给箱/治疗点/Boss 入口）一律按「就近吸附到地板」处理。
 */
function nearestFloorPoint(grid: TileCellGrid, target: TilePoint, marginTiles: number): TilePoint {
  if (grid.isWalkable(target.xTiles, target.yTiles)) return target;
  const radiusLimit = Math.max(grid.widthTiles, grid.heightTiles);
  for (let radius = 1; radius < radiusLimit; radius += 1) {
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const x = target.xTiles + dx;
        const y = target.yTiles + dy;
        if (x < marginTiles || y < marginTiles) continue;
        if (x >= grid.widthTiles - marginTiles || y >= grid.heightTiles - marginTiles) continue;
        if (grid.isWalkable(x, y)) return { xTiles: x, yTiles: y };
      }
    }
  }
  return target;
}

function nodeByRole(nodes: readonly LayerOneNodeResult[], role: NodeRole): LayerOneNodeResult {
  const node = nodes.find((entry) => entry.role === role);
  if (!node) throw new Error(`第一层节点布局缺少 ${role} 角色`);
  return node;
}

function offset(point: TilePoint, dx: number, dy: number): TilePoint {
  return { xTiles: point.xTiles + dx, yTiles: point.yTiles + dy };
}

function pointToLevel(point: TilePoint): LevelTilePoint {
  return { x_tiles: point.xTiles, y_tiles: point.yTiles };
}
