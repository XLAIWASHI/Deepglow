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
  CELL_DEEP_WATER,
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
import { fillEnclosedLakeIslands, fillLakeCauseways, generateHydrology, reinforceShoreline, waterSourcePoints, type HydrologyResult } from './hydrology';
import { EMPTY_DEEP_WATER_RESULT, ensureReachableAroundDeepWater, placeDeepWater } from './deepWater';
import { carveUndergroundSea, nodeAreaForSea, pickSeaBand, placeSeaDeep, type SeaResult } from './undergroundSea';
import { distributeThemes, getThemeAt, type ThemeDistribution } from './themeDistribution';
import { relaxCaveWalls } from './caveRelaxation';
import { biomeSurfaceAt, emptyBiomeSurfacePlan, planBiomeSurfaces, type BiomeSurfacePlan } from './biomeSurface';
import { distToWater, reachableMask, validateConnectivity, type WaterDistanceField } from './connectivity';
import { SeededRng, mixSeeds } from './seededRandom';
import { placeNodes, type PlacedNode } from './nodePlacer';
import { buildRouteGraph, type RouteEdge } from './routeGraph';
import {
  ContentOccupancy,
  canPlace,
  nearestPlaceable,
  pickPlaceableCells,
  pickWeightedObject,
  place,
  type PlacementQuery,
  type PlacementRule,
} from './contentPlacement';

/**
 * 第一层地图生成编排（V1.0 口径）：节点位置、数量与连接关系全部由本局种子推导，
 * 唯一固定的是逻辑关系——每局必有出生安全腔（内部兼容名 supply）与 Boss 腔，且两者必然连通。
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
const ENEMY_PICK_SALT = 7919;
const DECOR_PICK_SALT = 104729;
const RESOURCE_PICK_SALT = 31337;
const TIP_CONTENT_PICK_SALT = 1299709;
const SPECIAL_PICK_SALT = 15485863;
const PROP_PICK_SALT = 32452843;
/** 地下海（11-28 09:51）用独立派生随机流：选边/深度/礁石/通道不打乱主流程的随机序列。 */
const SEA_PICK_SALT = 49979687;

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
  /** 全局清理与补岸线后的多源距水场；地表湿度只读这份快照。 */
  readonly distToWater: WaterDistanceField;
  /** 生态主题（Step F）：幽暗岩窟 / 荧光菌林 / 地下水域的区域分布。 */
  readonly themes: ThemeDistribution;
  /** 沙滩、苔藓与草地式生态地表；只影响表现，不改变地面碰撞语义。 */
  readonly surface: BiomeSurfacePlan;
  readonly encounters: readonly EncounterDefinition[];
  readonly resourcePoints: readonly TilePoint[];
  /** I10 / 设计 §13#8：Boss 死后出口位置——Boss 腔内、可达、能放下玩家碰撞体的地面格（离 Boss 落点最近）。 */
  readonly exit: TilePoint;
  /** Boss 落点：Boss 腔内离中心最近、能放下 Boss 碰撞体的格。 */
  readonly bossSpawn: TilePoint;
  /** I24：每局唯一的桃金史莱姆（种子决定的可达支路末端）；不计入 `encounters`。 */
  readonly specialEncounter: SpecialEncounter | null;
  /** I28：按面积/生态主题生成的交互物；同时写入 level.object_placements（instance_id 前缀 `prop_`）。 */
  readonly props: readonly PropPlacement[];
  /** 节点里生长出的腔体（含包围盒与贴到的边带），供校验器统计与自然地貌消费。 */
  readonly caves: readonly PlacedCave[];
  readonly failures: readonly string[];
  readonly reachableTiles: number;
  /** 可行走格占全图比例，V1.0 用来看「岩壁/洞穴」的大致比例是否合理。 */
  readonly walkableRatio: number;
  readonly counts: ReturnType<TileCellGrid['counts']>;
}

/** `special`：该支路末端被每局唯一的桃金史莱姆占用（I24），不再放普通内容。 */
export type BranchTipContentKind = 'resource' | 'encounter' | 'decor' | 'special';

export interface SpecialEncounter extends EncounterDefinition {
  /** branch_tip：落在支路末端；farthest_reachable：没有可用支路（回退布局）时取探索腔内从出生点走得最远的可放格。 */
  readonly placement: 'branch_tip' | 'farthest_reachable';
  readonly tipIndex: number | null;
}

