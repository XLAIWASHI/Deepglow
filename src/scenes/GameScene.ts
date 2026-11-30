import Phaser from 'phaser';
import { ASSET_FILES } from '../assets/AssetLoader';
import { animationKeyFor } from '../assets/animations';
import { buildMinimapTerrain } from '../game/ui/minimap';
import { renderCapsOf } from '../game/renderCaps';
import { glowKindForFluorescentFrame, LIGHTING_PROFILE_V2, LIGHTING_V2, type LightSource } from '../game/lighting/lightingConfig';
import { LightingLayer } from '../world/LightingLayer';
import { createTerrainV2Layer, terrainV2TexturesReady, type TerrainV2Layer } from '../world/TerrainV2Layer';
import { tilesModeOf } from '../game/tilesMode';
import type { ProtectedZone } from '../systems/map/tilesV2';
import { WaterSurface } from '../world/WaterSurface';
import { WallTopFade } from '../world/WallTopFade';
import { waterDebugViewOf, type WaterMover } from '../game/water/waterSurface';
import { PlayerController } from '../entities/player/PlayerController';
import { resolveActiveMap, type ActiveMap } from '../game/activeMap';
import { BACKGROUND_COLOR } from '../game/config';
import { EFFECT_VISUAL_CONFIG } from '../game/effectVisuals';
import { isDebugEnabled, isDebugOverlayEnabled } from '../game/debug';
import {
  BOSS_BURST_EFFECT_DEPTH,
  BOSS_DEPTH,
  BOSS_EFFECTS_DEPTH,
  BULLET_DEPTH,
  EFFECT_DEFAULT_DEPTH,
  ENEMY_DEPTH,
  ENEMY_TELEGRAPH_DEPTH,
  EXIT_GATE_DEPTH,
  GRAPPLE_HOOK_DEPTH,
  GRAPPLE_ROPE_DEPTH,
  ICE_OVERLAY_DEPTH,
  INTERACT_MARKER_DEPTH,
  ITEM_SHADOW_DEPTH,
  MAP_MARKER_DEPTH,
  OIL_OVERLAY_DEPTH,
  PICKUP_EFFECT_DEPTH,
  PLACED_DEPTH,
  PLACED_OVERLAY_DEPTH,
  SANDBOX_OBJECT_DEPTH,
  SHATTER_EFFECT_DEPTH,
  THROW_DEPTH,
  TOUCH_ATTACK_AIM_DEPTH,
  ySortDepth,
} from '../game/depths';
import { ITEM_CATALOG, WEAPON_CATALOG } from '../game/inventory/defaultInventory';
import { RunState } from '../game/RunState';
import { DROP_CONFIG, stackLimitOf, type DropSource } from '../game/progression/economyConfig';
import { SPECIAL_DROPS } from '../game/progression/specialDrop';
import {
  PEACH_FORM,
  peachFormActive,
  peachRingRadiusPx,
  peachRingTouches,
} from '../game/progression/peachForm';
import { PEACH_FORM_VISUAL } from '../game/progression/demoConfig';
import {
  TUTORIAL_CONFIG,
  TutorialCourse,
  emptyTutorialCounters,
  tutorialResupply,
  type TutorialCounters,
  type TutorialSnapshot,
} from '../game/tutorial/tutorialCourse';
import { LootRoller, pickDropTile, tileKey, type TileCoord } from '../game/progression/loot';
import {
  selectInteractionTarget,
  type InteractionCandidate,
  type InteractionSelection,
} from '../game/interaction/interactionTarget';
import {
  AIM_CANCEL_EVENT,
  AimPreparation,
  throwBlockDistance,
  throwPreviewDistance,
  aimEntryRejection,
  aimModeOf,
  type AimCancelReason,
  type AimLock,
} from '../game/interaction/aimPreparation';
import { cameraBoundsFor, CHARACTER_SCALE, LOGICAL_WIDTH, TILE_SIZE, tileIndexOf, WORLD_CAMERA_ZOOM } from '../game/scaling';
import {
  MOBILE_INTERACT_EVENT,
  MOBILE_ITEM_EVENT,
  clearMobileUiPointers,
  consumeMobileUiPointer,
  isTouchMode,
} from '../systems/input/mobileInput';
import {
  AttackCooldown,
  HitOnce,
  MELEE_HALF_ANGLE_DEGREES,
  isBeyondRange,
  isWithinMeleeArc,
  normalizeAimVector,
  type Vector2,
} from '../systems/combat/attack';
import { activeActorStatuses, type ActorStatusTimestamps } from '../systems/combat/actorStatus';
import {
  resistanceProfile,
  resistedDamage,
  resolveStatusApplication,
  type ResistanceProfile,
} from '../systems/combat/resistance';
import { CombatTarget } from '../systems/combat/CombatTarget';
import {
  BossBrain,
  bossCombatConfigFromDefinition,
  bossRecoveryVelocity,
  type BossAttack,
  type BossCombatConfig,
} from '../systems/combat/bossBrain';
import { EnemyBrain, type EnemyBrainSnapshot, type FormalEnemyId } from '../systems/combat/enemyBehaviors';
import {
  bossHitCoverage,
  bossHitOpensAtMs,
  describeBossShape,
  lockBossAttackShape,
  pointInBossShape,
  type BossAttackShape,
  type BossAttackTiming,
} from '../systems/combat/bossAttackShapes';
import { FireHazardGate, type HazardActor } from '../systems/combat/environmentHazard';
import { enemyHitDecision, type EnemyHitSource } from '../systems/combat/enemyHitGate';
import { ENEMY_BEHAVIOR_CONFIG } from '../systems/combat/combatConfig';
import { FIRE_HAZARD_CONFIG } from '../systems/combat/combatConfig';
import { BOSS_ARMOR_CONFIG } from '../systems/combat/combatConfig';
import { BossArmor } from '../systems/combat/bossArmor';
import { ENEMY_WEAKNESS_CONFIG, ICE_BLOCK_PHYSICS_CONFIG, ICE_FIRE_EVAPORATION_CONFIG } from '../systems/combat/combatConfig';
import {
  crashStunDecision,
  frozenDurationScaleFor,
  frontalDeflect,
  iceBlockSlide,
  iceBlockPhysicsFor,
  iceShatterOnWall,
  isIceBlockEnemy,
  quakeDecision,
  stunnedDamageMultiplier,
} from '../systems/combat/enemyWeakness';
import { EnemyNavigator } from '../systems/combat/enemyNavigation';
import {
  directionalEffectRotation,
  muzzlePoint,
  projectileDirectionFromMuzzle,
  slashPoint,
  SLASH_ARC_BASE_ANGLE,
} from '../systems/combat/effectGeometry';
import {
  ContactAttackGate,
  ENEMY_PLACEHOLDERS,
  chaseVelocityFor,
  enemyAnimationIds,
  type EnemyPlaceholderConfig,
} from '../systems/combat/enemyRoster';
import { InputMap } from '../systems/input/InputMap';
import { AudioDirector } from '../systems/audio/AudioDirector';
import {
  INTERACTION_PLACEHOLDERS,
  effectiveMass,
  impactImpulse,
  normalApproachSpeed,
  payloadBudget,
  rollingStep,
} from '../systems/interaction/calculators';
import { heightAtRest, launchHeight, stepHeightWithImpact, type HeightState } from '../systems/interaction/height';
import {
  ACTOR_PUSH_CONFIG,
  AIM_CONFIG,
  AIM_VISUALS,
  BALL_CONFIG,
  GRAPPLE_CONFIG,
  ITEM_VISUAL_CONFIG,
  LAUNCHER_CONFIG,
  MAGNET_CONFIG,
  REPULSION_CONFIG,
} from '../systems/interaction/gadgetConfig';
import {
  PLACEMENT_REASON_TEXT,
  placementCells,
  validatePlacement,
  type PlacementResult,
  type PlacementTerrain,
  type PlacementTile,
} from '../systems/interaction/placement';
import {
  LauncherContactGate,
  cardinalLauncherAngle,
  deflectLauncherAngle,
  isLauncherPayload,
  launcherDirection,
  launcherImpactDamageBonus,
} from '../systems/interaction/launcher';
import {
  GRAPPLE_REASON_TEXT,
  resolveGrapple,
  type GrappleBodyBox,
  type GrappleCandidate,
  type GrappleResult,
} from '../systems/interaction/grapple';
import { magnetActive, magnetPullStep } from '../systems/interaction/magnetism';
import { matchingRules, ruleLimit } from '../systems/interaction/ruleEngine';
import type { InteractionEntity } from '../systems/interaction/selector';
import { SurfaceGrid, type SurfaceChange } from '../systems/interaction/surfaceGrid';
import { OilFireField, type OilFireHazardZone } from '../systems/interaction/oilFire';
import { ObjectFireSpreadField, type FlammableObjectSnapshot } from '../systems/interaction/objectFireSpread';
import { ECOLOGY_REACTION_CONFIG } from '../systems/interaction/ecologyConfig';
import type { TileCoord as SurfaceTileCoord } from '../systems/interaction/surfaceGrid';
import {
  InteractionWorld,
  actorInteractionEntity,
  itemInteractionEntity,
  objectInteractionEntity,
  resolveActorRuleEffects,
  type ActorRuleEffect,
  type ObjectPlacement,
  type FireZone,
} from '../systems/interaction/world';
import { TerrainGrid } from '../systems/map/TerrainGrid';
import { hasPixelLineOfSight, raycastWalls } from '../systems/map/lineOfSight';
import { getThemeAt, type EcologicalTheme } from '../systems/map/themeDistribution';
import type { WalkabilitySource } from '../systems/map/connectivity';
import {
  TERRAIN_CULL_MARGIN_PX,
  visibleChunkIndices,
  visibleWorldRect,
  type ChunkRect,
} from '../systems/map/terrainChunks';
import { arcadeBodyGeometry } from '../systems/physics/arcadeBody';
import playerData from '../data/gameplay/player.json';
import enemiesData from '../data/gameplay/enemies.json';
import bossesData from '../data/gameplay/bosses.json';
import objectsData from '../data/gameplay/objects.json';
import terrainData from '../data/gameplay/terrain.json';
import type {
  BossDefinition,
  BossFile,
  EnemyDefinition,
  EnemyFile,
  ItemDefinition,
  ObjectDefinition,
  ObjectFile,
  PlayerDefinition,
  PlayerFile,
  TerrainFile,
  WeaponDefinition,
} from '../types/gameplay';
import type { RuleEvent } from '../types/interaction';
import type { LevelDefinition } from '../types/level';
import { SpriteFactory, type AnimatedTerrainTile, type TerrainLayer } from '../world/SpriteFactory';

export const GAME_SCENE_KEY = 'GameScene';

const PLAYER_FILE = playerData as unknown as PlayerFile;
const ENEMY_FILE = enemiesData as unknown as EnemyFile;
const BOSS_FILE = bossesData as unknown as BossFile;
const OBJECT_FILE = objectsData as unknown as ObjectFile;
const TERRAIN_FILE = terrainData as unknown as TerrainFile;

const TRAINING_TARGET_TEXTURE = 'enemy_green_slime';
/** 弹丸/钩头是交付的单帧图，斩击弧是多帧特效表（动画键由 AssetLoader 注册）。 */
const BULLET_TEXTURE = 'projectile_bullet';
const HOOK_TEXTURE = 'projectile_hook';
const SLASH_ARC_TEXTURE = 'effect_slash_arc_v2';
const IMPACT_SPARK_TEXTURE = 'effect_impact_spark_v2';
const MUZZLE_FLASH_TEXTURE = 'effect_muzzle_flash_v2';
const EXPLOSION_TEXTURE = 'effect_explosion_v2';
const STEAM_TEXTURE = 'effect_steam_v2';
const REPULSION_RING_TEXTURE = 'effect_repulsion_ring';
const PICKUP_EFFECT_TEXTURE = 'effect_pickup';
/** 1128 特效美术：火区/冰冻区持续效果改用真实多帧动画精灵，取代原来的 Graphics 圆（见 AI 工作记忆）。 */
const FIRE_ZONE_TEXTURE = 'effect_fire_loop_v2';
const COLD_ZONE_TEXTURE = 'effect_ice_burst';
const FIRE_BURST_TEXTURE = 'effect_fire_burst_v2';
const ICE_BURST_TEXTURE = 'effect_ice_burst';
const OIL_SPLASH_TEXTURE = 'effect_oil_splash';
const WATER_SPLASH_TEXTURE = 'effect_water_splash';
const WIND_GUST_TEXTURE = 'effect_wind_gust';
const GLASS_SHATTER_TEXTURE = 'effect_glass_shatter';

/**
 * 爆发特效只按 tag 匹配交付特效表，不按 itemId 分支；
 * 清单里没有对应动画时返回 null，由调用方回退成程序圆环。
 */
function burstTextureFor(tags: readonly string[]): string | null {
  const candidates = tags.includes('repulsion_source')
    ? [REPULSION_RING_TEXTURE]
    : tags.includes('detonatable') || tags.includes('explosive')
      ? [EXPLOSION_TEXTURE]
      : tags.includes('heat_source')
        ? [FIRE_BURST_TEXTURE]
        : tags.includes('cold_source')
          ? [ICE_BURST_TEXTURE]
          : tags.includes('oil_source')
            ? [OIL_SPLASH_TEXTURE]
            : tags.includes('water_source')
              ? [WATER_SPLASH_TEXTURE]
              : tags.includes('wind_source')
                ? [WIND_GUST_TEXTURE]
                : [];
  return candidates.find((texture) => EFFECT_ANIMATIONS.has(texture)) ?? null;
}
const TRAINING_TARGET_TILE = { x: 6, y: 3 };
const TRAINING_TARGET_X = (TRAINING_TARGET_TILE.x + 0.5) * TILE_SIZE;
const TRAINING_TARGET_Y = (TRAINING_TARGET_TILE.y + 0.5) * TILE_SIZE;
/** 训练靶与玩家相关数值均为工程占位（D20 / P12）。 */
const TRAINING_TARGET_MAX_HP = 20;
const TRAINING_TARGET_RESPAWN_MS = 2000;
const TARGET_FLASH_MS = 80;
const PLAYER_HIT_FLASH_MS = 80;
const EFFECT_FADE_MS = 80;
const DEMO_BOSS_AGGRO_RANGE_PX = 280;
const DEMO_RESOURCE_INTERACT_PX = 28;
const DEMO_EXIT_INTERACT_PX = 30;
/** I30：区域提示名（设计 §8 三个生态主题；Boss 腔另标）。程序文字，外观待用户确认。 */
const REGION_NAMES: Readonly<Record<EcologicalTheme, string>> = {
  dark_rock: '岩窟',
  luminous_fungus: '荧光菌林',
  underground_water: '地下水域',
};
/** I26：只把玩家附近的敌人行为写进 registry（验收读数），避免每帧序列化全图敌人。 */
const ENEMY_BEHAVIOR_REPORT_PX = 360;
/** I14：掉落物的 E 拾取半径与显示上限（工程值）；掉落物没有碰撞体，不会堵路。 */
const LOOT_PICKUP_RADIUS_PX = 30;
const LOOT_DISPLAY_MAX_PX = 16;
/** I16：E 提示键帽画在目标上方的偏移（世界像素）。 */
const INTERACT_MARKER_OFFSET_Y = 20;
/**
 * 特效动画键：交付清单里每张特效表只登记一条动画，这里按素材 id 取第一条，
 * 不把 `muzzle_flash` 这类动画名硬编码进场景。单帧图（弹丸、钩头）不在表内。
 */
const EFFECT_ANIMATIONS = new Map<string, string>();
const ASSET_FRAME_SIZES = new Map<string, { width: number; height: number }>();
for (const file of ASSET_FILES) {
  for (const entry of file.entries) {
    if (entry.kind !== 'spritesheet' && entry.kind !== 'image') continue;
    ASSET_FRAME_SIZES.set(entry.id, {
      width: entry.frame_size.width,
      height: entry.frame_size.height,
    });
    if (entry.kind !== 'spritesheet') continue;
    // 交付的静态变体表可以完全没有 animations，此时特效回退到单帧淡出。
    const first = entry.animations?.[0];
    if (first) EFFECT_ANIMATIONS.set(entry.id, animationKeyFor(entry.id, first.id));
  }
}

/** 水体帧驱动：交付水表 4 帧 @5fps，全图共用一个计数器，只推可见块内的精灵。 */
const TERRAIN_ANIMATION_STEP_MS = 200;

/** D23/D25 沙盒对象只在 cave_test 内放置，不写入 levels/cave.json。 */
const SANDBOX_OBJECT_PLACEMENTS: readonly ObjectPlacement[] = [
  { objectId: 'flammable_vine', x: 4, y: 4 },
  { objectId: 'spring', x: 8, y: 4 },
  { objectId: 'grapple_anchor', x: 13, y: 4 },
  { objectId: 'metal_scrap', x: 14, y: 4 },
  { objectId: 'glow_mushroom', x: 6, y: 6 },
];
const THROW_COOLDOWN_MS = 250;
const THROW_HIT_RADIUS = 12;
const THROW_SPAWN_OFFSET_Y = -8;
const AREA_BURST_FADE_MS = 420;
/** 捡回落地道具的距离：比交互半径宽一点，32×32 的角色不用精确踩在道具上。 */
const PICKUP_RADIUS_PX = 30;
/** 磁铁按扔出去处理：落地停住后才开始周期吸附（工程占位，等 P 系列定案）。 */
const MAGNET_THROW_SPEED = 220;
const MAGNET_THROW_RANGE_PX = 140;
/** 落在不可到达处的道具约 6 秒后回到玩家附近（docs/qoder准备去做.md 已确认口径）。 */
const ITEM_STRANDED_MS = 6000;
const ITEM_RETURN_OFFSET_X = 18;
const ITEM_RETURN_OFFSET_Y = 6;
/**
 * 兜底保护（非修正冻结算法本身）：深水区域的冰如果在玩家脚下这一格被 protectedTile 保护、
 * 但周围格子同一帧全部到期融化，玩家会被困在孤立的冰格上——四周深水格的 Arcade 碰撞体会挡住
 * 任何移动方向。这里复用 FIRE_HAZARD_CONFIG.damagePerTick（环境伤害已有工程值）作为单次惊吓伤害，
 * 不新编数值；冷却时间只是防止同一次卡住在多帧内反复触发。
 */
const DEEP_WATER_TRAP_DAMAGE = FIRE_HAZARD_CONFIG.damagePerTick;
const DEEP_WATER_TRAP_COOLDOWN_MS = 1500;
/** 抓钩绳索/钩头的表现时长：纯视觉，不影响拉拽判定。 */
const TETHER_ROPE_MS = 260;
const TETHER_HOOK_SIZE_PX = 16;
const BOMB_FUSE_MS = 90;
const BOMB_BLAST_RADIUS = 48;
const BOMB_BLAST_IMPULSE = 360;
const DEBUG_SUPPLY = [
  { itemId: 'fire_bottle', count: 3 },
  { itemId: 'ice_bottle', count: 3 },
  { itemId: 'water_bottle', count: 3 },
  { itemId: 'oil_flask', count: 3 },
  { itemId: 'wind_bottle', count: 3 },
  { itemId: 'bomb', count: 2 },
  { itemId: 'magnet', count: 1 },
  { itemId: 'spring_shroom', count: 2 },
  { itemId: 'bowling_ball', count: 1 },
  { itemId: 'grapple_hook', count: 1 },
  { itemId: 'repulsion_ball', count: 2 },
  { itemId: 'item_launcher', count: 1 },
  { itemId: 'yellow_peach', count: 1 },
] as const;

interface ItemRuntime {
  id: string;
  sprite: Phaser.Physics.Arcade.Image;
  definition: ItemDefinition;
  origin: Vector2;
  rangePx: number;
  previous: Vector2;
  direction: Vector2;
  height: HeightState;
  gravity: number;
  /** I06：渲染前临时加在 sprite.y 上的显示高度偏移（像素）；物理与逻辑始终读地面 XY。 */
  displayOffsetPx: number;
  /** I07：被爆炸连锁触发时的链深度，受 R16 max_chain 限制。 */
  chainDepth: number;
  placed: boolean;
  /** 扔出去的设备：滚动停止后才转为 placed（磁铁落地才开始吸）。 */
  settleToPlace: boolean;
  armed: boolean;
  triggered: boolean;
  captured: boolean;
  /** I21：捕获该道具的磁铁实例 id（磁铁到期/被回收时释放）。 */
  capturedBy: string | null;
  /** 停在墙里/深水里的道具开始计时的时刻（超时后搬回玩家脚边）。 */
  strandedSinceMs: number | null;
  /** 圆形 body 半径（像素）：投射器接触、子弹扫掠、抓钩命中都用它。 */
  radiusPx: number;
  /** I21：磁铁停稳开始吸引的世界时刻（寿命从此计）；null = 尚未开始。 */
  attractStartedAtMs: number | null;
  /** I21：磁铁寿命已到、已释放捕获物（只处理一次）。 */
  magnetSpent: boolean;
  /** I21：在磁场内的截止世界时刻；期间不按停滚阈值归零、不提前停稳。 */
  magnetizedUntilMs: number;
  /** I19：被抓钩拉向的目标点与截止世界时刻。 */
  pull: { target: Vector2; untilMs: number } | null;
  /** I20：撞墙反弹次数（验收读数）。 */
  wallBounces: number;
  angle: number;
  surfaceHeat: number;
  /** M4：Boss 腔预置场地投射器——场地固定机关，不进库存、不可 E 回收；其余行为沿用普通投射器。 */
  siteFixed: boolean;
  /**
   * I39：玩家亲手投出的道具在离开出手点前不与投掷者结算碰撞。出手点在玩家身体内，
   * 只要瞄准带一点朝向脚点的分量，旧逻辑就把它判成「撞上玩家」并反向冲量，球当场停在脚边。
   */
  ownerGrace: boolean;
  /** 玩家两段式投掷的明确落点；到位后精确停稳，磁铁随后才开始吸引。 */
  throwTarget: Vector2 | null;
  /** 投射器授予的首个活体接触增伤；结算后清零。 */
  launcherDamageBonus: number;
}

/** I39：出手点到「已离开投掷者身体」的距离（像素，工程值，略大于玩家 12px 脚部碰撞体）。 */
const THROW_OWNER_GRACE_PX = 16;

/** 黄桃形态的环形冲击：圆心锁在出手时的玩家脚点，向外扩张；每个目标每环只结算一次。 */
interface PeachRingRuntime {
  serial: number;
  center: Vector2;
  startedAtMs: number;
  previousRadiusPx: number;
  hitIds: Set<string>;
  /** 到达最大半径的时刻；之后只做淡出，不再结算命中。 */
  burstAtMs: number | null;
}

interface EnemyStatusRuntime {
  frozenUntilMs: number;
  slowedUntilMs: number;
  scaldedUntilMs: number;
  knockbackUntilMs: number;
  knockbackX: number;
  knockbackY: number;
  /** M7：冻结史莱姆变成的「冰块」持续滑动速度（不像 knockback 有固定窗口，按摩擦每秒衰减到停止）。 */
  iceVx: number;
  iceVy: number;
}

function requirePlayer(): PlayerDefinition {
  const player = PLAYER_FILE.entries.find((entry) => entry.id === 'player');
  if (!player) throw new Error('gameplay/player.json 缺少 player');
  return player;
}

function requireEnemy(id: string): EnemyDefinition {
  const enemy = ENEMY_FILE.entries.find((entry) => entry.id === id);
  if (!enemy) throw new Error(`gameplay/enemies.json 缺少 ${id}`);
  return enemy;
}

function enemyParam(enemy: EnemyDefinition, key: string): number {
  const value = enemy.behavior.params[key];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`敌人 ${enemy.id} 缺少合法 behavior.params.${key}`);
  }
  return value;
}

function requireRange(weapon: WeaponDefinition): number {
  const rangePx = weapon.attack.range_px;
  if (rangePx === undefined) throw new Error(`武器缺少 range_px：${weapon.id}`);
  return rangePx;
}

/** 点到线段的最短距离平方；投掷物每帧位移可能大于物体半径，避免穿透漏判。 */
function distanceSquaredToSegment(
  pointX: number,
  pointY: number,
  from: Vector2,
  to: Vector2,
): number {
  const segmentX = to.x - from.x;
  const segmentY = to.y - from.y;
  const offsetX = pointX - from.x;
  const offsetY = pointY - from.y;
  const lengthSq = segmentX * segmentX + segmentY * segmentY;
  const t =
    lengthSq > 0
      ? Math.max(0, Math.min(1, (offsetX * segmentX + offsetY * segmentY) / lengthSq))
      : 0;
  const dx = offsetX - segmentX * t;
  const dy = offsetY - segmentY * t;
  return dx * dx + dy * dy;
}

interface EnemyRuntime {
  config: EnemyPlaceholderConfig;
  definition: EnemyDefinition;
  target: CombatTarget;
  brain?: EnemyBrain;
  navigator?: EnemyNavigator;
  action?: string;
  contactDamage: boolean;
  /** I26：本帧行为脑给出的阶段快照（预警表现与受击窗口）。 */
  behavior?: EnemyBrainSnapshot;
  /** I26：false 时（蠕虫地下/出土预警）任何来源的伤害都不结算。 */
  hittable?: boolean;
  /** M7：上一帧是否处于「冻结冰块」浅蓝 tint 覆盖中——只在解冻那一帧恢复 baseTint，避免每帧打断受击闪白。 */
  wasIceFrozen?: boolean;
}

interface ResourceRuntime {
  id: string;
  sprite: Phaser.GameObjects.Image;
  /** 逻辑位置（精灵有上下浮动动画，交互距离按固定点算）。 */
  x: number;
  y: number;
  collected: boolean;
}

/** I14：地上的普通道具掉落（停稳可拾取态）；不进物理组、不参与规则，只能 E 拾取。 */
interface LootRuntime {
  id: string;
  itemId: string;
  quantity: number;
  source: DropSource;
  sprite: Phaser.GameObjects.Image;
  x: number;
  y: number;
  tile: TileCoord;
}

interface BossRuntime {
  target: CombatTarget;
  definition: BossDefinition;
  combatConfig: BossCombatConfig;
  brain: BossBrain;
  lastAttack: BossAttack | null;
  lastState: string;
  phase: 1 | 2;
  /** I27：每次进入预警 +1；同一次出手最多命中玩家一次（hitSerial === attackSerial 即已命中）。 */
  attackSerial: number;
  hitSerial: number;
  /** I27：预警开始时锁定的判定形状；绘制与判定共用。 */
  shape: BossAttackShape | null;
  /** M5：第二阶段骨甲纯逻辑状态机（阶段 1 恒为 none，不出现在 HUD）。 */
  armor: BossArmor;
  /** 恢复期侧移方向；每次进入恢复时翻转。 */
  recoveryStrafeSign: 1 | -1;
}

/** I17：预备中每帧/第二次右键共用的复查结果。 */
interface AimEvaluation {
  readonly valid: boolean;
  readonly reason: string | null;
  readonly pointer: Vector2;
  readonly aim: Vector2 | null;
  readonly line: { readonly from: Vector2; readonly to: Vector2 } | null;
  readonly endMark: Vector2 | null;
  readonly cells: readonly { readonly tile: PlacementTile; readonly hover: boolean; readonly valid: boolean }[] | null;
  readonly placement: PlacementResult | null;
  readonly grapple: GrappleResult | null;
}

/** Day-1 场景：移动/碰撞/库存 HUD + 手枪/刀攻击 + 训练靶 + 3 个基础 AI 敌人。 */
/** v2 地形分块的视口余量（像素）：墙顶整层上移 16px、高精灵 32px、大精灵左右各伸出 8px。 */
const TILES_V2_CULL_MARGIN_PX = 48;

/** `?lighting=0` 关闭光影（对照截图/排查用）；其余情况默认开启。 */
function lightingEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  return new URLSearchParams(window.location.search).get('lighting') !== '0';
}

/** 荧光地表的发光格 → 静态光源（格中心）。 */
function glowLightsOf(tiles: readonly { xTiles: number; yTiles: number; frame: number }[]): LightSource[] {
  const lights: LightSource[] = [];
  for (const tile of tiles) {
    const kind = glowKindForFluorescentFrame(tile.frame);
    if (!kind) continue;
    lights.push({ x: tile.xTiles * TILE_SIZE + TILE_SIZE / 2, y: tile.yTiles * TILE_SIZE + TILE_SIZE / 2, kind });
  }
  return lights;
}

export class GameScene extends Phaser.Scene {
  private readonly runState: RunState;
  private readonly attackCooldown = new AttackCooldown();
  private readonly hitOnce = new HitOnce();
  private readonly contactGate = new ContactAttackGate();
  private readonly throwCooldown = new AttackCooldown();
  private readonly springGate = new ContactAttackGate();
  private readonly itemPairGate = new ContactAttackGate();
  private playerController?: PlayerController;
  private playerSprite?: Phaser.Physics.Arcade.Sprite;
  private projectiles?: Phaser.Physics.Arcade.Group;
  private trainingTarget?: CombatTarget;
  private enemies: EnemyRuntime[] = [];
  private targets: CombatTarget[] = [];
  private attackSequence = 0;
  private playerFlashTimer?: Phaser.Time.TimerEvent;
  private audio?: AudioDirector;

  private grid?: TerrainGrid;
  private terrainLayer?: TerrainLayer;
  /** 兜底：上一次触发「深水冰坑困住玩家」保护的世界时间，用于防止同一次卡住反复结算伤害。 */
  private lastDeepWaterTrapAtMs = -Infinity;
  /** cave_test 沙盒专属内容（训练靶、调试敌人、固定沙盒物体）不进正式第一层。 */
  private sandboxMode = true;
  private activeMap?: ActiveMap;
  private boss?: BossRuntime;
  private resourceRuntimes: ResourceRuntime[] = [];
  private loots: LootRuntime[] = [];
  private lootRoller?: LootRoller;
  private lootSequence = 0;
  private interactMarker?: Phaser.GameObjects.Container;
  private interactPromptKey = '';
  private fieldItemsKey = '';
  private exitSprite?: Phaser.GameObjects.Image;
  private bossEffects?: Phaser.GameObjects.Graphics;
  /** I17：两段式右键预备；预备期间世界统一 35%，指示层实时绘制。 */
  private readonly aim = new AimPreparation();
  private aimGraphics?: Phaser.GameObjects.Graphics;
  private aimLabel?: Phaser.GameObjects.Text;
  private aimKey = '';
  /** 移动端：右半屏触点；道具预备时固定使用该触点，避免摇杆抢占 activePointer。 */
  private touchMode = false;
  private touchAttackPointer: Phaser.Input.Pointer | null = null;
  private touchAimPointer: Phaser.Input.Pointer | null = null;
  private touchAttackGraphics?: Phaser.GameObjects.Graphics;
  /** I18：投射器接触去重/冷却。 */
  private readonly launcherGate = new LauncherContactGate();
  private launcherGraphics?: Phaser.GameObjects.Graphics;
  /** I19：抓钩把玩家拉向墙前安全点。 */
  private playerPull: { target: Vector2; untilMs: number; startedAtMs: number } | null = null;
  /** I23：墙体视线/射线查询源（岩墙不可透；深水不挡视线）。 */
  private wallSource?: WalkabilitySource;
  private slowMotion = false;
  private chunkRects: readonly ChunkRect[] = [];
  private chunkObjects: readonly (readonly Phaser.GameObjects.GameObject[])[] = [];
  private chunkVisible: boolean[] = [];
  /** 水体动画格与全图共享帧号（不建 AnimationManager，避免上万精灵各自跑动画）。 */
  private animatedTerrain: readonly AnimatedTerrainTile[] = [];
  private terrainFrameStep = 0;
  private mapMarkerTexts: Phaser.GameObjects.Text[] = [];
  private surfaceGrid?: SurfaceGrid;
  private interactionWorld?: InteractionWorld;
  /** M3：油面燃烧的纯逻辑字段（着火格集合/蔓延/消耗），油量持久化读写委托给 surfaceGrid。 */
  private readonly oilFireField = new OilFireField();
  /** M9：物体间火势蔓延的纯逻辑追踪（菌丛/可燃藤蔓等）。 */
  private readonly objectFireSpread = new ObjectFireSpreadField();

  private oilPools: { cells: SurfaceTileCoord[]; totalSeeped: number; lastSeepAtMs: number }[] = [];
  /** 1.2 光影第 1 步（光照贴图＋核心光晕＋孢子＋postFX）；`?lighting=0` 关闭，用于对照截图。 */
  private lighting?: LightingLayer;
  private waterStatsKey = '';
  /** 1.2 水面 shader（仅 WebGL；Canvas 保留静态水瓦片）。 */
  private waterSurface?: WaterSurface;
  /** 1.2 第 6 步瓦片 v2（默认；`?tiles=v1` 或素材缺失时为 undefined，走 1.1 地形）。 */
  private tilesV2?: TerrainV2Layer;
  private tilesV2Active = false;
  /** 1.2 打磨 c：墙顶挡人（玩家在墙顶下时局部淡出、被遮对象画描边剪影）；只在瓦片 v2 下存在。 */
  private wallTopFade?: WallTopFade;
  private sandboxSprites = new Map<string, Phaser.GameObjects.Image[]>();
  private surfaceGraphics?: Phaser.GameObjects.Graphics;
  private oilGraphics?: Phaser.GameObjects.Graphics;
  private itemGroup?: Phaser.Physics.Arcade.Group;
  private itemRuntimes: ItemRuntime[] = [];
  private throwSequence = 0;
  private springLaunches = 0;
  private lastPayload: object | null = null;
  private lastSpringLaunch: object | null = null;
  private lastBlast: object | null = null;
  private lastAttract: object | null = null;
  private lastTether: object | null = null;
  private lastLauncher: object | null = null;
  private lastStatus: object | null = null;
  /** I48：被「不可受击窗口」拦下的命中次数（验收读取 scene.lastBlockedHit）。 */
  private blockedEnemyHits = 0;
  private lastContact: object | null = null;
  private lastItemCollision: object | null = null;
  private enemyStatuses = new Map<string, EnemyStatusRuntime>();
  private transformed = false;
  /** 黄桃形态到期时刻（worldNow 口径）；transform 时才有效。 */
  private peachUntilMs = 0;
  private peachRings: PeachRingRuntime[] = [];
  private peachRingGraphics?: Phaser.GameObjects.Graphics;
  private peachRingSerial = 0;
  private peachNextRingAtMs = 0;
  private peachBlockedHits = 0;
  private steamGraphics?: Phaser.GameObjects.Graphics;
  /** I06：空中道具的地面投影（显示高度与地面 XY 分离后的可读性提示）。 */
  private itemShadowGraphics?: Phaser.GameObjects.Graphics;
  /** 1128 特效美术：按 zone.id 跟踪持续火区/冰冻区的动画精灵（zone 消失即销毁，不复用悬挂实例）。 */
  private fireZoneSprites = new Map<string, Phaser.GameObjects.Sprite>();
  private coldZoneSprites = new Map<string, Phaser.GameObjects.Sprite>();
  private steamSprites = new Map<string, Phaser.GameObjects.Sprite>();
  private readonly steamGate = new ContactAttackGate();
  private readonly itemContactGate = new ContactAttackGate();
  private playerFrozenUntilMs = 0;
  private playerSlowedUntilMs = 0;
  /** 地形对玩家速度的倍率（浅水 0.85、冰面/地面 1），只读展示到 registry。 */
  private playerTerrainSpeed = 1;
  private playerScaldedUntilMs = 0;
  private playerKnockbackUntilMs = 0;
  private playerKnockbackX = 0;
  private playerKnockbackY = 0;
  /** I11：独立教学（复用 cave_test 几何，固定对象/步骤/补给/出口）。 */
  private tutorialMode = false;
  private tutorialCourse?: TutorialCourse;
  private tutorialSnapshot?: TutorialSnapshot;
  private tutorialCounters: TutorialCounters = emptyTutorialCounters();
  private tutorialKey = '';
  private tutorialSpawn: Vector2 = { x: 0, y: 0 };
  /** 因打开背包而暂停：恢复时记一次「开关背包」（教学步骤）。 */
  private pausedForInventory = false;
  /** I27：火区对活体的持续火焰伤害（Boss 场环境优势）。 */
  private readonly fireHazard = new FireHazardGate();
  /** I26：敌人预警的程序化提示层（视觉占位，待用户确认）。 */
  private enemyTelegraphs?: Phaser.GameObjects.Graphics;
  /** I30：目标/区域提示变化时才写 registry。 */
  private guidanceKey = '';

  constructor(runState: RunState) {
    super(GAME_SCENE_KEY);
    this.runState = runState;
  }

  /**
   * I01：世界时间统一读模拟时钟。Phaser `Clock.now` 不随 timeScale 缩放，也会在暂停期间继续前进，
   * 不能用于冷却、状态到期或机关计时。模拟时钟只在本场景 update 中推进：暂停不走、页面隐藏不走、
   * 慢动作按 35% 走；每局 create 时归零。
   */
  private get worldNow(): number {
    return this.runState.simulation.elapsedMs;
  }

  create(): void {
    this.audio = new AudioDirector(this);
    this.audio.setPaused(false);
    this.audio.setMusic(this.runState.flow.mode === 'tutorial' ? 'tutorial' : 'layer_one');
    const activeMap = resolveActiveMap(this.runState);
    this.activeMap = activeMap;
    // I12：记下本局实际地图种子（含调试 ?seed=），重开时据此保证换到另一张图。
    this.runState.recordActiveMapSeed(activeMap.seed);
    this.sandboxMode = activeMap.source === 'cave_test';
    // I11：教学模式与开发沙盒共用 cave_test 几何，但对象、补给、步骤与出口各自独立；教学状态不带入正式局。
    this.tutorialMode = this.runState.flow.mode === 'tutorial';
    this.tutorialCourse = this.tutorialMode ? new TutorialCourse() : undefined;
    this.tutorialSnapshot = this.tutorialCourse?.snapshot();
    this.tutorialCounters = emptyTutorialCounters();
    this.tutorialKey = '';
    this.pausedForInventory = false;
    this.fireHazard.reset();
    this.enemyTelegraphs = undefined;
    this.guidanceKey = '';
    this.boss = undefined;
    this.resourceRuntimes = [];
    this.loots = [];
    this.lootSequence = 0;
    // 掉落随机流由本局地图种子派生：同 seed、同事件顺序可复现（I14）。
    this.lootRoller = new LootRoller(activeMap.seed);
    this.interactMarker = undefined;
    this.interactPromptKey = '';
    this.fieldItemsKey = '';
    this.exitSprite = undefined;
    this.bossEffects = undefined;
    this.aim.cancel('restart');
    this.aimGraphics = undefined;
    this.aimLabel = undefined;
    this.aimKey = '';
    this.touchMode = isTouchMode();
    this.touchAttackPointer = null;
    this.touchAimPointer = null;
    this.touchAttackGraphics = undefined;
    this.launcherGate.reset();
    this.launcherGraphics = undefined;
    this.playerPull = null;
    this.slowMotion = false;
    this.runState.simulation.reset();
    this.time.timeScale = 1;
    this.tweens.timeScale = 1;
    this.physics.world.timeScale = 1;
    const level = activeMap.level;
    const player = requirePlayer();
    const grid = new TerrainGrid(level, TERRAIN_FILE.entries);
    const factory = new SpriteFactory(this, ASSET_FILES);

    this.targets = [];
    this.enemies = [];
    this.playerFlashTimer = undefined;
    this.itemRuntimes = [];
    this.sandboxSprites.clear();
    this.fireZoneSprites.clear();
    this.coldZoneSprites.clear();
    this.steamSprites.clear();
    this.enemyStatuses.clear();
    this.throwSequence = 0;
    this.springLaunches = 0;
    this.lastPayload = null;
    this.lastSpringLaunch = null;
    this.lastBlast = null;
    this.lastAttract = null;
    this.lastTether = null;
    this.lastLauncher = null;
    this.lastStatus = null;
    this.lastContact = null;
    this.lastItemCollision = null;
    this.transformed = false;
    this.peachUntilMs = 0;
    this.peachRings = [];
    this.peachRingGraphics = undefined;
    this.peachRingSerial = 0;
    this.peachNextRingAtMs = 0;
    this.peachBlockedHits = 0;
    this.playerFrozenUntilMs = 0;
    this.playerSlowedUntilMs = 0;
    this.playerTerrainSpeed = 1;
    this.playerScaldedUntilMs = 0;
    this.playerKnockbackUntilMs = 0;
    this.playerKnockbackX = 0;
    this.playerKnockbackY = 0;
    this.steamGate.reset();
    this.itemContactGate.reset();
    this.itemPairGate.reset();
    this.grid = grid;
    const caps = renderCapsOf(this.game);
    const tilesRequested = typeof window === 'undefined' ? 'v2' : tilesModeOf(window.location.search);
    this.tilesV2Active = tilesRequested === 'v2' && terrainV2TexturesReady(this);
    const terrainLayer = factory.createTerrainLayer(
      grid,
      activeMap.layerOne?.surface,
      activeMap.layerOne?.themes,
      this.tilesV2Active ? { visuals: 'collisionOnly', staticWater: !caps.shaders } : undefined,
    );
    this.terrainLayer = terrainLayer;
    const { count: terrainTiles, blockers } = terrainLayer;
    const spawnX = (level.spawn.x_tiles + 0.5) * TILE_SIZE;
    const spawnY = (level.spawn.y_tiles + 0.5) * TILE_SIZE;
    this.tutorialSpawn = { x: spawnX, y: spawnY };
    if (!grid.isWalkable(level.spawn.x_tiles, level.spawn.y_tiles)) {
      throw new Error(`出生点不可行走：(${level.spawn.x_tiles},${level.spawn.y_tiles})`);
    }

    const playerSprite = factory.createPlayer(player, spawnX, spawnY);
    playerSprite.setScale(CHARACTER_SCALE);
    this.playerSprite = playerSprite;
    const body = playerSprite.body as Phaser.Physics.Arcade.Body | null;
    if (!body) throw new Error('玩家精灵缺少物理 body');
    const bodyGeometry = arcadeBodyGeometry(
      { x: playerSprite.originX, y: playerSprite.originY },
      factory.frameSizeOf(player.asset_id),
      player.collision,
    );
    // 碰撞体也要同步缩放，否则会与视觉不匹配
    body.setSize(bodyGeometry.width * CHARACTER_SCALE, bodyGeometry.height * CHARACTER_SCALE, false);
    body.setOffset(bodyGeometry.left * CHARACTER_SCALE, bodyGeometry.top * CHARACTER_SCALE);
    body.setCollideWorldBounds(true);

    this.playerController = new PlayerController(playerSprite, new InputMap(this), player);
    this.physics.add.collider(playerSprite, blockers);
    this.events.on(Phaser.Scenes.Events.PAUSE, this.handleScenePause, this);
    this.events.on(Phaser.Scenes.Events.RESUME, this.handleSceneResume, this);
    // I06：物理/逻辑全程读地面 XY；伪高度只在渲染前临时偏移 sprite.y，下一帧物理前复原。
    this.events.on(Phaser.Scenes.Events.PRE_UPDATE, this.restoreItemGroundPositions, this);
    this.events.on(Phaser.Scenes.Events.PRE_RENDER, this.applyItemDisplayHeights, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleSceneShutdown, this);
    this.game.events.on(AIM_CANCEL_EVENT, this.handleAimCancelEvent, this);
    this.game.events.on(MOBILE_ITEM_EVENT, this.handleMobileItemEvent, this);
    this.game.events.on(MOBILE_INTERACT_EVENT, this.handleInteractKey, this);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.handlePointerUp, this);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.handlePointerUp, this);
    this.input.on(Phaser.Input.Events.GAME_OUT, this.handleTouchGameOut, this);
    this.input.mouse?.disableContextMenu();
    this.createCombat(blockers, factory);
    this.enemyTelegraphs = this.add.graphics().setDepth(ENEMY_TELEGRAPH_DEPTH);
    this.createInteractions(grid, factory, level, blockers);
    this.grantDebugSupply();
    if (this.tutorialMode) {
      for (const grant of TUTORIAL_CONFIG.initialItems) {
        this.runState.inventory.grantItem(grant.itemId, grant.count);
        this.runState.inventory.autoSlot(grant.itemId);
      }
      this.registry.set('scene.tutorialInitialItems', TUTORIAL_CONFIG.initialItems);
    }
    this.createInteractMarker();
    this.createAimIndicator();
    this.registry.set('scene.aim', { active: false });
    this.registry.set('scene.lastAimReject', null);
    this.registry.set('scene.lastAimCancel', null);
    this.registry.set('scene.lastAimConfirm', null);
    this.registry.set('scene.lastWallBounce', null);
    this.registry.set('scene.lastWeaponPush', null);
    this.registry.set('scene.lastRotation', null);
    this.registry.set('scene.loot', []);
    this.registry.set('scene.lastDrop', null);
    this.registry.set('scene.lastPickup', null);
    this.registry.set('scene.lastInteract', null);
    this.registry.set('scene.interactPrompt', null);
    this.registry.set('scene.fieldItems', {});

    const bounds = cameraBoundsFor(grid.widthTiles, grid.heightTiles);
    this.physics.world.setBounds(0, 0, bounds.width, bounds.height);
    this.cameras.main.setBounds(0, 0, bounds.width, bounds.height);
    this.cameras.main.startFollow(playerSprite, true, 1, 1);
    this.cameras.main.setZoom(WORLD_CAMERA_ZOOM);
    this.cameras.main.setBackgroundColor(BACKGROUND_COLOR);
    const withLighting = lightingEnabled();
    const tilesV2 = this.tilesV2Active ? this.buildTilesV2(grid, activeMap, withLighting) : undefined;
    this.tilesV2 = tilesV2;
    this.registry.set('scene.tilesV2', {
      requested: tilesRequested,
      active: this.tilesV2Active,
      reason: this.tilesV2Active ? null : tilesRequested === 'v1' ? 'url' : 'textures_missing',
      stats: tilesV2?.stats ?? null,
    });
    this.initTerrainCulling(terrainLayer);
    this.waterSurface = renderCapsOf(this.game).shaders
      ? WaterSurface.tryCreate(
          this,
          grid.widthTiles,
          grid.heightTiles,
          (x, y) => grid.terrainIdAt(x, y),
          typeof window === 'undefined' ? 'none' : waterDebugViewOf(window.location.search),
        ) ?? undefined
      : undefined;
    this.registry.set('scene.water', this.waterSurface ? this.waterSurface.stats : null);
    this.lighting = withLighting
      ? tilesV2
        ? new LightingLayer(this, caps, tilesV2.lights, LIGHTING_PROFILE_V2, tilesV2.wallLight, tilesV2.waterLight)
        : new LightingLayer(this, caps, glowLightsOf(terrainLayer.glowTiles))
      : undefined;
    this.touchAttackGraphics = this.add.graphics().setDepth(TOUCH_ATTACK_AIM_DEPTH).setVisible(false);
    if (tilesV2) this.events.on(Phaser.Scenes.Events.PRE_RENDER, this.applyYSortDepths, this);
    if (tilesV2) {
      this.wallTopFade = new WallTopFade(this, tilesV2.wallTopLayers, (x, y) => tilesV2.isCovered(x, y), caps.webgl);
      this.events.on(Phaser.Scenes.Events.PRE_RENDER, this.applyWallTopFade, this);
    }
    this.registry.set('scene.displayObjects', this.children.list.length);
    this.registry.set('scene.lighting', this.lighting ? { enabled: true, webgl: renderCapsOf(this.game).webgl } : { enabled: false });

    this.registry.set('scene.terrainTiles', terrainTiles);
    this.registry.set('scene.terrainBlockers', blockers.getLength());
    this.registry.set('scene.mapSource', activeMap.source);
    this.registry.set('scene.mapSeed', activeMap.seed);
    this.registry.set('scene.mapSize', {
      widthTiles: grid.widthTiles,
      heightTiles: grid.heightTiles,
      widthPx: bounds.width,
      heightPx: bounds.height,
    });
    // 1.2 圆形小地图：开局时把地形压成「墙/地/浅水/深水」一字节一格交给 UIScene（只读，不随冻结等状态变化）。
    this.registry.set(
      'scene.minimapTerrain',
      buildMinimapTerrain(grid.widthTiles, grid.heightTiles, (x, y) => ({
        id: grid.terrainIdAt(x, y),
        walkable: grid.isWalkable(x, y),
      })),
    );
    this.registerLayerOneDiagnostics(activeMap.layerOne);
    this.drawLayerOneMarkers(activeMap.layerOne);
    this.registry.set('scene.playerTile', { x: level.spawn.x_tiles, y: level.spawn.y_tiles });
    this.registry.set('scene.playerFoot', { x: spawnX, y: spawnY });
    this.registry.set('scene.playerVelocity', { x: 0, y: 0 });
    this.registry.set('scene.playerOrigin', {
      x: playerSprite.originX,
      y: playerSprite.originY,
    });
    this.registry.set('scene.playerBody', bodyGeometry);
    this.registry.set('scene.playerAnimation', animationKeyFor(player.asset_id, 'idle'));
    this.registry.set('scene.tutorialHint', null);
    this.registry.set('scene.tutorial', null);
    this.registry.set('scene.tutorialComplete', null);
    this.registry.set('scene.lastTutorialSupply', null);
    this.registry.set('scene.objective', null);
    this.registry.set('scene.region', null);
    this.registry.set('scene.bossAttack', null);
    this.registry.set('scene.lastBossHit', null);
    this.registry.set('scene.lastFireHazard', null);
    this.registry.set('scene.enemyBehaviors', []);
    this.updateTutorial();
    this.updateGuidance();
    this.registry.set('scene.slowMotion', false);
  }

  private createCombat(
    blockers: Phaser.Physics.Arcade.StaticGroup,
    factory: SpriteFactory,
  ): void {
    const player = this.playerSprite;
    if (!player) throw new Error('创建战斗前缺少玩家精灵');

    const projectiles = this.physics.add.group({ allowGravity: false });
    this.projectiles = projectiles;
    this.physics.add.collider(projectiles, blockers, (projectile) => {
      this.destroyProjectile(projectile as Phaser.Physics.Arcade.Image);
    });

    this.attackCooldown.reset();
    this.hitOnce.reset();
    this.contactGate.reset();
    this.attackSequence = 0;

    const onChange = () => this.syncCombatState();
    if (this.sandboxMode) {
      this.createSandboxActors(blockers, player, factory, onChange);
    } else {
      this.trainingTarget = undefined;
      this.enemies = [];
      this.createFormalActors(blockers, player, factory, onChange);
    }

    this.targets = [
      this.trainingTarget,
      ...this.enemies.map((enemy) => enemy.target),
      this.boss?.target,
    ].filter(
      (target): target is CombatTarget => target !== undefined && target !== null,
    );

    for (const target of this.targets) {
      this.physics.add.overlap(target.sprite, projectiles, (_target, projectile) => {
        this.handleProjectileTarget(projectile as Phaser.Physics.Arcade.Image, target);
      });
    }
    // I17/I37：两段式右键只看 pointerdown（第一次进入预备、第二次确认），不依赖 mouseup；
    // 真实鼠标在画布外松开或 window 级 mouseup 丢失都不会残留慢动作。
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.handlePointerDown, this);

    this.registry.set('scene.lastAttack', null);
    this.registry.set('scene.projectiles', 0);
    this.syncCombatState();
  }

  /** D20 训练靶 + D22 三个调试敌人：点位与数值都是 cave_test 专用占位。 */
  private createSandboxActors(
    blockers: Phaser.Physics.Arcade.StaticGroup,
    player: Phaser.Physics.Arcade.Sprite,
    factory: SpriteFactory,
    onChange: () => void,
  ): void {
    const trainingDefinition = requireEnemy('green_slime');

    const trainingBodyRaw = arcadeBodyGeometry(
      factory.anchorOf(trainingDefinition.asset_id),
      factory.frameSizeOf(trainingDefinition.asset_id),
      trainingDefinition.collision,
    );
    // 训练靶碰撞体同步缩放
    const trainingBody = {
      left: trainingBodyRaw.left * CHARACTER_SCALE,
      top: trainingBodyRaw.top * CHARACTER_SCALE,
      width: trainingBodyRaw.width * CHARACTER_SCALE,
      height: trainingBodyRaw.height * CHARACTER_SCALE,
    };

    this.trainingTarget = new CombatTarget(this, {
      id: 'training_target_1',
      texture: TRAINING_TARGET_TEXTURE,
      x: TRAINING_TARGET_X,
      y: TRAINING_TARGET_Y,
      maxHp: TRAINING_TARGET_MAX_HP,
      label: '训练靶',
      flashMs: TARGET_FLASH_MS,
      respawnMs: TRAINING_TARGET_RESPAWN_MS,
      body: trainingBody,
      immovable: true,
      onChange,
    });
    this.trainingTarget.sprite.setScale(CHARACTER_SCALE);
    if (this.runState.flow.mode === 'tutorial') return;

    this.enemies = ENEMY_PLACEHOLDERS.map((config) => {
      const definition = requireEnemy(config.id);
      const bodyRaw = arcadeBodyGeometry(
        factory.anchorOf(definition.asset_id),
        factory.frameSizeOf(definition.asset_id),
        definition.collision,
      );
      // 敌人碰撞体同步缩放
      const body = {
        left: bodyRaw.left * CHARACTER_SCALE,
        top: bodyRaw.top * CHARACTER_SCALE,
        width: bodyRaw.width * CHARACTER_SCALE,
        height: bodyRaw.height * CHARACTER_SCALE,
      };
      const target = new CombatTarget(this, {
        id: config.id,
        texture: definition.asset_id,
        x: (config.spawnTile.x + 0.5) * TILE_SIZE,
        y: (config.spawnTile.y + 0.5) * TILE_SIZE,
        maxHp: config.maxHp,
        label: definition.name,
        flashMs: TARGET_FLASH_MS,
        respawnMs: null,
        body,
        animations: enemyAnimationIds(config.id),
        depth: ENEMY_DEPTH,
        onChange,
      });
      target.sprite.setScale(CHARACTER_SCALE);
      const runtime: EnemyRuntime = { config, definition, target, contactDamage: true };
      this.physics.add.collider(target.sprite, blockers);
      this.physics.add.overlap(
        player,
        target.sprite,
        () => this.handleEnemyContact(runtime),
        undefined,
        this,
      );
      return runtime;
    });
  }

  private createFormalActors(
    blockers: Phaser.Physics.Arcade.StaticGroup,
    player: Phaser.Physics.Arcade.Sprite,
    factory: SpriteFactory,
    onChange: () => void,
  ): void {
    const layerOne = this.activeMap?.layerOne;
    if (!layerOne) return;
    // I24：桃金史莱姆每局一只，由生成器放在种子决定的可达支路末端（不再放第一个 hub 中心）。
    const encounters = layerOne.specialEncounter
      ? [...layerOne.encounters, layerOne.specialEncounter]
      : layerOne.encounters;
    for (const encounter of encounters) {
      for (const enemyId of encounter.enemy_ids) {
        const formalId = enemyId as FormalEnemyId;
        const definition = requireEnemy(formalId);
        const renderDefinition = formalId === 'peach_slime' ? requireEnemy('green_slime') : definition;
        const config: EnemyPlaceholderConfig = {
          id: formalId,
          maxHp: definition.stats.hp,
          speed: definition.stats.speed,
          touchDamage: definition.stats.touch_damage,
          aggroRangePx: enemyParam(definition, 'aggro_range_px'),
          attackIntervalMs: enemyParam(definition, 'contact_interval_ms'),
          spawnTile: { x: encounter.x_tiles, y: encounter.y_tiles },
        };
        const bodyRaw = arcadeBodyGeometry(
          factory.anchorOf(renderDefinition.asset_id),
          factory.frameSizeOf(renderDefinition.asset_id),
          renderDefinition.collision,
        );
        const target = new CombatTarget(this, {
          id: `${encounter.encounter_id}:${formalId}`,
          texture: renderDefinition.asset_id,
          x: (encounter.x_tiles + 0.5) * TILE_SIZE,
          y: (encounter.y_tiles + 0.5) * TILE_SIZE,
          maxHp: definition.stats.hp,
          label: formalId === 'peach_slime' ? '桃金史莱姆' : definition.name,
          baseTint: formalId === 'peach_slime' ? 0xffc35a : undefined,
          body: {
            left: bodyRaw.left * CHARACTER_SCALE,
            top: bodyRaw.top * CHARACTER_SCALE,
            width: bodyRaw.width * CHARACTER_SCALE,
            height: bodyRaw.height * CHARACTER_SCALE,
          },
          animations: enemyAnimationIds(formalId === 'peach_slime' ? 'green_slime' : formalId),
          depth: ENEMY_DEPTH,
          onChange,
        });
        target.sprite.setScale(CHARACTER_SCALE);
        const canBurrowAt = formalId === 'burrowing_worm'
          ? (x: number, y: number) => {
              const tx = tileIndexOf(x);
              const ty = tileIndexOf(y);
              // M8+M10：脚下是浅水或湿地都钻不进去（提案 §3 M8 原文把两者并列）。
              const blocked = (this.surfaceGrid?.isShallowWaterAt(tx, ty) ?? false) || (this.surfaceGrid?.isWetAt(tx, ty) ?? false);
              return !blocked;
            }
          : undefined;
        const brain = new EnemyBrain(formalId, config.speed, canBurrowAt);
        brain.reset(target.x, target.y);
        const navigator = this.grid
          ? new EnemyNavigator(this.grid, { repathIntervalMs: enemyParam(definition, 'repath_interval_ms') })
          : undefined;
        const runtime: EnemyRuntime = { config, definition, target, brain, navigator, contactDamage: false };
        this.enemies.push(runtime);
        this.physics.add.collider(target.sprite, blockers);
        this.physics.add.overlap(player, target.sprite, () => this.handleEnemyContact(runtime));
      }
    }

    const bossNode = layerOne.nodes.find((node) => node.role === 'boss');
    const bossDefinition = BOSS_FILE.entries.find((entry) => entry.id === 'ancient_skeleton');
    if (!bossNode || !bossDefinition) throw new Error('正式第一层缺少 Boss 节点或巨大骷髅定义');
    const bossBodyRaw = arcadeBodyGeometry(
      factory.anchorOf(bossDefinition.asset_id),
      factory.frameSizeOf(bossDefinition.asset_id),
      bossDefinition.collision,
    );
    // I28：Boss 落点由生成器按 Boss 碰撞体（5×5）检查，通常就是腔体中心。
    const bossSpawn = layerOne.bossSpawn ?? bossNode.center;
    const bossTarget = new CombatTarget(this, {
      id: 'boss_ancient_skeleton',
      texture: bossDefinition.asset_id,
      x: (bossSpawn.xTiles + 0.5) * TILE_SIZE,
      y: (bossSpawn.yTiles + 0.5) * TILE_SIZE,
      maxHp: bossDefinition.stats.hp,
      body: bossBodyRaw,
      animations: { idle: 'idle', move: 'walk', hurt: 'hurt', death: 'death' },
      depth: BOSS_DEPTH,
      immovable: true,
      onChange,
    });
    const combatConfig = bossCombatConfigFromDefinition(bossDefinition);
    const brain = new BossBrain(combatConfig);
    this.boss = {
      target: bossTarget,
      definition: bossDefinition,
      combatConfig,
      brain,
      lastAttack: null,
      lastState: 'idle',
      phase: 1,
      attackSerial: 0,
      hitSerial: 0,
      shape: null,
      armor: new BossArmor(BOSS_ARMOR_CONFIG),
      recoveryStrafeSign: 1,
    };
    this.physics.add.collider(bossTarget.sprite, blockers);
    (bossTarget.sprite.body as Phaser.Physics.Arcade.Body).moves = true;
    this.physics.add.overlap(player, bossTarget.sprite, () => {
      if (!this.boss?.target.alive) return;
      if (this.worldNow >= this.statusOf(bossTarget.id).frozenUntilMs) {
        this.damagePlayer(this.boss.definition.stats.touch_damage);
      }
    });
    this.bossEffects = this.add.graphics().setDepth(BOSS_EFFECTS_DEPTH);

    this.resourceRuntimes = layerOne.resourcePoints.map((point, index) => {
      const sprite = this.add
        .image((point.xTiles + 0.5) * TILE_SIZE, (point.yTiles + 0.5) * TILE_SIZE, 'resource_crystal_shard')
        .setDepth(PLACED_DEPTH);
      const baseX = sprite.x;
      const baseY = sprite.y;
      this.tweens.add({ targets: sprite, y: sprite.y - 3, yoyo: true, repeat: -1, duration: 900, delay: index * 70 });
      return { id: `resource-${index + 1}`, sprite, x: baseX, y: baseY, collected: false };
    });
    this.registry.set('scene.resources', this.resourceRuntimes.length);
    this.registry.set('scene.boss', bossTarget.snapshot());
    this.registry.set('scene.exitActive', false);
  }

  private createInteractions(
    grid: TerrainGrid,
    factory: SpriteFactory,
    level: LevelDefinition,
    blockers: Phaser.Physics.Arcade.StaticGroup,
  ): void {
    const surface = new SurfaceGrid(grid);
    this.surfaceGrid = surface;
    // M3：生成器播种的油洼（level.ecology_features.oil_pools）——关卡加载时一次性写入 SurfaceGrid，
    // 不随时间蒸发，只会被 OilFireField 燃烧消耗；渗油回填状态独立维护，供 updateInteractions 的 tick 用。
    this.oilFireField.reset();
    this.objectFireSpread.reset();
    const seedOilPerTile = ECOLOGY_REACTION_CONFIG.oilFire.seedOilPerTile;
    this.oilPools = (level.ecology_features?.oil_pools ?? []).map((pool) => {
      const cells: SurfaceTileCoord[] = pool.cells.map((cell) => ({ x: cell.x_tiles, y: cell.y_tiles }));
      surface.seedOilAt(cells, seedOilPerTile);
      return { cells, totalSeeped: 0, lastSeepAtMs: this.worldNow };
    });
    // M10：生成器播种的湿地格（静态标记，不蒸发）——关卡加载时一次性写入 SurfaceGrid。
    if (level.ecology_features?.wetland) {
      surface.seedWetAt(level.ecology_features.wetland.cells.map((cell) => ({ x: cell.x_tiles, y: cell.y_tiles })));
    }
    // 沙盒物体（藤蔓/弹簧/水池/发射器）属于 cave_test 的交互回归用例，
    // 正式第一层的物体一律来自生成的 object_placements（装饰点；I13 起不再有补给站）。
    // I28：正式图的交互物（弹簧/可燃藤蔓/金属残骸）由生成器按面积与生态主题写进 object_placements（prop_），
    // 已按体型、安全区与跨类型占用落位；不再在前六个遭遇点硬塞 formalProps。
    // I11：教学只放固定的教学对象（藤蔓/弹簧）；开发沙盒仍用 D23/D25 回归物体。
    const placements = this.tutorialMode
      ? TUTORIAL_CONFIG.objects.map((entry) => ({ objectId: entry.objectId, x: entry.x, y: entry.y }))
      : this.sandboxMode
        ? [...SANDBOX_OBJECT_PLACEMENTS]
        : this.levelObjectPlacements(level, OBJECT_FILE.entries);
    const world = new InteractionWorld(
      OBJECT_FILE.entries,
      placements,
      surface,
      TILE_SIZE,
    );
    this.interactionWorld = world;
    // I05：风束等区域效果按真实岩墙截断、不隔墙生效（深水不挡风）。
    const wallSource = {
      widthTiles: grid.widthTiles,
      heightTiles: grid.heightTiles,
      isWalkable: (x: number, y: number) => grid.inBounds(x, y) && grid.terrainIdAt(x, y) !== 'wall',
    };
    world.setLineClearQuery((from, to) => hasPixelLineOfSight(wallSource, from, to));
    this.wallSource = wallSource;
    this.launcherGraphics = this.add.graphics().setDepth(PLACED_OVERLAY_DEPTH);
    this.surfaceGraphics = this.add.graphics().setDepth(ICE_OVERLAY_DEPTH);
    this.oilGraphics = this.add.graphics().setDepth(OIL_OVERLAY_DEPTH);
    this.steamGraphics = this.add.graphics().setDepth(PLACED_OVERLAY_DEPTH);
    this.itemShadowGraphics = this.add.graphics().setDepth(ITEM_SHADOW_DEPTH);

    for (const state of world.objects) {
      const anchor = factory.anchorOf(state.definition.asset_id);
      const sprite = this.add
        .image(state.x, state.y, state.definition.asset_id)
        .setOrigin(anchor.x, anchor.y)
        .setDepth(SANDBOX_OBJECT_DEPTH);
      const group = this.sandboxSprites.get(state.definition.id);
      if (group) group.push(sprite);
      else this.sandboxSprites.set(state.definition.id, [sprite]);
    }

    const items = this.physics.add.group({ allowGravity: false });
    this.itemGroup = items;
    const playerSprite = this.playerSprite;
    if (!playerSprite) throw new Error('创建交互前缺少玩家精灵');
    // Arcade 对「组 vs 单个精灵」的 overlap 回调参数顺序是 (精灵, 组内成员)：第二个参数才是道具。
    // 旧代码取第一个参数，道具撞玩家/敌人的结算从未执行（I07 浏览器实测发现）。
    this.physics.add.overlap(items, playerSprite, (_player, itemSprite) => {
      this.handleItemPlayer(itemSprite as Phaser.Physics.Arcade.Image);
    });
    // 投掷物必须真的被墙挡住：光靠每帧采样球心所在格，球会停在墙体内部（看起来像穿墙）。
    // 深水不是墙（瓶子落水该爆而不是被挡住），所以用 processCallback 只放行岩墙格。
    this.physics.add.collider(
      items,
      blockers,
      (itemObj) => this.handleItemWallContact(itemObj as Phaser.Physics.Arcade.Image),
      (itemObj, blockerObj) =>
        this.canCollideWithBlocker(
          itemObj as Phaser.Physics.Arcade.Image,
          blockerObj as Phaser.Physics.Arcade.Sprite,
        ),
      this,
    );
    if (this.projectiles) {
      this.physics.add.overlap(this.projectiles, items, (projectile, itemSprite) => {
        this.handleProjectileItem(
          projectile as Phaser.Physics.Arcade.Image,
          itemSprite as Phaser.Physics.Arcade.Image,
        );
      });
    }
    for (const target of this.targets) {
      this.physics.add.overlap(items, target.sprite, (_targetSprite, itemSprite) => {
        this.handleItemTarget(itemSprite as Phaser.Physics.Arcade.Image, target);
      });
    }

    const keyboard = this.input.keyboard;
    if (keyboard) {
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
      keyboard.on('keydown-E', this.handleInteractKey, this);
    }
    // M4（解决 I50）：Boss 腔预置场地投射器，见 spawnBossArenaLauncher 注释。
    this.spawnBossArenaLauncher(level.ecology_features?.boss_arena?.launcher ?? null);

    if (!this.sandboxMode && this.activeMap?.layerOne) {
      // I10 / §13#8：出口在 Boss 战区域内的安全格（生成器按 3×3 地面、可达、避开 Boss 落点选出），不再固定用 bossGate。
      const gate = this.activeMap.layerOne.exit;
      this.exitSprite = this.add
        .image((gate.xTiles + 0.5) * TILE_SIZE, (gate.yTiles + 0.5) * TILE_SIZE, 'object_layer_gate')
        .setOrigin(0.5, 1)
        .setDepth(EXIT_GATE_DEPTH)
        .setVisible(false);
    }

    if (this.tutorialMode) {
      // I11：教学出口（复用出口素材），全部前置步骤完成后才显示、才可 E。
      const exitTile = TUTORIAL_CONFIG.exitTile;
      this.exitSprite = this.add
        .image((exitTile.x + 0.5) * TILE_SIZE, (exitTile.y + 0.5) * TILE_SIZE, 'object_layer_gate')
        .setOrigin(0.5, 1)
        .setDepth(EXIT_GATE_DEPTH)
        .setVisible(false);
    }

    this.throwCooldown.reset();
    this.springGate.reset();
    this.itemPairGate.reset();
    this.refreshSandboxVisuals();
    this.registry.set('scene.lastThrow', null);
    this.registry.set('scene.lastPayload', null);
    this.registry.set('scene.lastSpringLaunch', null);
    this.registry.set('scene.lastLanding', null);
    this.registry.set('scene.lastBlast', null);
    this.registry.set('scene.lastAttract', null);
    this.registry.set('scene.lastTether', null);
    this.registry.set('scene.lastLauncher', null);
    this.registry.set('scene.lastStatus', null);
    this.registry.set('scene.lastContact', null);
    this.registry.set('scene.lastItemCollision', null);
    this.registry.set('scene.transformed', false);
    this.registry.set('scene.form', { active: false });
    this.registry.set('scene.lastPeachRing', null);
    this.registry.set('scene.lastPeachRingHit', null);
    this.registry.set('scene.peachBlockedHit', null);
    this.registry.set('scene.lastSpecialDrop', null);
    this.registry.set('scene.springLaunches', 0);
    this.syncInteractionState();
  }

  /**
   * 关卡物体点位 → 交互世界 placements（格坐标）。
   * 未登记的 `definition_id` 一律丢掉：地图生成器与 objects 表各自演进，
   * 不能让一个未知 id 把整局崩掉；同格同定义去重，避免两份精灵抢同一份状态。
   */
  private levelObjectPlacements(
    level: LevelDefinition,
    definitions: readonly ObjectDefinition[],
  ): ObjectPlacement[] {
    const known = new Set(definitions.map((entry) => entry.id));
    const used = new Set<string>();
    const placements: ObjectPlacement[] = [];
    for (const entry of level.object_placements) {
      if (!known.has(entry.definition_id)) continue;
      const key = `${entry.definition_id}@${entry.x_tiles},${entry.y_tiles}`;
      if (used.has(key)) continue;
      used.add(key);
      placements.push({
        objectId: entry.definition_id,
        x: entry.x_tiles,
        y: entry.y_tiles,
      });
    }
    return placements;
  }

  /** D23 调试补给：只在 DEV / ?debug=1 发放，不改默认库存与正式关卡。 */
  private grantDebugSupply(): void {
    // I11：教学不依赖 debug 补给（设计 §2.1），只在开发沙盒发放。
    const enabled = isDebugEnabled() && this.sandboxMode && !this.tutorialMode;
    const granted: Array<{ itemId: string; count: number }> = [];
    if (enabled) {
      for (const supply of DEBUG_SUPPLY) {
        if (!ITEM_CATALOG.has(supply.itemId)) continue;
        this.runState.inventory.grantItem(supply.itemId, supply.count);
        granted.push({ itemId: supply.itemId, count: supply.count });
      }
    }
    this.registry.set('scene.debugSupply', { enabled, grants: granted });
  }

  private isFragile(definition: ItemDefinition): boolean {
    return definition.tags.includes('fragile');
  }

  private terrainStateAt(x: number, y: number): 'wall' | 'water' | 'open' {
    const grid = this.grid;
    if (!grid) return 'wall';
    const tileX = tileIndexOf(x);
    const tileY = tileIndexOf(y);
    if (grid.collides(tileX, tileY)) return 'wall';
    const definition = grid.definitionAt(tileX, tileY);
    if (definition !== null && !definition.walkable && definition.swimmable) return 'water';
    return 'open';
  }

  private tryItemObject(runtime: ItemRuntime, current: Vector2): boolean {
    const world = this.interactionWorld;
    if (!world) return false;
    const fragile = this.isFragile(runtime.definition);
    const springable = runtime.definition.capabilities.springable === true;
    for (const state of world.objects) {
      if (!fragile && !(springable && state.definition.tags.includes('spring'))) continue;
      const distanceSq = distanceSquaredToSegment(state.x, state.y, runtime.previous, current);
      if (distanceSq > THROW_HIT_RADIUS * THROW_HIT_RADIUS) continue;
      if (fragile) {
        this.burstItem(runtime, 'projectile_hit', { x: state.x, y: state.y });
        return true;
      }
      return this.handleSpringContact(
        runtime,
        objectInteractionEntity(state),
        `${state.definition.id}@${state.x},${state.y}`,
        state.definition.component_params,
      );
    }
    for (const other of this.itemRuntimes) {
      if (other === runtime || !other.placed) continue;
      const distanceSq = distanceSquaredToSegment(
        other.sprite.x,
        other.sprite.y,
        runtime.previous,
        current,
      );
      if (distanceSq > THROW_HIT_RADIUS * THROW_HIT_RADIUS) continue;
      const tags = other.definition.tags;
      if (fragile) {
        // 瓶子撞到场上道具即破碎；是否点燃附近炸弹由 burstItem 按载荷是否为热源（R14）统一判定，
        // 不再把任意瓶子（水/冰/风/油）都当作热源。
        this.burstItem(runtime, 'projectile_hit', { x: other.sprite.x, y: other.sprite.y });
        return true;
      }
      // I07：撞击炸弹按法向冲量 J=(1+e)·m_eff·vn 与 impact_threshold 比较（R15），不再无条件引爆；
      // 未达门槛时继续走普通碰撞推动。
      if (tags.includes('detonatable') && other.armed && !other.triggered) {
        const impact = this.itemImpact(runtime, other);
        if (impact && this.maybeTriggerBomb(other, impact.impulse, this.collisionEntity(runtime), 'collision')) {
          return true;
        }
      }
      if (springable && tags.includes('spring')) {
        return this.handleSpringContact(
          runtime,
          this.placedEntity(other),
          other.id,
          other.definition.payload,
        );
      }
    }
    return this.tryItemCollision(runtime, current);
  }

  /**
   * I07 / 设计 §6.1：运动道具对另一个实体的接触冲击。
   * vn 为接触前法线相对接近速度（分离或擦过为 0），m_eff 为有效质量（固定/锚定目标用运动体质量），
   * J=(1+e)·m_eff·vn 为法向冲量；伤害另由能量 0.5·m_eff·vn² 经门槛与上限换算（规则 collision_damage）。
   */
  private impactBetween(
    moving: ItemRuntime,
    targetPosition: Vector2,
    targetVelocity: Vector2,
    targetMass: number | null,
    targetRestitution = 0,
  ): { normal: Vector2; approachSpeed: number; effectiveMass: number; impulse: number } | null {
    const body = moving.sprite.body as Phaser.Physics.Arcade.Body | null;
    if (!body) return null;
    const normal =
      normalizeAimVector(targetPosition.x - moving.sprite.x, targetPosition.y - moving.sprite.y) ??
      normalizeAimVector(body.velocity.x, body.velocity.y) ??
      moving.direction;
    const approachSpeed = normalApproachSpeed(
      { x: body.velocity.x - targetVelocity.x, y: body.velocity.y - targetVelocity.y },
      normal,
    );
    const mEff = effectiveMass(moving.definition.physical.mass, targetMass);
    const restitution = Math.min(
      moving.definition.physical.restitution,
      targetMass === null ? moving.definition.physical.restitution : targetRestitution,
    );
    return {
      normal,
      approachSpeed,
      effectiveMass: mEff,
      impulse: impactImpulse(mEff, approachSpeed, restitution),
    };
  }

  private itemImpact(moving: ItemRuntime, other: ItemRuntime): ReturnType<GameScene['impactBetween']> {
    const otherBody = other.sprite.body as Phaser.Physics.Arcade.Body | null;
    const anchored = other.definition.physical.anchored;
    return this.impactBetween(
      moving,
      { x: other.sprite.x, y: other.sprite.y },
      { x: otherBody?.velocity.x ?? 0, y: otherBody?.velocity.y ?? 0 },
      anchored ? null : other.definition.physical.mass,
      other.definition.physical.restitution,
    );
  }

  /** R11：投出/滚动的球也能撞动其它道具，包括已经滚停的球（D26）。I07：按 §6.1 冲击模型与接触对去重结算。 */
  private tryItemCollision(runtime: ItemRuntime, current: Vector2): boolean {
    if (this.isFragile(runtime.definition)) return false;
    const body = runtime.sprite.body as Phaser.Physics.Arcade.Body | null;
    const world = this.interactionWorld;
    if (!body || !world || body.velocity.length() < INTERACTION_PLACEHOLDERS.rollingStopSpeed) {
      return false;
    }
    // I21：斥力球碰撞不触发斥力，与保龄球一样按 R11 碰撞反弹（collisionEntity 去掉 repulsion_source）。
    const source = this.collisionEntity(runtime);
    for (const other of this.itemRuntimes) {
      if (other === runtime || other.captured) continue;
      const distanceSq = distanceSquaredToSegment(
        other.sprite.x,
        other.sprite.y,
        runtime.previous,
        current,
      );
      if (distanceSq > THROW_HIT_RADIUS * THROW_HIT_RADIUS) continue;
      const target = this.runtimeEntity(other);
      const rules = matchingRules('collision', source, target);
      if (!rules.some((rule) => rule.design_rule_id === 'R11')) continue;
      const impact = this.itemImpact(runtime, other);
      // 分离/同向擦过：没有正面撞击。
      if (!impact || impact.approachSpeed < INTERACTION_PLACEHOLDERS.rollingStopSpeed) return true;
      const effect = resolveActorRuleEffects(
        'collision',
        source,
        target,
        {
          mass: impact.effectiveMass,
          speed: impact.approachSpeed,
          impulse: impact.impulse,
          direction: impact.normal,
        },
        { limiter: world.limiter, nowMs: this.worldNow },
      );
      // 接触对冷却内（R11 contact_pair_cooldown）不重复结算。
      if (effect.ruleIds.length === 0) return true;
      this.applyActorEffects([effect]);
      const mass = Math.max(0.0001, runtime.definition.physical.mass);
      body.velocity.x -= (impact.normal.x * effect.impulse) / mass;
      body.velocity.y -= (impact.normal.y * effect.impulse) / mass;
      this.lastItemCollision = {
        at: this.worldNow,
        sourceId: runtime.id,
        targetId: other.id,
        sourceItemId: runtime.definition.id,
        targetItemId: other.definition.id,
        approachSpeed: impact.approachSpeed,
        effectiveMass: impact.effectiveMass,
        impulse: effect.impulse,
        damage: effect.damage,
        ruleIds: effect.ruleIds,
        designRuleIds: effect.designRuleIds,
      };
      this.registry.set('scene.lastItemCollision', this.lastItemCollision);
      return true;
    }
    return false;
  }

  private handleSpringContact(
    runtime: ItemRuntime,
    springEntity: InteractionEntity,
    springId: string,
    params: { spring_impulse?: number; vertical_velocity?: number; gravity?: number; retrigger_ms?: number } | undefined,
  ): boolean {
    const world = this.interactionWorld;
    const body = runtime.sprite.body as Phaser.Physics.Arcade.Body | null;
    if (!world || !body) return false;
    const speed = body.velocity.length();
    if (speed < INTERACTION_PLACEHOLDERS.springMinSourceSpeed) return false;

    const entity = this.runtimeEntity(runtime);
    const result = world.springLaunchEntities(springEntity, entity, params);
    if (!result) return false;
    // I22：重触发冷却按「弹簧 × 被弹道具」对象对计，不再按 springId 全局冷却（一个球弹起不挡另一个球）。
    if (!this.springGate.tryStart(`${springId}|${runtime.id}`, this.worldNow, result.launch.retriggerMs)) {
      return false;
    }

    runtime.direction = { x: body.velocity.x / speed, y: body.velocity.y / speed };
    runtime.throwTarget = null;
    runtime.gravity = result.launch.gravity;
    runtime.height = launchHeight(result.launch.verticalVelocity);
    // 保留来源水平速度：弹簧只补充伪高度，不把球钉在原地。
    this.springLaunches += 1;
    if (runtime.definition.id === 'bowling_ball') this.tutorialCounters.ballSpringLaunches += 1;
    this.lastSpringLaunch = {
      objectId: springId,
      itemId: runtime.definition.id,
      runtimeId: runtime.id,
      designRuleId: result.designRuleId,
      ruleIds: result.ruleIds,
      at: this.worldNow,
      verticalVelocity: result.launch.verticalVelocity,
      gravity: result.launch.gravity,
    };
    this.registry.set('scene.lastSpringLaunch', this.lastSpringLaunch);
    this.registry.set('scene.springLaunches', this.springLaunches);
    return true;
  }

  private surfaceEntityAt(x: number, y: number): InteractionEntity | null {
    const surface = this.surfaceGrid;
    if (!surface) return null;
    const tile = { x: tileIndexOf(x), y: tileIndexOf(y) };
    if (surface.iceAt(tile.x, tile.y)) {
      return actorInteractionEntity('surface-ice', x, y, { tags: ['ice'] });
    }
    if (surface.oilAt(tile.x, tile.y)) {
      return actorInteractionEntity('surface-oil', x, y, { tags: ['oil'] });
    }
    return null;
  }

  private applyRollingFriction(runtime: ItemRuntime, deltaMs: number, keepMoving = false): void {
    const body = runtime.sprite.body as Phaser.Physics.Arcade.Body | null;
    const surface = this.surfaceGrid;
    if (!body || !surface) return;
    const speed = body.velocity.length();
    if (speed <= 0) return;
    const baseFriction = surface.frictionAt(
      tileIndexOf(runtime.sprite.x),
      tileIndexOf(runtime.sprite.y),
    );
    const surfaceEntity = this.surfaceEntityAt(runtime.sprite.x, runtime.sprite.y);
    const contact = surfaceEntity
      ? resolveActorRuleEffects('contact_tick', surfaceEntity, this.runtimeEntity(runtime), {
          frictionMultiplier: baseFriction,
        })
      : null;
    const surfaceFriction = contact?.frictionMultiplier ?? baseFriction;
    if (contact?.designRuleIds.includes('R13')) {
      this.registry.set('scene.lastContactTick', {
        at: this.worldNow,
        targetId: runtime.id,
        surface: surfaceEntity?.tags[0] ?? null,
        frictionMultiplier: surfaceFriction,
        ruleIds: contact.ruleIds,
        designRuleIds: contact.designRuleIds,
      });
    }
    // 磁场内的道具从静止起步时速度很低，不能被停滚阈值直接归零（I21）；其余按摩擦耗散到阈值停稳（I20）。
    const next = keepMoving
      ? speed * Math.exp(-Math.max(0, runtime.definition.physical.friction) * Math.max(0, surfaceFriction) * (Math.max(0, deltaMs) / 1000))
      : rollingStep(
          speed,
          deltaMs,
          runtime.definition.physical.friction,
          surfaceFriction,
        );
    if (next <= 0) {
      runtime.sprite.setVelocity(0, 0);
      return;
    }
    const scale = next / speed;
    runtime.sprite.setVelocity(body.velocity.x * scale, body.velocity.y * scale);
  }

  /**
   * 1.2 第 6 步：建瓦片 v2 外观。保护区＝出生安全区、已经建好的交互物/敌人/资源/出口等场景对象、Boss 入口与落点；
   * Boss 腔内部不放装饰精灵。只做视觉，不加碰撞。
   */
  private buildTilesV2(grid: TerrainGrid, activeMap: ActiveMap, withLighting: boolean): TerrainV2Layer {
    const level = activeMap.level;
    const zones: ProtectedZone[] = [{ xTiles: level.spawn.x_tiles, yTiles: level.spawn.y_tiles, radiusTiles: 4 }];
    for (const child of this.children.list) {
      if (!(child instanceof Phaser.GameObjects.Image) && !(child instanceof Phaser.GameObjects.Sprite)) continue;
      if (child.depth < 5 || child.depth > 13.5) continue;
      zones.push({ xTiles: Math.floor(child.x / TILE_SIZE), yTiles: Math.floor((child.y - 1) / TILE_SIZE), radiusTiles: 2 });
    }
    const layerOne = activeMap.layerOne;
    const noSpriteRects: { xTiles: number; yTiles: number; widthTiles: number; heightTiles: number }[] = [];
    if (layerOne) {
      zones.push({ ...layerOne.exit, radiusTiles: 3 }, { ...layerOne.bossGate, radiusTiles: 4 }, { ...layerOne.bossSpawn, radiusTiles: 4 });
      for (const encounter of layerOne.encounters) zones.push({ xTiles: encounter.x_tiles, yTiles: encounter.y_tiles, radiusTiles: 2 });
      for (const point of layerOne.resourcePoints) zones.push({ ...point, radiusTiles: 2 });
      for (const prop of layerOne.props) zones.push({ ...prop.point, radiusTiles: 2 });
      for (const tip of layerOne.tipContents) zones.push({ ...tip.point, radiusTiles: 2 });
      const boss = layerOne.nodes.find((node) => node.role === 'boss');
      if (boss) noSpriteRects.push(boss.interior);
    }
    const layer = createTerrainV2Layer(this, {
      grid,
      themes: layerOne?.themes,
      seed: activeMap.seed,
      protectedZones: zones,
      noSpriteRects,
      spawnLantern: layerOne ? { xTiles: level.spawn.x_tiles, yTiles: level.spawn.y_tiles } : null,
      sandbox: !layerOne,
      lighting: withLighting,
      groundAmbient: LIGHTING_V2.ambient,
      wallAmbient: LIGHTING_V2.wall.ambient,
      wallLightScale: LIGHTING_V2.wall.lightScale,
      wallEdgeKeep: LIGHTING_V2.wall.edgeKeep,
      waterAmbient: LIGHTING_V2.water.ambient,
      waterLightScale: LIGHTING_V2.water.lightScale,
    });
    const covered = zones.slice(1).filter((zone) => layer.isCovered(zone.xTiles, zone.yTiles)).length;
    this.registry.set('scene.tilesV2Covered', covered);
    return layer;
  }

  /** 1.2 第 6 步：物件/角色按脚点 y 排序（墙顶 10.5 在排序带之上）；站在发光植物前面时把它的发光层藏起来，免得亮点画在角色身上。 */
  private applyYSortDepths(): void {
    const player = this.playerSprite;
    if (player) player.setDepth(ySortDepth(player.y));
    for (const enemy of this.enemies) enemy.target.sprite.setDepth(ySortDepth(enemy.target.sprite.y));
    if (this.boss) this.boss.target.sprite.setDepth(ySortDepth(this.boss.target.sprite.y));
    const decor = this.tilesV2?.decor;
    if (!decor || !player) return;
    const half = 10;
    for (const item of decor) {
      const emissive = item.emissive;
      if (!emissive || !emissive.visible) continue;
      const bounds = item.sprite;
      const overlaps = player.x + half > bounds.x - bounds.displayWidth / 2
        && player.x - half < bounds.x + bounds.displayWidth / 2
        && player.y > bounds.y - bounds.displayHeight * bounds.originY
        && player.y - 30 < bounds.y + bounds.displayHeight * (1 - bounds.originY);
      emissive.setAlpha(overlaps && player.y > item.sortY ? 0 : 0.95);
    }
  }

  /**
   * 1.2 打磨 c：墙顶挡人。PRE_RENDER（在伪高度与 Y 排序之后）按真实帧时间推进淡出强度；
   * 剪影来源＝敌人/训练靶、Boss、出口、资源点、掉落物、场上道具、交互物件（被墙顶盖住才画）。
   */
  private applyWallTopFade(): void {
    const fade = this.wallTopFade;
    if (!fade) return;
    const player = this.playerSprite;
    const sources = new Set<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite>();
    for (const target of this.targets) sources.add(target.sprite);
    if (this.boss) sources.add(this.boss.target.sprite);
    if (this.exitSprite) sources.add(this.exitSprite);
    for (const resource of this.resourceRuntimes) if (!resource.collected) sources.add(resource.sprite);
    for (const loot of this.loots) sources.add(loot.sprite);
    for (const item of this.itemRuntimes) sources.add(item.sprite);
    for (const group of this.sandboxSprites.values()) for (const sprite of group) sources.add(sprite);
    fade.update(this.game.loop.delta, player && player.active ? { x: player.x, y: player.y } : null, [...sources]);
    this.registry.set('scene.wallTopFade', fade.stats);
  }

  /** 分块显隐只在可见集合变化时写属性，每帧只重算视口矩形。 */
  private initTerrainCulling(layer: TerrainLayer): void {
    this.chunkRects = layer.chunks.map((chunk) => chunk.rect);
    const extra = this.tilesV2?.chunks;
    this.chunkObjects = layer.chunks.map((chunk, index) => [...chunk.objects, ...(extra?.[index]?.objects ?? [])]);
    this.chunkVisible = layer.chunks.map(() => true);
    this.animatedTerrain = layer.animatedTiles;
    this.terrainFrameStep = 0;
    this.updateTerrainCulling();
    this.registry.set('scene.terrainChunks', layer.chunks.length);
    this.registry.set('scene.animatedWaterTiles', layer.animatedTiles.length);
    this.time.addEvent({
      delay: TERRAIN_ANIMATION_STEP_MS,
      loop: true,
      callback: () => this.stepTerrainAnimation(),
    });
  }

  /** 水体按交付帧率轮播：只推可见块内的精灵，隐藏块留到下一次进入视野再对齐。 */
  private stepTerrainAnimation(): void {
    const tiles = this.animatedTerrain;
    if (tiles.length === 0) return;
    this.terrainFrameStep += 1;
    for (const tile of tiles) {
      if (!tile.sprite.visible) continue;
      tile.sprite.setFrame(tile.baseFrame + (this.terrainFrameStep + tile.offset) % tile.frameCount);
    }
  }

  private updateTerrainCulling(): void {
    const chunks = this.chunkRects;
    if (chunks.length === 0) return;
    const camera = this.cameras.main;
    // v2：用相机真实可见区（worldView）＋小余量（墙顶上移 16px、高精灵 32px）；v1 保持 1.1 的滚动位置＋256 余量。
    const view = this.tilesV2Active && camera.worldView.width > 0
      ? { xPx: camera.worldView.x, yPx: camera.worldView.y, widthPx: camera.worldView.width, heightPx: camera.worldView.height }
      : visibleWorldRect(
        camera.scrollX,
        camera.scrollY,
        camera.width,
        camera.height,
        camera.zoom,
      );
    const visible = visibleChunkIndices(chunks, TILE_SIZE, view, this.tilesV2Active ? TILES_V2_CULL_MARGIN_PX : TERRAIN_CULL_MARGIN_PX);
    const next = chunks.map(() => false);
    for (const index of visible) next[index] = true;
    let changed = false;
    for (let i = 0; i < next.length; i += 1) {
      if ((next[i] ?? false) === (this.chunkVisible[i] ?? false)) continue;
      this.chunkVisible[i] = next[i] ?? false;
      changed = true;
    }
    if (!changed) return;
    this.syncTerrainCulling();
  }

  private syncTerrainCulling(): void {
    let visibleObjects = 0;
    let visibleChunks = 0;
    for (let i = 0; i < this.chunkObjects.length; i += 1) {
      const shown = this.chunkVisible[i] ?? false;
      if (shown) visibleChunks += 1;
      for (const obj of this.chunkObjects[i] ?? []) {
        if (
          obj instanceof Phaser.GameObjects.Image
          || obj instanceof Phaser.GameObjects.Sprite
          || obj instanceof Phaser.GameObjects.Graphics
          || obj instanceof Phaser.GameObjects.Blitter
        ) {
          obj.setVisible(shown);
          if (shown) visibleObjects += 1;
        }
      }
    }
    this.registry.set('scene.visibleChunks', visibleChunks);
    this.registry.set('scene.visibleTerrainSprites', visibleObjects);
  }

  private registerLayerOneDiagnostics(layerOne: ActiveMap['layerOne']): void {
    if (!layerOne) {
      this.registry.set('scene.layerOne', null);
      return;
    }
    this.registry.set('scene.layerOne', {
      nodes: layerOne.nodes.map((node) => ({
        id: node.id,
        role: node.role,
        bounds: node.bounds,
        center: node.center,
        special: node.special ? node.special.id : null,
      })),
      routes: layerOne.routes,
      spawn: layerOne.spawn,
      bossGate: layerOne.bossGate,
      exit: layerOne.exit,
      bossSpawn: layerOne.bossSpawn,
      specialEncounter: layerOne.specialEncounter
        ? {
            id: layerOne.specialEncounter.encounter_id,
            enemyIds: layerOne.specialEncounter.enemy_ids,
            x: layerOne.specialEncounter.x_tiles,
            y: layerOne.specialEncounter.y_tiles,
            placement: layerOne.specialEncounter.placement,
            tipIndex: layerOne.specialEncounter.tipIndex,
          }
        : null,
      props: layerOne.props.map((prop) => ({ id: prop.instanceId, objectId: prop.objectId, ...prop.point, theme: prop.theme })),
      encounters: layerOne.encounters.length,
      resourcePoints: layerOne.resourcePoints.length,
      failures: layerOne.failures,
      reachableTiles: layerOne.reachableTiles,
      walkableRatio: layerOne.walkableRatio,
      seed: layerOne.seed,
      attempts: layerOne.attempts,
      usedFallback: layerOne.usedFallback,
      counts: layerOne.counts,
      branches: layerOne.branches ? layerOne.branches.length : 0,
      branchTips: layerOne.branchTips ? layerOne.branchTips.length : 0,
      tipContents: layerOne.tipContents ? layerOne.tipContents.length : 0,
      hydrology: layerOne.hydrology ? {
        mainLake: layerOne.hydrology.mainLake,
        lakes: layerOne.hydrology.lakes.length,
        waterways: layerOne.hydrology.waterways.length,
        bridges: layerOne.hydrology.bridges.length,
        icePoints: layerOne.hydrology.icePoints.length,
        waterRatio: layerOne.hydrology.waterRatio,
      } : null,
      surface: layerOne.surface.counts,
      themes: layerOne.themes.regions.length,
    });
  }

  /**
   * 地图验收只标记 Boss 场入口与 Boss 后出口；出生点不画任何标识。
   * 调试标记只在显式 ?debug=1 时显示，不新增 asset_id。
   */
  private drawLayerOneMarkers(layerOne: ActiveMap['layerOne']): void {
    this.mapMarkerTexts = [];
    // I29 / 设计 1.1 §9：开发地图点位/节点标签不得进入正常发布游玩，只在显式 ?debug=1 时画。
    const enabled = layerOne !== null && isDebugOverlayEnabled();
    this.registry.set('scene.debugMarkers', enabled);
    if (!layerOne || !enabled) return;
    const markers: { label: string; xTiles: number; yTiles: number; color: number }[] = [
      { label: 'Boss 场入口', xTiles: layerOne.bossGate.xTiles, yTiles: layerOne.bossGate.yTiles, color: 0xff6b6b },
      { label: '出口（Boss 后）', xTiles: layerOne.exit.xTiles, yTiles: layerOne.exit.yTiles, color: 0xffe066 },
    ];

    const graphics = this.add.graphics().setDepth(MAP_MARKER_DEPTH);
    for (const marker of markers) {
      const centerX = (marker.xTiles + 0.5) * TILE_SIZE;
      const centerY = (marker.yTiles + 0.5) * TILE_SIZE;
      graphics.fillStyle(marker.color, 0.9);
      graphics.fillCircle(centerX, centerY, 3);
      graphics.lineStyle(1, 0x0b0d10, 0.8);
      graphics.strokeCircle(centerX, centerY, 5);
      const text = this.add
        .text(centerX, centerY - 12, marker.label, {
          fontFamily: 'monospace',
          fontSize: '10px',
          color: '#e6edf3',
          stroke: '#0b0d10',
          strokeThickness: 2,
        })
        .setOrigin(0.5, 1)
        .setDepth(MAP_MARKER_DEPTH + 1);
      this.mapMarkerTexts.push(text);
    }
  }

  private updateItems(deltaMs: number): void {
    const dissipation = (INTERACTION_PLACEHOLDERS.carryHeatDissipationPerSecond * Math.max(0, deltaMs)) / 1000;
    for (const runtime of [...this.itemRuntimes]) {
      const sprite = runtime.sprite;
      if (!sprite.active) {
        this.dropItem(runtime);
        continue;
      }
      // I03：携热物表面热按世界时间自然耗散，不能永燃。
      if (runtime.surfaceHeat > 0) runtime.surfaceHeat = Math.max(0, runtime.surfaceHeat - dissipation);
      if (runtime.pull) {
        this.updateItemPull(runtime, deltaMs);
        runtime.previous = { x: sprite.x, y: sprite.y };
        continue;
      }
      if (runtime.placed) {
        if (runtime.definition.tags.includes('attraction_source')) this.updateMagnet(runtime, deltaMs);
        this.updateStrandedItem(runtime);
        continue;
      }

      if (runtime.height.airborne) {
        // I06：伪高度只推进竖直分量；sprite/body 始终是地面 XY，由 Arcade 积分（不再改写 sprite.y）。
        const before = runtime.height;
        const stepped = stepHeightWithImpact(before, runtime.gravity, deltaMs);
        if (stepped.state.airborne) {
          runtime.height = stepped.state;
        } else {
          const source: InteractionEntity = {
            ...this.runtimeEntity(runtime),
            states: { ...this.runtimeEntity(runtime).states, motion: 'airborne' },
          };
          const impactVelocity = stepped.impactVelocity ?? before.verticalVelocity;
          // I07 / 设计 §6.1：落地冲量 = mass × |vz|（触地瞬间速度）。
          const landing = this.interactionWorld?.resolveLanding(source, impactVelocity) ?? null;
          runtime.height = heightAtRest();
          // 落地冲量是竖直方向的，不再加到水平速度上（旧实现会凭空加速）。
          const speed = this.itemSpeed(sprite);
          if (speed < INTERACTION_PLACEHOLDERS.rollingStopSpeed) sprite.setVelocity(0, 0);
          if (runtime.definition.tags.includes('detonatable') && runtime.armed) {
            this.maybeTriggerBomb(runtime, landing?.impulse ?? 0);
          }
          // M8：道具落地冲量够大时震出附近地下/出土预警中的蠕虫（§6.1 mass×|vz|，与炸弹触发同一份 impulse）。
          this.quakeWormsNear({ x: sprite.x, y: sprite.y }, false, landing?.impulse ?? 0);
          this.registry.set('scene.lastLanding', {
            itemId: runtime.definition.id,
            at: this.worldNow,
            designRuleId: landing?.designRuleId ?? null,
            ruleIds: landing?.ruleIds ?? [],
            impulse: landing?.impulse ?? 0,
            impactVelocity,
            speed,
            x: Math.round(sprite.x),
            y: Math.round(sprite.y),
          });
        }
        runtime.previous = { x: sprite.x, y: sprite.y };
        continue;
      }

      if (runtime.captured) {
        sprite.setVelocity(0, 0);
        runtime.previous = { x: sprite.x, y: sprite.y };
        continue;
      }

      // I18：载荷接触投射器即自动装填并立即发射（同一实例、离开后才能再触发）。
      if (this.tryLauncherContact(runtime)) {
        runtime.previous = { x: sprite.x, y: sprite.y };
        continue;
      }

      const current = { x: sprite.x, y: sprite.y };
      if (this.tryItemObject(runtime, current)) {
        runtime.previous = current;
        continue;
      }
      this.applyItemContact(runtime);

      if (runtime.throwTarget) {
        const dx = runtime.throwTarget.x - current.x;
        const dy = runtime.throwTarget.y - current.y;
        const distance = Math.hypot(dx, dy);
        const step = (this.itemSpeed(sprite) * Math.max(0, deltaMs)) / 1000;
        if (distance <= Math.max(0.5, step)) {
          const landing = { ...runtime.throwTarget };
          this.teleportBody(sprite, landing.x, landing.y);
          runtime.throwTarget = null;
          if (this.isFragile(runtime.definition)) {
            this.burstItem(runtime, 'range_end', landing);
          } else {
            this.settleItem(runtime, { x: sprite.x, y: sprite.y });
            this.registry.set('scene.lastThrowLanding', {
              itemId: runtime.definition.id,
              runtimeId: runtime.id,
              at: this.worldNow,
              x: Math.round(sprite.x),
              y: Math.round(sprite.y),
            });
          }
          runtime.previous = { x: sprite.x, y: sprite.y };
          continue;
        }
        const speed = Math.max(this.itemSpeed(sprite), INTERACTION_PLACEHOLDERS.rollingStopSpeed + 1);
        sprite.setVelocity((dx / distance) * speed, (dy / distance) * speed);
      }

      const terrain = this.terrainStateAt(current.x, current.y);
      if (this.isFragile(runtime.definition)) {
        if (terrain === 'wall' || terrain === 'water') {
          this.burstItem(runtime, 'projectile_hit', current);
          continue;
        }
        if (isBeyondRange(runtime.origin, current, runtime.rangePx)) {
          this.burstItem(runtime, 'range_end', current);
          continue;
        }
      } else {
        const magnetized = this.worldNow < runtime.magnetizedUntilMs;
        const stuckInWater =
          terrain === 'water' &&
          this.surfaceGrid?.isWalkable(tileIndexOf(current.x), tileIndexOf(current.y)) === false;
        const stoppedRolling =
          !magnetized && this.itemSpeed(sprite) <= INTERACTION_PLACEHOLDERS.rollingStopSpeed;
        // I20：滚动类道具不再按投掷射程或第一次撞墙停下——撞墙由 Arcade 按反弹系数反弹，
        // 摩擦耗散到停滚阈值才停稳；陷进墙格/未结冰深水按「停下」处理（之后由滞留计时搬回）。
        if (terrain === 'wall' || stuckInWater || stoppedRolling) {
          sprite.setVelocity(0, 0);
          // I21：斥力球碰撞不触发，停稳立即单次释放并消耗自身（取消旧 1–2 秒等待）。
          if (runtime.definition.tags.includes('repulsion_source')) {
            this.triggerRepulsion(runtime);
            continue;
          }
          this.settleItem(runtime, current);
          runtime.previous = current;
          continue;
        }
        this.applyRollingFriction(runtime, deltaMs, magnetized);
      }
      runtime.previous = current;
    }
  }

  /**
   * 瞬时摆放物理体（发射点、拉拽终点、滞留搬回）：Arcade `Body.reset` 用精灵左上角而不含自定义 body 偏移，
   * 在没有物理步的帧里 postUpdate 会把精灵按偏移差再挪几像素（实测玩家被抓钩拉到墙前后多走 3px）。
   * 这里同步位置、prev/prevFrame 并清速度，摆放结果与目标点一致。
   */
  private teleportBody(sprite: Phaser.Physics.Arcade.Sprite | Phaser.Physics.Arcade.Image, x: number, y: number): void {
    const body = sprite.body as Phaser.Physics.Arcade.Body | null;
    sprite.setPosition(x, y);
    if (!body) return;
    body.setVelocity(0, 0);
    body.updateFromGameObject();
    body.prev.copy(body.position);
    body.prevFrame.copy(body.position);
  }

  private itemSpeed(sprite: Phaser.Physics.Arcade.Image): number {
    const body = sprite.body as Phaser.Physics.Arcade.Body | null;
    return body?.velocity.length() ?? 0;
  }

  /** 设计 §5.3/§5.4/§6.1：固定机关（锚定物、已放置的弹簧与投射器）不受风/磁/斥力/武器推动。 */
  private isFixedRuntime(runtime: ItemRuntime): boolean {
    if (runtime.definition.physical.anchored) return true;
    const tags = runtime.definition.tags;
    return runtime.placed && (tags.includes('spring') || tags.includes('launcher'));
  }

  /** 停稳的可回收保留物被推动时重新进入滚动结算，摩擦耗散后再停稳（I38），避免无阻尼滑行。 */
  private wakeItem(runtime: ItemRuntime): void {
    if (!runtime.placed || runtime.captured || this.isFixedRuntime(runtime)) return;
    if (runtime.definition.inventory.mode !== 'recoverable') return;
    runtime.placed = false;
    runtime.settleToPlace = true;
    runtime.throwTarget = null;
    runtime.sprite.setDepth(THROW_DEPTH);
    runtime.origin = { x: runtime.sprite.x, y: runtime.sprite.y };
    runtime.previous = { x: runtime.sprite.x, y: runtime.sprite.y };
  }

  /** 统一的「给道具加速度增量」：固定机关与被磁铁锁住的道具不动；停稳物被唤醒。 */
  private pushItem(runtime: ItemRuntime, dvx: number, dvy: number): boolean {
    if (this.isFixedRuntime(runtime) || runtime.captured || runtime.pull) return false;
    const body = runtime.sprite.body as Phaser.Physics.Arcade.Body | null;
    if (!body || !Number.isFinite(dvx) || !Number.isFinite(dvy)) return false;
    if (dvx === 0 && dvy === 0) return false;
    body.velocity.x += dvx;
    body.velocity.y += dvy;
    this.wakeItem(runtime);
    return true;
  }

  /**
   * 保留型道具落地即转为「场上的一个实例」：停止推进、进入放置深度，之后可走近按 E 捡回。
   * 返回 false 表示该道具不走这套流程（瓶子破碎、斥力球停稳即释放）。
   */
  private settleItem(runtime: ItemRuntime, at: Vector2): boolean {
    if (!runtime.settleToPlace) return false;
    if (runtime.definition.inventory.mode !== 'recoverable') return false;
    runtime.settleToPlace = false;
    runtime.placed = true;
    runtime.launcherDamageBonus = 0;
    runtime.strandedSinceMs = null;
    runtime.sprite.setVelocity(0, 0);
    runtime.sprite.setDepth(PLACED_DEPTH);
    this.launcherGate.rested(runtime.id);
    // I21：磁铁停稳才开始吸引，寿命从首次停稳计（被投射器再发射后落地恢复吸引，不重置寿命）。
    if (runtime.definition.tags.includes('attraction_source') && runtime.attractStartedAtMs === null) {
      runtime.attractStartedAtMs = this.worldNow;
    }
    this.registry.set('scene.lastSettle', {
      itemId: runtime.definition.id,
      runtimeId: runtime.id,
      at: this.worldNow,
      x: Math.round(at.x),
      y: Math.round(at.y),
      wallBounces: runtime.wallBounces,
      travelledPx: Math.round(Math.hypot(at.x - runtime.origin.x, at.y - runtime.origin.y)),
    });
    return true;
  }

  /**
   * 设计口径「球出界或落入无法到达区域约 6 秒后回到玩家附近」：
   * 卡在岩墙格里或停在未结冰的深水里都算无法到达，超时后搬回玩家脚边等拾取。
   */
  private updateStrandedItem(runtime: ItemRuntime): void {
    const sprite = runtime.sprite;
    const inBounds = this.physics.world.bounds.contains(sprite.x, sprite.y);
    const terrain = this.terrainStateAt(sprite.x, sprite.y);
    const stranded =
      !inBounds ||
      terrain === 'wall' ||
      (terrain === 'water' &&
        this.surfaceGrid?.isWalkable(tileIndexOf(sprite.x), tileIndexOf(sprite.y)) === false);
    if (!stranded) {
      runtime.strandedSinceMs = null;
      return;
    }
    if (runtime.strandedSinceMs === null) {
      runtime.strandedSinceMs = this.worldNow;
      return;
    }
    if (this.worldNow - runtime.strandedSinceMs < ITEM_STRANDED_MS) return;
    const player = this.playerSprite;
    if (!player) return;
    const x = player.x + ITEM_RETURN_OFFSET_X;
    const y = player.y + ITEM_RETURN_OFFSET_Y;
    this.teleportBody(sprite, x, y);
    runtime.origin = { x, y };
    runtime.previous = { x, y };
    runtime.strandedSinceMs = null;
    this.registry.set('scene.lastStrandedReturn', {
      itemId: runtime.definition.id,
      at: this.worldNow,
      x: Math.round(x),
      y: Math.round(y),
    });
  }

  /**
   * I21 / 设计 1.1 §5.5、§13#5：斥力球停稳立即释放一次径向斥力并消耗自身。
   * 推可移动道具、敌人与玩家；固定机关与被磁铁锁住的道具不推；受墙体遮挡（world.repulsionAt）。
   * 角色受推以短时速度叠加交给 Arcade，与墙体碰撞，不穿墙、不卡墙。
   */
  private triggerRepulsion(runtime: ItemRuntime): void {
    const world = this.interactionWorld;
    if (!world || runtime.triggered) return;
    runtime.triggered = true;
    const center = { x: runtime.sprite.x, y: runtime.sprite.y };
    const source = this.runtimeEntity(runtime);
    const impulse = Number(runtime.definition.payload?.radial_impulse ?? REPULSION_CONFIG.fallbackImpulse);
    const fixedIds = new Set(
      this.itemRuntimes.filter((item) => this.isFixedRuntime(item) || item.captured).map((item) => item.id),
    );
    const actors = this.actorEntities(runtime).filter((actor) => !fixedIds.has(actor.id));
    const result = world.repulsionAt(source, center, REPULSION_CONFIG.radiusPx, impulse, actors);
    // M1：同一次斥力释放算一个事件链，供连锁加分判定。
    this.applyActorEffects(result.effects, `repulsion:${runtime.id}`);
    this.spawnAreaBurst(center, REPULSION_CONFIG.radiusPx, runtime.definition);
    this.lastBlast = {
      itemId: runtime.definition.id,
      runtimeId: runtime.id,
      kind: 'repulsion',
      at: this.worldNow,
      center: { x: Math.round(center.x), y: Math.round(center.y) },
      radiusPx: REPULSION_CONFIG.radiusPx,
      ruleIds: result.ruleIds,
      designRuleIds: result.designRuleIds,
      affected: result.effects.map((effect) => effect.targetId),
      impulses: result.effects.map((effect) => ({ targetId: effect.targetId, impulse: Math.round(effect.impulse) })),
      excludedFixed: [...fixedIds],
    };
    this.registry.set('scene.lastBlast', this.lastBlast);
    this.dropItem(runtime);
    this.syncInteractionState();
  }

  /**
   * I21 / 设计 1.1 §5.5、§13#4：停稳的磁铁在半径内持续吸引**可移动道具**——
   * 固定机关、角色（玩家/敌人/Boss）、空中与被拉拽中的道具排除；受墙体遮挡；按质量/距离/阻力（magnetPullStep）；
   * 距中心够近即捕获（停止震荡、锁定，不自动收入背包）。寿命到期停止吸引、释放捕获物，磁铁留在原地可 E 回收。
   */
  private updateMagnet(runtime: ItemRuntime, deltaMs: number): void {
    const world = this.interactionWorld;
    if (!world) return;
    if (runtime.attractStartedAtMs === null) runtime.attractStartedAtMs = this.worldNow;
    if (!magnetActive(runtime.attractStartedAtMs, this.worldNow)) {
      if (!runtime.magnetSpent) {
        runtime.magnetSpent = true;
        const released = this.releaseCaptured(runtime);
        this.lastAttract = {
          itemId: runtime.definition.id,
          runtimeId: runtime.id,
          at: this.worldNow,
          expired: true,
          released,
        };
        this.registry.set('scene.lastAttract', this.lastAttract);
      }
      return;
    }
    const radius = Number(runtime.definition.payload?.radius_px ?? MAGNET_CONFIG.fallbackRadiusPx);
    const center = { x: runtime.sprite.x, y: runtime.sprite.y };
    const source = this.runtimeEntity(runtime);
    const affected: string[] = [];
    const captured: string[] = [];
    const ruleIds = new Set<string>();
    const designRuleIds = new Set<string>();
    for (const target of this.itemRuntimes) {
      if (target === runtime || !target.sprite.active) continue;
      if (target.captured || target.pull || target.height.airborne || this.isFixedRuntime(target)) continue;
      const distance = Math.hypot(target.sprite.x - center.x, target.sprite.y - center.y);
      if (distance > radius) continue;
      if (!this.isLineClear(center, target.sprite)) continue;
      const entity = this.runtimeEntity(target);
      const attractRules = matchingRules('area_tick', source, entity).filter((rule) => rule.design_rule_id === 'R17');
      if (attractRules.length === 0) continue;
      const body = target.sprite.body as Phaser.Physics.Arcade.Body | null;
      if (!body) continue;
      const step = magnetPullStep({
        position: { x: target.sprite.x, y: target.sprite.y },
        velocity: { x: body.velocity.x, y: body.velocity.y },
        magnet: center,
        radiusPx: radius,
        mass: target.definition.physical.mass,
        response: target.definition.physical.magnetic_response,
        dtMs: deltaMs,
      });
      if (!step.inField) continue;
      for (const rule of attractRules) {
        ruleIds.add(rule.id);
        designRuleIds.add(rule.design_rule_id);
      }
      if (step.captured) {
        const captureRules = matchingRules('near_center', source, entity).filter((rule) =>
          rule.effects.some((entry) => entry.type === 'change_state' && entry.state_id === 'locked'),
        );
        if (captureRules.length > 0) {
          for (const rule of captureRules) {
            ruleIds.add(rule.id);
            designRuleIds.add(rule.design_rule_id);
          }
          this.captureItem(target, runtime);
          captured.push(target.id);
          continue;
        }
      }
      this.wakeItem(target);
      body.velocity.x = step.velocity.x;
      body.velocity.y = step.velocity.y;
      target.magnetizedUntilMs = this.worldNow + Math.max(32, deltaMs * 3);
      affected.push(target.id);
    }
    if (affected.length === 0 && captured.length === 0) return;
    this.lastAttract = {
      itemId: runtime.definition.id,
      runtimeId: runtime.id,
      at: this.worldNow,
      radiusPx: radius,
      remainingMs: Math.max(0, MAGNET_CONFIG.lifetimeMs - (this.worldNow - (runtime.attractStartedAtMs ?? this.worldNow))),
      ruleIds: [...ruleIds],
      designRuleIds: [...designRuleIds],
      affected,
      captured,
    };
    this.registry.set('scene.lastAttract', this.lastAttract);
  }

  /** 磁铁捕获：停在当前位置（已在捕获半径内）、清速度、锁定；转为场上停稳实例，可 E 回收。 */
  private captureItem(target: ItemRuntime, magnet: ItemRuntime): void {
    target.captured = true;
    target.capturedBy = magnet.id;
    target.throwTarget = null;
    target.sprite.setVelocity(0, 0);
    target.placed = true;
    target.settleToPlace = false;
    target.magnetizedUntilMs = 0;
    target.sprite.setDepth(PLACED_DEPTH);
    this.launcherGate.rested(target.id);
    this.registry.set('scene.lastCapture', {
      magnetId: magnet.id,
      targetId: target.id,
      itemId: target.definition.id,
      at: this.worldNow,
      distance: Math.round(Math.hypot(target.sprite.x - magnet.sprite.x, target.sprite.y - magnet.sprite.y) * 10) / 10,
    });
  }

  /** 磁铁到期或被回收：释放它捕获的道具（留在原地、仍为停稳可推动实例）。 */
  private releaseCaptured(magnet: ItemRuntime): string[] {
    const released: string[] = [];
    for (const item of this.itemRuntimes) {
      if (item.capturedBy !== magnet.id) continue;
      item.captured = false;
      item.capturedBy = null;
      released.push(item.id);
    }
    return released;
  }

  /**
   * R15：冲击触发只比较冲量与 impact_threshold（设计 §6.1）。落地用 mass×|vz|，碰撞用法向冲量 J；
   * 不拿碰撞能量与门槛比较。返回是否触发。
   */
  private maybeTriggerBomb(
    runtime: ItemRuntime,
    impactImpulse: number,
    impactSource?: InteractionEntity,
    event: RuleEvent = 'landed',
  ): boolean {
    if (!runtime.armed || runtime.triggered) return false;
    const threshold = runtime.definition.physical.impact_threshold;
    if (impactImpulse < threshold) return false;
    const target = this.placedEntity(runtime);
    const source: InteractionEntity = impactSource ?? {
      ...this.runtimeEntity(runtime),
      tags: [...new Set([...runtime.definition.tags, 'impact_source'])],
    };
    const rules = matchingRules(event, source, target);
    if (
      rules.some((rule) =>
        rule.effects.some(
          (effect) => effect.type === 'activate' && effect.calculator_id === 'impact_impulse',
        ),
      )
    ) {
      this.triggerBomb(runtime);
      return true;
    }
    return false;
  }

  private activateBomb(bomb: ItemRuntime, sourceKind: 'heat_source' | 'impact_source'): void {
    if (!bomb.armed || bomb.triggered) return;
    const target = this.placedEntity(bomb);
    const sourceEntity = actorInteractionEntity(
      `${sourceKind}-${this.worldNow}`,
      bomb.sprite.x,
      bomb.sprite.y,
      { tags: [sourceKind, 'impact_source'] },
    );
    const event: RuleEvent = sourceKind === 'heat_source' ? 'element_tick' : 'projectile_hit';
    const rules = matchingRules(event, sourceEntity, target);
    if (
      rules.some((rule) =>
        rule.effects.some(
          (effect) => effect.type === 'activate' && effect.calculator_id === 'detonate_check',
        ),
      )
    ) {
      this.triggerBomb(bomb);
    }
  }

  private triggerBomb(bomb: ItemRuntime): void {
    if (bomb.triggered) return;
    bomb.triggered = true;
    this.time.delayedCall(BOMB_FUSE_MS, () => {
      if (bomb.sprite.active) this.explodeBomb(bomb);
    });
  }

  /**
   * M8：地下移动/出土预警中的蠕虫被爆炸（isBlast=true，半径 quakeRadiusPx）或道具落地冲击
   * （isBlast=false，半径 quakeLandingRadiusPx 且冲量≥quakeMinLandingImpulse）震出——强制出土、
   * 可受击、无接触伤害，这一下本身不扣血（与 crashStunDecision/glow_beetle 的翻倒走同一套
   * EnemyBrain.stun() 机制，镀自 I26 甲虫撞墙翻倒的实现）。
   */
  private quakeWormsNear(center: Vector2, isBlast: boolean, landingImpulse: number): void {
    for (const enemy of this.enemies) {
      if (enemy.config.id !== 'burrowing_worm' || !enemy.brain || !enemy.behavior) continue;
      const distance = Math.hypot(enemy.target.x - center.x, enemy.target.y - center.y);
      if (!quakeDecision(enemy.behavior.action, distance, isBlast, landingImpulse)) continue;
      enemy.brain.stun(ENEMY_WEAKNESS_CONFIG.burrowing_worm.stunMs);
      const stunned = enemy.brain.step(0, { x: enemy.target.x, y: enemy.target.y }, true, { x: enemy.target.x, y: enemy.target.y });
      enemy.action = stunned.action;
      enemy.behavior = stunned;
      enemy.hittable = stunned.hittable;
      enemy.contactDamage = false;
      this.registry.set('scene.lastWormQuake', {
        targetId: enemy.target.id,
        cause: isBlast ? 'blast' : 'landing',
        at: this.worldNow,
      });
      this.spawnEffect(IMPACT_SPARK_TEXTURE, { x: enemy.target.x, y: enemy.target.y }, { sizePx: 28 });
    }
  }

  private explodeBomb(bomb: ItemRuntime): void {
    const world = this.interactionWorld;
    if (!world) return;
    const center = { x: bomb.sprite.x, y: bomb.sprite.y };
    const source = actorInteractionEntity(bomb.id, center.x, center.y, {
      tags: [...bomb.definition.tags, 'triggered'],
      attributes: {
        'physical.mass': bomb.definition.physical.mass,
        'elemental.heat_capacity': bomb.definition.elemental.heat_capacity,
      },
      states: { lifecycle: 'triggered' },
      payload: bomb.definition.payload as Readonly<Record<string, number | boolean>>,
    });
    const impulse = Number(bomb.definition.payload?.blast_impulse ?? BOMB_BLAST_IMPULSE);
    const result = world.blastAt(
      source,
      center,
      BOMB_BLAST_RADIUS,
      impulse,
      this.actorEntities(bomb),
    );
    // M1：同一次爆炸（含连锁引爆的每一枚，各自以自己的 id 成链）算一个事件链，供连锁加分判定。
    this.applyActorEffects(result.effects, `blast:${bomb.id}`);
    // M8：地下/出土预警中的蠕虫对 M1 的规则效果整体免疫（I48），上面这行震不到它，这里单独扫一遍震出。
    this.quakeWormsNear(center, true, 0);
    // M3：爆炸热量接触到有油的格，该格着火（任何热源都应点燃油面，不止火瓶）。
    this.igniteOilAt(center, BOMB_BLAST_RADIUS, `blast:${bomb.id}`);
    this.spawnAreaBurst(center, BOMB_BLAST_RADIUS, bomb.definition);
    if (result.igniteTargets.length > 0) this.refreshSandboxVisuals();
    this.dropItem(bomb);
    // I07：连锁受 R16 limits.max_chain 实际限制。
    const maxChain = ruleLimit('R16', 'max_chain') ?? Number.POSITIVE_INFINITY;
    for (const other of [...this.itemRuntimes]) {
      if (
        other !== bomb &&
        other.definition.tags.includes('detonatable') &&
        other.armed &&
        !other.triggered &&
        bomb.chainDepth + 1 <= maxChain &&
        Math.hypot(other.sprite.x - center.x, other.sprite.y - center.y) <= BOMB_BLAST_RADIUS &&
        // I23：连锁同样不穿实心墙。
        this.isLineClear(center, other.sprite)
      ) {
        other.chainDepth = bomb.chainDepth + 1;
        this.triggerBomb(other);
      }
    }
    this.lastBlast = {
      itemId: bomb.definition.id,
      kind: 'bomb',
      at: this.worldNow,
      center: { x: Math.round(center.x), y: Math.round(center.y) },
      radiusPx: BOMB_BLAST_RADIUS,
      ruleIds: result.ruleIds,
      designRuleIds: result.designRuleIds,
      igniteTargets: result.igniteTargets,
      affected: result.effects.map((effect) => effect.targetId),
    };
    this.registry.set('scene.lastBlast', this.lastBlast);
    this.syncInteractionState();
  }

  /**
   * 只与岩墙格碰撞：深水交给落点采样处理。
   * I06：空中道具同样受岩墙阻挡（墙是实心高墙，伪高度不允许越墙），不再对 airborne 一律放行。
   */
  private canCollideWithBlocker(
    itemSprite: Phaser.Physics.Arcade.Image,
    blocker: Phaser.Physics.Arcade.Sprite,
  ): boolean {
    const runtime = this.runtimeOf(itemSprite);
    if (!runtime) return false;
    if (runtime.captured) return false;
    const grid = this.grid;
    if (!grid) return false;
    return grid.terrainIdAt(tileIndexOf(blocker.x), tileIndexOf(blocker.y)) === 'wall';
  }

  private runtimeOf(itemSprite: Phaser.GameObjects.Image): ItemRuntime | null {
    const runtimeId = itemSprite.getData('runtimeId') as string | undefined;
    if (!runtimeId) return null;
    return this.itemRuntimes.find((entry) => entry.id === runtimeId) ?? null;
  }

  /** 撞墙当帧就结算：脆弱瓶在贴墙处爆开，而不是等球心走进墙体那一格。 */
  private handleItemWallContact(itemSprite: Phaser.Physics.Arcade.Image): void {
    const runtime = this.runtimeOf(itemSprite);
    if (!runtime || !itemSprite.active) return;
    if (this.isFragile(runtime.definition)) {
      this.burstItem(runtime, 'projectile_hit', { x: itemSprite.x, y: itemSprite.y });
      return;
    }
    // I20：撞墙由 Arcade 分离并按反弹系数（body.bounce = restitution，上限 BALL_CONFIG.maxWallRestitution）真实反弹，
    // 不在第一次撞墙就停稳；摩擦耗散到停滚阈值后才停稳（updateItems）。空中道具同样只被挡回（I06）。
    // I21：斥力球撞墙不触发（设计 1.1 §5.5），停稳才释放。
    runtime.wallBounces += 1;
    const body = itemSprite.body as Phaser.Physics.Arcade.Body | null;
    this.registry.set('scene.lastWallBounce', {
      itemId: runtime.definition.id,
      runtimeId: runtime.id,
      at: this.worldNow,
      bounces: runtime.wallBounces,
      speedAfter: Math.round(body?.velocity.length() ?? 0),
      velocityAfter: { x: Math.round(body?.velocity.x ?? 0), y: Math.round(body?.velocity.y ?? 0) },
      bounce: Math.round((body?.bounce.x ?? 0) * 100) / 100,
      airborne: runtime.height.airborne,
    });
  }

  private burstItem(runtime: ItemRuntime, event: RuleEvent, center: Vector2): void {
    const world = this.interactionWorld;
    const definition = runtime.definition;
    const actors = this.actorEntities(runtime);
    const entity = this.runtimeEntity(runtime, center);
    this.dropItem(runtime);
    if (!world) return;

    const result = world.releasePayload(
      entity,
      event,
      center,
      this.worldNow,
      this.playerTile(),
      actors,
      // I05：风束沿原投掷方向释放。
      { direction: runtime.direction },
    );
    // M1：同一瓶道具释放的伤害算一个事件链，供连锁加分判定。
    this.applyActorEffects(result.actorEffects, `burst:${runtime.id}`);
    // I03：水与冷清除半径内携热物的表面热，不能永燃或复制热。
    if (definition.tags.includes('water_source') || definition.tags.includes('cold_source')) {
      const radius = payloadBudget(definition.payload).radiusPx;
      for (const item of this.itemRuntimes) {
        if (Math.hypot(item.sprite.x - center.x, item.sprite.y - center.y) <= radius) item.surfaceHeat = 0;
      }
    }
    this.spawnAreaBurst(center, payloadBudget(definition.payload).radiusPx, definition);
    if (this.isFragile(definition)) {
      this.spawnEffect(GLASS_SHATTER_TEXTURE, center, {
        depth: SHATTER_EFFECT_DEPTH,
        sizePx: 26,
        durationMs: definition.tags.includes('cold_source')
          ? EFFECT_VISUAL_CONFIG.coldGlassShatterDurationMs
          : undefined,
      });
    }
    if (result.iceChanges.length > 0) this.applySurfaceChanges(result.iceChanges);
    if (result.oilTiles.length > 0) this.drawSurfaceOverlay();
    if (result.igniteTargets.length > 0 || result.extinguishedTargets.length > 0) {
      this.refreshSandboxVisuals();
    }
    const heatApplied = definition.tags.includes('heat_source') &&
      (result.fireZones.length > 0 || result.igniteTargets.length > 0);
    for (const other of [...this.itemRuntimes]) {
      if (
        heatApplied &&
        other.definition.tags.includes('detonatable') &&
        other.armed &&
        !other.triggered &&
        Math.hypot(other.sprite.x - center.x, other.sprite.y - center.y) <=
          payloadBudget(definition.payload).radiusPx + THROW_HIT_RADIUS
      ) {
        this.activateBomb(other, 'heat_source');
      }
    }
    this.lastPayload = {
      itemId: definition.id,
      event,
      at: this.worldNow,
      center: { x: Math.round(center.x), y: Math.round(center.y) },
      ruleIds: result.ruleIds,
      designRuleIds: result.designRuleIds,
      igniteTargets: result.igniteTargets,
      wetTargets: result.wetTargets,
      oiledTargets: result.oiledTargets,
      frozenTargets: result.frozenTargets,
      extinguishedTargets: result.extinguishedTargets,
      meltedTargets: result.meltedTargets,
      frozenTiles: result.iceChanges.filter((change) => change.state === 'frozen').length,
      meltedTiles: result.iceChanges.filter((change) => change.state === 'melted').length,
      oilTiles: result.oilTiles.length,
      steamClouds: result.steamClouds.length,
      steamHeat: result.steamClouds.map((cloud) => Math.round(cloud.heat * 10) / 10),
      fireZones: result.fireZones.map((zone) => zone.id),
      coldZones: result.coldZones.map((zone) => zone.id),
      windBeams: result.windBeams.map((beam) => ({
        id: beam.id,
        lengthPx: Math.round(beam.lengthPx),
        direction: { x: Math.round(beam.direction.x * 100) / 100, y: Math.round(beam.direction.y * 100) / 100 },
      })),
      extinguishedZones: result.extinguishedZones,
      actorEffects: result.actorEffects,
      windImpulse: result.windImpulse,
      destroySource: result.destroySource,
    };
    this.registry.set('scene.lastPayload', this.lastPayload);
    this.syncInteractionState();
  }

  private dropItem(runtime: ItemRuntime): void {
    const index = this.itemRuntimes.indexOf(runtime);
    if (index >= 0) this.itemRuntimes.splice(index, 1);
    if (runtime.sprite.active) runtime.sprite.destroy();
    this.launcherGate.forget(runtime.id);
    if (runtime.definition.tags.includes('attraction_source')) this.releaseCaptured(runtime);
  }

  /**
   * I21 / 设计 1.1 §5.5：斥力球「碰撞不立即触发」，像保龄球一样按滚动物结算碰撞（R11/R15）。
   * 生成的 rules.json 里 R21 仍挂在 collision 事件上（旧 Excel，I42），碰撞时去掉 repulsion_source、按 rolling_object 匹配，
   * 避免碰撞时多结算一次径向斥力。
   */
  private collisionEntity(runtime: ItemRuntime): InteractionEntity {
    const entity = this.runtimeEntity(runtime);
    if (!runtime.definition.tags.includes('repulsion_source')) return entity;
    return {
      ...entity,
      tags: [...new Set([...entity.tags.filter((tag) => tag !== 'repulsion_source'), 'rolling_object'])],
    };
  }

  /** I23：两点之间是否没有岩墙（深水不挡）。 */
  private isLineClear(from: Vector2, to: Vector2): boolean {
    const source = this.wallSource;
    return source ? hasPixelLineOfSight(source, { x: from.x, y: from.y }, { x: to.x, y: to.y }) : true;
  }

  private runtimeEntity(runtime: ItemRuntime, at?: Vector2): InteractionEntity {
    const x = at?.x ?? runtime.sprite.x;
    const y = at?.y ?? runtime.sprite.y;
    const states: Record<string, string> = {};
    if (runtime.height.airborne) states['motion'] = 'airborne';
    if (runtime.armed) states['lifecycle'] = 'armed';
    if (runtime.triggered) states['lifecycle'] = 'triggered';
    if (runtime.captured) states['device'] = 'locked';
    // I03：rules.json 的 R02/R28 以 heat_carrier 标签选择携热物；把能力桥接成同名标签，规则才真正命中。
    const tags = runtime.definition.capabilities.heat_carrier
      ? [...new Set([...runtime.definition.tags, 'heat_carrier'])]
      : runtime.definition.tags;
    return itemInteractionEntity(runtime.definition, x, y, runtime.definition.payload, {
      id: runtime.id,
      tags,
      states,
      attributes: { 'elemental.surface_heat': runtime.surfaceHeat },
    });
  }

  private placedEntity(runtime: ItemRuntime): InteractionEntity {
    return this.runtimeEntity(runtime);
  }

  private playerEntity(): InteractionEntity | null {
    const player = this.playerSprite;
    if (!player) return null;
    const states: Record<string, string> = {};
    if (this.transformed) states['form'] = 'transformed';
    if (this.worldNow < this.playerFrozenUntilMs) states['thermal'] = 'frozen';
    if (this.worldNow < this.playerSlowedUntilMs) states['movement_modifier'] = 'slowed';
    return actorInteractionEntity('player', player.x, player.y, {
      tags: ['player', 'living', 'pushable'],
      capabilities: { pushable: true },
      attributes: {
        'physical.mass': 2,
        'physical.magnetic_response': 0,
        'physical.anchored': false,
        'elemental.heat_capacity': 1,
        'elemental.heat_retention': 0.8,
        'elemental.flammability': 0,
      },
      states,
    });
  }

  private enemyEntity(enemy: EnemyRuntime): InteractionEntity {
    const status = this.statusOf(enemy.target.id);
    const states: Record<string, string> = {};
    if (this.worldNow < status.frozenUntilMs) states['thermal'] = 'frozen';
    if (this.worldNow < status.slowedUntilMs) states['movement_modifier'] = 'slowed';
    return actorInteractionEntity(enemy.target.id, enemy.target.x, enemy.target.y, {
      tags: [...enemy.definition.tags, 'enemy', 'living', 'pushable'],
      capabilities: { pushable: true },
      attributes: {
        'physical.mass': enemy.definition.physical.mass,
        'physical.magnetic_response': enemy.definition.physical.magnetic_response,
        'physical.anchored': false,
        'elemental.heat_capacity': enemy.definition.elemental.heat_capacity,
        'elemental.heat_retention': enemy.definition.elemental.heat_retention,
      },
      states,
    });
  }

  private actorEntities(exclude?: ItemRuntime): InteractionEntity[] {
    const actors: InteractionEntity[] = [];
    const player = this.playerEntity();
    if (player) actors.push(player);
    for (const enemy of this.enemies) {
      if (enemy.target.alive) actors.push(this.enemyEntity(enemy));
    }
    if (this.boss?.target.alive) actors.push(this.combatTargetEntity(this.boss.target));
    for (const item of this.itemRuntimes) {
      if (item === exclude) continue;
      actors.push(this.runtimeEntity(item));
    }
    return actors;
  }

  private statusOf(enemyId: string): EnemyStatusRuntime {
    let status = this.enemyStatuses.get(enemyId);
    if (!status) {
      status = {
        frozenUntilMs: 0,
        slowedUntilMs: 0,
        scaldedUntilMs: 0,
        knockbackUntilMs: 0,
        knockbackX: 0,
        knockbackY: 0,
        iceVx: 0,
        iceVy: 0,
      };
      this.enemyStatuses.set(enemyId, status);
    }
    return status;
  }

  /** I05：目标的抗性档案（数据 resistance + 按标签的工程默认值）；伤害抗性与状态抗性分开。 */
  private resistanceOf(targetId: string): ResistanceProfile {
    if (targetId === 'player') {
      const player = requirePlayer();
      return resistanceProfile(player.resistance, ['player', ...player.tags]);
    }
    const enemy = this.enemies.find((entry) => entry.target.id === targetId);
    if (enemy) return resistanceProfile(enemy.definition.resistance, enemy.definition.tags);
    if (this.boss?.target.id === targetId) {
      return resistanceProfile(this.boss.definition.resistance, this.boss.definition.tags);
    }
    return resistanceProfile(undefined, []);
  }

  /** 按状态抗性把规则状态换算成到期时间（冻结可因高抗冻转为短减速；免疫不施加）。scalded 只是反馈，时长固定。 */
  private applyTimedStatuses(
    current: ActorStatusTimestamps,
    statuses: readonly string[],
    profile: ResistanceProfile,
    now: number,
    frozenDurationScale = 1,
  ): ActorStatusTimestamps {
    const next = { ...current };
    const extend = (status: 'frozen' | 'slowed', durationMs: number): void => {
      if (status === 'frozen') next.frozenUntilMs = Math.max(next.frozenUntilMs, now + durationMs);
      else next.slowedUntilMs = Math.max(next.slowedUntilMs, now + durationMs);
    };
    if (statuses.includes('frozen')) {
      const applied = resolveStatusApplication('frozen', INTERACTION_PLACEHOLDERS.frozenDurationMs, profile);
      if (applied && applied.status !== 'scalded') {
        // M7：只有真的进入「冻结」（不是被高抗冻转成短减速）才按 frozenDurationScale 延长——史莱姆冻结时长 ×1.5。
        const scaled = applied.status === 'frozen' ? applied.durationMs * frozenDurationScale : applied.durationMs;
        extend(applied.status, scaled);
      }
    }
    if (statuses.includes('slowed')) {
      const applied = resolveStatusApplication('slowed', INTERACTION_PLACEHOLDERS.slowDurationMs, profile);
      if (applied && applied.status !== 'scalded') extend(applied.status, applied.durationMs);
    }
    if (statuses.includes('scalded')) {
      next.scaldedUntilMs = Math.max(next.scaldedUntilMs, now + INTERACTION_PLACEHOLDERS.scaldedDurationMs);
    }
    return next;
  }

  /** 规则伤害按类别乘伤害抗性；没有分类明细（旧路径）时按原值。 */
  private resistedEffectDamage(effect: ActorRuleEffect, profile: ResistanceProfile): number {
    if (effect.damage <= 0) return 0;
    return Object.keys(effect.damageByKind).length > 0
      ? resistedDamage(effect.damageByKind, profile)
      : effect.damage;
  }

  /**
   * M1：eventId 标识「同一事件链」（同一次爆炸/同一次斥力/同一次瓶子释放等），供 damageCombatTarget 做
   * 连锁加分判定；没有明确事件源（蒸汽/冷区/风束等不造成直接击杀的批量效果）传 null，不参与连锁。
   */
  private applyActorEffects(effects: readonly ActorRuleEffect[], eventId: string | null = null): void {
    if (effects.length === 0) return;
    const now = this.worldNow;
    const report: object[] = [];
    for (const effect of effects) {
      const profile = this.resistanceOf(effect.targetId);
      const damage = this.resistedEffectDamage(effect, profile);
      report.push({
        targetId: effect.targetId,
        ruleIds: effect.ruleIds,
        designRuleIds: effect.designRuleIds,
        rawDamage: effect.damage,
        damage,
        impulse: effect.impulse,
        statuses: effect.statuses,
      });
      if (effect.targetId === 'player') {
        // M2：黄桃形态下，玩家自己投出的道具/环境效果（火区/油火/爆炸/蒸汽/冻结/斥力，均经 applyActorEffects
        // 结算到玩家）不伤自己、不上状态；敌人伤害不走这条入口，不受影响。
        const selfImmune = this.transformed && PEACH_FORM.selfImmune;
        if (!selfImmune) {
          if (damage > 0) this.damagePlayer(damage);
          const player = this.playerSprite;
          // M10：玩家站在湿地/浅水上时，冻结时长同样 ×wetFreezeScale（§3 M10 规则 2 不分玩家/敌人）。
          const playerFrozenScale = player && this.isWetOrShallowAt(player.x, player.y)
            ? ECOLOGY_REACTION_CONFIG.wetland.wetFreezeScale
            : 1;
          const next = this.applyTimedStatuses(
            {
              frozenUntilMs: this.playerFrozenUntilMs,
              slowedUntilMs: this.playerSlowedUntilMs,
              scaldedUntilMs: this.playerScaldedUntilMs,
            },
            effect.statuses,
            profile,
            now,
            playerFrozenScale,
          );
          this.playerFrozenUntilMs = next.frozenUntilMs;
          this.playerSlowedUntilMs = next.slowedUntilMs;
          this.playerScaldedUntilMs = next.scaldedUntilMs;
        }
        if (effect.impulse > 0 && effect.direction) {
          const speed = effect.impulse / Math.max(1, requirePlayer().physical.mass);
          this.playerKnockbackX = effect.direction.x * speed;
          this.playerKnockbackY = effect.direction.y * speed;
          this.playerKnockbackUntilMs = now + ACTOR_PUSH_CONFIG.knockbackMs;
        }
        continue;
      }
      const target = this.targets.find((entry) => entry.id === effect.targetId && entry.alive);
      // I48：地下/出土预警中的蠕虫对规则效果（爆炸、瓶子、冲击、斥力、区域）整体免疫：不扣血、不上状态、不击退。
      if (target && this.enemyHitBlocked(target, 'rule')) continue;
      const enemy = this.enemies.find((entry) => entry.target.id === effect.targetId);
      // M7：冻结中的史莱姆（冰块）被爆炸命中——直接碎裂死亡（记为环境击杀，走 M1 的 rule/eventId 判定），
      // 不按正常爆炸伤害衰减结算（提案原文「被爆炸命中：碎裂，直接死亡」，不是「爆炸伤害更高」）。
      const frozenIceEnemy = enemy && isIceBlockEnemy(enemy.config.id as FormalEnemyId)
        && now < this.statusOf(enemy.target.id).frozenUntilMs;
      const iceBlockShatterByBlast = Boolean(frozenIceEnemy) && typeof eventId === 'string' && eventId.startsWith('blast:');
      if (target && iceBlockShatterByBlast) {
        this.damageCombatTarget(target, target.hp + 1, 'rule', eventId);
      } else if (target && damage > 0) {
        this.damageCombatTarget(target, damage, 'rule', eventId);
      }
      const boss = this.boss?.target.id === effect.targetId ? this.boss : undefined;
      if (enemy || boss) {
        if (iceBlockShatterByBlast) continue; // 已经碎裂死亡，不再上状态/击退。
        const status = this.statusOf(effect.targetId);
        const iceScale = enemy ? frozenDurationScaleFor(enemy.config.id as FormalEnemyId) : 1;
        const target = enemy?.target ?? boss?.target;
        // M10：敌人/Boss 站在湿地或浅水上，冻结时长再 ×wetFreezeScale（与史莱姆冰块倍率相乘，互不冲突）。
        const wetScale = target && this.isWetOrShallowAt(target.x, target.y) ? ECOLOGY_REACTION_CONFIG.wetland.wetFreezeScale : 1;
        const frozenScale = iceScale * wetScale;
        Object.assign(status, this.applyTimedStatuses(status, effect.statuses, profile, now, frozenScale));
        const mass = enemy ? enemy.definition.physical.mass : boss?.definition.physical.mass ?? 1;
        if (effect.impulse > 0 && effect.direction) {
          const speed = effect.impulse / Math.max(1, mass);
          if (frozenIceEnemy) {
            // M7：冻结中的冰块受到冲量（风束/斥力/爆炸/球撞击）按滑动速度处理，不用固定窗口 knockback。
            const physics = enemy ? iceBlockPhysicsFor(enemy.config.id as FormalEnemyId) : ICE_BLOCK_PHYSICS_CONFIG;
            status.iceVx = effect.direction.x * speed * physics.pushImpulseScale;
            status.iceVy = effect.direction.y * speed * physics.pushImpulseScale;
          } else {
            status.knockbackX = effect.direction.x * speed;
            status.knockbackY = effect.direction.y * speed;
            status.knockbackUntilMs = now + ACTOR_PUSH_CONFIG.knockbackMs;
          }
        }
        continue;
      }
      const item = this.itemRuntimes.find((entry) => entry.id === effect.targetId);
      if (!item) continue;
      // 设计 §6.1：固定机关（锚定物、已放置弹簧/投射器）与被磁铁锁住的道具不受力移动；停稳物被推后重新滚动再停稳。
      if (effect.impulse > 0 && effect.direction) {
        const speed = effect.impulse / Math.max(1, item.definition.physical.mass);
        this.pushItem(item, effect.direction.x * speed, effect.direction.y * speed);
      }
      if (effect.surfaceHeat > 0) {
        item.surfaceHeat = Math.min(100, item.surfaceHeat + effect.surfaceHeat);
      }
      if (effect.statuses.includes('locked')) {
        item.captured = true;
        item.sprite.setVelocity(0, 0);
      }
    }
    this.lastStatus = { at: now, effects: report };
    this.registry.set('scene.lastStatus', this.lastStatus);
  }

  private updateStatuses(): void {
    const now = this.worldNow;
    const controller = this.playerController;
    if (controller) {
      const frozen = now < this.playerFrozenUntilMs;
      const slowed = now < this.playerSlowedUntilMs;
      // 设计 1.1 §6：浅水 ×0.85；1.3 先行（11-28 09:47）：浅水/深水结冰后走在冰面上恢复 1（不加惯性滑行）。
      const tile = this.playerTile();
      const terrainMultiplier = tile && this.surfaceGrid ? this.surfaceGrid.characterSpeedMultiplierAt(tile.x, tile.y) : 1;
      this.playerTerrainSpeed = terrainMultiplier;
      controller.setSpeedMultiplier((frozen ? 0 : slowed ? 0.5 : 1) * terrainMultiplier);
    }
    this.registry.set('scene.playerStatus', {
      frozen: now < this.playerFrozenUntilMs,
      slowed: now < this.playerSlowedUntilMs,
      scalded: now < this.playerScaldedUntilMs,
      statuses: activeActorStatuses(now, {
        frozenUntilMs: this.playerFrozenUntilMs,
        slowedUntilMs: this.playerSlowedUntilMs,
        scaldedUntilMs: this.playerScaldedUntilMs,
      }),
      transformed: this.transformed,
      peachRemainingMs: this.transformed ? Math.max(0, Math.round(this.peachUntilMs - now)) : 0,
      terrainSpeed: this.playerTerrainSpeed,
    });
    this.registry.set('scene.actorStatuses', {
      enemies: this.enemies.filter((enemy) => enemy.target.alive).map((enemy) => ({
        id: enemy.target.id,
        statuses: activeActorStatuses(now, this.statusOf(enemy.target.id)),
      })),
      boss: this.boss?.target.alive
        ? { id: this.boss.target.id, statuses: activeActorStatuses(now, this.statusOf(this.boss.target.id)) }
        : null,
    });
  }

  private updateSteam(): void {
    const world = this.interactionWorld;
    if (!world) return;
    // I07：R29 的每目标间隔已由世界内的规则 limiter（interval_ms）执行，这里不再二次门控。
    const tick = world.steamTick(this.actorEntities(), this.worldNow);
    const gated = tick.effects;
    this.applyActorEffects(gated);
    this.drawSteam();
    if (gated.length > 0) {
      this.registry.set('scene.lastSteam', {
        at: this.worldNow,
        ruleIds: [...new Set(tick.ruleIds)],
        designRuleIds: [...new Set(tick.designRuleIds)],
        targets: gated.map((effect) => effect.targetId),
        expired: tick.expired,
      });
    }
  }

  /**
   * I03/I05：火区（燃料有限、固定 tick）、冷区（5 秒、后入减速）、风束（定向、限时）按世界时间推进。
   * 全部读 worldNow：暂停不走，慢动作按 35% 走。
   */
  private updateAreaZones(): void {
    const world = this.interactionWorld;
    if (!world) return;
    const now = this.worldNow;
    const fire = world.fireTick(now);
    if (fire.igniteTargets.length > 0) this.refreshSandboxVisuals();
    // 火区是有效热源：区内已武装炸弹按 R14 被点燃引爆。
    for (const zone of world.fireZones) {
      for (const item of [...this.itemRuntimes]) {
        if (!item.armed || item.triggered || !item.definition.tags.includes('detonatable')) continue;
        if (Math.hypot(item.sprite.x - zone.x, item.sprite.y - zone.y) <= zone.radiusPx) {
          this.activateBomb(item, 'heat_source');
        }
      }
    }
    this.updateFireHazard(now);
    const actors = this.actorEntities();
    const cold = world.coldTick(actors, now);
    this.applyActorEffects(cold.effects);
    if (cold.effects.length > 0) {
      this.registry.set('scene.lastColdTick', {
        at: now,
        targets: cold.effects.map((effect) => effect.targetId),
        designRuleIds: cold.designRuleIds,
      });
    }
    const windSource = actorInteractionEntity('wind-beam', 0, 0, { tags: ['wind_source'] });
    const wind = world.windTick(windSource, actors, now);
    this.applyActorEffects(wind.effects);
    if (fire.igniteTargets.length > 0 || fire.expired.length > 0 || fire.oilConsumed > 0) {
      this.registry.set('scene.lastFireTick', {
        at: now,
        igniteTargets: fire.igniteTargets,
        expired: fire.expired,
        oilConsumed: Math.round(fire.oilConsumed * 100) / 100,
      });
    }
  }

  private drawSteam(): void {
    const graphics = this.steamGraphics;
    const world = this.interactionWorld;
    if (!graphics || !world) return;
    graphics.clear();
    // 1128 特效美术：火区/冰冻区不再用纯色 Graphics 圆，改成真实多帧动画精灵（见 syncHazardZoneSprites）。
    // 判定/半径/寿命完全不变——仍读 world.fireZones/world.coldZones 的 x/y/radiusPx，只是视觉表现换成 sprite。
    this.syncHazardZoneSprites();
    this.syncSteamSprites();
    for (const beam of world.windBeams) {
      const half = beam.widthPx / 2;
      const nx = -beam.direction.y * half;
      const ny = beam.direction.x * half;
      const endX = beam.origin.x + beam.direction.x * beam.lengthPx;
      const endY = beam.origin.y + beam.direction.y * beam.lengthPx;
      graphics.fillStyle(0xe6fff4, 0.22);
      graphics.fillPoints(
        [
          new Phaser.Math.Vector2(beam.origin.x + nx, beam.origin.y + ny),
          new Phaser.Math.Vector2(endX + nx, endY + ny),
          new Phaser.Math.Vector2(endX - nx, endY - ny),
          new Phaser.Math.Vector2(beam.origin.x - nx, beam.origin.y - ny),
        ],
        true,
      );
    }
  }

  private syncSteamSprites(): void {
    const world = this.interactionWorld;
    if (!world) return;
    const seen = new Set<string>();
    const frameSize = this.frameSizeOf(STEAM_TEXTURE);
    const animationKey = EFFECT_ANIMATIONS.get(STEAM_TEXTURE);
    for (const cloud of world.steamClouds) {
      seen.add(cloud.id);
      const scale = (cloud.radiusPx * EFFECT_VISUAL_CONFIG.steamCloudDiameterRatio * 2) /
        Math.max(1, frameSize.width);
      let sprite = this.steamSprites.get(cloud.id);
      if (!sprite) {
        sprite = this.add.sprite(cloud.x, cloud.y, STEAM_TEXTURE).setDepth(PLACED_OVERLAY_DEPTH);
        if (animationKey) sprite.play({ key: animationKey, repeat: -1 });
        this.steamSprites.set(cloud.id, sprite);
      }
      const remainingMs = Math.max(0, cloud.expiresAtMs - this.worldNow);
      sprite.setPosition(cloud.x, cloud.y);
      sprite.setScale(scale);
      sprite.setAlpha(0.9 * Math.min(1, remainingMs / 240));
    }
    for (const [id, sprite] of this.steamSprites) {
      if (!seen.has(id)) {
        sprite.destroy();
        this.steamSprites.delete(id);
      }
    }
  }

  /**
   * 1128 特效美术：按 zone.id 维护火区/冰冻区的动画精灵池——
   * zone 还在就按 x/y/radiusPx 跟随更新（含首次创建），zone 消失就销毁对应精灵，不留悬挂实例。
   * 火区循环播放；冰冻区只播放一次，随后保留低透明度静态冰痕，避免冷区存续期间一直高亮闪动。
   */
  private syncHazardZoneSprites(): void {
    const world = this.interactionWorld;
    if (!world) return;
    this.syncZoneSpriteGroup(
      world.fireZones,
      this.fireZoneSprites,
      FIRE_ZONE_TEXTURE,
      EFFECT_VISUAL_CONFIG.fireZoneDiameterRatio,
    );
    this.syncZoneSpriteGroup(
      world.coldZones,
      this.coldZoneSprites,
      COLD_ZONE_TEXTURE,
      EFFECT_VISUAL_CONFIG.coldZoneDiameterRatio,
      EFFECT_VISUAL_CONFIG.coldZoneRestAlpha,
    );
  }

  private syncZoneSpriteGroup(
    zones: readonly { id: string; x: number; y: number; radiusPx: number }[],
    pool: Map<string, Phaser.GameObjects.Sprite>,
    texture: string,
    sizeRatio: number,
    restAlpha?: number,
  ): void {
    const seen = new Set<string>();
    const frameSize = this.frameSizeOf(texture);
    const animationKey = EFFECT_ANIMATIONS.get(texture);
    for (const zone of zones) {
      seen.add(zone.id);
      const scale = (zone.radiusPx * sizeRatio * 2) / Math.max(1, frameSize.width);
      let sprite = pool.get(zone.id);
      if (!sprite) {
        sprite = this.add.sprite(zone.x, zone.y, texture).setDepth(PLACED_OVERLAY_DEPTH);
        if (animationKey) {
          if (restAlpha === undefined) {
            sprite.play({ key: animationKey, repeat: -1, yoyo: true });
          } else {
            const zoneSprite = sprite;
            zoneSprite.play({ key: animationKey, repeat: 0 });
            zoneSprite.once('animationcomplete', () => zoneSprite.setAlpha(restAlpha));
          }
        }
        pool.set(zone.id, sprite);
      }
      sprite.setPosition(zone.x, zone.y);
      sprite.setScale(scale);
    }
    for (const [id, sprite] of pool) {
      if (!seen.has(id)) {
        sprite.destroy();
        pool.delete(id);
      }
    }
  }

  /**
   * I16：本帧所有「按 E 一定会生效（或给出明确反馈）」的交互候选；提示与按键执行共用这一份，
   * 由纯函数 selectInteractionTarget 按「距脚点最近、同距出口优先」选出唯一目标（设计 1.1 §4）。
   */
  private interactionCandidates(): InteractionCandidate[] {
    const candidates: InteractionCandidate[] = [];
    const exit = this.exitSprite;
    if (!this.sandboxMode && exit?.visible && this.runState.progress.canEnterExit()) {
      candidates.push({
        kind: 'exit',
        id: 'layer_exit',
        x: exit.x,
        y: exit.y,
        radiusPx: DEMO_EXIT_INTERACT_PX,
        label: '离开第一层（结算）',
      });
    }
    if (this.tutorialMode && exit?.visible && this.tutorialSnapshot?.exitOpen && !this.tutorialSnapshot.done) {
      candidates.push({
        kind: 'exit',
        id: 'tutorial_exit',
        x: exit.x,
        y: exit.y,
        radiusPx: DEMO_EXIT_INTERACT_PX,
        label: '完成教学（返回标题）',
      });
    }
    const inventory = this.runState.inventory;
    for (const loot of this.loots) {
      const name = ITEM_CATALOG.get(loot.itemId)?.name ?? loot.itemId;
      const full = inventory.quantityOf(loot.itemId) + loot.quantity > stackLimitOf(loot.itemId);
      candidates.push({
        kind: 'loot',
        id: loot.id,
        x: loot.x,
        y: loot.y,
        radiusPx: LOOT_PICKUP_RADIUS_PX,
        label: full ? `拾取 ${name}（已达上限）` : `拾取 ${name}`,
      });
    }
    for (const runtime of this.itemRuntimes) {
      if (!this.isRecoverableRuntime(runtime)) continue;
      candidates.push({
        kind: 'item',
        id: runtime.id,
        x: runtime.sprite.x,
        y: runtime.sprite.y,
        radiusPx: PICKUP_RADIUS_PX,
        label: `回收 ${runtime.definition.name}`,
      });
    }
    if (!this.sandboxMode) {
      for (const resource of this.resourceRuntimes) {
        if (resource.collected) continue;
        candidates.push({
          kind: 'resource',
          id: resource.id,
          x: resource.x,
          y: resource.y,
          radiusPx: DEMO_RESOURCE_INTERACT_PX,
          label: '采集资源',
        });
      }
    }
    // I18：E 不再用于投射器装填（设计 1.1 §4/§5.4），载荷接触投射器即自动装填发射。
    return candidates;
  }

  private currentInteraction(): InteractionSelection | null {
    const player = this.playerSprite;
    if (!player || !this.runState.health.alive) return null;
    return selectInteractionTarget({ x: player.x, y: player.y }, this.interactionCandidates());
  }

  private isRecoverableRuntime(runtime: ItemRuntime): boolean {
    // M4：场地固定机关（Boss 腔预置投射器）不可 E 回收、不进库存——沿用 §5.4，只是从「可回收」摘出去。
    if (!runtime.placed || runtime.pull || runtime.siteFixed) return false;
    return runtime.definition.inventory.mode === 'recoverable' || runtime.definition.id === 'yellow_peach';
  }

  private handleInteractKey(): void {
    if (this.registry.get('ui.inventoryOpen') === true) return;
    if (this.scene.isPaused() || !this.runState.health.alive) return;
    const selection = this.currentInteraction();
    this.registry.set('scene.lastInteract', selection
      ? {
          kind: selection.candidate.kind,
          id: selection.candidate.id,
          label: selection.candidate.label,
          distance: Math.round(selection.distance * 10) / 10,
          at: this.worldNow,
        }
      : { kind: null, at: this.worldNow });
    if (!selection) return;
    const { kind, id } = selection.candidate;
    switch (kind) {
      case 'exit':
        if (this.tutorialMode) this.completeTutorial();
        else this.enterExit();
        return;
      case 'loot':
        this.pickupLoot(id);
        break;
      case 'item': {
        const runtime = this.itemRuntimes.find((entry) => entry.id === id);
        if (runtime) this.pickupItemRuntime(runtime);
        break;
      }
      case 'resource': {
        const resource = this.resourceRuntimes.find((entry) => entry.id === id);
        if (resource) this.collectResource(resource);
        break;
      }
    }
    this.refreshInteractionPrompt();
  }

  /**
   * E 目标标记：只用程序文字（沿用现有地图标记的描边文字样式）。
   * 2026-11-26 用户规则：UI 外观/素材选用待用户一起定，本检查点不接交付 UI 素材（如 ui_prompt_keycap）。
   */
  private createInteractMarker(): void {
    const parts: Phaser.GameObjects.GameObject[] = [];
    parts.push(
      this.add
        .text(0, 0, 'E', {
          fontFamily: 'monospace',
          fontSize: '9px',
          color: '#ffd166',
          fontStyle: 'bold',
          stroke: '#0b0d10',
          strokeThickness: 2,
          resolution: 2,
        })
        .setOrigin(0.5),
    );
    this.interactMarker = this.add.container(0, 0, parts).setDepth(INTERACT_MARKER_DEPTH).setVisible(false);
  }

  /** 每帧刷新唯一 E 目标：世界里画键帽，registry 给 UIScene 显示文字；目标变化时才写 registry。 */
  private refreshInteractionPrompt(): void {
    const selection = this.currentInteraction();
    const marker = this.interactMarker;
    if (marker) {
      if (selection) {
        marker.setPosition(selection.candidate.x, selection.candidate.y - INTERACT_MARKER_OFFSET_Y).setVisible(true);
      } else {
        marker.setVisible(false);
      }
    }
    const key = selection ? `${selection.candidate.kind}|${selection.candidate.id}|${selection.candidate.label}` : '';
    if (key === this.interactPromptKey) return;
    this.interactPromptKey = key;
    this.registry.set('scene.interactPrompt', selection
      ? {
          kind: selection.candidate.kind,
          id: selection.candidate.id,
          label: selection.candidate.label,
          x: Math.round(selection.candidate.x),
          y: Math.round(selection.candidate.y),
          distance: Math.round(selection.distance * 10) / 10,
        }
      : null);
  }

  /** I10（部分）：出口只在 E 交互时结算，不再按距离自动结算。 */
  private enterExit(): void {
    if (!this.runState.progress.canEnterExit()) return;
    this.runState.flow.openSettlement();
    this.registry.set('demo.settlement', { ...this.runState.progress.snapshot(), elapsedMs: this.runState.elapsedMs });
    this.registry.set('scene.status', 'settlement');
    this.scene.pause(GAME_SCENE_KEY);
  }

  private collectResource(resource: ResourceRuntime): void {
    const player = this.playerSprite;
    if (!player || resource.collected) return;
    resource.collected = true;
    this.tweens.killTweensOf(resource.sprite);
    resource.sprite.destroy();
    const points = this.runState.progress.collectResource();
    this.spawnEffect(PICKUP_EFFECT_TEXTURE, { x: player.x, y: player.y - 12 }, { sizePx: 20 });
    this.audio?.playSfx('pickup');
    this.registry.set('scene.lastResource', { id: resource.id, points, at: this.worldNow });
    // §13#7：资源采集与击杀共用同一张种子化奖励表。
    this.spawnLoot('resource', { x: resource.x, y: resource.y });
    this.syncCombatState();
  }

  /** 掉落能放的格：可行走（含浅水）、非墙非深水。 */
  private canHoldLoot(xTiles: number, yTiles: number): boolean {
    const grid = this.grid;
    return grid !== undefined && grid.inBounds(xTiles, yTiles) && grid.isWalkable(xTiles, yTiles);
  }

  /**
   * I14：按种子化奖励表判定一次普通道具掉落；命中则在事件点附近找可行走、未被占用的格生成掉落物。
   * 找不到合法格时不生成（不塞进墙里），并记录原因。
   */
  private spawnLoot(source: DropSource, at: Vector2): void {
    const roller = this.lootRoller;
    if (!roller || this.sandboxMode) return;
    const itemId = roller.roll(source);
    const record = { source, itemId, at: this.worldNow, roll: roller.rollCount };
    if (!itemId) {
      this.registry.set('scene.lastDrop', { ...record, spawned: false });
      return;
    }
    const definition = ITEM_CATALOG.get(itemId);
    const occupied = new Set(this.loots.map((loot) => tileKey(loot.tile)));
    const origin = { xTiles: tileIndexOf(at.x), yTiles: tileIndexOf(at.y) };
    const tile = pickDropTile(origin, (x, y) => this.canHoldLoot(x, y), occupied, DROP_CONFIG.searchRadiusTiles);
    if (!definition || !tile) {
      this.registry.set('scene.lastDrop', { ...record, spawned: false, reason: definition ? 'no_open_tile' : 'unknown_item' });
      return;
    }
    const x = (tile.xTiles + 0.5) * TILE_SIZE;
    const y = (tile.yTiles + 0.5) * TILE_SIZE;
    const frame = this.frameSizeOf(definition.asset_id);
    const visualScale = ITEM_VISUAL_CONFIG.worldScale[itemId] ?? ITEM_VISUAL_CONFIG.defaultWorldScale;
    const scale = Math.min(1, LOOT_DISPLAY_MAX_PX / Math.max(1, frame.width, frame.height)) * visualScale;
    const sprite = this.add.image(x, y, definition.asset_id).setDepth(PLACED_DEPTH).setScale(scale);
    this.tweens.add({ targets: sprite, y: y - 2, yoyo: true, repeat: -1, duration: 700 });
    this.lootSequence += 1;
    const loot: LootRuntime = {
      id: `loot-${this.lootSequence}`,
      itemId,
      quantity: DROP_CONFIG.quantity,
      source,
      sprite,
      x,
      y,
      tile,
    };
    this.loots.push(loot);
    this.spawnEffect(PICKUP_EFFECT_TEXTURE, { x, y: y - 6 }, { depth: PICKUP_EFFECT_DEPTH, sizePx: 18 });
    this.registry.set('scene.lastDrop', { ...record, spawned: true, lootId: loot.id, x: Math.round(x), y: Math.round(y), tile });
    this.publishLoots();
  }

  private publishLoots(): void {
    this.registry.set('scene.loot', this.loots.map((loot) => ({
      id: loot.id,
      itemId: loot.itemId,
      quantity: loot.quantity,
      source: loot.source,
      x: Math.round(loot.x),
      y: Math.round(loot.y),
    })));
  }

  /** 拾取反馈：特效＋音效＋一行飘字（程序文字，不新增素材）。 */
  private showPickupText(text: string, at: Vector2, color = '#8ef0b0'): void {
    const label = this.add
      .text(at.x, at.y - 14, text, {
        fontFamily: 'monospace',
        fontSize: '9px',
        color,
        stroke: '#0b0d10',
        strokeThickness: 2,
        resolution: 2,
      })
      .setOrigin(0.5, 1)
      .setDepth(INTERACT_MARKER_DEPTH + 1);
    this.tweens.add({
      targets: label,
      y: label.y - 12,
      alpha: 0,
      duration: 900,
      onComplete: () => label.destroy(),
    });
  }

  private pickupLoot(lootId: string): void {
    const index = this.loots.findIndex((loot) => loot.id === lootId);
    const loot = this.loots[index];
    if (index < 0 || !loot) return;
    const inventory = this.runState.inventory;
    const name = ITEM_CATALOG.get(loot.itemId)?.name ?? loot.itemId;
    const limit = stackLimitOf(loot.itemId);
    if (inventory.quantityOf(loot.itemId) + loot.quantity > limit) {
      // 新获得受库存上限约束：满了就留在原地，明确提示，不吞也不复制。
      this.showPickupText(`${name} 已达上限 ${limit}`, { x: loot.x, y: loot.y }, '#ff9f7a');
      this.registry.set('scene.lastPickup', {
        source: 'loot',
        itemId: loot.itemId,
        refused: 'stack_limit',
        at: this.worldNow,
      });
      return;
    }
    this.loots.splice(index, 1);
    this.tweens.killTweensOf(loot.sprite);
    loot.sprite.destroy();
    inventory.grantItem(loot.itemId, loot.quantity);
    const slotIndex = inventory.autoSlot(loot.itemId);
    this.tutorialCounters.pickups += 1;
    this.spawnEffect(PICKUP_EFFECT_TEXTURE, { x: loot.x, y: loot.y }, { depth: PICKUP_EFFECT_DEPTH, sizePx: 22 });
    this.audio?.playSfx('pickup');
    this.showPickupText(`+${loot.quantity} ${name}`, { x: loot.x, y: loot.y });
    this.registry.set('scene.lastPickup', {
      source: 'loot',
      lootId: loot.id,
      itemId: loot.itemId,
      quantity: loot.quantity,
      at: this.worldNow,
      x: Math.round(loot.x),
      y: Math.round(loot.y),
      slotIndex,
      remaining: inventory.quantityOf(loot.itemId),
    });
    this.publishLoots();
  }

  /** E 回收场上的保留型道具：扣掉的数量回到库存，只填空快捷格（设计 1.1 §3.2）；回收不受新获得上限约束。 */
  private pickupItemRuntime(best: ItemRuntime): void {
    if (!this.isRecoverableRuntime(best)) return;
    const itemId = best.definition.id;
    const center = { x: best.sprite.x, y: best.sprite.y };
    const inventory = this.runState.inventory;
    this.dropItem(best);
    inventory.grantItem(itemId, 1);
    const slotIndex = inventory.autoSlot(itemId);
    this.tutorialCounters.pickups += 1;
    this.spawnEffect(PICKUP_EFFECT_TEXTURE, center, {
      depth: PICKUP_EFFECT_DEPTH,
      sizePx: 22,
    });
    this.audio?.playSfx('pickup');
    this.showPickupText(`回收 ${best.definition.name}`, center);
    this.registry.set('scene.lastPickup', {
      source: 'field',
      itemId,
      at: this.worldNow,
      x: Math.round(center.x),
      y: Math.round(center.y),
      slotIndex,
      remaining: inventory.quantityOf(itemId),
    });
    this.syncInteractionState();
  }

  /**
   * I18 / 设计 1.1 §5.4：载荷清单内的场上实例以足够速度接触已放置投射器，即自动装填并立即沿炮口发射。
   * 同一实例同一次接触只发射一次，离开后才能再触发；不设时间冷却，同一帧只发射一次，未停稳连发上限防止无限循环。
   * 发射点被墙/边界挡住则失败：保留原物、不扣库存（本来就不经过库存）。
   */
  private tryLauncherContact(runtime: ItemRuntime): boolean {
    if (!isLauncherPayload(runtime.definition.id) || runtime.captured || runtime.pull) return false;
    if (this.passesOverActors(runtime)) return false;
    const speed = this.itemSpeed(runtime.sprite);
    for (const launcher of this.itemRuntimes) {
      if (launcher === runtime || !launcher.placed || !launcher.definition.tags.includes('launcher')) continue;
      const distance = Math.hypot(launcher.sprite.x - runtime.sprite.x, launcher.sprite.y - runtime.sprite.y);
      const contactRadius = launcher.radiusPx + runtime.radiusPx + LAUNCHER_CONFIG.contactPaddingPx;
      const decision = this.launcherGate.observe(launcher.id, runtime.id, distance, contactRadius, this.worldNow, speed);
      if (decision === 'outside' || decision === 'same_contact') continue;
      if (decision !== 'fire') {
        this.lastLauncher = {
          action: 'skipped',
          reason: decision,
          launcherId: launcher.id,
          runtimeId: runtime.id,
          itemId: runtime.definition.id,
          at: this.worldNow,
        };
        this.registry.set('scene.lastLauncher', this.lastLauncher);
        continue;
      }
      if (this.fireFromLauncher(launcher, runtime)) {
        this.launcherGate.commit(runtime.id, this.worldNow);
        return true;
      }
    }
    return false;
  }

  /** 把同一个场上实例从炮口外侧发射出去；落点不合法返回 false 且不改动载荷。 */
  private fireFromLauncher(launcher: ItemRuntime, payload: ItemRuntime): boolean {
    const direction = launcherDirection(launcher.angle);
    const gap = launcher.radiusPx + payload.radiusPx + LAUNCHER_CONFIG.muzzleGapPx;
    const spawn = { x: launcher.sprite.x + direction.x * gap, y: launcher.sprite.y + direction.y * gap };
    const inBounds = this.physics.world.bounds.contains(spawn.x, spawn.y);
    const blocked = !inBounds || this.terrainStateAt(spawn.x, spawn.y) !== 'open' || !this.isLineClear(launcher.sprite, spawn);
    if (blocked) {
      this.lastLauncher = {
        action: 'blocked',
        reason: 'muzzle_blocked',
        launcherId: launcher.id,
        runtimeId: payload.id,
        itemId: payload.definition.id,
        angle: Math.round(launcher.angle * 100) / 100,
        at: this.worldNow,
      };
      this.registry.set('scene.lastLauncher', this.lastLauncher);
      return false;
    }
    const speed = Number(launcher.definition.payload?.launch_speed ?? LAUNCHER_CONFIG.fallbackLaunchSpeed);
    this.teleportBody(payload.sprite, spawn.x, spawn.y);
    payload.sprite.setVelocity(direction.x * speed, direction.y * speed);
    payload.placed = false;
    payload.settleToPlace = payload.definition.inventory.mode === 'recoverable';
    payload.origin = { ...spawn };
    payload.previous = { ...spawn };
    payload.direction = { ...direction };
    payload.rangePx = 0;
    payload.ownerGrace = false;
    payload.launcherDamageBonus = launcherImpactDamageBonus(payload.definition.id);
    payload.magnetizedUntilMs = 0;
    payload.sprite.setDepth(THROW_DEPTH);
    // 「按载荷需要进入空中态」：炸弹以伪高度抛出，落地按冲量判定引爆（§5.7），不按名称无条件爆炸。
    if (LAUNCHER_CONFIG.airborneTags.some((tag) => payload.definition.tags.includes(tag))) {
      payload.height = launchHeight(LAUNCHER_CONFIG.airborneVerticalVelocity);
      payload.gravity = LAUNCHER_CONFIG.airborneGravity;
    }
    const rules = matchingRules('fire', this.placedEntity(launcher), this.runtimeEntity(payload));
    this.lastLauncher = {
      action: 'fire',
      launcherId: launcher.id,
      runtimeId: payload.id,
      itemId: payload.definition.id,
      angle: Math.round(launcher.angle * 100) / 100,
      direction: { x: Math.round(direction.x * 100) / 100, y: Math.round(direction.y * 100) / 100 },
      speed,
      airborne: payload.height.airborne,
      chain: this.launcherGate.chainOf(payload.id) + 1,
      at: this.worldNow,
      ruleIds: rules.map((rule) => rule.id),
      designRuleIds: rules.map((rule) => rule.design_rule_id),
    };
    this.registry.set('scene.lastLauncher', this.lastLauncher);
    this.syncInteractionState();
    return true;
  }

  /**
   * I18 / 设计 1.1 §5.4：只有玩家左键攻击（手枪子弹/刀）能拨动炮口；
   * 沿攻击传播方向做有符号转向（从右向左打 → 炮口向左偏），单次不超过 LAUNCHER_CONFIG.turnStepRad。
   */
  private rotateLauncherByAttack(
    launcher: ItemRuntime,
    attackDirection: Vector2,
    hitPoint: Vector2,
    event: 'projectile_hit' | 'melee_hit',
    weaponId: string | null,
  ): boolean {
    const source = actorInteractionEntity(`attack-${this.worldNow}`, hitPoint.x, hitPoint.y, { tags: ['impact_source'] });
    const rules = matchingRules(event, source, this.placedEntity(launcher)).filter((rule) =>
      rule.effects.some((effect) => effect.calculator_id === 'attack_rotation'),
    );
    if (rules.length === 0) return false;
    const before = launcher.angle;
    launcher.angle = deflectLauncherAngle(before, attackDirection, LAUNCHER_CONFIG.turnStepRad, {
      x: hitPoint.x - launcher.sprite.x,
      y: hitPoint.y - launcher.sprite.y,
    });
    launcher.sprite.setRotation(launcher.angle);
    this.registry.set('scene.lastRotation', {
      itemId: launcher.definition.id,
      runtimeId: launcher.id,
      weaponId,
      event,
      at: this.worldNow,
      before: Math.round(before * 1000) / 1000,
      angle: Math.round(launcher.angle * 1000) / 1000,
      deltaDeg: Math.round(((launcher.angle - before) * 180) / Math.PI),
      attack: { x: Math.round(attackDirection.x * 100) / 100, y: Math.round(attackDirection.y * 100) / 100 },
      ruleIds: rules.map((rule) => rule.id),
    });
    return true;
  }

  /** 投射器炮口方向的朴素占位线（AIM_VISUALS.launcher*，待用户确认外观）。 */
  private drawLauncherDirections(): void {
    const graphics = this.launcherGraphics;
    if (!graphics) return;
    graphics.clear();
    for (const runtime of this.itemRuntimes) {
      if (!runtime.placed || !runtime.definition.tags.includes('launcher') || !runtime.sprite.active) continue;
      const direction = launcherDirection(runtime.angle);
      graphics.lineStyle(AIM_VISUALS.launcherLineWidthPx, AIM_VISUALS.launcherLineColor, AIM_VISUALS.launcherLineAlpha);
      graphics.lineBetween(
        runtime.sprite.x,
        runtime.sprite.y,
        runtime.sprite.x + direction.x * AIM_VISUALS.launcherLineLengthPx,
        runtime.sprite.y + direction.y * AIM_VISUALS.launcherLineLengthPx,
      );
    }
  }

  private spawnItemRuntime(
    definition: ItemDefinition,
    spawn: Vector2,
    direction: Vector2,
    speed: number,
    options: {
      placed?: boolean;
      armed?: boolean;
      rangePx?: number;
      angle?: number;
      settleToPlace?: boolean;
      thrownByPlayer?: boolean;
      /** M4：场地固定机关（Boss 腔预置投射器），见 ItemRuntime.siteFixed。 */
      siteFixed?: boolean;
      landingPoint?: Vector2;
    } = {},
  ): ItemRuntime {
    const group = this.itemGroup;
    if (!group) throw new Error('道具组未创建');
    this.throwSequence += 1;
    const sprite = group.create(
      spawn.x,
      spawn.y,
      definition.asset_id,
    ) as Phaser.Physics.Arcade.Image;
    const placed = options.placed === true;
    const frameSize = this.frameSizeOf(definition.asset_id);
    const visualScale = ITEM_VISUAL_CONFIG.worldScale[definition.id] ?? ITEM_VISUAL_CONFIG.defaultWorldScale;
    sprite
      .setDepth(placed ? PLACED_DEPTH : THROW_DEPTH)
      .setScale(visualScale)
      .setVelocity(placed ? 0 : direction.x * speed, placed ? 0 : direction.y * speed);
    // 道具一律当圆球处理：方 body 会在 2 格宽的通道里卡墙角，圆 body 才是滚动的物理形状。
    const body = sprite.body as Phaser.Physics.Arcade.Body | null;
    const radius = Math.max(4, Math.min(frameSize.width, frameSize.height) / 2 - 1);
    body?.setCircle(
      radius,
      (frameSize.width - radius * 2) / 2,
      (frameSize.height - radius * 2) / 2,
    );
    // I20：墙面反弹系数取道具 restitution（保龄球 0.8），上限见 BALL_CONFIG（工程值）。
    const bounce = Math.min(BALL_CONFIG.maxWallRestitution, definition.physical.restitution);
    body?.setBounce(bounce, bounce);
    if (options.angle !== undefined) sprite.setRotation(options.angle);
    const runtime: ItemRuntime = {
      id: `item-${this.throwSequence}`,
      sprite,
      definition,
      origin: { ...spawn },
      rangePx: options.rangePx ?? 0,
      previous: { ...spawn },
      direction: { ...direction },
      height: heightAtRest(),
      gravity: 0,
      displayOffsetPx: 0,
      chainDepth: 0,
      placed,
      settleToPlace: options.settleToPlace === true,
      armed: options.armed ?? false,
      triggered: false,
      captured: false,
      capturedBy: null,
      strandedSinceMs: null,
      radiusPx: radius * visualScale,
      attractStartedAtMs: null,
      magnetSpent: false,
      magnetizedUntilMs: 0,
      pull: null,
      wallBounces: 0,
      angle: options.angle ?? 0,
      surfaceHeat: 0,
      siteFixed: options.siteFixed === true,
      ownerGrace: options.thrownByPlayer === true,
      throwTarget: options.landingPoint ? { ...options.landingPoint } : null,
      launcherDamageBonus: 0,
    };
    sprite.setData('runtimeId', runtime.id);
    this.itemRuntimes.push(runtime);
    return runtime;
  }

  /**
   * M4（解决 I50）：Boss 腔预置场地投射器——生成器在 `layerOne.bossArena.launcher` 给出落点时，于关卡加载阶段
   * 一次性生成一台朝向 Boss 的投射器；`siteFixed:true` 让它不进 isRecoverableRuntime 的可回收判定（不可 E 回收、
   * 不进库存），其余行为（被攻击拨向、接触自动装填发射）完全沿用 §5.4 既有的 fireFromLauncher/rotateLauncherByAttack，
   * 不新开判定分支。沙盒/教学模式没有生成器产出的 layerOne，不触发。调用处（createInteractions）在
   * createFormalActors（创建 this.boss）之前执行，朝向只能用 layerOne.bossSpawn 这个静态格子算，不读 this.boss。
   */
  private spawnBossArenaLauncher(launcherPoint: { x_tiles: number; y_tiles: number } | null | undefined): void {
    if (!launcherPoint || this.sandboxMode || this.tutorialMode) return;
    const definition = ITEM_CATALOG.get('item_launcher');
    if (!definition || !this.itemGroup) return;
    const spawn = { x: (launcherPoint.x_tiles + 0.5) * TILE_SIZE, y: (launcherPoint.y_tiles + 0.5) * TILE_SIZE };
    const bossSpawnTile = this.activeMap?.layerOne?.bossSpawn;
    const bossTarget = bossSpawnTile
      ? { x: (bossSpawnTile.xTiles + 0.5) * TILE_SIZE, y: (bossSpawnTile.yTiles + 0.5) * TILE_SIZE }
      : spawn;
    const angle = Math.atan2(bossTarget.y - spawn.y, bossTarget.x - spawn.x);
    const runtime = this.spawnItemRuntime(definition, spawn, { x: 0, y: 0 }, 0, {
      placed: true,
      angle,
      siteFixed: true,
    });
    this.registry.set('scene.bossArenaLauncher', {
      runtimeId: runtime.id,
      x: Math.round(spawn.x),
      y: Math.round(spawn.y),
      angle: Math.round(angle * 100) / 100,
    });
  }

  // ===== I17：两段式右键（设计 1.1 §4）=====

  /** 指示层：只用最朴素的程序化线框（AIM_VISUALS 集中，可整体替换）。 */
  private createAimIndicator(): void {
    this.aimGraphics = this.add.graphics().setDepth(AIM_VISUALS.depth).setVisible(false);
    this.aimLabel = this.add
      .text(0, 0, '', {
        fontFamily: 'monospace',
        fontSize: `${AIM_VISUALS.reasonFontPx}px`,
        color: AIM_VISUALS.reasonColor,
        stroke: AIM_VISUALS.reasonStroke,
        strokeThickness: 2,
        resolution: 2,
      })
      .setOrigin(0.5, 1)
      .setDepth(AIM_VISUALS.depth + 1)
      .setVisible(false);
  }

  /** 每帧按相机重新换算鼠标世界坐标：玩家移动、镜头跟随时指示线也实时更新。 */
  private pointerWorld(pointer: Phaser.Input.Pointer = this.input.activePointer): Vector2 {
    const point = pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
    return { x: point.x, y: point.y };
  }

  /** UIScene 经 AIM_CANCEL_EVENT 取消预备：Esc（默认）或重开/回标题前的显式取消（I12）。 */
  private handleAimCancelEvent(reason?: unknown): void {
    this.cancelAim(reason === 'restart' || reason === 'exit' ? reason : 'esc');
  }

  /** 第一次右键：锁定当前快捷格道具并进入预备（世界 35%）；无法使用时提示原因、不进入预备。 */
  private beginAim(pointer: Phaser.Input.Pointer): void {
    const inventory = this.runState.inventory;
    const slotIndex = inventory.selectedSlotIndex;
    const itemId = inventory.slots[slotIndex] ?? null;
    const definition = itemId ? ITEM_CATALOG.get(itemId) : undefined;
    const info = definition ? { useMode: definition.use.mode, tags: definition.tags } : null;
    const rejection = aimEntryRejection(itemId, itemId ? inventory.quantityOf(itemId) : 0, info);
    const mode = aimModeOf(info);
    if (rejection || !itemId || !mode) {
      this.rejectAim(rejection ?? '该道具不能右键使用', this.pointerWorld(pointer), itemId);
      return;
    }
    this.aim.begin({ itemId, slotIndex, mode });
    this.setSlowMotion(true);
    this.aimKey = '';
    this.registry.set('scene.lastAimBegin', { itemId, slotIndex, mode, at: this.worldNow });
    this.refreshAim();
  }

  /** 第二次右键：复查锁定道具的库存/目标/位置/碰撞；无效提示原因、不扣数、保持预备。 */
  private confirmAim(pointer: Phaser.Input.Pointer): void {
    const pointerAt = this.pointerWorld(pointer);
    const holder: { evaluation: AimEvaluation | null } = { evaluation: null };
    const result = this.aim.confirm((lock) => {
      const evaluation = this.evaluateAim(lock, pointerAt);
      holder.evaluation = evaluation;
      if (!evaluation.valid) return { ok: false, reason: evaluation.reason ?? '当前无法使用' };
      if (!this.throwCooldown.tryStart('use', this.worldNow, THROW_COOLDOWN_MS)) return { ok: false, reason: '冷却中' };
      return { ok: true };
    });
    if (result.kind === 'rejected') {
      this.rejectAim(result.reason, holder.evaluation?.endMark ?? pointerAt, result.lock.itemId);
      return;
    }
    const evaluation = holder.evaluation;
    if (result.kind !== 'executed' || !evaluation) return;
    this.touchAimPointer = null;
    this.setSlowMotion(false);
    this.clearAimIndicator();
    const before = this.runState.inventory.quantityOf(result.lock.itemId);
    this.executeAim(result.lock, evaluation);
    this.registry.set('scene.aim', { active: false });
    this.registry.set('scene.lastAimConfirm', {
      itemId: result.lock.itemId,
      mode: result.lock.mode,
      at: this.worldNow,
      before,
      remaining: this.runState.inventory.quantityOf(result.lock.itemId),
    });
  }

  /** Esc、背包/暂停、死亡、重开、退出：取消预备、清理指示、恢复倍率；不扣数。 */
  private cancelAim(reason: AimCancelReason): void {
    const lock = this.aim.cancel(reason);
    this.touchAimPointer = null;
    this.clearTouchAttack();
    this.setSlowMotion(false);
    this.clearAimIndicator();
    if (!lock) return;
    this.registry.set('scene.aim', { active: false });
    this.registry.set('scene.lastAimCancel', { reason, itemId: lock.itemId, mode: lock.mode, at: this.worldNow });
  }

  private clearAimIndicator(): void {
    this.aimGraphics?.clear().setVisible(false);
    this.aimLabel?.setVisible(false);
    this.aimKey = '';
  }

  private rejectAim(reason: string, at: Vector2, itemId: string | null): void {
    this.showPickupText(reason, at, AIM_VISUALS.reasonColor);
    this.registry.set('scene.lastAimReject', {
      reason,
      itemId,
      at: this.worldNow,
      active: this.aim.active,
      hintMs: AIM_CONFIG.rejectHintMs,
    });
  }

  /** 预备中每帧：按当前鼠标复算有效性并绘制；与第二次右键使用同一个 evaluateAim，提示与实际一致。 */
  private refreshAim(): void {
    const lock = this.aim.lock;
    if (!lock) return;
    // 触控预备以右半屏按住的那根手指为准；多指时 activePointer 可能被摇杆抢走。
    const evaluation = this.evaluateAim(lock, this.pointerWorld(this.touchAimPointer ?? this.input.activePointer));
    this.drawAim(evaluation);
    const key = JSON.stringify([
      lock.itemId,
      evaluation.valid,
      evaluation.reason,
      Math.round(evaluation.endMark?.x ?? evaluation.pointer.x),
      Math.round(evaluation.endMark?.y ?? evaluation.pointer.y),
    ]);
    if (key === this.aimKey) return;
    this.aimKey = key;
    this.registry.set('scene.aim', {
      active: true,
      itemId: lock.itemId,
      slotIndex: lock.slotIndex,
      mode: lock.mode,
      valid: evaluation.valid,
      reason: evaluation.reason,
      pointer: { x: Math.round(evaluation.pointer.x), y: Math.round(evaluation.pointer.y) },
      lineFrom: evaluation.line ? { x: Math.round(evaluation.line.from.x), y: Math.round(evaluation.line.from.y) } : null,
      lineEnd: evaluation.endMark ? { x: Math.round(evaluation.endMark.x), y: Math.round(evaluation.endMark.y) } : null,
      hoverTile: evaluation.placement ? evaluation.placement.tile : null,
      cells: evaluation.cells ? evaluation.cells.map((cell) => ({ ...cell.tile, valid: cell.valid })) : null,
      grapple: evaluation.grapple ? evaluation.grapple.kind : null,
      slowMotion: this.slowMotion,
    });
  }

  private drawAim(evaluation: AimEvaluation): void {
    const graphics = this.aimGraphics;
    const label = this.aimLabel;
    if (!graphics) return;
    graphics.clear().setVisible(true);
    const color = evaluation.valid ? AIM_VISUALS.validColor : AIM_VISUALS.invalidColor;
    if (evaluation.cells) {
      graphics.lineStyle(AIM_VISUALS.cellLineWidthPx, AIM_VISUALS.cellColor, AIM_VISUALS.cellAlpha);
      for (const cell of evaluation.cells) {
        if (cell.hover) continue;
        graphics.strokeRect(cell.tile.x * TILE_SIZE + 0.5, cell.tile.y * TILE_SIZE + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
      }
      const hover = evaluation.placement?.tile;
      if (hover) {
        graphics.lineStyle(
          AIM_VISUALS.cellLineWidthPx,
          evaluation.valid ? AIM_VISUALS.cellHoverValidColor : AIM_VISUALS.cellHoverInvalidColor,
          AIM_VISUALS.cellHoverAlpha,
        );
        graphics.strokeRect(hover.x * TILE_SIZE + 0.5, hover.y * TILE_SIZE + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
      }
    }
    if (evaluation.line) {
      graphics.lineStyle(AIM_VISUALS.lineWidthPx, color, AIM_VISUALS.lineAlpha);
      graphics.lineBetween(evaluation.line.from.x, evaluation.line.from.y, evaluation.line.to.x, evaluation.line.to.y);
      if (evaluation.endMark) {
        graphics.fillStyle(color, AIM_VISUALS.lineAlpha);
        graphics.fillCircle(evaluation.endMark.x, evaluation.endMark.y, AIM_VISUALS.endMarkRadiusPx);
      }
    }
    if (!label) return;
    if (!evaluation.valid && evaluation.reason) {
      const at = evaluation.endMark ?? evaluation.pointer;
      if (label.text !== evaluation.reason) label.setText(evaluation.reason);
      label.setPosition(at.x, at.y + AIM_VISUALS.reasonOffsetY).setVisible(true);
    } else {
      label.setVisible(false);
    }
  }

  /** 第二次右键与每帧指示共用的复查：库存、方向、射线与最近阻挡、3×3 落点、抓钩目标与安全落点。 */
  private evaluateAim(lock: AimLock, pointer: Vector2): AimEvaluation {
    const base = {
      pointer,
      aim: null,
      line: null,
      endMark: null,
      cells: null,
      placement: null,
      grapple: null,
    };
    const player = this.playerSprite;
    const definition = ITEM_CATALOG.get(lock.itemId);
    if (!player || !definition) return { ...base, valid: false, reason: '未知道具' };
    if (this.runState.inventory.quantityOf(lock.itemId) <= 0) return { ...base, valid: false, reason: '库存不足' };
    const foot = { x: player.x, y: player.y };
    const aim = normalizeAimVector(pointer.x - foot.x, pointer.y - foot.y);
    switch (lock.mode) {
      case 'consume':
        return { ...base, aim, valid: true, reason: null };
      case 'place':
        return this.evaluatePlacement(foot, pointer, aim);
      case 'tether': {
        if (!aim) return { ...base, valid: false, reason: GRAPPLE_REASON_TEXT.invalid_aim };
        const grapple = this.resolveGrappleFor(definition, aim);
        const line = { from: foot, to: grapple.hitPoint };
        if (grapple.kind === 'fail') {
          return { ...base, aim, grapple, line, endMark: grapple.hitPoint, valid: false, reason: GRAPPLE_REASON_TEXT[grapple.reason] };
        }
        return { ...base, aim, grapple, line, endMark: grapple.hitPoint, valid: true, reason: null };
      }
      case 'throw':
      case 'attract': {
        const spawn = { x: foot.x, y: foot.y + THROW_SPAWN_OFFSET_Y };
        const throwAim = normalizeAimVector(pointer.x - spawn.x, pointer.y - spawn.y);
        if (!throwAim) return { ...base, aim: null, valid: false, reason: '瞄准方向无效' };
        const maxLength = this.throwPreviewLength(definition, lock.mode);
        const fragile = this.isFragile(definition);
        const length = throwPreviewDistance(spawn, pointer, maxLength, fragile);
        const ray = this.wallSource
          ? raycastWalls(this.wallSource, spawn, throwAim, length)
          : { distance: length, blocked: false };
        // 瓶子在第一个有效目标（敌人/训练靶/场景对象/场上道具）处破碎：指示线停在墙与目标中较近者（最近阻挡）。
        const reach = fragile
          ? Math.min(ray.distance, this.firstThrowBlocker(spawn, throwAim, ray.distance))
          : ray.distance;
        const to = { x: spawn.x + throwAim.x * reach, y: spawn.y + throwAim.y * reach };
        // 指示线只画到最近阻挡，不会穿墙显示为可命中。
        if (ray.blocked && ray.distance <= 0) {
          return { ...base, aim: throwAim, line: { from: spawn, to }, endMark: to, valid: false, reason: '出手点被墙挡住' };
        }
        return { ...base, aim: throwAim, line: { from: spawn, to }, endMark: to, valid: true, reason: null };
      }
    }
  }

  /** 瓶子按射程；滚动道具按「(初速 − 停滚阈值) / 摩擦」估算滚动距离（指数衰减的积分），上限见 AIM_CONFIG。 */
  private throwPreviewLength(definition: ItemDefinition, mode: 'throw' | 'attract'): number {
    if (this.isFragile(definition)) return definition.use.range_px ?? 160;
    const speed = definition.use.speed ?? (mode === 'attract' ? MAGNET_THROW_SPEED : 200);
    const friction = Math.max(0.05, definition.physical.friction);
    return Math.min(
      AIM_CONFIG.rollingPreviewMaxPx,
      Math.max(0, speed - INTERACTION_PLACEHOLDERS.rollingStopSpeed) / friction,
    );
  }

  /**
   * I17：瓶子沿射线最先碰到的有效目标的距离（命中口径与 tryItemObject/handleItemTarget 一致：
   * 目标中心到飞行线段 ≤ THROW_HIT_RADIUS）；没有则返回 maxDistance。调用方已把 maxDistance 截到第一堵墙。
   */
  private firstThrowBlocker(origin: Vector2, aim: Vector2, maxDistance: number): number {
    let best = maxDistance;
    const consider = (x: number, y: number): void => {
      const dx = x - origin.x;
      const dy = y - origin.y;
      // M0（修 I52）：几何判定抽到 aimPreparation.throwBlockDistance，可单测；此处只负责遍历候选目标。
      best = throwBlockDistance(dx, dy, aim, THROW_HIT_RADIUS, best);
    };
    for (const target of this.targets) if (target.alive) consider(target.x, target.y);
    for (const state of this.interactionWorld?.objects ?? []) consider(state.x, state.y);
    for (const runtime of this.itemRuntimes) {
      if (runtime.placed && runtime.sprite.active) consider(runtime.sprite.x, runtime.sprite.y);
    }
    return best;
  }

  /** I22：以玩家所在格为中心的 3×3 格，鼠标所在格为候选。 */
  private evaluatePlacement(foot: Vector2, pointer: Vector2, aim: Vector2 | null): AimEvaluation {
    const center = { x: tileIndexOf(foot.x), y: tileIndexOf(foot.y) };
    const hover = { x: tileIndexOf(pointer.x), y: tileIndexOf(pointer.y) };
    const query = this.placementQuery();
    const cells = placementCells(center).map((tile) => ({
      tile,
      hover: tile.x === hover.x && tile.y === hover.y,
      valid: validatePlacement(center, tile, query).ok,
    }));
    const placement = validatePlacement(center, hover, query);
    const mark = { x: (hover.x + 0.5) * TILE_SIZE, y: (hover.y + 0.5) * TILE_SIZE };
    return {
      pointer,
      aim,
      line: null,
      endMark: mark,
      cells,
      placement,
      grapple: null,
      valid: placement.ok,
      reason: placement.ok ? null : PLACEMENT_REASON_TEXT[placement.reason],
    };
  }

  /** 放置查询：越界/墙/未结冰水域/不可容纳/已有道具或场景对象。 */
  private placementQuery(): { terrainAt(x: number, y: number): PlacementTerrain; isOccupied(x: number, y: number): boolean } {
    const grid = this.grid;
    const surface = this.surfaceGrid;
    return {
      terrainAt: (x, y) => {
        if (!grid || !grid.inBounds(x, y)) return 'out_of_bounds';
        if (grid.terrainIdAt(x, y) === 'wall') return 'wall';
        const water = surface ? surface.isWaterAt(x, y) : grid.definitionAt(x, y)?.swimmable === true;
        if (water && !surface?.iceAt(x, y)) return 'water';
        const walkable = surface ? surface.isWalkable(x, y) : grid.isWalkable(x, y);
        return walkable ? 'open' : 'blocked';
      },
      isOccupied: (x, y) =>
        this.itemRuntimes.some(
          (runtime) =>
            runtime.sprite.active &&
            !runtime.height.airborne &&
            tileIndexOf(runtime.sprite.x) === x &&
            tileIndexOf(runtime.sprite.y) === y,
        ) ||
        (this.interactionWorld?.objects.some((state) => tileIndexOf(state.x) === x && tileIndexOf(state.y) === y) ?? false),
    };
  }

  /** 复查通过后执行锁定道具；扣数只在这里发生（失败/取消不扣）。 */
  private executeAim(lock: AimLock, evaluation: AimEvaluation): void {
    const player = this.playerSprite;
    const definition = ITEM_CATALOG.get(lock.itemId);
    if (!player || !definition) return;
    const inventory = this.runState.inventory;
    const itemId = lock.itemId;
    switch (lock.mode) {
      case 'throw': {
        const aim = evaluation.aim;
        if (!aim) return;
        const speed = definition.use.speed ?? 200;
        const spawn = { x: player.x, y: player.y + THROW_SPAWN_OFFSET_Y };
        const fragile = this.isFragile(definition);
        const landing = fragile ? evaluation.endMark : null;
        if (fragile && !landing) return;
        const runtime = this.spawnItemRuntime(definition, spawn, aim, speed, {
          rangePx: fragile && landing
            ? Math.hypot(landing.x - spawn.x, landing.y - spawn.y)
            : (definition.use.range_px ?? 160),
          settleToPlace: !fragile,
          thrownByPlayer: true,
          landingPoint: landing ?? undefined,
        });
        this.consumeOnUse(itemId);
        this.registry.set('scene.lastThrow', {
          itemId,
          runtimeId: runtime.id,
          at: this.worldNow,
          speed,
          rangePx: runtime.rangePx,
          direction: aim,
          remaining: inventory.quantityOf(itemId),
        });
        break;
      }
      case 'attract': {
        // 磁铁按「扔出去」处理：先当投掷物滚动，停稳后才开始吸引（寿命从此计）。
        const aim = evaluation.aim;
        if (!aim) return;
        const speed = definition.use.speed ?? MAGNET_THROW_SPEED;
        const rangePx = definition.use.range_px ?? MAGNET_THROW_RANGE_PX;
        const spawn = { x: player.x, y: player.y + THROW_SPAWN_OFFSET_Y };
        const runtime = this.spawnItemRuntime(definition, spawn, aim, speed, {
          rangePx,
          settleToPlace: true,
          thrownByPlayer: true,
        });
        this.consumeOnUse(itemId);
        this.registry.set('scene.lastUse', {
          itemId,
          runtimeId: runtime.id,
          mode: 'attract',
          at: this.worldNow,
          x: Math.round(runtime.sprite.x),
          y: Math.round(runtime.sprite.y),
          remaining: inventory.quantityOf(itemId),
        });
        break;
      }
      case 'place': {
        const placement = evaluation.placement;
        if (!placement?.ok) return;
        const spawn = { x: (placement.tile.x + 0.5) * TILE_SIZE, y: (placement.tile.y + 0.5) * TILE_SIZE };
        // 投射器初始炮口吸附到四向网格（不再斜 45°）；之后只能被攻击拨向。
        const placementDirection = normalizeAimVector(spawn.x - player.x, spawn.y - player.y) ?? evaluation.aim ?? { x: 1, y: 0 };
        const isLauncher = definition.tags.includes('launcher');
        const launcherAngle = isLauncher ? cardinalLauncherAngle(placementDirection) : undefined;
        const facing = launcherAngle === undefined ? placementDirection : launcherDirection(launcherAngle);
        const placed = this.spawnItemRuntime(definition, spawn, facing, 0, {
          placed: true,
          armed: definition.tags.includes('detonatable'),
          ...(launcherAngle === undefined ? {} : { angle: launcherAngle }),
        });
        this.consumeOnUse(itemId);
        this.registry.set('scene.lastUse', {
          itemId,
          runtimeId: placed.id,
          mode: 'place',
          at: this.worldNow,
          tile: placement.tile,
          x: Math.round(spawn.x),
          y: Math.round(spawn.y),
          angle: Math.round(placed.angle * 100) / 100,
          remaining: inventory.quantityOf(itemId),
        });
        break;
      }
      case 'tether': {
        if (evaluation.grapple) this.executeGrapple(definition, evaluation.grapple);
        break;
      }
      case 'consume': {
        this.consumeItem(itemId, definition);
        break;
      }
    }
    this.syncInteractionState();
  }

  /**
   * 使用即扣一个：`consumable`（瓶子/斥力球）破碎后不返还，`recoverable`（球/磁铁/炸弹…）
   * 扣数后在地上留一份实例，走近按 E 捡回才回到库存（D37）。
   */
  private consumeOnUse(itemId: string): void {
    this.runState.inventory.consumeOne(itemId);
  }

  private consumeItem(itemId: string, definition: ItemDefinition): void {
    const player = this.playerSprite;
    const playerEntity = this.playerEntity();
    if (!player || !playerEntity) return;
    const source = itemInteractionEntity(definition, player.x, player.y);
    const effect = resolveActorRuleEffects('consume', source, playerEntity);
    const wasTransformed = this.transformed;
    if (effect.statuses.includes('transformed')) {
      // 2026-11-29 用户改定：15 秒无敌 + 专属音乐 + 左键环形冲击；到期由 updatePeachForm 恢复普通形态。
      this.transformed = true;
      this.peachUntilMs = this.worldNow + PEACH_FORM.durationMs;
      this.peachNextRingAtMs = 0;
      this.clearPeachRings();
      this.audio?.playSpecialMusic(PEACH_FORM.musicAssetId);
    }
    this.runState.inventory.consumeOne(itemId);
    if (this.transformed && !wasTransformed) this.announceTransform(player);
    this.lastStatus = {
      at: this.worldNow,
      consumed: itemId,
      ruleIds: effect.ruleIds,
      designRuleIds: effect.designRuleIds,
      transformed: this.transformed,
    };
    this.registry.set('scene.lastStatus', this.lastStatus);
    this.registry.set('scene.transformed', this.transformed);
    this.registry.set('scene.lastUse', {
      itemId,
      mode: 'consume',
      at: this.worldNow,
      transformed: this.transformed,
    });
  }

  /**
   * 抓钩的可见反馈：手→锚点画一段绳索并在末端放钩头，纯表现，不参与拉拽判定。
   * 未命中时按射程长画一段，让玩家看清钩子丢向了哪里。
   */
  private showTetherRope(from: Vector2, to: Vector2): void {
    const rope = this.add.graphics().setDepth(GRAPPLE_ROPE_DEPTH);
    rope.lineStyle(2, 0xd9c48c, 0.95);
    rope.lineBetween(from.x, from.y, to.x, to.y);
    const hook = this.add.image(to.x, to.y, HOOK_TEXTURE).setDepth(GRAPPLE_HOOK_DEPTH);
    const frame = this.frameSizeOf(HOOK_TEXTURE);
    hook
      .setRotation(Math.atan2(to.y - from.y, to.x - from.x) + Math.PI / 2)
      .setScale(Math.min(1, TETHER_HOOK_SIZE_PX / Math.max(1, frame.width, frame.height)));
    this.tweens.add({
      targets: [rope, hook],
      alpha: 0,
      duration: TETHER_ROPE_MS,
      ease: 'Quad.easeOut',
      onComplete: () => {
        rope.destroy();
        hook.destroy();
      },
    });
  }

  // ===== I19：抓钩（设计 1.1 §5.6）=====

  /** 玩家碰撞体相对脚点的偏移（Arcade body 左上角减去精灵脚点）。 */
  private playerBodyBox(): GrappleBodyBox {
    const player = this.playerSprite;
    const body = player?.body as Phaser.Physics.Arcade.Body | null | undefined;
    if (!player || !body) return { left: -6, top: -6, width: 12, height: 12 };
    return { left: body.x - player.x, top: body.y - player.y, width: body.width, height: body.height };
  }

  /** 完整碰撞体覆盖的每一格都可行走（墙/未结冰深水/越界都不行）。 */
  private isBodyStandable(foot: Vector2, box: GrappleBodyBox): boolean {
    const grid = this.grid;
    if (!grid) return false;
    const left = foot.x + box.left;
    const top = foot.y + box.top;
    const right = left + box.width;
    const bottom = top + box.height;
    if (left < 0 || top < 0 || right > grid.widthTiles * TILE_SIZE || bottom > grid.heightTiles * TILE_SIZE) return false;
    for (let y = tileIndexOf(top); y <= tileIndexOf(bottom - 0.001); y += 1) {
      for (let x = tileIndexOf(left); x <= tileIndexOf(right - 0.001); x += 1) {
        const walkable = this.surfaceGrid ? this.surfaceGrid.isWalkable(x, y) : grid.isWalkable(x, y);
        if (!walkable) return false;
      }
    }
    return true;
  }

  /** 抓钩候选：可移动且可抓的道具（拉道具）、固定机关与锚点（当地形拉玩家）；不含敌人与玩家。 */
  private resolveGrappleFor(definition: ItemDefinition, aim: Vector2): GrappleResult {
    const player = this.playerSprite;
    const origin = player ? { x: player.x, y: player.y } : { x: 0, y: 0 };
    if (!player) return { kind: 'fail', reason: 'invalid_aim', hitPoint: origin };
    const range = definition.use.range_px ?? GRAPPLE_CONFIG.fallbackRangePx;
    const candidates: GrappleCandidate[] = [];
    for (const runtime of this.itemRuntimes) {
      if (!runtime.sprite.active || runtime.height.airborne || runtime.captured || runtime.pull) continue;
      const position = { x: runtime.sprite.x, y: runtime.sprite.y };
      if (this.isFixedRuntime(runtime)) {
        candidates.push({ id: runtime.id, ...position, radiusPx: runtime.radiusPx, movable: false });
      } else if (runtime.definition.capabilities.grappleable === true) {
        candidates.push({ id: runtime.id, ...position, radiusPx: runtime.radiusPx, movable: true });
      }
    }
    for (const state of this.interactionWorld?.objects ?? []) {
      if (state.definition.capabilities.grapple_anchor !== true) continue;
      candidates.push({
        id: `${state.definition.id}@${state.x},${state.y}`,
        x: state.x,
        y: state.y,
        radiusPx: TILE_SIZE / 2 - 1,
        movable: false,
      });
    }
    const body = this.playerBodyBox();
    const wallSource = this.wallSource;
    return resolveGrapple(origin, aim, range, candidates, body, {
      raycast: (start, direction, maxLength) =>
        wallSource ? raycastWalls(wallSource, start, direction, maxLength) : { distance: maxLength, blocked: false },
      isStandable: (foot) => this.isBodyStandable(foot, body),
      isItemSpot: (point) =>
        this.physics.world.bounds.contains(point.x, point.y) && this.terrainStateAt(point.x, point.y) === 'open',
    });
  }

  /** 执行已复查的抓钩结果：拉道具到身前，或把玩家沿射线拉到墙前安全点；路径上被墙挡住即提前停止。 */
  private executeGrapple(definition: ItemDefinition, result: GrappleResult): void {
    const player = this.playerSprite;
    const world = this.interactionWorld;
    if (!player || !world || result.kind === 'fail') return;
    const origin = { x: player.x, y: player.y };
    const aim = normalizeAimVector(result.hitPoint.x - origin.x, result.hitPoint.y - origin.y) ?? { x: 1, y: 0 };
    this.showTetherRope(muzzlePoint(origin, aim), result.hitPoint);
    const force = Number(definition.payload?.tether_force ?? 800);
    const source = itemInteractionEntity(definition, origin.x, origin.y, definition.payload, {
      id: `tether-${this.worldNow}`,
      tags: [...definition.tags, 'tether_source'],
    });
    let targetEntity: InteractionEntity;
    let hookAt: Vector2;
    if (result.kind === 'item') {
      const target = this.itemRuntimes.find((entry) => entry.id === result.targetId);
      if (!target) return;
      targetEntity = this.runtimeEntity(target);
      hookAt = { x: target.sprite.x, y: target.sprite.y };
      this.wakeItem(target);
      target.sprite.setVelocity(0, 0);
      target.throwTarget = null;
      target.pull = { target: { ...result.destination }, untilMs: this.worldNow + GRAPPLE_CONFIG.maxPullMs };
    } else {
      targetEntity = actorInteractionEntity(result.anchorId ?? 'terrain', result.hitPoint.x, result.hitPoint.y, {
        tags: ['anchor'],
        attributes: { 'physical.anchored': true },
      });
      hookAt = { ...result.destination };
      this.playerPull = {
        target: { ...result.destination },
        untilMs: this.worldNow + GRAPPLE_CONFIG.maxPullMs,
        startedAtMs: this.worldNow,
      };
    }
    const effect = world.tetherTo(source, targetEntity, force);
    const round = (point: Vector2) => ({ x: Math.round(point.x), y: Math.round(point.y) });
    this.lastTether = {
      itemId: definition.id,
      at: this.worldNow,
      hit: true,
      kind: result.kind,
      targetId: result.kind === 'item' ? result.targetId : result.anchorId,
      from: round(origin),
      hitPoint: round(result.hitPoint),
      hitDistance: Math.round(result.hitDistance),
      destination: round(result.destination),
      ruleIds: effect.ruleIds,
      designRuleIds: effect.designRuleIds,
      remaining: this.dropTetherHook(definition, hookAt),
    };
    this.registry.set('scene.lastTether', this.lastTether);
  }

  /**
   * 抓钩与保龄球/磁铁走同一套 recoverable 口径：用一次扣一个，钩头留在场上成为可拾取实例（D37）。
   * 钩头放在可行走处（拉玩家时在玩家落点，拉道具时在道具原位置），不会塞进墙里。
   */
  private dropTetherHook(definition: ItemDefinition, at: Vector2): number {
    this.spawnItemRuntime(definition, at, { x: 0, y: 0 }, 0, { placed: true });
    this.consumeOnUse(definition.id);
    return this.runState.inventory.quantityOf(definition.id);
  }

  /** 被抓钩拉动的道具：朝终点匀速移动（Arcade 积分、与墙碰撞），到达/超时/被挡即停稳。 */
  private updateItemPull(runtime: ItemRuntime, deltaMs: number): void {
    const pull = runtime.pull;
    if (!pull) return;
    const sprite = runtime.sprite;
    const body = sprite.body as Phaser.Physics.Arcade.Body | null;
    const dx = pull.target.x - sprite.x;
    const dy = pull.target.y - sprite.y;
    const distance = Math.hypot(dx, dy);
    const step = (GRAPPLE_CONFIG.pullSpeed * Math.max(0, deltaMs)) / 1000;
    const arrived = distance <= Math.max(1, step);
    const blocked = body ? !body.blocked.none : false;
    if (arrived || blocked || this.worldNow >= pull.untilMs) {
      if (arrived) this.teleportBody(sprite, pull.target.x, pull.target.y);
      sprite.setVelocity(0, 0);
      runtime.pull = null;
      this.settleItem(runtime, { x: sprite.x, y: sprite.y });
      this.registry.set('scene.lastPullEnd', {
        who: 'item',
        runtimeId: runtime.id,
        itemId: runtime.definition.id,
        arrived,
        blocked,
        at: this.worldNow,
        x: Math.round(sprite.x),
        y: Math.round(sprite.y),
      });
      return;
    }
    // 接近终点时限速到「一个 60Hz 物理步正好到达」，减少冲过终点。
    const speed = Math.min(GRAPPLE_CONFIG.pullSpeed, distance * 60);
    sprite.setVelocity((dx / distance) * speed, (dy / distance) * speed);
  }

  /** 玩家被拉向墙前安全点：覆盖本帧输入速度；被墙挡住或超时提前停止，不瞬移穿墙。 */
  private updatePlayerPull(deltaMs: number): void {
    const pull = this.playerPull;
    const player = this.playerSprite;
    const body = player?.body as Phaser.Physics.Arcade.Body | null | undefined;
    if (!pull || !player || !body) return;
    const dx = pull.target.x - player.x;
    const dy = pull.target.y - player.y;
    const distance = Math.hypot(dx, dy);
    const step = (GRAPPLE_CONFIG.pullSpeed * Math.max(0, deltaMs)) / 1000;
    const arrived = distance <= Math.max(1, step);
    const blocked = this.worldNow - pull.startedAtMs > 50 && !body.blocked.none;
    if (arrived || blocked || this.worldNow >= pull.untilMs) {
      if (arrived) this.teleportBody(player, pull.target.x, pull.target.y);
      else body.setVelocity(0, 0);
      this.playerPull = null;
      this.registry.set('scene.lastPullEnd', {
        who: 'player',
        arrived,
        blocked,
        at: this.worldNow,
        x: Math.round(player.x),
        y: Math.round(player.y),
        target: { x: Math.round(pull.target.x), y: Math.round(pull.target.y) },
      });
      return;
    }
    const speed = Math.min(GRAPPLE_CONFIG.pullSpeed, distance * 60);
    body.setVelocity((dx / distance) * speed, (dy / distance) * speed);
  }

  private weaponEntity(weapon: WeaponDefinition, x: number, y: number): InteractionEntity {
    return actorInteractionEntity(`weapon-${weapon.id}`, x, y, {
      tags: ['weapon', 'impact_source'],
      attributes: {},
    });
  }

  private combatTargetEntity(target: CombatTarget): InteractionEntity {
    const enemy = this.enemies.find((entry) => entry.target === target);
    if (enemy) return this.enemyEntity(enemy);
    if (this.boss?.target === target) {
      const definition = this.boss.definition;
      const status = this.statusOf(target.id);
      const states: Record<string, string> = {};
      if (this.worldNow < status.frozenUntilMs) states['thermal'] = 'frozen';
      if (this.worldNow < status.slowedUntilMs) states['movement_modifier'] = 'slowed';
      return actorInteractionEntity(target.id, target.x, target.y, {
        tags: [...definition.tags, 'enemy', 'living', 'pushable'],
        capabilities: { ...definition.capabilities, pushable: true },
        states,
        attributes: {
          'physical.mass': definition.physical.mass,
          'physical.anchored': definition.physical.anchored,
          'elemental.heat_capacity': definition.elemental.heat_capacity,
          'elemental.heat_retention': definition.elemental.heat_retention,
        },
      });
    }
    return actorInteractionEntity(target.id, target.x, target.y, {
      tags: ['enemy', 'living', 'pushable'],
      capabilities: { pushable: true },
      attributes: {
        'physical.mass': 2,
        'physical.anchored': false,
        'elemental.heat_capacity': 1,
        'elemental.heat_retention': 0.8,
      },
    });
  }

  /**
   * 子弹命中道具（overlap 或 updateProjectiles 的扫掠）：已武装炸弹被触发；投射器按子弹传播方向拨向（I18）；
   * 其余可移动道具按武器冲量被推动并重新滚停（I20/I38）。只命中有实体的道具时才消耗子弹。
   */
  private handleProjectileItem(
    projectile: Phaser.Physics.Arcade.Image,
    itemSprite: Phaser.Physics.Arcade.Image,
  ): void {
    if (!projectile.active) return;
    const runtime = this.runtimeOf(itemSprite);
    if (!runtime || this.passesOverActors(runtime)) return;
    const bulletBody = projectile.body as Phaser.Physics.Arcade.Body | null;
    const direction = bulletBody ? normalizeAimVector(bulletBody.velocity.x, bulletBody.velocity.y) : null;
    const weaponId = (projectile.getData('weaponId') as string | undefined) ?? null;
    const weapon = weaponId ? WEAPON_CATALOG.get(weaponId) : undefined;
    if (runtime.definition.tags.includes('detonatable') && runtime.armed) {
      this.activateBomb(runtime, 'impact_source');
      this.destroyProjectile(projectile);
      return;
    }
    if (!direction) return;
    const hitPoint = { x: projectile.x, y: projectile.y };
    if (runtime.definition.capabilities.rotatable === true && this.isFixedRuntime(runtime)) {
      if (this.rotateLauncherByAttack(runtime, direction, hitPoint, 'projectile_hit', weaponId)) {
        this.destroyProjectile(projectile);
      }
      return;
    }
    if (weapon && this.pushItemByWeapon(runtime, weapon, direction, 'projectile')) this.destroyProjectile(projectile);
  }

  /**
   * I20 / 设计 1.1 §5.3：手枪子弹与刀对可移动道具施加冲量（R11，impact_source → pushable）。
   * 冲量 = 武器 attack.impulse × BALL_CONFIG.weaponItemImpulseScale；固定机关/被锁定道具不动。
   */
  private pushItemByWeapon(
    runtime: ItemRuntime,
    weapon: WeaponDefinition,
    direction: Vector2,
    kind: 'projectile' | 'melee',
  ): boolean {
    const impulse = weapon.attack.impulse * BALL_CONFIG.weaponItemImpulseScale;
    if (!(impulse > 0)) return false;
    const target = this.runtimeEntity(runtime);
    const effect = resolveActorRuleEffects(
      'force_applied',
      this.weaponEntity(weapon, runtime.sprite.x, runtime.sprite.y),
      target,
      { impulse, mass: runtime.definition.physical.mass, direction },
    );
    if (!effect.designRuleIds.includes('R11') || effect.impulse <= 0) return false;
    const speed = effect.impulse / Math.max(1, runtime.definition.physical.mass);
    const before = this.itemSpeed(runtime.sprite);
    if (!this.pushItem(runtime, direction.x * speed, direction.y * speed)) return false;
    this.registry.set('scene.lastWeaponPush', {
      weaponId: weapon.id,
      kind,
      runtimeId: runtime.id,
      itemId: runtime.definition.id,
      at: this.worldNow,
      impulse: Math.round(effect.impulse),
      deltaSpeed: Math.round(speed),
      speedBefore: Math.round(before),
      speedAfter: Math.round(this.itemSpeed(runtime.sprite)),
      direction: { x: Math.round(direction.x * 100) / 100, y: Math.round(direction.y * 100) / 100 },
      ruleIds: effect.ruleIds,
    });
    return true;
  }

  private applyItemContact(runtime: ItemRuntime): void {
    const world = this.interactionWorld;
    if (!world) return;
    const source = this.runtimeEntity(runtime);
    const speed =
      (runtime.sprite.body as Phaser.Physics.Arcade.Body | null)?.velocity.length() ?? 0;
    for (const state of world.objects) {
      const distance = Math.hypot(state.x - runtime.sprite.x, state.y - runtime.sprite.y);
      if (distance > THROW_HIT_RADIUS) continue;
      if (
        !this.itemContactGate.tryStart(
          `${runtime.id}:${state.definition.id}@${state.x},${state.y}`,
          this.worldNow,
          300,
        )
      ) {
        continue;
      }
      // I03：携热接触闭环——热只在携热物与对象之间转移，转移量从来源扣除（R28/R02）。
      if (runtime.definition.capabilities.heat_carrier) {
        const exchange = world.exchangeCarrierHeat(
          source,
          runtime.surfaceHeat,
          runtime.definition.elemental.heat_retention,
          state,
          Number(runtime.definition.payload?.surface_heat_max ?? 100),
        );
        if (exchange.transferred !== 0) {
          runtime.surfaceHeat = exchange.surfaceHeat;
          this.lastContact = {
            itemId: runtime.definition.id,
            objectId: state.definition.id,
            at: this.worldNow,
            transferred: Math.round(exchange.transferred * 10) / 10,
            carriedHeat: Math.round(runtime.surfaceHeat * 10) / 10,
            objectTemperature: Math.round(state.temperature * 10) / 10,
            ignited: exchange.ignited,
            ruleIds: exchange.ruleIds,
          };
          this.registry.set('scene.lastContact', this.lastContact);
          if (exchange.ignited) this.refreshSandboxVisuals();
        }
      }
      // 其余接触规则（R10 滚动扰散火焰等）；热已在上面结算，这里不再携带热量，避免重复加热。
      const result = world.applyContactToState(
        source,
        state,
        'collision',
        {
          heat: 0,
          impulse: speed * runtime.definition.physical.mass,
          mass: runtime.definition.physical.mass,
          speed,
          direction: runtime.direction,
        },
      );
      if (result.ignited || result.extinguished) {
        this.refreshSandboxVisuals();
        this.lastContact = {
          itemId: runtime.definition.id,
          objectId: state.definition.id,
          at: this.worldNow,
          ignited: result.ignited,
          extinguished: result.extinguished,
          wet: result.wet,
        };
        this.registry.set('scene.lastContact', this.lastContact);
      }
    }
  }

  /** I06：伪高度超过净空的空中道具从角色头顶越过，不做地面接触结算。 */
  private passesOverActors(runtime: ItemRuntime): boolean {
    return runtime.height.airborne && runtime.height.height > INTERACTION_PLACEHOLDERS.airborneActorClearancePx;
  }

  private consumeLauncherDamageBonus(runtime: ItemRuntime, effect: ActorRuleEffect): number {
    const bonus = runtime.launcherDamageBonus;
    if (bonus <= 0) return 0;
    runtime.launcherDamageBonus = 0;
    effect.damage += bonus;
    effect.damageByKind.impact = (effect.damageByKind.impact ?? 0) + bonus;
    return bonus;
  }

  /**
   * 运动道具撞到玩家：与撞敌人同一套 §6.1 冲击模型与 R11 规则（统一友伤接口），
   * 接近速度为 0（例如刚从玩家手里飞出、正在远离）时不算撞击。
   */
  private handleItemPlayer(itemSprite: Phaser.Physics.Arcade.Image): void {
    const player = this.playerSprite;
    const world = this.interactionWorld;
    if (!player || !world || !this.runState.health.alive) return;
    const runtimeId = itemSprite.getData('runtimeId') as string | undefined;
    const runtime = this.itemRuntimes.find((entry) => entry.id === runtimeId);
    if (!runtime || runtime.placed || this.isFragile(runtime.definition)) return;
    if (this.passesOverActors(runtime)) return;
    // I19：被抓钩拉向玩家的道具不是攻击，不与玩家结算撞击（实测曾在多物理步的帧里冲过终点撞伤玩家）。
    if (runtime.pull) return;
    if (runtime.ownerGrace) {
      // 还没离开出手点：不与投掷者结算；离开后（例如反弹回来）才按正常碰撞处理。
      const travelled = Math.hypot(runtime.sprite.x - runtime.origin.x, runtime.sprite.y - runtime.origin.y);
      if (travelled < THROW_OWNER_GRACE_PX) return;
      runtime.ownerGrace = false;
    }
    const playerEntity = this.playerEntity();
    if (!playerEntity) return;
    // 角色由输入直接控制（设计 §6：不新增角色惯性），自身走动速度不计入撞击能量：
    // 只有道具自己撞上来才算，避免玩家走进慢滚的球反而受伤（工程口径，待实玩确认）。
    const impact = this.impactBetween(
      runtime,
      { x: player.x, y: player.y },
      { x: 0, y: 0 },
      requirePlayer().physical.mass,
      requirePlayer().physical.restitution,
    );
    if (!impact || impact.approachSpeed < INTERACTION_PLACEHOLDERS.springMinSourceSpeed) return;
    // I21：斥力球撞玩家同样不触发斥力，只按 R11 碰撞（collisionEntity）。
    const effect = resolveActorRuleEffects(
      'collision',
      this.collisionEntity(runtime),
      playerEntity,
      {
        mass: impact.effectiveMass,
        speed: impact.approachSpeed,
        impulse: impact.impulse,
        direction: impact.normal,
      },
      { limiter: world.limiter, nowMs: this.worldNow },
    );
    if (effect.ruleIds.length === 0) return;
    const launcherBonus = this.consumeLauncherDamageBonus(runtime, effect);
    this.applyActorEffects([effect]);
    const body = runtime.sprite.body as Phaser.Physics.Arcade.Body | null;
    const mass = Math.max(0.0001, runtime.definition.physical.mass);
    if (body) {
      body.velocity.x -= (impact.normal.x * effect.impulse) / mass;
      body.velocity.y -= (impact.normal.y * effect.impulse) / mass;
    }
    this.registry.set('scene.lastItemCollision', {
      at: this.worldNow,
      sourceId: runtime.id,
      targetId: 'player',
      approachSpeed: Math.round(impact.approachSpeed),
      effectiveMass: impact.effectiveMass,
      impulse: Math.round(effect.impulse),
      damage: effect.damage,
      launcherBonus,
      ruleIds: effect.ruleIds,
      designRuleIds: effect.designRuleIds,
    });
  }

  private handleItemTarget(
    itemSprite: Phaser.Physics.Arcade.Image,
    target: CombatTarget,
  ): void {
    if (!target.alive) return;
    const world = this.interactionWorld;
    const runtimeId = itemSprite.getData('runtimeId') as string | undefined;
    if (!runtimeId || !world) return;
    const runtime = this.itemRuntimes.find((entry) => entry.id === runtimeId);
    if (!runtime || runtime.placed) return;
    if (this.passesOverActors(runtime)) return;
    // I19：拉拽中的道具不当作撞击物（避免「抓钩拉球」变成高速撞击攻击）。
    if (runtime.pull) return;
    const body = runtime.sprite.body as Phaser.Physics.Arcade.Body | null;
    const center = { x: target.x, y: target.y };
    if (this.isFragile(runtime.definition)) {
      this.burstItem(runtime, 'projectile_hit', center);
      return;
    }
    const targetEntity = this.combatTargetEntity(target);
    const anchored = targetEntity.attributes['physical.anchored'] === true;
    // 与玩家同口径：敌人由行为脑直接驱动，自身移动速度不计入撞击能量。
    const impact = this.impactBetween(
      runtime,
      center,
      { x: 0, y: 0 },
      anchored ? null : Number(targetEntity.attributes['physical.mass'] ?? 1),
      0,
    );
    // 分离/擦过（vn 低于门槛）不算正面撞击。
    if (!impact || impact.approachSpeed < INTERACTION_PLACEHOLDERS.springMinSourceSpeed) return;
    // I21 / 设计 1.1 §5.5：斥力球撞敌人/靶子不触发斥力（旧代码在这里当场起爆），
    // 与保龄球一样按 R11 碰撞反弹（collisionEntity 去掉 repulsion_source），停稳才单次释放。
    const effect = resolveActorRuleEffects(
      'collision',
      this.collisionEntity(runtime),
      targetEntity,
      {
        mass: impact.effectiveMass,
        speed: impact.approachSpeed,
        impulse: impact.impulse,
        direction: impact.normal,
      },
      { limiter: world.limiter, nowMs: this.worldNow },
    );
    // 同一接触对在冷却内不重复结算（R11 contact_pair_cooldown）。
    if (effect.ruleIds.length === 0) return;
    const launcherBonus = this.consumeLauncherDamageBonus(runtime, effect);
    this.applyActorEffects([effect]);
    // M6：甲虫俯冲中撞到质量 ≥ crashMinItemMass 的场上道具——翻倒（与碰撞伤害/冲量结算并行，不互相替代；
    // 撞到炸弹仍按上面已走的现有冲击规则可能引爆）。
    const crashEnemy = this.enemies.find((entry) => entry.target === target);
    if (crashEnemy?.config.id === 'glow_beetle' && crashEnemy.brain && crashEnemy.behavior) {
      const itemMass = runtime.definition.physical.mass;
      if (crashStunDecision(crashEnemy.behavior.action, false, itemMass, ENEMY_WEAKNESS_CONFIG.glow_beetle.crashMinItemMass)) {
        crashEnemy.brain.stun(ENEMY_WEAKNESS_CONFIG.glow_beetle.stunMs);
        this.registry.set('scene.lastCrashStun', { targetId: target.id, cause: 'item', itemId: runtime.definition.id, itemMass, at: this.worldNow });
        this.spawnEffect(IMPACT_SPARK_TEXTURE, { x: target.x, y: target.y }, { sizePx: 28 });
      }
    }
    if (body) {
      // 冲量与伤害分开：道具按 J/m1 沿法线反向减速/反弹。
      const mass = Math.max(0.0001, runtime.definition.physical.mass);
      body.velocity.x -= (impact.normal.x * effect.impulse) / mass;
      body.velocity.y -= (impact.normal.y * effect.impulse) / mass;
    }
    this.registry.set('scene.lastItemCollision', {
      at: this.worldNow,
      sourceId: runtime.id,
      targetId: target.id,
      approachSpeed: Math.round(impact.approachSpeed),
      effectiveMass: Math.round(impact.effectiveMass * 100) / 100,
      impulse: Math.round(effect.impulse),
      damage: Math.round(effect.damage * 10) / 10,
      launcherBonus,
      ruleIds: effect.ruleIds,
      designRuleIds: effect.designRuleIds,
    });
  }

  /** 爆发特效按交付素材播帧；没有任何匹配特效时才回退成程序圆环。 */
  private spawnAreaBurst(center: Vector2, radiusPx: number, definition: ItemDefinition): void {
    if (radiusPx <= 0) return;
    const texture = burstTextureFor(definition.tags);
    const at = { x: center.x, y: center.y };
    if (texture) {
      const textureScale = texture === EXPLOSION_TEXTURE ? EFFECT_VISUAL_CONFIG.explosionDiameterScale : 1;
      this.spawnEffect(texture, at, {
        depth: PLACED_OVERLAY_DEPTH,
        sizePx: Math.max(32, radiusPx * 2)
          * EFFECT_VISUAL_CONFIG.areaBurstDiameterScale
          * textureScale,
        durationMs: definition.tags.includes('cold_source')
          ? EFFECT_VISUAL_CONFIG.coldBurstDurationMs
          : undefined,
      });
      return;
    }
    const color = 0xd8d8d8;
    const circle = this.add
      .circle(center.x, center.y, radiusPx, color, 0.28)
      .setDepth(PLACED_OVERLAY_DEPTH)
      .setStrokeStyle(2, color, 0.9);
    this.tweens.add({
      targets: circle,
      alpha: 0,
      duration: AREA_BURST_FADE_MS,
      onComplete: () => circle.destroy(),
    });
  }

  private applySurfaceChanges(changes: readonly SurfaceChange[]): void {
    const blockers = this.terrainLayer?.blockerByTile;
    for (const change of changes) {
      const blocker = blockers?.get(`${change.x},${change.y}`);
      const body = blocker?.body as Phaser.Physics.Arcade.StaticBody | null | undefined;
      if (body) body.enable = change.state === 'melted';
    }
    this.drawSurfaceOverlay();
  }

  private drawSurfaceOverlay(): void {
    const graphics = this.surfaceGraphics;
    const oilGraphics = this.oilGraphics;
    const surface = this.surfaceGrid;
    if (!graphics || !surface) return;
    graphics.clear();
    oilGraphics?.clear();
    if (oilGraphics) {
      for (const cell of surface.oilTiles) {
        // M3：着火格用更亮的橙红色区分未燃烧的油面（程序化 Graphics 叠加，不新画美术素材）。
        const burning = this.oilFireField.isBurning(cell.x, cell.y);
        oilGraphics.fillStyle(burning ? 0xff6a1a : 0x3b2f1f, burning ? 0.75 : 0.55);
        oilGraphics.fillRect(
          cell.x * TILE_SIZE,
          cell.y * TILE_SIZE,
          TILE_SIZE,
          TILE_SIZE,
        );
      }
    }
    // 1.2：水面 shader 自己画冰（含冻结/解冻过渡）；Canvas 回退没有 shader 时仍画旧的冰面方块。
    for (const cell of this.waterSurface ? [] : surface.frozenTiles) {
      const left = cell.x * TILE_SIZE;
      const top = cell.y * TILE_SIZE;
      graphics.fillStyle(0xbfe9ff, 0.72);
      graphics.fillRect(left, top, TILE_SIZE, TILE_SIZE);
      graphics.lineStyle(1, 0xe8fbff, 0.9);
      graphics.strokeRect(left + 0.5, top + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
    }
    for (const state of this.interactionWorld?.objects ?? []) {
      if (!state.burning) continue;
      graphics.fillStyle(0xff8a3d, 0.9);
      graphics.fillCircle(state.x, state.y - 12, 5);
      graphics.fillStyle(0xffd166, 0.9);
      graphics.fillCircle(state.x, state.y - 16, 3);
    }
  }

  private refreshSandboxVisuals(): void {
    const world = this.interactionWorld;
    if (!world) return;
    for (const state of world.objects) {
      const states = world.objects.filter((candidate) => candidate.definition.id === state.definition.id);
      const index = states.indexOf(state);
      const sprite = this.sandboxSprites.get(state.definition.id)?.[index];
      if (!sprite) continue;
      if (state.burning) {
        sprite.setTint(0xffb066);
      } else if (state.charred) {
        sprite.setTint(0x4b4b4b);
      } else {
        sprite.clearTint();
      }
    }
    this.drawSurfaceOverlay();
  }

  private updateContactTicks(): void {
    const actors: InteractionEntity[] = [];
    const player = this.playerEntity();
    if (player) actors.push(player);
    for (const enemy of this.enemies) {
      if (enemy.target.alive) actors.push(this.enemyEntity(enemy));
    }
    if (this.boss?.target.alive) actors.push(this.combatTargetEntity(this.boss.target));
    const contacts: object[] = [];
    for (const actor of actors) {
      const surface = this.surfaceEntityAt(actor.position.x, actor.position.y);
      if (!surface) continue;
      const effect = resolveActorRuleEffects('contact_tick', surface, actor, {
        frictionMultiplier: this.surfaceGrid?.frictionAt(
          tileIndexOf(actor.position.x),
          tileIndexOf(actor.position.y),
        ) ?? 1,
      });
      if (!effect.designRuleIds.includes('R13')) continue;
      contacts.push({
        targetId: actor.id,
        surface: surface.tags[0],
        frictionMultiplier: effect.frictionMultiplier ?? 1,
        ruleIds: effect.ruleIds,
        designRuleIds: effect.designRuleIds,
      });
    }
    this.registry.set('scene.surfaceContacts', contacts);
  }

  /**
   * M3：任何活跃火区（火瓶火区；爆炸/燃烧物另在各自触发点一次性调用同一套 ignite）接触到有油的格，该格着火。
   * 只做"点燃判定"，不算伤害——伤害仍走 updateFireHazard 的 FireHazardGate（见下方 hazardZones 合并）。
   */
  private igniteOilFromFireZones(zones: readonly FireZone[]): void {
    const surface = this.surfaceGrid;
    if (!surface || zones.length === 0) return;
    for (const zone of zones) {
      this.igniteOilAt({ x: zone.x, y: zone.y }, zone.radiusPx, `fire:${zone.id}`);
    }
  }

  /** M10：目标是否站在湿地或浅水上（供冻结延长判定复用，§3 M10 规则 2）。 */
  private isWetOrShallowAt(x: number, y: number): boolean {
    const surface = this.surfaceGrid;
    if (!surface) return false;
    const tx = tileIndexOf(x);
    const ty = tileIndexOf(y);
    return surface.isWetAt(tx, ty) || surface.isShallowWaterAt(tx, ty);
  }

  /** M3：共用的"半径内有油就点燃"判定，供火区 tick 与爆炸/后续燃烧物（M9）一次性调用复用。 */
  private igniteOilAt(center: { x: number; y: number }, radiusPx: number, eventId: string): void {
    const surface = this.surfaceGrid;
    if (!surface) return;
    const tiles = surface.walkableTilesInRadius(center, radiusPx);
    for (const tile of tiles) {
      if (surface.isWaterAt(tile.x, tile.y)) continue;
      if (surface.oilAmountAt(tile.x, tile.y) <= 0) continue;
      this.oilFireField.ignite(surface, tile.x, tile.y, this.worldNow, eventId);
    }
  }

  /** M3：推进油面燃烧蔓延/消耗，并处理渗油岩缝的周期性回填。 */
  private updateOilFire(deltaMs: number): void {
    const surface = this.surfaceGrid;
    if (!surface) return;
    // 水域不燃；湿地格上的油洼着火燃烧减半（burnOilPerSecond × oilOnWetBurnScale）。
    this.oilFireField.tick(
      surface,
      this.worldNow,
      deltaMs,
      (x, y) => (surface.isWetAt(x, y) ? ECOLOGY_REACTION_CONFIG.wetland.oilOnWetBurnScale : 1),
      (x, y) => !surface.isWaterAt(x, y),
    );
    this.updateOilSeep();
  }

  /** M3 §3 规则 1：油洼烧完/被吸干后，每 seepIntervalMs 给本片已消耗的格回填一些油，回填总量有上限。 */
  private updateOilSeep(): void {
    const surface = this.surfaceGrid;
    if (!surface || this.oilPools.length === 0) return;
    const cfg = ECOLOGY_REACTION_CONFIG.oilFire;
    for (const pool of this.oilPools) {
      if (pool.totalSeeped >= cfg.seepMaxTotal) continue;
      if (this.worldNow - pool.lastSeepAtMs < cfg.seepIntervalMs) continue;
      pool.lastSeepAtMs = this.worldNow;
      let added = 0;
      for (const cell of pool.cells) {
        if (pool.totalSeeped + added >= cfg.seepMaxTotal) break;
        if (surface.oilAmountAt(cell.x, cell.y) >= cfg.seedOilPerTile) continue;
        const amount = Math.min(cfg.seepAmountPerTile, cfg.seepMaxTotal - pool.totalSeeped - added);
        if (amount <= 0) continue;
        surface.seedOilAt([cell], amount);
        added += amount;
      }
      pool.totalSeeped += added;
    }
  }

  /**
   * M9（玩法与生态升级提案 §3 M9）：物体间火势蔓延——不新开点燃入口，每 tick 把
   * InteractionWorld.objects 里刚变成 burning==true 的对象（不管是火瓶、爆炸、油火蔓延到旁边的藤蔓，
   * 哪条既有通路点着的）纳入 objectFireSpread 追踪，再推进一次蔓延；真正点燃用直接写
   * state.burning=true（和 world.tick 现有的燃料消耗/烧焦分支共用同一套字段，不走规则引擎）。
   */
  private updateObjectFireSpread(): void {
    const world = this.interactionWorld;
    if (!world) return;
    const objects = world.objects;
    if (objects.length === 0) return;
    const snapshots: FlammableObjectSnapshot[] = objects.map((state, id) => ({
      id,
      x: state.x,
      y: state.y,
      flammable: state.definition.tags.includes('flammable') && state.definition.elemental.flammability > 0,
      burning: state.burning,
      charred: state.charred,
      wet: state.wetness > 0,
    }));
    for (const snap of snapshots) {
      if (snap.burning && !this.objectFireSpread.isTracked(snap.id)) {
        this.objectFireSpread.track(snap.id, this.worldNow, `objectfire_${snap.id}`);
      }
    }
    this.objectFireSpread.tick(this.worldNow, snapshots, (id) => {
      const state = objects[id];
      if (!state || state.burning || state.charred || state.frozen) return false;
      state.burning = true;
      state.frozen = false;
      state.burningElapsedMs = 0;
      state.fuelRemaining = Math.max(state.fuelRemaining, state.oilAmount);
      return true;
    });
  }

  private updateInteractions(deltaMs: number): void {
    const world = this.interactionWorld;
    const surface = this.surfaceGrid;
    if (!world || !surface) return;
    const tick = world.tick(deltaMs, this.worldNow, this.playerTile());
    if (tick.iceChanges.length > 0) this.applySurfaceChanges(tick.iceChanges);
    if (tick.charred.length > 0) this.refreshSandboxVisuals();
    this.igniteOilFromFireZones(world.fireZones);
    this.updateOilFire(deltaMs);
    this.updateObjectFireSpread();
    this.checkDeepWaterTrap();
    this.updateAreaZones();
    this.updateItems(deltaMs);
    this.updateSteam();
    this.updateContactTicks();
    this.drawSurfaceOverlay();
    this.syncInteractionState();
  }

  private playerTile(): { x: number; y: number } | undefined {
    const player = this.playerSprite;
    if (!player) return undefined;
    return { x: tileIndexOf(player.x), y: tileIndexOf(player.y) };
  }

  /**
   * 兜底保护，不修正 SurfaceGrid/InteractionWorld 的冻结通用算法：
   * `expire()` 的 protectedTile 只保护玩家脚下这一格不融化——如果深水区域一次性冻了一片冰，
   * 冰同时到期时玩家脚下那格被保护住，但四周格子瞬间变回深水（不可走，等同被 Arcade 碰撞体挡死），
   * 玩家会被困在这一格「冰坑」里走不出去（冰本身因为一直被保护也永远不会消失，等于软锁）。
   * 这里只检测「玩家当前所在格仍可走，但完全是靠冰保护 + 四周全部不可走」这一种异常，
   * 不处理正常玩法里玩家在可走地形间穿行的情况（地图生成时已保证可达性，不会误伤）。
   */
  private checkDeepWaterTrap(): void {
    if (!this.runState.health.alive) return;
    if (this.worldNow - this.lastDeepWaterTrapAtMs < DEEP_WATER_TRAP_COOLDOWN_MS) return;
    const surface = this.surfaceGrid;
    const grid = this.grid;
    const tile = this.playerTile();
    if (!surface || !grid || !tile) return;
    if (!this.isPlayerIsolatedByMeltedDeepWater(tile)) return;
    const target = this.findNearestWalkableTile(tile);
    if (!target) return;
    this.lastDeepWaterTrapAtMs = this.worldNow;
    this.damagePlayer(DEEP_WATER_TRAP_DAMAGE);
    const sprite = this.playerSprite;
    if (sprite) {
      this.teleportBody(sprite, (target.x + 0.5) * TILE_SIZE, (target.y + 0.5) * TILE_SIZE);
    }
    this.registry.set('scene.lastDeepWaterTrap', {
      atMs: this.worldNow,
      fromTile: tile,
      toTile: target,
      damage: DEEP_WATER_TRAP_DAMAGE,
    });
  }

  /** 当前格本身不可走（极端兜底），或当前格只靠冰保护但四周四格全部不可走——判定为被困。 */
  private isPlayerIsolatedByMeltedDeepWater(tile: { x: number; y: number }): boolean {
    const surface = this.surfaceGrid;
    if (!surface) return false;
    if (!surface.isWalkable(tile.x, tile.y)) return true;
    if (!surface.iceAt(tile.x, tile.y)) return false;
    const neighbors = [
      { x: tile.x + 1, y: tile.y },
      { x: tile.x - 1, y: tile.y },
      { x: tile.x, y: tile.y + 1 },
      { x: tile.x, y: tile.y - 1 },
    ];
    return neighbors.every((neighbor) => !surface.isWalkable(neighbor.x, neighbor.y));
  }

  /**
   * 从 start 开始做一次不受「可走」限制的 BFS（可以穿过深水格搜索，只是不能把它当目的地以外的终点），
   * 找到最近的一个 SurfaceGrid.isWalkable 为真的格子。地图点数有限，BFS 足够快，不需要完整寻路。
   */
  private findNearestWalkableTile(start: { x: number; y: number }): { x: number; y: number } | null {
    const grid = this.grid;
    const surface = this.surfaceGrid;
    if (!grid || !surface) return null;
    const visited = new Set<string>([`${start.x},${start.y}`]);
    const queue: Array<{ x: number; y: number }> = [{ x: start.x, y: start.y }];
    let head = 0;
    while (head < queue.length) {
      const current = queue[head];
      head += 1;
      if (!current) continue;
      const neighbors = [
        { x: current.x + 1, y: current.y },
        { x: current.x - 1, y: current.y },
        { x: current.x, y: current.y + 1 },
        { x: current.x, y: current.y - 1 },
      ];
      for (const next of neighbors) {
        if (!grid.inBounds(next.x, next.y)) continue;
        const key = `${next.x},${next.y}`;
        if (visited.has(key)) continue;
        visited.add(key);
        if (surface.isWalkable(next.x, next.y)) return next;
        queue.push(next);
      }
    }
    return null;
  }

  private syncInteractionState(): void {
    const world = this.interactionWorld;
    const surface = this.surfaceGrid;
    if (!world || !surface) return;
    this.registry.set(
      'scene.sandboxObjects',
      world.objects.map((state) => ({
        id: state.definition.id,
        x: state.x,
        y: state.y,
        burning: state.burning,
        charred: state.charred,
        frozen: state.frozen,
        temperature: Math.round(state.temperature * 100) / 100,
        fuelRemaining: Math.round(state.fuelRemaining * 1000) / 1000,
        wetness: Math.round(state.wetness * 10) / 10,
        oilAmount: Math.round(state.oilAmount * 10) / 10,
      })),
    );
    this.registry.set('scene.surfaceIce', {
      count: surface.size,
      tiles: surface.frozenTiles.map((cell) => ({ x: cell.x, y: cell.y })),
    });
    this.registry.set('scene.surfaceOil', {
      count: surface.oilSize,
      tiles: surface.oilTiles.map((cell) => ({ x: cell.x, y: cell.y })),
    });
    this.registry.set('scene.waterBlockersDisabled', surface.size);
    this.registry.set(
      'scene.throwables',
      this.itemRuntimes
        .filter((runtime) => !runtime.placed)
        .map((runtime) => ({
          id: runtime.id,
          itemId: runtime.definition.id,
          x: Math.round(runtime.sprite.x),
          y: Math.round(runtime.sprite.y),
          speed: Math.round(
            (runtime.sprite.body as Phaser.Physics.Arcade.Body | null)?.velocity.length() ?? 0,
          ),
          airborne: runtime.height.airborne,
          height: Math.round(runtime.height.height),
        })),
    );
    this.registry.set(
      'scene.items',
      this.itemRuntimes.map((runtime) => ({
        id: runtime.id,
        itemId: runtime.definition.id,
        x: Math.round(runtime.sprite.x),
        y: Math.round(runtime.sprite.y),
        placed: runtime.placed,
        armed: runtime.armed,
        triggered: runtime.triggered,
        captured: runtime.captured,
        airborne: runtime.height.airborne,
        height: Math.round(runtime.height.height),
        angle: Math.round(runtime.angle * 100) / 100,
        fixed: this.isFixedRuntime(runtime),
        capturedBy: runtime.capturedBy,
        pulling: runtime.pull !== null,
        wallBounces: runtime.wallBounces,
        speed: Math.round(this.itemSpeed(runtime.sprite)),
        surfaceHeat: Math.round(runtime.surfaceHeat * 10) / 10,
      })),
    );
    this.registry.set(
      'scene.steamClouds',
      world.steamClouds.map((cloud) => ({
        id: cloud.id,
        x: Math.round(cloud.x),
        y: Math.round(cloud.y),
        radiusPx: cloud.radiusPx,
        heat: Math.round(cloud.heat),
        expiresAtMs: cloud.expiresAtMs,
      })),
    );
    this.registry.set('scene.fireZones', world.fireZones.map((zone) => ({
      id: zone.id,
      x: Math.round(zone.x),
      y: Math.round(zone.y),
      radiusPx: zone.radiusPx,
      heat: Math.round(zone.heat * 10) / 10,
      fuel: Math.round(zone.fuel * 100) / 100,
      ignitions: zone.ignitions,
      expiresAtMs: Math.round(zone.expiresAtMs),
    })));
    this.registry.set('scene.coldZones', world.coldZones.map((zone) => ({
      id: zone.id,
      x: Math.round(zone.x),
      y: Math.round(zone.y),
      radiusPx: zone.radiusPx,
      createdAtMs: Math.round(zone.createdAtMs),
      expiresAtMs: Math.round(zone.expiresAtMs),
    })));
    this.registry.set('scene.windBeams', world.windBeams.map((beam) => ({
      id: beam.id,
      lengthPx: Math.round(beam.lengthPx),
      direction: beam.direction,
      pushed: beam.pushed,
      expiresAtMs: Math.round(beam.expiresAtMs),
    })));
    this.registry.set('scene.transformed', this.transformed);
  }

  /** I06：每帧物理前把渲染时加上的显示高度偏移撤掉，Arcade 读到的永远是地面 XY。 */
  private restoreItemGroundPositions(): void {
    for (const runtime of this.itemRuntimes) {
      if (runtime.displayOffsetPx === 0) continue;
      if (runtime.sprite.active) runtime.sprite.y += runtime.displayOffsetPx;
      runtime.displayOffsetPx = 0;
    }
  }

  /**
   * I06：渲染前按伪高度把空中道具的显示位置上移，并在地面画投影；幂等（暂停期间多次渲染不累加）。
   * 逻辑坐标（脚部/地面中心）与显示高度分离，Arcade 只积分 XY。
   */
  private applyItemDisplayHeights(): void {
    const shadows = this.itemShadowGraphics;
    shadows?.clear();
    for (const runtime of this.itemRuntimes) {
      if (!runtime.sprite.active) continue;
      const target = runtime.height.airborne ? Math.max(0, runtime.height.height) : 0;
      const groundY = runtime.sprite.y + runtime.displayOffsetPx;
      if (target > 0 && shadows) {
        const scale = Math.max(0.4, 1 - target / 80);
        shadows.fillStyle(0x000000, 0.28 * scale);
        shadows.fillEllipse(runtime.sprite.x, groundY + 3, 12 * scale, 5 * scale);
      }
      if (target === runtime.displayOffsetPx) continue;
      runtime.sprite.y = groundY - target;
      runtime.displayOffsetPx = target;
    }
  }

  private handleSceneShutdown(): void {
    this.events.off(Phaser.Scenes.Events.PAUSE, this.handleScenePause, this);
    this.events.off(Phaser.Scenes.Events.RESUME, this.handleSceneResume, this);
    this.events.off(Phaser.Scenes.Events.PRE_UPDATE, this.restoreItemGroundPositions, this);
    this.events.off(Phaser.Scenes.Events.PRE_RENDER, this.applyItemDisplayHeights, this);
    this.events.off(Phaser.Scenes.Events.PRE_RENDER, this.applyYSortDepths, this);
    this.events.off(Phaser.Scenes.Events.PRE_RENDER, this.applyWallTopFade, this);
    this.wallTopFade?.destroy();
    this.wallTopFade = undefined;
    this.tilesV2?.destroy();
    this.tilesV2 = undefined;
    this.input.off(Phaser.Input.Events.POINTER_DOWN, this.handlePointerDown, this);
    this.input.off(Phaser.Input.Events.POINTER_UP, this.handlePointerUp, this);
    this.input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.handlePointerUp, this);
    this.input.off(Phaser.Input.Events.GAME_OUT, this.handleTouchGameOut, this);
    this.input.keyboard?.off('keydown-E', this.handleInteractKey, this);
    this.game.events.off(AIM_CANCEL_EVENT, this.handleAimCancelEvent, this);
    this.game.events.off(MOBILE_ITEM_EVENT, this.handleMobileItemEvent, this);
    this.game.events.off(MOBILE_INTERACT_EVENT, this.handleInteractKey, this);
    clearMobileUiPointers(this.registry);
    // 重开/退出/回标题：取消预备、清理指示线、恢复倍率（cancelAim 内含 setSlowMotion(false)）。
    this.cancelAim('shutdown');
    this.touchAttackGraphics = undefined;
    // 光影/水面对象随场景显示列表一起销毁；下一局 create 重新建立（水面数据贴图在这里移除）。
    this.lighting = undefined;
    this.waterSurface?.destroy();
    this.waterSurface = undefined;
    this.playerPull = null;
    this.playerFlashTimer?.remove(false);
    this.playerFlashTimer = undefined;
  }

  /** 1.2 水面：喂世界时间、会起涟漪的对象（玩家与场上道具）和冻结格；内容变化时才写 registry。 */
  private updateWaterSurface(): void {
    const water = this.waterSurface;
    if (!water) return;
    const movers: WaterMover[] = [];
    const player = this.playerSprite;
    if (player) {
      const body = player.body as Phaser.Physics.Arcade.Body | null;
      movers.push({ id: 'player', x: player.x, y: player.y, airborne: false, moving: (body?.velocity.length() ?? 0) > 10 });
    }
    for (const runtime of this.itemRuntimes) {
      if (!runtime.sprite.active) continue;
      const body = runtime.sprite.body as Phaser.Physics.Arcade.Body | null;
      movers.push({
        id: runtime.id,
        x: runtime.sprite.x,
        y: runtime.sprite.y,
        airborne: runtime.height.airborne,
        moving: (body?.velocity.length() ?? 0) > 20,
      });
    }
    water.update({ worldTimeMs: this.worldNow, movers, frozenTiles: this.surfaceGrid?.frozenTiles ?? [] });
    const stats = water.stats;
    const key = `${stats.ripples}|${stats.frozen}`;
    if (key !== this.waterStatsKey) {
      this.waterStatsKey = key;
      this.registry.set('scene.water', stats);
    }
  }

  /** 1.2 光影：每帧把视野内光源画进光照贴图（暂停时本场景 update 不跑，画面停在暂停前一帧）。 */
  private updateLighting(): void {
    const lighting = this.lighting;
    if (!lighting) return;
    const player = this.playerSprite;
    lighting.update({
      player: player ? { x: player.x, y: player.y } : null,
      fires: this.interactionWorld?.fireZones ?? [],
      worldTimeMs: this.worldNow,
    });
  }

  private setSlowMotion(active: boolean): void {
    if (this.slowMotion === active) return;
    this.slowMotion = active;
    this.runState.simulation.setSlowMotion(active);
    const scale = active ? this.runState.simulation.scale : 1;
    // I12 实测：场景 SHUTDOWN 时 Arcade/Clock/Tween 插件先于本场景监听器关闭，physics.world 已为 null；
    // 旧代码在「预备中重开」时这里抛错并中断后续清理。插件已关闭时只需复位模拟时钟，下一局 create 会重建倍率。
    if (this.time) this.time.timeScale = scale;
    if (this.tweens) this.tweens.timeScale = scale;
    if (this.physics?.world) this.physics.world.timeScale = 1 / scale;
    this.registry.set('scene.slowMotion', active);
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer): void {
    if (pointer.wasTouch) {
      this.handleTouchDown(pointer);
      return;
    }
    if (pointer.button === 2) {
      // I17：第一次右键锁定并进入预备，第二次右键复查并执行；投射器不再右键调向/发射（I18）。
      if (this.registry.get('ui.inventoryOpen') === true) return;
      if (this.scene.isPaused() || !this.runState.health.alive) return;
      if (this.aim.active) this.confirmAim(pointer);
      else this.beginAim(pointer);
      return;
    }
    if (pointer.button !== 0) return;
    this.tryPlayerAttackAt(pointer);
  }

  /** 鼠标左键／触控松手共用：检查界面、死亡、形态、冷却后按当前武器出手。 */
  private tryPlayerAttackAt(pointer: Phaser.Input.Pointer): void {
    if (this.registry.get('ui.inventoryOpen') === true) return;
    if (this.scene.isPaused() || !this.runState.health.alive) return;

    // 黄桃形态期间只有环形冲击这一种攻击模式，手枪/刀不响应左键。
    if (this.transformed) {
      this.tryPeachRingAttack();
      return;
    }

    const player = this.playerSprite;
    if (!player) return;
    // 统一按当前世界相机换算：触控触点可能先被 UIScene 命中，pointer.worldX 不一定属于世界相机。
    const at = this.pointerWorld(pointer);
    const aim = normalizeAimVector(at.x - player.x, at.y - player.y);
    if (!aim) return;

    const weaponId = this.runState.inventory.currentWeapon;
    const weapon = WEAPON_CATALOG.get(weaponId);
    if (!weapon) return;
    if (!this.attackCooldown.tryStart(weaponId, this.worldNow, weapon.attack.interval_ms)) {
      return;
    }

    this.attackSequence += 1;
    if (weapon.attack.mode === 'projectile') {
      this.fireProjectile(weapon, aim, at);
    } else {
      this.swingMelee(weapon, aim);
    }
  }

  /** 右半屏按下：道具预备中只记录瞄准触点；否则开始「拖动瞄准、松手攻击」。 */
  private handleTouchDown(pointer: Phaser.Input.Pointer): void {
    // UI 控件的触点通常由 UIScene 吃掉、GameScene 收不到对应的 up；新一次世界按下先清掉旧登记，
    // 避免同一个 Phaser 触点 ID 在后续攻击/确认时被误判为 UI 穿透。
    consumeMobileUiPointer(this.registry, pointer.id);
    if (pointer.x < LOGICAL_WIDTH / 2) return;
    if (this.registry.get('ui.inventoryOpen') === true) return;
    if (this.scene.isPaused() || !this.runState.health.alive) return;
    if (this.aim.active) {
      this.touchAimPointer = pointer;
      this.refreshAim();
      return;
    }
    if (this.touchAttackPointer !== null) return;
    this.touchAttackPointer = pointer;
    this.drawTouchAttackPreview();
  }

  /** 触控松手：道具预备确认一次；普通攻击在松手位置出手一次。 */
  private handlePointerUp(pointer: Phaser.Input.Pointer): void {
    // UI 按钮/快捷格的触点绝不穿透成世界攻击；登记在 pointerdown，松手时消费一次。
    if (consumeMobileUiPointer(this.registry, pointer.id)) {
      if (this.touchAttackPointer?.id === pointer.id) this.clearTouchAttack();
      if (this.touchAimPointer?.id === pointer.id) this.touchAimPointer = null;
      return;
    }
    if (this.touchAimPointer?.id === pointer.id) {
      this.touchAimPointer = pointer;
      if (this.aim.active) this.confirmAim(pointer);
      if (!this.aim.active) this.touchAimPointer = null;
      return;
    }
    if (this.touchAttackPointer?.id !== pointer.id) return;
    this.touchAttackPointer = null;
    this.clearTouchAttackPreview();
    this.tryPlayerAttackAt(pointer);
  }

  private handleTouchGameOut(): void {
    this.touchAttackPointer = null;
    this.clearTouchAttackPreview();
  }

  private clearTouchAttack(): void {
    this.touchAttackPointer = null;
    this.clearTouchAttackPreview();
  }

  private clearTouchAttackPreview(): void {
    this.touchAttackGraphics?.clear().setVisible(false);
  }

  /** 右半屏拖动时的轻量方向线；真正出手仍走与鼠标相同的射程/冷却/近战判定。 */
  private drawTouchAttackPreview(): void {
    const graphics = this.touchAttackGraphics;
    const player = this.playerSprite;
    const pointer = this.touchAttackPointer;
    if (!graphics || !player || !pointer || this.transformed) {
      graphics?.clear().setVisible(false);
      return;
    }
    const end = this.pointerWorld(pointer);
    if (!normalizeAimVector(end.x - player.x, end.y - player.y)) {
      graphics.clear().setVisible(false);
      return;
    }
    graphics.clear().setVisible(true);
    graphics.lineStyle(2, 0xffffff, 0.42);
    graphics.lineBetween(player.x, player.y, end.x, end.y);
    graphics.lineStyle(1, 0xffffff, 0.75);
    graphics.strokeCircle(end.x, end.y, 6);
    graphics.fillStyle(0xffffff, 0.85);
    graphics.fillCircle(end.x, end.y, 2);
  }

  /** UIScene「道具」按钮：进入/取消预备；已进入后由右半屏触点在松手时确认。 */
  private handleMobileItemEvent(pointer?: Phaser.Input.Pointer): void {
    if (!this.touchMode) return;
    if (this.registry.get('ui.inventoryOpen') === true) return;
    if (this.scene.isPaused() || !this.runState.health.alive) return;
    if (this.aim.active) {
      this.cancelAim('esc');
      return;
    }
    // 不把「道具」按钮自身的触点当成瞄准点：等右半屏下一次按下再记录。
    this.beginAim(pointer ?? this.input.activePointer);
  }

  private fireProjectile(weapon: WeaponDefinition, aim: Vector2, target: Vector2): void {
    const player = this.playerSprite;
    const projectiles = this.projectiles;
    const speed = weapon.attack.projectile_speed;
    if (!player || !projectiles) return;
    if (speed === undefined) throw new Error(`远程武器缺少 projectile_speed：${weapon.id}`);

    const origin = { x: player.x, y: player.y };
    const muzzle = muzzlePoint(origin, aim);
    const direction = projectileDirectionFromMuzzle(muzzle, target, aim);
    this.spawnEffect(MUZZLE_FLASH_TEXTURE, muzzle, {
      sizePx: 18,
      rotation: Math.atan2(direction.y, direction.x),
    });
    const projectile = projectiles.create(
      muzzle.x,
      muzzle.y,
      BULLET_TEXTURE,
    ) as Phaser.Physics.Arcade.Image;
    projectile
      .setDepth(BULLET_DEPTH)
      .setRotation(Math.atan2(direction.y, direction.x))
      .setVelocity(direction.x * speed, direction.y * speed);
    projectile.setData('bulletId', `bullet-${this.attackSequence}`);
    projectile.setData('origin', muzzle);
    projectile.setData('rangePx', requireRange(weapon));
    projectile.setData('damage', weapon.attack.base_damage);
    projectile.setData('impulse', weapon.attack.impulse);
    projectile.setData('weaponId', weapon.id);
    this.playerController?.playAttack(weapon.attack.mode, aim);
    this.audio?.playSfx(weapon.attack.mode === 'projectile' ? 'attack_pistol' : 'attack_knife');
    this.registry.set('scene.lastAttack', {
      weaponId: weapon.id,
      mode: weapon.attack.mode,
      at: this.worldNow,
      aim: direction,
      damage: weapon.attack.base_damage,
    });
    this.registry.set('scene.projectiles', projectiles.countActive(true));
  }

  private swingMelee(weapon: WeaponDefinition, aim: Vector2): void {
    const player = this.playerSprite;
    if (!player) return;
    const origin = { x: player.x, y: player.y };
    this.playerController?.playAttack(weapon.attack.mode, aim);
    this.audio?.playSfx('attack_knife');
    const rangePx = requireRange(weapon);
    this.spawnSlashArc(origin, aim);
    const weaponSource = this.weaponEntity(weapon, origin.x, origin.y);

    let hit = false;
    for (const target of this.targets) {
      if (!target.alive) continue;
      if (
        !isWithinMeleeArc(
          origin,
          aim,
          { x: target.x, y: target.y },
          rangePx,
          MELEE_HALF_ANGLE_DEGREES,
        )
      ) {
        continue;
      }
      // I23：近战按扇形 + 实际墙体遮挡，不隔墙命中。
      if (!this.isLineClear(origin, target)) continue;
      // I48：不可受击窗口内整次命中无效（无伤害、无击退、无命中反馈与教学计数）。
      if (this.enemyHitBlocked(target, 'melee')) continue;
      hit = true;
      const effect = resolveActorRuleEffects(
        'melee_hit',
        weaponSource,
        this.combatTargetEntity(target),
        { damage: weapon.attack.base_damage, impulse: weapon.attack.impulse, direction: aim },
      );
      this.damageCombatTarget(target, effect.damage > 0 ? effect.damage : weapon.attack.base_damage, 'melee');
      this.spawnEffect(IMPACT_SPARK_TEXTURE, { x: target.x, y: target.y }, { sizePx: 20 });
      if (target === this.trainingTarget) this.tutorialCounters.knifeHits += 1;
      const enemy = this.enemies.find((entry) => entry.target === target);
      if (enemy && effect.impulse > 0) {
        const status = this.statusOf(enemy.target.id);
        const speed = effect.impulse / Math.max(1, enemy.definition.physical.mass);
        if (isIceBlockEnemy(enemy.config.id as FormalEnemyId) && this.worldNow < status.frozenUntilMs) {
          const physics = iceBlockPhysicsFor(enemy.config.id as FormalEnemyId);
          status.iceVx = aim.x * speed * physics.pushImpulseScale;
          status.iceVy = aim.y * speed * physics.pushImpulseScale;
        } else {
          status.knockbackX = aim.x * speed;
          status.knockbackY = aim.y * speed;
          status.knockbackUntilMs = this.worldNow + 160;
        }
      }
    }

    // 刀对道具：已武装炸弹触发；投射器沿挥砍方向拨向（I18）；其余可移动道具（含停稳的、正在滚的）被推动（I20）。
    for (const runtime of [...this.itemRuntimes]) {
      if (!runtime.sprite.active || this.passesOverActors(runtime)) continue;
      const position = { x: runtime.sprite.x, y: runtime.sprite.y };
      if (!isWithinMeleeArc(origin, aim, position, rangePx, MELEE_HALF_ANGLE_DEGREES)) continue;
      if (!this.isLineClear(origin, position)) continue;
      if (runtime.definition.tags.includes('detonatable') && runtime.armed) {
        hit = true;
        this.activateBomb(runtime, 'impact_source');
        continue;
      }
      if (runtime.definition.capabilities.rotatable === true && this.isFixedRuntime(runtime)) {
        if (this.rotateLauncherByAttack(runtime, aim, position, 'melee_hit', weapon.id)) hit = true;
        continue;
      }
      const push = normalizeAimVector(position.x - origin.x, position.y - origin.y) ?? aim;
      if (this.pushItemByWeapon(runtime, weapon, push, 'melee')) hit = true;
    }

    this.registry.set('scene.lastAttack', {
      weaponId: weapon.id,
      mode: weapon.attack.mode,
      at: this.worldNow,
      aim,
      damage: weapon.attack.base_damage,
      hit,
    });
  }

  private spawnSlashArc(origin: Vector2, aim: Vector2): void {
    this.spawnEffect(SLASH_ARC_TEXTURE, slashPoint(origin, aim), {
      sizePx: 36,
      rotation: directionalEffectRotation(aim, SLASH_ARC_BASE_ANGLE),
    });
  }

  /**
   * 特效一律用交付的多帧表播动画；只有清单没给动画的素材才退化成单帧淡出。
   * `sizePx` 是基准覆盖直径，统一乘 EFFECT_VISUAL_CONFIG.spawnDiameterScale 后按帧宽换算缩放。
   */
  private spawnEffect(
    texture: string,
    position: Vector2,
    options: {
      depth?: number;
      sizePx?: number;
      fadeMs?: number;
      delayMs?: number;
      durationMs?: number;
      rotation?: number;
    } = {},
  ): void {
    const depth = options.depth ?? EFFECT_DEFAULT_DEPTH;
    const rotation = options.rotation ?? 0;
    const frameSize = this.frameSizeOf(texture);
    const scale = options.sizePx === undefined
      ? 1
      : (options.sizePx * EFFECT_VISUAL_CONFIG.spawnDiameterScale) / Math.max(1, frameSize.width);
    const animationKey = EFFECT_ANIMATIONS.get(texture);
    if (!animationKey) {
      const still = this.add
        .image(position.x, position.y, texture)
        .setDepth(depth)
        .setScale(scale)
        .setRotation(rotation)
        .setAlpha(0);
      this.tweens.add({
        targets: still,
        alpha: 1,
        duration: options.fadeMs ?? EFFECT_FADE_MS,
        delay: options.delayMs ?? 0,
        yoyo: true,
        onComplete: () => still.destroy(),
      });
      return;
    }
    const sprite = this.add
      .sprite(position.x, position.y, texture)
      .setDepth(depth)
      .setScale(scale)
      .setRotation(rotation);
    if (options.delayMs) {
      sprite.setVisible(false);
      this.time.delayedCall(options.delayMs, () => sprite.setVisible(true));
    }
    sprite.play(animationKey);
    let durationTimer: Phaser.Time.TimerEvent | undefined;
    if (options.durationMs !== undefined) {
      durationTimer = this.time.delayedCall(options.durationMs, () => {
        if (sprite.active) sprite.destroy();
      });
    }
    sprite.once('animationcomplete', () => {
      durationTimer?.remove(false);
      sprite.destroy();
    });
  }

  private frameSizeOf(assetId: string): { width: number; height: number } {
    return ASSET_FRAME_SIZES.get(assetId) ?? { width: TILE_SIZE, height: TILE_SIZE };
  }

  /**
   * M6：甲虫正面朝向——windup 用预警时锁定的俯冲方向（之后不再追踪）；approach 用当前朝玩家方向（持续追踪）；
   * 其余阶段（dash/recover/stunned）没有「正面」判定意义，返回 null（frontalDeflect 对 null 恒不弹开）。
   */
  private beetleFrontFacing(enemy: EnemyRuntime): Vector2 | null {
    const behavior = enemy.behavior;
    const player = this.playerSprite;
    if (!behavior || !player) return null;
    if (behavior.action === 'windup') return behavior.lockedDirection;
    if (behavior.action === 'approach') {
      return normalizeAimVector(player.x - enemy.target.x, player.y - enemy.target.y);
    }
    return null;
  }

  private handleProjectileTarget(
    projectile: Phaser.Physics.Arcade.Image,
    target: CombatTarget,
  ): void {
    if (!projectile.active || !target.alive) return;
    // I48：不可受击时子弹穿过（物理体关闭时本就不会 overlap，这里是统一兜底，不消耗子弹）。
    if (this.enemyHitBlocked(target, 'projectile')) return;
    const bulletId = projectile.getData('bulletId') as string | undefined;
    if (!bulletId || !this.hitOnce.claim(bulletId)) return;

    const damage = projectile.getData('damage') as number | undefined;
    const weaponId = projectile.getData('weaponId') as string | undefined;
    const weapon = weaponId ? WEAPON_CATALOG.get(weaponId) : undefined;
    if (weapon && damage !== undefined) {
      const body = projectile.body as Phaser.Physics.Arcade.Body | null;
      const velocity = body?.velocity.length() ?? 0;
      const direction =
        body && velocity > 0
          ? { x: body.velocity.x / velocity, y: body.velocity.y / velocity }
          : null;
      const enemy = this.enemies.find((entry) => entry.target === target);
      // M6：甲虫 approach/windup 阶段正面被子弹命中——弹开，不扣血、不击退，出火花；侧后方/其余阶段正常命中。
      if (enemy?.config.id === 'glow_beetle' && direction) {
        const facing = this.beetleFrontFacing(enemy);
        if (frontalDeflect(facing, direction, ENEMY_WEAKNESS_CONFIG.glow_beetle.frontHalfAngleDeg)) {
          this.spawnEffect(IMPACT_SPARK_TEXTURE, { x: projectile.x, y: projectile.y }, { sizePx: 20 });
          this.registry.set('scene.lastDeflect', {
            targetId: target.id,
            action: enemy.behavior?.action ?? null,
            at: this.worldNow,
            bulletId,
            direction,
            facing,
          });
          this.destroyProjectile(projectile);
          return;
        }
      }
      const effect = resolveActorRuleEffects(
        'projectile_hit',
        this.weaponEntity(weapon, projectile.x, projectile.y),
        this.combatTargetEntity(target),
        {
          damage,
          impulse: projectile.getData('impulse') as number | undefined,
          direction,
        },
      );
      this.damageCombatTarget(target, effect.damage > 0 ? effect.damage : damage, 'projectile');
      this.spawnEffect(IMPACT_SPARK_TEXTURE, { x: target.x, y: target.y }, { sizePx: 20 });
      if (target === this.trainingTarget) this.tutorialCounters.pistolHits += 1;
      if (enemy && effect.impulse > 0 && direction) {
        const status = this.statusOf(enemy.target.id);
        const speed = effect.impulse / Math.max(1, enemy.definition.physical.mass);
        if (isIceBlockEnemy(enemy.config.id as FormalEnemyId) && this.worldNow < status.frozenUntilMs) {
          const physics = iceBlockPhysicsFor(enemy.config.id as FormalEnemyId);
          status.iceVx = direction.x * speed * physics.pushImpulseScale;
          status.iceVy = direction.y * speed * physics.pushImpulseScale;
        } else {
          status.knockbackX = direction.x * speed;
          status.knockbackY = direction.y * speed;
          status.knockbackUntilMs = this.worldNow + 160;
        }
      }
    } else if (damage !== undefined) {
      this.damageCombatTarget(target, damage, 'projectile');
    }
    this.destroyProjectile(projectile);
  }

  private destroyProjectile(projectile: Phaser.Physics.Arcade.Image): void {
    if (!projectile.active) return;
    const bulletId = projectile.getData('bulletId') as string | undefined;
    if (bulletId) this.hitOnce.release(bulletId);
    projectile.destroy();
  }

  private handleEnemyContact(enemy: EnemyRuntime): void {
    const status = this.statusOf(enemy.target.id);
    if (
      !enemy.target.alive ||
      !this.runState.health.alive ||
      !enemy.contactDamage ||
      this.worldNow < status.frozenUntilMs
    ) return;
    if (
      !this.contactGate.tryStart(
        enemy.target.id,
        this.worldNow,
        enemy.config.attackIntervalMs,
      )
    ) {
      return;
    }
    this.damagePlayer(enemy.config.touchDamage);
  }

  /**
   * I26 / I48：敌人当前阶段能否吃下这次命中（enemyHitGate 统一判定）。被拦下时记录 scene.lastBlockedHit 并返回 true。
   * 非敌人目标（训练靶、Boss）没有行为脑快照，一律可受击。
   */
  private enemyHitBlocked(target: CombatTarget, source: EnemyHitSource): boolean {
    const enemy = this.enemies.find((entry) => entry.target === target);
    if (!enemy) return false;
    const decision = enemyHitDecision({ alive: target.alive, behavior: enemy.behavior });
    if (decision.accepted || decision.reason === 'dead') return false;
    this.blockedEnemyHits += 1;
    this.registry.set('scene.lastBlockedHit', {
      targetId: target.id,
      enemyId: enemy.config.id,
      action: decision.action,
      source,
      hp: target.hp,
      count: this.blockedEnemyHits,
      at: this.worldNow,
    });
    return true;
  }

  /**
   * M1：eventId 标识「同一事件链」（同一次爆炸用 sourceId、同一片油火/火区用 zoneId），用于连锁加分；
   * 武器命中（melee/projectile）没有事件链，调用方不传即为 null。
   */
  private damageCombatTarget(target: CombatTarget, amount: number, source: EnemyHitSource, eventId: string | null = null): void {
    // I26 / I48：最后一道统一拦截——地下移动/出土预警中的蠕虫不扣血（各入口已先按同一判定整体跳过）。
    if (this.enemyHitBlocked(target, source)) return;
    this.runState.progress.killCredit.recordDamage(target.id, source, this.worldNow);
    // M5：Boss 第二阶段骨甲——按来源/骨甲状态换算实际扣 HP 的量，武器命中不足额时出火花提示，破甲时额外一击特效。
    let effectiveAmount = amount;
    if (this.boss?.target === target) {
      const absorb = this.boss.armor.absorbDamage(amount, source, this.worldNow);
      effectiveAmount = absorb.dealt;
      if (effectiveAmount < amount) {
        this.spawnEffect(IMPACT_SPARK_TEXTURE, { x: target.x, y: target.y }, { sizePx: 24 });
      }
      if (absorb.justBroke) {
        this.spawnEffect('effect_boss_phase_burst', { x: target.x, y: target.y - 32 }, { sizePx: 96, depth: BOSS_BURST_EFFECT_DEPTH });
      }
      this.registry.set('scene.bossArmor', this.boss.armor.snapshot(this.worldNow));
    }
    // M6：甲虫翻倒期间受到伤害 ×stunnedDamageTaken（M7 的史莱姆怕火倍率也走这同一处，后续补充）。
    const weaknessEnemy = this.enemies.find((entry) => entry.target === target);
    if (weaknessEnemy) {
      const weaknessMultiplier = stunnedDamageMultiplier(
        weaknessEnemy.config.id as FormalEnemyId,
        weaknessEnemy.behavior?.action ?? 'idle',
        source,
      );
      if (weaknessMultiplier !== 1) effectiveAmount *= weaknessMultiplier;
      // 元素交互通用化（2026-11-28，用户要求"加火会蒸发"）：冻结中的冰块敌人被 fire 来源伤害命中——
      // 立即解冻（冰块瞬间融化，不保留滑动速度）＋追加一次性蒸发伤害（保守工程值，不是直接击杀）＋
      // 复用现成的 scalded 状态与 effect_steam 特效（均已交付/已有，首次接入）。范围刻意只覆盖
      // `weaknessEnemy`（正式敌人种类），不包括 Boss（Boss 不是 FormalEnemyId、默认高冻抗、没有
      // "Boss 变冰块"的前置机制，如实登记为未覆盖）。只在本次确实是 fire 来源且目标此刻仍处于冻结
      // 才触发，不会重复触发（解冻后 frozenUntilMs 不再大于 worldNow）。
      const weaknessStatus = this.statusOf(target.id);
      if (source === 'fire' && isIceBlockEnemy(weaknessEnemy.config.id as FormalEnemyId) && this.worldNow < weaknessStatus.frozenUntilMs) {
        weaknessStatus.frozenUntilMs = this.worldNow;
        weaknessStatus.iceVx = 0;
        weaknessStatus.iceVy = 0;
        effectiveAmount += ICE_FIRE_EVAPORATION_CONFIG.bonusDamage;
        const evaporationProfile = this.resistanceOf(target.id);
        Object.assign(weaknessStatus, this.applyTimedStatuses(weaknessStatus, ['scalded'], evaporationProfile, this.worldNow));
        this.spawnEffect(STEAM_TEXTURE, { x: target.x, y: target.y }, { sizePx: 30 });
        this.registry.set('scene.lastIceEvaporation', {
          targetId: target.id,
          enemyId: weaknessEnemy.config.id,
          bonusDamage: ICE_FIRE_EVAPORATION_CONFIG.bonusDamage,
          at: this.worldNow,
        });
      }
    }
    const wasAlive = target.alive;
    const result = target.applyDamage(effectiveAmount);
    if (!wasAlive || !result.died || this.sandboxMode) return;
    if (this.boss?.target === target) {
      this.runState.progress.defeatBoss();
      this.runState.progress.activateExit();
      if (this.exitSprite) this.exitSprite.setVisible(true);
      this.spawnEffect('effect_boss_death', { x: target.x, y: target.y - 32 }, { sizePx: 96, depth: BOSS_BURST_EFFECT_DEPTH });
      this.audio?.playSfx('boss_death');
      this.registry.set('scene.exitActive', true);
      return;
    }
    const enemy = this.enemies.find((entry) => entry.target === target);
    if (!enemy) return;
    // M1：按本次致命一击的来源与事件链结算道具/环境击杀与连锁倍率；Boss 不走这条分支（上面已 return）。
    const multiplier = this.runState.progress.killCredit.resolveKillMultiplier(
      target.id,
      source,
      this.worldNow,
      eventId,
    );
    const awarded = this.runState.progress.awardKill(enemy.config.id, multiplier);
    this.registry.set('scene.lastKillCredit', {
      enemyId: enemy.config.id,
      source,
      eventId,
      multiplier,
      awarded,
      at: this.worldNow,
    });
    if (multiplier > 1) {
      this.showPickupText(`击杀 +${awarded} ×${multiplier.toFixed(1)}`, { x: target.x, y: target.y }, '#ffd166');
    }
    // M2：黄桃形态下，每次 M1 判定为道具/环境击杀或组合击杀（multiplier>1）回血，截断最大生命；
    // 纯武器单杀（multiplier===1）不回血。
    if (this.transformed && multiplier > 1 && PEACH_FORM.healOnItemKill > 0) {
      const healed = this.runState.health.heal(PEACH_FORM.healOnItemKill);
      if (healed.healed > 0) this.showPickupText(`+${Math.round(healed.healed)} HP`, { x: target.x, y: target.y - 12 }, '#8ef0b0');
    }
    this.audio?.playSfx('enemy_kill');
    // I14：普通敌人击杀按种子化奖励表掉落普通道具；桃金走唯一黄桃掉落，Boss 只给点数与出口。
    if (DROP_CONFIG.killEnemyIds.includes(enemy.config.id)) this.spawnLoot('kill', { x: target.x, y: target.y });
    // I24 / R25：唯一特殊掉落按数据链路（enemy.drop_id → 必掉、每局 1 次的奖励 → R25）结算；一局只能领一次。
    const special = SPECIAL_DROPS.get(enemy.config.id);
    if (special && this.runState.progress.claimReward(special.rewardId)) {
      const item = ITEM_CATALOG.get(special.itemId);
      const spawned: string[] = [];
      for (let index = 0; item && index < special.count; index += 1) {
        spawned.push(this.spawnItemRuntime(item, { x: target.x, y: target.y }, { x: 0, y: 0 }, 0, { placed: true }).id);
      }
      this.registry.set('scene.lastSpecialDrop', {
        enemyId: special.enemyId,
        rewardId: special.rewardId,
        ruleId: special.ruleId,
        itemId: special.itemId,
        runtimeIds: spawned,
        x: Math.round(target.x),
        y: Math.round(target.y),
        at: this.worldNow,
      });
    }
    this.syncCombatState();
  }

  private damagePlayer(amount: number, impulse = 0, direction?: Vector2): void {
    if (this.transformed && PEACH_FORM.invulnerable) {
      this.peachBlockedHits += 1;
      this.registry.set('scene.peachBlockedHit', {
        amount,
        count: this.peachBlockedHits,
        at: this.worldNow,
        remainMs: Math.max(0, Math.round(this.peachUntilMs - this.worldNow)),
      });
      return;
    }
    const result = this.runState.health.tryDamage(amount, this.worldNow);
    if (result.blocked) return;

    if (impulse > 0 && direction) {
      const speed = impulse / Math.max(1, requirePlayer().physical.mass);
      this.playerKnockbackX = direction.x * speed;
      this.playerKnockbackY = direction.y * speed;
      this.playerKnockbackUntilMs = this.worldNow + 180;
    }
    this.flashPlayer();
    this.audio?.playSfx('player_hurt');
    if (result.died) {
      this.playerFlashTimer?.remove(false);
      this.playerFlashTimer = undefined;
      this.restorePlayerTint();
      this.handlePlayerDeath();
    }
    this.syncCombatState();
  }

  private flashPlayer(): void {
    const player = this.playerSprite;
    if (!player) return;
    this.playerFlashTimer?.remove(false);
    player.setTintFill(0xffffff);
    this.playerFlashTimer = this.time.delayedCall(PLAYER_HIT_FLASH_MS, () => {
      this.playerFlashTimer = undefined;
      if (player.active) this.restorePlayerTint();
    });
  }

  /** 受击闪白结束后恢复素材原色；黄桃形态使用实际变身素材，不再叠加金色 tint。 */
  private restorePlayerTint(): void {
    this.playerSprite?.clearTint();
  }

  /** 变身提示——切换实际黄桃素材、一行飘字、变身音效，并把形态/到期时刻写进 registry 供 HUD 显示。 */
  private announceTransform(player: Phaser.Physics.Arcade.Sprite): void {
    this.restorePlayerTint();
    this.playerController?.setTransformed(true);
    const seconds = Math.round(PEACH_FORM.durationMs / 1000);
    this.showPickupText(
      `吃下黄桃：${PEACH_FORM.name} ${seconds}s（无敌，左键环形冲击）`,
      { x: player.x, y: player.y - 18 },
      PEACH_FORM_VISUAL.hintColor,
    );
    this.audio?.playSfx('transform');
    this.registry.set('scene.form', {
      active: true,
      formId: PEACH_FORM.formId,
      name: PEACH_FORM.name,
      at: this.worldNow,
      untilMs: this.peachUntilMs,
      durationMs: PEACH_FORM.durationMs,
      invulnerable: PEACH_FORM.invulnerable,
      ringAttack: PEACH_FORM.ringAttack,
      attackOverride: PEACH_FORM.attackOverride,
      healHp: PEACH_FORM.healHp,
      speedMultiplier: PEACH_FORM.speedMultiplier,
      damageMultiplier: PEACH_FORM.damageMultiplier,
      ignoredOverrides: PEACH_FORM.ignoredOverrides,
    });
  }

  /** 每帧：形态到期恢复普通形态与普通攻击，并推进所有环形冲击。 */
  private updatePeachForm(): void {
    if (this.transformed && !peachFormActive(this.peachUntilMs, this.worldNow)) this.endPeachForm();
    this.updatePeachRings();
  }

  private endPeachForm(): void {
    this.transformed = false;
    this.peachUntilMs = 0;
    this.peachNextRingAtMs = 0;
    this.clearPeachRings();
    this.playerController?.setTransformed(false);
    this.restorePlayerTint();
    this.audio?.stopSpecialMusic();
    const player = this.playerSprite;
    if (player) {
      this.showPickupText(
        `${PEACH_FORM.name}结束`,
        { x: player.x, y: player.y - 18 },
        PEACH_FORM_VISUAL.hintColor,
      );
    }
    this.registry.set('scene.transformed', false);
    this.registry.set('scene.form', {
      active: false,
      formId: PEACH_FORM.formId,
      name: PEACH_FORM.name,
      endedAt: this.worldNow,
    });
  }

  /** 黄桃形态下的唯一攻击：锁定当前位置为圆心，向外扩张一圈；每环对每个目标只结算一次。 */
  private tryPeachRingAttack(): void {
    const player = this.playerSprite;
    if (!this.transformed || !player) return;
    if (this.worldNow < this.peachNextRingAtMs) return;
    this.peachNextRingAtMs = this.worldNow + PEACH_FORM.ringAttack.cooldownMs;
    this.peachRingSerial += 1;
    const ring: PeachRingRuntime = {
      serial: this.peachRingSerial,
      center: { x: player.x, y: player.y },
      startedAtMs: this.worldNow,
      previousRadiusPx: 0,
      hitIds: new Set(),
      burstAtMs: null,
    };
    this.peachRings.push(ring);
    this.audio?.playSfx('wind');
    this.registry.set('scene.lastPeachRing', {
      serial: ring.serial,
      at: this.worldNow,
      center: { x: Math.round(ring.center.x), y: Math.round(ring.center.y) },
      damage: PEACH_FORM.ringAttack.damage,
      maxRadiusPx: PEACH_FORM.ringAttack.maxRadiusPx,
    });
  }

  private updatePeachRings(): void {
    if (this.peachRings.length === 0) {
      this.clearPeachRings();
      return;
    }
    const graphics = this.peachRingGraphics ?? this.add.graphics().setDepth(BOSS_EFFECTS_DEPTH);
    this.peachRingGraphics = graphics;
    graphics.clear();
    const config = PEACH_FORM.ringAttack;
    const keep: PeachRingRuntime[] = [];
    for (const ring of this.peachRings) {
      const previousRadius = ring.previousRadiusPx;
      const radius = peachRingRadiusPx(
        this.worldNow - ring.startedAtMs,
        config.expandSpeedPxPerSec,
        config.maxRadiusPx,
      );
      ring.previousRadiusPx = radius;
      if (ring.burstAtMs === null) {
        this.applyPeachRingHits(ring, previousRadius, radius);
        if (radius >= config.maxRadiusPx) ring.burstAtMs = this.worldNow;
      }
      const fade = ring.burstAtMs === null
        ? 1
        : Math.max(0, 1 - (this.worldNow - ring.burstAtMs) / Math.max(1, config.fadeMs));
      if (radius > 0.5 && fade > 0) {
        graphics.lineStyle(config.bandPx + 16, PEACH_FORM_VISUAL.ringGlowColor, PEACH_FORM_VISUAL.ringGlowAlpha * fade);
        graphics.strokeCircle(ring.center.x, ring.center.y, radius);
        graphics.lineStyle(config.bandPx, PEACH_FORM_VISUAL.ringFillColor, PEACH_FORM_VISUAL.ringFillAlpha * fade);
        graphics.strokeCircle(ring.center.x, ring.center.y, Math.max(0, radius - config.bandPx / 2));
        graphics.lineStyle(2, PEACH_FORM_VISUAL.ringEdgeColor, PEACH_FORM_VISUAL.ringEdgeAlpha * fade);
        graphics.strokeCircle(ring.center.x, ring.center.y, radius);
      }
      if (fade > 0) keep.push(ring);
    }
    this.peachRings = keep;
    if (keep.length === 0) this.clearPeachRings();
  }

  private applyPeachRingHits(ring: PeachRingRuntime, previousRadiusPx: number, radiusPx: number): void {
    const grid = this.grid;
    const hit: string[] = [];
    for (const target of this.targets) {
      if (!target.alive || ring.hitIds.has(target.id)) continue;
      if (!peachRingTouches(
        Math.hypot(target.x - ring.center.x, target.y - ring.center.y),
        previousRadiusPx,
        radiusPx,
        PEACH_FORM.ringAttack.bandPx,
      )) continue;
      if (grid && !hasPixelLineOfSight(grid, ring.center, { x: target.x, y: target.y }, TILE_SIZE)) continue;
      ring.hitIds.add(target.id);
      hit.push(target.id);
      this.damageCombatTarget(target, PEACH_FORM.ringAttack.damage, 'rule');
      this.spawnEffect(IMPACT_SPARK_TEXTURE, { x: target.x, y: target.y }, { sizePx: 20 });
    }
    if (hit.length > 0) {
      this.registry.set('scene.lastPeachRingHit', {
        serial: ring.serial,
        at: this.worldNow,
        radius: Math.round(radiusPx),
        targets: hit,
        damage: PEACH_FORM.ringAttack.damage,
      });
    }
  }

  private clearPeachRings(): void {
    this.peachRings = [];
    const graphics = this.peachRingGraphics;
    this.peachRingGraphics = undefined;
    graphics?.destroy();
  }

  private handlePlayerDeath(): void {
    const controller = this.playerController;
    if (controller) {
      const snapshot = controller.halt();
      this.registry.set('scene.playerVelocity', snapshot.velocity);
      this.registry.set('scene.playerAnimation', snapshot.animation);
    }
    this.stopEnemies();
    this.syncCombatState();
    this.scene.pause(GAME_SCENE_KEY);
  }

  private stopEnemies(): void {
    for (const enemy of this.enemies) enemy.target.setVelocity(0, 0);
  }

  private updateDemoContent(deltaMs: number): void {
    if (this.sandboxMode) return;
    const grid = this.grid;
    if (!grid) return;
    const player = this.playerSprite;
    const boss = this.boss;
    if (player && boss?.target.alive) {
      const status = this.statusOf(boss.target.id);
      const bossFrozen = this.worldNow < status.frozenUntilMs;
      const bossSlowed = this.worldNow < status.slowedUntilMs;
      const knockbackActive = this.worldNow < status.knockbackUntilMs;
      boss.armor.tick(this.worldNow);
      boss.target.setVelocity(
        bossFrozen || !knockbackActive ? 0 : status.knockbackX,
        bossFrozen || !knockbackActive ? 0 : status.knockbackY,
      );
      const bossDistance = Math.hypot(player.x - boss.target.x, player.y - boss.target.y);
      const bossHudActive = bossDistance <= DEMO_BOSS_AGGRO_RANGE_PX
        && this.cameras.main.worldView.contains(boss.target.x, boss.target.y);
      this.audio?.setMusic(bossDistance < DEMO_BOSS_AGGRO_RANGE_PX ? 'boss' : 'layer_one');
      if (bossDistance > DEMO_BOSS_AGGRO_RANGE_PX) {
        boss.brain.reset();
        const idleState = boss.brain.update(0, boss.target.hp / boss.target.maxHp, true);
        boss.lastAttack = null;
        boss.lastState = 'idle';
        boss.recoveryStrafeSign = 1;
        boss.shape = null;
        this.registry.set('scene.bossAttack', null);
        boss.phase = idleState.phase;
        this.bossEffects?.clear();
        const idleKey = animationKeyFor(boss.target.assetId, 'idle');
        if (this.anims.exists(idleKey)) boss.target.sprite.play(idleKey, true);
        this.registry.set('scene.boss', { ...boss.target.snapshot(), phase: idleState.phase, state: 'idle', attack: 'slam', active: false, armor: boss.armor.snapshot(this.worldNow) });
      } else {
      const staggered = boss.armor.isStaggered(this.worldNow);
      const state = boss.brain.update(
        bossFrozen || staggered ? 0 : deltaMs * (bossSlowed ? 0.5 : 1),
        boss.target.hp / boss.target.maxHp,
        this.runState.health.alive,
      );
      let recoveryVx = 0;
      let recoveryVy = 0;
      if (state.state === 'recover') {
        if (boss.lastState !== 'recover') boss.recoveryStrafeSign = boss.recoveryStrafeSign === 1 ? -1 : 1;
        const velocity = bossRecoveryVelocity(
          { x: boss.target.x, y: boss.target.y },
          { x: player.x, y: player.y },
          state.state,
          state.phase,
          boss.recoveryStrafeSign,
          !bossFrozen && !staggered && !knockbackActive,
        );
        const slowScale = bossSlowed ? 0.5 : 1;
        recoveryVx = velocity.x * slowScale;
        recoveryVy = velocity.y * slowScale;
        boss.target.setVelocity(recoveryVx, recoveryVy);
        boss.target.setMotion(recoveryVx, recoveryVy);
        boss.target.syncLabel();
      }
      if (state.phase !== boss.phase) {
        boss.phase = state.phase;
        this.spawnEffect('effect_boss_phase_burst', { x: boss.target.x, y: boss.target.y - 32 }, { sizePx: 96, depth: BOSS_BURST_EFFECT_DEPTH });
        // M5：半血进入阶段 2 时生成骨甲；已有骨甲（armored/broken）时 activate 内部直接跳过。
        if (state.phase === 2) boss.armor.activate();
      }
      const attackDefinition = boss.combatConfig.attacks[state.attack];
      const multiplier = boss.combatConfig.phases[state.phase].timeMultiplier;
      const timing: BossAttackTiming = {
        windupMs: attackDefinition.windup_ms * multiplier,
        activeMs: attackDefinition.active_ms * multiplier,
      };
      if (state.state === 'windup' && (boss.lastState !== 'windup' || boss.lastAttack !== state.attack)) {
        // I27：预警开始时锁定形状——重拳圆心=Boss 脚点、横扫朝向=Boss→玩家、地刺圆心=玩家脚点；之后不再追踪。
        boss.lastAttack = state.attack;
        boss.attackSerial += 1;
        boss.shape = lockBossAttackShape(
          state.attack,
          { x: boss.target.x, y: boss.target.y },
          { x: player.x, y: player.y },
          attackDefinition.radius_px,
        );
      }
      const sinceWindup = state.state === 'windup'
        ? state.elapsedMs
        : state.state === 'active'
          ? timing.windupMs + state.elapsedMs
          : Number.NaN;
      const coverage = boss.shape && !bossFrozen ? bossHitCoverage(state.attack, timing, sinceWindup) : null;
      if (coverage !== null && boss.shape && boss.hitSerial !== boss.attackSerial && this.runState.health.alive) {
        // I27：判定与绘制同一形状、同一脚点坐标；生效窗口内任一帧命中，每次出手最多一次；岩墙遮挡不命中。
        const shape = boss.shape;
        const foot = { x: player.x, y: player.y };
        const bossFoot = { x: boss.target.x, y: boss.target.y };
        const origin = shape.attack === 'spikes' ? shape.center : bossFoot;
        const clear = shape.attack === 'spikes'
          ? hasPixelLineOfSight(grid, bossFoot, shape.center, TILE_SIZE) && hasPixelLineOfSight(grid, foot, shape.center, TILE_SIZE)
          : hasPixelLineOfSight(grid, bossFoot, foot, TILE_SIZE);
        if (clear && pointInBossShape(shape, foot, coverage)) {
          boss.hitSerial = boss.attackSerial;
          const dx = foot.x - origin.x;
          const dy = foot.y - origin.y;
          const length = Math.hypot(dx, dy);
          this.damagePlayer(
            attackDefinition.damage,
            attackDefinition.impulse,
            length > 0 ? { x: dx / length, y: dy / length } : { x: 1, y: 0 },
          );
          this.registry.set('scene.lastBossHit', {
            attack: state.attack,
            serial: boss.attackSerial,
            at: this.worldNow,
            sinceWindupMs: Math.round(sinceWindup),
            coverage: Math.round(coverage * 100) / 100,
            foot: { x: Math.round(foot.x), y: Math.round(foot.y) },
            shape: describeBossShape(shape),
          });
        }
      }
      boss.lastState = state.state;
      const recoveryMoving = state.state === 'recover' && Math.hypot(recoveryVx, recoveryVy) > 0.5;
      const animation = state.state === 'windup' || state.state === 'active'
        ? boss.combatConfig.attacks[state.attack].animation_id
        : recoveryMoving
          ? 'walk'
          : 'idle';
      const key = animationKeyFor(boss.target.assetId, animation);
      if (this.anims.exists(key) && boss.target.sprite.anims.currentAnim?.key !== key) boss.target.sprite.play(key, true);
      if (!bossFrozen) this.drawBossAttack(boss, state.state, timing, sinceWindup, coverage);
      else this.bossEffects?.clear();
      this.registry.set('scene.bossAttack', boss.shape && (state.state === 'windup' || state.state === 'active')
        ? {
            attack: state.attack,
            state: state.state,
            serial: boss.attackSerial,
            phase: state.phase,
            sinceWindupMs: Math.round(sinceWindup),
            opensAtMs: Math.round(bossHitOpensAtMs(state.attack, timing)),
            closesAtMs: Math.round(timing.windupMs + timing.activeMs),
            hitOpen: coverage !== null,
            coverage: coverage === null ? null : Math.round(coverage * 100) / 100,
            hitThisAttack: boss.hitSerial === boss.attackSerial,
            shape: describeBossShape(boss.shape),
          }
        : null);
      this.registry.set('scene.boss', {
        ...boss.target.snapshot(),
        phase: state.phase,
        state: state.state,
        attack: state.attack,
        active: bossHudActive,
        statuses: activeActorStatuses(this.worldNow, status),
        armor: boss.armor.snapshot(this.worldNow),
      });
      }
    } else {
      this.bossEffects?.clear();
      this.registry.set('scene.boss', boss?.target.snapshot() ?? null);
    }
    // 出口不再按距离自动结算：只有 E 交互（enterExit）才结束本局（设计 1.1 §2.2，I10 部分）。
  }

  /**
   * I27：按锁定的形状画预警/生效（与判定同形同位置，圆心都是逻辑脚点）。程序化占位外观，待用户确认（问题清单 §6 视觉）。
   * - 预警：浅色填充＋描边；重拳内圈随预警推进扩到判定半径，地刺内圈收缩到钻出时刻，横扫画起始边上的骨臂线。
   * - 生效：深色填充；横扫只填已扫过的部分并画当前骨臂线；地刺钻出后画刺。
   */
  private drawBossAttack(
    boss: BossRuntime,
    state: string,
    timing: BossAttackTiming,
    sinceWindupMs: number,
    coverage: number | null,
  ): void {
    const graphics = this.bossEffects;
    if (!graphics) return;
    graphics.clear();
    const shape = boss.shape;
    if (!shape || (state !== 'windup' && state !== 'active')) return;
    const hot = coverage !== null;
    const spikes = shape.attack === 'spikes';
    const fill = spikes ? 0x9fd8ff : 0xff9b63;
    const edge = spikes ? 0x9fd8ff : 0xffb066;
    const { x, y } = shape.center;
    // 2026-11-27 打磨：预警/生效的推进不再是线性插值，改用 ease-out（1-(1-t)^2），
    // 越接近触发越快收缩/扩张，视觉上更像蓄力而不是机械匀速；生效瞬间加一层随时间脉动的光晕，
    // 只是动画打磨，不改判定半径/时序（判定仍用 coverage/sinceWindupMs 原值）。
    const pulse = 0.5 + 0.5 * Math.sin(this.time.now / 90);
    if (shape.kind === 'disc') {
      graphics.fillStyle(fill, hot ? 0.3 : 0.12);
      graphics.fillCircle(x, y, shape.radius);
      graphics.lineStyle(hot ? 3 : 2, edge, hot ? 1 : 0.75);
      graphics.strokeCircle(x, y, shape.radius);
      if (!hot) {
        const opensAt = Math.max(1, bossHitOpensAtMs(shape.attack, timing));
        const linear = Math.max(0, Math.min(1, sinceWindupMs / opensAt));
        const eased = 1 - (1 - linear) * (1 - linear);
        graphics.lineStyle(1, edge, 0.85);
        graphics.strokeCircle(x, y, spikes ? shape.radius * (1 - eased) : shape.radius * eased);
      } else {
        // 生效瞬间：外圈脉动光晕，强调「正在命中」的爆发感。
        graphics.lineStyle(2, edge, 0.25 + 0.25 * pulse);
        graphics.strokeCircle(x, y, shape.radius * (1.05 + 0.08 * pulse));
        if (spikes) {
          graphics.lineStyle(5, 0xd9f3ff, 0.75 + 0.25 * pulse);
          for (let index = 0; index < 6; index += 1) {
            const angle = (index * Math.PI) / 3;
            const sx = x + Math.cos(angle) * shape.radius * 0.45;
            const sy = y + Math.sin(angle) * shape.radius * 0.45;
            graphics.lineBetween(sx, sy, sx + Math.cos(angle) * 14, sy + Math.sin(angle) * 14 - 18);
          }
        }
      }
      return;
    }
    const startAngle = shape.startAngle;
    const endAngle = shape.startAngle + shape.sweepSign * shape.halfAngle * 2;
    const low = Math.min(startAngle, endAngle);
    const high = Math.max(startAngle, endAngle);
    graphics.fillStyle(fill, 0.12);
    graphics.slice(x, y, shape.radius, low, high, false);
    graphics.fillPath();
    graphics.lineStyle(2, edge, 0.75);
    graphics.slice(x, y, shape.radius, low, high, false);
    graphics.strokePath();
    let armAngle = startAngle;
    if (hot) {
      const swept = Math.max(0, Math.min(1, coverage ?? 0)) * shape.halfAngle * 2;
      armAngle = startAngle + shape.sweepSign * swept;
      if (swept > 0) {
        graphics.fillStyle(fill, 0.32);
        graphics.slice(x, y, shape.radius, Math.min(startAngle, armAngle), Math.max(startAngle, armAngle), false);
        graphics.fillPath();
      }
      // 骨臂运动轨迹：在当前角度后方叠 2 道渐暗残影，模拟横扫的动态模糊，不影响命中判定（判定仍用 coverage）。
      for (let trail = 1; trail <= 2; trail += 1) {
        const trailAngle = armAngle - shape.sweepSign * trail * 0.09;
        graphics.lineStyle(3 - trail, 0xffe0b0, 0.35 / trail);
        graphics.lineBetween(x, y, x + Math.cos(trailAngle) * shape.radius, y + Math.sin(trailAngle) * shape.radius);
      }
    }
    graphics.lineStyle(hot ? 4 : 2, 0xffe0b0, hot ? 1 : 0.8);
    graphics.lineBetween(x, y, x + Math.cos(armAngle) * shape.radius, y + Math.sin(armAngle) * shape.radius);
  }

  /**
   * I26：三种敌人的预警提示（程序化占位，待用户确认外观）：甲虫蓄力时画锁定的俯冲方向线（长度＝实际俯冲距离），
   * 史莱姆压缩时脚下椭圆收紧、跳跃时标出锁定落点，蠕虫地下移动时脚下有土堆提示、出土预警时外圈扩张。
   */
  private drawEnemyTelegraphs(): void {
    const graphics = this.enemyTelegraphs;
    if (!graphics) return;
    graphics.clear();
    const player = this.playerSprite;
    const report: object[] = [];
    const beetle = ENEMY_BEHAVIOR_CONFIG.glowBeetle;
    // 2026-11-27 打磨：三种敌人预警改成有缓动/脉动的动态效果（不是瞬时跳变），只动画观感，
    // 不改 behavior.progress 的来源与含义，也不改命中判定（hittable/contactDamage 仍由行为脑给出）。
    const pulse = 0.5 + 0.5 * Math.sin(this.time.now / 140);
    for (const enemy of this.enemies) {
      const behavior = enemy.behavior;
      if (!enemy.target.alive || !behavior) continue;
      const x = enemy.target.x;
      const y = enemy.target.y;
      const progress = behavior.progress;
      const eased = 1 - (1 - progress) * (1 - progress);
      switch (behavior.action) {
        case 'windup': {
          const direction = behavior.lockedDirection;
          if (!direction) break;
          const length = enemy.config.speed * beetle.diveSpeedMultiplier * (beetle.diveMs / 1000);
          const tipX = x + direction.x * length;
          const tipY = y + direction.y * length;
          graphics.lineStyle(2, 0xffb066, 0.3 + 0.5 * eased);
          graphics.lineBetween(x, y, tipX, tipY);
          // 箭头：标出俯冲终点方向，蓄力越深箭头越实。
          const perp = { x: -direction.y, y: direction.x };
          const headLen = 6;
          graphics.fillStyle(0xffb066, 0.35 + 0.5 * eased);
          graphics.fillTriangle(
            tipX, tipY,
            tipX - direction.x * headLen + perp.x * headLen * 0.6, tipY - direction.y * headLen + perp.y * headLen * 0.6,
            tipX - direction.x * headLen - perp.x * headLen * 0.6, tipY - direction.y * headLen - perp.y * headLen * 0.6,
          );
          graphics.lineStyle(1, 0xffe0b0, 0.4 + 0.4 * pulse);
          graphics.strokeCircle(x, y, 4 + 5 * eased);
          break;
        }
        case 'squash':
          // 压缩越深（eased 越大）椭圆越扁，外加一层随脉动闪烁的内描边，强调「马上要跳」。
          graphics.lineStyle(1, 0xa8f07a, 0.35 + 0.5 * eased);
          graphics.strokeEllipse(x, y, 22 - 8 * eased, 8 - 2 * eased);
          graphics.lineStyle(1, 0xd8ffb0, 0.25 * pulse * eased);
          graphics.strokeEllipse(x, y, 16 - 6 * eased, 5 - 1 * eased);
          break;
        case 'hop':
          if (behavior.lockedPoint) {
            // 落点提示环：随跳跃进度从偏大收缩到目标尺寸，像是在倒计时落地。
            const shrink = 1 + (1 - eased) * 0.6;
            graphics.lineStyle(1, 0xa8f07a, 0.55 + 0.3 * pulse);
            graphics.strokeEllipse(behavior.lockedPoint.x, behavior.lockedPoint.y, 16 * shrink, 6 * shrink);
            graphics.lineStyle(1, 0xd8ffb0, 0.3);
            graphics.strokeEllipse(behavior.lockedPoint.x, behavior.lockedPoint.y, 16, 6);
          }
          break;
        case 'burrow': {
          // 地下移动：土堆随脉动轻微起伏，暗示「正在地下钻行」而不是静止贴图。
          const bob = 1 + 0.12 * pulse;
          graphics.fillStyle(0x8a6a44, 0.45 + 0.15 * pulse);
          graphics.fillEllipse(x, y, 14 * bob, 6 * bob);
          break;
        }
        case 'emerge':
          // 出土预警：扩张圈用 ease-out，接近出土时圈扩张得更快，并叠一层脉动的核心点。
          graphics.fillStyle(0x8a6a44, 0.75);
          graphics.fillEllipse(x, y, 16, 7);
          graphics.lineStyle(2, 0xffd166, 0.45 + 0.45 * eased);
          graphics.strokeCircle(x, y, 8 + 10 * eased);
          graphics.fillStyle(0xffe066, 0.3 + 0.3 * pulse);
          graphics.fillCircle(x, y, 3);
          break;
        default:
          break;
      }
      if (player && Math.hypot(player.x - x, player.y - y) <= ENEMY_BEHAVIOR_REPORT_PX) {
        report.push({
          id: enemy.target.id,
          action: behavior.action,
          progress: Math.round(progress * 100) / 100,
          hittable: behavior.hittable,
          contactDamage: enemy.contactDamage,
          underground: behavior.underground,
          airborne: behavior.airborne,
          x: Math.round(x),
          y: Math.round(y),
          vx: Math.round(behavior.vx),
          vy: Math.round(behavior.vy),
        });
      }
    }
    this.registry.set('scene.enemyBehaviors', report);
  }

  /**
   * I27 / 设计 §7：火区（火瓶火区，及其点燃的油面延长的燃烧）对区内活体持续火焰伤害——Boss 站桩，火瓶/油火对它有实际优势。
   * 统一友伤：玩家、敌人、Boss 都算；同一目标多个火区只按间隔结算一次；按 fire 伤害抗性削减；不隔墙。
   */
  private updateFireHazard(now: number): void {
    const world = this.interactionWorld;
    // M3：火瓶火区 + 油面燃烧（OilFireField.hazardZones）共用同一套危险区结算，油面着火格也会伤人。
    const oilZones: OilFireHazardZone[] = this.oilFireField.burningCount > 0 ? this.oilFireField.hazardZones() : [];
    // M9：燃烧中的菌丛/藤蔓等可燃物同样是火焰危险区，走同一个 FireHazardGate（不叠加、友伤、按抗性）。
    const objectZones = world && this.objectFireSpread.burningCount > 0 ? this.objectFireSpread.hazardZones(world.objects) : [];
    const zones = [...(world?.fireZones ?? []), ...oilZones, ...objectZones];
    if (zones.length === 0) return;
    const actors: HazardActor[] = [];
    const player = this.playerSprite;
    if (player && this.runState.health.alive) actors.push({ id: 'player', x: player.x, y: player.y });
    for (const enemy of this.enemies) {
      if (enemy.target.alive && enemyHitDecision({ alive: true, behavior: enemy.behavior }).accepted) {
        actors.push({ id: enemy.target.id, x: enemy.target.x, y: enemy.target.y });
      }
    }
    const boss = this.boss?.target;
    if (boss?.alive) actors.push({ id: boss.id, x: boss.x, y: boss.y });
    const hits = this.fireHazard.step(now, zones, actors, (from, to) => this.isLineClear(from, to));
    if (hits.length === 0) return;
    const report: object[] = [];
    for (const hit of hits) {
      const damage = resistedDamage({ fire: hit.damage }, this.resistanceOf(hit.actorId));
      report.push({ actorId: hit.actorId, zoneId: hit.zoneId, rawDamage: hit.damage, damage });
      if (damage <= 0) continue;
      if (hit.actorId === 'player') {
        // M2：黄桃形态下，场上火区（含玩家自己点燃的油火）不伤自己；敌人命中不走这条入口，不受影响。
        if (!(this.transformed && PEACH_FORM.selfImmune)) {
          this.damagePlayer(damage);
        }
        continue;
      }
      const target = this.targets.find((entry) => entry.id === hit.actorId && entry.alive);
      // M1：同一片火区/油火算一个事件链，供连锁加分判定。
      if (target) this.damageCombatTarget(target, damage, 'fire', `fire:${hit.zoneId}`);
    }
    this.registry.set('scene.lastFireHazard', { at: now, hits: report });
  }

  /**
   * I11：教学推进——汇总本帧观测值、推进步骤、稳定补给、出口显隐，步骤变化时更新提示。
   * 只在教学模式运行；教学状态随场景重建清零，不带入正式局。
   */
  private updateTutorial(): void {
    const course = this.tutorialCourse;
    const player = this.playerSprite;
    if (!this.tutorialMode || !course || !player) return;
    const counters = this.tutorialCounters;
    counters.movedPx = Math.max(
      counters.movedPx,
      Math.hypot(player.x - this.tutorialSpawn.x, player.y - this.tutorialSpawn.y),
    );
    const world = this.interactionWorld;
    if (world && !counters.vineIgnited) {
      counters.vineIgnited = world.objects.some(
        (state) => state.definition.id === 'flammable_vine' && (state.burning || state.charred),
      );
    }
    if (this.surfaceGrid && !counters.waterFrozen) counters.waterFrozen = this.surfaceGrid.frozenTiles.length > 0;
    const snapshot = course.update(counters);
    this.tutorialSnapshot = snapshot;
    if (!snapshot.done && this.runState.health.alive) {
      const inventory = this.runState.inventory;
      const grants = tutorialResupply(
        course,
        (itemId) => inventory.quantityOf(itemId),
        (itemId) => this.itemRuntimes.filter((runtime) => runtime.definition.id === itemId).length,
      );
      for (const grant of grants) {
        inventory.grantItem(grant.itemId, grant.count);
        inventory.autoSlot(grant.itemId);
        const name = ITEM_CATALOG.get(grant.itemId)?.name ?? grant.itemId;
        this.showPickupText(`教学补给 +${grant.count} ${name}`, { x: player.x, y: player.y - 18 });
        this.registry.set('scene.lastTutorialSupply', { ...grant, stepId: snapshot.step?.id ?? null, at: this.worldNow });
      }
    }
    this.exitSprite?.setVisible(snapshot.exitOpen);
    const key = `${snapshot.index}|${snapshot.done}`;
    if (key === this.tutorialKey) return;
    this.tutorialKey = key;
    const step = snapshot.step;
    const instruction = step ? (this.touchMode ? step.mobileInstruction : step.instruction) : null;
    this.registry.set('scene.tutorial', {
      index: snapshot.index,
      total: snapshot.total,
      stepId: step?.id ?? null,
      title: step?.title ?? null,
      instruction,
      completed: snapshot.completed,
      exitOpen: snapshot.exitOpen,
      done: snapshot.done,
    });
    this.registry.set(
      'scene.tutorialHint',
      step ? `教学 ${snapshot.index + 1}/${snapshot.total} · ${step.title}\n${instruction}` : null,
    );
    if (snapshot.index > 0) this.audio?.playSfx('pickup');
  }

  /** I11：教学出口 E——完成教学；UIScene 读到 scene.tutorialComplete 后回标题（不转正式图）。 */
  private completeTutorial(): void {
    const course = this.tutorialCourse;
    if (!this.tutorialMode || !course || !this.tutorialSnapshot?.exitOpen || this.tutorialSnapshot.done) return;
    this.tutorialCounters.exitEntered = true;
    this.tutorialSnapshot = course.update(this.tutorialCounters);
    this.registry.set('demo.tutorialCompleted', true);
    this.registry.set('scene.tutorialComplete', { at: this.worldNow, completed: this.tutorialSnapshot.completed });
  }

  /** I30：目标与区域提示（程序文字，由 UIScene 显示）；内容变化时才写 registry。 */
  private updateGuidance(): void {
    const player = this.playerSprite;
    if (!player) return;
    const objective = this.objectiveText();
    const region = this.regionName(tileIndexOf(player.x), tileIndexOf(player.y));
    const key = `${objective}|${region}`;
    if (key === this.guidanceKey) return;
    this.guidanceKey = key;
    this.registry.set('scene.objective', objective);
    this.registry.set('scene.region', region);
  }

  private objectiveText(): string {
    if (this.tutorialMode) {
      const snapshot = this.tutorialSnapshot;
      if (!snapshot || snapshot.done) return '教学完成';
      return `教学 ${snapshot.index + 1}/${snapshot.total}：${snapshot.step?.title ?? ''}`;
    }
    if (this.sandboxMode) return '开发沙盒（无完成条件）';
    if (this.runState.progress.canEnterExit()) return '目标：Boss 已击败——到出口按 E 结算（也可继续探索）';
    return '目标：探索洞穴，找到并击败巨大骷髅';
  }

  private regionName(xTiles: number, yTiles: number): string {
    if (this.tutorialMode) return '教学场';
    const layerOne = this.activeMap?.layerOne;
    if (!layerOne) return '开发沙盒';
    const bossNode = layerOne.nodes.find((node) => node.role === 'boss');
    if (
      bossNode &&
      xTiles >= bossNode.bounds.xTiles && xTiles < bossNode.bounds.xTiles + bossNode.bounds.widthTiles &&
      yTiles >= bossNode.bounds.yTiles && yTiles < bossNode.bounds.yTiles + bossNode.bounds.heightTiles
    ) {
      return 'Boss 区域';
    }
    const theme = getThemeAt(layerOne.themes, xTiles, yTiles);
    return theme ? REGION_NAMES[theme] : '洞穴通道';
  }

  private updateEnemies(advancedMs: number): void {
    const player = this.playerSprite;
    if (!player) return;
    const now = this.worldNow;
    for (const enemy of this.enemies) {
      const status = this.statusOf(enemy.target.id);
      if (!this.runState.health.alive || !enemy.target.alive) {
        enemy.contactDamage = false;
        enemy.target.setVelocity(0, 0);
        continue;
      }
      if (now < status.frozenUntilMs) {
        enemy.contactDamage = false;
        // M7：冻结中的史莱姆（含桃金）表现为「冰块」——按冲量滑动、摩擦衰减、撞墙检测碎裂；
        // 其余敌人（甲虫/蠕虫）维持原有「冻结即速度清零」行为，不受本条改动影响。
        const isIceBlock = isIceBlockEnemy(enemy.config.id as FormalEnemyId);
        if (isIceBlock) {
          enemy.target.setOverlayTint(0x9fd8ff); // 冰块视觉占位：浅蓝 tint（提案 §7 画面阶段待定正式造型）。
          enemy.wasIceFrozen = true;
          const body = enemy.target.sprite.body as Phaser.Physics.Arcade.Body | null;
          const beforeSpeed = Math.hypot(status.iceVx, status.iceVy);
          const wallBlocked = body
            ? body.blocked.up || body.blocked.down || body.blocked.left || body.blocked.right
            : false;
          const physics = iceBlockPhysicsFor(enemy.config.id as FormalEnemyId);
          if (wallBlocked && iceShatterOnWall(beforeSpeed, physics.shatterSpeed)) {
            status.iceVx = 0;
            status.iceVy = 0;
            enemy.target.setVelocity(0, 0);
            enemy.target.setMotion(0, 0);
            this.registry.set('scene.lastIceShatter', { targetId: enemy.target.id, cause: 'wall', speed: Math.round(beforeSpeed), at: now });
            this.spawnEffect('effect_glass_shatter', { x: enemy.target.x, y: enemy.target.y }, { sizePx: 32 });
            this.damageCombatTarget(enemy.target, enemy.target.hp + 1, 'rule', `crash:${enemy.target.id}`);
            continue;
          }
          const slid = iceBlockSlide({ x: status.iceVx, y: status.iceVy }, advancedMs, physics.slideFriction);
          status.iceVx = slid.x;
          status.iceVy = slid.y;
          enemy.target.setVelocity(slid.x, slid.y);
          enemy.target.setMotion(slid.x, slid.y);
          enemy.target.syncLabel();
          continue;
        }
        enemy.target.setVelocity(0, 0);
        enemy.target.setMotion(0, 0);
        enemy.target.syncLabel();
        continue;
      }
      if (enemy.wasIceFrozen && isIceBlockEnemy(enemy.config.id as FormalEnemyId)) {
        enemy.target.setOverlayTint(null); // 解冻那一帧恢复 baseTint（桃金 tint 等），之后不再每帧调用。
      }
      enemy.wasIceFrozen = false;
      const slowed = now < status.slowedUntilMs;
      let vx = 0;
      let vy = 0;
      if (enemy.brain) {
        enemy.brain.setPosition(enemy.target.x, enemy.target.y);
        const navigation = enemy.navigator?.update(
          now,
          { x: enemy.target.x, y: enemy.target.y },
          player,
          enemy.config.aggroRangePx,
        );
        const canNavigate = !enemy.navigator || navigation?.target !== null && navigation?.target !== undefined;
        // I26：直线可见时把玩家脚点交给行为脑做「进入距离转预警」；绕路时只按阶段时长切换。
        const visiblePlayer = (!enemy.navigator || navigation?.direct) ? { x: player.x, y: player.y } : undefined;
        const behavior = enemy.brain.step(advancedMs, navigation?.target ?? player, canNavigate, visiblePlayer);
        enemy.action = behavior.action;
        enemy.behavior = behavior;
        enemy.hittable = behavior.hittable;
        enemy.contactDamage = canNavigate && behavior.contactDamage;
        if (canNavigate) {
          vx = behavior.vx * (slowed ? 0.5 : 1);
          vy = behavior.vy * (slowed ? 0.5 : 1);
        }
        enemy.target.sprite.setAlpha(behavior.underground ? 0.18 : 1);
        const body = enemy.target.sprite.body as Phaser.Physics.Arcade.Body | null;
        if (body) body.enable = !behavior.underground;
        // M6：甲虫俯冲中被墙挡住（Arcade body.blocked）——翻倒，原地可受击、无接触伤害，受击伤害 ×1.5。
        if (enemy.config.id === 'glow_beetle' && body) {
          const wallBlocked = body.blocked.up || body.blocked.down || body.blocked.left || body.blocked.right;
          if (crashStunDecision(behavior.action, wallBlocked, null, ENEMY_WEAKNESS_CONFIG.glow_beetle.crashMinItemMass)) {
            enemy.brain.stun(ENEMY_WEAKNESS_CONFIG.glow_beetle.stunMs);
            const stunned = enemy.brain.step(0, navigation?.target ?? player, canNavigate, visiblePlayer);
            enemy.action = stunned.action;
            enemy.behavior = stunned;
            enemy.hittable = stunned.hittable;
            enemy.contactDamage = false;
            vx = 0;
            vy = 0;
            this.registry.set('scene.lastCrashStun', { targetId: enemy.target.id, cause: 'wall', at: this.worldNow });
            this.spawnEffect(IMPACT_SPARK_TEXTURE, { x: enemy.target.x, y: enemy.target.y }, { sizePx: 28 });
          }
        }
        // M6：翻倒视觉占位——精灵旋转 180°（"倒地"），翻倒结束恢复正常朝向；只影响甲虫，不碰其它敌人表现。
        if (enemy.config.id === 'glow_beetle') {
          enemy.target.sprite.setAngle(behavior.action === 'stunned' ? 180 : 0);
        }
      } else {
        const velocity = chaseVelocityFor(enemy.target, player, enemy.config.speed * (slowed ? 0.5 : 1), enemy.config.aggroRangePx);
        enemy.contactDamage = velocity !== null;
        vx = velocity?.x ?? 0;
        vy = velocity?.y ?? 0;
      }
      if (now < status.knockbackUntilMs) {
        vx += status.knockbackX;
        vy += status.knockbackY;
      }
      enemy.target.setVelocity(vx, vy);
      enemy.target.setMotion(vx, vy);
      enemy.target.syncLabel();
    }
    this.drawEnemyTelegraphs();
  }

  /**
   * I23 / 设计 §6.2：子弹按上一帧→本帧线段扫掠——先查岩墙（DDA 射线，避免一步越过 16px 墙），
   * 再查线段上的道具（避免高速子弹跳过小道具），最后查射程。
   */
  private updateProjectiles(): void {
    const projectiles = this.projectiles;
    if (!projectiles) return;
    for (const child of [...projectiles.getChildren()]) {
      const projectile = child as Phaser.Physics.Arcade.Image;
      if (!projectile.active) continue;
      const origin = projectile.getData('origin') as Vector2 | undefined;
      const rangePx = projectile.getData('rangePx') as number | undefined;
      if (!origin || rangePx === undefined) continue;
      const previous = (projectile.getData('previous') as Vector2 | undefined) ?? origin;
      const current = { x: projectile.x, y: projectile.y };
      const segment = Math.hypot(current.x - previous.x, current.y - previous.y);
      const direction = normalizeAimVector(current.x - previous.x, current.y - previous.y);
      if (this.wallSource && direction && segment > 0) {
        const ray = raycastWalls(this.wallSource, previous, direction, segment);
        if (ray.blocked) {
          this.registry.set('scene.lastBulletWall', {
            bulletId: projectile.getData('bulletId') as string | undefined,
            at: this.worldNow,
            x: Math.round(ray.point.x),
            y: Math.round(ray.point.y),
          });
          this.destroyProjectile(projectile);
          continue;
        }
      }
      if (segment > 0) {
        for (const runtime of [...this.itemRuntimes]) {
          if (!projectile.active) break;
          if (!runtime.sprite.active) continue;
          const radius = runtime.radiusPx + BALL_CONFIG.bulletItemPaddingPx;
          if (distanceSquaredToSegment(runtime.sprite.x, runtime.sprite.y, previous, current) > radius * radius) continue;
          this.handleProjectileItem(projectile, runtime.sprite);
        }
      }
      if (!projectile.active) continue;
      projectile.setData('previous', current);
      if (isBeyondRange(origin, current, rangePx)) {
        this.destroyProjectile(projectile);
      }
    }
  }

  private syncCombatState(): void {
    const health = this.runState.health;
    this.registry.set('scene.trainingTarget', this.trainingTarget?.snapshot() ?? null);
    this.registry.set(
      'scene.enemies',
      this.enemies.map((enemy) => ({
        ...enemy.target.snapshot(),
        name: enemy.definition.name,
        strategyId: enemy.definition.behavior.strategy_id,
        aggroRangePx: enemy.config.aggroRangePx,
        attackIntervalMs: enemy.config.attackIntervalMs,
        contactDamage: enemy.contactDamage,
        statuses: activeActorStatuses(this.worldNow, this.statusOf(enemy.target.id)),
      })),
    );
    this.registry.set('scene.playerHealth', {
      hp: health.hp,
      maxHp: health.maxHp,
      alive: health.alive,
      invulnerableUntilMs: health.invulnerableUntil,
    });
    this.registry.set(
      'scene.status',
      this.runState.flow.mode === 'settlement'
        ? 'settlement'
        : health.alive ? 'playing' : 'dead',
    );
    this.registry.set('scene.projectiles', this.projectiles?.countActive(true) ?? 0);
    this.registry.set('scene.progress', this.runState.progress.snapshot());
    this.registry.set('scene.resourcesRemaining', this.resourceRuntimes.filter((resource) => !resource.collected).length);
  }

  private handleSceneResume(): void {
    this.audio?.setPaused(false);
    if (this.pausedForInventory) {
      // I11：教学「背包」步骤——打开并关闭背包一次。
      this.pausedForInventory = false;
      this.tutorialCounters.backpackCloses += 1;
    }
  }

  private handleScenePause(): void {
    // I17：打开背包/暂停、死亡、结算退出都自动取消预备，清理指示线并恢复倍率；恢复后不补算暂停时间。
    const reason: AimCancelReason = !this.runState.health.alive
      ? 'death'
      : this.runState.flow.mode === 'settlement'
        ? 'exit'
        : this.registry.get('ui.inventoryOpen') === true
          ? 'inventory'
          : 'pause';
    this.cancelAim(reason);
    if (reason === 'inventory') this.pausedForInventory = true;
    if (this.runState.flow.mode === 'settlement') {
      // 结算优先于黄桃形态：结束临时曲，避免结算界面继续循环形态音乐。
      this.audio?.stopSpecialMusic();
      this.audio?.setMusic('settlement');
      this.audio?.setPaused(false);
    } else {
      this.audio?.setPaused(true);
    }
    const controller = this.playerController;
    if (!controller) return;
    const snapshot = controller.halt();
    this.registry.set('scene.playerVelocity', snapshot.velocity);
    this.registry.set('scene.playerAnimation', snapshot.animation);
  }

  override update(_time: number, delta: number): void {
    // 先经 RunState 限幅并剔除页面隐藏期间的时间，再按慢动作倍率换算成世界时间（I01）。
    const realMs = this.runState.advance(delta);
    const advancedMs = this.runState.simulation.advance(realMs);
    this.updatePeachForm();
    this.updateTerrainCulling();
    this.updateProjectiles();
    this.updateEnemies(advancedMs);
    this.updateStatuses();
    this.updateDemoContent(advancedMs);
    this.updateTutorial();
    this.updateGuidance();
    this.updateLighting();
    this.updateWaterSurface();

    const controller = this.playerController;
    if (!controller || !this.runState.health.alive) {
      this.clearTouchAttack();
      this.updateInteractions(advancedMs);
      this.syncCombatState();
      this.refreshInteractionPrompt();
      this.publishFieldItems();
      return;
    }
    const snapshot = controller.update();
    const playerBody = this.playerSprite?.body as Phaser.Physics.Arcade.Body | null;
    let velocity = snapshot.velocity;
    if (playerBody && this.worldNow < this.playerKnockbackUntilMs) {
      playerBody.velocity.x += this.playerKnockbackX;
      playerBody.velocity.y += this.playerKnockbackY;
      velocity = { x: playerBody.velocity.x, y: playerBody.velocity.y };
    }
    if (playerBody && this.playerPull) {
      this.updatePlayerPull(advancedMs);
      velocity = { x: playerBody.velocity.x, y: playerBody.velocity.y };
    }
    this.registry.set('scene.playerFoot', snapshot.foot);
    this.registry.set('scene.playerVelocity', velocity);
    this.registry.set('scene.playerAnimation', snapshot.animation);
    this.registry.set('scene.playerTile', {
      x: tileIndexOf(snapshot.foot.x),
      y: tileIndexOf(snapshot.foot.y),
    });
    this.updateInteractions(advancedMs);
    this.syncCombatState();
    this.refreshInteractionPrompt();
    this.publishFieldItems();
    // I17：指示线/落点框按真实帧刷新（不随 35% 变慢）；I18：炮口方向占位线。
    this.refreshAim();
    if (this.touchAttackPointer) {
      if (this.touchAttackPointer.isDown) this.drawTouchAttackPreview();
      else this.clearTouchAttack();
    }
    this.drawLauncherDirections();
  }

  /**
   * I15：场上实例状态给背包 UI 读——按物品统计「停在场上可 E 回收」与「运动中/已装填/被捕获」的数量。
   * 内容变化时才写 registry。
   */
  private publishFieldItems(): void {
    const summary: Record<string, { recoverable: number; active: number }> = {};
    for (const runtime of this.itemRuntimes) {
      const entry = summary[runtime.definition.id] ?? { recoverable: 0, active: 0 };
      if (this.isRecoverableRuntime(runtime)) entry.recoverable += 1;
      else entry.active += 1;
      summary[runtime.definition.id] = entry;
    }
    const key = JSON.stringify(summary);
    if (key === this.fieldItemsKey) return;
    this.fieldItemsKey = key;
    this.registry.set('scene.fieldItems', summary);
  }
}