/**
 * 1.2 水面 shader 的纯逻辑（用户 2026-11-26 22:51 认可的水面预览：整片水作为一个连续表面——圆角＋亮边、
 * 焦散、离岸越远越深、蓝绿色；点击涟漪、冻结/解冻；跟随世界时间：正常 / 35% 慢动作 / 暂停）。
 * 不依赖 Phaser：格子数据 → 水/深度编码、离岸距离、涟漪队列、冰层渐变、何时起涟漪都在这里算。
 * 约定（瓦片 v1/v2 README）：水由格子数据生成遮罩交给 shader；岸线软边盖在旁边的地面（湿泥）上；
 * 层级 地面 → 水面 → 点缀 → 墙脚阴影 → 墙正面 → 物件/角色 → 墙顶。
 */

export const WATER_CONFIG = {
  /** 浅水离岸多少格之后达到浅水最深色（深水格一律最深）。 */
  shoreDepthTiles: 5,
  /** 浅水能到的最大深度编码（0–1），深水格为 1。 */
  shallowMaxDepth: 0.72,
  /** 同时存在的涟漪上限（shader uniform 数组长度）。 */
  maxRipples: 8,
  /** 涟漪寿命（世界秒）与扩散速度（像素/秒）。 */
  rippleLifeSec: 1.3,
  rippleSpeedPx: 34,
  /** 玩家在水里移动时，同一个对象两次起涟漪的最短间隔（世界毫秒）。 */
  wakeIntervalMs: 420,
  /** 涟漪强度：道具落水 / 瓶子在水上碎 / 玩家走水。 */
  splashStrength: 1,
  shatterStrength: 0.8,
  wakeStrength: 0.45,
  /** 冻结与解冻的过渡时长（世界毫秒）。 */
  freezeMs: 450,
  thawMs: 700,
} as const;

/**
 * 1.2 第 6 步水面重做（用户 2026-11-27 21:47 / 22:10）：水位比周围地面低 1/3 格（16px 格约 5px）。
 * 朝南的岸（陆地在水的北边）露出岸的正面：约 5px 高的苔石/土崖面，崖下水里一道约 3px 的接触暗影；
 * 东西岸只有 2px 窄侧沿；北岸（陆地在水的南边）只有 1px 上沿亮边。水体几乎不透明、深暗靛蓝/深青，离岸越远越暗，
 * 看不到水底；表面只有很淡的细波纹高光与稀疏闪点。岸线＝数据图线性插值的 0.5 等值线（圆角、连续，不出现格线）。
 */
export const WATER_BANK = {
  maskThreshold: 0.5,
  faceHeightPx: 5,
  sideLipPx: 2,
  northLipPx: 1,
  contactShadowPx: 3,
} as const;

/** 水色（线性 RGB 0–1）：浅水环稍亮的深青、深处靛蓝；都很暗，光照层 MULTIPLY 后接近黑，只有玩家光里看得清。 */
export const WATER_LOOK = {
  shallow: [0.07, 0.19, 0.25],
  deep: [0.025, 0.06, 0.15],
  /** 贴岸内阴影宽度（以数据图插值计：0.5 岸线 → 该值处恢复正常）与暗度。 */
  innerShadowTo: 0.74,
  innerShadowStrength: 0.35,
} as const;

/**
 * 1.3 先行（用户 2026-11-28 09:47）：正式图有了深水，shader 按数据图深度通道区分深浅（视觉工程值，待确认）。
 * - 深水（深度编码 1）更暗、几乎无反光：abyss 从 abyssFrom 起平滑压向 abyss 色，波纹/闪点按 glintCut 削弱；
 *   深浅交界靠数据图线性插值自然渐变（1 格 = 16px 过渡），没有格线；
 * - 浅水环稍亮、靠岸处隐约见底：深度 < bottomDepth 处叠一层很淡的低频「水底」噪声。
 * 只有浅水的湖深度最多 shallowMaxDepth（0.72）< abyssFrom，外观与 1.2 打磨后相同。
 *
 * 2026-11-28（修色）：原 abyss/bottomDepth/glintCut 让深水内部（depth 恒为 1，不再连续衰减）几乎变成纯色块：
 * 提高 abyss 基础亮度（仍远暗于 shallow），新加 bottomFloor 让水底噪声在全深水处仍留一点残值（不是「看到水底」，
 * 只是表面质感波动），glintCut 下调让闪点/条纹不被削到几乎为 0。
 */
