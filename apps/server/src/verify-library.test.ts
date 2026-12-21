// Test API thư viện kịch bản (M6 §9.1, P6.3.1): GET/preview/copy qua
// server thật trên bản sao crusher, ma trận vai §3.4 (xem viewData,
// copy chỉ engineer), audit verify.scenario.copied, VF-* lỗi rõ.

import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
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
  const dir = await mkdtemp(join(tmpdir(), 'vcs-verify-lib-'));
  await cp(CRUSHER, dir, { recursive: true });
  await rm(join(dir, 'run'), { recursive: true, force: true });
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
  return { dir, server, inject, witness, instructor, trainee };
}

describe('REST /api/v1/verify/library', () => {
  it('GET 33 template + sets; vai xem đúng §3.4', async () => {
    const { inject, witness, instructor, trainee } = await start();
    const res = await inject({ method: 'GET', url: '/api/v1/verify/library' });
    expect(res.statusCode).toBe(200);
    const body = res.json<{
      templates: { id: string; applicableEquipment: string[]; unavailable?: { phase: string } }[];
      sets: { id: string }[];
    }>();
    expect(body.templates).toHaveLength(33);
    expect(body.sets.map((s) => s.id)).toEqual(['smoke', 'regression', 'fat', 'sat']);
    const seq = body.templates.find((t) => t.id === 'core.sequence.group_start');
    expect(seq?.unavailable?.phase).toBe('P6.3.2');
    for (const [token, expected] of [
      [witness.token, 200],
      [instructor.token, 200],
      [trainee.token, 403],
    ] as const) {
      const get = await inject({
        method: 'GET',
        url: '/api/v1/verify/library',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(get.statusCode).toBe(expected);
    }
  }, 60_000);

  it('preview CR01 + unavailable + lỗi VF; copy engineer + audit + 409', async () => {
    const { dir, inject, witness } = await start();
    const preview = await inject({
      method: 'POST',
      url: '/api/v1/verify/library/preview',
      payload: { templateId: 'core.motor.start_stop', equipmentId: 'CR01' },
    });
    expect(preview.statusCode).toBe(200);
    const pbody = preview.json<{ tests: { id: string }[]; yaml: string }>();
    expect(pbody.tests.map((t) => t.id)).toEqual(['CR01_start_stop']);
    expect(pbody.yaml).toContain('generated: { source: scenario');

    const unavailable = await inject({
      method: 'POST',
      url: '/api/v1/verify/library/preview',
      payload: { templateId: 'core.pid.step_response' },
    });
    expect(unavailable.statusCode).toBe(200);
    const ubody = unavailable.json<{ tests: unknown[]; diagnostics: { code: string }[] }>();
    expect(ubody.tests).toEqual([]);
    expect(ubody.diagnostics[0]?.code).toBe('VF-W001');

    const missing = await inject({
      method: 'POST',
      url: '/api/v1/verify/library/preview',
      payload: { templateId: 'core.nope.nope', equipmentId: 'CR01' },
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json<{ error: { code: string } }>().error.code).toBe('VF-E005');

    // Witness không copy được (chỉ engineer).
    const denied = await inject({
      method: 'POST',
      url: '/api/v1/verify/library/copy',
      headers: { authorization: `Bearer ${witness.token}` },
      payload: { templateId: 'core.motor.start_stop' },
    });
    expect(denied.statusCode).toBe(403);

    const copy = await inject({
      method: 'POST',
      url: '/api/v1/verify/library/copy',
      payload: { templateId: 'core.motor.start_stop' },
    });
    expect(copy.statusCode).toBe(200);
    const cbody = copy.json<{ id: string; path: string; etag: string }>();
    expect(cbody.id).toBe('project.motor.start_stop');
    const text = await readFile(join(dir, 'scenarios', 'project.motor.start_stop.yaml'), 'utf8');
    expect(text).toContain('derivedFrom:');

    const conflict = await inject({
      method: 'POST',
      url: '/api/v1/verify/library/copy',
      payload: { templateId: 'core.motor.start_stop' },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json<{ error: { code: string } }>().error.code).toBe('VF-E006');

    const audit = await inject({ method: 'GET', url: '/api/v1/audit?limit=50' });
    expect(audit.statusCode).toBe(200);
    expect(audit.body).toContain('verify.scenario.copied');
  }, 60_000);
});
