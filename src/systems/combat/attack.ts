export interface Vector2 {
  x: number;
  y: number;
}

/** 近战瞄准夹角为工程占位（D20），不是设计数值。 */
export const MELEE_HALF_ANGLE_DEGREES = 60;

export function normalizeAimVector(dx: number, dy: number): Vector2 | null {
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length === 0) return null;
  return { x: dx / length, y: dy / length };
}

export function distanceBetween(a: Vector2, b: Vector2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** 射程是「超过」才销毁，正好等于射程仍算有效。 */
export function isBeyondRange(origin: Vector2, current: Vector2, rangePx: number): boolean {
  return distanceBetween(origin, current) > rangePx;
}

export function isWithinMeleeArc(
  origin: Vector2,
  aim: Vector2,
  target: Vector2,
  rangePx: number,
  halfAngleDegrees: number,
): boolean {
  const aimDirection = normalizeAimVector(aim.x, aim.y);
  if (!aimDirection) return false;

  const offset = { x: target.x - origin.x, y: target.y - origin.y };
  const distance = Math.hypot(offset.x, offset.y);
  if (distance > rangePx) return false;
  if (distance === 0) return true;

  const targetDirection = normalizeAimVector(offset.x, offset.y);
  if (!targetDirection) return true;

  const minimumDot = Math.cos((halfAngleDegrees * Math.PI) / 180);
  return (
    aimDirection.x * targetDirection.x + aimDirection.y * targetDirection.y >= minimumDot
  );
}

/** 冷却按武器分别计时；切枪不会继承另一把武器的冷却。 */
export class AttackCooldown {
  private readonly lastAttackAt = new Map<string, number>();

  tryStart(weaponId: string, nowMs: number, intervalMs: number): boolean {
    if (!Number.isFinite(nowMs)) return false;
    const last = this.lastAttackAt.get(weaponId);
    if (last !== undefined && nowMs - last < Math.max(0, intervalMs)) return false;
    this.lastAttackAt.set(weaponId, nowMs);
    return true;
  }

  lastAttackAtFor(weaponId: string): number | null {
    return this.lastAttackAt.get(weaponId) ?? null;
  }

  reset(): void {
    this.lastAttackAt.clear();
  }
}

/** 同一个 ID 只能被认领一次，用于投射物命中去重。 */
export class HitOnce {
  private readonly claimed = new Set<string>();

  claim(id: string): boolean {
    if (this.claimed.has(id)) return false;
    this.claimed.add(id);
    return true;
  }

  release(id: string): void {
    this.claimed.delete(id);
  }

  reset(): void {
    this.claimed.clear();
  }
}

export interface TrainingTargetDamage {
  hp: number;
  died: boolean;
}

export class TrainingTargetState {
  private hpValue: number;

  constructor(readonly maxHp: number) {
    if (!Number.isInteger(maxHp) || maxHp <= 0) {
      throw new Error('训练靶最大 HP 必须为正整数');
    }
    this.hpValue = maxHp;
  }

  get hp(): number {
    return this.hpValue;
  }

  get alive(): boolean {
    return this.hpValue > 0;
  }

  applyDamage(amount: number): TrainingTargetDamage {
    if (!Number.isFinite(amount) || amount <= 0 || !this.alive) {
      return { hp: this.hpValue, died: false };
    }
    this.hpValue = Math.max(0, this.hpValue - amount);
    return { hp: this.hpValue, died: this.hpValue === 0 };
  }

  reset(): void {
    this.hpValue = this.maxHp;
  }
}
