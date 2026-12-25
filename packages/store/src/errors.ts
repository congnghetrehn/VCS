// Lỗi store mang Diagnostic — @vcs/store (P6.0.2).
// Mọi lỗi người dùng là Diagnostic {code,severity,message,hint} đăng ký
// trong STO_CATALOG; StoreError bọc diagnostic để caller (server) trả
// đúng mã mà không parse chuỗi.

import { STO_CATALOG, diag, type Diagnostic } from '@vcs/schemas';

export class StoreError extends Error {
  readonly diagnostic: Diagnostic;

  constructor(code: string, message: string, hint?: string) {
    super(`${code}: ${message}`);
    this.name = 'StoreError';
    this.diagnostic = diag(
      code,
      STO_CATALOG.get(code)?.severity ?? 'error',
      message,
      undefined,
      hint ?? STO_CATALOG.get(code)?.hint,
    );
  }
}

/**
 * Map lỗi SQLite thô sang StoreError: trigger append-only phát
 * `STO-E002: ...` trong message RAISE(ABORT) — giữ nguyên đối tượng;
 * lỗi khóa/IO còn lại là STO-E004. Lỗi đã là StoreError thì giữ nguyên.
 */
export function asStoreError(err: unknown, context: string): StoreError {
  if (err instanceof StoreError) return err;
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('STO-E002')) {
    return new StoreError('STO-E002', `${context}: ${message.replace(/^.*STO-E002:?\s*/, '')}`);
  }
  return new StoreError('STO-E004', `${context}: ${message}`);
}
