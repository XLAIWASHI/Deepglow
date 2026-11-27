import Phaser from 'phaser';
import type { RunState } from '../game/RunState';
import { AudioDirector } from '../systems/audio/AudioDirector';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../game/scaling';
import { GAME_SCENE_KEY } from './GameScene';
import { UI_SCENE_KEY } from './UIScene';

export const TITLE_SCENE_KEY = 'TitleScene';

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
    this.runState.flow.returnToTitle();
    this.audio = new AudioDirector(this);
    this.audio.setPaused(false);
    this.audio.setMusic('title');
    this.cameras.main.setBackgroundColor(0x101c15);

    this.drawBackdrop();
    this.drawPanel();
    // I11 / 设计 §2.1：标题明确提供「开始冒险」（新正式局）与「独立教学」（完成后回标题）；本版不强制先过教学。
    this.createMenuButton({
      y: 220,
      title: '开始冒险',
      hint: '新的随机第一层 · Enter / L',
      keyLabel: 'L',
      primary: true,
      onStart: () => this.startMode('layer_one'),
    });
    this.createMenuButton({
      y: 308,
      title: '独立教学',
      hint: '固定练习关，完成后回到标题 · T',
      keyLabel: 'T',
      primary: false,
      onStart: () => this.startMode('tutorial'),
    });
    this.drawLastRun();
    this.createKeyboardShortcuts();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.clearInputListeners, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.clearInputListeners, this);
  }

  private drawBackdrop(): void {
    this.add.image(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, 'bg_title').setDepth(0);
    const shade = this.add.graphics().setDepth(1);
    shade.fillStyle(0x10251a, 0.16);
    shade.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    shade.fillStyle(0x07110c, 0.2);
    shade.fillRect(0, 0, 150, LOGICAL_HEIGHT);
    shade.fillRect(LOGICAL_WIDTH - 150, 0, 150, LOGICAL_HEIGHT);

    // 固定位置的火蝇只做轻微明暗漂移，不随机改变标题构图。
    for (let index = 0; index < 24; index += 1) {
      const x = 28 + ((index * 173 + 47) % 968);
      const y = 34 + ((index * 97 + 31) % 454);
      const glow = this.add
        .circle(x, y, index % 4 === 0 ? 2 : 1, index % 3 === 0 ? 0xd7e89a : 0x83d9b4, 0.68)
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
    const shadow = this.add.graphics().setDepth(2);
    shadow.fillStyle(0x030805, 0.42);
    shadow.fillRect(156, 46, 712, 500);

    // 交付 UI 边框提供像素角饰；内层使用棕绿配色统一标题生态氛围。
    this.add
      .nineslice(512, 288, 'ui_menu_panel', undefined, 704, 496, 4, 4, 4, 4)
      .setTint(0xc2d09a)
      .setDepth(2);

    const panel = this.add.graphics().setDepth(3);
    panel.fillStyle(0x2c2b20, 0.97);
    panel.fillRect(170, 50, 684, 476);
    panel.fillStyle(0x3b3526, 0.92);
    panel.fillRect(178, 58, 668, 96);
    panel.lineStyle(2, 0x7f9155, 0.9);
    panel.strokeRect(171, 51, 682, 474);
    panel.lineStyle(1, 0xa38b58, 0.65);
    panel.strokeRect(178, 58, 668, 96);
    panel.fillStyle(0xc4d38b, 0.9);
    panel.fillRect(170, 50, 8, 8);
    panel.fillRect(846, 50, 8, 8);
    panel.fillRect(170, 518, 8, 8);
    panel.fillRect(846, 518, 8, 8);

    this.add
      .text(512, 91, '地下世界', {
        fontFamily: 'monospace',
        fontSize: '46px',
        fontStyle: 'bold',
        color: '#f5e8b5',
        stroke: '#172015',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(4);
    this.add
      .text(512, 136, '像素探索冒险 · DEMO', {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: '#c4d69a',
        letterSpacing: 2,
      })
      .setOrigin(0.5)
      .setDepth(4);

    const divider = this.add.graphics().setDepth(4);
    divider.lineStyle(1, 0x86965b, 0.75);
    divider.lineBetween(244, 160, 490, 160);
    divider.lineBetween(534, 160, 780, 160);
    divider.fillStyle(0xc8ae6c, 1);
    divider.fillRect(507, 157, 10, 6);
    divider.fillRect(511, 155, 2, 10);

    this.add
      .text(512, 491, 'WASD 移动 · 鼠标攻击 · 右键使用 · E 交互', {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: '#b7c59a',
      })
      .setOrigin(0.5)
      .setDepth(4);
    this.add
      .text(512, 514, '地下生态 · 随机地图 · 像素探索', {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#7f936d',
      })
      .setOrigin(0.5)
      .setDepth(4);
  }

  private createMenuButton(options: MenuButtonOptions): void {
    const width = 432;
    const height = 70;
    const button = this.add.container(512, options.y).setDepth(5);
    const shadow = this.add.graphics();
    shadow.fillStyle(0x10170e, 0.55);
    shadow.fillRect(-width / 2 + 4, -height / 2 + 5, width, height);
    const body = this.add.graphics();
    const keycap = this.add
      .image(-width / 2 + 34, 0, 'ui_prompt_keycap')
      .setDisplaySize(30, 30)
      .setTint(options.primary ? 0xd6e6a5 : 0xc8b47c);
    const keyText = this.add
      .text(-width / 2 + 34, 0, options.keyLabel, {
        fontFamily: 'monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#1d2818',
      })
      .setOrigin(0.5);
    const title = this.add
      .text(-width / 2 + 62, -10, options.title, {
        fontFamily: 'monospace',
        fontSize: '21px',
        fontStyle: 'bold',
        color: options.primary ? '#f2edcb' : '#e5dcc0',
      })
      .setOrigin(0, 0.5);
    const hint = this.add
      .text(-width / 2 + 62, 17, options.hint, {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: options.primary ? '#c2d39b' : '#b9ad8c',
      })
      .setOrigin(0, 0.5);
    button.add([shadow, body, keycap, keyText, title, hint]);
    button.setSize(width, height).setInteractive({ useHandCursor: true });

    const redraw = (hovered: boolean): void => {
      body.clear();
      body.fillStyle(
        options.primary ? (hovered ? 0x617642 : 0x506238) : hovered ? 0x5a4932 : 0x45392a,
        1,
      );
      body.fillRect(-width / 2, -height / 2, width, height);
      body.fillStyle(options.primary ? 0x91a865 : 0xa58b5d, 0.5);
      body.fillRect(-width / 2 + 3, -height / 2 + 3, width - 6, 3);
      body.lineStyle(2, hovered ? 0xd7e6a5 : options.primary ? 0x9aad6d : 0x9b835b, 1);
      body.strokeRect(-width / 2 + 1, -height / 2 + 1, width - 2, height - 2);
    };
    const onOver = (): void => redraw(true);
    const onOut = (): void => redraw(false);
    const onDown = (): void => {
      this.audio?.playSfx('ui_click');
      options.onStart();
    };
    redraw(false);
    button.on(Phaser.Input.Events.POINTER_OVER, onOver);
    button.on(Phaser.Input.Events.POINTER_OUT, onOut);
    button.on(Phaser.Input.Events.POINTER_DOWN, onDown);
    this.inputCleanups.push(() => button.removeAllListeners());
  }

  private drawLastRun(): void {
    const settlement = readSettlementRecord(this.registry.get('demo.settlement'));
    const panel = this.add.graphics().setDepth(4);
    panel.fillStyle(0x1e281c, 0.96);
    panel.fillRect(244, 370, 536, 92);
    panel.lineStyle(1, 0x667b49, 0.9);
    panel.strokeRect(245, 371, 534, 90);

    if (!settlement) {
      this.add
        .text(512, 398, '新冒险', {
          fontFamily: 'monospace',
          fontSize: '19px',
          fontStyle: 'bold',
          color: '#d7e4ae',
        })
        .setOrigin(0.5)
        .setDepth(4);
      this.add
        .text(512, 429, '开始冒险进入随机第一层，或先玩独立教学', {
          fontFamily: 'monospace',
          fontSize: '12px',
          color: '#9eaf89',
        })
        .setOrigin(0.5)
        .setDepth(4);
      return;
    }

    this.add
      .text(262, 383, '上次远征结算', {
        fontFamily: 'monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#d7e4ae',
      })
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
        .text(centerX, 411, stat.label, {
          fontFamily: 'monospace',
          fontSize: '10px',
          color: '#8fa47b',
        })
        .setOrigin(0.5)
        .setDepth(4);
      this.add
        .text(centerX, 438, stat.value, {
          fontFamily: 'monospace',
          fontSize: '19px',
          fontStyle: 'bold',
          color: '#f0e4b8',
        })
        .setOrigin(0.5)
        .setDepth(4);
      if (index > 0) {
        panel.lineStyle(1, 0x536840, 0.65);
        panel.lineBetween(centerX - 64, 407, centerX - 64, 447);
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
