import { describe, expect, it } from 'vitest';
import {
  ContactAttackGate,
  ENEMY_PLACEHOLDERS,
  ENEMY_ROSTER_IDS,
  chaseVelocityFor,
  placeholderFor,
} from '../src/systems/combat/enemyRoster';
import { Damageable, PlayerHealth } from '../src/systems/combat/health';

describe('D22 敌人工程占位', () => {
  it('三个敌人配置齐全且 ID 唯一', () => {
    expect(ENEMY_PLACEHOLDERS.map((config) => config.id)).toEqual([...ENEMY_ROSTER_IDS]);
    for (const config of ENEMY_PLACEHOLDERS) {
      expect(placeholderFor(config.id)).toBe(config);
      expect(config.maxHp).toBeGreaterThan(0);
      expect(config.speed).toBeGreaterThan(0);
      expect(config.touchDamage).toBeGreaterThan(0);
      expect(config.aggroRangePx).toBeGreaterThan(0);
      expect(config.attackIntervalMs).toBeGreaterThan(0);
      expect(config.spawnTile.x).toBeGreaterThan(0);
      expect(config.spawnTile.y).toBeGreaterThan(0);
    }
  });

  it.each(ENEMY_PLACEHOLDERS)('$id 可受伤、死亡并重置', (config) => {
    const enemy = new Damageable(config.maxHp);
    const half = Math.floor(config.maxHp / 2);
    expect(enemy.applyDamage(half)).toEqual({
      hp: config.maxHp - half,
      appliedDamage: half,
      died: false,
    });
    expect(enemy.applyDamage(config.maxHp)).toMatchObject({ hp: 0, died: true });
    expect(enemy.applyDamage(config.touchDamage).appliedDamage).toBe(0);
    enemy.reset();
    expect(enemy.hp).toBe(config.maxHp);
    expect(enemy.alive).toBe(true);
  });

  it('进入索敌范围才按归一化方向追击', () => {
    const velocity = chaseVelocityFor({ x: 0, y: 0 }, { x: 30, y: 40 }, 40, 100);
    expect(velocity).not.toBeNull();
    expect(Math.hypot(velocity?.x ?? 0, velocity?.y ?? 0)).toBeCloseTo(40);
    expect(velocity?.x).toBeCloseTo(24);
    expect(velocity?.y).toBeCloseTo(32);
    expect(chaseVelocityFor({ x: 0, y: 0 }, { x: 30, y: 40 }, 40, 49)).toBeNull();
    expect(chaseVelocityFor({ x: 10, y: 10 }, { x: 10, y: 10 }, 40, 100)).toBeNull();
  });

  it('接触攻击按敌人分别计时，重置后立即可用', () => {
    const gate = new ContactAttackGate();
    expect(gate.tryStart('glow_beetle', 0, 800)).toBe(true);
    expect(gate.tryStart('glow_beetle', 799, 800)).toBe(false);
    expect(gate.tryStart('glow_beetle', 800, 800)).toBe(true);
    expect(gate.tryStart('green_slime', 0, 800)).toBe(true);
    expect(gate.lastAttemptAtFor('burrowing_worm')).toBeNull();
    gate.reset();
    expect(gate.tryStart('glow_beetle', 1, 800)).toBe(true);
    expect(gate.tryStart('glow_beetle', Number.NaN, 800)).toBe(false);
  });

  it('不同敌人连续接触仍受玩家无敌帧限制', () => {
    const gate = new ContactAttackGate();
    const health = new PlayerHealth(100);
    const attack = (id: (typeof ENEMY_ROSTER_IDS)[number], nowMs: number) => {
      const config = placeholderFor(id);
      if (!gate.tryStart(id, nowMs, config.attackIntervalMs)) return null;
      return health.tryDamage(config.touchDamage, nowMs);
    };

    expect(attack('glow_beetle', 0)).toMatchObject({
      hp: 90,
      appliedDamage: 10,
      blocked: false,
    });
    expect(attack('green_slime', 100)).toMatchObject({
      hp: 90,
      appliedDamage: 0,
      blocked: true,
    });
    expect(attack('burrowing_worm', 300)).toMatchObject({
      hp: 90,
      appliedDamage: 0,
      blocked: true,
    });
    expect(attack('green_slime', 900)).toMatchObject({
      hp: 80,
      appliedDamage: 10,
      blocked: false,
    });
  });

  it('重置后各敌人 HP 与接触计时全部复位', () => {
    const gate = new ContactAttackGate();
    for (const config of ENEMY_PLACEHOLDERS) {
      const enemy = new Damageable(config.maxHp);
      enemy.applyDamage(config.maxHp);
      expect(enemy.alive).toBe(false);
      expect(gate.tryStart(config.id, 0, config.attackIntervalMs)).toBe(true);
      enemy.reset();
      expect(enemy.hp).toBe(config.maxHp);
      expect(enemy.alive).toBe(true);
    }
    gate.reset();
    for (const config of ENEMY_PLACEHOLDERS) {
      expect(gate.lastAttemptAtFor(config.id)).toBeNull();
    }
  });
});