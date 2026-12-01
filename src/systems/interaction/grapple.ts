/**
 * I19：抓钩（正式设计 1.1 §5.6）。纯逻辑，不依赖 Phaser。
 *
 * - 沿瞄准射线先命中最近的有效道具或地形（墙/固定机关）；**本版不抓敌人**（候选里不含角色）。
 * - 命中可移动道具：把道具拉到玩家身前、不与玩家重叠；已经足够近时不反向拉远。
 * - 命中地形：把玩家拉到墙前、且完整碰撞体可站的位置；找不到安全落点则失败，不瞬移穿墙、不塞进墙里。
 * - 射线被墙截断：墙后的道具不可命中（指示线也只画到墙）。
 */
import { GRAPPLE_CONFIG } from './gadgetConfig';

export interface GrappleVec {
  readonly x: number;
  readonly y: number;
}

export interface GrappleCandidate {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
  /** true：可移动、可抓的道具（拉道具）；false：固定机关/锚点（当作地形，拉玩家）。 */
  readonly movable: boolean;
}

/** 玩家脚点为原点的碰撞体偏移（像素）。 */
export interface GrappleBodyBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface GrappleQuery {
  /** 沿方向到第一堵墙的距离（只看墙/越界）。 */
  raycast(start: GrappleVec, direction: GrappleVec, maxLength: number): { readonly distance: number; readonly blocked: boolean };
  /** 玩家完整碰撞体放在该脚点是否不与墙/不可走格重叠。 */
  isStandable(foot: GrappleVec): boolean;
  /** 道具能否停在该点（可行走地面，非墙/深水）。 */
  isItemSpot(point: GrappleVec): boolean;
}

export interface GrappleOptions {
  readonly itemGapPx?: number;
  readonly wallStandoffPx?: number;
  readonly standSearchStepPx?: number;
  readonly minPullPx?: number;
  readonly itemHitPaddingPx?: number;
}

export type GrappleFailure = 'no_target' | 'no_safe_spot' | 'already_near' | 'invalid_aim';

export type GrappleResult =
  | {
      readonly kind: 'item';
      readonly targetId: string;
      readonly hitPoint: GrappleVec;
      readonly hitDistance: number;
      /** 道具的终点（玩家身前）。 */
      readonly destination: GrappleVec;
    }
  | {
      readonly kind: 'terrain';
      /** 命中的固定机关 id；墙为 null。 */
      readonly anchorId: string | null;
      readonly hitPoint: GrappleVec;
      readonly hitDistance: number;
      /** 玩家脚点终点。 */
      readonly destination: GrappleVec;
    }
  | {
      readonly kind: 'fail';
      readonly reason: GrappleFailure;
      /** 射线终点（命中处或射程末端），供指示线显示。 */
      readonly hitPoint: GrappleVec;
    };

export const GRAPPLE_REASON_TEXT: Readonly<Record<GrappleFailure, string>> = {
  no_target: '射程内没有可抓的道具或墙',
  no_safe_spot: '没有安全落点',
  already_near: '已经足够近',
  invalid_aim: '瞄准方向无效',
};

/** 射线进入圆的距离；不相交返回 null。起点在圆内返回 0。 */
export function rayCircleEntry(
  origin: GrappleVec,
  direction: GrappleVec,
  center: GrappleVec,
  radius: number,
): number | null {
  const ox = center.x - origin.x;
  const oy = center.y - origin.y;
  const along = ox * direction.x + oy * direction.y;
  const perpSq = ox * ox + oy * oy - along * along;
  const radiusSq = radius * radius;
  if (ox * ox + oy * oy <= radiusSq) return 0;
  if (along <= 0 || perpSq > radiusSq) return null;
  return along - Math.sqrt(Math.max(0, radiusSq - perpSq));
}

/** 碰撞体沿方向的最远伸出量（脚点为原点）。 */
export function bodyExtentAlong(box: GrappleBodyBox, direction: GrappleVec): number {
  const xs = [box.left, box.left + box.width];
  const ys = [box.top, box.top + box.height];
  let best = 0;
  for (const x of xs) for (const y of ys) best = Math.max(best, x * direction.x + y * direction.y);
  return best;
}

export function resolveGrapple(
  origin: GrappleVec,
  aim: GrappleVec,
  rangePx: number,
  candidates: readonly GrappleCandidate[],
  body: GrappleBodyBox,
  query: GrappleQuery,
  options: GrappleOptions = {},
): GrappleResult {
  const itemGap = options.itemGapPx ?? GRAPPLE_CONFIG.itemGapPx;
  const standoff = options.wallStandoffPx ?? GRAPPLE_CONFIG.wallStandoffPx;
  const step = Math.max(0.5, options.standSearchStepPx ?? GRAPPLE_CONFIG.standSearchStepPx);
  const minPull = options.minPullPx ?? GRAPPLE_CONFIG.minPullPx;
  const padding = options.itemHitPaddingPx ?? GRAPPLE_CONFIG.itemHitPaddingPx;
  const length = Math.hypot(aim.x, aim.y);
  if (!Number.isFinite(length) || length === 0 || !(rangePx > 0)) {
    return { kind: 'fail', reason: 'invalid_aim', hitPoint: origin };
  }
  const dir = { x: aim.x / length, y: aim.y / length };
  const at = (distance: number): GrappleVec => ({ x: origin.x + dir.x * distance, y: origin.y + dir.y * distance });
  const wall = query.raycast(origin, dir, rangePx);
  const limit = wall.blocked ? wall.distance : rangePx;

  let nearest: { candidate: GrappleCandidate; distance: number } | null = null;
  for (const candidate of candidates) {
    const entry = rayCircleEntry(origin, dir, candidate, candidate.radiusPx + padding);
    if (entry === null || entry > limit) continue;
    if (!nearest || entry < nearest.distance || (entry === nearest.distance && candidate.id < nearest.candidate.id)) {
      nearest = { candidate, distance: entry };
    }
  }

  const halfWidth = Math.max(body.width, body.height) / 2;
  if (nearest?.candidate.movable) {
    const target = nearest.candidate;
    const keep = halfWidth + target.radiusPx + itemGap;
    const current = Math.hypot(target.x - origin.x, target.y - origin.y);
    if (current <= keep + minPull) return { kind: 'fail', reason: 'already_near', hitPoint: at(nearest.distance) };
    const destination = at(keep);
    if (!query.isItemSpot(destination)) return { kind: 'fail', reason: 'no_safe_spot', hitPoint: at(nearest.distance) };
    return { kind: 'item', targetId: target.id, hitPoint: at(nearest.distance), hitDistance: nearest.distance, destination };
  }

  const anchorId = nearest ? nearest.candidate.id : null;
  const hitDistance = nearest ? nearest.distance : wall.blocked ? wall.distance : null;
  if (hitDistance === null) return { kind: 'fail', reason: 'no_target', hitPoint: at(rangePx) };
  const hitPoint = at(hitDistance);
  const extent = bodyExtentAlong(body, dir);
  // 固定机关的命中距离已是其外缘，墙为墙面：都减去碰撞体沿射线的伸出量与余量，保证停在前方不重叠。
  let distance = hitDistance - standoff - extent;
  if (distance < minPull) return { kind: 'fail', reason: 'already_near', hitPoint };
  while (distance >= minPull) {
    const foot = at(distance);
    if (query.isStandable(foot)) {
      return { kind: 'terrain', anchorId, hitPoint, hitDistance, destination: foot };
    }
    distance -= step;
  }
  return { kind: 'fail', reason: 'no_safe_spot', hitPoint };
}
