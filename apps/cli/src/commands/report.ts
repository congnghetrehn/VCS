// Lệnh `vcs report build <results.json>` — @vcs/cli (M3 §10.1, P3.4).
// Dựng lại HTML từ `results.json` (chuyển giao/ký xong vẫn tái dựng được).
// Cùng `results.json` → cùng HTML từng byte (§10.5).
// Exit: 0 ok, 2 results.json không hợp lệ, 3 sai tham số.

import { readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import {
  buildReportHtml,
  readUnverifiedList,
  validateRunResult,
  type RunResult,
} from '@vcs/testing';

async function findSemanticsFile(startDir: string): Promise<string | undefined> {
  let dir = resolve(startDir);
  for (let i = 0; i < 8; i += 1) {
    const candidate = join(dir, 'docs', 'semantics.md');
    try {
      if ((await stat(candidate)).isFile()) return candidate;
    } catch {
      // Không có ở cấp này → đi lên.
    }
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
  return undefined;
}

export async function reportBuildCommand(
  file: string | undefined,
  opts: { lang?: string; out?: string } = {},
): Promise<number> {
  if (file === undefined || file === '') {
    console.error('vcs report build: thiếu <results.json> — dùng: vcs report build <results.json> [--lang vi|en] [--out report.html]');
    return 3;
  }
  if (opts.lang !== undefined && opts.lang !== 'vi' && opts.lang !== 'en') {
    console.error(`vcs report build: --lang chỉ nhận vi|en (nhận '${opts.lang}')`);
    return 3;
  }
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    console.error(`vcs report build: không đọc được file '${file}'`);
    return 2;
  }
  let json: unknown;
  try {
    json = JSON.parse(text) as unknown;
  } catch {
    console.error(`vcs report build: '${file}' không phải JSON hợp lệ`);
    return 2;
  }
  const validated = validateRunResult(json);
  if (!validated.ok) {
    for (const e of validated.errors) console.error(`results.json: ${e}`);
    return 2;
  }
  const run = validated.value as RunResult;
  const semanticsPath = await findSemanticsFile(process.cwd());
  const unverified = semanticsPath !== undefined ? readUnverifiedList(semanticsPath) : [];
  const html = buildReportHtml(run, {
    ...(opts.lang !== undefined ? { lang: opts.lang } : {}),
    unverified,
  });
  const out = opts.out === undefined ? join(dirname(resolve(file)), 'report.html') : resolve(opts.out);
  await writeFile(out, html, 'utf8');
  console.log(`báo cáo: ${out}`);
  return 0;
}
