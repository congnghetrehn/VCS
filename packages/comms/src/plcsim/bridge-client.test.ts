// Test BridgeClient — client VBP/1 (M5 §5, §6.2, P5.2) nói với FakeBridgeAgent
// thật (SoftPlc bên trong) + stub server thô cho các lỗi timeout/protocol/event.
// Fake agent ở packages/comms/test/fixtures/; client ở src/plcsim/.
import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { FakeBridgeAgent } from '../../test/fixtures/fake-bridge-agent.js';
import { BridgeClient, BridgeClientError } from './bridge-client.js';
import {
  VBP_FRAME_TYPE,
  VbpFrameParser,
  decodeJsonFrame,
  encodeJsonFrame,
  type VbpFrame,
} from './vbp.js';

const SECRET = 'fake-secret';

interface Started {
  agent: FakeBridgeAgent;
  client: BridgeClient;
}

const started: Started[] = [];
const extraSockets: net.Socket[] = [];
const extraServers: net.Server[] = [];

afterEach(async () => {
  while (started.length > 0) {
    const s = started.pop() as Started;
    s.client.close();
    await s.agent.close();
  }
  for (const sock of extraSockets.splice(0)) sock.destroy();
  for (const srv of extraServers.splice(0)) {
    await new Promise<void>((r) =>
      srv.close(() => {
        r();
      }),
    );
  }
});

async function startFake(): Promise<Started> {
  const agent = new FakeBridgeAgent({ secret: SECRET });
  const port = await agent.listen(0);
  const client = new BridgeClient({ host: '127.0.0.1', port, token: SECRET });
  await client.connect();
  const s = { agent, client };
  started.push(s);
  return s;
}

async function runInstance(client: BridgeClient, id = 'PLC1'): Promise<void> {
  await client.instanceCreate(id);
  await client.instancePowerOn(id);
  await client.instanceRun(id);
}

/** Stub server VBP/1 tối thiểu: trả hello theo `helloResult`, rồi xử lý lệnh theo `onCommand`. */
function startStub(opts: {
  helloResult: Record<string, unknown>;
  onCommand?: (frame: VbpFrame, socket: net.Socket) => void;
  onEventAfterHello?: Record<string, unknown>;
}): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => {
      extraSockets.push(socket);
      const parser = new VbpFrameParser();
      let helloDone = false;
      socket.on('data', (chunk: Buffer) => {
        for (const frame of parser.feed(chunk)) {
          if (frame.type !== VBP_FRAME_TYPE.REQUEST_JSON) continue;
          const cmd = decodeJsonFrame(frame);
          if (cmd['cmd'] === 'hello') {
            socket.write(
              encodeJsonFrame(VBP_FRAME_TYPE.RESPONSE_JSON, frame.requestId, {
                ok: true,
                ...opts.helloResult,
              }),
            );
            helloDone = true;
            if (opts.onEventAfterHello !== undefined) {
              socket.write(
                encodeJsonFrame(VBP_FRAME_TYPE.EVENT_JSON, 0, opts.onEventAfterHello),
              );
            }
            continue;
          }
          if (helloDone) opts.onCommand?.(frame, socket);
        }
      });
      socket.on('error', () => undefined);
    });
    extraServers.push(server);
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve(typeof addr === 'object' && addr !== null ? addr.port : 0);
    });
  });
}

describe('BridgeClient — hello + manager.info', () => {
  it('connect đúng token → connected; manager.info trả backend fake, api vbp/1', async () => {
    const { client } = await startFake();
    expect(client.connected).toBe(true);
    const info = await client.managerInfo();
    expect(info.backend).toBe('fake');
    expect(info.apiVersion).toBe('vbp/1');
    expect(info.agentVersion).toBe('fake-0.1.0');
  });

  it('token sai → connect ném BRG-E001', async () => {
    const agent = new FakeBridgeAgent({ secret: SECRET });
    const port = await agent.listen(0);
    const bad = new BridgeClient({ host: '127.0.0.1', port, token: 'sai' });
    await expect(bad.connect()).rejects.toMatchObject({ code: 'BRG-E001' });
    bad.close();
    await agent.close();
  });

  it('hello không auth → fake từ chối BRG-E001 (fake bắt buộc auth)', async () => {
    const agent = new FakeBridgeAgent({ secret: SECRET });
    const port = await agent.listen(0);
    const client = new BridgeClient({ host: '127.0.0.1', port });
    await expect(client.connect()).rejects.toMatchObject({ code: 'BRG-E001' });
    await agent.close();
  });

  it('hello trả protocol lạ → BRG-E002 (throw site P5.2)', async () => {
    const port = await startStub({ helloResult: { protocol: 'vbp/2' } });
    const client = new BridgeClient({ host: '127.0.0.1', port, token: SECRET });
    await expect(client.connect()).rejects.toMatchObject({ code: 'BRG-E002' });
    client.close();
  });

  it('lệnh trước connect → BRG-E001; nối cổng đóng → ném lỗi socket', async () => {
    const client = new BridgeClient({ host: '127.0.0.1', port: 1, token: SECRET });
    await expect(client.managerInfo()).rejects.toMatchObject({ code: 'BRG-E001' });
    await expect(client.connect()).rejects.toThrow();
    expect(client.connected).toBe(false);
  });
});

