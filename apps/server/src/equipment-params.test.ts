// Test params hàng loạt API (P6.1.4 commit 3): giao dịch 3 thiết bị,
// reset xóa khóa, provenance manual, validate paramsSchema/plant,
// etag lệch 409, vai witness/trainee 403, audit equipment.params.updated.
import { cp, mkdtemp, readFile } from 'node:fs/promises';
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
  const dir = await mkdtemp(join(tmpdir(), 'vcs-params-'));
  await cp(CRUSHER, dir, { recursive: true });
  const witness = generateRoleToken('witness');
  const trainee = generateRoleToken('trainee');
  const server = await createServer(dir, {
    config: { port: 0, host: '0.0.0.0' },
    silent: true,
    auth: { tokenHashes: { witness: witness.hash, trainee: trainee.hash } },
  });
  servers.push(server);
  const inject = (opts: {
    method: 'GET' | 'POST';
    url: string;
    headers?: Record<string, string>;
    payload?: Record<string, unknown>;
  }) => server.fastify.inject(opts);
  return { dir, inject, witness, trainee };
}

describe('POST /api/v1/plant/equipment/params', () => {
  it('áp một giá trị cho 3 conveyor + reset BIN01, provenance manual, audit đủ', async () => {
    const { dir, inject } = await start();
    const before = await inject({ method: 'GET', url: '/api/v1/plant/equipment' });
    const etag = before.json<{ etag: string }>().etag;
    expect(etag).toMatch(/^[0-9a-f]{64}$/);

    const res = await inject({
      method: 'POST',
      url: '/api/v1/plant/equipment/params',
      payload: {
        etag,
        edits: [
          { equipment: 'BC01', param: 'startDelayMs', value: 900 },
          { equipment: 'BC02', param: 'startDelayMs', value: 900 },
          { equipment: 'BC03', param: 'startDelayMs', value: 900 },
          { equipment: 'BIN01', param: 'initialLevelPct', reset: true },
        ],
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json<{
      written: boolean;
      changes: Array<{ equipment: string; param: string; oldValue: unknown; newValue: unknown; reset: boolean }>;
    }>();
    expect(body.written).toBe(true);
    expect(body.changes).toHaveLength(4);
    expect(body.changes[0]).toMatchObject({ equipment: 'BC01', oldValue: 500, newValue: 900 });
    const text = await readFile(join(dir, 'plant', 'equipment.yaml'), 'utf8');
    expect(text).toContain('startDelayMs: 900');
    expect(text).toContain('startDelayMs: manual');
    // Reset xóa khóa initialLevelPct (mặc định silo_bin), không ghi giá trị mặc định.
    expect(text).not.toContain('initialLevelPct');

    const audit = await inject({ method: 'GET', url: '/api/v1/audit?limit=50' });
    const items = audit.json<{ items: Array<{ action: string; detail?: { changes?: unknown[] } }> }>().items;
    const entry = items.find((i) => i.action === 'equipment.params.updated');
    expect(entry?.detail?.changes).toHaveLength(4);
  });

  it('set đúng mặc định xóa khóa; không thay đổi thì written=false', async () => {
    const { dir, inject } = await start();
    const first = await inject({
      method: 'POST',
      url: '/api/v1/plant/equipment/params',
      payload: { edits: [{ equipment: 'BC01', param: 'startDelayMs', value: 900 }] },
    });
    expect(first.statusCode).toBe(200);
    const noop = await inject({
      method: 'POST',
      url: '/api/v1/plant/equipment/params',
      payload: { edits: [{ equipment: 'BC01', param: 'startDelayMs', value: 900 }] },
    });
    expect(noop.json<{ written: boolean }>().written).toBe(false);
    const back = await inject({
      method: 'POST',
      url: '/api/v1/plant/equipment/params',
      payload: { edits: [{ equipment: 'BC01', param: 'startDelayMs', value: 500 }] },
    });
    expect(back.statusCode).toBe(200);
    const text = await readFile(join(dir, 'plant', 'equipment.yaml'), 'utf8');
    expect(text).not.toContain('startDelayMs');
  });

  it('giá trị sai paramsSchema (startDelayMs âm) 422, file không đổi', async () => {
    const { dir, inject } = await start();
    const before = await readFile(join(dir, 'plant', 'equipment.yaml'), 'utf8');
    const res = await inject({
      method: 'POST',
      url: '/api/v1/plant/equipment/params',
      payload: { edits: [{ equipment: 'BC01', param: 'startDelayMs', value: -5 }] },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('PL-E001');
    expect(await readFile(join(dir, 'plant', 'equipment.yaml'), 'utf8')).toBe(before);
  });

  it('thiết bị/param lạ 422; etag lệch 409', async () => {
    const { inject } = await start();
    const unknownEq = await inject({
      method: 'POST',
      url: '/api/v1/plant/equipment/params',
      payload: { edits: [{ equipment: 'XX01', param: 'startDelayMs', value: 1 }] },
    });
    expect(unknownEq.statusCode).toBe(422);
    const unknownParam = await inject({
      method: 'POST',
      url: '/api/v1/plant/equipment/params',
      payload: { edits: [{ equipment: 'BC01', param: 'khongCo', value: 1 }] },
    });
    expect(unknownParam.statusCode).toBe(422);
    const stale = await inject({
      method: 'POST',
      url: '/api/v1/plant/equipment/params',
      payload: {
        etag: '0'.repeat(64),
        edits: [{ equipment: 'BC01', param: 'startDelayMs', value: 900 }],
      },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json<{ error: { code: string } }>().error.code).toBe('PJ-E002');
  });

  it('witness/trainee POST params 403 (chỉ engineer)', async () => {
    const { inject, witness, trainee } = await start();
    for (const token of [witness.token, trainee.token]) {
      const res = await inject({
        method: 'POST',
        url: '/api/v1/plant/equipment/params',
        headers: { authorization: `Bearer ${token}` },
        payload: { edits: [{ equipment: 'BC01', param: 'startDelayMs', value: 900 }] },
      });
      expect(res.statusCode).toBe(403);
    }
  });
});
