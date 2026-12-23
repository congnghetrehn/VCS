// Test migration v9 operator_actions (P6.4.3 Q2=A): nâng DB v8 giữ
// dữ liệu, append/list lọc, trigger chặn UPDATE/DELETE trực tiếp,
// xóa tường minh qua permit + audit cùng transaction.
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

describe('migration v9 operator_actions', () => {
  it('DB v8 nâng v9 giữ audit/alarm; append/list + trigger + xóa permit/audit', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-operator-v9-'));
    dirs.push(dir);
    mkdirSync(join(dir, '.vcs'), { recursive: true });
    const driver = openSqlDriver(join(dir, '.vcs', 'vcs.db'));
    driver.pragma('foreign_keys', 'ON');
    for (const m of MIGRATIONS.filter((x) => x.version <= 8)) {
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
      .prepare("INSERT INTO audit_log(at,actor,role,action,entity) VALUES ('2026-12-23','e','engineer','x','y')")
      .run();
    driver
      .prepare(
        "INSERT INTO alarms_history(alarm_id,kind,from_state,to_state,sim_ms,wall_at) VALUES ('A1','activated','normal','active-unack',100,'2026-12-23')",
      )
      .run();
    driver.close();

    const store = openStore(dir);
    stores.push(store);
    expect(store.schemaVersion).toBe(12); // v12 P6.4.7
    const repo = new StoreRepo(store.driver);
    expect(repo.listAudit({ limit: 10, offset: 0 }).total).toBe(1);
    expect(repo.listAlarmHistory({ limit: 10, offset: 0 }).total).toBe(1);

    repo.appendOperatorAction({
      actor: 'trainee-1', role: 'trainee', kind: 'tag.momentary.press',
      tag: 'START_PB', value: true, screenId: 'overview', simMs: 1200,
      wallAt: '2026-12-23T01:00:00.000Z',
    });
    repo.appendOperatorAction({
      actor: 'trainee-1', role: 'trainee', kind: 'tag.momentary.release',
      tag: 'START_PB', value: false, screenId: 'overview', simMs: 1500,
      wallAt: '2026-12-23T01:00:01.000Z',
    });
    repo.appendOperatorAction({
      actor: 'eng-1', role: 'engineer', kind: 'tag.write',
      tag: 'SETPOINT', value: 42.5, simMs: 2000, wallAt: '2026-12-23T02:00:00.000Z',
    });
    const page = repo.listOperatorActions({ limit: 10, offset: 0, actor: 'trainee-1' });
    expect(page.total).toBe(2);
    expect(page.items.map((i) => i.kind)).toEqual(['tag.momentary.release', 'tag.momentary.press']);
    expect(page.items[1]).toMatchObject({ tag: 'START_PB', value: true, screenId: 'overview', simMs: 1200 });
    expect(repo.listOperatorActions({ limit: 10, offset: 0, tag: 'SETPOINT' }).items[0]?.value).toBe(42.5);

    // Trigger: UPDATE tuyệt đối, DELETE trực tiếp không permit.
    expect(() =>
      store.driver.prepare("UPDATE operator_actions SET tag='X' WHERE id=1").run(),
    ).toThrow(/STO-E002/);
    expect(() => store.driver.prepare('DELETE FROM operator_actions WHERE id=1').run()).toThrow(/STO-E002/);
    expect(repo.listOperatorActions({ limit: 10, offset: 0 }).total).toBe(3);

    // Xóa không mốc → lỗi, không mất hàng.
    expect(() =>
      repo.deleteOperatorActions({ actor: 'eng-1', role: 'engineer', reason: 'dọn' }),
    ).toThrow(/STO-E002/);
    expect(repo.listOperatorActions({ limit: 10, offset: 0 }).total).toBe(3);

    // Xóa tường minh trước id 3: mất 2 hàng trainee, audit ghi đủ,
    // permit tiêu hủy (DELETE trực tiếp sau đó vẫn bị chặn).
    const deleted = repo.deleteOperatorActions({
      actor: 'eng-1', role: 'engineer', reason: 'hết đợt FAT', beforeId: 3,
    });
    expect(deleted).toBe(2);
    expect(repo.listOperatorActions({ limit: 10, offset: 0 }).total).toBe(1);
    const audit = repo.listAudit({ limit: 10, offset: 0, action: 'hmi.operator_log.deleted' });
    expect(audit.total).toBe(1);
    expect(audit.items[0]?.detail).toMatchObject({ deleted: 2, reason: 'hết đợt FAT', beforeId: 3 });
    expect(() => store.driver.prepare('DELETE FROM operator_actions WHERE id=3').run()).toThrow(/STO-E002/);
  });
});
