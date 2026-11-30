import Phaser from 'phaser';
import { UI_DEPTH } from '../game/depths';
import { FULLSCREEN_KEY_LABEL, toggleFullscreen } from '../game/fullscreen';
import {
  CAVE_COLORS,
  CAVE_TEXT,
  caveTextStyle,
  HOTBAR,
  HUD_LAYOUT,
  hotbarGeometry,
  objectiveDisplayText,
  STATUS_TEXT_WRAP,
} from '../game/ui/caveTheme';
import {
  addCrystal,
  addRockPanel,
  applyTextGlow,
  drawBar,
  drawLockShards,
  keycapTexture,
  minimapFrameTexture,
  rockPanelTexture,
  SKIN_PAD,
  strokeGlowRect,
} from '../ui/caveSkin';
import {
  ITEM_CATALOG,
  WEAPON_CATALOG,
} from '../game/inventory/defaultInventory';
import type {
  AssignItemFailure,
  ReplaceItemFailure,
} from '../game/inventory/InventoryState';
import type { RunState } from '../game/RunState';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, TILE_SIZE } from '../game/scaling';
import { DEMO_PROGRESSION_CONFIG, DEMO_TIMING_CONFIG } from '../game/progression/demoConfig';
import { AIM_CANCEL_EVENT } from '../game/interaction/aimPreparation';
import { ITEM_VISUAL_CONFIG } from '../systems/interaction/gadgetConfig';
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
import {
  buildExploredPixels,
  ExplorationGrid,
  isMinimapTerrain,
  MINIMAP_COLORS,
  MINIMAP_CONFIG,
  minimapMarker,
  type MinimapCell,
  type MinimapTerrain,
} from '../game/ui/minimap';
import { GAME_SCENE_KEY } from './GameScene';
import { MobileControls } from '../ui/mobileControls';
import {
  MOBILE_INTERACT_EVENT,
  MOBILE_ITEM_EVENT,
  MOBILE_MOVE_KEY,
  clearMobileUiPointers,
  isTouchMode,
  markMobileUiPointer,
} from '../systems/input/mobileInput';

export const UI_SCENE_KEY = 'UIScene';
const TITLE_SCENE_KEY = 'TitleScene';

/** 1.2 D 轻量：快捷栏几何集中在 caveTheme.HOTBAR（40px 晶槽、贴底 16px），= 484。 */
const SLOT_TOP = LOGICAL_HEIGHT - HOTBAR.bottomMargin - HOTBAR.slotSize;
const PANEL_WIDTH = 720;
const PANEL_HEIGHT = 452;
const PANEL_X = (LOGICAL_WIDTH - PANEL_WIDTH) / 2;
/**
 * 背包面板顶边。1.1 是 24（底边 484，离快捷栏 22）；540 高下 24 会让底边压住快捷栏 14px，
 * 而背包打开时快捷栏仍要可见（1-6 放入/替换），所以整体上移 18（与暂停/结算同幅度）→ 6，离快捷栏 4。
 */
const PANEL_Y = Math.min(24, SLOT_TOP - HOTBAR.shelfPadY - 6 - PANEL_HEIGHT);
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
/** E 提示底边：快捷栏岩架上方 8px。 */
const PROMPT_Y = SLOT_TOP - HOTBAR.shelfPadY - 8;
const WHEEL_STEP_THRESHOLD = 80;
/** 1.2：生命条在左上状态板第一行（红色，用户 19:37）。 */
const HP_BAR_X = HUD_LAYOUT.status.x + 12;
const HP_BAR_Y = HUD_LAYOUT.status.y + 10;
const HP_BAR_WIDTH = 140;
const HP_BAR_HEIGHT = 7;
const BOSS = HUD_LAYOUT.boss;
const BOSS_BAR_WIDTH = BOSS.width - 28;
const BOSS_BAR_HEIGHT = 6;
const BOSS_BAR_X = BOSS.x + 14;
const BOSS_BAR_Y = BOSS.y + 7;
const TUTORIAL_WIDTH = 720;
const TUTORIAL_HEIGHT = 88;
/** I12：非死亡状态下长按 R 的进度条（沿用死亡界面进度条的程序化样式；位置为视觉占位，待用户确认）。 */
const RESTART_HUD_WIDTH = HUD_LAYOUT.restart.width - 24;
const RESTART_HUD_Y = HUD_LAYOUT.restart.y + 16;
const RESTART_HUD_DEPTH = UI_DEPTH.restartHold;

/**
 * 1.2 大地图（M）面板：正式图 256×144 以 3 倍画成 768×432，标题在上、探索度/关闭提示在下。
 * 地图区按整数倍缩放并居中；小地图（教学场）也走同一套，最多 8 倍。
 */
