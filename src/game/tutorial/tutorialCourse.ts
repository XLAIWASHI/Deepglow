/**
 * I11 / 设计 1.1 §2.1：独立教学的固定步骤、完成条件与稳定补给（纯逻辑，不依赖 Phaser）。
 *
 * - 教学是固定、可重复练习的小关：复用 cave_test 的 64×36 几何（含 §13#2 允许的一小池固定深水），
 *   对象位置固定，不依赖 debug 补给或随机掉落。
 * - 步骤按顺序推进；动作类条件（命中、开关背包、拾取）以「进入该步后计数增加」为准，
 *   世界状态类条件（藤蔓已点燃、水面已冻住、球已被弹簧弹起）以「教学中曾发生」为准——
 *   藤蔓只能烧一次，提前做到不会卡关。
 * - 必需道具用完且对应步骤未完成时自动补给（保留型道具场上已有实例时不补），一次误用不会卡死。
 * - 全部步骤完成后出口出现；E 出口完成教学并回标题，不直接转正式图。教学状态不带入正式局（RunState.beginMode 重建）。
 * 位置、距离与补给数量是工程值，登记在实现问题清单 §6「检查点 4b 选定的工程值」。
 */

export type TutorialStepId =
  | 'move'
  | 'pistol'
  | 'knife'
  | 'backpack'
  | 'fire_vine'
  | 'ice_water'
  | 'ball_spring'
  | 'pickup'
  | 'exit';

/** 场景每帧汇报的教学观测值；计数单调不减。 */
export interface TutorialCounters {
  /** 离出生点的最远距离（像素）。 */
  movedPx: number;
  pistolHits: number;
  knifeHits: number;
  /** 打开后又关闭背包的次数。 */
  backpackCloses: number;
  vineIgnited: boolean;
  waterFrozen: boolean;
  /** 保龄球被弹簧弹起的次数。 */
  ballSpringLaunches: number;
  /** E 拾取/回收成功次数。 */
  pickups: number;
  exitEntered: boolean;
}

export function emptyTutorialCounters(): TutorialCounters {
  return {
    movedPx: 0,
    pistolHits: 0,
    knifeHits: 0,
    backpackCloses: 0,
    vineIgnited: false,
    waterFrozen: false,
    ballSpringLaunches: 0,
    pickups: 0,
    exitEntered: false,
  };
}

type CountKey = 'pistolHits' | 'knifeHits' | 'backpackCloses' | 'ballSpringLaunches' | 'pickups';
type FlagKey = 'vineIgnited' | 'waterFrozen' | 'exitEntered';

type StepCondition =
  | { readonly type: 'distance'; readonly minPx: number }
  | { readonly type: 'count'; readonly key: CountKey }
  | { readonly type: 'flag'; readonly key: FlagKey };

export interface TutorialStepDefinition {
  readonly id: TutorialStepId;
  readonly title: string;
  readonly instruction: string;
  /** 1.5 触控设备专用说明；PC 仍显示 instruction。 */
  readonly mobileInstruction: string;
  readonly condition: StepCondition;
}

export const TUTORIAL_CONFIG = {
  /** 移动步骤：离出生点至少 64px（4 格）。 */
  moveDistancePx: 64,
  /** 固定对象（格坐标，cave_test 几何内）；训练靶仍用沙盒固定点 (6,3)，深水池为 cave.json 的 45..47×6..8。 */
  objects: [
    { objectId: 'flammable_vine', x: 12, y: 4 },
    { objectId: 'spring', x: 20, y: 4 },
  ],
  /** 出口：cave.json 的 exit (61,2)。 */
  exitTile: { x: 61, y: 2 },
  /** 教学开局额外给予；只发放一次，不参与步骤补给，也不进入正式局。 */
  initialItems: [
    { itemId: 'yellow_peach', count: 1 },
  ],
  /** 稳定补给：步骤 untilStep 完成前，库存低于 min 时补到 refillTo；retained 道具场上已有实例时不补。 */
  supply: [
    { itemId: 'fire_bottle', min: 1, refillTo: 2, untilStep: 'fire_vine', retained: false },
    { itemId: 'ice_bottle', min: 1, refillTo: 2, untilStep: 'ice_water', retained: false },
    { itemId: 'bowling_ball', min: 1, refillTo: 1, untilStep: 'pickup', retained: true },
  ],
} as const satisfies {
  moveDistancePx: number;
  objects: readonly { objectId: string; x: number; y: number }[];
  exitTile: { x: number; y: number };
  initialItems: readonly { itemId: string; count: number }[];
  supply: readonly { itemId: string; min: number; refillTo: number; untilStep: TutorialStepId; retained: boolean }[];
};

