// Job chạy test phía server (P3.8, B68–B70).
// Chạy in-process (không spawn CLI); một job tại một thời điểm;
// kết quả lưu `.vcs/test-runs/<jobId>/` (results.json + report.html +
// junit.xml), không commit. Job list chỉ giữ trong bộ nhớ.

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
  loadTestFile,
  syntheticTestResult,
  toJUnitXml,
} from '@vcs/testing';
import type { ProjectModel } from '@vcs/project';
import { loadProject, nodeFS } from '@vcs/project';

export interface TestJobInput {
  /** File test tương đối gốc project, vd `tests/generated/ce.test.yaml`. */
  files: string[];
  seed?: number;
  grep?: string;
  tag?: string;
  failFast?: boolean;
}

export type TestJobStatus = 'running' | 'done' | 'error';

export interface TestJob {
  id: string;
  status: TestJobStatus;
  input: TestJobInput;
  startedAt: string;
  finishedAt?: string;
  /** Lỗi chạy (load project / file test), không phải FAIL của test. */
  error?: string;
  results?: RunResult;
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
  ) {
    this.#projectDir = projectDir;
    this.#createFactory = createFactory;
    this.#onProgress = onProgress;
  }

  get(id: string): TestJob | undefined {
    return this.#jobs.get(id);
  }

  /** B69: đang có job chạy → 409 ở route; job mới không xếp hàng. */
  get running(): boolean {
    return this.#running;
  }

  /** Tạo + chạy job (bất đồng bộ — route trả jobId ngay, client poll). */
  start(input: TestJobInput): TestJob {
    this.#counter += 1;
    const id = `job-${String(this.#counter).padStart(4, '0')}`;
    const job: TestJob = { id, status: 'running', input, startedAt: new Date().toISOString() };
    this.#jobs.set(id, job);
    if (this.#jobs.size > MAX_JOBS) {
      const oldest = this.#jobs.keys().next().value;
      if (oldest !== undefined && oldest !== id) this.#jobs.delete(oldest);
    }
    this.#running = true;
    void this.#run(job).finally(() => {
      this.#running = false;
    });
    return job;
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
      job.results = results;
      job.status = 'done';
    } catch (err) {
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
  const meta: TestRunnerMetaInput = {
    project: model.config.name,
    vcsVersion: '0.1.0',
    seed,
    sim: { stepMs, plcScanMs, timeScale: 'max' },
    lang: model.config.language,
  };
  const runner = new TestRunner({
    factory,
    meta,
    onProgress: (p) => {
      hooks.onProgress(p.done, p.total, p.lastId, p.lastStatus);
    },
  });
  const selection: RunSelection = {};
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
