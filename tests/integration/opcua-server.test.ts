// Test tích hợp OPC UA server với client độc lập node-opcua (M4 §13.2,
// §17 #5, P4.4). Server thật (OpcUaServer + TagBroker thật trên
// SimulationBundle), client node-opcua thật qua TCP localhost, cổng OS cấp.
// Khác server.test.ts (unit trong package): import qua public entry
// @vcs/comms, fixture project đầy đủ như production, kèm endpoint bảo mật.
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AttributeIds,
  DataType,
  MessageSecurityMode,
  OPCUACertificateManager,
  OPCUAClient,
  SecurityPolicy,
  StatusCodes,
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
} from '@vcs/kernel';
import type {
  BrokerHooks,
  ControllerAdapter,
  ControllerDiagnostics,
  ControllerIntrospection,
  SimulationBundle,
  SimulationProject,
} from '@vcs/kernel';
import { defaultOpcUaServerConfig, OpcUaServer, type OpcUaServerConfig } from '@vcs/comms';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function readValue(session: ClientSession, nodeId: string): Promise<DataValue> {
  // readVariableValue đã deprecated trong node-opcua 2.189.0 — dùng read().
  return session.read({ nodeId, attributeId: AttributeIds.Value });
}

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
    { name: 'M_Count', type: 'DInt', area: 'M', address: '%MW2', controller: 'PLC1' },
    { name: 'M_Real', type: 'Real', area: 'M', address: '%MD6', controller: 'PLC1' },
    { name: 'Free_Int', type: 'Int', area: 'I', address: '%IW66', controller: 'PLC1', initial: 100 },
  ];
}

interface Ctx {
  broker: TagBroker;
  server: OpcUaServer;
  stub: StubController;
  projectDir: string;
  clients: OPCUAClient[];
}

let ctx: Ctx;
let secureCtx: Ctx | undefined;

