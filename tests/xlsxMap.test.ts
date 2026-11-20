import { describe, expect, it } from 'vitest';

import {
  EXPECTED_STATE_IDS,
  KNOWN_CONFLICTS,
  MAPPED_FIELD_PATHS,
  MAPPED_FIELD_SOURCE_PATTERN,
  MAPPED_FIELD_WHITELIST,
  SOURCE_TAG_TOKENS,
  UnknownDesignTokenError,
  WEAPON_ATTACK_SUGGESTIONS,
  assertKnownConflictShape,
  assertSourceTag,
  certaintyFromText,
  dispositionOf,
  mapItemRow,
  mapWeaponRow,
  normalizeRuleEvents,
  normalizeStateChannel,
  parseCertainty,
  runtimeRuleId,
  SPLIT_STATE_ROWS,
  tokenizeDesignCell,
  useModeFromText,
} from '../src/config/xlsxMap';
import {
  ELEMENTAL_ROWS,
  ITEM_ROWS,
  allRowIds,
  itemInput,
  itemRowIds,
  weaponInput,
  weaponRowIds,
} from './fixtures/design-snapshot';

const TBD_ROWS = ['item_launcher', 'yellow_peach'];

function issueText(row: ReturnType<typeof mapItemRow>): string {
  return row.issues.map((issue) => `${issue.level}:${issue.message}`).join('\n');
}

describe('certainty 解析', () => {
  it('15 行分桶必须是 confirmed 7 / suggested 6 / tbd 2', () => {
    const buckets: Record<string, string[]> = { confirmed: [], suggested: [], tbd: [] };
    for (const id of allRowIds()) {
      const parsed = parseCertainty(itemInput(id).certaintyText);
      expect(parsed.error, `${id}: ${parsed.error ?? ''}`).toBeNull();
      buckets[parsed.certainty]?.push(id);
    }
    expect(buckets.confirmed).toHaveLength(7);
    expect(buckets.suggested).toHaveLength(6);
    expect(buckets.tbd?.sort()).toEqual(TBD_ROWS.slice().sort());
  });

  it('未定/待确认/待定 都算 tbd，且 tbd 优先于建议与确认', () => {
    expect(parseCertainty('已确认改名；装载建议E，方向约定待确认').certainty).toBe('tbd');
    expect(parseCertainty('已确认保留用户名称；攻击变化未定，不预设增伤').certainty).toBe('tbd');
    expect(parseCertainty('已确认；传播/冲击阈值为建议').certainty).toBe('suggested');
    expect(parseCertainty('已确认；不擅自改成无限冷却型').certainty).toBe('confirmed');
  });

  it('无任何关键词的第 12 列文本必须报错，不能默认 confirmed', () => {
    const parsed = parseCertainty('投掷手感不错');
    expect(parsed.error).toContain('没有可判定关键词');
    expect(() => certaintyFromText('投掷手感不错')).toThrow(/没有可判定关键词/);
    expect(parseCertainty('').error).toContain('为空');
  });
});

describe('设计列词法归一', () => {
  it('中文片段进 notes，不查表也不报未知 token', () => {
    const result = tokenizeDesignCell('impact_source（攻击载荷）；装备本体不当物理对象');
    expect(result.tokens).toEqual(['impact_source']);
    expect(result.notes).toContain('攻击载荷');
    expect(result.notes).toContain('装备本体不当物理对象');
  });

  it('grappleable（场景形态建议） 归一成 token + notes，不产出伪未知值', () => {
    const result = tokenizeDesignCell('grappleable（场景形态建议）');
    expect(result.tokens).toEqual(['grappleable']);
    expect(result.notes).toEqual(['场景形态建议']);
  });

  it('只有纯 snake_case 才查表，未知值由 dispositionOf 抛错', () => {
    expect(() => dispositionOf('magnetizable', '能力')).toThrow(UnknownDesignTokenError);
    expect(dispositionOf('anchored', '能力')).toBe('physical');
    expect(dispositionOf('consumable', '能力')).toBe('use_mode');
    expect(dispositionOf('pushable', '能力')).toBe('capability');
  });

  it('来源标签白名单恰 19 个，未知标签抛错', () => {
    expect(SOURCE_TAG_TOKENS).toHaveLength(19);
    expect(() => assertSourceTag('fire_source')).toThrow(UnknownDesignTokenError);
    assertSourceTag('rolling_object');
  });
});

