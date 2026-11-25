import { PlayerHealth } from '../systems/combat/health';
import { mixSeeds } from '../systems/map/seededRandom';
import {
  createDefaultInventory,
  PLAYER_DEFINITION,
} from './inventory/defaultInventory';
import type { InventoryState } from './inventory/InventoryState';
import { DemoFlow } from './flow/DemoFlow';
import { RunProgress } from './progression/RunProgress';
import { SimulationClock } from '../systems/time/SimulationClock';

/**
 * 单局运行时状态的最小骨架。
 *
 * 时间轴：页面切到后台后 requestAnimationFrame 会被节流，回到前台时
 * 浏览器可能一次性交付一个巨大的 delta，直接喂给结算就会等价于"后台也在掉血"。
 * 因此 delta 一律先钳到 MAX_DELTA_MS，隐藏期间不再累计。
 */
export const MAX_DELTA_MS = 100;

export class RunState {
  private inventoryState: InventoryState;
  private playerHealth: PlayerHealth;
  private accumulatedMs = 0;
  private hidden = false;
  private mapSeed: number | null = null;
  private runIndex = 0;
  readonly flow = new DemoFlow();
  readonly progress = new RunProgress();
  readonly simulation = new SimulationClock();

  constructor(
    inventory: InventoryState = createDefaultInventory(),
    health: PlayerHealth = new PlayerHealth(PLAYER_DEFINITION.stats.hp),
  ) {
    this.inventoryState = inventory;
    this.playerHealth = health;
  }

  get inventory(): InventoryState {
    return this.inventoryState;
  }

  get health(): PlayerHealth {
    return this.playerHealth;
  }

  get elapsedMs(): number {
    return this.accumulatedMs;
  }

  get isHidden(): boolean {
    return this.hidden;
  }

  get currentMapSeed(): number | null {
    return this.mapSeed;
  }

  /**
   * 本局地图种子：首次进图固定为演示种子，重开（reset 之后）换新种子，
   * 对应设计大纲 §七「手动重新开始时重置……随机种子」。
   */
  assignMapSeed(baseSeed: number): number {
    if (this.mapSeed !== null) return this.mapSeed;
    this.mapSeed = this.runIndex === 0 ? baseSeed : mixSeeds(baseSeed, this.runIndex);
    return this.mapSeed;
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

  /** 新一局：重建默认库存、满血、时间归零，并让地图换用新的随机种子。 */
  reset(): void {
    this.inventoryState = createDefaultInventory();
    this.playerHealth = new PlayerHealth(PLAYER_DEFINITION.stats.hp);
    this.accumulatedMs = 0;
    this.hidden = false;
    this.mapSeed = null;
    this.runIndex += 1;
    this.progress.reset();
    this.simulation.reset();
  }

  beginMode(mode: 'tutorial' | 'layer_one', seed: number): void {
    this.reset();
    this.flow.returnToTitle();
    if (mode === 'tutorial') this.flow.startTutorial(seed);
    else this.flow.startLayerOne(seed);
  }

  nextRunSeed(): number {
    return mixSeeds(Date.now(), this.runIndex + 1);
  }
}