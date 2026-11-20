import type { AssetEntry, AssetsFileName } from '../types/assets';

/** 一组素材文件；分组只用于占位配色，纹理键始终取 asset_id。 */
export interface AssetSource {
  group: AssetsFileName;
  entries: readonly AssetEntry[];
}

export interface FrameRect {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 占位纹理的帧规格。多帧 sheet 一律按单行从左到右排布：
 * 素材 JSON 没有行数信息，单行是当前唯一可确定的布局（D13）。
 */
export interface PlaceholderTextureSpec {
  key: string;
  group: AssetsFileName;
  kind: 'image' | 'spritesheet';
  width: number;
  height: number;
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  margin: number;
  spacing: number;
  frames: readonly FrameRect[];
}

function positiveInt(value: number, label: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${label} 必须是正整数，实际为 ${value}`);
  }
  return value;
}

function nonNegativeInt(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} 必须是非负整数，实际为 ${value}`);
  }
  return value;
}

function frameRects(
  frameCount: number,
  frameWidth: number,
  frameHeight: number,
  margin: number,
  spacing: number,
): FrameRect[] {
  return Array.from({ length: frameCount }, (_, index) => ({
    index,
    x: margin + index * (frameWidth + spacing),
    y: margin,
    width: frameWidth,
    height: frameHeight,
  }));
}

export function planTexture(
  group: AssetsFileName,
  entry: AssetEntry,
): PlaceholderTextureSpec | null {
  if (entry.kind === 'audio' || entry.kind === 'font') return null;

  const frameWidth = positiveInt(entry.frame_size.width, `${entry.id}.frame_size.width`);
  const frameHeight = positiveInt(entry.frame_size.height, `${entry.id}.frame_size.height`);

  if (entry.kind === 'image') {
    return {
      key: entry.id,
      group,
      kind: 'image',
      width: frameWidth,
      height: frameHeight,
      frameWidth,
      frameHeight,
      frameCount: 1,
      margin: 0,
      spacing: 0,
      frames: frameRects(1, frameWidth, frameHeight, 0, 0),
    };
  }

  const frameCount = positiveInt(entry.sheet.frame_count, `${entry.id}.sheet.frame_count`);
  const margin = nonNegativeInt(entry.sheet.margin_px, `${entry.id}.sheet.margin_px`);
  const spacing = nonNegativeInt(entry.sheet.spacing_px, `${entry.id}.sheet.spacing_px`);
  const width = margin * 2 + frameCount * frameWidth + (frameCount - 1) * spacing;
  const height = margin * 2 + frameHeight;

  return {
    key: entry.id,
    group,
    kind: 'spritesheet',
    width,
    height,
    frameWidth,
    frameHeight,
    frameCount,
    margin,
    spacing,
    frames: frameRects(frameCount, frameWidth, frameHeight, margin, spacing),
  };
}

export function planTextures(
  sources: readonly AssetSource[],
): PlaceholderTextureSpec[] {
  const specs: PlaceholderTextureSpec[] = [];
  const seen = new Set<string>();
  for (const source of sources) {
    for (const entry of source.entries) {
      const spec = planTexture(source.group, entry);
      if (!spec) continue;
      if (seen.has(spec.key)) {
        throw new Error(`纹理键重复：${spec.key}（asset_id 必须唯一）`);
      }
      seen.add(spec.key);
      specs.push(spec);
    }
  }
  return specs;
}
