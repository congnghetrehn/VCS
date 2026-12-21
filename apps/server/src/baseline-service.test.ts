// Test BaselineService (P6.3.6 Q1–Q3, docs/plans/P6.3.6.md): gate
// xanh→tạo khóa→run gắn, sửa tệp→dirty+không gắn+lý do, gate
// stale/fail chặn, warn ghi warn, nhãn trùng, supersede, compare
// diff/test ảnh hưởng, restart còn đúng.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ArtifactStore, StoreRepo, openStore, type RunStore } from '@vcs/store';
import { BaselineService } from './baseline-service.js';
import { VerifyServiceError } from './verify-service.js';

const dirs: string[] = [];
const stores: RunStore[] = [];

function write(dir: string, rel: string, content: string): void {
  const abs = join(dir, ...rel.split('/'));
  mkdirSync(join(abs, '..'), { recursive: true });
  writeFileSync(abs, content, 'utf8');
}

function setup(): { dir: string; store: RunStore; repo: StoreRepo; svc: BaselineService } {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-baseline-'));
  dirs.push(dir);
  write(dir, 'vcs.project.yaml', 'name: demo\n');
  write(dir, 'tags/tags.yaml', 'tags: []\n');
  write(dir, 'tests/smoke.test.yaml', 'id: SMOKE-1\n');
  write(dir, 'verify/verify.yaml', 'schemaVersion: 1\n');
  write(dir, 'README.md', 'ngoài whitelist\n');
  write(
    dir,
    'sources/sources.yaml',
    'schemaVersion: 1\nsources:\n  - id: io-main\n    kind: io-list\n    name: IO\n    path: sources/files/io-main.csv\n',
  );
  write(dir, 'sources/files/io-main.csv', 'tag,address\n');
  const store = openStore(dir);
  stores.push(store);
  const repo = new StoreRepo(store.driver);
  const svc = new BaselineService(dir, repo, {
    artifacts: new ArtifactStore(store, repo),
    testIndex: () => [{ testId: 'SMOKE-1', files: ['tests/smoke.test.yaml'] }],
  });
  return { dir, store, repo, svc };
}

afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** Seed gate run đã đóng với definition hash của cây hiện tại. */
function seedGateRun(
  repo: StoreRepo,
  svc: BaselineService,
  verdict: 'pass' | 'warn' | 'fail' | 'waived',
  hashOverride?: string,
  id = 'run-gate-1',
): void {
  const hash = hashOverride ?? svc.scan().definitionHash;
  repo.insertRun({
    id, kind: 'test', started: '2026-12-21T09:00:00.000Z', status: 'running',
    actor: 'eng', role: 'engineer', source: 'live',
    selection: { baseline: { state: 'noBaseline', definitionHash: hash } },
  });
  repo.closeRun(id, {
    ended: '2026-12-21T09:01:00.000Z', status: 'done', gateVerdict: verdict,
    projectHash: 'ph-demo',
    summary: {
      total: 1, pass: 1, fail: 0, error: 0, skip: 0, unbound: 0, notRun: 0,
      simMs: 1, wallMs: 1, coverage: { ce: 80 },
    },
  });
}

const ctx = { actor: 'eng', role: 'engineer' as const };

