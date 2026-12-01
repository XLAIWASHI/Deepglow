import { describe, expect, it } from 'vitest';
import { RunState, chooseMapSeed, freshRunSeed } from '../src/game/RunState';
import { RestartHoldTracker } from '../src/game/ui/demoHud';
import { DEMO_TIMING_CONFIG, PEACH_FORM_CONFIG } from '../src/game/progression/demoConfig';
import { debugOverlayRequested } from '../src/game/debug';
import { INITIAL_LOADOUT } from '../src/game/progression/economyConfig';
import { PLAYER_DEFINITION } from '../src/game/inventory/defaultInventory';
import { SPECIAL_DROPS, SPECIAL_DROP_ISSUES, resolveSpecialDrops } from '../src/game/progression/specialDrop';
import { PEACH_FORM, resolvePeachForm } from '../src/game/progression/peachForm';
import { DROP_CONFIG } from '../src/game/progression/economyConfig';

const HOLD = DEMO_TIMING_CONFIG.restartHoldMs;

describe('I12 长按 R：真实时间累计、松开取消、按满只触发一次', () => {
  it('按满 1 秒才触发；按下首帧不计时，20ms/帧下第 51 帧（index 50）触发', () => {
    const tracker = new RestartHoldTracker();
    const frame = 20;
    let completedAt = -1;
    for (let index = 0; index < 120; index += 1) {
      const step = tracker.update(true, frame, true);
      if (step.completed) {
        completedAt = index;
        break;
      }
      expect(step.heldMs).toBeLessThan(HOLD);
    }
    expect(HOLD).toBe(1000);
    expect(completedAt).toBe(50);
  });

  it('松开即归零，再按要重新累计满 1 秒', () => {
    const tracker = new RestartHoldTracker();
    tracker.update(true, 16, true);
    for (let i = 0; i < 50; i += 1) tracker.update(true, 16, true);
    expect(tracker.update(true, 16, true).ratio).toBeGreaterThan(0.7);
    const released = tracker.update(false, 16, true);
    expect(released).toMatchObject({ heldMs: 0, holding: false, completed: false, ratio: 0 });
    tracker.update(true, 16, true);
    const again = tracker.update(true, 500, true);
    expect(again.completed).toBe(false);
    expect(again.heldMs).toBe(500);
  });

  it('按真实 delta 累计：传入的是 UI 真实帧，35% 慢动作不影响（同样 1000ms 真实时间即触发）', () => {
    const tracker = new RestartHoldTracker();
    tracker.update(true, 16, true);
    expect(tracker.update(true, 600, true).completed).toBe(false);
    expect(tracker.update(true, 400, true).completed).toBe(true);
  });

  it('触发后仍按着 R 不会连环重开，必须松开后重新长按', () => {
    const tracker = new RestartHoldTracker();
    tracker.update(true, 16, true);
    expect(tracker.update(true, HOLD, true).completed).toBe(true);
    for (let i = 0; i < 200; i += 1) expect(tracker.update(true, 16, true).completed).toBe(false);
    tracker.update(false, 16, true);
    tracker.update(true, 16, true);
    expect(tracker.update(true, HOLD, true).completed).toBe(true);
  });

  it('不允许的状态（标题/结算）不累计；从结算一路按着 R 进入允许状态也不会立刻触发', () => {
    const tracker = new RestartHoldTracker();
    for (let i = 0; i < 100; i += 1) {
      const step = tracker.update(true, 50, false);
      expect(step).toMatchObject({ completed: false, heldMs: 0, holding: false });
    }
    expect(tracker.update(true, HOLD, true).completed).toBe(false);
    tracker.update(false, 16, true);
    tracker.update(true, 16, true);
    expect(tracker.update(true, HOLD, true).completed).toBe(true);
  });

  it('非法 delta 不推进', () => {
    const tracker = new RestartHoldTracker();
    tracker.update(true, 16, true);
    expect(tracker.update(true, Number.NaN, true).heldMs).toBe(0);
    expect(tracker.update(true, -500, true).heldMs).toBe(0);
  });
});

