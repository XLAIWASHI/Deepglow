/**
 * 1.2 第 6 步：瓦片 v2（用户 2026-11-27 21:31 批准「按 v2 现在的样子接」）的纯逻辑。
 * 帧号与规则来自 temp/画面讨论/瓦片_v2/README.md 与 frames_v2.json（程序原创绘制，生成脚本 draw_tiles_v2.py 留在 temp）。
 * 只决定「每个显示格画哪一帧、什么材质、深墙压暗多少、装饰放哪」，不读 Phaser、不改碰撞与地图生成。
 *
 * 坐标约定：
 * - 世界格 (x,y)。显示格 (i,j) 的四个角＝世界格 TL(i-1,j-1)=1、TR(i,j-1)=2、BL(i-1,j)=4、BR(i,j)=8，code＝四角之和。
 * - 地面叠层显示层 (W+1)×(H+1)，整层偏移 (-8,-8)；墙顶显示层整层再上移 1 格，偏移 (-8,-24)，所以墙格 (x,y) 的墙顶画在屏幕格 (x,y-1)。
 * - 墙正面画在墙格自己（南邻不是墙时），墙脚阴影画在正面南侧的可走格。
 */
import { terrainHash } from './fluorescentTerrain';
import { sampleFbm } from './terrainNoise';
import type { EcologicalTheme } from './themeDistribution';

export const TILES_V2_ASSET_IDS = {
  ground: 'terrain_v2_ground',
  wall: 'terrain_v2_wall',
  decal: 'terrain_v2_decal',
  sprites: 'terrain_v2_sprites',
} as const;

export const CORNER_BITS = { TL: 1, TR: 2, BL: 4, BR: 8 } as const;

/** 双网格一张材质的帧表：code 1–15 → 帧；code 15 的全覆盖变体（第 0 个是主帧）；直边 3/5/10/12 的备用帧。 */
export interface DualGridTable {
  readonly codeFrames: readonly number[];
  readonly fullVariants: readonly number[];
  readonly edgeAlt: Readonly<Record<number, number>>;
}

/** 表的布局：code c → base+c；全覆盖变体 base+15、base+16..base+22；直边备用 base+23..base+26（墙顶 base=0，地面材质 base=16+32k）。 */
export function dualGridTableAt(base: number): DualGridTable {
  const codeFrames = Array.from({ length: 16 }, (_, code) => (code === 0 ? -1 : base + code));
  const fullVariants = [base + 15, ...Array.from({ length: 7 }, (_, index) => base + 16 + index)];
  return { codeFrames, fullVariants, edgeAlt: { 3: base + 23, 5: base + 24, 10: base + 25, 12: base + 26 } };
}

/** 8 种叠层材质，数组顺序＝叠放顺序（低→高），也是 地面.png 的行组顺序。 */
export const GROUND_MATERIALS = ['rock', 'gravel', 'mud', 'mossstone', 'wetmoss', 'grass', 'glowgrass', 'fungmat'] as const;
export type GroundMaterial = (typeof GROUND_MATERIALS)[number];
export const MATERIAL_NONE = 255;
export const MATERIAL_INDEX: Readonly<Record<GroundMaterial, number>> = {
  rock: 0, gravel: 1, mud: 2, mossstone: 3, wetmoss: 4, grass: 5, glowgrass: 6, fungmat: 7,
};

export const TILES_V2_FRAMES = {
  /** 苔地底层（世界格，铺满可见地面）：帧 0 主帧，1–7 变体。 */
  mossBase: [0, 1, 2, 3, 4, 5, 6, 7] as const,
  ground: GROUND_MATERIALS.map((_, index) => dualGridTableAt(16 + 32 * index)),
  wallTop: dualGridTableAt(0),
  /** 正面 f＝左邻是墙 1＋右邻是墙 2：单/左连/右连/中 = 32/33/34/35；中段备用 36、37。 */
  wallFace: [32, 33, 34, 35] as const,
  wallFaceMidVariants: [35, 36, 37] as const,
  /** 墙脚阴影（编码同正面）。 */
  wallShadow: [40, 41, 42, 43] as const,
} as const;

/** code 15 主帧占比与直边备用占比（README §3）。 */
export const FULL_MAIN_PERCENT = 30;
export const EDGE_ALT_PERCENT = 50;

export type CellKind = 'wall' | 'floor' | 'water';

export interface CellGrid {
  readonly widthTiles: number;
  readonly heightTiles: number;
  /** 越界由调用方决定（下面的工具函数都把越界当作墙）。 */
  kindAt(x: number, y: number): CellKind;
}

