import { describe, expect, it } from 'vitest';
import {
  assignGroundMaterials,
  classifyKinds,
  DECAL_GROUPS,
  DECOR_SPRITES,
  deepWallShade,
  dualGridCode,
  dualGridFrame,
  hasWallFace,
  isCoveredByWallTop,
  isEmissiveColor,
  isFlatWall,
  isWallLitScreenCell,
  isWallRimColor,
  MATERIAL_INDEX,
  MATERIAL_NONE,
  pickVariant,
  planDecor,
  TILES_V2_FRAMES,
  wallDistanceField,
  wallFaceCode,
  wallFaceFrame,
  wallLightComposite,
  type CellGrid,
  type CellKind,
  type DecorInput,
} from '../src/systems/map/tilesV2';
import { tilesModeOf } from '../src/game/tilesMode';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';
import { FIRST_LAYER_MAP_CONFIG } from '../src/systems/map/mapConfig';
import { getThemeAt } from '../src/systems/map/themeDistribution';
import { Y_SORT_BASE_DEPTH, Y_SORT_SPAN, WALL_TOP_V2_DEPTH, THROW_DEPTH, ySortDepth } from '../src/game/depths';
import framesV2 from '../src/assets/terrainV2.assets.json';
import manifest from '../src/assets/publicAssets.generated.json';

/** 用字符画建格子：# 墙、. 地面、~ 水。 */
function gridOf(rows: readonly string[]): CellGrid {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  return {
    widthTiles: width,
    heightTiles: height,
    kindAt: (x, y) => {
      const char = rows[y]?.[x];
      return char === '#' || char === undefined ? 'wall' : char === '~' ? 'water' : 'floor';
    },
  };
}

