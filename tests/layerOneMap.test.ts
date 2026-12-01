import { describe, expect, it } from 'vitest';
import caveData from '../src/data/levels/cave.json';
import terrainData from '../src/data/gameplay/terrain.json';
import type { TerrainFile } from '../src/types/gameplay';
import type { LevelFile } from '../src/types/level';
import { countReachable, distToWater, reachableMask, validateConnectivity, WATER_DISTANCE_UNREACHABLE } from '../src/systems/map/connectivity';
import {
  FIRST_LAYER_MAP_CONFIG,
  LayerOneMapConfigError,
  layerOneDensityCount,
  layerOneEnemyTarget,
  layerOneLoopEdgeBudget,
  layerOneNodeCellGrid,
  layerOneWorldPixels,
  validateLayerOneMapConfig,
  type LayerOneMapConfig,
  type NodeRoleSpec,
  type SpecialCaveType,
} from '../src/systems/map/mapConfig';
import {
  LAYER_ONE_FALLBACK_SEED,
  generateLayerOneMap,
  type LayerOneMapResult,
} from '../src/systems/map/layerOneGenerator';
import { placeNodes, type PlacedNode } from '../src/systems/map/nodePlacer';
import { buildRouteGraph, hasRoutePath } from '../src/systems/map/routeGraph';
import { pickSpecialCaveType, scaledRadiusFor, specialCaveSlots } from '../src/systems/map/specialCaves';
import { SeededRng } from '../src/systems/map/seededRandom';
import { TerrainGrid } from '../src/systems/map/TerrainGrid';
import { TILE_SIZE } from '../src/game/scaling';

/**
 * 第一层地图生成契约（D29 节点图模型）：节点位置、数量与拓扑全部由种子推导，
 * 固定的只是「必然有补给腔与 Boss 腔、且两者连通并相距足够远」这条逻辑关系。
 * 断言一律从配置取值，不写死 256/144；尺寸只出现在配置常量里。
 */

const TERRAIN_ENTRIES = (terrainData as unknown as TerrainFile).entries;
const CAVE_FILE = caveData as unknown as LevelFile;
const CAVE_TEST = CAVE_FILE.entries.find((entry) => entry.id === 'cave_test');
const CONFIG = FIRST_LAYER_MAP_CONFIG;
const SEEDS = [1, 42, 777, CONFIG.defaultSeed, 999_999, 123_456_789, 4242];

function runtimeGrid(result: LayerOneMapResult): TerrainGrid {
  return new TerrainGrid(result.level, TERRAIN_ENTRIES);
}

function withConfig(overrides: Partial<LayerOneMapConfig>): LayerOneMapConfig {
  return { ...CONFIG, ...overrides };
}

function withNodes(overrides: Partial<LayerOneMapConfig['nodes']>): LayerOneMapConfig {
  return { ...CONFIG, nodes: { ...CONFIG.nodes, ...overrides } };
}

function withRoles(roles: NodeRoleSpec[]): LayerOneMapConfig {
  return withNodes({ roles });
}

function nodesFor(seed: number, config: LayerOneMapConfig = CONFIG): readonly PlacedNode[] {
  return placeNodes(config, new SeededRng(seed)).nodes;
}

function roleCount(nodes: readonly PlacedNode[], role: PlacedNode['role']): number {
  return nodes.filter((node) => node.role === role).length;
}

function chebyshev(a: PlacedNode, b: PlacedNode): number {
  return Math.max(Math.abs(a.center.xTiles - b.center.xTiles), Math.abs(a.center.yTiles - b.center.yTiles));
}

function specFor(config: LayerOneMapConfig, role: PlacedNode['role']): NodeRoleSpec {
  const spec = config.nodes.roles.find((entry) => entry.role === role);
  if (!spec) throw new Error(`配置缺少 ${role} 角色`);
  return spec;
}

