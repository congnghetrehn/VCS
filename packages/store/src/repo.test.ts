// Test ArtifactStore + repo append-only (P6.0.2).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ArtifactStore, sha256Hex } from './artifacts.js';
import { StoreError } from './errors.js';
import { StoreRepo, type JobRecord } from './repo.js';
import { openStore, type RunStore } from './store.js';

const dirs: string[] = [];
const stores: RunStore[] = [];

function setup(): { dir: string; store: RunStore; repo: StoreRepo; artifacts: ArtifactStore } {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-repo-'));
  dirs.push(dir);
  const store = openStore(dir);
  stores.push(store);
  const repo = new StoreRepo(store.driver);
  const artifacts = new ArtifactStore(store, repo);
  return { dir, store, repo, artifacts };
}

afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function job(id: string, patch: Partial<JobRecord> = {}): JobRecord {
  return {
    id,
    kind: 'test',
    lane: 'sim',
    state: 'queued',
    progress: 0,
    createdAt: `2026-12-19T00:00:0${id.slice(-1)}.000Z`,
    ...patch,
  };
}

describe('ArtifactStore', () => {
  it('put/get: địa chỉ sha256, hàng artifacts, đọc verify hash', async () => {
    const { artifacts, repo } = setup();
    const put = await artifacts.put('hello artifact', { kind: 'log', mime: 'text/plain' });
    expect(put.id).toBe(sha256Hex('hello artifact'));
    expect(put.deduplicated).toBe(false);
    expect(put.size).toBe(14);
    expect(repo.getArtifact(put.id)?.kind).toBe('log');
    expect((await artifacts.get(put.id)).toString('utf8')).toBe('hello artifact');
    expect(await artifacts.has(put.id)).toBe(true);
    expect(artifacts.pathFor(put.id)).toContain(join('.vcs', 'artifacts', put.id.slice(0, 2), put.id));
  });

  it('dedupe: put cùng nội dung lần hai không ghi lại, giữ hàng đầu', async () => {
    const { artifacts } = setup();
    const a = await artifacts.put(Buffer.from([1, 2, 3]), { kind: 'log', mime: 'text/plain' });
    const b = await artifacts.put(Buffer.from([1, 2, 3]), { kind: 'other', mime: 'x/y' });
    expect(b.id).toBe(a.id);
    expect(b.deduplicated).toBe(true);
    expect(b.kind).toBe('log');
  });

  it('hash lệch (sửa tay file) → STO-E003 khi verify, đọc được khi verify:false', async () => {
    const { artifacts } = setup();
    const put = await artifacts.put('evidence', { kind: 'evidence', mime: 'text/plain' });
    writeFileSync(artifacts.pathFor(put.id), 'tampered!');
    await expect(artifacts.get(put.id)).rejects.toMatchObject({
      diagnostic: { code: 'STO-E003' },
    });
    expect((await artifacts.get(put.id, { verify: false })).toString()).toBe('tampered!');
  });

  it('artifact thiếu / id sai → STO-E003', async () => {
    const { artifacts } = setup();
    await expect(artifacts.get('0'.repeat(64))).rejects.toBeInstanceOf(StoreError);
    expect(() => artifacts.pathFor('not-a-hash')).toThrow(/STO-E003/);
    expect(await artifacts.has('not-a-hash')).toBe(false);
  });

  it('gcDryRun: chỉ liệt kê orphan không tham chiếu, không xóa file', async () => {
    const { artifacts, repo } = setup();
    const kept = await artifacts.put('kept', { kind: 'log', mime: 'text/plain' });
    const orphan = await artifacts.put('orphan-data', { kind: 'log', mime: 'text/plain' });
    repo.insertJob(job('job-1', { state: 'done', logArtifact: kept.id }));
    const dry = await artifacts.gcDryRun();
    expect(dry.orphans.map((o) => o.id)).toEqual([orphan.id]);
    expect(dry.totalBytes).toBe(orphan.size);
    // Không tự xóa:
    expect(readFileSync(artifacts.pathFor(orphan.id), 'utf8')).toBe('orphan-data');
  });

  it('gcDryRun: tham chiếu qua evidence_json/audit detail được giữ', async () => {
    const { artifacts, repo } = setup();
    const ev = await artifacts.put('photo', { kind: 'evidence', mime: 'image/png' });
    repo.insertBaseline({
      id: 'b1', label: 'b', created: 't', projectHash: 'h', locked: false,
    });
    repo.insertFatSession({ id: 's1', procedureId: 'p1', kind: 'fat', baselineId: 'b1', state: 'running' });
    repo.insertFatResult({
      id: 'r1', sessionId: 's1', stepId: 'st1', status: 'pass', byName: 'An',
      byRole: 'witness', at: 't', evidence: { artifacts: [ev.id] },
    });
    const dry = await artifacts.gcDryRun();
    expect(dry.orphans).toEqual([]);
  });
  it('putFile stream: hash/dedupe/expectedId lệch bị từ chối (P6.8.2)', async () => {
    const { dir, artifacts } = setup();
    const src = join(dir, 'big.zap21');
    writeFileSync(src, Buffer.alloc(1024 * 1024, 7));
    const put = await artifacts.putFile(src, { kind: 'plc-archive', mime: 'application/octet-stream' });
    expect(put.size).toBe(1024 * 1024);
    expect(existsSync(artifacts.pathFor(put.id))).toBe(true);
    const again = await artifacts.putFile(src, {
      kind: 'plc-archive', mime: 'application/octet-stream', expectedId: put.id,
    });
    expect(again.deduplicated).toBe(true);
    await expect(
      artifacts.putFile(src, { kind: 'plc-archive', mime: 'application/octet-stream', expectedId: 'a'.repeat(64) }),
    ).rejects.toThrow(/STO-E003|hash/);
  });

  it('gate: putFile/put dedupe không giữ artifact hỏng cùng tên hash', async () => {
    const { dir, artifacts } = setup();
    const src = join(dir, 'a.zap21');
    writeFileSync(src, Buffer.from('zip!'));
    const put = await artifacts.putFile(src, { kind: 'plc-archive', mime: 'application/octet-stream' });
    writeFileSync(artifacts.pathFor(put.id), 'corrupted!');
    await artifacts.putFile(src, {
      kind: 'plc-archive', mime: 'application/octet-stream', expectedId: put.id,
    });
    expect((await artifacts.get(put.id)).toString()).toBe('zip!');
    writeFileSync(artifacts.pathFor(put.id), 'corrupted-again');
    await artifacts.put(Buffer.from('zip!'), { kind: 'plc-archive', mime: 'application/octet-stream' });
    expect((await artifacts.get(put.id)).toString()).toBe('zip!');
  });

  it('gcDryRun: artifact tham chiếu từ sổ plc-archive không orphan (P6.8.2)', async () => {
    const { dir, artifacts } = setup();
    const put = await artifacts.put('snapshot', { kind: 'intake-snapshot', mime: 'application/json' });
    mkdirSync(join(dir, 'sources'), { recursive: true });
    writeFileSync(join(dir, 'sources', 'sources.yaml'), `snapshotArtifact: ${put.id}\n`);
    const dry = await artifacts.gcDryRun();
    expect(dry.orphans.map((o) => o.id)).not.toContain(put.id);
  });
});

