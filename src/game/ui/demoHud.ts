import type { CraftResult, RunProgressSnapshot } from '../progression/RunProgress';
import { DEMO_PROGRESSION_CONFIG, DEMO_TIMING_CONFIG } from '../progression/demoConfig';
import { HEALING_CONFIG, HEALING_ITEM_ID, stackLimitOf } from '../progression/economyConfig';
import type { RunState } from '../RunState';

export interface BossHudSnapshot {
  id: string;
  hp: number;
  maxHp: number;
  /** M5：第二阶段骨甲（阶段 1 恒为 null，HUD 不显示骨甲行）。 */
  armor: BossArmorHudSnapshot | null;
}

export interface BossArmorHudSnapshot {
  state: 'armored' | 'broken';
  durability: number;
  armorMax: number;
  staggered: boolean;
}

export interface SettlementHudData {
  bossDefeated: boolean;
  kills: number;
  resources: number;
  points: number;
  elapsedMs: number;
}

export const DEMO_UI_KEYS = {
  inventoryOpen: 'ui.inventoryOpen',
  mapOpen: 'ui.mapOpen',
  pauseOpen: 'ui.pauseOpen',
  deathOpen: 'ui.deathOpen',
  restartHoldMs: 'ui.restartHoldMs',
  restartHolding: 'ui.restartHolding',
  selectedRecipe: 'ui.selectedRecipe',
  tutorialVisible: 'ui.tutorialVisible',
  settlementOpen: 'ui.settlementOpen',
} as const;

/** 教学提示显示后自动淡出；时长只是 UI 工程占位，不影响局内计时。 */
export const TUTORIAL_HINT_HOLD_MS = 6500;
export const TUTORIAL_HINT_FADE_MS = 800;

export function clampRatio(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function advanceRestartHold(
  heldMs: number,
  deltaMs: number,
): { heldMs: number; completed: boolean } {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
    return { heldMs: Math.max(0, heldMs), completed: false };
  }
  const next = Math.max(0, heldMs) + deltaMs;
  return {
    heldMs: Math.min(next, DEMO_TIMING_CONFIG.restartHoldMs),
    completed: next >= DEMO_TIMING_CONFIG.restartHoldMs,
  };
}

export interface RestartHoldStep {
  /** 本帧显示用的已按住时长（真实毫秒，≤ restartHoldMs）。 */
  readonly heldMs: number;
  readonly holding: boolean;
  /** 本帧刚好按满：调用方应立即重开。 */
  readonly completed: boolean;
  readonly ratio: number;
}

/**
 * I12：全局长按 R（设计 1.1 §2.2/§4/§12）。
 * - 只在活动局（教学/正式图，含游玩、背包、暂停、死亡）里累计；标题、无活动局、已退出的结算界面传 allowed=false；
 * - 按真实时间累计（调用方传 UI 场景的真实 delta，不乘慢动作）；按下的第一帧只开始计时，不计入这一帧的 delta；
 * - 松开即取消归零；按满触发一次后必须先松开 R 才能开始下一次（重开后仍按着 R 不会连环重开）；
 * - 不允许时按着的 R 同样要先松开，避免从结算/标题一路按进新局就被立即重开。
 */
export class RestartHoldTracker {
  private heldMs = 0;
  private holding = false;
  private latched = false;

  update(isDown: boolean, realDeltaMs: number, allowed: boolean): RestartHoldStep {
    if (!isDown) {
      this.latched = false;
      return this.clear();
    }
    if (!allowed) {
      this.latched = true;
      return this.clear();
    }
    if (this.latched) return this.clear();
    if (!this.holding) {
      this.holding = true;
      this.heldMs = 0;
      return this.snapshot(false);
    }
    const next = advanceRestartHold(this.heldMs, realDeltaMs);
    this.heldMs = next.heldMs;
    if (!next.completed) return this.snapshot(false);
    const done = this.snapshot(true);
    this.latched = true;
    this.holding = false;
    this.heldMs = 0;
    return done;
  }

  reset(): void {
    this.heldMs = 0;
    this.holding = false;
    this.latched = false;
  }

  private clear(): RestartHoldStep {
    this.holding = false;
    this.heldMs = 0;
    return this.snapshot(false);
  }

  private snapshot(completed: boolean): RestartHoldStep {
    return {
      heldMs: this.heldMs,
      holding: this.holding,
      completed,
      ratio: clampRatio(this.heldMs / DEMO_TIMING_CONFIG.restartHoldMs),
    };
  }
}

export function cycleRecipeIndex(current: number, direction: -1 | 1): number {
  const count: number = DEMO_PROGRESSION_CONFIG.recipes.length;
  if (count === 0) return 0;
  return (current + direction + count) % count;
}

/** 只消费 registry 的公开形状，不依赖 Phaser，也不读取战斗目标内部状态。 */
export function bossHudSnapshot(value: unknown): BossHudSnapshot | null {
  if (value === null || typeof value !== 'object') return null;
  const candidate = value as Record<string, unknown>;
  const hp = candidate.hp;
  const maxHp = candidate.maxHp;
  if (typeof hp !== 'number' || typeof maxHp !== 'number') return null;
  if (!Number.isFinite(hp) || !Number.isFinite(maxHp) || maxHp <= 0 || hp <= 0) return null;
  if (candidate.alive === false || candidate.active !== true) return null;
  const id = typeof candidate.id === 'string' ? candidate.id : 'boss';
  return { id, hp, maxHp, armor: parseBossArmorHud(candidate.armor) };
}

