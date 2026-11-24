import type { NodeRole, SpecialCaveType, TilePoint, TileRect } from './mapConfig';
import {
  chebyshevDistance,
  layerOneCenterArea,
  layerOneNodeCellGrid,
  layerOneNodeRoleSpec,
  rectForCenterRadius,
  type LayerOneMapConfig,
  type NodeCellGrid,
  type NodeRoleSpec,
} from './mapConfig';
import type { SeededRng } from './seededRandom';
import { pickSpecialCaveType, scaledRadiusFor, specialCaveSlots } from './specialCaves';

/**
 * 节点（腔体宿主）布局：候选格子由配置推导，节点数量随地图面积伸缩，位置与顺序由种子决定——
 * 因此换种子改变的是**拓扑**（哪几种腔、相距多远、谁挨着谁），
 * 而「必然有一间补给腔与一间 Boss 腔，且两者不挨着」这条逻辑关系保持不变。
 * 摆放顺序固定为 补给腔 → Boss 腔 → 主探索腔 → 小洞室：大腔先定主干，小腔填缝（V1.0 口径）。
 */

export interface PlacedNode {
  readonly id: string;
  readonly role: NodeRole;
  readonly center: TilePoint;
  readonly radiusTiles: number;
  /** 腔体生长范围（抖动后的实际包围盒），左上含、右下不含。 */
  readonly bounds: TileRect;
  readonly special: SpecialCaveType | null;
}

export interface NodePlacementResult {
  readonly nodes: readonly PlacedNode[];
  readonly failures: readonly string[];
}

interface CellLayout {
  readonly cells: readonly TilePoint[];
  readonly grid: NodeCellGrid;
}

export function placeNodes(config: LayerOneMapConfig, rng: SeededRng): NodePlacementResult {
  const layout: CellLayout = { cells: candidateCells(config), grid: layerOneNodeCellGrid(config) };
  const failures: string[] = [];
  const taken = new Set<number>();
  const nodes: PlacedNode[] = [];
  const labels: Partial<Record<NodeRole, number>> = {};
  const order = shuffledIndices(layout.cells.length, rng);

  const supplyCell = order[0];
  if (supplyCell === undefined) {
    return { nodes: [], failures: ['候选格子为空，无法放置补给腔'] };
  }
  taken.add(supplyCell);
  const supply = makeNode(config, rng, layout, supplyCell, 'supply', labels);
  nodes.push(supply);

  const bossCell = pickBossCell(config, rng, layout, taken, supply.center);
  if (bossCell === null) {
    failures.push(`找不到满足 minSpawnToBossTiles=${config.nodes.minSpawnToBossTiles} 的 Boss 格子`);
    return { nodes, failures };
  }
  taken.add(bossCell);
  nodes.push(makeNode(config, rng, layout, bossCell, 'boss', labels));

  const hubSpec = layerOneNodeRoleSpec(config, 'hub');
  const hubCount = rng.rangeInclusive(hubSpec.count[0], hubSpec.count[1]);
  const hubCells = takeFreeCells(order, taken, hubCount);
  if (hubCells.length < hubCount) {
    failures.push(`候选格子不足：hub 需要 ${hubCount} 个，只剩 ${hubCells.length} 个`);
  }
  for (const cell of hubCells) nodes.push(makeNode(config, rng, layout, cell, 'hub', labels));

  const minorSpec = layerOneNodeRoleSpec(config, 'minor');
  const minorCells = fillMinorCells(order, taken, minorSpec, rng);
  if (minorCells.length < minorSpec.count[0]) {
    failures.push(`小洞室数量 ${minorCells.length} 低于配置下限 ${minorSpec.count[0]}`);
  }
  for (const cell of minorCells) nodes.push(makeNode(config, rng, layout, cell, 'minor', labels));

  return { nodes: assignSpecialCaves(config, rng, nodes), failures };
}

/**
 * 选 Boss 格子：在所有未占用格子里取离补给腔最远的一批（差距在 slack 格以内算同样远），再随机一个。
 * 「Boss 在远处」因此是硬要求，而具体落在哪一侧随种子变化。
 */
function pickBossCell(
  config: LayerOneMapConfig,
  rng: SeededRng,
  layout: CellLayout,
  taken: ReadonlySet<number>,
  supply: TilePoint,
): number | null {
  let bestDistance = -1;
  for (let index = 0; index < layout.cells.length; index += 1) {
    if (taken.has(index)) continue;
    const cell = layout.cells[index];
    if (!cell) continue;
    bestDistance = Math.max(bestDistance, chebyshevDistance(cell, supply));
  }
  if (bestDistance < config.nodes.minSpawnToBossTiles) return null;

  const band: number[] = [];
  for (let index = 0; index < layout.cells.length; index += 1) {
    if (taken.has(index)) continue;
    const cell = layout.cells[index];
    if (!cell) continue;
    if (chebyshevDistance(cell, supply) >= bestDistance - config.nodes.bossDistanceSlackTiles) band.push(index);
  }
  return rng.pick(band);
}

