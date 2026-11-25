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
import {
  advanceRestartHold,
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
} from '../game/ui/demoHud';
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
const LIST_ROW_HEIGHT = 26;
const LIST_ROW_LEFT = PANEL_X + 20;
const LIST_ROW_WIDTH = 390;
const LIST_TOP = PANEL_Y + 78;
const LIST_MAX_ROWS = Math.floor((PANEL_Y + PANEL_HEIGHT - 44 - LIST_TOP) / LIST_ROW_HEIGHT);
const CRAFT_X = PANEL_X + 420;
const CRAFT_WIDTH = PANEL_WIDTH - 440;
const CRAFT_TOP = PANEL_Y + 100;
const CRAFT_ROW_HEIGHT = 48;
const CRAFT_ROW_GAP = 6;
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
  Phaser.Input.Keyboard.KeyCodes.N,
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
      return '未拥有该道具';
    case 'item_already_slotted':
      return '该道具已在快捷格中';
    case 'slot_occupied':
      return `快捷格 ${slotIndex + 1} 已占用，未替换`;
  }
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
  private bossGraphics!: Phaser.GameObjects.Graphics;
  private bossText!: Phaser.GameObjects.Text;
  private healthGraphics!: Phaser.GameObjects.Graphics;
  private healthText!: Phaser.GameObjects.Text;
  private slotIcons: Phaser.GameObjects.Image[] = [];
  private slotNumbers: Phaser.GameObjects.Text[] = [];
  private slotCounts: Phaser.GameObjects.Text[] = [];
  private weaponIcon!: Phaser.GameObjects.Image;
  private weaponName!: Phaser.GameObjects.Text;

  private deathOverlay!: Phaser.GameObjects.Rectangle;
  private deathPanel!: Phaser.GameObjects.Rectangle;
  private deathTitle!: Phaser.GameObjects.Text;
  private deathHint!: Phaser.GameObjects.Text;
  private deathGraphics!: Phaser.GameObjects.Graphics;
  private deathOpen = false;
  private restartHolding = false;
  private restartHoldMs = 0;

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
  private nKey: Phaser.Input.Keyboard.Key | null = null;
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
    this.createHealthHud();
    this.createInventoryPanel();
    this.createDeathOverlay();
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

    if (!this.runState.health.alive) {
      this.closeInventoryWithoutResume();
      this.setPauseMenuVisible(false);
      this.showDeathOverlay();
      this.updateRestartHold(deltaMs);
      this.hideTutorialHint();
      return;
    }
    if (this.deathOpen) this.hideDeathOverlay();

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
      } else {
        for (let index = 0; index < this.digitKeys.length; index += 1) {
          const key = this.digitKeys[index];
          if (key && Phaser.Input.Keyboard.JustDown(key)) this.assignSelectedItem(index);
        }
      }
      return;
    }

    if (this.escKey && Phaser.Input.Keyboard.JustDown(this.escKey)) {
      this.openPauseMenu();
      return;
    }
    if (this.nKey && Phaser.Input.Keyboard.JustDown(this.nKey) && this.runState.flow.mode === 'tutorial') {
      this.skipTutorial();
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
        'Tab 背包  Q 切换武器  1-6/滚轮 选格  左键攻击  右键投掷/放置/吸引/抓钩/食用  E 给发射器装填  Esc 暂停',
        {
          fontFamily: 'monospace',
          fontSize: '10px',
          color: '#6f8093',
        },
      )
      .setDepth(32);
    this.add
      .text(16, LOGICAL_HEIGHT - 34, '背包：C 选择配方 · Enter 制作 · 点击配方制作    教学：N 跳过    死亡：长按 R 重新开始', {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#6f8093',
      })
      .setDepth(32);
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
    this.progressText.setText(
      `点数 ${progress.points}\n击杀 ${progress.kills} · 资源 ${progress.resources}`,
    );
    this.registry.set('ui.points', progress.points);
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

  private updateRestartHold(deltaMs: number): void {
    const holding = this.rKey?.isDown === true;
    if (!holding) {
      this.resetRestartHold();
      return;
    }
    if (!this.restartHolding) {
      this.restartHolding = true;
      this.restartHoldMs = 0;
    } else {
      const next = advanceRestartHold(this.restartHoldMs, deltaMs);
      this.restartHoldMs = next.heldMs;
      if (next.completed) {
        this.restartRun();
        return;
      }
    }
    this.registry.set(DEMO_UI_KEYS.restartHolding, this.restartHolding);
    this.registry.set(DEMO_UI_KEYS.restartHoldMs, this.restartHoldMs);
    this.drawDeathHold();
  }

  private resetRestartHold(): void {
    this.restartHolding = false;
    this.restartHoldMs = 0;
    this.registry.set(DEMO_UI_KEYS.restartHolding, false);
    this.registry.set(DEMO_UI_KEYS.restartHoldMs, 0);
    if (this.deathGraphics) this.drawDeathHold();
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
    this.tutorialText = this.add.text(20, 16, '', {
      fontFamily: 'monospace',
      fontSize: '15px',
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
    const controls = this.add.text(20, TUTORIAL_HEIGHT - 20, 'N 跳过教学并进入正式图', {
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

  private skipTutorial(): void {
    if (this.runState.flow.mode !== 'tutorial' || !this.runState.health.alive) return;
    this.runState.flow.completeTutorial(this.runState.nextRunSeed());
    this.registry.set('scene.tutorialHint', null);
    this.closeInventoryWithoutResume();
    this.setPauseMenuVisible(false);
    this.hideTutorialHint();
    this.scene.stop(GAME_SCENE_KEY);
    // 保留 UI 和教学所得；正式图由 GameScene 按 flow.mode 重建。
    this.scene.launch(GAME_SCENE_KEY);
  }

  private restartRun(): void {
    const mode = this.runState.flow.mode === 'layer_one' ? 'layer_one' : 'tutorial';
    this.runState.beginMode(mode, this.runState.nextRunSeed());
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
      .text(PANEL_X + 20, PANEL_Y + 42, '↑/↓/滚轮 道具 · 1-6 放入/替换 · C 配方 · Enter 制作 · Tab/Esc 关闭', {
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
      .text(CRAFT_X, PANEL_Y + PANEL_HEIGHT - 58, 'C 循环选择 · Enter / 点击制作', {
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
      const icon = this.add.image(22, CRAFT_ROW_HEIGHT / 2, '__DEFAULT').setDisplaySize(28, 28);
      const definition = ITEM_CATALOG.get(recipe.itemId);
      const name = this.add.text(44, 6, definition?.name ?? recipe.itemId, {
        fontFamily: 'monospace', fontSize: '13px', color: '#e8f1ff',
      });
      const quantity = this.add.text(44, 27, `数量 ${recipe.quantity}`, {
        fontFamily: 'monospace', fontSize: '11px', color: '#8aa0bb',
      });
      const cost = this.add.text(CRAFT_WIDTH - 10, CRAFT_ROW_HEIGHT / 2, `${recipe.cost} 点数`, {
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
    this.nKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.N);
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
      this.nKey,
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
    this.nKey = null;
    this.digitKeys = [];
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

  private refreshInventoryPanel(): void {
    const inventory = this.runState.inventory;
    const owned = inventory.ownedItems;
    if (owned.length === 0) {
      this.inventoryListIndex = 0;
    } else if (this.inventoryListIndex >= owned.length) {
      this.inventoryListIndex = owned.length - 1;
    }

    this.inventoryEmpty.setVisible(this.inventoryOpen && owned.length === 0);
    this.listGraphics.clear();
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
      if (icon) this.applyIcon(icon, definition?.icon_asset_id, 20);
      name?.setText(definition?.name ?? ownedItem.itemId);
      quantity?.setText(`x${ownedItem.quantity}`);
      const slot = inventory.slotIndexOf(ownedItem.itemId);
      assignment?.setText(slot >= 0 ? `快捷格 ${slot + 1}` : '未装入');
      assignment?.setColor(slot >= 0 ? '#ffd166' : '#6f8093');
    }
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
      this.applyIcon(view.icon, definition?.icon_asset_id, 28);
    }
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
    this.pauseGame();
    this.registry.set(DEMO_UI_KEYS.inventoryOpen, true);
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
    const owned = this.runState.inventory.ownedItems;
    if (owned.length === 0) return;
    const next = Math.max(0, Math.min(owned.length - 1, this.inventoryListIndex + direction));
    if (next !== this.inventoryListIndex) {
      this.inventoryListIndex = next;
      this.refreshInventoryPanel();
    }
  }

  private assignSelectedItem(slotIndex: number): void {
    const inventory = this.runState.inventory;
    const owned = inventory.ownedItems;
    const selected = owned[this.inventoryListIndex];
    if (!selected) {
      this.panelStatus.setColor('#ff9f7a');
      this.panelStatus.setText('没有可分配的道具');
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
