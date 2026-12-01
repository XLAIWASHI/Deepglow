import { DEMO_PROGRESSION_CONFIG, DEMO_REWARD_IDS } from './demoConfig';
import { KillCreditTracker } from './killCredit';

export interface CraftResult {
  ok: boolean;
  reason?: 'unknown_recipe' | 'insufficient_points';
  itemId?: string;
  quantity?: number;
  /** 成功制作后的剩余点数。 */
  points?: number;
}

export interface RunProgressSnapshot {
  points: number;
  kills: number;
  resources: number;
  bossDefeated: boolean;
  exitActive: boolean;
  claimedRewards: string[];
  crafted: Record<string, number>;
}

const BOSS_ENEMY_ID = 'boss_skeleton';
const CLAIMABLE_REWARD_IDS: ReadonlySet<string> = new Set(DEMO_REWARD_IDS);

/** 单局点数、一次性事件与制作记录；不依赖 Phaser，也不直接改库存。 */
export class RunProgress {
  points = 0;
  kills = 0;
  resources = 0;
  bossDefeated = false;
  exitActive = false;

  /** M1：道具/环境击杀与连锁加分判定，见 killCredit.ts。 */
  readonly killCredit = new KillCreditTracker();
  /** 奖励 ID → 本局已领取次数；上限由调用方按奖励数据的 max_per_run 传入。 */
  private readonly claimedRewardCounts = new Map<string, number>();
  private craftedCounts: Record<string, number> = {};

  constructor() {
    this.reset();
  }

  get claimedRewards(): ReadonlySet<string> {
    return new Set(this.claimedRewardCounts.keys());
  }

  /** 键为配方 ID，值为成功制作次数；返回值是防御性副本。 */
  get crafted(): Readonly<Record<string, number>> {
    return { ...this.craftedCounts };
  }

  reset(): void {
    this.points = 0;
    this.kills = 0;
    this.resources = 0;
    this.bossDefeated = false;
    this.exitActive = false;
    this.claimedRewardCounts.clear();
    this.craftedCounts = {};
    this.killCredit.reset();
  }

  /**
   * M1：multiplier 由调用方按 killCredit.resolveKillMultiplier 的结果传入（默认 1＝无加成）。
   * Boss 不参与倍率，固定走 defeatBoss()。结果向下取整。
   */
  awardKill(enemyId: string, multiplier = 1): number {
    if (enemyId === BOSS_ENEMY_ID) return this.defeatBoss();

    const reward = DEMO_PROGRESSION_CONFIG.killPoints[
      enemyId as keyof typeof DEMO_PROGRESSION_CONFIG.killPoints
    ];
    // typeof 同时拦住原型链上的名称（例如 toString），未知 ID 不计击杀。
    if (typeof reward !== 'number') return 0;
    const finalReward = Math.floor(reward * multiplier);
    this.points += finalReward;
    this.kills += 1;
    return finalReward;
  }

  collectResource(): number {
    this.resources += 1;
    this.points += DEMO_PROGRESSION_CONFIG.resourcePoints;
    return DEMO_PROGRESSION_CONFIG.resourcePoints;
  }

  /** 每局最多领取 maxPerRun 次；默认 1 保持一次性奖励语义。 */
  claimReward(rewardId: string, maxPerRun = 1): boolean {
    if (!CLAIMABLE_REWARD_IDS.has(rewardId)) return false;
    if (!Number.isInteger(maxPerRun) || maxPerRun < 1) return false;
    const claimed = this.claimedRewardCounts.get(rewardId) ?? 0;
    if (claimed >= maxPerRun) return false;
    this.claimedRewardCounts.set(rewardId, claimed + 1);
    return true;
  }

  craft(recipeId: string): CraftResult {
    const recipe = DEMO_PROGRESSION_CONFIG.recipes.find((entry) => entry.id === recipeId);
    if (recipe === undefined) return { ok: false, reason: 'unknown_recipe' };
    if (this.points < recipe.cost) return { ok: false, reason: 'insufficient_points' };

    // 配置与余额校验通过后才扣费并记账，失败分支不产生任何写入。
    this.points -= recipe.cost;
    this.craftedCounts[recipe.id] = (this.craftedCounts[recipe.id] ?? 0) + 1;
    return {
      ok: true,
      itemId: recipe.itemId,
      quantity: recipe.quantity,
      points: this.points,
    };
  }

  defeatBoss(): number {
    if (this.bossDefeated) return 0;
    this.bossDefeated = true;
    this.kills += 1;
    this.points += DEMO_PROGRESSION_CONFIG.killPoints[BOSS_ENEMY_ID];
    return DEMO_PROGRESSION_CONFIG.killPoints[BOSS_ENEMY_ID];
  }

  activateExit(): void {
    if (!this.bossDefeated) return;
    this.exitActive = true;
  }

  canEnterExit(): boolean {
    return this.bossDefeated && this.exitActive;
  }

  snapshot(): RunProgressSnapshot {
    return {
      points: this.points,
      kills: this.kills,
      resources: this.resources,
      bossDefeated: this.bossDefeated,
      exitActive: this.exitActive,
      claimedRewards: [...this.claimedRewardCounts.keys()],
      crafted: { ...this.craftedCounts },
    };
  }
}
