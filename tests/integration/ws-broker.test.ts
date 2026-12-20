// Test tích hợp WS qua TagBroker (M4 §13.2, P4.1).
// Server thật trên port: 0 (OS cấp), client `ws` thật, project hello-tags.
// Timeout rộng (10 s) theo §13.2 — không phụ thuộc thời gian chính xác.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { afterEach, describe, expect, it } from 'vitest';
import {
  serverMessageV2Schema,
  topicPayloadSchema,
  type SimState,
  type TopicPayload,
} from '@vcs/schemas';

// P6.1.1: chỉ WS v2 trên dây; helper dịch lệnh/payload nội bộ của test
// sang/từ phong bì v2 (hello protocol 2, subscribe, {cmd,id,args}, topic).
type ViewMessage =
  | {
      type: 'welcome';
      protocol: 2;
      project: { name: string; language: 'vi' | 'en'; stepMs: number };
      sim: SimState;
    }
  | TopicPayload;

let nextCmdId = 1;
function encodeViewCommand(obj: unknown): unknown[] {
  const rec = obj as Record<string, unknown>;
  if (rec['type'] === 'hello') {
    return [
      { type: 'hello', protocol: 2 },
      { type: 'subscribe', topic: 'sim' },
      { type: 'subscribe', topic: 'problems' },
      { type: 'subscribe', topic: 'comms' },
      { type: 'subscribe', topic: 'jobs' },
    ];
  }
  const { type, ...rest } = rec;
  const id = nextCmdId;
  nextCmdId += 1;
  return [{ cmd: type, id, args: rest }];
}

function decodeViewMessage(raw: string): ViewMessage | undefined {
  const msg = serverMessageV2Schema.parse(JSON.parse(raw) as unknown);
  if (!('topic' in msg) && 'type' in msg && msg.type === 'welcome') {
    return { type: 'welcome', protocol: 2, project: msg.project, sim: msg.sim };
  }
  if (!('topic' in msg) && 'type' in msg) {
    return { type: 'error', code: msg.error.code, message: msg.error.message };
  }
  if ('ok' in msg) {
    return msg.ok ? undefined : { type: 'error', code: msg.error.code, message: msg.error.message };
  }
  const rec = msg.data as Record<string, unknown>;
  if (msg.topic === 'sim') return topicPayloadSchema.parse({ type: 'sim.state', ...rec });
  if (msg.topic === 'problems') {
    return topicPayloadSchema.parse({ type: 'diagnostics', items: rec['items'] });
  }
  if (msg.topic === 'tags' && (msg.type === 'tags.snapshot' || msg.type === 'tags.delta')) {
    return topicPayloadSchema.parse({ type: msg.type, ...rec });
  }
  return undefined;
}
import { createServer, type RunningServer } from '@vcs/server';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const HELLO_TAGS = join(ROOT, 'examples', 'hello-tags');

const servers: RunningServer[] = [];
const clients: MiniClient[] = [];

afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  for (const s of servers.splice(0)) await s.stop();
});

/** Client WS tối thiểu cho test tích hợp (không dùng TestClient của ws.test.ts — file test không import lẫn nhau). */
class MiniClient {
  readonly ws: WebSocket;
  readonly messages: ViewMessage[] = [];
  readonly #waiters: Array<{
    pred: (m: ViewMessage) => boolean;
    resolve: (m: ViewMessage) => void;
    reject: (e: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  constructor(url: string) {
    this.ws = new WebSocket(url);
    clients.push(this);
    this.ws.on('message', (data) => {
      const raw = typeof data === 'string' ? data : Buffer.from(data as Uint8Array).toString('utf8');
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
    this.ws.on('error', (err) => {
      for (const w of this.#waiters.splice(0)) {
        clearTimeout(w.timer);
        w.reject(err);
      }
    });
  }

  open(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws.once('open', resolve);
      this.ws.once('error', reject);
    });
  }

  send(obj: unknown): void {
    for (const wire of encodeViewCommand(obj)) this.ws.send(JSON.stringify(wire));
  }

  close(): void {
    this.ws.close();
  }

  /** Đợi message thỏa pred — chỉ tính message MỚI sau lúc gọi (không khớp message cũ). */
  waitForNew(
    pred: (m: ViewMessage) => boolean,
    timeoutMs = 10000,
    label = 'message',
  ): Promise<ViewMessage> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#waiters.splice(this.#waiters.indexOf(w), 1);
        reject(new Error(`timeout đợi ${label} (mới) sau ${String(timeoutMs)} ms`));
      }, timeoutMs);
      const w = { pred, resolve, reject, timer };
      this.#waiters.push(w);
    });
  }

  /** Đợi message thỏa pred — kiểm tra cả message đã nhận trước đó. */
  waitFor(
    pred: (m: ViewMessage) => boolean,
    timeoutMs = 10000,
    label = 'message',
  ): Promise<ViewMessage> {
    const found = this.messages.find(pred);
    if (found) return Promise.resolve(found);
    return this.waitForNew(pred, timeoutMs, label);
  }
}

