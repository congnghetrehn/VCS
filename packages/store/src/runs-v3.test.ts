// Test migration v3 + repo runs/waivers (P6.3.5 Q1/Q2, docs/plans/P6.3.5.md).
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
  const dir = mkdtempSync(join(tmpdir(), 'vcs-runs-v3-'));
  dirs.push(dir);
  const store = openStore(dir);
  stores.push(store);
  return { dir, store, repo: new StoreRepo(store.driver) };
}

afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('migration v3', () => {
  it('DB v2 thật nâng v3: run cũ giữ nguyên, cột mới nullable, source=live', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-runs-v2-'));
    dirs.push(dir);
    const dbPath = join(dir, '.vcs', 'vcs.db');
    // Dựng DB v2 bằng đúng SQL v1+v2 đã phát hành + 1 run cũ đã đóng.
    mkdirSync(join(dir, '.vcs'), { recursive: true });
    const driver = openSqlDriver(dbPath);
    driver.pragma('foreign_keys', 'ON');
    for (const m of MIGRATIONS.filter((x) => x.version <= 2)) {
      driver.transaction(() => {
        driver.exec(m.sql);
        driver
          .prepare('INSERT INTO schema_migrations(version,checksum,applied_at) VALUES (?,?,?)')
          .run(m.version, migrationChecksum(m), '2026-12-20T00:00:00.000Z');
        driver.pragma('user_version', m.version);
      });
    }
    driver
      .prepare(
        "INSERT INTO runs(id,kind,seed,started,ended,status,summary_json,results_hash) VALUES ('run-old','test',42,'2026-12-20T01:00:00.000Z','2026-12-20T01:01:00.000Z','done','{\"pass\":3}','abc')",
      )
      .run();
    driver.close();

    const store = openStore(dir);
    stores.push(store);
    expect(store.schemaVersion).toBe(12); // v12 P6.4.7
    const repo = new StoreRepo(store.driver);
    const old = repo.getRun('run-old');
    expect(old?.status).toBe('done');
    expect(old?.seed).toBe(42);
    expect(old?.source).toBe('live');
    expect(old?.actor).toBeUndefined();
    expect(old?.projectHash).toBeUndefined();
    expect(old?.setIds).toBeUndefined();
    expect(repo.listRunTests('run-old')).toEqual([]);
  });
});

describe('run hai pha + trigger chỉ-thêm', () => {
  it('insert running → closeRun ghi tests/expectations; đóng lần hai + sửa tay bị chặn STO-E002', () => {
    const { store, repo } = setup();
    repo.insertRun({
      id: 'run-1', kind: 'test', seed: 7, started: '2026-12-21T00:00:00.000Z',
      status: 'running', actor: 'eng', role: 'engineer', projectHash: 'ph1',
      setIds: ['smoke'], source: 'live',
    });
    const closed = repo.closeRun(
      'run-1',
      { ended: '2026-12-21T00:01:00.000Z', status: 'done', summary: { pass: 1 }, resultsHash: 'h1', gateVerdict: 'pass' },
      [{ runId: 'run-1', testId: 't1', suite: 's', status: 'PASS', simMs: 100, wallMs: 12, hash: 'th1', generated: { hash: 'g1' } }],
      [{ runId: 'run-1', testId: 't1', idx: 0, status: 'PASS', kind: 'within', armedMs: 0, deadlineMs: 500, resolvedMs: 100, timeToMs: 100 }],
    );
    expect(closed.ended).toBe('2026-12-21T00:01:00.000Z');
    expect(repo.listRunTests('run-1')).toHaveLength(1);
    expect(repo.listRunExpectations('run-1', 't1')[0]?.timeToMs).toBe(100);
    expect(() => repo.closeRun('run-1', { ended: '2026-12-21T00:02:00.000Z', status: 'done' })).toThrow(/STO-E002/);
    expect(() => { repo.updateRun('run-1', { status: 'error' }); }).toThrow(/STO-E002/);
    // Công cụ ngoài mở DB cũng không sửa/xóa/thêm test được.
    expect(() => store.driver.prepare("UPDATE runs SET status='x' WHERE id='run-1'").run()).toThrow(/STO-E002/);
    expect(() => store.driver.prepare("DELETE FROM runs WHERE id='run-1'").run()).toThrow(/STO-E002/);
    expect(() =>
      store.driver.prepare("INSERT INTO run_tests(run_id,test_id,status) VALUES ('run-1','t2','PASS')").run(),
    ).toThrow(/STO-E002/);
    expect(() => store.driver.prepare("DELETE FROM run_tests WHERE run_id='run-1'").run()).toThrow(/STO-E002/);
  });

  it('xóa engineer qua repo: permit + audit + con bị xóa; FAT tham chiếu chặn', () => {
    const { repo, store } = setup();
    repo.insertRun({ id: 'run-2', kind: 'test', started: '2026-12-21T00:00:00.000Z', status: 'running' });
    repo.closeRun('run-2', { ended: '2026-12-21T00:01:00.000Z', status: 'done' },
      [{ runId: 'run-2', testId: 't1', status: 'FAIL' }]);
    expect(repo.deleteRun('run-2', 'eng', 'engineer')).toBe(true);
    expect(repo.getRun('run-2')).toBeUndefined();
    expect(repo.listRunTests('run-2')).toEqual([]);
    const audit = repo.listAudit({ limit: 10, offset: 0 });
    expect(audit.items.some((a) => a.action === 'verify.run.deleted' && a.entity === 'run-2')).toBe(true);
    expect(repo.deleteRun('run-2', 'eng', 'engineer')).toBe(false);
    // Permit tiêu hủy sau xóa: run mới tái dùng id không xóa ngoài được.
    repo.insertRun({ id: 'run-2', kind: 'test', started: '2026-12-21T02:00:00.000Z', status: 'running' });
    repo.closeRun('run-2', { ended: '2026-12-21T02:01:00.000Z', status: 'done' });
    expect(() => store.driver.prepare("DELETE FROM runs WHERE id='run-2'").run()).toThrow(/STO-E002/);
    expect(repo.deleteRun('run-2', 'eng', 'engineer')).toBe(true);

    repo.insertRun({ id: 'run-3', kind: 'test', started: '2026-12-21T00:00:00.000Z', status: 'running' });
    repo.closeRun('run-3', { ended: '2026-12-21T00:01:00.000Z', status: 'done' });
    repo.insertFatSession({ id: 'fat-1', procedureId: 'p', kind: 'fat', state: 'open' });
    repo.insertFatResult({
      id: 'fr-1', sessionId: 'fat-1', stepId: 's1', status: 'pass',
      byName: 'eng', byRole: 'engineer', at: '2026-12-21T01:00:00.000Z', runId: 'run-3',
    });
    expect(() => repo.deleteRun('run-3', 'eng', 'engineer')).toThrow(/STO-E002/);
    expect(repo.getRun('run-3')).toBeDefined();
  });

  it('listRuns lọc set/status/cursor + findRunByHashStarted', () => {
    const { repo } = setup();
    for (let i = 1; i <= 3; i++) {
      repo.insertRun({
        id: `run-${String(i)}`, kind: 'test', status: 'running',
        started: `2026-12-21T0${String(i)}:00:00.000Z`,
        setIds: i === 2 ? ['regression'] : ['smoke'], resultsHash: `h${String(i)}`,
      });
      repo.closeRun(`run-${String(i)}`, { ended: `2026-12-21T0${String(i)}:01:00.000Z`, status: 'done' });
    }
    expect(repo.listRuns({ setId: 'smoke' }).items.map((r) => r.id)).toEqual(['run-3', 'run-1']);
    expect(repo.listRuns({ status: 'done' }).total).toBe(3);
    const page1 = repo.listRuns({ limit: 2 });
    const last = page1.items[1] as NonNullable<(typeof page1.items)[number]>;
    const page2 = repo.listRuns({ limit: 2, beforeStarted: last.started, beforeId: last.id });
    expect(page2.items.map((r) => r.id)).toEqual(['run-1']);
    expect(repo.findRunByHashStarted('h2', '2026-12-21T02:00:00.000Z')?.id).toBe('run-2');
  });
});

