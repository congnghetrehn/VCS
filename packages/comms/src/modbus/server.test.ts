// Test Modbus TCP server — @vcs/comms (M4 §6.4, §13.1: server ≥ 30).
// Fixture thật: TagBroker trên SimulationBundle (TagDB + Orchestrator +
// StubController introspectable cho M/DB), client TCP thô qua node:net.
// Mapping (autoMap, addressBase 0, controller PLC1):
//   discrete: DI_Start 0 | coil: DO_Run 0 (read-only), M_Flag 1, M_Flag2 2
//   input: AI_Temp 0 (=25) | holding: AO_Speed 0-1 (DInt -70000, read-only),
//   M_Count 2-3 (DInt 70000), M_Real 4-5 (Real 1.5), Free_Int 6 (=100).
import { connect, type Socket } from 'node:net';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { createTagCatalog, type ProjectConfig, type TagDef, type TagValue } from '@vcs/schemas';
import {
  ManualClock,
  SimulationOrchestrator,
  TagBroker,
  TagDB,
  TagDbIoBus,
} from '@vcs/kernel';
import type {
  BrokerHooks,
  ControllerAdapter,
  ControllerDiagnostics,
  ControllerIntrospection,
  SimulationBundle,
  SimulationProject,
} from '@vcs/kernel';
import { decodeResponse, encodeFrame, encodeRequest, FrameParser } from './codec.js';
import { defaultModbusServerConfig, type ModbusServerConfig } from './config.js';
import { buildModbusMapping, mappingAssignments } from './mapping.js';
import type { ModbusLock } from './lock.js';
import { ModbusRequestHandler, ModbusTcpServer } from './server.js';

/** Controller stub introspectable: M/DB sống trong map (như broker.test.ts). */
class StubController implements ControllerAdapter, ControllerIntrospection {
  readonly id = 'PLC1';
  readonly kind = 'builtin' as const;
  mem = new Map<string, TagValue>();
  step(): void {}
  reset(): void {}
  snapshot(): unknown {
    return [...this.mem];
  }
  restore(s: unknown): void {
    this.mem = new Map(s as Array<[string, TagValue]>);
  }
  async init(): Promise<void> {}
  getDiagnostics(): ControllerDiagnostics {
    return { state: 'RUN', scanCount: 0, lastScanSimMs: 0, faults: [] };
  }
  read(ref: string): TagValue {
    if (!this.mem.has(ref)) throw new Error(`stub: không biết ref '${ref}'`);
    return this.mem.get(ref) as TagValue;
  }
  write(ref: string, v: TagValue): void {
    this.mem.set(ref, v);
  }
  force(ref: string, v: TagValue): void {
    this.mem.set(ref, v);
  }
  unforce(): void {}
  listForces(): { ref: string; value: TagValue }[] {
    return [];
  }
  start(): void {}
  stop(): void {}
}

class FakeTimer {
  cb: (() => void) | undefined;
  readonly setIntervalFn = (cb: () => void): unknown => {
    this.cb = cb;
    return 1;
  };
  readonly clearIntervalFn = (): void => {
    this.cb = undefined;
  };
}

