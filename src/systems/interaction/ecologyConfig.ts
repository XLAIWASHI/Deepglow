/**
 * M3+（玩法与生态升级提案_草案.md §3 M3/M9/M10）：生态反应系统的集中工程值。
 * 本文件只放“对元素起反应的环境”参数，不放判定逻辑；逻辑见 oilFire.ts / objectFireSpread.ts。
 * 数值为建议初始工程值，未经玩法实测微调；与设计 1.1 冲突处已在提案与问题清单登记，按提案值直接采用。
 */

/** M3：油洼/渗油岩缝 + 油面燃烧蔓延。 */
export interface OilFireConfig {
  /** 着火格把火传给相邻有油格子的间隔（ms）。 */
  readonly spreadDelayMs: number;
  /** 每秒消耗的本格油量；油耗尽即熄灭。 */
  readonly burnOilPerSecond: number;
  /** 每个着火格的火焰危险区半径（px），喂给现有 FireHazardGate。 */
  readonly cellHazardRadiusPx: number;
  /** 同时着火格数量上限（§2 原则 7：扩散有上限）。 */
  readonly maxBurningCells: number;
  /** 生成器播种每格初始油量。 */
  readonly seedOilPerTile: number;
  /** 渗油岩缝回填相邻格的间隔（ms）。 */
  readonly seepIntervalMs: number;
  /** 渗油岩缝每次回填量（每格）。 */
  readonly seepAmountPerTile: number;
  /** 渗油岩缝回填总量上限（整条油洼累计）。 */
  readonly seepMaxTotal: number;
}

/** M9：可燃菌丛 + 物体间火势蔓延 + 燃烧物伤人。 */
export interface ObjectFireSpreadConfig {
  /** 燃烧中的可燃物尝试点燃半径内邻居的间隔（ms）。 */
  readonly spreadDelayMs: number;
  /** 蔓延判定半径（px）。 */
  readonly spreadRadiusPx: number;
  /** 一次点燃形成的事件链最多点燃多少个对象（含首个）。 */
  readonly maxChain: number;
  /** 燃烧中对象的火焰危险区半径（px），喂给现有 FireHazardGate。 */
  readonly burningObjectHazardRadiusPx: number;
}

/** M10：湿地（积水格）。 */
export interface WetlandConfig {
  /** 冻结时长倍率（湿身的活体）。 */
  readonly wetFreezeScale: number;
  /** 湿地/浅水格上火区燃料消耗速度倍率（烧得快、灭得快）。 */
  readonly wetFireBurnScale: number;
  /** 水瓶落点临时湿地格的寿命（ms）。 */
  readonly bottleWetTileMs: number;
  /** 湿地占据的地下水域主题格：距水 ≤ 此距离（格）且可走才标记。 */
  readonly wetlandDistanceTiles: number;
  /** 油洼在湿地格上着火时燃烧速率减半的倍率。 */
  readonly oilOnWetBurnScale: number;
}

export const ECOLOGY_REACTION_CONFIG: {
  readonly oilFire: OilFireConfig;
  readonly objectFire: ObjectFireSpreadConfig;
  readonly wetland: WetlandConfig;
} = {
  oilFire: {
    spreadDelayMs: 150,
    burnOilPerSecond: 20,
    cellHazardRadiusPx: 10,
    maxBurningCells: 160,
    seedOilPerTile: 60,
    seepIntervalMs: 20_000,
    seepAmountPerTile: 30,
    seepMaxTotal: 600,
  },
  objectFire: {
    spreadDelayMs: 400,
    spreadRadiusPx: 24,
    maxChain: 12,
    burningObjectHazardRadiusPx: 14,
  },
  wetland: {
    wetFreezeScale: 1.5,
    wetFireBurnScale: 1.6,
    bottleWetTileMs: 10_000,
    wetlandDistanceTiles: 3,
    oilOnWetBurnScale: 0.5,
  },
} as const;