export const DEEP_LOOK = {
  /** 深水旁浅水的加深范围（格）与深浅交界的噪声抖动（深度单位）和噪声尺度（像素）。 */
  rampTiles: 3,
  edgeWobble: 0.08,
  edgeWobblePx: 23,
  abyssFrom: 0.78,
  /** 原 [0.012, 0.03, 0.085] 过暗、接近纯黑，玩家分不出「深水」和「未渲染黑块」：整体提亮约 2.3 倍，仍远暗于 shallow [0.07,0.19,0.25]。 */
  abyss: [0.028, 0.065, 0.14],
  /** 原 0.85 把深水的闪点/条纹几乎削到 0；下调后深水内部仍能偶尔漏出一点冷色闪光。 */
  glintCut: 0.6,
  /** 原 0.3，略往宽调，让「隐约见底」过渡带宽一点。 */
  bottomDepth: 0.4,
  /** 原 [0.05, 0.075, 0.045] 偏暖绿。改为青绿冷色，与 SEA_LOOK 风格一致。 */
  bottomTint: [0.05, 0.09, 0.08],
  /** 原 0.55，略提升让噪声更明显一点。 */
  bottomStrength: 0.7,
  bottomNoisePx: 7,
  /** 新加：即使 depth 恒为 1（全深水内部）仍保留的最小水底噪声系数，避免内部变成完全均色的块。 */
  bottomFloor: 0.16,
} as const;

/**
 * 地下海（用户 2026-11-28 09:51）：海一直铺到地图边。相机被限制在地图内，看不到地图外，所以「延伸出地图」靠
 * 深海越靠地图边越暗、在边上渐隐到接近全黑（edgeFadePx 内按 edgeFadeStrength 压暗），不露地图边界；
 * 靠地图边的深海偶尔有极淡的冷色闪光（glint*，克制，只在 glintRangePx 内出现）。视觉工程值，待确认。
 */
export const SEA_LOOK = {
  edgeFadePx: 160,
  edgeFadeStrength: 0.92,
  glintRangePx: 200,
  glintCellPx: 4,
  glintChance: 0.9978,
  glintRate: 0.35,
  glintColor: [0.10, 0.24, 0.32],
} as const;

/**
 * 1.2 打磨 a（用户 2026-11-27 22:57「冰面要像冰」，不再是一整块均匀浅蓝）：冰面仍是 B 通道线性插值的连续一片
 * （任何缩放都没有格线），全部在 shader 里按**世界坐标**程序生成，不逐格重复：
 * - 厚薄不均：厚度＝深度×depthWeight，两层低频噪声，深水上偏深青（thick）、浅水/贴岸偏白（thin）；
 * - 裂纹：两层 Voronoi 细线（主裂纹 crackCellPx、细裂纹 fineCrackCellPx），按低频噪声只显示一部分边，裂纹下方 1px 暗影；
 * - 贴岸一圈霜白边（岸线 0.5 → 0.5＋frostWidth，按像素哈希抖成颗粒边）；
 * - 斜向反光高光带（宽带＋细线，沿「/」方向，周期 highlightPeriodPx）与稀疏气泡点；
 * - 冻结/解冻从岸向内扩散：每像素的显现阈值＝离岸程度与噪声混合（spreadMin→spreadMax），冰层 level 超过阈值才显出冰，
 *   推进中的冰缘带一道霜白（frontFrostWidth）；冰层 level 本身仍按 WATER_CONFIG.freezeMs/thawMs 渐变。
 * 只改外观；冰面能不能走、何时融化仍是 surfaceGrid 的规则。Canvas 回退没有 shader，保持原样。全部是工程值（问题清单 §6「1.2」）。
 */
