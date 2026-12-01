/**
 * 1.2 UI「D 轻量版」的 Phaser 绘制层：把暗岩面板、晶簇、符文键帽画成运行时纹理（只生成一次、按尺寸缓存），
 * Canvas / WebGL 都能用（Graphics.generateTexture），不依赖 PostFX，不写任何 PNG 文件。
 * 纯数据（配色、轮廓、杂点、苔藓位置）在 src/game/ui/caveTheme.ts。
 */
import Phaser from 'phaser';
import {
  CAVE_COLORS,
  caveRandom,
  mossTufts,
  rockNoise,
  rockOutline,
  seedFromSize,
  type Point,
} from '../game/ui/caveTheme';

/** 纹理四周留白：外发光与苔藓会超出面板边界。放置时左上角减去它。 */
export const SKIN_PAD = 4;

export type RockVariant = 'panel' | 'shelf' | 'button' | 'buttonHover' | 'buttonPrimary' | 'chip' | 'danger';

export interface RockPanelOptions {
  readonly variant?: RockVariant;
  readonly moss?: boolean;
  readonly innerGlow?: boolean;
  readonly outerGlow?: boolean;
  readonly seed?: number;
}

interface VariantPalette {
  fill: number;
  fillAlpha: number;
  edge: number;
  dark: number;
  light: number;
  highlight: number;
  glow: number;
  innerAlpha: number;
}

function paletteOf(variant: RockVariant): VariantPalette {
  const base: VariantPalette = {
    fill: CAVE_COLORS.rock,
    fillAlpha: 0.94,
    edge: CAVE_COLORS.rockLight,
    dark: CAVE_COLORS.rockDeep,
    light: CAVE_COLORS.rockMid,
    highlight: CAVE_COLORS.rockHighlight,
    glow: CAVE_COLORS.glow,
    innerAlpha: 0.3,
  };
  switch (variant) {
    case 'shelf':
      return { ...base, fillAlpha: 0.86, innerAlpha: 0.22 };
    case 'button':
      return { ...base, fill: CAVE_COLORS.rockMid, fillAlpha: 1, innerAlpha: 0.18 };
    case 'buttonHover':
      return { ...base, fill: 0x22403f, fillAlpha: 1, innerAlpha: 0.6 };
    case 'buttonPrimary':
      return { ...base, fill: 0x1c3a38, fillAlpha: 1, innerAlpha: 0.45 };
    case 'chip':
      return { ...base, fill: CAVE_COLORS.rockDeep, fillAlpha: 0.82, innerAlpha: 0.16 };
    case 'danger':
      return { ...base, edge: 0x4b2a30, glow: CAVE_COLORS.danger, innerAlpha: 0.32 };
    default:
      return base;
  }
}

function shrink(points: readonly Point[], width: number, height: number, by: number): Point[] {
  const cx = width / 2;
  const cy = height / 2;
  return points.map((point) => ({
    x: point.x + (point.x < cx ? by : point.x > cx ? -by : 0),
    y: point.y + (point.y < cy ? by : point.y > cy ? -by : 0),
  }));
}

function offset(points: readonly Point[], dx: number, dy: number): Phaser.Types.Math.Vector2Like[] {
  return points.map((point) => ({ x: point.x + dx, y: point.y + dy }));
}

function chamferRect(x: number, y: number, w: number, h: number, c: number): Point[] {
  return [
    { x: x + c, y },
    { x: x + w - c, y },
    { x: x + w, y: y + c },
    { x: x + w, y: y + h - c },
    { x: x + w - c, y: y + h },
    { x: x + c, y: y + h },
    { x, y: y + h - c },
    { x, y: y + c },
  ];
}

/** 用「描边色整块填充 → 内缩 1px 再填底色」画 1px 边，避免 Canvas 描边抗锯齿发虚。 */
function fillRing(
  g: Phaser.GameObjects.Graphics,
  outer: readonly Point[],
  inner: readonly Point[],
  ringColor: number,
  ringAlpha: number,
  fillColor: number,
  fillAlpha: number,
): void {
  g.fillStyle(ringColor, ringAlpha);
  g.fillPoints(offset(outer, 0, 0), true);
  g.fillStyle(fillColor, fillAlpha);
  g.fillPoints(offset(inner, 0, 0), true);
}

