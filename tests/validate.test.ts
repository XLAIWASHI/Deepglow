/**
 * 校验器正负例。断言一律用"命中某文件某路径的某条消息"，
 * 不用"零错误"——空数据层本身会产出契约缺失错误，那是预期行为。
 */
import { describe, expect, it } from 'vitest';
import { EXPECTED_STATE_IDS } from '../src/config/xlsxMap';
import {
  bundleWith,
  fileLabel,
  hasError,
  imageEntry,
  runBundle,
  type Entries,
} from './fixtures/bundle';

const ASSETS = fileLabel('assets', 'items');
const GAMEPLAY_ITEMS = fileLabel('gameplay', 'items');
const PLAYER_ASSETS = fileLabel('assets', 'player');
const STATES = fileLabel('interaction', 'states');
const RULES = fileLabel('interaction', 'rules');

function itemEntry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'fire_bottle',
    name: '火瓶',
    category: 'bottle',
    asset_id: 'fire_bottle_world',
    icon_asset_id: 'fire_bottle_icon',
    use: { mode: 'throw', aim: 'mouse', speed: 220, range_px: 160 },
    inventory: { mode: 'consumable' },
    tags: ['bottle', 'heat_source'],
    capabilities: { launchable: true, pushable: true },
    physical: { mass: 1 },
    elemental: { heat_capacity: 0.2 },
    initial_state: { temperature: 20 },
    collision: { shape: 'circle', radius: 8 },
    related_rules: [],
    design_state_payload: '热火焰载荷',
    certainty: 'suggested',
    tbd_refs: [],
    notes: '单测条目',
    ...overrides,
  };
}

function spritesheetEntry(
  id: string,
  frameCount: number,
  frames: number[],
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    kind: 'spritesheet',
    path: `assets/player/${id}.png`,
    frame_size: { width: 32, height: 32 },
    anchor: { x: 0.5, y: 1 },
    sheet: { frame_count: frameCount, margin_px: 0, spacing_px: 0 },
    animations: [{ id: `${id}_loop`, frames, frame_rate: 12, repeat: -1 }],
    certainty: 'confirmed',
    tbd_refs: [],
    notes: '单测条目',
    ...overrides,
  };
}

function stateEntry(
  id: string,
  channel: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    channel,
    enter_condition: '设计原文',
    effect: '设计原文',
    exit_condition: '设计原文',
    coexistence: '设计原文',
    duration_ms: 0,
    tick_interval_ms: 0,
    certainty: 'confirmed',
    tbd_refs: [],
    notes: '单测条目',
    ...overrides,
  };
}

describe('文件级 schema', () => {
  it('schema_version 不符要报错', () => {
    const bundle = bundleWith();
    bundle.assets.items = { schema_version: 1, entries: [] };
    const { report } = runBundle(bundle);
    expect(
      hasError(report, ASSETS, '$.schema_version', '必须是 2，实际 1'),
    ).toBe(true);
  });

  it('文件根不是对象要报错，且不再往下查', () => {
    const bundle = bundleWith();
    bundle.gameplay.items = [];
    const { report } = runBundle(bundle);
    expect(hasError(report, GAMEPLAY_ITEMS, '$', '文件根必须是对象')).toBe(true);
  });

  it('entries 不是数组要报错', () => {
    const bundle = bundleWith();
    bundle.assets.items = { schema_version: 2, entries: {} };
    const { report } = runBundle(bundle);
    expect(hasError(report, ASSETS, '$.entries', '必须是数组')).toBe(true);
  });

  it('顶层未定义字段不允许静默忽略', () => {
    const bundle = bundleWith();
    bundle.assets.items = { schema_version: 2, entries: [], extra: 1 };
    const { report } = runBundle(bundle);
    expect(hasError(report, ASSETS, '$.extra', '未定义的顶层字段')).toBe(true);
  });
});

