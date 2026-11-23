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

/** 只写 body 速度与动画；位移和碰撞完全交给 Arcade。 */
export class PlayerController {
  private readonly body: Phaser.Physics.Arcade.Body;
  private readonly speed: number;
  private readonly idleKey: string;
  private facing: PlayerFacing = 'down';
  private currentAnimation: string;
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
    this.playAnimation(animation);

    return {
      foot: { x: this.sprite.x, y: this.sprite.y },
      velocity: { x: this.body.velocity.x, y: this.body.velocity.y },
      animation,
    };
  }

  setSpeedMultiplier(multiplier: number): void {
    this.speedMultiplier = Math.max(0, multiplier);
  }

  /** 场景暂停时清零速度，避免恢复后的第一帧用旧速度位移。 */
  halt(): PlayerSnapshot {
    this.body.setVelocity(0, 0);
    this.playAnimation(this.idleKey);
    return {
      foot: { x: this.sprite.x, y: this.sprite.y },
      velocity: { x: 0, y: 0 },
      animation: this.idleKey,
    };
  }

  private playAnimation(animation: string): void {
    if (this.currentAnimation !== animation) {
      this.sprite.play(animation);
      this.currentAnimation = animation;
    }
  }
}
