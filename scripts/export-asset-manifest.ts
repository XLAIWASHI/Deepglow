import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 工程根：scripts/ 往上一级。 */
export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PUBLIC_DIR = join(PROJECT_ROOT, 'public');
export const MANIFEST_PATH = join(PROJECT_ROOT, 'src/assets/publicAssets.generated.json');

const ASSET_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.ogg',
  '.mp3',
  '.wav',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
]);

export interface PublicAssetsManifest {
  schema_version: number;
  files: string[];
}

function walk(directory: string, files: string[]): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === '.gitkeep' || entry.name.startsWith('.')) continue;
    const absolute = join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(absolute, files);
    } else if (entry.isFile() && ASSET_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
      files.push(relative(PUBLIC_DIR, absolute).split('\\').join('/'));
    }
  }
}

/** 扫描 public 下的真实素材文件；路径相对 public，例如 assets/items/world/fire_bottle.png。 */
export function collectPublicAssets(): string[] {
  const root = join(PUBLIC_DIR, 'assets');
  if (!existsSync(root)) return [];
  const files: string[] = [];
  walk(root, files);
  return files.sort();
}

export function buildPublicAssetsManifest(): PublicAssetsManifest {
  return { schema_version: 1, files: collectPublicAssets() };
}

export function writePublicAssetsManifest(): PublicAssetsManifest {
  const manifest = buildPublicAssetsManifest();
  mkdirSync(dirname(MANIFEST_PATH), { recursive: true });
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return manifest;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const manifest = writePublicAssetsManifest();
  console.log(`asset manifest: ${manifest.files.length} files -> src/assets/publicAssets.generated.json`);
}
