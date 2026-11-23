import type Phaser from 'phaser';
import { TILE_SIZE } from '../game/scaling';
import {
  WALL_SHADOW_DEPTH,
  WALL_SIDE_DEPTH,
  WALL_TOP_DEPTH,
} from '../game/depths';
import { planWallFaces } from '../systems/map/wallFaces';
import type { TerrainGrid } from '../systems/map/TerrainGrid';
import type { Anchor, FrameSize } from '../types/common';
import type { AssetFile } from '../types/assets';
import type { PlayerDefinition } from '../types/gameplay';

export interface TerrainLayer {
  count: number;
  blockers: Phaser.Physics.Arcade.StaticGroup;
  /** 非行走格（含水）的碰撞精灵；运行时结冰需要按格临时禁用/恢复 body。 */
  blockerByTile: ReadonlyMap<string, Phaser.Physics.Arcade.Sprite>;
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

  /** 每格一张 16×16 地形图；墙额外派生顶面、朝南侧面与阴影。 */
  createTerrainLayer(grid: TerrainGrid): TerrainLayer {
    const blockers = this.scene.physics.add.staticGroup();
    const blockerByTile = new Map<string, Phaser.Physics.Arcade.Sprite>();
    const shadowGraphics = this.scene.add.graphics().setDepth(WALL_SHADOW_DEPTH);
    let count = 0;
    for (let y = 0; y < grid.heightTiles; y += 1) {
      for (let x = 0; x < grid.widthTiles; x += 1) {
        const assetId = grid.assetIdAt(x, y);
        if (!assetId) continue;
        const centerX = x * TILE_SIZE + TILE_SIZE / 2;
        const centerY = y * TILE_SIZE + TILE_SIZE / 2;
        if (grid.isWalkable(x, y)) {
          this.scene.add.image(centerX, centerY, assetId).setDepth(0);
        } else {
          const blocker = blockers.create(centerX, centerY, assetId) as Phaser.Physics.Arcade.Sprite;
          blocker.setDepth(grid.terrainIdAt(x, y) === 'wall' ? WALL_TOP_DEPTH : 0);
          if (grid.terrainIdAt(x, y) === 'wall') blocker.setTint(0x7b8494);
          blockerByTile.set(tileKey(x, y), blocker);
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

      shadowGraphics.fillStyle(0x000000, 0.28);
      shadowGraphics.fillRect(centerX - 7, southTopY + 2, 14, 6);

      this.scene.add
        .image(centerX, southTopY, assetId)
        .setOrigin(0.5, 0)
        .setTint(0x30343b)
        .setDepth(WALL_SIDE_DEPTH);
    }

    return { count, blockers, blockerByTile };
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
