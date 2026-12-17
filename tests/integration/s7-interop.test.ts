// Test interop S7 — @vcs/comms server ↔ client độc lập (M5 §7, §13.1, D5).
// nodes7 (devDep, chạy mọi nơi incl. CI) + python-snap7 (chạy khi import
// được, `skipIf` khi không có ở local; CI đặt VCS_REQUIRE_SNAP7=1 sau khi
// pip install python-snap7 — thiếu snap7 khi đó là FAIL rõ, không skip
// im lặng, OQ-434/T-OQ-017).
// Fixture: S7TcpServer thật (TagBroker + StubController) trên cổng OS cấp.
import { execFile, execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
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
import NodeS7 from 'nodes7';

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
    { name: 'AI_Temp', type: 'Int', area: 'I', address: '%IW64', controller: 'PLC1', signal: { kind: 'AI' }, initial: 25 },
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

async function makeServer(): Promise<{ port: number }> {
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
    name: 'S7 Interop Fixture',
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
  return { port };
}

/** nodes7: promise hóa API callback. */
function nodes7Connect(conn: NodeS7, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    conn.initiateConnection({ port, host: '127.0.0.1', rack: 0, slot: 1, debug: false }, (err) => {
      if (err !== undefined) reject(err);
      else resolve();
    });
  });
}

function nodes7ReadAll(conn: NodeS7): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    conn.readAllItems((bad, values) => {
      if (bad) reject(new Error('nodes7 readAllItems báo lỗi'));
      else resolve(values);
    });
  });
}

function nodes7Write(conn: NodeS7, items: string | string[], values: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    conn.writeItems(items, values, (bad) => {
      if (bad) reject(new Error('nodes7 writeItems báo lỗi'));
      else resolve();
    });
  });
}

function nodes7Drop(conn: NodeS7): Promise<void> {
  return new Promise((resolve) => {
    conn.dropConnection(() => { resolve(); });
  });
}

/**
 * python-snap7 có import được không — trả về PYTHONPATH (user site) dùng
 * được, hoặc undefined để test skip. Chạy 1 lần lúc nạp module.
 */
function snap7PythonPath(): string | undefined {
  const tryImport = (pythonPath: string | undefined): boolean => {
    try {
      execFileSync('python3', ['-c', 'import snap7'], {
        timeout: 15000,
        // Im tiếng — probe thất bại chỉ để lại exit code, không in traceback.
        stdio: ['ignore', 'ignore', 'ignore'],
        env: pythonPath === undefined ? process.env : { ...process.env, PYTHONPATH: pythonPath },
      });
      return true;
    } catch {
      return false;
    }
  };
  // 1. Mặc định (venv / system-wide).
  if (tryImport(undefined)) return '';
  // 2. User site (pip install --user) — môi trường sandbox đặt
  // PYTHONNOUSERSITE=1 nên `python3 -m site --user-site` exit 1 dù vẫn in
  // path; dùng site.getuserbase() thay cho nó.
  try {
    const userSite = execFileSync(
      'python3',
      ['-c', "import site, sys; print(site.getuserbase() + '/lib/python%d.%d/site-packages' % sys.version_info[:2])"],
      { encoding: 'utf8', timeout: 15000 },
    ).trim();
    if (userSite !== '' && tryImport(userSite)) return userSite;
  } catch {
    // Không lấy được user site — bỏ qua, test sẽ skip.
  }
  return undefined;
}

const SNAP7_PYTHONPATH = snap7PythonPath();
const REQUIRE_SNAP7 = process.env['VCS_REQUIRE_SNAP7'] === '1';

