import { SCHEMA_VERSION } from '../types/common';
import { REMOVED_OBJECT_IDS, REMOVED_REWARD_IDS, SUPPLEMENTARY_ITEM_DEFINITIONS } from './supplementaryItems';
import type { AttributeGroup, AttributeType, RuleDef } from '../types/interaction';
import {
  CATEGORY_BY_ZH,
  SPLIT_STATE_ROWS,
  certaintyFromText,
  mapItemRow,
  mapWeaponRow,
  normalizeRuleEvents,
  normalizeStateChannel,
  runtimeRuleId,
} from './xlsxMap';

export type DesignDump = Record<string, string[][]>;
type Entry = Record<string, unknown>;
type DataFile = { schema_version: number; entries: unknown[] };

export interface AcceptanceRow {
  id: string;
  rule_ids: string[];
  operation: string;
  expected: string;
  status: string;
}

export interface MatrixRow {
  id: string;
  cells: string[];
  rule_ids: string[];
}

export interface RuleDesignSnapshot {
  id: string;
  design_rule_id: string;
  name: string;
  design_events: string;
  design_source: string;
  design_target: string;
  design_conditions: string;
  design_result: string;
  design_dedup: string;
  certainty: string;
  tbd_refs: string[];
}

export interface BuiltDesignData {
  files: Record<string, DataFile>;
  acceptance: AcceptanceRow[];
  matrix: MatrixRow[];
}

interface Sheet {
  header: string[];
  rows: Entry[];
}

function loadSheet(dump: DesignDump, name: string): Sheet {
  const raw = dump[name];
  if (!raw || raw.length === 0 || !raw[0]) throw new Error(`设计表缺少工作表：${name}`);
  const header = raw[0].map((cell) => cell.trim());
  const rows: Entry[] = [];
  for (const rawRow of raw.slice(1)) {
    const row: Entry = {};
    header.forEach((key, index) => {
      row[key] = rawRow[index] ?? '';
    });
    rows.push(row);
  }
  return { header, rows };
}

function text(row: Entry, key: string): string {
  const value = row[key];
  return typeof value === 'string' ? value.trim() : '';
}

function requireText(row: Entry, key: string, context: string): string {
  const value = text(row, key);
  if (value.length === 0) throw new Error(`${context} 缺少 ${key}`);
  return value;
}

function byId(sheet: Sheet, context: string): Map<string, Entry> {
  const result = new Map<string, Entry>();
  for (const row of sheet.rows) {
    const id = text(row, 'ID');
    if (id.length === 0) continue;
    if (result.has(id)) throw new Error(`${context} 存在重复 ID：${id}`);
    result.set(id, row);
  }
  return result;
}

function notesOf(...parts: Array<string | undefined>): string {
  return parts
    .map((part) => (part ?? '').trim())
    .filter((part) => part.length > 0)
    .join(' | ');
}

function ruleRefs(raw: string, ruleIdByDesign: Map<string, string>, context: string): string[] {
  const refs = [...new Set(raw.match(/R\d{2}/g) ?? [])].sort();
  return refs.map((designId) => {
    const runtime = ruleIdByDesign.get(designId);
    if (!runtime) throw new Error(`${context} 引用了未知规则 ${designId}`);
    return runtime;
  });
}

function file(entries: Entry[]): DataFile {
  return { schema_version: SCHEMA_VERSION, entries };
}

const ITEM_EXTRA_TBD_REFS: Record<string, string[]> = {
  oil_flask: ['P01'],
  spring_shroom: ['P05'],
  grapple_hook: ['P05'],
  item_launcher: ['P05', 'P06'],
  bomb: ['P07'],
  yellow_peach: ['P10'],
  repulsion_ball: ['P13'],
};

/** D23 沙盒工程占位；不是设计定案，正式对象数值仍等 P11/P12。 */
const FLAMMABLE_VINE_PLACEHOLDERS = {
  flammability: 0.6,
  fuel: 6,
  anchored: true,
} as const;

/** spring_shroom 只给 spring_impulse；其余参数按 xlsx 建议登记为 D23 工程占位。 */
const SPRING_COMPONENT_PLACEHOLDERS = {
  vertical_velocity: 120,
  gravity: 240,
  retrigger_ms: 500,
} as const;

const RULE_CERTAINTY: Record<string, 'confirmed' | 'suggested' | 'tbd'> = {
  R01: 'confirmed',
  R02: 'suggested',
  R03: 'confirmed',
  R04: 'confirmed',
  R05: 'suggested',
  R06: 'suggested',
  R07: 'suggested',
  R08: 'confirmed',
  R09: 'confirmed',
  R10: 'confirmed',
  R11: 'confirmed',
  R12: 'suggested',
  R13: 'suggested',
  R14: 'confirmed',
  R15: 'confirmed',
  R16: 'suggested',
  R17: 'confirmed',
  R18: 'suggested',
  R19: 'confirmed',
  R20: 'confirmed',
  R21: 'confirmed',
  R22: 'confirmed',
  R23: 'tbd',
  R24: 'suggested',
  R25: 'confirmed',
  R26: 'confirmed',
  R27: 'confirmed',
  R28: 'suggested',
  R29: 'suggested',
};

/**
 * 第 9 节一次性映射 28 条可理解规则；R25 需要第一层特殊怪生成流程，延期。
 * 选择器只表达设计原文可确认的条件；数值预算仍由计算器占位。
 */
interface RuleRuntimeSpec {
  source: RuleDef['source'];
  target: RuleDef['target'];
  effects: RuleDef['effects'];
  limits: RuleDef['limits'];
  dedup: RuleDef['dedup'];
  intervalMs?: number;
  tbdRefs: string[];
}

