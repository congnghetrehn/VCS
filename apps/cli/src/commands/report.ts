// Lệnh `vcs report build <results.json>` — @vcs/cli (M3 §10.1, P3.4).
// Dựng lại HTML từ `results.json` (chuyển giao/ký xong vẫn tái dựng được).
// Cùng `results.json` → cùng HTML từng byte (§10.5).
// Exit: 0 ok, 2 results.json không hợp lệ, 3 sai tham số.

import { readFile, stat, writeFile } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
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

export interface ReportBuildOptions {
  lang?: string;
  out?: string;
  kind?: string;
  source?: string;
  format?: string;
  json?: boolean;
}

const REPORT_KINDS = [
  'fat', 'run', 'coverage', 'design-review', 'consistency', 'traceability',
  'sat', 'loopcheck', 'equivalence', 'calibration', 'training',
] as const;
const REPORT_FORMATS = ['html', 'xlsx', 'json', 'junit', 'pdf'] as const;

async function reportBuildProject(dir: string, opts: ReportBuildOptions): Promise<number> {
  const { openReportService } = await import('./package.js');
  const { ReportServiceError } = await import('@vcs/server');
  const { formatDiagnostic } = await import('@vcs/schemas');
  if (
    opts.kind === undefined ||
    !(REPORT_KINDS as readonly string[]).includes(opts.kind) ||
    (opts.format !== undefined && !(REPORT_FORMATS as readonly string[]).includes(opts.format)) ||
    (opts.lang !== undefined && !['vi', 'en', 'bilingual'].includes(opts.lang))
  ) {
    console.error(
      'vcs report build: thư mục dự án cần --kind fat|run|coverage|design-review|consistency|traceability [--source id] [--format html|xlsx|json|junit|pdf] [--lang vi|en|bilingual] [--out file]',
    );
    return 3;
  }
  let opened: ReturnType<typeof openReportService>;
  try {
    opened = openReportService(dir);
  } catch (err) {
    console.error(
      `vcs report build: không mở được dự án: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  try {
    const built = await opened.reports.build(
      {
        kind: opts.kind as (typeof REPORT_KINDS)[number],
        format: (opts.format ?? 'html') as (typeof REPORT_FORMATS)[number],
        ...(opts.source !== undefined ? { sourceId: opts.source } : {}),
        ...(opts.lang === 'vi' || opts.lang === 'en' || opts.lang === 'bilingual'
          ? { language: opts.lang }
          : {}),
      },
      { actor: 'cli', role: 'engineer' },
    );
    const out = opts.out !== undefined ? resolve(opts.out) : join(resolve(dir), built.filename);
    writeFileSync(out, built.bytes);
    const dto = {
      kind: built.kind, format: built.format, filename: built.filename,
      mime: built.mime, size: built.size, sha256: built.sha256,
      contentHash: built.contentHash, draft: built.draft,
      ...(built.artifactId !== undefined ? { artifactId: built.artifactId } : {}),
      diagnostics: built.diagnostics,
    };
    if (opts.json === true) console.log(JSON.stringify({ ...dto, out }, null, 2));
    else {
      console.log(
        `báo cáo ${built.kind} (${built.format})${built.draft ? ' DRAFT' : ''}: ${out} (${String(built.size)} byte, sha256 ${built.sha256.slice(0, 12)}…)`,
      );
    }
    for (const d of built.diagnostics) console.error(formatDiagnostic(d));
    return 0;
  } catch (err) {
    if (err instanceof ReportServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    console.error(
      `vcs report build: lỗi chạy: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  } finally {
    opened.close();
  }
}

export async function reportBuildCommand(
  file: string | undefined,
  opts: ReportBuildOptions = {},
): Promise<number> {
  // Thư mục dự án (P6.3.9) khác file results.json (M3, giữ tương thích).
  if (file !== undefined && file !== '') {
    try {
      if ((await stat(file)).isDirectory()) return await reportBuildProject(file, opts);
    } catch {
      // Không tồn tại: đường M3 bên dưới báo lỗi rõ.
    }
  }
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
