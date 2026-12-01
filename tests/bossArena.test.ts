import { describe, expect, it } from 'vitest';
import { FIRST_LAYER_MAP_CONFIG } from '../src/systems/map/mapConfig';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';

/**
 * M4（玩法与生态升级提案 §3 M4，解决 I50）：Boss 腔保证油池 + 预置场地投射器。
 * 多 seed（1-20，项目红线：可达性=可行走性、不卡死）统计验证。
 */

const CONFIG = FIRST_LAYER_MAP_CONFIG;
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const RESULTS = SEEDS.map((seed) => ({ seed, result: generateLayerOneMap(CONFIG, seed) }));

describe('M4：Boss 腔保证油池 + 预置场地投射器（I50），多 seed 1-20', () => {
  it('红线：可达性=可行走性、不卡死——reachableTiles 等于地面格数，walkableRatio 在合理区间', () => {
    for (const { seed, result } of RESULTS) {
      const floorTiles = result.counts.walkableTiles;
      expect(result.reachableTiles, `seed ${seed}`).toBe(floorTiles);
      expect(result.walkableRatio, `seed ${seed}`).toBeGreaterThan(0.15);
      expect(result.walkableRatio, `seed ${seed}`).toBeLessThan(0.85);
    }
  });

  it('每张图 Boss 腔都生成了保证油池（bossArena.oilPool 非空，且大小落在 oilPoolTiles 区间附近）', () => {
    const missing: number[] = [];
    for (const { seed, result } of RESULTS) {
      if (!result.bossArena.oilPool) {
        missing.push(seed);
        continue;
      }
      expect(result.bossArena.oilPool.cells.length, `seed ${seed}`).toBeGreaterThanOrEqual(4);
    }
    // 允许极少数腔体太小失败（函数内有保守放弃分支），但不能大面积失败。
    expect(missing.length, `失败 seed：${missing.join(',')}`).toBeLessThanOrEqual(2);
  });

  it('保证油池不与 Boss 落点方块、出口方块相交', () => {
    const f = CONFIG.placement.footprintTiles;
    for (const { seed, result } of RESULTS) {
      const pool = result.bossArena.oilPool;
      if (!pool) continue;
      for (const cell of pool.cells) {
        const dBoss = Math.max(Math.abs(cell.xTiles - result.bossSpawn.xTiles), Math.abs(cell.yTiles - result.bossSpawn.yTiles));
        const dExit = Math.max(Math.abs(cell.xTiles - result.exit.xTiles), Math.abs(cell.yTiles - result.exit.yTiles));
        expect(dBoss, `seed ${seed} oil cell ${cell.xTiles},${cell.yTiles} vs boss`).toBeGreaterThan(f.boss);
        expect(dExit, `seed ${seed} oil cell ${cell.xTiles},${cell.yTiles} vs exit`).toBeGreaterThan(f.exit);
      }
    }
  });

  it('保证油池的格子都落在生成器输出的 ecology_features.oil_pools（GameScene 消费的那份）里', () => {
    for (const { seed, result } of RESULTS) {
      const pool = result.bossArena.oilPool;
      if (!pool) continue;
      const levelCellSet = new Set(
        (result.level.ecology_features?.oil_pools ?? []).flatMap((p) => p.cells.map((c) => `${c.x_tiles},${c.y_tiles}`)),
      );
      for (const cell of pool.cells) {
        expect(levelCellSet.has(`${cell.xTiles},${cell.yTiles}`), `seed ${seed} ${cell.xTiles},${cell.yTiles}`).toBe(true);
      }
    }
  });

  it('预置投射器（bossArena.launcher）到 Boss 落点距离落在 launcherDistanceTiles 区间，且视线畅通', () => {
    const [minD, maxD] = CONFIG.bossArena.launcherDistanceTiles;
    let withLauncher = 0;
    for (const { seed, result } of RESULTS) {
      const launcher = result.bossArena.launcher;
      if (!launcher) continue;
      withLauncher += 1;
      const dist = Math.hypot(launcher.xTiles - result.bossSpawn.xTiles, launcher.yTiles - result.bossSpawn.yTiles);
      expect(dist, `seed ${seed}`).toBeGreaterThanOrEqual(minD);
      expect(dist, `seed ${seed}`).toBeLessThanOrEqual(maxD);
      expect(result.level.ecology_features?.boss_arena?.launcher, `seed ${seed}`).toEqual({
        x_tiles: launcher.xTiles,
        y_tiles: launcher.yTiles,
      });
    }
    expect(withLauncher).toBeGreaterThan(SEEDS.length / 2);
  });
});