describe('计划 §四 指定的负例', () => {
  it('未知 asset_id → error', () => {
    const { report } = runBundle(
      bundleWith({
        gameplay: { items: [itemEntry({ asset_id: 'ghost_world', icon_asset_id: 'ghost_icon' })] },
      }),
    );
    expect(hasError(report, GAMEPLAY_ITEMS, '.asset_id', '未知素材 ID：ghost_world')).toBe(true);
    expect(
      hasError(report, GAMEPLAY_ITEMS, '.icon_asset_id', '未知图标素材 ID：ghost_icon'),
    ).toBe(true);
  });

  it('帧索引越界 → error', () => {
    const { report } = runBundle(
      bundleWith({
        assets: { player: [spritesheetEntry('player_idle', 4, [0, 1, 2, 7])] },
      }),
    );
    expect(hasError(report, PLAYER_ASSETS, '.frames[3]', '帧索引越界：7 >= frame_count 4')).toBe(
      true,
    );
  });

  it('路径带前导 / → error', () => {
    const { report } = runBundle(
      bundleWith({ assets: { items: [imageEntry('fire_bottle_world', '/assets/items/world/fire_bottle.png')] } }),
    );
    expect(hasError(report, ASSETS, '.path', '路径不得以 / 开头')).toBe(true);
  });

  it('非 snake_case 的 id → error', () => {
    const { report } = runBundle(
      bundleWith({ gameplay: { items: [itemEntry({ id: 'FireBottle' })] } }),
    );
    expect(hasError(report, GAMEPLAY_ITEMS, '.id', 'id 必须是 snake_case：FireBottle')).toBe(true);
  });

  it('tbd_refs:["P21"] → error', () => {
    const { report } = runBundle(
      bundleWith({ assets: { items: [imageEntry('fire_bottle_world', 'assets/items/world/fire_bottle.png', { certainty: 'tbd', tbd_refs: ['P21'] })] } }),
    );
    expect(hasError(report, ASSETS, '.tbd_refs[0]', '待确认引用必须是 P01–P20 或 D 前缀，实际：P21')).toBe(
      true,
    );
  });

  it('tbd_refs:["D07"] 与 P01/P20 必须放行', () => {
    const { report } = runBundle(
      bundleWith({
        assets: {
          items: [
            imageEntry('fire_bottle_world', 'assets/items/world/fire_bottle.png', {
              certainty: 'tbd',
              tbd_refs: ['D07'],
            }),
            imageEntry('ice_bottle_world', 'assets/items/world/ice_bottle.png', {
              certainty: 'tbd',
              tbd_refs: ['P01', 'P20'],
            }),
          ],
        },
      }),
    );
    expect(
      report.errors.filter((issue) => issue.file === ASSETS && issue.path.includes('tbd_refs'))
        .length,
    ).toBe(0);
  });

  it('certainty=tbd 但没给引用 → error', () => {
    const { report } = runBundle(
      bundleWith({
        assets: {
          items: [
            imageEntry('fire_bottle_world', 'assets/items/world/fire_bottle.png', {
              certainty: 'tbd',
              tbd_refs: [],
            }),
          ],
        },
      }),
    );
    expect(hasError(report, ASSETS, '.tbd_refs', 'certainty=tbd 时必须给出至少一个引用')).toBe(true);
  });

  it('素材条目缺溯源字段 → error', () => {
    const entry = imageEntry('fire_bottle_world', 'assets/items/world/fire_bottle.png');
    delete entry['notes'];
    delete entry['tbd_refs'];
    const { report } = runBundle(bundleWith({ assets: { items: [entry] } }));
    expect(hasError(report, ASSETS, '.notes', 'notes 必须是字符串')).toBe(true);
    expect(hasError(report, ASSETS, '.tbd_refs', 'tbd_refs 必须是数组')).toBe(true);
  });

  it('定义条目缺溯源字段 → error（不允许靠缺省绕过）', () => {
    const entry = itemEntry();
    delete entry['notes'];
    const { report } = runBundle(bundleWith({ gameplay: { items: [entry] } }));
    expect(hasError(report, GAMEPLAY_ITEMS, '.notes', '缺少设计溯源字段')).toBe(true);
  });
});