/** 暗岩面板纹理键；同尺寸同参数只生成一次。 */
export function rockPanelTexture(scene: Phaser.Scene, width: number, height: number, options: RockPanelOptions = {}): string {
  const w = Math.max(8, Math.round(width));
  const h = Math.max(8, Math.round(height));
  const variant = options.variant ?? 'panel';
  const moss = options.moss === true;
  const innerGlow = options.innerGlow !== false;
  const outerGlow = options.outerGlow === true;
  const salt = options.seed ?? 0;
  const key = `cave_rock_${variant}_${w}x${h}_${moss ? 1 : 0}${innerGlow ? 1 : 0}${outerGlow ? 1 : 0}_${salt}`;
  if (scene.textures.exists(key)) return key;

  const palette = paletteOf(variant);
  const pad = SKIN_PAD;
  const seed = seedFromSize(w, h, salt + variant.length * 31);
  const outline = rockOutline(w, h, seed).map((point) => ({ x: point.x + pad, y: point.y + pad }));
  const inner = shrink(outline, w + pad * 2, h + pad * 2, 1);
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  if (outerGlow) {
    // 「像素化辉光」：3 级台阶，不是软糊光晕（D 套做法）。
    for (const [grow, alpha] of [[3, 0.1], [2, 0.18], [1, 0.3]] as const) {
      g.fillStyle(palette.glow, alpha);
      g.fillPoints(chamferRect(pad - grow, pad - grow, w + grow * 2, h + grow * 2, 4 + grow), true);
    }
  }
  fillRing(g, outline, inner, palette.edge, 1, palette.fill, palette.fillAlpha);

  const random = caveRandom(seed);
  for (const dot of rockNoise(w, h, seed)) {
    const x = dot.x + pad;
    const y = dot.y + pad;
    const nearCorner =
      (dot.x < 7 || dot.x > w - 8) && (dot.y < 7 || dot.y > h - 8);
    if (nearCorner) continue;
    if (dot.kind === 0) {
      g.fillStyle(palette.dark, 0.55);
      g.fillRect(x, y, 1, 1);
    } else if (dot.kind === 1) {
      g.fillStyle(palette.light, 0.7);
      g.fillRect(x, y, 1, 1);
    } else {
      g.fillStyle(palette.dark, 0.8);
      const length = 2 + Math.floor(random() * 3);
      for (let step = 0; step < length; step += 1) g.fillRect(x + step, y + Math.floor(step / 2), 1, 1);
    }
  }
  // 上沿高光、下沿压暗（岩块受顶光）。
  g.fillStyle(palette.highlight, 0.55);
  g.fillRect(pad + 5, pad + 1, w - 10, 1);
  g.fillStyle(CAVE_COLORS.rockShadow, 0.7);
  g.fillRect(pad + 5, pad + h - 2, w - 10, 1);
  if (innerGlow && w > 14 && h > 14) {
    // 内缩 3px 的一圈 1px 发光线（D 套）：用四边细条画，不整块填充，免得盖住岩面杂点。
    g.fillStyle(palette.glow, palette.innerAlpha);
    g.fillRect(pad + 6, pad + 3, w - 12, 1);
    g.fillRect(pad + 6, pad + h - 4, w - 12, 1);
    g.fillRect(pad + 3, pad + 6, 1, h - 12);
    g.fillRect(pad + w - 4, pad + 6, 1, h - 12);
    // 切角处补 2 个像素，让发光线在角上连起来。
    for (const [cx, cy] of [
      [pad + 4, pad + 4], [pad + 5, pad + 3], [pad + 3, pad + 5],
      [pad + w - 5, pad + 4], [pad + w - 6, pad + 3], [pad + w - 4, pad + 5],
      [pad + 4, pad + h - 5], [pad + 5, pad + h - 4], [pad + 3, pad + h - 6],
      [pad + w - 5, pad + h - 5], [pad + w - 6, pad + h - 4], [pad + w - 4, pad + h - 6],
    ] as const) {
      g.fillRect(cx, cy, 1, 1);
    }
  }
  if (moss) {
    for (const tuft of mossTufts(w, seed)) {
      const x = pad + tuft.x;
      g.fillStyle(tuft.light ? CAVE_COLORS.mossLight : CAVE_COLORS.moss, 1);
      g.fillRect(x, pad + 1 - tuft.height, 1, tuft.height + 1);
      g.fillRect(x + 1, pad, 1, 1);
      if (tuft.height >= 2) g.fillRect(x - 1, pad + 1 - Math.floor(tuft.height / 2), 1, 1);
      if (tuft.mushroom) {
        g.fillStyle(CAVE_COLORS.glowCore, 0.95);
        g.fillRect(x - 1, pad - tuft.height - 1, 3, 1);
        g.fillStyle(CAVE_COLORS.glow, 0.35);
        g.fillRect(x - 2, pad - tuft.height - 2, 5, 3);
      }
    }
  }
  g.generateTexture(key, w + pad * 2, h + pad * 2);
  g.destroy();
  return key;
}

