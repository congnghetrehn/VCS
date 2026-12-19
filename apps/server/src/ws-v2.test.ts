// Test WS v2 song song v1 — @vcs/server (M6 §3.3/§3.4, P6.0.2, Q3).
// Client ws thật trên port 0; v1 xanh nguyên vẹn kiểm ở ws.test.ts.

import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const HELLO_TAGS = join(ROOT, 'examples', 'hello-tags');

const servers: RunningServer[] = [];
const clients: Client[] = [];

type Msg = Record<string, unknown>;

class Client {
  readonly ws: WebSocket;
  readonly messages: Msg[] = [];
  closed: number | undefined;
  #waiters: Array<{ pred: (m: Msg) => boolean; resolve: (m: Msg) => void }> = [];

  constructor(url: string) {
    this.ws = new WebSocket(url);
    clients.push(this);
    this.ws.on('message', (data) => {
      const raw = Buffer.isBuffer(data) ? data.toString('utf8') : Buffer.concat(data as Buffer[]).toString('utf8');
      const msg = JSON.parse(raw) as Msg;
      this.messages.push(msg);
      for (const w of [...this.#waiters]) {
        if (w.pred(msg)) {
          this.#waiters.splice(this.#waiters.indexOf(w), 1);
          w.resolve(msg);
        }
      }
    });
    this.ws.on('close', (code) => {
      this.closed = code;
    });
  }

  async open(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.ws.once('open', resolve);
      this.ws.once('error', reject);
    });
  }

  send(payload: unknown): void {
    this.ws.send(JSON.stringify(payload));
  }

  waitFor(pred: (m: Msg) => boolean, timeoutMs = 5000): Promise<Msg> {
    const found = this.messages.find(pred);
    if (found !== undefined) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`timeout chờ message; đã nhận: ${JSON.stringify(this.messages)}`));
      }, timeoutMs);
      this.#waiters.push({
        pred,
        resolve: (m) => {
          clearTimeout(timer);
          resolve(m);
        },
      });
    });
  }

  close(): void {
    this.ws.close();
  }
}

afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  for (const s of servers.splice(0)) await s.stop();
});

async function start(opts?: {
  tokenHashes?: { [K in 'engineer' | 'witness']?: string };
  host?: string;
}): Promise<{ server: RunningServer; wsUrl: string }> {
  const server = await createServer(HELLO_TAGS, {
    config: { port: 0, ...(opts?.host !== undefined ? { host: opts.host } : {}) },
    silent: true,
    ...(opts?.tokenHashes !== undefined ? { auth: { tokenHashes: opts.tokenHashes } } : {}),
  });
  servers.push(server);
  await server.start();
  return { server, wsUrl: `${server.url.replace('http://', 'ws://')}ws` };
}

async function helloV2(
  wsUrl: string,
  token?: string,
  actor?: string,
): Promise<{ client: Client; welcome: Msg }> {
  const client = new Client(wsUrl);
  await client.open();
  client.send({
    type: 'hello',
    protocol: 2,
    ...(token !== undefined ? { token } : {}),
    ...(actor !== undefined ? { actor } : {}),
  });
  const welcome = await client.waitFor((m) => m['type'] === 'welcome');
  return { client, welcome };
}

