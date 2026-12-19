// Driver SQLite — @vcs/store (P6.0.2, Q1 docs/STATE.md/§43).
// ĐÂY LÀ FILE DUY NHẤT import native `better-sqlite3` (13.2.0 exact-pin,
// N-API, binary đóng gói sẵn Windows x64, không install script — CHƯA
// CHẠY cài thử Windows, CI windows phải chứng minh). Phần còn lại của
// store/server chỉ dùng interface SqlDriver; đổi driver = sửa file này.

import Database from 'better-sqlite3';
import { asStoreError } from './errors.js';

export type SqlParam = string | number | null | Buffer;

export interface SqlRunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface SqlStatement {
  run(...params: SqlParam[]): SqlRunResult;
  /** Hàng đầu tiên (object cột→giá trị) hoặc undefined. Caller validate. */
  get(...params: SqlParam[]): unknown;
  all(...params: SqlParam[]): unknown[];
}

export interface SqlDriver {
  exec(sql: string): void;
  prepare(sql: string): SqlStatement;
  /** Đọc pragma (không value) hoặc đặt pragma (có value); trả giá trị mới. */
  pragma(name: string, value?: string | number): unknown;
  /** Chạy fn trong một transaction; ném lỗi → rollback toàn bộ. */
  transaction<T>(fn: () => T): T;
  close(): void;
}

/** Mở DB better-sqlite3 tại `path` (hoặc ':memory:' cho test). */
export function openSqlDriver(path: string): SqlDriver {
  let db: Database.Database;
  try {
    db = new Database(path);
  } catch (err) {
    throw asStoreError(err, `không mở được DB '${path}'`);
  }
  return {
    exec(sql) {
      db.exec(sql);
    },
    prepare(sql) {
      const stmt = db.prepare(sql);
      return {
        run: (...params) => {
          const r = stmt.run(...params);
          return { changes: r.changes, lastInsertRowid: Number(r.lastInsertRowid) };
        },
        get: (...params) => stmt.get(...params),
        all: (...params) => stmt.all(...params),
      };
    },
    pragma(name, value) {
      if (value === undefined) {
        const rows = db.pragma(name) as Array<Record<string, unknown>>;
        const first = rows[0];
        return first === undefined ? undefined : Object.values(first)[0];
      }
      const rows = db.pragma(`${name} = ${String(value)}`) as Array<Record<string, unknown>>;
      const first = rows[0];
      return first === undefined ? undefined : Object.values(first)[0];
    },
    transaction(fn) {
      return db.transaction(fn)();
    },
    close() {
      db.close();
    },
  };
}
