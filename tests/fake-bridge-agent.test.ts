// Test FakeBridgeAgent — Bridge Agent giả nói VBP/1 (M5 §6.2, P5.1a).
// Fixture ở packages/comms/test/fixtures/fake-bridge-agent.ts (SoftPlc
// thật bên trong); test ở đây (tests/ — vitest include không quét
// packages/comms/test/). Client TCP tối thiểu nói VBP/1 trong file này.
import net from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeBridgeAgent } from '../packages/comms/test/fixtures/fake-bridge-agent.js';
import type { IrProgram } from '@vcs/runtime-iec';
import type { TagDef } from '@vcs/schemas';
import {
  VBP_FLAG_ERROR,
  VBP_FRAME_TYPE,
  VbpFrameParser,
  computeHelloAuth,
  decodeIoExchange,
  decodeJsonFrame,
  decodeStepResponse,
  decodeSymWrite,
  encodeIoExchange,
  encodeJsonFrame,
  encodePing,
  encodeStepRequest,
  encodeSymWriteAuto,
  encodeVbpFrame,
  type VbpFrame,
} from '../packages/comms/src/plcsim/vbp.js';

const SECRET = 'fake-secret';

/** Client VBP/1 tối thiểu cho test: request/response ghép theo requestId. */
class VbpTestClient {
  readonly #socket: net.Socket;
  readonly #parser = new VbpFrameParser();
  readonly #pending = new Map<number, (f: VbpFrame) => void>();
  #nextId = 1;
  closed = false;

  private constructor(socket: net.Socket) {
    this.#socket = socket;
    socket.on('data', (chunk: Buffer) => {
      for (const frame of this.#parser.feed(chunk)) {
        const resolve = this.#pending.get(frame.requestId);
        if (resolve !== undefined) {
          this.#pending.delete(frame.requestId);
          resolve(frame);
        }
      }
    });
    socket.on('close', () => {
      this.closed = true;
    });
    socket.on('error', () => {
      this.closed = true;
    });
  }

  static connect(port: number): Promise<VbpTestClient> {
    return new Promise((resolve, reject) => {
      const socket = net.connect(port, '127.0.0.1');
      socket.once('connect', () => {
        resolve(new VbpTestClient(socket));
      });
      socket.once('error', reject);
    });
  }

