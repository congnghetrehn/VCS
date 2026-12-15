// Test S7 server + mapping — @vcs/comms (M5 §7.6, §13.1: server ≥ 40).
// Fixture thật: TagBroker trên SimulationBundle (TagDB + Orchestrator +
// StubController introspectable cho M/DB), client S7 thật qua TCP.
// Mapping (controller PLC1):
//   I: DI_Start %I0.0 | AI_Temp %IW64 (=25) | Free_Int %IW66 (=100)
//   Q: DO_Run %Q0.0 (read-only) | AO_Speed %QW64 (DInt -70000, read-only)
//   M: M_Flag %M0.0 | M_Flag2 %M0.1 | M_Count %MW2 (DInt 70000) | M_Real %MD6 (1.5)
//   DB1: DB_Word DB1.DBW0 (=0x1234) | DB_Bit DB1.DBX2.0
import { describe, expect, it, afterEach } from 'vitest';
import { Socket } from 'node:net';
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
import {
  buildReadSzlRequest,
  buildReadVarRequest,
  buildSetupCommRequest,
  buildWriteVarRequest,
  parseConnectConfirm,
  parseCpuInfoSzl,
  parseCpuStateSzl,
  parseOrderCodeSzl,
  parseReadSzlResponse,
  parseReadVarResponse,
  parseSetupCommResponse,
  parseS7Header,
  parseWriteVarResponse,
  s7ReadItemBits,
  s7ReadItemBytes,
  S7_SZL_IDS,
  unwrapS7Frame,
  type S7WriteItem,
} from './codec.js';
import { buildS7Mapping } from './mapping.js';
import { S7RequestHandler, S7TcpServer, type S7ServerRuntimeConfig } from './server.js';
import { S7TcpClient } from './client.js';

/** Controller stub introspectable: M/DB sống trong map (như modbus/server.test.ts). */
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
    { name: 'DB_Word', type: 'Word', area: 'DB', address: 'DB1.DBW0', controller: 'PLC1' },
    { name: 'DB_Bit', type: 'Bool', area: 'DB', address: 'DB1.DBX2.0', controller: 'PLC1' },
    { name: 'Free_Int', type: 'Int', area: 'I', address: '%IW66', controller: 'PLC1', initial: 100 },
    { name: 'Str_Tag', type: 'String', area: 'M', address: '%MW100', controller: 'PLC1' },
  ];
}

