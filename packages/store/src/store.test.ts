// Test RunStore migration + bất biến trigger (P6.0.2, Q2).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openSqlDriver } from './driver.js';
import { StoreError } from './errors.js';
import { LATEST_SCHEMA_VERSION, MIGRATIONS, migrationChecksum } from './migrations.js';
import { isNetworkPath, openStore, type RunStore } from './store.js';

const dirs: string[] = [];
const stores: RunStore[] = [];

function tmpProject(): string {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-store-'));
  dirs.push(dir);
  return dir;
}

function open(dir: string): RunStore {
  const s = openStore(dir);
  stores.push(s);
  return s;
}

afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function seedFatChain(s: RunStore): void {
  const d = s.driver;
  d.prepare(
    "INSERT INTO baselines(id,label,created,project_hash,locked) VALUES ('b1','base','2026-12-19','h1',0)",
  ).run();
  d.prepare(
    "INSERT INTO fat_sessions(id,procedure_id,kind,baseline_id,state) VALUES ('s1','p1','fat','b1','running')",
  ).run();
  d.prepare(
    "INSERT INTO fat_results(id,session_id,step_id,status,by_name,by_role,at) VALUES ('r1','s1','step1','pass','An','witness','2026-12-19')",
  ).run();
  d.prepare(
    "INSERT INTO signatures(id,session_id,name,role,at,statement,hash) VALUES ('sig1','s1','An','witness','2026-12-19','đồng ý','hh')",
  ).run();
  d.prepare(
    "INSERT INTO audit_log(at,actor,role,action,entity) VALUES ('2026-12-19','An','engineer','file.write','tags/tags.yaml')",
  ).run();
  d.prepare(
    "INSERT INTO punch_items(id,title,severity,status,created) VALUES ('pu1','rò rỉ','A','open','2026-12-19')",
  ).run();
  d.prepare(
    "INSERT INTO punch_history(punch_id,at,actor,role,action) VALUES ('pu1','2026-12-19','An','witness','created')",
  ).run();
}

