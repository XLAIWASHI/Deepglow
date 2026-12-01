import { describe, expect, it } from 'vitest';
import {
  createDefaultInventory,
  INITIAL_ITEM_IDS,
  INITIAL_WEAPON_IDS,
} from '../src/game/inventory/defaultInventory';
import { InventoryState } from '../src/game/inventory/InventoryState';
import { RunState } from '../src/game/RunState';

function customInventory(overrides: Partial<ConstructorParameters<typeof InventoryState>[0]> = {}) {
  return new InventoryState({
    slotCount: 2,
    weaponSlotCount: 2,
    ownedItems: [
      { itemId: 'fire_bottle', quantity: 1 },
      { itemId: 'bowling_ball', quantity: 1 },
    ],
    ownedWeapons: ['pistol', 'knife'],
    activeWeapon: 'pistol',
    ...overrides,
  });
}

describe('默认库存', () => {
  it('六快捷格、2 武器槽；I35：初始道具按固定顺序填入空快捷格，同种只占一格', () => {
    const inventory = createDefaultInventory();
    expect(inventory.slotCount).toBe(6);
    expect(inventory.weaponSlotCount).toBe(2);
    expect(inventory.slots).toHaveLength(6);
    expect(inventory.slots).toEqual(['fire_bottle', 'ice_bottle', 'bomb', 'bowling_ball', null, null]);
    expect(new Set(inventory.slots.filter((slot) => slot !== null)).size).toBe(4);
    expect(inventory.selectedSlotIndex).toBe(0);
  });

  it('I13：初始库存 = 原默认（火瓶×1、球×1）＋原补给箱（火瓶×2、冰瓶×2、炸弹×2），不重复发放', () => {
    const inventory = createDefaultInventory();
    expect(INITIAL_ITEM_IDS).toEqual(['fire_bottle', 'ice_bottle', 'bomb', 'bowling_ball']);
    expect(inventory.ownedItems).toEqual([
      { itemId: 'fire_bottle', quantity: 3 },
      { itemId: 'ice_bottle', quantity: 2 },
      { itemId: 'bomb', quantity: 2 },
      { itemId: 'bowling_ball', quantity: 1 },
    ]);
    expect(inventory.quantityOf('healing_tonic')).toBe(0);
    // 每次新建都是独立实例，数量不会因多次创建累加。
    expect(createDefaultInventory().quantityOf('fire_bottle')).toBe(3);
  });

  it('初始持有手枪与刀，当前为手枪', () => {
    const inventory = createDefaultInventory();
    expect(INITIAL_WEAPON_IDS).toEqual(['pistol', 'knife']);
    expect(inventory.ownedWeapons).toEqual(['pistol', 'knife']);
    expect(inventory.currentWeapon).toBe('pistol');
  });

  it('RunState 持有唯一库存实例', () => {
    const run = new RunState();
    expect(run.inventory).toBeInstanceOf(InventoryState);
    expect(run.inventory.slotCount).toBe(6);
  });
});

describe('快捷格分配', () => {
  it('空槽可分配，并更新当前槽读取', () => {
    const inventory = customInventory();
    expect(inventory.assignItemToSlot('fire_bottle', 1)).toEqual({ ok: true, slotIndex: 1 });
    expect(inventory.slots).toEqual([null, 'fire_bottle']);
    expect(inventory.slotIndexOf('fire_bottle')).toBe(1);
  });

  it('同一道具只占一个槽', () => {
    const inventory = customInventory();
    inventory.assignItemToSlot('fire_bottle', 0);
    expect(inventory.assignItemToSlot('fire_bottle', 1)).toEqual({
      ok: false,
      reason: 'item_already_slotted',
    });
    expect(inventory.slots).toEqual(['fire_bottle', null]);
  });

  it('自动分配不替换已占用槽，原槽与持有数量不变', () => {
    const inventory = customInventory();
    inventory.assignItemToSlot('fire_bottle', 0);
    expect(inventory.assignItemToSlot('bowling_ball', 0)).toEqual({
      ok: false,
      reason: 'slot_occupied',
    });
    expect(inventory.slots).toEqual(['fire_bottle', null]);
    expect(inventory.slotIndexOf('bowling_ball')).toBe(-1);
    expect(inventory.quantityOf('bowling_ball')).toBe(1);
  });

  it('槽号非法或道具未拥有时拒绝且不改状态', () => {
    const inventory = customInventory();
    expect(inventory.assignItemToSlot('fire_bottle', -1)).toEqual({
      ok: false,
      reason: 'invalid_slot',
    });
    expect(inventory.assignItemToSlot('fire_bottle', 2)).toEqual({
      ok: false,
      reason: 'invalid_slot',
    });
    expect(inventory.assignItemToSlot('ice_bottle', 0)).toEqual({
      ok: false,
      reason: 'item_not_owned',
    });
    expect(inventory.slots).toEqual([null, null]);
  });
});