describe('瓦片 v2：双网格编码与选帧', () => {
  it('四角位 TL=1 TR=2 BL=4 BR=8 对应 (i-1,j-1)(i,j-1)(i-1,j)(i,j)', () => {
    const only = (cx: number, cy: number) => (x: number, y: number) => x === cx && y === cy;
    expect(dualGridCode(only(4, 4), 5, 5)).toBe(1);
    expect(dualGridCode(only(5, 4), 5, 5)).toBe(2);
    expect(dualGridCode(only(4, 5), 5, 5)).toBe(4);
    expect(dualGridCode(only(5, 5), 5, 5)).toBe(8);
    expect(dualGridCode(() => true, 0, 0)).toBe(15);
    expect(dualGridCode(() => false, 3, 3)).toBe(0);
  });

  it('code 0 不放；1–14 落在本材质的帧段内；15 只用 8 个全覆盖变体且主帧约 30%', () => {
    const rock = TILES_V2_FRAMES.ground[MATERIAL_INDEX.rock]!;
    expect(dualGridFrame(rock, 0, 123)).toBeNull();
    for (let code = 1; code <= 14; code += 1) {
      const frame = dualGridFrame(rock, code, 7)!;
      expect(frame).toBeGreaterThanOrEqual(17);
      expect(frame).toBeLessThanOrEqual(42);
    }
    let main = 0;
    const seen = new Set<number>();
    for (let h = 0; h < 4000; h += 1) {
      const frame = dualGridFrame(rock, 15, Math.imul(h + 1, 2654435761) >>> 0)!;
      seen.add(frame);
      if (frame === 31) main += 1;
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([31, 32, 33, 34, 35, 36, 37, 38]);
    expect(main / 4000).toBeGreaterThan(0.25);
    expect(main / 4000).toBeLessThan(0.36);
  });

  it('直边 3/5/10/12 一半用备用帧，其他 code 从不用备用帧', () => {
    const grass = TILES_V2_FRAMES.ground[MATERIAL_INDEX.grass]!;
    let alt = 0;
    for (let h = 0; h < 2000; h += 1) if (dualGridFrame(grass, 3, Math.imul(h + 7, 2246822519) >>> 0) === 199) alt += 1;
    expect(alt / 2000).toBeGreaterThan(0.4);
    expect(alt / 2000).toBeLessThan(0.6);
    for (let h = 0; h < 200; h += 1) expect([199, 200, 201, 202]).not.toContain(dualGridFrame(grass, 7, h * 977));
  });

  it('帧表与素材尺寸一致：地面 272 帧、墙 48 帧、点缀 32 帧、精灵 18 个，且 4 张图都在 public 清单里', () => {
    const counts = Object.fromEntries(framesV2.entries.map((entry) => [entry.id, entry.sheet.frame_count]));
    expect(counts).toEqual({ terrain_v2_ground: 272, terrain_v2_wall: 48, terrain_v2_decal: 32, terrain_v2_sprites: 18 });
    const maxGround = Math.max(...TILES_V2_FRAMES.ground.flatMap((table) => [...table.codeFrames, ...table.fullVariants, ...Object.values(table.edgeAlt)]));
    expect(maxGround).toBeLessThan(272);
    expect(DECOR_SPRITES.map((sprite) => sprite.frame)).toEqual(Array.from({ length: 18 }, (_, index) => index));
    for (const entry of framesV2.entries) expect(manifest.files).toContain(entry.path);
    expect(pickVariant([5], 99)).toBe(5);
  });
});

describe('瓦片 v2：材质分配', () => {
  const rows = [
    '##########',
    '#........#',
    '#..~~....#',
    '#..~~....#',
    '#........#',
    '##########',
  ];
  const grid = gridOf(rows);
  const materials = assignGroundMaterials({ ...grid, themeAt: () => 'dark_rock', seed: 5 });
  const at = (x: number, y: number) => materials[y * grid.widthTiles + x];

  it('水格是湿泥；离水 ≤1 格（八邻）的地面是湿泥，2 格外不是', () => {
    expect(at(3, 2)).toBe(MATERIAL_INDEX.mud);
    expect(at(2, 1)).toBe(MATERIAL_INDEX.mud);
    expect(at(5, 4)).toBe(MATERIAL_INDEX.mud);
    expect(at(6, 2)).not.toBe(MATERIAL_INDEX.mud);
    expect(at(7, 4)).not.toBe(MATERIAL_INDEX.mud);
  });

  it('墙格继承南侧非墙格的材质；南侧是墙时取东/西；四周都是墙为 NONE', () => {
    expect(at(5, 0)).toBe(at(5, 1));
    const sideRows = ['####', '#.##', '####'];
    const side = gridOf(sideRows);
    const sideMaterials = assignGroundMaterials({ ...side, themeAt: () => 'luminous_fungus', seed: 1 });
    expect(sideMaterials[1 * 4 + 2]).toBe(sideMaterials[1 * 4 + 1]);
    expect(sideMaterials[0]).toBe(MATERIAL_NONE);
  });

  it('主题决定绿法：荧光菌林以发光草地为主并有菌毯，幽暗岩窟有约 1/3 岩面、不出现发光草', () => {
    const big = gridOf(Array.from({ length: 80 }, () => '.'.repeat(120)));
    const count = (theme: 'dark_rock' | 'luminous_fungus' | 'underground_water') => {
      const result = assignGroundMaterials({ ...big, themeAt: () => theme, seed: 42 });
      const tally = new Map<number, number>();
      for (const value of result) tally.set(value, (tally.get(value) ?? 0) + 1);
      return (material: number) => (tally.get(material) ?? 0) / result.length;
    };
    const fungus = count('luminous_fungus');
    expect(fungus(MATERIAL_INDEX.glowgrass)).toBeGreaterThan(0.4);
    expect(fungus(MATERIAL_INDEX.fungmat)).toBeGreaterThan(0.08);
    const rock = count('dark_rock');
    expect(rock(MATERIAL_INDEX.rock)).toBeGreaterThan(0.18);
    expect(rock(MATERIAL_INDEX.rock)).toBeLessThan(0.5);
    expect(rock(MATERIAL_INDEX.glowgrass)).toBe(0);
    const water = count('underground_water');
    expect(water(MATERIAL_INDEX.wetmoss)).toBeGreaterThan(0.15);
  });

  it('岩面斑块碎小（1.2 打磨 b）：岩窟与无主题区的岩面连通块平均不超过 20 格、最大不超过 260 格', () => {
    const width = 120;
    const height = 80;
    const big = gridOf(Array.from({ length: height }, () => '.'.repeat(width)));
    for (const theme of ['dark_rock', null] as const) {
      for (const seed of [42, 8, 5]) {
        const result = assignGroundMaterials({ ...big, themeAt: () => theme, seed });
        const seen = new Uint8Array(width * height);
        const sizes: number[] = [];
        for (let start = 0; start < result.length; start += 1) {
          if (seen[start] || result[start] !== MATERIAL_INDEX.rock) continue;
          const stack = [start];
          seen[start] = 1;
          let size = 0;
          while (stack.length > 0) {
            const index = stack.pop()!;
            size += 1;
            const x = index % width;
            const y = Math.floor(index / width);
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
              const next = ny * width + nx;
              if (!seen[next] && result[next] === MATERIAL_INDEX.rock) {
                seen[next] = 1;
                stack.push(next);
              }
            }
          }
          sizes.push(size);
        }
        const total = sizes.reduce((sum, size) => sum + size, 0);
        expect(sizes.length, `${theme} ${seed}`).toBeGreaterThan(20);
        expect(total / sizes.length, `${theme} ${seed}`).toBeLessThanOrEqual(20);
        expect(Math.max(...sizes), `${theme} ${seed}`).toBeLessThanOrEqual(260);
      }
    }
  });
});

