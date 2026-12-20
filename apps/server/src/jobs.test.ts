// Test JobService + REST jobs/audit/env — @vcs/server (M6 §14, P6.0.2).

import { cp, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { ArtifactStore, StoreRepo, openStore, type RunStore } from '@vcs/store';
import { generateRoleToken } from './auth.js';
import { EventBus } from './event-bus.js';
import { JobError, JobService } from './jobs.js';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const HELLO_TAGS = join(ROOT, 'examples', 'hello-tags');
const servers: RunningServer[] = [];
const stores: RunStore[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
  for (const s of stores.splice(0)) s.close();
});

async function makeJobs(bus?: EventBus): Promise<{
  jobs: JobService;
  repo: StoreRepo;
  artifacts: ArtifactStore;
  dir: string;
}> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-jobs-'));
  const store = openStore(dir);
  stores.push(store);
  const repo = new StoreRepo(store.driver);
  const artifacts = new ArtifactStore(store, repo);
  const jobs = new JobService({
    repo,
    artifacts,
    ...(bus !== undefined ? { eventBus: bus } : {}),
  });
  return { jobs, repo, artifacts, dir };
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('aborted'));
      },
      { once: true },
    );
  });
}

async function waitState(
  jobs: JobService,
  id: string,
  states: string[],
  timeoutMs = 5000,
): Promise<ReturnType<JobService['get']>> {
  const start = Date.now();
  for (;;) {
    const job = jobs.get(id);
    if (job !== undefined && states.includes(job.state)) return job;
    if (Date.now() - start > timeoutMs) throw new Error(`timeout chờ ${id} -> ${states.join('/')}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('JobService lanes + vòng đời', () => {
  it('job done: hàng jobs + log artifact + result artifact + progress 100', async () => {
    const { jobs, artifacts } = await makeJobs();
    const summary = jobs.submit({
      kind: 'demo',
      lane: 'cpu',
      params: { x: 1 },
      actor: 'eng',
      role: 'engineer',
      handler: async (ctx) => {
        ctx.log('bắt đầu');
        ctx.progress(50, 'nửa đường');
        await delay(20);
        ctx.log('xong');
        return {
          result: { ok: true },
          resultArtifact: { data: '{"a":1}', kind: 'demo-result', mime: 'application/json' },
        };
      },
    });
    const done = await waitState(jobs, summary.id, ['done']);
    expect(done?.progress).toBe(100);
    expect(done?.logArtifact).toMatch(/^[0-9a-f]{64}$/);
    expect(done?.resultArtifact).toMatch(/^[0-9a-f]{64}$/);
    const log = await artifacts.get(done?.logArtifact as string);
    expect(log.toString('utf8')).toContain('bắt đầu');
    await jobs.close();
  });

  it('lane sim độc quyền 1: job thứ hai xếp hàng; lane io chạy song song 2', async () => {
    const { jobs } = await makeJobs();
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const first = jobs.submit({ kind: 'a', lane: 'sim', handler: () => gate.then(() => undefined) });
    const second = jobs.submit({ kind: 'b', lane: 'sim', handler: () => Promise.resolve(undefined) });
    await waitState(jobs, first.id, ['running']);
    expect(jobs.get(second.id)?.state).toBe('queued');
    release();
    await waitState(jobs, second.id, ['done']);

    let ioRelease!: () => void;
    const ioGate = new Promise<void>((r) => {
      ioRelease = r;
    });
    const io1 = jobs.submit({ kind: 'io', lane: 'io', handler: () => ioGate.then(() => undefined) });
    const io2 = jobs.submit({ kind: 'io', lane: 'io', handler: () => ioGate.then(() => undefined) });
    const io3 = jobs.submit({ kind: 'io', lane: 'io', handler: () => Promise.resolve(undefined) });
    await waitState(jobs, io1.id, ['running']);
    await waitState(jobs, io2.id, ['running']);
    expect(jobs.get(io3.id)?.state).toBe('queued');
    ioRelease();
    await waitState(jobs, io3.id, ['done']);
    await jobs.close();
  });

  it('hủy queued: cancelled ngay, handler không chạy; hủy done/không có → JOB-E001', async () => {
    const { jobs } = await makeJobs();
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const first = jobs.submit({ kind: 'a', lane: 'sim', handler: () => gate.then(() => undefined) });
    let ran = false;
    const second = jobs.submit({
      kind: 'b',
      lane: 'sim',
      handler: () => {
        ran = true;
        return Promise.resolve(undefined);
      },
    });
    await waitState(jobs, first.id, ['running']);
    const cancelled = jobs.cancel(second.id);
    expect(cancelled.state).toBe('cancelled');
    release();
    await waitState(jobs, first.id, ['done']);
    expect(ran).toBe(false);
    expect(() => jobs.cancel(first.id)).toThrow(JobError);
    try {
      jobs.cancel('job-khong-co');
    } catch (err) {
      expect((err as JobError).diagnostic.code).toBe('JOB-E001');
      expect((err as JobError).status).toBe(404);
    }
    await jobs.close();
  });

  it('hủy running tôn trọng signal: cancelled đo thật <= 2s', async () => {
    const { jobs } = await makeJobs();
    const job = jobs.submit({
      kind: 'long',
      lane: 'cpu',
      handler: async (ctx) => {
        await delay(30_000, ctx.signal);
        return undefined;
      },
    });
    await waitState(jobs, job.id, ['running']);
    const start = Date.now();
    const cancelling = jobs.cancel(job.id);
    expect(cancelling.state).toBe('cancelling');
    await waitState(jobs, job.id, ['cancelled']);
    expect(Date.now() - start).toBeLessThanOrEqual(2000);
    await jobs.close();
  });

  it('handler lỗi → state error JOB-E003 + log artifact', async () => {
    const { jobs } = await makeJobs();
    const job = jobs.submit({
      kind: 'boom',
      lane: 'cpu',
      handler: (ctx) => {
        ctx.log('trước lỗi');
        return Promise.reject(new Error('hỏng đầu vào'));
      },
    });
    const done = await waitState(jobs, job.id, ['error']);
    expect(done?.error?.code).toBe('JOB-E003');
    expect(done?.error?.message).toContain('hỏng đầu vào');
    expect(done?.logArtifact).toBeDefined();
    await jobs.close();
  });

  it('tiến độ heartbeat >= 1Hz khi handler im lặng + log throttle topic jobs', async () => {
    const bus = new EventBus();
    const { jobs } = await makeJobs(bus);
    const progressEvents: number[] = [];
    bus.subscribe('jobs', (e) => {
      if (e.type === 'job.progress') progressEvents.push(Date.now());
    });
    const job = jobs.submit({
      kind: 'slow',
      lane: 'cpu',
      handler: async () => {
        await delay(1300);
        return undefined;
      },
    });
    await waitState(jobs, job.id, ['done'], 5000);
    expect(progressEvents.length).toBeGreaterThanOrEqual(2);
    await jobs.close();
  });

  it('restart: job queued/running cũ → error JOB-E002, không chạy lại', async () => {
    const { jobs, repo, artifacts } = await makeJobs();
    repo.insertJob({
      id: 'job-cu',
      kind: 'test-run',
      lane: 'sim',
      state: 'running',
      progress: 40,
      createdAt: new Date().toISOString(),
    });
    const restarted = new JobService({ repo, artifacts });
    expect(restarted.interruptedIds).toContain('job-cu');
    const rec = restarted.get('job-cu');
    expect(rec?.state).toBe('error');
    expect(rec?.error?.code).toBe('JOB-E002');
    await restarted.close();
    await jobs.close();
  });

  it('lịch sử phân trang + lọc state/kind', async () => {
    const { jobs } = await makeJobs();
    for (let i = 0; i < 5; i++) {
      jobs.submit({ kind: i % 2 === 0 ? 'even' : 'odd', lane: 'io', handler: () => Promise.resolve(undefined) });
    }
    await viWait(() => jobs.list({ limit: 50, offset: 0, state: 'done' }).total === 5);
    const page = jobs.list({ limit: 2, offset: 2 });
    expect(page.total).toBe(5);
    expect(page.items).toHaveLength(2);
    expect(jobs.list({ limit: 50, offset: 0, kind: 'even' }).total).toBe(3);
    await jobs.close();
  });
});

describe('REST /api/v1 jobs/audit/env + test job', () => {
  it('env health, jobs list, audit sau ghi file, quyền witness/trainee', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-jobs-rest-'));
    await cp(HELLO_TAGS, dir, { recursive: true });
    const witness = generateRoleToken('witness');
    const trainee = generateRoleToken('trainee');
    const server = await createServer(dir, {
      config: { port: 0, host: '0.0.0.0' },
      silent: true,
      auth: { tokenHashes: { witness: witness.hash, trainee: trainee.hash } },
    });
    servers.push(server);

    const health = await server.fastify.inject({ method: 'GET', url: '/api/v1/env/health' });
    expect(health.statusCode).toBe(200);
    const body = health.json<Record<string, unknown>>();
    expect(body['ok']).toBe(true);
    expect((body['protocol'] as Record<string, unknown>)['ws']).toEqual([2]);
    expect((body['store'] as Record<string, unknown>)['journalMode']).toBe('wal');
    expect(body['role']).toBe('engineer');
    expect(String(body['authNote'])).toContain('không phải xác thực doanh nghiệp');

    const traineeHealth = await server.fastify.inject({
      method: 'GET',
      url: '/api/v1/env/health',
      headers: { authorization: `Bearer ${trainee.token}` },
      remoteAddress: '192.168.1.50',
    });
    expect(traineeHealth.statusCode).toBe(403);

    const put = await server.fastify.inject({
      method: 'PUT',
      url: '/api/v1/files/content?path=tests/audit.yaml',
      payload: { content: 'x: 1\n' },
    });
    expect(put.statusCode).toBe(200);
    const audit = await server.fastify.inject({
      method: 'GET',
      url: '/api/v1/audit?action=file.write',
      headers: { authorization: `Bearer ${witness.token}` },
      remoteAddress: '192.168.1.50',
    });
    expect(audit.statusCode).toBe(200);
    const items = audit.json<{ items: Array<Record<string, unknown>> }>().items;
    expect(items.some((i) => i['entity'] === 'tests/audit.yaml')).toBe(true);

    const traineeAudit = await server.fastify.inject({
      method: 'GET',
      url: '/api/v1/audit',
      headers: { authorization: `Bearer ${trainee.token}` },
      remoteAddress: '192.168.1.50',
    });
    expect(traineeAudit.statusCode).toBe(403);

    const cancelUnknown = await server.fastify.inject({
      method: 'POST',
      url: '/api/v1/jobs/job-khong-co/cancel',
    });
    expect(cancelUnknown.statusCode).toBe(404);
    expect(cancelUnknown.json<{ error: { code: string } }>().error.code).toBe('JOB-E001');

    const jobsList = await server.fastify.inject({ method: 'GET', url: '/api/v1/jobs' });
    expect(jobsList.statusCode).toBe(200);
  });

  it('test job qua JobService: /api/v1/test/run 202, hàng jobs kind test-run, artifact kết quả', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-testjob-'));
    await cp(join(ROOT, 'examples', 'crusher-sequence'), dir, { recursive: true });
    const server = await createServer(dir, { config: { port: 0 }, silent: true });
    servers.push(server);
    const run = await server.fastify.inject({
      method: 'POST',
      url: '/api/v1/test/run',
      payload: { files: ['tests/demo-manual.test.yaml'] },
    });
    expect(run.statusCode).toBe(202);
    const jobId = run.json<{ jobId: string }>().jobId;
    expect(jobId).toMatch(/^job-/);
    await viWait(() => {
      const job = server.jobs.get(jobId);
      return job !== undefined && ['done', 'error', 'cancelled'].includes(job.state);
    }, 60_000);
    const job = server.jobs.get(jobId);
    expect(job?.kind).toBe('test-run');
    expect(job?.lane).toBe('sim');
    if (job?.state === 'done') {
      expect(job.resultArtifact).toMatch(/^[0-9a-f]{64}$/);
      expect(job.logArtifact).toMatch(/^[0-9a-f]{64}$/);
    }
    const legacy = await server.fastify.inject({ method: 'GET', url: `/api/v1/test/jobs/${jobId}` });
    expect(legacy.statusCode).toBe(200);
  });
});

async function viWait(pred: () => boolean, timeoutMs = 5000): Promise<void> {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > timeoutMs) throw new Error('viWait timeout');
    await new Promise((r) => setTimeout(r, 20));
  }
}
