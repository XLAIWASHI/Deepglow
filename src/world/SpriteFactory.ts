import type Phaser from 'phaser';
import { TILE_SIZE } from '../game/scaling';
import {
  WALL_SHADOW_DEPTH,
  WALL_SIDE_DEPTH,
  WALL_TOP_DEPTH,
} from '../game/depths';
import { planWallFaces } from '../systems/map/wallFaces';
import { chunkIndexOf, planTerrainChunks, type ChunkRect } from '../systems/map/terrainChunks';
import type { TerrainGrid } from '../systems/map/TerrainGrid';
import { biomeSurfaceAt, type BiomeSurfacePlan } from '../systems/map/biomeSurface';
import { shoreFrameForMask, shoreMaskFor } from '../systems/map/shoreFrame';
import { getThemeAt, getThemeTint, type ThemeDistribution } from '../systems/map/themeDistribution';
import type { Anchor, FrameSize } from '../types/common';
import type { AssetFile } from '../types/assets';
import type { PlayerDefinition } from '../types/gameplay';

export interface TerrainChunk {
  rect: ChunkRect;
  /** 块内地形精灵 + 属于本块的墙面阴影；视口裁剪按块整体显隐。 */
  objects: Phaser.GameObjects.GameObject[];
}

/**
 * 需要按帧轮播的地形格（交付的水表是 4 帧动画）。
 * 这里不建 AnimationManager：整张图共用一个帧计数器，由 GameScene 每 200ms 推一帧，
 * 只碰可见块，避免上万个水体对象各自跑动画。
 */
export interface AnimatedTerrainTile {
  sprite: Phaser.GameObjects.Image;
  frameCount: number;
  /** 逐格错开的起始相位，避免整片水同进同退。 */
  offset: number;
}

export interface TerrainLayer {
  count: number;
  blockers: Phaser.Physics.Arcade.StaticGroup;
  /** 非行走格（含水）的碰撞精灵；运行时结冰需要按格临时禁用/恢复 body。 */
  blockerByTile: ReadonlyMap<string, Phaser.Physics.Arcade.Sprite>;
  chunks: readonly TerrainChunk[];
  animatedTiles: readonly AnimatedTerrainTile[];
}

/** 分块边长（格）：16 格 = 256 逻辑像素，正好是 2 倍缩放下视口的一半。 */
export const DEFAULT_TERRAIN_CHUNK_TILES = 16;

const NEIGHBOUR_OFFSETS: readonly (readonly [number, number])[] = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0], [1, 0],
  [-1, 1], [0, 1], [1, 1],
];

/** 八邻域内是否有可行走格：只有贴着可行走区域的墙才会被撞到，才需要静态 body。 */
function bordersWalkable(grid: TerrainGrid, x: number, y: number): boolean {
  for (const [dx, dy] of NEIGHBOUR_OFFSETS) {
    if (grid.isWalkable(x + dx, y + dy)) return true;
  }
  return false;
}

function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

function isWaterAt(grid: TerrainGrid, x: number, y: number): boolean {
  const terrainId = grid.terrainIdAt(x, y);
  return terrainId === 'shallow_water' || terrainId === 'deep_water';
}

/**
 * 同一格永远取同一张变体：交付的地面/岩墙是 3 帧「中心变体」样张，
 * 逐格随机会让地图每帧抖动，所以用格坐标哈希而不是运行期随机。
 */
function variantFrame(xTiles: number, yTiles: number, frameCount: number): number {
  if (frameCount <= 1) return 0;
  return (((xTiles * 73856093) ^ (yTiles * 19349663)) >>> 0) % frameCount;
}

function terrainTint(
  x: number,
  y: number,
  isWall: boolean,
  surface: BiomeSurfacePlan | undefined,
  themes: ThemeDistribution | undefined,
): number {
  const biome = surface ? biomeSurfaceAt(surface, x, y) : null;
  const theme = themes ? getThemeAt(themes, x, y) : null;
  if (biome === 'sand') return 0xf2d49b;
  if (biome === 'grass') return theme === 'luminous_fungus' ? 0x8cf5b1 : 0x8ce88b;
  if (biome === 'moss') return 0x79cf91;
  if (theme) return getThemeTint(theme);
  return isWall ? 0x7b8494 : 0xffffff;
}

function multiplyTint(a: number, b: number): number {
  const r = Math.round(((a >> 16) & 0xff) * ((b >> 16) & 0xff) / 255);
  const g = Math.round(((a >> 8) & 0xff) * ((b >> 8) & 0xff) / 255);
  const blue = Math.round((a & 0xff) * (b & 0xff) / 255);
  return (r << 16) | (g << 8) | blue;
}

/** 只把地形与玩家实例化成场景对象；其余资产仅保留内存纹理。 */
export class SpriteFactory {
  private readonly anchors = new Map<string, Anchor>();
  private readonly frameSizes = new Map<string, FrameSize>();
  /** 交付清单的帧数：>1 说明这张表是多变体样张（地面/岩墙）或动画帧（水）。 */
  private readonly frameCounts = new Map<string, number>();
  /** 登记了循环动画的素材按动画格处理，其余多帧表只取静态变体。 */
  private readonly loopAssets = new Set<string>();

