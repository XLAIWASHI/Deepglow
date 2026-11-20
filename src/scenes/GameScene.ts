import Phaser from 'phaser';
import { ASSET_FILES } from '../assets/AssetLoader';
import { animationKeyFor } from '../assets/animations';
import { BACKGROUND_COLOR } from '../game/config';
import { RunState } from '../game/RunState';
import { cameraBoundsFor, TILE_SIZE } from '../game/scaling';
import { TerrainGrid } from '../systems/map/TerrainGrid';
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

/** 静态 Day-1 场景：64×36 占位洞穴 + 玩家 idle，无移动/战斗/交互。 */
export class GameScene extends Phaser.Scene {
  private readonly runState: RunState;

  constructor(runState: RunState) {
    super(GAME_SCENE_KEY);
    this.runState = runState;
  }

  create(): void {
    const level = requireCaveTest();
    const player = requirePlayer();
    const grid = new TerrainGrid(level, TERRAIN_FILE.entries);
    const factory = new SpriteFactory(this, ASSET_FILES);

    const terrainTiles = factory.createTerrainLayer(grid);
    const spawnX = (level.spawn.x_tiles + 0.5) * TILE_SIZE;
    const spawnY = (level.spawn.y_tiles + 0.5) * TILE_SIZE;
    if (!grid.isWalkable(level.spawn.x_tiles, level.spawn.y_tiles)) {
      throw new Error(`出生点不可行走：(${level.spawn.x_tiles},${level.spawn.y_tiles})`);
    }
    const playerSprite = factory.createPlayer(player, spawnX, spawnY);
    const idleKey = animationKeyFor(player.asset_id, 'idle');
    playerSprite.play(idleKey);

    const bounds = cameraBoundsFor(grid.widthTiles, grid.heightTiles);
    this.cameras.main.setBounds(0, 0, bounds.width, bounds.height);
    this.cameras.main.setBackgroundColor(BACKGROUND_COLOR);

    this.registry.set('scene.terrainTiles', terrainTiles);
    this.registry.set('scene.playerTile', { x: level.spawn.x_tiles, y: level.spawn.y_tiles });
    this.registry.set('scene.playerFoot', { x: spawnX, y: spawnY });
    this.registry.set('scene.playerOrigin', {
      x: playerSprite.originX,
      y: playerSprite.originY,
    });
    this.registry.set('scene.playerAnimation', idleKey);
  }

  override update(_time: number, delta: number): void {
    this.runState.advance(delta);
  }
}
