// RecordingService — @vcs/server (M6 §8.3, P6.2.1 Q1–Q3).
// Phiên ghi: RecordingCapture (kernel) + hàng runs/recordings (migration
// v2) + artifact gzip JSON-lines trong ArtifactStore + audit append-only.
// Giữ vô hạn tới xóa tường minh; artifact file không tự xóa theo hàng DB.

import { gunzipSync, gzipSync } from 'node:zlib';
import {
  RecordingCapture,
  ReplayError,
  isIntrospectable,
  replayRecording,
  replayRecordingWithTrace,
  type JournalReplayApplier,
  type SimSnapshot,
  type SimulationBundle,
} from '@vcs/kernel';
import {
  REC_CATALOG,
  RecordingFormatError,
  buildTraceIndex,
  diag,
  downsampleTracePoints,
  parseRecording,
  parseRecordingTrace,
  replayResultSchema,
  serializeRecording,
  serializeRecordingTrace,
  traceMetaOf,
  traceStateAt,
  traceToCsv,
  type Diagnostic,
  type JournalEvent,
  type RecordingEventsQuery,
  type RecordingFile,
  type RecordingSummary,
  type RecordingToTestBody,
  type RecordingToTestSaveBody,
  type RecordingTraceFile,
  type JobSummary,
  type ReplayResult,
} from '@vcs/schemas';
import {
  TestRunner,
  convertRecordingToTest,
  loadTestFile,
  type CandidateProvenance,
  type ConvertRecordingResult,
} from '@vcs/testing';
import { loadProject, nodeFS } from '@vcs/project';
import { createServerSimulationFactory } from './test-factory.js';
import { newRecordId, type ArtifactStore, type RecordingRecord, type StoreRepo } from '@vcs/store';
import type { AuditSink, AuthContext } from './auth.js';
import { FileServiceError, type FileService } from './files.js';
import type { JobService } from './jobs.js';
import type { SimulationService } from './sim-service.js';

/** Engine alarm của bundle cho replay journal ack/shelve (P6.4.2). */
function alarmEngineOf(bundle: SimulationBundle): {
  ack(id: string, actor: string, role: never): unknown;
  shelve(id: string, durationMs: number, actor: string, role: never): unknown;
  unshelve(id: string, actor: string, role: never): unknown;
} {
  const comp = bundle.sim.getComponent('alarms') as
    | {
        ack?: (id: string, actor: string, role: never) => unknown;
        shelve?: (id: string, durationMs: number, actor: string, role: never) => unknown;
        unshelve?: (id: string, actor: string, role: never) => unknown;
      }
    | undefined;
  if (comp?.ack === undefined || comp.shelve === undefined || comp.unshelve === undefined) {
    throw new Error('bundle không có alarm engine cho sự kiện journal alarm.* — mở dự án qua server có alarms');
  }
  return comp as ReturnType<typeof alarmEngineOf>;
}

export class RecordingServiceError extends Error {
  readonly diagnostic: Diagnostic;
  readonly status: number;
  constructor(code: string, status: number, message: string) {
    super(`${code}: ${message}`);
    this.name = 'RecordingServiceError';
    this.status = status;
    this.diagnostic = diag(
      code,
      REC_CATALOG.get(code)?.severity ?? 'error',
      message,
      undefined,
      REC_CATALOG.get(code)?.hint,
    );
  }
}

export interface RecordingServiceDeps {
  bundle: SimulationBundle;
  repo: StoreRepo;
  artifacts: ArtifactStore;
  audit?: AuditSink;
  now?: () => Date;
  /** Replay: áp fault/source/manual/timeScale qua service (journal tắt). */
  service?: SimulationService;
  jobs?: JobService;
  cpuCommand?: (id: string, action: 'run' | 'stop' | 'reset') => Promise<{ ok: boolean; message?: string }>;
  /** P6.2.5 to-test: ghi tests/recorded qua FileService (etag/no-overwrite). */
  files?: FileService;
  /** P6.2.5 preview: thư mục dự án để dựng bundle tươi chạy test nháp. */
  projectDir?: string;
  /** P6.3.6 Q2: gắn baseline cho run record/replay như run test. */
  /** Gate P6.4.1: replay không nhân đôi alarms_history (transition không-actor). */
  suspendAlarmHistory?: () => () => void;
  baselineAttachment?: () => {
    baselineId?: string;
    selectionBaseline: { state: string; definitionHash: string; baselineId?: string; baselineLabel?: string };
  };
}

interface ActiveRecording {
  id: string;
  runId: string;
  capture: RecordingCapture;
}

function warningsOf(rec: RecordingRecord): string[] {
  const meta = rec.meta as { warnings?: unknown } | undefined;
  return Array.isArray(meta?.warnings)
    ? meta.warnings.filter((w): w is string => typeof w === 'string')
    : [];
}

export function toRecordingSummary(rec: RecordingRecord): RecordingSummary {
  return {
    id: rec.id,
    ...(rec.runId !== undefined ? { runId: rec.runId } : {}),
    ...(rec.label !== undefined ? { label: rec.label } : {}),
    ...(rec.artifactId !== undefined ? { artifactId: rec.artifactId } : {}),
    projectHash: rec.projectHash,
    seed: rec.seed,
    stepMs: rec.stepMs,
    startStep: rec.startStep,
    ...(rec.endStep !== undefined ? { endStep: rec.endStep } : {}),
    ...(rec.totalSteps !== undefined ? { totalSteps: rec.totalSteps } : {}),
    eventCount: rec.eventCount,
    ...(rec.traceHash !== undefined ? { traceHash: rec.traceHash } : {}),
    deterministic: rec.deterministic,
    created: rec.created,
    ...(rec.ended !== undefined ? { ended: rec.ended } : {}),
    warnings: warningsOf(rec),
  };
}

