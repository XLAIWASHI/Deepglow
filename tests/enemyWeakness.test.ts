import { describe, expect, it } from 'vitest';
import {
  crashStunDecision,
  frozenDurationScaleFor,
  frontalDeflect,
  iceBlockSlide,
  iceBlockPhysicsFor,
  iceShatterOnWall,
  isIceBlockEnemy,
  quakeDecision,
  stunnedDamageMultiplier,
} from '../src/systems/combat/enemyWeakness';

describe('M6 enemyWeakness：甲虫正面弹开/撞墙撞重物翻倒', () => {
  describe('frontalDeflect', () => {
    it('子弹正冲着甲虫朝向的反方向（从正面打进来）在 ±60° 内弹开', () => {
      const facing = { x: 1, y: 0 }; // 甲虫朝向玩家（+x）
      const bulletDir = { x: -1, y: 0 }; // 子弹从 +x 方向飞向甲虫（即朝 -x 前进）——正面命中
      expect(frontalDeflect(facing, bulletDir, 60)).toBe(true);
    });

    it('30° 偏角仍在正面范围内，弹开', () => {
      const facing = { x: 1, y: 0 };
      const angle = (30 * Math.PI) / 180;
      const bulletDir = { x: -Math.cos(angle), y: Math.sin(angle) };
      expect(frontalDeflect(facing, bulletDir, 60)).toBe(true);
    });

    it('侧后方命中（90°）不弹开', () => {
      const facing = { x: 1, y: 0 };
      const bulletDir = { x: 0, y: 1 }; // 子弹垂直方向飞来，不是对着脸
      expect(frontalDeflect(facing, bulletDir, 60)).toBe(false);
    });

    it('子弹从背后方向飞向甲虫（与朝向同向前进，等价于命中背面）不弹开', () => {
      const facing = { x: 1, y: 0 };
      const bulletDir = { x: 1, y: 0 }; // 子弹朝 +x 飞（背离正面）
      expect(frontalDeflect(facing, bulletDir, 60)).toBe(false);
    });

    it('facing 为 null（非 approach/windup 阶段）不弹开', () => {
      expect(frontalDeflect(null, { x: -1, y: 0 }, 60)).toBe(false);
    });

    it('默认 frontHalfAngleDeg 取 ENEMY_WEAKNESS_CONFIG.glow_beetle（60）', () => {
      const facing = { x: 1, y: 0 };
      const angle = (59 * Math.PI) / 180;
      const bulletDir = { x: -Math.cos(angle), y: Math.sin(angle) };
      expect(frontalDeflect(facing, bulletDir)).toBe(true);
    });
  });

  describe('crashStunDecision', () => {
    it('dash 阶段撞墙（body.blocked）判定翻倒', () => {
      expect(crashStunDecision('dash', true, null, 2)).toBe(true);
    });

    it('dash 阶段撞到质量 ≥ crashMinItemMass 的道具判定翻倒', () => {
      expect(crashStunDecision('dash', false, 4, 2)).toBe(true);
      expect(crashStunDecision('dash', false, 2, 2)).toBe(true);
    });

    it('dash 阶段撞到质量不足的道具不翻倒', () => {
      expect(crashStunDecision('dash', false, 1, 2)).toBe(false);
    });

    it('approach/windup/recover 阶段撞墙或撞重物都不翻倒（只有 dash 才算）', () => {
      expect(crashStunDecision('approach', true, 4, 2)).toBe(false);
      expect(crashStunDecision('windup', true, 4, 2)).toBe(false);
      expect(crashStunDecision('recover', true, 4, 2)).toBe(false);
    });

    it('已经 stunned 时再撞墙不重复判定翻倒', () => {
      expect(crashStunDecision('stunned', true, 4, 2)).toBe(false);
    });

    it('既没撞墙也没撞重物不翻倒', () => {
      expect(crashStunDecision('dash', false, null, 2)).toBe(false);
    });
  });

  describe('stunnedDamageMultiplier', () => {
    it('甲虫翻倒期间受到伤害 ×1.5', () => {
      expect(stunnedDamageMultiplier('glow_beetle', 'stunned')).toBe(1.5);
    });

    it('甲虫非翻倒阶段倍率为 1', () => {
      expect(stunnedDamageMultiplier('glow_beetle', 'approach')).toBe(1);
      expect(stunnedDamageMultiplier('glow_beetle', 'dash')).toBe(1);
    });

    it('蠕虫 stunned（震出）不套用甲虫的倍率，仍为 1', () => {
      expect(stunnedDamageMultiplier('burrowing_worm', 'stunned')).toBe(1);
    });

    it('史莱姆（含桃金）不受本函数影响，恒为 1', () => {
      expect(stunnedDamageMultiplier('green_slime', 'stunned')).toBe(1);
      expect(stunnedDamageMultiplier('peach_slime', 'stunned')).toBe(1);
    });
  });
});

