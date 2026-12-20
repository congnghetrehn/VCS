// Test WsClient — backoff, nối lại gửi lại hello + subscribe, message sai
// schema từ server bị bỏ (plan STATE §13, OQ-059, OQ-068).
import { describe, expect, it } from 'vitest';
import {
  backoffMs,
  WsClient,
  WS_OPEN,
  type WsSocketLike,
  type WsTimer,
} from './ws-client.js';

class FakeWebSocket implements WsSocketLike {
  readonly readyState: number = WS_OPEN;
  sent: string[] = [];
  closed = false;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.closed = true;
  }

  /** Giả lập server mở kết nối. */
  open(): void {
    this.onopen?.({});
  }

  /** Giả lập server gửi text. */
  receive(text: string): void {
    this.onmessage?.({ data: text });
  }

  /** Giả lập server đóng kết nối. */
  closeFromServer(): void {
    this.onclose?.({});
  }
}

class FakeTimer implements WsTimer {
  /** [id, fn, ms] đang chờ. */
  pending: Array<{ id: number; fn: () => void; ms: number }> = [];
  #nextId = 1;

  setTimeout(fn: () => void, ms: number): unknown {
    const id = this.#nextId;
    this.#nextId += 1;
    this.pending.push({ id, fn, ms });
    return id;
  }

  clearTimeout(id: unknown): void {
    this.pending = this.pending.filter((p) => p.id !== id);
  }

  /** Chạy timer đang chờ đầu tiên (FIFO). */
  fireNext(): void {
    const next = this.pending.shift();
    next?.fn();
  }
}

describe('backoffMs', () => {
  it('0.5, 1, 2, 4, 5, 5… s (chặn trên 5 s)', () => {
    expect([0, 1, 2, 3, 4, 5, 10].map((a) => backoffMs(a))).toEqual([
      500, 1000, 2000, 4000, 5000, 5000, 5000,
    ]);
  });
});

