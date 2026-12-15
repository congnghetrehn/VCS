// Test `vcs s7 probe` — @vcs/cli (M5 §7.4, P5.5: probe ≥ 8).
// Fixture: S7TcpServer thật (TagBroker + StubController) trên cổng OS cấp;
// gọi trực tiếp s7ProbeCommand với console capture (không spawn).
import { afterEach, describe, expect, it, vi } from 'vitest';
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
import { buildS7Mapping, S7TcpServer, type S7ServerRuntimeConfig } from '@vcs/comms';
import { s7ProbeCommand } from './s7.js';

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
    { name: 'DI_Start', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1', signal: { kind: 'DI' }, initial: false },
    { name: 'DO_Run', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC1', signal: { kind: 'DO' }, initial: true },
    { name: 'M_Flag', type: 'Bool', area: 'M', address: '%M0.0', controller: 'PLC1' },
    { name: 'M_Count', type: 'DInt', area: 'M', address: '%MW2', controller: 'PLC1' },
    { name: 'DB_Word', type: 'Word', area: 'DB', address: 'DB1.DBW0', controller: 'PLC1' },
  ];
}

const servers: S7TcpServer[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) {
    try {
      await s.stop();
    } catch {
      // Server đã stop trong test — bỏ qua.
    }
  }
});

async function makeServer(): Promise<{ server: S7TcpServer; port: number }> {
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
    name: 'S7 Probe Fixture',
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
  stub.mem.set('DB_Word', 0x1234);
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
  const cfg: S7ServerRuntimeConfig = {
    id: 's7-1',
    controller: 'PLC1',
    host: '127.0.0.1',
    port: 0,
    rackSlot: [[0, 1]],
    unmapped: 'store',
    limits: { maxConnections: 8, pduSize: 480 },
  };
  const built = buildS7Mapping(broker.list(), cfg.id, cfg.controller);
  if (!built.ok) throw new Error(`fixture mapping lỗi: ${built.diagnostics.map((d) => d.message).join('; ')}`);
  const server = new S7TcpServer({ broker, mapping: built.mapping, config: cfg });
  servers.push(server);
  await server.start();
  const port = server.port;
  if (port === 0) throw new Error('server chưa bind cổng');
  return { server, port };
}

function capture(): { lines: string[]; restore: () => void } {
  const lines: string[] = [];
  const logSpy = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  });
  const errSpy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  });
  return {
    lines,
    restore: () => {
      logSpy.mockRestore();
      errSpy.mockRestore();
    },
  };
}

describe('vcs s7 probe', () => {
  it('server thật → exit 0, in order code + trạng thái run + DB1/M/I', async () => {
    const { port } = await makeServer();
    const c = capture();
    try {
      const code = await s7ProbeCommand('127.0.0.1', { port: String(port) });
      expect(code).toBe(0);
      const out = c.lines.join('\n');
      expect(out).toContain('order code: VCS-S7-SIM-0001 V0.1.0');
      expect(out).toContain('CPU: VCS S7 Server / PLC1 (S/N VCS-SIM-000001)');
      expect(out).toContain('trạng thái: run');
      expect(out).toContain('DB1 [0..4]: 12 34 00 00');
      expect(out).toContain('M [0..4]: 01 00 00 01');
      expect(out).toContain('I [0..4]: 00 00 00 00');
      expect(out).toContain('OK — kết nối S7 thành công');
    } finally {
      c.restore();
    }
  });

  it('--json → exit 0, JSON parse được, có orderCode + cpuState', async () => {
    const { port } = await makeServer();
    const c = capture();
    try {
      const code = await s7ProbeCommand('127.0.0.1', { port: String(port), json: true });
      expect(code).toBe(0);
      const parsed = JSON.parse(c.lines.join('\n')) as { host: string; orderCode: string; cpuState: string };
      expect(parsed.host).toBe('127.0.0.1');
      expect(parsed.orderCode).toBe('VCS-S7-SIM-0001 V0.1.0');
      expect(parsed.cpuState).toBe('run');
    } finally {
      c.restore();
    }
  });

  it('--db 9 (DB không có tag) → exit 0, cảnh báo mã 0x0a cho DB9', async () => {
    const { port } = await makeServer();
    const c = capture();
    try {
      const code = await s7ProbeCommand('127.0.0.1', { port: String(port), db: '9' });
      expect(code).toBe(0);
      expect(c.lines.join('\n')).toContain('DB9 [0..4]: mã 0x0a');
    } finally {
      c.restore();
    }
  });

  it('--db 1 --offset 2 --len 2 → đọc đúng 2 byte tại offset 2', async () => {
    const { port } = await makeServer();
    const c = capture();
    try {
      const code = await s7ProbeCommand('127.0.0.1', { port: String(port), db: '1', offset: '2', len: '2' });
      expect(code).toBe(0);
      expect(c.lines.join('\n')).toContain('DB1 [2..4]: 00 00');
    } finally {
      c.restore();
    }
  });

  it('cổng đóng → exit 2 + checklist PUT/GET', async () => {
    const { server, port } = await makeServer();
    await server.stop();
    const c = capture();
    try {
      const code = await s7ProbeCommand('127.0.0.1', { port: String(port), timeout: '500' });
      expect(code).toBe(2);
      const out = c.lines.join('\n');
      expect(out).toContain('không kết nối được');
      expect(out).toContain('PUT/GET');
      expect(out).toContain('rack/slot');
      expect(out).toContain('optimized block access');
    } finally {
      c.restore();
    }
  });

  it('slot sai (server chỉ nhận slot 1, probe slot 2) → exit 2', async () => {
    const { port } = await makeServer();
    const c = capture();
    try {
      const code = await s7ProbeCommand('127.0.0.1', { port: String(port), slot: '2', timeout: '500' });
      expect(code).toBe(2);
      expect(c.lines.join('\n')).toContain('PUT/GET');
    } finally {
      c.restore();
    }
  });

  it('thiếu host → exit 3', async () => {
    const c = capture();
    try {
      expect(await s7ProbeCommand(undefined, {})).toBe(3);
      expect(await s7ProbeCommand('   ', {})).toBe(3);
    } finally {
      c.restore();
    }
  });

  it('--rack 8 → exit 3', async () => {
    const c = capture();
    try {
      expect(await s7ProbeCommand('127.0.0.1', { rack: '8' })).toBe(3);
    } finally {
      c.restore();
    }
  });

  it('--slot abc → exit 3', async () => {
    const c = capture();
    try {
      expect(await s7ProbeCommand('127.0.0.1', { slot: 'abc' })).toBe(3);
    } finally {
      c.restore();
    }
  });

  it('--db 0 → exit 3; --len 0 → exit 3; --len 241 → exit 3', async () => {
    const c = capture();
    try {
      expect(await s7ProbeCommand('127.0.0.1', { db: '0' })).toBe(3);
      expect(await s7ProbeCommand('127.0.0.1', { len: '0' })).toBe(3);
      expect(await s7ProbeCommand('127.0.0.1', { len: '241' })).toBe(3);
    } finally {
      c.restore();
    }
  });

  it('--timeout 0 → exit 3; --port 70000 → exit 3', async () => {
    const c = capture();
    try {
      expect(await s7ProbeCommand('127.0.0.1', { timeout: '0' })).toBe(3);
      expect(await s7ProbeCommand('127.0.0.1', { port: '70000' })).toBe(3);
    } finally {
      c.restore();
    }
  });
});