describe('StoreRepo jobs/audit', () => {
  it('jobs: insert/update/get/list phân trang + lọc state/kind', () => {
    const { repo } = setup();
    for (let i = 1; i <= 5; i++) {
      repo.insertJob(job(`job-${String(i)}`, { state: i % 2 === 0 ? 'done' : 'queued' }));
    }
    repo.updateJob('job-1', { state: 'running', progress: 40, startedAt: 't1' });
    expect(repo.getJob('job-1')).toMatchObject({ state: 'running', progress: 40 });
    const page = repo.listJobs({ limit: 2, offset: 0 });
    expect(page.total).toBe(5);
    expect(page.items).toHaveLength(2);
    expect(page.items[0]?.id).toBe('job-5'); // mới nhất trước
    expect(repo.listJobs({ limit: 50, offset: 0, state: 'done' }).total).toBe(2);
    expect(repo.listJobs({ limit: 50, offset: 0, kind: 'nope' }).total).toBe(0);
    expect(repo.getJob('job-404')).toBeUndefined();
  });

  it('markInterruptedJobs: queued/running/cancelling → error, done giữ nguyên', () => {
    const { repo } = setup();
    repo.insertJob(job('job-1', { state: 'running' }));
    repo.insertJob(job('job-2', { state: 'queued' }));
    repo.insertJob(job('job-3', { state: 'done', progress: 100 }));
    repo.insertJob(job('job-4', { state: 'cancelling' }));
    const ids = repo.markInterruptedJobs({ code: 'JOB-E002', message: 'bị ngắt' });
    expect(ids).toEqual(['job-1', 'job-2', 'job-4']);
    expect(repo.getJob('job-1')?.state).toBe('error');
    expect(repo.getJob('job-1')?.error).toMatchObject({ code: 'JOB-E002' });
    expect(repo.getJob('job-3')?.state).toBe('done');
  });

  it('audit: append + list phân trang/lọc, actor/role giữ nguyên', () => {
    const { repo } = setup();
    repo.appendAudit({ actor: 'An', role: 'witness', action: 'fat.sign', entity: 's1' });
    repo.appendAudit({ actor: 'Bình', role: 'engineer', action: 'file.write', entity: 'tags/tags.yaml', detail: { etag: 'x' } });
    const all = repo.listAudit({ limit: 50, offset: 0 });
    expect(all.total).toBe(2);
    expect(all.items[0]).toMatchObject({ actor: 'Bình', role: 'engineer', action: 'file.write' });
    expect(repo.listAudit({ limit: 50, offset: 0, action: 'fat.sign' }).total).toBe(1);
    expect(repo.listAudit({ limit: 1, offset: 1 }).items[0]?.action).toBe('fat.sign');
  });

  it('repo không có update/delete cho bảng append-only (bề mặt API)', () => {
    const proto = Object.getOwnPropertyNames(StoreRepo.prototype);
    for (const banned of ['updateAudit', 'deleteAudit', 'updateFatResult', 'deleteFatResult', 'updateSignature', 'deleteSignature', 'deleteBaseline', 'deletePunchHistory']) {
      expect(proto, banned).not.toContain(banned);
    }
  });
});

