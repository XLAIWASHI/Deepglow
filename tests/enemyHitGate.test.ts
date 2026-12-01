import { describe, expect, it } from 'vitest';
import { EnemyBrain, type EnemyAction, type FormalEnemyId } from '../src/systems/combat/enemyBehaviors';
import { ENEMY_BEHAVIOR_CONFIG } from '../src/systems/combat/combatConfig';
import { enemyHitDecision } from '../src/systems/combat/enemyHitGate';

/**
 * I32 / I48：行为脑 → 统一受击判定的接线验收。
 * 规则来自设计 1.1 §7（不是照抄 ENEMY_WINDOWS 表）：地下蠕虫「有提示的地下移动、出土预警」期间不可受击，
 * 地面上的突袭/恢复可受击；甲虫与史莱姆（含空中跳跃段）全程可受击。GameScene 的近战、子弹、规则效果、火区
 * 四个伤害入口都走 enemyHitDecision，所以这里用真实行为脑跑完整周期，逐帧核对判定。
 */

const FAR_TARGET = { x: 2000, y: 0 };
const STEP_MS = 25;

interface Sample {
  action: EnemyAction;
  accepted: boolean;
  reason: string | null;
  underground: boolean;
  contactDamage: boolean;
}

function runCycle(id: FormalEnemyId, totalMs: number): Sample[] {
  const brain = new EnemyBrain(id);
  brain.reset(0, 0);
  const samples: Sample[] = [];
  for (let t = 0; t < totalMs; t += STEP_MS) {
    // 玩家不可直接看见（不给 player 参数）：只按阶段时长切换，周期确定。
    const snapshot = brain.step(STEP_MS, FAR_TARGET, true);
    const decision = enemyHitDecision({ alive: true, behavior: snapshot });
    samples.push({
      action: snapshot.action,
      accepted: decision.accepted,
      reason: decision.reason,
      underground: snapshot.underground,
      contactDamage: snapshot.contactDamage,
    });
  }
  return samples;
}

const W = ENEMY_BEHAVIOR_CONFIG.burrowingWorm;
const WORM_CYCLE_MS = W.burrowMaxMs + W.emergeMs + W.strikeMs + W.recoverMs;

describe('I48 地下蠕虫：行为脑阶段 → 统一受击判定', () => {
  const samples = runCycle('burrowing_worm', WORM_CYCLE_MS * 2);

  it('两个完整周期内四个阶段都出现（避免空断言）', () => {
    const actions = new Set(samples.map((sample) => sample.action));
    expect([...actions].sort()).toEqual(['burrow', 'emerge', 'recover', 'strike']);
  });

  it('地下移动与出土预警：整次命中被拦（原因 not_hittable），且同时处于地下、无接触伤害', () => {
    const underground = samples.filter((sample) => sample.action === 'burrow' || sample.action === 'emerge');
    expect(underground.length).toBeGreaterThan(0);
    for (const sample of underground) {
      expect(sample).toMatchObject({ accepted: false, reason: 'not_hittable', underground: true, contactDamage: false });
    }
  });

  it('出土后的突袭与恢复：可受击（恢复是给玩家的反击窗口）', () => {
    const surfaced = samples.filter((sample) => sample.action === 'strike' || sample.action === 'recover');
    expect(surfaced.length).toBeGreaterThan(0);
    for (const sample of surfaced) {
      expect(sample).toMatchObject({ accepted: true, reason: null, underground: false });
    }
  });

  it('不可受击时长 = 地下移动最长时长 + 出土预警时长（每周期一段，不提前、不拖尾）', () => {
    const runs: { start: number; length: number }[] = [];
    samples.forEach((sample, index) => {
      if (sample.accepted) return;
      const last = runs[runs.length - 1];
      if (last && last.start + last.length === index) last.length += 1;
      else runs.push({ start: index, length: 1 });
    });
    // 去掉被采样窗口截断的最后一段，其余每段都是完整的「地下移动 + 出土预警」。
    const complete = runs.filter((run) => run.start + run.length < samples.length);
    expect(complete.length).toBe(2);
    for (const run of complete) {
      expect(Math.abs(run.length * STEP_MS - (W.burrowMaxMs + W.emergeMs))).toBeLessThanOrEqual(STEP_MS);
    }
    // 判定只在阶段边界翻转：被拦样本与「地下」样本逐帧一致（表现与伤害同步）。
    expect(samples.every((sample) => sample.accepted === !sample.underground)).toBe(true);
  });

  it('玩家靠近时提前出土：预警期仍不可受击，突袭开始才可受击', () => {
    const brain = new EnemyBrain('burrowing_worm');
    brain.reset(0, 0);
    const player = { x: W.emergeTriggerPx - 1, y: 0 };
    const first = brain.step(STEP_MS, player, true, player);
    expect(first.action).toBe('emerge');
    expect(enemyHitDecision({ alive: true, behavior: first }).accepted).toBe(false);
    const strike = brain.step(W.emergeMs, player, true, player);
    expect(strike.action).toBe('strike');
    expect(enemyHitDecision({ alive: true, behavior: strike }).accepted).toBe(true);
  });
});

describe('I48 其他敌人与边界', () => {
  it.each(['glow_beetle', 'green_slime', 'peach_slime'] as const)('%s 全程可受击（含史莱姆空中跳跃段）', (id) => {
    const samples = runCycle(id, 6000);
    expect(new Set(samples.map((sample) => sample.action)).size).toBeGreaterThanOrEqual(4);
    expect(samples.every((sample) => sample.accepted)).toBe(true);
    if (id !== 'glow_beetle') expect(samples.some((sample) => sample.action === 'hop')).toBe(true);
  });

  it('已死亡目标按 dead 拒绝；没有行为脑快照的目标（训练靶/Boss/旧追击敌人）可受击', () => {
    expect(enemyHitDecision({ alive: false, behavior: { hittable: true, action: 'recover' } })).toEqual({
      accepted: false,
      reason: 'dead',
      action: 'recover',
    });
    expect(enemyHitDecision({ alive: true })).toEqual({ accepted: true, reason: null, action: null });
    expect(enemyHitDecision({ alive: true, behavior: null })).toEqual({ accepted: true, reason: null, action: null });
  });
});