const RULE_RUNTIME_SPECS: Readonly<Record<string, RuleRuntimeSpec>> = {
  R01: {
    source: { all_tags: ['fragile'] },
    target: {},
    effects: [
      { type: 'release_payload', calculator_id: 'payload_budget' },
      { type: 'destroy' },
    ],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D10', 'D24', 'P11', 'P12'],
  },
  R02: {
    source: { any_tags: ['heat_source', 'heat_carrier'] },
    target: {
      any_tags: ['flammable', 'oiled'],
      attributes: [
        { path: 'elemental.flammability', op: 'gt', value: 0 },
        { path: 'elemental.fuel', op: 'gt', value: 0 },
      ],
      not_states: ['burning', 'frozen'],
    },
    effects: [{ type: 'change_state', state_id: 'burning', calculator_id: 'ignite_check' }],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D10', 'D24', 'P11', 'P12'],
  },
  R19: {
    source: { all_tags: ['spring'] },
    target: { all_capabilities: ['springable'] },
    effects: [{ type: 'launch', calculator_id: 'spring_launch' }],
    limits: {},
    dedup: 'contact_pair_cooldown',
    tbdRefs: ['D10', 'D24', 'P05', 'P12'],
  },
  R20: {
    source: { states: [{ channel: 'motion', is: 'airborne' }] },
    target: {},
    effects: [{ type: 'apply_impulse', calculator_id: 'landing_impulse' }],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D10', 'D24', 'P12'],
  },
  R03: {
    source: { any_tags: ['cold_source'] },
    target: { any_tags: ['living', 'water', 'water_source'], not_states: ['frozen'] },
    effects: [{ type: 'change_state', state_id: 'frozen', calculator_id: 'freeze_budget' }],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P12', 'P17'],
  },
  R04: {
    source: { any_tags: ['water_source'] },
    target: { any_tags: ['flammable', 'living', 'water_source'] },
    effects: [
      { type: 'extinguish', calculator_id: 'consumed_steam_budget' },
      { type: 'apply_status', state_id: 'wet', calculator_id: 'consumed_steam_budget' },
    ],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P11', 'P12'],
  },
  R05: {
    source: { any_tags: ['water_source'] },
    target: {},
    effects: [
      { type: 'consume_water_and_heat', calculator_id: 'consumed_steam_budget' },
      { type: 'spawn_area', calculator_id: 'steam_budget', area: 'steam', duration_ms: 5000 },
    ],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P11', 'P12'],
  },
  R06: {
    source: { any_tags: ['cold_source'] },
    target: { any_tags: ['water', 'water_source', 'wet'] },
    effects: [{ type: 'change_state', state_id: 'frozen', calculator_id: 'freeze_budget' }],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P11', 'P12'],
  },
  R07: {
    source: { any_tags: ['heat_source', 'heat_carrier'] },
    target: { states: [{ channel: 'thermal', is: 'frozen' }] },
    effects: [{ type: 'change_attribute', calculator_id: 'melt_budget' }],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P12'],
  },
  R08: {
    source: { any_tags: ['cold_source', 'cold_zone'] },
    target: { any_tags: ['living'], not_states: ['frozen'] },
    effects: [{ type: 'apply_status', state_id: 'slowed', calculator_id: 'slow_factor' }],
    limits: {},
    dedup: 'area_target_interval',
    intervalMs: 500,
    tbdRefs: ['D25', 'P12', 'P17'],
  },
  R09: {
    source: { any_tags: ['wind_source'] },
    target: { any_tags: ['heat_source', 'heat_carrier', 'flammable'] },
    effects: [
      { type: 'apply_impulse', calculator_id: 'wind_heat_transfer' },
      { type: 'change_attribute', calculator_id: 'wind_heat_transfer' },
    ],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P11'],
  },
  R10: {
    source: { any_tags: ['impact_source', 'wind_source', 'rolling_object'] },
    target: { states: [{ channel: 'thermal', is: 'burning' }] },
    effects: [{ type: 'extinguish', calculator_id: 'flame_disperse' }],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P11'],
  },
  R11: {
    source: { any_tags: ['wind_source', 'repulsion_source', 'impact_source', 'rolling_object'] },
    target: { all_capabilities: ['pushable'] },
    effects: [
      { type: 'apply_impulse', calculator_id: 'effective_impulse' },
      { type: 'damage', calculator_id: 'collision_damage' },
    ],
    limits: {},
    dedup: 'contact_pair_cooldown',
    tbdRefs: ['D25', 'P11', 'P12'],
  },
  R12: {
    source: { any_tags: ['oil_source'] },
    target: {},
    effects: [{ type: 'change_attribute', calculator_id: 'oil_spread' }],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P01', 'P11'],
  },
  R13: {
    source: { any_tags: ['ice', 'oil'] },
    target: { any_tags: ['player', 'living', 'rolling_object'] },
    effects: [{ type: 'change_attribute', calculator_id: 'friction_multiplier' }],
    limits: {},
    dedup: 'contact_pair_cooldown',
    tbdRefs: ['D25', 'P12'],
  },
  R14: {
    source: { any_tags: ['impact_source', 'heat_source'] },
    target: { all_tags: ['detonatable'], not_states: ['triggered', 'broken'] },
    effects: [{ type: 'activate', calculator_id: 'detonate_check' }],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P07'],
  },
  R15: {
    source: { any_tags: ['impact_source', 'rolling_object'] },
    target: {
      all_tags: ['detonatable'],
      states: [{ channel: 'lifecycle', is: 'armed' }],
      not_states: ['triggered'],
    },
    effects: [{ type: 'activate', calculator_id: 'impact_impulse' }],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P07'],
  },
  R16: {
    source: { any_tags: ['explosive'] },
    target: { any_tags: ['damageable', 'flammable', 'pushable', 'detonatable'] },
    effects: [
      { type: 'spawn_area', calculator_id: 'blast_falloff', area: 'blast' },
      { type: 'damage', calculator_id: 'blast_falloff' },
      { type: 'apply_impulse', calculator_id: 'radial_impulse' },
    ],
    limits: { max_targets: 32, max_chain: 32, max_radius_px: 96 },
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P07', 'P11'],
  },
  R17: {
    source: { any_tags: ['attraction_source'] },
    target: {
      attributes: [{ path: 'physical.magnetic_response', op: 'gt', value: 0 }],
      not_states: ['locked'],
    },
    effects: [{ type: 'apply_impulse', calculator_id: 'attract_force' }],
    limits: {},
    dedup: 'area_target_interval',
    intervalMs: 500,
    tbdRefs: ['D25', 'P13'],
  },
  R18: {
    source: { any_tags: ['attraction_source'] },
    target: {
      attributes: [{ path: 'physical.magnetic_response', op: 'gt', value: 0 }],
      not_states: ['locked'],
    },
    effects: [{ type: 'change_state', state_id: 'locked', calculator_id: 'capture_resolve' }],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P13'],
  },
  R21: {
    source: { any_tags: ['repulsion_source'] },
    target: {},
    effects: [{ type: 'apply_impulse', calculator_id: 'radial_impulse' }],
    limits: { max_targets: 32, max_radius_px: 96 },
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P13'],
  },
  R22: {
    source: { any_tags: ['tether_source'] },
    target: {},
    effects: [{ type: 'apply_impulse', calculator_id: 'tether_resolve' }],
    limits: { max_damage: 0 },
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P05'],
  },
  R23: {
    source: { any_tags: ['launcher'] },
    target: { all_capabilities: ['launchable'] },
    effects: [{ type: 'launch', calculator_id: 'launch_velocity' }],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P06'],
  },
  R24: {
    source: { any_tags: ['impact_source'] },
    target: { all_capabilities: ['rotatable'] },
    effects: [{ type: 'change_attribute', calculator_id: 'attack_rotation' }],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P06'],
  },
  R26: {
    source: { any_tags: ['form_source'] },
    target: { all_tags: ['player'] },
    effects: [{ type: 'change_state', state_id: 'transformed', calculator_id: 'form_override' }],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P10'],
  },
  R27: {
    source: { any_tags: ['weapon'] },
    target: { any_tags: ['damageable'] },
    effects: [
      { type: 'damage', calculator_id: 'weapon_damage' },
      { type: 'apply_impulse', calculator_id: 'impact_impulse' },
    ],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P12'],
  },
  R28: {
    source: { any_tags: ['heat_source', 'heat_carrier'] },
    target: { any_tags: ['heat_carrier'], not_states: ['frozen'] },
    effects: [{ type: 'change_attribute', calculator_id: 'surface_heat_transfer' }],
    limits: {},
    dedup: 'event_target_rule',
    tbdRefs: ['D25', 'P11'],
  },
  R29: {
    source: { any_tags: ['steam_source'] },
    target: { any_tags: ['damageable'] },
    effects: [
      { type: 'damage', calculator_id: 'steam_damage' },
      { type: 'apply_status', state_id: 'scalded', calculator_id: 'steam_damage' },
    ],
    limits: {},
    dedup: 'area_target_interval',
    intervalMs: 500,
    tbdRefs: ['D25', 'P12'],
  },
  /** 延期待做：第一层特殊怪生成与本局唯一掉落尚未实现，不伪造执行分支。 */
  R25: {
    source: { any_tags: ['once_per_run'] },
    target: {},
    effects: [{ type: 'tbd' }],
    limits: {},
    dedup: 'tbd',
    tbdRefs: ['D10', 'D25', 'P10'],
  },
};

const STATE_TBD_REFS: Record<string, string[]> = {
  frozen: ['P12'],
  aiming: ['P06'],
  locked: ['P06'],
  loaded: ['P06'],
};

const ATTR_GROUP_BY_ZH: Record<string, AttributeGroup> = {
  物理: 'physical',
  来源: 'source',
  结构: 'structural',
  能力: 'physical',
  元素: 'elemental',
  涂层: 'coating',
  材料: 'elemental',
  派生状态: 'derived',
  状态: 'derived',
  事件: 'source',
  元素事件: 'coating',
  事件派生: 'derived',
  附着: 'derived',
  运动: 'motion',
  生命周期: 'source',
  抗性: 'derived',
  伤害: 'derived',
};

interface Bounds {
  min?: number;
  max?: number;
  min_exclusive?: number;
}

function parseBounds(range: string): Bounds {
  const text = range.replace(/[–—]/g, '～');
  if (/^>\s*0/.test(text)) return { min_exclusive: 0 };
  if (/^(>=|≥)\s*0/.test(text)) return { min: 0 };
  const match = /(-?\d+(?:\.\d+)?)\s*～\s*(-?\d+(?:\.\d+)?)/.exec(text);
  if (match) return { min: Number(match[1]), max: Number(match[2]) };
  return {};
}

function physicalPlaceholders(): Entry {
  return {
    mass: 1,
    friction: 0,
    restitution: 0,
    push_resistance: 0,
    static_resistance: 0,
    magnetic_response: 0,
    anchored: false,
    impact_threshold: 0,
  };
}

function elementalPlaceholders(): Entry {
  return { heat_capacity: 1, flammability: 0, heat_retention: 0, wind_exposure: 0 };
}

function initialStateZero(): Entry {
  return { temperature: 0, wetness: 0, oil_amount: 0, surface_heat: 0 };
}

function collisionRect(width: number, height: number): Entry {
  return { shape: 'rect', width, height, center_offset_x: 0, center_offset_y: 0 };
}

function collisionCircle(radius: number): Entry {
  return { shape: 'circle', radius, center_offset_x: 0, center_offset_y: 0 };
}

const ITEM_COLLISION: Record<string, Entry> = {
  spring_shroom: collisionRect(32, 16),
  item_launcher: collisionRect(32, 32),
  bowling_ball: collisionCircle(7),
  default: collisionCircle(6),
};

const ITEM_FRAME: Record<string, [number, number]> = {
  spring_shroom: [32, 16],
};

function buildRules(dump: DesignDump, ruleIdByDesign: Map<string, string>): Entry[] {
  const sheet = loadSheet(dump, '交互规则');
  const entries: Entry[] = [];
  for (const row of sheet.rows) {
    const designId = requireText(row, '规则ID', '交互规则');
    const name = requireText(row, '规则名', `交互规则 ${designId}`);
    const id = runtimeRuleId(designId, name);
    if (ruleIdByDesign.has(designId)) throw new Error(`规则编号重复：${designId}`);
    ruleIdByDesign.set(designId, id);
    const certainty = RULE_CERTAINTY[designId];
    if (!certainty) throw new Error(`规则 ${designId} 未登记 certainty`);
    const designEvents = requireText(row, '事件', `规则 ${designId}`);
    const runtimeSpec = RULE_RUNTIME_SPECS[designId];
    const executable = runtimeSpec?.effects.some((effect) => effect.type !== 'tbd') ?? false;
    const tbdRefs = runtimeSpec?.tbdRefs ?? (certainty === 'tbd' ? ['D10', 'P06'] : ['D10']);
    entries.push({
      id,
      design_rule_id: designId,
      name,
      design_events: designEvents,
      design_source: text(row, '来源能力或属性'),
      design_target: text(row, '目标筛选'),
      design_conditions: text(row, '条件'),
      design_result: text(row, '结算结果'),
      design_dedup: text(row, '边界与去重'),
      on: normalizeRuleEvents(designEvents),
      source: runtimeSpec?.source ?? {},
      target: runtimeSpec?.target ?? {},
      effects: runtimeSpec?.effects ?? [{ type: 'tbd' }],
      limits:
        runtimeSpec?.intervalMs === undefined
          ? (runtimeSpec?.limits ?? {})
          : { ...runtimeSpec.limits, interval_ms: runtimeSpec.intervalMs },
      dedup: runtimeSpec?.dedup ?? 'tbd',
      certainty,
      tbd_refs: tbdRefs,
      notes: notesOf(
        `确定性原文：${requireText(row, '确定性', `规则 ${designId}`)}`,
        executable
          ? '第 9 节映射为可执行规则；未覆盖分支与数值仍待 D25/P 收口'
          : 'R25 延期待做：依赖第一层特殊怪生成与本局唯一掉落流程（P10）；effects/dedup/selectors/limits 仍为 D10 骨架',
      ),
    });
  }
  if (entries.length !== 29) throw new Error(`规则应为 29 条，实际 ${entries.length}`);
  return entries;
}

