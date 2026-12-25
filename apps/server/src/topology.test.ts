// Test topology server (P6.1.4 commit 2): GET trống có lý do/PUT etag/
// suggest bằng chứng/ma trận vai/audit topology.saved/Problems TOP-*/
// rename equipment quét topology cùng giao dịch.
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { createServer, type RunningServer } from './server.js';
import { TopologyService } from './topology-service.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CRUSHER = join(ROOT, 'examples', 'crusher-sequence');
const servers: RunningServer[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
});

async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-topology-'));
  await cp(CRUSHER, dir, { recursive: true });
  // Mẫu crusher có topology thật (commit 7); test này kiểm trạng thái
  // chưa có file nên xóa trong bản sao temp.
  await rm(join(dir, 'plant', 'topology.yaml'), { force: true });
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

const DRAFT = {
  schemaVersion: 1,
  nodes: [{ equipment: 'BC01' }, { equipment: 'BC02' }, { equipment: 'CR01' }],
  edges: [
    { id: 'BC01__BC02__material', from: 'BC01', to: 'BC02', kind: 'material' },
    { id: 'BC01__CR01__interlock', from: 'BC01', to: 'CR01', kind: 'interlock', viaTag: 'BC01_RUN_FB' },
  ],
};

describe('TopologyService', () => {
  it('chưa có file: trống có lý do, etag null, không TOP-W002 ngập Problems', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-topology-svc-'));
    await cp(CRUSHER, dir, { recursive: true });
  // Mẫu crusher có topology thật (commit 7); test này kiểm trạng thái
  // chưa có file nên xóa trong bản sao temp.
  await rm(join(dir, 'plant', 'topology.yaml'), { force: true });
    const svc = new TopologyService(dir);
    const res = svc.get();
    expect(res.exists).toBe(false);
    expect(res.etag).toBeNull();
    expect(res.reason).toContain('plant/topology.yaml');
    expect(res.equipment.map((e) => e.id)).toContain('BC01');
    expect(svc.diagnostics()).toEqual([]);
  });

  it('suggest crusher: BC material theo tên + interlock C&E kèm bằng chứng, không ghi file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-topology-svc-'));
    await cp(CRUSHER, dir, { recursive: true });
  // Mẫu crusher có topology thật (commit 7); test này kiểm trạng thái
  // chưa có file nên xóa trong bản sao temp.
  await rm(join(dir, 'plant', 'topology.yaml'), { force: true });
    const svc = new TopologyService(dir);
    const { suggestions, nodes, sequenceNote } = svc.suggest();
    expect(suggestions).toContainEqual(
      expect.objectContaining({ from: 'BC01', to: 'BC02', kind: 'material' }),
    );
    expect(suggestions).toContainEqual(
      expect.objectContaining({ from: 'BC02', to: 'BC03', kind: 'material' }),
    );
    const ce = suggestions.filter((s) => s.evidence.some((e) => e.source === 'ce'));
    expect(ce.length).toBeGreaterThan(0);
    expect(ce[0]?.evidence[0]?.detail).toContain('C&E');
    expect(nodes.length).toBeGreaterThan(0);
    expect(sequenceNote).toContain('materialPath của 1/1 sequence');
    expect(existsSync(join(dir, 'plant', 'topology.yaml'))).toBe(false);
  });
});

