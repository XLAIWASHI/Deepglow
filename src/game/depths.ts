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

/*
 * 1.2 画面准备（2026-11-27）：原先散在 GameScene / UIScene / SpriteFactory / CombatTarget /
 * gadgetConfig 的深度数字集中到这里。**数值与 1.1 现状完全一致，只换引用方式**；
 * 同深度对象仍按创建顺序叠放，所以画面不变。关键顺序由 tests/depths.test.ts 钉住。
 * 目前没有 Y 排序：同一层内谁后创建谁在上。
 */

/** 世界场景（GameScene）。地面瓦片与地面格的静态碰撞体。 */
export const GROUND_DEPTH = 0;
/** 1.2 水面 shader：在地面瓦片（0）之上、墙顶（1）与冰/墙脚阴影（2）之下；岸线软边盖在旁边的地面上。 */
export const WATER_SURFACE_DEPTH = 0.5;
/**
 * 1.2 第 6 步（瓦片 v2）的层级：地面叠层 0 → 水面 shader 0.5 → 点缀 0.6 / 浮萍 0.62 → 墙脚阴影 2 → 墙正面 4
 * → 物件/角色 Y 排序带 [9, 9.98] → 墙顶 10.5（盖住站在墙后的角色）→ 空中投掷物 11 与特效 12–13 → 光照 30–32。
 * v1（`?tiles=v1`）仍用上面的 1.1 层级，不进 Y 排序。
 */
export const TILE_DECAL_DEPTH = 0.6;
export const WATER_DECOR_DEPTH = 0.62;
export const Y_SORT_BASE_DEPTH = 9;
export const Y_SORT_SPAN = 0.98;
/** Y 排序按脚点世界 y 线性映射；4096px 覆盖 256×144 正式图（2304px）并留余量。 */
export const Y_SORT_RANGE_PX = 4096;
export const WALL_TOP_V2_DEPTH = 10.5;
/** 发光像素（ADD，×0.95）与墙顶亮边/苔边保底（ADD）：光照贴图（30）之上、核心光晕（31）之下，不被环境压暗。 */
export const TILE_EMISSIVE_DEPTH = 30.2;
/** 1.2 打磨 c：被墙顶盖住的交互物/敌人/出口/Boss 的描边剪影——光照之上（不被压暗）、墙顶亮边之下。 */
export const WALL_OCCLUSION_OUTLINE_DEPTH = 30.25;
export const WALL_RIM_DEPTH = 30.3;

/** 脚点 y → Y 排序带内的深度（越南越靠前）；越界钳到带内。 */
export function ySortDepth(footY: number): number {
  const t = Math.max(0, Math.min(1, footY / Y_SORT_RANGE_PX));
  return Y_SORT_BASE_DEPTH + t * Y_SORT_SPAN;
}

