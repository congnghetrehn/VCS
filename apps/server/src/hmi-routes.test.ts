// Test REST HMI — @vcs/server (M4 §11.9, P4.8).
// Server thật trên bản sao motor-interlock (tag + equipment thật cho validate).
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const MOTOR = join(ROOT, 'examples', 'motor-interlock');

const servers: RunningServer[] = [];
const tmpDirs: string[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
  for (const d of tmpDirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function makeProjectDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'p48-hmi-srv-'));
  tmpDirs.push(dir);
  await cp(MOTOR, dir, { recursive: true });
  return dir;
}

async function startServer(opts?: {
  adminToken?: string;
  hmiReadonly?: boolean;
}): Promise<RunningServer> {
  const dir = await makeProjectDir();
  const server = await createServer(dir, {
    config: {
      port: 0,
      ...(opts?.adminToken !== undefined ? { adminToken: opts.adminToken } : {}),
      ...(opts?.hmiReadonly === true ? { hmiReadonly: true } : {}),
    },
    silent: true,
  });
  servers.push(server);
  await server.start();
  return server;
}

async function req(
  server: RunningServer,
  method: string,
  path: string,
  body?: unknown,
  opts?: { token?: string; origin?: string },
): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts?.token !== undefined) headers['Authorization'] = `Bearer ${opts.token}`;
  if (opts?.origin !== undefined) headers['Origin'] = opts.origin;
  const res = await fetch(`${server.url}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const parsed = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body: parsed };
}

const SCREEN = {
  schemaVersion: 1,
  id: 'main',
  title: 'Chính',
  size: { w: 1280, h: 720 },
  widgets: [
    { id: 'm1', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'motor', equipment: 'M01', inputs: {} },
    { id: 'l1', type: 'lamp', x: 60, y: 0, w: 40, h: 40, on: 'RUN_FB', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' },
  ],
};

describe('REST HMI (M4 §11.9)', () => {
  it('GET /api/v1/hmi/config đọc hmi.yaml (startScreen/theme/standard)', async () => {
    const server = await startServer();
    const res = await req(server, 'GET', 'api/v1/hmi/config');
    expect(res.status).toBe(200);
    expect(res.body['config']).toEqual({
      schemaVersion: 1,
      startScreen: 'overview',
      theme: 'auto',
      standard: 'default',
    });
    expect(res.body['errors']).toEqual([]);
  });

  it('GET /api/v1/hmi lúc đầu có màn hình mẫu overview; PUT → GET lại đúng màn hình + etag; list có cả hai', async () => {
    const server = await startServer();
    // Ví dụ motor-interlock nay ship kèm hmi/screens/overview.json (P4.8).
    const initial = await req(server, 'GET', 'api/v1/hmi');
    expect(initial.status).toBe(200);
    const initialScreens = initial.body['screens'] as Array<{ id: string; title: string; etag: string }>;
    expect(initialScreens).toHaveLength(1);
    expect(initialScreens[0]?.id).toBe('overview');
    expect(initialScreens[0]?.title).toBe('Motor Interlock — Overview');
    expect(initialScreens[0]?.etag).toMatch(/^[0-9a-f]{64}$/);
    const ov = await req(server, 'GET', 'api/v1/hmi/screens/overview');
    expect(ov.status).toBe(200);
    expect((ov.body['screen'] as { id: string }).id).toBe('overview');
    const put = await req(server, 'PUT', 'api/v1/hmi/screens/main', { screen: SCREEN });
    expect(put.status).toBe(200);
    expect(put.body).toMatchObject({ id: 'main', created: true });
    expect(typeof put.body['etag']).toBe('string');
    const etag = put.body['etag'] as string;
    expect(etag).toMatch(/^[0-9a-f]{64}$/);
    const get = await req(server, 'GET', 'api/v1/hmi/screens/main');
    expect(get.status).toBe(200);
    expect(get.body).toEqual({ screen: SCREEN, etag });
    const list = await req(server, 'GET', 'api/v1/hmi');
    const ids = (list.body['screens'] as Array<{ id: string }>).map((s) => s.id).sort();
    expect(ids).toEqual(['main', 'overview']);
  });

  it('PUT ifMatch đúng → ok; ifMatch sai → 412 kèm etag hiện tại; không ifMatch → ghi đè', async () => {
    const server = await startServer();
    const put = await req(server, 'PUT', 'api/v1/hmi/screens/main', { screen: SCREEN });
    const etag = put.body['etag'] as string;
    const ok = await req(server, 'PUT', 'api/v1/hmi/screens/main', { screen: SCREEN, ifMatch: etag });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ created: false });
    const conflict = await req(server, 'PUT', 'api/v1/hmi/screens/main', { screen: SCREEN, ifMatch: 'etag-cu' });
    expect(conflict.status).toBe(412);
    expect(conflict.body).toMatchObject({ etag });
    const over = await req(server, 'PUT', 'api/v1/hmi/screens/main', { screen: { ...SCREEN, title: 'Mới' } });
    expect(over.status).toBe(200);
    expect((await req(server, 'GET', 'api/v1/hmi/screens/main')).body).toMatchObject({
      screen: { ...SCREEN, title: 'Mới' },
    });
  });

  it('PUT màn hình lỗi → 400 kèm diagnostics (button tag lạ HMI-E002; lamp expr lạ HMI-E004; symbol lạ HMI-E003)', async () => {
    const server = await startServer();
    const before = await req(server, 'GET', 'api/v1/hmi');
    const badTag = await req(server, 'PUT', 'api/v1/hmi/screens/main', {
      screen: { ...SCREEN, widgets: [{ id: 'b1', type: 'button', x: 0, y: 0, w: 80, h: 30, mode: 'momentary', tag: 'NOPE' }] },
    });
    expect(badTag.status).toBe(400);
    const diags = badTag.body['diagnostics'] as Array<{ code: string }>;
    expect(diags[0]?.code).toBe('HMI-E002');
    // Lamp `on` là biểu thức, không phải tag trực tiếp → lỗi biên dịch HMI-E004 (OQ-417 điểm 1).
    const badExpr = await req(server, 'PUT', 'api/v1/hmi/screens/main', {
      screen: { ...SCREEN, widgets: [{ id: 'l1', type: 'lamp', x: 0, y: 0, w: 40, h: 40, on: 'NOPE', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' }] },
    });
    expect(badExpr.status).toBe(400);
    expect((badExpr.body['diagnostics'] as Array<{ code: string }>)[0]?.code).toBe('HMI-E004');
    const badSymbol = await req(server, 'PUT', 'api/v1/hmi/screens/main', {
      screen: { ...SCREEN, widgets: [{ id: 's1', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'nope', inputs: {} }] },
    });
    expect(badSymbol.status).toBe(400);
    expect((badSymbol.body['diagnostics'] as Array<{ code: string }>)[0]?.code).toBe('HMI-E003');
    // Không ghi file nào khi lỗi (list vẫn như lúc đầu: chỉ overview mẫu).
    expect((await req(server, 'GET', 'api/v1/hmi')).body).toEqual(before.body);
  });

  it('PUT id URL khác screen.id → 400; thiếu screen → 400', async () => {
    const server = await startServer();
    const mismatch = await req(server, 'PUT', 'api/v1/hmi/screens/other', { screen: SCREEN });
    expect(mismatch.status).toBe(400);
    const missing = await req(server, 'PUT', 'api/v1/hmi/screens/main', {});
    expect(missing.status).toBe(400);
  });

  it('DELETE → 200; GET sau → 404; DELETE lại → 404', async () => {
    const server = await startServer();
    await req(server, 'PUT', 'api/v1/hmi/screens/main', { screen: SCREEN });
    const del = await req(server, 'DELETE', 'api/v1/hmi/screens/main');
    expect(del.status).toBe(200);
    expect(del.body).toEqual({ ok: true, id: 'main' });
    expect((await req(server, 'GET', 'api/v1/hmi/screens/main')).status).toBe(404);
    expect((await req(server, 'DELETE', 'api/v1/hmi/screens/main')).status).toBe(404);
  });

  it('GET /api/v1/hmi/symbols → 11 symbol chuẩn, có motor; POST /api/v1/hmi/validate đúng/sai', async () => {
    const server = await startServer();
    const syms = await req(server, 'GET', 'api/v1/hmi/symbols');
    expect(syms.status).toBe(200);
    const symbols = syms.body['symbols'] as Array<{ id: string }>;
    expect(symbols.map((s) => s.id)).toContain('motor');
    expect(symbols).toHaveLength(11);
    expect(syms.body['errors']).toEqual([]);
    const ok = await req(server, 'POST', 'api/v1/hmi/validate', { screen: SCREEN });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ ok: true, diagnostics: [] });
    const bad = await req(server, 'POST', 'api/v1/hmi/validate', {
      screen: { ...SCREEN, widgets: [{ id: 'b1', type: 'button', x: 0, y: 0, w: 80, h: 30, mode: 'momentary', tag: 'NOPE' }] },
    });
    expect(bad.status).toBe(200);
    expect(bad.body).toMatchObject({ ok: false });
    expect((bad.body['diagnostics'] as Array<{ code: string }>)[0]?.code).toBe('HMI-E002');
  });

  it('--hmi-readonly: PUT/DELETE → 403; GET/validate vẫn chạy', async () => {
    const server = await startServer({ hmiReadonly: true });
    const put = await req(server, 'PUT', 'api/v1/hmi/screens/main', { screen: SCREEN });
    expect(put.status).toBe(403);
    expect((put.body['error'] as Record<string, string>)['code']).toBe('HMI-E001');
    const del = await req(server, 'DELETE', 'api/v1/hmi/screens/main');
    expect(del.status).toBe(403);
    expect((await req(server, 'GET', 'api/v1/hmi')).status).toBe(200);
    const v = await req(server, 'POST', 'api/v1/hmi/validate', { screen: SCREEN });
    expect(v.status).toBe(200);
    expect(v.body).toMatchObject({ ok: true });
  });

  it('token quản trị: PUT không token → 401; có token → 200; Origin lạ → 403', async () => {
    const server = await startServer({ adminToken: 'tok123' });
    const noToken = await req(server, 'PUT', 'api/v1/hmi/screens/main', { screen: SCREEN });
    expect(noToken.status).toBe(401);
    const badOrigin = await req(server, 'PUT', 'api/v1/hmi/screens/main', { screen: SCREEN }, { token: 'tok123', origin: 'https://evil.example' });
    expect(badOrigin.status).toBe(403);
    const ok = await req(server, 'PUT', 'api/v1/hmi/screens/main', { screen: SCREEN }, { token: 'tok123' });
    expect(ok.status).toBe(200);
  });
});