/** M5：只消费 registry 的公开形状；state 为 'none' 或形状不符时不显示骨甲行。 */
function parseBossArmorHud(value: unknown): BossArmorHudSnapshot | null {
  if (value === null || typeof value !== 'object') return null;
  const candidate = value as Record<string, unknown>;
  const state = candidate.state;
  if (state !== 'armored' && state !== 'broken') return null;
  const durability = candidate.durability;
  const armorMax = candidate.armorMax;
  if (typeof durability !== 'number' || typeof armorMax !== 'number') return null;
  if (!Number.isFinite(durability) || !Number.isFinite(armorMax) || armorMax <= 0) return null;
  const staggered = candidate.staggered === true;
  return { state, durability: Math.max(0, durability), armorMax, staggered };
}

export function settlementHudData(
  progress: RunProgressSnapshot,
  elapsedMs: number,
): SettlementHudData {
  return {
    bossDefeated: progress.bossDefeated,
    kills: progress.kills,
    resources: progress.resources,
    points: progress.points,
    elapsedMs: Math.max(0, elapsedMs),
  };
}

export function formatElapsedTime(elapsedMs: number): string {
  const totalSeconds = Math.floor(Math.max(0, elapsedMs) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function craftFailureText(result: CraftResult): string {
  return 'reason' in result && result.reason === 'insufficient_points' ? '点数不足' : '配方不存在';
}

export interface CraftHudResult {
  ok: boolean;
  message: string;
  /** 成功时产物进入的快捷格（-1 = 只进背包：没有空格或不可进快捷格）。 */
  slotIndex?: number;
}

function backpackActionAllowed(runState: RunState, inventoryOpen: boolean): boolean {
  return (
    inventoryOpen &&
    runState.health.alive &&
    (runState.flow.mode === 'tutorial' || runState.flow.mode === 'layer_one')
  );
}

/**
 * 背包打开且对局存活时才允许制作。所有前置检查（配方存在、库存上限、点数）在任何写入之前完成，
 * 之后同步地扣点→发物→填空快捷格，因此要么全部生效、要么什么都不改（设计 1.1 §3.3 原子结算）。
 */
export function craftFromInventory(
  runState: RunState,
  recipeId: string,
  inventoryOpen: boolean,
  itemNameFor: (itemId: string) => string,
): CraftHudResult {
  if (!backpackActionAllowed(runState, inventoryOpen)) {
    return { ok: false, message: '只能在背包打开时制作' };
  }
  const recipe = DEMO_PROGRESSION_CONFIG.recipes.find((entry) => entry.id === recipeId);
  if (recipe === undefined) return { ok: false, message: '配方不存在' };
  const limit = stackLimitOf(recipe.itemId);
  if (runState.inventory.quantityOf(recipe.itemId) + recipe.quantity > limit) {
    return { ok: false, message: `${itemNameFor(recipe.itemId)} 已达库存上限 ${limit}，未扣点` };
  }
  const result = runState.progress.craft(recipeId);
  if (!result.ok) return { ok: false, message: craftFailureText(result) };
  if (result.itemId === undefined || result.quantity === undefined) {
    return { ok: false, message: '制作产物无效' };
  }
  runState.inventory.grantItem(result.itemId, result.quantity);
  const slotIndex = runState.inventory.autoSlot(result.itemId);
  const name = itemNameFor(result.itemId);
  const slotText = slotIndex >= 0 ? ` · 快捷格 ${slotIndex + 1}` : '';
  return {
    ok: true,
    message: `制作成功：${name} x${result.quantity}${slotText} · 剩余点数 ${result.points ?? runState.progress.points}`,
    slotIndex,
  };
}

export interface HealHudResult {
  ok: boolean;
  message: string;
  healed: number;
  hpBefore: number;
  hpAfter: number;
}

/**
 * 背包内使用回血药剂（I15，设计 1.1 §3.3、§13#1）：只在背包打开时可用；
 * 先检查持有数与「是否满血」，满血或没有药剂时不消耗；成功时同步扣一个并回复，回复不超过最大生命。
 */
export function useHealingFromInventory(runState: RunState, inventoryOpen: boolean): HealHudResult {
  const health = runState.health;
  const hpBefore = health.hp;
  const fail = (message: string): HealHudResult => ({ ok: false, message, healed: 0, hpBefore, hpAfter: hpBefore });
  if (!backpackActionAllowed(runState, inventoryOpen)) return fail('只能在背包打开时使用');
  if (runState.inventory.quantityOf(HEALING_ITEM_ID) <= 0) return fail('没有回血药剂（可在右侧制作）');
  if (health.hp >= health.maxHp) return fail('生命已满，未使用');
  if (!runState.inventory.consumeOne(HEALING_ITEM_ID)) return fail('没有回血药剂（可在右侧制作）');
  const result = health.heal(HEALING_CONFIG.healHp);
  return {
    ok: true,
    message: `使用回血药剂：HP ${Math.ceil(hpBefore)} → ${Math.ceil(result.hp)}（+${Math.round(result.healed)}）· 剩余 ${runState.inventory.quantityOf(HEALING_ITEM_ID)}`,
    healed: result.healed,
    hpBefore,
    hpAfter: result.hp,
  };
}

export function tutorialHintAlpha(visibleMs: number): number {
  const fadeStart = TUTORIAL_HINT_HOLD_MS;
  if (visibleMs <= fadeStart) return 1;
  return 1 - clampRatio((visibleMs - fadeStart) / TUTORIAL_HINT_FADE_MS);
}

export function tutorialHintVisible(alpha: number): boolean {
  return alpha > 0;
}
