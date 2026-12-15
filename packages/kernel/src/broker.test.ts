// Test TagBroker (M4 §4.1–§4.3, §12.1: ≥ 30).
// Fixture: 5 tag I/Q + 4 tag M/DB, controller PLC1; stub introspectable
// thay controller thật (đọc/ghi M/DB qua map trong bộ nhớ).
import { describe, expect, it } from 'vitest';
import { createTagCatalog } from '@vcs/schemas';
import type { Diagnostic, ProjectConfig, TagDef, TagValue } from '@vcs/schemas';
import {
  ManualClock,
  SimulationOrchestrator,
  TagBroker,
  TagDB,
  TagDbIoBus,
} from './index.js';
import type {
  BrokerChange,
  BrokerHooks,
  ControllerAdapter,
  ControllerDiagnostics,
  ControllerIntrospection,
  SimulationBundle,
  SimulationProject,
  TagHandle,
} from './index.js';

function brokerDefs(): TagDef[] {
  return [
    { name: 'BTN_START', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1', signal: { kind: 'DI' } },
    { name: 'SW_AUTO', type: 'Bool', area: 'I', address: '%I0.1', controller: 'PLC1', signal: { kind: 'DI' } },
    {
      name: 'PT01',
      type: 'Int',
      area: 'I',
      address: '%IW64',
      controller: 'PLC1',
      signal: { kind: 'AI', scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 10, unit: 'bar' } },
    },
    { name: 'LAMP_RUN', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC1', signal: { kind: 'DO' } },
    { name: 'SCAN_CNT', type: 'Int', area: 'Q', address: '%QW64', controller: 'PLC1', signal: { kind: 'AO' } },
    { name: 'M_FLAG', type: 'Bool', area: 'M', address: '%M0.0', controller: 'PLC1' },
    { name: 'M_CNT', type: 'Int', area: 'M', address: '%MW2', controller: 'PLC1' },
    { name: 'DB1_VAL', type: 'Int', area: 'DB', address: '%DB1.DBW0', controller: 'PLC1', initial: 7 },
    { name: 'DB1_FLAG', type: 'Bool', area: 'DB', address: '%DB1.DBX2.0', controller: 'PLC1' },
  ];
}

/** Controller stub introspectable: M/DB sống trong map (ref = tên tag). */
class StubController implements ControllerAdapter, ControllerIntrospection {
  readonly id = 'PLC1';
  readonly kind = 'builtin' as const;
  /** Không readonly — restore() gán lại map (như LoopbackController). */
  mem = new Map<string, TagValue>();
  readCalls: string[] = [];
  writeCalls: Array<[string, TagValue]> = [];
  failRead = false;
  failWrite = false;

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
    this.readCalls.push(ref);
    if (this.failRead) throw new Error(`stub read fail ${ref}`);
    if (!this.mem.has(ref)) throw new Error(`stub: không biết ref '${ref}'`);
    return this.mem.get(ref) as TagValue;
  }
  write(ref: string, v: TagValue): void {
    this.writeCalls.push([ref, v]);
    if (this.failWrite) throw new Error(`stub write fail ${ref}`);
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

/** Timer wall giả: tick() chạy callback theo tay, đếm lần tạo/xóa. */
class FakeTimer {
  cb: (() => void) | undefined;
  ms = 0;
  created = 0;
  cleared = 0;
  readonly setIntervalFn = (cb: () => void, ms: number): unknown => {
    this.cb = cb;
    this.ms = ms;
    this.created += 1;
    return 1;
  };
  readonly clearIntervalFn = (): void => {
    this.cb = undefined;
    this.cleared += 1;
  };
  tick(): void {
    this.cb?.();
  }
}

interface Fixture {
  bundle: SimulationBundle;
  tags: TagDB;
  clock: ManualClock;
  sim: SimulationOrchestrator;
  stub: StubController | undefined;
  wall: { ms: number };
  timer: FakeTimer;
  diags: Diagnostic[];
}

function makeFixture(opts: { introspectable?: boolean } = {}): Fixture {
  const defs = brokerDefs();
  const clock = new ManualClock();
  const iq = defs.filter((d) => d.area === 'I' || d.area === 'Q');
  const tags = new TagDB(iq, clock);
  const io = new TagDbIoBus(tags);
  const sim = new SimulationOrchestrator(tags, clock, io, { stepMs: 10, seed: 1 });
  const config: ProjectConfig = {
    schemaVersion: 1,
    name: 'Broker Fixture',
    language: 'vi',
    seed: 1,
    simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
    files: { tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/', plant: 'plant/equipment.yaml' },
    controllers: [{ id: 'PLC1', mode: 'builtin', vendor: 'demo', model: 'stub', config: {} }],
  };
  const project: SimulationProject = { config, tags: defs, catalog: createTagCatalog(defs), diagnostics: [] };
  const stub = opts.introspectable === true ? new StubController() : undefined;
  const bundle: SimulationBundle = {
    sim,
    tags,
    clock,
    io,
    project,
    controllers: stub === undefined ? [] : [stub],
    diagnostics: [],
  };
  const diags: Diagnostic[] = [];
  sim.on('diagnostic', (d) => diags.push(d));
  return { bundle, tags, clock, sim, stub, wall: { ms: 1000 }, timer: new FakeTimer(), diags };
}

function makeBroker(fx: Fixture): TagBroker {
  return new TagBroker(fx.bundle, {
    now: () => fx.wall.ms,
    setIntervalFn: fx.timer.setIntervalFn,
    clearIntervalFn: fx.timer.clearIntervalFn,
  });
}

/** Hooks như SimulationService nối: post → sim.post, dừng → applyInbox + flush. */
function attach(fx: Fixture, broker: TagBroker, opts: { running?: boolean; onDiagnostic?: BrokerHooks['onDiagnostic'] } = {}): void {
  const running = opts.running ?? false;
  // exactOptionalPropertyTypes: chỉ gán onDiagnostic khi có (không gán undefined tường minh).
  const hooks: BrokerHooks = {
    post: (cmd) => {
      fx.sim.post(cmd);
    },
    applyIfIdle: () => {
      if (!running) {
        fx.sim.applyInbox();
        fx.tags.flush();
      }
    },
    isRunning: () => running,
  };
  if (opts.onDiagnostic !== undefined) hooks.onDiagnostic = opts.onDiagnostic;
  broker.attach(hooks);
}

describe('TagBroker.list/get (M4 §4.1)', () => {
  it('list() trả đủ 9 tag theo thứ tự catalog, gồm M/DB', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    expect(broker.list().map((t) => t.name)).toEqual([
      'BTN_START',
      'SW_AUTO',
      'PT01',
      'LAMP_RUN',
      'SCAN_CNT',
      'M_FLAG',
      'M_CNT',
      'DB1_VAL',
      'DB1_FLAG',
    ]);
    broker.stop();
  });

  it('list() DI/AI → owner free, writable true; DO/AO → owner controller, writable false; M/DB không introspection → owner controller-memory, writable false', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    const byName = new Map(broker.list().map((t) => [t.name, t]));
    expect(byName.get('BTN_START')).toMatchObject({ owner: 'free', writable: true, area: 'I' });
    expect(byName.get('PT01')).toMatchObject({ owner: 'free', writable: true, area: 'I' });
    // Owner mặc định TagDB: DO/AO → controller (tags.ts — không phải broker quyết).
    expect(byName.get('LAMP_RUN')).toMatchObject({ owner: 'controller', writable: false, area: 'Q' });
    expect(byName.get('SCAN_CNT')).toMatchObject({ owner: 'controller', writable: false, area: 'Q' });
    expect(byName.get('M_FLAG')).toMatchObject({ owner: 'controller-memory', writable: false, area: 'M' });
    expect(byName.get('DB1_VAL')).toMatchObject({ owner: 'controller-memory', writable: false, area: 'DB' });
    broker.stop();
  });

  it('list() M/DB writable true khi có controller introspectable', () => {
    const fx = makeFixture({ introspectable: true });
    const broker = makeBroker(fx);
    const byName = new Map(broker.list().map((t) => [t.name, t]));
    expect(byName.get('M_FLAG')?.writable).toBe(true);
    expect(byName.get('DB1_VAL')?.writable).toBe(true);
    broker.stop();
  });

  it('list() writable đổi theo owner TagDB lúc gọi (setOwner plant → false)', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    fx.tags.setOwner(fx.tags.handle('LAMP_RUN') as TagHandle, 'plant');
    expect(broker.get('LAMP_RUN')).toMatchObject({ owner: 'plant', writable: false });
    fx.tags.setOwner(fx.tags.handle('LAMP_RUN') as TagHandle, 'free');
    expect(broker.get('LAMP_RUN')).toMatchObject({ owner: 'free', writable: true });
    broker.stop();
  });

  it('get() tag lạ → undefined; get() trả đủ kind/scaling/address/description', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    expect(broker.get('KHONG_CO')).toBeUndefined();
    expect(broker.get('PT01')).toMatchObject({
      type: 'Int',
      area: 'I',
      address: '%IW64',
      controller: 'PLC1',
      kind: 'AI',
      scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 10, unit: 'bar' },
    });
    expect(broker.get('M_FLAG')?.kind).toBeNull();
    broker.stop();
  });
});

