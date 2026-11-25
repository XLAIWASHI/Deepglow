import { DEMO_PROGRESSION_CONFIG, DEMO_REWARD_IDS } from './demoConfig';

export interface DemoSupplyItem {
  itemId: string;
  quantity: number;
}

export interface SupplyResult {
  opened: boolean;
  /** 本次实际发放的点数；已开过时固定为 0。 */
  points: number;
  items: readonly DemoSupplyItem[];
}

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
  supplyOpened: boolean;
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
  supplyOpened = false;
  bossDefeated = false;
  exitActive = false;

  private readonly claimedRewardIds = new Set<string>();
  private craftedCounts: Record<string, number> = {};

  constructor() {
    this.reset();
  }

  get claimedRewards(): ReadonlySet<string> {
    return new Set(this.claimedRewardIds);
  }

  /** 键为配方 ID，值为成功制作次数；返回值是防御性副本。 */
  get crafted(): Readonly<Record<string, number>> {
    return { ...this.craftedCounts };
  }

  reset(): void {
    this.points = 0;
    this.kills = 0;
    this.resources = 0;
    this.supplyOpened = false;
    this.bossDefeated = false;
    this.exitActive = false;
    this.claimedRewardIds.clear();
    this.craftedCounts = {};
  }

  awardKill(enemyId: string): number {
    if (enemyId === BOSS_ENEMY_ID) return this.defeatBoss();

    const reward = DEMO_PROGRESSION_CONFIG.killPoints[
      enemyId as keyof typeof DEMO_PROGRESSION_CONFIG.killPoints
    ];
    // typeof 同时拦住原型链上的名称（例如 toString），未知 ID 不计击杀。
    if (typeof reward !== 'number') return 0;

    this.points += reward;
    this.kills += 1;
    return reward;
  }

  collectResource(): number {
    this.resources += 1;
    this.points += DEMO_PROGRESSION_CONFIG.resourcePoints;
    return DEMO_PROGRESSION_CONFIG.resourcePoints;
  }

  openSupplyOnce(): SupplyResult {
    if (this.supplyOpened) return { opened: false, points: 0, items: [] };

    this.supplyOpened = true;
    this.points += DEMO_PROGRESSION_CONFIG.supplyPoints;
    return {
      opened: true,
      points: DEMO_PROGRESSION_CONFIG.supplyPoints,
      items: DEMO_PROGRESSION_CONFIG.supplyItems.map((item) => ({ ...item })),
    };
  }

  claimReward(rewardId: string): boolean {
    if (!CLAIMABLE_REWARD_IDS.has(rewardId) || this.claimedRewardIds.has(rewardId)) return false;
    this.claimedRewardIds.add(rewardId);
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
      supplyOpened: this.supplyOpened,
      bossDefeated: this.bossDefeated,
      exitActive: this.exitActive,
      claimedRewards: [...this.claimedRewardIds],
      crafted: { ...this.craftedCounts },
    };
  }
}
