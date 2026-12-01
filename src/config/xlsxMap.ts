import type { Certainty } from '../types/common';
import type {
  Capabilities,
  ItemCategory,
  ItemPayload,
  Physical,
  UseMode,
} from '../types/gameplay';
import { ITEM_PAYLOAD_KEYS } from '../types/gameplay';
import type { RuleEvent, StateChannel } from '../types/interaction';

export const TBD_KEYWORDS = ['待确认', '待定', '未定'] as const;
export const SUGGESTED_KEYWORDS = ['建议'] as const;
export const CONFIRMED_KEYWORDS = ['确认'] as const;

export interface CertaintyParseResult {
  certainty: Certainty;
  error: string | null;
}

/**
 * 顺序判定：tbd 关键词优先，其次建议，再其次必须显式出现"确认"才算 confirmed。
 * 三段都不命中返回错误——否则将来改表或误填一格散文，就会被静默归成 confirmed。
 */
export function parseCertainty(rawText: string): CertaintyParseResult {
  const text = rawText.trim();
  if (text.length === 0) return { certainty: 'confirmed', error: '确定性文本为空' };
  for (const keyword of TBD_KEYWORDS) {
    if (text.includes(keyword)) return { certainty: 'tbd', error: null };
  }
  for (const keyword of SUGGESTED_KEYWORDS) {
    if (text.includes(keyword)) return { certainty: 'suggested', error: null };
  }
  for (const keyword of CONFIRMED_KEYWORDS) {
    if (text.includes(keyword)) return { certainty: 'confirmed', error: null };
  }
  return { certainty: 'confirmed', error: `确定性文本没有可判定关键词：${rawText}` };
}

export function certaintyFromText(rawText: string): Certainty {
  const parsed = parseCertainty(rawText);
  if (parsed.error) throw new Error(`${parsed.error}: ${rawText}`);
  return parsed.certainty;
}

const SNAKE_FRAGMENT = /^[a-z0-9_]+$/;
const PAREN_PATTERN = /[（(]([^（()）]*)[)）]/g;

export interface TokenizeResult {
  tokens: string[];
  /** 逐字保留的自然语言片段（含被剥出的括注）。 */
  notes: string[];
}

/**
 * 设计列词法归一：切分 → 剥括注 → 非 snake_case 片段整体进 notes（不查表、不报未知）
 * → 只有纯 ASCII snake_case 片段才参与查表。
 */
export function tokenizeDesignCell(rawText: string): TokenizeResult {
  const tokens: string[] = [];
  const notes: string[] = [];
  for (const rawFragment of rawText.split(/[;；]/)) {
    const fragment = rawFragment.trim();
    if (fragment.length === 0) continue;
    let withoutParens = fragment;
    PAREN_PATTERN.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = PAREN_PATTERN.exec(fragment)) !== null) {
      const inner = (match[1] ?? '').trim();
      if (inner.length > 0) notes.push(inner);
    }
    withoutParens = withoutParens.replace(PAREN_PATTERN, '').trim();
    if (withoutParens.length === 0) continue;
    if (SNAKE_FRAGMENT.test(withoutParens)) {
      tokens.push(withoutParens);
    } else {
      notes.push(withoutParens);
    }
  }
  return { tokens, notes };
}

export const CAPABILITY_TOKENS = [
  'pushable',
  'springable',
  'launchable',
  'grappleable',
  'heat_carrier',
  'rotatable',
] as const;

export const TAG_TOKENS = [
  'fragile',
  'detonatable',
  'retained',
  'weapon',
  'impact_source',
  'tether_source',
] as const;

/** 来源标签列（道具总表第 6 列）白名单，全部落 tags。 */
export const SOURCE_TAG_TOKENS = [
  'bottle',
  'device',
  'tool',
  'rolling_object',
  'weapon',
  'special',
  'heat_source',
  'cold_source',
  'wind_source',
  'oil_source',
  'water_source',
  'attraction_source',
  'tether_source',
  'impact_source',
  'repulsion_source',
  'form_source',
  'explosive',
  'spring',
  'launcher',
] as const;

export type TokenDisposition = 'capability' | 'tag' | 'physical' | 'use_mode';

/** 第 14 列 token 归属；实际出现的 12 个之外，retained/weapon 保留映射来源。 */
export const CAPABILITY_COLUMN_DISPOSITION: Readonly<Record<string, TokenDisposition>> = {
  pushable: 'capability',
  springable: 'capability',
  launchable: 'capability',
  grappleable: 'capability',
  heat_carrier: 'capability',
  rotatable: 'capability',
  fragile: 'tag',
  detonatable: 'tag',
  retained: 'tag',
  weapon: 'tag',
  impact_source: 'tag',
  tether_source: 'tag',
  anchored: 'physical',
  consumable: 'use_mode',
};