describe('BridgeClient — lệnh quá timeout → BRG-E010 (throw site P5.2)', () => {
  it('agent im lặng sau hello → lệnh timeout 100 ms → BRG-E010', async () => {
    const port = await startStub({ helloResult: { protocol: 'vbp/1' } });
    const client = new BridgeClient({
      host: '127.0.0.1',
      port,
      token: SECRET,
      commandTimeoutMs: 100,
    });
    await client.connect();
    await expect(client.managerInfo()).rejects.toMatchObject({ code: 'BRG-E010' });
    client.close();
  });
});

describe('BridgeClient — event không xin trước', () => {
  it('agent gửi EVENT_JSON sau hello → onEvent nhận đúng event/instance', async () => {
    const events: Array<{ event: string; instance?: string }> = [];
    const port = await startStub({
      helloResult: { protocol: 'vbp/1' },
      onEventAfterHello: { event: 'tagListUpdated', instance: 'PLC1' },
    });
    const client = new BridgeClient({
      host: '127.0.0.1',
      port,
      token: SECRET,
      onEvent: (ev) => {
        events.push(ev.instance !== undefined ? { event: ev.event, instance: ev.instance } : { event: ev.event });
      },
    });
    await client.connect();
    await new Promise((r) => setTimeout(r, 50));
    expect(events).toEqual([{ event: 'tagListUpdated', instance: 'PLC1' }]);
    client.close();
  });
});

describe('BridgeClient — instance lifecycle (fake agent)', () => {
  it('create → power-on → run → state running; stop → stopped; power-off → created', async () => {
    const { client } = await startFake();
    const id = await client.instanceCreate('PLC1');
    expect(id).toBe('PLC1');
    let st = await client.instanceState('PLC1');
    expect(st.state).toBe('created');
    await expect(client.instanceRun('PLC1')).rejects.toMatchObject({ code: 'BRG-E011' });
    await client.instancePowerOn('PLC1');
    await client.instanceRun('PLC1');
    st = await client.instanceState('PLC1');
    expect(st.state).toBe('running');
    await client.instanceStop('PLC1');
    st = await client.instanceState('PLC1');
    expect(st.state).toBe('stopped');
    await client.instancePowerOff('PLC1');
    st = await client.instanceState('PLC1');
    expect(st.state).toBe('created');
  });

  it('reset: cold reset → running lại, scanCount + virtualTime về 0', async () => {
    const { client } = await startFake();
    await runInstance(client);
    await client.step('PLC1', 3, []);
    let st = await client.instanceState('PLC1');
    expect(st.scanCount).toBe(3);
    expect(st.virtualTimeNs).toBe(String(3 * 10 * 1_000_000));
    await client.instanceReset('PLC1');
    st = await client.instanceState('PLC1');
    expect(st.state).toBe('running');
    expect(st.scanCount).toBe(0);
    expect(st.virtualTimeNs).toBe('0');
  });

  it('adopt → list thấy adopted=true; state instance lạ → BRG-E012', async () => {
    const { client } = await startFake();
    // Adopt nhận instance ĐÃ tồn tại (do TIA tạo — mô phỏng bằng create).
    await client.instanceCreate('PLC9');
    await client.instanceAdopt('PLC9');
    const list = await client.instanceList();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'PLC9', adopted: true, state: 'created' });
    await expect(client.instanceState('KHONG-CO')).rejects.toMatchObject({ code: 'BRG-E012' });
  });
});