describe('第一层地图配置', () => {
  it('默认配置通过自身校验，节点角色表恰好一间补给腔与一间 Boss 腔', () => {
    expect(() => validateLayerOneMapConfig(CONFIG)).not.toThrow();
    expect(CONFIG.tileSize).toBe(TILE_SIZE);
    expect(specFor(CONFIG, 'supply').count).toEqual([1, 1]);
    expect(specFor(CONFIG, 'boss').count).toEqual([1, 1]);
    expect(specFor(CONFIG, 'hub').count[0]).toBeGreaterThanOrEqual(1);
  });

  it('地图尺寸是用户裁定的 256×144，且只作为配置值参与计算', () => {
    expect(CONFIG.widthTiles).toBe(256);
    expect(CONFIG.heightTiles).toBe(144);
    expect(layerOneWorldPixels(CONFIG)).toEqual({
      width: CONFIG.widthTiles * TILE_SIZE,
      height: CONFIG.heightTiles * TILE_SIZE,
    });
  });

  it('候选格子模型：格子边长 = 最小间距 + 抖动幅度，容量随地图面积增长', () => {
    const cells = layerOneNodeCellGrid(CONFIG);
    expect(cells.jitterSpanTiles).toBe(
      Math.round(CONFIG.nodes.minNodeDistanceTiles * CONFIG.nodes.cellJitterRatio * 2),
    );
    expect(cells.cellTiles).toBe(CONFIG.nodes.minNodeDistanceTiles + cells.jitterSpanTiles);
    expect(cells.cells).toBe(cells.columns * cells.rows);
    // 更小与更大的地图都只是改配置：格子容量随之变化，节点数量才随面积伸缩。
    expect(layerOneNodeCellGrid(withConfig({ widthTiles: 128, heightTiles: 72 })).cells).toBeLessThan(cells.cells);
    expect(layerOneNodeCellGrid(withConfig({ widthTiles: 384, heightTiles: 216 })).cells).toBeGreaterThan(cells.cells);
  });

  it('内容配额按面积推导，而不是按固定区域数', () => {
    expect(layerOneDensityCount(CONFIG, CONFIG.content.enemiesPerThousandTiles)).toBeGreaterThan(
      layerOneDensityCount(withConfig({ widthTiles: 128, heightTiles: 72 }), CONFIG.content.enemiesPerThousandTiles),
    );
    expect(layerOneEnemyTarget(CONFIG)).toBe(
      layerOneDensityCount(CONFIG, CONFIG.content.enemiesPerThousandTiles) + CONFIG.content.bossFieldEnemies,
    );
  });

  it('过小地图与越界比例被拒绝', () => {
    expect(() => validateLayerOneMapConfig(withConfig({ widthTiles: 24, heightTiles: 16 }))).toThrow(
      LayerOneMapConfigError,
    );
    expect(() => validateLayerOneMapConfig(withConfig({ caveFloorRatio: 0.95 }))).toThrow(LayerOneMapConfigError);
    expect(() => validateLayerOneMapConfig(withConfig({ marginTiles: 0 }))).toThrow(LayerOneMapConfigError);
  });

  it('候选格子装不下最小节点数时被拒绝（120×70 沿用默认布局即为此例）', () => {
    expect(() => validateLayerOneMapConfig(withConfig({ widthTiles: 120, heightTiles: 70 }))).toThrow(
      LayerOneMapConfigError,
    );
    // 同一张 120×70：把节点半径与间距一起收紧到匹配尺度后就是合法配置，说明门槛来自配置自洽而非算法常量。
    const small: LayerOneMapConfig = {
      ...withConfig({ widthTiles: 120, heightTiles: 70 }),
      nodes: {
        ...CONFIG.nodes,
        roles: [
          { role: 'supply', count: [1, 1], radiusTiles: [7, 9] },
          { role: 'hub', count: [3, 4], radiusTiles: [11, 14] },
          { role: 'boss', count: [1, 1], radiusTiles: [11, 13] },
          { role: 'minor', count: [2, 6], radiusTiles: [5, 7], fillChance: 0.6 },
        ],
        minNodeDistanceTiles: 22,
        minSpawnToBossTiles: 35,
      },
    };
    expect(() => validateLayerOneMapConfig(small)).not.toThrow();
    expect(generateLayerOneMap(small, 31_337).failures).toEqual([]);
  });

  it('噪声水系、岩壁清理与生态配置拒绝越界和倒置参数', () => {
    const withHydrology = (overrides: Partial<LayerOneMapConfig['lakes']['hydrology']>) =>
      withConfig({ lakes: { hydrology: { ...CONFIG.lakes.hydrology, ...overrides } } });
    expect(() => withHydrology({ lakeCount: [0, 0] })).not.toThrow();
    expect(() => validateLayerOneMapConfig(withHydrology({ lakeCount: [0, 0] }))).toThrow(LayerOneMapConfigError);
    expect(() => withHydrology({ shallowThreshold: 0 })).not.toThrow();
    expect(() => validateLayerOneMapConfig(withHydrology({ shallowThreshold: 0 }))).toThrow(LayerOneMapConfigError);
    expect(() => withHydrology({ maxWaterRatio: 0 })).not.toThrow();
    expect(() => validateLayerOneMapConfig(withHydrology({ maxWaterRatio: 0 }))).toThrow(LayerOneMapConfigError);

    expect(() => withConfig({ noise: { ...CONFIG.noise, octaves: 7 } })).not.toThrow();
    expect(() => validateLayerOneMapConfig(withConfig({ noise: { ...CONFIG.noise, octaves: 7 } }))).toThrow(LayerOneMapConfigError);
    expect(() => withConfig({ noise: { ...CONFIG.noise, lakeScale: 0 } })).not.toThrow();
    expect(() => validateLayerOneMapConfig(withConfig({ noise: { ...CONFIG.noise, lakeScale: 0 } }))).toThrow(LayerOneMapConfigError);

    expect(() => withConfig({ caveRelaxation: { ...CONFIG.caveRelaxation, minWalkableNeighbours: 9 } })).not.toThrow();
    expect(() => validateLayerOneMapConfig(withConfig({ caveRelaxation: { ...CONFIG.caveRelaxation, minWalkableNeighbours: 9 } }))).toThrow(LayerOneMapConfigError);

    expect(() => withConfig({ ecology: { ...CONFIG.ecology, mossThreshold: CONFIG.ecology.grassThreshold } })).not.toThrow();
    expect(() => validateLayerOneMapConfig(withConfig({ ecology: { ...CONFIG.ecology, mossThreshold: CONFIG.ecology.grassThreshold } }))).toThrow(LayerOneMapConfigError);
    expect(() => withConfig({ ecology: { ...CONFIG.ecology, decorClusterSize: [4, 2] } })).not.toThrow();
    expect(() => validateLayerOneMapConfig(withConfig({ ecology: { ...CONFIG.ecology, decorClusterSize: [4, 2] } }))).toThrow(LayerOneMapConfigError);
    expect(() => withConfig({ ecology: { ...CONFIG.ecology, waterDistanceScaleTiles: 0 } })).not.toThrow();
    expect(() => validateLayerOneMapConfig(withConfig({ ecology: { ...CONFIG.ecology, waterDistanceScaleTiles: 0 } }))).toThrow(LayerOneMapConfigError);
    expect(() => withConfig({ ecology: { ...CONFIG.ecology, waterMoistureWeight: 1.1 } })).not.toThrow();
    expect(() => validateLayerOneMapConfig(withConfig({ ecology: { ...CONFIG.ecology, waterMoistureWeight: 1.1 } }))).toThrow(LayerOneMapConfigError);
  });

  it('非法节点布局被拒绝：缺角色、间距不大于半径、抖动越界', () => {
    expect(() => validateLayerOneMapConfig(withRoles(CONFIG.nodes.roles.filter((r) => r.role !== 'boss')))).toThrow(
      LayerOneMapConfigError,
    );
    expect(() => validateLayerOneMapConfig(withRoles(CONFIG.nodes.roles.filter((r) => r.role !== 'supply')))).toThrow(
      LayerOneMapConfigError,
    );
    expect(() => validateLayerOneMapConfig(withRoles(CONFIG.nodes.roles.filter((r) => r.role !== 'hub')))).toThrow(
      LayerOneMapConfigError,
    );
    // minNodeDistanceTiles ≤ 最大半径时，节点中心会落进邻腔。
    expect(() => validateLayerOneMapConfig(withNodes({ minNodeDistanceTiles: 20 }))).toThrow(LayerOneMapConfigError);
    expect(() => validateLayerOneMapConfig(withNodes({ cellJitterRatio: 0.9 }))).toThrow(LayerOneMapConfigError);
    expect(() =>
      validateLayerOneMapConfig(withNodes({ minSpawnToBossTiles: CONFIG.widthTiles + CONFIG.heightTiles })),
    ).toThrow(LayerOneMapConfigError);
  });

  it('fillChance 只允许出现在 minor 角色上（关键腔不能被概率化）', () => {
    const hubWithChance = CONFIG.nodes.roles.map((r) =>
      r.role === 'hub' ? { ...r, fillChance: 0.5 } : r,
    );
    expect(() => validateLayerOneMapConfig(withRoles(hubWithChance))).toThrow(LayerOneMapConfigError);
  });

  it('特殊洞穴接口在配置为 0 时整条链路等同关闭', () => {
    expect(specialCaveSlots(CONFIG)).toBe(0);
    expect(CONFIG.nodes.specialMax).toBe(0);
    expect(CONFIG.nodes.specialCaves).toEqual([]);
    for (const node of nodesFor(CONFIG.defaultSeed)) expect(node.special).toBeNull();
  });
});

