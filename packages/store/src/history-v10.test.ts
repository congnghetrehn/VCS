// Test migration v10 history trend (P6.4.4 Q2=A): nâng DB v9 giữ
// dữ liệu, epoch/mẫu/truy vấn neo, trigger chặn UPDATE/DELETE trực
// tiếp, xóa tường minh beforeEpoch/beforeSimMs/retention + audit.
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
  const dir = mkdtempSync(join(tmpdir(), 'vcs-history-v10-'));
  dirs.push(dir);
  const store = openStore(dir);
  stores.push(store);
  return { store, repo: new StoreRepo(store.driver) };
}

describe('migration v10 history_samples', () => {
  it('DB v9 nâng v10 giữ audit/operator; epoch + mẫu tính tay + neo truy vấn', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-history-v9-'));
    dirs.push(dir);
    mkdirSync(join(dir, '.vcs'), { recursive: true });
    const driver = openSqlDriver(join(dir, '.vcs', 'vcs.db'));
    driver.pragma('foreign_keys', 'ON');
    for (const m of MIGRATIONS.filter((x) => x.version <= 9)) {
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
    expect(repo.latestHistoryEpoch()).toBeNull();
    expect(repo.historyStats()).toEqual({
      totalSamples: 0, latestEpoch: null, minSimMs: null, maxSimMs: null,
    });

    const epoch = repo.openHistoryEpoch('open', '2026-12-23T01:00:00.000Z');
    expect(epoch).toBe(1);
    // Ví dụ tính tay plan P6.4.4 mục 4.
    repo.appendHistorySamples({ epoch, simMs: 0, samples: [{ tag: 'M01_RUN', value: 0 }, { tag: 'TT01_PV', value: 20 }] });
    repo.appendHistorySamples({ epoch, simMs: 1000, samples: [{ tag: 'TT01_PV', value: 20.5 }] });
    repo.appendHistorySamples({ epoch, simMs: 2000, samples: [{ tag: 'M01_RUN', value: 1 }, { tag: 'TT01_PV', value: 21 }] });
    repo.appendHistorySamples({ epoch, simMs: 3000, samples: [{ tag: 'M01_RUN', value: 0 }] });

    const [run, pv] = repo.queryHistory({ epoch, tags: ['M01_RUN', 'TT01_PV'], fromMs: 1500, toMs: 3000 });
    expect(run?.anchor).toEqual({ t: 0, v: 0 });
    expect(run?.points).toEqual([{ t: 2000, v: 1 }, { t: 3000, v: 0 }]);
    expect(run?.totalInRange).toBe(2);
    expect(pv?.anchor).toEqual({ t: 1000, v: 20.5 });
    expect(repo.historyStats()).toEqual({
      totalSamples: 6, latestEpoch: 1, minSimMs: 0, maxSimMs: 3000,
    });

    // Trùng khóa không ghi đè; trigger chặn UPDATE/DELETE trực tiếp.
    expect(() =>
      repo.appendHistorySamples({ epoch, simMs: 0, samples: [{ tag: 'M01_RUN', value: 1 }] }),
    ).toThrow();
    expect(repo.queryHistory({ epoch, tags: ['M01_RUN'], fromMs: 0, toMs: 0 })[0]?.points)
      .toEqual([{ t: 0, v: 0 }]);
    expect(() =>
      store.driver.prepare('UPDATE history_samples SET value=9 WHERE epoch=1').run(),
    ).toThrow(/STO-E002/);
    expect(() => store.driver.prepare('DELETE FROM history_samples WHERE epoch=1').run())
      .toThrow(/STO-E002/);
    expect(() => store.driver.prepare('DELETE FROM history_epochs WHERE epoch=1').run())
      .toThrow(/STO-E002/);
  });

  it('xóa tường minh: không tiêu chí/retention rỗng lỗi; beforeSimMs + retention + beforeEpoch kèm audit', () => {
    const { store, repo } = openFresh();
    const e1 = repo.openHistoryEpoch('open');
    for (let i = 0; i <= 10; i += 1) {
      repo.appendHistorySamples({ epoch: e1, simMs: i * 1000, samples: [{ tag: 'A', value: i }] });
    }
    const e2 = repo.openHistoryEpoch('reset');
    repo.appendHistorySamples({ epoch: e2, simMs: 0, samples: [{ tag: 'A', value: 100 }] });
    repo.appendHistorySamples({ epoch: e2, simMs: 5000, samples: [{ tag: 'A', value: 101 }] });

    expect(() => repo.deleteHistory({ actor: 'e', role: 'engineer', reason: 'dọn' }))
      .toThrow(/STO-E002/);
    expect(() =>
      repo.deleteHistory({
        actor: 'e', role: 'engineer', reason: 'dọn',
        retention: { maxAgeMs: null, maxPointsPerTag: null },
      }),
    ).toThrow(/STO-E002/);
    expect(repo.historyStats().totalSamples).toBe(13);

    // retention maxPointsPerTag=3: epoch1 giữ 8000/9000/10000 (xóa 8),
    // epoch2 có 2 điểm giữ nguyên.
    expect(
      repo.deleteHistory({
        actor: 'e', role: 'engineer', reason: 'retention',
        retention: { maxAgeMs: null, maxPointsPerTag: 3 },
      }),
    ).toBe(8);
    expect(
      repo.queryHistory({ epoch: e1, tags: ['A'], fromMs: 0, toMs: 20_000 })[0]?.points
        .map((p) => p.t),
    ).toEqual([8000, 9000, 10_000]);

    // retention maxAgeMs=2000 theo từng epoch: e2 (max 5000) xóa sim<3000 → 1;
    // e1 (max 10000, điểm 8000..10000) không mất điểm nào.
    expect(
      repo.deleteHistory({
        actor: 'e', role: 'engineer', reason: 'retention tuổi',
        retention: { maxAgeMs: 2000, maxPointsPerTag: null },
      }),
    ).toBe(1);

    // beforeSimMs epoch chỉ định + beforeEpoch.
    expect(
      repo.deleteHistory({
        actor: 'e', role: 'engineer', reason: 'mốc', epoch: e1, beforeSimMs: 10_000,
      }),
    ).toBe(2);
    expect(
      repo.deleteHistory({ actor: 'e', role: 'engineer', reason: 'epoch cũ', beforeEpoch: e2 }),
    ).toBe(1);
    expect(repo.historyStats().totalSamples).toBe(1);
    expect(repo.listHistoryEpochs().map((e) => e.reason)).toEqual(['open', 'reset']);
    const audit = repo.listAudit({ limit: 10, offset: 0, action: 'hmi.history.deleted' });
    expect(audit.total).toBe(4);
    // Permit đã tiêu hủy: DELETE trực tiếp vẫn bị chặn.
    expect(() => store.driver.prepare('DELETE FROM history_samples').run()).toThrow(/STO-E002/);
  });
  it('gate P6.4.4: maxAge xóa cả epoch cũ, Inf bị từ chối, rawLimit stride/earliest', () => {
    const { repo } = openFresh();
    const e1 = repo.openHistoryEpoch('open');
    for (let i = 0; i <= 10; i += 1) {
      repo.appendHistorySamples({ epoch: e1, simMs: i * 1000, samples: [{ tag: 'A', value: i }] });
    }
    const e2 = repo.openHistoryEpoch('reset');
    for (let i = 0; i <= 10; i += 1) {
      repo.appendHistorySamples({ epoch: e2, simMs: i * 1000, samples: [{ tag: 'A', value: i }] });
    }
    // maxAge 5000: mỗi epoch xóa sim<5000 (5 điểm/epoch).
    expect(
      repo.deleteHistory({
        actor: 'e', role: 'engineer', reason: 'retention tuổi mọi epoch',
        retention: { maxAgeMs: 5000, maxPointsPerTag: null },
      }),
    ).toBe(10);
    expect(repo.historyStats().totalSamples).toBe(12);
    expect(() =>
      repo.appendHistorySamples({
        epoch: e2, simMs: 20_000, samples: [{ tag: 'A', value: Number.POSITIVE_INFINITY }],
      }),
    ).toThrow(/không hữu hạn/);
    const stride = repo.queryHistory({
      epoch: e2, tags: ['A'], fromMs: 0, toMs: 20_000,
      rawLimit: { kind: 'stride', max: 3 },
    })[0];
    expect(stride?.totalInRange).toBe(6);
    expect(stride?.rawTruncated).toBe(true);
    expect(stride?.points.map((pt) => pt.t)).toEqual([5000, 7000, 9000, 10_000]);
    const earliest = repo.queryHistory({
      epoch: e2, tags: ['A'], fromMs: 0, toMs: 20_000,
      rawLimit: { kind: 'earliest', max: 2 },
    })[0];
    expect(earliest?.points.map((pt) => pt.t)).toEqual([5000, 6000]);
    expect(earliest?.totalInRange).toBe(6);
  });
});
