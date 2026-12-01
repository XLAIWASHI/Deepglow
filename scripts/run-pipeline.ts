import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { PROJECT_ROOT, runDataBuild } from './build/xlsx-to-data';

function runExporter(): void {
  const script = resolve(PROJECT_ROOT, 'scripts/export-xlsx-dump.py');
  const candidates = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
  let lastError = '';
  for (const executable of candidates) {
    const result = spawnSync(executable, [script], {
      cwd: PROJECT_ROOT,
      stdio: 'inherit',
      shell: false,
    });
    if (result.error) {
      lastError = result.error.message;
      continue;
    }
    if (result.status !== 0) {
      throw new Error(`xlsx 导出器退出码 ${String(result.status)}`);
    }
    return;
  }
  throw new Error(`无法启动 Python 导出器：${lastError}`);
}

runExporter();
const result = runDataBuild();
console.log(`data pipeline ok: ${result.files} files（交付包 assets 保留 ${result.preserved} 个）, docs/验收追踪.md, tests/fixtures/rulesMatrix.generated.ts`);