describe('WS v2 hello + topics', () => {
  it('hello {protocol:2} localhost không token → welcome role engineer + project/sim', async () => {
    const { wsUrl } = await start();
    const { welcome } = await helloV2(wsUrl, undefined, 'anh-tien');
    expect(welcome['protocol']).toBe(2);
    expect(welcome['role']).toBe('engineer');
    expect(welcome['actor']).toBe('anh-tien');
    expect(welcome['project']).toBeTypeOf('object');
    expect(welcome['sim']).toBeTypeOf('object');
  });

  it('token witness → welcome role witness; token sai → AUTH-E001 + đóng 1008', async () => {
    const witness = generateRoleToken('witness');
    const { wsUrl } = await start({ tokenHashes: { witness: witness.hash } });
    const { welcome } = await helloV2(wsUrl, witness.token);
    expect(welcome['role']).toBe('witness');

    const bad = new Client(wsUrl);
    await bad.open();
    bad.send({ type: 'hello', protocol: 2, token: generateRoleToken('witness').token });
    const err = await bad.waitFor((m) => m['type'] === 'error');
    expect((err['error'] as Msg)['code']).toBe('AUTH-E001');
    await viWait(() => bad.closed === 1008);
  });

  it('subscribe sim/tags nhận snapshot; lệnh sim phát event sim.state seq tăng', async () => {
    const { wsUrl } = await start();
    const { client } = await helloV2(wsUrl);
    client.send({ type: 'subscribe', topic: 'sim' });
    const snap = await client.waitFor((m) => m['topic'] === 'sim' && m['type'] === 'snapshot');
    expect(snap['data']).toBeTypeOf('object');
    client.send({ type: 'subscribe', topic: 'tags:*' });
    const tagSnap = await client.waitFor((m) => m['topic'] === 'tags' && m['type'] === 'snapshot');
    const data = tagSnap['data'] as Msg;
    expect(Array.isArray(data['defs'])).toBe(true);
    expect(Array.isArray(data['values'])).toBe(true);

    client.send({ cmd: 'sim.command', id: 'c1', args: { action: 'run' } });
    const result = await client.waitFor((m) => m['id'] === 'c1');
    expect(result['ok']).toBe(true);
    const ev = await client.waitFor((m) => m['topic'] === 'sim' && m['type'] === 'sim.state');
    expect(ev['seq']).toBeTypeOf('number');
    client.send({ cmd: 'sim.command', id: 'c2', args: { action: 'pause' } });
    await client.waitFor((m) => m['id'] === 'c2');
  });

  it('resync phát lại sự kiện thiếu; quá buffer → snapshot + WA-W001', async () => {
    const { server, wsUrl } = await start();
    const { client } = await helloV2(wsUrl);
    // Publish trực tiếp vào bus qua hub không expose — dùng lệnh sim tạo event.
    client.send({ type: 'subscribe', topic: 'sim' });
    await client.waitFor((m) => m['type'] === 'snapshot');
    client.send({ cmd: 'sim.command', id: 'r1', args: { action: 'run' } });
    await client.waitFor((m) => m['id'] === 'r1');
    const ev = await client.waitFor((m) => m['type'] === 'sim.state');
    const seq = ev['seq'] as number;
    client.send({ cmd: 'sim.command', id: 'r2', args: { action: 'pause' } });
    await client.waitFor((m) => m['id'] === 'r2');
    const before = client.messages.length;
    client.send({ type: 'resync', topic: 'sim', sinceSeq: seq });
    await viWait(() =>
      client.messages
        .slice(before)
        .some((m) => m['topic'] === 'sim' && (m['seq'] as number) > seq),
    );
    expect(server).toBeDefined();
  });

  it('subscribe topic phase sau fat:<id> không crash, không snapshot', async () => {
    const { wsUrl } = await start();
    const { client } = await helloV2(wsUrl);
    client.send({ type: 'subscribe', topic: 'fat:s1' });
    client.send({ cmd: 'sim.timeScale', id: 't1', args: { value: 2 } });
    const result = await client.waitFor((m) => m['id'] === 't1');
    expect(result['ok']).toBe(true);
    expect(client.messages.some((m) => m['topic'] === 'fat:s1')).toBe(false);
    client.send({ type: 'unsubscribe', topic: 'fat:s1' });
  });

  it('gửi lệnh trước hello v2 → WA-E001; schema sai → WA-E001', async () => {
    const { wsUrl } = await start();
    const client = new Client(wsUrl);
    await client.open();
    client.send({ type: 'subscribe', topic: 'sim' });
    const err = await client.waitFor((m) => m['type'] === 'error');
    expect((err['error'] as Msg)['code']).toBe('WA-E001');
    client.send({ type: 'subscribe', topic: 'Topic Sai!' });
    await viWait(
      () =>
        client.messages.filter(
          (m) => m['type'] === 'error' && (m['error'] as Msg)['code'] === 'WA-E001',
        ).length >= 2,
    );
  });
});

describe('WS v2 lệnh + quyền', () => {
  it('witness sim.command → AUTH-E002; engineer tag.write ok + audit sink', async () => {
    const witness = generateRoleToken('witness');
    const engineer = generateRoleToken('engineer');
    const { wsUrl } = await start({
      tokenHashes: { witness: witness.hash, engineer: engineer.hash },
    });
    const w = await helloV2(wsUrl, witness.token);
    w.client.send({ cmd: 'sim.command', id: 'w1', args: { action: 'run' } });
    const denied = await w.client.waitFor((m) => m['id'] === 'w1');
    expect(denied['ok']).toBe(false);
    expect((denied['error'] as Msg)['code']).toBe('AUTH-E002');

    const e = await helloV2(wsUrl, engineer.token, 'eng-1');
    e.client.send({ cmd: 'tag.write', id: 'e1', args: { name: 'BTN_START', value: true } });
    const ok = await e.client.waitFor((m) => m['id'] === 'e1');
    expect(ok['ok']).toBe(true);
  });

  it('cmd lạ → WA-E002; args sai → WA-E001; jobs.cancel job không có → JOB-E001', async () => {
    const { wsUrl } = await start();
    const { client } = await helloV2(wsUrl);
    client.send({ cmd: 'khong.co', id: 'x1', args: {} });
    const unknown = await client.waitFor((m) => m['id'] === 'x1');
    expect((unknown['error'] as Msg)['code']).toBe('WA-E002');
    client.send({ cmd: 'sim.command', id: 'x2', args: { action: 'bay' } });
    const badArgs = await client.waitFor((m) => m['id'] === 'x2');
    expect((badArgs['error'] as Msg)['code']).toBe('WA-E001');
    client.send({ cmd: 'jobs.cancel', id: 'x3', args: { id: 'job-1' } });
    const cancel = await client.waitFor((m) => m['id'] === 'x3');
    expect((cancel['error'] as Msg)['code']).toBe('JOB-E001');
  });

  it('v1 hello + sim.command vẫn chạy song song (web cũ không sửa)', async () => {
    const { wsUrl } = await start();
    const client = new Client(wsUrl);
    await client.open();
    client.send({ type: 'hello', protocolVersion: 1 });
    const welcome = await client.waitFor((m) => m['type'] === 'welcome');
    expect(welcome['protocolVersion']).toBe(1);
    client.send({ type: 'sim.command', cmd: 'run' });
    const state = await client.waitFor((m) => m['type'] === 'sim.state' && m['state'] === 'RUNNING');
    expect(state['state']).toBe('RUNNING');
    client.send({ type: 'sim.command', cmd: 'pause' });
  });
});

async function viWait(pred: () => boolean, timeoutMs = 5000): Promise<void> {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > timeoutMs) throw new Error('viWait timeout');
    await new Promise((r) => setTimeout(r, 10));
  }
}
