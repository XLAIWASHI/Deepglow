/**
 * 移动端触控的共享契约（纯逻辑，不依赖 Phaser）。
 * UIScene 的摇杆写 registry，InputMap 每帧读取；GameScene 监听道具/交互按钮事件。
 * PC 键鼠路径不受影响：只有触控设备（或 ?touch=1）才创建移动控件。
 */

export interface MobileMoveVector {
  x: number;
  y: number;
}

export const MOBILE_MOVE_KEY = 'mobile.move';
export const MOBILE_ITEM_EVENT = 'mobile.itemButton';
export const MOBILE_INTERACT_EVENT = 'mobile.interact';
/** UIScene 触控控件在 pointerdown 时登记触点，GameScene 在 pointerup 时跳过该点的世界攻击。 */
export const MOBILE_UI_POINTER_KEY = 'mobile.uiPointers';

interface PointerRegistry {
  get(key: string): unknown;
  set(key: string, value: unknown): unknown;
}

/** UI 控件触点登记：只在本次按下到松开之间有效，防止按钮点击穿透成一次攻击。 */
export function markMobileUiPointer(registry: PointerRegistry, pointerId: number): void {
  if (!Number.isInteger(pointerId)) return;
  const current = registry.get(MOBILE_UI_POINTER_KEY);
  const ids = Array.isArray(current) ? current.filter((id): id is number => typeof id === 'number') : [];
  if (!ids.includes(pointerId)) ids.push(pointerId);
  registry.set(MOBILE_UI_POINTER_KEY, ids);
}

/** 取出并移除登记：返回 true 表示这次松手来自 UI 控件，不应触发世界攻击。 */
export function consumeMobileUiPointer(registry: PointerRegistry, pointerId: number): boolean {
  const current = registry.get(MOBILE_UI_POINTER_KEY);
  const ids = Array.isArray(current) ? current.filter((id): id is number => typeof id === 'number') : [];
  const index = ids.indexOf(pointerId);
  if (index < 0) return false;
  ids.splice(index, 1);
  registry.set(MOBILE_UI_POINTER_KEY, ids);
  return true;
}

export function clearMobileUiPointers(registry: PointerRegistry): void {
  registry.set(MOBILE_UI_POINTER_KEY, []);
}

/** 摇杆有效半径（逻辑像素）与死区（占半径比例）——工程值，按实机手感可调。 */
export const MOBILE_JOYSTICK = {
  radius: 58,
  travel: 40,
  deadZone: 0.18,
} as const;

/** 触控拖拽向量：死区内为零；向外按强度线性加速，满圈为单位向量。 */
export function joystickVector(
  dx: number,
  dy: number,
  radius: number = MOBILE_JOYSTICK.travel,
  deadZone: number = MOBILE_JOYSTICK.deadZone,
): MobileMoveVector {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || radius <= 0) return { x: 0, y: 0 };
  const distance = Math.hypot(dx, dy);
  const dead = Math.max(0, Math.min(0.95, deadZone)) * radius;
  if (distance <= dead) return { x: 0, y: 0 };
  const strength = Math.min(1, (distance - dead) / (radius - dead));
  return { x: (dx / distance) * strength, y: (dy / distance) * strength };
}

/** 防御 registry 中残留/手改的非法值；零向量返回 null，交给键盘回退。 */
export function readMobileMove(raw: unknown): MobileMoveVector | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.x !== 'number' || typeof value.y !== 'number') return null;
  if (!Number.isFinite(value.x) || !Number.isFinite(value.y)) return null;
  const length = Math.hypot(value.x, value.y);
  if (length < 1e-6) return null;
  if (length <= 1) return { x: value.x, y: value.y };
  return { x: value.x / length, y: value.y / length };
}

/**
 * 触控模式判定：显式 ?touch=1/0 优先，默认仅「粗指针＋有触点」的设备。
 * 桌面触屏笔记本（鼠标为 fine pointer）仍走 PC 键鼠布局。
 */
export function isTouchMode(): boolean {
  if (typeof window === 'undefined') return false;
  const query = new URLSearchParams(window.location.search).get('touch');
  if (query === '1') return true;
  if (query === '0') return false;
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarse && (navigator.maxTouchPoints ?? 0) > 0;
}
