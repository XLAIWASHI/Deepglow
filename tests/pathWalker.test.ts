import { describe, expect, it } from 'vitest';
import { CELL_DEEP_WATER, CELL_FLOOR, CELL_WALL, TileCellGrid } from '../src/systems/map/caveCarver';
import {
  FIRST_LAYER_MAP_CONFIG,
  LayerOneMapConfigError,
  validateLayerOneMapConfig,
  type LayerOneMapConfig,
  type PathWalkerConfig,
  type TilePoint,
} from '../src/systems/map/mapConfig';
import { carveNaturalRoute, type CarvedRoutePath } from '../src/systems/map/pathWalker';
import { SeededRng } from '../src/systems/map/seededRandom';

/**
 * 自然通道步行器（Step C）的纯逻辑契约。
 * V1.0 的红线是「通道必须弯曲、变宽、多折」，但「看起来弯」不可断言，所以这里量骨架：
 * 连通性、端点必然抵达、宽度档、直段上界、绕路倍率、实心边不被挖穿、同 seed 复现、异 seed 换路径。
 * 区间与节奏一律从 FIRST_LAYER_MAP_CONFIG.paths 取，测试里不写死格数。
 */

const PATHS = FIRST_LAYER_MAP_CONFIG.paths;
const MARGIN = FIRST_LAYER_MAP_CONFIG.marginTiles;
const SEEDS = [1, 42, 777, FIRST_LAYER_MAP_CONFIG.defaultSeed, 999_999, 123_456_789, 4242, 31337];

function withPaths(overrides: Partial<PathWalkerConfig>, base: LayerOneMapConfig = FIRST_LAYER_MAP_CONFIG): LayerOneMapConfig {
  return { ...base, paths: { ...base.paths, ...overrides } };
}

function gridOf(config: LayerOneMapConfig = FIRST_LAYER_MAP_CONFIG): TileCellGrid {
  return new TileCellGrid(config.widthTiles, config.heightTiles, CELL_WALL);
}

/** 一组长短、方向、跨距各异的端点，覆盖横走/竖走/斜向/贴边/近距离。 */
function endpointPairs(config: LayerOneMapConfig = FIRST_LAYER_MAP_CONFIG): { from: TilePoint; to: TilePoint }[] {
  const w = config.widthTiles;
  const h = config.heightTiles;
  const m = MARGIN + 3;
  return [
    { from: { xTiles: m, yTiles: m }, to: { xTiles: w - m, yTiles: h - m } },
    { from: { xTiles: w - m, yTiles: m }, to: { xTiles: m, yTiles: h - m } },
    { from: { xTiles: m, yTiles: Math.floor(h / 2) }, to: { xTiles: w - m, yTiles: Math.floor(h / 2) } },
    { from: { xTiles: Math.floor(w / 2), yTiles: m }, to: { xTiles: Math.floor(w / 2), yTiles: h - m } },
    { from: { xTiles: Math.floor(w / 2) - 4, yTiles: Math.floor(h / 2) - 3 }, to: { xTiles: Math.floor(w / 2) + 5, yTiles: Math.floor(h / 2) + 4 } },
    { from: { xTiles: m, yTiles: m }, to: { xTiles: m + 9, yTiles: m + 7 } },
    { from: { xTiles: m, yTiles: h - m }, to: { xTiles: m + 2, yTiles: m } },
  ];
}

function walk(
  from: TilePoint,
  to: TilePoint,
  seed: number,
  options?: { grid?: TileCellGrid; config?: LayerOneMapConfig },
): { spine: CarvedRoutePath; grid: TileCellGrid; config: LayerOneMapConfig } {
  const config = options?.config ?? FIRST_LAYER_MAP_CONFIG;
  const grid = options?.grid ?? gridOf(config);
  const spine = carveNaturalRoute(grid, from, to, config.paths, MARGIN, new SeededRng(seed));
  return { spine, grid, config };
}

/** 逐格位移：4 连通要求相邻骨架点恰好差 1 格。 */
function stepDeltas(spine: CarvedRoutePath): number[] {
  return spine.points.slice(1).map((point, index) => {
    const prev = spine.points[index] ?? point;
    return Math.abs(point.xTiles - prev.xTiles) + Math.abs(point.yTiles - prev.yTiles);
  });
}

