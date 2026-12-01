/**
 * 真实数据层契约：只读 25 个入库 JSON 与生成 fixture，不依赖 temp/ 下的 dump。
 * 这里断言"数量、骨架形状、引用闭合"，设计原文逐字性由 RULE_DESIGN_SNAPSHOT 守住。
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DATA_FILE_MANIFEST } from '../src/config/dataFiles';
import { Validator } from '../src/config/validate';
import {
  generatedObjectIds,
  generatedRewardIds,
  removedIdsStillGenerated,
  withSupplementaryItems,
} from '../src/config/buildFromDesign';
import {
  HEALING_ITEM_ID,
  ICON_REUSE,
  REMOVED_OBJECT_IDS,
  REMOVED_REWARD_IDS,
  SUPPLEMENTARY_ITEM_DEFINITIONS,
  SUPPLEMENTARY_ITEMS_LABEL,
} from '../src/config/supplementaryItems';
import { ITEM_CATALOG } from '../src/game/inventory/defaultInventory';
import { EXPECTED_STATE_IDS } from '../src/config/xlsxMap';
import { absoluteDataPath, assetExists, loadDataBundle } from '../scripts/lib/loadDataBundle';
import {
  ACCEPTANCE_ROWS,
  RULE_DESIGN_SNAPSHOT,
  RULE_MATRIX,
} from './fixtures/rulesMatrix.generated';

type Rec = Record<string, unknown>;
interface DataJson {
  schema_version: number;
  entries: Rec[];
}

function readJson(relativePath: string): DataJson {
  return JSON.parse(readFileSync(absoluteDataPath(relativePath), 'utf8')) as DataJson;
}

function assetPathsOf(entry: Rec): string[] {
  const kind = entry['kind'];
  if (kind === 'audio') {
    const paths = entry['paths'];
    return Array.isArray(paths) ? paths.filter((path): path is string => typeof path === 'string') : [];
  }
  if (kind === 'image' || kind === 'spritesheet' || kind === 'font') {
    const path = entry['path'];
    return typeof path === 'string' ? [path] : [];
  }
  return [];
}

/**
 * I31 两态精确计数：迁移前 = 当前入库 JSON（13 道具、23 对象含 supply_station、2 奖励含通用补给）；
 * 迁移后 = 用户运行 data:dump / data:build 后的生成结果（14 道具含回血药剂、22 对象、1 奖励）。
 * 以 items.json 是否含回血药剂判定，并在下方断言三份文件不能处于混合态。
 */
const MIGRATED = readJson('src/data/gameplay/items.json').entries.some((entry) => entry['id'] === HEALING_ITEM_ID);

const EXPECTED_COUNTS: Readonly<Record<string, number>> = {
  'src/data/assets/player.json': 14,
  'src/data/assets/enemies.json': 5,
  'src/data/assets/bosses.json': 1,
  'src/data/assets/items.json': 38,
  'src/data/assets/objects.json': 21,
  'src/data/assets/terrain.json': 16,
  'src/data/assets/effects.json': 42,
  'src/data/assets/audio.json': 19,
  'src/data/assets/fonts.json': 0,
  'src/data/assets/backgrounds.json': 6,
  'src/data/assets/ui.json': 15,
  'src/data/gameplay/player.json': 1,
  'src/data/gameplay/items.json': MIGRATED ? 14 : 13,
  'src/data/gameplay/weapons.json': 2,
  'src/data/gameplay/enemies.json': 4,
  'src/data/gameplay/bosses.json': 1,
  'src/data/gameplay/objects.json': MIGRATED ? 22 : 23,
  'src/data/gameplay/terrain.json': 4,
  'src/data/gameplay/forms.json': 1,
  'src/data/gameplay/rewards.json': MIGRATED ? 1 : 2,
  'src/data/interaction/attributes.json': 39,
  'src/data/interaction/states.json': 16,
  'src/data/interaction/rules.json': 29,
  'src/data/interaction/globals.json': 0,
  'src/data/levels/cave.json': 1,
  'src/data/levels/ocean.json': 0,
  'src/data/levels/map_config.json': 1,
};

const RULES = readJson('src/data/interaction/rules.json').entries;
const RULE_IDS = RULES.map((rule) => String(rule['design_rule_id']));

