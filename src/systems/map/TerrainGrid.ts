import type { TerrainDefinition } from '../../types/gameplay';
import type { LevelDefinition } from '../../types/level';

export const OUT_OF_BOUNDS_FRICTION = 1;

/**
 * 只做静态地图查询：字符 → terrain_id → 地形定义/asset_id/gid。
 * 所有越界查询都返回安全值，调用方不需要先判边界。
 */
export class TerrainGrid {
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly tileSize: number;
  private readonly definitions: readonly TerrainDefinition[];
  private readonly definitionIndexById = new Map<string, number>();
  private readonly cells: Int32Array;

  constructor(level: LevelDefinition, definitions: readonly TerrainDefinition[]) {
    if (!Number.isInteger(level.width_tiles) || level.width_tiles <= 0) {
      throw new Error(`关卡宽度非法：${level.width_tiles}`);
    }
    if (!Number.isInteger(level.height_tiles) || level.height_tiles <= 0) {
      throw new Error(`关卡高度非法：${level.height_tiles}`);
    }
    if (level.rows.length !== level.height_tiles) {
      throw new Error(
        `关卡行数 ${level.rows.length} 与 height_tiles ${level.height_tiles} 不一致`,
      );
    }

    this.widthTiles = level.width_tiles;
    this.heightTiles = level.height_tiles;
    this.tileSize = level.tile_size;
    this.definitions = definitions;

    definitions.forEach((definition, index) => {
      if (this.definitionIndexById.has(definition.id)) {
        throw new Error(`地形定义重复：${definition.id}`);
      }
      this.definitionIndexById.set(definition.id, index);
    });

    for (const [char, terrainId] of Object.entries(level.terrain_palette)) {
      if (char.length !== 1) throw new Error(`terrain_palette 的键必须是单字符：${char}`);
      if (!this.definitionIndexById.has(terrainId)) {
        throw new Error(`terrain_palette 引用了未登记地形：${char} → ${terrainId}`);
      }
    }

    const cells = new Int32Array(this.widthTiles * this.heightTiles).fill(-1);
    level.rows.forEach((row, y) => {
      if (row.length !== this.widthTiles) {
        throw new Error(`关卡第 ${y} 行宽度 ${row.length} 与 width_tiles ${this.widthTiles} 不一致`);
      }
      for (let x = 0; x < row.length; x += 1) {
        const char = row[x];
        if (char === undefined) continue;
        const terrainId = level.terrain_palette[char];
        if (terrainId === undefined) {
          throw new Error(`关卡字符 ${JSON.stringify(char)} 未在 terrain_palette 中登记（${x},${y}）`);
        }
        const index = this.definitionIndexById.get(terrainId);
        if (index === undefined) throw new Error(`未登记地形：${terrainId}`);
        cells[y * this.widthTiles + x] = index;
      }
    });
    this.cells = cells;
  }

  inBounds(xTiles: number, yTiles: number): boolean {
    return (
      Number.isInteger(xTiles) &&
      Number.isInteger(yTiles) &&
      xTiles >= 0 &&
      yTiles >= 0 &&
      xTiles < this.widthTiles &&
      yTiles < this.heightTiles
    );
  }

  terrainIndexAt(xTiles: number, yTiles: number): number {
    if (!this.inBounds(xTiles, yTiles)) return -1;
    return this.cells[yTiles * this.widthTiles + xTiles] ?? -1;
  }

  definitionAt(xTiles: number, yTiles: number): TerrainDefinition | null {
    const index = this.terrainIndexAt(xTiles, yTiles);
    return index < 0 ? null : (this.definitions[index] ?? null);
  }

  terrainIdAt(xTiles: number, yTiles: number): string | null {
    return this.definitionAt(xTiles, yTiles)?.id ?? null;
  }

  assetIdAt(xTiles: number, yTiles: number): string | null {
    return this.definitionAt(xTiles, yTiles)?.asset_id ?? null;
  }

  /** tileset 内起始索引；本轮每条地形单独一张 16×16 图。 */
  firstGidAt(xTiles: number, yTiles: number): number {
    return this.definitionAt(xTiles, yTiles)?.tileset.first_gid ?? -1;
  }

  isWalkable(xTiles: number, yTiles: number): boolean {
    return this.definitionAt(xTiles, yTiles)?.walkable ?? false;
  }

  /** 越界按实心边界处理。 */
  collides(xTiles: number, yTiles: number): boolean {
    return this.definitionAt(xTiles, yTiles)?.collides ?? true;
  }

  frictionAt(xTiles: number, yTiles: number): number {
    return this.definitionAt(xTiles, yTiles)?.friction_multiplier ?? OUT_OF_BOUNDS_FRICTION;
  }
}
