import enemiesData from '../../data/gameplay/enemies.json';
import rewardsData from '../../data/gameplay/rewards.json';
import rulesData from '../../data/interaction/rules.json';

/**
 * I24（检查点 4a）：特殊掉落的归属统一到数据链路——敌人 `drop_id` → 奖励（`encounter_drop`、必掉、
 * 正整数 `max_per_run`、恰好一种物品）→ `related_rule_id` 指向设计规则 R25。
 * 设计 1.6 §7：R25 对应「桃金史莱姆死亡必掉黄桃」，每局 5 只、每只各领一次（`max_per_run` = 5）。
 * 不满足上述约束的奖励不会被当成特殊掉落执行（宁可不掉，也不按旧口径多掉）。
 */

export interface SpecialDrop {
  readonly enemyId: string;
  readonly rewardId: string;
  readonly itemId: string;
  readonly count: number;
  readonly maxPerRun: number;
  readonly ruleId: string;
}

export interface SpecialDropIssue {
  readonly enemyId: string;
  readonly rewardId: string;
  readonly reason: string;
}

interface EnemyLike {
  readonly id: string;
  readonly drop_id?: string | null;
}

interface RewardLike {
  readonly id: string;
  readonly kind?: string;
  readonly items?: ReadonlyArray<{ readonly item_id: string; readonly count: number }>;
  readonly guaranteed?: boolean;
  readonly max_per_run?: number;
  readonly related_rule_id?: string;
}

interface RuleLike {
  readonly id: string;
  readonly design_rule_id?: string;
}

export const UNIQUE_DROP_DESIGN_RULE_ID = 'R25';

export function resolveSpecialDrops(
  enemies: readonly EnemyLike[],
  rewards: readonly RewardLike[],
  rules: readonly RuleLike[],
): { drops: Map<string, SpecialDrop>; issues: SpecialDropIssue[] } {
  const drops = new Map<string, SpecialDrop>();
  const issues: SpecialDropIssue[] = [];
  const rewardById = new Map(rewards.map((reward) => [reward.id, reward] as const));
  const ruleById = new Map(rules.map((rule) => [rule.id, rule] as const));
  for (const enemy of enemies) {
    const rewardId = enemy.drop_id;
    if (typeof rewardId !== 'string' || rewardId === '') continue;
    const reward = rewardById.get(rewardId);
    const fail = (reason: string) => issues.push({ enemyId: enemy.id, rewardId, reason });
    if (!reward) {
      fail('奖励不存在');
      continue;
    }
    if (reward.kind !== 'encounter_drop') {
      fail(`奖励类型 ${String(reward.kind)} 不是 encounter_drop`);
      continue;
    }
    if (reward.guaranteed !== true) {
      fail('特殊掉落必须是必掉');
      continue;
    }
    const maxPerRun = reward.max_per_run;
    if (typeof maxPerRun !== 'number' || !Number.isInteger(maxPerRun) || maxPerRun < 1) {
      fail(`max_per_run 必须是正整数，实际 ${String(maxPerRun)}`);
      continue;
    }
    const items = reward.items ?? [];
    const item = items[0];
    if (items.length !== 1 || !item || !Number.isInteger(item.count) || item.count < 1) {
      fail(`唯一特殊掉落必须恰好一种物品，实际 ${items.length} 种`);
      continue;
    }
    const rule = reward.related_rule_id ? ruleById.get(reward.related_rule_id) : undefined;
    if (!rule || rule.design_rule_id !== UNIQUE_DROP_DESIGN_RULE_ID) {
      fail(`related_rule_id 必须指向 ${UNIQUE_DROP_DESIGN_RULE_ID}`);
      continue;
    }
    drops.set(enemy.id, {
      enemyId: enemy.id,
      rewardId,
      itemId: item.item_id,
      count: item.count,
      maxPerRun,
      ruleId: rule.id,
    });
  }
  return { drops, issues };
}

const RESOLVED = resolveSpecialDrops(
  (enemiesData as unknown as { entries: EnemyLike[] }).entries,
  (rewardsData as unknown as { entries: RewardLike[] }).entries,
  (rulesData as unknown as { entries: RuleLike[] }).entries,
);

/** 运行时按敌人 ID 查特殊掉落；每局领取次数由 RunProgress.claimReward(rewardId, maxPerRun) 保证。 */
export const SPECIAL_DROPS: ReadonlyMap<string, SpecialDrop> = RESOLVED.drops;
export const SPECIAL_DROP_ISSUES: readonly SpecialDropIssue[] = RESOLVED.issues;
