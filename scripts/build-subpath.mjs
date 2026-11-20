#!/usr/bin/env node
/**
 * Windows 安全的子路径构建/预览入口。
 * 不依赖 POSIX 的 `VAR=value cmd` 写法：base 由本脚本注入 Vite API。
 *
 *   node scripts/build-subpath.mjs build    [--base=/demo/]
 *   node scripts/build-subpath.mjs preview  [--base=/demo/]
 *
 * 未显式给 --base 时依次回退到 GAME_BASE 环境变量、/demo/。
 */
import process from 'node:process';
import { build, preview } from 'vite';

const DEFAULT_BASE = '/demo/';

function normalizeBase(raw) {
  let base = raw;
  if (!base.startsWith('/')) base = `/${base}`;
  if (!base.endsWith('/')) base = `${base}/`;
  return base;
}

function readBase(argv) {
  for (const arg of argv) {
    const match = /^--base=(.+)$/.exec(arg);
    if (match?.[1]) return normalizeBase(match[1]);
  }
  return normalizeBase(process.env.GAME_BASE || DEFAULT_BASE);
}

const mode = process.argv[2];
const base = readBase(process.argv.slice(3));

if (mode !== 'build' && mode !== 'preview') {
  console.error('用法: node scripts/build-subpath.mjs <build|preview> [--base=/demo/]');
  process.exit(2);
}

if (mode === 'build') {
  await build({ base });
  console.log(`\n构建完成，base=${base}`);
  console.log(`接着运行: node scripts/build-subpath.mjs preview --base=${base}`);
} else {
  const server = await preview({ base });
  const address = server.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : server.config.preview.port;
  console.log(`\n子路径预览: http://localhost:${port}${base}`);
  console.log(`（产物 base=${base}；若用错 base 打开会白屏）`);
}