describe('REST /api/v1/data/topology', () => {
  it('ma trận vai: witness/instructor xem+gợi ý, trainee 403, witness PUT 403', async () => {
    const { inject, witness, instructor, trainee } = await start();
    for (const [token, expected] of [
      [witness.token, 200],
      [instructor.token, 200],
      [trainee.token, 403],
    ] as const) {
      const get = await inject({
        method: 'GET',
        url: '/api/v1/data/topology',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(get.statusCode).toBe(expected);
      const suggest = await inject({
        method: 'POST',
        url: '/api/v1/data/topology/suggest',
        headers: { authorization: `Bearer ${token}` },
        payload: {},
      });
      expect(suggest.statusCode).toBe(expected);
    }
    const put = await inject({
      method: 'PUT',
      url: '/api/v1/data/topology',
      headers: { authorization: `Bearer ${witness.token}` },
      payload: { topology: DRAFT, etag: null },
    });
    expect(put.statusCode).toBe(403);
  });

  it('PUT tạo mới → GET khớp + audit topology.saved; etag lệch 409 không ghi đè', async () => {
    const { dir, inject } = await start();
    const put = await inject({
      method: 'PUT',
      url: '/api/v1/data/topology',
      payload: { topology: DRAFT, etag: null },
    });
    expect(put.statusCode).toBe(200);
    const body = put.json<{ etag: string; nodesAdded: string[]; edgesAdded: string[] }>();
    expect(body.nodesAdded).toEqual(['BC01', 'BC02', 'CR01']);
    expect(body.edgesAdded).toHaveLength(2);
    const text = await readFile(join(dir, 'plant', 'topology.yaml'), 'utf8');
    expect(text).toContain('equipment: BC01');
    // Layout điền tọa độ: BC01 lớp 0, BC02 lớp 1 x=280.
    expect(text).toContain('x: 280');

    const get = await inject({ method: 'GET', url: '/api/v1/data/topology' });
    const got = get.json<{ exists: boolean; etag: string; summary: { nodes: number; edges: number } }>();
    expect(got.exists).toBe(true);
    expect(got.etag).toBe(body.etag);
    expect(got.summary).toMatchObject({ nodes: 3, edges: 2 });

    const stale = await inject({
      method: 'PUT',
      url: '/api/v1/data/topology',
      payload: { topology: { schemaVersion: 1, nodes: [], edges: [] }, etag: null },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json<{ error: { code: string } }>().error.code).toBe('PJ-E002');
    expect(await readFile(join(dir, 'plant', 'topology.yaml'), 'utf8')).toBe(text);

    const audit = await inject({ method: 'GET', url: '/api/v1/audit?limit=50' });
    const items = audit.json<{ items: Array<{ action: string; detail?: Record<string, unknown> }> }>().items;
    const saved = items.find((i) => i.action === 'topology.saved');
    expect(saved?.detail?.['nodesAdded']).toEqual(['BC01', 'BC02', 'CR01']);
    expect(saved?.detail?.['oldHash']).toBeNull();
    expect(saved?.detail?.['newHash']).toBe(body.etag);
  });

  it('PUT lỗi validate (node mồ côi) 422 TOP-E001, không ghi nửa vời', async () => {
    const { dir, inject } = await start();
    const put = await inject({
      method: 'PUT',
      url: '/api/v1/data/topology',
      payload: {
        topology: { schemaVersion: 1, nodes: [{ equipment: 'XX99' }], edges: [] },
        etag: null,
      },
    });
    expect(put.statusCode).toBe(422);
    expect(put.json<{ error: { code: string } }>().error.code).toBe('TOP-E001');
    expect(existsSync(join(dir, 'plant', 'topology.yaml'))).toBe(false);
  });

  it('PUT chu trình material chỉ cảnh báo TOP-W001 vẫn lưu', async () => {
    const { inject } = await start();
    const put = await inject({
      method: 'PUT',
      url: '/api/v1/data/topology',
      payload: {
        topology: {
          schemaVersion: 1,
          nodes: [{ equipment: 'BC01' }, { equipment: 'BC02' }],
          edges: [
            { id: 'a', from: 'BC01', to: 'BC02', kind: 'material' },
            { id: 'b', from: 'BC02', to: 'BC01', kind: 'material' },
          ],
        },
        etag: null,
      },
    });
    expect(put.statusCode).toBe(200);
    const diags = put.json<{ diagnostics: Array<{ code: string }> }>().diagnostics;
    expect(diags.map((d) => d.code)).toContain('TOP-W001');
  });

  it('Problems đẩy TOP-W002 khi file tồn tại mà thiết bị chưa vào topology', async () => {
    const { dir, inject } = await start();
    await writeFile(
      join(dir, 'plant', 'topology.yaml'),
      'schemaVersion: 1\nnodes:\n  - equipment: BC01\nedges: []\n',
    );
    const svc = new TopologyService(dir);
    expect(svc.diagnostics().map((d) => d.code)).toContain('TOP-W002');
    const get = await inject({ method: 'GET', url: '/api/v1/data/topology' });
    expect(get.json<{ summary: { warnings: number } }>().summary.warnings).toBeGreaterThan(0);
  });

  it('rename equipment BIN01→BIN02 cập nhật topology cùng giao dịch', async () => {
    // BIN01 không nằm trong tests/generated (BC01 bị REF-E006 chặn đúng luật).
    const { dir, inject } = await start();
    const put = await inject({
      method: 'PUT',
      url: '/api/v1/data/topology',
      payload: {
        topology: {
          schemaVersion: 1,
          nodes: [{ equipment: 'BC03' }, { equipment: 'BIN01' }],
          edges: [{ id: 'BC03__BIN01__material', from: 'BC03', to: 'BIN01', kind: 'material' }],
        },
        etag: null,
      },
    });
    expect(put.statusCode).toBe(200);
    const rename = await inject({
      method: 'POST',
      url: '/api/v1/data/rename/apply',
      payload: { kind: 'equipment', oldId: 'BIN01', newId: 'BIN02' },
    });
    expect(rename.statusCode).toBe(200);
    const text = await readFile(join(dir, 'plant', 'topology.yaml'), 'utf8');
    expect(text).toContain('equipment: BIN02');
    expect(text).toContain('to: BIN02');
    expect(text).not.toContain('equipment: BIN01');
    const equipment = await readFile(join(dir, 'plant', 'equipment.yaml'), 'utf8');
    expect(equipment).toContain('BIN02');
  });
});
