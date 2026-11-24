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
import { GAME_SCENE_KEY } from './GameScene';

export const UI_SCENE_KEY = 'UIScene';

const SLOT_SIZE = 44;
const SLOT_GAP = 6;
const SLOT_TOP = 506;
const PANEL_WIDTH = 560;
const PANEL_HEIGHT = 460;
const PANEL_X = (LOGICAL_WIDTH - PANEL_WIDTH) / 2;
const PANEL_Y = 24;
const LIST_ROW_HEIGHT = 26;
const LIST_ROW_LEFT = PANEL_X + 20;
const LIST_ROW_WIDTH = PANEL_WIDTH - 40;
const LIST_TOP = PANEL_Y + 78;
const LIST_MAX_ROWS = Math.floor((PANEL_Y + PANEL_HEIGHT - 44 - LIST_TOP) / LIST_ROW_HEIGHT);
const WHEEL_STEP_THRESHOLD = 80;
const HP_BAR_WIDTH = 200;
const HP_BAR_HEIGHT = 22;
const HP_BAR_X = LOGICAL_WIDTH - 16 - HP_BAR_WIDTH;
const HP_BAR_Y = 14;

const DIGIT_KEY_CODES = [
  Phaser.Input.Keyboard.KeyCodes.ONE,
  Phaser.Input.Keyboard.KeyCodes.TWO,
  Phaser.Input.Keyboard.KeyCodes.THREE,
  Phaser.Input.Keyboard.KeyCodes.FOUR,
  Phaser.Input.Keyboard.KeyCodes.FIVE,
  Phaser.Input.Keyboard.KeyCodes.SIX,
];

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

  private hudGraphics!: Phaser.GameObjects.Graphics;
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
  private deathOpen = false;

  private overlay!: Phaser.GameObjects.Rectangle;
  private panelGraphics!: Phaser.GameObjects.Graphics;
  private listGraphics!: Phaser.GameObjects.Graphics;
  private panelTitle!: Phaser.GameObjects.Text;
  private panelHint!: Phaser.GameObjects.Text;
  private panelStatus!: Phaser.GameObjects.Text;
  private listIcons: Phaser.GameObjects.Image[] = [];
  private listNames: Phaser.GameObjects.Text[] = [];
  private listQuantities: Phaser.GameObjects.Text[] = [];
  private listAssignments: Phaser.GameObjects.Text[] = [];

  private tabKey: Phaser.Input.Keyboard.Key | null = null;
  private escKey: Phaser.Input.Keyboard.Key | null = null;
  private upKey: Phaser.Input.Keyboard.Key | null = null;
  private downKey: Phaser.Input.Keyboard.Key | null = null;
  private qKey: Phaser.Input.Keyboard.Key | null = null;
  private rKey: Phaser.Input.Keyboard.Key | null = null;
  private enterKey: Phaser.Input.Keyboard.Key | null = null;
  private digitKeys: Phaser.Input.Keyboard.Key[] = [];

  constructor(runState: RunState) {
    super(UI_SCENE_KEY);
    this.runState = runState;
  }

  create(): void {
    this.createHud();
    this.createHealthHud();
    this.createInventoryPanel();
    this.createDeathOverlay();
    this.createKeys();
    this.createWheelInput();
    this.refreshHud();
    this.refreshHealthHud();
    this.registry.set('ui.inventoryOpen', false);
    this.registry.set('ui.deathOpen', false);
  }

  override update(): void {
    this.refreshHealthHud();
    this.syncInventoryRevision();

    if (!this.runState.health.alive) {
      if (!this.deathOpen) this.showDeathOverlay();
      if (this.rKey && Phaser.Input.Keyboard.JustDown(this.rKey)) {
        this.restartRun();
      } else if (this.enterKey && Phaser.Input.Keyboard.JustDown(this.enterKey)) {
        this.restartRun();
      }
      return;
    }
    if (this.deathOpen) this.hideDeathOverlay();

    if (!this.tabKey) return;

    if (Phaser.Input.Keyboard.JustDown(this.tabKey)) {
      this.toggleInventory();
      return;
    }

    if (this.inventoryOpen) {
      if (this.escKey && Phaser.Input.Keyboard.JustDown(this.escKey)) {
        this.closeInventory();
        return;
      }
      if (this.upKey && Phaser.Input.Keyboard.JustDown(this.upKey)) {
        this.moveListSelection(-1);
      }
      if (this.downKey && Phaser.Input.Keyboard.JustDown(this.downKey)) {
        this.moveListSelection(1);
      }
      for (let index = 0; index < this.digitKeys.length; index += 1) {
        const key = this.digitKeys[index];
        if (key && Phaser.Input.Keyboard.JustDown(key)) {
          this.assignSelectedItem(index);
        }
      }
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
  }

  private createHud(): void {
    const inventory = this.runState.inventory;
    const left = slotsLeft(inventory.slotCount);
    const panelLeft = weaponPanelLeft(inventory.slotCount);
    this.hudGraphics = this.add.graphics().setDepth(30);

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
        'Tab 背包  Q 切换武器  1-6/滚轮 选格  左键攻击  右键投掷/放置/吸引/抓钩/食用  E 给发射器装填',
        {
          fontFamily: 'monospace',
          fontSize: '11px',
          color: '#6f8093',
        },
      )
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

  private createDeathOverlay(): void {
    const centerX = LOGICAL_WIDTH / 2;
    const centerY = LOGICAL_HEIGHT / 2;
    this.deathOverlay = this.add
      .rectangle(centerX, centerY, LOGICAL_WIDTH, LOGICAL_HEIGHT, 0x000000, 0.62)
      .setDepth(60)
      .setVisible(false);
    this.deathPanel = this.add
      .rectangle(centerX, centerY, 380, 168, 0x0c141d, 0.98)
      .setStrokeStyle(2, 0x8a3b3b, 1)
      .setDepth(61)
      .setVisible(false);
    this.deathTitle = this.add
      .text(centerX, centerY - 30, '失败', {
        fontFamily: 'monospace',
        fontSize: '38px',
        color: '#ff7a7a',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(62)
      .setVisible(false);
    this.deathHint = this.add
      .text(centerX, centerY + 32, 'R / Enter 重新开始', {
        fontFamily: 'monospace',
        fontSize: '15px',
        color: '#e8f1ff',
      })
      .setOrigin(0.5)
      .setDepth(62)
      .setVisible(false);
  }

  private showDeathOverlay(): void {
    this.deathOpen = true;
    this.deathOverlay.setVisible(true);
    this.deathPanel.setVisible(true);
    this.deathTitle.setVisible(true);
    this.deathHint.setVisible(true);
    this.registry.set('ui.deathOpen', true);
  }

  private hideDeathOverlay(): void {
    this.deathOpen = false;
    this.deathOverlay.setVisible(false);
    this.deathPanel.setVisible(false);
    this.deathTitle.setVisible(false);
    this.deathHint.setVisible(false);
    this.registry.set('ui.deathOpen', false);
  }

  private restartRun(): void {
    this.runState.reset();
    this.inventoryRevision = -1;
    this.hideDeathOverlay();
    this.inventoryOpen = false;
    this.inventoryListIndex = 0;
    this.wheelAccumulator = 0;
    this.setInventoryVisible(false);
    this.registry.set('ui.inventoryOpen', false);
    this.refreshHud();
    this.refreshHealthHud();
    this.scene.stop(GAME_SCENE_KEY);
    // ScenePlugin.start 会关闭调用方 UIScene，必须用 launch 保持 HUD 存活。
    this.scene.launch(GAME_SCENE_KEY);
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

    this.panelTitle = this.add
      .text(PANEL_X + 20, PANEL_Y + 16, '背包（已暂停）', {
        fontFamily: 'monospace',
        fontSize: '20px',
        color: '#e8f1ff',
        fontStyle: 'bold',
      })
      .setDepth(23)
      .setVisible(false);
    this.panelHint = this.add
      .text(PANEL_X + 20, PANEL_Y + 44, '↑/↓/滚轮 选择 · 1-6 放入/替换快捷格 · Tab/Esc 关闭', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#8aa0bb',
      })
      .setDepth(23)
      .setVisible(false);
    this.panelStatus = this.add
      .text(PANEL_X + 20, PANEL_Y + PANEL_HEIGHT - 30, '', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#8aa0bb',
      })
      .setDepth(23)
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
            fontFamily: 'monospace',
            fontSize: '13px',
            color: '#e8f1ff',
          })
          .setOrigin(0, 0.5)
          .setDepth(23)
          .setVisible(false),
      );
      this.listQuantities.push(
        this.add
          .text(LIST_ROW_LEFT + LIST_ROW_WIDTH - 100, rowY + LIST_ROW_HEIGHT / 2, '', {
            fontFamily: 'monospace',
            fontSize: '12px',
            color: '#b9c9db',
          })
          .setOrigin(1, 0.5)
          .setDepth(23)
          .setVisible(false),
      );
      this.listAssignments.push(
        this.add
          .text(LIST_ROW_LEFT + LIST_ROW_WIDTH - 12, rowY + LIST_ROW_HEIGHT / 2, '', {
            fontFamily: 'monospace',
            fontSize: '12px',
            color: '#6f8093',
          })
          .setOrigin(1, 0.5)
          .setDepth(23)
          .setVisible(false),
      );
    }
  }

  private createKeys(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;

    keyboard.addCapture([
      Phaser.Input.Keyboard.KeyCodes.TAB,
      Phaser.Input.Keyboard.KeyCodes.ESC,
      Phaser.Input.Keyboard.KeyCodes.UP,
      Phaser.Input.Keyboard.KeyCodes.DOWN,
      Phaser.Input.Keyboard.KeyCodes.Q,
      Phaser.Input.Keyboard.KeyCodes.R,
      Phaser.Input.Keyboard.KeyCodes.ENTER,
      ...DIGIT_KEY_CODES,
    ]);
    this.tabKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.TAB);
    this.escKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.upKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.UP);
    this.downKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN);
    this.qKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.Q);
    this.rKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.enterKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
    this.digitKeys = DIGIT_KEY_CODES.map((code) => keyboard.addKey(code));
  }

  private createWheelInput(): void {
    const canvas = this.game.canvas;
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      canvas.removeEventListener('wheel', this.handleWheel);
    });
  }

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const delta = normalizedWheelDelta(event);
    if (delta === 0) return;

    const direction: 1 | -1 = delta > 0 ? 1 : -1;
    if (this.wheelAccumulator * direction < 0) {
      this.wheelAccumulator = 0;
    }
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
    if (this.inventoryOpen) {
      this.closeInventory();
    } else {
      this.openInventory();
    }
  }

  private openInventory(): void {
    if (!this.runState.health.alive) return;
    this.inventoryOpen = true;
    this.inventoryListIndex = 0;
    this.wheelAccumulator = 0;
    this.setInventoryVisible(true);
    this.panelStatus.setColor('#8aa0bb');
    this.panelStatus.setText('选择道具后按 1-6 放入或替换快捷格');
    this.refreshInventoryPanel();
    this.scene.pause(GAME_SCENE_KEY);
    this.registry.set('ui.inventoryOpen', true);
  }

  private closeInventory(): void {
    this.inventoryOpen = false;
    this.wheelAccumulator = 0;
    this.setInventoryVisible(false);
    this.scene.resume(GAME_SCENE_KEY);
    this.refreshHud();
    this.registry.set('ui.inventoryOpen', false);
  }

  private setInventoryVisible(visible: boolean): void {
    this.overlay.setVisible(visible);
    this.panelGraphics.setVisible(visible);
    this.listGraphics.setVisible(visible);
    this.panelTitle.setVisible(visible);
    this.panelHint.setVisible(visible);
    this.panelStatus.setVisible(visible);
    if (visible) return;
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
