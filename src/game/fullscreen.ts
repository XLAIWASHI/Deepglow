/**
 * 1.2（用户 11-27 19:42）：网页内铺满之外，提供真正的浏览器全屏。
 * 浏览器只允许在用户手势（按键/点击）的原生事件里请求全屏，所以 F 键用 window 原生 keydown 监听，
 * 菜单按钮走 Phaser 的 pointerdown（3.60+ 输入事件在原生回调内同步处理）。
 * 全屏目标是 #app（见 config.ts 的 fullscreenTarget），保持 flex 居中与黑底。
 * 本模块只 import 类型，纯判定函数可在 node 测试。
 */
import type Phaser from 'phaser';

/** 全屏快捷键（工程值）：F 在游戏里未被占用（移动 WASD、E 交互、Q/R/C/H/Tab/Esc/1-6 另有用途）。 */
export const FULLSCREEN_KEY_CODE = 'KeyF';
export const FULLSCREEN_KEY_LABEL = 'F';

export interface FullscreenKeyEventLike {
  readonly code?: string;
  readonly key?: string;
  readonly repeat?: boolean;
  readonly ctrlKey?: boolean;
  readonly altKey?: boolean;
  readonly metaKey?: boolean;
}

/** 只认不带修饰键、非自动重复的 F（按物理键位，输入法/大小写不影响）。 */
export function isFullscreenToggleKey(event: FullscreenKeyEventLike): boolean {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return false;
  if (event.code !== undefined && event.code !== '') return event.code === FULLSCREEN_KEY_CODE;
  return event.key === 'f' || event.key === 'F';
}

type ScaleLike = Pick<Phaser.Scale.ScaleManager, 'isFullscreen' | 'startFullscreen' | 'stopFullscreen'>;

/** 切换全屏；不支持全屏的环境由 Phaser 发 FULLSCREEN_UNSUPPORTED，不抛错。 */
export function toggleFullscreen(scale: ScaleLike): void {
  if (scale.isFullscreen) scale.stopFullscreen();
  else scale.startFullscreen();
}

/** 在 window 上装 F 键监听；返回卸载函数。 */
export function installFullscreenHotkey(game: Phaser.Game, target: Window = window): () => void {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!isFullscreenToggleKey(event)) return;
    event.preventDefault();
    toggleFullscreen(game.scale);
  };
  target.addEventListener('keydown', onKeyDown);
  return () => target.removeEventListener('keydown', onKeyDown);
}