  #send(id: number, frame: Buffer): Promise<VbpFrame> {
    return new Promise((resolve, reject) => {
      this.#pending.set(id, resolve);
      this.#socket.write(frame, (err) => {
        if (err) reject(err);
      });
      setTimeout(() => {
        reject(new Error(`timeout chờ response ${String(id)}`));
      }, 5000).unref();
    });
  }

  /** Ghi khung mà không chờ response (cho case server đóng kết nối). */
  sendRawFrame(frame: Buffer): void {
    this.#socket.write(frame);
  }

  async hello(clientId = 'vcs-test', secret: string = SECRET): Promise<Record<string, unknown>> {
    const id = this.#nextId++;
    const frame = await this.#send(
      id,
      encodeJsonFrame(VBP_FRAME_TYPE.REQUEST_JSON, id, {
        cmd: 'hello',
        clientId,
        auth: computeHelloAuth(secret, clientId),
      }),
    );
    return decodeJsonFrame(frame);
  }

  async cmd(cmd: Record<string, unknown>): Promise<{ ok: boolean; flags: number; body: Record<string, unknown> }> {
    const id = this.#nextId++;
    const frame = await this.#send(id, encodeJsonFrame(VBP_FRAME_TYPE.REQUEST_JSON, id, cmd));
    return { ok: (frame.flags & VBP_FLAG_ERROR) === 0, flags: frame.flags, body: decodeJsonFrame(frame) };
  }

  async rawJson(cmd: Record<string, unknown>): Promise<VbpFrame> {
    const id = this.#nextId++;
    return this.#send(id, encodeJsonFrame(VBP_FRAME_TYPE.REQUEST_JSON, id, cmd));
  }

  async ping(): Promise<VbpFrame> {
    const id = this.#nextId++;
    return this.#send(id, encodePing(id));
  }

  async ioExchange(instanceId: string, input: Buffer): Promise<{ input: Buffer; output: Buffer }> {
    const id = this.#nextId++;
    const idBytes = Buffer.from(instanceId, 'utf8');
    const prefix = Buffer.alloc(4 + idBytes.length);
    prefix.writeUInt32BE(idBytes.length, 0);
    idBytes.copy(prefix, 4);
    const frame = await this.#send(
      id,
      encodeVbpFrame(
        VBP_FRAME_TYPE.IO_EXCHANGE,
        id,
        0,
        Buffer.concat([prefix, encodeIoExchange(input, Buffer.alloc(0))]),
      ),
    );
    if (frame.type === VBP_FRAME_TYPE.RESPONSE_JSON) return decodeJsonFrame(frame) as never;
    return decodeIoExchange(frame.payload);
  }

  async stepRun(
    instanceId: string,
    cycles: number,
    writes: { name: string; value: boolean | number | string }[],
  ): Promise<{ virtualTimeNs: bigint; reads: { name: string; value: boolean | number | string }[] } | Record<string, unknown>> {
    const id = this.#nextId++;
    const idBytes = Buffer.from(instanceId, 'utf8');
    const prefix = Buffer.alloc(4 + idBytes.length);
    prefix.writeUInt32BE(idBytes.length, 0);
    idBytes.copy(prefix, 4);
    const payload = Buffer.concat([
      prefix,
      encodeStepRequest(
        cycles,
        writes.map((w) => decodeSymWrite(encodeSymWriteAuto(w.name, w.value), 0).sym),
      ),
    ]);
    const frame = await this.#send(id, encodeVbpFrame(VBP_FRAME_TYPE.STEP, id, 0, payload));
    if (frame.type === VBP_FRAME_TYPE.RESPONSE_JSON) return decodeJsonFrame(frame);
    const d = decodeStepResponse(frame.payload);
    return { virtualTimeNs: d.virtualTimeNs, reads: d.reads };
  }

  close(): void {
    this.#socket.destroy();
  }

  async waitClose(timeoutMs = 2000): Promise<boolean> {
    const t0 = Date.now();
    while (!this.closed && Date.now() - t0 < timeoutMs) {
      await new Promise((r) => setTimeout(r, 10));
    }
    return this.closed;
  }
}

describe('FakeBridgeAgent — hello/auth', () => {
  let agent: FakeBridgeAgent;
  let client: VbpTestClient;

  beforeEach(async () => {
    agent = new FakeBridgeAgent();
    const port = await agent.listen(0);
    client = await VbpTestClient.connect(port);
  });

  afterEach(() => {
    client.close();
    return agent.close();
  });

  it('hello đúng → {ok:true, protocol vbp/1}; ping sau hello → pong cùng requestId', async () => {
    expect(await client.hello()).toEqual({ ok: true, protocol: 'vbp/1' });
    const pong = await client.ping();
    expect(pong.type).toBe(VBP_FRAME_TYPE.PING);
    expect(pong.payload.length).toBe(0);
  });

  it('hello sai auth → đóng kết nối (BRG-E001)', async () => {
    // Server đóng socket mà không đáp — gửi fire-and-forget rồi chờ đóng.
    client.sendRawFrame(
      encodeJsonFrame(VBP_FRAME_TYPE.REQUEST_JSON, 1, {
        cmd: 'hello',
        clientId: 'vcs-test',
        auth: computeHelloAuth('sai-secret', 'vcs-test'),
      }),
    );
    expect(await client.waitClose()).toBe(true);
    expect(agent.protocolErrors).toHaveLength(1);
    expect(agent.protocolErrors[0]?.message).toMatch(/BRG-E001/);
  });

  it('lệnh trước hello → đóng kết nối (BRG-E001)', async () => {
    client.sendRawFrame(encodeJsonFrame(VBP_FRAME_TYPE.REQUEST_JSON, 1, { cmd: 'instance.list' }));
    expect(await client.waitClose()).toBe(true);
    expect(agent.protocolErrors).toHaveLength(1);
  });

  it('lệnh không hợp lệ sau hello → đáp JSON lỗi BRG-E001, kết nối còn sống', async () => {
    await client.hello();
    const r = await client.cmd({ cmd: 'khong-co-lenh-nay' });
    expect(r.ok).toBe(false);
    expect(r.flags & VBP_FLAG_ERROR).toBe(VBP_FLAG_ERROR);
    expect(r.body).toMatchObject({ ok: false, code: 'BRG-E001' });
    expect(client.closed).toBe(false);
    const list = await client.cmd({ cmd: 'instance.list' });
    expect(list.ok).toBe(true);
  });
});

