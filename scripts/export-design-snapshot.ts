import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 生成 tests/fixtures/designRows.generated.ts —— 单测用的设计表快照。
 *
 * 输入是 物品清单.xlsx 的逐格 JSON 导出（temp/xlsx_dump.json，temp/ 不入库）。
 * 之所以不让单测直接读 xlsx：那会把 SheetJS 变成测试期依赖，而运行时只允许读 src/data/。
 * xlsx 与本快照的一致性由计划 step 5 的防漂移检查负责。
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DUMP_PATH = join(ROOT, 'temp', 'xlsx_dump.json');
const OUTPUT_PATH = join(ROOT, 'tests', 'fixtures', 'designRows.generated.ts');

const ITEM_SHEET = '道具总表';
const PHYSICAL_SHEET = '物理属性';
const ELEMENTAL_SHEET = '元素与能力';

type Row = (string | number | null | undefined)[];
type Sheet = Record<string, Row[]>;

function toCell(value: Row[number]): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

/** 把数组行还原成 表头→原文 的字典，缺格补空串，保持逐格可空。 */
function toNamedRows(rows: Row[]): { id: string; cells: Record<string, string> }[] {
  const header = rows[0] ?? [];
  const columns = header.map((cell, index) => [toCell(cell), index] as const);
  return rows.slice(1).map((row) => {
    const cells: Record<string, string> = {};
    for (const [name, index] of columns) {
      if (name.length === 0) continue;
      cells[name] = toCell(row[index]);
    }
    return { id: cells['ID'] ?? '', cells };
  });
}

function literal(value: unknown): string {
  return JSON.stringify(value);
}

function emitSheet(name: string, rows: { id: string; cells: Record<string, string> }[]): string {
  const body = rows
    .filter((row) => row.id.length > 0)
    .map((row) => `  { id: ${literal(row.id)}, cells: ${literal(row.cells)} },`)
    .join('\n');
  return `export const ${name}: DesignRowSnapshot[] = [\n${body}\n];\n`;
}

function main(): number {
  if (!existsSync(DUMP_PATH)) {
    console.error(
      `缺少设计表导出 ${DUMP_PATH}；先从 物品清单.xlsx 逐格导出 JSON 再运行本脚本。`,
    );
    return 1;
  }
  const dump = JSON.parse(readFileSync(DUMP_PATH, 'utf8')) as Sheet;
  for (const sheet of [ITEM_SHEET, PHYSICAL_SHEET, ELEMENTAL_SHEET]) {
    if (!dump[sheet]) {
      console.error(`设计表导出里没有工作表「${sheet}」。`);
      return 1;
    }
  }

  const file = `import type { DesignRowSnapshot } from './design-snapshot';

/**
 * 由 scripts/export-design-snapshot.ts 从 物品清单.xlsx（经 temp/xlsx_dump.json）生成，
 * 请勿手改：本文件是设计表原文快照，测试断言全部以它为准。
 */
${emitSheet('ITEM_ROWS', toNamedRows(dump[ITEM_SHEET] ?? []))}
${emitSheet('PHYSICAL_ROWS', toNamedRows(dump[PHYSICAL_SHEET] ?? []))}
${emitSheet('ELEMENTAL_ROWS', toNamedRows(dump[ELEMENTAL_SHEET] ?? []))}
export const DESIGN_ROW_SHEETS = {
  '${ITEM_SHEET}': ITEM_ROWS,
  '${PHYSICAL_SHEET}': PHYSICAL_ROWS,
  '${ELEMENTAL_SHEET}': ELEMENTAL_ROWS,
} as const;
`;

  writeFileSync(OUTPUT_PATH, file, 'utf8');
  const counts = [ITEM_SHEET, PHYSICAL_SHEET, ELEMENTAL_SHEET]
    .map((sheet) => `${sheet} ${toNamedRows(dump[sheet] ?? []).filter((r) => r.id).length} 行`)
    .join('，');
  console.log(`已生成 ${OUTPUT_PATH}（${counts}）。`);
  return 0;
}

process.exitCode = main();
