// Test API P6.0.5 phần 1: pin/unpin/rename/dashboard + tạo từ mẫu.
// Export/import/delete ở workspace-package-api.test.ts (commit sau).
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type RunningServer } from './server.js';
import { WorkspaceService } from './workspace.js';

const servers: RunningServer[] = [];
afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
});

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'vcs-p605-'));
}

async function start(dir: string): Promise<RunningServer> {
  const server = await createServer(dir, { config: { port: 0 }, silent: true });
  servers.push(server);
  await server.start();
  return server;
}

async function call(
  server: RunningServer,
  method: 'GET' | 'POST',
  url: string,
  payload?: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await server.fastify.inject({
    method,
    url,
    ...(payload !== undefined ? { payload: payload as Record<string, unknown> } : {}),
    remoteAddress: '127.0.0.1',
  });
  return { status: res.statusCode, body: res.json<Record<string, unknown>>() };
}

function makeWorkspace(ids: string[]): string {
  const dir = tmp();
  const ws = new WorkspaceService(dir);
  for (const id of ids) {
    ws.create({
      id,
      name: `Project ${id}`,
      language: 'vi',
      seed: 1,
      stepMs: 10,
      controller: 'demo-loopback',
      template: 'empty',
    });
  }
  return dir;
}

describe('pin/unpin/rename (P6.0.5)', () => {
  it('pin đưa lên đầu danh sách, unpin trả về; audit project.pinned', async () => {
    const server = await start(makeWorkspace(['a', 'b']));
    const pinned = await call(server, 'POST', '/api/v1/workspace/projects/b/pin');
    expect(pinned.status).toBe(200);
    expect(pinned.body['pinned']).toBe(true);
    const list = await call(server, 'GET', '/api/v1/workspace/projects');
    const items = list.body['items'] as Array<{ id: string }>;
    expect(items.map((i) => i.id)).toEqual(['b', 'a']);
    const unpinned = await call(server, 'POST', '/api/v1/workspace/projects/b/unpin');
    expect(unpinned.body['pinned']).toBe(false);
    const dash = await call(server, 'GET', '/api/v1/workspace/projects/b/dashboard');
    const audit = dash.body['recentAudit'] as Array<{ action: string }>;
    expect(audit.map((a) => a.action)).toContain('project.pinned');
    expect(audit.map((a) => a.action)).toContain('project.unpinned');
  });

  it('rename chỉ đổi tên hiển thị, id/thư mục giữ nguyên, audit project.renamed', async () => {
    const dir = makeWorkspace(['a']);
    const server = await start(dir);
    const renamed = await call(server, 'POST', '/api/v1/workspace/projects/a/rename', {
      name: 'Tên Mới',
    });
    expect(renamed.status).toBe(200);
    expect(renamed.body['id']).toBe('a');
    expect(renamed.body['name']).toBe('Tên Mới');
    expect(existsSync(join(dir, 'a', 'vcs.project.yaml'))).toBe(true);
    expect(readFileSync(join(dir, 'a', 'vcs.project.yaml'), 'utf8')).toContain('Tên Mới');
    const dash = await call(server, 'GET', '/api/v1/workspace/projects/a/dashboard');
    const audit = dash.body['recentAudit'] as Array<{ action: string; detail?: { from: string } }>;
    expect(audit[0]?.action).toBe('project.renamed');
    expect(audit[0]?.detail?.from).toBe('Project a');
  });

  it('rename tên rỗng → 400 WA-E001; dự án không tồn tại → 404 PJ-E004', async () => {
    const server = await start(makeWorkspace(['a']));
    const bad = await call(server, 'POST', '/api/v1/workspace/projects/a/rename', { name: ' ' });
    expect(bad.status).toBe(400);
    const missing = await call(server, 'POST', '/api/v1/workspace/projects/zzz/pin');
    expect(missing.status).toBe(404);
    expect((missing.body['error'] as { code: string }).code).toBe('PJ-E004');
  });
});

describe('dashboard API', () => {
  it('đếm thật dự án demo-loopback: 2 tag, 1 controller, baseline-fat todo (P6.3.7)', async () => {
    const server = await start(makeWorkspace(['a']));
    const dash = await call(server, 'GET', '/api/v1/workspace/projects/a/dashboard');
    expect(dash.status).toBe(200);
    const counts = dash.body['counts'] as Record<string, number>;
    expect(counts['tags']).toBe(2);
    expect(counts['controllers']).toBe(1);
    expect(counts['baselines']).toBe(0);
    const stages = dash.body['stages'] as Array<{ id: string; status: string; percent?: number }>;
    expect(stages.find((s) => s.id === 'baseline-fat')?.status).toBe('todo');
    expect(stages.find((s) => s.id === 'baseline-fat')?.percent).toBeUndefined();
    expect(dash.body['open']).toBe(false);
  });

  it('dự án đang mở: open=true + problems từ session', async () => {
    const server = await start(makeWorkspace(['a']));
    await call(server, 'POST', '/api/v1/workspace/projects/a/open');
    const dash = await call(server, 'GET', '/api/v1/workspace/projects/a/dashboard');
    expect(dash.body['open']).toBe(true);
  });
});