describe('M7 enemyWeakness：史莱姆冻住成可推冰块、怕火', () => {
  describe('isIceBlockEnemy', () => {
    it('元素交互通用化（2026-11-28）：所有正式敌人种类冻结时都表现为可推冰块', () => {
      expect(isIceBlockEnemy('green_slime')).toBe(true);
      expect(isIceBlockEnemy('peach_slime')).toBe(true);
      expect(isIceBlockEnemy('glow_beetle')).toBe(true);
      expect(isIceBlockEnemy('burrowing_worm')).toBe(true);
    });
  });

  describe('frozenDurationScaleFor（泛化后——冻结时长倍率仍只对史莱姆生效）', () => {
    it('史莱姆（含桃金）冻结时长 ×1.5', () => {
      expect(frozenDurationScaleFor('green_slime')).toBe(1.5);
      expect(frozenDurationScaleFor('peach_slime')).toBe(1.5);
    });

    it('甲虫/蠕虫冻结时长不额外延长（倍率为 1）', () => {
      expect(frozenDurationScaleFor('glow_beetle')).toBe(1);
      expect(frozenDurationScaleFor('burrowing_worm')).toBe(1);
    });
  });

  describe('iceBlockPhysicsFor（泛化后——所有种类共享同一份冰块物理参数）', () => {
    it('甲虫/蠕虫/史莱姆取到的是同一份共享配置', () => {
      const slime = iceBlockPhysicsFor('green_slime');
      const beetle = iceBlockPhysicsFor('glow_beetle');
      const worm = iceBlockPhysicsFor('burrowing_worm');
      expect(beetle).toEqual(slime);
      expect(worm).toEqual(slime);
      expect(slime.pushImpulseScale).toBe(4);
      expect(slime.slideFriction).toBe(0.15);
      expect(slime.shatterSpeed).toBe(120);
    });
  });

  describe('iceBlockSlide', () => {
    it('按每秒 slideFriction 指数衰减，1 秒后明显变慢', () => {
      const v0 = { x: 100, y: 0 };
      const v1 = iceBlockSlide(v0, 1000, 0.15);
      // 100 * exp(-0.15) ≈ 86.07
      expect(v1.x).toBeCloseTo(100 * Math.exp(-0.15), 1);
      expect(v1.y).toBe(0);
    });

    it('方向保持不变（单位向量乘衰减后的速度）', () => {
      const v0 = { x: 30, y: 40 }; // 速度 50，方向 (0.6, 0.8)
      const v1 = iceBlockSlide(v0, 500, 0.15);
      const speed1 = Math.hypot(v1.x, v1.y);
      expect(v1.x / speed1).toBeCloseTo(0.6, 3);
      expect(v1.y / speed1).toBeCloseTo(0.8, 3);
    });

    it('衰减到低于停止门槛时清零，不会无限趋近 0 但不归零', () => {
      const v0 = { x: 5, y: 0 };
      const v1 = iceBlockSlide(v0, 10_000, 0.15); // 衰减很久
      expect(v1).toEqual({ x: 0, y: 0 });
    });

    it('静止（0,0）保持静止；负数/非法 deltaMs 不产生 NaN', () => {
      expect(iceBlockSlide({ x: 0, y: 0 }, 1000, 0.15)).toEqual({ x: 0, y: 0 });
      expect(iceBlockSlide({ x: 10, y: 0 }, -100, 0.15)).toEqual({ x: 10, y: 0 }); // deltaMs 负数按 0 处理，不衰减
    });
  });

  describe('iceShatterOnWall', () => {
    it('速度 ≥ shatterSpeed 判定碎裂', () => {
      expect(iceShatterOnWall(120, 120)).toBe(true);
      expect(iceShatterOnWall(150, 120)).toBe(true);
    });

    it('速度 < shatterSpeed 不碎裂', () => {
      expect(iceShatterOnWall(119.9, 120)).toBe(false);
      expect(iceShatterOnWall(0, 120)).toBe(false);
    });

    it('默认 shatterSpeed 取 ENEMY_WEAKNESS_CONFIG.green_slime（120）', () => {
      expect(iceShatterOnWall(120)).toBe(true);
      expect(iceShatterOnWall(119)).toBe(false);
    });
  });

  describe('stunnedDamageMultiplier（fire 来源的怕火倍率）', () => {
    it('史莱姆（含桃金）受到 fire 伤害 ×2', () => {
      expect(stunnedDamageMultiplier('green_slime', 'approach', 'fire')).toBe(2);
      expect(stunnedDamageMultiplier('peach_slime', 'idle', 'fire')).toBe(2);
    });

    it('史莱姆受到非 fire 伤害倍率为 1', () => {
      expect(stunnedDamageMultiplier('green_slime', 'idle', 'melee')).toBe(1);
      expect(stunnedDamageMultiplier('green_slime', 'idle', 'rule')).toBe(1);
    });

    it('甲虫不受怕火倍率影响（即使来源是 fire）', () => {
      expect(stunnedDamageMultiplier('glow_beetle', 'approach', 'fire')).toBe(1);
    });

    it('甲虫翻倒 + 来源不是 fire：只套用 stunnedDamageTaken，不会误套 fireWeakness', () => {
      expect(stunnedDamageMultiplier('glow_beetle', 'stunned', 'melee')).toBe(1.5);
    });
  });
});

