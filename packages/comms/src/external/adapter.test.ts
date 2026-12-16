// Test ExternalAdapterBase — @vcs/comms (M4 §9, P4.3: adapter ≥ 15, phần base).
// Transport giả (bộ nhớ) + timer wall thật ngắn (poll/write 10 ms) + waitFor.
// Tag (controller PLC2): IN1 Bool I/DI, IN2 Int I/AI, OUT1 Bool Q/DO,
// OUT2 Int Q/AO, IN3 Bool I (KHÔNG map → COM-W010).
import { describe, expect, it, afterEach } from 'vitest';
import type { Diagnostic, TagDef, TagValue } from '@vcs/schemas';
import { ManualClock, TagDB, TagDbIoBus, type ControllerConfig, type TagHandle } from '@vcs/kernel';
import { ExternalAdapterBase, type ExternalAdapterOptions } from './adapter.js';

/**
 * Đợi điều kiện đúng; mỗi vòng lái thêm một bước adapter (như orchestrator
 * gọi step() mỗi bước sim — cache Q chỉ chảy vào TagDB ở step()).
 */
async function waitFor(fn: () => boolean, adapter?: FakeTransport, timeoutMs = 5000): Promise<void> {
  const t0 = Date.now();
  let T = 0;
  while (!fn()) {
    if (adapter !== undefined) {
      T += 10;
      await adapter.step(T, 10);
    }
    if (Date.now() - t0 > timeoutMs) throw new Error('waitFor timeout');
    await new Promise((r) => setTimeout(r, 5));
  }
}

