import formsData from '../../data/gameplay/forms.json';
import { PEACH_FORM_CONFIG } from './demoConfig';

/**
 * I25（检查点 4a，设计 1.1 §7）：吃黄桃后的形态。状态持续到本局结束（重开/退出由 GameScene 新建场景清零），
 * 攻击数值不变（攻击动作使用用户提供的黄桃素材），不回血、不加速、不增伤。forms.json 里旧的 attack_override / stat_overrides 一律不执行，
 * 只在 ignoredOverrides 里如实列出，避免数据迁移后旧 Excel 口径悄悄生效。
 */

export interface FormDefinitionLike {
  readonly id: string;
  readonly name?: string;
  readonly source_item_id?: string;
  readonly attack_override?: unknown;
  readonly stat_overrides?: Readonly<Record<string, unknown>> | null;
}

export interface ResolvedForm {
  readonly formId: string;
  readonly name: string;
  readonly sourceItemId: string;
  readonly persistsUntilRunEnd: true;
  readonly attackOverride: null;
  readonly healHp: 0;
  readonly speedMultiplier: 1;
  readonly damageMultiplier: 1;
  /** M2：自身投出的道具/环境效果（火区、油火、爆炸、蒸汽、冻结、斥力）不伤自己、不上状态；敌人伤害照常。 */
  readonly selfImmune: boolean;
  /** M2：每次道具/环境击杀或组合击杀（M1 判定倍率 >1）回这么多 HP，不超过最大生命。 */
  readonly healOnItemKill: number;
  /** 数据里存在但按设计 1.1 不执行的覆盖字段。 */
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
    persistsUntilRunEnd: true,
    attackOverride: null,
    healHp: 0,
    speedMultiplier: 1,
    damageMultiplier: 1,
    selfImmune: PEACH_FORM_CONFIG.selfImmune,
    healOnItemKill: PEACH_FORM_CONFIG.healOnItemKill,
    ignoredOverrides: ignored,
  };
}

const FORM_ENTRIES = (formsData as unknown as { entries: FormDefinitionLike[] }).entries;

export const PEACH_FORM: ResolvedForm = resolvePeachForm(
  FORM_ENTRIES.find((entry) => entry.id === PEACH_FORM_CONFIG.formId),
);