describe('道具行映射（15 行全量跑通）', () => {
  it('13 条道具行零 error', () => {
    for (const id of itemRowIds()) {
      const row = mapItemRow(itemInput(id));
      expect(row.issues.filter((i) => i.level === 'error'), `${id}\n${issueText(row)}`).toEqual([]);
    }
  });

  it('pistol 的 tags 排序去重后恰为 impact_source + weapon，两段中文进 notes', () => {
    const row = mapWeaponRow(weaponInput('pistol'));
    expect(row.tags).toEqual(['impact_source', 'weapon']);
    expect(row.issues).toEqual([]);
    expect(row.notes).toContain('攻击载荷');
    expect(row.notes).toContain('装备本体不当物理对象');
    expect(row.certainty).toBe('tbd');
    expect(row.tbd_refs).toContain('P08');
    expect('physical' in row).toBe(false);
    expect('elemental' in row).toBe(false);
  });

  it('武器不能走道具映射：结构化列空白必须报错', () => {
    const row = mapItemRow(itemInput('pistol'));
    const errors = row.issues.filter((i) => i.level === 'error').map((i) => i.message);
    expect(errors.join('\n')).toContain('physical.mass 必须大于 0');
    expect(errors.join('\n')).toContain('使用方式无法唯一归一');
  });

  it('item_launcher：device/launcher + rotatable/grappleable + anchored，且没有 launchable', () => {
    const row = mapItemRow(itemInput('item_launcher'));
    expect(row.tags).toContain('device');
    expect(row.tags).toContain('launcher');
    expect(row.capabilities.rotatable).toBe(true);
    expect(row.capabilities.grappleable).toBe(true);
    expect(row.capabilities.launchable).toBeUndefined();
    expect(row.physical.anchored).toBe(true);
    expect(row.certainty).toBe('tbd');
    expect(row.tbd_refs).toContain('D01');
  });

  it('spring_shroom 的 spring 标签与 springable 能力互不吞并', () => {
    const row = mapItemRow(itemInput('spring_shroom'));
    expect(row.tags).toContain('spring');
    expect(row.capabilities.springable).toBe(true);
  });

  it('yellow_peach 的 consumable 只落 use.mode，不进 tags/capabilities', () => {
    const row = mapItemRow(itemInput('yellow_peach'));
    expect(row.use_mode).toBe('consume');
    expect(row.tags).not.toContain('consumable');
    expect(row.capabilities).not.toHaveProperty('consumable');
  });

  it('retained 只来自结构化列，落 tags 的正好是 7 条', () => {
    const retained = itemRowIds().filter((id) => mapItemRow(itemInput(id)).tags.includes('retained'));
    expect(retained.sort()).toEqual(
      ['bomb', 'bowling_ball', 'grapple_hook', 'item_launcher', 'magnet', 'spring_shroom', 'yellow_peach'].sort(),
    );
    for (const id of ['fire_bottle', 'ice_bottle', 'wind_bottle', 'oil_flask', 'water_bottle', 'repulsion_ball']) {
      expect(mapItemRow(itemInput(id)).tags).not.toContain('retained');
    }
  });

  it('第 7 列逐字保留，绝不拆成状态 ID', () => {
    const row = mapItemRow(itemInput('bomb'));
    expect(row.design_state_payload).toBe('armed→triggered→destroyed');
    expect(row.notes).toContain('armed→triggered→destroyed');
    const knife = mapWeaponRow(weaponInput('knife'));
    expect(knife.notes).toContain(knife.design_state_payload);
  });

  it('第 12 列原文逐字进 notes 第一条', () => {
    for (const id of itemRowIds()) {
      const input = itemInput(id);
      expect(mapItemRow(input).notes[0]).toBe(input.certaintyText);
    }
  });

  it('第 6 列与第 14 列重叠 token 去重：pistol/knife/grapple_hook 只出现一次', () => {
    expect(mapWeaponRow(weaponInput('knife')).tags.filter((t) => t === 'impact_source')).toHaveLength(1);
    const hook = mapItemRow(itemInput('grapple_hook'));
    expect(hook.tags.filter((t) => t === 'tether_source')).toHaveLength(1);
  });

  it('速度/射程直读结构化列，零值原样落库不编造', () => {
    expect(mapItemRow(itemInput('fire_bottle')).use_speed).toBe(220);
    expect(mapItemRow(itemInput('fire_bottle')).use_range_px).toBe(160);
    expect(mapItemRow(itemInput('bomb')).use_speed).toBe(0);
    expect(mapWeaponRow(weaponInput('pistol')).attack.projectile_speed).toBe(480);
    expect(mapWeaponRow(weaponInput('pistol')).attack.range_px).toBe(240);
    expect(mapWeaponRow(weaponInput('knife')).attack.range_px).toBe(24);
  });

  it('能力列出现未知 token 必须 error 并点名', () => {
    const row = mapItemRow(itemInput('fire_bottle', { capabilitiesText: 'fragile;launchable;magnetizable' }));
    const error = row.issues.find((i) => i.level === 'error');
    expect(error?.message).toContain('magnetizable');
  });
});

