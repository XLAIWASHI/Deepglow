import Phaser from 'phaser';
import { BACKGROUND_COLOR } from '../game/config';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../game/scaling';

export const GAME_SCENE_KEY = 'GameScene';

/**
 * 桩：可跑的洞穴测试场景（占位纹理、8 向移动、脚位相机、网格查询）在计划 step 3 落地。
 * 现在只验证 Phaser 初始化、整数缩放与画布尺寸在浏览器里真的能跑起来。
 */
export class GameScene extends Phaser.Scene {
  constructor() {
    super(GAME_SCENE_KEY);
  }

  create(): void {
    this.cameras.main.setBounds(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    this.cameras.main.setBackgroundColor(BACKGROUND_COLOR);
    this.add
      .text(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, '洞穴场景待生成', {
        fontFamily: 'monospace',
        fontSize: '24px',
        color: '#c8d4e3',
      })
      .setOrigin(0.5);
  }
}
