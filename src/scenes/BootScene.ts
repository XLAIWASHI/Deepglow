import Phaser from 'phaser';
import {
  installPlaceholderAssets,
  preloadRealAssets,
  type RealAssetPreloadResult,
} from '../assets/AssetLoader';
import { TITLE_SCENE_KEY } from './TitleScene';

export const BOOT_SCENE_KEY = 'BootScene';

export class BootScene extends Phaser.Scene {
  private preloadResult: RealAssetPreloadResult = { plans: [], requestedKeys: [] };
  private readonly failedRealKeys = new Set<string>();

  constructor() {
    super(BOOT_SCENE_KEY);
  }

  preload(): void {
    this.failedRealKeys.clear();
    this.preloadResult = preloadRealAssets(this);
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, this.handleLoadError, this);
  }

  private handleLoadError(file: Phaser.Loader.File): void {
    this.failedRealKeys.add(file.key);
  }

  create(): void {
    this.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, this.handleLoadError, this);
    // 解码失败不会触发 loaderror，只会在纹理缓存里缺失；两种失败都按缺失计。
    const failedKeys = new Set(this.failedRealKeys);
    for (const key of this.preloadResult.requestedKeys) {
      if (!this.textures.exists(key)) failedKeys.add(key);
    }
    const result = installPlaceholderAssets(this, {
      realKeys: this.preloadResult.requestedKeys,
      failedKeys: [...failedKeys],
    });
    this.registry.set('assets.status', {
      planned: result.plannedTextures,
      real: result.realTextures,
      generated: result.generatedTextures,
      derived: result.derivedTextures,
      failed: result.failedTextures,
    });
    this.registry.set('placeholder.plannedTextures', result.plannedTextures);
    this.registry.set('placeholder.generatedTextures', result.generatedTextures);
    this.registry.set('placeholder.derivedTextures', result.derivedTextures);
    this.registry.set('placeholder.plannedAnimations', result.plannedAnimations);
    this.registry.set('placeholder.registeredAnimations', result.registeredAnimations);
    this.scene.start(TITLE_SCENE_KEY);
  }
}
