import Phaser from 'phaser';
import { installPlaceholderAssets } from '../assets/AssetLoader';
import { GAME_SCENE_KEY } from './GameScene';
import { UI_SCENE_KEY } from './UIScene';

export const BOOT_SCENE_KEY = 'BootScene';

/** 真实素材尚未交付：Boot 阶段只在内存里生成占位纹理与动画，不发素材请求。 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(BOOT_SCENE_KEY);
  }

  create(): void {
    const result = installPlaceholderAssets(this);
    this.registry.set('placeholder.plannedTextures', result.plannedTextures);
    this.registry.set('placeholder.generatedTextures', result.generatedTextures);
    this.registry.set('placeholder.plannedAnimations', result.plannedAnimations);
    this.registry.set('placeholder.registeredAnimations', result.registeredAnimations);
    this.scene.start(GAME_SCENE_KEY);
    this.scene.launch(UI_SCENE_KEY);
  }
}
