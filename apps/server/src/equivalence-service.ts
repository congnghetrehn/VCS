// EquivalenceService — @vcs/server (M6 §9.7, P6.3.11 Q1–Q3=A
// docs/plans/P6.3.11.md): định nghĩa verify/equivalence/*.yaml,
// chạy hai phía (open-loop ép I từ trace reference / closed-loop
// plant sống / testSet), persist run kind='equivalence' chỉ-thêm
// + trace artifact hai phía + kết quả JSON + audit; chấp nhận
// khác biệt append-only qua audit (run đã đóng không UPDATE).
// Dùng chung API/CLI parity. Vai ép ở service + routes.

import { gunzipSync, gzipSync } from 'node:zlib';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  EQUIVALENCE_DIR,
  compareEquivalence,
  eqDiag,
  equivalenceHash,
  equivalenceTagSeries,
  equivalenceVerdictView,
  parseEquivalenceYaml,
  serializeEquivalence,
  validateEquivalence,
  type EquivalenceTraceSide,
  type EquivalenceValidateContext,
} from '@vcs/analysis';
import {
  RecordingFormatError,
  parseRecording,
  parseRecordingTrace,
  serializeRecordingTrace,
  type Diagnostic,
  type EquivalenceAccepted,
  type EquivalenceAcceptBody,
  type EquivalenceDefinition,
  type EquivalenceDefinitionDto,
  type EquivalenceDefinitionsDto,
  type EquivalenceResult,
  type EquivalenceRunDetailDto,
  type EquivalenceRunDto,
  type EquivalenceSeriesDto,
  type EquivalenceSideInfo,
  type EquivalenceValidateDto,
  type JobSummary,
  type RecordingFile,
  type RecordingTraceFile,
} from '@vcs/schemas';
import { loadProject, nodeFS } from '@vcs/project';
import {
  newRecordId,
  type ArtifactStore,
  type RunRecord,
  type StoreRepo,
} from '@vcs/store';
import type { AuditSink, AuthContext } from './auth.js';
import {
  runClosedLoopRecordingSide,
  runOpenLoopRecordingSide,
  runTestSetSide,
  type EquivalenceSideRun,
} from './equivalence-runner.js';
import type { JobService } from './jobs.js';
import type { RunStoreService } from './run-store-service.js';
import type { VerifyService } from './verify-service.js';

export class EquivalenceServiceError extends Error {
  readonly status: number;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    const first = diagnostics[0] ?? eqDiag('EQ-E006', 'error', 'lỗi equivalence service');
    super(`${first.code}: ${first.message}`);
    this.name = 'EquivalenceServiceError';
    this.status = status;
    this.diagnostics = diagnostics;
  }
  get diagnostic(): Diagnostic {
    return this.diagnostics[0] as Diagnostic;
  }
}

function fail(status: number, code: string, message: string): never {
  throw new EquivalenceServiceError(status, [eqDiag(code, 'error', message)]);
}

export interface EquivalenceServiceDeps {
  repo: StoreRepo;
  artifacts: ArtifactStore;
  verify: VerifyService;
  runStore: RunStoreService;
  jobs?: JobService;
  audit?: AuditSink;
  now?: () => Date;
  /**
   * Ngữ cảnh đồng bộ cho Problems (OQ-697): controllers + tag I/Q
   * số/bool từ model session đã nạp, để EQ-E004/EQ-W006/EQ-W007/
   * EQ-E005 controller hiện trong dock. Vắng = validate không ctx
   * như cũ. Recording/testSet không cấp ở đây (store/sets đổi ngoài
   * model) — treo hai loại đó vẫn hiện ở màn Equivalence/validate,
   * nơi #context() đọc tươi.
   */
  problemsContext?: () => EquivalenceValidateContext;
}

interface DefinitionEntry {
  path: string;
  definition?: EquivalenceDefinition;
  diagnostics: Diagnostic[];
}

export class EquivalenceService {
  readonly dir: string;
  readonly #deps: EquivalenceServiceDeps;
  #running = false;

  constructor(dir: string, deps: EquivalenceServiceDeps) {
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

  // --- Ngữ cảnh dự án + định nghĩa -------------------------------------------

  async #context(): Promise<{
    ctx: EquivalenceValidateContext;
    controllers: EquivalenceDefinitionsDto['controllers'];
    recordings: EquivalenceDefinitionsDto['recordings'];
    testSets: string[];
    tags: string[];
  }> {
    const model = await loadProject(nodeFS(this.dir));
    const tags = model.catalog
      .all()
      .filter((t) => (t.area === 'I' || t.area === 'Q') && t.type !== 'String')
      .map((t) => t.name)
      .sort();
    const controllers = model.config.controllers.map((c) => ({
      id: c.id,
      mode: c.mode,
      deterministic: c.mode === 'builtin',
    }));
    const recordings = this.#deps.repo
      .listRecordings({ limit: 200, offset: 0 })
      .items.filter((r) => r.ended !== undefined)
      .map((r) => ({
        id: r.id,
        ...(r.label !== undefined ? { label: r.label } : {}),
        deterministic: r.deterministic,
        ...(r.ended !== undefined ? { ended: r.ended } : {}),
      }));
    let testSets: string[] = [];
    try {
      testSets = this.#deps.verify.gateInputs().sets.map((s) => s.id).sort();
    } catch {
      testSets = [];
    }
    return {
      ctx: {
        controllers: controllers.map((c) => c.id),
        recordings: recordings.map((r) => r.id),
        testSets,
        tags,
      },
      controllers,
      recordings,
      testSets,
      tags,
    };
  }

