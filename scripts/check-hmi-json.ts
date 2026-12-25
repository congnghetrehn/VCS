// Kiểm tra JSON màn hình HMI trong repo ở dạng tất định (M4 §11.1, P4.8).
// JSON màn hình KHÔNG sửa tay: chỉ designer (PUT /api/v1/hmi/screens/:id) hoặc
// generator (scripts/gen-hmi-sample.ts) mới được ghi. Sửa tay làm vỡ dạng
// tất định (thứ tự khóa cố định, 2 dấu cách, LF, tọa độ làm tròn ≤ 2 chữ số
// thập phân) → script này báo lỗi.
// Dùng ở: git hook .githooks/pre-commit, CI (tests/hmi-json.test.ts),
// chạy tay: pnpm check:hmi-json
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseScreenJson, stringifyScreen } from '../packages/hmi/src/index.js';

export interface HmiJsonFailure {
  file: string;
  reason: string;
}

export interface HmiJsonCheckResult {
  files: string[];
  failures: HmiJsonFailure[];
}

/** Mọi file `examples/.../hmi/screens/*.json` trong repo. */
export function findHmiScreenFiles(root: string): string[] {
  const out: string[] = [];
  const examplesDir = join(root, 'examples');
  const walk = (dir: string): void => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(path);
      } else if (
        entry.isFile() &&
        entry.name.endsWith('.json') &&
        /(^|\/)hmi\/screens\/[^/]+\.json$/.test(relative(root, path).split('\\').join('/'))
      ) {
        out.push(path);
      }
    }
  };
  walk(examplesDir);
  return out.sort();
}

/**
 * Kiểm từng file: parse được + serialize lại ra đúng byte gốc (dạng tất
 * định). Trả danh sách lỗi; không tự sửa (sửa lại bằng designer/generator).
 */
export function checkHmiJson(root: string): HmiJsonCheckResult {
  const files = findHmiScreenFiles(root);
  const failures: HmiJsonFailure[] = [];
  for (const file of files) {
    const rel = relative(root, file);
    const text = readFileSync(file, 'utf8');
    const parsed = parseScreenJson(text);
    if (!parsed.ok) {
      failures.push({
        file: rel,
        reason: parsed.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; '),
      });
      continue;
    }
    if (stringifyScreen(parsed.screen) !== text) {
      failures.push({
        file: rel,
        reason:
          'không ở dạng tất định — ghi lại bằng designer (PUT /api/v1/hmi/screens/:id) hoặc generator (scripts/gen-hmi-sample.ts), không sửa tay',
      });
    }
  }
  return { files: files.map((f) => relative(root, f)), failures };
}

const isMain = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const result = checkHmiJson(root);
  for (const file of result.files) {
    const failure = result.failures.find((f) => f.file === file);
    console.log(failure === undefined ? `OK ${file}` : `FAIL ${file}: ${failure.reason}`);
  }
  if (result.failures.length > 0) {
    console.error(`check-hmi-json: ${String(result.failures.length)} file lỗi (xem trên).`);
    process.exit(1);
  }
}