describe('特殊洞穴类型抽取（接口预留，不含房间内容）', () => {
  const types: SpecialCaveType[] = [
    { id: 'elite_den', weight: 3, radiusScale: 1.4, roles: ['hub', 'minor'] },
    { id: 'hidden_cache', weight: 1, radiusScale: 1.1, roles: ['minor'] },
  ];

  it('按权重抽取：只在该角色允许的类型里选，权重 0 的类型不会被抽到', () => {
    const rng = new SeededRng(4242);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const picked = pickSpecialCaveType(types, 'minor', rng);
      expect(picked).not.toBeNull();
      seen.add(picked?.id ?? 'null');
    }
    expect(seen).toEqual(new Set(['elite_den', 'hidden_cache']));
    // boss 角色不在任何类型的 roles 里 → 不分配特殊腔。
    expect(pickSpecialCaveType(types, 'boss', rng)).toBeNull();
    expect(pickSpecialCaveType([{ ...types[0]!, weight: 0 }], 'hub', rng)).toBeNull();
  });

  it('半径放大只放大不缩小，scale ≤ 1 时等于宿主原半径', () => {
    expect(scaledRadiusFor(types[0]!, 20)).toBe(28);
    expect(scaledRadiusFor({ ...types[1]!, radiusScale: 0.5 }, 20)).toBe(20);
  });
});

