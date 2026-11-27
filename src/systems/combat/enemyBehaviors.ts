import { ENEMY_BEHAVIOR_CONFIG, ENEMY_WINDOWS } from './combatConfig';

export type FormalEnemyId = 'glow_beetle' | 'green_slime' | 'burrowing_worm' | 'peach_slime';

/**
 * I26 / 设计 1.1 §7：三种普通敌人的行为阶段。
 * - 甲虫：approach（接近）→ windup（悬停蓄力，预警）→ dash（定向俯冲）→ recover
 * - 史莱姆：squash（压缩预警）→ hop（跳跃逼近，空中）→ land（落地）→ recover
 * - 蠕虫：burrow（有提示的地下移动）→ emerge（出土预警）→ strike（突袭）→ recover
 */
export type EnemyAction =
  | 'idle'
  | 'approach'
  | 'windup'
  | 'dash'
  | 'recover'
  | 'squash'
  | 'hop'
  | 'land'
  | 'burrow'
  | 'emerge'
  | 'strike';

export interface Point {
  x: number;
  y: number;
}

export interface EnemyBrainSnapshot {
  action: EnemyAction;
  vx: number;
  vy: number;
  /** 本阶段是否造成接触伤害（与表现同步，见 combatConfig.ENEMY_WINDOWS）。 */
  contactDamage: boolean;
  /** 地下（蠕虫地下移动/出土预警）：精灵半透明、物理体关闭。 */
  underground: boolean;
  /** 本阶段能否被武器/道具/爆炸伤害。 */
  hittable: boolean;
  /** 空中（史莱姆跳跃）：不造成接触伤害。 */
  airborne: boolean;
  /** 本阶段进度 0..1（预警表现用）。 */
  progress: number;
  /** 预警/攻击时锁定的方向（甲虫俯冲、蠕虫突袭）；无则 null。 */
  lockedDirection: Point | null;
  /** 预警/攻击时锁定的落点（史莱姆跳跃落点）；无则 null。 */
  lockedPoint: Point | null;
}

type Kind = 'beetle' | 'slime' | 'worm';
type BeetleState = 'approach' | 'windup' | 'dash' | 'recover';
type SlimeState = 'squash' | 'hop' | 'land' | 'recover';
type WormState = 'burrow' | 'emerge' | 'strike' | 'recover';
type State = BeetleState | SlimeState | WormState;

/** D41 工程占位；正式敌人数值仍为 tbd（数据未给速度时的回退）。 */
const DEFAULT_SPEEDS: Readonly<Record<FormalEnemyId, number>> = {
  glow_beetle: 52,
  green_slime: 38,
  burrowing_worm: 44,
  peach_slime: 42,
};

const BEETLE = ENEMY_BEHAVIOR_CONFIG.glowBeetle;
const SLIME = ENEMY_BEHAVIOR_CONFIG.greenSlime;
const WORM = ENEMY_BEHAVIOR_CONFIG.burrowingWorm;

const TIME_EPSILON_MS = 1e-9;

function kindOf(id: FormalEnemyId): Kind {
  switch (id) {
    case 'glow_beetle':
      return 'beetle';
    case 'green_slime':
    case 'peach_slime':
      return 'slime';
    case 'burrowing_worm':
      return 'worm';
  }
}

function initialState(kind: Kind): State {
  return kind === 'beetle' ? 'approach' : kind === 'slime' ? 'squash' : 'burrow';
}

function nonNegativeDelta(deltaMs: number): number {
  return Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0;
}

