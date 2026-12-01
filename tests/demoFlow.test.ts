import { describe, expect, it } from 'vitest';
import { DemoFlow, type DemoMode } from '../src/game/flow/DemoFlow';
import {
  DEMO_PROGRESSION_CONFIG,
  DEMO_REWARD_IDS,
  DEMO_TIMING_CONFIG,
} from '../src/game/progression/demoConfig';
import { RECIPES } from '../src/game/progression/economyConfig';
import { RunProgress } from '../src/game/progression/RunProgress';
import { SimulationClock } from '../src/systems/time/SimulationClock';

describe('D41 DemoFlow', () => {
  it('默认进入标题，并可保留构造种子', () => {
    expect(new DemoFlow().snapshot()).toEqual({ mode: 'title', seed: 0 });
    expect(new DemoFlow(42).snapshot()).toEqual({ mode: 'title', seed: 42 });
  });

  it('标题可进入教学；教学不能直接转正式图（设计 §2.1，I49）', () => {
    const flow = new DemoFlow();
    flow.startTutorial(42);
    expect(flow.snapshot()).toEqual({ mode: 'tutorial', seed: 42 });
    flow.startLayerOne(777);
    expect(flow.snapshot()).toEqual({ mode: 'tutorial', seed: 42 });
    expect('skipTutorial' in flow).toBe(false);
    expect('completeTutorial' in flow).toBe(false);
  });

  it('标题可单独进入正式图并重置种子', () => {
    const flow = new DemoFlow(1);
    flow.startLayerOne(777);
    expect(flow.snapshot()).toEqual({ mode: 'layer_one', seed: 777 });
  });

  it('教学完成回标题后，再从标题以新种子开始正式图', () => {
    const flow = new DemoFlow();
    flow.startTutorial(42);
    flow.returnToTitle();
    expect(flow.snapshot()).toEqual({ mode: 'title', seed: 42 });
    flow.startLayerOne(777);
    expect(flow.snapshot()).toEqual({ mode: 'layer_one', seed: 777 });
  });

  it('拒绝从非标题模式重复启动教学', () => {
    for (const mode of ['tutorial', 'layer_one', 'settlement'] as const) {
      const flow = new DemoFlow(1);
      flow.mode = mode;
      flow.startTutorial(99);
      expect(flow.snapshot()).toEqual({ mode, seed: 1 });
    }
  });

  it('只有标题能启动正式图（教学/正式图/结算均拒绝）', () => {
    for (const mode of ['tutorial', 'layer_one', 'settlement'] as const) {
      const flow = new DemoFlow(1);
      flow.mode = mode;
      flow.startLayerOne(99);
      expect(flow.snapshot()).toEqual({ mode, seed: 1 });
    }
  });

  it('重开保持教学或正式图模式并换种子', () => {
    for (const mode of ['tutorial', 'layer_one'] as const) {
      const flow = new DemoFlow(1);
      flow.mode = mode;
      flow.restart(99);
      expect(flow.snapshot()).toEqual({ mode, seed: 99 });
    }
  });

  it('标题和结算模式不能重开', () => {
    for (const mode of ['title', 'settlement'] as const) {
      const flow = new DemoFlow(7);
      flow.mode = mode;
      flow.restart(99);
      expect(flow.snapshot()).toEqual({ mode, seed: 7 });
    }
  });

  it('仅正式图可进入结算', () => {
    for (const mode of ['title', 'tutorial', 'settlement'] as const) {
      const flow = new DemoFlow(7);
      flow.mode = mode;
      flow.openSettlement();
      expect(flow.mode).toBe(mode);
    }

    const flow = new DemoFlow();
    flow.startLayerOne(7);
    flow.openSettlement();
    expect(flow.mode).toBe('settlement');
  });

  it('任何模式都可返回标题且不丢当前种子', () => {
    for (const mode of ['title', 'tutorial', 'layer_one', 'settlement'] as DemoMode[]) {
      const flow = new DemoFlow(7);
      flow.mode = mode;
      flow.returnToTitle();
      expect(flow.snapshot()).toEqual({ mode: 'title', seed: 7 });
    }
  });

  it('快照是副本，外部改写不影响流程', () => {
    const flow = new DemoFlow();
    flow.startLayerOne(7);
    const snapshot = flow.snapshot();
    snapshot.mode = 'title';
    snapshot.seed = 99;
    expect(flow.snapshot()).toEqual({ mode: 'layer_one', seed: 7 });
  });

  it('完整闭环：标题→教学→标题→正式图→结算→标题→再次开始', () => {
    const flow = new DemoFlow();
    flow.startTutorial(42);
    flow.openSettlement();
    expect(flow.mode).toBe('tutorial');
    flow.returnToTitle();
    flow.startLayerOne(777);
    flow.openSettlement();
    expect(flow.mode).toBe('settlement');
    flow.returnToTitle();
    flow.startLayerOne(888);
    expect(flow.snapshot()).toEqual({ mode: 'layer_one', seed: 888 });
  });
});