describe('节点布局：结构性分离与角色配额', () => {
  it.each(SEEDS)('种子 %i 的节点数量在配置区间内，中心两两保持最小间距', (seed) => {
    const placement = placeNodes(CONFIG, new SeededRng(seed));
    expect(placement.failures).toEqual([]);
    const nodes = placement.nodes;
    expect(roleCount(nodes, 'supply')).toBe(1);
    expect(roleCount(nodes, 'boss')).toBe(1);
    expect(roleCount(nodes, 'hub')).toBeGreaterThanOrEqual(specFor(CONFIG, 'hub').count[0]);
    expect(roleCount(nodes, 'hub')).toBeLessThanOrEqual(specFor(CONFIG, 'hub').count[1]);
    expect(roleCount(nodes, 'minor')).toBeGreaterThanOrEqual(specFor(CONFIG, 'minor').count[0]);
    expect(nodes.length).toBeLessThanOrEqual(layerOneNodeCellGrid(CONFIG).cells);
    for (const role of ['supply', 'hub', 'boss', 'minor'] as const) {
      const spec = specFor(CONFIG, role);
      for (const node of nodes.filter((entry) => entry.role === role)) {
        expect(node.radiusTiles, `${role} 半径`).toBeGreaterThanOrEqual(spec.radiusTiles[0]);
        expect(node.radiusTiles, `${role} 半径`).toBeLessThanOrEqual(spec.radiusTiles[1]);
      }
    }
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        expect(chebyshev(nodes[i]!, nodes[j]!), `节点 ${i}/${j}`).toBeGreaterThanOrEqual(
          CONFIG.nodes.minNodeDistanceTiles,
        );
      }
    }
  });

  it.each(SEEDS)('种子 %i 的节点中心留在地图边距以内', (seed) => {
    for (const node of nodesFor(seed)) {
      expect(node.center.xTiles).toBeGreaterThanOrEqual(CONFIG.marginTiles + CONFIG.nodes.edgePaddingTiles);
      expect(node.center.yTiles).toBeGreaterThanOrEqual(CONFIG.marginTiles + CONFIG.nodes.edgePaddingTiles);
      expect(node.center.xTiles).toBeLessThan(CONFIG.widthTiles - CONFIG.marginTiles - CONFIG.nodes.edgePaddingTiles);
      expect(node.center.yTiles).toBeLessThan(CONFIG.heightTiles - CONFIG.marginTiles - CONFIG.nodes.edgePaddingTiles);
    }
  });

  it('补给腔与 Boss 腔至少相距 minSpawnToBossTiles（不是挨在出生点旁边）', () => {
    for (const seed of SEEDS) {
      const nodes = nodesFor(seed);
      const supply = nodes.find((node) => node.role === 'supply')!;
      const boss = nodes.find((node) => node.role === 'boss')!;
      const distance = Math.abs(boss.center.xTiles - supply.center.xTiles) + Math.abs(boss.center.yTiles - supply.center.yTiles);
      expect(distance, String(seed)).toBeGreaterThanOrEqual(CONFIG.nodes.minSpawnToBossTiles);
    }
  });

  it('同种子布局逐字段一致，换种子节点数量与位置都不同（改的是拓扑而不是挪几格）', () => {
    const a = nodesFor(4242);
    const b = nodesFor(4242);
    expect(b).toEqual(a);
    const fingerprints = SEEDS.map((seed) => {
      const nodes = nodesFor(seed);
      return `${nodes.length}|${nodes.map((node) => `${node.role}:${node.center.xTiles},${node.center.yTiles}`).join(';')}`;
    });
    expect(new Set(fingerprints).size).toBe(SEEDS.length);
  });

  it('小地图的节点数量少于大地图：数量随面积伸缩而不是写死个数', () => {
    const small: LayerOneMapConfig = {
      ...withConfig({ widthTiles: 160, heightTiles: 96 }),
      nodes: { ...CONFIG.nodes, minSpawnToBossTiles: 40 },
    };
    const big = withConfig({ widthTiles: 384, heightTiles: 216 });
    expect(nodesFor(4242, small).length).toBeLessThan(nodesFor(4242, big).length);
  });
});

describe('通路拓扑：随机生成树保证关键目标必然连通', () => {
  it.each(SEEDS)('种子 %i 的主干是一棵覆盖全部节点的生成树，Boss 腔从补给腔可达', (seed) => {
    const nodes = nodesFor(seed);
    const graph = buildRouteGraph(nodes, CONFIG, new SeededRng(seed * 7 + 1));
    expect(graph.failures).toEqual([]);
    const trunk = graph.edges.filter((edge) => edge.kind === 'trunk');
    expect(trunk).toHaveLength(nodes.length - 1);
    expect(graph.edges.filter((edge) => edge.kind === 'loop').length).toBeLessThanOrEqual(layerOneLoopEdgeBudget(CONFIG));
    const supply = nodes.find((node) => node.role === 'supply')!;
    const boss = nodes.find((node) => node.role === 'boss')!;
    expect(hasRoutePath(nodes, graph.edges, supply.id, boss.id)).toBe(true);
    for (const node of nodes) {
      expect(hasRoutePath(nodes, graph.edges, supply.id, node.id), `${node.id} 孤立`).toBe(true);
    }
  });

  it('环路边不超过 loopMaxDistanceTiles，也不重复主干已有的边', () => {
    for (const seed of SEEDS) {
      const nodes = nodesFor(seed);
      const byId = new Map(nodes.map((node) => [node.id, node] as const));
      const graph = buildRouteGraph(nodes, CONFIG, new SeededRng(seed * 7 + 1));
      const trunkPairs = new Set(
        graph.edges
          .filter((edge) => edge.kind === 'trunk')
          .map((edge) => [edge.fromId, edge.toId].sort().join('|')),
      );
      for (const edge of graph.edges.filter((entry) => entry.kind === 'loop')) {
        expect(trunkPairs.has([edge.fromId, edge.toId].sort().join('|')), `${edge.fromId}-${edge.toId}`).toBe(false);
        const from = byId.get(edge.fromId)!;
        const to = byId.get(edge.toId)!;
        expect(
          Math.abs(from.center.xTiles - to.center.xTiles) + Math.abs(from.center.yTiles - to.center.yTiles),
        ).toBeLessThanOrEqual(CONFIG.routes.loopMaxDistanceTiles);
      }
    }
  });

  it('环路边按概率出现但不会到处都成环（适度环路）', () => {
    const loopsPerSeed = SEEDS.map((seed) => {
      const nodes = nodesFor(seed);
      const graph = buildRouteGraph(nodes, CONFIG, new SeededRng(seed * 7 + 1));
      const loops = graph.edges.filter((edge) => edge.kind === 'loop').length;
      // 每图环路数量必须远小于主干边数，否则通道网络退化成「哪里都能绕」而无探索感。
      expect(loops).toBeLessThan(nodes.length - 1);
      return loops;
    });
    expect(loopsPerSeed.reduce((sum, value) => sum + value, 0)).toBeGreaterThan(0);
    // 环路数量随种子变化，说明它是概率补边而不是固定装饰。
    expect(new Set(loopsPerSeed).size).toBeGreaterThan(1);
  });

  it('节点不足或缺关键角色时报错而不是静默生成断路', () => {
    const nodes = nodesFor(4242);
    expect(buildRouteGraph(nodes.slice(0, 1), CONFIG, new SeededRng(1)).failures).not.toEqual([]);
    expect(
      buildRouteGraph(
        nodes.filter((node) => node.role !== 'boss'),
        CONFIG,
        new SeededRng(1),
      ).failures,
    ).not.toEqual([]);
  });
});

