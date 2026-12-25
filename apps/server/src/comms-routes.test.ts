// Test REST/WS comms.* — @vcs/server (M4 §10.1, §10.2, P4.6).
// Server thật trên project tạm (bản sao hello-tags + comms.yaml:
// 1 Modbus server port 0 + 1 OPC UA server port 0, security None).
// REST qua fetch, WS qua client `ws` thật.
import { access, cp, mkdir, mkdtemp, readdir, readlink, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { afterEach, describe, expect, it } from 'vitest';
import { decodeViewMessage, encodeViewCommand, type ViewMessage } from './ws-test-client.js';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const HELLO_TAGS = join(ROOT, 'examples', 'hello-tags');

const COMMS_YAML = [
  'modbusServers:',
  '  - id: mb1',
  '    controller: PLC1',
  '    port: 0',
  'opcuaServers:',
  '  - id: ua1',
  '    controller: PLC1',
  '    port: 0',
  '',
].join('\n');

const servers: RunningServer[] = [];
const clients: WebSocket[] = [];
const tmpDirs: string[] = [];

afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  for (const s of servers.splice(0)) await s.stop();
  for (const d of tmpDirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function makeProjectDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'p46-srv-'));
  tmpDirs.push(dir);
  await cp(HELLO_TAGS, dir, { recursive: true });
  await mkdir(join(dir, 'comms'), { recursive: true });
  await writeFile(join(dir, 'comms', 'comms.yaml'), COMMS_YAML, 'utf8');
  return dir;
}

async function startServer(opts?: {
  dir?: string;
  adminToken?: string;
  noComms?: boolean;
}): Promise<RunningServer> {
  const dir = opts?.dir ?? (await makeProjectDir());
  const server = await createServer(dir, {
    config: { port: 0, ...(opts?.adminToken !== undefined ? { adminToken: opts.adminToken } : {}) },
    silent: true,
    ...(opts?.noComms === true ? { noComms: true } : {}),
  });
  servers.push(server);
  await server.start();
  return server;
}

async function getJson(server: RunningServer, path: string): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`${server.url}${path}`);
  const body: unknown = await res.json().catch(() => undefined);
  return { status: res.status, body };
}

