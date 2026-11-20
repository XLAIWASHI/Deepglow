import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, TILE_SIZE } from '../game/scaling';
import { SCHEMA_VERSION } from '../types/common';

export const UI_SCENE_KEY = 'UIScene';

/**
 * 桩：HUD 本轮由 Graphics/Text 程序绘制，不读 assets/ui.json。
 * 只显示工程状态，方便肉眼确认画布尺寸、缩放与配置版本。
 */
export class UIScene extends Phaser.Scene {
  constructor() {
    super(UI_SCENE_KEY);
  }

  create(): void {
    const status = [
      `${LOGICAL_WIDTH}x${LOGICAL_HEIGHT} / ${TILE_SIZE}px 网格`,
      `schema_version ${SCHEMA_VERSION}`,
    ].join('  ');

    this.add
      .text(LOGICAL_WIDTH - 8, 8, status, {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#8aa0bb',
      })
      .setOrigin(1, 0);
  }
}