describe('第一层地图生成：多 seed 验收', () => {
  it.each(SEEDS)('种子 %i 一次通过、尺寸符合配置且没有孤立地板块', (seed) => {
    const result = generateLayerOneMap(CONFIG, seed);
    expect(result.failures).toEqual([]);
    expect(result.usedFallback).toBe(false);
    expect(result.level.width_tiles).toBe(CONFIG.widthTiles);
    expect(result.level.height_tiles).toBe(CONFIG.heightTiles);
    expect(result.level.tile_size).toBe(CONFIG.tileSize);
    expect(result.level.rows).toHaveLength(CONFIG.heightTiles);
    for (const row of result.level.rows) expect(row).toHaveLength(CONFIG.widthTiles);
    expect(result.nodes.length).toBeGreaterThanOrEqual(
      specFor(CONFIG, 'supply').count[0] + specFor(CONFIG, 'hub').count[0] + specFor(CONFIG, 'boss').count[0],
    );
    expect(result.routes.length).toBeGreaterThanOrEqual(result.nodes.length - 1);
    expect(result.walkableRatio).toBeGreaterThan(CONFIG.minNodeOpenRatio / 2);
    // 「完全连通、没有走不到的地板」是硬红线：可达格数必须等于全部可行走格数。
    expect(result.reachableTiles).toBe(result.counts.walkableTiles);
    expect(countReachable(reachableMask(runtimeGrid(result), result.level.spawn.x_tiles, result.level.spawn.y_tiles))).toBe(
      result.reachableTiles,
    );
    const waterSources: Array<{ xTiles: number; yTiles: number }> = [];
    result.level.rows.forEach((row, yTiles) => {
      Array.from(row).forEach((cell, xTiles) => {
        if (cell === '=') waterSources.push({ xTiles, yTiles });
      });
    });
    expect(waterSources.length).toBeGreaterThan(0);
    const expectedDistance = distToWater(runtimeGrid(result), waterSources);
    expect(result.distToWater.distances).toEqual(expectedDistance.distances);
    for (const point of waterSources) expect(result.distToWater.distanceAt(point.xTiles, point.yTiles)).toBe(0);
  });

  it.each(SEEDS)('种子 %i 的出生点可达 Boss 场入口、每个节点中心与全部点位', (seed) => {
    const result = generateLayerOneMap(CONFIG, seed);
    const grid = runtimeGrid(result);
    const required = [
      { label: 'Boss 场入口', ...result.bossGate },
      ...result.nodes.map((node) => ({ label: `节点 ${node.id}`, ...node.center })),
      ...result.branchTips.map((point, index) => ({ label: `支路末端 ${index + 1}`, ...point })),
      ...result.tipContents.map((content, index) => ({ label: `支路内容 ${index + 1}`, ...content.point })),
      ...result.resourcePoints.map((point, index) => ({ label: `资源点 ${index + 1}`, ...point })),
      ...result.encounters.map((enc, index) => ({
        label: `遭遇点 ${index + 1}`,
        xTiles: enc.x_tiles,
        yTiles: enc.y_tiles,
      })),
    ];
    expect(validateConnectivity(grid, { label: '出生点', ...result.spawn }, required).failures).toEqual([]);
  });

  it.each(SEEDS)('种子 %i 的节点开阔度不低于配置门槛', (seed) => {
    const result = generateLayerOneMap(CONFIG, seed);
    const grid = runtimeGrid(result);
    for (const node of result.nodes) {
      let open = 0;
      for (let y = node.interior.yTiles; y < node.interior.yTiles + node.interior.heightTiles; y += 1) {
        for (let x = node.interior.xTiles; x < node.interior.xTiles + node.interior.widthTiles; x += 1) {
          if (grid.isWalkable(x, y)) open += 1;
        }
      }
      expect(open / (node.interior.widthTiles * node.interior.heightTiles), node.id).toBeGreaterThanOrEqual(
        CONFIG.minNodeOpenRatio - 0.001,
      );
    }
  });

  it('敌人、装饰与资源点位数量按面积推导，且分布在多个节点而不扎堆出生点', () => {
    const result = generateLayerOneMap(CONFIG, 4242);
    const tipEncounterCount = result.tipContents.filter((c) => c.kind === 'encounter').length;
    const ambientEncounters = result.encounters.filter((enc) => !enc.encounter_id.startsWith('enc_branch_'));
    // M11（玩法与生态升级提案 §3 M11）：遭遇集中成房间后，房间敌人数 roomSize 是独立随机抽样，不再严格
    // 等分面积配额——提案原文是“敌人总数大致不变”，不是精确相等；散落单只遭遇仍按“剩余预算”分配，
    // 所以总数在原配额附近小范围波动（实测该 seed 偏差 1），这里把精确相等放宽成合理区间。
    const target = layerOneEnemyTarget(CONFIG);
    expect(Math.abs(ambientEncounters.length - target)).toBeLessThanOrEqual(10);
    expect(result.encounters).toHaveLength(ambientEncounters.length + tipEncounterCount);
    const tipResourceCount = result.tipContents.filter((c) => c.kind === 'resource').length;
    expect(result.resourcePoints).toHaveLength(
      layerOneDensityCount(CONFIG, CONFIG.content.resourcePointsPerThousandTiles) + tipResourceCount,
    );
    const tipDecorCount = result.tipContents.filter((c) => c.kind === 'decor').length;
    const decor = result.level.object_placements.filter(
      (placement) => placement.instance_id.startsWith('decor_') && !placement.instance_id.startsWith('decor_branch_'),
    );
    expect(decor).toHaveLength(layerOneDensityCount(CONFIG, CONFIG.content.decorPerThousandTiles));
    expect(result.level.object_placements.filter((p) => p.instance_id.startsWith('decor_branch_'))).toHaveLength(
      tipDecorCount,
    );
    // I13：正式设计 1.1 删除地图补给点/补给箱/治疗点。
    expect(result.level.object_placements.some((p) => p.definition_id === 'supply_station')).toBe(false);
    expect(result.level.supply_points).toEqual([]);
    expect('supplyChest' in result).toBe(false);
    expect('healPoint' in result).toBe(false);
    for (const encounter of ambientEncounters) {
      expect(CONFIG.enemies.enemyIds).toContain(encounter.enemy_ids[0]);
      expect(encounter.repeatable).toBe(false);
    }
    // 遭遇点离出生点的曼哈顿距离分布很宽，说明内容铺满全图而不是堆在补给腔。
    const far = result.encounters.filter(
      (enc) => Math.abs(enc.x_tiles - result.spawn.xTiles) + Math.abs(enc.y_tiles - result.spawn.yTiles) > 60,
    );
    expect(far.length).toBeGreaterThan(result.encounters.length / 2);
  });

  it('关键点位不落在深水或墙内，且都在地图边距以内', () => {
    const result = generateLayerOneMap(CONFIG, 555);
    const grid = runtimeGrid(result);
    const points = [
      result.spawn,
      result.bossGate,
      ...result.resourcePoints,
    ];
    for (const point of points) {
      expect(point.xTiles).toBeGreaterThanOrEqual(CONFIG.marginTiles);
      expect(point.yTiles).toBeGreaterThanOrEqual(CONFIG.marginTiles);
      expect(point.xTiles).toBeLessThan(CONFIG.widthTiles - CONFIG.marginTiles);
      expect(point.yTiles).toBeLessThan(CONFIG.heightTiles - CONFIG.marginTiles);
      expect(grid.terrainIdAt(point.xTiles, point.yTiles)).not.toBe('deep_water');
      expect(grid.isWalkable(point.xTiles, point.yTiles)).toBe(true);
    }
  });

  it('四周 marginTiles 环恒为墙，通路端点贴边也不会把边界挖穿', () => {
    const result = generateLayerOneMap(CONFIG, 60_606);
    expect(result.failures).toEqual([]);
    const grid = runtimeGrid(result);
    // 用户 11-28 09:51 批准的地下海：选中的那条边是海（墙或海水，绝不是地面），其余三条边仍恒为墙。
    const sea = result.hydrology.sea;
    expect(sea).not.toBeNull();
    // 海带厚度上限（基准深度＋噪声幅度）：其余三条边上，落在海带里的那一段（两个角）也是海。
    const bandThick = (sea?.depthTiles ?? 0) + CONFIG.lakes.hydrology.sea.coastAmplitudeTiles;
    const inBand = (x: number, y: number): boolean => {
      switch (sea?.side) {
        case 'left': return x < bandThick;
        case 'right': return x >= CONFIG.widthTiles - bandThick;
        case 'top': return y < bandThick;
        case 'bottom': return y >= CONFIG.heightTiles - bandThick;
        default: return false;
      }
    };
    const edge = (x: number, y: number): void => {
      const id = grid.terrainIdAt(x, y);
      if (inBand(x, y)) expect(['wall', 'deep_water', 'shallow_water']).toContain(id);
      else expect(id).toBe('wall');
    };
    for (let x = 0; x < CONFIG.widthTiles; x += 1) {
      for (let ring = 0; ring < CONFIG.marginTiles; ring += 1) {
        edge(x, ring);
        edge(x, CONFIG.heightTiles - 1 - ring);
      }
    }
    for (let y = 0; y < CONFIG.heightTiles; y += 1) {
      for (let ring = 0; ring < CONFIG.marginTiles; ring += 1) {
        edge(ring, y);
        edge(CONFIG.widthTiles - 1 - ring, y);
      }
    }
  });

  it('可行走率是洞穴网络的真实密度（加宽窄通道后约四成，水系与支路留给 Step D/E）', () => {
    const ratios = SEEDS.map((seed) => generateLayerOneMap(CONFIG, seed).walkableRatio);
    const avg = ratios.reduce((sum, value) => sum + value, 0) / ratios.length;
    expect(avg).toBeGreaterThan(0.25);
    expect(avg).toBeLessThan(0.50);
  });
});