describe('FakeBridgeAgent — registry instance', () => {
  let agent: FakeBridgeAgent;
  let client: VbpTestClient;

  beforeEach(async () => {
    agent = new FakeBridgeAgent();
    const port = await agent.listen(0);
    client = await VbpTestClient.connect(port);
    await client.hello();
  });

  afterEach(() => {
    client.close();
    return agent.close();
  });

  it('create → list thấy 1 instance state created; tạo trùng id → BRG-E001', async () => {
    const c = await client.cmd({ cmd: 'instance.create', id: 'plc-1' });
    expect(c.ok).toBe(true);
    const list = await client.cmd({ cmd: 'instance.list' });
    expect(list.body['instances']).toEqual([
      { id: 'plc-1', state: 'created', adopted: false, scanCount: 0, virtualTimeNs: '0' },
    ]);
    const dup = await client.cmd({ cmd: 'instance.create', id: 'plc-1' });
    expect(dup.ok).toBe(false);
    expect(dup.body['code']).toBe('BRG-E001');
  });

  it('adopt → destroy adopted → BRG-E012; destroy instance thường → ok; state sau destroy → BRG-E012', async () => {
    // Adopt nhận instance ĐÃ tồn tại (do TIA tạo — mô phỏng bằng create rồi
    // adopt); chưa tồn tại → BRG-E012, không tạo mới.
    await client.cmd({ cmd: 'instance.create', id: 'ext-1' });
    await client.cmd({ cmd: 'instance.adopt', id: 'ext-1' });
    const d1 = await client.cmd({ cmd: 'instance.destroy', id: 'ext-1' });
    expect(d1.ok).toBe(false);
    expect(d1.body['code']).toBe('BRG-E012');
    await client.cmd({ cmd: 'instance.create', id: 'plc-1' });
    const d2 = await client.cmd({ cmd: 'instance.destroy', id: 'plc-1' });
    expect(d2.ok).toBe(true);
    const s = await client.cmd({ cmd: 'instance.state', id: 'plc-1' });
    expect(s.ok).toBe(false);
    expect(s.body['code']).toBe('BRG-E012');
  });

  it('adopt instance chưa tồn tại → BRG-E012 (không tạo mới)', async () => {
    const r = await client.cmd({ cmd: 'instance.adopt', id: 'khong-co' });
    expect(r.ok).toBe(false);
    expect(r.body['code']).toBe('BRG-E012');
    const list = await client.cmd({ cmd: 'instance.list' });
    expect((list.body['instances'] as unknown[]).length).toBe(0);
  });

  it('state instance không tồn tại → BRG-E012', async () => {
    const s = await client.cmd({ cmd: 'instance.state', id: 'khong-co' });
    expect(s.ok).toBe(false);
    expect(s.body['code']).toBe('BRG-E012');
  });

  it('lifecycle: run trước power-on → BRG-E011; power-on → run → running; stop → stopped', async () => {
    await client.cmd({ cmd: 'instance.create', id: 'plc-1' });
    const runEarly = await client.cmd({ cmd: 'instance.run', id: 'plc-1' });
    expect(runEarly.ok).toBe(false);
    expect(runEarly.body['code']).toBe('BRG-E011');
    await client.cmd({ cmd: 'instance.power-on', id: 'plc-1' });
    const run = await client.cmd({ cmd: 'instance.run', id: 'plc-1' });
    expect(run.body).toMatchObject({ state: 'running' });
    const stop = await client.cmd({ cmd: 'instance.stop', id: 'plc-1' });
    expect(stop.body).toMatchObject({ state: 'stopped', scanCount: 0 });
  });
});