describe('TagBroker.read/readMany (M4 §4.1)', () => {
  it('read I/Q → initial, quality good, simTimeMs = clock, tsWallMs = now() lúc dựng', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    expect(broker.read('BTN_START')).toEqual({ value: false, quality: 'good', tsWallMs: 1000, simTimeMs: 0 });
    expect(broker.read('SCAN_CNT')).toEqual({ value: 0, quality: 'good', tsWallMs: 1000, simTimeMs: 0 });
    broker.stop();
  });

  it('read I/Q sau khi đổi + flush → tsWallMs cập nhật theo đồng hồ wall', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    fx.tags.set(fx.tags.handle('BTN_START') as TagHandle, true, 'test');
    fx.wall.ms = 2500;
    fx.tags.flush();
    expect(broker.read('BTN_START').tsWallMs).toBe(2500);
    expect(broker.read('BTN_START').value).toBe(true);
    broker.stop();
  });

  it('read M/DB có introspection → giá trị từ controller, quality good', () => {
    const fx = makeFixture({ introspectable: true });
    fx.stub?.mem.set('M_FLAG', true);
    fx.stub?.mem.set('M_CNT', 42);
    const broker = makeBroker(fx);
    expect(broker.read('M_FLAG')).toEqual({ value: true, quality: 'good', tsWallMs: 1000, simTimeMs: 0 });
    expect(broker.read('M_CNT').value).toBe(42);
    broker.stop();
  });

  it('read M/DB không introspection → bad + initial (DB1_VAL=7) hoặc mặc định kiểu (M_CNT=0, M_FLAG=false)', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    expect(broker.read('DB1_VAL')).toEqual({ value: 7, quality: 'bad', tsWallMs: 1000, simTimeMs: 0 });
    expect(broker.read('M_CNT')).toEqual({ value: 0, quality: 'bad', tsWallMs: 1000, simTimeMs: 0 });
    expect(broker.read('M_FLAG').value).toBe(false);
    broker.stop();
  });

  it('read M/DB controller ném → bad + giá trị mặc định', () => {
    const fx = makeFixture({ introspectable: true });
    if (fx.stub !== undefined) fx.stub.failRead = true;
    const broker = makeBroker(fx);
    expect(broker.read('M_FLAG')).toEqual({ value: false, quality: 'bad', tsWallMs: 1000, simTimeMs: 0 });
    broker.stop();
  });

  it('read tag lạ → ném; readMany giữ thứ tự', () => {
    const fx = makeFixture({ introspectable: true });
    fx.stub?.mem.set('M_FLAG', true);
    const broker = makeBroker(fx);
    expect(() => broker.read('KHONG_CO')).toThrow();
    expect(broker.readMany(['M_FLAG', 'BTN_START', 'DB1_VAL']).map((v) => v.value)).toEqual([true, false, 7]);
    broker.stop();
  });

  it('readMany chứa tên lạ → ném (không trả một phần)', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    expect(() => broker.readMany(['BTN_START', 'NOPE'])).toThrow(
      "TagBroker.read: tag 'NOPE' không tồn tại",
    );
    broker.stop();
  });
});