describe('27 个配置文件落盘', () => {
  it('清单与磁盘一致，schema_version=2，entries 为数组', () => {
    expect(DATA_FILE_MANIFEST).toHaveLength(27);
    for (const file of DATA_FILE_MANIFEST) {
      const data = readJson(file.relativePath);
      expect(data.schema_version, file.relativePath).toBe(2);
      expect(Array.isArray(data.entries), file.relativePath).toBe(true);
    }
  });

  it('条目数与已确认骨架一致（禁止空 entries 骗绿）', () => {
    expect(Object.keys(EXPECTED_COUNTS)).toHaveLength(27);
    for (const [relativePath, count] of Object.entries(EXPECTED_COUNTS)) {
      expect(readJson(relativePath).entries.length, relativePath).toBe(count);
    }
  });

  it('真实数据校验 0 error；缺素材 warning 与磁盘实况动态一致，strict 同步转 error', () => {
    const { bundle, missingFiles, unreadableFiles } = loadDataBundle();
    expect(missingFiles).toEqual([]);
    expect(unreadableFiles).toEqual([]);

    const assetFiles = bundle.assets as unknown as Record<string, { entries: Rec[] }>;
    const referencedPaths = Object.values(assetFiles).flatMap((file) =>
      file.entries.flatMap(assetPathsOf),
    );
    const expectedMissing = referencedPaths.filter((path) => !assetExists(path)).length;
    expect(referencedPaths.length).toBeGreaterThan(0);

    const validator = new Validator(bundle, {
      strictAssets: false,
      assetExists,
      supplementaryItems: SUPPLEMENTARY_ITEM_DEFINITIONS,
    });
    const report = validator.run();
    expect(report.errors).toEqual([]);
    expect(validator.missingAssets).toBe(expectedMissing);
    const missingWarnings = report.warnings.filter((issue) =>
      issue.message.includes('素材文件缺失'),
    );
    expect(missingWarnings).toHaveLength(expectedMissing);
    // 交付的静态变体表（地形中心变体、物体状态样张）本来就没有动画，属于信息级告警：
    // 它不参与「缺素材」口径，但除了它之外不允许出现别的告警类型，防止新问题被静默吞掉。
    for (const warning of report.warnings.filter((issue) => !issue.message.includes('素材文件缺失'))) {
      expect(warning.message).toContain('未登记动画');
    }

    const strict = new Validator(bundle, {
      strictAssets: true,
      assetExists,
      supplementaryItems: SUPPLEMENTARY_ITEM_DEFINITIONS,
    }).run();
    expect(strict.errors).toHaveLength(expectedMissing);
    expect(
      strict.warnings.filter((issue) => issue.message.includes('素材文件缺失')),
    ).toHaveLength(0);
  });
});