function buildAttributes(dump: DesignDump): Entry[] {
  const sheet = loadSheet(dump, '属性字典');
  const entries: Entry[] = [];
  for (const row of sheet.rows) {
    const rawId = requireText(row, '字段', '属性字典');
    const groupRaw = requireText(row, '分组', `属性字典 ${rawId}`);
    const group = ATTR_GROUP_BY_ZH[groupRaw];
    if (!group) throw new Error(`属性 ${rawId} 的分组未登记：${groupRaw}`);
    const rawType = requireText(row, '类型', `属性字典 ${rawId}`);
    const rawTypes = rawType.split('/').map((value) => value.trim());
    const ids = rawId.split('/').map((value) => value.trim());
    const types = ids.map((_, index) => rawTypes[index] ?? rawTypes[0] ?? '');
    if (types.some((type) => type.length === 0)) {
      throw new Error(`属性 ${rawId} 的类型拆分失败：${rawType}`);
    }
    const unit = requireText(row, '单位与范围', `属性字典 ${rawId}`);
    const bounds = parseBounds(unit);
    const example = text(row, '示例_建议');
    const constraint = text(row, '约束');
    ids.forEach((id, index) => {
      const type = types[index] as AttributeType;
      if (!['number', 'boolean', 'vec2', 'string', 'map'].includes(type)) {
        throw new Error(`属性 ${id} 的类型未登记：${type}`);
      }
      const entry: Entry = {
        id,
        type,
        unit,
        group,
        certainty: 'confirmed',
        tbd_refs: [],
        notes: notesOf(`属性字典：${rawId}`, `示例建议：${example}`, `约束：${constraint}`),
      };
      if (type === 'number') Object.assign(entry, bounds);
      entries.push(entry);
    });
  }
  return entries;
}

function buildStates(dump: DesignDump): Entry[] {
  const sheet = loadSheet(dump, '状态表');
  const entries: Entry[] = [];
  for (const row of sheet.rows) {
    const rawId = requireText(row, '状态ID', '状态表');
    const ids = SPLIT_STATE_ROWS[rawId] ?? [rawId];
    const channel = normalizeStateChannel(requireText(row, '通道', `状态 ${rawId}`));
    if (!channel) throw new Error(`状态 ${rawId} 的通道未登记`);
    const certaintyText = requireText(row, '确定性与初值', `状态 ${rawId}`);
    let certainty: 'confirmed' | 'suggested' | 'tbd';
    try {
      certainty = certaintyFromText(certaintyText);
    } catch (error) {
      throw new Error(`状态 ${rawId} 的确定性无法归一：${String(error)}`);
    }
    for (const id of ids) {
      const tbdRefs = certainty === 'tbd' ? (STATE_TBD_REFS[id] ?? []) : [];
      if (certainty === 'tbd' && tbdRefs.length === 0) {
        throw new Error(`状态 ${id} 为 tbd，但未登记 tbd_refs`);
      }
      entries.push({
        id,
        channel,
        enter_condition: requireText(row, '进入条件', `状态 ${id}`),
        effect: requireText(row, '效果', `状态 ${id}`),
        exit_condition: requireText(row, '退出条件', `状态 ${id}`),
        coexistence: requireText(row, '共存或冲突约束', `状态 ${id}`),
        certainty,
        tbd_refs: tbdRefs,
        notes: notesOf(`状态表原文：${rawId}`, `确定性与初值：${certaintyText}`),
      });
    }
  }
  if (entries.length !== 16) throw new Error(`状态应为 16 条，实际 ${entries.length}`);
  return entries;
}

function buildPlayer(): Entry {
  return {
    id: 'player',
    name: '白发少女',
    asset_id: 'player_idle',
    collision: { shape: 'rect', width: 12, height: 12, center_offset_x: 0, center_offset_y: -6 },
    stats: { hp: 100, speed: 120, throw_speed_multiplier: 1 },
    physical: { ...physicalPlaceholders(), mass: 2 },
    elemental: elementalPlaceholders(),
    initial_state: initialStateZero(),
    resistance: {},
    inventory: { slot_count: 6, weapon_slot_count: 2 },
    interact_radius_px: 16,
    related_rules: [],
    tags: [],
    capabilities: {},
    certainty: 'tbd',
    tbd_refs: ['D08', 'P12'],
    notes: '工程占位：hp 100 / 速度 120 / 投掷倍率 1，非设计表数值；碰撞与交互半径按素材规范占位（D08、P12）',
  };
}

const PLAYER_SHEETS: Array<{
  id: string;
  path: string;
  frame_count: number;
  animations: Array<{ id: string; frames: number[]; frame_rate: number; repeat: number }>;
  note: string;
}> = [
  {
    id: 'player_hurt',
    path: 'assets/characters/player/player_hurt.png',
    frame_count: 3,
    animations: [{ id: 'hurt', frames: [0, 1, 2], frame_rate: 12, repeat: 0 }],
    note: '素材清单 §2.4：受击 3 帧',
  },
  {
    id: 'player_idle',
    path: 'assets/characters/player/player_idle.png',
    frame_count: 4,
    animations: [{ id: 'idle', frames: [0, 1, 2, 3], frame_rate: 5, repeat: -1 }],
    note: '素材清单 §2.4：下向待机 4 帧',
  },
  {
    id: 'player_knife_attack',
    path: 'assets/characters/player/player_knife_attack.png',
    frame_count: 6,
    animations: [{ id: 'knife_attack', frames: [0, 1, 2, 3, 4, 5], frame_rate: 12, repeat: 0 }],
    note: '素材清单 §2.4：刀攻击 6 帧',
  },
  {
    id: 'player_pistol_attack',
    path: 'assets/characters/player/player_pistol_attack.png',
    frame_count: 5,
    animations: [{ id: 'pistol_attack', frames: [0, 1, 2, 3, 4], frame_rate: 12, repeat: 0 }],
    note: '素材清单 §2.4：手枪攻击 5 帧',
  },
  {
    id: 'player_pistol_attack_directional',
    path: 'assets/characters/player/player_pistol_attack_directional.png',
    frame_count: 15,
    animations: [
      { id: 'pistol_attack_up', frames: [0, 1, 2, 3, 4], frame_rate: 12, repeat: 0 },
      { id: 'pistol_attack_left', frames: [5, 6, 7, 8, 9], frame_rate: 12, repeat: 0 },
      { id: 'pistol_attack_right', frames: [10, 11, 12, 13, 14], frame_rate: 12, repeat: 0 },
    ],
    note: '由上/左/右站姿生成方向攻击序列，保留身体朝向并加入抬手、举枪/举刀与后坐动作；枪口特效、弹丸和刀光按瞄准方向播放，不改变攻击判定',
  },
  {
    id: 'player_knife_attack_directional',
    path: 'assets/characters/player/player_knife_attack_directional.png',
    frame_count: 18,
    animations: [
      { id: 'knife_attack_up', frames: [0, 1, 2, 3, 4, 5], frame_rate: 12, repeat: 0 },
      { id: 'knife_attack_left', frames: [6, 7, 8, 9, 10, 11], frame_rate: 12, repeat: 0 },
      { id: 'knife_attack_right', frames: [12, 13, 14, 15, 16, 17], frame_rate: 12, repeat: 0 },
    ],
    note: '由上/左/右站姿生成方向攻击序列，保留身体朝向并加入抬手、举枪/举刀与后坐动作；枪口特效、弹丸和刀光按瞄准方向播放，不改变攻击判定',
  },
  {
    id: 'player_run',
    path: 'assets/characters/player/player_run.png',
    frame_count: 24,
    animations: [
      { id: 'run_down', frames: [0, 1, 2, 3, 4, 5], frame_rate: 11, repeat: -1 },
      { id: 'run_up', frames: [6, 7, 8, 9, 10, 11], frame_rate: 11, repeat: -1 },
      { id: 'run_left', frames: [12, 13, 14, 15, 16, 17], frame_rate: 11, repeat: -1 },
      { id: 'run_right', frames: [18, 19, 20, 21, 22, 23], frame_rate: 11, repeat: -1 },
    ],
    note: '素材清单 §2.4：四向跑步 24 帧，行序 down/up/left/right',
  },
  {
    id: 'player_stand',
    path: 'assets/characters/player/player_stand.png',
    frame_count: 3,
    animations: [{ id: 'stand', frames: [0, 1, 2], frame_rate: 12, repeat: 0 }],
    note: '素材清单 §2.4：上/左/右站姿各 1 帧',
  },
  {
    id: 'player_throw',
    path: 'assets/characters/player/player_throw.png',
    frame_count: 5,
    animations: [{ id: 'throw', frames: [0, 1, 2, 3, 4], frame_rate: 12, repeat: 0 }],
    note: '素材清单 §2.4：投掷 5 帧',
  },
  {
    id: 'player_yellow_peach_idle',
    path: 'assets/characters/player/player_yellow_peach_idle.png',
    frame_count: 6,
    animations: [{ id: 'idle', frames: [0, 1, 2, 3, 4, 5], frame_rate: 6, repeat: -1 }],
    note: '用户最新黄色六帧图：正面待机 6 帧',
  },
  {
    id: 'player_yellow_peach_run',
    path: 'assets/characters/player/player_yellow_peach_run.png',
    frame_count: 24,
    animations: [
      { id: 'run_down', frames: [0, 1, 2, 3, 4, 5], frame_rate: 10, repeat: -1 },
      { id: 'run_up', frames: [6, 7, 8, 9, 10, 11], frame_rate: 10, repeat: -1 },
      { id: 'run_left', frames: [12, 13, 14, 15, 16, 17], frame_rate: 10, repeat: -1 },
      { id: 'run_right', frames: [18, 19, 20, 21, 22, 23], frame_rate: 10, repeat: -1 },
    ],
    note: '用户最新黄色六帧图：四向共用 6 帧，右侧为水平镜像；源图无侧向专属帧',
  },
  {
    id: 'player_yellow_peach_stand',
    path: 'assets/characters/player/player_yellow_peach_stand.png',
    frame_count: 4,
    animations: [
      { id: 'stand_down', frames: [0], frame_rate: 1, repeat: 0 },
      { id: 'stand_up', frames: [1], frame_rate: 1, repeat: 0 },
      { id: 'stand_left', frames: [2], frame_rate: 1, repeat: 0 },
      { id: 'stand_right', frames: [3], frame_rate: 1, repeat: 0 },
    ],
    note: '用户最新黄色六帧图：正面站姿，右侧为水平镜像；源图无侧向专属帧',
  },
  ...(['pistol', 'knife'] as const).map((weapon) => ({
    id: `player_yellow_peach_${weapon}_attack`,
    path: `assets/characters/player/player_yellow_peach_${weapon}_attack.png`,
    frame_count: 24,
    animations: (['down', 'up', 'left', 'right'] as const).map((facing, index) => ({
      id: `${weapon}_attack_${facing}`,
      frames: Array.from({ length: 6 }, (_, frame) => index * 6 + frame),
      frame_rate: 12,
      repeat: 0,
    })),
    note: `由已交付黄桃四向站姿与真实${weapon === 'pistol' ? '手枪' : '刀具'}素材程序合成的四向攻击动作；保留黄桃身体，攻击判定不变`,
  })),
];

