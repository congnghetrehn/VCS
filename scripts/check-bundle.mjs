#!/usr/bin/env node
// check-bundle — ngân sách bundle shell (P6.0.4, M6 §16): JS+CSS khởi
// tạo (asset tham chiếu từ dist/index.html) ≤ 350 KB gzip; Monaco/
// chart nạp lười không tính. Chunk 3D twin (P6.6.1 Q1=A, Three.js
// offline) có trần riêng 200 KB gzip (đo 2026-12-24: 156,3 KB) và
// CẤM lọt index.html — chỉ tải khi mở màn twin có scene. Đỏ khi
// vượt, thiếu dist, hoặc thiếu chunk twin-scene (three lọt shell).
// Chạy: node scripts/check-bundle.mjs [--dist <dir>] [--budget-kb <n>]

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
function argValue(name) {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined;
}
const DIST = resolve(argValue('--dist') ?? join(scriptDir, '..', 'apps', 'web', 'dist'));
const BUDGET_BYTES = Number(argValue('--budget-kb') ?? '350') * 1024;

const indexPath = join(DIST, 'index.html');
if (!existsSync(indexPath)) {
  console.error(
    `check-bundle: thiếu ${indexPath} — chạy pnpm build trước (hướng sửa: build web rồi kiểm lại).`,
  );
  process.exit(1);
}

const html = readFileSync(indexPath, 'utf8');
const assets = new Set();
for (const m of html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)) {
  assets.add(m[1].replace(/^\//, ''));
}
if (assets.size === 0) {
  console.error('check-bundle: index.html không tham chiếu JS/CSS nào — build hỏng?');
  process.exit(1);
}

let totalGzip = 0;
for (const asset of [...assets].sort()) {
  const abs = join(DIST, asset);
  if (!existsSync(abs)) {
    console.error(`check-bundle: asset ${asset} trong index.html không tồn tại trên đĩa.`);
    process.exit(1);
  }
  const raw = readFileSync(abs);
  const gz = gzipSync(raw).length;
  totalGzip += gz;
  console.log(
    `  ${asset}: ${(statSync(abs).size / 1024).toFixed(1)} KB raw, ${(gz / 1024).toFixed(1)} KB gzip`,
  );
}
console.log(
  `check-bundle: index JS+CSS ${(totalGzip / 1024).toFixed(1)} KB gzip / ngân sách ${(BUDGET_BYTES / 1024).toFixed(0)} KB`,
);
if (totalGzip > BUDGET_BYTES) {
  console.error(
    'check-bundle: VƯỢT ngân sách — code-split phần nặng (Monaco/chart/3D nạp lười), cấm import * lucide.',
  );
  process.exit(1);
}
// Chunk 3D twin: tồn tại, lazy thật (không trong index.html), trần riêng.
const TWIN_CHUNK_BUDGET_BYTES = 200 * 1024;
const assetsDir = join(DIST, 'assets');
const twinChunks = existsSync(assetsDir)
  ? readdirSync(assetsDir).filter((f) => /^twin-scene-.*\.js$/.test(f))
  : [];
if (twinChunks.length === 0) {
  console.error(
    'check-bundle: thiếu chunk twin-scene-*.js — Three.js phải tách chunk lazy (P6.6.1 Q1), kiểm dynamic import twin-scene.',
  );
  process.exit(1);
}
for (const chunk of twinChunks) {
  if ([...assets].some((a) => a.endsWith(chunk))) {
    console.error(
      `check-bundle: chunk 3D ${chunk} lọt index.html — shell không được tải Three.js, twin-scene chỉ dynamic import khi mở màn twin.`,
    );
    process.exit(1);
  }
  const raw = readFileSync(join(assetsDir, chunk));
  const gz = gzipSync(raw).length;
  console.log(
    `  assets/${chunk} (3D lazy): ${(raw.length / 1024).toFixed(1)} KB raw, ${(gz / 1024).toFixed(1)} KB gzip / trần ${(TWIN_CHUNK_BUDGET_BYTES / 1024).toFixed(0)} KB`,
  );
  if (gz > TWIN_CHUNK_BUDGET_BYTES) {
    console.error(
      'check-bundle: chunk 3D VƯỢT trần riêng — tree-shake/import hẹp three addons, không nới trần lặng lẽ (ADR-0016).',
    );
    process.exit(1);
  }
}
console.log('check-bundle: ĐẠT');
