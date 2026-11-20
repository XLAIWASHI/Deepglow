import { describe, expect, it } from 'vitest';
import { assetUrl } from '../src/assets/assetUrl';

describe('assetUrl', () => {
  it('根路径 base 下正确', () => {
    expect(assetUrl('assets/items/world/fire_bottle.png', '/')).toBe(
      '/assets/items/world/fire_bottle.png',
    );
  });

  it('子路径 base 下正确', () => {
    expect(assetUrl('assets/items/world/fire_bottle.png', '/demo/')).toBe(
      '/demo/assets/items/world/fire_bottle.png',
    );
  });

  it('base 缺尾斜杠、path 带前导斜杠时不产生双斜杠', () => {
    expect(assetUrl('/assets/terrain/cave/ground.png', '/demo')).toBe(
      '/demo/assets/terrain/cave/ground.png',
    );
    expect(assetUrl('//assets/a.png', '/')).toBe('/assets/a.png');
  });

  it('默认 base 来自 import.meta.env.BASE_URL', () => {
    expect(assetUrl('assets/a.png')).toBe(`${import.meta.env.BASE_URL.replace(/\/?$/, '/')}assets/a.png`);
  });
});