describe('瓦片 v2：墙（深墙压暗、扁墙、正面编码）', () => {
  it('深墙距离按八邻切比雪夫计；压暗 1/2/≥3 格 → 1.0/0.70/0.40', () => {
    const grid = gridOf(['#######', '#######', '###.###', '#######', '#######', '#######', '#######']);
    const distance = wallDistanceField(grid);
    expect(distance[2 * 7 + 3]).toBe(0);
    expect(distance[1 * 7 + 2]).toBe(1);
    expect(distance[0 * 7 + 1]).toBe(2);
    expect(distance[6 * 7 + 3]).toBe(4);
    expect([1, 2, 3, 9].map(deepWallShade)).toEqual([1, 0.7, 0.4, 0.4]);
  });

  it('1 格高横向通道：南边的墙记为扁墙（不上移、无正面），通道格不被墙顶盖住；2 格高通道不受影响', () => {
    const one = gridOf(['#####', '#####', '.....', '#####', '#####']);
    expect(isFlatWall(one, 2, 3)).toBe(true);
    expect(hasWallFace(one, 2, 3)).toBe(false);
    expect(isCoveredByWallTop(one, 2, 2)).toBe(false);
    expect(hasWallFace(one, 2, 1)).toBe(true);
    const two = gridOf(['#####', '.....', '.....', '#####', '#####']);
    expect(isFlatWall(two, 2, 3)).toBe(false);
    expect(isCoveredByWallTop(two, 2, 2)).toBe(true);
    expect(isCoveredByWallTop(two, 2, 1)).toBe(false);
  });

  it('正面编码 f＝左邻墙 1＋右邻墙 2；中段在 35/36/37 里挑；墙顶/正面所在屏幕格都算墙层光照', () => {
    const grid = gridOf(['#####', '##.##', '.....']);
    // 越界当墙：最左列的左邻算墙。
    expect(wallFaceCode(grid, 0, 1)).toBe(3);
    expect(wallFaceCode(grid, 1, 1)).toBe(1);
    expect(wallFaceCode(grid, 3, 1)).toBe(2);
    expect(wallFaceCode(grid, 2, 0)).toBe(3);
    expect(wallFaceFrame(0, 1)).toBe(32);
    for (let h = 0; h < 50; h += 1) expect([35, 36, 37]).toContain(wallFaceFrame(3, h * 131));
    expect(isWallLitScreenCell(grid, 0, 0)).toBe(true);
    // (2,1) 是地面，但南邻 (2,2) 不是墙 → 不是墙层；(0,1) 是墙格本身 → 墙层。
    expect(isWallLitScreenCell(grid, 2, 1)).toBe(false);
    expect(isWallLitScreenCell(grid, 0, 1)).toBe(true);
  });

  it('墙层光照合成：先乘 0.55 再加 (墙环境−0.55×地面环境)，结果＝墙环境＋0.55×光照，且加项不为负', () => {
    const ground = { r: 0.21, g: 0.36, b: 0.36 };
    const wall = { r: 0.36, g: 0.42, b: 0.5 };
    const { multiply, add } = wallLightComposite(ground, wall, 0.55);
    for (const light of [0, 0.3, 0.6]) {
      const lit = (ground.r + light) * multiply.r + add.r;
      expect(lit).toBeCloseTo(wall.r + 0.55 * light, 6);
    }
    const clamped = wallLightComposite({ r: 1, g: 1, b: 1 }, { r: 0.1, g: 0.1, b: 0.1 }, 0.55);
    expect(clamped.add.r).toBe(0);
  });

  it('发光像素与墙边像素按 v2 调色板识别', () => {
    expect(isEmissiveColor(0x5f, 0xf0, 0xd0)).toBe(true);
    expect(isEmissiveColor(0x24, 0x5a, 0x43)).toBe(false);
    expect(isWallRimColor(0x6b, 0x88, 0xa8)).toBe(true);
    expect(isWallRimColor(0x1a, 0x26, 0x38)).toBe(false);
  });
});

