import { describe, expect, it } from 'vitest';
import {
  bossHitCoverage,
  bossHitOpensAtMs,
  lockBossAttackShape,
  pointInBossShape,
} from '../src/systems/combat/bossAttackShapes';
import { BOSS_ATTACK_CONFIG, FIRE_HAZARD_CONFIG } from '../src/systems/combat/combatConfig';
import { FireHazardGate } from '../src/systems/combat/environmentHazard';
import { bossCombatConfigFromDefinition } from '../src/systems/combat/bossBrain';
import bossData from '../src/data/gameplay/bosses.json';
import type { BossFile } from '../src/types/gameplay';

const BOSS = { x: 0, y: 0 };
const definition = (bossData as BossFile).entries[0]!;
const CONFIG = bossCombatConfigFromDefinition(definition);

function timing(attack: 'slam' | 'sweep' | 'spikes', multiplier = 1) {
  return {
    windupMs: CONFIG.attacks[attack].windup_ms * multiplier,
    activeMs: CONFIG.attacks[attack].active_ms * multiplier,
  };
}

function polar(deg: number, length: number) {
  return { x: Math.cos((deg * Math.PI) / 180) * length, y: Math.sin((deg * Math.PI) / 180) * length };
}

describe('I27 Boss 三招形状：预警与判定同形同位置', () => {
  it('重拳是以 Boss 脚点为圆心的实心圆（不再用 y-12 偏移的绘制圆心）', () => {
    const shape = lockBossAttackShape('slam', BOSS, { x: 50, y: 0 }, 96);
    expect(shape).toMatchObject({ kind: 'disc', center: { x: 0, y: 0 }, radius: 96 });
    expect(pointInBossShape(shape, { x: 0, y: 95 })).toBe(true);
    expect(pointInBossShape(shape, { x: 0, y: -95 })).toBe(true);
    expect(pointInBossShape(shape, { x: 97, y: 0 })).toBe(false);
  });

  it('横扫是朝 Boss→玩家锁定的扇形，背后与侧后不命中——不是换名字的同心圆', () => {
    const shape = lockBossAttackShape('sweep', BOSS, { x: 100, y: 0 }, 116);
    expect(shape.kind).toBe('sector');
    expect(pointInBossShape(shape, { x: 100, y: 0 })).toBe(true);
    expect(pointInBossShape(shape, { x: -100, y: 0 })).toBe(false);
    expect(pointInBossShape(shape, polar(70, 80))).toBe(true);
    expect(pointInBossShape(shape, polar(-70, 80))).toBe(true);
    expect(pointInBossShape(shape, polar(80, 80))).toBe(false);
    expect(pointInBossShape(shape, { x: 117, y: 0 })).toBe(false);
  });

  it('横扫在生效窗口内从起始边扫到终止边，只有已扫过的部分判定', () => {
    const shape = lockBossAttackShape('sweep', BOSS, { x: 100, y: 0 }, 116);
    const t = timing('sweep');
    const start = polar(-70, 80);
    const end = polar(70, 80);
    expect(bossHitCoverage('sweep', t, t.windupMs - 1)).toBeNull();
    const early = bossHitCoverage('sweep', t, t.windupMs + t.activeMs * 0.1)!;
    expect(pointInBossShape(shape, start, early)).toBe(BOSS_ATTACK_CONFIG.sweepClockwise);
    expect(pointInBossShape(shape, end, early)).toBe(!BOSS_ATTACK_CONFIG.sweepClockwise);
    const late = bossHitCoverage('sweep', t, t.windupMs + t.activeMs)!;
    expect(pointInBossShape(shape, start, late)).toBe(true);
    expect(pointInBossShape(shape, end, late)).toBe(true);
    expect(bossHitCoverage('sweep', t, t.windupMs + t.activeMs + 1)).toBeNull();
  });

  it('朝向跨越 ±180° 时扇形判定仍正确', () => {
    const shape = lockBossAttackShape('sweep', BOSS, { x: -100, y: 1 }, 116);
    expect(pointInBossShape(shape, { x: -100, y: -10 })).toBe(true);
    expect(pointInBossShape(shape, { x: -100, y: 10 })).toBe(true);
    expect(pointInBossShape(shape, { x: 100, y: 0 })).toBe(false);
  });

  it('地刺以预警开始时的玩家脚点为圆心；玩家之后离开半径就躲开', () => {
    const shape = lockBossAttackShape('spikes', BOSS, { x: 150, y: 40 }, 58);
    expect(shape).toMatchObject({ kind: 'disc', center: { x: 150, y: 40 }, radius: 58 });
    expect(pointInBossShape(shape, { x: 150, y: 40 })).toBe(true);
    expect(pointInBossShape(shape, { x: 150 + 59, y: 40 })).toBe(false);
  });

  it('地刺钻出不早于锁定后 spikesMinWarningMs：阶段 2 也能以 120px/s 躲出半径', () => {
    const phase1 = timing('spikes', 1);
    const phase2 = timing('spikes', 0.72);
    expect(bossHitOpensAtMs('spikes', phase1)).toBe(Math.max(phase1.windupMs, BOSS_ATTACK_CONFIG.spikesMinWarningMs));
    const opens2 = bossHitOpensAtMs('spikes', phase2);
    expect(opens2).toBeGreaterThan(phase2.windupMs);
    expect(opens2).toBeLessThan(phase2.windupMs + phase2.activeMs);
    expect((120 * opens2) / 1000).toBeGreaterThan(CONFIG.attacks.spikes.radius_px);
    expect(bossHitCoverage('spikes', phase2, phase2.windupMs + 1)).toBeNull();
    expect(bossHitCoverage('spikes', phase2, opens2)).toBe(1);
    // 生效窗口很短时钻出时刻收在窗口结束前，判定不会凭空消失。
    expect(bossHitOpensAtMs('spikes', { windupMs: 100, activeMs: 50 })).toBe(149);
  });

  it('重拳/横扫在预警阶段不判定，生效窗口开始即判定', () => {
    for (const attack of ['slam', 'sweep'] as const) {
      const t = timing(attack);
      expect(bossHitOpensAtMs(attack, t)).toBe(t.windupMs);
      expect(bossHitCoverage(attack, t, 0)).toBeNull();
      expect(bossHitCoverage(attack, t, t.windupMs)).not.toBeNull();
    }
  });
});

