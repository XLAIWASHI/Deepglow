/**
 * 检查点 4b（I26/I27）：敌人行为、Boss 招式形状/窗口与 Boss 场环境优势的集中工程值。
 *
 * 设计 1.1 §7 只规定了行为阶段（甲虫悬停蓄力→定向俯冲→恢复；史莱姆压缩预警→跳跃逼近→落地/恢复；
 * 蠕虫有提示的地下移动→出土预警→突袭→恢复）、预警/有效窗口/后摇必须存在且表现与伤害同步、
 * Boss 三招形状可辨识且预警与判定同形同位置、Boss 场至少一种组合有实际优势。
 * 下列时长、倍率、角度、伤害都是按「与设计最一致、最保守」选的工程值（不是设计定案），
 * 登记在 docs/实现问题清单.md §6「检查点 4b 选定的工程值」，可直接在此调参。
 * 速度、HP、接触伤害、索敌半径、接触间隔仍取生成数据 enemies.json；Boss 三招伤害/半径/时序仍取 bosses.json。
 */

export const ENEMY_BEHAVIOR_CONFIG = {
  /** 发光甲虫（flying）：接近→悬停蓄力（预警，原地，锁定俯冲方向）→定向俯冲→恢复。 */
  glowBeetle: {
    /** 接近阶段最长时长；进入 diveTriggerPx 内提前转悬停蓄力。沿用旧 chase 1400ms。 */
    approachMaxMs: 1_400,
    diveTriggerPx: 96,
    /** 悬停蓄力 450ms（沿用旧 windup）。 */
    windupMs: 450,
    /** M6（玩法与生态升级提案 §3 M6）：俯冲 500ms（原 350ms）、2.2 倍速——
     * 俯冲距离 = speed×diveSpeedMultiplier×diveMs ≈ 52×2.2×0.5 ≈ 57px（原约 40px），让「侧身躲开让它撞墙」可操作。 */
    diveMs: 500,
    diveSpeedMultiplier: 2.2,
    /** 恢复 800ms（沿用旧 recover）。 */
    recoverMs: 800,
  },
  /** 绿史莱姆/桃金史莱姆：压缩预警（原地）→跳跃逼近（空中）→落地→恢复。 */
  greenSlime: {
    squashMs: 450,
    hopMs: 500,
    /** 跳跃水平速度倍率；单跳最远 speed×倍率×hopMs，且不越过起跳时锁定的玩家脚点。 */
    hopSpeedMultiplier: 2.4,
    landMs: 150,
    recoverMs: 400,
  },
  /** 地下蠕虫：地下移动（地面有提示）→出土预警→突袭→恢复。 */
  burrowingWorm: {
    /** 地下移动最长时长（沿用旧 burrow 1600ms），进入 emergeTriggerPx 内提前出土预警。 */
    burrowMaxMs: 1_600,
    burrowSpeedMultiplier: 1.1,
    emergeTriggerPx: 40,
    /** 出土预警 450ms：原地、仍在地下（不可受击、无接触伤害），突袭方向在预警开始时锁定。 */
    emergeMs: 450,
    strikeMs: 300,
    strikeSpeedMultiplier: 2.4,
    /** 恢复 900ms：地面上、可受击、无接触伤害（给玩家的反击窗口）。 */
    recoverMs: 900,
  },
} as const;

/**
 * 各状态的「可受击 / 接触伤害」窗口（设计 §7：表现与伤害同步）。
 * - 甲虫：全程可受击（低空飞行）；只有俯冲造成接触伤害。
 * - 史莱姆：全程可受击；空中跳跃段不造成接触伤害，地面段（压缩/落地/恢复）造成接触伤害。
 * - 蠕虫：地下移动与出土预警不可受击、无接触伤害（精灵半透明＋地面提示）；突袭有接触伤害；恢复可受击无接触伤害。
 */