describe('布尔能力双源一致性', () => {
  it('launchable 与 可发射 逐条相等', () => {
    for (const id of itemRowIds()) {
      const row = mapItemRow(itemInput(id));
      const cell = itemInput(id).physicalCells['可发射'];
      const fromColumn = cell === '1';
      expect(Boolean(row.capabilities.launchable), id).toBe(fromColumn);
    }
  });

  it('anchored 与 固定实体 逐条相等，且 anchored 不进 capabilities', () => {
    for (const id of itemRowIds()) {
      const row = mapItemRow(itemInput(id));
      expect(row.physical.anchored, id).toBe(itemInput(id).physicalCells['固定实体_0否1是'] === '1');
      expect(row.capabilities).not.toHaveProperty('anchored');
    }
  });

  it('repulsion_ball 走例外表：只有 warning 且点名 capabilities.springable', () => {
    const row = mapItemRow(itemInput('repulsion_ball'));
    expect(row.capabilities.springable).toBe(true);
    const conflicts = row.issues.filter((i) => i.message.includes('双源冲突'));
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.level).toBe('warning');
    expect(conflicts[0]?.message).toContain('capabilities.springable');
    expect(row.issues.filter((i) => i.level === 'error')).toEqual([]);
  });

  it('未登记的冲突默认 error：fire_bottle 能力列多写 springable', () => {
    const row = mapItemRow(
      itemInput('fire_bottle', { capabilitiesText: 'fragile;launchable;pushable;springable' }),
    );
    const conflicts = row.issues.filter((i) => i.message.includes('双源冲突'));
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.level).toBe('error');
    expect(conflicts[0]?.message).toContain('capabilities.springable');
  });

  it('例外表禁止通配符', () => {
    expect(() =>
      assertKnownConflictShape({ id: '*', field: 'capabilities.springable', tbd_ref: 'D01', reason: 'x' }),
    ).toThrow(/禁止通配符/);
    expect(() =>
      assertKnownConflictShape({ id: 'repulsion_ball', field: 'capabilities.*', tbd_ref: 'D01', reason: 'x' }),
    ).toThrow(/禁止通配符/);
    for (const conflict of KNOWN_CONFLICTS) expect(() => assertKnownConflictShape(conflict)).not.toThrow();
  });

  it('可作抓钩固定端不生成 capabilities，只挂 D 项', () => {
    const row = mapItemRow(itemInput('item_launcher'));
    expect(row.capabilities).not.toHaveProperty('grapple_anchor');
    expect(row.tbd_refs).toContain('D01');
    const warning = row.issues.find((i) => i.message.includes('可作抓钩固定端'));
    expect(warning?.level).toBe('warning');
  });
});

describe('状态通道与规则 ID', () => {
  it('feedback/status 归一为 feedback，未知通道返回 null', () => {
    expect(normalizeStateChannel('feedback/status')).toBe('feedback');
    expect(normalizeStateChannel('thermal')).toBe('thermal');
    expect(normalizeStateChannel('unknown_channel')).toBeNull();
  });

  it('契约状态 ID 恰好 16 条，不含 preview/destroyed', () => {
    expect(EXPECTED_STATE_IDS).toHaveLength(16);
    expect(EXPECTED_STATE_IDS).not.toContain('preview');
    expect(EXPECTED_STATE_IDS).not.toContain('destroyed');
    expect(EXPECTED_STATE_IDS.filter((id) => ['aiming', 'locked', 'loaded'].includes(id))).toHaveLength(3);
    expect(SPLIT_STATE_ROWS['aiming/locked/loaded']).toEqual(['aiming', 'locked', 'loaded']);
  });

  it('规则事件按 / 切分并排序，未知 token 抛错', () => {
    expect(normalizeRuleEvents('projectile_hit/range_end/landed')).toEqual([
      'landed',
      'projectile_hit',
      'range_end',
    ]);
    expect(normalizeRuleEvents('contact')).toEqual(['collision']);
    expect(() => normalizeRuleEvents('exploded')).toThrow(/未登记的设计事件/);
  });

  it('runtime 规则 ID = rNN_规则名，展示编号非 Rxx 抛错', () => {
    expect(runtimeRuleId('R01', 'release_payload')).toBe('r01_release_payload');
    expect(() => runtimeRuleId('1', 'x')).toThrow(/R01–R29/);
  });
});

