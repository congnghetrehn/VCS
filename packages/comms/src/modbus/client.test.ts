// Test Modbus TCP client — @vcs/comms (M4 §6.5, §13.1: client ≥ 10).
// Fixture: ModbusTcpServer thật (P4.2) trên TagBroker + black-hole server
// cho timeout. Mapping (autoMap, addressBase 0, controller PLC1):
//   discrete: DI_Start 0 | coil: DO_Run 0 (read-only), Free_Bool 1
//   input: AI_Temp 0 (=25) | holding: AO_Speed 0-1 (DInt -70000, read-only),
//   Free_Int 2 (=100).
import { createServer, type Server as NetServer } from 'node:net';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { createTagCatalog, type ProjectConfig, type TagDef } from '@vcs/schemas';
import {
  ManualClock,
  SimulationOrchestrator,
  TagBroker,
  TagDB,
  TagDbIoBus,
} from '@vcs/kernel';
import type { BrokerHooks, SimulationBundle, SimulationProject } from '@vcs/kernel';
import { ModbusClientError } from './errors.js';
import { decodeValueFromRegisters } from './encoding.js';
import { groupBlocks, ModbusTcpClient } from './client.js';
import { defaultModbusServerConfig, type ModbusServerConfig } from './config.js';
import { buildModbusMapping } from './mapping.js';
import { ModbusTcpServer } from './server.js';