/** 冰面覆盖层（与 WALL_SHADOW_DEPTH 同为 2，按创建顺序叠放）。 */
export const ICE_OVERLAY_DEPTH = 2;
/** 油面覆盖层。 */
export const OIL_OVERLAY_DEPTH = 3;
/** 教学沙盒的场景物件（藤蔓/弹簧等）。 */
export const SANDBOX_OBJECT_DEPTH = 5;
/** 出口大门（Boss 死后显示）。与 MAP_MARKER_DEPTH 同为 6。 */
export const EXIT_GATE_DEPTH = 6;
/** 落地/放置的道具、掉落物、资源点水晶。 */
export const PLACED_DEPTH = 7;
/** 场上道具投影：PLACED_DEPTH − 1。 */
export const ITEM_SHADOW_DEPTH = PLACED_DEPTH - 1;
/** 投射器方向线、蒸汽、区域爆发圈与区域特效：PLACED_DEPTH + 1。 */
export const PLACED_OVERLAY_DEPTH = PLACED_DEPTH + 1;
/** 碎瓶特效：PLACED_DEPTH + 2。 */
export const SHATTER_EFFECT_DEPTH = PLACED_DEPTH + 2;
/** 拾取特效：PLACED_DEPTH + 3。 */
export const PICKUP_EFFECT_DEPTH = PLACED_DEPTH + 3;
/** Boss 招式预警图形。 */
export const BOSS_EFFECTS_DEPTH = 8;
/** CombatTarget 未指定深度时的默认值（训练靶等）。 */
export const COMBAT_TARGET_DEFAULT_DEPTH = 8;
/** CombatTarget 名字标签相对本体的偏移。 */
export const COMBAT_LABEL_DEPTH_OFFSET = 5;
/** 普通敌人。 */
export const ENEMY_DEPTH = 9;
/** 敌人预警提示层：ENEMY_DEPTH − 1。 */
export const ENEMY_TELEGRAPH_DEPTH = ENEMY_DEPTH - 1;
/** 玩家。 */
export const PLAYER_DEPTH = 10;
/** 空中的投掷物。 */
export const THROW_DEPTH = 11;
/** 抓钩绳：THROW_DEPTH + 1。 */
export const GRAPPLE_ROPE_DEPTH = THROW_DEPTH + 1;
/** 抓钩钩头：THROW_DEPTH + 2。 */
export const GRAPPLE_HOOK_DEPTH = THROW_DEPTH + 2;
/** Boss 本体。 */
export const BOSS_DEPTH = 12;
/** 手枪子弹。 */
export const BULLET_DEPTH = 12;
/** spawnEffect 未指定深度时的默认值（枪口火光、命中等）。 */
export const EFFECT_DEFAULT_DEPTH = 12;
/** Boss 死亡/转阶段爆发特效。 */
export const BOSS_BURST_EFFECT_DEPTH = 13;
/**
 * 1.2 光影：光照贴图（MULTIPLY）、核心光晕（ADD）、孢子都在所有世界实体之上、两段式指示层与 E 提示之下，
 * 所以指示线和交互提示保持原亮度、不被压暗。
 */
export const LIGHT_MAP_DEPTH = 30;
export const LIGHT_GLOW_DEPTH = 31;
export const SPORE_DEPTH = 32;
/** 两段式右键指示层（AIM_VISUALS.depth），文字 +1。 */
export const AIM_INDICATOR_DEPTH = 39;
/** 移动端右半屏点按/拖动攻击的临时方向线：在道具指示线之下、世界实体之上。 */
export const TOUCH_ATTACK_AIM_DEPTH = 38;
/** E 交互提示键帽，文字 +1。 */
export const INTERACT_MARKER_DEPTH = 40;

/**
 * UI 场景（UIScene）。UIScene 整体画在 GameScene 之上，这里只决定 UI 内部顺序。
 * 现状注意：HUD（30–33）比背包面板（20–25）高，背包打开时 HUD 仍在最上面。
 */
export const UI_DEPTH = {
  tutorialPanel: 18,
  inventoryOverlay: 20,
  inventoryPanel: 21,
  inventoryList: 22,
  inventoryText: 23,
  inventoryRecipe: 24,
  inventoryFront: 25,
  /** 1.2 D 轻量：小地图与 HUD 岩板（状态板/点数板/快捷栏岩架）在 HUD 图形之下。 */
  minimap: 28,
  hudBackdrop: 29,
  hudGraphics: 30,
  hudContent: 31,
  hudLabel: 32,
  interactPrompt: 33,
  /** 选中格晶簇、已锁定晶片与标签。 */
  hudOverlay: 34,
  bossBar: 40,
  bossBarText: 41,
  /** 移动端摇杆与功能按钮：在 HUD/Boss 条之上、地图/暂停/死亡/结算之下。 */
  mobileControls: 42,
  /** 1.2 大地图（M）：全屏压暗＋岩板地图，在 HUD/Boss 条之上、暂停/死亡/结算之下。 */
  mapOverlay: 46,
  mapPanel: 47,
  pauseOverlay: 50,
  pauseMenu: 51,
  deathOverlay: 60,
  deathPanel: 61,
  deathContent: 62,
  settlementOverlay: 70,
  settlementPanel: 71,
  restartHold: 80,
  restartHoldText: 81,
} as const;