export interface PropPlacement {
  readonly instanceId: string;
  readonly objectId: string;
  readonly point: TilePoint;
  readonly theme: string | null;
}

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
  readonly distToWater: WaterDistanceField;
  readonly themes: ThemeDistribution;
  readonly surface: BiomeSurfacePlan;
  readonly caves: PlacedCave[];
  readonly spawn: TilePoint;
  readonly bossGate: TilePoint;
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

  // 地下海（用户 11-28 09:51）：先按 seed 选边并预留海带，节点只放在去掉海带后的区域里（再平移回原图坐标）。
  const seaRng = new SeededRng(mixSeeds(attemptSeed, SEA_PICK_SALT));
  const seaBand = usedFallback ? null : pickSeaBand(config, seaRng);
  const seaNodeArea = seaBand ? nodeAreaForSea(config, seaBand) : null;
  const rawPlacement = placeNodes(seaNodeArea?.config ?? config, rng);
  const placement = seaNodeArea
    ? {
        ...rawPlacement,
        nodes: rawPlacement.nodes.map((node) => ({
          ...node,
          center: offset(node.center, seaNodeArea.offset.xTiles, seaNodeArea.offset.yTiles),
          bounds: { ...node.bounds, xTiles: node.bounds.xTiles + seaNodeArea.offset.xTiles, yTiles: node.bounds.yTiles + seaNodeArea.offset.yTiles },
        })),
      }
    : rawPlacement;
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
      hydrology: { mainLake: null, lakes: [], waterways: [], bridges: [], icePoints: [], waterRatio: 0, deepWater: EMPTY_DEEP_WATER_RESULT, sea: null },
      distToWater: distToWater(grid, []),
      themes: { widthTiles: grid.widthTiles, heightTiles: grid.heightTiles, regions: [], cells: new Uint8Array(grid.widthTiles * grid.heightTiles).fill(255) },
      surface: emptyBiomeSurfacePlan(grid.widthTiles, grid.heightTiles),
      caves: [],
      spawn: { xTiles: 0, yTiles: 0 },
      bossGate: { xTiles: 0, yTiles: 0 },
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
    ? { mainLake: null, lakes: [], waterways: [], bridges: [], icePoints: [], waterRatio: 0, deepWater: EMPTY_DEEP_WATER_RESULT, sea: null }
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

  // 地下海（用户 11-28 09:51）：海带写成浅水（节点腔/支路末端保护区不写），贴岸礁石；离海最近的节点各挖一条到海岸的通道，
  // 让整条海岸浅水带连进洞穴网络（不做跨海路线）。深海在湖内回填之后统一放。
  const seaCarve = seaBand
    ? carveUndergroundSea(
        grid,
        config,
        seaBand,
        [...hydrologyZones, ...branchTips.map((tip) => ({ point: tip, radiusTiles: 3 }))],
        nodes.map((node) => node.center),
        seaRng,
      )
    : null;
  if (seaCarve) {
    for (const route of seaCarve.accessTargets) carveNaturalRoute(grid, route.from, route.to, config.paths, config.marginTiles, seaRng);
  }

  // `supply` 是迁移期内部兼容名：职责是出生安全腔（设计 1.1 §8），不再放补给箱/治疗点（I13）。
  const supply = nodeByRole(nodes, 'supply');
  const boss = nodeByRole(nodes, 'boss');
  const spawn = nearestFloorPoint(grid, supply.center, config.marginTiles);
  // 只保留从出生点连得上的一块：生长残留的碎洞、被湖切断的分支都回填成墙，因此不存在走不到的洞穴。
  keepComponentAt(grid, { xTiles: 0, yTiles: 0, widthTiles: grid.widthTiles, heightTiles: grid.heightTiles }, spawn);
  if (!usedFallback) {
    // 1.2（用户 21:47）：湖里被水完全包围的小块地板/岩块回填成浅水；出生/节点保护区与支路末端附近保留。
    // 先于补岸线做（优先占用水量预算），补岸线之后再做一次（补岸线可能新围出小块）。
    const islandZones = [
      ...hydrologyZones,
      { point: spawn, radiusTiles: 3 },
      ...branchTips.map((tip) => ({ point: tip, radiusTiles: 2 })),
    ];
    // 1.3 先行（用户 11-28 09:47）：回填前是地板、回填后成了水的格＝穿湖涉水路线，不放深水。
    const floorBefore = new Uint8Array(grid.widthTiles * grid.heightTiles);
    for (let y = 0; y < grid.heightTiles; y += 1) {
      for (let x = 0; x < grid.widthTiles; x += 1) if (grid.cellAt(x, y) === CELL_FLOOR) floorBefore[y * grid.widthTiles + x] = 1;
    }
    // 海带不占湖的水量预算：回填/补岸线用的预算加上海带面积。
    const seaRatio = seaCarve ? seaCarve.zoneTiles / (grid.widthTiles * grid.heightTiles) : 0;
    const fillConfig = seaRatio > 0
      ? { ...config, lakes: { ...config.lakes, hydrology: { ...config.lakes.hydrology, maxWaterRatio: config.lakes.hydrology.maxWaterRatio + seaRatio } } }
      : config;
    fillLakeCauseways(grid, fillConfig, islandZones);
    fillEnclosedLakeIslands(grid, fillConfig, islandZones);
    reinforceShoreline(grid, fillConfig, hydrologyZones);
    fillEnclosedLakeIslands(grid, fillConfig, islandZones);
    const wadingRoutes = new Uint8Array(floorBefore.length);
    for (let index = 0; index < floorBefore.length; index += 1) {
      if (!floorBefore[index]) continue;
      const x = index % grid.widthTiles;
      if (grid.cellAt(x, (index - x) / grid.widthTiles) !== CELL_FLOOR) wadingRoutes[index] = 1;
    }
    // 深水：只在大水体内、四周至少一圈浅水；保护区（出生/节点腔/支路末端/Boss 腔＋出口落点/Boss 场入口）不放；
    // 深水当不可走做可达校验，挡路的退回浅水（主路永不需要结冰）。
    const bossGateGuess = nearestFloorPoint(grid, offset(boss.center, 0, boss.radiusTiles), config.marginTiles);
    // 湖的深水不进海带（海带有自己的深海规则：越界算海，一直铺到地图边）。
    const deepGuard = new Uint8Array(wadingRoutes);
    if (seaCarve) for (let index = 0; index < deepGuard.length; index += 1) if (seaCarve.zone[index]) deepGuard[index] = 1;
    const deepConfig = config.lakes.hydrology.deepWater;
    const deepGuardPoints = [...islandZones, { point: bossGateGuess, radiusTiles: 2 }];
    let deepWater = placeDeepWater(
      grid,
      deepConfig,
      { rects: [boss.interior], points: deepGuardPoints, cells: deepGuard },
      spawn,
    );
    let sea: SeaResult | null = null;
    if (seaBand && seaCarve) {
      // 深海：海带里的海水格（不含穿海涉水路线与保护点），离最近非水格隔着 ≥ 环宽 格水；随后统一可达校验。
      const seaZone = new Uint8Array(seaCarve.zone);
      for (let index = 0; index < seaZone.length; index += 1) {
        if (wadingRoutes[index]) seaZone[index] = 0;
        const x = index % grid.widthTiles;
        const y = (index - x) / grid.widthTiles;
        if (seaZone[index] && deepGuardPoints.some((zone) => Math.abs(zone.point.xTiles - x) <= zone.radiusTiles + deepConfig.protectBufferTiles && Math.abs(zone.point.yTiles - y) <= zone.radiusTiles + deepConfig.protectBufferTiles)) seaZone[index] = 0;
      }
      placeSeaDeep(grid, seaZone, deepConfig.minShallowRingTiles, deepConfig.minBlockTiles);
      const repair = ensureReachableAroundDeepWater(grid, spawn, deepConfig);
      deepWater = {
        ...deepWater,
        repairs: deepWater.repairs + repair.repairs,
        repairedTiles: deepWater.repairedTiles + repair.repairedTiles,
        abandoned: deepWater.abandoned || repair.abandoned,
      };
      let seaDeep = 0;
      let lakeDeep = 0;
      for (let index = 0; index < seaCarve.zone.length; index += 1) {
        const x = index % grid.widthTiles;
        if (grid.cellAt(x, (index - x) / grid.widthTiles) !== CELL_DEEP_WATER) continue;
        if (seaCarve.zone[index]) seaDeep += 1;
        else lakeDeep += 1;
      }
      deepWater = { ...deepWater, deepTiles: lakeDeep };
      sea = {
        side: seaBand.side,
        depthTiles: seaBand.depthTiles,
        zoneTiles: seaCarve.zoneTiles,
        deepTiles: seaDeep,
        reefs: seaCarve.reefs,
        accessRoutes: seaCarve.accessTargets.length,
      };
    }
    const finalCounts = grid.counts();
    hydrology = {
      ...hydrology,
      waterRatio: (finalCounts.shallowWaterTiles + finalCounts.deepWaterTiles) / (grid.widthTiles * grid.heightTiles),
      deepWater,
      sea,
    };
  }
  // 距离场只在这里计算一次：主题/地表都读取清理与补岸线后的同一份水位快照。
  const distToWaterField = distToWater(grid, waterSourcePoints(grid));
  const themes: ThemeDistribution = usedFallback
    ? { widthTiles: grid.widthTiles, heightTiles: grid.heightTiles, regions: [], cells: new Uint8Array(grid.widthTiles * grid.heightTiles).fill(255) }
    : distributeThemes(grid, config, rng);
  const surface = usedFallback
    ? emptyBiomeSurfacePlan(grid.widthTiles, grid.heightTiles)
    : planBiomeSurfaces(grid, themes, distToWaterField, config, rng);

  for (const node of nodes) {
    const open = countOpenTiles(grid, node.interior);
    const ratio = node.interior.widthTiles * node.interior.heightTiles > 0
      ? open / (node.interior.widthTiles * node.interior.heightTiles)
      : 0;
    if (ratio < config.minNodeOpenRatio) {
      failures.push(`${node.id} 可行走比例 ${ratio.toFixed(2)} 低于门槛 ${config.minNodeOpenRatio}`);
    }
  }

  // Boss 场入口 = Boss 腔南侧边缘最近的可行走格；击败 Boss 后出口在这里生成（D29）。
  const bossGate = nearestFloorPoint(grid, offset(boss.center, 0, boss.radiusTiles), config.marginTiles);

  const required = [
    { label: 'Boss 场入口', ...bossGate },
  ];
  const report = validateConnectivity(grid, { label: '出生安全腔出生点', ...spawn }, required);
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
    distToWater: distToWaterField,
    themes,
    surface,
    caves,
    spawn,
    bossGate,
    failures: [...failures, ...report.failures],
    reachableTiles: report.reachableTiles,
    mask,
    usedFallback,
  };
}

