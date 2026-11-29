import { describe, expect, it } from 'vitest';
import { ITEM_CATALOG } from '../src/game/inventory/defaultInventory';
import { LAUNCHER_CONFIG } from '../src/systems/interaction/gadgetConfig';
import {
  LauncherContactGate,
  cardinalLauncherAngle,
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

describe('I18 放置初始炮口：吸附四向网格，不保留斜角', () => {
  it('上下左右按主导轴吸附，45° 也不再歪着放', () => {
    const cases: Array<{ offset: { x: number; y: number }; angle: number }> = [
      { offset: { x: 1, y: 0.2 }, angle: 0 },
      { offset: { x: -1, y: 0.2 }, angle: Math.PI },
      { offset: { x: 0.2, y: -1 }, angle: -Math.PI / 2 },
      { offset: { x: 0.2, y: 1 }, angle: Math.PI / 2 },
      { offset: { x: 1, y: 1 }, angle: 0 },
      { offset: { x: -0.2, y: -0.2 }, angle: Math.PI },
    ];
    for (const { offset, angle } of cases) {
      const actual = cardinalLauncherAngle(offset);
      expect(actual).toBeCloseTo(angle, 12);
      const direction = launcherDirection(actual);
      expect(Math.abs(direction.x) + Math.abs(direction.y)).toBeCloseTo(1, 12);
    }
  });

  it('零向量与非法方向回退朝右，不产生 NaN', () => {
    expect(cardinalLauncherAngle({ x: 0, y: 0 })).toBe(0);
    expect(cardinalLauncherAngle({ x: Number.NaN, y: 1 })).toBe(0);
  });

  it('每次受击拨动 22.5°，不是 45°', () => {
    expect(LAUNCHER_CONFIG.turnStepRad).toBeCloseTo(Math.PI / 8, 12);
    expect(deflectLauncherAngle(0, { x: 0, y: 1 })).toBeCloseTo(Math.PI / 8, 12);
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
    const gate = new LauncherContactGate();
    expect(gate.observe('L', 'ball', 30, R, 0)).toBe('outside');
    expect(gate.observe('L', 'ball', 15, R, 10)).toBe('fire');
    gate.commit('ball', 10);
    // 发射点在炮口外（接触半径 + 间隙），仍在离开余量内：不会原地再触发。
    expect(gate.observe('L', 'ball', R + 2, R, 20)).toBe('same_contact');
    expect(gate.observe('L', 'ball', 10, R, 30)).toBe('same_contact');
    expect(gate.observe('L', 'ball', R + LAUNCHER_CONFIG.leaveMarginPx + 1, R, 40)).toBe('outside');
    expect(gate.observe('L', 'ball', 12, R, 1000)).toBe('fire');
  });

  it('静止进入不占用接触记录，开始移动即可发射', () => {
    const gate = new LauncherContactGate({ minArrivalSpeed: 0.1 });
    expect(gate.observe('L', 'ball', 10, R, 0, 0)).toBe('too_slow');
    expect(gate.observe('L', 'ball', 10, R, 16, 0)).toBe('too_slow');
    expect(gate.observe('L', 'ball', 10, R, 32, 0.1)).toBe('fire');
  });

  it('发射后在离开区撞停仍会清理接触记录，再次进入可发射', () => {
    const gate = new LauncherContactGate({ minArrivalSpeed: 0.1 });
    expect(gate.observe('L', 'ball', 10, R, 0, 100)).toBe('fire');
    gate.commit('ball', 0);
    expect(gate.observe('L', 'ball', R + 2, R, 16, 0)).toBe('same_contact');
    expect(gate.observe('L', 'ball', R + LAUNCHER_CONFIG.leaveMarginPx + 1, R, 32, 0)).toBe('outside');
    expect(gate.observe('L', 'ball', 10, R, 48, 100)).toBe('fire');
  });

  it('同一载荷同一帧只发射一次；被抢先后下一帧仍在接触内可接手', () => {
    const gate = new LauncherContactGate();
    expect(gate.observe('A', 'ball', 10, R, 0, 360)).toBe('fire');
    gate.commit('ball', 0);
    expect(gate.observe('B', 'ball', 10, R, 0, 360)).toBe('same_frame');
    expect(gate.observe('B', 'ball', 10, R, 16, 360)).toBe('fire');
    gate.commit('ball', 16);
  });

  it('无时间冷却允许约 3 格（48px）的双机关对射', () => {
    const gate = new LauncherContactGate();
    expect(gate.observe('A', 'ball', 10, R, 0, 360)).toBe('fire');
    gate.commit('ball', 0);
    expect(gate.observe('A', 'ball', R + LAUNCHER_CONFIG.leaveMarginPx + 1, R, 30, 360)).toBe('outside');
    expect(gate.observe('B', 'ball', 10, R, 44, 360)).toBe('fire');
    gate.commit('ball', 44);
    expect(gate.observe('B', 'ball', R + LAUNCHER_CONFIG.leaveMarginPx + 1, R, 70, 360)).toBe('outside');
    expect(gate.observe('A', 'ball', 10, R, 88, 360)).toBe('fire');
  });

  it('无时间冷却允许约 5 格（80px）的双机关对射', () => {
    const gate = new LauncherContactGate();
    expect(gate.observe('A', 'ball', 10, R, 0, 360)).toBe('fire');
    gate.commit('ball', 0);
    expect(gate.observe('A', 'ball', R + LAUNCHER_CONFIG.leaveMarginPx + 1, R, 60, 360)).toBe('outside');
    expect(gate.observe('B', 'ball', 10, R, 118, 360)).toBe('fire');
    gate.commit('ball', 118);
    expect(gate.observe('B', 'ball', R + LAUNCHER_CONFIG.leaveMarginPx + 1, R, 180, 360)).toBe('outside');
    expect(gate.observe('A', 'ball', 10, R, 236, 360)).toBe('fire');
  });

  it('无时间冷却允许约 160px 的两台机关相隔 311ms 先后发射', () => {
    const gate = new LauncherContactGate();
    expect(gate.observe('A', 'ball', 10, R, 0)).toBe('fire');
    gate.commit('ball', 0);
    expect(gate.observe('A', 'ball', R + LAUNCHER_CONFIG.leaveMarginPx + 1, R, 100)).toBe('outside');
    expect(gate.observe('B', 'ball', 10, R, 311)).toBe('fire');
    gate.commit('ball', 311);
    expect(gate.observe('B', 'ball', R + LAUNCHER_CONFIG.leaveMarginPx + 1, R, 400)).toBe('outside');
    expect(gate.observe('A', 'ball', 10, R, 622)).toBe('fire');
  });

  it('默认未停稳连发上限为 8，防止对射无限触发', () => {
    const gate = new LauncherContactGate();
    for (let i = 0; i < 8; i += 1) {
      expect(gate.observe(`L${i}`, 'ball', 10, R, i * 16, 360)).toBe('fire');
      gate.commit('ball', i * 16);
    }
    expect(gate.observe('L8', 'ball', 10, R, 128, 360)).toBe('chain_limit');
  });

  it('未停稳连发上限可配置；停稳后清零', () => {
    const gate = new LauncherContactGate({ maxChainWithoutRest: 2 });
    let now = 0;
    for (const launcher of ['A', 'B']) {
      expect(gate.observe(launcher, 'ball', 10, R, now)).toBe('fire');
      gate.commit('ball', now);
      now += 100;
    }
    expect(gate.observe('C', 'ball', 10, R, now)).toBe('chain_limit');
    gate.rested('ball');
    gate.observe('C', 'ball', 99, R, now);
    expect(gate.observe('C', 'ball', 10, R, now + 1)).toBe('fire');
  });

  it('发射被墙挡住（不 commit）：不记发射帧、不累计连发，载荷离开后可再试', () => {
    const gate = new LauncherContactGate();
    expect(gate.observe('L', 'ball', 10, R, 0)).toBe('fire');
    expect(gate.lastItemFiredAt('ball')).toBeUndefined();
    expect(gate.chainOf('ball')).toBe(0);
    expect(gate.observe('L', 'ball', 10, R, 16)).toBe('same_contact');
  });

  it('实例回收/销毁后清理记录', () => {
    const gate = new LauncherContactGate();
    gate.observe('L', 'ball', 10, R, 0);
    gate.commit('ball', 0);
    gate.forget('ball');
    expect(gate.lastItemFiredAt('ball')).toBeUndefined();
    expect(gate.chainOf('ball')).toBe(0);
  });
});