function finiteCoordinate(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function windowOf(kind: Kind, state: State): { hittable: boolean; contact: boolean } {
  if (kind === 'beetle') return ENEMY_WINDOWS.glow_beetle[state as BeetleState];
  if (kind === 'slime') return ENEMY_WINDOWS.green_slime[state as SlimeState];
  return ENEMY_WINDOWS.burrowing_worm[state as WormState];
}

/**
 * 正式敌人行为脑（纯逻辑）。只保存位置并输出速度，坐标积分交给 Arcade。
 * `step(delta, moveTarget, alive, player?)`：moveTarget 是寻路给出的下一个目标点（直线可见时就是玩家脚点），
 * player 是可直接看见时的玩家脚点，只用于「进入距离提前转预警」的判定；不给时只按时长切换。
 * 预警开始时锁定方向/落点，攻击阶段不再追踪，玩家可以在预警期躲开。
 * 桃金史莱姆与绿史莱姆共享行为，由渲染层负责 tint。
 */
export class EnemyBrain {
  private readonly kind: Kind;
  private readonly speed: number;
  private x = 0;
  private y = 0;
  private state: State;
  private elapsedMs = 0;
  private lockedDirection: Point | null = null;
  private lockedPoint: Point | null = null;
  private hopVelocity: Point = { x: 0, y: 0 };

  constructor(id: FormalEnemyId, speed?: number) {
    this.kind = kindOf(id);
    const defaultSpeed = DEFAULT_SPEEDS[id];
    this.speed = speed === undefined || !Number.isFinite(speed) ? defaultSpeed : Math.max(0, speed);
    this.state = initialState(this.kind);
  }

  /** 当前阶段（验收/表现读取）。 */
  get action(): EnemyAction {
    return this.state;
  }

  reset(x: number, y: number): void {
    this.setPosition(x, y);
    this.state = initialState(this.kind);
    this.elapsedMs = 0;
    this.lockedDirection = null;
    this.lockedPoint = null;
    this.hopVelocity = { x: 0, y: 0 };
  }

  setPosition(x: number, y: number): void {
    this.x = finiteCoordinate(x);
    this.y = finiteCoordinate(y);
  }

  step(deltaMs: number, moveTarget: Point, playerAlive: boolean, player?: Point): EnemyBrainSnapshot {
    if (!playerAlive) return this.idleSnapshot();
    let remainingMs = nonNegativeDelta(deltaMs);
    // 进入距离提前转预警：在消耗时间前与每次切换后都检查（同一步内位置不变，大步长与小步长结果一致）。
    this.applyDistanceTrigger(moveTarget, player);
    while (remainingMs > TIME_EPSILON_MS) {
      const untilTransitionMs = this.durationMs() - this.elapsedMs;
      if (remainingMs + TIME_EPSILON_MS < untilTransitionMs) {
        this.elapsedMs += remainingMs;
        break;
      }
      remainingMs = Math.max(0, remainingMs - untilTransitionMs);
      this.enter(this.nextState(), moveTarget);
      this.applyDistanceTrigger(moveTarget, player);
    }
    return this.snapshot(moveTarget);
  }

  private applyDistanceTrigger(moveTarget: Point, player: Point | undefined): void {
    if (!player) return;
    const distance = Math.hypot(player.x - this.x, player.y - this.y);
    if (!Number.isFinite(distance)) return;
    if (this.state === 'approach' && distance <= BEETLE.diveTriggerPx) this.enter('windup', moveTarget);
    else if (this.state === 'burrow' && distance <= WORM.emergeTriggerPx) this.enter('emerge', moveTarget);
  }

  private durationMs(): number {
    switch (this.state) {
      case 'approach':
        return BEETLE.approachMaxMs;
      case 'windup':
        return BEETLE.windupMs;
      case 'dash':
        return BEETLE.diveMs;
      case 'squash':
        return SLIME.squashMs;
      case 'hop':
        return SLIME.hopMs;
      case 'land':
        return SLIME.landMs;
      case 'burrow':
        return WORM.burrowMaxMs;
      case 'emerge':
        return WORM.emergeMs;
      case 'strike':
        return WORM.strikeMs;
      case 'recover':
        return this.kind === 'beetle' ? BEETLE.recoverMs : this.kind === 'slime' ? SLIME.recoverMs : WORM.recoverMs;
    }
  }

  private nextState(): State {
    switch (this.state) {
      case 'approach':
        return 'windup';
      case 'windup':
        return 'dash';
      case 'dash':
        return 'recover';
      case 'squash':
        return 'hop';
      case 'hop':
        return 'land';
      case 'land':
        return 'recover';
      case 'burrow':
        return 'emerge';
      case 'emerge':
        return 'strike';
      case 'strike':
        return 'recover';
      case 'recover':
        return initialState(this.kind);
    }
  }

  /** 进入新阶段：预警开始时锁定攻击方向/落点（之后不再追踪）。 */
  private enter(state: State, moveTarget: Point): void {
    this.state = state;
    this.elapsedMs = 0;
    switch (state) {
      case 'windup':
      case 'emerge':
        this.lockedDirection = this.directionTo(moveTarget);
        this.lockedPoint = null;
        break;
      case 'squash':
        this.lockedDirection = null;
        this.lockedPoint = null;
        this.hopVelocity = { x: 0, y: 0 };
        break;
      case 'hop': {
        // 起跳时锁定落点：单跳不超过最大跳距，也不越过锁定的目标点。
        const target = { x: finiteCoordinate(moveTarget.x), y: finiteCoordinate(moveTarget.y) };
        const dx = target.x - this.x;
        const dy = target.y - this.y;
        const distance = Math.hypot(dx, dy);
        const maxSpeed = this.speed * SLIME.hopSpeedMultiplier;
        const seconds = SLIME.hopMs / 1000;
        if (!Number.isFinite(distance) || distance === 0 || seconds <= 0) {
          this.hopVelocity = { x: 0, y: 0 };
          this.lockedPoint = { x: this.x, y: this.y };
        } else {
          const speed = Math.min(maxSpeed, distance / seconds);
          this.hopVelocity = { x: (dx / distance) * speed, y: (dy / distance) * speed };
          this.lockedPoint = {
            x: this.x + this.hopVelocity.x * seconds,
            y: this.y + this.hopVelocity.y * seconds,
          };
        }
        break;
      }
      case 'approach':
      case 'burrow':
        this.lockedDirection = null;
        this.lockedPoint = null;
        break;
      default:
        break;
    }
  }

  private velocity(moveTarget: Point): Point {
    switch (this.state) {
      case 'approach':
        return this.scaled(this.directionTo(moveTarget), this.speed);
      case 'dash':
        return this.scaled(this.lockedDirection ?? { x: 0, y: 0 }, this.speed * BEETLE.diveSpeedMultiplier);
      case 'hop':
        return { ...this.hopVelocity };
      case 'burrow':
        return this.scaled(this.directionTo(moveTarget), this.speed * WORM.burrowSpeedMultiplier);
      case 'strike':
        return this.scaled(this.lockedDirection ?? { x: 0, y: 0 }, this.speed * WORM.strikeSpeedMultiplier);
      default:
        return { x: 0, y: 0 };
    }
  }

  private snapshot(moveTarget: Point): EnemyBrainSnapshot {
    const window = windowOf(this.kind, this.state);
    const velocity = this.velocity(moveTarget);
    const duration = this.durationMs();
    const underground = this.kind === 'worm' && (this.state === 'burrow' || this.state === 'emerge');
    return {
      action: this.state,
      vx: velocity.x,
      vy: velocity.y,
      contactDamage: window.contact,
      underground,
      hittable: window.hittable,
      airborne: this.kind === 'slime' && this.state === 'hop',
      progress: duration > 0 ? Math.max(0, Math.min(1, this.elapsedMs / duration)) : 1,
      lockedDirection: this.lockedDirection ? { ...this.lockedDirection } : null,
      lockedPoint: this.lockedPoint ? { ...this.lockedPoint } : null,
    };
  }

  private idleSnapshot(): EnemyBrainSnapshot {
    return {
      action: 'idle',
      vx: 0,
      vy: 0,
      contactDamage: false,
      underground: false,
      hittable: true,
      airborne: false,
      progress: 0,
      lockedDirection: null,
      lockedPoint: null,
    };
  }

  private scaled(direction: Point, speed: number): Point {
    return { x: direction.x * speed, y: direction.y * speed };
  }

  private directionTo(target: Point): Point {
    const dx = finiteCoordinate(target.x) - this.x;
    const dy = finiteCoordinate(target.y) - this.y;
    const distance = Math.hypot(dx, dy);
    if (!Number.isFinite(distance) || distance === 0) return { x: 0, y: 0 };
    return { x: dx / distance, y: dy / distance };
  }
}
