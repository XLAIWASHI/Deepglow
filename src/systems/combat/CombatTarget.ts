import type Phaser from 'phaser';
import { animationKeyFor } from '../../assets/animations';
import type { ArcadeBodyGeometry } from '../physics/arcadeBody';
import { Damageable, type DamageResult } from './health';
import { COMBAT_LABEL_DEPTH_OFFSET, COMBAT_TARGET_DEFAULT_DEPTH } from '../../game/depths';
import { CAVE_COLORS } from '../../game/ui/caveTheme';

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
  /**
   * 用户要求（2026-11-28）：敌人/训练靶头顶不再显示名字文字，只保留血条。
   * 该字段不再用于文字内容，只作为“是否悬浮显示血条”的开关（沿用原有判断，
   * 不强行改调用点传参）；未来如需按目标类型定制展示，可在此扩展。
   */
  label?: string;
  labelOffsetY?: number;
  /** 不再用于血条着色（颜色改为按 hp 比例从调色板取色），保留字段避免调用点类型报错。 */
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

/** 头顶血条尺寸：16px 格子下取 1.5 格宽、不到半格高，避免遮挡视野。 */
const HEALTH_BAR_WIDTH = 24;
const HEALTH_BAR_HEIGHT = 4;
const HEALTH_BAR_BORDER = 1;

/**
 * 血条按 hp 比例取色：高血量绿/青、中段金黄、低于 25% 变危险红——
 * 阈值沿用 UIScene.ts 玩家血条文字"低于 25% 变危险色"的那套切换逻辑，只是这里连填充色一起换，
 * 颜色全部取自已有的 CAVE_COLORS 调色板，不新编硬编码颜色。
 */
function healthBarColors(ratio: number): { fill: number; fillLight: number } {
  if (ratio <= 0.25) return { fill: CAVE_COLORS.danger, fillLight: CAVE_COLORS.dangerLight };
  if (ratio <= 0.5) return { fill: CAVE_COLORS.gold, fillLight: CAVE_COLORS.gold };
  return { fill: CAVE_COLORS.moss, fillLight: CAVE_COLORS.mossLight };
}

/**
 * 训练靶/敌人的通用受伤、死亡、显隐与可选复活组件。
 *
 * I01 复核：受击闪白、死亡隐藏、训练靶复活都走场景 Clock 的 delayedCall。它只靠 TimerEvent 的
 * delta 推进——GameScene 慢动作时 `time.timeScale` 同步为 35%，场景暂停时 Clock 不推进，
 * 恢复不补算——与 worldNow 同一倍率，因此不改为手动计时；这里不读 `Clock.now` 做到期比较。
 *
 * 2026-11-28：头顶不再显示名字文字，改为一条跟随 sprite 的图形血条（Graphics 绘制，非 Text）。
 */
export class CombatTarget {
  readonly id: string;
  readonly assetId: string;
  readonly maxHp: number;
  readonly sprite: Phaser.Physics.Arcade.Sprite;

  private readonly scene: Phaser.Scene;
  private readonly state: Damageable;
  private readonly body: Phaser.Physics.Arcade.Body;
  private readonly healthBar?: Phaser.GameObjects.Graphics;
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
      this.healthBar = scene.add
        .graphics()
        .setPosition(options.x, options.y + this.labelOffsetY)
        .setDepth((options.depth ?? COMBAT_TARGET_DEFAULT_DEPTH) + LABEL_DEPTH_OFFSET);
      this.drawHealthBar();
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
    this.drawHealthBar();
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
    this.healthBar?.setPosition(this.sprite.x, this.sprite.y + this.labelOffsetY);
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
    this.healthBar?.setVisible(false);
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
    this.healthBar?.setVisible(true);
    this.drawHealthBar();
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
    this.healthBar?.destroy();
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

  /** M7：覆盖性 tint（如冰块）用 setTintFill 整体替换像素色（乘法 tint 在高饱和原色精灵上几乎看不出变化），
   * 结束时安全恢复到 baseTint（桃金 tint 等），不是裸 clearTint。 */
  setOverlayTint(color: number | null): void {
    if (color === null) this.restoreTint();
    else this.sprite.setTintFill(color);
  }

  /**
   * 重绘头顶血条：外描边 + 底槽 + 按 hp/maxHp 比例填充的色块（不画名字）。
   * 始终显示一条血条（哪怕满血）——训练靶/敌人出生或复活时一律可见，不做"满血隐藏"，
   * 这样玩家不会误以为"没有血条=不可打"，也避免"血条忽隐忽现"的歧义，是最简单、最不会
   * 产生误解的方案（项目里玩家自己的 HP 条同样是无论满血与否都常驻显示）。
   */
  private drawHealthBar(): void {
    if (!this.healthBar) return;
    const ratio = this.state.maxHp > 0 ? Math.max(0, Math.min(1, this.state.hp / this.state.maxHp)) : 0;
    const { fill, fillLight } = healthBarColors(ratio);
    const halfWidth = HEALTH_BAR_WIDTH / 2;
    const g = this.healthBar;
    g.clear();
    g.fillStyle(CAVE_COLORS.rockShadow, 0.9);
    g.fillRect(
      -halfWidth - HEALTH_BAR_BORDER,
      -HEALTH_BAR_BORDER,
      HEALTH_BAR_WIDTH + HEALTH_BAR_BORDER * 2,
      HEALTH_BAR_HEIGHT + HEALTH_BAR_BORDER * 2,
    );
    g.fillStyle(CAVE_COLORS.hpBack, 1);
    g.fillRect(-halfWidth, 0, HEALTH_BAR_WIDTH, HEALTH_BAR_HEIGHT);
    const filledWidth = Math.round(HEALTH_BAR_WIDTH * ratio);
    if (filledWidth > 0) {
      g.fillStyle(fill, 1);
      g.fillRect(-halfWidth, 0, filledWidth, HEALTH_BAR_HEIGHT);
      g.fillStyle(fillLight, 0.9);
      g.fillRect(-halfWidth, 0, filledWidth, 1);
    }
  }
}
