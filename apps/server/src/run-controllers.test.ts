// Test controllers API P6.2.4: builtin SoftPlc view/capability/metrics
// null có lý do, stop/run/reset + audit, vai §3.4, id lạ 404 RUN-E005.
import { cp, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CRUSHER = join(ROOT, 'examples', 'crusher-sequence');
const servers: RunningServer[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
});

async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-run-controllers-'));
  await cp(CRUSHER, dir, { recursive: true });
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
  return { server, witness, instructor, trainee };
}

interface ControllersBody {
  items: Array<{
    id: string; kind: string; vendor?: string; state: string; scanCount: number;
    capabilities: { snapshot: boolean; deterministic: boolean };
    metrics: { rttMsAvg: number | null; missingReason?: string };
    actions: Array<{ action: string; available: boolean }>;
  }>;
}

describe('REST /api/v1/run/controllers', () => {
  it('view builtin PLC1: capability snapshot/deterministic, metrics null + lý do', async () => {
    const { server } = await start();
    expect(server.service.step(3).ok).toBe(true);
    const res = await server.fastify.inject({ method: 'GET', url: '/api/v1/run/controllers' });
    expect(res.statusCode).toBe(200);
    const body = res.json<ControllersBody>();
    expect(body.items).toHaveLength(1);
    const plc = body.items[0];
    expect(plc?.id).toBe('PLC1');
    expect(plc?.kind).toBe('builtin');
    expect(plc?.vendor).toBe('siemens');
    expect(plc?.capabilities).toEqual({ snapshot: true, deterministic: true });
    expect(plc?.scanCount).toBeGreaterThan(0);
    expect(plc?.metrics.rttMsAvg).toBeNull();
    expect(plc?.metrics.missingReason).toContain('chưa có nguồn đo');
    expect(plc?.actions.every((a) => a.available)).toBe(true);
  });

  it('stop → state STOP, run → RUN, reset khi không RUNNING; audit controller.command', async () => {
    const { server } = await start();
    const inject = server.fastify.inject.bind(server.fastify);
    expect(server.service.step(2).ok).toBe(true);
    const stop = await inject({
      method: 'POST', url: '/api/v1/run/controllers/PLC1/command', payload: { action: 'stop' },
    });
    expect(stop.statusCode).toBe(200);
    expect(stop.json<ControllersBody>().items[0]?.state).toBe('STOP');
    const run = await inject({
      method: 'POST', url: '/api/v1/run/controllers/PLC1/command', payload: { action: 'run' },
    });
    expect(run.statusCode).toBe(200);
    expect(run.json<ControllersBody>().items[0]?.state).toBe('RUN');
    const reset = await inject({
      method: 'POST', url: '/api/v1/run/controllers/PLC1/command', payload: { action: 'reset' },
    });
    expect(reset.statusCode).toBe(200);
    const audit = await inject({ method: 'GET', url: '/api/v1/audit?limit=100' });
    const commands = audit
      .json<{ items: Array<{ action: string; detail?: { command?: string } }> }>()
      .items.filter((i) => i.action === 'controller.command')
      .map((i) => i.detail?.command);
    expect(commands).toEqual(expect.arrayContaining(['stop', 'run', 'reset']));
  });

  it('vai: witness xem không lệnh, instructor lệnh, trainee 403; id lạ 404', async () => {
    const { server, witness, instructor, trainee } = await start();
    const inject = server.fastify.inject.bind(server.fastify);
    for (const [token, getExpected, postExpected] of [
      [witness.token, 200, 403],
      [instructor.token, 200, 200],
      [trainee.token, 403, 403],
    ] as const) {
      const get = await inject({
        method: 'GET', url: '/api/v1/run/controllers',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(get.statusCode).toBe(getExpected);
      const post = await inject({
        method: 'POST', url: '/api/v1/run/controllers/PLC1/command',
        headers: { authorization: `Bearer ${token}` }, payload: { action: 'run' },
      });
      expect(post.statusCode).toBe(postExpected);
    }
    const missing = await inject({
      method: 'POST', url: '/api/v1/run/controllers/NOPE/command', payload: { action: 'run' },
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json<{ error: { code: string } }>().error.code).toBe('RUN-E005');
  });
});
