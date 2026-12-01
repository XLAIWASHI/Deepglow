export interface WallFaceGrid {
  readonly widthTiles: number;
  readonly heightTiles: number;
  isWall(xTiles: number, yTiles: number): boolean;
  isWalkable(xTiles: number, yTiles: number): boolean;
}

export interface WallTopDescriptor {
  xTiles: number;
  yTiles: number;
}

export interface WallSideDescriptor extends WallTopDescriptor {
  southTiles: number;
}

export interface WallFacePlan {
  tops: readonly WallTopDescriptor[];
  southSides: readonly WallSideDescriptor[];
}

/** 从静态网格推导墙顶面与朝南侧面，不读取具体纹理或 Phaser 对象。 */
export function planWallFaces(grid: WallFaceGrid): WallFacePlan {
  const tops: WallTopDescriptor[] = [];
  const southSides: WallSideDescriptor[] = [];

  for (let y = 0; y < grid.heightTiles; y += 1) {
    for (let x = 0; x < grid.widthTiles; x += 1) {
      if (!grid.isWall(x, y)) continue;
      tops.push({ xTiles: x, yTiles: y });

      const southTiles = y + 1;
      if (southTiles < grid.heightTiles && grid.isWalkable(x, southTiles)) {
        southSides.push({ xTiles: x, yTiles: y, southTiles });
      }
    }
  }

  return { tops, southSides };
}