describe('BaselineService tạo+khóa (Q1)', () => {
  it('chưa gate → VF-E018; gate stale → chặn; gate fail → chặn; warn tạo ghi warn', async () => {
    const { repo, svc } = setup();
    await expect(svc.create({ label: 'B-1' }, ctx)).rejects.toMatchObject({
      diagnostics: [{ code: 'VF-E018' }],
    });
    seedGateRun(repo, svc, 'pass', 'hash-cu-khong-khop');
    const preview = svc.preview();
    expect(preview.gate.eligible).toBe(false);
    expect(preview.gate.reasons.join(' ')).toMatch(/lệch cây hiện tại/);
    await expect(svc.create({ label: 'B-1' }, ctx)).rejects.toBeInstanceOf(VerifyServiceError);

    const s2 = setup();
    seedGateRun(s2.repo, s2.svc, 'fail');
    await expect(s2.svc.create({ label: 'B-fail' }, ctx)).rejects.toMatchObject({
      diagnostics: [{ code: 'VF-E018' }],
    });

    const s3 = setup();
    seedGateRun(s3.repo, s3.svc, 'warn');
    const created = await s3.svc.create(
      { label: 'B-warn', programCode: 'PLC1-v3', notes: 'phát hành thử' },
      ctx,
    );
    expect(created.locked).toBe(true);
    expect(created.gateVerdict).toBe('warn');
    expect(created.current).toBe(true);
    expect(created.programId).toMatchObject({
      declared: true, verified: false, programCode: 'PLC1-v3', declaredBy: 'eng',
    });
    expect(created.toolVersions).toMatchObject({ bridge: null, plcsim: null, tia: null });
    const audit = s3.repo.listAudit({ limit: 5, offset: 0, action: 'baseline.created' });
    expect(audit.total).toBe(1);
    expect(audit.items[0]?.detail).toMatchObject({ label: 'B-warn', gateVerdict: 'warn' });
  });

  it('nhãn trùng VF-E019; preview hiện excluded ngoài whitelist tường minh', async () => {
    const { repo, svc } = setup();
    seedGateRun(repo, svc, 'pass');
    const preview = svc.preview();
    expect(preview.excludedFiles).toContain('README.md');
    // Tệp nguồn gốc đã có hash sổ nguồn: ngoài baseline, sổ vẫn trong.
    expect(preview.excludedFiles).toContain('sources/files/io-main.csv');
    expect(preview.files.map((f) => f.path)).toContain('sources/sources.yaml');
    expect(preview.files.map((f) => f.path)).toContain('tests/smoke.test.yaml');
    expect(preview.dirty.state).toBe('noBaseline');
    await svc.create({ label: 'B-1' }, ctx);
    seedGateRun(repo, svc, 'pass', undefined, 'run-gate-2');
    await expect(svc.create({ label: 'B-1' }, ctx)).rejects.toMatchObject({
      diagnostics: [{ code: 'VF-E019' }],
    });
  });

  it('gate: hai create đồng thời cùng nhãn chỉ một thành công (nguyên tử)', async () => {
    const { repo, svc } = setup();
    seedGateRun(repo, svc, 'pass');
    const results = await Promise.allSettled([
      svc.create({ label: 'B-race' }, ctx),
      svc.create({ label: 'B-race' }, ctx),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      diagnostics: [{ code: 'VF-E019' }],
    });
    expect(svc.list()).toHaveLength(1);
    expect(repo.listAudit({ limit: 5, offset: 0, action: 'baseline.created' }).total).toBe(1);
  });

  it('gate: sources.yaml hỏng → tệp gốc không lọt baseline, hiện excluded', () => {
    const { dir, svc } = setup();
    write(dir, 'sources/sources.yaml', 'sources: [');
    write(dir, 'plc/token.txt', 'bi-mat\n');
    const scan = svc.scan();
    expect(scan.files.map((f) => f.path)).not.toContain('sources/files/io-main.csv');
    expect(scan.excludedFiles).toContain('sources/files/io-main.csv');
    expect(scan.files.map((f) => f.path)).toContain('sources/sources.yaml');
    expect(scan.files.map((f) => f.path)).not.toContain('plc/token.txt');
    expect(scan.excludedFiles).toContain('plc/token.txt');
  });
});

