import type Phaser from 'phaser';
import { animationKeyFor } from '../../assets/animations';
import type { MoveVector, InputMap } from '../../systems/input/InputMap';
import type { PlayerDefinition } from '../../types/gameplay';

export type PlayerFacing = 'down' | 'up' | 'left' | 'right';

export interface PlayerSnapshot {
  foot: MoveVector;
  velocity: MoveVector;
  animation: string;
}

const RUN_ASSET_ID = 'player_run';
const DIRECTIONAL_ATTACK_ASSET_ID = 'player_stand';
const MILK_DRAGON_RUN_ASSET_ID = 'player_milk_dragon_run';
const MILK_DRAGON_IDLE_ASSET_ID = 'player_milk_dragon_idle';
const MILK_DRAGON_STAND_ASSET_ID = 'player_milk_dragon_stand';
const IDLE_ANIMATION_ID = 'idle';

export function facingFromMove(
  move: MoveVector,
  fallback: PlayerFacing = 'down',
): PlayerFacing {
  if (move.x === 0 && move.y === 0) return fallback;
  if (Math.abs(move.x) >= Math.abs(move.y)) {
    return move.x < 0 ? 'left' : 'right';
  }
  return move.y < 0 ? 'up' : 'down';
}

export function runAnimationKeyFor(facing: PlayerFacing, transformed = false): string {
  return animationKeyFor(transformed ? MILK_DRAGON_RUN_ASSET_ID : RUN_ASSET_ID, `run_${facing}`);
}

export function facingFromAim(
  aim: MoveVector,
  fallback: PlayerFacing = 'down',
): PlayerFacing {
  if (aim.x === 0 && aim.y === 0) return fallback;
  if (Math.abs(aim.x) > Math.abs(aim.y)) return aim.x < 0 ? 'left' : 'right';
  return aim.y < 0 ? 'up' : 'down';
}

export function directionalAttackFrame(facing: Exclude<PlayerFacing, 'down'>): number {
  if (facing === 'up') return 0;
  // player_stand 图集帧序（src/config/buildFromDesign.ts PLAYER_ASSETS 的
  // stand_up/stand_left/stand_right 命名动画，对应素材清单 §2.4“上/左/右站姿各 1 帧”）：
  // 帧0=上，帧1=左，帧2=右。此前 right/left 取反，导致朝左右攻击时站姿贴反。
  return facing === 'left' ? 1 : 2;
}

export function attackAnimationFor(mode: 'projectile' | 'melee'): { assetId: string; animationId: string } {
  return mode === 'projectile'
    ? { assetId: 'player_pistol_attack', animationId: 'pistol_attack' }
    : { assetId: 'player_knife_attack', animationId: 'knife_attack' };
}

export function transformedAttackAnimationFor(facing: PlayerFacing): { assetId: string; animationId: string } {
  return { assetId: 'player_milk_dragon_attack', animationId: `attack_${facing}` };
}

/** 只写 body 速度与动画；位移和碰撞完全交给 Arcade。 */
export class PlayerController {
  private readonly body: Phaser.Physics.Arcade.Body;
  private readonly speed: number;
  private readonly idleKey: string;
  private facing: PlayerFacing = 'down';
  private currentAnimation: string;
  private actionAnimation: string | null = null;
  private actionTimer?: Phaser.Time.TimerEvent;
  private actionSerial = 0;
  private speedMultiplier = 1;
  private transformed = false;
  private poseTween?: Phaser.Tweens.Tween;

  constructor(
    private readonly sprite: Phaser.Physics.Arcade.Sprite,
    private readonly input: InputMap,
    definition: PlayerDefinition,
  ) {
    const body = sprite.body;
    if (!body) throw new Error('玩家精灵缺少物理 body');
    this.body = body as Phaser.Physics.Arcade.Body;
    this.speed = definition.stats.speed;
    this.idleKey = animationKeyFor(definition.asset_id, IDLE_ANIMATION_ID);
    this.currentAnimation = this.idleKey;
    this.sprite.play(this.idleKey);
  }