describe('openStore + migration v1+v2+v3', () => {
  it('DB rỗng → 36 bảng (v1 11 + v2 3 + v3 4 + v5 1 + v6 1 + v7 2 + v8 1 + v9 2 + v10 3 + v11 3 + v12 5), user_version=12, schema_migrations có checksum', () => {
    const s = open(tmpProject());
    expect(s.schemaVersion).toBe(LATEST_SCHEMA_VERSION);
    const tables = (
      s.driver
        .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
        .all() as Array<{ name: string }>
    )
      .map((r) => r.name)
      .filter((n) => n !== 'sqlite_sequence');
    expect(tables).toEqual([
      'alarms_history',
      'artifacts',
      'audit_log',
      'baselines',
      'fat_deviations',
      'fat_results',
      'fat_sessions',
      'fat_witness_confirmations',
      'gate_waivers',
      'history_delete_permits',
      'history_epochs',
      'history_samples',
      'jobs',
      'mutation_classifications',
      'mutation_results',
      'operator_actions',
      'operator_delete_permits',
      'projects_meta',
      'punch_history',
      'punch_items',
      'recordings',
      'run_delete_permits',
      'run_expectations',
      'run_tests',
      'run_traces',
      'runs',
      'schema_migrations',
      'signatures',
      'training_checkpoints',
      'training_commands',
      'training_comments',
      'training_debriefs',
      'training_delete_permits',
      'training_events',
      'training_session_origins',
      'training_sessions',
    ]);
    const mig = s.driver.prepare('SELECT version, checksum FROM schema_migrations').all() as Array<{
      version: number;
      checksum: string;
    }>;
    expect(mig).toEqual(
      MIGRATIONS.map((m) => ({ version: m.version, checksum: migrationChecksum(m) })),
    );
  });

  it('pragma WAL/FULL/busy_timeout/foreign_keys đúng brief', () => {
    const s = open(tmpProject());
    expect(String(s.driver.pragma('journal_mode')).toLowerCase()).toBe('wal');
    expect(Number(s.driver.pragma('synchronous'))).toBe(2); // FULL
    expect(Number(s.driver.pragma('busy_timeout'))).toBe(5000);
    expect(Number(s.driver.pragma('foreign_keys'))).toBe(1);
  });

  it('mở lại DB đã migrate: idempotent, dữ liệu giữ nguyên, không backup thừa', () => {
    const dir = tmpProject();
    const s1 = open(dir);
    s1.driver
      .prepare("INSERT INTO projects_meta(key,value,updated_at) VALUES ('name','demo','t')")
      .run();
    s1.close();
    const s2 = open(dir);
    expect(s2.schemaVersion).toBe(12); // v12 P6.4.7
    expect(s2.driver.prepare("SELECT value FROM projects_meta WHERE key='name'").get()).toEqual({
      value: 'demo',
    });
    expect(existsSync(join(dir, '.vcs', 'backup'))).toBe(false);
  });

  it('fixture DB cũ (user_version 0, có dữ liệu) nâng lên v3 giữ dữ liệu + có backup', () => {
    const dir = tmpProject();
    const dbPath = join(dir, '.vcs', 'vcs.db');
    // Dựng DB "cũ" bằng driver trần: bảng legacy + projects_meta tương thích.
    mkdirSync(join(dir, '.vcs'), { recursive: true });
    const old = openSqlDriver(dbPath);
    old.exec(
      "CREATE TABLE legacy_notes(id INTEGER PRIMARY KEY, text TEXT); INSERT INTO legacy_notes(text) VALUES ('giữ lại');",
    );
    old.close();
    const s = open(dir);
    expect(s.schemaVersion).toBe(12); // v12 P6.4.7
    expect(s.driver.prepare('SELECT text FROM legacy_notes').get()).toEqual({ text: 'giữ lại' });
    const backups = readdirSync(join(dir, '.vcs', 'backup'));
    expect(backups.length).toBe(1);
    expect(backups[0]).toMatch(/^vcs-.*-v0\.db$/);
  });

  it('checksum lệch → STO-E001 dừng ồn ào', () => {
    const dir = tmpProject();
    const s = open(dir);
    s.driver.prepare("UPDATE schema_migrations SET checksum='sai' WHERE version=1").run();
    s.close();
    expect(() => { openStore(dir); }).toThrow(StoreError);
    try {
      openStore(dir);
    } catch (err) {
      expect((err as StoreError).diagnostic.code).toBe('STO-E001');
      expect((err as StoreError).diagnostic.message).toContain('checksum');
    }
  });

  it('DB mới hơn code (user_version cao) → STO-E001', () => {
    const dir = tmpProject();
    const s = open(dir);
    s.driver.pragma('user_version', 99);
    s.close();
    try {
      openStore(dir);
      expect.unreachable('phải ném STO-E001');
    } catch (err) {
      expect((err as StoreError).diagnostic.code).toBe('STO-E001');
      expect((err as StoreError).diagnostic.message).toContain('mới hơn code');
    }
  });

  it('migration lạ trong schema_migrations → STO-E001', () => {
    const dir = tmpProject();
    const s = open(dir);
    s.driver
      .prepare("INSERT INTO schema_migrations(version,checksum,applied_at) VALUES (99,'x','t')")
      .run();
    s.close();
    expect(() => { openStore(dir); }).toThrow(/STO-E001/);
  });

  it('foreign_keys bật: fat_result trỏ session không tồn tại bị từ chối', () => {
    const s = open(tmpProject());
    expect(() =>
      s.driver
        .prepare(
          "INSERT INTO fat_results(id,session_id,step_id,status,by_name,by_role,at) VALUES ('rX','nope','s','pass','A','witness','t')",
        )
        .run(),
    ).toThrow(/FOREIGN KEY/);
  });

  it('ổ mạng: UNC/Z: cảnh báo STO-W001, C:/posix không', () => {
    expect(isNetworkPath('\\\\server\\share\\proj')).toBe(true);
    expect(isNetworkPath('//server/share/proj')).toBe(true);
    expect(isNetworkPath('Z:\\PLC\\VCS')).toBe(true);
    expect(isNetworkPath('C:\\PLC\\VCS')).toBe(false);
    expect(isNetworkPath('/home/user/proj')).toBe(false);
    const s = openStore('Z:\\PLC\\VCS', { dbPath: ':memory:' });
    stores.push(s);
    expect(s.warnings.map((w) => w.code)).toEqual(['STO-W001']);
  });
});

