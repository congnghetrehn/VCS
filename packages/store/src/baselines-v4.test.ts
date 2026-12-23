// Test migration v4 + repo baseline/audit (P6.3.6 Q1–Q3,
// docs/plans/P6.3.6.md): DB v3 thật nâng v4 giữ run/gate/waiver,
// baseline khóa bất biến mọi cột, tạo+khóa+audit nguyên tử, chặn xóa
// run thuộc baseline khóa hoặc gate_run_id (permit không vượt).
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openSqlDriver } from './driver.js';
import { MIGRATIONS, migrationChecksum } from './migrations.js';
import { StoreRepo, type BaselineRecord } from './repo.js';
import { openStore, type RunStore } from './store.js';

const dirs: string[] = [];
const stores: RunStore[] = [];

function setup(): { dir: string; store: RunStore; repo: StoreRepo } {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-baselines-v4-'));
  dirs.push(dir);
  const store = openStore(dir);
  stores.push(store);
  return { dir, store, repo: new StoreRepo(store.driver) };
}

afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function baselineRec(patch: Partial<BaselineRecord> = {}): BaselineRecord {
  return {
    id: 'base-1',
    label: 'B-001',
    created: '2026-12-21T10:00:00.000Z',
    actor: 'eng',
    role: 'engineer',
    projectHash: 'ph1',
    files: [{ path: 'vcs.project.yaml', sha256: 'aa', size: 10 }],
    programId: { declared: true, programCode: 'PLC1-v3' },
    toolVersions: { vcs: '0.1.0', node: 'v22', bridge: null },
    notes: 'phát hành',
    locked: false,
    definitionHash: 'defhash1',
    gateRunId: 'run-gate',
    gateVerdict: 'pass',
    gitCommit: 'abc123',
    gitDirty: false,
    ...patch,
  };
}

function seedGateRun(repo: StoreRepo): void {
  repo.insertRun({
    id: 'run-gate', kind: 'test', started: '2026-12-21T09:00:00.000Z',
    status: 'running', actor: 'eng', role: 'engineer', source: 'live',
  });
  repo.closeRun(
    'run-gate',
    {
      ended: '2026-12-21T09:01:00.000Z', status: 'done', gateVerdict: 'pass',
      summary: { total: 1, pass: 1, fail: 0, error: 0, skip: 0, unbound: 0, notRun: 0, simMs: 1, wallMs: 1 },
    },
    [{ runId: 'run-gate', testId: 't1', status: 'PASS' }],
  );
}

describe('migration v4', () => {
  it('DB v3 thật nâng v4: run/gate/waiver/baseline cũ giữ nguyên, cột mới null', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-baselines-v3-'));
    dirs.push(dir);
    mkdirSync(join(dir, '.vcs'), { recursive: true });
    const driver = openSqlDriver(join(dir, '.vcs', 'vcs.db'));
    driver.pragma('foreign_keys', 'ON');
    for (const m of MIGRATIONS.filter((x) => x.version <= 3)) {
      driver.transaction(() => {
        driver.exec(m.sql);
        driver
          .prepare('INSERT INTO schema_migrations(version,checksum,applied_at) VALUES (?,?,?)')
          .run(m.version, migrationChecksum(m), '2026-12-21T00:00:00.000Z');
        driver.pragma('user_version', m.version);
      });
    }
    driver.prepare(
      "INSERT INTO baselines(id,label,created,actor,role,project_hash,locked) VALUES ('base-old','B-old','2026-12-20T00:00:00.000Z','eng','engineer','ph-old',1)",
    ).run();
    driver.prepare(
      "INSERT INTO runs(id,kind,started,ended,status,gate_verdict,source) VALUES ('run-old','test','2026-12-20T01:00:00.000Z','2026-12-20T01:01:00.000Z','done','waived','live')",
    ).run();
    driver.prepare(
      "INSERT INTO gate_waivers(id,scope_kind,scope_key,reason,actor,role,created,expires) VALUES ('w1','coverage','ce','lý do','eng','engineer','2026-12-20T00:00:00.000Z','2026-12-27T00:00:00.000Z')",
    ).run();
    driver.close();

    const store = openStore(dir);
    stores.push(store);
    expect(store.schemaVersion).toBe(12); // v12 P6.4.7
    const repo = new StoreRepo(store.driver);
    const old = repo.getBaseline('base-old');
    expect(old?.locked).toBe(true);
    expect(old?.definitionHash).toBeUndefined();
    expect(old?.gateRunId).toBeUndefined();
    expect(old?.gateVerdict).toBeUndefined();
    expect(repo.getRun('run-old')?.gateVerdict).toBe('waived');
    expect(repo.listWaivers()).toHaveLength(1);
    // Baseline cũ đã khóa: cột mới cũng không sửa được.
    expect(() =>
      store.driver.prepare("UPDATE baselines SET definition_hash='x' WHERE id='base-old'").run(),
    ).toThrow(/STO-E002/);
  });
});

