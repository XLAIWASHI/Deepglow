import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PHASER_RENDER_TYPE,
  isWebGL,
  renderCapsOf,
  rendererKindOf,
} from '../src/game/renderCaps';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('renderCaps：渲染类型常量', () => {
  it('与已安装 Phaser 的 src/const.js 一致（AUTO 0 / CANVAS 1 / WEBGL 2 / HEADLESS 3）', () => {
    const text = readFileSync(join(ROOT, 'node_modules/phaser/src/const.js'), 'utf-8');
    for (const [name, value] of Object.entries(PHASER_RENDER_TYPE)) {
      expect(text).toMatch(new RegExp(`\\n\\s*${name}:\\s*${value}\\s*,`));
    }
  });
});

describe('renderCaps：rendererKindOf / isWebGL', () => {
  it('以实际 renderer.type 为准', () => {
    expect(rendererKindOf({ renderer: { type: 2 } })).toBe('webgl');
    expect(rendererKindOf({ renderer: { type: 1 } })).toBe('canvas');
    expect(rendererKindOf({ renderer: { type: 3 } })).toBe('headless');
    expect(isWebGL({ renderer: { type: 2 } })).toBe(true);
    expect(isWebGL({ renderer: { type: 1 } })).toBe(false);
  });

  it('AUTO 回退 Canvas 时 config 写的是 WEBGL 也以 renderer 为准', () => {
    expect(rendererKindOf({ renderer: { type: 1 }, config: { renderType: 2 } })).toBe('canvas');
  });

  it('renderer 还没创建时才看 config.renderType；AUTO 不猜', () => {
    expect(rendererKindOf({ renderer: null, config: { renderType: 2 } })).toBe('webgl');
    expect(rendererKindOf({ config: { renderType: 1 } })).toBe('canvas');
    expect(rendererKindOf({ config: { renderType: 0 } })).toBe('unknown');
  });

  it('renderer 存在但类型未知、或输入为空，一律 unknown 且不算 WebGL', () => {
    expect(rendererKindOf({ renderer: { type: 99 }, config: { renderType: 2 } })).toBe('unknown');
    expect(rendererKindOf({ renderer: {} })).toBe('unknown');
    expect(rendererKindOf({})).toBe('unknown');
    expect(rendererKindOf(null)).toBe('unknown');
    expect(rendererKindOf(undefined)).toBe('unknown');
    expect(isWebGL(null)).toBe(false);
  });
});

describe('renderCaps：renderCapsOf 降级开关', () => {
  it('WebGL：特效开关全开，读出 MAX_TEXTURE_SIZE', () => {
    const gl = { getParameter: (name: number) => (name === 0x0d33 ? 16384 : 0) };
    expect(renderCapsOf({ renderer: { type: 2, gl } })).toEqual({
      kind: 'webgl',
      webgl: true,
      postFX: true,
      shaders: true,
      lights: true,
      maxTextureSize: 16384,
    });
  });

  it('Canvas / Headless / 未知：所有特效开关为 false，maxTextureSize 为 null', () => {
    for (const source of [{ renderer: { type: 1 } }, { renderer: { type: 3 } }, {}, null]) {
      const caps = renderCapsOf(source);
      expect(caps.webgl).toBe(false);
      expect(caps.postFX).toBe(false);
      expect(caps.shaders).toBe(false);
      expect(caps.lights).toBe(false);
      expect(caps.maxTextureSize).toBeNull();
    }
  });

  it('gl 缺失、getParameter 抛错或返回非法值时 maxTextureSize 为 null，开关不受影响', () => {
    const throwing = { getParameter: () => { throw new Error('lost context'); } };
    const bogus = { getParameter: () => Number.NaN };
    for (const gl of [undefined, null, {}, throwing, bogus]) {
      const caps = renderCapsOf({ renderer: { type: 2, gl } });
      expect(caps.webgl).toBe(true);
      expect(caps.postFX).toBe(true);
      expect(caps.maxTextureSize).toBeNull();
    }
  });
});
