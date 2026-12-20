// Test API C&E — @vcs/server (P3.8, M3 §11.2, B71–B75).
// Fastify inject (không mở cổng thật); chạy thật trên bản sao demo
// crusher-sequence (đã có io/CE_matrix.xlsx + ce-profile.yaml +
// tests/ce-matrix.normalized.yaml + tests/bindings.yaml).

import { cp, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { registerCeRoutes } from './ce-routes.js';

const ROOT = join(fileURLToPath(new URL('../../..', import.meta.url)));
const DEMO = join(ROOT, 'examples', 'crusher-sequence');

const apps: FastifyInstance[] = [];

afterEach(async () => {
  for (const app of apps.splice(0)) await app.close();
});

/** Copy demo thành project tạm (import commit + generate ghi đĩa). */
async function makeTempProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-p38-ce-'));
  await cp(DEMO, dir, { recursive: true });
  return dir;
}

async function makeApp(dir: string): Promise<FastifyInstance> {
  const app = Fastify();
  registerCeRoutes(app, dir);
  await app.ready();
  apps.push(app);
  return app;
}

async function importXlsx(
  app: FastifyInstance,
  dir: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const contentBase64 = (await readFile(join(dir, 'io', 'CE_matrix.xlsx'))).toString('base64');
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/ce/import',
    payload: { filename: 'CE_matrix.xlsx', contentBase64 },
  });
  return { status: res.statusCode, body: res.json<Record<string, unknown>>() };
}

describe('POST /api/v1/ce/import + commit', () => {
  it('XLSX demo → 201, đúng 20 cause · 9 effect · 70 cell (Bảng §12.2)', async () => {
    const dir = await makeTempProject();
    const app = await makeApp(dir);
    const { status, body } = await importXlsx(app, dir);
    expect(status).toBe(201);
    expect(body).toMatchObject({ causes: 20, effects: 9, cells: 70 });
    expect(body['sessionId']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('đuôi file lạ → 400; session không có → 410', async () => {
    const dir = await makeTempProject();
    const app = await makeApp(dir);
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/ce/import',
      payload: { filename: 'matrix.txt', contentBase64: Buffer.from('x').toString('base64') },
    });
    expect(bad.statusCode).toBe(400);
    const gone = await app.inject({ method: 'POST', url: '/api/v1/ce/import/nope/commit', payload: {} });
    expect(gone.statusCode).toBe(410);
  });

  it('commit ghi tests/ce-matrix.normalized.yaml; GET matrix đọc lại được', async () => {
    const dir = await makeTempProject();
    const app = await makeApp(dir);
    const { body } = await importXlsx(app, dir);
    const sessionId = body['sessionId'] as string;
    const commit = await app.inject({
      method: 'POST',
      url: `/api/v1/ce/import/${sessionId}/commit`,
      payload: {},
    });
    expect(commit.statusCode).toBe(200);
    expect(commit.json()).toMatchObject({ file: 'tests/ce-matrix.normalized.yaml' });
    const text = await readFile(join(dir, 'tests', 'ce-matrix.normalized.yaml'), 'utf8');
    expect(text).toContain('CE-001');
    const matrix = await app.inject({ method: 'GET', url: '/api/v1/ce/matrix' });
    expect(matrix.statusCode).toBe(200);
    expect(matrix.json()).toMatchObject({ causes: 20, effects: 9, cells: 70 });
  });
});

describe('GET/POST /api/v1/ce/bindings + suggest + generate', () => {
  it('GET bindings của demo → 200; POST yaml hợp lệ round-trip → 200', async () => {
    const dir = await makeTempProject();
    const app = await makeApp(dir);
    const got = await app.inject({ method: 'GET', url: '/api/v1/ce/bindings' });
    expect(got.statusCode).toBe(200);
    const yaml = got.json<{ yaml: string }>().yaml;
    expect(yaml).toContain('global:');
    expect(yaml).toContain('startOrder:');
    const saved = await app.inject({
      method: 'POST',
      url: '/api/v1/ce/bindings',
      payload: { yaml },
    });
    expect(saved.statusCode).toBe(200);
  });

  it('POST bindings tag không tồn tại → 400 + diagnostics', async () => {
    const dir = await makeTempProject();
    const app = await makeApp(dir);
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/ce/bindings',
      payload: {
        yaml: 'causes:\n  CE-001:\n    stimulus:\n      - set: { TAG_KHONG_CO: true }\n',
      },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json<{ diagnostics: unknown[] }>().diagnostics.length).toBeGreaterThan(0);
  });

  it('GET suggest → CE-001 confidence cao', async () => {
    const dir = await makeTempProject();
    const app = await makeApp(dir);
    const res = await app.inject({ method: 'GET', url: '/api/v1/ce/suggest' });
    expect(res.statusCode).toBe(200);
    const suggestions = res.json<{
      suggestions: { causes: Record<string, { confidence?: number }> };
    }>().suggestions;
    expect(Object.keys(suggestions.causes)).toHaveLength(20);
    expect(suggestions.causes['CE-001']?.confidence ?? 0).toBeGreaterThanOrEqual(0.8);
  });

  it(
    'POST generate → 26 test · 0 unbound, file ghi đĩa',
    { timeout: 60000 },
    async () => {
      const dir = await makeTempProject();
      const app = await makeApp(dir);
      const res = await app.inject({ method: 'POST', url: '/api/v1/ce/generate', payload: {} });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ tests: 26, unbound: 0 });
      const text = await readFile(join(dir, 'tests', 'generated', 'ce.test.yaml'), 'utf8');
      expect(text).toContain('CE-001');
    },
  );

  it('GET unbound: chưa generate → []; sau generate → [] (demo 0 unbound)', async () => {
    const dir = await makeTempProject();
    const app = await makeApp(dir);
    const before = await app.inject({ method: 'GET', url: '/api/v1/ce/unbound' });
    expect(before.statusCode).toBe(200);
    expect(before.json()).toEqual({ unbound: [] });
    await app.inject({ method: 'POST', url: '/api/v1/ce/generate', payload: {} });
    const after = await app.inject({ method: 'GET', url: '/api/v1/ce/unbound' });
    expect(after.statusCode).toBe(200);
    expect(after.json()).toEqual({ unbound: [] });
  });
});

