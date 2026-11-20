import type Phaser from 'phaser';
import { TILE_SIZE } from '../game/scaling';
import type { TerrainGrid } from '../systems/map/TerrainGrid';
import type { Anchor } from '../types/common';
import type { AssetFile } from '../types/assets';
import type { PlayerDefinition } from '../types/gameplay';

/** 只把地形与玩家实例化成场景对象；其余资产仅保留内存纹理。 */
export class SpriteFactory {
  private readonly anchors = new Map<string, Anchor>();

  constructor(
    private readonly scene: Phaser.Scene,
    assetFiles: readonly AssetFile[],
  ) {
    for (const file of assetFiles) {
      for (const entry of file.entries) {
        if (entry.kind === 'image' || entry.kind === 'spritesheet') {
          this.anchors.set(entry.id, entry.anchor);
        }
      }
    }
  }

  /** 每个格心放一张 16×16 地形图，铺满整张地图；返回实例数量。 */
  createTerrainLayer(grid: TerrainGrid): number {
    let created = 0;
    for (let y = 0; y < grid.heightTiles; y += 1) {
      for (let x = 0; x < grid.widthTiles; x += 1) {
        const assetId = grid.assetIdAt(x, y);
        if (!assetId) continue;
        this.scene.add
          .image(x * TILE_SIZE + TILE_SIZE / 2, y * TILE_SIZE + TILE_SIZE / 2, assetId)
          .setDepth(0);
        created += 1;
      }
    }
    return created;
  }

  /** 脚点由调用方给出；origin 取素材 JSON 的 anchor（玩家为 0.5,1）。 */
  createPlayer(
    definition: PlayerDefinition,
    x: number,
    y: number,
  ): Phaser.GameObjects.Sprite {
    const anchor = this.anchors.get(definition.asset_id);
    if (!anchor) throw new Error(`玩家素材未登记：${definition.asset_id}`);
    return this.scene.add
      .sprite(x, y, definition.asset_id)
      .setOrigin(anchor.x, anchor.y)
      .setDepth(10);
  }
}
