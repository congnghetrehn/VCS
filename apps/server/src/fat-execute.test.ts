// Integration F2 execute/capture (P6.3.8 Q1=A, docs/plans/P6.3.8.md)
// trên bản sao crusher-sequence thật: chạy bước auto bằng run engine
// chính thức qua job, run gắn baseline phiên, kết quả supersedes khi
// chạy lại, dirty chặn không tạo run, fail bắt buộc punch dự phòng,
// capture trace/tags/screenshot. Fixture tổng hợp (X-009 chưa mẫu thật).
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ArtifactStore, StoreRepo, openStore, type RunStore } from '@vcs/store';
import type { BaselineService } from './baseline-service.js';
import { FatService, type FatServiceError } from './fat-service.js';
import { FileService } from './files.js';
import { JobService } from './jobs.js';
import { RunStoreService } from './run-store-service.js';
import { SourceService } from './source-service.js';
import { VerifyService } from './verify-service.js';

const dirs: string[] = [];
const stores: RunStore[] = [];
const jobServices: JobService[] = [];
const ENG = { actor: 'eng', role: 'engineer' as const };
const WIT = { actor: 'wit', role: 'witness' as const };

interface Setup {
  dir: string;
  repo: StoreRepo;
  fat: FatService;
  baseline: BaselineService;
  jobs: JobService;
  published: Array<{ topic: string; type: string; data: unknown }>;
}

function write(dir: string, rel: string, content: string): void {
  const abs = join(dir, ...rel.split('/'));
  mkdirSync(join(abs, '..'), { recursive: true });
  writeFileSync(abs, content, 'utf8');
}

const FAIL_TEST = `suite: fat-fail
description: Test fail co y cho F2 execute
config:
  defaults:
    responseWindowMs: 2000
    toleranceMs: 500
    maxSimTimeMs: 60000
    maxWallTimeMs: 60000
tests:
  - id: FAT-FAIL-1
    title: "AF01 chay khi chua khoi dong (fail co y)"
    requirement: []
    isolation: baseline
    steps:
      - expect:
        - within: 1000
          assert: $AF01.runFb == true
          message: "AF01 phai chay (khong dung, fail co y)"
`;

function setup(): Setup {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-fat-exec-'));
  dirs.push(dir);
  cpSync(join(process.cwd(), 'examples', 'crusher-sequence'), dir, { recursive: true });
  write(dir, 'tests/requirements.yaml', 'requirements:\n  - id: CE-001\n    title: C&E AF01\n');
  write(dir, 'tests/manual/fat-fail.test.yaml', FAIL_TEST);
  write(dir, 'verify/sets.yaml', 'schemaVersion: 1\nsets:\n  - id: fat\n    tagsAny: [ce]\n');
  write(dir, 'verify/verify.yaml', 'schemaVersion: 1\ncoverage:\n  thresholds: {}\n  gate:\n    mode: warn\n');
  const store = openStore(dir);
  stores.push(store);
  const repo = new StoreRepo(store.driver);
  const artifacts = new ArtifactStore(store, repo);
  const verify = new VerifyService(dir);
  const runStore = new RunStoreService(dir, repo, artifacts, verify);
  const jobs = new JobService({ repo, artifacts });
  jobServices.push(jobs);
  const published: Setup['published'] = [];
  const fat = new FatService(dir, {
    repo,
    artifacts,
    files: new FileService(dir),
    baseline: runStore.baseline,
    verify,
    sources: new SourceService(dir),
    runStore,
    jobs,
    publish: (topic, type, data) => published.push({ topic, type, data }),
  });
  return { dir, repo, fat, baseline: runStore.baseline, jobs, published };
}

