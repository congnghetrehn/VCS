import { defineConfig, defaultExclude } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts', 'scripts/**/*.test.ts'],
    // P4.1 (M4 §13.2): test tích hợp chạy riêng bằng `pnpm test:integration`,
    // không chạy trong `pnpm test`.
    exclude: [...defaultExclude, 'tests/integration/**'],
    environment: 'node',
    passWithNoTests: true,
    // Gate P6.3.4 (2026-12-21): test server nặng (khởi động Fastify +
    // dự án thật) vượt trần mặc định 5s trên Windows CI dưới tải song
    // song — 4 lượt dispatch đỏ 4 nạn nhân khác nhau (topology/
    // design-review/run-events/jobs, ngoài diff phase), rerun riêng
    // xanh. Trần 30s chỉ nới thời gian chờ, không đổi kỳ vọng/ngưỡng;
    // test treo thật vẫn đỏ sau 30s.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['packages/*/src/**/*.ts', 'apps/*/src/**/*.ts'],
      exclude: ['**/*.test.ts'],
      // Ngưỡng dòng theo M0 §13 (chỉ 3 package có ngưỡng; các package/app
      // khác vẫn đo và in báo cáo nhưng không chặn gate). Vitest 4 hỗ trợ
      // ngưỡng theo glob (key không phải lines/functions/... là glob).
      thresholds: {
        'packages/kernel/src/**': { lines: 85 },
        'packages/schemas/src/**': { lines: 85 },
        'packages/project/src/**': { lines: 80 },
        // P1.1, OQ-088: 2 package mới, bằng kernel/schemas.
        'packages/runtime-iec/src/**': { lines: 85 },
        'packages/vendor-siemens/src/**': { lines: 85 },
        // P3.1, OQ-406: package testing mới, bằng kernel/schemas.
        'packages/testing/src/**': { lines: 85 },
        // P4.1, AMENDMENTS B6: package expr tách từ testing, bằng kernel/schemas.
        'packages/expr/src/**': { lines: 85 },
        // P2.1, OQ-251: package plant mới, bằng kernel/schemas.
        'packages/plant/src/**': { lines: 85 },
        // P2.5, §29: package importers mới, bằng kernel/schemas.
        'packages/importers/src/**': { lines: 85 },
        // P4.2, §13.1: package comms mới, bằng kernel/schemas.
        'packages/comms/src/**': { lines: 85 },
        // P4.7, §13.1: package hmi mới, bằng kernel/schemas.
        'packages/hmi/src/**': { lines: 85 },
        // P6.0.2, M6 §15.1: package store mới, bằng kernel/schemas.
        'packages/store/src/**': { lines: 85 },
        // P6.1.1, M6 §15.1: package analysis mới, bằng kernel/schemas.
        'packages/analysis/src/**': { lines: 85 },
      },
    },
  },
});
