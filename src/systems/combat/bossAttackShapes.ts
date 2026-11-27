import { BOSS_ATTACK_CONFIG } from './combatConfig';
import type { BossAttack } from './bossBrain';

export interface ShapePoint {
  x: number;
  y: number;
}

/**
 * I27 / 设计 1.1 §7：Boss 三招的判定形状。预警绘制与真实判定共用同一个形状对象（同形同位置），
 * 坐标一律是逻辑脚点（地面中心），不再用旧绘制的 y-12 偏移。
 */
export type BossAttackShape =
  | { readonly kind: 'disc'; readonly attack: 'slam' | 'spikes'; readonly center: ShapePoint; readonly radius: number }
  | {
      readonly kind: 'sector';
      readonly attack: 'sweep';
      readonly center: ShapePoint;
      readonly radius: number;
      /** 朝向（弧度，屏幕坐标：x 右、y 下）。 */
      readonly facing: number;
      readonly halfAngle: number;
      /** 起始边角度；骨臂从起始边扫向终止边。 */
      readonly startAngle: number;
      /** +1 顺时针（角度递增）/ -1 逆时针。 */
      readonly sweepSign: 1 | -1;
    };

export interface BossAttackTiming {
  /** 预警时长（已乘阶段时间倍率）。 */
  readonly windupMs: number;
  /** 生效时长（已乘阶段时间倍率）。 */
  readonly activeMs: number;
}

/** 预警开始时按招式锁定形状：slam 以 Boss 脚点为圆心；sweep 朝向 Boss→玩家；spikes 以玩家脚点为圆心。 */
export function lockBossAttackShape(
  attack: BossAttack,
  bossFoot: ShapePoint,
  playerFoot: ShapePoint,
  radiusPx: number,
): BossAttackShape {
  const radius = Number.isFinite(radiusPx) ? Math.max(0, radiusPx) : 0;
  if (attack === 'slam') return { kind: 'disc', attack, center: { ...bossFoot }, radius };
  if (attack === 'spikes') return { kind: 'disc', attack, center: { ...playerFoot }, radius };
  const dx = playerFoot.x - bossFoot.x;
  const dy = playerFoot.y - bossFoot.y;
  const facing = dx === 0 && dy === 0 ? Math.PI / 2 : Math.atan2(dy, dx);
  const halfAngle = (BOSS_ATTACK_CONFIG.sweepHalfAngleDeg * Math.PI) / 180;
  const sweepSign: 1 | -1 = BOSS_ATTACK_CONFIG.sweepClockwise ? 1 : -1;
  return {
    kind: 'sector',
    attack: 'sweep',
    center: { ...bossFoot },
    radius,
    facing,
    halfAngle,
    startAngle: facing - sweepSign * halfAngle,
    sweepSign,
  };
}

/** 把角度差规整到 (-π, π]。 */
export function normalizeAngle(angle: number): number {
  let value = angle % (Math.PI * 2);
  if (value <= -Math.PI) value += Math.PI * 2;
  if (value > Math.PI) value -= Math.PI * 2;
  return value;
}

/**
 * 地刺从锁定到钻出的时刻（相对预警开始）：至少 spikesMinWarningMs，但不晚于生效窗口结束前一刻。
 * 其余两招在生效窗口开始即判定。
 */
export function bossHitOpensAtMs(attack: BossAttack, timing: BossAttackTiming): number {
  if (attack !== 'spikes') return timing.windupMs;
  const latest = timing.windupMs + Math.max(0, timing.activeMs - 1);
  return Math.min(latest, Math.max(timing.windupMs, BOSS_ATTACK_CONFIG.spikesMinWarningMs));
}

/**
 * 招式在「预警开始后 sinceWindupMs」时刻的判定区覆盖比例：
 * - null：判定未开（预警中，或地刺尚未钻出），也表示超出生效窗口；
 * - 对 sweep 为骨臂已扫过的比例 0..1（扇形判定只覆盖已扫过部分）；对 disc 恒为 1。
 */
export function bossHitCoverage(attack: BossAttack, timing: BossAttackTiming, sinceWindupMs: number): number | null {
  if (!Number.isFinite(sinceWindupMs)) return null;
  const opensAt = bossHitOpensAtMs(attack, timing);
  const closesAt = timing.windupMs + timing.activeMs;
  if (sinceWindupMs < opensAt || sinceWindupMs > closesAt) return null;
  if (attack !== 'sweep') return 1;
  if (timing.activeMs <= 0) return 1;
  return Math.max(0, Math.min(1, (sinceWindupMs - timing.windupMs) / timing.activeMs));
}

/** 脚点是否在形状内；sector 只算已扫过的部分（coverage 0..1）。 */
export function pointInBossShape(shape: BossAttackShape, point: ShapePoint, coverage = 1): boolean {
  const dx = point.x - shape.center.x;
  const dy = point.y - shape.center.y;
  const distance = Math.hypot(dx, dy);
  if (!Number.isFinite(distance) || distance > shape.radius) return false;
  if (shape.kind === 'disc') return true;
  if (distance === 0) return true;
  const swept = Math.max(0, Math.min(1, coverage)) * shape.halfAngle * 2;
  // 从起始边沿扫动方向量到该点的角度，落在 [0, swept] 即已被扫到。
  const fromStart = normalizeAngle((Math.atan2(dy, dx) - shape.startAngle) * shape.sweepSign);
  const offset = fromStart < 0 ? fromStart + Math.PI * 2 : fromStart;
  return offset <= swept + 1e-9;
}

/** 形状的可序列化摘要（registry/验收读数）。 */
export function describeBossShape(shape: BossAttackShape): Record<string, number | string> {
  const base = {
    kind: shape.kind,
    attack: shape.attack,
    x: Math.round(shape.center.x * 10) / 10,
    y: Math.round(shape.center.y * 10) / 10,
    radius: shape.radius,
  };
  if (shape.kind === 'disc') return base;
  return {
    ...base,
    facingDeg: Math.round((shape.facing * 180) / Math.PI),
    halfAngleDeg: Math.round((shape.halfAngle * 180) / Math.PI),
    startDeg: Math.round((shape.startAngle * 180) / Math.PI),
    sweepSign: shape.sweepSign,
  };
}