function decorInput(rows: readonly string[], overrides: Partial<DecorInput> = {}): DecorInput {
  const grid = gridOf(rows);
  return {
    ...grid,
    themeAt: () => 'luminous_fungus',
    materials: assignGroundMaterials({ ...grid, themeAt: () => 'luminous_fungus', seed: 3 }),
    seed: 3,
    protectedZones: [],
    noSpriteRects: [],
    spawnLantern: null,
    sandbox: false,
    ...overrides,
  };
}

describe('瓦片 v2：装饰分布', () => {
  const rows = [
    '#'.repeat(60),
    ...Array.from({ length: 38 }, (_, y) => `#${Array.from({ length: 58 }, (_, x) => ((x > 20 && x < 30 && y > 10 && y < 20) ? '~' : '.')).join('')}#`),
    '#'.repeat(60),
  ];

  it('同一 seed 结果完全一致，换 seed 不同', () => {
    expect(planDecor(decorInput(rows))).toEqual(planDecor(decorInput(rows)));
    expect(planDecor(decorInput(rows, { seed: 99 }))).not.toEqual(planDecor(decorInput(rows)));
  });

  it('水里不放装饰：除浮萍外的点缀与精灵都不在水格；浮萍只在靠岸且北邻是水的格，而且很少', () => {
    const input = decorInput(rows);
    const plan = planDecor(input);
    const duckweed: readonly number[] = DECAL_GROUPS.duckweed;
    let waterCells = 0;
    for (let y = 0; y < input.heightTiles; y += 1) for (let x = 0; x < input.widthTiles; x += 1) if (input.kindAt(x, y) === 'water') waterCells += 1;
    const onWater = (x: number, y: number) => input.kindAt(x, y) === 'water';
    const waterDecals = plan.decals.filter((decal) => onWater(decal.xTiles, decal.yTiles));
    expect(waterDecals.every((decal) => duckweed.includes(decal.frame))).toBe(true);
    const waterSprites = plan.sprites.filter((sprite) => onWater(sprite.xTiles, sprite.yTiles));
    expect(waterSprites.every((sprite) => sprite.frame === 13)).toBe(true);
    for (const item of [...waterDecals, ...waterSprites]) {
      expect(input.kindAt(item.xTiles, item.yTiles - 1)).toBe('water');
      const neighbours = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => input.kindAt(item.xTiles + dx, item.yTiles + dy)));
      expect(neighbours).toContain('floor');
    }
    expect(waterDecals.length + waterSprites.length).toBeLessThanOrEqual(Math.ceil(waterCells * 0.1));
    expect(plan.sprites.filter((sprite) => sprite.frame === 13 || DECOR_SPRITES[sprite.frame]?.anchor !== 'wallFace').every((sprite) => input.kindAt(sprite.xTiles, sprite.yTiles) !== 'wall')).toBe(true);
  });

  it('保护区（切比雪夫半径）与禁放矩形里没有精灵；被墙顶盖住的格上没有点缀和精灵', () => {
    const zone = { xTiles: 10, yTiles: 10, radiusTiles: 4 };
    const rect = { xTiles: 40, yTiles: 5, widthTiles: 10, heightTiles: 10 };
    const input = decorInput(rows, { protectedZones: [zone], noSpriteRects: [rect] });
    const plan = planDecor(input);
    expect(plan.sprites.length).toBeGreaterThan(20);
    for (const sprite of plan.sprites) {
      const def = DECOR_SPRITES[sprite.frame]!;
      const footY = def.anchor === 'wallFace' ? sprite.yTiles + 1 : sprite.yTiles;
      expect(Math.max(Math.abs(sprite.xTiles - zone.xTiles), Math.abs(footY - zone.yTiles))).toBeGreaterThan(zone.radiusTiles);
      if (def.anchor === 'ground' || def.anchor === 'shore') {
        const inRect = sprite.xTiles >= rect.xTiles && sprite.xTiles < rect.xTiles + rect.widthTiles && sprite.yTiles >= rect.yTiles && sprite.yTiles < rect.yTiles + rect.heightTiles;
        expect(inRect).toBe(false);
        expect(isCoveredByWallTop(input, sprite.xTiles, sprite.yTiles)).toBe(false);
      }
    }
    for (const decal of plan.decals) expect(isCoveredByWallTop(input, decal.xTiles, decal.yTiles)).toBe(false);
  });

  it('高/大精灵不放进 1–2 格宽的窄通道；垂藤只挂在有正面的墙上', () => {
    const corridor = ['#'.repeat(80), '#'.repeat(80), `##${'.'.repeat(76)}##`, `##${'.'.repeat(76)}##`, '#'.repeat(80), '#'.repeat(80)];
    const input = decorInput(corridor, { seed: 11 });
    const plan = planDecor(input);
    for (const sprite of plan.sprites) {
      const def = DECOR_SPRITES[sprite.frame]!;
      if (def.anchor === 'wallFace') {
        expect(hasWallFace(input, sprite.xTiles, sprite.yTiles)).toBe(true);
        continue;
      }
      expect(def.footprint).toBe('small');
    }
  });

  it('真实第一层地图（seed 8、1、2）：18 个装饰精灵都会用上，水格上只有靠岸浮萍、墙上没有点缀', () => {
    const used = new Set<number>();
    for (const seed of [8, 1, 2]) {
    const map = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
    const kinds = classifyKinds(map.level);
    const grid: CellGrid = { widthTiles: map.level.width_tiles, heightTiles: map.level.height_tiles, kindAt: kinds };
    const themeAt = (x: number, y: number) => getThemeAt(map.themes, x, y);
    const plan = planDecor({
      ...grid,
      themeAt,
      materials: assignGroundMaterials({ ...grid, themeAt, seed }),
      seed,
      protectedZones: [{ ...map.spawn, radiusTiles: 4 }],
      noSpriteRects: [],
      spawnLantern: map.spawn,
      sandbox: false,
    });
    for (const sprite of plan.sprites) used.add(sprite.frame);
    for (const sprite of plan.sprites) if (kinds(sprite.xTiles, sprite.yTiles) === 'water') expect(sprite.frame).toBe(13);
    const kindsOnDecals = new Set<CellKind>(plan.decals.map((decal) => kinds(decal.xTiles, decal.yTiles)));
    expect(kindsOnDecals.has('wall')).toBe(false);
    }
    expect([...used].sort((a, b) => a - b)).toEqual(Array.from({ length: 18 }, (_, index) => index));
  }, 30000);
});

describe('瓦片 v2：层级与开关', () => {
  it('Y 排序带在墙顶之下、空中投掷物之下；越南越靠前，越界钳到带内', () => {
    expect(ySortDepth(100)).toBeLessThan(ySortDepth(101));
    expect(ySortDepth(-50)).toBe(Y_SORT_BASE_DEPTH);
    expect(ySortDepth(1e9)).toBeCloseTo(Y_SORT_BASE_DEPTH + Y_SORT_SPAN, 9);
    expect(Y_SORT_BASE_DEPTH + Y_SORT_SPAN).toBeLessThan(WALL_TOP_V2_DEPTH);
    expect(WALL_TOP_V2_DEPTH).toBeLessThan(THROW_DEPTH);
  });

  it('?tiles=v1 回退 1.1 地形，其余（含空、大小写、其他值）都是 v2', () => {
    expect(tilesModeOf('?tiles=v1')).toBe('v1');
    expect(tilesModeOf('?seed=8&tiles=V1')).toBe('v1');
    expect(tilesModeOf('')).toBe('v2');
    expect(tilesModeOf('?tiles=v2')).toBe('v2');
    expect(tilesModeOf('?tiles=old')).toBe('v2');
  });
});