function makeBroker(ds: TagDef[] = defs()): { broker: TagBroker; stub: StubController } {
  const clock = new ManualClock();
  const tags = new TagDB(
    ds.filter((d) => d.area === 'I' || d.area === 'Q'),
    clock,
  );
  const io = new TagDbIoBus(tags);
  const sim = new SimulationOrchestrator(tags, clock, io, { stepMs: 10, seed: 1 });
  const config: ProjectConfig = {
    schemaVersion: 1,
    name: 'S7 Server Fixture',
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
  stub.mem.set('DB_Word', 0x1234);
  stub.mem.set('DB_Bit', true);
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
  return { broker, stub };
}

function baseConfig(overrides: Partial<S7ServerRuntimeConfig> = {}): S7ServerRuntimeConfig {
  return {
    id: 's7-1',
    controller: 'PLC1',
    host: '127.0.0.1',
    port: 0,
    rackSlot: [[0, 1]],
    unmapped: 'store',
    limits: { maxConnections: 8, pduSize: 480 },
    ...overrides,
  };
}

function makeHandler(cfg: S7ServerRuntimeConfig = baseConfig(), ds: TagDef[] = defs()): {
  handler: S7RequestHandler;
  broker: TagBroker;
  stub: StubController;
} {
  const { broker, stub } = makeBroker(ds);
  const built = buildS7Mapping(broker.list(), cfg.id, cfg.controller);
  if (!built.ok) {
    throw new Error(`fixture mapping lỗi: ${built.diagnostics.map((d) => d.message).join('; ')}`);
  }
  return { handler: new S7RequestHandler({ broker, mapping: built.mapping, config: cfg }), broker, stub };
}

describe('buildS7Mapping', () => {
  it('dựng entry đúng địa chỉ thật + kích thước image', () => {
    const { broker } = makeBroker();
    const built = buildS7Mapping(broker.list(), 's7-1', 'PLC1');
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const m = built.mapping;
    expect(m.entries).toHaveLength(11); // 12 tag trừ String.
    expect(m.imageSizes.I).toBe(68); // Free_Int %IW66 + 2.
    expect(m.imageSizes.Q).toBe(68); // AO_Speed DInt %QW64 + 4.
    expect(m.imageSizes.M).toBe(10); // M_Real %MD6 + 4.
    expect(m.imageSizes.DB.get(1)).toBe(3); // DB_Bit DB1.DBX2.0 → byte 2 + 1.
    expect(m.skippedStrings).toEqual(['Str_Tag']);
  });

  it('String bị loại khỏi mapping (OQ-087)', () => {
    const { broker } = makeBroker();
    const built = buildS7Mapping(broker.list(), 's7-1', 'PLC1');
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.mapping.entries.some((e) => e.tag === 'Str_Tag')).toBe(false);
  });

  it("tag sym: bị loại khỏi mapping (ghi skippedSymbolic), mapping vẫn ok", () => {
    const { broker } = makeBroker();
    const built = buildS7Mapping(
      [...broker.list(), { name: 'SYM_Tag', type: 'Bool', area: 'M', address: 'sym:Motor1.Run', controller: 'PLC1', kind: null, owner: 'controller-memory', writable: false }],
      's7-1',
      'PLC1',
    );
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.mapping.skippedSymbolic).toEqual(['SYM_Tag']);
    expect(built.mapping.entries.some((e) => e.tag === 'SYM_Tag')).toBe(false);
  });

  it('hai tag chồng địa chỉ → COM-E011', () => {
    const { broker } = makeBroker([
      ...defs(),
      { name: 'Dup_Int', type: 'Int', area: 'I', address: '%IW64', controller: 'PLC1' },
    ]);
    const built = buildS7Mapping(broker.list(), 's7-1', 'PLC1');
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect(built.diagnostics.some((d) => d.code === 'COM-E011')).toBe(true);
  });

  it('hai Bool cùng byte khác bit → không chồng', () => {
    const { broker } = makeBroker();
    const built = buildS7Mapping(broker.list(), 's7-1', 'PLC1');
    expect(built.ok).toBe(true);
  });

  it('địa chỉ tag không parse được (%I0.8 — bit > 7) → COM-E001', () => {
    const { broker } = makeBroker([
      ...defs(),
      { name: 'Bad_Addr', type: 'Int', area: 'I', address: '%I0.8', controller: 'PLC1' },
    ]);
    const built = buildS7Mapping(broker.list(), 's7-1', 'PLC1');
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect(built.diagnostics.some((d) => d.code === 'COM-E001')).toBe(true);
  });

  it('controller khác → mapping rỗng', () => {
    const { broker } = makeBroker();
    const built = buildS7Mapping(broker.list(), 's7-1', 'PLC2');
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.mapping.entries).toHaveLength(0);
  });

  it("controller '*' → mọi tag", () => {
    const { broker } = makeBroker();
    const built = buildS7Mapping(broker.list(), 's7-1', '*');
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.mapping.entries).toHaveLength(11);
  });
});

