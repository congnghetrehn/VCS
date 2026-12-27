// Test API loopcheck (P6.3.10 Q1–Q3=A docs/plans/P6.3.10.md):
// generate preview/commit, ma trận vai, loop-results/bulk chặn
// đúng trạng thái/tham số. Fixture crusher tổng hợp (X-009).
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
  const dir = await mkdtemp(join(tmpdir(), 'vcs-loop-api-'));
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
  return { inject, witness, instructor, trainee };
}

describe('API loopcheck', () => {
  it('generate preview/commit engineer; witness/instructor/trainee 403', async () => {
    const { inject, witness, instructor, trainee } = await start();
    const preview = await inject({
      method: 'POST', url: '/api/v1/fat/loopcheck/generate/preview',
      payload: { procedureId: 'LOOP-API', title: 'Loop API' },
    });
    expect(preview.statusCode).toBe(200);
    const body = preview.json<{ token: string; generated: number; unbound: number }>();
    expect(body.generated).toBe(63);
    expect(body.unbound).toBe(0); // AF01 FB/REF đã khai scaling % (hotfix 2026-12-27)

    for (const token of [witness.token, instructor.token, trainee.token]) {
      const denied = await inject({
        method: 'POST', url: '/api/v1/fat/loopcheck/generate/preview',
        headers: { authorization: `Bearer ${token}` },
        payload: { procedureId: 'LOOP-X', title: 'X' },
      });
      expect(denied.statusCode).toBe(403);
    }

    const commit = await inject({
      method: 'POST', url: '/api/v1/fat/loopcheck/generate/commit',
      payload: { token: body.token, etag: null },
    });
    expect(commit.statusCode).toBe(201);
    expect(commit.json<{ id: string; kind: string }>().kind).toBe('loopcheck');
  });

  it('loop-results phiên draft bị chặn; bulk thiếu confirm 400 LOOP-E003; tham số lạ 400', async () => {
    const { inject } = await start();
    const preview = await inject({
      method: 'POST', url: '/api/v1/fat/loopcheck/generate/preview',
      payload: { procedureId: 'LOOP-API2', title: 'Loop API 2' },
    });
    const { token } = preview.json<{ token: string }>();
    await inject({
      method: 'POST', url: '/api/v1/fat/loopcheck/generate/commit',
      payload: { token, etag: null },
    });
    const session = await inject({
      method: 'POST', url: '/api/v1/fat/sessions',
      payload: { procedureId: 'LOOP-API2' },
    });
    expect(session.statusCode).toBe(201);
    const sessionId = session.json<{ id: string }>().id;

    const write = await inject({
      method: 'POST',
      url: `/api/v1/fat/sessions/${sessionId}/steps/LC-CT01/loop-results`,
      payload: {
        points: [
          { pointId: 'pct0', measured: 0, unit: 'A', provenance: 'manual-entry' },
          { pointId: 'pct50', measured: 100, unit: 'A', provenance: 'manual-entry' },
          { pointId: 'pct100', measured: 200, unit: 'A', provenance: 'manual-entry' },
        ],
      },
    });
    expect(write.statusCode).toBe(409);

    const bulk = await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${sessionId}/loop-results/bulk`,
      payload: { confirm: false, entries: [{ stepId: 'LC-CT01', result: { status: 'na', reason: 'x' } }] },
    });
    expect(bulk.statusCode).toBe(400);
    expect(bulk.json<{ error: { code: string } }>().error.code).toBe('LOOP-E003');

    const badBody = await inject({
      method: 'POST', url: '/api/v1/fat/loopcheck/generate/preview',
      payload: { procedureId: 'LOOP-BAD', title: 'Bad', la: 1 },
    });
    expect(badBody.statusCode).toBe(400);
  });
});