describe('规则骨架（D10）', () => {
  it('29 条 R01–R29，design_* 非空且与入库快照逐字一致', () => {
    expect(RULE_IDS).toEqual(Array.from({ length: 29 }, (_, i) => `R${String(i + 1).padStart(2, '0')}`));
    const designKeys = [
      'design_rule_id',
      'name',
      'design_events',
      'design_source',
      'design_target',
      'design_conditions',
      'design_result',
      'design_dedup',
    ] as const;
    for (const rule of RULES) {
      for (const key of designKeys) {
        expect(typeof rule[key], `${String(rule['id'])}.${key}`).toBe('string');
        expect(String(rule[key]).length, `${String(rule['id'])}.${key}`).toBeGreaterThan(0);
      }
    }
    expect(RULE_DESIGN_SNAPSHOT).toEqual(
      RULES.map((rule) => ({
        id: String(rule['id']),
        design_rule_id: String(rule['design_rule_id']),
        name: String(rule['name']),
        design_events: String(rule['design_events']),
        design_source: String(rule['design_source']),
        design_target: String(rule['design_target']),
        design_conditions: String(rule['design_conditions']),
        design_result: String(rule['design_result']),
        design_dedup: String(rule['design_dedup']),
        certainty: String(rule['certainty']),
        tbd_refs: (rule['tbd_refs'] as unknown[]).map(String),
      })),
    );
  });

  it('第 9 节 28 条可执行；R25 留 tbd 延期待做', () => {
    for (const rule of RULES) {
      const designId = String(rule['design_rule_id']);
      if (designId === 'R25') {
        expect(rule['effects'], designId).toEqual([{ type: 'tbd' }]);
        expect(rule['source'], designId).toEqual({ any_tags: ['once_per_run'] });
        expect(rule['target'], designId).toEqual({});
        expect(rule['limits'], designId).toEqual({});
        expect(rule['dedup'], designId).toBe('tbd');
        expect((rule['tbd_refs'] as unknown[]).map(String), designId).toContain('D10');
      } else {
        expect(rule['effects'], designId).not.toEqual([{ type: 'tbd' }]);
        expect(rule['dedup'], designId).not.toBe('tbd');
        const refs = (rule['tbd_refs'] as unknown[]).map(String);
        expect(refs.some((ref) => ref === 'D24' || ref === 'D25'), designId).toBe(true);
      }
    }
  });

  it('10b 规则映射与沙盒三条链一致', () => {
    const byDesignId = new Map(RULES.map((rule) => [String(rule['design_rule_id']), rule]));
    expect(byDesignId.get('R01')?.['effects']).toEqual([
      { type: 'release_payload', calculator_id: 'payload_budget' },
      { type: 'destroy' },
    ]);
    expect(byDesignId.get('R01')?.['source']).toEqual({ all_tags: ['fragile'] });
    expect(byDesignId.get('R01')?.['target']).toEqual({});

    expect(byDesignId.get('R02')?.['source']).toEqual({
      any_tags: ['heat_source', 'heat_carrier'],
    });
    expect(byDesignId.get('R02')?.['target']).toEqual({
      any_tags: ['flammable', 'oiled'],
      attributes: [
        { path: 'elemental.flammability', op: 'gt', value: 0 },
        { path: 'elemental.fuel', op: 'gt', value: 0 },
      ],
      not_states: ['burning', 'frozen'],
    });
    expect(byDesignId.get('R02')?.['effects']).toEqual([
      { type: 'change_state', state_id: 'burning', calculator_id: 'ignite_check' },
    ]);

    expect(byDesignId.get('R19')?.['source']).toEqual({ all_tags: ['spring'] });
    expect(byDesignId.get('R19')?.['target']).toEqual({ all_capabilities: ['springable'] });
    expect(byDesignId.get('R19')?.['dedup']).toBe('contact_pair_cooldown');

    expect(byDesignId.get('R20')?.['source']).toEqual({
      states: [{ channel: 'motion', is: 'airborne' }],
    });
    expect(byDesignId.get('R20')?.['effects']).toEqual([
      { type: 'apply_impulse', calculator_id: 'landing_impulse' },
    ]);
  });

  it('certainty 为 confirmed 17 / suggested 11 / tbd 1', () => {
    const counts: Record<string, number> = {};
    for (const rule of RULES) {
      const key = String(rule['certainty']);
      counts[key] = (counts[key] ?? 0) + 1;
    }
    expect(counts).toEqual({ confirmed: 17, suggested: 11, tbd: 1 });
    expect(RULES.find((rule) => rule['certainty'] === 'tbd')?.['design_rule_id']).toBe('R23');
  });

  it('R25 保留 D10；映射规则统一挂 D25，R23 追加 P06', () => {
    for (const rule of RULES) {
      const refs = (rule['tbd_refs'] as unknown[]).map(String);
      if (rule['design_rule_id'] === 'R25') expect(refs, String(rule['id'])).toContain('D10');
      else {
        expect(
          refs.some((ref) => ref === 'D24' || ref === 'D25'),
          String(rule['id']),
        ).toBe(true);
      }
    }
    expect(
      (RULES.find((rule) => rule['design_rule_id'] === 'R23')?.['tbd_refs'] as unknown[]).map(String),
    ).toEqual(['D25', 'P06']);
  });
});

