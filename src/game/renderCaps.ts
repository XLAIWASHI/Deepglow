/**
 * 1.2 画面准备（2026-11-27）：渲染能力判断，给以后的 postFX（暗角/泛光/调色）、水面 shader、
 * 点光等做降级开关。本模块只回答「当前是不是 WebGL」这类问题，**不接任何特效**。
 *
 * 纯逻辑模块，不 import Phaser 运行时（node 测试环境能直接跑）。渲染类型数值与
 * Phaser 3.90 `src/const.js` 一致：AUTO 0、CANVAS 1、WEBGL 2、HEADLESS 3（tests/renderCaps.test.ts 核对）。
 * 用法：`renderCapsOf(this.game)`，在场景 create() 之后调用（renderer 已创建）。
 */

export const PHASER_RENDER_TYPE = {
  AUTO: 0,
  CANVAS: 1,
  WEBGL: 2,
  HEADLESS: 3,
} as const;

export type RendererKind = 'webgl' | 'canvas' | 'headless' | 'unknown';

/** 只取判断需要的最小形状；Phaser.Game 天然满足，测试里可以传普通对象。 */
export interface RenderCapsSource {
  readonly renderer?: {
    readonly type?: number;
    readonly gl?: unknown;
  } | null;
  readonly config?: {
    readonly renderType?: number;
  } | null;
}

export interface RenderCaps {
  readonly kind: RendererKind;
  readonly webgl: boolean;
  /** camera.postFX（addVignette/addBloom/addColorMatrix）只在 WebGL 下存在。 */
  readonly postFX: boolean;
  /** 自定义 shader / pipeline（水面等）。 */
  readonly shaders: boolean;
  /** Light2D 管线与 add.pointlight。 */
  readonly lights: boolean;
  /** WebGL 的 MAX_TEXTURE_SIZE；Canvas 或读不到时为 null。 */
  readonly maxTextureSize: number | null;
}

/** 0x0D33 = GL_MAX_TEXTURE_SIZE。 */
const GL_MAX_TEXTURE_SIZE = 0x0d33;

function kindOfType(type: number | undefined): RendererKind | null {
  switch (type) {
    case PHASER_RENDER_TYPE.WEBGL:
      return 'webgl';
    case PHASER_RENDER_TYPE.CANVAS:
      return 'canvas';
    case PHASER_RENDER_TYPE.HEADLESS:
      return 'headless';
    default:
      return null;
  }
}

/**
 * 以实际创建出来的 renderer.type 为准（AUTO 下 Phaser 可能回退 Canvas）；
 * renderer 还没有时才看 config.renderType；AUTO 或无法判断一律 unknown，不猜。
 */
export function rendererKindOf(source: RenderCapsSource | null | undefined): RendererKind {
  if (!source) return 'unknown';
  const fromRenderer = kindOfType(source.renderer?.type);
  if (fromRenderer) return fromRenderer;
  if (source.renderer) return 'unknown';
  return kindOfType(source.config?.renderType) ?? 'unknown';
}

export function isWebGL(source: RenderCapsSource | null | undefined): boolean {
  return rendererKindOf(source) === 'webgl';
}

function readMaxTextureSize(gl: unknown): number | null {
  if (!gl || typeof gl !== 'object') return null;
  const getParameter = (gl as { getParameter?: unknown }).getParameter;
  if (typeof getParameter !== 'function') return null;
  try {
    const value: unknown = getParameter.call(gl, GL_MAX_TEXTURE_SIZE);
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/** 汇总能力；非 WebGL（Canvas/Headless/未知）时所有特效开关都是 false，调用方按此降级。 */
export function renderCapsOf(source: RenderCapsSource | null | undefined): RenderCaps {
  const kind = rendererKindOf(source);
  const webgl = kind === 'webgl';
  return {
    kind,
    webgl,
    postFX: webgl,
    shaders: webgl,
    lights: webgl,
    maxTextureSize: webgl ? readMaxTextureSize(source?.renderer?.gl) : null,
  };
}
