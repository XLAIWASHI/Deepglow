import type { Resistance } from '../../types/gameplay';
import { INTERACTION_PLACEHOLDERS } from '../interaction/calculators';
import type { TimedActorStatus } from './actorStatus';

/**
 * I05：伤害抗性与状态抗性分开生效（设计 §6「状态抗性区分伤害倍率、状态时长、强度和免疫」）。
 * - 伤害抗性只乘在对应伤害类别上（蒸汽伤害、碰撞冲击、爆炸、火焰）；
 * - 状态抗性只改状态时长/免疫，冻结抗性足够高时改为同等削减后的短减速；
 * - scalded 只是蒸汽反馈，不再用缩短 scalded 时长冒充「减了蒸汽伤害」。
 */
export const DAMAGE_KINDS = ['steam', 'impact', 'explosion', 'fire', 'weapon', 'generic'] as const;
export type DamageKind = (typeof DAMAGE_KINDS)[number];

/** 数据 resistance 字段与伤害类别的对应；weapon/generic 不受元素抗性影响。 */
const DAMAGE_RESISTANCE_KEY: Readonly<Partial<Record<DamageKind, keyof Resistance>>> = {
  steam: 'steam',
  impact: 'impact',
  explosion: 'explosion',
  fire: 'fire',
};

/** 数据 resistance 字段与状态的对应；slowed/scalded 没有独立抗性字段，保持原时长。 */
const STATUS_RESISTANCE_KEY: Readonly<Partial<Record<TimedActorStatus, keyof Resistance>>> = {
  frozen: 'freeze',
};

/**
 * 工程值（I05，待用户确认具体数值）：按标签补默认抗性。数据 resistance 显式给出的字段优先。
 * 当前 gameplay/*.json 的 resistance 全为空；Boss 默认高抗冻，使冰瓶对 Boss 转为短减速。
 */
export const RESISTANCE_TAG_DEFAULTS: Readonly<Record<string, Resistance>> = {
  boss: { freeze: 0.8 },
};

export interface ResistanceProfile {
  /** 伤害类别 → 减免比例 0..1。 */
  damage: Partial<Record<DamageKind, number>>;
  /** 状态 → 时长减免比例 0..1（1 即免疫）。 */
  status: Partial<Record<TimedActorStatus, number>>;
}

function unit(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  return Math.max(0, Math.min(1, value));
}

export function resistanceProfile(
  data: Resistance | undefined,
  tags: readonly string[] = [],
): ResistanceProfile {
  const merged: Resistance = {};
  for (const tag of tags) Object.assign(merged, RESISTANCE_TAG_DEFAULTS[tag] ?? {});
  Object.assign(merged, data ?? {});
  const profile: ResistanceProfile = { damage: {}, status: {} };
  for (const [kind, key] of Object.entries(DAMAGE_RESISTANCE_KEY) as [DamageKind, keyof Resistance][]) {
    const value = unit(merged[key]);
    if (value !== undefined) profile.damage[kind] = value;
  }
  for (const [status, key] of Object.entries(STATUS_RESISTANCE_KEY) as [TimedActorStatus, keyof Resistance][]) {
    const value = unit(merged[key]);
    if (value !== undefined) profile.status[status] = value;
  }
  return profile;
}

/** 按伤害类别分别乘抗性后求和；没有分类明细时按 generic 处理。 */
export function resistedDamage(
  damageByKind: Readonly<Partial<Record<DamageKind, number>>>,
  profile: ResistanceProfile,
): number {
  let total = 0;
  for (const [kind, amount] of Object.entries(damageByKind) as [DamageKind, number][]) {
    if (!Number.isFinite(amount) || amount <= 0) continue;
    total += amount * (1 - (profile.damage[kind] ?? 0));
  }
  return total;
}

export interface StatusApplication {
  status: TimedActorStatus;
  durationMs: number;
}

/**
 * 状态抗性：返回实际施加的状态与时长；免疫返回 null。
 * 冻结抗性 ≥ freezeToSlowResistance 时改为短减速（时长同样按抗性削减）。
 */
export function resolveStatusApplication(
  status: TimedActorStatus,
  baseDurationMs: number,
  profile: ResistanceProfile,
): StatusApplication | null {
  if (!Number.isFinite(baseDurationMs) || baseDurationMs <= 0) return null;
  const resistance = profile.status[status] ?? 0;
  if (resistance >= 1) return null;
  const durationMs = baseDurationMs * (1 - resistance);
  if (status === 'frozen' && resistance >= INTERACTION_PLACEHOLDERS.freezeToSlowResistance) {
    return { status: 'slowed', durationMs };
  }
  return { status, durationMs };
}
