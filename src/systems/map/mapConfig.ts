import { TILE_SIZE } from '../../game/scaling';

/**
 * 第一层地图的统一配置入口：尺寸、节点（腔体宿主）角色与数量、通路拓扑、内容密度、水系与洞穴生长
 * 参数都只在这里定义。生成器、连通性校验、相机边界与场景接线一律从本配置取值，
 * 因此**算法里不允许出现地图尺寸或数量的字面量**，改口径只改这份配置。
 *
 * V1.0 口径（`docs/地图生成设定.md`）：固定的是「出生点 → 补给腔 → … → Boss 腔」这条逻辑关系与可达性，
 * 而不是地图上的固定坐标与笔直道路形状；节点位置、数量与连接走向由本局种子推导。
 */

/** 节点角色：补给腔（出生点所在）、主探索腔、Boss 腔、小型洞室。 */
export type NodeRole = 'supply' | 'hub' | 'boss' | 'minor';

/**
 * 单个角色的生成参数。
 * `radiusTiles` 是「节点中心到其腔体包围盒边」的距离区间，包围盒因此是 `2r+1` 见方；
 * 腔体配额由包围盒面积推导（见 `growthCarver.regionCaveBudgetFor`），所以改半径就等于改这个节点的大小。
 */
export interface NodeRoleSpec {
  readonly role: NodeRole;
  /** 该角色节点数量区间；`supply` 与 `boss` 必须是 `[1, 1]`，`minor` 的下限可以为 0。 */
  readonly count: readonly [number, number];
  readonly radiusTiles: readonly [number, number];
  /**
   * 仅 `minor` 使用：每个未被占用的候选格子开成小洞室的概率。
   * 小洞室数量因此随地图面积伸缩（格子多→候选多），换尺寸不需要重配数量；`count` 只作上下限。
   */
  readonly fillChance?: number;
}

/**
 * 特殊腔体类型（接口预留）：按 `weight` 在候选节点中抽取并挂到节点上，只影响尺寸与标记，
 * 不引入任何玩法分支。本轮 `specialMax = 0`，精英怪房间等正式内容再启用。
 */
export interface SpecialCaveType {
  readonly id: string;
  readonly weight: number;
  /** 相对宿主节点半径的倍率：大于 1 让特殊腔比同级普通腔更大。 */
  readonly radiusScale: number;
  /** 只允许挂到这些角色上。 */
  readonly roles: readonly NodeRole[];
}

export interface NodeLayoutConfig {
  readonly roles: readonly NodeRoleSpec[];
  /**
   * 任意两个节点中心之间的最小间距（格，切比雪夫）。候选格子按它铺，因此保证不重叠到吞掉邻腔，
   * 同时它决定单位面积能放下多少个节点——这就是「节点数量随地图面积伸缩」的入口。
   */
  readonly minNodeDistanceTiles: number;
  /**
   * 中心在候选格子里的抖动比例（0..0.4）。格子边长 = minNodeDistanceTiles × (1 + 2×比例)，
   * 所以任意抖动组合仍保证中心间距不小于 minNodeDistanceTiles；0 会让节点排成整齐网格，读起来像人工房。
   */
  readonly cellJitterRatio: number;
  /** 节点中心到地图实心边距之外再留的一圈余量，避免包围盒贴到图边缘。 */
  readonly edgePaddingTiles: number;
  /** 补给腔中心到 Boss 腔中心的最小距离（格），防止开局几步就撞 Boss。 */
  readonly minSpawnToBossTiles: number;
  /** 选 Boss 格子时，离最远距离多少个格以内都算「同样远」，从中再随机挑一个。 */
  readonly bossDistanceSlackTiles: number;
  /** 每张图最多挂几个特殊腔（0 = 不启用）。 */
  readonly specialMax: number;
  readonly specialCaves: readonly SpecialCaveType[];
}

export interface RouteGraphConfig {
  /**
   * 主干树（随机化 Prim）在评估「最近的已连接节点」时加的抖动（格，曼哈顿距离）。
   * 0 退化成最近邻树（每张图长得一样），越大越倾向连向远处的腔体，拓扑随种子变化。
   */
  readonly trunkJitterTiles: number;
  /** 生成树之外，每对满足距离条件的节点补一条环路边的概率。 */
  readonly loopEdgeChance: number;
  /** 环路边的最大中心距离（格），超过就不算「绕近路」。 */
  readonly loopMaxDistanceTiles: number;
  /**
   * 每 1000 格面积允许的环路边数量上限（V1.0 §3.4「适量环路」）。
   * 必须是面积推导而不是固定条数：写死数字的话，大图环路密度骤降，小图又变成一张网。
   */
  readonly loopsPerThousandTiles: number;
}

/**
 * 通道形状（Step C）：逐格决定直行还是转向，宽度在区间内随机游走，
 * 因此通道既不等宽也不是直角折线。消费方是 pathWalker.ts。
 */
export interface PathWalkerConfig {
  /** 通道宽度区间（含端点，格）；逐格 ±1 变化，所以同一条路上宽窄连续过渡。 */
  readonly widthTiles: readonly [number, number];
  /** 一次转向之后至少要直走的格数，防止每格一拐变成锯齿。 */
  readonly minStraightTiles: number;
  /** 连续直行超过该格数就强制转向——这是「不存在长直廊」的硬上限。 */
  readonly maxStraightTiles: number;
  /** 达到 minStraightTiles 之后每格发生转向的概率。 */
  readonly turnChance: number;
  /** 转向时走「侧向绕路」而不是「继续朝目标推进」的概率，控制整体弯曲幅度。 */
  readonly meanderChance: number;
  /** 每格发生宽度 ±1 变化的概率。 */
  readonly widthChangeChance: number;
  /** 距目标小于等于该格数时直奔目标收尾，避免在节点中心门口打转。 */
  readonly finalApproachTiles: number;
  /** 通道允许越出两端点包围盒的格数，决定绕路的最大幅度。 */
  readonly leewayTiles: number;
  /** 单条路径的步数预算 = 曼哈顿距离 × 该系数，超出后强制直穿收尾。 */
  readonly stepFactorLimit: number;
}

/**
 * 支路（Step D）：从通道骨架与腔体地板向外长出的窄裂隙，末端接一间小腔并强制绑定内容点。
 * 口径来自 V1.0 §3.3/§3.5：支路要有探索价值、死路必须有内容。通道形状复用 Step C 的
 * `carveNaturalRoute`（换成窄档宽度与更短的直段上限），末端小腔复用 Step A 的 `carveGrownCaves`。
 */
export interface BranchTipCaveBudget {
  readonly medium: readonly [number, number];
  readonly small: readonly [number, number];
  readonly rift: readonly [number, number];
}

export interface BranchConfig {
  /** 每 1000 格面积对应的支路条数（数量按面积推导，不写死条数）。 */
  readonly perThousandTiles: number;
  /** 通道骨架每走多少格取一个支路起点。 */
  readonly routeAnchorEveryTiles: number;
  /** 节点腔体地板每扫过多少格取一个支路起点。 */
  readonly caveAnchorEveryTiles: number;
  /** 支路从起点到末端的直线长度区间（格）。 */
  readonly lengthTiles: readonly [number, number];
  /** 支路宽度区间：窄档，走不出裂隙的支路不算支路。 */
  readonly widthTiles: readonly [number, number];
  readonly minStraightTiles: number;
  readonly maxStraightTiles: number;
  readonly turnChance: number;
  readonly meanderChance: number;
  readonly widthChangeChance: number;
  readonly finalApproachTiles: number;
  readonly leewayTiles: number;
  readonly stepFactorLimit: number;
  /** 末端小腔包围盒边长区间（奇数格，中心就是末端点）。 */
  readonly tipBoxTiles: readonly [number, number];
  readonly tipCave: BranchTipCaveBudget;
  /** 末端点离任何节点中心至少要超出其腔体半径这么多格，否则支路会变成「又连回大腔」的假死路。 */
  readonly minTipFromNodeTiles: number;
  /** 两条支路末端之间的最小切比雪夫间距，避免整片岩壁被同一处掏空。 */
  readonly minTipSpacingTiles: number;
  /** 末端内容点相对末端点的最大搜索半径（格）。 */
  readonly tipContentRadiusTiles: number;
}

export interface HydrologyConfig {
  readonly lakeCount: readonly [number, number];
  readonly lakeWidthTiles: readonly [number, number];
  readonly lakeHeightTiles: readonly [number, number];
  readonly lakeNoiseAmplitude: number;
  readonly shallowThreshold: number;
  readonly minFloorRatio: number;
  readonly maxWaterRatio: number;
  readonly lakeSpacingTiles: number;
  readonly shallowRingTiles: readonly [number, number];
  readonly waterwayCount: readonly [number, number];
  readonly waterwayWidthTiles: readonly [number, number];
  readonly waterwayMaxLengthTiles: number;
  /** 1.3 先行（用户 2026-11-28 09:47）：大水体内的深水。全部是工程值，见 deepWater.ts 与问题清单 §6。 */
  readonly deepWater: DeepWaterConfig;
  /** 地下海（用户 2026-11-28 09:51 批准）：每张图一侧的海带。全部是工程值，见 undergroundSea.ts 与问题清单 §6。 */
  readonly sea: SeaConfig;
}

