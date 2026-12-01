import type Phaser from 'phaser';
import backgroundsAssets from '../data/assets/backgrounds.json';
import bossesAssets from '../data/assets/bosses.json';
import effectsAssets from '../data/assets/effects.json';
import effectsV2Assets from './effectsV2.assets.json';
import enemiesAssets from '../data/assets/enemies.json';
import fontsAssets from '../data/assets/fonts.json';
import itemsAssets from '../data/assets/items.json';
import objectsAssets from '../data/assets/objects.json';
import playerAssets from '../data/assets/player.json';
import terrainAssets from '../data/assets/terrain.json';
import audioAssets from '../data/assets/audio.json';
import uiAssets from '../data/assets/ui.json';
import peachFormAssets from './peachForm.assets.json';
import terrainV2Assets from './terrainV2.assets.json';
import type { AssetFile, AssetsFileName } from '../types/assets';
import { collectAnimationPlans, registerAnimations } from './animations';
import { assetUrl } from './assetUrl';
import publicAssetsRaw from './publicAssets.generated.json';
import { installPeachSlimeRecolor } from './peachSlimeRecolor';
import { generatePlaceholderTextures } from './placeholder';
import { planTextures, type AssetSource } from './texturePlan';

interface AssetFileSource {
  group: AssetsFileName;
  file: AssetFile;
}

function assetFile(raw: unknown): AssetFile {
  return raw as AssetFile;
}

/** 运行时素材清单；JSON 形状由 validate:data 与 manifest 一致性测试守护。 */
const ASSET_FILE_SOURCES: readonly AssetFileSource[] = [
  { group: 'player', file: assetFile(playerAssets) },
  { group: 'enemies', file: assetFile(enemiesAssets) },
  { group: 'bosses', file: assetFile(bossesAssets) },
  { group: 'items', file: assetFile(itemsAssets) },
  { group: 'objects', file: assetFile(objectsAssets) },
  { group: 'terrain', file: assetFile(terrainAssets) },
  { group: 'effects', file: assetFile(effectsAssets) },
  { group: 'effects', file: assetFile(effectsV2Assets) },
  { group: 'audio', file: assetFile(audioAssets) },
  { group: 'audio', file: assetFile(peachFormAssets) },
  { group: 'fonts', file: assetFile(fontsAssets) },
  { group: 'backgrounds', file: assetFile(backgroundsAssets) },
  { group: 'ui', file: assetFile(uiAssets) },
];

export const ASSET_FILES: readonly AssetFile[] = ASSET_FILE_SOURCES.map(({ file }) => file);

export const ASSET_SOURCES: readonly AssetSource[] = ASSET_FILE_SOURCES.map(
  ({ group, file }) => ({ group, entries: file.entries }),
);

/**
 * 1.2 第 6 步：瓦片 v2（用户 2026-11-27 21:31 批准的原创程序绘制素材）。登记在 src/assets/terrainV2.assets.json，
 * 不进 src/data（那是 data:build 的生成物）；只做真实加载、不生成占位——缺失或加载失败时 GameScene 回退 1.1 地形并如实写 registry。
 */
export const TERRAIN_V2_ASSET_FILE: AssetFile = assetFile(terrainV2Assets);
export const TERRAIN_V2_ASSET_SOURCES: readonly AssetSource[] = [
  { group: 'terrain', entries: TERRAIN_V2_ASSET_FILE.entries },
];

export interface PublicAssetsManifest {
  schema_version: number;
  files: string[];
}

/** 由 npm run assets:manifest 生成；test / typecheck 使用已提交版本。 */
export const PUBLIC_ASSET_MANIFEST = publicAssetsRaw as PublicAssetsManifest;

export interface RealAssetLoadPlan {
  key: string;
  path: string;
  kind: 'image' | 'spritesheet';
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  margin: number;
  spacing: number;
}

function normalizedAssetPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\/+/, '');
}

/**
 * 只规划 assets JSON 引用且真实存在于 manifest 的视觉素材。
 * asset_id 是纹理键；path 只用来拼 URL，二者不混用。
 */
export function planRealAssetLoads(
  manifestFiles: readonly string[],
  sources: readonly AssetSource[] = ASSET_SOURCES,
): RealAssetLoadPlan[] {
  const available = new Set(manifestFiles.map(normalizedAssetPath));
  const plans: RealAssetLoadPlan[] = [];
  for (const source of sources) {
    for (const entry of source.entries) {
      if (entry.kind !== 'image' && entry.kind !== 'spritesheet') continue;
      if (!available.has(normalizedAssetPath(entry.path))) continue;
      if (entry.kind === 'image') {
        plans.push({
          key: entry.id,
          path: entry.path,
          kind: 'image',
          frameWidth: entry.frame_size.width,
          frameHeight: entry.frame_size.height,
          frameCount: 1,
          margin: 0,
          spacing: 0,
        });
        continue;
      }
      plans.push({
        key: entry.id,
        path: entry.path,
        kind: 'spritesheet',
        frameWidth: entry.frame_size.width,
        frameHeight: entry.frame_size.height,
        frameCount: entry.sheet.frame_count,
        margin: entry.sheet.margin_px,
        spacing: entry.sheet.spacing_px,
      });
    }
  }
  return plans;
}

