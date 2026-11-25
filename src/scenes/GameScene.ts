import Phaser from 'phaser';
import { ASSET_FILES } from '../assets/AssetLoader';
import { animationKeyFor } from '../assets/animations';
import { PlayerController } from '../entities/player/PlayerController';
import { resolveActiveMap, type ActiveMap } from '../game/activeMap';
import { BACKGROUND_COLOR } from '../game/config';
import { isDebugEnabled } from '../game/debug';
import { MAP_MARKER_DEPTH } from '../game/depths';
import { ITEM_CATALOG, WEAPON_CATALOG } from '../game/inventory/defaultInventory';
import { RunState } from '../game/RunState';
import { DEMO_TIMING_CONFIG } from '../game/progression/demoConfig';
import { cameraBoundsFor, CHARACTER_SCALE, TILE_SIZE, tileIndexOf, WORLD_CAMERA_ZOOM } from '../game/scaling';
import {
  AttackCooldown,
  HitOnce,
  MELEE_HALF_ANGLE_DEGREES,
  isBeyondRange,
  isWithinMeleeArc,
  normalizeAimVector,
  type Vector2,
} from '../systems/combat/attack';
import { CombatTarget } from '../systems/combat/CombatTarget';
import { BossBrain, type BossAttack } from '../systems/combat/bossBrain';
import { EnemyBrain, type FormalEnemyId } from '../systems/combat/enemyBehaviors';
import {
  directionalEffectRotation,
  muzzlePoint,
  projectileDirectionFromMuzzle,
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
  effectiveImpulse,
  payloadBudget,
  rollingStep,
  surfaceHeatTransfer,
} from '../systems/interaction/calculators';
import { heightAtRest, launchHeight, stepHeight, type HeightState } from '../systems/interaction/height';
import { matchingRules } from '../systems/interaction/ruleEngine';
import type { InteractionEntity } from '../systems/interaction/selector';
import { SurfaceGrid, type SurfaceChange } from '../systems/interaction/surfaceGrid';
import {
  InteractionWorld,
  actorInteractionEntity,
  itemInteractionEntity,
  objectInteractionEntity,
  resolveActorRuleEffects,
  type ActorRuleEffect,
  type ObjectPlacement,
} from '../systems/interaction/world';
import { TerrainGrid } from '../systems/map/TerrainGrid';
import { visibleChunkIndices, visibleWorldRect, type ChunkRect } from '../systems/map/terrainChunks';
import { arcadeBodyGeometry } from '../systems/physics/arcadeBody';
import playerData from '../data/gameplay/player.json';
import enemiesData from '../data/gameplay/enemies.json';
import bossesData from '../data/gameplay/bosses.json';
import objectsData from '../data/gameplay/objects.json';
import terrainData from '../data/gameplay/terrain.json';
import type {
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
const SLASH_ARC_TEXTURE = 'effect_slash_arc';
const EXPLOSION_TEXTURE = 'effect_explosion';
const REPULSION_RING_TEXTURE = 'effect_repulsion_ring';
const PICKUP_EFFECT_TEXTURE = 'effect_pickup';
const FIRE_BURST_TEXTURE = 'effect_fire_burst';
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
const ENEMY_DEPTH = 9;
const FORMAL_ENEMY_STATS: Readonly<Record<FormalEnemyId, { hp: number; speed: number; touchDamage: number; aggroRangePx: number }>> = {
  glow_beetle: { hp: 30, speed: 52, touchDamage: 3, aggroRangePx: 240 },
  green_slime: { hp: 24, speed: 38, touchDamage: 2, aggroRangePx: 200 },
  burrowing_worm: { hp: 36, speed: 44, touchDamage: 3, aggroRangePx: 220 },
  peach_slime: { hp: 70, speed: 42, touchDamage: 4, aggroRangePx: 240 },
};
const DEMO_BOSS_MAX_HP = 360;
const DEMO_BOSS_TOUCH_DAMAGE = 8;
const DEMO_BOSS_AGGRO_RANGE_PX = 280;
const DEMO_SUPPLY_INTERACT_PX = 42;
const DEMO_RESOURCE_INTERACT_PX = 28;
const DEMO_EXIT_INTERACT_PX = 30;
const DEMO_RIGHT_HOLD_SLOW_MS = 220;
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

/** 墙侧面与阴影要越过分块边界显示，因此视口向四周多留一段余量再判定可见块。 */
const TERRAIN_CULL_MARGIN_PX = 256;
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
const SANDBOX_OBJECT_DEPTH = 5;
const THROW_DEPTH = 11;
const PLACED_DEPTH = 7;
const THROW_COOLDOWN_MS = 250;
const THROW_HIT_RADIUS = 12;
const THROW_SPAWN_OFFSET_Y = -8;
const AREA_BURST_FADE_MS = 420;
const ICE_OVERLAY_DEPTH = 2;
const OIL_OVERLAY_DEPTH = 3;
const PLACE_DISTANCE_PX = 28;
/** 捡回落地道具的距离：比交互半径宽一点，32×32 的角色不用精确踩在道具上。 */
const PICKUP_RADIUS_PX = 30;
/** 磁铁按扔出去处理：落地停住后才开始周期吸附（工程占位，等 P 系列定案）。 */
const MAGNET_THROW_SPEED = 220;
const MAGNET_THROW_RANGE_PX = 140;
/** 落在不可到达处的道具约 6 秒后回到玩家附近（docs/qoder准备去做.md 已确认口径）。 */
const ITEM_STRANDED_MS = 6000;
const ITEM_RETURN_OFFSET_X = 18;
const ITEM_RETURN_OFFSET_Y = 6;
/** 抓钩绳索/钩头的表现时长：纯视觉，不影响拉拽判定。 */
const TETHER_ROPE_MS = 260;
const TETHER_HOOK_SIZE_PX = 16;
const LAUNCHER_INTERACT_PX = 52;
const BOMB_FUSE_MS = 90;
const BOMB_BLAST_RADIUS = 48;
const BOMB_BLAST_IMPULSE = 360;
const MAGNET_INTERVAL_MS = 500;
/** D26：磁铁放置当帧立即结算一次，倍率为工程占位。 */
const MAGNET_PLACEMENT_BOOST = 3;
const MAGNET_CAPTURE_PX = INTERACTION_PLACEHOLDERS.captureRadiusPx;
const REPULSION_RADIUS = 64;
/** D26：球-球碰撞的对冷却与动量传递系数，均为工程占位。 */
const ITEM_PAIR_COLLISION_MS = 120;
const ITEM_COLLISION_TRANSFER = 0.5;
const TETHER_RANGE_PX = 192;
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
  groundY: number;
  placed: boolean;
  /** 扔出去的设备：滚动停止后才转为 placed（磁铁落地才开始吸）。 */
  settleToPlace: boolean;
  armed: boolean;
  triggered: boolean;
  captured: boolean;
  restSinceMs: number | null;
  /** 停在墙里/深水里的道具开始计时的时刻（超时后搬回玩家脚边）。 */
  strandedSinceMs: number | null;
  nextAttractMs: number;
  angle: number;
  loadedItemId: string | null;
  lastFireMs: number;
  surfaceHeat: number;
}

interface EnemyStatusRuntime {
  frozenUntilMs: number;
  slowedUntilMs: number;
  scaldedUntilMs: number;
  knockbackUntilMs: number;
  knockbackX: number;
  knockbackY: number;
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
  action?: string;
}

interface ResourceRuntime {
  id: string;
  sprite: Phaser.GameObjects.Image;
  collected: boolean;
}

interface BossRuntime {
  target: CombatTarget;
  brain: BossBrain;
  lastAttack: BossAttack | null;
  lastState: string;
  phase: 1 | 2;
}

