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
    scale: {
      mode: Phaser.Scale.NONE,
      zoom,
      autoCenter: Phaser.Scale.CENTER_BOTH,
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
