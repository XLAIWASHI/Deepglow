import type { LevelDefinition, LevelFile } from '../types/level';
import caveData from '../data/levels/cave.json';
import { isDebugEnabled } from './debug';
import { chooseMapSeed, type RunState } from './RunState';
import { FIRST_LAYER_MAP_CONFIG } from '../systems/map/mapConfig';
import { generateLayerOneMap, type LayerOneMapResult } from '../systems/map/layerOneGenerator';

/**
 * 当前可运行的地图来源。
 * - cave_test：64×36 沙盒回归图，尺寸与布局只由 `src/data/levels/cave.json` 决定，不受正式地图配置影响。
 * - layer_one：256×144 正式第一层，由地图配置 + 本局种子生成。
 * 标题菜单按 DemoFlow 显式选择；DEV / `?debug=1` 下的 `?map=layer1` 仅保留调试解析，不再自动启动 GameScene。
 */
export type MapSourceId = 'cave_test' | 'layer_one';

export interface ActiveMap {
  readonly source: MapSourceId;
  readonly level: LevelDefinition;
  readonly seed: number;
  readonly layerOne: LayerOneMapResult | null;
}

const CAVE_FILE = caveData as unknown as LevelFile;

function requireCaveTest(): LevelDefinition {
  const level = CAVE_FILE.entries.find((entry) => entry.id === 'cave_test');
  if (!level) throw new Error('levels/cave.json 缺少 cave_test');
  return level;
}

/** 场景入口：流程模式决定地图，调试种子可覆盖；教学完成后的新流程种子必须优先于旧缓存。 */
export function resolveActiveMap(runState: RunState): ActiveMap {
  const requestedSeed = readRequestedSeed();
  const flowSeed = runState.flow.seed || FIRST_LAYER_MAP_CONFIG.defaultSeed;
  // I12：调试种子只决定第一局；重开后换流程里的新种子。
  const seed = chooseMapSeed(
    requestedSeed,
    runState.restartCount,
    runState.flow.seed || runState.assignMapSeed(flowSeed),
  );
  const modeSource: MapSourceId = runState.flow.mode === 'layer_one' ? 'layer_one' : 'cave_test';
  if (runState.flow.mode === 'title' ? readMapSource() === 'cave_test' : modeSource === 'cave_test') {
    return { source: 'cave_test', level: requireCaveTest(), seed, layerOne: null };
  }
  const layerOne = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
  return { source: 'layer_one', level: layerOne.level, seed, layerOne };
}

/** DEV / `?debug=1` 下的选图开关；生产环境恒为沙盒回归图。 */
export function readMapSource(): MapSourceId {
  if (!isDebugEnabled()) return 'cave_test';
  const requested = new URLSearchParams(window.location.search).get('map');
  if (requested === 'layer1' || requested === 'layer_one') return 'layer_one';
  return 'cave_test';
}

/** 调试指定种子（`?seed=123`）：只影响选图，不进入正式流程；正式入口由标题菜单提供。 */
export function readRequestedSeed(): number | null {
  if (!isDebugEnabled()) return null;
  const raw = new URLSearchParams(window.location.search).get('seed');
  if (raw === null || raw.trim() === '') return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}
