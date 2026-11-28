/**
 * 1.2 水面 shader（WebGL；第 6 步按用户 21:47/22:10 重做：不透明深暗水、低于地面 1/3 格的岸沿、无格线）。整片水作为一个连续表面：格子数据编码进一张「1 格 1 像素」的数据贴图
 * （R＝水、G＝深度、B＝冰），线性采样后在 shader 里取阈值，得到圆角岸线、软边与亮边；焦散、离岸加深、
 * 涟漪、冻结/解冻都在 shader 里画。时间用世界时间（暂停不动、慢动作 35%）。
 * Canvas 回退不创建本对象，保留原来的静态水瓦片。纯逻辑在 src/game/water/waterSurface.ts。
 */
import Phaser from 'phaser';
import { WATER_SURFACE_DEPTH } from '../game/depths';
import { TILE_SIZE } from '../game/scaling';
import {
  buildWaterData,
  DEEP_LOOK,
  ICE_LOOK,
  SEA_LOOK,
  RippleQueue,
  WATER_BANK,
  WATER_LOOK,
  stepIceLevels,
  WATER_CONFIG,
  WaterWakeTracker,
  type WaterData,
  type WaterDebugView,
  type WaterMover,
} from '../game/water/waterSurface';

const PIPELINE_KEY = 'WaterSurfacePostFX';

/** GLSL 字面量（统一保留小数点，避免整数字面量）。 */
const f = (value: number): string => value.toFixed(4);
const v3 = (values: readonly number[]): string => values.map((value) => value.toFixed(4)).join(', ');

