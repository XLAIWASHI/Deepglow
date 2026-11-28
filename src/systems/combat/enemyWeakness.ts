import type { EnemyAction, FormalEnemyId } from './enemyBehaviors';
import type { EnemyHitSource } from './enemyHitGate';
import { ENEMY_WEAKNESS_CONFIG, ICE_BLOCK_PHYSICS_CONFIG } from './combatConfig';

/**
 * M6/M7/M8（玩法与生态升级提案 §3，用户 §6 第 6 问裁定）：三种普通敌人弱点反应的纯逻辑判定。
 * 不依赖 Phaser；GameScene 负责喂入世界坐标/方向、调用 EnemyBrain.stun()、读取返回值决定是否扣血/弹开。
 */

export interface Vec2 {
  x: number;
  y: number;
}

function angleBetweenDeg(a: Vec2, b: Vec2): number {
  const lenA = Math.hypot(a.x, a.y);
  const lenB = Math.hypot(b.x, b.y);
  if (!Number.isFinite(lenA) || !Number.isFinite(lenB) || lenA === 0 || lenB === 0) return 180;
  const dot = (a.x * b.x + a.y * b.y) / (lenA * lenB);
  const clamped = Math.max(-1, Math.min(1, dot));
  return (Math.acos(clamped) * 180) / Math.PI;
}

/**
 * M6：甲虫正面弹开子弹。facing 是甲虫朝向（approach 时朝玩家方向、windup 时锁定的俯冲方向），
 * bulletDir 是子弹前进方向。子弹从正面打进来 == 子弹方向与「甲虫朝向的反方向」夹角在 frontHalfAngleDeg 内
 * （子弹正冲着甲虫的脸飞，即将撞上硬壳正面）。facing 为 null（没有朝向，如非甲虫/非 approach|windup）时不弹开。
 */
export function frontalDeflect(
  facing: Vec2 | null,
  bulletDir: Vec2,
  frontHalfAngleDeg: number = ENEMY_WEAKNESS_CONFIG.glow_beetle.frontHalfAngleDeg,
): boolean {
  if (!facing) return false;
  const opposingFacing = { x: -facing.x, y: -facing.y };
  return angleBetweenDeg(bulletDir, opposingFacing) <= frontHalfAngleDeg;
}

/**
 * M6：甲虫俯冲中撞墙/撞重物是否判定为翻倒。只有 dash 阶段才会翻倒；
 * approach/windup/recover/stunned 阶段撞墙或撞道具都不算（不改变现状）。
 */
export function crashStunDecision(
  action: EnemyAction,
  wallBlocked: boolean,
  itemMass: number | null,
  crashMinItemMass: number = ENEMY_WEAKNESS_CONFIG.glow_beetle.crashMinItemMass,
): boolean {
  if (action !== 'dash') return false;
  if (wallBlocked) return true;
  if (itemMass !== null && Number.isFinite(itemMass) && itemMass >= crashMinItemMass) return true;
  return false;
}

/**
 * 受击伤害的弱点倍率：
 * - M6：甲虫翻倒（stunned）期间受到伤害 ×stunnedDamageTaken，只对 glow_beetle 生效；
 * - M7：史莱姆（含桃金）受到 fire 伤害 ×fireWeakness，与 action 无关，只看 source。
 * 两条互不冲突（没有敌人同时是甲虫又是史莱姆），乘法合并返回单一倍率。
 */
export function stunnedDamageMultiplier(
  enemyId: FormalEnemyId,
  action: EnemyAction,
  source: EnemyHitSource = 'melee',
): number {
  let multiplier = 1;
  if (enemyId === 'glow_beetle' && action === 'stunned') multiplier *= ENEMY_WEAKNESS_CONFIG.glow_beetle.stunnedDamageTaken;
  if ((enemyId === 'green_slime' || enemyId === 'peach_slime') && source === 'fire') {
    multiplier *= ENEMY_WEAKNESS_CONFIG.green_slime.fireWeakness;
  }
  return multiplier;
}

