import Phaser from 'phaser';
import {
  ITEM_CATALOG,
  WEAPON_CATALOG,
} from '../game/inventory/defaultInventory';
import type {
  AssignItemFailure,
  ReplaceItemFailure,
} from '../game/inventory/InventoryState';
import type { RunState } from '../game/RunState';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../game/scaling';
import { DEMO_PROGRESSION_CONFIG, DEMO_TIMING_CONFIG } from '../game/progression/demoConfig';
import { AIM_CANCEL_EVENT } from '../game/interaction/aimPreparation';
import {
  RestartHoldTracker,
  bossHudSnapshot,
  clampRatio,
  craftFromInventory,
  cycleRecipeIndex,
  DEMO_UI_KEYS,
  formatElapsedTime,
  settlementHudData,
  TUTORIAL_HINT_FADE_MS,
  TUTORIAL_HINT_HOLD_MS,
  tutorialHintAlpha,
  useHealingFromInventory,
} from '../game/ui/demoHud';
import { HEALING_CONFIG, HEALING_ITEM_ID } from '../game/progression/economyConfig';
import { GAME_SCENE_KEY } from './GameScene';

export const UI_SCENE_KEY = 'UIScene';
const TITLE_SCENE_KEY = 'TitleScene';

const SLOT_SIZE = 44;
const SLOT_GAP = 6;
const SLOT_TOP = 506;
const PANEL_WIDTH = 720;
const PANEL_HEIGHT = 460;
const PANEL_X = (LOGICAL_WIDTH - PANEL_WIDTH) / 2;
const PANEL_Y = 24;
const LIST_ROW_HEIGHT = 22;
const LIST_ROW_LEFT = PANEL_X + 20;
const LIST_ROW_WIDTH = 390;
const LIST_TOP = PANEL_Y + 78;
const LIST_MAX_ROWS = Math.floor((PANEL_Y + PANEL_HEIGHT - 44 - LIST_TOP) / LIST_ROW_HEIGHT);
const CRAFT_X = PANEL_X + 420;
const CRAFT_WIDTH = PANEL_WIDTH - 440;
const CRAFT_TOP = PANEL_Y + 98;
/** I14/I15：配方覆盖 12 种普通道具＋回血药剂，行高压缩到 20 才能一屏放下。 */
const CRAFT_ROW_HEIGHT = 20;
const CRAFT_ROW_GAP = 2;
const HEAL_BUTTON_HEIGHT = 24;
const HEAL_BUTTON_TOP = CRAFT_TOP + DEMO_PROGRESSION_CONFIG.recipes.length * (CRAFT_ROW_HEIGHT + CRAFT_ROW_GAP) + 4;
const PROMPT_Y = SLOT_TOP - 8;
const WHEEL_STEP_THRESHOLD = 80;
const HP_BAR_WIDTH = 200;
const HP_BAR_HEIGHT = 22;
const HP_BAR_X = LOGICAL_WIDTH - 16 - HP_BAR_WIDTH;
const HP_BAR_Y = 14;
const BOSS_BAR_WIDTH = 420;
const BOSS_BAR_HEIGHT = 24;
const BOSS_BAR_X = (LOGICAL_WIDTH - BOSS_BAR_WIDTH) / 2;
const BOSS_BAR_Y = 48;
const TUTORIAL_WIDTH = 720;
const TUTORIAL_HEIGHT = 88;
/** I12：非死亡状态下长按 R 的进度条（沿用死亡界面进度条的程序化样式；位置为视觉占位，待用户确认）。 */
const RESTART_HUD_WIDTH = 280;
const RESTART_HUD_Y = 92;
const RESTART_HUD_DEPTH = 80;

const DIGIT_KEY_CODES = [
  Phaser.Input.Keyboard.KeyCodes.ONE,
  Phaser.Input.Keyboard.KeyCodes.TWO,
  Phaser.Input.Keyboard.KeyCodes.THREE,
  Phaser.Input.Keyboard.KeyCodes.FOUR,
  Phaser.Input.Keyboard.KeyCodes.FIVE,
  Phaser.Input.Keyboard.KeyCodes.SIX,
];
const OWNED_KEY_CODES = [
  Phaser.Input.Keyboard.KeyCodes.TAB,
  Phaser.Input.Keyboard.KeyCodes.ESC,
  Phaser.Input.Keyboard.KeyCodes.UP,
  Phaser.Input.Keyboard.KeyCodes.DOWN,
  Phaser.Input.Keyboard.KeyCodes.Q,
  Phaser.Input.Keyboard.KeyCodes.R,
  Phaser.Input.Keyboard.KeyCodes.ENTER,
  Phaser.Input.Keyboard.KeyCodes.C,
  Phaser.Input.Keyboard.KeyCodes.H,
  ...DIGIT_KEY_CODES,
];

interface RecipeView {
  container: Phaser.GameObjects.Container;
  background: Phaser.GameObjects.Rectangle;
  icon: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  quantity: Phaser.GameObjects.Text;
  cost: Phaser.GameObjects.Text;
}

function slotsWidth(slotCount: number): number {
  return slotCount * SLOT_SIZE + Math.max(0, slotCount - 1) * SLOT_GAP;
}

function slotsLeft(slotCount: number): number {
  return (LOGICAL_WIDTH - slotsWidth(slotCount)) / 2;
}

function weaponPanelLeft(slotCount: number): number {
  return slotsLeft(slotCount) + slotsWidth(slotCount) + 16;
}

function failureText(
  reason: AssignItemFailure | ReplaceItemFailure,
  slotIndex: number,
): string {
  switch (reason) {
    case 'invalid_slot':
      return '槽号无效';
    case 'item_not_owned':
      return '背包里没有该道具（场上的实例需先按 E 回收）';
    case 'item_not_slottable':
      return '该物品只在背包中使用，不进快捷格';
    case 'item_already_slotted':
      return '该道具已在快捷格中';
    case 'slot_occupied':
      return `快捷格 ${slotIndex + 1} 已占用，未替换`;
  }
}

interface ListEntry {
  itemId: string;
  quantity: number;
}

interface FieldState {
  recoverable: number;
  active: number;
}

function fieldStateOf(value: unknown, itemId: string): FieldState {
  if (value === null || typeof value !== 'object') return { recoverable: 0, active: 0 };
  const entry = (value as Record<string, unknown>)[itemId];
  if (entry === null || typeof entry !== 'object') return { recoverable: 0, active: 0 };
  const record = entry as Record<string, unknown>;
  return {
    recoverable: typeof record.recoverable === 'number' ? record.recoverable : 0,
    active: typeof record.active === 'number' ? record.active : 0,
  };
}

function normalizedWheelDelta(event: WheelEvent): number {
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1;
  return event.deltaY * unit;
}

export class UIScene extends Phaser.Scene {
  private readonly runState: RunState;
  private inventoryOpen = false;
  private inventoryListIndex = 0;
  private wheelAccumulator = 0;
  private inventoryRevision = -1;
  private selectedRecipeIndex = 0;
  private pauseOpen = false;

  private hudGraphics!: Phaser.GameObjects.Graphics;
  private progressText!: Phaser.GameObjects.Text;
  /** I30：目标/区域提示（程序文字，外观待用户确认）。 */
  private objectiveText!: Phaser.GameObjects.Text;
  private regionText!: Phaser.GameObjects.Text;
  private bossGraphics!: Phaser.GameObjects.Graphics;
  private bossText!: Phaser.GameObjects.Text;
  private healthGraphics!: Phaser.GameObjects.Graphics;
  private healthText!: Phaser.GameObjects.Text;
  private slotIcons: Phaser.GameObjects.Image[] = [];
  private slotNumbers: Phaser.GameObjects.Text[] = [];
  private slotCounts: Phaser.GameObjects.Text[] = [];
  private weaponIcon!: Phaser.GameObjects.Image;
  private weaponName!: Phaser.GameObjects.Text;
  private promptText!: Phaser.GameObjects.Text;
  private healButton!: Phaser.GameObjects.Rectangle;
  private healText!: Phaser.GameObjects.Text;

  private deathOverlay!: Phaser.GameObjects.Rectangle;
  private deathPanel!: Phaser.GameObjects.Rectangle;
  private deathTitle!: Phaser.GameObjects.Text;
  private deathHint!: Phaser.GameObjects.Text;
  private deathGraphics!: Phaser.GameObjects.Graphics;
  private deathOpen = false;
  private restartHolding = false;
  private restartHoldMs = 0;
  private readonly restartHold = new RestartHoldTracker();
  private restartGraphics!: Phaser.GameObjects.Graphics;
  private restartText!: Phaser.GameObjects.Text;

