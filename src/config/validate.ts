import {
  AREA_IDS,
  ATTR_GROUPS,
  BEHAVIOR_STRATEGY_IDS,
  CALCULATOR_IDS,
  COMPONENT_IDS,
  RESISTANCE_KEYS,
  RESOURCE_IDS,
  SELECTOR_ATTRIBUTE_ROOTS,
  PLAYER_SPRITE_SHEET_IDS,
  DIRECTIONAL_PLAYER_SPRITE_SHEET_IDS,
  SPRITE_SHEET_ALLOWED_IDS,
  TRANSFORMED_PLAYER_SPRITE_SHEET_IDS,
  TRANSFORMED_PLAYER_ATTACK_SPRITE_SHEET_IDS,
} from './enums';
import { validateAssetPath } from './pathRules';
import { ICON_REUSE, SUPPLEMENTARY_ITEMS_LABEL } from './supplementaryItems';
import { EXPECTED_STATE_IDS, normalizeRuleEvents, runtimeRuleId } from './xlsxMap';
import type { AssetsFileName, GameplayFileName, InteractionFileName, LevelFileName } from './dataFiles';
import type { ValidationIssue } from '../types/common';
import { isSnakeCase, isTbdRef, SCHEMA_VERSION } from '../types/common';
import {
  ATTACK_MODES,
  BASE_TERRAIN_IDS,
  CAPABILITY_KEYS,
  COMPONENT_PARAM_KEYS,
  INVENTORY_MODES,
  ITEM_CATEGORIES,
  ITEM_PAYLOAD_KEYS,
  OBJECT_CATEGORIES,
  REWARD_KINDS,
  USE_AIMS,
  USE_MODES,
} from '../types/gameplay';
import {
  ATTRIBUTE_TYPES,
  DEDUP_MODES,
  EFFECT_TYPES,
  RULE_EVENTS,
  SELECTOR_OPS,
  STATE_CHANNELS,
} from '../types/interaction';
import { BIOMES, MAP_CONFIG_KINDS } from '../types/level';

export interface DataBundle {
  assets: Record<AssetsFileName, unknown>;
  gameplay: Record<GameplayFileName, unknown>;
  interaction: Record<InteractionFileName, unknown>;
  levels: Record<LevelFileName, unknown>;
}

export interface ValidateOptions {
  strictAssets: boolean;
  assetExists: (relativePath: string) => boolean;
  /**
   * I31：源码补充道具定义（src/config/supplementaryItems.ts）。传入时按 items 规则校验，并视为已登记道具；
   * gameplay/items.json 已含同 ID（data:build 迁移后）时要求逐字段一致。真实数据入口（validate:data、数据契约测试）必须传。
   */
  supplementaryItems?: readonly object[];
}