describe('gate_waivers', () => {
  it('thu hồi đúng một lần; sửa cột khác/xóa bị trigger chặn', () => {
    const { store, repo } = setup();
    repo.insertWaiver({
      id: 'wv-1', scopeKind: 'set', scopeKey: 'smoke', reason: 'chờ sửa logic',
      actor: 'eng', role: 'engineer', created: '2026-12-21T00:00:00.000Z',
      expires: '2026-12-28T00:00:00.000Z',
    });
    expect(repo.revokeWaiver('wv-1', 'eng', 'đã sửa', '2026-12-22T00:00:00.000Z')).toBe(true);
    expect(repo.getWaiver('wv-1')?.revokedBy).toBe('eng');
    expect(repo.revokeWaiver('wv-1', 'eng', 'lại')).toBe(false);
    expect(() =>
      store.driver.prepare("UPDATE gate_waivers SET reason='x' WHERE id='wv-1'").run(),
    ).toThrow(/STO-E002/);
    expect(() => store.driver.prepare("DELETE FROM gate_waivers WHERE id='wv-1'").run()).toThrow(/STO-E002/);
  });
});

describe('perf runs 1000x200 (P6.3.5)', () => {
  it('list/trend-source/flaky-source trên 1000 run x 200 test dưới ngưỡng đo', () => {
    const { repo, store } = setup();
    const base = Date.parse('2026-12-01T00:00:00.000Z');
    // Seed trong MỘT transaction: 1000 closeRun riêng lẻ = 1000 fsync
    // (synchronous FULL) — Windows CI >120s timeout (gate độc lập).
    // Đo list/bulk bên dưới vẫn trên đúng 1000x200 hàng thật.
    store.driver.transaction(() => {
    for (let r = 0; r < 1000; r++) {
      const id = `perf-${String(r).padStart(4, '0')}`;
      const started = new Date(base + r * 60_000).toISOString();
      repo.insertRun({
        id, kind: 'test', status: 'running', started, seed: 1,
        controllerMode: 'soft', projectHash: 'ph', setIds: ['smoke'], source: 'live',
      });
      repo.closeRun(
        id,
        {
          ended: started, status: 'done',
          summary: { total: 200, pass: 199, fail: 1, error: 0, skip: 0, unbound: 0 },
        },
        Array.from({ length: 200 }, (_, i) => ({
          runId: id,
          testId: `T-${String(i)}`,
          status: i === 0 && r % 2 === 0 ? ('FAIL' as const) : ('PASS' as const),
          simMs: 100, wallMs: 10, hash: `h-${String(i)}`,
        })),
      );
    }
    });
    const t0 = performance.now();
    const page = repo.listRuns({ kind: 'test', status: 'done', limit: 50 });
    const listMs = performance.now() - t0;
    expect(page.items).toHaveLength(50);
    expect(page.total).toBe(1000);
    const t1 = performance.now();
    const bulk = repo.listRunTestsBulk(page.items.map((r) => r.id));
    const bulkMs = performance.now() - t1;
    expect(bulk).toHaveLength(50 * 200);
    // Ngưỡng rộng cho CI chậm; số đo thật ghi ở STATE §62 từ gate.
    expect(listMs).toBeLessThan(2000);
    expect(bulkMs).toBeLessThan(5000);
  }, 120_000);
});