describe('I12 RunState.restartRun：换新种子、清空旧局、生命恢复初始值', () => {
  function dirtyRun(): RunState {
    const run = new RunState();
    run.beginMode('layer_one', 12345);
    run.recordActiveMapSeed(8);
    run.inventory.consumeOne('fire_bottle');
    run.inventory.grantItem('water_bottle', 2);
    run.health.tryDamage(30, 0);
    run.progress.awardKill('green_slime');
    run.progress.collectResource();
    expect(run.progress.claimReward('yellow_peach_special_drop')).toBe(true);
    run.progress.defeatBoss();
    run.progress.activateExit();
    run.simulation.setSlowMotion(true);
    run.simulation.advance(50);
    run.advance(80);
    return run;
  }

  it('保持正式图模式，种子与上一局流程种子/实际地图种子都不同，重开计数 +1', () => {
    const run = dirtyRun();
    const seed = run.restartRun();
    expect(seed).not.toBeNull();
    expect(seed).not.toBe(12345);
    expect(seed).not.toBe(8);
    expect(run.flow.snapshot()).toEqual({ mode: 'layer_one', seed });
    expect(run.restartCount).toBe(1);
    const second = run.restartRun();
    expect(second).not.toBe(seed);
    expect(run.restartCount).toBe(2);
  });

  it('库存回到初始配置、生命满、点数/击杀/Boss/出口/唯一奖励记录/计时/慢动作全部清空', () => {
    const run = dirtyRun();
    const oldInventory = run.inventory;
    run.restartRun();
    expect(run.inventory).not.toBe(oldInventory);
    for (const entry of INITIAL_LOADOUT.items) expect(run.inventory.quantityOf(entry.itemId)).toBe(entry.quantity);
    expect(run.inventory.quantityOf('water_bottle')).toBe(0);
    expect(run.health.hp).toBe(PLAYER_DEFINITION.stats.hp);
    expect(run.health.alive).toBe(true);
    expect(run.progress.snapshot()).toMatchObject({
      points: 0, kills: 0, resources: 0, bossDefeated: false, exitActive: false, claimedRewards: [],
    });
    expect(run.progress.claimReward('yellow_peach_special_drop')).toBe(true);
    expect(run.elapsedMs).toBe(0);
    expect(run.simulation.elapsedMs).toBe(0);
    expect(run.simulation.scale).toBe(1);
  });

  it('教学模式重开仍是教学；标题与结算不处理重开', () => {
    const tutorial = new RunState();
    tutorial.beginMode('tutorial', 7);
    expect(tutorial.restartRun()).not.toBeNull();
    expect(tutorial.flow.mode).toBe('tutorial');

    const title = new RunState();
    expect(title.restartRun()).toBeNull();
    expect(title.flow.mode).toBe('title');

    const settled = new RunState();
    settled.beginMode('layer_one', 9);
    settled.progress.defeatBoss();
    settled.flow.openSettlement();
    const pointsBefore = settled.progress.points;
    expect(settled.restartRun()).toBeNull();
    expect(settled.flow.mode).toBe('settlement');
    expect(settled.progress.points).toBe(pointsBefore);
  });

  it('从标题重新开始会把重开计数归零（调试种子只决定从标题进入的第一局）', () => {
    const run = new RunState();
    run.beginMode('layer_one', 1);
    run.restartRun();
    run.restartRun();
    expect(run.restartCount).toBe(2);
    run.beginMode('layer_one', 2);
    expect(run.restartCount).toBe(0);
  });
});

describe('I12 地图种子选择', () => {
  it('调试 ?seed 只用于第一局，重开后用流程新种子', () => {
    expect(chooseMapSeed(8, 0, 111)).toBe(8);
    expect(chooseMapSeed(8, 1, 222)).toBe(222);
    expect(chooseMapSeed(null, 0, 333)).toBe(333);
  });

  it('freshRunSeed 避开上一局的流程种子与实际地图种子', () => {
    expect(freshRunSeed(5, [1, 2])).toBe(5);
    const shifted = freshRunSeed(8, [8, null]);
    expect(shifted).not.toBe(8);
    expect(freshRunSeed(8, [8, null])).toBe(shifted);
  });
});

describe('I29 开发标记只在显式 ?debug=1 绘制', () => {
  it('没有参数、debug=0、debug=true 都视为正常发布画面', () => {
    expect(debugOverlayRequested('')).toBe(false);
    expect(debugOverlayRequested('?seed=8')).toBe(false);
    expect(debugOverlayRequested('?debug=0')).toBe(false);
    expect(debugOverlayRequested('?debug=true')).toBe(false);
    expect(debugOverlayRequested('?debug=1')).toBe(true);
    expect(debugOverlayRequested('?seed=8&debug=1')).toBe(true);
  });
});

