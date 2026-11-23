import Phaser from 'phaser';
import { ASSET_FILES } from '../assets/AssetLoader';
import { animationKeyFor } from '../assets/animations';
import { PlayerController } from '../entities/player/PlayerController';
import { BACKGROUND_COLOR } from '../game/config';
import { isDebugEnabled } from '../game/debug';
import { ITEM_CATALOG, WEAPON_CATALOG } from '../game/inventory/defaultInventory';
import { RunState } from '../game/RunState';
import { cameraBoundsFor, TILE_SIZE, tileIndexOf } from '../game/scaling';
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
import {
  ContactAttackGate,
  ENEMY_PLACEHOLDERS,
  chaseVelocityFor,
  type EnemyPlaceholderConfig,
  type EnemyRosterId,
} from '../systems/combat/enemyRoster';
import { InputMap } from '../systems/input/InputMap';
import {
  INTERACTION_PLACEHOLDERS,
  effectiveImpulse,
  landingImpulse,
  payloadBudget,
  rollingStep,
} from '../systems/interaction/calculators';
import { heightAtRest, launchHeight, stepHeight, type HeightState } from '../systems/interaction/height';
import { SurfaceGrid, type SurfaceChange } from '../systems/interaction/surfaceGrid';
import { InteractionWorld, itemInteractionEntity, type ObjectPlacement } from '../systems/interaction/world';
import { TerrainGrid } from '../systems/map/TerrainGrid';
import { arcadeBodyGeometry } from '../systems/physics/arcadeBody';
import caveData from '../data/levels/cave.json';
import playerData from '../data/gameplay/player.json';
import enemiesData from '../data/gameplay/enemies.json';
import objectsData from '../data/gameplay/objects.json';
import terrainData from '../data/gameplay/terrain.json';
import type {
  EnemyDefinition,
  EnemyFile,
  ItemDefinition,
  ObjectFile,
  PlayerDefinition,
  PlayerFile,
  TerrainFile,
  WeaponDefinition,
} from '../types/gameplay';
import type { RuleEvent } from '../types/interaction';
import type { LevelDefinition, LevelFile } from '../types/level';
import { SpriteFactory, type TerrainLayer } from '../world/SpriteFactory';

export const GAME_SCENE_KEY = 'GameScene';

const CAVE_FILE = caveData as unknown as LevelFile;
const PLAYER_FILE = playerData as unknown as PlayerFile;
const ENEMY_FILE = enemiesData as unknown as EnemyFile;
const OBJECT_FILE = objectsData as unknown as ObjectFile;
const TERRAIN_FILE = terrainData as unknown as TerrainFile;

const TRAINING_TARGET_TEXTURE = 'enemy_green_slime';
const BULLET_TEXTURE = 'effect_projectile_bullet';
const MUZZLE_FLASH_TEXTURE = 'effect_muzzle_flash';
const SLASH_ARC_TEXTURE = 'effect_slash_arc';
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

/** D23 沙盒：藤蔓与弹簧只在 cave_test 内放置，不写入 levels/cave.json。 */
const SANDBOX_OBJECT_PLACEMENTS: readonly ObjectPlacement[] = [
  { objectId: 'flammable_vine', x: 4, y: 4 },
  { objectId: 'spring', x: 8, y: 4 },
];
const SANDBOX_OBJECT_DEPTH = 5;
const THROW_DEPTH = 11;
const THROW_COOLDOWN_MS = 250;
const THROW_HIT_RADIUS = 12;
const THROW_SPAWN_OFFSET_Y = -8;
const AREA_BURST_FADE_MS = 420;
const ICE_OVERLAY_DEPTH = 2;
const DEBUG_SUPPLY = [
  { itemId: 'fire_bottle', count: 3 },
  { itemId: 'ice_bottle', count: 3 },
] as const;

interface ThrowableRuntime {
  sprite: Phaser.Physics.Arcade.Image;
  definition: ItemDefinition;
  origin: Vector2;
  rangePx: number;
  previous: Vector2;
  direction: Vector2;
  height: HeightState;
  gravity: number;
  groundY: number;
}