/** 地下海参数（工程值，待实玩调；主对话 09:51 给的数）。深海外侧浅水环宽沿用 deepWater.minShallowRingTiles。 */
export interface SeaConfig {
  readonly enabled: boolean;
  /** 选到左/右边时海岸线基准深度（格，从地图边算起）。 */
  readonly depthTilesLeftRight: readonly [number, number];
  /** 选到上/下边时海岸线基准深度（格）。 */
  readonly depthTilesTopBottom: readonly [number, number];
  /** 海岸线噪声幅度（± 格）与沿边噪声尺度。 */
  readonly coastAmplitudeTiles: number;
  readonly coastNoiseScale: number;
  /** 贴岸礁石数量、半径与离两端的留白。 */
  readonly reefCount: readonly [number, number];
  readonly reefRadiusTiles: readonly [number, number];
  readonly reefEndPaddingTiles: number;
  /** 从离海最近的节点挖到海岸的通道数，以及通道之间沿边方向的最小间距。 */
  readonly accessRoutes: number;
  readonly accessRouteSpacingTiles: number;
  /**
   * 节点放置额外让出的厚度（格）：节点腔半径可达 24，只让海带厚度时大腔会把海岸线压成岬角甚至截断。
   * 上下边单独取小值：144 格高的图再多让就少一整行节点格（节点 21→13、可走率 0.40→0.34，11-28 实测）。
   */
  readonly nodeClearanceTiles: number;
  readonly nodeClearanceTilesTopBottom: number;
  /** 海岸线绕开保护区（节点腔/支路末端）时多留的肩宽（格）。 */
  readonly headlandShoulderTiles: number;
}

/**
 * 深水生成参数（工程值，待实玩调；用户 11-28 09:47 批准规则、主对话给的数）。
 * 深水只在大水体里、四周至少一圈浅水、主路永不需要结冰（深水当不可走做可达校验并清通道）。
 */
export interface DeepWaterConfig {
  readonly enabled: boolean;
  /** 4 连通水体里能放下的全水正方形边长下限；达不到的水体不放深水。 */
  readonly minSquareTiles: number;
  /** 深水外侧浅水环的最小宽度（格）：深水离最近非水格的切比雪夫距离 ≥ 此值＋1。 */
  readonly minShallowRingTiles: number;
  /** 深水块必须能容纳的方块边长；容不下的碎块退回浅水。 */
  readonly minBlockTiles: number;
  /** 单片水体深水格占比上限。 */
  readonly maxBodyRatio: number;
  /** 保护区/穿湖涉水路线外扩多少格内不放深水。 */
  readonly protectBufferTiles: number;
  /** 可达修复清出的浅水通道宽度（格）。 */
  readonly repairChannelTiles: number;
  /** 可达修复轮数上限；超过就撤销全部深水（保守兜底）。 */
  readonly maxRepairRounds: number;
}

export interface LakeConfig {
  readonly hydrology: HydrologyConfig;
}

export interface TerrainNoiseConfig {
  readonly seedSalt: number;
  readonly lakeScale: number;
  readonly waterwayScale: number;
  readonly ecologyScale: number;
  readonly ecologyDetailScale: number;
  readonly octaves: number;
  readonly persistence: number;
}

export interface CaveRelaxationConfig {
  readonly maxIsolatedWallTiles: number;
  readonly minWalkableNeighbours: number;
}

export interface EcologyConfig {
  readonly mossThreshold: number;
  readonly grassThreshold: number;
  // I29 / 设计 1.1 §8：水边直接接草/岩，不铺沙滩；旧 beachWidthTiles 已删除，只保留距水湿度场。
  /** tbd / D42：湿度归一化距离尺度（格）；达到该距离后湿度为 0。 */
  readonly waterDistanceScaleTiles: number;
  /** tbd / D42：湿度对 coarse/fine 生态噪声的最大加权值。 */
  readonly waterMoistureWeight: number;
  readonly themeRegionCount: readonly [number, number];
  readonly themeRadiusTiles: readonly [number, number];
  readonly themeNoiseAmplitude: number;
  readonly decorClusterRadiusTiles: readonly [number, number];
  readonly decorClusterSize: readonly [number, number];
  /**
   * 用户反馈修复（2026-11-27）：同一簇内相邻装饰点的最小切比雪夫间距（格）。
   * 之前 pickClusteredDecorCells 按离簇心最近优先选格，没有间距限制，墙根窄道里会选出贴在一起的一长排晶簇；
   * 现在同簇内新选格必须离已选格 ≥ 此距离，强制在候选格范围内分散开。
   */
  readonly decorMinSpacingTiles: number;
}

/** M3（玩法与生态升级提案 §3 M3）：油洼/渗油岩缝的生成器摆放参数。 */
export interface OilPoolPlacementConfig {
  /** 每个 dark_rock 主题区域尝试生成的油洼片数区间。 */
  readonly poolsPerRegion: readonly [number, number];
  /** 单片油洼的目标地面格数区间（连通地面格的 BFS 生长目标）。 */
  readonly poolSizeTiles: readonly [number, number];
  /** 离出生点的最小像素距离；油洼种子格必须满足。 */
  readonly minDistanceFromSpawnPx: number;
}

/** M3+：生成器摆放的生态元素集中配置（油洼/M9 菌丛/M10 湿地未来可挂同一处）。 */
export interface EcologyFeaturesConfig {
  readonly oilPools: OilPoolPlacementConfig;
  /** M9（玩法与生态升级提案 §3 M9）：菌丛摆放——菌林主题每区域成丛的可燃对象（沿用 flammable_vine 定义与图）。 */
  readonly fungusClumps: FungusClumpPlacementConfig;
  /** M10（玩法与生态升级提案 §3 M10）：湿地格摆放——距水 ≤ wetlandDistanceTiles 的地下水域主题可走地面格。 */
  readonly wetland: WetlandPlacementConfig;
}

/** M9：可燃菌丛摆放参数。 */
export interface FungusClumpPlacementConfig {
  /** 每个 luminous_fungus 主题区域尝试生成的菌丛数量区间。 */
  readonly clumpsPerRegion: readonly [number, number];
  /** 单丛包含的可燃对象数量区间。 */
  readonly clumpSize: readonly [number, number];
  /** 丛心（种子格）之间的最小切比雪夫间距（格）。 */
  readonly clumpMinSpacingTiles: number;
}

/** M10：湿地格摆放参数（反应倍率见 ECOLOGY_REACTION_CONFIG.wetland）。 */
export interface WetlandPlacementConfig {
  /** 湿地占据的地下水域主题格：距水 ≤ 此距离（格，沿用 distToWater 的 4 邻域 BFS 距离）且可走才标记。 */
  readonly wetlandDistanceTiles: number;
}

/** M11（玩法与生态升级提案 §3 M11）：遭遇集中成房间——把部分散落单只遭遇改成按主题配敌人的聚簇。 */
export interface EncounterRoomsConfig {
  /** 每个 hub 腔尝试生成的遭遇房间数量区间。 */
  readonly roomsPerHub: readonly [number, number];
  /** 每个 minor 腔尝试生成的遭遇房间数量区间（下限可以是 0）。 */
  readonly roomsPerMinor: readonly [number, number];
  /** 单个房间的敌人数量区间。 */
  readonly roomSize: readonly [number, number];
  /** 房间内敌人散布半径（格，切比雪夫），敌人都落在房间锚点这个半径内。 */
  readonly roomEnemySpreadTiles: number;
  /** 房间吸纳剩余敌人预算之后，散落单只遭遇的数量上限（不再按面积线性增长）。 */
  readonly scatteredEncounters: number;
}

/** M4（玩法与生态升级提案 §3 M4，解决 I50）：Boss 腔保证油池 + 预置场地投射器。 */
export interface BossArenaConfig {
  /** Boss 腔保证生成的油池目标地面格数区间（独立于 ecologyFeatures.oilPools 的 hub/minor 片）。 */
  readonly oilPoolTiles: readonly [number, number];
  /** 场地投射器到 Boss 落点的目标距离区间（格）。 */
  readonly launcherDistanceTiles: readonly [number, number];
  /** 场地投射器是否要求到 Boss 落点的格子视线畅通（hasLineOfSight）。 */
  readonly requireLineOfSight: boolean;
}

/** 内容密度按地图面积推导，因此换尺寸不需要换一批常量。 */
export interface ContentDensity {
  /** 每 1000 格地图面积对应的敌人遭遇点数量（探索节点）。 */
  readonly enemiesPerThousandTiles: number;
  readonly decorPerThousandTiles: number;
  readonly resourcePointsPerThousandTiles: number;
  /** Boss 腔固定遭遇点数量，不随面积伸缩。 */
  readonly bossFieldEnemies: number;
}

export interface EnemyDistribution {
  readonly enemyIds: readonly string[];
}

/**
 * 检查点 4a（I28/I40/I10）：内容落位规则。全部为工程值（设计 1.1 §8「关键空间按玩家/敌人/Boss 碰撞体检查」），
 * 登记在 docs/实现问题清单.md §6，可直接调参。
 */
export interface ContentPlacementConfig {
  /**
   * I40：出生安全腔——任何敌人（含桃金、支路遭遇、Boss 场遭遇）的出生格中心到玩家出生格中心的最小像素距离。
   * 取值须 ≥ 全部敌人中最大的「索敌距离 + 敌人碰撞半径 + 玩家碰撞体半对角」，由测试按 enemies.json 实际数据校验。
   */
  readonly spawnEnemyExclusionPx: number;
  /** 出生点周围留给玩家的空方块半径（格）；任何内容都不得落入。 */
  readonly spawnClearanceTiles: number;
  /** 体型落位半径（格，Chebyshev）：锚点为中心的 (2r+1)² 方块。由测试按碰撞体实际尺寸校验下限。 */
  readonly footprintTiles: {
    readonly enemy: number;
    readonly boss: number;
    readonly exit: number;
    readonly prop: number;
    readonly resource: number;
    readonly decor: number;
  };
}

