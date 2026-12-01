import { describe, expect, it } from 'vitest';
import { ASSET_SOURCES, ASSET_FILES } from '../src/assets/AssetLoader';
import { planTexture, planTextures, type AssetSource } from '../src/assets/texturePlan';
import type { AssetEntry, SpriteSheetAssetEntry } from '../src/types/assets';

const PLAYER_SOURCE = ASSET_SOURCES.find((source) => source.group === 'player');
if (!PLAYER_SOURCE) throw new Error('缺少 player 素材组');
const TERRAIN_SOURCE = ASSET_SOURCES.find((source) => source.group === 'terrain');
if (!TERRAIN_SOURCE) throw new Error('缺少 terrain 素材组');

function entryOf(source: AssetSource, id: string): AssetEntry {
  const entry = source.entries.find((item) => item.id === id);
  if (!entry) throw new Error(`缺少素材：${id}`);
  return entry;
}

describe('texturePlan 帧规格', () => {
  it('player_idle 为 4 帧单行 sheet，帧宽 32', () => {
    const spec = planTexture('player', entryOf(PLAYER_SOURCE, 'player_idle'));
    expect(spec).not.toBeNull();
    expect(spec).toMatchObject({
      key: 'player_idle',
      kind: 'spritesheet',
      width: 128,
      height: 32,
      frameWidth: 32,
      frameHeight: 32,
      frameCount: 4,
      margin: 0,
      spacing: 0,
    });
    expect(spec?.frames.map((frame) => frame.x)).toEqual([0, 32, 64, 96]);
    expect(spec?.frames.map((frame) => frame.index)).toEqual([0, 1, 2, 3]);
  });

  it('player_run 24 帧排成一行', () => {
    const spec = planTexture('player', entryOf(PLAYER_SOURCE, 'player_run'));
    expect(spec).toMatchObject({ width: 768, height: 32, frameCount: 24 });
    expect(spec?.frames.at(-1)?.x).toBe(23 * 32);
  });

  it('单帧 image 按 frame_size 生成一张纹理', () => {
    const spec = planTexture('terrain', entryOf(TERRAIN_SOURCE, 'terrain_ice_overlay'));
    expect(spec).toMatchObject({
      key: 'terrain_ice_overlay',
      kind: 'image',
      width: 16,
      height: 16,
      frameCount: 1,
      frames: [{ index: 0, x: 0, y: 0, width: 16, height: 16 }],
    });
  });

  it('margin/spacing 计入总宽高和帧坐标', () => {
    const entry: SpriteSheetAssetEntry = {
      id: 'synthetic_padded',
      kind: 'spritesheet',
      path: 'assets/synthetic.png',
      frame_size: { width: 10, height: 8 },
      anchor: { x: 0.5, y: 0.5 },
      sheet: { frame_count: 3, margin_px: 2, spacing_px: 3 },
      animations: [],
      certainty: 'tbd',
      tbd_refs: [],
      notes: '测试用',
    };
    const spec = planTexture('player', entry);
    expect(spec).toMatchObject({ width: 40, height: 12 });
    expect(spec?.frames.map((frame) => frame.x)).toEqual([2, 15, 28]);
    expect(spec?.frames.map((frame) => frame.y)).toEqual([2, 2, 2]);
  });

  it('覆盖全部 image/spritesheet，跳过 audio/font，纹理键唯一', () => {
    const specs = planTextures(ASSET_SOURCES);
    const visualEntries = ASSET_SOURCES.flatMap((source) =>
      source.entries.filter((entry) => entry.kind === 'image' || entry.kind === 'spritesheet'),
    );
    expect(specs).toHaveLength(visualEntries.length);
    expect(new Set(specs.map((spec) => spec.key)).size).toBe(specs.length);
    expect(ASSET_FILES.some((file) => file.entries.some((entry) => entry.kind === 'font'))).toBe(
      false,
    );
  });

  it('asset_id 重复时直接报错', () => {
    expect(() => planTextures([PLAYER_SOURCE, PLAYER_SOURCE])).toThrow(/纹理键重复/);
  });
});
