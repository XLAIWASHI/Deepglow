/**
 * 1.2 UI「D 轻量版」（用户 2026-11-27 19:37 拍板）：B 清爽极简的布局与信息密度 ＋ D 荧光洞穴外观。
 * 本文件只放纯数据与纯函数（配色、字体、HUD 布局矩形、岩板轮廓/杂点的确定性生成），不依赖 Phaser，可在 node 测试。
 * 配色取自 temp/画面讨论/UI样图_v1/README.md 的 D 套；具体取舍登记在问题清单 §6「1.2 画面/UI」。
 */
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../scaling';

/** D 套配色（数字形式给 Graphics，字符串形式给 Text）。 */
export const CAVE_COLORS = {
  rockDeep: 0x0a1215,
  rock: 0x142127,
  rockMid: 0x1d2e35,
  rockLight: 0x2e434b,
  rockHighlight: 0x557a80,
  rockShadow: 0x05090b,
  glow: 0x4ff2c8,
  glowCore: 0xb8fff0,
  crystal: 0x7fe3ff,
  crystalDark: 0x2a7fa8,
  crystalHighlight: 0xe2fbff,
  moss: 0x2f8a55,
  mossLight: 0x7fdc76,
  danger: 0xff5f72,
  dangerLight: 0xffb0b9,
  dangerDark: 0x8a2533,
  gold: 0xffe08a,
  /** 玩家血条：用户 19:37 定为红色（蓝绿世界里最醒目），不用 D 的青绿晶管。 */
  hpFill: 0xe5484d,
  hpFillLight: 0xff8a8a,
  hpBack: 0x2a0d12,
  bossFill: 0xff5f72,
  overlay: 0x02070a,
} as const;

export const CAVE_TEXT = {
  primary: '#dcfff6',
  secondary: '#7fb5ab',
  muted: '#4f7a73',
  glow: '#4ff2c8',
  glowCore: '#b8fff0',
  gold: '#ffe08a',
  danger: '#ff5f72',
  dangerLight: '#ffb0b9',
  success: '#7fdc76',
  outline: '#03080a',
} as const;

/**
 * 中文平滑字体（用户 19:37：平滑字体，不用点阵）。项目不打包字体文件：先用系统字体栈，
 * Windows 微软雅黑 / macOS 苹方 / 装了思源黑体的 Noto Sans SC，最后回退 sans-serif。
 * 以后若用户同意下载 Noto Sans SC 子集（SIL OFL 1.1），只改这一处。
 */
export const UI_FONT_FAMILY = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Source Han Sans SC", sans-serif';

export type CaveTextKind =
  | 'title'
  | 'heading'
  | 'body'
  | 'bodyStrong'
  | 'small'
  | 'tiny'
  | 'number';

const TEXT_SIZES: Record<CaveTextKind, number> = {
  title: 30,
  heading: 16,
  body: 13,
  bodyStrong: 13,
  small: 12,
  tiny: 11,
  number: 12,
};

/** Phaser TextStyle 的子集（避免本文件依赖 Phaser 类型）。 */
export interface CaveTextStyle {
  fontFamily: string;
  fontSize: string;
  color: string;
  fontStyle?: string;
  stroke?: string;
  strokeThickness?: number;
}

/** 统一的文字样式：正文不发光；粗体只给标题、小标题、强调正文。 */
export function caveTextStyle(kind: CaveTextKind, color: string = CAVE_TEXT.primary): CaveTextStyle {
  const style: CaveTextStyle = {
    fontFamily: UI_FONT_FAMILY,
    fontSize: `${TEXT_SIZES[kind]}px`,
    color,
  };
  if (kind === 'title' || kind === 'heading' || kind === 'bodyStrong') style.fontStyle = 'bold';
  // 平滑字在 1 倍画布上很细：标题与 HUD 数字加深色描边，压在亮地面上也读得清。
  if (kind === 'title') {
    style.stroke = CAVE_TEXT.outline;
    style.strokeThickness = 4;
  } else if (kind === 'number' || kind === 'heading') {
    style.stroke = CAVE_TEXT.outline;
    style.strokeThickness = 2;
  }
  return style;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

export function rectInside(inner: Rect, outer: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/** 快捷栏几何：6 格＋武器格（B 布局：贴底居中、图标优先）。 */
export const HOTBAR = {
  slotSize: 40,
  slotGap: 6,
  weaponGap: 12,
  weaponWidth: 48,
  bottomMargin: 16,
  shelfPadX: 10,
  shelfPadY: 8,
} as const;

export interface HotbarGeometry {
  readonly slots: readonly Rect[];
  readonly weapon: Rect;
  readonly shelf: Rect;
  readonly top: number;
}

export function hotbarGeometry(slotCount: number, width = LOGICAL_WIDTH, height = LOGICAL_HEIGHT): HotbarGeometry {
  const count = Math.max(0, Math.floor(slotCount));
  const slotsWidth = count * HOTBAR.slotSize + Math.max(0, count - 1) * HOTBAR.slotGap;
  const total = slotsWidth + HOTBAR.weaponGap + HOTBAR.weaponWidth;
  const left = Math.round((width - total) / 2);
  const top = height - HOTBAR.bottomMargin - HOTBAR.slotSize;
  const slots: Rect[] = [];
  for (let index = 0; index < count; index += 1) {
    slots.push({ x: left + index * (HOTBAR.slotSize + HOTBAR.slotGap), y: top, width: HOTBAR.slotSize, height: HOTBAR.slotSize });
  }
  const weapon = { x: left + slotsWidth + HOTBAR.weaponGap, y: top, width: HOTBAR.weaponWidth, height: HOTBAR.slotSize };
  const shelf = {
    x: left - HOTBAR.shelfPadX,
    y: top - HOTBAR.shelfPadY,
    width: total + HOTBAR.shelfPadX * 2,
    height: HOTBAR.slotSize + HOTBAR.shelfPadY * 2,
  };
  return { slots, weapon, shelf, top };
}

/**
 * HUD 固定区块（960×540 逻辑像素）。小地图圆在左上，状态板（生命/区域/目标）在它右侧，
 * Boss 条居中靠上，点数板在右上，快捷栏贴底居中。测试保证互不重叠且都在画面内。
 */
export const HUD_LAYOUT = {
  minimap: { x: 8, y: 8, width: 104, height: 104 },
  status: { x: 118, y: 10, width: 226, height: 66 },
  /** 目标文字换行后状态板加高到该高度。 */
  statusTallHeight: 82,
  boss: { x: 350, y: 12, width: 260, height: 36 },
  points: { x: 812, y: 10, width: 140, height: 46 },
  pointsTallHeight: 62,
  restart: { x: 350, y: 62, width: 260, height: 26 },
  hint: { x: 10, y: 520, width: 280, height: 14 },
} as const;

export const STATUS_TEXT_WRAP = HUD_LAYOUT.status.width - 24;

/** 目标文字只显示正文，「目标：」前缀由状态板本身表达（registry 里的原文不变）。 */
export function objectiveDisplayText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/^目标[:：]\s*/, '').trim();
}

