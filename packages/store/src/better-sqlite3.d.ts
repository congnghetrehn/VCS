// Khai báo kiểu tối thiểu cho better-sqlite3 13.2.0 (package không kèm
// .d.ts; không thêm @types ngoài để giữ exact-pin một native dep — Q1).
// Chỉ khai phần driver.ts dùng; boundary I/O, validate ở tầng repo.
declare module 'better-sqlite3' {
  namespace Database {
    interface RunResult {
      changes: number;
      lastInsertRowid: number | bigint;
    }
    interface Statement {
      run(...params: unknown[]): RunResult;
      get(...params: unknown[]): unknown;
      all(...params: unknown[]): unknown[];
    }
    interface Database {
      exec(sql: string): void;
      prepare(sql: string): Statement;
      pragma(source: string): unknown;
      transaction<T>(fn: () => T): () => T;
      close(): void;
    }
  }
  const Database: new (path: string) => Database.Database;
  export default Database;
}