describe('dirty + gắn run + supersede (Q2)', () => {
  it('gate xanh→tạo→sạch gắn; sửa tệp→dirty nêu tệp+không gắn+lý do; supersede lịch sử', async () => {
    const { dir, repo, svc } = setup();
    seedGateRun(repo, svc, 'pass');
    const b1 = await svc.create({ label: 'B-1' }, ctx);
    expect(svc.dirty().state).toBe('clean');
    const cleanAttach = svc.attachment();
    expect(cleanAttach.baselineId).toBe(b1.id);
    expect(cleanAttach.selectionBaseline.state).toBe('clean');

    write(dir, 'tests/smoke.test.yaml', 'id: SMOKE-1\n# sửa\n');
    write(dir, 'io/new.yaml', 'x: 1\n');
    const dirty = svc.dirty();
    expect(dirty.state).toBe('dirty');
    expect(dirty.changed).toEqual(['tests/smoke.test.yaml']);
    expect(dirty.added).toEqual(['io/new.yaml']);
    const dirtyAttach = svc.attachment();
    expect(dirtyAttach.baselineId).toBeUndefined();
    expect(dirtyAttach.selectionBaseline).toMatchObject({
      state: 'dirty', baselineLabel: 'B-1',
    });

    // Gate lại trên cây mới rồi tạo baseline supersede.
    seedGateRun(repo, svc, 'waived', undefined, 'run-gate-2');
    const b2 = await svc.create({ label: 'B-2' }, ctx);
    expect(b2.supersedesId).toBe(b1.id);
    expect(b2.gateVerdict).toBe('waived');
    expect(svc.current()?.label).toBe('B-2');
    expect(svc.list().map((b) => b.label)).toEqual(['B-1', 'B-2']);
    expect(svc.dirty().state).toBe('clean');

    const cmp = await svc.compare('B-1', 'B-2');
    expect(cmp.files.added.map((f) => f.path)).toEqual(['io/new.yaml']);
    expect(cmp.files.changed.map((c) => c.path)).toEqual(['tests/smoke.test.yaml']);
    expect(cmp.files.changed[0]?.diff).toContain('# sửa');
    expect(cmp.affectedTests).toContain('SMOKE-1');
    expect(cmp.gate).toEqual({ a: 'pass', b: 'waived', changed: true });
    expect(cmp.coverage).toContainEqual({ kind: 'ce', a: 80, b: 80, delta: 0 });
    await expect(svc.compare('B-1', 'B-1')).rejects.toMatchObject({
      diagnostics: [{ code: 'VF-E020' }],
    });
    await expect(svc.compare('B-1', 'khong-co')).rejects.toMatchObject({
      diagnostics: [{ code: 'VF-E020' }],
    });
  });

  it('restart: mở lại store baseline/dirty/audit còn đúng', async () => {
    const { dir, store, repo, svc } = setup();
    seedGateRun(repo, svc, 'pass');
    await svc.create({ label: 'B-1' }, ctx);
    store.close();
    stores.splice(stores.indexOf(store), 1);
    const store2 = openStore(dir);
    stores.push(store2);
    const repo2 = new StoreRepo(store2.driver);
    const svc2 = new BaselineService(dir, repo2, {
      artifacts: new ArtifactStore(store2, repo2),
    });
    expect(svc2.current()?.label).toBe('B-1');
    expect(svc2.dirty().state).toBe('clean');
    expect(repo2.listAudit({ limit: 5, offset: 0, action: 'baseline.created' }).total).toBe(1);
    write(dir, 'tags/tags.yaml', 'tags: [x]\n');
    expect(svc2.dirty().changed).toEqual(['tags/tags.yaml']);
  });

  it('perf fixture nhiều tệp: scan 600 tệp ghi số thật, cache lần hai nhanh hơn', () => {
    const { dir, svc } = setup();
    for (let i = 0; i < 600; i += 1) {
      write(dir, `tests/gen/t${String(i)}.test.yaml`, `id: T-${String(i)}\n`);
    }
    const t0 = performance.now();
    const scan = svc.scan();
    const firstMs = performance.now() - t0;
    const t1 = performance.now();
    svc.scan();
    const secondMs = performance.now() - t1;
    expect(secondMs).toBeLessThan(firstMs + 1000);
    expect(scan.files.length).toBeGreaterThan(600);
    expect(firstMs).toBeLessThan(5000);
  });
});