describe('I27 Boss 场环境优势：火区持续火焰伤害', () => {
  const zone = { id: 'fire-1', x: 0, y: 0, radiusPx: 32 };

  it('区内活体按间隔受伤，区外不受伤；多个火区不叠加', () => {
    const gate = new FireHazardGate();
    const actors = [
      { id: 'boss', x: 10, y: 0 },
      { id: 'player', x: 100, y: 0 },
    ];
    const zones = [zone, { ...zone, id: 'fire-2', x: 5 }];
    expect(gate.step(0, zones, actors)).toEqual([{ actorId: 'boss', zoneId: 'fire-1', damage: FIRE_HAZARD_CONFIG.damagePerTick }]);
    expect(gate.step(FIRE_HAZARD_CONFIG.intervalMs - 1, zones, actors)).toEqual([]);
    expect(gate.step(FIRE_HAZARD_CONFIG.intervalMs, zones, actors)).toHaveLength(1);
  });

  it('火区持续 4 秒对站桩 Boss 造成可观的累计伤害（不是只在文字里有优势）', () => {
    const gate = new FireHazardGate();
    let total = 0;
    for (let now = 0; now <= 4_000; now += 16) {
      for (const hit of gate.step(now, [zone], [{ id: 'boss', x: 0, y: 8 }])) total += hit.damage;
    }
    expect(total).toBeGreaterThanOrEqual(FIRE_HAZARD_CONFIG.damagePerTick * 7);
  });

  it('火区中心到脚点有墙遮挡时不伤害；没有火区时不伤害', () => {
    const gate = new FireHazardGate();
    expect(gate.step(0, [zone], [{ id: 'boss', x: 10, y: 0 }], () => false)).toEqual([]);
    expect(gate.step(0, [], [{ id: 'boss', x: 10, y: 0 }])).toEqual([]);
  });
});
