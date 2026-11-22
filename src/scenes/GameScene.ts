import Phaser from 'phaser';
import { ASSET_FILES } from '../assets/AssetLoader';
import { animationKeyFor } from '../assets/animations';
import { PlayerController } from '../entities/player/PlayerController';
import { BACKGROUND_COLOR } from '../game/config';
import { RunState } from '../game/RunState';
import { cameraBoundsFor, TILE_SIZE, tileIndexOf } from '../game/scaling';
import { InputMap } from '../systems/input/InputMap';
import { TerrainGrid } from '../systems/map/TerrainGrid';
import { arcadeBodyGeometry } from '../systems/physics/arcadeBody';
import caveData from '../data/levels/cave.json';
import playerData from '../data/gameplay/player.json';
import terrainData from '../data/gameplay/terrain.json';
import type { PlayerDefinition, PlayerFile, TerrainFile } from '../types/gameplay';
import type { LevelDefinition, LevelFile } from '../types/level';
import { SpriteFactory } from '../world/SpriteFactory';

export const GAME_SCENE_KEY = 'GameScene';

const CAVE_FILE = caveData as unknown as LevelFile;
const PLAYER_FILE = playerData as unknown as PlayerFile;
const TERRAIN_FILE = terrainData as unknown as TerrainFile;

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

/** Day-1 场景：WASD 移动、Arcade 墙体碰撞、idle/run 动画与相机跟随。 */
export class GameScene extends Phaser.Scene {
  private readonly runState: RunState;
  private playerController?: PlayerController;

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

  private handleScenePause(): void {
    const controller = this.playerController;
    if (!controller) return;
    const snapshot = controller.halt();
    this.registry.set('scene.playerVelocity', snapshot.velocity);
    this.registry.set('scene.playerAnimation', snapshot.animation);
  }

  override update(_time: number, delta: number): void {
    this.runState.advance(delta);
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
