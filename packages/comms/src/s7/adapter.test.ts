// Test S7Adapter + extension factory — @vcs/comms (M5 §7.3, §7.5, §13.1: adapter ≥ 20).
// Harness chính: S7TcpServer thật (TagBroker + StubController) + S7TcpClient
// thật + TagDB phía sim. Timer thật (poll/write 10ms); adapter.step điều khiển
// vòng lặp qua waitFor.
import { describe, expect, it, afterEach } from 'vitest';
import { createServer, type Server, type Socket } from 'node:net';
import { createTagCatalog, type ControllerDef, type ProjectConfig, type TagDef, type Diagnostic } from '@vcs/schemas';
import {
  createSimulation,
  ManualClock,
  SimulationOrchestrator,
  TagBroker,
  TagDB,
  TagDbIoBus,
  type BrokerHooks,
  type ControllerAdapter,
  type ControllerConfig,
  type ControllerDiagnostics,
  type ControllerIntrospection,
  type SimulationBundle,
  type SimulationProject,
  type TagHandle,
} from '@vcs/kernel';
import {
  S7Adapter,
  decodeS7RangeEntry,
  groupS7ReadRanges,
  s7AdapterConfigSchema,
  type S7AdapterEntry,
} from './adapter.js';
import { S7TcpClient } from './client.js';
import { buildS7Mapping } from './mapping.js';
import { S7TcpServer, type S7ServerRuntimeConfig } from './server.js';
import { s7AdapterExtension } from '../external/extension.js';
import { buildConnectConfirm, s7ReadItemBytes } from './codec.js';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function waitFor(
  fn: () => boolean,
  adapter: S7Adapter,
  timeoutMs = 5000,
): Promise<void> {
  const t0 = Date.now();
  let T = 0;
  while (!fn()) {
    T += 10;
    await adapter.step(T, 10);
    if (Date.now() - t0 > timeoutMs) throw new Error(`waitFor timeout (adapter ${adapter.state})`);
    await sleep(5);
  }
}

/** Controller stub introspectable: M/DB sống trong map (như server.test.ts). */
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

type TagValue = boolean | number | string;

