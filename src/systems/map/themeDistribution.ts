import type { LayerOneMapConfig, TileRect } from './mapConfig';
import type { TileCellGrid } from './caveCarver';
import type { SeededRng } from './seededRandom';

/**
 * 生态主题（Step F）：幽暗岩窟 / 荧光菌林 / 地下水域。
 * 按 V1.0 口径，主题是可在任意位置出现、可交错的风格标签，不是固定区域。
 */

export type EcologicalTheme = 'dark_rock' | 'luminous_fungus' | 'underground_water';

export interface ThemeRegion {
  readonly theme: EcologicalTheme;
  readonly bounds: TileRect;
}

export interface ThemeDistribution {
  readonly regions: readonly ThemeRegion[];
}

/**
 * 为地图分配生态主题区域。
 * 算法：将地图分成 3-5 个大区域，每个区域随机分配一个主题，允许重叠交错。
 */
export function distributeThemes(
  grid: TileCellGrid,
  config: LayerOneMapConfig,
  rng: SeededRng,
): ThemeDistribution {
  const regionCount = rng.rangeInclusive(3, 5);
  const regions: ThemeRegion[] = [];
  const themes: EcologicalTheme[] = ['dark_rock', 'luminous_fungus', 'underground_water'];
  
  for (let i = 0; i < regionCount; i += 1) {
    const theme = themes[rng.intBelow(themes.length)] ?? 'dark_rock';
    const region = generateThemeRegion(grid, config, rng, theme);
    if (region) {
      regions.push(region);
    }
  }
  
  return { regions };
}

function generateThemeRegion(
  grid: TileCellGrid,
  config: LayerOneMapConfig,
  rng: SeededRng,
  theme: EcologicalTheme,
): ThemeRegion | null {
  const margin = config.marginTiles + 4;
  const minWidth = Math.floor(grid.widthTiles / 4);
  const maxWidth = Math.floor(grid.widthTiles / 2);
  const minHeight = Math.floor(grid.heightTiles / 4);
  const maxHeight = Math.floor(grid.heightTiles / 2);
  
  const width = rng.rangeInclusive(minWidth, maxWidth);
  const height = rng.rangeInclusive(minHeight, maxHeight);
  
  const x = rng.rangeInclusive(margin, grid.widthTiles - width - margin);
  const y = rng.rangeInclusive(margin, grid.heightTiles - height - margin);
  
  return {
    theme,
    bounds: { xTiles: x, yTiles: y, widthTiles: width, heightTiles: height },
  };
}

/**
 * 查询某格的主主题（取第一个覆盖该格的区域）。
 */
export function getThemeAt(
  distribution: ThemeDistribution,
  xTiles: number,
  yTiles: number,
): EcologicalTheme | null {
  for (const region of distribution.regions) {
    const { bounds } = region;
    if (
      xTiles >= bounds.xTiles &&
      xTiles < bounds.xTiles + bounds.widthTiles &&
      yTiles >= bounds.yTiles &&
      yTiles < bounds.yTiles + bounds.heightTiles
    ) {
      return region.theme;
    }
  }
  return null;
}

/**
 * 获取主题的 tint 颜色（用于渲染）。
 */
export function getThemeTint(theme: EcologicalTheme): number {
  switch (theme) {
    case 'dark_rock':
      return 0x444455; // 深灰蓝
    case 'luminous_fungus':
      return 0x3ED6B0; // 青绿荧光
    case 'underground_water':
      return 0x4488AA; // 蓝绿
  }
}
