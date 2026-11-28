import { describe, expect, it } from 'vitest';
import { ASSET_SOURCES } from '../src/assets/AssetLoader';
import { animationKeyFor, collectAnimationPlans } from '../src/assets/animations';

const PLAYER_SOURCE = ASSET_SOURCES.find((source) => source.group === 'player');
if (!PLAYER_SOURCE) throw new Error('缺少 player 素材组');
const TERRAIN_SOURCE = ASSET_SOURCES.find((source) => source.group === 'terrain');
if (!TERRAIN_SOURCE) throw new Error('缺少 terrain 素材组');

const PLANS = collectAnimationPlans(ASSET_SOURCES);

describe('animations 规划', () => {
  it('从所有 spritesheet 收集动画', () => {
    expect(PLANS.length).toBeGreaterThan(0);
    expect(new Set(PLANS.map((plan) => plan.key)).size).toBe(PLANS.length);
  });

  it('player_idle 使用 0–3 帧、5fps、无限循环', () => {
    expect(PLANS.find((plan) => plan.key === 'player_idle:idle')).toEqual({
      key: 'player_idle:idle',
      textureKey: 'player_idle',
      animationId: 'idle',
      frames: [0, 1, 2, 3],
      frameRate: 5,
      repeat: -1,
    });
    expect(animationKeyFor('player_idle', 'idle')).toBe('player_idle:idle');
  });

  it('run 四向各 6 帧，按行序 0–23', () => {
    const run = PLANS.filter((plan) => plan.textureKey === 'player_run');
    expect(run.map((plan) => plan.animationId)).toEqual([
      'run_down',
      'run_up',
      'run_left',
      'run_right',
    ]);
    expect(run.map((plan) => plan.frames)).toEqual([
      [0, 1, 2, 3, 4, 5],
      [6, 7, 8, 9, 10, 11],
      [12, 13, 14, 15, 16, 17],
      [18, 19, 20, 21, 22, 23],
    ]);
  });

  it('每条动画的帧索引都在对应 sheet 的 frame_count 内', () => {
    const allSources = ASSET_SOURCES;
    const frameCountByAsset = new Map(
      allSources.flatMap((source) =>
        source.entries.flatMap((entry) =>
          entry.kind === 'spritesheet' ? [[entry.id, entry.sheet.frame_count] as const] : [],
        ),
      ),
    );
    for (const plan of PLANS) {
      const frameCount = frameCountByAsset.get(plan.textureKey);
      expect(frameCount, plan.key).toBeDefined();
      for (const frame of plan.frames) {
        expect(frame, plan.key).toBeGreaterThanOrEqual(0);
        expect(frame, plan.key).toBeLessThan(frameCount ?? 0);
      }
    }
  });

  it('非循环动画保留 repeat=0', () => {
    expect(PLANS.find((plan) => plan.key === 'player_hurt:hurt')?.repeat).toBe(0);
    expect(PLANS.find((plan) => plan.key === 'player_throw:throw')?.repeat).toBe(0);
  });

  it('黄桃形态注册四向攻击与同源待机/跑动动画', () => {
    expect(PLANS.find((plan) => plan.key === 'player_milk_dragon_attack:attack_down')?.frames).toEqual([0, 1, 2, 3]);
    expect(PLANS.find((plan) => plan.key === 'player_milk_dragon_attack:attack_up')?.frames).toEqual([4, 5, 6, 7]);
    expect(PLANS.find((plan) => plan.key === 'player_milk_dragon_attack:attack_left')?.frames).toEqual([12, 13, 14, 15]);
    expect(PLANS.find((plan) => plan.key === 'player_milk_dragon_attack:attack_right')?.frames).toEqual([8, 9, 10, 11]);
    expect(PLANS.find((plan) => plan.key === 'player_milk_dragon_idle:idle')?.repeat).toBe(-1);
    expect(PLANS.filter((plan) => plan.textureKey === 'player_milk_dragon_run')).toHaveLength(4);
  });
});