describe('S7RequestHandler: Setup + Read', () => {
  it('Setup: PDU đàm phán = min(xin 960, giới hạn 480) = 480', () => {
    const { handler } = makeHandler();
    const resp = handler.handle(unwrapS7Frame(buildSetupCommRequest({ maxAmqCaller: 1, maxAmqCallee: 1, pduLength: 960 }, 1)) as Uint8Array);
    expect(resp).not.toBeNull();
    const parsed = parseSetupCommResponse(resp as Uint8Array);
    expect(parsed.pduLength).toBe(480);
    expect(parsed.pduRef).toBe(1);
  });

  it('đọc bit I0.0 (DI_Start=true) → 1 byte 0x01', () => {
    const { handler } = makeHandler();
    const req = buildReadVarRequest([s7ReadItemBits('I', 0, 0, 0, 1)], 2);
    const resp = handler.handle(unwrapS7Frame(req) as Uint8Array);
    const parsed = parseReadVarResponse(resp as Uint8Array, 1);
    expect(parsed.items[0]?.returnCode).toBe(0xff);
    expect([...(parsed.items[0]?.data ?? [])]).toEqual([0x01]);
  });

  it('đọc 8 bit I0.0..I0.7 → 1 byte 0x01 (chỉ bit 0 = 1)', () => {
    const { handler } = makeHandler();
    const req = buildReadVarRequest([s7ReadItemBits('I', 0, 0, 0, 8)], 3);
    const resp = handler.handle(unwrapS7Frame(req) as Uint8Array);
    const parsed = parseReadVarResponse(resp as Uint8Array, 1);
    expect([...(parsed.items[0]?.data ?? [])]).toEqual([0x01]);
  });

  it('đọc AI_Temp %IW64 = 25 → 00 19', () => {
    const { handler } = makeHandler();
    const req = buildReadVarRequest([s7ReadItemBytes('I', 0, 64, 2)], 4);
    const resp = handler.handle(unwrapS7Frame(req) as Uint8Array);
    const parsed = parseReadVarResponse(resp as Uint8Array, 1);
    expect([...(parsed.items[0]?.data ?? [])]).toEqual([0x00, 0x19]);
  });

  it('đọc M_Count DInt 70000 → 00 01 11 70', () => {
    const { handler } = makeHandler();
    const req = buildReadVarRequest([s7ReadItemBytes('M', 0, 2, 4)], 5);
    const resp = handler.handle(unwrapS7Frame(req) as Uint8Array);
    const parsed = parseReadVarResponse(resp as Uint8Array, 1);
    expect([...(parsed.items[0]?.data ?? [])]).toEqual([0x00, 0x01, 0x11, 0x70]);
  });

  it('đọc M_Real 1.5 → 3F C0 00 00', () => {
    const { handler } = makeHandler();
    const req = buildReadVarRequest([s7ReadItemBytes('M', 0, 6, 4)], 6);
    const resp = handler.handle(unwrapS7Frame(req) as Uint8Array);
    const parsed = parseReadVarResponse(resp as Uint8Array, 1);
    expect([...(parsed.items[0]?.data ?? [])]).toEqual([0x3f, 0xc0, 0x00, 0x00]);
  });

  it('đọc DB1.DBW0 = 0x1234', () => {
    const { handler } = makeHandler();
    const req = buildReadVarRequest([s7ReadItemBytes('DB', 1, 0, 2)], 7);
    const resp = handler.handle(unwrapS7Frame(req) as Uint8Array);
    const parsed = parseReadVarResponse(resp as Uint8Array, 1);
    expect([...(parsed.items[0]?.data ?? [])]).toEqual([0x12, 0x34]);
  });

  it('đọc DB không có tag (DB99) → 0x0A', () => {
    const { handler } = makeHandler();
    const req = buildReadVarRequest([s7ReadItemBytes('DB', 99, 0, 4)], 8);
    const resp = handler.handle(unwrapS7Frame(req) as Uint8Array);
    const parsed = parseReadVarResponse(resp as Uint8Array, 1);
    expect(parsed.items[0]?.returnCode).toBe(0x0a);
    expect(parsed.items[0]?.data.length).toBe(0);
  });

  it('đọc I ngoài image → 0, mã OK', () => {
    const { handler } = makeHandler();
    const req = buildReadVarRequest([s7ReadItemBytes('I', 0, 100, 4)], 9);
    const resp = handler.handle(unwrapS7Frame(req) as Uint8Array);
    const parsed = parseReadVarResponse(resp as Uint8Array, 1);
    expect(parsed.items[0]?.returnCode).toBe(0xff);
    expect([...(parsed.items[0]?.data ?? [])]).toEqual([0, 0, 0, 0]);
  });

  it('đọc 2 item (1 OK + 1 DB lạ) → mã từng item', () => {
    const { handler } = makeHandler();
    const req = buildReadVarRequest(
      [s7ReadItemBytes('DB', 1, 0, 2), s7ReadItemBytes('DB', 99, 0, 2)],
      10,
    );
    const resp = handler.handle(unwrapS7Frame(req) as Uint8Array);
    const parsed = parseReadVarResponse(resp as Uint8Array, 2);
    expect(parsed.items.map((i) => i.returnCode)).toEqual([0xff, 0x0a]);
  });

  it('đọc byte chứa 2 Bool: M0 = M_Flag(1) + M_Flag2(0) → 0x01', () => {
    const { handler } = makeHandler();
    const req = buildReadVarRequest([s7ReadItemBytes('M', 0, 0, 1)], 11);
    const resp = handler.handle(unwrapS7Frame(req) as Uint8Array);
    const parsed = parseReadVarResponse(resp as Uint8Array, 1);
    expect([...(parsed.items[0]?.data ?? [])]).toEqual([0x01]);
  });
});