function placementRules(config: LayerOneMapConfig) {
  const footprint = config.placement.footprintTiles;
  const rule = (
    kind: PlacementRule['kind'],
    footprintTiles: number,
    options: Partial<Omit<PlacementRule, 'kind' | 'footprintTiles'>> = {},
  ): PlacementRule => ({
    kind,
    footprintTiles,
    footprintWalkable: options.footprintWalkable ?? true,
    requireFloor: options.requireFloor ?? false,
    minSpawnDistancePx: options.minSpawnDistancePx ?? 0,
    allowSameKindOverlap: options.allowSameKindOverlap ?? false,
  });
  return {
    spawn: rule('spawn', config.placement.spawnClearanceTiles, { footprintWalkable: false }),
    boss: rule('boss', footprint.boss),
    exit: rule('exit', footprint.exit, { requireFloor: true }),
    exitRelaxed: rule('exit', footprint.exit),
    enemy: rule('enemy', footprint.enemy, { minSpawnDistancePx: config.placement.spawnEnemyExclusionPx }),
    prop: rule('prop', footprint.prop, { requireFloor: true }),
    resource: rule('resource', footprint.resource, { requireFloor: true }),
    // 装饰不是实体：只检查锚点格；体型方块只用于和异类内容互相避让，同类装饰可以成簇。
    decor: rule('decor', footprint.decor, { footprintWalkable: false, requireFloor: true, allowSameKindOverlap: true }),
  } as const;
}