export const TUTORIAL_STEPS: readonly TutorialStepDefinition[] = [
  {
    id: 'move',
    title: '移动',
    instruction: 'WASD 移动：走向右边的训练靶。',
    mobileInstruction: '左摇杆移动：走向右边的训练靶。',
    condition: { type: 'distance', minPx: TUTORIAL_CONFIG.moveDistancePx },
  },
  {
    id: 'pistol',
    title: '手枪',
    instruction: '鼠标对准训练靶，按左键用手枪开枪，命中一次。',
    mobileInstruction: '右半屏点按或拖动对准训练靶，松手用手枪开枪，命中一次。',
    condition: { type: 'count', key: 'pistolHits' },
  },
  {
    id: 'knife',
    title: '刀',
    instruction: '按 Q 换成刀，贴近训练靶按左键挥砍，命中一次。',
    mobileInstruction: '点「武器」按钮换成刀，贴近训练靶后点按右半屏挥砍，命中一次。',
    condition: { type: 'count', key: 'knifeHits' },
  },
  {
    id: 'backpack',
    title: '背包与快捷格',
    instruction: '按 Tab 打开背包（世界暂停）：可查看库存、制作回血药剂，用 1–6 把道具换入快捷格。再按 Tab 或 Esc 关闭。',
    mobileInstruction: '点「背包」按钮打开背包（世界暂停）：点道具行选择，再点底部快捷格放入或替换；点右上 × 关闭。',
    condition: { type: 'count', key: 'backpackCloses' },
  },
  {
    id: 'fire_vine',
    title: '两段式右键 · 火瓶点燃植物',
    instruction: '用 1–6 或滚轮选中火瓶；右键进入预备（世界变慢、出现指示线），再按右键把火瓶扔向藤蔓点燃它。Esc 取消预备不扣数。',
    mobileInstruction: '点快捷格或 ◀/▶ 选中火瓶，再点「道具」按钮进入预备；在右半屏点按/拖动选落点，松手扔向藤蔓点燃它；再点按钮可取消，不扣数。',
    condition: { type: 'flag', key: 'vineIgnited' },
  },
  {
    id: 'ice_water',
    title: '冰瓶冻水',
    instruction: '选中冰瓶，两段式右键扔进右边的深水池，把水面冻住。',
    mobileInstruction: '选中冰瓶，点「道具」按钮进入预备，在右半屏点按/拖动选落点，松手扔进右边的深水池，把水面冻住。',
    condition: { type: 'flag', key: 'waterFrozen' },
  },
  {
    id: 'ball_spring',
    title: '球撞弹簧',
    instruction: '选中保龄球，两段式右键让它滚向弹簧，被弹簧弹起。',
    mobileInstruction: '选中保龄球，点「道具」按钮进入预备，在右半屏点按/拖动选落点，松手让它滚向弹簧，被弹簧弹起。',
    condition: { type: 'count', key: 'ballSpringLaunches' },
  },
  {
    id: 'pickup',
    title: '拾取',
    instruction: '走到停稳的保龄球旁按 E 回收（E 只操作离你最近的提示目标）。',
    mobileInstruction: '走到停稳的保龄球旁，点「交互」按钮回收（只操作离你最近的提示目标）。',
    condition: { type: 'count', key: 'pickups' },
  },
  {
    id: 'exit',
    title: '完成教学',
    instruction: '出口已在右上角出现：走过去按 E 完成教学并返回标题。随时可在 Esc 暂停菜单「返回标题」提前离开。',
    mobileInstruction: '出口已在右上角出现：走过去点「交互」按钮完成教学并返回标题。随时可在「暂停」菜单「返回标题」提前离开。',
    condition: { type: 'flag', key: 'exitEntered' },
  },
];

