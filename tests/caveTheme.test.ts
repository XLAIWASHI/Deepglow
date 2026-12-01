import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../src/game/scaling';
import {
  CAVE_COLORS,
  caveRandom,
  caveTextStyle,
  HOTBAR,
  HUD_LAYOUT,
  hotbarGeometry,
  mossTufts,
  objectiveDisplayText,
  rectInside,
  rectsOverlap,
  rockNoise,
  rockOutline,
  seedFromSize,
  UI_FONT_FAMILY,
} from '../src/game/ui/caveTheme';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCREEN = { x: 0, y: 0, width: LOGICAL_WIDTH, height: LOGICAL_HEIGHT };

describe('1.2 D 轻量：HUD 布局', () => {
  it('快捷栏 6 格＋武器格贴底居中，格子互不重叠，全部在岩架内', () => {
    const geometry = hotbarGeometry(6);
    expect(geometry.slots).toHaveLength(6);
    expect(geometry.top + HOTBAR.slotSize + HOTBAR.bottomMargin).toBe(LOGICAL_HEIGHT);
    for (let index = 1; index < geometry.slots.length; index += 1) {
      expect(rectsOverlap(geometry.slots[index - 1]!, geometry.slots[index]!)).toBe(false);
      expect(geometry.slots[index]!.x - geometry.slots[index - 1]!.x).toBe(HOTBAR.slotSize + HOTBAR.slotGap);
    }
    const last = geometry.slots[5]!;
    expect(geometry.weapon.x).toBe(last.x + last.width + HOTBAR.weaponGap);
    for (const rect of [...geometry.slots, geometry.weapon]) expect(rectInside(rect, geometry.shelf)).toBe(true);
    expect(rectInside(geometry.shelf, SCREEN)).toBe(true);
    const center = geometry.shelf.x + geometry.shelf.width / 2;
    expect(Math.abs(center - LOGICAL_WIDTH / 2)).toBeLessThanOrEqual(1);
  });

  it('小地图、状态板（含加高）、Boss 条、点数板（含加高）、长按 R、提示行、快捷栏都在画面内且互不重叠', () => {
    const shelf = hotbarGeometry(6).shelf;
    const blocks = {
      minimap: HUD_LAYOUT.minimap,
      status: { ...HUD_LAYOUT.status, height: HUD_LAYOUT.statusTallHeight },
      boss: HUD_LAYOUT.boss,
      points: { ...HUD_LAYOUT.points, height: HUD_LAYOUT.pointsTallHeight },
      restart: HUD_LAYOUT.restart,
      hint: HUD_LAYOUT.hint,
      shelf,
    };
    const entries = Object.entries(blocks);
    for (const [name, rect] of entries) expect(rectInside(rect, SCREEN), name).toBe(true);
    for (let a = 0; a < entries.length; a += 1) {
      for (let b = a + 1; b < entries.length; b += 1) {
        const [nameA, rectA] = entries[a]!;
        const [nameB, rectB] = entries[b]!;
        expect(rectsOverlap(rectA, rectB), `${nameA} 与 ${nameB} 重叠`).toBe(false);
      }
    }
  });

  it('目标文字去掉「目标：」前缀，其余原样', () => {
    expect(objectiveDisplayText('目标：探索洞穴，找到并击败巨大骷髅')).toBe('探索洞穴，找到并击败巨大骷髅');
    expect(objectiveDisplayText('目标: Boss 已击败')).toBe('Boss 已击败');
    expect(objectiveDisplayText('教学 1/9：移动')).toBe('教学 1/9：移动');
    expect(objectiveDisplayText(null)).toBe('');
  });
});

describe('1.2 D 轻量：字体与配色', () => {
  it('平滑中文字体栈（用户 19:37：平滑字体，不用点阵），不再用 monospace', () => {
    expect(UI_FONT_FAMILY).toContain('Microsoft YaHei');
    expect(UI_FONT_FAMILY).toContain('PingFang SC');
    expect(UI_FONT_FAMILY).toContain('Noto Sans SC');
    expect(UI_FONT_FAMILY.trim().endsWith('sans-serif')).toBe(true);
    expect(caveTextStyle('body').fontFamily).toBe(UI_FONT_FAMILY);
    expect(caveTextStyle('title').fontStyle).toBe('bold');
    expect(caveTextStyle('body').fontStyle).toBeUndefined();
    for (const file of ['src/scenes/UIScene.ts', 'src/scenes/TitleScene.ts']) {
      expect(readFileSync(join(ROOT, file), 'utf-8')).not.toContain("'monospace'");
    }
  });

  it('玩家血条是红色（用户 19:37），不是 D 的青绿晶管', () => {
    const r = (CAVE_COLORS.hpFill >> 16) & 0xff;
    const g = (CAVE_COLORS.hpFill >> 8) & 0xff;
    const b = CAVE_COLORS.hpFill & 0xff;
    expect(r).toBeGreaterThan(180);
    expect(r).toBeGreaterThan(g * 2);
    expect(r).toBeGreaterThan(b * 2);
  });
});

describe('1.2 D 轻量：岩板程序生成', () => {
  it('确定性随机：同种子同序列、落在 [0,1)', () => {
    const a = caveRandom(42);
    const b = caveRandom(42);
    for (let index = 0; index < 50; index += 1) {
      const value = a();
      expect(value).toBe(b());
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    expect(seedFromSize(260, 38)).toBe(seedFromSize(260, 38));
    expect(seedFromSize(260, 38)).not.toBe(seedFromSize(38, 260));
  });

  it('轮廓点都在面板范围内、四角切掉、同尺寸同种子完全一致', () => {
    for (const [w, h] of [[226, 66], [720, 452], [40, 40], [260, 38]] as const) {
      const outline = rockOutline(w, h, seedFromSize(w, h));
      expect(outline.length).toBeGreaterThanOrEqual(8);
      for (const point of outline) {
        expect(point.x).toBeGreaterThanOrEqual(0);
        expect(point.x).toBeLessThanOrEqual(w);
        expect(point.y).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeLessThanOrEqual(h);
      }
      for (const corner of [[0, 0], [w, 0], [w, h], [0, h]]) {
        expect(outline.some((point) => point.x === corner[0] && point.y === corner[1])).toBe(false);
      }
      expect(rockOutline(w, h, seedFromSize(w, h))).toEqual(outline);
    }
  });

  it('杂点在内缩区内，数量按面积；苔藓簇在两端留边内且间距 ≥ 6', () => {
    const dots = rockNoise(226, 66, 7);
    expect(dots.length).toBe(Math.floor((226 - 6) * (66 - 6) / 26));
    for (const dot of dots) {
      expect(dot.x).toBeGreaterThanOrEqual(3);
      expect(dot.x).toBeLessThan(223);
      expect(dot.y).toBeGreaterThanOrEqual(3);
      expect(dot.y).toBeLessThan(63);
    }
    const tufts = mossTufts(350, 11);
    expect(tufts.length).toBeGreaterThan(10);
    for (let index = 0; index < tufts.length; index += 1) {
      const tuft = tufts[index]!;
      expect(tuft.x).toBeGreaterThanOrEqual(6);
      expect(tuft.x).toBeLessThan(344);
      expect(tuft.height).toBeGreaterThanOrEqual(1);
      expect(tuft.height).toBeLessThanOrEqual(3);
      if (index > 0) expect(tuft.x - tufts[index - 1]!.x).toBeGreaterThanOrEqual(6);
    }
  });
});