/** 关卡字符画 → 格子种类（terrain_palette 里的 wall / *water* / 其余地面）；越界当墙。 */
export function classifyKinds(level: {
  readonly width_tiles: number;
  readonly height_tiles: number;
  readonly rows: readonly string[];
  readonly terrain_palette: Readonly<Record<string, string>>;
}): (x: number, y: number) => CellKind {
  return (x, y) => {
    if (x < 0 || y < 0 || x >= level.width_tiles || y >= level.height_tiles) return 'wall';
    const id = level.terrain_palette[level.rows[y]?.[x] ?? ''];
    if (id === undefined || id === 'wall') return 'wall';
    return id.includes('water') ? 'water' : 'floor';
  };
}

export function inBounds(grid: { widthTiles: number; heightTiles: number }, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < grid.widthTiles && y < grid.heightTiles;
}

/** 越界当墙。 */
export function isWallCell(grid: CellGrid, x: number, y: number): boolean {
  return !inBounds(grid, x, y) || grid.kindAt(x, y) === 'wall';
}

export function isOpenCell(grid: CellGrid, x: number, y: number): boolean {
  return !isWallCell(grid, x, y);
}

export function dualGridCode(isSet: (x: number, y: number) => boolean, i: number, j: number): number {
  return (isSet(i - 1, j - 1) ? CORNER_BITS.TL : 0)
    | (isSet(i, j - 1) ? CORNER_BITS.TR : 0)
    | (isSet(i - 1, j) ? CORNER_BITS.BL : 0)
    | (isSet(i, j) ? CORNER_BITS.BR : 0);
}

/** 按格子哈希挑变体：30% 主帧，其余在 7 个变体里均分。 */
export function pickVariant(variants: readonly number[], hash: number, mainPercent: number = FULL_MAIN_PERCENT): number {
  const main = variants[0] ?? 0;
  if (variants.length <= 1 || hash % 100 < mainPercent) return main;
  return variants[1 + ((hash >>> 8) % (variants.length - 1))] ?? main;
}

/** code 0 不放（null）；15 走全覆盖变体；3/5/10/12 一半用备用帧。 */
export function dualGridFrame(table: DualGridTable, code: number, hash: number): number | null {
  if (code <= 0 || code > 15) return null;
  if (code === 15) return pickVariant(table.fullVariants, hash);
  const alt = table.edgeAlt[code];
  if (alt !== undefined && ((hash >>> 12) % 100) < EDGE_ALT_PERCENT) return alt;
  return table.codeFrames[code] ?? null;
}

export function cellHash(x: number, y: number, seed: number, salt: number): number {
  return terrainHash(x, y, ((seed >>> 0) ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0);
}

// ---------------------------------------------------------------------------------------------
// 材质分配
// ---------------------------------------------------------------------------------------------

export interface MaterialInput extends CellGrid {
  themeAt(x: number, y: number): EcologicalTheme | null;
  readonly seed: number;
}

/** 噪声拉伸：值噪声 fbm 集中在 0.5 附近，拉开后阈值才接近面积占比。 */
function stretched(value: number): number {
  return Math.max(0, Math.min(1, (value - 0.5) * 2.6 + 0.5));
}

/** 斑块噪声的尺度（每格频率）；数值越大斑块越碎。工程值，登记在问题清单 §6「1.2」。 */
export const MATERIAL_NOISE = { patchScale: 0.11, detailScale: 0.17, gravelScale: 0.23, rockScale: 0.4 } as const;

/**
 * 1.2 打磨 b（用户 2026-11-27 22:57「岩面斑块更碎更小」）：岩面不再由低频 patch（约 9 格一团）直接切出，
 * 改由更高频的 rock 噪声（约 2–3 格一团，2 层 fbm）决定，并只出现在 patch 偏低的区域里——斑块碎小、成片分布但不连成大块。
 * 只改显示用的材质分配，不碰地图生成与可走性。工程值。
 */
export const ROCK_PATCH = {
  darkRock: { rockBelow: 0.42, patchBelow: 0.62 },
  untitled: { rockBelow: 0.3, patchBelow: 0.45 },
} as const;

/** 主题 → 地面材质（README §4）。返回 MATERIAL_NONE 表示只露苔地底层。rock 缺省时退回 patch（旧调用）。 */
export function themeMaterial(theme: EcologicalTheme | null, patch: number, detail: number, gravel: number, rock: number = patch): number {
  switch (theme) {
    case 'dark_rock':
      if (rock < ROCK_PATCH.darkRock.rockBelow && patch < ROCK_PATCH.darkRock.patchBelow) return MATERIAL_INDEX.rock;
      if (detail > 0.7) return MATERIAL_INDEX.grass;
      if (gravel > 0.72) return MATERIAL_INDEX.gravel;
      return MATERIAL_NONE;
    case 'luminous_fungus':
      if (patch > 0.66) return MATERIAL_INDEX.fungmat;
      if (patch < 0.12) return MATERIAL_NONE;
      return MATERIAL_INDEX.glowgrass;
    case 'underground_water':
      if (detail > 0.72) return MATERIAL_INDEX.mossstone;
      if (detail < 0.22) return MATERIAL_INDEX.grass;
      if (patch < 0.5) return MATERIAL_INDEX.wetmoss;
      return MATERIAL_NONE;
    default:
      if (detail > 0.68) return MATERIAL_INDEX.grass;
      if (rock < ROCK_PATCH.untitled.rockBelow && patch < ROCK_PATCH.untitled.patchBelow) return MATERIAL_INDEX.rock;
      return MATERIAL_NONE;
  }
}

function touchesWater(grid: CellGrid, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if ((dx !== 0 || dy !== 0) && inBounds(grid, x + dx, y + dy) && grid.kindAt(x + dx, y + dy) === 'water') return true;
    }
  }
  return false;
}