export class UnknownDesignTokenError extends Error {
  constructor(
    readonly token: string,
    readonly column: string,
  ) {
    super(`未知设计 token ${token}（列：${column}）`);
    this.name = 'UnknownDesignTokenError';
  }
}

export function dispositionOf(token: string, column: string): TokenDisposition {
  const found = CAPABILITY_COLUMN_DISPOSITION[token];
  if (!found) throw new UnknownDesignTokenError(token, column);
  return found;
}

export function assertSourceTag(token: string): void {
  if (!(SOURCE_TAG_TOKENS as readonly string[]).includes(token)) {
    throw new UnknownDesignTokenError(token, '来源标签');
  }
}

export function dedupeSorted(...groups: string[][]): string[] {
  return [...new Set(groups.flat())].sort();
}

export const CATEGORY_BY_ZH: Readonly<Record<string, ItemCategory>> = {
  瓶子: 'bottle',
  功能: 'functional',
  武器: 'weapon',
  特殊: 'special',
};

export const USE_MODE_KEYWORDS: ReadonlyArray<{ mode: UseMode; keywords: readonly string[] }> = [
  { mode: 'throw', keywords: ['投掷', '投出'] },
  { mode: 'place', keywords: ['放置'] },
  { mode: 'attract', keywords: ['吸引'] },
  { mode: 'tether', keywords: ['拉拽'] },
  { mode: 'consume', keywords: ['食用'] },
];

export function useModeFromText(rawText: string): UseMode {
  const matched = USE_MODE_KEYWORDS.filter((entry) =>
    entry.keywords.some((keyword) => rawText.includes(keyword)),
  ).map((entry) => entry.mode);
  const unique = [...new Set(matched)];
  if (unique.length !== 1) {
    throw new Error(`使用方式无法唯一归一（命中 ${unique.length} 个）：${rawText}`);
  }
  return unique[0] as UseMode;
}

export interface DesignRow {
  id: string;
  cells: Record<string, string>;
}

export const PHYSICAL_COLUMNS: ReadonlyArray<{
  header: string;
  field: PhysicalKey;
  kind: 'number' | 'boolean';
}> = [
  { header: '质量_游戏单位', field: 'mass', kind: 'number' },
  { header: '摩擦衰减_每秒', field: 'friction', kind: 'number' },
  { header: '反弹比例', field: 'restitution', kind: 'number' },
  { header: '起动冲量门槛', field: 'push_resistance', kind: 'number' },
  { header: '固定实体_0否1是', field: 'anchored', kind: 'boolean' },
  { header: '磁力响应', field: 'magnetic_response', kind: 'number' },
  { header: '冲击触发门槛_游戏冲量', field: 'impact_threshold', kind: 'number' },
];

export type PhysicalKey = keyof Physical;
export type NumericPhysicalKey = Exclude<PhysicalKey, 'anchored' | 'durability'>;

export const ELEMENTAL_COLUMNS: ReadonlyArray<{ header: string; key: string }> = [
  { header: '热容量', key: 'heat_capacity' },
  { header: '本体可燃性', key: 'flammability' },
  { header: '保热系数', key: 'heat_retention' },
  { header: '受风系数', key: 'wind_exposure' },
];

export const INITIAL_STATE_COLUMNS: ReadonlyArray<{ header: string; key: string }> = [
  { header: '初始温度', key: 'temperature' },
  { header: '初始潮湿度', key: 'wetness' },
];

/** xlsx 无对应列，按 0 缺省落库，登记 实现差异清单.md。 */
export const INITIAL_STATE_ZERO_DEFAULTS = ['oil_amount', 'surface_heat'] as const;

export const RETAINED_TAG_COLUMN = '保留在场景';
export const GRAPPLE_ANCHOR_COLUMN = '可作抓钩固定端';

export interface DualSourcePair {
  field: string;
  designToken: string;
  sheet: '物理属性' | '元素与能力';
  column: string;
}

/** 布尔能力的两个来源；字段映射明文指定结构化列为准。 */
export const DUAL_SOURCE_PAIRS: readonly DualSourcePair[] = [
  { field: 'capabilities.launchable', designToken: 'launchable', sheet: '物理属性', column: '可发射' },
  { field: 'capabilities.springable', designToken: 'springable', sheet: '物理属性', column: '可弹起' },
  { field: 'physical.anchored', designToken: 'anchored', sheet: '物理属性', column: '固定实体_0否1是' },
  {
    field: 'capabilities.heat_carrier',
    designToken: 'heat_carrier',
    sheet: '元素与能力',
    column: '可携热',
  },
];

export interface MappingIssue {
  level: 'error' | 'warning';
  id: string;
  message: string;
  tbd_ref?: string;
}

export interface MappedItemCore {
  id: string;
  tags: string[];
  capabilities: Capabilities;
  physical: Physical;
  use_speed?: number;
  use_range_px?: number;
  notes: string[];
  issues: MappingIssue[];
}

