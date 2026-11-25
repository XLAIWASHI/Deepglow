export type FormalEnemyId = 'glow_beetle' | 'green_slime' | 'burrowing_worm' | 'peach_slime';

export interface EnemyBrainSnapshot {
  action: 'idle' | 'chase' | 'windup' | 'dash' | 'hop' | 'burrow' | 'emerge';
  vx: number;
  vy: number;
  contactDamage: boolean;
  underground: boolean;
}

interface Point {
  x: number;
  y: number;
}

type BeetleState = 'chase' | 'windup' | 'dash' | 'recover';
type WormState = 'burrow' | 'emerge' | 'chase' | 'windup';

/** D41 工程占位；正式敌人数值与行为设计仍为 tbd。 */
const DEFAULT_SPEEDS: Readonly<Record<FormalEnemyId, number>> = {
  glow_beetle: 52,
  green_slime: 38,
  burrowing_worm: 44,
  peach_slime: 42,
};

const BEETLE_CHASE_MS = 1_400;
const BEETLE_WINDUP_MS = 450;
const BEETLE_DASH_MS = 350;
const BEETLE_RECOVER_MS = 800;
const BEETLE_DASH_MULTIPLIER = 2.2;

const SLIME_HOP_PERIOD_MS = 900;
const SLIME_HOP_MULTIPLIER = 1.35;

const WORM_BURROW_MS = 1_600;
const WORM_EMERGE_MS = 400;
const WORM_CHASE_MS = 1_800;
const WORM_WINDUP_MS = 300;

const TIME_EPSILON_MS = 1e-9;

function nonNegativeDelta(deltaMs: number): number {
  return Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0;
}