describe('TagBroker.write (M4 §4.2)', () => {
  it('tag lạ → NOT_FOUND', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    attach(fx, broker);
    expect(broker.write('KHONG_CO', true, 'hmi')).toEqual({
      ok: false,
      code: 'NOT_FOUND',
      message: "tag 'KHONG_CO' không tồn tại",
    });
    broker.stop();
  });

  it('sai kiểu → TYPE; ngoài khoảng Int → RANGE (kiểm trước quyền)', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    attach(fx, broker);
    expect(broker.write('BTN_START', 'x', 'hmi')).toMatchObject({ ok: false, code: 'TYPE' });
    expect(broker.write('SCAN_CNT', 2 ** 31, 'hmi')).toMatchObject({ ok: false, code: 'RANGE' });
    expect(broker.write('SCAN_CNT', 'x', 'hmi')).toMatchObject({ ok: false, code: 'TYPE' });
    broker.stop();
  });

  it('tag plant-owned / controller-owned, nguồn hmi → DENIED', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    attach(fx, broker);
    fx.tags.setOwner(fx.tags.handle('LAMP_RUN') as TagHandle, 'plant');
    fx.tags.setOwner(fx.tags.handle('SCAN_CNT') as TagHandle, 'controller');
    expect(broker.write('LAMP_RUN', true, 'hmi')).toMatchObject({ ok: false, code: 'DENIED' });
    expect(broker.write('SCAN_CNT', 1, 'hmi')).toMatchObject({ ok: false, code: 'DENIED' });
    broker.stop();
  });

  it('M/DB không introspection → DENIED', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    attach(fx, broker);
    expect(broker.write('M_FLAG', true, 'hmi')).toMatchObject({ ok: false, code: 'DENIED' });
    broker.stop();
  });

  it('chưa attach hooks → UNSUPPORTED (không ghi lặng)', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    expect(broker.write('BTN_START', true, 'hmi')).toMatchObject({ ok: false, code: 'UNSUPPORTED' });
    expect(broker.read('BTN_START').value).toBe(false);
    broker.stop();
  });

  it('tag free, tạm dừng → ok + hiệu lực ngay (đọc thấy ngay sau write)', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    attach(fx, broker, { running: false });
    expect(broker.write('BTN_START', true, 'hmi')).toEqual({ ok: true });
    expect(broker.read('BTN_START').value).toBe(true);
    // PT01 là AI (free) — SCAN_CNT là AO (controller-owned) nên gateway bị DENIED.
    expect(broker.write('PT01', 5, 'gateway')).toEqual({ ok: true });
    expect(broker.read('PT01').value).toBe(5);
    broker.stop();
  });

  it('tag free, đang chạy → ok nhưng chưa hiệu lực tới khi stepOnce', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    attach(fx, broker, { running: true });
    expect(broker.write('BTN_START', true, 'hmi')).toEqual({ ok: true });
    expect(broker.read('BTN_START').value).toBe(false);
    fx.sim.stepOnce();
    expect(broker.read('BTN_START').value).toBe(true);
    broker.stop();
  });

  it('M/DB có introspection, tạm dừng → ok + controller.write đúng ref/giá trị', () => {
    const fx = makeFixture({ introspectable: true });
    const broker = makeBroker(fx);
    attach(fx, broker, { running: false });
    expect(broker.write('M_CNT', 9, 'hmi')).toEqual({ ok: true });
    expect(fx.stub?.writeCalls).toEqual([['M_CNT', 9]]);
    expect(broker.read('M_CNT').value).toBe(9);
    broker.stop();
  });

  it('M/DB có introspection, đang chạy → ok nhưng chưa hiệu lực tới khi stepOnce', () => {
    const fx = makeFixture({ introspectable: true });
    const broker = makeBroker(fx);
    attach(fx, broker, { running: true });
    expect(broker.write('M_CNT', 5, 'hmi')).toEqual({ ok: true });
    expect(fx.stub?.mem.get('M_CNT')).toBeUndefined();
    fx.sim.stepOnce();
    expect(fx.stub?.writeCalls).toEqual([['M_CNT', 5]]);
    expect(broker.read('M_CNT').value).toBe(5);
    broker.stop();
  });

  it('M/DB ghi thất bại lúc chạy + có onDiagnostic → COM-W030, không ném', () => {
    const fx = makeFixture({ introspectable: true });
    if (fx.stub !== undefined) fx.stub.failWrite = true;
    const seen: Diagnostic[] = [];
    const broker = makeBroker(fx);
    attach(fx, broker, { running: false, onDiagnostic: (d) => seen.push(d) });
    expect(broker.write('M_FLAG', true, 'hmi')).toEqual({ ok: true });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.code).toBe('COM-W030');
    expect(seen[0]?.severity).toBe('warning');
    expect(fx.diags).toHaveLength(0);
    broker.stop();
  });

  it('M/DB ghi thất bại lúc chạy + không onDiagnostic → drain phát SIM-E001 (vẫn ồn ào)', () => {
    const fx = makeFixture({ introspectable: true });
    if (fx.stub !== undefined) fx.stub.failWrite = true;
    const broker = makeBroker(fx);
    attach(fx, broker, { running: false });
    expect(broker.write('M_FLAG', true, 'hmi')).toEqual({ ok: true });
    expect(fx.diags).toHaveLength(1);
    expect(fx.diags[0]?.code).toBe('SIM-E001');
    expect(fx.diags[0]?.message).toContain('broker:write M_FLAG');
    broker.stop();
  });
});

