// Test migration v12 training instructor/checkpoint/debrief
// (P6.4.7 Q2/Q3=A): nâng DB v11 giữ phiên/sự kiện, commands/
// checkpoints/comments/debriefs/origins append-only (trigger chặn
// UPDATE/DELETE trực tiếp), khử trùng commandId, xóa checkpoint/
// debrief qua permit + audit, xóa phiên kéo hàng con.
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
  const dir = mkdtempSync(join(tmpdir(), 'vcs-training-v12-'));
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
    trainee: 'hv1',
    createdBy: 'gv1',
    createdRole: 'instructor',
    official: false,
    modelApproved: false,
  });
}

function seedChildren(repo: StoreRepo): void {
  repo.appendTrainingCommand({
    id: 'cmd-1',
    sessionId: 'tr-1',
    commandId: 'c1',
    kind: 'message',
    simMs: 1000,
    actor: 'gv1',
    role: 'instructor',
    payload: { text: 'Bình tĩnh' },
    payloadHash: 'h1',
  });
  repo.createTrainingCheckpoint({
    id: 'cp-1',
    sessionId: 'tr-1',
    label: 'trước trip',
    simMs: 2000,
    snapshot: { format: 'vcs-sim-snapshot', simTimeMs: 2000 },
    scenarioHash: 'a'.repeat(64),
    eventsHash: 'b'.repeat(64),
    eventCount: 3,
    liveScore: { percent: 50 },
    checkpointHash: 'c'.repeat(64),
    createdBy: 'gv1',
    createdRole: 'instructor',
  });
  repo.appendTrainingComment({
    id: 'cm-1',
    sessionId: 'tr-1',
    author: 'gv1',
    role: 'instructor',
    body: 'Tốt',
  });
  repo.createTrainingDebrief({
    id: 'db-1',
    sessionId: 'tr-1',
    payload: { verdict: 'pass' },
    payloadHash: 'd'.repeat(64),
    html: '<html>debrief</html>',
    htmlHash: 'e'.repeat(64),
    resultHash: 'f'.repeat(64),
    eventsHash: 'b'.repeat(64),
    commentsCount: 1,
    generatedBy: 'gv1',
    generatedRole: 'instructor',
  });
}

