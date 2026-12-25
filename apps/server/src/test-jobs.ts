// Job chạy test phía server (P3.8, B68–B70).
// Chạy in-process (không spawn CLI); một job tại một thời điểm;
// kết quả lưu `.vcs/test-runs/<jobId>/` (results.json + report.html +
// junit.xml), không commit. Job list chỉ giữ trong bộ nhớ.

import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
  RunResult,
  RunSelection,
  SimulationFactory,
  TestResult,
  TestRunnerMetaInput,
} from '@vcs/testing';
import {
  TestRunner,
  buildReportHtml,
  computeProjectHash,
  loadTestFile,
  syntheticTestResult,
  toJUnitXml,
} from '@vcs/testing';
import type { RunStoreService } from './run-store-service.js';
import type { ProjectModel } from '@vcs/project';
import { loadProject, nodeFS } from '@vcs/project';
import type { JobService } from './jobs.js';

export interface TestJobInput {
  /** File test tương đối gốc project, vd `tests/generated/ce.test.yaml`. */
  files: string[];
  seed?: number;
  grep?: string;
  tag?: string;
  failFast?: boolean;
  testIds?: string[];
}

export type TestJobStatus = 'running' | 'done' | 'error' | 'cancelled';

export interface TestJob {
  id: string;
  status: TestJobStatus;
  input: TestJobInput;
  startedAt: string;
  finishedAt?: string;
  /** Lỗi chạy (load project / file test), không phải FAIL của test. */
  error?: string;
  results?: RunResult;
  /** RunStore run id (P6.3.5) khi persist chính thức. */
  runId?: string;
}

const MAX_JOBS = 50;

