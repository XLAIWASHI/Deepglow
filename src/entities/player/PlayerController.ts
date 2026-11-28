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

export function runAnimationKeyFor(facing: PlayerFacing): string {
  return animationKeyFor(RUN_ASSET_ID, `run_${facing}`);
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

    const animation = moving ? runAnimationKeyFor(this.facing) : this.idleKey;
    if (!this.actionAnimation) this.playAnimation(animation);

    return {
      foot: { x: this.sprite.x, y: this.sprite.y },
      velocity: { x: this.body.velocity.x, y: this.body.velocity.y },
      animation: this.actionAnimation ?? animation,
    };
  }

  playAttack(mode: 'projectile' | 'melee', aim: MoveVector): void {
    this.facing = facingFromAim(aim, this.facing);
    const action = attackAnimationFor(mode);
    const key = animationKeyFor(action.assetId, action.animationId);
    if (!this.sprite.scene.anims.exists(key)) return;
    const serial = ++this.actionSerial;
    this.actionTimer?.remove(false);
    this.sprite.setFlipX(false);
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
    // I01 复核：攻击姿态时长走场景 Clock（随慢动作 35%、暂停不推进），与世界时间同倍率。
    this.actionTimer = this.sprite.scene.time.delayedCall(Math.max(1, duration), () => this.finishAction(serial));
  }

  setSpeedMultiplier(multiplier: number): void {
    this.speedMultiplier = Math.max(0, multiplier);
  }

  /** 场景暂停时清零速度，避免恢复后的第一帧用旧速度位移。 */
  halt(): PlayerSnapshot {
    this.actionSerial += 1;
    this.actionTimer?.remove(false);
    this.actionAnimation = null;
    this.currentAnimation = '';
    this.sprite.setFlipX(false);
    this.body.setVelocity(0, 0);
    this.playAnimation(this.idleKey);
    return {
      foot: { x: this.sprite.x, y: this.sprite.y },
      velocity: { x: 0, y: 0 },
      animation: this.idleKey,
    };
  }

  private finishAction(serial: number): void {
    if (serial !== this.actionSerial) return;
    this.actionAnimation = null;
    this.actionTimer = undefined;
    this.currentAnimation = '';
    this.sprite.setFlipX(false);
    this.playAnimation(this.idleKey);
  }

  private playAnimation(animation: string): void {
    if (this.currentAnimation !== animation) {
      this.sprite.play(animation);
      this.currentAnimation = animation;
    }
  }
}
