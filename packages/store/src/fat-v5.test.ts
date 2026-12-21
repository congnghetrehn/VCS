// Test migration v5 + repo FAT (P6.3.7 Q2–Q3, docs/plans/P6.3.7.md):
// DB v4 thật nâng v5 giữ session/result/punch cũ, snapshot bất biến,
// deviation duyệt một lần, punch counts, perf punch 1000.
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

function setup(): { dir: string; store: RunStore; repo: StoreRepo } {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-fat-v5-'));
  dirs.push(dir);
  const store = openStore(dir);
  stores.push(store);
  return { dir, store, repo: new StoreRepo(store.driver) };
}

afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('migration v5', () => {
  it('DB v4 thật nâng v5: session/result/punch cũ giữ nguyên, cột mới null', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-fat-v4-'));
    dirs.push(dir);
    mkdirSync(join(dir, '.vcs'), { recursive: true });
    const driver = openSqlDriver(join(dir, '.vcs', 'vcs.db'));
    driver.pragma('foreign_keys', 'ON');
    for (const m of MIGRATIONS.filter((x) => x.version <= 4)) {
      driver.transaction(() => {
        driver.exec(m.sql);
        driver
          .prepare('INSERT INTO schema_migrations(version,checksum,applied_at) VALUES (?,?,?)')
          .run(m.version, migrationChecksum(m), '2026-12-21T00:00:00.000Z');
        driver.pragma('user_version', m.version);
      });
    }
    driver.prepare(
      "INSERT INTO fat_sessions(id,procedure_id,kind,state) VALUES ('s-old','FAT-1','fat','draft')",
    ).run();
    driver.prepare(
      "INSERT INTO fat_results(id,session_id,step_id,status,by_name,by_role,at) VALUES ('r-old','s-old','1.1','pass','An','engineer','2026-12-21')",
    ).run();
    driver.prepare(
      "INSERT INTO punch_items(id,title,severity,status,created) VALUES ('p-old','rò','A','open','2026-12-21')",
    ).run();
    driver.close();

    const store = openStore(dir);
    stores.push(store);
    const repo = new StoreRepo(store.driver);
    expect(repo.getFatSession('s-old')).toMatchObject({ procedureId: 'FAT-1', state: 'draft' });
    expect(repo.getFatSession('s-old')?.procedureHash).toBeUndefined();
    expect(repo.listFatResults('s-old')[0]).toMatchObject({ id: 'r-old', status: 'pass' });
    expect(repo.getPunchItem('p-old')).toMatchObject({ severity: 'A', status: 'open' });
    expect(repo.getPunchItem('p-old')?.waiver).toBeUndefined();
  });

  it('snapshot bất biến + không xóa session/punch; deviation duyệt một lần', () => {
    const { store, repo } = setup();
    repo.upsertArtifactRow({
      id: 'a'.repeat(64), kind: 'fat-snapshot', mime: 'application/json',
      size: 10, created: '2026-12-21T00:00:00.000Z',
    });
    repo.insertFatSession({
      id: 's1', procedureId: 'FAT-1', procedureVersion: '2', kind: 'fat',
      state: 'draft', procedureHash: 'hash1', snapshotArtifact: 'a'.repeat(64),
      createdBy: 'eng',
    });
    expect(() =>
      store.driver.prepare("UPDATE fat_sessions SET procedure_hash='hash2' WHERE id='s1'").run(),
    ).toThrow(/STO-E002/);
    expect(() =>
      store.driver.prepare("DELETE FROM fat_sessions WHERE id='s1'").run(),
    ).toThrow(/STO-E002/);
    repo.insertFatResult({
      id: 'r1', sessionId: 's1', stepId: '1.2', status: 'fail', byName: 'An',
      byRole: 'engineer', at: '2026-12-21T01:00:00.000Z',
      value: { value: 30, unit: 'V' }, witness: { name: 'Wit', at: '2026-12-21T01:01:00.000Z' },
    });
    expect(repo.getFatResult('r1')?.value).toEqual({ value: 30, unit: 'V' });
    repo.insertFatDeviation({
      id: 'd1', sessionId: 's1', stepId: '1.2', resultId: 'r1', reason: 'đồng hồ lệch',
      createdBy: 'An', createdRole: 'engineer', created: '2026-12-21T02:00:00.000Z',
    });
    repo.decideFatDeviation('d1', 'approved', 'Binh', 'engineer', '2026-12-21T03:00:00.000Z', 'ok');
    expect(repo.getFatDeviation('d1')).toMatchObject({ decision: 'approved', decidedBy: 'Binh' });
    expect(() => {
      repo.decideFatDeviation('d1', 'rejected', 'Cuong', 'engineer', '2026-12-21T04:00:00.000Z');
    }).toThrow(/STO-E002/);
    expect(() =>
      store.driver.prepare("UPDATE fat_deviations SET reason='sửa' WHERE id='d1'").run(),
    ).toThrow(/STO-E002/);
    expect(() =>
      store.driver.prepare("DELETE FROM fat_deviations WHERE id='d1'").run(),
    ).toThrow(/STO-E002/);
  });

  it('punch v5 fields + counts + history; perf 1000 punch list/counts', () => {
    const { repo } = setup();
    repo.insertPunchItem({
      id: 'p1', title: 'A mở', severity: 'A', status: 'open',
      created: '2026-12-21T00:00:00.000Z', description: 'mô tả',
      evidence: [{ artifactId: 'b'.repeat(64) }],
    }, 'eng', 'engineer');
    repo.updatePunchItem('p1', {
      status: 'waived', waiver: { reason: 'chấp nhận', expires: '2027-01-01', by: 'eng' },
    }, 'eng', 'engineer', 'waived');
    expect(repo.getPunchItem('p1')).toMatchObject({ status: 'waived', description: 'mô tả' });
    expect(repo.listPunchHistory('p1').map((h) => h.action)).toEqual(['created', 'waived']);

    repo.transaction(() => {
      for (let i = 0; i < 1000; i++) {
        repo.insertPunchItem({
          id: `bulk-${String(i)}`, title: `punch ${String(i)}`,
          severity: i % 3 === 0 ? 'A' : i % 3 === 1 ? 'B' : 'C',
          status: i % 2 === 0 ? 'open' : 'closed',
          created: '2026-12-21T00:00:00.000Z',
        }, 'eng', 'engineer');
      }
    });
    const t0 = performance.now();
    const items = repo.listPunchItems();
    const counts = repo.punchCounts();
    const ms = performance.now() - t0;
    expect(items).toHaveLength(1001);
    // tính tay: i=0..999, A khi i%3=0 (334), open khi i chẵn
    expect(counts['A']?.['open']).toBe(167);
    expect(counts['A']?.['waived']).toBe(1);
    expect(ms).toBeLessThan(2000);
  });
});