describe('migration v12 training instructor/checkpoint/debrief', () => {
  it('DB v11 nâng v12 giữ phiên + sự kiện cũ', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-training-v11-'));
    dirs.push(dir);
    mkdirSync(join(dir, '.vcs'), { recursive: true });
    const driver = openSqlDriver(join(dir, '.vcs', 'vcs.db'));
    driver.pragma('foreign_keys', 'ON');
    for (const m of MIGRATIONS.filter((x) => x.version <= 11)) {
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
        `INSERT INTO training_sessions(id,scenario_id,scenario_hash,scenario_json,trainee,created_by,created_role,state,official,model_approved,started_wall_at)
         VALUES ('tr-old','tr_fan_trip','${'a'.repeat(64)}','{"id":"tr_fan_trip"}','hv1','gv1','instructor','running',0,0,'2026-12-23')`,
      )
      .run();
    driver
      .prepare(
        `INSERT INTO training_events(session_id,seq,event_id,sim_ms,kind,payload_json,wall_at)
         VALUES ('tr-old',0,'e1',1000,'action','{"kind":"action","name":"stop(AF01)","simMs":1000}','2026-12-23')`,
      )
      .run();
    driver.close();

    const store = openStore(dir);
    stores.push(store);
    expect(store.schemaVersion).toBe(12);
    const repo = new StoreRepo(store.driver);
    expect(repo.getTrainingSession('tr-old')?.state).toBe('running');
    expect(repo.listTrainingEvents('tr-old')).toHaveLength(1);
    expect(repo.listTrainingCommands('tr-old')).toEqual([]);
    expect(repo.listTrainingCheckpoints('tr-old')).toEqual([]);
  });

  it('command khử trùng commandId trong phiên, khác phiên không đụng', () => {
    const { repo } = openFresh();
    createSession(repo);
    createSession(repo, 'tr-2');
    const input = {
      id: 'cmd-1',
      sessionId: 'tr-1',
      commandId: 'inject-1',
      kind: 'fault.inject' as const,
      simMs: 120_000,
      actor: 'gv1',
      role: 'instructor' as const,
      payload: { equipment: 'FN01', fault: 'overload' },
      payloadHash: 'h-inject',
    };
    expect(repo.appendTrainingCommand(input).inserted).toBe(true);
    const dup = repo.appendTrainingCommand({ ...input, id: 'cmd-2' });
    expect(dup.inserted).toBe(false);
    expect(dup.record.id).toBe('cmd-1');
    expect(repo.listTrainingCommands('tr-1')).toHaveLength(1);
    expect(
      repo.appendTrainingCommand({ ...input, id: 'cmd-3', sessionId: 'tr-2' }).inserted,
    ).toBe(true);
  });

  it('trigger chặn UPDATE/DELETE trực tiếp mọi bảng v12', () => {
    const { store, repo } = openFresh();
    createSession(repo);
    seedChildren(repo);
    createSession(repo, 'tr-branch');
    repo.setTrainingSessionOrigin({
      sessionId: 'tr-branch',
      parentSessionId: 'tr-1',
      checkpointId: 'cp-1',
    });
    expect(repo.getTrainingSessionOrigin('tr-branch')?.parentSessionId).toBe('tr-1');
    for (const sql of [
      "UPDATE training_commands SET sim_ms=9 WHERE id='cmd-1'",
      "DELETE FROM training_commands WHERE id='cmd-1'",
      "UPDATE training_checkpoints SET label='x' WHERE id='cp-1'",
      "DELETE FROM training_checkpoints WHERE id='cp-1'",
      "UPDATE training_comments SET body='x' WHERE id='cm-1'",
      "DELETE FROM training_comments WHERE id='cm-1'",
      "UPDATE training_debriefs SET html='x' WHERE id='db-1'",
      "DELETE FROM training_debriefs WHERE id='db-1'",
      "UPDATE training_session_origins SET checkpoint_id='x' WHERE session_id='tr-branch'",
      "DELETE FROM training_session_origins WHERE session_id='tr-branch'",
    ]) {
      expect(() => store.driver.prepare(sql).run(), sql).toThrow(/STO-E002/);
    }
    expect(repo.listTrainingCommands('tr-1')).toHaveLength(1);
    expect(repo.listTrainingCheckpoints('tr-1')).toHaveLength(1);
    expect(repo.listTrainingComments('tr-1')).toHaveLength(1);
    expect(repo.listTrainingDebriefs('tr-1')).toHaveLength(1);
  });

  it('xóa checkpoint/debrief qua permit + audit; không tồn tại trả false', () => {
    const { repo } = openFresh();
    createSession(repo);
    seedChildren(repo);
    expect(
      repo.deleteTrainingCheckpoint({
        id: 'cp-1',
        actor: 'eng1',
        role: 'engineer',
        reason: 'checkpoint thử nghiệm',
      }),
    ).toBe(true);
    expect(repo.getTrainingCheckpoint('cp-1')).toBeUndefined();
    expect(
      repo.deleteTrainingDebrief({
        id: 'db-1',
        actor: 'eng1',
        role: 'engineer',
        reason: 'sinh nhầm phiên',
      }),
    ).toBe(true);
    expect(repo.getTrainingDebrief('db-1')).toBeUndefined();
    expect(
      repo.deleteTrainingCheckpoint({
        id: 'cp-1',
        actor: 'eng1',
        role: 'engineer',
        reason: 'lại',
      }),
    ).toBe(false);
    const audit = repo.listAudit({ limit: 10, offset: 0 });
    const actions = audit.items.map((a) => a.action);
    expect(actions).toContain('training.checkpoint.deleted');
    expect(actions).toContain('training.debrief.deleted');
    // permit đã tiêu hủy: DELETE trực tiếp vẫn bị chặn
    expect(repo.listTrainingCommands('tr-1')).toHaveLength(1);
  });

  it('xóa phiên kéo hàng con v12 cùng transaction, origin nhánh khác giữ vết', () => {
    const { repo } = openFresh();
    createSession(repo);
    seedChildren(repo);
    createSession(repo, 'tr-branch');
    repo.setTrainingSessionOrigin({
      sessionId: 'tr-branch',
      parentSessionId: 'tr-1',
      checkpointId: 'cp-1',
    });
    expect(
      repo.deleteTrainingSession({
        id: 'tr-1',
        actor: 'eng1',
        role: 'engineer',
        reason: 'phiên thử',
      }),
    ).toBe(true);
    expect(repo.getTrainingSession('tr-1')).toBeUndefined();
    expect(repo.listTrainingCommands('tr-1')).toEqual([]);
    expect(repo.listTrainingCheckpoints('tr-1')).toEqual([]);
    expect(repo.listTrainingComments('tr-1')).toEqual([]);
    expect(repo.listTrainingDebriefs('tr-1')).toEqual([]);
    // origin của phiên nhánh vẫn trỏ id cha đã xóa (vết liên kết)
    expect(repo.getTrainingSessionOrigin('tr-branch')?.parentSessionId).toBe('tr-1');
  });
  it('gate probe: danh sách v12 theo thứ tự chèn, không đảo bởi wall_at cùng ms + id ngẫu nhiên', () => {
    const { repo } = openFresh();
    createSession(repo);
    const wallAt = '2026-12-23T00:00:00.000Z';
    // id chèn trước lớn hơn id chèn sau: ORDER BY wall_at,id sẽ đảo
    // freeze/unfreeze và bản debrief mới nhất.
    repo.appendTrainingCommand({
      id: 'cmd-zzz', sessionId: 'tr-1', commandId: 'freeze-1', kind: 'freeze',
      simMs: 1000, actor: 'gv1', role: 'instructor', payload: {}, payloadHash: 'h1', wallAt,
    });
    repo.appendTrainingCommand({
      id: 'cmd-aaa', sessionId: 'tr-1', commandId: 'unfreeze-1', kind: 'unfreeze',
      simMs: 2000, actor: 'gv1', role: 'instructor', payload: {}, payloadHash: 'h2', wallAt,
    });
    expect(repo.listTrainingCommands('tr-1').map((c) => c.kind)).toEqual(['freeze', 'unfreeze']);
    repo.createTrainingDebrief({
      id: 'db-zzz', sessionId: 'tr-1', payload: {}, payloadHash: 'd1', html: '<html>1</html>',
      htmlHash: 'e1', resultHash: 'f1', eventsHash: 'b1', commentsCount: 0,
      generatedBy: 'gv1', generatedRole: 'instructor', wallAt,
    });
    repo.createTrainingDebrief({
      id: 'db-aaa', sessionId: 'tr-1', payload: {}, payloadHash: 'd2', html: '<html>2</html>',
      htmlHash: 'e2', resultHash: 'f2', eventsHash: 'b2', commentsCount: 1,
      generatedBy: 'gv1', generatedRole: 'instructor', wallAt,
    });
    expect(repo.listTrainingDebriefs('tr-1').map((d) => d.id)).toEqual(['db-zzz', 'db-aaa']);
    repo.appendTrainingComment({
      id: 'cm-zzz', sessionId: 'tr-1', author: 'gv1', role: 'instructor', body: 'trước', wallAt,
    });
    repo.appendTrainingComment({
      id: 'cm-aaa', sessionId: 'tr-1', author: 'gv1', role: 'instructor', body: 'sau', wallAt,
    });
    expect(repo.listTrainingComments('tr-1').map((c) => c.body)).toEqual(['trước', 'sau']);
  });

});