describe('TagBroker.subscribe (M4 §4.3)', () => {
  it('subscribe I/Q: đổi + flush → cb nhận change đúng tên/giá trị/simTimeMs', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    const seen: BrokerChange[][] = [];
    broker.subscribe(['BTN_START'], (c) => seen.push([...c]));
    fx.tags.set(fx.tags.handle('BTN_START') as TagHandle, true, 'test');
    fx.tags.flush();
    expect(seen).toHaveLength(1);
    expect(seen[0]).toEqual([{ name: 'BTN_START', value: true, quality: 'good', simTimeMs: 0 }]);
    broker.stop();
  });

  it('subscribe lọc tên: chỉ nhận tag trong danh sách', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    const seen: BrokerChange[] = [];
    broker.subscribe(['LAMP_RUN'], (c) => seen.push(...c));
    fx.tags.set(fx.tags.handle('BTN_START') as TagHandle, true, 'test');
    // LAMP_RUN là DO (controller-owned) → ghi trực tiếp phải dùng nguồn 'plc'.
    fx.tags.set(fx.tags.handle('LAMP_RUN') as TagHandle, true, 'plc');
    fx.tags.flush();
    expect(seen.map((c) => c.name)).toEqual(['LAMP_RUN']);
    broker.stop();
  });

  it("subscribe '*' nhận cả thay đổi I/Q", () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    const seen: BrokerChange[] = [];
    broker.subscribe('*', (c) => seen.push(...c));
    // SCAN_CNT là AO (controller-owned) → ghi trực tiếp phải dùng nguồn 'plc'.
    fx.tags.set(fx.tags.handle('SCAN_CNT') as TagHandle, 3, 'plc');
    fx.tags.flush();
    expect(seen.map((c) => c.name)).toEqual(['SCAN_CNT']);
    broker.stop();
  });

  it("subscribe '*' nhận cả thay đổi M/DB khi poll", () => {
    const fx = makeFixture({ introspectable: true });
    fx.stub?.mem.set('M_CNT', 1);
    const broker = makeBroker(fx);
    const seen: BrokerChange[] = [];
    broker.subscribe('*', (c) => seen.push(...c));
    fx.timer.tick();
    expect(seen).toHaveLength(0);
    fx.stub?.mem.set('M_CNT', 2);
    fx.timer.tick();
    expect(seen).toEqual([{ name: 'M_CNT', value: 2, quality: 'good', simTimeMs: 0 }]);
    broker.stop();
  });

  it('subscribe M/DB: baseline không phát; đổi mem + tick → cb nhận change', () => {
    const fx = makeFixture({ introspectable: true });
    fx.stub?.mem.set('M_CNT', 1);
    const broker = makeBroker(fx);
    const seen: BrokerChange[] = [];
    broker.subscribe(['M_CNT'], (c) => seen.push(...c));
    expect(fx.timer.created).toBe(1);
    fx.timer.tick();
    expect(seen).toHaveLength(0);
    fx.stub?.mem.set('M_CNT', 2);
    fx.timer.tick();
    expect(seen).toEqual([{ name: 'M_CNT', value: 2, quality: 'good', simTimeMs: 0 }]);
    broker.stop();
  });

  it('subscribe M/DB: không đổi → tick không phát; NaN không spam', () => {
    const fx = makeFixture({ introspectable: true });
    fx.stub?.mem.set('M_CNT', Number.NaN);
    const broker = makeBroker(fx);
    const seen: BrokerChange[] = [];
    broker.subscribe(['M_CNT'], (c) => seen.push(...c));
    fx.timer.tick();
    fx.timer.tick();
    expect(seen).toHaveLength(0);
    broker.stop();
  });

  it('không subscriber M/DB → không tạo timer; unsub cuối → xóa timer', () => {
    const fx = makeFixture({ introspectable: true });
    const broker = makeBroker(fx);
    const unsub = broker.subscribe(['BTN_START'], () => {});
    expect(fx.timer.created).toBe(0);
    unsub();
    expect(fx.timer.cleared).toBe(0);
    const unsub2 = broker.subscribe(['M_FLAG'], () => {});
    expect(fx.timer.created).toBe(1);
    unsub2();
    expect(fx.timer.cleared).toBe(1);
    broker.stop();
  });

  it('nhiều subscriber M/DB: unsub một vẫn poll, unsub hết mới xóa timer', () => {
    const fx = makeFixture({ introspectable: true });
    const broker = makeBroker(fx);
    const u1 = broker.subscribe(['M_FLAG'], () => {});
    const u2 = broker.subscribe(['M_CNT'], () => {});
    expect(fx.timer.created).toBe(1);
    u1();
    expect(fx.timer.cleared).toBe(0);
    fx.timer.tick();
    u2();
    expect(fx.timer.cleared).toBe(1);
    broker.stop();
  });

  it('stop() idempotent: xóa timer, hủy subscriber TagDB', () => {
    const fx = makeFixture({ introspectable: true });
    const broker = makeBroker(fx);
    const seen: BrokerChange[] = [];
    broker.subscribe('*', (c) => seen.push(...c));
    expect(fx.timer.created).toBe(1);
    broker.stop();
    broker.stop();
    expect(fx.timer.cleared).toBe(1);
    fx.tags.set(fx.tags.handle('BTN_START') as TagHandle, true, 'test');
    fx.tags.flush();
    expect(seen).toHaveLength(0);
  });
});

describe('TagBroker — constructor/hooks', () => {
  it('pollMs = 0 → ném RangeError', () => {
    const fx = makeFixture();
    expect(() => new TagBroker(fx.bundle, { pollMs: 0, now: () => 0 })).toThrow(RangeError);
  });

  it('isRunning() chưa attach → false; sau attach → theo hooks', () => {
    const fx = makeFixture();
    const broker = makeBroker(fx);
    expect(broker.isRunning()).toBe(false);
    attach(fx, broker, { running: true });
    expect(broker.isRunning()).toBe(true);
    broker.stop();
  });
});