export interface TutorialSnapshot {
  /** 当前步骤序号（0 起）；全部完成后等于步骤数。 */
  readonly index: number;
  readonly total: number;
  readonly step: TutorialStepDefinition | null;
  readonly completed: readonly TutorialStepId[];
  /** 出口步骤之前的步骤全部完成：出口出现、可按 E。 */
  readonly exitOpen: boolean;
  readonly done: boolean;
}

/** 教学进度：只推进、不回退；每进入一步记下当时的计数作为基线。 */
export class TutorialCourse {
  private index = 0;
  private baseline: TutorialCounters = emptyTutorialCounters();
  private readonly completed: TutorialStepId[] = [];

  constructor(private readonly steps: readonly TutorialStepDefinition[] = TUTORIAL_STEPS) {
    if (steps.length === 0) throw new Error('教学步骤不能为空');
    const ids = new Set(steps.map((step) => step.id));
    if (ids.size !== steps.length) throw new Error('教学步骤 id 重复');
    if (steps[steps.length - 1]?.id !== 'exit') throw new Error('教学最后一步必须是出口');
  }

  get currentStepId(): TutorialStepId | null {
    return this.steps[this.index]?.id ?? null;
  }

  /** 步骤 id 是否已完成。 */
  isCompleted(id: TutorialStepId): boolean {
    return this.completed.includes(id);
  }

  update(counters: TutorialCounters): TutorialSnapshot {
    while (this.index < this.steps.length) {
      const step = this.steps[this.index]!;
      if (!this.satisfied(step.condition, counters)) break;
      this.completed.push(step.id);
      this.index += 1;
      this.baseline = { ...counters };
    }
    return this.snapshot();
  }

  snapshot(): TutorialSnapshot {
    const exitIndex = this.steps.length - 1;
    return {
      index: this.index,
      total: this.steps.length,
      step: this.steps[this.index] ?? null,
      completed: [...this.completed],
      exitOpen: this.index >= exitIndex,
      done: this.index >= this.steps.length,
    };
  }

  private satisfied(condition: StepCondition, counters: TutorialCounters): boolean {
    switch (condition.type) {
      case 'distance':
        return counters.movedPx >= condition.minPx;
      case 'count':
        return counters[condition.key] > this.baseline[condition.key];
      case 'flag':
        return counters[condition.key];
    }
  }
}

export interface TutorialGrant {
  readonly itemId: string;
  readonly count: number;
}

/**
 * 稳定补给：返回本次应补的道具。stepIndexOf 由调用方按 TUTORIAL_STEPS 求得；
 * fieldCounts 是场上该道具的保留实例数（保留型道具场上有就不补，避免无限复制）。
 */
export function tutorialResupply(
  course: Pick<TutorialCourse, 'isCompleted'>,
  inventoryCount: (itemId: string) => number,
  fieldCount: (itemId: string) => number,
): TutorialGrant[] {
  const grants: TutorialGrant[] = [];
  for (const rule of TUTORIAL_CONFIG.supply) {
    if (course.isCompleted(rule.untilStep)) continue;
    const have = inventoryCount(rule.itemId);
    if (have >= rule.min) continue;
    if (rule.retained && fieldCount(rule.itemId) > 0) continue;
    const count = rule.refillTo - have;
    if (count > 0) grants.push({ itemId: rule.itemId, count });
  }
  return grants;
}
