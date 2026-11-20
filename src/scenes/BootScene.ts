import Phaser from 'phaser';
import { GAME_SCENE_KEY } from './GameScene';
import { UI_SCENE_KEY } from './UIScene';

export const BOOT_SCENE_KEY = 'BootScene';

/**
 * 桩：占位纹理与真实素材的加载管线在计划 step 3 落地，这里只负责场景串联。
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(BOOT_SCENE_KEY);
  }

  create(): void {
    this.scene.start(GAME_SCENE_KEY);
    this.scene.launch(UI_SCENE_KEY);
  }
}