type PlacementRules = ReturnType<typeof placementRules>;

/**
 * 内容落位（检查点 4a）：所有内容共用一张占用图，按「出生空位 → Boss 落点 → 出口 → 桃金 → 支路末端内容 →
 * 遭遇 → 交互物 → 资源 → 装饰」的顺序落位；每类按体型方块检查可走/可达，敌人额外避开出生安全腔（I40），
 * 异类方块互不相交（I28）。各类仍用各自的派生随机流，因此同 seed 完全复现。
 */
function finalize(config: LayerOneMapConfig, seed: number, candidate: Candidate, attempts: number): LayerOneMapResult {
  const rules = placementRules(config);
  const query: PlacementQuery = {
    grid: candidate.grid,
    mask: candidate.mask,
    spawn: candidate.spawn,
    tileSize: config.tileSize,
  };
  const occupancy = new ContentOccupancy(candidate.grid.widthTiles, candidate.grid.heightTiles);
  place(occupancy, candidate.spawn, rules.spawn);

  const bossNode = nodeByRole(candidate.nodes, 'boss');
  const bossSpawn = place(
    occupancy,
    nearestPlaceable(query, occupancy, bossNode.interior, bossNode.center, rules.boss) ?? bossNode.center,
    rules.boss,
  );
  // §13#8：出口在 Boss 战区域内；优先 3×3 地面，退一步允许浅水，再不行才退回 Boss 场入口（只出现在无解的极端图）。
  const exitCell =
    nearestPlaceable(query, occupancy, bossNode.interior, bossSpawn, rules.exit) ??
    nearestPlaceable(query, occupancy, bossNode.interior, bossSpawn, rules.exitRelaxed) ??
    candidate.bossGate;
  const exit = place(occupancy, exitCell, rules.exit);

  const specialEncounter = placeSpecialEncounter(config, candidate, query, occupancy, rules, mixSeeds(seed, SPECIAL_PICK_SALT));
  // 支路末端内容点：每条支路强制绑定一个资源/遭遇/装饰点（V1.0 §3.5「死路必须有内容」）；桃金占用的末端标 special。
  const tipContents = placeTipContents(
    config,
    candidate,
    query,
    occupancy,
    rules,
    mixSeeds(seed, TIP_CONTENT_PICK_SALT),
    specialEncounter,
  );
  const encounters = pickEncounters(config, candidate, query, occupancy, rules.enemy, mixSeeds(seed, ENEMY_PICK_SALT));
  const props = pickProps(config, candidate, query, occupancy, rules.prop, mixSeeds(seed, PROP_PICK_SALT));
  const resourcePoints = pickContentCells(
    config,
    candidate,
    query,
    occupancy,
    rules.resource,
    config.content.resourcePointsPerThousandTiles,
    mixSeeds(seed, RESOURCE_PICK_SALT),
    ['hub', 'minor'],
  );
  const decorRng = new SeededRng(mixSeeds(seed, DECOR_PICK_SALT + 1));
  const decorCells = pickClusteredDecorCells(config, candidate, query, occupancy, rules.decor, mixSeeds(seed, DECOR_PICK_SALT));

  // I13：正式设计 1.1 删除地图补给点/补给箱/治疗点，不再生成 supply_station 放置与 supply_points。
  // I28：交互物按面积/主题生成（prop_），不再由 GameScene 在前六个遭遇点硬塞。
  const objectPlacements: ObjectPlacement[] = [
    ...props.map(
      (prop): ObjectPlacement => ({
        instance_id: prop.instanceId,
        definition_id: prop.objectId,
        x_tiles: prop.point.xTiles,
        y_tiles: prop.point.yTiles,
      }),
    ),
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
    exit: pointToLevel(exit),
    goal: pointToLevel(bossSpawn),
    object_placements: objectPlacements,
    encounters: [
      ...encounters,
      ...tipEncounters,
      ...(specialEncounter ? [encounterDefinitionOf(specialEncounter)] : []),
    ],
    supply_points: [],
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
    nodes: candidate.nodes,
    routes: candidate.routes,
    trunkSpines: candidate.trunkSpines,
    branches: candidate.branches,
    branchTips: candidate.branchTips,
    tipContents,
    hydrology: candidate.hydrology,
    distToWater: candidate.distToWater,
    themes: candidate.themes,
    surface: candidate.surface,
    encounters: [...encounters, ...tipEncounters],
    resourcePoints: [...resourcePoints, ...tipResources],
    exit,
    bossSpawn,
    specialEncounter,
    props,
    caves: candidate.caves,
    failures: candidate.failures,
    reachableTiles: candidate.reachableTiles,
    walkableRatio: counts.walkableTiles / (config.widthTiles * config.heightTiles),
    counts,
  };
}