export interface WeightedObjectSpec {
  readonly objectId: string;
  readonly weight: number;
}

/** I28：交互物（机关/可燃物/金属件）按面积与生态主题生成，取代旧「前六个遭遇点硬塞 formalProps」。 */
export interface InteractableConfig {
  /** 每 1000 格地图面积对应的交互物数量（只落在 hub/minor 探索腔，不进出生腔与 Boss 腔）。 */
  readonly perThousandTiles: number;
  /** 按落点所在生态主题选对象；不在任何主题内的格用 default。 */
  readonly themePools: Readonly<Record<'dark_rock' | 'luminous_fungus' | 'underground_water' | 'default', readonly WeightedObjectSpec[]>>;
}

/** 桃金史莱姆每局多只，优先落在种子决定的可达支路末端（设计 1.6 §7）。 */
export interface SpecialEnemyConfig {
  readonly enemyId: string;
  /** 遭遇 ID 前缀；实际 ID 为 `${encounterId}_1` … `${encounterId}_N`。 */
  readonly encounterId: string;
  /** 每局生成数量；每只都必掉自己的特殊奖励。 */
  readonly count: number;
}

/** 团块状腔体（大/中/小）的生长参数。 */
export interface BlobGrowthSpec {
  /** 单个节点里该类腔体的数量上限（配额还会再按面积收缩）。 */
  readonly count: readonly [number, number];
  /** 单个腔体的目标地板格数区间（只作上限，不作下限）。 */
  readonly targetTiles: readonly [number, number];
  /** 生长过程中额外开出的支洞数量区间。 */
  readonly branches: readonly [number, number];
  /** 每开出这么多格尝试一次支洞。 */
  readonly branchEveryCarvedTiles: number;
  /** 边缘格被接受的概率：低于 1 才留下凹凸轮廓。 */
  readonly growChance: number;
}

/** 裂隙（长宽比很大的窄缝）的生长参数。 */
export interface RiftGrowthSpec {
  readonly count: readonly [number, number];
  /** 折线段数区间，每段走 1～3 格。 */
  readonly segments: readonly [number, number];
  /** 每段结束后换到垂直方向的概率。 */
  readonly turnChance: number;
  /** 每格向侧向加宽一格的概率。 */
  readonly widenChance: number;
}

/** 洞穴主体（生长层）参数，消费方是 growthCarver.ts。 */
export interface CaveGrowthConfig {
  /** 单节点计划挖开的地板比例（相对节点内壁面积），用于把数量区间换算成实际配额。 */
  readonly floorTargetRatio: number;
  /** 腔体种子之间的最小切比雪夫间距。 */
  readonly seedMinDistanceTiles: number;
  /** 找种子时的拒绝采样次数，超出后取当前最远的候选点。 */
  readonly seedAttempts: number;
  /**
   * 生长收尾时填掉「四周一律是地板、且不超过该格数」的孤立岩点：growChance 的落选会在腔体内
   * 留下单格噪点，读起来不像岩壁。只填 1 格是刻意的——2 格以上的岩体可能正是腔体之间的分隔壁。
   */
  readonly pocketFillMaxTiles: number;
  readonly large: BlobGrowthSpec;
  readonly medium: BlobGrowthSpec;
  readonly small: BlobGrowthSpec;
  readonly rift: RiftGrowthSpec;
}

export interface LayerOneMapConfig {
  readonly id: string;
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly tileSize: number;
  /** 地图四周一律实心；同时用于世界边界与越界语义。 */
  readonly marginTiles: number;
  /** 通道形状（宽度区间 / 转向节奏 / 绕路幅度），Step C 的弯曲变宽通道。 */
  readonly paths: PathWalkerConfig;
  /** 节点包围盒内壁留的一圈墙体，避免洞穴直接吃掉节点边界（回退布局的敞开腔体也用它）。 */
  readonly regionInsetTiles: number;
  /** 回退布局（CA）的单格开墙概率与平滑轮数；正式路径走 caveGrowth。 */
  readonly caveFloorRatio: number;
  readonly caveSmoothSteps: number;
  /** 平滑后小于该格数的地板碎块直接回填为墙，避免死洞。 */
  readonly minBlobTiles: number;
  /** 节点可行走面积低于该比例时判定本次生成质量不合格。 */
  readonly minNodeOpenRatio: number;
  /** 洞穴主体（生长层）参数。 */
  readonly caveGrowth: CaveGrowthConfig;
  readonly nodes: NodeLayoutConfig;
  readonly routes: RouteGraphConfig;
  readonly content: ContentDensity;
  /** 支路（窄裂隙 + 末端小腔 + 强制内容点）：V1.0 §3.3/§3.5。 */
  readonly branches: BranchConfig;
  readonly lakes: LakeConfig;
  readonly noise: TerrainNoiseConfig;
  readonly caveRelaxation: CaveRelaxationConfig;
  readonly ecology: EcologyConfig;
  readonly enemies: EnemyDistribution;
  /** M3+：生态元素摆放（油洼等），与 `ecology`（纯地表视觉）分开，专供玩法反应系统消费。 */
  readonly ecologyFeatures: EcologyFeaturesConfig;
  readonly placement: ContentPlacementConfig;
  /** M4：Boss 腔保证油池 + 预置场地投射器（解决 I50）。 */
  readonly bossArena: BossArenaConfig;
  /** M11：遭遇集中成房间（按主题配敌人的聚簇）。 */
  readonly encounterRooms: EncounterRoomsConfig;
  readonly interactables: InteractableConfig;
  readonly specialEnemy: SpecialEnemyConfig;
  readonly maxAttempts: number;
  readonly defaultSeed: number;
}

export interface TileRect {
  readonly xTiles: number;
  readonly yTiles: number;
  readonly widthTiles: number;
  readonly heightTiles: number;
}

export interface TilePoint {
  readonly xTiles: number;
  readonly yTiles: number;
}

export class LayerOneMapConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LayerOneMapConfigError';
  }
}

/**
 * 第一层正式地图（256×144，世界 4096×2304 px，用户 2026-11-24 定案尺寸）。
 * 这里声明的是**角色与比例**，不是坐标：具体哪几间房、连成什么形状由种子决定，
 * 唯一固定的是「补给腔与 Boss 腔必然存在且必然互通」。
 */
