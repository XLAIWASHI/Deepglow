import type { EnemyBrainSnapshot } from './enemyBehaviors';

/**
 * I26 / I48 / 设计 1.1 §7「地下/飞行状态的可受击与接触伤害窗口明确，表现和伤害同步」。
 *
 * GameScene 的所有伤害入口（近战扇形、子弹、规则效果——爆炸/瓶子/冲击/斥力/区域、火区持续伤害）共用这一处判定，
 * 不在各入口各写一份 `hittable` 判断。不可受击阶段（地下蠕虫的地下移动与出土预警）：
 * 伤害、状态（冻结/减速/烫伤）、击退和命中反馈都不生效——精灵半透明、物理体关闭时也不该被冻住或推走。
 */
export type EnemyHitSource = 'melee' | 'projectile' | 'rule' | 'fire';

export type EnemyHitBlockReason = 'dead' | 'not_hittable';

export interface EnemyHitTarget {
  readonly alive: boolean;
  /** 行为脑本帧快照；没有行为脑（旧追击敌人、训练靶、Boss）时为空，按可受击处理。 */
  readonly behavior?: Pick<EnemyBrainSnapshot, 'hittable' | 'action'> | null;
}

export interface EnemyHitDecision {
  readonly accepted: boolean;
  readonly reason: EnemyHitBlockReason | null;
  /** 被拦下时的行为阶段（验收读取）。 */
  readonly action: EnemyBrainSnapshot['action'] | null;
}

export function enemyHitDecision(target: EnemyHitTarget): EnemyHitDecision {
  const action = target.behavior?.action ?? null;
  if (!target.alive) return { accepted: false, reason: 'dead', action };
  if (target.behavior && target.behavior.hittable === false) return { accepted: false, reason: 'not_hittable', action };
  return { accepted: true, reason: null, action };
}
