// Test events + snapshots API P6.2.4: projection plant/audit/journal/
// diagnostics hai trục, lọc/xuất CSV/JSON, snapshot tạo-step-restore,
// index hỏng RUN-E003, artifact hỏng RUN-E004, vai §3.4.
import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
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
  const dir = await mkdtemp(join(tmpdir(), 'vcs-run-events-'));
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
  return { dir, server, witness, instructor, trainee };
}

interface EventsBody {
  items: Array<{
    id: string; source: string; category: string; kind: string;
    simTimeMs: number | null; wallAt: string | null; equipment?: string; summary: string;
  }>;
  total: number;
  truncated: boolean;
  counts: { total: number; bySource: Record<string, number> };
  notes: string[];
  sources: { journal: { enabled: boolean }; plant: { dropped: number } };
}

describe('REST /api/v1/run/events', () => {
  it('projection plant+audit+diagnostic, hai trục tách, lọc fault/equipment/text', async () => {
    const { server } = await start();
    const inject = server.fastify.inject.bind(server.fastify);
    await inject({
      method: 'POST', url: '/api/v1/run/faults/inject',
      payload: { request: { target: { equipment: 'CR01', fault: 'overload' }, when: { at: 'now' } } },
    });
    expect(server.service.step(5).ok).toBe(true);
    const res = await inject({ method: 'GET', url: '/api/v1/run/events?limit=500' });
    expect(res.statusCode).toBe(200);
    const body = res.json<EventsBody>();
    expect(body.counts.bySource['plant']).toBeGreaterThan(0);
    expect(body.counts.bySource['audit']).toBeGreaterThan(0);
    expect(body.sources.journal.enabled).toBe(false);
    expect(body.notes.join(' ')).toContain('Journal chỉ có dữ liệu khi đang ghi');
    const plant = body.items.filter((i) => i.source === 'plant');
    expect(plant.every((i) => i.simTimeMs !== null && i.wallAt === null)).toBe(true);
    const audit = body.items.filter((i) => i.source === 'audit');
    expect(audit.every((i) => i.simTimeMs === null && i.wallAt !== null)).toBe(true);
    expect(audit.some((i) => i.kind === 'plant.fault.inject')).toBe(true);

    const faultOnly = (await inject({
      method: 'GET', url: '/api/v1/run/events?category=fault&equipment=CR01',
    })).json<EventsBody>();
    expect(faultOnly.total).toBeGreaterThan(0);
    expect(faultOnly.items.every((i) => i.category === 'fault' && i.equipment === 'CR01')).toBe(true);

    const simRange = (await inject({
      method: 'GET', url: '/api/v1/run/events?simFromMs=0&simToMs=0',
    })).json<EventsBody>();
    expect(simRange.items.every((i) => i.simTimeMs === 0)).toBe(true);
    const wallAxis = (await inject({
      method: 'GET', url: '/api/v1/run/events?axis=wall&dir=asc&limit=500',
    })).json<EventsBody>();
    const firstNull = wallAxis.items.findIndex((i) => i.wallAt === null);
    if (firstNull >= 0) {
      expect(wallAxis.items.slice(firstNull).every((i) => i.wallAt === null)).toBe(true);
    }
    const alarm = (await inject({
      method: 'GET', url: '/api/v1/run/events?category=alarm',
    })).json<EventsBody>();
    expect(alarm.total).toBe(0);
  });

  it('journal hiện khi đang ghi; xuất CSV BOM/header + JSON parse', async () => {
    const { server } = await start();
    const inject = server.fastify.inject.bind(server.fastify);
    await inject({ method: 'POST', url: '/api/v1/run/recordings/start', payload: { label: 'ev' } });
    await inject({
      method: 'POST', url: '/api/v1/run/faults/manual',
      payload: { equipment: 'LSH01', value: true },
    });
    const body = (await inject({
      method: 'GET', url: '/api/v1/run/events?source=journal',
    })).json<EventsBody>();
    expect(body.sources.journal.enabled).toBe(true);
    expect(body.items.some((i) => i.kind === 'manual.set')).toBe(true);
    await inject({ method: 'POST', url: '/api/v1/run/recordings/stop', payload: {} });

    const csv = await inject({ method: 'GET', url: '/api/v1/run/events?format=csv&limit=5000' });
    expect(csv.statusCode).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body.charCodeAt(0)).toBe(0xfeff);
    expect(csv.body).toContain('sim_time_ms,wall_at');
    expect(csv.body).toContain('\r\n');
    const json = await inject({
      method: 'GET', url: '/api/v1/run/events?format=json-export&limit=5000',
    });
    const parsed = JSON.parse(json.body) as { schema: string; count: number; items: unknown[] };
    expect(parsed.schema).toBe('vcs-run-events');
    expect(parsed.count).toBe(parsed.items.length);
    expect(parsed.count).toBeGreaterThan(0);
  });

  it('vai: witness xem events/snapshots, instructor tạo snapshot, trainee 403', async () => {
    const { server, witness, instructor, trainee } = await start();
    const inject = server.fastify.inject.bind(server.fastify);
    for (const [token, expected] of [
      [witness.token, 200], [instructor.token, 200], [trainee.token, 403],
    ] as const) {
      const res = await inject({
        method: 'GET', url: '/api/v1/run/events',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.statusCode).toBe(expected);
    }
    const witnessCreate = await inject({
      method: 'POST', url: '/api/v1/run/snapshots',
      headers: { authorization: `Bearer ${witness.token}` }, payload: { name: 'w' },
    });
    expect(witnessCreate.statusCode).toBe(403);
    const instructorCreate = await inject({
      method: 'POST', url: '/api/v1/run/snapshots',
      headers: { authorization: `Bearer ${instructor.token}` }, payload: { name: 'ins' },
    });
    expect(instructorCreate.statusCode).toBe(200);
  });
});