function defs(): TagDef[] {
  return [
    { name: 'DI_Start', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1', signal: { kind: 'DI' }, initial: true },
    { name: 'DO_Run', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC1', signal: { kind: 'DO' }, initial: false },
    { name: 'Free_Bool', type: 'Bool', area: 'I', address: '%I0.1', controller: 'PLC1', initial: false },
    { name: 'AI_Temp', type: 'Int', area: 'I', address: '%IW64', controller: 'PLC1', signal: { kind: 'AI' }, initial: 25 },
    { name: 'AO_Speed', type: 'DInt', area: 'Q', address: '%QW64', controller: 'PLC1', signal: { kind: 'AO' }, initial: -70000 },
    { name: 'Free_Int', type: 'Int', area: 'I', address: '%IW66', controller: 'PLC1', initial: 100 },
  ];
}

function makeBroker(ds: TagDef[] = defs()): { broker: TagBroker; tags: TagDB } {
  const clock = new ManualClock();
  const tags = new TagDB(
    ds.filter((d) => d.area === 'I' || d.area === 'Q'),
    clock,
  );
  const io = new TagDbIoBus(tags);
  const sim = new SimulationOrchestrator(tags, clock, io, { stepMs: 10, seed: 1 });
  const config: ProjectConfig = {
    schemaVersion: 1,
    name: 'Modbus Client Fixture',
    language: 'vi',
    seed: 1,
    simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
    files: { tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/', plant: 'plant/equipment.yaml' },
    controllers: [{ id: 'PLC1', mode: 'builtin', vendor: 'demo', model: 'stub', config: {} }],
  };
  const project: SimulationProject = { config, tags: ds, catalog: createTagCatalog(ds), diagnostics: [] };
  const bundle: SimulationBundle = { sim, tags, clock, io, project, controllers: [], diagnostics: [] };
  const broker = new TagBroker(bundle, { now: () => 1000 });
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
  return { broker, tags };
}

async function startServer(): Promise<{ broker: TagBroker; server: ModbusTcpServer; port: number }> {
  const { broker } = makeBroker();
  const cfg: ModbusServerConfig = { ...defaultModbusServerConfig('modbus1', 'PLC1'), port: 0 };
  const built = buildModbusMapping(broker.list(), cfg);
  if (!built.ok) throw new Error(`fixture mapping lỗi: ${built.diagnostics.map((d) => d.message).join('; ')}`);
  const server = new ModbusTcpServer({ broker, mapping: built.mapping, config: cfg });
  await server.start();
  return { broker, server, port: server.port };
}

describe('groupBlocks', () => {
  it('rỗng → []; liên tục gộp; lỗ ≤ gapMax gộp; lỗ > gapMax tách', () => {
    expect(groupBlocks([], 4, 125)).toEqual([]);
    expect(groupBlocks([{ address: 0, regs: 1 }, { address: 1, regs: 1 }, { address: 2, regs: 2 }], 4, 125)).toEqual([
      { start: 0, end: 4 },
    ]);
    expect(groupBlocks([{ address: 0, regs: 1 }, { address: 5, regs: 1 }], 4, 125)).toEqual([{ start: 0, end: 6 }]);
    expect(groupBlocks([{ address: 0, regs: 1 }, { address: 6, regs: 1 }], 4, 125)).toEqual([
      { start: 0, end: 1 },
      { start: 6, end: 7 },
    ]);
  });

  it('vượt maxBlock → tách tại ranh giới entry; đầu vào chưa sắp xếp vẫn đúng', () => {
    expect(groupBlocks([{ address: 0, regs: 60 }, { address: 60, regs: 60 }, { address: 120, regs: 10 }], 4, 100)).toEqual([
      { start: 0, end: 60 },
      { start: 60, end: 130 },
    ]);
    // Đầu vào chưa sắp xếp: sort trước rồi gộp (gap 5−1 = 4 ≤ gapMax 4).
    // (Kỳ vọng cũ {0,11} với address 10 là sai tính tay: gap 9 > 4 phải tách.)
    expect(groupBlocks([{ address: 5, regs: 1 }, { address: 0, regs: 1 }], 4, 125)).toEqual([{ start: 0, end: 6 }]);
  });
});

describe('ModbusTcpClient — đọc/ghi qua server thật', () => {
  let ctx: { broker: TagBroker; server: ModbusTcpServer; port: number };
  let client: ModbusTcpClient;

  beforeEach(async () => {
    ctx = await startServer();
    client = new ModbusTcpClient({ host: '127.0.0.1', port: ctx.port });
    await client.connect();
  });

  afterEach(async () => {
    await client.disconnect();
    await ctx.server.stop();
    ctx.broker.stop();
  });

  it('đọc 4 bảng đúng giá trị ban đầu', async () => {
    expect(await client.readDiscrete(0, 1)).toEqual([true]);
    expect(await client.readCoils(0, 2)).toEqual([false, false]);
    expect(await client.readInput(0, 1)).toEqual([25]);
    expect(await client.readHolding(2, 1)).toEqual([100]);
  });

  it('readHolding trả thanh ghi thô: DInt -70000 ở 0-1 giải mã lại đúng (ABCD)', async () => {
    const regs = await client.readHolding(0, 2);
    expect(regs).toHaveLength(2);
    expect(decodeValueFromRegisters('DInt', regs, 'ABCD')).toBe(-70000);
  });

  it('ghi coil Free_Bool (1) rồi đọc lại = true; ghi holding Free_Int (2) rồi đọc lại', async () => {
    await client.writeCoil(1, true);
    expect(await client.readCoils(1, 1)).toEqual([true]);
    await client.writeCoils(1, [false]);
    expect(await client.readCoils(1, 1)).toEqual([false]);
    await client.writeRegister(2, 456);
    expect(await client.readHolding(2, 1)).toEqual([456]);
    await client.writeRegisters(2, [789]);
    expect(await client.readHolding(2, 1)).toEqual([789]);
  });

  it('ghi coil read-only (DO_Run 0) → EXCEPTION 3 (readOnlyException)', async () => {
    await expect(client.writeCoil(0, true)).rejects.toMatchObject({ code: 'EXCEPTION', exception: 3 });
  });

  it('đọc vùng chưa map (coil 99) → EXCEPTION 2', async () => {
    await expect(client.readCoils(99, 1)).rejects.toMatchObject({ code: 'EXCEPTION', exception: 2 });
  });

  it('3 yêu cầu đồng thời đều trả đúng (txId khớp từng phản hồi)', async () => {
    const [a, b, c] = await Promise.all([
      client.readDiscrete(0, 1),
      client.readHolding(2, 1),
      client.readInput(0, 1),
    ]);
    expect(a).toEqual([true]);
    expect(b).toEqual([100]);
    expect(c).toEqual([25]);
    expect(client.stats.requests).toBe(3);
  });

  it('disconnect rồi yêu cầu → CONNECTION ngay (không treo)', async () => {
    await client.disconnect();
    expect(client.connected).toBe(false);
    await expect(client.readCoils(0, 1)).rejects.toBeInstanceOf(ModbusClientError);
    await expect(client.readCoils(0, 1)).rejects.toMatchObject({ code: 'CONNECTION' });
  });

  it('constructor validate: port/unitId/timeout/retries sai → RangeError', () => {
    expect(() => new ModbusTcpClient({ host: '127.0.0.1', port: 0 })).toThrow(RangeError);
    expect(() => new ModbusTcpClient({ host: '127.0.0.1', port: 1502, unitId: 256 })).toThrow(RangeError);
    expect(() => new ModbusTcpClient({ host: '127.0.0.1', port: 1502, timeoutMs: 0 })).toThrow(RangeError);
    expect(() => new ModbusTcpClient({ host: '127.0.0.1', port: 1502, retries: -1 })).toThrow(RangeError);
  });
});

describe('ModbusTcpClient — timeout / nối lỗi', () => {
  let blackhole: NetServer;
  let blackholePort: number;

  beforeEach(async () => {
    blackhole = createServer((socket) => {
      // Nhận kết nối nhưng không bao giờ trả lời.
      socket.on('data', () => {});
    });
    await new Promise<void>((resolve) => {
      blackhole.listen(0, '127.0.0.1', () => {
        blackholePort = (blackhole.address() as { port: number }).port;
        resolve();
      });
    });
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => {
      blackhole.close(() => {
        resolve();
      });
    });
  });

  it('black-hole: timeout sau hết retry → TIMEOUT; stats đếm timeout + retried', async () => {
    const client = new ModbusTcpClient({ host: '127.0.0.1', port: blackholePort, timeoutMs: 50, retries: 1 });
    try {
      await client.connect();
      await expect(client.readCoils(0, 1)).rejects.toMatchObject({ code: 'TIMEOUT' });
      expect(client.stats.timeouts).toBe(2);
      expect(client.stats.retried).toBe(1);
    } finally {
      await client.disconnect();
    }
  });

  it('connect tới cổng đóng → CONNECTION', async () => {
    const client = new ModbusTcpClient({ host: '127.0.0.1', port: 1, timeoutMs: 500 });
    await expect(client.connect()).rejects.toMatchObject({ code: 'CONNECTION' });
  });
});
