// Test migration v11 training (P6.4.6 Q2=A): nâng DB v10 giữ dữ
// liệu, phiên/sự kiện append-only (trigger chặn UPDATE/DELETE trực
// tiếp + thêm sự kiện vào phiên đã đóng), khử trùng eventId replay,
// finish idempotent, xóa tường minh permit + audit.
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

afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function openFresh(): { store: RunStore; repo: StoreRepo } {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-training-v11-'));
  dirs.push(dir);
  const store = openStore(dir);
  stores.push(store);
  return { store, repo: new StoreRepo(store.driver) };
}

function createSession(repo: StoreRepo, id = 'tr-1'): void {
  repo.createTrainingSession({
    id,
    scenarioId: 'tr_fan_trip',
    scenarioHash: 'a'.repeat(64),
    scenario: { id: 'tr_fan_trip' },
    trainee: 'hoc-vien-1',
    createdBy: 'giao-vien-1',
    createdRole: 'instructor',
    official: false,
    modelApproved: false,
  });
}

describe('migration v11 training_sessions/training_events', () => {
  it('DB v10 nâng v11 giữ operator log; phiên mới chạy được', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-training-v10-'));
    dirs.push(dir);
    mkdirSync(join(dir, '.vcs'), { recursive: true });
    const driver = openSqlDriver(join(dir, '.vcs', 'vcs.db'));
    driver.pragma('foreign_keys', 'ON');
    for (const m of MIGRATIONS.filter((x) => x.version <= 10)) {
      if (m.foreignKeysOff === true) driver.pragma('foreign_keys', 'OFF');
      driver.transaction(() => {
        driver.exec(m.sql);
        driver
          .prepare('INSERT INTO schema_migrations(version,checksum,applied_at) VALUES (?,?,?)')
          .run(m.version, migrationChecksum(m), '2026-12-23T00:00:00.000Z');
        driver.pragma('user_version', m.version);
      });
      if (m.foreignKeysOff === true) driver.pragma('foreign_keys', 'ON');
    }
    driver
      .prepare(
        "INSERT INTO operator_actions(actor,role,kind,tag,value_json,sim_ms,wall_at) VALUES ('t','trainee','tag.write','START_PB','true',100,'2026-12-23')",
      )
      .run();
    driver.close();

    const store = openStore(dir);
    stores.push(store);
    expect(store.schemaVersion).toBe(12); // v12 P6.4.7
    const repo = new StoreRepo(store.driver);
    expect(repo.listOperatorActions({ limit: 10, offset: 0 }).total).toBe(1);
    createSession(repo);
    expect(repo.getTrainingSession('tr-1')?.state).toBe('running');
    expect(repo.getTrainingSession('tr-1')?.official).toBe(false);
  });

  it('sự kiện append + khử trùng eventId replay không nhân đôi', () => {
    const { repo } = openFresh();
    createSession(repo);
    const ev = {
      sessionId: 'tr-1',
      eventId: 'e1',
      simMs: 10_000,
      kind: 'action' as const,
      payload: { kind: 'action', name: 'stop(AF01)', simMs: 10_000, eventId: 'e1' },
    };
    expect(repo.appendTrainingEvent(ev)).toEqual({ inserted: true, seq: 0 });
    expect(repo.appendTrainingEvent(ev)).toEqual({ inserted: false, seq: 0 });
    expect(repo.listTrainingEvents('tr-1')).toHaveLength(1);
  });

  it('finish đóng dấu một lần; finish lại idempotent; thêm sự kiện sau đóng bị chặn', () => {
    const { repo } = openFresh();
    createSession(repo);
    repo.appendTrainingEvent({
      sessionId: 'tr-1',
      simMs: 0,
      kind: 'tag',
      payload: { kind: 'tag', tag: 'PS01', value: true, simMs: 0 },
    });
    const first = repo.finishTrainingSession({
      id: 'tr-1',
      verdict: 'fail',
      scorePercent: 90,
      result: { verdict: 'fail', percent: 90 },
      resultHash: 'b'.repeat(64),
    });
    expect(first.alreadyFinished).toBe(false);
    expect(first.session.verdict).toBe('fail');
    const second = repo.finishTrainingSession({
      id: 'tr-1',
      verdict: 'pass',
      scorePercent: 100,
      result: { verdict: 'pass' },
      resultHash: 'c'.repeat(64),
    });
    expect(second.alreadyFinished).toBe(true);
    expect(second.session.verdict).toBe('fail'); // không ghi đè kết quả đã đóng
    expect(second.session.resultHash).toBe('b'.repeat(64));
    expect(() =>
      repo.appendTrainingEvent({
        sessionId: 'tr-1',
        simMs: 1,
        kind: 'action',
        payload: { kind: 'action', name: 'stop(AF01)', simMs: 1 },
      }),
    ).toThrow(/STO-E002/);
  });

  it('trigger chặn UPDATE/DELETE trực tiếp kể cả mở DB ngoài repo', () => {
    const { store, repo } = openFresh();
    createSession(repo);
    repo.appendTrainingEvent({
      sessionId: 'tr-1',
      simMs: 0,
      kind: 'action',
      payload: { kind: 'action', name: 'stop(AF01)', simMs: 0 },
    });
    repo.finishTrainingSession({
      id: 'tr-1',
      verdict: 'pass',
      scorePercent: 100,
      result: {},
      resultHash: 'd'.repeat(64),
    });
    expect(() =>
      store.driver.prepare("UPDATE training_sessions SET verdict='fail' WHERE id='tr-1'").run(),
    ).toThrow(/STO-E002/);
    expect(() =>
      store.driver.prepare('UPDATE training_events SET sim_ms=999 WHERE session_id=?').run('tr-1'),
    ).toThrow(/STO-E002/);
    expect(() =>
      store.driver.prepare('DELETE FROM training_events WHERE session_id=?').run('tr-1'),
    ).toThrow(/STO-E002/);
    expect(() =>
      store.driver.prepare('DELETE FROM training_sessions WHERE id=?').run('tr-1'),
    ).toThrow(/STO-E002/);
    // Sửa đóng dấu official ngay cả khi đang running cũng bị chặn.
    createSession(repo, 'tr-2');
    expect(() =>
      store.driver.prepare('UPDATE training_sessions SET official=1 WHERE id=?').run('tr-2'),
    ).toThrow(/STO-E002/);
  });

  it('xóa tường minh qua permit + audit; xóa lại trả false', () => {
    const { repo } = openFresh();
    createSession(repo);
    repo.appendTrainingEvent({
      sessionId: 'tr-1',
      simMs: 0,
      kind: 'action',
      payload: { kind: 'action', name: 'stop(AF01)', simMs: 0 },
    });
    expect(
      repo.deleteTrainingSession({
        id: 'tr-1',
        actor: 'ky-su-1',
        role: 'engineer',
        reason: 'phiên tạo nhầm khi demo',
      }),
    ).toBe(true);
    expect(repo.getTrainingSession('tr-1')).toBeUndefined();
    expect(repo.listTrainingEvents('tr-1')).toEqual([]);
    expect(
      repo.deleteTrainingSession({ id: 'tr-1', actor: 'ky-su-1', role: 'engineer', reason: 'lại' }),
    ).toBe(false);
    const audit = repo.listAudit({ limit: 10, offset: 0 });
    const entry = audit.items.find((a) => a.action === 'training.session.deleted');
    expect(entry).toBeDefined();
    expect(JSON.stringify(entry?.detail)).toContain('phiên tạo nhầm');
  });

  it('gate probe: CHECK official=1 bắt buộc model_approved=1; aborted không mang verdict/result', () => {
    const { store } = openFresh();
    const insert = (id: string, state: string, official: number, approved: number, extra: string) =>
      store.driver
        .prepare(
          `INSERT INTO training_sessions(id,scenario_id,scenario_hash,scenario_json,trainee,created_by,created_role,state,official,model_approved,started_wall_at${extra}) VALUES (?,?,?,?,?,?,?,?,?,?,?${extra === '' ? '' : ',?'})`,
        )
        .run(
          id,
          'tr_fan_trip',
          'h',
          '{}',
          'hv',
          'gv',
          'instructor',
          state,
          official,
          approved,
          '2026-12-23',
          ...(extra === '' ? [] : ['2026-12-23']),
        );
    expect(() => insert('tr-official-chua-duyet', 'running', 1, 0, '')).toThrow();
    expect(() => insert('tr-official-da-duyet', 'running', 1, 1, '')).not.toThrow();
    expect(() =>
      store.driver
        .prepare(
          "INSERT INTO training_sessions(id,scenario_id,scenario_hash,scenario_json,trainee,created_by,created_role,state,official,model_approved,started_wall_at,ended_wall_at,verdict) VALUES ('tr-aborted-verdict','tr_fan_trip','h','{}','hv','gv','instructor','aborted',0,0,'2026-12-23','2026-12-23','pass')",
        )
        .run(),
    ).toThrow();
  });

  it('list lọc theo trainee/scenario/state', () => {
    const { repo } = openFresh();
    createSession(repo, 'tr-1');
    createSession(repo, 'tr-2');
    repo.abortTrainingSession('tr-2');
    expect(repo.listTrainingSessions({ limit: 10, offset: 0 }).total).toBe(2);
    expect(repo.listTrainingSessions({ limit: 10, offset: 0, state: 'aborted' }).total).toBe(1);
    expect(repo.listTrainingSessions({ limit: 10, offset: 0, trainee: 'ai-khac' }).total).toBe(0);
  });
});