  #readDefinitions(): DefinitionEntry[] {
    const root = join(this.dir, ...EQUIVALENCE_DIR.split('/'));
    let names: string[] = [];
    try {
      names = readdirSync(root)
        .filter((n) => n.endsWith('.yaml') || n.endsWith('.yml'))
        .sort();
    } catch {
      return [];
    }
    return names.map((name) => {
      const path = `${EQUIVALENCE_DIR}/${name}`;
      const parsed = parseEquivalenceYaml(readFileSync(join(root, name), 'utf8'), path);
      return {
        path,
        ...(parsed.definition !== undefined ? { definition: parsed.definition } : {}),
        diagnostics: parsed.diagnostics,
      };
    });
  }

  async listDefinitions(): Promise<EquivalenceDefinitionsDto> {
    const { ctx, controllers, recordings, testSets } = await this.#context();
    const entries = this.#readDefinitions();
    const seen = new Map<string, string>();
    const items: EquivalenceDefinitionDto[] = [];
    const allDiagnostics: Diagnostic[] = [];
    for (const entry of entries) {
      const diagnostics = [...entry.diagnostics];
      if (entry.definition !== undefined) {
        const prev = seen.get(entry.definition.id);
        if (prev !== undefined) {
          diagnostics.push(
            eqDiag(
              'EQ-E001',
              'error',
              `id định nghĩa '${entry.definition.id}' trùng với ${prev}`,
              entry.path,
            ),
          );
        } else {
          seen.set(entry.definition.id, entry.path);
        }
        diagnostics.push(
          ...validateEquivalence(entry.definition, entry.path, ctx).diagnostics,
        );
      }
      allDiagnostics.push(...diagnostics);
      items.push({
        id: entry.definition?.id ?? entry.path,
        ...(entry.definition?.title !== undefined ? { title: entry.definition.title } : {}),
        path: entry.path,
        hash: entry.definition !== undefined ? equivalenceHash(entry.definition) : '',
        ...(entry.definition !== undefined ? { definition: entry.definition } : {}),
        diagnostics,
      });
    }
    return { items, controllers, recordings, testSets, diagnostics: allDiagnostics };
  }

  async getDefinition(id: string): Promise<EquivalenceDefinitionDto> {
    const list = await this.listDefinitions();
    const found = list.items.find((i) => i.id === id);
    if (found === undefined) fail(404, 'EQ-E009', `định nghĩa equivalence '${id}' không tìm thấy`);
    return found;
  }

  /** Validate YAML nháp hoặc định nghĩa đã có; save ghi file (engineer). */
  async validate(
    ctx: AuthContext,
    input: { yaml?: string | undefined; definitionId?: string | undefined; save?: boolean | undefined },
  ): Promise<EquivalenceValidateDto> {
    const { ctx: vctx } = await this.#context();
    let definition: EquivalenceDefinition | undefined;
    let diagnostics: Diagnostic[] = [];
    let path: string | undefined;
    if (input.yaml !== undefined) {
      const parsed = parseEquivalenceYaml(input.yaml, `${EQUIVALENCE_DIR}/<draft>.yaml`);
      definition = parsed.definition;
      diagnostics = parsed.diagnostics;
      if (definition !== undefined) path = `${EQUIVALENCE_DIR}/${definition.id}.yaml`;
    } else if (input.definitionId !== undefined) {
      const matches = this.#readDefinitions().filter(
        (e) => e.definition?.id === input.definitionId,
      );
      if (matches.length > 1) {
        fail(
          422,
          'EQ-E001',
          `id định nghĩa '${input.definitionId}' trùng ở ${matches.map((m) => m.path).join(', ')} — đổi id hoặc xóa bản trùng trước khi validate/chạy`,
        );
      }
      const entry = matches[0];
      if (entry === undefined) {
        fail(404, 'EQ-E009', `định nghĩa equivalence '${input.definitionId}' không tìm thấy`);
      }
      definition = entry.definition;
      diagnostics = entry.diagnostics;
      path = entry.path;
    } else {
      fail(400, 'EQ-E001', 'validate cần yaml nháp hoặc definitionId');
    }
    let resolvedTags: string[] = [];
    let ignoredTags: string[] = [];
    if (definition !== undefined) {
      const validated = validateEquivalence(definition, path ?? EQUIVALENCE_DIR, vctx);
      diagnostics = [...diagnostics, ...validated.diagnostics];
      resolvedTags = validated.resolvedTags;
      ignoredTags = validated.ignoredTags;
    }
    const ok = definition !== undefined && diagnostics.every((d) => d.severity !== 'error');
    if (input.save === true) {
      if (ctx.role !== 'engineer') {
        fail(403, 'EQ-E010', `vai ${ctx.role} không lưu định nghĩa equivalence — chỉ engineer`);
      }
      if (!ok || definition === undefined || path === undefined) {
        throw new EquivalenceServiceError(422, diagnostics);
      }
      const root = join(this.dir, ...EQUIVALENCE_DIR.split('/'));
      mkdirSync(root, { recursive: true });
      writeFileSync(join(root, `${definition.id}.yaml`), serializeEquivalence(definition), 'utf8');
      this.#audit(ctx, 'equivalence.definition.saved', definition.id, {
        path,
        hash: equivalenceHash(definition),
      });
    }
    return {
      ok,
      ...(definition !== undefined ? { definition } : {}),
      ...(definition !== undefined ? { hash: equivalenceHash(definition) } : {}),
      ...(path !== undefined ? { path } : {}),
      resolvedTags,
      ignoredTags,
      diagnostics,
    };
  }

  /**
   * Diagnostic định nghĩa cho Problems (đồng bộ). Có problemsContext
   * thì validate kèm controllers/tags của model session (OQ-697:
   * EQ-E004 khớp 0 + EQ-W006/W007 pattern treo hiện trong dock);
   * không có thì chỉ diagnostic không cần ngữ cảnh như trước.
   */
  diagnostics(): Diagnostic[] {
    const ctx = this.#deps.problemsContext?.() ?? {};
    const out: Diagnostic[] = [];
    for (const entry of this.#readDefinitions()) {
      out.push(...entry.diagnostics);
      if (entry.definition !== undefined) {
        out.push(...validateEquivalence(entry.definition, entry.path, ctx).diagnostics);
      }
    }
    return out;
  }

  // --- Recording từ store ------------------------------------------------------

  async #loadRecording(id: string): Promise<RecordingFile> {
    const rec = this.#deps.repo.getRecording(id);
    if (rec === undefined) fail(404, 'EQ-E005', `recording '${id}' không có trong store dự án`);
    if (rec.artifactId === undefined) {
      fail(409, 'EQ-E006', `recording '${id}' chưa dừng nên chưa có artifact`);
    }
    try {
      const text = gunzipSync(await this.#deps.artifacts.get(rec.artifactId)).toString('utf8');
      return parseRecording(text);
    } catch (err) {
      if (err instanceof RecordingFormatError) fail(500, 'EQ-E006', err.message);
      fail(
        500,
        'EQ-E006',
        `artifact recording '${id}' không đọc được: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async #loadRecordingTrace(id: string): Promise<RecordingTraceFile> {
    const rec = this.#deps.repo.getRecording(id);
    if (rec === undefined) fail(404, 'EQ-E005', `recording '${id}' không có trong store dự án`);
    if (rec.runId === undefined) {
      fail(409, 'EQ-E006', `recording '${id}' chưa có trace — derive-trace trước khi equivalence`);
    }
    const traces = this.#deps.repo
      .listRunTraces(rec.runId)
      .filter((t) => t.testId === id && (t.kind === 'trace' || t.kind === 'derived-trace'));
    const chosen =
      traces.find((t) => t.kind === 'trace') ?? traces.find((t) => t.kind === 'derived-trace');
    if (chosen === undefined) {
      fail(
        409,
        'EQ-E006',
        `recording '${id}' chưa có trace (recording cũ) — derive-trace bằng replay một lần trước khi equivalence`,
      );
    }
    try {
      const text = gunzipSync(await this.#deps.artifacts.get(chosen.artifactId)).toString('utf8');
      const file = parseRecordingTrace(text);
      if (file.header.recordingId !== id) {
        fail(
          500,
          'EQ-E006',
          `trace artifact thuộc recording '${file.header.recordingId}' không khớp '${id}'`,
        );
      }
      return file;
    } catch (err) {
      if (err instanceof EquivalenceServiceError) throw err;
      if (err instanceof RecordingFormatError) fail(500, 'EQ-E006', err.message);
      fail(
        500,
        'EQ-E006',
        `trace artifact recording '${id}' không đọc được: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  // --- Chạy --------------------------------------------------------------------

  get running(): boolean {
    return this.#running;
  }

  /** Lane sim bận (job chạy/xếp hàng hoặc equivalence đang chạy) → 409. */
  #assertLaneFree(): void {
    if (this.#running) {
      fail(409, 'EQ-E007', 'đang có equivalence chạy trong lane sim — chờ xong rồi chạy lại');
    }
    const jobs = this.#deps.jobs;
    if (jobs !== undefined) {
      const busy = jobs
        .list({ limit: 100, offset: 0 })
        .items.some(
          (j) => j.lane === 'sim' && (j.state === 'running' || j.state === 'queued' || j.state === 'cancelling'),
        );
      if (busy) {
        fail(409, 'EQ-E007', 'lane sim đang bận job mô phỏng khác — chờ xong/hủy rồi chạy equivalence');
      }
    }
  }

  /** Chạy qua JobService lane sim (API/UI): trả job summary ngay. */
  submitRun(ctx: AuthContext, definitionId: string): JobSummary & { runId?: string } {
    if (ctx.role !== 'engineer') {
      fail(403, 'EQ-E010', `vai ${ctx.role} không chạy equivalence — chỉ engineer`);
    }
    this.#assertLaneFree();
    const jobs = this.#deps.jobs;
    if (jobs === undefined) fail(409, 'EQ-E007', 'JobService không khả dụng trong phiên này');
    const holder: { runId?: string } = {};
    const summary = jobs.submit({
      kind: 'equivalence-run',
      lane: 'sim',
      params: { definitionId },
      actor: ctx.actor,
      role: ctx.role,
      handler: async (job) => {
        const detail = await this.runDefinition(ctx, definitionId, {
          signal: job.signal,
          onProgress: (done, total, label) => {
            job.progress(total === 0 ? 100 : Math.round((done / total) * 100), label);
          },
          onRunCreated: (runId) => {
            holder.runId = runId;
          },
        });
        job.log(
          `EQ ${detail.definitionId ?? definitionId}: điểm ${String(detail.scorePercent ?? 0)}% verdict ${detail.effectiveVerdict ?? detail.verdict ?? '?'}`,
        );
        return {
          result: detail,
          resultArtifact: {
            data: JSON.stringify(detail, null, 2),
            kind: 'equivalence-run',
            mime: 'application/json',
          },
        };
      },
    });
    return { ...summary, ...(holder.runId !== undefined ? { runId: holder.runId } : {}) };
  }

  /**
   * Chạy đồng bộ trong tiến trình (job handler + CLI + test):
   * validate → insert run running → chạy hai phía → compare →
   * artifact trace/kết quả → đóng run một lần + audit.
   */
  async runDefinition(
    ctx: AuthContext,
    definitionId: string,
    opts: {
      signal?: AbortSignal;
      onProgress?: (done: number, total: number, label: string) => void;
      onRunCreated?: (runId: string) => void;
      source?: 'live' | 'cli';
    } = {},
  ): Promise<EquivalenceRunDetailDto> {
    if (ctx.role !== 'engineer') {
      fail(403, 'EQ-E010', `vai ${ctx.role} không chạy equivalence — chỉ engineer`);
    }
    if (this.#running) {
      fail(409, 'EQ-E007', 'đang có equivalence chạy — chờ xong rồi chạy lại');
    }
    const matches = this.#readDefinitions().filter((e) => e.definition?.id === definitionId);
    if (matches.length > 1) {
      fail(
        422,
        'EQ-E001',
        `id định nghĩa '${definitionId}' trùng ở ${matches.map((m) => m.path).join(', ')} — không chạy bản đầu tiên im lặng, đổi id hoặc xóa bản trùng`,
      );
    }
    const entry = matches[0];
    if (entry === undefined || entry.definition === undefined) {
      if (entry !== undefined) throw new EquivalenceServiceError(422, entry.diagnostics);
      fail(404, 'EQ-E009', `định nghĩa equivalence '${definitionId}' không tìm thấy`);
    }
    const def = entry.definition;
    const { ctx: vctx } = await this.#context();
    const validated = validateEquivalence(def, entry.path, vctx);
    if (validated.diagnostics.some((d) => d.severity === 'error')) {
      throw new EquivalenceServiceError(422, validated.diagnostics);
    }

    const runId = newRecordId('run');
    const started = this.#iso();
    const attachment = this.#deps.runStore.baseline.attachment();
    const selection = {
      equivalence: {
        definitionId: def.id,
        definitionHash: equivalenceHash(def),
        definition: def,
        reference: def.reference,
        candidate: def.candidate,
        mode: def.inputs.mode,
        source: def.inputs.source,
      },
      baseline: attachment.selectionBaseline,
    };
    this.#deps.repo.insertRun({
      id: runId,
      kind: 'equivalence',
      started,
      status: 'running',
      actor: ctx.actor,
      role: ctx.role,
      source: opts.source ?? 'live',
      controllerMode: `${
        def.reference.kind === 'controller' ? def.reference.controller : def.reference.recording
      }->${def.candidate.controller}:${def.inputs.mode}`,
      ...(attachment.baselineId !== undefined ? { baselineId: attachment.baselineId } : {}),
      selection,
    });
    opts.onRunCreated?.(runId);
    this.#running = true;
    try {
      const { result, refTrace, candTrace, sideWarnings } = await this.#execute(
        def,
        runId,
        validated.resolvedTags,
        validated.ignoredTags,
        opts,
      );
      // OQ-697: warning validate (EQ-W006/W007 pattern treo) đi vào
      // bằng chứng run — verdict pass không giấu phạm vi so hẹp hơn
      // khai báo. Chỉ warning; error đã chặn ở validate phía trên.
      for (const d of validated.diagnostics) {
        if (d.severity === 'warning') result.warnings.push(d);
      }
      if (attachment.baselineId === undefined) {
        result.warnings.push(
          eqDiag(
            'EQ-W004',
            'warning',
            `cây định nghĩa ${attachment.selectionBaseline.state} so baseline hiện hành — run không gắn baseline_id, ghi rõ selection.baseline`,
          ),
        );
      }
      for (const w of sideWarnings) {
        result.warnings.push(eqDiag('EQ-W001', 'warning', w));
      }
      const ended = this.#iso();
      const refArtifact = await this.#deps.artifacts.put(
        gzipSync(Buffer.from(serializeRecordingTrace(refTrace), 'utf8')),
        { kind: 'eq-reference-trace', mime: 'application/gzip', meta: { runId, definitionId: def.id } },
      );
      const candArtifact = await this.#deps.artifacts.put(
        gzipSync(Buffer.from(serializeRecordingTrace(candTrace), 'utf8')),
        { kind: 'eq-candidate-trace', mime: 'application/gzip', meta: { runId, definitionId: def.id } },
      );
      this.#deps.repo.insertRunTrace({
        runId,
        testId: def.id,
        artifactId: refArtifact.id,
        kind: 'eq-reference',
        created: ended,
        meta: { pointCount: refTrace.footer.pointCount },
      });
      this.#deps.repo.insertRunTrace({
        runId,
        testId: def.id,
        artifactId: candArtifact.id,
        kind: 'eq-candidate',
        created: ended,
        meta: { pointCount: candTrace.footer.pointCount },
      });
      const resultArtifact = await this.#deps.artifacts.put(
        Buffer.from(`${JSON.stringify(result, null, 2)}\n`, 'utf8'),
        { kind: 'equivalence-result', mime: 'application/json', meta: { runId, definitionId: def.id } },
      );
      const summary = {
        definitionId: def.id,
        definitionHash: result.definitionHash,
        mode: result.mode,
        scorePercent: result.scorePercent,
        timeMatchPercent: result.timeMatchPercent,
        verdict: result.verdict,
        bestEffort: result.bestEffort,
        firstDiffMs: result.firstDiffMs,
        counts: result.counts,
        baselineState: attachment.selectionBaseline.state,
      };
      this.#deps.repo.closeRun(runId, {
        ended,
        status: 'done',
        summary,
        resultsArtifact: resultArtifact.id,
        resultsHash: equivalenceHash(def),
      });
      this.#audit(ctx, 'equivalence.run.completed', runId, {
        definitionId: def.id,
        definitionHash: result.definitionHash,
        scorePercent: result.scorePercent,
        verdict: result.verdict,
        bestEffort: result.bestEffort,
        baselineState: attachment.selectionBaseline.state,
        ...(attachment.baselineId !== undefined ? { baselineId: attachment.baselineId } : {}),
      });
      return await this.getRun(runId);
    } catch (err) {
      const cancelled = opts.signal?.aborted === true;
      try {
        this.#deps.repo.closeRun(runId, {
          ended: this.#iso(),
          status: cancelled ? 'cancelled' : 'error',
          summary: {
            definitionId: def.id,
            error: err instanceof Error ? err.message : String(err),
          },
        });
      } catch {
        // Run đã đóng (lỗi sau close) — không che lỗi gốc.
      }
      this.#audit(ctx, 'equivalence.run.failed', runId, {
        definitionId: def.id,
        cancelled,
        error: err instanceof Error ? err.message : String(err),
      });
      if (err instanceof EquivalenceServiceError) throw err;
      throw new EquivalenceServiceError(422, [
        eqDiag(
          'EQ-E006',
          'error',
          `chạy equivalence '${def.id}' thất bại: ${err instanceof Error ? err.message : String(err)}`,
        ),
      ]);
    } finally {
      this.#running = false;
    }
  }

  async #execute(
    def: EquivalenceDefinition,
    runId: string,
    resolvedTags: string[],
    ignoredTags: string[],
    opts: {
      signal?: AbortSignal;
      onProgress?: (done: number, total: number, label: string) => void;
    },
  ): Promise<{
    result: EquivalenceResult;
    refTrace: RecordingTraceFile;
    candTrace: RecordingTraceFile;
    sideWarnings: string[];
  }> {
    const sideWarnings: string[] = [];
    let refSide: EquivalenceTraceSide;
    let candSide: EquivalenceTraceSide;
    let refTrace: RecordingTraceFile;
    let candTrace: RecordingTraceFile;
    const progress = (side: string) => (done: number, total: number) => {
      opts.onProgress?.(done, total, `${side} ${String(done)}/${String(total)}`);
    };

    if ('recording' in def.inputs.source) {
      const recording = await this.#loadRecording(def.inputs.source.recording);
      const referenceTrace = await this.#loadRecordingTrace(def.inputs.source.recording);
      // Candidate luôn chạy tươi; reference trace hoặc controller chạy tươi.
      const runControllerSide = async (
        controllerId: string,
        label: string,
      ): Promise<EquivalenceSideRun> =>
        def.inputs.mode === 'openLoop'
          ? runOpenLoopRecordingSide(this.dir, controllerId, recording, referenceTrace, {
              ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
              onProgress: progress(label),
            })
          : runClosedLoopRecordingSide(this.dir, controllerId, recording, {
              ...(def.inputs.durationMs !== undefined
                ? { durationMs: def.inputs.durationMs }
                : {}),
              ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
              onProgress: progress(label),
            });
      if (def.reference.kind === 'recording-trace') {
        refTrace = referenceTrace;
        const info: EquivalenceSideInfo = {
          label: def.reference.recording,
          kind: 'recording-trace',
          provenance: referenceTrace.header.provenance,
          deterministic: referenceTrace.header.deterministic,
          ...(referenceTrace.header.status !== undefined
            ? { status: referenceTrace.header.status }
            : {}),
          stepMs: referenceTrace.header.stepMs,
          totalSteps: referenceTrace.header.totalSteps,
          coverage: referenceTrace.header.coverage,
        };
        refSide = { info, tags: referenceTrace.header.tags, points: referenceTrace.points };
      } else {
        const refRun = await runControllerSide(def.reference.controller, 'reference');
        refTrace = refRun.trace;
        sideWarnings.push(...refRun.warnings.map((w) => `reference: ${w}`));
        refSide = { info: refRun.info, tags: refTrace.header.tags, points: refTrace.points };
      }
      const candRun = await runControllerSide(def.candidate.controller, 'candidate');
      candTrace = candRun.trace;
      sideWarnings.push(...candRun.warnings.map((w) => `candidate: ${w}`));
      candSide = { info: candRun.info, tags: candTrace.header.tags, points: candTrace.points };
    } else {
      // testSet: reference controller + candidate controller cùng set.
      if (def.reference.kind !== 'controller') {
        fail(422, 'EQ-E002', 'inputs.source.testSet cần reference controller');
      }
      const selection = this.#deps.runStore.resolveSelection({
        setIds: [def.inputs.source.testSet],
        actor: 'equivalence',
        role: 'engineer',
      });
      const input = {
        files: selection.jobInput.files,
        testIds: selection.jobInput.testIds ?? [],
        ...(selection.jobInput.seed !== undefined ? { seed: selection.jobInput.seed } : {}),
      };
      const refRun = await runTestSetSide(this.dir, def.reference.controller, input, {
        runId,
        side: 'reference',
        ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
        onProgress: progress('reference'),
      });
      const candRun = await runTestSetSide(this.dir, def.candidate.controller, input, {
        runId,
        side: 'candidate',
        ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
        onProgress: progress('candidate'),
      });
      refTrace = refRun.trace;
      candTrace = candRun.trace;
      if (refRun.testSummary !== undefined) {
        sideWarnings.push(
          `reference testSet ${def.inputs.source.testSet}: ${String(refRun.testSummary.pass)}/${String(refRun.testSummary.total)} pass (fail ${String(refRun.testSummary.fail)}, error ${String(refRun.testSummary.error)}) — trace vẫn so sánh`,
        );
      }
      if (candRun.testSummary !== undefined) {
        sideWarnings.push(
          `candidate testSet ${def.inputs.source.testSet}: ${String(candRun.testSummary.pass)}/${String(candRun.testSummary.total)} pass (fail ${String(candRun.testSummary.fail)}, error ${String(candRun.testSummary.error)}) — trace vẫn so sánh`,
        );
      }
      refSide = { info: refRun.info, tags: refTrace.header.tags, points: refTrace.points };
      candSide = { info: candRun.info, tags: candTrace.header.tags, points: candTrace.points };
    }

    const result = compareEquivalence(def, refSide, candSide, { resolvedTags, ignoredTags });
    return { result, refTrace, candTrace, sideWarnings };
  }

  // --- Đọc run / chấp nhận / series ---------------------------------------------

  #acceptedOf(runId: string): EquivalenceAccepted[] {
    // Phân trang hết audit: cắt 500 im lặng làm chấp nhận thứ 501
    // biến mất khỏi verdict/gói (gate P6.3.11).
    const items: ReturnType<EquivalenceServiceDeps['repo']['listAudit']>['items'] = [];
    for (let offset = 0; ; offset += 500) {
      const page = this.#deps.repo.listAudit({
        limit: 500,
        offset,
        action: 'equivalence.difference.accepted',
        entity: runId,
      });
      items.push(...page.items);
      if (items.length >= page.total || page.items.length === 0) break;
    }
    return items
      .slice()
      .sort((a, b) => a.id - b.id)
      .map((item) => {
        const d = (item.detail ?? {}) as {
          tag?: string;
          fromMs?: number;
          toMs?: number;
          reason?: string;
        };
        return {
          tag: d.tag ?? '',
          ...(d.fromMs !== undefined ? { fromMs: d.fromMs } : {}),
          ...(d.toMs !== undefined ? { toMs: d.toMs } : {}),
          reason: d.reason ?? '',
          actor: item.actor,
          role: item.role,
          at: item.at,
        };
      })
      .filter((a) => a.tag !== '');
  }

  async #resultOf(run: RunRecord): Promise<EquivalenceResult | undefined> {
    if (run.resultsArtifact === undefined) return undefined;
    try {
      const raw = await this.#deps.artifacts.get(run.resultsArtifact);
      return JSON.parse(raw.toString('utf8')) as EquivalenceResult;
    } catch {
      return undefined;
    }
  }

  #runDto(run: RunRecord, result?: EquivalenceResult): EquivalenceRunDto {
    const summary = (run.summary ?? {}) as Record<string, unknown>;
    const selection = (run.selection ?? {}) as {
      equivalence?: { definitionId?: string; definitionHash?: string; mode?: string };
      baseline?: { state?: string };
    };
    const accepted = result !== undefined ? this.#acceptedOf(run.id) : [];
    const view = result !== undefined ? equivalenceVerdictView(result, accepted) : undefined;
    return {
      id: run.id,
      ...(selection.equivalence?.definitionId !== undefined
        ? { definitionId: selection.equivalence.definitionId }
        : typeof summary['definitionId'] === 'string'
          ? { definitionId: summary['definitionId'] }
          : {}),
      ...(selection.equivalence?.definitionHash !== undefined
        ? { definitionHash: selection.equivalence.definitionHash }
        : {}),
      ...(selection.equivalence?.mode !== undefined ? { mode: selection.equivalence.mode } : {}),
      status: run.status,
      ...(run.started !== undefined ? { started: run.started } : {}),
      ...(run.ended !== undefined ? { ended: run.ended } : {}),
      ...(run.actor !== undefined ? { actor: run.actor } : {}),
      ...(run.baselineId !== undefined ? { baselineId: run.baselineId } : {}),
      ...(selection.baseline?.state !== undefined
        ? { baselineState: selection.baseline.state }
        : {}),
      ...(typeof summary['scorePercent'] === 'number'
        ? { scorePercent: summary['scorePercent'] }
        : {}),
      ...(typeof summary['timeMatchPercent'] === 'number'
        ? { timeMatchPercent: summary['timeMatchPercent'] }
        : {}),
      ...(summary['verdict'] === 'pass' || summary['verdict'] === 'fail'
        ? { verdict: summary['verdict'] }
        : {}),
      ...(view !== undefined ? { effectiveVerdict: view.verdict } : {}),
      ...(typeof summary['bestEffort'] === 'boolean'
        ? { bestEffort: summary['bestEffort'] }
        : {}),
      ...(summary['firstDiffMs'] === null || typeof summary['firstDiffMs'] === 'number'
        ? { firstDiffMs: summary['firstDiffMs'] }
        : {}),
      ...(summary['counts'] !== undefined
        ? { counts: summary['counts'] as NonNullable<EquivalenceRunDto['counts']> }
        : {}),
      ...(typeof summary['error'] === 'string' ? { error: summary['error'] } : {}),
    };
  }

  async listRuns(limit = 50): Promise<{ items: EquivalenceRunDto[]; total: number }> {
    const page = this.#deps.repo.listRuns({ kind: 'equivalence', limit, offset: 0 });
    const items: EquivalenceRunDto[] = [];
    for (const run of page.items) {
      items.push(this.#runDto(run, await this.#resultOf(run)));
    }
    return { items, total: page.total };
  }

  async getRun(runId: string): Promise<EquivalenceRunDetailDto> {
    const run = this.#deps.repo.getRun(runId);
    if (run === undefined || run.kind !== 'equivalence') {
      fail(404, 'EQ-E009', `run equivalence '${runId}' không tìm thấy`);
    }
    const result = await this.#resultOf(run);
    const accepted = this.#acceptedOf(runId);
    return {
      ...this.#runDto(run, result),
      ...(result !== undefined ? { result } : {}),
      accepted,
      ...(result !== undefined
        ? { verdictView: equivalenceVerdictView(result, accepted) }
        : {}),
      ...(run.selection !== undefined ? { selection: run.selection } : {}),
      traces: this.#deps.repo
        .listRunTraces(runId)
        .filter((t) => t.kind === 'eq-reference' || t.kind === 'eq-candidate')
        .map((t) => ({ kind: t.kind, artifactId: t.artifactId })),
    };
  }

  /** Chấp nhận khác biệt: engineer + lý do, audit append-only. */
  async accept(
    ctx: AuthContext,
    runId: string,
    body: EquivalenceAcceptBody,
  ): Promise<EquivalenceRunDetailDto> {
    if (ctx.role !== 'engineer') {
      fail(403, 'EQ-E010', `vai ${ctx.role} không chấp nhận khác biệt — chỉ engineer`);
    }
    if (body.reason.trim() === '') fail(422, 'EQ-E008', 'chấp nhận khác biệt bắt buộc lý do');
    if (body.fromMs !== undefined && body.toMs !== undefined && body.fromMs > body.toMs) {
      fail(422, 'EQ-E008', `khoảng chấp nhận fromMs ${String(body.fromMs)} > toMs ${String(body.toMs)}`);
    }
    const detail = await this.getRun(runId);
    if (detail.status !== 'done' || detail.result === undefined) {
      fail(
        422,
        'EQ-E008',
        `run '${runId}' status=${detail.status} chưa đóng done — chỉ chấp nhận khác biệt trên run đã đóng có kết quả`,
      );
    }
    const tag = detail.result.tags.find((t) => t.tag === body.tag);
    if (tag === undefined) {
      fail(404, 'EQ-E009', `tag '${body.tag}' không có trong kết quả run '${runId}'`);
    }
    if (tag.classification !== 'value-diff') {
      fail(
        422,
        'EQ-E008',
        `tag '${body.tag}' phân loại ${tag.classification} — chỉ chấp nhận value-diff`,
      );
    }
    this.#audit(ctx, 'equivalence.difference.accepted', runId, {
      tag: body.tag,
      ...(body.fromMs !== undefined ? { fromMs: body.fromMs } : {}),
      ...(body.toMs !== undefined ? { toMs: body.toMs } : {}),
      reason: body.reason.trim(),
    });
    return this.getRun(runId);
  }

  async accepted(runId: string): Promise<{ items: EquivalenceAccepted[] }> {
    await this.getRun(runId);
    return { items: this.#acceptedOf(runId) };
  }

  /** Series đồng bộ một tag từ trace artifact hai phía của run. */
  async series(runId: string, tag: string): Promise<EquivalenceSeriesDto> {
    const detail = await this.getRun(runId);
    const selection = (detail.selection ?? {}) as {
      equivalence?: { definition?: EquivalenceDefinition };
    };
    const def = selection.equivalence?.definition;
    if (def === undefined || detail.result === undefined) {
      fail(422, 'EQ-E006', `run '${runId}' thiếu định nghĩa/kết quả để dựng series`);
    }
    const loadSide = async (
      kind: string,
      info: EquivalenceSideInfo,
    ): Promise<EquivalenceTraceSide> => {
      const traceRef = detail.traces.find((t) => t.kind === kind);
      if (traceRef === undefined) fail(422, 'EQ-E006', `run '${runId}' thiếu trace ${kind}`);
      const text = gunzipSync(await this.#deps.artifacts.get(traceRef.artifactId)).toString('utf8');
      const file = parseRecordingTrace(text);
      return { info, tags: file.header.tags, points: file.points };
    };
    const refSide = await loadSide('eq-reference', detail.result.reference);
    const candSide = await loadSide('eq-candidate', detail.result.candidate);
    const tagResult = detail.result.tags.find((t) => t.tag === tag);
    if (tagResult === undefined) {
      fail(404, 'EQ-E009', `tag '${tag}' không có trong kết quả run '${runId}'`);
    }
    const s = equivalenceTagSeries(def, refSide, candSide, tag);
    return {
      tag,
      kind: s.kind,
      classification: tagResult.classification,
      firstDiffMs: tagResult.firstDiffMs,
      analogTolerance: def.compare.analogTolerance,
      timeToleranceMs: def.compare.timeToleranceMs,
      reference: s.reference,
      candidate: s.candidate,
      toleranceBand: s.toleranceBand,
      downsampled: s.downsampled,
    };
  }

  /** Định nghĩa snapshot + trace bytes cho báo cáo/gói (commit 8). */
  async packageInputs(runId: string): Promise<{
    detail: EquivalenceRunDetailDto;
    definition: EquivalenceDefinition;
    traces: Array<{ kind: string; artifactId: string; bytes: Buffer }>;
  }> {
    const detail = await this.getRun(runId);
    const selection = (detail.selection ?? {}) as {
      equivalence?: { definition?: EquivalenceDefinition };
    };
    const definition = selection.equivalence?.definition;
    if (definition === undefined) {
      fail(422, 'EQ-E006', `run '${runId}' thiếu snapshot định nghĩa trong selection`);
    }
    const traces: Array<{ kind: string; artifactId: string; bytes: Buffer }> = [];
    for (const t of detail.traces) {
      traces.push({
        kind: t.kind,
        artifactId: t.artifactId,
        bytes: await this.#deps.artifacts.get(t.artifactId),
      });
    }
    return { detail, definition, traces };
  }
}

