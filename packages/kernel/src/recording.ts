// Record capture lõi — @vcs/kernel (M6 §8.3, P6.2.1 Q1–Q3).
// RecordingCapture: snapshot gốc + InputJournal + TraceHasher trong một
// phiên ghi. Không I/O: gzip/artifact/DB ở apps/server + @vcs/store,
// file ở CLI. Journal tắt ngoài phiên ghi = no-op (hash baseline giữ).

import { createHash } from 'node:crypto';
import type {
  RecordingControllerMode,
  RecordingFile,
  RecordingFooter,
  RecordingHeader,
  RecordingTraceFile,
} from '@vcs/schemas';
import type { SimulationBundle } from './builder.js';
import { TraceHasher } from './hasher.js';
import { JournalError } from './journal.js';
import { RecordingTraceCapture } from './recording-trace.js';

/**
 * Vân tay định nghĩa dự án cho header recording: cấu hình sim + controller
 * + catalog tag (thứ tự khai báo). Đổi bất kỳ thứ nào → hash đổi →
 * replay từ chối REC-E005 thay vì chạy sai im lặng.
 */
export function recordingProjectHash(bundle: SimulationBundle): string {
  const cfg = bundle.project.config;
  const canonical = JSON.stringify({
    name: cfg.name,
    seed: cfg.seed,
    stepMs: cfg.simulation.stepMs,
    plcScanMs: cfg.simulation.plcScanMs,
    controllers: cfg.controllers.map((c) => ({
      id: c.id,
      mode: c.mode,
      vendor: c.mode === 'builtin' ? c.vendor : c.adapter,
    })),
    tags: bundle.project.catalog.all().map((t) => [
      t.name, t.type, t.area, t.address, t.controller,
    ]),
  });
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/** Q3: builtin (SoftPlc) tất định; external chỉ khi khai deterministic (lockstep). */
export function recordingControllerModes(
  bundle: SimulationBundle,
): RecordingControllerMode[] {
  return bundle.controllers.map((c) => ({
    id: c.id,
    kind: c.kind,
    deterministic: c.kind === 'builtin' || c.capabilities?.deterministic === true,
  }));
}

export function recordingDeterministic(bundle: SimulationBundle): boolean {
  return recordingControllerModes(bundle).every((c) => c.deterministic);
}

export interface RecordingCaptureOptions {
  id: string;
  label?: string | undefined;
  /** Wall time metadata (apps/* cấp); lõi không tự đọc đồng hồ thật. */
  createdAt?: string | undefined;
}

export class RecordingCapture {
  readonly #bundle: SimulationBundle;
  readonly #opts: RecordingCaptureOptions;
  #header: RecordingHeader | undefined;
  #hasher: TraceHasher | undefined;
  #trace: RecordingTraceCapture | undefined;
  #lastTrace: RecordingTraceFile | undefined;

  constructor(bundle: SimulationBundle, opts: RecordingCaptureOptions) {
    this.#bundle = bundle;
    this.#opts = opts;
  }

  get active(): boolean {
    return this.#header !== undefined;
  }

  get header(): RecordingHeader | undefined {
    return this.#header;
  }

  get eventCount(): number {
    return this.#bundle.sim.journal.count;
  }

  get stepsRun(): number {
    return this.#bundle.sim.journal.stepsRun;
  }

  /**
   * Bắt đầu ghi: áp lệnh đang chờ trước (hiệu lực của chúng nằm trong
   * snapshot gốc, không cần journal), chụp snapshot, bật journal +
   * hasher. Đang ghi dở → REC-E001.
   */
  start(): RecordingHeader {
    const sim = this.#bundle.sim;
    if (this.#header !== undefined || sim.journal.enabled) {
      throw new JournalError('đang có một phiên ghi dở — dừng phiên hiện tại trước');
    }
    if (sim.pendingCount > 0) {
      sim.applyInbox();
      this.#bundle.tags.flush();
    }
    const snapshot = sim.snapshotAll();
    const modes = recordingControllerModes(this.#bundle);
    const header: RecordingHeader = {
      schema: 'vcs-recording',
      version: 1,
      id: this.#opts.id,
      ...(this.#opts.label !== undefined ? { label: this.#opts.label } : {}),
      projectName: this.#bundle.project.config.name,
      projectHash: recordingProjectHash(this.#bundle),
      seed: this.#bundle.project.config.seed,
      stepMs: sim.stepMs,
      startStep: sim.stepCount,
      startSimTimeMs: sim.simTimeMs,
      deterministic: modes.every((c) => c.deterministic),
      controllers: modes,
      snapshot,
      ...(this.#opts.createdAt !== undefined ? { createdAt: this.#opts.createdAt } : {}),
    };
    sim.journal.begin();
    this.#hasher = new TraceHasher(this.#bundle.tags);
    // P6.2.5 Q2: trace ghi kèm bản ghi mới (artifact riêng ở server/CLI).
    this.#trace = new RecordingTraceCapture(
      this.#bundle.tags,
      this.#bundle.project.catalog.all(),
      () => sim.journal.stepsRun,
      {
        recordingId: header.id,
        provenance: 'recorded',
        deterministic: header.deterministic,
        stepMs: header.stepMs,
        startSimTimeMs: header.startSimTimeMs,
        ...(header.createdAt !== undefined ? { createdAt: header.createdAt } : {}),
      },
    );
    this.#trace.begin();
    this.#header = header;
    return header;
  }

  /** Trace của phiên ghi vừa dừng (sau stop/stopWithTrace). */
  get lastTrace(): RecordingTraceFile | undefined {
    return this.#lastTrace;
  }

  /** Dừng ghi → RecordingFile đầy đủ header/sự kiện/footer. */
  stop(): RecordingFile {
    return this.stopWithTrace().file;
  }

  /** Dừng ghi → journal file + trace artifact (P6.2.5 Q2). */
  stopWithTrace(): { file: RecordingFile; trace: RecordingTraceFile } {
    const sim = this.#bundle.sim;
    if (this.#header === undefined || this.#hasher === undefined) {
      throw new JournalError('chưa bắt đầu ghi — không dừng được');
    }
    const warnings: string[] = [];
    if (sim.pendingCount > 0) {
      warnings.push(
        `REC-W004: còn ${String(sim.pendingCount)} lệnh đầu vào đang chờ chưa áp dụng khi dừng ghi — chúng không nằm trong journal`,
      );
    }
    if (!this.#header.deterministic) {
      warnings.push(
        'REC-W001: có controller ngoài không tất định — replay chỉ best-effort, hash không khẳng định trùng',
      );
    }
    const { events, totalSteps } = sim.journal.end();
    const footer: RecordingFooter = {
      schema: 'vcs-recording-footer',
      version: 1,
      endStep: sim.stepCount,
      endSimTimeMs: sim.simTimeMs,
      totalSteps,
      eventCount: events.length,
      traceHash: this.#hasher.hash(),
      warnings,
    };
    const file: RecordingFile = { header: this.#header, events, footer };
    if (this.#trace !== undefined && this.#trace.droppedTotal > 0) {
      footer.warnings.push(
        `REC-W005: trace bị cắt ${String(this.#trace.droppedTotal)} điểm do trần capture`,
      );
    }
    const trace = this.#trace?.finish(totalSteps) as RecordingTraceFile;
    this.#lastTrace = trace;
    this.#trace = undefined;
    this.#hasher.dispose();
    this.#hasher = undefined;
    this.#header = undefined;
    return { file, trace };
  }
}
