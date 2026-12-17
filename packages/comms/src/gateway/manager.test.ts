// Test GatewayManager — @vcs/comms (M4 §5.3 + §10.1, P4.6).
// parseCommsFile, sửa map tại chỗ, vòng đời gateway + cô lập lỗi,
// mapping/export, verbose log, adapter ngoài.
import { connect, type Socket } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createTagCatalog, type Diagnostic, type ProjectConfig, type TagDef, type TagValue } from '@vcs/schemas';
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
import { encodeRequest, FrameParser } from '../modbus/codec.js';
import { defaultModbusServerConfig, type ModbusServerConfig } from '../modbus/config.js';
import { defaultOpcUaServerConfig } from '../opcua/config.js';
import { pkiPaths } from '../opcua/pki.js';
import { ExternalAdapterBase } from '../external/adapter.js';
import { S7TcpClient } from '../s7/client.js';
import { s7ReadItemBits } from '../s7/codec.js';
import { RingLog } from './log.js';
import {
  GatewayManager,
  parseCommsFile,
  upsertModbusMapInYaml,
  upsertOpcuaOverrideInYaml,
  type CommsFile,
  type GatewayContext,
  type S7ServerConfig,
} from './manager.js';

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

class StubAdapter extends ExternalAdapterBase {
  protected async connectTransport(): Promise<void> {}
  protected async disconnectTransport(): Promise<void> {}
  protected async pollOnce(): Promise<void> {}
  protected async flushOnce(): Promise<void> {}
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

function makeCtx(ds: TagDef[] = defs()): { broker: TagBroker; bundle: SimulationBundle } {
  const clock = new ManualClock();
  const tags = new TagDB(
    ds.filter((d) => d.area === 'I' || d.area === 'Q'),
    clock,
  );
  const io = new TagDbIoBus(tags);
  const sim = new SimulationOrchestrator(tags, clock, io, { stepMs: 10, seed: 1 });
  const config: ProjectConfig = {
    schemaVersion: 1,
    name: 'Gateway Manager Fixture',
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
  return { broker, bundle };
}

/** FS trong bộ nhớ, key đường dẫn posix (manager dùng posix.join). */
function memFs(initial: Record<string, string> = {}) {
  const files = new Map<string, string>(Object.entries(initial));
  const readFile = (p: string): Promise<string> => {
    const v = files.get(p);
    if (v === undefined) {
      const e = new Error(`ENOENT: no such file or directory, open '${p}'`) as NodeJS.ErrnoException;
      e.code = 'ENOENT';
      return Promise.reject(e);
    }
    return Promise.resolve(v);
  };
  const writeFile = (p: string, c: string): Promise<void> => {
    files.set(p, c);
    return Promise.resolve();
  };
  return { files, readFile, writeFile };
}

function modbusCfg(id = 'modbus1', overrides: Partial<ModbusServerConfig> = {}): ModbusServerConfig {
  return { ...defaultModbusServerConfig(id, 'PLC1'), port: 0, ...overrides };
}

function s7Cfg(id = 's7-1', overrides: Partial<S7ServerConfig> = {}): S7ServerConfig {
  return {
    id,
    controller: 'PLC1',
    enabled: true,
    host: '127.0.0.1',
    port: 0,
    rackSlot: [[0, 1] as [number, number]],
    unmapped: 'store',
    limits: { maxConnections: 8, pduSize: 480 },
    ...overrides,
  };
}

function commsFile(
  modbus: ModbusServerConfig[] = [modbusCfg()],
  opcua: ReturnType<typeof defaultOpcUaServerConfig>[] = [],
  s7: S7ServerConfig[] = [],
): CommsFile {
  return { modbusServers: modbus, opcuaServers: opcua, s7Servers: s7 };
}

interface ManagerHarness {
  mgr: GatewayManager;
  log: RingLog;
  diagnostics: Diagnostic[];
  files: Map<string, string>;
  projectDir: string;
  tmpRoot: string;
  bundle: SimulationBundle;
  broker: TagBroker;
}

async function makeManager(
  file: CommsFile,
  opts: { seedFiles?: Record<string, string>; tagDefs?: TagDef[] } = {},
): Promise<ManagerHarness> {
  const { broker, bundle } = makeCtx(opts.tagDefs);
  const tmpRoot = await mkdtemp(join(tmpdir(), 'p46-mgr-'));
  const projectDir = tmpRoot.replaceAll('\\', '/');
  const fs = memFs(opts.seedFiles);
  const log = new RingLog();
  const diagnostics: Diagnostic[] = [];
  const ctx: GatewayContext = {
    broker,
    bundle,
    log,
    pki: pkiPaths(join(tmpRoot, '.vcs', 'pki')),
    projectDir,
    commsPath: 'comms/comms.yaml',
    tagDefs: opts.tagDefs ?? defs(),
    projectHasErrorDiagnostics: false,
    emitDiagnostic: (d) => diagnostics.push(d),
    readFile: fs.readFile,
    writeFile: fs.writeFile,
  };
  const mgr = await GatewayManager.create(file, ctx);
  return { mgr, log, diagnostics, files: fs.files, projectDir, tmpRoot, bundle, broker };
}

// Test gateway mạng thật (OPC UA start/restart + PKI, Modbus cổng bị
// chiếm) đo 2,9–4,6 s/test khi chạy song song 3 file trên VM 1,5 CPU
// (2026-12-17) — trần mặc định 5 s của Vitest nằm trong dải đo thật nên
// updateMapping OPC UA đỏ theo tải (họ OQ-055). Trần 30 s chỉ là giới
// hạn treo; mọi await vẫn phải hoàn thành và assert giữ nguyên.
const NETWORK_TEST_TIMEOUT_MS = 30_000;

const managers: GatewayManager[] = [];
const tmpRoots: string[] = [];

afterEach(async () => {
  for (const m of managers.splice(0)) {
    await m.stopAll();
  }
  for (const d of tmpRoots.splice(0)) {
    await rm(d, { recursive: true, force: true });
  }
});

function track(h: ManagerHarness): Promise<ManagerHarness> {
  managers.push(h.mgr);
  tmpRoots.push(h.tmpRoot);
  return Promise.resolve(h);
}

/** Client thô: gửi 1 khung FC3, đợi phản hồi. */
function rawFc3(port: number): Promise<{ pdu: Uint8Array | undefined; timedOut: boolean; socket: Socket }> {
  return new Promise((resolve) => {
    const parser = new FrameParser();
    const socket = connect(port, '127.0.0.1');
    const timer = setTimeout(() => {
      socket.destroy();
      resolve({ pdu: undefined, timedOut: true, socket });
    }, 10_000);
    socket.on('data', (chunk: Buffer) => {
      const r = parser.push(new Uint8Array(chunk));
      if (r.frames.length > 0) {
        clearTimeout(timer);
        resolve({ pdu: r.frames[0] as Uint8Array, timedOut: false, socket });
      }
    });
    socket.on('connect', () => {
      socket.write(Buffer.from(encodeRequest(1, 1, { kind: 'read', fc: 3, address: 0, quantity: 1 })));
    });
  });
}

describe('parseCommsFile', () => {
  it('parse file hợp lệ: cả Modbus + OPC UA, mặc định được áp', () => {
    const r = parseCommsFile(
      [
        'modbusServers:',
        '  - id: mb1',
        '    controller: PLC1',
        '    port: 1502',
        'opcuaServers:',
        '  - id: ua1',
        '    controller: PLC1',
        '    port: 4840',
        '',
      ].join('\n'),
      'comms/comms.yaml',
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.file.modbusServers[0]?.enabled).toBe(true);
    expect(r.file.modbusServers[0]?.unitIds).toEqual([1]);
    expect(r.file.opcuaServers[0]?.security.policies).toEqual(['None']);
  });

  it('YAML hỏng → COM-E001', () => {
    const r = parseCommsFile('modbusServers: [', 'comms/comms.yaml');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.diagnostics[0]?.code).toBe('COM-E001');
  });

  it('sai schema (port vượt) → COM-E001', () => {
    const r = parseCommsFile('modbusServers:\n  - id: mb1\n    controller: PLC1\n    port: 99999\n', 'comms/comms.yaml');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.diagnostics[0]?.code).toBe('COM-E001');
  });

  it('trùng id giữa hai server → COM-E001', () => {
    const r = parseCommsFile(
      'modbusServers:\n  - id: dup\n    controller: PLC1\nopcuaServers:\n  - id: dup\n    controller: PLC1\n',
      'comms/comms.yaml',
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.diagnostics.some((d) => d.message.includes("trùng id"))).toBe(true);
  });

  it('trùng (host, port) → COM-E001', () => {
    const r = parseCommsFile(
      'modbusServers:\n  - id: mb1\n    controller: PLC1\n    port: 1502\n  - id: mb2\n    controller: PLC1\n    port: 1502\n',
      'comms/comms.yaml',
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.diagnostics.some((d) => d.message.includes('trùng cổng'))).toBe(true);
  });

  it('hai server cùng port 0 (OS cấp) không tính là trùng cổng', () => {
    const r = parseCommsFile(
      'modbusServers:\n  - id: mb1\n    controller: PLC1\n    port: 0\nopcuaServers:\n  - id: ua1\n    controller: PLC1\n    port: 0\n',
      'comms/comms.yaml',
    );
    expect(r.ok).toBe(true);
  });

  // S7 server thật (M5 §7.6, P5.5): parse + mặc định + kiểm trùng.
  it('s7Servers hợp lệ: mặc định host 127.0.0.1, port 102, rackSlot [[0,1]], store', () => {
    const r = parseCommsFile('s7Servers:\n  - id: s7-1\n', 'comms/comms.yaml');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.file.s7Servers).toEqual([
      {
        id: 's7-1',
        controller: '*',
        enabled: true,
        host: '127.0.0.1',
        port: 102,
        rackSlot: [[0, 1]],
        unmapped: 'store',
        limits: { maxConnections: 8, pduSize: 480 },
      },
    ]);
    expect(r.file.modbusServers).toEqual([]);
    expect(r.file.opcuaServers).toEqual([]);
  });

