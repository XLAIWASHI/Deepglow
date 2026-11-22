import itemsRaw from '../../data/gameplay/items.json';
import playerRaw from '../../data/gameplay/player.json';
import weaponsRaw from '../../data/gameplay/weapons.json';
import type {
  ItemDefinition,
  ItemFile,
  PlayerDefinition,
  PlayerFile,
  WeaponDefinition,
  WeaponFile,
} from '../../types/gameplay';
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
export const ITEM_CATALOG: ReadonlyMap<string, ItemDefinition> = new Map(
  itemFile.entries.map((entry) => [entry.id, entry]),
);
export const WEAPON_CATALOG: ReadonlyMap<string, WeaponDefinition> = new Map(
  weaponFile.entries.map((entry) => [entry.id, entry]),
);

/** 设计已确认初始保留；数量 1 与武器归属均为工程占位（D17 / P02 / P08）。 */
export const INITIAL_ITEM_IDS = ['fire_bottle', 'bowling_ball'] as const;
export const INITIAL_WEAPON_IDS = ['pistol', 'knife'] as const;
const INITIAL_WEAPON_ID = 'pistol';

export function createDefaultInventory(): InventoryState {
  for (const itemId of INITIAL_ITEM_IDS) {
    if (!ITEM_CATALOG.has(itemId)) throw new Error(`初始道具不存在：${itemId}`);
  }
  for (const weaponId of INITIAL_WEAPON_IDS) {
    if (!WEAPON_CATALOG.has(weaponId)) throw new Error(`初始武器不存在：${weaponId}`);
  }

  const ownedItems: OwnedItem[] = INITIAL_ITEM_IDS.map((itemId) => ({
    itemId,
    quantity: 1,
  }));

  return new InventoryState({
    slotCount: PLAYER_DEFINITION.inventory.slot_count,
    weaponSlotCount: PLAYER_DEFINITION.inventory.weapon_slot_count,
    ownedItems,
    ownedWeapons: INITIAL_WEAPON_IDS,
    activeWeapon: INITIAL_WEAPON_ID,
  });
}
