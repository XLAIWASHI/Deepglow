import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFromDesign,
  DELIVERY_OWNED_ASSET_FILES,
  renderAcceptanceDoc,
  renderRulesMatrixFixture,
  type DesignDump,
} from '../../src/config/buildFromDesign';

const HERE = dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = resolve(HERE, '../..');
const DUMP_PATH = resolve(PROJECT_ROOT, 'temp/xlsx_dump.json');

function writeText(relativePath: string, content: string): void {
  const target = resolve(PROJECT_ROOT, relativePath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content, 'utf8');
}

export function buildDataFromDump(dump: DesignDump): { files: number; preserved: number } {
  const built = buildFromDesign(dump);
  const preserved = new Set(DELIVERY_OWNED_ASSET_FILES);
  let files = 0;
  let skipped = 0;
  for (const [relativePath, data] of Object.entries(built.files)) {
    if (preserved.has(relativePath)) {
      skipped += 1;
      continue;
    }
    writeText(relativePath, `${JSON.stringify(data, null, 2)}\n`);
    files += 1;
  }
  writeText('docs/验收追踪.md', renderAcceptanceDoc(built.acceptance));
  const rules = built.files['src/data/interaction/rules.json'];
  writeText(
    'tests/fixtures/rulesMatrix.generated.ts',
    renderRulesMatrixFixture(built.matrix, built.acceptance, rules?.entries ?? []),
  );
  return { files, preserved: skipped };
}

export function runDataBuild(): { files: number; preserved: number } {
  const dump = JSON.parse(readFileSync(DUMP_PATH, 'utf8')) as DesignDump;
  return buildDataFromDump(dump);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = runDataBuild();
  console.log(`generated ${result.files} data files from ${DUMP_PATH}（交付包 assets 保留 ${result.preserved} 个）`);
}