const MAP_PANEL = { x: 64, y: 12, width: 832, height: 516 } as const;
const MAP_TITLE_Y = MAP_PANEL.y + 24;
const MAP_TOP = MAP_PANEL.y + 54;
const MAP_MAX_WIDTH = MAP_PANEL.width - 32;
const MAP_MAX_HEIGHT = 432;
const MAP_MAX_SCALE = 8;
const MAP_HINT_Y = MAP_PANEL.y + MAP_PANEL.height - 16;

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
  Phaser.Input.Keyboard.KeyCodes.M,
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
  /** 1.2 D 轻量的岩板与装饰。 */
  private hudOverlay!: Phaser.GameObjects.Graphics;
  private statusPanel!: Phaser.GameObjects.Image;
  private pointsPanel!: Phaser.GameObjects.Image;
  private pointsText!: Phaser.GameObjects.Text;
  private statusTall = false;
  private pointsTall = false;
  private bossPanel!: Phaser.GameObjects.Image;
  private bossCrystals: Phaser.GameObjects.Image[] = [];
  private selectedCrystal!: Phaser.GameObjects.Image;
  private lockLabel!: Phaser.GameObjects.Text;
  private slotFieldLabels: Phaser.GameObjects.Text[] = [];
  private hudSignature = '';
  private promptBack!: Phaser.GameObjects.Graphics;
  private promptKeycap!: Phaser.GameObjects.Image;
  private promptKeyText!: Phaser.GameObjects.Text;
  private deathDecor: Phaser.GameObjects.Image[] = [];
  private panelImage!: Phaser.GameObjects.Image;
  private panelDecor: Phaser.GameObjects.Image[] = [];
  /** 1.2 圆形小地图（左上）。 */
  private minimapTerrain: MinimapTerrain | null = null;
  private minimapTerrainRef: unknown = null;
  private minimapExplore: ExplorationGrid | null = null;
  private minimapTexture: Phaser.GameObjects.RenderTexture | null = null;
  private minimapPaint: Phaser.GameObjects.Graphics | null = null;
  private minimapBack: Phaser.GameObjects.Graphics | null = null;
  private minimapMarkers: Phaser.GameObjects.Graphics | null = null;
  private minimapFrame: Phaser.GameObjects.Image | null = null;
  private minimapCrystal: Phaser.GameObjects.Image | null = null;
  private minimapMask: Phaser.Display.Masks.GeometryMask | null = null;
  private minimapLastTile = '';
  private minimapFacing = { x: 0, y: 1 };
  /** 1.2 大地图（M）：打开时暂停世界，只画已探索格子（迷雾保留）。 */
  private mapOpen = false;
  private mapOverlay: Phaser.GameObjects.Rectangle | null = null;
  private mapContainer: Phaser.GameObjects.Container | null = null;
  private mapBack: Phaser.GameObjects.Graphics | null = null;
  private mapImage: Phaser.GameObjects.Image | null = null;
  private mapMarkersFull: Phaser.GameObjects.Graphics | null = null;
  private mapSummary: Phaser.GameObjects.Text | null = null;
  private mapCanvas: Phaser.Textures.CanvasTexture | null = null;
  private mapCanvasSeq = 0;
  /** 背包打开时隐藏的上方 HUD（状态板、点数板、提示行；背包面板占满上方，快捷栏保留以便 1-6 放入）。 */
  private topHudObjects: Array<Phaser.GameObjects.Image | Phaser.GameObjects.Text | Phaser.GameObjects.Graphics> = [];
  /** 移动端：只在触控模式创建；PC 键鼠布局与点击行为保持不变。 */
  private touchMode = false;
  private mobileControls: MobileControls | null = null;
  private hotbarZones: Phaser.GameObjects.Zone[] = [];
  private weaponZone: Phaser.GameObjects.Zone | null = null;
  private listRowZones: Phaser.GameObjects.Zone[] = [];

  private deathOverlay!: Phaser.GameObjects.Rectangle;
  private deathPanel!: Phaser.GameObjects.Image;
  private deathTitle!: Phaser.GameObjects.Text;
  private deathHint!: Phaser.GameObjects.Text;
  private deathBack!: Phaser.GameObjects.Text;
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
  private inventoryClose: Phaser.GameObjects.Text | null = null;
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
  private mKey: Phaser.Input.Keyboard.Key | null = null;
  private digitKeys: Phaser.Input.Keyboard.Key[] = [];

  constructor(runState: RunState) {
    super(UI_SCENE_KEY);
    this.runState = runState;
  }

  create(): void {
    // Scene 实例在 stop/launch 后可能再次 create，旧显示对象由 Phaser 销毁，引用必须重建。
    this.destroyMapCanvas();
    this.slotIcons = [];
    this.slotNumbers = [];
    this.slotCounts = [];
    this.slotFieldLabels = [];
    this.bossCrystals = [];
    this.deathDecor = [];
    this.panelDecor = [];
    this.topHudObjects = [];
    this.touchMode = isTouchMode();
    this.mobileControls = null;
    this.hotbarZones = [];
    this.weaponZone = null;
    this.listRowZones = [];
    this.inventoryClose = null;
    this.minimapTerrain = null;
    this.minimapTerrainRef = null;
    this.minimapExplore = null;
    this.minimapTexture = null;
    this.minimapLastTile = '';
    this.minimapFacing = { x: 0, y: 1 };
    this.mapOpen = false;
    this.mapOverlay = null;
    this.mapContainer = null;
    this.mapBack = null;
    this.mapImage = null;
    this.mapMarkersFull = null;
    this.mapSummary = null;
    this.hudSignature = '';
    this.statusTall = false;
    this.pointsTall = false;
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
      this.registry.set(DEMO_UI_KEYS.mapOpen, false);
      this.registry.set(DEMO_UI_KEYS.pauseOpen, false);
      this.scene.stop();
      return;
    }

    this.createHud();
    this.createMinimap();
    this.createMapOverlay();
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
    this.registry.set(MOBILE_MOVE_KEY, { x: 0, y: 0 });
    this.createMobileControls();
    this.refreshHud();
    this.refreshHealthHud();
    this.registry.set('ui.active', true);
    this.registry.set(DEMO_UI_KEYS.inventoryOpen, false);
    this.registry.set(DEMO_UI_KEYS.mapOpen, false);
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
    this.refreshHudIfChanged();
    this.refreshMinimap();
    this.updateMobileControls();

    if (!this.runState.health.alive) {
      this.closeInventoryWithoutResume();
      this.closeMapWithoutResume();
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
      this.closeMapWithoutResume();
      this.setPauseMenuVisible(false);
      this.showSettlementOverlay();
      this.hideTutorialHint();
      if (this.enterKey && Phaser.Input.Keyboard.JustDown(this.enterKey)) this.returnToTitle();
      return;
    }
    if (this.settlementOpen) this.hideSettlementOverlay();

    // 1.2 大地图（M）：世界暂停，M/Esc 关闭；打开期间不处理其它热键。
    if (this.mapOpen) {
      this.hideTutorialHint();
      const toggle = this.mKey && Phaser.Input.Keyboard.JustDown(this.mKey);
      if (toggle || (this.escKey && Phaser.Input.Keyboard.JustDown(this.escKey))) this.closeMap();
      return;
    }

    if (this.pauseOpen) {
      this.hideTutorialHint();
      if (this.escKey && Phaser.Input.Keyboard.JustDown(this.escKey)) this.resumeFromPause();
      return;
    }

    if (this.mKey && Phaser.Input.Keyboard.JustDown(this.mKey)) {
      this.openMap();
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
    const geometry = hotbarGeometry(inventory.slotCount);
    // 1.2 D 轻量（用户 19:37）：B 的布局（贴边、图标优先、文字少）＋ D 的暗岩/荧光苔/晶簇外观。
    // 岩板都是一次性生成的纹理；会变的内容（格子状态、血条）画在 Graphics 上。
    addRockPanel(this, geometry.shelf.x, geometry.shelf.y, geometry.shelf.width, geometry.shelf.height, {
      variant: 'shelf',
      moss: true,
    }).setDepth(UI_DEPTH.hudBackdrop);
    addCrystal(this, geometry.shelf.x + geometry.shelf.width - 5, geometry.shelf.y + 7, 'teal', true)
      .setDepth(UI_DEPTH.hudBackdrop);
    const status = HUD_LAYOUT.status;
    this.statusPanel = addRockPanel(this, status.x, status.y, status.width, status.height, { moss: true })
      .setDepth(UI_DEPTH.hudBackdrop);
    const points = HUD_LAYOUT.points;
    this.pointsPanel = addRockPanel(this, points.x, points.y, points.width, points.height)
      .setDepth(UI_DEPTH.hudBackdrop);
    this.hudGraphics = this.add.graphics().setDepth(UI_DEPTH.hudGraphics);
    this.hudOverlay = this.add.graphics().setDepth(UI_DEPTH.hudOverlay);
    this.pointsText = this.add
      .text(points.x + points.width - 12, points.y + 7, '', caveTextStyle('heading', CAVE_TEXT.gold))
      .setOrigin(1, 0)
      .setDepth(UI_DEPTH.hudContent);
    this.progressText = this.add
      .text(points.x + points.width - 12, points.y + 27, '', {
        ...caveTextStyle('tiny', CAVE_TEXT.secondary),
        align: 'right',
        lineSpacing: 2,
      })
      .setOrigin(1, 0)
      .setDepth(UI_DEPTH.hudContent);
    this.regionText = this.add
      .text(status.x + 12, status.y + 21, '', caveTextStyle('bodyStrong', CAVE_TEXT.primary))
      .setDepth(UI_DEPTH.hudContent);
    this.objectiveText = this.add
      .text(status.x + 12, status.y + 40, '', {
        ...caveTextStyle('small', CAVE_TEXT.secondary),
        wordWrap: { width: STATUS_TEXT_WRAP, useAdvancedWrap: true },
        lineSpacing: 1,
      })
      .setDepth(UI_DEPTH.hudContent);

    for (let index = 0; index < inventory.slotCount; index += 1) {
      const rect = geometry.slots[index]!;
      const centerX = rect.x + rect.width / 2;
      const centerY = rect.y + rect.height / 2;
      this.slotIcons.push(
        this.add
          .image(centerX, centerY, '__DEFAULT')
          .setDisplaySize(26, 26)
          .setDepth(UI_DEPTH.hudContent)
          .setVisible(false),
      );
      this.slotNumbers.push(
        this.add
          .text(rect.x + 3, rect.y + 1, String(index + 1), caveTextStyle('tiny', CAVE_TEXT.muted))
          .setDepth(UI_DEPTH.hudLabel),
      );
      this.slotCounts.push(
        this.add
          .text(rect.x + rect.width - 3, rect.y + rect.height - 1, '', caveTextStyle('number', CAVE_TEXT.primary))
          .setOrigin(1, 1)
          .setDepth(UI_DEPTH.hudLabel),
      );
      this.slotFieldLabels.push(
        this.add
          .text(centerX, rect.y + rect.height - 2, '场上', {
            ...caveTextStyle('tiny', CAVE_TEXT.success),
            stroke: CAVE_TEXT.outline,
            strokeThickness: 2,
          })
          .setOrigin(0.5, 1)
          .setDepth(UI_DEPTH.hudLabel)
          .setVisible(false),
      );
    }

    const weapon = geometry.weapon;
    this.weaponIcon = this.add
      .image(weapon.x + weapon.width / 2, weapon.y + weapon.height / 2, '__DEFAULT')
      .setDisplaySize(28, 28)
      .setDepth(UI_DEPTH.hudContent)
      .setVisible(false);
    this.weaponName = this.add
      .text(weapon.x + weapon.width / 2, geometry.shelf.y - 3, '', {
        ...caveTextStyle('tiny', CAVE_TEXT.secondary),
        stroke: CAVE_TEXT.outline,
        strokeThickness: 2,
      })
      .setOrigin(0.5, 1)
      .setDepth(UI_DEPTH.hudLabel);
    this.add
      .image(weapon.x - 4, weapon.y + weapon.height + 2, keycapTexture(this, 12))
      .setOrigin(0, 1)
      .setDepth(UI_DEPTH.hudLabel);
    this.add
      .text(weapon.x + 4, weapon.y + weapon.height - 6, 'Q', caveTextStyle('tiny', CAVE_TEXT.glowCore))
      .setOrigin(0.5)
      .setDepth(UI_DEPTH.hudLabel);
    this.selectedCrystal = addCrystal(this, 0, 0, 'teal').setDepth(UI_DEPTH.hudOverlay).setVisible(false);
    this.lockLabel = this.add
      .text(0, 0, '已锁定', {
        ...caveTextStyle('tiny', CAVE_TEXT.glowCore),
        stroke: CAVE_TEXT.outline,
        strokeThickness: 3,
      })
      .setOrigin(0.5, 1)
      .setDepth(UI_DEPTH.hudOverlay)
      .setVisible(false);
    // 完整按键说明移到暂停菜单；HUD 只留一行入口提示（B 布局：画面干净）。
    const hint = this.add
      .text(
        HUD_LAYOUT.hint.x,
        HUD_LAYOUT.hint.y,
        this.touchMode
          ? '左摇杆移动 · 右侧点按/拖动攻击'
          : `Tab 背包 · M 地图 · Esc 暂停（按键说明） · ${FULLSCREEN_KEY_LABEL} 全屏`,
        {
          ...caveTextStyle('tiny', CAVE_TEXT.muted),
          stroke: CAVE_TEXT.outline,
          strokeThickness: 2,
        },
      )
      .setDepth(UI_DEPTH.hudLabel);
    this.topHudObjects.push(
      this.statusPanel,
      this.pointsPanel,
      this.pointsText,
      this.progressText,
      this.regionText,
      this.objectiveText,
      hint,
    );

    if (this.touchMode) {
      for (let index = 0; index < geometry.slots.length; index += 1) {
        const rect = geometry.slots[index]!;
        const zone = this.add
          .zone(rect.x, rect.y, rect.width, rect.height)
          .setOrigin(0)
          .setDepth(UI_DEPTH.hudOverlay)
          .setInteractive({ useHandCursor: false });
        zone.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
          markMobileUiPointer(this.registry, pointer.id);
          this.handleHotbarTap(index);
        });
        this.hotbarZones.push(zone);
      }
      this.weaponZone = this.add
        .zone(weapon.x, weapon.y, weapon.width, weapon.height)
        .setOrigin(0)
        .setDepth(UI_DEPTH.hudOverlay)
        .setInteractive({ useHandCursor: false });
      this.weaponZone.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
        markMobileUiPointer(this.registry, pointer.id);
        if (this.pauseOpen || this.deathOpen || this.settlementOpen || this.mapOpen || this.inventoryOpen) return;
        this.runState.inventory.toggleWeapon();
        this.refreshHud();
      });
    }
  }

  private createMobileControls(): void {
    if (!this.touchMode) return;
    this.mobileControls = new MobileControls(this, {
      onItem: (pointer) => this.game.events.emit(MOBILE_ITEM_EVENT, pointer),
      onInteract: () => this.game.events.emit(MOBILE_INTERACT_EVENT),
      onInventory: () => this.toggleInventory(),
      onWeapon: () => {
        this.runState.inventory.toggleWeapon();
        this.refreshHud();
      },
      onCycleSlot: (direction) => {
        this.runState.inventory.cycleSlot(direction);
        this.refreshHud();
      },
      onMap: () => this.openMap(),
      onPause: () => this.openPauseMenu(),
    });
  }

  private updateMobileControls(): void {
    if (!this.mobileControls) return;
    const aim = this.registry.get('scene.aim') as { active?: unknown } | null | undefined;
    const itemId = this.runState.inventory.slots[this.runState.inventory.selectedSlotIndex] ?? null;
    const definition = itemId ? ITEM_CATALOG.get(itemId) : undefined;
    const visible =
      !this.inventoryOpen &&
      !this.mapOpen &&
      !this.pauseOpen &&
      !this.deathOpen &&
      !this.settlementOpen &&
      this.runState.health.alive &&
      this.runState.flow.mode !== 'settlement';
    this.mobileControls.update({
      visible,
      aimActive: aim?.active === true,
      itemName: definition?.name ?? null,
      itemCount: itemId ? this.runState.inventory.quantityOf(itemId) : 0,
    });
  }

  private handleHotbarTap(slotIndex: number): void {
    if (this.pauseOpen || this.deathOpen || this.settlementOpen || this.mapOpen) return;
    if (this.inventoryOpen) {
      this.assignSelectedItem(slotIndex);
      return;
    }
    if (this.runState.inventory.selectSlot(slotIndex)) this.refreshHud();
  }

  /**
   * 1.2 圆形小地图（用户 19:42：圆形、左上；19:53 默认只标玩家、出口〔Boss 死后〕、Boss 区方向）。
   * 地形来自 GameScene 开局写的 scene.minimapTerrain；迷雾按玩家所在格周围 revealRadiusTiles 揭开，
   * 只在走进新格时把新揭开的格子增量画进 1 格 1 像素的 RenderTexture，显示时放大 tilePx 倍并用圆形 GeometryMask 裁切。
   */
  private createMinimap(): void {
    const { centerX, centerY, radiusPx } = MINIMAP_CONFIG;
    this.minimapBack = this.add.graphics().setDepth(UI_DEPTH.minimap);
    this.minimapBack.fillStyle(CAVE_COLORS.rockDeep, 0.9);
    this.minimapBack.fillCircle(centerX, centerY, radiusPx + 1);
    const maskShape = this.make.graphics({ x: 0, y: 0 }, false);
    maskShape.fillStyle(0xffffff, 1);
    maskShape.fillCircle(centerX, centerY, radiusPx);
    this.minimapMask = maskShape.createGeometryMask();
    this.minimapPaint = this.make.graphics({ x: 0, y: 0 }, false);
    this.minimapMarkers = this.add.graphics().setDepth(UI_DEPTH.minimap);
    this.minimapFrame = this.add
      .image(centerX, centerY, minimapFrameTexture(this, radiusPx))
      .setDepth(UI_DEPTH.minimap);
    this.minimapCrystal = addCrystal(this, centerX + radiusPx * 0.72, centerY + radiusPx * 0.86, 'teal', true)
      .setDepth(UI_DEPTH.minimap);
    this.setMinimapVisible(false);
  }

  private resetMinimap(terrain: unknown): void {
    this.destroyMapCanvas();
    this.mapImage?.setVisible(false);
    this.mapMarkersFull?.clear();
    this.minimapTerrainRef = terrain;
    this.minimapTexture?.destroy();
    this.minimapTexture = null;
    this.minimapExplore = null;
    this.minimapLastTile = '';
    this.minimapTerrain = isMinimapTerrain(terrain) ? terrain : null;
    if (!this.minimapTerrain || !this.minimapMarkers) return;
    const { widthTiles, heightTiles } = this.minimapTerrain;
    this.minimapTexture = this.add
      .renderTexture(0, 0, widthTiles, heightTiles)
      .setOrigin(0)
      .setScale(MINIMAP_CONFIG.tilePx)
      .setDepth(UI_DEPTH.minimap);
    if (this.minimapMask) this.minimapTexture.setMask(this.minimapMask);
    // 同深度按显示列表顺序：底板 < 地图 < 标记 < 外环。
    this.children.moveBelow(this.minimapTexture, this.minimapMarkers);
    this.minimapExplore = new ExplorationGrid(widthTiles, heightTiles);
  }

  private setMinimapVisible(visible: boolean): void {
    this.minimapBack?.setVisible(visible);
    this.minimapTexture?.setVisible(visible);
    this.minimapMarkers?.setVisible(visible);
    this.minimapFrame?.setVisible(visible);
    this.minimapCrystal?.setVisible(visible);
  }

  /** 1.2 大地图（M，用户 2026-11-29）：沿用同一条已探索地形，只把迷雾揭开的格子画出来。 */
  private createMapOverlay(): void {
    const cx = LOGICAL_WIDTH / 2;
    this.mapOverlay = this.add
      .rectangle(cx, LOGICAL_HEIGHT / 2, LOGICAL_WIDTH, LOGICAL_HEIGHT, CAVE_COLORS.overlay, 0.82)
      .setDepth(UI_DEPTH.mapOverlay)
      .setVisible(false);
    this.mapContainer = this.add.container(0, 0).setDepth(UI_DEPTH.mapPanel).setVisible(false);
    const panel = addRockPanel(this, MAP_PANEL.x, MAP_PANEL.y, MAP_PANEL.width, MAP_PANEL.height, {
      moss: true,
      outerGlow: true,
    });
    const title = this.add
      .text(cx, MAP_TITLE_Y, '地图', caveTextStyle('heading', CAVE_TEXT.glowCore))
      .setOrigin(0.5);
    const crystalLeft = addCrystal(this, MAP_PANEL.x + 6, MAP_PANEL.y + 6, 'teal', false, 2);
    const crystalRight = addCrystal(this, MAP_PANEL.x + MAP_PANEL.width - 6, MAP_PANEL.y + 6, 'teal', true, 2);
    this.mapBack = this.add.graphics();
    this.mapImage = this.add.image(0, 0, '__DEFAULT').setOrigin(0).setVisible(false);
    this.mapMarkersFull = this.add.graphics();
    this.mapSummary = this.add
      .text(cx, MAP_HINT_Y, '', {
        ...caveTextStyle('tiny', CAVE_TEXT.muted),
        stroke: CAVE_TEXT.outline,
        strokeThickness: 2,
      })
      .setOrigin(0.5);
    if (this.touchMode) {
      // 触控没有 M/Esc：点地图外或底部提示关闭。
      this.mapOverlay.setInteractive({ useHandCursor: false });
      this.mapOverlay.on(Phaser.Input.Events.POINTER_DOWN, () => this.closeMap());
      this.mapSummary.setInteractive({ useHandCursor: false });
      this.mapSummary.on(Phaser.Input.Events.POINTER_DOWN, () => this.closeMap());
    }
    this.mapContainer.add([
      panel,
      crystalLeft,
      crystalRight,
      title,
      this.mapBack,
      this.mapImage,
      this.mapMarkersFull,
      this.mapSummary,
    ]);
  }

  private setMapVisible(visible: boolean): void {
    this.mapOverlay?.setVisible(visible);
    this.mapContainer?.setVisible(visible);
  }

  private openMap(): void {
    if (!this.runState.health.alive || this.pauseOpen || this.inventoryOpen) return;
    if (this.runState.flow.mode === 'settlement') return;
    if (!this.minimapTerrain || !this.minimapExplore) return;
    this.buildMapView();
    this.mapOpen = true;
    this.setMapVisible(true);
    this.registry.set(DEMO_UI_KEYS.mapOpen, true);
    // 与背包一致：看地图时世界暂停，关闭后恢复；暂停会按既有逻辑取消两段式预备。
    this.pauseGame();
  }

  private closeMap(): void {
    if (!this.mapOpen) return;
    this.mapOpen = false;
    this.setMapVisible(false);
    this.registry.set(DEMO_UI_KEYS.mapOpen, false);
    if (!this.pauseOpen && this.runState.health.alive && this.runState.flow.mode !== 'settlement') {
      this.scene.resume(GAME_SCENE_KEY);
    }
  }

  private closeMapWithoutResume(): void {
    if (!this.mapOpen) return;
    this.mapOpen = false;
    this.setMapVisible(false);
    this.registry.set(DEMO_UI_KEYS.mapOpen, false);
  }

  /** 每次打开按当前迷雾重画：整数倍最近邻放大，未探索格 alpha=0 透出岩板。 */
  private buildMapView(): void {
    const terrain = this.minimapTerrain;
    const explore = this.minimapExplore;
    const image = this.mapImage;
    const back = this.mapBack;
    const markers = this.mapMarkersFull;
    const summary = this.mapSummary;
    if (!terrain || !explore || !image || !back || !markers || !summary) return;
    const { widthTiles: w, heightTiles: h } = terrain;
    if (w <= 0 || h <= 0) return;
    const scale = Math.max(1, Math.min(MAP_MAX_SCALE, Math.floor(Math.min(MAP_MAX_WIDTH / w, MAP_MAX_HEIGHT / h))));
    const mapX = Math.round((LOGICAL_WIDTH - w * scale) / 2);
    const mapY = MAP_TOP;
    const canvas = this.ensureMapCanvas(w, h);
    if (!canvas) return;
    const context = canvas.getContext();
    const imageData = context.createImageData(w, h);
    imageData.data.set(buildExploredPixels(terrain, explore));
    context.putImageData(imageData, 0, 0);
    canvas.refresh();
    image.setTexture(canvas.key).setScale(scale).setPosition(mapX, mapY).setVisible(true);
    const frameWidth = w * scale + 4;
    const frameHeight = h * scale + 4;
    back.clear();
    back.fillStyle(CAVE_COLORS.rockShadow, 0.65);
    back.fillRect(mapX - 2, mapY - 2, frameWidth, frameHeight);
    back.lineStyle(1, CAVE_COLORS.rockLight, 1);
    back.strokeRect(mapX - 2, mapY - 2, frameWidth, frameHeight);
    this.drawFullMapMarkers(mapX, mapY, scale);
    const percent = Math.round((explore.revealedCount / (w * h)) * 100);
    summary.setText(this.touchMode ? `已探索 ${percent}% · 点此关闭地图` : `已探索 ${percent}% · M / Esc 关闭`);
  }

  private ensureMapCanvas(width: number, height: number): Phaser.Textures.CanvasTexture | null {
    if (this.mapCanvas && this.mapCanvas.width === width && this.mapCanvas.height === height) {
      return this.mapCanvas;
    }
    this.destroyMapCanvas();
    this.mapCanvasSeq += 1;
    this.mapCanvas = this.textures.createCanvas(`ui-map-full-${this.mapCanvasSeq}`, width, height);
    return this.mapCanvas;
  }

  private destroyMapCanvas(): void {
    if (!this.mapCanvas) return;
    const key = this.mapCanvas.key;
    this.mapCanvas = null;
    this.textures.remove(key);
  }

  /** 玩家始终显示；出口/Boss 只有所在格已揭开才显示，避免大地图剧透迷雾里的目标。 */
  private drawFullMapMarkers(mapX: number, mapY: number, scale: number): void {
    const g = this.mapMarkersFull;
    const explore = this.minimapExplore;
    if (!g || !explore) return;
    g.clear();
    const revealedPoint = (point: { x: number; y: number }): { x: number; y: number } | null => {
      const tileX = Math.floor(point.x / TILE_SIZE);
      const tileY = Math.floor(point.y / TILE_SIZE);
      if (!explore.isRevealed(tileX, tileY)) return null;
      return { x: mapX + (point.x / TILE_SIZE) * scale, y: mapY + (point.y / TILE_SIZE) * scale };
    };
    const targets = this.layerOneTargets();
    const exit = targets.exit ? revealedPoint(targets.exit) : null;
    const boss = targets.boss ? revealedPoint(targets.boss) : null;
    if (exit) this.drawFullMapTarget(g, exit.x, exit.y, CAVE_COLORS.gold);
    if (boss) this.drawFullMapTarget(g, boss.x, boss.y, CAVE_COLORS.danger);
    const foot = this.registry.get('scene.playerFoot') as { x?: unknown; y?: unknown } | null | undefined;
    if (typeof foot?.x !== 'number' || typeof foot.y !== 'number') return;
    const px = Math.round(mapX + (foot.x / TILE_SIZE) * scale);
    const py = Math.round(mapY + (foot.y / TILE_SIZE) * scale);
    const facing = this.playerFacing();
    g.lineStyle(2, 0xffe3b0, 1);
    g.lineBetween(px, py, px + facing.x * 8, py + facing.y * 8);
    g.fillStyle(CAVE_COLORS.rockShadow, 0.9);
    g.fillRect(px - 4, py - 4, 9, 9);
    g.fillStyle(0xffc46b, 1);
    g.fillRect(px - 2, py - 2, 5, 5);
  }

  private drawFullMapTarget(g: Phaser.GameObjects.Graphics, x: number, y: number, color: number): void {
    const cx = Math.round(x);
    const cy = Math.round(y);
    g.fillStyle(CAVE_COLORS.rockShadow, 0.9);
    g.fillPoints([{ x: cx, y: cy - 6 }, { x: cx + 6, y: cy }, { x: cx, y: cy + 6 }, { x: cx - 6, y: cy }], true);
    g.fillStyle(color, 1);
    g.fillPoints([{ x: cx, y: cy - 4 }, { x: cx + 4, y: cy }, { x: cx, y: cy + 4 }, { x: cx - 4, y: cy }], true);
  }

  private refreshMinimap(): void {
    if (!this.minimapMarkers) return;
    const terrain = this.registry.get('scene.minimapTerrain');
    if (terrain !== this.minimapTerrainRef) this.resetMinimap(terrain);
    const hidden = this.inventoryOpen || this.pauseOpen || this.mapOpen || this.settlementOpen
      || this.runState.flow.mode === 'settlement';
    const texture = this.minimapTexture;
    const explore = this.minimapExplore;
    const foot = this.registry.get('scene.playerFoot') as { x?: unknown; y?: unknown } | null | undefined;
    const ready = texture !== null && explore !== null && typeof foot?.x === 'number' && typeof foot.y === 'number';
    this.setMinimapVisible(ready && !hidden);
    this.registry.set('ui.minimapVisible', ready && !hidden);
    if (!ready || hidden || !texture || !explore || typeof foot?.x !== 'number' || typeof foot.y !== 'number') return;
    const player = { x: foot.x, y: foot.y };
    const tileX = Math.floor(player.x / TILE_SIZE);
    const tileY = Math.floor(player.y / TILE_SIZE);
    const key = `${tileX},${tileY}`;
    if (key !== this.minimapLastTile) {
      this.minimapLastTile = key;
      const fresh = explore.reveal(tileX, tileY, MINIMAP_CONFIG.revealRadiusTiles);
      if (fresh.length > 0) this.paintMinimapCells(fresh);
      this.registry.set('ui.minimapRevealed', explore.revealedCount);
    }
    const scale = MINIMAP_CONFIG.tilePx;
    texture.setPosition(
      Math.round(MINIMAP_CONFIG.centerX - (player.x / TILE_SIZE) * scale),
      Math.round(MINIMAP_CONFIG.centerY - (player.y / TILE_SIZE) * scale),
    );
    this.drawMinimapMarkers(player);
  }

  /** 新揭开的格子画进 1 格 1 像素的贴图（一次 draw，不逐格提交）。 */
  private paintMinimapCells(indices: readonly number[]): void {
    const terrain = this.minimapTerrain;
    const paint = this.minimapPaint;
    if (!terrain || !paint || !this.minimapTexture) return;
    paint.clear();
    for (const index of indices) {
      const cell = (terrain.cells[index] ?? 0) as MinimapCell;
      paint.fillStyle(MINIMAP_COLORS[cell], 1);
      paint.fillRect(index % terrain.widthTiles, Math.floor(index / terrain.widthTiles), 1, 1);
    }
    this.minimapTexture.draw(paint);
  }

  /** 出口只在 Boss 死后（出口激活）显示；Boss 区方向在此之前显示。敌人/桃金/补给不显示（避免剧透，用户默认）。 */
  private layerOneTargets(): { exit: { x: number; y: number } | null; boss: { x: number; y: number } | null } {
    const layerOne = this.registry.get('scene.layerOne') as
      | { exit?: { xTiles?: unknown; yTiles?: unknown }; nodes?: Array<{ role?: unknown; center?: { xTiles?: unknown; yTiles?: unknown } }> }
      | null
      | undefined;
    const exitActive = this.registry.get('scene.exitActive') === true;
    const tileCenter = (point: { xTiles?: unknown; yTiles?: unknown } | undefined): { x: number; y: number } | null =>
      point && typeof point.xTiles === 'number' && typeof point.yTiles === 'number'
        ? { x: point.xTiles * TILE_SIZE + TILE_SIZE / 2, y: point.yTiles * TILE_SIZE + TILE_SIZE / 2 }
        : null;
    const exit = exitActive ? tileCenter(layerOne?.exit) : null;
    const bossNode = !exitActive ? layerOne?.nodes?.find((node) => node.role === 'boss') : undefined;
    return { exit, boss: bossNode ? tileCenter(bossNode.center) : null };
  }

  /** 朝向取最近一次的移动方向；小地图和大地图共用。 */
  private playerFacing(): { x: number; y: number } {
    const velocity = this.registry.get('scene.playerVelocity') as { x?: unknown; y?: unknown } | null | undefined;
    if (typeof velocity?.x === 'number' && typeof velocity.y === 'number') {
      const length = Math.hypot(velocity.x, velocity.y);
      if (length > 1) this.minimapFacing = { x: velocity.x / length, y: velocity.y / length };
    }
    return this.minimapFacing;
  }

  private drawMinimapMarkers(player: { x: number; y: number }): void {
    const g = this.minimapMarkers;
    if (!g) return;
    g.clear();
    const markers: Array<'exit' | 'boss'> = [];
    const { exit, boss } = this.layerOneTargets();
    if (exit) {
      this.drawMinimapTarget(g, minimapMarker(player, exit, TILE_SIZE), CAVE_COLORS.gold);
      markers.push('exit');
    }
    if (boss) {
      this.drawMinimapTarget(g, minimapMarker(player, boss, TILE_SIZE), CAVE_COLORS.danger);
      markers.push('boss');
    }
    // 玩家：圆心暖色点＋朝向短线。
    const facing = this.playerFacing();
    const { centerX, centerY } = MINIMAP_CONFIG;
    g.lineStyle(2, 0xffe3b0, 1);
    g.lineBetween(centerX, centerY, centerX + facing.x * 6, centerY + facing.y * 6);
    g.fillStyle(CAVE_COLORS.rockShadow, 1);
    g.fillRect(centerX - 2, centerY - 2, 5, 5);
    g.fillStyle(0xffc46b, 1);
    g.fillRect(centerX - 1, centerY - 1, 3, 3);
    this.registry.set('ui.minimapMarkers', markers);
  }

  /** 圆内画菱形点；圆外在圆边画朝外的小三角（方向指示）。 */
  private drawMinimapTarget(
    g: Phaser.GameObjects.Graphics,
    marker: { x: number; y: number; onRim: boolean; angle: number },
    color: number,
  ): void {
    const x = Math.round(marker.x);
    const y = Math.round(marker.y);
    if (marker.onRim) {
      const dx = Math.cos(marker.angle);
      const dy = Math.sin(marker.angle);
      const tip = { x: x + dx * 4, y: y + dy * 4 };
      const left = { x: x - dx * 2 - dy * 3, y: y - dy * 2 + dx * 3 };
      const right = { x: x - dx * 2 + dy * 3, y: y - dy * 2 - dx * 3 };
      g.fillStyle(CAVE_COLORS.rockShadow, 0.9);
      g.fillTriangle(tip.x + 1, tip.y + 1, left.x + 1, left.y + 1, right.x + 1, right.y + 1);
      g.fillStyle(color, 1);
      g.fillTriangle(tip.x, tip.y, left.x, left.y, right.x, right.y);
      return;
    }
    g.fillStyle(CAVE_COLORS.rockShadow, 1);
    g.fillPoints([{ x, y: y - 4 }, { x: x + 4, y }, { x, y: y + 4 }, { x: x - 4, y }], true);
    g.fillStyle(color, 1);
    g.fillPoints([{ x, y: y - 3 }, { x: x + 3, y }, { x, y: y + 3 }, { x: x - 3, y }], true);
  }

  /** I16：显示 GameScene 选出的唯一 E 目标（与按 E 实际执行同一个选择函数）。1.2：符文键帽＋文字。 */
  private createInteractPrompt(): void {
    this.promptBack = this.add.graphics().setDepth(UI_DEPTH.interactPrompt).setVisible(false);
    this.promptKeycap = this.add
      .image(0, PROMPT_Y, keycapTexture(this, 14))
      .setOrigin(0, 1)
      .setDepth(UI_DEPTH.interactPrompt)
      .setVisible(false);
    this.promptKeyText = this.add
      .text(0, 0, 'E', caveTextStyle('tiny', CAVE_TEXT.glowCore))
      .setOrigin(0.5)
      .setDepth(UI_DEPTH.interactPrompt)
      .setVisible(false);
    this.promptText = this.add
      .text(LOGICAL_WIDTH / 2, PROMPT_Y, '', {
        ...caveTextStyle('bodyStrong', CAVE_TEXT.primary),
        stroke: CAVE_TEXT.outline,
        strokeThickness: 3,
      })
      .setOrigin(0, 1)
      .setDepth(UI_DEPTH.interactPrompt)
      .setVisible(false);
  }

  private refreshInteractPrompt(): void {
    if (!this.promptText) return;
    const raw = this.registry.get('scene.interactPrompt') as { label?: unknown } | null | undefined;
    const label = raw && typeof raw.label === 'string' ? raw.label : null;
    const blocked = this.inventoryOpen || this.mapOpen || this.pauseOpen || this.deathOpen
      || this.settlementOpen || !this.runState.health.alive || this.runState.flow.mode === 'settlement';
    const text = !blocked && label ? label : '';
    if (this.promptText.text !== text) {
      this.promptText.setText(text);
      this.layoutInteractPrompt();
    }
    const visible = text.length > 0;
    this.promptText.setVisible(visible);
    this.promptKeycap.setVisible(visible);
    this.promptKeyText.setVisible(visible);
    this.promptBack.setVisible(visible);
    this.registry.set('ui.interactPrompt', visible ? `[E] ${text}` : null);
  }

  private layoutInteractPrompt(): void {
    const keycapWidth = 18;
    const gap = 6;
    const total = keycapWidth + gap + Math.ceil(this.promptText.width);
    const left = Math.round(LOGICAL_WIDTH / 2 - total / 2);
    this.promptKeycap.setPosition(left, PROMPT_Y);
    this.promptKeyText.setPosition(left + 9, PROMPT_Y - 9);
    this.promptText.setPosition(left + keycapWidth + gap, PROMPT_Y + 1);
    this.promptBack.clear();
    this.promptBack.fillStyle(CAVE_COLORS.overlay, 0.6);
    this.promptBack.fillRect(left - 6, PROMPT_Y - 22, total + 12, 25);
    this.promptBack.fillStyle(CAVE_COLORS.glow, 0.35);
    this.promptBack.fillRect(left - 6, PROMPT_Y + 2, total + 12, 1);
  }

  private createHealthHud(): void {
    this.healthGraphics = this.add.graphics().setDepth(UI_DEPTH.hudGraphics);
    this.healthText = this.add
      .text(
        HUD_LAYOUT.status.x + HUD_LAYOUT.status.width - 12,
        HP_BAR_Y + Math.floor(HP_BAR_HEIGHT / 2),
        '',
        caveTextStyle('number', CAVE_TEXT.primary),
      )
      .setOrigin(1, 0.5)
      .setDepth(UI_DEPTH.hudContent);
    this.topHudObjects.push(this.healthGraphics, this.healthText);
    this.bossPanel = addRockPanel(this, BOSS.x, BOSS.y, BOSS.width, BOSS.height, { variant: 'chip', innerGlow: false })
      .setDepth(UI_DEPTH.bossBar)
      .setVisible(false);
    this.bossGraphics = this.add.graphics().setDepth(UI_DEPTH.bossBar).setVisible(false);
    this.bossCrystals = [
      addCrystal(this, BOSS_BAR_X - 3, BOSS_BAR_Y + 9, 'red'),
      addCrystal(this, BOSS_BAR_X + BOSS_BAR_WIDTH + 3, BOSS_BAR_Y + 9, 'red', true),
    ].map((crystal) => crystal.setDepth(UI_DEPTH.bossBarText).setVisible(false));
    this.bossText = this.add
      .text(LOGICAL_WIDTH / 2, BOSS_BAR_Y + BOSS_BAR_HEIGHT + 3, '', {
        ...caveTextStyle('small', CAVE_TEXT.dangerLight),
        stroke: CAVE_TEXT.outline,
        strokeThickness: 2,
      })
      .setOrigin(0.5, 0)
      .setDepth(UI_DEPTH.bossBarText)
      .setVisible(false);
  }

  private refreshHealthHud(): void {
    const health = this.runState.health;
    const ratio = health.maxHp > 0 ? health.hp / health.maxHp : 0;
    this.healthGraphics.clear();
    // 1.2：玩家血条红色（用户 19:37），像素槽＋上沿亮线，不用圆角。
    drawBar(
      this.healthGraphics,
      HP_BAR_X,
      HP_BAR_Y,
      HP_BAR_WIDTH,
      HP_BAR_HEIGHT,
      ratio,
      CAVE_COLORS.hpFill,
      CAVE_COLORS.hpFillLight,
      CAVE_COLORS.hpBack,
    );
    this.healthText
      .setText(`${Math.ceil(health.hp)}/${health.maxHp}`)
      .setColor(!health.alive ? CAVE_TEXT.danger : ratio <= 0.25 ? CAVE_TEXT.dangerLight : CAVE_TEXT.primary);

    this.registry.set('ui.playerHp', health.hp);
    this.registry.set('ui.playerMaxHp', health.maxHp);
    this.registry.set('ui.playerAlive', health.alive);
  }

  private refreshDemoHud(): void {
    const progress = this.runState.progress;
    // I25：吃黄桃后的形态提示（程序文字，视觉待用户确认）。1.2：放进右上点数板第三行。
    const form = this.registry.get('scene.form') as { active?: unknown; name?: unknown } | null | undefined;
    const formLine = form?.active === true && typeof form.name === 'string' ? `\n${form.name}` : '';
    const pointsLine = `点数 ${progress.points}`;
    if (this.pointsText.text !== pointsLine) this.pointsText.setText(pointsLine);
    const progressLine = `击杀 ${progress.kills} · 资源 ${progress.resources}${formLine}`;
    if (this.progressText.text !== progressLine) this.progressText.setText(progressLine);
    const pointsTall = formLine.length > 0;
    if (pointsTall !== this.pointsTall) {
      this.pointsTall = pointsTall;
      const points = HUD_LAYOUT.points;
      this.pointsPanel.setTexture(
        rockPanelTexture(this, points.width, pointsTall ? HUD_LAYOUT.pointsTallHeight : points.height),
      );
    }
    this.registry.set('ui.points', progress.points);
    // I30：目标/区域提示（GameScene 按模式、Boss 状态与玩家所在区域给出）。registry 原文不变，画面上去掉前缀。
    const objective = this.registry.get('scene.objective');
    const region = this.registry.get('scene.region');
    const objectiveLine = typeof objective === 'string' ? objective : '';
    const regionLine = typeof region === 'string' ? `区域：${region}` : '';
    const objectiveShown = objectiveDisplayText(objective);
    const regionShown = typeof region === 'string' ? region : '';
    if (this.objectiveText.text !== objectiveShown) {
      this.objectiveText.setText(objectiveShown);
      const tall = this.objectiveText.height > 24;
      if (tall !== this.statusTall) {
        this.statusTall = tall;
        const status = HUD_LAYOUT.status;
        this.statusPanel.setTexture(
          rockPanelTexture(this, status.width, tall ? HUD_LAYOUT.statusTallHeight : status.height, { moss: true }),
        );
      }
    }
    if (this.regionText.text !== regionShown) this.regionText.setText(regionShown);
    this.registry.set('ui.objective', objectiveLine || null);
    this.registry.set('ui.region', regionLine || null);
    this.registry.set('ui.kills', progress.kills);
    this.registry.set('ui.resources', progress.resources);

    const boss = this.runState.flow.mode === 'layer_one'
      ? bossHudSnapshot(this.registry.get('scene.boss'))
      : null;
    const showBoss = boss !== null && !this.inventoryOpen;
    this.bossGraphics.setVisible(showBoss);
    this.bossText.setVisible(showBoss);
    this.bossPanel.setVisible(showBoss);
    for (const crystal of this.bossCrystals) crystal.setVisible(showBoss);
    if (!boss) {
      this.registry.set('ui.bossActive', false);
      return;
    }
    const ratio = clampRatio(boss.hp / boss.maxHp);
    this.bossGraphics.clear();
    drawBar(
      this.bossGraphics,
      BOSS_BAR_X,
      BOSS_BAR_Y,
      BOSS_BAR_WIDTH,
      BOSS_BAR_HEIGHT,
      ratio,
      CAVE_COLORS.bossFill,
      CAVE_COLORS.dangerLight,
      CAVE_COLORS.dangerDark,
    );
    // Boss 条是允许发光的四处之一（选中格、Boss 条、已锁定、标题）。
    strokeGlowRect(this.bossGraphics, BOSS_BAR_X - 2, BOSS_BAR_Y - 2, BOSS_BAR_WIDTH + 4, BOSS_BAR_HEIGHT + 4, CAVE_COLORS.danger, 0.55);
    const name = boss.id === 'boss_ancient_skeleton' ? '巨大骷髅' : 'Boss';
    // M5：骨甲存在时在 Boss 名字后追加耐久/硬直提示（文字占位，不新画美术）。
    const armorLine = boss.armor
      ? ` · 骨甲 ${Math.ceil(boss.armor.durability)}/${boss.armor.armorMax}${boss.armor.staggered ? '（硬直）' : boss.armor.state === 'broken' ? '（破甲）' : ''}`
      : '';
    this.bossText.setText(`${name}  ${Math.ceil(boss.hp)}/${boss.maxHp}${armorLine}`);
    this.registry.set('ui.bossActive', true);
  }

  private createDeathOverlay(): void {
    const centerX = LOGICAL_WIDTH / 2;
    const centerY = LOGICAL_HEIGHT / 2;
    this.deathOverlay = this.add
      .rectangle(centerX, centerY, LOGICAL_WIDTH, LOGICAL_HEIGHT, CAVE_COLORS.overlay, 0.7)
      .setDepth(UI_DEPTH.deathOverlay)
      .setVisible(false);
    this.deathPanel = addRockPanel(this, centerX - 200, centerY - 95, 400, 190, { variant: 'danger', moss: true })
      .setDepth(UI_DEPTH.deathPanel)
      .setVisible(false);
    this.deathDecor = [
      addCrystal(this, centerX - 196, centerY - 88, 'red'),
      addCrystal(this, centerX + 196, centerY - 88, 'red', true),
    ].map((crystal) => crystal.setDepth(UI_DEPTH.deathContent).setVisible(false));
    this.deathTitle = this.add
      .text(centerX, centerY - 44, '失败', { ...caveTextStyle('title', CAVE_TEXT.danger), fontSize: '36px' })
      .setOrigin(0.5)
      .setDepth(UI_DEPTH.deathContent)
      .setVisible(false);
    applyTextGlow(this.deathTitle, CAVE_TEXT.danger, 8);
    this.deathHint = this.add
      .text(
        centerX,
        centerY + 22,
        this.touchMode ? '点此重新开始' : '长按 R 重新开始',
        { ...caveTextStyle('body', CAVE_TEXT.primary), fontSize: '15px' },
      )
      .setOrigin(0.5)
      .setDepth(UI_DEPTH.deathContent)
      .setVisible(false);
    if (this.touchMode) {
      this.deathHint.setInteractive({ useHandCursor: false }).on(Phaser.Input.Events.POINTER_DOWN, () => this.restartRun());
    }
    this.deathBack = this.add
      .text(centerX, centerY + 68, '返回标题', { ...caveTextStyle('small', CAVE_TEXT.secondary), fontSize: '13px' })
      .setOrigin(0.5)
      .setDepth(UI_DEPTH.deathContent)
      .setVisible(false);
    if (this.touchMode) {
      this.deathBack
        .setInteractive({ useHandCursor: false })
        .on(Phaser.Input.Events.POINTER_DOWN, () => this.returnToTitle());
    }
    this.deathGraphics = this.add.graphics().setDepth(UI_DEPTH.deathContent).setVisible(false);
  }

  private showDeathOverlay(): void {
    this.pauseGame();
    this.deathOpen = true;
    this.deathOverlay.setVisible(true);
    this.deathPanel.setVisible(true);
    for (const decor of this.deathDecor) decor.setVisible(true);
    this.deathTitle.setVisible(true);
    this.deathHint.setVisible(true);
    this.deathBack.setVisible(this.touchMode);
    this.deathGraphics.setVisible(true);
    this.registry.set(DEMO_UI_KEYS.deathOpen, true);
    this.drawDeathHold();
  }

  private hideDeathOverlay(): void {
    this.deathOpen = false;
    this.deathOverlay.setVisible(false);
    this.deathPanel.setVisible(false);
    for (const decor of this.deathDecor) decor.setVisible(false);
    this.deathTitle.setVisible(false);
    this.deathHint.setVisible(false);
    this.deathBack.setVisible(false);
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
      .text(LOGICAL_WIDTH / 2, RESTART_HUD_Y - 3, '长按 R 重新开始', {
        ...caveTextStyle('small', CAVE_TEXT.primary),
        stroke: CAVE_TEXT.outline,
        strokeThickness: 3,
      })
      .setOrigin(0.5, 1)
      .setDepth(UI_DEPTH.restartHoldText)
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
    const x = Math.round((LOGICAL_WIDTH - RESTART_HUD_WIDTH) / 2);
    const ratio = clampRatio(this.restartHoldMs / DEMO_TIMING_CONFIG.restartHoldMs);
    drawBar(this.restartGraphics, x, RESTART_HUD_Y, RESTART_HUD_WIDTH, 6, ratio, CAVE_COLORS.danger, CAVE_COLORS.dangerLight);
  }

  private drawDeathHold(): void {
    if (!this.deathGraphics) return;
    const width = 260;
    const x = Math.round((LOGICAL_WIDTH - width) / 2);
    const y = LOGICAL_HEIGHT / 2 + 48;
    const ratio = clampRatio(this.restartHoldMs / DEMO_TIMING_CONFIG.restartHoldMs);
    this.deathGraphics.clear();
    drawBar(this.deathGraphics, x, y, width, 8, ratio, CAVE_COLORS.danger, CAVE_COLORS.dangerLight);
  }

  private createPauseMenu(): void {
    const cx = LOGICAL_WIDTH / 2;
    const cy = LOGICAL_HEIGHT / 2;
    this.pauseOverlay = this.add
      .rectangle(cx, cy, LOGICAL_WIDTH, LOGICAL_HEIGHT, CAVE_COLORS.overlay, 0.7)
      .setDepth(UI_DEPTH.pauseOverlay)
      .setVisible(false);
    this.pauseContainer = this.add.container(0, 0).setDepth(UI_DEPTH.pauseMenu).setVisible(false);
    // 1.2：暗岩面板＋晶簇；四个按钮之下是完整按键说明（HUD 上的两行说明移到这里）。
    const panelWidth = 420;
    const panelHeight = 370;
    this.pauseContainer.add([
      addRockPanel(this, cx - panelWidth / 2, cy - panelHeight / 2, panelWidth, panelHeight, { moss: true, outerGlow: true }),
      addCrystal(this, cx - panelWidth / 2 + 4, cy - panelHeight / 2 + 8, 'teal'),
      addCrystal(this, cx + panelWidth / 2 - 4, cy - panelHeight / 2 + 8, 'teal', true),
      applyTextGlow(this.add.text(cx, cy - 150, '已暂停', caveTextStyle('title', CAVE_TEXT.glowCore)), CAVE_TEXT.glow, 8)
        .setOrigin(0.5),
      this.add.text(cx, cy - 120, '世界已暂停 · 界面仍可操作', caveTextStyle('small', CAVE_TEXT.secondary)).setOrigin(0.5),
      this.add
        .text(
          cx,
          cy + 84,
          (this.touchMode
            ? [
                '左摇杆移动 · 右半屏点按/拖动瞄准，松手攻击',
                '「道具」进入预备，在右半屏瞄准后松手使用 · 再点「道具」取消',
                '「交互」拾取/交互（最近目标） · 「背包」点道具行再点快捷格',
                '「武器」切换 · ◀ ▶ 选快捷格 · 「地图」「暂停」',
              ]
            : [
                'WASD 移动 · 左键攻击 · Q 切换武器 · 1-6/滚轮 选格',
                '右键预备道具，再按右键使用 · Esc 取消预备',
                'E 拾取/交互（最近目标） · Tab 背包：C 选配方 · Enter 制作 · H 回血',
                `长按 R 重新开始 · ${FULLSCREEN_KEY_LABEL} 全屏`,
              ]
          ).join('\n'),
          { ...caveTextStyle('tiny', CAVE_TEXT.secondary), align: 'center', lineSpacing: 4 },
        )
        .setOrigin(0.5, 0),
    ]);
    // 1.2：暂停/结算的纵向坐标相对画面中心，换分辨率不用逐个找。
    this.createMenuButton(this.pauseContainer, cy - 82, this.touchMode ? '继续' : '继续（Esc）', () => this.resumeFromPause(), true);
    this.createMenuButton(this.pauseContainer, cy - 36, '重新开始', () => this.restartRun());
    this.createMenuButton(this.pauseContainer, cy + 10, '返回标题', () => this.returnToTitle());
    this.createMenuButton(
      this.pauseContainer,
      cy + 56,
      this.touchMode ? '全屏 / 退出全屏' : `全屏 / 退出全屏（${FULLSCREEN_KEY_LABEL}）`,
      () => toggleFullscreen(this.scale),
    );
  }

  private createMenuButton(
    parent: Phaser.GameObjects.Container,
    y: number,
    label: string,
    onClick: () => void,
    primary = false,
  ): void {
    const width = 260;
    const height = 38;
    const left = LOGICAL_WIDTH / 2 - width / 2;
    const top = Math.round(y - height / 2);
    const idleKey = rockPanelTexture(this, width, height, { variant: primary ? 'buttonPrimary' : 'button' });
    const hoverKey = rockPanelTexture(this, width, height, { variant: 'buttonHover', outerGlow: true });
    const background = this.add
      .image(left - SKIN_PAD, top - SKIN_PAD, idleKey)
      .setOrigin(0)
      .setInteractive({
        hitArea: new Phaser.Geom.Rectangle(SKIN_PAD, SKIN_PAD, width, height),
        hitAreaCallback: Phaser.Geom.Rectangle.Contains,
        useHandCursor: true,
      });
    const text = this.add
      .text(LOGICAL_WIDTH / 2, y, label, caveTextStyle('heading', primary ? CAVE_TEXT.glowCore : CAVE_TEXT.primary))
      .setOrigin(0.5);
    background.on('pointerover', () => background.setTexture(hoverKey));
    background.on('pointerout', () => background.setTexture(idleKey));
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
    const cx = LOGICAL_WIDTH / 2;
    const cy = LOGICAL_HEIGHT / 2;
    this.settlementOverlay = this.add
      .rectangle(cx, cy, LOGICAL_WIDTH, LOGICAL_HEIGHT, CAVE_COLORS.overlay, 0.75)
      .setDepth(UI_DEPTH.settlementOverlay)
      .setVisible(false);
    this.settlementContainer = this.add.container(0, 0).setDepth(UI_DEPTH.settlementPanel).setVisible(false);
    const textStyle = { ...caveTextStyle('body', CAVE_TEXT.primary), fontSize: '16px' };
    this.settlementContainer.add([
      addRockPanel(this, cx - 220, cy - 180, 440, 360, { moss: true, outerGlow: true }),
      addCrystal(this, cx - 216, cy - 172, 'teal', false, 2),
      addCrystal(this, cx + 216, cy - 172, 'teal', true, 2),
    ]);
    this.settlementTitle = this.add
      .text(cx, cy - 146, '第一层完成', caveTextStyle('title', CAVE_TEXT.glowCore))
      .setOrigin(0.5);
    applyTextGlow(this.settlementTitle, CAVE_TEXT.glow, 10);
    this.settlementBoss = this.add.text(cx, cy - 83, '', textStyle).setOrigin(0.5);
    this.settlementStats = this.add.text(cx, cy - 34, '', textStyle).setOrigin(0.5);
    this.settlementTime = this.add.text(cx, cy + 15, '', textStyle).setOrigin(0.5);
    this.settlementHint = this.add
      .text(cx, cy + 90, this.touchMode ? '点击返回标题' : 'Enter 返回标题', {
        ...caveTextStyle('heading', CAVE_TEXT.gold),
        fontSize: '18px',
      })
      .setOrigin(0.5);
    if (this.touchMode) {
      this.settlementHint
        .setInteractive({ useHandCursor: false })
        .on(Phaser.Input.Events.POINTER_DOWN, () => this.returnToTitle());
    }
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
    // PC 与快捷栏岩架保持 1.1 的 26px 间距；触控模式放到上方，避开左摇杆与右侧按钮。
    const y = this.touchMode ? 96 : SLOT_TOP - HOTBAR.shelfPadY - 18 - TUTORIAL_HEIGHT;
    const background = addRockPanel(this, 0, 0, TUTORIAL_WIDTH, TUTORIAL_HEIGHT, { moss: true });
    this.tutorialText = this.add.text(20, 12, '', {
      ...caveTextStyle('body', CAVE_TEXT.primary),
      wordWrap: { width: TUTORIAL_WIDTH - 100, useAdvancedWrap: true },
      lineSpacing: 2,
    });
    const close = this.add
      .text(TUTORIAL_WIDTH - 22, 14, '×', { ...caveTextStyle('heading', CAVE_TEXT.glow), fontSize: '20px' })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    close.on('pointerdown', () => {
      if (this.tutorialHint !== null) this.dismissedTutorialHint = this.tutorialHint;
      this.hideTutorialHint();
    });
    const controls = this.add.text(
      20,
      TUTORIAL_HEIGHT - 20,
      this.touchMode
        ? '完成全部步骤后到出口点「交互」回标题 · 「暂停」菜单可提前离开'
        : '完成全部步骤后到出口按 E 回标题 · Esc 暂停菜单可「返回标题」提前离开',
      caveTextStyle('tiny', CAVE_TEXT.secondary),
    );
    this.tutorialContainer = this.add
      .container(x, y, [background, this.tutorialText, close, controls])
      .setDepth(UI_DEPTH.tutorialPanel)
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
    this.closeMapWithoutResume();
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
    this.closeMapWithoutResume();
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
      .rectangle(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, LOGICAL_WIDTH, LOGICAL_HEIGHT, CAVE_COLORS.overlay, 0.6)
      .setDepth(UI_DEPTH.inventoryOverlay)
      .setVisible(false);
    this.panelImage = addRockPanel(this, PANEL_X, PANEL_Y, PANEL_WIDTH, PANEL_HEIGHT, { moss: true, outerGlow: true })
      .setDepth(UI_DEPTH.inventoryPanel)
      .setVisible(false);
    this.panelDecor = [
      addCrystal(this, PANEL_X + PANEL_WIDTH - 6, PANEL_Y + 10, 'teal', true, 2),
      addCrystal(this, PANEL_X + 8, PANEL_Y + PANEL_HEIGHT - 2, 'teal'),
    ].map((crystal) => crystal.setDepth(UI_DEPTH.inventoryFront).setVisible(false));
    this.panelGraphics = this.add.graphics().setDepth(UI_DEPTH.inventoryPanel).setVisible(false);
    this.listGraphics = this.add.graphics().setDepth(UI_DEPTH.inventoryList).setVisible(false);

    // 分隔线：岩面上的一道浅色细缝。
    this.panelGraphics.fillStyle(CAVE_COLORS.rockLight, 0.9);
    this.panelGraphics.fillRect(PANEL_X + 16, PANEL_Y + 64, PANEL_WIDTH - 32, 1);
    this.panelGraphics.fillRect(CRAFT_X - 20, PANEL_Y + 78, 1, PANEL_HEIGHT - 122);
    this.panelGraphics.fillStyle(CAVE_COLORS.rockShadow, 0.9);
    this.panelGraphics.fillRect(PANEL_X + 16, PANEL_Y + 65, PANEL_WIDTH - 32, 1);
    this.panelGraphics.fillRect(CRAFT_X - 19, PANEL_Y + 78, 1, PANEL_HEIGHT - 122);

    this.panelTitle = this.add
      .text(PANEL_X + 20 - 6, PANEL_Y + 14 - 6, '背包 / 制作（已暂停）', { ...caveTextStyle('heading', CAVE_TEXT.glowCore), fontSize: '18px' })
      .setDepth(UI_DEPTH.inventoryText)
      .setVisible(false);
    applyTextGlow(this.panelTitle, CAVE_TEXT.glow, 6);
    this.panelHint = this.add
      .text(
        PANEL_X + 20,
        PANEL_Y + 42,
        this.touchMode
          ? '点道具行选择 · 点底部快捷格放入/替换 · 点配方制作 · 点回血按钮 · 点右上 × 关闭'
          : '↑/↓/滚轮 道具 · 1-6 放入/替换 · C 配方 · Enter 制作 · H 回血 · Tab/Esc 关闭',
        caveTextStyle('tiny', CAVE_TEXT.secondary),
      )
      .setDepth(UI_DEPTH.inventoryText)
      .setVisible(false);
    if (this.touchMode) {
      this.inventoryClose = this.add
        .text(PANEL_X + PANEL_WIDTH - 20, PANEL_Y + 16, '×', {
          ...caveTextStyle('heading', CAVE_TEXT.glow),
          fontSize: '22px',
        })
        .setOrigin(0.5)
        .setDepth(UI_DEPTH.inventoryFront)
        .setInteractive({ useHandCursor: false })
        .setVisible(false);
      this.inventoryClose.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
        markMobileUiPointer(this.registry, pointer.id);
        this.closeInventory();
      });
    }
    this.panelStatus = this.add
      .text(PANEL_X + 20, PANEL_Y + PANEL_HEIGHT - 28, '', caveTextStyle('small', CAVE_TEXT.secondary))
      .setDepth(UI_DEPTH.inventoryFront)
      .setVisible(false);
    this.inventoryEmpty = this.add
      .text(LIST_ROW_LEFT + 12, LIST_TOP + 16, '背包为空', caveTextStyle('body', CAVE_TEXT.muted))
      .setDepth(UI_DEPTH.inventoryText)
      .setVisible(false);
    this.craftTitle = this.add
      .text(CRAFT_X, PANEL_Y + 76, '制作', caveTextStyle('heading', CAVE_TEXT.primary))
      .setDepth(UI_DEPTH.inventoryFront)
      .setVisible(false);
    this.craftPoints = this.add
      .text(CRAFT_X + CRAFT_WIDTH, PANEL_Y + 79, '', caveTextStyle('small', CAVE_TEXT.gold))
      .setOrigin(1, 0)
      .setDepth(UI_DEPTH.inventoryFront)
      .setVisible(false);
    this.craftHint = this.add
      .text(
        CRAFT_X,
        HEAL_BUTTON_TOP + HEAL_BUTTON_HEIGHT + 6,
        this.touchMode ? '点配方直接制作' : 'C 循环选择 · Enter / 点击制作',
        caveTextStyle('tiny', CAVE_TEXT.secondary),
      )
      .setDepth(UI_DEPTH.inventoryFront)
      .setVisible(false);

    for (let index = 0; index < LIST_MAX_ROWS; index += 1) {
      const rowY = LIST_TOP + index * LIST_ROW_HEIGHT;
      this.listIcons.push(
        this.add
          .image(LIST_ROW_LEFT + 18, rowY + LIST_ROW_HEIGHT / 2, '__DEFAULT')
          .setDisplaySize(20, 20)
          .setDepth(UI_DEPTH.inventoryText)
          .setVisible(false),
      );
      this.listNames.push(
        this.add
          .text(LIST_ROW_LEFT + 38, rowY + LIST_ROW_HEIGHT / 2, '', caveTextStyle('body', CAVE_TEXT.primary))
          .setOrigin(0, 0.5)
          .setDepth(UI_DEPTH.inventoryText)
          .setVisible(false),
      );
      this.listQuantities.push(
        this.add
          .text(LIST_ROW_LEFT + LIST_ROW_WIDTH - 100, rowY + LIST_ROW_HEIGHT / 2, '', caveTextStyle('small', CAVE_TEXT.secondary))
          .setOrigin(1, 0.5)
          .setDepth(UI_DEPTH.inventoryText)
          .setVisible(false),
      );
      this.listAssignments.push(
        this.add
          .text(LIST_ROW_LEFT + LIST_ROW_WIDTH - 12, rowY + LIST_ROW_HEIGHT / 2, '', caveTextStyle('small', CAVE_TEXT.muted))
          .setOrigin(1, 0.5)
          .setDepth(UI_DEPTH.inventoryText)
          .setVisible(false),
      );
      if (this.touchMode) {
        const zone = this.add
          .zone(LIST_ROW_LEFT, rowY, LIST_ROW_WIDTH, LIST_ROW_HEIGHT)
          .setOrigin(0)
          .setDepth(UI_DEPTH.inventoryText)
          .setInteractive({ useHandCursor: false })
          .setVisible(false);
        zone.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
          markMobileUiPointer(this.registry, pointer.id);
          if (!this.inventoryOpen) return;
          const owned = this.listEntries();
          if (!owned[index]) return;
          this.inventoryListIndex = index;
          this.refreshInventoryPanel();
        });
        this.listRowZones.push(zone);
      }
    }

    for (let index = 0; index < DEMO_PROGRESSION_CONFIG.recipes.length; index += 1) {
      const recipe = DEMO_PROGRESSION_CONFIG.recipes[index]!;
      const background = this.add
        .rectangle(0, 0, CRAFT_WIDTH, CRAFT_ROW_HEIGHT, CAVE_COLORS.rockDeep, 0.9)
        .setOrigin(0)
        .setStrokeStyle(1, CAVE_COLORS.rockLight, 1)
        .setInteractive({ useHandCursor: true });
      const icon = this.add.image(11, CRAFT_ROW_HEIGHT / 2, '__DEFAULT').setDisplaySize(16, 16);
      const definition = ITEM_CATALOG.get(recipe.itemId);
      const name = this.add
        .text(24, CRAFT_ROW_HEIGHT / 2, definition?.name ?? recipe.itemId, caveTextStyle('small', CAVE_TEXT.primary))
        .setOrigin(0, 0.5);
      const quantity = this.add
        .text(CRAFT_WIDTH - 66, CRAFT_ROW_HEIGHT / 2, `×${recipe.quantity}`, caveTextStyle('tiny', CAVE_TEXT.secondary))
        .setOrigin(1, 0.5);
      const cost = this.add
        .text(CRAFT_WIDTH - 8, CRAFT_ROW_HEIGHT / 2, `${recipe.cost} 点`, caveTextStyle('small', CAVE_TEXT.gold))
        .setOrigin(1, 0.5);
      const container = this.add
        .container(CRAFT_X, CRAFT_TOP + index * (CRAFT_ROW_HEIGHT + CRAFT_ROW_GAP), [
          background, icon, name, quantity, cost,
        ])
        .setDepth(UI_DEPTH.inventoryRecipe)
        .setVisible(false);
      background.on('pointerdown', () => this.craftRecipe(index));
      this.recipeViews.push({ container, background, icon, name, quantity, cost });
    }

    // I15：回血药剂只在背包中使用（设计 1.1 §13#1）：H 或点击此按钮；满血/没有药剂时不消耗。
    this.healButton = this.add
      .rectangle(CRAFT_X, HEAL_BUTTON_TOP, CRAFT_WIDTH, HEAL_BUTTON_HEIGHT, 0x13261d, 1)
      .setOrigin(0)
      .setStrokeStyle(1, CAVE_COLORS.moss, 1)
      .setDepth(UI_DEPTH.inventoryRecipe)
      .setVisible(false)
      .setInteractive({ useHandCursor: true });
    this.healButton.on('pointerdown', () => this.useHealing());
    this.healText = this.add
      .text(CRAFT_X + CRAFT_WIDTH / 2, HEAL_BUTTON_TOP + HEAL_BUTTON_HEIGHT / 2, '', caveTextStyle('small', CAVE_TEXT.success))
      .setOrigin(0.5)
      .setDepth(UI_DEPTH.inventoryFront)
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
    this.mKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.M);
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
    this.mobileControls?.destroy();
    this.mobileControls = null;
    this.registry.set(MOBILE_MOVE_KEY, { x: 0, y: 0 });
    clearMobileUiPointers(this.registry);
    this.destroyMapCanvas();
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
      this.mKey,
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
    this.mKey = null;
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
    const geometry = hotbarGeometry(inventory.slotCount);
    const selected = inventory.selectedSlotIndex;
    const field = this.registry.get('scene.fieldItems');
    const lockedSlot = this.lockedSlotIndex();
    const g = this.hudGraphics;
    const overlay = this.hudOverlay;
    g.clear();
    overlay.clear();
    for (let index = 0; index < inventory.slotCount; index += 1) {
      const rect = geometry.slots[index]!;
      const itemId = slots[index] ?? null;
      const quantity = itemId ? inventory.quantityOf(itemId) : 0;
      const fieldState = itemId ? fieldStateOf(field, itemId) : { recoverable: 0, active: 0 };
      const onField = itemId !== null && quantity === 0 && fieldState.recoverable + fieldState.active > 0;
      const isSelected = index === selected;
      // 晶槽：暗底＋上沿内阴影＋1px 岩边；选中格亮边＋台阶辉光（发光只给选中格）。
      g.fillStyle(CAVE_COLORS.rockDeep, 0.92);
      g.fillRect(rect.x, rect.y, rect.width, rect.height);
      g.fillStyle(CAVE_COLORS.rockShadow, 0.9);
      g.fillRect(rect.x + 1, rect.y + 1, rect.width - 2, 2);
      if (onField) {
        g.fillStyle(CAVE_COLORS.moss, 0.32);
        g.fillRect(rect.x + 2, rect.y + rect.height - 13, rect.width - 4, 11);
      }
      g.lineStyle(1, isSelected ? CAVE_COLORS.glow : CAVE_COLORS.rockLight, 1);
      g.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.width - 1, rect.height - 1);
      if (isSelected) strokeGlowRect(overlay, rect.x, rect.y, rect.width, rect.height, CAVE_COLORS.glow);

      const icon = this.slotIcons[index];
      const number = this.slotNumbers[index];
      const count = this.slotCounts[index];
      const fieldLabel = this.slotFieldLabels[index];
      if (number) number.setColor(isSelected ? CAVE_TEXT.glowCore : CAVE_TEXT.muted);
      if (itemId) {
        const item = ITEM_CATALOG.get(itemId);
        if (icon) {
          this.applyIcon(
            icon,
            item?.icon_asset_id,
            ITEM_VISUAL_CONFIG.hotbarIconPx[itemId] ?? ITEM_VISUAL_CONFIG.defaultHotbarIconPx,
          );
          icon.setAlpha(onField ? 0.35 : 1);
        }
        count?.setText(onField ? '' : `${quantity}`).setVisible(!onField);
        fieldLabel?.setVisible(onField);
      } else {
        icon?.setVisible(false);
        count?.setText('').setVisible(false);
        fieldLabel?.setVisible(false);
      }
    }

    const weaponRect = geometry.weapon;
    g.fillStyle(CAVE_COLORS.rockDeep, 0.92);
    g.fillRect(weaponRect.x, weaponRect.y, weaponRect.width, weaponRect.height);
    g.fillStyle(CAVE_COLORS.rockShadow, 0.9);
    g.fillRect(weaponRect.x + 1, weaponRect.y + 1, weaponRect.width - 2, 2);
    g.lineStyle(1, CAVE_COLORS.rockHighlight, 1);
    g.strokeRect(weaponRect.x + 0.5, weaponRect.y + 0.5, weaponRect.width - 1, weaponRect.height - 1);

    const selectedRect = geometry.slots[selected];
    if (selectedRect) {
      this.selectedCrystal.setPosition(selectedRect.x + selectedRect.width / 2, selectedRect.y + 3).setVisible(true);
    } else {
      this.selectedCrystal.setVisible(false);
    }
    // 已锁定（两段式右键预备中锁定的道具，设计 1.1 §4）：4 枚晶片指向该格＋「已锁定」小字（发光四处之一）。
    const lockedRect = lockedSlot === null ? undefined : geometry.slots[lockedSlot];
    if (lockedRect) {
      drawLockShards(overlay, lockedRect.x, lockedRect.y, lockedRect.width, lockedRect.height);
      this.lockLabel.setPosition(lockedRect.x + lockedRect.width / 2, lockedRect.y - 16).setVisible(true);
    } else {
      this.lockLabel.setVisible(false);
    }

    const weapon = WEAPON_CATALOG.get(inventory.currentWeapon);
    this.applyIcon(this.weaponIcon, weapon?.icon_asset_id, 28);
    this.weaponName.setText(weapon?.name ?? inventory.currentWeapon);

    this.hudSignature = this.hudSignatureOf();
    this.registry.set('ui.currentWeapon', inventory.currentWeapon);
    this.registry.set('ui.selectedSlot', selected);
    this.registry.set('ui.lockedSlot', lockedSlot);
  }

  /** 预备中锁定的快捷格（GameScene 写入 scene.aim）；未预备时为 null。 */
  private lockedSlotIndex(): number | null {
    const aim = this.registry.get('scene.aim') as { active?: unknown; slotIndex?: unknown } | null | undefined;
    return aim?.active === true && typeof aim.slotIndex === 'number' ? aim.slotIndex : null;
  }

  /** 快捷栏外观依赖的全部状态；变化时才重画（每帧只比字符串，不重建图形）。 */
  private hudSignatureOf(): string {
    const inventory = this.runState.inventory;
    const field = this.registry.get('scene.fieldItems');
    const parts: string[] = [String(inventory.selectedSlotIndex), inventory.currentWeapon, String(this.lockedSlotIndex())];
    for (const itemId of inventory.slots) {
      if (!itemId) {
        parts.push('-');
        continue;
      }
      const state = fieldStateOf(field, itemId);
      parts.push(`${itemId}:${inventory.quantityOf(itemId)}:${state.recoverable + state.active > 0 ? 1 : 0}`);
    }
    return parts.join('|');
  }

  private refreshHudIfChanged(): void {
    if (!this.hudGraphics) return;
    if (this.hudSignatureOf() !== this.hudSignature) this.refreshHud();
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
      this.listRowZones[index]?.setVisible(visible);
      if (!ownedItem) continue;

      if (visible && index === this.inventoryListIndex) {
        // 选中行：深青底＋发光边（与选中快捷格同一语言）。
        this.listGraphics.fillStyle(0x1c3a38, 0.95);
        this.listGraphics.fillRect(LIST_ROW_LEFT, rowY + 1, LIST_ROW_WIDTH, LIST_ROW_HEIGHT - 2);
        strokeGlowRect(this.listGraphics, LIST_ROW_LEFT, rowY + 1, LIST_ROW_WIDTH, LIST_ROW_HEIGHT - 2, CAVE_COLORS.glow, 0.7);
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
      assignment?.setColor(backpackOnly ? CAVE_TEXT.success : slot >= 0 ? CAVE_TEXT.glow : CAVE_TEXT.muted);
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
      view.background.setFillStyle(selected ? 0x1c3a38 : CAVE_COLORS.rockDeep, selected ? 1 : 0.9);
      view.background.setStrokeStyle(selected ? 2 : 1, selected ? CAVE_COLORS.glow : CAVE_COLORS.rockLight, 1);
      view.name.setColor(affordable ? CAVE_TEXT.primary : CAVE_TEXT.muted);
      view.cost.setColor(affordable ? CAVE_TEXT.gold : CAVE_TEXT.danger);
      const definition = ITEM_CATALOG.get(recipe.itemId);
      this.applyIcon(view.icon, definition?.icon_asset_id, 16);
      view.icon.setAlpha(affordable ? 1 : 0.5);
    }
    const health = this.runState.health;
    const owned = this.runState.inventory.quantityOf(HEALING_ITEM_ID);
    const usable = owned > 0 && health.alive && health.hp < health.maxHp;
    this.healButton.setVisible(this.inventoryOpen);
    this.healText.setVisible(this.inventoryOpen);
    this.healButton.setFillStyle(usable ? 0x13261d : CAVE_COLORS.rockDeep, 1);
    this.healButton.setStrokeStyle(1, usable ? CAVE_COLORS.mossLight : CAVE_COLORS.rockLight, 1);
    this.healText
      .setText(
        this.touchMode
          ? `点此使用回血药剂 +${HEALING_CONFIG.healHp}HP · 持有 ${owned}`
          : `使用回血药剂（H）+${HEALING_CONFIG.healHp}HP · 持有 ${owned}`,
      )
      .setColor(usable ? CAVE_TEXT.success : CAVE_TEXT.muted);
  }

  private useHealing(): void {
    if (!this.inventoryOpen || this.pauseOpen) return;
    const result = useHealingFromInventory(this.runState, this.inventoryOpen);
    this.panelStatus.setColor(result.ok ? CAVE_TEXT.success : CAVE_TEXT.dangerLight);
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
    this.panelStatus.setColor(result.ok ? CAVE_TEXT.success : CAVE_TEXT.dangerLight);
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
    this.panelStatus.setColor(CAVE_TEXT.secondary);
    this.panelStatus.setText(
      this.touchMode ? '点道具行选择，再点底部快捷格放入或替换' : '选择道具后按 1-6 放入或替换快捷格',
    );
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
    for (const object of this.topHudObjects) object.setVisible(!visible);
    this.panelImage.setVisible(visible);
    for (const decor of this.panelDecor) decor.setVisible(visible);
    this.healButton.setVisible(visible);
    this.healText.setVisible(visible);
    this.panelGraphics.setVisible(visible);
    this.listGraphics.setVisible(visible);
    this.panelTitle.setVisible(visible);
    this.panelHint.setVisible(visible);
    this.inventoryClose?.setVisible(visible);
    this.panelStatus.setVisible(visible);
    this.craftTitle.setVisible(visible);
    this.craftPoints.setVisible(visible);
    this.craftHint.setVisible(visible);
    for (const view of this.recipeViews) view.container.setVisible(visible);
    if (visible) return;
    this.inventoryEmpty.setVisible(false);
    for (const zone of this.listRowZones) zone.setVisible(false);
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
      this.panelStatus.setColor(CAVE_TEXT.dangerLight);
      this.panelStatus.setText('没有可分配的道具');
      return;
    }
    if (selected.quantity <= 0) {
      this.panelStatus.setColor(CAVE_TEXT.dangerLight);
      this.panelStatus.setText('该道具在场上，靠近后按 E 回收才能放入快捷格');
      return;
    }

    const currentItemId = inventory.slots[slotIndex] ?? null;
    const result =
      currentItemId === null
        ? inventory.assignItemToSlot(selected.itemId, slotIndex)
        : inventory.replaceItemInSlot(selected.itemId, slotIndex);
    if (result.ok) {
      this.panelStatus.setColor(CAVE_TEXT.success);
      this.panelStatus.setText(
        currentItemId === null
          ? `已放入快捷格 ${slotIndex + 1}`
          : `已替换快捷格 ${slotIndex + 1}`,
      );
      this.refreshHud();
    } else {
      this.panelStatus.setColor(CAVE_TEXT.dangerLight);
      this.panelStatus.setText(failureText(result.reason, slotIndex));
    }
    this.refreshInventoryPanel();
  }
}
