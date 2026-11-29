/**
 * I18：投射器（正式设计 1.1 §5.4、§13#3）。纯逻辑，不依赖 Phaser。
 *
 * - 放置后为固定机关；只有玩家左键攻击（手枪/刀）能拨动炮口。
 * - 拨向：炮口沿攻击传播方向被「拨过去」——朝攻击方向做有符号转向，单次不超过 turnStepRad；
 *   从右向左打（攻击方向朝左），炮口向左侧偏；不是无论来向都固定 +90°。
 * - 场上保留形态、且在载荷清单内的实例接触即自动装填并立即发射；同一次接触只发射一次，
 *   载荷离开后才能再次触发；不设时间冷却，同一载荷每模拟帧最多发射一次，未停稳连发上限防止无限循环。
 */
import { LAUNCHER_CONFIG } from './gadgetConfig';

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

const EPSILON = 1e-9;

/** 角度规范到 (−π, π]。 */
export function normalizeAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  let value = angle % (Math.PI * 2);
  if (value <= -Math.PI) value += Math.PI * 2;
  if (value > Math.PI) value -= Math.PI * 2;
  return value;
}

/**
 * 被攻击后的炮口角度。
 * @param currentAngle 当前炮口角度（弧度，屏幕坐标 y 向下，0 = 向右）
 * @param attackDirection 攻击传播方向（子弹速度方向 / 刀的挥砍方向），不必归一化
 * @param stepRad 单次最大转角
 * @param leverOffset 命中点相对投射器中心的偏移；仅在攻击与炮口正好反向（无法判断左右）时决定转向
 */
export function deflectLauncherAngle(
  currentAngle: number,
  attackDirection: Vec2,
  stepRad: number = LAUNCHER_CONFIG.turnStepRad,
  leverOffset: Vec2 = { x: 0, y: 0 },
): number {
  const length = Math.hypot(attackDirection.x, attackDirection.y);
  if (!Number.isFinite(length) || length < EPSILON) return normalizeAngle(currentAngle);
  const ax = attackDirection.x / length;
  const ay = attackDirection.y / length;
  const mx = Math.cos(currentAngle);
  const my = Math.sin(currentAngle);
  const cross = mx * ay - my * ax;
  const dot = mx * ax + my * ay;
  const between = Math.atan2(cross, dot);
  const step = Math.max(0, stepRad);
  if (Math.abs(between) < 1e-6) return normalizeAngle(currentAngle);
  let sign = Math.sign(between);
  if (Math.abs(Math.abs(between) - Math.PI) < 1e-6) {
    // 迎着炮口正打：左右无法由方向判断，按命中点的杠杆方向（r × F）决定；仍不明确时取正向。
    const torque = leverOffset.x * ay - leverOffset.y * ax;
    sign = torque < -EPSILON ? -1 : 1;
  }
  return normalizeAngle(currentAngle + sign * Math.min(step, Math.abs(between)));
}