/**
 * 元素交互通用化（2026-11-28）：冻结中的敌人是否表现为可推冰块——原本只认 green_slime/peach_slime，
 * 本轮泛化为所有正式敌人种类都返回 true（甲虫/蠕虫冻结时同样变冰块：不行动、无接触伤害、可受击、
 * 受冲量按滑动物理推进、撞墙超速碎裂、被爆炸直接碎裂）。
 *
 * 已排查确认不会与甲虫/蠕虫的专属状态冲突（详见 AI工作记忆.md 2026-11-28 "两个 bug 修复 + 元素
 * 交互通用化" 条）：
 * - 甲虫（glow_beetle）四个阶段在 `ENEMY_WINDOWS` 里全部 `hittable:true`，没有"不可受击"阶段，
 *   冻结在任何阶段都合法，不需要额外互斥规则。
 * - 蠕虫（burrowing_worm）的 `burrow`/`emerge` 两阶段 `hittable:false`，而冻结状态是通过 rule
 *   类效果（R03 cold_source → living）施加，GameScene.applyActorEffects 对 rule 效果已有统一的
 *   `enemyHitBlocked` 拦截（hittable===false 时整体不扣血/不上状态/不击退）——蠕虫在地下阶段本来
 *   就无法被冻结，不需要本函数再额外判断"地下不能冻"。
 * 参数签名保留 `enemyId`（加下划线表示当前未按种类分支，是为将来如果要再收窄范围留的扩展点，不是
 * 疏漏；与本项目 `pickBossArenaOilPool` 的 `_candidate` 命名惯例一致）。
 */
export function isIceBlockEnemy(_enemyId: FormalEnemyId): boolean {
  return true;
}

/**
 * 元素交互通用化：冻结时长倍率——只有史莱姆（含桃金）保留 ×1.5 的"水系生物"专属设定（提案原文、
 * 冲突 1.1 §6 第 6 问用户裁定都明确限定在史莱姆），不泛化到甲虫/蠕虫（它们变冰块但冻结时长不额外
 * 延长）。
 */
export function frozenDurationScaleFor(enemyId: FormalEnemyId): number {
  return enemyId === 'green_slime' || enemyId === 'peach_slime' ? ENEMY_WEAKNESS_CONFIG.green_slime.frozenDurationScale : 1;
}

/** 元素交互通用化：冰块物理参数——当前所有种类共享同一份配置（见 ICE_BLOCK_PHYSICS_CONFIG 注释）。 */
export function iceBlockPhysicsFor(_enemyId: FormalEnemyId): typeof ICE_BLOCK_PHYSICS_CONFIG {
  return ICE_BLOCK_PHYSICS_CONFIG;
}

export interface IceBlockVelocity {
  x: number;
  y: number;
}

/** 低于此速度（px/s）视为已停止，清零避免浮点抖动长期不归零（与 calculators.rollingStep 的停止门槛同量级）。 */
const ICE_BLOCK_STOP_SPEED = 4;

/**
 * M7：冰块滑动——每秒按 slideFriction 做指数衰减（与 `calculators.rollingStep` 同一手法，
 * 这里单独实现是因为那个函数操作标量速度＋地面摩擦乘数，这里要保留滑动方向）。
 */
export function iceBlockSlide(
  velocity: IceBlockVelocity,
  deltaMs: number,
  slideFrictionPerSecond: number = ENEMY_WEAKNESS_CONFIG.green_slime.slideFriction,
): IceBlockVelocity {
  const speed = Math.hypot(velocity.x, velocity.y);
  if (!Number.isFinite(speed) || speed <= 0) return { x: 0, y: 0 };
  const decay = Math.exp(-Math.max(0, slideFrictionPerSecond) * Math.max(0, deltaMs) / 1000);
  const next = speed * decay;
  if (next < ICE_BLOCK_STOP_SPEED) return { x: 0, y: 0 };
  return { x: (velocity.x / speed) * next, y: (velocity.y / speed) * next };
}

/** M7：冰块以 ≥shatterSpeed 撞墙，或被爆炸命中——碎裂直接死亡（记为环境击杀，走 M1 的 rule/eventId 判定）。 */
export function iceShatterOnWall(speed: number, shatterSpeed: number = ENEMY_WEAKNESS_CONFIG.green_slime.shatterSpeed): boolean {
  return Number.isFinite(speed) && speed >= shatterSpeed;
}

/**
 * M8：蠕虫地下移动/出土预警时被爆炸或道具落地冲击震出——只在 burrow/emerge 判定（已经可受击/爬行/翻倒时不重复震出）。
 * isBlast=true 走爆炸半径门槛；false 走落地冲量门槛（半径更小，还要求冲量达标）。
 */
export function quakeDecision(
  action: EnemyAction,
  distancePx: number,
  isBlast: boolean,
  landingImpulse = 0,
  config: { quakeRadiusPx: number; quakeLandingRadiusPx: number; quakeMinLandingImpulse: number } = ENEMY_WEAKNESS_CONFIG.burrowing_worm,
): boolean {
  if (action !== 'burrow' && action !== 'emerge') return false;
  if (!Number.isFinite(distancePx)) return false;
  if (isBlast) return distancePx <= config.quakeRadiusPx;
  return distancePx <= config.quakeLandingRadiusPx && landingImpulse >= config.quakeMinLandingImpulse;
}
