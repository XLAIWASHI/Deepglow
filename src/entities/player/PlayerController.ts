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
const YELLOW_PEACH_RUN_ASSET_ID = 'player_yellow_peach_run';
const YELLOW_PEACH_IDLE_ASSET_ID = 'player_yellow_peach_idle';
const YELLOW_PEACH_STAND_ASSET_ID = 'player_yellow_peach_stand';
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
  return animationKeyFor(transformed ? YELLOW_PEACH_RUN_ASSET_ID : RUN_ASSET_ID, `run_${facing}`);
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
  // player_stand 帧序：0=上，1=左，2=右。
  return facing === 'left' ? 1 : 2;
}

export function attackAnimationFor(
  mode: 'projectile' | 'melee',
  facing: PlayerFacing,
  transformed = false,
): { assetId: string; animationId: string } {
  const weapon = mode === 'projectile' ? 'pistol' : 'knife';
  if (transformed) {
    return {
      assetId: `player_yellow_peach_${weapon}_attack`,
      animationId: `${weapon}_attack_${facing}`,
    };
  }
  if (facing === 'down') {
    return { assetId: `player_${weapon}_attack`, animationId: `${weapon}_attack` };
  }
  return {
    assetId: `player_${weapon}_attack_directional`,
    animationId: `${weapon}_attack_${facing}`,
  };
}

/** 只写 body 速度与动画；位移和碰撞完全交给 Arcade。 */
export class PlayerController {
  private readonly body: Phaser.Physics.Arcade.Body;
  private readonly speed: number;
  private readonly idleKey: string;
  private facing: PlayerFacing = 'down';
  private currentAnimation: string;
  private actionAnimation: string | null = null;
  private actionSerial = 0;
  private speedMultiplier = 1;
  private transformed = false;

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
    const action = attackAnimationFor(mode, this.facing, this.transformed);
    const key = animationKeyFor(action.assetId, action.animationId);
    if (!this.sprite.scene.anims.exists(key)) return;
    const serial = ++this.actionSerial;
    this.sprite.setFlipX(false);
    this.sprite.setAngle(0);
    this.sprite.setScale(1);
    this.actionAnimation = key;
    this.currentAnimation = key;
    this.sprite.play(key, true);
    this.sprite.once(`animationcomplete-${key}`, () => this.finishAction(serial));
  }

  setTransformed(transformed: boolean): void {
    if (this.transformed === transformed) return;
    this.transformed = transformed;
    this.actionSerial += 1;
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
        this.transformed ? YELLOW_PEACH_IDLE_ASSET_ID : 'player_idle',
        IDLE_ANIMATION_ID,
      ));
      return;
    }
    const poseKey = `${this.transformed ? YELLOW_PEACH_STAND_ASSET_ID : DIRECTIONAL_ATTACK_ASSET_ID}:idle_pose_${this.facing}`;
    if (this.currentAnimation === poseKey) return;
    this.sprite.anims.stop();
    const frame = this.transformed
      ? { up: 1, left: 2, right: 3 }[this.facing]
      : directionalAttackFrame(this.facing);
    this.sprite.setTexture(this.transformed ? YELLOW_PEACH_STAND_ASSET_ID : DIRECTIONAL_ATTACK_ASSET_ID, frame);
    this.currentAnimation = poseKey;
  }
}