describe('D41 集中配置', () => {
  it('锁定点数、制作与时间工程值；I13 后不再有补给点数/补给物品', () => {
    expect(DEMO_PROGRESSION_CONFIG).toEqual({
      killPoints: {
        glow_beetle: 12,
        green_slime: 10,
        burrowing_worm: 14,
        peach_slime: 40,
        boss_skeleton: 150,
      },
      resourcePoints: 5,
      recipes: RECIPES,
    });
    expect('supplyPoints' in DEMO_PROGRESSION_CONFIG).toBe(false);
    expect('supplyItems' in DEMO_PROGRESSION_CONFIG).toBe(false);
    // 旧五条配方数值保持不变，新增配方追加在后。
    expect(DEMO_PROGRESSION_CONFIG.recipes.slice(0, 5)).toEqual([
      { id: 'craft_fire', itemId: 'fire_bottle', quantity: 3, cost: 15 },
      { id: 'craft_ice', itemId: 'ice_bottle', quantity: 3, cost: 15 },
      { id: 'craft_bomb', itemId: 'bomb', quantity: 2, cost: 25 },
      { id: 'craft_ball', itemId: 'bowling_ball', quantity: 1, cost: 20 },
      { id: 'craft_magnet', itemId: 'magnet', quantity: 1, cost: 18 },
    ]);
    // I17：两段式右键废弃旧「按住 220ms / 最长 1.2s」参数，只保留设计已定的 35%。
    expect(DEMO_TIMING_CONFIG).toEqual({
      restartHoldMs: 1000,
      rightClickSlowMotionScale: 0.35,
    });
    expect(Object.keys(DEMO_TIMING_CONFIG)).not.toContain('rightClickMaxHoldMs');
  });
});