const ENEMY_ASSETS: Array<{ id: string; path: string; name: string; note: string }> = [
  {
    id: 'enemy_glow_beetle',
    path: 'assets/enemies/cave/glow_beetle.png',
    name: '发光甲虫',
    note: '洞穴敌人；单帧 image 为最小下界，动画排布待定（D02）',
  },
  {
    id: 'enemy_green_slime',
    path: 'assets/enemies/cave/green_slime.png',
    name: '绿色史莱姆',
    note: '洞穴敌人；单帧 image 为最小下界，动画排布待定（D02、P17）',
  },
  {
    id: 'enemy_burrowing_worm',
    path: 'assets/enemies/cave/burrowing_worm.png',
    name: '地下蠕虫',
    note: '洞穴敌人；单帧 image 为最小下界，动画排布待定（D02）',
  },
  {
    id: 'enemy_peach_slime',
    path: 'assets/enemies/cave/peach_slime.png',
    name: '桃金史莱姆',
    note: '第一层特殊事件敌人，外观/出现规则待定（D02、P18）',
  },
];

const BOSS_ASSET = {
  id: 'boss_ancient_skeleton',
  path: 'assets/boss/ancient_skeleton.png',
  name: '巨大骷髅',
  note: 'Boss 单帧 image 为最小下界；阶段/招式表现与排布待定（D02、P19）',
};

const OBJECT_ASSETS: Array<{
  id: string;
  path: string;
  name: string;
  width: number;
  height: number;
  anchorY: number;
}> = [
  { id: 'object_flammable_vine', path: 'assets/objects/plants/flammable_vine.png', name: '可燃藤蔓', width: 16, height: 16, anchorY: 1 },
  { id: 'object_glow_mushroom', path: 'assets/objects/plants/glow_mushroom.png', name: '荧光蘑菇', width: 16, height: 16, anchorY: 1 },
  { id: 'object_crystal_cluster', path: 'assets/objects/minerals/crystal_cluster.png', name: '晶簇', width: 16, height: 16, anchorY: 1 },
  { id: 'object_spring', path: 'assets/objects/mechanisms/spring.png', name: '弹簧机关', width: 32, height: 16, anchorY: 1 },
  { id: 'object_grapple_anchor', path: 'assets/objects/mechanisms/grapple_anchor.png', name: '抓钩锚点', width: 16, height: 16, anchorY: 1 },
  { id: 'object_metal_scrap', path: 'assets/objects/mechanisms/metal_scrap.png', name: '金属残骸', width: 16, height: 16, anchorY: 1 },
  { id: 'object_breakable_rock', path: 'assets/objects/mechanisms/breakable_rock.png', name: '脆弱墙', width: 32, height: 32, anchorY: 1 },
  { id: 'object_pressure_plate', path: 'assets/objects/mechanisms/pressure_plate.png', name: '压力板', width: 16, height: 16, anchorY: 1 },
  { id: 'object_supply_station', path: 'assets/objects/mechanisms/supply_station.png', name: '补给点', width: 32, height: 32, anchorY: 1 },
  { id: 'object_layer_gate', path: 'assets/objects/mechanisms/layer_gate.png', name: '层间入口', width: 48, height: 48, anchorY: 1 },
  { id: 'object_level_exit', path: 'assets/objects/mechanisms/level_exit.png', name: '第二层终点', width: 48, height: 48, anchorY: 1 },
  { id: 'object_coral_cluster', path: 'assets/objects/plants/coral_cluster.png', name: '珊瑚', width: 16, height: 16, anchorY: 1 },
  { id: 'object_seaweed', path: 'assets/objects/plants/seaweed.png', name: '海草', width: 16, height: 16, anchorY: 1 },
  { id: 'object_shell', path: 'assets/objects/minerals/shell.png', name: '贝壳', width: 16, height: 16, anchorY: 1 },
  { id: 'object_bubble_vent', path: 'assets/objects/mechanisms/bubble_vent.png', name: '气泡口', width: 16, height: 16, anchorY: 1 },
  { id: 'object_bone_pile', path: 'assets/objects/minerals/bone_pile.png', name: '骨堆', width: 32, height: 32, anchorY: 1 },
  { id: 'object_ancient_rubble', path: 'assets/objects/minerals/ancient_rubble.png', name: '断柱碎石', width: 32, height: 32, anchorY: 1 },
  { id: 'resource_glow_dust', path: 'assets/objects/minerals/resource_glow_dust.png', name: '荧光粉', width: 16, height: 16, anchorY: 0.5 },
  { id: 'resource_slime_gel', path: 'assets/objects/mechanisms/resource_slime_gel.png', name: '史莱姆凝胶', width: 16, height: 16, anchorY: 0.5 },
  { id: 'resource_worm_gland', path: 'assets/objects/mechanisms/resource_worm_gland.png', name: '蠕虫荧光腺', width: 16, height: 16, anchorY: 0.5 },
  { id: 'resource_crystal_shard', path: 'assets/objects/minerals/resource_crystal_shard.png', name: '晶屑', width: 16, height: 16, anchorY: 0.5 },
  { id: 'resource_shell', path: 'assets/objects/minerals/resource_shell.png', name: '贝壳', width: 16, height: 16, anchorY: 0.5 },
  { id: 'resource_spore', path: 'assets/objects/plants/resource_spore.png', name: '荧光孢子', width: 16, height: 16, anchorY: 0.5 },
];

interface ObjectSpec {
  id: string;
  name: string;
  category: string;
  material: string;
  asset_id: string;
  tags: string[];
  component_id?: string;
  component_params?: Entry;
  capabilities?: Entry;
  physicalOverrides?: Entry;
  elementalOverrides?: Entry;
  resource_amount?: number;
}

const OBJECT_SPECS: ObjectSpec[] = [
  {
    id: 'flammable_vine',
    name: '可燃藤蔓',
    category: 'plant',
    material: 'organic',
    asset_id: 'object_flammable_vine',
    tags: ['plant', 'flammable'],
    physicalOverrides: { anchored: FLAMMABLE_VINE_PLACEHOLDERS.anchored },
    elementalOverrides: {
      flammability: FLAMMABLE_VINE_PLACEHOLDERS.flammability,
      fuel: FLAMMABLE_VINE_PLACEHOLDERS.fuel,
    },
  },
  { id: 'glow_mushroom', name: '荧光蘑菇', category: 'plant', material: 'organic', asset_id: 'object_glow_mushroom', tags: ['plant', 'glow'] },
  { id: 'crystal_cluster', name: '晶簇', category: 'mineral', material: 'crystal', asset_id: 'object_crystal_cluster', tags: ['mineral', 'crystal'] },
  {
    id: 'spring',
    name: '弹簧机关',
    category: 'mechanism',
    material: 'metal',
    asset_id: 'object_spring',
    tags: ['mechanism', 'spring'],
    component_id: 'spring_launcher',
    component_params: { ...SPRING_COMPONENT_PLACEHOLDERS },
  },
  { id: 'grapple_anchor', name: '抓钩锚点', category: 'mechanism', material: 'metal', asset_id: 'object_grapple_anchor', tags: ['mechanism', 'anchor'], capabilities: { grapple_anchor: true } },
  { id: 'metal_scrap', name: '金属残骸', category: 'prop', material: 'metal', asset_id: 'object_metal_scrap', tags: ['prop', 'metal'] },
  { id: 'breakable_rock', name: '脆弱墙', category: 'prop', material: 'stone', asset_id: 'object_breakable_rock', tags: ['prop', 'breakable'], component_id: 'breakable' },
  { id: 'pressure_plate', name: '压力板', category: 'mechanism', material: 'stone', asset_id: 'object_pressure_plate', tags: ['mechanism', 'plate'] },
  // I13：supply_station（补给点）已随正式设计 1.1 删除；素材条目仍由交付包拥有，不在此处输出对象定义。
  { id: 'layer_gate', name: '层间入口', category: 'gate', material: 'stone', asset_id: 'object_layer_gate', tags: ['gate', 'layer'], component_id: 'level_gate' },
  { id: 'level_exit', name: '第二层终点', category: 'gate', material: 'stone', asset_id: 'object_level_exit', tags: ['gate', 'exit'], component_id: 'level_exit' },
  { id: 'coral_cluster', name: '珊瑚', category: 'plant', material: 'coral', asset_id: 'object_coral_cluster', tags: ['coral', 'decor'] },
  { id: 'seaweed', name: '海草', category: 'plant', material: 'organic', asset_id: 'object_seaweed', tags: ['plant', 'seaweed'] },
  { id: 'shell', name: '贝壳', category: 'prop', material: 'shell', asset_id: 'object_shell', tags: ['shell', 'decor'] },
  { id: 'bubble_vent', name: '气泡口', category: 'prop', material: 'stone', asset_id: 'object_bubble_vent', tags: ['vent', 'ocean'] },
  { id: 'bone_pile', name: '骨堆', category: 'prop', material: 'bone', asset_id: 'object_bone_pile', tags: ['bone', 'decor'] },
  { id: 'ancient_rubble', name: '断柱碎石', category: 'prop', material: 'stone', asset_id: 'object_ancient_rubble', tags: ['rubble', 'decor'] },
  { id: 'resource_glow_dust', name: '荧光粉', category: 'resource', material: 'mineral', asset_id: 'resource_glow_dust', tags: ['resource', 'glow'], resource_amount: 1 },
  { id: 'resource_slime_gel', name: '史莱姆凝胶', category: 'resource', material: 'organic', asset_id: 'resource_slime_gel', tags: ['resource', 'gel'], resource_amount: 1 },
  { id: 'resource_worm_gland', name: '蠕虫荧光腺', category: 'resource', material: 'organic', asset_id: 'resource_worm_gland', tags: ['resource', 'gland'], resource_amount: 1 },
  { id: 'resource_crystal_shard', name: '晶屑', category: 'resource', material: 'crystal', asset_id: 'resource_crystal_shard', tags: ['resource', 'crystal'], resource_amount: 1 },
  { id: 'resource_shell', name: '贝壳', category: 'resource', material: 'shell', asset_id: 'resource_shell', tags: ['resource', 'shell'], resource_amount: 1 },
  { id: 'resource_spore', name: '荧光孢子', category: 'resource', material: 'organic', asset_id: 'resource_spore', tags: ['resource', 'spore'], resource_amount: 1 },
];

