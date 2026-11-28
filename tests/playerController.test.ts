import { describe, expect, it } from 'vitest';
import {
  directionalAttackFrame,
  facingFromAim,
  facingFromMove,
  runAnimationKeyFor,
  transformedAttackAnimationFor,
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

  it('非正面攻击使用真实站姿表的背面与左右侧面帧', () => {
    expect(directionalAttackFrame('up')).toBe(0);
    // player_stand 帧序（buildFromDesign.ts PLAYER_ASSETS：stand_up=0/stand_left=1/
    // stand_right=2，素材清单 §2.4）：帧1=左，帧2=右。
    expect(directionalAttackFrame('left')).toBe(1);
    expect(directionalAttackFrame('right')).toBe(2);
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
    expect(runAnimationKeyFor('down', true)).toBe('player_milk_dragon_run:run_down');
    expect(runAnimationKeyFor('up', true)).toBe('player_milk_dragon_run:run_up');
    expect(runAnimationKeyFor('left', true)).toBe('player_milk_dragon_run:run_left');
    expect(runAnimationKeyFor('right', true)).toBe('player_milk_dragon_run:run_right');
  });
});

describe('黄桃攻击动作', () => {
  it('四向使用动作表裁剪出的攻击动画', () => {
    expect(transformedAttackAnimationFor('down')).toEqual({
      assetId: 'player_milk_dragon_attack',
      animationId: 'attack_down',
    });
    expect(transformedAttackAnimationFor('up').animationId).toBe('attack_up');
    expect(transformedAttackAnimationFor('left').animationId).toBe('attack_left');
    expect(transformedAttackAnimationFor('right').animationId).toBe('attack_right');
  });
});
