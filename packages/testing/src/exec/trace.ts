// TraceStore — @vcs/testing (M3 §3.4, §13, P3.3).
// Trace delta-encoded: chỉ ghi khi giá trị đổi (tag) hoặc tới kỳ lấy mẫu
// (observable). Giới hạn cứng 2 triệu sự kiện đổi giá trị/test (M3 §13):
// vượt → cảnh báo TS-W030 và cắt bớt phần giữa (giữ đầu + cuối), tất định.
//
// TraceStore thuần (không biết sim): caller (executor) gọi `recordStep`
// ở afterStep(T) với hàm đọc giá trị hiện tại.

import { diag, TS_CATALOG, type Diagnostic, type TagValue } from '@vcs/schemas';

/** Một sự kiện đổi giá trị trong trace (thời gian tương đối của test). */
export interface TraceEvent {
  /** Thời gian tương đối t = T − T0 (ms). */
  t: number;
  /** Tên tag hoặc `@EQ.obs`. */
  ref: string;
  value: TagValue;
}

/** Dữ liệu trace của một test (đi vào TestResult.trace). */
export interface TraceData {
  events: TraceEvent[];
  /** true khi đã cắt phần giữa do vượt giới hạn. */
  truncated: boolean;
  /** Số sự kiện đã cắt (0 khi không cắt). */
  dropped: number;
  /** Giới hạn sự kiện đã dùng. */
  limit: number;
}

export interface TraceStoreOptions {
  /** Tag ghi theo delta (đổi mới ghi). */
  tags?: readonly string[] | undefined;
  /** Observable lấy mẫu định kỳ (`@EQ.obs`). */
  observables?: readonly string[] | undefined;
  /** Chu kỳ lấy mẫu observable (ms, mặc định 100). */
  sampleMs?: number | undefined;
  /** Giới hạn sự kiện (mặc định 2 000 000, M3 §13). */
  maxEvents?: number | undefined;
}

/** Giới hạn cứng M3 §13: 2 triệu sự kiện đổi giá trị/test. */
export const TRACE_MAX_EVENTS = 2_000_000;

export class TraceStore {
  readonly #tags: readonly string[];
  readonly #observables: readonly string[];
  readonly #sampleMs: number;
  readonly #maxEvents: number;
  #events: TraceEvent[] = [];
  #lastValues = new Map<string, TagValue>();
  #lastSampleT: number | undefined;
  #truncated = false;
  #dropped = 0;
  #warnings: Diagnostic[] = [];

  constructor(opts: TraceStoreOptions = {}) {
    this.#tags = opts.tags ?? [];
    this.#observables = opts.observables ?? [];
    this.#sampleMs = opts.sampleMs ?? 100;
    this.#maxEvents = opts.maxEvents ?? TRACE_MAX_EVENTS;
    if (!Number.isInteger(this.#sampleMs) || this.#sampleMs <= 0) {
      throw new RangeError(`TraceStore: sampleMs phải là số nguyên dương, nhận ${String(this.#sampleMs)}`);
    }
    if (!Number.isInteger(this.#maxEvents) || this.#maxEvents <= 0) {
      throw new RangeError(`TraceStore: maxEvents phải là số nguyên dương, nhận ${String(this.#maxEvents)}`);
    }
  }

  /** Ghi bước T (t tương đối): tag đổi mới ghi; observable lấy mẫu theo kỳ. */
  recordStep(t: number, readTag: (name: string) => TagValue, readObs: (ref: string) => TagValue | undefined): void {
    for (const name of this.#tags) {
      const v = readTag(name);
      const prev = this.#lastValues.get(name);
      if (prev === undefined || prev !== v) {
        this.#lastValues.set(name, v);
        this.#push({ t, ref: name, value: v });
      }
    }
    if (this.#observables.length > 0) {
      if (this.#lastSampleT === undefined || t - this.#lastSampleT >= this.#sampleMs) {
        this.#lastSampleT = t;
        for (const ref of this.#observables) {
          const v = readObs(ref);
          if (v !== undefined) this.#push({ t, ref, value: v });
        }
      }
    }
  }

  /** Cảnh báo đã phát ra trong test này (TS-W030 khi cắt). */
  warnings(): Diagnostic[] {
    return [...this.#warnings];
  }

  data(): TraceData {
    return {
      events: [...this.#events],
      truncated: this.#truncated,
      dropped: this.#dropped,
      limit: this.#maxEvents,
    };
  }

  #push(e: TraceEvent): void {
    if (this.#events.length >= this.#maxEvents) this.#cutMiddle();
    this.#events.push(e);
  }

  /**
   * Cắt phần giữa: giữ 1/4 đầu + 1/4 cuối (tất định), ghi cảnh báo
   * TS-W030 một lần. Sự kiện đang đẩy sẽ vào sau phần cuối đã giữ.
   */
  #cutMiddle(): void {
    const keep = Math.max(1, Math.floor(this.#maxEvents / 4));
    const head = this.#events.slice(0, keep);
    const tail = this.#events.slice(this.#events.length - keep);
    this.#dropped += this.#events.length - head.length - tail.length;
    this.#events = [...head, ...tail];
    if (!this.#truncated) {
      this.#truncated = true;
      this.#warnings.push(
        diag(
          'TS-W030',
          'warning',
          `trace vượt giới hạn ${String(this.#maxEvents)} sự kiện — đã cắt phần giữa, giữ đầu + cuối`,
          undefined,
          TS_CATALOG.get('TS-W030')?.hint,
        ),
      );
    }
  }
}