describe('autoSlot：获得道具只填空快捷格（设计 1.1 §3.2）', () => {
  it('已在快捷格返回原槽；否则放第一个空槽；满格时留在背包且不替换', () => {
    const inventory = customInventory();
    expect(inventory.autoSlot('fire_bottle')).toBe(0);
    expect(inventory.autoSlot('fire_bottle')).toBe(0);
    expect(inventory.autoSlot('bowling_ball')).toBe(1);
    inventory.grantItem('ice_bottle', 2);
    expect(inventory.autoSlot('ice_bottle')).toBe(-1);
    expect(inventory.slots).toEqual(['fire_bottle', 'bowling_ball']);
    expect(inventory.quantityOf('ice_bottle')).toBe(2);
  });

  it('未拥有或不可进快捷格的物品不会被自动/手动放入', () => {
    const inventory = customInventory({ isSlottable: (itemId) => itemId !== 'healing_tonic' });
    expect(inventory.autoSlot('ice_bottle')).toBe(-1);
    inventory.grantItem('healing_tonic', 1);
    expect(inventory.autoSlot('healing_tonic')).toBe(-1);
    expect(inventory.assignItemToSlot('healing_tonic', 0)).toEqual({ ok: false, reason: 'item_not_slottable' });
    inventory.assignItemToSlot('fire_bottle', 0);
    expect(inventory.replaceItemInSlot('healing_tonic', 0)).toEqual({ ok: false, reason: 'item_not_slottable' });
    expect(inventory.slots).toEqual(['fire_bottle', null]);
  });

  it('默认库存里回血药剂不可进快捷格', () => {
    const inventory = createDefaultInventory();
    inventory.grantItem('healing_tonic', 1);
    expect(inventory.isSlottable('healing_tonic')).toBe(false);
    expect(inventory.autoSlot('healing_tonic')).toBe(-1);
    expect(inventory.isSlottable('magnet')).toBe(true);
  });
});

describe('快捷格手动替换', () => {
  it('已占用槽可显式替换，旧道具仍拥有并回到列表', () => {
    const inventory = customInventory();
    inventory.assignItemToSlot('fire_bottle', 0);
    expect(inventory.replaceItemInSlot('bowling_ball', 0)).toEqual({
      ok: true,
      slotIndex: 0,
      replacedItemId: 'fire_bottle',
    });
    expect(inventory.slots).toEqual(['bowling_ball', null]);
    expect(inventory.slotIndexOf('fire_bottle')).toBe(-1);
    expect(inventory.slotIndexOf('bowling_ball')).toBe(0);
    expect(inventory.quantityOf('fire_bottle')).toBe(1);
    expect(inventory.ownedItems).toEqual([
      { itemId: 'fire_bottle', quantity: 1 },
      { itemId: 'bowling_ball', quantity: 1 },
    ]);
  });

  it('空槽手动换入等同放入', () => {
    const inventory = customInventory();
    expect(inventory.replaceItemInSlot('fire_bottle', 1)).toEqual({
      ok: true,
      slotIndex: 1,
      replacedItemId: null,
    });
    expect(inventory.slots).toEqual([null, 'fire_bottle']);
  });

  it('同一道具仍只能占一个槽', () => {
    const inventory = customInventory();
    inventory.assignItemToSlot('fire_bottle', 1);
    expect(inventory.replaceItemInSlot('fire_bottle', 0)).toEqual({
      ok: false,
      reason: 'item_already_slotted',
    });
    expect(inventory.slots).toEqual([null, 'fire_bottle']);
  });

  it('手动替换仍拒绝未拥有或非法槽号且不改状态', () => {
    const inventory = customInventory();
    inventory.assignItemToSlot('fire_bottle', 0);
    expect(inventory.replaceItemInSlot('ice_bottle', 0)).toEqual({
      ok: false,
      reason: 'item_not_owned',
    });
    expect(inventory.replaceItemInSlot('bowling_ball', -1)).toEqual({
      ok: false,
      reason: 'invalid_slot',
    });
    expect(inventory.replaceItemInSlot('bowling_ball', 2)).toEqual({
      ok: false,
      reason: 'invalid_slot',
    });
    expect(inventory.slots).toEqual(['fire_bottle', null]);
  });
});

describe('快捷格选择', () => {
  it('选择当前快捷格，非法槽号被拒绝', () => {
    const inventory = customInventory();
    expect(inventory.selectSlot(1)).toBe(true);
    expect(inventory.selectedSlotIndex).toBe(1);
    expect(inventory.selectSlot(2)).toBe(false);
    expect(inventory.selectSlot(-1)).toBe(false);
    expect(inventory.selectedSlotIndex).toBe(1);
  });
});

