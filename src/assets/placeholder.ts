import type Phaser from 'phaser';
import type { AssetsFileName } from '../types/assets';
import type { PlaceholderTextureSpec } from './texturePlan';

interface PlaceholderColors {
  fill: number;
  border: number;
}

const TERRAIN_COLORS: Readonly<Record<string, PlaceholderColors>> = {
  terrain_cave_ground: { fill: 0x8a7a66, border: 0xb3a38e },
  terrain_cave_wall: { fill: 0x3a3d42, border: 0x62676f },
  terrain_cave_deep_water: { fill: 0x16324f, border: 0x2e5d8a },
  terrain_cave_shallow_water: { fill: 0x2f7f96, border: 0x63b7c9 },
};

const GROUP_COLORS: Readonly<Record<AssetsFileName, PlaceholderColors>> = {
  player: { fill: 0xcdb892, border: 0xead9b6 },
  enemies: { fill: 0x8c4a4a, border: 0xc47777 },
  bosses: { fill: 0x6a4b8f, border: 0x9c7bc2 },
  items: { fill: 0x9b7a3a, border: 0xd0ab61 },
  objects: { fill: 0x527553, border: 0x83ad84 },
  terrain: { fill: 0x6b6560, border: 0x948c84 },
  effects: { fill: 0xa86330, border: 0xd3925e },
  audio: { fill: 0x444444, border: 0x777777 },
  fonts: { fill: 0x444444, border: 0x777777 },
  backgrounds: { fill: 0x2a2a3a, border: 0x4a4a5a },
  ui: { fill: 0x3a3a4a, border: 0x5a5a6a },
};

export function placeholderColorsFor(spec: PlaceholderTextureSpec): PlaceholderColors {
  return TERRAIN_COLORS[spec.key] ?? GROUP_COLORS[spec.group];
}

function cssColor(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
}

function drawImagePlaceholder(
  scene: Phaser.Scene,
  spec: PlaceholderTextureSpec,
  colors: PlaceholderColors,
): void {
  const graphics = scene.make.graphics({ x: 0, y: 0 }, false);
  graphics.fillStyle(colors.fill, 1);
  graphics.fillRect(0, 0, spec.width, spec.height);
  graphics.lineStyle(1, colors.border, 1);
  graphics.strokeRect(0.5, 0.5, spec.width - 1, spec.height - 1);
  graphics.generateTexture(spec.key, spec.width, spec.height);
  graphics.destroy();
}

function drawSheetPlaceholder(
  scene: Phaser.Scene,
  spec: PlaceholderTextureSpec,
  colors: PlaceholderColors,
): void {
  const texture = scene.textures.createCanvas(spec.key, spec.width, spec.height);
  if (!texture) throw new Error(`无法创建占位画布纹理：${spec.key}`);
  const context = texture.getContext();
  context.clearRect(0, 0, spec.width, spec.height);

  const fill = cssColor(colors.fill);
  const border = cssColor(colors.border);
  for (const frame of spec.frames) {
    context.fillStyle = fill;
    context.fillRect(frame.x, frame.y, frame.width, frame.height);
    context.strokeStyle = border;
    context.lineWidth = 1;
    context.strokeRect(frame.x + 0.5, frame.y + 0.5, frame.width - 1, frame.height - 1);

    if (frame.width >= 12 && frame.height >= 12) {
      context.fillStyle = '#f5f1e8';
      context.font = `${Math.max(8, Math.min(14, Math.floor(Math.min(frame.width, frame.height) / 2.5)))}px monospace`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(String(frame.index), frame.x + frame.width / 2, frame.y + frame.height / 2);
    }
  }
  texture.refresh();

  const sheet = scene.textures.addSpriteSheet(spec.key, texture, {
    frameWidth: spec.frameWidth,
    frameHeight: spec.frameHeight,
    margin: spec.margin,
    spacing: spec.spacing,
    endFrame: spec.frameCount - 1,
  });
  if (!sheet) throw new Error(`无法注册占位 spritesheet：${spec.key}`);
}

/** 全部纹理在内存里生成，不调用 Loader，不产生任何素材网络请求。 */
export function generatePlaceholderTextures(
  scene: Phaser.Scene,
  specs: readonly PlaceholderTextureSpec[],
): number {
  let generated = 0;
  for (const spec of specs) {
    if (scene.textures.exists(spec.key)) continue;
    const colors = placeholderColorsFor(spec);
    if (spec.kind === 'image') {
      drawImagePlaceholder(scene, spec, colors);
    } else {
      drawSheetPlaceholder(scene, spec, colors);
    }
    generated += 1;
  }
  return generated;
}