export const FIRST_LAYER_MAP_CONFIG: LayerOneMapConfig = {
  id: 'cave_layer_one',
  widthTiles: 256,
  heightTiles: 144,
  tileSize: TILE_SIZE,
  marginTiles: 4,
  paths: {
    // 宽度 2～4 连续变化、直段 2～6 格：小于 2 会切角，大于 4 在大图上像马路。
    widthTiles: [2, 4],
    minStraightTiles: 2,
    maxStraightTiles: 6,
    turnChance: 0.24,
    // 侧向绕路比例 × 外扩格数共同决定绕路倍率（10 seed 实测平均 ×2.22）：再大通道就变成到处 sprawl 的迷宫。
    meanderChance: 0.15,
    widthChangeChance: 0.16,
    finalApproachTiles: 6,
    leewayTiles: 10,
    // 预算必须明显大于绕路倍率，否则走不完就落进 finishWalk 的长直尾段（等于把直廊换了个地方）。
    stepFactorLimit: 4,
  },
  regionInsetTiles: 2,
  caveFloorRatio: 0.47,
  caveSmoothSteps: 4,
  minBlobTiles: 4,
  minNodeOpenRatio: 0.3,
  caveGrowth: {
    // 0.6 而不是 0.45：节点包围盒放大后，0.45 的预算会让大腔只剩中心一块，实测覆盖率低 4 个点。
    floorTargetRatio: 0.6,
    seedMinDistanceTiles: 6,
    seedAttempts: 16,
    pocketFillMaxTiles: 1,
    large: {
      count: [1, 2],
      targetTiles: [110, 190],
      branches: [2, 4],
      branchEveryCarvedTiles: 14,
      growChance: 0.86,
    },
    medium: {
      count: [2, 4],
      targetTiles: [40, 85],
      branches: [1, 2],
      branchEveryCarvedTiles: 9,
      growChance: 0.84,
    },
    small: {
      count: [3, 7],
      targetTiles: [12, 30],
      branches: [0, 1],
      branchEveryCarvedTiles: 6,
      growChance: 0.8,
    },
    rift: {
      count: [2, 5],
      segments: [10, 18],
      turnChance: 0.42,
      widenChance: 0.2,
    },
  },
  nodes: {
    /**
     * 半径按 10 个 seed 的实测选定：Step D/E + widenNarrowPassages 之后可行走率约 41%，
     * 平均 1.20 次尝试通过、0 次回退（D37 接受该实测，不再追 V1.0 的 30%）。
     * 再放大会撞到 `minNodeDistanceTiles > maxRadius` 的硬门槛，反而更易失败。
     */
    roles: [
      { role: 'supply', count: [1, 1], radiusTiles: [11, 15] },
      { role: 'hub', count: [4, 6], radiusTiles: [17, 24] },
      { role: 'boss', count: [1, 1], radiusTiles: [17, 23] },
      { role: 'minor', count: [4, 16], radiusTiles: [8, 11], fillChance: 0.6 },
    ],
    // 必须严格大于最大半径（hub 24），否则节点包围盒会互相咬进对方的腔体。
    minNodeDistanceTiles: 26,
    cellJitterRatio: 0.15,
    edgePaddingTiles: 3,
    minSpawnToBossTiles: 55,
    bossDistanceSlackTiles: 12,
    specialMax: 0,
    specialCaves: [],
  },
  routes: {
    trunkJitterTiles: 26,
    loopEdgeChance: 0.3,
    loopMaxDistanceTiles: 80,
    // 256×144 → round(36.864 × 0.22) ≈ 8，与 Step B 实测的环路数（6–8）对齐；换尺寸时自动伸缩。
    loopsPerThousandTiles: 0.22,
  },
  content: {
    // 36864 格 → 约 55 个遭遇点 + Boss 场 3 个，对上大纲「足够支撑数十个敌人点位」的量级。
    enemiesPerThousandTiles: 1.5,
    // 36864 格 → 约 166 个装饰点（平均每 220 格一个），走图时视野内能看到 8～10 个。
    decorPerThousandTiles: 4.5,
    resourcePointsPerThousandTiles: 0.7,
    bossFieldEnemies: 3,
  },
  branches: {
    // 256×144 → round(36.864 × 0.7) ≈ 26 条支路；数量按面积推导，换尺寸时自动伸缩。
    perThousandTiles: 0.7,
    routeAnchorEveryTiles: 8,
    caveAnchorEveryTiles: 40,
    lengthTiles: [10, 20],
    // 窄档宽度：裂隙的支路就该窄，宽了就不像「岔出去的小路」。
    widthTiles: [1, 2],
    minStraightTiles: 1,
    maxStraightTiles: 4,
    turnChance: 0.35,
    meanderChance: 0.25,
    widthChangeChance: 0.3,
    finalApproachTiles: 4,
    leewayTiles: 4,
    stepFactorLimit: 3,
    // 末端小腔：奇数边长保证中心 = 末端点；9–15 格盒子塞一间小腔 + 内容点，不塞成空洞。
    tipBoxTiles: [9, 15],
    tipCave: { medium: [0, 1], small: [1, 2], rift: [0, 2] },
    // 末端点离节点腔体至少 4 格，否则支路会咬进大腔变成「又连回主路」的假死路。
    minTipFromNodeTiles: 4,
    // 末端之间至少 12 格，避免整片岩壁被同一处掏空；实测 26 条支路在 256×144 上能散得开。
    minTipSpacingTiles: 12,
    // 末端内容点搜索半径：4 格内找不到可行走格就放弃这条支路。
    tipContentRadiusTiles: 4,
  },
  lakes: {
    hydrology: {
      lakeCount: [3, 3],
      lakeWidthTiles: [20, 35],
      lakeHeightTiles: [20, 35],
      lakeNoiseAmplitude: 0.38,
      shallowThreshold: 0.92,
      minFloorRatio: 0,
      maxWaterRatio: 0.16,
      lakeSpacingTiles: 8,
      shallowRingTiles: [1, 2],
      waterwayCount: [2, 3],
      waterwayWidthTiles: [2, 3],
      waterwayMaxLengthTiles: 128,
      // 1.3 先行（用户 11-28 09:47）：全部工程值，登记问题清单 §6「水体规则」。
      deepWater: {
        enabled: true,
        minSquareTiles: 13,
        minShallowRingTiles: 3,
        minBlockTiles: 5,
        maxBodyRatio: 0.4,
        protectBufferTiles: 1,
        repairChannelTiles: 2,
        maxRepairRounds: 24,
      },
      // 地下海（用户 11-28 09:51）：全部工程值，登记问题清单 §6「水体规则」。
      sea: {
        enabled: true,
        depthTilesLeftRight: [14, 18],
        depthTilesTopBottom: [12, 14],
        coastAmplitudeTiles: 3,
        coastNoiseScale: 0.05,
        reefCount: [0, 2],
        reefRadiusTiles: [1, 2],
        reefEndPaddingTiles: 12,
        accessRoutes: 2,
        accessRouteSpacingTiles: 40,
        nodeClearanceTiles: 10,
        nodeClearanceTilesTopBottom: 1,
        headlandShoulderTiles: 1,
      },
    },
  },
  noise: {
    seedSalt: 0x4d38,
    lakeScale: 0.055,
    waterwayScale: 0.08,
    ecologyScale: 0.045,
    ecologyDetailScale: 0.14,
    octaves: 3,
    persistence: 0.52,
  },
  caveRelaxation: {
    maxIsolatedWallTiles: 6,
    minWalkableNeighbours: 5,
  },
  ecology: {
    mossThreshold: 0.18,
    grassThreshold: 0.36,
    waterDistanceScaleTiles: 16,
    waterMoistureWeight: 0.16,
    themeRegionCount: [3, 5],
    themeRadiusTiles: [18, 42],
    themeNoiseAmplitude: 0.22,
    decorClusterRadiusTiles: [2, 4],
    decorClusterSize: [2, 4],
    // 用户反馈修复（2026-11-27）：同簇内装饰点至少隔 2 格（切比雪夫），不再贴在一起排成一排。
    decorMinSpacingTiles: 2,
  },
  ecologyFeatures: {
    // 提案 §3 M3 建议初始工程值：岩穴主题每区域 1-2 片、每片 12-30 格，离出生点 ≥260px。
    oilPools: {
      poolsPerRegion: [1, 2],
      poolSizeTiles: [12, 30],
      minDistanceFromSpawnPx: 260,
    },
    // 提案 §3 M9 建议初始工程值：菌林主题每区域 2-4 丛、每丛 3-6 个，丛间距 ≥ 8 格。
    fungusClumps: {
      clumpsPerRegion: [2, 4],
      clumpSize: [3, 6],
      clumpMinSpacingTiles: 8,
    },
    // 提案 §3 M10 建议初始工程值：mapConfig.ecologyFeatures.wetland.wetlandDistanceTiles 3。
    wetland: {
      wetlandDistanceTiles: 3,
    },
  },
  // 提案 §3 M4 建议初始工程值：Boss 腔保证油池 14-24 格、投射器距 Boss 落点 6-9 格、要求视线畅通。
  bossArena: {
    oilPoolTiles: [14, 24],
    launcherDistanceTiles: [6, 9],
    requireLineOfSight: true,
  },
  // 提案 §3 M11 建议初始工程值：hub 1-2 个房间、minor 0-1 个，单房间 3-5 只敌人，散布半径 3 格，散落遭遇上限 12。
  encounterRooms: {
    roomsPerHub: [1, 2],
    roomsPerMinor: [0, 1],
    roomSize: [3, 5],
    roomEnemySpreadTiles: 3,
    scatteredEncounters: 12,
  },
  enemies: {
    enemyIds: ['glow_beetle', 'green_slime', 'burrowing_worm'],
  },
  placement: {
    // 工程值：最大索敌 240px（发光甲虫/桃金）+ 敌人半径 8px + 玩家 12×12 碰撞体半对角 ≈8.5px = 256.5px，取 260px。
    spawnEnemyExclusionPx: 260,
    spawnClearanceTiles: 1,
    // 工程值：敌人圆半径 8px → 1 格已够，取 1（3×3）避免卡进 1 格宽缝；Boss 64×64 → 2（5×5）；
    // 出口 48×48 门＋玩家 → 1（3×3 且必须是地面）；弹簧 32×16 → 机关取 1；资源 16px → 0；
    // 装饰 bone_pile/ancient_rubble 32×32 → 1（只用于跨类型避让，装饰本身不是实体，只检查锚点格可走）。
    footprintTiles: { enemy: 1, boss: 2, exit: 1, prop: 1, resource: 0, decor: 1 },
  },
  interactables: {
    // 工程值：256×144 → round(36.864×0.16)=6，与旧实现「6 个交互物」同量级，只是改为按面积/主题生成。
    perThousandTiles: 0.16,
    // 工程值：只沿用旧实现已在正式图出现的三类交互物（弹簧、可燃藤蔓、金属残骸），按主题调整权重。
    themePools: {
      dark_rock: [
        { objectId: 'metal_scrap', weight: 2 },
        { objectId: 'spring', weight: 2 },
        { objectId: 'flammable_vine', weight: 1 },
      ],
      luminous_fungus: [
        { objectId: 'flammable_vine', weight: 3 },
        { objectId: 'spring', weight: 1 },
        { objectId: 'metal_scrap', weight: 1 },
      ],
      underground_water: [
        { objectId: 'spring', weight: 2 },
        { objectId: 'metal_scrap', weight: 2 },
        { objectId: 'flammable_vine', weight: 1 },
      ],
      default: [
        { objectId: 'spring', weight: 1 },
        { objectId: 'flammable_vine', weight: 1 },
        { objectId: 'metal_scrap', weight: 1 },
      ],
    },
  },
  specialEnemy: {
    enemyId: 'peach_slime',
    encounterId: 'enc_peach_special',
    count: 5,
  },
  maxAttempts: 24,
  defaultSeed: 20261123,
};

const REQUIRED_ROLES: readonly NodeRole[] = ['supply', 'boss'];

