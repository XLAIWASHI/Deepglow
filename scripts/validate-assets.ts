import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ASSETS_FILE_NAMES } from '../src/config/dataFiles';
import { PROJECT_ROOT, absoluteDataPath } from './lib/loadDataBundle';

/**
 * validate:assets —— 只在真素材交付后才有意义的严格检查：文件存在性、PNG 头尺寸、
 * sheet 是否整除、Alpha 是否是真透明。
 *
 * 退出码规则（与验收一致）：磁盘上一张素材都还没有时，如实打印"全缺"清单但返回 0，
 * 因为第一轮本来就没有图；一旦有任何一张图落地，缺失或尺寸不符就返回 1，
 * 免得半套素材被当成"还没开始"而静默放过。
 */
type Rec = Record<string, unknown>;

interface PngInfo {
  width: number;
  height: number;
  colorType: number;
  hasTransparency: boolean;
}

interface Row {
  file: string;
  id: string;
  kind: string;
  paths: string[];
  frameWidth: number | null;
  frameHeight: number | null;
  frameCount: number | null;
  margin: number;
  spacing: number;
}

function asRec(value: unknown): Rec | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Rec) : null;
}

function numOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function strOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** 只读 PNG 头部块，不引入图像库；顺带扫一遍是否带 tRNS，用来识别伪透明背景格图。 */
function readPngInfo(buffer: Buffer): PngInfo | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < signature.length; i += 1) {
    if (buffer[i] !== signature[i]) return null;
  }
  let offset = 8;
  let info: PngInfo | null = null;
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    if (type === 'IHDR' && length >= 13) {
      info = {
        width: buffer.readUInt32BE(dataStart),
        height: buffer.readUInt32BE(dataStart + 4),
        colorType: buffer[dataStart + 9] ?? 0,
        hasTransparency: false,
      };
    } else if (type === 'tRNS' && info) {
      info.hasTransparency = true;
    } else if (type === 'IDAT') {
      break;
    }
    offset = dataStart + length + 4;
  }
  return info;
}

function collectRows(): Row[] {
  const rows: Row[] = [];
  for (const name of ASSETS_FILE_NAMES) {
    const relativePath = `src/data/assets/${name}.json`;
    if (!existsSync(absoluteDataPath(relativePath))) continue;
    const parsed = asRec(JSON.parse(readFileSync(absoluteDataPath(relativePath), 'utf8')) as unknown);
    const entries = Array.isArray(parsed?.['entries']) ? parsed?.['entries'] : [];
    for (const raw of entries) {
      const entry = asRec(raw);
      if (!entry) continue;
      const kind = strOf(entry['kind']) ?? 'unknown';
      const paths: string[] = [];
      const single = strOf(entry['path']);
      if (single) paths.push(single);
      for (const value of Array.isArray(entry['paths']) ? entry['paths'] : []) {
        const value2 = strOf(value);
        if (value2) paths.push(value2);
      }
      const frameSize = asRec(entry['frame_size']);
      const sheet = asRec(entry['sheet']);
      rows.push({
        file: relativePath,
        id: strOf(entry['id']) ?? '(缺 id)',
        kind,
        paths,
        frameWidth: numOf(frameSize?.['width']),
        frameHeight: numOf(frameSize?.['height']),
        frameCount: numOf(sheet?.['frame_count']),
        margin: numOf(sheet?.['margin_px']) ?? 0,
        spacing: numOf(sheet?.['spacing_px']) ?? 0,
      });
    }
  }
  return rows;
}

/** sheet 能否被整除成 frame_count 个 frame_size 帧（行优先）。 */
function sheetMismatch(row: Row, info: PngInfo): string | null {
  if (row.kind !== 'spritesheet') return null;
  if (!row.frameWidth || !row.frameHeight || !row.frameCount) {
    return 'spritesheet 缺少 frame_size 或 sheet.frame_count';
  }
  const stepX = row.frameWidth + row.spacing;
  const stepY = row.frameHeight + row.spacing;
  const usableWidth = info.width - row.margin * 2 + row.spacing;
  const usableHeight = info.height - row.margin * 2 + row.spacing;
  if (stepX <= 0 || stepY <= 0) return '帧步进必须为正';
  if (usableWidth % stepX !== 0 || usableHeight % stepY !== 0) {
    return `图片 ${info.width}×${info.height} 无法按 ${row.frameWidth}×${row.frameHeight}（margin ${row.margin}, spacing ${row.spacing}）整除`;
  }
  const slices = (usableWidth / stepX) * (usableHeight / stepY);
  if (slices !== row.frameCount) {
    return `图片可切 ${slices} 帧，sheet.frame_count 声明 ${row.frameCount} 帧`;
  }
  return null;
}

function main(): number {
  const rows = collectRows();
  const problems: string[] = [];
  let present = 0;

  for (const row of rows) {
    if (row.paths.length === 0) {
      problems.push(`${row.file} ${row.id}: 没有任何 path`);
      continue;
    }
    const existing: string[] = [];
    for (const relative of row.paths) {
      const absolute = join(PROJECT_ROOT, 'public', relative);
      if (existsSync(absolute)) existing.push(relative);
    }
    if (row.kind === 'audio') {
      if (existing.length === 0) problems.push(`${row.file} ${row.id}: 音频全部缺失`);
      else present += 1;
      continue;
    }
    if (existing.length === 0) {
      problems.push(`${row.file} ${row.id}: 文件缺失（${row.paths.join(', ')}）`);
      continue;
    }
    present += 1;
    const firstExisting = existing[0];
    if (firstExisting === undefined || !firstExisting.endsWith('.png')) continue;
    const info = readPngInfo(readFileSync(join(PROJECT_ROOT, 'public', firstExisting)));
    if (!info) {
      problems.push(`${row.file} ${row.id}: ${firstExisting} 不是合法 PNG`);
      continue;
    }
    if (row.kind !== 'spritesheet' && row.frameWidth !== null && row.frameHeight !== null) {
      if (info.width !== row.frameWidth || info.height !== row.frameHeight) {
        problems.push(
          `${row.file} ${row.id}: 实际 ${info.width}×${info.height} 与 frame_size ${row.frameWidth}×${row.frameHeight} 不符`,
        );
      }
    }
    const sheetProblem = sheetMismatch(row, info);
    if (sheetProblem) problems.push(`${row.file} ${row.id}: ${sheetProblem}`);
    const noAlpha = info.colorType === 0 || info.colorType === 2 || (info.colorType === 3 && !info.hasTransparency);
    if (noAlpha) {
      problems.push(
        `${row.file} ${row.id}: PNG 无 Alpha 通道（colorType=${info.colorType}），需确认不是背景格图或伪透明`,
      );
    }
  }

  for (const problem of problems) console.log(`ASSET ${problem}`);
  console.log('');
  console.log(`素材条目 ${rows.length} 个，磁盘上存在 ${present} 个，问题 ${problems.length} 个。`);

  if (problems.length === 0) {
    console.log('素材校验通过。');
    return 0;
  }
  if (present === 0) {
    console.log('当前尚未交付任何素材，以上缺失属预期，不计为失败。');
    return 0;
  }
  console.error('素材已开始交付，缺失或尺寸不符必须修完。');
  return 1;
}

process.exitCode = main();
