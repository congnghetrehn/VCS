// TraceStore + HistoryStore — @vcs/kernel (M6 §8.4, P6.2.1 Q1).
// Vòng đệm điểm thay đổi theo tag (Bool → 0/1, chuỗi không vào trace số),
// trần RAM mặc định 200 MB: vượt trần cắt điểm cũ nhất + cảnh báo
// REC-W002 qua callback (không cắt im lặng). HistoryStore downsample
// LTTB/min-max khi truy vấn vượt maxPoints.
// Lưu trữ Float64Array theo tag (không cấp phát object/điểm): sim chạy
// timeScale max sinh hàng trăm nghìn thay đổi/s, object/điểm gây áp lực
// GC làm chậm server (e2e shell median CI P6.2.1); 16 byte/điểm là thật.

import type { TagValue } from '@vcs/schemas';

export interface TracePoint {
  /** Sim time ms. */
  t: number;
  v: number;
}

export const TRACE_DEFAULT_CAP_BYTES = 200 * 1024 * 1024;
/** Ước lượng byte/điểm (t+v float64) cho trần RAM. */
export const TRACE_POINT_BYTES = 16;

export interface TraceStoreOptions {
  capBytes?: number;
  /** Gọi mỗi lần cắt trần: số điểm đã bỏ + byte còn lại. */
  onTrim?: (dropped: number, bytes: number) => void;
}

interface TagSeries {
  /** Cột thời gian/giá trị; điểm sống ở [head, length). */
  t: Float64Array;
  v: Float64Array;
  head: number;
  length: number;
}

const SERIES_INITIAL_CAPACITY = 1024;

export class TraceStore {
  readonly #capBytes: number;
  readonly #onTrim: ((dropped: number, bytes: number) => void) | undefined;
  readonly #series = new Map<string, TagSeries>();
  #pointCount = 0;
  #droppedTotal = 0;
  #lastT = -1;

  constructor(opts: TraceStoreOptions = {}) {
    this.#capBytes = opts.capBytes ?? TRACE_DEFAULT_CAP_BYTES;
    this.#onTrim = opts.onTrim;
  }

  get pointCount(): number {
    return this.#pointCount;
  }

  get droppedTotal(): number {
    return this.#droppedTotal;
  }

  get bytesEstimate(): number {
    return this.#pointCount * TRACE_POINT_BYTES;
  }

  get capBytes(): number {
    return this.#capBytes;
  }