async function startServer(): Promise<{ wsUrl: string }> {
  const server = await createServer(HELLO_TAGS, { config: { port: 0 }, silent: true });
  servers.push(server);
  await server.start();
  return { wsUrl: server.url.replace('http://', 'ws://') + 'ws' };
}

async function helloClient(wsUrl: string): Promise<MiniClient> {
  const c = new MiniClient(wsUrl);
  await c.open();
  c.send({ type: 'hello', protocolVersion: 2 });
  await c.waitFor((m) => m.type === 'welcome', 10000, 'welcome');
  return c;
}

describe('integration WS qua TagBroker (M4 §4, §13.2)', () => {
  it("hello → welcome; subscribe '*' → snapshot 12 defs gồm M/DB (writable theo broker)", async () => {
    const { wsUrl } = await startServer();
    const c = await helloClient(wsUrl);
    c.send({ type: 'tags.subscribe', names: '*' });
    const snap = await c.waitFor((m) => m.type === 'tags.snapshot', 10000, 'snapshot');
    expect(snap.type).toBe('tags.snapshot');
    if (snap.type !== 'tags.snapshot') return;
    expect(snap.defs.map((d) => d.name)).toEqual([
      'BTN_START',
      'SW_AUTO',
      'PT01',
      'LAMP_RUN',
      'LAMP_AUTO',
      'LAMP_HEARTBEAT',
      'SCAN_CNT',
      'M_FLAG',
      'M_CNT',
      'M_ALARM',
      'DB1_VAL',
      'DB1_FLAG',
    ]);
    expect(snap.values).toEqual([false, false, 0, false, false, false, 0, false, 0, false, 0, false]);
    // M/DB: owner 'controller', không ghi được (demo không introspectable).
    expect(snap.defs[7]).toMatchObject({ owner: 'controller', writable: false });
    expect(snap.defs[0]).toMatchObject({ owner: 'free', writable: true });
  });

  it('tag.write tag free → ok + delta; M/DB → TAG-E002; controller-owned → TAG-E002; sai kiểu → TAG-E001', async () => {
    const { wsUrl } = await startServer();
    const c = await helloClient(wsUrl);
    c.send({ type: 'tags.subscribe', names: '*' });
    await c.waitFor((m) => m.type === 'tags.snapshot', 10000, 'snapshot');

    c.send({ type: 'tag.write', name: 'PT01', value: 5 });
    const delta = await c.waitForNew(
      (m) => m.type === 'tags.delta' && m.changes.some(([i]) => i === 2),
      10000,
      'delta PT01',
    );
    expect(delta).toMatchObject({ type: 'tags.delta', changes: [[2, 5]] });

    c.send({ type: 'tag.write', name: 'M_FLAG', value: true });
    const eMDB = await c.waitForNew(
      (m) => m.type === 'error' && m.code === 'TAG-E002',
      10000,
      'error TAG-E002 M_FLAG',
    );
    expect(eMDB).toMatchObject({ type: 'error', code: 'TAG-E002' });

    c.send({ type: 'tag.write', name: 'LAMP_RUN', value: false });
    const eCtl = await c.waitForNew(
      (m) => m.type === 'error' && m.code === 'TAG-E002',
      10000,
      'error TAG-E002 LAMP_RUN',
    );
    expect(eCtl).toMatchObject({ type: 'error', code: 'TAG-E002' });

    c.send({ type: 'tag.write', name: 'BTN_START', value: 'x' });
    const eType = await c.waitForNew(
      (m) => m.type === 'error' && m.code === 'TAG-E001',
      10000,
      'error TAG-E001 BTN_START',
    );
    expect(eType).toMatchObject({ type: 'error', code: 'TAG-E001' });
  });
});