describe('BridgeClient — tags/mem/io/step (fake agent)', () => {
  it('tags.list → 4 tag mẫu; tags.write/read vòng tròn; tag lạ → BRG-E013; kiểu sai → BRG-E014', async () => {
    const { client } = await startFake();
    await runInstance(client);
    const tags = await client.tagsList('PLC1');
    expect(tags.map((t) => t.name)).toEqual(['IN_START', 'IN_STOP', 'RUN', 'CNT']);
    await client.tagsWrite('PLC1', { IN_START: true });
    const values = await client.tagsRead('PLC1', ['IN_START', 'RUN']);
    expect(values.get('IN_START')).toBe(true);
    expect(values.get('RUN')).toBe(false);
    await expect(client.tagsRead('PLC1', ['KHONG-CO'])).rejects.toMatchObject({
      code: 'BRG-E013',
    });
    await expect(client.tagsWrite('PLC1', { CNT: 'chuoi' })).rejects.toMatchObject({
      code: 'BRG-E014',
    });
  });

  it('mem.read/write theo ref: %MW2 ghi 7 → đọc lại 7', async () => {
    const { client } = await startFake();
    await runInstance(client);
    await client.memWrite('PLC1', '%MW2', 7);
    expect(await client.memRead('PLC1', '%MW2')).toBe(7);
  });

  it('io.layout 1/1; exchangeIo ghi I + step 1 cycle → RUN=1; virtualTime tăng đúng', async () => {
    const { client } = await startFake();
    await runInstance(client);
    const layout = await client.ioLayout('PLC1');
    expect(layout).toEqual({ inputBytes: 1, outputBytes: 1 });
    // Ghi IN_START=1 vào ảnh I (byte 0 bit 0), chưa scan → RUN vẫn 0.
    const ex1 = await client.exchangeIo('PLC1', new Uint8Array([0b0000_0001]));
    expect(ex1.output[0]).toBe(0);
    // Step 1 cycle: latch thấy IN_START → RUN=1.
    const step = await client.step('PLC1', 1, []);
    expect(step.virtualTimeNs).toBe(10_000_000n);
    expect(step.reads).toEqual([]);
    const ex2 = await client.exchangeIo('PLC1', new Uint8Array([0b0000_0001]));
    expect(ex2.output[0]).toBe(1);
    const st = await client.instanceState('PLC1');
    expect(st.scanCount).toBe(1);
  });

  it('step khi instance chưa chạy → BRG-E011; step ghi sym IN_STOP → latch nhả', async () => {
    const { client } = await startFake();
    await client.instanceCreate('PLC1');
    await client.instancePowerOn('PLC1');
    await expect(client.step('PLC1', 1, [])).rejects.toMatchObject({ code: 'BRG-E011' });
    await client.instanceRun('PLC1');
    await client.step('PLC1', 1, [
      { name: 'IN_START', typeTag: 0, value: true },
    ]);
    const afterStart = await client.tagsRead('PLC1', ['RUN']);
    expect(afterStart.get('RUN')).toBe(true);
    const res = await client.step('PLC1', 1, [
      { name: 'IN_STOP', typeTag: 0, value: true },
    ]);
    expect(res.reads[0]?.value).toBe(true);
    const afterStop = await client.tagsRead('PLC1', ['RUN']);
    expect(afterStop.get('RUN')).toBe(false);
  });

  it('time.setMode/setScale/setMinCycle/getSystemTime vòng tròn qua fake', async () => {
    const { agent, client } = await startFake();
    await client.timeSetMode('singleStepCT');
    await client.timeSetScale(2);
    await client.timeSetMinCycle(10_000_000n);
    expect(agent.timeMode).toBe('singleStepCT');
    expect(agent.scaleFactor).toBe(2);
    expect(agent.minCycleNs).toBe(10_000_000n);
    expect(await client.timeGetSystemTime()).toBe(0n);
    await runInstance(client);
    await client.step('PLC1', 2, []);
    expect(await client.timeGetSystemTime()).toBe(20_000_000n);
  });
});

describe('BridgeClientError', () => {
  it('mang code + message có tiền tố mã', () => {
    const err = new BridgeClientError('BRG-E010', 'hết giờ');
    expect(err.code).toBe('BRG-E010');
    expect(err.message).toBe('BRG-E010: hết giờ');
  });
});
