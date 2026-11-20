/**
 * 素材路径规则单测：校验层与运行时取 URL 都走这一份规则，
 * 这里钉住"asset_id 不是文件名、path 是唯一出处"的边界。
 */
import { describe, expect, it } from 'vitest';
import { validateAssetPath, isUnderPublicAssets } from '../src/config/pathRules';

const OK_IMAGE = 'assets/items/world/fire_bottle.png';

describe('合法路径', () => {
  it.each([
    [OK_IMAGE, 'image'],
    ['assets/items/icons/fire_bottle.png', 'image'],
    ['assets/player/player_run.png', 'image'],
    ['assets/audio/sfx/bomb_explosion.ogg', 'audio'],
    ['assets/audio/bgm/cave_01.mp3', 'audio'],
    ['assets/fonts/pixel_cn.ttf', 'font'],
  ] as const)('%s 作为 %s 通过', (path, kind) => {
    expect(validateAssetPath(path, kind)).toBeNull();
  });

  it('数字与下划线、连字符、多级子目录都允许', () => {
    expect(validateAssetPath('assets/items/world/spring_shroom-32x16_v2.png', 'image')).toBeNull();
  });

  it('只认 assets/ 前缀', () => {
    expect(isUnderPublicAssets(OK_IMAGE)).toBe(true);
    expect(isUnderPublicAssets('public/assets/items/world/fire_bottle.png')).toBe(false);
  });
});

describe('非法路径', () => {
  it.each([
    ['', '路径为空'],
    ['/assets/items/world/fire_bottle.png', '路径不得以 / 开头'],
    ['public/assets/items/world/fire_bottle.png', '路径不得包含 public/ 前缀'],
    ['assets\\items\\world\\fire_bottle.png', '路径必须使用正斜杠'],
    ['https://cdn.example.com/a.png', '禁止外部 URL'],
    ['D:/Code/Game/assets/a.png', '禁止 Windows 盘符绝对路径'],
    ['items/world/fire_bottle.png', '路径必须以 assets/ 开头'],
  ] as const)('%s → %s', (path, fragment) => {
    expect(validateAssetPath(path, 'image')).toContain(fragment);
  });

  it.each(['assets/../secret.png', 'assets/./a.png', 'assets//a.png'])(
    '%s 的路径段非法',
    (path) => {
      expect(validateAssetPath(path, 'image')).toContain('路径段非法');
    },
  );

  it('大写或非法字符的段被拒绝', () => {
    expect(validateAssetPath('assets/items/World/fire_bottle.png', 'image')).toContain(
      '不是小写 snake/kebab 安全字符',
    );
    expect(validateAssetPath('assets/items/world/fire bottle.png', 'image')).toContain(
      '不是小写 snake/kebab 安全字符',
    );
  });

  it('扩展名按 kind 分流', () => {
    expect(validateAssetPath('assets/items/world/fire_bottle.jpg', 'image')).toContain(
      'image 路径扩展名必须是 .png',
    );
    expect(validateAssetPath('assets/items/world/fire_bottle', 'image')).toContain('文件缺少扩展名');
    expect(validateAssetPath('assets/audio/sfx/hit.png', 'audio')).toContain(
      'audio 路径扩展名必须是 .ogg/.mp3/.wav',
    );
    expect(validateAssetPath('assets/fonts/pixel_cn.png', 'font')).toContain(
      'font 路径扩展名必须是 .woff2/.woff/.ttf/.otf',
    );
  });

  it('asset_id 拼出来的路径不在规则里放行：仅当真实 path 合规才通过', () => {
    // fire_bottle_world 是 asset_id，对应文件却是 fire_bottle.png；直接拼 id 会得到越界路径。
    expect(validateAssetPath('assets/items/world/fire_bottle_world.png', 'image')).toBeNull();
    expect(validateAssetPath('assets/items/world/fire-bottle-world', 'image')).toContain(
      '文件缺少扩展名',
    );
  });
});
