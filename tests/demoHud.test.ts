import { describe, expect, it } from 'vitest';
import { RunState } from '../src/game/RunState';
import {
  advanceRestartHold,
  bossHudSnapshot,
  clampRatio,
  craftFromInventory,
  cycleRecipeIndex,
  formatElapsedTime,
  settlementHudData,
  TUTORIAL_HINT_FADE_MS,
  TUTORIAL_HINT_HOLD_MS,
  tutorialHintAlpha,
} from '../src/game/ui/demoHud';
import {
  DEMO_PROGRESSION_CONFIG,
  DEMO_TIMING_CONFIG,
} from '../src/game/progression/demoConfig';

function activeRun(): RunState {
  const run = new RunState();
  run.beginMode('layer_one', 42);
  return run;
}

const itemName = (itemId: string): string => itemId;

describe('Demo HUD 纯逻辑', () => {
  it('点数、Boss 和制作配方循环均使用集中配置', () => {
    expect(DEMO_PROGRESSION_CONFIG.recipes).toHaveLength(5);
    expect(cycleRecipeIndex(0, -1)).toBe(4);
    expect(cycleRecipeIndex(4, 1)).toBe(0);
    expect(cycleRecipeIndex(2, 1)).toBe(3);
  });

  it('Boss 条只接受已激活、有有效生命且在战斗中的 registry 对象', () => {
    expect(bossHudSnapshot(null)).toBeNull();
    expect(bossHudSnapshot(undefined)).toBeNull();
    expect(bossHudSnapshot({ hp: 20, maxHp: 0, active: true })).toBeNull();
    expect(bossHudSnapshot({ hp: 0, maxHp: 100, active: true })).toBeNull();
    expect(bossHudSnapshot({ hp: 20, maxHp: 100, alive: false, active: true })).toBeNull();
    expect(bossHudSnapshot({ hp: Number.NaN, maxHp: 100, active: true })).toBeNull();
    expect(bossHudSnapshot({ id: 'boss_ancient_skeleton', hp: 20, maxHp: 100 })).toBeNull();
    expect(bossHudSnapshot({ id: 'boss_ancient_skeleton', hp: 20, maxHp: 100, active: false })).toBeNull();
    expect(bossHudSnapshot({ id: 'boss_ancient_skeleton', hp: 20, maxHp: 100, active: true })).toEqual({
      id: 'boss_ancient_skeleton', hp: 20, maxHp: 100,
    });
  });

  it('血条比例钳制在 0..1', () => {
    expect(clampRatio(-1)).toBe(0);
    expect(clampRatio(0.4)).toBe(0.4);
    expect(clampRatio(2)).toBe(1);
    expect(clampRatio(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('长按 R 恰好在配置时长完成，超时不会继续累计', () => {
    const duration = DEMO_TIMING_CONFIG.restartHoldMs;
    expect(advanceRestartHold(0, duration - 1)).toEqual({ heldMs: duration - 1, completed: false });
    expect(advanceRestartHold(duration - 1, 1)).toEqual({ heldMs: duration, completed: true });
    expect(advanceRestartHold(duration, 500)).toEqual({ heldMs: duration, completed: true });
    expect(advanceRestartHold(250, 0)).toEqual({ heldMs: 250, completed: false });
    expect(advanceRestartHold(250, Number.NaN)).toEqual({ heldMs: 250, completed: false });
  });

  it('结算只读取进度和局内用时，并格式化分秒', () => {
    const run = activeRun();
    run.progress.collectResource();
    run.progress.defeatBoss();
    for (let frame = 0; frame < 650; frame += 1) run.advance(100);
    expect(settlementHudData(run.progress.snapshot(), run.elapsedMs)).toEqual({
      bossDefeated: true,
      kills: 1,
      resources: 1,
      points: 155,
      elapsedMs: 65_000,
    });
    expect(formatElapsedTime(65_000)).toBe('01:05');
    expect(formatElapsedTime(-1)).toBe('00:00');
  });

  it('教学提示保持后可淡出，淡出结束隐藏', () => {
    expect(tutorialHintAlpha(0)).toBe(1);
    expect(tutorialHintAlpha(TUTORIAL_HINT_HOLD_MS)).toBe(1);
    expect(tutorialHintAlpha(TUTORIAL_HINT_HOLD_MS + TUTORIAL_HINT_FADE_MS / 2)).toBeCloseTo(0.5);
    expect(tutorialHintAlpha(TUTORIAL_HINT_HOLD_MS + TUTORIAL_HINT_FADE_MS)).toBe(0);
  });
});

describe('背包制作接线', () => {
  it('背包关闭时不扣点、不发放物品', () => {
    const run = activeRun();
    run.progress.points = 50;
    expect(craftFromInventory(run, 'craft_fire', false, itemName)).toEqual({
      ok: false, message: '只能在背包打开时制作',
    });
    expect(run.progress.points).toBe(50);
    expect(run.inventory.quantityOf('fire_bottle')).toBe(1);
    expect(run.progress.crafted).toEqual({});
  });

  it('标题、结算和死亡状态均不能制作', () => {
    for (const mode of ['title', 'settlement'] as const) {
      const run = activeRun();
      run.progress.points = 50;
      run.flow.mode = mode;
      expect(craftFromInventory(run, 'craft_fire', true, itemName).ok).toBe(false);
      expect(run.progress.points).toBe(50);
    }
    const dead = activeRun();
    dead.progress.points = 50;
    dead.health.tryDamage(dead.health.maxHp, 0);
    expect(craftFromInventory(dead, 'craft_fire', true, itemName).ok).toBe(false);
    expect(dead.progress.points).toBe(50);
  });

  it('点数不足显示原因且不产生任何写入', () => {
    const run = activeRun();
    run.progress.points = 14;
    expect(craftFromInventory(run, 'craft_fire', true, itemName)).toEqual({
      ok: false, message: '点数不足',
    });
    expect(run.progress.points).toBe(14);
    expect(run.inventory.quantityOf('fire_bottle')).toBe(1);
    expect(run.progress.crafted).toEqual({});
  });

  it('未知配方显示原因且不扣点', () => {
    const run = activeRun();
    run.progress.points = 50;
    expect(craftFromInventory(run, 'missing', true, itemName)).toEqual({
      ok: false, message: '配方不存在',
    });
    expect(run.progress.points).toBe(50);
  });

  it('成功制作先扣点，再用 grantItem 累加产物数量', () => {
    const run = activeRun();
    run.progress.points = 40;
    const result = craftFromInventory(run, 'craft_fire', true, itemName);
    expect(result).toEqual({
      ok: true,
      message: '制作成功：fire_bottle x3 · 剩余点数 25',
    });
    expect(run.progress.points).toBe(25);
    expect(run.progress.crafted).toEqual({ craft_fire: 1 });
    expect(run.inventory.quantityOf('fire_bottle')).toBe(4);
  });

  it('五项配置配方均可制作，新物品通过现有发放接口进入背包', () => {
    const run = activeRun();
    run.progress.points = DEMO_PROGRESSION_CONFIG.recipes.reduce((sum, recipe) => sum + recipe.cost, 0);
    for (const recipe of DEMO_PROGRESSION_CONFIG.recipes) {
      expect(craftFromInventory(run, recipe.id, true, itemName).ok).toBe(true);
      expect(run.inventory.quantityOf(recipe.itemId)).toBeGreaterThanOrEqual(recipe.quantity);
      expect(run.progress.crafted[recipe.id]).toBe(1);
    }
    expect(run.progress.points).toBe(0);
  });
});