  update(): PlayerSnapshot {
    const move = this.input.read();
    const moving = move.x !== 0 || move.y !== 0;
    if (moving) this.facing = facingFromMove(move, this.facing);

    const speed = this.speed * this.speedMultiplier;
    this.body.setVelocity(move.x * speed, move.y * speed);

    if (!this.actionAnimation) {
      if (moving) this.playAnimation(runAnimationKeyFor(this.facing, this.transformed));
      else this.playIdlePose();
    }

    return {
      foot: { x: this.sprite.x, y: this.sprite.y },
      velocity: { x: this.body.velocity.x, y: this.body.velocity.y },
      animation: this.actionAnimation ?? this.currentAnimation,
    };
  }

  playAttack(mode: 'projectile' | 'melee', aim: MoveVector): void {
    this.facing = facingFromAim(aim, this.facing);
    if (this.transformed) {
      const action = transformedAttackAnimationFor(this.facing);
      const key = animationKeyFor(action.assetId, action.animationId);
      if (!this.sprite.scene.anims.exists(key)) return;
      const serial = ++this.actionSerial;
      this.actionTimer?.remove(false);
      this.poseTween?.remove();
      this.poseTween = undefined;
      this.sprite.setFlipX(false);
      this.sprite.setAngle(0);
      this.sprite.setScale(1);
      this.actionAnimation = key;
      this.currentAnimation = key;
      this.sprite.play(key, true);
      this.sprite.once(`animationcomplete-${key}`, () => this.finishAction(serial));
      return;
    }
    const action = attackAnimationFor(mode);
    const key = animationKeyFor(action.assetId, action.animationId);
    if (!this.sprite.scene.anims.exists(key)) return;
    const serial = ++this.actionSerial;
    this.actionTimer?.remove(false);
    this.poseTween?.remove();
    this.poseTween = undefined;
    this.sprite.setFlipX(false);
    this.sprite.setAngle(0);
    this.sprite.setScale(1);
    if (this.facing === 'down') {
      this.actionAnimation = key;
      this.currentAnimation = key;
      this.sprite.play(key, true);
      this.sprite.once(`animationcomplete-${key}`, () => this.finishAction(serial));
      return;
    }

    this.sprite.anims.stop();
    this.sprite.setTexture(DIRECTIONAL_ATTACK_ASSET_ID, directionalAttackFrame(this.facing));
    this.actionAnimation = `${DIRECTIONAL_ATTACK_ASSET_ID}:attack_pose_${this.facing}`;
    this.currentAnimation = this.actionAnimation;
    const duration = this.sprite.scene.anims.get(key).duration;
    // Bug 修复（2026-11-28，I30 第 19 条）：侧向/向上攻击确认缺少真实逐帧动画素材（player_stand 只有
    // 站姿单帧），不新画美术，改用纯程序化 tween（角度摆动 + 轻微缩放）模拟挥砍的"动作感"——只动视觉
    // 属性（angle/scale），不碰 sprite.x/y，不影响 Arcade body 位置与命中判定（判定只读 aim 向量）。
    this.poseTween = this.playPoseSwingTween(this.facing, Math.max(1, duration));
    // I01 复核：攻击姿态时长走场景 Clock（随慢动作 35%、暂停不推进），与世界时间同倍率。
    this.actionTimer = this.sprite.scene.time.delayedCall(Math.max(1, duration), () => this.finishAction(serial));
  }