function encounterDefinitionOf(special: SpecialEncounter): EncounterDefinition {
  return {
    encounter_id: special.encounter_id,
    enemy_ids: [...special.enemy_ids],
    x_tiles: special.x_tiles,
    y_tiles: special.y_tiles,
    repeatable: special.repeatable,
  };
}

function inRect(rect: TileRect, point: TilePoint): boolean {
  return (
    point.xTiles >= rect.xTiles && point.yTiles >= rect.yTiles &&
    point.xTiles < rect.xTiles + rect.widthTiles && point.yTiles < rect.yTiles + rect.heightTiles
  );
}

/** 节点内的普通内容格：地面、离腔体中心至少 minDistanceFromCenter（曼哈顿），与旧 pickCells 口径一致。 */
function interiorCellFilter(candidate: Candidate, interior: TileRect, minDistanceFromCenter: number) {
  const center = rectCenter(interior);
  return (cell: TilePoint): boolean =>
    candidate.grid.cellAt(cell.xTiles, cell.yTiles) === CELL_FLOOR &&
    Math.abs(cell.xTiles - center.xTiles) + Math.abs(cell.yTiles - center.yTiles) >= minDistanceFromCenter;
}

/**
 * 按节点配额落位；某节点放不下（例如大半落在出生安全腔里）时，差额按节点面积从大到小挪到其他宿主节点，
 * 保证按面积推导的总数不因安全区/体型约束而悄悄变少（实在没有合法格才会不足额）。
 */