describe('StoreRepo append-only entities', () => {
  function seed(repo: StoreRepo): void {
    repo.insertBaseline({ id: 'b1', label: 'base', created: 't0', projectHash: 'h1', locked: false });
    repo.insertFatSession({ id: 's1', procedureId: 'p1', kind: 'fat', baselineId: 'b1', state: 'running' });
  }

  it('baseline: lock một lần, lock lại/không tồn tại → STO-E002', () => {
    const { repo } = setup();
    seed(repo);
    repo.lockBaseline('b1');
    expect(repo.getBaseline('b1')?.locked).toBe(true);
    expect(() => { repo.lockBaseline('b1'); }).toThrow(/STO-E002/);
    expect(() => { repo.lockBaseline('nope'); }).toThrow(/STO-E002/);
  });

  it('baseline supersedes: currentBaselines chỉ bản không bị supersede', () => {
    const { repo } = setup();
    seed(repo);
    repo.insertBaseline({ id: 'b2', label: 'base2', created: 't1', projectHash: 'h2', locked: true, supersedesId: 'b1' });
    expect(repo.listBaselines().map((b) => b.id)).toEqual(['b1', 'b2']);
    expect(repo.currentBaselines().map((b) => b.id)).toEqual(['b2']);
  });

  it('fat result supersedes: currentFatResults là bản mới nhất theo chuỗi', () => {
    const { repo } = setup();
    seed(repo);
    repo.insertFatResult({ id: 'r1', sessionId: 's1', stepId: 'st1', status: 'fail', byName: 'An', byRole: 'witness', at: 't1' });
    repo.insertFatResult({ id: 'r2', sessionId: 's1', stepId: 'st1', status: 'pass', byName: 'An', byRole: 'witness', at: 't2', supersedesId: 'r1', comment: 'retest' });
    repo.insertFatResult({ id: 'r3', sessionId: 's1', stepId: 'st2', status: 'pass', byName: 'An', byRole: 'engineer', at: 't2' });
    expect(repo.listFatResults('s1')).toHaveLength(3);
    expect(repo.currentFatResults('s1').map((r) => r.id)).toEqual(['r2', 'r3']);
  });

  it('signature supersedes: currentSignatures bỏ bản cũ', () => {
    const { repo } = setup();
    seed(repo);
    repo.insertSignature({ id: 'sig1', sessionId: 's1', name: 'An', role: 'witness', at: 't1', statement: 'ok', hash: 'h1' });
    repo.insertSignature({ id: 'sig2', sessionId: 's1', name: 'An', role: 'witness', at: 't2', statement: 'ok lại', hash: 'h2', supersedesId: 'sig1' });
    expect(repo.currentSignatures('s1').map((s) => s.id)).toEqual(['sig2']);
  });

  it('punch: tạo + cập nhật đều ghi punch_history, item đọc lại đúng', () => {
    const { repo } = setup();
    repo.insertPunchItem(
      { id: 'pu1', title: 'rò', severity: 'A', status: 'open', created: 't0' },
      'An', 'witness',
    );
    repo.updatePunchItem('pu1', { status: 'closed', closed: 't1' }, 'Bình', 'engineer', 'closed');
    expect(repo.getPunchItem('pu1')).toMatchObject({ status: 'closed', closed: 't1' });
    const history = repo.listPunchHistory('pu1');
    expect(history.map((h) => h.action)).toEqual(['created', 'closed']);
    expect(history[1]).toMatchObject({ actor: 'Bình', role: 'engineer' });
    expect(repo.listPunchItems('closed')).toHaveLength(1);
    expect(repo.listPunchItems('open')).toHaveLength(0);
  });

  it('fat session state sửa được (phiên không phải bằng chứng)', () => {
    const { repo } = setup();
    seed(repo);
    repo.updateFatSessionState('s1', 'done', 't9');
    expect(repo.getFatSession('s1')).toMatchObject({ state: 'done', ended: 't9' });
  });

  it('projects_meta get/set ghi đè', () => {
    const { repo } = setup();
    expect(repo.getMeta('name')).toBeUndefined();
    repo.setMeta('name', 'demo');
    repo.setMeta('name', 'demo2');
    expect(repo.getMeta('name')).toBe('demo2');
  });
});