export function launcherDirection(angle: number): Vec2 {
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

/**
 * 放置时的初始炮口：吸附到最近的网格正方向（右/下/左/上），不再保留 45° 斜角。
 * 方向来自「玩家脚点 → 放置格中心」；对角线时按主导轴决定，完全重合则朝右。
 */
export function cardinalLauncherAngle(direction: Vec2): number {
  if (!Number.isFinite(direction.x) || !Number.isFinite(direction.y)) return 0;
  if (Math.abs(direction.x) >= Math.abs(direction.y)) return direction.x < 0 ? Math.PI : 0;
  return direction.y < 0 ? -Math.PI / 2 : Math.PI / 2;
}

/** 载荷是否可装填：只看设计 1.1 §13#3 的清单（保龄球、斥力球、炸弹、磁铁）。 */
export function isLauncherPayload(itemId: string, payloadItemIds: readonly string[] = LAUNCHER_CONFIG.payloadItemIds): boolean {
  return payloadItemIds.includes(itemId);
}

/** 投射器成功发射时授予的接触增伤；未登记载荷为 0。 */
export function launcherImpactDamageBonus(itemId: string): number {
  const bonus = LAUNCHER_CONFIG.impactBonusByItemId[itemId];
  return typeof bonus === 'number' && Number.isFinite(bonus) && bonus > 0 ? bonus : 0;
}

export interface LauncherContactOptions {
  readonly leaveMarginPx?: number;
  readonly maxChainWithoutRest?: number;
  readonly minArrivalSpeed?: number;
}

export type LauncherContactDecision =
  | 'fire'
  | 'outside'
  | 'same_contact'
  | 'too_slow'
  | 'same_frame'
  | 'chain_limit';

/**
 * 接触去重：按（投射器, 载荷实例）记录「是否在接触中」。进入接触时判定一次；
 * 无论这次是否发射，载荷都要先离开（距离 > 接触半径 + 离开余量）才会再判定。
 */
export class LauncherContactGate {
  private readonly inside = new Set<string>();
  private readonly itemFiredAt = new Map<string, number>();
  private readonly chain = new Map<string, number>();
  private readonly leaveMarginPx: number;
  private readonly maxChain: number;
  private readonly minArrivalSpeed: number;

  constructor(options: LauncherContactOptions = {}) {
    this.leaveMarginPx = options.leaveMarginPx ?? LAUNCHER_CONFIG.leaveMarginPx;
    this.maxChain = options.maxChainWithoutRest ?? LAUNCHER_CONFIG.maxChainWithoutRest;
    this.minArrivalSpeed = options.minArrivalSpeed ?? LAUNCHER_CONFIG.minArrivalSpeed;
  }

  private key(launcherId: string, itemId: string): string {
    return `${launcherId}|${itemId}`;
  }

  /**
   * 每帧对每个（投射器, 候选载荷）调用。返回 'fire' 只表示允许发射；调用方真正发射成功后必须调用 commit，
   * 发射落点被墙/边界挡住则不 commit（载荷保持原样，仍需离开后才再判定，不会每帧重试）。
   * 低速进入不会占用接触记录，但离开判定仍执行，避免撞停后永久卡在 same_contact。
   */
  observe(
    launcherId: string,
    itemId: string,
    distance: number,
    contactRadius: number,
    nowMs: number,
    arrivalSpeed = Number.POSITIVE_INFINITY,
  ): LauncherContactDecision {
    const key = this.key(launcherId, itemId);
    if (distance > contactRadius + this.leaveMarginPx) {
      this.inside.delete(key);
      return 'outside';
    }
    if (this.inside.has(key)) return 'same_contact';
    if (distance > contactRadius) return 'outside';
    if (arrivalSpeed < this.minArrivalSpeed) return 'too_slow';
    // 同一载荷同一帧最多被一台机关发射；本帧被别的机关抢先时不记接触，下一帧仍可接手。
    if (this.itemFiredAt.get(itemId) === nowMs) return 'same_frame';
    this.inside.add(key);
    if ((this.chain.get(itemId) ?? 0) >= this.maxChain) return 'chain_limit';
    return 'fire';
  }

  /** 发射成功：记录载荷的发射帧，累加未停稳连发计数。 */
  commit(itemId: string, nowMs: number): void {
    this.itemFiredAt.set(itemId, nowMs);
    this.chain.set(itemId, (this.chain.get(itemId) ?? 0) + 1);
  }

  lastItemFiredAt(itemId: string): number | undefined {
    return this.itemFiredAt.get(itemId);
  }

  /** 载荷停稳：清零连发计数。 */
  rested(itemId: string): void {
    this.chain.delete(itemId);
  }

  chainOf(itemId: string): number {
    return this.chain.get(itemId) ?? 0;
  }

  /** 实例被回收/消耗/销毁时清理记录，避免 id 复用残留。 */
  forget(id: string): void {
    for (const key of [...this.inside]) {
      const [launcherId, itemId] = key.split('|');
      if (launcherId === id || itemId === id) this.inside.delete(key);
    }
    this.itemFiredAt.delete(id);
    this.chain.delete(id);
  }

  reset(): void {
    this.inside.clear();
    this.itemFiredAt.clear();
    this.chain.clear();
  }
}
