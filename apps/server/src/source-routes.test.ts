// Test REST /api/v1/data/sources* (P6.1.2 commit 3): ma trận vai
// OQ-487 (engineer ghi, witness/instructor xem, trainee không thấy),
// upload raw, preview/commit/delete + audit source.*.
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

const MOTOR_CSV = [
  'Equipment ID,Model,Rated Power (kW),Rated Current (A)',
  'M01,motor_dol,55,102',
  '',
].join('\n');

async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-source-routes-'));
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
  return { dir, server, witness, instructor, trainee };
}

function upload(server: RunningServer, headers: Record<string, string> = {}) {
  return server.fastify.inject({
    method: 'POST',
    url: '/api/v1/data/sources',
    headers: {
      'content-type': 'application/octet-stream',
      'x-vcs-kind': 'motor-list',
      'x-vcs-name': 'Motors',
      'x-vcs-filename': 'motors.csv',
      ...headers,
    },
    payload: Buffer.from(MOTOR_CSV),
  });
}

describe('REST /api/v1/data/sources', () => {
  it('upload raw → preview → commit → list imported → delete chỉ xóa mục sổ', async () => {
    const { dir, server } = await start();
    const added = await upload(server);
    expect(added.statusCode).toBe(201);
    const view = added.json<{ id: string; computedStatus: string; path: string }>();
    expect(view.computedStatus).toBe('new');

    const preview = await server.fastify.inject({
      method: 'POST', url: `/api/v1/data/sources/${view.id}/preview`, payload: {},
    });
    expect(preview.statusCode).toBe(200);
    const pbody = preview.json<{ hash: string; blocked: boolean; files: Array<{ diff: string }> }>();
    expect(pbody.blocked).toBe(false);

    const commit = await server.fastify.inject({
      method: 'POST', url: `/api/v1/data/sources/${view.id}/commit`,
      payload: { expectedHash: pbody.hash },
    });
    expect(commit.statusCode).toBe(200);
    expect(commit.json<{ ok: boolean }>().ok).toBe(true);
    expect(await readFile(join(dir, 'plant', 'equipment.yaml'), 'utf8')).toContain('ratedCurrentA');

    const list = await server.fastify.inject({ method: 'GET', url: '/api/v1/data/sources' });
    const sources = list.json<{ sources: Array<{ computedStatus: string }> }>().sources;
    expect(sources[0]?.computedStatus).toBe('imported');

    const removed = await server.fastify.inject({
      method: 'DELETE', url: `/api/v1/data/sources/${view.id}`,
    });
    expect(removed.statusCode).toBe(200);
    const after = await server.fastify.inject({ method: 'GET', url: '/api/v1/data/sources' });
    expect(after.json<{ sources: unknown[] }>().sources).toEqual([]);
    // Dữ liệu đã import còn nguyên.
    expect(await readFile(join(dir, 'plant', 'equipment.yaml'), 'utf8')).toContain('ratedCurrentA');
  });

  it('ma trận vai: witness/instructor xem+preview, không ghi; trainee 403 mọi route', async () => {
    const { server, witness, instructor, trainee } = await start();
    const added = await upload(server);
    const id = added.json<{ id: string }>().id;
    for (const token of [witness.token, instructor.token]) {
      const headers = { authorization: `Bearer ${token}` };
      const list = await server.fastify.inject({
        method: 'GET', url: '/api/v1/data/sources', headers, remoteAddress: '192.168.1.50',
      });
      expect(list.statusCode).toBe(200);
      const preview = await server.fastify.inject({
        method: 'POST', url: `/api/v1/data/sources/${id}/preview`,
        headers, payload: {}, remoteAddress: '192.168.1.50',
      });
      expect(preview.statusCode).toBe(200);
      const commit = await server.fastify.inject({
        method: 'POST', url: `/api/v1/data/sources/${id}/commit`,
        headers, payload: {}, remoteAddress: '192.168.1.50',
      });
      expect(commit.statusCode).toBe(403);
      const del = await server.fastify.inject({
        method: 'DELETE', url: `/api/v1/data/sources/${id}`,
        headers, remoteAddress: '192.168.1.50',
      });
      expect(del.statusCode).toBe(403);
    }
    const headers = { authorization: `Bearer ${trainee.token}` };
    for (const req of [
      { method: 'GET' as const, url: '/api/v1/data/sources' },
      { method: 'POST' as const, url: `/api/v1/data/sources/${id}/preview`, payload: {} },
      { method: 'POST' as const, url: `/api/v1/data/sources/${id}/commit`, payload: {} },
      { method: 'DELETE' as const, url: `/api/v1/data/sources/${id}` },
    ]) {
      const res = await server.fastify.inject({ ...req, headers, remoteAddress: '192.168.1.50' });
      expect(res.statusCode, req.url).toBe(403);
    }
  });

  it('audit source.added/imported/profile.saved/removed ghi vào store', async () => {
    const { server } = await start();
    const added = await upload(server);
    const id = added.json<{ id: string }>().id;
    await server.fastify.inject({
      method: 'POST', url: `/api/v1/data/sources/${id}/commit`, payload: {},
    });
    await server.fastify.inject({ method: 'DELETE', url: `/api/v1/data/sources/${id}` });
    const audit = await server.fastify.inject({ method: 'GET', url: '/api/v1/audit?limit=50' });
    expect(audit.statusCode).toBe(200);
    const actions = audit.json<{ items: Array<{ action: string }> }>().items.map((i) => i.action);
    expect(actions).toContain('source.added');
    expect(actions).toContain('source.imported');
    expect(actions).toContain('source.profile.saved');
    expect(actions).toContain('source.removed');
  });

  it('upload sai kind header → 400 SRC-E006', async () => {
    const { server } = await start();
    const res = await upload(server, { 'x-vcs-kind': 'historian-csv' });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('SRC-E006');
  });
});