describe('trigger append-only', () => {
  const cases: Array<[string, string, string]> = [
    ['fat_results', "UPDATE fat_results SET status='fail' WHERE id='r1'", "DELETE FROM fat_results WHERE id='r1'"],
    ['signatures', "UPDATE signatures SET name='B' WHERE id='sig1'", "DELETE FROM signatures WHERE id='sig1'"],
    ['audit_log', "UPDATE audit_log SET actor='B'", 'DELETE FROM audit_log'],
    ['punch_history', "UPDATE punch_history SET actor='B'", 'DELETE FROM punch_history'],
  ];
  for (const [table, upd, del] of cases) {
    it(`${table}: UPDATE bị trigger chặn STO-E002`, () => {
      const s = open(tmpProject());
      seedFatChain(s);
      expect(() => { s.driver.exec(upd); }).toThrow(/STO-E002/);
    });
    it(`${table}: DELETE bị trigger chặn STO-E002`, () => {
      const s = open(tmpProject());
      seedFatChain(s);
      expect(() => { s.driver.exec(del); }).toThrow(/STO-E002/);
    });
  }

  it('baseline chưa khóa sửa/xóa được; khóa 0→1 một lần rồi bất biến', () => {
    const s = open(tmpProject());
    seedFatChain(s);
    s.driver.exec("UPDATE baselines SET label='base2' WHERE id='b1'");
    s.driver.exec("UPDATE baselines SET locked=1 WHERE id='b1'");
    expect(() => { s.driver.exec("UPDATE baselines SET label='x' WHERE id='b1'"); }).toThrow(
      /STO-E002/,
    );
    expect(() => { s.driver.exec("UPDATE baselines SET locked=0 WHERE id='b1'"); }).toThrow(
      /STO-E002/,
    );
    expect(() => { s.driver.exec("DELETE FROM baselines WHERE id='b1'"); }).toThrow(/STO-E002/);
  });

  it('khóa baseline kèm đổi cột khác cùng UPDATE bị chặn', () => {
    const s = open(tmpProject());
    seedFatChain(s);
    expect(() => {
      s.driver.exec("UPDATE baselines SET locked=1, project_hash='khác' WHERE id='b1'");
    }).toThrow(/STO-E002/);
    const row = s.driver.prepare("SELECT locked, project_hash FROM baselines WHERE id='b1'").get() as {
      locked: number;
      project_hash: string;
    };
    expect(row).toEqual({ locked: 0, project_hash: 'h1' });
  });

  it('supersedes: insert bản mới trỏ bản cũ được (sửa = bản mới)', () => {
    const s = open(tmpProject());
    seedFatChain(s);
    s.driver.exec(
      "INSERT INTO fat_results(id,session_id,step_id,status,by_name,by_role,at,supersedes_id) VALUES ('r2','s1','step1','fail','An','witness','2026-12-20','r1')",
    );
    const rows = s.driver
      .prepare('SELECT id FROM fat_results ORDER BY id')
      .all() as Array<{ id: string }>;
    expect(rows.map((r) => r.id)).toEqual(['r1', 'r2']);
  });
});

describe('migration v1 thật → v3 (P6.2.1 Q1 + P6.3.5 Q1)', () => {
  it('DB v1 có dữ liệu audit/baseline nâng v3: dữ liệu giữ, 3 bảng mới, backup v1', () => {
    const dir = tmpProject();
    const dbPath = join(dir, '.vcs', 'vcs.db');
    mkdirSync(join(dir, '.vcs'), { recursive: true });
    // Dựng DB v1 đúng như bản phát hành P6.0.2: chỉ migration 1 + checksum thật.
    const v1 = MIGRATIONS[0] as (typeof MIGRATIONS)[number];
    const old = openSqlDriver(dbPath);
    old.exec(v1.sql);
    old
      .prepare('INSERT INTO schema_migrations(version,checksum,applied_at) VALUES (1,?,?)')
      .run(migrationChecksum(v1), '2026-12-19T00:00:00.000Z');
    old.pragma('user_version', 1);
    old.exec(
      "INSERT INTO baselines(id,label,created,project_hash,locked) VALUES ('b1','base','2026-12-19','h1',1);" +
        "INSERT INTO audit_log(at,actor,role,action,entity) VALUES ('2026-12-19','An','engineer','file.write','tags/tags.yaml');" +
        "INSERT INTO projects_meta(key,value,updated_at) VALUES ('name','crusher','t');",
    );
    old.close();

    const s = open(dir);
    expect(s.schemaVersion).toBe(12); // v12 P6.4.7
    expect(s.driver.prepare('SELECT label FROM baselines WHERE id=?').get('b1')).toEqual({
      label: 'base',
    });
    expect(s.driver.prepare('SELECT action FROM audit_log').get()).toEqual({ action: 'file.write' });
    expect(s.driver.prepare("SELECT value FROM projects_meta WHERE key='name'").get()).toEqual({
      value: 'crusher',
    });
    const tables = (
      s.driver
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('runs','recordings','run_traces') ORDER BY name",
        )
        .all() as Array<{ name: string }>
    ).map((r) => r.name);
    expect(tables).toEqual(['recordings', 'run_traces', 'runs']);
    const backups = readdirSync(join(dir, '.vcs', 'backup'));
    expect(backups).toHaveLength(1);
    expect(backups[0]).toMatch(/^vcs-.*-v1\.db$/);
    // Mở lại: idempotent, không backup thêm.
    s.close();
    const s2 = open(dir);
    expect(s2.schemaVersion).toBe(12); // v12 P6.4.7
    expect(readdirSync(join(dir, '.vcs', 'backup'))).toHaveLength(1);
  });

  it('runs.kind lạ bị CHECK chặn; recordings FK artifact/run ép', () => {
    const s = open(tmpProject());
    expect(() => {
      s.driver.exec("INSERT INTO runs(id,kind,status) VALUES ('r1','lạ','running')");
    }).toThrow(/CHECK/);
    expect(() => {
      s.driver.exec(
        "INSERT INTO recordings(id,kind,artifact_id,project_hash,seed,step_ms,start_step,created) VALUES ('rec1','journal','nope','h',1,100,0,'t')",
      );
    }).toThrow(/FOREIGN KEY/);
  });
});
