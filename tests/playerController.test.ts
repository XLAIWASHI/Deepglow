import { describe, expect, it } from 'vitest';
import {
  attackAnimationFor,
  directionalAttackFrame,
  facingFromAim,
  facingFromMove,
  runAnimationKeyFor,
} from '../src/entities/player/PlayerController';

const DIAGONAL = Math.SQRT1_2;

describe('facingFromMove', () => {
  it('取绝对值较大的轴', () => {
    expect(facingFromMove({ x: 1, y: 0.2 })).toBe('right');
    expect(facingFromMove({ x: -1, y: -0.2 })).toBe('left');
    expect(facingFromMove({ x: 0.2, y: 1 })).toBe('down');
    expect(facingFromMove({ x: -0.2, y: -1 })).toBe('up');
  });

  it('斜向等值时优先横向', () => {
    expect(facingFromMove({ x: DIAGONAL, y: DIAGONAL })).toBe('right');
    expect(facingFromMove({ x: -DIAGONAL, y: -DIAGONAL })).toBe('left');
  });

  it('零向量保留上一次朝向', () => {
    expect(facingFromMove({ x: 0, y: 0 }, 'up')).toBe('up');
    expect(facingFromMove({ x: 0, y: 0 })).toBe('down');
  });
});

describe('attack facing', () => {
  it('攻击朝向取瞄准向量的主轴，零向量保留上次朝向', () => {
    expect(facingFromAim({ x: 0, y: -1 })).toBe('up');
    expect(facingFromAim({ x: -1, y: 0.2 })).toBe('left');
    expect(facingFromAim({ x: 1, y: -0.2 })).toBe('right');
    expect(facingFromAim({ x: 0, y: 1 })).toBe('down');
    expect(facingFromAim({ x: 0, y: 0 }, 'left')).toBe('left');
  });

  it('非正面待机使用真实站姿表的背面与左右侧面帧', () => {
    expect(directionalAttackFrame('up')).toBe(0);
    // player_stand 帧序：0=上，1=左，2=右。
    expect(directionalAttackFrame('left')).toBe(1);
    expect(directionalAttackFrame('right')).toBe(2);
  });

  it('四向攻击分别使用正面或对应方向的实际逐帧动画', () => {
    expect(attackAnimationFor('projectile', 'down')).toEqual({
      assetId: 'player_pistol_attack',
      animationId: 'pistol_attack',
    });
    expect(attackAnimationFor('projectile', 'up')).toEqual({
      assetId: 'player_pistol_attack_directional',
      animationId: 'pistol_attack_up',
    });
    expect(attackAnimationFor('melee', 'left')).toEqual({
      assetId: 'player_knife_attack_directional',
      animationId: 'knife_attack_left',
    });
    expect(attackAnimationFor('melee', 'right')).toEqual({
      assetId: 'player_knife_attack_directional',
      animationId: 'knife_attack_right',
    });
  });

  it('黄桃形态两种武器四向攻击都保留黄桃身体', () => {
    for (const mode of ['projectile', 'melee'] as const) {
      const weapon = mode === 'projectile' ? 'pistol' : 'knife';
      for (const facing of ['down', 'up', 'left', 'right'] as const) {
        expect(attackAnimationFor(mode, facing, true)).toEqual({
          assetId: `player_yellow_peach_${weapon}_attack`,
          animationId: `${weapon}_attack_${facing}`,
        });
      }
    }
  });
});

describe('runAnimationKeyFor', () => {
  it('四向动画键符合 player_run:run_<dir>', () => {
    expect(runAnimationKeyFor('down')).toBe('player_run:run_down');
    expect(runAnimationKeyFor('up')).toBe('player_run:run_up');
    expect(runAnimationKeyFor('left')).toBe('player_run:run_left');
    expect(runAnimationKeyFor('right')).toBe('player_run:run_right');
  });

  it('黄桃形态使用同源四向跑动动画', () => {
    expect(runAnimationKeyFor('down', true)).toBe('player_yellow_peach_run:run_down');
    expect(runAnimationKeyFor('up', true)).toBe('player_yellow_peach_run:run_up');
    expect(runAnimationKeyFor('left', true)).toBe('player_yellow_peach_run:run_left');
    expect(runAnimationKeyFor('right', true)).toBe('player_yellow_peach_run:run_right');
  });
});