function placeByQuota(
  hostNodes: readonly LayerOneNodeResult[],
  quota: ReadonlyMap<string, number>,
  pick: (node: LayerOneNodeResult, count: number) => TilePoint[],
): Array<{ node: LayerOneNodeResult; cell: TilePoint }> {
  const placed: Array<{ node: LayerOneNodeResult; cell: TilePoint }> = [];
  let deficit = 0;
  for (const node of hostNodes) {
    const wanted = quota.get(node.id) ?? 0;
    if (wanted <= 0) continue;
    const cells = pick(node, wanted);
    for (const cell of cells) placed.push({ node, cell });
    deficit += wanted - cells.length;
  }
  if (deficit <= 0) return placed;
  const byArea = [...hostNodes].sort(
    (a, b) => b.interior.widthTiles * b.interior.heightTiles - a.interior.widthTiles * a.interior.heightTiles || a.id.localeCompare(b.id),
  );
  for (const node of byArea) {
    if (deficit <= 0) break;
    const cells = pick(node, deficit);
    for (const cell of cells) placed.push({ node, cell });
    deficit -= cells.length;
  }
  return placed;
}

/**
 * 敌人遭遇点按节点面积分配：总条数由「每千格密度」推导，再按各节点内壁面积做最大余数法，
 * Boss 腔额外拿到 `bossFieldEnemies` 条。落位按敌人体型方块、出生安全腔与跨类型占用检查（I28/I40）。
 */
function pickEncounters(
  config: LayerOneMapConfig,
  candidate: Candidate,
  query: PlacementQuery,
  occupancy: ContentOccupancy,
  rule: PlacementRule,
  rngSeed: number,
): EncounterDefinition[] {
  const rng = new SeededRng(rngSeed);
  const hostNodes = candidate.nodes.filter((node) => node.role !== 'supply');
  const exploratory = layerOneDensityCount(config, config.content.enemiesPerThousandTiles);
  const quota = allocateByArea(hostNodes, exploratory);
  const boss = nodeByRole(candidate.nodes, 'boss');
  quota.set(boss.id, (quota.get(boss.id) ?? 0) + config.content.bossFieldEnemies);

  const placed = placeByQuota(hostNodes, quota, (node, count) =>
    pickPlaceableCells(query, occupancy, node.interior, count, rule, rng, interiorCellFilter(candidate, node.interior, 3)),
  );
  const perNode = new Map<string, number>();
  return placed.map(({ node, cell }, rotation) => {
    const index = (perNode.get(node.id) ?? 0) + 1;
    perNode.set(node.id, index);
    return {
      encounter_id: `enc_${node.id}_${index}`,
      enemy_ids: [config.enemies.enemyIds[rotation % config.enemies.enemyIds.length] ?? 'glow_beetle'],
      x_tiles: cell.xTiles,
      y_tiles: cell.yTiles,
      repeatable: false,
    };
  });
}

/** I28：交互物按面积配额落在 hub/minor 探索腔，对象按落点生态主题的权重池抽取。 */
function pickProps(
  config: LayerOneMapConfig,
  candidate: Candidate,
  query: PlacementQuery,
  occupancy: ContentOccupancy,
  rule: PlacementRule,
  rngSeed: number,
): PropPlacement[] {
  const rng = new SeededRng(rngSeed);
  const hostNodes = candidate.nodes.filter((node) => node.role === 'hub' || node.role === 'minor');
  const quota = allocateByArea(hostNodes, layerOneDensityCount(config, config.interactables.perThousandTiles));
  const placed = placeByQuota(hostNodes, quota, (node, count) =>
    pickPlaceableCells(query, occupancy, node.interior, count, rule, rng, interiorCellFilter(candidate, node.interior, 2)),
  );
  const pools = config.interactables.themePools;
  return placed.map(({ cell }, index) => {
    const theme = getThemeAt(candidate.themes, cell.xTiles, cell.yTiles);
    const pool = (theme ? pools[theme] : undefined) ?? pools.default;
    return {
      instanceId: `prop_${index + 1}`,
      objectId: pickWeightedObject(pool, rng) ?? pickWeightedObject(pools.default, rng) ?? 'spring',
      point: cell,
      theme,
    };
  });
}