export const ICE_LOOK = {
  thin: [0.8, 0.91, 0.95],
  thick: [0.3, 0.57, 0.7],
  depthWeight: 0.7,
  /** 厚度噪声：[尺度 px, 幅度]。 */
  thicknessNoise: [
    [9, 0.45],
    [23, 0.4],
  ],
  frost: [0.9, 0.97, 1.0],
  frostWidth: 0.26,
  crackCellPx: 21,
  crackWidthPx: 0.5,
  crackCoverage: 0.5,
  fineCrackCellPx: 8,
  fineCrackWidthPx: 0.42,
  fineCrackCoverage: 0.24,
  crackColor: [0.9, 0.97, 1.0],
  crackShadow: 0.72,
  highlightPeriodPx: 52,
  highlightWidth: 0.09,
  highlightStrength: 0.12,
  highlightLineOffset: 0.16,
  highlightLineWidth: 0.025,
  highlightLineStrength: 0.16,
  bubbleCellPx: 5,
  bubbleChance: 0.035,
  spreadMin: 0.06,
  spreadMax: 0.86,
  spreadNoisePx: 5,
  spreadNoiseWeight: 0.4,
  spreadSoftness: 0.05,
  frontFrostWidth: 0.07,
} as const;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** 离岸程度 0（岸线）→1（数据图插值到 1，约半格以内）：shader 里用同一公式。 */
export function iceInterior(waterSample: number): number {
  return clamp01((waterSample - WATER_BANK.maskThreshold) / (1 - WATER_BANK.maskThreshold));
}

/** 冰的显现阈值：离岸越远、噪声越大越晚冻上（越早化开）。 */
export function iceRevealThreshold(interior: number, noise: number): number {
  const w = ICE_LOOK.spreadNoiseWeight;
  const t = clamp01(interior) * (1 - w) + clamp01(noise) * w;
  return ICE_LOOK.spreadMin + (ICE_LOOK.spreadMax - ICE_LOOK.spreadMin) * t;
}

/** 冰层 level（0–1）在显现阈值处的覆盖度（与 shader 的 smoothstep 相同）。 */
export function iceCoverage(level: number, threshold: number): number {
  const a = threshold - ICE_LOOK.spreadSoftness;
  const b = threshold + ICE_LOOK.spreadSoftness;
  const t = clamp01((level - a) / (b - a));
  return t * t * (3 - 2 * t);
}

export type BankPixel = 'face' | 'side' | 'northLip' | 'contactShadow' | 'water';

/**
 * 水里一个像素属于岸沿的哪一部分（shader 里同样的规则）：参数是该像素往上/左/右/下第一次碰到陆地的距离（像素，
 * 没碰到传 Infinity）。优先级：崖面 > 侧沿 > 北岸亮边 > 崖下接触暗影 > 普通水面。
 */
export function classifyBankPixel(landAbovePx: number, landLeftPx: number, landRightPx: number, landBelowPx: number): BankPixel {
  if (landAbovePx <= WATER_BANK.faceHeightPx) return 'face';
  if (Math.min(landLeftPx, landRightPx) <= WATER_BANK.sideLipPx) return 'side';
  if (landBelowPx <= WATER_BANK.northLipPx) return 'northLip';
  if (landAbovePx <= WATER_BANK.faceHeightPx + WATER_BANK.contactShadowPx) return 'contactShadow';
  return 'water';
}

export function isWaterTerrain(terrainId: string | null): boolean {
  return terrainId !== null && terrainId.includes('water');
}

export function isDeepWaterTerrain(terrainId: string | null): boolean {
  return terrainId !== null && terrainId.includes('water') && !terrainId.includes('shallow');
}

export interface WaterData {
  readonly widthTiles: number;
  readonly heightTiles: number;
  /** 1 = 水格。 */
  readonly water: Uint8Array;
  /** 深度编码 0–255（0 = 岸边，255 = 深水）。 */
  readonly depth: Uint8Array;
  /** 离最近非水格的距离（格，4 邻域）；非水格为 0。 */
  readonly shoreDistance: Uint16Array;
  readonly waterCount: number;
}

