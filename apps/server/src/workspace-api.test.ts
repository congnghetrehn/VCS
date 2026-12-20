// Test API /api/v1/workspace/* (P6.0.3 Q1/Q2/Q3=A): ma trận vai,
// vòng đời create/open/close/reload/duplicate/archive, audit, topic WS.
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { Role } from '@vcs/schemas';
import { generateRoleToken } from './auth.js';
import { createServer, type RunningServer } from './server.js';
import { WorkspaceService } from './workspace.js';

const servers: RunningServer[] = [];
afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
});

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'vcs-ws-api-'));
}

function makeWorkspace(ids: string[]): string {
  const dir = tmp();
  const ws = new WorkspaceService(dir);
  for (const id of ids) {
    ws.create({ id, name: `Project ${id}`, language: 'vi', seed: 1, stepMs: 10, controller: 'demo-loopback', template: 'empty' });
  }
  return dir;
}

async function start(dir: string, opts?: Parameters<typeof createServer>[1]): Promise<RunningServer> {
  const server = await createServer(dir, { config: { port: 0 }, silent: true, ...opts });
  servers.push(server);
  await server.start();
  return server;
}

interface InjectResult {
  status: number;
  body: Record<string, unknown>;
}

async function call(
  server: RunningServer,
  method: 'GET' | 'POST' | 'DELETE',
  url: string,
  opts?: { token?: string; payload?: unknown; origin?: string; remoteAddress?: string },
): Promise<InjectResult> {
  const res = await server.fastify.inject({
    method,
    url,
    headers: {
      ...(opts?.token !== undefined ? { authorization: `Bearer ${opts.token}` } : {}),
      ...(opts?.origin !== undefined ? { origin: opts.origin } : {}),
    },
    ...(opts?.payload !== undefined ? { payload: opts.payload as Record<string, unknown> } : {}),
    remoteAddress: opts?.remoteAddress ?? '127.0.0.1',
  });
  let body: Record<string, unknown> = {};
  try {
    body = res.json<Record<string, unknown>>();
  } catch {
    body = { raw: res.body };
  }
  return { status: res.statusCode, body };
}

function errorCode(result: InjectResult): string {
  return (result.body['error'] as { code?: string } | undefined)?.code ?? '';
}

