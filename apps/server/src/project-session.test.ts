// Test ProjectSession close() không rò + chuyển dự án (P6.0.3 PJ-04).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { openStore, StoreRepo } from '@vcs/store';
import { AuthLite, type AuthContext } from './auth.js';
import { resolveServerConfig } from './config.js';
import { JobError } from './jobs.js';
import { ProjectSession } from './project-session.js';
import { createServer, type RunningServer } from './server.js';
import { WorkspaceService } from './workspace.js';

const CTX: AuthContext = { actor: 'test', role: 'engineer', via: 'localhost' };
const servers: RunningServer[] = [];
const sessions: ProjectSession[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
  for (const s of sessions.splice(0)) await s.close();
});

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'vcs-session-'));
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

function deps(closeTimeoutMs = 5000) {
  return {
    auth: new AuthLite({ bindHost: '127.0.0.1' }),
    config: resolveServerConfig({ port: 0 }),
    closeTimeoutMs,
  };
}

async function openSession(dir: string, id: string, closeTimeoutMs?: number): Promise<ProjectSession> {
  const session = await ProjectSession.open(id, join(dir, id), deps(closeTimeoutMs));
  sessions.push(session);
  return session;
}

function readAuditActions(projectDir: string): string[] {
  const store = openStore(projectDir);
  try {
    return new StoreRepo(store.driver)
      .listAudit({ limit: 200, offset: 0 })
      .items.map((r) => r.action);
  } finally {
    store.close();
  }
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('ProjectSession.close() không rò', () => {
  it('mở/đóng 20 vòng: DB đổi tên được sau mỗi close, không lỗi', async () => {
    const dir = makeWorkspace(['a']);
    for (let i = 0; i < 20; i++) {
      const session = await ProjectSession.open('a', join(dir, 'a'), deps());
      const diagnostics = await session.close({ ctx: CTX });
      expect(diagnostics).toEqual([]);
      const db = join(dir, 'a', '.vcs', 'vcs.db');
      renameSync(db, `${db}.bak`);
      renameSync(`${db}.bak`, db);
    }
  }, 60000);

  it('close hai lần idempotent, cùng kết quả', async () => {
    const dir = makeWorkspace(['a']);
    const session = await openSession(dir, 'a');
    const first = await session.close({ ctx: CTX });
    const second = await session.close({ ctx: CTX });
    expect(second).toBe(first);
    expect(session.closing).toBe(true);
  });

  it('audit project.closed ghi trước khi đóng store', async () => {
    const dir = makeWorkspace(['a']);
    const session = await openSession(dir, 'a');
    await session.close({ ctx: CTX, reason: 'test' });
    expect(readAuditActions(join(dir, 'a'))).toContain('project.closed');
  });

  it('fake external adapter stop() được gọi + await khi close', async () => {
    const dir = makeWorkspace(['a']);
    const session = await openSession(dir, 'a');
    let stopped = false;
    session.bundle.controllers.push({
      id: 'EXT1',
      kind: 'external',
      stop: async () => {
        await sleep(20);
        stopped = true;
      },
    } as never);
    await session.close({ ctx: CTX });
    expect(stopped).toBe(true);
  });

  it('adapter stop() lỗi → PJ-W001, close vẫn xong, DB đóng sạch', async () => {
    const dir = makeWorkspace(['a']);
    const session = await openSession(dir, 'a');
    session.bundle.controllers.push({
      id: 'EXT1',
      kind: 'external',
      stop: () => {
        throw new Error('socket lỗi');
      },
    } as never);
    const diagnostics = await session.close({ ctx: CTX });
    expect(diagnostics.map((d) => d.code)).toContain('PJ-W001');
    const db = join(dir, 'a', '.vcs', 'vcs.db');
    renameSync(db, `${db}.bak`);
    renameSync(`${db}.bak`, db);
  });

  it('adapter stop() treo → trần chờ + PJ-W001, không treo close', async () => {
    const dir = makeWorkspace(['a']);
    const session = await openSession(dir, 'a', 120);
    session.bundle.controllers.push({
      id: 'EXT1',
      kind: 'external',
      stop: () => new Promise<void>(() => undefined),
    } as never);
    const started = Date.now();
    const diagnostics = await session.close({ ctx: CTX });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(diagnostics.some((d) => d.code === 'PJ-W001' && d.message.includes('EXT1'))).toBe(true);
  });

  it('job running tôn trọng AbortSignal → cancelled khi close', async () => {
    const dir = makeWorkspace(['a']);
    const session = await openSession(dir, 'a');
    const job = session.jobs.submit({
      kind: 'test-hang',
      lane: 'cpu',
      handler: (ctx) =>
        new Promise((resolve) => {
          ctx.signal.addEventListener('abort', () => { resolve(undefined); });
        }),
    });
    await sleep(30);
    await session.close({ ctx: CTX });
    const store = openStore(join(dir, 'a'));
    try {
      expect(new StoreRepo(store.driver).getJob(job.id)?.state).toBe('cancelled');
    } finally {
      store.close();
    }
  });

  it('job phớt lờ AbortSignal → trần chờ, JOB-E002 + PJ-W001, ghi muộn cô lập', async () => {
    const dir = makeWorkspace(['a']);
    const session = await openSession(dir, 'a', 150);
    let release: (() => void) | undefined;
    const job = session.jobs.submit({
      kind: 'test-ignore-abort',
      lane: 'cpu',
      handler: async (ctx) => {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        // Ghi muộn sau khi store đã đóng: phải cô lập, không sập.
        ctx.log('muộn');
        ctx.progress(50);
        return { result: { late: true } };
      },
    });
    await sleep(30);
    const started = Date.now();
    const diagnostics = await session.close({ ctx: CTX });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(diagnostics.some((d) => d.code === 'PJ-W001')).toBe(true);
    const store = openStore(join(dir, 'a'));
    try {
      const rec = new StoreRepo(store.driver).getJob(job.id);
      expect(rec?.state).toBe('error');
      expect((rec?.error as { code?: string } | undefined)?.code).toBe('JOB-E002');
    } finally {
      store.close();
    }
    release?.();
    await sleep(100);
    // Mở lại được sau handler ghi muộn.
    const again = await openSession(dir, 'a');
    expect(again.currentProject().id).toBe('a');
  });

  it('submit job sau close → PJ-E011 409', async () => {
    const dir = makeWorkspace(['a']);
    const session = await openSession(dir, 'a');
    await session.close({ ctx: CTX });
    try {
      session.jobs.submit({ kind: 'x', lane: 'io', handler: () => Promise.resolve(undefined) });
      throw new Error('kỳ vọng JobError');
    } catch (err) {
      expect(err).toBeInstanceOf(JobError);
      expect((err as JobError).diagnostic.code).toBe('PJ-E011');
      expect((err as JobError).status).toBe(409);
    }
  });

  it('watcher im lặng sau close: sửa file không phát files.changed', async () => {
    const dir = makeWorkspace(['a']);
    const session = await openSession(dir, 'a');
    const events: unknown[] = [];
    session.eventBus.subscribe('files', (e) => events.push(e));
    await session.close({ ctx: CTX });
    writeFileSync(join(dir, 'a', 'tags', 'tags.yaml'), 'tags: []\n# sửa sau close\n', 'utf8');
    await sleep(500);
    expect(events).toEqual([]);
  });

  it('cổng gateway bind lại được sau close', async () => {
    const dir = makeWorkspace(['a']);
    // Lấy một cổng trống rồi dùng làm cổng Modbus gateway.
    const probe = createNetServer();
    await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
    const address = probe.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    await new Promise<void>((resolve) => { probe.close(() => { resolve(); }); });
    mkdirSync(join(dir, 'a', 'comms'), { recursive: true });
    writeFileSync(
      join(dir, 'a', 'comms', 'comms.yaml'),
      `modbusServers:\n  - id: mb1\n    controller: PLC1\n    port: ${String(port)}\n`,
      'utf8',
    );
    const session = await openSession(dir, 'a');
    await session.start();
    await session.close({ ctx: CTX });
    const rebind = createNetServer();
    await new Promise<void>((resolve, reject) => {
      rebind.once('error', reject);
      rebind.listen(port, '127.0.0.1', resolve);
    });
    await new Promise<void>((resolve) => { rebind.close(() => { resolve(); }); });
  });
});

describe('chuyển dự án qua server (SessionRef delegation)', () => {
  async function startWorkspace(dir: string): Promise<RunningServer> {
    const server = await createServer(dir, { config: { port: 0 }, silent: true });
    servers.push(server);
    await server.start();
    return server;
  }

  it('workspace chưa mở: route miền v1 409 PJ-E005, health ok, workspace list rỗng current', async () => {
    const dir = makeWorkspace(['a', 'b']);
    const server = await startWorkspace(dir);
    expect(server.currentProjectId).toBeNull();
    const health = await fetch(`${server.url}api/v1/env/health`);
    expect(health.status).toBe(200);
    const project = await fetch(`${server.url}api/v1/tags`);
    expect(project.status).toBe(409);
    expect(((await project.json()) as { error: { code: string } }).error.code).toBe('PJ-E005');
    const files = await fetch(`${server.url}api/v1/files`);
    expect(files.status).toBe(409);
    const info = await (await fetch(`${server.url}api/v1/workspace`)).json() as {
      kind: string;
      currentProject: unknown;
      projectCount: number;
    };
    expect(info).toMatchObject({ kind: 'workspace', currentProject: null, projectCount: 2 });
  });

  it('chuyển A→B→A: route/tag/file đúng dự án đích, không lẫn', async () => {
    const dir = makeWorkspace(['a', 'b']);
    const server = await startWorkspace(dir);
    await server.openProject('a', CTX);
    let info = (await (await fetch(`${server.url}api/v1/workspace`)).json()) as { currentProject: { name: string } | null };
    expect(info.currentProject?.name).toBe('Project a');
    await server.openProject('b', CTX);
    info = (await (await fetch(`${server.url}api/v1/workspace`)).json()) as { currentProject: { name: string } | null };
    expect(info.currentProject?.name).toBe('Project b');
    // Ghi file qua API khi đang mở B → chỉ B đổi.
    const write = await fetch(`${server.url}api/v1/files/content?path=tags/note.txt`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: 'chi-B' }),
    });
    expect(write.status).toBe(200);
    expect(readFileSync(join(dir, 'b', 'tags', 'note.txt'), 'utf8')).toBe('chi-B');
    expect(existsSync(join(dir, 'a', 'tags', 'note.txt'))).toBe(false);
    await server.openProject('a', CTX);
    info = (await (await fetch(`${server.url}api/v1/workspace`)).json()) as { currentProject: { name: string } | null };
    expect(info.currentProject?.name).toBe('Project a');
    expect(server.currentProjectId).toBe('a');
  });

  it('mở B lỗi validate → giữ A chạy nguyên vẹn', async () => {
    const dir = makeWorkspace(['a']);
    mkdirSync(join(dir, 'bad', 'tags'), { recursive: true });
    writeFileSync(
      join(dir, 'bad', 'vcs.project.yaml'),
      'schemaVersion: 1\nname: Bad\ncontrollers: []\n',
      'utf8',
    );
    writeFileSync(
      join(dir, 'bad', 'tags', 'tags.yaml'),
      'tags:\n  - name: X\n    type: WrongType\n    area: I\n    address: "%I0.0"\n    controller: PLC1\n',
      'utf8',
    );
    const server = await startWorkspace(dir);
    await server.openProject('a', CTX);
    await expect(server.openProject('bad', CTX)).rejects.toThrow();
    expect(server.currentProjectId).toBe('a');
    const info = (await (await fetch(`${server.url}api/v1/workspace`)).json()) as { currentProject: { name: string } | null };
    expect(info.currentProject?.name).toBe('Project a');
  });

  it('reload: nạp file mới + sim reset về 0', async () => {
    const dir = makeWorkspace(['a']);
    const server = await startWorkspace(dir);
    await server.openProject('a', CTX);
    server.service.run();
    await sleep(120);
    expect(server.service.simTimeMs).toBeGreaterThan(0);
    const yamlPath = join(dir, 'a', 'vcs.project.yaml');
    writeFileSync(yamlPath, readFileSync(yamlPath, 'utf8').replace('Project a', 'Project a2'), 'utf8');
    const result = await server.reloadProject(CTX);
    expect(result.project.name).toBe('Project a2');
    expect(result.project.simTimeMs).toBe(0);
    expect(readAuditActions(join(dir, 'a'))).toContain('project.reloaded');
  });

  it('WS đóng 1001 khi chuyển dự án, welcome mới mang projectId mới', async () => {
    const dir = makeWorkspace(['a', 'b']);
    const server = await startWorkspace(dir);
    await server.openProject('a', CTX);
    const wsUrl = `${server.url.replace('http', 'ws')}ws`;
    const first = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      first.once('open', resolve);
      first.once('error', reject);
    });
    const welcome1 = new Promise<{ projectId?: string }>((resolve) => {
      first.on('message', (data) => {
        const msg = JSON.parse((data as Buffer).toString('utf8')) as { type: string; projectId?: string };
        if (msg.type === 'welcome') resolve(msg);
      });
    });
    first.send(JSON.stringify({ type: 'hello', protocol: 2 }));
    expect((await welcome1).projectId).toBe('a');
    const closed = new Promise<number>((resolve) => {
      first.once('close', (code) => { resolve(code); });
    });
    await server.openProject('b', CTX);
    expect(await closed).toBe(1001);
    const second = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      second.once('open', resolve);
      second.once('error', reject);
    });
    const welcome2 = new Promise<{ projectId?: string }>((resolve) => {
      second.on('message', (data) => {
        const msg = JSON.parse((data as Buffer).toString('utf8')) as { type: string; projectId?: string };
        if (msg.type === 'welcome') resolve(msg);
      });
    });
    second.send(JSON.stringify({ type: 'hello', protocol: 2 }));
    expect((await welcome2).projectId).toBe('b');
    second.close();
  });

  it('request trong lúc closing → 409 PJ-E011', async () => {
    const dir = makeWorkspace(['a']);
    const server = await createServer(dir, {
      config: { port: 0 },
      silent: true,
      closeTimeoutMs: 400,
    });
    servers.push(server);
    await server.start();
    await server.openProject('a', CTX);
    // Job treo giữ close trong trần chờ để quan sát trạng thái closing.
    server.jobs.submit({
      kind: 'hang',
      lane: 'cpu',
      handler: () => new Promise<undefined>(() => undefined),
    });
    await sleep(30);
    const closing = server.closeProject(CTX);
    await sleep(30);
    const res = await fetch(`${server.url}api/v1/tags`);
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('PJ-E011');
    await closing;
    expect(server.currentProjectId).toBeNull();
  });

  it('lệnh WS trong lúc closing → PJ-E011', async () => {
    const dir = makeWorkspace(['a']);
    const server = await startWorkspace(dir);
    await server.openProject('a', CTX);
    const wsUrl = `${server.url.replace('http', 'ws')}ws`;
    const socket = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    const messages: Array<Record<string, unknown>> = [];
    socket.on('message', (data) => {
      messages.push(JSON.parse((data as Buffer).toString('utf8')) as Record<string, unknown>);
    });
    socket.send(JSON.stringify({ type: 'hello', protocol: 2 }));
    await sleep(100);
    server.hub.setClosing();
    socket.send(JSON.stringify({ cmd: 'sim.command', id: 7, args: { command: 'run' } }));
    await sleep(150);
    const err = messages.find((m) => m['id'] === 7) as
      | { ok: boolean; error: { code: string } }
      | undefined;
    expect(err?.ok).toBe(false);
    expect(err?.error.code).toBe('PJ-E011');
    socket.close();
  });

  it('serve workspace mở lastOpenedProjectId; close xóa lastOpened', async () => {
    const dir = makeWorkspace(['a', 'b']);
    const first = await startWorkspace(dir);
    await first.openProject('b', CTX);
    await first.stop();
    servers.splice(servers.indexOf(first), 1);
    const second = await startWorkspace(dir);
    expect(second.currentProjectId).toBe('b');
    await second.closeProject(CTX);
    await second.stop();
    servers.splice(servers.indexOf(second), 1);
    const third = await startWorkspace(dir);
    expect(third.currentProjectId).toBeNull();
  });
});
