// Test OPC UA server — @vcs/comms (M4 §7, §13.1: server ≥ 30).
// Server thật (OPCUAServer + TagBroker thật trên SimulationBundle) + OPCUAClient
// thật qua TCP localhost, cổng do OS cấp. Timeout rộng (15 s) theo §13.2.
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AttributeIds,
  DataType,
  MessageSecurityMode,
  OPCUACertificateManager,
  OPCUAClient,
  SecurityPolicy,
  StatusCodes,
  TimestampsToReturn,
  UserTokenType,
  Variant,
  type ClientSession,
  type DataValue,
} from 'node-opcua';
import { createTagCatalog, type ProjectConfig, type TagDef, type TagValue } from '@vcs/schemas';
import {
  ManualClock,
  SimulationOrchestrator,
  TagBroker,
  TagDB,
  TagDbIoBus,
  type BrokerHooks,
  type ControllerAdapter,
  type ControllerDiagnostics,
  type ControllerIntrospection,
  type SimulationBundle,
  type SimulationProject,
} from '@vcs/kernel';
import type { Diagnostic } from '@vcs/schemas';
import { defaultOpcUaServerConfig, type OpcUaServerConfig } from './config.js';
import {
  OpcUaServer,
  type OpcUaServerEvent,
  type SimStateSnapshot,
} from './server.js';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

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
    { name: 'M_Count', type: 'DInt', area: 'M', address: '%MW2', controller: 'PLC1' },
    { name: 'M_Real', type: 'Real', area: 'M', address: '%MD6', controller: 'PLC1' },
    { name: 'Free_Int', type: 'Int', area: 'I', address: '%IW66', controller: 'PLC1', initial: 100 },
    { name: 'DB_Motor.M01.Start', type: 'Bool', area: 'DB', address: 'DB1.DBX0.0', controller: 'PLC1' },
  ];
}

interface Harness {
  broker: TagBroker;
  server: OpcUaServer;
  stub: StubController;
  projectDir: string;
  diagnostics: Diagnostic[];
  events: OpcUaServerEvent[];
  clients: OPCUAClient[];
  clientManagers: OPCUACertificateManager[];
}

const harnesses: Harness[] = [];

