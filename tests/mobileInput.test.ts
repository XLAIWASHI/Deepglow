import { describe, expect, it } from 'vitest';
import {
  clearMobileUiPointers,
  consumeMobileUiPointer,
  joystickVector,
  markMobileUiPointer,
  readMobileMove,
  MOBILE_JOYSTICK,
  MOBILE_UI_POINTER_KEY,
} from '../src/systems/input/mobileInput';

describe('移动端摇杆向量', () => {
  it('死区内为零，避免手指微抖导致移动', () => {
    expect(joystickVector(0, 0, 40, 0.2)).toEqual({ x: 0, y: 0 });
    expect(joystickVector(7, 0, 40, 0.2)).toEqual({ x: 0, y: 0 });
  });

  it('满圈输出单位向量，斜向也归一化', () => {
    const right = joystickVector(40, 0, 40, 0.2);
    expect(right.x).toBeCloseTo(1, 12);
    expect(right.y).toBeCloseTo(0, 12);
    const diagonal = joystickVector(80, -80, 40, 0.2);
    expect(Math.hypot(diagonal.x, diagonal.y)).toBeCloseTo(1, 12);
    expect(diagonal.x).toBeCloseTo(Math.SQRT1_2, 12);
    expect(diagonal.y).toBeCloseTo(-Math.SQRT1_2, 12);
  });

  it('按拖拽距离线性给速度，超过有效半径钳到 1', () => {
    const half = joystickVector(20, 0, 40, 0.2);
    const expected = (20 - 8) / (40 - 8);
    expect(half.x).toBeCloseTo(expected, 12);
    expect(joystickVector(400, 0, 40, 0.2).x).toBeCloseTo(1, 12);
  });

  it('非法输入回零', () => {
    expect(joystickVector(Number.NaN, 0)).toEqual({ x: 0, y: 0 });
    expect(joystickVector(10, 10, 0)).toEqual({ x: 0, y: 0 });
  });
});

describe('registry 移动向量读取', () => {
  it('零向量、缺字段、非有限值返回 null，交给键盘回退', () => {
    expect(readMobileMove(undefined)).toBeNull();
    expect(readMobileMove(null)).toBeNull();
    expect(readMobileMove({ x: 0, y: 0 })).toBeNull();
    expect(readMobileMove({ x: 1 })).toBeNull();
    expect(readMobileMove({ x: Number.NaN, y: 0 })).toBeNull();
  });

  it('合法向量保留强度，超长向量钳到单位长度', () => {
    expect(readMobileMove({ x: 0.5, y: 0 })).toEqual({ x: 0.5, y: 0 });
    const long = readMobileMove({ x: 3, y: 4 });
    expect(long?.x).toBeCloseTo(0.6, 12);
    expect(long?.y).toBeCloseTo(0.8, 12);
  });

  it('默认参数在合理范围，供控件与文档共用', () => {
    expect(MOBILE_JOYSTICK.deadZone).toBeGreaterThan(0);
    expect(MOBILE_JOYSTICK.deadZone).toBeLessThan(0.5);
    expect(MOBILE_JOYSTICK.travel).toBeLessThan(MOBILE_JOYSTICK.radius);
  });
});

describe('UI 触点登记（防止按钮点击穿透成攻击）', () => {
  function memoryRegistry() {
    const values = new Map<string, unknown>();
    return {
      get: (key: string) => values.get(key),
      set: (key: string, value: unknown) => values.set(key, value),
    };
  }

  it('登记后可消费一次，同 id 第二次不再命中', () => {
    const registry = memoryRegistry();
    markMobileUiPointer(registry, 2);
    expect(consumeMobileUiPointer(registry, 2)).toBe(true);
    expect(consumeMobileUiPointer(registry, 2)).toBe(false);
    expect(registry.get(MOBILE_UI_POINTER_KEY)).toEqual([]);
  });

  it('多个触点互不干扰，非法 id 不登记', () => {
    const registry = memoryRegistry();
    markMobileUiPointer(registry, 1);
    markMobileUiPointer(registry, 2);
    markMobileUiPointer(registry, 1);
    markMobileUiPointer(registry, Number.NaN);
    expect(registry.get(MOBILE_UI_POINTER_KEY)).toEqual([1, 2]);
    expect(consumeMobileUiPointer(registry, 1)).toBe(true);
    expect(consumeMobileUiPointer(registry, 3)).toBe(false);
  });

  it('清理后所有触点失效（场景重开/退出）', () => {
    const registry = memoryRegistry();
    markMobileUiPointer(registry, 1);
    clearMobileUiPointers(registry);
    expect(consumeMobileUiPointer(registry, 1)).toBe(false);
  });
});