describe('第一层地图生成：确定性与回退', () => {
  it('相同 seed 多次生成完全一致（逐字节）', () => {
    for (const seed of SEEDS) {
      const a = generateLayerOneMap(CONFIG, seed);
      const b = generateLayerOneMap(CONFIG, seed);
      expect(b.level.rows).toEqual(a.level.rows);
      expect(b.level.encounters).toEqual(a.level.encounters);
      expect(b.level.object_placements).toEqual(a.level.object_placements);
      expect(b.nodes).toEqual(a.nodes);
      expect(b.routes).toEqual(a.routes);
      expect(b.hydrology).toEqual(a.hydrology);
      expect(b.distToWater.distances).toEqual(a.distToWater.distances);
      expect(b.surface).toEqual(a.surface);
      expect(b.seed).toBe(seed);
    }
    // I51：7 个 seed 各生成两次，正常全量 2.5–3.7s，watch 并发重跑时超过默认 5s；放宽到 20s（不改断言）。
  }, 20_000);

  it('不同 seed 的节点集合、拓扑与地形都不同', () => {
    const results = SEEDS.map((seed) => generateLayerOneMap(CONFIG, seed));
    const rows = results.map((result) => result.level.rows.join('|'));
    expect(new Set(rows).size).toBe(rows.length);
    const topology = results.map((result) =>
      `${result.nodes.length}/${result.routes.length}|${result.nodes.map((n) => `${n.role}:${n.center.xTiles},${n.center.yTiles}`).join(';')}`,
    );
    expect(new Set(topology).size).toBe(SEEDS.length);
    const nodeCounts = new Set(results.map((result) => result.nodes.length));
    expect(nodeCounts.size).toBeGreaterThan(1);
  });

  it('尝试次数耗尽时回退到固定布局，且回退布局自身可玩', () => {
    const fallback = generateLayerOneMap(CONFIG, 7, { maxAttempts: 0 });
    expect(fallback.usedFallback).toBe(true);
    expect(fallback.attempts).toBe(0);
    expect(fallback.failures).toEqual([]);
    // M11：回退布局也走遭遇房间+散落两段分配，总数在配额附近小范围波动（同上一条用例的理由）。
    expect(Math.abs(fallback.encounters.length - layerOneEnemyTarget(CONFIG))).toBeLessThanOrEqual(10);
    expect(fallback.reachableTiles).toBe(fallback.counts.walkableTiles);
    expect(fallback.distToWater.distances).toHaveLength(CONFIG.widthTiles * CONFIG.heightTiles);
    expect(fallback.distToWater.distances.every((value) => value === WATER_DISTANCE_UNREACHABLE)).toBe(true);

    // 回退布局与种子无关：换 seed 也得到同一张固定图。
    const other = generateLayerOneMap(CONFIG, 99, { maxAttempts: 0 });
    expect(other.level.rows).toEqual(fallback.level.rows);

    const report = validateConnectivity(
      runtimeGrid(fallback),
      { label: '出生点', ...fallback.spawn },
      [
        { label: 'Boss 场入口', ...fallback.bossGate },
      ],
    );
    expect(report.failures).toEqual([]);
    expect(report.reachableTiles).toBeGreaterThan(0);
  });

  it('回退布局使用常量种子，不消耗本局随机', () => {
    expect(CONFIG.defaultSeed).not.toBe(LAYER_ONE_FALLBACK_SEED);
    expect(generateLayerOneMap(CONFIG, LAYER_ONE_FALLBACK_SEED, { maxAttempts: 0 }).usedFallback).toBe(true);
  });

  it('maxAttempts 越大只是重试机会更多，不会改变一次就通过的种子', () => {
    const strict = generateLayerOneMap(CONFIG, CONFIG.defaultSeed, { maxAttempts: 1 });
    const relaxed = generateLayerOneMap(CONFIG, CONFIG.defaultSeed);
    if (!strict.usedFallback) expect(relaxed.level.rows).toEqual(strict.level.rows);
  });
});

