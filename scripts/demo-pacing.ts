import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import terrainData from '../src/data/gameplay/terrain.json';
import type { TerrainFile } from '../src/types/gameplay';
import { FIRST_LAYER_MAP_CONFIG } from '../src/systems/map/mapConfig';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';
import { TerrainGrid } from '../src/systems/map/TerrainGrid';
import {
  demoRouteStages,
  planDemoRoutes,
  type DemoRoutePlan,
  type DemoRouteStage,
} from '../src/game/pacing/demoRoute';

/** 本脚本唯一参数入口；默认必须完整运行固定 20 seed，不静默修改任何地图设计值。 */
const PACING_QA = {
  seeds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
  outputPath: 'temp/demo-pacing.json',
  adjacency: 8,
} as const;

interface Distribution {
  readonly count: number;
  readonly min: number;
  readonly median: number;
  readonly max: number;
  readonly p10: number;
  readonly p50: number;
  readonly p90: number;
}

interface RouteAggregate {
  readonly totalDistance: Distribution;
  readonly detourRatio: Distribution;
  readonly reachableRate: Distribution;
  readonly expandedNodes: Distribution;
  readonly stageDistance: Record<DemoRouteStage, Distribution>;
}

interface SeedRun {
  readonly seed: number;
  readonly usedFallback: boolean | null;
  readonly fallback: boolean | null;
  readonly failure: boolean;
  readonly attempts: number | null;
  readonly mainChain: DemoRoutePlan | null;
  readonly allContent: DemoRoutePlan | null;
  readonly error?: string;
}

function rounded(value: number): number {
  return Number(value.toFixed(3));
}

function quantile(sorted: readonly number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  const position = (sorted.length - 1) * fraction;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const a = sorted[lower] ?? 0;
  const b = sorted[upper] ?? a;
  return rounded(a + (b - a) * (position - lower));
}

function distribution(values: readonly number[]): Distribution {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    count: sorted.length,
    min: sorted[0] ?? 0,
    median: quantile(sorted, 0.5),
    max: sorted.at(-1) ?? 0,
    p10: quantile(sorted, 0.1),
    p50: quantile(sorted, 0.5),
    p90: quantile(sorted, 0.9),
  };
}

function emptyStageDistribution(): Record<DemoRouteStage, Distribution> {
  return {
    spawn: distribution([]),
    resource: distribution([]),
    encounter: distribution([]),
    boss: distribution([]),
    exit: distribution([]),
  };
}

function aggregate(plans: readonly DemoRoutePlan[]): RouteAggregate {
  const stageDistance = emptyStageDistribution();
  for (const stage of demoRouteStages()) {
    stageDistance[stage] = distribution(plans.map((plan) => plan.stagePixelDistance[stage]));
  }
  return {
    totalDistance: distribution(plans.map((plan) => plan.summary.totalPixelDistance)),
    detourRatio: distribution(plans.map((plan) => plan.summary.detourRatio)),
    reachableRate: distribution(plans.map((plan) => plan.summary.reachableRate)),
    expandedNodes: distribution(plans.map((plan) => plan.summary.expandedNodes)),
    stageDistance,
  };
}

const terrainEntries = (terrainData as unknown as TerrainFile).entries;
const runs: SeedRun[] = [];
for (const seed of PACING_QA.seeds) {
  try {
    const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
    const terrain = new TerrainGrid(result.level, terrainEntries);
    const route = planDemoRoutes(result, terrain, { adjacency: PACING_QA.adjacency });
    runs.push({
      seed,
      usedFallback: result.usedFallback,
      fallback: result.usedFallback,
      failure: route.mainChain.summary.failure || route.allContent.summary.failure,
      attempts: result.attempts,
      mainChain: route.mainChain,
      allContent: route.allContent,
    });
  } catch (error) {
    runs.push({
      seed,
      usedFallback: null,
      fallback: null,
      failure: true,
      attempts: null,
      mainChain: null,
      allContent: null,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

const mainChainPlans = runs.flatMap((run) => run.mainChain ? [run.mainChain] : []);
const allContentPlans = runs.flatMap((run) => run.allContent ? [run.allContent] : []);
const fallbackSeeds = runs.filter((run) => run.usedFallback === true).map((run) => run.seed);
const failureSeeds = runs.filter((run) => run.failure).map((run) => run.seed);
const report = {
  parameters: {
    seeds: PACING_QA.seeds,
    adjacency: PACING_QA.adjacency,
    tileSize: FIRST_LAYER_MAP_CONFIG.tileSize,
    widthTiles: FIRST_LAYER_MAP_CONFIG.widthTiles,
    heightTiles: FIRST_LAYER_MAP_CONFIG.heightTiles,
    distanceUnit: 'logical_px',
  },
  runs,
  aggregate: {
    mainChain: aggregate(mainChainPlans),
    allContent: aggregate(allContentPlans),
  },
  fallbackSeeds,
  failureSeeds,
};
const outputPath = resolve(PACING_QA.outputPath);
mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({
  outputPath,
  seeds: runs.length,
  mainChainDistance: report.aggregate.mainChain.totalDistance,
  allContentDistance: report.aggregate.allContent.totalDistance,
  fallbackSeeds,
  failureSeeds,
}, null, 2));
if (failureSeeds.length > 0) process.exitCode = 1;
