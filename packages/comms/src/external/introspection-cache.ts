// IntrospectionCache — cache đọc/ghi M/DB cho adapter ngoài (@vcs/comms,
// M5 §6.5, AMENDMENTS C6).
// Thuần (không I/O, không chạm TagDB/transport): adapter (vd PlcsimAdapter
// ở P5.2) giữ một cache này cho introspection:
// - `read(ref)` trả giá trị cache kèm tuổi (ms từ lần cập nhật gần nhất);
//   đọc lần đầu một ref → tự thêm vào watch set (tối đa `watchMax`).
// - Vòng nền của adapter (hoặc cùng `step.run` ở lockstep) đọc watch set
//   theo lô bằng `tags.read` rồi gọi `update()` để làm mới cache.
// - `write(ref, v)` xếp hàng (last-write-wins theo ref); adapter lấy qua
//   `takeQueuedWrites()` và gửi ở lần trao đổi kế tiếp.
// Watch set vượt `watchMax` → loại ref cũ nhất (FIFO, tất định).
// Đồng hồ wall tiêm được (mặc định `Date.now` — comms được dùng thời gian
// thật theo AMENDMENTS B10).

import type { TagValue } from '@vcs/schemas';

/** Hẹp union `update()` về mảng entry (Array.isArray hẹp về any[] nên
 * không dùng trực tiếp — gây no-unsafe-assignment). */
function isEntryArray(
  values: ReadonlyMap<string, TagValue> | readonly { ref: string; value: TagValue }[],
): values is readonly { ref: string; value: TagValue }[] {
  return Array.isArray(values);
}

export interface CachedRefValue {
  value: TagValue;
  /** ms từ lần `update()` gần nhất của ref này. */
  ageMs: number;
}

export interface IntrospectionCacheOptions {
  /** Số ref tối đa trong watch set (mặc định 2000, M5 §6.1 `watchMax`). */
  watchMax?: number;
  /** Đồng hồ wall, ms (mặc định `Date.now`; test tiêm đồng hồ tay). */
  now?: () => number;
}

interface CacheEntry {
  value: TagValue;
  updatedMs: number;
}

export class IntrospectionCache {
  readonly #watchMax: number;
  readonly #now: () => number;
  /** ref → thứ tự watch (FIFO): số càng nhỏ càng cũ. */
  readonly #watchOrder = new Map<string, number>();
  #watchSeq = 0;
  readonly #values = new Map<string, CacheEntry>();
  /** Ghi đang xếp hàng: ref → giá trị (last-write-wins). */
  readonly #queued = new Map<string, TagValue>();

  constructor(opts: IntrospectionCacheOptions = {}) {
    if (opts.watchMax !== undefined && (!Number.isInteger(opts.watchMax) || opts.watchMax < 1)) {
      throw new RangeError(
        `IntrospectionCache: watchMax phải là số nguyên ≥ 1, nhận ${String(opts.watchMax)}`,
      );
    }
    this.#watchMax = opts.watchMax ?? 2000;
    this.#now = opts.now ?? Date.now;
  }

  get watchMax(): number {
    return this.#watchMax;
  }

  /** Thêm ref vào watch set (idempotent); vượt max → loại ref cũ nhất. */
  watch(refs: readonly string[]): void {
    for (const ref of refs) {
      if (this.#watchOrder.has(ref)) continue;
      this.#watchOrder.set(ref, this.#watchSeq);
      this.#watchSeq += 1;
      while (this.#watchOrder.size > this.#watchMax) {
        let oldest: string | undefined;
        let oldestSeq = Number.POSITIVE_INFINITY;
        for (const [r, seq] of this.#watchOrder) {
          if (seq < oldestSeq) {
            oldestSeq = seq;
            oldest = r;
          }
        }
        if (oldest === undefined) break;
        this.#watchOrder.delete(oldest);
      }
    }
  }

  /** Bỏ ref khỏi watch set (không xóa giá trị cache đã có). */
  unwatch(refs: readonly string[]): void {
    for (const ref of refs) this.#watchOrder.delete(ref);
  }

  /** Ref đang watch, theo thứ tự đăng ký (cũ → mới). */
  watchedRefs(): readonly string[] {
    return [...this.#watchOrder.entries()]
      .sort((a, b) => a[1] - b[1])
      .map(([ref]) => ref);
  }

  /**
   * Đọc cache: ref chưa từng `update()` → `undefined` (và ref được thêm
   * vào watch set để vòng nền đọc — M5 §6.5).
   */
  read(ref: string): CachedRefValue | undefined {
    const entry = this.#values.get(ref);
    if (entry === undefined) {
      this.watch([ref]);
      return undefined;
    }
    return { value: entry.value, ageMs: this.#now() - entry.updatedMs };
  }

  /** Làm mới cache bằng giá trị vừa đọc theo lô (đánh dấu thời điểm now()). */
  update(values: ReadonlyMap<string, TagValue> | readonly { ref: string; value: TagValue }[]): void {
    const now = this.#now();
    // Array.isArray hẹp về any[] (gây no-unsafe-assignment) nên dùng
    // predicate riêng để hẹp đúng kiểu mảng entry.
    const entries: { ref: string; value: TagValue }[] = isEntryArray(values)
      ? [...values]
      : [...values.entries()].map(([ref, value]) => ({ ref, value }));
    for (const { ref, value } of entries) {
      this.#values.set(ref, { value, updatedMs: now });
    }
  }

  /** Xếp hàng ghi (last-write-wins theo ref) — gửi ở lần trao đổi kế tiếp. */
  queueWrite(ref: string, value: TagValue): void {
    this.#queued.set(ref, value);
  }

  /** Lấy + xóa toàn bộ ghi đang xếp hàng (theo thứ tự xếp hàng lần đầu). */
  takeQueuedWrites(): { ref: string; value: TagValue }[] {
    const out = [...this.#queued.entries()].map(([ref, value]) => ({ ref, value }));
    this.#queued.clear();
    return out;
  }

  /** Số ghi đang xếp hàng (cho diagnostic/thống kê). */
  get queuedCount(): number {
    return this.#queued.size;
  }

  /** Xóa cache + watch set + hàng ghi (vd khi `tags.update` sau download). */
  clear(): void {
    this.#values.clear();
    this.#watchOrder.clear();
    this.#queued.clear();
  }
}