describe('M8 enemyWeakness：蠕虫地下移动/出土预警被爆炸或道具落地冲击震出', () => {
  const config = { quakeRadiusPx: 64, quakeLandingRadiusPx: 48, quakeMinLandingImpulse: 300 };

  it('burrow 阶段，爆炸在半径内震出', () => {
    expect(quakeDecision('burrow', 60, true, 0, config)).toBe(true);
  });

  it('emerge 阶段，爆炸在半径内震出', () => {
    expect(quakeDecision('emerge', 10, true, 0, config)).toBe(true);
  });

  it('爆炸超出半径不震出', () => {
    expect(quakeDecision('burrow', 64.1, true, 0, config)).toBe(false);
  });

  it('爆炸恰好等于半径仍震出（闭区间）', () => {
    expect(quakeDecision('burrow', 64, true, 0, config)).toBe(true);
  });

  it('非 burrow/emerge 阶段（如 strike/recover）不震出，即使在爆炸半径内', () => {
    expect(quakeDecision('strike', 10, true, 0, config)).toBe(false);
    expect(quakeDecision('recover', 10, true, 0, config)).toBe(false);
  });

  it('道具落地：冲量达标且在落地半径内震出', () => {
    expect(quakeDecision('burrow', 40, false, 480, config)).toBe(true);
  });

  it('道具落地：冲量不达标不震出，即使距离很近', () => {
    expect(quakeDecision('burrow', 5, false, 299, config)).toBe(false);
  });

  it('道具落地：冲量达标但超出落地半径不震出', () => {
    expect(quakeDecision('burrow', 48.1, false, 480, config)).toBe(false);
  });

  it('道具落地半径比爆炸半径更小——落地半径外、爆炸半径内的距离，落地不触发但爆炸触发', () => {
    expect(quakeDecision('burrow', 56, false, 480, config)).toBe(false);
    expect(quakeDecision('burrow', 56, true, 0, config)).toBe(true);
  });

  it('非法距离（NaN/Infinity）不震出', () => {
    expect(quakeDecision('burrow', Number.NaN, true, 0, config)).toBe(false);
    expect(quakeDecision('burrow', Number.POSITIVE_INFINITY, true, 0, config)).toBe(false);
  });

  it('不传 config 时取 ENEMY_WEAKNESS_CONFIG.burrowing_worm 默认值（quakeRadiusPx=64）', () => {
    expect(quakeDecision('burrow', 64, true, 0)).toBe(true);
    expect(quakeDecision('burrow', 64.1, true, 0)).toBe(false);
  });
});