export function validateLayerOneMapConfig(config: LayerOneMapConfig): void {
  requirePositiveInt(config.widthTiles, 'widthTiles');
  requirePositiveInt(config.heightTiles, 'heightTiles');
  requirePositiveInt(config.tileSize, 'tileSize');
  if (config.marginTiles < 1) throw new LayerOneMapConfigError('marginTiles 至少 1');
  validatePathWalker(config.paths);
  if (config.regionInsetTiles < 1) throw new LayerOneMapConfigError('regionInsetTiles 至少 1');
  if (config.caveFloorRatio <= 0.2 || config.caveFloorRatio >= 0.85) {
    throw new LayerOneMapConfigError(`caveFloorRatio 必须在 0.2～0.85 之间：${config.caveFloorRatio}`);
  }
  if (config.caveSmoothSteps < 1) throw new LayerOneMapConfigError('caveSmoothSteps 至少 1');
  if (config.minBlobTiles < 1) throw new LayerOneMapConfigError('minBlobTiles 至少 1');
  if (config.maxAttempts < 0) throw new LayerOneMapConfigError('maxAttempts 不能为负');
  if (config.minNodeOpenRatio <= 0 || config.minNodeOpenRatio > 1) {
    throw new LayerOneMapConfigError(`minNodeOpenRatio 必须在 (0,1]：${config.minNodeOpenRatio}`);
  }

  const usableWidth = config.widthTiles - config.marginTiles * 2;
  const usableHeight = config.heightTiles - config.marginTiles * 2;
  const minNodeTiles = config.regionInsetTiles * 2 + 5;
  if (usableWidth < minNodeTiles * 2 || usableHeight < minNodeTiles * 2) {
    throw new LayerOneMapConfigError(
      `地图过小，无法容纳节点与通路：可用 ${usableWidth}×${usableHeight}，单侧至少 ${minNodeTiles * 2}`,
    );
  }

  validateNodeLayout(config, usableWidth, usableHeight, minNodeTiles);
  validateRouteGraph(config.routes);
  validateBranches(config.branches);
  validateContentDensity(config.content);
  validateHydrology(config.lakes.hydrology);
  validateNoise(config.noise);
  validateCaveRelaxation(config.caveRelaxation);
  validateEcology(config.ecology);
  validateEcologyFeatures(config.ecologyFeatures);
  validateBossArena(config.bossArena);
  validateEncounterRooms(config.encounterRooms);
  if (config.enemies.enemyIds.length === 0) throw new LayerOneMapConfigError('敌人分布缺少 enemyIds');
  validatePlacement(config.placement);
  validateInteractables(config.interactables);
  if (config.specialEnemy.enemyId.trim() === '' || config.specialEnemy.encounterId.trim() === '') {
    throw new LayerOneMapConfigError('specialEnemy 缺少 enemyId/encounterId');
  }
  requirePositiveInt(config.specialEnemy.count, 'specialEnemy.count');
  validateCaveGrowth(config.caveGrowth);
}

function validateNodeLayout(
  config: LayerOneMapConfig,
  usableWidth: number,
  usableHeight: number,
  minNodeTiles: number,
): void {
  const layout = config.nodes;
  if (layout.roles.length === 0) throw new LayerOneMapConfigError('节点角色配置为空');
  if (layout.minNodeDistanceTiles < 2) throw new LayerOneMapConfigError('minNodeDistanceTiles 至少 2');
  if (layout.cellJitterRatio < 0 || layout.cellJitterRatio > 0.4) {
    throw new LayerOneMapConfigError(`cellJitterRatio 必须在 0..0.4：${layout.cellJitterRatio}`);
  }
  if (layout.edgePaddingTiles < 0) throw new LayerOneMapConfigError('edgePaddingTiles 不能为负');
  if (layout.minSpawnToBossTiles < 0) throw new LayerOneMapConfigError('minSpawnToBossTiles 不能为负');
  if (layout.bossDistanceSlackTiles < 0) throw new LayerOneMapConfigError('bossDistanceSlackTiles 不能为负');
  if (layout.specialMax < 0) throw new LayerOneMapConfigError('specialMax 不能为负');

  const knownRoles = new Set<NodeRole>(['supply', 'hub', 'boss', 'minor']);
  const seenRoles = new Set<NodeRole>();
  let maxRadius = 0;
  let minNodes = 0;
  for (const spec of layout.roles) {
    if (!knownRoles.has(spec.role)) throw new LayerOneMapConfigError(`未知节点角色：${spec.role}`);
    if (seenRoles.has(spec.role)) throw new LayerOneMapConfigError(`节点角色重复：${spec.role}`);
    seenRoles.add(spec.role);
    requireCountRange(spec.count, `nodes.${spec.role}.count`);
    if (!Number.isInteger(spec.radiusTiles[0]) || !Number.isInteger(spec.radiusTiles[1])) {
      throw new LayerOneMapConfigError(`nodes.${spec.role}.radiusTiles 必须是整数`);
    }
    if (spec.radiusTiles[0] < 1 || spec.radiusTiles[1] < spec.radiusTiles[0]) {
      throw new LayerOneMapConfigError(`nodes.${spec.role}.radiusTiles 非法：[${spec.radiusTiles.join(', ')}]`);
    }
    if (spec.radiusTiles[0] * 2 + 1 < minNodeTiles) {
      throw new LayerOneMapConfigError(
        `nodes.${spec.role} 最小包围盒 ${spec.radiusTiles[0] * 2 + 1} 格装不下洞穴，至少 ${minNodeTiles}`,
      );
    }
    if (spec.fillChance !== undefined) {
      if (spec.role !== 'minor') throw new LayerOneMapConfigError(`fillChance 只允许用在 minor 角色：${spec.role}`);
      if (spec.fillChance <= 0 || spec.fillChance > 1) {
        throw new LayerOneMapConfigError(`nodes.${spec.role}.fillChance 必须在 (0,1]：${spec.fillChance}`);
      }
    }
    maxRadius = Math.max(maxRadius, spec.radiusTiles[1]);
    minNodes += spec.count[0];
  }
  for (const role of REQUIRED_ROLES) {
    const spec = layout.roles.find((entry) => entry.role === role);
    if (!spec) throw new LayerOneMapConfigError(`配置缺少必备节点角色：${role}`);
    if (spec.count[0] !== 1 || spec.count[1] !== 1) {
      throw new LayerOneMapConfigError(`${role} 节点必须恰好 1 个，当前区间 [${spec.count.join(', ')}]`);
    }
  }
  const hub = layout.roles.find((entry) => entry.role === 'hub');
  if (!hub) throw new LayerOneMapConfigError('配置至少要有一个 hub 探索节点');
  if (hub.count[1] < 1) throw new LayerOneMapConfigError('hub 节点数量区间上限至少 1');

  // 中心间距只要大于最大包围盒半径，任何节点中心就不会落进别人的腔体里；包围盒本身允许局部重叠，
  // 相邻节点因此会长成一片互通的岩窟，而不是「一间间独立房 + 笔直走廊」。
  if (layout.minNodeDistanceTiles <= maxRadius) {
    throw new LayerOneMapConfigError(
      `minNodeDistanceTiles ${layout.minNodeDistanceTiles} 不大于最大包围盒半径 ${maxRadius}，节点中心会落进邻腔`,
    );
  }

  const capacity = layerOneNodeCapacity(config);
  if (capacity.columns < 2 || capacity.rows < 2) {
    throw new LayerOneMapConfigError(
      `地图放不下节点候选格子：${capacity.columns}×${capacity.rows}（格子边长 ${capacity.cellTiles}，可用 ${usableWidth}×${usableHeight}）`,
    );
  }
  if (capacity.cells < minNodes) {
    throw new LayerOneMapConfigError(
      `候选格子只有 ${capacity.cells} 个，装不下最小节点数 ${minNodes}：调小 minNodeDistanceTiles 或加大地图`,
    );
  }
  if (layout.minSpawnToBossTiles > usableWidth + usableHeight) {
    throw new LayerOneMapConfigError(`minSpawnToBossTiles ${layout.minSpawnToBossTiles} 超出地图尺度`);
  }

  const specialIds = new Set<string>();
  for (const special of layout.specialCaves) {
    if (specialIds.has(special.id)) throw new LayerOneMapConfigError(`特殊腔类型 id 重复：${special.id}`);
    specialIds.add(special.id);
    if (special.weight <= 0) throw new LayerOneMapConfigError(`特殊腔 weight 必须为正：${special.id}`);
    if (special.radiusScale <= 0) throw new LayerOneMapConfigError(`特殊腔 radiusScale 必须为正：${special.id}`);
    if (special.roles.length === 0) throw new LayerOneMapConfigError(`特殊腔 roles 不能为空：${special.id}`);
    for (const role of special.roles) {
      if (!knownRoles.has(role)) throw new LayerOneMapConfigError(`特殊腔引用未知角色：${special.id} → ${role}`);
      if (!seenRoles.has(role)) throw new LayerOneMapConfigError(`特殊腔引用未配置的节点角色：${special.id} → ${role}`);
    }
  }
}