const TERRAIN_SPECS: Array<{
  id: string;
  name: string;
  asset_id: string;
  path: string;
  walkable: boolean;
  collides: boolean;
  swimmable: boolean;
  first_gid: number;
}> = [
  { id: 'ground', name: '洞穴地面', asset_id: 'terrain_cave_ground', path: 'assets/terrain/cave/ground.png', walkable: true, collides: false, swimmable: false, first_gid: 0 },
  { id: 'wall', name: '岩墙', asset_id: 'terrain_cave_wall', path: 'assets/terrain/cave/wall.png', walkable: false, collides: true, swimmable: false, first_gid: 1 },
  { id: 'deep_water', name: '深水', asset_id: 'terrain_cave_deep_water', path: 'assets/terrain/cave/deep_water.png', walkable: false, collides: false, swimmable: true, first_gid: 2 },
  { id: 'shallow_water', name: '浅滩', asset_id: 'terrain_cave_shallow_water', path: 'assets/terrain/cave/shallow_water.png', walkable: true, collides: false, swimmable: true, first_gid: 3 },
];

const EFFECT_ASSETS: Array<{ id: string; path: string; width: number; height: number; note: string }> = [
  { id: 'effect_glass_shatter', path: 'assets/effects/impact/glass_shatter.png', width: 32, height: 32, note: '瓶子通用碎片；4 帧目标，单帧 image 最小下界（D02）' },
  { id: 'effect_fire_burst', path: 'assets/effects/fire/fire_burst.png', width: 32, height: 32, note: '火焰爆发；4–6 帧目标，单帧 image 最小下界（D02）' },
  { id: 'effect_fire_loop', path: 'assets/effects/fire/fire_loop.png', width: 32, height: 32, note: '持续火焰；4 帧 loop 目标，单帧 image 最小下界（D02）' },
  { id: 'effect_ice_burst', path: 'assets/effects/ice/ice_burst.png', width: 48, height: 48, note: '冰冻爆发；4–6 帧目标，单帧 image 最小下界（D02）' },
  { id: 'effect_ice_crack', path: 'assets/effects/ice/ice_crack.png', width: 16, height: 16, note: '冰面裂纹 overlay；单帧 image 最小下界（D02）' },
  { id: 'effect_water_splash', path: 'assets/effects/water/water_splash.png', width: 32, height: 32, note: '水花；4 帧目标，单帧 image 最小下界（D02）' },
  { id: 'effect_wind_gust', path: 'assets/effects/wind/wind_gust.png', width: 64, height: 32, note: '定向风束；4 帧目标，单帧 image 最小下界（D02）' },
  { id: 'effect_oil_splash', path: 'assets/effects/fire/oil_splash.png', width: 32, height: 32, note: '油料飞溅；4 帧目标，单帧 image 最小下界（D02）' },
  { id: 'effect_steam', path: 'assets/effects/water/steam.png', width: 48, height: 48, note: '蒸汽；4–6 帧 loop 目标，单帧 image 最小下界（D02）' },
  { id: 'effect_explosion', path: 'assets/effects/impact/explosion.png', width: 64, height: 64, note: '爆炸；6 帧目标，单帧 image 最小下界（D02）' },
  { id: 'effect_impact_spark', path: 'assets/effects/impact/impact_spark.png', width: 16, height: 16, note: '碰撞火花；3 帧目标，单帧 image 最小下界（D02）' },
  { id: 'effect_slash_arc', path: 'assets/effects/impact/slash_arc.png', width: 32, height: 32, note: '斩击弧；3 帧目标，单帧 image 最小下界（D02）' },
  { id: 'effect_projectile_bullet', path: 'assets/effects/impact/projectile_bullet.png', width: 8, height: 8, note: '手枪弹丸；单帧 image 最小下界（D02）' },
  { id: 'effect_enemy_dust', path: 'assets/effects/impact/enemy_dust.png', width: 16, height: 16, note: '敌人落地/出土尘土；单帧 image 最小下界（D02）' },
  { id: 'effect_burrow_mound', path: 'assets/effects/impact/burrow_mound.png', width: 32, height: 32, note: '钻地土堆；单帧 image 最小下界（D02）' },
  { id: 'effect_burrow_emerge', path: 'assets/effects/impact/burrow_emerge.png', width: 32, height: 48, note: '钻出；单帧 image 最小下界（D02）' },
  { id: 'effect_boss_fist_shockwave', path: 'assets/effects/impact/boss_fist_shockwave.png', width: 96, height: 96, note: 'Boss 拳击震波；单帧 image 最小下界（D02、P19）' },
  { id: 'effect_boss_arm_sweep', path: 'assets/effects/impact/boss_arm_sweep.png', width: 96, height: 64, note: 'Boss 骨臂横扫；单帧 image 最小下界（D02、P19）' },
  { id: 'effect_boss_spike_warning', path: 'assets/effects/impact/boss_spike_warning.png', width: 32, height: 32, note: 'Boss 地刺预警；范围按实际 spike 区域（D02、P19）' },
  { id: 'effect_boss_spike_erupt', path: 'assets/effects/impact/boss_spike_erupt.png', width: 32, height: 48, note: 'Boss 地刺钻出；单帧 image 最小下界（D02、P19）' },
  { id: 'effect_boss_phase_burst', path: 'assets/effects/impact/boss_phase_burst.png', width: 96, height: 96, note: 'Boss 阶段爆发；单帧 image 最小下界（D02、P19）' },
  { id: 'effect_boss_death', path: 'assets/effects/impact/boss_death.png', width: 96, height: 96, note: 'Boss 死亡；单帧 image 最小下界（D02、P19）' },
  { id: 'effect_muzzle_flash', path: 'assets/effects/impact/muzzle_flash.png', width: 16, height: 16, note: '枪口闪光；单帧 image 最小下界（D02）' },
  { id: 'effect_repulsion_ring', path: 'assets/effects/impact/repulsion_ring.png', width: 96, height: 96, note: '斥力环；单帧 image 最小下界（D02、P13）' },
  { id: 'effect_projectile_hook', path: 'assets/effects/impact/projectile_hook.png', width: 16, height: 16, note: '抓钩钩头飞行；单帧 image 最小下界（D02）' },
  { id: 'effect_spring_launch', path: 'assets/effects/impact/spring_launch.png', width: 32, height: 16, note: '弹簧弹起；单帧 image 最小下界（D02）' },
  { id: 'effect_pickup', path: 'assets/effects/impact/pickup.png', width: 24, height: 24, note: '拾取光；单帧 image 最小下界（D02）' },
  { id: 'effect_transform', path: 'assets/effects/impact/transform.png', width: 48, height: 48, note: '变身光；单帧 image 最小下界（D02、P10）' },
  { id: 'effect_heal', path: 'assets/effects/impact/heal.png', width: 24, height: 24, note: '补给点回血；单帧 image 最小下界（D02）' },
  { id: 'effect_launcher_release', path: 'assets/effects/impact/launcher_release.png', width: 24, height: 16, note: '投射器释放；单帧 image 最小下界（D02、P06）' },
];

/**
 * 交付包拥有的 assets JSON：真实帧表/动画由 `scripts/convert-asset-delivery.ts` 从
 * `素材交付_v1` 生成。xlsx 侧只能产出单帧占位条目，写回去会把交付的多帧表压成单帧
 * （水体动画、岩墙变体全部退化成一块纯色），所以 `data:build` 跳过这些文件。
 */
export const DELIVERY_OWNED_ASSET_FILES: readonly string[] = [
  'src/data/assets/enemies.json',
  'src/data/assets/bosses.json',
  'src/data/assets/items.json',
  'src/data/assets/objects.json',
  'src/data/assets/terrain.json',
  'src/data/assets/effects.json',
  'src/data/assets/audio.json',
  'src/data/assets/fonts.json',
];