describe('快捷格滚轮循环', () => {
  it('向前 1→6→1，向后可反向循环', () => {
    const inventory = customInventory({ slotCount: 6 });
    for (let slot = 1; slot < 6; slot += 1) {
      expect(inventory.cycleSlot(1)).toBe(slot);
    }
    expect(inventory.cycleSlot(1)).toBe(0);
    expect(inventory.cycleSlot(-1)).toBe(5);
  });
});

describe('武器切换', () => {
  it('Q 在手枪与刀之间轮换', () => {
    const inventory = customInventory();
    expect(inventory.toggleWeapon()).toBe('knife');
    expect(inventory.currentWeapon).toBe('knife');
    expect(inventory.toggleWeapon()).toBe('pistol');
    expect(inventory.currentWeapon).toBe('pistol');
  });

  it('只持有一把武器时切换保持不变', () => {
    const inventory = customInventory({ ownedWeapons: ['pistol'] });
    expect(inventory.toggleWeapon()).toBe('pistol');
    expect(inventory.currentWeapon).toBe('pistol');
  });

  it('当前武器必须已持有，武器数不得超过槽位', () => {
    expect(() => customInventory({ activeWeapon: 'knife', ownedWeapons: ['pistol'] })).toThrow(
      '当前武器未持有',
    );
    expect(() =>
      customInventory({ ownedWeapons: ['pistol', 'knife'], weaponSlotCount: 1 }),
    ).toThrow('超过 weaponSlotCount');
  });
});

describe('消耗与发放', () => {
  it('consumeOne 扣减数量，归零时移除并清空快捷格', () => {
    const inventory = customInventory({
      ownedItems: [
        { itemId: 'fire_bottle', quantity: 2 },
        { itemId: 'bowling_ball', quantity: 1 },
      ],
    });
    inventory.assignItemToSlot('fire_bottle', 0);
    expect(inventory.consumeOne('fire_bottle')).toBe(true);
    expect(inventory.quantityOf('fire_bottle')).toBe(1);
    expect(inventory.slots[0]).toBe('fire_bottle');
    expect(inventory.consumeOne('fire_bottle')).toBe(true);
    expect(inventory.quantityOf('fire_bottle')).toBe(0);
    expect(inventory.ownedItems.map((item) => item.itemId)).toEqual(['bowling_ball']);
    expect(inventory.slots[0]).toBeNull();
    expect(inventory.consumeOne('fire_bottle')).toBe(false);
  });

  it('grantItem 累加数量并拒绝非正整数', () => {
    const inventory = customInventory();
    expect(inventory.grantItem('ice_bottle', 3)).toBe(3);
    expect(inventory.grantItem('ice_bottle', 2)).toBe(5);
    expect(inventory.quantityOf('ice_bottle')).toBe(5);
    expect(() => inventory.grantItem('ice_bottle', 0)).toThrow('必须是正整数');
  });

  it('revision 随库存命令变化，非法操作不增加', () => {
    const inventory = customInventory();
    const start = inventory.revision;
    inventory.consumeOne('fire_bottle');
    expect(inventory.revision).toBeGreaterThan(start);
    const afterConsume = inventory.revision;
    inventory.consumeOne('fire_bottle');
    expect(inventory.revision).toBe(afterConsume);
    inventory.grantItem('ice_bottle', 1);
    expect(inventory.revision).toBeGreaterThan(afterConsume);
    const afterGrant = inventory.revision;
    inventory.assignItemToSlot('missing', 0);
    expect(inventory.revision).toBe(afterGrant);
  });
});

describe('数量与初始化防御', () => {
  it('保留并读取已拥有道具数量', () => {
    const inventory = customInventory({
      ownedItems: [{ itemId: 'fire_bottle', quantity: 3 }],
    });
    expect(inventory.quantityOf('fire_bottle')).toBe(3);
    expect(inventory.ownedItems).toEqual([{ itemId: 'fire_bottle', quantity: 3 }]);
    expect(inventory.quantityOf('bowling_ball')).toBe(0);
  });

  it('数量必须为正整数，重复道具与重复武器被拒绝', () => {
    expect(() =>
      customInventory({ ownedItems: [{ itemId: 'fire_bottle', quantity: 0 }] }),
    ).toThrow('必须是正整数');
    expect(() =>
      customInventory({
        ownedItems: [
          { itemId: 'fire_bottle', quantity: 1 },
          { itemId: 'fire_bottle', quantity: 2 },
        ],
      }),
    ).toThrow('道具重复拥有');
    expect(() => customInventory({ ownedWeapons: ['pistol', 'pistol'] })).toThrow(
      '武器重复拥有',
    );
  });
});