function tags(): TagDef[] {
  return [
    { name: 'IN1', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC2', signal: { kind: 'DI' } },
    { name: 'IN2', type: 'Int', area: 'I', address: '%IW64', controller: 'PLC2', signal: { kind: 'AI' }, initial: 7 },
    { name: 'IN3', type: 'Bool', area: 'I', address: '%I0.1', controller: 'PLC2', signal: { kind: 'DI' } },
    { name: 'OUT1', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC2', signal: { kind: 'DO' } },
    { name: 'OUT2', type: 'Int', area: 'Q', address: '%QW64', controller: 'PLC2', signal: { kind: 'AO' } },
  ];
}

/** Transport giả: PLC là 2 map bộ nhớ; có thể làm lỗi connect/poll/flush. */
class FakeTransport extends ExternalAdapterBase {
  plcQ = new Map<string, TagValue>();
  plcI = new Map<string, TagValue>();
  connectCalls = 0;
  flushCalls = 0;
  failConnectOnce = false;
  failConnectAlways = false;
  failPollOnce = false;
  failFlushOnce = false;
  transportConnected = false;

  connectTransport(): Promise<void> {
    this.connectCalls += 1;
    if (this.failConnectAlways || this.failConnectOnce) {
      this.failConnectOnce = false;
      throw new Error('connect fail (test)');
    }
    this.transportConnected = true;
    return Promise.resolve();
  }

  disconnectTransport(): Promise<void> {
    this.transportConnected = false;
    return Promise.resolve();
  }

  pollOnce(): Promise<void> {
    if (this.failPollOnce) {
      this.failPollOnce = false;
      throw new Error('poll fail (test)');
    }
    for (const [name, v] of this.plcQ) this.updateQ(name, v);
    return Promise.resolve();
  }

  flushOnce(): Promise<void> {
    this.flushCalls += 1;
    if (this.failFlushOnce) {
      this.failFlushOnce = false;
      throw new Error('flush fail (test)');
    }
    const dirty = this.takeDirtyInputs();
    for (const d of dirty) this.plcI.set(d.name, d.value);
    this.confirmSent(dirty);
    return Promise.resolve();
  }
}

class FakeTimers {
  readonly timers = new Map<unknown, () => void>();
  #next = 1;
  readonly setIntervalFn = (cb: () => void): unknown => {
    const id = this.#next;
    this.#next += 1;
    this.timers.set(id, cb);
    return id;
  };
  readonly clearIntervalFn = (id: unknown): void => {
    this.timers.delete(id);
  };
}

interface Harness {
  db: TagDB;
  adapter: FakeTransport;
  diags: Diagnostic[];
  timers?: FakeTimers | undefined;
}

async function makeHarness(opts: ExternalAdapterOptions = {}, timers?: FakeTimers): Promise<Harness> {
  const db = new TagDB(tags(), new ManualClock());
  const io = new TagDbIoBus(db);
  const diags: Diagnostic[] = [];
  const adapter = new FakeTransport('PLC2', {
    pollMs: 10,
    writeMs: 10,
    mappedInputs: new Set(['IN1', 'IN2']),
    mappedOutputs: new Set(['OUT1', 'OUT2']),
    onDiagnostic: (d) => {
      diags.push(d);
    },
    ...(timers !== undefined
      ? { setIntervalFn: timers.setIntervalFn, clearIntervalFn: timers.clearIntervalFn }
      : {}),
    ...opts,
  });
  const cfg: ControllerConfig = {
    id: 'PLC2',
    def: { id: 'PLC2', mode: 'external', adapter: 'modbus', endpoint: 'tcp://127.0.0.1:1502', config: {} },
    stepMs: 10,
    scanPeriodMs: 10,
    tags: tags(),
  };
  await adapter.init(cfg, io);
  return { db, adapter, diags, timers };
}

const adapters: FakeTransport[] = [];
afterEach(async () => {
  while (adapters.length > 0) {
    const a = adapters.pop() as FakeTransport;
    await a.stop();
  }
});

describe('ExternalAdapterBase — init/step', () => {
  it('init: tag chưa map (IN3) → COM-W010; Q quality bad ngay từ đầu', async () => {
    const h = await makeHarness();
    adapters.push(h.adapter);
    expect(h.diags.map((d) => d.code)).toEqual(['COM-W010']);
    expect(h.diags[0]?.message).toContain('IN3');
    expect(h.db.read('OUT1').quality).toBe('bad');
    expect(h.db.read('OUT2').quality).toBe('bad');
    expect(h.adapter.state).toBe('STOP');
  });

  it('diagnostic phát trước khi nối sink (COM-W010 ở init) được flush khi nối sink', async () => {
    const db = new TagDB(tags(), new ManualClock());
    const io = new TagDbIoBus(db);
    const adapter = new FakeTransport('PLC2', {
      pollMs: 10,
      writeMs: 10,
      mappedInputs: new Set(['IN1', 'IN2']),
      mappedOutputs: new Set(['OUT1', 'OUT2']),
    });
    adapters.push(adapter);
    const cfg: ControllerConfig = {
      id: 'PLC2',
      def: { id: 'PLC2', mode: 'external', adapter: 'modbus', endpoint: 'tcp://127.0.0.1:1502', config: {} },
      stepMs: 10,
      scanPeriodMs: 10,
      tags: tags(),
    };
    await adapter.init(cfg, io);
    const diags: Diagnostic[] = [];
    adapter.setDiagnosticSink((d) => {
      diags.push(d);
    });
    expect(diags.map((d) => d.code)).toEqual(['COM-W010']);
    expect(diags[0]?.message).toContain('IN3');
    // Nối lại sink khác: buffer đã flush hết, không phát lại.
    const diags2: Diagnostic[] = [];
    adapter.setDiagnosticSink((d) => {
      diags2.push(d);
    });
    expect(diags2).toHaveLength(0);
  });

  it('step() tự start vòng nền; poll cập nhật Q vào TagDB + quality good', async () => {
    const h = await makeHarness();
    adapters.push(h.adapter);
    h.adapter.plcQ.set('OUT1', true);
    h.adapter.plcQ.set('OUT2', 42);
    await h.adapter.step(0, 10);
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    await waitFor(() => h.db.read('OUT1').value === true, h.adapter);
    expect(h.db.read('OUT2').value).toBe(42);
    expect(h.db.read('OUT1').quality).toBe('good');
    expect(h.db.read('OUT2').quality).toBe('good');
    expect(h.adapter.getDiagnostics().state).toBe('RUN');
    expect(h.adapter.getDiagnostics().scanCount).toBeGreaterThanOrEqual(1);
  });

  it('step(): I đổi → flush ghi sang PLC; đã gửi thì không ghi lại', async () => {
    const h = await makeHarness();
    adapters.push(h.adapter);
    await h.adapter.step(0, 10);
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    h.db.set((h.db.handle('IN1') as TagHandle), true, 'test');
    h.db.set((h.db.handle('IN2') as TagHandle), 99, 'test');
    await h.adapter.step(10, 10);
    await waitFor(() => h.adapter.plcI.get('IN1') === true && h.adapter.plcI.get('IN2') === 99, h.adapter);
    const calls = h.adapter.flushCalls;
    await new Promise((r) => setTimeout(r, 50));
    expect(h.adapter.flushCalls).toBeGreaterThan(calls);
    expect(h.adapter.plcI.get('IN1')).toBe(true);
  });

  it('step(): tag I chưa map (IN3) đổi cũng không ghi sang PLC', async () => {
    const h = await makeHarness();
    adapters.push(h.adapter);
    await h.adapter.step(0, 10);
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    h.db.set((h.db.handle('IN3') as TagHandle), true, 'test');
    await h.adapter.step(10, 10);
    await new Promise((r) => setTimeout(r, 50));
    expect(h.adapter.plcI.has('IN3')).toBe(false);
  });

  it('step(dt=0) không làm gì; step trước init không ném', async () => {
    const fresh = new FakeTransport('PLC2', { mappedInputs: new Set(), mappedOutputs: new Set() });
    adapters.push(fresh);
    expect(() => {
      void fresh.step(0, 10);
    }).not.toThrow();
    const h = await makeHarness();
    adapters.push(h.adapter);
    await h.adapter.step(0, 0);
    expect(h.adapter.state).toBe('STOP');
  });
});

describe('ExternalAdapterBase — mất kết nối / nối lại', () => {
  it("onDisconnect hold: poll lỗi → DISCONNECTED, Q giữ giá trị, quality 'uncertain'", async () => {
    const h = await makeHarness({ onDisconnect: 'hold' });
    adapters.push(h.adapter);
    h.adapter.plcQ.set('OUT1', true);
    h.adapter.plcQ.set('OUT2', 5);
    await h.adapter.step(0, 10);
    await waitFor(() => h.db.read('OUT1').value === true, h.adapter);
    // Chặn nối lại để trạng thái DISCONNECTED ổn định khi assert.
    h.adapter.failConnectAlways = true;
    h.adapter.failPollOnce = true;
    await waitFor(() => h.adapter.state === 'DISCONNECTED', h.adapter);
    await h.adapter.step(100, 10);
    expect(h.db.read('OUT1').value).toBe(true);
    expect(h.db.read('OUT2').value).toBe(5);
    expect(h.db.read('OUT1').quality).toBe('uncertain');
    expect(h.diags.some((d) => d.code === 'COM-I001')).toBe(true);
    expect(h.adapter.getDiagnostics().state).toBe('DISCONNECTED');
  });

  it("onDisconnect zero: poll lỗi → DISCONNECTED, Q về 0/false, quality 'bad'", async () => {
    const h = await makeHarness({ onDisconnect: 'zero' });
    adapters.push(h.adapter);
    h.adapter.plcQ.set('OUT1', true);
    h.adapter.plcQ.set('OUT2', 5);
    await h.adapter.step(0, 10);
    await waitFor(() => h.db.read('OUT1').value === true, h.adapter);
    // Chặn nối lại để trạng thái DISCONNECTED ổn định khi assert.
    h.adapter.failConnectAlways = true;
    h.adapter.failPollOnce = true;
    await waitFor(() => h.adapter.state === 'DISCONNECTED', h.adapter);
    await h.adapter.step(100, 10);
    expect(h.db.read('OUT1').value).toBe(false);
    expect(h.db.read('OUT2').value).toBe(0);
    expect(h.db.read('OUT1').quality).toBe('bad');
  });

  it('nối lại: sau DISCONNECTED, connect lại thành công → CONNECTED + ghi lại toàn bộ input', async () => {
    const h = await makeHarness();
    adapters.push(h.adapter);
    await h.adapter.step(0, 10);
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    h.db.set((h.db.handle('IN1') as TagHandle), true, 'test');
    await h.adapter.step(10, 10);
    await waitFor(() => h.adapter.plcI.get('IN1') === true, h.adapter);
    h.adapter.failPollOnce = true;
    // Trạng thái DISCONNECTED có thể chỉ tồn tại <10ms (nối lại ngay ở tick
    // sau) nên waitFor polling 5ms dễ trượt — đợi bằng diagnostic COM-I001
    // (phát đồng bộ trong transportFailed, bền).
    await waitFor(
      () => h.diags.some((d) => d.code === 'COM-I001' && d.message.includes('mất kết nối')),
      h.adapter,
    );
    // Input đổi trong lúc mất kết nối + xóa bằng chứng ghi cũ — nối lại phải
    // ghi lại toàn bộ (cả IN1 không đổi).
    h.db.set((h.db.handle('IN2') as TagHandle), 123, 'test');
    h.adapter.plcI.clear();
    await h.adapter.step(20, 10);
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    await waitFor(() => h.adapter.plcI.get('IN1') === true && h.adapter.plcI.get('IN2') === 123, h.adapter);
  });

  it('connect lỗi liên tục → ở CONNECTING, thử lại nhiều lần; hết lỗi → CONNECTED', async () => {
    const h = await makeHarness();
    adapters.push(h.adapter);
    h.adapter.failConnectAlways = true;
    await h.adapter.step(0, 10);
    await new Promise((r) => setTimeout(r, 50));
    expect(h.adapter.state).toBe('CONNECTING');
    expect(h.adapter.connectCalls).toBeGreaterThanOrEqual(2);
    h.adapter.failConnectAlways = false;
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
  });
});

describe('ExternalAdapterBase — snapshot/reset/stop', () => {
  it('snapshot/restore: nạp lại lastSent + COM-W021; snapshot lạ → ném', async () => {
    const h = await makeHarness();
    adapters.push(h.adapter);
    await h.adapter.step(0, 10);
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    h.db.set((h.db.handle('IN1') as TagHandle), true, 'test');
    await h.adapter.step(10, 10);
    await waitFor(() => h.adapter.plcI.get('IN1') === true, h.adapter);
    const snap = h.adapter.snapshot();
    expect(snap.kind).toBe('external');
    expect(snap.lastSent['IN1']).toBe(true);
    h.diags.length = 0;
    h.adapter.restore({ kind: 'external', lastSent: { IN1: false, IN2: 7 } });
    expect(h.diags.map((d) => d.code)).toEqual(['COM-W021']);
    // Sau restore, IN1=true (hiện tại) khác lastSent=false → step ghi nhận đổi.
    h.adapter.plcI.delete('IN1');
    await h.adapter.step(20, 10);
    await waitFor(() => h.adapter.plcI.get('IN1') === true, h.adapter);
    expect(() => {
      h.adapter.restore({ kind: 'builtin' });
    }).toThrow(/không phải của adapter ngoài/);
  });

  it('reset(): vô hiệu cache Q (step không ghi giá trị cũ), hủy ghi I đang chờ', async () => {
    const h = await makeHarness();
    adapters.push(h.adapter);
    h.adapter.plcQ.set('OUT1', true);
    await h.adapter.step(0, 10);
    await waitFor(() => h.db.read('OUT1').value === true, h.adapter);
    await h.adapter.reset();
    // Ngăn poll làm mới cache trong lúc kiểm (đồng bộ — không có race).
    h.adapter.plcQ.delete('OUT1');
    h.db.set((h.db.handle('OUT1') as TagHandle), false, 'plc');
    await h.adapter.step(10, 10);
    expect(h.db.read('OUT1').value).toBe(false);
    expect(h.db.read('OUT1').quality).toBe('bad');
    // Poll mới lại cập nhật Q.
    h.adapter.plcQ.set('OUT1', true);
    await waitFor(() => h.db.read('OUT1').value === true, h.adapter);
  });

  it('start/stop idempotent; stop xóa hết timer (FakeTimers)', async () => {
    const timers = new FakeTimers();
    const h = await makeHarness({}, timers);
    expect(timers.timers.size).toBe(0);
    h.adapter.start();
    h.adapter.start();
    expect(timers.timers.size).toBe(3);
    await h.adapter.stop();
    await h.adapter.stop();
    expect(timers.timers.size).toBe(0);
    expect(h.adapter.state).toBe('STOP');
    // Sau stop tường minh, step() không tự start lại.
    await h.adapter.step(0, 10);
    expect(timers.timers.size).toBe(0);
    expect(h.adapter.state).toBe('STOP');
  });

  it('constructor validate: pollMs/writeMs sai → RangeError', () => {
    expect(() => new FakeTransport('PLC2', { pollMs: 0 })).toThrow(RangeError);
    expect(() => new FakeTransport('PLC2', { writeMs: -1 })).toThrow(RangeError);
  });
});

describe('ExternalAdapterBase — timeScale/capabilities (P5.1a, C4/C5)', () => {
  it('mặc định: timeScale khóa 1×, capabilities không snapshot/không tất định (hành vi M4)', () => {
    const a = new FakeTransport('PLC2', {});
    expect(a.timeScale).toEqual({ min: 1, max: 1, locked: true });
    expect(a.capabilities).toEqual({ snapshot: false, deterministic: false });
  });

  it('khai báo timeScale rộng + capabilities tất định/snapshot → giữ nguyên', () => {
    const a = new FakeTransport('PLC2', {
      timeScale: { min: 0.5, max: 4, locked: false },
      capabilities: { snapshot: true, deterministic: true },
    });
    expect(a.timeScale).toEqual({ min: 0.5, max: 4, locked: false });
    expect(a.capabilities).toEqual({ snapshot: true, deterministic: true });
  });

  it('timeScale khóa một điểm khác 1 (min === max, locked) → hợp lệ', () => {
    const a = new FakeTransport('PLC2', { timeScale: { min: 2, max: 2, locked: true } });
    expect(a.timeScale).toEqual({ min: 2, max: 2, locked: true });
  });

  it('timeScale sai → RangeError: min ≤ 0, max < min, locked mà min !== max', () => {
    expect(() => new FakeTransport('PLC2', { timeScale: { min: 0, max: 1, locked: true } })).toThrow(
      RangeError,
    );
    expect(() => new FakeTransport('PLC2', { timeScale: { min: 2, max: 1, locked: false } })).toThrow(
      RangeError,
    );
    expect(
      () => new FakeTransport('PLC2', { timeScale: { min: 1, max: 2, locked: true } }),
    ).toThrow(RangeError);
    expect(
      () => new FakeTransport('PLC2', { timeScale: { min: Number.NaN, max: 1, locked: true } }),
    ).toThrow(RangeError);
  });
});