describe('FakeBridgeAgent — tags/mem/io/step (SoftPlc thật)', () => {
  let agent: FakeBridgeAgent;
  let client: VbpTestClient;

  beforeEach(async () => {
    agent = new FakeBridgeAgent();
    const port = await agent.listen(0);
    client = await VbpTestClient.connect(port);
    await client.hello();
    await client.cmd({ cmd: 'instance.create', id: 'plc-1' });
    await client.cmd({ cmd: 'instance.power-on', id: 'plc-1' });
    await client.cmd({ cmd: 'instance.run', id: 'plc-1' });
  });

  afterEach(() => {
    client.close();
    return agent.close();
  });

  it('tags.list → 4 tag mẫu đúng tên/kiểu/địa chỉ', async () => {
    const r = await client.cmd({ cmd: 'tags.list', id: 'plc-1' });
    expect(r.body['tags']).toEqual([
      { name: 'IN_START', type: 'Bool', address: '%I0.0' },
      { name: 'IN_STOP', type: 'Bool', address: '%I0.1' },
      { name: 'RUN', type: 'Bool', address: '%Q0.0' },
      { name: 'CNT', type: 'Int', address: '%MW2' },
    ]);
  });

  it('tags.write/read: IN_START=true → đọc lại true; tag lạ → BRG-E013; kiểu sai → BRG-E014', async () => {
    const w = await client.cmd({ cmd: 'tags.write', id: 'plc-1', writes: [{ ref: 'IN_START', value: true }] });
    expect(w.ok).toBe(true);
    const r = await client.cmd({ cmd: 'tags.read', id: 'plc-1', refs: ['IN_START', 'RUN'] });
    expect(r.body['values']).toEqual([
      { ref: 'IN_START', value: true },
      { ref: 'RUN', value: false },
    ]);
    const bad = await client.cmd({ cmd: 'tags.read', id: 'plc-1', refs: ['KHONG_CO'] });
    expect(bad.body).toMatchObject({ code: 'BRG-E013' });
    const wrongType = await client.cmd({
      cmd: 'tags.write',
      id: 'plc-1',
      writes: [{ ref: 'CNT', value: 'chuoi' }],
    });
    expect(wrongType.body).toMatchObject({ code: 'BRG-E014' });
  });

  it('mem.write/read %MW2 → đọc lại đúng (M/DB qua ref)', async () => {
    await client.cmd({ cmd: 'mem.write', id: 'plc-1', ref: '%MW2', value: 41 });
    const r = await client.cmd({ cmd: 'mem.read', id: 'plc-1', ref: '%MW2' });
    expect(r.body).toEqual({ ok: true, ref: '%MW2', value: 41 });
  });

  it('io.layout 1/1 (kích thước vùng nhớ thật); io.exchange ghi I chưa scan → Q chưa đổi; step 1 cycle → Q đổi theo latch', async () => {
    const layout = await client.cmd({ cmd: 'io.layout', id: 'plc-1' });
    expect(layout.body).toEqual({ ok: true, inputBytes: 1, outputBytes: 1 });
    const input = Buffer.from([0x01]); // IN_START (%I0.0) = 1
    const ex1 = await client.ioExchange('plc-1', input);
    expect(ex1.input[0]).toBe(0x01);
    expect(ex1.output[0]).toBe(0x00); // chưa scan → RUN vẫn 0
    const step = await client.stepRun('plc-1', 1, []);
    expect(step).toMatchObject({ virtualTimeNs: 10_000_000n });
    const ex2 = await client.ioExchange('plc-1', Buffer.from([0x01]));
    expect(ex2.output[0]).toBe(0x01); // sau 1 scan: LATCH=1 → RUN=1
  });

  it('step.run ghi sym + chạy N cycle: virtualTime = cycles × 10ms, CNT tăng đúng, reads echo sau bước', async () => {
    const step = await client.stepRun('plc-1', 3, [
      { name: 'IN_START', value: true },
      { name: 'CNT', value: 10 },
    ]);
    expect(step).toMatchObject({ virtualTimeNs: 30_000_000n });
    const reads = (step as { reads: { name: string; value: boolean | number }[] }).reads;
    expect(reads).toContainEqual({ name: 'IN_START', typeTag: 0, value: true });
    // CNT ghi 10 rồi +1 mỗi scan × 3 → 13.
    expect(reads).toContainEqual({ name: 'CNT', typeTag: 1, value: 13 });
    const state = await client.cmd({ cmd: 'instance.state', id: 'plc-1' });
    expect(state.body).toMatchObject({ scanCount: 3, virtualTimeNs: '30000000' });
    const cnt = await client.cmd({ cmd: 'tags.read', id: 'plc-1', refs: ['CNT', 'RUN'] });
    expect(cnt.body['values']).toEqual([
      { ref: 'CNT', value: 13 },
      { ref: 'RUN', value: true },
    ]);
  });

  it('step.run khi instance chưa chạy → BRG-E011 (đáp JSON lỗi)', async () => {
    await client.cmd({ cmd: 'instance.create', id: 'plc-2' });
    await client.cmd({ cmd: 'instance.power-on', id: 'plc-2' });
    const r = await client.stepRun('plc-2', 1, []);
    expect(r).toMatchObject({ ok: false, code: 'BRG-E011' });
  });

  it('hai instance chạy cùng kịch bản → virtualTime + giá trị giống hệt (tất định)', async () => {
    await client.cmd({ cmd: 'instance.create', id: 'plc-2' });
    await client.cmd({ cmd: 'instance.power-on', id: 'plc-2' });
    await client.cmd({ cmd: 'instance.run', id: 'plc-2' });
    const s1 = await client.stepRun('plc-1', 5, [{ name: 'IN_START', value: true }]);
    const s2 = await client.stepRun('plc-2', 5, [{ name: 'IN_START', value: true }]);
    expect(s1).toEqual(s2);
  });
});

