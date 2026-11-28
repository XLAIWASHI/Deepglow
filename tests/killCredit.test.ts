import { describe, expect, it } from 'vitest';
import { KillCreditTracker, isItemOrEnvironmentSource } from '../src/game/progression/killCredit';
import { KILL_BONUS_CONFIG } from '../src/game/progression/economyConfig';

describe('M1（玩法与生态升级提案 §3.0 A1）道具/环境击杀点数加成与连锁加分', () => {
  it('来源判定：rule/fire 算道具/环境，melee/projectile 算武器', () => {
    expect(isItemOrEnvironmentSource('rule')).toBe(true);
    expect(isItemOrEnvironmentSource('fire')).toBe(true);
    expect(isItemOrEnvironmentSource('melee')).toBe(false);
    expect(isItemOrEnvironmentSource('projectile')).toBe(false);
  });

  it('纯武器致命一击：目标此前没有道具/环境伤害记录，倍率为 1', () => {
    const tracker = new KillCreditTracker();
    const multiplier = tracker.resolveKillMultiplier('enemy_1', 'melee', 1000, null);
    expect(multiplier).toBe(1);
  });

  it('道具/环境致命一击：倍率为 itemKillMultiplier（×2）', () => {
    const tracker = new KillCreditTracker();
    const multiplier = tracker.resolveKillMultiplier('enemy_1', 'rule', 1000, null);
    expect(multiplier).toBe(KILL_BONUS_CONFIG.itemKillMultiplier);
  });

  it('组合击杀：武器致命一击，但 assistWindowMs 内受过道具/环境伤害 → assistMultiplier（×1.5）', () => {
    const tracker = new KillCreditTracker();
    tracker.recordDamage('enemy_1', 'fire', 1000);
    const multiplier = tracker.resolveKillMultiplier(
      'enemy_1',
      'melee',
      1000 + KILL_BONUS_CONFIG.assistWindowMs - 1,
      null,
    );
    expect(multiplier).toBe(KILL_BONUS_CONFIG.assistMultiplier);
  });

  it('致命武器伤害先记录再结算时，不覆盖同目标此前的道具/环境辅助记录', () => {
    const tracker = new KillCreditTracker();
    tracker.recordDamage('enemy_1', 'fire', 1000);
    tracker.recordDamage('enemy_1', 'melee', 1000 + KILL_BONUS_CONFIG.assistWindowMs - 1);
    const multiplier = tracker.resolveKillMultiplier(
      'enemy_1',
      'melee',
      1000 + KILL_BONUS_CONFIG.assistWindowMs - 1,
      null,
    );
    expect(multiplier).toBe(KILL_BONUS_CONFIG.assistMultiplier);
  });

  it('纯武器伤害不会生成组合击杀记录', () => {
    const tracker = new KillCreditTracker();
    tracker.recordDamage('enemy_1', 'melee', 1000);
    const multiplier = tracker.resolveKillMultiplier('enemy_1', 'projectile', 1001, null);
    expect(multiplier).toBe(1);
  });

  it('超出 assistWindowMs：不再算组合击杀，倍率回到 1', () => {
    const tracker = new KillCreditTracker();
    tracker.recordDamage('enemy_1', 'fire', 1000);
    const multiplier = tracker.resolveKillMultiplier(
      'enemy_1',
      'melee',
      1000 + KILL_BONUS_CONFIG.assistWindowMs + 1,
      null,
    );
    expect(multiplier).toBe(1);
  });

  it('同一事件链连续击杀 3 只：第 1/2/3 只分别是 2/2.5/3 倍（与草案 §3.0 验收口径一致）', () => {
    const tracker = new KillCreditTracker();
    const m1 = tracker.resolveKillMultiplier('enemy_1', 'rule', 1000, 'blast:bomb_1');
    const m2 = tracker.resolveKillMultiplier('enemy_2', 'rule', 1000, 'blast:bomb_1');
    const m3 = tracker.resolveKillMultiplier('enemy_3', 'rule', 1000, 'blast:bomb_1');
    expect(m1).toBeCloseTo(2, 5);
    expect(m2).toBeCloseTo(2.5, 5);
    expect(m3).toBeCloseTo(3, 5);
  });

  it('超出 chainWindowMs：视为新事件链，重新从第 1 只计（倍率回到 itemKillMultiplier）', () => {
    const tracker = new KillCreditTracker();
    tracker.resolveKillMultiplier('enemy_1', 'rule', 1000, 'blast:bomb_1');
    tracker.resolveKillMultiplier('enemy_2', 'rule', 1000, 'blast:bomb_1');
    const late = tracker.resolveKillMultiplier(
      'enemy_3',
      'rule',
      1000 + KILL_BONUS_CONFIG.chainWindowMs + 1,
      'blast:bomb_1',
    );
    expect(late).toBeCloseTo(KILL_BONUS_CONFIG.itemKillMultiplier, 5);
  });

  it('不同 eventId（不同一次爆炸/火区）不连锁：各自按第 1 只计', () => {
    const tracker = new KillCreditTracker();
    const m1 = tracker.resolveKillMultiplier('enemy_1', 'rule', 1000, 'blast:bomb_1');
    const m2 = tracker.resolveKillMultiplier('enemy_2', 'fire', 1000, 'fire:zone_9');
    expect(m1).toBeCloseTo(2, 5);
    expect(m2).toBeCloseTo(2, 5);
  });

  it('单只总倍率不超过 maxMultiplier（×4）', () => {
    const tracker = new KillCreditTracker();
    let last = 0;
    for (let i = 0; i < 10; i += 1) {
      last = tracker.resolveKillMultiplier(`enemy_${i}`, 'rule', 1000, 'blast:bomb_1');
    }
    expect(last).toBeLessThanOrEqual(KILL_BONUS_CONFIG.maxMultiplier);
    expect(last).toBe(KILL_BONUS_CONFIG.maxMultiplier);
  });

  it('Boss 不走这条倍率判定（由调用方在 RunProgress.awardKill 里对 BOSS_ENEMY_ID 单独 return，不受影响）', () => {
    // 本模块本身对 targetId 没有特判；Boss 不参与倍率是 RunProgress.awardKill 的职责，这里只确认
    // resolveKillMultiplier 对任意 targetId 的行为一致（纯函数，不知道「谁是 Boss」）。
    const tracker = new KillCreditTracker();
    expect(tracker.resolveKillMultiplier('boss_skeleton', 'melee', 1000, null)).toBe(1);
  });

  it('reset 清零：之前的事件链与伤害记录全部失效（对应整局重开）', () => {
    const tracker = new KillCreditTracker();
    tracker.resolveKillMultiplier('enemy_1', 'rule', 1000, 'blast:bomb_1');
    tracker.reset();
    const afterReset = tracker.resolveKillMultiplier('enemy_2', 'rule', 1000, 'blast:bomb_1');
    expect(afterReset).toBeCloseTo(2, 5);
  });

  it('resolveKillMultiplier 会清理该目标的伤害记录：同一 targetId 复用（例如敌人重生）不残留旧状态', () => {
    const tracker = new KillCreditTracker();
    tracker.recordDamage('enemy_1', 'fire', 1000);
    tracker.resolveKillMultiplier('enemy_1', 'melee', 1000 + 100, null); // 组合击杀，消费掉记录。
    const after = tracker.resolveKillMultiplier('enemy_1', 'melee', 1000 + 200, null);
    expect(after).toBe(1);
  });
});
