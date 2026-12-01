/**
 * 1.2 打磨 c：墙顶挡人的 Phaser 层（规则与参数在 src/game/occlusion/wallTopFade.ts）。
 * - WebGL：一张 64×64 的圆形渐变图（竖向压扁成横椭圆）做反相 BitmapMask（invertAlpha），只挂在玩家附近的墙顶/亮边分块 Blitter 上；
 *   遮罩图的 alpha＝淡出强度，所以进入/离开墙后是渐变的；强度回到 0 时摘掉遮罩（平时没有任何额外开销）。
 * - Canvas：不支持位图遮罩，附近分块整块 alpha 降到 canvasChunkAlpha（降级）。
 * - 剪影：被墙顶盖住的交互物/敌人/出口/Boss 复制成 4 张描边＋1 张填充的纯色图，画在光照层之上（不被压暗）、亮边层之下。
 */
import Phaser from 'phaser';
import {
  canvasChunkAlpha,
  circleTouchesRect,
  footCovered,
  holeMaskAlpha,
  OCCLUSION_OUTLINE,
  stepFade,
  WALL_TOP_FADE,
  type PixelRect,
} from '../game/occlusion/wallTopFade';
import { WALL_OCCLUSION_OUTLINE_DEPTH, WALL_TOP_V2_DEPTH } from '../game/depths';
import { TILE_SIZE } from '../game/scaling';

const HOLE_TEXTURE_KEY = 'v2derived_walltop_hole';
const HOLE_TEXTURE_SIZE = 64;

export interface WallTopChunkLayer {
  readonly blitter: Phaser.GameObjects.Blitter;
  readonly baseAlpha: number;
  /** 该分块墙顶 Bob 覆盖的世界像素范围（已含上移与半格偏移）。 */
  readonly rect: PixelRect;
}

type SilhouetteSource = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;

interface SilhouetteSet {
  readonly parts: Phaser.GameObjects.Image[];
  source: SilhouetteSource | null;
  level: number;
}

export interface WallTopFadeStats {
  readonly strength: number;
  readonly maskedChunks: number;
  readonly silhouettes: number;
  readonly mode: 'mask' | 'chunkAlpha';
}

function ensureHoleTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(HOLE_TEXTURE_KEY)) return;
  const texture = scene.textures.createCanvas(HOLE_TEXTURE_KEY, HOLE_TEXTURE_SIZE, HOLE_TEXTURE_SIZE);
  if (!texture) return;
  const context = texture.getContext();
  const image = context.createImageData(HOLE_TEXTURE_SIZE, HOLE_TEXTURE_SIZE);
  const center = HOLE_TEXTURE_SIZE / 2;
  for (let y = 0; y < HOLE_TEXTURE_SIZE; y += 1) {
    for (let x = 0; x < HOLE_TEXTURE_SIZE; x += 1) {
      const offset = (y * HOLE_TEXTURE_SIZE + x) * 4;
      const alpha = holeMaskAlpha(Math.hypot(x + 0.5 - center, y + 0.5 - center));
      image.data[offset] = 255;
      image.data[offset + 1] = 255;
      image.data[offset + 2] = 255;
      image.data[offset + 3] = Math.round(alpha * 255);
    }
  }
  context.putImageData(image, 0, 0);
  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

export class WallTopFade {
  private readonly scene: Phaser.Scene;
  private readonly layers: readonly WallTopChunkLayer[];
  private readonly isCovered: (xTiles: number, yTiles: number) => boolean;
  private readonly webgl: boolean;
  private readonly maskImage: Phaser.GameObjects.Image | null;
  private readonly mask: Phaser.Display.Masks.BitmapMask | null;
  private readonly touched = new Set<WallTopChunkLayer>();
  private readonly silhouettes: SilhouetteSet[] = [];
  private strength = 0;
  private visibleSilhouettes = 0;

  constructor(scene: Phaser.Scene, layers: readonly WallTopChunkLayer[], isCovered: (xTiles: number, yTiles: number) => boolean, webgl: boolean) {
    this.scene = scene;
    this.layers = layers;
    this.isCovered = isCovered;
    this.webgl = webgl;
    if (webgl) {
      ensureHoleTexture(scene);
      this.maskImage = scene.make.image({ x: 0, y: 0, key: HOLE_TEXTURE_KEY }, false).setAlpha(0);
      this.mask = new Phaser.Display.Masks.BitmapMask(scene, this.maskImage);
      this.mask.invertAlpha = true;
    } else {
      this.maskImage = null;
      this.mask = null;
    }
  }

  get stats(): WallTopFadeStats {
    return {
      strength: Math.round(this.strength * 1000) / 1000,
      maskedChunks: this.touched.size,
      silhouettes: this.visibleSilhouettes,
      mode: this.webgl ? 'mask' : 'chunkAlpha',
    };
  }

  /** 每个渲染帧调用一次（PRE_RENDER）：deltaMs 用真实时间；player 是玩家脚点。 */
  update(deltaMs: number, player: { x: number; y: number } | null, sources: readonly SilhouetteSource[]): void {
    const covered = player ? footCovered(this.isCovered, player.x, player.y - 1, TILE_SIZE) : false;
    this.strength = stepFade(this.strength, covered ? 1 : 0, deltaMs);
    this.applyFade(player);
    this.updateSilhouettes(deltaMs, sources);
  }

