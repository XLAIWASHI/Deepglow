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
  TrainingTargetState,
  isBeyondRange,
  isWithinMeleeArc,
  normalizeAimVector,
  type Vector2,
} from '../systems/combat/attack';
import { InputMap } from '../systems/input/InputMap';
import { TerrainGrid } from '../systems/map/TerrainGrid';
import { arcadeBodyGeometry } from '../systems/physics/arcadeBody';
import caveData from '../data/levels/cave.json';
import playerData from '../data/gameplay/player.json';
import terrainData from '../data/gameplay/terrain.json';
import type { PlayerDefinition, PlayerFile, TerrainFile, WeaponDefinition } from '../types/gameplay';
import type { LevelDefinition, LevelFile } from '../types/level';
import { SpriteFactory } from '../world/SpriteFactory';

export const GAME_SCENE_KEY = 'GameScene';

const CAVE_FILE = caveData as unknown as LevelFile;
const PLAYER_FILE = playerData as unknown as PlayerFile;
const TERRAIN_FILE = terrainData as unknown as TerrainFile;

const TRAINING_TARGET_TEXTURE = 'enemy_green_slime';
const BULLET_TEXTURE = 'effect_projectile_bullet';
const MUZZLE_FLASH_TEXTURE = 'effect_muzzle_flash';
const SLASH_ARC_TEXTURE = 'effect_slash_arc';
const TRAINING_TARGET_TILE = { x: 6, y: 3 };
const TRAINING_TARGET_X = (TRAINING_TARGET_TILE.x + 0.5) * TILE_SIZE;
const TRAINING_TARGET_Y = (TRAINING_TARGET_TILE.y + 0.5) * TILE_SIZE;
/** 训练靶相关数值均为工程占位（D20 / P12），不是正式敌人数值。 */
const TRAINING_TARGET_MAX_HP = 20;
const TRAINING_TARGET_RESPAWN_MS = 2000;
const TARGET_FLASH_MS = 80;
const EFFECT_FADE_MS = 80;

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

function requireRange(weapon: WeaponDefinition): number {
  const rangePx = weapon.attack.range_px;
  if (rangePx === undefined) throw new Error(`武器缺少 range_px：${weapon.id}`);
  return rangePx;
}

/** Day-1 场景：移动/碰撞/库存 HUD + 手枪/刀基础攻击与训练靶。 */
export class GameScene extends Phaser.Scene {
  private readonly runState: RunState;
  private readonly attackCooldown = new AttackCooldown();
  private readonly hitOnce = new HitOnce();
  private playerController?: PlayerController;
  private playerSprite?: Phaser.Physics.Arcade.Sprite;
  private projectiles?: Phaser.Physics.Arcade.Group;
  private trainingTarget?: Phaser.Physics.Arcade.Image;
  private trainingTargetText?: Phaser.GameObjects.Text;
  private trainingTargetState?: TrainingTargetState;
  private attackSequence = 0;

  constructor(runState: RunState) {
    super(GAME_SCENE_KEY);
    this.runState = runState;
  }

  create(): void {
    const level = requireCaveTest();
    const player = requirePlayer();
    const grid = new TerrainGrid(level, TERRAIN_FILE.entries);
    const factory = new SpriteFactory(this, ASSET_FILES);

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
    this.createCombat(blockers);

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

  private createCombat(blockers: Phaser.Physics.Arcade.StaticGroup): void {
    const projectiles = this.physics.add.group({ allowGravity: false });
    this.projectiles = projectiles;
    this.physics.add.collider(projectiles, blockers, (projectile) => {
      this.destroyProjectile(projectile as Phaser.Physics.Arcade.Image);
    });

    this.attackCooldown.reset();
    this.hitOnce.reset();
    this.attackSequence = 0;
    this.trainingTargetState = new TrainingTargetState(TRAINING_TARGET_MAX_HP);
    this.trainingTarget = this.createTrainingTarget();
    this.trainingTargetText = this.add
      .text(TRAINING_TARGET_X, TRAINING_TARGET_Y - 38, this.trainingTargetLabel(), {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: '#ffd166',
        backgroundColor: 'rgba(12,20,29,0.85)',
        padding: { x: 4, y: 2 },
      })
      .setOrigin(0.5, 1)
      .setDepth(13);

    this.physics.add.overlap(this.trainingTarget, projectiles, (_target, projectile) => {
      this.handleProjectileTarget(projectile as Phaser.Physics.Arcade.Image);
    });
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.handlePointerDown, this);

    this.registry.set('scene.lastAttack', null);
    this.registry.set('scene.projectiles', 0);
    this.registry.set('scene.trainingTarget', this.trainingTargetSnapshot());
  }

