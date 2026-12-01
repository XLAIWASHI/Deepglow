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
  useHealingFromInventory,
} from '../src/game/ui/demoHud';
import {
  HEALING_CONFIG,
  HEALING_ITEM_ID,
  NORMAL_ITEM_IDS,
  stackLimitOf,
} from '../src/game/progression/economyConfig';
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
  it('点数、Boss 和制作配方循环均使用集中配置（12 种普通道具＋回血药剂 = 13 条）', () => {
    const count = DEMO_PROGRESSION_CONFIG.recipes.length;
    expect(count).toBe(NORMAL_ITEM_IDS.length + 1);
    expect(cycleRecipeIndex(0, -1)).toBe(count - 1);
    expect(cycleRecipeIndex(count - 1, 1)).toBe(0);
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
      id: 'boss_ancient_skeleton', hp: 20, maxHp: 100, armor: null,
    });
  });

  it('M5：骨甲只在 state 为 armored/broken 且耐久/上限有效时显示', () => {
    const base = { id: 'boss_ancient_skeleton', hp: 20, maxHp: 100, active: true };
    expect(bossHudSnapshot({ ...base, armor: { state: 'none', durability: 0, armorMax: 40 } })?.armor).toBeNull();
    expect(bossHudSnapshot({ ...base, armor: { state: 'armored', durability: 15, armorMax: 40, staggered: false } })?.armor).toEqual({
      state: 'armored', durability: 15, armorMax: 40, staggered: false,
    });
    expect(bossHudSnapshot({ ...base, armor: { state: 'broken', durability: 0, armorMax: 40, staggered: true } })?.armor).toEqual({
      state: 'broken', durability: 0, armorMax: 40, staggered: true,
    });
    expect(bossHudSnapshot({ ...base, armor: { state: 'armored', durability: Number.NaN, armorMax: 40 } })?.armor).toBeNull();
    expect(bossHudSnapshot({ ...base, armor: { state: 'armored', durability: 15, armorMax: 0 } })?.armor).toBeNull();
    expect(bossHudSnapshot({ ...base, armor: null })?.armor).toBeNull();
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
    expect(run.inventory.quantityOf('fire_bottle')).toBe(3);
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
    expect(run.inventory.quantityOf('fire_bottle')).toBe(3);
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
      message: '制作成功：fire_bottle x3 · 快捷格 1 · 剩余点数 25',
      slotIndex: 0,
    });
    expect(run.progress.points).toBe(25);
    expect(run.progress.crafted).toEqual({ craft_fire: 1 });
    expect(run.inventory.quantityOf('fire_bottle')).toBe(6);
  });

  it('I14：普通道具全清单都有配方且都能制作；新物品只填空快捷格，满格后只进背包', () => {
    const run = activeRun();
    run.progress.points = DEMO_PROGRESSION_CONFIG.recipes.reduce((sum, recipe) => sum + recipe.cost, 0);
    const recipeItems = DEMO_PROGRESSION_CONFIG.recipes.map((recipe) => recipe.itemId);
    for (const itemId of NORMAL_ITEM_IDS) expect(recipeItems).toContain(itemId);
    expect(recipeItems).not.toContain('yellow_peach');
    for (const recipe of DEMO_PROGRESSION_CONFIG.recipes) {
      const before = run.inventory.quantityOf(recipe.itemId);
      expect(craftFromInventory(run, recipe.id, true, itemName).ok, recipe.id).toBe(true);
      expect(run.inventory.quantityOf(recipe.itemId)).toBe(before + recipe.quantity);
      expect(run.progress.crafted[recipe.id]).toBe(1);
    }
    expect(run.progress.points).toBe(0);
    // 开局 4 格已占，再制作的新道具依次填剩下 2 个空格；之后不替换已有道具。
    expect(run.inventory.slots).toEqual(['fire_bottle', 'ice_bottle', 'bomb', 'bowling_ball', 'magnet', 'water_bottle']);
    // 回血药剂只在背包，永远不进快捷格。
    expect(run.inventory.slotIndexOf(HEALING_ITEM_ID)).toBe(-1);
    expect(run.inventory.quantityOf(HEALING_ITEM_ID)).toBe(1);
  });

  it('库存上限：制作会超出上限时失败，不扣点、不发物', () => {
    const run = activeRun();
    const limit = stackLimitOf(HEALING_ITEM_ID);
    run.inventory.grantItem(HEALING_ITEM_ID, limit);
    run.progress.points = 100;
    const result = craftFromInventory(run, 'craft_healing', true, itemName);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('上限');
    expect(run.progress.points).toBe(100);
    expect(run.inventory.quantityOf(HEALING_ITEM_ID)).toBe(limit);
    expect(run.progress.crafted).toEqual({});
  });
});

describe('背包回血（I15）', () => {
  it('制作回血药剂扣点发物；受伤后在背包使用，扣一个并回复，不超过最大生命', () => {
    const run = activeRun();
    run.progress.points = 20;
    expect(craftFromInventory(run, 'craft_healing', true, itemName).ok).toBe(true);
    expect(run.progress.points).toBe(0);
    expect(run.inventory.quantityOf(HEALING_ITEM_ID)).toBe(1);

    run.health.tryDamage(45, 0);
    expect(run.health.hp).toBe(55);
    const healed = useHealingFromInventory(run, true);
    expect(healed).toMatchObject({ ok: true, healed: HEALING_CONFIG.healHp, hpBefore: 55, hpAfter: 55 + HEALING_CONFIG.healHp });
    expect(run.health.hp).toBe(85);
    expect(run.inventory.quantityOf(HEALING_ITEM_ID)).toBe(0);

    // 回复量被最大生命截断。
    run.inventory.grantItem(HEALING_ITEM_ID, 1);
    expect(useHealingFromInventory(run, true)).toMatchObject({ ok: true, healed: 15, hpAfter: 100 });
    expect(run.health.hp).toBe(run.health.maxHp);
  });

  it('满血、没有药剂、背包未打开或已死亡时都不消耗', () => {
    const run = activeRun();
    expect(useHealingFromInventory(run, true)).toMatchObject({ ok: false, healed: 0 });
    run.inventory.grantItem(HEALING_ITEM_ID, 2);
    expect(useHealingFromInventory(run, true)).toMatchObject({ ok: false, message: '生命已满，未使用' });
    run.health.tryDamage(10, 0);
    expect(useHealingFromInventory(run, false)).toMatchObject({ ok: false, message: '只能在背包打开时使用' });
    expect(run.inventory.quantityOf(HEALING_ITEM_ID)).toBe(2);
    expect(run.health.hp).toBe(90);

    const dead = activeRun();
    dead.inventory.grantItem(HEALING_ITEM_ID, 1);
    dead.health.tryDamage(dead.health.maxHp, 0);
    expect(useHealingFromInventory(dead, true).ok).toBe(false);
    expect(dead.inventory.quantityOf(HEALING_ITEM_ID)).toBe(1);
    expect(dead.health.hp).toBe(0);
  });
});