/** 由格子生成水面数据：多源 BFS 求离岸距离，深水格深度 1，浅水按离岸距离线性加深到 shallowMaxDepth。 */
export function buildWaterData(
  widthTiles: number,
  heightTiles: number,
  terrainAt: (xTiles: number, yTiles: number) => string | null,
): WaterData {
  const w = Math.max(0, Math.floor(widthTiles));
  const h = Math.max(0, Math.floor(heightTiles));
  const size = w * h;
  const water = new Uint8Array(size);
  const deep = new Uint8Array(size);
  const distance = new Uint16Array(size);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  let waterCount = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const index = y * w + x;
      const id = terrainAt(x, y);
      if (isWaterTerrain(id)) {
        water[index] = 1;
        deep[index] = isDeepWaterTerrain(id) ? 1 : 0;
        distance[index] = 0xffff;
        waterCount += 1;
      } else {
        queue[tail] = index;
        tail += 1;
      }
    }
  }
  // 地图边界外按「岸」处理：贴边的水格距离 1。
  for (let index = 0; index < size; index += 1) {
    if (water[index] !== 1) continue;
    const x = index % w;
    const y = Math.floor(index / w);
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
      distance[index] = 1;
      queue[tail] = index;
      tail += 1;
    }
  }
  while (head < tail) {
    const index = queue[head]!;
    head += 1;
    const x = index % w;
    const y = Math.floor(index / w);
    const base = water[index] === 1 ? distance[index]! : 0;
    const neighbours = [
      x > 0 ? index - 1 : -1,
      x < w - 1 ? index + 1 : -1,
      y > 0 ? index - w : -1,
      y < h - 1 ? index + w : -1,
    ];
    for (const next of neighbours) {
      if (next < 0 || water[next] !== 1) continue;
      const candidate = base + 1;
      if (candidate < distance[next]!) {
        distance[next] = candidate;
        queue[tail] = next;
        tail += 1;
      }
    }
  }
  const depth = new Uint8Array(size);
  for (let index = 0; index < size; index += 1) {
    if (water[index] !== 1) continue;
    if (deep[index] === 1) {
      depth[index] = 255;
      continue;
    }
    const d = distance[index] === 0xffff ? WATER_CONFIG.shoreDepthTiles : distance[index]!;
    const t = Math.min(1, Math.max(0, (d - 1) / Math.max(1, WATER_CONFIG.shoreDepthTiles - 1)));
    depth[index] = Math.round(t * WATER_CONFIG.shallowMaxDepth * 255);
  }
  // 1.3 先行（11-28 09:47）：深水旁边的浅水按离深水的距离加深（不超过浅水最深值），深浅交界多 2–3 格渐变，不是一道硬边。
  const toDeep = new Uint16Array(size).fill(0xffff);
  const deepQueue = new Int32Array(size);
  let dHead = 0;
  let dTail = 0;
  for (let index = 0; index < size; index += 1) {
    if (deep[index] !== 1) continue;
    toDeep[index] = 0;
    deepQueue[dTail] = index;
    dTail += 1;
  }
  while (dHead < dTail) {
    const index = deepQueue[dHead]!;
    dHead += 1;
    const base = toDeep[index]!;
    if (base >= DEEP_LOOK.rampTiles) continue;
    const x = index % w;
    const neighbours = [x > 0 ? index - 1 : -1, x < w - 1 ? index + 1 : -1, index - w, index + w];
    for (const next of neighbours) {
      if (next < 0 || next >= size || water[next] !== 1 || toDeep[next]! <= base + 1) continue;
      toDeep[next] = base + 1;
      deepQueue[dTail] = next;
      dTail += 1;
    }
  }
  for (let index = 0; index < size; index += 1) {
    const d = toDeep[index]!;
    if (deep[index] === 1 || d === 0xffff || d > DEEP_LOOK.rampTiles) continue;
    const ramp = WATER_CONFIG.shallowMaxDepth * (1 - ((d - 1) / Math.max(1, DEEP_LOOK.rampTiles)) * 0.5);
    depth[index] = Math.max(depth[index]!, Math.round(ramp * 255));
  }
  return { widthTiles: w, heightTiles: h, water, depth, shoreDistance: distance, waterCount };
}

export interface Ripple {
  readonly x: number;
  readonly y: number;
  readonly startMs: number;
  readonly strength: number;
}

/** 涟漪队列：满了挤掉最老的；按世界时间老化，暂停时不动。 */
export class RippleQueue {
  private readonly items: Ripple[] = [];
  private readonly capacity: number;

  constructor(capacity: number = WATER_CONFIG.maxRipples) {
    this.capacity = Math.max(1, Math.floor(capacity));
  }

  get size(): number {
    return this.items.length;
  }

  add(ripple: Ripple): void {
    this.items.push(ripple);
    while (this.items.length > this.capacity) this.items.shift();
  }

  prune(nowMs: number, lifeSec: number = WATER_CONFIG.rippleLifeSec): void {
    for (let index = this.items.length - 1; index >= 0; index -= 1) {
      const item = this.items[index]!;
      const age = (nowMs - item.startMs) / 1000;
      if (age > lifeSec || age < -0.001) this.items.splice(index, 1);
    }
  }