  /** 侧向/向上攻击的程序化挥砍动作：角度摆动＋轻微拉伸，yoyo 回到原始姿态，时长贴合武器动画时长。 */
  private playPoseSwingTween(facing: Exclude<PlayerFacing, 'down'>, durationMs: number): Phaser.Tweens.Tween {
    const swingAngle = facing === 'left' ? -10 : facing === 'right' ? 10 : 7;
    const half = Math.max(1, durationMs / 2);
    return this.sprite.scene.tweens.add({
      targets: this.sprite,
      angle: { from: 0, to: swingAngle },
      scaleX: { from: 1, to: 1.12 },
      scaleY: { from: 1, to: 0.92 },
      duration: half,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => {
        this.sprite.setAngle(0);
        this.sprite.setScale(1);
      },
    });
  }

  setTransformed(transformed: boolean): void {
    if (this.transformed === transformed) return;
    this.transformed = transformed;
    this.actionSerial += 1;
    this.actionTimer?.remove(false);
    this.actionTimer = undefined;
    this.poseTween?.remove();
    this.poseTween = undefined;
    this.actionAnimation = null;
    this.currentAnimation = '';
    this.sprite.setAngle(0);
    this.sprite.setScale(1);
    this.sprite.setFlipX(false);
    this.playIdlePose();
  }

  setSpeedMultiplier(multiplier: number): void {
    this.speedMultiplier = Math.max(0, multiplier);
  }

  /** 场景暂停时清零速度，避免恢复后的第一帧用旧速度位移。 */
  halt(): PlayerSnapshot {
    this.actionSerial += 1;
    this.actionTimer?.remove(false);
    this.poseTween?.remove();
    this.poseTween = undefined;
    this.sprite.setAngle(0);
    this.sprite.setScale(1);
    this.actionAnimation = null;
    this.currentAnimation = '';
    this.sprite.setFlipX(false);
    this.body.setVelocity(0, 0);
    this.playIdlePose();
    return {
      foot: { x: this.sprite.x, y: this.sprite.y },
      velocity: { x: 0, y: 0 },
      animation: this.currentAnimation,
    };
  }

  private finishAction(serial: number): void {
    if (serial !== this.actionSerial) return;
    this.actionAnimation = null;
    this.actionTimer = undefined;
    this.poseTween?.remove();
    this.poseTween = undefined;
    this.sprite.setAngle(0);
    this.sprite.setScale(1);
    this.currentAnimation = '';
    this.sprite.setFlipX(false);
    this.playIdlePose();
  }

  private playAnimation(animation: string): void {
    if (this.currentAnimation !== animation) {
      this.sprite.play(animation);
      this.currentAnimation = animation;
    }
  }

  /**
   * Bug 修复（2026-11-28）：停止移动时的待机表现——`player_idle` 素材只交付了「朝下」4 帧待机循环
   * （见 buildFromDesign.ts PLAYER_SHEETS），没有朝上/左/右的待机动画。旧逻辑无条件播放这唯一的
   * 朝下 idle 动画，导致朝上/左/右走到停下时画面错误地"转回正面"。
   * 修复：朝下时仍播放真实的 idle 循环动画；其余三个方向复用现有侧向攻击降级方案已经在用的
   * `player_stand` 站姿单帧素材（`directionalAttackFrame`），保持最后移动朝向，不新增素材。
   */
  private playIdlePose(): void {
    if (this.facing === 'down') {
      this.playAnimation(animationKeyFor(
        this.transformed ? MILK_DRAGON_IDLE_ASSET_ID : 'player_idle',
        IDLE_ANIMATION_ID,
      ));
      return;
    }
    const poseKey = `${this.transformed ? MILK_DRAGON_STAND_ASSET_ID : DIRECTIONAL_ATTACK_ASSET_ID}:idle_pose_${this.facing}`;
    if (this.currentAnimation === poseKey) return;
    this.sprite.anims.stop();
    const frame = this.transformed
      ? { up: 1, left: 2, right: 3 }[this.facing]
      : directionalAttackFrame(this.facing);
    this.sprite.setTexture(this.transformed ? MILK_DRAGON_STAND_ASSET_ID : DIRECTIONAL_ATTACK_ASSET_ID, frame);
    this.currentAnimation = poseKey;
  }
}
