/**
 * 检查点 3（I17–I23）集中参数：两段式右键、投射器、抓钩、球/武器冲量、磁铁、斥力球、放置与弹簧。
 *
 * 全部为**工程值**（正式设计 1.1 §12 授权调参，非最终平衡），可直接在此调整并实玩确认；
 * 设计已定的规则（35% 世界流速、3×3 放置、投射器载荷清单、斥力推谁、磁铁到期留地）不在这里改。
 * 纯数据模块，不依赖 Phaser。
 */

import { AIM_INDICATOR_DEPTH } from '../../game/depths';

/** I17：两段式右键预备。慢动作比例沿用 DEMO_TIMING_CONFIG.rightClickSlowMotionScale（设计已定 35%）。 */
export const AIM_CONFIG = {
  /** 确认失败/无法进入预备时的原因提示停留时长（真实毫秒，工程值）。 */
  rejectHintMs: 900,
  /** 滚动类道具（球/磁铁/斥力球）指示线长度按「初速/摩擦」估算滚动距离后再截到第一堵墙；上限（像素，工程值）。 */
  rollingPreviewMaxPx: 320,
} as const;

/** 道具显示尺寸的集中工程值；世界炸弹缩放时同步碰撞半径，使用规则不变。 */
export const ITEM_VISUAL_CONFIG = {
  defaultHotbarIconPx: 26,
  hotbarIconPx: { bomb: 32 } as Readonly<Record<string, number>>,
  defaultWorldScale: 1,
  worldScale: { bomb: 1.25 } as Readonly<Record<string, number>>,
} as const;

/**
 * I17 视觉占位（2026-11-26 用户规则：外观不自行设计）。
 * 只用最朴素的程序化线框：1px 白线、无效时灰色、3×3 格细框；颜色/线型/透明度全部集中在这里，
 * 已登记到 docs/实现问题清单.md §6「待用户确认（视觉）」，主对话与用户商量后再替换。
 */
export const AIM_VISUALS = {
  /** 指示线（投掷/吸引/抓钩）。 */
  lineWidthPx: 1,
  validColor: 0xffffff,
  invalidColor: 0x8a8a8a,
  lineAlpha: 0.9,
  /** 线末端/最近阻挡处的小圆点半径（像素）。 */
  endMarkRadiusPx: 2,
  /** 3×3 放置格：普通格、悬停有效格、悬停无效格的细框。 */
  cellLineWidthPx: 1,
  cellColor: 0xffffff,
  cellAlpha: 0.35,
  cellHoverValidColor: 0xffffff,
  cellHoverInvalidColor: 0x8a8a8a,
  cellHoverAlpha: 0.95,
  /** 无效原因文字：沿用现有拾取飘字的程序文字样式（等宽 9px、深色描边）。 */
  reasonFontPx: 9,
  reasonColor: '#c8c8c8',
  reasonStroke: '#0b0d10',
  reasonOffsetY: -8,
  /** 指示层深度（高于道具与 E 标记之下的世界元素）。 */
  depth: AIM_INDICATOR_DEPTH,
  /** 投射器炮口方向：从中心沿炮口画一条细线。 */
  launcherLineLengthPx: 12,
  launcherLineWidthPx: 1,
  launcherLineColor: 0xffffff,
  launcherLineAlpha: 0.8,
} as const;

/** I18：投射器（设计 1.1 §5.4、§13#3）。 */
export const LAUNCHER_CONFIG = {
  /**
   * 可装填载荷（设计 1.1 §13#3 裁定：保龄球、斥力球、炸弹、磁铁），须为场上保留形态实例。
   * 生成数据里的 `capabilities.launchable` 来自旧 Excel（五种瓶子与未放置弹簧为 true、磁铁为 false），
   * 与 1.1 不符且 src/data 不能手改，运行时以本清单为准（I42，待数据迁移对齐）。
   */
  payloadItemIds: ['bowling_ball', 'repulsion_ball', 'bomb', 'magnet'] as readonly string[],
  /** 每次被玩家攻击拨动的最大转角（弧度，工程值）；方向按攻击传播方向的有符号转向，不是固定 +90°。 */
  turnStepRad: Math.PI / 4,
  /** 接触判定：投射器半径 + 载荷半径 + 该余量（像素）。 */
  contactPaddingPx: 2,
  /** 离开判定：距离超过「接触半径 + 该余量」才算离开，之后同一实例才允许再次触发。 */
  leaveMarginPx: 4,
  /** 同一投射器两次发射的最短间隔（世界毫秒）。 */
  launcherCooldownMs: 300,
  /** 同一载荷被任意投射器再次发射的最短间隔（世界毫秒）：防止双机关同帧循环。 */
  itemRefireMs: 400,
  /** 载荷未停稳前最多被连续发射的次数；停稳后清零。防止两台对射无限触发。 */
  maxChainWithoutRest: 4,
  /** 载荷须以至少该速度（px/s）进入接触才算「接触」；静止物不会因放置在旁边而被吞装。 */
  minArrivalSpeed: 20,
  /** 发射点在炮口外：投射器半径 + 载荷半径 + 该间隙（像素）。 */
  muzzleGapPx: 2,
  /** 发射速度回退值（数据 item_launcher.payload.launch_speed 优先）。 */
  fallbackLaunchSpeed: 360,
  /** 「按载荷需要进入空中态」：带这些标签的载荷以伪高度抛出（炸弹按落地冲量判定引爆，§5.7）。 */
  airborneTags: ['detonatable'] as readonly string[],
  airborneVerticalVelocity: 120,
  airborneGravity: 240,
  /** 投射器发射后的首个活体接触追加伤害；普通投掷不加成。 */
  impactBonusByItemId: { bowling_ball: 8 } as Readonly<Record<string, number>>,
} as const;