describe('repo bổ sung P6.0.2 (đủ >=40 test store)', () => {
  it('artifact id sai định dạng → STO-E003, has=false', async () => {
    const { artifacts } = setup();
    await expect(artifacts.get('khong-phai-sha')).rejects.toMatchObject({
      diagnostic: { code: 'STO-E003' },
    });
    expect(await artifacts.has('khong-phai-sha')).toBe(false);
  });

  it('jobs updateJob từng phần giữ cột khác; getJob không có → undefined', () => {
    const { repo } = setup();
    repo.insertJob(job('job-1', { actor: 'eng', role: 'engineer', params: { a: 1 } }));
    repo.updateJob('job-1', { state: 'running', progress: 25 });
    const rec = repo.getJob('job-1');
    expect(rec).toMatchObject({ state: 'running', progress: 25, actor: 'eng' });
    expect(rec?.params).toEqual({ a: 1 });
    expect(repo.getJob('job-khong-co')).toBeUndefined();
  });

  it('audit detail lồng nhau giữ nguyên qua listAudit', () => {
    const { repo } = setup();
    repo.appendAudit({
      actor: 'eng',
      role: 'engineer',
      action: 'file.write',
      entity: 'tags/a.yaml',
      detail: { etag: 'abc', nested: { n: 1 } },
    });
    const page = repo.listAudit({ limit: 10, offset: 0, action: 'file.write' });
    expect(page.total).toBe(1);
    expect(page.items[0]?.detail).toEqual({ etag: 'abc', nested: { n: 1 } });
  });
});

