import { describe, expect, it } from 'vitest';
import {
  activeActorStatuses,
  resistedStatusDurationMs,
} from '../src/systems/combat/actorStatus';

describe('演员状态时效与抗性', () => {
  it('冻结和蒸汽伤害按抗性缩短，迟缓没有设计抗性字段', () => {
    expect(resistedStatusDurationMs(1_000, 'frozen', 0.25)).toBe(750);
    expect(resistedStatusDurationMs(1_000, 'scalded', 0.4)).toBe(600);
    expect(resistedStatusDurationMs(1_000, 'slowed', 0.9)).toBe(1_000);
  });

  it('抗性夹在 0..1，非法时长不会延长状态', () => {
    expect(resistedStatusDurationMs(1_000, 'frozen', -1)).toBe(1_000);
    expect(resistedStatusDurationMs(1_000, 'frozen', 2)).toBe(0);
    expect(resistedStatusDurationMs(Number.NaN, 'frozen', 0)).toBe(0);
    expect(resistedStatusDurationMs(-10, 'scalded', 0)).toBe(0);
  });

  it('到期边界不再报告活动状态', () => {
    const timestamps = { frozenUntilMs: 100, slowedUntilMs: 200, scaldedUntilMs: 300 };
    expect(activeActorStatuses(99, timestamps)).toEqual(['frozen', 'slowed', 'scalded']);
    expect(activeActorStatuses(100, timestamps)).toEqual(['slowed', 'scalded']);
    expect(activeActorStatuses(300, timestamps)).toEqual([]);
  });
});
