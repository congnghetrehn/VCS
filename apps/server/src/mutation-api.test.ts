// Test API mutation (P6.3.12 Q1/Q2=A docs/plans/P6.3.12.md):
// mutants/run job/runs/classify/trend + ma trận vai
// engineer/witness/instructor/trainee trên crusher thật, mẫu nhỏ.
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CRUSHER = join(ROOT, 'examples', 'crusher-sequence');
const servers: RunningServer[] = [];
const dirs: string[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-mut-api-'));
  dirs.push(dir);
  await cp(CRUSHER, dir, { recursive: true });
  await rm(join(dir, '.vcs'), { recursive: true, force: true });
  const witness = generateRoleToken('witness');
  const instructor = generateRoleToken('instructor');
  const trainee = generateRoleToken('trainee');
  const server = await createServer(dir, {
    config: { port: 0, host: '0.0.0.0' },
    silent: true,
    auth: {
      tokenHashes: {
        witness: witness.hash,
        instructor: instructor.hash,
        trainee: trainee.hash,
      },
    },
  });
  servers.push(server);
  const inject = (opts: {
    method: 'GET' | 'POST';
    url: string;
    headers?: Record<string, string>;
    payload?: Record<string, unknown>;
  }) => server.fastify.inject(opts);
  return { server, dir, inject, witness, instructor, trainee };
}

describe('API /api/v1/verify/mutation', () => {
  it(
    'mutants 155 → run job mẫu 6 → classify alive → trend; ma trận vai',
    { timeout: 240_000 },
    async () => {
      const { inject, witness, instructor, trainee } = await start();
      const wit = { authorization: `Bearer ${witness.token}` };
      const ins = { authorization: `Bearer ${instructor.token}` };
      const tra = { authorization: `Bearer ${trainee.token}` };

      for (const headers of [wit, ins]) {
        const list = await inject({
          method: 'GET',
          url: '/api/v1/verify/mutation/mutants',
          headers,
        });
        expect(list.statusCode).toBe(200);
        expect(list.json<{ total: number }>().total).toBe(155);
      }
      expect(
        (
          await inject({
            method: 'GET',
            url: '/api/v1/verify/mutation/mutants',
            headers: tra,
          })
        ).statusCode,
      ).toBe(403);

      // Witness không chạy được; tham số lạ 400 MUT-E001.
      expect(
        (
          await inject({
            method: 'POST',
            url: '/api/v1/verify/mutation/run',
            headers: wit,
            payload: { sample: 6, seed: 1 },
          })
        ).statusCode,
      ).toBe(403);
      const badBody = await inject({
        method: 'POST',
        url: '/api/v1/verify/mutation/run',
        payload: { sample: 6, la: true },
      });
      expect(badBody.statusCode).toBe(400);
      expect(badBody.json<{ error: { code: string } }>().error.code).toBe(
        'MUT-E001',
      );

      const submitted = await inject({
        method: 'POST',
        url: '/api/v1/verify/mutation/run',
        payload: { sample: 6, seed: 1, workers: 3 },
      });
      expect(submitted.statusCode).toBe(200);
      const jobId = submitted.json<{ id: string }>().id;

      // Poll job tới done.
      let state = '';
      for (let i = 0; i < 240 && state !== 'done'; i += 1) {
        const job = await inject({
          method: 'GET',
          url: `/api/v1/jobs/${jobId}`,
        });
        state = job.json<{ state: string }>().state;
        if (state === 'error' || state === 'cancelled') break;
        if (state !== 'done') {
          await new Promise((r) => setTimeout(r, 1000));
        }
      }
      expect(state).toBe('done');

      const runs = await inject({
        method: 'GET',
        url: '/api/v1/verify/mutation/runs',
        headers: wit,
      });
      expect(runs.statusCode).toBe(200);
      const items = runs.json<{
        items: Array<{ id: string; status: string; score?: { killed: number } }>;
      }>().items;
      expect(items).toHaveLength(1);
      expect(items[0]?.status).toBe('done');
      expect(items[0]?.score?.killed).toBe(4);
      const runId = items[0]?.id ?? '';

      const detail = await inject({
        method: 'GET',
        url: `/api/v1/verify/mutation/runs/${runId}`,
      });
      expect(detail.statusCode).toBe(200);
      expect(
        detail.json<{ results: unknown[] }>().results,
      ).toHaveLength(6);
      expect(
        (
          await inject({
            method: 'GET',
            url: '/api/v1/verify/mutation/runs/run-khong-co',
          })
        ).statusCode,
      ).toBe(404);

      // Phân loại: witness 403, engineer ok, killed 422 MUT-E005.
      expect(
        (
          await inject({
            method: 'POST',
            url: `/api/v1/verify/mutation/runs/${runId}/classify`,
            headers: wit,
            payload: {
              mutantId: 'M-ORD-OB1-64-1',
              kind: 'equivalent',
              reason: 'gán độc lập',
            },
          })
        ).statusCode,
      ).toBe(403);
      const killedClassify = await inject({
        method: 'POST',
        url: `/api/v1/verify/mutation/runs/${runId}/classify`,
        payload: {
          mutantId: 'M-NEG-FB_Motor-39-1',
          kind: 'equivalent',
          reason: 'thử sai',
        },
      });
      expect(killedClassify.statusCode).toBe(422);
      expect(
        killedClassify.json<{ error: { code: string } }>().error.code,
      ).toBe('MUT-E005');
      const classified = await inject({
        method: 'POST',
        url: `/api/v1/verify/mutation/runs/${runId}/classify`,
        payload: {
          mutantId: 'M-ORD-OB1-64-1',
          kind: 'equivalent',
          reason: 'Hoán đổi 2 gán output độc lập',
        },
      });
      expect(classified.statusCode).toBe(200);
      expect(
        classified.json<{ score: { classifiedDenominator: number } }>().score
          .classifiedDenominator,
      ).toBe(5);

      const trend = await inject({
        method: 'GET',
        url: '/api/v1/verify/mutation/trend',
        headers: ins,
      });
      expect(trend.statusCode).toBe(200);
      expect(
        trend.json<{ latest?: { runId: string } }>().latest?.runId,
      ).toBe(runId);

      // Hủy run đã đóng → 409 MUT-E004.
      const cancel = await inject({
        method: 'POST',
        url: `/api/v1/verify/mutation/runs/${runId}/cancel`,
        payload: {},
      });
      expect(cancel.statusCode).toBe(409);
    },
  );
});