describe('FakeBridgeAgent — lệnh mới P5.2 (manager.info/time/power-off/reset/setProgram)', () => {
  let agent: FakeBridgeAgent;
  let client: VbpTestClient;

  beforeEach(async () => {
    agent = new FakeBridgeAgent();
    const port = await agent.listen(0);
    client = await VbpTestClient.connect(port);
    await client.hello();
    await client.cmd({ cmd: 'instance.create', id: 'plc-1' });
    await client.cmd({ cmd: 'instance.power-on', id: 'plc-1' });
    await client.cmd({ cmd: 'instance.run', id: 'plc-1' });
  });

  afterEach(() => {
    client.close();
    return agent.close();
  });

  it('manager.info → agentVersion fake-0.1.0, backend fake, apiVersion vbp/1', async () => {
    const r = await client.cmd({ cmd: 'manager.info' });
    expect(r.ok).toBe(true);
    expect(r.body).toMatchObject({
      agentVersion: 'fake-0.1.0',
      backend: 'fake',
      apiVersion: 'vbp/1',
    });
  });

  it('time.setMode/setScale/setMinCycle nhận giá trị hợp lệ; getSystemTime = max virtualTime các instance', async () => {
    const m = await client.cmd({ cmd: 'time.setMode', mode: 'singleStepCT' });
    expect(m.ok).toBe(true);
    const s = await client.cmd({ cmd: 'time.setScale', factor: 2 });
    expect(s.ok).toBe(true);
    const c = await client.cmd({ cmd: 'time.setMinCycle', ns: '10000000' });
    expect(c.ok).toBe(true);
    const t0 = await client.cmd({ cmd: 'time.getSystemTime' });
    expect(t0.body).toMatchObject({ virtualTimeNs: '0' });
    await client.stepRun('plc-1', 3, []);
    const t1 = await client.cmd({ cmd: 'time.getSystemTime' });
    expect(t1.body).toMatchObject({ virtualTimeNs: '30000000' });
  });

  it('time.setMode thiếu mode / setScale factor ≤ 0 / setMinCycle ns < 0 → BRG-E001', async () => {
    for (const bad of [
      { cmd: 'time.setMode' },
      { cmd: 'time.setScale', factor: 0 },
      { cmd: 'time.setScale', factor: -1 },
      { cmd: 'time.setMinCycle', ns: '-1' },
    ]) {
      const r = await client.cmd(bad);
      expect(r.ok).toBe(false);
      expect(r.body['code']).toBe('BRG-E001');
    }
  });

  it('instance.power-off: running → created; run sau power-off → BRG-E011', async () => {
    const off = await client.cmd({ cmd: 'instance.power-off', id: 'plc-1' });
    expect(off.ok).toBe(true);
    expect(off.body).toMatchObject({ state: 'created' });
    const run = await client.cmd({ cmd: 'instance.run', id: 'plc-1' });
    expect(run.ok).toBe(false);
    expect(run.body['code']).toBe('BRG-E011');
  });

  it('instance.reset: stop → cold reset → power-on → run; scanCount/virtualTime/CNT về 0', async () => {
    await client.stepRun('plc-1', 3, [{ name: 'IN_START', value: true }]);
    const before = await client.cmd({ cmd: 'instance.state', id: 'plc-1' });
    expect(before.body).toMatchObject({ scanCount: 3, virtualTimeNs: '30000000' });
    const r = await client.cmd({ cmd: 'instance.reset', id: 'plc-1' });
    expect(r.ok).toBe(true);
    expect(r.body).toMatchObject({ state: 'running', scanCount: 0, virtualTimeNs: '0' });
    const cnt = await client.cmd({ cmd: 'tags.read', id: 'plc-1', refs: ['CNT'] });
    expect(cnt.body['values']).toEqual([{ ref: 'CNT', value: 0 }]);
    await client.stepRun('plc-1', 1, []);
    const after = await client.cmd({ cmd: 'instance.state', id: 'plc-1' });
    expect(after.body).toMatchObject({ scanCount: 1, virtualTimeNs: '10000000' });
  });

  it('setProgram: instance tạo sau chạy chương trình mới; instance cũ giữ chương trình cũ', async () => {
    const alwaysOn: IrProgram = {
      blocks: [
        {
          id: 'OB1',
          kind: 'OB',
          name: 'OB1',
          number: 1,
          interface: { input: [], output: [], inout: [], static: [], temp: [] },
          body: [
            {
              op: 'assign',
              target: { k: 'abs', area: 'Q', byte: 0, bit: 0, width: 8, type: 'Bool' },
              value: { op: 'const', type: 'Bool', value: true },
            },
          ],
        },
      ],
      dbs: [],
      udts: [],
      organization: [{ ob: 1, block: 'OB1' }],
    };
    const alwaysOnTags: TagDef[] = [
      { name: 'RUN', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC1', signal: { kind: 'DO' } },
    ];
    agent.setProgram(alwaysOn, alwaysOnTags);
    await client.cmd({ cmd: 'instance.create', id: 'plc-2' });
    await client.cmd({ cmd: 'instance.power-on', id: 'plc-2' });
    await client.cmd({ cmd: 'instance.run', id: 'plc-2' });
    const list = await client.cmd({ cmd: 'tags.list', id: 'plc-2' });
    expect(list.body['tags']).toEqual([{ name: 'RUN', type: 'Bool', address: '%Q0.0' }]);
    await client.stepRun('plc-2', 1, []);
    const run = await client.cmd({ cmd: 'tags.read', id: 'plc-2', refs: ['RUN'] });
    expect(run.body['values']).toEqual([{ ref: 'RUN', value: true }]);
    // Instance cũ (plc-1) giữ chương trình latch + 4 tag mẫu.
    const oldList = await client.cmd({ cmd: 'tags.list', id: 'plc-1' });
    expect((oldList.body['tags'] as unknown[]).length).toBe(4);
  });
});
