import { describe, expect, it } from 'vitest';
import { ObjectFireSpreadField, type FlammableObjectSnapshot } from '../src/systems/interaction/objectFireSpread';

/**
 * M9（物体间火势蔓延）：纯逻辑单测，不依赖 Phaser。
 */

function snap(overrides: Partial<FlammableObjectSnapshot> & { id: number; x: number; y: number }): FlammableObjectSnapshot {
  return { flammable: true, burning: false, charred: false, wet: false, ...overrides };
}

describe('M9：ObjectFireSpreadField', () => {
  it('track() 把一个已燃烧对象纳入追踪，tick() 在 spreadDelayMs 到期前不蔓延', () => {
    const field = new ObjectFireSpreadField({ spreadDelayMs: 400, spreadRadiusPx: 24, maxChain: 12, burningObjectHazardRadiusPx: 14 });
    field.track(0, 1000, 'evt:1');
    const objects = [snap({ id: 0, x: 0, y: 0, burning: true }), snap({ id: 1, x: 10, y: 0 })];
    const ignited = field.tick(1200, objects, () => true);
    expect(ignited).toEqual([]);
    expect(field.burningCount).toBe(1);
  });

  it('到期后在 spreadRadiusPx 内点燃未燃/未烧焦/不湿的可燃邻居', () => {
    const field = new ObjectFireSpreadField({ spreadDelayMs: 400, spreadRadiusPx: 24, maxChain: 12, burningObjectHazardRadiusPx: 14 });
    field.track(0, 1000, 'evt:1');
    const objects = [snap({ id: 0, x: 0, y: 0, burning: true }), snap({ id: 1, x: 20, y: 0 })];
    const ignited = field.tick(1400, objects, (id) => {
      objects[id]!.burning;
      return true;
    });
    expect(ignited).toEqual([1]);
    expect(field.burningCount).toBe(2);
    expect(field.isTracked(1)).toBe(true);
  });

  it('超出 spreadRadiusPx 的邻居不会被点燃', () => {
    const field = new ObjectFireSpreadField({ spreadDelayMs: 400, spreadRadiusPx: 24, maxChain: 12, burningObjectHazardRadiusPx: 14 });
    field.track(0, 1000, 'evt:1');
    const objects = [snap({ id: 0, x: 0, y: 0, burning: true }), snap({ id: 1, x: 100, y: 0 })];
    const ignited = field.tick(1400, objects, () => true);
    expect(ignited).toEqual([]);
  });

  it('已燃烧/已烧焦/不可燃/潮湿的邻居不会被点燃', () => {
    const field = new ObjectFireSpreadField({ spreadDelayMs: 400, spreadRadiusPx: 100, maxChain: 12, burningObjectHazardRadiusPx: 14 });
    field.track(0, 1000, 'evt:1');
    const objects = [
      snap({ id: 0, x: 0, y: 0, burning: true }),
      snap({ id: 1, x: 10, y: 0, burning: true }),
      snap({ id: 2, x: 10, y: 10, charred: true }),
      snap({ id: 3, x: 10, y: 20, flammable: false }),
      snap({ id: 4, x: 10, y: 30, wet: true }),
    ];
    const ignited = field.tick(1400, objects, () => true);
    expect(ignited).toEqual([]);
  });

  it('同一条事件链的蔓延总数不超过 maxChain（含起点）', () => {
    const field = new ObjectFireSpreadField({ spreadDelayMs: 100, spreadRadiusPx: 1000, maxChain: 3, burningObjectHazardRadiusPx: 14 });
    field.track(0, 0, 'evt:1', 1);
    const objects = [
      snap({ id: 0, x: 0, y: 0, burning: true }),
      snap({ id: 1, x: 1, y: 0 }),
      snap({ id: 2, x: 2, y: 0 }),
      snap({ id: 3, x: 3, y: 0 }),
      snap({ id: 4, x: 4, y: 0 }),
    ];
    const ignited = field.tick(200, objects, (id) => {
      objects[id] = { ...objects[id]!, burning: true };
      return true;
    });
    // maxChain=3：起点 1 个 + 本次最多再点 2 个。
    expect(ignited.length).toBe(2);
    expect(field.burningCount).toBe(3);
  });

  it('外部状态已熄灭（burning=false）或烧焦后，下次 tick 自动从追踪里移除', () => {
    const field = new ObjectFireSpreadField({ spreadDelayMs: 100, spreadRadiusPx: 1000, maxChain: 3, burningObjectHazardRadiusPx: 14 });
    field.track(0, 0, 'evt:1');
    expect(field.burningCount).toBe(1);
    field.tick(200, [snap({ id: 0, x: 0, y: 0, burning: false, charred: true })], () => true);
    expect(field.burningCount).toBe(0);
    expect(field.isTracked(0)).toBe(false);
  });

  it('hazardZones() 把追踪中的燃烧对象转成以其坐标为中心、burningObjectHazardRadiusPx 为半径的危险区', () => {
    const field = new ObjectFireSpreadField({ spreadDelayMs: 400, spreadRadiusPx: 24, maxChain: 12, burningObjectHazardRadiusPx: 14 });
    field.track(2, 0, 'evt:1');
    const zones = field.hazardZones([{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }]);
    expect(zones).toEqual([{ id: 'objectfire_2', x: 5, y: 6, radiusPx: 14 }]);
  });

  it('reset() 清空所有追踪', () => {
    const field = new ObjectFireSpreadField({ spreadDelayMs: 400, spreadRadiusPx: 24, maxChain: 12, burningObjectHazardRadiusPx: 14 });
    field.track(0, 0, 'evt:1');
    field.reset();
    expect(field.burningCount).toBe(0);
  });
});