async function makeHarness(
  cfgPatch: Partial<OpcUaServerConfig> = {},
  opts: {
    tagDefs?: TagDef[];
    simState?: () => SimStateSnapshot;
    overrides?: Array<{ tag: string; nodeId: string }>;
    prepareProjectDir?: (dir: string) => Promise<void>;
    projectHasErrorDiagnostics?: boolean;
  } = {},
): Promise<Harness> {
  const ds = opts.tagDefs ?? defs();
  const projectDir = await fs.mkdtemp(join(tmpdir(), 'vcs-opcua-'));
  if (opts.prepareProjectDir !== undefined) await opts.prepareProjectDir(projectDir);
  const clock = new ManualClock();
  const tags = new TagDB(
    ds.filter((d) => d.area === 'I' || d.area === 'Q'),
    clock,
  );
  const io = new TagDbIoBus(tags);
  const sim = new SimulationOrchestrator(tags, clock, io, { stepMs: 10, seed: 1 });
  const config: ProjectConfig = {
    schemaVersion: 1,
    name: 'OPC UA Test Fixture',
    language: 'vi',
    seed: 1,
    simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
    files: { tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/', plant: 'plant/equipment.yaml' },
    controllers: [{ id: 'PLC1', mode: 'builtin', vendor: 'demo', model: 'stub', config: {} }],
  };
  const project: SimulationProject = { config, tags: ds, catalog: createTagCatalog(ds), diagnostics: [] };
  const stub = new StubController();
  stub.mem.set('M_Flag', true);
  stub.mem.set('M_Count', 70000);
  stub.mem.set('M_Real', 1.5);
  stub.mem.set('DB_Motor.M01.Start', false);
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
  const cfg = { ...defaultOpcUaServerConfig('opcua-plc1', 'PLC1'), port: 0, ...cfgPatch };
  const diagnostics: Diagnostic[] = [];
  const events: OpcUaServerEvent[] = [];
  const server = new OpcUaServer({
    broker,
    config: cfg,
    projectDir,
    tagDefs: ds,
    ...(opts.overrides !== undefined ? { overrides: opts.overrides } : {}),
    ...(opts.simState !== undefined ? { simState: opts.simState } : {}),
    ...(opts.projectHasErrorDiagnostics !== undefined
      ? { projectHasErrorDiagnostics: opts.projectHasErrorDiagnostics }
      : {}),
    onDiagnostic: (d) => {
      diagnostics.push(d);
    },
    onEvent: (e) => {
      events.push(e);
    },
  });
  const h: Harness = { broker, server, stub, projectDir, diagnostics, events, clients: [], clientManagers: [] };
  harnesses.push(h);
  return h;
}

async function startHarness(h: Harness): Promise<void> {
  await h.server.start();
}

async function connectClient(
  h: Harness,
  opts: {
    securityMode?: MessageSecurityMode;
    securityPolicy?: SecurityPolicy;
    autoTrustServer?: boolean;
  } = {},
): Promise<{ client: OPCUAClient; session: ClientSession }> {
  const client = OPCUAClient.create({
    endpointMustExist: false,
    ...(opts.securityMode !== undefined ? { securityMode: opts.securityMode } : {}),
    ...(opts.securityPolicy !== undefined ? { securityPolicy: opts.securityPolicy } : {}),
    ...(opts.autoTrustServer === true
      ? {
          clientCertificateManager: new OPCUACertificateManager({
            rootFolder: join(h.projectDir, 'client-pki'),
            automaticallyAcceptUnknownCertificate: true,
            disableFileWatchers: true,
          }),
        }
      : {}),
  });
  h.clients.push(client);
  const url = h.server.endpointUrl as string;
  await client.connect(url);
  const session = await client.createSession();
  return { client, session };
}

async function readValue(session: ClientSession, nodeId: string): Promise<DataValue> {
  // readVariableValue dùng TimestampsToReturn.Neither → sourceTimestamp null.
  // session.read(node) (1 đối số) dùng TimestampsToReturn.Both — server set
  // sourceTimestamp theo §7.4 nên test đọc bằng cách này.
  return session.read({ nodeId, attributeId: AttributeIds.Value });
}

/** Duyệt cây theo browseName từ Objects (folder có nodeId số tự sinh). */
async function browsePath(session: ClientSession, segments: string[]): Promise<string[]> {
  let nodeId = 'ns=0;i=85';
  for (const seg of segments) {
    const res = await session.browse(nodeId);
    const ref = (res.references ?? []).find((r) => r.browseName.name === seg);
    if (ref === undefined) return [];
    nodeId = ref.nodeId.toString();
  }
  const res = await session.browse(nodeId);
  return (res.references ?? []).map((r) => r.browseName.name ?? '');
}

function valueOf(dv: DataValue): unknown {
  return dv.value.value;
}

afterEach(async () => {
  while (harnesses.length > 0) {
    const h = harnesses.pop() as Harness;
    for (const c of h.clients) {
      await c.disconnect().catch(() => undefined);
    }
    for (const cm of h.clientManagers) {
      await cm.dispose().catch(() => undefined);
    }
    await h.server.stop().catch(() => undefined);
    h.broker.stop();
  }
});

describe('vòng đời (§7.5)', () => {
  it('start → running, endpoint opc.tcp, port OS cấp; stop → stopped; stop lặp an toàn', async () => {
    const h = await makeHarness();
    await startHarness(h);
    expect(h.server.status().state).toBe('running');
    expect(h.server.endpointUrl).toMatch(/^opc\.tcp:\/\/127\.0\.0\.1:\d+\/?$/);
    expect(h.server.port).toBeGreaterThan(0);
    expect(h.server.endpoints()).toHaveLength(1);
    const t0 = Date.now();
    await h.server.stop();
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(h.server.status().state).toBe('stopped');
    await h.server.stop();
    expect(h.server.status().state).toBe('stopped');
  }, 30000);

  it('start 2 lần → COM-E001', async () => {
    const h = await makeHarness();
    await startHarness(h);
    await expect(h.server.start()).rejects.toMatchObject({ code: 'COM-E001' });
  }, 30000);

  it('project có error diagnostics → từ chối start (COM-E001)', async () => {
    const h = await makeHarness({}, { projectHasErrorDiagnostics: true });
    await expect(h.server.start()).rejects.toMatchObject({ code: 'COM-E001' });
    expect(h.server.status().state).toBe('error');
  }, 30000);

  it('controller không có tag → COM-E001', async () => {
    const h = await makeHarness({ controller: 'PLC-KHONG-CO' });
    await expect(h.server.start()).rejects.toMatchObject({ code: 'COM-E001' });
  }, 30000);

  it('cổng bị chiếm → COM-E002', async () => {
    const h1 = await makeHarness();
    await startHarness(h1);
    const h2 = await makeHarness({ id: 'opcua-plc2', port: h1.server.port });
    await expect(h2.server.start()).rejects.toMatchObject({ code: 'COM-E002' });
  }, 30000);
});

describe('cảnh báo cấu hình (§5.2, §7.3)', () => {
  it('bind ngoài localhost → COM-W002', async () => {
    const h = await makeHarness({ host: '0.0.0.0' });
    await startHarness(h);
    expect(h.diagnostics.some((d) => d.code === 'COM-W002')).toBe(true);
  }, 30000);

  it('autoTrustClients → COM-W003', async () => {
    const h = await makeHarness({
      security: { policies: ['None'], modes: ['None'], allowAnonymous: true, users: [], autoTrustClients: true },
    });
    await startHarness(h);
    expect(h.diagnostics.some((d) => d.code === 'COM-W003')).toBe(true);
  }, 30000);

  it('thiếu biến môi trường mật khẩu → COM-E004', async () => {
    const h = await makeHarness({
      security: {
        policies: ['None'],
        modes: ['None'],
        allowAnonymous: false,
        users: [{ name: 'scada', passwordEnv: 'VCS_OPC_PWD_KHONG_CO_12345' }],
        autoTrustClients: false,
      },
    });
    await expect(h.server.start()).rejects.toMatchObject({ code: 'COM-E004' });
  }, 30000);
});

describe('nodeId + expose (§7.1)', () => {
  it('s7-1500 mặc định ns=3; vcs mặc định ns=2', async () => {
    const h = await makeHarness();
    await startHarness(h);
    expect(h.server.getNodeId('START_PB')).toBeUndefined();
    expect(h.server.getNodeId('DI_Start')).toBe('ns=3;s="DI_Start"');
    expect(h.server.getNodeId('DB_Motor.M01.Start')).toBe('ns=3;s="DB_Motor"."M01"."Start"');
    expect(h.server.getNodeId('M_Count')).toBe('ns=3;s="M_Count"');
  }, 30000);

  it('namespaceIndex tường minh 5 → ns=5', async () => {
    const h = await makeHarness({ namespaceIndex: 5 });
    await startHarness(h);
    expect(h.server.getNodeId('DI_Start')).toBe('ns=5;s="DI_Start"');
  }, 30000);

  it('scheme vcs → ns=2;s=PLC1.<tag>', async () => {
    const h = await makeHarness({ nodeIdScheme: 'vcs' });
    await startHarness(h);
    expect(h.server.getNodeId('DI_Start')).toBe('ns=2;s=PLC1.DI_Start');
    expect(h.server.getNodeId('DB_Motor.M01.Start')).toBe('ns=2;s=PLC1.DB_Motor.M01.Start');
  }, 30000);

  it('ghi đè tags.yaml opcua.nodeId thắng tự sinh', async () => {
    const ds = defs();
    const di = ds.find((d) => d.name === 'DI_Start') as TagDef;
    di.opcua = { nodeId: 'ns=3;s="Custom"."PB"' };
    const h = await makeHarness({}, { tagDefs: ds });
    await startHarness(h);
    expect(h.server.getNodeId('DI_Start')).toBe('ns=3;s="Custom"."PB"');
  }, 30000);

  it('ghi đè file thắng tags.yaml', async () => {
    const ds = defs();
    const di = ds.find((d) => d.name === 'DI_Start') as TagDef;
    di.opcua = { nodeId: 'ns=3;s="Yaml"."PB"' };
    const h = await makeHarness(
      {},
      { tagDefs: ds, overrides: [{ tag: 'DI_Start', nodeId: 'ns=3;s="File"."PB"' }] },
    );
    await startHarness(h);
    expect(h.server.getNodeId('DI_Start')).toBe('ns=3;s="File"."PB"');
  }, 30000);

  it('đọc file comms/opcua-overrides.yaml khi không truyền overrides', async () => {
    const h = await makeHarness(
      {},
      {
        prepareProjectDir: async (dir) => {
          await fs.mkdir(join(dir, 'comms'), { recursive: true });
          await fs.writeFile(join(dir, 'comms/opcua-overrides.yaml'), '- tag: DI_Start\n  nodeId: ns=3;s="FromFile"\n');
        },
      },
    );
    await startHarness(h);
    expect(h.server.getNodeId('DI_Start')).toBe('ns=3;s="FromFile"');
  }, 30000);

  it('trùng nodeId qua ghi đè → COM-E010', async () => {
    const h = await makeHarness(
      {},
      { overrides: [{ tag: 'DI_Start', nodeId: 'ns=3;s="DO_Run"' }] },
    );
    await expect(h.server.start()).rejects.toMatchObject({ code: 'COM-E010' });
  }, 30000);

  it('ghi đè sai định dạng → COM-E001', async () => {
    const h = await makeHarness({}, { overrides: [{ tag: 'DI_Start', nodeId: 'khong-phai-nodeid' }] });
    await expect(h.server.start()).rejects.toMatchObject({ code: 'COM-E001' });
  }, 30000);

  it('expose areas [I] → Q/M/DB không expose; exclude loại tag', async () => {
    const h = await makeHarness({ expose: { areas: ['I', 'Q', 'M', 'DB'], include: '*', exclude: ['M_*'] } });
    await startHarness(h);
    expect(h.server.getNodeId('DI_Start')).toBeDefined();
    expect(h.server.getNodeId('M_Count')).toBeUndefined();
    expect(h.server.getNodeId('DB_Motor.M01.Start')).toBeDefined();
    const rows = h.server.mappingRows();
    expect(rows.some((r) => r.tag === 'M_Flag')).toBe(false);
    expect(rows.find((r) => r.tag === 'DI_Start')).toMatchObject({ dataType: 'Bool', accessLevel: 'readwrite', area: 'I' });
    expect(rows.find((r) => r.tag === 'DO_Run')).toMatchObject({ accessLevel: 'read' });
  }, 30000);
});

describe('đọc/ghi qua client thật (§7.2, §7.4)', () => {
  it('đọc I/Q/M/DB đúng giá trị + quality Good', async () => {
    const h = await makeHarness();
    await startHarness(h);
    const { session } = await connectClient(h);
    expect(valueOf(await readValue(session, 'ns=3;s="DI_Start"'))).toBe(true);
    expect(valueOf(await readValue(session, 'ns=3;s="AI_Temp"'))).toBe(25);
    expect(valueOf(await readValue(session, 'ns=3;s="AO_Speed"'))).toBe(-70000);
    expect(valueOf(await readValue(session, 'ns=3;s="M_Flag"'))).toBe(true);
    expect(valueOf(await readValue(session, 'ns=3;s="M_Count"'))).toBe(70000);
    expect(valueOf(await readValue(session, 'ns=3;s="M_Real"'))).toBeCloseTo(1.5, 5);
    expect(valueOf(await readValue(session, 'ns=3;s="DB_Motor"."M01"."Start"'))).toBe(false);
    const dv = await readValue(session, 'ns=3;s="AI_Temp"');
    expect(dv.statusCode.value).toBe(StatusCodes.Good.value);
    expect(dv.sourceTimestamp).toBeInstanceOf(Date);
  }, 30000);

  it('đọc node Simulation (mặc định stopped/0/0/1)', async () => {
    const h = await makeHarness();
    await startHarness(h);
    const { session } = await connectClient(h);
    expect(valueOf(await readValue(session, 'ns=3;s=VCS.Simulation.State'))).toBe('stopped');
    expect(valueOf(await readValue(session, 'ns=3;s=VCS.Simulation.SimTimeMs'))).toBe(0);
    expect(valueOf(await readValue(session, 'ns=3;s=VCS.Simulation.StepCount'))).toBe(0);
    expect(valueOf(await readValue(session, 'ns=3;s=VCS.Simulation.TimeScale'))).toBe(1);
  }, 30000);

  it('simState provider đổi → Simulation node đọc theo', async () => {
    const h = await makeHarness(
      {},
      { simState: () => ({ state: 'running', simTimeMs: 1234, stepCount: 56, timeScale: 2 }) },
    );
    await startHarness(h);
    const { session } = await connectClient(h);
    expect(valueOf(await readValue(session, 'ns=3;s=VCS.Simulation.State'))).toBe('running');
    expect(valueOf(await readValue(session, 'ns=3;s=VCS.Simulation.SimTimeMs'))).toBe(1234);
    expect(valueOf(await readValue(session, 'ns=3;s=VCS.Simulation.StepCount'))).toBe(56);
    expect(valueOf(await readValue(session, 'ns=3;s=VCS.Simulation.TimeScale'))).toBe(2);
  }, 30000);

  it('browse cây s7-1500: Objects/PLC1/Inputs có DI_Start; Objects/VCS/Simulation có State', async () => {
    const h = await makeHarness();
    await startHarness(h);
    const { session } = await connectClient(h);
    expect(await browsePath(session, [])).toContain('PLC1');
    expect(await browsePath(session, ['PLC1', 'Inputs'])).toContain('DI_Start');
    expect(await browsePath(session, ['VCS', 'Simulation'])).toContain('State');
    expect(await browsePath(session, ['PLC1', 'DataBlocks', 'DB_Motor', 'M01'])).toContain('Start');
  }, 30000);

  it('browse cây vcs: Objects/VCS/PLC1/Inputs có DI_Start', async () => {
    const h = await makeHarness({ nodeIdScheme: 'vcs' });
    await startHarness(h);
    const { session } = await connectClient(h);
    expect(await browsePath(session, ['VCS', 'PLC1', 'Inputs'])).toContain('DI_Start');
  }, 30000);

  it('ghi tag free → Good, đọc lại thấy ngay (sim không chạy)', async () => {
    const h = await makeHarness();
    await startHarness(h);
    const { session } = await connectClient(h);
    const rc = await session.write({
      nodeId: 'ns=3;s="Free_Int"',
      attributeId: AttributeIds.Value,
      value: { value: new Variant({ dataType: DataType.Int16, value: 42 }) },
    });
    expect(rc.value).toBe(StatusCodes.Good.value);
    expect(valueOf(await readValue(session, 'ns=3;s="Free_Int"'))).toBe(42);
    expect(h.server.status().writes).toBeGreaterThanOrEqual(1);
  }, 30000);

  it('ghi tag M/DB → Good, stub mem đổi', async () => {
    const h = await makeHarness();
    await startHarness(h);
    const { session } = await connectClient(h);
    const rc = await session.write({
      nodeId: 'ns=3;s="M_Count"',
      attributeId: AttributeIds.Value,
      value: { value: new Variant({ dataType: DataType.Int32, value: 123 }) },
    });
    expect(rc.value).toBe(StatusCodes.Good.value);
    expect(h.stub.mem.get('M_Count')).toBe(123);
  }, 30000);

  it('ghi tag controller-owned (DO_Run) → BadNotWritable', async () => {
    const h = await makeHarness();
    await startHarness(h);
    const { session } = await connectClient(h);
    const rc = await session.write({
      nodeId: 'ns=3;s="DO_Run"',
      attributeId: AttributeIds.Value,
      value: { value: new Variant({ dataType: DataType.Boolean, value: false }) },
    });
    expect(rc.value).toBe(StatusCodes.BadNotWritable.value);
    expect(valueOf(await readValue(session, 'ns=3;s="DO_Run"'))).toBe(true);
  }, 30000);

  it('ghi sai kiểu (Int32 vào Int16) → BadTypeMismatch, giá trị không đổi; ghi đúng kiểu → Good', async () => {
    const h = await makeHarness();
    await startHarness(h);
    const { session } = await connectClient(h);
    // node-opcua kiểm tra kiểu nghiêm ngặt: variant khác DataType của node
    // → BadTypeMismatch trước khi tới setter (kể cả khi giá trị vừa khoảng).
    // RANGE của broker chỉ tới được khi variant cùng kiểu nhưng ngoài khoảng
    // của tag, vd Time âm; xem mapping.test.ts + OQ-414.
    const rc = await session.write({
      nodeId: 'ns=3;s="AI_Temp"',
      attributeId: AttributeIds.Value,
      value: { value: new Variant({ dataType: DataType.Int32, value: 40000 }) },
    });
    expect(rc.value).toBe(StatusCodes.BadTypeMismatch.value);
    expect(valueOf(await readValue(session, 'ns=3;s="AI_Temp"'))).toBe(25);
    const ok = await session.write({
      nodeId: 'ns=3;s="AI_Temp"',
      attributeId: AttributeIds.Value,
      value: { value: new Variant({ dataType: DataType.Int16, value: 100 }) },
    });
    expect(ok.value).toBe(StatusCodes.Good.value);
    expect(valueOf(await readValue(session, 'ns=3;s="AI_Temp"'))).toBe(100);
  }, 30000);

  it('ghi sai kiểu (String vào Int) → BadTypeMismatch', async () => {
    const h = await makeHarness();
    await startHarness(h);
    const { session } = await connectClient(h);
    const rc = await session.write({
      nodeId: 'ns=3;s="AI_Temp"',
      attributeId: AttributeIds.Value,
      value: { value: new Variant({ dataType: DataType.String, value: 'abc' }) },
    });
    expect(rc.value).toBe(StatusCodes.BadTypeMismatch.value);
  }, 30000);

  it('ghi node không tồn tại → BadNodeIdUnknown', async () => {
    const h = await makeHarness();
    await startHarness(h);
    const { session } = await connectClient(h);
    const rc = await session.write({
      nodeId: 'ns=3;s="Khong_Co"',
      attributeId: AttributeIds.Value,
      value: { value: new Variant({ dataType: DataType.Boolean, value: true }) },
    });
    expect(rc.value).toBe(StatusCodes.BadNodeIdUnknown.value);
  }, 30000);

  it('subscription: đổi giá trị qua broker → client nhận datachange', async () => {
    const h = await makeHarness();
    await startHarness(h);
    const { client, session } = await connectClient(h);
    const sub = await session.createSubscription2({
      requestedPublishingInterval: 100,
      requestedLifetimeCount: 100,
      requestedMaxKeepAliveCount: 10,
      maxNotificationsPerPublish: 10,
      publishingEnabled: true,
      priority: 10,
    });
    const seen: unknown[] = [];
    const item = await sub.monitor(
      { nodeId: 'ns=3;s="DI_Start"', attributeId: AttributeIds.Value },
      { samplingInterval: 50, discardOldest: true, queueSize: 10 },
      TimestampsToReturn.Both,
    );
    item.on('changed', (dv: DataValue) => {
      seen.push(valueOf(dv));
    });
    await sleep(300);
    const w = h.broker.write('DI_Start', false, 'gateway');
    expect(w.ok).toBe(true);
    const t0 = Date.now();
    while (!seen.includes(false) && Date.now() - t0 < 5000) await sleep(100);
    expect(seen).toContain(false);
    await sub.terminate();
    await client.disconnect();
  }, 30000);
});

describe('bảo mật + phiên (§7.3)', () => {
  it('username đúng → session ok; sai mật khẩu → lỗi; anonymous bị chặn khi tắt', async () => {
    process.env['VCS_OPC_PWD_TEST'] = 'mat-khau-dung';
    try {
      const h = await makeHarness({
        security: {
          policies: ['None'],
          modes: ['None'],
          allowAnonymous: false,
          users: [{ name: 'scada', passwordEnv: 'VCS_OPC_PWD_TEST' }],
          autoTrustClients: false,
        },
      });
      await startHarness(h);
      const client = OPCUAClient.create({ endpointMustExist: false });
      h.clients.push(client);
      await client.connect(h.server.endpointUrl as string);
      await expect(client.createSession()).rejects.toThrow();
      const session = await client.createSession({
        type: UserTokenType.UserName,
        userName: 'scada',
        password: 'mat-khau-dung',
      });
      expect(valueOf(await readValue(session, 'ns=3;s="DI_Start"'))).toBe(true);
      await session.close();
      await expect(
        client.createSession({ type: UserTokenType.UserName, userName: 'scada', password: 'sai' }),
      ).rejects.toThrow();
      await expect(
        client.createSession({ type: UserTokenType.UserName, userName: 'ai-do', password: 'x' }),
      ).rejects.toThrow();
    } finally {
      delete process.env['VCS_OPC_PWD_TEST'];
    }
  }, 30000);

  it('Basic256Sha256 + SignAndEncrypt + autoTrust → client đọc được', async () => {
    const h = await makeHarness({
      security: {
        policies: ['Basic256Sha256'],
        modes: ['SignAndEncrypt'],
        allowAnonymous: true,
        users: [],
        autoTrustClients: true,
      },
    });
    await startHarness(h);
    const { session } = await connectClient(h, {
      securityMode: MessageSecurityMode.SignAndEncrypt,
      securityPolicy: SecurityPolicy.Basic256Sha256,
      autoTrustServer: true,
    });
    expect(valueOf(await readValue(session, 'ns=3;s="AI_Temp"'))).toBe(25);
  }, 30000);

  it('client connect/disconnect → event + COM-I001, clients đếm đúng', async () => {
    const h = await makeHarness();
    await startHarness(h);
    expect(h.server.status().clients).toBe(0);
    const { client, session } = await connectClient(h);
    await sleep(200);
    expect(h.server.status().clients).toBe(1);
    expect(h.events.some((e) => e.kind === 'client-connected')).toBe(true);
    expect(h.diagnostics.some((d) => d.code === 'COM-I001')).toBe(true);
    await session.close();
    await client.disconnect();
    await sleep(200);
    expect(h.server.status().clients).toBe(0);
    expect(h.events.some((e) => e.kind === 'client-disconnected')).toBe(true);
  }, 30000);
});

describe('thống kê + mappingRows (§5.3)', () => {
  it('status() đếm reads/writes; mappingRows đủ cột', async () => {
    const h = await makeHarness();
    await startHarness(h);
    const { session } = await connectClient(h);
    await readValue(session, 'ns=3;s="AI_Temp"');
    await session.write({
      nodeId: 'ns=3;s="Free_Int"',
      attributeId: AttributeIds.Value,
      value: { value: new Variant({ dataType: DataType.Int16, value: 7 }) },
    });
    const st = h.server.status();
    expect(st.reads).toBeGreaterThanOrEqual(1);
    expect(st.writes).toBeGreaterThanOrEqual(1);
    expect(st.errors).toBe(0);
    expect(st.endpoint).toMatch(/^opc\.tcp:\/\//);
    const rows = h.server.mappingRows();
    expect(rows.length).toBe(9);
    expect(rows.find((r) => r.tag === 'AI_Temp')).toMatchObject({
      nodeId: 'ns=3;s="AI_Temp"',
      dataType: 'Int',
      accessLevel: 'readwrite',
      area: 'I',
      controller: 'PLC1',
    });
  }, 30000);
});
