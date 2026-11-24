import { describe, expect, it } from 'vitest';
import manifest from '../src/assets/publicAssets.generated.json';
import { planRealAssetLoads } from '../src/assets/AssetLoader';
import { buildPublicAssetsManifest, collectPublicAssets } from '../scripts/export-asset-manifest';

describe('publicAssets.generated.json', () => {
  it('与 public/assets 磁盘实际文件完全一致', () => {
    expect(manifest).toEqual(buildPublicAssetsManifest());
  });

  it('路径相对 public、按字典序、无 .gitkeep、无重复', () => {
    const files = collectPublicAssets();
    expect(files).toEqual([...files].sort());
    expect(new Set(files).size).toBe(files.length);
    expect(files.every((file) => file.startsWith('assets/'))).toBe(true);
    expect(files.some((file) => file.endsWith('.gitkeep'))).toBe(false);
  });

  it('重复扫描结果稳定（无时间戳）', () => {
    expect(collectPublicAssets()).toEqual(collectPublicAssets());
  });
});

describe('planRealAssetLoads', () => {
  it('manifest 为空时不规划任何请求', () => {
    expect(planRealAssetLoads([])).toEqual([]);
  });

  it('只规划 assets JSON 引用且 manifest 存在的文件', () => {
    const plans = planRealAssetLoads([
      '/assets/items/world/fire_bottle_world.png',
      'assets/not-referenced.png',
    ]);
    expect(plans).toEqual([
      {
        key: 'fire_bottle_world',
        path: 'assets/items/world/fire_bottle_world.png',
        kind: 'image',
        frameWidth: 16,
        frameHeight: 16,
        frameCount: 1,
        margin: 0,
        spacing: 0,
      },
    ]);
  });

  it('spritesheet 规划带上帧尺寸与 margin/spacing', () => {
    const plans = planRealAssetLoads(['assets/characters/player/player_idle.png']);
    expect(plans).toEqual([
      {
        key: 'player_idle',
        path: 'assets/characters/player/player_idle.png',
        kind: 'spritesheet',
        frameWidth: 32,
        frameHeight: 32,
        frameCount: 4,
        margin: 0,
        spacing: 0,
      },
    ]);
  });
});
