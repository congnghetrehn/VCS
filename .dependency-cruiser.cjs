// dependency-cruiser — ép đồ thị phụ thuộc M0 §3.5 + AMENDMENTS B7.
// apps/web chỉ được import schemas, expr, hmi. Package không import app.
// Import xuyên package chỉ qua `exports` (index.ts) — xem ghi chú cuối file.
const PKG = (name) => `^packages/${name}/src`;
const ALLOWED = (...names) => `^packages/(${names.join('|')})/src`;

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    // Không package nào được import code của app.
    {
      name: 'no-package-to-app',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    // Đồ thị M0 §3.5 + B7 (mỗi rule: package này chỉ được import các package liệt kê).
    {
      // schemas không import package khác; import nội bộ trong schemas được phép
      // (P0.2: rule cũ cấm cả import nội bộ nên mọi file schemas đều vi phạm).
      name: 'schemas-standalone',
      severity: 'error',
      from: { path: PKG('schemas') },
      to: { path: '^packages/', pathNot: PKG('schemas') },
    },
    {
      name: 'kernel-deps',
      severity: 'error',
      from: { path: PKG('kernel') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'kernel') },
    },
    {
      name: 'project-deps',
      severity: 'error',
      from: { path: PKG('project') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'project') },
    },
    {
      name: 'test-utils-deps',
      severity: 'error',
      from: { path: PKG('test-utils') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'kernel', 'test-utils') },
    },
    {
      name: 'runtime-iec-deps',
      severity: 'error',
      from: { path: PKG('runtime-iec') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'kernel', 'runtime-iec') },
    },
    {
      name: 'vendor-siemens-deps',
      severity: 'error',
      from: { path: PKG('vendor-siemens') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'runtime-iec', 'vendor-siemens') },
    },
    {
      name: 'plant-deps',
      severity: 'error',
      from: { path: PKG('plant') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'kernel', 'plant') },
    },
    {
      name: 'importers-deps',
      severity: 'error',
      from: { path: PKG('importers') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'plant', 'importers') },
    },
    {
      name: 'comms-deps',
      severity: 'error',
      from: { path: PKG('comms') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'kernel', 'comms') },
    },
    {
      name: 'testing-deps',
      severity: 'error',
      from: { path: PKG('testing') },
      to: {
        path: '^packages/',
        pathNot: ALLOWED('schemas', 'kernel', 'plant', 'runtime-iec', 'importers', 'testing', 'expr'),
      },
    },
    {
      name: 'expr-deps',
      severity: 'error',
      from: { path: PKG('expr') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'expr') },
    },
    {
      name: 'hmi-deps',
      severity: 'error',
      from: { path: PKG('hmi') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'expr', 'hmi') },
    },
    {
      // M6 §3.1 (P6.0.2): store -> schemas.
      name: 'store-deps',
      severity: 'error',
      from: { path: PKG('store') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'store') },
    },
    {
      // M6 §3.1 (P6.1.1): analysis -> schemas, expr (kernel/plant không cần).
      name: 'analysis-deps',
      severity: 'error',
      from: { path: PKG('analysis') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'expr', 'analysis') },
    },
    {
      // M6 §3.1 (P6.3.7): fat -> schemas (testing types không cần ở lõi).
      name: 'fat-deps',
      severity: 'error',
      from: { path: PKG('fat') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'fat') },
    },
    {
      // M6 §9.11 (P6.3.9): report -> schemas, fat (content hash ký lite).
      name: 'report-deps',
      severity: 'error',
      from: { path: PKG('report') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'fat', 'report') },
    },
    {
      // M6 §3.1 (P6.4.1): alarms -> schemas, kernel, expr.
      name: 'alarms-deps',
      severity: 'error',
      from: { path: PKG('alarms') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'kernel', 'expr', 'alarms') },
    },
    {
      // M6 §3.1 (P6.4.6): training -> schemas (expr/testing types không cần ở lõi chấm điểm).
      name: 'training-deps',
      severity: 'error',
      from: { path: PKG('training') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'training') },
    },
    {
      // M6 §3.1 (P6.5.1): packs -> schemas (SVG sanitizer @vcs/hmi
      // tiêm từ host server/CLI, không import trực tiếp).
      name: 'packs-deps',
      severity: 'error',
      from: { path: PKG('packs') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'packs') },
    },
    {
      // M6 §3.1 (P6.5.2): process -> schemas, expr (kernel không cần;
      // validator pack tiêm từ host server/CLI vào @vcs/packs).
      name: 'process-deps',
      severity: 'error',
      from: { path: PKG('process') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'expr', 'process') },
    },
    {
      // M6 §3.1/§12 (P6.6.1): twin -> schemas (expr chưa cần ở nền
      // read-only; three.js chỉ ở apps/web chunk lazy, validator pack
      // tiêm từ host server/CLI vào @vcs/packs).
      name: 'twin-deps',
      severity: 'error',
      from: { path: PKG('twin') },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'twin') },
    },
    // apps/web chỉ import schemas, expr, hmi (M0 §3.5 + B7).
    {
      name: 'web-deps',
      severity: 'error',
      from: { path: '^apps/web/src' },
      to: { path: '^packages/', pathNot: ALLOWED('schemas', 'expr', 'hmi') },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.base.json' },
    // P1.7: build output (apps/web/dist — chunk Monaco có circular import
    // nội bộ do bundler sinh) không phải source, không quét. Trước P1.7
    // dist cũ (React) không có cycle nên không lộ; Monaco lộ 132 lỗi giả.
    exclude: { path: '(\\.test\\.(ts|tsx)$|/tests/|node_modules|/dist/)' },
    moduleSystems: ['cjs', 'es6', 'tsd'],
  },
};
// Ghi chú (OQ-006, đã đóng 2026-12-17 T-OQ-008): quy tắc "chỉ import qua
// exports, cấm import file nội bộ xuyên package" ép bằng check-cheats
// (rule deep-cross-package-import quét đường dẫn nguồn thô), vì
// dependency-cruiser chỉ thấy đường dẫn đã resolve.