  private settlementOverlay!: Phaser.GameObjects.Rectangle;
  private settlementContainer!: Phaser.GameObjects.Container;
  private settlementTitle!: Phaser.GameObjects.Text;
  private settlementBoss!: Phaser.GameObjects.Text;
  private settlementStats!: Phaser.GameObjects.Text;
  private settlementTime!: Phaser.GameObjects.Text;
  private settlementHint!: Phaser.GameObjects.Text;
  private settlementOpen = false;

  private pauseOverlay!: Phaser.GameObjects.Rectangle;
  private pauseContainer!: Phaser.GameObjects.Container;

  private tutorialContainer!: Phaser.GameObjects.Container;
  private tutorialText!: Phaser.GameObjects.Text;
  private tutorialHint: string | null = null;
  private dismissedTutorialHint: string | null = null;
  private tutorialVisibleMs = 0;

  private overlay!: Phaser.GameObjects.Rectangle;
  private panelGraphics!: Phaser.GameObjects.Graphics;
  private listGraphics!: Phaser.GameObjects.Graphics;
  private panelTitle!: Phaser.GameObjects.Text;
  private panelHint!: Phaser.GameObjects.Text;
  private panelStatus!: Phaser.GameObjects.Text;
  private inventoryEmpty!: Phaser.GameObjects.Text;
  private craftTitle!: Phaser.GameObjects.Text;
  private craftPoints!: Phaser.GameObjects.Text;
  private craftHint!: Phaser.GameObjects.Text;
  private listIcons: Phaser.GameObjects.Image[] = [];
  private listNames: Phaser.GameObjects.Text[] = [];
  private listQuantities: Phaser.GameObjects.Text[] = [];
  private listAssignments: Phaser.GameObjects.Text[] = [];
  private recipeViews: RecipeView[] = [];

  private tabKey: Phaser.Input.Keyboard.Key | null = null;
  private escKey: Phaser.Input.Keyboard.Key | null = null;
  private upKey: Phaser.Input.Keyboard.Key | null = null;
  private downKey: Phaser.Input.Keyboard.Key | null = null;
  private qKey: Phaser.Input.Keyboard.Key | null = null;
  private rKey: Phaser.Input.Keyboard.Key | null = null;
  private enterKey: Phaser.Input.Keyboard.Key | null = null;
  private cKey: Phaser.Input.Keyboard.Key | null = null;
  private hKey: Phaser.Input.Keyboard.Key | null = null;
  private digitKeys: Phaser.Input.Keyboard.Key[] = [];

  constructor(runState: RunState) {
    super(UI_SCENE_KEY);
    this.runState = runState;
  }

  create(): void {
    // Scene 实例在 stop/launch 后可能再次 create，旧显示对象由 Phaser 销毁，引用必须重建。
    this.slotIcons = [];
    this.slotNumbers = [];
    this.slotCounts = [];
    this.listIcons = [];
    this.listNames = [];
    this.listQuantities = [];
    this.listAssignments = [];
    this.recipeViews = [];
    this.digitKeys = [];
    this.inventoryOpen = false;
    this.inventoryListIndex = 0;
    this.wheelAccumulator = 0;
    this.inventoryRevision = -1;
    this.selectedRecipeIndex = 0;
    this.pauseOpen = false;
    this.deathOpen = false;
    this.settlementOpen = false;
    this.restartHolding = false;
    this.restartHoldMs = 0;
    this.restartHold.reset();
    this.tutorialHint = null;
    this.dismissedTutorialHint = null;
    this.tutorialVisibleMs = 0;

    // Boot/Title 不应残留 HUD；只有明确处于教学、正式图或结算时才创建输入与界面。
    if (this.runState.flow.mode === 'title') {
      this.registry.set('ui.active', false);
      this.registry.set(DEMO_UI_KEYS.inventoryOpen, false);
      this.registry.set(DEMO_UI_KEYS.pauseOpen, false);
      this.scene.stop();
      return;
    }

    this.createHud();
    this.createInteractPrompt();
    this.createHealthHud();
    this.createInventoryPanel();
    this.createDeathOverlay();
    this.createRestartHoldHud();
    this.createPauseMenu();
    this.createSettlementOverlay();
    this.createTutorialHint();
    this.createKeys();
    this.createWheelInput();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanupInput, this);
    this.refreshHud();
    this.refreshHealthHud();
    this.registry.set('ui.active', true);
    this.registry.set(DEMO_UI_KEYS.inventoryOpen, false);
    this.registry.set(DEMO_UI_KEYS.pauseOpen, false);
    this.registry.set(DEMO_UI_KEYS.deathOpen, false);
    this.registry.set(DEMO_UI_KEYS.restartHoldMs, 0);
    this.registry.set(DEMO_UI_KEYS.restartHolding, false);
    this.registry.set(DEMO_UI_KEYS.selectedRecipe, 0);
    this.registry.set(DEMO_UI_KEYS.settlementOpen, false);