/** 骨架里连续同向的段长——通道「人工直线」的真实长度，与整图墙面度量互补。 */
function straightRuns(spine: CarvedRoutePath): number[] {
  const runs: number[] = [];
  let current = 1;
  for (let index = 2; index < spine.points.length; index += 1) {
    const a = spine.points[index - 2];
    const b = spine.points[index - 1];
    const c = spine.points[index];
    if (!a || !b || !c) continue;
    const sameDir = b.xTiles - a.xTiles === c.xTiles - b.xTiles && b.yTiles - a.yTiles === c.yTiles - b.yTiles;
    if (sameDir) current += 1;
    else {
      runs.push(current);
      current = 1;
    }
  }
  if (spine.points.length > 1) runs.push(current);
  return runs;
}

function reachable(grid: TileCellGrid, from: TilePoint, to: TilePoint): boolean {
  const seen = new Set<number>([from.yTiles * grid.widthTiles + from.xTiles]);
  const queue: TilePoint[] = [from];
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head];
    if (!cell) continue;
    if (cell.xTiles === to.xTiles && cell.yTiles === to.yTiles) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cell.xTiles + dx;
      const ny = cell.yTiles + dy;
      const key = ny * grid.widthTiles + nx;
      if (seen.has(key) || !grid.isWalkable(nx, ny)) continue;
      seen.add(key);
      queue.push({ xTiles: nx, yTiles: ny });
    }
  }
  return false;
}

function fingerprint(spine: CarvedRoutePath): string {
  return spine.points.map((p) => `${p.xTiles},${p.yTiles}`).join('|') + '#' + spine.widths.join('');
}

describe('通道配置自校验', () => {
  it('默认配置的通道参数全部合法', () => {
    expect(() => validate(FIRST_LAYER_MAP_CONFIG)).not.toThrow();
    const [minWidth, maxWidth] = PATHS.widthTiles;
    expect(minWidth).toBeGreaterThanOrEqual(2);
    expect(maxWidth).toBeGreaterThan(minWidth);
    expect(PATHS.turnChance).toBeGreaterThan(0);
    expect(PATHS.meanderChance).toBeGreaterThan(0);
    expect(PATHS.widthChangeChance).toBeGreaterThan(0);
  });

  it.each([
    ['宽度下界小于 1', { widthTiles: [0, 4] as [number, number] }],
    ['宽度区间倒挂', { widthTiles: [4, 2] as [number, number] }],
    ['直段下界小于 1', { minStraightTiles: 0 }],
    ['直段上界不大于下界', { minStraightTiles: 5, maxStraightTiles: 5 }],
    ['转向概率越界', { turnChance: 1.5 }],
    ['绕路概率为负', { meanderChance: -0.1 }],
    ['变宽概率越界', { widthChangeChance: 2 }],
    ['末段收尾距离小于 1', { finalApproachTiles: 0 }],
    ['外扩量为负', { leewayTiles: -1 }],
    ['步长倍率小于 1', { stepFactorLimit: 0.5 }],
  ])('非法通道配置 %s 直接抛错', (_label, overrides) => {
    expect(() => validate(withPaths(overrides))).toThrow(LayerOneMapConfigError);
  });
});

function validate(config: LayerOneMapConfig): void {
  validateLayerOneMapConfig(config);
}