async function postJson(
  server: RunningServer,
  path: string,
  body: unknown,
  opts?: { token?: string; origin?: string },
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts?.token !== undefined) headers['Authorization'] = `Bearer ${opts.token}`;
  if (opts?.origin !== undefined) headers['Origin'] = opts.origin;
  const res = await fetch(`${server.url}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const parsed: unknown = await res.json().catch(() => undefined);
  return { status: res.status, body: parsed };
}

/** Client WS tối giản: đợi message thỏa predicate (timeout 5 s). */
class WsTestClient {
  readonly ws: WebSocket;
  readonly messages: ViewMessage[] = [];
  #waiters: Array<{
    pred: (m: ViewMessage) => boolean;
    resolve: (m: ViewMessage) => void;
    reject: (e: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  constructor(url: string) {
    this.ws = new WebSocket(url);
    clients.push(this.ws);
    this.ws.on('message', (data) => {
      const raw = typeof data === 'string' ? data : Buffer.isBuffer(data) ? data.toString('utf8') : Buffer.from(data as ArrayBuffer).toString('utf8');
      const msg = decodeViewMessage(raw);
      if (msg === undefined) return;
      this.messages.push(msg);
      for (const w of [...this.#waiters]) {
        if (w.pred(msg)) {
          clearTimeout(w.timer);
          this.#waiters.splice(this.#waiters.indexOf(w), 1);
          w.resolve(msg);
        }
      }
    });
  }

  waitFor(pred: (m: ViewMessage) => boolean, timeoutMs = 5000): Promise<ViewMessage> {
    const found = this.messages.find(pred);
    if (found !== undefined) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { reject(new Error('timeout đợi message WS')); }, timeoutMs);
      this.#waiters.push({ pred, resolve, reject, timer });
    });
  }

  sendHello(): void {
    for (const wire of encodeViewCommand({ type: 'hello', protocolVersion: 2 })) {
      this.ws.send(JSON.stringify(wire));
    }
  }
}

describe('REST comms.*', () => {
  it('GET /api/v1/comms/gateways: 2 gateway running, đủ endpoint + configSummary', async () => {
    const server = await startServer();
    const { status, body } = await getJson(server, 'api/v1/comms/gateways');
    expect(status).toBe(200);
    const b = body as { gateways: Array<{ id: string; state: string; endpoints: string[]; configSummary: { kind: string } }>; adapters: unknown[] };
    expect(b.gateways).toHaveLength(2);
    expect(b.gateways.map((g) => g.id).sort()).toEqual(['mb1', 'ua1']);
    expect(b.gateways.every((g) => g.state === 'running')).toBe(true);
    expect(b.gateways.find((g) => g.id === 'mb1')?.endpoints[0]).toMatch(/^tcp:\/\/127\.0\.0\.1:\d+$/);
    expect(b.gateways.find((g) => g.id === 'ua1')?.endpoints[0]).toMatch(/^opc\.tcp:\/\//);
    expect(b.gateways.find((g) => g.id === 'ua1')?.configSummary.kind).toBe('opcua-server');
    expect(b.adapters).toEqual([]);
  });

  it('POST start/stop từng gateway; id lạ → 404', async () => {
    const server = await startServer();
    const stopped = await postJson(server, 'api/v1/comms/gateways/mb1/stop', {});
    expect(stopped.status).toBe(200);
    expect((stopped.body as { ok: boolean }).ok).toBe(true);
    const list = (await getJson(server, 'api/v1/comms/gateways')).body as {
      gateways: Array<{ id: string; state: string }>;
    };
    expect(list.gateways.find((g) => g.id === 'mb1')?.state).toBe('stopped');
    expect(list.gateways.find((g) => g.id === 'ua1')?.state).toBe('running');
    const started = await postJson(server, 'api/v1/comms/gateways/mb1/start', {});
    expect((started.body as { ok: boolean }).ok).toBe(true);
    const missing = await postJson(server, 'api/v1/comms/gateways/khong-co/stop', {});
    expect(missing.status).toBe(404);
  });

  it('GET mapping + export CSV (Modbus + OPC UA); id lạ → 404', async () => {
    const server = await startServer();
    const m = await getJson(server, 'api/v1/comms/mapping/mb1');
    expect(m.status).toBe(200);
    const rows = (m.body as { rows: Array<{ tag: string }> }).rows;
    expect(rows.map((r) => r.tag)).toContain('BTN_START');
    expect(rows.map((r) => r.tag)).toContain('PT01');
    const missing = await getJson(server, 'api/v1/comms/mapping/khong-co');
    expect(missing.status).toBe(404);

    const csvRes = await fetch(`${server.url}api/v1/comms/export/mb1.csv`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-type')).toContain('text/csv');
    expect(csvRes.headers.get('content-disposition')).toContain('modbus-mb1.generated.csv');
    const csv = await csvRes.text();
    expect(csv.split('\n')[0]).toContain('table,address0');
    expect(csv).toContain('BTN_START');

    const uaCsvRes = await fetch(`${server.url}api/v1/comms/export/ua1.csv`);
    expect(uaCsvRes.status).toBe(200);
    expect(uaCsvRes.headers.get('content-disposition')).toContain('opcua-ua1.generated.csv');
    const uaCsv = await uaCsvRes.text();
    expect(uaCsv.split('\n')[0]).toContain('nodeId,browsePath,tag');
    expect(uaCsv).toContain('BTN_START');
    const missingCsv = await fetch(`${server.url}api/v1/comms/export/khong-co.csv`);
    expect(missingCsv.status).toBe(404);
  });

  it('POST mapping: sửa map Modbus rồi xem lại qua GET', async () => {
    const server = await startServer();
    const edited = await postJson(server, 'api/v1/comms/mapping/mb1', {
      tag: 'PT01',
      table: 'input',
      address: 5,
    });
    expect(edited.status).toBe(200);
    const rows = (edited.body as { rows: Array<{ kind: string; tag: string; address?: number }> }).rows;
    const pt = rows.find((r) => r.tag === 'PT01');
    expect(pt?.address).toBe(5);
    const after = (await getJson(server, 'api/v1/comms/mapping/mb1')).body as {
      rows: Array<{ kind: string; tag: string; address?: number }>;
    };
    expect(after.rows.find((r) => r.tag === 'PT01')?.address).toBe(5);
    const badTag = await postJson(server, 'api/v1/comms/mapping/mb1', {
      tag: 'KHONG_CO',
      table: 'coil',
      address: 0,
    });
    expect(badTag.status).toBe(400);
    const badBody = await postJson(server, 'api/v1/comms/mapping/mb1', { tag: 'PT01' });
    expect(badBody.status).toBe(400);
    const missing = await postJson(server, 'api/v1/comms/mapping/khong-co', {
      tag: 'PT01',
      table: 'input',
      address: 0,
    });
    expect(missing.status).toBe(404);
  });

  it('GET log + verbose + clear', async () => {
    const server = await startServer();
    const log = await getJson(server, 'api/v1/comms/log');
    expect(log.status).toBe(200);
    const b = log.body as { entries: Array<{ gateway: string; summary: string }>; dropped: number };
    expect(Array.isArray(b.entries)).toBe(true);
    expect(b.entries.some((e) => e.summary.includes('đang chạy'))).toBe(true);
    const on = await postJson(server, 'api/v1/comms/log/verbose', { gateway: 'mb1', on: true });
    expect(on.status).toBe(200);
    expect((on.body as { verbose: boolean }).verbose).toBe(true);
    const badGw = await postJson(server, 'api/v1/comms/log/verbose', { gateway: 'khong-co', on: true });
    expect(badGw.status).toBe(404);
    const filtered = await getJson(server, 'api/v1/comms/log?gateway=mb1');
    expect((filtered.body as { entries: Array<{ gateway: string }> }).entries.every((e) => e.gateway === 'mb1')).toBe(true);
    const cleared = await postJson(server, 'api/v1/comms/log/clear', {});
    expect(cleared.status).toBe(200);
    const after = (await getJson(server, 'api/v1/comms/log')).body as { entries: unknown[] };
    expect(after.entries).toHaveLength(0);
  });

  it('GET pki: OPC UA có applicationUri + 2 danh sách rỗng; Modbus → 404', async () => {
    const server = await startServer();
    const pki = await getJson(server, 'api/v1/comms/pki/ua1');
    expect(pki.status).toBe(200);
    const b = pki.body as { id: string; applicationUri: string; trusted: unknown[]; rejected: unknown[] };
    expect(b.id).toBe('ua1');
    expect(b.applicationUri).toContain('ua1');
    expect(b.trusted).toEqual([]);
    expect(b.rejected).toEqual([]);
    const notUa = await getJson(server, 'api/v1/comms/pki/mb1');
    expect(notUa.status).toBe(404);
    const trustMissing = await postJson(server, 'api/v1/comms/pki/ua1/trust', { file: 'khong-co.pem' });
    expect(trustMissing.status).toBe(400);
  });

  it('POST adapters reconnect: id lạ → 404', async () => {
    const server = await startServer();
    const r = await postJson(server, 'api/v1/comms/adapters/khong-co/reconnect', {});
    expect(r.status).toBe(404);
  });

  it('--no-comms: gateways rỗng, adapters vẫn liệt kê', async () => {
    const server = await startServer({ noComms: true });
    const { status, body } = await getJson(server, 'api/v1/comms/gateways');
    expect(status).toBe(200);
    expect((body as { gateways: unknown[] }).gateways).toEqual([]);
  });

  it('thiếu comms.yaml: server vẫn chạy, gateways rỗng', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'p46-srv-nocomms-'));
    tmpDirs.push(dir);
    await cp(HELLO_TAGS, dir, { recursive: true });
    const server = await createServer(dir, { config: { port: 0 }, silent: true });
    servers.push(server);
    await server.start();
    const { status, body } = await getJson(server, 'api/v1/comms/gateways');
    expect(status).toBe(200);
    expect((body as { gateways: unknown[] }).gateways).toEqual([]);
  });

  it('comms.yaml sai nội dung → createServer ném (exit 2)', async () => {
    const dir = await makeProjectDir();
    await writeFile(join(dir, 'comms', 'comms.yaml'), 'modbusServers:\n  - id: mb1\n    port: 99999\n', 'utf8');
    await expect(createServer(dir, { config: { port: 0 }, silent: true })).rejects.toThrow();
  });

  it('comms.yaml sai → createServer ném và đóng store (xóa được project, không EBUSY Windows)', async () => {
    const dir = await makeProjectDir();
    await writeFile(join(dir, 'comms', 'comms.yaml'), 'modbusServers:\n  - id: mb1\n    port: 99999\n', 'utf8');
    await expect(createServer(dir, { config: { port: 0 }, silent: true })).rejects.toThrow();
    // Store mở trước khi validate comms.yaml; đường ném phải đóng DB.
    // Linux unlink file đang mở vẫn thành công nên rm không chứng minh
    // được handle đã đóng — quét /proc/self/fd tìm fd còn trỏ vào
    // vcs.db (kèm -wal/-shm) của đúng project tạm này. Windows không
    // có /proc nhưng rm recursive tự nó là assert: DB còn mở → EBUSY
    // (lỗi CI windows-latest P6.0.2).
    if (process.platform === 'linux') {
      const dbPath = join(dir, '.vcs', 'vcs.db');
      const fds = await readdir('/proc/self/fd');
      const targets = await Promise.all(
        fds.map(async (fd) => {
          try {
            return await readlink(join('/proc/self/fd', fd));
          } catch {
            return '';
          }
        }),
      );
      expect(targets.filter((t) => t === dbPath || t.startsWith(`${dbPath}-`))).toEqual([]);
    }
    await rm(dir, { recursive: true, force: true });
    await expect(access(dir)).rejects.toThrow();
  });
});

describe('Auth POST comms.* (§10.1)', () => {
  it('không token → 401; sai token → 401; đúng token → 200; Origin lạ → 403', async () => {
    const server = await startServer({ adminToken: 'secret-admin' });
    const noToken = await postJson(server, 'api/v1/comms/gateways/mb1/stop', {});
    expect(noToken.status).toBe(401);
    const wrong = await postJson(server, 'api/v1/comms/gateways/mb1/stop', {}, { token: 'sai' });
    expect(wrong.status).toBe(401);
    const evil = await postJson(
      server,
      'api/v1/comms/gateways/mb1/stop',
      {},
      { token: 'secret-admin', origin: 'http://evil.example' },
    );
    expect(evil.status).toBe(403);
    const ok = await postJson(server, 'api/v1/comms/gateways/mb1/stop', {}, { token: 'secret-admin' });
    expect(ok.status).toBe(200);
    expect((ok.body as { ok: boolean }).ok).toBe(true);
  });

  it('không đặt VCS_ADMIN_TOKEN → POST không cần token', async () => {
    const server = await startServer();
    const r = await postJson(server, 'api/v1/comms/gateways/mb1/stop', {});
    expect(r.status).toBe(200);
  });
});

describe('WS comms.status / comms.log', () => {
  it('hello nhận comms.status (2 gateway running); stop gateway → status + log mới', async () => {
    const server = await startServer();
    const wsUrl = `${server.url.replace('http://', 'ws://')}ws`;
    const client = new WsTestClient(wsUrl);
    await new Promise<void>((resolve) => client.ws.on('open', () => { resolve(); }));
    client.sendHello();
    const first = await client.waitFor((m) => m.type === 'comms.status');
    expect(first.type).toBe('comms.status');
    if (first.type !== 'comms.status') return;
    expect(first.gateways).toHaveLength(2);
    expect(first.gateways.every((g) => g.stats.state === 'running')).toBe(true);

    const stopped = await postJson(server, 'api/v1/comms/gateways/mb1/stop', {});
    expect(stopped.status).toBe(200);
    const after = await client.waitFor(
      (m) => m.type === 'comms.status' && m.gateways.some((g) => g.id === 'mb1' && g.stats.state === 'stopped'),
    );
    expect(after.type).toBe('comms.status');
    const logMsg = await client.waitFor(
      (m) => m.type === 'comms.log' && m.entries.some((e) => e.gateway === 'mb1' && e.summary.includes('đã dừng')),
    );
    expect(logMsg.type).toBe('comms.log');
  });
});