/** I19：抓钩（设计 1.1 §5.6）。 */
export const GRAPPLE_CONFIG = {
  /** 射程回退值（数据 grapple_hook.use.range_px 优先）。 */
  fallbackRangePx: 192,
  /** 钩中道具时道具停在玩家身前：玩家半径 + 道具半径 + 该间隙（像素）。 */
  itemGapPx: 2,
  /** 钩中地形时玩家停在墙前：与墙保持的余量（像素）。 */
  wallStandoffPx: 1,
  /** 从墙面向玩家回退寻找安全可站点的步长（像素）。 */
  standSearchStepPx: 2,
  /** 位移小于该值视为「已足够近」，不拉动（像素）。 */
  minPullPx: 6,
  /** 拉动速度（px/s，世界时间）与最长持续（世界毫秒）；被墙挡住提前停止。 */
  pullSpeed: 360,
  maxPullMs: 900,
  /** 抓取射线与道具的命中半径余量（像素）。 */
  itemHitPaddingPx: 2,
} as const;

/** I20 / I38：保龄球反弹与武器冲量（设计 1.1 §5.3、§6.1）。 */
export const BALL_CONFIG = {
  /** 墙面反弹系数取道具 restitution，上限为该值（工程值；旧实现压到 0.6）。 */
  maxWallRestitution: 0.85,
  /** 手枪子弹/刀对可移动道具的冲量 = 武器 attack.impulse × 该倍率（数据 impulse 30/60 只够推动 7–15px/s）。 */
  weaponItemImpulseScale: 8,
  /** 子弹扫掠：与道具的命中半径 = 道具半径 + 该值（像素）。 */
  bulletItemPaddingPx: 2,
} as const;

/** I21：磁铁（设计 1.1 §5.5、§13#4）。 */
export const MAGNET_CONFIG = {
  /** 吸引半径回退值（数据 magnet.payload.radius_px 优先）。 */
  fallbackRadiusPx: 96,
  /** 吸引强度：加速度 = strength × (1 − d/r) / mass（px/s²·质量，工程值）。 */
  strength: 2400,
  /** 场内阻力：每秒速度按 exp(−drag·dt) 衰减，防止震荡与无限加速。 */
  dragPerSecond: 1.5,
  /** 被吸物在场内的速度上限（px/s）。 */
  maxSpeed: 140,
  /** 距磁铁中心不超过该值即捕获：停止、锁定，不自动收入背包（沿用 INTERACTION_PLACEHOLDERS.captureRadiusPx=20）。 */
  captureRadiusPx: 20,
  /** 停稳开始吸引后的寿命（世界毫秒）；到期停止吸引、留在原地可 E 回收（§13#4）。 */
  lifetimeMs: 15000,
} as const;

/** I21：斥力球（设计 1.1 §5.5、§13#5）。 */
export const REPULSION_CONFIG = {
  /** 斥力半径（工程值；R21 limits.max_radius_px=96 仍会截断）。 */
  radiusPx: 64,
  /** 冲量回退值（数据 repulsion_ball.payload.radial_impulse 优先）。 */
  fallbackImpulse: 360,
} as const;

/**
 * I21/I23：角色（玩家/敌人/Boss）受区域冲量（斥力、爆炸、风）推动的统一口径（设计 1.1 §5.5、§13#5）。
 * 速度 = 冲量 / 角色质量，在该持续时间内叠加到行为速度上，由 Arcade 与墙体碰撞（不穿墙、不卡墙）。
 * 沿用检查点 1 前的 180ms（工程值）。
 */
export const ACTOR_PUSH_CONFIG = {
  knockbackMs: 180,
} as const;

/** I22：放置（设计 1.1 §5.7、§12 已定 3×3）。 */
export const PLACEMENT_CONFIG = {
  /** 以玩家所在格为中心的切比雪夫半径（1 = 3×3，设计已定）。 */
  rangeTiles: 1,
} as const;
