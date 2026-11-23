import rulesRaw from '../../data/interaction/rules.json';
import type { RuleDef, RuleEvent, RuleFile, RuleSelector } from '../../types/interaction';
import { matchesSelector, type InteractionEntity } from './selector';

const RULES = (rulesRaw as unknown as RuleFile).entries;

/** 只有非 tbd 的条目参与运行时；当前仅 R25 保持 tbd。 */
export const EXECUTABLE_RULES: readonly RuleDef[] = RULES.filter((rule) =>
  rule.effects.some((effect) => effect.type !== 'tbd'),
);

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