describe('POST /api/v1/ce/try + /api/v1/ce/validate', () => {
  it(
    'try FN01 → PASS; equipment lạ → 400',
    { timeout: 120000 },
    async () => {
      const dir = await makeTempProject();
      const app = await makeApp(dir);
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/ce/try',
        payload: { equipment: 'FN01' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ ok: true, status: 'PASS' });
      const bad = await app.inject({
        method: 'POST',
        url: '/api/v1/ce/try',
        payload: { equipment: 'KHONG_CO' },
      });
      expect(bad.statusCode).toBe(400);
    },
  );

  it('validate: biểu thức lỗi → ok false; bindings lỗi → ok false', async () => {
    const dir = await makeTempProject();
    const app = await makeApp(dir);
    const badTest = await app.inject({
      method: 'POST',
      url: '/api/v1/ce/validate',
      payload: {
        kind: 'test',
        yaml: 'suite: x\ntests:\n  - id: T1\n    steps:\n      - expect:\n          - assert: "1 +"\n',
      },
    });
    expect(badTest.statusCode).toBe(200);
    const badTestBody = badTest.json<{ ok: boolean; diagnostics: unknown[] }>();
    expect(badTestBody.ok).toBe(false);
    expect(badTestBody.diagnostics.length).toBeGreaterThan(0);
    const badBindings = await app.inject({
      method: 'POST',
      url: '/api/v1/ce/validate',
      payload: { kind: 'bindings', yaml: 'causes: [không phải map]\n' },
    });
    expect(badBindings.statusCode).toBe(200);
    expect(badBindings.json<{ ok: boolean }>().ok).toBe(false);
  });
});
