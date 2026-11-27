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

/**
 * I12：本局地图种子的选择规则（纯函数）。调试 `?seed=N` 只决定从标题进入的第一局；
 * 一旦长按 R/暂停菜单重开（restartCount > 0）就一律用流程里的新种子，保证「重开换新种子、新图」。
 */
export function chooseMapSeed(requestedSeed: number | null, restartCount: number, flowSeed: number): number {
  return requestedSeed !== null && restartCount === 0 ? requestedSeed : flowSeed;
}

/** 新种子不得与刚结束那局的流程种子或实际地图种子相同（Date.now 混合几乎不会撞，这里仍兜底）。 */
export function freshRunSeed(candidate: number, avoid: readonly (number | null)[]): number {
  let seed = candidate >>> 0;
  let salt = 1;
  while (avoid.includes(seed)) {
    seed = mixSeeds(seed, salt);
    salt += 1;
  }
  return seed;
}

export class RunState {
  private inventoryState: InventoryState;
  private playerHealth: PlayerHealth;
  private accumulatedMs = 0;
  private hidden = false;
  private mapSeed: number | null = null;
  private runIndex = 0;
  private restarts = 0;
  private activeSeed: number | null = null;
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

  /** 从标题开始本模式后重开过几次（I12）；从标题重新开始时归零。 */
  get restartCount(): number {
    return this.restarts;
  }

  /** GameScene 建图后记下本局实际使用的地图种子（含调试 `?seed=`），供重开避开同一张图。 */
  recordActiveMapSeed(seed: number): void {
    this.activeSeed = seed;
  }

  get activeMapSeed(): number | null {
    return this.activeSeed;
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
    this.restarts = 0;
    this.flow.returnToTitle();
    if (mode === 'tutorial') this.flow.startTutorial(seed);
    else this.flow.startLayerOne(seed);
  }

  /**
   * I12：活动局内重开（长按 R / 暂停菜单）。保持当前模式，换一个与上一局不同的新种子，清空生命以外的旧状态
   * 并重建初始库存、生命回到初始值（reset）；返回新种子。标题、结算等非活动局不处理，返回 null。
   */
  restartRun(): number | null {
    const mode = this.flow.mode;
    if (mode !== 'tutorial' && mode !== 'layer_one') return null;
    const previousRestarts = this.restarts;
    const seed = freshRunSeed(this.nextRunSeed(), [this.flow.seed, this.activeSeed]);
    this.beginMode(mode, seed);
    this.restarts = previousRestarts + 1;
    return seed;
  }

  nextRunSeed(): number {
    return mixSeeds(Date.now(), this.runIndex + 1);
  }
}