describe('第一层地图生成：尺寸跟随配置', () => {
  const resized = [
    { widthTiles: 160, heightTiles: 96 },
    { widthTiles: 224, heightTiles: 128 },
    { widthTiles: 320, heightTiles: 180 },
  ];

  it.each(resized)('$widthTiles×$heightTiles 只需要改配置即可生成并通过校验', ({ widthTiles, heightTiles }) => {
    const config = withConfig({ widthTiles, heightTiles });
    const result = generateLayerOneMap(config, 31_337);
    expect(result.failures).toEqual([]);
    expect(result.usedFallback).toBe(false);
    expect(result.level.width_tiles).toBe(widthTiles);
    expect(result.level.height_tiles).toBe(heightTiles);
    expect(result.level.rows).toHaveLength(heightTiles);
    for (const row of result.level.rows) expect(row).toHaveLength(widthTiles);
    const grid = runtimeGrid(result);
    expect(grid.widthTiles).toBe(widthTiles);
    expect(grid.heightTiles).toBe(heightTiles);
    expect(layerOneWorldPixels(config)).toEqual({ width: widthTiles * TILE_SIZE, height: heightTiles * TILE_SIZE });
    expect(result.reachableTiles).toBe(result.counts.walkableTiles);
    expect(
      validateConnectivity(grid, { label: '出生点', ...result.spawn }, [
        { label: 'Boss 场入口', ...result.bossGate },
      ]).failures,
    ).toEqual([]);
  });

  it('改回默认配置后地图尺寸回到配置声明的 256×144', () => {
    const result = generateLayerOneMap(CONFIG, 31_337);
    expect(result.level.width_tiles).toBe(CONFIG.widthTiles);
    expect(result.level.height_tiles).toBe(CONFIG.heightTiles);
  });
});