describe('缺素材两档', () => {
  const bundle = bundleWith({
    assets: {
      items: [
        imageEntry('fire_bottle_world', 'assets/items/world/fire_bottle.png'),
        imageEntry('fire_bottle_icon', 'assets/items/icons/fire_bottle.png'),
      ],
    },
  });

  it('默认模式：缺素材记 warning 并计数，不进 errors', () => {
    const { validator, report } = runBundle(bundle);
    expect(validator.missingAssets).toBe(2);
    expect(
      report.warnings.filter((issue) => issue.message.includes('素材文件缺失')).length,
    ).toBe(2);
    expect(report.errors.some((issue) => issue.message.includes('素材文件缺失'))).toBe(false);
  });

  it('--strict-assets：同样的缺失变 error', () => {
    const { validator, report } = runBundle(bundle, { strictAssets: true });
    expect(validator.missingAssets).toBe(2);
    expect(
      report.errors.filter((issue) => issue.message.includes('素材文件缺失')).length,
    ).toBe(2);
  });

  it('文件在场时既不 warning 也不 error', () => {
    const { validator, report } = runBundle(bundle, {
      strictAssets: true,
      existingAssets: ['assets/items/world/fire_bottle.png', 'assets/items/icons/fire_bottle.png'],
    });
    expect(validator.missingAssets).toBe(0);
    expect(report.issues.some((issue) => issue.message.includes('素材文件缺失'))).toBe(false);
  });
});

describe('spritesheet 登记门禁（计划 1.7 / 1.4）', () => {
  it('非玩家表登记 spritesheet 且无 §2.4 排布出处 → error', () => {
    const { report } = runBundle(
      bundleWith({
        assets: {
          items: [
            {
              ...imageEntry('fire_bottle_world', 'assets/items/world/fire_bottle.png'),
              kind: 'spritesheet',
              sheet: { frame_count: 2, margin_px: 0, spacing_px: 0 },
              animations: [{ id: 'fire_bottle_idle', frames: [0, 1], frame_rate: 8, repeat: -1 }],
            },
          ],
        },
      }),
    );
    expect(
      hasError(report, ASSETS, '.kind', '禁止登记为 spritesheet'),
    ).toBe(true);
  });

  it('玩家 spritesheet 必须包含 7 张基础表、2 张方向攻击衍生表、3 张黄桃动作表和 2 张黄桃攻击衍生表', () => {
    const { report } = runBundle(
      bundleWith({ assets: { player: [spritesheetEntry('player_idle', 4, [0, 1, 2, 3])] } }),
    );
    expect(hasError(report, PLAYER_ASSETS, '$.entries', '玩家 spritesheet 必须为 7 张基础表加 2 张方向攻击衍生表加 3 张黄桃动作表加 2 张黄桃攻击衍生表，实际 1')).toBe(
      true,
    );
  });

  it('player_death 不得登记任何条目', () => {
    const { report } = runBundle(
      bundleWith({
        assets: {
          player: [
            spritesheetEntry('player_idle', 4, [0, 1, 2, 3]),
            imageEntry('player_death', 'assets/player/player_death.png'),
          ],
        },
      }),
    );
    expect(hasError(report, PLAYER_ASSETS, '$.entries', 'player_death 表现方式未定案')).toBe(true);
  });

  it('player_run 行序 down/up/left/right 起始帧固定', () => {
    const run = spritesheetEntry('player_run', 24, Array.from({ length: 24 }, (_, i) => i), {
      animations: [
        { id: 'run_down', frames: [0, 1, 2, 3, 4, 5], frame_rate: 12, repeat: -1 },
        { id: 'run_up', frames: [12, 13, 14, 15, 16, 17], frame_rate: 12, repeat: -1 },
        { id: 'run_left', frames: [6, 7, 8, 9, 10, 11], frame_rate: 12, repeat: -1 },
        { id: 'run_right', frames: [18, 19, 20, 21, 22, 23], frame_rate: 12, repeat: -1 },
      ],
    });
    const { report } = runBundle(bundleWith({ assets: { player: [run] } }));
    expect(hasError(report, PLAYER_ASSETS, '.animations', 'run_up 起始帧必须是 6')).toBe(true);
    expect(hasError(report, PLAYER_ASSETS, '.animations', 'run_left 起始帧必须是 12')).toBe(true);
    expect(
      hasError(report, PLAYER_ASSETS, '.animations', '缺少 run_'),
    ).toBe(false);
  });

  it('动画未覆盖全部帧 → warning 而非 error', () => {
    const { report } = runBundle(
      bundleWith({ assets: { player: [spritesheetEntry('player_idle', 4, [0, 1])] } }),
    );
    expect(hasError(report, PLAYER_ASSETS, '.animations', '动画未覆盖')).toBe(false);
    expect(
      report.warnings.some(
        (issue) => issue.file === PLAYER_ASSETS && issue.message.includes('动画未覆盖全部 4 帧'),
      ),
    ).toBe(true);
  });
});

