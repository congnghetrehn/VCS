// Lệnh `vcs req import <csv>` — @vcs/cli (M3 §11.1, P3.4).
// Tạo/cập nhật `tests/requirements.yaml` từ CSV có header `id,title,source`
// (`source` tùy chọn). Dùng lại CSV reader của @vcs/importers (M2).
// Ghi đè theo id (merge với file đã có, giữ các requirement khác).
// Exit: 0 ok, 2 CSV không hợp lệ, 3 sai tham số.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { stringify as stringifyYaml } from 'yaml';
import { readCsvText, type RawGrid } from '@vcs/importers';
import { parseRequirementsYaml } from '@vcs/testing';

export async function reqImportCommand(
  file: string | undefined,
  opts: { dir?: string } = {},
): Promise<number> {
  if (file === undefined || file === '') {
    console.error('vcs req import: thiếu <csv> — dùng: vcs req import <csv> [--dir <project>]');
    return 3;
  }
  const dir = opts.dir === undefined ? process.cwd() : resolve(opts.dir);
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    console.error(`vcs req import: không đọc được file '${file}'`);
    return 2;
  }
  let grid: RawGrid;
  try {
    grid = readCsvText(text, { file });
  } catch (err) {
    console.error(`vcs req import: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
  const rows = grid.rows;
  if (rows.length === 0) {
    console.error('vcs req import: CSV rỗng');
    return 2;
  }
  const header = (rows[0] ?? []).map((c) => (c === null ? '' : String(c)).trim().toLowerCase());
  const idCol = header.indexOf('id');
  const titleCol = header.indexOf('title');
  const sourceCol = header.indexOf('source');
  if (idCol < 0) {
    console.error("vcs req import: CSV thiếu cột header 'id' (cần id,title[,source])");
    return 2;
  }
  const incoming: { id: string; title?: string; source?: string }[] = [];
  const errors: string[] = [];
  rows.slice(1).forEach((row, i) => {
    if (row.every((c) => c === null || String(c).trim() === '')) return; // dòng trống
    const id = String(row[idCol] ?? '').trim();
    if (id === '') {
      errors.push(`dòng ${String(i + 2)}: thiếu id`);
      return;
    }
    const title = titleCol >= 0 ? String(row[titleCol] ?? '').trim() : '';
    const source = sourceCol >= 0 ? String(row[sourceCol] ?? '').trim() : '';
    incoming.push({
      id,
      ...(title !== '' ? { title } : {}),
      ...(source !== '' ? { source } : {}),
    });
  });
  if (errors.length > 0) {
    for (const e of errors) console.error(`vcs req import: ${e}`);
    return 2;
  }
  if (incoming.length === 0) {
    console.error('vcs req import: CSV không có requirement nào');
    return 2;
  }
  // Merge với file đã có (ghi đè theo id).
  const reqPath = join(dir, 'tests', 'requirements.yaml');
  const merged = new Map<string, { id: string; title?: string; source?: string }>();
  try {
    const existing = await readFile(reqPath, 'utf8');
    const parsed = parseRequirementsYaml(existing, reqPath);
    if (parsed.errors.length > 0) {
      for (const e of parsed.errors) console.error(`tests/requirements.yaml: ${e}`);
      return 2;
    }
    for (const r of parsed.requirements ?? []) merged.set(r.id, r);
  } catch {
    // Chưa có file → tạo mới.
  }
  for (const r of incoming) merged.set(r.id, r);
  const sorted = [...merged.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  await mkdir(join(dir, 'tests'), { recursive: true });
  await writeFile(reqPath, stringifyYaml({ requirements: sorted }), 'utf8');
  console.log(`requirements: ${String(sorted.length)} mục → ${reqPath}`);
  return 0;
}