export class RecordingService {
  readonly #deps: RecordingServiceDeps;
  #active: ActiveRecording | undefined;

  constructor(deps: RecordingServiceDeps) {
    this.#deps = deps;
  }

  get activeId(): string | undefined {
    return this.#active?.id;
  }

  #nowIso(): string {
    return (this.#deps.now?.() ?? new Date()).toISOString();
  }

  start(ctx: AuthContext, label?: string): RecordingSummary {
    if (this.#active !== undefined) {
      throw new RecordingServiceError(
        'REC-E001', 409,
        `đang ghi bản '${this.#active.id}' — dừng bản hiện tại trước khi bắt đầu bản mới`,
      );
    }
    const id = newRecordId('rec');
    const runId = newRecordId('run');
    const created = this.#nowIso();
    const capture = new RecordingCapture(this.#deps.bundle, {
      id,
      ...(label !== undefined ? { label } : {}),
      createdAt: created,
    });
    const header = capture.start();
    const recordAttachment = this.#deps.baselineAttachment?.();
    this.#deps.repo.insertRun({
      id: runId, kind: 'record', seed: header.seed, started: created,
      status: 'running',
      ...(recordAttachment?.baselineId !== undefined
        ? { baselineId: recordAttachment.baselineId }
        : {}),
      ...(recordAttachment !== undefined
        ? { selection: { baseline: recordAttachment.selectionBaseline } }
        : {}),
      actor: ctx.actor, role: ctx.role,
      controllerMode: header.controllers.map((c) => `${c.id}:${c.kind}`).join(','),
    });
    this.#deps.repo.insertRecording({
      id, runId, kind: 'journal',
      ...(label !== undefined ? { label } : {}),
      projectHash: header.projectHash, seed: header.seed, stepMs: header.stepMs,
      startStep: header.startStep, eventCount: 0,
      deterministic: header.deterministic, created,
    });
    this.#active = { id, runId, capture };
    this.#deps.audit?.({
      actor: ctx.actor, role: ctx.role, action: 'recording.started', entity: id,
      detail: { runId, label: label ?? null, deterministic: header.deterministic },
    });
    return this.#summaryOf(id);
  }

  async stop(ctx: AuthContext): Promise<RecordingSummary> {
    const active = this.#active;
    if (active === undefined) {
      throw new RecordingServiceError('REC-E001', 409, 'không có phiên ghi nào đang chạy để dừng');
    }
    const { file, trace } = active.capture.stopWithTrace();
    this.#active = undefined;
    const ended = this.#nowIso();
    const gz = gzipSync(Buffer.from(serializeRecording(file), 'utf8'));
    const artifact = await this.#deps.artifacts.put(gz, {
      kind: 'recording',
      mime: 'application/gzip',
      meta: { recordingId: active.id, format: 'vcs-recording-jsonl-gzip' },
    });
    // P6.2.5 Q2: trace artifact riêng, run_traces kind 'trace'.
    const traceArtifact = await this.#deps.artifacts.put(
      gzipSync(Buffer.from(serializeRecordingTrace(trace), 'utf8')),
      {
        kind: 'trace',
        mime: 'application/gzip',
        meta: { recordingId: active.id, format: 'vcs-recording-trace-jsonl-gzip' },
      },
    );
    this.#deps.repo.updateRecording(active.id, {
      artifactId: artifact.id,
      endStep: file.footer.endStep,
      totalSteps: file.footer.totalSteps,
      eventCount: file.footer.eventCount,
      traceHash: file.footer.traceHash,
      ended,
      meta: {
        warnings: file.footer.warnings,
        traceArtifactId: traceArtifact.id,
        tracePointCount: trace.footer.pointCount,
        traceDroppedTotal: trace.footer.droppedTotal,
      },
    });
    this.#deps.repo.insertRunTrace({
      runId: active.runId, testId: active.id, artifactId: artifact.id,
      kind: 'recording', created: ended,
    });
    this.#deps.repo.insertRunTrace({
      runId: active.runId, testId: active.id, artifactId: traceArtifact.id,
      kind: 'trace', created: ended,
      meta: { pointCount: trace.footer.pointCount, droppedTotal: trace.footer.droppedTotal },
    });
    this.#deps.repo.updateRun(active.runId, {
      status: 'done', ended, resultsHash: file.footer.traceHash,
      summary: {
        recordingId: active.id, eventCount: file.footer.eventCount,
        totalSteps: file.footer.totalSteps, warnings: file.footer.warnings,
      },
    });
    this.#deps.audit?.({
      actor: ctx.actor, role: ctx.role, action: 'recording.stopped', entity: active.id,
      detail: {
        runId: active.runId, artifactId: artifact.id,
        eventCount: file.footer.eventCount, totalSteps: file.footer.totalSteps,
        traceHash: file.footer.traceHash,
      },
    });
    return this.#summaryOf(active.id);
  }

  /** Đóng session: dừng + lưu bản ghi dở thay vì mất bằng chứng. */
  async stopIfActive(ctx: AuthContext): Promise<void> {
    if (this.#active !== undefined) await this.stop(ctx);
  }

  list(limit = 50, offset = 0): { items: RecordingSummary[]; total: number; activeId?: string } {
    const page = this.#deps.repo.listRecordings({ limit, offset });
    return {
      items: page.items.map((rec) => this.#overlayActive(rec)),
      total: page.total,
      ...(this.#active !== undefined ? { activeId: this.#active.id } : {}),
    };
  }

  get(id: string): RecordingSummary {
    return this.#summaryOf(id);
  }

  delete(ctx: AuthContext, id: string): void {
    if (this.#active?.id === id) {
      throw new RecordingServiceError(
        'REC-E001', 409, `bản ghi '${id}' đang ghi — dừng trước khi xóa`,
      );
    }
    const rec = this.#deps.repo.getRecording(id);
    if (rec === undefined) {
      throw new RecordingServiceError('REC-E002', 404, `không tìm thấy bản ghi '${id}'`);
    }
    this.#deps.repo.deleteRecording(id);
    this.#deps.audit?.({
      actor: ctx.actor, role: ctx.role, action: 'recording.deleted', entity: id,
      detail: { artifactId: rec.artifactId ?? null },
    });
  }

  /** Đọc + giải nén + validate artifact recording (REC-E002/E003 ồn ào). */
  async loadFile(id: string): Promise<RecordingFile> {
    const rec = this.#deps.repo.getRecording(id);
    if (rec === undefined) {
      throw new RecordingServiceError('REC-E002', 404, `không tìm thấy bản ghi '${id}'`);
    }
    if (rec.artifactId === undefined) {
      throw new RecordingServiceError(
        'REC-E003', 409, `bản ghi '${id}' chưa dừng nên chưa có artifact`,
      );
    }
    let gz: Buffer;
    try {
      gz = await this.#deps.artifacts.get(rec.artifactId);
    } catch (err) {
      throw new RecordingServiceError(
        'REC-E003', 500,
        `artifact của bản ghi '${id}' không đọc được: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    let text: string;
    try {
      text = gunzipSync(gz).toString('utf8');
    } catch {
      throw new RecordingServiceError(
        'REC-E003', 500, `artifact của bản ghi '${id}' không phải gzip hợp lệ`,
      );
    }
    try {
      return parseRecording(text);
    } catch (err) {
      if (err instanceof RecordingFormatError) {
        throw new RecordingServiceError('REC-E003', 500, err.message.replace(/^REC-E003: /, ''));
      }
      throw err;
    }
  }

  /** Applier replay phía server: service plant + PLC introspectable + cpu ngoài. */
  #applier(): JournalReplayApplier {
    const service = this.#deps.service;
    const must = (r: { ok: boolean; message?: string } | undefined, what: string): void => {
      if (r === undefined) throw new Error(`${what}: service không khả dụng trong phiên này`);
      if (!r.ok) throw new Error(`${what}: ${r.message ?? 'thất bại'}`);
    };
    const plc = () => {
      const found = this.#deps.bundle.controllers.find((c) => isIntrospectable(c));
      if (found === undefined || !isIntrospectable(found)) {
        throw new Error('không có controller introspectable (SoftPlc) cho plc.write/force');
      }
      return found;
    };
    return {
      plcWrite: (ref, value) => { plc().write(ref, value); },
      force: (ref, value) => { plc().force(ref, value); },
      unforce: (ref) => { plc().unforce(ref); },
      faultInject: (request) => { must(service?.plantFaultInject(request), 'fault.inject'); },
      faultClear: (id, source) => {
        if (source === 'test') {
          // TestHost clear không atMs (engine time) — giữ đúng ngữ nghĩa gốc.
          const engine = service?.plant();
          if (engine === undefined || !engine.clearFault(id)) {
            throw new Error(`fault.clear: lỗi '${id}' không tồn tại hoặc đã clear`);
          }
          return;
        }
        must(service?.plantFaultClear(id), 'fault.clear');
      },
      faultClearAll: () => { must(service?.plantFaultClearAll(), 'fault.clearAll'); },
      faultPreset: (equipment, preset, when) => {
        must(service?.plantFaultPreset(equipment, preset, when), 'fault.preset');
      },
      sourceSet: (equipment, spec, name) => {
        must(service?.plantSourceSet(equipment, spec, name), 'source.set');
      },
      manualSet: (equipment, value, name) => {
        must(service?.plantManualSet(equipment, value, name), 'manual.set');
      },
      cpuCommand: async (controller, action) => {
        if (controller === undefined || this.#deps.cpuCommand === undefined) {
          throw new Error(`controller.runstop '${controller ?? '?'}': không có đường cpuCommand`);
        }
        const r = await this.#deps.cpuCommand(controller, action);
        if (!r.ok) throw new Error(`controller.runstop: ${r.message ?? 'thất bại'}`);
      },
      setTimeScale: (scale) => { must(service?.setTimeScale(scale), 'timeScale'); },
      // Journal ack/shelve (P6.4.2): áp thẳng engine, history đang
      // ngưng (suspendAlarmHistory) nên không nhân đôi hàng/audit.
      alarmAck: (alarmId, actor, role) => {
        alarmEngineOf(this.#deps.bundle).ack(alarmId, actor, role as never);
      },
      alarmShelve: (alarmId, actor, role, durationMs) => {
        alarmEngineOf(this.#deps.bundle).shelve(alarmId, durationMs, actor, role as never);
      },
      alarmUnshelve: (alarmId, actor, role) => {
        alarmEngineOf(this.#deps.bundle).unshelve(alarmId, actor, role as never);
      },
    };
  }

  /**
   * Replay đồng bộ trong tiến trình (job handler + test dùng chung):
   * pause sim, khôi phục snapshot gốc, áp journal, so hash. Hàng runs
   * kind=replay + audit recording.replayed ghi cả khi lệch hash.
   */
  async #withAlarmHistorySuspended<T>(fn: () => Promise<T>): Promise<T> {
    const resume = this.#deps.suspendAlarmHistory?.();
    try {
      return await fn();
    } finally {
      resume?.();
    }
  }

  async replay(
    ctx: AuthContext,
    id: string,
    opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
  ): Promise<ReplayResult> {
    if (this.#active !== undefined) {
      throw new RecordingServiceError(
        'REC-E001', 409, `đang ghi bản '${this.#active.id}' — dừng ghi trước khi replay`,
      );
    }
    const file = await this.loadFile(id);
    const runId = newRecordId('run');
    const started = this.#nowIso();
    const replayAttachment = this.#deps.baselineAttachment?.();
    this.#deps.repo.insertRun({
      id: runId, kind: 'replay', seed: file.header.seed, started, status: 'running',
      ...(replayAttachment?.baselineId !== undefined
        ? { baselineId: replayAttachment.baselineId }
        : {}),
      ...(replayAttachment !== undefined
        ? { selection: { baseline: replayAttachment.selectionBaseline } }
        : {}),
      actor: ctx.actor, role: ctx.role,
      controllerMode: file.header.controllers.map((c) => `${c.id}:${c.kind}`).join(','),
    });
    this.#deps.service?.pause();
    try {
      const result = await this.#withAlarmHistorySuspended(() => replayRecording(this.#deps.bundle, file, {
        applier: this.#applier(),
        ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
        ...(opts.onProgress !== undefined ? { onProgress: opts.onProgress } : {}),
      }));
      const ended = this.#nowIso();
      this.#deps.repo.updateRun(runId, {
        status: result.status === 'mismatch' ? 'error' : 'done',
        ended, resultsHash: result.actualHash,
        summary: { ...result },
      });
      this.#deps.audit?.({
        actor: ctx.actor, role: ctx.role, action: 'recording.replayed', entity: id,
        detail: {
          runId, status: result.status, deterministic: result.deterministic,
          expectedHash: result.expectedHash, actualHash: result.actualHash,
        },
      });
      return result;
    } catch (err) {
      this.#deps.repo.updateRun(runId, {
        status: 'error', ended: this.#nowIso(),
        summary: { recordingId: id, error: err instanceof Error ? err.message : String(err) },
      });
      if (err instanceof ReplayError) {
        throw new RecordingServiceError(err.code, err.code === 'REC-E005' ? 409 : 422, err.message.replace(/^REC-E\d+: /, ''));
      }
      throw err;
    }
  }

  /** Kết quả replay gần nhất của bản ghi (runs kind=replay), null nếu chưa. */
  lastReplay(id: string): ReplayResult | null {
    this.get(id);
    const runs = this.#deps.repo.listRuns({ kind: 'replay', limit: 100, offset: 0 }).items;
    for (const run of runs) {
      const parsed = replayResultSchema.safeParse(run.summary);
      if (parsed.success && parsed.data.recordingId === id) {
        return { ...parsed.data, runId: run.id };
      }
    }
    return null;
  }

  /** Replay qua JobService lane sim (API/UI): trả job summary ngay. */
  submitReplay(ctx: AuthContext, id: string): JobSummary {
    if (this.#active !== undefined) {
      throw new RecordingServiceError(
        'REC-E001', 409, `đang ghi bản '${this.#active.id}' — dừng ghi trước khi replay`,
      );
    }
    this.get(id); // REC-E002 nếu không tồn tại
    const jobs = this.#deps.jobs;
    if (jobs === undefined) {
      throw new RecordingServiceError('REC-E001', 409, 'JobService không khả dụng trong phiên này');
    }
    return jobs.submit({
      kind: 'recording-replay',
      lane: 'sim',
      params: { recordingId: id },
      actor: ctx.actor,
      role: ctx.role,
      handler: async (job) => {
        const result = await this.replay(ctx, id, {
          signal: job.signal,
          onProgress: (done, total) => {
            job.progress(total === 0 ? 100 : Math.round((done / total) * 100),
              `replay ${String(done)}/${String(total)} bước`);
          },
        });
        job.log(
          result.status === 'matched'
            ? `REC: hash replay trùng bản ghi (${result.actualHash.slice(0, 12)}…)`
            : `REC: replay ${result.status} (replay ${result.actualHash.slice(0, 12)}… ≠ ${result.expectedHash.slice(0, 12)}…)` +
              (result.deterministic ? ' — REC-E004' : ' — best-effort REC-W003'),
        );
        return {
          result,
          resultArtifact: {
            data: JSON.stringify(result, null, 2),
            kind: 'recording-replay',
            mime: 'application/json',
          },
        };
      },
    });
  }

  // --- P6.2.5 chi tiết / scrub / derive / export --------------------------------

  /** Chi tiết recording: metadata + header + trace meta + replay gần nhất. */
  async detail(id: string): Promise<Record<string, unknown>> {
    const summary = this.get(id);
    let header: RecordingFile['header'] | undefined;
    let footer: RecordingFile['footer'] | undefined;
    if (summary.ended !== undefined) {
      const file = await this.loadFile(id);
      header = file.header;
      footer = file.footer;
    }
    const trace = await this.loadTrace(id).catch(() => undefined);
    return {
      ...summary,
      ...(header !== undefined
        ? {
            projectName: header.projectName,
            startSimTimeMs: header.startSimTimeMs,
            controllers: header.controllers,
          }
        : {}),
      ...(footer !== undefined ? { endSimTimeMs: footer.endSimTimeMs } : {}),
      trace: trace !== undefined ? traceMetaOf(trace.file, trace.artifactId) : null,
      lastReplay: this.lastReplay(id),
    };
  }

  /** Sự kiện journal lọc theo kind/source/offset/search + phân trang. */
  async events(
    id: string,
    query: RecordingEventsQuery,
  ): Promise<{ items: JournalEvent[]; total: number }> {
    const file = await this.loadFile(id);
    const filtered = file.events.filter((e) => {
      if (query.kind !== undefined && e.kind !== query.kind) return false;
      if (query.source !== undefined && e.source !== query.source) return false;
      if (query.offsetFrom !== undefined && e.offset < query.offsetFrom) return false;
      if (query.offsetTo !== undefined && e.offset > query.offsetTo) return false;
      if (
        query.search !== undefined &&
        !JSON.stringify(e).toLowerCase().includes(query.search.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
    return {
      items: filtered.slice(query.pageOffset, query.pageOffset + query.limit),
      total: filtered.length,
    };
  }

  /**
   * Đọc trace artifact (ưu tiên 'trace' ghi kèm, sau 'derived-trace').
   * Chưa có → undefined (recording cũ chưa derive), không bịa từ history RAM.
   */
  async loadTrace(
    id: string,
  ): Promise<{ file: RecordingTraceFile; artifactId: string } | undefined> {
    const rec = this.#deps.repo.getRecording(id);
    if (rec === undefined) {
      throw new RecordingServiceError('REC-E002', 404, `không tìm thấy bản ghi '${id}'`);
    }
    if (rec.runId === undefined) return undefined;
    const traces = this.#deps.repo
      .listRunTraces(rec.runId)
      .filter((t) => t.testId === id && (t.kind === 'trace' || t.kind === 'derived-trace'));
    const chosen =
      traces.find((t) => t.kind === 'trace') ?? traces.find((t) => t.kind === 'derived-trace');
    if (chosen === undefined) return undefined;
    let text: string;
    try {
      text = gunzipSync(await this.#deps.artifacts.get(chosen.artifactId)).toString('utf8');
    } catch (err) {
      throw new RecordingServiceError(
        'REC-E003', 500,
        `trace artifact của bản ghi '${id}' không đọc được: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    try {
      const file = parseRecordingTrace(text);
      if (file.header.recordingId !== id) {
        throw new RecordingServiceError(
          'REC-E003', 500,
          `trace artifact thuộc bản ghi '${file.header.recordingId}' không khớp bản ghi '${id}' — không dùng làm bằng chứng scrub/candidate`,
        );
      }
      return { file, artifactId: chosen.artifactId };
    } catch (err) {
      if (err instanceof RecordingServiceError) throw err;
      if (err instanceof RecordingFormatError) {
        throw new RecordingServiceError('REC-E003', 500, err.message.replace(/^REC-E003: /, ''));
      }
      throw err;
    }
  }

  async #requireTrace(id: string): Promise<{ file: RecordingTraceFile; artifactId: string }> {
    const trace = await this.loadTrace(id);
    if (trace === undefined) {
      throw new RecordingServiceError(
        'REC-E001', 409,
        `bản ghi '${id}' chưa có trace (recording cũ) — derive-trace bằng replay một lần trước khi scrub`,
      );
    }
    return trace;
  }

  /** Series trace ≤16 tag, downsample min/max + cờ tường minh. */
  async traceSeries(
    id: string,
    tags: readonly string[] | undefined,
    maxPoints: number,
  ): Promise<Record<string, unknown>> {
    const { file, artifactId } = await this.#requireTrace(id);
    const index = buildTraceIndex(file);
    const wanted = tags ?? file.header.tags.slice(0, 16).map((t) => t.name);
    const series = wanted.map((tag) => {
      const points = index.byTag.get(tag) ?? [];
      const down = downsampleTracePoints(points, maxPoints);
      return {
        tag,
        kind: file.header.tags.find((t) => t.name === tag)?.kind ?? 'number',
        points: down.points,
        totalPoints: points.length,
        downsampled: down.downsampled,
      };
    });
    return { meta: traceMetaOf(file, artifactId), series };
  }

  /** Bảng giá trị tại offset scrub (từ trace artifact, không history RAM). */
  async stateAt(
    id: string,
    offset: number,
    tags: readonly string[] | undefined,
  ): Promise<Record<string, unknown>> {
    const { file } = await this.#requireTrace(id);
    if (offset > file.header.totalSteps) {
      throw new RecordingServiceError(
        'REC-E001', 400,
        `offset ${String(offset)} vượt totalSteps ${String(file.header.totalSteps)} của bản ghi '${id}'`,
      );
    }
    const state = traceStateAt(buildTraceIndex(file), offset, tags);
    return {
      ...state,
      simTimeMs: file.header.startSimTimeMs + offset * file.header.stepMs,
      provenance: file.header.provenance,
      ...(file.header.status !== undefined ? { status: file.header.status } : {}),
    };
  }

  /**
   * Derive trace cho recording cũ: replay một lần trong lane sim,
   * chụp sim sống trước (nếu capability) và khôi phục sau job.
   * Controller ngoài: bắt buộc confirmExternal, status best-effort.
   */
  async deriveTrace(
    ctx: AuthContext,
    id: string,
    confirmExternal: boolean,
    opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
  ): Promise<Record<string, unknown>> {
    if (this.#active !== undefined) {
      throw new RecordingServiceError(
        'REC-E001', 409, `đang ghi bản '${this.#active.id}' — dừng ghi trước khi derive-trace`,
      );
    }
    const existing = await this.loadTrace(id);
    if (existing !== undefined) {
      return {
        meta: traceMetaOf(existing.file, existing.artifactId),
        alreadyExisted: true,
        restoredLive: false,
        warnings: [],
      };
    }
    const file = await this.loadFile(id);
    const hasExternal = file.header.controllers.some((c) => c.kind === 'external');
    if (hasExternal && !confirmExternal) {
      throw new RecordingServiceError(
        'REC-E001', 409,
        `bản ghi '${id}' có controller ngoài: derive-trace replay đụng sim sống và chỉ best-effort — gửi confirmExternal=true để xác nhận`,
      );
    }
    const rec = this.#deps.repo.getRecording(id) as { runId?: string };
    this.#deps.service?.pause();
    // Chụp sim sống nếu capability cho phép; không chụp được + đã confirm
    // thì chạy và nói rõ không khôi phục (không im lặng).
    let liveSnapshot: unknown;
    let snapshotError: string | undefined;
    try {
      if (this.#deps.bundle.sim.pendingCount > 0) {
        this.#deps.bundle.sim.applyInbox();
        this.#deps.bundle.tags.flush();
      }
      liveSnapshot = this.#deps.bundle.sim.snapshotAll();
    } catch (err) {
      snapshotError = err instanceof Error ? err.message : String(err);
    }
    try {
      const { result, trace } = await this.#withAlarmHistorySuspended(() => replayRecordingWithTrace(this.#deps.bundle, file, {
        applier: this.#applier(),
        captureTrace: true,
        createdAt: this.#nowIso(),
        ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
        ...(opts.onProgress !== undefined ? { onProgress: opts.onProgress } : {}),
      }));
      if (trace === undefined) throw new Error('derive-trace không sinh trace');
      const artifact = await this.#deps.artifacts.put(
        gzipSync(Buffer.from(serializeRecordingTrace(trace), 'utf8')),
        {
          kind: 'derived-trace',
          mime: 'application/gzip',
          meta: { recordingId: id, format: 'vcs-recording-trace-jsonl-gzip' },
        },
      );
      if (rec.runId !== undefined) {
        this.#deps.repo.insertRunTrace({
          runId: rec.runId, testId: id, artifactId: artifact.id,
          kind: 'derived-trace', created: this.#nowIso(),
          meta: {
            pointCount: trace.footer.pointCount,
            droppedTotal: trace.footer.droppedTotal,
            status: result.status,
            expectedHash: result.expectedHash,
            actualHash: result.actualHash,
          },
        });
      }
      this.#deps.audit?.({
        actor: ctx.actor, role: ctx.role, action: 'recording.trace-derived', entity: id,
        detail: {
          artifactId: artifact.id, status: result.status,
          expectedHash: result.expectedHash, actualHash: result.actualHash,
          pointCount: trace.footer.pointCount,
        },
      });
      const warnings = [...result.warnings];
      if (snapshotError !== undefined) {
        warnings.push(
          `REC-W001: không chụp được sim sống trước derive (${snapshotError}) — sim ở trạng thái cuối replay`,
        );
      }
      return {
        meta: traceMetaOf(trace, artifact.id),
        result,
        alreadyExisted: false,
        restoredLive: liveSnapshot !== undefined,
        warnings,
      };
    } catch (err) {
      if (err instanceof ReplayError) {
        throw new RecordingServiceError(
          err.code, err.code === 'REC-E005' ? 409 : 422,
          err.message.replace(/^REC-E\d+: /, ''),
        );
      }
      throw err;
    } finally {
      if (liveSnapshot !== undefined) {
        this.#deps.bundle.sim.restoreAll(
          liveSnapshot as SimSnapshot,
        );
        this.#deps.bundle.tags.flush();
      }
    }
  }

  /** Derive qua JobService lane sim (API/UI). */
  submitDeriveTrace(ctx: AuthContext, id: string, confirmExternal: boolean): JobSummary {
    this.get(id);
    const jobs = this.#deps.jobs;
    if (jobs === undefined) {
      throw new RecordingServiceError('REC-E001', 409, 'JobService không khả dụng trong phiên này');
    }
    return jobs.submit({
      kind: 'recording-derive-trace',
      lane: 'sim',
      params: { recordingId: id },
      actor: ctx.actor,
      role: ctx.role,
      handler: async (job) => {
        const out = await this.deriveTrace(ctx, id, confirmExternal, {
          signal: job.signal,
          onProgress: (done, total) => {
            job.progress(
              total === 0 ? 100 : Math.round((done / total) * 100),
              `derive-trace ${String(done)}/${String(total)} bước`,
            );
          },
        });
        return {
          result: out,
          resultArtifact: {
            data: JSON.stringify(out, null, 2),
            kind: 'recording-derive-trace',
            mime: 'application/json',
          },
        };
      },
    });
  }

  /** Xuất trace CSV / recording gzip / YAML nháp (chưa expectation duyệt). */
  async exportRecording(
    ctx: AuthContext,
    id: string,
    format: 'csv' | 'recording' | 'yaml',
    tags: readonly string[] | undefined,
  ): Promise<{ filename: string; contentType: string; body: Buffer }> {
    let out: { filename: string; contentType: string; body: Buffer };
    if (format === 'recording') {
      const rec = this.#deps.repo.getRecording(id);
      if (rec?.artifactId === undefined) {
        throw new RecordingServiceError('REC-E002', 404, `không tìm thấy artifact bản ghi '${id}'`);
      }
      out = {
        filename: `${id}.recording.gz`,
        contentType: 'application/gzip',
        body: await this.#deps.artifacts.get(rec.artifactId),
      };
    } else if (format === 'csv') {
      const { file } = await this.#requireTrace(id);
      out = {
        filename: `${id}-trace.csv`,
        contentType: 'text/csv; charset=utf-8',
        body: Buffer.from(traceToCsv(file, tags), 'utf8'),
      };
    } else {
      const file = await this.loadFile(id);
      const trace = await this.loadTrace(id);
      const converted = convertRecordingToTest(file, {
        slug: id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'recording',
        ...(trace !== undefined ? { trace: trace.file } : {}),
      });
      out = {
        filename: `${id}-draft.test.yaml`,
        contentType: 'application/yaml; charset=utf-8',
        body: Buffer.from(converted.yaml, 'utf8'),
      };
    }
    this.#deps.audit?.({
      actor: ctx.actor, role: ctx.role, action: 'recording.exported', entity: id,
      detail: { format, filename: out.filename, bytes: out.body.length },
    });
    return out;
  }

  // --- P6.2.5 seek + to-test preview -------------------------------------------

  /**
   * Seek sim sống về mốc offset của recording (Q2: confirm riêng ở route).
   * Replay tới bước offset (chạy offset+1 bước để trạng thái khớp trace
   * state?offset — điểm đổi trong bước offset mang offset đó), sim dừng
   * PAUSED tại mốc. Controller ngoài: confirmExternal + best-effort.
   */
  async seek(
    ctx: AuthContext,
    id: string,
    offset: number,
    confirmExternal: boolean,
    opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
  ): Promise<Record<string, unknown>> {
    if (this.#active !== undefined) {
      throw new RecordingServiceError(
        'REC-E001', 409, `đang ghi bản '${this.#active.id}' — dừng ghi trước khi seek`,
      );
    }
    const file = await this.loadFile(id);
    if (offset > file.footer.totalSteps) {
      throw new RecordingServiceError(
        'REC-E001', 400,
        `offset ${String(offset)} vượt totalSteps ${String(file.footer.totalSteps)} của bản ghi '${id}'`,
      );
    }
    const hasExternal = file.header.controllers.some((c) => c.kind === 'external');
    if (hasExternal && !confirmExternal) {
      throw new RecordingServiceError(
        'REC-E001', 409,
        `bản ghi '${id}' có controller ngoài: seek đụng sim sống và chỉ best-effort — gửi confirmExternal=true để xác nhận`,
      );
    }
    this.#deps.service?.pause();
    const until = offset >= file.footer.totalSteps ? file.footer.totalSteps : offset + 1;
    try {
      const { result, stepsReplayed } = await this.#withAlarmHistorySuspended(() => replayRecordingWithTrace(
        this.#deps.bundle,
        file,
        {
          applier: this.#applier(),
          untilOffset: until,
          ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
          ...(opts.onProgress !== undefined ? { onProgress: opts.onProgress } : {}),
        },
      ));
      this.#deps.audit?.({
        actor: ctx.actor, role: ctx.role, action: 'recording.seek', entity: id,
        detail: { offset, stepsReplayed, deterministic: result.deterministic },
      });
      return {
        recordingId: id,
        offset,
        stepsReplayed,
        simTimeMs: this.#deps.bundle.sim.simTimeMs,
        stepCount: this.#deps.bundle.sim.stepCount,
        deterministic: result.deterministic,
        warnings: result.warnings,
      };
    } catch (err) {
      if (err instanceof ReplayError) {
        throw new RecordingServiceError(
          err.code, err.code === 'REC-E005' ? 409 : 422,
          err.message.replace(/^REC-E\d+: /, ''),
        );
      }
      throw err;
    }
  }

  submitSeek(
    ctx: AuthContext,
    id: string,
    offset: number,
    confirmExternal: boolean,
  ): JobSummary {
    this.get(id);
    const jobs = this.#deps.jobs;
    if (jobs === undefined) {
      throw new RecordingServiceError('REC-E001', 409, 'JobService không khả dụng trong phiên này');
    }
    return jobs.submit({
      kind: 'recording-seek',
      lane: 'sim',
      params: { recordingId: id, offset },
      actor: ctx.actor,
      role: ctx.role,
      handler: async (job) => {
        const out = await this.seek(ctx, id, offset, confirmExternal, {
          signal: job.signal,
          onProgress: (done, total) => {
            job.progress(
              total === 0 ? 100 : Math.round((done / total) * 100),
              `seek ${String(done)}/${String(total)} bước`,
            );
          },
        });
        return {
          result: out,
          resultArtifact: {
            data: JSON.stringify(out, null, 2),
            kind: 'recording-seek',
            mime: 'application/json',
          },
        };
      },
    });
  }

  /** Provenance candidate từ trace hiện có (Q1). */
  async #candidateProvenance(
    id: string,
    file: RecordingFile,
  ): Promise<{ trace?: RecordingTraceFile; provenance: CandidateProvenance }> {
    // Trace hỏng/lệch bản ghi → REC-E003 lộ ra, không nuốt thành
    // "chưa có trace" (gate P6.2.5).
    const trace = await this.loadTrace(id);
    if (trace === undefined) {
      return { provenance: file.header.deterministic ? 'recorded' : 'best-effort' };
    }
    // Trace ghi kèm của bản ghi controller ngoài vẫn chỉ best-effort:
    // candidate không tick mặc định (Q1/OQ-535).
    if (!file.header.deterministic || !trace.file.header.deterministic) {
      return { trace: trace.file, provenance: 'best-effort' };
    }
    if (trace.file.header.provenance === 'recorded') {
      return { trace: trace.file, provenance: 'recorded' };
    }
    const status = trace.file.header.status;
    return {
      trace: trace.file,
      provenance:
        status === 'matched' ? 'replay-matched' : status === 'mismatch' ? 'mismatch' : 'best-effort',
    };
  }

  /** Chuyển recording → YAML + candidate (không chạy preview). */
  async convertForTest(
    id: string,
    body: RecordingToTestBody,
  ): Promise<ConvertRecordingResult & { provenance: CandidateProvenance; hasTrace: boolean }> {
    const file = await this.loadFile(id);
    const { trace, provenance } = await this.#candidateProvenance(id, file);
    const converted = convertRecordingToTest(file, {
      slug: body.slug,
      ...(body.title !== undefined ? { title: body.title } : {}),
      expectations: body.expectations,
      pulseSeqs: body.pulseSeqs,
      faultClearEquipment: body.faultClearEquipment,
      isolation: body.isolation,
      ...(trace !== undefined ? { trace } : {}),
      provenance,
    });
    if (trace === undefined) {
      converted.warnings.push({
        code: 'REC-W007',
        message: 'chưa có trace cho bản ghi này — không gợi ý expectation; derive-trace trước để có bằng chứng',
      });
    }
    return { ...converted, provenance, hasTrace: trace !== undefined };
  }

  /**
   * Preview chạy thật test nháp trên bundle tươi (không đụng sim sống):
   * loadTestFile + TestRunner như vcs test. Blocked REC-E007 → không chạy,
   * trả blocked tường minh. Instructor preview được, không lưu (route).
   */
  async previewToTest(
    _ctx: AuthContext,
    id: string,
    body: RecordingToTestBody,
    opts: { signal?: AbortSignal } = {},
  ): Promise<Record<string, unknown>> {
    const converted = await this.convertForTest(id, body);
    const base: Record<string, unknown> = {
      recordingId: id,
      testId: converted.testId,
      yaml: converted.yaml,
      warnings: converted.warnings,
      blocked: converted.blocked,
      candidates: converted.candidates,
      setupSuggestions: converted.setupSuggestions,
      provenance: converted.provenance,
      hasTrace: converted.hasTrace,
    };
    if (converted.blocked.length > 0) {
      return { ...base, preview: null, passed: false };
    }
    const projectDir = this.#deps.projectDir;
    if (projectDir === undefined) {
      throw new RecordingServiceError(
        'REC-E001', 409, 'preview không khả dụng: phiên không có projectDir',
      );
    }
    const loaded = loadTestFile(converted.yaml, `tests/recorded/${body.slug}.test.yaml`);
    if (loaded.program === undefined) {
      return {
        ...base,
        preview: null,
        passed: false,
        loadDiagnostics: loaded.diagnostics,
      };
    }
    const model = await loadProject(nodeFS(projectDir));
    const runner = new TestRunner({
      factory: createServerSimulationFactory(projectDir),
      meta: {
        project: model.config.name,
        vcsVersion: '0.1.0',
        seed: model.config.seed,
        sim: {
          stepMs: model.config.simulation.stepMs,
          plcScanMs: model.config.simulation.plcScanMs,
          timeScale: 'max',
        },
        lang: model.config.language,
      },
      ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
    });
    const results = await runner.runSuiteAsync([loaded.program], {}, []);
    const passed =
      results.summary.fail === 0 &&
      results.summary.error === 0 &&
      results.summary.pass > 0;
    return {
      ...base,
      passed,
      preview: {
        summary: results.summary,
        resultsHash: results.resultsHash,
        tests: results.tests.map((t) => ({
          id: t.id,
          status: t.status,
          ...(t.error !== undefined ? { error: t.error } : {}),
          expectations: t.expectations.map((e) => ({
            id: e.id, kind: e.kind, expr: e.expr, status: e.status,
            ...(e.message !== undefined ? { message: e.message } : {}),
          })),
          steps: t.steps.slice(-50),
        })),
      },
    };
  }

  submitPreviewToTest(
    ctx: AuthContext,
    id: string,
    body: RecordingToTestBody,
  ): JobSummary {
    this.get(id);
    const jobs = this.#deps.jobs;
    if (jobs === undefined) {
      throw new RecordingServiceError('REC-E001', 409, 'JobService không khả dụng trong phiên này');
    }
    return jobs.submit({
      kind: 'recording-to-test-preview',
      lane: 'sim',
      params: { recordingId: id, slug: body.slug },
      actor: ctx.actor,
      role: ctx.role,
      handler: async (job) => {
        const out = await this.previewToTest(ctx, id, body, { signal: job.signal });
        job.log(
          out['passed'] === true
            ? 'REC: preview to-test ĐẠT'
            : 'REC: preview to-test chưa đạt (xem blocked/expectation)',
        );
        return {
          result: out,
          resultArtifact: {
            data: JSON.stringify(out, null, 2),
            kind: 'recording-to-test-preview',
            mime: 'application/json',
          },
        };
      },
    });
  }

  /**
   * Lưu test sinh từ recording (Q3): preview đạt mới lưu (mặc định),
   * FileService etag/no-overwrite — file đích đã có mà không etag khớp
   * → 409, không ghi đè im lặng. Chỉ engineer (route editDefinitions).
   */
  async saveToTest(
    ctx: AuthContext,
    id: string,
    body: RecordingToTestSaveBody,
  ): Promise<Record<string, unknown>> {
    const files = this.#deps.files;
    if (files === undefined) {
      throw new RecordingServiceError(
        'REC-E001', 409, 'lưu test không khả dụng: phiên không có FileService',
      );
    }
    const preview = await this.previewToTest(ctx, id, body);
    if ((preview['blocked'] as unknown[]).length > 0) {
      throw new RecordingServiceError(
        'REC-E007', 422,
        `recording '${id}' còn mục blocked REC-E007 — không lưu test như đã đạt`,
      );
    }
    if (body.requirePreviewPass && preview['passed'] !== true) {
      throw new RecordingServiceError(
        'REC-E007', 422,
        `preview test '${body.slug}' chưa đạt — không ghi file (tắt requirePreviewPass là lựa chọn tường minh)`,
      );
    }
    const path = `tests/recorded/${body.slug}.test.yaml`;
    let entry;
    try {
      entry = files.write(path, Buffer.from(String(preview['yaml']), 'utf8'), body.etag);
    } catch (err) {
      if (err instanceof FileServiceError) {
        throw new RecordingServiceError(
          'REC-E001', err.status === 412 ? 409 : err.status,
          `${err.message} — file đích '${path}' đã tồn tại thì gửi etag hiện tại để ghi đè tường minh, hoặc đổi slug`,
        );
      }
      throw err;
    }
    this.#deps.audit?.({
      actor: ctx.actor, role: ctx.role, action: 'recording.to-test.saved', entity: id,
      detail: {
        path, etag: entry.etag, testId: preview['testId'],
        previewPassed: preview['passed'] === true,
        requirePreviewPass: body.requirePreviewPass,
      },
    });
    return {
      path,
      etag: entry.etag,
      testId: preview['testId'],
      yaml: preview['yaml'],
      warnings: preview['warnings'],
      candidates: preview['candidates'],
      preview: preview['preview'],
      passed: preview['passed'],
    };
  }

  #summaryOf(id: string): RecordingSummary {
    const rec = this.#deps.repo.getRecording(id);
    if (rec === undefined) {
      throw new RecordingServiceError('REC-E002', 404, `không tìm thấy bản ghi '${id}'`);
    }
    return this.#overlayActive(rec);
  }

  #overlayActive(rec: RecordingRecord): RecordingSummary {
    const summary = toRecordingSummary(rec);
    if (this.#active?.id === rec.id) {
      summary.eventCount = this.#active.capture.eventCount;
      summary.totalSteps = this.#active.capture.stepsRun;
    }
    return summary;
  }
}