/**
 * 每个世界格一个叠层材质（或 NONE）。规则：
 * - 水格算湿泥（湿泥伸到水面下，shader 的软岸线盖在湿泥上）；离水 ≤1 格（八邻）的可走格也是湿泥。
 * - 其余可走格按主题＋确定性噪声取材质。
 * - 墙格继承南侧非墙格的材质，否则东、西；都没有就是 NONE（地面一直铺到墙脚，墙脚不出现材质断层）。
 */
export function assignGroundMaterials(input: MaterialInput): Uint8Array {
  const { widthTiles: width, heightTiles: height } = input;
  const cells = new Uint8Array(width * height).fill(MATERIAL_NONE);
  const seed = input.seed >>> 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const kind = input.kindAt(x, y);
      if (kind === 'wall') continue;
      const index = y * width + x;
      if (kind === 'water' || touchesWater(input, x, y)) {
        cells[index] = MATERIAL_INDEX.mud;
        continue;
      }
      const patch = stretched(sampleFbm(x, y, MATERIAL_NOISE.patchScale, seed ^ 0x51a7, 3, 0.5));
      const detail = stretched(sampleFbm(x, y, MATERIAL_NOISE.detailScale, seed ^ 0x2c3d, 3, 0.5));
      const gravel = stretched(sampleFbm(x, y, MATERIAL_NOISE.gravelScale, seed ^ 0x7e11, 2, 0.5));
      const rock = stretched(sampleFbm(x, y, MATERIAL_NOISE.rockScale, seed ^ 0x3b9f, 2, 0.5));
      cells[index] = themeMaterial(input.themeAt(x, y), patch, detail, gravel, rock);
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (input.kindAt(x, y) !== 'wall') continue;
      const source = [[0, 1], [1, 0], [-1, 0]].find(([dx, dy]) => isOpenCell(input, x + (dx ?? 0), y + (dy ?? 0)));
      if (!source) continue;
      cells[y * width + x] = cells[(y + (source[1] ?? 0)) * width + x + (source[0] ?? 0)] ?? MATERIAL_NONE;
    }
  }
  return cells;
}

export function materialAt(materials: Uint8Array, grid: { widthTiles: number; heightTiles: number }, x: number, y: number): number {
  const cx = Math.max(0, Math.min(grid.widthTiles - 1, x));
  const cy = Math.max(0, Math.min(grid.heightTiles - 1, y));
  return materials[cy * grid.widthTiles + cx] ?? MATERIAL_NONE;
}

// ---------------------------------------------------------------------------------------------
// 墙：深墙距离、扁墙（1 格高横向通道）、正面/阴影编码
// ---------------------------------------------------------------------------------------------

/** 深墙压暗：墙顶离可走区 1 / 2 / ≥3 格 → ×1.0 / ×0.70 / ×0.40。 */
export const DEEP_WALL_SHADE = [1, 0.7, 0.4] as const;