  private applyFade(player: { x: number; y: number } | null): void {
    const active = this.strength > 0.001 && player !== null;
    const cx = player ? player.x : 0;
    const cy = player ? player.y - WALL_TOP_FADE.centerLiftPx : 0;
    const next = new Set<WallTopChunkLayer>();
    if (active) {
      // 椭圆与分块矩形相交：竖向按 verticalScale 缩放后当圆判（少挂遮罩＝少几次离屏绘制）。
      const vs = WALL_TOP_FADE.verticalScale;
      for (const layer of this.layers) {
        const r = layer.rect;
        if (circleTouchesRect(cx, cy / vs, WALL_TOP_FADE.outerRadiusPx, { x: r.x, y: r.y / vs, width: r.width, height: r.height / vs })) next.add(layer);
      }
    }
    for (const layer of this.touched) {
      if (next.has(layer)) continue;
      if (this.mask) layer.blitter.clearMask();
      else layer.blitter.setAlpha(layer.baseAlpha);
    }
    for (const layer of next) {
      if (this.mask) {
        if (!this.touched.has(layer)) layer.blitter.setMask(this.mask);
      } else {
        layer.blitter.setAlpha(layer.baseAlpha * canvasChunkAlpha(this.strength));
      }
    }
    this.touched.clear();
    for (const layer of next) this.touched.add(layer);
    if (this.maskImage) this.maskImage.setPosition(cx, cy).setScale(1, WALL_TOP_FADE.verticalScale).setAlpha(active ? this.strength : 0);
  }

  private createSet(): SilhouetteSet {
    const parts: Phaser.GameObjects.Image[] = [];
    const count = this.webgl ? 5 : 1;
    for (let index = 0; index < count; index += 1) {
      const image = this.scene.add.image(0, 0, HOLE_TEXTURE_KEY).setVisible(false).setDepth(WALL_OCCLUSION_OUTLINE_DEPTH);
      if (this.webgl) image.setTintFill(index < 4 ? OCCLUSION_OUTLINE.outlineColor : OCCLUSION_OUTLINE.fillColor);
      parts.push(image);
    }
    return { parts, source: null, level: 0 };
  }

  private updateSilhouettes(deltaMs: number, sources: readonly SilhouetteSource[]): void {
    const wanted: SilhouetteSource[] = [];
    for (const source of sources) {
      if (!source.active || !source.visible || source.alpha <= 0.05) continue;
      if (source.depth >= WALL_TOP_V2_DEPTH) continue;
      const bounds = source.getBounds();
      if (footCovered(this.isCovered, bounds.centerX, bounds.bottom - 2, TILE_SIZE, 0)) wanted.push(source);
    }
    // 已有剪影的来源保持同一组（渐隐/渐显连续）；新来源占空闲组。
    for (const set of this.silhouettes) {
      if (set.source && !wanted.includes(set.source) && set.level <= 0) set.source = null;
    }
    for (const source of wanted) {
      if (this.silhouettes.some((set) => set.source === source)) continue;
      let set = this.silhouettes.find((entry) => entry.source === null);
      if (!set) {
        set = this.createSet();
        this.silhouettes.push(set);
      }
      set.source = source;
      set.level = 0;
    }
    let shown = 0;
    for (const set of this.silhouettes) {
      const source = set.source;
      if (!source) {
        for (const part of set.parts) part.setVisible(false);
        continue;
      }
      const target = wanted.includes(source) && source.active ? 1 : 0;
      set.level = stepFade(set.level, target, deltaMs, OCCLUSION_OUTLINE.fadeMs, OCCLUSION_OUTLINE.fadeMs);
      if (set.level <= 0 || !source.active) {
        for (const part of set.parts) part.setVisible(false);
        if (!source.active) set.source = null;
        continue;
      }
      shown += 1;
      const offsets = this.webgl
        ? [[-OCCLUSION_OUTLINE.offsetPx, 0], [OCCLUSION_OUTLINE.offsetPx, 0], [0, -OCCLUSION_OUTLINE.offsetPx], [0, OCCLUSION_OUTLINE.offsetPx], [0, 0]]
        : [[0, 0]];
      set.parts.forEach((part, index) => {
        const [dx, dy] = offsets[index] ?? [0, 0];
        part
          .setTexture(source.texture.key, source.frame.name)
          .setOrigin(source.originX, source.originY)
          .setScale(source.scaleX, source.scaleY)
          .setFlip(source.flipX, source.flipY)
          .setRotation(source.rotation)
          .setPosition(source.x + (dx ?? 0), source.y + (dy ?? 0))
          .setVisible(true);
        const base = !this.webgl ? OCCLUSION_OUTLINE.canvasAlpha : index < 4 ? OCCLUSION_OUTLINE.outlineAlpha : OCCLUSION_OUTLINE.fillAlpha;
        part.setAlpha(base * set.level);
      });
    }
    this.visibleSilhouettes = shown;
  }

  destroy(): void {
    for (const layer of this.touched) {
      if (this.mask) layer.blitter.clearMask();
      else layer.blitter.setAlpha(layer.baseAlpha);
    }
    this.touched.clear();
    for (const set of this.silhouettes) for (const part of set.parts) part.destroy();
    this.silhouettes.length = 0;
    this.mask?.destroy();
    this.maskImage?.destroy();
  }
}