describe('S7RequestHandler: Write (all-or-nothing)', () => {
  it('ghi M_Count = 70001 → 0xFF, stub đổi giá trị', () => {
    const { handler, stub } = makeHandler();
    const item: S7WriteItem = { ...s7ReadItemBytes('M', 0, 2, 4), data: new Uint8Array([0x00, 0x01, 0x11, 0x71]) };
    const resp = handler.handle(unwrapS7Frame(buildWriteVarRequest([item], 20)) as Uint8Array);
    expect(parseWriteVarResponse(resp as Uint8Array, 1)).toEqual({ pduRef: 20, returnCodes: [0xff] });
    expect(stub.mem.get('M_Count')).toBe(70001);
  });

  it('ghi 1 byte của M_Count (ghi một phần tag) → 0x05, giá trị không đổi', () => {
    const { handler, stub } = makeHandler();
    const item: S7WriteItem = { ...s7ReadItemBytes('M', 0, 2, 1), data: new Uint8Array([0x00]) };
    const resp = handler.handle(unwrapS7Frame(buildWriteVarRequest([item], 21)) as Uint8Array);
    expect(parseWriteVarResponse(resp as Uint8Array, 1)).toEqual({ pduRef: 21, returnCodes: [0x05] });
    expect(stub.mem.get('M_Count')).toBe(70000);
  });

  it('ghi tag read-only DO_Run → 0x03', () => {
    const { handler } = makeHandler();
    const item: S7WriteItem = { ...s7ReadItemBits('Q', 0, 0, 0, 1), data: new Uint8Array([0x00]) };
    const resp = handler.handle(unwrapS7Frame(buildWriteVarRequest([item], 22)) as Uint8Array);
    expect(parseWriteVarResponse(resp as Uint8Array, 1)).toEqual({ pduRef: 22, returnCodes: [0x03] });
  });

  it('ghi 2 item, item sau lỗi → CẢ HAI trả mã lỗi đầu tiên, không ghi gì', () => {
    const { handler, stub } = makeHandler();
    const ok: S7WriteItem = { ...s7ReadItemBytes('M', 0, 2, 4), data: new Uint8Array([0x00, 0x01, 0x11, 0x71]) };
    const bad: S7WriteItem = { ...s7ReadItemBytes('M', 0, 2, 1), data: new Uint8Array([0x00]) };
    const resp = handler.handle(unwrapS7Frame(buildWriteVarRequest([ok, bad], 23)) as Uint8Array);
    expect(parseWriteVarResponse(resp as Uint8Array, 2)).toEqual({ pduRef: 23, returnCodes: [0x05, 0x05] });
    expect(stub.mem.get('M_Count')).toBe(70000);
  });

  it('ghi bit M_Flag = false → 0xFF, stub đổi', () => {
    const { handler, stub } = makeHandler();
    const item: S7WriteItem = { ...s7ReadItemBits('M', 0, 0, 0, 1), data: new Uint8Array([0x00]) };
    const resp = handler.handle(unwrapS7Frame(buildWriteVarRequest([item], 24)) as Uint8Array);
    expect(parseWriteVarResponse(resp as Uint8Array, 1)).toEqual({ pduRef: 24, returnCodes: [0xff] });
    expect(stub.mem.get('M_Flag')).toBe(false);
  });

  it('ghi bit vào giữa tag Word → 0x05', () => {
    const { handler } = makeHandler();
    const item: S7WriteItem = { ...s7ReadItemBits('M', 0, 2, 3, 1), data: new Uint8Array([0x01]) };
    const resp = handler.handle(unwrapS7Frame(buildWriteVarRequest([item], 25)) as Uint8Array);
    expect(parseWriteVarResponse(resp as Uint8Array, 1)).toEqual({ pduRef: 25, returnCodes: [0x05] });
  });

  it("unmapped=store: ghi M100 → 0xFF, đọc lại ra giá trị đã ghi", () => {
    const { handler } = makeHandler();
    const item: S7WriteItem = { ...s7ReadItemBytes('M', 0, 100, 1), data: new Uint8Array([0xab]) };
    const wresp = handler.handle(unwrapS7Frame(buildWriteVarRequest([item], 26)) as Uint8Array);
    expect(parseWriteVarResponse(wresp as Uint8Array, 1)).toEqual({ pduRef: 26, returnCodes: [0xff] });
    const rresp = handler.handle(unwrapS7Frame(buildReadVarRequest([s7ReadItemBytes('M', 0, 100, 1)], 27)) as Uint8Array);
    expect([...(parseReadVarResponse(rresp as Uint8Array, 1).items[0]?.data ?? [])]).toEqual([0xab]);
  });

  it("unmapped=ignore: ghi M100 → 0xFF nhưng đọc lại ra 0", () => {
    const { handler } = makeHandler(baseConfig({ unmapped: 'ignore' }));
    const item: S7WriteItem = { ...s7ReadItemBytes('M', 0, 100, 1), data: new Uint8Array([0xab]) };
    const wresp = handler.handle(unwrapS7Frame(buildWriteVarRequest([item], 28)) as Uint8Array);
    expect(parseWriteVarResponse(wresp as Uint8Array, 1)).toEqual({ pduRef: 28, returnCodes: [0xff] });
    const rresp = handler.handle(unwrapS7Frame(buildReadVarRequest([s7ReadItemBytes('M', 0, 100, 1)], 29)) as Uint8Array);
    expect([...(parseReadVarResponse(rresp as Uint8Array, 1).items[0]?.data ?? [])]).toEqual([0x00]);
  });

  it("unmapped=error: ghi M100 → 0x0A", () => {
    const { handler } = makeHandler(baseConfig({ unmapped: 'error' }));
    const item: S7WriteItem = { ...s7ReadItemBytes('M', 0, 100, 1), data: new Uint8Array([0xab]) };
    const wresp = handler.handle(unwrapS7Frame(buildWriteVarRequest([item], 30)) as Uint8Array);
    expect(parseWriteVarResponse(wresp as Uint8Array, 1)).toEqual({ pduRef: 30, returnCodes: [0x0a] });
  });

  it("unmapped=store: ghi bit DB9.DBX0.0 (DB chưa có tag) → 0xFF, đọc lại ra 1", () => {
    // Hồi quy: trước đây ghi vào DB chưa tồn tại luôn trả 0x0A dù store —
    // làm hỏng writeInputsTo=db:N của adapter (P5.5).
    const { handler } = makeHandler();
    const item: S7WriteItem = { ...s7ReadItemBits('DB', 9, 0, 0, 1), data: new Uint8Array([0x01]) };
    const wresp = handler.handle(unwrapS7Frame(buildWriteVarRequest([item], 31)) as Uint8Array);
    expect(parseWriteVarResponse(wresp as Uint8Array, 1)).toEqual({ pduRef: 31, returnCodes: [0xff] });
    const rresp = handler.handle(unwrapS7Frame(buildReadVarRequest([s7ReadItemBytes('DB', 9, 0, 1)], 32)) as Uint8Array);
    expect([...(parseReadVarResponse(rresp as Uint8Array, 1).items[0]?.data ?? [])]).toEqual([0x01]);
  });

  it("unmapped=error: ghi bit DB9.DBX0.0 (DB chưa có tag) → 0x0A", () => {
    const { handler } = makeHandler(baseConfig({ unmapped: 'error' }));
    const item: S7WriteItem = { ...s7ReadItemBits('DB', 9, 0, 0, 1), data: new Uint8Array([0x01]) };
    const wresp = handler.handle(unwrapS7Frame(buildWriteVarRequest([item], 33)) as Uint8Array);
    expect(parseWriteVarResponse(wresp as Uint8Array, 1)).toEqual({ pduRef: 33, returnCodes: [0x0a] });
  });

  it('ghi DB1.DBW0 = 0x5678 → 0xFF, stub đổi', () => {
    const { handler, stub } = makeHandler();
    const item: S7WriteItem = { ...s7ReadItemBytes('DB', 1, 0, 2), data: new Uint8Array([0x56, 0x78]) };
    const resp = handler.handle(unwrapS7Frame(buildWriteVarRequest([item], 31)) as Uint8Array);
    expect(parseWriteVarResponse(resp as Uint8Array, 1)).toEqual({ pduRef: 31, returnCodes: [0xff] });
    expect(stub.mem.get('DB_Word')).toBe(0x5678);
  });

  it('ghi byte M0 = 0x02 → M_Flag=false, M_Flag2=true (2 Bool chung 1 byte)', () => {
    const { handler, stub } = makeHandler();
    const item: S7WriteItem = { ...s7ReadItemBytes('M', 0, 0, 1), data: new Uint8Array([0x02]) };
    const resp = handler.handle(unwrapS7Frame(buildWriteVarRequest([item], 32)) as Uint8Array);
    expect(parseWriteVarResponse(resp as Uint8Array, 1)).toEqual({ pduRef: 32, returnCodes: [0xff] });
    expect(stub.mem.get('M_Flag')).toBe(false);
    expect(stub.mem.get('M_Flag2')).toBe(true);
  });
});