/** 放一块岩板：(x, y, w, h) 是面板本体，纹理留白自动扣除。 */
export function addRockPanel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  options: RockPanelOptions = {},
): Phaser.GameObjects.Image {
  const key = rockPanelTexture(scene, width, height, options);
  return scene.add.image(Math.round(x) - SKIN_PAD, Math.round(y) - SKIN_PAD, key).setOrigin(0);
}

export type CrystalTone = 'teal' | 'red';

/** 晶簇角饰（3 根晶柱＋台阶辉光）；锚点在底部中心，放在面板角上。 */
export function crystalTexture(scene: Phaser.Scene, tone: CrystalTone, scale: 1 | 2 = 1): string {
  const key = `cave_crystal_${tone}_${scale}`;
  if (scene.textures.exists(key)) return key;
  const body = tone === 'red' ? CAVE_COLORS.danger : CAVE_COLORS.crystal;
  const dark = tone === 'red' ? CAVE_COLORS.dangerDark : CAVE_COLORS.crystalDark;
  const light = tone === 'red' ? CAVE_COLORS.dangerLight : CAVE_COLORS.crystalHighlight;
  const s = scale;
  const w = 18 * s;
  const h = 18 * s;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  // 台阶辉光
  for (const [r, a] of [[8, 0.08], [6, 0.12], [4, 0.18]] as const) {
    g.fillStyle(body, a);
    g.fillRect(w / 2 - r * s, h - (r * 2 + 2) * s, r * 2 * s, (r * 2 + 2) * s);
  }
  const shard = (cx: number, height: number, half: number): void => {
    const base = h - 1 * s;
    const top = base - height * s;
    g.fillStyle(dark, 1);
    g.fillPoints([
      { x: cx * s, y: top },
      { x: (cx + half) * s, y: top + 2 * s },
      { x: (cx + half) * s, y: base },
      { x: (cx - half) * s, y: base },
      { x: (cx - half) * s, y: top + 2 * s },
    ], true);
    g.fillStyle(body, 1);
    g.fillPoints([
      { x: cx * s, y: top },
      { x: cx * s, y: base },
      { x: (cx - half) * s, y: base },
      { x: (cx - half) * s, y: top + 2 * s },
    ], true);
    g.fillStyle(light, 1);
    g.fillRect((cx - half) * s, top + 2 * s, s, Math.max(s, (height - 4) * s));
  };
  shard(5, 7, 2);
  shard(13, 8, 2);
  shard(9, 12, 2);
  g.generateTexture(key, w, h);
  g.destroy();
  return key;
}

export function addCrystal(
  scene: Phaser.Scene,
  x: number,
  y: number,
  tone: CrystalTone = 'teal',
  flipX = false,
  scale: 1 | 2 = 1,
): Phaser.GameObjects.Image {
  return scene.add
    .image(Math.round(x), Math.round(y), crystalTexture(scene, tone, scale))
    .setOrigin(0.5, 1)
    .setFlipX(flipX);
}

/** 圆形小地图的暗岩外环（4px 岩环＋内圈发光线＋上沿荧光苔）；锚点在中心，中间透明。 */
export function minimapFrameTexture(scene: Phaser.Scene, radius: number): string {
  const r = Math.round(radius);
  const key = `cave_minimap_frame_${r}`;
  if (scene.textures.exists(key)) return key;
  const size = (r + 8) * 2;
  const c = size / 2;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.lineStyle(1, CAVE_COLORS.glow, 0.14);
  g.strokeCircle(c, c, r + 6.5);
  g.lineStyle(4, CAVE_COLORS.rock, 1);
  g.strokeCircle(c, c, r + 2.5);
  g.lineStyle(1, CAVE_COLORS.rockLight, 1);
  g.strokeCircle(c, c, r + 4.5);
  g.lineStyle(1, CAVE_COLORS.rockShadow, 0.9);
  g.strokeCircle(c, c, r + 1.5);
  g.lineStyle(1, CAVE_COLORS.glow, 0.5);
  g.strokeCircle(c, c, r + 0.5);
  const random = caveRandom(r * 7919);
  // 岩环上的杂点
  for (let index = 0; index < 90; index += 1) {
    const angle = random() * Math.PI * 2;
    const distance = r + 1.5 + random() * 3;
    g.fillStyle(random() < 0.5 ? CAVE_COLORS.rockDeep : CAVE_COLORS.rockMid, 0.9);
    g.fillRect(Math.round(c + Math.cos(angle) * distance), Math.round(c + Math.sin(angle) * distance), 1, 1);
  }
  // 上沿（-160°～-20°）荧光苔
  for (let angle = -2.8; angle < -0.35; angle += 0.16 + random() * 0.14) {
    const x = Math.round(c + Math.cos(angle) * (r + 5));
    const y = Math.round(c + Math.sin(angle) * (r + 5));
    const height = 1 + Math.floor(random() * 3);
    g.fillStyle(random() < 0.35 ? CAVE_COLORS.mossLight : CAVE_COLORS.moss, 1);
    g.fillRect(x, y - height + 1, 1, height);
  }
  g.generateTexture(key, size, size);
  g.destroy();
  return key;
}