describe('WsClient', () => {
  it('nối lại gửi lại hello + subscribe, backoff tăng dần', () => {
    const sockets: FakeWebSocket[] = [];
    const timer = new FakeTimer();
    const statuses: string[] = [];
    const client = new WsClient('ws://x/ws', () => {
      const s = new FakeWebSocket();
      sockets.push(s);
      return s;
    }, {
      onMessage: () => {},
      onConnectionChange: (s) => {
        statuses.push(s);
      },
      timer,
    });
    client.connect();
    expect(sockets).toHaveLength(1);
    sockets[0]?.open();
    expect(JSON.parse(sockets[0]?.sent[0] ?? '')).toEqual({ type: 'hello', protocol: 2 });
    sockets[0]?.receive(
      JSON.stringify({
        type: 'welcome',
        protocol: 2,
        role: 'engineer',
        actor: 'localhost',
        project: { name: 'Demo', language: 'vi', stepMs: 10 },
        sim: { state: 'IDLE', simTimeMs: 0, stepCount: 0, timeScale: 1, lagging: false, achievedScale: 0 },
      }),
    );
    expect(JSON.parse(sockets[0]?.sent[1] ?? '')).toEqual({ type: 'subscribe', topic: 'sim' });
    expect(JSON.parse(sockets[0]?.sent.at(-1) ?? '')).toMatchObject({
      cmd: 'tags.subscribe',
      args: { names: '*' },
    });
    // Mất kết nối → hẹn nối lại sau 500 ms.
    sockets[0]?.closeFromServer();
    expect(timer.pending).toHaveLength(1);
    expect(timer.pending[0]?.ms).toBe(500);
    timer.fireNext();
    expect(sockets).toHaveLength(2);
    sockets[1]?.open();
    expect(JSON.parse(sockets[1]?.sent[0] ?? '')).toEqual({ type: 'hello', protocol: 2 });
    // Mất lần 2 → backoff lại 500 ms vì attempt đã reset về 0 khi mở lại.
    sockets[1]?.closeFromServer();
    expect(timer.pending[0]?.ms).toBe(500);
    client.stop();
    expect(statuses.at(-1)).toBe('disconnected');
  });

  it('message sai schema từ server bị bỏ, message đúng được chuyển', () => {
    const sockets: FakeWebSocket[] = [];
    const received: unknown[] = [];
    const invalid: string[] = [];
    const client = new WsClient('ws://x/ws', () => {
      const s = new FakeWebSocket();
      sockets.push(s);
      return s;
    }, {
      onMessage: (m) => {
        received.push(m);
      },
      onConnectionChange: () => {},
      onInvalidMessage: (r) => {
        invalid.push(r);
      },
    });
    client.connect();
    const socket = sockets[0];
    socket?.open();
    socket?.receive('khong-phai-json');
    socket?.receive(JSON.stringify({ type: 'la-gi-do', x: 1 }));
    socket?.receive(
      JSON.stringify({
        topic: 'sim',
        type: 'sim.state',
        seq: 1,
        data: {
          state: 'IDLE',
          simTimeMs: 0,
          stepCount: 0,
          timeScale: 1,
          lagging: false,
          achievedScale: 1,
        },
      }),
    );
    expect(received).toHaveLength(1);
    expect(invalid).toHaveLength(2);
    client.stop();
  });

  it('writeTag với opts momentary/pulseMs gửi đúng JSON (P4.8, §11.6)', () => {
    const sockets: FakeWebSocket[] = [];
    const client = new WsClient('ws://x/ws', () => {
      const s = new FakeWebSocket();
      sockets.push(s);
      return s;
    }, {
      onMessage: () => {},
      onConnectionChange: () => {},
    });
    client.connect();
    sockets[0]?.open();
    expect(client.writeTag('START_PB', true, { momentary: true })).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(
      JSON.stringify({ cmd: 'tag.write', id: 1, args: { name: 'START_PB', value: true, momentary: true } }),
    );
    expect(client.writeTag('JOG', true, { pulseMs: 250 })).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(
      JSON.stringify({ cmd: 'tag.write', id: 2, args: { name: 'JOG', value: true, pulseMs: 250 } }),
    );
    // Không opts → args không có momentary/pulseMs.
    expect(client.writeTag('BTN_START', true)).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(
      JSON.stringify({ cmd: 'tag.write', id: 3, args: { name: 'BTN_START', value: true } }),
    );
    client.stop();
  });

  it('send khi chưa mở → false, không xếp hàng (OQ-059)', () => {
    const sockets: FakeWebSocket[] = [];
    const client = new WsClient('ws://x/ws', () => {
      const s = new FakeWebSocket();
      sockets.push(s);
      return s;
    }, {
      onMessage: () => {},
      onConnectionChange: () => {},
    });
    // Chưa connect(): không có socket → send bỏ.
    expect(client.writeTag('BTN_START', true)).toBe(false);
    client.connect();
    sockets[0]?.open();
    expect(client.writeTag('BTN_START', true)).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(
      JSON.stringify({ cmd: 'tag.write', id: 1, args: { name: 'BTN_START', value: true } }),
    );
    client.stop();
  });

  it('plc.* gửi đúng JSON (P1.7, OQ-206/216)', () => {
    const sockets: FakeWebSocket[] = [];
    const client = new WsClient('ws://x/ws', () => {
      const s = new FakeWebSocket();
      sockets.push(s);
      return s;
    }, {
      onMessage: () => {},
      onConnectionChange: () => {},
    });
    client.connect();
    sockets[0]?.open();
    expect(client.plcWatch(['RUN_CMD', '%Q0.0'])).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(
      JSON.stringify({ cmd: 'plc.watch', id: 1, args: { refs: ['RUN_CMD', '%Q0.0'] } }),
    );
    expect(client.plcWrite('RUN_CMD', true)).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(
      JSON.stringify({ cmd: 'plc.write', id: 2, args: { ref: 'RUN_CMD', value: true } }),
    );
    expect(client.plcForce('RUN_CMD', true)).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(
      JSON.stringify({ cmd: 'plc.force', id: 3, args: { ref: 'RUN_CMD', value: true } }),
    );
    expect(client.plcUnforce('RUN_CMD')).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(JSON.stringify({ cmd: 'plc.unforce', id: 4, args: { ref: 'RUN_CMD' } }));
    expect(client.plcUnwatch()).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(JSON.stringify({ cmd: 'plc.unwatch', id: 5, args: {} }));
    client.stop();
  });

  it('plc.watch refs rỗng → false (schema min 1)', () => {
    const sockets: FakeWebSocket[] = [];
    const client = new WsClient('ws://x/ws', () => {
      const s = new FakeWebSocket();
      sockets.push(s);
      return s;
    }, {
      onMessage: () => {},
      onConnectionChange: () => {},
    });
    client.connect();
    sockets[0]?.open();
    expect(client.plcWatch([])).toBe(false);
    client.stop();
  });

  it('plant.fault.* gửi đúng JSON; inject sai schema → false (P2.4, OQ-318)', () => {
    const sockets: FakeWebSocket[] = [];
    const client = new WsClient('ws://x/ws', () => {
      const s = new FakeWebSocket();
      sockets.push(s);
      return s;
    }, {
      onMessage: () => {},
      onConnectionChange: () => {},
    });
    client.connect();
    sockets[0]?.open();
    expect(
      client.plantFaultInject({
        target: { equipment: 'M01', fault: 'overload' },
        when: { at: 'now' },
      }),
    ).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(
      JSON.stringify({
        cmd: 'plant.fault.inject',
        id: 1,
        args: { request: { target: { equipment: 'M01', fault: 'overload' }, when: { at: 'now' } } },
      }),
    );
    expect(client.plantFaultClear('F-0001')).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(
      JSON.stringify({ cmd: 'plant.fault.clear', id: 2, args: { id: 'F-0001' } }),
    );
    expect(client.plantFaultPreset('M01', 'noRunFeedback')).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(
      JSON.stringify({ cmd: 'plant.fault.preset', id: 3, args: { equipment: 'M01', preset: 'noRunFeedback' } }),
    );
    expect(client.plantFaultPreset('M01', 'noRunFeedback', { at: 'time', timeMs: 1000 })).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(
      JSON.stringify({
        cmd: 'plant.fault.preset',
        id: 4,
        args: { equipment: 'M01', preset: 'noRunFeedback', when: { at: 'time', timeMs: 1000 } },
      }),
    );
    // P2.8 (OQ-388): manual/source gửi đúng cmd + args; value string bị
    // guard phía client chặn → false, không gửi.
    expect(client.plantManualSet('CR01_FT01', 42)).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(
      JSON.stringify({ cmd: 'plant.manual.set', id: 5, args: { equipment: 'CR01_FT01', value: 42 } }),
    );
    expect(client.plantManualSet('CR01_SS01', true)).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(
      JSON.stringify({ cmd: 'plant.manual.set', id: 6, args: { equipment: 'CR01_SS01', value: true } }),
    );
    expect(
      client.plantManualSet(
        'CR01_FT01',
        'x' as unknown as Parameters<typeof client.plantManualSet>[1],
      ),
    ).toBe(false);
    expect(client.plantSourceSet('CR01_FT01', { kind: 'const', value: 10 })).toBe(true);
    expect(sockets[0]?.sent.at(-1)).toBe(
      JSON.stringify({
        cmd: 'plant.source.set',
        id: 7,
        args: { equipment: 'CR01_FT01', source: { kind: 'const', value: 10 } },
      }),
    );
    // FaultRequest thiếu target → safeParse fail → false, không gửi.
    expect(
      client.plantFaultInject({ when: { at: 'now' } } as unknown as Parameters<
        typeof client.plantFaultInject
      >[0]),
    ).toBe(false);
    expect(client.plantFaultClear('')).toBe(false);
    client.stop();
  });
});