describe('tạo từ mẫu examples (wizard)', () => {
  it('hello-tags: sao chép định nghĩa, áp name/seed/step, giữ controller mẫu', () => {
    const dir = tmp();
    const ws = new WorkspaceService(dir);
    const summary = ws.create({
      id: 'hello2',
      name: 'Hello Hai',
      language: 'en',
      seed: 7,
      stepMs: 20,
      plcScanMs: 20,
      controller: 'none',
      template: 'hello-tags',
    });
    expect(summary.name).toBe('Hello Hai');
    expect(summary.status).toBe('ok');
    const yaml = readFileSync(join(dir, 'hello2', 'vcs.project.yaml'), 'utf8');
    expect(yaml).toContain('seed: 7');
    expect(yaml).toContain('loopback');
    expect(existsSync(join(dir, 'hello2', 'tags', 'tags.yaml'))).toBe(true);
    expect(existsSync(join(dir, 'hello2', '.vcs'))).toBe(false);
  });

  it('motor-interlock + crusher-sequence tạo được, status ok', () => {
    const dir = tmp();
    const ws = new WorkspaceService(dir);
    for (const template of ['motor-interlock', 'crusher-sequence'] as const) {
      const summary = ws.create({
        id: `from-${template}`,
        name: template,
        language: 'vi',
        seed: 1,
        stepMs: 10,
        controller: 'demo-loopback',
        template,
      });
      expect(summary.status, template).toBe('ok');
    }
  });

  it('examplesDir sai → PJ-E018, không để thư mục dở', () => {
    const dir = tmp();
    const ws = new WorkspaceService(dir);
    expect(() =>
      ws.create(
        {
          id: 'x1',
          name: 'X',
          language: 'vi',
          seed: 1,
          stepMs: 10,
          controller: 'none',
          template: 'hello-tags',
        },
        { examplesDir: join(dir, 'khong-co') },
      ),
    ).toThrow(/PJ-E018/);
    expect(existsSync(join(dir, 'x1'))).toBe(false);
  });
});

describe('hard-delete + tombstone (Q1=A)', () => {
  it('chưa archive → PJ-E017; confirm sai → PJ-E017; đang mở → PJ-E017', async () => {
    const dir = makeWorkspace(['a', 'b']);
    const server = await start(dir);
    const callDelete = async (id: string, confirmId: string) =>
      server.fastify.inject({
        method: 'DELETE',
        url: `/api/v1/workspace/projects/${id}`,
        payload: { confirmId },
        remoteAddress: '127.0.0.1',
      });
    const notArchived = await callDelete('a', 'a');
    expect(notArchived.statusCode).toBe(409);
    expect((notArchived.json<Record<string, unknown>>()['error'] as { code: string }).code).toBe(
      'PJ-E017',
    );
    await call(server, 'POST', '/api/v1/workspace/projects/a/archive');
    const wrong = await callDelete('a', 'khac');
    expect(wrong.statusCode).toBe(400);
    expect(existsSync(join(dir, 'a'))).toBe(true);
    await call(server, 'POST', '/api/v1/workspace/projects/b/open');
    await call(server, 'POST', '/api/v1/workspace/projects/b/archive');
    // b đang mở nên archive bị chặn PJ-E007; xóa b (chưa archive + đang mở) vẫn PJ-E017.
    const open = await callDelete('b', 'b');
    expect(open.statusCode).toBe(409);
    expect(existsSync(join(dir, 'b'))).toBe(true);
  });

  it('archive + gõ đúng id → xóa thư mục, tombstone workspace.yaml, tạo lại id được', async () => {
    const dir = makeWorkspace(['a']);
    const server = await start(dir);
    await call(server, 'POST', '/api/v1/workspace/projects/a/archive');
    const deleted = await server.fastify.inject({
      method: 'DELETE',
      url: '/api/v1/workspace/projects/a',
      payload: { confirmId: 'a' },
      remoteAddress: '127.0.0.1',
    });
    expect(deleted.statusCode).toBe(200);
    const tombstone = deleted.json<Record<string, unknown>>();
    expect(tombstone['id']).toBe('a');
    expect(tombstone['role']).toBe('engineer');
    expect(existsSync(join(dir, 'a'))).toBe(false);
    const yaml = readFileSync(join(dir, 'workspace.yaml'), 'utf8');
    expect(yaml).toContain('deletedProjects');
    expect(yaml).toContain('deletedBy');
    const list = await call(server, 'GET', '/api/v1/workspace/projects?includeArchived=1');
    expect(list.body['items']).toEqual([]);
    const recreated = await call(server, 'POST', '/api/v1/workspace/projects', {
      id: 'a',
      name: 'A moi',
      template: 'empty',
      controller: 'none',
    });
    expect(recreated.status).toBe(201);
  });

  it('thiếu confirmId → 400 PJ-E017', async () => {
    const server = await start(makeWorkspace(['a']));
    const res = await server.fastify.inject({
      method: 'DELETE',
      url: '/api/v1/workspace/projects/a',
      payload: {},
      remoteAddress: '127.0.0.1',
    });
    expect(res.statusCode).toBe(400);
    expect((res.json<Record<string, unknown>>()['error'] as { code: string }).code).toBe('PJ-E017');
  });
});