function finiteCoordinate(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/**
 * 正式敌人行为脑。只保存 origin 并输出速度，坐标积分交给渲染/物理层。
 * 桃金史莱姆与绿史莱姆共享行为，由渲染层负责 tint。
 */
export class EnemyBrain {
  private x = 0;
  private y = 0;
  private beetleState: BeetleState = 'chase';
  private beetleElapsedMs = 0;
  private dashDirection: Point = { x: 1, y: 0 };
  private slimeElapsedMs = 0;
  private wormState: WormState = 'burrow';
  private wormElapsedMs = 0;

  constructor(
    private readonly id: FormalEnemyId,
    speed?: number,
  ) {
    const defaultSpeed = DEFAULT_SPEEDS[id];
    this.speed = speed === undefined || !Number.isFinite(speed)
      ? defaultSpeed
      : Math.max(0, speed);
  }

  private readonly speed: number;

  reset(x: number, y: number): void {
    this.setPosition(x, y);
    this.beetleState = 'chase';
    this.beetleElapsedMs = 0;
    this.dashDirection = { x: 1, y: 0 };
    this.slimeElapsedMs = 0;
    this.wormState = 'burrow';
    this.wormElapsedMs = 0;
  }

  setPosition(x: number, y: number): void {
    this.x = finiteCoordinate(x);
    this.y = finiteCoordinate(y);
  }

  step(
    deltaMs: number,
    player: Point,
    playerAlive: boolean,
  ): EnemyBrainSnapshot {
    if (!playerAlive) return this.snapshot('idle', false);

    const delta = nonNegativeDelta(deltaMs);
    switch (this.id) {
      case 'glow_beetle':
        return this.stepBeetle(delta, player);
      case 'green_slime':
      case 'peach_slime':
        return this.stepSlime(delta, player);
      case 'burrowing_worm':
        return this.stepWorm(delta, player);
    }
  }

  private stepBeetle(deltaMs: number, player: Point): EnemyBrainSnapshot {
    this.advanceBeetle(deltaMs, player);
    switch (this.beetleState) {
      case 'chase':
        return this.movingSnapshot('chase', this.speed, this.directionTo(player));
      case 'windup':
        return this.snapshot('windup');
      case 'dash':
        return this.movingSnapshot('dash', this.speed * BEETLE_DASH_MULTIPLIER, this.dashDirection);
      case 'recover':
        return this.snapshot('idle');
    }
  }

  private advanceBeetle(deltaMs: number, player: Point): void {
    let remainingMs = deltaMs;
    while (remainingMs > TIME_EPSILON_MS) {
      const durationMs = this.beetleDurationMs();
      const untilTransitionMs = durationMs - this.beetleElapsedMs;
      if (remainingMs + TIME_EPSILON_MS < untilTransitionMs) {
        this.beetleElapsedMs += remainingMs;
        return;
      }
      remainingMs = Math.max(0, remainingMs - untilTransitionMs);
      this.beetleElapsedMs = 0;
      this.transitionBeetle(player);
    }
  }

  private beetleDurationMs(): number {
    switch (this.beetleState) {
      case 'chase':
        return BEETLE_CHASE_MS;
      case 'windup':
        return BEETLE_WINDUP_MS;
      case 'dash':
        return BEETLE_DASH_MS;
      case 'recover':
        return BEETLE_RECOVER_MS;
    }
  }

  private transitionBeetle(player: Point): void {
    switch (this.beetleState) {
      case 'chase':
        this.dashDirection = this.directionTo(player);
        this.beetleState = 'windup';
        break;
      case 'windup':
        this.beetleState = 'dash';
        break;
      case 'dash':
        this.beetleState = 'recover';
        break;
      case 'recover':
        this.beetleState = 'chase';
        break;
    }
  }

  private stepSlime(deltaMs: number, player: Point): EnemyBrainSnapshot {
    this.slimeElapsedMs = (this.slimeElapsedMs + deltaMs) % SLIME_HOP_PERIOD_MS;
    return this.movingSnapshot('hop', this.speed * SLIME_HOP_MULTIPLIER, this.directionTo(player));
  }

  private stepWorm(deltaMs: number, player: Point): EnemyBrainSnapshot {
    this.advanceWorm(deltaMs);
    switch (this.wormState) {
      case 'burrow':
        return this.snapshot('burrow', false);
      case 'emerge':
        return this.snapshot('emerge');
      case 'chase':
        return this.movingSnapshot('chase', this.speed, this.directionTo(player));
      case 'windup':
        return this.snapshot('windup');
    }
  }

  private advanceWorm(deltaMs: number): void {
    let remainingMs = deltaMs;
    while (remainingMs > TIME_EPSILON_MS) {
      const durationMs = this.wormDurationMs();
      const untilTransitionMs = durationMs - this.wormElapsedMs;
      if (remainingMs + TIME_EPSILON_MS < untilTransitionMs) {
        this.wormElapsedMs += remainingMs;
        return;
      }
      remainingMs = Math.max(0, remainingMs - untilTransitionMs);
      this.wormElapsedMs = 0;
      this.transitionWorm();
    }
  }

  private wormDurationMs(): number {
    switch (this.wormState) {
      case 'burrow':
        return WORM_BURROW_MS;
      case 'emerge':
        return WORM_EMERGE_MS;
      case 'chase':
        return WORM_CHASE_MS;
      case 'windup':
        return WORM_WINDUP_MS;
    }
  }

  private transitionWorm(): void {
    switch (this.wormState) {
      case 'burrow':
        this.wormState = 'emerge';
        break;
      case 'emerge':
        this.wormState = 'chase';
        break;
      case 'chase':
        this.wormState = 'windup';
        break;
      case 'windup':
        this.wormState = 'burrow';
        break;
    }
  }

  private directionTo(player: Point): Point {
    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const distance = Math.hypot(dx, dy);
    if (!Number.isFinite(distance) || distance === 0) return { x: 0, y: 0 };
    return { x: dx / distance, y: dy / distance };
  }

  private movingSnapshot(
    action: 'chase' | 'dash' | 'hop',
    speed: number,
    direction: Point,
  ): EnemyBrainSnapshot {
    return {
      action,
      vx: direction.x * speed,
      vy: direction.y * speed,
      contactDamage: true,
      underground: false,
    };
  }

  private snapshot(action: EnemyBrainSnapshot['action'], contactDamage = true): EnemyBrainSnapshot {
    return {
      action,
      vx: 0,
      vy: 0,
      contactDamage,
      underground: action === 'burrow',
    };
  }
}
