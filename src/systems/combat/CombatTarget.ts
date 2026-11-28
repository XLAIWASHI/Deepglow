import type Phaser from 'phaser';
import { animationKeyFor } from '../../assets/animations';
import type { ArcadeBodyGeometry } from '../physics/arcadeBody';
import { Damageable, type DamageResult } from './health';
import { COMBAT_LABEL_DEPTH_OFFSET, COMBAT_TARGET_DEFAULT_DEPTH } from '../../game/depths';

export interface CombatTargetAnimations {
  idle?: string;
  move?: string;
  hurt?: string;
  death?: string;
}

export interface CombatTargetOptions {
  id: string;
  texture: string;
  x: number;
  y: number;
  maxHp: number;
  label?: string;
  labelOffsetY?: number;
  labelColor?: string;
  baseTint?: number;
  flashMs?: number;
  respawnMs?: number | null;
  depth?: number;
  body?: ArcadeBodyGeometry;
  animations?: CombatTargetAnimations;
  immovable?: boolean;
  onChange?: (target: CombatTarget) => void;
}

export interface CombatTargetSnapshot {
  id: string;
  assetId: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  visible: boolean;
}

const DEFAULT_FLASH_MS = 80;
const LABEL_DEPTH_OFFSET = COMBAT_LABEL_DEPTH_OFFSET;

/**
 * 训练靶/敌人的通用受伤、死亡、显隐与可选复活组件。
 *
 * I01 复核：受击闪白、死亡隐藏、训练靶复活都走场景 Clock 的 delayedCall。它只靠 TimerEvent 的
 * delta 推进——GameScene 慢动作时 `time.timeScale` 同步为 35%，场景暂停时 Clock 不推进，
 * 恢复不补算——与 worldNow 同一倍率，因此不改为手动计时；这里不读 `Clock.now` 做到期比较。
 */
export class CombatTarget {
  readonly id: string;
  readonly assetId: string;
  readonly maxHp: number;
  readonly sprite: Phaser.Physics.Arcade.Sprite;

  private readonly scene: Phaser.Scene;
  private readonly state: Damageable;
  private readonly body: Phaser.Physics.Arcade.Body;
  private readonly label?: Phaser.GameObjects.Text;
  private readonly labelText?: string;
  private readonly labelOffsetY: number;
  private readonly baseTint: number | undefined;
  private readonly flashMs: number;
  private readonly respawnMs: number | null;
  private readonly initialX: number;
  private readonly initialY: number;
  private readonly onChange?: (target: CombatTarget) => void;
  private readonly animations?: CombatTargetAnimations;
  private moving = false;
  private flashTimer?: Phaser.Time.TimerEvent;
  private deathTimer?: Phaser.Time.TimerEvent;
  private respawnTimer?: Phaser.Time.TimerEvent;

  constructor(scene: Phaser.Scene, options: CombatTargetOptions) {
    this.scene = scene;
    this.id = options.id;
    this.assetId = options.texture;
    this.maxHp = options.maxHp;
    this.state = new Damageable(options.maxHp);
    this.initialX = options.x;
    this.initialY = options.y;
    this.labelText = options.label;
    this.labelOffsetY = options.labelOffsetY ?? -38;
    this.baseTint = options.baseTint;
    this.flashMs = options.flashMs ?? DEFAULT_FLASH_MS;
    this.respawnMs = options.respawnMs ?? null;
    this.onChange = options.onChange;
    this.animations = options.animations;

    this.sprite = scene.physics.add
      .sprite(options.x, options.y, options.texture)
      .setOrigin(0.5, 1)
      .setDepth(options.depth ?? COMBAT_TARGET_DEFAULT_DEPTH);
    const body = this.sprite.body;
    if (!body) throw new Error(`战斗目标缺少物理 body：${options.id}`);
    this.body = body as Phaser.Physics.Arcade.Body;
    this.body.setAllowGravity(false);
    if (options.body) {
      this.body.setSize(options.body.width, options.body.height, false);
      this.body.setOffset(options.body.left, options.body.top);
    }
    if (options.immovable) {
      this.body.setImmovable(true);
      this.body.moves = false;
      this.body.updateFromGameObject();
    }

    if (this.labelText) {
      this.label = scene.add
        .text(options.x, options.y + this.labelOffsetY, this.labelValue(), {
          fontFamily: 'monospace',
          fontSize: '11px',
          color: options.labelColor ?? '#ffd166',
          backgroundColor: 'rgba(12,20,29,0.85)',
          padding: { x: 4, y: 2 },
        })
        .setOrigin(0.5, 1)
        .setDepth((options.depth ?? COMBAT_TARGET_DEFAULT_DEPTH) + LABEL_DEPTH_OFFSET);
    }
    this.restoreTint();
    this.playAnimation(this.animations?.idle);
  }

  get hp(): number {
    return this.state.hp;
  }

  get alive(): boolean {
    return this.state.alive;
  }

  get x(): number {
    return this.sprite.x;
  }

