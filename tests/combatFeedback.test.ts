import { describe, expect, it } from 'vitest';
import {
  directionalEffectRotation,
  MUZZLE_FORWARD_PX,
  MUZZLE_HEIGHT_OFFSET_Y,
  muzzlePoint,
} from '../src/systems/combat/effectGeometry';
import { enemyAnimationIds } from '../src/systems/combat/enemyRoster';

function angleDifference(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

describe('combat feedback geometry', () => {
  it('枪口和弹丸起点沿瞄准方向前推并抬到胸口', () => {
    expect(muzzlePoint({ x: 100, y: 80 }, { x: 1, y: 0 })).toEqual({
      x: 100 + MUZZLE_FORWARD_PX,
      y: 80 + MUZZLE_HEIGHT_OFFSET_Y,
    });
    expect(muzzlePoint({ x: 100, y: 80 }, { x: 0, y: -1 })).toEqual({
      x: 100,
      y: 80 - MUZZLE_FORWARD_PX + MUZZLE_HEIGHT_OFFSET_Y,
    });
  });

  it('朝左的枪口素材四向旋转与瞄准一致', () => {
    const right = directionalEffectRotation({ x: 1, y: 0 }, Math.PI);
    const left = directionalEffectRotation({ x: -1, y: 0 }, Math.PI);
    const up = directionalEffectRotation({ x: 0, y: -1 }, Math.PI);
    expect(angleDifference(right, Math.PI)).toBeCloseTo(0);
    expect(angleDifference(left, 0)).toBeCloseTo(0);
    expect(angleDifference(up, Math.PI / 2)).toBeCloseTo(0);
  });

  it('朝上的斩击素材按瞄准方向旋转', () => {
    const down = directionalEffectRotation({ x: 0, y: 1 }, -Math.PI / 2);
    const right = directionalEffectRotation({ x: 1, y: 0 }, -Math.PI / 2);
    expect(angleDifference(down, Math.PI)).toBeCloseTo(0);
    expect(angleDifference(right, Math.PI / 2)).toBeCloseTo(0);
  });
});

describe('enemy animation selection', () => {
  it('甲虫使用 hover/fly，史莱姆使用 idle/hop', () => {
    expect(enemyAnimationIds('glow_beetle')).toEqual({
      idle: 'hover', move: 'fly', hurt: 'hurt', death: 'death',
    });
    expect(enemyAnimationIds('green_slime')).toEqual({
      idle: 'idle', move: 'hop', hurt: 'hurt', death: 'death',
    });
  });

  it('蠕虫正式潜地行为接入前保持 idle 并支持受伤/死亡', () => {
    expect(enemyAnimationIds('burrowing_worm')).toEqual({
      idle: 'idle', move: 'idle', hurt: 'hurt', death: 'death',
    });
  });
});