describe('runs/recordings/run_traces (migration v2, P6.2.1)', () => {
  it('run + recording + trace vòng đời đầy đủ, xóa tường minh mới mất', async () => {
    const { repo, artifacts } = setup();
    const art = await artifacts.put(Buffer.from('gzip-bytes'), {
      kind: 'recording',
      mime: 'application/gzip',
    });
    repo.insertRun({
      id: 'run-1', kind: 'record', seed: 1, started: '2026-12-20T00:00:00.000Z',
      status: 'running', controllerMode: 'builtin',
    });
    repo.insertRecording({
      id: 'rec-1', runId: 'run-1', kind: 'journal', label: 'ca 1',
      projectHash: 'a'.repeat(64), seed: 1, stepMs: 100, startStep: 0,
      eventCount: 0, deterministic: true, created: '2026-12-20T00:00:00.000Z',
    });
    repo.updateRecording('rec-1', {
      artifactId: art.id, endStep: 10, totalSteps: 10, eventCount: 3,
      traceHash: 'b'.repeat(64), ended: '2026-12-20T00:01:00.000Z',
      meta: { warnings: [] },
    });
    repo.updateRun('run-1', {
      status: 'done', ended: '2026-12-20T00:01:00.000Z', resultsHash: 'b'.repeat(64),
      summary: { eventCount: 3 },
    });
    repo.insertRunTrace({
      runId: 'run-1', testId: 'rec-1', artifactId: art.id, kind: 'recording',
      created: '2026-12-20T00:01:00.000Z',
    });
    expect(repo.getRun('run-1')).toMatchObject({ status: 'done', resultsHash: 'b'.repeat(64) });
    expect(repo.listRuns({ kind: 'record' }).total).toBe(1);
    expect(repo.listRuns({ kind: 'replay' }).total).toBe(0);
    expect(repo.getRecording('rec-1')).toMatchObject({
      artifactId: art.id, eventCount: 3, deterministic: true, label: 'ca 1',
    });
    expect(repo.listRecordings().total).toBe(1);
    expect(repo.listRunTraces('run-1')).toHaveLength(1);
    // Artifact đang được recording tham chiếu → không phải orphan.
    expect((await artifacts.gcDryRun()).orphans).toEqual([]);
    // Xóa tường minh: hàng mất, artifact thành orphan (không tự xóa file).
    expect(repo.deleteRecording('rec-1')).toBe(true);
    expect(repo.deleteRecording('rec-1')).toBe(false);
    expect(repo.getRecording('rec-1')).toBeUndefined();
    // run_traces vẫn tham chiếu artifact nên chưa orphan.
    expect((await artifacts.gcDryRun()).orphans).toEqual([]);
  });

  it('listRecordings phân trang mới nhất trước', () => {
    const { repo } = setup();
    for (let i = 0; i < 3; i++) {
      repo.insertRecording({
        id: `rec-${String(i)}`, kind: 'journal', projectHash: 'a'.repeat(64),
        seed: 1, stepMs: 100, startStep: 0, eventCount: i, deterministic: false,
        created: `2026-12-20T00:00:0${String(i)}.000Z`,
      });
    }
    const page = repo.listRecordings({ limit: 2, offset: 0 });
    expect(page.total).toBe(3);
    expect(page.items.map((r) => r.id)).toEqual(['rec-2', 'rec-1']);
    expect(page.items[0]?.deterministic).toBe(false);
  });
});