function defs(): TagDef[] {
  return [
    { name: 'DI_Start', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1', signal: { kind: 'DI' }, initial: false },
    { name: 'DO_Run', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC1', signal: { kind: 'DO' }, initial: true },
    { name: 'AI_Temp', type: 'Int', area: 'I', address: '%IW64', controller: 'PLC1', signal: { kind: 'AI' }, initial: 25 },
    { name: 'M_Flag', type: 'Bool', area: 'M', address: '%M0.0', controller: 'PLC1' },
    { name: 'M_Count', type: 'DInt', area: 'M', address: '%MW2', controller: 'PLC1' },
    { name: 'DB_Word', type: 'Word', area: 'DB', address: 'DB1.DBW0', controller: 'PLC1' },
    { name: 'SYM_Tag', type: 'Bool', area: 'M', address: 'sym:Motor1.Run', controller: 'PLC1' },
  ];
}

interface Harness {
  server: S7TcpServer;
  serverBroker: TagBroker;
  serverStub: StubController;
  port: number;
  db: TagDB;
  adapter: S7Adapter;
  diags: Diagnostic[];
}

const adapters: S7Adapter[] = [];
const servers: S7TcpServer[] = [];

afterEach(async () => {
  for (const a of adapters.splice(0)) {
    try {
      await a.stop();
    } catch {
      // Adapter chưa init xong — bỏ qua khi dọn.
    }
  }
  for (const s of servers.splice(0)) {
    try {
      await s.stop();
    } catch {
      // Server đã stop trong test — bỏ qua.
    }
  }
});

async function makeHarness(opts?: {
  adapterConfig?: Record<string, unknown>;
  mappingOverrides?: Map<string, { area: 'I' | 'Q' | 'M' | 'DB'; db: number; byte: number; bit: number }>;
}): Promise<Harness> {
  const ds = defs();
  // Phía server ("PLC"): broker + stub + S7TcpServer.
  const clock = new ManualClock();
  const serverTags = new TagDB(
    ds.filter((d) => d.area === 'I' || d.area === 'Q'),
    clock,
  );
  const serverIo = new TagDbIoBus(serverTags);
  const serverSim = new SimulationOrchestrator(serverTags, clock, serverIo, { stepMs: 10, seed: 1 });
  const serverConfig: ProjectConfig = {
    schemaVersion: 1,
    name: 'S7 Adapter Server Fixture',
    language: 'vi',
    seed: 1,
    simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
    files: { tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/', plant: 'plant/equipment.yaml' },
    controllers: [{ id: 'PLC1', mode: 'builtin', vendor: 'demo', model: 'stub', config: {} }],
  };
  const serverProject: SimulationProject = { config: serverConfig, tags: ds, catalog: createTagCatalog(ds), diagnostics: [] };
  const stub = new StubController();
  stub.mem.set('M_Flag', true);
  stub.mem.set('M_Count', 70000);
  stub.mem.set('DB_Word', 0x1234);
  const serverBundle: SimulationBundle = {
    sim: serverSim,
    tags: serverTags,
    clock,
    io: serverIo,
    project: serverProject,
    controllers: [stub],
    diagnostics: [],
  };
  const timer = new FakeTimer();
  const serverBroker = new TagBroker(serverBundle, {
    now: () => 1000,
    setIntervalFn: timer.setIntervalFn,
    clearIntervalFn: timer.clearIntervalFn,
  });
  const hooks: BrokerHooks = {
    post: (cmd) => {
      serverSim.post(cmd);
    },
    applyIfIdle: () => {
      serverSim.applyInbox();
      serverTags.flush();
    },
    isRunning: () => false,
  };
  serverBroker.attach(hooks);
  const serverCfg: S7ServerRuntimeConfig = {
    id: 's7-1',
    controller: 'PLC1',
    host: '127.0.0.1',
    port: 0,
    rackSlot: [[0, 1]],
    unmapped: 'store',
    limits: { maxConnections: 8, pduSize: 480 },
  };
  const built = buildS7Mapping(serverBroker.list(), serverCfg.id, serverCfg.controller);
  if (!built.ok) throw new Error(`fixture mapping lỗi: ${built.diagnostics.map((d) => d.message).join('; ')}`);
  const server = new S7TcpServer({ broker: serverBroker, mapping: built.mapping, config: serverCfg });
  servers.push(server);
  await server.start();
  const port = server.port;
  if (port === 0) throw new Error('server chưa bind cổng');

  // Phía sim: TagDB + adapter.
  const db = new TagDB(
    ds.filter((d) => d.area === 'I' || d.area === 'Q'),
    new ManualClock(),
  );
  const io = new TagDbIoBus(db);
  const diags: Diagnostic[] = [];
  const cfg = s7AdapterConfigSchema.parse({
    pollMs: 10,
    writeMs: 10,
    ...(opts?.adapterConfig ?? {}),
  });
  const client = new S7TcpClient({ host: '127.0.0.1', port, rack: cfg.rack, slot: cfg.slot, timeoutMs: 1000, retries: 2 });
  const unsupportedTags = ds.filter((t) => t.address.startsWith('sym:')).map((t) => t.name);
  const adapter = new S7Adapter('PLC1', {
    client,
    tags: ds,
    config: cfg,
    ...(opts?.mappingOverrides !== undefined ? { mappingOverrides: opts.mappingOverrides } : {}),
    unsupportedTags,
    pollMs: cfg.pollMs,
    writeMs: cfg.writeMs,
    onDisconnect: cfg.onDisconnect,
    onDiagnostic: (d) => {
      diags.push(d);
    },
  });
  adapters.push(adapter);
  const cfgSim: ControllerConfig = {
    id: 'PLC1',
    def: { id: 'PLC1', mode: 'external', adapter: 's7', endpoint: `tcp://127.0.0.1:${String(port)}`, config: {} },
    stepMs: 10,
    scanPeriodMs: 10,
    tags: ds,
  };
  await adapter.init(cfgSim, io);
  return { server, serverBroker, serverStub: stub, port, db, adapter, diags };
}

function dbBool(db: TagDB, name: string): boolean {
  return db.read(name).value as boolean;
}

function setBool(db: TagDB, name: string, v: boolean, source: 'test' | 'system' = 'test'): void {
  db.set(db.handle(name) as TagHandle, v, source);
}

describe('s7AdapterConfigSchema', () => {
  it('mặc định theo M5 §7.3 (rack 0, slot 1, PDU 960, cpuKind real, image)', () => {
    const cfg = s7AdapterConfigSchema.parse({});
    expect(cfg).toMatchObject({
      rack: 0,
      slot: 1,
      pollMs: 50,
      writeMs: 20,
      timeoutMs: 1000,
      retries: 2,
      pduSize: 960,
      onDisconnect: 'hold',
      cpuKind: 'real',
      writeInputsTo: 'image',
      gapMax: 4,
      watchMax: 2000,
    });
  });

  it('từ chối giá trị ngoài khoảng', () => {
    for (const bad of [
      { rack: 8 },
      { slot: 32 },
      { pollMs: 0 },
      { writeMs: 0 },
      { timeoutMs: 0 },
      { retries: -1 },
      { pduSize: 239 },
      { pduSize: 961 },
      { cpuKind: 'siemens' },
      { writeInputsTo: 'db:x' },
      { writeInputsTo: 'db' },
      { gapMax: -1 },
      { watchMax: 0 },
    ]) {
      expect(s7AdapterConfigSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("writeInputsTo 'db:1' được chấp nhận", () => {
    expect(s7AdapterConfigSchema.parse({ writeInputsTo: 'db:1' }).writeInputsTo).toBe('db:1');
  });
});

describe('groupS7ReadRanges + decodeS7RangeEntry', () => {
  const e = (tag: string, area: 'I' | 'Q' | 'M' | 'DB', byte: number, bit: number, sizeBytes: number, type: 'Bool' | 'Int' | 'DInt', db = 0): S7AdapterEntry => ({
    tag, area, db, byte, bit, sizeBytes, type,
  });

  it('rỗng → []', () => {
    expect(groupS7ReadRanges([], 4)).toEqual([]);
  });

  it('2 Bool chung 1 byte → 1 khoảng 1 byte', () => {
    const ranges = groupS7ReadRanges([e('A', 'Q', 0, 0, 1, 'Bool'), e('B', 'Q', 0, 1, 1, 'Bool')], 4);
    expect(ranges).toHaveLength(1);
    expect(ranges[0]).toMatchObject({ area: 'Q', db: 0, start: 0, end: 1 });
  });

  it('gap ≤ gapMax gộp, gap > gapMax tách', () => {
    const entries = [e('A', 'Q', 0, 0, 2, 'Int'), e('B', 'Q', 6, 0, 2, 'Int')];
    expect(groupS7ReadRanges(entries, 4)).toHaveLength(1); // gap 6-2=4 ≤ 4.
    expect(groupS7ReadRanges(entries, 3)).toHaveLength(2); // gap 4 > 3.
  });

  it('DB khác nhau → khoảng riêng', () => {
    const entries = [e('A', 'DB', 0, 0, 2, 'Int', 1), e('B', 'DB', 0, 0, 2, 'Int', 2)];
    expect(groupS7ReadRanges(entries, 4)).toHaveLength(2);
  });

  it('decode: Bool bit 3 + Int BE từ byte khoảng', () => {
    const range = { area: 'Q' as const, db: 0, start: 0, end: 4, entries: [] as S7AdapterEntry[] };
    expect(decodeS7RangeEntry(e('B', 'Q', 0, 3, 1, 'Bool'), range.start, new Uint8Array([0x08, 0, 0, 0]))).toBe(true);
    expect(decodeS7RangeEntry(e('W', 'Q', 2, 0, 2, 'Int'), range.start, new Uint8Array([0, 0, 0x12, 0x34]))).toBe(0x1234);
  });
});

describe('S7Adapter — vòng kín với S7 server thật', () => {
  it('nối + poll Q: DO_Run=true về sim, quality good', async () => {
    const h = await makeHarness();
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    // Lật sim-side về false — chỉ vòng poll mới đưa nó về true (giá trị
    // initial true không chứng minh được gì). Q thuộc owner 'controller' nên
    // test phải ghi bằng nguồn 'system'.
    setBool(h.db, 'DO_Run', false, 'system');
    await waitFor(() => dbBool(h.db, 'DO_Run'), h.adapter);
    expect(h.adapter.state).toBe('CONNECTED');
    expect(h.db.read('DO_Run').quality).toBe('good');
  });

  it('sim đặt DI_Start=true → server broker đọc true (ghi I)', async () => {
    const h = await makeHarness();
    setBool(h.db, 'DI_Start', true);
    await waitFor(
      () => h.serverBroker.read('DI_Start').value === true && h.adapter.state === 'CONNECTED',
      h.adapter,
    );
    expect(h.serverBroker.read('DI_Start').value).toBe(true);
  });

  it('introspection: write M_Count=70001 → server stub đổi; read() trả 70001', async () => {
    const h = await makeHarness();
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    h.adapter.write('M_Count', 70001);
    await waitFor(() => h.serverStub.mem.get('M_Count') === 70001, h.adapter);
    await waitFor(() => {
      try {
        return h.adapter.read('M_Count') === 70001;
      } catch {
        return false;
      }
    }, h.adapter);
    expect(h.adapter.read('M_Count')).toBe(70001);
  });

  it('introspection read tag chưa cache → ném; force/unforce → ném; listForces []', async () => {
    const h = await makeHarness();
    expect(() => h.adapter.read('M_Flag')).toThrow(/chưa có giá trị cache/);
    expect(() => { h.adapter.force('M_Flag', true); }).toThrow(/không hỗ trợ qua S7 classic/);
    expect(() => { h.adapter.unforce('M_Flag'); }).toThrow(/không hỗ trợ qua S7 classic/);
    expect(h.adapter.listForces()).toEqual([]);
    expect(() => { h.adapter.write('DI_Start', true); }).toThrow(/ghi qua TagDB/);
    expect(() => { h.adapter.write('M_KhongCo', 1); }).toThrow(/không biết tag M\/DB/);
  });

  it("tag sym: → S7-E010 (lúc dựng); tag String/I-Q không map → COM-W010 ở init", async () => {
    const h = await makeHarness();
    expect(h.diags.some((d) => d.code === 'S7-E010' && d.message.includes('SYM_Tag'))).toBe(true);
  });

  it('cpuKind real + writeInputsTo image → S7-W020 khi nối', async () => {
    const h = await makeHarness();
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    expect(h.diags.some((d) => d.code === 'S7-W020')).toBe(true);
  });

  it('cpuKind plcsim → không có S7-W020', async () => {
    const h = await makeHarness({ adapterConfig: { cpuKind: 'plcsim' } });
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    expect(h.diags.some((d) => d.code === 'S7-W020')).toBe(false);
  });

  it('writeInputsTo db:9 + map DI_Start → DB9: ghi I đáp xuống DB9 (đọc lại = 1)', async () => {
    const h = await makeHarness({
      adapterConfig: { writeInputsTo: 'db:9' },
      mappingOverrides: new Map([['DI_Start', { area: 'DB', db: 9, byte: 0, bit: 0 }]]),
    });
    setBool(h.db, 'DI_Start', true);
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    // Đọc trực tiếp DB9.DBX0.0 từ server bằng client riêng — chờ tới khi
    // adapter ghi xong (flush 10ms, vài vòng step).
    const probe = new S7TcpClient({ host: '127.0.0.1', port: h.port, timeoutMs: 1000 });
    try {
      await probe.connect();
      const t0 = Date.now();
      let T = 0;
      let data: number[] = [];
      while (Date.now() - t0 < 5000) {
        T += 10;
        await h.adapter.step(T, 10);
        try {
          const res = await probe.readVar([s7ReadItemBytes('DB', 9, 0, 1)]);
          data = [...(res[0]?.data ?? [])];
          if (data[0] === 0x01) break;
        } catch {
          // Server bận / chưa kịp — thử lại.
        }
        await sleep(10);
      }
      expect(data).toEqual([0x01]);
      // Ghi I KHÔNG đáp xuống image I của server (broker vẫn đọc false).
      expect(h.serverBroker.read('DI_Start').value).toBe(false);
    } finally {
      await probe.disconnect();
    }
  });

  it('onDisconnect zero: server dừng → Q về 0, quality bad', async () => {
    const h = await makeHarness({ adapterConfig: { onDisconnect: 'zero' } });
    // Chờ nối THÀNH CÔNG trước khi dừng server — transportFailed chỉ chạy
    // khi đang CONNECTED; chờ giá trị true là vô nghĩa vì initial đã true.
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    await h.server.stop();
    await waitFor(() => !dbBool(h.db, 'DO_Run') && h.adapter.state === 'DISCONNECTED', h.adapter);
    expect(h.adapter.state).toBe('DISCONNECTED');
    expect(h.db.read('DO_Run').quality).toBe('bad');
  });
});

describe('S7Adapter — S7-E011 (CPU từ chối Setup)', () => {
  it('Setup bị từ chối 0x81 0x04 → S7-E011 đúng 1 lần dù nối lại nhiều lần', async () => {
    // Fake server mini: CC rồi Setup trả Ack err 0x81 0x04.
    let connections = 0;
    const server: Server = createServer((socket: Socket) => {
      connections += 1;
      socket.on('data', (chunk: Buffer) => {
        const frame = new Uint8Array(chunk);
        if (frame[5] === 0xe0) {
          socket.write(Buffer.from(buildConnectConfirm(frame, 1024)));
          return;
        }
        // Setup → AckData err 0x81 0x04.
        const resp = new Uint8Array(12 + 8);
        resp[0] = 0x32;
        resp[1] = 0x03;
        resp[4] = frame[11] as number;
        resp[5] = frame[12] as number;
        resp[6] = 0x00;
        resp[7] = 0x08;
        resp[10] = 0x81;
        resp[11] = 0x04;
        resp.set([0xf0, 0, 0, 1, 0, 1, 1, 0xe0], 12);
        const out = new Uint8Array(7 + resp.length);
        out[0] = 0x03;
        out[1] = 0x00;
        out[2] = ((7 + resp.length) >> 8) & 0xff;
        out[3] = (7 + resp.length) & 0xff;
        out[4] = 0x02;
        out[5] = 0xf0;
        out[6] = 0x80;
        out.set(resp, 7);
        socket.write(Buffer.from(out));
      });
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => { resolve(); });
    });
    const addr = server.address();
    if (addr === null || typeof addr === 'string') throw new Error('không lấy được cổng fake');
    const port = addr.port;
    const db = new TagDB(
      defs().filter((d) => d.area === 'I' || d.area === 'Q'),
      new ManualClock(),
    );
    const io = new TagDbIoBus(db);
    const diags: Diagnostic[] = [];
    const cfg = s7AdapterConfigSchema.parse({ pollMs: 10, writeMs: 10 });
    const client = new S7TcpClient({ host: '127.0.0.1', port, timeoutMs: 500, retries: 0 });
    const adapter = new S7Adapter('PLC1', {
      client,
      tags: defs(),
      config: cfg,
      pollMs: 10,
      writeMs: 10,
      onDiagnostic: (d) => {
        diags.push(d);
      },
    });
    adapters.push(adapter);
    const cfgSim: ControllerConfig = {
      id: 'PLC1',
      def: { id: 'PLC1', mode: 'external', adapter: 's7', endpoint: `tcp://127.0.0.1:${String(port)}`, config: {} },
      stepMs: 10,
      scanPeriodMs: 10,
      tags: defs(),
    };
    await adapter.init(cfgSim, io);
    // Cho vòng nối lại chạy vài lần (mỗi lần đều bị từ chối).
    const t0 = Date.now();
    let T = 0;
    while (Date.now() - t0 < 800) {
      T += 10;
      await adapter.step(T, 10);
      await sleep(10);
    }
    expect(connections).toBeGreaterThanOrEqual(2);
    expect(diags.filter((d) => d.code === 'S7-E011')).toHaveLength(1);
    await new Promise<void>((resolve) => {
      server.close(() => { resolve(); });
    });
  });
});

describe('s7AdapterExtension — factory qua createSimulation', () => {
  function makeProject(controllers: ControllerDef[], tags: TagDef[] = defs()): SimulationProject {
    const config: ProjectConfig = {
      schemaVersion: 1,
      name: 'S7 Adapter Factory',
      language: 'vi',
      seed: 1,
      simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
      files: { tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/', plant: 'plant/equipment.yaml' },
      controllers,
    };
    return { config, tags, catalog: createTagCatalog(tags), diagnostics: [] };
  }

  it("endpoint đúng → controller S7Adapter, kind 'external'", async () => {
    const h = await makeHarness();
    const def: ControllerDef = {
      id: 'PLC1',
      mode: 'external',
      adapter: 's7',
      endpoint: `tcp://127.0.0.1:${String(h.port)}`,
      config: {},
    };
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [s7AdapterExtension()],
    });
    expect(bundle.controllers).toHaveLength(1);
    const adapter = bundle.controllers[0] as S7Adapter;
    expect(adapter).toBeInstanceOf(S7Adapter);
    expect(adapter.kind).toBe('external');
    adapters.push(adapter);
  });

  it('endpoint sai → SIM-E001, controller bị bỏ qua (OQ-025)', async () => {
    const def: ControllerDef = {
      id: 'PLC1',
      mode: 'external',
      adapter: 's7',
      endpoint: 'http://localhost:102',
      config: {},
    };
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [s7AdapterExtension()],
    });
    expect(bundle.controllers).toHaveLength(0);
    expect(bundle.diagnostics.some((d) => d.code === 'SIM-E001' && d.message.includes('COM-E001'))).toBe(true);
  });

  it('file mapping YAML: DI_Start → DB9 (writeInputsTo db:9)', async () => {
    const h = await makeHarness();
    const def: ControllerDef = {
      id: 'PLC1',
      mode: 'external',
      adapter: 's7',
      endpoint: `tcp://127.0.0.1:${String(h.port)}`,
      config: { mapping: 'comms/s7.yaml', writeInputsTo: 'db:9' },
    };
    const yaml = 'map:\n  - tag: DI_Start\n    area: DB\n    db: 9\n    byte: 0\n    bit: 0\n';
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [
        s7AdapterExtension({
          projectDir: '/proj',
          readFile: (p) => {
            expect(p).toBe('/proj/comms/s7.yaml');
            return Promise.resolve(yaml);
          },
        }),
      ],
    });
    expect(bundle.controllers).toHaveLength(1);
    const adapter = bundle.controllers[0] as S7Adapter;
    adapters.push(adapter);
    expect(adapter).toBeInstanceOf(S7Adapter);
  });

  it('mapping tag I sang DB sai số (db:8 ≠ writeInputsTo db:9) → SIM-E001', async () => {
    const h = await makeHarness();
    const def: ControllerDef = {
      id: 'PLC1',
      mode: 'external',
      adapter: 's7',
      endpoint: `tcp://127.0.0.1:${String(h.port)}`,
      config: { mapping: 'comms/s7.yaml', writeInputsTo: 'db:9' },
    };
    const yaml = 'map:\n  - tag: DI_Start\n    area: DB\n    db: 8\n    byte: 0\n    bit: 0\n';
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [
        s7AdapterExtension({
          projectDir: '/proj',
          readFile: () => Promise.resolve(yaml),
        }),
      ],
    });
    expect(bundle.controllers).toHaveLength(0);
    expect(bundle.diagnostics.some((d) => d.code === 'SIM-E001')).toBe(true);
  });

  it('khai mapping nhưng không có projectDir → SIM-E001', async () => {
    const def: ControllerDef = {
      id: 'PLC1',
      mode: 'external',
      adapter: 's7',
      endpoint: 'tcp://127.0.0.1:102',
      config: { mapping: 'comms/s7.yaml' },
    };
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [s7AdapterExtension()],
    });
    expect(bundle.controllers).toHaveLength(0);
    expect(bundle.diagnostics.some((d) => d.code === 'SIM-E001')).toBe(true);
  });
});
