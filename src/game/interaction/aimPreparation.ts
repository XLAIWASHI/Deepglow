/**
 * I17：两段式右键预备（正式设计 1.1 §4）。纯逻辑，不依赖 Phaser。
 *
 * - 第一次右键：锁定当前快捷格道具，进入瞄准/落点预备（场景据此把世界统一调到 35%）。
 * - 第二次右键：对**锁定的那件道具**复查库存/目标/位置/碰撞；有效才执行并结束预备，
 *   无效则给出原因、不扣数、保持预备。
 * - Esc 先取消预备；打开背包/暂停、死亡、重开、退出都取消；取消不扣数。
 * - 预备中切换快捷格不偷换已锁定道具：必须取消后重新选定。
 * - 不依赖按住时长与 mouseup（废弃旧「按住 220ms 才慢动作、1.2s 自动结束」方案，I37 随之不再影响右键）。
 */

/** UIScene 按 Esc 时请求 GameScene 取消预备的 game 级事件（Esc 先取消预备，不打开暂停）。 */
export const AIM_CANCEL_EVENT = 'aim:cancel';

export type AimMode = 'throw' | 'attract' | 'place' | 'tether' | 'consume';

export type AimCancelReason = 'esc' | 'inventory' | 'pause' | 'death' | 'restart' | 'exit' | 'shutdown';

export interface AimLock {
  readonly itemId: string;
  readonly slotIndex: number;
  readonly mode: AimMode;
}

export type AimCheck = { readonly ok: true } | { readonly ok: false; readonly reason: string };

export type AimConfirmResult =
  | { readonly kind: 'executed'; readonly lock: AimLock }
  | { readonly kind: 'rejected'; readonly lock: AimLock; readonly reason: string }
  | { readonly kind: 'idle' };

export interface AimItemInfo {
  readonly useMode: string;
  readonly tags: readonly string[];
}

/** 道具的右键用法 → 预备模式；只在背包中使用的物品（回血药剂，§13#1）与未知用法返回 null。 */
export function aimModeOf(item: AimItemInfo | null | undefined): AimMode | null {
  if (!item) return null;
  if (item.tags.includes('backpack_only')) return null;
  switch (item.useMode) {
    case 'throw':
    case 'attract':
    case 'place':
    case 'tether':
    case 'consume':
      return item.useMode;
    default:
      return null;
  }
}

/** 进入预备前的拒绝原因（不进入预备、不扣数）。 */
export function aimEntryRejection(
  itemId: string | null,
  quantity: number,
  item: AimItemInfo | null | undefined,
): string | null {
  if (!itemId) return '当前快捷格没有道具';
  if (!item) return '未知道具';
  if (item.tags.includes('backpack_only')) return '该物品只能在背包中使用';
  if (aimModeOf(item) === null) return '该道具不能右键使用';
  if (quantity <= 0) return '库存不足';
  return null;
}

export class AimPreparation {
  private current: AimLock | null = null;

  get active(): boolean {
    return this.current !== null;
  }

  get lock(): AimLock | null {
    return this.current;
  }

  /** 第一次右键：空闲时锁定道具。已在预备中返回 false（第二次右键应走 confirm）。 */
  begin(lock: AimLock): boolean {
    if (this.current) return false;
    this.current = { ...lock };
    return true;
  }

  /**
   * 第二次右键：用调用方给出的复查结果决定执行或保持预备。
   * `check` 只会拿到锁定的道具；调用方在 ok 时负责真正执行与扣数。
   */
  confirm(check: (lock: AimLock) => AimCheck): AimConfirmResult {
    const lock = this.current;
    if (!lock) return { kind: 'idle' };
    const result = check(lock);
    if (!result.ok) return { kind: 'rejected', lock, reason: result.reason };
    this.current = null;
    return { kind: 'executed', lock };
  }

  /** 取消预备（不扣数）；返回被取消的锁定，未在预备中返回 null。 */
  cancel(_reason: AimCancelReason): AimLock | null {
    const lock = this.current;
    this.current = null;
    return lock;
  }
}
