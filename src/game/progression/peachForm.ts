import formsData from '../../data/gameplay/forms.json';
import { PEACH_FORM_CONFIG } from './demoConfig';

/**
 * 黄桃形态（2026-11-29 用户改定，覆盖设计 1.1 §7 的「持续到本局结束、攻击不变」）：
 * 食用后 15 秒内无敌、播放专属音乐、左键只发射向外扩张的环形冲击；到期恢复普通形态与普通攻击。
 * 不回血、不加速、不增伤；forms.json 里旧的 attack_override / stat_overrides 一律不执行，
 * 只在 ignoredOverrides 里如实列出，避免数据迁移后旧 Excel 口径悄悄生效。
 */

export interface FormDefinitionLike {
  readonly id: string;
  readonly name?: string;
  readonly source_item_id?: string;
  readonly attack_override?: unknown;
  readonly stat_overrides?: Readonly<Record<string, unknown>> | null;
}

export interface PeachRingAttackConfig {
  readonly damage: number;
  readonly cooldownMs: number;
  readonly expandSpeedPxPerSec: number;
  readonly maxRadiusPx: number;
  readonly bandPx: number;
  readonly fadeMs: number;
}

export interface ResolvedForm {
  readonly formId: string;
  readonly name: string;
  readonly sourceItemId: string;
  /** 用户 2026-11-29 改定：形态持续 15s，不再是整局。 */
  readonly durationMs: number;
  readonly invulnerable: boolean;
  readonly musicAssetId: string;
  readonly ringAttack: PeachRingAttackConfig;
  readonly attackOverride: null;
  readonly healHp: 0;
  readonly speedMultiplier: 1;
  readonly damageMultiplier: 1;
  /** M2：自身投出的道具/环境效果（火区、油火、爆炸、蒸汽、冻结、斥力）不伤自己、不上状态；敌人伤害照常。 */
  readonly selfImmune: boolean;
  /** M2：每次道具/环境击杀或组合击杀（M1 判定倍率 >1）回这么多 HP，不超过最大生命。 */
  readonly healOnItemKill: number;
  /** 数据里存在但按当前形态规则不执行的覆盖字段。 */
  readonly ignoredOverrides: readonly string[];
}

export function resolvePeachForm(definition: FormDefinitionLike | undefined): ResolvedForm {
  const ignored: string[] = [];
  if (definition?.attack_override !== null && definition?.attack_override !== undefined) ignored.push('attack_override');
  for (const key of Object.keys(definition?.stat_overrides ?? {})) ignored.push(`stat_overrides.${key}`);
  return {
    formId: definition?.id ?? PEACH_FORM_CONFIG.formId,
    name: definition?.name && definition.name.trim() !== '' ? definition.name : PEACH_FORM_CONFIG.fallbackName,
    sourceItemId: definition?.source_item_id ?? PEACH_FORM_CONFIG.sourceItemId,
    durationMs: PEACH_FORM_CONFIG.durationMs,
    invulnerable: PEACH_FORM_CONFIG.invulnerable,
    musicAssetId: PEACH_FORM_CONFIG.musicAssetId,
    ringAttack: PEACH_FORM_CONFIG.ringAttack,
    attackOverride: null,
    healHp: 0,
    speedMultiplier: 1,
    damageMultiplier: 1,
    selfImmune: PEACH_FORM_CONFIG.selfImmune,
    healOnItemKill: PEACH_FORM_CONFIG.healOnItemKill,
    ignoredOverrides: ignored,
  };
}

/** 形态是否仍在有效期内（worldNow 口径；暂停不推进、慢动作按 35% 推进）。 */
export function peachFormActive(untilMs: number, nowMs: number): boolean {
  return Number.isFinite(untilMs) && nowMs < untilMs;
}

/** 环形冲击在 ageMs 时的半径：线性外扩并在 maxRadiusPx 截断。 */
export function peachRingRadiusPx(
  ageMs: number,
  speedPxPerSec: number,
  maxRadiusPx: number,
): number {
  if (!Number.isFinite(ageMs) || ageMs <= 0) return 0;
  const speed = Number.isFinite(speedPxPerSec) ? Math.max(0, speedPxPerSec) : 0;
  const maxRadius = Number.isFinite(maxRadiusPx) ? Math.max(0, maxRadiusPx) : 0;
  return Math.min(maxRadius, (ageMs / 1000) * speed);
}

/** 目标脚点距离是否落在本帧环带（上一帧半径 − band 到本帧半径 + band）。 */
export function peachRingTouches(
  distancePx: number,
  previousRadiusPx: number,
  radiusPx: number,
  bandPx: number,
): boolean {
  if (!Number.isFinite(distancePx)) return false;
  const band = Number.isFinite(bandPx) ? Math.max(0, bandPx) : 0;
  return distancePx >= previousRadiusPx - band && distancePx <= radiusPx + band;
}

const FORM_ENTRIES = (formsData as unknown as { entries: FormDefinitionLike[] }).entries;

export const PEACH_FORM: ResolvedForm = resolvePeachForm(
  FORM_ENTRIES.find((entry) => entry.id === PEACH_FORM_CONFIG.formId),
);
