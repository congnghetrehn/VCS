// RecordingService — @vcs/server (M6 §8.3, P6.2.1 Q1–Q3).
// Phiên ghi: RecordingCapture (kernel) + hàng runs/recordings (migration
// v2) + artifact gzip JSON-lines trong ArtifactStore + audit append-only.
// Giữ vô hạn tới xóa tường minh; artifact file không tự xóa theo hàng DB.

import { gunzipSync, gzipSync } from 'node:zlib';
import { RecordingCapture, type SimulationBundle } from '@vcs/kernel';
import {
  REC_CATALOG,
  RecordingFormatError,
  diag,
  parseRecording,
  serializeRecording,
  type Diagnostic,
  type RecordingFile,
  type RecordingSummary,
} from '@vcs/schemas';
import { newRecordId, type ArtifactStore, type RecordingRecord, type StoreRepo } from '@vcs/store';
import type { AuditSink, AuthContext } from './auth.js';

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
    this.#deps.repo.insertRun({
      id: runId, kind: 'record', seed: header.seed, started: created,
      status: 'running',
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
    const file = active.capture.stop();
    this.#active = undefined;
    const ended = this.#nowIso();
    const gz = gzipSync(Buffer.from(serializeRecording(file), 'utf8'));
    const artifact = await this.#deps.artifacts.put(gz, {
      kind: 'recording',
      mime: 'application/gzip',
      meta: { recordingId: active.id, format: 'vcs-recording-jsonl-gzip' },
    });
    this.#deps.repo.updateRecording(active.id, {
      artifactId: artifact.id,
      endStep: file.footer.endStep,
      totalSteps: file.footer.totalSteps,
      eventCount: file.footer.eventCount,
      traceHash: file.footer.traceHash,
      ended,
      meta: { warnings: file.footer.warnings },
    });
    this.#deps.repo.insertRunTrace({
      runId: active.runId, testId: active.id, artifactId: artifact.id,
      kind: 'recording', created: ended,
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