function buildAssets(
  itemIds: string[],
  weaponIds: string[],
): Record<string, DataFile> {
  const playerEntries: Entry[] = PLAYER_SHEETS.map((sheet) => ({
    id: sheet.id,
    kind: 'spritesheet',
    path: sheet.path,
    frame_size: { width: 32, height: 32 },
    anchor: { x: 0.5, y: 1 },
    sheet: { frame_count: sheet.frame_count, margin_px: 0, spacing_px: 0 },
    animations: sheet.animations,
    certainty: 'confirmed',
    tbd_refs: [],
    notes: sheet.note,
  }));

  const itemEntries: Entry[] = [];
  for (const id of itemIds) {
    if (id === 'item_launcher') {
      itemEntries.push({
        id: 'item_launcher_base',
        kind: 'image',
        path: 'assets/items/world/item_launcher_base.png',
        frame_size: { width: 32, height: 32 },
        anchor: { x: 0.5, y: 0.5 },
        certainty: 'suggested',
        tbd_refs: [],
        notes: '素材清单 §3：投射器底座 32×32；与炮筒分开交付',
      });
      itemEntries.push({
        id: 'item_launcher_barrel',
        kind: 'image',
        path: 'assets/items/world/item_launcher_barrel.png',
        frame_size: { width: 24, height: 16 },
        anchor: { x: 0.5, y: 0.5 },
        certainty: 'suggested',
        tbd_refs: [],
        notes: '素材清单 §3：投射器炮筒 24×16，程序旋转',
      });
    } else {
      const frame = ITEM_FRAME[id] ?? [16, 16];
      itemEntries.push({
        id: `${id}_world`,
        kind: 'image',
        path: `assets/items/world/${id}.png`,
        frame_size: { width: frame[0], height: frame[1] },
        anchor: { x: 0.5, y: 0.5 },
        certainty: 'suggested',
        tbd_refs: [],
        notes: '素材清单 §3：世界图；文件尚未交付',
      });
    }
  }
  for (const id of weaponIds) {
    itemEntries.push({
      id: `${id}_world`,
      kind: 'image',
      path: `assets/items/world/${id}.png`,
      frame_size: { width: 16, height: 16 },
      anchor: { x: 0.5, y: 0.5 },
      certainty: 'suggested',
      tbd_refs: [],
      notes: '素材清单 §3：武器世界图；文件尚未交付',
    });
  }
  for (const id of [...itemIds, ...weaponIds]) {
    itemEntries.push({
      id: `${id}_icon`,
      kind: 'image',
      path: `assets/items/icons/${id}.png`,
      frame_size: { width: 32, height: 32 },
      anchor: { x: 0.5, y: 0.5 },
      certainty: 'suggested',
      tbd_refs: [],
      notes: '素材清单 §3：快捷图标 32×32；文件尚未交付',
    });
  }

  const enemyEntries: Entry[] = ENEMY_ASSETS.map((asset) => ({
    id: asset.id,
    kind: 'image',
    path: asset.path,
    frame_size: { width: 32, height: 32 },
    anchor: { x: 0.5, y: 1 },
    certainty: asset.id === 'enemy_peach_slime' ? 'tbd' : 'suggested',
    tbd_refs: asset.id === 'enemy_peach_slime' ? ['D02', 'P18'] : ['D02'],
    notes: asset.note,
  }));

  const objectEntries: Entry[] = OBJECT_ASSETS.map((asset) => ({
    id: asset.id,
    kind: 'image',
    path: asset.path,
    frame_size: { width: asset.width, height: asset.height },
    anchor: { x: 0.5, y: asset.anchorY },
    certainty: 'suggested',
    tbd_refs: ['D02', 'D09'],
    notes: `${asset.name}：建议路径按现有 objects 子目录落库，完整路径表待 D09 一次性批`,
  }));

  const terrainEntries: Entry[] = TERRAIN_SPECS.map((terrain) => ({
    id: terrain.asset_id,
    kind: 'image',
    path: terrain.path,
    frame_size: { width: 16, height: 16 },
    anchor: { x: 0.5, y: 0.5 },
    certainty: 'suggested',
    tbd_refs: ['D02'],
    notes: '地形单帧 image 最小下界；边角/覆盖 tile 套待定（D02）',
  }));

  const effectEntries: Entry[] = EFFECT_ASSETS.map((effect) => ({
    id: effect.id,
    kind: 'image',
    path: effect.path,
    frame_size: { width: effect.width, height: effect.height },
    anchor: { x: 0.5, y: 0.5 },
    certainty: 'suggested',
    tbd_refs: ['D02'],
    notes: effect.note,
  }));

  return {
    'src/data/assets/player.json': file(playerEntries),
    'src/data/assets/enemies.json': file(enemyEntries),
    'src/data/assets/bosses.json': file([
      {
        id: BOSS_ASSET.id,
        kind: 'image',
        path: BOSS_ASSET.path,
        frame_size: { width: 96, height: 96 },
        anchor: { x: 0.5, y: 1 },
        certainty: 'suggested',
        tbd_refs: ['D02', 'P19'],
        notes: BOSS_ASSET.note,
      },
    ]),
    'src/data/assets/items.json': file(itemEntries),
    'src/data/assets/objects.json': file(objectEntries),
    'src/data/assets/terrain.json': file(terrainEntries),
    'src/data/assets/effects.json': file(effectEntries),
    'src/data/assets/audio.json': file([]),
    'src/data/assets/fonts.json': file([]),
  };
}

function buildItemsAndWeapons(
  dump: DesignDump,
  ruleIdByDesign: Map<string, string>,
): { items: Entry[]; weapons: Entry[] } {
  const itemSheet = loadSheet(dump, '道具总表');
  const physical = byId(loadSheet(dump, '物理属性'), '物理属性');
  const elemental = byId(loadSheet(dump, '元素与能力'), '元素与能力');
  const items: Entry[] = [];
  const weapons: Entry[] = [];
  for (const row of itemSheet.rows) {
    const id = requireText(row, 'ID', '道具总表');
    const categoryZh = requireText(row, '类别', `道具 ${id}`);
    const category = CATEGORY_BY_ZH[categoryZh];
    if (!category) throw new Error(`道具 ${id} 的类别未登记：${categoryZh}`);
    const physicalRow = physical.get(id);
    const elementalRow = elemental.get(id);
    if (!physicalRow || !elementalRow) throw new Error(`道具 ${id} 缺少物理/元素行`);
    const capabilitiesText = text(row, '能力');
    const sourceTagsText = text(row, '来源标签');
    const statePayload = text(row, '状态或载荷');
    const certaintyText = text(row, '确定性与备注');
    const relatedRules = ruleRefs(text(row, '关联规则'), ruleIdByDesign, `道具 ${id}`);

    if (category === 'weapon') {
      const mapped = mapWeaponRow({
        id,
        sourceTagsText,
        statePayloadText: statePayload,
        capabilitiesText,
        certaintyText,
        physicalCells: physicalRow as Record<string, string>,
        extraTbdRefs: ITEM_EXTRA_TBD_REFS[id] ?? [],
        physicalNoteText: text(physicalRow, '数值说明_全部建议'),
        payloadHintText: text(elementalRow, '使用释放载荷_建议'),
        semanticsText: text(elementalRow, '语义与待定项'),
      });
      for (const issue of mapped.issues) {
        throw new Error(`武器 ${id} 映射错误：${issue.message}`);
      }
      const attackEntry: Entry = {
        mode: mapped.attack.mode,
        base_damage: mapped.attack.base_damage,
        impulse: mapped.attack.impulse,
        interval_ms: mapped.attack.interval_ms,
        range_px: mapped.attack.range_px,
      };
      if (mapped.attack.mode === 'projectile') {
        attackEntry.projectile_speed = mapped.attack.projectile_speed;
      }
      weapons.push({
        id,
        name: requireText(row, '名称', `道具 ${id}`),
        category: 'weapon',
        asset_id: `${id}_world`,
        icon_asset_id: `${id}_icon`,
        attack: attackEntry,
        ammo: { policy: 'tbd' },
        tags: mapped.tags,
        capabilities: mapped.capabilities,
        related_rules: relatedRules,
        design_state_payload: mapped.design_state_payload,
        certainty: mapped.certainty,
        tbd_refs: mapped.tbd_refs,
        notes: notesOf(mapped.notes.join(' | '), '数值说明与弹药策略按 P08 待确认；interval_ms 为工程占位'),
      });
      continue;
    }

    const mapped = mapItemRow({
      id,
      useText: text(row, '使用方式'),
      sourceTagsText,
      statePayloadText: statePayload,
      capabilitiesText,
      certaintyText,
      physicalCells: physicalRow as Record<string, string>,
      elementalCells: elementalRow as Record<string, string>,
      extraTbdRefs: ITEM_EXTRA_TBD_REFS[id] ?? [],
      physicalNoteText: text(physicalRow, '数值说明_全部建议'),
      payloadHintText: text(elementalRow, '使用释放载荷_建议'),
      semanticsText: text(elementalRow, '语义与待定项'),
    });
    for (const issue of mapped.issues) {
      throw new Error(`道具 ${id} 映射错误：${issue.message}`);
    }
    const use: Entry = { mode: mapped.use_mode };
    if (mapped.use_mode === 'throw') use.aim = 'mouse';
    if ((mapped.use_speed ?? 0) > 0) use.speed = mapped.use_speed;
    if ((mapped.use_range_px ?? 0) > 0) use.range_px = mapped.use_range_px;
    const retained = mapped.tags.includes('retained');
    const entry: Entry = {
      id,
      name: requireText(row, '名称', `道具 ${id}`),
      category,
      asset_id: id === 'item_launcher' ? 'item_launcher_base' : `${id}_world`,
      icon_asset_id: `${id}_icon`,
      use,
      inventory: { mode: retained ? 'recoverable' : 'consumable' },
      ...(mapped.payload === undefined ? {} : { payload: mapped.payload }),
      physical: mapped.physical,
      elemental: mapped.elemental,
      initial_state: mapped.initial_state,
      tags: mapped.tags,
      capabilities: mapped.capabilities,
      collision: ITEM_COLLISION[id] ?? ITEM_COLLISION.default,
      related_rules: relatedRules,
      design_state_payload: mapped.design_state_payload,
      certainty: mapped.certainty,
      tbd_refs: mapped.tbd_refs,
      notes: notesOf(
        mapped.notes.join(' | '),
        '物理/元素值来自设计表；碰撞体按素材画布给工程占位（D08）',
        retained ? '场景保留物在 inventory 中使用 recoverable，避免与消耗库存冲突（D07）' : undefined,
      ),
    };
    if (id === 'yellow_peach') entry.form_id = 'yellow_peach_form';
    items.push(entry);
  }
  return { items, weapons };
}