export interface RealAudioLoadPlan {
  key: string;
  path: string;
}

/**
 * 只规划 assets JSON 引用且真实存在于 manifest 的音频。
 * audio 条目可能登记多个格式路径；一个 asset_id 只加载第一个真实存在的格式。
 */
export function planRealAudioLoads(
  manifestFiles: readonly string[],
  sources: readonly AssetSource[] = ASSET_SOURCES,
): RealAudioLoadPlan[] {
  const available = new Set(manifestFiles.map(normalizedAssetPath));
  const plans: RealAudioLoadPlan[] = [];
  for (const source of sources) {
    for (const entry of source.entries) {
      if (entry.kind !== 'audio') continue;
      const path = entry.paths.find((candidate) => available.has(normalizedAssetPath(candidate)));
      if (path) plans.push({ key: entry.id, path });
    }
  }
  return plans;
}

export interface RealAssetPreloadResult {
  plans: readonly RealAssetLoadPlan[];
  /** 仅视觉键；BootScene 用纹理缓存检查这些键，音频不能混入。 */
  requestedKeys: readonly string[];
  /** 可选以兼容只构造视觉预加载结果的调用方。 */
  audioPlans?: readonly RealAudioLoadPlan[];
  audioKeys?: readonly string[];
}

/** BootScene.preload 调用：只把 manifest 中真实存在的视觉素材与 WAV 加入 Loader。 */
export function preloadRealAssets(scene: Phaser.Scene): RealAssetPreloadResult {
  const plans = [
    ...planRealAssetLoads(PUBLIC_ASSET_MANIFEST.files),
    ...planRealAssetLoads(PUBLIC_ASSET_MANIFEST.files, TERRAIN_V2_ASSET_SOURCES),
  ];
  for (const plan of plans) {
    const url = assetUrl(plan.path);
    if (plan.kind === 'image') {
      scene.load.image(plan.key, url);
    } else {
      scene.load.spritesheet(plan.key, url, {
        frameWidth: plan.frameWidth,
        frameHeight: plan.frameHeight,
        margin: plan.margin,
        spacing: plan.spacing,
        endFrame: plan.frameCount - 1,
      });
    }
  }

  const audioPlans = planRealAudioLoads(PUBLIC_ASSET_MANIFEST.files);
  for (const plan of audioPlans) {
    scene.load.audio(plan.key, assetUrl(plan.path));
  }
  return {
    plans,
    requestedKeys: plans.map((plan) => plan.key),
    audioPlans,
    audioKeys: audioPlans.map((plan) => plan.key),
  };
}

export interface AssetInstallOptions {
  realKeys?: readonly string[];
  failedKeys?: readonly string[];
}

export interface AssetInstallResult {
  plannedTextures: number;
  realTextures: number;
  generatedTextures: number;
  /** 由真实素材在内存派生的纹理数（当前只有桃粉史莱姆）。 */
  derivedTextures: number;
  failedTextures: number;
  plannedAnimations: number;
  registeredAnimations: number;
}

/**
 * BootScene.create 调用：先清理加载失败的纹理，再只给缺失键生成占位，
 * 最后统一注册动画。真实纹理不会被占位覆盖。
 */
export function installPlaceholderAssets(
  scene: Phaser.Scene,
  options: AssetInstallOptions = {},
): AssetInstallResult {
  const failedKeys = new Set(options.failedKeys ?? []);
  for (const key of failedKeys) {
    if (scene.textures.exists(key)) scene.textures.remove(key);
  }

  const realKeys = new Set(options.realKeys ?? []);
  const texturePlans = planTextures(ASSET_SOURCES);
  const realTextures = texturePlans.filter(
    (spec) => realKeys.has(spec.key) && scene.textures.exists(spec.key),
  ).length;
  const animationPlans = collectAnimationPlans(ASSET_SOURCES);
  const generatedTextures = generatePlaceholderTextures(scene, texturePlans);
  // 派生纹理必须在注册动画前替换占位，避免动画帧引用旧纹理。
  const derivedTextures = installPeachSlimeRecolor(scene, realKeys) ? 1 : 0;
  return {
    plannedTextures: texturePlans.length,
    realTextures,
    generatedTextures,
    derivedTextures,
    failedTextures: failedKeys.size,
    plannedAnimations: animationPlans.length,
    registeredAnimations: registerAnimations(scene, animationPlans),
  };
}