describe('ma trận vai Q1=A (manageWorkspace chỉ engineer)', () => {
  const tokens = {
    engineer: generateRoleToken('engineer'),
    witness: generateRoleToken('witness'),
    instructor: generateRoleToken('instructor'),
    trainee: generateRoleToken('trainee'),
  };
  const tokenHashes = Object.fromEntries(
    Object.entries(tokens).map(([role, t]) => [role, t.hash]),
  ) as { [K in Role]: string };

  async function roleServer(): Promise<RunningServer> {
    const dir = makeWorkspace(['a']);
    return start(dir, {
      config: { port: 0, host: '0.0.0.0' },
      auth: { tokenHashes },
    });
  }

  for (const role of ['engineer', 'witness', 'instructor'] as const) {
    it(`${role} xem workspace + danh sách dự án`, async () => {
      const server = await roleServer();
      const remote = { token: tokens[role].token, remoteAddress: '192.168.1.50' };
      expect((await call(server, 'GET', '/api/v1/workspace', remote)).status).toBe(200);
      expect((await call(server, 'GET', '/api/v1/workspace/projects', remote)).status).toBe(200);
    });
  }

  it('trainee không thấy danh sách (403 AUTH-E002)', async () => {
    const server = await roleServer();
    const remote = { token: tokens.trainee.token, remoteAddress: '192.168.1.50' };
    const res = await call(server, 'GET', '/api/v1/workspace/projects', remote);
    expect(res.status).toBe(403);
    expect(errorCode(res)).toBe('AUTH-E002');
    expect((await call(server, 'GET', '/api/v1/workspace', remote)).status).toBe(403);
  });

  for (const role of ['witness', 'instructor', 'trainee'] as const) {
    it(`${role} không tạo/mở/đóng/nạp lại/nhân bản/lưu trữ (403)`, async () => {
      const server = await roleServer();
      const remote = { token: tokens[role].token, remoteAddress: '192.168.1.50' };
      const ops: Array<[string, unknown]> = [
        ['/api/v1/workspace/projects', { id: 'x', name: 'X' }],
        ['/api/v1/workspace/projects/a/open', {}],
        ['/api/v1/workspace/projects/a/close', {}],
        ['/api/v1/workspace/projects/a/reload', {}],
        ['/api/v1/workspace/projects/a/duplicate', { newId: 'a2' }],
        ['/api/v1/workspace/projects/a/archive', {}],
        ['/api/v1/workspace/projects/a/unarchive', {}],
      ];
      for (const [url, payload] of ops) {
        const res = await call(server, 'POST', url, { ...remote, payload });
        expect(res.status, url).toBe(403);
        expect(errorCode(res), url).toBe('AUTH-E002');
      }
      expect(server.currentProjectId).toBeNull();
    });
  }

  it('engineer token mở/đóng được từ ngoài loopback', async () => {
    const server = await roleServer();
    const remote = { token: tokens.engineer.token, remoteAddress: '192.168.1.50' };
    const opened = await call(server, 'POST', '/api/v1/workspace/projects/a/open', { ...remote, payload: {} });
    expect(opened.status).toBe(200);
    expect(server.currentProjectId).toBe('a');
    const closed = await call(server, 'POST', '/api/v1/workspace/projects/a/close', { ...remote, payload: {} });
    expect(closed.status).toBe(200);
    expect(server.currentProjectId).toBeNull();
  });
});

