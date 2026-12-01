// Test API chạy test — @vcs/server (P3.8, M3 §11.2).
// Fastify inject (không mở cổng thật); chạy thật trên bản sao demo
// crusher-sequence bằng factory server (SoftPlc thật, mirror CLI).

import { cp, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { computeResultsHash, type RunResult, type SimulationFactory } from '@vcs/testing';
import { createServerSimulationFactory } from './test-factory.js';
import { registerTestRoutes } from './test-routes.js';

const ROOT = join(fileURLToPath(new URL('../../..', import.meta.url)));
const DEMO = join(ROOT, 'examples', 'crusher-sequence');

const apps: FastifyInstance[] = [];

afterEach(async () => {
  for (const app of apps.splice(0)) await app.close();
});

/** Copy demo thành project tạm (job ghi `.vcs/test-runs/` vào đây). */
async function makeTempProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-p38-test-'));
  await cp(DEMO, dir, { recursive: true });
  return dir;
}

async function makeApp(
  dir: string,
  createFactory?: () => SimulationFactory,
): Promise<FastifyInstance> {
  const app = Fastify();
  registerTestRoutes(app, dir, createFactory !== undefined ? { createFactory } : {});
  await app.ready();
  apps.push(app);
  return app;
}

async function startJob(
  app: FastifyInstance,
  payload: Record<string, unknown>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await app.inject({ method: 'POST', url: '/api/test/run', payload });
  return { status: res.statusCode, body: res.json<Record<string, unknown>>() };
}

