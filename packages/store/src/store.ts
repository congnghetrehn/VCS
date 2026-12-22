// RunStore: mở DB dự án + migration — @vcs/store (P6.0.2).
// Định nghĩa ở file/git; kết quả/bằng chứng ở `<project>/.vcs/vcs.db`
// (gitignore) + artifacts. Migration forward-only, mỗi migration một
// transaction, backup `.vcs/backup/` trước khi nâng DB có sẵn.

import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { diag, type Diagnostic } from '@vcs/schemas';
import { openSqlDriver, type SqlDriver } from './driver.js';
import { StoreError, asStoreError } from './errors.js';
import { LATEST_SCHEMA_VERSION, MIGRATIONS, migrationChecksum } from './migrations.js';

export interface OpenStoreOptions {
  /** Ghi đè đường dẫn DB (mặc định `<projectDir>/.vcs/vcs.db`; ':memory:' cho test). */
  dbPath?: string;
  /** Đồng hồ wall cho metadata (applied_at/backup stamp); test tiêm giả. */
  now?: () => Date;
}

export interface RunStore {
  readonly driver: SqlDriver;
  readonly projectDir: string;
  readonly dbPath: string;
  readonly schemaVersion: number;
  /** Cảnh báo lúc mở (vd STO-W001 ổ mạng) — caller log/hiện, không im lặng. */
  readonly warnings: Diagnostic[];
  close(): void;
}

/**
 * Đường dẫn có vẻ ổ mạng: UNC (`\\server\share`, `//server/share`) hoặc
 * ổ đĩa Windows khác C: (rig dự án ở Z: là share mạng — docs/STATE.md/§41;
 * ổ local khác C: sẽ cảnh báo thừa, chấp nhận được vì chỉ là warning).
 */
export function isNetworkPath(path: string): boolean {
  if (path.startsWith('\\\\') || path.startsWith('//')) return true;
  const m = /^([A-Za-z]):[\\/]/.exec(path);
  return m !== null && (m[1] as string).toUpperCase() !== 'C';
}

function tableExists(driver: SqlDriver, name: string): boolean {
  const row = driver
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?")
    .get(name);
  return row !== undefined;
}

interface AppliedMigration {
  version: number;
  checksum: string;
}

function readApplied(driver: SqlDriver): AppliedMigration[] {
  if (!tableExists(driver, 'schema_migrations')) return [];
  const rows = driver
    .prepare('SELECT version, checksum FROM schema_migrations ORDER BY version')
    .all() as Array<{ version: number; checksum: string }>;
  return rows.map((r) => ({ version: r.version, checksum: r.checksum }));
}