describe('baseline tạo+khóa+audit (Q1)', () => {
  it('nguyên tử: khóa ngay, audit baseline.created, current/supersede đúng', () => {
    const { repo } = setup();
    seedGateRun(repo);
    const created = repo.createLockedBaseline(baselineRec(), {
      actor: 'eng', role: 'engineer', action: 'baseline.created',
      detail: { label: 'B-001', definitionHash: 'defhash1', gateVerdict: 'pass' },
    });
    expect(created.locked).toBe(true);
    expect(created.definitionHash).toBe('defhash1');
    expect(created.gateRunId).toBe('run-gate');
    expect(created.gitDirty).toBe(false);
    expect(repo.currentBaseline()?.id).toBe('base-1');
    expect(repo.getBaselineByLabel('B-001')?.id).toBe('base-1');
    const audit = repo.listAudit({ limit: 10, offset: 0, action: 'baseline.created' });
    expect(audit.total).toBe(1);
    expect(audit.items[0]?.entity).toBe('base-1');

    const next = repo.createLockedBaseline(
      baselineRec({ id: 'base-2', label: 'B-002', created: '2026-12-21T11:00:00.000Z', supersedesId: 'base-1', definitionHash: 'defhash2' }),
      { actor: 'eng', role: 'engineer', action: 'baseline.created', detail: { label: 'B-002' } },
    );
    expect(next.supersedesId).toBe('base-1');
    expect(repo.currentBaseline()?.id).toBe('base-2');
    expect(repo.listBaselines()).toHaveLength(2);
  });

  it('audit lỗi giữa giao dịch → rollback, không còn nháp chưa khóa', () => {
    const { repo } = setup();
    seedGateRun(repo);
    expect(() =>
      repo.createLockedBaseline(baselineRec(), {
        // role lạ vi phạm CHECK/parse khi ghi audit? audit_log không
        // CHECK role — dùng detail vòng tròn để JSON.stringify ném.
        actor: 'eng', role: 'engineer', action: 'baseline.created',
        detail: (() => { const o: Record<string, unknown> = {}; o['self'] = o; return o; })(),
      }),
    ).toThrow();
    expect(repo.getBaseline('base-1')).toBeUndefined();
    expect(repo.listAudit({ limit: 10, offset: 0 }).total).toBe(0);
  });

  it('baseline khóa: UPDATE/DELETE mọi cột STO-E002; khóa kèm đổi cột mới bị chặn', () => {
    const { repo, store } = setup();
    seedGateRun(repo);
    repo.createLockedBaseline(baselineRec(), {
      actor: 'eng', role: 'engineer', action: 'baseline.created',
    });
    for (const sql of [
      "UPDATE baselines SET label='x' WHERE id='base-1'",
      "UPDATE baselines SET definition_hash='x' WHERE id='base-1'",
      "UPDATE baselines SET gate_verdict='warn' WHERE id='base-1'",
      "UPDATE baselines SET git_commit='x' WHERE id='base-1'",
      "UPDATE baselines SET locked=0 WHERE id='base-1'",
      "DELETE FROM baselines WHERE id='base-1'",
    ]) {
      expect(() => store.driver.prepare(sql).run(), sql).toThrow(/STO-E002/);
    }
    // Nháp chưa khóa (đường cũ): khóa kèm đổi definition_hash bị trigger chặn.
    repo.insertBaseline(baselineRec({ id: 'base-draft', label: 'B-draft' }));
    expect(() =>
      store.driver.prepare("UPDATE baselines SET locked=1, definition_hash='lén' WHERE id='base-draft'").run(),
    ).toThrow(/STO-E002/);
    repo.lockBaseline('base-draft');
    expect(repo.getBaseline('base-draft')?.locked).toBe(true);
  });
});

