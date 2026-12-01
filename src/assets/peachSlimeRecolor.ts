import type Phaser from 'phaser';

/**
 * 用户 2026-12-01 改定：桃金史莱姆使用绿色史莱姆动画帧的桃粉重着色版本，
 * 不伪造 PNG 素材文件。保留眼睛与暗色描边，只把彩色像素映射到桃粉色相。
 */

export const PEACH_SLIME_SOURCE_KEY = 'enemy_green_slime';
export const PEACH_SLIME_TARGET_KEY = 'enemy_peach_slime';

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/** 近灰/黑色素（描边、眼睛）保持原样；色差阈值经验值。 */
const GRAY_TOLERANCE = 28;

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h * 60, s, l };
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (hp < 1) [rn, gn, bn] = [c, x, 0];
  else if (hp < 2) [rn, gn, bn] = [x, c, 0];
  else if (hp < 3) [rn, gn, bn] = [0, c, x];
  else if (hp < 4) [rn, gn, bn] = [0, x, c];
  else if (hp < 5) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];
  const m = l - c / 2;
  return {
    r: Math.round((rn + m) * 255),
    g: Math.round((gn + m) * 255),
    b: Math.round((bn + m) * 255),
  };
}

/** 单像素重映射；纯函数，便于单元测试。 */
export function recolorPeachPixel(r: number, g: number, b: number): Rgb {
  if (Math.max(r, g, b) - Math.min(r, g, b) <= GRAY_TOLERANCE) return { r, g, b };
  const { s, l } = rgbToHsl(r, g, b);
  const hue = (326 + 20 * l) % 360;
  return hslToRgb(hue, Math.min(1, s * 0.9 + 0.04), Math.min(1, l * 1.03 + 0.02));
}

/**
 * 用真实绿色史莱姆贴图派生桃粉纹理，替换同帧布局的占位。
 * 必须在占位生成之后、registerAnimations 之前调用；真实桃金素材存在时让位。
 */
export function installPeachSlimeRecolor(
  scene: Phaser.Scene,
  realKeys: ReadonlySet<string>,
): boolean {
  if (realKeys.has(PEACH_SLIME_TARGET_KEY)) return false;
  if (!realKeys.has(PEACH_SLIME_SOURCE_KEY)) return false;
  if (!scene.textures.exists(PEACH_SLIME_SOURCE_KEY)) return false;
  if (!scene.textures.exists(PEACH_SLIME_TARGET_KEY)) return false;

  const sourceTexture = scene.textures.get(PEACH_SLIME_SOURCE_KEY);
  const sourceImage = sourceTexture.getSourceImage() as CanvasImageSource & {
    width: number;
    height: number;
  };
  const width = sourceImage.width;
  const height = sourceImage.height;
  if (!width || !height) return false;
  const frameWidth = sourceTexture.get(0).width;
  const frameHeight = sourceTexture.get(0).height;
  const endFrame = sourceTexture.getFrameNames().length - 1;

  scene.textures.remove(PEACH_SLIME_TARGET_KEY);
  const target = scene.textures.createCanvas(PEACH_SLIME_TARGET_KEY, width, height);
  if (!target) return false;
  const context = target.getContext();
  context.clearRect(0, 0, width, height);
  context.drawImage(sourceImage, 0, 0);
  const imageData = context.getImageData(0, 0, width, height);
  const pixels = imageData.data;
  for (let index = 0; index < pixels.length; index += 4) {
    const recolored = recolorPeachPixel(pixels[index] ?? 0, pixels[index + 1] ?? 0, pixels[index + 2] ?? 0);
    pixels[index] = recolored.r;
    pixels[index + 1] = recolored.g;
    pixels[index + 2] = recolored.b;
  }
  context.putImageData(imageData, 0, 0);
  target.refresh();
  const sheet = scene.textures.addSpriteSheet(PEACH_SLIME_TARGET_KEY, target, {
    frameWidth,
    frameHeight,
    margin: 0,
    spacing: 0,
    endFrame,
  });
  return Boolean(sheet);
}
