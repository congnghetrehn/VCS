// Bundle ESM cho @vcs/server (M0 §3.2, `pnpm build`).
// Bundle cả package workspace @vcs/* (noExternal) để dist chạy độc lập;
// node_modules ngoài (fastify, pino, ws) giữ external.
import { defineConfig } from 'tsup';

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
});
