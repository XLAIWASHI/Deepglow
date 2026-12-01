import type { LayerOneMapConfig, NodeRole, SpecialCaveType } from './mapConfig';
import type { SeededRng } from './seededRandom';

/**
 * 特殊洞穴接口（预留，本轮不启用玩法）。
 *
 * 设计口径来自 `docs/地图生成设定.md`：特殊腔（精英怪房间、隐藏补给等）按**权重**随机抽取，
 * 而不是每图固定几间。本模块只提供「抽取 + 尺寸放大」这两件事：具体房间内容属于后续模块，
 * 需要新的玩法口径时必须先向用户确认，不能在这里顺手实现。
 */

/** 按权重在候选类型里抽取一个；没有匹配该角色的类型时返回 null。 */
export function pickSpecialCaveType(
  types: readonly SpecialCaveType[],
  role: NodeRole,
  rng: SeededRng,
): SpecialCaveType | null {
  const eligible = types.filter((type) => type.roles.includes(role) && type.weight > 0);
  if (eligible.length === 0) return null;
  const total = eligible.reduce((sum, type) => sum + type.weight, 0);
  let roll = rng.next() * total;
  for (const type of eligible) {
    roll -= type.weight;
    if (roll < 0) return type;
  }
  return eligible[eligible.length - 1] ?? null;
}

/** 特殊腔半径：按比例放大宿主节点半径，结果不小于宿主原半径（scale ≤ 1 时等于不变）。 */
export function scaledRadiusFor(special: SpecialCaveType, radiusTiles: number): number {
  return Math.max(radiusTiles, Math.round(radiusTiles * special.radiusScale));
}

/** 本张图允许出现的特殊腔数量上限（配置为 0 时整条链路等同关闭）。 */
export function specialCaveSlots(config: LayerOneMapConfig): number {
  if (config.nodes.specialCaves.length === 0) return 0;
  return Math.max(0, config.nodes.specialMax);
}
