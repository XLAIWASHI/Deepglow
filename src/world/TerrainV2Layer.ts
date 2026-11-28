/**
 * 1.2 第 6 步：瓦片 v2 的 Phaser 层（规则在 src/systems/map/tilesV2.ts，不依赖 Phaser）。
 * - 每个分块（16×16 格）用几个 Blitter 画静态地形：地面（苔地底层＋8 种叠层材质双网格）、点缀、墙脚阴影＋墙正面、墙顶（上移 1 格；扁墙不上移）。
 *   Blitter 的 Bob 很轻（没有逐格 Tile/Image 对象），显示对象数从 1.1 的约 3.9 万降到几百；分块按视口显隐。
 * - 深墙压暗用 Bob tint（WebGL；Canvas 不支持 tint，回退为不压暗）。
 * - 发光像素与墙顶亮边/苔边从素材里按调色板抽成派生纹理，ADD 叠在光照贴图之上（只在开光影时建）。
 * - 18 个装饰精灵按实际尺寸切分登记成帧；发光的注册为 LightingLayer 光源。
 * - 墙层单独环境光：输出「屏幕格是墙」的 1 格 1 像素遮罩（乘/加两张预着色纹理），由 LightingLayer 每帧画进光照贴图。
 */
import Phaser from 'phaser';
import {
  GROUND_DEPTH,
  TILE_DECAL_DEPTH,
  TILE_EMISSIVE_DEPTH,
  WALL_RIM_DEPTH,
  WALL_SIDE_DEPTH,
  WALL_TOP_V2_DEPTH,
  WATER_DECOR_DEPTH,
  ySortDepth,
} from '../game/depths';
import type { LightColor, LightKindId, LightSource } from '../game/lighting/lightingConfig';
import type { WallTopChunkLayer } from './WallTopFade';
import { TILE_SIZE } from '../game/scaling';
import type { TerrainGrid } from '../systems/map/TerrainGrid';
import { chunkIndexOf, planTerrainChunks, type ChunkRect } from '../systems/map/terrainChunks';
import { getThemeAt, type ThemeDistribution } from '../systems/map/themeDistribution';
import {
  assignGroundMaterials,
  cellHash,
  DECOR_SPRITES,
  deepWallShade,
  dualGridCode,
  dualGridFrame,
  GROUND_MATERIALS,
  hasWallFace,
  isEmissiveColor,
  isFlatWall,
  isRaisedWall,
  isWallCell,
  isWallLitScreenCell,
  isWallRimColor,
  isCoveredByWallTop,
  MATERIAL_NONE,
  materialAt,
  pickVariant,
  planDecor,
  TILES_V2_ASSET_IDS,
  TILES_V2_FRAMES,
  wallDistanceField,
  wallFaceCode,
  wallFaceFrame,
  wallLightComposite,
  type CellGrid,
  type CellKind,
  type DecorPlan,
  type ProtectedZone,
} from '../systems/map/tilesV2';

export const TERRAIN_V2_CHUNK_TILES = 16;
const SPRITE_SHEET_COLUMNS = 6;
const SPRITE_CELL_PX = 32;
const EMISSIVE_ALPHA = 0.95;

const DERIVED = {
  groundEmissive: 'v2derived_ground_emissive',
  decalEmissive: 'v2derived_decal_emissive',
  spritesEmissive: 'v2derived_sprites_emissive',
  wallRim: 'v2derived_wall_rim',
} as const;

export interface TerrainV2Options {
  readonly grid: TerrainGrid;
  readonly themes: ThemeDistribution | undefined;
  readonly seed: number;
  readonly protectedZones: readonly ProtectedZone[];
  readonly noSpriteRects: readonly { xTiles: number; yTiles: number; widthTiles: number; heightTiles: number }[];
  readonly spawnLantern: { xTiles: number; yTiles: number } | null;
  readonly sandbox: boolean;
  /** 开光影时才建 ADD 发光/亮边层（无光照对照图保持原色）。 */
  readonly lighting: boolean;
  /** 墙层光照合成用的两种环境色与墙光倍率（来自 LIGHTING_V2）。 */
  readonly groundAmbient: LightColor;
  readonly wallAmbient: LightColor;
  readonly wallLightScale: number;
  /** 水格单独的环境光与光照倍率（水面 shader 很暗，光照提亮要弱）。 */
  readonly waterAmbient: LightColor;
  readonly waterLightScale: number;
  /** 墙顶亮边/苔边保底：ADD 的强度＝保底 − 墙环境平均（README §6：最低保留原色×0.70）。 */
  readonly wallEdgeKeep: number;
}