function buildEnemies(): Entry[] {
  const contactIntervalMs = 800;
  const repathIntervalMs = 450;
  const specs: Array<{
    id: string;
    name: string;
    asset_id: string;
    tags: string[];
    strategy: string;
    stats: { hp: number; speed: number; touch_damage: number; aggro_range_px: number };
    drop_id?: string;
    unique?: boolean;
    refs: string[];
    note: string;
  }> = [
    {
      id: 'glow_beetle',
      name: '发光甲虫',
      asset_id: 'enemy_glow_beetle',
      tags: ['beetle', 'flying', 'living'],
      strategy: 'chase_melee',
      stats: { hp: 30, speed: 52, touch_damage: 3, aggro_range_px: 240 },
      refs: ['D41', 'D42', 'P12', 'P19'],
      note: '洞穴敌人；俯冲/飞行行为与数值未定案（P12/P19）',
    },
    {
      id: 'green_slime',
      name: '绿色史莱姆',
      asset_id: 'enemy_green_slime',
      tags: ['slime', 'living'],
      strategy: 'slime_hop',
      stats: { hp: 24, speed: 38, touch_damage: 2, aggro_range_px: 200 },
      refs: ['D41', 'D42', 'P12', 'P17', 'P19'],
      note: '跳跃行为细节待确认（P17）；数值工程占位（P12/P19）',
    },
    {
      id: 'burrowing_worm',
      name: '地下蠕虫',
      asset_id: 'enemy_burrowing_worm',
      tags: ['worm', 'burrowing', 'living'],
      strategy: 'worm_crawl',
      stats: { hp: 36, speed: 44, touch_damage: 3, aggro_range_px: 220 },
      refs: ['D41', 'D42', 'P12', 'P19'],
      note: '钻地/出土行为与数值未定案（P12/P19）',
    },
    {
      id: 'peach_slime',
      name: '桃金史莱姆',
      asset_id: 'enemy_peach_slime',
      tags: ['special', 'slime', 'once_per_run'],
      strategy: 'slime_hop',
      stats: { hp: 70, speed: 42, touch_damage: 4, aggro_range_px: 240 },
      drop_id: 'yellow_peach_special_drop',
      unique: true,
      refs: ['D41', 'D42', 'P12', 'P18', 'P19'],
      note: '第一层每局唯一特殊怪，掉落黄桃；出现与战斗细节待 P18/P19',
    },
  ];
  return specs.map((spec) => {
    const entry: Entry = {
      id: spec.id,
      name: spec.name,
      asset_id: spec.asset_id,
      stats: {
        hp: spec.stats.hp,
        speed: spec.stats.speed,
        touch_damage: spec.stats.touch_damage,
      },
      physical: physicalPlaceholders(),
      elemental: elementalPlaceholders(),
      initial_state: initialStateZero(),
      collision: collisionCircle(8),
      tags: spec.tags,
      capabilities: {},
      resistance: {},
      behavior: {
        strategy_id: spec.strategy,
        params: {
          aggro_range_px: spec.stats.aggro_range_px,
          contact_interval_ms: contactIntervalMs,
          repath_interval_ms: repathIntervalMs,
        },
      },
      related_rules: [],
      certainty: 'tbd',
      tbd_refs: spec.refs,
      notes: `D41/D42 工程占位：hp ${spec.stats.hp} / 速度 ${spec.stats.speed} / 接触伤害 ${spec.stats.touch_damage} / 索敌 ${spec.stats.aggro_range_px}px / 接触间隔 ${contactIntervalMs}ms / 寻路缓存 ${repathIntervalMs}ms，不是设计定案，正式数值待 P12/P19。${spec.note}`,
    };
    if (spec.drop_id) entry.drop_id = spec.drop_id;
    if (spec.unique !== undefined) entry.unique_per_run = spec.unique;
    return entry;
  });
}

function buildBoss(): Entry {
  return {
    id: 'ancient_skeleton',
    name: '巨大骷髅',
    asset_id: 'boss_ancient_skeleton',
    stats: { hp: 360, speed: 0, touch_damage: 8 },
    physical: { ...physicalPlaceholders(), mass: 8 },
    elemental: elementalPlaceholders(),
    initial_state: initialStateZero(),
    collision: collisionRect(64, 64),
    tags: ['boss', 'undead', 'ancient'],
    capabilities: {},
    resistance: {},
    phases: [
      {
        id: 'phase_1',
        trigger: 'start',
        trigger_hp_ratio: 1,
        time_multiplier: 1,
        attack_ids: ['slam', 'sweep', 'spikes'],
      },
      {
        id: 'phase_2',
        trigger: 'hp_ratio <= 0.5',
        trigger_hp_ratio: 0.5,
        time_multiplier: 0.72,
        attack_ids: ['slam', 'sweep', 'spikes', 'sweep'],
      },
    ],
    attacks: [
      {
        id: 'slam',
        name: '重拳砸地（震波）',
        animation_id: 'fist_slam',
        damage: 14,
        impulse: 0,
        radius_px: 96,
        windup_ms: 650,
        active_ms: 260,
        recovery_ms: 700,
      },
      {
        id: 'sweep',
        name: '挥舞骨臂（横扫）',
        animation_id: 'arm_sweep',
        damage: 12,
        impulse: 0,
        radius_px: 116,
        windup_ms: 650,
        active_ms: 260,
        recovery_ms: 700,
      },
      {
        id: 'spikes',
        name: '召唤地刺（地面预警后钻出）',
        animation_id: 'spike_summon',
        damage: 16,
        impulse: 0,
        radius_px: 58,
        windup_ms: 650,
        active_ms: 260,
        recovery_ms: 700,
      },
    ],
    related_rules: [],
    certainty: 'tbd',
    tbd_refs: ['D08', 'D41', 'D42', 'P12', 'P19'],
    notes: 'D41/D42 工程占位：hp 360 / 接触伤害 8；预警 650ms / 生效 260ms / 恢复 700ms，阶段 2 半血触发且时间倍率 0.72；三招伤害、半径、冲量与阶段组合均不是设计定案，正式数值与场地待 P12/P19',
  };
}

function buildObjects(items: readonly Entry[]): Entry[] {
  const sizeById = new Map(OBJECT_ASSETS.map((asset) => [asset.id, asset]));
  const springShroom = items.find((entry) => entry.id === 'spring_shroom');
  const springPayload = springShroom?.['payload'] as Record<string, unknown> | undefined;
  const springImpulse = springPayload?.['spring_impulse'];
  if (typeof springImpulse !== 'number' || !Number.isFinite(springImpulse)) {
    throw new Error('spring_shroom 缺少结构化 spring_impulse，无法桥接场景弹簧');
  }

  return OBJECT_SPECS.map((spec) => {
    const asset = sizeById.get(spec.asset_id);
    if (!asset) throw new Error(`对象 ${spec.id} 缺素材尺寸`);
    const sandboxPlaceholder = spec.id === 'flammable_vine' || spec.id === 'spring';
    const entry: Entry = {
      id: spec.id,
      name: spec.name,
      category: spec.category,
      material: spec.material,
      asset_id: spec.asset_id,
      physical: {
        ...physicalPlaceholders(),
        anchored: spec.category === 'mechanism' || spec.category === 'gate',
        ...spec.physicalOverrides,
      },
      elemental: { ...elementalPlaceholders(), ...spec.elementalOverrides },
      initial_state: initialStateZero(),
      collision: collisionRect(asset.width, asset.height),
      tags: spec.tags,
      capabilities: spec.capabilities ?? {},
      resistance: {},
      related_rules: [],
      certainty: 'tbd',
      tbd_refs: sandboxPlaceholder
        ? ['D09', 'D23', 'P11', 'P12']
        : ['D09', 'P11', 'P12'],
      notes: sandboxPlaceholder
        ? '对象骨架：材质/尺寸按素材清单；藤蔓可燃性/锚定与弹簧组件参数为 D23 沙盒占位（P11、P12）'
        : '对象骨架：材质/尺寸按素材清单，路径为建议待 D09；数值 1/0 为工程占位（P11、P12）',
    };
    if (spec.component_id) entry.component_id = spec.component_id;
    if (spec.component_params) {
      entry.component_params =
        spec.id === 'spring'
          ? { spring_impulse: springImpulse, ...spec.component_params }
          : { ...spec.component_params };
    }
    if (spec.resource_amount !== undefined) entry.resource_amount = spec.resource_amount;
    return entry;
  });
}

function buildTerrain(): Entry[] {
  return TERRAIN_SPECS.map((spec) => ({
    id: spec.id,
    name: spec.name,
    category: 'terrain',
    asset_id: spec.asset_id,
    is_overlay: false,
    base_terrain_id: spec.id,
    walkable: spec.walkable,
    collides: spec.collides,
    swimmable: spec.swimmable,
    friction_multiplier: 1,
    physical: { ...physicalPlaceholders(), anchored: true },
    elemental: elementalPlaceholders(),
    initial_state: initialStateZero(),
    collision: collisionRect(16, 16),
    tags: [],
    capabilities: {},
    tileset: { asset_id: spec.asset_id, tile_width: 16, tile_height: 16, first_gid: spec.first_gid },
    related_rules: [],
    certainty: 'tbd',
    tbd_refs: ['D02', 'D08'],
    notes: '地形通行/碰撞已登记；摩擦与tile边角套为工程占位，视觉素材待 D02',
  }));
}

function buildForms(): Entry[] {
  return [
    {
      id: 'yellow_peach_form',
      name: '黄桃形态',
      source_item_id: 'yellow_peach',
      attack_override: null,
      end_conditions: ['持续时间与解除条件待确认（P10）'],
      stat_overrides: {},
      certainty: 'tbd',
      tbd_refs: ['P10'],
      notes: '食用黄桃后的形态覆盖；攻击变化与持续时间未定，不预设增伤/回血/加速',
    },
  ];
}

/** I13：通用补给兑换（supply_exchange_generic）随地图补给点一起删除，只保留黄桃唯一掉落。 */
function buildRewards(ruleIdByDesign: Map<string, string>): Entry[] {
  return [
    {
      id: 'yellow_peach_special_drop',
      name: '黄桃特殊掉落',
      kind: 'encounter_drop',
      items: [{ item_id: 'yellow_peach', count: 1 }],
      cost: [],
      guaranteed: true,
      max_per_run: 1,
      related_rule_id: ruleIdByDesign.get('R25'),
      certainty: 'tbd',
      tbd_refs: ['P02', 'P18'],
      notes: '第一层特殊怪每局唯一掉落；具体出现/保护策略待 P18',
    },
  ];
}

