import { describe, expect, it } from 'vitest';
import {
  BossBrain,
  bossCombatConfigFromDefinition,
  bossRecoveryVelocity,
  type BossCombatConfig,
} from '../src/systems/combat/bossBrain';
import { EnemyBrain } from '../src/systems/combat/enemyBehaviors';
import { BOSS_MOVEMENT_CONFIG, ENEMY_BEHAVIOR_CONFIG } from '../src/systems/combat/combatConfig';
import bossData from '../src/data/gameplay/bosses.json';
import enemyData from '../src/data/gameplay/enemies.json';
import type { BossAttackDefinition, BossDefinition, BossFile, EnemyFile } from '../src/types/gameplay';

const PLAYER = { x: 3, y: 4 };
const bossDefinition = (bossData as BossFile).entries[0];
if (!bossDefinition) throw new Error('生成的 bosses.json 缺少巨大骷髅定义');
const slamAttack = bossDefinition.attacks.find((attack) => attack.id === 'slam');
if (!slamAttack) throw new Error('生成的 bosses.json 缺少 slam 攻击');
const BOSS_COMBAT_CONFIG = bossCombatConfigFromDefinition(bossDefinition);

function bossDefinitionWith(overrides: Partial<BossDefinition>): BossDefinition {
  return { ...bossDefinition!, ...overrides };
}

function customBossConfig(): BossCombatConfig {
  return {
    phases: {
      1: { attackIds: ['spikes', 'slam'], triggerHpRatio: 1, timeMultiplier: 1 },
      2: { attackIds: ['sweep', 'spikes'], triggerHpRatio: 0.25, timeMultiplier: 0.5 },
    },
    attacks: {
      ...BOSS_COMBAT_CONFIG.attacks,
      spikes: {
        ...BOSS_COMBAT_CONFIG.attacks.spikes,
        windup_ms: 100,
        active_ms: 50,
        recovery_ms: 25,
      },
    },
    defaultAttack: 'spikes',
  };
}

function enemyStep(
  brain: EnemyBrain,
  deltaMs: number,
  player = PLAYER,
  playerAlive = true,
) {
  return brain.step(deltaMs, player, playerAlive);
}

describe('D41/D42 生成战斗配置', () => {
  it('巨大骷髅从生成 JSON 投影两阶段、三招与工程占位数值', () => {
    expect(bossDefinition.stats).toEqual({ hp: 360, speed: 0, touch_damage: 8 });
    expect(BOSS_COMBAT_CONFIG.defaultAttack).toBe('slam');
    expect(BOSS_COMBAT_CONFIG.phases[1]).toEqual({
      attackIds: ['slam', 'sweep', 'spikes'], triggerHpRatio: 1, timeMultiplier: 1,
    });
    expect(BOSS_COMBAT_CONFIG.phases[2]).toEqual({
      attackIds: ['slam', 'sweep', 'spikes', 'sweep'], triggerHpRatio: 0.5, timeMultiplier: 0.72,
    });
    expect(bossDefinition.attacks).toEqual([
      {
        id: 'slam', name: '重拳砸地（震波）', animation_id: 'fist_slam',
        damage: 14, impulse: 0, radius_px: 96, windup_ms: 650, active_ms: 260, recovery_ms: 700,
      },
      {
        id: 'sweep', name: '挥舞骨臂（横扫）', animation_id: 'arm_sweep',
        damage: 12, impulse: 0, radius_px: 116, windup_ms: 650, active_ms: 260, recovery_ms: 700,
      },
      {
        id: 'spikes', name: '召唤地刺（地面预警后钻出）', animation_id: 'spike_summon',
        damage: 16, impulse: 0, radius_px: 58, windup_ms: 650, active_ms: 260, recovery_ms: 700,
      },
    ]);
    expect(bossDefinition.certainty).toBe('tbd');
    expect(bossDefinition.tbd_refs).toEqual(expect.arrayContaining(['D41', 'D42', 'P12', 'P19']));
    expect(bossDefinition.notes).toContain('不是设计定案');
  });

  it.each([
    ['glow_beetle', 30, 52, 3, 240],
    ['green_slime', 24, 38, 2, 200],
    ['burrowing_worm', 36, 44, 3, 220],
    ['peach_slime', 70, 42, 4, 240],
  ] as const)('%s 从生成 JSON 提供正式占位 stats 与行为参数', (id, hp, speed, touchDamage, aggroRangePx) => {
    const definition = (enemyData as EnemyFile).entries.find((entry) => entry.id === id);
    expect(definition).toBeDefined();
    expect(definition?.stats).toEqual({ hp, speed, touch_damage: touchDamage });
    expect(definition?.behavior.params).toEqual({
      aggro_range_px: aggroRangePx,
      contact_interval_ms: 800,
      repath_interval_ms: 450,
    });
    expect(definition?.certainty).toBe('tbd');
    expect(definition?.tbd_refs).toEqual(expect.arrayContaining(['D41', 'D42', 'P12', 'P19']));
    expect(definition?.notes).toContain('不是设计定案');
  });
});