describe('通道骨架的硬保证', () => {
  it.each(SEEDS)('seed %i：骨架 4 连通且一定走到目标', (seed) => {
    for (const { from, to } of endpointPairs()) {
      const { spine } = walk(from, to, seed);
      expect(spine.points[0]).toEqual(from);
      expect(spine.points.at(-1)).toEqual(to);
      expect(spine.widths.length).toBe(spine.points.length);
      expect(stepDeltas(spine).every((delta) => delta === 1)).toBe(true);
    }
  });

  it.each(SEEDS)('seed %i：骨架格与落笔带宽全部是地板', (seed) => {
    for (const { from, to } of endpointPairs()) {
      const { spine, grid, config } = walk(from, to, seed);
      const [minWidth, maxWidth] = config.paths.widthTiles;
      for (let index = 0; index < spine.points.length; index += 1) {
        const point = spine.points[index];
        const width = spine.widths[index];
        if (!point || width === undefined) continue;
        expect(grid.cellAt(point.xTiles, point.yTiles)).toBe(CELL_FLOOR);
        expect(width).toBeGreaterThanOrEqual(minWidth);
        expect(width).toBeLessThanOrEqual(maxWidth);
        // 落笔块是 width×width（half = width>>1），窄档只覆盖骨架格的左上一侧，不能按 ±1 断言。
        const half = width >> 1;
        for (let dy = 0; dy < width; dy += 1) {
          for (let dx = 0; dx < width; dx += 1) {
            expect(grid.cellAt(point.xTiles - half + dx, point.yTiles - half + dy)).toBe(CELL_FLOOR);
          }
        }
      }
    }
  });

  it.each(SEEDS)('seed %i：端点在整图上因通道而互通', (seed) => {
    for (const { from, to } of endpointPairs()) {
      const { grid } = walk(from, to, seed);
      expect(reachable(grid, from, to)).toBe(true);
    }
  });

  it('通道把深水填成地板：小路永远不被湖切断', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const grid = gridOf(config);
    const { from, to } = endpointPairs(config)[0] ?? { from: { xTiles: 10, yTiles: 10 }, to: { xTiles: 120, yTiles: 90 } };
    grid.fillRect({ xTiles: from.xTiles, yTiles: from.yTiles, widthTiles: to.xTiles - from.xTiles + 1, heightTiles: 1 }, CELL_DEEP_WATER);
    const spine = carveNaturalRoute(grid, from, to, config.paths, MARGIN, new SeededRng(20261123));
    for (const point of spine.points) {
      expect(grid.cellAt(point.xTiles, point.yTiles)).toBe(CELL_FLOOR);
    }
  });

  it('不挖穿四周实心边：贴边端点也只留 marginTiles 的墙', () => {
    const config = FIRST_LAYER_MAP_CONFIG;
    const pairs: { from: TilePoint; to: TilePoint }[] = [
      { from: { xTiles: MARGIN, yTiles: MARGIN }, to: { xTiles: config.widthTiles - MARGIN, yTiles: config.heightTiles - MARGIN } },
      { from: { xTiles: MARGIN + 1, yTiles: config.heightTiles - MARGIN - 1 }, to: { xTiles: config.widthTiles - MARGIN - 1, yTiles: MARGIN + 1 } },
    ];
    for (const { from, to } of pairs) {
      for (const seed of SEEDS) {
        const { grid } = walk(from, to, seed);
        for (let x = 0; x < grid.widthTiles; x += 1) {
          for (let ring = 0; ring < MARGIN; ring += 1) {
            expect(grid.cellAt(x, ring)).toBe(CELL_WALL);
            expect(grid.cellAt(x, grid.heightTiles - 1 - ring)).toBe(CELL_WALL);
            expect(grid.cellAt(ring, x)).toBe(CELL_WALL);
            expect(grid.cellAt(grid.widthTiles - 1 - ring, x)).toBe(CELL_WALL);
          }
        }
      }
    }
  });

  it('预算被压到极限（走不完）时，收尾仍然逐格接通目标', () => {
    // stepFactorLimit 下限是 1：位移并列时预算刚好等于曼哈顿距离，主循环必然耗尽预算交给 finishWalk。
    const config = withPaths({ stepFactorLimit: 1, meanderChance: 0.6, leewayTiles: 30 });
    for (const seed of SEEDS) {
      for (const { from, to } of endpointPairs(config)) {
        const { spine } = walk(from, to, seed, { config });
        expect(spine.points[0]).toEqual(from);
        expect(spine.points.at(-1)).toEqual(to);
        expect(stepDeltas(spine).every((delta) => delta === 1)).toBe(true);
        expect(reachable(walk(from, to, seed, { config }).grid, from, to)).toBe(true);
      }
    }
  });

  it('两端点重合时只落一笔，不死循环', () => {
    const point = { xTiles: 40, yTiles: 40 };
    const { spine, grid } = walk(point, point, 7);
    expect(spine.points).toEqual([point]);
    expect(grid.cellAt(point.xTiles, point.yTiles)).toBe(CELL_FLOOR);
  });
});

