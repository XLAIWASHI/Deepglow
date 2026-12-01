import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const SOURCE = join(PROJECT_ROOT, 'assets/瓦片/幽暗荧光地带_16x16_tileset.png');
const TARGET = join(PROJECT_ROOT, 'public/assets/terrain/user/fluorescent_zone.png');
const DATA_PATH = join(PROJECT_ROOT, 'src/data/assets/terrain.json');
const ENTRY_ID = 'terrain_fluorescent_zone';
const PUBLIC_PATH = 'assets/terrain/user/fluorescent_zone.png';
const FRAME_COUNT = 40;

const source = readFileSync(SOURCE);
const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
if (!signature.every((byte, index) => source[index] === byte)) {
  throw new Error('交付瓦片不是有效 PNG');
}
const width = source.readUInt32BE(16);
const height = source.readUInt32BE(20);
const bitDepth = source[24];
const colorType = source[25];
if (width !== 128 || height !== 80 || bitDepth !== 8 || colorType !== 6) {
  throw new Error(`交付瓦片规格应为 128×80 RGBA8，实际为 ${width}×${height} / depth ${bitDepth} / type ${colorType}`);
}

const data = JSON.parse(readFileSync(DATA_PATH, 'utf8'));
const entries = data.entries.filter((entry) => entry.id !== ENTRY_ID);
entries.push({
  id: ENTRY_ID,
  kind: 'spritesheet',
  path: PUBLIC_PATH,
  frame_size: { width: 16, height: 16 },
  anchor: { x: 0.5, y: 0.5 },
  sheet: { frame_count: FRAME_COUNT, margin_px: 0, spacing_px: 0 },
  certainty: 'confirmed',
  notes: '用户交付《幽暗荧光地带》8×5 瓦片表；34–39 为透明空格，仅使用 0–33（D41）',
  tbd_refs: ['D41'],
});
data.entries = entries;
writeFileSync(DATA_PATH, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
copyFileSync(SOURCE, TARGET);
console.log(`fluorescent terrain: ${width}×${height}, ${FRAME_COUNT} frames -> ${PUBLIC_PATH}`);