/** Poll job tới done/error (tối đa timeoutMs). */
async function waitJob(
  app: FastifyInstance,
  id: string,
  timeoutMs = 60000,
): Promise<Record<string, unknown>> {
  const started = Date.now();
  for (;;) {
    const res = await app.inject({ method: 'GET', url: `/api/test/jobs/${id}` });
    const body = res.json<Record<string, unknown>>();
    if (body['status'] === 'done' || body['status'] === 'error') return body;
    if (Date.now() - started > timeoutMs) {
      throw new Error(`job ${id} không xong sau ${String(timeoutMs)} ms`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

describe('POST /api/test/run + GET jobs/results', () => {
  it('body không hợp lệ → 400', async () => {
    const dir = await makeTempProject();
    const app = await makeApp(dir);
    const { status } = await startJob(app, { files: [] });
    expect(status).toBe(400);
    const bad = await startJob(app, { files: 'tests/generated/ce.test.yaml' });
    expect(bad.status).toBe(400);
  });

  it('đường dẫn thoát project (`..`) → 400', async () => {
    const dir = await makeTempProject();
    const app = await makeApp(dir);
    const { status } = await startJob(app, { files: ['../secret.yaml'] });
    expect(status).toBe(400);
  });

  it('job không có → 404', async () => {
    const dir = await makeTempProject();
    const app = await makeApp(dir);
    const job = await app.inject({ method: 'GET', url: '/api/test/jobs/job-9999' });
    expect(job.statusCode).toBe(404);
    const res = await app.inject({ method: 'GET', url: '/api/test/results/job-9999' });
    expect(res.statusCode).toBe(404);
  });

  it(
    'chạy CE-001 thật (grep): 202 → done, PASS 1/1, hash nội bộ khớp, results.json lưu đĩa',
    { timeout: 120000 },
    async () => {
      const dir = await makeTempProject();
      const app = await makeApp(dir);
      const { status, body } = await startJob(app, {
        files: ['tests/generated/ce.test.yaml'],
        grep: 'CE-001',
      });
      expect(status).toBe(202);
      const jobId = body['jobId'] as string;
      expect(jobId).toMatch(/^job-\d+$/);
      const job = await waitJob(app, jobId);
      expect(job['status']).toBe('done');
      expect(job['summary']).toMatchObject({ total: 1, pass: 1, fail: 0, error: 0 });

      const res = await app.inject({ method: 'GET', url: `/api/test/results/${jobId}` });
      expect(res.statusCode).toBe(200);
      const results = res.json<RunResult>();
      expect(results.tests.map((t) => t.id)).toEqual(['CE-001']);
      expect(results.tests[0]?.status).toBe('PASS');
      expect(results.resultsHash).toBe(computeResultsHash(results.tests));

      const saved = JSON.parse(
        await readFile(join(dir, '.vcs', 'test-runs', jobId, 'results.json'), 'utf8'),
      ) as RunResult;
      expect(saved.summary).toEqual(results.summary);
      expect(saved.resultsHash).toBe(results.resultsHash);
    },
  );

  it(
    'đang chạy → job thứ hai 409 (B69)',
    { timeout: 120000 },
    async () => {
      const dir = await makeTempProject();
      const real = createServerSimulationFactory(dir);
      const slow: SimulationFactory = {
        name: 'slow-server',
        createHost: async (opts) => {
          await new Promise((r) => setTimeout(r, 500));
          return real.createHost(opts);
        },
      };
      const app = await makeApp(dir, () => slow);
      const first = await startJob(app, { files: ['tests/generated/ce.test.yaml'] });
      expect(first.status).toBe(202);
      const second = await startJob(app, { files: ['tests/generated/ce.test.yaml'] });
      expect(second.status).toBe(409);
      const job = await waitJob(app, first.body['jobId'] as string);
      expect(job['status']).toBe('done');
    },
  );

  it(
    'file test không tồn tại → job error, GET results 500',
    { timeout: 60000 },
    async () => {
      const dir = await makeTempProject();
      const app = await makeApp(dir);
      const { status, body } = await startJob(app, { files: ['tests/khong-co.yaml'] });
      expect(status).toBe(202);
      const job = await waitJob(app, body['jobId'] as string);
      expect(job['status']).toBe('error');
      expect(typeof job['error']).toBe('string');
      const res = await app.inject({
        method: 'GET',
        url: `/api/test/results/${String(body['jobId'])}`,
      });
      expect(res.statusCode).toBe(500);
    },
  );
});

describe('GET /api/test/chart + /api/test/macros', () => {
  it(
    'chart của kỳ vọng thật → SVG 200; thiếu exp → 404',
    { timeout: 120000 },
    async () => {
      const dir = await makeTempProject();
      const app = await makeApp(dir);
      const { body } = await startJob(app, {
        files: ['tests/generated/ce.test.yaml'],
        grep: 'CE-001',
      });
      const jobId = body['jobId'] as string;
      await waitJob(app, jobId);
      const res = await app.inject({ method: 'GET', url: `/api/test/results/${jobId}` });
      const results = res.json<RunResult>();
      const exp = results.tests[0]?.expectations[0];
      expect(exp).toBeDefined();
      const chart = await app.inject({
        method: 'GET',
        // exp.id dạng `CE-001#1` — phải encode (`#` là fragment nếu để trần).
        url: `/api/test/chart?jobId=${jobId}&testId=CE-001&expId=${encodeURIComponent(String(exp?.id))}`,
      });
      expect(chart.statusCode).toBe(200);
      expect(chart.headers['content-type']).toContain('image/svg+xml');
      expect(chart.body).toContain('<svg');
      const missing = await app.inject({
        method: 'GET',
        url: `/api/test/chart?jobId=${jobId}&testId=CE-001&expId=KHONG-CO`,
      });
      expect(missing.statusCode).toBe(404);
    },
  );

  it('macros liệt kê std.startEquipment', async () => {
    const dir = await makeTempProject();
    const app = await makeApp(dir);
    const res = await app.inject({ method: 'GET', url: '/api/test/macros' });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ macros: { name: string; params: string[] }[] }>();
    const names = body.macros.map((m) => m.name);
    expect(names).toContain('std.startEquipment');
    expect(body.macros.find((m) => m.name === 'std.startEquipment')?.params).toContain('eq');
  });
});

describe('POST/GET /api/test/report (B76)', () => {
  it(
    'job xong → build report 200 + preview HTML 200; job lạ → 404',
    { timeout: 120000 },
    async () => {
      const dir = await makeTempProject();
      const app = await makeApp(dir);
      const { body } = await startJob(app, {
        files: ['tests/generated/ce.test.yaml'],
        grep: 'CE-001',
      });
      const jobId = body['jobId'] as string;
      await waitJob(app, jobId);
      const built = await app.inject({
        method: 'POST',
        url: '/api/test/report',
        payload: { jobId },
      });
      expect(built.statusCode).toBe(200);
      expect(built.json()).toMatchObject({ url: `/api/test/report/${jobId}` });
      const preview = await app.inject({ method: 'GET', url: `/api/test/report/${jobId}` });
      expect(preview.statusCode).toBe(200);
      expect(preview.headers['content-type']).toContain('text/html');
      expect(preview.body).toContain('CE-001');
      const missing = await app.inject({ method: 'GET', url: '/api/test/report/job-9999' });
      expect(missing.statusCode).toBe(404);
      const traversal = await app.inject({ method: 'GET', url: '/api/test/report/..%2F..%2Fsecret' });
      expect(traversal.statusCode).toBe(400);
    },
  );
});