afterEach(async () => {
  for (const j of jobServices.splice(0)) await j.close();
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const PROCEDURE = {
  kind: 'fat',
  id: 'FAT-EXEC',
  version: 1,
  title: 'FAT execute (fixture tổng hợp)',
  sections: [
    {
      id: '4',
      title: 'Interlock',
      steps: [
        { id: '4.1', kind: 'auto', title: 'C&E AF01', test: 'CE-001', evidenceRequired: true },
        { id: '4.2', kind: 'auto', title: 'Fail có ý', test: 'FAT-FAIL-1' },
      ],
    },
  ],
};

async function runningSession(s: Setup): Promise<{ sessionId: string; baselineId: string }> {
  s.fat.saveProcedure(PROCEDURE, null, ENG);
  const hash = s.baseline.scan().definitionHash;
  s.repo.insertRun({
    id: 'run-gate-exec', kind: 'test', started: '2026-12-21T09:00:00.000Z',
    status: 'running', actor: 'eng', role: 'engineer', source: 'live',
    selection: { baseline: { state: 'noBaseline', definitionHash: hash } },
  });
  s.repo.closeRun('run-gate-exec', {
    ended: '2026-12-21T09:01:00.000Z', status: 'done', gateVerdict: 'pass',
    projectHash: 'ph-crusher',
    summary: { total: 1, pass: 1, fail: 0, error: 0, skip: 0, unbound: 0, notRun: 0, simMs: 1, wallMs: 1 },
  });
  const created = await s.baseline.create({ label: 'B-EXEC-1' }, ENG);
  const session = await s.fat.createSession(
    { procedureId: 'FAT-EXEC', baselineId: created.id },
    ENG,
  );
  await s.fat.transitionSession(session.id, 'running', ENG);
  return { sessionId: session.id, baselineId: created.id };
}

describe('F2 execute bước auto (Q1)', () => {
  it('chạy CE-001: job done, run gắn baseline phiên, kết quả pass + evidence trace/tags, chạy lại supersedes', async () => {
    const s = setup();
    const { sessionId, baselineId } = await runningSession(s);
    const first = await s.fat.executeStep(sessionId, '4.1', {}, ENG);
    expect(first).toMatchObject({ sessionId, stepId: '4.1', testId: 'CE-001' });
    const job1 = await s.jobs.waitFor(first.jobId, 120_000);
    expect(job1?.state).toBe('done');
    const run = s.repo.getRun(first.runId);
    expect(run).toMatchObject({ status: 'done', baselineId });
    expect(s.repo.listRunTests(first.runId).map((t) => [t.testId, t.status])).toEqual([
      ['CE-001', 'PASS'],
    ]);
    const detail1 = await s.fat.sessionDetail(sessionId);
    const result1 = detail1.results.find((r) => r.current && r.stepId === '4.1');
    expect(result1).toMatchObject({ status: 'pass', runId: first.runId });
    expect(Array.isArray(result1?.evidence)).toBe(true);
    expect((result1?.evidence as unknown[]).length).toBe(2);
    expect(
      s.published.some(
        (p) => p.type === 'fat.execute' && (p.data as { phase?: string }).phase === 'done',
      ),
    ).toBe(true);

    const second = await s.fat.executeStep(sessionId, '4.1', {}, ENG);
    const job2 = await s.jobs.waitFor(second.jobId, 120_000);
    expect(job2?.state).toBe('done');
    const detail2 = await s.fat.sessionDetail(sessionId);
    const current = detail2.results.filter((r) => r.current && r.stepId === '4.1');
    expect(current).toHaveLength(1);
    expect(current[0]).toMatchObject({ runId: second.runId, supersedesId: result1?.id });
    expect(detail2.results.filter((r) => r.stepId === '4.1')).toHaveLength(2);
  }, 180_000);

  it('fail không khai punch dự phòng: job error FAT-E015, run còn, không kết quả giả; có punch thì ghi fail + punch', async () => {
    const s = setup();
    const { sessionId } = await runningSession(s);
    const noPunch = await s.fat.executeStep(sessionId, '4.2', {}, ENG);
    const job1 = await s.jobs.waitFor(noPunch.jobId, 120_000);
    expect(job1?.state).toBe('error');
    expect(JSON.stringify(job1)).toContain('FAT-E015');
    expect(s.repo.getRun(noPunch.runId)).toMatchObject({ status: 'done' });
    expect(
      (await s.fat.sessionDetail(sessionId)).results.filter((r) => r.stepId === '4.2'),
    ).toEqual([]);

    const withPunch = await s.fat.executeStep(
      sessionId, '4.2',
      { punch: { title: 'AF01 không chạy', severity: 'A' } },
      ENG,
    );
    const job2 = await s.jobs.waitFor(withPunch.jobId, 120_000);
    expect(job2?.state).toBe('done');
    const detail = await s.fat.sessionDetail(sessionId);
    expect(detail.results.find((r) => r.current && r.stepId === '4.2')).toMatchObject({
      status: 'fail', runId: withPunch.runId,
    });
    const punch = s.fat.listPunch().find((p) => p.title === 'AF01 không chạy');
    expect(punch).toMatchObject({ severity: 'A', status: 'open' });
    expect(punch?.source).toMatchObject({ sessionId, stepId: '4.2', runId: withPunch.runId });
  }, 180_000);

  it('dirty chặn FAT-E011 không tạo run; witness chạy bước bị 403', async () => {
    const s = setup();
    const { sessionId } = await runningSession(s);
    const runsBefore = s.repo.listRuns({ kind: 'test', limit: 50 }).total;
    await expect(s.fat.executeStep(sessionId, '4.1', {}, WIT)).rejects.toMatchObject({
      status: 403,
    } satisfies Partial<FatServiceError>);
    write(s.dir, 'fat/procedures/extra.yaml', 'kind: fat\n');
    await expect(s.fat.executeStep(sessionId, '4.1', {}, ENG)).rejects.toMatchObject({
      diagnostics: [expect.objectContaining({ code: 'FAT-E011' })],
    });
    expect(s.repo.listRuns({ kind: 'test', limit: 50 }).total).toBe(runsBefore);
  }, 60_000);

  it('capture trace/tags từ run của bước + screenshot PNG; capture run lạ FAT-E029', async () => {
    const s = setup();
    const { sessionId } = await runningSession(s);
    const exec = await s.fat.executeStep(sessionId, '4.1', {}, ENG);
    expect((await s.jobs.waitFor(exec.jobId, 120_000))?.state).toBe('done');
    const trace = await s.fat.captureEvidence(sessionId, '4.1', { kind: 'trace' }, WIT);
    expect(trace).toMatchObject({ kind: 'trace', runId: exec.runId, mime: 'application/json' });
    const tags = await s.fat.captureEvidence(sessionId, '4.1', { kind: 'tags' }, ENG);
    expect(tags).toMatchObject({ kind: 'tags', mime: 'text/csv' });
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const shot = await s.fat.captureEvidence(
      sessionId, '4.1',
      { kind: 'screenshot', contentBase64: png.toString('base64') },
      ENG,
    );
    expect(shot).toMatchObject({ kind: 'screenshot', mime: 'image/png' });
    await expect(
      s.fat.captureEvidence(sessionId, '4.1', { kind: 'trace', runId: 'run-khong-co' }, ENG),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'FAT-E029' })] });
    await expect(
      s.fat.captureEvidence(
        sessionId, '4.1',
        { kind: 'screenshot', contentBase64: Buffer.from('khong phai png').toString('base64') },
        ENG,
      ),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'FAT-E018' })] });
    // Gate đối kháng: run của phiên khác (cùng baseline/test) không
    // capture dán nhãn phiên này được.
    const detail = await s.fat.sessionDetail(sessionId);
    const other = await s.fat.createSession(
      { procedureId: 'FAT-EXEC', baselineId: detail.baselineId },
      ENG,
    );
    await s.fat.transitionSession(other.id, 'running', ENG);
    await expect(
      s.fat.captureEvidence(other.id, '4.1', { kind: 'trace', runId: exec.runId }, ENG),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'FAT-E029' })] });
  }, 180_000);
});
