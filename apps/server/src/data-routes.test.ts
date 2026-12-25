// Test REST /api/v1/data/* (M6 §7.4, P6.1.1): refs/impact/preview/
// apply/undo + vai trò engineer/witness/trainee + audit data.renamed.
import { cp, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const MOTOR = join(ROOT, 'examples', 'motor-interlock');
const servers: RunningServer[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
});

async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-data-routes-'));
  await cp(MOTOR, dir, { recursive: true });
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
    remoteAddress?: string;
  }) => server.fastify.inject(opts);
  return { dir, server, inject, witness, instructor, trainee };
}

describe('REST /api/v1/data/refs|impact', () => {
  it('refs trả entity/edge/diagnostics; impact where-used', async () => {
    const { inject } = await start();
    const refs = await inject({ method: 'GET', url: '/api/v1/data/refs' });
    expect(refs.statusCode).toBe(200);
    const body = refs.json<{ entities: Array<{ kind: string; id: string }>; edges: unknown[] }>();
    expect(body.entities.some((e) => e.kind === 'tag' && e.id === 'RUN_CMD')).toBe(true);
    expect(body.entities.some((e) => e.kind === 'equipment' && e.id === 'M01')).toBe(true);
    expect(body.edges.length).toBeGreaterThan(0);

    const impact = await inject({ method: 'GET', url: '/api/v1/data/impact?kind=tag&id=RUN_CMD' });
    expect(impact.statusCode).toBe(200);
    expect(impact.json<{ usedBy: unknown[] }>().usedBy.length).toBeGreaterThan(0);

    const missing = await inject({ method: 'GET', url: '/api/v1/data/impact?kind=tag&id=KHONG_CO' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json<{ error: { code: string } }>().error.code).toBe('REF-E004');
  });

  it('witness/instructor xem được, trainee 403', async () => {
    const { inject, witness, instructor, trainee } = await start();
    for (const [token, expected] of [
      [witness.token, 200],
      [instructor.token, 200],
      [trainee.token, 403],
    ] as const) {
      const res = await inject({
        method: 'GET',
        url: '/api/v1/data/refs',
        headers: { authorization: `Bearer ${token}` },
        remoteAddress: '192.168.1.50',
      });
      expect(res.statusCode).toBe(expected);
    }
  });
});

describe('REST /api/v1/data/rename/*', () => {
  it('preview diff → apply → file đổi + audit → undo byte-identical', async () => {
    const { dir, inject } = await start();
    const tagsBefore = await readFile(join(dir, 'tags', 'tags.yaml'), 'utf8');
    const preview = await inject({
      method: 'POST',
      url: '/api/v1/data/rename/preview',
      payload: { kind: 'tag', oldId: 'FAULT_LAMP', newId: 'FAULT_LAMP2' },
    });
    expect(preview.statusCode).toBe(200);
    const pbody = preview.json<{ blocked: boolean; files: Array<{ file: string; diff: string }> }>();
    expect(pbody.blocked).toBe(false);
    expect(pbody.files.some((f) => f.diff.includes('FAULT_LAMP2'))).toBe(true);

    const applied = await inject({
      method: 'POST',
      url: '/api/v1/data/rename/apply',
      payload: { kind: 'tag', oldId: 'FAULT_LAMP', newId: 'FAULT_LAMP2' },
    });
    expect(applied.statusCode).toBe(200);
    const undoId = applied.json<{ undoId: string }>().undoId;
    expect(await readFile(join(dir, 'tags', 'tags.yaml'), 'utf8')).toContain('FAULT_LAMP2');

    const audit = await inject({ method: 'GET', url: '/api/v1/audit?limit=20' });
    expect(audit.statusCode).toBe(200);
    expect(JSON.stringify(audit.json())).toContain('data.renamed');

    const undone = await inject({
      method: 'POST',
      url: '/api/v1/data/rename/undo',
      payload: { undoId },
    });
    expect(undone.statusCode).toBe(200);
    expect(await readFile(join(dir, 'tags', 'tags.yaml'), 'utf8')).toBe(tagsBefore);
  });

  it('witness preview được nhưng apply 403; trainee preview 403', async () => {
    const { inject, witness, trainee } = await start();
    const preview = await inject({
      method: 'POST',
      url: '/api/v1/data/rename/preview',
      headers: { authorization: `Bearer ${witness.token}` },
      payload: { kind: 'tag', oldId: 'FAULT_LAMP', newId: 'FAULT_LAMP2' },
      remoteAddress: '192.168.1.50',
    });
    expect(preview.statusCode).toBe(200);
    const applied = await inject({
      method: 'POST',
      url: '/api/v1/data/rename/apply',
      headers: { authorization: `Bearer ${witness.token}` },
      payload: { kind: 'tag', oldId: 'FAULT_LAMP', newId: 'FAULT_LAMP2' },
      remoteAddress: '192.168.1.50',
    });
    expect(applied.statusCode).toBe(403);
    const traineePreview = await inject({
      method: 'POST',
      url: '/api/v1/data/rename/preview',
      headers: { authorization: `Bearer ${trainee.token}` },
      payload: { kind: 'tag', oldId: 'FAULT_LAMP', newId: 'FAULT_LAMP2' },
      remoteAddress: '192.168.1.50',
    });
    expect(traineePreview.statusCode).toBe(403);
  });

  it('apply tên trùng → 422 REF-E003', async () => {
    const { inject } = await start();
    const res = await inject({
      method: 'POST',
      url: '/api/v1/data/rename/apply',
      payload: { kind: 'tag', oldId: 'FAULT_LAMP', newId: 'RUN_CMD' },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('REF-E003');
  });
});
