import Phaser from 'phaser';
import { createGameConfig } from './game/config';
import { isDebugEnabled } from './game/debug';
import { displayZoomFor } from './game/scaling';
import { installFullscreenHotkey } from './game/fullscreen';
import { installMobileViewportGuard } from './game/mobileViewport';
import { RunState } from './game/RunState';
import { BootScene } from './scenes/BootScene';
import { TitleScene } from './scenes/TitleScene';
import { GameScene } from './scenes/GameScene';
import { UIScene } from './scenes/UIScene';

export interface Bootstrap {
  game: Phaser.Game;
  runState: RunState;
}

/**
 * 切到后台时让 RAF 停摆，切回时由 RunState 吞掉这一大段离开时间：
 * 否则浏览器节流后的首个 delta 会被当成连续仿真时间，出现"后台挨打"。
 */
function installVisibilityGuard(game: Phaser.Game, runState: RunState): void {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      runState.markHidden();
      game.loop.sleep();
      return;
    }
    runState.markVisible();
    // Arcade 会把离开期间的时间整段积分；先重置 Phaser 时间基准，避免恢复首帧跳步。
    game.loop.resetDelta();
    game.loop.wake();
  });
}

/**
 * 视口变化只改 zoom，不切 scale mode；去抖避免拖动窗口时每帧重排。
 * 1.2：zoom 按 16:9 铺满（允许小数倍）；进出全屏立即重算一次，不等 resize 去抖。
 */
function installZoomGuard(game: Phaser.Game): void {
  let timer: number | undefined;
  const apply = (): void => {
    const zoom = displayZoomFor(window.innerWidth, window.innerHeight).zoom;
    if (Math.abs(game.scale.zoom - zoom) > 1e-9) game.scale.setZoom(zoom);
  };
  window.addEventListener('resize', () => {
    if (timer !== undefined) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = undefined;
      apply();
    }, 100);
  });
  game.scale.on(Phaser.Scale.Events.ENTER_FULLSCREEN, apply);
  game.scale.on(Phaser.Scale.Events.LEAVE_FULLSCREEN, apply);
}

/** 自动播放策略要求一次用户手势后才允许出声。 */
function installAudioUnlock(game: Phaser.Game): void {
  const unlock = () => {
    game.sound.unlock();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}

export function bootstrap(): Bootstrap {
  installMobileViewportGuard();
  const runState = new RunState();
  const game = new Phaser.Game(
    createGameConfig([
      BootScene,
      new TitleScene(runState),
      new GameScene(runState),
      new UIScene(runState),
    ]),
  );
  installVisibilityGuard(game, runState);
  installZoomGuard(game);
  installFullscreenHotkey(game);
  installAudioUnlock(game);
  // 验收钩子只读：仅 DEV 或 ?debug=1 暴露内部实例引用，不提供任何修改接口。
  if (isDebugEnabled()) {
    Object.defineProperties(window, {
      __GAME__: { value: game, writable: false, configurable: true },
      __RUN_STATE__: { value: runState, writable: false, configurable: true },
    });
  }
  return { game, runState };
}

bootstrap();
