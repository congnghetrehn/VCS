// RingLog — @vcs/comms (M4 §5.4, P4.6).
// Vòng đệm 1 000 mục `{ tWallMs, gateway, level, kind, summary, detail? }`.
// Mặc định chỉ ghi session/write/error/info; verbose (từng request/khung)
// bật/tắt theo gateway từ UI — giới hạn tốc độ ghi verbose tối đa 200
// mục/giây (vượt thì bỏ, đếm `dropped`). Không ghi mật khẩu/giá trị nhạy
// cảm (caller chỉ truyền summary đã khử nhạy cảm).

import type { CommsLogEntry } from '@vcs/schemas';

export type RingLogLevel = CommsLogEntry['level'];
export type RingLogKind = CommsLogEntry['kind'];

export interface RingLogEntryInput {
  gateway: string;
  level: RingLogLevel;
  kind: RingLogKind;
  summary: string;
  detail?: string;
}

export interface RingLogQuery {
  since?: number;
  gateway?: string;
  level?: RingLogLevel;
  kind?: RingLogKind;
}

/** Tốc độ ghi verbose tối đa (mục/giây, §5.4). */
export const RING_LOG_MAX_VERBOSE_PER_SECOND = 200;

/** Sức chứa vòng đệm (§5.4). */
export const RING_LOG_CAPACITY = 1000;

export class RingLog {
  readonly #entries: CommsLogEntry[] = [];
  readonly #verbose = new Set<string>();
  readonly #now: () => number;
  #onEntry: ((entries: CommsLogEntry[]) => void) | undefined;
  #rateWindowStartMs = 0;
  #rateCount = 0;
  #dropped = 0;

  constructor(opts?: { now?: () => number }) {
    this.#now = opts?.now ?? Date.now;
  }

  /** Số mục đang giữ. */
  get size(): number {
    return this.#entries.length;
  }

  /** Số mục verbose đã bỏ do vượt 200/s. */
  get dropped(): number {
    return this.#dropped;
  }

  /** Đăng ký listener nhận các mục mới (WS `comms.log` phát đi). */
  onEntry(cb: (entries: CommsLogEntry[]) => void): void {
    this.#onEntry = cb;
  }

  isVerbose(gateway: string): boolean {
    return this.#verbose.has(gateway);
  }

  setVerbose(gateway: string, on: boolean): void {
    if (on) this.#verbose.add(gateway);
    else this.#verbose.delete(gateway);
  }

  /** Ghi một mục. `request` chỉ ghi khi verbose đang bật cho gateway đó. */
  push(input: RingLogEntryInput): CommsLogEntry | undefined {
    if (input.kind === 'request' && !this.#verbose.has(input.gateway)) {
      // Bỏ vì verbose tắt cũng đếm vào dropped (UI thấy số mục đã bỏ).
      this.#dropped += 1;
      return undefined;
    }
    if (input.kind === 'request') {
      const now = this.#now();
      const windowStart = Math.floor(now / 1000) * 1000;
      if (windowStart !== this.#rateWindowStartMs) {
        this.#rateWindowStartMs = windowStart;
        this.#rateCount = 0;
      }
      if (this.#rateCount >= RING_LOG_MAX_VERBOSE_PER_SECOND) {
        this.#dropped += 1;
        return undefined;
      }
      this.#rateCount += 1;
    }
    const entry: CommsLogEntry = { tWallMs: this.#now(), ...input };
    this.#entries.push(entry);
    if (this.#entries.length > RING_LOG_CAPACITY) this.#entries.shift();
    // Listener lỗi (vd WS broadcast) không được làm hỏng RingLog.
    try {
      this.#onEntry?.([entry]);
    } catch {
      // Bỏ qua lỗi listener — mục đã ghi xong, log phải tiếp tục chạy.
    }
    return entry;
  }

  /** Đọc mục (mới nhất cuối); lọc theo since/gateway/level/kind. */
  entries(query: RingLogQuery = {}): CommsLogEntry[] {
    return this.#entries.filter((e) => {
      if (query.since !== undefined && e.tWallMs <= query.since) return false;
      if (query.gateway !== undefined && e.gateway !== query.gateway) return false;
      if (query.level !== undefined && e.level !== query.level) return false;
      if (query.kind !== undefined && e.kind !== query.kind) return false;
      return true;
    });
  }

  clear(): void {
    this.#entries.length = 0;
    this.#dropped = 0;
    this.#rateCount = 0;
    this.#rateWindowStartMs = 0;
  }
}
