import { describe, expect, it } from 'vitest';
import {
  AimPreparation,
  aimEntryRejection,
  aimModeOf,
  clampedAimDistance,
  throwBlockDistance,
  throwSpeedForDistance,
  type AimLock,
} from '../src/game/interaction/aimPreparation';
import { ITEM_CATALOG } from '../src/game/inventory/defaultInventory';
import { NORMAL_ITEM_IDS } from '../src/game/progression/economyConfig';

const BALL: AimLock = { itemId: 'bowling_ball', slotIndex: 3, mode: 'throw' };

describe('I17 两段式右键状态机', () => {
  it('第一次右键锁定道具进入预备；第二次右键复查通过才执行并结束预备', () => {
    const aim = new AimPreparation();
    expect(aim.active).toBe(false);
    expect(aim.begin(BALL)).toBe(true);
    expect(aim.active).toBe(true);
    const seen: AimLock[] = [];
    const result = aim.confirm((lock) => {
      seen.push(lock);
      return { ok: true };
    });
    expect(result).toEqual({ kind: 'executed', lock: BALL });
    expect(seen).toEqual([BALL]);
    expect(aim.active).toBe(false);
  });

  it('复查无效：给出原因、保持预备，可以再次确认', () => {
    const aim = new AimPreparation();
    aim.begin(BALL);
    const rejected = aim.confirm(() => ({ ok: false, reason: '墙上不能放置' }));
    expect(rejected).toEqual({ kind: 'rejected', lock: BALL, reason: '墙上不能放置' });
    expect(aim.active).toBe(true);
    expect(aim.lock).toEqual(BALL);
    expect(aim.confirm(() => ({ ok: true })).kind).toBe('executed');
  });

  it('预备中再「进入」不会偷换锁定道具：切快捷格后确认的仍是原道具', () => {
    const aim = new AimPreparation();
    aim.begin(BALL);
    // 玩家在预备中按 1 选了火瓶：场景不会改写锁，begin 也拒绝覆盖。
    expect(aim.begin({ itemId: 'fire_bottle', slotIndex: 0, mode: 'throw' })).toBe(false);
    const result = aim.confirm((lock) =>
      lock.itemId === 'bowling_ball' ? { ok: true } : { ok: false, reason: `锁被偷换成 ${lock.itemId}` },
    );
    expect(result.kind === 'executed' && result.lock.itemId).toBe('bowling_ball');
  });

  it('取消返回被取消的锁并回到空闲；空闲时确认不调用复查', () => {
    const aim = new AimPreparation();
    expect(aim.cancel('esc')).toBeNull();
    aim.begin(BALL);
    expect(aim.cancel('inventory')).toEqual(BALL);
    expect(aim.active).toBe(false);
    let called = false;
    expect(aim.confirm(() => {
      called = true;
      return { ok: true };
    })).toEqual({ kind: 'idle' });
    expect(called).toBe(false);
  });

  it('锁是副本：外部修改原对象不影响已锁定道具', () => {
    const aim = new AimPreparation();
    const source = { itemId: 'bomb', slotIndex: 2, mode: 'place' as const };
    aim.begin(source);
    (source as { itemId: string }).itemId = 'magnet';
    expect(aim.lock?.itemId).toBe('bomb');
  });
});

