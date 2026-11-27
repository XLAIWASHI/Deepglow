import { describe, expect, it } from 'vitest';
import caveRaw from '../src/data/levels/cave.json';
import objectsRaw from '../src/data/gameplay/objects.json';
import terrainRaw from '../src/data/gameplay/terrain.json';
import { ITEM_CATALOG } from '../src/game/inventory/defaultInventory';
import { DEMO_TIMING_CONFIG } from '../src/game/progression/demoConfig';
import { RunState } from '../src/game/RunState';
import { TILE_SIZE } from '../src/game/scaling';
import { INTERACTION_PLACEHOLDERS } from '../src/systems/interaction/calculators';
import { SurfaceGrid } from '../src/systems/interaction/surfaceGrid';
import { InteractionWorld, itemInteractionEntity } from '../src/systems/interaction/world';
import { TerrainGrid } from '../src/systems/map/TerrainGrid';
import { SimulationClock } from '../src/systems/time/SimulationClock';
import type { ItemDefinition, ObjectFile, TerrainFile } from '../src/types/gameplay';
import type { LevelDefinition, LevelFile } from '../src/types/level';

describe('I01 统一模拟时钟', () => {
  it('常速按真实帧推进；慢动作统一按 35% 推进', () => {
    const clock = new SimulationClock();
    expect(clock.advance(16)).toBe(16);
    clock.setSlowMotion(true);
    expect(DEMO_TIMING_CONFIG.rightClickSlowMotionScale).toBe(0.35);
    expect(clock.advance(100)).toBeCloseTo(35, 9);
    clock.setSlowMotion(false);
    expect(clock.advance(10)).toBe(10);
    expect(clock.elapsedMs).toBeCloseTo(61, 9);
  });

  it('单帧大 delta 被限幅，非有限值不推进', () => {
    const clock = new SimulationClock();
    expect(clock.advance(5000)).toBe(100);
    expect(clock.advance(Number.NaN)).toBe(0);
    expect(clock.advance(-20)).toBe(0);
    expect(clock.elapsedMs).toBe(100);
  });

  it('页面隐藏期间 RunState 返回 0，世界时钟不前进；恢复不补算', () => {
    const run = new RunState();
    const step = (raw: number) => run.simulation.advance(run.advance(raw));
    step(16);
    run.markHidden();
    expect(step(1300)).toBe(0);
    expect(step(16)).toBe(0);
    run.markVisible();
    step(16);
    expect(run.simulation.elapsedMs).toBe(32);
  });

  it('同一段真实时间切成 30/60/144 帧后，世界时间一致', () => {
    const total = (fps: number, slow: boolean) => {
      const clock = new SimulationClock();
      clock.setSlowMotion(slow);
      for (let frame = 0; frame < fps; frame += 1) clock.advance(1000 / fps);
      return clock.elapsedMs;
    };
    for (const slow of [false, true]) {
      expect(total(30, slow)).toBeCloseTo(total(60, slow), 6);
      expect(total(144, slow)).toBeCloseTo(total(60, slow), 6);
    }
    expect(total(60, true)).toBeCloseTo(350, 6);
  });

  it('新一局重置世界时间与倍率', () => {
    const run = new RunState();
    run.simulation.setSlowMotion(true);
    run.simulation.advance(80);
    run.reset();
    expect(run.simulation.elapsedMs).toBe(0);
    expect(run.simulation.scale).toBe(1);
  });
});

describe('I01 区域效果只读统一模拟时钟', () => {
  it('慢动作 35% 下冷区/火区按世界时间推进；页面隐藏不推进；恢复不补算', () => {
    const level = (caveRaw as unknown as LevelFile).entries[0] as LevelDefinition;
    const grid = new TerrainGrid(level, (terrainRaw as unknown as TerrainFile).entries);
    const world = new InteractionWorld((objectsRaw as unknown as ObjectFile).entries, [], new SurfaceGrid(grid), TILE_SIZE);
    const at = { x: 4 * TILE_SIZE + 8, y: 4 * TILE_SIZE + 8 };
    for (const id of ['ice_bottle', 'fire_bottle']) {
      const definition = ITEM_CATALOG.get(id) as ItemDefinition;
      world.releasePayload(itemInteractionEntity(definition, at.x, at.y), 'projectile_hit', at, 0);
    }
    const run = new RunState();
    const frame = (realMs: number): void => {
      run.simulation.advance(run.advance(realMs));
      world.coldTick([], run.simulation.elapsedMs);
      world.fireTick(run.simulation.elapsedMs);
    };
    run.simulation.setSlowMotion(true);
    for (let i = 0; i < 100; i += 1) frame(50);
    // 真实 5 秒，世界只走 1.75 秒：冷区仍在，火区燃料只烧掉 1.75 秒的量。
    expect(run.simulation.elapsedMs).toBeCloseTo(1750, 6);
    expect(world.coldZones).toHaveLength(1);
    expect(world.fireZones[0]?.fuel).toBeCloseTo(40 - INTERACTION_PLACEHOLDERS.fireZoneFuelPerSecond * 1.7, 6);
    run.markHidden();
    for (let i = 0; i < 100; i += 1) frame(50);
    expect(run.simulation.elapsedMs).toBeCloseTo(1750, 6);
    run.markVisible();
    run.simulation.setSlowMotion(false);
    // 恢复后只按新帧推进：再走 3.25 秒世界时间冷区才到期（共 5 秒），隐藏期间不补算。
    for (let i = 0; i < 64; i += 1) frame(50);
    expect(world.coldZones).toHaveLength(1);
    frame(50);
    expect(run.simulation.elapsedMs).toBeCloseTo(5000, 6);
    expect(world.coldZones).toHaveLength(0);
  });
});