function requireCaveTest(): LevelDefinition {
  const level = CAVE_FILE.entries.find((entry) => entry.id === 'cave_test');
  if (!level) throw new Error('levels/cave.json 缺少 cave_test');
  return level;
}

function requirePlayer(): PlayerDefinition {
  const player = PLAYER_FILE.entries.find((entry) => entry.id === 'player');
  if (!player) throw new Error('gameplay/player.json 缺少 player');
  return player;
}

function requireEnemy(id: EnemyRosterId): EnemyDefinition {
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
}

/** Day-1 场景：移动/碰撞/库存 HUD + 手枪/刀攻击 + 训练靶 + 3 个基础 AI 敌人。 */
export class GameScene extends Phaser.Scene {
  private readonly runState: RunState;
  private readonly attackCooldown = new AttackCooldown();
  private readonly hitOnce = new HitOnce();
  private readonly contactGate = new ContactAttackGate();
  private readonly throwCooldown = new AttackCooldown();
  private readonly springGate = new ContactAttackGate();
  private playerController?: PlayerController;
  private playerSprite?: Phaser.Physics.Arcade.Sprite;
  private projectiles?: Phaser.Physics.Arcade.Group;
  private trainingTarget?: CombatTarget;
  private enemies: EnemyRuntime[] = [];
  private targets: CombatTarget[] = [];
  private attackSequence = 0;
  private playerFlashTimer?: Phaser.Time.TimerEvent;

  private grid?: TerrainGrid;
  private terrainLayer?: TerrainLayer;
  private surfaceGrid?: SurfaceGrid;
  private interactionWorld?: InteractionWorld;
  private sandboxSprites = new Map<string, Phaser.GameObjects.Image>();
  private surfaceGraphics?: Phaser.GameObjects.Graphics;
  private throwables?: Phaser.Physics.Arcade.Group;
  private throwableRuntimes: ThrowableRuntime[] = [];
  private throwSequence = 0;
  private springLaunches = 0;
  private lastPayload: object | null = null;
  private lastSpringLaunch: object | null = null;

  constructor(runState: RunState) {
    super(GAME_SCENE_KEY);
    this.runState = runState;
  }

