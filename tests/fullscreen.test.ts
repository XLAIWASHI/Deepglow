import { describe, expect, it, vi } from 'vitest';
import {
  FULLSCREEN_KEY_CODE,
  installFullscreenHotkey,
  isFullscreenToggleKey,
  toggleFullscreen,
} from '../src/game/fullscreen';

describe('全屏快捷键（1.2）', () => {
  it('只认物理 F 键，忽略自动重复和修饰键', () => {
    expect(FULLSCREEN_KEY_CODE).toBe('KeyF');
    expect(isFullscreenToggleKey({ code: 'KeyF', key: 'f' })).toBe(true);
    expect(isFullscreenToggleKey({ code: 'KeyF', key: 'F' })).toBe(true);
    // 中文输入法下 key 可能是 Process，按 code 判定仍然生效。
    expect(isFullscreenToggleKey({ code: 'KeyF', key: 'Process' })).toBe(true);
    expect(isFullscreenToggleKey({ code: 'KeyF', key: 'f', repeat: true })).toBe(false);
    expect(isFullscreenToggleKey({ code: 'KeyF', key: 'f', ctrlKey: true })).toBe(false);
    expect(isFullscreenToggleKey({ code: 'KeyF', key: 'f', altKey: true })).toBe(false);
    expect(isFullscreenToggleKey({ code: 'KeyF', key: 'f', metaKey: true })).toBe(false);
    expect(isFullscreenToggleKey({ code: 'KeyE', key: 'e' })).toBe(false);
    expect(isFullscreenToggleKey({ code: 'KeyD', key: 'f' })).toBe(false);
    expect(isFullscreenToggleKey({ key: 'f' })).toBe(true);
  });

  it('切换：非全屏→start，全屏→stop', () => {
    const scale = { isFullscreen: false, startFullscreen: vi.fn(), stopFullscreen: vi.fn() };
    toggleFullscreen(scale);
    expect(scale.startFullscreen).toHaveBeenCalledTimes(1);
    expect(scale.stopFullscreen).not.toHaveBeenCalled();
    scale.isFullscreen = true;
    toggleFullscreen(scale);
    expect(scale.stopFullscreen).toHaveBeenCalledTimes(1);
  });

  it('window 监听在原生 keydown 里直接请求全屏，卸载后不再响应', () => {
    const listeners = new Map<string, (event: unknown) => void>();
    const target = {
      addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
    } as unknown as Window;
    const scale = { isFullscreen: false, startFullscreen: vi.fn(), stopFullscreen: vi.fn() };
    const game = { scale } as unknown as Parameters<typeof installFullscreenHotkey>[0];
    const uninstall = installFullscreenHotkey(game, target);
    const preventDefault = vi.fn();
    listeners.get('keydown')?.({ code: 'KeyF', key: 'f', preventDefault });
    expect(scale.startFullscreen).toHaveBeenCalledTimes(1);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    listeners.get('keydown')?.({ code: 'KeyW', key: 'w', preventDefault });
    expect(scale.startFullscreen).toHaveBeenCalledTimes(1);
    uninstall();
    expect(listeners.has('keydown')).toBe(false);
  });
});
