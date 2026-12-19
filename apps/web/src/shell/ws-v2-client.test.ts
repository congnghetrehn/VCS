// Test WS v2 client shell (P6.0.4): hello/welcome/token sessionStorage,
// seq gap → resync, snapshot đặt mốc, AUTH lỗi không tự nối lại/hạ vai,
// lệnh {cmd,id,args}.
import { describe, expect, it, vi } from 'vitest';
import type { WsSocketLike } from '../ws-client.js';
import {
  WsV2Client,
  clearToken,
  loadToken,
  saveToken,
  type StorageLike,
} from './ws-v2-client.js';

class FakeSocket implements WsSocketLike {
  readyState = 1;
  sent: string[] = [];
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.onclose?.({});
  }
  open(): void {
    this.onopen?.({});
  }
  receive(msg: unknown): void {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  sentJson(): Array<Record<string, unknown>> {
    return this.sent.map((s) => JSON.parse(s) as Record<string, unknown>);
  }
}

const SIM = {
  state: 'IDLE',
  simTimeMs: 0,
  stepCount: 0,
  timeScale: 1,
  achievedScale: 1,
  lagging: false,
};

function makeClient(opts?: { token?: string; actor?: string }) {
  const sockets: FakeSocket[] = [];
  const events: unknown[] = [];
  const statuses: string[] = [];
  const welcomes: Array<{ role: string; sentToken: boolean }> = [];
  const authErrors: string[] = [];
  const timers: Array<{ fn: () => void; ms: number }> = [];
  const client = new WsV2Client(
    'ws://localhost/ws',
    () => {
      const s = new FakeSocket();
      sockets.push(s);
      return s;
    },
    {
      token: opts?.token,
      actor: opts?.actor,
      topics: ['sim', 'jobs'],
      onWelcome: (w, sentToken) => {
        welcomes.push({ role: w.role, sentToken });
      },
      onEvent: (e) => {
        events.push(e);
      },
      onStatus: (s) => {
        statuses.push(s);
      },
      onAuthError: (d) => {
        authErrors.push(d.code);
      },
      timer: {
        setTimeout: (fn, ms) => {
          timers.push({ fn, ms });
          return timers.length;
        },
        clearTimeout: () => undefined,
      },
    },
  );
  return { client, sockets, events, statuses, welcomes, authErrors, timers };
}

function welcome(socket: FakeSocket, role = 'engineer', actor = 'localhost'): void {
  socket.receive({
    type: 'welcome',
    protocol: 2,
    projectId: 'hello-tags',
    role,
    actor,
    project: { name: 'hello-tags', language: 'vi', stepMs: 10 },
    sim: SIM,
  });
}

describe('WsV2Client hello/welcome', () => {
  it('localhost không token: hello protocol 2, welcome engineer, subscribe topics', () => {
    const h = makeClient();
    h.client.connect();
    const socket = h.sockets[0] as FakeSocket;
    socket.open();
    expect(socket.sentJson()[0]).toEqual({ type: 'hello', protocol: 2 });
    welcome(socket);
    expect(h.welcomes).toEqual([{ role: 'engineer', sentToken: false }]);
    expect(socket.sentJson().slice(1)).toEqual([
      { type: 'subscribe', topic: 'sim' },
      { type: 'subscribe', topic: 'jobs' },
    ]);
    expect(h.statuses).toContain('connected');
  });

  it('có token + actor: gửi trong hello, sentToken=true', () => {
    const h = makeClient({ token: 'vcs_witness_abc', actor: 'Anh A' });
    h.client.connect();
    const socket = h.sockets[0] as FakeSocket;
    socket.open();
    expect(socket.sentJson()[0]).toEqual({
      type: 'hello',
      protocol: 2,
      token: 'vcs_witness_abc',
      actor: 'Anh A',
    });
    welcome(socket, 'witness', 'Anh A');
    expect(h.welcomes).toEqual([{ role: 'witness', sentToken: true }]);
  });

  it('token sai AUTH-E001: báo lỗi, đóng → không tự nối lại, không hạ vai', () => {
    const h = makeClient({ token: 'sai' });
    h.client.connect();
    const socket = h.sockets[0] as FakeSocket;
    socket.open();
    socket.receive({
      type: 'error',
      error: { code: 'AUTH-E001', severity: 'error', message: 'token không hợp lệ' },
    });
    expect(h.authErrors).toEqual(['AUTH-E001']);
    socket.close();
    expect(h.statuses).toContain('auth-error');
    expect(h.timers).toHaveLength(0);
    expect(h.sockets).toHaveLength(1);
  });
});

