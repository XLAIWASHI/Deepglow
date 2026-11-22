import { describe, expect, it } from 'vitest';
import {
  AttackCooldown,
  HitOnce,
  MELEE_HALF_ANGLE_DEGREES,
  TrainingTargetState,
  isBeyondRange,
  isWithinMeleeArc,
  normalizeAimVector,
} from '../src/systems/combat/attack';

describe('瞄准向量', () => {
  it('把任意方向归一化为单位向量', () => {
    expect(normalizeAimVector(3, 4)).toEqual({ x: 0.6, y: 0.8 });
    expect(normalizeAimVector(-1, 0)).toEqual({ x: -1, y: 0 });
  });

  it('零向量与非法值返回 null', () => {
    expect(normalizeAimVector(0, 0)).toBeNull();
    expect(normalizeAimVector(Number.NaN, 1)).toBeNull();
    expect(normalizeAimVector(Number.POSITIVE_INFINITY, 0)).toBeNull();
  });
});

describe('攻击冷却', () => {
  it('按 interval_ms 门控，冷却中不再次开始', () => {
    const cooldown = new AttackCooldown();
    expect(cooldown.tryStart('pistol', 1_000, 400)).toBe(true);
    expect(cooldown.tryStart('pistol', 1_399, 400)).toBe(false);
    expect(cooldown.tryStart('pistol', 1_400, 400)).toBe(true);
  });

  it('不同武器分别计时', () => {
    const cooldown = new AttackCooldown();
    expect(cooldown.tryStart('pistol', 1_000, 400)).toBe(true);
    expect(cooldown.tryStart('knife', 1_000, 350)).toBe(true);
    expect(cooldown.tryStart('pistol', 1_100, 400)).toBe(false);
    expect(cooldown.tryStart('knife', 1_100, 350)).toBe(false);
  });
});

describe('近战距离与夹角', () => {
  const origin = { x: 0, y: 0 };
  const aimRight = { x: 1, y: 0 };

  it('距离内且朝向目标时命中', () => {
    expect(isWithinMeleeArc(origin, aimRight, { x: 24, y: 0 }, 24, MELEE_HALF_ANGLE_DEGREES)).toBe(true);
    expect(isWithinMeleeArc(origin, aimRight, { x: 10, y: 10 }, 24, MELEE_HALF_ANGLE_DEGREES)).toBe(true);
  });

  it('超出 24px 不命中', () => {
    expect(isWithinMeleeArc(origin, aimRight, { x: 24.01, y: 0 }, 24, MELEE_HALF_ANGLE_DEGREES)).toBe(false);
  });

  it('距离内但背向或超出夹角不命中', () => {
    expect(isWithinMeleeArc(origin, aimRight, { x: -12, y: 0 }, 24, MELEE_HALF_ANGLE_DEGREES)).toBe(false);
    expect(isWithinMeleeArc(origin, aimRight, { x: 0, y: 12 }, 24, MELEE_HALF_ANGLE_DEGREES)).toBe(false);
  });
});

describe('投射物射程与单次命中', () => {
  it('正好等于射程仍有效，超过才超程', () => {
    const origin = { x: 0, y: 0 };
    expect(isBeyondRange(origin, { x: 240, y: 0 }, 240)).toBe(false);
    expect(isBeyondRange(origin, { x: 240.01, y: 0 }, 240)).toBe(true);
  });

  it('同一投射物 ID 只认领一次', () => {
    const hits = new HitOnce();
    expect(hits.claim('bullet-1')).toBe(true);
    expect(hits.claim('bullet-1')).toBe(false);
    expect(hits.claim('bullet-2')).toBe(true);
    hits.release('bullet-1');
    expect(hits.claim('bullet-1')).toBe(true);
  });
});

describe('训练靶 HP', () => {
  it('扣血、击破与重置', () => {
    const target = new TrainingTargetState(20);
    expect(target.hp).toBe(20);
    expect(target.alive).toBe(true);

    expect(target.applyDamage(8)).toEqual({ hp: 12, died: false });
    expect(target.applyDamage(12)).toEqual({ hp: 0, died: true });
    expect(target.alive).toBe(false);
    expect(target.applyDamage(8)).toEqual({ hp: 0, died: false });

    target.reset();
    expect(target.hp).toBe(20);
    expect(target.alive).toBe(true);
  });

  it('拒绝非正整数最大 HP', () => {
    expect(() => new TrainingTargetState(0)).toThrow();
    expect(() => new TrainingTargetState(-1)).toThrow();
  });
});
