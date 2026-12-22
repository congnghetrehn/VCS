// MutationService — @vcs/server (M6 §9.12 V11, P6.3.12 Q1–Q2=A
// docs/plans/P6.3.12.md): liệt kê mutant SCL SoftPlc (lõi thuần
// @vcs/testing, parse/compile ở biên vendor-siemens), chạy job lane
// cpu với worker process riêng trên bản sao tạm (baseline gốc
// 100% PASS mới chạy, timeout/cap worker, hủy giết cây tiến trình
// + dọn rác), persist run kind='mutation' + mutation_results
// chỉ-thêm, phân loại mutant sống supersedes + audit, trend/gate.
// Dùng chung API/CLI parity. Vai ép ở service + routes.

import { spawn, type ChildProcess } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MUT_CATALOG,
  diag,
  mutationRunBodySchema,
  type Diagnostic,
  type JobSummary,
  type MutantDto,
  type MutationClassificationDto,
  type MutationClassifyBody,
  type MutationControllerDto,
  type MutationListDto,
  type MutationResultDto,
  type MutationRunBody,
  type MutationRunDetailDto,
  type MutationRunDto,
  type MutationScoreDto,
  type MutationTrendDto,
  type MutationTrendPointDto,
} from '@vcs/schemas';
import { loadProject, nodeFS } from '@vcs/project';
import {
  applyMutant,
  computeMutationScore,
  listMutantsInFile,
  resolveSetTestIds,
  sampleMutants,
  toPosixPath,
  validateRunResult,
  type Mutant,
  type MutationClassificationKind,
  type MutationScore,
} from '@vcs/testing';
import {
  newRecordId,
  type ArtifactStore,
  type MutationClassificationRecord,
  type MutationResultRecord,
  type RunRecord,
  type StoreRepo,
} from '@vcs/store';
import { compileProject, parseScl } from '@vcs/vendor-siemens';
import type { AuditSink, AuthContext } from './auth.js';
import type { JobService } from './jobs.js';
import type { RunStoreService } from './run-store-service.js';
import type { VerifyService } from './verify-service.js';

export class MutationServiceError extends Error {
  readonly status: number;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    const first = diagnostics[0] ?? mutDiag('MUT-E004', 'lỗi mutation service');
    super(`${first.code}: ${first.message}`);
    this.name = 'MutationServiceError';
    this.status = status;
    this.diagnostics = diagnostics;
  }
  get diagnostic(): Diagnostic {
    return this.diagnostics[0] as Diagnostic;
  }
}

export function mutDiag(code: string, message: string, file?: string): Diagnostic {
  const info = MUT_CATALOG.get(code);
  return diag(
    code,
    info?.severity ?? 'error',
    message,
    file !== undefined ? { file } : undefined,
    info?.hint,
  );
}

function fail(status: number, code: string, message: string): never {
  throw new MutationServiceError(status, [mutDiag(code, message)]);
}

export interface MutationWorkerCommand {
  command: string;
  args: string[];
}

export interface MutationServiceDeps {
  repo: StoreRepo;
  artifacts: ArtifactStore;
  verify: VerifyService;
  runStore: RunStoreService;
  jobs?: JobService;
  audit?: AuditSink;
  now?: () => Date;
  /** Ghi đè lệnh worker (test); vắng = tự tìm CLI dist/tsx nguồn. */
  workerCommand?: MutationWorkerCommand;
}

interface ProjectMutants {
  mutants: Mutant[];
  files: string[];
  sclFiles: { path: string; text: string }[];
  tags: Awaited<ReturnType<typeof loadProject>>['tags'];
  controllers: MutationControllerDto[];
  diagnostics: Diagnostic[];
}

interface WorkerOutcome {
  exitCode: number;
  passed: number;
  failed: number;
  errored: number;
  total: number;
  wallMs: number;
  timedOut: boolean;
  cancelled: boolean;
  /** Đuôi stdout/stderr worker (chẩn đoán exit lạ, cắt 2000 ký tự). */
  outputTail: string;
}

const SKIP_DIRS = new Set(['node_modules', '.vcs', '.git', 'dist']);

async function listSclFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (cur: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(cur, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = join(cur, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
        await walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.scl')) {
        out.push(toPosixPath(relative(dir, full)));
      }
    }
  };
  await walk(dir);
  out.sort();
  return out;
}

function mutantDto(m: Mutant): MutantDto {
  return {
    id: m.id,
    operator: m.operator,
    file: m.file,
    line: m.line,
    col: m.col,
    description: m.description,
    offset: m.offset,
    length: m.length,
    original: m.original ?? '',
    replacement: m.replacement,
  };
}