/** 发光符文键帽（E 提示、Q 切换等）。 */
export function keycapTexture(scene: Phaser.Scene, size = 14): string {
  const key = `cave_keycap_${size}`;
  if (scene.textures.exists(key)) return key;
  const pad = 2;
  const total = size + pad * 2;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(CAVE_COLORS.glow, 0.16);
  g.fillPoints(chamferRect(0, 0, total, total, 3), true);
  g.fillStyle(CAVE_COLORS.glow, 0.9);
  g.fillPoints(chamferRect(pad, pad, size, size, 2), true);
  g.fillStyle(CAVE_COLORS.rockDeep, 1);
  g.fillPoints(chamferRect(pad + 1, pad + 1, size - 2, size - 2, 2), true);
  g.fillStyle(CAVE_COLORS.glow, 0.25);
  g.fillRect(pad + 2, pad + size - 3, size - 4, 1);
  g.generateTexture(key, total, total);
  g.destroy();
  return key;
}

/**
 * 文字发光（标题、Boss/暂停/结算标题）：阴影模糊会被文字纹理边界裁成方框，
 * 所以四周补等量 padding。origin 为 0 的文字左上角会因此外移 blur，调用方自行减回。
 */
export function applyTextGlow(text: Phaser.GameObjects.Text, color: string, blur: number): Phaser.GameObjects.Text {
  const pad = Math.ceil(blur);
  return text.setPadding(pad, pad, pad, pad).setShadow(0, 0, color, blur, true, false);
}

/** 活动图形上的台阶发光矩形框（选中格、Boss 条、已锁定）；坐标为整数像素。 */
export function strokeGlowRect(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  color: number = CAVE_COLORS.glow,
  strength = 1,
): void {
  const steps: ReadonlyArray<readonly [number, number]> = [[3, 0.12], [2, 0.22], [1, 0.4], [0, 0.95]];
  for (const [grow, alpha] of steps) {
    g.lineStyle(1, color, Math.min(1, alpha * strength));
    g.strokeRect(x - grow + 0.5, y - grow + 0.5, width + grow * 2 - 1, height + grow * 2 - 1);
  }
}

/** 已锁定：4 枚晶片从对角指向目标框。 */
export function drawLockShards(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  color: number = CAVE_COLORS.crystal,
): void {
  const corners: ReadonlyArray<readonly [number, number, number, number]> = [
    [x, y, -1, -1],
    [x + width, y, 1, -1],
    [x, y + height, -1, 1],
    [x + width, y + height, 1, 1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    // 晶片从格子外侧对角指向格角（长约 10px，在 1080p 下约 20 物理像素，一眼可见）。
    const tip = { x: cx - sx * 1, y: cy - sy * 1 };
    const a = { x: cx + sx * 11, y: cy + sy * 4 };
    const b = { x: cx + sx * 4, y: cy + sy * 11 };
    const back = { x: cx + sx * 9, y: cy + sy * 9 };
    g.fillStyle(color, 0.25);
    g.fillTriangle(tip.x, tip.y, a.x + sx, a.y + sy, b.x + sx, b.y + sy);
    g.fillStyle(color, 1);
    g.fillTriangle(tip.x, tip.y, a.x, a.y, back.x, back.y);
    g.fillStyle(CAVE_COLORS.crystalDark, 1);
    g.fillTriangle(tip.x, tip.y, back.x, back.y, b.x, b.y);
  }
}

/** 进度/生命条：暗槽＋填充＋上沿亮线（像素风，非圆角）。 */
export function drawBar(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  ratio: number,
  fill: number,
  fillLight: number,
  back: number = CAVE_COLORS.rockDeep,
): void {
  const r = Math.max(0, Math.min(1, ratio));
  g.fillStyle(CAVE_COLORS.rockShadow, 0.9);
  g.fillRect(x - 1, y - 1, width + 2, height + 2);
  g.fillStyle(back, 1);
  g.fillRect(x, y, width, height);
  const filled = Math.round(width * r);
  if (filled > 0) {
    g.fillStyle(fill, 1);
    g.fillRect(x, y, filled, height);
    g.fillStyle(fillLight, 0.9);
    g.fillRect(x, y, filled, 1);
  }
  g.fillStyle(CAVE_COLORS.rockLight, 1);
  g.fillRect(x - 1, y - 1, width + 2, 1);
}