/** 墙格到最近非墙格的八邻（切比雪夫）距离；非墙格为 0，越界不算非墙，最多记到 255。 */
export function wallDistanceField(grid: CellGrid): Uint8Array {
  const { widthTiles: width, heightTiles: height } = grid;
  const distance = new Uint8Array(width * height).fill(255);
  const queue: number[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (grid.kindAt(x, y) !== 'wall') {
        distance[y * width + x] = 0;
        queue.push(y * width + x);
      }
    }
  }
  for (let head = 0; head < queue.length; head += 1) {
    const index = queue[head] ?? 0;
    const x = index % width;
    const y = (index - x) / width;
    const next = (distance[index] ?? 0) + 1;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(grid, nx, ny)) continue;
        const neighbour = ny * width + nx;
        if ((distance[neighbour] ?? 0) <= next) continue;
        distance[neighbour] = Math.min(255, next);
        queue.push(neighbour);
      }
    }
  }
  return distance;
}

export function deepWallShade(distance: number): number {
  if (distance <= 1) return DEEP_WALL_SHADE[0];
  if (distance === 2) return DEEP_WALL_SHADE[1];
  return DEEP_WALL_SHADE[2];
}

/**
 * 「墙顶整层上移 1 格」会把墙北边那 1 格画成墙顶。若北邻是只有 1 格高的横向通道（北邻非墙、再往北是墙/越界），
 * 整条通道会被墙顶盖住看不见。渲染侧处理（不改地图生成）：这样的墙记为「扁墙」——不上移、不画正面，墙顶画在自己格里。
 */
export function isFlatWall(grid: CellGrid, x: number, y: number): boolean {
  return inBounds(grid, x, y) && grid.kindAt(x, y) === 'wall' && isOpenCell(grid, x, y - 1) && isWallCell(grid, x, y - 2);
}

/** 上移墙顶用的墙（越界当墙，扁墙除外）。 */
export function isRaisedWall(grid: CellGrid, x: number, y: number): boolean {
  return isWallCell(grid, x, y) && !isFlatWall(grid, x, y);
}

/** 墙格是否画正面：上移的墙、南邻不是墙。 */
export function hasWallFace(grid: CellGrid, x: number, y: number): boolean {
  return inBounds(grid, x, y) && isRaisedWall(grid, x, y) && isOpenCell(grid, x, y + 1);
}

/** 正面/阴影编码 f＝左邻是墙 1＋右邻是墙 2。 */
export function wallFaceCode(grid: CellGrid, x: number, y: number): number {
  return (isWallCell(grid, x - 1, y) ? 1 : 0) + (isWallCell(grid, x + 1, y) ? 2 : 0);
}

export function wallFaceFrame(code: number, hash: number): number {
  if (code === 3) return pickVariant(TILES_V2_FRAMES.wallFaceMidVariants, hash, 50);
  return TILES_V2_FRAMES.wallFace[code] ?? TILES_V2_FRAMES.wallFace[0];
}

/** 这一格的屏幕区域被上移墙顶盖住（可走格的南邻是上移墙）：装饰不放这里。 */
export function isCoveredByWallTop(grid: CellGrid, x: number, y: number): boolean {
  return isOpenCell(grid, x, y) && isRaisedWall(grid, x, y + 1) && inBounds(grid, x, y + 1);
}

/** 屏幕格 (x,s) 显示的是墙（墙顶或正面）：给墙层单独环境光用。 */
export function isWallLitScreenCell(grid: CellGrid, x: number, s: number): boolean {
  if (!inBounds(grid, x, s)) return false;
  return isWallCell(grid, x, s) || (inBounds(grid, x, s + 1) && isRaisedWall(grid, x, s + 1));
}

// ---------------------------------------------------------------------------------------------
// 墙层光照合成：墙＝墙环境 + 光照×0.55（README §6 1'）
// ---------------------------------------------------------------------------------------------

export interface Rgb { readonly r: number; readonly g: number; readonly b: number }

/**
 * 光照贴图上地面处的值是 地面环境＋L。墙区域先 MULTIPLY scale、再 ADD (墙环境 − scale×地面环境)，
 * 得到 墙环境＋scale×L。返回这两步的颜色（ADD 项按通道截到 ≥0）。
 */
export function wallLightComposite(groundAmbient: Rgb, wallAmbient: Rgb, lightScale: number): { multiply: Rgb; add: Rgb } {
  const add = (wall: number, ground: number): number => Math.max(0, wall - lightScale * ground);
  return {
    multiply: { r: lightScale, g: lightScale, b: lightScale },
    add: { r: add(wallAmbient.r, groundAmbient.r), g: add(wallAmbient.g, groundAmbient.g), b: add(wallAmbient.b, groundAmbient.b) },
  };
}

