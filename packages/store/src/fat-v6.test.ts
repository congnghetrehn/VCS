// Test migration v6 + repo witness/signatures (P6.3.8 Q2–Q3,
// docs/plans/P6.3.8.md): DB v5 thật nâng v6 giữ dữ liệu cũ,
// witness confirmation chỉ-thêm, chữ ký lite content_hash/
// statement_version, phiên signed/closed bất biến ở tầng DB.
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
  const dir = mkdtempSync(join(tmpdir(), 'vcs-fat-v6-'));
  dirs.push(dir);
  const store = openStore(dir);
  stores.push(store);
  return { store, repo: new StoreRepo(store.driver) };
}

afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('migration v6', () => {
  it('DB v5 thật nâng v6: session/result/punch/deviation cũ giữ, cột ký mới null', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-fat-v5old-'));
    dirs.push(dir);
    mkdirSync(join(dir, '.vcs'), { recursive: true });
    const driver = openSqlDriver(join(dir, '.vcs', 'vcs.db'));
    driver.pragma('foreign_keys', 'ON');
    for (const m of MIGRATIONS.filter((x) => x.version <= 5)) {
      driver.transaction(() => {
        driver.exec(m.sql);
        driver
          .prepare('INSERT INTO schema_migrations(version,checksum,applied_at) VALUES (?,?,?)')
          .run(m.version, migrationChecksum(m), '2026-12-21T00:00:00.000Z');
        driver.pragma('user_version', m.version);
      });
    }
    driver.prepare(
      "INSERT INTO fat_sessions(id,procedure_id,kind,state) VALUES ('s-old','FAT-1','fat','completed')",
    ).run();
    driver.prepare(
      "INSERT INTO fat_results(id,session_id,step_id,status,by_name,by_role,at) VALUES ('r-old','s-old','1.1','pass','An','engineer','2026-12-21')",
    ).run();
    driver.prepare(
      "INSERT INTO signatures(id,session_id,name,role,at,statement,hash) VALUES ('sig-old','s-old','An','engineer','2026-12-21','stmt','h-old')",
    ).run();
    driver.close();

    const store = openStore(dir);
    stores.push(store);
    const repo = new StoreRepo(store.driver);
    expect(store.schemaVersion).toBe(12); // v12 P6.4.7
    expect(repo.getFatSession('s-old')).toMatchObject({ state: 'completed' });
    expect(repo.listFatResults('s-old')[0]).toMatchObject({ id: 'r-old' });
    const sig = repo.listSignatures('s-old')[0];
    expect(sig).toMatchObject({ id: 'sig-old', hash: 'h-old' });
    expect(sig?.contentHash).toBeUndefined();
    expect(sig?.statementVersion).toBeUndefined();
    expect(repo.listFatWitnessConfirmations('s-old')).toEqual([]);
  });

  it('witness confirmation chỉ-thêm: rút supersedes, cấm UPDATE/DELETE', () => {
    const { store, repo } = setup();
    repo.insertFatSession({ id: 's1', procedureId: 'FAT-1', kind: 'fat', state: 'running' });
    repo.insertFatResult({
      id: 'r1', sessionId: 's1', stepId: '1.1', status: 'pass',
      byName: 'eng', byRole: 'engineer', at: '2026-12-21T01:00:00.000Z',
    });
    repo.insertFatWitnessConfirmation({
      id: 'w1', sessionId: 's1', stepId: '1.1', resultId: 'r1',
      decision: 'confirmed', byName: 'Lan', byRole: 'witness',
      at: '2026-12-21T02:00:00.000Z',
    });
    repo.insertFatWitnessConfirmation({
      id: 'w2', sessionId: 's1', stepId: '1.1', resultId: 'r1',
      decision: 'withdrawn', reason: 'chưa xem evidence', byName: 'Lan',
      byRole: 'witness', at: '2026-12-21T03:00:00.000Z', supersedesId: 'w1',
    });
    expect(repo.listFatWitnessConfirmations('s1')).toHaveLength(2);
    expect(repo.currentFatWitnessConfirmations('s1').map((c) => c.id)).toEqual(['w2']);
    expect(repo.getFatWitnessConfirmation('w2')).toMatchObject({
      decision: 'withdrawn', reason: 'chưa xem evidence', supersedesId: 'w1',
    });
    expect(() =>
      store.driver.prepare("UPDATE fat_witness_confirmations SET decision='confirmed' WHERE id='w2'").run(),
    ).toThrow(/STO-E002/);
    expect(() =>
      store.driver.prepare("DELETE FROM fat_witness_confirmations WHERE id='w1'").run(),
    ).toThrow(/STO-E002/);
  });

  it('chữ ký lite lưu content_hash/statement_version; signed bất biến tầng DB', () => {
    const { store, repo } = setup();
    repo.insertFatSession({ id: 's1', procedureId: 'FAT-1', kind: 'fat', state: 'completed' });
    repo.insertSignature({
      id: 'sig1', sessionId: 's1', name: 'Tiến', role: 'engineer',
      at: '2026-12-21T04:00:00.000Z', statement: 'stmt v1', hash: 'h1',
      contentHash: 'c'.repeat(64), statementVersion: 1,
    });
    expect(repo.currentSignatures('s1')[0]).toMatchObject({
      contentHash: 'c'.repeat(64), statementVersion: 1,
    });
    repo.updateFatSessionState('s1', 'signed');
    // Không thêm kết quả/witness/chữ ký/deviation sau signed.
    expect(() => {
      repo.insertFatResult({
        id: 'r2', sessionId: 's1', stepId: '1.1', status: 'pass',
        byName: 'eng', byRole: 'engineer', at: '2026-12-21T05:00:00.000Z',
      });
    }).toThrow(/STO-E002/);
    expect(() => {
      repo.insertSignature({
        id: 'sig2', sessionId: 's1', name: 'Lan', role: 'witness',
        at: '2026-12-21T05:00:00.000Z', statement: 'stmt', hash: 'h1',
      });
    }).toThrow(/STO-E002/);
    // signed chỉ đi closed; closed đứng yên.
    expect(() => { repo.updateFatSessionState('s1', 'running'); }).toThrow(/STO-E002/);
    repo.updateFatSessionState('s1', 'closed');
    expect(() => { repo.updateFatSessionState('s1', 'running'); }).toThrow(/STO-E002/);
    expect(store.schemaVersion).toBe(12); // v12 P6.4.7
  });
});