  create(): void {
    const level = requireCaveTest();
    const player = requirePlayer();
    const grid = new TerrainGrid(level, TERRAIN_FILE.entries);
    const factory = new SpriteFactory(this, ASSET_FILES);

    this.targets = [];
    this.enemies = [];
    this.playerFlashTimer = undefined;
    this.throwableRuntimes = [];
    this.sandboxSprites.clear();
    this.throwSequence = 0;
    this.springLaunches = 0;
    this.lastPayload = null;
    this.lastSpringLaunch = null;
    this.grid = grid;
    const terrainLayer = factory.createTerrainLayer(grid);
    this.terrainLayer = terrainLayer;
    const { count: terrainTiles, blockers } = terrainLayer;
    const spawnX = (level.spawn.x_tiles + 0.5) * TILE_SIZE;
    const spawnY = (level.spawn.y_tiles + 0.5) * TILE_SIZE;
    if (!grid.isWalkable(level.spawn.x_tiles, level.spawn.y_tiles)) {
      throw new Error(`出生点不可行走：(${level.spawn.x_tiles},${level.spawn.y_tiles})`);
    }

    const playerSprite = factory.createPlayer(player, spawnX, spawnY);
    this.playerSprite = playerSprite;
    const body = playerSprite.body as Phaser.Physics.Arcade.Body | null;
    if (!body) throw new Error('玩家精灵缺少物理 body');
    const bodyGeometry = arcadeBodyGeometry(
      { x: playerSprite.originX, y: playerSprite.originY },
      factory.frameSizeOf(player.asset_id),
      player.collision,
    );
    body.setSize(bodyGeometry.width, bodyGeometry.height, false);
    body.setOffset(bodyGeometry.left, bodyGeometry.top);
    body.setCollideWorldBounds(true);

    this.playerController = new PlayerController(playerSprite, new InputMap(this), player);
    this.physics.add.collider(playerSprite, blockers);
    this.events.on(Phaser.Scenes.Events.PAUSE, this.handleScenePause, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleSceneShutdown, this);
    this.input.mouse?.disableContextMenu();
    this.createCombat(blockers, factory);
    this.createInteractions(grid, factory);
    this.grantDebugSupply();

    const bounds = cameraBoundsFor(grid.widthTiles, grid.heightTiles);
    this.physics.world.setBounds(0, 0, bounds.width, bounds.height);
    this.cameras.main.setBounds(0, 0, bounds.width, bounds.height);
    this.cameras.main.startFollow(playerSprite, true, 1, 1);
    this.cameras.main.setBackgroundColor(BACKGROUND_COLOR);

    this.registry.set('scene.terrainTiles', terrainTiles);
    this.registry.set('scene.terrainBlockers', blockers.getLength());
    this.registry.set('scene.playerTile', { x: level.spawn.x_tiles, y: level.spawn.y_tiles });
    this.registry.set('scene.playerFoot', { x: spawnX, y: spawnY });
    this.registry.set('scene.playerVelocity', { x: 0, y: 0 });
    this.registry.set('scene.playerOrigin', {
      x: playerSprite.originX,
      y: playerSprite.originY,
    });
    this.registry.set('scene.playerBody', bodyGeometry);
    this.registry.set('scene.playerAnimation', animationKeyFor(player.asset_id, 'idle'));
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

    const trainingDefinition = requireEnemy('green_slime');
    const trainingBody = arcadeBodyGeometry(
      factory.anchorOf(trainingDefinition.asset_id),
      factory.frameSizeOf(trainingDefinition.asset_id),
      trainingDefinition.collision,
    );
    const onChange = () => this.syncCombatState();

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

    this.enemies = ENEMY_PLACEHOLDERS.map((config) => {
      const definition = requireEnemy(config.id);
      const body = arcadeBodyGeometry(
        factory.anchorOf(definition.asset_id),
        factory.frameSizeOf(definition.asset_id),
        definition.collision,
      );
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
        depth: ENEMY_DEPTH,
        onChange,
      });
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

    this.targets = [this.trainingTarget, ...this.enemies.map((enemy) => enemy.target)];

    for (const target of this.targets) {
      this.physics.add.overlap(target.sprite, projectiles, (_target, projectile) => {
        this.handleProjectileTarget(projectile as Phaser.Physics.Arcade.Image, target);
      });
    }
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.handlePointerDown, this);