/** 32 位确定性随机（mulberry32）：同样的尺寸与种子永远画出同一块岩板。 */
export function caveRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFromSize(width: number, height: number, salt = 0): number {
  return (Math.imul(Math.round(width), 73856093) ^ Math.imul(Math.round(height), 19349663) ^ Math.imul(salt, 83492791)) >>> 0;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * 岩板轮廓：四角切角，边上每隔 9–15px 有 0–2px 向内的起伏（D 套「切角＋随机起伏」）。
 * 只向内起伏，所以所有点都在 [0,w]×[0,h] 内，贴图尺寸＝面板尺寸。点按顺时针给出。
 */
export function rockOutline(width: number, height: number, seed: number, chamfer = 4, roughness = 2): Point[] {
  const w = Math.max(2, Math.round(width));
  const h = Math.max(2, Math.round(height));
  const c = Math.max(0, Math.min(chamfer, Math.floor(Math.min(w, h) / 3)));
  const rough = Math.max(0, Math.min(roughness, Math.floor(Math.min(w, h) / 6)));
  const random = caveRandom(seed);
  const points: Point[] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number): void => {
    const length = Math.hypot(x1 - x0, y1 - y0);
    points.push({ x: x0, y: y0 });
    let t = 9 + random() * 6;
    while (t < length - 6) {
      const inset = Math.round(random() * rough);
      const fx = x0 + ((x1 - x0) * t) / length;
      const fy = y0 + ((y1 - y0) * t) / length;
      points.push({ x: Math.round(fx + nx * inset), y: Math.round(fy + ny * inset) });
      t += 9 + random() * 6;
    }
    points.push({ x: x1, y: y1 });
  };
  edge(c, 0, w - c, 0, 0, 1);
  edge(w, c, w, h - c, -1, 0);
  edge(w - c, h, c, h, 0, -1);
  edge(0, h - c, 0, c, 1, 0);
  // 各边起点/终点就是切角的两端，相邻两边之间的连线即切角斜边。
  return points.map((point) => ({
    x: Math.max(0, Math.min(w, point.x)),
    y: Math.max(0, Math.min(h, point.y)),
  }));
}

export interface NoiseDot {
  readonly x: number;
  readonly y: number;
  /** 0 = 暗点，1 = 亮点，2 = 裂纹起点（向右下 2–3px）。 */
  readonly kind: 0 | 1 | 2;
}

/** 岩面两层像素杂点＋少量裂纹；密度按面积，避免大面板画几千个点（贴图只生成一次）。 */
export function rockNoise(width: number, height: number, seed: number, inset = 3, density = 1 / 26): NoiseDot[] {
  const random = caveRandom(seed ^ 0x9e3779b9);
  const innerW = Math.max(0, width - inset * 2);
  const innerH = Math.max(0, height - inset * 2);
  const count = Math.floor(innerW * innerH * density);
  const dots: NoiseDot[] = [];
  for (let index = 0; index < count; index += 1) {
    const roll = random();
    const kind: 0 | 1 | 2 = roll < 0.6 ? 0 : roll < 0.985 ? 1 : 2;
    dots.push({ x: inset + Math.floor(random() * innerW), y: inset + Math.floor(random() * innerH), kind });
  }
  return dots;
}

export interface MossTuft {
  readonly x: number;
  readonly height: number;
  readonly light: boolean;
  /** 偶尔长一颗发光小蘑菇。 */
  readonly mushroom: boolean;
}

/** 上沿荧光苔：每 6–14px 一簇，高 1–3px；两端留出切角。 */
export function mossTufts(width: number, seed: number, margin = 6): MossTuft[] {
  const random = caveRandom(seed ^ 0x51ed27);
  const tufts: MossTuft[] = [];
  let x = margin + Math.floor(random() * 6);
  while (x < width - margin) {
    tufts.push({
      x,
      height: 1 + Math.floor(random() * 3),
      light: random() < 0.35,
      mushroom: random() < 0.06,
    });
    x += 6 + Math.floor(random() * 9);
  }
  return tufts;
}