    if (this.runState.flow.mode === 'settlement' || !this.runState.health.alive) {
      this.pauseGame();
    }
  }

  override update(_time: number, deltaMs: number): void {
    if (this.runState.flow.mode === 'title') {
      this.registry.set('ui.active', false);
      this.scene.stop();
      return;
    }

    this.refreshHealthHud();
    this.refreshDemoHud();
    this.syncInventoryRevision();
    if (this.inventoryOpen) this.refreshCraftingPanel();
    this.refreshInteractPrompt();

    if (!this.runState.health.alive) {
      this.closeInventoryWithoutResume();
      this.setPauseMenuVisible(false);
      this.showDeathOverlay();
    }
    // I12 / 设计 1.1 §2.2：活动局内游玩、背包、暂停、死亡都可长按 R 重开（真实时间）；结算界面与标题不处理。
    if (this.updateRestartHold(deltaMs)) return;

    if (!this.runState.health.alive) {
      this.hideTutorialHint();
      return;
    }
    if (this.deathOpen) this.hideDeathOverlay();
    // I11 / 设计 §2.1：独立教学在出口按 E 完成后回标题，不直接转正式图。
    if (this.runState.flow.mode === 'tutorial' && this.registry.get('scene.tutorialComplete')) {
      this.returnToTitle();
      return;
    }

    if (this.runState.flow.mode === 'settlement') {
      this.closeInventoryWithoutResume();
      this.setPauseMenuVisible(false);
      this.showSettlementOverlay();
      this.hideTutorialHint();
      if (this.enterKey && Phaser.Input.Keyboard.JustDown(this.enterKey)) this.returnToTitle();
      return;
    }
    if (this.settlementOpen) this.hideSettlementOverlay();

    if (this.pauseOpen) {
      this.hideTutorialHint();
      if (this.escKey && Phaser.Input.Keyboard.JustDown(this.escKey)) this.resumeFromPause();
      return;
    }

    if (!this.tabKey) return;
    if (Phaser.Input.Keyboard.JustDown(this.tabKey)) {
      this.toggleInventory();
      return;
    }

    if (this.inventoryOpen) {
      this.hideTutorialHint();
      if (this.escKey && Phaser.Input.Keyboard.JustDown(this.escKey)) {
        this.closeInventory();
      } else if (this.upKey && Phaser.Input.Keyboard.JustDown(this.upKey)) {
        this.moveListSelection(-1);
      } else if (this.downKey && Phaser.Input.Keyboard.JustDown(this.downKey)) {
        this.moveListSelection(1);
      } else if (this.cKey && Phaser.Input.Keyboard.JustDown(this.cKey)) {
        this.selectedRecipeIndex = cycleRecipeIndex(this.selectedRecipeIndex, 1);
        this.refreshCraftingPanel();
      } else if (this.enterKey && Phaser.Input.Keyboard.JustDown(this.enterKey)) {
        this.craftRecipe(this.selectedRecipeIndex);
      } else if (this.hKey && Phaser.Input.Keyboard.JustDown(this.hKey)) {
        this.useHealing();
      } else {
        for (let index = 0; index < this.digitKeys.length; index += 1) {
          const key = this.digitKeys[index];
          if (key && Phaser.Input.Keyboard.JustDown(key)) this.assignSelectedItem(index);
        }
      }
      return;
    }

    if (this.escKey && Phaser.Input.Keyboard.JustDown(this.escKey)) {
      // I17 / 设计 1.1 §4：两段式右键预备中，Esc 先取消预备，不打开暂停菜单。
      const aim = this.registry.get('scene.aim') as { active?: unknown } | null | undefined;
      if (aim?.active === true) {
        this.game.events.emit(AIM_CANCEL_EVENT, 'esc');
        return;
      }
      this.openPauseMenu();
      return;
    }
    if (this.qKey && Phaser.Input.Keyboard.JustDown(this.qKey)) {
      this.runState.inventory.toggleWeapon();
      this.refreshHud();
    }
    for (let index = 0; index < this.digitKeys.length; index += 1) {
      const key = this.digitKeys[index];
      if (key && Phaser.Input.Keyboard.JustDown(key)) {
        if (this.runState.inventory.selectSlot(index)) this.refreshHud();
      }
    }
    this.updateTutorialHint(deltaMs);
  }

  private createHud(): void {
    const inventory = this.runState.inventory;
    const left = slotsLeft(inventory.slotCount);
    const panelLeft = weaponPanelLeft(inventory.slotCount);
    this.hudGraphics = this.add.graphics().setDepth(30);
    this.progressText = this.add
      .text(16, 12, '', {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#ffd166',
        fontStyle: 'bold',
      })
      .setDepth(31);
    this.objectiveText = this.add
      .text(16, 66, '', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#e8f1ff',
        stroke: '#0b0d10',
        strokeThickness: 2,
      })
      .setDepth(31);
    this.regionText = this.add
      .text(16, 83, '', {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: '#8aa0bb',
        stroke: '#0b0d10',
        strokeThickness: 2,
      })
      .setDepth(31);

    for (let index = 0; index < inventory.slotCount; index += 1) {
      const slotLeft = left + index * (SLOT_SIZE + SLOT_GAP);
      const centerX = slotLeft + SLOT_SIZE / 2;
      const centerY = SLOT_TOP + SLOT_SIZE / 2;
      this.slotIcons.push(
        this.add
          .image(centerX, centerY - 2, '__DEFAULT')
          .setDisplaySize(28, 28)
          .setDepth(31)
          .setVisible(false),
      );
      this.slotNumbers.push(
        this.add
          .text(slotLeft + 4, SLOT_TOP + 2, String(index + 1), {
            fontFamily: 'monospace',
            fontSize: '11px',
            color: '#8aa0bb',
          })
          .setDepth(32),
      );
      this.slotCounts.push(
        this.add
          .text(slotLeft + SLOT_SIZE - 4, SLOT_TOP + SLOT_SIZE - 4, '', {
            fontFamily: 'monospace',
            fontSize: '11px',
            color: '#e8f1ff',
          })
          .setOrigin(1, 1)
          .setDepth(32),
      );
    }

    this.weaponIcon = this.add
      .image(panelLeft + 18, SLOT_TOP + 22, '__DEFAULT')
      .setDisplaySize(28, 28)
      .setDepth(31)
      .setVisible(false);
    this.weaponName = this.add
      .text(panelLeft + 38, SLOT_TOP + 7, '', {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: '#ffd166',
      })
      .setDepth(32);
    this.add
      .text(panelLeft + 38, SLOT_TOP + 25, 'Q 切换', {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: '#8aa0bb',
      })
      .setDepth(32);
    this.add
      .text(
        16,
        LOGICAL_HEIGHT - 18,
        'Tab 背包  Q 切换武器  1-6/滚轮 选格  左键攻击  右键预备道具·再按右键使用  E 拾取/交互（最近目标）  Esc 取消预备/暂停',
        {
          fontFamily: 'monospace',
          fontSize: '10px',
          color: '#6f8093',
        },
      )
      .setDepth(32);
    this.add
      .text(16, LOGICAL_HEIGHT - 34, '背包：C 选择配方 · Enter 制作 · H 使用回血药剂    长按 R 重新开始    Esc 菜单可返回标题', {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#6f8093',
      })
      .setDepth(32);
  }

  /** I16：显示 GameScene 选出的唯一 E 目标（与按 E 实际执行同一个选择函数）。 */
  private createInteractPrompt(): void {
    this.promptText = this.add
      .text(LOGICAL_WIDTH / 2, PROMPT_Y, '', {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: '#ffd166',
        fontStyle: 'bold',
        backgroundColor: '#0c141dcc',
        padding: { x: 8, y: 3 },
      })
      .setOrigin(0.5, 1)
      .setDepth(33)
      .setVisible(false);
  }

  private refreshInteractPrompt(): void {
    if (!this.promptText) return;
    const raw = this.registry.get('scene.interactPrompt') as { label?: unknown } | null | undefined;
    const label = raw && typeof raw.label === 'string' ? raw.label : null;
    const blocked = this.inventoryOpen || this.pauseOpen || this.deathOpen || this.settlementOpen
      || !this.runState.health.alive || this.runState.flow.mode === 'settlement';
    const text = !blocked && label ? `[E] ${label}` : '';
    if (this.promptText.text !== text) this.promptText.setText(text);
    this.promptText.setVisible(text.length > 0);
    this.registry.set('ui.interactPrompt', text.length > 0 ? text : null);
  }

  private createHealthHud(): void {
    this.healthGraphics = this.add.graphics().setDepth(30);
    this.healthText = this.add
      .text(
        HP_BAR_X + HP_BAR_WIDTH / 2,
        HP_BAR_Y + HP_BAR_HEIGHT / 2,
        '',
        {
          fontFamily: 'monospace',
          fontSize: '13px',
          color: '#e8f1ff',
          fontStyle: 'bold',
        },
      )
      .setOrigin(0.5)
      .setDepth(31);
    this.bossGraphics = this.add.graphics().setDepth(40).setVisible(false);
    this.bossText = this.add
      .text(LOGICAL_WIDTH / 2, BOSS_BAR_Y - 4, '', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#ffb4a8',
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 1)
      .setDepth(41)
      .setVisible(false);
  }

  private refreshHealthHud(): void {
    const health = this.runState.health;
    const ratio = health.maxHp > 0 ? health.hp / health.maxHp : 0;
    const color = ratio > 0.5 ? 0x4fd18b : ratio > 0.25 ? 0xffd166 : 0xff6b6b;

    this.healthGraphics.clear();
    this.healthGraphics.fillStyle(0x0c141d, 0.88);
    this.healthGraphics.fillRoundedRect(
      HP_BAR_X,
      HP_BAR_Y,
      HP_BAR_WIDTH,
      HP_BAR_HEIGHT,
      5,
    );
    if (ratio > 0) {
      this.healthGraphics.fillStyle(color, 0.9);
      this.healthGraphics.fillRect(
        HP_BAR_X + 3,
        HP_BAR_Y + 3,
        (HP_BAR_WIDTH - 6) * ratio,
        HP_BAR_HEIGHT - 6,
      );
    }
    this.healthGraphics.lineStyle(1, 0x3a4a5a, 1);
    this.healthGraphics.strokeRoundedRect(
      HP_BAR_X + 0.5,
      HP_BAR_Y + 0.5,
      HP_BAR_WIDTH - 1,
      HP_BAR_HEIGHT - 1,
      5,
    );
    this.healthText
      .setText(`HP ${Math.ceil(health.hp)}/${health.maxHp}`)
      .setColor(health.alive ? '#e8f1ff' : '#ff9f7a');

    this.registry.set('ui.playerHp', health.hp);
    this.registry.set('ui.playerMaxHp', health.maxHp);
    this.registry.set('ui.playerAlive', health.alive);
  }

  private refreshDemoHud(): void {
    const progress = this.runState.progress;
    // I25：吃黄桃后的形态提示（程序文字，视觉待用户确认）。
    const form = this.registry.get('scene.form') as { active?: unknown; name?: unknown } | null | undefined;
    const formLine = form?.active === true && typeof form.name === 'string' ? `\n${form.name}（持续到本局结束）` : '';
    this.progressText.setText(
      `点数 ${progress.points}\n击杀 ${progress.kills} · 资源 ${progress.resources}${formLine}`,
    );
    this.registry.set('ui.points', progress.points);
    // I30：目标/区域提示（GameScene 按模式、Boss 状态与玩家所在区域给出）。
    const objective = this.registry.get('scene.objective');
    const region = this.registry.get('scene.region');
    const objectiveLine = typeof objective === 'string' ? objective : '';
    const regionLine = typeof region === 'string' ? `区域：${region}` : '';
    if (this.objectiveText.text !== objectiveLine) this.objectiveText.setText(objectiveLine);
    if (this.regionText.text !== regionLine) this.regionText.setText(regionLine);
    this.registry.set('ui.objective', objectiveLine || null);
    this.registry.set('ui.region', regionLine || null);
    this.registry.set('ui.kills', progress.kills);
    this.registry.set('ui.resources', progress.resources);

    const boss = this.runState.flow.mode === 'layer_one'
      ? bossHudSnapshot(this.registry.get('scene.boss'))
      : null;
    this.bossGraphics.setVisible(boss !== null);
    this.bossText.setVisible(boss !== null);
    if (!boss) {
      this.registry.set('ui.bossActive', false);
      return;
    }
    const ratio = clampRatio(boss.hp / boss.maxHp);
    this.bossGraphics.clear();
    this.bossGraphics.fillStyle(0x0c141d, 0.92);
    this.bossGraphics.fillRoundedRect(BOSS_BAR_X, BOSS_BAR_Y, BOSS_BAR_WIDTH, BOSS_BAR_HEIGHT, 5);
    this.bossGraphics.fillStyle(0x8a2f3b, 0.95);
    this.bossGraphics.fillRect(BOSS_BAR_X + 3, BOSS_BAR_Y + 3, (BOSS_BAR_WIDTH - 6) * ratio, BOSS_BAR_HEIGHT - 6);
    this.bossGraphics.lineStyle(1, 0xd16b73, 1);
    this.bossGraphics.strokeRoundedRect(
      BOSS_BAR_X + 0.5,
      BOSS_BAR_Y + 0.5,
      BOSS_BAR_WIDTH - 1,
      BOSS_BAR_HEIGHT - 1,
      5,
    );
    const name = boss.id === 'boss_ancient_skeleton' ? '巨大骷髅' : 'Boss';
    this.bossText.setText(`${name}  ${Math.ceil(boss.hp)}/${boss.maxHp}`);
    this.registry.set('ui.bossActive', true);
  }

  private createDeathOverlay(): void {
    const centerX = LOGICAL_WIDTH / 2;
    const centerY = LOGICAL_HEIGHT / 2;
    this.deathOverlay = this.add
      .rectangle(centerX, centerY, LOGICAL_WIDTH, LOGICAL_HEIGHT, 0x000000, 0.62)
      .setDepth(60)
      .setVisible(false);
    this.deathPanel = this.add
      .rectangle(centerX, centerY, 400, 190, 0x0c141d, 0.98)
      .setStrokeStyle(2, 0x8a3b3b, 1)
      .setDepth(61)
      .setVisible(false);
    this.deathTitle = this.add
      .text(centerX, centerY - 44, '失败', {
        fontFamily: 'monospace',
        fontSize: '38px',
        color: '#ff7a7a',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(62)
      .setVisible(false);
    this.deathHint = this.add
      .text(centerX, centerY + 22, '长按 R 重新开始', {
        fontFamily: 'monospace',
        fontSize: '15px',
        color: '#e8f1ff',
      })
      .setOrigin(0.5)
      .setDepth(62)
      .setVisible(false);
    this.deathGraphics = this.add.graphics().setDepth(62).setVisible(false);
  }

  private showDeathOverlay(): void {
    this.pauseGame();
    this.deathOpen = true;
    this.deathOverlay.setVisible(true);
    this.deathPanel.setVisible(true);
    this.deathTitle.setVisible(true);
    this.deathHint.setVisible(true);
    this.deathGraphics.setVisible(true);
    this.registry.set(DEMO_UI_KEYS.deathOpen, true);
    this.drawDeathHold();
  }

  private hideDeathOverlay(): void {
    this.deathOpen = false;
    this.deathOverlay.setVisible(false);
    this.deathPanel.setVisible(false);
    this.deathTitle.setVisible(false);
    this.deathHint.setVisible(false);
    this.deathGraphics.setVisible(false);
    this.resetRestartHold();
    this.registry.set(DEMO_UI_KEYS.deathOpen, false);
  }

  /** 返回 true 表示本帧已触发重开，调用方应直接结束本帧 UI 处理。 */
  private updateRestartHold(deltaMs: number): boolean {
    const mode = this.runState.flow.mode;
    const allowed = mode === 'tutorial' || mode === 'layer_one';
    const step = this.restartHold.update(this.rKey?.isDown === true, deltaMs, allowed);
    this.restartHolding = step.holding;
    this.restartHoldMs = step.heldMs;
    this.registry.set(DEMO_UI_KEYS.restartHolding, step.holding);
    this.registry.set(DEMO_UI_KEYS.restartHoldMs, step.heldMs);
    this.drawRestartHold();
    if (!step.completed) return false;
    this.restartRun();
    return true;
  }

  private resetRestartHold(): void {
    this.restartHolding = false;
    this.restartHoldMs = 0;
    this.registry.set(DEMO_UI_KEYS.restartHolding, false);
    this.registry.set(DEMO_UI_KEYS.restartHoldMs, 0);
    this.drawRestartHold();
  }

  private createRestartHoldHud(): void {
    this.restartGraphics = this.add.graphics().setDepth(RESTART_HUD_DEPTH).setVisible(false);
    this.restartText = this.add
      .text(LOGICAL_WIDTH / 2, RESTART_HUD_Y - 4, '长按 R 重新开始', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#e8f1ff',
        stroke: '#0b0d10',
        strokeThickness: 2,
      })
      .setOrigin(0.5, 1)
      .setDepth(RESTART_HUD_DEPTH + 1)
      .setVisible(false);
  }

  /** 死亡界面用自身面板里的进度条；其余状态（游玩/背包/暂停）在画面上方显示同样式的进度条。 */
  private drawRestartHold(): void {
    if (this.deathGraphics) this.drawDeathHold();
    if (!this.restartGraphics || !this.restartText) return;
    const show = this.restartHolding && !this.deathOpen;
    this.restartGraphics.setVisible(show);
    this.restartText.setVisible(show);
    this.restartGraphics.clear();
    if (!show) return;
    const x = (LOGICAL_WIDTH - RESTART_HUD_WIDTH) / 2;
    const ratio = clampRatio(this.restartHoldMs / DEMO_TIMING_CONFIG.restartHoldMs);
    this.restartGraphics.fillStyle(0x27323d, 1);
    this.restartGraphics.fillRoundedRect(x, RESTART_HUD_Y, RESTART_HUD_WIDTH, 10, 5);
    if (ratio > 0) {
      this.restartGraphics.fillStyle(0xff7a7a, 1);
      this.restartGraphics.fillRoundedRect(x, RESTART_HUD_Y, Math.max(10, RESTART_HUD_WIDTH * ratio), 10, 5);
    }
  }

  private drawDeathHold(): void {
    if (!this.deathGraphics) return;
    const width = 280;
    const x = (LOGICAL_WIDTH - width) / 2;
    const y = LOGICAL_HEIGHT / 2 + 48;
    const ratio = clampRatio(this.restartHoldMs / DEMO_TIMING_CONFIG.restartHoldMs);
    this.deathGraphics.clear();
    this.deathGraphics.fillStyle(0x27323d, 1);
    this.deathGraphics.fillRoundedRect(x, y, width, 10, 5);
    if (ratio > 0) {
      this.deathGraphics.fillStyle(0xff7a7a, 1);
      this.deathGraphics.fillRoundedRect(x, y, Math.max(10, width * ratio), 10, 5);
    }
  }

  private createPauseMenu(): void {
    this.pauseOverlay = this.add
      .rectangle(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, LOGICAL_WIDTH, LOGICAL_HEIGHT, 0x000000, 0.68)
      .setDepth(50)
      .setVisible(false);
    this.pauseContainer = this.add.container(0, 0).setDepth(51).setVisible(false);
    this.pauseContainer.add([
      this.add.rectangle(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, 400, 310, 0x0c141d, 0.98)
        .setStrokeStyle(2, 0x4f6680, 1),
      this.add.text(LOGICAL_WIDTH / 2, 164, '已暂停', {
        fontFamily: 'monospace', fontSize: '30px', color: '#e8f1ff', fontStyle: 'bold',
      }).setOrigin(0.5),
      this.add.text(LOGICAL_WIDTH / 2, 202, 'GameScene 已暂停 · UI 仍可操作', {
        fontFamily: 'monospace', fontSize: '12px', color: '#8aa0bb',
      }).setOrigin(0.5),
    ]);
    this.createMenuButton(this.pauseContainer, 250, '继续（Esc）', () => this.resumeFromPause());
    this.createMenuButton(this.pauseContainer, 306, '重新开始', () => this.restartRun());
    this.createMenuButton(this.pauseContainer, 362, '返回标题', () => this.returnToTitle());
  }

  private createMenuButton(
    parent: Phaser.GameObjects.Container,
    y: number,
    label: string,
    onClick: () => void,
  ): void {
    const background = this.add
      .rectangle(LOGICAL_WIDTH / 2, y, 280, 42, 0x1a2b3b, 1)
      .setStrokeStyle(1, 0x4f6680, 1)
      .setInteractive({ useHandCursor: true });
    const text = this.add
      .text(LOGICAL_WIDTH / 2, y, label, {
        fontFamily: 'monospace', fontSize: '16px', color: '#e8f1ff',
      })
      .setOrigin(0.5);
    background.on('pointerdown', onClick);
    parent.add([background, text]);
  }

  private openPauseMenu(): void {
    if (!this.runState.health.alive || this.runState.flow.mode === 'settlement') return;
    this.closeInventoryWithoutResume();
    this.pauseOpen = true;
    this.setPauseMenuVisible(true);
    this.pauseGame();
    this.registry.set(DEMO_UI_KEYS.pauseOpen, true);
  }

  private resumeFromPause(): void {
    if (!this.pauseOpen) return;
    this.pauseOpen = false;
    this.setPauseMenuVisible(false);
    this.registry.set(DEMO_UI_KEYS.pauseOpen, false);
    if (this.runState.health.alive && this.runState.flow.mode !== 'settlement') {
      this.scene.resume(GAME_SCENE_KEY);
    }
  }

  private setPauseMenuVisible(visible: boolean): void {
    this.pauseOpen = visible;
    this.pauseOverlay.setVisible(visible);
    this.pauseContainer.setVisible(visible);
    this.registry.set(DEMO_UI_KEYS.pauseOpen, visible);
  }

  private pauseGame(): void {
    if (this.scene.isActive(GAME_SCENE_KEY)) this.scene.pause(GAME_SCENE_KEY);
  }

  private createSettlementOverlay(): void {
    this.settlementOverlay = this.add
      .rectangle(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, LOGICAL_WIDTH, LOGICAL_HEIGHT, 0x000000, 0.72)
      .setDepth(70)
      .setVisible(false);
    this.settlementContainer = this.add.container(0, 0).setDepth(71).setVisible(false);
    const textStyle = { fontFamily: 'monospace', fontSize: '17px', color: '#e8f1ff' } as const;
    this.settlementContainer.add(
      this.add.rectangle(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, 440, 360, 0x0c141d, 0.98)
        .setStrokeStyle(2, 0xc7a34a, 1),
    );
    this.settlementTitle = this.add
      .text(LOGICAL_WIDTH / 2, 142, '第一层完成', {
        fontFamily: 'monospace', fontSize: '32px', color: '#ffd166', fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.settlementBoss = this.add.text(LOGICAL_WIDTH / 2, 205, '', textStyle).setOrigin(0.5);
    this.settlementStats = this.add.text(LOGICAL_WIDTH / 2, 254, '', textStyle).setOrigin(0.5);
    this.settlementTime = this.add.text(LOGICAL_WIDTH / 2, 303, '', textStyle).setOrigin(0.5);
    this.settlementHint = this.add
      .text(LOGICAL_WIDTH / 2, 378, 'Enter 返回标题', {
        fontFamily: 'monospace', fontSize: '18px', color: '#ffd166', fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.settlementContainer.add([
      this.settlementTitle,
      this.settlementBoss,
      this.settlementStats,
      this.settlementTime,
      this.settlementHint,
    ]);
  }

  private showSettlementOverlay(): void {
    this.pauseGame();
    this.settlementOpen = true;
    const data = settlementHudData(this.runState.progress.snapshot(), this.runState.elapsedMs);
    this.settlementBoss.setText(`Boss 已击败：${data.bossDefeated ? '是' : '否'}`);
    this.settlementStats.setText(`击杀 ${data.kills}  ·  资源 ${data.resources}  ·  点数 ${data.points}`);
    this.settlementTime.setText(`用时 ${formatElapsedTime(data.elapsedMs)}`);
    this.settlementOverlay.setVisible(true);
    this.settlementContainer.setVisible(true);
    this.registry.set(DEMO_UI_KEYS.settlementOpen, true);
  }

  private hideSettlementOverlay(): void {
    this.settlementOpen = false;
    this.settlementOverlay.setVisible(false);
    this.settlementContainer.setVisible(false);
    this.registry.set(DEMO_UI_KEYS.settlementOpen, false);
  }

  private createTutorialHint(): void {
    const x = (LOGICAL_WIDTH - TUTORIAL_WIDTH) / 2;
    const y = 392;
    const background = this.add
      .rectangle(0, 0, TUTORIAL_WIDTH, TUTORIAL_HEIGHT, 0x0c141d, 0.94)
      .setStrokeStyle(2, 0xc7a34a, 1)
      .setOrigin(0);
    this.tutorialText = this.add.text(20, 10, '', {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: '#e8f1ff',
      wordWrap: { width: TUTORIAL_WIDTH - 100 },
    });
    const close = this.add
      .text(TUTORIAL_WIDTH - 22, 10, '×', {
        fontFamily: 'monospace', fontSize: '22px', color: '#ffd166',
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    close.on('pointerdown', () => {
      if (this.tutorialHint !== null) this.dismissedTutorialHint = this.tutorialHint;
      this.hideTutorialHint();
    });
    const controls = this.add.text(20, TUTORIAL_HEIGHT - 20, '完成全部步骤后到出口按 E 回标题 · Esc 暂停菜单可「返回标题」提前离开', {
      fontFamily: 'monospace', fontSize: '11px', color: '#8aa0bb',
    });
    this.tutorialContainer = this.add
      .container(x, y, [background, this.tutorialText, close, controls])
      .setDepth(18)
      .setVisible(false);
  }

  private updateTutorialHint(deltaMs: number): void {
    const hint = this.runState.flow.mode === 'tutorial'
      ? this.registry.get('scene.tutorialHint')
      : null;
    const text = typeof hint === 'string' && hint.trim().length > 0 ? hint : null;
    if (text === null) {
      this.tutorialHint = null;
      this.dismissedTutorialHint = null;
      this.tutorialVisibleMs = 0;
      this.hideTutorialHint();
      return;
    }
    if (text !== this.tutorialHint) {
      this.tutorialHint = text;
      this.tutorialVisibleMs = 0;
    }
    if (text === this.dismissedTutorialHint) {
      this.hideTutorialHint();
      return;
    }
    this.tutorialVisibleMs += Math.max(0, deltaMs);
    const alpha = tutorialHintAlpha(this.tutorialVisibleMs);
    this.tutorialText.setText(text);
    this.tutorialContainer.setAlpha(alpha).setVisible(alpha > 0);
    this.registry.set(DEMO_UI_KEYS.tutorialVisible, alpha > 0);
    if (alpha <= 0) this.tutorialVisibleMs = TUTORIAL_HINT_HOLD_MS + TUTORIAL_HINT_FADE_MS;
  }

  private hideTutorialHint(): void {
    this.tutorialVisibleMs = 0;
    if (this.tutorialContainer) this.tutorialContainer.setVisible(false).setAlpha(1);
    this.registry.set(DEMO_UI_KEYS.tutorialVisible, false);
  }

  /**
   * I12：长按 R 按满或暂停菜单「重新开始」立即执行。RunState.restartRun 保持模式、换新种子并重建初始库存/生命/进度；
   * GameScene 先 stop（shutdown 里取消两段式预备、恢复慢动作、解绑输入/事件、销毁音频）再 launch 新局。
   */
  private restartRun(): void {
    // 先在 GameScene 仍存活时取消两段式预备（恢复倍率、清指示线），再重建本局状态并重启场景。
    this.game.events.emit(AIM_CANCEL_EVENT, 'restart');
    if (this.runState.restartRun() === null) return;
    this.inventoryRevision = -1;
    this.hideDeathOverlay();
    this.hideSettlementOverlay();
    this.closeInventoryWithoutResume();
    this.setPauseMenuVisible(false);
    this.inventoryListIndex = 0;
    this.selectedRecipeIndex = 0;
    this.wheelAccumulator = 0;
    this.hideTutorialHint();
    this.registry.set(DEMO_UI_KEYS.selectedRecipe, 0);
    this.refreshHud();
    this.refreshHealthHud();
    this.scene.stop(GAME_SCENE_KEY);
    // ScenePlugin.start 会关闭调用方 UIScene，必须用 launch 保持 HUD 存活。
    this.scene.launch(GAME_SCENE_KEY);
  }

  private returnToTitle(): void {
    if (this.runState.flow.mode === 'title') return;
    this.game.events.emit(AIM_CANCEL_EVENT, 'exit');
    this.runState.flow.returnToTitle();
    this.registry.set('scene.tutorialHint', null);
    this.registry.set('ui.active', false);
    this.closeInventoryWithoutResume();
    this.setPauseMenuVisible(false);
    this.hideDeathOverlay();
    this.hideSettlementOverlay();
    this.hideTutorialHint();
    this.scene.stop(GAME_SCENE_KEY);
    this.scene.stop(UI_SCENE_KEY);
    this.scene.start(TITLE_SCENE_KEY);
  }

  private createInventoryPanel(): void {
    this.overlay = this.add
      .rectangle(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, LOGICAL_WIDTH, LOGICAL_HEIGHT, 0x000000, 0.55)
      .setDepth(20)
      .setVisible(false);
    this.panelGraphics = this.add.graphics().setDepth(21).setVisible(false);
    this.listGraphics = this.add.graphics().setDepth(22).setVisible(false);

    this.panelGraphics.fillStyle(0x0c141d, 0.98);
    this.panelGraphics.fillRoundedRect(PANEL_X, PANEL_Y, PANEL_WIDTH, PANEL_HEIGHT, 12);
    this.panelGraphics.lineStyle(2, 0x4f6680, 1);
    this.panelGraphics.strokeRoundedRect(PANEL_X, PANEL_Y, PANEL_WIDTH, PANEL_HEIGHT, 12);
    this.panelGraphics.lineStyle(1, 0x2a3b4d, 1);
    this.panelGraphics.lineBetween(PANEL_X + 16, PANEL_Y + 64, PANEL_X + PANEL_WIDTH - 16, PANEL_Y + 64);
    this.panelGraphics.lineBetween(CRAFT_X - 20, PANEL_Y + 78, CRAFT_X - 20, PANEL_Y + PANEL_HEIGHT - 44);

    this.panelTitle = this.add
      .text(PANEL_X + 20, PANEL_Y + 14, '背包 / 制作（已暂停）', {
        fontFamily: 'monospace', fontSize: '20px', color: '#e8f1ff', fontStyle: 'bold',
      })
      .setDepth(23)
      .setVisible(false);
    this.panelHint = this.add
      .text(PANEL_X + 20, PANEL_Y + 42, '↑/↓/滚轮 道具 · 1-6 放入/替换 · C 配方 · Enter 制作 · H 回血 · Tab/Esc 关闭', {
        fontFamily: 'monospace', fontSize: '11px', color: '#8aa0bb',
      })
      .setDepth(23)
      .setVisible(false);
    this.panelStatus = this.add
      .text(PANEL_X + 20, PANEL_Y + PANEL_HEIGHT - 28, '', {
        fontFamily: 'monospace', fontSize: '12px', color: '#8aa0bb',
      })
      .setDepth(25)
      .setVisible(false);
    this.inventoryEmpty = this.add
      .text(LIST_ROW_LEFT + 12, LIST_TOP + 16, '背包为空', {
        fontFamily: 'monospace', fontSize: '13px', color: '#6f8093',
      })
      .setDepth(23)
      .setVisible(false);
    this.craftTitle = this.add
      .text(CRAFT_X, PANEL_Y + 77, '制作', {
        fontFamily: 'monospace', fontSize: '16px', color: '#ffd166', fontStyle: 'bold',
      })
      .setDepth(25)
      .setVisible(false);
    this.craftPoints = this.add
      .text(CRAFT_X + CRAFT_WIDTH, PANEL_Y + 79, '', {
        fontFamily: 'monospace', fontSize: '12px', color: '#ffd166',
      })
      .setOrigin(1, 0)
      .setDepth(25)
      .setVisible(false);
    this.craftHint = this.add
      .text(CRAFT_X, HEAL_BUTTON_TOP + HEAL_BUTTON_HEIGHT + 6, 'C 循环选择 · Enter / 点击制作', {
        fontFamily: 'monospace', fontSize: '11px', color: '#8aa0bb',
      })
      .setDepth(25)
      .setVisible(false);

    for (let index = 0; index < LIST_MAX_ROWS; index += 1) {
      const rowY = LIST_TOP + index * LIST_ROW_HEIGHT;
      this.listIcons.push(
        this.add
          .image(LIST_ROW_LEFT + 18, rowY + LIST_ROW_HEIGHT / 2, '__DEFAULT')
          .setDisplaySize(20, 20)
          .setDepth(23)
          .setVisible(false),
      );
      this.listNames.push(
        this.add
          .text(LIST_ROW_LEFT + 38, rowY + LIST_ROW_HEIGHT / 2, '', {
            fontFamily: 'monospace', fontSize: '13px', color: '#e8f1ff',
          })
          .setOrigin(0, 0.5)
          .setDepth(23)
          .setVisible(false),
      );
      this.listQuantities.push(
        this.add
          .text(LIST_ROW_LEFT + LIST_ROW_WIDTH - 100, rowY + LIST_ROW_HEIGHT / 2, '', {
            fontFamily: 'monospace', fontSize: '12px', color: '#b9c9db',
          })
          .setOrigin(1, 0.5)
          .setDepth(23)
          .setVisible(false),
      );
      this.listAssignments.push(
        this.add
          .text(LIST_ROW_LEFT + LIST_ROW_WIDTH - 12, rowY + LIST_ROW_HEIGHT / 2, '', {
            fontFamily: 'monospace', fontSize: '12px', color: '#6f8093',
          })
          .setOrigin(1, 0.5)
          .setDepth(23)
          .setVisible(false),
      );
    }

    for (let index = 0; index < DEMO_PROGRESSION_CONFIG.recipes.length; index += 1) {
      const recipe = DEMO_PROGRESSION_CONFIG.recipes[index]!;
      const background = this.add
        .rectangle(0, 0, CRAFT_WIDTH, CRAFT_ROW_HEIGHT, 0x182431, 1)
        .setOrigin(0)
        .setStrokeStyle(1, 0x3a4a5a, 1)
        .setInteractive({ useHandCursor: true });
      const icon = this.add.image(11, CRAFT_ROW_HEIGHT / 2, '__DEFAULT').setDisplaySize(16, 16);
      const definition = ITEM_CATALOG.get(recipe.itemId);
      const name = this.add.text(24, CRAFT_ROW_HEIGHT / 2, definition?.name ?? recipe.itemId, {
        fontFamily: 'monospace', fontSize: '12px', color: '#e8f1ff',
      }).setOrigin(0, 0.5);
      const quantity = this.add.text(CRAFT_WIDTH - 66, CRAFT_ROW_HEIGHT / 2, `×${recipe.quantity}`, {
        fontFamily: 'monospace', fontSize: '11px', color: '#8aa0bb',
      }).setOrigin(1, 0.5);
      const cost = this.add.text(CRAFT_WIDTH - 8, CRAFT_ROW_HEIGHT / 2, `${recipe.cost} 点`, {
        fontFamily: 'monospace', fontSize: '12px', color: '#ffd166',
      }).setOrigin(1, 0.5);
      const container = this.add
        .container(CRAFT_X, CRAFT_TOP + index * (CRAFT_ROW_HEIGHT + CRAFT_ROW_GAP), [
          background, icon, name, quantity, cost,
        ])
        .setDepth(24)
        .setVisible(false);
      background.on('pointerdown', () => this.craftRecipe(index));
      this.recipeViews.push({ container, background, icon, name, quantity, cost });
    }

    // I15：回血药剂只在背包中使用（设计 1.1 §13#1）：H 或点击此按钮；满血/没有药剂时不消耗。
    this.healButton = this.add
      .rectangle(CRAFT_X, HEAL_BUTTON_TOP, CRAFT_WIDTH, HEAL_BUTTON_HEIGHT, 0x1d3326, 1)
      .setOrigin(0)
      .setStrokeStyle(1, 0x4fd18b, 1)
      .setDepth(24)
      .setVisible(false)
      .setInteractive({ useHandCursor: true });
    this.healButton.on('pointerdown', () => this.useHealing());
    this.healText = this.add
      .text(CRAFT_X + CRAFT_WIDTH / 2, HEAL_BUTTON_TOP + HEAL_BUTTON_HEIGHT / 2, '', {
        fontFamily: 'monospace', fontSize: '12px', color: '#8ef0b0',
      })
      .setOrigin(0.5)
      .setDepth(25)
      .setVisible(false);
  }

  private createKeys(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;
    keyboard.addCapture(OWNED_KEY_CODES);
    this.tabKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.TAB);
    this.escKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.upKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.UP);
    this.downKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN);
    this.qKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.Q);
    this.rKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.enterKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
    this.cKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.C);
    this.hKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.H);
    this.digitKeys = DIGIT_KEY_CODES.map((code) => keyboard.addKey(code));
  }

  private createWheelInput(): void {
    const canvas = this.game.canvas;
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      canvas.removeEventListener('wheel', this.handleWheel);
    });
  }

  private readonly cleanupInput = (): void => {
    const canvas = this.game.canvas;
    canvas.removeEventListener('wheel', this.handleWheel);
    const keyboard = this.input.keyboard;
    if (!keyboard) return;
    keyboard.removeCapture(OWNED_KEY_CODES);
    for (const key of [
      this.tabKey,
      this.escKey,
      this.upKey,
      this.downKey,
      this.qKey,
      this.rKey,
      this.enterKey,
      this.cKey,
      this.hKey,
      ...this.digitKeys,
    ]) {
      if (key) keyboard.removeKey(key);
    }
    this.tabKey = null;
    this.escKey = null;
    this.upKey = null;
    this.downKey = null;
    this.qKey = null;
    this.rKey = null;
    this.enterKey = null;
    this.cKey = null;
    this.hKey = null;
    this.digitKeys = [];
    this.restartHold.reset();
    this.resetRestartHold();
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    if (this.pauseOpen || this.deathOpen || this.runState.flow.mode === 'settlement') return;
    const delta = normalizedWheelDelta(event);
    if (delta === 0) return;

    const direction: 1 | -1 = delta > 0 ? 1 : -1;
    if (this.wheelAccumulator * direction < 0) this.wheelAccumulator = 0;
    this.wheelAccumulator += delta;
    if (Math.abs(this.wheelAccumulator) < WHEEL_STEP_THRESHOLD) return;

    this.wheelAccumulator = 0;
    if (this.inventoryOpen) {
      this.moveListSelection(direction);
    } else {
      this.runState.inventory.cycleSlot(direction);
      this.refreshHud();
    }
  };

  private refreshHud(): void {
    const inventory = this.runState.inventory;
    const slots = inventory.slots;
    const left = slotsLeft(inventory.slotCount);
    const panelLeft = weaponPanelLeft(inventory.slotCount);
    const selected = inventory.selectedSlotIndex;

    this.hudGraphics.clear();
    for (let index = 0; index < inventory.slotCount; index += 1) {
      const slotLeft = left + index * (SLOT_SIZE + SLOT_GAP);
      const itemId = slots[index] ?? null;
      this.hudGraphics.fillStyle(itemId ? 0x1a2430 : 0x111821, 0.9);
      this.hudGraphics.fillRoundedRect(slotLeft, SLOT_TOP, SLOT_SIZE, SLOT_SIZE, 6);
      this.hudGraphics.lineStyle(
        index === selected ? 3 : 1,
        index === selected ? 0xffd166 : 0x3a4a5a,
        1,
      );
      this.hudGraphics.strokeRoundedRect(
        slotLeft + 0.5,
        SLOT_TOP + 0.5,
        SLOT_SIZE - 1,
        SLOT_SIZE - 1,
        6,
      );

      const icon = this.slotIcons[index];
      const number = this.slotNumbers[index];
      const count = this.slotCounts[index];
      if (number) number.setColor(index === selected ? '#ffd166' : '#8aa0bb');
      if (itemId) {
        const item = ITEM_CATALOG.get(itemId);
        if (icon) this.applyIcon(icon, item?.icon_asset_id, 28);
        count?.setText(`x${inventory.quantityOf(itemId)}`).setVisible(true);
      } else {
        icon?.setVisible(false);
        count?.setText('').setVisible(false);
      }
    }

    this.hudGraphics.fillStyle(0x111821, 0.9);
    this.hudGraphics.fillRoundedRect(panelLeft, SLOT_TOP, 166, SLOT_SIZE, 6);
    this.hudGraphics.lineStyle(1, 0x3a4a5a, 1);
    this.hudGraphics.strokeRoundedRect(panelLeft + 0.5, SLOT_TOP + 0.5, 165, SLOT_SIZE - 1, 6);

    const weapon = WEAPON_CATALOG.get(inventory.currentWeapon);
    this.applyIcon(this.weaponIcon, weapon?.icon_asset_id, 28);
    this.weaponName.setText(weapon?.name ?? inventory.currentWeapon);

    this.registry.set('ui.currentWeapon', inventory.currentWeapon);
    this.registry.set('ui.selectedSlot', selected);
  }

  private syncInventoryRevision(): void {
    const revision = this.runState.inventory.revision;
    if (revision === this.inventoryRevision) return;
    this.inventoryRevision = revision;
    this.refreshHud();
    if (this.inventoryOpen) this.refreshInventoryPanel();
  }

  /**
   * 背包列表：持有的物品＋「库存为 0 但仍有实例在场上」的保留物（I15：部署/可回收状态可读）。
   * 场上数据来自 GameScene 的 scene.fieldItems（暂停时冻结，与世界一致）。
   */
  private listEntries(): ListEntry[] {
    const inventory = this.runState.inventory;
    const entries: ListEntry[] = inventory.ownedItems.map((owned) => ({ ...owned }));
    const field = this.registry.get('scene.fieldItems');
    if (field !== null && typeof field === 'object') {
      for (const itemId of Object.keys(field as Record<string, unknown>)) {
        if (entries.some((entry) => entry.itemId === itemId)) continue;
        const state = fieldStateOf(field, itemId);
        if (state.recoverable + state.active > 0) entries.push({ itemId, quantity: 0 });
      }
    }
    return entries;
  }

  private refreshInventoryPanel(): void {
    const inventory = this.runState.inventory;
    const owned = this.listEntries();
    const field = this.registry.get('scene.fieldItems');
    if (owned.length === 0) {
      this.inventoryListIndex = 0;
    } else if (this.inventoryListIndex >= owned.length) {
      this.inventoryListIndex = owned.length - 1;
    }

    this.inventoryEmpty.setVisible(this.inventoryOpen && owned.length === 0);
    this.listGraphics.clear();
    const rows: Array<Record<string, unknown>> = [];
    for (let index = 0; index < LIST_MAX_ROWS; index += 1) {
      const rowY = LIST_TOP + index * LIST_ROW_HEIGHT;
      const icon = this.listIcons[index];
      const name = this.listNames[index];
      const quantity = this.listQuantities[index];
      const assignment = this.listAssignments[index];
      const ownedItem = owned[index];
      const visible = this.inventoryOpen && ownedItem !== undefined;
      icon?.setVisible(false);
      name?.setVisible(visible);
      quantity?.setVisible(visible);
      assignment?.setVisible(visible);
      if (!ownedItem) continue;

      if (visible && index === this.inventoryListIndex) {
        this.listGraphics.fillStyle(0x26384a, 0.95);
        this.listGraphics.fillRoundedRect(
          LIST_ROW_LEFT,
          rowY + 1,
          LIST_ROW_WIDTH,
          LIST_ROW_HEIGHT - 2,
          4,
        );
        this.listGraphics.lineStyle(1, 0xffd166, 0.9);
        this.listGraphics.strokeRoundedRect(
          LIST_ROW_LEFT + 0.5,
          rowY + 1.5,
          LIST_ROW_WIDTH - 1,
          LIST_ROW_HEIGHT - 3,
          4,
        );
      }

      const definition = ITEM_CATALOG.get(ownedItem.itemId);
      if (icon) this.applyIcon(icon, definition?.icon_asset_id, 18);
      name?.setText(definition?.name ?? ownedItem.itemId);
      const state = fieldStateOf(field, ownedItem.itemId);
      const fieldText = [
        state.recoverable > 0 ? `场上${state.recoverable}可回收` : '',
        state.active > 0 ? `使用中${state.active}` : '',
      ].filter((part) => part.length > 0).join(' ');
      quantity?.setText(fieldText ? `x${ownedItem.quantity} · ${fieldText}` : `x${ownedItem.quantity}`);
      const slot = inventory.slotIndexOf(ownedItem.itemId);
      const backpackOnly = !inventory.isSlottable(ownedItem.itemId);
      const assignmentText = backpackOnly
        ? '背包内 H 使用'
        : ownedItem.quantity === 0
          ? '在场上'
          : slot >= 0 ? `快捷格 ${slot + 1}` : '未装入';
      assignment?.setText(assignmentText);
      assignment?.setColor(backpackOnly ? '#8ef0b0' : slot >= 0 ? '#ffd166' : '#6f8093');
      rows.push({
        itemId: ownedItem.itemId,
        quantity: ownedItem.quantity,
        recoverable: state.recoverable,
        active: state.active,
        assignment: assignmentText,
      });
    }
    this.registry.set('ui.inventoryRows', rows);
  }

  private refreshCraftingPanel(): void {
    const points = this.runState.progress.points;
    this.craftPoints.setText(`点数 ${points}`);
    this.registry.set(DEMO_UI_KEYS.selectedRecipe, this.selectedRecipeIndex);
    for (let index = 0; index < this.recipeViews.length; index += 1) {
      const view = this.recipeViews[index]!;
      const recipe = DEMO_PROGRESSION_CONFIG.recipes[index]!;
      const selected = index === this.selectedRecipeIndex;
      const affordable = points >= recipe.cost;
      view.container.setVisible(this.inventoryOpen);
      view.background.setFillStyle(selected ? 0x2b3b43 : 0x182431, 1);
      view.background.setStrokeStyle(selected ? 2 : 1, selected ? 0xffd166 : 0x3a4a5a, 1);
      view.cost.setColor(affordable ? '#ffd166' : '#ff9f7a');
      const definition = ITEM_CATALOG.get(recipe.itemId);
      this.applyIcon(view.icon, definition?.icon_asset_id, 16);
    }
    const health = this.runState.health;
    const owned = this.runState.inventory.quantityOf(HEALING_ITEM_ID);
    const usable = owned > 0 && health.alive && health.hp < health.maxHp;
    this.healButton.setVisible(this.inventoryOpen);
    this.healText.setVisible(this.inventoryOpen);
    this.healButton.setFillStyle(usable ? 0x1d3326 : 0x182431, 1);
    this.healButton.setStrokeStyle(1, usable ? 0x4fd18b : 0x3a4a5a, 1);
    this.healText
      .setText(`使用回血药剂（H）+${HEALING_CONFIG.healHp}HP · 持有 ${owned}`)
      .setColor(usable ? '#8ef0b0' : '#6f8093');
  }

  private useHealing(): void {
    if (!this.inventoryOpen || this.pauseOpen) return;
    const result = useHealingFromInventory(this.runState, this.inventoryOpen);
    this.panelStatus.setColor(result.ok ? '#8ef0b0' : '#ff9f7a');
    this.panelStatus.setText(result.message);
    this.registry.set('ui.lastHealResult', result);
    this.refreshHealthHud();
    this.refreshHud();
    this.refreshInventoryPanel();
    this.refreshCraftingPanel();
  }

  private craftRecipe(index: number): void {
    if (!this.inventoryOpen || this.pauseOpen || !this.runState.health.alive) return;
    const recipe = DEMO_PROGRESSION_CONFIG.recipes[index];
    if (!recipe) return;
    this.selectedRecipeIndex = index;
    const result = craftFromInventory(
      this.runState,
      recipe.id,
      true,
      (itemId) => ITEM_CATALOG.get(itemId)?.name ?? itemId,
    );
    this.panelStatus.setColor(result.ok ? '#8ef0b0' : '#ff9f7a');
    this.panelStatus.setText(result.message);
    this.registry.set('ui.lastCraftResult', result);
    this.refreshHud();
    this.refreshInventoryPanel();
    this.refreshCraftingPanel();
  }

  private applyIcon(
    image: Phaser.GameObjects.Image,
    key: string | undefined,
    size: number,
  ): void {
    if (key && this.textures.exists(key)) {
      image.setTexture(key);
      image.setDisplaySize(size, size);
      image.setVisible(true);
    } else {
      image.setVisible(false);
    }
  }

  private toggleInventory(): void {
    if (this.inventoryOpen) this.closeInventory();
    else this.openInventory();
  }

  private openInventory(): void {
    if (!this.runState.health.alive || this.pauseOpen || this.runState.flow.mode === 'settlement') return;
    this.inventoryOpen = true;
    this.inventoryListIndex = 0;
    this.wheelAccumulator = 0;
    this.setInventoryVisible(true);
    this.panelStatus.setColor('#8aa0bb');
    this.panelStatus.setText('选择道具后按 1-6 放入或替换快捷格');
    this.refreshInventoryPanel();
    this.refreshCraftingPanel();
    // 先写 inventoryOpen 再暂停：GameScene 的 PAUSE 回调据此把取消预备的原因记为 inventory（I17）。
    this.registry.set(DEMO_UI_KEYS.inventoryOpen, true);
    this.pauseGame();
  }

  private closeInventory(): void {
    this.inventoryOpen = false;
    this.wheelAccumulator = 0;
    this.setInventoryVisible(false);
    this.registry.set(DEMO_UI_KEYS.inventoryOpen, false);
    if (!this.pauseOpen && this.runState.health.alive && this.runState.flow.mode !== 'settlement') {
      this.scene.resume(GAME_SCENE_KEY);
    }
    this.refreshHud();
  }

  private closeInventoryWithoutResume(): void {
    if (!this.inventoryOpen) return;
    this.inventoryOpen = false;
    this.wheelAccumulator = 0;
    this.setInventoryVisible(false);
    this.registry.set(DEMO_UI_KEYS.inventoryOpen, false);
  }

  private setInventoryVisible(visible: boolean): void {
    this.overlay.setVisible(visible);
    this.healButton.setVisible(visible);
    this.healText.setVisible(visible);
    this.panelGraphics.setVisible(visible);
    this.listGraphics.setVisible(visible);
    this.panelTitle.setVisible(visible);
    this.panelHint.setVisible(visible);
    this.panelStatus.setVisible(visible);
    this.craftTitle.setVisible(visible);
    this.craftPoints.setVisible(visible);
    this.craftHint.setVisible(visible);
    for (const view of this.recipeViews) view.container.setVisible(visible);
    if (visible) return;
    this.inventoryEmpty.setVisible(false);
    for (const icon of this.listIcons) icon.setVisible(false);
    for (const name of this.listNames) name.setVisible(false);
    for (const quantity of this.listQuantities) quantity.setVisible(false);
    for (const assignment of this.listAssignments) assignment.setVisible(false);
  }

  private moveListSelection(direction: -1 | 1): void {
    const owned = this.listEntries();
    if (owned.length === 0) return;
    const next = Math.max(0, Math.min(owned.length - 1, this.inventoryListIndex + direction));
    if (next !== this.inventoryListIndex) {
      this.inventoryListIndex = next;
      this.refreshInventoryPanel();
    }
  }

  private assignSelectedItem(slotIndex: number): void {
    const inventory = this.runState.inventory;
    const owned = this.listEntries();
    const selected = owned[this.inventoryListIndex];
    if (!selected) {
      this.panelStatus.setColor('#ff9f7a');
      this.panelStatus.setText('没有可分配的道具');
      return;
    }
    if (selected.quantity <= 0) {
      this.panelStatus.setColor('#ff9f7a');
      this.panelStatus.setText('该道具在场上，靠近后按 E 回收才能放入快捷格');
      return;
    }

    const currentItemId = inventory.slots[slotIndex] ?? null;
    const result =
      currentItemId === null
        ? inventory.assignItemToSlot(selected.itemId, slotIndex)
        : inventory.replaceItemInSlot(selected.itemId, slotIndex);
    if (result.ok) {
      this.panelStatus.setColor('#8ef0b0');
      this.panelStatus.setText(
        currentItemId === null
          ? `已放入快捷格 ${slotIndex + 1}`
          : `已替换快捷格 ${slotIndex + 1}`,
      );
      this.refreshHud();
    } else {
      this.panelStatus.setColor('#ff9f7a');
      this.panelStatus.setText(failureText(result.reason, slotIndex));
    }
    this.refreshInventoryPanel();
  }
}
