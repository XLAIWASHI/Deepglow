import { describe, expect, it } from 'vitest';
import { BossBrain } from '../src/systems/combat/bossBrain';
import { EnemyBrain } from '../src/systems/combat/enemyBehaviors';

const PLAYER = { x: 3, y: 4 };

function enemyStep(
  brain: EnemyBrain,
  deltaMs: number,
  player = PLAYER,
  playerAlive = true,
) {
  return brain.step(deltaMs, player, playerAlive);
}

describe('正式敌人行为脑', () => {
  it.each([
    ['glow_beetle', 52],
    ['green_slime', 38],
    ['burrowing_worm', 44],
    ['peach_slime', 42],
  ] as const)('%s 使用 D41 默认速度 %s', (id, speed) => {
    const brain = new EnemyBrain(id);
    brain.reset(0, 0);
    const snapshot = enemyStep(brain, id === 'burrowing_worm' ? 2_000 : 1, { x: 1, y: 0 });
    expect(snapshot.vx).toBeCloseTo(speed * (id === 'green_slime' || id === 'peach_slime' ? 1.35 : 1));
    expect(snapshot.vy).toBe(0);
  });

  it('支持自定义速度并把斜向速度归一化', () => {
    const brain = new EnemyBrain('glow_beetle', 25);
    brain.reset(0, 0);
    const snapshot = enemyStep(brain, 100);
    expect(snapshot.vx).toBeCloseTo(15);
    expect(snapshot.vy).toBeCloseTo(20);
    expect(Math.hypot(snapshot.vx, snapshot.vy)).toBeCloseTo(25);
  });

  it('与玩家重合时保持零速，非法坐标不会产生 NaN', () => {
    const brain = new EnemyBrain('green_slime');
    brain.reset(0, 0);
    expect(enemyStep(brain, 16, { x: 0, y: 0 })).toMatchObject({ action: 'hop', vx: 0, vy: 0 });
    brain.reset(Number.NaN, Number.POSITIVE_INFINITY);
    expect(enemyStep(brain, 16, { x: 0, y: 0 })).toMatchObject({ vx: 0, vy: 0 });
  });

  it('甲虫按追踪、预警、2.2 倍俯冲、恢复循环', () => {
    const brain = new EnemyBrain('glow_beetle');
    brain.reset(0, 0);
    expect(enemyStep(brain, 1_399, { x: 1, y: 0 })).toMatchObject({ action: 'chase', vx: 52 });
    expect(enemyStep(brain, 1, { x: 1, y: 0 })).toMatchObject({ action: 'windup', vx: 0, vy: 0 });
    expect(enemyStep(brain, 449, { x: 1, y: 0 }).action).toBe('windup');
    expect(enemyStep(brain, 1, { x: 1, y: 0 })).toMatchObject({ action: 'dash', vx: 114.4 });
    expect(enemyStep(brain, 349, { x: 1, y: 0 }).action).toBe('dash');
    expect(enemyStep(brain, 1, { x: 1, y: 0 })).toMatchObject({ action: 'idle', vx: 0, vy: 0 });
    expect(enemyStep(brain, 799, { x: 1, y: 0 }).action).toBe('idle');
    expect(enemyStep(brain, 1, { x: 1, y: 0 }).action).toBe('chase');
  });

  it('甲虫在预警开始时锁定俯冲方向', () => {
    const brain = new EnemyBrain('glow_beetle');
    brain.reset(0, 0);
    expect(enemyStep(brain, 1_400, { x: 1, y: 0 }).action).toBe('windup');
    expect(enemyStep(brain, 450, { x: 0, y: 1 })).toMatchObject({ action: 'dash', vx: 114.4, vy: 0 });
  });

  it('甲虫单次大步长与重复小步长结果一致', () => {
    const single = new EnemyBrain('glow_beetle');
    const repeated = new EnemyBrain('glow_beetle');
    single.reset(0, 0);
    repeated.reset(0, 0);
    const singleResult = enemyStep(single, 2_600);
    for (let i = 0; i < 260; i += 1) enemyStep(repeated, 10);
    expect(enemyStep(repeated, 0)).toEqual(singleResult);
  });

  it.each(['green_slime', 'peach_slime'] as const)('%s 每 0.9 秒以 1.35 倍速度跳跃', (id) => {
    const brain = new EnemyBrain(id);
    brain.reset(0, 0);
    const speed = id === 'green_slime' ? 38 * 1.35 : 42 * 1.35;
    expect(enemyStep(brain, 0, { x: 1, y: 0 })).toMatchObject({ action: 'hop', vx: speed });
    expect(enemyStep(brain, 899, { x: 1, y: 0 })).toMatchObject({ action: 'hop', vx: speed });
    expect(enemyStep(brain, 1, { x: 1, y: 0 })).toMatchObject({ action: 'hop', vx: speed });
    expect(enemyStep(brain, 900, { x: 1, y: 0 })).toMatchObject({ action: 'hop', vx: speed });
  });

  it('蠕虫按地下、出土、追击、预警循环，地下不造成接触伤害', () => {
    const brain = new EnemyBrain('burrowing_worm');
    brain.reset(0, 0);
    expect(enemyStep(brain, 1_599)).toMatchObject({
      action: 'burrow', underground: true, contactDamage: false, vx: 0, vy: 0,
    });
    expect(enemyStep(brain, 1)).toMatchObject({ action: 'emerge', underground: false, vx: 0, vy: 0 });
    expect(enemyStep(brain, 399).action).toBe('emerge');
    expect(enemyStep(brain, 1, { x: 1, y: 0 })).toMatchObject({ action: 'chase', vx: 44, contactDamage: true });
    expect(enemyStep(brain, 1_799, { x: 1, y: 0 }).action).toBe('chase');
    expect(enemyStep(brain, 1, { x: 1, y: 0 })).toMatchObject({ action: 'windup', vx: 0, vy: 0 });
    expect(enemyStep(brain, 299, { x: 1, y: 0 }).action).toBe('windup');
    expect(enemyStep(brain, 1)).toMatchObject({ action: 'burrow', underground: true, contactDamage: false });
  });

  it('蠕虫单次大步长与重复小步长结果一致', () => {
    const single = new EnemyBrain('burrowing_worm');
    const repeated = new EnemyBrain('burrowing_worm');
    single.reset(0, 0);
    repeated.reset(0, 0);
    const singleResult = enemyStep(single, 2_500, { x: 1, y: 0 });
    for (let i = 0; i < 250; i += 1) enemyStep(repeated, 10, { x: 1, y: 0 });
    expect(enemyStep(repeated, 0, { x: 1, y: 0 })).toEqual(singleResult);
  });

  it.each(['glow_beetle', 'green_slime', 'burrowing_worm', 'peach_slime'] as const)(
    '%s 在玩家死亡时静止且禁用接触伤害',
    (id) => {
      const brain = new EnemyBrain(id);
      brain.reset(0, 0);
      enemyStep(brain, 500);
      expect(enemyStep(brain, 10_000, PLAYER, false)).toEqual({
        action: 'idle', vx: 0, vy: 0, contactDamage: false, underground: false,
      });
    },
  );

  it('玩家死亡期间冻结行为计时，复活后从原阶段继续', () => {
    const brain = new EnemyBrain('burrowing_worm');
    brain.reset(0, 0);
    enemyStep(brain, 500);
    enemyStep(brain, 10_000, PLAYER, false);
    expect(enemyStep(brain, 1_099)).toMatchObject({ action: 'burrow', underground: true });
    expect(enemyStep(brain, 1).action).toBe('emerge');
  });

  it('reset 清除全部阶段并重新定位 origin', () => {
    const brain = new EnemyBrain('glow_beetle');
    brain.reset(0, 0);
    enemyStep(brain, 2_000, { x: 1, y: 0 });
    brain.reset(100, 100);
    expect(enemyStep(brain, 1, { x: 103, y: 104 })).toMatchObject({ action: 'chase', vx: 31.2, vy: 41.6 });
  });

  it('忽略负值、NaN 与无穷步长', () => {
    const brain = new EnemyBrain('glow_beetle');
    brain.reset(0, 0);
    const initial = enemyStep(brain, 100);
    expect(enemyStep(brain, -1)).toEqual(initial);
    expect(enemyStep(brain, Number.NaN)).toEqual(initial);
    expect(enemyStep(brain, Number.POSITIVE_INFINITY)).toEqual(initial);
  });
});