/** Day-1 场景：移动/碰撞/库存 HUD + 手枪/刀攻击 + 训练靶 + 3 个基础 AI 敌人。 */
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
  /** cave_test 沙盒专属内容（训练靶、调试敌人、固定沙盒物体）不进正式第一层。 */
  private sandboxMode = true;
  private activeMap?: ActiveMap;
  private boss?: BossRuntime;
  private resourceRuntimes: ResourceRuntime[] = [];
  private exitSprite?: Phaser.GameObjects.Image;
  private bossEffects?: Phaser.GameObjects.Graphics;
  private rightHeld = false;
  private rightHeldMs = 0;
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
  private lastContact: object | null = null;
  private lastItemCollision: object | null = null;
  private enemyStatuses = new Map<string, EnemyStatusRuntime>();
  private transformed = false;
  private steamGraphics?: Phaser.GameObjects.Graphics;
  private readonly steamGate = new ContactAttackGate();
  private readonly itemContactGate = new ContactAttackGate();
  private playerFrozenUntilMs = 0;
  private playerSlowedUntilMs = 0;
  private playerScaldedUntilMs = 0;
  private playerKnockbackUntilMs = 0;
  private playerKnockbackX = 0;
  private playerKnockbackY = 0;

  constructor(runState: RunState) {
    super(GAME_SCENE_KEY);
    this.runState = runState;
  }

  create(): void {
    this.audio = new AudioDirector(this);
    this.audio.setPaused(false);
    this.audio.setMusic(this.runState.flow.mode === 'tutorial' ? 'tutorial' : 'layer_one');
    const activeMap = resolveActiveMap(this.runState);
    this.activeMap = activeMap;
    this.sandboxMode = activeMap.source === 'cave_test';
    this.boss = undefined;
    this.resourceRuntimes = [];
    this.exitSprite = undefined;
    this.bossEffects = undefined;
    this.rightHeld = false;
    this.rightHeldMs = 0;
    this.slowMotion = false;
    this.runState.simulation.reset();
    this.time.timeScale = 1;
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
    this.playerFrozenUntilMs = 0;
    this.playerSlowedUntilMs = 0;
    this.playerScaldedUntilMs = 0;
    this.playerKnockbackUntilMs = 0;
    this.playerKnockbackX = 0;
    this.playerKnockbackY = 0;
    this.steamGate.reset();
    this.itemContactGate.reset();
    this.itemPairGate.reset();
    this.grid = grid;
    const terrainLayer = factory.createTerrainLayer(grid, activeMap.layerOne?.surface, activeMap.layerOne?.themes);
    this.terrainLayer = terrainLayer;
    const { count: terrainTiles, blockers } = terrainLayer;
    const spawnX = (level.spawn.x_tiles + 0.5) * TILE_SIZE;
    const spawnY = (level.spawn.y_tiles + 0.5) * TILE_SIZE;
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
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleSceneShutdown, this);
    this.input.mouse?.disableContextMenu();
    this.createCombat(blockers, factory);
    this.createInteractions(grid, factory, level, blockers);
    this.grantDebugSupply();

    const bounds = cameraBoundsFor(grid.widthTiles, grid.heightTiles);
    this.physics.world.setBounds(0, 0, bounds.width, bounds.height);
    this.cameras.main.setBounds(0, 0, bounds.width, bounds.height);
    this.cameras.main.startFollow(playerSprite, true, 1, 1);
    this.cameras.main.setZoom(WORLD_CAMERA_ZOOM);
    this.cameras.main.setBackgroundColor(BACKGROUND_COLOR);
    this.initTerrainCulling(terrainLayer);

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
    this.registry.set('scene.tutorialHint', this.runState.flow.mode === 'tutorial'
      ? '教学：WASD 移动，左键攻击，右键使用道具，Tab 打开背包/制作，E 开补给箱或拾取。按 N 可跳过教学。'
      : null);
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
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.handlePointerDown, this);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.handlePointerUp, this);
    this.input.on('gameout', this.handlePointerUp, this);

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
      const runtime: EnemyRuntime = { config, definition, target };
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
    const peachNode = layerOne.nodes.find((node) => node.role === 'hub');
    const encounters = peachNode
      ? [...layerOne.encounters, {
          encounter_id: 'enc_peach_special',
          enemy_ids: ['peach_slime'],
          x_tiles: peachNode.center.xTiles,
          y_tiles: peachNode.center.yTiles,
          repeatable: false,
        }]
      : layerOne.encounters;
    for (const encounter of encounters) {
      for (const enemyId of encounter.enemy_ids) {
        const formalId = enemyId as FormalEnemyId;
        if (!(formalId in FORMAL_ENEMY_STATS)) continue;
        const definition = requireEnemy(formalId === 'peach_slime' ? 'green_slime' : formalId);
        const stats = FORMAL_ENEMY_STATS[formalId];
        const base = ENEMY_PLACEHOLDERS[0];
        if (!base) continue;
        const config: EnemyPlaceholderConfig = {
          ...base,
          id: formalId,
          maxHp: stats.hp,
          speed: stats.speed,
          touchDamage: stats.touchDamage,
          aggroRangePx: stats.aggroRangePx,
          spawnTile: { x: encounter.x_tiles, y: encounter.y_tiles },
        };
        const bodyRaw = arcadeBodyGeometry(
          factory.anchorOf(definition.asset_id),
          factory.frameSizeOf(definition.asset_id),
          definition.collision,
        );
        const target = new CombatTarget(this, {
          id: `${encounter.encounter_id}:${formalId}`,
          texture: definition.asset_id,
          x: (encounter.x_tiles + 0.5) * TILE_SIZE,
          y: (encounter.y_tiles + 0.5) * TILE_SIZE,
          maxHp: stats.hp,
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
        const brain = new EnemyBrain(formalId, config.speed);
        brain.reset(target.x, target.y);
        const runtime: EnemyRuntime = { config, definition, target, brain };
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
    const bossTarget = new CombatTarget(this, {
      id: 'boss_ancient_skeleton',
      texture: bossDefinition.asset_id,
      x: (bossNode.center.xTiles + 0.5) * TILE_SIZE,
      y: (bossNode.center.yTiles + 0.5) * TILE_SIZE,
      maxHp: DEMO_BOSS_MAX_HP,
      body: bossBodyRaw,
      animations: { idle: 'idle', move: 'walk', hurt: 'hurt', death: 'death' },
      depth: 12,
      immovable: true,
      onChange,
    });
    const brain = new BossBrain();
    this.boss = { target: bossTarget, brain, lastAttack: null, lastState: 'idle', phase: 1 };
    this.physics.add.collider(bossTarget.sprite, blockers);
    this.physics.add.overlap(player, bossTarget.sprite, () => {
      if (this.boss?.target.alive) this.damagePlayer(DEMO_BOSS_TOUCH_DAMAGE);
    });
    this.bossEffects = this.add.graphics().setDepth(8);

    this.resourceRuntimes = layerOne.resourcePoints.map((point, index) => {
      const sprite = this.add
        .image((point.xTiles + 0.5) * TILE_SIZE, (point.yTiles + 0.5) * TILE_SIZE, 'resource_crystal_shard')
        .setDepth(7);
      this.tweens.add({ targets: sprite, y: sprite.y - 3, yoyo: true, repeat: -1, duration: 900, delay: index * 70 });
      return { id: `resource-${index + 1}`, sprite, collected: false };
    });
    this.registry.set('scene.resources', this.resourceRuntimes.length);
    this.registry.set('scene.boss', bossTarget.snapshot());
    this.registry.set('scene.exitActive', false);
    this.registry.set('scene.supply', {
      opened: this.runState.progress.supplyOpened,
      firstOpen: false,
      points: this.runState.progress.points,
    });
  }

  private createInteractions(
    grid: TerrainGrid,
    factory: SpriteFactory,
    level: LevelDefinition,
    blockers: Phaser.Physics.Arcade.StaticGroup,
  ): void {
    const surface = new SurfaceGrid(grid);
    this.surfaceGrid = surface;
    // 沙盒物体（藤蔓/弹簧/水池/发射器）属于 cave_test 的交互回归用例，
    // 正式第一层的物体一律来自生成的 object_placements（补给站 + 装饰点）。
    const placements = this.sandboxMode
      ? [...SANDBOX_OBJECT_PLACEMENTS]
      : this.levelObjectPlacements(level, OBJECT_FILE.entries);
    if (!this.sandboxMode && this.activeMap?.layerOne) {
      const formalProps = ['spring', 'flammable_vine', 'metal_scrap', 'spring', 'flammable_vine', 'metal_scrap'];
      this.activeMap.layerOne.encounters.slice(0, formalProps.length).forEach((encounter, index) => {
        const definitionId = formalProps[index];
        if (definitionId) placements.push({ objectId: definitionId, x: encounter.x_tiles, y: encounter.y_tiles });
      });
    }
    const world = new InteractionWorld(
      OBJECT_FILE.entries,
      placements,
      surface,
      TILE_SIZE,
    );
    this.interactionWorld = world;
    this.surfaceGraphics = this.add.graphics().setDepth(ICE_OVERLAY_DEPTH);
    this.oilGraphics = this.add.graphics().setDepth(OIL_OVERLAY_DEPTH);
    this.steamGraphics = this.add.graphics().setDepth(PLACED_DEPTH + 1);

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
    this.physics.add.overlap(items, playerSprite, (itemSprite) => {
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
      this.physics.add.overlap(items, target.sprite, (itemSprite) => {
        this.handleItemTarget(itemSprite as Phaser.Physics.Arcade.Image, target);
      });
    }

    const keyboard = this.input.keyboard;
    if (keyboard) {
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
      keyboard.on('keydown-E', this.handleLoadKey, this);
    }

    if (!this.sandboxMode && this.activeMap?.layerOne) {
      const gate = this.activeMap.layerOne.bossGate;
      this.exitSprite = this.add
        .image((gate.xTiles + 0.5) * TILE_SIZE, (gate.yTiles + 0.5) * TILE_SIZE, 'object_layer_gate')
        .setOrigin(0.5, 1)
        .setDepth(6)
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
    const enabled = isDebugEnabled() && this.sandboxMode;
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
        this.burstItem(runtime, 'projectile_hit', { x: other.sprite.x, y: other.sprite.y });
        if (tags.includes('detonatable')) this.activateBomb(other, 'heat_source');
        return true;
      }
      if (tags.includes('detonatable') && other.armed) {
        this.activateBomb(other, 'impact_source');
        return true;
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

  /** R11：投出/滚动的球也能撞动其它道具，包括已经滚停的球（D26）。 */
  private tryItemCollision(runtime: ItemRuntime, current: Vector2): boolean {
    if (this.isFragile(runtime.definition)) return false;
    const body = runtime.sprite.body as Phaser.Physics.Arcade.Body | null;
    if (!body || body.velocity.length() < INTERACTION_PLACEHOLDERS.rollingStopSpeed) {
      return false;
    }
    const source = this.runtimeEntity(runtime);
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
      // 斥力球的碰撞由自身触发路径处理，避免在这里重复结算 R21。
      if (
        !rules.some((rule) => rule.design_rule_id === 'R11') ||
        rules.some((rule) => rule.design_rule_id === 'R21')
      ) {
        continue;
      }
      const pairKey =
        runtime.id < other.id ? `${runtime.id}|${other.id}` : `${other.id}|${runtime.id}`;
      if (!this.itemPairGate.tryStart(pairKey, this.time.now, ITEM_PAIR_COLLISION_MS)) {
        return true;
      }
      const otherBody = other.sprite.body as Phaser.Physics.Arcade.Body | null;
      const relativeX = body.velocity.x - (otherBody?.velocity.x ?? 0);
      const relativeY = body.velocity.y - (otherBody?.velocity.y ?? 0);
      const relativeSpeed = Math.hypot(relativeX, relativeY);
      if (relativeSpeed < INTERACTION_PLACEHOLDERS.rollingStopSpeed) return true;
      const direction =
        normalizeAimVector(
          other.sprite.x - runtime.sprite.x,
          other.sprite.y - runtime.sprite.y,
        ) ?? runtime.direction;
      const mass = Math.max(0.0001, runtime.definition.physical.mass);
      const impulse = relativeSpeed * mass * ITEM_COLLISION_TRANSFER;
      const effect = resolveActorRuleEffects('collision', source, target, {
        mass,
        speed: relativeSpeed,
        impulse,
        direction,
      });
      if (effect.ruleIds.length === 0) return true;
      this.applyActorEffects([effect]);
      body.velocity.x -= (direction.x * effect.impulse) / mass;
      body.velocity.y -= (direction.y * effect.impulse) / mass;
      this.lastItemCollision = {
        at: this.time.now,
        sourceId: runtime.id,
        targetId: other.id,
        sourceItemId: runtime.definition.id,
        targetItemId: other.definition.id,
        relativeSpeed,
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
    if (!this.springGate.tryStart(springId, this.time.now, result.launch.retriggerMs)) {
      return false;
    }

    runtime.direction = { x: body.velocity.x / speed, y: body.velocity.y / speed };
    runtime.gravity = result.launch.gravity;
    runtime.groundY = runtime.sprite.y;
    runtime.height = launchHeight(result.launch.verticalVelocity);
    // 保留来源水平速度：弹簧只补充伪高度，不把球钉在原地。
    this.springLaunches += 1;
    this.lastSpringLaunch = {
      objectId: springId,
      itemId: runtime.definition.id,
      designRuleId: result.designRuleId,
      ruleIds: result.ruleIds,
      at: this.time.now,
      verticalVelocity: result.launch.verticalVelocity,
      gravity: result.launch.gravity,
    };
    this.registry.set('scene.lastSpringLaunch', this.lastSpringLaunch);
    this.registry.set('scene.springLaunches', this.springLaunches);
    return true;
  }

  private applyRollingFriction(runtime: ItemRuntime, deltaMs: number): void {
    const body = runtime.sprite.body as Phaser.Physics.Arcade.Body | null;
    const surface = this.surfaceGrid;
    if (!body || !surface) return;
    const speed = body.velocity.length();
    if (speed <= 0) return;
    const surfaceFriction = surface.frictionAt(
      tileIndexOf(runtime.sprite.x),
      tileIndexOf(runtime.sprite.y),
    );
    const next = rollingStep(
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

  /** 分块显隐只在可见集合变化时写属性，每帧只重算视口矩形。 */
  private initTerrainCulling(layer: TerrainLayer): void {
    this.chunkRects = layer.chunks.map((chunk) => chunk.rect);
    this.chunkObjects = layer.chunks.map((chunk) => chunk.objects);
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
    const view = visibleWorldRect(
      camera.scrollX,
      camera.scrollY,
      camera.width,
      camera.height,
      camera.zoom,
    );
    const visible = visibleChunkIndices(chunks, TILE_SIZE, view, TERRAIN_CULL_MARGIN_PX);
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
      supplyChest: layerOne.supplyChest,
      healPoint: layerOne.healPoint,
      bossGate: layerOne.bossGate,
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
   * 地图生成的验收标记：出生点 / 补给箱 / 治疗点 / Boss 场入口用程序化 Graphics + Text 标出，
   * 供浏览器走位验证可达性；正式美术与消费逻辑属于后续模块，不新增 asset_id。
   * 终端已随 D29 废弃，出口在击败 Boss 后才生成，因此这里只标 Boss 场入口。
   */
  private drawLayerOneMarkers(layerOne: ActiveMap['layerOne']): void {
    this.mapMarkerTexts = [];
    if (!layerOne) return;
    const markers: { label: string; xTiles: number; yTiles: number; color: number }[] = [
      { label: '出生点', xTiles: layerOne.spawn.xTiles, yTiles: layerOne.spawn.yTiles, color: 0x8ad3ff },
      { label: '补给点', xTiles: layerOne.supplyChest.xTiles, yTiles: layerOne.supplyChest.yTiles, color: 0xffd166 },
      { label: '治疗点', xTiles: layerOne.healPoint.xTiles, yTiles: layerOne.healPoint.yTiles, color: 0x7be495 },
      { label: 'Boss 场入口', xTiles: layerOne.bossGate.xTiles, yTiles: layerOne.bossGate.yTiles, color: 0xff6b6b },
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
    for (const runtime of [...this.itemRuntimes]) {
      const sprite = runtime.sprite;
      if (!sprite.active) {
        this.dropItem(runtime);
        continue;
      }
      if (runtime.placed) {
        if (runtime.definition.tags.includes('attraction_source')) this.updateMagnet(runtime);
        this.updateStrandedItem(runtime);
        continue;
      }

      if (runtime.height.airborne) {
        const before = runtime.height;
        const next = stepHeight(before, runtime.gravity, deltaMs);
        if (next.airborne) {
          runtime.height = next;
          sprite.y = runtime.groundY - next.height;
        } else {
          const source: InteractionEntity = {
            ...this.runtimeEntity(runtime),
            states: { ...this.runtimeEntity(runtime).states, motion: 'airborne' },
          };
          const landing =
            this.interactionWorld?.resolveLanding(
              source,
              Math.max(0, before.height),
              before.verticalVelocity,
            ) ?? null;
          const bounce = landing
            ? effectiveImpulse(landing.impulse, runtime.definition.physical.mass)
            : 0;
          const body = sprite.body as Phaser.Physics.Arcade.Body | null;
          const velocity = body?.velocity;
          const currentSpeed = velocity?.length() ?? 0;
          const direction =
            velocity && currentSpeed > 0
              ? { x: velocity.x / currentSpeed, y: velocity.y / currentSpeed }
              : runtime.direction;
          const total = currentSpeed + bounce;
          const speed = total >= INTERACTION_PLACEHOLDERS.rollingStopSpeed ? total : 0;
          sprite.y = runtime.groundY;
          sprite.setVelocity(direction.x * speed, direction.y * speed);
          runtime.height = heightAtRest();
          if (runtime.definition.tags.includes('detonatable') && runtime.armed) {
            this.maybeTriggerBomb(runtime, landing?.impulse ?? 0);
          }
          this.registry.set('scene.lastLanding', {
            itemId: runtime.definition.id,
            at: this.time.now,
            designRuleId: landing?.designRuleId ?? null,
            ruleIds: landing?.ruleIds ?? [],
            impulse: landing?.impulse ?? 0,
            speed,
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

      const current = { x: sprite.x, y: sprite.y };
      if (this.tryItemObject(runtime, current)) {
        runtime.previous = current;
        continue;
      }
      this.applyItemContact(runtime);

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
        const stuckInWater =
          terrain === 'water' &&
          this.surfaceGrid?.isWalkable(tileIndexOf(current.x), tileIndexOf(current.y)) === false;
        const outOfThrowRange =
          runtime.rangePx > 0 && isBeyondRange(runtime.origin, current, runtime.rangePx);
        const stoppedRolling =
          this.itemSpeed(sprite) <= INTERACTION_PLACEHOLDERS.rollingStopSpeed;
        // 贴墙、陷进未结冰深水、滚出射程、速度归零四种情况一律「停下结算」：
        // 保留型道具转成场上实例，斥力球进入停留计时（R21 除碰撞外的第二个触发入口）。
        if (terrain === 'wall' || stuckInWater || outOfThrowRange || stoppedRolling) {
          sprite.setVelocity(0, 0);
          if (this.settleItem(runtime, current)) {
            runtime.previous = current;
            continue;
          }
          this.updateRepulsionRest(runtime);
          runtime.previous = current;
          continue;
        }
        this.applyRollingFriction(runtime, deltaMs);
      }
      this.updateRepulsionRest(runtime);
      runtime.previous = current;
    }
  }

  private itemSpeed(sprite: Phaser.Physics.Arcade.Image): number {
    const body = sprite.body as Phaser.Physics.Arcade.Body | null;
    return body?.velocity.length() ?? 0;
  }

  /**
   * 保留型道具落地即转为「场上的一个实例」：停止推进、进入放置深度，之后可走近按 E 捡回。
   * 返回 false 表示该道具不走这套流程（瓶子破碎、斥力球按停留计时起爆）。
   */
  private settleItem(runtime: ItemRuntime, at: Vector2): boolean {
    if (!runtime.settleToPlace) return false;
    if (runtime.definition.inventory.mode !== 'recoverable') return false;
    runtime.settleToPlace = false;
    runtime.placed = true;
    runtime.strandedSinceMs = null;
    runtime.sprite.setVelocity(0, 0);
    runtime.sprite.setDepth(PLACED_DEPTH);
    if (runtime.definition.tags.includes('attraction_source')) {
      this.updateMagnet(runtime, { forceScale: MAGNET_PLACEMENT_BOOST, immediate: true });
    }
    this.registry.set('scene.lastSettle', {
      itemId: runtime.definition.id,
      at: this.time.now,
      x: Math.round(at.x),
      y: Math.round(at.y),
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
      runtime.strandedSinceMs = this.time.now;
      return;
    }
    if (this.time.now - runtime.strandedSinceMs < ITEM_STRANDED_MS) return;
    const player = this.playerSprite;
    if (!player) return;
    const body = sprite.body as Phaser.Physics.Arcade.Body | null;
    const x = player.x + ITEM_RETURN_OFFSET_X;
    const y = player.y + ITEM_RETURN_OFFSET_Y;
    body?.reset(x, y);
    sprite.setVelocity(0, 0);
    runtime.origin = { x, y };
    runtime.previous = { x, y };
    runtime.strandedSinceMs = null;
    this.registry.set('scene.lastStrandedReturn', {
      itemId: runtime.definition.id,
      at: this.time.now,
      x: Math.round(x),
      y: Math.round(y),
    });
  }

  private updateRepulsionRest(runtime: ItemRuntime): void {
    if (!runtime.definition.tags.includes('repulsion_source') || runtime.triggered) return;
    const body = runtime.sprite.body as Phaser.Physics.Arcade.Body | null;
    if (!body) return;
    if (body.velocity.length() > INTERACTION_PLACEHOLDERS.rollingStopSpeed) {
      runtime.restSinceMs = null;
      return;
    }
    if (runtime.restSinceMs === null) {
      runtime.restSinceMs = this.time.now;
      return;
    }
    if (this.time.now - runtime.restSinceMs >= INTERACTION_PLACEHOLDERS.repulsionRestMs) {
      this.triggerRepulsion(runtime);
    }
  }

  private triggerRepulsion(runtime: ItemRuntime): void {
    const world = this.interactionWorld;
    if (!world || runtime.triggered) return;
    runtime.triggered = true;
    const center = { x: runtime.sprite.x, y: runtime.sprite.y };
    const source = this.runtimeEntity(runtime);
    const impulse = Number(runtime.definition.payload?.radial_impulse ?? 0);
    const result = world.repulsionAt(
      source,
      center,
      REPULSION_RADIUS,
      impulse,
      this.actorEntities(runtime),
    );
    this.applyActorEffects(result.effects);
    this.spawnAreaBurst(center, REPULSION_RADIUS, runtime.definition);
    this.lastBlast = {
      itemId: runtime.definition.id,
      kind: 'repulsion',
      at: this.time.now,
      ruleIds: result.ruleIds,
      designRuleIds: result.designRuleIds,
      affected: result.effects.map((effect) => effect.targetId),
    };
    this.registry.set('scene.lastBlast', this.lastBlast);
    this.dropItem(runtime);
    this.syncInteractionState();
  }

  private updateMagnet(
    runtime: ItemRuntime,
    options: { forceScale?: number; immediate?: boolean } = {},
  ): void {
    const world = this.interactionWorld;
    if (!world) return;
    if (!options.immediate && this.time.now < runtime.nextAttractMs) return;
    runtime.nextAttractMs = this.time.now + MAGNET_INTERVAL_MS;
    const radius = Number(runtime.definition.payload?.radius_px ?? 96);
    const source = this.runtimeEntity(runtime);
    const result = world.attractTick(
      source,
      { x: runtime.sprite.x, y: runtime.sprite.y },
      radius,
      this.actorEntities(runtime),
      options.forceScale ?? 1,
    );
    this.applyActorEffects(result.effects);
    for (const effect of result.effects) {
      const target = this.itemRuntimes.find((entry) => entry.id === effect.targetId);
      if (!target) continue;
      const distance = Math.hypot(
        target.sprite.x - runtime.sprite.x,
        target.sprite.y - runtime.sprite.y,
      );
      if (distance <= MAGNET_CAPTURE_PX) {
        const rules = matchingRules('near_center', source, this.runtimeEntity(target));
        const canCapture = rules.some((rule) =>
          rule.effects.some(
            (entry) => entry.type === 'change_state' && entry.state_id === 'locked',
          ),
        );
        if (canCapture) {
          target.captured = true;
          target.sprite.setVelocity(0, 0);
          target.sprite.setPosition(runtime.sprite.x, runtime.sprite.y - 6);
        }
      }
    }
    this.lastAttract = {
      itemId: runtime.definition.id,
      at: this.time.now,
      ruleIds: result.ruleIds,
      designRuleIds: result.designRuleIds,
      affected: result.effects.map((effect) => effect.targetId),
    };
    this.registry.set('scene.lastAttract', this.lastAttract);
  }

  private maybeTriggerBomb(runtime: ItemRuntime, impactImpulse: number): void {
    if (!runtime.armed || runtime.triggered) return;
    const threshold = runtime.definition.physical.impact_threshold;
    if (impactImpulse < threshold) return;
    const target = this.placedEntity(runtime);
    const source: InteractionEntity = {
      ...this.runtimeEntity(runtime),
      tags: [...new Set([...runtime.definition.tags, 'impact_source'])],
    };
    const rules = matchingRules('landed', source, target);
    if (
      rules.some((rule) =>
        rule.effects.some(
          (effect) => effect.type === 'activate' && effect.calculator_id === 'impact_impulse',
        ),
      )
    ) {
      this.triggerBomb(runtime);
    }
  }

  private activateBomb(bomb: ItemRuntime, sourceKind: 'heat_source' | 'impact_source'): void {
    if (!bomb.armed || bomb.triggered) return;
    const target = this.placedEntity(bomb);
    const sourceEntity = actorInteractionEntity(
      `${sourceKind}-${this.time.now}`,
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
    this.applyActorEffects(result.effects);
    this.spawnAreaBurst(center, BOMB_BLAST_RADIUS, bomb.definition);
    if (result.igniteTargets.length > 0) this.refreshSandboxVisuals();
    this.dropItem(bomb);
    for (const other of [...this.itemRuntimes]) {
      if (
        other !== bomb &&
        other.definition.tags.includes('detonatable') &&
        other.armed &&
        !other.triggered &&
        Math.hypot(other.sprite.x - center.x, other.sprite.y - center.y) <= BOMB_BLAST_RADIUS
      ) {
        this.triggerBomb(other);
      }
    }
    this.lastBlast = {
      itemId: bomb.definition.id,
      kind: 'bomb',
      at: this.time.now,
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

  /** 只与岩墙格碰撞：深水交给落点采样处理，弹空中的道具可以掠过头顶的墙。 */
  private canCollideWithBlocker(
    itemSprite: Phaser.Physics.Arcade.Image,
    blocker: Phaser.Physics.Arcade.Sprite,
  ): boolean {
    const runtime = this.runtimeOf(itemSprite);
    if (!runtime) return false;
    if (runtime.height.airborne || runtime.captured) return false;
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
    // R21 是「碰撞触发 + 停留触发」双入口：撞墙当帧直接起爆，否则球会一路滚回玩家脚边都不炸。
    if (runtime.definition.tags.includes('repulsion_source')) {
      this.triggerRepulsion(runtime);
      return;
    }
    this.settleItem(runtime, { x: itemSprite.x, y: itemSprite.y });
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
      this.time.now,
      this.playerTile(),
      actors,
    );
    this.applyActorEffects(result.actorEffects);
    this.spawnAreaBurst(center, payloadBudget(definition.payload).radiusPx, definition);
    if (this.isFragile(definition)) {
      this.spawnEffect(GLASS_SHATTER_TEXTURE, center, {
        depth: PLACED_DEPTH + 2,
        sizePx: 26,
      });
    }
    if (result.iceChanges.length > 0) this.applySurfaceChanges(result.iceChanges);
    if (result.oilTiles.length > 0) this.drawSurfaceOverlay();
    if (result.igniteTargets.length > 0 || result.extinguishedTargets.length > 0) {
      this.refreshSandboxVisuals();
    }
    for (const other of [...this.itemRuntimes]) {
      if (
        other.definition.tags.includes('detonatable') &&
        other.armed &&
        !other.triggered &&
        Math.hypot(other.sprite.x - center.x, other.sprite.y - center.y) <=
          payloadBudget(definition.payload).radiusPx + THROW_HIT_RADIUS
      ) {
        if (definition.tags.includes('heat_source')) this.activateBomb(other, 'heat_source');
      }
    }
    this.lastPayload = {
      itemId: definition.id,
      event,
      at: this.time.now,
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
  }

  private runtimeEntity(runtime: ItemRuntime, at?: Vector2): InteractionEntity {
    const x = at?.x ?? runtime.sprite.x;
    const y = at?.y ?? runtime.sprite.y;
    const states: Record<string, string> = {};
    if (runtime.height.airborne) states['motion'] = 'airborne';
    if (runtime.armed) states['lifecycle'] = 'armed';
    if (runtime.triggered) states['lifecycle'] = 'triggered';
    if (runtime.captured) states['device'] = 'locked';
    return itemInteractionEntity(runtime.definition, x, y, runtime.definition.payload, {
      id: runtime.id,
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
    if (this.time.now < this.playerFrozenUntilMs) states['thermal'] = 'frozen';
    if (this.time.now < this.playerSlowedUntilMs) states['movement_modifier'] = 'slowed';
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
    if (this.time.now < status.frozenUntilMs) states['thermal'] = 'frozen';
    if (this.time.now < status.slowedUntilMs) states['movement_modifier'] = 'slowed';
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
      };
      this.enemyStatuses.set(enemyId, status);
    }
    return status;
  }

  private applyActorEffects(effects: readonly ActorRuleEffect[]): void {
    if (effects.length === 0) return;
    const now = this.time.now;
    const report = effects.map((effect) => ({
      targetId: effect.targetId,
      ruleIds: effect.ruleIds,
      designRuleIds: effect.designRuleIds,
      damage: effect.damage,
      impulse: effect.impulse,
      statuses: effect.statuses,
    }));
    for (const effect of effects) {
      if (effect.targetId === 'player') {
        if (effect.damage > 0) this.damagePlayer(effect.damage);
        if (effect.statuses.includes('frozen')) {
          this.playerFrozenUntilMs = Math.max(
            this.playerFrozenUntilMs,
            now + INTERACTION_PLACEHOLDERS.frozenDurationMs,
          );
        }
        if (effect.statuses.includes('slowed')) {
          this.playerSlowedUntilMs = Math.max(
            this.playerSlowedUntilMs,
            now + INTERACTION_PLACEHOLDERS.slowDurationMs,
          );
        }
        if (effect.statuses.includes('scalded')) {
          this.playerScaldedUntilMs = Math.max(
            this.playerScaldedUntilMs,
            now + INTERACTION_PLACEHOLDERS.scaldedDurationMs,
          );
        }
        if (effect.impulse > 0 && effect.direction) {
          const speed = effect.impulse / 2;
          this.playerKnockbackX = effect.direction.x * speed;
          this.playerKnockbackY = effect.direction.y * speed;
          this.playerKnockbackUntilMs = now + 180;
        }
        continue;
      }
      const target = this.targets.find((entry) => entry.id === effect.targetId && entry.alive);
      if (target && effect.damage > 0) this.damageCombatTarget(target, effect.damage);
      const enemy = this.enemies.find((entry) => entry.target.id === effect.targetId);
      if (enemy) {
        const status = this.statusOf(effect.targetId);
        if (effect.statuses.includes('frozen')) {
          status.frozenUntilMs = Math.max(
            status.frozenUntilMs,
            now + INTERACTION_PLACEHOLDERS.frozenDurationMs,
          );
        }
        if (effect.statuses.includes('slowed')) {
          status.slowedUntilMs = Math.max(
            status.slowedUntilMs,
            now + INTERACTION_PLACEHOLDERS.slowDurationMs,
          );
        }
        if (effect.statuses.includes('scalded')) {
          status.scaldedUntilMs = Math.max(
            status.scaldedUntilMs,
            now + INTERACTION_PLACEHOLDERS.scaldedDurationMs,
          );
        }
        if (effect.impulse > 0 && effect.direction) {
          const speed = effect.impulse / Math.max(1, enemy.definition.physical.mass);
          status.knockbackX = effect.direction.x * speed;
          status.knockbackY = effect.direction.y * speed;
          status.knockbackUntilMs = now + 180;
        }
        continue;
      }
      const item = this.itemRuntimes.find((entry) => entry.id === effect.targetId);
      if (!item) continue;
      const body = item.sprite.body as Phaser.Physics.Arcade.Body | null;
      if (body && effect.impulse > 0 && effect.direction) {
        const speed = effect.impulse / Math.max(1, item.definition.physical.mass);
        body.velocity.x += effect.direction.x * speed;
        body.velocity.y += effect.direction.y * speed;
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
    const now = this.time.now;
    const controller = this.playerController;
    if (controller) {
      const frozen = now < this.playerFrozenUntilMs;
      const slowed = now < this.playerSlowedUntilMs;
      controller.setSpeedMultiplier(frozen ? 0 : slowed ? 0.5 : 1);
    }
    this.registry.set('scene.playerStatus', {
      frozen: now < this.playerFrozenUntilMs,
      slowed: now < this.playerSlowedUntilMs,
      scalded: now < this.playerScaldedUntilMs,
      transformed: this.transformed,
    });
  }

  private updateSteam(): void {
    const world = this.interactionWorld;
    if (!world) return;
    const tick = world.steamTick(this.actorEntities(), this.time.now);
    const gated = tick.effects.filter((effect) =>
      this.steamGate.tryStart(
        `steam:${effect.targetId}`,
        this.time.now,
        INTERACTION_PLACEHOLDERS.steamTickMs,
      ),
    );
    this.applyActorEffects(gated);
    this.drawSteam();
    if (gated.length > 0) {
      this.registry.set('scene.lastSteam', {
        at: this.time.now,
        ruleIds: [...new Set(tick.ruleIds)],
        designRuleIds: [...new Set(tick.designRuleIds)],
        targets: gated.map((effect) => effect.targetId),
        expired: tick.expired,
      });
    }
  }

  private drawSteam(): void {
    const graphics = this.steamGraphics;
    const world = this.interactionWorld;
    if (!graphics || !world) return;
    graphics.clear();
    for (const cloud of world.steamClouds) {
      graphics.fillStyle(0xdfe8ee, 0.3);
      graphics.fillCircle(cloud.x, cloud.y, cloud.radiusPx);
      graphics.lineStyle(1, 0xffffff, 0.55);
      graphics.strokeCircle(cloud.x, cloud.y, cloud.radiusPx);
    }
  }

  private nearestPlacedLauncher(maxDistance: number): ItemRuntime | null {
    const player = this.playerSprite;
    if (!player) return null;
    let best: ItemRuntime | null = null;
    let bestDistance = maxDistance;
    for (const runtime of this.itemRuntimes) {
      if (!runtime.placed || !runtime.definition.tags.includes('launcher')) continue;
      const distance = Math.hypot(runtime.sprite.x - player.x, runtime.sprite.y - player.y);
      if (distance <= bestDistance) {
        best = runtime;
        bestDistance = distance;
      }
    }
    return best;
  }

  private handleLoadKey(): void {
    if (this.registry.get('ui.inventoryOpen') === true) return;
    if (this.scene.isPaused() || !this.runState.health.alive) return;
    if (this.tryOpenSupply()) return;
    if (this.collectNearestResource()) return;
    const launcher = this.nearestPlacedLauncher(LAUNCHER_INTERACT_PX);
    if (launcher && !launcher.loadedItemId) {
      this.loadLauncher(launcher);
      return;
    }
    this.pickupNearestItem();
  }

  private tryOpenSupply(): boolean {
    const player = this.playerSprite;
    const world = this.interactionWorld;
    if (!player || !world || this.sandboxMode) return false;
    const supply = world.objects.find((state) =>
      state.definition.id === 'supply_station' &&
      Math.hypot(state.x - player.x, state.y - player.y) <= DEMO_SUPPLY_INTERACT_PX,
    );
    if (!supply) return false;
    const result = this.runState.progress.openSupplyOnce();
    if (result.opened) {
      for (const item of result.items) this.runState.inventory.grantItem(item.itemId, item.quantity);
      for (const sprite of this.sandboxSprites.get('supply_station') ?? []) sprite.setTint(0x6f7780);
      this.spawnEffect(PICKUP_EFFECT_TEXTURE, { x: supply.x, y: supply.y - 12 }, { sizePx: 28 });
      this.audio?.playSfx('pickup');
    }
    this.registry.set('scene.supply', { opened: this.runState.progress.supplyOpened, firstOpen: result.opened, points: result.points });
    return result.opened;
  }

  private collectNearestResource(): boolean {
    const player = this.playerSprite;
    if (!player || this.sandboxMode) return false;
    let nearest: ResourceRuntime | null = null;
    let distance = DEMO_RESOURCE_INTERACT_PX;
    for (const resource of this.resourceRuntimes) {
      if (resource.collected) continue;
      const candidate = Math.hypot(resource.sprite.x - player.x, resource.sprite.y - player.y);
      if (candidate < distance) {
        nearest = resource;
        distance = candidate;
      }
    }
    if (!nearest) return false;
    nearest.collected = true;
    this.tweens.killTweensOf(nearest.sprite);
    nearest.sprite.destroy();
    const points = this.runState.progress.collectResource();
    this.spawnEffect(PICKUP_EFFECT_TEXTURE, { x: player.x, y: player.y - 12 }, { sizePx: 20 });
    this.audio?.playSfx('pickup');
    this.registry.set('scene.lastResource', { id: nearest.id, points, at: this.time.now });
    this.syncCombatState();
    return true;
  }

  private loadLauncher(launcher: ItemRuntime): void {
    const inventory = this.runState.inventory;
    const itemId = inventory.slots[inventory.selectedSlotIndex] ?? null;
    if (!itemId) return;
    const definition = ITEM_CATALOG.get(itemId);
    if (!definition || !definition.capabilities.launchable) return;
    inventory.consumeOne(itemId);
    launcher.loadedItemId = itemId;
    this.lastLauncher = {
      action: 'load',
      launcherId: launcher.id,
      itemId,
      at: this.time.now,
      remaining: inventory.quantityOf(itemId),
    };
    this.registry.set('scene.lastLauncher', this.lastLauncher);
    this.syncInteractionState();
  }

  /** 走近按 E 捡回落地的保留型道具：扣掉的数量回到库存，快捷格空了自动补一个空槽。 */
  private pickupNearestItem(): void {
    const player = this.playerSprite;
    if (!player) return;
    let best: ItemRuntime | null = null;
    let bestDistance = PICKUP_RADIUS_PX;
    for (const runtime of this.itemRuntimes) {
      if (!runtime.placed || runtime.loadedItemId) continue;
      if (runtime.definition.inventory.mode !== 'recoverable' && runtime.definition.id !== 'yellow_peach') continue;
      const distance = Math.hypot(runtime.sprite.x - player.x, runtime.sprite.y - player.y);
      if (distance <= bestDistance) {
        best = runtime;
        bestDistance = distance;
      }
    }
    if (!best) return;
    const itemId = best.definition.id;
    const center = { x: best.sprite.x, y: best.sprite.y };
    const inventory = this.runState.inventory;
    this.dropItem(best);
    inventory.grantItem(itemId, 1);
    if (inventory.slotIndexOf(itemId) < 0) {
      const emptyIndex = inventory.slots.findIndex((slot) => slot === null);
      if (emptyIndex >= 0) inventory.assignItemToSlot(itemId, emptyIndex);
    }
    this.spawnEffect(PICKUP_EFFECT_TEXTURE, center, {
      depth: PLACED_DEPTH + 3,
      sizePx: 22,
    });
    this.registry.set('scene.lastPickup', {
      itemId,
      at: this.time.now,
      x: Math.round(center.x),
      y: Math.round(center.y),
      remaining: inventory.quantityOf(itemId),
    });
    this.syncInteractionState();
  }

  private fireLauncher(launcher: ItemRuntime, pointer: Phaser.Input.Pointer): void {
    const player = this.playerSprite;
    if (!player) return;
    if (!this.throwCooldown.tryStart('launcher', this.time.now, THROW_COOLDOWN_MS)) return;
    const direction = normalizeAimVector(
      pointer.worldX - launcher.sprite.x,
      pointer.worldY - launcher.sprite.y,
    );
    if (!direction) return;
    launcher.angle = Math.atan2(direction.y, direction.x);
    launcher.sprite.setRotation(launcher.angle);
    if (!launcher.loadedItemId) {
      this.lastLauncher = {
        action: 'rotate',
        launcherId: launcher.id,
        angle: launcher.angle,
        at: this.time.now,
      };
      this.registry.set('scene.lastLauncher', this.lastLauncher);
      return;
    }
    const itemId = launcher.loadedItemId;
    const definition = ITEM_CATALOG.get(itemId);
    launcher.loadedItemId = null;
    if (!definition) return;
    const speed = Number(
      launcher.definition.payload?.launch_speed ?? definition.use.speed ?? 360,
    );
    const spawn = {
      x: launcher.sprite.x + direction.x * 14,
      y: launcher.sprite.y + direction.y * 14 - 4,
    };
    const runtime = this.spawnItemRuntime(definition, spawn, direction, speed, {
      rangePx: definition.use.range_px ?? 240,
    });
    const rules = matchingRules(
      'fire',
      this.placedEntity(launcher),
      itemInteractionEntity(definition, spawn.x, spawn.y),
    );
    this.lastLauncher = {
      action: 'fire',
      launcherId: launcher.id,
      itemId,
      angle: launcher.angle,
      at: this.time.now,
      speed,
      ruleIds: rules.map((rule) => rule.id),
      designRuleIds: rules.map((rule) => rule.design_rule_id),
      runtimeId: runtime.id,
    };
    this.registry.set('scene.lastLauncher', this.lastLauncher);
    this.syncInteractionState();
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
    sprite
      .setDepth(placed ? PLACED_DEPTH : THROW_DEPTH)
      .setVelocity(placed ? 0 : direction.x * speed, placed ? 0 : direction.y * speed);
    // 道具一律当圆球处理：方 body 会在 2 格宽的通道里卡墙角，圆 body 才是滚动的物理形状。
    const body = sprite.body as Phaser.Physics.Arcade.Body | null;
    const radius = Math.max(4, Math.min(frameSize.width, frameSize.height) / 2 - 1);
    body?.setCircle(
      radius,
      (frameSize.width - radius * 2) / 2,
      (frameSize.height - radius * 2) / 2,
    );
    // 弹性上限压到 0.6：保龄球按表是 0.8，贴着墙反复弹会让下一次投掷判定不稳定。
    const bounce = Math.min(0.6, definition.physical.restitution);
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
      groundY: spawn.y,
      placed,
      settleToPlace: options.settleToPlace === true,
      armed: options.armed ?? false,
      triggered: false,
      captured: false,
      restSinceMs: null,
      strandedSinceMs: null,
      nextAttractMs: 0,
      angle: options.angle ?? 0,
      loadedItemId: null,
      lastFireMs: 0,
      surfaceHeat: 0,
    };
    sprite.setData('runtimeId', runtime.id);
    this.itemRuntimes.push(runtime);
    return runtime;
  }

  private useSelectedItem(pointer: Phaser.Input.Pointer): void {
    if (this.registry.get('ui.inventoryOpen') === true) return;
    if (this.scene.isPaused() || !this.runState.health.alive) return;
    const player = this.playerSprite;
    if (!player) return;
    const inventory = this.runState.inventory;
    const itemId = inventory.slots[inventory.selectedSlotIndex] ?? null;
    if (!itemId) return;
    const definition = ITEM_CATALOG.get(itemId);
    if (!definition) return;
    if (!this.throwCooldown.tryStart('use', this.time.now, THROW_COOLDOWN_MS)) return;
    const aim = normalizeAimVector(pointer.worldX - player.x, pointer.worldY - player.y);
    if (!aim) return;

    switch (definition.use.mode) {
      case 'throw': {
        const speed = definition.use.speed ?? 200;
        const spawn = { x: player.x, y: player.y + THROW_SPAWN_OFFSET_Y };
        const rangePx = definition.use.range_px ?? 160;
        const runtime = this.spawnItemRuntime(definition, spawn, aim, speed, {
          rangePx,
          settleToPlace: !this.isFragile(definition),
        });
        this.consumeOnUse(itemId);
        this.registry.set('scene.lastThrow', {
          itemId,
          at: this.time.now,
          speed,
          rangePx: runtime.rangePx,
          direction: aim,
          remaining: inventory.quantityOf(itemId),
        });
        break;
      }
      case 'attract': {
        // 磁铁按「扔出去」处理：先当投掷物飞，落地停住后才转为放置态开始周期吸附。
        const speed = definition.use.speed ?? MAGNET_THROW_SPEED;
        const rangePx = definition.use.range_px ?? MAGNET_THROW_RANGE_PX;
        const spawn = { x: player.x, y: player.y + THROW_SPAWN_OFFSET_Y };
        const runtime = this.spawnItemRuntime(definition, spawn, aim, speed, {
          rangePx,
          settleToPlace: true,
        });
        this.consumeOnUse(itemId);
        this.registry.set('scene.lastUse', {
          itemId,
          mode: 'attract',
          at: this.time.now,
          x: Math.round(runtime.sprite.x),
          y: Math.round(runtime.sprite.y),
          rangePx: runtime.rangePx,
          remaining: inventory.quantityOf(itemId),
        });
        break;
      }
      case 'place': {
        const spawn = {
          x: player.x + aim.x * PLACE_DISTANCE_PX,
          y: player.y + aim.y * PLACE_DISTANCE_PX,
        };
        const placedRuntime = this.spawnItemRuntime(definition, spawn, aim, 0, {
          placed: true,
          armed: definition.tags.includes('detonatable'),
        });
        if (definition.tags.includes('attraction_source')) {
          this.updateMagnet(placedRuntime, {
            forceScale: MAGNET_PLACEMENT_BOOST,
            immediate: true,
          });
        }
        this.consumeOnUse(itemId);
        this.registry.set('scene.lastUse', {
          itemId,
          mode: definition.use.mode,
          at: this.time.now,
          x: Math.round(spawn.x),
          y: Math.round(spawn.y),
          remaining: inventory.quantityOf(itemId),
        });
        break;
      }
      case 'tether': {
        this.useTether(definition, aim);
        break;
      }
      case 'consume': {
        this.consumeItem(itemId, definition);
        break;
      }
      default:
        break;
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
    if (effect.statuses.includes('transformed')) this.transformed = true;
    this.runState.inventory.consumeOne(itemId);
    this.lastStatus = {
      at: this.time.now,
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
      at: this.time.now,
      transformed: this.transformed,
    });
  }

  /**
   * 抓钩的可见反馈：手→锚点画一段绳索并在末端放钩头，纯表现，不参与拉拽判定。
   * 未命中时按射程长画一段，让玩家看清钩子丢向了哪里。
   */
  private showTetherRope(from: Vector2, to: Vector2): void {
    const rope = this.add.graphics().setDepth(THROW_DEPTH + 1);
    rope.lineStyle(2, 0xd9c48c, 0.95);
    rope.lineBetween(from.x, from.y, to.x, to.y);
    const hook = this.add.image(to.x, to.y, HOOK_TEXTURE).setDepth(THROW_DEPTH + 2);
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

  private useTether(definition: ItemDefinition, aim: Vector2): void {
    const world = this.interactionWorld;
    const player = this.playerSprite;
    if (!world || !player) return;
    const rangePx = definition.use.range_px ?? TETHER_RANGE_PX;
    const force = definition.payload?.tether_force ?? 800;
    let bestDistance = rangePx;
    let best:
      | { entity: InteractionEntity; anchored: boolean; runtime: ItemRuntime | null }
      | null = null;

    for (const state of world.objects) {
      if (state.definition.capabilities.grapple_anchor !== true) continue;
      const distance = Math.hypot(state.x - player.x, state.y - player.y);
      if (distance > bestDistance) continue;
      const nx = (state.x - player.x) / Math.max(1, distance);
      const ny = (state.y - player.y) / Math.max(1, distance);
      if (nx * aim.x + ny * aim.y < 0.5) continue;
      best = { entity: objectInteractionEntity(state), anchored: true, runtime: null };
      bestDistance = distance;
    }
    for (const runtime of this.itemRuntimes) {
      const capabilities = runtime.definition.capabilities;
      if (capabilities.grappleable !== true && capabilities.grapple_anchor !== true) continue;
      const distance = Math.hypot(runtime.sprite.x - player.x, runtime.sprite.y - player.y);
      if (distance > bestDistance) continue;
      const nx = (runtime.sprite.x - player.x) / Math.max(1, distance);
      const ny = (runtime.sprite.y - player.y) / Math.max(1, distance);
      if (nx * aim.x + ny * aim.y < 0.5) continue;
      best = {
        entity: this.placedEntity(runtime),
        anchored: capabilities.grapple_anchor === true || runtime.captured,
        runtime,
      };
      bestDistance = distance;
    }
    if (!best) {
      const missedAt = { x: player.x + aim.x * rangePx, y: player.y + aim.y * rangePx };
      this.showTetherRope(muzzlePoint({ x: player.x, y: player.y }, aim), missedAt);
      this.dropTetherHook(definition, missedAt);
      this.registry.set('scene.lastTether', {
        itemId: definition.id,
        at: this.time.now,
        hit: false,
      });
      return;
    }

    const source = itemInteractionEntity(definition, player.x, player.y, definition.payload, {
      id: `tether-${this.time.now}`,
      tags: [...definition.tags, 'tether_source'],
    });
    this.showTetherRope(muzzlePoint({ x: player.x, y: player.y }, aim), {
      x: best.entity.position.x,
      y: best.entity.position.y,
    });
    const effect = world.tetherTo(source, best.entity, force);
    if (best.anchored) {
      const direction = normalizeAimVector(
        best.entity.position.x - player.x,
        best.entity.position.y - player.y,
      );
      if (direction) {
        const speed = force / 2;
        this.playerKnockbackX = direction.x * speed;
        this.playerKnockbackY = direction.y * speed;
        this.playerKnockbackUntilMs = this.time.now + 200;
      }
    } else if (best.runtime && effect.direction) {
      const body = best.runtime.sprite.body as Phaser.Physics.Arcade.Body | null;
      if (body) {
        const mass = Math.max(1, best.runtime.definition.physical.mass);
        body.velocity.x += effect.direction.x * (force / mass);
        body.velocity.y += effect.direction.y * (force / mass);
      }
    }
    this.lastTether = {
      itemId: definition.id,
      at: this.time.now,
      hit: true,
      targetId: best.entity.id,
      anchored: best.anchored,
      impulse: effect.impulse,
      ruleIds: effect.ruleIds,
      designRuleIds: effect.designRuleIds,
      remaining: this.dropTetherHook(definition, {
        x: best.entity.position.x,
        y: best.entity.position.y,
      }),
    };
    this.registry.set('scene.lastTether', this.lastTether);
  }

  /**
   * 抓钩与保龄球/磁铁走同一套 recoverable 口径：用一次扣一个，钩头留在命中处成为可拾取实例（D37）。
   * 落在墙里或深水里的钩头由滞留计时搬回玩家脚边，不会凭空丢失。
   */
  private dropTetherHook(definition: ItemDefinition, at: Vector2): number {
    this.spawnItemRuntime(definition, at, { x: 0, y: 0 }, 0, { placed: true });
    this.consumeOnUse(definition.id);
    return this.runState.inventory.quantityOf(definition.id);
  }

  private weaponEntity(weapon: WeaponDefinition, x: number, y: number): InteractionEntity {
    return actorInteractionEntity(`weapon-${weapon.id}`, x, y, {
      tags: ['weapon', 'impact_source'],
      attributes: {},
    });
  }

  private combatTargetEntity(target: CombatTarget): InteractionEntity {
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

  private handleProjectileItem(
    projectile: Phaser.Physics.Arcade.Image,
    itemSprite: Phaser.Physics.Arcade.Image,
  ): void {
    if (!projectile.active) return;
    const runtimeId = itemSprite.getData('runtimeId') as string | undefined;
    if (!runtimeId) return;
    const runtime = this.itemRuntimes.find((entry) => entry.id === runtimeId);
    if (!runtime) return;
    if (runtime.definition.tags.includes('detonatable') && runtime.armed) {
      this.activateBomb(runtime, 'impact_source');
      this.destroyProjectile(projectile);
      return;
    }
    const source = actorInteractionEntity(`projectile-impact-${this.time.now}`, itemSprite.x, itemSprite.y, {
      tags: ['impact_source'],
    });
    const rules = matchingRules('projectile_hit', source, this.placedEntity(runtime));
    if (
      rules.some((rule) =>
        rule.effects.some((effect) => effect.calculator_id === 'attack_rotation'),
      )
    ) {
      runtime.angle += INTERACTION_PLACEHOLDERS.attackRotationQuarterTurn;
      runtime.sprite.setRotation(runtime.angle);
      this.registry.set('scene.lastRotation', {
        itemId: runtime.definition.id,
        at: this.time.now,
        angle: runtime.angle,
        ruleIds: rules.map((rule) => rule.id),
      });
    }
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
          this.time.now,
          300,
        )
      ) {
        continue;
      }
      if (runtime.definition.capabilities.heat_carrier && (state.burning || state.temperature > 40)) {
        const hotSource = objectInteractionEntity(state);
        const rules = matchingRules('collision', hotSource, source);
        if (rules.some((rule) => rule.design_rule_id === 'R28')) {
          const transferred = surfaceHeatTransfer(Math.max(state.temperature, state.burning ? 80 : 0), runtime.definition.elemental.heat_retention);
          if (transferred > 0 && runtime.surfaceHeat < 100) {
            runtime.surfaceHeat = Math.min(100, runtime.surfaceHeat + transferred);
            state.temperature = Math.max(0, state.temperature - transferred);
            this.lastContact = {
              itemId: runtime.definition.id,
              objectId: state.definition.id,
              at: this.time.now,
              carriedHeat: Math.round(runtime.surfaceHeat),
              ruleIds: rules.map((rule) => rule.id),
              designRuleIds: ['R28'],
            };
            this.registry.set('scene.lastContact', this.lastContact);
          }
        }
      }
      const result = world.applyContactToState(
        source,
        state,
        'collision',
        {
          heat: runtime.surfaceHeat,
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
          at: this.time.now,
          ignited: result.ignited,
          extinguished: result.extinguished,
          wet: result.wet,
        };
        this.registry.set('scene.lastContact', this.lastContact);
      }
    }
  }

  private handleItemPlayer(itemSprite: Phaser.Physics.Arcade.Image): void {
    const player = this.playerSprite;
    if (!player || !this.runState.health.alive) return;
    const runtimeId = itemSprite.getData('runtimeId') as string | undefined;
    const runtime = this.itemRuntimes.find((entry) => entry.id === runtimeId);
    if (!runtime || runtime.placed || this.isFragile(runtime.definition)) return;
    const body = itemSprite.body as Phaser.Physics.Arcade.Body | null;
    const speed = body?.velocity.length() ?? 0;
    if (speed < 90 || !this.itemContactGate.tryStart(`${runtime.id}:player`, this.time.now, 500)) return;
    const direction = speed > 0
      ? { x: (body?.velocity.x ?? 0) / speed, y: (body?.velocity.y ?? 0) / speed }
      : { x: 1, y: 0 };
    this.playerKnockbackX = direction.x * 90;
    this.playerKnockbackY = direction.y * 90;
    this.playerKnockbackUntilMs = this.time.now + 140;
    this.damagePlayer(Math.max(4, Math.round(speed / 45) + (runtime.surfaceHeat > 30 ? 2 : 0)));
    this.registry.set('scene.lastItemCollision', {
      sourceId: runtime.id,
      targetId: 'player',
      speed: Math.round(speed),
      damage: true,
      ruleIds: ['r11_impulse_and_collision'],
      designRuleIds: ['R11'],
    });
  }

  private handleItemTarget(
    itemSprite: Phaser.Physics.Arcade.Image,
    target: CombatTarget,
  ): void {
    if (!target.alive) return;
    const runtimeId = itemSprite.getData('runtimeId') as string | undefined;
    if (!runtimeId) return;
    const runtime = this.itemRuntimes.find((entry) => entry.id === runtimeId);
    if (!runtime || runtime.placed) return;
    const body = runtime.sprite.body as Phaser.Physics.Arcade.Body | null;
    const speed = body?.velocity.length() ?? 0;
    const center = { x: target.x, y: target.y };
    if (this.isFragile(runtime.definition)) {
      this.burstItem(runtime, 'projectile_hit', center);
      return;
    }
    if (speed < INTERACTION_PLACEHOLDERS.springMinSourceSpeed) return;
    const direction =
      body && speed > 0
        ? { x: body.velocity.x / speed, y: body.velocity.y / speed }
        : runtime.direction;
    if (runtime.definition.tags.includes('repulsion_source')) {
      runtime.sprite.setPosition(center.x, center.y);
      this.triggerRepulsion(runtime);
      return;
    }
    const effect = resolveActorRuleEffects(
      'collision',
      this.runtimeEntity(runtime),
      this.combatTargetEntity(target),
      {
        mass: runtime.definition.physical.mass,
        speed,
        impulse: speed * runtime.definition.physical.mass,
        direction,
      },
    );
    this.applyActorEffects([effect]);
    if (body) {
      body.velocity.x *= -0.4;
      body.velocity.y *= -0.4;
    }
  }

  /** 爆发特效按交付素材播帧；没有任何匹配特效时才回退成程序圆环。 */
  private spawnAreaBurst(center: Vector2, radiusPx: number, definition: ItemDefinition): void {
    if (radiusPx <= 0) return;
    const texture = burstTextureFor(definition.tags);
    const at = { x: center.x, y: center.y };
    if (texture) {
      this.spawnEffect(texture, at, {
        depth: PLACED_DEPTH + 1,
        sizePx: Math.max(32, radiusPx * 2),
      });
      return;
    }
    const color = 0xd8d8d8;
    const circle = this.add
      .circle(center.x, center.y, radiusPx, color, 0.28)
      .setDepth(PLACED_DEPTH + 1)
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
        oilGraphics.fillStyle(0x3b2f1f, 0.55);
        oilGraphics.fillRect(
          cell.x * TILE_SIZE,
          cell.y * TILE_SIZE,
          TILE_SIZE,
          TILE_SIZE,
        );
      }
    }
    for (const cell of surface.frozenTiles) {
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

  private updateInteractions(deltaMs: number): void {
    const world = this.interactionWorld;
    const surface = this.surfaceGrid;
    if (!world || !surface) return;
    const tick = world.tick(deltaMs, this.time.now, this.playerTile());
    if (tick.iceChanges.length > 0) this.applySurfaceChanges(tick.iceChanges);
    if (tick.charred.length > 0) this.refreshSandboxVisuals();
    this.updateItems(deltaMs);
    this.updateSteam();
    this.drawSurfaceOverlay();
    this.syncInteractionState();
  }

  private playerTile(): { x: number; y: number } | undefined {
    const player = this.playerSprite;
    if (!player) return undefined;
    return { x: tileIndexOf(player.x), y: tileIndexOf(player.y) };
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
        loadedItemId: runtime.loadedItemId,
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
    this.registry.set('scene.transformed', this.transformed);
  }

  private handleSceneShutdown(): void {
    this.events.off(Phaser.Scenes.Events.PAUSE, this.handleScenePause, this);
    this.events.off(Phaser.Scenes.Events.RESUME, this.handleSceneResume, this);
    this.input.off(Phaser.Input.Events.POINTER_DOWN, this.handlePointerDown, this);
    this.input.off(Phaser.Input.Events.POINTER_UP, this.handlePointerUp, this);
    this.input.off('gameout', this.handlePointerUp, this);
    this.input.keyboard?.off('keydown-E', this.handleLoadKey, this);
    this.setSlowMotion(false);
    this.playerFlashTimer?.remove(false);
    this.playerFlashTimer = undefined;
  }

  private handlePointerUp(pointer?: Phaser.Input.Pointer): void {
    if (pointer && pointer.button !== 2) return;
    this.rightHeld = false;
    this.setSlowMotion(false);
  }

  private setSlowMotion(active: boolean): void {
    if (this.slowMotion === active) return;
    this.slowMotion = active;
    this.runState.simulation.setSlowMotion(active);
    this.time.timeScale = active ? this.runState.simulation.scale : 1;
    this.physics.world.timeScale = active ? 1 / this.runState.simulation.scale : 1;
    this.registry.set('scene.slowMotion', active);
  }

  private updateRightHold(deltaMs: number): void {
    if (!this.rightHeld) return;
    this.rightHeldMs += Math.max(0, Math.min(deltaMs, 100));
    if (this.rightHeldMs >= DEMO_TIMING_CONFIG.rightClickMaxHoldMs) {
      this.rightHeld = false;
      this.setSlowMotion(false);
      return;
    }
    if (!this.scene.isPaused() && this.runState.health.alive) {
      this.setSlowMotion(this.rightHeldMs >= DEMO_RIGHT_HOLD_SLOW_MS);
    }
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer): void {
    if (pointer.button === 2) {
      this.rightHeld = true;
      this.rightHeldMs = 0;
      if (this.registry.get('ui.inventoryOpen') === true) return;
      if (this.scene.isPaused() || !this.runState.health.alive) return;
      const launcher = this.nearestPlacedLauncher(LAUNCHER_INTERACT_PX);
      if (launcher) {
        this.fireLauncher(launcher, pointer);
        return;
      }
      this.useSelectedItem(pointer);
      return;
    }
    if (pointer.button !== 0) return;
    if (this.registry.get('ui.inventoryOpen') === true) return;
    if (this.scene.isPaused() || !this.runState.health.alive) return;

    const player = this.playerSprite;
    if (!player) return;
    const aim = normalizeAimVector(pointer.worldX - player.x, pointer.worldY - player.y);
    if (!aim) return;

    const weaponId = this.runState.inventory.currentWeapon;
    const weapon = WEAPON_CATALOG.get(weaponId);
    if (!weapon) return;
    if (!this.attackCooldown.tryStart(weaponId, this.time.now, weapon.attack.interval_ms)) {
      return;
    }

    this.attackSequence += 1;
    if (weapon.attack.mode === 'projectile') {
      this.fireProjectile(weapon, aim, { x: pointer.worldX, y: pointer.worldY });
    } else {
      this.swingMelee(weapon, aim);
    }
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
    const projectile = projectiles.create(
      muzzle.x,
      muzzle.y,
      BULLET_TEXTURE,
    ) as Phaser.Physics.Arcade.Image;
    projectile
      .setDepth(12)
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
      at: this.time.now,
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
      hit = true;
      const effect = resolveActorRuleEffects(
        'melee_hit',
        weaponSource,
        this.combatTargetEntity(target),
        { damage: weapon.attack.base_damage, impulse: weapon.attack.impulse, direction: aim },
      );
      this.damageCombatTarget(target, effect.damage > 0 ? effect.damage : weapon.attack.base_damage);
      const enemy = this.enemies.find((entry) => entry.target === target);
      if (enemy && effect.impulse > 0) {
        const status = this.statusOf(enemy.target.id);
        const speed = effect.impulse / Math.max(1, enemy.definition.physical.mass);
        status.knockbackX = aim.x * speed;
        status.knockbackY = aim.y * speed;
        status.knockbackUntilMs = this.time.now + 160;
      }
    }

    for (const runtime of this.itemRuntimes) {
      if (!runtime.placed) continue;
      if (
        !isWithinMeleeArc(
          origin,
          aim,
          { x: runtime.sprite.x, y: runtime.sprite.y },
          rangePx,
          MELEE_HALF_ANGLE_DEGREES,
        )
      ) {
        continue;
      }
      hit = true;
      if (runtime.definition.tags.includes('detonatable') && runtime.armed) {
        this.activateBomb(runtime, 'impact_source');
      }
      const targetEntity = this.placedEntity(runtime);
      const rules = matchingRules('melee_hit', weaponSource, targetEntity);
      if (
        rules.some((rule) =>
          rule.effects.some((effect) => effect.calculator_id === 'attack_rotation'),
        )
      ) {
        runtime.angle += INTERACTION_PLACEHOLDERS.attackRotationQuarterTurn;
        runtime.sprite.setRotation(runtime.angle);
        this.registry.set('scene.lastRotation', {
          itemId: runtime.definition.id,
          at: this.time.now,
          angle: runtime.angle,
          ruleIds: rules.map((rule) => rule.id),
        });
      }
    }

    this.registry.set('scene.lastAttack', {
      weaponId: weapon.id,
      mode: weapon.attack.mode,
      at: this.time.now,
      aim,
      damage: weapon.attack.base_damage,
      hit,
    });
  }

  private spawnSlashArc(origin: Vector2, aim: Vector2): void {
    this.spawnEffect(SLASH_ARC_TEXTURE, muzzlePoint(origin, aim), {
      sizePx: 34,
      rotation: directionalEffectRotation(aim, -Math.PI / 2),
    });
  }

  /**
   * 特效一律用交付的多帧表播动画；只有清单没给动画的素材才退化成单帧淡出。
   * `sizePx` 是期望覆盖直径，按帧宽换算缩放，保证不同尺寸的特效视觉一致。
   */
  private spawnEffect(
    texture: string,
    position: Vector2,
    options: {
      depth?: number;
      sizePx?: number;
      fadeMs?: number;
      delayMs?: number;
      rotation?: number;
    } = {},
  ): void {
    const depth = options.depth ?? 12;
    const rotation = options.rotation ?? 0;
    const frameSize = this.frameSizeOf(texture);
    const scale = options.sizePx === undefined ? 1 : options.sizePx / Math.max(1, frameSize.width);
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
    sprite.once('animationcomplete', () => sprite.destroy());
  }

  private frameSizeOf(assetId: string): { width: number; height: number } {
    return ASSET_FRAME_SIZES.get(assetId) ?? { width: TILE_SIZE, height: TILE_SIZE };
  }

  private handleProjectileTarget(
    projectile: Phaser.Physics.Arcade.Image,
    target: CombatTarget,
  ): void {
    if (!projectile.active || !target.alive) return;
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
      this.damageCombatTarget(target, effect.damage > 0 ? effect.damage : damage);
      const enemy = this.enemies.find((entry) => entry.target === target);
      if (enemy && effect.impulse > 0 && direction) {
        const status = this.statusOf(enemy.target.id);
        const speed = effect.impulse / Math.max(1, enemy.definition.physical.mass);
        status.knockbackX = direction.x * speed;
        status.knockbackY = direction.y * speed;
        status.knockbackUntilMs = this.time.now + 160;
      }
    } else if (damage !== undefined) {
      this.damageCombatTarget(target, damage);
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
    if (!enemy.target.alive || !this.runState.health.alive || enemy.action === 'burrow') return;
    if (
      !this.contactGate.tryStart(
        enemy.target.id,
        this.time.now,
        enemy.config.attackIntervalMs,
      )
    ) {
      return;
    }
    this.damagePlayer(enemy.config.touchDamage);
  }

  private damageCombatTarget(target: CombatTarget, amount: number): void {
    const wasAlive = target.alive;
    const result = target.applyDamage(amount);
    if (!wasAlive || !result.died || this.sandboxMode) return;
    if (this.boss?.target === target) {
      this.runState.progress.defeatBoss();
      this.runState.progress.activateExit();
      if (this.exitSprite) this.exitSprite.setVisible(true);
      this.spawnEffect('effect_boss_death', { x: target.x, y: target.y - 32 }, { sizePx: 96, depth: 13 });
      this.audio?.playSfx('boss_death');
      this.registry.set('scene.exitActive', true);
      return;
    }
    const enemy = this.enemies.find((entry) => entry.target === target);
    if (!enemy) return;
    this.runState.progress.awardKill(enemy.config.id);
    this.audio?.playSfx('enemy_kill');
    if (enemy.config.id === 'peach_slime' && this.runState.progress.claimReward('yellow_peach_special_drop')) {
      const peach = ITEM_CATALOG.get('yellow_peach');
      if (peach) this.spawnItemRuntime(peach, { x: target.x, y: target.y }, { x: 0, y: 0 }, 0, { placed: true });
    }
    this.syncCombatState();
  }

  private damagePlayer(amount: number): void {
    const result = this.runState.health.tryDamage(amount, this.time.now);
    if (result.blocked) return;

    this.flashPlayer();
    this.audio?.playSfx('player_hurt');
    if (result.died) {
      this.playerFlashTimer?.remove(false);
      this.playerFlashTimer = undefined;
      this.playerSprite?.clearTint();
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
      if (player.active) player.clearTint();
    });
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
    const player = this.playerSprite;
    const boss = this.boss;
    if (player && boss?.target.alive) {
      const bossDistance = Math.hypot(player.x - boss.target.x, player.y - boss.target.y);
      const bossHudActive = bossDistance <= DEMO_BOSS_AGGRO_RANGE_PX
        && this.cameras.main.worldView.contains(boss.target.x, boss.target.y);
      this.audio?.setMusic(bossDistance < DEMO_BOSS_AGGRO_RANGE_PX ? 'boss' : 'layer_one');
      if (bossDistance > DEMO_BOSS_AGGRO_RANGE_PX) {
        boss.brain.reset();
        const idleState = boss.brain.update(0, boss.target.hp / boss.target.maxHp, true);
        boss.lastAttack = null;
        boss.lastState = 'idle';
        boss.phase = idleState.phase;
        this.bossEffects?.clear();
        const idleKey = animationKeyFor(boss.target.assetId, 'idle');
        if (this.anims.exists(idleKey)) boss.target.sprite.play(idleKey, true);
        this.registry.set('scene.boss', { ...boss.target.snapshot(), phase: idleState.phase, state: 'idle', attack: 'slam', active: false });
      } else {
      const state = boss.brain.update(deltaMs, boss.target.hp / boss.target.maxHp, this.runState.health.alive);
      if (state.phase !== boss.phase) {
        boss.phase = state.phase;
        this.spawnEffect('effect_boss_phase_burst', { x: boss.target.x, y: boss.target.y - 32 }, { sizePx: 96, depth: 13 });
      }
      if (state.state === 'windup' && boss.lastState !== 'windup') {
        boss.lastAttack = state.attack;
        if (state.attack === 'spikes') this.bossSpikeTarget = { x: player.x, y: player.y };
      }
      if (state.state === 'active' && boss.lastState !== 'active') {
        const distance = Math.hypot(player.x - boss.target.x, player.y - boss.target.y);
        const radius = state.attack === 'slam' ? 96 : state.attack === 'sweep' ? 116 : 58;
        const targetDistance = state.attack === 'spikes'
          ? Math.hypot(player.x - this.bossSpikeTarget.x, player.y - this.bossSpikeTarget.y)
          : distance;
        if (targetDistance <= radius) this.damagePlayer(state.attack === 'spikes' ? 16 : state.attack === 'sweep' ? 12 : 14);
      }
      boss.lastState = state.state;
      const animation = state.state === 'windup' || state.state === 'active'
        ? state.attack === 'slam' ? 'fist_slam' : state.attack === 'sweep' ? 'arm_sweep' : 'spike_summon'
        : 'idle';
      const key = animationKeyFor(boss.target.assetId, animation);
      if (this.anims.exists(key) && boss.target.sprite.anims.currentAnim?.key !== key) boss.target.sprite.play(key, true);
      this.drawBossAttack(boss, state.state, state.attack);
      this.registry.set('scene.boss', { ...boss.target.snapshot(), phase: state.phase, state: state.state, attack: state.attack, active: bossHudActive });
      }
    } else {
      this.bossEffects?.clear();
      this.registry.set('scene.boss', boss?.target.snapshot() ?? null);
    }

    if (this.runState.progress.canEnterExit() && this.exitSprite && player) {
      if (Math.hypot(player.x - this.exitSprite.x, player.y - this.exitSprite.y) <= DEMO_EXIT_INTERACT_PX) {
        this.runState.flow.openSettlement();
        this.registry.set('demo.settlement', { ...this.runState.progress.snapshot(), elapsedMs: this.runState.elapsedMs });
        this.registry.set('scene.status', 'settlement');
        this.scene.pause(GAME_SCENE_KEY);
      }
    }
  }

  private bossSpikeTarget: Vector2 = { x: 0, y: 0 };

  private drawBossAttack(boss: BossRuntime, state: string, attack: BossAttack): void {
    const graphics = this.bossEffects;
    if (!graphics) return;
    graphics.clear();
    const warning = state === 'windup';
    const active = state === 'active';
    if (!warning && !active) return;
    const center = attack === 'spikes'
      ? this.bossSpikeTarget
      : { x: boss.target.x, y: boss.target.y - 12 };
    const radius = attack === 'slam' ? 96 : attack === 'sweep' ? 116 : 58;
    graphics.fillStyle(attack === 'spikes' ? 0x9fd8ff : 0xff9b63, warning ? 0.14 : 0.24);
    graphics.fillCircle(center.x, center.y, radius);
    graphics.lineStyle(3, attack === 'spikes' ? 0x9fd8ff : 0xffb066, warning ? 0.75 : 1);
    graphics.strokeCircle(center.x, center.y, radius);
    if (attack === 'spikes') {
      graphics.lineStyle(5, 0xd9f3ff, 0.9);
      for (let index = 0; index < 6; index += 1) {
        const angle = index * Math.PI / 3;
        const x = center.x + Math.cos(angle) * radius * 0.45;
        const y = center.y + Math.sin(angle) * radius * 0.45;
        graphics.lineBetween(x, y, x + Math.cos(angle) * 14, y + Math.sin(angle) * 14 - 18);
      }
    }
  }

  private updateEnemies(advancedMs: number): void {
    const player = this.playerSprite;
    if (!player) return;
    const now = this.time.now;
    for (const enemy of this.enemies) {
      const status = this.statusOf(enemy.target.id);
      if (!this.runState.health.alive || !enemy.target.alive) {
        enemy.target.setVelocity(0, 0);
        continue;
      }
      if (now < status.frozenUntilMs) {
        enemy.target.setVelocity(0, 0);
        enemy.target.setMotion(0, 0);
        enemy.target.syncLabel();
        continue;
      }
      const slowed = now < status.slowedUntilMs;
      let vx = 0;
      let vy = 0;
      if (enemy.brain) {
        enemy.brain.setPosition(enemy.target.x, enemy.target.y);
        const inAggro = Math.hypot(player.x - enemy.target.x, player.y - enemy.target.y) <= enemy.config.aggroRangePx;
        const behavior = enemy.brain.step(advancedMs, player, inAggro);
        enemy.action = behavior.action;
        vx = behavior.vx * (slowed ? 0.5 : 1);
        vy = behavior.vy * (slowed ? 0.5 : 1);
        enemy.target.sprite.setAlpha(behavior.underground ? 0.18 : 1);
        const body = enemy.target.sprite.body as Phaser.Physics.Arcade.Body | null;
        if (body) body.enable = !behavior.underground;
      } else {
        const velocity = chaseVelocityFor(enemy.target, player, enemy.config.speed * (slowed ? 0.5 : 1), enemy.config.aggroRangePx);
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
  }

  private updateProjectiles(): void {
    const projectiles = this.projectiles;
    if (!projectiles) return;
    for (const child of projectiles.getChildren()) {
      const projectile = child as Phaser.Physics.Arcade.Image;
      if (!projectile.active) continue;
      const origin = projectile.getData('origin') as Vector2 | undefined;
      const rangePx = projectile.getData('rangePx') as number | undefined;
      if (!origin || rangePx === undefined) continue;
      if (isBeyondRange(origin, { x: projectile.x, y: projectile.y }, rangePx)) {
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
  }

  private handleScenePause(): void {
    this.rightHeld = false;
    this.setSlowMotion(false);
    if (this.runState.flow.mode === 'settlement') {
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
    this.runState.advance(delta);
    const advancedMs = this.runState.simulation.advance(delta);
    this.updateRightHold(delta);
    this.updateTerrainCulling();
    this.updateProjectiles();
    this.updateEnemies(advancedMs);
    this.updateStatuses();
    this.updateDemoContent(advancedMs);

    const controller = this.playerController;
    if (!controller || !this.runState.health.alive) {
      this.updateInteractions(advancedMs);
      this.syncCombatState();
      return;
    }
    const snapshot = controller.update();
    const playerBody = this.playerSprite?.body as Phaser.Physics.Arcade.Body | null;
    let velocity = snapshot.velocity;
    if (playerBody && this.time.now < this.playerKnockbackUntilMs) {
      playerBody.velocity.x += this.playerKnockbackX;
      playerBody.velocity.y += this.playerKnockbackY;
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
  }
}