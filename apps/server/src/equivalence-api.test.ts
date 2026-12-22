// Test API equivalence (P6.3.11 Q1=A docs/plans/P6.3.11.md):
// definitions/validate/run job/runs/series/accept + ma trận vai
// engineer/witness/instructor/trainee trên crusher thật.
import { cp, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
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
  const dir = await mkdtemp(join(tmpdir(), 'vcs-eq-api-'));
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
      tokenHashes: { witness: witness.hash, instructor: instructor.hash, trainee: trainee.hash },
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

describe('API /api/v1/verify/equivalence', () => {
  it('recording → definition → run job identical → runs/series; ma trận vai', async () => {
    const { server, dir, inject, witness, instructor, trainee } = await start();
    const wit = { authorization: `Bearer ${witness.token}` };
    const ins = { authorization: `Bearer ${instructor.token}` };
    const tra = { authorization: `Bearer ${trainee.token}` };

    // Recording FN01 qua API + service step.
    const recStart = await inject({
      method: 'POST', url: '/api/v1/run/recordings/start', payload: { label: 'eq-api' },
    });
    expect(recStart.statusCode).toBe(200);
    const recordingId = recStart.json<{ id: string }>().id;
    expect(server.service.tagWrite('ESTOP_OK', true).ok).toBe(true);
    expect(server.service.tagWrite('STOP_FN01', true).ok).toBe(true);
    expect(server.service.tagWrite('START_FN01', true).ok).toBe(true);
    expect(server.service.step(30).ok).toBe(true);
    const recStop = await inject({
      method: 'POST', url: '/api/v1/run/recordings/stop', payload: {},
    });
    expect(recStop.statusCode).toBe(200);

    await mkdir(join(dir, 'verify', 'equivalence'), { recursive: true });
    await writeFile(
      join(dir, 'verify', 'equivalence', 'EQ-API.yaml'),
      [
        'id: EQ-API',
        `reference: { kind: recording-trace, recording: ${recordingId} }`,
        'candidate: { kind: controller, controller: PLC1 }',
        `inputs: { mode: openLoop, source: { recording: ${recordingId} } }`,
        "compare: { tags: ['FN01_RUN_CMD', 'FAULT_FN01'] }",
        '',
      ].join('\n'),
      'utf8',
    );

    // Xem: witness/instructor 200, trainee 403.
    for (const headers of [wit, ins]) {
      const list = await inject({
        method: 'GET', url: '/api/v1/verify/equivalence/definitions', headers,
      });
      expect(list.statusCode).toBe(200);
      expect(list.json<{ items: Array<{ id: string }> }>().items[0]?.id).toBe('EQ-API');
    }
    expect((await inject({
      method: 'GET', url: '/api/v1/verify/equivalence/definitions', headers: tra,
    })).statusCode).toBe(403);
    expect((await inject({
      method: 'GET', url: '/api/v1/verify/equivalence/definitions/EQ-API',
    })).statusCode).toBe(200);
    expect((await inject({
      method: 'GET', url: '/api/v1/verify/equivalence/definitions/KHONG-CO',
    })).statusCode).toBe(404);

    // Validate nháp + tham số lạ 400 EQ-E001.
    const validated = await inject({
      method: 'POST', url: '/api/v1/verify/equivalence/definitions/validate',
      payload: { definitionId: 'EQ-API' },
    });
    expect(validated.statusCode).toBe(200);
    expect(validated.json<{ ok: boolean }>().ok).toBe(true);
    const badBody = await inject({
      method: 'POST', url: '/api/v1/verify/equivalence/definitions/validate',
      payload: { definitionId: 'EQ-API', la: true },
    });
    expect(badBody.statusCode).toBe(400);
    expect(badBody.body).toContain('EQ-E001');

    // Chạy: witness/instructor/trainee 403, engineer job lane sim.
    for (const headers of [wit, ins, tra]) {
      expect((await inject({
        method: 'POST', url: '/api/v1/verify/equivalence/run',
        headers, payload: { definitionId: 'EQ-API' },
      })).statusCode).toBe(403);
    }
    const run = await inject({
      method: 'POST', url: '/api/v1/verify/equivalence/run',
      payload: { definitionId: 'EQ-API' },
    });
    expect(run.statusCode).toBe(200);
    const job = run.json<{ id: string; lane: string; kind: string }>();
    expect(job.lane).toBe('sim');
    expect(job.kind).toBe('equivalence-run');
    let state = '';
    for (let i = 0; i < 100 && state !== 'done' && state !== 'error'; i += 1) {
      const poll = await inject({ method: 'GET', url: `/api/v1/jobs/${job.id}` });
      state = poll.json<{ state: string }>().state;
      if (state !== 'done' && state !== 'error') {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    expect(state).toBe('done');

    const runs = await inject({ method: 'GET', url: '/api/v1/verify/equivalence/runs' });
    expect(runs.statusCode).toBe(200);
    const items = runs.json<{
      items: Array<{ id: string; scorePercent: number; verdict: string }>;
    }>().items;
    expect(items).toHaveLength(1);
    expect(items[0]?.scorePercent).toBe(100);
    expect(items[0]?.verdict).toBe('pass');
    const runId = items[0]?.id ?? '';

    const detail = await inject({
      method: 'GET', url: `/api/v1/verify/equivalence/runs/${runId}`, headers: wit,
    });
    expect(detail.statusCode).toBe(200);
    const series = await inject({
      method: 'GET',
      url: `/api/v1/verify/equivalence/runs/${runId}/tags/FN01_RUN_CMD/series`,
    });
    expect(series.statusCode).toBe(200);
    expect(series.json<{ classification: string }>().classification).toBe('identical');

    // Accept tag identical → 422 EQ-E008; witness accept 403.
    const accept = await inject({
      method: 'POST', url: `/api/v1/verify/equivalence/runs/${runId}/accept`,
      payload: { tag: 'FN01_RUN_CMD', reason: 'thử' },
    });
    expect(accept.statusCode).toBe(422);
    expect(accept.body).toContain('EQ-E008');
    expect((await inject({
      method: 'POST', url: `/api/v1/verify/equivalence/runs/${runId}/accept`,
      headers: wit, payload: { tag: 'FN01_RUN_CMD', reason: 'thử' },
    })).statusCode).toBe(403);
    const accepted = await inject({
      method: 'GET', url: `/api/v1/verify/equivalence/runs/${runId}/accepted`,
    });
    expect(accepted.json<{ items: unknown[] }>().items).toEqual([]);
  }, 180000);
});