  private createTrainingTarget(): Phaser.Physics.Arcade.Image {
    const target = this.physics.add
      .image(TRAINING_TARGET_X, TRAINING_TARGET_Y, TRAINING_TARGET_TEXTURE)
      .setOrigin(0.5, 1)
      .setDepth(8);
    target.body.setAllowGravity(false);
    target.body.setImmovable(true);
    target.body.moves = false;
    target.body.updateFromGameObject();
    return target;
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer): void {
    if (pointer.button !== 0) return;
    if (this.registry.get('ui.inventoryOpen') === true) return;
    if (this.scene.isPaused()) return;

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
    this.spawnSlashArc(origin, aim);

    let hit = false;
    const target = this.trainingTarget;
    const targetState = this.trainingTargetState;
    if (target && targetState?.alive) {
      hit = isWithinMeleeArc(
        origin,
        aim,
        { x: target.x, y: target.y },
        requireRange(weapon),
        MELEE_HALF_ANGLE_DEGREES,
      );
      if (hit) this.damageTrainingTarget(weapon.attack.base_damage);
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

  private handleProjectileTarget(projectile: Phaser.Physics.Arcade.Image): void {
    if (!projectile.active) return;
    const bulletId = projectile.getData('bulletId') as string | undefined;
    if (!bulletId || !this.hitOnce.claim(bulletId)) return;

    const damage = projectile.getData('damage') as number | undefined;
    if (damage !== undefined) this.damageTrainingTarget(damage);
    this.destroyProjectile(projectile);
  }

  private destroyProjectile(projectile: Phaser.Physics.Arcade.Image): void {
    if (!projectile.active) return;
    const bulletId = projectile.getData('bulletId') as string | undefined;
    if (bulletId) this.hitOnce.release(bulletId);
    projectile.destroy();
  }

  private damageTrainingTarget(damage: number): void {
    const target = this.trainingTarget;
    const targetState = this.trainingTargetState;
    if (!target || !targetState?.alive) return;

    const result = targetState.applyDamage(damage);
    target.setTintFill(0xffffff);
    this.time.delayedCall(TARGET_FLASH_MS, () => {
      if (target.active) target.clearTint();
    });
    this.updateTrainingTargetText();
    this.registry.set('scene.trainingTarget', this.trainingTargetSnapshot());
    if (result.died) {
      this.time.delayedCall(TARGET_FLASH_MS, () => this.hideTrainingTarget());
    }
  }

  private hideTrainingTarget(): void {
    const target = this.trainingTarget;
    const body = target?.body;
    if (!target || !body) return;
    target.setActive(false).setVisible(false);
    body.enable = false;
    this.trainingTargetText?.setVisible(false);
    this.registry.set('scene.trainingTarget', this.trainingTargetSnapshot());
    this.time.delayedCall(TRAINING_TARGET_RESPAWN_MS, () => this.respawnTrainingTarget());
  }

  private respawnTrainingTarget(): void {
    const target = this.trainingTarget;
    const targetState = this.trainingTargetState;
    const body = target?.body;
    if (!target || !targetState || !body) return;

    targetState.reset();
    target.setPosition(TRAINING_TARGET_X, TRAINING_TARGET_Y).setActive(true).setVisible(true);
    target.clearTint();
    body.enable = true;
    body.updateFromGameObject();
    this.updateTrainingTargetText();
    this.trainingTargetText?.setVisible(true);
    this.registry.set('scene.trainingTarget', this.trainingTargetSnapshot());
  }

  private trainingTargetLabel(): string {
    const targetState = this.trainingTargetState;
    return targetState
      ? `训练靶 HP ${targetState.hp}/${targetState.maxHp}`
      : '训练靶';
  }

  private updateTrainingTargetText(): void {
    this.trainingTargetText?.setText(this.trainingTargetLabel());
  }

  private trainingTargetSnapshot(): Record<string, unknown> {
    const target = this.trainingTarget;
    const targetState = this.trainingTargetState;
    return {
      id: 'training_target_1',
      assetId: TRAINING_TARGET_TEXTURE,
      x: target?.x ?? TRAINING_TARGET_X,
      y: target?.y ?? TRAINING_TARGET_Y,
      hp: targetState?.hp ?? 0,
      maxHp: targetState?.maxHp ?? TRAINING_TARGET_MAX_HP,
      alive: targetState?.alive ?? false,
      visible: target?.visible ?? false,
    };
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
    this.registry.set('scene.projectiles', this.projectiles?.countActive(true) ?? 0);

    const controller = this.playerController;
    if (!controller) return;
    const snapshot = controller.update();
    this.registry.set('scene.playerFoot', snapshot.foot);
    this.registry.set('scene.playerVelocity', snapshot.velocity);
    this.registry.set('scene.playerAnimation', snapshot.animation);
    this.registry.set('scene.playerTile', {
      x: tileIndexOf(snapshot.foot.x),
      y: tileIndexOf(snapshot.foot.y),
    });
  }
}