/** 键序无关的稳定序列化，用于比较补充定义与生成 JSON 是否一致。 */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .filter((key) => record[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

type Rec = Record<string, unknown>;

const CERTAINTY_VALUES: readonly string[] = ['confirmed', 'suggested', 'tbd'];
const COLLISION_KEYS = ['shape', 'width', 'height', 'radius', 'center_offset_x', 'center_offset_y'];
const PHYSICAL_KEYS = [
  'mass',
  'friction',
  'restitution',
  'push_resistance',
  'static_resistance',
  'magnetic_response',
  'anchored',
  'impact_threshold',
  'durability',
];
const ELEMENTAL_KEYS = ['heat_capacity', 'flammability', 'fuel', 'heat_retention', 'wind_exposure'];
const INITIAL_STATE_KEYS = ['temperature', 'wetness', 'oil_amount', 'surface_heat'];
const CAPABILITY_KEY_LIST: readonly string[] = CAPABILITY_KEYS;

const ASSET_COMMON_KEYS = ['id', 'kind', 'certainty', 'tbd_refs', 'notes'];
const IMAGE_KEYS = [...ASSET_COMMON_KEYS, 'path', 'frame_size', 'anchor'];
const SPRITESHEET_KEYS = [...IMAGE_KEYS, 'sheet', 'animations'];
const AUDIO_KEYS = [...ASSET_COMMON_KEYS, 'paths'];
const FONT_KEYS = [...ASSET_COMMON_KEYS, 'path', 'family'];

const PROVENANCE_KEYS = ['certainty', 'tbd_refs', 'notes'];

const ITEM_KEYS = [
  'id',
  'name',
  'category',
  'asset_id',
  'icon_asset_id',
  'use',
  'inventory',
  'payload',
  'tags',
  'capabilities',
  'physical',
  'elemental',
  'initial_state',
  'collision',
  'related_rules',
  'form_id',
  'design_state_payload',
  ...PROVENANCE_KEYS,
];

const WEAPON_KEYS = [
  'id',
  'name',
  'category',
  'asset_id',
  'icon_asset_id',
  'attack',
  'ammo',
  'tags',
  'capabilities',
  'collision',
  'related_rules',
  'design_state_payload',
  ...PROVENANCE_KEYS,
];

const ENEMY_KEYS = [
  'id',
  'name',
  'asset_id',
  'stats',
  'physical',
  'elemental',
  'initial_state',
  'collision',
  'tags',
  'capabilities',
  'resistance',
  'behavior',
  'drop_id',
  'unique_per_run',
  'related_rules',
  ...PROVENANCE_KEYS,
];

const BOSS_KEYS = [
  'id',
  'name',
  'asset_id',
  'stats',
  'physical',
  'elemental',
  'initial_state',
  'collision',
  'tags',
  'capabilities',
  'resistance',
  'phases',
  'attacks',
  'drop_id',
  'related_rules',
  ...PROVENANCE_KEYS,
];

const OBJECT_KEYS = [
  'id',
  'name',
  'category',
  'material',
  'asset_id',
  'physical',
  'elemental',
  'initial_state',
  'collision',
  'tags',
  'capabilities',
  'resistance',
  'component_id',
  'component_params',
  'resource_amount',
  'related_rules',
  ...PROVENANCE_KEYS,
];

const TERRAIN_KEYS = [
  'id',
  'name',
  'category',
  'asset_id',
  'is_overlay',
  'base_terrain_id',
  'walkable',
  'collides',
  'swimmable',
  'friction_multiplier',
  'physical',
  'elemental',
  'initial_state',
  'collision',
  'tags',
  'capabilities',
  'tileset',
  'related_rules',
  ...PROVENANCE_KEYS,
];

const PLAYER_KEYS = [
  'id',
  'name',
  'asset_id',
  'collision',
  'stats',
  'physical',
  'elemental',
  'initial_state',
  'resistance',
  'inventory',
  'interact_radius_px',
  'related_rules',
  'tags',
  'capabilities',
  ...PROVENANCE_KEYS,
];

const FORM_KEYS = [
  'id',
  'name',
  'source_item_id',
  'player_asset_id',
  'attack_override',
  'end_conditions',
  'stat_overrides',
  ...PROVENANCE_KEYS,
];

const REWARD_KEYS = [
  'id',
  'name',
  'kind',
  'items',
  'cost',
  'guaranteed',
  'max_per_run',
  'related_rule_id',
  ...PROVENANCE_KEYS,
];

const ATTRIBUTE_KEYS = [
  'id',
  'type',
  'unit',
  'group',
  'min',
  'max',
  'min_exclusive',
  'max_exclusive',
  'default',
  'required_on',
  ...PROVENANCE_KEYS,
];

const STATE_KEYS = [
  'id',
  'channel',
  'enter_condition',
  'effect',
  'exit_condition',
  'coexistence',
  'duration_ms',
  'tick_interval_ms',
  ...PROVENANCE_KEYS,
];

const RULE_KEYS = [
  'id',
  'design_rule_id',
  'name',
  'design_events',
  'design_source',
  'design_target',
  'design_conditions',
  'design_result',
  'design_dedup',
  'on',
  'source',
  'target',
  'effects',
  'limits',
  'dedup',
  ...PROVENANCE_KEYS,
];

const SELECTOR_KEYS = [
  'all_tags',
  'any_tags',
  'none_tags',
  'all_capabilities',
  'states',
  'not_states',
  'attributes',
];
const EFFECT_KEYS = [
  'type',
  'calculator_id',
  'state_id',
  'area',
  'duration_ms',
  'exclusive_group',
  'priority',
];
const LIMIT_KEYS = [
  'max_targets',
  'max_speed',
  'max_damage',
  'max_chain',
  'max_radius_px',
  'max_spread_tiles',
  'interval_ms',
];
const GLOBAL_KEYS = ['id', 'value', 'unit', ...PROVENANCE_KEYS];

const LEVEL_KEYS = [
  'id',
  'biome',
  'tile_size',
  'width_tiles',
  'height_tiles',
  'terrain_palette',
  'rows',
  'spawn',
  'entry',
  'exit',
  'goal',
  'object_placements',
  'encounters',
  'supply_points',
  'random_points',
  'initial_map_state',
  ...PROVENANCE_KEYS,
];

const MAP_CONFIG_KEYS = [
  'id',
  'kind',
  'level_id',
  'points_group',
  'allowed_ids',
  'roll_count',
  'fixed_seed',
  'max_attempts',
  'fallback',
  ...PROVENANCE_KEYS,
];

const LIST = <T extends readonly string[]>(values: T): readonly string[] => values;

/**
 * 枚举单一来源：全部取自 src/types/**，校验器不再抄第二份清单，
 * 否则加一个事件/模式就要改两处，迟早变成"合法配置被判非法"。
 */
const DEDUP_MODE_LIST = LIST(DEDUP_MODES);
const EFFECT_TYPE_LIST = LIST(EFFECT_TYPES);
const RULE_EVENT_LIST = LIST(RULE_EVENTS);
const USE_MODE_LIST = LIST(USE_MODES);
const USE_AIM_LIST = LIST(USE_AIMS);
const INVENTORY_MODE_LIST = LIST(INVENTORY_MODES);
const ITEM_CATEGORY_LIST = LIST(ITEM_CATEGORIES);
const OBJECT_CATEGORY_LIST = LIST(OBJECT_CATEGORIES);
const BASE_TERRAIN_LIST = LIST(BASE_TERRAIN_IDS);
const ATTACK_MODE_LIST = LIST(ATTACK_MODES);
const REWARD_KIND_LIST = LIST(REWARD_KINDS);
const MAP_CONFIG_KIND_LIST = LIST(MAP_CONFIG_KINDS);
const BIOME_LIST = LIST(BIOMES);
const ATTRIBUTE_TYPE_LIST = LIST(ATTRIBUTE_TYPES);
const SELECTOR_OP_LIST = LIST(SELECTOR_OPS);
const STATE_CHANNEL_LIST = LIST(STATE_CHANNELS);
const AREA_ID_LIST = LIST(AREA_IDS);
const COMPONENT_ID_LIST = LIST(COMPONENT_IDS);
const RESOURCE_ID_LIST = LIST(RESOURCE_IDS);
const RESISTANCE_KEY_LIST = LIST(RESISTANCE_KEYS);
const ATTR_GROUP_LIST = LIST(ATTR_GROUPS);
const SPRITE_SHEET_ID_LIST = LIST(SPRITE_SHEET_ALLOWED_IDS);

function isRec(value: unknown): value is Rec {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asRec(value: unknown): Rec | null {
  return isRec(value) ? value : null;
}

function numOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function strOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function boolOf(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function arrayOf(value: unknown): unknown[] | null {
  return Array.isArray(value) ? value : null;
}

export class Report {
  readonly issues: ValidationIssue[] = [];

  error(file: string, path: string, message: string): void {
    this.issues.push({ level: 'error', file, path, message });
  }

  warn(file: string, path: string, message: string): void {
    this.issues.push({ level: 'warning', file, path, message });
  }

  get errors(): ValidationIssue[] {
    return this.issues.filter((issue) => issue.level === 'error');
  }

  get warnings(): ValidationIssue[] {
    return this.issues.filter((issue) => issue.level === 'warning');
  }
}

interface ParsedFile {
  label: string;
  entries: Rec[];
}

export class Validator {
  private readonly report = new Report();
  private readonly assetIds = new Set<string>();
  private readonly attributeIds = new Set<string>();
  private readonly stateIds = new Set<string>();
  private readonly ruleIds = new Set<string>();
  private readonly itemIds = new Set<string>();
  private readonly weaponIds = new Set<string>();
  private readonly enemyIds = new Set<string>();
  private readonly bossIds = new Set<string>();
  private readonly objectIds = new Set<string>();
  private readonly terrainIds = new Set<string>();
  private readonly formIds = new Set<string>();
  private readonly rewardIds = new Set<string>();
  private readonly attributeBounds = new Map<
    string,
    { min: number | null; max: number | null; minExclusive: number | null }
  >();
  private readonly walkableTerrain = new Set<string>();
  private missingAssetCount = 0;

  constructor(
    private readonly bundle: DataBundle,
    private readonly options: ValidateOptions,
  ) {}

  get missingAssets(): number {
    return this.missingAssetCount;
  }

  run(): Report {
    const assets = this.parseAssets();
    const gameplay = this.parseGameplay();
    const interaction = this.parseInteraction();
    const levels = this.parseLevels();

    // 先收集全部 id：允许同层与后续文件前向引用（items→forms、enemies→rewards）。
    this.collectIds(assets, this.assetIds);
    this.collectId(interaction.get('attributes'), this.attributeIds);
    this.collectId(interaction.get('states'), this.stateIds);
    this.collectId(interaction.get('rules'), this.ruleIds);
    this.collectId(gameplay.get('items'), this.itemIds);
    this.collectId(gameplay.get('weapons'), this.weaponIds);
    this.collectId(gameplay.get('enemies'), this.enemyIds);
    this.collectId(gameplay.get('bosses'), this.bossIds);
    this.collectId(gameplay.get('objects'), this.objectIds);
    this.collectId(gameplay.get('terrain'), this.terrainIds);
    this.collectId(gameplay.get('forms'), this.formIds);
    this.collectId(gameplay.get('rewards'), this.rewardIds);
    const supplementary = this.supplementaryItemsFile(gameplay.get('items'));
    this.collectId(supplementary, this.itemIds);

    this.checkAttributes(interaction.get('attributes'));
    this.checkStates(interaction.get('states'));
    this.checkRules(interaction.get('rules'));
    this.checkGlobals(interaction.get('globals'));

    this.checkAssetEntries(assets);
    this.checkTerrainGameplay(gameplay.get('terrain'), assets);
    this.checkItems(gameplay.get('items'));
    this.checkItems(supplementary);
    this.checkWeapons(gameplay.get('weapons'));
    this.checkIconCoverage(gameplay.get('items'), gameplay.get('weapons'), assets, supplementary);
    this.checkPlayer(gameplay.get('player'), assets);
    this.checkEnemies(gameplay.get('enemies'), assets);
    this.checkBosses(gameplay.get('bosses'), assets);
    this.checkObjects(gameplay.get('objects'), assets);
    this.checkForms(gameplay.get('forms'), assets);
    this.checkRewards(gameplay.get('rewards'));

    this.checkLevels(levels);
    return this.report;
  }

  /**
   * 补充定义中 JSON 还没有的条目组成一个虚拟文件（label 指向源码），交给与 JSON 相同的 items 校验；
   * JSON 已有同 ID 时只做一致性比对，不重复校验。
   */
  private supplementaryItemsFile(items: ParsedFile | undefined): ParsedFile | undefined {
    const raw = this.options.supplementaryItems;
    if (!raw || raw.length === 0) return undefined;
    const jsonById = new Map<string, Rec>();
    for (const entry of items?.entries ?? []) {
      const id = strOf(entry['id']);
      if (id) jsonById.set(id, entry);
    }
    const entries: Rec[] = [];
    raw.forEach((value, index) => {
      const entry = asRec(JSON.parse(JSON.stringify(value)) as unknown);
      if (!entry) {
        this.report.error(SUPPLEMENTARY_ITEMS_LABEL, `$.entries[${index}]`, '必须是对象');
        return;
      }
      const id = strOf(entry['id']);
      const existing = id ? jsonById.get(id) : undefined;
      if (existing) {
        if (canonicalJson(existing) !== canonicalJson(entry)) {
          this.report.error(
            SUPPLEMENTARY_ITEMS_LABEL,
            `$.entries[${index}]`,
            `补充定义 ${String(id)} 与 src/data/gameplay/items.json 中的同 ID 条目不一致（需运行 data:build 重新生成并审 diff）`,
          );
        }
        return;
      }
      entries.push(entry);
    });
    return entries.length > 0 ? { label: SUPPLEMENTARY_ITEMS_LABEL, entries } : undefined;
  }

  private collectId(file: ParsedFile | undefined, sink: Set<string>): void {
    if (!file) {
      return;
    }
    for (const entry of file.entries) {
      const id = strOf(entry['id']);
      if (id) {
        sink.add(id);
      }
    }
  }

  private collectIds<T extends string>(
    files: Map<T, ParsedFile>,
    sink: Set<string>,
  ): void {
    for (const file of files.values()) {
      this.collectId(file, sink);
    }
  }

  private parseAssets(): Map<AssetsFileName, ParsedFile> {
    const result = new Map<AssetsFileName, ParsedFile>();
    for (const [name, raw] of Object.entries(this.bundle.assets)) {
      const parsed = this.parseFile(`src/data/assets/${name}.json`, raw);
      result.set(name as AssetsFileName, parsed);
    }
    return result;
  }

  private parseGameplay(): Map<GameplayFileName, ParsedFile> {
    const result = new Map<GameplayFileName, ParsedFile>();
    for (const [name, raw] of Object.entries(this.bundle.gameplay)) {
      const parsed = this.parseFile(`src/data/gameplay/${name}.json`, raw);
      result.set(name as GameplayFileName, parsed);
    }
    return result;
  }

  private parseInteraction(): Map<InteractionFileName, ParsedFile> {
    const result = new Map<InteractionFileName, ParsedFile>();
    for (const [name, raw] of Object.entries(this.bundle.interaction)) {
      const parsed = this.parseFile(`src/data/interaction/${name}.json`, raw);
      result.set(name as InteractionFileName, parsed);
    }
    return result;
  }

  private parseLevels(): Map<LevelFileName, ParsedFile> {
    const result = new Map<LevelFileName, ParsedFile>();
    for (const [name, raw] of Object.entries(this.bundle.levels)) {
      const parsed = this.parseFile(`src/data/levels/${name}.json`, raw);
      result.set(name as LevelFileName, parsed);
    }
    return result;
  }

  private parseFile(label: string, raw: unknown): ParsedFile {
    const root = asRec(raw);
    if (!root) {
      this.report.error(label, '$', '文件根必须是对象');
      return { label, entries: [] };
    }
    for (const key of Object.keys(root)) {
      if (key !== 'schema_version' && key !== 'entries') {
        this.report.error(label, `$.${key}`, '未定义的顶层字段');
      }
    }
    if (root['schema_version'] !== SCHEMA_VERSION) {
      this.report.error(
        label,
        '$.schema_version',
        `必须是 ${SCHEMA_VERSION}，实际 ${String(root['schema_version'])}`,
      );
    }
    const entries = arrayOf(root['entries']);
    if (!entries) {
      this.report.error(label, '$.entries', '必须是数组');
      return { label, entries: [] };
    }
    const parsedEntries: Rec[] = [];
    entries.forEach((entry, index) => {
      const rec = asRec(entry);
      if (!rec) {
        this.report.error(label, `$.entries[${index}]`, '条目必须是对象');
        return;
      }
      parsedEntries.push(rec);
    });
    return { label, entries: parsedEntries };
  }

  private checkIds(file: ParsedFile): Set<string> {
    const seen = new Set<string>();
    for (const [index, entry] of file.entries.entries()) {
      const id = strOf(entry['id']);
      const path = `$.entries[${index}]`;
      if (!id) {
        this.report.error(file.label, `${path}.id`, '缺少 id');
        continue;
      }
      if (!isSnakeCase(id)) {
        this.report.error(file.label, `${path}.id`, `id 必须是 snake_case：${id}`);
      }
      if (seen.has(id)) {
        this.report.error(file.label, `${path}.id`, `同文件内 id 重复：${id}`);
      }
      seen.add(id);
    }
    return seen;
  }

  private checkKeys(file: ParsedFile, allowed: readonly string[], strict = true): void {
    for (const [index, entry] of file.entries.entries()) {
      for (const key of Object.keys(entry)) {
        if (!allowed.includes(key)) {
          this.report.error(
            file.label,
            `$.entries[${index}].${key}`,
            `未声明的字段 ${key}（不允许静默忽略）`,
          );
        }
      }
      if (strict) {
        for (const key of PROVENANCE_KEYS) {
          if (!(key in entry)) {
            this.report.error(file.label, `$.entries[${index}].${key}`, '缺少设计溯源字段');
          }
        }
      }
    }
  }

  private checkProvenance(file: ParsedFile): void {
    for (const [index, entry] of file.entries.entries()) {
      const path = `$.entries[${index}]`;
      const certainty = strOf(entry['certainty']);
      if (!certainty || !CERTAINTY_VALUES.includes(certainty)) {
        this.report.error(file.label, `${path}.certainty`, 'certainty 必须是 confirmed/suggested/tbd');
      }
      const notes = strOf(entry['notes']);
      if (notes === null) {
        this.report.error(file.label, `${path}.notes`, 'notes 必须是字符串');
      }
      const refs = arrayOf(entry['tbd_refs']);
      if (!refs) {
        this.report.error(file.label, `${path}.tbd_refs`, 'tbd_refs 必须是数组');
        continue;
      }
      for (const [refIndex, raw] of refs.entries()) {
        const ref = strOf(raw);
        if (!ref || !isTbdRef(ref)) {
          this.report.error(
            file.label,
            `${path}.tbd_refs[${refIndex}]`,
            `待确认引用必须是 P01–P20 或 D 前缀，实际：${String(raw)}`,
          );
        }
      }
      if (certainty === 'tbd' && refs.length === 0) {
        this.report.error(file.label, `${path}.tbd_refs`, 'certainty=tbd 时必须给出至少一个引用');
      }
    }
  }

  private entryId(file: ParsedFile, index: number): string {
    return strOf(file.entries[index]?.['id']) ?? `entries[${index}]`;
  }

  private checkAttributes(file: ParsedFile | undefined): void {
    if (!file) return;
    this.checkIds(file);
    this.checkKeys(file, ATTRIBUTE_KEYS);
    this.checkProvenance(file);
    for (const [index, entry] of file.entries.entries()) {
      const path = `$.entries[${index}]`;
      const type = strOf(entry['type']);
      if (!type || !ATTRIBUTE_TYPE_LIST.includes(type)) {
        this.report.error(file.label, `${path}.type`, 'type 非法');
      }
      const group = strOf(entry['group']);
      if (!group || !ATTR_GROUP_LIST.includes(group)) {
        this.report.error(file.label, `${path}.group`, 'group 非法');
      }
      if (strOf(entry['unit']) === null) {
        this.report.error(file.label, `${path}.unit`, '必须声明单位（哪怕是游戏单位）');
      }
      const id = strOf(entry['id']);
      if (type === 'number') {
        for (const key of ['min', 'max', 'min_exclusive', 'max_exclusive']) {
          if (key in entry && numOf(entry[key]) === null) {
            this.report.error(file.label, `${path}.${key}`, '边界必须是有限数值');
          }
        }
        const min = numOf(entry['min']);
        const max = numOf(entry['max']);
        if (min !== null && max !== null && min > max) {
          this.report.error(file.label, `${path}.min`, 'min 不能大于 max');
        }
        if (id) {
          this.attributeBounds.set(id, {
            min,
            max,
            minExclusive: numOf(entry['min_exclusive']),
          });
        }
      }
    }
  }

  private checkStates(file: ParsedFile | undefined): void {
    if (!file) return;
    this.checkIds(file);
    this.checkKeys(file, STATE_KEYS);
    this.checkProvenance(file);
    const channels: readonly string[] = STATE_CHANNELS;
    const ids = new Set<string>();
    for (const [index, entry] of file.entries.entries()) {
      const path = `$.entries[${index}]`;
      const channel = strOf(entry['channel']);
      if (!channel || !channels.includes(channel)) {
        this.report.error(
          file.label,
          `${path}.channel`,
          `channel 必须在九值枚举内（feedback/status 需归一为 feedback），实际：${String(channel)}`,
        );
      }
      for (const key of ['enter_condition', 'effect', 'exit_condition', 'coexistence']) {
        if (strOf(entry[key]) === null) {
          this.report.error(file.label, `${path}.${key}`, '必须保留设计表原文描述');
        }
      }
      const id = strOf(entry['id']);
      if (id) ids.add(id);
    }
    const expected = new Set<string>(EXPECTED_STATE_IDS);
    if (ids.size !== EXPECTED_STATE_IDS.length) {
      this.report.error(file.label, '$.entries', `状态条目必须恰好 ${EXPECTED_STATE_IDS.length} 条，实际 ${ids.size}`);
    }
    for (const id of ids) {
      if (!expected.has(id)) {
        this.report.error(file.label, '$.entries', `未在契约中的状态 ID：${id}`);
      }
    }
    for (const id of expected) {
      if (!ids.has(id)) {
        this.report.error(file.label, '$.entries', `契约要求但缺失的状态 ID：${id}`);
      }
    }
  }

  private checkRules(file: ParsedFile | undefined): void {
    if (!file) return;
    this.checkIds(file);
    this.checkKeys(file, RULE_KEYS);
    this.checkProvenance(file);
    const designIds = new Set<string>();
    for (const [index, entry] of file.entries.entries()) {
      const path = `$.entries[${index}]`;
      const id = strOf(entry['id']) ?? '';
      const designId = strOf(entry['design_rule_id']) ?? '';
      if (!/^R(0[1-9]|1[0-9]|2[0-9])$/.test(designId)) {
        this.report.error(file.label, `${path}.design_rule_id`, `必须是 R01–R29，实际：${designId}`);
      }
      if (designIds.has(designId)) {
        this.report.error(file.label, `${path}.design_rule_id`, `展示编号重复：${designId}`);
      }
      designIds.add(designId);
      const name = strOf(entry['name']);
      if (name === null) {
        this.report.error(file.label, `${path}.name`, '缺少规则名（须逐字等于 xlsx 规则名列）');
      } else if (designId && id !== runtimeRuleId(designId, name)) {
        this.report.error(
          file.label,
          `${path}.id`,
          `运行 ID 必须是 ${runtimeRuleId(designId, name)}，实际：${id}`,
        );
      }
      for (const key of [
        'design_events',
        'design_source',
        'design_target',
        'design_conditions',
        'design_result',
        'design_dedup',
      ]) {
        if (strOf(entry[key]) === null) {
          this.report.error(file.label, `${path}.${key}`, '必须逐字保留设计表原文，且永不解析');
        }
      }
      const events = arrayOf(entry['on']);
      if (!events || events.length === 0) {
        this.report.error(file.label, `${path}.on`, '事件数组不能为空');
      } else {
        for (const [eventIndex, raw] of events.entries()) {
          const event = strOf(raw);
          if (!event || !RULE_EVENT_LIST.includes(event)) {
            this.report.error(file.label, `${path}.on[${eventIndex}]`, `未登记的事件类型：${String(raw)}`);
          }
        }
        const designEvents = strOf(entry['design_events']);
        if (designEvents !== null) {
          let normalized: string[] | null = null;
          try {
            normalized = [...new Set(normalizeRuleEvents(designEvents))];
          } catch {
            this.report.error(
              file.label,
              `${path}.design_events`,
              '事件列含未登记 token，需先进表 EVENT_TOKEN_ALIASES',
            );
          }
          if (normalized) {
            const structured = [...new Set(events.map((raw) => strOf(raw) ?? ''))];
            const same =
              normalized.length === structured.length &&
              normalized.every((event) => structured.includes(event));
            if (!same) {
              this.report.error(
                file.label,
                `${path}.on`,
                `归一化事件集合 [${normalized.join(', ')}] 与 on [${structured.join(', ')}] 不一致`,
              );
            }
          }
        }
      }
      this.checkSelector(file.label, `${path}.source`, asRec(entry['source']));
      this.checkSelector(file.label, `${path}.target`, asRec(entry['target']));
      const effects = arrayOf(entry['effects']);
      if (!effects || effects.length === 0) {
        this.report.error(file.label, `${path}.effects`, '效果数组不能为空');
      } else {
        effects.forEach((raw, effectIndex) => this.checkEffect(file.label, `${path}.effects[${effectIndex}]`, asRec(raw)));
      }
      const limits = asRec(entry['limits']);
      if (!limits) {
        this.report.error(file.label, `${path}.limits`, 'limits 必须是对象（可为空对象）');
      } else {
        for (const key of Object.keys(limits)) {
          if (!LIMIT_KEYS.includes(key)) {
            this.report.error(file.label, `${path}.limits.${key}`, `未声明的上限字段：${key}`);
          } else if (numOf(limits[key]) === null) {
            this.report.error(file.label, `${path}.limits.${key}`, '上限必须是有限数值');
          }
        }
      }
      const dedup = strOf(entry['dedup']);
      if (!dedup || !DEDUP_MODE_LIST.includes(dedup)) {
        this.report.error(file.label, `${path}.dedup`, `dedup 非法：${String(dedup)}`);
      }
      if (dedup === 'area_target_interval' && numOf(limits?.['interval_ms']) === null) {
        this.report.error(
          file.label,
          `${path}.limits.interval_ms`,
          'area_target_interval 必须给出 interval_ms',
        );
      }
    }
  }

  private checkSelector(fileLabel: string, path: string, selector: Rec | null): void {
    if (!selector) {
      this.report.error(fileLabel, path, 'selector 必须是对象（空对象表示匹配全部）');
      return;
    }
    for (const key of Object.keys(selector)) {
      if (!SELECTOR_KEYS.includes(key)) {
        this.report.error(fileLabel, `${path}.${key}`, `未声明的筛选字段：${key}`);
      }
    }
    for (const key of ['all_tags', 'any_tags', 'none_tags']) {
      const list = selector[key];
      if (list === undefined) continue;
      const arr = arrayOf(list);
      if (!arr) {
        this.report.error(fileLabel, `${path}.${key}`, '必须是数组');
        continue;
      }
      arr.forEach((raw, index) => {
        const value = strOf(raw);
        if (!value || !isSnakeCase(value)) {
          this.report.error(fileLabel, `${path}.${key}[${index}]`, `标签必须 snake_case：${String(raw)}`);
        }
      });
    }
    const caps = selector['all_capabilities'];
    if (caps !== undefined) {
      const arr = arrayOf(caps);
      if (!arr) {
        this.report.error(fileLabel, `${path}.all_capabilities`, '必须是数组');
      } else {
        arr.forEach((raw, index) => {
          const value = strOf(raw);
          if (!value || !CAPABILITY_KEY_LIST.includes(value)) {
            this.report.error(
              fileLabel,
              `${path}.all_capabilities[${index}]`,
              `能力不在白名单：${String(raw)}`,
            );
          }
        });
      }
    }
    const states = selector['states'];
    if (states !== undefined) {
      const arr = arrayOf(states);
      if (!arr) {
        this.report.error(fileLabel, `${path}.states`, '必须是数组');
      } else {
        arr.forEach((raw, index) => {
          const item = asRec(raw);
          if (!item) {
            this.report.error(fileLabel, `${path}.states[${index}]`, '必须是对象');
            return;
          }
          for (const key of Object.keys(item)) {
            if (key !== 'channel' && key !== 'is') {
              this.report.error(fileLabel, `${path}.states[${index}].${key}`, '未声明字段');
            }
          }
          const channel = strOf(item['channel']);
          if (!channel || !STATE_CHANNEL_LIST.includes(channel)) {
            this.report.error(fileLabel, `${path}.states[${index}].channel`, 'channel 非法');
          }
          const stateId = strOf(item['is']);
          if (!stateId) {
            this.report.error(fileLabel, `${path}.states[${index}].is`, '缺少状态 ID');
          } else if (!this.stateIds.has(stateId)) {
            this.report.error(fileLabel, `${path}.states[${index}].is`, `未知状态 ID：${stateId}`);
          }
        });
      }
    }
    const notStates = selector['not_states'];
    if (notStates !== undefined) {
      const arr = arrayOf(notStates);
      if (!arr) {
        this.report.error(fileLabel, `${path}.not_states`, '必须是数组');
      } else {
        arr.forEach((raw, index) => {
          const stateId = strOf(raw);
          if (!stateId) {
            this.report.error(fileLabel, `${path}.not_states[${index}]`, '缺少状态 ID');
          } else if (!this.stateIds.has(stateId)) {
            this.report.error(fileLabel, `${path}.not_states[${index}]`, `未知状态 ID：${stateId}`);
          }
        });
      }
    }
    const attributes = selector['attributes'];
    if (attributes !== undefined) {
      const arr = arrayOf(attributes);
      if (!arr) {
        this.report.error(fileLabel, `${path}.attributes`, '必须是数组');
      } else {
        arr.forEach((raw, index) => {
          const item = asRec(raw);
          if (!item) {
            this.report.error(fileLabel, `${path}.attributes[${index}]`, '必须是对象');
            return;
          }
          for (const key of Object.keys(item)) {
            if (!['path', 'op', 'value'].includes(key)) {
              this.report.error(fileLabel, `${path}.attributes[${index}].${key}`, '未声明字段');
            }
          }
          const attrPath = strOf(item['path']) ?? '';
          const [root, leaf] = attrPath.split('.');
          if (
            !root ||
            !leaf ||
            !(SELECTOR_ATTRIBUTE_ROOTS as readonly string[]).includes(root)
          ) {
            this.report.error(
              fileLabel,
              `${path}.attributes[${index}].path`,
              `属性路径必须以 ${SELECTOR_ATTRIBUTE_ROOTS.join('/')} 开头：${attrPath}`,
            );
          } else if (!this.attributeIds.has(leaf)) {
            this.report.error(
              fileLabel,
              `${path}.attributes[${index}].path`,
              `属性字典中没有 ${leaf}`,
            );
          }
          const op = strOf(item['op']);
          if (!op || !SELECTOR_OP_LIST.includes(op)) {
            this.report.error(fileLabel, `${path}.attributes[${index}].op`, 'op 非法（禁止表达式）');
          }
          const value = item['value'];
          if (typeof value !== 'number' && typeof value !== 'boolean') {
            this.report.error(fileLabel, `${path}.attributes[${index}].value`, 'value 必须是数值或布尔');
          }
        });
      }
    }
  }

  private checkEffect(fileLabel: string, path: string, effect: Rec | null): void {
    if (!effect) {
      this.report.error(fileLabel, path, '效果必须是对象');
      return;
    }
    for (const key of Object.keys(effect)) {
      if (!EFFECT_KEYS.includes(key)) {
        this.report.error(fileLabel, `${path}.${key}`, `未声明的效果字段：${key}`);
      }
    }
    const type = strOf(effect['type']);
    if (!type || !EFFECT_TYPE_LIST.includes(type)) {
      this.report.error(fileLabel, `${path}.type`, `效果类型不在有限集合内：${String(type)}`);
    }
    const calculator = strOf(effect['calculator_id']);
    if (calculator !== null) {
      if (!calculator || !(CALCULATOR_IDS as readonly string[]).includes(calculator)) {
        this.report.error(fileLabel, `${path}.calculator_id`, `未注册的计算器：${String(calculator)}`);
      }
    } else if (type && type !== 'activate' && type !== 'destroy' && type !== 'tbd') {
      this.report.error(
        fileLabel,
        `${path}.calculator_id`,
        '效果必须绑定受控计算器，禁止把数值写死在规则里',
      );
    }
    const stateId = strOf(effect['state_id']);
    if (stateId !== null && !this.stateIds.has(stateId)) {
      this.report.error(fileLabel, `${path}.state_id`, `未知状态 ID：${stateId}`);
    }
    if ((type === 'apply_status' || type === 'change_state') && !stateId) {
      this.report.error(fileLabel, `${path}.state_id`, `${type} 必须给出 state_id`);
    }
    const area = strOf(effect['area']);
    if (area !== null && !AREA_ID_LIST.includes(area)) {
      this.report.error(fileLabel, `${path}.area`, `未登记区域类型：${area}`);
    }
    if (type === 'spawn_area' && !area) {
      this.report.error(fileLabel, `${path}.area`, 'spawn_area 必须给出 area');
    }
    if (numOf(effect['duration_ms']) !== null && (numOf(effect['duration_ms']) ?? 0) <= 0) {
      this.report.error(fileLabel, `${path}.duration_ms`, 'duration_ms 必须为正');
    }
    if ('priority' in effect && numOf(effect['priority']) === null) {
      this.report.error(fileLabel, `${path}.priority`, 'priority 必须是数值');
    }
  }

  private checkGlobals(file: ParsedFile | undefined): void {
    if (!file) return;
    this.checkIds(file);
    this.checkKeys(file, GLOBAL_KEYS);
    this.checkProvenance(file);
    for (const [index, entry] of file.entries.entries()) {
      const path = `$.entries[${index}]`;
      if (numOf(entry['value']) === null) {
        this.report.error(file.label, `${path}.value`, '全局参数值必须是有限数值');
      }
      if (strOf(entry['unit']) === null) {
        this.report.error(file.label, `${path}.unit`, '全局参数必须声明单位');
      }
    }
  }

  private checkAssetEntries(files: Map<AssetsFileName, ParsedFile>): void {
    const seenAssetIds = new Map<string, string>();
    for (const [name, file] of files) {
      this.checkIds(file);
      this.checkProvenance(file);
      for (const [index, entry] of file.entries.entries()) {
        const path = `$.entries[${index}]`;
        const kind = strOf(entry['kind']);
        const allowed =
          kind === 'spritesheet'
            ? SPRITESHEET_KEYS
            : kind === 'audio'
              ? AUDIO_KEYS
              : kind === 'font'
                ? FONT_KEYS
                : IMAGE_KEYS;
        if (!['image', 'spritesheet', 'audio', 'font'].includes(String(kind))) {
          this.report.error(file.label, `${path}.kind`, `kind 非法：${String(kind)}`);
        }
        for (const key of Object.keys(entry)) {
          if (!allowed.includes(key)) {
            this.report.error(
              file.label,
              `${path}.${key}`,
              `kind=${String(kind)} 不允许字段 ${key}`,
            );
          }
        }
        const id = strOf(entry['id']);
        if (id) {
          // 同文件内的重复由 checkIds 负责；这里只管跨文件撞号。
          const owner = seenAssetIds.get(id);
          if (owner !== undefined && owner !== file.label) {
            this.report.error(
              file.label,
              `${path}.id`,
              `素材 ID 跨文件重复：${id}（已见于 ${owner}）`,
            );
          }
          if (owner === undefined) seenAssetIds.set(id, file.label);
        }
        if (kind === 'audio') {
          this.checkAudioEntry(file.label, path, entry);
          continue;
        }
        if (kind === 'font') {
          const pathValue = strOf(entry['path']);
          if (!pathValue) {
            this.report.error(file.label, `${path}.path`, '字体缺少 path');
          } else {
            this.checkPath(file.label, `${path}.path`, pathValue, 'font');
          }
          if (strOf(entry['family']) === null) {
            this.report.error(file.label, `${path}.family`, '字体缺少 family');
          }
          continue;
        }
        if (kind === 'spritesheet' && !(id && SPRITE_SHEET_ID_LIST.includes(id))) {
          this.report.error(
            file.label,
            `${path}.kind`,
            '素材清单未给出该表排布时禁止登记为 spritesheet（不允许 AI 自行决定行列/方向顺序）',
          );
        }
        this.checkImageEntry(file.label, path, entry, name);
      }
    }
    const playerFile = files.get('player');
    if (playerFile) {
      const expectedPlayerSheetIds = [
        ...PLAYER_SPRITE_SHEET_IDS,
        ...DIRECTIONAL_PLAYER_SPRITE_SHEET_IDS,
        ...TRANSFORMED_PLAYER_SPRITE_SHEET_IDS,
        ...TRANSFORMED_PLAYER_ATTACK_SPRITE_SHEET_IDS,
      ];
      const sheetIds = playerFile.entries
        .filter((entry) => entry['kind'] === 'spritesheet')
        .map((entry) => strOf(entry['id']))
        .filter((id): id is string => id !== null);
      if (
        sheetIds.length !== expectedPlayerSheetIds.length ||
        expectedPlayerSheetIds.some((id) => !sheetIds.includes(id))
      ) {
        this.report.error(
          playerFile.label,
          '$.entries',
          `玩家 spritesheet 必须为 ${PLAYER_SPRITE_SHEET_IDS.length} 张基础表加 ${DIRECTIONAL_PLAYER_SPRITE_SHEET_IDS.length} 张方向攻击衍生表加 ${TRANSFORMED_PLAYER_SPRITE_SHEET_IDS.length} 张黄桃动作表加 ${TRANSFORMED_PLAYER_ATTACK_SPRITE_SHEET_IDS.length} 张黄桃攻击衍生表，实际 ${sheetIds.length}`,
        );
      }
      if (playerFile.entries.some((entry) => strOf(entry['id']) === 'player_death')) {
        this.report.error(
          playerFile.label,
          '$.entries',
          'player_death 表现方式未定案，不得登记任何条目',
        );
      }
    }
  }

  private checkAudioEntry(fileLabel: string, path: string, entry: Rec): void {
    const paths = arrayOf(entry['paths']);
    if (!paths || paths.length === 0) {
      this.report.error(fileLabel, `${path}.paths`, '音频必须给出至少一个兼容格式路径');
      return;
    }
    for (const [index, raw] of paths.entries()) {
      const value = strOf(raw);
      if (!value) {
        this.report.error(fileLabel, `${path}.paths[${index}]`, '路径必须是字符串');
        continue;
      }
      this.checkPath(fileLabel, `${path}.paths[${index}]`, value, 'audio');
    }
  }

  private checkImageEntry(fileLabel: string, path: string, entry: Rec, fileName: AssetsFileName): void {
    const rawPath = strOf(entry['path']);
    if (!rawPath) {
      this.report.error(fileLabel, `${path}.path`, '缺少 path');
    } else {
      this.checkPath(fileLabel, `${path}.path`, rawPath, 'image');
    }
    const frameSize = asRec(entry['frame_size']);
    const width = numOf(frameSize?.['width']);
    const height = numOf(frameSize?.['height']);
    if (!frameSize || width === null || height === null || width <= 0 || height <= 0) {
      this.report.error(fileLabel, `${path}.frame_size`, 'frame_size 必须是正数单帧尺寸');
    } else {
      for (const key of Object.keys(frameSize)) {
        if (key !== 'width' && key !== 'height') {
          this.report.error(fileLabel, `${path}.frame_size.${key}`, '未声明字段');
        }
      }
    }
    const anchor = asRec(entry['anchor']);
    if (!anchor) {
      this.report.error(fileLabel, `${path}.anchor`, '缺少显示锚点');
    } else {
      for (const key of Object.keys(anchor)) {
        if (key !== 'x' && key !== 'y') {
          this.report.error(fileLabel, `${path}.anchor.${key}`, '未声明字段');
        }
      }
      for (const key of ['x', 'y']) {
        const value = numOf(anchor[key]);
        if (value === null || value < 0 || value > 1) {
          this.report.error(fileLabel, `${path}.anchor.${key}`, 'anchor 必须在 0–1');
        }
      }
    }
    if (strOf(entry['kind']) !== 'spritesheet') return;

    const sheet = asRec(entry['sheet']);
    const frameCount = numOf(sheet?.['frame_count']);
    if (!sheet || frameCount === null || frameCount <= 0) {
      this.report.error(fileLabel, `${path}.sheet`, 'spritesheet 必须给出正数 frame_count');
      return;
    }
    for (const key of Object.keys(sheet)) {
      if (!['frame_count', 'margin_px', 'spacing_px'].includes(key)) {
        this.report.error(fileLabel, `${path}.sheet.${key}`, '未声明字段');
      }
    }
    for (const key of ['margin_px', 'spacing_px']) {
      const value = numOf(sheet[key]);
      if (value === null || value < 0 || !Number.isInteger(value)) {
        this.report.error(fileLabel, `${path}.sheet.${key}`, `${key} 必须是非负整数`);
      }
    }
    if (!Number.isInteger(frameCount)) {
      this.report.error(fileLabel, `${path}.sheet.frame_count`, 'frame_count 必须是整数');
    }
    const animations = arrayOf(entry['animations']);
    if (!animations || animations.length === 0) {
      // 交付清单显式给出列/行/帧数的静态变体表（地形中心变体、物体状态样张）允许没有动画。
      this.report.warn(
        fileLabel,
        `${path}.animations`,
        'spritesheet 未登记动画，按静态变体表使用（帧序由素材清单给定）',
      );
      return;
    }
    const animIds = new Set<string>();
    const covered = new Set<number>();
    for (const [animIndex, raw] of animations.entries()) {
      const anim = asRec(raw);
      const animPath = `${path}.animations[${animIndex}]`;
      if (!anim) {
        this.report.error(fileLabel, animPath, '必须是对象');
        continue;
      }
      for (const key of Object.keys(anim)) {
        if (!['id', 'frames', 'frame_rate', 'repeat'].includes(key)) {
          this.report.error(fileLabel, `${animPath}.${key}`, '未声明字段');
        }
      }
      const animId = strOf(anim['id']);
      if (!animId || !isSnakeCase(animId)) {
        this.report.error(fileLabel, `${animPath}.id`, '动画 ID 必须 snake_case');
      } else if (animIds.has(animId)) {
        this.report.error(fileLabel, `${animPath}.id`, `动画 ID 重复：${animId}`);
      } else {
        animIds.add(animId);
      }
      const frames = arrayOf(anim['frames']);
      if (!frames || frames.length === 0) {
        this.report.error(fileLabel, `${animPath}.frames`, 'frames 不能为空');
        continue;
      }
      for (const [frameIndex, rawFrame] of frames.entries()) {
        const frame = numOf(rawFrame);
        if (frame === null || !Number.isInteger(frame) || frame < 0) {
          this.report.error(fileLabel, `${animPath}.frames[${frameIndex}]`, '帧索引必须是非负整数');
          continue;
        }
        if (frameCount !== null && frame >= frameCount) {
          this.report.error(
            fileLabel,
            `${animPath}.frames[${frameIndex}]`,
            `帧索引越界：${frame} >= frame_count ${frameCount}`,
          );
        }
        covered.add(frame);
      }
      const rate = numOf(anim['frame_rate']);
      if (rate === null || rate <= 0) {
        this.report.error(fileLabel, `${animPath}.frame_rate`, 'frame_rate 必须为正');
      }
      const repeat = numOf(anim['repeat']);
      if (repeat === null || (repeat !== -1 && repeat < 0)) {
        this.report.error(fileLabel, `${animPath}.repeat`, 'repeat 必须是 -1 或非负整数');
      }
    }
    if (frameCount !== null && covered.size !== frameCount) {
      this.report.warn(
        fileLabel,
        `${path}.animations`,
        `动画未覆盖全部 ${frameCount} 帧（缺 ${Array.from({ length: frameCount }, (_, i) => i).filter((i) => !covered.has(i)).join(',')}）`,
      );
    }
    if (fileName === 'player' && strOf(entry['id']) === 'player_run') {
      this.checkPlayerRunRowOrder(path, animations);
    }
  }

  private checkPlayerRunRowOrder(path: string, animations: unknown[]): void {
    const expected: Array<[string, number]> = [
      ['run_down', 0],
      ['run_up', 6],
      ['run_left', 12],
      ['run_right', 18],
    ];
    for (const [animId, firstFrame] of expected) {
      const anim = animations
        .map(asRec)
        .find((candidate) => candidate && strOf(candidate['id']) === animId);
      if (!anim) {
        this.report.error('src/data/assets/player.json', `${path}.animations`, `缺少 ${animId}`);
        continue;
      }
      const frames = arrayOf(anim['frames'])?.map(numOf) ?? [];
      if (frames[0] !== firstFrame) {
        this.report.error(
          'src/data/assets/player.json',
          `${path}.animations`,
          `${animId} 起始帧必须是 ${firstFrame}（行序 down/up/left/right）`,
        );
      }
    }
  }

  private checkPath(fileLabel: string, path: string, rawPath: string, kind: 'image' | 'audio' | 'font'): void {
    const problem = validateAssetPath(rawPath, kind);
    if (problem) {
      this.report.error(fileLabel, path, `${rawPath}：${problem}`);
      return;
    }
    if (!this.options.assetExists(rawPath)) {
      this.missingAssetCount += 1;
      const message = `素材文件缺失：public/${rawPath}`;
      if (this.options.strictAssets) {
        this.report.error(fileLabel, path, message);
      } else {
        this.report.warn(fileLabel, path, message);
      }
    }
  }

  private checkCollision(fileLabel: string, path: string, raw: unknown): void {
    const collision = asRec(raw);
    if (!collision) {
      this.report.error(fileLabel, `${path}.collision`, '缺少逻辑碰撞体');
      return;
    }
    for (const key of Object.keys(collision)) {
      if (!COLLISION_KEYS.includes(key)) {
        this.report.error(fileLabel, `${path}.collision.${key}`, '未声明字段');
      }
    }
    const shape = strOf(collision['shape']);
    const offsetX = numOf(collision['center_offset_x']);
    const offsetY = numOf(collision['center_offset_y']);
    if (offsetX === null || offsetY === null) {
      this.report.error(fileLabel, `${path}.collision`, '必须显式给出 center_offset_x/y');
    }
    if (shape === 'rect') {
      const width = numOf(collision['width']);
      const height = numOf(collision['height']);
      if (width === null || height === null || width <= 0 || height <= 0) {
        this.report.error(fileLabel, `${path}.collision`, 'rect 需要正数 width/height');
      }
      if ('radius' in collision) {
        this.report.error(fileLabel, `${path}.collision.radius`, 'rect 不得同时填 radius');
      }
    } else if (shape === 'circle') {
      const radius = numOf(collision['radius']);
      if (radius === null || radius <= 0) {
        this.report.error(fileLabel, `${path}.collision`, 'circle 需要正数 radius');
      }
      if ('width' in collision || 'height' in collision) {
        this.report.error(fileLabel, `${path}.collision`, 'circle 不得同时填 rect 尺寸');
      }
    } else {
      this.report.error(fileLabel, `${path}.collision.shape`, 'shape 必须是 rect 或 circle');
    }
  }

  private checkPhysicalBlock(fileLabel: string, path: string, entry: Rec): void {
    const physical = asRec(entry['physical']);
    if (!physical) {
      this.report.error(fileLabel, `${path}.physical`, '缺少 physical 块');
      return;
    }
    for (const key of Object.keys(physical)) {
      if (!PHYSICAL_KEYS.includes(key)) {
        this.report.error(fileLabel, `${path}.physical.${key}`, `未声明的物理字段：${key}`);
      }
    }
    for (const key of PHYSICAL_KEYS) {
      if (key === 'anchored') continue;
      if (key in physical && numOf(physical[key]) === null) {
        this.report.error(fileLabel, `${path}.physical.${key}`, '必须是有限数值');
      }
    }
    if ('anchored' in physical && boolOf(physical['anchored']) === null) {
      this.report.error(fileLabel, `${path}.physical.anchored`, '必须是布尔');
    }
    if ((numOf(physical['mass']) ?? 0) <= 0) {
      this.report.error(fileLabel, `${path}.physical.mass`, 'mass 必须 > 0');
    }
    const restitution = numOf(physical['restitution']);
    if (restitution !== null && (restitution < 0 || restitution > 1)) {
      this.report.error(fileLabel, `${path}.physical.restitution`, 'restitution 必须在 0–1');
    }
    const magnetic = numOf(physical['magnetic_response']);
    if (magnetic !== null && (magnetic < 0 || magnetic > 1)) {
      this.report.error(fileLabel, `${path}.physical.magnetic_response`, '磁力响应必须在 0–1');
    }
    this.checkAttributeRanges(fileLabel, `${path}.physical`, physical, 'physical');
  }

  private checkElementalBlock(fileLabel: string, path: string, entry: Rec): void {
    const elemental = asRec(entry['elemental']);
    if (!elemental) {
      this.report.error(fileLabel, `${path}.elemental`, '缺少 elemental 块');
      return;
    }
    for (const key of Object.keys(elemental)) {
      if (!ELEMENTAL_KEYS.includes(key)) {
        this.report.error(fileLabel, `${path}.elemental.${key}`, `未声明的元素字段：${key}`);
      }
    }
    if ((numOf(elemental['heat_capacity']) ?? 0) <= 0) {
      this.report.error(fileLabel, `${path}.elemental.heat_capacity`, 'heat_capacity 必须 > 0');
    }
    this.checkAttributeRanges(fileLabel, `${path}.elemental`, elemental, 'elemental');
    const initial = asRec(entry['initial_state']);
    if (!initial) {
      this.report.error(fileLabel, `${path}.initial_state`, '缺少 initial_state 块');
      return;
    }
    for (const key of Object.keys(initial)) {
      if (!INITIAL_STATE_KEYS.includes(key)) {
        this.report.error(fileLabel, `${path}.initial_state.${key}`, `未声明字段：${key}`);
      }
    }
    this.checkAttributeRanges(fileLabel, `${path}.initial_state`, initial, 'initial_state');
  }

  private checkAttributeRanges(
    fileLabel: string,
    path: string,
    block: Rec,
    root: string,
  ): void {
    for (const [key, value] of Object.entries(block)) {
      const number = numOf(value);
      if (number === null) continue;
      const attribute = this.attributeIds.has(key);
      if (!attribute) continue;
      const bounds = this.attributeBounds.get(key);
      if (!bounds) continue;
      const { min, max, minExclusive } = bounds;
      if (minExclusive !== null && number <= minExclusive) {
        this.report.error(fileLabel, `${path}.${key}`, `${key} 必须 > ${minExclusive}`);
      }
      if (min !== null && number < min) {
        this.report.error(fileLabel, `${path}.${key}`, `${key} 低于下限 ${min}（配置错误不得静默 clamp）`);
      }
      if (max !== null && number > max) {
        this.report.error(fileLabel, `${path}.${key}`, `${key} 超过上限 ${max}（配置错误不得静默 clamp）`);
      }
      if (root === 'elemental' && key === 'heat_capacity' && number <= 0) {
        this.report.error(fileLabel, `${path}.${key}`, 'heat_capacity 必须 > 0');
      }
    }
  }

  private checkTagsCapsAndRules(
    fileLabel: string,
    path: string,
    entry: Rec,
    options: { allowEmptyTags?: boolean } = {},
  ): void {
    const tags = arrayOf(entry['tags']);
    if (!tags) {
      this.report.error(fileLabel, `${path}.tags`, 'tags 必须是数组');
    } else {
      if (tags.length === 0 && !options.allowEmptyTags) {
        this.report.error(fileLabel, `${path}.tags`, '定义条目至少要有一个类别标签');
      }
      for (const [index, raw] of tags.entries()) {
        const tag = strOf(raw);
        if (!tag || !isSnakeCase(tag)) {
          this.report.error(fileLabel, `${path}.tags[${index}]`, `标签必须 snake_case：${String(raw)}`);
        } else if (CAPABILITY_KEY_LIST.includes(tag)) {
          this.report.error(
            fileLabel,
            `${path}.tags[${index}]`,
            `布尔能力不得复制成标签：${tag}`,
          );
        }
      }
      if (new Set(tags).size !== tags.length) {
        this.report.error(fileLabel, `${path}.tags`, '标签重复（同义字段不复制两份）');
      }
    }
    const capabilities = asRec(entry['capabilities']);
    if (!capabilities) {
      this.report.error(fileLabel, `${path}.capabilities`, 'capabilities 必须是对象');
    } else {
      for (const key of Object.keys(capabilities)) {
        if (!CAPABILITY_KEY_LIST.includes(key)) {
          this.report.error(
            fileLabel,
            `${path}.capabilities.${key}`,
            `能力不在白名单（anchored/consumable 等有别的归属）：${key}`,
          );
        } else if (boolOf(capabilities[key]) !== true) {
          this.report.error(
            fileLabel,
            `${path}.capabilities.${key}`,
            '能力只登记 true，缺省即 false',
          );
        }
      }
    }
    const related = arrayOf(entry['related_rules']);
    if (!related) {
      this.report.error(fileLabel, `${path}.related_rules`, 'related_rules 必须是数组');
    } else {
      for (const [index, raw] of related.entries()) {
        const ruleId = strOf(raw);
        if (!ruleId || !this.ruleIds.has(ruleId)) {
          this.report.error(fileLabel, `${path}.related_rules[${index}]`, `未知规则 ID：${String(raw)}`);
        }
      }
    }
    const assetId = strOf(entry['asset_id']);
    if (!assetId) {
      this.report.error(fileLabel, `${path}.asset_id`, '缺少 asset_id');
    } else if (!this.assetIds.has(assetId)) {
      this.report.error(fileLabel, `${path}.asset_id`, `未知素材 ID：${assetId}`);
    }
  }

  private checkItems(file: ParsedFile | undefined): void {
    if (!file) return;
    this.checkIds(file);
    this.checkKeys(file, ITEM_KEYS);
    this.checkProvenance(file);
    for (const [index, entry] of file.entries.entries()) {
      const path = `$.entries[${index}]`;
      const id = this.entryId(file, index);
      if (strOf(entry['name']) === null) {
        this.report.error(file.label, `${path}.name`, '缺少名称');
      }
      const category = strOf(entry['category']);
      if (!category || !ITEM_CATEGORY_LIST.includes(category)) {
        this.report.error(file.label, `${path}.category`, `类别非法：${String(category)}`);
      }
      if (strOf(entry['design_state_payload']) === null) {
        this.report.error(file.label, `${path}.design_state_payload`, '必须逐字保留状态或载荷列');
      }
      const iconId = strOf(entry['icon_asset_id']);
      if (!iconId || !this.assetIds.has(iconId)) {
        this.report.error(file.label, `${path}.icon_asset_id`, `未知图标素材 ID：${String(iconId)}`);
      }
      const use = asRec(entry['use']);
      if (!use) {
        this.report.error(file.label, `${path}.use`, '缺少 use');
      } else {
        for (const key of Object.keys(use)) {
          if (!['mode', 'aim', 'speed', 'range_px'].includes(key)) {
            this.report.error(file.label, `${path}.use.${key}`, '未声明字段');
          }
        }
        const mode = strOf(use['mode']);
        if (!mode || !USE_MODE_LIST.includes(mode)) {
          this.report.error(file.label, `${path}.use.mode`, `use.mode 非法：${String(mode)}`);
        }
        if (mode === 'throw') {
          const aim = strOf(use['aim']);
          if (!aim || !USE_AIM_LIST.includes(aim)) {
            this.report.error(file.label, `${path}.use.aim`, '投掷必须声明瞄准方式');
          }
          if ((numOf(use['speed']) ?? 0) <= 0) {
            this.report.error(file.label, `${path}.use.speed`, '投掷初速必须为正');
          }
          if ((numOf(use['range_px']) ?? 0) <= 0) {
            this.report.error(file.label, `${path}.use.range_px`, '投掷射程必须为正');
          }
        }
      }
      const inventory = asRec(entry['inventory']);
      const inventoryMode = strOf(inventory?.['mode']);
      if (!inventoryMode || !INVENTORY_MODE_LIST.includes(inventoryMode)) {
        this.report.error(file.label, `${path}.inventory.mode`, 'inventory.mode 非法');
      }
      const tags = arrayOf(entry['tags'])?.map(strOf) ?? [];
      const retained = tags.includes('retained');
      if (retained && inventoryMode === 'consumable') {
        this.report.error(
          file.label,
          `${path}.inventory.mode`,
          '场景保留物不能同时是可消耗库存（实例必须唯一关联）',
        );
      }
      this.checkItemPayload(file.label, path, entry);
      this.checkTagsCapsAndRules(file.label, path, entry);
      this.checkPhysicalBlock(file.label, path, entry);
      this.checkElementalBlock(file.label, path, entry);
      this.checkCollision(file.label, path, entry['collision']);
      const formId = strOf(entry['form_id']);
      if (formId !== null && !this.formIds.has(formId)) {
        this.report.error(file.label, `${path}.form_id`, `未知形态 ID：${formId}`);
      }
      if (this.weaponIds.has(id)) {
        this.report.error(file.label, `${path}.id`, '同一身份不能同时存在于 items 与 weapons');
      }
    }
  }

  private checkItemPayload(fileLabel: string, path: string, entry: Rec): void {
    const payload = entry['payload'];
    if (payload === undefined) return;
    const record = asRec(payload);
    if (!record) {
      this.report.error(fileLabel, `${path}.payload`, 'payload 必须是对象');
      return;
    }
    const keys = Object.keys(record);
    if (keys.length === 0) {
      this.report.error(fileLabel, `${path}.payload`, 'payload 不能为空对象');
    }
    const bounded = new Set([
      'heat',
      'fuel',
      'cold',
      'water_dose',
      'oil_dose',
      'surface_heat_max',
    ]);
    const positive = new Set(['radius_px', 'length_px', 'duration_ms']);
    for (const key of keys) {
      if (!(ITEM_PAYLOAD_KEYS as readonly string[]).includes(key)) {
        this.report.error(fileLabel, `${path}.payload.${key}`, '未声明的载荷字段');
        continue;
      }
      if (key === 'attraction') {
        if (boolOf(record[key]) === null) {
          this.report.error(fileLabel, `${path}.payload.attraction`, 'attraction 必须是布尔');
        }
        continue;
      }
      const value = numOf(record[key]);
      if (value === null || value < 0) {
        this.report.error(fileLabel, `${path}.payload.${key}`, '载荷必须是非负有限数');
        continue;
      }
      if (positive.has(key) && value <= 0) {
        this.report.error(fileLabel, `${path}.payload.${key}`, '载荷尺寸/时长必须为正');
      }
      if (bounded.has(key) && value > 100) {
        this.report.error(fileLabel, `${path}.payload.${key}`, '该载荷上限为 100');
      }
    }
  }

  private checkComponentParams(
    fileLabel: string,
    path: string,
    entry: Rec,
    componentId: string | null,
  ): void {
    const raw = entry['component_params'];
    if (componentId === 'spring_launcher') {
      const params = asRec(raw);
      if (!params) {
        this.report.error(fileLabel, `${path}.component_params`, '弹簧组件必须给出参数');
        return;
      }
      for (const key of Object.keys(params)) {
        if (!(COMPONENT_PARAM_KEYS as readonly string[]).includes(key)) {
          this.report.error(fileLabel, `${path}.component_params.${key}`, '未声明的组件参数');
          continue;
        }
        const value = numOf(params[key]);
        if (value === null || value <= 0) {
          this.report.error(
            fileLabel,
            `${path}.component_params.${key}`,
            '弹簧参数必须是正有限数',
          );
        }
      }
      for (const key of COMPONENT_PARAM_KEYS) {
        if (!(key in params)) {
          this.report.error(fileLabel, `${path}.component_params.${key}`, '缺少弹簧参数');
        }
      }
      return;
    }
    if (raw !== undefined) {
      this.report.error(
        fileLabel,
        `${path}.component_params`,
        '当前只有 spring_launcher 登记了结构化参数',
      );
    }
  }

  /**
   * 图标与定义双向闭合：每个道具/武器定义都要有 `<id>_icon`，反向也不留孤儿图标。
   * 具体数量（world 16 / icon 15）由 tests 断言，校验器只守关系，避免把常量抄成第二份契约。
   */
  private checkIconCoverage(
    items: ParsedFile | undefined,
    weapons: ParsedFile | undefined,
    assets: Map<AssetsFileName, ParsedFile>,
    supplementary?: ParsedFile,
  ): void {
    const file = assets.get('items');
    if (!file) return;
    const definitions: Array<{ label: string; path: string; entry: Rec }> = [];
    for (const source of [items, weapons, supplementary]) {
      if (!source) continue;
      source.entries.forEach((entry, index) => {
        definitions.push({ label: source.label, path: `$.entries[${index}]`, entry });
      });
    }
    const iconIds = new Set<string>();
    for (const entry of file.entries) {
      const id = strOf(entry['id']);
      if (id && id.endsWith('_icon')) {
        iconIds.add(id);
      }
    }
    const ownerOfIcon = new Set<string>();
    for (const definition of definitions) {
      const id = strOf(definition.entry['id']);
      if (!id) continue;
      ownerOfIcon.add(id);
      const reused = ICON_REUSE[id];
      if (reused !== undefined) {
        // 复用既有真实素材作图标（不新造 PNG）：豁免 `${id}_icon` 约定，但必须声明一致且素材存在。
        const declaredReuse = strOf(definition.entry['icon_asset_id']);
        if (declaredReuse !== reused) {
          this.report.error(definition.label, `${definition.path}.icon_asset_id`, `复用图标应为 ${reused}，实际 ${String(declaredReuse)}`);
        } else if (!this.assetIds.has(reused)) {
          this.report.error(definition.label, `${definition.path}.icon_asset_id`, `复用图标素材不存在：${reused}`);
        }
        continue;
      }
      const expected = `${id}_icon`;
      if (!iconIds.has(expected)) {
        this.report.error(file.label, `${definition.path}.id`, `缺少图标素材：${expected}`);
      }
      const declared = strOf(definition.entry['icon_asset_id']);
      if (declared !== null && declared !== expected) {
        this.report.error(
          definition.label,
          `${definition.path}.icon_asset_id`,
          `图标 ID 约定为 ${expected}，实际 ${String(declared)}`,
        );
      }
    }
    for (const iconId of iconIds) {
      const ownerId = iconId.slice(0, -'_icon'.length);
      if (!ownerOfIcon.has(ownerId)) {
        this.report.error(file.label, '$.entries', `图标 ${iconId} 没有对应的道具/武器定义`);
      }
    }
  }

  private checkWeapons(file: ParsedFile | undefined): void {
    if (!file) return;
    this.checkIds(file);
    this.checkKeys(file, WEAPON_KEYS);
    this.checkProvenance(file);
    for (const [index, entry] of file.entries.entries()) {
      const path = `$.entries[${index}]`;
      if (strOf(entry['category']) !== 'weapon') {
        this.report.error(file.label, `${path}.category`, '武器类别必须是 weapon');
      }
      for (const forbidden of ['physical', 'elemental', 'initial_state']) {
        if (forbidden in entry) {
          this.report.error(
            file.label,
            `${path}.${forbidden}`,
            '武器装备本体不参与场景物理，不得生成该块',
          );
        }
      }
      const attack = asRec(entry['attack']);
      if (!attack) {
        this.report.error(file.label, `${path}.attack`, '缺少 attack');
      } else {
        for (const key of Object.keys(attack)) {
          if (
            !['mode', 'base_damage', 'impulse', 'interval_ms', 'range_px', 'projectile_speed'].includes(
              key,
            )
          ) {
            this.report.error(file.label, `${path}.attack.${key}`, '未声明字段');
          }
        }
        const mode = strOf(attack['mode']);
        if (!mode || !ATTACK_MODE_LIST.includes(mode)) {
          this.report.error(file.label, `${path}.attack.mode`, `attack.mode 非法：${String(mode)}`);
        }
        if ((numOf(attack['base_damage']) ?? -1) < 0) {
          this.report.error(file.label, `${path}.attack.base_damage`, '基础伤害必须 >= 0');
        }
        if ((numOf(attack['impulse']) ?? -1) < 0) {
          this.report.error(file.label, `${path}.attack.impulse`, '冲量必须 >= 0');
        }
        if ((numOf(attack['interval_ms']) ?? 0) <= 0) {
          this.report.error(file.label, `${path}.attack.interval_ms`, '攻击间隔必须为正');
        }
        if (mode === 'projectile' && numOf(attack['range_px']) === null) {
          this.report.error(file.label, `${path}.attack.range_px`, '远程武器需要射程');
        }
        if (mode === 'projectile' && (numOf(attack['projectile_speed']) ?? 0) <= 0) {
          this.report.error(
            file.label,
            `${path}.attack.projectile_speed`,
            '远程武器需要正的弹丸速度',
          );
        }
        if (mode === 'melee' && numOf(attack['range_px']) === null) {
          this.report.error(file.label, `${path}.attack.range_px`, '近战武器需要命中范围');
        }
      }
      const ammo = asRec(entry['ammo']);
      if (ammo) {
        for (const key of Object.keys(ammo)) {
          if (!['policy', 'magazine_size', 'reserve_max'].includes(key)) {
            this.report.error(file.label, `${path}.ammo.${key}`, '未声明字段');
          }
        }
        if (strOf(ammo['policy']) !== 'tbd') {
          this.report.error(file.label, `${path}.ammo.policy`, '弹药方案未定案，只能登记 tbd');
        }
        if (strOf(entry['certainty']) !== 'tbd') {
          this.report.error(
            file.label,
            `${path}.certainty`,
            '存在待定弹药策略的武器必须标 certainty=tbd',
          );
        }
      }

      this.checkTagsCapsAndRules(file.label, path, entry);
      if ('collision' in entry) {
        this.checkCollision(file.label, path, entry['collision']);
      }
    }
  }

  private checkPlayer(file: ParsedFile | undefined, assets: Map<AssetsFileName, ParsedFile>): void {
    if (!file) return;
    this.checkIds(file);
    this.checkKeys(file, PLAYER_KEYS);
    this.checkProvenance(file);
    if (file.entries.length !== 1) {
      this.report.error(file.label, '$.entries', `player.json 必须恰好一条定义，实际 ${file.entries.length}`);
    }
    for (const [index, entry] of file.entries.entries()) {
      const path = `$.entries[${index}]`;
      if (strOf(entry['id']) !== 'player') {
        this.report.error(file.label, `${path}.id`, '玩家定义 ID 必须是 player');
      }
      const stats = asRec(entry['stats']);
      if (!stats) {
        this.report.error(file.label, `${path}.stats`, '缺少 stats');
      } else {
        for (const key of Object.keys(stats)) {
          if (!['hp', 'speed', 'throw_speed_multiplier'].includes(key)) {
            this.report.error(file.label, `${path}.stats.${key}`, '未声明字段');
          }
        }
        if ((numOf(stats['hp']) ?? 0) <= 0) {
          this.report.error(file.label, `${path}.stats.hp`, 'hp 必须为正');
        }
        if ((numOf(stats['speed']) ?? 0) <= 0) {
          this.report.error(file.label, `${path}.stats.speed`, 'speed 必须为正');
        }
      }
      const inventory = asRec(entry['inventory']);
      if ((numOf(inventory?.['slot_count']) ?? 0) !== 6) {
        this.report.error(file.label, `${path}.inventory.slot_count`, '快捷格必须为 6');
      }
      if ((numOf(inventory?.['weapon_slot_count']) ?? 0) !== 2) {
        this.report.error(
          file.label,
          `${path}.inventory.weapon_slot_count`,
          '武器独立于快捷格（手枪+刀）',
        );
      }
      this.checkTagsCapsAndRules(file.label, path, entry, { allowEmptyTags: true });
      this.checkPhysicalBlock(file.label, path, entry);
      this.checkElementalBlock(file.label, path, entry);
      this.checkCollision(file.label, path, entry['collision']);
      this.checkResistance(file.label, path, entry);
      const assetId = strOf(entry['asset_id']);
      const playerSheets = assets.get('player')?.entries ?? [];
      if (assetId && !playerSheets.some((sheet) => strOf(sheet['id']) === assetId)) {
        this.report.error(file.label, `${path}.asset_id`, `player 素材表中不存在 ${assetId}`);
      }
    }
  }

  private checkResistance(fileLabel: string, path: string, entry: Rec): void {
    const resistance = asRec(entry['resistance']);
    if (!resistance) {
      this.report.error(fileLabel, `${path}.resistance`, '缺少 resistance（可为空对象）');
      return;
    }
    for (const key of Object.keys(resistance)) {
      if (!RESISTANCE_KEY_LIST.includes(key)) {
        this.report.error(fileLabel, `${path}.resistance.${key}`, `未声明抗性通道：${key}`);
      } else {
        const value = numOf(resistance[key]);
        if (value === null || value < 0 || value > 1) {
          this.report.error(fileLabel, `${path}.resistance.${key}`, '抗性必须在 0–1');
        }
      }
    }
  }

  private enemyLikeKeys(entry: Rec, fileLabel: string, path: string): void {
    const stats = asRec(entry['stats']);
    if (!stats) {
      this.report.error(fileLabel, `${path}.stats`, '缺少 stats');
      return;
    }
    for (const key of Object.keys(stats)) {
      if (!['hp', 'speed', 'touch_damage'].includes(key)) {
        this.report.error(fileLabel, `${path}.stats.${key}`, '未声明字段');
      }
    }
    if ((numOf(stats['hp']) ?? 0) <= 0) {
      this.report.error(fileLabel, `${path}.stats.hp`, 'hp 必须为正');
    }
    if ((numOf(stats['speed']) ?? -1) < 0) {
      this.report.error(fileLabel, `${path}.stats.speed`, 'speed 必须 >= 0');
    }
  }

  private checkDrop(fileLabel: string, path: string, entry: Rec): void {
    const dropId = strOf(entry['drop_id']);
    if (dropId !== undefined && dropId !== null && !this.rewardIds.has(dropId)) {
      this.report.error(fileLabel, `${path}.drop_id`, `未知奖励 ID：${String(dropId)}`);
    }
  }

  private checkEnemies(file: ParsedFile | undefined, _assets: Map<AssetsFileName, ParsedFile>): void {
    if (!file) return;
    this.checkIds(file);
    this.checkKeys(file, ENEMY_KEYS);
    this.checkProvenance(file);
    for (const [index, entry] of file.entries.entries()) {
      const path = `$.entries[${index}]`;
      this.enemyLikeKeys(entry, file.label, path);
      this.checkTagsCapsAndRules(file.label, path, entry);
      this.checkPhysicalBlock(file.label, path, entry);
      this.checkElementalBlock(file.label, path, entry);
      this.checkCollision(file.label, path, entry['collision']);
      this.checkResistance(file.label, path, entry);
      this.checkDrop(file.label, path, entry);
      const behavior = asRec(entry['behavior']);
      if (!behavior) {
        this.report.error(file.label, `${path}.behavior`, '缺少 behavior');
      } else {
        for (const key of Object.keys(behavior)) {
          if (!['strategy_id', 'params'].includes(key)) {
            this.report.error(file.label, `${path}.behavior.${key}`, '未声明字段');
          }
        }
        const strategy = strOf(behavior['strategy_id']);
        if (!strategy || !(BEHAVIOR_STRATEGY_IDS as readonly string[]).includes(strategy)) {
          this.report.error(file.label, `${path}.behavior.strategy_id`, `未注册行为：${String(strategy)}`);
        }
        const params = asRec(behavior['params']);
        if (!params) {
          this.report.error(file.label, `${path}.behavior.params`, 'params 必须是对象');
        }
      }
      if ('unique_per_run' in entry && boolOf(entry['unique_per_run']) === null) {
        this.report.error(file.label, `${path}.unique_per_run`, '必须是布尔');
      }
    }
  }

  private checkBosses(file: ParsedFile | undefined, _assets: Map<AssetsFileName, ParsedFile>): void {
    if (!file) return;
    this.checkIds(file);
    this.checkKeys(file, BOSS_KEYS);
    this.checkProvenance(file);
    for (const [index, entry] of file.entries.entries()) {
      const path = `$.entries[${index}]`;
      this.enemyLikeKeys(entry, file.label, path);
      this.checkTagsCapsAndRules(file.label, path, entry);
      this.checkPhysicalBlock(file.label, path, entry);
      this.checkElementalBlock(file.label, path, entry);
      this.checkCollision(file.label, path, entry['collision']);
      this.checkResistance(file.label, path, entry);
      this.checkDrop(file.label, path, entry);
      const phases = arrayOf(entry['phases']) ?? [];
      const attacks = arrayOf(entry['attacks']) ?? [];
      const attackIds = new Set<string>();
      attacks.forEach((raw, attackIndex) => {
        const attack = asRec(raw);
        if (!attack) {
          this.report.error(file.label, `${path}.attacks[${attackIndex}]`, '必须是对象');
          return;
        }
        for (const key of Object.keys(attack)) {
          if (![
            'id',
            'name',
            'animation_id',
            'damage',
            'impulse',
            'radius_px',
            'windup_ms',
            'active_ms',
            'recovery_ms',
          ].includes(key)) {
            this.report.error(file.label, `${path}.attacks[${attackIndex}].${key}`, '未声明字段');
          }
        }
        const attackId = strOf(attack['id']);
        if (attackId) attackIds.add(attackId);
      });
      phases.forEach((raw, phaseIndex) => {
        const phase = asRec(raw);
        if (!phase) {
          this.report.error(file.label, `${path}.phases[${phaseIndex}]`, '必须是对象');
          return;
        }
        for (const key of Object.keys(phase)) {
          if (!['id', 'trigger', 'trigger_hp_ratio', 'time_multiplier', 'attack_ids'].includes(key)) {
            this.report.error(file.label, `${path}.phases[${phaseIndex}].${key}`, '未声明字段');
          }
        }
        for (const [refIndex, rawAttackId] of (arrayOf(phase['attack_ids']) ?? []).entries()) {
          const attackId = strOf(rawAttackId);
          if (!attackId || !attackIds.has(attackId)) {
            this.report.error(
              file.label,
              `${path}.phases[${phaseIndex}].attack_ids[${refIndex}]`,
              `未定义的阶段招式：${String(rawAttackId)}`,
            );
          }
        }
      });
    }
  }

  private checkObjects(file: ParsedFile | undefined, _assets: Map<AssetsFileName, ParsedFile>): void {
    if (!file) return;
    this.checkIds(file);
    this.checkKeys(file, OBJECT_KEYS);
    this.checkProvenance(file);
    for (const [index, entry] of file.entries.entries()) {
      const path = `$.entries[${index}]`;
      const category = strOf(entry['category']);
      if (!category || !OBJECT_CATEGORY_LIST.includes(category)) {
        this.report.error(file.label, `${path}.category`, `对象类别非法：${String(category)}`);
      }
      const material = strOf(entry['material']);
      if (!material || !isSnakeCase(material)) {
        this.report.error(file.label, `${path}.material`, 'material 必须 snake_case');
      }
      const componentId = strOf(entry['component_id']);
      if (componentId !== null && !COMPONENT_ID_LIST.includes(componentId)) {
        this.report.error(file.label, `${path}.component_id`, `未注册机关组件：${componentId}`);
      }
      this.checkComponentParams(file.label, path, entry, componentId);
      this.checkTagsCapsAndRules(file.label, path, entry);
      this.checkPhysicalBlock(file.label, path, entry);
      this.checkElementalBlock(file.label, path, entry);
      this.checkCollision(file.label, path, entry['collision']);
      this.checkResistance(file.label, path, entry);
    }
  }

  private checkTerrainGameplay(
    file: ParsedFile | undefined,
    _assets: Map<AssetsFileName, ParsedFile>,
  ): void {
    if (!file) return;
    this.checkIds(file);
    this.checkKeys(file, TERRAIN_KEYS);
    this.checkProvenance(file);
    for (const [index, entry] of file.entries.entries()) {
      const path = `$.entries[${index}]`;
      const id = this.entryId(file, index);
      if (strOf(entry['category']) !== 'terrain') {
        this.report.error(file.label, `${path}.category`, '地形条目的 category 必须是 terrain');
      }
      for (const key of ['walkable', 'collides', 'swimmable', 'is_overlay']) {
        if (boolOf(entry[key]) === null) {
          this.report.error(file.label, `${path}.${key}`, '必须是布尔');
        }
      }
      if (boolOf(entry['walkable']) === true) {
        this.walkableTerrain.add(id);
      }
      const friction = numOf(entry['friction_multiplier']);
      if (friction === null || friction <= 0) {
        this.report.error(file.label, `${path}.friction_multiplier`, '摩擦倍率必须 > 0');
      }
      const isOverlay = boolOf(entry['is_overlay']);
      const base = strOf(entry['base_terrain_id']);
      if (!base) {
        this.report.error(file.label, `${path}.base_terrain_id`, '必须给出底层地形');
      } else if (isOverlay === false && base !== id) {
        this.report.error(
          file.label,
          `${path}.base_terrain_id`,
          '非覆盖态的底层地形必须指向自身（融冰恢复底层，不丢掉原始身份）',
        );
      }
      if (
        boolOf(entry['walkable']) === false &&
        boolOf(entry['collides']) === false &&
        boolOf(entry['swimmable']) === false
      ) {
        this.report.warn(
          file.label,
          `${path}.walkable`,
          '既不可通行也不碰撞：实体将直接穿过',
        );
      }
      const tileset = asRec(entry['tileset']);
      if (!tileset) {
        this.report.error(file.label, `${path}.tileset`, '缺少 tileset 引用');
      } else {
        for (const key of Object.keys(tileset)) {
          if (!['asset_id', 'tile_width', 'tile_height', 'first_gid'].includes(key)) {
            this.report.error(file.label, `${path}.tileset.${key}`, '未声明字段');
          }
        }
        const tileAsset = strOf(tileset['asset_id']);
        if (!tileAsset || !this.assetIds.has(tileAsset)) {
          this.report.error(file.label, `${path}.tileset.asset_id`, `未知地形素材 ID：${String(tileAsset)}`);
        }
        for (const key of ['tile_width', 'tile_height']) {
          if ((numOf(tileset[key]) ?? 0) <= 0) {
            this.report.error(file.label, `${path}.tileset.${key}`, '必须是正数');
          }
        }
        if (numOf(tileset['first_gid']) === null) {
          this.report.error(file.label, `${path}.tileset.first_gid`, '缺少起始索引');
        }
      }
      this.checkTagsCapsAndRules(file.label, path, entry, { allowEmptyTags: true });
      this.checkPhysicalBlock(file.label, path, entry);
      this.checkElementalBlock(file.label, path, entry);
      this.checkCollision(file.label, path, entry['collision']);
    }
    const baseIds = BASE_TERRAIN_LIST;
    for (const baseId of baseIds) {
      if (!this.terrainIds.has(baseId)) {
        this.report.error(file.label, '$.entries', `缺少基础地形定义 ${baseId}`);
      }
    }
  }

  private checkForms(file: ParsedFile | undefined, _assets: Map<AssetsFileName, ParsedFile>): void {
    if (!file) return;
    this.checkIds(file);
    this.checkKeys(file, FORM_KEYS);
    this.checkProvenance(file);
    for (const [index, entry] of file.entries.entries()) {
      const path = `$.entries[${index}]`;
      const sourceItem = strOf(entry['source_item_id']);
      if (!sourceItem || !this.itemIds.has(sourceItem)) {
        this.report.error(file.label, `${path}.source_item_id`, `未知道具 ID：${String(sourceItem)}`);
      }
      const playerAsset = strOf(entry['player_asset_id']);
      if (playerAsset && !this.assetIds.has(playerAsset)) {
        this.report.error(file.label, `${path}.player_asset_id`, `未知素材 ID：${playerAsset}`);
      }
      const override = asRec(entry['attack_override']);
      if (override) {
        for (const key of Object.keys(override)) {
          if (key !== 'weapon_id') {
            this.report.error(file.label, `${path}.attack_override.${key}`, '未声明字段');
          }
        }
        const weaponId = strOf(override['weapon_id']);
        if (!weaponId || !this.weaponIds.has(weaponId)) {
          this.report.error(file.label, `${path}.attack_override.weapon_id`, `未知武器 ID：${String(weaponId)}`);
        }
      }
      const statOverrides = asRec(entry['stat_overrides']);
      if (statOverrides && Object.keys(statOverrides).length > 0) {
        this.report.error(
          file.label,
          `${path}.stat_overrides`,
          '变身数值覆盖未定案，必须保持空对象，不预设增伤',
        );
      }
      if (strOf(entry['certainty']) !== 'tbd') {
        this.report.error(file.label, `${path}.certainty`, '形态配置整体未定案，必须标 tbd');
      }
    }
  }

  private checkRewards(file: ParsedFile | undefined): void {
    if (!file) return;
    this.checkIds(file);
    this.checkKeys(file, REWARD_KEYS);
    this.checkProvenance(file);
    for (const [index, entry] of file.entries.entries()) {
      const path = `$.entries[${index}]`;
      const kind = strOf(entry['kind']);
      if (!kind || !REWARD_KIND_LIST.includes(kind)) {
        this.report.error(file.label, `${path}.kind`, `奖励类型非法：${String(kind)}`);
      }
      if (boolOf(entry['guaranteed']) === null) {
        this.report.error(file.label, `${path}.guaranteed`, '必须显式声明是否保底');
      }
      const items = arrayOf(entry['items']);
      if (!items) {
        this.report.error(file.label, `${path}.items`, 'items 必须是数组');
      } else {
        items.forEach((raw, itemIndex) => {
          const item = asRec(raw);
          if (!item) {
            this.report.error(file.label, `${path}.items[${itemIndex}]`, '必须是对象');
            return;
          }
          for (const key of Object.keys(item)) {
            if (!['item_id', 'count'].includes(key)) {
              this.report.error(file.label, `${path}.items[${itemIndex}].${key}`, '未声明字段');
            }
          }
          const itemId = strOf(item['item_id']);
          if (!itemId || (!this.itemIds.has(itemId) && !this.weaponIds.has(itemId))) {
            this.report.error(file.label, `${path}.items[${itemIndex}].item_id`, `未知物品 ID：${String(itemId)}`);
          }
          const count = numOf(item['count']);
          if (count === null || count <= 0 || !Number.isInteger(count)) {
            this.report.error(file.label, `${path}.items[${itemIndex}].count`, '数量必须是正整数');
          }
        });
      }
      const cost = arrayOf(entry['cost']);
      if (!cost) {
        this.report.error(file.label, `${path}.cost`, 'cost 必须是数组（可为空）');
      } else {
        cost.forEach((raw, costIndex) => {
          const row = asRec(raw);
          if (!row) {
            this.report.error(file.label, `${path}.cost[${costIndex}]`, '必须是对象');
            return;
          }
          for (const key of Object.keys(row)) {
            if (!['resource_id', 'amount'].includes(key)) {
              this.report.error(file.label, `${path}.cost[${costIndex}].${key}`, '未声明字段');
            }
          }
          const resourceId = strOf(row['resource_id']);
          if (!resourceId || !RESOURCE_ID_LIST.includes(resourceId)) {
            this.report.error(
              file.label,
              `${path}.cost[${costIndex}].resource_id`,
              `未登记资源 ID：${String(resourceId)}`,
            );
          }
          if ((numOf(row['amount']) ?? 0) <= 0) {
            this.report.error(file.label, `${path}.cost[${costIndex}].amount`, '数量必须为正');
          }
        });
      }
      const relatedRule = strOf(entry['related_rule_id']);
      if (relatedRule !== null && !this.ruleIds.has(relatedRule)) {
        this.report.error(file.label, `${path}.related_rule_id`, `未知规则 ID：${relatedRule}`);
      }
    }
  }

  private checkLevels(files: Map<LevelFileName, ParsedFile>): void {
    const pools = new Set<string>();
    const mapConfig = files.get('map_config');
    if (mapConfig) {
      this.checkIds(mapConfig);
      this.checkKeys(mapConfig, MAP_CONFIG_KEYS);
      this.checkProvenance(mapConfig);
      for (const [index, entry] of mapConfig.entries.entries()) {
        const path = `$.entries[${index}]`;
        const kind = strOf(entry['kind']);
        if (!kind || !MAP_CONFIG_KIND_LIST.includes(kind)) {
          this.report.error(mapConfig.label, `${path}.kind`, `kind 非法：${String(kind)}`);
          continue;
        }
        const levelId = strOf(entry['level_id']);
        if (kind !== 'seed_policy' && levelId && !files.has(levelId as LevelFileName)) {
          this.report.error(mapConfig.label, `${path}.level_id`, `未知关卡：${levelId}`);
        }
        if (kind === 'random_pool') {
          pools.add(strOf(entry['id']) ?? '');
          if (!arrayOf(entry['allowed_ids']) || arrayOf(entry['allowed_ids'])?.length === 0) {
            this.report.error(mapConfig.label, `${path}.allowed_ids`, '随机池必须有白名单');
          }
          if (!strOf(entry['points_group'])) {
            this.report.error(mapConfig.label, `${path}.points_group`, '随机池必须绑定点位组');
          }
          if ((numOf(entry['roll_count']) ?? 0) <= 0) {
            this.report.error(mapConfig.label, `${path}.roll_count`, 'roll_count 必须为正');
          }
          for (const [refIndex, raw] of (arrayOf(entry['allowed_ids']) ?? []).entries()) {
            const allowed = strOf(raw) ?? '';
            if (!this.itemIds.has(allowed) && !this.objectIds.has(allowed) && !this.enemyIds.has(allowed)) {
              this.report.error(
                mapConfig.label,
                `${path}.allowed_ids[${refIndex}]`,
                `白名单 ID 不存在：${allowed}`,
              );
            }
          }
        }
        if (kind === 'reachability') {
          if ((numOf(entry['max_attempts']) ?? 0) <= 0) {
            this.report.error(mapConfig.label, `${path}.max_attempts`, 'max_attempts 必须为正');
          }
          if (strOf(entry['fallback']) !== 'fixed_layout') {
            this.report.error(
              mapConfig.label,
              `${path}.fallback`,
              '可达性失败必须回退到已验证固定布局',
            );
          }
        }
        if (kind === 'seed_policy' && numOf(entry['fixed_seed']) === null) {
          this.report.error(mapConfig.label, `${path}.fixed_seed`, '演示种子必须是确定数值');
        }
      }
    }

    for (const [name, file] of files) {
      if (name === 'map_config') continue;
      this.checkIds(file);
      this.checkKeys(file, LEVEL_KEYS);
      this.checkProvenance(file);
      for (const [index, entry] of file.entries.entries()) {
        this.checkLevelEntry(file.label, `$.entries[${index}]`, entry, pools);
      }
    }
  }

  private checkLevelEntry(
    fileLabel: string,
    path: string,
    entry: Rec,
    pools: Set<string>,
  ): void {
    const biome = strOf(entry['biome']);
    if (!biome || !BIOME_LIST.includes(biome)) {
      this.report.error(fileLabel, `${path}.biome`, `biome 非法：${String(biome)}`);
    }
    if (numOf(entry['tile_size']) !== 16) {
      this.report.error(fileLabel, `${path}.tile_size`, '第一版网格固定 16px');
    }
    const width = numOf(entry['width_tiles']) ?? 0;
    const height = numOf(entry['height_tiles']) ?? 0;
    const rows = arrayOf(entry['rows'])?.map(strOf) ?? [];
    if (rows.length !== height) {
      this.report.error(fileLabel, `${path}.rows`, `行数 ${rows.length} 与 height_tiles ${height} 不一致`);
    }
    rows.forEach((row, rowIndex) => {
      if (row !== null && row.length !== width) {
        this.report.error(
          fileLabel,
          `${path}.rows[${rowIndex}]`,
          `列数 ${row?.length} 与 width_tiles ${width} 不一致`,
        );
      }
    });
    const palette = asRec(entry['terrain_palette']);
    if (!palette) {
      this.report.error(fileLabel, `${path}.terrain_palette`, '缺少字符→地形映射');
      return;
    }
    for (const [char, terrainId] of Object.entries(palette)) {
      if (char.length !== 1) {
        this.report.error(fileLabel, `${path}.terrain_palette`, `键必须是单个字符：${char}`);
      }
      if (typeof terrainId !== 'string' || !this.terrainIds.has(terrainId)) {
        this.report.error(
          fileLabel,
          `${path}.terrain_palette.${char}`,
          `未知地形 ID：${String(terrainId)}`,
        );
      }
    }
    for (const [rowIndex, row] of rows.entries()) {
      for (const char of row ?? '') {
        if (!(char in palette)) {
          this.report.error(
            fileLabel,
            `${path}.rows[${rowIndex}]`,
            `字符 ${char} 不在 terrain_palette 中`,
          );
          break;
        }
      }
    }
    const pointOf = (raw: unknown): { x: number; y: number } | null => {
      const point = asRec(raw);
      if (!point) return null;
      for (const key of Object.keys(point)) {
        if (!['x_tiles', 'y_tiles'].includes(key)) {
          this.report.error(fileLabel, `${path}`, `点位含未声明字段 ${key}`);
        }
      }
      const x = numOf(point['x_tiles']);
      const y = numOf(point['y_tiles']);
      if (x === null || y === null) return null;
      return { x, y };
    };
    const inBounds = (point: { x: number; y: number } | null): point is { x: number; y: number } => {
      if (!point) return false;
      if (point.x < 0 || point.y < 0 || point.x >= width || point.y >= height) {
        this.report.error(fileLabel, path, `点位越界：${point.x},${point.y}`);
        return false;
      }
      return true;
    };
    const terrainAt = (point: { x: number; y: number }): string | null => {
      const char = rows[point.y]?.[point.x];
      if (char === undefined) return null;
      const value = palette[char];
      return typeof value === 'string' ? value : null;
    };
    const walkableAt = (point: { x: number; y: number }): boolean =>
      this.walkableTerrain.has(terrainAt(point) ?? '');

    const spawn = pointOf(entry['spawn']);
    if (!inBounds(spawn)) {
      this.report.error(fileLabel, `${path}.spawn`, '出生点缺失或越界');
    } else if (!walkableAt(spawn)) {
      this.report.error(fileLabel, `${path}.spawn`, '出生点不可通行');
    }
    const entryPoint = pointOf(entry['entry']);
    if (!inBounds(entryPoint)) {
      this.report.error(fileLabel, `${path}.entry`, '层入口缺失或越界');
    }
    const exitRaw = entry['exit'];
    if (exitRaw !== null) {
      const exit = pointOf(exitRaw);
      if (!inBounds(exit)) {
        this.report.error(fileLabel, `${path}.exit`, '层间入口缺失或越界');
      }
    }
    const goalRaw = entry['goal'];
    if (goalRaw !== null) {
      const goal = pointOf(goalRaw);
      if (!inBounds(goal)) {
        this.report.error(fileLabel, `${path}.goal`, '通关终点缺失或越界');
      }
    }
    if (inBounds(entryPoint) && inBounds(spawn) && !this.isConnected(rows, palette, entryPoint, spawn)) {
      this.report.error(fileLabel, `${path}.spawn`, '出生点与层入口不连通');
    }
    if (inBounds(entryPoint) && exitRaw !== null && inBounds(pointOf(exitRaw))) {
      if (!this.isConnected(rows, palette, entryPoint, pointOf(exitRaw) as { x: number; y: number })) {
        this.report.error(fileLabel, `${path}.exit`, '入口到层间入口不可达（关键通路不能软锁）');
      }
    }
    if (inBounds(entryPoint) && goalRaw !== null && inBounds(pointOf(goalRaw))) {
      if (!this.isConnected(rows, palette, entryPoint, pointOf(goalRaw) as { x: number; y: number })) {
        this.report.error(fileLabel, `${path}.goal`, '入口到通关终点不可达');
      }
    }

    const instanceIds = new Set<string>();
    for (const [index, raw] of (arrayOf(entry['object_placements']) ?? []).entries()) {
      const placement = asRec(raw);
      const placementPath = `${path}.object_placements[${index}]`;
      if (!placement) {
        this.report.error(fileLabel, placementPath, '必须是对象');
        continue;
      }
      for (const key of Object.keys(placement)) {
        if (!['instance_id', 'definition_id', 'x_tiles', 'y_tiles', 'facing'].includes(key)) {
          this.report.error(fileLabel, `${placementPath}.${key}`, '未声明字段');
        }
      }
      const instanceId = strOf(placement['instance_id']);
      if (!instanceId || !isSnakeCase(instanceId)) {
        this.report.error(fileLabel, `${placementPath}.instance_id`, 'instance_id 必须 snake_case');
      } else if (instanceIds.has(instanceId)) {
        this.report.error(fileLabel, `${placementPath}.instance_id`, `实例 ID 重复：${instanceId}`);
      } else {
        instanceIds.add(instanceId);
      }
      const definitionId = strOf(placement['definition_id']);
      if (!definitionId || !this.objectIds.has(definitionId)) {
        this.report.error(fileLabel, `${placementPath}.definition_id`, `未知对象定义：${String(definitionId)}`);
      }
      const point = pointOf(placement);
      if (!inBounds(point)) {
        this.report.error(fileLabel, placementPath, '对象摆放越界');
      }
      if (numOf(placement['facing']) === null && 'facing' in placement) {
        this.report.error(fileLabel, `${placementPath}.facing`, '朝向必须是弧度数值');
      }
    }

    const encounterIds = new Set<string>();
    for (const [index, raw] of (arrayOf(entry['encounters']) ?? []).entries()) {
      const encounter = asRec(raw);
      const encounterPath = `${path}.encounters[${index}]`;
      if (!encounter) {
        this.report.error(fileLabel, encounterPath, '必须是对象');
        continue;
      }
      for (const key of Object.keys(encounter)) {
        if (!['encounter_id', 'enemy_ids', 'x_tiles', 'y_tiles', 'reward_id', 'repeatable'].includes(key)) {
          this.report.error(fileLabel, `${encounterPath}.${key}`, '未声明字段');
        }
      }
      const encounterId = strOf(encounter['encounter_id']);
      if (!encounterId || encounterIds.has(encounterId)) {
        this.report.error(fileLabel, `${encounterPath}.encounter_id`, `遭遇 ID 缺失或重复：${String(encounterId)}`);
      } else {
        encounterIds.add(encounterId);
      }
      const enemyIds = arrayOf(encounter['enemy_ids'])?.map(strOf) ?? [];
      if (enemyIds.length === 0) {
        this.report.error(fileLabel, `${encounterPath}.enemy_ids`, '遭遇必须列出敌人');
      }
      for (const enemyId of enemyIds) {
        if (!enemyId || !this.enemyIds.has(enemyId)) {
          this.report.error(fileLabel, `${encounterPath}.enemy_ids`, `未知敌人：${String(enemyId)}`);
        }
      }
      if (!inBounds(pointOf(encounter))) {
        this.report.error(fileLabel, encounterPath, '遭遇点越界');
      }
      const rewardId = strOf(encounter['reward_id']);
      if (rewardId !== null && !this.rewardIds.has(rewardId)) {
        this.report.error(fileLabel, `${encounterPath}.reward_id`, `未知奖励：${rewardId}`);
      }
      if (boolOf(encounter['repeatable']) === null) {
        this.report.error(fileLabel, `${encounterPath}.repeatable`, '必须显式声明是否可重复');
      }
    }

    for (const [index, raw] of (arrayOf(entry['supply_points']) ?? []).entries()) {
      const supply = asRec(raw);
      const supplyPath = `${path}.supply_points[${index}]`;
      if (!supply) {
        this.report.error(fileLabel, supplyPath, '必须是对象');
        continue;
      }
      for (const key of Object.keys(supply)) {
        if (!['id', 'reward_id', 'x_tiles', 'y_tiles'].includes(key)) {
          this.report.error(fileLabel, `${supplyPath}.${key}`, '未声明字段');
        }
      }
      const rewardId = strOf(supply['reward_id']);
      if (!rewardId || !this.rewardIds.has(rewardId)) {
        this.report.error(fileLabel, `${supplyPath}.reward_id`, `未知兑换配置：${String(rewardId)}`);
      }
      if (!inBounds(pointOf(supply))) {
        this.report.error(fileLabel, supplyPath, '补给点越界');
      }
    }

    for (const [index, raw] of (arrayOf(entry['random_points']) ?? []).entries()) {
      const point = asRec(raw);
      const pointPath = `${path}.random_points[${index}]`;
      if (!point) {
        this.report.error(fileLabel, pointPath, '必须是对象');
        continue;
      }
      for (const key of Object.keys(point)) {
        if (!['id', 'pool_id', 'x_tiles', 'y_tiles'].includes(key)) {
          this.report.error(fileLabel, `${pointPath}.${key}`, '未声明字段');
        }
      }
      const poolId = strOf(point['pool_id']);
      if (!poolId || !pools.has(poolId)) {
        this.report.error(fileLabel, `${pointPath}.pool_id`, `未知随机池：${String(poolId)}`);
      }
      if (!inBounds(pointOf(point))) {
        this.report.error(fileLabel, pointPath, '随机点越界');
      }
    }

    const initialState = asRec(entry['initial_map_state']);
    if (!initialState) {
      this.report.error(fileLabel, `${path}.initial_map_state`, '缺少地图状态初值');
      return;
    }
    for (const key of Object.keys(initialState)) {
      if (!['terrain_overrides', 'timers'].includes(key)) {
        this.report.error(fileLabel, `${path}.initial_map_state.${key}`, '未声明字段');
      }
    }
    for (const [index, raw] of (arrayOf(initialState['terrain_overrides']) ?? []).entries()) {
      const override = asRec(raw);
      const overridePath = `${path}.initial_map_state.terrain_overrides[${index}]`;
      if (!override) {
        this.report.error(fileLabel, overridePath, '必须是对象');
        continue;
      }
      for (const key of Object.keys(override)) {
        if (!['x_tiles', 'y_tiles', 'terrain_id'].includes(key)) {
          this.report.error(fileLabel, `${overridePath}.${key}`, '未声明字段');
        }
      }
      const terrainId = strOf(override['terrain_id']);
      if (!terrainId || !this.terrainIds.has(terrainId)) {
        this.report.error(fileLabel, `${overridePath}.terrain_id`, `未知地形：${String(terrainId)}`);
      }
      if (!inBounds(pointOf(override))) {
        this.report.error(fileLabel, overridePath, '覆盖格越界');
      }
    }
    for (const [index, raw] of (arrayOf(initialState['timers']) ?? []).entries()) {
      const timer = asRec(raw);
      const timerPath = `${path}.initial_map_state.timers[${index}]`;
      if (!timer) {
        this.report.error(fileLabel, timerPath, '必须是对象');
        continue;
      }
      for (const key of Object.keys(timer)) {
        if (!['state_id', 'remaining_ms'].includes(key)) {
          this.report.error(fileLabel, `${timerPath}.${key}`, '未声明字段');
        }
      }
      const stateId = strOf(timer['state_id']);
      if (!stateId || !this.stateIds.has(stateId)) {
        this.report.error(fileLabel, `${timerPath}.state_id`, `未知状态：${String(stateId)}`);
      }
      if ((numOf(timer['remaining_ms']) ?? 0) <= 0) {
        this.report.error(fileLabel, `${timerPath}.remaining_ms`, '剩余时间必须为正');
      }
    }
  }

  private isConnected(
    rows: (string | null)[],
    palette: Rec,
    from: { x: number; y: number },
    to: { x: number; y: number },
  ): boolean {
    const height = rows.length;
    const width = rows[0]?.length ?? 0;
    const walkable = (x: number, y: number): boolean => {
      const char = rows[y]?.[x];
      if (char === undefined || char === null) return false;
      const terrainId = palette[char];
      return typeof terrainId === 'string' && this.walkableTerrain.has(terrainId);
    };
    if (!walkable(from.x, from.y)) return false;
    if (!walkable(to.x, to.y)) return false;
    const directions = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const;
    const seen = new Set<string>([`${from.x},${from.y}`]);
    const queue: Array<{ x: number; y: number }> = [from];
    for (let head = 0; head < queue.length; head += 1) {
      const current = queue[head];
      if (!current) continue;
      if (current.x === to.x && current.y === to.y) return true;
      for (const [dx, dy] of directions) {
        const nx = current.x + dx;
        const ny = current.y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const key = `${nx},${ny}`;
        if (seen.has(key) || !walkable(nx, ny)) continue;
        seen.add(key);
        queue.push({ x: nx, y: ny });
      }
    }
    return false;
  }
}