  /**
   * Ghi một thay đổi. Giá trị chuỗi bỏ qua (trace số). Thời gian lùi
   * (reset/restore về mốc cũ) → xóa toàn bộ trace: trục thời gian mới,
   * trộn hai trục sẽ cho history sai im lặng.
   */
  record(tag: string, t: number, value: TagValue): void {
    if (typeof value === 'string') return;
    if (t < this.#lastT) this.clear();
    this.#lastT = Math.max(this.#lastT, t);
    let series = this.#series.get(tag);
    if (series === undefined) {
      series = {
        t: new Float64Array(SERIES_INITIAL_CAPACITY),
        v: new Float64Array(SERIES_INITIAL_CAPACITY),
        head: 0,
        length: 0,
      };
      this.#series.set(tag, series);
    }
    const v = typeof value === 'boolean' ? (value ? 1 : 0) : value;
    if (series.length > series.head) {
      const last = series.length - 1;
      if (series.t[last] === t && series.v[last] === v) return;
    }
    if (series.length === series.t.length) {
      // Hết chỗ: nén phần đã cắt trước, chỉ nhân đôi khi vẫn đầy.
      if (series.head > 0) {
        series.t.copyWithin(0, series.head, series.length);
        series.v.copyWithin(0, series.head, series.length);
        series.length -= series.head;
        series.head = 0;
      } else {
        const t2 = new Float64Array(series.t.length * 2);
        const v2 = new Float64Array(series.v.length * 2);
        t2.set(series.t);
        v2.set(series.v);
        series.t = t2;
        series.v = v2;
      }
    }
    series.t[series.length] = t;
    series.v[series.length] = v;
    series.length += 1;
    this.#pointCount += 1;
    if (this.bytesEstimate > this.#capBytes) this.#trim();
  }

  clear(): void {
    this.#series.clear();
    this.#pointCount = 0;
    this.#lastT = -1;
  }

  /** Điểm của tag trong [from,to] (mặc định toàn bộ), thứ tự thời gian. */
  points(tag: string, from = 0, to = Number.POSITIVE_INFINITY): TracePoint[] {
    const series = this.#series.get(tag);
    if (series === undefined) return [];
    const out: TracePoint[] = [];
    for (let i = series.head; i < series.length; i += 1) {
      const t = series.t[i] as number;
      if (t >= from && t <= to) out.push({ t, v: series.v[i] as number });
    }
    return out;
  }

  tags(): string[] {
    return [...this.#series.keys()];
  }

  #trim(): void {
    // Cắt xuống dưới trần một khoảng trễ (10% trần khi trần đủ lớn) để
    // không cắt + cảnh báo ở mọi điểm ghi khi sim chạy max liên tục;
    // trần nhỏ giữ ngữ nghĩa cắt đúng phần vượt.
    const capPoints = Math.floor(this.#capBytes / TRACE_POINT_BYTES);
    const margin = capPoints >= 1000 ? Math.floor(capPoints / 10) : 0;
    const targetPoints = Math.max(0, capPoints - margin);
    let dropped = 0;
    while (this.#pointCount > targetPoints) {
      // Tag có điểm đầu cũ nhất bị cắt trước (FIFO toàn cục xấp xỉ theo tag).
      let victim: TagSeries | undefined;
      let victimT = Number.POSITIVE_INFINITY;
      for (const series of this.#series.values()) {
        if (series.head < series.length) {
          const first = series.t[series.head] as number;
          if (first < victimT) {
            victimT = first;
            victim = series;
          }
        }
      }
      if (victim === undefined) break;
      const available = victim.length - victim.head;
      const drop = Math.min(available, Math.max(1, this.#pointCount - targetPoints));
      victim.head += drop;
      this.#pointCount -= drop;
      dropped += drop;
      // Nén mảng khi phần đã cắt chiếm đa số để RAM thật sự giảm.
      if (victim.head > 1024 && victim.head * 2 > victim.length) {
        victim.t.copyWithin(0, victim.head, victim.length);
        victim.v.copyWithin(0, victim.head, victim.length);
        victim.length -= victim.head;
        victim.head = 0;
      }
    }
    if (dropped > 0) {
      this.#droppedTotal += dropped;
      this.#onTrim?.(dropped, this.bytesEstimate);
    }
  }
}

export type HistoryMethod = 'lttb' | 'minmax';

export interface HistoryResult {
  tag: string;
  method: HistoryMethod;
  points: TracePoint[];
  /** Tổng điểm trong khoảng trước downsample. */
  totalInRange: number;
  downsampled: boolean;
  /** Điểm đã bị cắt trần RAM từ đầu phiên (REC-W002). */
  droppedTotal: number;
}

/** Largest-Triangle-Three-Buckets: giữ hình dạng đường cong. */
export function downsampleLttb(points: readonly TracePoint[], maxPoints: number): TracePoint[] {
  if (points.length <= maxPoints) return [...points];
  if (maxPoints < 3) return [points[0] as TracePoint, points[points.length - 1] as TracePoint];
  const out: TracePoint[] = [points[0] as TracePoint];
  const bucketSize = (points.length - 2) / (maxPoints - 2);
  let anchor = points[0] as TracePoint;
  for (let i = 0; i < maxPoints - 2; i += 1) {
    const bucketStart = Math.floor(i * bucketSize) + 1;
    const bucketEnd = Math.floor((i + 1) * bucketSize) + 1;
    const nextStart = bucketEnd;
    const nextEnd = Math.min(Math.floor((i + 2) * bucketSize) + 1, points.length);
    let avgT = 0;
    let avgV = 0;
    const nextCount = Math.max(1, nextEnd - nextStart);
    for (let j = nextStart; j < nextEnd; j += 1) {
      const p = points[j] as TracePoint;
      avgT += p.t;
      avgV += p.v;
    }
    avgT /= nextCount;
    avgV /= nextCount;
    let best = points[bucketStart] as TracePoint;
    let bestArea = -1;
    for (let j = bucketStart; j < bucketEnd; j += 1) {
      const p = points[j] as TracePoint;
      const area = Math.abs(
        (anchor.t - avgT) * (p.v - anchor.v) - (anchor.t - p.t) * (avgV - anchor.v),
      );
      if (area > bestArea) {
        bestArea = area;
        best = p;
      }
    }
    out.push(best);
    anchor = best;
  }
  out.push(points[points.length - 1] as TracePoint);
  return out;
}

/** Min-max theo bucket: giữ cực trị (đỉnh xung không bị nuốt). */
export function downsampleMinMax(points: readonly TracePoint[], maxPoints: number): TracePoint[] {
  if (points.length <= maxPoints) return [...points];
  const buckets = Math.max(1, Math.floor(maxPoints / 2));
  const bucketSize = points.length / buckets;
  const out: TracePoint[] = [];
  for (let i = 0; i < buckets; i += 1) {
    const start = Math.floor(i * bucketSize);
    const end = Math.min(points.length, Math.floor((i + 1) * bucketSize));
    let min = points[start] as TracePoint;
    let max = min;
    for (let j = start; j < end; j += 1) {
      const p = points[j] as TracePoint;
      if (p.v < min.v) min = p;
      if (p.v > max.v) max = p;
    }
    if (min === max) out.push(min);
    else if (min.t < max.t) out.push(min, max);
    else out.push(max, min);
  }
  return out;
}

export class HistoryStore {
  readonly #trace: TraceStore;

  constructor(trace: TraceStore) {
    this.#trace = trace;
  }

  query(
    tag: string,
    opts: { from?: number | undefined; to?: number | undefined; maxPoints?: number | undefined; method?: HistoryMethod | undefined } = {},
  ): HistoryResult {
    const method = opts.method ?? 'lttb';
    const maxPoints = opts.maxPoints ?? 500;
    const all = this.#trace.points(tag, opts.from ?? 0, opts.to ?? Number.POSITIVE_INFINITY);
    const points = method === 'lttb'
      ? downsampleLttb(all, maxPoints)
      : downsampleMinMax(all, maxPoints);
    return {
      tag,
      method,
      points,
      totalInRange: all.length,
      downsampled: points.length < all.length,
      droppedTotal: this.#trace.droppedTotal,
    };
  }
}
