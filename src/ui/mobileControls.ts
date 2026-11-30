import Phaser from 'phaser';
import { UI_DEPTH } from '../game/depths';
import { CAVE_COLORS, CAVE_TEXT, caveTextStyle } from '../game/ui/caveTheme';
import {
  MOBILE_JOYSTICK,
  MOBILE_MOVE_KEY,
  joystickVector,
  markMobileUiPointer,
} from '../systems/input/mobileInput';

/** 逻辑画布（960×540）内的固定布局；控件都避开小地图、状态板、Boss 条与快捷栏。 */
export const MOBILE_CONTROLS_LAYOUT = {
  joystick: { x: 132, y: 418, labelY: 492 },
  item: { x: 852, y: 422, radius: 46 },
  interact: { x: 742, y: 470, radius: 32 },
  weapon: { x: 744, y: 388, radius: 30 },
  inventory: { x: 816, y: 348, radius: 30 },
  map: { x: 914, y: 160, radius: 28 },
  pause: { x: 914, y: 90, radius: 28 },
  cycleLeft: { x: 270, y: 506, radius: 24 },
  cycleRight: { x: 690, y: 506, radius: 24 },
} as const;

export interface MobileControlsCallbacks {
  readonly onItem: (pointer: Phaser.Input.Pointer) => void;
  readonly onInteract: () => void;
  readonly onInventory: () => void;
  readonly onWeapon: () => void;
  readonly onCycleSlot: (direction: -1 | 1) => void;
  readonly onMap: () => void;
  readonly onPause: () => void;
}

export interface MobileControlsState {
  readonly visible: boolean;
  readonly aimActive: boolean;
  readonly itemName: string | null;
  readonly itemCount: number;
}

interface ButtonView {
  readonly background: Phaser.GameObjects.Arc;
  readonly ring: Phaser.GameObjects.Arc;
  readonly text: Phaser.GameObjects.Text;
  readonly zone: Phaser.GameObjects.Zone;
}

/**
 * 双区触控的屏幕控件（UIScene 内 Phaser 对象，不是 DOM）：
 * 左摇杆写 registry 的移动向量；右侧按钮触发道具/交互/背包/武器/快捷格/地图/暂停。
 * 右侧空白区域的「按下拖动瞄准、松开攻击」由 GameScene 处理。
 */
export class MobileControls {
  private readonly scene: Phaser.Scene;
  private readonly container: Phaser.GameObjects.Container;
  private readonly joystickThumb: Phaser.GameObjects.Arc;
  private readonly joystickZone: Phaser.GameObjects.Zone;
  private readonly itemView: ButtonView;
  private readonly itemSub: Phaser.GameObjects.Text;
  private pointerId: number | null = null;
  private itemKey = '';