// ---------------------------------------------------------------------------------------------
// 发光像素与墙边像素（用于运行时从素材里抽 ADD 层；按 README §5 调色板）
// ---------------------------------------------------------------------------------------------

/** 荧光 e0–e2、光球 l1–l2、品红高光 p3–p4、灯火 o3–o4、晶 c1–c2。 */
export const EMISSIVE_COLORS: readonly number[] = [
  0x2a9d93, 0x5ff0d0, 0xd6fff4, 0x8fd84a, 0xe2ff9a, 0xe874c8, 0xffc2ec, 0xffd27a, 0xfff0b8, 0x49d6e0, 0xa6f6ff,
];
/** 墙顶苔边（苔地 b0–b2、草 y1–y2）与亮沿 s5。 */
export const WALL_RIM_COLORS: readonly number[] = [0x1c4838, 0x245a43, 0x2f6c4e, 0x3a7a3c, 0x5a9e44, 0x6b88a8];

const EMISSIVE_SET = new Set(EMISSIVE_COLORS);
const RIM_SET = new Set(WALL_RIM_COLORS);

export function isEmissiveColor(r: number, g: number, b: number): boolean {
  return EMISSIVE_SET.has((r << 16) | (g << 8) | b);
}

export function isWallRimColor(r: number, g: number, b: number): boolean {
  return RIM_SET.has((r << 16) | (g << 8) | b);
}

// ---------------------------------------------------------------------------------------------
// 装饰：点缀（16px 叠加帧）与 18 个装饰精灵
// ---------------------------------------------------------------------------------------------

export type SpriteFootprint = 'small' | 'tall' | 'large';
export type SpriteAnchor = 'ground' | 'wallFace' | 'water' | 'shore';
export type DecorLightKind =
  | 'mush_small_cyan' | 'mush_small_mag' | 'mush_big' | 'tall_plant' | 'bulb' | 'flower' | 'lantern' | 'crystal';

export interface DecorSpriteDef {
  readonly frame: number;
  readonly name: string;
  readonly footprint: SpriteFootprint;
  readonly anchor: SpriteAnchor;
  /** 在 32×32 格里的实际像素矩形（README §3.1：16px 物件在 x8–23,y16–31；16×32 在中间两列）。 */
  readonly rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly light: DecorLightKind | null;
  /** 光源相对脚点的高度（像素，向上为正）。 */
  readonly lightLiftPx: number;
}

const RECT = {
  small: { x: 8, y: 16, width: 16, height: 16 },
  tall: { x: 8, y: 0, width: 16, height: 32 },
  large: { x: 0, y: 0, width: 32, height: 32 },
} as const;

function sprite(frame: number, name: string, footprint: SpriteFootprint, light: DecorLightKind | null, lightLiftPx: number, anchor: SpriteAnchor = 'ground'): DecorSpriteDef {
  return { frame, name, footprint, anchor, rect: RECT[footprint], light, lightLiftPx };
}

export const DECOR_SPRITES: readonly DecorSpriteDef[] = [
  sprite(0, '发光蘑菇簇', 'small', 'mush_small_cyan', 5),
  sprite(1, '品红蘑菇簇', 'small', 'mush_small_mag', 5),
  sprite(2, '大蘑菇', 'large', 'mush_big', 16),
  sprite(3, '高荧光茎', 'tall', 'tall_plant', 18),
  sprite(4, '发光球茎', 'tall', 'bulb', 20),
  sprite(5, '高荧光植物丛', 'large', 'tall_plant', 16),
  sprite(6, '小蕨', 'small', null, 0),
  sprite(7, '蕨丛', 'large', null, 0),
  sprite(8, '灌丛', 'large', null, 0),
  sprite(9, '草丛', 'small', null, 0),
  sprite(10, '垂藤', 'tall', null, 0, 'wallFace'),
  sprite(11, '苔藓石', 'small', null, 0),
  sprite(12, '水草', 'tall', null, 0, 'shore'),
  sprite(13, '浮萍', 'small', null, 0, 'water'),
  sprite(14, '橙黄花', 'small', null, 0),
  sprite(15, '荧光小花丛', 'small', 'flower', 5),
  sprite(16, '灯笼', 'tall', 'lantern', 20),
  sprite(17, '晶簇', 'large', 'crystal', 12),
];

