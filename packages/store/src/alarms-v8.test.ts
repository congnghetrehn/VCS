// Test migration v8 alarms_history (P6.4.1 Q2=A): nâng cấp DB v7 giữ
// dữ liệu, append/list lọc, trigger chặn UPDATE/DELETE trực tiếp.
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

describe('migration v8 alarms_history', () => {
  it('DB v7 thật nâng v8 giữ audit cũ; append/list + trigger chỉ-thêm', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-alarms-v8-'));
    dirs.push(dir);
    mkdirSync(join(dir, '.vcs'), { recursive: true });
    const driver = openSqlDriver(join(dir, '.vcs', 'vcs.db'));
    driver.pragma('foreign_keys', 'ON');
    for (const m of MIGRATIONS.filter((x) => x.version <= 7)) {
      if (m.foreignKeysOff === true) driver.pragma('foreign_keys', 'OFF');
      driver.transaction(() => {
        driver.exec(m.sql);
        driver
          .prepare('INSERT INTO schema_migrations(version,checksum,applied_at) VALUES (?,?,?)')
          .run(m.version, migrationChecksum(m), '2026-12-22T00:00:00.000Z');
        driver.pragma('user_version', m.version);
      });
      if (m.foreignKeysOff === true) driver.pragma('foreign_keys', 'ON');
    }
    driver
      .prepare("INSERT INTO audit_log(at,actor,role,action,entity) VALUES ('2026-12-22','e','engineer','x','y')")
      .run();
    driver.close();

    const store = openStore(dir);
    stores.push(store);
    expect(store.schemaVersion).toBe(12); // v12 P6.4.7
    const repo = new StoreRepo(store.driver);
    expect(repo.listAudit({ limit: 10, offset: 0 }).total).toBe(1);

    repo.appendAlarmHistory({
      alarmId: 'ALM_TEMP_H', kind: 'activated', fromState: 'normal',
      toState: 'active-unack', simMs: 10000, value: 96.5,
    });
    repo.appendAlarmHistory({
      alarmId: 'ALM_TEMP_H', kind: 'acknowledged', fromState: 'active-unack',
      toState: 'active-ack', simMs: 12000, actor: 'w1', role: 'witness',
    });
    repo.appendAlarmHistory({
      alarmId: 'ALM_FN', kind: 'activated', fromState: 'normal',
      toState: 'active-unack', simMs: 13000, value: true,
    });
    const page = repo.listAlarmHistory({ limit: 10, offset: 0, alarmId: 'ALM_TEMP_H' });
    expect(page.total).toBe(2);
    expect(page.items.map((i) => i.kind)).toEqual(['acknowledged', 'activated']);
    expect(page.items[1]?.value).toBe(96.5);
    expect(repo.listAlarmHistory({ limit: 10, offset: 0, simFromMs: 12000 }).total).toBe(2);

    expect(() =>
      store.driver.prepare("UPDATE alarms_history SET kind='cleared' WHERE id=1").run(),
    ).toThrow(/STO-E002/);
    expect(() => store.driver.prepare('DELETE FROM alarms_history WHERE id=1').run()).toThrow(
      /STO-E002/,
    );
    expect(repo.listAlarmHistory({ limit: 10, offset: 0 }).total).toBe(3);
  });
});
