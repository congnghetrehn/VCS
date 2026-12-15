// Test ModbusAdapter + extension factory — @vcs/comms (M4 §6.5–§6.6, §9, P4.3).
// Harness chính: FakePlcModbus thật (FB_Motor) + ModbusTcpClient thật + TagDB
// phía sim. Timer thật (poll/write 10ms); scan của fake PLC do test điều khiển
// qua waitForLoop (adapter.step + fake.scan mỗi vòng).
import { describe, expect, it, afterEach } from 'vitest';
import { createTagCatalog, type ControllerDef, type ProjectConfig, type TagDef } from '@vcs/schemas';
import {
  createSimulation,
  ManualClock,
  TagDB,
  TagDbIoBus,
  type ControllerConfig,
  type SimulationProject,
  type TagHandle,
} from '@vcs/kernel';
import type { Diagnostic } from '@vcs/schemas';
import { ModbusAdapter, modbusAdapterConfigSchema, parseTcpEndpoint } from './adapter.js';
import { ModbusTcpClient } from './client.js';
import { defaultModbusServerConfig } from './config.js';
import { adapterTableForTag, brokerTagsForExport, buildModbusMapping } from './mapping.js';
import { FakePlcModbus, FAKE_PLC_MOTOR_TAGS } from './fake-plc-modbus.js';
import { modbusAdapterExtension } from '../external/extension.js';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function waitFor(
  fn: () => boolean,
  adapter: ModbusAdapter,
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

/** waitFor + điều khiển scan của fake PLC mỗi vòng (vòng kín đầy đủ). */
async function waitForLoop(
  fn: () => boolean,
  adapter: ModbusAdapter,
  fake: FakePlcModbus,
  timeoutMs = 5000,
): Promise<void> {
  const t0 = Date.now();
  let T = 0;
  while (!fn()) {
    T += 10;
    await adapter.step(T, 10);
    fake.scan(T, 10);
    if (Date.now() - t0 > timeoutMs) throw new Error(`waitForLoop timeout (adapter ${adapter.state})`);
    await sleep(5);
  }
}

interface Harness {
  fake: FakePlcModbus;
  port: number;
  db: TagDB;
  adapter: ModbusAdapter;
  diags: Diagnostic[];
}

const adapters: ModbusAdapter[] = [];
const fakes: FakePlcModbus[] = [];

afterEach(async () => {
  for (const a of adapters.splice(0)) {
    try {
      await a.stop();
    } catch {
      // Adapter chưa init xong — bỏ qua khi dọn.
    }
  }
  for (const f of fakes.splice(0)) {
    try {
      await f.stop();
    } catch {
      // Fake đã stop trong test — bỏ qua.
    }
  }
});

async function makeHarness(opts?: { onDisconnect?: 'hold' | 'zero' }): Promise<Harness> {
  const fake = new FakePlcModbus();
  fakes.push(fake);
  const port = await fake.start();
  const db = new TagDB(FAKE_PLC_MOTOR_TAGS, new ManualClock());
  const io = new TagDbIoBus(db);
  const diags: Diagnostic[] = [];
  const tags = brokerTagsForExport(FAKE_PLC_MOTOR_TAGS, []);
  const built = buildModbusMapping(
    tags,
    { ...defaultModbusServerConfig('adapter-test', 'PLC2'), port: 0, unitIds: [1], autoMap: { include: '*', memory: false } },
    undefined,
    { tableFor: adapterTableForTag },
  );
  if (!built.ok) throw new Error(`fixture mapping lỗi: ${built.diagnostics.map((d) => d.message).join('; ')}`);
  const client = new ModbusTcpClient({ host: '127.0.0.1', port, unitId: 1, timeoutMs: 1000, retries: 2 });
  const adapter = new ModbusAdapter('PLC2', {
    client,
    mapping: built.mapping,
    tagAreas: new Map(FAKE_PLC_MOTOR_TAGS.map((t) => [t.name, t.area])),
    gapMax: 4,
    pollMs: 10,
    writeMs: 10,
    onDisconnect: opts?.onDisconnect ?? 'hold',
    onDiagnostic: (d) => {
      diags.push(d);
    },
  });
  adapters.push(adapter);
  const cfg: ControllerConfig = {
    id: 'PLC2',
    def: { id: 'PLC2', mode: 'external', adapter: 'modbus', endpoint: `tcp://127.0.0.1:${String(port)}`, config: {} },
    stepMs: 10,
    scanPeriodMs: 10,
    tags: FAKE_PLC_MOTOR_TAGS,
  };
  await adapter.init(cfg, io);
  return { fake, port, db, adapter, diags };
}

function setBool(db: TagDB, name: string, v: boolean): void {
  db.set(db.handle(name) as TagHandle, v, 'test');
}

describe('parseTcpEndpoint', () => {
  it('tcp://host:port hợp lệ → {host, port}', () => {
    expect(parseTcpEndpoint('tcp://127.0.0.1:1502')).toEqual({ host: '127.0.0.1', port: 1502 });
    expect(parseTcpEndpoint('tcp://plc-1:502')).toEqual({ host: 'plc-1', port: 502 });
  });

  it('sai dạng → ném COM-E001', () => {
    for (const bad of ['127.0.0.1:1502', 'http://127.0.0.1:1502', 'tcp://host:0', 'tcp://host:70000', 'tcp://host:abc', 'tcp://:502']) {
      expect(() => parseTcpEndpoint(bad)).toThrow(/COM-E001/);
    }
  });
});

describe('modbusAdapterConfigSchema', () => {
  it('mặc định theo §6.5–§6.6 (tier B: retries 2, timeout 1000ms, gapMax 4)', () => {
    const cfg = modbusAdapterConfigSchema.parse({});
    expect(cfg).toMatchObject({
      unitId: 1,
      pollMs: 50,
      writeMs: 20,
      timeoutMs: 1000,
      retries: 2,
      byteOrder: 'ABCD',
      onDisconnect: 'hold',
      gapMax: 4,
    });
    expect(cfg.autoMap.enabled).toBe(true);
  });

  it('từ chối giá trị ngoài khoảng', () => {
    for (const bad of [{ unitId: 256 }, { unitId: -1 }, { pollMs: 0 }, { writeMs: 0 }, { timeoutMs: 0 }, { retries: -1 }, { byteOrder: 'XXXX' }, { onDisconnect: 'ignore' }, { gapMax: -1 }]) {
      expect(modbusAdapterConfigSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe('mapping adapter (adapterTableForTag)', () => {
  it('8 tag motor → coil 0..7 (I Bool + Q Bool đều coil, §6.6); Int I → holding', () => {
    const tags: TagDef[] = [
      ...FAKE_PLC_MOTOR_TAGS,
      { name: 'SETPOINT', type: 'Int', area: 'I', address: '%IW64', controller: 'PLC2', signal: { kind: 'AI' } },
    ];
    const built = buildModbusMapping(
      brokerTagsForExport(tags, []),
      { ...defaultModbusServerConfig('adapter-test', 'PLC2'), port: 0, unitIds: [1], autoMap: { include: '*', memory: false } },
      undefined,
      { tableFor: adapterTableForTag },
    );
    if (!built.ok) throw new Error(`fixture mapping lỗi: ${built.diagnostics.map((d) => d.message).join('; ')}`);
    const byName = new Map(built.mapping.entries.map((e) => [e.tag, e]));
    expect(byName.get('START_PB')).toMatchObject({ table: 'coil', address: 0 });
    expect(byName.get('RESET_PB')).toMatchObject({ table: 'coil', address: 5 });
    expect(byName.get('RUN_CMD')).toMatchObject({ table: 'coil', address: 6 });
    expect(byName.get('FAULT_LAMP')).toMatchObject({ table: 'coil', address: 7 });
    expect(byName.get('SETPOINT')).toMatchObject({ table: 'holding', address: 0 });
  });

  it("tag I map vào bảng chỉ đọc (discrete/input) → constructor ném COM-E001", () => {
    const tags = brokerTagsForExport(FAKE_PLC_MOTOR_TAGS, []);
    const built = buildModbusMapping(
      tags,
      {
        ...defaultModbusServerConfig('adapter-test', 'PLC2'),
        port: 0,
        unitIds: [1],
        autoMap: { include: '', memory: false },
        map: [{ tag: 'START_PB', table: 'discrete', address: 0 }],
      },
      undefined,
      { tableFor: adapterTableForTag },
    );
    if (!built.ok) throw new Error(`fixture mapping lỗi: ${built.diagnostics.map((d) => d.message).join('; ')}`);
    const client = new ModbusTcpClient({ host: '127.0.0.1', port: 1502, unitId: 1 });
    expect(
      () =>
        new ModbusAdapter('PLC2', {
          client,
          mapping: built.mapping,
          tagAreas: new Map(FAKE_PLC_MOTOR_TAGS.map((t) => [t.name, t.area])),
        }),
    ).toThrow(/COM-E001.*START_PB.*discrete/);
  });
});

describe('ModbusAdapter — vòng kín với FakePlcModbus', () => {
  it('readBlockCount: Q coil 6,7 liên tục → 1 khối đọc', async () => {
    const h = await makeHarness();
    expect(h.adapter.readBlockCount).toBe(1);
  });

  it('khởi động: I sang PLC (ghi) → FB_Motor seal → RUN_CMD về sim (đọc) + quality good', async () => {
    const h = await makeHarness();
    setBool(h.db, 'STOP_OK', true);
    setBool(h.db, 'PERM', true);
    setBool(h.db, 'OVL_OK', true);
    setBool(h.db, 'RUN_FB', true);
    setBool(h.db, 'START_PB', true);
    await waitForLoop(() => h.db.read('RUN_CMD').value === true, h.adapter, h.fake);
    expect(h.db.read('RUN_CMD').quality).toBe('good');
    // Bằng chứng ghi đã sang PLC: input image phía fake nhận đúng.
    expect(h.fake.readInput('START_PB')).toBe(true);
    expect(h.fake.readInput('STOP_OK')).toBe(true);
    expect(h.fake.readInput('RUN_FB')).toBe(true);
    // Dừng: STOP_OK false → seal nhả → RUN_CMD false.
    setBool(h.db, 'STOP_OK', false);
    await waitForLoop(() => h.db.read('RUN_CMD').value === false, h.adapter, h.fake);
  });

  it("onDisconnect zero: fake PLC dừng → RUN_CMD về false, quality 'bad' + COM-I001", async () => {
    const h = await makeHarness({ onDisconnect: 'zero' });
    setBool(h.db, 'STOP_OK', true);
    setBool(h.db, 'PERM', true);
    setBool(h.db, 'OVL_OK', true);
    setBool(h.db, 'RUN_FB', true);
    setBool(h.db, 'START_PB', true);
    await waitForLoop(() => h.db.read('RUN_CMD').value === true, h.adapter, h.fake);
    await h.fake.stop();
    await waitFor(() => h.diags.some((d) => d.code === 'COM-I001'), h.adapter);
    await waitFor(
      () => h.db.read('RUN_CMD').value === false && h.db.read('RUN_CMD').quality === 'bad',
      h.adapter,
    );
  });

  it("COM-W011 giải mã: client trả thiếu thanh ghi cho Real → giữ giá trị cũ, quality 'bad', báo 1 lần", async () => {
    const tags: TagDef[] = [
      { name: 'OUT_R', type: 'Real', area: 'Q', address: '%QD64', controller: 'PLC2', signal: { kind: 'AO' }, initial: 3.5 },
    ];
    const db = new TagDB(tags, new ManualClock());
    const io = new TagDbIoBus(db);
    const diags: Diagnostic[] = [];
    const built = buildModbusMapping(
      brokerTagsForExport(tags, []),
      { ...defaultModbusServerConfig('adapter-test', 'PLC2'), port: 0, unitIds: [1], autoMap: { include: '*', memory: false } },
      undefined,
      { tableFor: adapterTableForTag },
    );
    if (!built.ok) throw new Error(`fixture mapping lỗi: ${built.diagnostics.map((d) => d.message).join('; ')}`);
    // Client stub: kết nối ok nhưng readHolding trả 1 thanh ghi thay vì 2
    // mà Real cần → decode ném RANGE → updateQBad.
    const stubClient = {
      connect: () => Promise.resolve(),
      disconnect: () => Promise.resolve(),
      readHolding: () => Promise.resolve([1]),
      readCoils: () => Promise.resolve([]),
      readDiscrete: () => Promise.resolve([]),
      readInput: () => Promise.resolve([]),
    } as unknown as ModbusTcpClient;
    const adapter = new ModbusAdapter('PLC2', {
      client: stubClient,
      mapping: built.mapping,
      tagAreas: new Map([['OUT_R', 'Q' as const]]),
      pollMs: 10,
      writeMs: 10,
      onDiagnostic: (d) => {
        diags.push(d);
      },
    });
    adapters.push(adapter);
    const cfg: ControllerConfig = {
      id: 'PLC2',
      def: { id: 'PLC2', mode: 'external', adapter: 'modbus', endpoint: 'tcp://127.0.0.1:1502', config: {} },
      stepMs: 10,
      scanPeriodMs: 10,
      tags,
    };
    await adapter.init(cfg, io);
    await waitFor(() => diags.some((d) => d.code === 'COM-W011'), adapter);
    expect(db.read('OUT_R').value).toBe(3.5);
    expect(db.read('OUT_R').quality).toBe('bad');
    await sleep(60);
    expect(diags.filter((d) => d.code === 'COM-W011')).toHaveLength(1);
  });
});

describe('modbusAdapterExtension — factory qua createSimulation', () => {
  function makeProject(controllers: ControllerDef[], tags: TagDef[] = FAKE_PLC_MOTOR_TAGS): SimulationProject {
    const config: ProjectConfig = {
      schemaVersion: 1,
      name: 'Modbus Adapter Factory',
      language: 'vi',
      seed: 1,
      simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
      files: { tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/', plant: 'plant/equipment.yaml' },
      controllers,
    };
    return { config, tags, catalog: createTagCatalog(tags), diagnostics: [] };
  }

  it("endpoint đúng → controller ModbusAdapter, kind 'external'", async () => {
    const fake = new FakePlcModbus();
    fakes.push(fake);
    const port = await fake.start();
    const def: ControllerDef = {
      id: 'PLC2',
      mode: 'external',
      adapter: 'modbus',
      endpoint: `tcp://127.0.0.1:${String(port)}`,
      config: {},
    };
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [modbusAdapterExtension()],
    });
    expect(bundle.controllers).toHaveLength(1);
    const adapter = bundle.controllers[0] as ModbusAdapter;
    expect(adapter).toBeInstanceOf(ModbusAdapter);
    expect(adapter.kind).toBe('external');
    adapters.push(adapter);
  });

  it('endpoint sai → SIM-E001, controller bị bỏ qua (OQ-025)', async () => {
    const def: ControllerDef = {
      id: 'PLC2',
      mode: 'external',
      adapter: 'modbus',
      endpoint: 'http://localhost:1502',
      config: {},
    };
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [modbusAdapterExtension()],
    });
    expect(bundle.controllers).toHaveLength(0);
    expect(bundle.diagnostics.some((d) => d.code === 'SIM-E001' && d.message.includes('COM-E001'))).toBe(true);
  });

  it('file mapping YAML: autoMap off trong file thắng config; chỉ tag trong file được map', async () => {
    const fake = new FakePlcModbus();
    fakes.push(fake);
    const port = await fake.start();
    const def: ControllerDef = {
      id: 'PLC2',
      mode: 'external',
      adapter: 'modbus',
      endpoint: `tcp://127.0.0.1:${String(port)}`,
      config: { mapping: 'comms/modbus.yaml', autoMap: { enabled: true } },
    };
    const yaml = 'map:\n  - tag: RUN_CMD\n    table: coil\n    address: 100\nautoMap:\n  enabled: false\n';
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [
        modbusAdapterExtension({
          projectDir: '/proj',
          readFile: (p) => {
            expect(p).toBe('/proj/comms/modbus.yaml');
            return Promise.resolve(yaml);
          },
        }),
      ],
    });
    expect(bundle.controllers).toHaveLength(1);
    const adapter = bundle.controllers[0] as ModbusAdapter;
    adapters.push(adapter);
    // Chỉ RUN_CMD (Q) được map → đúng 1 khối đọc; START_PB không map nên
    // không có trong mapping (autoMap off).
    expect(adapter.readBlockCount).toBe(1);
  });

  it('khai mapping nhưng không có projectDir → SIM-E001', async () => {
    const def: ControllerDef = {
      id: 'PLC2',
      mode: 'external',
      adapter: 'modbus',
      endpoint: 'tcp://127.0.0.1:1502',
      config: { mapping: 'comms/modbus.yaml' },
    };
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [modbusAdapterExtension()],
    });
    expect(bundle.controllers).toHaveLength(0);
    expect(bundle.diagnostics.some((d) => d.code === 'SIM-E001')).toBe(true);
  });
});
