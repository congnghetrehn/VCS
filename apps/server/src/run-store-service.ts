// RunStoreService — @vcs/server (M6 §9.6, P6.3.5 Q1–Q3=A): persist mọi
// run chính thức vào RunStore hai pha, import .vcs/test-runs cũ
// idempotent, coverage adapter RunStore, gate/compare/trend/flaky/
// waiver/dashboard dùng lõi thuần @vcs/testing. Draft builder không
// qua đây (Q2 P6.3.4). Dùng chung API/CLI parity.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  COVERAGE_KINDS,
  VF_CATALOG,
  diag,
  type CoverageKind,
  type Diagnostic,
  type FlakyItemDto,
  type GateEvaluationDto,
  type MutationTrendDto,
  type MutationTrendPointDto,
  type GateWaiverDto,
  type Role,
  type TrendPointDto,
  type VerifyDashboardDto,
  type VerifyRunDetailDto,
  type VerifyRunDto,
} from '@vcs/schemas';
import {
  buildReportHtml,
  compareRuns,
  computeMutationScore,
  evaluateGate,
  evidenceFromRunRows,
  flakyTests,
  isWaiverActive,
  parseEvidenceResults,
  resolveSetTestIds,
  toJUnitXml,
  trendRuns,
  validateRunResult,
  type CompareResult,
  type EvidenceTest,
  type GateSetInput,
  type RunResult,
  type RunSnapshot,
  type RunTestSnapshot,
} from '@vcs/testing';
import {
  newRecordId,
  type ArtifactStore,
  type GateWaiverRecord,
  type ListRunsOptions,
  type RunRecord,
  type RunTestRecord,
  type StoreRepo,
} from '@vcs/store';
import { loadProject, nodeFS } from '@vcs/project';
import type { AuditSink } from './auth.js';
import { runSuiteInProcess, type TestJobInput } from './test-jobs.js';
import { createServerSimulationFactory } from './test-factory.js';
import { VerifyServiceError, type VerifyService } from './verify-service.js';
import { BaselineService } from './baseline-service.js';

export interface PersistRunOptions {
  actor?: string;
  role?: Role;
  source?: 'live' | 'imported' | 'cli';
  setIds?: string[];
  selection?: unknown;
  started?: string;
  /** done | cancelled | error (mặc định done). */
  status?: string;
  rerunOf?: string;
  gateVerdict?: 'pass' | 'warn' | 'fail' | 'waived';
  gateDetail?: unknown;
  /** Snapshot coverage vào summary (tắt khi import lịch sử). */
  coverageSnapshot?: boolean;
  runId?: string;
  /** Gắn baseline tường minh (phiên FAT P6.3.8) thay vì suy baseline hiện hành. */
  baselineId?: string;
}

export interface ExecuteRunInput {
  files?: string[];
  setIds?: string[];
  testIds?: string[];
  seed?: number;
  grep?: string;
  tag?: string;
  actor: string;
  role: Role;
  source?: 'live' | 'cli';
  rerunOf?: string;
  /** Baseline phiên FAT: run gắn đúng baseline_id này (P6.3.8 Q1). */
  baselineId?: string;
  /** Ngữ cảnh selection bổ sung (vd fat session/step) ghi vào run. */
  selectionExtra?: Record<string, unknown>;
  /** Đánh giá gate trên chính run này + ghi verdict khi đóng. */
  gate?: boolean;
}