  get y(): number {
    return this.sprite.y;
  }

  get visible(): boolean {
    return this.sprite.visible;
  }

  applyDamage(amount: number): DamageResult {
    const result = this.state.applyDamage(amount);
    if (result.appliedDamage <= 0) return result;

    this.flash();
    this.updateLabel();
    const animationId = result.died ? this.animations?.death : this.animations?.hurt;
    const animationKey = this.playAnimation(animationId);
    if (result.died) {
      if (animationKey) {
        this.sprite.once(`animationcomplete-${animationKey}`, () => this.hide());
      } else if (this.flashMs > 0) {
        this.deathTimer = this.scene.time.delayedCall(this.flashMs, () => this.hide());
      } else {
        this.hide();
      }
    } else if (animationKey) {
      this.sprite.once(`animationcomplete-${animationKey}`, () => {
        if (this.alive) {
          this.playAnimation(this.moving ? this.animations?.move : this.animations?.idle);
        }
      });
    }
    this.onChange?.(this);
    return result;
  }

  setVelocity(x: number, y: number): void {
    if (!this.alive) {
      this.body.setVelocity(0, 0);
      return;
    }
    this.body.setVelocity(x, y);
  }

  setMotion(vx: number, vy: number): void {
    if (!this.alive) return;
    if (Math.abs(vx) > 0.5) this.sprite.setFlipX(vx < 0);
    const moving = Math.hypot(vx, vy) > 0.5;
    if (moving === this.moving) {
      const moveId = this.animations?.move;
      const moveKey = moveId ? animationKeyFor(this.assetId, moveId) : null;
      if (moving && moveKey && this.sprite.anims.currentAnim?.key === moveKey && !this.sprite.anims.isPlaying) {
        this.playAnimation(moveId);
      }
      return;
    }
    this.moving = moving;
    this.playAnimation(moving ? this.animations?.move : this.animations?.idle);
  }

  syncLabel(): void {
    this.label?.setPosition(this.sprite.x, this.sprite.y + this.labelOffsetY);
  }

  hide(): void {
    this.clearFlash();
    this.deathTimer?.remove(false);
    this.deathTimer = undefined;
    this.body.setVelocity(0, 0);
    this.body.enable = false;
    this.sprite.anims.stop();
    this.sprite.setActive(false).setVisible(false);
    this.restoreTint();
    this.label?.setVisible(false);
    this.onChange?.(this);
    if (this.respawnMs !== null) {
      this.respawnTimer?.remove(false);
      this.respawnTimer = this.scene.time.delayedCall(this.respawnMs, () => this.respawn());
    }
  }

  respawn(): void {
    this.respawnTimer?.remove(false);
    this.respawnTimer = undefined;
    this.state.reset();
    this.sprite.setPosition(this.initialX, this.initialY).setActive(true).setVisible(true);
    this.restoreTint();
    this.body.enable = true;
    this.body.reset(this.initialX, this.initialY);
    this.sprite.setActive(true).setVisible(true);
    this.label?.setVisible(true);
    this.updateLabel();
    this.syncLabel();
    this.moving = false;
    this.playAnimation(this.animations?.idle);
    this.onChange?.(this);
  }

  snapshot(): CombatTargetSnapshot {
    return {
      id: this.id,
      assetId: this.assetId,
      x: this.sprite.x,
      y: this.sprite.y,
      hp: this.state.hp,
      maxHp: this.state.maxHp,
      alive: this.state.alive,
      visible: this.sprite.visible,
    };
  }

  destroy(): void {
    this.flashTimer?.remove(false);
    this.deathTimer?.remove(false);
    this.respawnTimer?.remove(false);
    this.label?.destroy();
    this.sprite.destroy();
  }

  private playAnimation(animationId: string | undefined): string | null {
    if (!animationId) return null;
    const key = animationKeyFor(this.assetId, animationId);
    if (!this.scene.anims.exists(key)) return null;
    if (this.sprite.anims.currentAnim?.key !== key || !this.sprite.anims.isPlaying) {
      this.sprite.play(key, true);
    }
    return key;
  }

  private flash(): void {
    this.flashTimer?.remove(false);
    this.sprite.setTintFill(0xffffff);
    if (this.flashMs <= 0) {
      this.restoreTint();
      return;
    }
    this.flashTimer = this.scene.time.delayedCall(this.flashMs, () => {
      this.flashTimer = undefined;
      if (this.sprite.active) this.restoreTint();
    });
  }

  private clearFlash(): void {
    this.flashTimer?.remove(false);
    this.flashTimer = undefined;
    this.restoreTint();
  }

  private restoreTint(): void {
    this.sprite.clearTint();
    if (this.baseTint !== undefined) this.sprite.setTint(this.baseTint);
  }

  private labelValue(): string {
    return `${this.labelText ?? this.id} HP ${this.state.hp}/${this.state.maxHp}`;
  }

  private updateLabel(): void {
    this.label?.setText(this.labelValue());
  }
}