describe('S7RequestHandler: SZL + lỗi', () => {
  it('SZL 0x001C: moduleTypeName VCS S7 Server, serial VCS-SIM-000001', () => {
    const { handler } = makeHandler();
    const req = buildReadSzlRequest(S7_SZL_IDS.COMPONENT_IDENTIFICATION, 0, 40);
    const resp = handler.handle(unwrapS7Frame(req) as Uint8Array);
    const parsed = parseReadSzlResponse(resp as Uint8Array);
    expect(parsed.szlId).toBe(0x001c);
    const info = parseCpuInfoSzl(parsed.data);
    expect(info.moduleTypeName).toBe('VCS S7 Server');
    expect(info.serialNumber).toBe('VCS-SIM-000001');
  });

  it('SZL 0x0011: order code VCS-S7-SIM-0001, firmware 0.1.0', () => {
    const { handler } = makeHandler();
    const req = buildReadSzlRequest(S7_SZL_IDS.MODULE_IDENTIFICATION, 0, 41);
    const resp = handler.handle(unwrapS7Frame(req) as Uint8Array);
    const parsed = parseReadSzlResponse(resp as Uint8Array);
    expect(parseOrderCodeSzl(parsed.data)).toEqual({ orderCode: 'VCS-S7-SIM-0001', v1: 0, v2: 1, v3: 0 });
  });

  it('SZL 0x0424: CPU state run', () => {
    const { handler } = makeHandler();
    const req = buildReadSzlRequest(S7_SZL_IDS.CPU_STATE, 0, 42);
    const resp = handler.handle(unwrapS7Frame(req) as Uint8Array);
    const parsed = parseReadSzlResponse(resp as Uint8Array);
    expect(parseCpuStateSzl(parsed.data)).toBe('run');
  });

  it('SZL không hỗ trợ (0x9999) → client parse ném lỗi', () => {
    const { handler } = makeHandler();
    const req = buildReadSzlRequest(0x9999, 0, 43);
    const resp = handler.handle(unwrapS7Frame(req) as Uint8Array);
    expect(() => parseReadSzlResponse(resp as Uint8Array)).toThrow();
  });

  it('function lạ → Ack err 0x81 0x04', () => {
    const { handler } = makeHandler();
    const pdu = new Uint8Array(12);
    pdu[0] = 0x32;
    pdu[1] = 0x01;
    pdu[4] = 0x00;
    pdu[5] = 0x2c;
    pdu[6] = 0x00;
    pdu[7] = 0x02;
    pdu[10] = 0x99;
    pdu[11] = 0x00;
    const resp = handler.handle(pdu);
    expect(resp).not.toBeNull();
    const h = parseS7Header(unwrapS7Frame(resp as Uint8Array) as Uint8Array);
    expect(h.rosctr).toBe(0x02);
    expect(h.errClass).toBe(0x81);
    expect(h.errCode).toBe(0x04);
  });

  it('PDU sai protocol ID → ném S7CodecError', () => {
    const { handler } = makeHandler();
    const pdu = new Uint8Array(12);
    pdu[0] = 0x31;
    expect(() => handler.handle(pdu)).toThrow();
  });
});

