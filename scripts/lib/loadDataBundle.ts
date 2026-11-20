import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ASSETS_FILE_NAMES,
  GAMEPLAY_FILE_NAMES,
  INTERACTION_FILE_NAMES,
  LEVEL_FILE_NAMES,
} from '../../src/config/dataFiles';
import type { DataBundle } from '../../src/config/validate';
import { SCHEMA_VERSION } from '../../src/types/common';

/** 工程根：scripts/lib/ 往上两级。Windows 下不依赖任何 POSIX 环境变量写法。 */
export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export interface LoadedBundle {
  bundle: DataBundle;
  /** 清单要求但磁盘上不存在的 JSON；调用方按 error 处理，不能读成"该文件没有条目"。 */
  missingFiles: string[];
  /** 存在但 JSON 语法错误的文件。 */
  unreadableFiles: string[];
}

export function absoluteDataPath(relativePath: string): string {
  return join(PROJECT_ROOT, relativePath);
}

export function assetExists(relativeAssetPath: string): boolean {
  return existsSync(join(PROJECT_ROOT, 'public', relativeAssetPath));
}

function readGroup<T extends string>(
  group: string,
  names: readonly T[],
  missing: string[],
  unreadable: string[],
): Record<T, unknown> {
  const result: Record<string, unknown> = {};
  for (const name of names) {
    const relativePath = `src/data/${group}/${name}.json`;
    const absolute = absoluteDataPath(relativePath);
    if (!existsSync(absolute)) {
      missing.push(relativePath);
      result[name] = { schema_version: SCHEMA_VERSION, entries: [] };
      continue;
    }
    try {
      result[name] = JSON.parse(readFileSync(absolute, 'utf8')) as unknown;
    } catch {
      unreadable.push(relativePath);
      result[name] = { schema_version: SCHEMA_VERSION, entries: [] };
    }
  }
  return result as Record<T, unknown>;
}

export function loadDataBundle(): LoadedBundle {
  const missingFiles: string[] = [];
  const unreadableFiles: string[] = [];
  const bundle: DataBundle = {
    assets: readGroup('assets', ASSETS_FILE_NAMES, missingFiles, unreadableFiles),
    gameplay: readGroup('gameplay', GAMEPLAY_FILE_NAMES, missingFiles, unreadableFiles),
    interaction: readGroup('interaction', INTERACTION_FILE_NAMES, missingFiles, unreadableFiles),
    levels: readGroup('levels', LEVEL_FILE_NAMES, missingFiles, unreadableFiles),
  };
  return { bundle, missingFiles, unreadableFiles };
}
