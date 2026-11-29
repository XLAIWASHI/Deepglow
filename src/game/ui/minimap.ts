/**
 * 1.2 圆形小地图的纯逻辑（用户 2026-11-27 19:42：圆形、左上或左下；19:53 默认标记范围）。
 * 不依赖 Phaser：地形分类、迷雾（探索格）、标记在圆内/圆边的位置都在这里算，UIScene 只负责画。
 */

export const MINIMAP_CONFIG = {
  /** 圆心与内容半径（逻辑像素）；外框另画 4px 岩环。与 caveTheme.HUD_LAYOUT.minimap（8,8,104×104）对齐。 */
  centerX: 60,
  centerY: 60,
  radiusPx: 48,
  /** 每格显示为 2×2 逻辑像素（1080p 下 4×4 物理像素）：圆内约 ±24 格，约 1.6 屏宽。工程值。 */
  tilePx: 2,
  /** 迷雾揭开半径（格）：玩家走到哪里、周围这么大一圈就算「看过」。工程值（一屏半宽约 15 格）。 */
  revealRadiusTiles: 12,
} as const;

/** 小地图格子种类：0 墙/实心，1 地面，2 浅水，3 深水。 */
export const MINIMAP_CELL = {
  wall: 0,
  floor: 1,
  shallow: 2,
  deep: 3,
} as const;
export type MinimapCell = (typeof MINIMAP_CELL)[keyof typeof MINIMAP_CELL];

/** 显示颜色（D 轻量配色的冷色系；墙比地面亮一点，轮廓一眼可读）。 */
export const MINIMAP_COLORS: Record<MinimapCell, number> = {
  0: 0x4b6670,
  1: 0x1f4a3f,
  2: 0x2f7fa8,
  // 1.3 先行（11-28 09:47）：正式图有了深水，深水画成明显更深的蓝（工程值，视觉待确认）。
  3: 0x123462,
};

export function classifyTerrain(terrainId: string | null, walkable: boolean): MinimapCell {
  const id = terrainId ?? '';
  if (id.includes('shallow')) return MINIMAP_CELL.shallow;
  if (id.includes('water')) return walkable ? MINIMAP_CELL.shallow : MINIMAP_CELL.deep;
  return walkable ? MINIMAP_CELL.floor : MINIMAP_CELL.wall;
}

export interface MinimapTerrain {
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly cells: Uint8Array;
}

export function buildMinimapTerrain(
  widthTiles: number,
  heightTiles: number,
  sample: (xTiles: number, yTiles: number) => { id: string | null; walkable: boolean },
): MinimapTerrain {
  const w = Math.max(0, Math.floor(widthTiles));
  const h = Math.max(0, Math.floor(heightTiles));
  const cells = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const { id, walkable } = sample(x, y);
      cells[y * w + x] = classifyTerrain(id, walkable);
    }
  }
  return { widthTiles: w, heightTiles: h, cells };
}

export function isMinimapTerrain(value: unknown): value is MinimapTerrain {
  if (value === null || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.widthTiles === 'number' &&
    typeof record.heightTiles === 'number' &&
    record.cells instanceof Uint8Array &&
    record.cells.length === record.widthTiles * record.heightTiles
  );
}

/** 迷雾：记录看过的格子；reveal 返回本次新揭开的格子下标（已看过的不再返回，便于增量绘制）。 */
export class ExplorationGrid {
  readonly widthTiles: number;
  readonly heightTiles: number;
  private readonly seen: Uint8Array;
  private seenCount = 0;

  constructor(widthTiles: number, heightTiles: number) {
    this.widthTiles = Math.max(0, Math.floor(widthTiles));
    this.heightTiles = Math.max(0, Math.floor(heightTiles));
    this.seen = new Uint8Array(this.widthTiles * this.heightTiles);
  }

  get revealedCount(): number {
    return this.seenCount;
  }

  isRevealed(xTiles: number, yTiles: number): boolean {
    if (xTiles < 0 || yTiles < 0 || xTiles >= this.widthTiles || yTiles >= this.heightTiles) return false;
    return this.seen[yTiles * this.widthTiles + xTiles] === 1;
  }

  reveal(centerX: number, centerY: number, radiusTiles: number): number[] {
    const cx = Math.floor(centerX);
    const cy = Math.floor(centerY);
    const r = Math.max(0, Math.floor(radiusTiles));
    const r2 = (r + 0.5) * (r + 0.5);
    const fresh: number[] = [];
    const x0 = Math.max(0, cx - r);
    const x1 = Math.min(this.widthTiles - 1, cx + r);
    const y0 = Math.max(0, cy - r);
    const y1 = Math.min(this.heightTiles - 1, cy + r);
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy > r2) continue;
        const index = y * this.widthTiles + x;
        if (this.seen[index] === 1) continue;
        this.seen[index] = 1;
        this.seenCount += 1;
        fresh.push(index);
      }
    }
    return fresh;
  }
}

/**
 * 大地图（M）：只把已揭开的格子写成 RGBA 像素，未揭开保持 alpha=0，透出岩板底。
 * 纯数据，不依赖 Phaser；UIScene 把它灌进 CanvasTexture。每格 1 像素，按整数倍最近邻放大。
 */
export function buildExploredPixels(
  terrain: MinimapTerrain,
  explore: { isRevealed(xTiles: number, yTiles: number): boolean },
): Uint8Array {
  const { widthTiles: w, heightTiles: h, cells } = terrain;
  const pixels = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!explore.isRevealed(x, y)) continue;
      const color = MINIMAP_COLORS[cells[y * w + x] as MinimapCell];
      const offset = (y * w + x) * 4;
      pixels[offset] = (color >> 16) & 0xff;
      pixels[offset + 1] = (color >> 8) & 0xff;
      pixels[offset + 2] = color & 0xff;
      pixels[offset + 3] = 0xff;
    }
  }
  return pixels;
}

export interface MarkerPosition {
  readonly x: number;
  readonly y: number;
  /** true：目标在圆外，标记贴在圆边上（方向指示）。 */
  readonly onRim: boolean;
  /** 从圆心指向目标的角度（弧度），画箭头用。 */
  readonly angle: number;
}

/** 世界像素坐标 → 小地图上的标记位置。以玩家为圆心、北朝上；超出内容半径（减 inset）时贴在圆边。 */
export function minimapMarker(
  playerWorld: { x: number; y: number },
  targetWorld: { x: number; y: number },
  tileSizePx: number,
  config: { centerX: number; centerY: number; radiusPx: number; tilePx: number } = MINIMAP_CONFIG,
  inset = 4,
): MarkerPosition {
  const scale = config.tilePx / tileSizePx;
  const dx = (targetWorld.x - playerWorld.x) * scale;
  const dy = (targetWorld.y - playerWorld.y) * scale;
  const distance = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const limit = Math.max(0, config.radiusPx - inset);
  if (distance <= limit) {
    return { x: config.centerX + dx, y: config.centerY + dy, onRim: false, angle };
  }
  return {
    x: config.centerX + Math.cos(angle) * limit,
    y: config.centerY + Math.sin(angle) * limit,
    onRim: true,
    angle,
  };
}