/** 通道形状自校验：区间方向、概率范围与「至少能转一次」的直段下限。 */
function validatePathWalker(paths: PathWalkerConfig): void {
  const [minWidth, maxWidth] = paths.widthTiles;
  if (minWidth < 1) throw new LayerOneMapConfigError(`通道最小宽度至少 1 格：${minWidth}`);
  if (maxWidth < minWidth) throw new LayerOneMapConfigError(`通道宽度区间颠倒：${minWidth}～${maxWidth}`);
  if (paths.minStraightTiles < 1) throw new LayerOneMapConfigError(`minStraightTiles 至少 1：${paths.minStraightTiles}`);
  if (paths.maxStraightTiles <= paths.minStraightTiles) {
    throw new LayerOneMapConfigError(
      `maxStraightTiles 必须大于 minStraightTiles，否则永远不会转向：${paths.minStraightTiles}～${paths.maxStraightTiles}`,
    );
  }
  for (const key of ['turnChance', 'meanderChance', 'widthChangeChance'] as const) {
    const value = paths[key];
    if (value < 0 || value > 1) throw new LayerOneMapConfigError(`${key} 是概率，必须在 [0,1]：${value}`);
  }
  if (paths.finalApproachTiles < 1) throw new LayerOneMapConfigError(`finalApproachTiles 至少 1：${paths.finalApproachTiles}`);
  if (paths.leewayTiles < 0) throw new LayerOneMapConfigError(`leewayTiles 不能为负：${paths.leewayTiles}`);
  if (paths.stepFactorLimit < 1) throw new LayerOneMapConfigError(`stepFactorLimit 至少 1，否则绕路预算小于直线距离：${paths.stepFactorLimit}`);
}

function validateRouteGraph(routes: RouteGraphConfig): void {
  if (routes.trunkJitterTiles < 0) throw new LayerOneMapConfigError('trunkJitterTiles 不能为负');
  if (routes.loopEdgeChance < 0 || routes.loopEdgeChance > 1) {
    throw new LayerOneMapConfigError(`loopEdgeChance 必须在 0..1：${routes.loopEdgeChance}`);
  }
  if (routes.loopMaxDistanceTiles < 1) throw new LayerOneMapConfigError('loopMaxDistanceTiles 至少 1');
  if (routes.loopsPerThousandTiles < 0) throw new LayerOneMapConfigError('loopsPerThousandTiles 不能为负');
}

function validateBranches(branches: BranchConfig): void {
  if (branches.perThousandTiles < 0) throw new LayerOneMapConfigError('branches.perThousandTiles 不能为负');
  if (branches.routeAnchorEveryTiles < 1) throw new LayerOneMapConfigError('routeAnchorEveryTiles 至少 1');
  if (branches.caveAnchorEveryTiles < 1) throw new LayerOneMapConfigError('caveAnchorEveryTiles 至少 1');
  if (branches.lengthTiles[0] < 2) throw new LayerOneMapConfigError(`支路最小长度至少 2 格：${branches.lengthTiles[0]}`);
  if (branches.lengthTiles[1] < branches.lengthTiles[0]) {
    throw new LayerOneMapConfigError(`支路长度区间颠倒：${branches.lengthTiles[0]}～${branches.lengthTiles[1]}`);
  }
  if (branches.widthTiles[0] < 1) throw new LayerOneMapConfigError(`支路最小宽度至少 1 格：${branches.widthTiles[0]}`);
  if (branches.widthTiles[1] < branches.widthTiles[0]) {
    throw new LayerOneMapConfigError(`支路宽度区间颠倒：${branches.widthTiles[0]}～${branches.widthTiles[1]}`);
  }
  if (branches.minStraightTiles < 1) throw new LayerOneMapConfigError(`支路 minStraightTiles 至少 1：${branches.minStraightTiles}`);
  if (branches.maxStraightTiles <= branches.minStraightTiles) {
    throw new LayerOneMapConfigError(
      `支路 maxStraightTiles 必须大于 minStraightTiles：${branches.minStraightTiles}～${branches.maxStraightTiles}`,
    );
  }
  for (const key of ['turnChance', 'meanderChance', 'widthChangeChance'] as const) {
    const value = branches[key];
    if (value < 0 || value > 1) throw new LayerOneMapConfigError(`branches.${key} 是概率，必须在 [0,1]：${value}`);
  }
  if (branches.finalApproachTiles < 1) throw new LayerOneMapConfigError(`支路 finalApproachTiles 至少 1：${branches.finalApproachTiles}`);
  if (branches.leewayTiles < 0) throw new LayerOneMapConfigError(`支路 leewayTiles 不能为负：${branches.leewayTiles}`);
  if (branches.stepFactorLimit < 1) throw new LayerOneMapConfigError(`支路 stepFactorLimit 至少 1：${branches.stepFactorLimit}`);
  if (branches.tipBoxTiles[0] < 3) throw new LayerOneMapConfigError(`末端小腔最小边长至少 3 格：${branches.tipBoxTiles[0]}`);
  if (branches.tipBoxTiles[1] < branches.tipBoxTiles[0]) {
    throw new LayerOneMapConfigError(`末端小腔边长区间颠倒：${branches.tipBoxTiles[0]}～${branches.tipBoxTiles[1]}`);
  }
  if (branches.minTipFromNodeTiles < 0) throw new LayerOneMapConfigError('minTipFromNodeTiles 不能为负');
  if (branches.minTipSpacingTiles < 1) throw new LayerOneMapConfigError('minTipSpacingTiles 至少 1');
  if (branches.tipContentRadiusTiles < 1) throw new LayerOneMapConfigError(`tipContentRadiusTiles 至少 1：${branches.tipContentRadiusTiles}`);
  for (const [name, [min, max]] of [
    ['medium', branches.tipCave.medium],
    ['small', branches.tipCave.small],
    ['rift', branches.tipCave.rift],
  ] as const) {
    requireCountRange([min, max], `branches.tipCave.${name}`);
  }
}

function validateContentDensity(content: ContentDensity): void {
  for (const [label, value] of [
    ['enemiesPerThousandTiles', content.enemiesPerThousandTiles],
    ['decorPerThousandTiles', content.decorPerThousandTiles],
    ['resourcePointsPerThousandTiles', content.resourcePointsPerThousandTiles],
  ] as const) {
    if (value < 0) throw new LayerOneMapConfigError(`${label} 不能为负`);
  }
  if (!Number.isInteger(content.bossFieldEnemies) || content.bossFieldEnemies < 0) {
    throw new LayerOneMapConfigError(`bossFieldEnemies 必须是非负整数：${content.bossFieldEnemies}`);
  }
}

function validateHydrology(hydrology: HydrologyConfig): void {
  requireCountRange(hydrology.lakeCount, 'lakes.hydrology.lakeCount');
  if (hydrology.lakeCount[0] < 1) throw new LayerOneMapConfigError('lakeCount 下限至少 1');
  requireSizeRange(hydrology.lakeWidthTiles, 'lakes.hydrology.lakeWidthTiles');
  requireSizeRange(hydrology.lakeHeightTiles, 'lakes.hydrology.lakeHeightTiles');
  if (hydrology.lakeNoiseAmplitude < 0 || hydrology.lakeNoiseAmplitude > 0.8) {
    throw new LayerOneMapConfigError('lakeNoiseAmplitude 必须在 0..0.8');
  }
  if (hydrology.shallowThreshold <= 0 || hydrology.shallowThreshold > 1) {
    throw new LayerOneMapConfigError('浅水阈值必须在 (0,1]');
  }
  if (hydrology.minFloorRatio < 0 || hydrology.minFloorRatio > 1) {
    throw new LayerOneMapConfigError('minFloorRatio 必须在 0..1');
  }
  if (hydrology.maxWaterRatio <= 0 || hydrology.maxWaterRatio > 0.5) {
    throw new LayerOneMapConfigError('maxWaterRatio 必须在 (0,0.5]');
  }
  if (hydrology.lakeSpacingTiles < 0) throw new LayerOneMapConfigError('lakeSpacingTiles 不能为负');
  requireSizeRange(hydrology.shallowRingTiles, 'lakes.hydrology.shallowRingTiles');
  requireCountRange(hydrology.waterwayCount, 'lakes.hydrology.waterwayCount');
  requireSizeRange(hydrology.waterwayWidthTiles, 'lakes.hydrology.waterwayWidthTiles');
  if (hydrology.waterwayMaxLengthTiles < 1) throw new LayerOneMapConfigError('waterwayMaxLengthTiles 至少 1');
  validateDeepWater(hydrology.deepWater);
  validateSea(hydrology.sea);
}

function validateSea(sea: SeaConfig): void {
  requireSizeRange(sea.depthTilesLeftRight, 'lakes.hydrology.sea.depthTilesLeftRight');
  requireSizeRange(sea.depthTilesTopBottom, 'lakes.hydrology.sea.depthTilesTopBottom');
  requireCountRange(sea.reefCount, 'lakes.hydrology.sea.reefCount');
  requireSizeRange(sea.reefRadiusTiles, 'lakes.hydrology.sea.reefRadiusTiles');
  for (const [value, name] of [
    [sea.coastAmplitudeTiles, 'coastAmplitudeTiles'],
    [sea.reefEndPaddingTiles, 'reefEndPaddingTiles'],
    [sea.accessRoutes, 'accessRoutes'],
    [sea.accessRouteSpacingTiles, 'accessRouteSpacingTiles'],
    [sea.nodeClearanceTiles, 'nodeClearanceTiles'],
    [sea.nodeClearanceTilesTopBottom, 'nodeClearanceTilesTopBottom'],
    [sea.headlandShoulderTiles, 'headlandShoulderTiles'],
  ] as const) {
    if (!Number.isInteger(value) || value < 0) throw new LayerOneMapConfigError(`lakes.hydrology.sea.${name} 必须是非负整数：${value}`);
  }
  if (sea.enabled && sea.accessRoutes < 1) throw new LayerOneMapConfigError('sea.accessRoutes 至少 1：海岸浅水带必须连进洞穴网络');
  if (!(sea.coastNoiseScale > 0)) throw new LayerOneMapConfigError('sea.coastNoiseScale 必须为正');
}