export const ENEMY_WINDOWS = {
  glow_beetle: {
    approach: { hittable: true, contact: false },
    windup: { hittable: true, contact: false },
    dash: { hittable: true, contact: true },
    recover: { hittable: true, contact: false },
    /** M6：撞墙/撞重物翻倒——原地、可受击、无接触伤害（受击伤害额外乘 ENEMY_WEAKNESS_CONFIG.glow_beetle.stunnedDamageTaken）。 */
    stunned: { hittable: true, contact: false },
  },
  green_slime: {
    squash: { hittable: true, contact: true },
    hop: { hittable: true, contact: false },
    land: { hittable: true, contact: true },
    recover: { hittable: true, contact: true },
  },
  burrowing_worm: {
    burrow: { hittable: false, contact: false },
    emerge: { hittable: false, contact: false },
    strike: { hittable: true, contact: true },
    recover: { hittable: true, contact: false },
    /** M8：被爆炸/落地冲击震出——强制出土、可受击、无接触伤害（这一下本身不扣血，之后的伤害正常）。 */
    stunned: { hittable: true, contact: false },
    /** M8：脚下浅水/湿地钻不进，改地面爬行——可受击、无接触伤害（到近处转 strike 才有接触伤害）。 */
    crawl: { hittable: true, contact: false },
  },
} as const;

/**
 * Boss 三招形状（I27）。三招的伤害、半径、预警/生效/恢复时长取 bosses.json；这里只定形状与命中窗口。
 * - slam 重拳震波：以 Boss 脚点为圆心的实心圆（半径 = radius_px）；生效窗口内任一帧脚点在圆内且无墙遮挡即命中。
 * - sweep 骨臂横扫：以 Boss 脚点为圆心、朝向在预警开始时锁定为 Boss→玩家的扇形（半张角 sweepHalfAngleDeg）；
 *   生效窗口内骨臂从起始边扫到终止边，只有已扫过的部分判定。
 * - spikes 地刺：预警开始时锁定玩家脚点为圆心（半径 = radius_px）；从锁定到钻出至少 spikesMinWarningMs，
 *   钻出后到生效窗口结束都判定；钻出时刻若超出生效窗口则取窗口结束前一刻。
 * 每招每次出手最多命中玩家一次；Boss 脚点/锁定点到玩家脚点有岩墙即不命中。
 */
export const BOSS_ATTACK_CONFIG = {
  sweepHalfAngleDeg: 75,
  /** true：从朝向的逆时针边扫到顺时针边（屏幕坐标 y 向下，角度递增为顺时针）。 */
  sweepClockwise: true,
  /**
   * 阶段 2（时间倍率 0.72）地刺预警只剩 468ms，玩家 120px/s 只能移动 56px，躲不出 58px 半径；
   * 设最短 600ms（可移动 72px）保证可躲。阶段 1 的 650ms 不受影响。
   */
  spikesMinWarningMs: 600,
} as const;

/** Boss 只在恢复阶段调整站位；预警/生效阶段原地，保证提示形状与实际判定一致。 */
export const BOSS_MOVEMENT_CONFIG = {
  recoverSpeedPxPerSecond: { 1: 36, 2: 46 },
  preferredDistancePx: 96,
  distanceDeadbandPx: 12,
  strafeSpeedScale: 0.55,
} as const;

/**
 * Boss 场环境优势（I27 / 设计 §7「例如可用油火/可燃环境持续伤害」）：火瓶火区（及其点燃的油面）对区内活体持续造成火焰伤害。
 * 生成规则表没有「火区伤害活体」规则（只有点燃可燃物），运行时以此执行，待数据迁移时补规则（I47）。
 * 统一友伤：玩家、普通敌人、Boss 都会受伤；同一目标在多个火区内也按 intervalMs 只结算一次；按 fire 伤害抗性削减；不隔墙。
 */
export const FIRE_HAZARD_CONFIG = {
  damagePerTick: 3,
  intervalMs: 500,
} as const;

/**
 * M5（玩法与生态升级提案 §3 M5 / 用户 §6 第 3 问裁定「20%，有破甲窗口」）：Boss 第二阶段骨甲。
 * 骨甲存在时 melee/projectile 伤害 ×weaponMultiplier，不扣耐久；rule/fire 全额扣 HP 且同样数值扣耐久；
 * 耐久归零进入硬直 staggerMs（行为脑暂停）与全伤窗口 brokenWindowMs，到期骨甲满耐久重生。
 */