export interface DecorSpriteRuntime {
  readonly sprite: Phaser.GameObjects.Image;
  readonly emissive: Phaser.GameObjects.Image | null;
  readonly frame: number;
  readonly sortY: number;
}

export interface WallLightMask {
  readonly multiplyKey: string;
  readonly addKey: string;
  readonly widthTiles: number;
  readonly heightTiles: number;
}

export interface TerrainV2Stats {
  readonly blitters: number;
  readonly bobs: number;
  readonly decals: number;
  readonly sprites: number;
  readonly spriteCounts: Readonly<Record<number, number>>;
  readonly lights: number;
  readonly flatWalls: number;
  readonly materials: Readonly<Record<string, number>>;
}

export interface TerrainV2Layer {
  readonly chunks: readonly { rect: ChunkRect; objects: Phaser.GameObjects.GameObject[] }[];
  readonly decor: readonly DecorSpriteRuntime[];
  readonly lights: readonly LightSource[];
  readonly wallLight: WallLightMask;
  readonly waterLight: WallLightMask;
  readonly stats: TerrainV2Stats;
  readonly plan: DecorPlan;
  /** 1.2 打磨 c：墙顶与墙顶亮边的分块 Blitter（墙顶挡人时局部淡出用）。 */
  readonly wallTopLayers: readonly WallTopChunkLayer[];
  /** 这一格的屏幕区域被上移墙顶盖住（给诊断：交互物有没有落在被遮的格里）。 */
  isCovered(xTiles: number, yTiles: number): boolean;
  destroy(): void;
}

/** 四张 v2 素材都是真实加载的纹理才启用（缺失/加载失败回退 1.1 地形）。 */
export function terrainV2TexturesReady(scene: Phaser.Scene): boolean {
  return Object.values(TILES_V2_ASSET_IDS).every((key) => {
    if (!scene.textures.exists(key)) return false;
    const source = scene.textures.get(key).getSourceImage();
    return source instanceof HTMLImageElement || (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap);
  });
}

function cellKindOf(grid: TerrainGrid, x: number, y: number): CellKind {
  const id = grid.terrainIdAt(x, y);
  if (id === 'wall' || id === null) return 'wall';
  if (id === 'deep_water' || id === 'shallow_water') return 'water';
  return 'floor';
}

/** 按调色板从素材里抽像素，生成同尺寸 Canvas 纹理并登记同名帧；返回含有像素的帧集合。 */
function deriveTexture(
  scene: Phaser.Scene,
  sourceKey: string,
  targetKey: string,
  keep: (r: number, g: number, b: number) => boolean,
  frameWidth: number,
  frameHeight: number,
  extraFrames?: (texture: Phaser.Textures.CanvasTexture) => void,
): Set<number> {
  const nonEmpty = new Set<number>();
  const source = scene.textures.get(sourceKey).getSourceImage() as CanvasImageSource & { width: number; height: number };
  const width = source.width;
  const height = source.height;
  const columns = Math.floor(width / frameWidth);
  let texture = scene.textures.exists(targetKey) ? (scene.textures.get(targetKey) as Phaser.Textures.CanvasTexture) : null;
  const fresh = !texture;
  if (!texture) texture = scene.textures.createCanvas(targetKey, width, height);
  if (!texture) return nonEmpty;
  const context = texture.getContext();
  context.clearRect(0, 0, width, height);
  context.drawImage(source, 0, 0);
  const image = context.getImageData(0, 0, width, height);
  const data = image.data;
  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3] ?? 0;
    const pixel = index / 4;
    if (alpha > 0 && keep(data[index] ?? 0, data[index + 1] ?? 0, data[index + 2] ?? 0)) {
      const x = pixel % width;
      const y = (pixel - x) / width;
      nonEmpty.add(Math.floor(y / frameHeight) * columns + Math.floor(x / frameWidth));
    } else {
      data[index + 3] = 0;
    }
  }
  context.putImageData(image, 0, 0);
  if (fresh) {
    const rows = Math.floor(height / frameHeight);
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        texture.add(row * columns + column, 0, column * frameWidth, row * frameHeight, frameWidth, frameHeight);
      }
    }
    extraFrames?.(texture);
  }
  texture.refresh();
  return nonEmpty;
}

