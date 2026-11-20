import type { DataBundle, Report } from '../../src/config/validate';
import { Validator } from '../../src/config/validate';
import {
  ASSETS_FILE_NAMES,
  GAMEPLAY_FILE_NAMES,
  INTERACTION_FILE_NAMES,
  LEVEL_FILE_NAMES,
} from '../../src/config/dataFiles';
import { SCHEMA_VERSION } from '../../src/types/common';

export type Group = 'assets' | 'gameplay' | 'interaction' | 'levels';

const GROUP_NAMES: Record<Group, readonly string[]> = {
  assets: ASSETS_FILE_NAMES,
  gameplay: GAMEPLAY_FILE_NAMES,
  interaction: INTERACTION_FILE_NAMES,
  levels: LEVEL_FILE_NAMES,
};

export type Entries = Record<string, Record<string, unknown>[]>;

function emptyGroup(group: Group): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const name of GROUP_NAMES[group]) {
    result[name] = { schema_version: SCHEMA_VERSION, entries: [] };
  }
  return result;
}

/**
 * 以组为单位覆盖：只往指定文件里塞条目，其余文件保持空 entries。
 * 断言一律用"包含某条错误"，不假设空文件不会产生别的告警。
 */
export function bundleWith(overrides: Partial<Record<Group, Entries>> = {}): DataBundle {
  const bundle = {
    assets: emptyGroup('assets'),
    gameplay: emptyGroup('gameplay'),
    interaction: emptyGroup('interaction'),
    levels: emptyGroup('levels'),
  };
  for (const [group, files] of Object.entries(overrides) as [Group, Entries][]) {
    for (const [name, entries] of Object.entries(files)) {
      bundle[group][name] = { schema_version: SCHEMA_VERSION, entries };
    }
  }
  return bundle;
}

export function fileLabel(group: Group, name: string): string {
  return `src/data/${group}/${name}.json`;
}

export function imageEntry(
  id: string,
  relativePath: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    kind: 'image',
    path: relativePath,
    frame_size: { width: 16, height: 16 },
    anchor: { x: 0.5, y: 1 },
    certainty: 'suggested',
    tbd_refs: [],
    notes: '单测条目',
    ...overrides,
  };
}

export interface RunOptions {
  strictAssets?: boolean;
  existingAssets?: string[];
}

export function runBundle(bundle: DataBundle, options: RunOptions = {}) {
  const existing = new Set(options.existingAssets ?? []);
  const validator = new Validator(bundle, {
    strictAssets: options.strictAssets ?? false,
    assetExists: (relativePath) => existing.has(relativePath),
  });
  return { validator, report: validator.run() };
}

/** 命中"某文件的某字段产生包含该片段的错误"即通过。 */
export function hasError(
  report: Report,
  file: string,
  pathFragment: string,
  messageFragment: string,
): boolean {
  return report.issues.some(
    (issue) =>
      issue.level === 'error' &&
      issue.file === file &&
      issue.path.includes(pathFragment) &&
      issue.message.includes(messageFragment),
  );
}