function vfError(status: number, code: string, message: string): VerifyServiceError {
  return new VerifyServiceError(status, [
    diag(code, 'error', message, undefined, VF_CATALOG.get(code)?.hint),
  ]);
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function runToDto(run: RunRecord, baselineLabel?: string): VerifyRunDto {
  const summary =
    typeof run.summary === 'object' && run.summary !== null
      ? (run.summary as VerifyRunDto['summary'])
      : undefined;
  return {
    id: run.id,
    kind: run.kind,
    status: run.status,
    ...(run.started !== undefined ? { started: run.started } : {}),
    ...(run.ended !== undefined ? { ended: run.ended } : {}),
    ...(run.seed !== undefined ? { seed: run.seed } : {}),
    ...(run.controllerMode !== undefined ? { controllerMode: run.controllerMode } : {}),
    ...(run.projectHash !== undefined ? { projectHash: run.projectHash } : {}),
    ...(run.gitCommit !== undefined ? { gitCommit: run.gitCommit } : {}),
    ...(run.gitDirty !== undefined ? { gitDirty: run.gitDirty } : {}),
    ...(run.setIds !== undefined ? { setIds: run.setIds } : {}),
    ...(run.actor !== undefined ? { actor: run.actor } : {}),
    ...(run.role !== undefined ? { role: run.role } : {}),
    ...(run.source !== undefined ? { source: run.source } : {}),
    ...(run.baselineId !== undefined ? { baselineId: run.baselineId } : {}),
    ...(baselineLabel !== undefined ? { baselineLabel } : {}),
    ...(run.gateVerdict !== undefined ? { gateVerdict: run.gateVerdict } : {}),
    ...(run.gateDetail !== undefined ? { gateDetail: run.gateDetail } : {}),
    ...(run.resultsHash !== undefined ? { resultsHash: run.resultsHash } : {}),
    ...(run.resultsArtifact !== undefined ? { resultsArtifact: run.resultsArtifact } : {}),
    ...(summary !== undefined ? { summary } : {}),
    ...(run.selection !== undefined ? { selection: run.selection } : {}),
  };
}

function runToSnapshot(run: RunRecord): RunSnapshot {
  const dto = runToDto(run);
  return {
    id: dto.id,
    kind: dto.kind,
    status: dto.status,
    ...(dto.started !== undefined ? { started: dto.started } : {}),
    ...(dto.ended !== undefined ? { ended: dto.ended } : {}),
    ...(dto.seed !== undefined ? { seed: dto.seed } : {}),
    ...(dto.controllerMode !== undefined ? { controllerMode: dto.controllerMode } : {}),
    ...(dto.projectHash !== undefined ? { projectHash: dto.projectHash } : {}),
    ...(dto.gitCommit !== undefined ? { gitCommit: dto.gitCommit } : {}),
    ...(dto.gitDirty !== undefined ? { gitDirty: dto.gitDirty } : {}),
    ...(dto.setIds !== undefined ? { setIds: dto.setIds } : {}),
    ...(dto.actor !== undefined ? { actor: dto.actor } : {}),
    ...(dto.source !== undefined ? { source: dto.source } : {}),
    ...(dto.baselineId !== undefined ? { baselineId: dto.baselineId } : {}),
    ...(dto.gateVerdict !== undefined ? { gateVerdict: dto.gateVerdict } : {}),
    ...(dto.summary !== undefined ? { summary: dto.summary } : {}),
  };
}

function testToSnapshot(t: RunTestRecord): RunTestSnapshot {
  return {
    runId: t.runId,
    testId: t.testId,
    status: t.status,
    ...(t.suite !== undefined ? { suite: t.suite } : {}),
    ...(t.file !== undefined ? { file: t.file } : {}),
    ...(t.simMs !== undefined ? { simMs: t.simMs } : {}),
    ...(t.wallMs !== undefined ? { wallMs: t.wallMs } : {}),
    ...(t.hash !== undefined ? { hash: t.hash } : {}),
  };
}

export class RunStoreService {
  readonly dir: string;
  readonly #repo: StoreRepo;
  readonly #artifacts: ArtifactStore;
  readonly #verify: VerifyService;
  readonly #audit: AuditSink | undefined;
  readonly #now: () => Date;
  /** Baseline/dirty/gắn run (P6.3.6 Q1/Q2) — dùng chung API/CLI. */
  readonly baseline: BaselineService;

  constructor(
    dir: string,
    repo: StoreRepo,
    artifacts: ArtifactStore,
    verify: VerifyService,
    opts?: { audit?: AuditSink; now?: () => Date; baseline?: BaselineService },
  ) {
    this.dir = dir;
    this.#repo = repo;
    this.#artifacts = artifacts;
    this.#verify = verify;
    this.#audit = opts?.audit;
    this.#now = opts?.now ?? (() => new Date());
    this.baseline =
      opts?.baseline ??
      new BaselineService(dir, repo, {
        artifacts,
        ...(opts?.now !== undefined ? { now: opts.now } : {}),
        testIndex: () => {
          try {
            return verify
              .gateInputs()
              .tests.filter((t) => t.path !== undefined)
              .map((t) => ({ testId: t.id, files: [t.path as string] }));
          } catch {
            return [];
          }
        },
      });
  }

  /** DTO run kèm nhãn baseline (P6.3.6). */
  #dto(run: RunRecord): VerifyRunDto {
    const label =
      run.baselineId !== undefined
        ? this.#repo.getBaseline(run.baselineId)?.label
        : undefined;
    return runToDto(run, label);
  }

  dashboardConfig() {
    return this.#verify.getConfig().config;
  }

  get repo(): StoreRepo {
    return this.#repo;
  }

  #iso(): string {
    return this.#now().toISOString();
  }

  // --- Coverage evidence adapter RunStore ---

  evidence(): { tests: EvidenceTest[]; files: number; runs: number } {
    const tests = this.#repo.listClosedRunTests();
    const runIds = [...new Set(tests.map((t) => t.runId))];
    const expectations = this.#repo.listRunExpectationsBulk(runIds);
    const expByKey = new Map<string, typeof expectations>();
    for (const e of expectations) {
      const key = `${e.runId}|${e.testId}`;
      const list = expByKey.get(key) ?? [];
      list.push(e);
      expByKey.set(key, list);
    }
    const rows = tests.map((t) => ({
      testId: t.testId,
      status: t.status,
      generated: t.generated,
      requirement: t.requirement,
      detail: t.detail,
      expectations: (expByKey.get(`${t.runId}|${t.testId}`) ?? []).map((e) => ({
        status: e.status,
        ceCell: e.ceCell,
        requirement: e.requirement,
        observed: e.observed,
      })),
    }));
    const runs = this.#repo.countClosedTestRuns();
    // Legacy lỏng (results.json thiếu meta/resultsHash, adapter cũ đọc
    // được) chưa import được vào RunStore: gộp evidence quét file cho
    // file chưa có resultsHash trong DB, tránh mất phủ chứng minh cũ.
    // File đã persist/import (hash trùng run) bỏ qua, không đếm đôi.
    const knownHashes = new Set(this.#repo.listRunResultsHashes());
    const loose: EvidenceTest[] = [];
    let looseFiles = 0;
    const root = join(this.dir, '.vcs', 'test-runs');
    let entries: string[] = [];
    try {
      entries = readdirSync(root).sort();
    } catch {
      entries = [];
    }
    for (const entry of entries) {
      const file = join(root, entry, 'results.json');
      if (!existsSync(file)) continue;
      try {
        if (statSync(file).size > 20 * 1024 * 1024) continue;
        const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
        const hash =
          typeof parsed === 'object' && parsed !== null
            ? (parsed as Record<string, unknown>)['resultsHash']
            : undefined;
        if (typeof hash === 'string' && knownHashes.has(hash)) continue;
        // Hai thư mục legacy cùng resultsHash (copy tay) chỉ đếm một lần.
        if (typeof hash === 'string') knownHashes.add(hash);
        const evidence = parseEvidenceResults(parsed);
        if (evidence !== null) {
          looseFiles += 1;
          loose.push(...evidence);
        }
      } catch {
        // results.json hỏng: bỏ qua, không phủ giả (VF-E014 lúc import).
      }
    }
    return {
      tests: [...evidenceFromRunRows(rows), ...loose],
      files: runs + looseFiles,
      runs: runs + looseFiles,
    };
  }

  // --- Import legacy .vcs/test-runs ---

  async importLegacy(): Promise<{ imported: string[]; skipped: number; diagnostics: Diagnostic[] }> {
    const imported: string[] = [];
    let skipped = 0;
    const diagnostics: Diagnostic[] = [];
    const root = join(this.dir, '.vcs', 'test-runs');
    let entries: string[] = [];
    try {
      entries = readdirSync(root).sort();
    } catch {
      return { imported, skipped, diagnostics };
    }
    for (const entry of entries) {
      const file = join(root, entry, 'results.json');
      if (!existsSync(file)) continue;
      let results: RunResult;
      try {
        if (statSync(file).size > 50 * 1024 * 1024) throw new Error('results.json > 50 MB');
        const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
        const checked = validateRunResult(parsed);
        if (!checked.ok) throw new Error(checked.errors.join('; '));
        results = checked.value as RunResult;
      } catch (err) {
        diagnostics.push(
          diag(
            'VF-E014',
            'error',
            `import run cũ bỏ qua .vcs/test-runs/${entry}/results.json hỏng: ${err instanceof Error ? err.message : String(err)}`,
            { file: `.vcs/test-runs/${entry}/results.json` },
            VF_CATALOG.get('VF-E014')?.hint,
          ),
        );
        continue;
      }
      const existing = this.#repo.findRunByHashStarted(results.resultsHash, results.meta.runAtUtc);
      if (existing !== undefined) {
        skipped += 1;
        continue;
      }
      try {
        const run = await this.persistResult(results, {
          source: 'imported',
          started: results.meta.runAtUtc,
          ...(results.meta.operator !== undefined ? { actor: results.meta.operator } : {}),
          selection: { importedFrom: `.vcs/test-runs/${entry}` },
          coverageSnapshot: false,
        });
        imported.push(run.id);
      } catch (err) {
        // Một file import lỗi (vd trùng test id) không abort cả lượt
        // mở session; diagnostic rõ file, các file khác vẫn import.
        diagnostics.push(
          diag(
            'VF-E014',
            'error',
            `import run cũ bỏ qua .vcs/test-runs/${entry}/results.json: ${err instanceof Error ? err.message : String(err)}`,
            { file: `.vcs/test-runs/${entry}/results.json` },
            VF_CATALOG.get('VF-E014')?.hint,
          ),
        );
      }
    }
    if (imported.length > 0) {
      this.#audit?.({
        actor: 'system',
        role: 'engineer',
        action: 'verify.runs.imported',
        entity: 'runs',
        detail: { imported: imported.length, skipped },
      });
    }
    return { imported, skipped, diagnostics };
  }

  // --- Persist hai pha ---

  /** Pha 1: insert run running (trả runId). */
  beginRun(opts: PersistRunOptions & { seed?: number; controllerMode?: string }): string {
    const id = opts.runId ?? newRecordId('run');
    // Gắn baseline lúc bắt đầu chạy (Q2): hash khớp baseline hiện
    // hành mới gắn baseline_id; dirty/noBaseline ghi lý do vào
    // selection.baseline. Import legacy không gắn hồi tố.
    const attachment =
      opts.baselineId !== undefined
        ? (() => {
            const baseline = this.#repo.getBaseline(opts.baselineId);
            if (baseline === undefined) {
              throw vfError(422, 'VF-E009', `baseline '${opts.baselineId}' không tìm thấy để gắn run`);
            }
            return {
              baselineId: baseline.id,
              selectionBaseline: {
                state: 'attached',
                definitionHash: baseline.definitionHash ?? '',
                baselineId: baseline.id,
                baselineLabel: baseline.label,
              },
            };
          })()
        : opts.source === 'imported'
          ? undefined
          : this.baseline.attachment();
    const selection =
      attachment === undefined
        ? opts.selection
        : {
            ...(typeof opts.selection === 'object' && opts.selection !== null
              ? (opts.selection as Record<string, unknown>)
              : {}),
            baseline: attachment.selectionBaseline,
          };
    this.#repo.insertRun({
      id,
      kind: 'test',
      status: 'running',
      started: opts.started ?? this.#iso(),
      ...(attachment?.baselineId !== undefined
        ? { baselineId: attachment.baselineId }
        : {}),
      ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
      ...(opts.controllerMode !== undefined ? { controllerMode: opts.controllerMode } : {}),
      ...(opts.actor !== undefined ? { actor: opts.actor } : {}),
      ...(opts.role !== undefined ? { role: opts.role } : {}),
      ...(opts.setIds !== undefined ? { setIds: opts.setIds } : {}),
      ...(selection !== undefined ? { selection } : {}),
      source: opts.source ?? 'live',
    });
    return id;
  }

  /** Pha 2: artifact + đóng run một lần kèm tests/expectations. */
  async closeWithResult(
    runId: string,
    results: RunResult,
    opts: PersistRunOptions = {},
  ): Promise<RunRecord> {
    const resultsJson = `${JSON.stringify(results, null, 2)}\n`;
    const resultsArtifact = await this.#artifacts.put(resultsJson, {
      kind: 'test-results',
      mime: 'application/json',
      meta: { runId, resultsHash: results.resultsHash },
    });
    const reportArtifact = await this.#artifacts.put(buildReportHtml(results), {
      kind: 'test-report',
      mime: 'text/html',
      meta: { runId },
    });
    const junitArtifact = await this.#artifacts.put(toJUnitXml(results), {
      kind: 'test-junit',
      mime: 'application/xml',
      meta: { runId },
    });
    const ended = this.#iso();
    // Chữ ký định nghĩa test hiện tại cho hash flaky (generated.hash ưu tiên).
    let signatures = new Map<string, string>();
    let filesByTest = new Map<string, string>();
    try {
      const inputs = this.#verify.gateInputs();
      signatures = new Map(inputs.tests.map((t) => [t.id, t.signature]));
      filesByTest = new Map(
        inputs.tests.flatMap((t) => (t.path !== undefined ? [[t.id, t.path] as const] : [])),
      );
    } catch {
      // Định nghĩa hỏng: hash fallback sha256(testId), không chặn persist.
    }
    let coverage: Partial<Record<CoverageKind, number | null>> | undefined;
    if (opts.coverageSnapshot !== false && (opts.status ?? 'done') === 'done') {
      try {
        const extra = parseEvidenceResults(results) ?? [];
        const cov = this.#verify.coverageWith(extra);
        coverage = Object.fromEntries(cov.kinds.map((k) => [k.kind, k.provenPct]));
      } catch {
        coverage = undefined;
      }
    }
    const tests: RunTestRecord[] = results.tests.map((t) => ({
      runId,
      testId: t.id,
      suite: t.suite,
      ...(filesByTest.get(t.id) !== undefined ? { file: filesByTest.get(t.id) } : {}),
      status: t.status,
      simMs: Math.round(t.simDurationMs),
      wallMs: Math.round(t.wallMs),
      hash: t.generated?.hash ?? signatures.get(t.id) ?? sha256(t.id),
      ...(t.generated !== undefined ? { generated: t.generated } : {}),
      requirement: t.requirement,
      detail: {
        title: t.title,
        tags: t.tags,
        seed: t.seed,
        startSimMs: t.startSimMs,
        endSimMs: t.endSimMs,
        steps: t.steps,
        ...(t.error !== undefined ? { error: t.error } : {}),
        ...(t.skipReason !== undefined ? { skipReason: t.skipReason } : {}),
        traceEvents: t.trace.events.map((e) => ({ ref: e.ref, value: e.value })),
        traceTruncated: t.trace.truncated,
      },
    }));
    const expectations = results.tests.flatMap((t) =>
      t.expectations.map((e, idx) => ({
        runId,
        testId: t.id,
        idx,
        status: e.status,
        kind: e.kind,
        expr: e.expr,
        ...(e.message !== undefined ? { message: e.message } : {}),
        armedMs: Math.round(e.armedAtMs),
        ...(e.deadlineMs !== undefined ? { deadlineMs: Math.round(e.deadlineMs) } : {}),
        ...(e.resolvedAtMs !== undefined ? { resolvedMs: Math.round(e.resolvedAtMs) } : {}),
        ...(e.timeToMs !== undefined ? { timeToMs: Math.round(e.timeToMs) } : {}),
        ...(e.ceCell !== undefined ? { ceCell: e.ceCell } : {}),
        ...(e.requirement !== undefined ? { requirement: e.requirement } : {}),
        observed: e.observed,
      })),
    );
    const closed = this.#repo.closeRun(
      runId,
      {
        // started = runAtUtc của results (khóa idempotent import legacy).
        started: results.meta.runAtUtc,
        ended,
        status: opts.status ?? 'done',
        summary: {
          ...results.summary,
          ...(coverage !== undefined ? { coverage } : {}),
          ...(opts.rerunOf !== undefined ? { rerunOf: opts.rerunOf } : {}),
        },
        resultsHash: results.resultsHash,
        seed: results.meta.seed,
        controllerMode: results.meta.controller?.mode ?? 'builtin',
        ...(results.meta.projectHash !== undefined
          ? { projectHash: results.meta.projectHash }
          : {}),
        ...(results.meta.gitCommit !== undefined ? { gitCommit: results.meta.gitCommit } : {}),
        ...(results.meta.gitDirty !== undefined ? { gitDirty: results.meta.gitDirty } : {}),
        ...(opts.gateVerdict !== undefined ? { gateVerdict: opts.gateVerdict } : {}),
        ...(opts.gateDetail !== undefined ? { gateDetail: opts.gateDetail } : {}),
        resultsArtifact: resultsArtifact.id,
      },
      tests,
      expectations,
    );
    // Artifact phụ qua run_traces (report/junit/trace từng test).
    this.#repo.insertRunTrace({
      runId, testId: '*', artifactId: reportArtifact.id, kind: 'report', created: ended,
    });
    this.#repo.insertRunTrace({
      runId, testId: '*', artifactId: junitArtifact.id, kind: 'junit', created: ended,
    });
    for (const t of results.tests) {
      if (t.trace.events.length === 0) continue;
      const traceArtifact = await this.#artifacts.put(
        `${JSON.stringify(t.trace)}\n`,
        { kind: 'test-trace', mime: 'application/json', meta: { runId, testId: t.id } },
      );
      this.#repo.insertRunTrace({
        runId, testId: t.id, artifactId: traceArtifact.id, kind: 'trace', created: ended,
      });
    }
    return closed;
  }

  /** Persist trọn một RunResult (import/CLI): begin + close. */
  async persistResult(results: RunResult, opts: PersistRunOptions = {}): Promise<RunRecord> {
    const runId = this.beginRun({
      ...opts,
      started: opts.started ?? results.meta.runAtUtc,
      seed: results.meta.seed,
      controllerMode: results.meta.controller?.mode ?? 'builtin',
    });
    try {
      return await this.closeWithResult(runId, results, opts);
    } catch (err) {
      // Đóng lỗi (vd trùng test id) → run error có vết, không treo running.
      this.failRun(runId, 'error', err instanceof Error ? err.message : String(err));
      throw err;
    }
  }

  /** Đóng run lỗi/hủy không có kết quả: cancelled/error, không verdict giả. */
  failRun(runId: string, status: 'cancelled' | 'error', message: string): void {
    const existing = this.#repo.getRun(runId);
    if (existing === undefined || existing.ended !== undefined) return;
    this.#repo.closeRun(runId, {
      ended: this.#iso(),
      status,
      summary: {
        total: 0, pass: 0, fail: 0, error: status === 'error' ? 1 : 0,
        skip: 0, unbound: 0, notRun: 0, simMs: 0, wallMs: 0, message,
      },
    });
  }

  // --- Chạy suite chính thức ---

  #walkTestFiles(): string[] {
    const out: string[] = [];
    const walk = (rel: string, depth: number): void => {
      if (depth > 6) return;
      let entries;
      try {
        entries = readdirSync(join(this.dir, ...rel.split('/')), { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const child = `${rel}/${e.name}`;
        if (e.isDirectory()) walk(child, depth + 1);
        else if (e.isFile() && e.name.endsWith('.test.yaml')) out.push(child);
      }
    };
    walk('tests', 0);
    return out;
  }

  /**
   * Resolve lựa chọn chạy: setIds/testIds → file + grep chính xác;
   * files tường minh giữ nguyên; vắng hết → mọi file test.
   */
  resolveSelection(input: ExecuteRunInput): { jobInput: TestJobInput; setIds: string[] } {
    const inputs = this.#verify.gateInputs();
    const setIds = input.setIds ?? [];
    let testIds = [...(input.testIds ?? [])];
    for (const setId of setIds) {
      const set = inputs.sets.find((s) => s.id === setId);
      if (set === undefined) {
        throw vfError(422, 'VF-E009', `set '${setId}' không có trong verify/sets.yaml`);
      }
      testIds.push(...resolveSetTestIds(set, inputs.tests));
    }
    testIds = [...new Set(testIds)].sort();
    // testId lạ / set resolve rỗng phải lỗi ồn: rơi xuống "chạy mọi
    // file" sẽ gắn setIds cho run không đúng lựa chọn (gate độc lập).
    const knownIds = new Set(inputs.tests.map((t) => t.id));
    const unknown = (input.testIds ?? []).filter((id) => !knownIds.has(id));
    if (unknown.length > 0) {
      throw vfError(422, 'VF-E009', `test không có trong dự án: ${unknown.join(', ')}`);
    }
    if (setIds.length > 0 && testIds.length === 0 && input.files === undefined) {
      throw vfError(
        422,
        'VF-E009',
        `set ${setIds.join(', ')} không resolve ra test nào — kiểm verify/sets.yaml và tag/template của test`,
      );
    }
    let files = input.files;
    if (files === undefined && testIds.length > 0) {
      const wanted = new Set(testIds);
      files = [
        ...new Set(
          inputs.tests
            .filter((t) => wanted.has(t.id) && t.path !== undefined)
            .map((t) => t.path as string),
        ),
      ].sort();
    }
    if (files === undefined || files.length === 0) files = this.#walkTestFiles();
    if (files.length === 0) {
      throw vfError(422, 'VF-E014', 'không có file test nào để chạy (tests/**/*.test.yaml rỗng)');
    }
    return {
      jobInput: {
        files,
        ...(input.seed !== undefined ? { seed: input.seed } : {}),
        ...(testIds.length > 0 ? { testIds } : {}),
        ...(input.grep !== undefined ? { grep: input.grep } : {}),
        ...(input.tag !== undefined ? { tag: input.tag } : {}),
      },
      setIds,
    };
  }

  async executeRun(
    input: ExecuteRunInput,
    hooks?: {
      signal?: AbortSignal;
      onProgress?: (done: number, total: number, lastId: string, lastStatus: string) => void;
      runId?: string;
    },
  ): Promise<{ run: RunRecord; results: RunResult; gate?: GateEvaluationDto }> {
    const { jobInput, setIds } = this.resolveSelection(input);
    const runId = this.beginRun({
      ...(hooks?.runId !== undefined ? { runId: hooks.runId } : {}),
      actor: input.actor,
      role: input.role,
      source: input.source ?? 'live',
      setIds,
      selection: {
        ...(input.selectionExtra ?? {}),
        files: jobInput.files,
        ...(jobInput.grep !== undefined ? { grep: jobInput.grep } : {}),
        ...(jobInput.tag !== undefined ? { tag: jobInput.tag } : {}),
        ...(input.testIds !== undefined ? { testIds: input.testIds } : {}),
        ...(input.rerunOf !== undefined ? { rerunOf: input.rerunOf } : {}),
      },
      ...(input.seed !== undefined ? { seed: input.seed } : {}),
      ...(input.baselineId !== undefined ? { baselineId: input.baselineId } : {}),
    });
    let results: RunResult;
    try {
      const model = await loadProject(nodeFS(this.dir));
      results = await runSuiteInProcess(
        this.dir,
        model,
        createServerSimulationFactory(this.dir),
        jobInput,
        {
          onProgress: hooks?.onProgress ?? (() => undefined),
          ...(hooks?.signal !== undefined ? { signal: hooks.signal } : {}),
        },
      );
    } catch (err) {
      const cancelled = hooks?.signal?.aborted === true;
      this.failRun(runId, cancelled ? 'cancelled' : 'error', err instanceof Error ? err.message : String(err));
      throw err;
    }
    const cancelled = hooks?.signal?.aborted === true;
    let gate: GateEvaluationDto | undefined;
    let run: RunRecord;
    try {
      if (input.gate === true && !cancelled) {
        gate = this.evaluateGate({ pendingRun: { runId, results, setIds } });
      }
      run = await this.closeWithResult(runId, results, {
        status: cancelled ? 'cancelled' : 'done',
        ...(input.rerunOf !== undefined ? { rerunOf: input.rerunOf } : {}),
        ...(gate !== undefined
          ? { gateVerdict: gate.verdict, gateDetail: { items: gate.items, mode: gate.mode } }
          : {}),
      });
    } catch (err) {
      this.failRun(runId, 'error', err instanceof Error ? err.message : String(err));
      throw err;
    }
    this.#audit?.({
      actor: input.actor,
      role: input.role,
      action: input.gate === true ? 'verify.gate.run' : 'verify.run.created',
      entity: runId,
      detail: {
        setIds,
        summary: results.summary,
        ...(gate !== undefined ? { verdict: gate.verdict } : {}),
        ...(input.rerunOf !== undefined ? { rerunOf: input.rerunOf } : {}),
      },
    });
    if (gate !== undefined) this.#auditAppliedWaivers(gate, input.actor, input.role);
    return { run, results, ...(gate !== undefined ? { gate: { ...gate, runId } } : {}) };
  }

  // --- Gate ---

  #auditAppliedWaivers(gate: GateEvaluationDto, actor: string, role: Role): void {
    for (const waiverId of gate.appliedWaiverIds) {
      this.#audit?.({
        actor,
        role,
        action: 'verify.gate.waiver.applied',
        entity: waiverId,
        detail: { verdict: gate.verdict },
      });
    }
  }

  evaluateGate(opts?: {
    runId?: string;
    pendingRun?: { runId: string; results: RunResult; setIds: string[] };
    auditActor?: { actor: string; role: Role };
  }): GateEvaluationDto {
    const inputs = this.#verify.gateInputs();
    const config = inputs.config;
    const required = config.coverage.gate.requiredSets;
    // Chỉ run done là bằng chứng gate: cancelled/error không che run
    // done cũ hơn, cũng không tự qua gate (lõi kiểm thêm status).
    const recent = this.#repo.listRuns({ kind: 'test', limit: 200 }).items
      .filter((r) => r.ended !== undefined && r.status === 'done');
    const testsCache = new Map<string, RunTestRecord[]>();
    const testsOf = (runId: string): RunTestRecord[] => {
      const hit = testsCache.get(runId);
      if (hit !== undefined) return hit;
      const rows = this.#repo.listRunTests(runId);
      testsCache.set(runId, rows);
      return rows;
    };
    const sets: GateSetInput[] = required.map((setId) => {
      const set = inputs.sets.find((s) => s.id === setId);
      const expectedTestIds =
        set !== undefined ? resolveSetTestIds(set, inputs.tests) : [];
      let latestRun: GateSetInput['latestRun'];
      if (opts?.pendingRun !== undefined) {
        latestRun = {
          run: {
            id: opts.pendingRun.runId, kind: 'test', status: 'done',
            ended: this.#iso(), setIds: opts.pendingRun.setIds,
          },
          tests: opts.pendingRun.results.tests.map((t) => ({
            runId: opts.pendingRun?.runId as string,
            testId: t.id,
            status: t.status,
          })),
        };
      } else if (opts?.runId !== undefined) {
        const run = this.#repo.getRun(opts.runId);
        if (run === undefined) throw vfError(404, 'VF-E017', `không có run ${opts.runId}`);
        latestRun = { run: runToSnapshot(run), tests: testsOf(run.id).map(testToSnapshot) };
      } else {
        // Run đóng gần nhất chứa đủ test kỳ vọng; không có → run gần
        // nhất gắn set (thiếu test sẽ liệt kê rõ).
        const expected = new Set(expectedTestIds);
        const superset = recent.find((r) => {
          const ids = new Set(testsOf(r.id).map((t) => t.testId));
          return [...expected].every((id) => ids.has(id));
        });
        const tagged = recent.find((r) => (r.setIds ?? []).includes(setId));
        const chosen = superset ?? tagged;
        if (chosen !== undefined) {
          latestRun = {
            run: runToSnapshot(chosen),
            tests: testsOf(chosen.id).map(testToSnapshot),
          };
        }
      }
      return { setId, expectedTestIds, ...(latestRun !== undefined ? { latestRun } : {}) };
    });
    const coverage =
      opts?.pendingRun !== undefined
        ? this.#verify.coverageWith(parseEvidenceResults(opts.pendingRun.results) ?? [])
        : this.#verify.coverage();
    const evaluation = evaluateGate({
      config,
      sets,
      coverage: coverage.kinds.map((k) => ({
        kind: k.kind,
        provenPct: k.provenPct,
        noData: k.noData,
      })),
      generatedDrift: inputs.drift,
      ...(() => {
        const m = this.#latestMutationGateInput();
        return m !== undefined ? { mutation: m } : {};
      })(),
      waivers: this.#repo.listWaivers().map((w) => ({
        id: w.id,
        scopeKind: w.scopeKind,
        scopeKey: w.scopeKey,
        reason: w.reason,
        actor: w.actor,
        created: w.created,
        expires: w.expires,
        ...(w.revokedAt !== undefined ? { revokedAt: w.revokedAt } : {}),
      })),
      nowIso: this.#iso(),
    });
    const diagnostics: Diagnostic[] = [...inputs.diagnostics];
    if (evaluation.verdict === 'fail') {
      for (const item of evaluation.items.filter((i) => i.status === 'fail')) {
        diagnostics.push(
          diag('VF-E015', 'error', item.reasons.join('; '), undefined, VF_CATALOG.get('VF-E015')?.hint),
        );
      }
    } else if (evaluation.verdict === 'warn') {
      for (const item of evaluation.items.filter((i) => i.status === 'fail')) {
        diagnostics.push(
          diag('VF-W007', 'warning', item.reasons.join('; '), undefined, VF_CATALOG.get('VF-W007')?.hint),
        );
      }
    }
    const dto: GateEvaluationDto = {
      ...evaluation,
      ...(opts?.runId !== undefined ? { runId: opts.runId } : {}),
      diagnostics,
    };
    if (opts?.auditActor !== undefined) {
      this.#auditAppliedWaivers(dto, opts.auditActor.actor, opts.auditActor.role);
    }
    return dto;
  }

  // --- Waivers ---

  listWaivers(): GateWaiverDto[] {
    const now = this.#iso();
    return this.#repo.listWaivers().map((w) => waiverToDto(w, now));
  }

  createWaiver(
    input: { scopeKind: 'coverage' | 'set' | 'test'; scopeKey: string; reason: string; expires?: string },
    ctx: { actor: string; role: Role },
  ): GateWaiverDto {
    if (ctx.role !== 'engineer') {
      throw vfError(403, 'VF-E016', `vai ${ctx.role} không được tạo waiver (chỉ engineer)`);
    }
    // Scope phải tồn tại thật, không wildcard: waiver gõ sai scope
    // không bao giờ áp được mà không ai biết; '*' waive quá rộng.
    const inputs = this.#verify.gateInputs();
    const scopeKnown =
      input.scopeKind === 'coverage'
        ? (COVERAGE_KINDS as readonly string[]).includes(input.scopeKey)
        : input.scopeKind === 'set'
          ? input.scopeKey === 'generated' || inputs.sets.some((s) => s.id === input.scopeKey)
          : inputs.tests.some((t) => t.id === input.scopeKey);
    if (!scopeKnown) {
      throw vfError(
        422,
        'VF-E016',
        `scope waiver ${input.scopeKind}:${input.scopeKey} không tồn tại (không nhận wildcard '*')`,
      );
    }
    const now = this.#now();
    const expiresMs =
      input.expires === undefined ? now.getTime() + 7 * 24 * 3600 * 1000 : Date.parse(input.expires);
    if (Number.isNaN(expiresMs) || expiresMs <= now.getTime()) {
      throw vfError(422, 'VF-E016', `hạn waiver '${input.expires ?? ''}' phải là thời điểm tương lai`);
    }
    // Chuẩn hóa ISO UTC: offset +07:00 không làm waiver sống lâu hơn thật.
    const expires = new Date(expiresMs).toISOString();
    const rec: GateWaiverRecord = {
      id: newRecordId('waiver'),
      scopeKind: input.scopeKind,
      scopeKey: input.scopeKey,
      reason: input.reason,
      actor: ctx.actor,
      role: ctx.role,
      created: now.toISOString(),
      expires,
    };
    this.#repo.insertWaiver(rec);
    this.#audit?.({
      actor: ctx.actor, role: ctx.role,
      action: 'verify.gate.waiver.created', entity: rec.id,
      detail: { scopeKind: rec.scopeKind, scopeKey: rec.scopeKey, reason: rec.reason, expires },
    });
    return waiverToDto(rec, now.toISOString());
  }

  revokeWaiver(id: string, reason: string, ctx: { actor: string; role: Role }): GateWaiverDto {
    if (ctx.role !== 'engineer') {
      throw vfError(403, 'VF-E016', `vai ${ctx.role} không được thu hồi waiver (chỉ engineer)`);
    }
    const existing = this.#repo.getWaiver(id);
    if (existing === undefined) throw vfError(404, 'VF-E016', `không có waiver ${id}`);
    if (!this.#repo.revokeWaiver(id, ctx.actor, reason, this.#iso())) {
      throw vfError(409, 'VF-E016', `waiver ${id} đã thu hồi trước đó (chỉ thu hồi một lần)`);
    }
    this.#audit?.({
      actor: ctx.actor, role: ctx.role,
      action: 'verify.gate.waiver.revoked', entity: id, detail: { reason },
    });
    return waiverToDto(this.#repo.getWaiver(id) as GateWaiverRecord, this.#iso());
  }

  // --- Đọc runs/compare/trend/flaky/dashboard ---

  listRuns(opts: ListRunsOptions): { items: VerifyRunDto[]; total: number; nextCursor: string | null } {
    const page = this.#repo.listRuns(opts);
    const last = page.items.at(-1);
    const nextCursor =
      page.items.length === (opts.limit ?? 50) && last?.started !== undefined
        ? Buffer.from(JSON.stringify({ started: last.started, id: last.id }), 'utf8').toString('base64url')
        : null;
    return { items: page.items.map((r) => this.#dto(r)), total: page.total, nextCursor };
  }

  getRunDetail(id: string): VerifyRunDetailDto {
    const run = this.#repo.getRun(id);
    if (run === undefined) throw vfError(404, 'VF-E017', `không có run ${id}`);
    return {
      run: this.#dto(run),
      tests: this.#repo.listRunTests(id).map((t) => ({
        runId: t.runId,
        testId: t.testId,
        ...(t.suite !== undefined ? { suite: t.suite } : {}),
        ...(t.file !== undefined ? { file: t.file } : {}),
        status: t.status,
        ...(t.simMs !== undefined ? { simMs: t.simMs } : {}),
        ...(t.wallMs !== undefined ? { wallMs: t.wallMs } : {}),
        ...(t.hash !== undefined ? { hash: t.hash } : {}),
        ...(t.generated !== undefined ? { generated: t.generated } : {}),
        ...(t.requirement !== undefined ? { requirement: t.requirement } : {}),
        ...(t.detail !== undefined ? { detail: t.detail } : {}),
      })),
      expectations: this.#repo.listRunExpectations(id).map((e) => ({
        runId: e.runId,
        testId: e.testId,
        idx: e.idx,
        status: e.status,
        ...(e.kind !== undefined ? { kind: e.kind } : {}),
        ...(e.expr !== undefined ? { expr: e.expr } : {}),
        ...(e.message !== undefined ? { message: e.message } : {}),
        ...(e.armedMs !== undefined ? { armedMs: e.armedMs } : {}),
        ...(e.deadlineMs !== undefined ? { deadlineMs: e.deadlineMs } : {}),
        ...(e.resolvedMs !== undefined ? { resolvedMs: e.resolvedMs } : {}),
        ...(e.timeToMs !== undefined ? { timeToMs: e.timeToMs } : {}),
        ...(e.ceCell !== undefined ? { ceCell: e.ceCell } : {}),
        ...(e.requirement !== undefined ? { requirement: e.requirement } : {}),
        ...(e.observed !== undefined ? { observed: e.observed } : {}),
      })),
      traces: this.#repo.listRunTraces(id).map((t) => ({
        testId: t.testId, artifactId: t.artifactId, kind: t.kind, created: t.created,
      })),
    };
  }

  compare(aId: string, bId: string): CompareResult {
    const a = this.#repo.getRun(aId);
    const b = this.#repo.getRun(bId);
    if (a === undefined) throw vfError(404, 'VF-E017', `không có run ${aId}`);
    if (b === undefined) throw vfError(404, 'VF-E017', `không có run ${bId}`);
    return compareRuns(
      runToSnapshot(a),
      runToSnapshot(b),
      this.#repo.listRunTests(aId).map(testToSnapshot),
      this.#repo.listRunTests(bId).map(testToSnapshot),
      this.#repo.listRunExpectations(aId).map((e) => ({
        runId: e.runId, testId: e.testId, idx: e.idx, status: e.status,
        ...(e.timeToMs !== undefined ? { timeToMs: e.timeToMs } : {}),
      })),
      this.#repo.listRunExpectations(bId).map((e) => ({
        runId: e.runId, testId: e.testId, idx: e.idx, status: e.status,
        ...(e.timeToMs !== undefined ? { timeToMs: e.timeToMs } : {}),
      })),
    );
  }

  /** Điểm trend mutation thật từ run kind=mutation done (Q2=A). */
  mutationTrend(limit = 100): MutationTrendDto {
    const runs = this.#repo
      .listRuns({ kind: 'mutation', status: 'done', limit, offset: 0 })
      .items.filter((r) => r.ended !== undefined)
      .sort((a, b) => ((a.started ?? '') < (b.started ?? '') ? -1 : 1));
    const ids = runs.map((r) => r.id);
    const results = this.#repo.listMutationResultsBulk(ids);
    const classifications = this.#repo.listMutationClassificationsBulk(ids);
    const superseded = new Set(
      classifications.map((c) => c.supersedesId).filter((v) => v !== undefined),
    );
    const points: MutationTrendPointDto[] = runs.map((run) => {
      const runResults = results.filter((r) => r.runId === run.id);
      const current = new Map(
        classifications
          .filter((c) => c.runId === run.id && !superseded.has(c.id))
          .map((c) => [c.mutantId, c.kind] as const),
      );
      const score = computeMutationScore(
        runResults.map((r) => ({ id: r.mutantId, status: r.status })),
        current,
      );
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
        rawScorePercent: score.rawScore === null ? null : score.rawScore * 100,
        rawDenominator: score.rawDenominator,
        classifiedScorePercent:
          score.classifiedScore === null ? null : score.classifiedScore * 100,
        classifiedDenominator: score.classifiedDenominator,
        ...(run.baselineId !== undefined ? { baselineId: run.baselineId } : {}),
      };
    });
    const latest = points.at(-1);
    return { points, ...(latest !== undefined ? { latest } : {}) };
  }

  #latestMutationGateInput():
    | {
        runId: string;
        rawScorePercent: number | null;
        rawDenominator: number;
        classifiedScorePercent: number | null;
        classifiedDenominator: number;
        killed: number;
      }
    | undefined {
    const latest = this.mutationTrend(1).latest;
    // mutationTrend(1) lấy run done mới nhất theo started giảm dần
    // của listRuns rồi sắp tăng dần — điểm duy nhất là mới nhất.
    if (latest === undefined) return undefined;
    return {
      runId: latest.runId,
      rawScorePercent: latest.rawScorePercent,
      rawDenominator: latest.rawDenominator,
      classifiedScorePercent: latest.classifiedScorePercent,
      classifiedDenominator: latest.classifiedDenominator,
      killed: latest.killed,
    };
  }

  trend(opts?: { setId?: string; controllerMode?: string; baselineId?: string; from?: string; to?: string; limit?: number }): { points: TrendPointDto[]; mutation: MutationTrendDto } {
    const runs = this.#repo.listRuns({
      kind: 'test',
      status: 'done',
      limit: opts?.limit ?? 200,
      ...(opts?.setId !== undefined ? { setId: opts.setId } : {}),
      ...(opts?.controllerMode !== undefined ? { controllerMode: opts.controllerMode } : {}),
      ...(opts?.baselineId !== undefined ? { baselineId: opts.baselineId } : {}),
      ...(opts?.from !== undefined ? { from: opts.from } : {}),
      ...(opts?.to !== undefined ? { to: opts.to } : {}),
    }).items;
    return trendRuns(runs.map(runToSnapshot), this.mutationTrend().points);
  }

  flaky(window = 10): FlakyItemDto[] {
    const runs = this.#repo.listRuns({ kind: 'test', limit: 200 }).items
      .filter((r) => r.ended !== undefined);
    const tests = this.#repo.listRunTestsBulk(runs.map((r) => r.id));
    return flakyTests(runs.map(runToSnapshot), tests.map(testToSnapshot), window);
  }

  dashboard(): VerifyDashboardDto {
    const gate = this.evaluateGate();
    const coverage = this.#verify.coverage();
    const latest = this.#repo.listRuns({ kind: 'test', limit: 1 }).items[0];
    const trend = this.trend({ limit: 50 });
    const lastPoint = trend.points.at(-1);
    return {
      gate,
      config: this.#verify.getConfig().config,
      latestRun: latest !== undefined ? this.#dto(latest) : null,
      passRate: lastPoint?.passRate ?? null,
      coverage: coverage.kinds,
      flaky: this.flaky(),
      trend: trend.points,
      mutation: trend.mutation,
      waivers: this.listWaivers(),
      baseline: this.baseline.dashboardCard(),
      diagnostics: [...gate.diagnostics, ...coverage.diagnostics],
    };
  }

  /** Kết quả gần nhất từng test (V5) + cờ flaky. */
  testsSummary(): {
    items: { testId: string; status: string; runId: string; started: string; flaky: boolean }[];
  } {
    const flakyIds = new Set(this.flaky().map((f) => f.testId));
    const seen = new Map<
      string,
      { testId: string; status: string; runId: string; started: string; flaky: boolean }
    >();
    const runs = this.#repo
      .listRuns({ kind: 'test', status: 'done', limit: 200 })
      .items.filter((r) => r.ended !== undefined);
    for (const run of runs) {
      for (const row of this.#repo.listRunTests(run.id)) {
        if (!seen.has(row.testId)) {
          seen.set(row.testId, {
            testId: row.testId,
            status: row.status,
            runId: run.id,
            started: run.started ?? run.ended ?? '',
            flaky: flakyIds.has(row.testId),
          });
        }
      }
    }
    return { items: [...seen.values()].sort((a, b) => a.testId.localeCompare(b.testId)) };
  }

  deleteRun(id: string, ctx: { actor: string; role: Role }): void {
    if (ctx.role !== 'engineer') {
      throw vfError(403, 'VF-E017', `vai ${ctx.role} không được xóa run (chỉ engineer)`);
    }
    let deleted: boolean;
    try {
      deleted = this.#repo.deleteRun(id, ctx.actor, ctx.role);
    } catch (err) {
      throw vfError(409, 'VF-E017', err instanceof Error ? err.message : String(err));
    }
    if (!deleted) throw vfError(404, 'VF-E017', `không có run ${id}`);
  }

  /** Artifact bytes của run (results/report/junit/trace) cho tải xuống. */
  async artifactBytes(artifactId: string): Promise<Buffer> {
    return this.#artifacts.get(artifactId);
  }
}

function waiverToDto(w: GateWaiverRecord, nowIso: string): GateWaiverDto {
  return {
    id: w.id,
    scopeKind: w.scopeKind,
    scopeKey: w.scopeKey,
    reason: w.reason,
    actor: w.actor,
    role: w.role,
    created: w.created,
    expires: w.expires,
    ...(w.revokedAt !== undefined ? { revokedAt: w.revokedAt } : {}),
    ...(w.revokedBy !== undefined ? { revokedBy: w.revokedBy } : {}),
    ...(w.revokeReason !== undefined ? { revokeReason: w.revokeReason } : {}),
    active: isWaiverActive(
      {
        id: w.id, scopeKind: w.scopeKind, scopeKey: w.scopeKey, reason: w.reason,
        actor: w.actor, created: w.created, expires: w.expires,
        ...(w.revokedAt !== undefined ? { revokedAt: w.revokedAt } : {}),
      },
      nowIso,
    ),
  };
}