/** 主题 → 地面精灵候选与权重（README §4）；水草/垂藤/浮萍按锚点另放。 */
export const THEME_SPRITE_WEIGHTS: Readonly<Record<EcologicalTheme | 'none', readonly (readonly [number, number])[]>> = {
  dark_rock: [[17, 3], [8, 4], [11, 5], [6, 4], [7, 2], [9, 4], [14, 2], [16, 1]],
  luminous_fungus: [[3, 5], [5, 3], [4, 4], [2, 2], [0, 5], [1, 3], [15, 3], [6, 2]],
  underground_water: [[7, 3], [8, 3], [15, 4], [11, 3], [9, 4], [0, 2], [6, 2]],
  none: [[9, 4], [6, 4], [11, 3], [0, 2], [14, 1]],
};

/** 点缀帧组（点缀.png 帧号，README §3）。 */
export const DECAL_GROUPS = {
  pebble: [0, 1, 2, 3],
  grassTuft: [4, 5, 6, 7],
  spore: [8, 9, 10, 11],
  mushMag: [12, 13],
  mushCyan: [14, 15],
  orangeFlower: [16, 17],
  glowFlower: [18, 19],
  wetTuft: [20, 21],
  mycelium: [22, 23],
  duckweed: [24, 25],
  waterGrass: [26, 27],
  crack: [28, 29, 30, 31],
} as const;

/** 稀疏度（工程值，问题清单 §6「1.2」登记）：点缀每可走格概率、地面精灵每可走格概率、垂藤每正面概率、浮萍每水格概率。 */
export const DECOR_DENSITY = {
  decalPercent: { dark_rock: 9, luminous_fungus: 12, underground_water: 9, none: 7 },
  /** 浮萍点缀只放靠岸（八邻有可走地面）的水格，且很稀少（用户 21:47：水里不许有装饰，浮萍除外且要很稀少）。 */
  duckweedDecalPercent: 2,
  spritePerMille: { dark_rock: 45, luminous_fungus: 60, underground_water: 45, none: 30 },
  sandboxSpriteScale: 0.5,
  vinePerMille: 70,
  duckweedSpritePerMille: 15,
  waterGrassPerMille: 90,
  minSpacing: { small: 2, tall: 2, large: 3 },
  /** 3×3 内可走格下限：高/大精灵不放进窄通道。 */
  minOpenAround: { small: 5, tall: 7, large: 9 },
} as const;

export interface ProtectedZone {
  readonly xTiles: number;
  readonly yTiles: number;
  /** 切比雪夫半径（格）；0 只护这一格。 */
  readonly radiusTiles: number;
}

export interface DecorInput extends CellGrid {
  themeAt(x: number, y: number): EcologicalTheme | null;
  readonly materials: Uint8Array;
  readonly seed: number;
  readonly protectedZones: readonly ProtectedZone[];
  /** 整块不放精灵的矩形（Boss 腔内部等）；点缀仍可放。 */
  readonly noSpriteRects: readonly { xTiles: number; yTiles: number; widthTiles: number; heightTiles: number }[];
  /** 出生点附近放一盏灯笼当路标（找不到合适格就不放）。 */
  readonly spawnLantern: { readonly xTiles: number; readonly yTiles: number } | null;
  readonly sandbox: boolean;
}

export interface DecalPlacement { readonly xTiles: number; readonly yTiles: number; readonly frame: number }
export interface SpritePlacement { readonly xTiles: number; readonly yTiles: number; readonly frame: number }

export interface DecorPlan {
  readonly decals: readonly DecalPlacement[];
  readonly sprites: readonly SpritePlacement[];
}

function themeKey(theme: EcologicalTheme | null): EcologicalTheme | 'none' {
  return theme ?? 'none';
}

function pickFrom<T>(list: readonly T[], hash: number): T {
  return list[hash % list.length] ?? (list[0] as T);
}

function weightedPick(weights: readonly (readonly [number, number])[], hash: number): number {
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = hash % Math.max(1, total);
  for (const [frame, weight] of weights) {
    if (roll < weight) return frame;
    roll -= weight;
  }
  return weights[0]?.[0] ?? 9;
}