describe('通道形状达到 V1.0 的「弯曲 + 变宽 + 多折」口径', () => {
  // 末段收尾（finalApproachTiles 内直接朝目标推进）会与前一阶段同向，因此单段上界是「节奏 + 收尾」而不是节奏本身。
  const runBound = PATHS.maxStraightTiles + PATHS.finalApproachTiles;

  it.each(SEEDS)('seed %i：最长直段不超过 %i 格', (seed) => {
    for (const { from, to } of endpointPairs()) {
      const { spine } = walk(from, to, seed);
      const longest = Math.max(...straightRuns(spine));
      expect(longest).toBeLessThanOrEqual(runBound);
    }
  });

  it('直段长度不是单一值：通道有碎折也有较长直线段', () => {
    const lengths = new Set<number>();
    for (const seed of SEEDS) {
      for (const { from, to } of endpointPairs()) {
        for (const run of straightRuns(walk(from, to, seed).spine)) lengths.add(run);
      }
    }
    expect(lengths.size).toBeGreaterThanOrEqual(Math.min(3, PATHS.maxStraightTiles));
    expect(Math.min(...lengths)).toBeLessThanOrEqual(PATHS.minStraightTiles);
  });

  it('通道确实绕路：骨架长度明显大于曼哈顿距离，但不失控', () => {
    for (const seed of SEEDS) {
      for (const { from, to } of endpointPairs()) {
        const distance = Math.abs(to.xTiles - from.xTiles) + Math.abs(to.yTiles - from.yTiles);
        if (distance < 30) continue;
        const ratio = walk(from, to, seed).spine.points.length / distance;
        expect(ratio).toBeGreaterThan(1.1);
        expect(ratio).toBeLessThanOrEqual(PATHS.stepFactorLimit + 1);
      }
    }
  });

  it('宽度在区间内连续变化，长通道至少出现 2 个宽度档', () => {
    const [minWidth, maxWidth] = PATHS.widthTiles;
    const buckets = new Set<number>();
    for (const seed of SEEDS) {
      for (const { from, to } of endpointPairs()) {
        const widths = walk(from, to, seed).spine.widths;
        widths.forEach((width) => {
          expect(width).toBeGreaterThanOrEqual(minWidth);
          expect(width).toBeLessThanOrEqual(maxWidth);
        });
        const distance = Math.abs(to.xTiles - from.xTiles) + Math.abs(to.yTiles - from.yTiles);
        if (distance >= 30) buckets.add(new Set(widths).size);
      }
    }
    expect(Math.min(...buckets)).toBeGreaterThanOrEqual(2);
  });

  it('相邻通道步的宽度只变 1 档：变宽是渐变而不是跳变', () => {
    for (const seed of SEEDS) {
      for (const { from, to } of endpointPairs()) {
        const widths = walk(from, to, seed).spine.widths;
        for (let index = 1; index < widths.length; index += 1) {
          expect(Math.abs((widths[index] ?? 0) - (widths[index - 1] ?? 0))).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('通道的确定性与跨 seed 差异', () => {
  it('同 seed 同端点：骨架逐格逐宽完全复现', () => {
    for (const { from, to } of endpointPairs()) {
      expect(fingerprint(walk(from, to, 20261123).spine)).toBe(fingerprint(walk(from, to, 20261123).spine));
    }
  });

  it('不同 seed：同一对端点得到不同通道', () => {
    let differing = 0;
    let compared = 0;
    for (const { from, to } of endpointPairs()) {
      for (let index = 1; index < SEEDS.length; index += 1) {
        compared += 1;
        if (fingerprint(walk(from, to, SEEDS[0] ?? 0).spine) !== fingerprint(walk(from, to, SEEDS[index] ?? 0).spine)) {
          differing += 1;
        }
      }
    }
    expect(compared).toBeGreaterThan(0);
    expect(differing).toBe(compared);
  });

  it('只改通道参数不影响节点布局：差异来自通道本身', () => {
    const config = withPaths({ turnChance: 1 });
    const { from, to } = endpointPairs()[0] ?? { from: { xTiles: 10, yTiles: 10 }, to: { xTiles: 200, yTiles: 100 } };
    const relaxed = walk(from, to, 5, { config }).spine;
    const strict = walk(from, to, 5).spine;
    expect(fingerprint(relaxed)).not.toBe(fingerprint(strict));
    expect(relaxed.points.length).toBeGreaterThan(strict.points.length * 0.5);
  });
});
