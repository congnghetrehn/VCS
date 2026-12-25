// Bundle ESM cho @vcs/cli (M0 §3.2, `pnpm build`).
// Bundle cả package workspace @vcs/* (noExternal) để dist chạy độc lập;
// node_modules ngoài (commander) giữ external.
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'tsup';

// Asset runtime của @vcs/testing đọc qua import.meta.url (std/macros.yaml
// của DSL loader, i18n báo cáo): bundle dist phải mang theo đúng đường
// tương đối ./std + ./i18n cạnh file bundle, không thì verify preview /
// vcs test / report từ dist chết ENOENT (gate P6.3.1 bắt bằng CLI dist).
const here = dirname(fileURLToPath(import.meta.url));
const copyTestingAssets = {
  name: 'copy-testing-assets',
  setup(build: { onEnd: (cb: () => void) => void }): void {
    build.onEnd(() => {
      const assets: [string, string][] = [
        ['packages/testing/src/dsl/std/macros.yaml', 'std/macros.yaml'],
        ['packages/testing/src/report/i18n/vi.json', 'i18n/vi.json'],
        ['packages/testing/src/report/i18n/en.json', 'i18n/en.json'],
      ];
      for (const [src, dest] of assets) {
        const absDest = join(here, 'dist', ...dest.split('/'));
        mkdirSync(dirname(absDest), { recursive: true });
        cpSync(join(here, '..', '..', ...src.split('/')), absDest);
      }
    });
  },
};

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: false,
  // yaml (dep của @vcs/schemas) dùng require('process') động — esbuild
  // __require trong bundle ESM ném lỗi, shims không sửa được; để yaml
  // external, runtime resolve từ node_modules của app (khai báo dep trực
  // tiếp ở package.json). fastify/@fastify/*/pino cũng external: chúng là
  // dep của @vcs/server (được bundle qua noExternal), không phải dep trực
  // tiếp của CLI nên tsup sẽ bundle cả cây fastify (avvio require động).
  // proper-lockfile: optional peer của @ster5/global-mutex (dep của
  // node-opcua, kéo vào qua @vcs/comms) — import động trong try/catch,
  // không có trong node_modules; esbuild không resolve được ở bundle-time
  // (xem apps/server/tsup.config.ts + docs/open-questions.md/OQ-414
  // điểm 24). Runtime: import thất bại → global-mutex rơi về native
  // lock provider — đúng hành vi bộ test đang chạy.
  // exceljs + node-opcua/-crypto external cùng lý do bundle crash
  // dynamic-require như apps/server/tsup.config.ts (OQ-405/OQ-414-24);
  // dep trực tiếp cùng version ở package.json của CLI.
  external: [
    'yaml',
    'fastify',
    '@fastify/websocket',
    '@fastify/static',
    'pino',
    'proper-lockfile',
    'exceljs',
    'node-opcua',
    'node-opcua-crypto',
    // better-sqlite3: native (dep của @vcs/store) — không bundle được,
    // external + dep trực tiếp cùng version (P6.0.2 Q1).
    'better-sqlite3',
    'chokidar',
    // yazl/yauzl: CJS của gói dự án P6.0.5 — external + dep trực tiếp.
    'yazl',
    'yauzl',
  ],
  noExternal: [/^@vcs\//],
  esbuildPlugins: [copyTestingAssets],
});