function validateDeepWater(deep: DeepWaterConfig): void {
  const ints: Array<[number, string, number]> = [
    [deep.minSquareTiles, 'minSquareTiles', 1],
    [deep.minShallowRingTiles, 'minShallowRingTiles', 1],
    [deep.minBlockTiles, 'minBlockTiles', 1],
    [deep.protectBufferTiles, 'protectBufferTiles', 0],
    [deep.repairChannelTiles, 'repairChannelTiles', 1],
    [deep.maxRepairRounds, 'maxRepairRounds', 0],
  ];
  for (const [value, name, min] of ints) {
    if (!Number.isInteger(value) || value < min) throw new LayerOneMapConfigError(`lakes.hydrology.deepWater.${name} 必须是 ≥${min} 的整数：${value}`);
  }
  if (deep.minSquareTiles < deep.minShallowRingTiles * 2 + deep.minBlockTiles) {
    throw new LayerOneMapConfigError('deepWater.minSquareTiles 至少要放得下「浅水环×2＋最小深水块」');
  }
  if (!(deep.maxBodyRatio > 0 && deep.maxBodyRatio <= 1)) {
    throw new LayerOneMapConfigError(`deepWater.maxBodyRatio 必须在 (0,1]：${deep.maxBodyRatio}`);
  }
}

function validateNoise(noise: TerrainNoiseConfig): void {
  if (!Number.isFinite(noise.seedSalt)) throw new LayerOneMapConfigError('noise.seedSalt 必须是有限数');
  for (const key of ['lakeScale', 'waterwayScale', 'ecologyScale', 'ecologyDetailScale'] as const) {
    if (noise[key] <= 0) throw new LayerOneMapConfigError(`noise.${key} 必须为正`);
  }
  if (!Number.isInteger(noise.octaves) || noise.octaves < 1 || noise.octaves > 6) {
    throw new LayerOneMapConfigError('noise.octaves 必须是 1..6 的整数');
  }
  if (noise.persistence <= 0 || noise.persistence >= 1) {
    throw new LayerOneMapConfigError('noise.persistence 必须在 (0,1)');
  }
}

function validateCaveRelaxation(relaxation: CaveRelaxationConfig): void {
  if (!Number.isInteger(relaxation.maxIsolatedWallTiles) || relaxation.maxIsolatedWallTiles < 0) {
    throw new LayerOneMapConfigError('maxIsolatedWallTiles 必须是非负整数');
  }
  if (!Number.isInteger(relaxation.minWalkableNeighbours) || relaxation.minWalkableNeighbours < 1 || relaxation.minWalkableNeighbours > 8) {
    throw new LayerOneMapConfigError('minWalkableNeighbours 必须在 1..8');
  }
}

function validateEcology(ecology: EcologyConfig): void {
  if (ecology.mossThreshold < 0 || ecology.mossThreshold >= ecology.grassThreshold || ecology.grassThreshold > 1) {
    throw new LayerOneMapConfigError('生态阈值必须满足 0 <= mossThreshold < grassThreshold <= 1');
  }
  if (!Number.isFinite(ecology.waterDistanceScaleTiles) || ecology.waterDistanceScaleTiles <= 0) {
    throw new LayerOneMapConfigError('waterDistanceScaleTiles 必须为正');
  }
  if (ecology.waterMoistureWeight < 0 || ecology.waterMoistureWeight > 1) {
    throw new LayerOneMapConfigError('waterMoistureWeight 必须在 0..1');
  }
  requireCountRange(ecology.themeRegionCount, 'ecology.themeRegionCount');
  if (ecology.themeRegionCount[0] < 1) throw new LayerOneMapConfigError('themeRegionCount 下限至少 1');
  requireSizeRange(ecology.themeRadiusTiles, 'ecology.themeRadiusTiles');
  if (ecology.themeNoiseAmplitude < 0 || ecology.themeNoiseAmplitude > 0.8) {
    throw new LayerOneMapConfigError('themeNoiseAmplitude 必须在 0..0.8');
  }
  requireSizeRange(ecology.decorClusterRadiusTiles, 'ecology.decorClusterRadiusTiles');
  requireSizeRange(ecology.decorClusterSize, 'ecology.decorClusterSize');
  if (!Number.isInteger(ecology.decorMinSpacingTiles) || ecology.decorMinSpacingTiles < 0 || ecology.decorMinSpacingTiles > ecology.decorClusterRadiusTiles[1]) {
    throw new LayerOneMapConfigError('decorMinSpacingTiles 必须是 0..decorClusterRadiusTiles[1] 的整数');
  }
}

function validateEcologyFeatures(features: EcologyFeaturesConfig): void {
  const pools = features.oilPools;
  requireCountRange(pools.poolsPerRegion, 'ecologyFeatures.oilPools.poolsPerRegion');
  requireSizeRange(pools.poolSizeTiles, 'ecologyFeatures.oilPools.poolSizeTiles');
  if (pools.poolSizeTiles[0] < 1) {
    throw new LayerOneMapConfigError('ecologyFeatures.oilPools.poolSizeTiles 下限至少 1');
  }
  if (!Number.isFinite(pools.minDistanceFromSpawnPx) || pools.minDistanceFromSpawnPx < 0) {
    throw new LayerOneMapConfigError('ecologyFeatures.oilPools.minDistanceFromSpawnPx 必须是非负数');
  }
  const fungus = features.fungusClumps;
  requireCountRange(fungus.clumpsPerRegion, 'ecologyFeatures.fungusClumps.clumpsPerRegion');
  requireSizeRange(fungus.clumpSize, 'ecologyFeatures.fungusClumps.clumpSize');
  if (fungus.clumpSize[0] < 1) {
    throw new LayerOneMapConfigError('ecologyFeatures.fungusClumps.clumpSize 下限至少 1');
  }
  if (fungus.clumpMinSpacingTiles < 0) {
    throw new LayerOneMapConfigError('ecologyFeatures.fungusClumps.clumpMinSpacingTiles 不能为负');
  }
  const wetland = features.wetland;
  if (!Number.isInteger(wetland.wetlandDistanceTiles) || wetland.wetlandDistanceTiles < 0) {
    throw new LayerOneMapConfigError('ecologyFeatures.wetland.wetlandDistanceTiles 必须是非负整数');
  }
}

function validateBossArena(arena: BossArenaConfig): void {
  requireSizeRange(arena.oilPoolTiles, 'bossArena.oilPoolTiles');
  if (arena.oilPoolTiles[0] < 1) {
    throw new LayerOneMapConfigError('bossArena.oilPoolTiles 下限至少 1');
  }
  requireSizeRange(arena.launcherDistanceTiles, 'bossArena.launcherDistanceTiles');
  if (arena.launcherDistanceTiles[0] < 1) {
    throw new LayerOneMapConfigError('bossArena.launcherDistanceTiles 下限至少 1');
  }
  if (typeof arena.requireLineOfSight !== 'boolean') {
    throw new LayerOneMapConfigError('bossArena.requireLineOfSight 必须是布尔值');
  }
}

function validateEncounterRooms(rooms: EncounterRoomsConfig): void {
  requireCountRange(rooms.roomsPerHub, 'encounterRooms.roomsPerHub');
  requireCountRange(rooms.roomsPerMinor, 'encounterRooms.roomsPerMinor');
  requireSizeRange(rooms.roomSize, 'encounterRooms.roomSize');
  if (rooms.roomSize[0] < 1) {
    throw new LayerOneMapConfigError('encounterRooms.roomSize 下限至少 1');
  }
  if (rooms.roomEnemySpreadTiles < 0) {
    throw new LayerOneMapConfigError('encounterRooms.roomEnemySpreadTiles 不能为负');
  }
  if (!Number.isInteger(rooms.scatteredEncounters) || rooms.scatteredEncounters < 0) {
    throw new LayerOneMapConfigError('encounterRooms.scatteredEncounters 必须是非负整数');
  }
}

function validatePlacement(placement: ContentPlacementConfig): void {
  if (!Number.isFinite(placement.spawnEnemyExclusionPx) || placement.spawnEnemyExclusionPx < 0) {
    throw new LayerOneMapConfigError(`placement.spawnEnemyExclusionPx 必须是非负数：${placement.spawnEnemyExclusionPx}`);
  }
  const integers: Array<[string, number]> = [
    ['spawnClearanceTiles', placement.spawnClearanceTiles],
    ...Object.entries(placement.footprintTiles).map(([key, value]): [string, number] => [`footprintTiles.${key}`, value]),
  ];
  for (const [label, value] of integers) {
    if (!Number.isInteger(value) || value < 0 || value > 4) {
      throw new LayerOneMapConfigError(`placement.${label} 必须是 0..4 的整数：${value}`);
    }
  }
}

