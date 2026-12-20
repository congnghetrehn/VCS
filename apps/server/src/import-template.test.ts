// Test route tải template IO list — @vcs/server (§35).
// Fastify inject (không mở cổng thật); bytes so với file trên đĩa.

import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { ImportSessionStore } from './import-session.js';
import { registerImportRoutes } from './import-routes.js';
import {
  TEMPLATE_CONTENT_TYPE,
  TEMPLATE_FILENAME,
  resolveTemplatesDir,
} from './templates.js';

const ROOT = join(fileURLToPath(new URL('../../..', import.meta.url)));
const TEMPLATE = join(ROOT, 'templates', TEMPLATE_FILENAME);
const HELLO_TAGS = join(ROOT, 'examples', 'hello-tags');

const apps: FastifyInstance[] = [];

afterEach(async () => {
  for (const app of apps.splice(0)) await app.close();
});

async function makeApp(templatesDir?: string | null): Promise<FastifyInstance> {
  const app = Fastify();
  registerImportRoutes(app, new ImportSessionStore(), HELLO_TAGS, templatesDir);
  await app.ready();
  apps.push(app);
  return app;
}

describe('GET /api/v1/import/template', () => {
  it('trả 200 + header xlsx + attachment + bytes khớp file templates/', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: '/api/v1/import/template' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe(TEMPLATE_CONTENT_TYPE);
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="${TEMPLATE_FILENAME}"`,
    );
    const expected = await readFile(TEMPLATE);
    expect(res.rawPayload).toEqual(expected);
  });

  it('trả 404 khi thư mục templates không có file mẫu', async () => {
    const empty = await mkdtemp(join(tmpdir(), 'vcs-template-404-'));
    const app = await makeApp(empty);
    const res = await app.inject({ method: 'GET', url: '/api/v1/import/template' });
    expect(res.statusCode).toBe(404);
    expect(res.json<{ error: string }>().error).toContain(TEMPLATE_FILENAME);
  });

  it('trả 404 khi templatesDir = null', async () => {
    const app = await makeApp(null);
    const res = await app.inject({ method: 'GET', url: '/api/v1/import/template' });
    expect(res.statusCode).toBe(404);
  });
});

describe('resolveTemplatesDir', () => {
  it('tìm được templates/ từ src/ (dev, tsx) và từ dist/ (bundle)', () => {
    expect(resolveTemplatesDir(join(ROOT, 'apps', 'server', 'src'))).toBe(
      join(ROOT, 'templates'),
    );
    expect(resolveTemplatesDir(join(ROOT, 'apps', 'server', 'dist'))).toBe(
      join(ROOT, 'templates'),
    );
  });

  it('trả null khi không có templates/ trên đường đi ngược', async () => {
    const empty = await mkdtemp(join(tmpdir(), 'vcs-template-none-'));
    expect(resolveTemplatesDir(empty)).toBeNull();
  });
});