describe('states 契约（计划 1.5）', () => {
  it('数量必须恰好 16 条', () => {
    const { report } = runBundle(bundleWith({ interaction: { states: [] } }));
    expect(hasError(report, STATES, '$.entries', '状态条目必须恰好 16 条，实际 0')).toBe(true);
  });

  it('channel 九值之外（含原样 feedback/status）→ error', () => {
    const { report } = runBundle(
      bundleWith({
        interaction: {
          states: [
            stateEntry('burning', 'feedback/status'),
            stateEntry('frozen', 'thermal'),
          ],
        },
      }),
    );
    expect(
      hasError(report, STATES, '.channel', 'channel 必须在九值枚举内（feedback/status 需归一为 feedback），实际：feedback/status'),
    ).toBe(true);
  });

  it('九值内的 feedback 通道放行', () => {
    const { report } = runBundle(
      bundleWith({ interaction: { states: [stateEntry('scalded', 'feedback')] } }),
    );
    expect(
      report.errors.some((issue) => issue.file === STATES && issue.path.includes('.channel'))
    ).toBe(false);
  });

  it('从第 7 列造出来的 preview 状态 → error', () => {
    const fourteen = EXPECTED_STATE_IDS.slice(0, 15).map((id) => stateEntry(id, 'thermal'));
    const { report } = runBundle(
      bundleWith({ interaction: { states: [...fourteen, stateEntry('preview', 'device')] } }),
    );
    expect(hasError(report, STATES, '$.entries', '未在契约中的状态 ID：preview')).toBe(true);
    expect(hasError(report, STATES, '$.entries', '契约要求但缺失的状态 ID：transformed')).toBe(true);
  });

  it('16 条契约 ID 齐全时不再报数量/未知', () => {
    const states = EXPECTED_STATE_IDS.map((id) => stateEntry(id, 'thermal'));
    const { report } = runBundle(bundleWith({ interaction: { states } }));
    expect(
      report.errors.some(
        (issue) =>
          issue.file === STATES &&
          (issue.message.includes('状态条目必须恰好') ||
            issue.message.includes('未在契约中的状态 ID') ||
            issue.message.includes('契约要求但缺失的状态 ID')),
      ),
    ).toBe(false);
  });

  it('设计表原文四列缺失 → error', () => {
    const entry = stateEntry('burning', 'thermal');
    delete entry['coexistence'];
    const { report } = runBundle(bundleWith({ interaction: { states: [entry] } }));
    expect(hasError(report, STATES, '.coexistence', '必须保留设计表原文描述')).toBe(true);
  });
});