  it('trùng id giữa s7 và Modbus → COM-E001', () => {
    const r = parseCommsFile(
      'modbusServers:\n  - id: dup\n    controller: PLC1\ns7Servers:\n  - id: dup\n',
      'comms/comms.yaml',
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.diagnostics.some((d) => d.message.includes('trùng id'))).toBe(true);
  });

  it('trùng (host, port) giữa hai s7 → COM-E001; port 0 không tính trùng', () => {
    const dup = parseCommsFile(
      's7Servers:\n  - id: s7-1\n    port: 102\n  - id: s7-2\n    port: 102\n',
      'comms/comms.yaml',
    );
    expect(dup.ok).toBe(false);
    if (dup.ok) return;
    expect(dup.diagnostics.some((d) => d.message.includes('trùng cổng'))).toBe(true);
    const zero = parseCommsFile(
      's7Servers:\n  - id: s7-1\n    port: 0\n  - id: s7-2\n    port: 0\n',
      'comms/comms.yaml',
    );
    expect(zero.ok).toBe(true);
  });
});

describe('upsertModbusMapInYaml / upsertOpcuaOverrideInYaml', () => {
  it('thêm dòng map mới, giữ nguyên comment + dòng cũ', () => {
    const src = '# comment giữ lại\nmodbusServers:\n  - id: mb1\n    controller: PLC1\n    map:\n      - tag: DI_Start\n        table: discrete\n        address: 0\n';
    const out = upsertModbusMapInYaml(src, 'mb1', { tag: 'Free_Int', table: 'input', address: 1 });
    expect(typeof out).toBe('string');
    if (typeof out !== 'string') return;
    expect(out).toContain('# comment giữ lại');
    expect(out).toContain('Free_Int');
    expect(out).toContain('DI_Start');
  });

  it('cập nhật dòng có sẵn + xóa dòng', () => {
    const src = 'modbusServers:\n  - id: mb1\n    controller: PLC1\n    map:\n      - tag: Free_Int\n        table: input\n        address: 1\n      - tag: M_Flag\n        table: coil\n        address: 1\n';
    const updated = upsertModbusMapInYaml(src, 'mb1', { tag: 'Free_Int', table: 'holding', address: 6 });
    expect(typeof updated).toBe('string');
    if (typeof updated !== 'string') return;
    expect(updated).toContain('holding');
    expect(updated).toContain('address: 6');
    const removed = upsertModbusMapInYaml(updated, 'mb1', { tag: 'M_Flag', remove: true });
    expect(typeof removed).toBe('string');
    if (typeof removed !== 'string') return;
    expect(removed).not.toContain('M_Flag');
    expect(removed).toContain('Free_Int');
  });

  it('server không tồn tại → error', () => {
    const out = upsertModbusMapInYaml('modbusServers: []\n', 'nope', { tag: 'X', table: 'coil', address: 0 });
    expect(typeof out).not.toBe('string');
  });

  it('overrides OPC UA: tạo mới từ file rỗng, cập nhật, xóa', () => {
    const created = upsertOpcuaOverrideInYaml('', { tag: 'DI_Start', nodeId: 'ns=3;s=PLC1/Inputs/DI_Start' });
    expect(created).toContain('DI_Start');
    const updated = upsertOpcuaOverrideInYaml(created, { tag: 'DI_Start', nodeId: 'ns=3;s=PLC1/Inputs/DI_Start2' });
    expect(updated).toContain('DI_Start2');
    const removed = upsertOpcuaOverrideInYaml(updated, { tag: 'DI_Start', remove: true });
    expect(removed).not.toContain('DI_Start');
  });
});

