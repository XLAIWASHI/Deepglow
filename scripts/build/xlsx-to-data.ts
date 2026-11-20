import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFromDesign,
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

export function buildDataFromDump(dump: DesignDump): { files: number } {
  const built = buildFromDesign(dump);
  for (const [relativePath, data] of Object.entries(built.files)) {
    writeText(relativePath, `${JSON.stringify(data, null, 2)}\n`);
  }
  writeText('docs/验收追踪.md', renderAcceptanceDoc(built.acceptance));
  const rules = built.files['src/data/interaction/rules.json'];
  writeText(
    'tests/fixtures/rulesMatrix.generated.ts',
    renderRulesMatrixFixture(built.matrix, built.acceptance, rules?.entries ?? []),
  );
  return { files: Object.keys(built.files).length };
}

export function runDataBuild(): { files: number } {
  const dump = JSON.parse(readFileSync(DUMP_PATH, 'utf8')) as DesignDump;
  return buildDataFromDump(dump);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = runDataBuild();
  console.log(`generated ${result.files} data files from ${DUMP_PATH}`);
}