  constructor(scene: Phaser.Scene, callbacks: MobileControlsCallbacks) {
    this.scene = scene;
    this.container = scene.add.container(0, 0).setDepth(UI_DEPTH.mobileControls);

    const joy = MOBILE_CONTROLS_LAYOUT.joystick;
    const base = scene.add
      .circle(joy.x, joy.y, MOBILE_JOYSTICK.radius, CAVE_COLORS.rockDeep, 0.42)
      .setStrokeStyle(3, CAVE_COLORS.glow, 0.55);
    const inner = scene.add
      .circle(joy.x, joy.y, MOBILE_JOYSTICK.travel, 0, 0)
      .setStrokeStyle(1, CAVE_COLORS.glow, 0.3);
    this.joystickThumb = scene.add
      .circle(joy.x, joy.y, 24, CAVE_COLORS.rockMid, 0.9)
      .setStrokeStyle(2, CAVE_COLORS.glowCore, 0.8);
    const joyLabel = scene.add
      .text(joy.x, joy.labelY, '移动', caveTextStyle('tiny', CAVE_TEXT.secondary))
      .setOrigin(0.5);
    this.joystickZone = scene.add
      .zone(joy.x, joy.y, MOBILE_JOYSTICK.radius * 2.5, MOBILE_JOYSTICK.radius * 2.5)
      .setInteractive({ useHandCursor: false });
    this.joystickZone.on(Phaser.Input.Events.POINTER_DOWN, this.handleJoystickDown, this);
    this.container.add([base, inner, this.joystickThumb, joyLabel, this.joystickZone]);

    this.itemView = this.createButton(
      MOBILE_CONTROLS_LAYOUT.item.x,
      MOBILE_CONTROLS_LAYOUT.item.y,
      MOBILE_CONTROLS_LAYOUT.item.radius,
      '道具',
      callbacks.onItem,
      true,
    );
    this.itemView.text.setY(MOBILE_CONTROLS_LAYOUT.item.y - 7);
    this.itemSub = scene.add
      .text(MOBILE_CONTROLS_LAYOUT.item.x, MOBILE_CONTROLS_LAYOUT.item.y + 18, '未选', {
        ...caveTextStyle('tiny', CAVE_TEXT.secondary),
        align: 'center',
      })
      .setOrigin(0.5);
    this.container.add(this.itemSub);

    this.createButton(
      MOBILE_CONTROLS_LAYOUT.interact.x,
      MOBILE_CONTROLS_LAYOUT.interact.y,
      MOBILE_CONTROLS_LAYOUT.interact.radius,
      '交互',
      callbacks.onInteract,
    );
    this.createButton(
      MOBILE_CONTROLS_LAYOUT.weapon.x,
      MOBILE_CONTROLS_LAYOUT.weapon.y,
      MOBILE_CONTROLS_LAYOUT.weapon.radius,
      '武器',
      callbacks.onWeapon,
    );
    this.createButton(
      MOBILE_CONTROLS_LAYOUT.inventory.x,
      MOBILE_CONTROLS_LAYOUT.inventory.y,
      MOBILE_CONTROLS_LAYOUT.inventory.radius,
      '背包',
      callbacks.onInventory,
    );
    this.createButton(
      MOBILE_CONTROLS_LAYOUT.map.x,
      MOBILE_CONTROLS_LAYOUT.map.y,
      MOBILE_CONTROLS_LAYOUT.map.radius,
      '地图',
      callbacks.onMap,
    );
    this.createButton(
      MOBILE_CONTROLS_LAYOUT.pause.x,
      MOBILE_CONTROLS_LAYOUT.pause.y,
      MOBILE_CONTROLS_LAYOUT.pause.radius,
      '暂停',
      callbacks.onPause,
    );
    this.createButton(
      MOBILE_CONTROLS_LAYOUT.cycleLeft.x,
      MOBILE_CONTROLS_LAYOUT.cycleLeft.y,
      MOBILE_CONTROLS_LAYOUT.cycleLeft.radius,
      '◀',
      () => callbacks.onCycleSlot(-1),
    );
    this.createButton(
      MOBILE_CONTROLS_LAYOUT.cycleRight.x,
      MOBILE_CONTROLS_LAYOUT.cycleRight.y,
      MOBILE_CONTROLS_LAYOUT.cycleRight.radius,
      '▶',
      () => callbacks.onCycleSlot(1),
    );

    scene.input.on(Phaser.Input.Events.POINTER_MOVE, this.handlePointerMove, this);
    scene.input.on(Phaser.Input.Events.POINTER_UP, this.handlePointerUp, this);
    scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.handlePointerUp, this);
    scene.input.on(Phaser.Input.Events.GAME_OUT, this.handleGameOut, this);
  }

  update(state: MobileControlsState): void {
    const wasVisible = this.container.visible;
    this.container.setVisible(state.visible);
    if (wasVisible !== state.visible && !state.visible) this.resetJoystick();
    if (!state.visible) return;

    const key = JSON.stringify([state.aimActive, state.itemName, state.itemCount]);
    if (key !== this.itemKey) {
      this.itemKey = key;
      const title = state.aimActive ? '取消' : state.itemName ?? '道具';
      const sub = state.aimActive ? '预备中' : state.itemName ? `×${state.itemCount}` : '未选';
      this.itemView.text.setText(title);
      this.itemSub.setText(sub);
      const accent = state.aimActive ? CAVE_COLORS.danger : CAVE_COLORS.glow;
      this.itemView.background.setFillStyle(state.aimActive ? 0x2b1218 : CAVE_COLORS.rockDeep, 0.78);
      this.itemView.background.setStrokeStyle(2, accent, 0.9);
      this.itemView.ring.setStrokeStyle(3, accent, 0.25);
      this.itemView.text.setColor(state.aimActive ? CAVE_TEXT.dangerLight : CAVE_TEXT.glowCore);
    }
  }

  destroy(): void {
    this.scene.input.off(Phaser.Input.Events.POINTER_MOVE, this.handlePointerMove, this);
    this.scene.input.off(Phaser.Input.Events.POINTER_UP, this.handlePointerUp, this);
    this.scene.input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.handlePointerUp, this);
    this.scene.input.off(Phaser.Input.Events.GAME_OUT, this.handleGameOut, this);
    this.resetJoystick();
    this.container.destroy(true);
  }

  private createButton(
    x: number,
    y: number,
    radius: number,
    label: string,
    onPress: (pointer: Phaser.Input.Pointer) => void,
    primary = false,
  ): ButtonView {
    const ring = this.scene.add
      .circle(x, y, radius + 5, 0, 0)
      .setStrokeStyle(3, CAVE_COLORS.glow, primary ? 0.3 : 0.18);
    const background = this.scene.add
      .circle(x, y, radius, CAVE_COLORS.rockDeep, 0.74)
      .setStrokeStyle(2, CAVE_COLORS.glow, primary ? 0.85 : 0.55);
    const text = this.scene.add
      .text(x, y, label, {
        ...caveTextStyle('bodyStrong', primary ? CAVE_TEXT.glowCore : CAVE_TEXT.primary),
        fontSize: primary ? '14px' : radius <= 26 ? '15px' : '12px',
        align: 'center',
      })
      .setOrigin(0.5);
    const zone = this.scene.add
      .zone(x, y, radius * 2.15, radius * 2.15)
      .setInteractive({ useHandCursor: false });
    zone.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      markMobileUiPointer(this.scene.registry, pointer.id);
      this.pressFeedback(background, text, true);
      onPress(pointer);
    });
    zone.on(Phaser.Input.Events.POINTER_UP, () => this.pressFeedback(background, text, false));
    zone.on(Phaser.Input.Events.POINTER_OUT, () => this.pressFeedback(background, text, false));
    this.container.add([ring, background, text, zone]);
    return { background, ring, text, zone };
  }

  private pressFeedback(background: Phaser.GameObjects.Arc, text: Phaser.GameObjects.Text, pressed: boolean): void {
    background.setFillStyle(pressed ? CAVE_COLORS.rockMid : CAVE_COLORS.rockDeep, pressed ? 0.95 : 0.74);
    text.setScale(pressed ? 0.92 : 1);
    background.setScale(pressed ? 0.96 : 1);
  }

  private handleJoystickDown(pointer: Phaser.Input.Pointer): void {
    if (this.pointerId !== null) return;
    markMobileUiPointer(this.scene.registry, pointer.id);
    this.pointerId = pointer.id;
    this.updateJoystick(pointer);
  }

  private handlePointerMove(pointer: Phaser.Input.Pointer): void {
    if (pointer.id !== this.pointerId) return;
    this.updateJoystick(pointer);
  }

  private handlePointerUp(pointer: Phaser.Input.Pointer): void {
    if (pointer.id !== this.pointerId) return;
    this.resetJoystick();
  }

  private handleGameOut(): void {
    this.resetJoystick();
  }

  private updateJoystick(pointer: Phaser.Input.Pointer): void {
    const joy = MOBILE_CONTROLS_LAYOUT.joystick;
    const dx = pointer.x - joy.x;
    const dy = pointer.y - joy.y;
    const distance = Math.hypot(dx, dy);
    const scale = distance > MOBILE_JOYSTICK.travel ? MOBILE_JOYSTICK.travel / distance : 1;
    this.joystickThumb.setPosition(joy.x + dx * scale, joy.y + dy * scale);
    this.scene.registry.set(MOBILE_MOVE_KEY, joystickVector(dx, dy, MOBILE_JOYSTICK.travel, MOBILE_JOYSTICK.deadZone));
  }

  private resetJoystick(): void {
    this.pointerId = null;
    const joy = MOBILE_CONTROLS_LAYOUT.joystick;
    this.joystickThumb.setPosition(joy.x, joy.y);
    this.scene.registry.set(MOBILE_MOVE_KEY, { x: 0, y: 0 });
  }
}
