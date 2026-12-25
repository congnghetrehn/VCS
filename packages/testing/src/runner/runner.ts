// TestRunner — @vcs/testing (M3 §3.4 + §6.2 + §11.1, P3.4).
// Chạy nhiều file test trên MỘT host mô phỏng (factory tạo 1 lần / lần chạy);
// mỗi file có một TestExecutor riêng (baseline tạo một lần cho suite, §6.2).
// Điểm vào là async (AMENDMENTS C4 / D4 — `runSuiteAsync`): M3 thực thi
// đồng bộ, timeScale max; P5.2 sẽ await từng bước qua host async.
// Đồng hồ wall do caller tiêm (mặc định Date.now — cho phép ở runner,
// AGENTS.md §4); executor nhận cùng đồng hồ để ép maxWallTimeMs.
//
// Quyết định tier B (P3.4, xem packages/testing/AGENTS.md):
// - Trùng id XUYÊN file (loader P3.2 chỉ kiểm trong một file): test xuất
//   hiện sau thành ERROR TS-E003 (ghi rõ file/suite đã có id đó).
// - Test sinh ra (`generated`) mà compile lỗi TS-E002 (role chưa gán) hoặc
//   TS-E030 (binding bắt buộc thiếu) → UNBOUND có lý do (không phải ERROR):
//   cell không bind được = UNBOUND (AGENTS.md §4), không bỏ qua im lặng.
//   Hash của test được tính lại theo status UNBOUND.
// - `only: true` (không ở chế độ CI) → chỉ chạy các test có `only`.
// - Fail-fast: dừng sau FAIL/ERROR đầu tiên; các test còn lại → NOT_RUN.
// - Kết quả ra sắp ổn định theo (suite, id); resultsHash chỉ theo test.hash.

import { diag, TS_CATALOG, type Diagnostic } from '@vcs/schemas';
import { TestExecutor } from '../exec/executor.js';
import type { TestHost } from '../exec/host.js';
import type { TestResult, TestStatus } from '../exec/types.js';
import type { LoadedTest, TestProgram } from '../dsl/load.js';
import { computeResultsHash, computeTestHash } from './hash.js';
import type {
  CreateHostOptions,
  RequirementDef,
  RequirementTrace,
  RunMeta,
  RunResult,
  RunSelection,
  RunWarning,
  TestProgress,
  TestRunnerMetaInput,
  TestRunnerOptions,
  UnboundItem,
} from './types.js';
import { RESULTS_SCHEMA_VERSION } from './types.js';

function runnerDiag(
  code: string,
  message: string,
  severity: Diagnostic['severity'] = 'error',
): Diagnostic {
  return diag(code, severity, message, undefined, TS_CATALOG.get(code)?.hint);
}

/** Kết quả tổng hợp (không chạy sim): trùng id, file không nạp được, NOT_RUN. */
export function syntheticTestResult(opts: {
  id: string;
  title?: string | undefined;
  suite: string;
  status: TestStatus;
  requirement?: string[];
  tags?: string[];
  generated?: LoadedTest['generated'];
  seed: number;
  error?: { code: string; message: string };
}): TestResult {
  const expectations: TestResult['expectations'] = [];
  const steps: TestResult['steps'] = [];
  return {
    id: opts.id,
    title: opts.title ?? opts.id,
    suite: opts.suite,
    status: opts.status,
    requirement: [...(opts.requirement ?? [])],
    tags: [...(opts.tags ?? [])],
    ...(opts.generated !== undefined ? { generated: opts.generated } : {}),
    seed: opts.seed,
    startSimMs: 0,
    endSimMs: 0,
    simDurationMs: 0,
    wallMs: 0,
    steps,
    expectations,
    ...(opts.error !== undefined ? { error: opts.error } : {}),
    trace: { events: [], truncated: false, dropped: 0, limit: 0 },
    hash: computeTestHash(opts.id, opts.status, expectations, steps),
  };
}

interface SelectedEntry {
  program: TestProgram;
  test: LoadedTest;
}