function toBool(cell: string | undefined): boolean | null {
  const text = (cell ?? '').trim();
  if (text === '1') return true;
  if (text === '0') return false;
  return null;
}

function toNumber(cell: string | undefined): number | null {
  const text = (cell ?? '').trim();
  if (text.length === 0) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

const PAYLOAD_FIELD_ALIASES = {
  heat: 'heat',
  fuel: 'fuel',
  cold: 'cold',
  water_dose: 'water_dose',
  oil_dose: 'oil_dose',
  impulse: 'impulse',
  blast_impulse: 'blast_impulse',
  spring_impulse: 'spring_impulse',
  tether_force: 'tether_force',
  radial_impulse: 'radial_impulse',
  launch_speed: 'launch_speed',
  radius: 'radius_px',
  length: 'length_px',
  life: 'duration_ms',
} as const satisfies Record<string, (typeof ITEM_PAYLOAD_KEYS)[number]>;

const PAYLOAD_IGNORED_KEYS = new Set(['form_override']);
const PAYLOAD_TOKEN = /^([a-z_]+)(<=|=)([0-9]+(?:\.[0-9]+)?)(px|s|ms)?$/;

export interface PayloadParseResult {
  payload?: ItemPayload;
  issues: MappingIssue[];
}

/** 只解析结构化列；notes/散文不进入这里，未知 token 明确报错。 */
export function parsePayloadText(rawText: string, id: string): PayloadParseResult {
  const issues: MappingIssue[] = [];
  const values = new Map<(typeof ITEM_PAYLOAD_KEYS)[number], number | boolean>();
  for (const fragment of rawText.split(/[;；]/)) {
    const token = fragment.trim();
    if (token.length === 0) continue;
    if (token === 'attraction') {
      values.set('attraction', true);
      continue;
    }
    const match = PAYLOAD_TOKEN.exec(token);
    if (!match) {
      const key = token.split('=')[0]?.trim() ?? '';
      if (PAYLOAD_IGNORED_KEYS.has(key)) continue;
      issues.push({ level: 'error', id, message: `无法解析结构化载荷：${token}` });
      continue;
    }
    const key = match[1] ?? '';
    const op = match[2] ?? '';
    const value = Number(match[3]);
    const unit = match[4];
    if (key === 'surface_heat' && op === '<=') {
      if (values.has('surface_heat_max')) {
        issues.push({ level: 'error', id, message: '载荷字段重复：surface_heat_max' });
      }
      values.set('surface_heat_max', value);
      continue;
    }
    if (PAYLOAD_IGNORED_KEYS.has(key)) continue;
    const field = PAYLOAD_FIELD_ALIASES[key as keyof typeof PAYLOAD_FIELD_ALIASES];
    if (!field) {
      issues.push({ level: 'error', id, message: `未登记的载荷字段：${key}` });
      continue;
    }
    let normalized = value;
    if (field === 'radius_px' || field === 'length_px') {
      if (unit !== 'px') {
        issues.push({ level: 'error', id, message: `${key} 必须带 px 单位：${token}` });
        continue;
      }
    } else if (field === 'duration_ms') {
      if (unit === 's') normalized = value * 1000;
      else if (unit !== 'ms') {
        issues.push({ level: 'error', id, message: `${key} 必须带 s/ms 单位：${token}` });
        continue;
      }
    } else if (unit !== undefined) {
      issues.push({ level: 'error', id, message: `${key} 不应带单位：${token}` });
      continue;
    }
    if (values.has(field)) {
      issues.push({ level: 'error', id, message: `载荷字段重复：${field}` });
      continue;
    }
    values.set(field, normalized);
  }

  if (values.size === 0) return { issues };
  const payload: Partial<ItemPayload> = {};
  for (const field of ITEM_PAYLOAD_KEYS) {
    if (values.has(field)) {
      (payload as Record<string, number | boolean>)[field] = values.get(field) as number | boolean;
    }
  }
  return { payload: payload as ItemPayload, issues };
}

export interface ItemRowInput {
  id: string;
  useText: string;
  sourceTagsText: string;
  statePayloadText: string;
  capabilitiesText: string;
  certaintyText: string;
  physicalCells: Record<string, string>;
  elementalCells: Record<string, string>;
  extraTbdRefs: string[];
  /** 物理属性「数值说明_全部建议」原文。 */
  physicalNoteText?: string;
  /** 元素与能力「使用释放载荷_建议」原文。 */
  payloadHintText?: string;
  /** 元素与能力「语义与待定项」原文。 */
  semanticsText?: string;
}

export interface MappedItemRow extends MappedItemCore {
  certainty: Certainty;
  tbd_refs: string[];
  use_mode: UseMode;
  payload?: ItemPayload;
  elemental: Record<string, number>;
  initial_state: Record<string, number>;
  /** 道具总表第 7 列原文，逐字保留，永不解析。 */
  design_state_payload: string;
}

const ELEMENTAL_KEY_BY_HEADER: Readonly<Record<string, string>> = Object.fromEntries(
  ELEMENTAL_COLUMNS.map((column) => [column.header, column.key]),
);

const INITIAL_STATE_KEY_BY_HEADER: Readonly<Record<string, string>> = Object.fromEntries(
  INITIAL_STATE_COLUMNS.map((column) => [column.header, column.key]),
);

interface TokenColumnMapping {
  notes: string[];
  /** 来源标签列 token（全部落 tags）。 */
  sourceTagTokens: string[];
  /** 能力列归一后仍属于 tags 的 token。 */
  designTags: string[];
  capabilities: Capabilities;
  anchoredFromDesign: boolean | null;
  useModeFromDesign: UseMode | null;
  capabilityTokenList: string[];
  issues: MappingIssue[];
}

/** 第 6 列与第 14 列的公共词法归一；道具与武器两行必须走同一套规则，否则两处实现会慢慢漂移。 */
export function mapTokenColumns(
  id: string,
  sourceTagsText: string,
  capabilitiesText: string,
): TokenColumnMapping {
  const issues: MappingIssue[] = [];
  const notes: string[] = [];

  const sourceTags = tokenizeDesignCell(sourceTagsText);
  for (const token of sourceTags.tokens) {
    try {
      assertSourceTag(token);
    } catch (error) {
      issues.push({
        level: 'error',
        id,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  notes.push(...sourceTags.notes);

  const capabilityTokens = tokenizeDesignCell(capabilitiesText);
  notes.push(...capabilityTokens.notes);

  const capabilities: Capabilities = {};
  const designTags: string[] = [];
  let anchoredFromDesign: boolean | null = null;
  let useModeFromDesign: UseMode | null = null;

  for (const token of capabilityTokens.tokens) {
    let disposition: TokenDisposition;
    try {
      disposition = dispositionOf(token, '能力');
    } catch (error) {
      issues.push({
        level: 'error',
        id,
        message: error instanceof Error ? error.message : String(error),
      });
      continue;
    }
    if (disposition === 'capability') {
      capabilities[token as keyof Capabilities] = true;
    } else if (disposition === 'tag') {
      designTags.push(token);
    } else if (disposition === 'physical') {
      anchoredFromDesign = true;
    } else {
      useModeFromDesign = 'consume';
    }
  }

  return {
    notes,
    sourceTagTokens: sourceTags.tokens,
    designTags,
    capabilities,
    anchoredFromDesign,
    useModeFromDesign,
    capabilityTokenList: capabilityTokens.tokens,
    issues,
  };
}

/**
 * 单个道具行的设计→运行映射。结构化列（物理属性/元素与能力）优先于道具总表
 * 第 14 列的自然语言 token：结构化列为 true 而能力列未列时按结构化列取值；
 * 结构化列为 false 但能力列出现 token 时仍 error，防止能力列单方面扩权。
 */
export function mapItemRow(input: ItemRowInput): MappedItemRow {
  const issues: MappingIssue[] = [];
  const notes: string[] = [];

  const certaintyParsed = parseCertainty(input.certaintyText);
  if (certaintyParsed.error) {
    issues.push({ level: 'error', id: input.id, message: certaintyParsed.error });
  }
  notes.push(input.certaintyText);
  // 第 7 列既逐字留在专用字段，也进 notes：notes 是给人核对设计原文的地方。
  notes.push(input.statePayloadText);
  for (const prose of [input.physicalNoteText, input.payloadHintText, input.semanticsText]) {
    if (prose !== undefined && prose.trim().length > 0) notes.push(prose);
  }

  const tokens = mapTokenColumns(input.id, input.sourceTagsText, input.capabilitiesText);
  notes.push(...tokens.notes);
  issues.push(...tokens.issues);
  const { capabilities, designTags } = tokens;
  const physicalAnchoredFromDesign = tokens.anchoredFromDesign;
  const useModeFromDesign = tokens.useModeFromDesign;


  const physical: Physical = {
    mass: 0,
    friction: 0,
    restitution: 0,
    push_resistance: 0,
    static_resistance: 0,
    magnetic_response: 0,
    anchored: false,
    impact_threshold: 0,
  };
  let hasPhysicalRow = false;
  for (const column of PHYSICAL_COLUMNS) {
    const cell = input.physicalCells[column.header];
    if (column.kind === 'boolean') {
      const value = toBool(cell);
      if (value !== null) {
        hasPhysicalRow = true;
        if (column.field === 'anchored') physical.anchored = value;
      }
    } else {
      const value = toNumber(cell);
      if (value !== null) {
        hasPhysicalRow = true;
        physical[column.field as NumericPhysicalKey] = value;
      }
    }
  }

  for (const pair of DUAL_SOURCE_PAIRS) {
    const structuredCell =
      pair.sheet === '物理属性' ? input.physicalCells[pair.column] : input.elementalCells[pair.column];
    const structured = toBool(structuredCell);
    const fromDesignToken = tokens.capabilityTokenList.includes(pair.designToken);
    if (structured === null) {
      if (fromDesignToken) {
        issues.push({
          level: 'error',
          id: input.id,
          message: `${pair.field} 只在能力列出现，结构化表缺 ${pair.column} 值`,
        });
      }
      continue;
    }
    if (structured === false && fromDesignToken) {
      issues.push({
        level: 'error',
        id: input.id,
        message: `双源冲突 ${pair.field}：结构化列=false，能力列=true`,
      });
    }
    applyDualSourceField(physical, capabilities, pair.field, structured);
  }

  if (physicalAnchoredFromDesign !== null && !hasPhysicalRow) {
    issues.push({
      level: 'error',
      id: input.id,
      message: '能力列出现 anchored，但物理属性表整行缺失',
    });
  }

  const retained = toBool(input.physicalCells[RETAINED_TAG_COLUMN]);
  if (retained === null) {
    issues.push({ level: 'error', id: input.id, message: `缺少 ${RETAINED_TAG_COLUMN} 列值` });
  } else if (retained) {
    designTags.push('retained');
  }
  if (physical.mass <= 0) {
    issues.push({ level: 'error', id: input.id, message: 'physical.mass 必须大于 0' });
  }
  const misplaced = designTags.filter(
    (tag) =>
      (CAPABILITY_TOKENS as readonly string[]).includes(tag) ||
      CAPABILITY_COLUMN_DISPOSITION[tag] === 'physical' ||
      CAPABILITY_COLUMN_DISPOSITION[tag] === 'use_mode',
  );
  if (misplaced.length > 0) {
    issues.push({
      level: 'error',
      id: input.id,
      message: `布尔能力/使用方式被错误归入 tags：${misplaced.join(', ')}`,
    });
  }

  const elemental: Record<string, number> = {};
  for (const [header, key] of Object.entries(ELEMENTAL_KEY_BY_HEADER)) {
    const value = toNumber(input.elementalCells[header]);
    if (value === null) {
      issues.push({ level: 'error', id: input.id, message: `元素表缺少 ${header}` });
      continue;
    }
    elemental[key] = value;
  }

  const initialState: Record<string, number> = {};
  for (const [header, key] of Object.entries(INITIAL_STATE_KEY_BY_HEADER)) {
    const value = toNumber(input.elementalCells[header]);
    if (value === null) {
      issues.push({ level: 'error', id: input.id, message: `元素表缺少 ${header}` });
      continue;
    }
    initialState[key] = value;
  }
  for (const key of INITIAL_STATE_ZERO_DEFAULTS) initialState[key] = 0;

  let useMode: UseMode;
  try {
    useMode = useModeFromText(input.useText);
  } catch (error) {
    issues.push({
      level: 'error',
      id: input.id,
      message: error instanceof Error ? error.message : String(error),
    });
    useMode = 'throw';
  }
  if (useModeFromDesign !== null && useModeFromDesign !== useMode) {
    issues.push({
      level: 'error',
      id: input.id,
      message: `consumable token 与使用方式列冲突：${useModeFromDesign} vs ${useMode}`,
    });
  }

  const speed = toNumber(input.physicalCells['速度_px每秒']);
  const range = toNumber(input.physicalCells['射程_px']);
  if (speed === null || range === null) {
    issues.push({ level: 'error', id: input.id, message: '缺少速度/射程列' });
  }

  const grappleAnchor = toBool(input.physicalCells[GRAPPLE_ANCHOR_COLUMN]);
  if (grappleAnchor === null) {
    issues.push({
      level: 'error',
      id: input.id,
      message: `缺少 ${GRAPPLE_ANCHOR_COLUMN} 列值`,
    });
  } else if (grappleAnchor) {
    capabilities.grapple_anchor = true;
  }

  const tbd_refs = [...new Set(input.extraTbdRefs)].sort();
  if (certaintyParsed.certainty === 'tbd' && tbd_refs.length === 0) {
    issues.push({ level: 'error', id: input.id, message: 'certainty=tbd 但没有任何 tbd_refs' });
  }

  const payloadParsed = parsePayloadText(input.payloadHintText ?? '', input.id);
  issues.push(...payloadParsed.issues);

  return {
    id: input.id,
    certainty: certaintyParsed.certainty,
    tbd_refs,
    use_mode: useMode,
    ...(payloadParsed.payload === undefined ? {} : { payload: payloadParsed.payload }),
    tags: dedupeSorted(tokens.sourceTagTokens, designTags),
    capabilities,
    physical,
    elemental,
    initial_state: initialState,
    use_speed: speed ?? 0,
    use_range_px: range ?? 0,
    design_state_payload: input.statePayloadText,
    notes,
    issues,
  };
}

function applyDualSourceField(
  physical: Physical,
  capabilities: Capabilities,
  field: string,
  value: boolean,
): void {
  if (field === 'physical.anchored') {
    physical.anchored = value;
    return;
  }
  const key = field.split('.')[1] as keyof Capabilities;
  capabilities[key] = value;
  if (!value) delete capabilities[key];
}

export interface WeaponRowInput {
  id: string;
  sourceTagsText: string;
  statePayloadText: string;
  capabilitiesText: string;
  certaintyText: string;
  /** 物理属性表里武器只填了 射程_px / 速度_px每秒 / 冲击触发门槛。 */
  physicalCells: Record<string, string>;
  extraTbdRefs: string[];
  physicalNoteText?: string;
  payloadHintText?: string;
  semanticsText?: string;
}

export interface WeaponAttackSuggestion {
  mode: 'melee' | 'projectile';
  base_damage: number;
  impulse: number;
  interval_ms: number;
  /** 元素与能力#列7 使用释放载荷_建议 原文；数值不允许程序解析散文。 */
  source_quote: string;
}

/**
 * 武器没有任何结构化数值列（物理属性/元素与能力两行整格为空），设计只在
 * 数值说明与使用释放载荷两格给了散文建议。这里逐条手工登记出处；
 * interval_ms 文档未给（P08 攻击节奏待确认），属本工程自定占位。
 */
export const WEAPON_ATTACK_SUGGESTIONS: Readonly<Record<string, WeaponAttackSuggestion>> = {
  pistol: {
    mode: 'projectile',
    base_damage: 8,
    impulse: 30,
    interval_ms: 400,
    source_quote: 'base_damage=8;impulse=30',
  },
  knife: {
    mode: 'melee',
    base_damage: 10,
    impulse: 60,
    interval_ms: 350,
    source_quote: 'base_damage=10;impulse=60',
  },
};

export interface MappedWeaponRow {
  id: string;
  certainty: Certainty;
  tbd_refs: string[];
  tags: string[];
  capabilities: Capabilities;
  design_state_payload: string;
  attack: WeaponAttackSuggestion & { range_px: number; projectile_speed: number };
  notes: string[];
  issues: MappingIssue[];
}

/**
 * 武器行映射：不生成 physical/elemental/initial_state——两张表里武器整行为空，
 * "武器装备本体不参与场景物理"是数值说明列原话。
 */
export function mapWeaponRow(input: WeaponRowInput): MappedWeaponRow {
  const notes: string[] = [input.certaintyText, input.statePayloadText];
  for (const prose of [input.physicalNoteText, input.payloadHintText, input.semanticsText]) {
    if (prose !== undefined && prose.trim().length > 0) notes.push(prose);
  }

  const tokens = mapTokenColumns(input.id, input.sourceTagsText, input.capabilitiesText);
  notes.push(...tokens.notes);
  const issues: MappingIssue[] = [...tokens.issues];

  const certaintyParsed = parseCertainty(input.certaintyText);
  if (certaintyParsed.error) {
    issues.push({ level: 'error', id: input.id, message: certaintyParsed.error });
  }

  for (const token of tokens.capabilityTokenList) {
    const disposition = CAPABILITY_COLUMN_DISPOSITION[token];
    if (disposition === 'physical' || disposition === 'use_mode') {
      issues.push({
        level: 'error',
        id: input.id,
        message: `武器能力列出现 ${disposition} 归属的 token：${token}`,
      });
    }
  }

  const suggestion = WEAPON_ATTACK_SUGGESTIONS[input.id];
  if (!suggestion) {
    issues.push({
      level: 'error',
      id: input.id,
      message: '武器缺少登记过的攻击建议，散文数值不允许由程序解析',
    });
  }

  return {
    id: input.id,
    // 弹药与攻击节奏（P08）未定案，武器条目一律标 tbd；第 12 列原文仍完整留在 notes。
    certainty: 'tbd',
    tbd_refs: [...new Set([...input.extraTbdRefs, 'P08'])].sort(),
    tags: dedupeSorted(tokens.sourceTagTokens, tokens.designTags),
    capabilities: tokens.capabilities,
    design_state_payload: input.statePayloadText,
    attack: {
      ...(suggestion ?? {
        mode: 'melee' as const,
        base_damage: 0,
        impulse: 0,
        interval_ms: 0,
        source_quote: '',
      }),
      range_px: toNumber(input.physicalCells['射程_px']) ?? 0,
      projectile_speed: toNumber(input.physicalCells['速度_px每秒']) ?? 0,
    },
    notes,
    issues,
  };
}

export const STATE_CHANNEL_ALIASES: Readonly<Record<string, StateChannel>> = {  thermal: 'thermal',
  movement_modifier: 'movement_modifier',
  coating: 'coating',
  payload: 'payload',
  motion: 'motion',
  lifecycle: 'lifecycle',
  device: 'device',
  form: 'form',
  feedback: 'feedback',
  'feedback/status': 'feedback',
};

export function normalizeStateChannel(raw: string): StateChannel | null {
  return STATE_CHANNEL_ALIASES[raw.trim()] ?? null;
}

/** xlsx 状态表把三个设备状态写在同一行，拆分后总数为 16。 */
export const SPLIT_STATE_ROWS: Readonly<Record<string, string[]>> = {
  'aiming/locked/loaded': ['aiming', 'locked', 'loaded'],
};

export const EXPECTED_STATE_IDS = [
  'burning',
  'frozen',
  'slowed',
  'wet',
  'oiled',
  'heat_attached',
  'airborne',
  'armed',
  'resting_pending',
  'triggered',
  'scalded',
  'broken',
  'aiming',
  'locked',
  'loaded',
  'transformed',
] as const;

export const EVENT_TOKEN_ALIASES: Readonly<Record<string, RuleEvent>> = {
  use: 'use',
  projectile_hit: 'projectile_hit',
  melee_hit: 'melee_hit',
  collision: 'collision',
  contact: 'collision',
  hook_hit: 'projectile_hit',
  force_applied: 'force_applied',
  entered_area: 'entered_area',
  area_tick: 'area_tick',
  element_tick: 'element_tick',
  contact_tick: 'contact_tick',
  near_center: 'near_center',
  state_changed: 'state_changed',
  triggered: 'state_changed',
  landed: 'landed',
  timer_expired: 'timer_expired',
  rest_timer: 'timer_expired',
  range_end: 'range_end',
  payload_release: 'payload_release',
  tether_tick: 'tether_tick',
  load: 'load',
  fire: 'fire',
  enemy_death: 'enemy_death',
  consume: 'consume',
};

export function normalizeRuleEvents(rawText: string): RuleEvent[] {
  const events: RuleEvent[] = [];
  for (const fragment of rawText.split('/')) {
    const token = fragment.trim();
    if (token.length === 0) continue;
    const mapped = EVENT_TOKEN_ALIASES[token];
    if (!mapped) throw new Error(`未登记的设计事件 token：${token}`);
    if (!events.includes(mapped)) events.push(mapped);
  }
  return events.sort();
}

export function runtimeRuleId(designId: string, ruleName: string): string {
  const match = /^R(\d{2})$/.exec(designId.trim());
  if (!match) throw new Error(`规则展示编号必须是 R01–R29，实际：${designId}`);
  return `r${match[1]}_${ruleName.trim()}`;
}

export interface MappedFieldProvenance {
  readonly path: string;
  readonly source: string;
  readonly note?: string;
}

/** source 只允许单个精确 token；解释文字一律放 note，避免测试正则被自由文本击穿。 */
export const MAPPED_FIELD_SOURCE_PATTERN =
  /^(字段映射#r\d+|(?:道具总表|物理属性|元素与能力)#列\d+|元素与能力#使用释放载荷_建议|待确认项#P\d{2}|属性字典#[a-z0-9_]+|设计文档§(?:设计大纲|交互系统设计|ASSET_CONFIG_SCHEMA|实施计划审查意见))$/;

/**
 * 本模块映射结果的合法输出字段全集；单测用它挡住任何未经设计表授权的新字段。
 * 每条都登记唯一出处，static_resistance / oil_amount / surface_heat 没有逐行数据列，
 * 来源是属性字典默认值，不冒充 字段映射 的列。
 */
export const MAPPED_FIELD_WHITELIST: readonly MappedFieldProvenance[] = [
  { path: 'id', source: '道具总表#列0' },
  { path: 'name', source: '道具总表#列1' },
  { path: 'category', source: '道具总表#列2', note: '中文类别按 CATEGORY_BY_ZH 归一' },
  {
    path: 'asset_id',
    source: '设计文档§ASSET_CONFIG_SCHEMA',
    note: '具体文件/尺寸见素材清单 §2–§7；asset_id 不是文件名',
  },
  {
    path: 'icon_asset_id',
    source: '设计文档§ASSET_CONFIG_SCHEMA',
    note: '图标 32×32；投射器为 base+barrel 合成单图',
  },
  { path: 'use.mode', source: '道具总表#列3', note: '关键词归类 throw/place/attract/tether/consume' },
  {
    path: 'use.aim',
    source: '设计文档§ASSET_CONFIG_SCHEMA',
    note: '仅投掷类取 aim="mouse"；xlsx 无独立列',
  },
  { path: 'use.speed', source: '字段映射#r8', note: '物理属性 速度_px每秒' },
  { path: 'use.range_px', source: '字段映射#r8', note: '物理属性 射程_px' },
  { path: 'inventory.mode', source: '道具总表#列8', note: '消耗及回收文本归类' },
  { path: 'tags', source: '字段映射#r16', note: '列5 来源标签 + 列13 tag 类 token，去重排序' },
  { path: 'capabilities.pushable', source: '道具总表#列13', note: '仅列13 token' },
  {
    path: 'capabilities.springable',
    source: '字段映射#r7',
    note: '物理属性 可弹起 为准；结构化 true 而能力列未列时仍取 true',
  },
  {
    path: 'capabilities.launchable',
    source: '字段映射#r7',
    note: '物理属性 可发射 为准；结构化 true 而能力列未列时仍取 true',
  },
  { path: 'capabilities.grappleable', source: '道具总表#列13', note: '仅列13 token' },
  {
    path: 'capabilities.grapple_anchor',
    source: '物理属性#列10',
    note: '可作抓钩固定端；仅 item_launcher 为 true，2026-11-20 定案',
  },
  { path: 'capabilities.heat_carrier', source: '字段映射#r13', note: '元素与能力 可携热' },
  { path: 'capabilities.rotatable', source: '道具总表#列13', note: '仅列13 token' },
  { path: 'physical.mass', source: '字段映射#r1' },
  { path: 'physical.friction', source: '字段映射#r2' },
  { path: 'physical.restitution', source: '字段映射#r3' },
  { path: 'physical.push_resistance', source: '字段映射#r4', note: '物理属性 起动冲量门槛' },
  {
    path: 'physical.static_resistance',
    source: '属性字典#static_resistance',
    note: 'xlsx 无逐行数据列；统一默认 0；r4 仅提及其用途',
  },
  { path: 'physical.magnetic_response', source: '字段映射#r6' },
  { path: 'physical.anchored', source: '字段映射#r5' },
  { path: 'physical.impact_threshold', source: '字段映射#r9' },
  { path: 'elemental.heat_capacity', source: '字段映射#r11' },
  { path: 'elemental.flammability', source: '字段映射#r11' },
  { path: 'elemental.heat_retention', source: '字段映射#r12' },
  { path: 'elemental.wind_exposure', source: '字段映射#r12' },
  { path: 'initial_state.temperature', source: '字段映射#r10' },
  { path: 'initial_state.wetness', source: '字段映射#r10' },
  { path: 'initial_state.oil_amount', source: '属性字典#oil_amount', note: '无逐行数据列，统一 0' },
  { path: 'initial_state.surface_heat', source: '属性字典#surface_heat', note: '无逐行数据列，统一 0' },
  {
    path: 'collision',
    source: '设计文档§ASSET_CONFIG_SCHEMA',
    note: '尺寸下界见素材清单 §2–§7',
  },
  { path: 'related_rules', source: '道具总表#列12' },
  { path: 'certainty', source: '道具总表#列11', note: '关键词顺序 待确认/待定/未定 → 建议 → confirmed；原文进 notes' },
  {
    path: 'tbd_refs',
    source: '设计文档§实施计划审查意见',
    note: '第 7 条：P01–P20 + D 命名空间',
  },
  {
    path: 'notes',
    source: '道具总表#列11',
    note: '聚合列11 原文 + 列6 + 列5/13 中文片段 + 物理属性列14 + 元素与能力列7/8；只存档不解析',
  },
  { path: 'design_state_payload', source: '道具总表#列6', note: '逐字保留；禁止拆成 state_id' },
  {
    path: 'payload',
    source: '元素与能力#使用释放载荷_建议',
    note: '结构化 key=value；notes/散文禁止解析；缺省不下发',
  },
  { path: 'payload.heat', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.fuel', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.cold', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.water_dose', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.oil_dose', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.impulse', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.blast_impulse', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.spring_impulse', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.tether_force', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.radial_impulse', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.launch_speed', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.surface_heat_max', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.radius_px', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.length_px', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.duration_ms', source: '元素与能力#使用释放载荷_建议' },
  { path: 'payload.attraction', source: '元素与能力#使用释放载荷_建议' },
  {
    path: 'attack.mode',
    source: '道具总表#列3',
    note: '手枪“远程射击”→projectile；刀“近距离攻击”→melee',
  },
  {
    path: 'attack.base_damage',
    source: '元素与能力#列7',
    note: '使用释放载荷_建议：pistol 8、knife 10；数值为建议，禁止 eval',
  },
  { path: 'attack.impulse', source: '元素与能力#列7', note: '同格：pistol 30、knife 60' },
  { path: 'attack.interval_ms', source: '待确认项#P08', note: '设计未给射速；400/350 为工程占位' },
  { path: 'attack.range_px', source: '字段映射#r8', note: '物理属性 射程_px' },
  {
    path: 'attack.projectile_speed',
    source: '字段映射#r8',
    note: '物理属性 速度_px每秒；pistol 为子弹速度',
  },
  {
    path: 'attack.source_quote',
    source: '元素与能力#列7',
    note: '两武器统一引用该格原文；knife 归一为 base_damage=10;impulse=60',
  },
];

export const MAPPED_FIELD_PATHS = MAPPED_FIELD_WHITELIST.map((field) => field.path);