describe('cave_test 沙盒回归图不受正式地图配置影响', () => {
  it('改小配置后地图随之变小，但 cave_test 仍是 levels/cave.json 的 64×36', () => {
    expect(CAVE_TEST).toBeDefined();
    expect(CAVE_TEST!.width_tiles).toBe(64);
    expect(CAVE_TEST!.height_tiles).toBe(36);
    expect(CAVE_TEST!.id).not.toBe(CONFIG.id);

    const config = withConfig({ widthTiles: 224, heightTiles: 128 });
    const other = generateLayerOneMap(config, 1);
    expect(CAVE_FILE.entries.find((entry) => entry.id === 'cave_test')!.width_tiles).toBe(64);
    expect(other.level.width_tiles).toBe(224);
    expect(other.level.height_tiles).toBe(128);
  });

  it('cave_test 自身的连通性仍可运行期校验', () => {
    const cave = CAVE_TEST!;
    const grid = new TerrainGrid(cave, TERRAIN_ENTRIES);
    expect(grid.isWalkable(cave.spawn.x_tiles, cave.spawn.y_tiles)).toBe(true);
    expect(countReachable(reachableMask(grid, cave.spawn.x_tiles, cave.spawn.y_tiles))).toBeGreaterThan(50);
  });
});

describe('第一层地图生成：Step C 自然通道接入', () => {
  const results = new Map<number, LayerOneMapResult>(
    SEEDS.map((seed) => [seed, generateLayerOneMap(CONFIG, seed)]),
  );

  function centerOf(result: LayerOneMapResult, id: string): { xTiles: number; yTiles: number } | null {
    return result.nodes.find((node) => node.id === id)?.center ?? null;
  }

  it('每条干线都留下骨架，环路不留（骨架只服务主路线度量）', () => {
    for (const result of results.values()) {
      const trunkEdges = result.routes.filter((edge) => edge.kind === 'trunk').length;
      expect(result.trunkSpines.length).toBe(trunkEdges);
      expect(result.trunkSpines.length).toBeGreaterThan(0);
    }
  });

  it('骨架接在两个节点中心之间，且逐格 4 连通', () => {
    for (const result of results.values()) {
      const trunk = result.routes.filter((edge) => edge.kind === 'trunk');
      expect(trunk.length).toBe(result.trunkSpines.length);
      result.trunkSpines.forEach((spine, index) => {
        const edge = trunk[index];
        const from = edge && centerOf(result, edge.fromId);
        const to = edge && centerOf(result, edge.toId);
        expect(spine.points.length).toBeGreaterThan(1);
        expect(spine.points[0]).toEqual(from);
        expect(spine.points.at(-1)).toEqual(to);
        for (let step = 1; step < spine.points.length; step += 1) {
          const prev = spine.points[step - 1];
          const cur = spine.points[step];
          if (!prev || !cur) continue;
          expect(Math.abs(cur.xTiles - prev.xTiles) + Math.abs(cur.yTiles - prev.yTiles)).toBe(1);
        }
      });
    }
  });

  it('通道宽度落在配置区间且出现多个宽度档（不等宽）', () => {
    const [minWidth, maxWidth] = CONFIG.paths.widthTiles;
    const seen = new Set<number>();
    for (const result of results.values()) {
      for (const spine of result.trunkSpines) {
        for (const width of spine.widths) {
          expect(width).toBeGreaterThanOrEqual(minWidth);
          expect(width).toBeLessThanOrEqual(maxWidth);
          seen.add(width);
        }
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(2);
  });

  it('通道总长明显大于两端直线距离之和：主路线不是直角折线', () => {
    for (const result of results.values()) {
      let pathTiles = 0;
      let manhattan = 0;
      const trunk = result.routes.filter((edge) => edge.kind === 'trunk');
      result.trunkSpines.forEach((spine, index) => {
        const edge = trunk[index];
        const from = edge && centerOf(result, edge.fromId);
        const to = edge && centerOf(result, edge.toId);
        if (!from || !to) return;
        pathTiles += spine.points.length;
        manhattan += Math.abs(to.xTiles - from.xTiles) + Math.abs(to.yTiles - from.yTiles);
      });
      expect(pathTiles / manhattan).toBeGreaterThan(1.3);
    }
  });

  it('通道不进实心边：骨架格距地图边缘至少 marginTiles', () => {
    for (const result of results.values()) {
      for (const spine of result.trunkSpines) {
        for (const point of spine.points) {
          expect(point.xTiles).toBeGreaterThanOrEqual(CONFIG.marginTiles);
          expect(point.yTiles).toBeGreaterThanOrEqual(CONFIG.marginTiles);
          expect(point.xTiles).toBeLessThan(CONFIG.widthTiles - CONFIG.marginTiles);
          expect(point.yTiles).toBeLessThan(CONFIG.heightTiles - CONFIG.marginTiles);
        }
      }
    }
  });

  it('跨 seed 的通道格集合互不相同（换种子换的是路径，不只是轮廓）', () => {
    const cellSets = [...results.entries()].map(([seed, result]) => {
      const cells = new Set<number>();
      for (const spine of result.trunkSpines) {
        for (const point of spine.points) cells.add(point.yTiles * CONFIG.widthTiles + point.xTiles);
      }
      return { seed, cells };
    });
    for (let i = 0; i < cellSets.length; i += 1) {
      for (let j = i + 1; j < cellSets.length; j += 1) {
        const a = cellSets[i];
        const b = cellSets[j];
        if (!a || !b) continue;
        let overlap = 0;
        for (const cell of a.cells) if (b.cells.has(cell)) overlap += 1;
        const union = a.cells.size + b.cells.size - overlap;
        expect(overlap / union).toBeLessThan(0.9);
      }
    }
  });

  it('回退布局仍走等宽直廊：不记录自然通道骨架', () => {
    const fallback = generateLayerOneMap(CONFIG, 1, { maxAttempts: 0 });
    expect(fallback.usedFallback).toBe(true);
    expect(fallback.trunkSpines.length).toBe(0);
    expect(fallback.failures).toEqual([]);
    expect(fallback.reachableTiles).toBe(fallback.counts.walkableTiles);
  });
});
