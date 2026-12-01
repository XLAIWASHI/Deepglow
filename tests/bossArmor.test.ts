import { describe, expect, it } from 'vitest';
import { BossArmor, type BossArmorConfig } from '../src/systems/combat/bossArmor';

const CONFIG: BossArmorConfig = {
  weaponMultiplier: 0.2,
  armorMax: 40,
  staggerMs: 1200,
  brokenWindowMs: 6000,
};

describe('M5 BossArmor（Boss 第二阶段骨甲）', () => {
  it('阶段 1（未 activate）：全额伤害，不影响耐久', () => {
    const armor = new BossArmor(CONFIG);
    const result = armor.absorbDamage(8, 'melee', 0);
    expect(result.dealt).toBe(8);
    expect(result.justBroke).toBe(false);
    expect(armor.getState()).toBe('none');
  });

  it('activate 后进入 armored，满耐久', () => {
    const armor = new BossArmor(CONFIG);
    armor.activate();
    expect(armor.getState()).toBe('armored');
    expect(armor.snapshot(0).durability).toBe(40);
  });

  it('骨甲存在时 melee/projectile 伤害 ×0.2（8→1.6），不扣耐久', () => {
    const armor = new BossArmor(CONFIG);
    armor.activate();
    const result = armor.absorbDamage(8, 'melee', 0);
    expect(result.dealt).toBeCloseTo(1.6);
    expect(result.justBroke).toBe(false);
    expect(armor.snapshot(0).durability).toBe(40);
    const result2 = armor.absorbDamage(8, 'projectile', 0);
    expect(result2.dealt).toBeCloseTo(1.6);
    expect(armor.snapshot(0).durability).toBe(40);
  });

  it('骨甲存在时 rule/fire 全额扣 HP 并按同样数值扣耐久（炸弹 25）', () => {
    const armor = new BossArmor(CONFIG);
    armor.activate();
    const result = armor.absorbDamage(25, 'rule', 0);
    expect(result.dealt).toBe(25);
    expect(result.justBroke).toBe(false);
    expect(armor.snapshot(0).durability).toBe(15);
  });

  it('耐久归零：破碎进入硬直与全伤窗口', () => {
    const armor = new BossArmor(CONFIG);
    armor.activate();
    armor.absorbDamage(25, 'rule', 1000);
    const result = armor.absorbDamage(20, 'fire', 1500);
    expect(result.dealt).toBe(20);
    expect(result.justBroke).toBe(true);
    expect(armor.getState()).toBe('broken');
    const snap = armor.snapshot(1500);
    expect(snap.durability).toBe(0);
    expect(snap.staggered).toBe(true);
    expect(snap.staggerUntilMs).toBe(1500 + 1200);
    expect(snap.brokenUntilMs).toBe(1500 + 6000);
  });

  it('硬直期结束（1.2s 后）不再 staggered，但窗口内（6s 内）伤害仍全额', () => {
    const armor = new BossArmor(CONFIG);
    armor.activate();
    armor.absorbDamage(40, 'rule', 0);
    expect(armor.isStaggered(1199)).toBe(true);
    expect(armor.isStaggered(1200)).toBe(false);
    // 窗口内（< 6000）武器命中仍全额，因为 state 仍是 broken。
    const hit = armor.absorbDamage(8, 'melee', 3000);
    expect(hit.dealt).toBe(8);
    expect(armor.getState()).toBe('broken');
  });

  it('破甲窗口到期（tick）：骨甲以满耐久重新长出', () => {
    const armor = new BossArmor(CONFIG);
    armor.activate();
    armor.absorbDamage(40, 'rule', 0);
    armor.tick(5999);
    expect(armor.getState()).toBe('broken');
    armor.tick(6000);
    expect(armor.getState()).toBe('armored');
    expect(armor.snapshot(6000).durability).toBe(40);
  });

  it('activate 不会重复生成（已有骨甲时再 activate 不重置耐久）', () => {
    const armor = new BossArmor(CONFIG);
    armor.activate();
    armor.absorbDamage(25, 'rule', 0);
    armor.activate();
    expect(armor.snapshot(0).durability).toBe(15);
  });

  it('reset 清零', () => {
    const armor = new BossArmor(CONFIG);
    armor.activate();
    armor.absorbDamage(40, 'rule', 0);
    armor.reset();
    expect(armor.getState()).toBe('none');
    expect(armor.snapshot(0).durability).toBe(0);
    expect(armor.snapshot(0).staggered).toBe(false);
  });

  it('amount<=0 或非有限数时不结算', () => {
    const armor = new BossArmor(CONFIG);
    armor.activate();
    expect(armor.absorbDamage(0, 'rule', 0).dealt).toBe(0);
    expect(armor.absorbDamage(-5, 'melee', 0).dealt).toBe(0);
    expect(armor.absorbDamage(Number.NaN, 'fire', 0).dealt).toBe(0);
  });
});
