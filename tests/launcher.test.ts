import { describe, expect, it } from 'vitest';
import { ITEM_CATALOG } from '../src/game/inventory/defaultInventory';
import { LAUNCHER_CONFIG } from '../src/systems/interaction/gadgetConfig';
import {
  LauncherContactGate,
  deflectLauncherAngle,
  isLauncherPayload,
  launcherDirection,
  launcherImpactDamageBonus,
  normalizeAngle,
} from '../src/systems/interaction/launcher';

const UP = -Math.PI / 2;
const STEP = LAUNCHER_CONFIG.turnStepRad;

describe('I18 投射器拨向：攻击传播方向的有符号转向', () => {
  it('从右向左打，炮口向左偏；从左向右打，炮口向右偏', () => {
    const fromRight = launcherDirection(deflectLauncherAngle(UP, { x: -1, y: 0 }));
    expect(fromRight.x).toBeLessThan(0);
    expect(fromRight.y).toBeLessThan(0);
    const fromLeft = launcherDirection(deflectLauncherAngle(UP, { x: 1, y: 0 }));
    expect(fromLeft.x).toBeGreaterThan(0);
    expect(fromLeft.y).toBeLessThan(0);
  });

  it('不是固定 +90°：两侧来向的转动符号相反，单次幅度不超过工程步长', () => {
    const left = normalizeAngle(deflectLauncherAngle(UP, { x: -1, y: 0 }) - UP);
    const right = normalizeAngle(deflectLauncherAngle(UP, { x: 1, y: 0 }) - UP);
    expect(Math.sign(left)).toBe(-Math.sign(right));
    expect(Math.abs(left)).toBeCloseTo(STEP, 9);
    expect(Math.abs(right)).toBeCloseTo(STEP, 9);
    expect(Math.abs(left)).not.toBeCloseTo(Math.PI / 2, 3);
  });

  it('只差一点时转到攻击方向为止，不越过；已对齐则不动', () => {
    const tenDegrees = (10 * Math.PI) / 180;
    const target = { x: Math.cos(tenDegrees), y: Math.sin(tenDegrees) };
    expect(deflectLauncherAngle(0, target)).toBeCloseTo(tenDegrees, 9);
    expect(deflectLauncherAngle(0, { x: 5, y: 0 })).toBeCloseTo(0, 12);
  });

  it('连续从同一侧打，炮口逐步转向攻击方向并停在那里', () => {
    let angle = UP;
    for (let i = 0; i < 10; i += 1) angle = deflectLauncherAngle(angle, { x: -1, y: 0 });
    expect(launcherDirection(angle).x).toBeCloseTo(-1, 9);
  });

  it('迎着炮口正打时按命中点杠杆方向决定左右，结果确定且对称', () => {
    const above = normalizeAngle(deflectLauncherAngle(0, { x: -1, y: 0 }, STEP, { x: 0, y: -5 }));
    const below = normalizeAngle(deflectLauncherAngle(0, { x: -1, y: 0 }, STEP, { x: 0, y: 5 }));
    expect(Math.abs(above)).toBeCloseTo(STEP, 9);
    expect(Math.sign(above)).toBe(-Math.sign(below));
  });

  it('无效攻击方向不改角度', () => {
    expect(deflectLauncherAngle(1, { x: 0, y: 0 })).toBeCloseTo(1, 12);
    expect(deflectLauncherAngle(1, { x: Number.NaN, y: 0 })).toBeCloseTo(1, 12);
  });
});

describe('I18 可装填载荷（设计 1.1 §13#3）', () => {
  it('只有保龄球、斥力球、炸弹、磁铁', () => {
    for (const id of ['bowling_ball', 'repulsion_ball', 'bomb', 'magnet']) expect(isLauncherPayload(id), id).toBe(true);
    for (const id of [
      'fire_bottle',
      'ice_bottle',
      'water_bottle',
      'oil_flask',
      'wind_bottle',
      'spring_shroom',
      'grapple_hook',
      'item_launcher',
      'yellow_peach',
      'healing_tonic',
    ]) {
      expect(isLauncherPayload(id), id).toBe(false);
    }
  });

  it('运行时清单覆盖旧数据的 launchable 标记（瓶子/未放置弹簧为 true、磁铁缺失，I42）', () => {
    expect(ITEM_CATALOG.get('fire_bottle')?.capabilities.launchable).toBe(true);
    expect(isLauncherPayload('fire_bottle')).toBe(false);
    expect(ITEM_CATALOG.get('magnet')?.capabilities.launchable).not.toBe(true);
    expect(isLauncherPayload('magnet')).toBe(true);
  });
});