describe('rules 契约', () => {
  function ruleEntry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      id: 'r01_burn_tick',
      design_rule_id: 'R01',
      name: 'burn_tick',
      design_events: 'element_tick',
      design_source: '火焰区域',
      design_target: '实体',
      design_conditions: '持续',
      design_result: '造成伤害',
      design_dedup: '按目标间隔',
      on: ['element_tick'],
      source: {},
      target: {},
      effects: [{ type: 'damage' }],
      limits: {},
      dedup: 'event_target_rule',
      certainty: 'confirmed',
      tbd_refs: [],
      notes: '单测条目',
      ...overrides,
    };
  }

  it('R01–R29 之外的展示编号 → error', () => {
    const { report } = runBundle(
      bundleWith({ interaction: { rules: [ruleEntry({ design_rule_id: 'R30' })] } }),
    );
    expect(hasError(report, RULES, '.design_rule_id', '必须是 R01–R29，实际：R30')).toBe(true);
  });

  it('展示编号重复 → error', () => {
    const { report } = runBundle(
      bundleWith({ interaction: { rules: [ruleEntry(), ruleEntry({ id: 'r01_other', name: 'other' })] } }),
    );
    expect(hasError(report, RULES, '.design_rule_id', '展示编号重复：R01')).toBe(true);
  });

  it('运行 ID 必须由展示编号 + 规则名推导', () => {
    const { report } = runBundle(
      bundleWith({ interaction: { rules: [ruleEntry({ id: 'burn_tick' })] } }),
    );
    expect(hasError(report, RULES, '.id', '运行 ID 必须是 r01_burn_tick，实际：burn_tick')).toBe(true);
  });

  it('正确 ID 与事件集合一致时不报这两类错', () => {
    const { report } = runBundle(bundleWith({ interaction: { rules: [ruleEntry()] } }));
    expect(
      report.errors.some(
        (issue) =>
          issue.file === RULES &&
          (issue.message.includes('运行 ID 必须是') || issue.message.includes('不一致') || issue.message.includes('必须是 R01–R29')),
      ),
    ).toBe(false);
  });

  it('未登记的事件类型 → error', () => {
    const { report } = runBundle(
      bundleWith({ interaction: { rules: [ruleEntry({ on: ['explode'] })] } }),
    );
    expect(hasError(report, RULES, '.on[0]', '未登记的事件类型：explode')).toBe(true);
  });

  it('effects/dedup 的 tbd 骨架不要求计算器', () => {
    const { report } = runBundle(
      bundleWith({
        interaction: {
          rules: [ruleEntry({ effects: [{ type: 'tbd' }], dedup: 'tbd' })],
        },
      }),
    );
    expect(
      report.errors.some(
        (issue) =>
          issue.file === RULES &&
          (issue.message.includes('calculator_id') || issue.message.includes('dedup 非法')),
      ),
    ).toBe(false);
  });

  it('area_target_interval 必须给出 interval_ms', () => {
    const { report } = runBundle(
      bundleWith({ interaction: { rules: [ruleEntry({ dedup: 'area_target_interval' })] } }),
    );
    expect(
      hasError(report, RULES, '.limits.interval_ms', 'area_target_interval 必须给出 interval_ms'),
    ).toBe(true);
  });

  it('空 selector 合法，非对象才报错', () => {
    const ok = runBundle(bundleWith({ interaction: { rules: [ruleEntry({ source: {}, target: {} })] } }));
    expect(hasError(ok.report, RULES, '.source', 'selector 必须是对象')).toBe(false);
    const bad = runBundle(bundleWith({ interaction: { rules: [ruleEntry({ source: null })] } }));
    expect(hasError(bad.report, RULES, '.source', 'selector 必须是对象')).toBe(true);
  });

  it('未声明的筛选字段 → error', () => {
    const { report } = runBundle(
      bundleWith({ interaction: { rules: [ruleEntry({ target: { all_things: ['x'] } })] } }),
    );
    expect(hasError(report, RULES, '.target.all_things', '未声明的筛选字段：all_things')).toBe(true);
  });
});