describe('正式敌人行为脑（I26：阶段、预警锁定与受击/接触窗口）', () => {
  const B = ENEMY_BEHAVIOR_CONFIG.glowBeetle;
  const S = ENEMY_BEHAVIOR_CONFIG.greenSlime;
  const W = ENEMY_BEHAVIOR_CONFIG.burrowingWorm;

  it.each([
    ['glow_beetle', 52],
    ['burrowing_worm', 44],
  ] as const)('%s 接近/地下移动使用数据速度 %s', (id, speed) => {
    const brain = new EnemyBrain(id);
    brain.reset(0, 0);
    const snapshot = enemyStep(brain, 1, { x: 1000, y: 0 });
    const multiplier = id === 'burrowing_worm' ? W.burrowSpeedMultiplier : 1;
    expect(snapshot.vx).toBeCloseTo(speed * multiplier);
    expect(snapshot.vy).toBe(0);
  });

  it('支持自定义速度并把斜向速度归一化', () => {
    const brain = new EnemyBrain('glow_beetle', 25);
    brain.reset(0, 0);
    const snapshot = enemyStep(brain, 100, { x: 300, y: 400 });
    expect(snapshot.vx).toBeCloseTo(15);
    expect(snapshot.vy).toBeCloseTo(20);
    expect(Math.hypot(snapshot.vx, snapshot.vy)).toBeCloseTo(25);
  });

  it('与目标重合时保持零速，非法坐标不会产生 NaN', () => {
    const brain = new EnemyBrain('glow_beetle');
    brain.reset(0, 0);
    expect(enemyStep(brain, 16, { x: 0, y: 0 })).toMatchObject({ action: 'approach', vx: 0, vy: 0 });
    brain.reset(Number.NaN, Number.POSITIVE_INFINITY);
    const snapshot = enemyStep(brain, 16, { x: 0, y: 0 });
    expect(Number.isFinite(snapshot.vx) && Number.isFinite(snapshot.vy)).toBe(true);
  });

  it('甲虫：接近→悬停蓄力（原地、不伤人）→定向俯冲（唯一接触伤害窗口）→恢复', () => {
    const brain = new EnemyBrain('glow_beetle');
    brain.reset(0, 0);
    const far = { x: 1000, y: 0 };
    expect(enemyStep(brain, B.approachMaxMs - 1, far)).toMatchObject({ action: 'approach', vx: 52, contactDamage: false, hittable: true });
    expect(enemyStep(brain, 1, far)).toMatchObject({ action: 'windup', vx: 0, vy: 0, contactDamage: false, hittable: true });
    expect(enemyStep(brain, B.windupMs - 1, far).action).toBe('windup');
    const dash = enemyStep(brain, 1, far);
    expect(dash).toMatchObject({ action: 'dash', contactDamage: true });
    expect(dash.vx).toBeCloseTo(52 * B.diveSpeedMultiplier);
    expect(enemyStep(brain, B.diveMs - 1, far).action).toBe('dash');
    expect(enemyStep(brain, 1, far)).toMatchObject({ action: 'recover', vx: 0, vy: 0, contactDamage: false });
    expect(enemyStep(brain, B.recoverMs - 1, far).action).toBe('recover');
    expect(enemyStep(brain, 1, far).action).toBe('approach');
  });

  it('甲虫：玩家进入俯冲距离立即转悬停蓄力，不再持续直追', () => {
    const brain = new EnemyBrain('glow_beetle');
    brain.reset(0, 0);
    const near = { x: B.diveTriggerPx - 1, y: 0 };
    expect(brain.step(10, near, true, near)).toMatchObject({ action: 'windup', vx: 0, vy: 0 });
  });

  it('甲虫：俯冲方向在蓄力开始时锁定，玩家之后移动不改变俯冲方向', () => {
    const brain = new EnemyBrain('glow_beetle');
    brain.reset(0, 0);
    expect(enemyStep(brain, B.approachMaxMs, { x: 1000, y: 0 }).action).toBe('windup');
    const dash = enemyStep(brain, B.windupMs, { x: 0, y: 1000 });
    expect(dash.action).toBe('dash');
    expect(dash.vy).toBe(0);
    expect(dash.vx).toBeGreaterThan(0);
    expect(dash.lockedDirection).toEqual({ x: 1, y: 0 });
  });

  it('甲虫：单次大步长与重复小步长结果一致', () => {
    const single = new EnemyBrain('glow_beetle');
    const repeated = new EnemyBrain('glow_beetle');
    single.reset(0, 0);
    repeated.reset(0, 0);
    const singleResult = enemyStep(single, 2_600, { x: 1000, y: 0 });
    for (let i = 0; i < 260; i += 1) enemyStep(repeated, 10, { x: 1000, y: 0 });
    expect(enemyStep(repeated, 0, { x: 1000, y: 0 })).toEqual(singleResult);
  });

  it.each(['green_slime', 'peach_slime'] as const)('%s：压缩预警（原地）→跳跃（空中不伤人）→落地（伤人）→恢复', (id) => {
    const brain = new EnemyBrain(id);
    brain.reset(0, 0);
    const target = { x: 1000, y: 0 };
    expect(enemyStep(brain, S.squashMs - 1, target)).toMatchObject({ action: 'squash', vx: 0, vy: 0, contactDamage: true, airborne: false });
    const hop = enemyStep(brain, 1, target);
    const maxSpeed = (id === 'green_slime' ? 38 : 42) * S.hopSpeedMultiplier;
    expect(hop).toMatchObject({ action: 'hop', contactDamage: false, airborne: true, hittable: true });
    expect(hop.vx).toBeCloseTo(maxSpeed);
    expect(enemyStep(brain, S.hopMs - 1, target).action).toBe('hop');
    expect(enemyStep(brain, 1, target)).toMatchObject({ action: 'land', vx: 0, vy: 0, contactDamage: true, airborne: false });
    expect(enemyStep(brain, S.landMs, target)).toMatchObject({ action: 'recover', vx: 0, contactDamage: true });
    expect(enemyStep(brain, S.recoverMs, target).action).toBe('squash');
  });

  it('史莱姆：落点在起跳时锁定，且不越过锁定的目标点', () => {
    const brain = new EnemyBrain('green_slime');
    brain.reset(0, 0);
    enemyStep(brain, S.squashMs - 1, { x: 20, y: 0 });
    const hop = enemyStep(brain, 1, { x: 20, y: 0 });
    expect(hop.vx * (S.hopMs / 1000)).toBeCloseTo(20);
    expect(hop.lockedPoint).toEqual({ x: expect.closeTo(20, 6), y: 0 });
    // 起跳后目标移动，速度不变（不追踪）。
    expect(enemyStep(brain, 10, { x: 0, y: 500 })).toMatchObject({ vx: hop.vx, vy: 0 });
  });

  it('史莱姆：跳跃窗口由阶段计时控制，旧的连续跳跃速度不再存在', () => {
    const brain = new EnemyBrain('green_slime');
    brain.reset(0, 0);
    const moving: number[] = [];
    for (let t = 0; t < 2_800; t += 10) {
      const snapshot = enemyStep(brain, 10, { x: 1000, y: 0 });
      if (snapshot.vx !== 0) moving.push(t);
    }
    // 一个周期 squash+hop+land+recover，只有 hop 段在动。
    const period = S.squashMs + S.hopMs + S.landMs + S.recoverMs;
    expect(moving.length * 10).toBeLessThanOrEqual(Math.ceil(2_800 / period + 1) * S.hopMs);
    expect(moving.length).toBeGreaterThan(0);
  });

  it('蠕虫：有提示的地下移动（朝玩家、不可受击、无接触伤害）→出土预警→突袭→恢复（可受击、无接触伤害）', () => {
    const brain = new EnemyBrain('burrowing_worm');
    brain.reset(0, 0);
    const far = { x: 1000, y: 0 };
    const burrow = enemyStep(brain, W.burrowMaxMs - 1, far);
    expect(burrow).toMatchObject({ action: 'burrow', underground: true, hittable: false, contactDamage: false });
    expect(burrow.vx).toBeGreaterThan(0);
    expect(enemyStep(brain, 1, far)).toMatchObject({ action: 'emerge', underground: true, hittable: false, contactDamage: false, vx: 0, vy: 0 });
    const strike = enemyStep(brain, W.emergeMs, far);
    expect(strike).toMatchObject({ action: 'strike', underground: false, hittable: true, contactDamage: true });
    expect(strike.vx).toBeCloseTo(44 * W.strikeSpeedMultiplier);
    expect(enemyStep(brain, W.strikeMs, far)).toMatchObject({ action: 'recover', underground: false, hittable: true, contactDamage: false, vx: 0 });
    expect(enemyStep(brain, W.recoverMs, far)).toMatchObject({ action: 'burrow', underground: true });
  });

  it('蠕虫：地下移动到玩家附近立即出土预警，突袭方向在预警开始时锁定', () => {
    const brain = new EnemyBrain('burrowing_worm');
    brain.reset(0, 0);
    const near = { x: W.emergeTriggerPx - 1, y: 0 };
    expect(brain.step(10, near, true, near)).toMatchObject({ action: 'emerge', vx: 0 });
    const strike = brain.step(W.emergeMs, { x: 0, y: 100 }, true, { x: 0, y: 100 });
    expect(strike.action).toBe('strike');
    expect(strike.vy).toBe(0);
    expect(strike.lockedDirection).toEqual({ x: 1, y: 0 });
  });

  it('蠕虫：单次大步长与重复小步长结果一致', () => {
    const single = new EnemyBrain('burrowing_worm');
    const repeated = new EnemyBrain('burrowing_worm');
    single.reset(0, 0);
    repeated.reset(0, 0);
    const singleResult = enemyStep(single, 2_500, { x: 1000, y: 0 });
    for (let i = 0; i < 250; i += 1) enemyStep(repeated, 10, { x: 1000, y: 0 });
    expect(enemyStep(repeated, 0, { x: 1000, y: 0 })).toEqual(singleResult);
  });

  it.each(['glow_beetle', 'green_slime', 'burrowing_worm', 'peach_slime'] as const)(
    '%s 在玩家死亡时静止且禁用接触伤害',
    (id) => {
      const brain = new EnemyBrain(id);
      brain.reset(0, 0);
      enemyStep(brain, 500);
      expect(enemyStep(brain, 10_000, PLAYER, false)).toMatchObject({
        action: 'idle', vx: 0, vy: 0, contactDamage: false, underground: false,
      });
    },
  );

  it('玩家死亡期间冻结行为计时，复活后从原阶段继续', () => {
    const brain = new EnemyBrain('burrowing_worm');
    brain.reset(0, 0);
    enemyStep(brain, 500, { x: 1000, y: 0 });
    enemyStep(brain, 10_000, PLAYER, false);
    expect(enemyStep(brain, W.burrowMaxMs - 501, { x: 1000, y: 0 })).toMatchObject({ action: 'burrow', underground: true });
    expect(enemyStep(brain, 1, { x: 1000, y: 0 }).action).toBe('emerge');
  });

  it('reset 清除全部阶段并重新定位 origin', () => {
    const brain = new EnemyBrain('glow_beetle');
    brain.reset(0, 0);
    enemyStep(brain, 2_000, { x: 1000, y: 0 });
    brain.reset(100, 100);
    expect(enemyStep(brain, 1, { x: 400, y: 500 })).toMatchObject({ action: 'approach', vx: 31.2, vy: 41.6 });
  });

  it('忽略负值、NaN 与无穷步长', () => {
    const brain = new EnemyBrain('glow_beetle');
    brain.reset(0, 0);
    const initial = enemyStep(brain, 100, { x: 1000, y: 0 });
    expect(enemyStep(brain, -1, { x: 1000, y: 0 })).toEqual(initial);
    expect(enemyStep(brain, Number.NaN, { x: 1000, y: 0 })).toEqual(initial);
    expect(enemyStep(brain, Number.POSITIVE_INFINITY, { x: 1000, y: 0 })).toEqual(initial);
  });
});

