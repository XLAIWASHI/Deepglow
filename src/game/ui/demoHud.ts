import type { CraftResult, RunProgressSnapshot } from '../progression/RunProgress';
import { DEMO_PROGRESSION_CONFIG, DEMO_TIMING_CONFIG } from '../progression/demoConfig';
import type { RunState } from '../RunState';

export interface BossHudSnapshot {
  id: string;
  hp: number;
  maxHp: number;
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
  return { id, hp, maxHp };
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
}

/**
 * 背包打开且对局存活时才允许制作。成功路径沿用 InventoryState.grantItem；
 * 失败不会扣点或发放物品。
 */
export function craftFromInventory(
  runState: RunState,
  recipeId: string,
  inventoryOpen: boolean,
  itemNameFor: (itemId: string) => string,
): CraftHudResult {
  if (
    !inventoryOpen ||
    !runState.health.alive ||
    (runState.flow.mode !== 'tutorial' && runState.flow.mode !== 'layer_one')
  ) {
    return { ok: false, message: '只能在背包打开时制作' };
  }
  const result = runState.progress.craft(recipeId);
  if (!result.ok) return { ok: false, message: craftFailureText(result) };
  if (result.itemId === undefined || result.quantity === undefined) {
    return { ok: false, message: '制作产物无效' };
  }
  runState.inventory.grantItem(result.itemId, result.quantity);
  const name = itemNameFor(result.itemId);
  return { ok: true, message: `制作成功：${name} x${result.quantity} · 剩余点数 ${result.points ?? runState.progress.points}` };
}

export function tutorialHintAlpha(visibleMs: number): number {
  const fadeStart = TUTORIAL_HINT_HOLD_MS;
  if (visibleMs <= fadeStart) return 1;
  return 1 - clampRatio((visibleMs - fadeStart) / TUTORIAL_HINT_FADE_MS);
}

export function tutorialHintVisible(alpha: number): boolean {
  return alpha > 0;
}
