// Capture trace cho recording — @vcs/kernel (M6 §8.3, P6.2.5 Q2).
// Giá trị đầu (offset 0) + điểm đổi của tag I/Q số/bool qua subscribe
// TagDB. Chuỗi/M-DB không capture (ghi độ phủ, không bịa). Trần điểm:
// vượt trần thì bỏ điểm mới + đếm droppedTotal (REC-W005 ở caller),
// không cắt im lặng. Offset = journal.stepsRun lúc flush (đổi trong
// bước k mang offset k; ghi immediate khi dừng mang offset = số bước
// đã chạy) — cùng trục với journal để scrub/state/seek khớp nhau.

import type {
  RecordingTraceFile,
  RecordingTraceHeader,
  RecordingTracePoint,
  RecordingTraceTag,
  TagDef,
} from '@vcs/schemas';
import type { TagDB } from './tags.js';

export const TRACE_CAPTURE_DEFAULT_CAP = 4_000_000;

export interface TraceCaptureOptions {
  recordingId: string;
  provenance: 'recorded' | 'derived-replay';
  deterministic: boolean;
  stepMs: number;
  startSimTimeMs: number;
  capPoints?: number;
  createdAt?: string;
}

export class RecordingTraceCapture {
  readonly #tags: TagDB;
  readonly #offsetOf: () => number;
  readonly #opts: TraceCaptureOptions;
  readonly #tagDefs: RecordingTraceTag[];
  readonly #skippedString: string[];
  readonly #skippedMdb: string[];
  #points: RecordingTracePoint[] = [];
  #dropped = 0;
  #unsub: (() => void) | undefined;
  #begun = false;

  constructor(
    tags: TagDB,
    catalog: readonly TagDef[],
    offsetOf: () => number,
    opts: TraceCaptureOptions,
  ) {
    this.#tags = tags;
    this.#offsetOf = offsetOf;
    this.#opts = opts;
    this.#tagDefs = [];
    this.#skippedString = [];
    for (const name of tags.names()) {
      const handle = tags.handle(name);
      if (handle === undefined) continue;
      const meta = tags.meta(handle);
      if (meta.type === 'String') {
        this.#skippedString.push(name);
      } else {
        this.#tagDefs.push({ name, kind: meta.type === 'Bool' ? 'bool' : 'number' });
      }
    }
    this.#skippedMdb = catalog
      .filter((t) => t.area === 'M' || t.area === 'DB')
      .map((t) => t.name);
  }

  get pointCount(): number {
    return this.#points.length;
  }

  get droppedTotal(): number {
    return this.#dropped;
  }

  #push(point: RecordingTracePoint): void {
    const cap = this.#opts.capPoints ?? TRACE_CAPTURE_DEFAULT_CAP;
    if (this.#points.length >= cap) {
      this.#dropped += 1;
      return;
    }
    if (typeof point.value === 'number' && !Number.isFinite(point.value)) {
      // NaN/Infinity không qua JSON — đếm dropped, không ghi null giả.
      this.#dropped += 1;
      return;
    }
    this.#points.push(point);
  }

  /** Chụp giá trị đầu offset 0 + subscribe điểm đổi. */
  begin(): void {
    if (this.#begun) throw new Error('RecordingTraceCapture.begin: đã bắt đầu');
    this.#begun = true;
    for (const def of this.#tagDefs) {
      const handle = this.#tags.handle(def.name);
      if (handle === undefined) continue;
      const value = this.#tags.get(handle);
      if (typeof value === 'boolean' || typeof value === 'number') {
        this.#push({
          tag: def.name,
          offset: 0,
          simTimeMs: this.#opts.startSimTimeMs,
          value,
        });
      }
    }
    const captured = new Set(this.#tagDefs.map((t) => t.name));
    this.#unsub = this.#tags.subscribe('*', (changes) => {
      const offset = this.#offsetOf();
      for (const change of changes) {
        if (!captured.has(change.name)) continue;
        const value = change.newValue;
        if (typeof value !== 'boolean' && typeof value !== 'number') continue;
        this.#push({ tag: change.name, offset, simTimeMs: change.ts, value });
      }
    });
  }

  /** Dừng + dựng RecordingTraceFile (totalSteps từ footer/replay). */
  finish(
    totalSteps: number,
    extra: {
      expectedHash?: string;
      actualHash?: string;
      status?: 'matched' | 'best-effort' | 'mismatch';
    } = {},
  ): RecordingTraceFile {
    this.#unsub?.();
    this.#unsub = undefined;
    const header: RecordingTraceHeader = {
      schema: 'vcs-recording-trace',
      version: 1,
      recordingId: this.#opts.recordingId,
      provenance: this.#opts.provenance,
      deterministic: this.#opts.deterministic,
      ...(extra.expectedHash !== undefined ? { expectedHash: extra.expectedHash } : {}),
      ...(extra.actualHash !== undefined ? { actualHash: extra.actualHash } : {}),
      ...(extra.status !== undefined ? { status: extra.status } : {}),
      stepMs: this.#opts.stepMs,
      startSimTimeMs: this.#opts.startSimTimeMs,
      totalSteps,
      tags: this.#tagDefs,
      coverage: {
        capturedTags: this.#tagDefs.length,
        skippedStringTags: this.#skippedString,
        skippedMdbTags: this.#skippedMdb,
        droppedTotal: this.#dropped,
      },
      ...(this.#opts.createdAt !== undefined ? { createdAt: this.#opts.createdAt } : {}),
    };
    return {
      header,
      points: this.#points,
      footer: {
        schema: 'vcs-recording-trace-footer',
        version: 1,
        pointCount: this.#points.length,
        droppedTotal: this.#dropped,
      },
    };
  }

  dispose(): void {
    this.#unsub?.();
    this.#unsub = undefined;
  }
}
