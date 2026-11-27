import rulesRaw from '../../data/interaction/rules.json';
import type {
  DedupMode,
  RuleDef,
  RuleEffect,
  RuleEvent,
  RuleFile,
  RuleLimits,
  RuleSelector,
} from '../../types/interaction';
import { INTERACTION_PLACEHOLDERS } from './calculators';
import { matchesSelector, type InteractionEntity } from './selector';

const RULES = (rulesRaw as unknown as RuleFile).entries;

/**
 * I07：运行时真正执行的 limits 字段。rules.json 出现这里之外的字段（例如 max_spread_tiles）时
 * 加载即报错，而不是只写在 JSON 里假装生效。
 */
export const SUPPORTED_RULE_LIMITS = [
  'max_targets',
  'max_speed',
  'max_damage',
  'max_chain',
  'max_radius_px',
  'interval_ms',
] as const satisfies readonly (keyof RuleLimits)[];

/** I07：运行时执行的去重模式；tbd 只允许出现在不可执行（全 tbd 效果）的规则上。 */
export const SUPPORTED_DEDUP_MODES = [
  'event_target_rule',
  'contact_pair_cooldown',
  'area_target_interval',
] as const satisfies readonly DedupMode[];

/** I07：效果上运行时识别的字段；其余字段一律拒绝。 */
const SUPPORTED_EFFECT_FIELDS = new Set<keyof RuleEffect>([
  'type',
  'calculator_id',
  'state_id',
  'area',
  'duration_ms',
  'exclusive_group',
  'priority',
]);

function isTbdRule(rule: RuleDef): boolean {
  return rule.effects.every((effect) => effect.type === 'tbd');
}

/**
 * I07：校验一条规则只使用运行时能执行的字段。返回错误列表；空列表表示可执行。
 * 不支持的 limits / dedup / effect 字段明确拒绝，避免「JSON 有上限、运行时不管」。
 */
export function ruleExecutionErrors(rule: RuleDef): string[] {
  const errors: string[] = [];
  if (isTbdRule(rule)) return errors;
  const supportedLimits = new Set<string>(SUPPORTED_RULE_LIMITS);
  for (const [key, value] of Object.entries(rule.limits ?? {})) {
    if (!supportedLimits.has(key)) {
      errors.push(`${rule.id}: 运行时不支持 limits.${key}`);
      continue;
    }
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      errors.push(`${rule.id}: limits.${key} 必须是非负有限数`);
    }
  }
  if (!(SUPPORTED_DEDUP_MODES as readonly string[]).includes(rule.dedup)) {
    errors.push(`${rule.id}: 运行时不支持 dedup=${rule.dedup}`);
  }
  if (rule.dedup === 'area_target_interval' && rule.limits?.interval_ms === undefined) {
    errors.push(`${rule.id}: area_target_interval 必须给出 limits.interval_ms`);
  }
  rule.effects.forEach((effect, index) => {
    for (const key of Object.keys(effect)) {
      if (!SUPPORTED_EFFECT_FIELDS.has(key as keyof RuleEffect)) {
        errors.push(`${rule.id}: effects[${index}] 运行时不支持字段 ${key}`);
      }
    }
    if (effect.type === 'tbd') {
      errors.push(`${rule.id}: 可执行规则中混入 tbd 效果`);
    }
    if (effect.priority !== undefined && !Number.isFinite(effect.priority)) {
      errors.push(`${rule.id}: effects[${index}].priority 必须是有限数`);
    }
  });
  return errors;
}

/** 只有非 tbd 的条目参与运行时；当前仅 R25 保持 tbd。 */
export const EXECUTABLE_RULES: readonly RuleDef[] = RULES.filter((rule) =>
  rule.effects.some((effect) => effect.type !== 'tbd'),
);

{
  const errors = EXECUTABLE_RULES.flatMap((rule) => ruleExecutionErrors(rule));
  if (errors.length > 0) {
    throw new Error(`rules.json 含运行时不能执行的字段：\n${errors.join('\n')}`);
  }
}

const REQUIRED_DESIGN_RULES = ['R01', 'R02', 'R19', 'R20'] as const;
for (const designId of REQUIRED_DESIGN_RULES) {
  if (!EXECUTABLE_RULES.some((rule) => rule.design_rule_id === designId)) {
    throw new Error(`rules.json 缺少可执行规则：${designId}`);
  }
}

export function selectorIsEmpty(selector: RuleSelector): boolean {
  return Object.values(selector).every(
    (value) => value === undefined || (Array.isArray(value) && value.length === 0),
  );
}

/**
 * 运行时规则只从 rules.json 选择；target 缺省时只接受无条件 target 的规则。
 * 结果按 id 稳定排序，避免同一事件内的结算顺序随 JSON 顺序漂移。
 */