describe('I24 特殊掉落（R25）', () => {
  it('当前数据：只有桃金史莱姆有特殊掉落，每只必掉 1 个黄桃、每局最多 5 次、规则为 R25，且没有配置问题', () => {
    expect(SPECIAL_DROP_ISSUES).toEqual([]);
    expect([...SPECIAL_DROPS.keys()]).toEqual(['peach_slime']);
    expect(SPECIAL_DROPS.get('peach_slime')).toMatchObject({
      rewardId: 'yellow_peach_special_drop',
      itemId: 'yellow_peach',
      count: 1,
      maxPerRun: 5,
      ruleId: 'r25_unique_special_drop',
    });
    // 桃金不走普通随机掉落表，黄桃也不进普通掉落池。
    expect(DROP_CONFIG.killEnemyIds).not.toContain('peach_slime');
    expect(Object.keys(DROP_CONFIG.weights)).not.toContain('yellow_peach');
  });

  it('每局次数必须是正整数：接受 5，拒绝三种材料、非必掉、0/负数/小数与规则不是 R25', () => {
    const rules = [{ id: 'r25', design_rule_id: 'R25' }, { id: 'r26', design_rule_id: 'R26' }];
    const enemy = [{ id: 'peach_slime', drop_id: 'drop' }];
    const ok = { id: 'drop', kind: 'encounter_drop', guaranteed: true, max_per_run: 1, related_rule_id: 'r25', items: [{ item_id: 'yellow_peach', count: 1 }] };
    expect(resolveSpecialDrops(enemy, [ok], rules).drops.size).toBe(1);
    expect(resolveSpecialDrops(enemy, [{ ...ok, max_per_run: 5 }], rules).drops.get('peach_slime')?.maxPerRun).toBe(5);
    const cases = [
      { ...ok, items: [{ item_id: 'a', count: 1 }, { item_id: 'b', count: 1 }, { item_id: 'c', count: 1 }] },
      { ...ok, guaranteed: false },
      { ...ok, max_per_run: 0 },
      { ...ok, max_per_run: -2 },
      { ...ok, max_per_run: 1.5 },
      { ...ok, related_rule_id: 'r26' },
      { ...ok, kind: 'supply_exchange' },
    ];
    for (const reward of cases) {
      const result = resolveSpecialDrops(enemy, [reward], rules);
      expect(result.drops.size).toBe(0);
      expect(result.issues).toHaveLength(1);
    }
    expect(resolveSpecialDrops(enemy, [], rules).issues[0]?.reason).toBe('奖励不存在');
    expect(resolveSpecialDrops([{ id: 'green_slime' }], [ok], rules).drops.size).toBe(0);
  });
});

describe('黄桃形态（2026-11-29 改定）：15 秒无敌、专属音乐、环形冲击，不回血/加速/增伤', () => {
  it('当前 forms.json 解析为 15s 形态，无攻击/数值覆盖', () => {
    expect(PEACH_FORM).toMatchObject({
      formId: PEACH_FORM_CONFIG.formId,
      sourceItemId: 'yellow_peach',
      durationMs: 15_000,
      invulnerable: true,
      musicAssetId: 'music_peach_form',
      attackOverride: null,
      healHp: 0,
      speedMultiplier: 1,
      damageMultiplier: 1,
    });
    expect(PEACH_FORM.ringAttack.damage).toBeGreaterThan(0);
    expect(PEACH_FORM.ringAttack.maxRadiusPx).toBeGreaterThan(0);
    expect(PEACH_FORM.name.length).toBeGreaterThan(0);
  });

  it('数据里即使写了旧的攻击变化/属性覆盖也不执行，只列入 ignoredOverrides', () => {
    const form = resolvePeachForm({
      id: 'yellow_peach_form',
      name: '旧形态',
      source_item_id: 'yellow_peach',
      attack_override: { weapon: 'peach_beam', damage: 40 },
      stat_overrides: { speed: 1.5, hp: 50 },
    });
    expect(form.durationMs).toBe(PEACH_FORM_CONFIG.durationMs);
    expect(form.attackOverride).toBeNull();
    expect(form.speedMultiplier).toBe(1);
    expect(form.damageMultiplier).toBe(1);
    expect(form.healHp).toBe(0);
    expect(form.ignoredOverrides).toEqual(['attack_override', 'stat_overrides.speed', 'stat_overrides.hp']);
    expect(resolvePeachForm(undefined).name).toBe(PEACH_FORM_CONFIG.fallbackName);
  });

  it('新局 RunState 不带入形态（形态记录在场景里，重开新建场景即清零；这里验证 RunState 无形态字段泄漏）', () => {
    const run = new RunState();
    run.beginMode('layer_one', 3);
    expect('transformed' in run).toBe(false);
  });
});
