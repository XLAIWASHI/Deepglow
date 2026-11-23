export interface OwnedItem {
  itemId: string;
  quantity: number;
}

export interface InventoryInit {
  slotCount: number;
  weaponSlotCount: number;
  ownedItems: readonly OwnedItem[];
  ownedWeapons: readonly string[];
  activeWeapon: string;
  selectedSlotIndex?: number;
}

export type AssignItemFailure =
  | 'invalid_slot'
  | 'item_not_owned'
  | 'item_already_slotted'
  | 'slot_occupied';

export type AssignItemResult =
  | { ok: true; slotIndex: number }
  | { ok: false; reason: AssignItemFailure };

export type ReplaceItemFailure = 'invalid_slot' | 'item_not_owned' | 'item_already_slotted';

export type ReplaceItemResult =
  | { ok: true; slotIndex: number; replacedItemId: string | null }
  | { ok: false; reason: ReplaceItemFailure };

function positiveInt(value: number, label: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${label} 必须是正整数，实际为 ${value}`);
  }
  return value;
}

function validSlotIndex(index: number, slotCount: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < slotCount;
}

/** 纯逻辑库存：快捷格、持有数量与当前武器；不依赖 Phaser。 */
export class InventoryState {
  readonly slotCount: number;
  readonly weaponSlotCount: number;

  private readonly itemQuantities: Map<string, number>;
  private readonly quickSlots: Array<string | null>;
  private selectedSlot: number;
  private readonly ownedWeaponIds: readonly string[];
  private activeWeaponId: string;
  private revisionValue = 0;

  constructor(init: InventoryInit) {
    this.slotCount = positiveInt(init.slotCount, 'slotCount');
    this.weaponSlotCount = positiveInt(init.weaponSlotCount, 'weaponSlotCount');

    this.itemQuantities = new Map();
    for (const owned of init.ownedItems) {
      if (this.itemQuantities.has(owned.itemId)) {
        throw new Error(`道具重复拥有：${owned.itemId}`);
      }
      this.itemQuantities.set(
        owned.itemId,
        positiveInt(owned.quantity, `${owned.itemId}.quantity`),
      );
    }

    if (init.ownedWeapons.length === 0) {
      throw new Error('至少需要持有一把武器');
    }
    if (init.ownedWeapons.length > this.weaponSlotCount) {
      throw new Error(
        `武器持有数 ${init.ownedWeapons.length} 超过 weaponSlotCount=${this.weaponSlotCount}`,
      );
    }
    if (new Set(init.ownedWeapons).size !== init.ownedWeapons.length) {
      throw new Error('武器重复拥有');
    }
    if (!init.ownedWeapons.includes(init.activeWeapon)) {
      throw new Error(`当前武器未持有：${init.activeWeapon}`);
    }
    this.ownedWeaponIds = [...init.ownedWeapons];
    this.activeWeaponId = init.activeWeapon;

    this.quickSlots = Array.from({ length: this.slotCount }, () => null);
    const selectedSlot = init.selectedSlotIndex ?? 0;
    if (!validSlotIndex(selectedSlot, this.slotCount)) {
      throw new Error(`selectedSlotIndex 超出范围：${selectedSlot}`);
    }
    this.selectedSlot = selectedSlot;
  }

  get slots(): readonly (string | null)[] {
    return [...this.quickSlots];
  }

  get ownedItems(): readonly OwnedItem[] {
    return [...this.itemQuantities].map(([itemId, quantity]) => ({ itemId, quantity }));
  }

  get ownedWeapons(): readonly string[] {
    return [...this.ownedWeaponIds];
  }

  get currentWeapon(): string {
    return this.activeWeaponId;
  }

  get selectedSlotIndex(): number {
    return this.selectedSlot;
  }

  /** 每次可用性变化自增；UI 用它发现场景侧消耗/发放。 */
  get revision(): number {
    return this.revisionValue;
  }

  quantityOf(itemId: string): number {
    return this.itemQuantities.get(itemId) ?? 0;
  }

  slotIndexOf(itemId: string): number {
    return this.quickSlots.indexOf(itemId);
  }

  selectSlot(slotIndex: number): boolean {
    if (!validSlotIndex(slotIndex, this.slotCount)) return false;
    if (this.selectedSlot !== slotIndex) {
      this.selectedSlot = slotIndex;
      this.revisionValue += 1;
    }
    return true;
  }

  cycleSlot(direction: 1 | -1): number {
    this.selectedSlot = (this.selectedSlot + direction + this.slotCount) % this.slotCount;
    this.revisionValue += 1;
    return this.selectedSlot;
  }

  /** 消耗一个；归零时移除道具并清空所有指向它的快捷格。 */
  consumeOne(itemId: string): boolean {
    const quantity = this.itemQuantities.get(itemId);
    if (quantity === undefined) return false;
    if (quantity <= 1) {
      this.itemQuantities.delete(itemId);
      for (let index = 0; index < this.quickSlots.length; index += 1) {
        if (this.quickSlots[index] === itemId) this.quickSlots[index] = null;
      }
    } else {
      this.itemQuantities.set(itemId, quantity - 1);
    }
    this.revisionValue += 1;
    return true;
  }

  /** 调试补给/未来拾取入口；返回发放后的持有数量。 */
  grantItem(itemId: string, count: number): number {
    positiveInt(count, 'grantItem.count');
    const next = (this.itemQuantities.get(itemId) ?? 0) + count;
    this.itemQuantities.set(itemId, next);
    this.revisionValue += 1;
    return next;
  }

  /** 只放入空槽；不替换、不移动已在其它槽的同名道具。 */
  assignItemToSlot(itemId: string, slotIndex: number): AssignItemResult {
    if (!validSlotIndex(slotIndex, this.slotCount)) {
      return { ok: false, reason: 'invalid_slot' };
    }
    if (!this.itemQuantities.has(itemId)) {
      return { ok: false, reason: 'item_not_owned' };
    }
    if (this.quickSlots[slotIndex] !== null) {
      return { ok: false, reason: 'slot_occupied' };
    }
    if (this.quickSlots.includes(itemId)) {
      return { ok: false, reason: 'item_already_slotted' };
    }
    this.quickSlots[slotIndex] = itemId;
    this.revisionValue += 1;
    return { ok: true, slotIndex };
  }

  /** 显式手动换入：空槽放入，占用槽替换并返回旧道具（仍拥有）；不用于自动拾取。 */
  replaceItemInSlot(itemId: string, slotIndex: number): ReplaceItemResult {
    if (!validSlotIndex(slotIndex, this.slotCount)) {
      return { ok: false, reason: 'invalid_slot' };
    }
    if (!this.itemQuantities.has(itemId)) {
      return { ok: false, reason: 'item_not_owned' };
    }
    if (this.quickSlots.includes(itemId)) {
      return { ok: false, reason: 'item_already_slotted' };
    }
    const replacedItemId = this.quickSlots[slotIndex] ?? null;
    this.quickSlots[slotIndex] = itemId;
    this.revisionValue += 1;
    return { ok: true, slotIndex, replacedItemId };
  }

  toggleWeapon(): string {
    if (this.ownedWeaponIds.length < 2) return this.activeWeaponId;
    const current = this.ownedWeaponIds.indexOf(this.activeWeaponId);
    const next = this.ownedWeaponIds[(current + 1) % this.ownedWeaponIds.length];
    if (next === undefined) throw new Error('武器轮换失败');
    this.activeWeaponId = next;
    this.revisionValue += 1;
    return this.activeWeaponId;
  }
}
