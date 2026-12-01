import { layerOneLoopEdgeBudget, manhattanDistance, type LayerOneMapConfig } from './mapConfig';
import type { PlacedNode } from './nodePlacer';
import type { SeededRng } from './seededRandom';

/**
 * 通路拓扑：先用随机化 Prim 生成树把所有节点连起来（因此出生点到 Boss 腔必然有路），
 * 再按概率补若干条环路边（V1.0 要求「适度环路」，而不是处处可绕）。
 *
 * 树形随种子变化：候选节点加了一个整数偏置，偏置大的节点会被延后接入、连向别处，
 * 所以「补给腔 → 若干探索腔 → Boss 腔」这条主干走的是哪几间房每局不同。
 * 本模块只产出逻辑边，具体道路形状由 `pathWalker`（Step C）落地。
 */

export type RouteEdgeKind = 'trunk' | 'loop';

export interface RouteEdge {
  readonly fromId: string;
  readonly toId: string;
  readonly kind: RouteEdgeKind;
}

export interface RouteGraphResult {
  readonly edges: readonly RouteEdge[];
  readonly failures: readonly string[];
}

export type RouteAdjacency = ReadonlyMap<string, readonly string[]>;

export function buildRouteGraph(nodes: readonly PlacedNode[], config: LayerOneMapConfig, rng: SeededRng): RouteGraphResult {
  if (nodes.length < 2) return { edges: [], failures: ['节点不足 2 个，无法生成通路'] };
  const failures: string[] = [];
  const edges: RouteEdge[] = [];
  const connected = new Set<string>();
  const pending = new Map<string, PlacedNode>();
  for (const node of nodes) pending.set(node.id, node);

  // 必备节点先接：补给腔是根，Boss 腔必须出现在同一棵树里（V1.0「每局都要生成并连通」）。
  const supplyId = layerOneNodeId(nodes, 'supply');
  const bossId = layerOneNodeId(nodes, 'boss');
  if (supplyId === null || bossId === null) {
    return { edges: [], failures: ['节点布局缺少 supply 或 boss 角色'] };
  }

  const bias = new Map<string, number>();
  for (const node of nodes) bias.set(node.id, rng.rangeInclusive(0, config.routes.trunkJitterTiles * 2));

  connected.add(supplyId);
  pending.delete(supplyId);
  while (pending.size > 0) {
    let chosenId: string | null = null;
    let chosenParentId: string | null = null;
    let chosenCost = Number.POSITIVE_INFINITY;
    for (const [id, node] of pending) {
      const parent = nearestConnected(nodes, connected, node);
      if (parent === null) continue;
      const cost = manhattanDistance(parent.center, node.center) + (bias.get(id) ?? 0);
      if (cost < chosenCost) {
        chosenCost = cost;
        chosenId = id;
        chosenParentId = parent.id;
      }
    }
    if (chosenId === null || chosenParentId === null) {
      failures.push('通路生成树无法继续接入节点');
      break;
    }
    edges.push({ fromId: chosenParentId, toId: chosenId, kind: 'trunk' });
    connected.add(chosenId);
    pending.delete(chosenId);
  }

  if (!hasRoutePath(nodes, edges, supplyId, bossId)) {
    failures.push('Boss 腔未与补给腔连通');
  }
  addLoopEdges(nodes, config, rng, edges);
  return { edges, failures };
}

/** 环路边：按固定 (i, j) 顺序枚举足够近的节点对，逐对掷概率，数量夹到面积推导的上限。 */
function addLoopEdges(
  nodes: readonly PlacedNode[],
  config: LayerOneMapConfig,
  rng: SeededRng,
  edges: RouteEdge[],
): void {
  const used = new Set(edges.map((edge) => pairKey(edge.fromId, edge.toId)));
  const maxLoops = layerOneLoopEdgeBudget(config);
  let loops = 0;
  for (let i = 0; i < nodes.length && loops < maxLoops; i += 1) {
    for (let j = i + 1; j < nodes.length && loops < maxLoops; j += 1) {
      const a = nodes[i];
      const b = nodes[j];
      if (!a || !b) continue;
      const key = pairKey(a.id, b.id);
      if (used.has(key)) continue;
      if (manhattanDistance(a.center, b.center) > config.routes.loopMaxDistanceTiles) continue;
      if (!rng.chance(config.routes.loopEdgeChance)) continue;
      used.add(key);
      edges.push({ fromId: a.id, toId: b.id, kind: 'loop' });
      loops += 1;
    }
  }
}

function nearestConnected(nodes: readonly PlacedNode[], connected: ReadonlySet<string>, node: PlacedNode): PlacedNode | null {
  let best: PlacedNode | null = null;
  for (const candidate of nodes) {
    if (!connected.has(candidate.id)) continue;
    if (!best || manhattanDistance(candidate.center, node.center) < manhattanDistance(best.center, node.center)) {
      best = candidate;
    }
  }
  return best;
}

function layerOneNodeId(nodes: readonly PlacedNode[], role: 'supply' | 'boss'): string | null {
  const node = nodes.find((entry) => entry.role === role);
  return node ? node.id : null;
}

export function routeAdjacency(edges: readonly RouteEdge[]): RouteAdjacency {
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    pushNeighbor(adjacency, edge.fromId, edge.toId);
    pushNeighbor(adjacency, edge.toId, edge.fromId);
  }
  return adjacency;
}

function pushNeighbor(adjacency: Map<string, string[]>, from: string, to: string): void {
  const list = adjacency.get(from);
  if (list) list.push(to);
  else adjacency.set(from, [to]);
}

/** 逻辑可达性（图上 BFS）：Step H 的 mapValidator 用它断言「关键目标之间一定有路」。 */
export function hasRoutePath(
  nodes: readonly PlacedNode[],
  edges: readonly RouteEdge[],
  fromId: string,
  toId: string,
): boolean {
  if (fromId === toId) return nodes.some((node) => node.id === fromId);
  const adjacency = routeAdjacency(edges);
  const seen = new Set<string>([fromId]);
  const queue: string[] = [fromId];
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head] ?? '';
    for (const next of adjacency.get(current) ?? []) {
      if (next === toId) return true;
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return false;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
