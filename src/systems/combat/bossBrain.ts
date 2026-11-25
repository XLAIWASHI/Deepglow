export type BossAttack = 'slam' | 'sweep' | 'spikes';

export interface BossBrainSnapshot {
  phase: 1 | 2;
  state: 'idle' | 'windup' | 'active' | 'recover';
  attack: BossAttack;
  elapsedMs: number;
  speedMultiplier: number;
}

type BossState = BossBrainSnapshot['state'];
type BossPhase = BossBrainSnapshot['phase'];

/** D41 工程占位；Boss 数值与阶段 2 追加组合仍为设计 tbd。 */
const BASE_WINDUP_MS = 650;
const BASE_ACTIVE_MS = 260;
const BASE_RECOVER_MS = 700;
const PHASE_TWO_TIME_MULTIPLIER = 0.72;
const PHASE_TWO_THRESHOLD = 0.5;

const ATTACK_SEQUENCES: Readonly<Record<BossPhase, readonly BossAttack[]>> = {
  1: ['slam', 'sweep', 'spikes'],
  // 追加一次横扫是 D41 工程占位，使阶段 2 的攻击组合区别于阶段 1。
  2: ['slam', 'sweep', 'spikes', 'sweep'],
};

const TIME_EPSILON_MS = 1e-9;

function nonNegativeDelta(deltaMs: number): number {
  return Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0;
}

/** 巨大骷髅的纯时间行为脑；伤害与特效由调用方按 state/attack 执行。 */
export class BossBrain {
  private phase: BossPhase = 1;
  private state: BossState = 'idle';
  private attack: BossAttack = 'slam';
  private attackIndex = 0;
  private elapsedMs = 0;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.phase = 1;
    this.state = 'idle';
    this.attack = 'slam';
    this.attackIndex = 0;
    this.elapsedMs = 0;
  }

  update(
    deltaMs: number,
    hpRatio: number,
    playerAlive: boolean,
  ): BossBrainSnapshot {
    if (!playerAlive) {
      this.state = 'idle';
      this.attack = 'slam';
      this.attackIndex = 0;
      this.elapsedMs = 0;
      return this.snapshot();
    }

    // 半血只进不退；即使后续 hpRatio 回升也保持阶段 2。
    if (Number.isFinite(hpRatio) && hpRatio <= PHASE_TWO_THRESHOLD) {
      this.phase = 2;
    }

    let remainingMs = nonNegativeDelta(deltaMs);
    if (this.state === 'idle') {
      if (remainingMs <= TIME_EPSILON_MS) return this.snapshot();
      this.beginNextAttack();
    }

    while (remainingMs > TIME_EPSILON_MS) {
      const durationMs = this.stateDurationMs();
      const untilTransitionMs = durationMs - this.elapsedMs;
      if (remainingMs + TIME_EPSILON_MS < untilTransitionMs) {
        this.elapsedMs += remainingMs;
        return this.snapshot();
      }
      remainingMs = Math.max(0, remainingMs - untilTransitionMs);
      this.elapsedMs = 0;
      this.transition();
    }

    return this.snapshot();
  }

  private beginNextAttack(): void {
    const sequence = ATTACK_SEQUENCES[this.phase];
    this.attack = sequence[this.attackIndex] ?? 'slam';
    this.state = 'windup';
    this.elapsedMs = 0;
  }

  private transition(): void {
    switch (this.state) {
      case 'windup':
        this.state = 'active';
        break;
      case 'active':
        this.state = 'recover';
        break;
      case 'recover':
        // 恢复结束直接开始下一招，不插入额外 idle 冷却。
        this.attackIndex = (this.attackIndex + 1) % ATTACK_SEQUENCES[this.phase].length;
        this.beginNextAttack();
        break;
      case 'idle':
        this.beginNextAttack();
        break;
    }
  }

  private stateDurationMs(): number {
    const baseDurationMs = this.state === 'windup'
      ? BASE_WINDUP_MS
      : this.state === 'active'
        ? BASE_ACTIVE_MS
        : BASE_RECOVER_MS;
    return baseDurationMs * this.timeMultiplier();
  }

  private timeMultiplier(): number {
    return this.phase === 2 ? PHASE_TWO_TIME_MULTIPLIER : 1;
  }

  private snapshot(): BossBrainSnapshot {
    return {
      phase: this.phase,
      state: this.state,
      attack: this.attack,
      elapsedMs: this.elapsedMs,
      speedMultiplier: 1 / this.timeMultiplier(),
    };
  }
}