describe('S7TcpServer + S7TcpClient (TCP thật)', () => {
  let server: S7TcpServer | undefined;
  let client: S7TcpClient | undefined;
  afterEach(async () => {
    await client?.disconnect().catch(() => undefined);
    await server?.stop().catch(() => undefined);
    server = undefined;
    client = undefined;
  });

  async function start(cfg: S7ServerRuntimeConfig = baseConfig()): Promise<number> {
    const { broker } = makeBroker();
    const built = buildS7Mapping(broker.list(), cfg.id, cfg.controller);
    if (!built.ok) throw new Error('fixture mapping lỗi');
    server = new S7TcpServer({ broker, mapping: built.mapping, config: cfg });
    await server.start();
    return server.port;
  }

  it('CR thứ tự snap7 (C1, C2, C0) vẫn được chấp nhận + CC trả đúng (hồi quy P5.5)', async () => {
    const port = await start();
    const socket = new Socket();
    await new Promise<void>((resolve, reject) => {
      socket.once('error', reject);
      socket.connect(port, '127.0.0.1', () => { resolve(); });
    });
    // CR đúng như snap7 3.7.0 gửi: C1, C2 rồi C0 cuối.
    const cr = Buffer.from([
      0x03, 0x00, 0x00, 0x16, 0x11, 0xe0, 0x00, 0x00, 0x00, 0x01, 0x00,
      0xc1, 0x02, 0x01, 0x00, 0xc2, 0x02, 0x01, 0x01, 0xc0, 0x01, 0x0a,
    ]);
    const cc = await new Promise<Buffer>((resolve, reject) => {
      socket.once('data', (d: Buffer) => { resolve(d); });
      socket.once('error', reject);
      socket.write(cr);
    });
    expect(cc[5]).toBe(0xd0);
    expect(parseConnectConfirm(new Uint8Array(cc))).toEqual({ tpduSize: 1024 });
    socket.destroy();
  });

  it('client nối + đọc AI_Temp + ghi M_Count qua TCP', async () => {
    const port = await start();
    client = new S7TcpClient({ host: '127.0.0.1', port });
    await client.connect();
    expect(client.pduSize).toBe(480);
    const res = await client.readVar([s7ReadItemBytes('I', 0, 64, 2)]);
    expect([...(res[0]?.data ?? [])]).toEqual([0x00, 0x19]);
    const codes = await client.writeVar([
      { ...s7ReadItemBytes('M', 0, 2, 4), data: new Uint8Array([0x00, 0x01, 0x11, 0x72]) },
    ]);
    expect(codes).toEqual([0xff]);
    const res2 = await client.readVar([s7ReadItemBytes('M', 0, 2, 4)]);
    expect([...(res2[0]?.data ?? [])]).toEqual([0x00, 0x01, 0x11, 0x72]);
  });

  it('client getCpuInfo qua TCP', async () => {
    const port = await start();
    client = new S7TcpClient({ host: '127.0.0.1', port });
    await client.connect();
    const info = await client.getCpuInfo();
    expect(info.moduleTypeName).toBe('VCS S7 Server');
    expect(await client.getCpuState()).toBe('run');
  });

  it('TSAP sai (slot 3, server chỉ [0,1]) → connect lỗi CONNECTION', async () => {
    const port = await start();
    client = new S7TcpClient({ host: '127.0.0.1', port, rack: 0, slot: 3, timeoutMs: 500 });
    await expect(client.connect()).rejects.toMatchObject({ kind: 'CONNECTION' });
  });

  it('quá số kết nối (max 1) → client thứ hai lỗi CONNECTION', async () => {
    const port = await start(baseConfig({ limits: { maxConnections: 1, pduSize: 480 } }));
    const client1 = new S7TcpClient({ host: '127.0.0.1', port, timeoutMs: 500 });
    await client1.connect();
    client = new S7TcpClient({ host: '127.0.0.1', port, timeoutMs: 500 });
    await expect(client.connect()).rejects.toMatchObject({ kind: 'CONNECTION' });
    await client1.disconnect();
  });

  it('stop: server không còn lắng nghe', async () => {
    const port = await start();
    expect(port).toBeGreaterThan(0);
    await server?.stop();
    client = new S7TcpClient({ host: '127.0.0.1', port, timeoutMs: 300 });
    await expect(client.connect()).rejects.toMatchObject({ kind: 'CONNECTION' });
  });
});
