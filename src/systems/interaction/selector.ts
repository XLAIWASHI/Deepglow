import type { Capabilities } from '../../types/gameplay';
import type { RuleSelector, StateChannel } from '../../types/interaction';

export type RuntimeAttributeValue = number | boolean | string;

/** 运行时实体快照：规则只按标签/能力/属性/状态选择，不读 itemId 分支。 */
export interface InteractionEntity {
  id: string;
  tags: readonly string[];
  capabilities: Capabilities;
  attributes: Readonly<Record<string, RuntimeAttributeValue>>;
  states: Readonly<Partial<Record<StateChannel, string>>>;
  position: { readonly x: number; readonly y: number };
  payload?: Readonly<Record<string, number | boolean>>;
}

function matchesTags(selector: RuleSelector, entity: InteractionEntity): boolean {
  if (selector.all_tags && !selector.all_tags.every((tag) => entity.tags.includes(tag))) {
    return false;
  }
  if (
    selector.any_tags &&
    selector.any_tags.length > 0 &&
    !selector.any_tags.some((tag) => entity.tags.includes(tag))
  ) {
    return false;
  }
  if (selector.none_tags && selector.none_tags.some((tag) => entity.tags.includes(tag))) {
    return false;
  }
  return true;
}

function matchesCapabilities(selector: RuleSelector, entity: InteractionEntity): boolean {
  if (!selector.all_capabilities) return true;
  return selector.all_capabilities.every(
    (capability) => entity.capabilities[capability as keyof Capabilities] === true,
  );
}

function matchesStates(selector: RuleSelector, entity: InteractionEntity): boolean {
  if (!selector.states) return true;
  return selector.states.every(
    (condition) => entity.states[condition.channel] === condition.is,
  );
}

function matchesNotStates(selector: RuleSelector, entity: InteractionEntity): boolean {
  if (!selector.not_states) return true;
  const active = new Set(Object.values(entity.states));
  return selector.not_states.every((stateId) => !active.has(stateId));
}

function matchesAttributes(selector: RuleSelector, entity: InteractionEntity): boolean {
  if (!selector.attributes) return true;
  return selector.attributes.every((condition) => {
    const actual = entity.attributes[condition.path];
    if (actual === undefined) return false;
    if (typeof actual === 'number' && typeof condition.value === 'number') {
      switch (condition.op) {
        case 'eq':
          return actual === condition.value;
        case 'gt':
          return actual > condition.value;
        case 'gte':
          return actual >= condition.value;
        case 'lt':
          return actual < condition.value;
        case 'lte':
          return actual <= condition.value;
      }
    }
    return condition.op === 'eq' && actual === condition.value;
  });
}

export function matchesSelector(
  selector: RuleSelector | undefined,
  entity: InteractionEntity,
): boolean {
  if (!selector) return true;
  return (
    matchesTags(selector, entity) &&
    matchesCapabilities(selector, entity) &&
    matchesStates(selector, entity) &&
    matchesNotStates(selector, entity) &&
    matchesAttributes(selector, entity)
  );
}