describe('S7 interop — nodes7 (client độc lập)', () => {
  it('đọc DB1/M/I/Q khớp giá trị server', async () => {
    const { port } = await makeServer();
    const conn = new NodeS7();
    try {
      await nodes7Connect(conn, port);
      conn.setTranslationCB((tag) => {
        const map: Record<string, string> = {
          DB_WORD: 'DB1,INT0',
          M_FLAG: 'M0.0',
          M_COUNT: 'MD2',
          I_START: 'I0.0',
          Q_RUN: 'Q0.0',
        };
        return map[tag];
      });
      conn.addItems(['DB_WORD', 'M_FLAG', 'M_COUNT', 'I_START', 'Q_RUN']);
      const values = await nodes7ReadAll(conn);
      expect(values.DB_WORD).toBe(0x1234);
      expect(values.M_FLAG).toBe(true);
      expect(values.M_COUNT).toBe(70000);
      expect(values.I_START).toBe(false);
      expect(values.Q_RUN).toBe(true);
    } finally {
      await nodes7Drop(conn);
    }
  });

  it('ghi M_Count=70001 + M_Flag=false qua nodes7, đọc lại khớp', async () => {
    const { port } = await makeServer();
    const conn = new NodeS7();
    try {
      await nodes7Connect(conn, port);
      conn.setTranslationCB((tag) => {
        const map: Record<string, string> = { M_FLAG: 'M0.0', M_COUNT: 'MD2' };
        return map[tag];
      });
      conn.addItems(['M_FLAG', 'M_COUNT']);
      await nodes7Write(conn, 'M_COUNT', 70001);
      await nodes7Write(conn, 'M_FLAG', false);
      const values = await nodes7ReadAll(conn);
      expect(values.M_COUNT).toBe(70001);
      expect(values.M_FLAG).toBe(false);
    } finally {
      await nodes7Drop(conn);
    }
  });
});

describe('S7 interop — VCS_REQUIRE_SNAP7 (OQ-434, T-OQ-017)', () => {
  it('VCS_REQUIRE_SNAP7=1 thì snap7 phải import được (không skip im lặng)', () => {
    if (REQUIRE_SNAP7) {
      expect(
        SNAP7_PYTHONPATH,
        'VCS_REQUIRE_SNAP7=1 nhưng python3 không import được snap7 — CI phải pip install python-snap7 trước',
      ).not.toBeUndefined();
    }
  });
});

describe.skipIf(SNAP7_PYTHONPATH === undefined && !REQUIRE_SNAP7)('S7 interop — python-snap7 (client độc lập)', () => {
  it('đọc/ghi + CPU info/state khớp server', async () => {
    const { port } = await makeServer();
    const script = new URL('./s7-interop-snap7.py', import.meta.url);
    const out = await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
      execFile(
        'python3',
        [script.pathname, String(port)],
        { timeout: 15000, env: { ...process.env, PYTHONPATH: SNAP7_PYTHONPATH as string } },
        (err, stdout, stderr) => {
          if (err !== null) reject(new Error(`snap7 script lỗi: ${err.message}\n${stderr}`));
          else resolve({ stdout, stderr });
        },
      );
    });
    const data = JSON.parse(out.stdout) as {
      db1: number[];
      m: number[];
      i: number[];
      q: number[];
      moduleTypeName: string;
      moduleName: string;
      serialNumber: string;
      cpuState: string;
      mCountAfterWrite: number;
    };
    expect(data.db1).toEqual([0x12, 0x34, 0x00, 0x00]);
    expect(data.m).toEqual([0x01, 0x00, 0x00, 0x01]); // M_Flag + M_Count 70000.
    expect(data.i).toEqual([0x00, 0x00, 0x00, 0x00]);
    expect(data.q).toEqual([0x01, 0x00, 0x00, 0x00]); // DO_Run=true.
    expect(data.moduleTypeName).toBe('VCS S7 Server');
    expect(data.moduleName).toBe('PLC1');
    expect(data.serialNumber).toBe('VCS-SIM-000001');
    expect(data.cpuState).toBe('S7CpuStatusRun');
    expect(data.mCountAfterWrite).toBe(70001);
  });
});
