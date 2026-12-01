import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSET_SOURCES, PUBLIC_ASSET_MANIFEST } from '../src/assets/AssetLoader';
import { MUSIC_BY_MODE, resolveMusicKey, resolveSfxKey, type MusicMode } from '../src/systems/audio/AudioDirector';
import { RULE_EVENTS } from '../src/types/interaction';

/**
 * 检查点 5（I32/I33）依赖闭合：代码引用的 npm 包、素材键与音效键都真实存在；声明了却没人用的运行时依赖会被拦下；
 * 素材 JSON 登记了但 public 下没有文件的条目必须与已知缺口完全一致（缺失如实保留，新缺失或补交付都会让本测试提醒更新）。
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name === 'data' && relative(ROOT, dir) === 'src') continue;
      walk(path, out);
    } else if (/\.(ts|mjs|js)$/.test(name)) {
      out.push(path);
    }
  }
  return out;
}

function sourceFiles(...dirs: string[]): string[] {
  return dirs.flatMap((dir) => walk(join(ROOT, dir)));
}

function read(path: string): string {
  return readFileSync(path, 'utf-8');
}

/** 只取包名：`vitest/config` → `vitest`，`@scope/pkg/x` → `@scope/pkg`。 */
function packageRoot(specifier: string): string {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0] ?? specifier;
}

const IMPORT_PATTERN = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g;

function bareImports(files: readonly string[]): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  for (const file of files) {
    for (const match of read(file).matchAll(IMPORT_PATTERN)) {
      const specifier = match[1] ?? '';
      if (specifier.startsWith('.') || specifier.startsWith('/')) continue;
      const root = packageRoot(specifier);
      const users = found.get(root) ?? new Set<string>();
      users.add(relative(ROOT, file).replace(/\\/g, '/'));
      found.set(root, users);
    }
  }
  return found;
}

const pkg = JSON.parse(read(join(ROOT, 'package.json'))) as {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};
const NODE_BUILTINS = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));

describe('依赖闭合：npm 包', () => {
  it('每个运行时依赖都被 src 真实 import（I33：未用的 simplex-noise 已移除）', () => {
    const used = bareImports(sourceFiles('src'));
    const unused = Object.keys(pkg.dependencies ?? {}).filter((name) => !used.has(name));
    expect(unused).toEqual([]);
    expect(Object.keys(pkg.dependencies ?? {})).not.toContain('simplex-noise');
  });

  it('src/scripts/tests/vite.config 引用的每个包都已声明或是 Node 内置模块', () => {
    const files = [...sourceFiles('src', 'scripts', 'tests'), join(ROOT, 'vite.config.ts')];
    const declared = new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})]);
    const undeclared = [...bareImports(files).entries()]
      .filter(([name]) => !declared.has(name) && !NODE_BUILTINS.has(name))
      .map(([name, users]) => `${name} ← ${[...users].join(', ')}`);
    expect(undeclared).toEqual([]);
  });
});

const ASSET_IDS = new Set(ASSET_SOURCES.flatMap((source) => source.entries.map((entry) => entry.id)));

describe('依赖闭合：场景代码里的素材键与音效键', () => {
  const sceneFiles = sourceFiles('src/scenes', 'src/world', 'src/entities');

  it('playSfx 的每个字面量都能解析到已交付的 SFX', () => {
    const ids = new Set<string>();
    for (const file of sceneFiles) {
      for (const match of read(file).matchAll(/playSfx\(\s*['"]([a-z0-9_]+)['"]/g)) ids.add(match[1] ?? '');
    }
    expect(ids.size).toBeGreaterThanOrEqual(5);
    expect([...ids].filter((id) => resolveSfxKey(id) === null)).toEqual([]);
  });

  it('每个非 off 音乐模式都解析到已交付的 BGM（海洋命名 BGM 被标题/结算复用，属有效共用素材）', () => {
    const modes = (Object.keys(MUSIC_BY_MODE) as MusicMode[]).filter((mode) => mode !== 'off');
    expect(modes.filter((mode) => resolveMusicKey(mode) === null)).toEqual([]);
  });

  it('场景代码里字面量写死的素材键（effect_/object_/player_/enemy_/boss_/terrain_/ui_/bg_/projectile_/texture_）都在 assets JSON 里', () => {
    const sfxAliases = new Set<string>();
    const literals = new Map<string, string>();
    for (const file of sceneFiles) {
      const text = read(file);
      for (const match of text.matchAll(/playSfx\(\s*['"]([a-z0-9_]+)['"]/g)) sfxAliases.add(match[1] ?? '');
      for (const match of text.matchAll(
        /['"`]((?:effect|object|player|enemy|boss|terrain|ui|bg|projectile|texture)_[a-z0-9_]+)['"`]/g,
      )) {
        literals.set(match[1] ?? '', relative(ROOT, file).replace(/\\/g, '/'));
      }
    }
    const events = new Set<string>(RULE_EVENTS);
    const missing = [...literals.entries()]
      .filter(([id]) => !ASSET_IDS.has(id) && !sfxAliases.has(id) && !events.has(id))
      .map(([id, file]) => `${id} ← ${file}`);
    expect(literals.size).toBeGreaterThan(20);
    expect(missing).toEqual([]);
  });
});

describe('依赖闭合：素材 JSON ↔ public 实际文件', () => {
  /** 已知缺口（如实保留，不造假 PNG）：桃金没有交付图，运行时由绿史莱姆真实贴图重着色派生（I33 例外）。 */
  const KNOWN_MISSING = ['enemy_peach_slime'];

  it('除已知缺口外，assets JSON 的每个视觉/音频条目都在 public 实际文件清单里', () => {
    const files = new Set(PUBLIC_ASSET_MANIFEST.files);
    const missing: string[] = [];
    for (const source of ASSET_SOURCES) {
      for (const entry of source.entries) {
        if (entry.kind === 'font') continue;
        const paths = entry.kind === 'audio' ? entry.paths : [entry.path];
        if (!paths.some((path) => files.has(path.replace(/\\/g, '/').replace(/^\/+/, '')))) missing.push(entry.id);
      }
    }
    expect(missing.sort()).toEqual(KNOWN_MISSING);
  });
});
