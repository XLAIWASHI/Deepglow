import { describe, expect, it } from 'vitest';
import playerAssetsData from '../src/data/assets/player.json';
import playerData from '../src/data/gameplay/player.json';
import { arcadeBodyGeometry } from '../src/systems/physics/arcadeBody';
import type { AssetFile } from '../src/types/assets';
import type { PlayerFile } from '../src/types/gameplay';

const PLAYER_FILE = playerData as unknown as PlayerFile;
const PLAYER_ASSETS = playerAssetsData as unknown as AssetFile;

function playerDefinition() {
  const player = PLAYER_FILE.entries.find((entry) => entry.id === 'player');
  if (!player) throw new Error('缺少 player');
  return player;
}

function playerIdleAsset() {
  const idle = PLAYER_ASSETS.entries.find((entry) => entry.id === 'player_idle');
  if (!idle || idle.kind !== 'spritesheet') throw new Error('缺少 player_idle');
  return idle;
}

describe('arcadeBodyGeometry', () => {
  it('玩家按 schema 公式得到 left=10 / top=20 / 12×12', () => {
    const player = playerDefinition();
    const idle = playerIdleAsset();
    expect(
      arcadeBodyGeometry(idle.anchor, idle.frame_size, player.collision),
    ).toEqual({ left: 10, top: 20, width: 12, height: 12 });
  });

  it('换一组 anchor/尺寸/offset 仍走公式，不是写死常量', () => {
    expect(
      arcadeBodyGeometry(
        { x: 0, y: 0 },
        { width: 64, height: 48 },
        {
          shape: 'rect',
          width: 20,
          height: 10,
          center_offset_x: 5,
          center_offset_y: -3,
        },
      ),
    ).toEqual({ left: -5, top: -8, width: 20, height: 10 });
  });

  it('圆形碰撞按直径使用同一公式', () => {
    expect(
      arcadeBodyGeometry(
        { x: 0.5, y: 1 },
        { width: 32, height: 32 },
        { shape: 'circle', radius: 6, center_offset_x: 0, center_offset_y: -6 },
      ),
    ).toEqual({ left: 10, top: 20, width: 12, height: 12 });
  });
});