async function startCtx(secure: boolean): Promise<Ctx> {
  const ds = defs();
  const projectDir = await fs.mkdtemp(join(tmpdir(), 'vcs-opcua-int-'));
  const clock = new ManualClock();
  const tags = new TagDB(
    ds.filter((d) => d.area === 'I' || d.area === 'Q'),
    clock,
  );
  const io = new TagDbIoBus(tags);
  const sim = new SimulationOrchestrator(tags, clock, io, { stepMs: 10, seed: 1 });
  const config: ProjectConfig = {
    schemaVersion: 1,
    name: 'OPC UA Integration Fixture',
    language: 'vi',
    seed: 1,
    simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
    files: { tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/', plant: 'plant/equipment.yaml' },
    controllers: [{ id: 'PLC1', mode: 'builtin', vendor: 'demo', model: 'stub', config: {} }],
  };
  const project: SimulationProject = { config, tags: ds, catalog: createTagCatalog(ds), diagnostics: [] };
  const stub = new StubController();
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
  const cfg: OpcUaServerConfig = {
    ...defaultOpcUaServerConfig(secure ? 'opcua-secure' : 'opcua-plc1', 'PLC1'),
    port: 0,
    ...(secure
      ? {
          security: {
            policies: ['Basic256Sha256'],
            modes: ['SignAndEncrypt'],
            allowAnonymous: false,
            users: [{ name: 'scada', passwordEnv: 'VCS_OPC_PWD_INT' }],
            autoTrustClients: true,
          },
        }
      : {}),
  };
  const server = new OpcUaServer({ broker, config: cfg, projectDir, tagDefs: ds });
  await server.start();
  const c: Ctx = { broker, server, stub, projectDir, clients: [] };
  return c;
}

async function connectPlain(c: Ctx): Promise<ClientSession> {
  const client = OPCUAClient.create({ endpointMustExist: false });
  c.clients.push(client);
  await client.connect(c.server.endpointUrl as string);
  return client.createSession();
}

async function connectSecure(c: Ctx): Promise<ClientSession> {
  const cm = new OPCUACertificateManager({
    rootFolder: join(c.projectDir, 'client-pki'),
    automaticallyAcceptUnknownCertificate: true,
    disableFileWatchers: true,
  });
  const client = OPCUAClient.create({
    endpointMustExist: false,
    securityMode: MessageSecurityMode.SignAndEncrypt,
    securityPolicy: SecurityPolicy.Basic256Sha256,
    clientCertificateManager: cm,
  });
  c.clients.push(client);
  await client.connect(c.server.endpointUrl as string);
  return client.createSession({ type: UserTokenType.UserName, userName: 'scada', password: 'int-secret' });
}

beforeEach(async () => {
  process.env['VCS_OPC_PWD_INT'] = 'int-secret';
  ctx = await startCtx(false);
}, 20000);

afterEach(async () => {
  for (const c of ctx.clients) {
    await c.disconnect().catch(() => undefined);
  }
  await ctx.server.stop().catch(() => undefined);
  ctx.broker.stop();
  if (secureCtx !== undefined) {
    const s = secureCtx;
    secureCtx = undefined;
    for (const c of s.clients) {
      await c.disconnect().catch(() => undefined);
    }
    await s.server.stop().catch(() => undefined);
    s.broker.stop();
  }
  delete process.env['VCS_OPC_PWD_INT'];
});

describe('OPC UA qua node-opcua client (tích hợp)', () => {
  it('đọc/ghi vòng kín qua broker', async () => {
    const session = await connectPlain(ctx);
    const dv = await readValue(session, 'ns=3;s="AI_Temp"');
    expect(dv.value.value).toBe(25);
    expect(dv.statusCode.value).toBe(StatusCodes.Good.value);
    const rc = await session.write({
      nodeId: 'ns=3;s="Free_Int"',
      attributeId: AttributeIds.Value,
      value: { value: new Variant({ dataType: DataType.Int16, value: 55 }) },
    });
    expect(rc.value).toBe(StatusCodes.Good.value);
    expect((await readValue(session, 'ns=3;s="Free_Int"')).value.value).toBe(55);
    // Ghi qua OPC UA thấy ở broker ngay (sim không chạy → applyIfIdle).
    expect(ctx.broker.read('Free_Int').value).toBe(55);
    await session.close();
  }, 20000);

  it('ghi M/DB qua OPC UA đổi mem của controller', async () => {
    const session = await connectPlain(ctx);
    const rc = await session.write({
      nodeId: 'ns=3;s="M_Count"',
      attributeId: AttributeIds.Value,
      value: { value: new Variant({ dataType: DataType.Int32, value: 42 }) },
    });
    expect(rc.value).toBe(StatusCodes.Good.value);
    expect(ctx.stub.mem.get('M_Count')).toBe(42);
    await session.close();
  }, 20000);

  it('namespaceIndex thật = 3 khi client browse (không chỉ chuỗi tự sinh)', async () => {
    const session = await connectPlain(ctx);
    const res = await session.browse('ns=0;i=85');
    const names = (res.references ?? []).map((r) => r.browseName.name);
    expect(names).toContain('PLC1');
    // Folder có nodeId số tự sinh — đi xuống theo browseName, không đoán chuỗi.
    const plc1 = (res.references ?? []).find((r) => r.browseName.name === 'PLC1');
    if (plc1 === undefined) throw new Error('không thấy folder PLC1');
    const plc1Res = await session.browse(plc1.nodeId.toString());
    const inputsRef = (plc1Res.references ?? []).find((r) => r.browseName.name === 'Inputs');
    if (inputsRef === undefined) throw new Error('không thấy folder Inputs');
    // NodeId của folder Inputs phải thuộc namespace 3 (namespaceIndex thật).
    expect(inputsRef.nodeId.namespace).toBe(3);
    const inputs = await session.browse(inputsRef.nodeId.toString());
    expect((inputs.references ?? []).map((r) => r.browseName.name)).toContain('DI_Start');
    await session.close();
  }, 20000);

  it('endpoint bảo mật: SignAndEncrypt + username, sai mật khẩu bị chặn', async () => {
    secureCtx = await startCtx(true);
    const session = await connectSecure(secureCtx);
    expect((await readValue(session, 'ns=3;s="AI_Temp"')).value.value).toBe(25);
    await session.close();
    const client = OPCUAClient.create({
      endpointMustExist: false,
      securityMode: MessageSecurityMode.SignAndEncrypt,
      securityPolicy: SecurityPolicy.Basic256Sha256,
      clientCertificateManager: new OPCUACertificateManager({
        rootFolder: join(secureCtx.projectDir, 'client-pki'),
        automaticallyAcceptUnknownCertificate: true,
        disableFileWatchers: true,
      }),
    });
    secureCtx.clients.push(client);
    await client.connect(secureCtx.server.endpointUrl as string);
    await expect(
      client.createSession({ type: UserTokenType.UserName, userName: 'scada', password: 'sai' }),
    ).rejects.toThrow();
    await sleep(200);
  }, 30000);
});
