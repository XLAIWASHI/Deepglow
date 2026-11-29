import { describe, expect, it } from 'vitest';
import { compositionPoolFor, encounterRoomEcologyFor, pickCompositionEnemy, ENCOUNTER_ROOM_COMPOSITION } from '../src/systems/map/encounterRooms';

/** M11：遭遇房间敌人组成表的纯逻辑单测。 */

describe('M11：encounterRooms 组成表', () => {
  it('compositionPoolFor 按主题取对应权重池，null 主题走 default（§3 M11 表格“无主题”行）', () => {
    expect(compositionPoolFor('dark_rock')).toBe(ENCOUNTER_ROOM_COMPOSITION.dark_rock);
    expect(compositionPoolFor('luminous_fungus')).toBe(ENCOUNTER_ROOM_COMPOSITION.luminous_fungus);
    expect(compositionPoolFor('underground_water')).toBe(ENCOUNTER_ROOM_COMPOSITION.underground_water);
    expect(compositionPoolFor(null)).toBe(ENCOUNTER_ROOM_COMPOSITION.default);
  });

  it('遭遇房间生态按主题绑定，无主题不强制添加', () => {
    expect(encounterRoomEcologyFor('dark_rock')).toBe('oil_pool');
    expect(encounterRoomEcologyFor('luminous_fungus')).toBe('fungus_clump');
    expect(encounterRoomEcologyFor('underground_water')).toBe('wetland');
    expect(encounterRoomEcologyFor(null)).toBeNull();
  });

  it('pickCompositionEnemy 按权重区间抽取：roll 落在前面权重区间抽到对应敌人', () => {
    const pool = [
      { enemyId: 'a', weight: 2 },
      { enemyId: 'b', weight: 1 },
    ];
    // 总权重 3；roll*3 < 2 => a；否则 b。
    expect(pickCompositionEnemy(pool, 0)).toBe('a');
    expect(pickCompositionEnemy(pool, 0.5)).toBe('a');
    expect(pickCompositionEnemy(pool, 0.9)).toBe('b');
  });

  it('权重为 0 或负的条目不会被抽到；全部非法时返回 null', () => {
    const pool = [{ enemyId: 'a', weight: 0 }, { enemyId: 'b', weight: -1 }];
    expect(pickCompositionEnemy(pool, 0.5)).toBeNull();
  });

  it('无主题（default）组成表三种各 1，岩窟/荧光菌林/地下水域各自匹配提案 §3 M11 表格的权重', () => {
    expect(ENCOUNTER_ROOM_COMPOSITION.default).toEqual([
      { enemyId: 'glow_beetle', weight: 1 },
      { enemyId: 'burrowing_worm', weight: 1 },
      { enemyId: 'green_slime', weight: 1 },
    ]);
    expect(ENCOUNTER_ROOM_COMPOSITION.dark_rock).toEqual([
      { enemyId: 'glow_beetle', weight: 2 },
      { enemyId: 'burrowing_worm', weight: 2 },
      { enemyId: 'green_slime', weight: 1 },
    ]);
    expect(ENCOUNTER_ROOM_COMPOSITION.luminous_fungus).toEqual([
      { enemyId: 'green_slime', weight: 3 },
      { enemyId: 'glow_beetle', weight: 1 },
    ]);
    expect(ENCOUNTER_ROOM_COMPOSITION.underground_water).toEqual([
      { enemyId: 'green_slime', weight: 2 },
      { enemyId: 'burrowing_worm', weight: 2 },
    ]);
  });
});
