// Phiên import C&E trong bộ nhớ server — @vcs/server (P3.8, B74).
// Mirror ImportSessionStore (OQ-382): hết hạn sau 30 phút không hoạt
// động; tối đa 5 session / 50 MB tổng (vượt → 429); mất khi restart
// server → UI báo 410 + tải lại file. Store thuần (không phụ thuộc
// fastify) để test được bằng đồng hồ giả.

import { randomUUID } from 'node:crypto';
import type { Diagnostic } from '@vcs/schemas';
import type { CeMatrix } from '@vcs/testing';

/** Một phiên import C&E (file + ma trận đã parse). */
export interface CeSession {
  id: string;
  filename: string;
  kind: 'xlsx' | 'csv';
  /** Nội dung file gốc (giữ để commit lại / đọc lại). */
  bytes: Uint8Array;
  matrix: CeMatrix;
  diagnostics: Diagnostic[];
  /** YAML chuẩn hóa (serializeCeMatrix) — ghi đĩa ở commit. */
  normalizedYaml: string;
  createdAtMs: number;
  lastAccessMs: number;
}

export type CeSessionCreateError = 'TOO_MANY_SESSIONS' | 'TOTAL_TOO_LARGE';

/** Kho session C&E trong bộ nhớ (B74). */
export class CeSessionStore {
  /** Hết hạn sau 30 phút không hoạt động. */
  static readonly SESSION_TTL_MS = 30 * 60 * 1000;
  /** Tối đa 5 session cùng lúc. */
  static readonly MAX_SESSIONS = 5;
  /** Tổng dung lượng file mọi session ≤ 50 MB. */
  static readonly MAX_TOTAL_BYTES = 50 * 1024 * 1024;

  readonly #sessions = new Map<string, CeSession>();
  #totalBytes = 0;
  readonly #now: () => number;

  constructor(now: () => number = Date.now) {
    this.#now = now;
  }

  /** Số session đang giữ (chưa tính hết hạn lười). */
  get size(): number {
    return this.#sessions.size;
  }

  /** Tổng byte file đang giữ. */
  get totalBytes(): number {
    return this.#totalBytes;
  }

  /** Tạo session mới; vượt giới hạn → lỗi (không tự đuổi session cũ). */
  create(
    filename: string,
    kind: 'xlsx' | 'csv',
    bytes: Uint8Array,
    matrix: CeMatrix,
    diagnostics: Diagnostic[],
    normalizedYaml: string,
  ): { ok: true; session: CeSession } | { ok: false; error: CeSessionCreateError } {
    this.#sweepExpired();
    if (this.#sessions.size >= CeSessionStore.MAX_SESSIONS) {
      return { ok: false, error: 'TOO_MANY_SESSIONS' };
    }
    if (this.#totalBytes + bytes.length > CeSessionStore.MAX_TOTAL_BYTES) {
      return { ok: false, error: 'TOTAL_TOO_LARGE' };
    }
    const now = this.#now();
    const session: CeSession = {
      id: randomUUID(),
      filename,
      kind,
      bytes,
      matrix,
      diagnostics,
      normalizedYaml,
      createdAtMs: now,
      lastAccessMs: now,
    };
    this.#sessions.set(session.id, session);
    this.#totalBytes += bytes.length;
    return { ok: true, session };
  }

  /** Lấy session + chạm lastAccess; hết hạn/không có → undefined. */
  get(id: string): CeSession | undefined {
    const session = this.#sessions.get(id);
    if (session === undefined) return undefined;
    if (this.#now() - session.lastAccessMs > CeSessionStore.SESSION_TTL_MS) {
      this.delete(id);
      return undefined;
    }
    session.lastAccessMs = this.#now();
    return session;
  }

  /** Hủy session; trả false khi không tồn tại. */
  delete(id: string): boolean {
    const session = this.#sessions.get(id);
    if (session === undefined) return false;
    this.#sessions.delete(id);
    this.#totalBytes -= session.bytes.length;
    return true;
  }

  /** Xóa session đã hết hạn (chạy lười ở create). */
  #sweepExpired(): void {
    const now = this.#now();
    for (const [id, s] of this.#sessions) {
      if (now - s.lastAccessMs > CeSessionStore.SESSION_TTL_MS) this.delete(id);
    }
  }
}
