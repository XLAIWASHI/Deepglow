import itemsRaw from '../../data/gameplay/items.json';
import playerRaw from '../../data/gameplay/player.json';
import weaponsRaw from '../../data/gameplay/weapons.json';
import { mergeItemDefinitions } from '../../config/supplementaryItems';
import type {
  ItemDefinition,
  ItemFile,
  PlayerDefinition,
  PlayerFile,
  WeaponDefinition,
  WeaponFile,
} from '../../types/gameplay';
import { INITIAL_LOADOUT } from '../progression/economyConfig';
import { InventoryState, type OwnedItem } from './InventoryState';

const playerFile = playerRaw as PlayerFile;
const itemFile = itemsRaw as ItemFile;
const weaponFile = weaponsRaw as WeaponFile;

function firstEntry<T>(entries: readonly T[], label: string): T {
  const entry = entries[0];
  if (!entry) throw new Error(`${label} 至少需要一条定义`);
  return entry;
}

export const PLAYER_DEFINITION: PlayerDefinition = firstEntry(playerFile.entries, 'player');
/**
 * 运行时道具目录 = gameplay/items.json ＋ 源码补充定义（I31 过渡方案，见 src/config/supplementaryItems.ts）。
 * data:build 迁移后 JSON 会自带补充条目，此处以 JSON 为准、不重复。
 */
export const ITEM_CATALOG: ReadonlyMap<string, ItemDefinition> = new Map(
  mergeItemDefinitions(itemFile.entries).map((entry) => [entry.id, entry]),
);
export const WEAPON_CATALOG: ReadonlyMap<string, WeaponDefinition> = new Map(
  weaponFile.entries.map((entry) => [entry.id, entry]),
);

/** 初始道具 ID，顺序即开局快捷格填充顺序；数量见 INITIAL_LOADOUT（economyConfig，工程值）。 */
export const INITIAL_ITEM_IDS: readonly string[] = INITIAL_LOADOUT.items.map((item) => item.itemId);
export const INITIAL_WEAPON_IDS: readonly string[] = INITIAL_LOADOUT.weapons;

/** 能否进快捷格：带 `backpack_only` 标签的物品（回血药剂）只在背包中使用（设计 1.1 §13#1）。 */
export function isQuickSlotItem(itemId: string): boolean {
  const definition = ITEM_CATALOG.get(itemId);
  return definition !== undefined && !definition.tags.includes('backpack_only');
}

/** 正式新局（含重开）的初始库存：设计 §3.1 合并后的物品＋两把武器，并按固定顺序填入空快捷格（I35）。 */
export function createDefaultInventory(): InventoryState {
  for (const itemId of INITIAL_ITEM_IDS) {
    if (!ITEM_CATALOG.has(itemId)) throw new Error(`初始道具不存在：${itemId}`);
  }
  for (const weaponId of INITIAL_WEAPON_IDS) {
    if (!WEAPON_CATALOG.has(weaponId)) throw new Error(`初始武器不存在：${weaponId}`);
  }

  const ownedItems: OwnedItem[] = INITIAL_LOADOUT.items.map((item) => ({
    itemId: item.itemId,
    quantity: item.quantity,
  }));

  const inventory = new InventoryState({
    slotCount: PLAYER_DEFINITION.inventory.slot_count,
    weaponSlotCount: PLAYER_DEFINITION.inventory.weapon_slot_count,
    ownedItems,
    ownedWeapons: INITIAL_WEAPON_IDS,
    activeWeapon: INITIAL_LOADOUT.activeWeapon,
    isSlottable: isQuickSlotItem,
  });
  for (const itemId of INITIAL_ITEM_IDS) inventory.autoSlot(itemId);
  return inventory;
}
