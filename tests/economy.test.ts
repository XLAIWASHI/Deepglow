/**
 * 检查点 2：经济、掉落与 E 目标选择的纯逻辑（I13/I14/I15/I16/I35）。
 * 断言规则与失败边界，不镜像具体实现凑数。
 */
import { describe, expect, it } from 'vitest';
import { ITEM_CATALOG } from '../src/game/inventory/defaultInventory';
import {
  DROP_CONFIG,
  economyConfigIssues,
  HEALING_ITEM_ID,
  INITIAL_LOADOUT,
  NORMAL_ITEM_IDS,
  RECIPES,
  SPECIAL_ITEM_IDS,
} from '../src/game/progression/economyConfig';
import { LootRoller, pickDropTile, pickWeighted, rollDrop, tileKey } from '../src/game/progression/loot';
import {
  INTERACTION_KIND_ORDER,
  selectInteractionTarget,
  type InteractionCandidate,
} from '../src/game/interaction/interactionTarget';

function sequence(values: readonly number[]): { next(): number } {
  let index = 0;
  return { next: () => values[index++ % values.length] ?? 0 };
}

describe('经济集中配置自检', () => {
  it('配置自检零问题：普通道具全清单都有配方与掉落权重，黄桃不可制作不可掉落', () => {
    expect(economyConfigIssues(new Set(ITEM_CATALOG.keys()))).toEqual([]);
  });

  it('自检能发现缺失：道具目录缺回血药剂时报错', () => {
    const known = new Set(ITEM_CATALOG.keys());
    known.delete(HEALING_ITEM_ID);
    expect(economyConfigIssues(known)).toContain(`道具目录缺少 ${HEALING_ITEM_ID}`);
  });

  it('普通道具清单就是道具目录里除黄桃、回血药剂以外的全部道具（设计 1.1 §5.1）', () => {
    const others = [...ITEM_CATALOG.keys()].filter(
      (id) => !(SPECIAL_ITEM_IDS as readonly string[]).includes(id) && id !== HEALING_ITEM_ID,
    );
    expect([...others].sort()).toEqual([...NORMAL_ITEM_IDS].sort());
    expect(Object.keys(DROP_CONFIG.weights).sort()).toEqual([...NORMAL_ITEM_IDS].sort());
    expect(Object.keys(DROP_CONFIG.weights)).not.toContain('yellow_peach');
    expect(Object.keys(DROP_CONFIG.weights)).not.toContain(HEALING_ITEM_ID);
    expect(RECIPES.map((recipe) => recipe.itemId)).not.toContain('yellow_peach');
  });

  it('初始库存是设计 §3.1 的迁移起点（火瓶×3、冰瓶×2、炸弹×2、球×1，手枪＋刀）', () => {
    expect(INITIAL_LOADOUT.items).toEqual([
      { itemId: 'fire_bottle', quantity: 3 },
      { itemId: 'ice_bottle', quantity: 2 },
      { itemId: 'bomb', quantity: 2 },
      { itemId: 'bowling_ball', quantity: 1 },
    ]);
    expect(INITIAL_LOADOUT.weapons).toEqual(['pistol', 'knife']);
  });
});

describe('种子化掉落表（I14）', () => {
  it('权重抽取与表的键插入顺序无关，零/负权重不会被抽中', () => {
    const a = { b: 1, a: 1, zero: 0, negative: -3 };
    const b = { negative: -3, zero: 0, a: 1, b: 1 };
    for (const roll of [0, 0.25, 0.49, 0.5, 0.75, 0.999]) {
      expect(pickWeighted(a, roll)).toBe(pickWeighted(b, roll));
      expect(['a', 'b']).toContain(pickWeighted(a, roll));
    }
    expect(pickWeighted({ only: 0 }, 0.5)).toBeNull();
  });

  it('概率门槛：低于 chance 才掉落；每次判定固定消耗两次随机', () => {
    const table = { sources: { kill: { chance: 0.5 }, resource: { chance: 0 } }, weights: { fire_bottle: 1 } };
    const rng = sequence([0.4, 0.1, 0.6, 0.1]);
    expect(rollDrop(rng, 'kill', table)).toBe('fire_bottle');
    expect(rollDrop(rng, 'kill', table)).toBeNull();
    // 资源概率为 0 时永不掉落。
    expect(rollDrop(sequence([0, 0]), 'resource', table)).toBeNull();
  });

  it('同地图种子同事件顺序结果完全一致；不同种子序列不同；长期分布只出普通道具', () => {
    const run = (seed: number) => {
      const roller = new LootRoller(seed);
      return Array.from({ length: 400 }, (_, index) => roller.roll(index % 3 === 0 ? 'resource' : 'kill'));
    };
    const first = run(5);
    expect(run(5)).toEqual(first);
    expect(run(6)).not.toEqual(first);
    const drops = first.filter((id): id is string => id !== null);
    expect(drops.length).toBeGreaterThan(0);
    for (const id of drops) expect(NORMAL_ITEM_IDS as readonly string[]).toContain(id);
    // 400 次判定（约 2/3 击杀 35%、1/3 采集 25%）期望约 127 次掉落，允许宽松范围。
    expect(drops.length).toBeGreaterThan(80);
    expect(drops.length).toBeLessThan(180);
  });
});