export class TestRunner {
  readonly #factory: TestRunnerOptions['factory'];
  readonly #metaInput: TestRunnerMetaInput;
  readonly #wallNow: () => number;
  readonly #requirements: RequirementDef[];
  readonly #onProgress: TestRunnerOptions['onProgress'];
  readonly #signal: AbortSignal | undefined;

  constructor(opts: TestRunnerOptions) {
    this.#factory = opts.factory;
    this.#metaInput = opts.meta;
    this.#wallNow = opts.wallNow ?? (() => Date.now());
    this.#requirements = opts.requirements ?? [];
    this.#onProgress = opts.onProgress;
    this.#signal = opts.signal;
  }

  async runSuiteAsync(
    programs: TestProgram[],
    selection: RunSelection = {},
    preMade: TestResult[] = [],
  ): Promise<RunResult> {
    try {
      return await this.#runSuiteInner(programs, selection, preMade);
    } finally {
      // OQ-413 điểm 14: luôn dọn factory (dừng adapter ngoài) kể cả khi
      // chạy ném lỗi — không thì vòng nền giữ event loop, CLI treo.
      await this.#factory.dispose?.();
    }
  }

  async #runSuiteInner(
    programs: TestProgram[],
    selection: RunSelection = {},
    preMade: TestResult[] = [],
  ): Promise<RunResult> {
    const runStartWall = this.#wallNow();
    const seed = selection.seed ?? this.#metaInput.seed;

    // 1. Gom test + lọc theo lựa chọn.
    let entries: SelectedEntry[] = [];
    for (const program of programs) {
      for (const test of program.tests) {
        entries.push({ program, test });
      }
    }
    entries = entries.filter(({ test }) => this.#matchesSelection(test, selection));
    if (entries.some(({ test }) => test.only)) {
      entries = entries.filter(({ test }) => test.only);
    }

    // 2. Trùng id xuyên file → test sau thành ERROR TS-E003.
    const seen = new Map<string, SelectedEntry>();
    const results: TestResult[] = [...preMade];
    const unbound: UnboundItem[] = [];
    const toRun: SelectedEntry[] = [];
    for (const entry of entries) {
      const first = seen.get(entry.test.id);
      if (first !== undefined) {
        const d = runnerDiag(
          'TS-E003',
          `trùng id test '${entry.test.id}' — đã có ở suite '${first.program.suite}' (file sau: suite '${entry.program.suite}')`,
        );
        results.push(
          syntheticTestResult({
            id: entry.test.id,
            title: entry.test.title,
            suite: entry.program.suite,
            status: 'ERROR',
            requirement: entry.test.requirement,
            tags: entry.test.tags,
            generated: entry.test.generated,
            seed,
            error: { code: d.code, message: d.message },
          }),
        );
        continue;
      }
      seen.set(entry.test.id, entry);
      toRun.push(entry);
    }

    // 3. Chạy: một host cho cả lần chạy, một executor cho mỗi file.
    let host: TestHost | undefined;
    // Cảnh báo executor tích lũy trong lần chạy (vd TS-W031, C4) — gộp vào
    // warnings mức suite ở bước 4.
    const executorWarnings: RunWarning[] = [];
    const getHost = async (): Promise<TestHost> => {
      if (host === undefined) {
        const opts: CreateHostOptions = { seed };
        host = await this.#factory.createHost(opts);
      }
      return host;
    };
    let stopped = false;
    const byProgram = new Map<TestProgram, SelectedEntry[]>();
    for (const entry of toRun) {
      const list = byProgram.get(entry.program) ?? [];
      list.push(entry);
      byProgram.set(entry.program, list);
    }
    // B67: tiến độ = số test đã chạy / số test sẽ chạy (preMade không tính).
    const total = toRun.length;
    let done = 0;
    for (const program of programs) {
      const list = byProgram.get(program);
      if (list === undefined || list.length === 0) continue;
      if (this.#signal?.aborted === true) stopped = true;
      if (stopped) {
        // Fail-fast/hủy: mọi test còn lại (kể cả chương trình sau) đều
        // NOT_RUN + báo tiến độ đủ total, không tạo host thừa.
        for (const { test } of list) {
          results.push(
            syntheticTestResult({
              id: test.id,
              title: test.title,
              suite: program.suite,
              status: 'NOT_RUN',
              requirement: test.requirement,
              tags: test.tags,
              generated: test.generated,
              seed,
            }),
          );
          done += 1;
          await this.#reportProgress({ done, total, lastId: test.id, lastStatus: 'NOT_RUN' });
        }
        continue;
      }
      const h = await getHost();
      const executor = new TestExecutor({
        host: h,
        config: program.config,
        wallNow: this.#wallNow,
      });
      for (const { test } of list) {
        if (this.#signal?.aborted === true) stopped = true;
        if (stopped) {
          results.push(
            syntheticTestResult({
              id: test.id,
              title: test.title,
              suite: program.suite,
              status: 'NOT_RUN',
              requirement: test.requirement,
              tags: test.tags,
              generated: test.generated,
              seed,
            }),
          );
          done += 1;
          await this.#reportProgress({ done, total, lastId: test.id, lastStatus: 'NOT_RUN' });
          continue;
        }
        const wallStart = this.#wallNow();
        // C1 (M5): host cần async (adapter lockstep) → lái bằng runTestAsync.
        const result = h.requiresAsync()
          ? await executor.runTestAsync(test, program.suite)
          : executor.runTest(test, program.suite);
        result.wallMs = this.#wallNow() - wallStart;
        // C4 (M5 §6.8): cảnh báo executor (vd TS-W031 baseline hạ về reset)
        // → cảnh báo mức lần chạy.
        for (const w of executor.takeWarnings()) {
          executorWarnings.push({ code: w.code, message: w.message });
        }
        // Test sinh ra mà thiếu binding/role → UNBOUND có lý do (tier B).
        if (
          result.status === 'ERROR' &&
          test.generated !== undefined &&
          result.error !== undefined &&
          (result.error.code === 'TS-E002' || result.error.code === 'TS-E030')
        ) {
          result.status = 'UNBOUND';
          result.hash = computeTestHash(
            result.id,
            'UNBOUND',
            result.expectations,
            result.steps,
          );
          unbound.push({
            id: result.id,
            title: result.title,
            reason: result.error.message,
            test: `${result.suite}/${result.id}`,
          });
        }
        results.push(result);
        done += 1;
        await this.#reportProgress({ done, total, lastId: result.id, lastStatus: result.status });
        if (selection.failFast === true && (result.status === 'FAIL' || result.status === 'ERROR')) {
          stopped = true;
        }
      }
    }

    // 4. Truy vết requirement + cảnh báo TS-W020 cho requirement lạ.
    const warnings: RunWarning[] = [];
    warnings.push(...executorWarnings);
    const requirementTraces = this.#traceRequirements(results, warnings);

    // 5. Sắp xếp ổn định + tóm tắt + hash.
    results.sort((a, b) =>
      a.suite === b.suite ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.suite < b.suite ? -1 : 1,
    );
    const summary: RunResult['summary'] = {
      total: results.length,
      pass: results.filter((r) => r.status === 'PASS').length,
      fail: results.filter((r) => r.status === 'FAIL').length,
      error: results.filter((r) => r.status === 'ERROR').length,
      skip: results.filter((r) => r.status === 'SKIP').length,
      unbound: results.filter((r) => r.status === 'UNBOUND').length,
      notRun: results.filter((r) => r.status === 'NOT_RUN').length,
      simMs: results.reduce((acc, r) => acc + r.simDurationMs, 0),
      wallMs: results.reduce((acc, r) => acc + r.wallMs, 0),
    };
    const meta: RunMeta = {
      project: this.#metaInput.project,
      ...(this.#metaInput.controller !== undefined
        ? { controller: this.#metaInput.controller }
        : {}),
      vcsVersion: this.#metaInput.vcsVersion,
      schemaVersion: RESULTS_SCHEMA_VERSION,
      ...(this.#metaInput.projectHash !== undefined
        ? { projectHash: this.#metaInput.projectHash }
        : {}),
      ...(this.#metaInput.gitCommit !== undefined
        ? { gitCommit: this.#metaInput.gitCommit }
        : {}),
      ...(this.#metaInput.gitDirty !== undefined
        ? { gitDirty: this.#metaInput.gitDirty }
        : {}),
      runAtUtc: new Date(runStartWall).toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      ...(this.#metaInput.operator !== undefined ? { operator: this.#metaInput.operator } : {}),
      machine: { os: process.platform, node: process.version, cpu: process.arch },
      seed,
      sim: this.#metaInput.sim,
      negativeChecks: 'scoped',
      lang: this.#metaInput.lang,
    };
    return {
      schema: RESULTS_SCHEMA_VERSION,
      meta,
      summary,
      tests: results,
      ...(requirementTraces.length > 0 ? { requirements: requirementTraces } : {}),
      unbound,
      warnings,
      resultsHash: computeResultsHash(results),
    };
  }

  /** Gọi hook tiến độ (B67) — hook chỉ quan sát, không chạm kết quả. */
  async #reportProgress(p: TestProgress): Promise<void> {
    await this.#onProgress?.(p);
  }

  #matchesSelection(test: LoadedTest, selection: RunSelection): boolean {
    if (selection.testIds !== undefined && !selection.testIds.includes(test.id)) return false;
    if (selection.tag !== undefined && !test.tags.includes(selection.tag)) return false;
    if (
      selection.grep !== undefined &&
      !test.id.includes(selection.grep) &&
      !(test.title ?? '').includes(selection.grep)
    ) {
      return false;
    }
    if (selection.requirement !== undefined && !test.requirement.includes(selection.requirement)) {
      return false;
    }
    if (selection.onlyGenerated === true && test.generated === undefined) return false;
    if (selection.onlyManual === true && test.generated !== undefined) return false;
    return true;
  }

  #traceRequirements(results: TestResult[], warnings: RunWarning[]): RequirementTrace[] {
    // Không có requirements.yaml → requirement trong test chỉ là nhãn
    // (không truy vết, không cảnh báo TS-W020 — không có danh sách để đối
    // chiếu; cảnh báo mọi requirement sẽ thành nhiễu).
    if (this.#requirements.length === 0) return [];
    const known = new Map(this.#requirements.map((r) => [r.id, r]));
    const byReq = new Map<string, { id: string; status: TestStatus }[]>();
    const warnedUnknown = new Set<string>();
    for (const r of results) {
      for (const reqId of r.requirement) {
        const list = byReq.get(reqId) ?? [];
        list.push({ id: r.id, status: r.status });
        byReq.set(reqId, list);
        if (!known.has(reqId) && !warnedUnknown.has(reqId)) {
          warnedUnknown.add(reqId);
          const d = runnerDiag(
            'TS-W020',
            `test '${r.id}' tham chiếu requirement '${reqId}' không có trong tests/requirements.yaml`,
            'warning',
          );
          warnings.push({ code: d.code, message: d.message });
        }
      }
    }
    const traces: RequirementTrace[] = [];
    for (const def of this.#requirements) {
      const tests = (byReq.get(def.id) ?? []).sort((a, b) =>
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
      );
      traces.push({
        id: def.id,
        ...(def.title !== undefined ? { title: def.title } : {}),
        ...(def.source !== undefined ? { source: def.source } : {}),
        tests,
        covered: tests.length > 0,
      });
    }
    // Requirement được test tham chiếu nhưng không khai báo: vẫn liệt kê
    // (không covered) để báo cáo thấy chỗ thiếu.
    for (const reqId of [...byReq.keys()].sort()) {
      if (known.has(reqId)) continue;
      const tests = (byReq.get(reqId) ?? []).sort((a, b) =>
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
      );
      traces.push({ id: reqId, tests, covered: false });
    }
    traces.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return traces;
  }
}