const FRAGMENT = `
#define SHADER_NAME WATER_SURFACE_FS
precision highp float;
uniform sampler2D uMainSampler;
uniform float uTime;
uniform vec4 uView;
uniform vec2 uWorld;
uniform float uTile;
uniform float uDebug;
uniform float uRippleSpeed;
uniform float uRippleLife;
uniform vec4 uRipples[${WATER_CONFIG.maxRipples}];
varying vec2 outTexCoord;

const float THRESH = ${WATER_BANK.maskThreshold.toFixed(3)};
const float FACE_H = ${WATER_BANK.faceHeightPx.toFixed(1)};
const float SIDE_W = ${WATER_BANK.sideLipPx.toFixed(1)};
const float SHADOW_H = ${WATER_BANK.contactShadowPx.toFixed(1)};

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// 世界像素 → 屏幕 UV（PostFX 的 uMainSampler 是本帧画好的数据图，1 格 1 像素、按 16 倍线性放大铺在世界里）。
vec4 sampleAt(vec2 w) {
  vec2 uv = vec2((w.x - uView.x) / uView.z, 1.0 - (w.y - uView.y) / uView.w);
  return texture2D(uMainSampler, clamp(uv, vec2(0.0005), vec2(0.9995)));
}
bool landAt(vec2 w) {
  vec4 s = sampleAt(w);
  return s.a < 0.5 || s.r < THRESH;
}
// 冰面裂纹：世界坐标 Voronoi，返回到最近两点等分线的近似距离（像素）。
float crackEdgePx(vec2 w, float cell) {
  vec2 p = w / cell;
  vec2 i = floor(p);
  vec2 fr = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = vec2(hash(i + g), hash(i + g + 19.19));
      vec2 r = g + o - fr;
      float dd = dot(r, r);
      if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) { d2 = dd; }
    }
  }
  return (sqrt(d2) - sqrt(d1)) * 0.5 * cell;
}
float crackAt(vec2 w) {
  float primary = step(crackEdgePx(w, ${f(ICE_LOOK.crackCellPx)}), ${f(ICE_LOOK.crackWidthPx)}) * step(noise(w / ${f(ICE_LOOK.crackCellPx * 1.7)} + 7.1), ${f(ICE_LOOK.crackCoverage)});
  float fine = step(crackEdgePx(w + 31.7, ${f(ICE_LOOK.fineCrackCellPx)}), ${f(ICE_LOOK.fineCrackWidthPx)}) * step(noise(w / ${f(ICE_LOOK.fineCrackCellPx * 2.3)} + 2.9), ${f(ICE_LOOK.fineCrackCoverage)});
  return max(primary, fine * 0.7);
}

void main() {
  vec2 uv = outTexCoord;
  vec2 world = vec2(uView.x + uv.x * uView.z, uView.y + (1.0 - uv.y) * uView.w);
  // 以 1 个世界像素为单位，保持像素画颗粒；岸线是线性插值的 0.5 等值线：连续、圆角，任何缩放下都没有格线。
  world = floor(world) + 0.5;
  vec4 d = sampleAt(world);
  if (d.a < 0.5 || d.r < THRESH) discard;
  float water = d.r;
  float depth = d.g;
  float ice = d.b;
  // 冰层显现：从岸向内扩散（离岸程度与噪声混合成每像素阈值），见 waterSurface.ts iceRevealThreshold/iceCoverage。
  float interior = clamp((water - THRESH) / (1.0 - THRESH), 0.0, 1.0);
  float iceThr = ${f(ICE_LOOK.spreadMin)} + ${f(ICE_LOOK.spreadMax - ICE_LOOK.spreadMin)} * mix(interior, noise(world / ${f(ICE_LOOK.spreadNoisePx)} + 3.3), ${f(ICE_LOOK.spreadNoiseWeight)});
  float cover = ice > 0.001 ? smoothstep(iceThr - ${f(ICE_LOOK.spreadSoftness)}, iceThr + ${f(ICE_LOOK.spreadSoftness)}, ice) : 0.0;

  // 往上/左/右/下第一次碰到陆地的像素距离（只查到岸沿需要的高度）。
  float up = 99.0;
  for (int k = 1; k <= ${WATER_BANK.faceHeightPx + WATER_BANK.contactShadowPx}; k++) {
    if (up > 90.0 && landAt(world - vec2(0.0, float(k)))) up = float(k);
  }
  float side = 99.0;
  for (int k = 1; k <= ${WATER_BANK.sideLipPx}; k++) {
    if (side > 90.0 && (landAt(world - vec2(float(k), 0.0)) || landAt(world + vec2(float(k), 0.0)))) side = float(k);
  }
  bool northLip = landAt(world + vec2(0.0, 1.0));

  float ring = 0.0;
  for (int k = 0; k < ${WATER_CONFIG.maxRipples}; k++) {
    vec4 r = uRipples[k];
    if (r.w <= 0.0) continue;
    float dist = length(world - r.xy);
    float radius = r.z * uRippleSpeed;
    float fade = clamp(1.0 - r.z / uRippleLife, 0.0, 1.0);
    float band = exp(-pow((dist - radius) / 2.0, 2.0));
    ring += band * r.w * fade * fade;
  }

  // 水体：深暗、几乎不透明，离岸越远越暗；贴岸一圈内阴影；表面只有很淡的细波纹高光与稀疏闪点，不画水底。
  vec3 shallowCol = vec3(${WATER_LOOK.shallow.join(', ')});
  vec3 deepCol = vec3(${WATER_LOOK.deep.join(', ')});
  vec3 col = mix(shallowCol, deepCol, depth);
  // 1.3 先行：深水更暗、几乎无反光；靠岸浅处隐约见底（DEEP_LOOK）。
  float wob = (noise(world / ${f(DEEP_LOOK.edgeWobblePx)} + 17.0) - 0.5) * 2.0 * ${f(DEEP_LOOK.edgeWobble)};
  float abyss = smoothstep(${f(DEEP_LOOK.abyssFrom)} + wob, 1.0 + wob * 0.5, depth);
  col = mix(col, vec3(${v3(DEEP_LOOK.abyss)}), abyss);
  // 修色：max 加个地板值，让深水内部（depth 恒为 1）仍保留一点水底噪声的微弱波动感，不至于变成完全均色的块。
  float bottomFade = max(${f(DEEP_LOOK.bottomFloor)}, 1.0 - smoothstep(0.0, ${f(DEEP_LOOK.bottomDepth)}, depth));
  float bottom = bottomFade * (noise(world / ${f(DEEP_LOOK.bottomNoisePx)} + 11.0) * 0.7 + 0.3);
  col += vec3(${v3(DEEP_LOOK.bottomTint)}) * bottom * ${f(DEEP_LOOK.bottomStrength)};
  float glint = 1.0 - abyss * ${f(DEEP_LOOK.glintCut)};
  // 地下海：越靠地图边越暗、渐隐到接近全黑；靠边深海偶尔有极淡冷色闪光（SEA_LOOK）。
  float edgeDist = min(min(world.x, world.y), min(uWorld.x - world.x, uWorld.y - world.y));
  float seaFade = abyss * (1.0 - smoothstep(0.0, ${f(SEA_LOOK.edgeFadePx)}, edgeDist));
  col *= 1.0 - seaFade * ${f(SEA_LOOK.edgeFadeStrength)};
  float farSea = abyss * (1.0 - smoothstep(0.0, ${f(SEA_LOOK.glintRangePx)}, edgeDist));
  vec2 gCell = floor(world / ${f(SEA_LOOK.glintCellPx)});
  float gPulse = hash(gCell + floor(uTime * ${f(SEA_LOOK.glintRate)} + hash(gCell) * 7.0) * 13.0);
  col += vec3(${v3(SEA_LOOK.glintColor)}) * step(${f(SEA_LOOK.glintChance)}, gPulse) * farSea * (1.0 - cover);
  float inner = 1.0 - smoothstep(THRESH, ${WATER_LOOK.innerShadowTo.toFixed(3)}, water);
  col *= 1.0 - inner * ${WATER_LOOK.innerShadowStrength.toFixed(3)};
  float t = uTime;
  float wave = noise(vec2(world.x / 11.0 + t * 0.12, world.y / 2.6 - t * 0.05));
  float streak = smoothstep(0.80, 0.83, wave) * (1.0 - smoothstep(0.83, 0.87, wave));
  col += vec3(0.09, 0.20, 0.24) * streak * 0.55 * (1.0 - cover) * glint;
  float sparkleCell = hash(floor(world / 3.0) + floor(t * 0.6) * 17.0);
  col += vec3(0.35, 0.55, 0.60) * step(0.9965, sparkleCell) * (1.0 - cover) * glint;
  col += vec3(0.30, 0.62, 0.66) * clamp(ring, 0.0, 1.2) * 0.55 * (1.0 - cover);

  // 冰（1.2 打磨 a）：厚薄不均＋Voronoi 细裂纹＋贴岸霜边＋斜向反光带＋气泡；全按世界坐标，连续一片、不逐格重复。
  if (cover > 0.0) {
    float thick = clamp(depth * ${f(ICE_LOOK.depthWeight)}
      + (noise(world / ${f(ICE_LOOK.thicknessNoise[0][0])}) - 0.5) * ${f(ICE_LOOK.thicknessNoise[0][1])}
      + (noise(world / ${f(ICE_LOOK.thicknessNoise[1][0])} + 5.0) - 0.5) * ${f(ICE_LOOK.thicknessNoise[1][1])}, 0.0, 1.0);
    vec3 iceCol = mix(vec3(${v3(ICE_LOOK.thin)}), vec3(${v3(ICE_LOOK.thick)}), thick);
    float diag = (world.x + world.y) / ${f(ICE_LOOK.highlightPeriodPx)} + noise(world / 30.0) * 0.18;
    float band = fract(diag);
    iceCol += vec3(${f(ICE_LOOK.highlightStrength)}) * step(band, ${f(ICE_LOOK.highlightWidth)});
    iceCol += vec3(${f(ICE_LOOK.highlightLineStrength)}) * step(abs(band - ${f(ICE_LOOK.highlightLineOffset)}), ${f(ICE_LOOK.highlightLineWidth)});
    vec2 bCell = floor(world / ${f(ICE_LOOK.bubbleCellPx)});
    vec2 bPos = floor(vec2(hash(bCell + 1.3), hash(bCell + 2.9)) * (${f(ICE_LOOK.bubbleCellPx)} - 1.0));
    vec2 bLocal = floor(world - bCell * ${f(ICE_LOOK.bubbleCellPx)});
    if (hash(bCell + 3.7) < ${f(ICE_LOOK.bubbleChance)} && thick > 0.25) {
      if (bLocal.x == bPos.x && bLocal.y == bPos.y) iceCol = mix(iceCol, vec3(0.88, 0.96, 1.0), 0.75);
      else if (bLocal.x == bPos.x && bLocal.y == bPos.y + 1.0) iceCol *= 0.82;
    }
    float crack = crackAt(world);
    if (crack > 0.0) iceCol = mix(iceCol, vec3(${v3(ICE_LOOK.crackColor)}), 0.35 + 0.5 * crack);
    else if (crackAt(world - vec2(0.0, 1.0)) > 0.0) iceCol *= ${f(ICE_LOOK.crackShadow)};
    float frostAmt = 1.0 - smoothstep(THRESH, THRESH + ${f(ICE_LOOK.frostWidth)}, water);
    frostAmt = max(frostAmt, 1.0 - smoothstep(0.0, ${f(ICE_LOOK.frontFrostWidth)}, ice - iceThr));
    if (frostAmt > hash(world * 1.37 + 0.71) * 0.9 + 0.05) iceCol = mix(iceCol, vec3(${v3(ICE_LOOK.frost)}), 0.85);
    iceCol *= 1.0 - inner * 0.1;
    col = mix(col, iceCol, cover);
  }

  // 崖下接触暗影（冰面上也有，岸沿投在冰上）。
  if (up > FACE_H && up <= FACE_H + SHADOW_H) col *= mix(0.45, 0.85, (up - FACE_H - 1.0) / max(1.0, SHADOW_H - 1.0));

  // 岸沿：南向岸的正面（约 1/3 格高的苔石/土崖面，v2 调色板）、东西 2px 侧沿、北岸 1px 上沿亮边。
  vec2 cellNoise = floor(world / vec2(3.0, 2.0));
  float grain = hash(cellNoise);
  if (up <= FACE_H) {
    float row = up - 1.0;
    vec3 face;
    if (row < 0.5) face = mix(vec3(0.184, 0.424, 0.306), vec3(0.353, 0.620, 0.267), step(0.55, hash(floor(world / vec2(2.0, 1.0)))));
    else if (row < 1.5) face = mix(vec3(0.141, 0.353, 0.263), vec3(0.188, 0.267, 0.373), step(0.5, grain));
    else face = mix(vec3(0.141, 0.204, 0.294), vec3(0.188, 0.267, 0.373), step(0.62, grain));
    if (row >= 1.5 && hash(floor(world / vec2(4.0, 3.0)) + 5.0) > 0.86) face = vec3(0.290, 0.188, 0.149);
    face *= mix(1.0, 0.62, clamp((row - 1.0) / max(1.0, FACE_H - 2.0), 0.0, 1.0));
    col = face;
  } else if (side <= SIDE_W) {
    col = side < 1.5 ? vec3(0.188, 0.267, 0.373) : vec3(0.102, 0.149, 0.220);
  } else if (northLip) {
    col = vec3(0.290, 0.620, 0.560);
  }

  float alpha = 1.0;
  if (uDebug > 0.5 && uDebug < 1.5) {
    vec2 cell = fract(world / uTile);
    float grid = step(cell.x, 1.0 / uTile) + step(cell.y, 1.0 / uTile);
    col = mix(vec3(depth, inner, cover), vec3(1.0, 1.0, 0.4), clamp(grid, 0.0, 1.0) * 0.6);
  } else if (uDebug > 1.5) {
    col = vec3(water, up <= FACE_H ? 1.0 : 0.0, side <= SIDE_W ? 1.0 : 0.0);
  }
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

let dataTextureCounter = 0;

/** 水面 PostFX 管线：每帧由 WaterSurface 写入视野、时间、涟漪与调试模式。 */
class WaterSurfacePipeline extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
  worldRect = { x: 0, y: 0, width: 480, height: 270 };
  worldSize = { width: 1, height: 1 };
  timeSec = 0;
  debug = 0;
  ripples = new Float32Array(WATER_CONFIG.maxRipples * 4);

  constructor(game: Phaser.Game) {
    super({ game, name: PIPELINE_KEY, fragShader: FRAGMENT });
  }

  override onPreRender(): void {
    this.set4f('uView', this.worldRect.x, this.worldRect.y, this.worldRect.width, this.worldRect.height);
    this.set2f('uWorld', this.worldSize.width, this.worldSize.height);
    this.set1f('uTime', this.timeSec);
    this.set1f('uTile', TILE_SIZE);
    this.set1f('uDebug', this.debug);
    this.set1f('uRippleSpeed', WATER_CONFIG.rippleSpeedPx);
    this.set1f('uRippleLife', WATER_CONFIG.rippleLifeSec);
    this.set4fv('uRipples', this.ripples);
  }
}

function ensurePipelineRegistered(game: Phaser.Game): boolean {
  const renderer = game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  const pipelines = renderer.pipelines;
  if (!pipelines) return false;
  if (!pipelines.getPostPipeline(PIPELINE_KEY)) pipelines.addPostPipeline(PIPELINE_KEY, WaterSurfacePipeline);
  return true;
}

export interface WaterSurfaceFrame {
  readonly worldTimeMs: number;
  readonly movers: readonly WaterMover[];
  /** 当前冻结的格（surfaceGrid.frozenTiles）。 */
  readonly frozenTiles: readonly { x: number; y: number }[];
}

export class WaterSurface {
  private readonly scene: Phaser.Scene;
  private readonly data: WaterData;
  private readonly textureKey: string;
  private readonly canvas: Phaser.Textures.CanvasTexture;
  private readonly pixels: ImageData;
  private readonly image: Phaser.GameObjects.Image;
  private readonly pipeline: WaterSurfacePipeline | null;
  private readonly ripples = new RippleQueue();
  private readonly wakes = new WaterWakeTracker();
  private readonly iceLevels: Float32Array;
  private readonly iceTargets: Uint8Array;
  private lastTimeMs: number | null = null;
  private rippleCount = 0;

  static tryCreate(
    scene: Phaser.Scene,
    widthTiles: number,
    heightTiles: number,
    terrainAt: (xTiles: number, yTiles: number) => string | null,
    debugView: WaterDebugView,
  ): WaterSurface | null {
    const data = buildWaterData(widthTiles, heightTiles, terrainAt);
    if (data.waterCount === 0) return null;
    if (!ensurePipelineRegistered(scene.game)) return null;
    return new WaterSurface(scene, data, debugView);
  }

  private constructor(scene: Phaser.Scene, data: WaterData, debugView: WaterDebugView) {
    this.scene = scene;
    this.data = data;
    const { widthTiles, heightTiles } = data;
    this.iceLevels = new Float32Array(widthTiles * heightTiles);
    this.iceTargets = new Uint8Array(widthTiles * heightTiles);
    dataTextureCounter += 1;
    this.textureKey = `water_surface_data_${dataTextureCounter}`;
    const canvas = scene.textures.createCanvas(this.textureKey, widthTiles, heightTiles);
    if (!canvas) throw new Error('水面数据贴图创建失败');
    this.canvas = canvas;
    const context = canvas.getContext();
    this.pixels = context.createImageData(widthTiles, heightTiles);
    for (let index = 0; index < widthTiles * heightTiles; index += 1) {
      this.pixels.data[index * 4] = data.water[index] === 1 ? 255 : 0;
      this.pixels.data[index * 4 + 1] = data.depth[index] ?? 0;
      this.pixels.data[index * 4 + 2] = 0;
      this.pixels.data[index * 4 + 3] = 255;
    }
    context.putImageData(this.pixels, 0, 0);
    canvas.refresh();
    // 线性采样：相邻格之间插值，阈值后得到圆角、软边的连续岸线（其余贴图仍是最近邻）。
    canvas.setFilter(Phaser.Textures.FilterMode.LINEAR);

    // 数据图按 1 格 16 像素铺满整张地图，PostFX 在屏幕上把它翻译成水面颜色。
    this.image = scene.add
      .image(0, 0, this.textureKey)
      .setOrigin(0)
      .setScale(TILE_SIZE)
      .setDepth(WATER_SURFACE_DEPTH);
    this.image.setPostPipeline(PIPELINE_KEY);
    const instance = this.image.getPostPipeline(PIPELINE_KEY);
    const pipeline = (Array.isArray(instance) ? instance[0] : instance) as WaterSurfacePipeline | undefined;
    this.pipeline = pipeline ?? null;
    if (this.pipeline) {
      this.pipeline.debug = debugView === 'depth' ? 1 : debugView === 'mask' ? 2 : 0;
      this.pipeline.worldSize = { width: widthTiles * TILE_SIZE, height: heightTiles * TILE_SIZE };
    }
  }

  get stats(): { waterTiles: number; ripples: number; frozen: number; active: boolean } {
    let frozen = 0;
    for (let index = 0; index < this.iceTargets.length; index += 1) if (this.iceTargets[index] === 1) frozen += 1;
    return { waterTiles: this.data.waterCount, ripples: this.rippleCount, frozen, active: this.pipeline !== null };
  }

  isWaterAt(x: number, y: number): boolean {
    const tx = Math.floor(x / TILE_SIZE);
    const ty = Math.floor(y / TILE_SIZE);
    if (tx < 0 || ty < 0 || tx >= this.data.widthTiles || ty >= this.data.heightTiles) return false;
    return this.data.water[ty * this.data.widthTiles + tx] === 1;
  }

  addRipple(x: number, y: number, nowMs: number, strength: number = WATER_CONFIG.splashStrength): void {
    if (!this.isWaterAt(x, y)) return;
    this.ripples.add({ x, y, startMs: nowMs, strength });
  }

  update(frame: WaterSurfaceFrame): void {
    const now = frame.worldTimeMs;
    const delta = this.lastTimeMs === null ? 0 : Math.max(0, now - this.lastTimeMs);
    this.lastTimeMs = now;
    const w = this.data.widthTiles;

    // 冰：按 surfaceGrid 的冻结格设目标，渐变推进，只把变化的像素写回数据贴图。
    this.iceTargets.fill(0);
    for (const cell of frame.frozenTiles) {
      if (cell.x < 0 || cell.y < 0 || cell.x >= w || cell.y >= this.data.heightTiles) continue;
      this.iceTargets[cell.y * w + cell.x] = 1;
    }
    const changed = stepIceLevels(this.iceLevels, this.iceTargets, delta);
    if (changed.length > 0) {
      for (const index of changed) this.pixels.data[index * 4 + 2] = Math.round((this.iceLevels[index] ?? 0) * 255);
      this.canvas.getContext().putImageData(this.pixels, 0, 0);
      this.canvas.refresh();
    }

    for (const ripple of this.wakes.update(
      frame.movers,
      now,
      (x, y) => this.isWaterAt(x, y),
      (x, y) => Math.floor(y / TILE_SIZE) * w + Math.floor(x / TILE_SIZE),
    )) {
      this.ripples.add(ripple);
    }
    this.ripples.prune(now);
    this.rippleCount = this.ripples.size;

    const pipeline = this.pipeline;
    if (!pipeline) return;
    const view = this.scene.cameras.main.worldView;
    pipeline.worldRect = { x: view.x, y: view.y, width: view.width, height: view.height };
    pipeline.timeSec = now / 1000;
    this.ripples.toUniform(now, pipeline.ripples);
  }

  destroy(): void {
    this.image.destroy();
    if (this.scene.textures.exists(this.textureKey)) this.scene.textures.remove(this.textureKey);
  }
}