function parseRunBody(body: MutationRunBody): ReturnType<typeof mutationRunBodySchema.parse> {
  const parsed = mutationRunBodySchema.safeParse(body);
  if (!parsed.success) {
    fail(
      422,
      'MUT-E001',
      `tham số mutation không hợp lệ: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }
  return parsed.data;
}

export function scoreDto(score: MutationScore): MutationScoreDto {
  return {
    sample: score.sample,
    killed: score.killed,
    alive: score.alive,
    invalid: score.invalid,
    error: score.error,
    equivalent: score.equivalent,
    rawScorePercent: score.rawScore === null ? null : score.rawScore * 100,
    rawDenominator: score.rawDenominator,
    classifiedScorePercent:
      score.classifiedScore === null ? null : score.classifiedScore * 100,
    classifiedDenominator: score.classifiedDenominator,
  };
}

/** Phân loại hiện hành theo mutant (bản không bị supersede). */
export function currentClassifications(
  records: readonly MutationClassificationRecord[],
): Map<string, MutationClassificationRecord> {
  const superseded = new Set(
    records.map((r) => r.supersedesId).filter((v) => v !== undefined),
  );
  const out = new Map<string, MutationClassificationRecord>();
  for (const r of records) {
    if (!superseded.has(r.id)) out.set(r.mutantId, r);
  }
  return out;
}

export function classificationDto(
  rec: MutationClassificationRecord,
  current: boolean,
): MutationClassificationDto {
  return {
    id: rec.id,
    runId: rec.runId,
    mutantId: rec.mutantId,
    kind: rec.kind,
    reason: rec.reason,
    actor: rec.actor,
    role: rec.role,
    at: rec.at,
    ...(rec.supersedesId !== undefined ? { supersedesId: rec.supersedesId } : {}),
    current,
  };
}

/**
 * Tìm lệnh worker CLI: env VCS_CLI_ENTRY (file .js/.ts) → dist CLI
 * đi lên từ file này/cwd → nguồn tsx (node + tsx/dist/cli.mjs,
 * đa nền tảng, không shell). Không thấy → MUT-E004 tường minh.
 */
export function resolveWorkerCommand(
  override?: MutationWorkerCommand,
): MutationWorkerCommand {
  if (override !== undefined) return override;
  const envEntry = process.env['VCS_CLI_ENTRY'];
  const starts = [dirname(fileURLToPath(import.meta.url)), process.cwd()];
  const searchUp = (rel: string): string | undefined => {
    for (const start of starts) {
      let cur = resolve(start);
      for (let i = 0; i < 8; i += 1) {
        const candidate = join(cur, ...rel.split('/'));
        if (existsSync(candidate)) return candidate;
        const parent = dirname(cur);
        if (parent === cur) break;
        cur = parent;
      }
    }
    return undefined;
  };
  if (envEntry !== undefined && envEntry !== '') {
    if (envEntry.endsWith('.ts')) {
      const tsx = searchUp('node_modules/tsx/dist/cli.mjs');
      if (tsx !== undefined) {
        return { command: process.execPath, args: [tsx, resolve(envEntry)] };
      }
    }
    return { command: process.execPath, args: [resolve(envEntry)] };
  }
  const dist = searchUp('apps/cli/dist/index.js');
  if (dist !== undefined) return { command: process.execPath, args: [dist] };
  const src = searchUp('apps/cli/src/index.ts');
  const tsx = searchUp('node_modules/tsx/dist/cli.mjs');
  if (src !== undefined && tsx !== undefined) {
    return { command: process.execPath, args: [tsx, src] };
  }
  fail(
    422,
    'MUT-E004',
    'không tìm thấy CLI worker (apps/cli/dist/index.js hoặc nguồn tsx) — build CLI hoặc đặt VCS_CLI_ENTRY trỏ tới entry CLI',
  );
}

export class MutationService {
  readonly dir: string;
  readonly #deps: MutationServiceDeps;
  #running = false;
  #activeRunId: string | undefined;
  #abort: AbortController | undefined;

  constructor(dir: string, deps: MutationServiceDeps) {
    this.dir = dir;
    this.#deps = deps;
  }

  #iso(): string {
    return (this.#deps.now?.() ?? new Date()).toISOString();
  }

  #audit(ctx: AuthContext, action: string, entity: string, detail?: unknown): void {
    this.#deps.audit?.({
      actor: ctx.actor,
      role: ctx.role,
      action,
      entity,
      ...(detail !== undefined ? { detail } : {}),
    });
  }

  get running(): boolean {
    return this.#running;
  }

  get activeRunId(): string | undefined {
    return this.#activeRunId;
  }

  // --- Liệt kê ---------------------------------------------------------------

  async #projectMutants(): Promise<ProjectMutants> {
    const model = await loadProject(nodeFS(this.dir));
    const controllers: MutationControllerDto[] = model.config.controllers.map((c) => {
      if (c.mode === 'builtin' && c.vendor === 'siemens') {
        return { id: c.id, mode: c.mode, vendor: c.vendor, mutatable: true };
      }
      return {
        id: c.id,
        mode: c.mode,
        ...('vendor' in c ? { vendor: c.vendor } : {}),
        mutatable: false,
        reason:
          c.mode === 'builtin'
            ? `builtin vendor ${c.vendor} chưa có SCL SoftPlc để mutate`
            : 'controller external/PLC thật không mutate được — chỉ SCL SoftPlc',
      };
    });
    const diagnostics: Diagnostic[] = [];
    for (const c of controllers.filter((x) => !x.mutatable)) {
      diagnostics.push(
        mutDiag('MUT-W001', `controller '${c.id}' (${c.mode}) không mutate: ${c.reason ?? ''}`),
      );
    }
    const files = await listSclFiles(this.dir);
    const sclFiles: { path: string; text: string }[] = [];
    const mutants: Mutant[] = [];
    const hasMutatable = controllers.some((c) => c.mutatable);
    for (const rel of files) {
      const text = await readFile(join(this.dir, rel), 'utf8');
      sclFiles.push({ path: rel, text });
      if (!hasMutatable) continue;
      const parsed = parseScl(text, rel);
      for (const d of parsed.diagnostics.filter((x) => x.severity === 'error')) {
        diagnostics.push(
          mutDiag('MUT-E002', `parse SCL lỗi ${rel}: ${d.code}: ${d.message}`, rel),
        );
      }
      mutants.push(...listMutantsInFile(rel, text, parsed.ast.blocks));
    }
    return { mutants, files, sclFiles, tags: model.tags, controllers, diagnostics };
  }

  async listMutants(): Promise<MutationListDto> {
    const project = await this.#projectMutants();
    const inputs = this.#deps.verify.gateInputs();
    const byOperator: Record<string, number> = {};
    for (const m of project.mutants) {
      byOperator[m.operator] = (byOperator[m.operator] ?? 0) + 1;
    }
    const diagnostics = [...project.diagnostics];
    if (project.mutants.length === 0) {
      diagnostics.push(
        mutDiag(
          'MUT-E002',
          project.files.length === 0
            ? 'dự án không có file .scl nào — không sinh mutant'
            : 'không sinh mutant nào từ SCL của dự án (kiểm tra controller builtin siemens)',
        ),
      );
    }
    return {
      mutants: project.mutants.map(mutantDto),
      total: project.mutants.length,
      byOperator,
      files: project.files,
      controllers: project.controllers,
      sets: inputs.sets.map((s) => s.id),
      ...(inputs.config.mutation.minScore !== undefined
        ? { minScore: inputs.config.mutation.minScore }
        : {}),
      diagnostics,
    };
  }

  diagnostics(): Diagnostic[] {
    return [];
  }

  // --- Worker ------------------------------------------------------------------

  /**
   * Thư mục tạm worker dưới `.vcs/mutation-tmp` của dự án (cùng đĩa
   * dự án — tmp hệ thống có thể là tmpfs nhỏ/đầy; bản sao loại
   * `.vcs` nên không đệ quy). Dọn ở finally mọi đường.
   */
  async #tmpRoot(): Promise<string> {
    const root = join(this.dir, '.vcs', 'mutation-tmp');
    await mkdir(root, { recursive: true });
    return root;
  }

  async #copyProject(): Promise<string> {
    const tmp = await mkdtemp(join(await this.#tmpRoot(), 'mutant-'));
    // Copy tay đệ quy: fs.cp cấm đích nằm trong nguồn (temp dưới
    // .vcs của dự án) dù filter loại .vcs.
    const walk = async (srcDir: string, dstDir: string): Promise<void> => {
      for (const entry of await readdir(srcDir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
          const dst = join(dstDir, entry.name);
          await mkdir(dst, { recursive: true });
          await walk(join(srcDir, entry.name), dst);
        } else if (entry.isFile()) {
          await copyFile(join(srcDir, entry.name), join(dstDir, entry.name));
        }
      }
    };
    await walk(this.dir, tmp);
    return tmp;
  }

  /**
   * Chạy `vcs test` trong bản sao tạm bằng process riêng. Timeout/
   * hủy giết cả cây tiến trình (detached process group trên POSIX,
   * taskkill /T trên Windows), không để process mồ côi.
   */
  async #runWorker(
    projectDir: string,
    testIds: string[] | undefined,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<WorkerOutcome> {
    const cmd = resolveWorkerCommand(this.#deps.workerCommand);
    const reportDir = await mkdtemp(join(await this.#tmpRoot(), 'report-'));
    const started = Date.now();
    try {
      const args = [
        ...cmd.args,
        'test',
        '--report',
        reportDir,
        '--format',
        'json',
        ...(testIds !== undefined && testIds.length > 0
          ? ['--ids', testIds.join(',')]
          : []),
      ];
      let outputTail = '';
      const outcome = await new Promise<{ exitCode: number; timedOut: boolean; cancelled: boolean }>(
        (resolvePromise) => {
          let settled = false;
          let timedOut = false;
          let cancelled = false;
          const child: ChildProcess = spawn(cmd.command, args, {
            cwd: projectDir,
            detached: process.platform !== 'win32',
            stdio: ['ignore', 'pipe', 'pipe'],
            env: { ...process.env, VCS_MUTATION_WORKER: '1' },
          });
          const killTree = (): void => {
            if (child.pid === undefined) return;
            if (process.platform === 'win32') {
              spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
                stdio: 'ignore',
              });
            } else {
              try {
                process.kill(-child.pid, 'SIGKILL');
              } catch {
                child.kill('SIGKILL');
              }
            }
          };
          const timer = setTimeout(() => {
            timedOut = true;
            killTree();
          }, timeoutMs);
          const onAbort = (): void => {
            cancelled = true;
            killTree();
          };
          if (signal !== undefined) {
            if (signal.aborted) onAbort();
            else signal.addEventListener('abort', onAbort, { once: true });
          }
          // Xả stdout/stderr tránh đầy pipe treo worker; giữ đuôi
          // để chẩn đoán exit lạ (không nuốt lỗi im lặng).
          const capture = (chunk: Buffer): void => {
            outputTail = (outputTail + chunk.toString('utf8')).slice(-2000);
          };
          child.stdout?.on('data', capture);
          child.stderr?.on('data', capture);
          child.on('error', () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            signal?.removeEventListener('abort', onAbort);
            resolvePromise({ exitCode: -1, timedOut, cancelled });
          });
          child.on('close', (code) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            signal?.removeEventListener('abort', onAbort);
            resolvePromise({
              exitCode: timedOut ? -2 : (code ?? -1),
              timedOut,
              cancelled,
            });
          });
        },
      );
      let passed = 0;
      let failed = 0;
      let errored = 0;
      let total = 0;
      try {
        const text = await readFile(join(reportDir, 'results.json'), 'utf8');
        const validated = validateRunResult(JSON.parse(text) as unknown);
        if (validated.ok) {
          const s = (validated.value as { summary: { pass: number; fail: number; error: number; total: number } }).summary;
          passed = s.pass;
          failed = s.fail;
          errored = s.error;
          total = s.total;
        }
      } catch {
        // Không có results.json (worker chết sớm/timeout): số 0 tường
        // minh, exit code quyết định trạng thái mutant.
      }
      return {
        exitCode: outcome.exitCode,
        passed,
        failed,
        errored,
        total,
        wallMs: Date.now() - started,
        timedOut: outcome.timedOut,
        cancelled: outcome.cancelled,
        outputTail,
      };
    } finally {
      await rm(reportDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }

  async #runMutantOnce(
    mutant: Mutant,
    testIds: string[] | undefined,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<{ status: 'killed' | 'alive' | 'error'; outcome: WorkerOutcome; reason?: string }> {
    const tmpDir = await this.#copyProject();
    try {
      const target = join(tmpDir, mutant.file);
      const original = await readFile(target, 'utf8');
      await writeFile(target, applyMutant(original, mutant), 'utf8');
      const outcome = await this.#runWorker(tmpDir, testIds, timeoutMs, signal);
      if (outcome.cancelled) {
        return { status: 'error', outcome, reason: 'hủy bởi người dùng' };
      }
      if (outcome.exitCode === 0) return { status: 'alive', outcome };
      if (outcome.exitCode === 1 || outcome.exitCode === 2) {
        return { status: 'killed', outcome };
      }
      return {
        status: 'error',
        outcome,
        reason: outcome.timedOut
          ? `worker timeout ${String(timeoutMs)}ms`
          : `worker exit ${String(outcome.exitCode)}: ${outcome.outputTail.trim().slice(-500)}`,
      };
    } finally {
      await rm(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }

  #checkValid(project: ProjectMutants, mutant: Mutant): string | undefined {
    const files = project.sclFiles.map((f) =>
      f.path === mutant.file
        ? { path: f.path, text: applyMutant(f.text, mutant) }
        : f,
    );
    const mutated = files.find((f) => f.path === mutant.file)?.text ?? '';
    const parseErrors = parseScl(mutated, mutant.file).diagnostics.filter(
      (d) => d.severity === 'error',
    );
    if (parseErrors.length > 0) {
      return `parse: ${parseErrors.map((d) => d.message).join('; ')}`;
    }
    const compiled = compileProject(files, { tags: project.tags });
    const errors = compiled.diagnostics.filter((d) => d.severity === 'error');
    if (errors.length > 0) {
      return `compile: ${errors.map((d) => `${d.code}: ${d.message}`).join('; ')}`;
    }
    return undefined;
  }

  // --- Chạy --------------------------------------------------------------------

  #assertLaneFree(): void {
    if (this.#running) {
      fail(409, 'MUT-E004', 'đang có mutation chạy trong lane cpu — chờ xong/hủy rồi chạy lại');
    }
    const jobs = this.#deps.jobs;
    if (jobs !== undefined) {
      const busy = jobs
        .list({ limit: 100, offset: 0 })
        .items.some(
          (j) =>
            j.lane === 'cpu' &&
            (j.state === 'running' || j.state === 'queued' || j.state === 'cancelling'),
        );
      if (busy) {
        fail(409, 'MUT-E004', 'lane cpu đang bận job khác — chờ xong/hủy rồi chạy mutation');
      }
    }
  }

  /** Chạy qua JobService lane cpu (API/UI): trả job summary ngay. */
  submitRun(ctx: AuthContext, body: MutationRunBody): JobSummary & { runId?: string } {
    if (ctx.role !== 'engineer') {
      fail(403, 'MUT-E007', `vai ${ctx.role} không chạy mutation — chỉ engineer`);
    }
    const parsed = parseRunBody(body);
    this.#assertLaneFree();
    const jobs = this.#deps.jobs;
    if (jobs === undefined) fail(409, 'MUT-E004', 'JobService không khả dụng trong phiên này');
    const holder: { runId?: string } = {};
    const summary = jobs.submit({
      kind: 'mutation-run',
      lane: 'cpu',
      params: parsed,
      actor: ctx.actor,
      role: ctx.role,
      handler: async (job) => {
        const detail = await this.runMutation(ctx, parsed, {
          signal: job.signal,
          onProgress: (done, total, label) => {
            job.progress(total === 0 ? 100 : Math.round((done / total) * 100), label);
          },
          onRunCreated: (runId) => {
            holder.runId = runId;
          },
        });
        const score = detail.score;
        job.log(
          `MUT run ${detail.id}: thô ${score?.rawScorePercent?.toFixed(1) ?? '—'}% (${String(score?.killed ?? 0)}/${String(score?.rawDenominator ?? 0)}), đã phân loại ${score?.classifiedScorePercent?.toFixed(1) ?? '—'}% (${String(score?.killed ?? 0)}/${String(score?.classifiedDenominator ?? 0)})`,
        );
        return {
          result: detail,
          resultArtifact: {
            data: JSON.stringify(detail, null, 2),
            kind: 'mutation-run',
            mime: 'application/json',
          },
        };
      },
    });
    return { ...summary, ...(holder.runId !== undefined ? { runId: holder.runId } : {}) };
  }

  /** Hủy lượt đang chạy (engineer): giết worker, run đóng cancelled. */
  cancelRun(ctx: AuthContext, runId: string): { runId: string; cancelling: boolean } {
    if (ctx.role !== 'engineer') {
      fail(403, 'MUT-E007', `vai ${ctx.role} không hủy mutation — chỉ engineer`);
    }
    const run = this.#deps.repo.getRun(runId);
    if (run === undefined || run.kind !== 'mutation') {
      fail(404, 'MUT-E006', `run mutation '${runId}' không tìm thấy`);
    }
    if (this.#activeRunId !== runId || this.#abort === undefined) {
      fail(409, 'MUT-E004', `run mutation '${runId}' không đang chạy trong phiên này (status ${run.status})`);
    }
    this.#abort.abort();
    this.#audit(ctx, 'mutation.run.cancel.requested', runId, {});
    return { runId, cancelling: true };
  }

  /**
   * Chạy đồng bộ (job handler + CLI + test): validate → insert run
   * running → baseline 100% PASS → từng mutant worker → ghi kết
   * quả chỉ-thêm → đóng run một lần + audit. Hủy: kết quả đã xong
   * giữ nguyên, run cancelled.
   */
  async runMutation(
    ctx: AuthContext,
    body: MutationRunBody,
    opts: {
      signal?: AbortSignal;
      onProgress?: (done: number, total: number, label: string) => void;
      onRunCreated?: (runId: string) => void;
      source?: 'live' | 'cli';
    } = {},
  ): Promise<MutationRunDetailDto> {
    if (ctx.role !== 'engineer') {
      fail(403, 'MUT-E007', `vai ${ctx.role} không chạy mutation — chỉ engineer`);
    }
    if (this.#running) {
      fail(409, 'MUT-E004', 'đang có mutation chạy — chờ xong/hủy rồi chạy lại');
    }
    const parsed = parseRunBody(body);
    const workers = Math.max(
      1,
      Math.min(parsed.workers ?? Math.min(4, cpus().length), cpus().length, 16),
    );
    const project = await this.#projectMutants();
    if (project.mutants.length === 0) {
      fail(
        422,
        'MUT-E002',
        project.files.length === 0
          ? 'dự án không có file .scl nào — không sinh mutant'
          : 'không sinh mutant nào từ SCL SoftPlc của dự án (controller external không mutate)',
      );
    }
    const pool =
      parsed.operators === undefined
        ? project.mutants
        : project.mutants.filter((m) => parsed.operators?.includes(m.operator));
    if (pool.length === 0) {
      fail(
        422,
        'MUT-E002',
        `không mutant nào thuộc toán tử ${parsed.operators?.join(',') ?? ''} trong dự án`,
      );
    }
    let testIds: string[] | undefined;
    if (parsed.setId !== undefined) {
      const inputs = this.#deps.verify.gateInputs();
      const set = inputs.sets.find((s) => s.id === parsed.setId);
      if (set === undefined) {
        fail(422, 'MUT-E001', `set '${parsed.setId}' không có trong verify/sets.yaml`);
      }
      testIds = resolveSetTestIds(set, inputs.tests);
      if (testIds.length === 0) {
        fail(422, 'MUT-E001', `set '${parsed.setId}' không resolve ra test nào`);
      }
    }
    const sample = sampleMutants(project.mutants, {
      sample: parsed.sample,
      seed: parsed.seed,
      ...(parsed.operators !== undefined ? { operators: parsed.operators } : {}),
    });
    // Mẫu yêu cầu có thể lớn hơn pool (sample trần 1000, pool
    // crusher 155): sample ghi vào selection/summary/trend/gói là
    // mẫu HIỆU DỤNG = số mutant thật chạy, yêu cầu gốc giữ ở
    // requestedSample — không thì run done không đóng gói được
    // (run.sample lệch sampleIds) và trend khai mẫu giả.
    const effectiveSample = sample.length;

    const runId = newRecordId('run');
    const started = this.#iso();
    const attachment = this.#deps.runStore.baseline.attachment();
    const selection = {
      mutation: {
        sample: effectiveSample,
        requestedSample: parsed.sample,
        seed: parsed.seed,
        operators: parsed.operators ?? null,
        setId: parsed.setId ?? null,
        testIds: testIds ?? null,
        workers,
        timeoutMs: parsed.timeoutMs,
        totalMutants: project.mutants.length,
        poolMutants: pool.length,
        sampleIds: sample.map((m) => m.id),
        controllers: project.controllers,
      },
      baseline: attachment.selectionBaseline,
    };
    this.#deps.repo.insertRun({
      id: runId,
      kind: 'mutation',
      started,
      status: 'running',
      actor: ctx.actor,
      role: ctx.role,
      seed: parsed.seed,
      source: opts.source ?? 'live',
      controllerMode: 'softplc-scl',
      ...(parsed.setId !== undefined ? { setIds: [parsed.setId] } : {}),
      ...(attachment.baselineId !== undefined
        ? { baselineId: attachment.baselineId }
        : {}),
      selection,
    });
    opts.onRunCreated?.(runId);
    this.#running = true;
    this.#activeRunId = runId;
    const abort = new AbortController();
    this.#abort = abort;
    const onExternalAbort = (): void => { abort.abort(); };
    if (opts.signal !== undefined) {
      if (opts.signal.aborted) abort.abort();
      else opts.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const signal = abort.signal;
    // Qua hàm để TS không narrow aborted=false (abort bất đồng bộ).
    const isAborted = (): boolean => signal.aborted;
    try {
      // Baseline gốc 100% PASS mới chạy mutant (Q1=A, B57).
      opts.onProgress?.(0, sample.length, 'baseline');
      const baselineTmp = await this.#copyProject();
      let baseline: WorkerOutcome;
      try {
        baseline = await this.#runWorker(baselineTmp, testIds, parsed.timeoutMs, signal);
      } finally {
        await rm(baselineTmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      }
      if (isAborted()) {
        throw new MutationServiceError(409, [
          mutDiag('MUT-E004', 'mutation bị hủy trong lúc chạy baseline'),
        ]);
      }
      if (baseline.exitCode !== 0 || baseline.failed + baseline.errored > 0) {
        const message = `baseline không 100% PASS (exit ${String(baseline.exitCode)}, passed ${String(baseline.passed)}/${String(baseline.total)}, fail ${String(baseline.failed)}, error ${String(baseline.errored)}) — dừng, không chạy mutant. Worker: ${baseline.outputTail.trim().slice(-500)}`;
        this.#deps.repo.closeRun(runId, {
          ended: this.#iso(),
          status: 'error',
          summary: {
            error: message,
            baseline: {
              exitCode: baseline.exitCode,
              passed: baseline.passed,
              failed: baseline.failed,
              errored: baseline.errored,
              total: baseline.total,
            },
            totalMutants: project.mutants.length,
            sample: effectiveSample,
            seed: parsed.seed,
          },
        });
        this.#audit(ctx, 'mutation.run.baseline-failed', runId, {
          baseline: { exitCode: baseline.exitCode, passed: baseline.passed, failed: baseline.failed, errored: baseline.errored, total: baseline.total },
        });
        fail(422, 'MUT-E003', message);
      }

      let done = 0;
      let next = 0;
      const runOne = async (): Promise<void> => {
        while (next < sample.length) {
          if (isAborted()) return;
          const mutant = sample[next] as Mutant;
          next += 1;
          const invalidReason = this.#checkValid(project, mutant);
          let record: MutationResultRecord;
          if (invalidReason !== undefined) {
            record = {
              runId,
              mutantId: mutant.id,
              operator: mutant.operator,
              file: mutant.file,
              line: mutant.line,
              col: mutant.col,
              description: mutant.description,
              spliceOffset: mutant.offset,
              spliceLength: mutant.length,
              original: mutant.original ?? '',
              replacement: mutant.replacement,
              status: 'invalid',
              reason: invalidReason,
            };
          } else {
            let r = await this.#runMutantOnce(mutant, testIds, parsed.timeoutMs, signal);
            if (r.status === 'error' && !isAborted()) {
              // Thử lại 1 lần (B54) trừ khi đang hủy.
              r = await this.#runMutantOnce(mutant, testIds, parsed.timeoutMs, signal);
            }
            if (isAborted() && r.reason === 'hủy bởi người dùng') {
              // Mutant đang chạy lúc hủy: không ghi kết quả giả.
              return;
            }
            record = {
              runId,
              mutantId: mutant.id,
              operator: mutant.operator,
              file: mutant.file,
              line: mutant.line,
              col: mutant.col,
              description: mutant.description,
              spliceOffset: mutant.offset,
              spliceLength: mutant.length,
              original: mutant.original ?? '',
              replacement: mutant.replacement,
              status: r.status,
              exitCode: r.outcome.exitCode,
              failedTests: r.outcome.failed + r.outcome.errored,
              wallMs: r.outcome.wallMs,
              ...(r.reason !== undefined ? { reason: r.reason } : {}),
            };
          }
          this.#deps.repo.insertMutationResult(record);
          done += 1;
          opts.onProgress?.(done, sample.length, `${mutant.id} ${record.status}`);
        }
      };
      await Promise.all(Array.from({ length: workers }, () => runOne()));

      const results = this.#deps.repo.listMutationResults(runId);
      const score = computeMutationScore(
        results.map((r) => ({ id: r.mutantId, status: r.status })),
      );
      const cancelled = isAborted();
      const summary = {
        sample: effectiveSample,
        seed: parsed.seed,
        totalMutants: project.mutants.length,
        baseline: {
          exitCode: baseline.exitCode,
          passed: baseline.passed,
          failed: baseline.failed,
          errored: baseline.errored,
          total: baseline.total,
        },
        score: scoreDto(score),
        baselineState: attachment.selectionBaseline.state,
        ...(cancelled ? { error: 'mutation bị hủy bởi người dùng' } : {}),
      };
      const resultArtifact = await this.#deps.artifacts.put(
        Buffer.from(
          `${JSON.stringify({ runId, selection: selection.mutation, baseline: summary.baseline, score: summary.score, results }, null, 2)}\n`,
          'utf8',
        ),
        { kind: 'mutation-result', mime: 'application/json', meta: { runId } },
      );
      this.#deps.repo.closeRun(runId, {
        ended: this.#iso(),
        status: cancelled ? 'cancelled' : 'done',
        summary,
        resultsArtifact: resultArtifact.id,
      });
      this.#audit(ctx, cancelled ? 'mutation.run.cancelled' : 'mutation.run.completed', runId, {
        sample: effectiveSample,
        seed: parsed.seed,
        score: summary.score,
        baselineState: attachment.selectionBaseline.state,
        ...(attachment.baselineId !== undefined
          ? { baselineId: attachment.baselineId }
          : {}),
      });
      if (cancelled) {
        throw new MutationServiceError(409, [
          mutDiag(
            'MUT-E004',
            `mutation run ${runId} bị hủy — ${String(results.length)}/${String(sample.length)} mutant đã ghi kết quả`,
          ),
        ]);
      }
      return this.getRun(runId);
    } catch (err) {
      // Đóng run nếu còn mở (baseline-fail/cancelled đã đóng ở trên).
      try {
        const run = this.#deps.repo.getRun(runId);
        if (run !== undefined && run.ended === undefined) {
          const cancelled = isAborted();
          const results = this.#deps.repo.listMutationResults(runId);
          const score = computeMutationScore(
            results.map((r) => ({ id: r.mutantId, status: r.status })),
          );
          this.#deps.repo.closeRun(runId, {
            ended: this.#iso(),
            status: cancelled ? 'cancelled' : 'error',
            summary: {
              sample: effectiveSample,
              seed: parsed.seed,
              totalMutants: project.mutants.length,
              score: scoreDto(score),
              error: err instanceof Error ? err.message : String(err),
            },
          });
          this.#audit(ctx, cancelled ? 'mutation.run.cancelled' : 'mutation.run.failed', runId, {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      } catch {
        // Run đã đóng — không che lỗi gốc.
      }
      if (err instanceof MutationServiceError) throw err;
      throw new MutationServiceError(422, [
        mutDiag(
          'MUT-E004',
          `chạy mutation thất bại: ${err instanceof Error ? err.message : String(err)}`,
        ),
      ]);
    } finally {
      opts.signal?.removeEventListener('abort', onExternalAbort);
      this.#running = false;
      this.#activeRunId = undefined;
      this.#abort = undefined;
    }
  }

  // --- Đọc / phân loại / trend ---------------------------------------------------

  #scoreOf(runId: string): MutationScore {
    const results = this.#deps.repo.listMutationResults(runId);
    const current = currentClassifications(
      this.#deps.repo.listMutationClassifications(runId),
    );
    return computeMutationScore(
      results.map((r) => ({ id: r.mutantId, status: r.status })),
      new Map(
        [...current.entries()].map(([id, rec]) => [id, rec.kind] as [string, MutationClassificationKind]),
      ),
    );
  }

  #runDto(run: RunRecord): MutationRunDto {
    const summary = (run.summary ?? {}) as Record<string, unknown>;
    const selection = (run.selection ?? {}) as {
      mutation?: {
        sample?: number;
        seed?: number;
        operators?: string[] | null;
        setId?: string | null;
        workers?: number;
        timeoutMs?: number;
        totalMutants?: number;
      };
      baseline?: { state?: string };
    };
    const mut = selection.mutation;
    const hasResults = run.ended !== undefined;
    return {
      id: run.id,
      status: run.status,
      ...(run.started !== undefined ? { started: run.started } : {}),
      ...(run.ended !== undefined ? { ended: run.ended } : {}),
      ...(run.actor !== undefined ? { actor: run.actor } : {}),
      ...(run.baselineId !== undefined ? { baselineId: run.baselineId } : {}),
      ...(selection.baseline?.state !== undefined
        ? { baselineState: selection.baseline.state }
        : {}),
      ...(mut?.sample !== undefined ? { sample: mut.sample } : {}),
      ...(mut?.seed !== undefined ? { seed: mut.seed } : run.seed !== undefined ? { seed: run.seed } : {}),
      ...(mut?.operators !== undefined && mut.operators !== null
        ? { operators: mut.operators }
        : {}),
      ...(mut?.setId !== undefined && mut.setId !== null ? { setId: mut.setId } : {}),
      ...(mut?.workers !== undefined ? { workers: mut.workers } : {}),
      ...(mut?.timeoutMs !== undefined ? { timeoutMs: mut.timeoutMs } : {}),
      ...(mut?.totalMutants !== undefined ? { totalMutants: mut.totalMutants } : {}),
      ...(summary['baseline'] !== undefined
        ? { baseline: summary['baseline'] as NonNullable<MutationRunDto['baseline']> }
        : {}),
      // Score tính lại từ DB (phân loại sau đóng run đổi score đã
      // phân loại) — summary chỉ là snapshot lúc đóng.
      ...(hasResults ? { score: scoreDto(this.#scoreOf(run.id)) } : {}),
      ...(typeof summary['error'] === 'string' ? { error: summary['error'] } : {}),
    };
  }

  listRuns(limit = 50): { items: MutationRunDto[]; total: number } {
    const page = this.#deps.repo.listRuns({ kind: 'mutation', limit, offset: 0 });
    return { items: page.items.map((r) => this.#runDto(r)), total: page.total };
  }

  getRun(runId: string): MutationRunDetailDto {
    const run = this.#deps.repo.getRun(runId);
    if (run === undefined || run.kind !== 'mutation') {
      fail(404, 'MUT-E006', `run mutation '${runId}' không tìm thấy`);
    }
    const classifications = this.#deps.repo.listMutationClassifications(runId);
    const current = currentClassifications(classifications);
    const results: MutationResultDto[] = this.#deps.repo
      .listMutationResults(runId)
      .map((r) => {
        const cls = current.get(r.mutantId);
        return {
          id: r.mutantId,
          operator: r.operator,
          file: r.file,
          line: r.line,
          col: r.col,
          description: r.description,
          offset: r.spliceOffset,
          length: r.spliceLength,
          original: r.original,
          replacement: r.replacement,
          status: r.status,
          ...(r.exitCode !== undefined ? { exitCode: r.exitCode } : {}),
          ...(r.failedTests !== undefined ? { failedTests: r.failedTests } : {}),
          ...(r.wallMs !== undefined ? { wallMs: r.wallMs } : {}),
          ...(r.reason !== undefined ? { reason: r.reason } : {}),
          ...(cls !== undefined ? { classification: classificationDto(cls, true) } : {}),
        };
      });
    // Thứ tự tất định theo sampleIds của selection (worker song
    // song ghi theo thứ tự xong — hiển thị/báo cáo không đổi theo
    // lịch chạy).
    const sampleIds =
      ((run.selection ?? {}) as { mutation?: { sampleIds?: string[] } }).mutation
        ?.sampleIds ?? [];
    const order = new Map(sampleIds.map((id, i) => [id, i] as const));
    results.sort(
      (a, b) =>
        (order.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
        (order.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    );
    return {
      ...this.#runDto(run),
      results,
      classifications: classifications.map((c) =>
        classificationDto(c, current.get(c.mutantId)?.id === c.id),
      ),
      ...(run.selection !== undefined ? { selection: run.selection } : {}),
    };
  }

  /** Phân loại mutant sống: engineer + lý do, supersedes + audit. */
  classify(
    ctx: AuthContext,
    runId: string,
    body: MutationClassifyBody,
  ): MutationRunDetailDto {
    if (ctx.role !== 'engineer') {
      fail(403, 'MUT-E007', `vai ${ctx.role} không phân loại mutant — chỉ engineer`);
    }
    if (body.reason.trim().length < 3) {
      fail(422, 'MUT-E005', 'phân loại mutant bắt buộc lý do (≥3 ký tự)');
    }
    const run = this.#deps.repo.getRun(runId);
    if (run === undefined || run.kind !== 'mutation') {
      fail(404, 'MUT-E006', `run mutation '${runId}' không tìm thấy`);
    }
    if (run.ended === undefined || run.status !== 'done') {
      fail(
        422,
        'MUT-E005',
        `run '${runId}' status=${run.status} chưa đóng done — chỉ phân loại trên run đã đóng`,
      );
    }
    const result = this.#deps.repo
      .listMutationResults(runId)
      .find((r) => r.mutantId === body.mutantId);
    if (result === undefined) {
      fail(404, 'MUT-E006', `mutant '${body.mutantId}' không có trong run '${runId}'`);
    }
    if (result.status !== 'alive') {
      fail(
        422,
        'MUT-E005',
        `mutant '${body.mutantId}' status=${result.status} — chỉ phân loại mutant alive`,
      );
    }
    const current = currentClassifications(
      this.#deps.repo.listMutationClassifications(runId),
    ).get(body.mutantId);
    const rec: MutationClassificationRecord = {
      id: newRecordId('mutcls'),
      runId,
      mutantId: body.mutantId,
      kind: body.kind,
      reason: body.reason.trim(),
      actor: ctx.actor,
      role: ctx.role,
      at: this.#iso(),
      ...(current !== undefined ? { supersedesId: current.id } : {}),
    };
    this.#deps.repo.insertMutationClassification(rec);
    this.#audit(ctx, 'mutation.classified', runId, {
      mutantId: body.mutantId,
      kind: body.kind,
      reason: rec.reason,
      classificationId: rec.id,
      ...(current !== undefined ? { supersedesId: current.id } : {}),
    });
    return this.getRun(runId);
  }

  /** Trend mutation thật từ run done (cũ → mới), rỗng khi chưa có. */
  trend(limit = 100): MutationTrendDto {
    const runs = this.#deps.repo
      .listRuns({ kind: 'mutation', status: 'done', limit, offset: 0 })
      .items.filter((r) => r.ended !== undefined)
      .sort((a, b) => ((a.started ?? '') < (b.started ?? '') ? -1 : 1));
    const points: MutationTrendPointDto[] = runs.map((run) => {
      const score = scoreDto(this.#scoreOf(run.id));
      const selection = (run.selection ?? {}) as {
        mutation?: { sample?: number; seed?: number };
      };
      return {
        runId: run.id,
        started: run.started ?? '',
        sample: selection.mutation?.sample ?? score.sample,
        ...(selection.mutation?.seed !== undefined
          ? { seed: selection.mutation.seed }
          : run.seed !== undefined
            ? { seed: run.seed }
            : {}),
        killed: score.killed,
        alive: score.alive,
        invalid: score.invalid,
        error: score.error,
        equivalent: score.equivalent,
        rawScorePercent: score.rawScorePercent,
        rawDenominator: score.rawDenominator,
        classifiedScorePercent: score.classifiedScorePercent,
        classifiedDenominator: score.classifiedDenominator,
        ...(run.baselineId !== undefined ? { baselineId: run.baselineId } : {}),
      };
    });
    const latest = points.at(-1);
    return { points, ...(latest !== undefined ? { latest } : {}) };
  }

  /** Đầu vào gói mutation (report-service dùng ở commit báo cáo). */
  packageInputs(runId: string): { detail: MutationRunDetailDto } {
    return { detail: this.getRun(runId) };
  }
}
