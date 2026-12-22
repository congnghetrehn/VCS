// Mutation check cho demo crusher-sequence (M3 §12.3, P3.7) — vỏ
// mỏng từ P6.3.12 Q1=A: lõi thuần (7 toán tử/id/seed/score/báo cáo)
// ở @vcs/testing verify/mutation-core, file này chỉ IO + worker
// process CLI thật + CLI script. UI/API/CLI sản phẩm: MutationService
// (apps/server) + `vcs mutation list|run|show`.
//
//   pnpm mutate-scl list [--project <dir>]
//   pnpm mutate-scl run [--project <dir>] [--sample N] [--seed N]
//                        [--workers N] [--out <file>]
//   pnpm mutate-scl report [--project <dir>] [--run <file>]
//                          [--notes <file>] [--out <dir>]
//
// Toán tử (§12.3): M-NEG (đảo điều kiện IF), M-ANDOR (AND↔OR), M-DEL
// (xóa một gán), M-CONST (đổi hằng: T#Xs→T#1s/T#10s, int +1), M-EDGE
// (bỏ phát hiện cạnh: <R_TRIG>.Q → mức CLK), M-NC (đảo cực tính đầu vào
// tag trong biểu thức bool), M-ORD (đảo thứ tự hai câu lệnh liền kề).
// Mutant id: M-<OP>-<file-stem>-<line>-<seq> (B55). Liệt kê tất định:
// file tăng dần, offset tăng dần. Lấy mẫu: xáo trộn có seed (mulberry32),
// lấy N đầu. Score = killed / (sample − invalid − equivalent) (B56);
// equivalent đánh dấu bằng tay trong docs/mutation-notes.md.
// Worker = process riêng chạy CLI thật (cwd = bản sao tạm của project),
// exit 0 = sống, 1/2 = chết, 3 = lỗi worker (thử lại 1 lần rồi ghi
// `error`). Baseline (chưa mutant) phải 100% PASS (B57).

import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { compileProject, parseScl } from '@vcs/vendor-siemens';
import { loadProject, nodeFS } from '@vcs/project';
import {
  MUTATION_TIMEOUT_MS,
  applyMutant,
  buildMutationReport,
  listMutantsInFile as listMutantsInFileCore,
  parseEquivalentNotes,
  renderMutationHtml,
  seededShuffle,
  toPosixPath,
  validateRunResult,
  type Mutant,
  type MutantRunResult,
  type MutationRunFile,
  type RunResult,
} from '@vcs/testing';
import type { TagDef } from '@vcs/schemas';

export {
  MUTATION_THRESHOLD,
  MUTATION_TIMEOUT_MS,
  applyMutant,
  applySplice,
  buildMutationReport,
  computeMutationScore,
  mulberry32,
  mutateIntLiteral,
  mutateTimeLiteral,
  parseEquivalentNotes,
  renderMutationHtml,
  sampleMutants,
  seededShuffle,
} from '@vcs/testing';
export type {
  EquivalentEntry,
  Mutant,
  MutantOperator,
  MutantRunResult,
  MutantStatus,
  MutationReport,
  MutationRunFile,
} from '@vcs/testing';

const execFileAsync = promisify(execFile);
const SCL_EXT = '.scl';

/** Liệt kê mutant một file SCL: parse ở biên rồi gọi lõi thuần. */
export function listMutantsInFile(relPath: string, src: string): Mutant[] {
  return listMutantsInFileCore(relPath, src, parseScl(src, relPath).ast.blocks);
}

export async function listSclFiles(projectDir: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        await walk(full);
      } else if (entry.isFile() && entry.name.endsWith(SCL_EXT)) {
        // Chuẩn hóa về POSIX: `relative` trả `\` trên Windows — `rel`
        // nhúng vào Mutant.file / sclFiles[].path rồi so `===` với
        // literal `/` (`plc/FB_Delay.scl`) nên `find` trượt (winfix PR #70).
        out.push(toPosixPath(relative(projectDir, full)));
      }
    }
  };
  await walk(projectDir);
  out.sort();
  return out;
}

