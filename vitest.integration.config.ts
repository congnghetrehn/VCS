// Vitest cho test tích hợp (M4 §13.2, P4.1) — project riêng, KHÔNG nằm
// trong vitest.workspace.ts nên `pnpm test` không chạy nó (mặc định TẮT);
// chạy tường minh bằng `pnpm test:integration`. Test mạng dùng cổng do OS
// cấp (port: 0), waitFor với timeout rộng, không phụ thuộc thời gian chính xác.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/integration/**/*.test.ts'],
    environment: 'node',
    passWithNoTests: true,
    coverage: {
      enabled: false,
    },
  },
});
