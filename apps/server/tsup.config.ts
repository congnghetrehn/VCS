// Bundle ESM cho @vcs/server (M0 §3.2, `pnpm build`).
// Bundle cả package workspace @vcs/* (noExternal) để dist chạy độc lập;
// node_modules ngoài (fastify, pino, ws) giữ external.
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'tsup';

// Asset runtime của @vcs/testing đọc qua import.meta.url (std/macros.yaml
// của DSL loader, i18n báo cáo): bundle dist phải mang theo đúng đường
// tương đối ./std + ./i18n cạnh file bundle/chunk, không thì verify
// preview / test / report từ dist chết ENOENT (gate P6.3.1).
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
  entry: ['src/index.ts', 'src/main.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: false,
  // yaml (dep của @vcs/schemas) dùng require('process') động — esbuild
  // __require trong bundle ESM ném lỗi, shims không sửa được; để yaml
  // external, runtime resolve từ node_modules của app (khai báo dep trực
  // tiếp ở package.json).
  // proper-lockfile: optional peer của @ster5/global-mutex (dep của
  // node-opcua, kéo vào qua @vcs/comms) — chỉ được import động trong
  // try/catch, KHÔNG có trong node_modules vì không package nào khai báo
  // nó; esbuild không resolve được import động này ở bundle-time (CI #483:
  // `Could not resolve "proper-lockfile"`) nên phải để external. Runtime:
  // import thất bại → global-mutex tự rơi về native lock provider — đúng
  // hành vi bộ test đang chạy (xem docs/open-questions.md/OQ-414 điểm 24).
  // exceljs (dep của @vcs/importers) + node-opcua/-crypto (dep của
  // @vcs/comms): cây CJS dùng require động (exceljs → require('crypto'),
  // sshpk trong cây node-opcua → require('assert')) — bundle ESM crash
  // lúc load module (docs/open-questions.md/OQ-405, OQ-414 điểm 24).
  // External như yaml; runtime resolve từ node_modules của app (khai
  // báo dep trực tiếp cùng version ở package.json).
  external: ['yaml', 'proper-lockfile', 'exceljs', 'node-opcua', 'node-opcua-crypto', 'better-sqlite3', 'chokidar', 'yazl', 'yauzl'],
  noExternal: [/^@vcs\//],
  esbuildPlugins: [copyTestingAssets],
});