export const BOSS_ARMOR_CONFIG = {
  weaponMultiplier: 0.2,
  armorMax: 40,
  staggerMs: 1_200,
  brokenWindowMs: 6_000,
} as const;

/**
 * M6/M7/M8（玩法与生态升级提案 §3 / 用户 §6 第 6 问裁定）：三种普通敌人的弱点反应集中工程值。
 * 本轮先落地 M6（glow_beetle）；green_slime（M7）、burrowing_worm（M8）字段在实施对应条目时补充。
 */
export const ENEMY_WEAKNESS_CONFIG = {
  glow_beetle: {
    frontHalfAngleDeg: 60,
    stunMs: 1_500,
    stunnedDamageTaken: 1.5,
    crashMinItemMass: 2,
  },
  /**
   * M7（史莱姆冻住成可推冰块、怕火）：`frozenDurationScale` 乘在史莱姆本身解析出的冻结时长上
   * （基准 `INTERACTION_PLACEHOLDERS.frozenDurationMs` 3400ms，含冰瓶等冷量换算后的结果，3400→5100ms）；
   * `pushImpulseScale` 乘在冰块受到的冲量换算速度上；`slideFriction` 是每秒速度衰减系数（复用
   * `calculators.rollingStep` 的指数衰减手法，不是新的物理模型）；`shatterSpeed`/`hitSpeed` 是像素/秒速度门槛。
   */
  green_slime: {
    frozenDurationScale: 1.5,
    pushImpulseScale: 4,
    slideFriction: 0.15,
    shatterSpeed: 120,
    hitSpeed: 60,
    fireWeakness: 2,
  },
  /**
   * M8（蠕虫：爆炸/落地冲击震出、浅水钻不进）：`quakeRadiusPx` 是爆炸震出半径；`quakeLandingRadiusPx`/
   * `quakeMinLandingImpulse` 是道具落地冲量震出的半径与门槛（§6.1 mass×|vz|，保龄球弹簧落地实测 480 远超门槛）；
   * `stunMs` 复用同一套 `EnemyBrain.stun()`；`crawlSpeedScale` 是钻不进时改地面爬行的速度倍率。
   * 湿地判定由场景的 `canBurrowAt` 回调接入；`crawlSpeedScale` 是钻不进时改地面爬行的速度倍率。
   */
  burrowing_worm: {
    quakeRadiusPx: 64,
    quakeLandingRadiusPx: 48,
    quakeMinLandingImpulse: 300,
    stunMs: 1_500,
    crawlSpeedScale: 0.7,
  },
} as const;

/**
 * 元素交互通用化（2026-11-28，用户要求"冻结多做一点交互"）：冻结泛化成所有正式敌人种类都能变
 * 可推冰块后，冰块本身的物理参数（推力/摩擦/碎裂速度）不再只挂在 green_slime 键下，拆成一份
 * 与种类无关的共享配置。数值直接沿用 M7 已验证的工程值（green_slime.pushImpulseScale/
 * slideFriction/shatterSpeed），不是重新设计——泛化只是让更多敌人复用同一套已验证机制，不是
 * 给每个敌人单独调参；`green_slime` 键下原字段保留不删（避免破坏既有引用/测试）。
 */
export const ICE_BLOCK_PHYSICS_CONFIG = {
  pushImpulseScale: 4,
  slideFriction: 0.15,
  shatterSpeed: 120,
} as const;

/**
 * 火遇冰蒸发（2026-11-28，用户要求"加火会蒸发"）：冻结中的敌人（冰块）受到 fire 来源伤害时，
 * 立即解冻并追加一次性蒸发伤害——不是直接击杀，是保守工程值，集中写在这里便于用户后续调整。
 */
export const ICE_FIRE_EVAPORATION_CONFIG = {
  bonusDamage: 4,
} as const;