describe('I17 能否进入预备', () => {
  it('用法映射到预备模式；只在背包使用的物品与未知用法不进入', () => {
    expect(aimModeOf({ useMode: 'throw', tags: [] })).toBe('throw');
    expect(aimModeOf({ useMode: 'place', tags: [] })).toBe('place');
    expect(aimModeOf({ useMode: 'tether', tags: [] })).toBe('tether');
    expect(aimModeOf({ useMode: 'attract', tags: [] })).toBe('attract');
    expect(aimModeOf({ useMode: 'consume', tags: [] })).toBe('consume');
    expect(aimModeOf({ useMode: 'consume', tags: ['backpack_only'] })).toBeNull();
    expect(aimModeOf({ useMode: 'none', tags: [] })).toBeNull();
    expect(aimModeOf(null)).toBeNull();
  });

  it('空格、库存为 0、背包专用物品都给出原因且不进入预备', () => {
    const info = { useMode: 'throw', tags: [] };
    expect(aimEntryRejection(null, 0, null)).toBe('当前快捷格没有道具');
    expect(aimEntryRejection('fire_bottle', 0, info)).toBe('库存不足');
    expect(aimEntryRejection('healing_tonic', 1, { useMode: 'consume', tags: ['backpack_only'] })).toBe('该物品只能在背包中使用');
    expect(aimEntryRejection('fire_bottle', 3, info)).toBeNull();
  });

  it('普通道具全清单都能右键预备；回血药剂不走右键（设计 1.1 §13#1）', () => {
    for (const id of NORMAL_ITEM_IDS) {
      const definition = ITEM_CATALOG.get(id);
      expect(definition, id).toBeDefined();
      if (!definition) continue;
      expect(aimModeOf({ useMode: definition.use.mode, tags: definition.tags }), id).not.toBeNull();
    }
    const tonic = ITEM_CATALOG.get('healing_tonic');
    expect(tonic).toBeDefined();
    if (tonic) expect(aimModeOf({ useMode: tonic.use.mode, tags: tonic.tags })).toBeNull();
  });
});

describe('投掷指示线跟随鼠标', () => {
  it('鼠标在最大预览距离内时，终点距离等于出手点到鼠标距离', () => {
    expect(clampedAimDistance({ x: 10, y: 20 }, { x: 40, y: 60 }, 160)).toBeCloseTo(50, 5);
  });

  it('鼠标超过最大预览距离时，终点保持原有上限', () => {
    expect(clampedAimDistance({ x: 0, y: 0 }, { x: 300, y: 400 }, 160)).toBe(160);
  });

  it('鼠标与出手点重合时距离为 0', () => {
    expect(clampedAimDistance({ x: 12, y: 34 }, { x: 12, y: 34 }, 160)).toBe(0);
  });
});

describe('投掷落点初速', () => {
  it('近距离投掷降低初速，避免滚过鼠标落点', () => {
    expect(throwSpeedForDistance(40, 2, 200, 6)).toBe(86);
  });

  it('远距离仍受道具原初速上限约束', () => {
    expect(throwSpeedForDistance(300, 2, 200, 6)).toBe(200);
  });

  it('零距离不产生速度', () => {
    expect(throwSpeedForDistance(0, 2, 200, 6)).toBe(0);
  });
});

describe('M0（修 I52）throwBlockDistance：出手点与目标重叠', () => {
  const aimUp = { x: 0, y: -1 };

  it('候选点在出手点正前方、不重叠：按原有射线公式截断', () => {
    // 候选点在正前方 20px，命中半径 12：entry = 20 - 12 = 8。
    expect(throwBlockDistance(0, -20, aimUp, 12, 160)).toBeCloseTo(8, 5);
  });

  it('候选点与出手点重叠（距离 ≤ 命中半径）：无论 along 正负都立即判定为 0', () => {
    // 侧后方 5px（沿瞄准方向的投影为负），但整体距离 5 < 命中半径 12 → 重叠，必须立即碰撞。
    expect(throwBlockDistance(5, 2, aimUp, 12, 160)).toBe(0);
    // 刚好位于出手点（教学复现场景：训练靶与出手点几乎同一位置）。
    expect(throwBlockDistance(0, 0, aimUp, 12, 160)).toBe(0);
  });

  it('候选点在出手点正后方、不重叠：不构成阻挡，原样返回 currentBest', () => {
    expect(throwBlockDistance(0, 20, aimUp, 12, 160)).toBe(160);
  });

  it('候选点侧向偏移超过命中半径：不构成阻挡', () => {
    expect(throwBlockDistance(30, -20, aimUp, 12, 160)).toBe(160);
  });

  it('不会让已经更近的阻挡变远：entry ≥ currentBest 时保留 currentBest', () => {
    expect(throwBlockDistance(0, -50, aimUp, 12, 10)).toBe(10);
  });
});