describe('使用方式归一', () => {
  it('13 条道具行各自唯一命中', () => {
    for (const id of itemRowIds()) {
      expect(() => useModeFromText(itemInput(id).useText)).not.toThrow();
    }
    expect(useModeFromText('直线投掷；命中/射程末端破碎')).toBe('throw');
    expect(useModeFromText('放置于地面')).toBe('place');
    expect(() => useModeFromText('远程射击；瞄准方向待细化')).toThrow(/无法唯一归一/);
  });
});

describe('映射字段白名单 provenance', () => {
  it('恰好 46 条，path 唯一、无通配', () => {
    expect(MAPPED_FIELD_WHITELIST).toHaveLength(46);
    expect(new Set(MAPPED_FIELD_PATHS).size).toBe(46);
    for (const field of MAPPED_FIELD_WHITELIST) {
      expect(field.path, field.path).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/);
      expect(field.path).not.toMatch(/[*?[\]]/);
    }
  });

  it('source 只允许单个精确 token，分隔符/括注一律进 note', () => {
    for (const field of MAPPED_FIELD_WHITELIST) {
      expect(field.source, `${field.path}: ${field.source}`).toMatch(MAPPED_FIELD_SOURCE_PATTERN);
      expect(field.source).not.toMatch(/[\s;；/（）()]/);
    }
  });

  it('path 逐条快照，顺序稳定', () => {
    expect(MAPPED_FIELD_PATHS).toEqual([
      'id',
      'name',
      'category',
      'asset_id',
      'icon_asset_id',
      'use.mode',
      'use.aim',
      'use.speed',
      'use.range_px',
      'inventory.mode',
      'tags',
      'capabilities.pushable',
      'capabilities.springable',
      'capabilities.launchable',
      'capabilities.grappleable',
      'capabilities.heat_carrier',
      'capabilities.rotatable',
      'physical.mass',
      'physical.friction',
      'physical.restitution',
      'physical.push_resistance',
      'physical.static_resistance',
      'physical.magnetic_response',
      'physical.anchored',
      'physical.impact_threshold',
      'elemental.heat_capacity',
      'elemental.flammability',
      'elemental.heat_retention',
      'elemental.wind_exposure',
      'initial_state.temperature',
      'initial_state.wetness',
      'initial_state.oil_amount',
      'initial_state.surface_heat',
      'collision',
      'related_rules',
      'certainty',
      'tbd_refs',
      'notes',
      'design_state_payload',
      'attack.mode',
      'attack.base_damage',
      'attack.impulse',
      'attack.interval_ms',
      'attack.range_px',
      'attack.projectile_speed',
      'attack.source_quote',
    ]);
    expect(MAPPED_FIELD_PATHS.filter((path) => path.startsWith('attack.'))).toHaveLength(7);
  });

  it('武器 quote 与元素与能力#列7 逐字一致，数值与 quote 不脱节', () => {
    for (const id of ['pistol', 'knife'] as const) {
      const quote = ELEMENTAL_ROWS.find((row) => row.id === id)?.cells['使用释放载荷_建议'];
      expect(quote, id).toBeDefined();
      expect(WEAPON_ATTACK_SUGGESTIONS[id]?.source_quote, id).toBe(quote);
    }
    expect(WEAPON_ATTACK_SUGGESTIONS['pistol']).toMatchObject({
      mode: 'projectile',
      base_damage: 8,
      impulse: 30,
    });
    expect(WEAPON_ATTACK_SUGGESTIONS['knife']).toMatchObject({
      mode: 'melee',
      base_damage: 10,
      impulse: 60,
    });
    expect(ITEM_ROWS.find((row) => row.id === 'pistol')?.cells['使用方式']).toContain('远程');
    expect(ITEM_ROWS.find((row) => row.id === 'knife')?.cells['使用方式']).toContain('近距离');
  });

  it('13 个道具的 static_resistance 都是 0（属性字典默认值，不冒充数据列）', () => {
    for (const id of itemRowIds()) {
      expect(mapItemRow(itemInput(id)).physical.static_resistance, id).toBe(0);
    }
  });
});

describe('快照自检', () => {
  it('三张表的 ID 行集合一致', () => {
    expect(ITEM_ROWS).toHaveLength(15);
    expect(new Set(allRowIds()).size).toBe(15);
    expect(weaponRowIds()).toEqual(['pistol', 'knife']);
    expect(itemRowIds()).toHaveLength(13);
  });
});
