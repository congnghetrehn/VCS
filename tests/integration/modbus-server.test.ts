// Test tích hợp Modbus TCP với client độc lập modbus-serial (M4 §13.2,
// §17 #5, P4.2). Server thật (ModbusTcpServer + TagBroker thật trên
// SimulationBundle), client modbus-serial 8.0.25 thật qua TCP localhost,
// cổng do OS cấp. Timeout rộng (10 s) theo §13.2.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import ModbusRTU from 'modbus-serial';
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
import { defaultModbusServerConfig } from '@vcs/comms';
import { buildModbusMapping } from '@vcs/comms';
import { ModbusTcpServer } from '@vcs/comms';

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
  ];
}

interface Ctx {
  broker: TagBroker;
  server: ModbusTcpServer;
  client: ModbusRTU;
}

async function startCtx(): Promise<Ctx> {
  const ds = defs();
  const clock = new ManualClock();
  const tags = new TagDB(
    ds.filter((d) => d.area === 'I' || d.area === 'Q'),
    clock,
  );
  const io = new TagDbIoBus(tags);
  const sim = new SimulationOrchestrator(tags, clock, io, { stepMs: 10, seed: 1 });
  const config: ProjectConfig = {
    schemaVersion: 1,
    name: 'Modbus Integration Fixture',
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
  const cfg = { ...defaultModbusServerConfig('modbus1', 'PLC1'), port: 0 };
  const built = buildModbusMapping(broker.list(), cfg);
  if (!built.ok) throw new Error(`fixture mapping lỗi: ${built.diagnostics.map((d) => d.message).join('; ')}`);
  const server = new ModbusTcpServer({ broker, mapping: built.mapping, config: cfg });
  await server.start();
  const port = server.port;
  if (port === 0) throw new Error('server chưa bind cổng');
  const client = new ModbusRTU();
  client.setID(1);
  client.setTimeout(5000);
  await client.connectTCP('127.0.0.1', { port });
  return { broker, server, client };
}

/** modbus-serial trả đủ byteCount×8 bit — cắt theo số bit đã hỏi. */
function bits(data: readonly boolean[], quantity: number): boolean[] {
  return [...data].slice(0, quantity);
}

async function expectModbusCode(promise: Promise<unknown>, code: number): Promise<void> {
  try {
    await promise;
  } catch (e) {
    expect((e as { modbusCode?: unknown }).modbusCode).toBe(code);
    expect((e as Error).message).toContain(`Modbus exception ${String(code)}`);
    return;
  }
  throw new Error(`phải reject với Modbus exception ${String(code)}`);
}

describe('Modbus TCP qua modbus-serial (client độc lập)', () => {
  let ctx: Ctx;

  beforeEach(async () => {
    ctx = await startCtx();
  }, 10000);

  afterEach(async () => {
    ctx.client.close();
    await ctx.server.stop();
    ctx.broker.stop();
  });

  it('đọc coils/discrete/input/holding đúng giá trị', async () => {
    expect(bits((await ctx.client.readCoils(0, 2)).data, 2)).toEqual([true, true]);
    expect(bits((await ctx.client.readDiscreteInputs(0, 1)).data, 1)).toEqual([true]);
    expect((await ctx.client.readInputRegisters(0, 1)).data).toEqual([25]);
    expect((await ctx.client.readHoldingRegisters(0, 4)).data).toEqual([0xfffe, 0xee90, 0x0001, 0x1170]);
    expect((await ctx.client.readHoldingRegisters(4, 3)).data).toEqual([0x3fc0, 0x0000, 100]);
  }, 10000);

  it('ghi coil/register qua modbus-serial rồi đọc lại đúng', async () => {
    await ctx.client.writeCoil(1, false);
    expect(bits((await ctx.client.readCoils(1, 1)).data, 1)).toEqual([false]);
    await ctx.client.writeRegister(6, 1234);
    expect((await ctx.client.readHoldingRegisters(6, 1)).data).toEqual([1234]);
    await ctx.client.writeRegisters(2, [0x0001, 0x1171]);
    expect((await ctx.client.readHoldingRegisters(2, 2)).data).toEqual([0x0001, 0x1171]);
    await ctx.client.writeCoils(1, [true]);
    expect(bits((await ctx.client.readCoils(0, 2)).data, 2)).toEqual([true, true]);
  }, 10000);

  it('ghi read-only → Modbus exception 3; đọc ngoài map → exception 2', async () => {
    await expectModbusCode(ctx.client.writeCoil(0, false), 3);
    await expectModbusCode(ctx.client.writeRegister(0, 5), 3);
    await expectModbusCode(ctx.client.readHoldingRegisters(99, 1), 2);
    await expectModbusCode(ctx.client.readCoils(99, 1), 2);
  }, 10000);

  it('ghi một phần tag nhiều-word → exception 3, giá trị không đổi', async () => {
    await expectModbusCode(ctx.client.writeRegisters(3, [0x0002]), 3);
    expect((await ctx.client.readHoldingRegisters(2, 2)).data).toEqual([0x0001, 0x1170]);
  }, 10000);
});