function defs(): TagDef[] {
  return [
    { name: 'DI_Start', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1', signal: { kind: 'DI' }, initial: true },
    { name: 'DO_Run', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC1', signal: { kind: 'DO' }, initial: true },
    { name: 'AI_Temp', type: 'Int', area: 'I', address: '%IW64', controller: 'PLC1', signal: { kind: 'AI' }, initial: 25 },
    { name: 'AO_Speed', type: 'DInt', area: 'Q', address: '%QW64', controller: 'PLC1', signal: { kind: 'AO' }, initial: -70000 },
    { name: 'M_Flag', type: 'Bool', area: 'M', address: '%M0.0', controller: 'PLC1' },
    { name: 'M_Flag2', type: 'Bool', area: 'M', address: '%M0.1', controller: 'PLC1' },
    { name: 'M_Count', type: 'DInt', area: 'M', address: '%MW2', controller: 'PLC1' },
    { name: 'M_Real', type: 'Real', area: 'M', address: '%MD6', controller: 'PLC1' },
    { name: 'Free_Int', type: 'Int', area: 'I', address: '%IW66', controller: 'PLC1', initial: 100 },
  ];
}

function makeBroker(ds: TagDef[] = defs()): { broker: TagBroker; stub: StubController; tags: TagDB } {
  const clock = new ManualClock();
  const tags = new TagDB(
    ds.filter((d) => d.area === 'I' || d.area === 'Q'),
    clock,
  );
  const io = new TagDbIoBus(tags);
  const sim = new SimulationOrchestrator(tags, clock, io, { stepMs: 10, seed: 1 });
  const config: ProjectConfig = {
    schemaVersion: 1,
    name: 'Modbus Server Fixture',
    language: 'vi',
    seed: 1,
    simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
    files: { tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/', plant: 'plant/equipment.yaml' },
    controllers: [{ id: 'PLC1', mode: 'builtin', vendor: 'demo', model: 'stub', config: {} }],
  };
  const project: SimulationProject = { config, tags: ds, catalog: createTagCatalog(ds), diagnostics: [] };
  const stub = new StubController();
  stub.mem.set('M_Flag', true);
  stub.mem.set('M_Flag2', false);
  stub.mem.set('M_Count', 70000);
  stub.mem.set('M_Real', 1.5);
  const bundle: SimulationBundle = {
    sim,
    tags,
    clock,
    io,
    project,
    controllers: [stub],
    diagnostics: [],
  };
  const timer = new FakeTimer();
  const broker = new TagBroker(bundle, {
    now: () => 1000,
    setIntervalFn: timer.setIntervalFn,
    clearIntervalFn: timer.clearIntervalFn,
  });
  const hooks: BrokerHooks = {
    post: (cmd) => {
      sim.post(cmd);
    },
    applyIfIdle: () => {
      sim.applyInbox();
      tags.flush();
    },
    isRunning: () => false,
  };
  broker.attach(hooks);
  return { broker, stub, tags };
}

function baseConfig(overrides: Partial<ModbusServerConfig> = {}): ModbusServerConfig {
  // port 0 = cổng do OS cấp (zod min 1 chỉ áp cho file cấu hình).
  return { ...defaultModbusServerConfig('modbus1', 'PLC1'), port: 0, ...overrides };
}

interface Ctx {
  broker: TagBroker;
  server: ModbusTcpServer;
  port: number;
}

async function startServer(
  cfg: ModbusServerConfig = baseConfig(),
  ds: TagDef[] = defs(),
  lock?: ModbusLock,
): Promise<Ctx> {
  const { broker } = makeBroker(ds);
  const built = buildModbusMapping(broker.list(), cfg, lock);
  if (!built.ok) {
    throw new Error(`fixture mapping lỗi: ${built.diagnostics.map((d) => d.message).join('; ')}`);
  }
  const server = new ModbusTcpServer({ broker, mapping: built.mapping, config: cfg });
  await server.start();
  const port = server.port;
  if (port === 0) throw new Error('server chưa bind cổng');
  return { broker, server, port };
}

/** Client thô: gửi 1 khung, đợi 1 khung phản hồi (timeout → { timedOut: true }). */
function rawRequest(
  port: number,
  frame: Uint8Array,
  opts: { timeoutMs?: number; keepSocket?: boolean } = {},
): Promise<{ pdu: Uint8Array | undefined; timedOut: boolean; socket: Socket }> {
  return new Promise((resolve) => {
    const parser = new FrameParser();
    const socket = connect(port, '127.0.0.1');
    const timer = setTimeout(() => {
      if (opts.keepSocket !== true) socket.destroy();
      resolve({ pdu: undefined, timedOut: true, socket });
    }, opts.timeoutMs ?? 2000);
    socket.on('data', (chunk: Buffer) => {
      const r = parser.push(new Uint8Array(chunk));
      if (r.frames.length > 0) {
        clearTimeout(timer);
        const f = r.frames[0] as Uint8Array;
        resolve({ pdu: f.slice(7), timedOut: false, socket });
      }
    });
    socket.on('error', () => {
      clearTimeout(timer);
      resolve({ pdu: undefined, timedOut: true, socket });
    });
    socket.write(Buffer.from(frame));
  });
}

/** Gửi yêu cầu Modbus, trả về PDU phản hồi (ném nếu timeout). */
async function modbus(
  port: number,
  unitId: number,
  req: Parameters<typeof encodeRequest>[2],
  txId = 1,
): Promise<Uint8Array> {
  const { pdu, timedOut } = await rawRequest(port, encodeRequest(txId, unitId, req));
  if (timedOut || pdu === undefined) throw new Error('không nhận phản hồi (timeout)');
  return pdu;
}

/**
 * Bits đọc được, cắt theo quantity đã hỏi (decodeResponse trả đủ
 * byteCount×8 bit, gồm bit đệm — xem codec.ts/decodeResponse).
 */
function bitsOf(pdu: Uint8Array, fc: 1 | 2, quantity: number): boolean[] {
  const d = decodeResponse(pdu, fc);
  if (!d.ok || d.response.kind !== 'readCoils') throw new Error('không phải phản hồi đọc bit');
  return d.response.bits.slice(0, quantity);
}

function waitClose(socket: Socket, timeoutMs = 2000): Promise<boolean> {
  return new Promise((resolve) => {
    if (socket.destroyed) {
      resolve(true);
      return;
    }
    const timer = setTimeout(() => {
      resolve(false);
    }, timeoutMs);
    socket.on('close', () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

describe('ModbusTcpServer — đọc', () => {
  let ctx: Ctx;
  beforeEach(async () => {
    ctx = await startServer();
  });
  afterEach(async () => {
    await ctx.server.stop();
    ctx.broker.stop();
  });

  it('FC1 đọc discrete: DI_Start=true → bit 1', async () => {
    const pdu = await modbus(ctx.port, 1, { kind: 'read', fc: 1, address: 0, quantity: 1 });
    expect(bitsOf(pdu, 1, 1)).toEqual([true]);
  });

  it('FC1 đọc coil: DO_Run=true, M_Flag=true, M_Flag2=false', async () => {
    const pdu = await modbus(ctx.port, 1, { kind: 'read', fc: 1, address: 0, quantity: 3 });
    expect(bitsOf(pdu, 1, 3)).toEqual([true, true, false]);
  });

  it('FC2 đọc discrete giống FC1', async () => {
    const pdu = await modbus(ctx.port, 1, { kind: 'read', fc: 2, address: 0, quantity: 1 });
    expect(bitsOf(pdu, 2, 1)).toEqual([true]);
  });

  it('FC4 đọc input: AI_Temp=25 → [25]', async () => {
    const pdu = await modbus(ctx.port, 1, { kind: 'read', fc: 4, address: 0, quantity: 1 });
    expect(decodeResponse(pdu, 4)).toEqual({
      ok: true,
      response: { kind: 'readRegisters', fc: 4, registers: [25] },
    });
  });

  it('FC3 đọc holding: AO_Speed -70000 → [0xFFFE, 0xEE90]; M_Count 70000 → [1, 0x1170]', async () => {
    const pdu = await modbus(ctx.port, 1, { kind: 'read', fc: 3, address: 0, quantity: 4 });
    expect(decodeResponse(pdu, 3)).toEqual({
      ok: true,
      response: { kind: 'readRegisters', fc: 3, registers: [0xfffe, 0xee90, 0x0001, 0x1170] },
    });
  });

  it('FC3 đọc Real 1.5 → [0x3FC0, 0x0000]; Free_Int 100 → [100]', async () => {
    const pdu = await modbus(ctx.port, 1, { kind: 'read', fc: 3, address: 4, quantity: 3 });
    expect(decodeResponse(pdu, 3)).toEqual({
      ok: true,
      response: { kind: 'readRegisters', fc: 3, registers: [0x3fc0, 0x0000, 100] },
    });
  });

  it('FC3 đọc một phần tag nhiều-word được phép: word 2 của AO_Speed → [0xEE90]', async () => {
    const pdu = await modbus(ctx.port, 1, { kind: 'read', fc: 3, address: 1, quantity: 1 });
    expect(decodeResponse(pdu, 3)).toEqual({
      ok: true,
      response: { kind: 'readRegisters', fc: 3, registers: [0xee90] },
    });
  });

  it('FC3 đọc ngoài map → exception 2 (toàn bộ yêu cầu)', async () => {
    const pdu = await modbus(ctx.port, 1, { kind: 'read', fc: 3, address: 7, quantity: 1 });
    expect(decodeResponse(pdu, 3)).toMatchObject({ ok: false, code: 2 });
    // Đọc chồng cả phần có map + phần ngoài → vẫn exception 2.
    const pdu2 = await modbus(ctx.port, 1, { kind: 'read', fc: 3, address: 6, quantity: 2 });
    expect(decodeResponse(pdu2, 3)).toMatchObject({ ok: false, code: 2 });
  });

  it('FC1 đọc coil ngoài map → exception 2', async () => {
    const pdu = await modbus(ctx.port, 1, { kind: 'read', fc: 1, address: 3, quantity: 1 });
    expect(decodeResponse(pdu, 1)).toMatchObject({ ok: false, code: 2 });
  });

  it('FC lạ (7) → exception 1', async () => {
    const { pdu } = await rawRequest(ctx.port, encodeFrame(5, 1, new Uint8Array([7, 0, 0, 0, 1])));
    expect(pdu).toEqual(new Uint8Array([0x87, 0x01]));
  });
});

describe('ModbusTcpServer — ghi (all-or-nothing)', () => {
  let ctx: Ctx;
  beforeEach(async () => {
    ctx = await startServer();
  });
  afterEach(async () => {
    await ctx.server.stop();
    ctx.broker.stop();
  });

  it('FC5 ghi M_Flag=false → đọc lại false', async () => {
    const pdu = await modbus(ctx.port, 1, { kind: 'writeSingle', fc: 5, address: 1, value: 0x0000 });
    expect(decodeResponse(pdu, 5)).toEqual({
      ok: true,
      response: { kind: 'writeSingle', fc: 5, address: 1, value: 0x0000 },
    });
    const back = await modbus(ctx.port, 1, { kind: 'read', fc: 1, address: 1, quantity: 1 });
    expect(bitsOf(back, 1, 1)).toEqual([false]);
  });

  it('FC5 ghi DO_Run (read-only) → exception 3 (mặc định)', async () => {
    const pdu = await modbus(ctx.port, 1, { kind: 'writeSingle', fc: 5, address: 0, value: 0xff00 });
    expect(decodeResponse(pdu, 5)).toMatchObject({ ok: false, code: 3 });
    // Giá trị không đổi.
    const back = await modbus(ctx.port, 1, { kind: 'read', fc: 1, address: 0, quantity: 1 });
    expect(bitsOf(back, 1, 1)).toEqual([true]);
  });

  it('FC6 ghi Free_Int=1234 → đọc lại 1234', async () => {
    const pdu = await modbus(ctx.port, 1, { kind: 'writeSingle', fc: 6, address: 6, value: 1234 });
    expect(decodeResponse(pdu, 6)).toEqual({
      ok: true,
      response: { kind: 'writeSingle', fc: 6, address: 6, value: 1234 },
    });
    const back = await modbus(ctx.port, 1, { kind: 'read', fc: 3, address: 6, quantity: 1 });
    expect(decodeResponse(back, 3)).toMatchObject({ response: { registers: [1234] } });
  });

  it('FC6 ghi AO_Speed (read-only) → exception 3, giá trị không đổi', async () => {
    const pdu = await modbus(ctx.port, 1, { kind: 'writeSingle', fc: 6, address: 0, value: 5 });
    expect(decodeResponse(pdu, 6)).toMatchObject({ ok: false, code: 3 });
    const back = await modbus(ctx.port, 1, { kind: 'read', fc: 3, address: 0, quantity: 2 });
    expect(decodeResponse(back, 3)).toMatchObject({ response: { registers: [0xfffe, 0xee90] } });
  });

  it('FC16 ghi M_Count=70001 → đọc lại đúng; FC15 ghi 2 coil cùng lúc', async () => {
    const pdu = await modbus(ctx.port, 1, {
      kind: 'writeMultiple',
      fc: 16,
      address: 2,
      values: [0x0001, 0x1171],
    });
    expect(decodeResponse(pdu, 16)).toEqual({
      ok: true,
      response: { kind: 'writeMultiple', fc: 16, address: 2, quantity: 2 },
    });
    const back = await modbus(ctx.port, 1, { kind: 'read', fc: 3, address: 2, quantity: 2 });
    expect(decodeResponse(back, 3)).toMatchObject({ response: { registers: [0x0001, 0x1171] } });

    const pdu15 = await modbus(ctx.port, 1, {
      kind: 'writeMultiple',
      fc: 15,
      address: 1,
      values: [false, true],
    });
    expect(decodeResponse(pdu15, 15)).toEqual({
      ok: true,
      response: { kind: 'writeMultiple', fc: 15, address: 1, quantity: 2 },
    });
  });

  it('FC16 ghi một phần M_Count (chỉ word đầu) → exception 3, giá trị không đổi', async () => {
    const pdu = await modbus(ctx.port, 1, {
      kind: 'writeMultiple',
      fc: 16,
      address: 2,
      values: [0x0002],
    });
    expect(decodeResponse(pdu, 16)).toMatchObject({ ok: false, code: 3 });
    const back = await modbus(ctx.port, 1, { kind: 'read', fc: 3, address: 2, quantity: 2 });
    expect(decodeResponse(back, 3)).toMatchObject({ response: { registers: [0x0001, 0x1170] } });
  });

  it('FC16 ghi chồng 2 tag (M_Count word 2 + M_Real word 1) → exception 3, cả hai không đổi', async () => {
    const pdu = await modbus(ctx.port, 1, {
      kind: 'writeMultiple',
      fc: 16,
      address: 3,
      values: [0x0002, 0x0003],
    });
    expect(decodeResponse(pdu, 16)).toMatchObject({ ok: false, code: 3 });
    const back = await modbus(ctx.port, 1, { kind: 'read', fc: 3, address: 2, quantity: 4 });
    expect(decodeResponse(back, 3)).toMatchObject({
      response: { registers: [0x0001, 0x1170, 0x3fc0, 0x0000] },
    });
  });

  it('FC16 ghi gồm 1 tag read-only (AO_Speed) + 1 tag ghi được → exception 3, không tag nào đổi', async () => {
    const pdu = await modbus(ctx.port, 1, {
      kind: 'writeMultiple',
      fc: 16,
      address: 0,
      values: [0x0000, 0x0001, 0x0002, 0x0003],
    });
    expect(decodeResponse(pdu, 16)).toMatchObject({ ok: false, code: 3 });
    const back = await modbus(ctx.port, 1, { kind: 'read', fc: 3, address: 0, quantity: 4 });
    expect(decodeResponse(back, 3)).toMatchObject({
      response: { registers: [0xfffe, 0xee90, 0x0001, 0x1170] },
    });
  });

  it('FC15 ghi gồm coil read-only (DO_Run) → exception 3, M_Flag không đổi', async () => {
    const pdu = await modbus(ctx.port, 1, {
      kind: 'writeMultiple',
      fc: 15,
      address: 0,
      values: [false, false],
    });
    expect(decodeResponse(pdu, 15)).toMatchObject({ ok: false, code: 3 });
    const back = await modbus(ctx.port, 1, { kind: 'read', fc: 1, address: 0, quantity: 2 });
    expect(bitsOf(back, 1, 2)).toEqual([true, true]);
  });

  it('FC6 ghi vào địa chỉ chưa map → exception 2', async () => {
    const pdu = await modbus(ctx.port, 1, { kind: 'writeSingle', fc: 6, address: 9, value: 1 });
    expect(decodeResponse(pdu, 6)).toMatchObject({ ok: false, code: 2 });
  });
});

describe('ModbusTcpServer — gap / byteOrder / unitId', () => {
  it('gapPolicy zero: đọc qua lỗ → 0; gapPolicy exception → exception 2', async () => {
    // Khóa mapping đầy đủ, rồi xóa M_Real khỏi catalog → holding 4-5
    // thành lỗ (autoMap gán sau địa chỉ lớn nhất nên không tự lấp lỗ này).
    const full = makeBroker();
    const fullBuilt = buildModbusMapping(full.broker.list(), baseConfig());
    if (!fullBuilt.ok) throw new Error('fixture mapping lỗi');
    const lock: ModbusLock = {
      schemaVersion: 1,
      serverId: 'modbus1',
      assignments: mappingAssignments(fullBuilt.mapping),
    };
    full.broker.stop();
    const noReal = defs().filter((d) => d.name !== 'M_Real');
    const ctxZero = await startServer(baseConfig(), noReal, lock);
    try {
      const pdu = await modbus(ctxZero.port, 1, { kind: 'read', fc: 3, address: 0, quantity: 7 });
      expect(decodeResponse(pdu, 3)).toEqual({
        ok: true,
        response: { kind: 'readRegisters', fc: 3, registers: [0xfffe, 0xee90, 0x0001, 0x1170, 0, 0, 100] },
      });
    } finally {
      await ctxZero.server.stop();
      ctxZero.broker.stop();
    }
    const ctxExc = await startServer(baseConfig({ gapPolicy: 'exception' }), noReal, lock);
    try {
      const pdu = await modbus(ctxExc.port, 1, { kind: 'read', fc: 3, address: 0, quantity: 7 });
      expect(decodeResponse(pdu, 3)).toMatchObject({ ok: false, code: 2 });
    } finally {
      await ctxExc.server.stop();
      ctxExc.broker.stop();
    }
  });

  it('byteOrder CDAB: AO_Speed -70000 đọc → [0xEE90, 0xFFFE]', async () => {
    const ctx = await startServer(baseConfig({ byteOrder: 'CDAB' }));
    try {
      const pdu = await modbus(ctx.port, 1, { kind: 'read', fc: 3, address: 0, quantity: 2 });
      expect(decodeResponse(pdu, 3)).toEqual({
        ok: true,
        response: { kind: 'readRegisters', fc: 3, registers: [0xee90, 0xfffe] },
      });
    } finally {
      await ctx.server.stop();
      ctx.broker.stop();
    }
  });

  it('unitId lạ (unknownUnit ignore): không trả lời, kết nối vẫn sống', async () => {
    const ctx = await startServer();
    try {
      const { timedOut, socket } = await rawRequest(
        ctx.port,
        encodeRequest(9, 99, { kind: 'read', fc: 3, address: 0, quantity: 1 }),
        { timeoutMs: 300, keepSocket: true },
      );
      expect(timedOut).toBe(true);
      // Gửi tiếp yêu cầu đúng trên cùng socket → vẫn trả lời.
      const parser = new FrameParser();
      const pduPromise = new Promise<Uint8Array>((resolve) => {
        socket.on('data', (chunk: Buffer) => {
          const r = parser.push(new Uint8Array(chunk));
          if (r.frames.length > 0) resolve((r.frames[0] as Uint8Array).slice(7));
        });
      });
      socket.write(Buffer.from(encodeRequest(10, 1, { kind: 'read', fc: 3, address: 6, quantity: 1 })));
      const pdu = await pduPromise;
      expect(decodeResponse(pdu, 3)).toMatchObject({ response: { registers: [100] } });
      socket.destroy();
    } finally {
      await ctx.server.stop();
      ctx.broker.stop();
    }
  });

  it('unknownUnit exception: unitId lạ → exception 4', async () => {
    const ctx = await startServer(baseConfig({ unknownUnit: 'exception' }));
    try {
      const { pdu } = await rawRequest(
        ctx.port,
        encodeRequest(9, 99, { kind: 'read', fc: 3, address: 0, quantity: 1 }),
      );
      expect(pdu).toEqual(new Uint8Array([0x83, 0x04]));
    } finally {
      await ctx.server.stop();
      ctx.broker.stop();
    }
  });

  it('readOnlyException 2: ghi DO_Run → exception 2 thay vì 3', async () => {
    const ctx = await startServer(baseConfig({ readOnlyException: 2 }));
    try {
      const pdu = await modbus(ctx.port, 1, { kind: 'writeSingle', fc: 5, address: 0, value: 0xff00 });
      expect(decodeResponse(pdu, 5)).toMatchObject({ ok: false, code: 2 });
    } finally {
      await ctx.server.stop();
      ctx.broker.stop();
    }
  });
});

describe('ModbusTcpServer — khung / kết nối', () => {
  it('hai yêu cầu liên tiếp trên một kết nối đều được trả lời', async () => {
    const ctx = await startServer();
    try {
      const socket = connect(ctx.port, '127.0.0.1');
      const parser = new FrameParser();
      const pdus: Uint8Array[] = [];
      const done = new Promise<void>((resolve) => {
        socket.on('data', (chunk: Buffer) => {
          const r = parser.push(new Uint8Array(chunk));
          for (const f of r.frames) pdus.push(f.slice(7));
          if (pdus.length >= 2) resolve();
        });
      });
      socket.write(Buffer.from(encodeRequest(1, 1, { kind: 'read', fc: 4, address: 0, quantity: 1 })));
      socket.write(Buffer.from(encodeRequest(2, 1, { kind: 'read', fc: 3, address: 6, quantity: 1 })));
      await done;
      expect(decodeResponse(pdus[0] as Uint8Array, 4)).toMatchObject({ response: { registers: [25] } });
      expect(decodeResponse(pdus[1] as Uint8Array, 3)).toMatchObject({ response: { registers: [100] } });
      socket.destroy();
    } finally {
      await ctx.server.stop();
      ctx.broker.stop();
    }
  });

  it('khung chia từng byte vẫn được trả lời', async () => {
    const ctx = await startServer();
    try {
      const frame = encodeRequest(3, 1, { kind: 'read', fc: 4, address: 0, quantity: 1 });
      const socket = connect(ctx.port, '127.0.0.1');
      const parser = new FrameParser();
      const pduPromise = new Promise<Uint8Array>((resolve) => {
        socket.on('data', (chunk: Buffer) => {
          const r = parser.push(new Uint8Array(chunk));
          if (r.frames.length > 0) resolve((r.frames[0] as Uint8Array).slice(7));
        });
      });
      for (const b of frame) {
        socket.write(Buffer.from([b]));
        await new Promise((r) => setTimeout(r, 2));
      }
      const pdu = await pduPromise;
      expect(decodeResponse(pdu, 4)).toMatchObject({ response: { registers: [25] } });
      socket.destroy();
    } finally {
      await ctx.server.stop();
      ctx.broker.stop();
    }
  });

  it('PDU rỗng (MBAP length 1) → server đóng kết nối (không trả lời)', async () => {
    const ctx = await startServer();
    try {
      const socket = connect(ctx.port, '127.0.0.1');
      await new Promise<void>((resolve) => socket.on('connect', resolve));
      socket.write(Buffer.from(encodeFrame(4, 1, new Uint8Array(0))));
      expect(await waitClose(socket)).toBe(true);
    } finally {
      await ctx.server.stop();
      ctx.broker.stop();
    }
  });

  it('MBAP length sai (300) → server đóng kết nối', async () => {
    const ctx = await startServer();
    try {
      const socket = connect(ctx.port, '127.0.0.1');
      await new Promise<void>((resolve) => socket.on('connect', resolve));
      const bad = new Uint8Array([0, 4, 0, 0, 0x01, 0x2c, 1, 3, 0, 0, 0, 1]);
      socket.write(Buffer.from(bad));
      expect(await waitClose(socket)).toBe(true);
    } finally {
      await ctx.server.stop();
      ctx.broker.stop();
    }
  });

  it('giới hạn kết nối: maxConnections 1 → kết nối thứ 2 bị đóng', async () => {
    const ctx = await startServer(baseConfig({ limits: { maxConnections: 1, idleTimeoutMs: 60000 } }));
    try {
      const s1 = connect(ctx.port, '127.0.0.1');
      await new Promise<void>((resolve) => s1.on('connect', resolve));
      const s2 = connect(ctx.port, '127.0.0.1');
      expect(await waitClose(s2)).toBe(true);
      expect(s1.destroyed).toBe(false);
      s1.destroy();
    } finally {
      await ctx.server.stop();
      ctx.broker.stop();
    }
  });

  it('idle timeout: không gửi gì → socket tự đóng', async () => {
    const ctx = await startServer(baseConfig({ limits: { maxConnections: 16, idleTimeoutMs: 50 } }));
    try {
      const socket = connect(ctx.port, '127.0.0.1');
      await new Promise<void>((resolve) => socket.on('connect', resolve));
      expect(await waitClose(socket, 3000)).toBe(true);
    } finally {
      await ctx.server.stop();
      ctx.broker.stop();
    }
  });

  it('getStats(): đếm request theo FC, exception, bytes, totalConnections', async () => {
    const ctx = await startServer();
    try {
      await modbus(ctx.port, 1, { kind: 'read', fc: 3, address: 0, quantity: 1 });
      await modbus(ctx.port, 1, { kind: 'read', fc: 3, address: 99, quantity: 1 });
      await modbus(ctx.port, 1, { kind: 'read', fc: 1, address: 0, quantity: 1 });
      const s = ctx.server.getStats();
      expect(s.requestsByFc[3]).toBe(2);
      expect(s.requestsByFc[1]).toBe(1);
      expect(s.exceptions).toBe(1);
      expect(s.bytesIn).toBeGreaterThan(0);
      expect(s.bytesOut).toBeGreaterThan(0);
      expect(s.totalConnections).toBe(3);
      expect(s.startedAtWallMs).toBeGreaterThan(0);
    } finally {
      await ctx.server.stop();
      ctx.broker.stop();
    }
  });

  it('port: 0 trước khi start, > 0 sau khi start; start() lại idempotent', async () => {
    const ctx = await startServer();
    try {
      expect(ctx.port).toBeGreaterThan(0);
      expect(ctx.server.listening).toBe(true);
      const portBefore = ctx.server.port;
      await ctx.server.start();
      expect(ctx.server.port).toBe(portBefore);
      expect(ctx.server.listening).toBe(true);
    } finally {
      await ctx.server.stop();
      await ctx.server.stop();
      ctx.broker.stop();
    }
    // Start lại sau stop: bind lại được (cổng mới do OS cấp).
    const port2 = ctx.server.port;
    expect(port2).toBe(0);
    await ctx.server.start();
    expect(ctx.server.port).toBeGreaterThan(0);
    await ctx.server.stop();
  });

  it('mapping sai serverId → ModbusServerError COM-E001', () => {
    const { broker } = makeBroker();
    const built = buildModbusMapping(broker.list(), baseConfig());
    if (!built.ok) throw new Error('fixture mapping lỗi');
    expect(
      () =>
        new ModbusTcpServer({
          broker,
          mapping: built.mapping,
          config: baseConfig({ id: 'other-server' }),
        }),
    ).toThrow(/không khớp cấu hình server 'other-server'/);
    broker.stop();
  });
});

describe('ModbusRequestHandler.handle — PDU rỗng gọi trực tiếp (P4.3)', () => {
  it('PDU rỗng + unitId đúng → khung exception [0x80, 3] (không phải null; qua TCP đường này không tới được)', () => {
    const { broker } = makeBroker();
    try {
      const built = buildModbusMapping(broker.list(), baseConfig());
      if (!built.ok) throw new Error('fixture mapping lỗi');
      const handler = new ModbusRequestHandler({ broker, mapping: built.mapping, config: baseConfig() });
      const frame = handler.handle(7, 1, new Uint8Array(0));
      expect(frame).not.toBeNull();
      expect([...(frame as Uint8Array).slice(7)]).toEqual([0x80, 3]);
      expect(handler.getStats().exceptions).toBe(1);
    } finally {
      broker.stop();
    }
  });

  it('PDU rỗng + unitId lạ → null (không có FC để trả exception)', () => {
    const { broker } = makeBroker();
    try {
      const built = buildModbusMapping(broker.list(), baseConfig());
      if (!built.ok) throw new Error('fixture mapping lỗi');
      const handler = new ModbusRequestHandler({ broker, mapping: built.mapping, config: baseConfig() });
      expect(handler.handle(7, 99, new Uint8Array(0))).toBeNull();
    } finally {
      broker.stop();
    }
  });
});
