export interface DamageResult {
  hp: number;
  appliedDamage: number;
  died: boolean;
}

export interface HealResult {
  hp: number;
  /** 实际回复量（受最大生命截断）。 */
  healed: number;
}

export class Damageable {
  readonly maxHp: number;
  private hpValue: number;

  constructor(maxHp: number) {
    if (!Number.isInteger(maxHp) || maxHp <= 0) {
      throw new Error(`最大 HP 必须为正整数，实际为 ${maxHp}`);
    }
    this.maxHp = maxHp;
    this.hpValue = maxHp;
  }

  get hp(): number {
    return this.hpValue;
  }

  get alive(): boolean {
    return this.hpValue > 0;
  }

  applyDamage(amount: number): DamageResult {
    if (!Number.isFinite(amount) || amount <= 0 || !this.alive) {
      return { hp: this.hpValue, appliedDamage: 0, died: false };
    }
    const nextHp = Math.max(0, this.hpValue - amount);
    const appliedDamage = this.hpValue - nextHp;
    this.hpValue = nextHp;
    return { hp: this.hpValue, appliedDamage, died: this.hpValue === 0 };
  }

  /**
   * 回复生命：只对存活目标生效，不超过最大生命；非法/非正数不生效。返回实际回复量。
   * 死亡后不能靠回复复活（重开才恢复）。
   */
  heal(amount: number): HealResult {
    if (!Number.isFinite(amount) || amount <= 0 || !this.alive) {
      return { hp: this.hpValue, healed: 0 };
    }
    const nextHp = Math.min(this.maxHp, this.hpValue + amount);
    const healed = nextHp - this.hpValue;
    this.hpValue = nextHp;
    return { hp: this.hpValue, healed };
  }

  reset(): void {
    this.hpValue = this.maxHp;
  }
}

/** 玩家受击无敌帧为工程占位（D21），不是设计数值。 */
export const PLAYER_INVULNERABILITY_MS = 800;

export interface PlayerDamageResult extends DamageResult {
  blocked: boolean;
  invulnerableUntilMs: number;
}

export class PlayerHealth {
  readonly maxHp: number;
  readonly invulnerabilityMs: number;
  private readonly damageable: Damageable;
  private invulnerableUntilMs = 0;

  constructor(maxHp: number, invulnerabilityMs: number = PLAYER_INVULNERABILITY_MS) {
    if (!Number.isFinite(invulnerabilityMs) || invulnerabilityMs < 0) {
      throw new Error(`无敌帧时长必须为非负有限值，实际为 ${invulnerabilityMs}`);
    }
    this.maxHp = maxHp;
    this.invulnerabilityMs = invulnerabilityMs;
    this.damageable = new Damageable(maxHp);
  }

  get hp(): number {
    return this.damageable.hp;
  }

  get alive(): boolean {
    return this.damageable.alive;
  }

  get invulnerableUntil(): number {
    return this.invulnerableUntilMs;
  }

  isInvulnerable(nowMs: number): boolean {
    return Number.isFinite(nowMs) && nowMs < this.invulnerableUntilMs;
  }

  tryDamage(amount: number, nowMs: number): PlayerDamageResult {
    if (!Number.isFinite(nowMs) || !this.alive || nowMs < this.invulnerableUntilMs) {
      return {
        hp: this.hp,
        appliedDamage: 0,
        died: false,
        blocked: true,
        invulnerableUntilMs: this.invulnerableUntilMs,
      };
    }

    const result = this.damageable.applyDamage(amount);
    if (result.appliedDamage > 0) {
      this.invulnerableUntilMs = nowMs + this.invulnerabilityMs;
    }
    return {
      ...result,
      blocked: result.appliedDamage === 0,
      invulnerableUntilMs: this.invulnerableUntilMs,
    };
  }

  /** 回复生命（背包回血药剂，I15）：不超过最大生命，不影响无敌帧。 */
  heal(amount: number): HealResult {
    return this.damageable.heal(amount);
  }

  reset(): void {
    this.damageable.reset();
    this.invulnerableUntilMs = 0;
  }
}