function decalFrameFor(theme: EcologicalTheme | 'none', material: number, nearWater: boolean, hash: number): number {
  const roll = (hash >>> 8) % 100;
  const g = DECAL_GROUPS;
  if (nearWater && roll < 45) return pickFrom(g.waterGrass, hash);
  switch (theme) {
    case 'dark_rock':
      if (material === MATERIAL_INDEX.rock) return roll < 60 ? pickFrom(g.crack, hash) : pickFrom(g.pebble, hash);
      if (material === MATERIAL_INDEX.grass) return roll < 12 ? pickFrom(g.orangeFlower, hash) : pickFrom(g.grassTuft, hash);
      return roll < 50 ? pickFrom(g.pebble, hash) : roll < 92 ? pickFrom(g.grassTuft, hash) : pickFrom(g.orangeFlower, hash);
    case 'luminous_fungus':
      if (material === MATERIAL_INDEX.fungmat) return roll < 45 ? pickFrom(g.mycelium, hash) : roll < 75 ? pickFrom(g.mushMag, hash) : pickFrom(g.spore, hash);
      return roll < 40 ? pickFrom(g.spore, hash) : roll < 70 ? pickFrom(g.mushCyan, hash) : pickFrom(g.glowFlower, hash);
    case 'underground_water':
      if (material === MATERIAL_INDEX.wetmoss) return pickFrom(g.wetTuft, hash);
      if (material === MATERIAL_INDEX.mossstone) return pickFrom(g.pebble, hash);
      return roll < 60 ? pickFrom(g.grassTuft, hash) : pickFrom(g.wetTuft, hash);
    default:
      return roll < 55 ? pickFrom(g.grassTuft, hash) : pickFrom(g.pebble, hash);
  }
}

function openAround(grid: CellGrid, x: number, y: number): number {
  let count = 0;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (inBounds(grid, x + dx, y + dy) && grid.kindAt(x + dx, y + dy) === 'floor') count += 1;
    }
  }
  return count;
}

/** 八邻里有可走地面（不是水、不是墙）：「靠岸的水格」。 */
export function touchesFloor(grid: CellGrid, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if ((dx !== 0 || dy !== 0) && inBounds(grid, x + dx, y + dy) && grid.kindAt(x + dx, y + dy) === 'floor') return true;
    }
  }
  return false;
}

function inZone(zones: readonly ProtectedZone[], x: number, y: number, extra: number): boolean {
  return zones.some((zone) => Math.max(Math.abs(zone.xTiles - x), Math.abs(zone.yTiles - y)) <= zone.radiusTiles + extra);
}

function inRects(rects: DecorInput['noSpriteRects'], x: number, y: number): boolean {
  return rects.some((rect) => x >= rect.xTiles && y >= rect.yTiles && x < rect.xTiles + rect.widthTiles && y < rect.yTiles + rect.heightTiles);
}

/** 装饰精灵能不能放在可走格 (x,y)（脚点格）：不盖墙顶、不在保护区、不进窄通道。 */
function groundSpriteFits(input: DecorInput, def: DecorSpriteDef, x: number, y: number): boolean {
  if (!inBounds(input, x, y) || input.kindAt(x, y) !== 'floor') return false;
  if (isCoveredByWallTop(input, x, y)) return false;
  if (inRects(input.noSpriteRects, x, y)) return false;
  const extra = def.footprint === 'large' ? 1 : 0;
  if (inZone(input.protectedZones, x, y, extra)) return false;
  if (openAround(input, x, y) < DECOR_DENSITY.minOpenAround[def.footprint]) return false;
  if (def.footprint === 'large') {
    for (const dx of [-1, 1]) {
      if (!inBounds(input, x + dx, y) || input.kindAt(x + dx, y) !== 'floor' || isCoveredByWallTop(input, x + dx, y)) return false;
    }
  }
  return true;
}

class SpacingIndex {
  private readonly taken = new Map<number, number>();
  constructor(private readonly width: number) {}
  free(x: number, y: number, spacing: number): boolean {
    for (let dy = -spacing; dy <= spacing; dy += 1) {
      for (let dx = -spacing; dx <= spacing; dx += 1) {
        const other = this.taken.get((y + dy) * this.width + x + dx);
        if (other === undefined) continue;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < Math.max(spacing, other)) return false;
      }
    }
    return true;
  }
  take(x: number, y: number, spacing: number): void {
    this.taken.set(y * this.width + x, spacing);
  }
}

/**
 * 按种子确定性地稀疏分布点缀与装饰精灵（只做视觉，不加碰撞）。
 * 规则：不在保护区（出生安全区、交互物、敌人、出口、Boss 入口/落点）里放精灵；Boss 腔内部不放精灵；
 * 不盖在墙顶遮住的格上；高/大精灵不进窄通道；精灵之间留间距；垂藤锚墙正面上沿，浮萍锚水面，水草放水边。
 */