function buildLevels(): Record<string, DataFile> {
  const width = 64;
  const height = 36;
  const wallRow = '#'.repeat(width);
  const floorRow = `#${'.'.repeat(width - 2)}#`;
  const rows = [wallRow, ...Array.from({ length: height - 2 }, () => floorRow), wallRow];
  const grid = rows.map((row) => [...row]);
  const waterX = 45;
  const waterY = 6;
  const waterWidth = 3;
  const waterHeight = 3;
  for (let y = waterY; y < waterY + waterHeight; y += 1) {
    const row = grid[y];
    if (!row) throw new Error(`沙盒水面行越界：${y}`);
    for (let x = waterX; x < waterX + waterWidth; x += 1) row[x] = '~';
  }
  const cave: Entry = {
    id: 'cave_test',
    biome: 'cave',
    tile_size: 16,
    width_tiles: width,
    height_tiles: height,
    terrain_palette: { '#': 'wall', '.': 'ground', '~': 'deep_water' },
    rows: grid.map((row) => row.join('')),
    spawn: { x_tiles: 2, y_tiles: 2 },
    entry: { x_tiles: 2, y_tiles: 2 },
    exit: { x_tiles: width - 3, y_tiles: 2 },
    goal: null,
    object_placements: [],
    encounters: [],
    supply_points: [],
    random_points: [],
    initial_map_state: { terrain_overrides: [], timers: [] },
    certainty: 'tbd',
    tbd_refs: ['D11', 'D23'],
    notes: '本轮固定 64×36（1024×576）连通占位布局；45..47 × 6..8 为 D23 交互沙盒水面；真实 cave 布局待用户/策划提供（D11）',
  };
  return {
    'src/data/levels/cave.json': file([cave]),
    'src/data/levels/ocean.json': file([]),
    'src/data/levels/map_config.json': file([
      {
        id: 'cave_test_seed',
        kind: 'seed_policy',
        level_id: 'cave_test',
        fixed_seed: 20261120,
        certainty: 'tbd',
        tbd_refs: ['D11'],
        notes: '演示用固定种子；真实关卡地图方案与随机池待地图设计（D11）',
      },
    ]),
  };
}

function buildAcceptance(dump: DesignDump): AcceptanceRow[] {
  const sheet = loadSheet(dump, '验收场景');
  return sheet.rows.map((row) => {
    const id = requireText(row, '场景ID', '验收场景');
    const ruleIds = [...new Set(text(row, '规则ID').match(/R\d{2}/g) ?? [])];
    return {
      id,
      rule_ids: ruleIds,
      operation: text(row, '操作/前置'),
      expected: text(row, '预期结果'),
      status: text(row, '执行状态'),
    };
  });
}

function buildMatrix(dump: DesignDump): MatrixRow[] {
  const sheet = loadSheet(dump, '交互矩阵');
  return sheet.rows.map((row) => {
    const cells = sheet.header.map((key) => text(row, key));
    const id = cells[0] ?? '';
    return {
      id,
      cells,
      rule_ids: [...new Set(cells.join(' ').match(/R\d{2}/g) ?? [])].sort(),
    };
  });
}

/**
 * I31：在 Excel 道具行之后追加源码补充定义（src/config/supplementaryItems.ts），ID 冲突直接报错。
 * 补充定义只追加，不会覆盖或改写 Excel 行。
 */
export function withSupplementaryItems(
  excelItems: readonly Entry[],
  supplementary: readonly object[] = SUPPLEMENTARY_ITEM_DEFINITIONS,
): Entry[] {
  const ids = new Set(excelItems.map((entry) => String(entry.id)));
  const appended: Entry[] = [];
  for (const raw of supplementary) {
    const entry = JSON.parse(JSON.stringify(raw)) as Entry;
    const id = String(entry.id);
    if (ids.has(id)) throw new Error(`补充道具 ${id} 与 Excel 道具行重复`);
    ids.add(id);
    appended.push(entry);
  }
  return [...excelItems, ...appended];
}

/** 生成器会输出的对象定义 ID（供测试锁定 I13 删除结果）。 */
export function generatedObjectIds(): string[] {
  return OBJECT_SPECS.map((spec) => spec.id);
}

/** 生成器会输出的奖励定义 ID。 */
export function generatedRewardIds(): string[] {
  return buildRewards(new Map([['R25', 'r25_unique_special_drop']])).map((entry) => String(entry.id));
}

/** 生成结果不得包含已删除的补给对象/奖励。 */
export function removedIdsStillGenerated(): string[] {
  const objects = new Set(generatedObjectIds());
  const rewards = new Set(generatedRewardIds());
  return [
    ...REMOVED_OBJECT_IDS.filter((id) => objects.has(id)),
    ...REMOVED_REWARD_IDS.filter((id) => rewards.has(id)),
  ];
}

export function buildFromDesign(dump: DesignDump): BuiltDesignData {
  const ruleIdByDesign = new Map<string, string>();
  const rules = buildRules(dump, ruleIdByDesign);
  const attributes = buildAttributes(dump);
  const states = buildStates(dump);
  const { items, weapons } = buildItemsAndWeapons(dump, ruleIdByDesign);
  const itemIds = items.map((entry) => String(entry.id));
  const weaponIds = weapons.map((entry) => String(entry.id));
  const objectIds = OBJECT_SPECS.map((spec) => spec.id);
  // Excel「道具总表」仍是 13 条道具行；正式设计 1.1 新增的回血药剂来自源码结构化补充定义（I31）。
  if (itemIds.length !== 13) throw new Error(`Excel 道具行应为 13 条，实际 ${itemIds.length}`);
  if (weaponIds.length !== 2) throw new Error(`武器应为 2 条，实际 ${weaponIds.length}`);
  if (objectIds.length !== 22) throw new Error(`对象应为 22 条（I13 删除 supply_station），实际 ${objectIds.length}`);
  const allItems = withSupplementaryItems(items);
  if (allItems.length !== 14) throw new Error(`道具应为 13 条 Excel 行 + 1 条补充定义 = 14 条，实际 ${allItems.length}`);
  if (EFFECT_ASSETS.length !== 30) throw new Error(`特效素材应为 30 条，实际 ${EFFECT_ASSETS.length}`);

  const files = {
    ...buildAssets(itemIds, weaponIds),
    'src/data/gameplay/player.json': file([buildPlayer()]),
    'src/data/gameplay/items.json': file(allItems),
    'src/data/gameplay/weapons.json': file(weapons),
    'src/data/gameplay/enemies.json': file(buildEnemies()),
    'src/data/gameplay/bosses.json': file([buildBoss()]),
    'src/data/gameplay/objects.json': file(buildObjects(items)),
    'src/data/gameplay/terrain.json': file(buildTerrain()),
    'src/data/gameplay/forms.json': file(buildForms()),
    'src/data/gameplay/rewards.json': file(buildRewards(ruleIdByDesign)),
    'src/data/interaction/attributes.json': file(attributes),
    'src/data/interaction/states.json': file(states),
    'src/data/interaction/rules.json': file(rules),
    'src/data/interaction/globals.json': file([]),
    ...buildLevels(),
  };
  if (Object.keys(files).length !== 25) throw new Error(`数据文件应为 25 个，实际 ${Object.keys(files).length}`);
  return { files, acceptance: buildAcceptance(dump), matrix: buildMatrix(dump) };
}

export function renderAcceptanceDoc(rows: AcceptanceRow[]): string {
  const lines = [
    '# 验收追踪',
    '',
    '> 由 `scripts/run-pipeline.ts` 从 `docs/物品清单.xlsx` 的「验收场景」生成。初始状态全部为设计验收用例，未运行前禁止标记“通过”。',
    '',
    '| 场景 | 规则 | 操作/前置 | 预期结果 | 状态 | 最后运行时间 |',
    '|---|---|---|---|---|---|',
  ];
  for (const row of rows) {
    const esc = (value: string) => value.replace(/\|/g, '\\|').replace(/\n/g, ' ');
    lines.push(
      `| ${row.id} | ${row.rule_ids.join('; ')} | ${esc(row.operation)} | ${esc(row.expected)} | ${esc(row.status)} |  |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

export function snapshotRuleDesign(rules: readonly unknown[]): RuleDesignSnapshot[] {
  const asString = (value: unknown): string => (typeof value === 'string' ? value : '');
  return rules.map((raw) => {
    const entry = raw as Record<string, unknown>;
    return {
      id: asString(entry.id),
      design_rule_id: asString(entry.design_rule_id),
      name: asString(entry.name),
      design_events: asString(entry.design_events),
      design_source: asString(entry.design_source),
      design_target: asString(entry.design_target),
      design_conditions: asString(entry.design_conditions),
      design_result: asString(entry.design_result),
      design_dedup: asString(entry.design_dedup),
      certainty: asString(entry.certainty),
      tbd_refs: Array.isArray(entry.tbd_refs) ? entry.tbd_refs.map(asString) : [],
    };
  });
}

export function renderRulesMatrixFixture(
  matrix: MatrixRow[],
  acceptance: AcceptanceRow[],
  rules: readonly unknown[],
): string {
  return [
    "import type { AcceptanceRow, MatrixRow, RuleDesignSnapshot } from '../../src/config/buildFromDesign';",
    '',
    '/** 由 scripts/run-pipeline.ts 从 docs/物品清单.xlsx 生成，请勿手改。 */',
    `export const RULE_MATRIX: MatrixRow[] = ${JSON.stringify(matrix, null, 2)};`,
    '',
    `export const ACCEPTANCE_ROWS: AcceptanceRow[] = ${JSON.stringify(acceptance, null, 2)};`,
    '',
    `export const RULE_DESIGN_SNAPSHOT: RuleDesignSnapshot[] = ${JSON.stringify(snapshotRuleDesign(rules), null, 2)};`,
    '',
  ].join('\n');
}