function validateInteractables(interactables: InteractableConfig): void {
  if (!Number.isFinite(interactables.perThousandTiles) || interactables.perThousandTiles < 0) {
    throw new LayerOneMapConfigError(`interactables.perThousandTiles 不能为负：${interactables.perThousandTiles}`);
  }
  for (const [theme, pool] of Object.entries(interactables.themePools)) {
    if (pool.length === 0 || !pool.some((entry) => entry.weight > 0)) {
      throw new LayerOneMapConfigError(`interactables.themePools.${theme} 至少需要一个正权重对象`);
    }
    for (const entry of pool) {
      if (entry.objectId.trim() === '' || !Number.isFinite(entry.weight) || entry.weight < 0) {
        throw new LayerOneMapConfigError(`interactables.themePools.${theme} 含非法条目：${entry.objectId}`);
      }
    }
  }
}

function validateCaveGrowth(growth: CaveGrowthConfig): void {
  if (growth.floorTargetRatio <= 0 || growth.floorTargetRatio > 1) {
    throw new LayerOneMapConfigError(`caveGrowth.floorTargetRatio 必须在 (0,1]：${growth.floorTargetRatio}`);
  }
  if (growth.seedMinDistanceTiles < 0) throw new LayerOneMapConfigError('caveGrowth.seedMinDistanceTiles 不能为负');
  if (growth.seedAttempts < 1) throw new LayerOneMapConfigError('caveGrowth.seedAttempts 至少 1');
  if (!Number.isInteger(growth.pocketFillMaxTiles) || growth.pocketFillMaxTiles < 0) {
    throw new LayerOneMapConfigError(`caveGrowth.pocketFillMaxTiles 必须是非负整数：${growth.pocketFillMaxTiles}`);
  }
  for (const [name, spec] of [
    ['large', growth.large],
    ['medium', growth.medium],
    ['small', growth.small],
  ] as const) {
    requireCountRange(spec.count, `caveGrowth.${name}.count`);
    requireSizeRange(spec.targetTiles, `caveGrowth.${name}.targetTiles`);
    requireCountRange(spec.branches, `caveGrowth.${name}.branches`);
    if (spec.branchEveryCarvedTiles < 1) {
      throw new LayerOneMapConfigError(`caveGrowth.${name}.branchEveryCarvedTiles 至少 1`);
    }
    if (spec.growChance <= 0 || spec.growChance > 1) {
      throw new LayerOneMapConfigError(`caveGrowth.${name}.growChance 必须在 (0,1]：${spec.growChance}`);
    }
  }
  requireCountRange(growth.rift.count, 'caveGrowth.rift.count');
  requireSizeRange(growth.rift.segments, 'caveGrowth.rift.segments');
  if (growth.rift.turnChance < 0 || growth.rift.turnChance > 1) {
    throw new LayerOneMapConfigError(`caveGrowth.rift.turnChance 必须在 0..1：${growth.rift.turnChance}`);
  }
  if (growth.rift.widenChance < 0 || growth.rift.widenChance > 1) {
    throw new LayerOneMapConfigError(`caveGrowth.rift.widenChance 必须在 0..1：${growth.rift.widenChance}`);
  }
}

function requireCountRange([min, max]: readonly [number, number], label: string): void {
  if (!Number.isInteger(min) || !Number.isInteger(max)) throw new LayerOneMapConfigError(`${label} 必须是整数`);
  if (min < 0 || max < min) throw new LayerOneMapConfigError(`${label} 非法：[${min}, ${max}]`);
}

function requireSizeRange([min, max]: readonly [number, number], label: string): void {
  if (!Number.isInteger(min) || !Number.isInteger(max)) throw new LayerOneMapConfigError(`${label} 必须是整数`);
  if (min < 1 || max < min) throw new LayerOneMapConfigError(`${label} 非法：[${min}, ${max}]`);
}

export function rectsOverlap(a: TileRect, b: TileRect): boolean {
  return (
    a.xTiles < b.xTiles + b.widthTiles &&
    b.xTiles < a.xTiles + a.widthTiles &&
    a.yTiles < b.yTiles + b.heightTiles &&
    b.yTiles < a.yTiles + a.heightTiles
  );
}

export function rectCenter(rect: TileRect): TilePoint {
  return {
    xTiles: rect.xTiles + Math.floor(rect.widthTiles / 2),
    yTiles: rect.yTiles + Math.floor(rect.heightTiles / 2),
  };
}

export function rectContains(rect: TileRect, point: TilePoint): boolean {
  return (
    point.xTiles >= rect.xTiles &&
    point.xTiles < rect.xTiles + rect.widthTiles &&
    point.yTiles >= rect.yTiles &&
    point.yTiles < rect.yTiles + rect.heightTiles
  );
}

/** 中心 + 半径 → 包围盒（左上含、右下不含），直径为 `2r+1`。 */
export function rectForCenterRadius(center: TilePoint, radiusTiles: number): TileRect {
  return {
    xTiles: center.xTiles - radiusTiles,
    yTiles: center.yTiles - radiusTiles,
    widthTiles: radiusTiles * 2 + 1,
    heightTiles: radiusTiles * 2 + 1,
  };
}

/** 切比雪夫距离：节点间距与腔体种子间距都用它，纯整数、不用三角函数。 */
export function chebyshevDistance(a: TilePoint, b: TilePoint): number {
  return Math.max(Math.abs(a.xTiles - b.xTiles), Math.abs(a.yTiles - b.yTiles));
}

/** 曼哈顿距离：通路拓扑用它评估「近不近」，比切比雪夫平局少，因此树形更容易随种子变化。 */
export function manhattanDistance(a: TilePoint, b: TilePoint): number {
  return Math.abs(a.xTiles - b.xTiles) + Math.abs(a.yTiles - b.yTiles);
}

/**
 * 节点中心允许落下的区域（rect 语义：`xTiles/yTiles` 是最小合法中心，宽高是可选列/行数）。
 * 四周先扣 `marginTiles`（实心边）再扣 `edgePaddingTiles`，因此包围盒不会贴到图边缘。
 */
export function layerOneCenterArea(config: LayerOneMapConfig): TileRect {
  const low = config.marginTiles + config.nodes.edgePaddingTiles;
  const columns = Math.max(0, config.widthTiles - low * 2);
  const rows = Math.max(0, config.heightTiles - low * 2);
  return { xTiles: low, yTiles: low, widthTiles: columns, heightTiles: rows };
}

export interface NodeCellGrid {
  /** 候选格子边长（格）。 */
  readonly cellTiles: number;
  /** 中心在格内的最大抖动幅度（格）：格子边长 = minNodeDistanceTiles + jitterSpanTiles。 */
  readonly jitterSpanTiles: number;
  readonly columns: number;
  readonly rows: number;
  readonly cells: number;
}

/**
 * 候选格子模型：格子边长 = 最小间距 + 抖动幅度，中心只在格内 `[0, 抖动幅度]` 里取，
 * 于是相邻格的两点在这根轴上至少相距 `minNodeDistanceTiles`（切比雪夫）。
 * 每格最多放一个节点，因此间距是结构性保证，不依赖拒绝采样是否幸运。
 */
export function layerOneNodeCellGrid(config: LayerOneMapConfig): NodeCellGrid {
  const area = layerOneCenterArea(config);
  const distance = config.nodes.minNodeDistanceTiles;
  const jitterSpanTiles = Math.max(0, Math.round(distance * config.nodes.cellJitterRatio * 2));
  const cellTiles = distance + jitterSpanTiles;
  const columns = Math.floor((area.widthTiles - 1 - jitterSpanTiles) / cellTiles) + 1;
  const rows = Math.floor((area.heightTiles - 1 - jitterSpanTiles) / cellTiles) + 1;
  return {
    cellTiles,
    jitterSpanTiles,
    columns: Math.max(0, columns),
    rows: Math.max(0, rows),
    cells: Math.max(0, columns) * Math.max(0, rows),
  };
}

export function layerOneNodeCapacity(config: LayerOneMapConfig): NodeCellGrid {
  return layerOneNodeCellGrid(config);
}

/** 世界像素尺寸：相机边界、物理边界与地图边界统一从这里取。 */
export function layerOneWorldPixels(config: LayerOneMapConfig): { width: number; height: number } {
  return {
    width: config.widthTiles * config.tileSize,
    height: config.heightTiles * config.tileSize,
  };
}

export function layerOneAreaTiles(config: LayerOneMapConfig): number {
  return config.widthTiles * config.heightTiles;
}

/** 按面积推导的目标数量：把「每千格 N 个」换算成绝对条数，至少 0。 */
export function layerOneDensityCount(config: LayerOneMapConfig, perThousandTiles: number): number {
  return Math.max(0, Math.round((layerOneAreaTiles(config) / 1000) * perThousandTiles));
}

export function layerOneEnemyTarget(config: LayerOneMapConfig): number {
  return layerOneDensityCount(config, config.content.enemiesPerThousandTiles) + config.content.bossFieldEnemies;
}

export function layerOneBranchTarget(config: LayerOneMapConfig): number {
  return layerOneDensityCount(config, config.branches.perThousandTiles);
}

export function layerOneLoopEdgeBudget(config: LayerOneMapConfig): number {
  return layerOneDensityCount(config, config.routes.loopsPerThousandTiles);
}

export function layerOneNodeRoleSpec(config: LayerOneMapConfig, role: NodeRole): NodeRoleSpec {
  const spec = config.nodes.roles.find((entry) => entry.role === role);
  if (!spec) throw new LayerOneMapConfigError(`配置缺少 ${role} 节点角色`);
  return spec;
}

function requirePositiveInt(value: number, label: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new LayerOneMapConfigError(`${label} 必须是正整数：${value}`);
  }
}
