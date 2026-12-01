import { describe, expect, it } from 'vitest';
import {
  TUTORIAL_CONFIG,
  TUTORIAL_STEPS,
  TutorialCourse,
  emptyTutorialCounters,
  tutorialResupply,
  type TutorialCounters,
} from '../src/game/tutorial/tutorialCourse';
import { RunState } from '../src/game/RunState';
import { INITIAL_LOADOUT } from '../src/game/progression/economyConfig';
import { ITEM_CATALOG } from '../src/game/inventory/defaultInventory';
import caveData from '../src/data/levels/cave.json';
import objectsData from '../src/data/gameplay/objects.json';
import type { LevelFile } from '../src/types/level';
import type { ObjectFile } from '../src/types/gameplay';

const CAVE = (caveData as unknown as LevelFile).entries.find((entry) => entry.id === 'cave_test')!;

function counters(patch: Partial<TutorialCounters> = {}): TutorialCounters {
  return { ...emptyTutorialCounters(), ...patch };
}

/** 依次完成全部动作，返回每一步完成后的计数。 */
function playThrough(course: TutorialCourse): TutorialCounters {
  let c = counters();
  const apply = (patch: Partial<TutorialCounters>) => {
    c = { ...c, ...patch };
    return course.update(c);
  };
  apply({ movedPx: TUTORIAL_CONFIG.moveDistancePx });
  apply({ pistolHits: 1 });
  apply({ knifeHits: 1 });
  apply({ backpackCloses: 1 });
  apply({ vineIgnited: true });
  apply({ waterFrozen: true });
  apply({ ballSpringLaunches: 1 });
  apply({ pickups: 1 });
  return c;
}

describe('I11 独立教学：步骤、完成条件与出口', () => {
  it('覆盖设计 §2.1 要求的全部教学内容，最后一步是出口', () => {
    expect(TUTORIAL_STEPS.map((step) => step.id)).toEqual([
      'move', 'pistol', 'knife', 'backpack', 'fire_vine', 'ice_water', 'ball_spring', 'pickup', 'exit',
    ]);
    for (const step of TUTORIAL_STEPS) {
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.instruction.length).toBeGreaterThan(0);
      expect(step.mobileInstruction.length).toBeGreaterThan(0);
    }
  });

  it('按顺序推进：后面步骤的动作不能跳过前面的步骤', () => {
    const course = new TutorialCourse();
    expect(course.update(counters({ pistolHits: 3, knifeHits: 3 })).index).toBe(0);
    expect(course.update(counters({ pistolHits: 3, knifeHits: 3, movedPx: 80 })).step?.id).toBe('pistol');
  });

  it('动作类步骤以进入该步之后的计数增加为准，提前打的枪不算', () => {
    const course = new TutorialCourse();
    course.update(counters({ movedPx: 80, pistolHits: 2 }));
    expect(course.currentStepId).toBe('pistol');
    expect(course.update(counters({ movedPx: 80, pistolHits: 2 })).step?.id).toBe('pistol');
    expect(course.update(counters({ movedPx: 80, pistolHits: 3 })).step?.id).toBe('knife');
  });

  it('世界状态类步骤（藤蔓已点燃）提前做到也不会卡关', () => {
    const course = new TutorialCourse();
    const early = counters({ vineIgnited: true, waterFrozen: true });
    course.update({ ...early, movedPx: 80 });
    course.update({ ...early, movedPx: 80, pistolHits: 1 });
    course.update({ ...early, movedPx: 80, pistolHits: 1, knifeHits: 1 });
    const snapshot = course.update({ ...early, movedPx: 80, pistolHits: 1, knifeHits: 1, backpackCloses: 1 });
    expect(snapshot.step?.id).toBe('ball_spring');
    expect(snapshot.completed).toContain('fire_vine');
    expect(snapshot.completed).toContain('ice_water');
  });

  it('出口步骤之前全部完成才打开出口；E 出口后教学完成', () => {
    const course = new TutorialCourse();
    const c = playThrough(course);
    const before = course.snapshot();
    expect(before).toMatchObject({ exitOpen: true, done: false });
    expect(before.step?.id).toBe('exit');
    const after = course.update({ ...c, exitEntered: true });
    expect(after).toMatchObject({ done: true, index: TUTORIAL_STEPS.length, step: null });
  });

  it('出口未打开前 exitOpen=false', () => {
    const course = new TutorialCourse();
    expect(course.update(counters({ movedPx: 80 })).exitOpen).toBe(false);
  });

  it('拒绝空步骤、重复 id、最后一步不是出口', () => {
    expect(() => new TutorialCourse([])).toThrow();
    expect(() => new TutorialCourse([TUTORIAL_STEPS[0]!, TUTORIAL_STEPS[0]!, TUTORIAL_STEPS[8]!])).toThrow(/重复/);
    expect(() => new TutorialCourse(TUTORIAL_STEPS.slice(0, 3))).toThrow(/出口/);
  });
});