export class TestJobStore {
  readonly #jobs = new Map<string, TestJob>();
  readonly #projectDir: string;
  /** Tạo factory MỚI cho mỗi job — bundle/host không dùng lại xuyên job. */
  readonly #createFactory: () => SimulationFactory;
  readonly #onProgress: (
    jobId: string,
    done: number,
    total: number,
    lastId: string,
    lastStatus: string,
  ) => void;
  #counter = 0;
  #running = false;
  readonly #jobService: JobService | undefined;
  /** P6.3.5: persist run chính thức vào RunStore (draft không qua đây). */
  readonly #runStore: RunStoreService | undefined;

  constructor(
    projectDir: string,
    createFactory: () => SimulationFactory,
    onProgress: (
      jobId: string,
      done: number,
      total: number,
      lastId: string,
      lastStatus: string,
    ) => void,
    jobService?: JobService,
    runStore?: RunStoreService,
  ) {
    this.#projectDir = projectDir;
    this.#createFactory = createFactory;
    this.#onProgress = onProgress;
    this.#jobService = jobService;
    this.#runStore = runStore;
  }

  get(id: string): TestJob | undefined {
    return this.#jobs.get(id);
  }

  /** B69: đang có job chạy → 409 ở route; job mới không xếp hàng. */
  get running(): boolean {
    return this.#running;
  }

  /**
   * Tạo + chạy job (bất đồng bộ — route trả jobId ngay, client poll).
   * P6.0.2: có JobService → chạy lane sim, hàng jobs + artifact kết quả,
   * hủy được qua /api/v1/jobs/:id/cancel; bề mặt /api/v1/test/* giữ nguyên
   * (B69: job test thứ hai vẫn 409 ở route qua `running`).
   */
  start(input: TestJobInput): TestJob {
    this.#running = true;
    if (this.#jobService !== undefined) {
      const holder: { job?: TestJob; runId?: string } = {};
      const summary = this.#jobService.submit({
        kind: 'test-run',
        lane: 'sim',
        params: input,
        handler: async (ctx) => {
          try {
            const model = await loadProject(nodeFS(this.#projectDir));
            const results = await runSuiteInProcess(
              this.#projectDir,
              model,
              this.#createFactory(),
              input,
              {
                signal: ctx.signal,
                onProgress: (done, total, lastId, lastStatus) => {
                  ctx.progress(total === 0 ? 100 : (done / total) * 100, lastId);
                  ctx.log(`${String(done)}/${String(total)} ${lastId}: ${lastStatus}`);
                  this.#onProgress(ctx.id, done, total, lastId, lastStatus);
                },
              },
            );
            await persistTestRun(this.#projectDir, ctx.id, results);
            if (this.#runStore !== undefined && holder.runId !== undefined) {
              await this.#runStore.closeWithResult(holder.runId, results, {
                status: ctx.signal.aborted ? 'cancelled' : 'done',
              });
            }
            const job = holder.job as TestJob;
            job.results = results;
            job.status = ctx.signal.aborted ? 'cancelled' : 'done';
            return {
              result: { summary: results.summary, resultsHash: results.resultsHash },
              resultArtifact: {
                data: `${JSON.stringify(results, null, 2)}\n`,
                kind: 'test-results',
                mime: 'application/json',
              },
            };
          } catch (err) {
            if (this.#runStore !== undefined && holder.runId !== undefined) {
              this.#runStore.failRun(
                holder.runId,
                ctx.signal.aborted ? 'cancelled' : 'error',
                err instanceof Error ? err.message : String(err),
              );
            }
            const job = holder.job;
            if (job !== undefined) {
              job.status = ctx.signal.aborted ? 'cancelled' : 'error';
              job.error = err instanceof Error ? err.message : String(err);
            }
            throw err;
          } finally {
            if (holder.job !== undefined) {
              holder.job.finishedAt = new Date().toISOString();
            }
            this.#running = false;
          }
        },
      });
      const job: TestJob = {
        id: summary.id,
        status: 'running',
        input,
        startedAt: summary.createdAt,
      };
      holder.job = job;
      if (this.#runStore !== undefined) {
        holder.runId = this.#runStore.beginRun({
          selection: input,
          ...(input.seed !== undefined ? { seed: input.seed } : {}),
        });
        job.runId = holder.runId;
      }
      this.#jobs.set(job.id, job);
      this.#trim();
      return job;
    }
    this.#counter += 1;
    const id = `job-${String(this.#counter).padStart(4, '0')}`;
    const job: TestJob = { id, status: 'running', input, startedAt: new Date().toISOString() };
    if (this.#runStore !== undefined) {
      job.runId = this.#runStore.beginRun({
        selection: input,
        ...(input.seed !== undefined ? { seed: input.seed } : {}),
      });
    }
    this.#jobs.set(id, job);
    this.#trim();
    void this.#run(job).finally(() => {
      this.#running = false;
    });
    return job;
  }

  #trim(): void {
    if (this.#jobs.size > MAX_JOBS) {
      const oldest = this.#jobs.keys().next().value;
      if (oldest !== undefined) this.#jobs.delete(oldest);
    }
  }

  async #run(job: TestJob): Promise<void> {
    try {
      const model = await loadProject(nodeFS(this.#projectDir));
      const results = await runSuiteInProcess(this.#projectDir, model, this.#createFactory(), job.input, {
        onProgress: (done, total, lastId, lastStatus) => {
          this.#onProgress(job.id, done, total, lastId, lastStatus);
        },
      });
      await persistTestRun(this.#projectDir, job.id, results);
      if (this.#runStore !== undefined && job.runId !== undefined) {
        await this.#runStore.closeWithResult(job.runId, results, { status: 'done' });
      }
      job.results = results;
      job.status = 'done';
    } catch (err) {
      if (this.#runStore !== undefined && job.runId !== undefined) {
        this.#runStore.failRun(job.runId, 'error', err instanceof Error ? err.message : String(err));
      }
      job.status = 'error';
      job.error = err instanceof Error ? err.message : String(err);
    } finally {
      job.finishedAt = new Date().toISOString();
    }
  }
}

/**
 * Chạy suite in-process, y hệt `vcs test` (cùng factory + cùng seed →
 * cùng resultsHash — parity UI vs CLI, B68).
 */