export function planDecor(input: DecorInput): DecorPlan {
  const decals: DecalPlacement[] = [];
  const sprites: SpritePlacement[] = [];
  const spacing = new SpacingIndex(input.widthTiles);
  const seed = input.seed >>> 0;
  const scale = input.sandbox ? DECOR_DENSITY.sandboxSpriteScale : 1;
  const place = (x: number, y: number, frame: number): void => {
    const def = DECOR_SPRITES[frame];
    if (!def) return;
    sprites.push({ xTiles: x, yTiles: y, frame });
    spacing.take(x, y, DECOR_DENSITY.minSpacing[def.footprint]);
  };

  if (input.spawnLantern) {
    const lantern = DECOR_SPRITES[16];
    const { xTiles: sx, yTiles: sy } = input.spawnLantern;
    let best: { x: number; y: number; score: number } | null = null;
    for (let dy = -6; dy <= 6; dy += 1) {
      for (let dx = -6; dx <= 6; dx += 1) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        if (ring < 3 || ring > 6 || !lantern) continue;
        const x = sx + dx;
        const y = sy + dy;
        if (!groundSpriteFits({ ...input, protectedZones: input.protectedZones.filter((zone) => zone.xTiles !== sx || zone.yTiles !== sy) }, lantern, x, y)) continue;
        if (inZone(input.protectedZones.filter((zone) => zone.xTiles !== sx || zone.yTiles !== sy), x, y, 0)) continue;
        const score = ring * 1000 + (cellHash(x, y, seed, 77) % 1000);
        if (!best || score < best.score) best = { x, y, score };
      }
    }
    if (best) place(best.x, best.y, 16);
  }

  for (let y = 0; y < input.heightTiles; y += 1) {
    for (let x = 0; x < input.widthTiles; x += 1) {
      const kind = input.kindAt(x, y);
      const theme = themeKey(input.themeAt(x, y));
      const material = input.materials[y * input.widthTiles + x] ?? MATERIAL_NONE;
      const hash = cellHash(x, y, seed, 401);

      if (kind === 'water') {
        // 浮萍只放靠岸、且北邻也是水的格（不压在南向岸的崖面上）。
        if (!touchesFloor(input, x, y) || !inBounds(input, x, y - 1) || input.kindAt(x, y - 1) !== 'water') continue;
        if (hash % 100 < DECOR_DENSITY.duckweedDecalPercent) decals.push({ xTiles: x, yTiles: y, frame: pickFrom(DECAL_GROUPS.duckweed, hash >>> 4) });
        const spriteHash = cellHash(x, y, seed, 409);
        if ((spriteHash % 1000) < DECOR_DENSITY.duckweedSpritePerMille * scale && !inZone(input.protectedZones, x, y, 0) && !isCoveredByWallTop(input, x, y) && spacing.free(x, y, 1)) {
          place(x, y, 13);
        }
        continue;
      }

      if (kind === 'wall') {
        if (!hasWallFace(input, x, y) || !inBounds(input, x, y + 1) || input.kindAt(x, y + 1) !== 'floor') continue;
        const vineHash = cellHash(x, y, seed, 419);
        if ((vineHash % 1000) < DECOR_DENSITY.vinePerMille * scale && !inZone(input.protectedZones, x, y + 1, 0) && spacing.free(x, y, 1)) {
          place(x, y, 10);
        }
        continue;
      }

      const covered = isCoveredByWallTop(input, x, y);
      const nearWater = material === MATERIAL_INDEX.mud;
      if (!covered && hash % 100 < DECOR_DENSITY.decalPercent[theme]) {
        decals.push({ xTiles: x, yTiles: y, frame: decalFrameFor(theme, material, nearWater, hash >>> 4) });
      }
      if (covered) continue;

      const spriteHash = cellHash(x, y, seed, 431);
      let frame: number | null = null;
      if (nearWater && (spriteHash % 1000) < DECOR_DENSITY.waterGrassPerMille * scale) frame = 12;
      else if ((spriteHash % 1000) < DECOR_DENSITY.spritePerMille[theme] * scale) frame = weightedPick(THEME_SPRITE_WEIGHTS[theme], spriteHash >>> 10);
      if (frame === null) continue;
      const def = DECOR_SPRITES[frame];
      if (!def) continue;
      if (!groundSpriteFits(input, def, x, y)) continue;
      if (!spacing.free(x, y, DECOR_DENSITY.minSpacing[def.footprint])) continue;
      place(x, y, frame);
    }
  }
  return { decals, sprites };
}