describe('状态与素材骨架', () => {
  it('states 恰好 16 条，无 preview', () => {
    const states = readJson('src/data/interaction/states.json').entries;
    expect(states.map((state) => state['id'])).toEqual([...EXPECTED_STATE_IDS]);
    expect(states.some((state) => state['id'] === 'preview')).toBe(false);
  });

  it('player 为 7 张基础表、2 张方向攻击衍生表、3 张黄桃动作表和 2 张黄桃攻击衍生表，无 player_death', () => {
    const player = readJson('src/data/assets/player.json').entries;
    expect(player.map((entry) => String(entry['id']))).toEqual([
      'player_hurt',
      'player_idle',
      'player_knife_attack',
      'player_pistol_attack',
      'player_pistol_attack_directional',
      'player_knife_attack_directional',
      'player_run',
      'player_stand',
      'player_throw',
      'player_yellow_peach_idle',
      'player_yellow_peach_run',
      'player_yellow_peach_stand',
      'player_yellow_peach_pistol_attack',
      'player_yellow_peach_knife_attack',
    ]);
    expect(player.every((entry) => entry['kind'] === 'spritesheet')).toBe(true);
    expect(player.some((entry) => String(entry['id']).includes('death'))).toBe(false);
  });

  it('道具素材 23 world + 15 icon', () => {
    const assets = readJson('src/data/assets/items.json').entries;
    expect(assets).toHaveLength(38);
    expect(assets.filter((entry) => String(entry['id']).endsWith('_icon'))).toHaveLength(15);
    expect(assets.filter((entry) => !String(entry['id']).endsWith('_icon'))).toHaveLength(23);
  });

  it('objects 路径不新造目录', () => {
    const assets = readJson('src/data/assets/objects.json').entries;
    expect(assets).toHaveLength(21);
    for (const entry of assets) {
      expect(String(entry['path'])).toMatch(/^assets\/objects\/(plants|minerals|mechanisms)\//);
    }
  });

  it('shell 与 resource_shell 独立 definition / asset_id', () => {
    const objects = readJson('src/data/gameplay/objects.json').entries;
    const shell = objects.find((entry) => entry['id'] === 'shell');
    const resourceShell = objects.find((entry) => entry['id'] === 'resource_shell');
    expect(shell).toBeDefined();
    expect(resourceShell).toBeDefined();
    expect(shell?.['asset_id']).not.toBe(resourceShell?.['asset_id']);
  });

  it('item_launcher 不得带 capabilities.launchable', () => {
    const items = readJson('src/data/gameplay/items.json').entries;
    const launcher = items.find((entry) => entry['id'] === 'item_launcher');
    expect(launcher).toBeDefined();
    const capabilities = (launcher?.['capabilities'] ?? {}) as Rec;
    expect(capabilities['launchable']).toBeUndefined();
    expect(capabilities['grapple_anchor']).toBe(true);
  });

  it('结构化使用释放载荷只出现在建议行，且键序稳定', () => {
    const items = readJson('src/data/gameplay/items.json').entries;
    const payloadOf = (id: string): Rec | undefined =>
      items.find((entry) => entry['id'] === id)?.['payload'] as Rec | undefined;
    expect(payloadOf('fire_bottle')).toEqual({ heat: 70, fuel: 40, radius_px: 32 });
    expect(Object.keys(payloadOf('fire_bottle') ?? {})).toEqual(['heat', 'fuel', 'radius_px']);
    expect(payloadOf('ice_bottle')).toEqual({ cold: 80, radius_px: 48 });
    expect(payloadOf('spring_shroom')).toEqual({ spring_impulse: 420 });
    expect(payloadOf('bowling_ball')).toEqual({ surface_heat_max: 100 });
    expect(payloadOf('magnet')).toEqual({ radius_px: 96, attraction: true });
    expect(payloadOf('yellow_peach')).toBeUndefined();
    expect(payloadOf('pistol')).toBeUndefined();
    expect(payloadOf('knife')).toBeUndefined();
  });

  it('弹簧组件参数来自 spring_shroom 桥接，藤蔓锚定/可燃性由生成器落库', () => {
    const objects = readJson('src/data/gameplay/objects.json').entries;
    const spring = objects.find((entry) => entry['id'] === 'spring');
    expect(spring?.['component_id']).toBe('spring_launcher');
    expect(spring?.['component_params']).toEqual({
      spring_impulse: 420,
      vertical_velocity: 120,
      gravity: 240,
      retrigger_ms: 500,
    });
    expect((spring?.['tbd_refs'] as unknown[]).map(String)).toContain('D23');

    const vine = objects.find((entry) => entry['id'] === 'flammable_vine');
    expect((vine?.['physical'] as Rec)['anchored']).toBe(true);
    expect((vine?.['elemental'] as Rec)['flammability']).toBe(0.6);
    expect((vine?.['tbd_refs'] as unknown[]).map(String)).toContain('D23');
  });

  it('黄桃唯一掉落必须引用 r25_unique_special_drop；旧通用补给（若尚未迁移）不引用 R25', () => {
    const rewards = readJson('src/data/gameplay/rewards.json').entries;
    const supply = rewards.find((entry) => entry['id'] === 'supply_exchange_generic');
    const peach = rewards.find((entry) => entry['id'] === 'yellow_peach_special_drop');
    if (MIGRATED) {
      expect(supply).toBeUndefined();
    } else {
      expect(supply).toBeDefined();
      expect(supply?.['related_rule_id']).toBeUndefined();
    }
    expect(peach).toBeDefined();
    expect(peach?.['related_rule_id']).toBe('r25_unique_special_drop');
  });
});

describe('I31 数据迁移：补充定义、生成器与运行时一致', () => {
  it('三份生成文件不能处于混合态（要么全是迁移前，要么全是 data:build 之后）', () => {
    const objects = readJson('src/data/gameplay/objects.json').entries.map((entry) => entry['id']);
    const rewards = readJson('src/data/gameplay/rewards.json').entries.map((entry) => entry['id']);
    for (const id of REMOVED_OBJECT_IDS) expect(objects.includes(id), id).toBe(!MIGRATED);
    for (const id of REMOVED_REWARD_IDS) expect(rewards.includes(id), id).toBe(!MIGRATED);
  });

  it('运行时道具目录 = JSON 道具 + 补充定义，共 14 条，回血药剂与源码定义逐字段一致', () => {
    const json = readJson('src/data/gameplay/items.json').entries;
    expect(ITEM_CATALOG.size).toBe(14);
    expect([...ITEM_CATALOG.keys()].slice(0, 13)).toEqual(json.slice(0, 13).map((entry) => entry['id']));
    const healing = SUPPLEMENTARY_ITEM_DEFINITIONS.find((entry) => entry.id === HEALING_ITEM_ID);
    expect(healing).toBeDefined();
    expect(JSON.parse(JSON.stringify(ITEM_CATALOG.get(HEALING_ITEM_ID)))).toEqual(JSON.parse(JSON.stringify(healing)));
    expect(healing?.tags).toContain('backpack_only');
    expect(ICON_REUSE[HEALING_ITEM_ID]).toBe('effect_heal');
  });

  it('生成器：13 条 Excel 道具行之后追加补充定义得到 14 条；ID 冲突直接报错', () => {
    const excelRows = readJson('src/data/gameplay/items.json').entries.filter((entry) => entry['id'] !== HEALING_ITEM_ID);
    expect(excelRows).toHaveLength(13);
    const combined = withSupplementaryItems(excelRows);
    expect(combined).toHaveLength(14);
    expect(combined.at(-1)?.['id']).toBe(HEALING_ITEM_ID);
    expect(combined.slice(0, 13)).toEqual(excelRows);
    expect(() => withSupplementaryItems([...excelRows, { id: HEALING_ITEM_ID }])).toThrow('重复');
  });

  it('生成器不再输出补给点对象与通用补给奖励（I13）', () => {
    expect(generatedObjectIds()).toHaveLength(22);
    expect(generatedObjectIds()).not.toContain('supply_station');
    expect(generatedRewardIds()).toEqual(['yellow_peach_special_drop']);
    expect(removedIdsStillGenerated()).toEqual([]);
  });

  it('补充定义在 validate 中按道具规则校验：复用图标被放行，篡改或与 JSON 不一致会报错', () => {
    const { bundle } = loadDataBundle();
    const items = bundle.gameplay.items as { schema_version: number; entries: Rec[] };
    // 迁移后 JSON 已含补充条目，校验器只做一致性比对；这里还原迁移前状态来验证道具规则本身。
    const preMigration = {
      ...bundle,
      gameplay: {
        ...bundle.gameplay,
        items: {
          ...items,
          entries: items.entries.filter((entry) => entry['id'] !== HEALING_ITEM_ID),
        },
      },
    };
    const tampered = SUPPLEMENTARY_ITEM_DEFINITIONS.map((entry) => ({ ...entry, icon_asset_id: 'healing_tonic_icon' }));
    const tamperedReport = new Validator(preMigration, {
      strictAssets: false,
      assetExists,
      supplementaryItems: tampered,
    }).run();
    expect(tamperedReport.errors.some((issue) => issue.file === SUPPLEMENTARY_ITEMS_LABEL && issue.path.includes('icon_asset_id'))).toBe(true);

    // 模拟「JSON 已含同 ID 但内容漂移」：要求逐字段一致。
    const drifted = {
      ...bundle,
      gameplay: {
        ...bundle.gameplay,
        items: {
          ...items,
          entries: [
            ...items.entries.filter((entry) => entry['id'] !== HEALING_ITEM_ID),
            { ...JSON.parse(JSON.stringify(SUPPLEMENTARY_ITEM_DEFINITIONS[0])), name: '漂移名称' },
          ],
        },
      },
    };
    const driftReport = new Validator(drifted, {
      strictAssets: false,
      assetExists,
      supplementaryItems: SUPPLEMENTARY_ITEM_DEFINITIONS,
    }).run();
    expect(driftReport.errors.some((issue) => issue.file === SUPPLEMENTARY_ITEMS_LABEL && issue.message.includes('不一致'))).toBe(true);
  });
});

describe('验收追踪与交互矩阵闭合', () => {
  it('T01–T31 全部未运行，文档与 fixture 一致', () => {
    expect(ACCEPTANCE_ROWS.map((row) => row.id)).toEqual(
      Array.from({ length: 31 }, (_, i) => `T${String(i + 1).padStart(2, '0')}`),
    );
    expect(ACCEPTANCE_ROWS.every((row) => row.status === '未运行（设计验收用例）')).toBe(true);
    const doc = readFileSync(absoluteDataPath('docs/验收追踪.md'), 'utf8');
    expect(doc.match(/未运行（设计验收用例）/g)).toHaveLength(31);
    expect(doc).not.toMatch(/\| 通过 \|/);
  });

  it('矩阵 15 行 × 10 列，引用规则全部存在', () => {
    const ruleSet = new Set(RULE_IDS);
    expect(RULE_MATRIX).toHaveLength(15);
    for (const row of RULE_MATRIX) {
      expect(row.cells).toHaveLength(10);
      for (const ruleId of row.rule_ids) {
        expect(ruleSet.has(ruleId), `${row.id} 引用 ${ruleId}`).toBe(true);
      }
    }
  });

  it('验收场景引用的规则全部存在', () => {
    const ruleSet = new Set(RULE_IDS);
    for (const row of ACCEPTANCE_ROWS) {
      for (const ruleId of row.rule_ids) {
        expect(ruleSet.has(ruleId), `${row.id} 引用 ${ruleId}`).toBe(true);
      }
    }
  });
});

describe('关卡占位（D11）', () => {
  it('cave_test 为 64×36 且行列自洽，挂 D11/D23', () => {
    const entries = readJson('src/data/levels/cave.json').entries;
    expect(entries).toHaveLength(1);
    const cave = entries[0];
    expect(cave?.['id']).toBe('cave_test');
    expect(cave?.['width_tiles']).toBe(64);
    expect(cave?.['height_tiles']).toBe(36);
    const rows = cave?.['rows'] as string[];
    expect(rows).toHaveLength(36);
    expect(rows.every((row) => row.length === 64)).toBe(true);
    expect((cave?.['tbd_refs'] as unknown[]).map(String)).toContain('D11');
    expect((cave?.['tbd_refs'] as unknown[]).map(String)).toContain('D23');
    expect((cave?.['terrain_palette'] as Rec)['~']).toBe('deep_water');
    for (let y = 6; y <= 8; y += 1) {
      expect(rows[y]?.slice(45, 48), `row ${y}`).toBe('~~~');
    }
  });

  it('ocean 本轮为空，map_config 只有固定种子', () => {
    expect(readJson('src/data/levels/ocean.json').entries).toEqual([]);
    const entries = readJson('src/data/levels/map_config.json').entries;
    expect(entries).toHaveLength(1);
    expect(entries[0]?.['level_id']).toBe('cave_test');
    expect(entries[0]?.['fixed_seed']).toBe(20261120);
  });
});