export function openStore(projectDir: string, opts?: OpenStoreOptions): RunStore {
  const now = opts?.now ?? (() => new Date());
  const dbPath = opts?.dbPath ?? join(projectDir, '.vcs', 'vcs.db');
  const warnings: Diagnostic[] = [];
  if (isNetworkPath(projectDir)) {
    warnings.push(
      diag(
        'STO-W001',
        'warning',
        `dự án '${projectDir}' có vẻ nằm trên ổ mạng — SQLite/WAL có thể không an toàn`,
        undefined,
        'Chuyển dự án về ổ đĩa local của máy chạy server (vd C:\\PLC\\VCS).',
      ),
    );
  }
  const inMemory = dbPath === ':memory:';
  let existed = false;
  if (!inMemory) {
    try {
      mkdirSync(dirname(dbPath), { recursive: true });
      existed = existsSync(dbPath) && statSync(dbPath).size > 0;
    } catch (err) {
      throw asStoreError(err, `không tạo được thư mục store '${dirname(dbPath)}'`);
    }
  }
  const driver = openSqlDriver(dbPath);
  try {
    // Pragma bắt buộc (brief P6.0.2): WAL + FULL + busy 5s + FK.
    const journal = driver.pragma('journal_mode', 'WAL');
    driver.pragma('synchronous', 'FULL');
    driver.pragma('busy_timeout', 5000);
    driver.pragma('foreign_keys', 'ON');
    if (!inMemory && String(journal).toLowerCase() !== 'wal') {
      throw new StoreError(
        'STO-E004',
        `không bật được journal_mode=WAL cho '${dbPath}' (nhận '${String(journal)}')`,
      );
    }
    const userVersion = Number(driver.pragma('user_version') ?? 0);
    if (userVersion > LATEST_SCHEMA_VERSION) {
      throw new StoreError(
        'STO-E001',
        `DB '${dbPath}' ở schema v${String(userVersion)}, code này chỉ hiểu tới v${String(LATEST_SCHEMA_VERSION)} (DB mới hơn code)`,
      );
    }
    const applied = readApplied(driver);
    for (const row of applied) {
      const known = MIGRATIONS.find((m) => m.version === row.version);
      if (known === undefined) {
        throw new StoreError(
          'STO-E001',
          `DB '${dbPath}' có migration v${String(row.version)} mà code này không biết (DB mới hơn code)`,
        );
      }
      if (migrationChecksum(known) !== row.checksum) {
        throw new StoreError(
          'STO-E001',
          `checksum migration v${String(row.version)} (${known.name}) trong DB lệch với code — DB hoặc code đã bị sửa tay`,
        );
      }
    }
    const appliedVersions = new Set(applied.map((r) => r.version));
    const pending = MIGRATIONS.filter((m) => !appliedVersions.has(m.version));
    if (pending.length > 0 && existed) {
      // Backup trước nâng: checkpoint WAL rồi chép file DB nguyên trạng.
      try {
        driver.pragma('wal_checkpoint', 'TRUNCATE');
        const backupDir = join(dirname(dbPath), 'backup');
        mkdirSync(backupDir, { recursive: true });
        const stamp = now().toISOString().replace(/[:.]/g, '-');
        copyFileSync(dbPath, join(backupDir, `vcs-${stamp}-v${String(userVersion)}.db`));
      } catch (err) {
        throw asStoreError(err, `không backup được DB '${dbPath}' trước migration`);
      }
    }
    for (const m of pending) {
      // Rebuild bảng có FK (v7 runs): tắt foreign_keys ngoài
      // transaction, kiểm foreign_key_check trước khi bật lại —
      // lệch FK là migration thất bại ồn ào, không DB nửa vời.
      if (m.foreignKeysOff === true) driver.pragma('foreign_keys', 'OFF');
      try {
        driver.transaction(() => {
          driver.exec(m.sql);
          driver
            .prepare(
              'INSERT INTO schema_migrations(version, checksum, applied_at) VALUES (?,?,?)',
            )
            .run(m.version, migrationChecksum(m), now().toISOString());
          if (m.foreignKeysOff === true) {
            const violations = driver.prepare('PRAGMA foreign_key_check').all();
            if (violations.length > 0) {
              throw new StoreError(
                'STO-E004',
                `migration v${String(m.version)} (${m.name}): foreign_key_check còn ${String(violations.length)} vi phạm sau rebuild`,
              );
            }
          }
          driver.pragma('user_version', m.version);
        });
      } catch (err) {
        throw asStoreError(err, `migration v${String(m.version)} (${m.name}) thất bại`);
      } finally {
        if (m.foreignKeysOff === true) driver.pragma('foreign_keys', 'ON');
      }
    }
    const schemaVersion = Number(driver.pragma('user_version') ?? 0);
    let closed = false;
    return {
      driver,
      projectDir,
      dbPath,
      schemaVersion,
      warnings,
      close() {
        if (closed) return;
        closed = true;
        driver.close();
      },
    };
  } catch (err) {
    try {
      driver.close();
    } catch {
      // Đóng lỗi phụ không được che lỗi gốc.
    }
    throw err;
  }
}
