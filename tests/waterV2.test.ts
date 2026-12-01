import { describe, expect, it } from 'vitest';
import { CELL_FLOOR, CELL_SHALLOW_WATER, CELL_WALL, TileCellGrid } from '../src/systems/map/caveCarver';
import { fillEnclosedLakeIslands, LAKE_ISLAND_FILL_MAX_TILES } from '../src/systems/map/hydrology';
import { FIRST_LAYER_MAP_CONFIG } from '../src/systems/map/mapConfig';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';
import { classifyBankPixel, ICE_LOOK, iceCoverage, iceInterior, iceRevealThreshold, WATER_BANK } from '../src/game/water/waterSurface';

const SMALL_CONFIG = {
  ...FIRST_LAYER_MAP_CONFIG,
  widthTiles: 24,
  heightTiles: 16,
  marginTiles: 1,
  lakes: { ...FIRST_LAYER_MAP_CONFIG.lakes, hydrology: { ...FIRST_LAYER_MAP_CONFIG.lakes.hydrology, maxWaterRatio: 0.9 } },
};

function lake(): TileCellGrid {
  const grid = new TileCellGrid(24, 16, CELL_WALL);
  grid.fillRect({ xTiles: 2, yTiles: 2, widthTiles: 20, heightTiles: 12 }, CELL_FLOOR);
  grid.fillRect({ xTiles: 5, yTiles: 4, widthTiles: 14, heightTiles: 8 }, CELL_SHALLOW_WATER);
  return grid;
}

describe('湖内小岛回填（用户 2026-11-27 21:47「水中间不要有空洞」）', () => {
  it('四邻全是水的小块地板/岩块回填成浅水；碰到岸的地板条保留', () => {
    const grid = lake();
    grid.fillRect({ xTiles: 8, yTiles: 6, widthTiles: 2, heightTiles: 2 }, CELL_FLOOR);
    grid.setCell(14, 7, CELL_WALL);
    // 从岸边伸进湖里的半岛：连着岸，不是空洞。
    grid.fillRect({ xTiles: 5, yTiles: 9, widthTiles: 4, heightTiles: 1 }, CELL_FLOOR);
    const before = grid.counts().walkableTiles;
    const result = fillEnclosedLakeIslands(grid, SMALL_CONFIG);
    expect(result).toEqual({ filledIslands: 2, filledTiles: 5, keptIslands: 0 });
    expect(grid.cellAt(8, 6)).toBe(CELL_SHALLOW_WATER);
    expect(grid.cellAt(14, 7)).toBe(CELL_SHALLOW_WATER);
    expect(grid.cellAt(6, 9)).toBe(CELL_FLOOR);
    // 浅水可走：回填只会让可走格变多，不会切断通路。
    expect(grid.counts().walkableTiles).toBe(before + 1);
  });

  it('水量预算用完时不回填（与其他水文步骤同一预算），保留并计数', () => {
    const grid = lake();
    grid.fillRect({ xTiles: 8, yTiles: 6, widthTiles: 2, heightTiles: 2 }, CELL_FLOOR);
    const tight = { ...SMALL_CONFIG, lakes: { ...SMALL_CONFIG.lakes, hydrology: { ...SMALL_CONFIG.lakes.hydrology, maxWaterRatio: 0.1 } } };
    expect(fillEnclosedLakeIslands(grid, tight)).toEqual({ filledIslands: 0, filledTiles: 0, keptIslands: 1 });
  });

  it('保护区里的小岛保留并计数；超过面积上限的陆块不算空洞', () => {
    const grid = lake();
    grid.fillRect({ xTiles: 8, yTiles: 6, widthTiles: 2, heightTiles: 2 }, CELL_FLOOR);
    const kept = fillEnclosedLakeIslands(grid, SMALL_CONFIG, [{ point: { xTiles: 8, yTiles: 6 }, radiusTiles: 0 }]);
    expect(kept).toEqual({ filledIslands: 0, filledTiles: 0, keptIslands: 1 });
    expect(grid.cellAt(9, 7)).toBe(CELL_FLOOR);
    const big = lake();
    big.fillRect({ xTiles: 7, yTiles: 5, widthTiles: 10, heightTiles: 6 }, CELL_FLOOR);
    expect(60).toBeLessThanOrEqual(LAKE_ISLAND_FILL_MAX_TILES);
    const capped = fillEnclosedLakeIslands(big, SMALL_CONFIG, [], 30);
    expect(capped.filledIslands).toBe(0);
  });

  it('正式图 seed 1–3：生成后湖里不再有未保护的封闭小岛，且仍一次通过校验、全部可走格可达', () => {
    for (const seed of [1, 2, 3]) {
      const map = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
      expect(map.failures).toEqual([]);
      expect(map.usedFallback).toBe(false);
      expect(map.reachableTiles).toBe(map.counts.walkableTiles);
      const grid = new TileCellGrid(map.level.width_tiles, map.level.height_tiles, CELL_WALL);
      const palette = map.level.terrain_palette;
      map.level.rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x += 1) {
          const id = palette[row[x] ?? ''];
          grid.setCell(x, y, id === 'ground' ? CELL_FLOOR : id === 'shallow_water' ? CELL_SHALLOW_WATER : id === 'deep_water' ? 2 : CELL_WALL);
        }
      });
      const zones = [
        ...map.nodes.map((node) => ({ point: node.center, radiusTiles: node.radiusTiles + 2 })),
        { point: map.spawn, radiusTiles: 3 },
        ...map.branchTips.map((tip) => ({ point: tip, radiusTiles: 2 })),
      ];
      const again = fillEnclosedLakeIslands(grid, FIRST_LAYER_MAP_CONFIG, zones);
      expect(again.filledIslands, `seed ${seed}`).toBe(0);
    }
  }, 30000);
});