describe('D41 RunProgress', () => {
  it('新局状态为零且没有一次性记录', () => {
    expect(new RunProgress().snapshot()).toEqual({
      points: 0,
      kills: 0,
      resources: 0,
      bossDefeated: false,
      exitActive: false,
      claimedRewards: [],
      crafted: {},
    });
  });

  it('已知敌人按配置发放点数并累计击杀', () => {
    const progress = new RunProgress();
    let expectedPoints = 0;
    let expectedKills = 0;
    for (const [enemyId, reward] of Object.entries(DEMO_PROGRESSION_CONFIG.killPoints)) {
      if (enemyId === 'boss_skeleton') continue;
      expectedPoints += reward;
      expectedKills += 1;
      expect(progress.awardKill(enemyId)).toBe(reward);
    }
    expect(progress.points).toBe(expectedPoints);
    expect(progress.kills).toBe(expectedKills);
  });

  it('未知敌人 ID 不发点也不计击杀', () => {
    const progress = new RunProgress();
    expect(progress.awardKill('unknown')).toBe(0);
    expect(progress.awardKill('toString')).toBe(0);
    expect(progress.points).toBe(0);
    expect(progress.kills).toBe(0);
  });

  it('每次采集资源都累计数量与点数', () => {
    const progress = new RunProgress();
    expect(progress.collectResource()).toBe(5);
    expect(progress.collectResource()).toBe(5);
    expect(progress.resources).toBe(2);
    expect(progress.points).toBe(10);
  });

  it('I13：地图补给已删除，进度里不再有补给开启门控或补给点数入口', () => {
    const progress = new RunProgress();
    expect('openSupplyOnce' in progress).toBe(false);
    expect('supplyOpened' in progress).toBe(false);
    expect(Object.keys(progress.snapshot())).not.toContain('supplyOpened');
  });

  it('默认奖励每局只可领取一次，未知与空 ID 均拒绝', () => {
    const progress = new RunProgress();
    const rewardId = DEMO_REWARD_IDS[0]!;
    expect(progress.claimReward('unknown_reward')).toBe(false);
    expect(progress.claimReward('')).toBe(false);
    expect(progress.claimReward(rewardId)).toBe(true);
    expect(progress.claimReward(rewardId)).toBe(false);
    expect([...progress.claimedRewards]).toEqual([rewardId]);
    expect(progress.points).toBe(0);
  });

  it('奖励按 maxPerRun 计数：桃金每局 5 次各领一份，第 6 次与非法上限都拒绝', () => {
    const progress = new RunProgress();
    const rewardId = DEMO_REWARD_IDS[0]!;
    for (let index = 0; index < 5; index += 1) {
      expect(progress.claimReward(rewardId, 5)).toBe(true);
    }
    expect(progress.claimReward(rewardId, 5)).toBe(false);
    expect([...progress.claimedRewards]).toEqual([rewardId]);
    expect(progress.claimReward(rewardId, 0)).toBe(false);
    expect(progress.claimReward(rewardId, 1.5)).toBe(false);
    progress.reset();
    expect(progress.claimReward(rewardId, 5)).toBe(true);
  });

  it('claimedRewards 的只读视图不能改写内部集合', () => {
    const progress = new RunProgress();
    const rewardId = DEMO_REWARD_IDS[0]!;
    progress.claimReward(rewardId);
    (progress.claimedRewards as Set<string>).add('injected');
    expect([...progress.claimedRewards]).toEqual([rewardId]);
  });

  it('未知配方不扣点也不记制作', () => {
    const progress = new RunProgress();
    progress.points = 50;
    expect(progress.craft('unknown')).toEqual({ ok: false, reason: 'unknown_recipe' });
    expect(progress.points).toBe(50);
    expect(progress.crafted).toEqual({});
  });

  it('余额不足时制作失败且保持原子状态', () => {
    const progress = new RunProgress();
    progress.points = 24;
    const before = progress.snapshot();
    expect(progress.craft('craft_bomb')).toEqual({ ok: false, reason: 'insufficient_points' });
    expect(progress.snapshot()).toEqual(before);
  });

  it('刚好够制作时原子扣费并返回产物与余额', () => {
    const progress = new RunProgress();
    progress.points = 25;
    expect(progress.craft('craft_bomb')).toEqual({
      ok: true,
      itemId: 'bomb',
      quantity: 2,
      points: 0,
    });
    expect(progress.points).toBe(0);
    expect(progress.crafted).toEqual({ craft_bomb: 1 });
  });

  it('同一配方可重复制作并累计次数', () => {
    const progress = new RunProgress();
    progress.points = 40;
    expect(progress.craft('craft_ball')).toEqual({
      ok: true,
      itemId: 'bowling_ball',
      quantity: 1,
      points: 20,
    });
    expect(progress.craft('craft_ball')).toEqual({
      ok: true,
      itemId: 'bowling_ball',
      quantity: 1,
      points: 0,
    });
    expect(progress.crafted).toEqual({ craft_ball: 2 });
  });

  it('crafted 视图与快照均为防御性副本', () => {
    const progress = new RunProgress();
    progress.points = 15;
    progress.craft('craft_fire');
    (progress.crafted as Record<string, number>).craft_fire = 99;
    const snapshot = progress.snapshot();
    snapshot.crafted.craft_fire = 88;
    expect(progress.crafted).toEqual({ craft_fire: 1 });
  });

  it('Boss 点数与击杀门控只生效一次', () => {
    const progress = new RunProgress();
    expect(progress.defeatBoss()).toBe(150);
    expect(progress.defeatBoss()).toBe(0);
    expect(progress.awardKill('boss_skeleton')).toBe(0);
    expect(progress.bossDefeated).toBe(true);
    expect(progress.kills).toBe(1);
    expect(progress.points).toBe(150);
  });

  it('通过 awardKill 击败 Boss 同样不会重复发奖', () => {
    const progress = new RunProgress();
    expect(progress.awardKill('boss_skeleton')).toBe(150);
    expect(progress.defeatBoss()).toBe(0);
    expect(progress.awardKill('boss_skeleton')).toBe(0);
    expect(progress.points).toBe(150);
    expect(progress.kills).toBe(1);
  });

  it('出口只能 Boss 死后激活，且必须显式激活', () => {
    const progress = new RunProgress();
    progress.activateExit();
    expect(progress.exitActive).toBe(false);
    expect(progress.canEnterExit()).toBe(false);
    progress.defeatBoss();
    expect(progress.canEnterExit()).toBe(false);
    progress.activateExit();
    progress.activateExit();
    expect(progress.exitActive).toBe(true);
    expect(progress.canEnterExit()).toBe(true);
  });

  it('快照包含全部标量与独立的一次性记录副本', () => {
    const progress = new RunProgress();
    progress.collectResource();
    progress.claimReward(DEMO_REWARD_IDS[0]!);
    progress.points = 15;
    progress.craft('craft_fire');
    progress.defeatBoss();
    progress.activateExit();
    const snapshot = progress.snapshot();
    expect(snapshot).toEqual({
      points: 150,
      kills: 1,
      resources: 1,
      bossDefeated: true,
      exitActive: true,
      claimedRewards: [DEMO_REWARD_IDS[0]],
      crafted: { craft_fire: 1 },
    });
    snapshot.claimedRewards.push('injected');
    expect([...progress.claimedRewards]).toEqual([DEMO_REWARD_IDS[0]]);
  });

  it('reset 清空所有进度并恢复每局一次门控', () => {
    const progress = new RunProgress();
    progress.points = 100;
    progress.kills = 4;
    progress.resources = 3;
    progress.claimReward(DEMO_REWARD_IDS[0]!);
    progress.craft('craft_ball');
    progress.defeatBoss();
    progress.activateExit();
    progress.reset();
    expect(progress.snapshot()).toEqual(new RunProgress().snapshot());
    expect(progress.claimReward(DEMO_REWARD_IDS[0]!)).toBe(true);
    expect(progress.defeatBoss()).toBe(150);
  });
});

