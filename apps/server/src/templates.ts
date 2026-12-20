// Template IO list chuẩn — @vcs/server (§35).
// File mẫu sống ở `templates/` gốc repo; server phục vụ nó qua
// GET /api/v1/import/template (import-routes.ts). Độ sâu từ file chạy tới
// gốc repo khác nhau giữa dev (tsx: apps/server/src, 3 cấp) và bản build
// (tsup bundle: apps/server/dist, 2 cấp) nên resolve bằng walk-up: đi
// ngược từ thư mục cho trước tới khi gặp `templates/<TEMPLATE_FILENAME>`.

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Tên file template IO list chuẩn (bản duy nhất được phục vụ). */
export const TEMPLATE_FILENAME = 'io-list-template.xlsx';

/** Content-Type của file .xlsx (theo chuẩn OOXML). */
export const TEMPLATE_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Số cấp tối đa đi ngược khi tìm gốc repo (đủ cho src/ lẫn dist/). */
const MAX_WALK_UP = 8;

/**
 * Tìm thư mục `templates/` chứa file mẫu, đi ngược từ `fromDir`.
 * Trả thư mục `templates/` đầy đủ, hoặc null khi không thấy.
 * Thuần (chỉ đọc FS) — test tiêm `fromDir` trực tiếp.
 */
export function resolveTemplatesDir(fromDir: string): string | null {
  let dir = fromDir;
  for (let i = 0; i < MAX_WALK_UP; i++) {
    const candidate = join(dir, 'templates');
    if (existsSync(join(candidate, TEMPLATE_FILENAME))) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return null;
}

/** Tìm thư mục templates từ vị trí file module này (dev src/ hay dist/). */
export function findTemplatesDir(): string | null {
  return resolveTemplatesDir(dirname(fileURLToPath(import.meta.url)));
}