/** Liệt kê mutant của toàn bộ project (file tăng dần, offset tăng dần). */
export async function listMutants(projectDir: string): Promise<Mutant[]> {
  const files = await listSclFiles(projectDir);
  const all: Mutant[] = [];
  for (const rel of files) {
    const src = await readFile(join(projectDir, rel), 'utf8');
    all.push(...listMutantsInFile(rel, src));
  }
  return all;
}

// --- Kiểm tra tính hợp lệ (parse + compile lại) ---

export interface ProjectCtx {
  projectDir: string;
  tags: readonly TagDef[];
  sclFiles: { path: string; text: string }[];
}

/** Nạp project 1 lần: tags + nội dung các file .scl (cho check + worker). */
export async function loadProjectCtx(projectDir: string): Promise<ProjectCtx> {
  const model = await loadProject(nodeFS(projectDir));
  const files = await listSclFiles(projectDir);
  const sclFiles: { path: string; text: string }[] = [];
  for (const rel of files) {
    sclFiles.push({ path: rel, text: await readFile(join(projectDir, rel), 'utf8') });
  }
  return { projectDir, tags: model.tags, sclFiles };
}

/** Kiểm tra một mutant có compile được không (parse + compile toàn project).
 *  Trả `undefined` khi hợp lệ, hoặc lý do invalid khi có diagnostic lỗi. */
export function checkMutantValid(ctx: ProjectCtx, mutant: Mutant): string | undefined {
  const files = ctx.sclFiles.map((f) =>
    f.path === mutant.file ? { path: f.path, text: applyMutant(f.text, mutant) } : { path: f.path, text: f.text },
  );
  const parsed = parseScl(
    files.find((f) => f.path === mutant.file)?.text ?? '',
    mutant.file,
  );
  const parseErrors = parsed.diagnostics.filter((d) => d.severity === 'error');
  if (parseErrors.length > 0) {
    return `parse: ${parseErrors.map((d) => d.message).join('; ')}`;
  }
  const compiled = compileProject(files, { tags: ctx.tags });
  const errors = compiled.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    return `compile: ${errors.map((d) => `${d.code}: ${d.message}`).join('; ')}`;
  }
  return undefined;
}

// --- Runner (baseline + worker) ---

export interface CliRunOutcome {
  exitCode: number;
  passed: number;
  failed: number;
  errored: number;
  total: number;
  wallMs: number;
  stdout: string;
}

function repoRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..');
}

/** Chạy CLI thật (`vcs test --report <tmp> --format json`) trên một thư mục
 *  project, cwd = thư mục đó. Đọc kết quả từ <reportDir>/results.json.
 *  Trả exit code + số liệu summary (pass/fail/error/total). */
export async function runCliTest(projectDir: string, reportDir: string, timeoutMs: number): Promise<CliRunOutcome> {
  const root = repoRoot();
  const tsx = join(root, 'node_modules', '.bin', 'tsx');
  const cli = join(root, 'apps', 'cli', 'src', 'index.ts');
  const started = Date.now();
  let exitCode = 0;
  let stdout = '';
  try {
    const { stdout: out } = await execFileAsync(tsx, [cli, 'test', '--report', reportDir, '--format', 'json'], {
      cwd: projectDir,
      timeout: timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
      shell: true,
    });
    stdout = out;
  } catch (err) {
    const e = err as { code?: number | string; stdout?: string; killed?: boolean };
    stdout = typeof e.stdout === 'string' ? e.stdout : '';
    // Timeout: execFile đặt code = 'ETIMEDOUT' hoặc killed = true.
    if (e.killed === true || e.code === 'ETIMEDOUT') {
      return { exitCode: -2, passed: 0, failed: 0, errored: 0, total: 0, wallMs: Date.now() - started, stdout };
    }
    exitCode = typeof e.code === 'number' ? e.code : -1;
  }
  const wallMs = Date.now() - started;
  const counts = await readResultsJson(reportDir);
  return { ...counts, exitCode, wallMs, stdout };
}