describe('掉落落点：可达、不进墙、不叠放', () => {
  const rows = [
    '#####',
    '#..##',
    '#.#.#',
    '#####',
  ];
  const isOpen = (x: number, y: number) => rows[y]?.[x] === '.';

  it('事件格可用就放在事件格', () => {
    expect(pickDropTile({ xTiles: 1, yTiles: 1 }, isOpen, new Set())).toEqual({ xTiles: 1, yTiles: 1 });
  });

  it('事件格是墙或已被占用时，就近找下一个可行走格（同环先近后远，再按 y、x 稳定）', () => {
    expect(pickDropTile({ xTiles: 2, yTiles: 2 }, isOpen, new Set())).toEqual({ xTiles: 2, yTiles: 1 });
    const occupied = new Set([tileKey({ xTiles: 1, yTiles: 1 })]);
    expect(pickDropTile({ xTiles: 1, yTiles: 1 }, isOpen, occupied)).toEqual({ xTiles: 2, yTiles: 1 });
  });

  it('半径内没有合法格时返回 null，而不是塞进墙里', () => {
    const allWall = () => false;
    expect(pickDropTile({ xTiles: 1, yTiles: 1 }, allWall, new Set(), 3)).toBeNull();
    const occupied = new Set(['1,1', '2,1', '1,2', '3,2']);
    expect(pickDropTile({ xTiles: 1, yTiles: 1 }, isOpen, occupied, 3)).toBeNull();
  });
});

describe('E 单一提示目标（I16，设计 1.1 §4/§13#9）', () => {
  const foot = { x: 100, y: 100 };
  const candidate = (overrides: Partial<InteractionCandidate>): InteractionCandidate => ({
    kind: 'loot',
    id: 'loot-1',
    x: 100,
    y: 100,
    radiusPx: 30,
    label: '拾取',
    ...overrides,
  });

  it('没有候选或都在半径外时返回 null', () => {
    expect(selectInteractionTarget(foot, [])).toBeNull();
    expect(selectInteractionTarget(foot, [candidate({ x: 131 })])).toBeNull();
    // 半径边界含等号。
    expect(selectInteractionTarget(foot, [candidate({ x: 130 })])?.distance).toBe(30);
  });

  it('距玩家脚点最近者优先，与种类无关（出口更远时不抢占）', () => {
    const selection = selectInteractionTarget(foot, [
      candidate({ kind: 'exit', id: 'layer_exit', x: 120 }),
      candidate({ kind: 'resource', id: 'resource-1', x: 108 }),
      candidate({ kind: 'item', id: 'item-3', x: 115 }),
    ]);
    expect(selection?.candidate.id).toBe('resource-1');
    expect(selection?.distance).toBe(8);
  });

  it('距离相同时出口优先；其余并列按固定种类顺序与 id 稳定决胜，与输入顺序无关', () => {
    const tied = [
      candidate({ kind: 'item', id: 'item-2', x: 110 }),
      candidate({ kind: 'loot', id: 'loot-9', x: 90 }),
      candidate({ kind: 'exit', id: 'layer_exit', y: 110 }),
    ];
    expect(selectInteractionTarget(foot, tied)?.candidate.kind).toBe('exit');
    expect(selectInteractionTarget(foot, [...tied].reverse())?.candidate.kind).toBe('exit');
    const noExit = tied.filter((entry) => entry.kind !== 'exit');
    expect(selectInteractionTarget(foot, noExit)?.candidate.kind).toBe('loot');
    expect(selectInteractionTarget(foot, [...noExit].reverse())?.candidate.kind).toBe('loot');
    const sameKind = [candidate({ id: 'loot-b', x: 110 }), candidate({ id: 'loot-a', x: 90 })];
    expect(selectInteractionTarget(foot, sameKind)?.candidate.id).toBe('loot-a');
    expect(INTERACTION_KIND_ORDER[0]).toBe('exit');
  });

  it('每个候选按自己的半径过滤：远处大半径候选可入选，近处但超出自身半径的不入选', () => {
    const selection = selectInteractionTarget(foot, [
      candidate({ kind: 'resource', id: 'resource-1', x: 129, radiusPx: 28 }),
      candidate({ kind: 'item', id: 'item-7', x: 150, radiusPx: 52 }),
    ]);
    expect(selection?.candidate.id).toBe('item-7');
  });

  it('非有限坐标的候选被忽略', () => {
    expect(selectInteractionTarget(foot, [candidate({ x: Number.NaN })])).toBeNull();
  });
});
