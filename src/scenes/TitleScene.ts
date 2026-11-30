import Phaser from 'phaser';
import type { RunState } from '../game/RunState';
import { AudioDirector } from '../systems/audio/AudioDirector';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../game/scaling';
import { FULLSCREEN_KEY_LABEL, toggleFullscreen } from '../game/fullscreen';
import { CAVE_COLORS, CAVE_TEXT, caveTextStyle } from '../game/ui/caveTheme';
import { addCrystal, addRockPanel, applyTextGlow, keycapTexture, rockPanelTexture, SKIN_PAD } from '../ui/caveSkin';
import { isTouchMode } from '../systems/input/mobileInput';
import { GAME_SCENE_KEY } from './GameScene';
import { UI_SCENE_KEY } from './UIScene';

export const TITLE_SCENE_KEY = 'TitleScene';

/**
 * 标题构图的设计画布（＝1.1 的 1024×576，bg_title 也是这个尺寸）。本场景所有坐标都写在设计画布里，
 * 相机滚动到设计画布中心对准屏幕中心（960×540 下滚动 (32,18)），背景 1:1 居中、四边等量裁掉，不缩放。
 * 输入命中由相机自动换算。萤火虫按实际可见区域分布，保证都在画面内。
 */
const TITLE_DESIGN_WIDTH = 1024;
const TITLE_DESIGN_HEIGHT = 576;
const TITLE_VIEW_X = (TITLE_DESIGN_WIDTH - LOGICAL_WIDTH) / 2;
const TITLE_VIEW_Y = (TITLE_DESIGN_HEIGHT - LOGICAL_HEIGHT) / 2;

/** 结算界面写入 registry 的只读契约；标题页只展示，不修改本局进度。 */
export interface DemoSettlementRecord {
  readonly kills: number;
  readonly resources: number;
  readonly points: number;
  readonly elapsedMs: number;
}

interface MenuButtonOptions {
  y: number;
  title: string;
  hint: string;
  keyLabel: string;
  primary: boolean;
  onStart: () => void;
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function readSettlementRecord(raw: unknown): DemoSettlementRecord | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const value = raw as Record<string, unknown>;
  if (
    !isNonNegativeNumber(value.kills) ||
    !isNonNegativeNumber(value.resources) ||
    !isNonNegativeNumber(value.points) ||
    !isNonNegativeNumber(value.elapsedMs)
  ) {
    return null;
  }
  return {
    kills: Math.floor(value.kills),
    resources: Math.floor(value.resources),
    points: Math.floor(value.points),
    elapsedMs: value.elapsedMs,
  };
}

