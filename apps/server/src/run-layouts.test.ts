// Test Run console server (P6.2.3 commit 2): layouts GET/PUT etag 409/
// ma trận vai/audit run.layouts.saved/rename quét layouts; WS watch
// journal source=watch + quyền Q2 (engineer ghi+force, instructor
// force không ghi thường, witness xem, trainee không ghi qua watch).
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import websocket from '@fastify/websocket';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createSimulation } from '@vcs/kernel';
import { plantExtension } from '@vcs/plant';
import { loadProject, nodeFS } from '@vcs/project';
import { AuthLite, generateRoleToken } from './auth.js';
import { loadPlcProgram, plcExtension } from './plc.js';
import { createServer, type RunningServer } from './server.js';
import { SimulationService } from './sim-service.js';
import { WsHub } from './ws.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CRUSHER = join(ROOT, 'examples', 'crusher-sequence');
const servers: RunningServer[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
});

async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-run-layouts-'));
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
    method: 'GET' | 'POST' | 'PUT';
    url: string;
    headers?: Record<string, string>;
    payload?: Record<string, unknown>;
  }) => server.fastify.inject(opts);
  return { dir, server, inject, witness, instructor, trainee };
}

const LAYOUTS = {
  schemaVersion: 1,
  activeLayoutId: 'main',
  layouts: [
    {
      id: 'main',
      name: 'Chính',
      watchGroups: [
        {
          id: 'g1',
          name: 'Liên động',
          items: [
            { kind: 'tag', tag: 'ESTOP_OK' },
            { kind: 'equipment', equipment: 'BIN01' },
            { kind: 'expr', expr: 'ESTOP_OK and CR01_OVL_OK' },
          ],
        },
      ],
      scopeSignals: [{ tag: 'CT01', axis: 'A' }, { tag: 'ESTOP_OK' }],
      trigger: { mode: 'edge', tag: 'ESTOP_OK', edge: 'falling', preMs: 500, postMs: 2000 },
      windowMs: 30000,
    },
  ],
};

