#!/usr/bin/env node
// lint-chunks — chạy eslint theo chunk, mỗi chunk một tiến trình
// heap 4096MB. Lint toàn repo một tiến trình (heap 6144MB) OOM trên
// CI khi repo lớn dần (P6.3.11 gate: check job đỏ 3 lần liên tiếp
// "JavaScript heap out of memory" ở bước pnpm lint, trong khi lint
// từng chunk 0 error). Chunk phủ toàn bộ file eslint . từng quét:
// apps, packages, scripts, bench, tests và config gốc. Lỗi chunk
// nào cũng làm exit khác 0; chạy hết mọi chunk để thấy đủ lỗi.

import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const eslintBin = join(root, 'node_modules', 'eslint', 'bin', 'eslint.js');

const CHUNKS = [
  [
    'packages/analysis',
    'packages/report',
    'packages/schemas',
    'packages/alarms',
    // Gate P6.5.1: packs (mới) + training (P6.4.6) từng vắng chunk —
    // lint toàn repo/CI không phủ hai package này.
    'packages/packs',
    'packages/training',
    // P6.5.2: process mới — lint chunk phủ từ đầu.
    'packages/process',
    // P6.6.1: twin mới — lint chunk phủ từ đầu.
    'packages/twin',
    // P8.0a: signals mới — lint chunk phủ từ đầu.
    'packages/signals',
  ],
  ['apps/server', 'apps/cli'],
  ['apps/web'],
  ['packages/kernel', 'packages/runtime-iec', 'packages/plant', 'packages/testing'],
  [
    'packages/comms',
    'packages/hmi',
    'packages/importers',
    'packages/project',
    'packages/vendor-siemens',
    'packages/store',
    'packages/fat',
    'packages/expr',
    'packages/test-utils',
  ],
  [
    'scripts',
    'bench',
    'tests',
    'eslint.config.js',
    'playwright.config.ts',
    'vitest.config.ts',
    'vitest.integration.config.ts',
    'vitest.workspace.ts',
    '.dependency-cruiser.cjs',
  ],
];

let failed = 0;
for (const chunk of CHUNKS) {
  console.log(`lint-chunks: eslint ${chunk.join(' ')}`);
  const result = spawnSync(process.execPath, [eslintBin, ...chunk], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=4096' },
  });
  if (result.error !== undefined) {
    console.error(`lint-chunks: không chạy được eslint: ${result.error.message}`);
    failed += 1;
  } else if (result.status !== 0) {
    console.error(`lint-chunks: chunk [${chunk.join(' ')}] exit ${String(result.status)}`);
    failed += 1;
  }
}
if (failed > 0) {
  console.error(`lint-chunks: ${String(failed)}/${String(CHUNKS.length)} chunk đỏ`);
  process.exit(1);
}
console.log(`lint-chunks: ${String(CHUNKS.length)}/${String(CHUNKS.length)} chunk xanh`);
