import type { ItemRowInput, WeaponRowInput } from '../../src/config/xlsxMap';
import {
  ELEMENTAL_ROWS,
  ITEM_ROWS,
  PHYSICAL_ROWS,
} from './designRows.generated';

export interface DesignRowSnapshot {
  id: string;
  /** 表头原文 → 单元格原文；缺格是空串，不补默认值。 */
  cells: Record<string, string>;
}

/** 武器不参与场景物理，道具总表里和消耗品混排，映射时按 ID 分流。 */
export const WEAPON_ROW_IDS = ['pistol', 'knife'] as const;

/**
 * 道具总表第 12 列之外，待确认项编号要按主题落到条目上。这里的对应关系逐条抄自
 * xlsx 待确认表 的 主题/已知事实 原文，不做推断：
 * P01 油瓶细节、P05 弹簧/抓钩/投射器回收、P06 投射器装载与方向、P07 炸弹放置半径、
 * P10 黄桃变身、P13 斥力球细节。
 */
export const DESIGN_TBD_REFS: Readonly<Record<string, readonly string[]>> = {
  oil_flask: ['P01'],
  spring_shroom: ['P05'],
  grapple_hook: ['P05'],
  item_launcher: ['P05', 'P06'],
  bomb: ['P07'],
  yellow_peach: ['P10'],
  repulsion_ball: ['P13'],
};

function rowOf(rows: readonly DesignRowSnapshot[], id: string): DesignRowSnapshot {
  const found = rows.find((row) => row.id === id);
  if (!found) throw new Error(`设计快照里没有 ${id} 行`);
  return found;
}

export function itemRowIds(): string[] {
  return ITEM_ROWS.map((row) => row.id).filter((id) => !(WEAPON_ROW_IDS as readonly string[]).includes(id));
}

export function weaponRowIds(): string[] {
  return ITEM_ROWS.map((row) => row.id).filter((id) => (WEAPON_ROW_IDS as readonly string[]).includes(id));
}

export function allRowIds(): string[] {
  return ITEM_ROWS.map((row) => row.id);
}

export function certaintyTextOf(id: string): string {
  return rowOf(ITEM_ROWS, id).cells['确定性与备注'] ?? '';
}

export interface ItemInputOverrides {
  capabilitiesText?: string;
  physicalCells?: Record<string, string>;
  certaintyText?: string;
  extraTbdRefs?: string[];
}

/** 把三张表的同一 ID 行装配成 mapItemRow 的入参；覆盖项只用于构造反例。 */
export function itemInput(id: string, overrides: ItemInputOverrides = {}): ItemRowInput {
  const item = rowOf(ITEM_ROWS, id);
  const physical = rowOf(PHYSICAL_ROWS, id);
  const elemental = rowOf(ELEMENTAL_ROWS, id);
  return {
    id,
    useText: item.cells['使用方式'] ?? '',
    sourceTagsText: item.cells['来源标签'] ?? '',
    statePayloadText: item.cells['状态或载荷'] ?? '',
    capabilitiesText: overrides.capabilitiesText ?? item.cells['能力'] ?? '',
    certaintyText: overrides.certaintyText ?? item.cells['确定性与备注'] ?? '',
    physicalCells: overrides.physicalCells ?? physical.cells,
    elementalCells: elemental.cells,
    extraTbdRefs: overrides.extraTbdRefs ?? [...(DESIGN_TBD_REFS[id] ?? [])],
    physicalNoteText: physical.cells['数值说明_全部建议'] ?? '',
    payloadHintText: elemental.cells['使用释放载荷_建议'] ?? '',
    semanticsText: elemental.cells['语义与待定项'] ?? '',
  };
}

export function weaponInput(id: string): WeaponRowInput {
  const item = rowOf(ITEM_ROWS, id);
  const physical = rowOf(PHYSICAL_ROWS, id);
  const elemental = rowOf(ELEMENTAL_ROWS, id);
  return {
    id,
    sourceTagsText: item.cells['来源标签'] ?? '',
    statePayloadText: item.cells['状态或载荷'] ?? '',
    capabilitiesText: item.cells['能力'] ?? '',
    certaintyText: item.cells['确定性与备注'] ?? '',
    physicalCells: physical.cells,
    extraTbdRefs: [...(DESIGN_TBD_REFS[id] ?? [])],
    physicalNoteText: physical.cells['数值说明_全部建议'] ?? '',
    payloadHintText: elemental.cells['使用释放载荷_建议'] ?? '',
    semanticsText: elemental.cells['语义与待定项'] ?? '',
  };
}

export { ELEMENTAL_ROWS, ITEM_ROWS, PHYSICAL_ROWS };