  constructor(
    private readonly scene: Phaser.Scene,
    assetFiles: readonly AssetFile[],
  ) {
    for (const file of assetFiles) {
      for (const entry of file.entries) {
        if (entry.kind === 'image' || entry.kind === 'spritesheet') {
          this.anchors.set(entry.id, entry.anchor);
          this.frameSizes.set(entry.id, entry.frame_size);
        }
        if (entry.kind !== 'spritesheet') continue;
        this.frameCounts.set(entry.id, Math.max(1, entry.sheet.frame_count));
        const looping = entry.animations?.find((anim) => anim.repeat === -1 && anim.frames.length > 1);
        if (looping) this.loopAssets.add(entry.id);
      }
    }
  }

  frameSizeOf(assetId: string): FrameSize {
    const frameSize = this.frameSizes.get(assetId);
    if (!frameSize) throw new Error(`素材未登记：${assetId}`);
    return frameSize;
  }

  anchorOf(assetId: string): Anchor {
    const anchor = this.anchors.get(assetId);
    if (!anchor) throw new Error(`素材未登记：${assetId}`);
    return anchor;
  }

  /**
   * 每格一张 16×16 地形图；墙额外派生顶面、朝南侧面与阴影。
   * 地形按分块建，运行期只把视口内的块设为 visible，176×100 不必每帧提交 17600 个对象。
   * 静态碰撞只给「贴着可行走区域的非行走格」：完全被墙包围的内部墙格不可能被玩家或投射物碰到。
   */
  createTerrainLayer(
    grid: TerrainGrid,
    surface?: BiomeSurfacePlan,
    themes?: ThemeDistribution,
  ): TerrainLayer {
    const blockers = this.scene.physics.add.staticGroup();
    const blockerByTile = new Map<string, Phaser.Physics.Arcade.Sprite>();
    const animatedTiles: AnimatedTerrainTile[] = [];
    const chunks = planTerrainChunks(grid.widthTiles, grid.heightTiles, DEFAULT_TERRAIN_CHUNK_TILES);
    const objects: Phaser.GameObjects.GameObject[][] = chunks.map(() => []);
    const shadows: (Phaser.GameObjects.Graphics | undefined)[] = chunks.map(() => undefined);
    const grass: (Phaser.GameObjects.Graphics | undefined)[] = chunks.map(() => undefined);
    let count = 0;

    const pushToChunk = (xTiles: number, yTiles: number, obj: Phaser.GameObjects.GameObject): void => {
      const index = chunkIndexOf(chunks, xTiles, yTiles);
      if (index < 0) return;
      objects[index]?.push(obj);
    };

    // 墙脚阴影属于南侧可行走格所在的块，否则分块裁剪会在块边界切掉半截阴影。
    const shadowOfChunk = (xTiles: number, yTiles: number): Phaser.GameObjects.Graphics | null => {
      const index = chunkIndexOf(chunks, xTiles, yTiles);
      if (index < 0) return null;
      const existing = shadows[index];
      if (existing) return existing;
      const created = this.scene.add.graphics().setDepth(WALL_SHADOW_DEPTH);
      shadows[index] = created;
      objects[index]?.push(created);
      return created;
    };

    const grassOfChunk = (xTiles: number, yTiles: number): Phaser.GameObjects.Graphics | null => {
      const index = chunkIndexOf(chunks, xTiles, yTiles);
      if (index < 0) return null;
      const existing = grass[index];
      if (existing) return existing;
      const created = this.scene.add.graphics().setDepth(0.5);
      grass[index] = created;
      objects[index]?.push(created);
      return created;
    };

    /**
     * 返回这一格落笔用的帧号与相位：
     * 水体是循环动画格（相位=逐格哈希，帧号先给相位值，之后由 GameScene 统一推），
     * 地面/岩墙是多变体静态格（只取一次，永不轮播）。
     */
    const tileFrame = (
      assetId: string,
      x: number,
      y: number,
      frameOverride?: number,
    ): { frame: number; frameCount: number; animated: boolean } => {
      const frameCount = this.frameCounts.get(assetId) ?? 1;
      if (frameCount <= 1) return { frame: 0, frameCount: 1, animated: false };
      const phase = frameOverride === undefined
        ? variantFrame(x, y, frameCount)
        : Math.max(0, Math.min(frameCount - 1, frameOverride));
      return this.loopAssets.has(assetId)
        ? { frame: phase, frameCount, animated: true }
        : { frame: phase, frameCount, animated: false };
    };

    for (let y = 0; y < grid.heightTiles; y += 1) {
      for (let x = 0; x < grid.widthTiles; x += 1) {
        const baseAssetId = grid.assetIdAt(x, y);
        const biome = surface ? biomeSurfaceAt(surface, x, y) : null;
        const isShore = grid.isWalkable(x, y) && biome === 'sand';
        const assetId = isShore ? 'terrain_cave_shore' : baseAssetId;
        if (!assetId) continue;
        const centerX = x * TILE_SIZE + TILE_SIZE / 2;
        const centerY = y * TILE_SIZE + TILE_SIZE / 2;
        const isWall = grid.terrainIdAt(x, y) === 'wall';
        const tint = terrainTint(x, y, isWall, surface, themes);
        const shoreFrame = isShore ? shoreFrameForMask(shoreMaskFor({
          n: isWaterAt(grid, x, y - 1),
          e: isWaterAt(grid, x + 1, y),
          s: isWaterAt(grid, x, y + 1),
          w: isWaterAt(grid, x - 1, y),
          ne: isWaterAt(grid, x + 1, y - 1),
          se: isWaterAt(grid, x + 1, y + 1),
          sw: isWaterAt(grid, x - 1, y + 1),
          nw: isWaterAt(grid, x - 1, y - 1),
        })) : undefined;
        const { frame, frameCount, animated } = tileFrame(assetId, x, y, shoreFrame);
        if (grid.isWalkable(x, y)) {
          const tile = this.scene.add.image(centerX, centerY, assetId, frame).setDepth(0).setTint(tint);
          if (animated) animatedTiles.push({ sprite: tile, frameCount, offset: frame });
          pushToChunk(x, y, tile);
          if (biome === 'grass') {
            const tufts = grassOfChunk(x, y);
            if (tufts) {
              const offset = variantFrame(x, y, 3);
              tufts.fillStyle(0x315f36, 0.9);
              tufts.fillRect(centerX - 4 + offset, centerY + 1, 1, 3);
              tufts.fillRect(centerX + 1, centerY - 1, 1, 5);
              tufts.fillStyle(0x79bd5b, 0.85);
              tufts.fillRect(centerX - 2 + offset, centerY - 1, 1, 3);
              tufts.fillRect(centerX + 3, centerY + 1, 1, 2);
            }
          }
        } else if (isWall && !bordersWalkable(grid, x, y)) {
          pushToChunk(
            x,
            y,
            this.scene.add.image(centerX, centerY, assetId, frame).setTint(tint).setDepth(WALL_TOP_DEPTH),
          );
        } else {
          const blocker = blockers.create(centerX, centerY, assetId, frame) as Phaser.Physics.Arcade.Sprite;
          blocker.setDepth(isWall ? WALL_TOP_DEPTH : 0);
          if (isWall) blocker.setTint(tint);
          blockerByTile.set(tileKey(x, y), blocker);
          // 深水/浅水不轮播（帧号取哈希后固定），但仍是碰撞格，所以不能走 animated 分支。
          if (animated && !isWall) animatedTiles.push({ sprite: blocker, frameCount, offset: frame });
          // 裁剪只影响渲染；Arcade 的 body 与可见性无关，隐藏块不会让玩家穿墙。
          pushToChunk(x, y, blocker);
        }
        count += 1;
      }
    }

    const wallFaces = planWallFaces({
      widthTiles: grid.widthTiles,
      heightTiles: grid.heightTiles,
      isWall: (x, y) => grid.terrainIdAt(x, y) === 'wall',
      isWalkable: (x, y) => grid.isWalkable(x, y),
    });

    for (const side of wallFaces.southSides) {
      const centerX = side.xTiles * TILE_SIZE + TILE_SIZE / 2;
      const southTopY = side.southTiles * TILE_SIZE;
      const assetId = grid.assetIdAt(side.xTiles, side.yTiles);
      if (!assetId) continue;
      // 侧面必须和同一格墙顶取同一变体，否则顶面与墙面花纹对不上。
      const { frame } = tileFrame(assetId, side.xTiles, side.yTiles);

      const shadow = shadowOfChunk(side.xTiles, side.southTiles);
      if (shadow) {
        shadow.fillStyle(0x000000, 0.28);
        shadow.fillRect(centerX - 7, southTopY + 2, 14, 6);
      }

      pushToChunk(
        side.xTiles,
        side.southTiles,
        this.scene.add
          .image(centerX, southTopY, assetId, frame)
          .setOrigin(0.5, 0)
          .setTint(multiplyTint(terrainTint(side.xTiles, side.yTiles, true, surface, themes), 0x30343b))
          .setDepth(WALL_SIDE_DEPTH),
      );
    }

    return {
      count,
      blockers,
      blockerByTile,
      chunks: chunks.map((rect, index) => ({ rect, objects: objects[index] ?? [] })),
      animatedTiles,
    };
  }

  /** 脚点由调用方给出；origin 取素材 JSON 的 anchor（玩家为 0.5,1）。 */
  createPlayer(
    definition: PlayerDefinition,
    x: number,
    y: number,
  ): Phaser.Physics.Arcade.Sprite {
    const anchor = this.anchors.get(definition.asset_id);
    if (!anchor) throw new Error(`玩家素材未登记：${definition.asset_id}`);
    return this.scene.physics.add
      .sprite(x, y, definition.asset_id)
      .setOrigin(anchor.x, anchor.y)
      .setDepth(10);
  }
}