    this.registry.set('scene.lastAttack', null);
    this.registry.set('scene.projectiles', 0);
    this.syncCombatState();
  }

  private createInteractions(grid: TerrainGrid, factory: SpriteFactory): void {
    const surface = new SurfaceGrid(grid);
    this.surfaceGrid = surface;
    const world = new InteractionWorld(
      OBJECT_FILE.entries,
      SANDBOX_OBJECT_PLACEMENTS,
      surface,
      TILE_SIZE,
    );
    this.interactionWorld = world;
    this.surfaceGraphics = this.add.graphics().setDepth(ICE_OVERLAY_DEPTH);

    for (const state of world.objects) {
      const anchor = factory.anchorOf(state.definition.asset_id);
      const sprite = this.add
        .image(state.x, state.y, state.definition.asset_id)
        .setOrigin(anchor.x, anchor.y)
        .setDepth(SANDBOX_OBJECT_DEPTH);
      this.sandboxSprites.set(state.definition.id, sprite);
    }

    const throwables = this.physics.add.group({ allowGravity: false });
    this.throwables = throwables;

    this.throwCooldown.reset();
    this.springGate.reset();
    this.refreshSandboxVisuals();
    this.registry.set('scene.lastThrow', null);
    this.registry.set('scene.lastPayload', null);
    this.registry.set('scene.lastSpringLaunch', null);
    this.registry.set('scene.springLaunches', 0);
    this.syncInteractionState();
  }

  /** D23 调试补给：只在 DEV / ?debug=1 发放，不改默认库存与正式关卡。 */
  private grantDebugSupply(): void {
    const enabled = isDebugEnabled();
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

  private tryThrowableObject(runtime: ThrowableRuntime, current: Vector2): boolean {
    const world = this.interactionWorld;
    if (!world) return false;
    const fragile = this.isFragile(runtime.definition);
    for (const state of world.objects) {
      if (!fragile && !state.definition.tags.includes('spring')) continue;
      const distanceSq = distanceSquaredToSegment(
        state.x,
        state.y,
        runtime.previous,
        current,
      );
      if (distanceSq > THROW_HIT_RADIUS * THROW_HIT_RADIUS) continue;
      if (fragile) {
        this.burstThrowable(runtime, 'projectile_hit', { x: state.x, y: state.y });
        return true;
      }
      return this.handleSpringContact(runtime, state.definition.id);
    }
    return false;
  }

  private handleSpringContact(runtime: ThrowableRuntime, springObjectId: string): boolean {
    const world = this.interactionWorld;
    const body = runtime.sprite.body as Phaser.Physics.Arcade.Body | null;
    if (!world || !body) return false;
    const speed = body.velocity.length();
    if (speed < INTERACTION_PLACEHOLDERS.springMinSourceSpeed) return false;

    const entity = itemInteractionEntity(runtime.definition, runtime.sprite.x, runtime.sprite.y);
    const result = world.springLaunchFor(entity, springObjectId);
    if (!result) return false;
    if (
      !this.springGate.tryStart(springObjectId, this.time.now, result.launch.retriggerMs)
    ) {
      return false;
    }

    runtime.direction = { x: body.velocity.x / speed, y: body.velocity.y / speed };
    runtime.gravity = result.launch.gravity;
    runtime.groundY = runtime.sprite.y;
    runtime.height = launchHeight(result.launch.verticalVelocity);
    runtime.sprite.setVelocity(0, 0);
    this.springLaunches += 1;
    this.lastSpringLaunch = {
      objectId: springObjectId,
      itemId: runtime.definition.id,
      designRuleId: result.recipe.designRuleId,
      at: this.time.now,
      verticalVelocity: result.launch.verticalVelocity,
      gravity: result.launch.gravity,
    };
    this.registry.set('scene.lastSpringLaunch', this.lastSpringLaunch);
    this.registry.set('scene.springLaunches', this.springLaunches);
    return true;
  }

  private applyRollingFriction(runtime: ThrowableRuntime, deltaMs: number): void {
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

  private updateThrowables(deltaMs: number): void {
    for (const runtime of [...this.throwableRuntimes]) {
      const sprite = runtime.sprite;
      if (!sprite.active) {
        this.dropThrowable(runtime);
        continue;
      }

      if (runtime.height.airborne) {
        const before = runtime.height;
        const next = stepHeight(before, runtime.gravity, deltaMs);
        if (next.airborne) {
          runtime.height = next;
          sprite.y = runtime.groundY - next.height;
        } else {
          const impulse = landingImpulse(
            Math.max(0, before.height),
            Math.max(0, -before.verticalVelocity),
          );
          const bounce = effectiveImpulse(impulse, runtime.definition.physical.mass);
          const speed = bounce >= INTERACTION_PLACEHOLDERS.rollingStopSpeed ? bounce : 0;
          sprite.y = runtime.groundY;
          sprite.setVelocity(-runtime.direction.x * speed, -runtime.direction.y * speed);
          runtime.height = heightAtRest();
          this.registry.set('scene.lastLanding', {
            itemId: runtime.definition.id,
            at: this.time.now,
            impulse,
            speed,
          });
        }
        runtime.previous = { x: sprite.x, y: sprite.y };
        continue;
      }

      const current = { x: sprite.x, y: sprite.y };
      if (this.tryThrowableObject(runtime, current)) {
        runtime.previous = current;
        continue;
      }

      const terrain = this.terrainStateAt(current.x, current.y);
      if (this.isFragile(runtime.definition)) {
        if (terrain === 'wall' || terrain === 'water') {
          this.burstThrowable(runtime, 'projectile_hit', current);
          continue;
        }
        if (isBeyondRange(runtime.origin, current, runtime.rangePx)) {
          this.burstThrowable(runtime, 'range_end', current);
          continue;
        }
      } else {
        if (terrain === 'wall') {
          sprite.setVelocity(0, 0);
          runtime.previous = current;
          continue;
        }
        if (terrain === 'water' && this.surfaceGrid?.isWalkable(
          tileIndexOf(current.x),
          tileIndexOf(current.y),
        ) === false) {
          sprite.setVelocity(0, 0);
          runtime.previous = current;
          continue;
        }
        this.applyRollingFriction(runtime, deltaMs);
      }
      runtime.previous = current;
    }
  }

  private burstThrowable(runtime: ThrowableRuntime, event: RuleEvent, center: Vector2): void {
    const world = this.interactionWorld;
    const definition = runtime.definition;
    this.dropThrowable(runtime);
    if (!world) return;

    const entity = itemInteractionEntity(definition, center.x, center.y);
    const result = world.releasePayload(
      entity,
      event,
      center,
      this.time.now,
      this.playerTile(),
    );
    this.spawnAreaBurst(center, payloadBudget(definition.payload).radiusPx, definition);
    if (result.iceChanges.length > 0) this.applySurfaceChanges(result.iceChanges);
    this.refreshSandboxVisuals();

    this.lastPayload = {
      itemId: definition.id,
      event,
      at: this.time.now,
      center: { x: Math.round(center.x), y: Math.round(center.y) },
      recipeIds: result.recipeIds,
      igniteTargets: result.igniteTargets,
      frozenTiles: result.iceChanges.filter((change) => change.state === 'frozen').length,
      meltedTiles: result.iceChanges.filter((change) => change.state === 'melted').length,
      destroySource: result.destroySource,
    };
    this.registry.set('scene.lastPayload', this.lastPayload);
    this.syncInteractionState();
  }

  private dropThrowable(runtime: ThrowableRuntime): void {
    const index = this.throwableRuntimes.indexOf(runtime);
    if (index >= 0) this.throwableRuntimes.splice(index, 1);
    if (runtime.sprite.active) runtime.sprite.destroy();
  }

  private spawnAreaBurst(center: Vector2, radiusPx: number, definition: ItemDefinition): void {
    if (radiusPx <= 0) return;
    const color = definition.tags.includes('heat_source')
      ? 0xff8a3d
      : definition.tags.includes('cold_source')
        ? 0x9fdcff
        : 0xd8d8d8;
    const circle = this.add
      .circle(center.x, center.y, radiusPx, color, 0.28)
      .setDepth(7)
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
    const surface = this.surfaceGrid;
    if (!graphics || !surface) return;
    graphics.clear();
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
      const sprite = this.sandboxSprites.get(state.definition.id);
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
    this.updateThrowables(deltaMs);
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
        temperature: Math.round(state.temperature * 100) / 100,
        fuelRemaining: Math.round(state.fuelRemaining * 1000) / 1000,
      })),
    );
    this.registry.set('scene.surfaceIce', {
      count: surface.size,
      tiles: surface.frozenTiles.map((cell) => ({ x: cell.x, y: cell.y })),
    });
    this.registry.set('scene.waterBlockersDisabled', surface.size);
    this.registry.set(
      'scene.throwables',
      this.throwableRuntimes.map((runtime) => ({
        id: runtime.sprite.getData('throwId'),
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
  }

  private handleSceneShutdown(): void {
    this.events.off(Phaser.Scenes.Events.PAUSE, this.handleScenePause, this);
    this.input.off(Phaser.Input.Events.POINTER_DOWN, this.handlePointerDown, this);
    this.playerFlashTimer?.remove(false);
    this.playerFlashTimer = undefined;
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer): void {
    if (pointer.button === 2) {
      this.throwSelectedItem(pointer);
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
      this.fireProjectile(weapon, aim);
    } else {
      this.swingMelee(weapon, aim);
    }
  }

  /** 右键使用当前快捷格道具；本轮只实现 throw，其余使用方式留待设计确认。 */
  private throwSelectedItem(pointer: Phaser.Input.Pointer): void {
    if (this.registry.get('ui.inventoryOpen') === true) return;
    if (this.scene.isPaused() || !this.runState.health.alive) return;

    const player = this.playerSprite;
    const group = this.throwables;
    if (!player || !group) return;

    const inventory = this.runState.inventory;
    const itemId = inventory.slots[inventory.selectedSlotIndex] ?? null;
    if (!itemId) return;
    const definition = ITEM_CATALOG.get(itemId);
    if (!definition || definition.use.mode !== 'throw') return;
    if (!this.throwCooldown.tryStart('throw', this.time.now, THROW_COOLDOWN_MS)) return;

    const aim = normalizeAimVector(pointer.worldX - player.x, pointer.worldY - player.y);
    if (!aim) return;

    const speed = definition.use.speed ?? 200;
    const spawn = { x: player.x, y: player.y + THROW_SPAWN_OFFSET_Y };
    const sprite = group.create(spawn.x, spawn.y, definition.asset_id) as Phaser.Physics.Arcade.Image;
    sprite.setDepth(THROW_DEPTH).setVelocity(aim.x * speed, aim.y * speed);

    this.throwSequence += 1;
    const runtime: ThrowableRuntime = {
      sprite,
      definition,
      origin: spawn,
      rangePx: definition.use.range_px ?? 160,
      previous: { ...spawn },
      direction: aim,
      height: heightAtRest(),
      gravity: 0,
      groundY: spawn.y,
    };
    sprite.setData('throwId', `throw-${this.throwSequence}`);
    this.throwableRuntimes.push(runtime);

    if (definition.inventory.mode === 'consumable') {
      inventory.consumeOne(itemId);
    }

    this.registry.set('scene.lastThrow', {
      itemId,
      at: this.time.now,
      speed,
      rangePx: runtime.rangePx,
      direction: aim,
      remaining: inventory.quantityOf(itemId),
    });
    this.syncInteractionState();
  }

  private fireProjectile(weapon: WeaponDefinition, aim: Vector2): void {
    const player = this.playerSprite;
    const projectiles = this.projectiles;
    const speed = weapon.attack.projectile_speed;
    if (!player || !projectiles) return;
    if (speed === undefined) throw new Error(`远程武器缺少 projectile_speed：${weapon.id}`);

    const origin = { x: player.x, y: player.y };
    const projectile = projectiles.create(
      origin.x,
      origin.y,
      BULLET_TEXTURE,
    ) as Phaser.Physics.Arcade.Image;
    projectile
      .setDepth(12)
      .setRotation(Math.atan2(aim.y, aim.x))
      .setVelocity(aim.x * speed, aim.y * speed);
    projectile.setData('bulletId', `bullet-${this.attackSequence}`);
    projectile.setData('origin', origin);
    projectile.setData('rangePx', requireRange(weapon));
    projectile.setData('damage', weapon.attack.base_damage);
    this.spawnMuzzleFlash(origin, aim);
    this.registry.set('scene.lastAttack', {
      weaponId: weapon.id,
      mode: weapon.attack.mode,
      at: this.time.now,
      aim,
      damage: weapon.attack.base_damage,
    });
    this.registry.set('scene.projectiles', projectiles.countActive(true));
  }

  private swingMelee(weapon: WeaponDefinition, aim: Vector2): void {
    const player = this.playerSprite;
    if (!player) return;
    const origin = { x: player.x, y: player.y };
    const rangePx = requireRange(weapon);
    this.spawnSlashArc(origin, aim);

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
      target.applyDamage(weapon.attack.base_damage);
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

  private spawnMuzzleFlash(origin: Vector2, aim: Vector2): void {
    this.spawnEffect(MUZZLE_FLASH_TEXTURE, origin, aim);
  }

  private spawnSlashArc(origin: Vector2, aim: Vector2): void {
    this.spawnEffect(SLASH_ARC_TEXTURE, origin, aim);
  }

  private spawnEffect(texture: string, origin: Vector2, aim: Vector2): void {
    const effect = this.add
      .image(origin.x + aim.x * 14, origin.y - 12 + aim.y * 14, texture)
      .setDepth(12)
      .setRotation(Math.atan2(aim.y, aim.x));
    this.tweens.add({
      targets: effect,
      alpha: 0,
      duration: EFFECT_FADE_MS,
      onComplete: () => effect.destroy(),
    });
  }

  private handleProjectileTarget(
    projectile: Phaser.Physics.Arcade.Image,
    target: CombatTarget,
  ): void {
    if (!projectile.active || !target.alive) return;
    const bulletId = projectile.getData('bulletId') as string | undefined;
    if (!bulletId || !this.hitOnce.claim(bulletId)) return;

    const damage = projectile.getData('damage') as number | undefined;
    if (damage !== undefined) target.applyDamage(damage);
    this.destroyProjectile(projectile);
  }

  private destroyProjectile(projectile: Phaser.Physics.Arcade.Image): void {
    if (!projectile.active) return;
    const bulletId = projectile.getData('bulletId') as string | undefined;
    if (bulletId) this.hitOnce.release(bulletId);
    projectile.destroy();
  }

  private handleEnemyContact(enemy: EnemyRuntime): void {
    if (!enemy.target.alive || !this.runState.health.alive) return;
    if (
      !this.contactGate.tryStart(
        enemy.config.id,
        this.time.now,
        enemy.config.attackIntervalMs,
      )
    ) {
      return;
    }
    this.damagePlayer(enemy.config.touchDamage);
  }

  private damagePlayer(amount: number): void {
    const result = this.runState.health.tryDamage(amount, this.time.now);
    if (result.blocked) return;

    this.flashPlayer();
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

  private updateEnemies(): void {
    const player = this.playerSprite;
    if (!player) return;
    for (const enemy of this.enemies) {
      if (!this.runState.health.alive || !enemy.target.alive) {
        enemy.target.setVelocity(0, 0);
        continue;
      }
      const velocity = chaseVelocityFor(
        enemy.target,
        player,
        enemy.config.speed,
        enemy.config.aggroRangePx,
      );
      enemy.target.setVelocity(velocity?.x ?? 0, velocity?.y ?? 0);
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
    this.registry.set('scene.status', health.alive ? 'playing' : 'dead');
    this.registry.set('scene.projectiles', this.projectiles?.countActive(true) ?? 0);
  }

  private handleScenePause(): void {
    const controller = this.playerController;
    if (!controller) return;
    const snapshot = controller.halt();
    this.registry.set('scene.playerVelocity', snapshot.velocity);
    this.registry.set('scene.playerAnimation', snapshot.animation);
  }

  override update(_time: number, delta: number): void {
    const advancedMs = this.runState.advance(delta);
    this.updateProjectiles();
    this.updateEnemies();

    const controller = this.playerController;
    if (!controller || !this.runState.health.alive) {
      this.updateInteractions(advancedMs);
      this.syncCombatState();
      return;
    }
    const snapshot = controller.update();
    this.registry.set('scene.playerFoot', snapshot.foot);
    this.registry.set('scene.playerVelocity', snapshot.velocity);
    this.registry.set('scene.playerAnimation', snapshot.animation);
    this.registry.set('scene.playerTile', {
      x: tileIndexOf(snapshot.foot.x),
      y: tileIndexOf(snapshot.foot.y),
    });
    this.updateInteractions(advancedMs);
    this.syncCombatState();
  }
}