/** 小洞室按剩余格子的概率填充，数量随地图面积自然变化；低于下限时按扫描顺序补齐。 */
function fillMinorCells(
  order: readonly number[],
  taken: Set<number>,
  spec: NodeRoleSpec,
  rng: SeededRng,
): number[] {
  const picked: number[] = [];
  const skipped: number[] = [];
  for (const index of order) {
    if (taken.has(index)) continue;
    if (picked.length >= spec.count[1]) break;
    if (spec.fillChance !== undefined && !rng.chance(spec.fillChance)) {
      skipped.push(index);
      continue;
    }
    taken.add(index);
    picked.push(index);
  }
  for (const index of skipped) {
    if (picked.length >= spec.count[0]) break;
    if (taken.has(index)) continue;
    taken.add(index);
    picked.push(index);
  }
  return picked;
}

/** 特殊腔标记：按权重抽取，只放大尺寸并保证不吞掉邻居中心；本轮 specialMax = 0 时等同关闭。 */
function assignSpecialCaves(config: LayerOneMapConfig, rng: SeededRng, nodes: readonly PlacedNode[]): PlacedNode[] {
  const slots = specialCaveSlots(config);
  if (slots <= 0) return [...nodes];
  const result: PlacedNode[] = nodes.map((node) => ({ ...node }));
  let used = 0;
  for (let index = 0; index < result.length && used < slots; index += 1) {
    const node = result[index];
    if (!node || node.special) continue;
    const special = pickSpecialCaveType(config.nodes.specialCaves, node.role, rng);
    if (!special) continue;
    const radiusTiles = scaledRadiusFor(special, node.radiusTiles);
    if (!keepsNeighboursOutside(result, index, radiusTiles)) continue;
    result[index] = { ...node, radiusTiles, special, bounds: rectForCenterRadius(node.center, radiusTiles) };
    used += 1;
  }
  return result;
}

/**
 * 放大后的包围盒不能把任何邻居中心吞进去：那会让主干树「连到一间房内部」，
 * 通路读起来像断线，而且两间腔会在生长阶段彻底糊在一起。
 */
function keepsNeighboursOutside(nodes: readonly PlacedNode[], index: number, radiusTiles: number): boolean {
  const self = nodes[index];
  if (!self) return false;
  for (let other = 0; other < nodes.length; other += 1) {
    if (other === index) continue;
    const node = nodes[other];
    if (!node) continue;
    if (chebyshevDistance(self.center, node.center) <= radiusTiles) return false;
  }
  return true;
}

function makeNode(
  config: LayerOneMapConfig,
  rng: SeededRng,
  layout: CellLayout,
  cellIndex: number,
  role: NodeRole,
  labels: Partial<Record<NodeRole, number>>,
): PlacedNode {
  const origin = layout.cells[cellIndex] ?? { xTiles: 0, yTiles: 0 };
  const center: TilePoint = {
    xTiles: origin.xTiles + rng.rangeInclusive(0, layout.grid.jitterSpanTiles),
    yTiles: origin.yTiles + rng.rangeInclusive(0, layout.grid.jitterSpanTiles),
  };
  const spec = layerOneNodeRoleSpec(config, role);
  const radiusTiles = rng.rangeInclusive(spec.radiusTiles[0], spec.radiusTiles[1]);
  const label = (labels[role] ?? 0) + 1;
  labels[role] = label;
  return {
    id: `${role}_${label}`,
    role,
    center,
    radiusTiles,
    bounds: rectForCenterRadius(center, radiusTiles),
    special: null,
  };
}

/** 候选格子原点（未抖动）列表：行主序，原点即该格允许的最小中心。 */
function candidateCells(config: LayerOneMapConfig): TilePoint[] {
  const area = layerOneCenterArea(config);
  const grid = layerOneNodeCellGrid(config);
  const cells: TilePoint[] = [];
  for (let row = 0; row < grid.rows; row += 1) {
    for (let column = 0; column < grid.columns; column += 1) {
      cells.push({ xTiles: area.xTiles + column * grid.cellTiles, yTiles: area.yTiles + row * grid.cellTiles });
    }
  }
  return cells;
}

/** Fisher-Yates：只由注入的 rng 驱动，因此同种子同顺序。 */
function shuffledIndices(length: number, rng: SeededRng): number[] {
  const indices = Array.from({ length }, (_, index) => index);
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = rng.intBelow(i + 1);
    const current = indices[i] ?? 0;
    indices[i] = indices[j] ?? current;
    indices[j] = current;
  }
  return indices;
}

function takeFreeCells(order: readonly number[], taken: Set<number>, count: number): number[] {
  const picked: number[] = [];
  for (const index of order) {
    if (picked.length >= count) break;
    if (taken.has(index)) continue;
    taken.add(index);
    picked.push(index);
  }
  return picked;
}