describe('WsV2Client seq/resync', () => {
  it('gap seq → gửi resync sinceSeq; trùng/cũ bị bỏ; snapshot đặt mốc', () => {
    const h = makeClient();
    h.client.connect();
    const socket = h.sockets[0] as FakeSocket;
    socket.open();
    welcome(socket);
    socket.receive({ topic: 'sim', type: 'snapshot', seq: 5, data: SIM });
    socket.receive({ topic: 'sim', type: 'sim.state', seq: 6, data: SIM });
    socket.receive({ topic: 'sim', type: 'sim.state', seq: 6, data: SIM });
    expect(h.events).toHaveLength(2);
    socket.receive({ topic: 'sim', type: 'sim.state', seq: 9, data: SIM });
    const resync = socket.sentJson().find((m) => m['type'] === 'resync');
    expect(resync).toEqual({ type: 'resync', topic: 'sim', sinceSeq: 6 });
    expect(h.client.lastSeq('sim')).toBe(9);
    // Snapshot sau đổi dự án: seq nhỏ hơn vẫn đặt mốc mới.
    socket.receive({ topic: 'sim', type: 'snapshot', seq: 1, data: SIM });
    expect(h.client.lastSeq('sim')).toBe(1);
  });

  it('mất kết nối thường → backoff nối lại + hello lại', () => {
    const h = makeClient();
    h.client.connect();
    const socket = h.sockets[0] as FakeSocket;
    socket.open();
    welcome(socket);
    socket.close();
    expect(h.timers).toHaveLength(1);
    expect(h.timers[0]?.ms).toBe(500);
    h.timers[0]?.fn();
    expect(h.sockets).toHaveLength(2);
    (h.sockets[1] as FakeSocket).open();
    expect((h.sockets[1] as FakeSocket).sentJson()[0]).toEqual({
      type: 'hello',
      protocol: 2,
    });
  });
});

describe('WsV2Client command', () => {
  it('lệnh ok → resolve result; lỗi → reject mang Diagnostic', async () => {
    const h = makeClient();
    h.client.connect();
    const socket = h.sockets[0] as FakeSocket;
    socket.open();
    welcome(socket);
    const okPromise = h.client.command('sim.command', { action: 'run' });
    const sent = socket.sentJson().at(-1);
    expect(sent).toMatchObject({ cmd: 'sim.command', args: { action: 'run' } });
    socket.receive({ id: sent?.['id'], ok: true, result: { ok: true } });
    await expect(okPromise).resolves.toEqual({ ok: true });

    const errPromise = h.client.command('sim.command', { action: 'step' });
    const sent2 = socket.sentJson().at(-1);
    socket.receive({
      id: sent2?.['id'],
      ok: false,
      error: { code: 'AUTH-E002', severity: 'error', message: 'không có quyền' },
    });
    await expect(errPromise).rejects.toThrow('AUTH-E002');
  });

  it('chưa welcome → command reject rõ, không gửi', async () => {
    const h = makeClient();
    await expect(h.client.command('sim.command', { action: 'run' })).rejects.toThrow(
      'chưa welcome',
    );
  });
});

describe('token storage sessionStorage', () => {
  it('lưu/đọc/xóa token + actor qua StorageLike tiêm vào', () => {
    const map = new Map<string, string>();
    const storage: StorageLike = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => {
        map.set(k, v);
      },
      removeItem: (k) => {
        map.delete(k);
      },
    };
    saveToken(storage, '  vcs_witness_x  ', ' Anh A ');
    expect(loadToken(storage)).toEqual({ token: 'vcs_witness_x', actor: 'Anh A' });
    clearToken(storage);
    expect(loadToken(storage)).toEqual({});
    expect(map.size).toBe(0);
  });

  it('storage ném lỗi (chế độ riêng tư) → loadToken trả rỗng, không crash', () => {
    const storage: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: vi.fn(),
      removeItem: vi.fn(),
    };
    expect(loadToken(storage)).toEqual({});
  });
});