describe('巨大骷髅 Boss 行为脑', () => {
  it('reset 后保持阶段 1、idle 与重拳', () => {
    const brain = new BossBrain();
    brain.update(1_000, 0.1, true);
    brain.reset();
    expect(brain.update(0, 1, true)).toEqual({
      phase: 1, state: 'idle', attack: 'slam', elapsedMs: 0, speedMultiplier: 1,
    });
  });

  it('离开警戒区重置计时后仍按当前半血恢复阶段 2', () => {
    const brain = new BossBrain();
    brain.update(1_000, 0.4, true);
    brain.reset();
    expect(brain.update(0, 0.4, true)).toEqual({
      phase: 2, state: 'idle', attack: 'slam', elapsedMs: 0, speedMultiplier: 1 / 0.72,
    });
  });

  it('每招依次经过 650ms 预警、260ms 生效、700ms 恢复', () => {
    const brain = new BossBrain();
    expect(brain.update(649, 1, true)).toMatchObject({ state: 'windup', attack: 'slam', elapsedMs: 649 });
    expect(brain.update(1, 1, true)).toMatchObject({ state: 'active', attack: 'slam', elapsedMs: 0 });
    expect(brain.update(259, 1, true)).toMatchObject({ state: 'active', elapsedMs: 259 });
    expect(brain.update(1, 1, true)).toMatchObject({ state: 'recover', attack: 'slam', elapsedMs: 0 });
    expect(brain.update(699, 1, true)).toMatchObject({ state: 'recover', elapsedMs: 699 });
    expect(brain.update(1, 1, true)).toMatchObject({ state: 'windup', attack: 'sweep', elapsedMs: 0 });
  });

  it('阶段 1 按重拳、横扫、地刺循环且恢复后立即出招', () => {
    const brain = new BossBrain();
    const attacks: string[] = ['slam'];
    let previousState = 'idle';
    for (let i = 0; i < 5_000; i += 1) {
      const snapshot = brain.update(1, 1, true);
      if (snapshot.state === 'windup' && previousState === 'recover') attacks.push(snapshot.attack);
      previousState = snapshot.state;
    }
    expect(attacks).toEqual(['slam', 'sweep', 'spikes', 'slam']);
  });

  it('阶段 2 将三段时长乘以 0.72', () => {
    const brain = new BossBrain();
    brain.update(0, 0.5, true);
    expect(brain.update(467, 0.5, true)).toMatchObject({ state: 'windup', elapsedMs: 467 });
    expect(brain.update(1, 0.5, true)).toMatchObject({ state: 'active', elapsedMs: 0 });
    expect(brain.update(187.2, 0.5, true)).toMatchObject({ state: 'recover', elapsedMs: 0 });
    expect(brain.update(503.2, 0.5, true)).toMatchObject({ state: 'recover', elapsedMs: 503.2 });
    expect(brain.update(0.8, 0.5, true)).toMatchObject({ state: 'windup', attack: 'sweep', elapsedMs: 0 });
  });

  it('hpRatio 恰好 0.5 时进入阶段 2 并暴露加速倍率', () => {
    const brain = new BossBrain();
    const snapshot = brain.update(1, 0.5, true);
    expect(snapshot.phase).toBe(2);
    expect(snapshot.speedMultiplier).toBeCloseTo(1 / 0.72);
  });

  it('半血转换不会因生命回复而退回阶段 1', () => {
    const brain = new BossBrain();
    brain.update(0, 0.5, true);
    expect(brain.update(0, 1, true).phase).toBe(2);
  });

  it('攻击中途进入半血阶段时保留已走时间并缩短剩余窗口', () => {
    const brain = new BossBrain();
    expect(brain.update(400, 1, true)).toMatchObject({ state: 'windup', elapsedMs: 400 });
    expect(brain.update(68, 0.5, true)).toMatchObject({ phase: 2, state: 'active', elapsedMs: 0 });
  });

  it('阶段 2 使用 D41 占位组合并追加一次横扫', () => {
    const brain = new BossBrain();
    brain.update(0, 0.5, true);
    const attacks: string[] = ['slam'];
    let previousState = 'idle';
    for (let i = 0; i < 5_000; i += 1) {
      const snapshot = brain.update(1, 0.5, true);
      if (snapshot.state === 'windup' && previousState === 'recover') attacks.push(snapshot.attack);
      previousState = snapshot.state;
    }
    expect(attacks).toEqual(['slam', 'sweep', 'spikes', 'sweep', 'slam']);
  });

  it('玩家死亡时回 idle、清零计时，复活后重新从重拳开始', () => {
    const brain = new BossBrain();
    expect(brain.update(700, 1, true).state).toBe('active');
    expect(brain.update(10_000, 1, false)).toEqual({
      phase: 1, state: 'idle', attack: 'slam', elapsedMs: 0, speedMultiplier: 1,
    });
    expect(brain.update(1, 1, true)).toMatchObject({ state: 'windup', attack: 'slam', elapsedMs: 1 });
  });

  it('单次大步长与重复小步长结果一致', () => {
    const single = new BossBrain();
    const repeated = new BossBrain();
    const singleResult = single.update(1_610, 1, true);
    for (let i = 0; i < 161; i += 1) repeated.update(10, 1, true);
    expect(repeated.update(0, 1, true)).toEqual(singleResult);
  });

  it('非法步长不推进状态，非法 hpRatio 不触发阶段转换', () => {
    const brain = new BossBrain();
    expect(brain.update(100, Number.NaN, true)).toMatchObject({ phase: 1, state: 'windup', elapsedMs: 100 });
    expect(brain.update(Number.NaN, 1, true).elapsedMs).toBe(100);
    expect(brain.update(Number.POSITIVE_INFINITY, 1, true).elapsedMs).toBe(100);
  });

  it('idle 时零步长与负步长不会自动出招', () => {
    const brain = new BossBrain();
    expect(brain.update(0, 1, true).state).toBe('idle');
    expect(brain.update(-100, 1, true).state).toBe('idle');
  });
});
