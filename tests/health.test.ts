import { describe, expect, it } from 'vitest';
import { RunState } from '../src/game/RunState';
import { PLAYER_DEFINITION } from '../src/game/inventory/defaultInventory';
import {
  Damageable,
  PLAYER_INVULNERABILITY_MS,
  PlayerHealth,
} from '../src/systems/combat/health';

describe('通用伤害与死亡', () => {
  it('敌人 HP 20：扣血、击破、死亡后不再扣血', () => {
    const enemy = new Damageable(20);
    expect(enemy.hp).toBe(20);
    expect(enemy.alive).toBe(true);

    expect(enemy.applyDamage(8)).toEqual({ hp: 12, appliedDamage: 8, died: false });
    expect(enemy.applyDamage(12)).toEqual({ hp: 0, appliedDamage: 12, died: true });
    expect(enemy.alive).toBe(false);
    expect(enemy.applyDamage(8)).toEqual({ hp: 0, appliedDamage: 0, died: false });
  });

  it('伤害超过剩余 HP 时按剩余量结算', () => {
    const enemy = new Damageable(20);
    expect(enemy.applyDamage(30)).toEqual({ hp: 0, appliedDamage: 20, died: true });
  });

  it('拒绝非正数/非法伤害，不改 HP', () => {
    const enemy = new Damageable(20);
    for (const amount of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(enemy.applyDamage(amount)).toEqual({
        hp: 20,
        appliedDamage: 0,
        died: false,
      });
    }
  });

  it('重置回满血', () => {
    const enemy = new Damageable(20);
    enemy.applyDamage(20);
    enemy.reset();
    expect(enemy.hp).toBe(20);
    expect(enemy.alive).toBe(true);
  });

  it('拒绝非正整数最大 HP', () => {
    expect(() => new Damageable(0)).toThrow();
    expect(() => new Damageable(-1)).toThrow();
    expect(() => new Damageable(1.5)).toThrow();
  });
});

describe('玩家生命与无敌帧', () => {
  it('首次受击扣血，800ms 内阻止，边界到点后可再受击', () => {
    const health = new PlayerHealth(100);
    expect(PLAYER_INVULNERABILITY_MS).toBe(800);

    const first = health.tryDamage(10, 1_000);
    expect(first).toEqual({
      hp: 90,
      appliedDamage: 10,
      died: false,
      blocked: false,
      invulnerableUntilMs: 1_800,
    });
    expect(health.isInvulnerable(1_799)).toBe(true);

    expect(health.tryDamage(10, 1_799)).toEqual({
      hp: 90,
      appliedDamage: 0,
      died: false,
      blocked: true,
      invulnerableUntilMs: 1_800,
    });
    expect(health.tryDamage(10, 1_800)).toEqual({
      hp: 80,
      appliedDamage: 10,
      died: false,
      blocked: false,
      invulnerableUntilMs: 2_600,
    });
  });

  it('扣到 0 时死亡，死亡后不再扣血；重置满血并清无敌', () => {
    const health = new PlayerHealth(20);
    expect(health.tryDamage(15, 0).died).toBe(false);
    const lethal = health.tryDamage(5, 800);
    expect(lethal).toEqual({
      hp: 0,
      appliedDamage: 5,
      died: true,
      blocked: false,
      invulnerableUntilMs: 1_600,
    });
    expect(health.alive).toBe(false);
    expect(health.tryDamage(10, 2_000).blocked).toBe(true);
    expect(health.hp).toBe(0);

    health.reset();
    expect(health.hp).toBe(20);
    expect(health.alive).toBe(true);
    expect(health.invulnerableUntil).toBe(0);
    expect(health.tryDamage(10, 2_000).hp).toBe(10);
  });

  it('非法时间/伤害被阻止但不改状态', () => {
    const health = new PlayerHealth(100);
    expect(health.tryDamage(10, Number.NaN).blocked).toBe(true);
    expect(health.hp).toBe(100);
    expect(health.tryDamage(0, 0).blocked).toBe(true);
    expect(health.hp).toBe(100);
    expect(health.isInvulnerable(Number.NaN)).toBe(false);
  });

  it('拒绝非法最大 HP 与无敌帧时长', () => {
    expect(() => new PlayerHealth(0)).toThrow();
    expect(() => new PlayerHealth(100, -1)).toThrow();
    expect(() => new PlayerHealth(100, Number.POSITIVE_INFINITY)).toThrow();
  });
});

describe('回复生命（I15）', () => {
  it('不超过最大生命，非法/非正数与死亡后不生效，不影响无敌帧', () => {
    const health = new PlayerHealth(100);
    expect(health.heal(30)).toEqual({ hp: 100, healed: 0 });
    health.tryDamage(45, 0);
    const invulnerableUntil = health.invulnerableUntil;
    expect(health.heal(30)).toEqual({ hp: 85, healed: 30 });
    expect(health.heal(30)).toEqual({ hp: 100, healed: 15 });
    expect(health.invulnerableUntil).toBe(invulnerableUntil);
    health.tryDamage(10, 10_000);
    expect(health.heal(Number.NaN)).toEqual({ hp: 90, healed: 0 });
    expect(health.heal(-5)).toEqual({ hp: 90, healed: 0 });
    health.tryDamage(1000, 20_000);
    expect(health.alive).toBe(false);
    expect(health.heal(50)).toEqual({ hp: 0, healed: 0 });
  });
});

describe('RunState 重开', () => {
  it('重开后满血、默认库存重建、时间清零、解除隐藏', () => {
    const run = new RunState();
    for (let index = 0; index < 3; index += 1) run.inventory.consumeOne('fire_bottle');
    expect(run.inventory.slots[0]).toBeNull();
    run.inventory.toggleWeapon();
    run.advance(250);
    run.markHidden();
    run.health.tryDamage(10, 0);

    const previousInventory = run.inventory;
    expect(run.elapsedMs).toBe(100);
    expect(run.health.hp).toBe(PLAYER_DEFINITION.stats.hp - 10);

    run.reset();

    expect(run.health.hp).toBe(PLAYER_DEFINITION.stats.hp);
    expect(run.health.alive).toBe(true);
    expect(run.health.invulnerableUntil).toBe(0);
    expect(run.inventory).not.toBe(previousInventory);
    expect(run.inventory.slots).toEqual(['fire_bottle', 'ice_bottle', 'bomb', 'bowling_ball', null, null]);
    expect(run.inventory.currentWeapon).toBe('pistol');
    expect(run.inventory.ownedItems).toEqual([
      { itemId: 'fire_bottle', quantity: 3 },
      { itemId: 'ice_bottle', quantity: 2 },
      { itemId: 'bomb', quantity: 2 },
      { itemId: 'bowling_ball', quantity: 1 },
    ]);
    expect(run.elapsedMs).toBe(0);
    expect(run.isHidden).toBe(false);
  });
});