export async function runSuiteInProcess(
  projectDir: string,
  model: ProjectModel,
  factory: SimulationFactory,
  input: TestJobInput,
  hooks: {
    onProgress: (done: number, total: number, lastId: string, lastStatus: string) => void;
    /** P6.0.2: hủy giữa các test (JobService AbortSignal). */
    signal?: AbortSignal;
  },
): Promise<RunResult> {
  const seed = input.seed ?? model.config.seed;
  const stepMs = model.config.simulation.stepMs;
  const plcScanMs = model.config.simulation.plcScanMs;
  const programs = [];
  const preMade: TestResult[] = [];
  for (const file of input.files) {
    const text = await readFile(join(projectDir, file), 'utf8');
    const loaded = loadTestFile(text, file);
    if (loaded.program === undefined) {
      for (const d of loaded.diagnostics) {
        preMade.push(
          syntheticTestResult({
            id: `load:${file}`,
            suite: 'load',
            status: 'ERROR',
            seed,
            error: { code: d.code, message: d.message },
          }),
        );
      }
      continue;
    }
    programs.push(loaded.program);
  }
  // Meta mirror `vcs test` (CLI): project/lang/step từ config, không
  // từ model root (model.name / model.language không tồn tại).
  const controller = model.config.controllers[0];
  const git = gitInfo(projectDir);
  const meta: TestRunnerMetaInput = {
    project: model.config.name,
    ...(controller !== undefined
      ? {
          controller: {
            id: controller.id,
            mode: controller.mode,
            ...(controller.mode === 'builtin'
              ? {
                  vendor: controller.vendor,
                  ...(controller.model !== undefined ? { model: controller.model } : {}),
                }
              : {}),
          },
        }
      : {}),
    vcsVersion: '0.1.0',
    projectHash: await projectHashOf(projectDir, model, input.files),
    ...(git.commit !== undefined ? { gitCommit: git.commit } : {}),
    ...(git.dirty !== undefined ? { gitDirty: git.dirty } : {}),
    seed,
    sim: { stepMs, plcScanMs, timeScale: 'max' },
    lang: model.config.language,
  };
  const runner = new TestRunner({
    factory,
    meta,
    ...(hooks.signal !== undefined ? { signal: hooks.signal } : {}),
    onProgress: (p) => {
      hooks.onProgress(p.done, p.total, p.lastId, p.lastStatus);
    },
  });
  const selection: RunSelection = {};
  if (input.testIds !== undefined) selection.testIds = input.testIds;
  if (input.grep !== undefined) selection.grep = input.grep;
  if (input.tag !== undefined) selection.tag = input.tag;
  if (input.failFast === true) selection.failFast = true;
  if (input.seed !== undefined) selection.seed = input.seed;
  return runner.runSuiteAsync(programs, selection, preMade);
}

/** B70: lưu kết quả job xuống `.vcs/test-runs/<jobId>/`. */
export async function persistTestRun(
  projectDir: string,
  jobId: string,
  results: RunResult,
): Promise<string> {
  const dir = join(projectDir, '.vcs', 'test-runs', jobId);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'results.json'), `${JSON.stringify(results, null, 2)}\n`, 'utf8');
  await writeFile(join(dir, 'report.html'), buildReportHtml(results), 'utf8');
  await writeFile(join(dir, 'junit.xml'), toJUnitXml(results), 'utf8');
  return dir;
}

function gitInfo(dir: string): { commit?: string; dirty?: boolean } {
  try {
    const commit = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const status = execFileSync('git', ['-C', dir, 'status', '--porcelain'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return { commit, dirty: status !== '' };
  } catch {
    return {};
  }
}

/** Cùng tập file hash như CLI vcs test (flaky nhóm chung CLI/UI). */
async function projectHashOf(
  dir: string,
  model: ProjectModel,
  testFiles: string[],
): Promise<string> {
  const rels = new Set<string>([
    'vcs.project.yaml',
    model.config.files.tags,
    model.config.files.plant,
    'tests/bindings.yaml',
    ...testFiles,
  ]);
  const walk = (rel: string): void => {
    let entries;
    try {
      entries = readdirSync(join(dir, ...rel.split('/')), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const child = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(child);
      else if (e.isFile() && e.name.endsWith('.scl')) rels.add(child);
    }
  };
  walk('plc');
  const files: { path: string; content: string }[] = [];
  for (const rel of [...rels].sort()) {
    try {
      files.push({ path: rel, content: await readFile(join(dir, rel), 'utf8') });
    } catch {
      // File không có → bỏ qua (như CLI).
    }
  }
  return computeProjectHash(files);
}