/** Đọc summary từ <reportDir>/results.json (đã validate bằng schema). */
async function readResultsJson(reportDir: string): Promise<{ passed: number; failed: number; errored: number; total: number }> {
  const empty = { passed: 0, failed: 0, errored: 0, total: 0 };
  try {
    const text = await readFile(join(reportDir, 'results.json'), 'utf8');
    const validated = validateRunResult(JSON.parse(text) as unknown);
    if (!validated.ok) return empty;
    const s = (validated.value as RunResult).summary;
    return { passed: s.pass, failed: s.fail, errored: s.error, total: s.total };
  } catch {
    return empty;
  }
}

/** Sao chép project sang thư mục tạm (cho worker). */
export async function copyProjectToTemp(projectDir: string): Promise<string> {
  const tmp = await mkdtemp(join(tmpdir(), 'vcs-mutant-'));
  await cp(projectDir, tmp, { recursive: true, filter: (src) => !src.includes('node_modules') });
  return tmp;
}

/** Chạy 1 mutant bằng worker (process riêng). Trả kết quả (killed/alive/error). */
export async function runMutantWorker(
  ctx: ProjectCtx,
  mutant: Mutant,
  timeoutMs: number,
): Promise<{ status: 'killed' | 'alive' | 'error'; exitCode?: number; failedTests?: number; wallMs?: number; reason?: string }> {
  const tmpDir = await copyProjectToTemp(ctx.projectDir);
  try {
    // Splice mutant vào bản sao.
    const target = join(tmpDir, mutant.file);
    const original = await readFile(target, 'utf8');
    await writeFile(target, applyMutant(original, mutant), 'utf8');
    const reportDir = await mkdtemp(join(tmpdir(), 'vcs-mutant-report-'));
    const outcome = await runCliTest(tmpDir, reportDir, timeoutMs);
    await rm(reportDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    if (outcome.exitCode === 0) {
      return { status: 'alive', exitCode: 0, wallMs: outcome.wallMs };
    }
    if (outcome.exitCode === 1 || outcome.exitCode === 2) {
      return { status: 'killed', exitCode: outcome.exitCode, failedTests: outcome.failed + outcome.errored, wallMs: outcome.wallMs };
    }
    // exit 3 (param/load) hoặc timeout (-2) hoặc lỗi khác → worker error.
    return { status: 'error', exitCode: outcome.exitCode, wallMs: outcome.wallMs, reason: `worker exit ${String(outcome.exitCode)}` };
  } finally {
    // Windows: worker bị kill do timeout còn giữ file → EBUSY khi rmdir;
    // maxRetries/retryDelay chờ handle nhả (gate P6.3.4, đỏ 2 lượt CI).
    await rm(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

/** Chạy toàn bộ mẫu: baseline + từng mutant (song song theo workers).
 *  Trả MutationRunFile (chưa tính equivalent — report làm sau). */
export async function runSample(
  ctx: ProjectCtx,
  mutants: readonly Mutant[],
  opts: { sample: number; seed: number; workers: number; timeoutMs?: number; onProgress?: (done: number, total: number) => void },
): Promise<MutationRunFile> {
  const timeoutMs = opts.timeoutMs ?? MUTATION_TIMEOUT_MS;
  const shuffled = seededShuffle(mutants, opts.seed);
  const sample = shuffled.slice(0, opts.sample);
  // Baseline: project gốc phải 100% PASS (TC-P37-2).
  const baselineTmp = await copyProjectToTemp(ctx.projectDir);
  const baselineReport = await mkdtemp(join(tmpdir(), 'vcs-mutant-baseline-'));
  const baselineOutcome = await runCliTest(baselineTmp, baselineReport, timeoutMs);
  await rm(baselineTmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  await rm(baselineReport, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  const baseline = { exitCode: baselineOutcome.exitCode, passed: baselineOutcome.passed, total: baselineOutcome.total };
  if (baselineOutcome.exitCode !== 0 || baselineOutcome.failed + baselineOutcome.errored > 0) {
    throw new Error(
      `mutate-scl: baseline không 100% PASS (exit ${String(baselineOutcome.exitCode)}, passed ${String(baselineOutcome.passed)}/${String(baselineOutcome.total)}) — dừng theo TC-P37-2`,
    );
  }
  const results: MutantRunResult[] = [];
  const workerCount = Math.max(1, Math.min(opts.workers, cpus().length));
  // Hàng đợi đơn giản: workerCount task chạy song song.
  let next = 0;
  let done = 0;
  const runOne = async (): Promise<void> => {
    while (next < sample.length) {
      const idx = next++;
      const mutant = sample[idx]!;
      const invalidReason = checkMutantValid(ctx, mutant);
      if (invalidReason !== undefined) {
        results.push({
          id: mutant.id,
          operator: mutant.operator,
          file: mutant.file,
          line: mutant.line,
          description: mutant.description,
          status: 'invalid',
          reason: invalidReason,
        });
      } else {
        let r = await runMutantWorker(ctx, mutant, timeoutMs);
        if (r.status === 'error') {
          // Thử lại 1 lần (B54).
          r = await runMutantWorker(ctx, mutant, timeoutMs);
        }
        results.push({
          id: mutant.id,
          operator: mutant.operator,
          file: mutant.file,
          line: mutant.line,
          description: mutant.description,
          status: r.status,
          exitCode: r.exitCode,
          reason: r.reason,
          failedTests: r.failedTests,
          wallMs: r.wallMs,
        });
      }
      done++;
      opts.onProgress?.(done, sample.length);
    }
  };
  await Promise.all(Array.from({ length: workerCount }, () => runOne()));
  // Sắp xếp kết quả theo id cho tất định.
  results.sort((a, b) => a.id.localeCompare(b.id));
  return {
    schema: 'mutation-run/v1',
    project: ctx.projectDir,
    sample: opts.sample,
    seed: opts.seed,
    totalMutants: mutants.length,
    baseline,
    results,
  };
}

// --- CLI ---

function parseArgs(argv: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      out.set(key, next);
      i++;
    } else {
      out.set(key, 'true');
    }
  }
  return out;
}

function usage(): string {
  return [
    'mutate-scl — mutation check cho demo crusher-sequence (M3 §12.3, P3.7)',
    '',
    '  pnpm mutate-scl list [--project <dir>]',
    '  pnpm mutate-scl run [--project <dir>] [--sample N] [--seed N] [--workers N] [--out <file>]',
    '  pnpm mutate-scl report [--project <dir>] [--run <file>] [--notes <file>] [--out <dir>]',
    '',
    'Mặc định: --project examples/crusher-sequence, --sample 100, --seed 1,',
    '--workers min(4, cpu), --out examples/crusher-sequence/reports/mutation-run.json,',
    '--notes docs/mutation-notes.md, --out (report) examples/crusher-sequence/reports/.',
  ].join('\n');
}

async function main(): Promise<void> {
  const [cmd, ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);
  const root = repoRoot();
  const projectDir = resolve(root, args.get('project') ?? 'examples/crusher-sequence');
  if (cmd === 'list') {
    const mutants = await listMutants(projectDir);
    for (const m of mutants) {
      console.log(`${m.id}\t${m.operator}\t${m.file}:${String(m.line)}\t${m.description}`);
    }
    const byOp = new Map<string, number>();
    for (const m of mutants) byOp.set(m.operator, (byOp.get(m.operator) ?? 0) + 1);
    console.log(`\nTổng: ${String(mutants.length)} mutant`);
    for (const op of [...byOp.keys()].sort()) {
      console.log(`  ${op}: ${String(byOp.get(op))}`);
    }
    return;
  }
  if (cmd === 'run') {
    const sample = Number(args.get('sample') ?? '100');
    const seed = Number(args.get('seed') ?? '1');
    const workers = Number(args.get('workers') ?? String(Math.min(4, cpus().length)));
    const outFile = resolve(root, args.get('out') ?? 'examples/crusher-sequence/reports/mutation-run.json');
    if (!Number.isInteger(sample) || sample <= 0) throw new Error('--sample phải là số nguyên dương');
    if (!Number.isInteger(seed) || seed < 0) throw new Error('--seed phải là số nguyên không âm');
    const mutants = await listMutants(projectDir);
    console.log(`Tổng mutant: ${String(mutants.length)}; mẫu: ${String(sample)} (seed ${String(seed)}); workers: ${String(workers)}`);
    const ctx = await loadProjectCtx(projectDir);
    const run = await runSample(ctx, mutants, {
      sample,
      seed,
      workers,
      onProgress: (done, total) => {
        console.log(`  [${String(done)}/${String(total)}]`);
      },
    });
    await mkdir(dirname(outFile), { recursive: true });
    await writeFile(outFile, JSON.stringify(run, null, 2) + '\n', 'utf8');
    const killed = run.results.filter((r) => r.status === 'killed').length;
    const alive = run.results.filter((r) => r.status === 'alive').length;
    const invalid = run.results.filter((r) => r.status === 'invalid').length;
    const error = run.results.filter((r) => r.status === 'error').length;
    console.log(`Baseline: ${String(run.baseline.passed)}/${String(run.baseline.total)} PASS (exit ${String(run.baseline.exitCode)})`);
    console.log(`Kết quả: killed ${String(killed)}, alive ${String(alive)}, invalid ${String(invalid)}, error ${String(error)}`);
    console.log(`Đã ghi: ${outFile}`);
    return;
  }
  if (cmd === 'report') {
    const runFile = resolve(root, args.get('run') ?? 'examples/crusher-sequence/reports/mutation-run.json');
    const notesFile = resolve(root, args.get('notes') ?? 'docs/mutation-notes.md');
    const outDir = resolve(root, args.get('out') ?? 'examples/crusher-sequence/reports');
    const runText = await readFile(runFile, 'utf8');
    const run = JSON.parse(runText) as MutationRunFile;
    let notesText = '';
    try {
      notesText = await readFile(notesFile, 'utf8');
    } catch {
      console.log(`Không có file notes (${notesFile}) — mọi mutant sống đều "chưa phân loại".`);
    }
    const notes = parseEquivalentNotes(notesText);
    const report = buildMutationReport(run, notes);
    await mkdir(outDir, { recursive: true });
    await writeFile(join(outDir, 'mutation.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    await writeFile(join(outDir, 'mutation.html'), renderMutationHtml(report), 'utf8');
    const pct = report.score === null ? '—' : `${(report.score * 100).toFixed(1)}%`;
    console.log(`Score: ${pct} (ngưỡng ${(report.threshold * 100).toFixed(0)}%) — ${report.passed ? 'ĐẠT' : 'KHÔNG ĐẠT'}`);
    console.log(`Killed ${String(report.killed)} · Alive ${String(report.alive)} · Equivalent ${String(report.equivalent)} · Invalid ${String(report.invalid)} · Error ${String(report.error)}`);
    console.log(`Đã ghi: ${join(outDir, 'mutation.json')}, ${join(outDir, 'mutation.html')}`);
    if (!report.passed) process.exitCode = 1;
    return;
  }
  console.log(usage());
  process.exitCode = 2;
}

main().catch((err: unknown) => {
  console.error(`mutate-scl: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
