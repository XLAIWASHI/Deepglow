/**
 * I16：E 键单一提示目标（正式设计 1.1 §4、§13#9）。纯逻辑，不依赖 Phaser。
 *
 * 规则：只看「在各自交互半径内、且执行一定会生效」的候选；距玩家脚点最近者优先，
 * 距离相同时出口优先；其余并列按种类顺序、再按 id 稳定决胜。
 * 场景每帧用同一函数算提示，按 E 时也用同一函数选目标，所以提示与实际触发一致；
 * 候选在加入前已排除「会静默失败」的情况，不会吞掉 E。
 * I18：E 不再用于投射器装填（设计 1.1 §4/§5.4），检查点 3 删除了过渡期的 'launcher' 候选种类。
 */

export type InteractionKind = 'exit' | 'loot' | 'item' | 'resource';

/** 并列时的稳定次序：出口最高（设计规定），其余为工程约定。 */
export const INTERACTION_KIND_ORDER: readonly InteractionKind[] = ['exit', 'loot', 'item', 'resource'];

/** 两个距离差不超过该值视为「距离相同」（像素）；浮点误差容差，不是新的玩法半径。 */
export const INTERACTION_TIE_EPSILON_PX = 1e-6;

export interface InteractionCandidate {
  readonly kind: InteractionKind;
  readonly id: string;
  readonly x: number;
  readonly y: number;
  /** 该候选自己的交互半径（像素，含边界）。 */
  readonly radiusPx: number;
  /** 提示文案，例如「拾取 火瓶」。 */
  readonly label: string;
}

export interface InteractionSelection {
  readonly candidate: InteractionCandidate;
  readonly distance: number;
}

export function compareInteraction(a: InteractionSelection, b: InteractionSelection): number {
  if (Math.abs(a.distance - b.distance) > INTERACTION_TIE_EPSILON_PX) return a.distance - b.distance;
  const kindDelta = INTERACTION_KIND_ORDER.indexOf(a.candidate.kind) - INTERACTION_KIND_ORDER.indexOf(b.candidate.kind);
  if (kindDelta !== 0) return kindDelta;
  return a.candidate.id < b.candidate.id ? -1 : a.candidate.id > b.candidate.id ? 1 : 0;
}

export function selectInteractionTarget(
  foot: { readonly x: number; readonly y: number },
  candidates: readonly InteractionCandidate[],
): InteractionSelection | null {
  let best: InteractionSelection | null = null;
  for (const candidate of candidates) {
    if (!Number.isFinite(candidate.x) || !Number.isFinite(candidate.y)) continue;
    const distance = Math.hypot(candidate.x - foot.x, candidate.y - foot.y);
    if (!(distance <= candidate.radiusPx)) continue;
    const selection = { candidate, distance };
    if (best === null || compareInteraction(selection, best) < 0) best = selection;
  }
  return best;
}