function pickClusteredDecorCells(
  config: LayerOneMapConfig,
  candidate: Candidate,
  query: PlacementQuery,
  occupancy: ContentOccupancy,
  rule: PlacementRule,
  rngSeed: number,
): TilePoint[] {
  const rng = new SeededRng(rngSeed);
  const hostNodes = candidate.nodes.filter((node) => node.role === 'hub' || node.role === 'minor');
  const quota = allocateByArea(hostNodes, layerOneDensityCount(config, config.content.decorPerThousandTiles));
  const cells: TilePoint[] = [];
  const accept = (point: TilePoint): boolean => {
    if (!canPlace(query, occupancy, point, rule)) return false;
    cells.push(place(occupancy, point, rule));
    return true;
  };
  const scanFill = (node: LayerOneNodeResult, wanted: number): number => {
    let added = 0;
    for (let y = node.interior.yTiles; y < node.interior.yTiles + node.interior.heightTiles && added < wanted; y += 1) {
      for (let x = node.interior.xTiles; x < node.interior.xTiles + node.interior.widthTiles && added < wanted; x += 1) {
        if (accept({ xTiles: x, yTiles: y })) added += 1;
      }
    }
    return added;
  };
  let deficit = 0;
  for (const node of hostNodes) {
    const wanted = quota.get(node.id) ?? 0;
    if (wanted <= 0) continue;
    const clusters = candidate.surface.decorClusters.filter((cluster) => inRect(node.interior, cluster.point));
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
          const point = { xTiles: x, yTiles: y };
          if (!inRect(node.interior, point) || !canPlace(query, occupancy, point, rule)) continue;
          nearby.push(point);
        }
      }
      nearby.sort((a, b) =>
        Math.abs(a.xTiles - cluster.point.xTiles) + Math.abs(a.yTiles - cluster.point.yTiles) -
        Math.abs(b.xTiles - cluster.point.xTiles) - Math.abs(b.yTiles - cluster.point.yTiles),
      );
      for (const point of nearby.slice(0, clusterSize)) {
        if (cells.length - before >= wanted) break;
        accept(point);
      }
    }
    const missing = wanted - (cells.length - before);
    if (missing > 0) deficit += missing - scanFill(node, missing);
  }
  for (const node of hostNodes) {
    if (deficit <= 0) break;
    deficit -= scanFill(node, deficit);
  }
  return cells;
}

function decorDefinitionFor(candidate: Candidate, point: TilePoint, rng: SeededRng): string {
  const surface = biomeSurfaceAt(candidate.surface, point.xTiles, point.yTiles);
  const theme = getThemeAt(candidate.themes, point.xTiles, point.yTiles);
  let pool: readonly string[] = DECOR_OBJECT_IDS;
  // I29：正式图不再有沙滩地表，旧「沙滩配骨堆/残骸」分支随之删除。
  if (surface === 'grass' || surface === 'moss') pool = ['glow_mushroom', 'crystal_cluster', 'ancient_rubble'];
  else if (theme === 'underground_water') pool = ['crystal_cluster', 'metal_scrap', 'ancient_rubble'];
  return rng.pick(pool) ?? 'crystal_cluster';
}