describe('vòng đời qua API', () => {
  it('create 201 → list thấy → open → audit created/opened', async () => {
    const dir = makeWorkspace([]);
    const server = await start(dir);
    const created = await call(server, 'POST', '/api/v1/workspace/projects', {
      payload: { id: 'p1', name: 'P1' },
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ id: 'p1', name: 'P1', status: 'ok', open: false });
    const list = await call(server, 'GET', '/api/v1/workspace/projects');
    expect((list.body['items'] as unknown[]).length).toBe(1);
    const opened = await call(server, 'POST', '/api/v1/workspace/projects/p1/open', { payload: {} });
    expect(opened.status).toBe(200);
    expect((opened.body['project'] as { id: string }).id).toBe('p1');
    const audit = await call(server, 'GET', '/api/v1/audit?limit=50');
    const actions = (audit.body['items'] as Array<{ action: string }>).map((r) => r.action);
    expect(actions).toContain('project.created');
    expect(actions).toContain('project.opened');
  });

  it('create trùng id 409 PJ-E010; body sai 400 WA-E001; id traversal 400', async () => {
    const dir = makeWorkspace(['a']);
    const server = await start(dir);
    const dup = await call(server, 'POST', '/api/v1/workspace/projects', {
      payload: { id: 'a', name: 'A2' },
    });
    expect(dup.status).toBe(409);
    expect(errorCode(dup)).toBe('PJ-E010');
    const bad = await call(server, 'POST', '/api/v1/workspace/projects', { payload: { id: 'x' } });
    expect(bad.status).toBe(400);
    expect(errorCode(bad)).toBe('WA-E001');
    const traversal = await call(server, 'POST', '/api/v1/workspace/projects', {
      payload: { id: '../evil', name: 'Evil' },
    });
    expect(traversal.status).toBe(400);
    expect(existsSync(join(dir, '..', 'evil'))).toBe(false);
  });

  it('open không tồn tại 404 PJ-E004; open invalid 422 + diagnostics, current giữ nguyên', async () => {
    const dir = makeWorkspace(['a']);
    mkdirSync(join(dir, 'bad', 'tags'), { recursive: true });
    writeFileSync(join(dir, 'bad', 'vcs.project.yaml'), 'schemaVersion: 1\nname: Bad\ncontrollers: []\n', 'utf8');
    writeFileSync(
      join(dir, 'bad', 'tags', 'tags.yaml'),
      'tags:\n  - name: X\n    type: WrongType\n    area: I\n    address: "%I0.0"\n    controller: PLC1\n',
      'utf8',
    );
    const server = await start(dir);
    const missing = await call(server, 'POST', '/api/v1/workspace/projects/khong-co/open', { payload: {} });
    expect(missing.status).toBe(404);
    expect(errorCode(missing)).toBe('PJ-E004');
    await call(server, 'POST', '/api/v1/workspace/projects/a/open', { payload: {} });
    const invalid = await call(server, 'POST', '/api/v1/workspace/projects/bad/open', { payload: {} });
    expect(invalid.status).toBe(422);
    expect((invalid.body['diagnostics'] as unknown[]).length).toBeGreaterThan(0);
    expect(server.currentProjectId).toBe('a');
  });

  it('close/reload sai id 409 PJ-E005; reload đúng id 200 sim reset', async () => {
    const dir = makeWorkspace(['a', 'b']);
    const server = await start(dir);
    await call(server, 'POST', '/api/v1/workspace/projects/a/open', { payload: {} });
    const closeWrong = await call(server, 'POST', '/api/v1/workspace/projects/b/close', { payload: {} });
    expect(closeWrong.status).toBe(409);
    expect(errorCode(closeWrong)).toBe('PJ-E005');
    const reloadWrong = await call(server, 'POST', '/api/v1/workspace/projects/b/reload', { payload: {} });
    expect(reloadWrong.status).toBe(409);
    const reloaded = await call(server, 'POST', '/api/v1/workspace/projects/a/reload', { payload: {} });
    expect(reloaded.status).toBe(200);
    expect((reloaded.body['project'] as { simTimeMs: number }).simTimeMs).toBe(0);
    const closed = await call(server, 'POST', '/api/v1/workspace/projects/a/close', { payload: {} });
    expect(closed.status).toBe(200);
    expect(closed.body['note']).toContain('import');
    // Sau close: route cũ 409, audit của dự án đã đóng không đọc qua API được nữa.
    expect((await call(server, 'GET', '/api/v1/tags')).status).toBe(409);
  });

  it('duplicate 201 không nhân bản bằng chứng; audit duplicatedFrom/To', async () => {
    const dir = makeWorkspace(['a']);
    const server = await start(dir);
    await call(server, 'POST', '/api/v1/workspace/projects/a/open', { payload: {} });
    const dup = await call(server, 'POST', '/api/v1/workspace/projects/a/duplicate', {
      payload: { newId: 'a-copy' },
    });
    expect(dup.status).toBe(201);
    // Bản sao không có artifact/kết quả của nguồn (chỉ audit duplicatedFrom).
    expect(existsSync(join(dir, 'a-copy', '.vcs', 'artifacts'))).toBe(false);
    const audit = await call(server, 'GET', '/api/v1/audit?limit=50');
    const actions = (audit.body['items'] as Array<{ action: string }>).map((r) => r.action);
    expect(actions).toContain('project.duplicatedTo');
    await call(server, 'POST', '/api/v1/workspace/projects/a-copy/open', { payload: {} });
    const auditCopy = await call(server, 'GET', '/api/v1/audit?limit=50');
    const copyActions = (auditCopy.body['items'] as Array<{ action: string }>).map((r) => r.action);
    expect(copyActions).toContain('project.duplicatedFrom');
  });

  it('archive: ẩn list, open 409 PJ-E007, unarchive mở lại được; archive đang mở 409', async () => {
    const dir = makeWorkspace(['a', 'b']);
    const server = await start(dir);
    await call(server, 'POST', '/api/v1/workspace/projects/a/open', { payload: {} });
    const archiveOpen = await call(server, 'POST', '/api/v1/workspace/projects/a/archive', { payload: {} });
    expect(archiveOpen.status).toBe(409);
    expect(errorCode(archiveOpen)).toBe('PJ-E007');
    await call(server, 'POST', '/api/v1/workspace/projects/a/close', { payload: {} });
    expect((await call(server, 'POST', '/api/v1/workspace/projects/a/archive', { payload: {} })).status).toBe(200);
    const list = await call(server, 'GET', '/api/v1/workspace/projects');
    expect((list.body['items'] as Array<{ id: string }>).map((p) => p.id)).toEqual(['b']);
    const listAll = await call(server, 'GET', '/api/v1/workspace/projects?includeArchived=1');
    expect((listAll.body['items'] as unknown[]).length).toBe(2);
    const openArchived = await call(server, 'POST', '/api/v1/workspace/projects/a/open', { payload: {} });
    expect(openArchived.status).toBe(409);
    expect(errorCode(openArchived)).toBe('PJ-E007');
    expect((await call(server, 'POST', '/api/v1/workspace/projects/a/unarchive', { payload: {} })).status).toBe(200);
    expect((await call(server, 'POST', '/api/v1/workspace/projects/a/open', { payload: {} })).status).toBe(200);
    const audit = await call(server, 'GET', '/api/v1/audit?limit=50');
    const actions = (audit.body['items'] as Array<{ action: string }>).map((r) => r.action);
    expect(actions).toContain('project.archived');
    expect(actions).toContain('project.unarchived');
    expect(actions).toContain('project.closed');
  });

  it('hard-delete P6.0.5 Q1=A: DELETE thiếu confirmId → 400 PJ-E017, dự án còn nguyên', async () => {
    const dir = makeWorkspace(['a']);
    const server = await start(dir);
    const res = await call(server, 'DELETE', '/api/v1/workspace/projects/a');
    expect(res.status).toBe(400);
    expect((res.body['error'] as { code: string }).code).toBe('PJ-E017');
    expect(existsSync(join(dir, 'a', 'vcs.project.yaml'))).toBe(true);
  });

  it('Origin lạ cho thao tác ghi workspace → 403', async () => {
    const dir = makeWorkspace(['a']);
    const server = await start(dir);
    const res = await call(server, 'POST', '/api/v1/workspace/projects/a/open', {
      payload: {},
      origin: 'https://evil.example.com',
    });
    expect(res.status).toBe(403);
    expect(server.currentProjectId).toBeNull();
  });

  it('env/health additive workspace + currentProject; health cũ nguyên vẹn', async () => {
    const dir = makeWorkspace(['a']);
    const server = await start(dir);
    const health = await call(server, 'GET', '/api/v1/env/health');
    expect(health.body).toEqual({ ok: true, version: '0.1.0' });
    let env = await call(server, 'GET', '/api/v1/env/health');
    expect(env.body['workspace']).toMatchObject({ kind: 'workspace', projectCount: 1 });
    expect(env.body['currentProject']).toBeNull();
    await call(server, 'POST', '/api/v1/workspace/projects/a/open', { payload: {} });
    env = await call(server, 'GET', '/api/v1/env/health');
    expect(env.body['currentProject']).toMatchObject({ id: 'a', name: 'Project a' });
    expect((env.body['store'] as { schemaVersion: number }).schemaVersion).toBeGreaterThan(0);
  });

  it('serve project trực tiếp: list 1 dự án, create/archive/duplicate 409 PJ-E008', async () => {
    const dir = makeWorkspace(['a']);
    const server = await start(join(dir, 'a'));
    expect(server.workspace.kind).toBe('project');
    expect(server.currentProjectId).toBe('a');
    const list = await call(server, 'GET', '/api/v1/workspace/projects');
    expect((list.body['items'] as Array<{ id: string; open: boolean }>)).toEqual([
      expect.objectContaining({ id: 'a', open: true }),
    ]);
    for (const [url, payload] of [
      ['/api/v1/workspace/projects', { id: 'x', name: 'X' }],
      ['/api/v1/workspace/projects/a/archive', {}],
      ['/api/v1/workspace/projects/a/duplicate', { newId: 'a2' }],
    ] as Array<[string, unknown]>) {
      const res = await call(server, 'POST', url, { payload });
      expect(res.status, url).toBe(409);
      expect(errorCode(res), url).toBe('PJ-E008');
    }
    // Reload/close/open lại chính nó vẫn được.
    expect((await call(server, 'POST', '/api/v1/workspace/projects/a/reload', { payload: {} })).status).toBe(200);
    expect((await call(server, 'POST', '/api/v1/workspace/projects/a/close', { payload: {} })).status).toBe(200);
    expect((await call(server, 'POST', '/api/v1/workspace/projects/a/open', { payload: {} })).status).toBe(200);
  });

  it('topic WS workspace: snapshot + sự kiện created đúng seq tăng', async () => {
    const dir = makeWorkspace(['a']);
    const server = await start(dir);
    await call(server, 'POST', '/api/v1/workspace/projects/a/open', { payload: {} });
    const socket = new WebSocket(`${server.url.replace('http', 'ws')}ws`);
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    const events: Array<{ topic: string; type: string; seq: number; data: unknown }> = [];
    socket.on('message', (data) => {
      const msg = JSON.parse((data as Buffer).toString('utf8')) as Record<string, unknown>;
      if (msg['topic'] === 'workspace') {
        events.push(msg as { topic: string; type: string; seq: number; data: unknown });
      }
    });
    socket.send(JSON.stringify({ type: 'hello', protocol: 2 }));
    await new Promise((r) => setTimeout(r, 100));
    socket.send(JSON.stringify({ type: 'subscribe', topic: 'workspace' }));
    await new Promise((r) => setTimeout(r, 150));
    expect(events[0]?.type).toBe('snapshot');
    expect((events[0]?.data as { currentProject: { id: string } }).currentProject.id).toBe('a');
    await call(server, 'POST', '/api/v1/workspace/projects', { payload: { id: 'p2', name: 'P2' } });
    await new Promise((r) => setTimeout(r, 150));
    const created = events.find((e) => e.type === 'project.created');
    expect(created).toBeDefined();
    expect((created?.seq ?? 0)).toBeGreaterThan(events[0]?.seq ?? 0);
    socket.close();
  });
  it('open cùng id đang mở là idempotent 200, không đóng/mở lại', async () => {
    const dir = makeWorkspace(['a']);
    const server = await start(dir);
    await call(server, 'POST', '/api/v1/workspace/projects/a/open', { payload: {} });
    const sessionBefore = server.session;
    const again = await call(server, 'POST', '/api/v1/workspace/projects/a/open', { payload: {} });
    expect(again.status).toBe(200);
    expect(server.session).toBe(sessionBefore);
  });

  it('list gồm dự án invalid với diagnostics, không sập API', async () => {
    const dir = makeWorkspace(['a']);
    mkdirSync(join(dir, 'bad'), { recursive: true });
    writeFileSync(join(dir, 'bad', 'vcs.project.yaml'), 'schemaVersion: 1\nname: [unclosed\n', 'utf8');
    const server = await start(dir);
    const list = await call(server, 'GET', '/api/v1/workspace/projects');
    expect(list.status).toBe(200);
    const items = list.body['items'] as Array<{ id: string; status: string; diagnostics?: unknown[] }>;
    expect(items.find((p) => p.id === 'bad')?.status).toBe('invalid');
    expect(items.find((p) => p.id === 'bad')?.diagnostics?.length).toBeGreaterThan(0);
    expect(items.find((p) => p.id === 'a')?.status).toBe('ok');
  });
});
