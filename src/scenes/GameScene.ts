import Phaser from 'phaser';
import { ASSET_FILES } from '../assets/AssetLoader';
import { animationKeyFor } from '../assets/animations';
import { PlayerController } from '../entities/player/PlayerController';
import { BACKGROUND_COLOR } from '../game/config';
import { WEAPON_CATALOG } from '../game/inventory/defaultInventory';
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
import { TerrainGrid } from '../systems/map/TerrainGrid';
import { arcadeBodyGeometry } from '../systems/physics/arcadeBody';
import caveData from '../data/levels/cave.json';
import playerData from '../data/gameplay/player.json';
import enemiesData from '../data/gameplay/enemies.json';
import terrainData from '../data/gameplay/terrain.json';
import type {
  EnemyDefinition,
  EnemyFile,
  PlayerDefinition,
  PlayerFile,
  TerrainFile,
  WeaponDefinition,
} from '../types/gameplay';
import type { LevelDefinition, LevelFile } from '../types/level';
import { SpriteFactory } from '../world/SpriteFactory';

export const GAME_SCENE_KEY = 'GameScene';

const CAVE_FILE = caveData as unknown as LevelFile;
const PLAYER_FILE = playerData as unknown as PlayerFile;
const ENEMY_FILE = enemiesData as unknown as EnemyFile;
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
  private playerController?: PlayerController;
  private playerSprite?: Phaser.Physics.Arcade.Sprite;
  private projectiles?: Phaser.Physics.Arcade.Group;
  private trainingTarget?: CombatTarget;
  private enemies: EnemyRuntime[] = [];
  private targets: CombatTarget[] = [];
  private attackSequence = 0;
  private playerFlashTimer?: Phaser.Time.TimerEvent;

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
    const { count: terrainTiles, blockers } = factory.createTerrainLayer(grid);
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
    this.createCombat(blockers, factory);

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

  private handleSceneShutdown(): void {
    this.events.off(Phaser.Scenes.Events.PAUSE, this.handleScenePause, this);
    this.input.off(Phaser.Input.Events.POINTER_DOWN, this.handlePointerDown, this);
    this.playerFlashTimer?.remove(false);
    this.playerFlashTimer = undefined;
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer): void {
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
    this.runState.advance(delta);
    this.updateProjectiles();
    this.updateEnemies();

    const controller = this.playerController;
    if (!controller || !this.runState.health.alive) {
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
    this.syncCombatState();
  }
}