describe('D41 SimulationClock', () => {
  it('默认正常速度并从零累计', () => {
    const clock = new SimulationClock();
    expect(clock.scale).toBe(1);
    expect(clock.elapsedMs).toBe(0);
    expect(clock.advance(16)).toBe(16);
    expect(clock.elapsedMs).toBe(16);
  });

  it('负 delta 被限制为零', () => {
    const clock = new SimulationClock();
    expect(clock.advance(-20)).toBe(0);
    expect(clock.elapsedMs).toBe(0);
  });

  it('正常速度下单帧最多累计 100ms', () => {
    const clock = new SimulationClock();
    expect(clock.advance(500)).toBe(100);
    expect(clock.elapsedMs).toBe(100);
  });

  it('慢动作按 35% 累计且先限制真实 delta', () => {
    const clock = new SimulationClock();
    clock.setSlowMotion(true);
    expect(clock.scale).toBe(0.35);
    expect(clock.advance(100)).toBe(35);
    expect(clock.advance(500)).toBe(35);
    expect(clock.elapsedMs).toBe(70);
  });

  it('关闭慢动作恢复常速', () => {
    const clock = new SimulationClock();
    clock.setSlowMotion(true);
    clock.setSlowMotion(false);
    expect(clock.scale).toBe(1);
    expect(clock.advance(20)).toBe(20);
    expect(clock.elapsedMs).toBe(20);
  });

  it('非有限 delta 不污染累计时间', () => {
    const clock = new SimulationClock();
    expect(clock.advance(Number.NaN)).toBe(0);
    expect(clock.advance(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clock.elapsedMs).toBe(0);
  });

  it('reset 同时清零时间并退出慢动作', () => {
    const clock = new SimulationClock();
    clock.setSlowMotion(true);
    clock.advance(100);
    clock.reset();
    expect(clock.scale).toBe(1);
    expect(clock.elapsedMs).toBe(0);
  });
});
