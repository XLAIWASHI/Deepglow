import type { EnemyHitSource } from '../../systems/combat/enemyHitGate';
import { KILL_BONUS_CONFIG } from './economyConfig';

/**
 * M1（玩法与生态升级提案 §3.0 A1，草案 2026-11-27；2026-11-28 用户授权「直接做」后落地）：
 * 道具/环境击杀点数加成与连锁加分。纯逻辑，不依赖 Phaser。
 *
 * 判定口径（与 docs/实现问题清单.md 本轮条目一致）：
 * - `rule`（爆炸、瓶子命中、冲击、斥力、区域规则）与 `fire`（火区、油火、燃烧物）算「道具/环境」。
 * - `melee`、`projectile` 算「武器」。
 * - 致命一击来自道具/环境：×itemKillMultiplier。
 * - 致命一击来自武器，但目标在 assistWindowMs 内受过道具/环境伤害（受控状态下的组合击杀）：×assistMultiplier。
 * - 连锁：同一事件链（同一次爆炸/同一片油火/同一块冰块撞击，由调用方传入 eventId），窗口 chainWindowMs 内
 *   连续命中的第 n 只在基础倍率上额外 +chainStepBonus×(n-1)，总倍率不超过 maxMultiplier。
 * - Boss 不参与倍率（由 RunProgress.defeatBoss 固定结算，调用方不会把 Boss 交给本模块）。
 */

export type DamageSourceKind = EnemyHitSource;

/** 道具/环境来源判定：rule、fire 算道具/环境；melee、projectile 算武器。 */
export function isItemOrEnvironmentSource(source: DamageSourceKind): boolean {
  return source === 'rule' || source === 'fire';
}

interface TargetDamageRecord {
  readonly lastSource: DamageSourceKind;
  readonly lastAtMs: number;
}

interface ChainState {
  readonly eventId: string;
  readonly atMs: number;
  readonly count: number;
}

/** 记录战斗目标最近一次伤害来源，供目标死亡时结算「道具/环境击杀」与「连锁」倍率。 */
export class KillCreditTracker {
  private readonly lastDamage = new Map<string, TargetDamageRecord>();
  private chain: ChainState | null = null;

  /** 每次伤害结算都要记录（含致命一击本身），用于同一目标后续的组合击杀判定。 */
  recordDamage(targetId: string, source: DamageSourceKind, atMs: number): void {
    this.lastDamage.set(targetId, { lastSource: source, lastAtMs: atMs });
  }

  /**
   * 目标死亡时调用；killSource/killAtMs 为造成致命伤害的这一次，eventId 为「同一事件链」标识
   * （同一次爆炸用 sourceId、同一片油火/火区用 zoneId；武器命中没有事件链传 null）。
   * 返回最终倍率（≥1），并清理该目标的记录。
   */
  resolveKillMultiplier(
    targetId: string,
    killSource: DamageSourceKind,
    killAtMs: number,
    eventId: string | null,
  ): number {
    let base = 1;
    if (isItemOrEnvironmentSource(killSource)) {
      base = KILL_BONUS_CONFIG.itemKillMultiplier;
    } else {
      const record = this.lastDamage.get(targetId);
      if (
        record &&
        isItemOrEnvironmentSource(record.lastSource) &&
        killAtMs - record.lastAtMs <= KILL_BONUS_CONFIG.assistWindowMs
      ) {
        base = KILL_BONUS_CONFIG.assistMultiplier;
      }
    }
    const chainBonus = this.advanceChain(eventId, killAtMs);
    this.lastDamage.delete(targetId);
    return Math.min(KILL_BONUS_CONFIG.maxMultiplier, base + chainBonus);
  }

  /** 推进/判定连锁状态；没有 eventId（武器单杀）不参与连锁、也不打断已有连锁。 */
  private advanceChain(eventId: string | null, atMs: number): number {
    if (!eventId) return 0;
    if (this.chain && this.chain.eventId === eventId && atMs - this.chain.atMs <= KILL_BONUS_CONFIG.chainWindowMs) {
      this.chain = { eventId, atMs, count: this.chain.count + 1 };
    } else {
      this.chain = { eventId, atMs, count: 1 };
    }
    return KILL_BONUS_CONFIG.chainStepBonus * (this.chain.count - 1);
  }

  reset(): void {
    this.lastDamage.clear();
    this.chain = null;
  }
}