describe('chặn xóa run baseline/gate (Q2 đóng nợ P6.3.5)', () => {
  it('gate_run_id và baseline_id khóa đều chặn; permit tay không vượt trigger', () => {
    const { repo, store } = setup();
    seedGateRun(repo);
    repo.createLockedBaseline(baselineRec(), {
      actor: 'eng', role: 'engineer', action: 'baseline.created',
    });
    expect(() => repo.deleteRun('run-gate', 'eng', 'engineer')).toThrow(/STO-E002.*gate run/);
    expect(repo.getRun('run-gate')).toBeDefined();
    // Permit ghi tay + DELETE trực tiếp vẫn bị trigger v4 chặn.
    store.driver.prepare(
      "INSERT INTO run_delete_permits(run_id,actor,at) VALUES ('run-gate','x','2026-12-21T12:00:00.000Z')",
    ).run();
    expect(() => store.driver.prepare("DELETE FROM runs WHERE id='run-gate'").run()).toThrow(/STO-E002/);
    store.driver.prepare("DELETE FROM run_delete_permits WHERE run_id='run-gate'").run();

    repo.insertRun({
      id: 'run-attached', kind: 'test', baselineId: 'base-1',
      started: '2026-12-21T10:30:00.000Z', status: 'running',
    });
    repo.closeRun('run-attached', { ended: '2026-12-21T10:31:00.000Z', status: 'done' });
    expect(() => repo.deleteRun('run-attached', 'eng', 'engineer')).toThrow(/STO-E002/);
    expect(repo.listRunsByBaseline('base-1').map((r) => r.id)).toEqual(['run-attached']);
    expect(repo.listRuns({ baselineId: 'base-1' }).total).toBe(1);
  });
});

describe('audit lọc actor/from/to (Q3)', () => {
  it('lọc kết hợp action/entity/actor/khoảng thời gian', () => {
    const { repo } = setup();
    repo.appendAudit({ actor: 'eng', role: 'engineer', action: 'baseline.created', entity: 'b1', at: '2026-12-21T10:00:00.000Z' });
    repo.appendAudit({ actor: 'wit', role: 'witness', action: 'audit.exported', entity: 'audit', at: '2026-12-21T11:00:00.000Z' });
    repo.appendAudit({ actor: 'eng', role: 'engineer', action: 'audit.exported', entity: 'audit', at: '2026-12-21T12:00:00.000Z' });
    expect(repo.listAudit({ limit: 10, offset: 0, actor: 'eng' }).total).toBe(2);
    expect(repo.listAudit({ limit: 10, offset: 0, action: 'audit.exported', actor: 'eng' }).total).toBe(1);
    expect(repo.listAudit({ limit: 10, offset: 0, from: '2026-12-21T10:30:00.000Z', to: '2026-12-21T11:30:00.000Z' }).total).toBe(1);
    expect(repo.listAudit({ limit: 10, offset: 0, entity: 'b1' }).items[0]?.actor).toBe('eng');
  });
});
