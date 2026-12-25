// Test migration v7 + repo mutation (P6.3.12 Q2=A,
// docs/plans/P6.3.12.md): DB v6 thật nâng v7 giữ run/recording/
// trace cũ + trigger, kind mutation, mutation_results/
// classifications chỉ-thêm, xóa run qua permit.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openSqlDriver } from './driver.js';
import { MIGRATIONS, migrationChecksum } from './migrations.js';
import { StoreRepo } from './repo.js';
import { openStore, type RunStore } from './store.js';

const dirs: string[] = [];
const stores: RunStore[] = [];

function setup(): { store: RunStore; repo: StoreRepo } {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-mutation-v7-'));
  dirs.push(dir);
  const store = openStore(dir);
  stores.push(store);
  return { store, repo: new StoreRepo(store.driver) };
}

afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('migration v7', () => {
  it('DB v6 thật nâng v7: run đóng/recording/trace cũ giữ, trigger runs còn, kind mutation ghi được', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-mutation-v6old-'));
    dirs.push(dir);
    mkdirSync(join(dir, '.vcs'), { recursive: true });
    const driver = openSqlDriver(join(dir, '.vcs', 'vcs.db'));
    driver.pragma('foreign_keys', 'ON');
    for (const m of MIGRATIONS.filter((x) => x.version <= 6)) {
      driver.transaction(() => {
        driver.exec(m.sql);
        driver
          .prepare('INSERT INTO schema_migrations(version,checksum,applied_at) VALUES (?,?,?)')
          .run(m.version, migrationChecksum(m), '2026-12-22T00:00:00.000Z');
        driver.pragma('user_version', m.version);
      });
    }
    driver.prepare(
      "INSERT INTO runs(id,kind,started,ended,status,source) VALUES ('run-old','test','2026-12-22T01:00:00.000Z','2026-12-22T01:01:00.000Z','done','live')",
    ).run();
    driver.prepare(
      "INSERT INTO artifacts(id,kind,mime,size,created) VALUES ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','trace','application/json',3,'2026-12-22')",
    ).run();
    driver.prepare(
      "INSERT INTO run_traces(run_id,test_id,artifact_id,kind,created) VALUES ('run-old','t1','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','trace','2026-12-22')",
    ).run();
    driver.prepare(
      "INSERT INTO recordings(id,run_id,kind,project_hash,seed,step_ms,start_step,created) VALUES ('rec-old','run-old','journal','h',1,100,0,'2026-12-22')",
    ).run();
    // kind mutation bị CHECK v6 chặn trước nâng cấp.
    expect(() =>
      driver.prepare("INSERT INTO runs(id,kind,status) VALUES ('run-mut','mutation','running')").run(),
    ).toThrow();
    driver.close();

    const store = openStore(dir);
    stores.push(store);
    const repo = new StoreRepo(store.driver);
    expect(store.schemaVersion).toBe(12); // v12 P6.4.7
    expect(repo.getRun('run-old')).toMatchObject({ kind: 'test', status: 'done' });
    expect(repo.listRunTraces('run-old')).toHaveLength(1);
    expect(repo.getRecording('rec-old')).toMatchObject({ runId: 'run-old' });
    // Trigger run đã đóng còn nguyên sau rebuild.
    expect(() =>
      store.driver.prepare("UPDATE runs SET status='error' WHERE id='run-old'").run(),
    ).toThrow(/STO-E002/);
    expect(() =>
      store.driver.prepare("DELETE FROM runs WHERE id='run-old'").run(),
    ).toThrow(/STO-E002/);
    // FK toàn vẹn sau rebuild.
    expect(store.driver.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    repo.insertRun({ id: 'run-mut', kind: 'mutation', status: 'running', started: '2026-12-22T02:00:00.000Z' });
    expect(repo.getRun('run-mut')?.kind).toBe('mutation');
  });

  it('mutation_results/classifications chỉ-thêm + supersedes + xóa run qua permit', () => {
    const { store, repo } = setup();
    repo.insertRun({ id: 'run-m1', kind: 'mutation', status: 'running', started: '2026-12-22T02:00:00.000Z' });
    repo.insertMutationResult({
      runId: 'run-m1', mutantId: 'M-DEL-OB1-10-1', operator: 'M-DEL',
      file: 'plc/OB1.scl', line: 10, col: 3, description: 'xóa gán #x',
      spliceOffset: 100, spliceLength: 12, original: '#x := TRUE;', replacement: '',
      status: 'alive', exitCode: 0, wallMs: 1200,
    });
    repo.closeRun('run-m1', { ended: '2026-12-22T02:05:00.000Z', status: 'done' });
    // Không thêm kết quả vào run đã đóng.
    expect(() => {
      repo.insertMutationResult({
        runId: 'run-m1', mutantId: 'M-NEG-OB1-11-1', operator: 'M-NEG',
        file: 'plc/OB1.scl', line: 11, col: 3, description: 'phủ định IF',
        spliceOffset: 120, spliceLength: 2, original: '#a', replacement: 'NOT (#a)',
        status: 'killed',
      });
    }).toThrow(/STO-E002/);
    repo.insertMutationClassification({
      id: 'cls-1', runId: 'run-m1', mutantId: 'M-DEL-OB1-10-1',
      kind: 'missing-test', reason: 'chưa có test biên', actor: 'eng',
      role: 'engineer', at: '2026-12-22T03:00:00.000Z',
    });
    repo.insertMutationClassification({
      id: 'cls-2', runId: 'run-m1', mutantId: 'M-DEL-OB1-10-1',
      kind: 'equivalent', reason: 'gán dư thừa, chứng minh bằng trace',
      actor: 'eng', role: 'engineer', at: '2026-12-22T04:00:00.000Z',
      supersedesId: 'cls-1',
    });
    expect(repo.listMutationResults('run-m1')).toHaveLength(1);
    expect(repo.listMutationClassifications('run-m1').map((c) => c.id)).toEqual(['cls-1', 'cls-2']);
    expect(() =>
      store.driver.prepare("UPDATE mutation_results SET status='killed' WHERE run_id='run-m1'").run(),
    ).toThrow(/STO-E002/);
    expect(() =>
      store.driver.prepare("DELETE FROM mutation_classifications WHERE id='cls-1'").run(),
    ).toThrow(/STO-E002/);
    // Xóa run tường minh qua permit dọn cả con mutation + audit.
    expect(repo.deleteRun('run-m1', 'eng', 'engineer')).toBe(true);
    expect(repo.getRun('run-m1')).toBeUndefined();
    expect(repo.listMutationResults('run-m1')).toEqual([]);
    expect(repo.listMutationClassifications('run-m1')).toEqual([]);
  });
});