function formatDuration(elapsedMs: number): string {
  const totalSeconds = Math.floor(elapsedMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** 标题只负责入口与上次结算展示；Game/UI 必须由玩家选择后显式启动。 */
export class TitleScene extends Phaser.Scene {
  private readonly runState: RunState;
  private readonly inputCleanups: Array<() => void> = [];
  private transitioning = false;
  private touchMode = false;
  private audio?: AudioDirector;

  constructor(runState: RunState) {
    super(TITLE_SCENE_KEY);
    this.runState = runState;
  }

  create(): void {
    this.events.off(Phaser.Scenes.Events.SHUTDOWN, this.clearInputListeners, this);
    this.events.off(Phaser.Scenes.Events.DESTROY, this.clearInputListeners, this);
    this.clearInputListeners();
    this.transitioning = false;
    this.touchMode = isTouchMode();
    this.runState.flow.returnToTitle();
    this.audio = new AudioDirector(this);
    this.audio.setPaused(false);
    this.audio.setMusic('title');
    this.cameras.main.setBackgroundColor(CAVE_COLORS.rockDeep);
    this.cameras.main.setScroll(TITLE_VIEW_X, TITLE_VIEW_Y);

    this.drawBackdrop();
    this.drawPanel();
    // I11 / 设计 §2.1：标题明确提供「开始冒险」（新正式局）与「独立教学」（完成后回标题）；本版不强制先过教学。
    this.createMenuButton({
      y: 220,
      title: '开始冒险',
      hint: this.touchMode ? '新的随机第一层' : '新的随机第一层 · Enter / L',
      keyLabel: this.touchMode ? '▶' : 'L',
      primary: true,
      onStart: () => this.startMode('layer_one'),
    });
    this.createMenuButton({
      y: 308,
      title: '独立教学',
      hint: this.touchMode ? '固定练习关，完成后回到标题' : '固定练习关，完成后回到标题 · T',
      keyLabel: this.touchMode ? '▶' : 'T',
      primary: false,
      onStart: () => this.startMode('tutorial'),
    });
    this.createFullscreenOption();
    this.drawLastRun();
    this.createKeyboardShortcuts();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.clearInputListeners, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.clearInputListeners, this);
  }

  private drawBackdrop(): void {
    this.add.image(TITLE_DESIGN_WIDTH / 2, TITLE_DESIGN_HEIGHT / 2, 'bg_title').setDepth(0);
    const shade = this.add.graphics().setDepth(1);
    // 1.2：整体压向蓝绿（用户 11-26 22:46 定的色调），两侧再压暗，让岩板与发光标题更突出。
    shade.fillStyle(0x04141a, 0.38);
    shade.fillRect(0, 0, TITLE_DESIGN_WIDTH, TITLE_DESIGN_HEIGHT);
    shade.fillStyle(CAVE_COLORS.overlay, 0.3);
    shade.fillRect(0, 0, 150, TITLE_DESIGN_HEIGHT);
    shade.fillRect(TITLE_DESIGN_WIDTH - 150, 0, 150, TITLE_DESIGN_HEIGHT);

    // 固定位置的孢子只做轻微明暗漂移，不随机改变标题构图。
    for (let index = 0; index < 24; index += 1) {
      // 1.1 的分布公式（边距 28/34，范围 宽−56/高−122）套在实际可见区域上。
      const x = TITLE_VIEW_X + 28 + ((index * 173 + 47) % (LOGICAL_WIDTH - 56));
      const y = TITLE_VIEW_Y + 34 + ((index * 97 + 31) % (LOGICAL_HEIGHT - 122));
      const glow = this.add
        .circle(x, y, index % 4 === 0 ? 2 : 1, index % 3 === 0 ? CAVE_COLORS.glowCore : CAVE_COLORS.glow, 0.68)
        .setDepth(1)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({
        targets: glow,
        alpha: { from: 0.25, to: 0.9 },
        y: y - 5,
        duration: 1300 + (index % 5) * 230,
        delay: index * 73,
        yoyo: true,
        repeat: -1,
      });
    }
  }

  private drawPanel(): void {
    // 1.2 D 轻量：暗岩面板＋上沿荧光苔＋台阶外发光；三个角长晶簇。坐标仍是 1.1 的设计画布。
    addRockPanel(this, 170, 50, 684, 476, { moss: true, outerGlow: true }).setDepth(2);
    addCrystal(this, 176, 60, 'teal', false, 2).setDepth(3);
    addCrystal(this, 848, 60, 'teal', true, 2).setDepth(3);
    addCrystal(this, 180, 524, 'teal').setDepth(3);
    const band = this.add.graphics().setDepth(3);
    band.fillStyle(CAVE_COLORS.rockDeep, 0.55);
    band.fillRect(186, 66, 652, 88);

    applyTextGlow(
      this.add.text(512, 91, '荧光深境', { ...caveTextStyle('title', CAVE_TEXT.glowCore), fontSize: '46px', strokeThickness: 6 }),
      CAVE_TEXT.glow,
      12,
    )
      .setOrigin(0.5)
      .setDepth(4);
    this.add
      .text(512, 136, '像素探索冒险 · 第一层完整可玩版本', { ...caveTextStyle('small', CAVE_TEXT.secondary), letterSpacing: 2 })
      .setOrigin(0.5)
      .setDepth(4);

    const divider = this.add.graphics().setDepth(4);
    divider.fillStyle(CAVE_COLORS.glow, 0.5);
    divider.fillRect(244, 160, 246, 1);
    divider.fillRect(534, 160, 246, 1);
    divider.fillStyle(CAVE_COLORS.crystal, 1);
    divider.fillRect(507, 157, 10, 6);
    divider.fillStyle(CAVE_COLORS.crystalHighlight, 1);
    divider.fillRect(511, 155, 2, 10);

    this.add
      .text(
        512,
        491,
        this.touchMode
          ? '左侧摇杆移动 · 右半屏点按/拖动攻击 · 按钮使用道具'
          : `WASD 移动 · 鼠标攻击 · 右键使用 · E 交互 · ${FULLSCREEN_KEY_LABEL} 全屏`,
        caveTextStyle('tiny', CAVE_TEXT.secondary),
      )
      .setOrigin(0.5)
      .setDepth(4);
    this.add
      .text(512, 512, '地下生态 · 随机地图 · 像素探索', caveTextStyle('tiny', CAVE_TEXT.muted))
      .setOrigin(0.5)
      .setDepth(4);
  }

  private createMenuButton(options: MenuButtonOptions): void {
    const width = 432;
    const height = 70;
    const idleKey = rockPanelTexture(this, width, height, { variant: options.primary ? 'buttonPrimary' : 'button', moss: options.primary });
    const hoverKey = rockPanelTexture(this, width, height, { variant: 'buttonHover', outerGlow: true, moss: options.primary });
    const button = this.add.container(512, options.y).setDepth(5);
    const body = this.add.image(-width / 2 - SKIN_PAD, -height / 2 - SKIN_PAD, idleKey).setOrigin(0);
    const keycap = this.add.image(-width / 2 + 34, 0, keycapTexture(this, 26));
    const keyText = this.add
      .text(-width / 2 + 34, 0, options.keyLabel, caveTextStyle('heading', CAVE_TEXT.glowCore))
      .setOrigin(0.5);
    const title = this.add
      .text(-width / 2 + 62, -10, options.title, {
        ...caveTextStyle('heading', options.primary ? CAVE_TEXT.glowCore : CAVE_TEXT.primary),
        fontSize: '21px',
      })
      .setOrigin(0, 0.5);
    if (options.primary) applyTextGlow(title, CAVE_TEXT.glow, 6).setPosition(title.x - 6, title.y);
    const hint = this.add
      .text(-width / 2 + 62, 17, options.hint, caveTextStyle('tiny', CAVE_TEXT.secondary))
      .setOrigin(0, 0.5);
    button.add([body, keycap, keyText, title, hint]);
    button.setSize(width, height).setInteractive({ useHandCursor: true });

    const onOver = (): void => {
      body.setTexture(hoverKey);
    };
    const onOut = (): void => {
      body.setTexture(idleKey);
    };
    const onDown = (): void => {
      this.audio?.playSfx('ui_click');
      options.onStart();
    };
    button.on(Phaser.Input.Events.POINTER_OVER, onOver);
    button.on(Phaser.Input.Events.POINTER_OUT, onOut);
    button.on(Phaser.Input.Events.POINTER_DOWN, onDown);
    this.inputCleanups.push(() => button.removeAllListeners());
  }

  /**
   * 1.2：浏览器不允许网页自动全屏，标题给出提示＋可点击的全屏开关（F 键由 main.ts 的原生监听处理）。
   * 位置在第二个按钮与上次结算框之间的空隙（设计画布 y 356）。
   */
  private createFullscreenOption(): void {
    const label = this.add
      .text(512, 356, '', caveTextStyle('tiny', CAVE_TEXT.secondary))
      .setOrigin(0.5)
      .setDepth(5)
      .setInteractive({ useHandCursor: true });
    const refresh = (): void => {
      label.setText(
        this.touchMode
          ? this.scale.isFullscreen
            ? '点此退出全屏'
            : '点此全屏'
          : this.scale.isFullscreen
            ? `按 ${FULLSCREEN_KEY_LABEL} 退出全屏 · 点此切换`
            : `按 ${FULLSCREEN_KEY_LABEL} 全屏 · 点此切换`,
      );
    };
    refresh();
    label.on(Phaser.Input.Events.POINTER_DOWN, () => toggleFullscreen(this.scale));
    label.on(Phaser.Input.Events.POINTER_OVER, () => label.setColor(CAVE_TEXT.glowCore));
    label.on(Phaser.Input.Events.POINTER_OUT, () => label.setColor(CAVE_TEXT.secondary));
    this.scale.on(Phaser.Scale.Events.ENTER_FULLSCREEN, refresh);
    this.scale.on(Phaser.Scale.Events.LEAVE_FULLSCREEN, refresh);
    this.inputCleanups.push(() => {
      label.removeAllListeners();
      this.scale.off(Phaser.Scale.Events.ENTER_FULLSCREEN, refresh);
      this.scale.off(Phaser.Scale.Events.LEAVE_FULLSCREEN, refresh);
    });
  }

  private drawLastRun(): void {
    const settlement = readSettlementRecord(this.registry.get('demo.settlement'));
    addRockPanel(this, 244, 370, 536, 92, { variant: 'chip' }).setDepth(4);
    const panel = this.add.graphics().setDepth(4);

    if (!settlement) {
      this.add
        .text(512, 398, '新冒险', { ...caveTextStyle('heading', CAVE_TEXT.primary), fontSize: '19px' })
        .setOrigin(0.5)
        .setDepth(4);
      this.add
        .text(512, 429, '开始冒险进入随机第一层，或先玩独立教学', caveTextStyle('small', CAVE_TEXT.secondary))
        .setOrigin(0.5)
        .setDepth(4);
      return;
    }

    this.add
      .text(262, 381, '上次远征结算', { ...caveTextStyle('small', CAVE_TEXT.primary), fontStyle: 'bold' })
      .setOrigin(0, 0)
      .setDepth(4);
    const stats = [
      { label: '击杀', value: String(settlement.kills) },
      { label: '资源', value: String(settlement.resources) },
      { label: '点数', value: String(settlement.points) },
      { label: '用时', value: formatDuration(settlement.elapsedMs) },
    ];
    for (let index = 0; index < stats.length; index += 1) {
      const stat = stats[index]!;
      const centerX = 322 + index * 128;
      this.add
        .text(centerX, 411, stat.label, caveTextStyle('tiny', CAVE_TEXT.secondary))
        .setOrigin(0.5)
        .setDepth(4);
      this.add
        .text(centerX, 438, stat.value, { ...caveTextStyle('heading', CAVE_TEXT.gold), fontSize: '19px' })
        .setOrigin(0.5)
        .setDepth(4);
      if (index > 0) {
        panel.fillStyle(CAVE_COLORS.rockLight, 0.9);
        panel.fillRect(centerX - 64, 407, 1, 40);
      }
    }
  }

  private createKeyboardShortcuts(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;
    const bind = (key: string, mode: 'tutorial' | 'layer_one'): void => {
      const handler = (event: KeyboardEvent): void => {
        if (event.repeat) return;
        event.preventDefault();
        this.startMode(mode);
      };
      keyboard.on(`keydown-${key}`, handler);
      this.inputCleanups.push(() => keyboard.off(`keydown-${key}`, handler));
    };
    bind('ENTER', 'layer_one');
    bind('T', 'tutorial');
    bind('L', 'layer_one');
  }

  private startMode(mode: 'tutorial' | 'layer_one'): void {
    if (this.transitioning) return;
    this.transitioning = true;
    this.stopRunScenes();
    this.runState.beginMode(mode, this.runState.nextRunSeed());
    this.scene.launch(GAME_SCENE_KEY);
    this.scene.launch(UI_SCENE_KEY);
    this.scene.stop(TITLE_SCENE_KEY);
  }

  private stopRunScenes(): void {
    for (const key of [GAME_SCENE_KEY, UI_SCENE_KEY]) {
      if (this.scene.isActive(key) || this.scene.isPaused(key) || this.scene.isSleeping(key)) {
        this.scene.stop(key);
      }
    }
  }

  private clearInputListeners(): void {
    for (const cleanup of this.inputCleanups) cleanup();
    this.inputCleanups.length = 0;
  }
}
