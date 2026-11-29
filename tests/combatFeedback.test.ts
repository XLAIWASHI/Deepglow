import { describe, expect, it } from 'vitest';
import {
  directionalEffectRotation,
  MUZZLE_FORWARD_PX,
  MUZZLE_HEIGHT_OFFSET_Y,
  muzzlePoint,
  projectileDirectionFromMuzzle,
} from '../src/systems/combat/effectGeometry';
import { enemyAnimationIds } from '../src/systems/combat/enemyRoster';
import { attackAnimationFor } from '../src/entities/player/PlayerController';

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

  it('弹丸从抬高的枪口指向瞄准点，不沿玩家方向平行偏移', () => {
    const origin = { x: 3622, y: 1320 };
    const aim = { x: -190 / Math.hypot(190, 112), y: -112 / Math.hypot(190, 112) };
    const target = { x: 3432, y: 1208 };
    const muzzle = muzzlePoint(origin, aim);
    const direction = projectileDirectionFromMuzzle(muzzle, target, aim);
    const travel = Math.hypot(target.x - muzzle.x, target.y - muzzle.y);
    expect(muzzle.x + direction.x * travel).toBeCloseTo(target.x, 5);
    expect(muzzle.y + direction.y * travel).toBeCloseTo(target.y, 5);
    expect(projectileDirectionFromMuzzle(muzzle, muzzle, aim)).toEqual(aim);
  });

  it('开枪播放玩家手枪动作，近战播放刀具动作', () => {
    expect(attackAnimationFor('projectile', 'down')).toEqual({
      assetId: 'player_pistol_attack', animationId: 'pistol_attack',
    });
    expect(attackAnimationFor('melee', 'down')).toEqual({
      assetId: 'player_knife_attack', animationId: 'knife_attack',
    });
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