describe('投射器保龄球接触增伤', () => {
  it('只有投射器保龄球获得配置的固定追加伤害', () => {
    expect(launcherImpactDamageBonus('bowling_ball')).toBe(LAUNCHER_CONFIG.impactBonusByItemId.bowling_ball);
    expect(launcherImpactDamageBonus('bowling_ball')).toBeGreaterThan(0);
  });

  it('其他载荷与未知物品不获得增伤', () => {
    for (const id of ['repulsion_ball', 'bomb', 'magnet', 'fire_bottle', 'unknown']) {
      expect(launcherImpactDamageBonus(id), id).toBe(0);
    }
  });
});

describe('I18 接触去重：同一次接触只发射一次，离开后才能再触发', () => {
  const R = 16;
  it('进入接触 → 允许发射；仍在接触中不重复；离开后再进入可再发射', () => {
    const gate = new LauncherContactGate({ launcherCooldownMs: 300, itemRefireMs: 400 });
    expect(gate.observe('L', 'ball', 30, R, 0)).toBe('outside');
    expect(gate.observe('L', 'ball', 15, R, 10)).toBe('fire');
    gate.commit('L', 'ball', 10);
    // 发射点在炮口外（接触半径 + 间隙），仍在离开余量内：不会原地再触发。
    expect(gate.observe('L', 'ball', R + 2, R, 20)).toBe('same_contact');
    expect(gate.observe('L', 'ball', 10, R, 30)).toBe('same_contact');
    expect(gate.observe('L', 'ball', R + LAUNCHER_CONFIG.leaveMarginPx + 1, R, 40)).toBe('outside');
    expect(gate.observe('L', 'ball', 12, R, 1000)).toBe('fire');
  });

  it('投射器冷却内再接触不发射，且必须先离开再判定（不会每帧重试）', () => {
    const gate = new LauncherContactGate({ launcherCooldownMs: 300, itemRefireMs: 0 });
    expect(gate.observe('L', 'a', 10, R, 0)).toBe('fire');
    gate.commit('L', 'a', 0);
    expect(gate.observe('L', 'b', 10, R, 100)).toBe('launcher_cooldown');
    expect(gate.observe('L', 'b', 10, R, 500)).toBe('same_contact');
    expect(gate.observe('L', 'b', 40, R, 510)).toBe('outside');
    expect(gate.observe('L', 'b', 10, R, 520)).toBe('fire');
  });

  it('双机关同帧：同一载荷刚被 A 发射，B 在再发射冷却内不发射', () => {
    const gate = new LauncherContactGate({ itemRefireMs: 400 });
    expect(gate.observe('A', 'ball', 10, R, 0)).toBe('fire');
    gate.commit('A', 'ball', 0);
    expect(gate.observe('B', 'ball', 10, R, 0)).toBe('item_cooldown');
  });

  it('未停稳连发上限防止两台对射无限触发；停稳后清零', () => {
    const gate = new LauncherContactGate({ launcherCooldownMs: 0, itemRefireMs: 0, maxChainWithoutRest: 2 });
    let now = 0;
    for (const launcher of ['A', 'B']) {
      expect(gate.observe(launcher, 'ball', 10, R, now)).toBe('fire');
      gate.commit(launcher, 'ball', now);
      now += 100;
    }
    expect(gate.observe('C', 'ball', 10, R, now)).toBe('chain_limit');
    gate.rested('ball');
    gate.observe('C', 'ball', 99, R, now);
    expect(gate.observe('C', 'ball', 10, R, now + 1)).toBe('fire');
  });

  it('发射被墙挡住（不 commit）：不记冷却、不累计连发，载荷离开后可再试', () => {
    const gate = new LauncherContactGate();
    expect(gate.observe('L', 'ball', 10, R, 0)).toBe('fire');
    expect(gate.lastFiredAt('L')).toBeUndefined();
    expect(gate.chainOf('ball')).toBe(0);
    expect(gate.observe('L', 'ball', 10, R, 16)).toBe('same_contact');
  });

  it('实例回收/销毁后清理记录', () => {
    const gate = new LauncherContactGate();
    gate.observe('L', 'ball', 10, R, 0);
    gate.commit('L', 'ball', 0);
    gate.forget('ball');
    expect(gate.lastItemFiredAt('ball')).toBeUndefined();
    expect(gate.chainOf('ball')).toBe(0);
  });
});