describe('M6/M8：EnemyBrain.stun() 外部触发 stunned（甲虫翻倒/蠕虫震出）', () => {
  it('甲虫 dash 中被 stun：立即进入 stunned，可受击、无接触伤害、速度清零', () => {
    const brain = new EnemyBrain('glow_beetle');
    brain.reset(0, 0);
    enemyStep(brain, ENEMY_BEHAVIOR_CONFIG.glowBeetle.approachMaxMs + ENEMY_BEHAVIOR_CONFIG.glowBeetle.windupMs + 1, { x: 1000, y: 0 });
    expect(brain.action).toBe('dash');
    brain.stun(1_500);
    const snap = enemyStep(brain, 0, { x: 1000, y: 0 });
    expect(snap).toMatchObject({ action: 'stunned', vx: 0, vy: 0, hittable: true, contactDamage: false });
  });

  it('甲虫 stunned 持续 stunMs 后回到 approach', () => {
    const brain = new EnemyBrain('glow_beetle');
    brain.reset(0, 0);
    brain.stun(1_500);
    expect(enemyStep(brain, 1_499, { x: 1000, y: 0 }).action).toBe('stunned');
    expect(enemyStep(brain, 1, { x: 1000, y: 0 }).action).toBe('approach');
  });

  it('已经 stunned 时再次 stun 不重置已过去的时长（不会被同一波多次碰撞无限叠加）', () => {
    const brain = new EnemyBrain('glow_beetle');
    brain.reset(0, 0);
    brain.stun(1_500);
    enemyStep(brain, 1_000, { x: 1000, y: 0 });
    brain.stun(1_500);
    expect(enemyStep(brain, 499, { x: 1000, y: 0 }).action).toBe('stunned');
    expect(enemyStep(brain, 1, { x: 1000, y: 0 }).action).toBe('approach');
  });

  it('蠕虫地下被 stun（震出）：立即可受击、无接触伤害，持续后回到 recover', () => {
    const brain = new EnemyBrain('burrowing_worm');
    brain.reset(0, 0);
    enemyStep(brain, 1, { x: 1000, y: 0 });
    expect(brain.action).toBe('burrow');
    brain.stun(1_500);
    expect(enemyStep(brain, 0, { x: 1000, y: 0 })).toMatchObject({ action: 'stunned', underground: false, hittable: true, contactDamage: false });
    expect(enemyStep(brain, 1_500, { x: 1000, y: 0 }).action).toBe('recover');
  });

  it('史莱姆（M7 走冰块滑动，不经过行为脑状态机）调用 stun 无效果', () => {
    const brain = new EnemyBrain('green_slime');
    brain.reset(0, 0);
    const before = brain.action;
    brain.stun(1_500);
    expect(brain.action).toBe(before);
  });
});