function decorFrameName(frame: number): string {
  return `v2deco_${frame}`;
}

/** 装饰精灵表按实际尺寸切分登记（README §3.1；源表统一 32×32 格）。 */
function registerDecorFrames(texture: Phaser.Textures.Texture): void {
  for (const def of DECOR_SPRITES) {
    const name = decorFrameName(def.frame);
    if (texture.has(name)) continue;
    const column = def.frame % SPRITE_SHEET_COLUMNS;
    const row = Math.floor(def.frame / SPRITE_SHEET_COLUMNS);
    texture.add(name, 0, column * SPRITE_CELL_PX + def.rect.x, row * SPRITE_CELL_PX + def.rect.y, def.rect.width, def.rect.height);
  }
}

function hexOf(color: LightColor): number {
  const channel = (value: number): number => Math.round(Math.max(0, Math.min(1, value)) * 255);
  return (channel(color.r) << 16) | (channel(color.g) << 8) | channel(color.b);
}

function grayHex(value: number): number {
  const channel = Math.round(Math.max(0, Math.min(1, value)) * 255);
  return (channel << 16) | (channel << 8) | channel;
}

function wallMaskTexture(scene: Phaser.Scene, key: string, cells: CellGrid, color: number, include: (x: number, s: number) => boolean = (x, s) => isWallLitScreenCell(cells, x, s)): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const texture = scene.textures.createCanvas(key, cells.widthTiles, cells.heightTiles);
  if (!texture) return;
  const context = texture.getContext();
  const image = context.createImageData(cells.widthTiles, cells.heightTiles);
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  for (let s = 0; s < cells.heightTiles; s += 1) {
    for (let x = 0; x < cells.widthTiles; x += 1) {
      if (!include(x, s)) continue;
      const offset = (s * cells.widthTiles + x) * 4;
      image.data[offset] = r;
      image.data[offset + 1] = g;
      image.data[offset + 2] = b;
      image.data[offset + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

let wallMaskSequence = 0;

export function createTerrainV2Layer(scene: Phaser.Scene, options: TerrainV2Options): TerrainV2Layer {
  const { grid } = options;
  const width = grid.widthTiles;
  const height = grid.heightTiles;
  const kinds = new Uint8Array(width * height);
  const KIND: readonly CellKind[] = ['wall', 'floor', 'water'];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) kinds[y * width + x] = KIND.indexOf(cellKindOf(grid, x, y));
  }
  const cells: CellGrid = {
    widthTiles: width,
    heightTiles: height,
    kindAt: (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 'wall' : KIND[kinds[y * width + x] ?? 0] ?? 'wall'),
  };
  const themeAt = (x: number, y: number) => (options.themes ? getThemeAt(options.themes, x, y) : null);
  const seed = options.seed >>> 0;
  const materials = assignGroundMaterials({ ...cells, themeAt, seed });
  const wallDistance = wallDistanceField(cells);

  const chunkRects = planTerrainChunks(width, height, TERRAIN_V2_CHUNK_TILES);
  const objects: Phaser.GameObjects.GameObject[][] = chunkRects.map(() => []);
  const chunkOf = (x: number, y: number): number => {
    const cx = Math.max(0, Math.min(width - 1, x));
    const cy = Math.max(0, Math.min(height - 1, y));
    return chunkIndexOf(chunkRects, cx, cy);
  };
  interface PendingBob { x: number; y: number; frame: number; tint: number }
  type LayerName = 'ground' | 'groundEmissive' | 'decal' | 'decalEmissive' | 'face' | 'top' | 'rim';
  const pending: Record<LayerName, PendingBob[][]> = {
    ground: chunkRects.map(() => []),
    groundEmissive: chunkRects.map(() => []),
    decal: chunkRects.map(() => []),
    decalEmissive: chunkRects.map(() => []),
    face: chunkRects.map(() => []),
    top: chunkRects.map(() => []),
    rim: chunkRects.map(() => []),
  };
  const push = (layer: LayerName, chunk: number, bob: PendingBob): void => {
    if (chunk >= 0) pending[layer][chunk]?.push(bob);
  };

  const lighting = options.lighting;
  const groundEmissive = lighting ? deriveTexture(scene, TILES_V2_ASSET_IDS.ground, DERIVED.groundEmissive, isEmissiveColor, 16, 16) : new Set<number>();
  const decalEmissive = lighting ? deriveTexture(scene, TILES_V2_ASSET_IDS.decal, DERIVED.decalEmissive, isEmissiveColor, 16, 16) : new Set<number>();
  const wallRim = lighting ? deriveTexture(scene, TILES_V2_ASSET_IDS.wall, DERIVED.wallRim, isWallRimColor, 16, 16) : new Set<number>();
  const spriteTexture = scene.textures.get(TILES_V2_ASSET_IDS.sprites);
  registerDecorFrames(spriteTexture);
  const spritesEmissive = lighting
    ? deriveTexture(scene, TILES_V2_ASSET_IDS.sprites, DERIVED.spritesEmissive, isEmissiveColor, SPRITE_CELL_PX, SPRITE_CELL_PX, registerDecorFrames)
    : new Set<number>();

  // ---- 地面：苔地底层（只铺非墙格；水格下面不画任何地面帧，水面 shader 不透明盖住）----
  const materialCounts: Record<string, number> = { none: 0 };
  for (const name of GROUND_MATERIALS) materialCounts[name] = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const kind = cells.kindAt(x, y);
      const material = materials[y * width + x] ?? MATERIAL_NONE;
      if (kind === 'floor') materialCounts[material === MATERIAL_NONE ? 'none' : GROUND_MATERIALS[material] ?? 'none'] = (materialCounts[material === MATERIAL_NONE ? 'none' : GROUND_MATERIALS[material] ?? 'none'] ?? 0) + 1;
      if (kind !== 'floor') continue;
      const frame = pickVariant(TILES_V2_FRAMES.mossBase, cellHash(x, y, seed, 11));
      push('ground', chunkOf(x, y), { x: x * TILE_SIZE, y: y * TILE_SIZE, frame, tint: 0xffffff });
    }
  }
  // ---- 8 种叠层材质：显示层 (W+1)×(H+1)，偏移 (-8,-8)；四角都是水或墙的显示格不画（被水面/墙盖住）----
  for (let m = 0; m < GROUND_MATERIALS.length; m += 1) {
    const table = TILES_V2_FRAMES.ground[m];
    if (!table) continue;
    const isSet = (x: number, y: number): boolean => materialAt(materials, cells, x, y) === m;
    for (let j = 0; j <= height; j += 1) {
      for (let i = 0; i <= width; i += 1) {
        const code = dualGridCode(isSet, i, j);
        if (code === 0) continue;
        if (![[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].some(([cx, cy]) => cells.kindAt(cx ?? 0, cy ?? 0) === 'floor')) continue;
        const frame = dualGridFrame(table, code, cellHash(i, j, seed, 101 + m));
        if (frame === null) continue;
        const chunk = chunkOf(i, j);
        push('ground', chunk, { x: i * TILE_SIZE - 8, y: j * TILE_SIZE - 8, frame, tint: 0xffffff });
        if (groundEmissive.has(frame)) push('groundEmissive', chunk, { x: i * TILE_SIZE - 8, y: j * TILE_SIZE - 8, frame, tint: 0xffffff });
      }
    }
  }

  // ---- 墙顶：上移层（偏移 -8,-24，越界当墙）＋扁墙层（偏移 -8,-8）；深墙按四角最近的墙距离压暗 ----
  const topTable = TILES_V2_FRAMES.wallTop;
  const wallShadeAt = (i: number, j: number, isSet: (x: number, y: number) => boolean): number => {
    let best = 255;
    for (const [cx, cy] of [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]] as const) {
      if (!isSet(cx, cy)) continue;
      const inside = cx >= 0 && cy >= 0 && cx < width && cy < height;
      best = Math.min(best, inside ? wallDistance[cy * width + cx] ?? 255 : 3);
    }
    return deepWallShade(best);
  };
  const raised = (x: number, y: number): boolean => isRaisedWall(cells, x, y);
  let flatWalls = 0;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (isFlatWall(cells, x, y)) flatWalls += 1;
  const flat = (x: number, y: number): boolean => isFlatWall(cells, x, y);
  for (let j = 0; j <= height + 1; j += 1) {
    for (let i = 0; i <= width; i += 1) {
      const code = dualGridCode(raised, i, j);
      if (code !== 0) {
        const frame = dualGridFrame(topTable, code, cellHash(i, j, seed, 201));
        if (frame !== null) {
          const chunk = chunkOf(i, j - 1);
          const tint = grayHex(wallShadeAt(i, j, raised));
          push('top', chunk, { x: i * TILE_SIZE - 8, y: j * TILE_SIZE - 24, frame, tint });
          if (wallRim.has(frame)) push('rim', chunk, { x: i * TILE_SIZE - 8, y: j * TILE_SIZE - 24, frame, tint });
        }
      }
      if (flatWalls > 0 && j <= height) {
        const flatCode = dualGridCode(flat, i, j);
        if (flatCode === 0) continue;
        const frame = dualGridFrame(topTable, flatCode, cellHash(i, j, seed, 211));
        if (frame === null) continue;
        const chunk = chunkOf(i, j);
        push('top', chunk, { x: i * TILE_SIZE - 8, y: j * TILE_SIZE - 8, frame, tint: 0xffffff });
        if (wallRim.has(frame)) push('rim', chunk, { x: i * TILE_SIZE - 8, y: j * TILE_SIZE - 8, frame, tint: 0xffffff });
      }
    }
  }

  // ---- 点缀（地面格；浮萍只在靠岸水格，画在水面 shader 之上）----
  const plan = planDecor({
    ...cells,
    themeAt,
    materials,
    seed,
    protectedZones: options.protectedZones,
    noSpriteRects: options.noSpriteRects,
    spawnLantern: options.spawnLantern,
    sandbox: options.sandbox,
  });
  const waterDecals: PendingBob[][] = chunkRects.map(() => []);
  for (const decal of plan.decals) {
    const chunk = chunkOf(decal.xTiles, decal.yTiles);
    const bob = { x: decal.xTiles * TILE_SIZE, y: decal.yTiles * TILE_SIZE, frame: decal.frame, tint: 0xffffff };
    if (cells.kindAt(decal.xTiles, decal.yTiles) === 'water') waterDecals[chunk]?.push(bob);
    else push('decal', chunk, bob);
    if (decalEmissive.has(decal.frame)) push('decalEmissive', chunk, bob);
  }

  // ---- 墙脚阴影＋墙正面（正面画在墙格自己，阴影在正面南侧的可走地面）----
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!hasWallFace(cells, x, y)) continue;
      const code = wallFaceCode(cells, x, y);
      if (cells.kindAt(x, y + 1) === 'floor') {
        push('face', chunkOf(x, y + 1), { x: x * TILE_SIZE, y: (y + 1) * TILE_SIZE, frame: TILES_V2_FRAMES.wallShadow[code] ?? 40, tint: 0xffffff });
      }
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!hasWallFace(cells, x, y)) continue;
      const frame = wallFaceFrame(wallFaceCode(cells, x, y), cellHash(x, y, seed, 301));
      const chunk = chunkOf(x, y);
      push('face', chunk, { x: x * TILE_SIZE, y: y * TILE_SIZE, frame, tint: 0xffffff });
      if (wallRim.has(frame)) push('rim', chunk, { x: x * TILE_SIZE, y: y * TILE_SIZE, frame, tint: 0xffffff });
    }
  }

  // ---- 建 Blitter：每块每层一个；层级与混合按 README §6 ----
  const rimAlpha = Math.max(0, options.wallEdgeKeep - (options.wallAmbient.r + options.wallAmbient.g + options.wallAmbient.b) / 3);
  const layerSpecs: readonly { name: LayerName | 'water'; key: string; depth: number; blend: number; alpha: number }[] = [
    { name: 'ground', key: TILES_V2_ASSET_IDS.ground, depth: GROUND_DEPTH, blend: Phaser.BlendModes.NORMAL, alpha: 1 },
    { name: 'decal', key: TILES_V2_ASSET_IDS.decal, depth: TILE_DECAL_DEPTH, blend: Phaser.BlendModes.NORMAL, alpha: 1 },
    { name: 'water', key: TILES_V2_ASSET_IDS.decal, depth: WATER_DECOR_DEPTH, blend: Phaser.BlendModes.NORMAL, alpha: 1 },
    { name: 'face', key: TILES_V2_ASSET_IDS.wall, depth: WALL_SIDE_DEPTH, blend: Phaser.BlendModes.NORMAL, alpha: 1 },
    { name: 'top', key: TILES_V2_ASSET_IDS.wall, depth: WALL_TOP_V2_DEPTH, blend: Phaser.BlendModes.NORMAL, alpha: 1 },
    { name: 'groundEmissive', key: DERIVED.groundEmissive, depth: TILE_EMISSIVE_DEPTH, blend: Phaser.BlendModes.ADD, alpha: EMISSIVE_ALPHA },
    { name: 'decalEmissive', key: DERIVED.decalEmissive, depth: TILE_EMISSIVE_DEPTH, blend: Phaser.BlendModes.ADD, alpha: EMISSIVE_ALPHA },
    { name: 'rim', key: DERIVED.wallRim, depth: WALL_RIM_DEPTH, blend: Phaser.BlendModes.ADD, alpha: rimAlpha },
  ];
  let blitters = 0;
  let bobs = 0;
  const wallTopLayers: WallTopChunkLayer[] = [];
  for (const spec of layerSpecs) {
    if (!scene.textures.exists(spec.key)) continue;
    const lists = spec.name === 'water' ? waterDecals : pending[spec.name];
    lists.forEach((list, chunk) => {
      if (list.length === 0) return;
      const blitter = scene.add.blitter(0, 0, spec.key).setDepth(spec.depth).setBlendMode(spec.blend).setAlpha(spec.alpha);
      for (const bob of list) {
        const created = blitter.create(bob.x, bob.y, bob.frame);
        if (bob.tint !== 0xffffff) created.setTint(bob.tint);
      }
      bobs += list.length;
      blitters += 1;
      objects[chunk]?.push(blitter);
      const rect = chunkRects[chunk];
      if ((spec.name === 'top' || spec.name === 'rim') && rect) {
        // 墙顶 Bob 的范围：分块格范围向左上各伸半格、整层再上移 1 格（扁墙不上移也包含在内）。
        wallTopLayers.push({
          blitter,
          baseAlpha: spec.alpha,
          rect: { x: rect.xTiles * TILE_SIZE - 8, y: rect.yTiles * TILE_SIZE - 24, width: rect.widthTiles * TILE_SIZE + 16, height: rect.heightTiles * TILE_SIZE + 32 },
        });
      }
    });
  }
  // 墙脚阴影与正面同一个 Blitter（face 层，深度 WALL_SIDE_DEPTH）：阴影先入列，所以总在正面之下。

  // ---- 装饰精灵 ----
  const decor: DecorSpriteRuntime[] = [];
  const lights: LightSource[] = [];
  const spriteCounts: Record<number, number> = {};
  for (const placement of plan.sprites) {
    const def = DECOR_SPRITES[placement.frame];
    if (!def) continue;
    const name = decorFrameName(def.frame);
    const cx = placement.xTiles * TILE_SIZE + TILE_SIZE / 2;
    let sprite: Phaser.GameObjects.Image;
    let sortY: number;
    let footY: number;
    if (def.anchor === 'wallFace') {
      sprite = scene.add.image(cx, placement.yTiles * TILE_SIZE, TILES_V2_ASSET_IDS.sprites, name).setOrigin(0.5, 0);
      sortY = placement.yTiles * TILE_SIZE + TILE_SIZE - 1;
      footY = placement.yTiles * TILE_SIZE + def.rect.height;
      sprite.setDepth(ySortDepth(sortY));
    } else if (def.anchor === 'water') {
      sprite = scene.add.image(cx, placement.yTiles * TILE_SIZE + TILE_SIZE / 2, TILES_V2_ASSET_IDS.sprites, name).setOrigin(0.5, 0.5).setDepth(WATER_DECOR_DEPTH);
      sortY = placement.yTiles * TILE_SIZE;
      footY = placement.yTiles * TILE_SIZE + TILE_SIZE / 2;
    } else {
      footY = (placement.yTiles + 1) * TILE_SIZE;
      sprite = scene.add.image(cx, footY, TILES_V2_ASSET_IDS.sprites, name).setOrigin(0.5, 1);
      sortY = placement.yTiles * TILE_SIZE + 12;
      sprite.setDepth(ySortDepth(sortY));
    }
    let emissive: Phaser.GameObjects.Image | null = null;
    if (spritesEmissive.has(def.frame)) {
      emissive = scene.add
        .image(sprite.x, sprite.y, DERIVED.spritesEmissive, name)
        .setOrigin(sprite.originX, sprite.originY)
        .setDepth(TILE_EMISSIVE_DEPTH)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(EMISSIVE_ALPHA);
    }
    const chunk = chunkOf(placement.xTiles, placement.yTiles);
    objects[chunk]?.push(sprite);
    if (emissive) objects[chunk]?.push(emissive);
    decor.push({ sprite, emissive, frame: def.frame, sortY });
    spriteCounts[def.frame] = (spriteCounts[def.frame] ?? 0) + 1;
    if (def.light) lights.push({ x: cx, y: footY - def.lightLiftPx, kind: def.light satisfies LightKindId });
  }

  // ---- 墙层单独环境光遮罩 ----
  wallMaskSequence += 1;
  const composite = wallLightComposite(options.groundAmbient, options.wallAmbient, options.wallLightScale);
  const multiplyKey = `v2derived_wall_light_mul_${wallMaskSequence}`;
  const addKey = `v2derived_wall_light_add_${wallMaskSequence}`;
  wallMaskTexture(scene, multiplyKey, cells, hexOf(composite.multiply));
  wallMaskTexture(scene, addKey, cells, hexOf(composite.add));
  const waterComposite = wallLightComposite(options.groundAmbient, options.waterAmbient, options.waterLightScale);
  const waterMultiplyKey = `v2derived_water_light_mul_${wallMaskSequence}`;
  const waterAddKey = `v2derived_water_light_add_${wallMaskSequence}`;
  const waterScreenCell = (x: number, s: number): boolean => cells.kindAt(x, s) === 'water' && !isWallLitScreenCell(cells, x, s);
  wallMaskTexture(scene, waterMultiplyKey, cells, hexOf(waterComposite.multiply), waterScreenCell);
  wallMaskTexture(scene, waterAddKey, cells, hexOf(waterComposite.add), waterScreenCell);

  return {
    chunks: chunkRects.map((rect, index) => ({ rect, objects: objects[index] ?? [] })),
    decor,
    lights,
    wallLight: { multiplyKey, addKey, widthTiles: width, heightTiles: height },
    waterLight: { multiplyKey: waterMultiplyKey, addKey: waterAddKey, widthTiles: width, heightTiles: height },
    plan,
    wallTopLayers,
    stats: {
      blitters,
      bobs,
      decals: plan.decals.length,
      sprites: decor.length,
      spriteCounts,
      lights: lights.length,
      flatWalls,
      materials: materialCounts,
    },
    isCovered: (x, y) => isCoveredByWallTop(cells, x, y),
    destroy: () => {
      if (scene.textures.exists(multiplyKey)) scene.textures.remove(multiplyKey);
      if (scene.textures.exists(addKey)) scene.textures.remove(addKey);
      if (scene.textures.exists(waterMultiplyKey)) scene.textures.remove(waterMultiplyKey);
      if (scene.textures.exists(waterAddKey)) scene.textures.remove(waterAddKey);
    },
  };
}

/** 运行时用：给「是否墙格」的快速判断（Y 排序遮挡诊断等）。 */
export function terrainV2IsWall(grid: TerrainGrid, x: number, y: number): boolean {
  return isWallCell({ widthTiles: grid.widthTiles, heightTiles: grid.heightTiles, kindAt: (cx, cy) => cellKindOf(grid, cx, cy) }, x, y);
}