describe('GatewayManager vòng đời', { timeout: NETWORK_TEST_TIMEOUT_MS }, () => {
  it('list() ban đầu: 1 Modbus stopped; startAll → running; stopAll → stopped', async () => {
    const h = await track(await makeManager(commsFile()));
    expect(h.mgr.list().gateways).toHaveLength(1);
    expect(h.mgr.list().gateways[0]?.state).toBe('stopped');
    const started = await h.mgr.startAll();
    expect(started).toEqual([{ id: 'modbus1', ok: true }]);
    expect(h.mgr.list().gateways[0]?.state).toBe('running');
    expect(h.mgr.list().gateways[0]?.endpoints[0]).toMatch(/^tcp:\/\/127\.0\.0\.1:\d+$/);
    await h.mgr.stopAll();
    expect(h.mgr.list().gateways[0]?.state).toBe('stopped');
  });

  it('start/stop từng gateway; id lạ → COM-E001', async () => {
    const h = await track(await makeManager(commsFile()));
    expect(await h.mgr.start('modbus1')).toEqual({ ok: true });
    expect(h.mgr.list().gateways[0]?.state).toBe('running');
    expect(await h.mgr.stop('modbus1')).toEqual({ ok: true });
    expect(await h.mgr.start('khong-co')).toEqual({
      ok: false,
      code: 'COM-E001',
      message: `không có gateway id 'khong-co'`,
    });
  });

  it('server disabled không tự chạy ở startAll nhưng start tay được', async () => {
    const h = await track(await makeManager(commsFile([modbusCfg('modbus1', { enabled: false })])));
    const started = await h.mgr.startAll();
    expect(started).toEqual([]);
    expect(h.mgr.list().gateways[0]?.state).toBe('stopped');
    expect(await h.mgr.start('modbus1')).toEqual({ ok: true });
  });

  it('cổng bị chiếm: gateway lỗi COM-E002, gateway khác vẫn chạy (cô lập lỗi)', async () => {
    const h1 = await track(await makeManager(commsFile([modbusCfg('mb-a')])));
    await h1.mgr.startAll();
    const port = Number(h1.mgr.list().gateways[0]?.endpoints[0]?.split(':').at(-1));
    expect(port).toBeGreaterThan(0);
    const h2 = await track(
      await makeManager(
        commsFile(
          [modbusCfg('mb-b', { port })],
          [{ ...defaultOpcUaServerConfig('ua-b', 'PLC1'), port: 0 }],
        ),
      ),
    );
    const results = await h2.mgr.startAll();
    const byId = new Map(results.map((r) => [r.id, r]));
    expect(byId.get('mb-b')?.ok).toBe(false);
    expect(byId.get('mb-b')?.code).toBe('COM-E002');
    expect(byId.get('ua-b')?.ok).toBe(true);
    expect(h2.mgr.list().gateways.find((g) => g.id === 'mb-b')?.state).toBe('error');
    expect(h2.mgr.list().gateways.find((g) => g.id === 'ua-b')?.state).toBe('running');
    expect(h2.diagnostics.some((d) => d.code === 'COM-E002')).toBe(true);
  });

  it('controller không tồn tại → gateway error, gateway khác vẫn chạy', async () => {
    const h = await track(
      await makeManager(commsFile([modbusCfg('mb-ok'), modbusCfg('mb-x', { controller: 'PLC_KHONG_CO' })])),
    );
    const started = await h.mgr.startAll();
    expect(started.find((r) => r.id === 'mb-ok')?.ok).toBe(true);
    expect(started.find((r) => r.id === 'mb-x')?.ok).toBe(false);
    expect(h.mgr.list().gateways.find((g) => g.id === 'mb-x')?.state).toBe('error');
    expect(h.diagnostics.some((d) => d.code === 'COM-E001' && d.message.includes('PLC_KHONG_CO'))).toBe(true);
  });

  // S7 server thật (M5 §7.6, P5.5): gateway chạy, client S7 đọc được,
  // mapping rows kind 's7', gateway khác vẫn chạy.
  it('s7Servers → S7 gateway thật: start + list + mapping + client S7 đọc M_Flag', async () => {
    const h = await track(await makeManager(commsFile([modbusCfg('mb-ok')], [], [s7Cfg()])));
    const s7 = h.mgr.list().gateways.find((g) => g.id === 's7-1');
    expect(s7?.kind).toBe('s7-server');
    expect(s7?.state).toBe('stopped');
    expect(s7?.configSummary).toEqual({
      kind: 's7-server',
      host: '127.0.0.1',
      port: 0,
      controller: 'PLC1',
      rackSlot: [[0, 1]],
      unmapped: 'store',
    });
    const started = await h.mgr.startAll();
    expect(started.find((r) => r.id === 'mb-ok')?.ok).toBe(true);
    expect(started.find((r) => r.id === 's7-1')?.ok).toBe(true);
    expect(h.mgr.list().gateways.find((g) => g.id === 's7-1')?.state).toBe('running');
    const m = h.mgr.mapping('s7-1');
    expect(m?.kind).toBe('s7-server');
    const rows = (m?.rows ?? []).filter((r) => r.kind === 's7');
    expect(rows.map((r) => r.tag)).toContain('DI_Start');
    expect(rows.find((r) => r.tag === 'DI_Start')).toMatchObject({
      address: '%I0.0',
      area: 'I',
      access: 'read/write',
    });
    const csv = h.mgr.exportCsv('s7-1');
    expect(csv?.filename).toBe('s7-s7-1.generated.csv');
    expect(csv?.csv).toContain('address,area,db,byte,bit,tag,type,access,controller');
    expect(csv?.csv).toContain('%I0.0,I,0,0,0,DI_Start,Bool,read/write,PLC1');
    const port = Number(h.mgr.list().gateways.find((g) => g.id === 's7-1')?.endpoints[0]?.split(':').at(-1));
    expect(port).toBeGreaterThan(0);
    const client = new S7TcpClient({ host: '127.0.0.1', port, timeoutMs: 1000 });
    try {
      await client.connect();
      const res = await client.readVar([s7ReadItemBits('M', 0, 0, 0, 1)]);
      expect([...(res[0]?.data ?? [])]).toEqual([0x01]); // M_Flag stub=true.
      expect(h.mgr.list().gateways.find((g) => g.id === 's7-1')?.stats.reads).toBeGreaterThanOrEqual(1);
    } finally {
      await client.disconnect();
    }
  });

  it('S7 controller không tồn tại → gateway error, gateway khác vẫn chạy', async () => {
    const h = await track(
      await makeManager(commsFile([modbusCfg('mb-ok')], [], [s7Cfg('s7-x', { controller: 'PLC_KHONG_CO' })])),
    );
    const started = await h.mgr.startAll();
    expect(started.find((r) => r.id === 'mb-ok')?.ok).toBe(true);
    expect(started.find((r) => r.id === 's7-x')).toMatchObject({ ok: false, code: 'COM-E001' });
    expect(h.mgr.list().gateways.find((g) => g.id === 's7-x')?.state).toBe('error');
    expect(h.diagnostics.some((d) => d.code === 'COM-E001' && d.message.includes('PLC_KHONG_CO'))).toBe(true);
  });

  it('updateMapping trên s7-server → COM-E001 (mapping suy ra từ catalog)', async () => {
    const h = await track(await makeManager(commsFile([], [], [s7Cfg()])));
    const r = await h.mgr.updateMapping('s7-1', { tag: 'DI_Start', nodeId: 'ns=3;s="PLC1"."DI_Start"' });
    expect(r).toMatchObject({ ok: false, code: 'COM-E001' });
  });

  it('cổng S7 bị chiếm: gateway lỗi COM-E002, gateway khác vẫn chạy', async () => {
    const h1 = await track(await makeManager(commsFile([], [], [s7Cfg('s7-a')])));
    await h1.mgr.startAll();
    const port = Number(h1.mgr.list().gateways[0]?.endpoints[0]?.split(':').at(-1));
    expect(port).toBeGreaterThan(0);
    const h2 = await track(
      await makeManager(commsFile([modbusCfg('mb-b')], [], [s7Cfg('s7-b', { port })])),
    );
    const results = await h2.mgr.startAll();
    const byId = new Map(results.map((r) => [r.id, r]));
    expect(byId.get('s7-b')?.ok).toBe(false);
    expect(byId.get('s7-b')?.code).toBe('COM-E002');
    expect(byId.get('mb-b')?.ok).toBe(true);
    expect(h2.mgr.list().gateways.find((g) => g.id === 's7-b')?.state).toBe('error');
    expect(h2.diagnostics.some((d) => d.code === 'COM-E002')).toBe(true);
  });

  it('mapping + exportCsv Modbus: đúng hàng autoMap, tên file chuẩn', async () => {
    const h = await track(await makeManager(commsFile()));
    const m = h.mgr.mapping('modbus1');
    expect(m?.kind).toBe('modbus-server');
    const rows = (m?.rows ?? []).filter((r) => r.kind === 'modbus');
    expect(rows.map((r) => r.tag)).toContain('DI_Start');
    expect(rows.map((r) => r.tag)).toContain('M_Real');
    const di = rows.find((r) => r.tag === 'DI_Start');
    expect(di?.table).toBe('discrete');
    const csv = h.mgr.exportCsv('modbus1');
    expect(csv?.filename).toBe('modbus-modbus1.generated.csv');
    expect(csv?.csv.split('\n')[0]).toContain('table,address0,addressDisplay');
    expect(csv?.csv).toContain('DI_Start');
    expect(h.mgr.mapping('khong-co')).toBeUndefined();
    expect(h.mgr.exportCsv('khong-co')).toBeUndefined();
  });

  it('updateMapping Modbus: upsert rồi remove, file comms.yaml được ghi lại', async () => {
    const h = await track(await makeManager(commsFile()));
    h.files.set(
      `${h.projectDir}/comms/comms.yaml`,
      'modbusServers:\n  - id: modbus1\n    controller: PLC1\n    port: 0\n',
    );
    const upserted = await h.mgr.updateMapping('modbus1', { tag: 'Free_Int', table: 'input', address: 1 });
    expect(upserted.ok).toBe(true);
    if (!upserted.ok) return;
    const row = upserted.rows.find((r) => r.kind === 'modbus' && r.tag === 'Free_Int');
    expect(row?.kind).toBe('modbus');
    if (row?.kind === 'modbus') {
      expect(row.table).toBe('input');
      expect(row.address).toBe(1);
    }
    expect(h.files.get(`${h.projectDir}/comms/comms.yaml`)).toContain('Free_Int');
    const removed = await h.mgr.updateMapping('modbus1', { tag: 'Free_Int', remove: true });
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    // Xóa ghi đè → autoMap đưa Free_Int về holding 6 (sau AO_Speed 0-1,
    // M_Count 2-3, M_Real 4-5), không phải biến mất khỏi mapping.
    const auto = removed.rows.find((r) => r.kind === 'modbus' && r.tag === 'Free_Int');
    expect(auto?.kind).toBe('modbus');
    if (auto?.kind === 'modbus') {
      expect(auto.table).toBe('holding');
      expect(auto.address).toBe(6);
    }
    expect(h.files.get(`${h.projectDir}/comms/comms.yaml`)).not.toContain('Free_Int');
  });

  it('updateMapping Modbus: tag lạ → COM-E001; hai ghi đè chồng nhau → COM-E011, file không đổi', async () => {
    const h = await track(await makeManager(commsFile()));
    const yaml = 'modbusServers:\n  - id: modbus1\n    controller: PLC1\n    port: 0\n';
    h.files.set(`${h.projectDir}/comms/comms.yaml`, yaml);
    const unknown = await h.mgr.updateMapping('modbus1', { tag: 'KHONG_CO', table: 'coil', address: 9 });
    expect(unknown.ok).toBe(false);
    if (unknown.ok) return;
    expect(unknown.code).toBe('COM-E001');
    // Ghi đè thắng autoMap: Free_Int vào input 0, AI_Temp tự dời sang input 1.
    const first = await h.mgr.updateMapping('modbus1', { tag: 'Free_Int', table: 'input', address: 0 });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const ai = first.rows.find((r) => r.kind === 'modbus' && r.tag === 'AI_Temp');
    if (ai?.kind === 'modbus') {
      expect(ai.table).toBe('input');
      expect(ai.address).toBe(1);
    }
    const afterFirst = h.files.get(`${h.projectDir}/comms/comms.yaml`);
    // Ghi đè thứ hai chồng lên Free_Int → COM-E011, file giữ nguyên.
    const clash = await h.mgr.updateMapping('modbus1', { tag: 'AI_Temp', table: 'input', address: 0 });
    expect(clash.ok).toBe(false);
    if (clash.ok) return;
    expect(clash.code).toBe('COM-E011');
    expect(h.files.get(`${h.projectDir}/comms/comms.yaml`)).toBe(afterFirst);
  });

  it('verbose: request Modbus chỉ vào log khi verbose bật', async () => {
    const h = await track(await makeManager(commsFile()));
    await h.mgr.start('modbus1');
    const port = Number(h.mgr.list().gateways[0]?.endpoints[0]?.split(':').at(-1));
    const r1 = await rawFc3(port);
    expect(r1.timedOut).toBe(false);
    r1.socket.destroy();
    expect(h.mgr.logEntries({ kind: 'request' }).entries).toHaveLength(0);
    h.mgr.setVerbose('modbus1', true);
    const r2 = await rawFc3(port);
    expect(r2.timedOut).toBe(false);
    r2.socket.destroy();
    const reqs = h.mgr.logEntries({ kind: 'request' }).entries;
    expect(reqs.length).toBeGreaterThanOrEqual(1);
    expect(reqs[0]?.summary).toContain('FC3');
    expect(h.mgr.logEntries({ gateway: 'modbus1' }).entries.length).toBeGreaterThan(0);
    expect(h.mgr.setVerbose('khong-co', true)).toBe(false);
  });

  it('list() gồm adapter ngoài; reconnectAdapter stop rồi start lại', async () => {
    const h = await track(await makeManager(commsFile()));
    const adapter = new StubAdapter('mb-adapter-1');
    h.bundle.controllers.push(adapter);
    const listed = h.mgr.list().adapters;
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe('mb-adapter-1');
    expect(listed[0]?.kind).toBe('modbus-adapter');
    expect(listed[0]?.state).toBe('STOP');
    expect(await h.mgr.reconnectAdapter('mb-adapter-1')).toEqual({ ok: true });
    expect(await h.mgr.reconnectAdapter('khong-co')).toEqual({
      ok: false,
      code: 'COM-E001',
      message: `không có adapter ngoài id 'khong-co'`,
    });
    await adapter.stop();
  });

  it('statusSnapshot() đúng schema WS comms.status', async () => {
    const h = await track(await makeManager(commsFile()));
    await h.mgr.startAll();
    const snap = h.mgr.statusSnapshot();
    expect(snap.gateways).toHaveLength(1);
    expect(snap.gateways[0]?.id).toBe('modbus1');
    expect(snap.gateways[0]?.kind).toBe('modbus-server');
    expect(snap.gateways[0]?.stats.state).toBe('running');
  });
});

