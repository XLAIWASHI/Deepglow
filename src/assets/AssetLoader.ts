import type Phaser from 'phaser';
import bossesAssets from '../data/assets/bosses.json';
import effectsAssets from '../data/assets/effects.json';
import enemiesAssets from '../data/assets/enemies.json';
import fontsAssets from '../data/assets/fonts.json';
import itemsAssets from '../data/assets/items.json';
import objectsAssets from '../data/assets/objects.json';
import playerAssets from '../data/assets/player.json';
import terrainAssets from '../data/assets/terrain.json';
import audioAssets from '../data/assets/audio.json';
import type { AssetFile, AssetsFileName } from '../types/assets';
import { collectAnimationPlans, registerAnimations } from './animations';
import { generatePlaceholderTextures } from './placeholder';
import { planTextures, type AssetSource } from './texturePlan';

interface AssetFileSource {
  group: AssetsFileName;
  file: AssetFile;
}

function assetFile(raw: unknown): AssetFile {
  return raw as AssetFile;
}

/** 运行时素材清单；JSON 形状由 validate:data 守护，这里不再复制校验规则。 */
const ASSET_FILE_SOURCES: readonly AssetFileSource[] = [
  { group: 'player', file: assetFile(playerAssets) },
  { group: 'enemies', file: assetFile(enemiesAssets) },
  { group: 'bosses', file: assetFile(bossesAssets) },
  { group: 'items', file: assetFile(itemsAssets) },
  { group: 'objects', file: assetFile(objectsAssets) },
  { group: 'terrain', file: assetFile(terrainAssets) },
  { group: 'effects', file: assetFile(effectsAssets) },
  { group: 'audio', file: assetFile(audioAssets) },
  { group: 'fonts', file: assetFile(fontsAssets) },
];

export const ASSET_FILES: readonly AssetFile[] = ASSET_FILE_SOURCES.map(({ file }) => file);

export const ASSET_SOURCES: readonly AssetSource[] = ASSET_FILE_SOURCES.map(
  ({ group, file }) => ({ group, entries: file.entries }),
);

export interface PlaceholderInstallResult {
  plannedTextures: number;
  generatedTextures: number;
  plannedAnimations: number;
  registeredAnimations: number;
}

/** BootScene 的唯一素材入口：内存占位纹理 + 动画注册，不发起素材请求。 */
export function installPlaceholderAssets(scene: Phaser.Scene): PlaceholderInstallResult {
  const texturePlans = planTextures(ASSET_SOURCES);
  const animationPlans = collectAnimationPlans(ASSET_SOURCES);
  return {
    plannedTextures: texturePlans.length,
    generatedTextures: generatePlaceholderTextures(scene, texturePlans),
    plannedAnimations: animationPlans.length,
    registeredAnimations: registerAnimations(scene, animationPlans),
  };
}