  /** shader 用的 vec4 数组：x, y, 年龄（秒）, 强度；空位强度为 0。 */
  toUniform(nowMs: number, out: Float32Array = new Float32Array(this.capacity * 4)): Float32Array {
    out.fill(0);
    this.items.forEach((item, index) => {
      out[index * 4] = item.x;
      out[index * 4 + 1] = item.y;
      out[index * 4 + 2] = Math.max(0, (nowMs - item.startMs) / 1000);
      out[index * 4 + 3] = item.strength;
    });
    return out;
  }
}

export interface WaterMover {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly airborne: boolean;
  readonly moving: boolean;
}

interface MoverMemory {
  tile: number;
  airborne: boolean;
  onWater: boolean;
  lastWakeMs: number;
  x: number;
  y: number;
}

/**
 * 什么时候起涟漪：落水（空中→地面且脚下是水）、在水里移动（进入新格或每 wakeIntervalMs 一次）、
 * 在水面上空消失（瓶子碎在水上）。只看位置与状态，不改任何规则。
 */
export class WaterWakeTracker {
  private readonly memory = new Map<string, MoverMemory>();

  update(movers: readonly WaterMover[], nowMs: number, isWaterAt: (x: number, y: number) => boolean, tileOf: (x: number, y: number) => number): Ripple[] {
    const ripples: Ripple[] = [];
    const seen = new Set<string>();
    for (const mover of movers) {
      seen.add(mover.id);
      const onWater = isWaterAt(mover.x, mover.y);
      const tile = tileOf(mover.x, mover.y);
      const previous = this.memory.get(mover.id);
      if (previous) {
        if (previous.airborne && !mover.airborne && onWater) {
          ripples.push({ x: mover.x, y: mover.y, startMs: nowMs, strength: WATER_CONFIG.splashStrength });
          previous.lastWakeMs = nowMs;
        } else if (!mover.airborne && onWater && mover.moving) {
          const enteredTile = tile !== previous.tile || !previous.onWater;
          if (enteredTile || nowMs - previous.lastWakeMs >= WATER_CONFIG.wakeIntervalMs) {
            if (nowMs - previous.lastWakeMs >= WATER_CONFIG.wakeIntervalMs * 0.5) {
              ripples.push({ x: mover.x, y: mover.y, startMs: nowMs, strength: WATER_CONFIG.wakeStrength });
              previous.lastWakeMs = nowMs;
            }
          }
        }
        previous.tile = tile;
        previous.airborne = mover.airborne;
        previous.onWater = onWater;
        previous.x = mover.x;
        previous.y = mover.y;
      } else {
        this.memory.set(mover.id, { tile, airborne: mover.airborne, onWater, lastWakeMs: -Infinity, x: mover.x, y: mover.y });
      }
    }
    for (const [id, previous] of this.memory) {
      if (seen.has(id)) continue;
      if (previous.airborne && previous.onWater) {
        ripples.push({ x: previous.x, y: previous.y, startMs: nowMs, strength: WATER_CONFIG.shatterStrength });
      }
      this.memory.delete(id);
    }
    return ripples;
  }

  reset(): void {
    this.memory.clear();
  }
}

/** 冰层渐变：level 向 target（0/1）按冻结/解冻时长推进；返回本帧变化了的格子下标。 */
export function stepIceLevels(levels: Float32Array, targets: Uint8Array, deltaMs: number): number[] {
  const changed: number[] = [];
  if (!(deltaMs > 0)) return changed;
  const freezeStep = deltaMs / WATER_CONFIG.freezeMs;
  const thawStep = deltaMs / WATER_CONFIG.thawMs;
  for (let index = 0; index < levels.length; index += 1) {
    const level = levels[index]!;
    const target = targets[index] === 1 ? 1 : 0;
    if (level === target) continue;
    const next = target > level ? Math.min(1, level + freezeStep) : Math.max(0, level - thawStep);
    levels[index] = next;
    changed.push(index);
  }
  return changed;
}

export type WaterDebugView = 'none' | 'depth' | 'mask';

/** 调试视图只在显式 `?debug=1` 时允许：`&water=depth`（深度＋格线）或 `&water=mask`（边缘遮罩）。 */
export function waterDebugViewOf(search: string): WaterDebugView {
  const params = new URLSearchParams(search);
  if (params.get('debug') !== '1') return 'none';
  const view = params.get('water');
  return view === 'depth' || view === 'mask' ? view : 'none';
}
