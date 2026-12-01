import type { ConfigFile, DesignProvenance } from './common';

export const ATTRIBUTE_TYPES = ['number', 'boolean', 'vec2', 'string', 'map'] as const;
export type AttributeType = (typeof ATTRIBUTE_TYPES)[number];

export type AttributeGroup =
  | 'physical'
  | 'elemental'
  | 'coating'
  | 'structural'
  | 'motion'
  | 'source'
  | 'derived';

export interface AttributeDef extends DesignProvenance {
  id: string;
  type: AttributeType;
  unit: string;
  group: AttributeGroup;
  min?: number;
  max?: number;
  min_exclusive?: number;
  max_exclusive?: number;
  default?: number | boolean | string;
  /** true 表示参与该计算的对象必须显式提供此属性。 */
  required_on?: 'physical' | 'elemental' | 'always';
}

export type AttributeFile = ConfigFile<AttributeDef>;

/**
 * 九值通道枚举来自 xlsx 状态表；movement_modifier / payload / feedback
 * 是相对 交互系统设计.md 六通道清单的扩展，登记在 实现差异清单.md。
 */
export const STATE_CHANNELS = [
  'thermal',
  'movement_modifier',
  'coating',
  'payload',
  'motion',
  'lifecycle',
  'device',
  'form',
  'feedback',
] as const;

export type StateChannel = (typeof STATE_CHANNELS)[number];

export interface StateDef extends DesignProvenance {
  id: string;
  channel: StateChannel;
  enter_condition: string;
  effect: string;
  exit_condition: string;
  coexistence: string;
  duration_ms?: number;
  tick_interval_ms?: number;
}

export type StateFile = ConfigFile<StateDef>;

export const RULE_EVENTS = [
  'use',
  'projectile_hit',
  'melee_hit',
  'collision',
  'force_applied',
  'entered_area',
  'area_tick',
  'element_tick',
  'state_changed',
  'landed',
  'timer_expired',
  'range_end',
  'contact_tick',
  'near_center',
  'payload_release',
  'tether_tick',
  'load',
  'fire',
  'enemy_death',
  'consume',
] as const;

export type RuleEvent = (typeof RULE_EVENTS)[number];

export const SELECTOR_OPS = ['eq', 'gt', 'gte', 'lt', 'lte'] as const;
export type SelectorOp = (typeof SELECTOR_OPS)[number];

export interface AttributeCondition {
  path: string;
  op: SelectorOp;
  value: number | boolean;
}

export interface StateCondition {
  channel: StateChannel;
  is: string;
}

export interface RuleSelector {
  all_tags?: string[];
  any_tags?: string[];
  none_tags?: string[];
  all_capabilities?: string[];
  states?: StateCondition[];
  /** 状态 ID 黑名单；用于“未处于 burning/frozen”等条件（D24）。 */
  not_states?: string[];
  attributes?: AttributeCondition[];
}

export const EFFECT_TYPES = [
  'damage',
  'apply_status',
  'change_state',
  'change_attribute',
  'apply_impulse',
  'spawn_area',
  'activate',
  'destroy',
  'launch',
  'extinguish',
  'consume_water_and_heat',
  'release_payload',
  'tbd',
] as const;
export type EffectType = (typeof EFFECT_TYPES)[number];

export interface RuleEffect {
  type: EffectType;
  calculator_id?: string;
  state_id?: string;
  area?: string;
  duration_ms?: number;
  exclusive_group?: string;
  priority?: number;
}

export const DEDUP_MODES = [
  'event_target_rule',
  'contact_pair_cooldown',
  'area_target_interval',
  'tbd',
] as const;
export type DedupMode = (typeof DEDUP_MODES)[number];

export interface RuleLimits {
  max_targets?: number;
  max_speed?: number;
  max_damage?: number;
  max_chain?: number;
  max_radius_px?: number;
  max_spread_tiles?: number;
  interval_ms?: number;
}

export interface RuleDef extends DesignProvenance {
  id: string;
  /** xlsx 展示编号 R01–R29，稳定不变。 */
  design_rule_id: string;
  name: string;
  /** xlsx 事件列原文，逐字保留；on 是归一化后的事件集合。 */
  design_events: string;
  /** xlsx 来源能力或属性列原文。 */
  design_source: string;
  /** xlsx 目标筛选列原文。 */
  design_target: string;
  /** xlsx 条件列原文，逐字保留，永不解析为可执行表达式。 */
  design_conditions: string;
  /** xlsx 结算结果列原文。 */
  design_result: string;
  /** xlsx 边界与去重列原文。 */
  design_dedup: string;
  on: RuleEvent[];
  source: RuleSelector;
  target: RuleSelector;
  effects: RuleEffect[];
  limits: RuleLimits;
  dedup: DedupMode;
}

export type RuleFile = ConfigFile<RuleDef>;

export interface GlobalsDef extends DesignProvenance {
  id: string;
  value: number;
  unit: string;
}

export type GlobalsFile = ConfigFile<GlobalsDef>;
