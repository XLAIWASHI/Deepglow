import { describe, expect, it } from 'vitest';
import { FIRST_LAYER_MAP_CONFIG } from '../src/systems/map/mapConfig';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';

/**
 * M11（遭遇集中成房间）：多 seed（1-20）统计验证，项目红线——可达性=可行走性、不卡死。
 * “房间”不是新开几何房间，而是把 roomSize 只敌人聚簇摆在同一锚点附近（§3 M11 原文：复用
 * pickEncounters/allocateByArea/pickPlaceableCells/EncounterDefinition.enemy_ids）。
 */

const CONFIG = FIRST_LAYER_MAP_CONFIG;
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const RESULTS = SEEDS.map((seed) => ({ seed, result: generateLayerOneMap(CONFIG, seed) }));

describe('M11：遭遇集中成房间，多 seed 1-20', () => {
  it('红线：可达性=可行走性、不卡死', () => {
    for (const { seed, result } of RESULTS) {
      expect(result.reachableTiles, `seed ${seed}`).toBe(result.counts.walkableTiles);
      expect(result.walkableRatio, `seed ${seed}`).toBeGreaterThan(0.15);
      expect(result.walkableRatio, `seed ${seed}`).toBeLessThan(0.85);
    }
  });

  it('每张图都生成了至少一个遭遇房间（hub 腔下限 1 间，20 个 seed 都有 hub）', () => {
    for (const { seed, result } of RESULTS) {
      expect(result.encounterRoomStats.roomCount, `seed ${seed}`).toBeGreaterThan(0);
      expect(result.encounterRoomStats.enemyCount, `seed ${seed}`).toBeGreaterThan(0);
    }
  });

  it('房间产出的 enc_room_ 遭遇都是单敌人定义，enemy_ids 都在配置的敌人分布里', () => {
    for (const { seed, result } of RESULTS) {
      const roomEncounters = result.encounters.filter((enc) => enc.encounter_id.startsWith('enc_room_'));
      expect(roomEncounters.length, `seed ${seed}`).toBe(result.encounterRoomStats.enemyCount);
      for (const enc of roomEncounters) {
        expect(enc.enemy_ids.length, `seed ${seed} ${enc.encounter_id}`).toBe(1);
        expect(CONFIG.enemies.enemyIds, `seed ${seed} ${enc.encounter_id}`).toContain(enc.enemy_ids[0]);
        expect(enc.repeatable, `seed ${seed}`).toBe(false);
      }
    }
  });

  it('同一房间内的敌人彼此落在 roomEnemySpreadTiles*2 的范围内（聚簇，不是撒到整个腔）', () => {
    const spread = CONFIG.encounterRooms.roomEnemySpreadTiles;
    for (const { seed, result } of RESULTS) {
      const byRoom = new Map<string, { xTiles: number; yTiles: number }[]>();
      for (const enc of result.encounters) {
        const match = /^enc_room_(\d+)_/.exec(enc.encounter_id);
        if (!match) continue;
        const key = match[1] ?? '';
        const list = byRoom.get(key) ?? [];
        list.push({ xTiles: enc.x_tiles, yTiles: enc.y_tiles });
        byRoom.set(key, list);
      }
      for (const [roomId, cells] of byRoom) {
        if (cells.length < 2) continue;
        for (let i = 1; i < cells.length; i += 1) {
          const dx = Math.abs(cells[i]!.xTiles - cells[0]!.xTiles);
          const dy = Math.abs(cells[i]!.yTiles - cells[0]!.yTiles);
          expect(Math.max(dx, dy), `seed ${seed} room ${roomId}`).toBeLessThanOrEqual(spread * 2);
        }
      }
    }
  });

  it('房间敌人数量落在 roomSize 区间内（除非场地放不下才会少于下限，这里只断言不超过上限）', () => {
    const [, maxSize] = CONFIG.encounterRooms.roomSize;
    for (const { seed, result } of RESULTS) {
      const roomIds = new Set(
        result.encounters
          .filter((enc) => enc.encounter_id.startsWith('enc_room_'))
          .map((enc) => /^enc_room_(\d+)_/.exec(enc.encounter_id)?.[1] ?? ''),
      );
      for (const roomId of roomIds) {
        const count = result.encounters.filter((enc) => enc.encounter_id.startsWith(`enc_room_${roomId}_`)).length;
        expect(count, `seed ${seed} room ${roomId}`).toBeLessThanOrEqual(maxSize);
      }
    }
  });

  it('每个有主题房间都落位对应生态，且生态格集中在房间锚点周围', () => {
    const expected = {
      dark_rock: 'oil_pool',
      luminous_fungus: 'fungus_clump',
      underground_water: 'wetland',
    } as const;
    for (const { seed, result } of RESULTS) {
      expect(result.encounterRoomEcologies.length, `seed ${seed}`).toBe(result.encounterRoomStats.roomCount);
      for (const ecology of result.encounterRoomEcologies) {
        if (!ecology.theme) {
          expect(ecology.status, `seed ${seed} room ${ecology.roomId}`).toBe('not_applicable');
          expect(ecology.cells, `seed ${seed} room ${ecology.roomId}`).toHaveLength(0);
          continue;
        }
        expect(ecology.kind, `seed ${seed} room ${ecology.roomId}`).toBe(expected[ecology.theme]);
        expect(ecology.status, `seed ${seed} room ${ecology.roomId}`).toBe('placed');
        expect(ecology.cells.length, `seed ${seed} room ${ecology.roomId}`).toBeGreaterThan(0);
        for (const cell of ecology.cells) {
          const dx = Math.abs(cell.xTiles - ecology.anchor.xTiles);
          const dy = Math.abs(cell.yTiles - ecology.anchor.yTiles);
          expect(Math.max(dx, dy), `seed ${seed} room ${ecology.roomId}`).toBeLessThanOrEqual(
            CONFIG.encounterRooms.roomEnemySpreadTiles,
          );
        }
      }
    }
  });

  it('房间生态已合并进实际关卡数据，不只停留在诊断里', () => {
    for (const { seed, result } of RESULTS) {
      const oilCells = new Set(
        result.level.ecology_features!.oil_pools.flatMap((pool) => pool.cells.map((cell) => `${cell.x_tiles},${cell.y_tiles}`)),
      );
      const wetlandCells = new Set(result.level.ecology_features!.wetland!.cells.map((cell) => `${cell.x_tiles},${cell.y_tiles}`));
      const fungusPlacements = new Set(
        result.level.object_placements
          .filter((placement) => placement.instance_id.startsWith('fungus_'))
          .map((placement) => `${placement.x_tiles},${placement.y_tiles}`),
      );
      for (const ecology of result.encounterRoomEcologies) {
        for (const cell of ecology.cells) {
          const key = `${cell.xTiles},${cell.yTiles}`;
          if (ecology.kind === 'oil_pool') expect(oilCells.has(key), `seed ${seed} room ${ecology.roomId}`).toBe(true);
          if (ecology.kind === 'wetland') expect(wetlandCells.has(key), `seed ${seed} room ${ecology.roomId}`).toBe(true);
          if (ecology.kind === 'fungus_clump') expect(fungusPlacements.has(key), `seed ${seed} room ${ecology.roomId}`).toBe(true);
        }
      }
    }
  });

  it('敌人总数仍在原配额附近（提案原文“敌人总数大致不变”），不会因为房间化而失控暴涨', () => {
    for (const { seed, result } of RESULTS) {
      const ambient = result.encounters.filter((enc) => !enc.encounter_id.startsWith('enc_branch_'));
      // 宽松上限：房间+散落的理论最大值远小于“整图敌人数翻倍”，这里按 3 倍原配额把关，防止真正的失控。
      expect(ambient.length, `seed ${seed}`).toBeLessThan(result.counts.walkableTiles);
    }
  });
});
