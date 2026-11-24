/**
 * 单层假 3D 墙的层次：地面 0 → 墙顶 1 → 墙脚阴影 2 → 墙朝南侧面 4。
 * 实体（敌人 9、玩家 10）始终高于墙面，因为玩家只可能站在墙的南侧，
 * 永远不可能出现在墙背后，所以墙体不需要反过来遮挡玩家。
 */
export const WALL_TOP_DEPTH = 1;
export const WALL_SHADOW_DEPTH = 2;
export const WALL_SIDE_DEPTH = 4;
/** 地图验收标记（Boss 场入口 / 补给点 / 治疗点 / 出生点）：高于墙面，低于实体。 */
export const MAP_MARKER_DEPTH = 6;