describe('GatewayManager + OPC UA', { timeout: NETWORK_TEST_TIMEOUT_MS }, () => {
  it('OPC UA: start/stop, mapping + exportCsv có browsePath', async () => {
    const h = await track(
      await makeManager(commsFile([], [{ ...defaultOpcUaServerConfig('ua1', 'PLC1'), port: 0 }])),
    );
    const started = await h.mgr.startAll();
    expect(started).toEqual([{ id: 'ua1', ok: true }]);
    const gw = h.mgr.list().gateways[0];
    expect(gw?.state).toBe('running');
    expect(gw?.endpoints[0]).toMatch(/^opc\.tcp:\/\//);
    expect(gw?.configSummary.kind).toBe('opcua-server');
    const m = h.mgr.mapping('ua1');
    const rows = (m?.rows ?? []).filter((r) => r.kind === 'opcua');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.map((r) => r.tag)).toContain('DI_Start');
    expect(rows.find((r) => r.tag === 'DO_Run')?.browsePath).toBe('PLC1/Outputs/DO_Run');
    const csv = h.mgr.exportCsv('ua1');
    expect(csv?.filename).toBe('opcua-ua1.generated.csv');
    expect(csv?.csv.split('\n')[0]).toContain('nodeId,browsePath,tag');
    expect(csv?.csv).toContain('DI_Start');
    await h.mgr.stopAll();
    expect(h.mgr.list().gateways[0]?.state).toBe('stopped');
  });

  it('updateMapping OPC UA: ghi đè nodeId hợp lệ → rows đổi; nodeId sai → COM-E001', async () => {
    const h = await track(
      await makeManager(commsFile([], [{ ...defaultOpcUaServerConfig('ua1', 'PLC1'), port: 0 }])),
    );
    await h.mgr.startAll(); // mappingRows chỉ có sau start; đồng thời kiểm đường restart.
    const ok = await h.mgr.updateMapping('ua1', { tag: 'DI_Start', nodeId: 'ns=3;s=PLC1/Inputs/DI_Start' });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    const row = ok.rows.find((r) => r.kind === 'opcua' && r.tag === 'DI_Start');
    expect(row?.kind).toBe('opcua');
    if (row?.kind === 'opcua') expect(row.nodeId).toBe('ns=3;s=PLC1/Inputs/DI_Start');
    const bad = await h.mgr.updateMapping('ua1', { tag: 'DO_Run', nodeId: 'khong-phai-nodeid' });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.code).toBe('COM-E001');
    // Trùng nodeId với DI_Start → COM-E010, file overrides không đổi.
    const before = h.files.get(`${h.projectDir}/comms/opcua-overrides.yaml`);
    const clash = await h.mgr.updateMapping('ua1', { tag: 'DO_Run', nodeId: 'ns=3;s=PLC1/Inputs/DI_Start' });
    expect(clash.ok).toBe(false);
    if (clash.ok) return;
    expect(clash.code).toBe('COM-E010');
    expect(h.files.get(`${h.projectDir}/comms/opcua-overrides.yaml`)).toBe(before);
  });

  it('updateMapping OPC UA: xóa ghi đè → nodeId về mặc định', async () => {
    const h = await track(
      await makeManager(commsFile([], [{ ...defaultOpcUaServerConfig('ua1', 'PLC1'), port: 0 }])),
    );
    await h.mgr.startAll();
    await h.mgr.updateMapping('ua1', { tag: 'DI_Start', nodeId: 'ns=3;s=PLC1/Inputs/DI_Start' });
    const removed = await h.mgr.updateMapping('ua1', { tag: 'DI_Start', remove: true });
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    const row = removed.rows.find((r) => r.kind === 'opcua' && r.tag === 'DI_Start');
    if (row?.kind === 'opcua') expect(row.nodeId).not.toBe('ns=3;s=PLC1/Inputs/DI_Start');
  });
});