describe('巨大骷髅 Boss 行为脑', () => {
  it('reset 后保持阶段 1、idle 与重拳', () => {
    const brain = new BossBrain(BOSS_COMBAT_CONFIG);
    brain.update(1_000, 0.1, true);
    brain.reset();
    expect(brain.update(0, 1, true)).toEqual({
      phase: 1, state: 'idle', attack: 'slam', elapsedMs: 0, speedMultiplier: 1,
    });
  });

  it('离开警戒区重置计时后仍按当前半血恢复阶段 2', () => {
    const brain = new BossBrain(BOSS_COMBAT_CONFIG);
    brain.update(1_000, 0.4, true);
    brain.reset();
    expect(brain.update(0, 0.4, true)).toEqual({
      phase: 2, state: 'idle', attack: 'slam', elapsedMs: 0, speedMultiplier: 1 / 0.72,
    });
  });

  it('每招依次经过 650ms 预警、260ms 生效、700ms 恢复', () => {
    const brain = new BossBrain(BOSS_COMBAT_CONFIG);
    expect(brain.update(649, 1, true)).toMatchObject({ state: 'windup', attack: 'slam', elapsedMs: 649 });
    expect(brain.update(1, 1, true)).toMatchObject({ state: 'active', attack: 'slam', elapsedMs: 0 });
    expect(brain.update(259, 1, true)).toMatchObject({ state: 'active', elapsedMs: 259 });
    expect(brain.update(1, 1, true)).toMatchObject({ state: 'recover', attack: 'slam', elapsedMs: 0 });
    expect(brain.update(699, 1, true)).toMatchObject({ state: 'recover', elapsedMs: 699 });
    expect(brain.update(1, 1, true)).toMatchObject({ state: 'windup', attack: 'sweep', elapsedMs: 0 });
  });

  it('阶段 1 按重拳、横扫、地刺循环且恢复后立即出招', () => {
    const brain = new BossBrain(BOSS_COMBAT_CONFIG);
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
    const brain = new BossBrain(BOSS_COMBAT_CONFIG);
    brain.update(0, 0.5, true);
    expect(brain.update(467, 0.5, true)).toMatchObject({ state: 'windup', elapsedMs: 467 });
    expect(brain.update(1, 0.5, true)).toMatchObject({ state: 'active', elapsedMs: 0 });
    expect(brain.update(187.2, 0.5, true)).toMatchObject({ state: 'recover', elapsedMs: 0 });
    expect(brain.update(503.2, 0.5, true)).toMatchObject({ state: 'recover', elapsedMs: 503.2 });
    expect(brain.update(0.8, 0.5, true)).toMatchObject({ state: 'windup', attack: 'sweep', elapsedMs: 0 });
  });

  it('hpRatio 恰好 0.5 时进入阶段 2 并暴露加速倍率', () => {
    const brain = new BossBrain(BOSS_COMBAT_CONFIG);
    const snapshot = brain.update(1, 0.5, true);
    expect(snapshot.phase).toBe(2);
    expect(snapshot.speedMultiplier).toBeCloseTo(1 / 0.72);
  });

  it('半血转换不会因生命回复而退回阶段 1', () => {
    const brain = new BossBrain(BOSS_COMBAT_CONFIG);
    brain.update(0, 0.5, true);
    expect(brain.update(0, 1, true).phase).toBe(2);
  });

  it('攻击中途进入半血阶段时保留已走时间并缩短剩余窗口', () => {
    const brain = new BossBrain(BOSS_COMBAT_CONFIG);
    expect(brain.update(400, 1, true)).toMatchObject({ state: 'windup', elapsedMs: 400 });
    expect(brain.update(68, 0.5, true)).toMatchObject({ phase: 2, state: 'active', elapsedMs: 0 });
  });

  it('阶段 2 使用 D41 占位组合并追加一次横扫', () => {
    const brain = new BossBrain(BOSS_COMBAT_CONFIG);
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
    const brain = new BossBrain(BOSS_COMBAT_CONFIG);
    expect(brain.update(700, 1, true).state).toBe('active');
    expect(brain.update(10_000, 1, false)).toEqual({
      phase: 1, state: 'idle', attack: 'slam', elapsedMs: 0, speedMultiplier: 1,
    });
    expect(brain.update(1, 1, true)).toMatchObject({ state: 'windup', attack: 'slam', elapsedMs: 1 });
  });

  it('单次大步长与重复小步长结果一致', () => {
    const single = new BossBrain(BOSS_COMBAT_CONFIG);
    const repeated = new BossBrain(BOSS_COMBAT_CONFIG);
    const singleResult = single.update(1_610, 1, true);
    for (let i = 0; i < 161; i += 1) repeated.update(10, 1, true);
    expect(repeated.update(0, 1, true)).toEqual(singleResult);
  });

  it('非法步长不推进状态，非法 hpRatio 不触发阶段转换', () => {
    const brain = new BossBrain(BOSS_COMBAT_CONFIG);
    expect(brain.update(100, Number.NaN, true)).toMatchObject({ phase: 1, state: 'windup', elapsedMs: 100 });
    expect(brain.update(Number.NaN, 1, true).elapsedMs).toBe(100);
    expect(brain.update(Number.POSITIVE_INFINITY, 1, true).elapsedMs).toBe(100);
  });

  it('idle 时零步长与负步长不会自动出招', () => {
    const brain = new BossBrain(BOSS_COMBAT_CONFIG);
    expect(brain.update(0, 1, true).state).toBe('idle');
    expect(brain.update(-100, 1, true).state).toBe('idle');
  });

  it('修改配置时序与阶段 1 序列会改变脑输出', () => {
    const brain = new BossBrain(customBossConfig());
    expect(brain.update(0, 1, true)).toMatchObject({ state: 'idle', attack: 'spikes' });
    expect(brain.update(99, 1, true)).toMatchObject({ state: 'windup', attack: 'spikes', elapsedMs: 99 });
    expect(brain.update(1, 1, true)).toMatchObject({ state: 'active', attack: 'spikes', elapsedMs: 0 });
    expect(brain.update(50, 1, true)).toMatchObject({ state: 'recover', attack: 'spikes', elapsedMs: 0 });
    expect(brain.update(25, 1, true)).toMatchObject({ state: 'windup', attack: 'slam', elapsedMs: 0 });
  });

  it('修改配置阈值、时间倍率与阶段 2 序列会改变脑输出', () => {
    const brain = new BossBrain(customBossConfig());
    expect(brain.update(0, 0.3, true).phase).toBe(1);
    expect(brain.update(0, 0.25, true)).toMatchObject({ phase: 2, speedMultiplier: 2 });
    expect(brain.update(324, 1, true)).toMatchObject({ state: 'windup', attack: 'sweep', elapsedMs: 324 });
    expect(brain.update(1, 1, true)).toMatchObject({ state: 'active', attack: 'sweep', elapsedMs: 0 });
  });

  it('恢复期才移动：过远逼近、过近后撤、理想距离附近侧移', () => {
    for (const state of ['idle', 'windup', 'active'] as const) {
      expect(bossRecoveryVelocity({ x: 0, y: 0 }, { x: 300, y: 0 }, state, 1, 1)).toEqual({ x: 0, y: 0 });
    }
    const far = bossRecoveryVelocity({ x: 0, y: 0 }, { x: 300, y: 0 }, 'recover', 1, 1);
    expect(far.x).toBe(BOSS_MOVEMENT_CONFIG.recoverSpeedPxPerSecond[1]);
    expect(far.y).toBe(0);
    const near = bossRecoveryVelocity({ x: 0, y: 0 }, { x: 30, y: 0 }, 'recover', 1, 1);
    expect(near.x).toBe(-BOSS_MOVEMENT_CONFIG.recoverSpeedPxPerSecond[1]);
    const ideal = bossRecoveryVelocity(
      { x: 0, y: 0 },
      { x: BOSS_MOVEMENT_CONFIG.preferredDistancePx, y: 0 },
      'recover',
      1,
      1,
    );
    expect(ideal.x).toBe(0);
    expect(Math.abs(ideal.y)).toBeCloseTo(
      BOSS_MOVEMENT_CONFIG.recoverSpeedPxPerSecond[1] * BOSS_MOVEMENT_CONFIG.strafeSpeedScale,
      9,
    );
  });

  it('冻结/硬直/击退时零速；阶段 2 恢复移动更快；非法坐标不产生 NaN', () => {
    expect(bossRecoveryVelocity({ x: 0, y: 0 }, { x: 300, y: 0 }, 'recover', 1, 1, false)).toEqual({ x: 0, y: 0 });
    const phaseOne = bossRecoveryVelocity({ x: 0, y: 0 }, { x: 300, y: 0 }, 'recover', 1, 1);
    const phaseTwo = bossRecoveryVelocity({ x: 0, y: 0 }, { x: 300, y: 0 }, 'recover', 2, 1);
    expect(Math.hypot(phaseTwo.x, phaseTwo.y)).toBeGreaterThan(Math.hypot(phaseOne.x, phaseOne.y));
    expect(bossRecoveryVelocity({ x: 0, y: 0 }, { x: Number.NaN, y: 0 }, 'recover', 1, 1)).toEqual({ x: 0, y: 0 });
  });

  it('拒绝缺少阶段、重复阶段或未知阶段 ID 的定义', () => {
    expect(() => bossCombatConfigFromDefinition(bossDefinitionWith({
      phases: bossDefinition.phases.filter((phase) => phase.id === 'phase_1'),
    }))).toThrow(/phase_2/);
    expect(() => bossCombatConfigFromDefinition(bossDefinitionWith({
      phases: [...bossDefinition.phases, bossDefinition.phases[0]!],
    }))).toThrow(/重复/);
    expect(() => bossCombatConfigFromDefinition(bossDefinitionWith({
      phases: bossDefinition.phases.map((phase) => phase.id === 'phase_1' ? { ...phase, id: 'phase_one' } : phase),
    }))).toThrow(/phase_1/);
  });

  it('拒绝缺失、重复或未知攻击 ID', () => {
    expect(() => bossCombatConfigFromDefinition(bossDefinitionWith({
      attacks: bossDefinition.attacks.filter((attack) => attack.id !== 'slam'),
    }))).toThrow(/slam/);
    expect(() => bossCombatConfigFromDefinition(bossDefinitionWith({
      attacks: [...bossDefinition.attacks, slamAttack],
    }))).toThrow(/重复/);
    expect(() => bossCombatConfigFromDefinition(bossDefinitionWith({
      attacks: [{ ...slamAttack, id: 'unknown_attack' }, ...bossDefinition.attacks.slice(1)],
    }))).toThrow(/unknown_attack/);
  });

  it('拒绝阶段引用不存在的攻击', () => {
    expect(() => bossCombatConfigFromDefinition(bossDefinitionWith({
      phases: bossDefinition.phases.map((phase) => phase.id === 'phase_1'
        ? { ...phase, attack_ids: ['missing_attack'] }
        : phase),
    }))).toThrow(/missing_attack/);
  });

  it.each(['windup_ms', 'active_ms', 'recovery_ms'] as const)(
    '拒绝 %s 的负数、NaN 与无穷值',
    (key) => {
      for (const value of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
        const attack: BossAttackDefinition = { ...slamAttack, [key]: value };
        expect(() => bossCombatConfigFromDefinition(bossDefinitionWith({
          attacks: bossDefinition.attacks.map((entry) => entry.id === 'slam' ? attack : entry),
        }))).toThrow(new RegExp(key));
      }
    },
  );

  it('拒绝总时长为零的攻击', () => {
    const attack: BossAttackDefinition = { ...slamAttack, windup_ms: 0, active_ms: 0, recovery_ms: 0 };
    expect(() => bossCombatConfigFromDefinition(bossDefinitionWith({
      attacks: bossDefinition.attacks.map((entry) => entry.id === 'slam' ? attack : entry),
    }))).toThrow(/总时长/);
  });

  it('拒绝非有限、非正的时间倍率', () => {
    for (const value of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => bossCombatConfigFromDefinition(bossDefinitionWith({
        phases: bossDefinition.phases.map((phase) => phase.id === 'phase_2'
          ? { ...phase, time_multiplier: value }
          : phase),
      }))).toThrow(/time_multiplier|timeMultiplier/);
    }
  });

  it('拒绝非有限或越界的半血阈值', () => {
    for (const value of [0, -0.1, 1.1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => bossCombatConfigFromDefinition(bossDefinitionWith({
        phases: bossDefinition.phases.map((phase) => phase.id === 'phase_2'
          ? { ...phase, trigger_hp_ratio: value }
          : phase),
      }))).toThrow(/trigger_hp_ratio|triggerHpRatio/);
    }
  });

  it('直接构造脑时也拒绝 defaultAttack 不是阶段 1 首招的配置', () => {
    expect(() => new BossBrain({ ...BOSS_COMBAT_CONFIG, defaultAttack: 'sweep' })).toThrow(/defaultAttack/);
  });
});