describe('I11 稳定补给：一次误用不会卡死', () => {
  it('火瓶用完且点燃步骤未完成时补回，完成后不再补', () => {
    const course = new TutorialCourse();
    const inventory = new Map<string, number>([['fire_bottle', 0], ['ice_bottle', 2], ['bowling_ball', 1]]);
    const grants = tutorialResupply(course, (id) => inventory.get(id) ?? 0, () => 0);
    expect(grants).toEqual([{ itemId: 'fire_bottle', count: 2 }]);
    playThrough(course);
    expect(tutorialResupply(course, (id) => inventory.get(id) ?? 0, () => 0)).toEqual([]);
  });

  it('保龄球是保留型：场上已有实例时不补（不复制），场上也没有时补 1 个', () => {
    const course = new TutorialCourse();
    const none = (id: string) => (id === 'bowling_ball' ? 0 : 5);
    expect(tutorialResupply(course, none, (id) => (id === 'bowling_ball' ? 1 : 0))).toEqual([]);
    expect(tutorialResupply(course, none, () => 0)).toEqual([{ itemId: 'bowling_ball', count: 1 }]);
  });

  it('补给道具都在物品目录里，且正式初始库存本来就带它们', () => {
    for (const rule of TUTORIAL_CONFIG.supply) {
      expect(ITEM_CATALOG.has(rule.itemId)).toBe(true);
      expect(INITIAL_LOADOUT.items.some((entry) => entry.itemId === rule.itemId)).toBe(true);
    }
  });
});

describe('I11 教学场地与正式局隔离', () => {
  it('教学固定对象与出口都落在 cave_test 可走地面上，深水池存在（§13#2）', () => {
    const objectIds = new Set((objectsData as unknown as ObjectFile).entries.map((entry) => entry.id));
    const at = (x: number, y: number) => CAVE.rows[y]?.[x];
    for (const object of TUTORIAL_CONFIG.objects) {
      expect(objectIds.has(object.objectId)).toBe(true);
      expect(at(object.x, object.y)).toBe('.');
    }
    expect(at(TUTORIAL_CONFIG.exitTile.x, TUTORIAL_CONFIG.exitTile.y)).toBe('.');
    expect(CAVE.rows.some((row) => row.includes('~'))).toBe(true);
  });

  it('教学中获得/消耗的库存与生命不带入之后从标题开始的正式局', () => {
    const run = new RunState();
    run.beginMode('tutorial', 7);
    run.inventory.grantItem('fire_bottle', 5);
    run.health.tryDamage(40, 0);
    run.progress.awardKill('green_slime');
    run.flow.returnToTitle();
    run.beginMode('layer_one', 8);
    const fresh = new RunState();
    fresh.beginMode('layer_one', 8);
    expect(run.inventory.quantityOf('fire_bottle')).toBe(fresh.inventory.quantityOf('fire_bottle'));
    expect(run.health.hp).toBe(fresh.health.hp);
    expect(run.progress.snapshot()).toEqual(fresh.progress.snapshot());
    expect(run.flow.mode).toBe('layer_one');
  });
});
