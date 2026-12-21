// Integration RunStoreService (P6.3.5 commit 4) trên bản sao crusher:
// chạy set/file hai lần persist qua restart, import legacy idempotent +
// hỏng diagnostic, coverage RunStore cùng số adapter quét file cũ,
// hủy không verdict giả, xóa audit.
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { ArtifactStore, StoreRepo, openStore, type RunStore } from '@vcs/store';
import { RunStoreService } from './run-store-service.js';
import { VerifyService } from './verify-service.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CRUSHER = join(ROOT, 'examples', 'crusher-sequence');
const stores: RunStore[] = [];
const dirs: string[] = [];

afterEach(async () => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function copyCrusher(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-run-store-'));
  dirs.push(dir);
  await cp(CRUSHER, dir, { recursive: true });
  await rm(join(dir, 'run'), { recursive: true, force: true });
  await rm(join(dir, '.vcs'), { recursive: true, force: true });
  return dir;
}

function openServices(dir: string): { store: RunStore; repo: StoreRepo; verify: VerifyService; runStore: RunStoreService } {
  const store = openStore(dir);
  stores.push(store);
  const repo = new StoreRepo(store.driver);
  const artifacts = new ArtifactStore(store, repo);
  const holder: { current?: RunStoreService } = {};
  const verify = new VerifyService(dir, {
    evidenceProvider: () => (holder.current as RunStoreService).evidence(),
  });
  const runStore = new RunStoreService(dir, repo, artifacts, verify, {
    audit: (e) => { repo.appendAudit(e); },
  });
  holder.current = runStore;
  return { store, repo, verify, runStore };
}

describe('RunStoreService persist/import/coverage (crusher thật)', () => {
  it('chạy file hai lần → persist, restart còn run, compare/trend đọc được', async () => {
    const dir = await copyCrusher();
    const first = openServices(dir);
    const input = {
      files: ['tests/demo-manual.test.yaml'],
      actor: 'eng',
      role: 'engineer' as const,
    };
    const r1 = await first.runStore.executeRun(input);
    const r2 = await first.runStore.executeRun(input);
    expect(r1.results.summary.pass).toBeGreaterThan(0);
    expect(r1.run.status).toBe('done');
    expect(r1.run.projectHash).toBeTruthy();
    expect(r1.run.resultsArtifact).toBeTruthy();
    const detail = first.runStore.getRunDetail(r1.run.id);
    expect(detail.tests.length).toBe(r1.results.tests.length);
    expect(detail.expectations.length).toBeGreaterThan(0);
    expect(detail.traces.some((t) => t.kind === 'report')).toBe(true);
    expect(detail.traces.some((t) => t.kind === 'junit')).toBe(true);
    const cmp = first.runStore.compare(r1.run.id, r2.run.id);
    expect(cmp.counts.stillPass).toBe(r1.results.summary.pass);
    expect(first.runStore.trend().points).toHaveLength(2);
    first.store.close();
    stores.splice(stores.indexOf(first.store), 1);

    // Restart: mở lại store cùng thư mục — run còn nguyên.
    const second = openServices(dir);
    expect(second.runStore.listRuns({ kind: 'test', limit: 10 }).total).toBe(2);
    expect(second.runStore.getRunDetail(r2.run.id).run.resultsHash).toBe(r2.results.resultsHash);
  }, 120_000);

  it('import legacy idempotent + hỏng diagnostic; coverage RunStore = adapter cũ', async () => {
    const dir = await copyCrusher();
    const { runStore, verify, repo } = openServices(dir);
    const r1 = await runStore.executeRun({
      files: ['tests/generated/motor/AF01.test.yaml'],
      actor: 'eng',
      role: 'engineer',
    });
    // Ghi results.json kiểu cũ + một file hỏng.
    await mkdir(join(dir, '.vcs', 'test-runs', 'job-old'), { recursive: true });
    await writeFile(
      join(dir, '.vcs', 'test-runs', 'job-old', 'results.json'),
      `${JSON.stringify(r1.results, null, 2)}\n`,
      'utf8',
    );
    await mkdir(join(dir, '.vcs', 'test-runs', 'job-broken'), { recursive: true });
    await writeFile(join(dir, '.vcs', 'test-runs', 'job-broken', 'results.json'), '{hỏng', 'utf8');

    // Adapter cũ (quét file) trên cùng bằng chứng.
    const legacy = new VerifyService(dir).coverage();
    // Run đã persist cùng resultsHash+runAtUtc → import skip, hỏng báo rõ.
    const imp = await runStore.importLegacy();
    expect(imp.imported).toEqual([]);
    expect(imp.skipped).toBe(1);
    expect(imp.diagnostics.map((d) => d.code)).toEqual(['VF-E014']);
    expect(existsSync(join(dir, '.vcs', 'test-runs', 'job-broken', 'results.json'))).toBe(true);
    // Import lần hai vẫn idempotent.
    const imp2 = await runStore.importLegacy();
    expect(imp2.imported).toEqual([]);
    expect(repo.countClosedTestRuns()).toBe(1);

    const viaStore = verify.coverage();
    const proven = (c: typeof legacy) => c.kinds.map((k) => [k.kind, k.proven, k.provenPct]);
    expect(proven(viaStore)).toEqual(proven(legacy));
    expect(viaStore.evidence.passTests).toBe(legacy.evidence.passTests);

    // Legacy lỏng thiếu meta/resultsHash (adapter cũ đọc được) không
    // import được nhưng evidence vẫn gộp, không mất phủ chứng minh.
    await mkdir(join(dir, '.vcs', 'test-runs', 'job-loose'), { recursive: true });
    await writeFile(
      join(dir, '.vcs', 'test-runs', 'job-loose', 'results.json'),
      JSON.stringify({
        tests: [{ id: 'LOOSE-1', status: 'PASS', requirement: [], expectations: [], trace: { events: [] } }],
      }),
      'utf8',
    );
    const ev = runStore.evidence();
    expect(ev.tests.some((t) => t.id === 'LOOSE-1' && t.status === 'PASS')).toBe(true);
  }, 120_000);

  it('hủy/lỗi đóng cancelled/error không verdict giả; xóa engineer audit, witness bị chặn', async () => {
    const dir = await copyCrusher();
    const { runStore, repo } = openServices(dir);
    const runId = runStore.beginRun({ actor: 'eng', role: 'engineer' });
    runStore.failRun(runId, 'cancelled', 'hủy bởi người dùng');
    const detail = runStore.getRunDetail(runId);
    expect(detail.run.status).toBe('cancelled');
    expect(detail.run.gateVerdict).toBeUndefined();
    expect(() => { runStore.deleteRun(runId, { actor: 'wit', role: 'witness' }); }).toThrow(/VF-E017/);
    runStore.deleteRun(runId, { actor: 'eng', role: 'engineer' });
    expect(repo.getRun(runId)).toBeUndefined();
    const audit = repo.listAudit({ limit: 20, offset: 0 });
    expect(audit.items.some((a) => a.action === 'verify.run.deleted' && a.entity === runId)).toBe(true);
  }, 60_000);

  it('waiver scope lạ/wildcard bị chặn; expires offset chuẩn hóa ISO UTC', async () => {
    const dir = await copyCrusher();
    const { runStore } = openServices(dir);
    const eng = { actor: 'eng', role: 'engineer' as const };
    expect(() => runStore.createWaiver(
      { scopeKind: 'set', scopeKey: '*', reason: 'waive tất cả' }, eng,
    )).toThrow(/VF-E016/);
    expect(() => runStore.createWaiver(
      { scopeKind: 'coverage', scopeKey: 'khong-co', reason: 'scope gõ sai' }, eng,
    )).toThrow(/VF-E016/);
    const future = new Date(Date.now() + 24 * 3600 * 1000);
    const offset = new Date(future.getTime() + 7 * 3600 * 1000)
      .toISOString().replace('Z', '+07:00');
    const w = runStore.createWaiver(
      { scopeKind: 'coverage', scopeKey: 'ce', reason: 'chờ dữ liệu thật', expires: offset }, eng,
    );
    expect(w.expires).toBe(future.toISOString());
    expect(w.active).toBe(true);
    // Selection lạ/rỗng lỗi ồn, không chạy mọi file gắn nhãn set.
    expect(() => runStore.resolveSelection({ testIds: ['KHONG-CO'], actor: 'eng', role: 'engineer' }))
      .toThrow(/VF-E009/);
  }, 60_000);
});
