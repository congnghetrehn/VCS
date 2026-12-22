#!/usr/bin/env node
// check-ui-tokens — cấm màu hard-code ngoài file token (P6.7.0 Q1,
// docs/specs/M6-webapp-spec.md/§5.3). Quét apps/web/src/**/*.{ts,tsx}
// (trừ *.test.*):
//   - hex/rgb()/hsl() ở mọi nơi trừ file token (index.css,
//     ui/tokens.ts) và ngoại lệ khai dưới đây kèm lý do;
//   - lớp palette Tailwind (bg-red-500, text-emerald-700…) trong
//     shell/views/ui/help — vùng áp component chuẩn P6.7.0. Màn
//     legacy (components/, LegacyApp.tsx) chưa áp component mới nên
//     ngoài phạm vi quét palette; dọn khi module thật thay thế
//     (docs/open-questions.md/OQ-613).
// Asset tĩnh ngoài src (PWA manifest/icon/offline.html) không quét:
// offline.html đứng độc lập không nạp bundle CSS, manifest/icon cần
// màu cố định theo chuẩn PWA.
// Chạy: node scripts/check-ui-tokens.mjs [--root <dir>]
// Exit 0 khi sạch; exit 1 + danh sách vị trí/hướng sửa.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
function argValue(name) {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined;
}
const ROOT = resolve(argValue('--root') ?? join(scriptDir, '..'));
const SRC = join(ROOT, 'apps', 'web', 'src');

/** File token được chứa giá trị màu thô. */
const TOKEN_FILES = new Set(['apps/web/src/index.css', 'apps/web/src/ui/tokens.ts']);

/** Ngoại lệ hex kèm lý do — thêm mục mới phải ghi lý do cụ thể. */
const HEX_EXCEPTIONS = [
  {
    file: 'apps/web/src/components/HmiDesigner.tsx',
    reason: 'fallback var(--hmi-bg, #fff) cho widget HMI legacy khi token chưa áp',
  },
];

/** Thư mục áp component chuẩn: cấm thêm lớp palette Tailwind. */
const PALETTE_DIRS = ['shell', 'views', 'ui', 'help'];

const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;
const FUNC_RE = /\b(?:rgb|rgba|hsl|hsla)\s*\(/g;
const PALETTE_RE =
  /\b(?:bg|text|border|ring|fill|stroke|outline|from|to|via|divide|placeholder|caret|accent|decoration|shadow)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|black|white)(?:-[0-9]+)?\b/g;

function listFiles(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(path));
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
      out.push(path);
    }
  }
  return out.sort();
}

/** Bỏ comment để mã issue (React #185) trong comment không bị quét nhầm. */
function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .split('\n')
    .map((line) => {
      const idx = line.indexOf('//');
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join('\n');
}

const errors = [];
let scanned = 0;
for (const file of listFiles(SRC)) {
  const rel = relative(ROOT, file).split(sep).join('/');
  if (TOKEN_FILES.has(rel)) continue;
  scanned += 1;
  const text = stripComments(readFileSync(file, 'utf8'));
  const lines = text.split('\n');
  const hexException = HEX_EXCEPTIONS.find((e) => e.file === rel);
  const inPaletteDir = PALETTE_DIRS.some((d) => rel.startsWith(`apps/web/src/${d}/`));
  lines.forEach((line, i) => {
    if (hexException === undefined) {
      for (const m of line.matchAll(HEX_RE)) {
        errors.push(
          `LỆCH: màu hex ${m[0]} | vị trí: ${rel}:${i + 1} | hướng sửa: dùng token --vcs-* (index.css) hoặc ui/tokens.ts, ngoại lệ phải khai kèm lý do trong scripts/check-ui-tokens.mjs`,
        );
      }
      for (const m of line.matchAll(FUNC_RE)) {
        errors.push(
          `LỆCH: màu ${m[0]}…) | vị trí: ${rel}:${i + 1} | hướng sửa: dùng token --vcs-* (index.css) hoặc ui/tokens.ts`,
        );
      }
    }
    if (inPaletteDir) {
      for (const m of line.matchAll(PALETTE_RE)) {
        errors.push(
          `LỆCH: lớp palette ${m[0]} | vị trí: ${rel}:${i + 1} | hướng sửa: dùng utility token (bg-panel/text-ink/bg-notice-*/bg-status-*/bg-action-*)`,
        );
      }
    }
  });
}

if (errors.length > 0) {
  for (const e of errors) console.error(e);
  console.error(`check-ui-tokens: ĐỎ ${errors.length} chỗ hard-code (${scanned} file đã quét)`);
  process.exit(1);
}
console.log(
  `check-ui-tokens: ĐẠT ${scanned} file, không màu hard-code ngoài file token/ngoại lệ đã khai`,
);
