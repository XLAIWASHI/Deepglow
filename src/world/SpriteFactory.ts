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
import type { Anchor, FrameSize } from '../types/common';
import type { AssetFile } from '../types/assets';
import type { PlayerDefinition } from '../types/gameplay';

export interface TerrainChunk {
  rect: ChunkRect;
  /** 块内地形精灵 + 属于本块的墙面阴影；视口裁剪按块整体显隐。 */
  objects: Phaser.GameObjects.GameObject[];
}

export interface TerrainLayer {
  count: number;
  blockers: Phaser.Physics.Arcade.StaticGroup;
  /** 非行走格（含水）的碰撞精灵；运行时结冰需要按格临时禁用/恢复 body。 */
  blockerByTile: ReadonlyMap<string, Phaser.Physics.Arcade.Sprite>;
  chunks: readonly TerrainChunk[];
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

/** 只把地形与玩家实例化成场景对象；其余资产仅保留内存纹理。 */
export class SpriteFactory {
  private readonly anchors = new Map<string, Anchor>();
  private readonly frameSizes = new Map<string, FrameSize>();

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
  createTerrainLayer(grid: TerrainGrid): TerrainLayer {
    const blockers = this.scene.physics.add.staticGroup();
    const blockerByTile = new Map<string, Phaser.Physics.Arcade.Sprite>();
    const chunks = planTerrainChunks(grid.widthTiles, grid.heightTiles, DEFAULT_TERRAIN_CHUNK_TILES);
    const objects: Phaser.GameObjects.GameObject[][] = chunks.map(() => []);
    const shadows: (Phaser.GameObjects.Graphics | undefined)[] = chunks.map(() => undefined);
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

    for (let y = 0; y < grid.heightTiles; y += 1) {
      for (let x = 0; x < grid.widthTiles; x += 1) {
        const assetId = grid.assetIdAt(x, y);
        if (!assetId) continue;
        const centerX = x * TILE_SIZE + TILE_SIZE / 2;
        const centerY = y * TILE_SIZE + TILE_SIZE / 2;
        const isWall = grid.terrainIdAt(x, y) === 'wall';
        if (grid.isWalkable(x, y)) {
          pushToChunk(x, y, this.scene.add.image(centerX, centerY, assetId).setDepth(0));
        } else if (isWall && !bordersWalkable(grid, x, y)) {
          pushToChunk(x, y, this.scene.add.image(centerX, centerY, assetId).setTint(0x7b8494).setDepth(WALL_TOP_DEPTH));
        } else {
          const blocker = blockers.create(centerX, centerY, assetId) as Phaser.Physics.Arcade.Sprite;
          blocker.setDepth(isWall ? WALL_TOP_DEPTH : 0);
          if (isWall) blocker.setTint(0x7b8494);
          blockerByTile.set(tileKey(x, y), blocker);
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

      const shadow = shadowOfChunk(side.xTiles, side.southTiles);
      if (shadow) {
        shadow.fillStyle(0x000000, 0.28);
        shadow.fillRect(centerX - 7, southTopY + 2, 14, 6);
      }

      pushToChunk(
        side.xTiles,
        side.southTiles,
        this.scene.add
          .image(centerX, southTopY, assetId)
          .setOrigin(0.5, 0)
          .setTint(0x30343b)
          .setDepth(WALL_SIDE_DEPTH),
      );
    }

    return {
      count,
      blockers,
      blockerByTile,
      chunks: chunks.map((rect, index) => ({ rect, objects: objects[index] ?? [] })),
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