export function matchingRules(
  event: RuleEvent,
  source: InteractionEntity,
  target?: InteractionEntity,
): RuleDef[] {
  return EXECUTABLE_RULES.filter((rule) => {
    if (!rule.on.includes(event)) return false;
    if (!matchesSelector(rule.source, source)) return false;
    if (target !== undefined) return matchesSelector(rule.target, target);
    return selectorIsEmpty(rule.target);
  }).sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * I07：规则内效果按 priority（大者先）稳定排序；同一 exclusive_group 只保留优先级最高的一条。
 * 当前 rules.json 未使用这两个字段，结果与原顺序一致。
 */
export function orderedEffects(rule: RuleDef): RuleEffect[] {
  const indexed = rule.effects.map((effect, index) => ({ effect, index }));
  indexed.sort(
    (a, b) => (b.effect.priority ?? 0) - (a.effect.priority ?? 0) || a.index - b.index,
  );
  const seenGroups = new Set<string>();
  const result: RuleEffect[] = [];
  for (const { effect } of indexed) {
    if (effect.exclusive_group) {
      if (seenGroups.has(effect.exclusive_group)) continue;
      seenGroups.add(effect.exclusive_group);
    }
    result.push(effect);
  }
  return result;
}

export function ruleById(id: string): RuleDef {
  const rule = RULES.find((entry) => entry.id === id);
  if (!rule) throw new Error(`未登记的交互规则：${id}`);
  return rule;
}

export function ruleByDesignId(designId: string): RuleDef {
  const rule = RULES.find((entry) => entry.design_rule_id === designId);
  if (!rule) throw new Error(`未登记的规则编号：${designId}`);
  return rule;
}

/** 读取某条规则的上限；未配置返回 undefined。 */
export function ruleLimit(designId: string, key: keyof RuleLimits): number | undefined {
  return ruleByDesignId(designId).limits?.[key];
}

/** I07：把数值钳到规则上限（未配置上限时原样返回）。 */
export function clampToLimit(value: number, limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return value;
  return Math.min(value, limit);
}

/** I07：max_targets —— 按距离由近到远保留前 N 个目标。 */
export function limitTargets<T>(
  items: readonly T[],
  limit: number | undefined,
  distanceOf: (item: T) => number,
): T[] {
  const sorted = [...items].sort((a, b) => distanceOf(a) - distanceOf(b));
  if (limit === undefined || !Number.isFinite(limit)) return sorted;
  return sorted.slice(0, Math.max(0, Math.floor(limit)));
}

export interface RuleAdmission {
  nowMs: number;
  sourceId: string;
  targetId: string;
  /** 同一次事件实例的 ID（如一次破碎、一次爆炸）；event_target_rule 按它去重。 */
  eventId?: string;
}

/**
 * I07：规则去重的统一执行器。
 * - event_target_rule：同一事件实例 × 目标 × 规则只结算一次；
 * - contact_pair_cooldown：同一接触对在冷却内只结算一次（interval_ms 或工程默认值）；
 * - area_target_interval：同一区域源 × 目标按 interval_ms 间隔结算。
 */
export class RuleLimiter {
  private readonly eventKeys = new Set<string>();
  private readonly cooldownUntil = new Map<string, number>();

  admit(rule: RuleDef, admission: RuleAdmission): boolean {
    switch (rule.dedup) {
      case 'event_target_rule': {
        if (!admission.eventId) return true;
        const key = `${rule.id}|${admission.eventId}|${admission.targetId}`;
        if (this.eventKeys.has(key)) return false;
        this.eventKeys.add(key);
        return true;
      }
      case 'contact_pair_cooldown': {
        const pair = [admission.sourceId, admission.targetId].sort().join('|');
        const interval = rule.limits?.interval_ms ?? INTERACTION_PLACEHOLDERS.contactPairCooldownMs;
        return this.tryCooldown(`${rule.id}|pair|${pair}`, admission.nowMs, interval);
      }
      case 'area_target_interval': {
        const interval = rule.limits?.interval_ms ?? 0;
        return this.tryCooldown(
          `${rule.id}|area|${admission.sourceId}|${admission.targetId}`,
          admission.nowMs,
          interval,
        );
      }
      default:
        return false;
    }
  }

  private tryCooldown(key: string, nowMs: number, intervalMs: number): boolean {
    const until = this.cooldownUntil.get(key);
    if (until !== undefined && nowMs < until) return false;
    this.cooldownUntil.set(key, nowMs + Math.max(0, intervalMs));
    return true;
  }

  /** 事件实例结束后可释放其去重键，避免长局内集合无限增长。 */
  releaseEvent(eventId: string): void {
    for (const key of [...this.eventKeys]) {
      if (key.split('|')[1] === eventId) this.eventKeys.delete(key);
    }
  }

  reset(): void {
    this.eventKeys.clear();
    this.cooldownUntil.clear();
  }
}