describe('tags / capabilities 归属', () => {
  it('布尔能力复制成标签 → error', () => {
    const { report } = runBundle(
      bundleWith({ gameplay: { items: [itemEntry({ tags: ['bottle', 'launchable'] })] } }),
    );
    expect(hasError(report, GAMEPLAY_ITEMS, '.tags[1]', '布尔能力不得复制成标签：launchable')).toBe(
      true,
    );
  });

  it('标签重复 → error', () => {
    const { report } = runBundle(
      bundleWith({
        gameplay: { items: [itemEntry({ tags: ['impact_source', 'impact_source', 'weapon'] })] },
      }),
    );
    expect(hasError(report, GAMEPLAY_ITEMS, '.tags', '标签重复')).toBe(true);
  });

  it('anchored 落在 capabilities → error（它属于 physical）', () => {
    const { report } = runBundle(
      bundleWith({
        gameplay: { items: [itemEntry({ capabilities: { anchored: true } })] },
      }),
    );
    expect(
      hasError(report, GAMEPLAY_ITEMS, '.capabilities.anchored', '能力不在白名单'),
    ).toBe(true);
  });

  it('capabilities 里登记 false → error（缺省即 false）', () => {
    const { report } = runBundle(
      bundleWith({ gameplay: { items: [itemEntry({ capabilities: { launchable: false } })] } }),
    );
    expect(hasError(report, GAMEPLAY_ITEMS, '.capabilities.launchable', '能力只登记 true')).toBe(true);
  });

  it('retained 与 consumable 库存互斥 → error', () => {
    const { report } = runBundle(
      bundleWith({
        gameplay: { items: [itemEntry({ tags: ['bottle', 'retained'], inventory: { mode: 'consumable' } })] },
      }),
    );
    expect(
      hasError(report, GAMEPLAY_ITEMS, '.inventory.mode', '场景保留物不能同时是可消耗库存'),
    ).toBe(true);
  });

  it('引用未登记规则 ID → error', () => {
    const { report } = runBundle(
      bundleWith({ gameplay: { items: [itemEntry({ related_rules: ['r99_ghost'] })] } }),
    );
    expect(hasError(report, GAMEPLAY_ITEMS, '.related_rules[0]', '未知规则 ID：r99_ghost')).toBe(true);
  });
});

describe('跨文件撞号', () => {
  it('同一素材 ID 出现在两个文件 → error，只报后出现的那条', () => {
    const { report } = runBundle(
      bundleWith({
        assets: {
          items: [imageEntry('shared_id', 'assets/items/world/shared_id.png')],
          effects: [imageEntry('shared_id', 'assets/effects/shared_id.png')],
        },
      }),
    );
    const hits = report.errors.filter((issue) =>
      issue.message.includes('素材 ID 跨文件重复：shared_id'),
    );
    expect(hits.length).toBe(1);
    expect(hits[0]?.file).toBe(fileLabel('assets', 'effects'));
  });

  it('同文件内重复由 checkIds 负责，不叠加跨文件错误', () => {
    const { report } = runBundle(
      bundleWith({
        assets: {
          items: [
            imageEntry('fire_bottle_world', 'assets/items/world/fire_bottle.png'),
            imageEntry('fire_bottle_world', 'assets/items/world/fire_bottle.png'),
          ],
        },
      }),
    );
    expect(hasError(report, ASSETS, '.id', '同文件内 id 重复：fire_bottle_world')).toBe(true);
    expect(
      report.errors.some((issue) => issue.message.includes('素材 ID 跨文件重复')),
    ).toBe(false);
  });
});

describe('未知字段挡住（不允许静默忽略）', () => {
  it('条目里的未声明字段 → error', () => {
    const overrides: Entries = { items: [itemEntry({ bogus_field: 1 })] };
    const { report } = runBundle(bundleWith({ gameplay: overrides }));
    expect(
      hasError(report, GAMEPLAY_ITEMS, '.bogus_field', '未声明的字段 bogus_field'),
    ).toBe(true);
  });
});
