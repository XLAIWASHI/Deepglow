import type { EnemyHitSource } from './enemyHitGate';

/**
 * M5（玩法与生态升级提案 §3 M5 / 用户 2026-11-28 已授权直接做）：Boss 第二阶段骨甲。
 * 纯逻辑，不依赖 Phaser；GameScene 在 Boss 半血进入阶段 2 时调用 activate，
 * 每帧调用 tick 处理「破甲窗口到期重生」，伤害入口调用 absorbDamage 换算实际扣 HP 的量。
 */
export interface BossArmorConfig {
  /** 骨甲存在时 melee/projectile 伤害倍率（0..1）。 */
  weaponMultiplier: number;
  /** 骨甲耐久上限；只被 rule/fire 的全额伤害消耗。 */
  armorMax: number;
  /** 破甲后的硬直时长（行为脑暂停，不出招）。 */
  staggerMs: number;
  /** 破甲后的全额伤害窗口总时长（含硬直）；到期骨甲以满耐久重新长出。 */
  brokenWindowMs: number;
}

export type BossArmorState = 'none' | 'armored' | 'broken';

export interface BossArmorSnapshot {
  state: BossArmorState;
  durability: number;
  armorMax: number;
  /** 当前是否处于硬直（行为脑应暂停）。 */
  staggered: boolean;
  brokenUntilMs: number;
  staggerUntilMs: number;
}

export interface BossArmorDamageResult {
  /** 实际应扣到 Boss HP 的伤害（已按骨甲规则换算）。 */
  dealt: number;
  /** 本次伤害是否恰好让骨甲耐久归零（用于触发破甲特效/音效）。 */
  justBroke: boolean;
}

function isWeaponSource(source: EnemyHitSource): boolean {
  return source === 'melee' || source === 'projectile';
}

/** 巨大骷髅第二阶段骨甲的纯逻辑状态机：none（阶段 1，无骨甲）→ armored（有骨甲）→ broken（破甲全伤窗口）→ armored（满耐久重生）。 */
export class BossArmor {
  private state: BossArmorState = 'none';
  private durability = 0;
  private brokenUntilMs = 0;
  private staggerUntilMs = 0;

  constructor(private readonly config: BossArmorConfig) {}

  reset(): void {
    this.state = 'none';
    this.durability = 0;
    this.brokenUntilMs = 0;
    this.staggerUntilMs = 0;
  }

  /** 进入阶段 2（半血触发）时调用一次；已经有骨甲（armored/broken）时不重复生成。 */
  activate(): void {
    if (this.state !== 'none') return;
    this.state = 'armored';
    this.durability = this.config.armorMax;
  }

  /** 每帧调用：破甲窗口到期，骨甲以满耐久重新长出。 */
  tick(nowMs: number): void {
    if (this.state === 'broken' && nowMs >= this.brokenUntilMs) {
      this.state = 'armored';
      this.durability = this.config.armorMax;
    }
  }

  isStaggered(nowMs: number): boolean {
    return this.state === 'broken' && nowMs < this.staggerUntilMs;
  }

  getState(): BossArmorState {
    return this.state;
  }

  /**
   * 按来源与骨甲状态换算本次实际扣 HP 的伤害：
   * - 无骨甲（none）或破甲全伤窗口（broken）：全额，不影响耐久。
   * - 有骨甲（armored）：melee/projectile ×weaponMultiplier，不影响耐久；
   *   rule/fire 全额扣 HP，同时按同样数值扣骨甲耐久；耐久归零则破碎进入硬直与全伤窗口。
   */
  absorbDamage(amount: number, source: EnemyHitSource, nowMs: number): BossArmorDamageResult {
    if (!Number.isFinite(amount) || amount <= 0) return { dealt: 0, justBroke: false };
    if (this.state === 'none' || this.state === 'broken') return { dealt: amount, justBroke: false };
    if (isWeaponSource(source)) {
      return { dealt: amount * this.config.weaponMultiplier, justBroke: false };
    }
    this.durability = Math.max(0, this.durability - amount);
    if (this.durability <= 0) {
      this.state = 'broken';
      this.staggerUntilMs = nowMs + this.config.staggerMs;
      this.brokenUntilMs = nowMs + this.config.brokenWindowMs;
      return { dealt: amount, justBroke: true };
    }
    return { dealt: amount, justBroke: false };
  }

  snapshot(nowMs: number): BossArmorSnapshot {
    return {
      state: this.state,
      durability: this.durability,
      armorMax: this.config.armorMax,
      staggered: this.isStaggered(nowMs),
      brokenUntilMs: this.brokenUntilMs,
      staggerUntilMs: this.staggerUntilMs,
    };
  }
}