describe('REST /api/v1/run/layouts', () => {
  it('chưa có file: trống có lý do; vai xem/ghi đúng §3.4', async () => {
    const { inject, witness, instructor, trainee } = await start();
    const empty = await inject({ method: 'GET', url: '/api/v1/run/layouts' });
    expect(empty.statusCode).toBe(200);
    const body = empty.json<{ exists: boolean; etag: string | null; reason?: string }>();
    expect(body.exists).toBe(false);
    expect(body.etag).toBeNull();
    expect(body.reason).toContain('run/layouts.yaml');
    for (const [token, expected] of [
      [witness.token, 200],
      [instructor.token, 200],
      [trainee.token, 403],
    ] as const) {
      const get = await inject({
        method: 'GET',
        url: '/api/v1/run/layouts',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(get.statusCode).toBe(expected);
      const put = await inject({
        method: 'PUT',
        url: '/api/v1/run/layouts',
        headers: { authorization: `Bearer ${token}` },
        payload: { layouts: LAYOUTS, etag: null },
      });
      expect(put.statusCode).toBe(403);
    }
  });

  it('PUT tạo mới → GET khớp + audit; etag lệch 409 không ghi đè; treo REF-E001 lộ', async () => {
    const { dir, inject } = await start();
    const put = await inject({
      method: 'PUT',
      url: '/api/v1/run/layouts',
      payload: { layouts: LAYOUTS, etag: null },
    });
    expect(put.statusCode).toBe(200);
    const etag = put.json<{ etag: string }>().etag;
    expect(etag).toMatch(/^[0-9a-f]{64}$/);
    const text = await readFile(join(dir, 'run', 'layouts.yaml'), 'utf8');
    expect(text).toContain('activeLayoutId: main');
    const get = await inject({ method: 'GET', url: '/api/v1/run/layouts' });
    expect(get.json<{ layouts: typeof LAYOUTS }>().layouts.layouts[0]?.id).toBe('main');
    // Etag cũ (null) lưu lại → 409, file giữ nguyên.
    const stale = await inject({
      method: 'PUT',
      url: '/api/v1/run/layouts',
      payload: { layouts: { schemaVersion: 1, layouts: [] }, etag: null },
    });
    expect(stale.statusCode).toBe(409);
    expect(await readFile(join(dir, 'run', 'layouts.yaml'), 'utf8')).toBe(text);
    const audit = await inject({ method: 'GET', url: '/api/v1/audit?limit=50' });
    const items = audit.json<{ items: Array<{ action: string }> }>().items;
    expect(items.some((i) => i.action === 'run.layouts.saved')).toBe(true);
  });

  it('rename equipment BIN01→BIN02 quét layouts cùng giao dịch', async () => {
    const { dir, inject } = await start();
    const put = await inject({
      method: 'PUT',
      url: '/api/v1/run/layouts',
      payload: { layouts: LAYOUTS, etag: null },
    });
    expect(put.statusCode).toBe(200);
    const rename = await inject({
      method: 'POST',
      url: '/api/v1/data/rename/apply',
      payload: { kind: 'equipment', oldId: 'BIN01', newId: 'BIN02' },
    });
    expect(rename.statusCode).toBe(200);
    const text = await readFile(join(dir, 'run', 'layouts.yaml'), 'utf8');
    expect(text).toContain('equipment: BIN02');
    expect(text).not.toContain('BIN01');
  });
});

describe('WS watch journal + quyền Q2', () => {
  it('engineer tag.write source=watch vào journal watch; instructor force được, ghi thường không; witness/trainee chặn', async () => {
    const model = await loadProject(nodeFS(CRUSHER));
    const plc = await loadPlcProgram(CRUSHER, model.catalog.all());
    const bundle = await createSimulation(model, {
      extensions: [plantExtension(), ...(plc !== null ? [plcExtension(plc.program)] : [])],
      errorPolicy: 'isolate',
    });
    const service = new SimulationService(bundle, { now: () => 0 });
    const instructor = generateRoleToken('instructor');
    const witness = generateRoleToken('witness');
    const trainee = generateRoleToken('trainee');
    const audits: string[] = [];
    const auth = new AuthLite({
      bindHost: '127.0.0.1',
      tokenHashes: {
        instructor: instructor.hash,
        witness: witness.hash,
        trainee: trainee.hash,
      },
    });
    const fastify = Fastify({ logger: false });
    await fastify.register(websocket);
    const hub = new WsHub(fastify, service, {
      tickMs: 1000,
      maxConnections: 8,
      maxMessageBytes: 65536,
      auth,
      audit: (entry) => { audits.push(`${entry.role}:${entry.action}`); },
    });
    hub.registerRoutes();
    try {
      await fastify.listen({ port: 0, host: '127.0.0.1' });
      const addr = fastify.server.address();
      const port = typeof addr === 'object' && addr !== null ? addr.port : 0;

      const runAs = async (
        token: string | undefined,
        cmds: Array<[string, Record<string, unknown>]>,
      ): Promise<boolean[]> => {
        const ws = new WebSocket(`ws://127.0.0.1:${String(port)}/ws`);
        const replies = new Map<string, boolean>();
        let welcomed: (() => void) | undefined;
        const welcomeP = new Promise<void>((r) => { welcomed = r; });
        ws.on('message', (data: Buffer) => {
          const msg = JSON.parse(data.toString()) as {
            type?: string; id?: string; ok?: boolean;
          };
          if (msg.type === 'welcome') welcomed?.();
          if (msg.id !== undefined && msg.ok !== undefined) replies.set(msg.id, msg.ok);
        });
        await new Promise<void>((r) => { ws.on('open', r); });
        ws.send(JSON.stringify({
          type: 'hello', protocol: 2, ...(token !== undefined ? { token } : {}),
        }));
        await welcomeP;
        cmds.forEach(([cmd, args], i) => {
          ws.send(JSON.stringify({ cmd, id: String(i), args }));
        });
        const deadline = Date.now() + 5000;
        while (replies.size < cmds.length && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 20));
        }
        ws.close();
        return cmds.map((_, i) => replies.get(String(i)) ?? false);
      };

      bundle.sim.journal.begin();
      // Engineer (localhost không token): ghi watch + force + unforce.
      expect(
        await runAs(undefined, [
          ['tag.write', { name: 'ESTOP_OK', value: true, source: 'watch' }],
          ['plc.force', { ref: '%I0.7', value: false }],
          ['plc.unforce', { ref: '%I0.7' }],
        ]),
      ).toEqual([true, true, true]);
      // Instructor: force/unforce được; ghi thường (watch lẫn plc.write) không.
      expect(
        await runAs(instructor.token, [
          ['plc.force', { ref: '%I0.7', value: true }],
          ['plc.unforce', { ref: '%I0.7' }],
          ['tag.write', { name: 'ESTOP_OK', value: false, source: 'watch' }],
          ['plc.write', { ref: '%I0.7', value: false }],
        ]),
      ).toEqual([true, true, false, false]);
      // Witness: chỉ xem — mọi ghi/force chặn.
      expect(
        await runAs(witness.token, [
          ['tag.write', { name: 'ESTOP_OK', value: false, source: 'watch' }],
          ['plc.force', { ref: '%I0.7', value: true }],
        ]),
      ).toEqual([false, false]);
      // Trainee: ghi HMI được, ghi qua watch không (thiếu viewData).
      expect(
        await runAs(trainee.token, [
          ['tag.write', { name: 'ESTOP_OK', value: true }],
          ['tag.write', { name: 'ESTOP_OK', value: false, source: 'watch' }],
        ]),
      ).toEqual([true, false]);

      const { events } = bundle.sim.journal.end();
      expect(events.map((e) => [e.source, e.kind])).toEqual([
        ['watch', 'tag.write'],
        ['watch', 'force'],
        ['watch', 'unforce'],
        ['watch', 'force'],
        ['watch', 'unforce'],
        ['hmi', 'tag.write'],
      ]);
      expect(audits).toContain('engineer:tag.write');
      expect(audits).toContain('instructor:plc.force');
      // Snapshot additive: quality/forced/scaling/equipment có mặt.
      const snap = service.snapshot();
      const ct01 = snap.defs.find((d) => d.name === 'CT01');
      expect(ct01?.scaling?.unit).toBe('A');
      expect(ct01?.equipment).toBe('CT01');
      expect(snap.qualities).toHaveLength(snap.defs.length);
      expect(snap.forced).toEqual([]);
    } finally {
      hub.stop('test xong');
      await fastify.close();
      service.stop();
    }
  });
});