describe('REST /api/v1/run/snapshots', () => {
  it('tạo → step → restore về sim/step cũ; index + artifact gzip; audit; xóa giữ artifact', async () => {
    const { dir, server } = await start();
    const inject = server.fastify.inject.bind(server.fastify);
    expect(server.service.step(10).ok).toBe(true);
    const created = await inject({
      method: 'POST', url: '/api/v1/run/snapshots',
      payload: { name: 'moc-1000', note: 'trước lỗi' },
    });
    expect(created.statusCode).toBe(200);
    const entry = created.json<{
      entry: { id: string; artifactId: string; simTimeMs: number; stepCount: number; sizeBytes: number };
      capability: { allowed: boolean; deterministic: boolean };
    }>().entry;
    expect(entry.simTimeMs).toBe(1000);
    expect(entry.stepCount).toBe(10);
    expect(entry.artifactId).toMatch(/^[0-9a-f]{64}$/);
    expect(entry.sizeBytes).toBeGreaterThan(0);
    const indexText = await readFile(join(dir, '.vcs', 'snapshots', 'index.json'), 'utf8');
    expect((JSON.parse(indexText) as { items: Array<{ id: string }> }).items[0]?.id).toBe(entry.id);
    const artifactPath = join(dir, '.vcs', 'artifacts', entry.artifactId.slice(0, 2), entry.artifactId);
    const gz = await readFile(artifactPath);
    expect(gz[0]).toBe(0x1f);
    expect(gz[1]).toBe(0x8b);

    expect(server.service.step(10).ok).toBe(true);
    expect(server.service.simTimeMs).toBe(2000);
    const restored = await inject({
      method: 'POST', url: `/api/v1/run/snapshots/${entry.id}/restore`, payload: {},
    });
    expect(restored.statusCode).toBe(200);
    expect(server.service.simTimeMs).toBe(1000);
    expect(server.service.stepCount).toBe(10);

    const audit = await inject({ method: 'GET', url: '/api/v1/audit?limit=100' });
    const actions = audit.json<{ items: Array<{ action: string }> }>().items.map((i) => i.action);
    expect(actions).toContain('snapshot.created');
    expect(actions).toContain('snapshot.restored');

    const removed = await inject({ method: 'DELETE', url: `/api/v1/run/snapshots/${entry.id}` });
    expect(removed.statusCode).toBe(200);
    expect(removed.json<{ artifactRetained: boolean }>().artifactRetained).toBe(true);
    await expect(readFile(artifactPath)).resolves.toBeDefined();
    const missing = await inject({
      method: 'POST', url: `/api/v1/run/snapshots/${entry.id}/restore`, payload: {},
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json<{ error: { code: string } }>().error.code).toBe('RUN-E001');
  });

  it('index hỏng RUN-E003 không ghi đè; artifact hỏng RUN-E004', async () => {
    const { dir, server } = await start();
    const inject = server.fastify.inject.bind(server.fastify);
    const created = await inject({
      method: 'POST', url: '/api/v1/run/snapshots', payload: { name: 'x' },
    });
    const entry = created.json<{ entry: { id: string; artifactId: string } }>().entry;
    const artifactPath = join(dir, '.vcs', 'artifacts', entry.artifactId.slice(0, 2), entry.artifactId);
    await writeFile(artifactPath, Buffer.from('hong'));
    const badArtifact = await inject({
      method: 'POST', url: `/api/v1/run/snapshots/${entry.id}/restore`, payload: {},
    });
    expect(badArtifact.statusCode).toBe(422);
    expect(badArtifact.json<{ error: { code: string } }>().error.code).toBe('RUN-E004');

    const indexPath = join(dir, '.vcs', 'snapshots', 'index.json');
    await writeFile(indexPath, '{hong', 'utf8');
    const badIndex = await inject({ method: 'GET', url: '/api/v1/run/snapshots' });
    expect(badIndex.statusCode).toBe(500);
    expect(badIndex.json<{ error: { code: string } }>().error.code).toBe('RUN-E003');
    expect(await readFile(indexPath, 'utf8')).toBe('{hong');
  });
});