/** 资源点只落在探索节点；按资源体型、跨类型占用检查，且必须从出生点可达。 */
function pickContentCells(
  config: LayerOneMapConfig,
  candidate: Candidate,
  query: PlacementQuery,
  occupancy: ContentOccupancy,
  rule: PlacementRule,
  perThousandTiles: number,
  rngSeed: number,
  roles: readonly NodeRole[],
): TilePoint[] {
  const rng = new SeededRng(rngSeed);
  const hostNodes = candidate.nodes.filter((node) => roles.includes(node.role));
  const quota = allocateByArea(hostNodes, layerOneDensityCount(config, perThousandTiles));
  return placeByQuota(hostNodes, quota, (node, count) =>
    pickPlaceableCells(query, occupancy, node.interior, count, rule, rng, interiorCellFilter(candidate, node.interior, 2)),
  ).map(({ cell }) => cell);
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
 * I24：桃金史莱姆每局一只，在「能放下敌人体型、在出生安全腔外」的支路末端里按种子抽一个。
 * 回退布局没有支路时，取 hub/minor 探索腔中从出生点步行距离最远的可放格（工程值，登记于问题清单 §6）。
 */
function placeSpecialEncounter(
  config: LayerOneMapConfig,
  candidate: Candidate,
  query: PlacementQuery,
  occupancy: ContentOccupancy,
  rules: PlacementRules,
  rngSeed: number,
): SpecialEncounter | null {
  const rng = new SeededRng(rngSeed);
  const base = {
    encounter_id: config.specialEnemy.encounterId,
    enemy_ids: [config.specialEnemy.enemyId],
    repeatable: false,
  };
  const options: Array<{ tipIndex: number; point: TilePoint }> = [];
  candidate.branchTips.forEach((tip, tipIndex) => {
    const point = pickTipContentPoint(query, occupancy, tip, config.branches.tipContentRadiusTiles, rules.enemy);
    if (point) options.push({ tipIndex, point });
  });
  const chosen = rng.pick(options);
  if (chosen) {
    place(occupancy, chosen.point, rules.enemy);
    return { ...base, x_tiles: chosen.point.xTiles, y_tiles: chosen.point.yTiles, placement: 'branch_tip', tipIndex: chosen.tipIndex };
  }

  const walk = distToWater(candidate.grid, [candidate.spawn]);
  let best: TilePoint | null = null;
  let bestDistance = -1;
  for (const node of candidate.nodes) {
    if (node.role !== 'hub' && node.role !== 'minor') continue;
    for (let y = node.interior.yTiles; y < node.interior.yTiles + node.interior.heightTiles; y += 1) {
      for (let x = node.interior.xTiles; x < node.interior.xTiles + node.interior.widthTiles; x += 1) {
        const distance = walk.distanceAt(x, y);
        if (distance <= bestDistance) continue;
        const cell = { xTiles: x, yTiles: y };
        if (!canPlace(query, occupancy, cell, rules.enemy)) continue;
        best = cell;
        bestDistance = distance;
      }
    }
  }
  if (!best) return null;
  place(occupancy, best, rules.enemy);
  return { ...base, x_tiles: best.xTiles, y_tiles: best.yTiles, placement: 'farthest_reachable', tipIndex: null };
}

/**
 * 支路末端内容点：每条支路强制绑定一个资源/遭遇/装饰点（V1.0 §3.5「死路必须有内容」）。
 * 在末端小腔内按对应内容的体型规则搜索；遭遇点放不下（太窄或离出生点太近）时改放资源，仍无合法格就留空。
 */
function placeTipContents(
  config: LayerOneMapConfig,
  candidate: Candidate,
  query: PlacementQuery,
  occupancy: ContentOccupancy,
  rules: PlacementRules,
  rngSeed: number,
  special: SpecialEncounter | null,
): BranchTipContent[] {
  const rng = new SeededRng(rngSeed);
  const contents: BranchTipContent[] = [];
  const kinds: BranchTipContentKind[] = ['resource', 'encounter', 'decor'];
  const ruleFor = (kind: BranchTipContentKind): PlacementRule =>
    kind === 'encounter' ? rules.enemy : kind === 'decor' ? rules.decor : rules.resource;
  for (let index = 0; index < candidate.branchTips.length; index += 1) {
    const tip = candidate.branchTips[index];
    if (!tip) continue;
    if (special && special.tipIndex === index) {
      contents.push({ tipIndex: index, point: { xTiles: special.x_tiles, yTiles: special.y_tiles }, kind: 'special' });
      continue;
    }
    let kind = kinds[index % kinds.length] ?? 'resource';
    let point = pickTipContentPoint(query, occupancy, tip, config.branches.tipContentRadiusTiles, ruleFor(kind));
    if (!point && kind === 'encounter') {
      kind = 'resource';
      point = pickTipContentPoint(query, occupancy, tip, config.branches.tipContentRadiusTiles, ruleFor(kind));
    }
    if (point) {
      place(occupancy, point, ruleFor(kind));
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
 * 在末端小腔内找一个满足落位规则的格作为内容点：优先末端点本身，否则在搜索半径内由内向外逐圈搜索。
 * 找不到就返回 null（这条支路没有该类内容点，但不会导致生成失败）。
 */
function pickTipContentPoint(
  query: PlacementQuery,
  occupancy: ContentOccupancy,
  tip: TilePoint,
  radius: number,
  rule: PlacementRule,
): TilePoint | null {
  if (canPlace(query, occupancy, tip, rule)) return tip;
  for (let r = 1; r <= radius; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const cell = { xTiles: tip.xTiles + dx, yTiles: tip.yTiles + dy };
        if (canPlace(query, occupancy, cell, rule)) return cell;
      }
    }
  }
  return null;
}

/**
 * 从 target 起找最近的可行走格：节点位置随机后，固定偏移可能落在岩壁或深水上，
 * 因此关键点位（出生点/Boss 入口）一律按「就近吸附到地板」处理。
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