describe('冰面外观（1.2 打磨 a：从岸向内冻结、冻满后整片都是冰）', () => {
  it('离岸程度：岸线处 0、数据图插值到 1 处为 1', () => {
    expect(iceInterior(WATER_BANK.maskThreshold)).toBe(0);
    expect(iceInterior(1)).toBe(1);
    expect(iceInterior(0.2)).toBe(0);
  });

  it('同样的噪声下，贴岸像素先冻上、后化开；冰层 level=1 时任何像素都完全是冰，level=0 时都没有冰', () => {
    for (const noise of [0, 0.3, 0.7, 1]) {
      const shore = iceRevealThreshold(0, noise);
      const inner = iceRevealThreshold(1, noise);
      expect(shore).toBeLessThan(inner);
      for (const level of [0.2, 0.4, 0.6]) expect(iceCoverage(level, shore)).toBeGreaterThanOrEqual(iceCoverage(level, inner));
      expect(iceCoverage(1, inner)).toBe(1);
      expect(iceCoverage(1, shore)).toBe(1);
      expect(iceCoverage(0, shore)).toBe(0);
    }
    expect(ICE_LOOK.spreadMax + ICE_LOOK.spreadSoftness).toBeLessThan(1);
    expect(ICE_LOOK.spreadMin - ICE_LOOK.spreadSoftness).toBeGreaterThan(0);
  });

  it('厚冰偏深青、薄冰偏白：薄冰各通道都比厚冰亮', () => {
    ICE_LOOK.thin.forEach((value, index) => expect(value).toBeGreaterThan(ICE_LOOK.thick[index]!));
  });
});

describe('水面岸沿（水位低于地面 1/3 格）', () => {
  it('南向岸崖面约 5px（16px 格的 1/3），东西侧沿更窄，北岸只有 1px 亮边，崖下接一道暗影', () => {
    expect(WATER_BANK.faceHeightPx).toBeGreaterThanOrEqual(5);
    expect(WATER_BANK.faceHeightPx).toBeLessThanOrEqual(6);
    expect(WATER_BANK.sideLipPx).toBeLessThan(WATER_BANK.faceHeightPx);
    expect(WATER_BANK.northLipPx).toBe(1);
    const far = Number.POSITIVE_INFINITY;
    expect(classifyBankPixel(1, far, far, far)).toBe('face');
    expect(classifyBankPixel(WATER_BANK.faceHeightPx, far, far, far)).toBe('face');
    expect(classifyBankPixel(WATER_BANK.faceHeightPx + 1, far, far, far)).toBe('contactShadow');
    expect(classifyBankPixel(WATER_BANK.faceHeightPx + WATER_BANK.contactShadowPx + 1, far, far, far)).toBe('water');
    expect(classifyBankPixel(far, 1, far, far)).toBe('side');
    expect(classifyBankPixel(far, far, WATER_BANK.sideLipPx + 1, far)).toBe('water');
    expect(classifyBankPixel(far, far, far, 1)).toBe('northLip');
    expect(classifyBankPixel(far, far, far, 2)).toBe('water');
    // 崖面优先于侧沿（转角处看到的是正面）。
    expect(classifyBankPixel(2, 1, far, far)).toBe('face');
  });
});
