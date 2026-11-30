import Phaser from 'phaser';
import { displayZoomFor, LOGICAL_HEIGHT, LOGICAL_WIDTH } from './scaling';

export const BACKGROUND_COLOR = 0x0a0d12;

export function createGameConfig(
  scenes: Phaser.Types.Scenes.SceneType[],
  viewportWidth = typeof window === 'undefined' ? LOGICAL_WIDTH : window.innerWidth,
  viewportHeight = typeof window === 'undefined' ? LOGICAL_HEIGHT : window.innerHeight,
): Phaser.Types.Core.GameConfig {
  const { zoom } = displayZoomFor(viewportWidth, viewportHeight);
  return {
    type: Phaser.AUTO,
    parent: 'app',
    width: LOGICAL_WIDTH,
    height: LOGICAL_HEIGHT,
    backgroundColor: BACKGROUND_COLOR,
    pixelArt: true,
    render: { antialias: false, roundPixels: true },
    disableContextMenu: true,
    // 移动端需要同时按住摇杆＋在右半屏瞄准，默认 1 个触点不够。
    input: { activePointers: 3 },
    scale: {
      mode: Phaser.Scale.NONE,
      zoom,
      // 居中只由 index.html 的 #app flex 负责；再开 autoCenter 会叠加 margin，画布偏右下（1.2 修复）。
      autoCenter: Phaser.Scale.NO_CENTER,
      // 1.2：全屏的是 #app 本身（flex 居中、黑底保持不变），见 src/game/fullscreen.ts。
      fullscreenTarget: 'app',
    },
    physics: {
      default: 'arcade',
      arcade: {
        gravity: { x: 0, y: 0 },
        debug: false,
      },
    },
    scene: scenes,
  };
}
