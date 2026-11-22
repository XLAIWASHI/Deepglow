import { createDefaultInventory } from './inventory/defaultInventory';
import type { InventoryState } from './inventory/InventoryState';

/**
 * 单局运行时状态的最小骨架。
 *
 * 时间轴：页面切到后台后 requestAnimationFrame 会被节流，回到前台时
 * 浏览器可能一次性交付一个巨大的 delta，直接喂给结算就会等价于"后台也在掉血"。
 * 因此 delta 一律先钳到 MAX_DELTA_MS，隐藏期间不再累计。
 */
export const MAX_DELTA_MS = 100;

export class RunState {
  readonly inventory: InventoryState;

  private accumulatedMs = 0;
  private hidden = false;

  constructor(inventory: InventoryState = createDefaultInventory()) {
    this.inventory = inventory;
  }

  get elapsedMs(): number {
    return this.accumulatedMs;
  }

  get isHidden(): boolean {
    return this.hidden;
  }

  /** 返回本帧实际允许推进的毫秒数；隐藏期间返回 0。 */
  advance(rawDeltaMs: number): number {
    if (this.hidden) return 0;
    const clamped = Math.max(0, Math.min(rawDeltaMs, MAX_DELTA_MS));
    this.accumulatedMs += clamped;
    return clamped;
  }

  markHidden(): void {
    this.hidden = true;
  }

  /** 隐藏期间的整段时间都不计入，回到前台只从下一帧开始累计。 */
  markVisible(): void {
    this.hidden = false;
  }

  reset(): void {
    this.accumulatedMs = 0;
    this.hidden = false;
  }
}
