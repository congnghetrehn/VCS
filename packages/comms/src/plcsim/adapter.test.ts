// Test PlcsimAdapter — adapter `external:plcsim-advanced` (M5 §6, P5.2).
// Harness chính: FakeBridgeAgent thật (SoftPlc latch + đếm) + BridgeClient thật
// + TagDB phía sim. Stub PlcsimBridgeClient cho drift (PSA-W030/W031),
// PSA-E003 lúc nối, mất kết nối/nối lại, retry BRG-E013.
// Lưu ý: fake chỉ scan khi nhận step frame (lockstep) — ở realtime/scaled nó
// không tự scan nên test realtime chỉ kiểm nối/poll/ghi ảnh, không kiểm
// hiệu ứng scan (giới hạn của fake, xem báo cáo P5.2).
import { describe, expect, it, afterEach } from 'vitest';
import {
  ManualClock,
  TagDB,
  TagDbIoBus,
  createSimulation,
  type ControllerConfig,
  type SimulationProject,
  type TagHandle,
} from '@vcs/kernel';
import {
  createTagCatalog,
  type ControllerDef,
  type Diagnostic,
  type ProjectConfig,
  type TagDef,
  type TagValue,
} from '@vcs/schemas';
import { FakeBridgeAgent, FAKE_TAGS } from '../../test/fixtures/fake-bridge-agent.js';
import { BridgeClient, BridgeClientError } from './bridge-client.js';
import type {
  BridgeEvent,
  BridgeInstanceInfo,
  BridgeManagerInfo,
  BridgeTagInfo,
} from './bridge-client.js';
import {
  PlcsimAdapter,
  detectCycleOverrun,
  plcsimAdapterConfigSchema,
  resolveCyclesPerStep,
  symTypeTagForValue,
  type PlcsimAdapterConfig,
  type PlcsimBridgeClient,
} from './adapter.js';
import { plcsimAdapterExtension } from '../external/extension.js';
import type { VbpSymValue } from './vbp.js';
import { VBP_SYM_TYPE } from './vbp.js';

const SECRET = 'fake-secret';
const IQ_TAGS = FAKE_TAGS.filter((t) => t.area === 'I' || t.area === 'Q');

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn: () => boolean, timeoutMs = 5000): Promise<void> {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > timeoutMs) throw new Error('waitFor timeout');
    await sleep(5);
  }
}

function makeConfig(overrides: Record<string, unknown> = {}): PlcsimAdapterConfig {
  return plcsimAdapterConfigSchema.parse({
    sync: 'lockstep',
    instance: { name: 'PLC1', mode: 'create', powerOn: true, run: true },
    timeouts: { connectMs: 3000, commandMs: 2000, stepMs: 2000 },
    pollMs: 10,
    writeMs: 10,
    ...overrides,
  });
}

interface Harness {
  agent: FakeBridgeAgent;
  client: BridgeClient;
  db: TagDB;
  adapter: PlcsimAdapter;
  diags: Diagnostic[];
}

const adapters: PlcsimAdapter[] = [];
const agents: FakeBridgeAgent[] = [];
const clients: BridgeClient[] = [];

afterEach(async () => {
  for (const a of adapters.splice(0)) {
    try {
      await a.stop();
    } catch {
      // Adapter chưa init xong — bỏ qua khi dọn.
    }
  }
  for (const c of clients.splice(0)) c.close();
  for (const ag of agents.splice(0)) {
    try {
      await ag.close();
    } catch {
      // Agent đã đóng — bỏ qua khi dọn.
    }
  }
});

async function makeHarness(opts?: {
  config?: PlcsimAdapterConfig;
  tags?: TagDef[];
  stepMs?: number;
  scanPeriodMs?: number;
}): Promise<Harness> {
  const agent = new FakeBridgeAgent({ secret: SECRET });
  agents.push(agent);
  const port = await agent.listen(0);
  const client = new BridgeClient({ host: '127.0.0.1', port, token: SECRET });
  clients.push(client);
  const tags = opts?.tags ?? FAKE_TAGS;
  const db = new TagDB(tags.filter((t) => t.area === 'I' || t.area === 'Q'), new ManualClock());
  const io = new TagDbIoBus(db);
  const diags: Diagnostic[] = [];
  const adapter = new PlcsimAdapter('PLC1', {
    client,
    config: opts?.config ?? makeConfig(),
    endpoint: `tcp://127.0.0.1:${String(port)}`,
    tags,
    onDiagnostic: (d) => {
      diags.push(d);
    },
  });
  adapters.push(adapter);
  const cfg: ControllerConfig = {
    id: 'PLC1',
    def: {
      id: 'PLC1',
      mode: 'external',
      adapter: 'plcsim-advanced',
      endpoint: `tcp://127.0.0.1:${String(port)}`,
      config: {},
    },
    stepMs: opts?.stepMs ?? 10,
    scanPeriodMs: opts?.scanPeriodMs ?? 10,
    tags,
  };
  await adapter.init(cfg, io);
  return { agent, client, db, adapter, diags };
}

function setBool(db: TagDB, name: string, v: boolean): void {
  db.set(db.handle(name) as TagHandle, v, 'test');
}

function getBool(db: TagDB, name: string): boolean {
  return db.get(db.handle(name) as TagHandle) as boolean;
}

/** Stub PlcsimBridgeClient — hành vi điều khiển được cho drift/nối lại/PSA. */
class StubBridgeClient implements PlcsimBridgeClient {
  connected = false;
  connectCalls = 0;
  instanceCreated = false;
  instanceStateValue: 'created' | 'running' | 'stopped' = 'created';
  virtualTimeNs = 0n;
  /** step() tăng virtualTime thêm delta này thay vì cycles × scanPeriodMs. */
  stepDeltaNs: bigint | null = null;
  tagList: BridgeTagInfo[] = FAKE_TAGS.map((t) => ({ name: t.name, type: t.type, address: t.address }));
  layout = { inputBytes: 1024, outputBytes: 1024 };
  tags = new Map<string, TagValue>([['CNT', 0]]);
  inputImage = new Uint8Array(1024);
  outputImage = new Uint8Array(1024);
  failExchange = false;
  /** instanceState ném lỗi (agent không trả lời — nối lại thất bại). */
  failState = false;
  failStepWritesOnce = false;
  mode = 'default';
  minCycleNs = 0n;
  scaleFactors: number[] = [];
  tagsUpdateCalls = 0;
  tagsReadCalls = 0;
  missingReadRefs = new Set<string>();
  #onEvent: ((event: BridgeEvent) => void) | undefined;

  close(): void {
    this.connected = false;
  }

  setOnEvent(cb: ((event: BridgeEvent) => void) | undefined): void {
    this.#onEvent = cb;
  }

  emitEvent(ev: BridgeEvent): void {
    this.#onEvent?.(ev);
  }

  connect(): Promise<void> {
    this.connectCalls += 1;
    this.connected = true;
    return Promise.resolve();
  }

  managerInfo(): Promise<BridgeManagerInfo> {
    return Promise.resolve({ agentVersion: 'stub-1.0.0', backend: 'stub', apiVersion: 'vbp/1' });
  }

  instanceList(): Promise<BridgeInstanceInfo[]> {
    if (!this.instanceCreated) return Promise.resolve([]);
    return Promise.resolve([
      {
        id: 'PLC1',
        state: this.instanceStateValue,
        adopted: false,
        scanCount: Number(this.virtualTimeNs / 10_000_000n),
        virtualTimeNs: this.virtualTimeNs.toString(),
      },
    ]);
  }

  instanceCreate(id: string): Promise<string> {
    this.instanceCreated = true;
    this.instanceStateValue = 'created';
    return Promise.resolve(id);
  }

  instanceAdopt(id: string): Promise<string> {
    if (!this.instanceCreated) throw new BridgeClientError('BRG-E012', `instance không tồn tại: ${id}`);
    return Promise.resolve(id);
  }

  instanceState(id: string): Promise<BridgeInstanceInfo> {
    if (this.failState) throw new BridgeClientError('BRG-E001', 'agent không trả lời (stub)');
    return Promise.resolve({
      id,
      state: this.instanceStateValue,
      adopted: false,
      scanCount: Number(this.virtualTimeNs / 10_000_000n),
      virtualTimeNs: this.virtualTimeNs.toString(),
    });
  }

  instancePowerOn(): Promise<void> {
    if (!this.instanceCreated) throw new BridgeClientError('BRG-E012', 'instance chưa tạo');
    this.instanceStateValue = 'stopped';
    return Promise.resolve();
  }

  instancePowerOff(): Promise<void> {
    this.instanceStateValue = 'created';
    return Promise.resolve();
  }

  instanceRun(): Promise<void> {
    if (!this.instanceCreated) throw new BridgeClientError('BRG-E012', 'instance chưa tạo');
    this.instanceStateValue = 'running';
    return Promise.resolve();
  }

  instanceStop(): Promise<void> {
    this.instanceStateValue = 'stopped';
    return Promise.resolve();
  }

  instanceReset(): Promise<void> {
    this.virtualTimeNs = 0n;
    this.tags.set('CNT', 0);
    this.instanceStateValue = 'running';
    return Promise.resolve();
  }

  tagsList(): Promise<BridgeTagInfo[]> {
    return Promise.resolve([...this.tagList]);
  }

  tagsUpdate(): Promise<void> {
    this.tagsUpdateCalls += 1;
    return Promise.resolve();
  }

  tagsRead(_instanceId: string, names: readonly string[]): Promise<Map<string, TagValue>> {
    this.tagsReadCalls += 1;
    const out = new Map<string, TagValue>();
    for (const n of names) {
      if (this.missingReadRefs.has(n) || !this.tags.has(n)) {
        throw new BridgeClientError('BRG-E013', `tag không tồn tại: ${n}`);
      }
      out.set(n, this.tags.get(n) as TagValue);
    }
    return Promise.resolve(out);
  }

  tagsWrite(_instanceId: string, values: Readonly<Record<string, TagValue>>): Promise<void> {
    for (const [k, v] of Object.entries(values)) this.tags.set(k, v);
    return Promise.resolve();
  }

  ioLayout(): Promise<{ inputBytes: number; outputBytes: number }> {
    return Promise.resolve({ ...this.layout });
  }

  timeSetMode(mode: string): Promise<void> {
    this.mode = mode;
    return Promise.resolve();
  }

  timeSetScale(factor: number): Promise<void> {
    this.scaleFactors.push(factor);
    return Promise.resolve();
  }

  timeSetMinCycle(ns: number | bigint): Promise<void> {
    this.minCycleNs = BigInt(ns);
    return Promise.resolve();
  }

  timeGetSystemTime(): Promise<bigint> {
    return Promise.resolve(this.virtualTimeNs);
  }

  exchangeIo(
    _id: string,
    input: Uint8Array,
  ): Promise<{ input: Buffer; output: Buffer }> {
    if (this.failExchange) throw new BridgeClientError('BRG-E001', 'socket chết (stub)');
    if (input.length > 0) this.inputImage.set(input.subarray(0, this.inputImage.length));
    return Promise.resolve({ input: Buffer.from(this.inputImage), output: Buffer.from(this.outputImage) });
  }

  step(
    _id: string,
    cycles: number,
    writes: readonly VbpSymValue[],
  ): Promise<{ virtualTimeNs: bigint; reads: VbpSymValue[] }> {
    if (this.failStepWritesOnce && writes.length > 0) {
      this.failStepWritesOnce = false;
      throw new BridgeClientError('BRG-E013', 'tag không tồn tại (stub)');
    }
    for (const w of writes) this.tags.set(w.name, w.value);
    const delta = this.stepDeltaNs ?? BigInt(cycles * 10) * 1_000_000n;
    this.virtualTimeNs += delta;
    const cnt = ((this.tags.get('CNT') as number | undefined) ?? 0) + cycles;
    this.tags.set('CNT', cnt);
    const reads = writes.map((w) => ({
      ...w,
      value: this.tags.get(w.name) ?? w.value,
    }));
    return Promise.resolve({ virtualTimeNs: this.virtualTimeNs, reads });
  }
}

async function makeStubHarness(opts?: {
  config?: PlcsimAdapterConfig;
  stepMs?: number;
  scanPeriodMs?: number;
}): Promise<{ stub: StubBridgeClient; db: TagDB; adapter: PlcsimAdapter; diags: Diagnostic[] }> {
  const stub = new StubBridgeClient();
  const db = new TagDB(IQ_TAGS, new ManualClock());
  const io = new TagDbIoBus(db);
  const diags: Diagnostic[] = [];
  const adapter = new PlcsimAdapter('PLC1', {
    client: stub,
    config: opts?.config ?? makeConfig(),
    endpoint: 'tcp://127.0.0.1:4850',
    tags: FAKE_TAGS,
    onDiagnostic: (d) => {
      diags.push(d);
    },
  });
  adapters.push(adapter);
  const cfg: ControllerConfig = {
    id: 'PLC1',
    def: { id: 'PLC1', mode: 'external', adapter: 'plcsim-advanced', endpoint: 'tcp://127.0.0.1:4850', config: {} },
    stepMs: opts?.stepMs ?? 10,
    scanPeriodMs: opts?.scanPeriodMs ?? 10,
    tags: FAKE_TAGS,
  };
  await adapter.init(cfg, io);
  return { stub, db, adapter, diags };
}

describe('plcsimAdapterConfigSchema', () => {
  it('mặc định theo M5 §6.1 + §18', () => {
    const cfg = plcsimAdapterConfigSchema.parse({});
    expect(cfg).toMatchObject({
      sync: 'realtime',
      onDisconnect: 'hold',
      pollMs: 50,
      writeMs: 20,
    });
    expect(cfg.lockstep).toEqual({ operatingMode: 'singleStepCT', cyclesPerStep: 'auto' });
    expect(cfg.scaled).toEqual({ maxFactor: 20 });
    expect(cfg.io).toEqual({ inputBytes: 1024, outputBytes: 1024, transfer: 'area' });
    expect(cfg.symbolic).toEqual({ enabled: true, watchMax: 2000 });
    expect(cfg.instance).toMatchObject({ name: 'PLC1', mode: 'adopt', powerOn: true, run: true });
    expect(cfg.timeouts).toEqual({ connectMs: 5000, commandMs: 5000, stepMs: 2000 });
  });

  it('từ chối giá trị ngoài khoảng', () => {
    for (const bad of [
      { sync: 'warp' },
      { lockstep: { cyclesPerStep: 0 } },
      { lockstep: { cyclesPerStep: 1001 } },
      { scaled: { maxFactor: 0 } },
      { scaled: { maxFactor: 101 } },
      { io: { inputBytes: 0 } },
      { io: { transfer: 'words' } },
      { instance: { mode: 'clone' } },
      { onDisconnect: 'ignore' },
      { timeouts: { connectMs: 50 } },
      { pollMs: 0 },
    ]) {
      expect(plcsimAdapterConfigSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe('resolveCyclesPerStep / detectCycleOverrun / symTypeTagForValue', () => {
  it("auto: 1 cycle/lần liên hệ, liên hệ mỗi plcScanMs (OQ-429 — thay công thức B3)", () => {
    expect(resolveCyclesPerStep('auto', 10, 10)).toEqual({ cyclesPerContact: 1, contactEveryMs: 10 });
    expect(resolveCyclesPerStep('auto', 20, 10)).toEqual({ cyclesPerContact: 1, contactEveryMs: 10 });
    expect(resolveCyclesPerStep('auto', 10, 20)).toEqual({ cyclesPerContact: 1, contactEveryMs: 20 });
  });

  it('số: N cycle mỗi bước sim, liên hệ mỗi stepMs', () => {
    expect(resolveCyclesPerStep(3, 10, 10)).toEqual({ cyclesPerContact: 3, contactEveryMs: 10 });
    expect(resolveCyclesPerStep(2, 20, 10)).toEqual({ cyclesPerContact: 2, contactEveryMs: 20 });
  });

  it('detectCycleOverrun: Δv > cycles × plcScanMs mới vượt', () => {
    expect(detectCycleOverrun(10_000_000n, 1, 10)).toBe(false);
    expect(detectCycleOverrun(10_000_001n, 1, 10)).toBe(true);
    expect(detectCycleOverrun(20_000_000n, 2, 10)).toBe(false);
    expect(detectCycleOverrun(20_000_001n, 2, 10)).toBe(true);
  });

  it('symTypeTagForValue: theo kiểu tag đã khai, không thì theo giá trị', () => {
    expect(symTypeTagForValue('Bool', true)).toBe(VBP_SYM_TYPE.BOOL);
    expect(symTypeTagForValue('Int', 5)).toBe(VBP_SYM_TYPE.INT);
    expect(symTypeTagForValue('Real', 1.5)).toBe(VBP_SYM_TYPE.REAL);
    expect(symTypeTagForValue('String', 'x')).toBe(VBP_SYM_TYPE.STRING);
    expect(symTypeTagForValue(undefined, true)).toBe(VBP_SYM_TYPE.BOOL);
    expect(symTypeTagForValue(undefined, 7)).toBe(VBP_SYM_TYPE.INT);
    expect(symTypeTagForValue(undefined, 1.5)).toBe(VBP_SYM_TYPE.REAL);
    expect(symTypeTagForValue(undefined, 'x')).toBe(VBP_SYM_TYPE.STRING);
  });
});

describe('PlcsimAdapter constructor/init', () => {
  it("tag I/Q vượt ảnh cấu hình → constructor ném PSA-E003", () => {
    const tags: TagDef[] = [
      { name: 'FAR', type: 'Bool', area: 'I', address: '%I2048.0', controller: 'PLC1', signal: { kind: 'DI' } },
    ];
    expect(
      () =>
        new PlcsimAdapter('PLC1', {
          client: new StubBridgeClient(),
          config: makeConfig(),
          tags,
        }),
    ).toThrow(/PSA-E003/);
  });

  it("địa chỉ tag không parse được → constructor ném PSA-E003", () => {
    const tags: TagDef[] = [
      { name: 'BAD', type: 'Bool', area: 'I', address: 'I0', controller: 'PLC1', signal: { kind: 'DI' } },
    ];
    expect(
      () =>
        new PlcsimAdapter('PLC1', {
          client: new StubBridgeClient(),
          config: makeConfig(),
          tags,
        }),
    ).toThrow(/PSA-E003/);
  });

  it('init với cfg.tags không có trong bản đồ lúc dựng → COM-E001', async () => {
    const { db } = await makeStubHarness();
    const io = new TagDbIoBus(db);
    const adapter = new PlcsimAdapter('PLC1', {
      client: new StubBridgeClient(),
      config: makeConfig(),
      tags: FAKE_TAGS,
    });
    adapters.push(adapter);
    const cfg: ControllerConfig = {
      id: 'PLC1',
      def: { id: 'PLC1', mode: 'external', adapter: 'plcsim-advanced', endpoint: 'tcp://x:1', config: {} },
      stepMs: 10,
      scanPeriodMs: 10,
      tags: [
        ...FAKE_TAGS,
        { name: 'GHOST', type: 'Bool', area: 'I', address: '%I0.7', controller: 'PLC1', signal: { kind: 'DI' } },
      ],
    };
    await expect(adapter.init(cfg, io)).rejects.toThrow(/COM-E001/);
  });
});

/** info của diagnostics — adapter luôn trả info (§6.6); thiếu thì lỗi test. */
function diagInfo(adapter: PlcsimAdapter): Record<string, unknown> {
  const info = adapter.getDiagnostics().info;
  if (info === undefined) throw new Error('PlcsimAdapter diagnostics thiếu info');
  return info;
}

describe('lockstep với FakeBridgeAgent (latch + CNT)', () => {
  it('nối + diagnostics: RUN, singleStepCT, fake, cycleCount/virtualTime tăng', async () => {
    const { adapter, diags } = await makeHarness();
    await adapter.step(10, 10);
    const d = adapter.getDiagnostics();
    expect(d.state).toBe('RUN');
    expect(d.scanCount).toBe(1);
    expect(d.info).toMatchObject({
      sync: 'lockstep',
      operatingMode: 'singleStepCT',
      apiVersion: 'vbp/1',
      plcsimVersion: 'fake',
      instanceId: 'PLC1',
      watchSize: 1,
    });
    expect(diagInfo(adapter).virtualTimeMs).toBe(10);
    expect(diagInfo(adapter).cycleCount).toBe(1);
    expect(diagInfo(adapter).rttMsAvg).toBeGreaterThanOrEqual(0);
    expect(diagInfo(adapter).missingTags).toEqual([]);
    // PSA-I010 phát lúc tags.update khi nối.
    expect(diags.some((x) => x.code === 'PSA-I010')).toBe(true);
  });

  it('IN_START=1 → sau 1 scan RUN=1 (latch đầu chu kỳ)', async () => {
    const { db, adapter } = await makeHarness();
    setBool(db, 'IN_START', true);
    await adapter.step(10, 10);
    expect(getBool(db, 'RUN')).toBe(true);
  });

  it('seal giữ: nhả IN_START → RUN vẫn 1', async () => {
    const { db, adapter } = await makeHarness();
    setBool(db, 'IN_START', true);
    await adapter.step(10, 10);
    setBool(db, 'IN_START', false);
    await adapter.step(20, 10);
    expect(getBool(db, 'RUN')).toBe(true);
  });

  it('IN_STOP=1 → seal nhả, RUN=0', async () => {
    const { db, adapter } = await makeHarness();
    setBool(db, 'IN_START', true);
    await adapter.step(10, 10);
    expect(getBool(db, 'RUN')).toBe(true);
    setBool(db, 'IN_STOP', true);
    await adapter.step(20, 10);
    expect(getBool(db, 'RUN')).toBe(false);
  });

  it('CNT (M/DB, watch cache) tăng 1 mỗi scan; read() trả giá trị cache', async () => {
    const { adapter } = await makeHarness();
    await adapter.step(10, 10);
    await adapter.step(20, 10);
    await adapter.step(30, 10);
    expect(adapter.read('CNT')).toBe(3);
    expect(diagInfo(adapter).cycleCount).toBe(3);
  });

  it('cyclesPerStep=2: 1 bước sim → 2 cycle, CNT +2, virtualTime +20ms', async () => {
    const { adapter } = await makeHarness({
      config: makeConfig({ lockstep: { operatingMode: 'singleStepCT', cyclesPerStep: 2 } }),
    });
    await adapter.step(10, 10);
    expect(diagInfo(adapter).cycleCount).toBe(2);
    expect(diagInfo(adapter).virtualTimeMs).toBe(20);
    expect(adapter.read('CNT')).toBe(2);
  });

  it('auto, stepMs=20 > plcScanMs=10: 2 lần liên hệ/bước, virtualTime bám sim 1:1 (OQ-429)', async () => {
    const { adapter } = await makeHarness({ stepMs: 20, scanPeriodMs: 10 });
    await adapter.step(0, 20);
    expect(diagInfo(adapter).cycleCount).toBe(2);
    expect(diagInfo(adapter).virtualTimeMs).toBe(20);
    expect(diagInfo(adapter).driftMs).toBe(0);
    expect(adapter.read('CNT')).toBe(2);
  });

  it('auto, plcScanMs=20 > stepMs=10: bước 1 chưa liên hệ, bước 2 mới 1 cycle (OQ-429)', async () => {
    const { adapter } = await makeHarness({ stepMs: 10, scanPeriodMs: 20 });
    await adapter.step(0, 10);
    expect(diagInfo(adapter).cycleCount).toBe(0);
    await adapter.step(10, 10);
    expect(diagInfo(adapter).cycleCount).toBe(1);
    expect(diagInfo(adapter).virtualTimeMs).toBe(20);
    expect(diagInfo(adapter).driftMs).toBe(0);
    expect(adapter.read('CNT')).toBe(1);
  });

  it('B11 (OQ-431): xung IN_START < 1 bước (đặt rồi nhả trước bước kế) → PLC không thấy sườn lên', async () => {
    const { db, adapter } = await makeHarness();
    await adapter.step(10, 10);
    setBool(db, 'IN_START', true);
    setBool(db, 'IN_START', false);
    await adapter.step(20, 10);
    expect(getBool(db, 'RUN')).toBe(false);
  });

  it('reset(): instance.reset → CNT/cycleCount về 0, CPU vẫn RUN', async () => {
    const { adapter } = await makeHarness();
    await adapter.step(10, 10);
    await adapter.step(20, 10);
    expect(adapter.read('CNT')).toBe(2);
    await adapter.reset();
    expect(diagInfo(adapter).cycleCount).toBe(0);
    expect(adapter.read('CNT')).toBe(0);
    await adapter.step(10, 10);
    expect(adapter.getDiagnostics().state).toBe('RUN');
    expect(adapter.read('CNT')).toBe(1);
  });

  it('stop(): CPU STOP + đọc output lần cuối (RUN=0); start() rồi bước kế → RUN lại', async () => {
    const { db, adapter } = await makeHarness();
    setBool(db, 'IN_START', true);
    await adapter.step(10, 10);
    expect(getBool(db, 'RUN')).toBe(true);
    await adapter.stop();
    // stop() là teardown: CPU STOP + ngắt transport → state DISCONNECTED
    // (không phải STOP — STOP nghĩa là còn nối, CPU dừng). Kết nối sẽ được
    // lập lại ở bước kế sau start() (#ensureConnected).
    expect(adapter.getDiagnostics().state).toBe('DISCONNECTED');
    expect(getBool(db, 'RUN')).toBe(false);
    adapter.start();
    await adapter.step(20, 10);
    expect(adapter.getDiagnostics().state).toBe('RUN');
    expect(getBool(db, 'RUN')).toBe(true);
  });

  it('PSA-W010: tag M không có trong tag list của agent → cảnh báo + missingTags', async () => {
    const extra: TagDef = {
      name: 'EXTRA',
      type: 'Bool',
      area: 'M',
      address: '%M10.0',
      controller: 'PLC1',
      signal: { kind: 'AI' },
    };
    const { adapter, diags } = await makeHarness({ tags: [...FAKE_TAGS, extra] });
    await adapter.step(10, 10);
    expect(diags.some((d) => d.code === 'PSA-W010' && d.message.includes('EXTRA'))).toBe(true);
    expect(diagInfo(adapter).missingTags).toContain('EXTRA');
    // Đọc watch set chứa ref lạ → BRG-E013 ghi fault (không ném ra ngoài bước).
    expect(adapter.getDiagnostics().faults.some((f) => f.code === 'BRG-E013')).toBe(true);
  });

  it('introspection: write tag I/Q → ném; write tag M lạ → ném; read chưa cache → ném; force/unforce → ném', async () => {
    const { adapter } = await makeHarness();
    expect(() => {
      adapter.write('IN_START', true);
    }).toThrow(/ghi qua TagDB/);
    expect(() => {
      adapter.write('NOPE', true);
    }).toThrow(/không biết tag/);
    expect(() => {
      adapter.read('CNT');
    }).toThrow(/chưa có giá trị cache/);
    expect(() => {
      adapter.force('CNT', 1);
    }).toThrow(/không hỗ trợ qua PLCSIM API/);
    expect(() => {
      adapter.unforce('CNT');
    }).toThrow(/không hỗ trợ qua PLCSIM API/);
    expect(adapter.listForces()).toEqual([]);
    await adapter.step(10, 10);
    expect(adapter.read('CNT')).toBe(1);
    // Ghi M qua write() xếp hàng → step frame ghi symbolic → CNT=5 sau scan.
    adapter.write('CNT', 5);
    await adapter.step(20, 10);
    expect(adapter.read('CNT')).toBe(6);
  });
});

describe('lockstep với stub client (drift/PSA/nối lại)', () => {
  it('PSA-W031: Δv=25ms > 1×10ms → cảnh báo + thống kê, không tự bù', async () => {
    const { stub, adapter, diags } = await makeStubHarness();
    stub.stepDeltaNs = 25_000_000n;
    await adapter.step(10, 10);
    expect(diags.some((d) => d.code === 'PSA-W031')).toBe(true);
    expect(diagInfo(adapter).virtualTimeMs).toBe(25);
    // Bước kế vẫn chạy bình thường (không bù).
    await adapter.step(20, 10);
    expect(diagInfo(adapter).virtualTimeMs).toBe(50);
  });

  it('BRG-E013 ở step frame: tags.update + chạy lại không ghi, fault ghi lại, write bị bỏ', async () => {
    const { stub, adapter, diags } = await makeStubHarness();
    stub.failStepWritesOnce = true;
    await adapter.step(10, 10);
    // Bước 1 không có ghi xếp hàng nên stub chưa ném; lần ném ở bước 2.
    adapter.write('CNT', 5);
    await adapter.step(20, 10);
    expect(stub.tagsUpdateCalls).toBeGreaterThanOrEqual(2);
    // Ghi symbolic bị bỏ ở lần retry → CNT chỉ tăng theo scan (1+1), không = 5.
    expect(adapter.read('CNT')).toBe(2);
    expect(adapter.getDiagnostics().faults.some((f) => f.code === 'BRG-E013')).toBe(true);
    expect(diags.some((d) => d.code === 'PSA-I010')).toBe(true);
  });

  it('PSA-E003 lúc nối: agent báo ảnh nhỏ hơn địa chỉ tag → step ném sau hết connectMs', async () => {
    const { stub } = await makeStubHarness({
      config: makeConfig({ timeouts: { connectMs: 300, commandMs: 2000, stepMs: 2000 } }),
    });
    stub.layout = { inputBytes: 1, outputBytes: 1 };
    const tags: TagDef[] = [
      { name: 'FAR', type: 'Bool', area: 'I', address: '%I8.0', controller: 'PLC1', signal: { kind: 'DI' } },
    ];
    const db = new TagDB(tags, new ManualClock());
    const io = new TagDbIoBus(db);
    const adapter2 = new PlcsimAdapter('PLC1', {
      client: stub,
      config: makeConfig({ timeouts: { connectMs: 300, commandMs: 2000, stepMs: 2000 } }),
      tags,
    });
    adapters.push(adapter2);
    const cfg: ControllerConfig = {
      id: 'PLC1',
      def: { id: 'PLC1', mode: 'external', adapter: 'plcsim-advanced', endpoint: 'tcp://x:1', config: {} },
      stepMs: 10,
      scanPeriodMs: 10,
      tags,
    };
    await adapter2.init(cfg, io);
    await expect(adapter2.step(10, 10)).rejects.toThrow(/PSA-E003/);
    expect(adapter2.getDiagnostics().state).toBe('STOP');
  });

  it("adopt mode mà instance chưa tồn tại → nối lỗi (BRG-E012, fail-loud)", async () => {
    const { adapter } = await makeStubHarness({
      config: makeConfig({
        instance: { name: 'PLC1', mode: 'adopt', powerOn: true, run: true },
        timeouts: { connectMs: 300, commandMs: 2000, stepMs: 2000 },
      }),
    });
    await expect(adapter.step(10, 10)).rejects.toThrow(/BRG-E012/);
  });

  it('B9 (OQ-430): event tagListUpdated → tags.update + PSA-I010; instance khác → bỏ qua', async () => {
    const { stub, adapter, diags } = await makeStubHarness();
    await adapter.step(10, 10);
    const before = stub.tagsUpdateCalls;
    await adapter.handleBridgeEvent({ event: 'tagListUpdated', instance: 'PLC1' });
    expect(stub.tagsUpdateCalls).toBeGreaterThan(before);
    expect(diags.some((d) => d.code === 'PSA-I010')).toBe(true);
    const afterOther = stub.tagsUpdateCalls;
    await adapter.handleBridgeEvent({ event: 'tagListUpdated', instance: 'PLC2' });
    expect(stub.tagsUpdateCalls).toBe(afterOther);
    await adapter.handleBridgeEvent({ event: 'heartbeat' });
    expect(stub.tagsUpdateCalls).toBe(afterOther);
  });
});

/** waitFor + lái step() realtime/scaled (vòng nền chạy theo timer). */
async function waitForRealtime(adapter: PlcsimAdapter, fn: () => boolean, timeoutMs = 5000): Promise<void> {
  const t0 = Date.now();
  let T = 0;
  while (!fn()) {
    T += 10;
    void adapter.step(T, 10);
    if (Date.now() - t0 > timeoutMs) {
      throw new Error(`waitForRealtime timeout (state ${adapter.getDiagnostics().state})`);
    }
    await sleep(5);
  }
}

describe('realtime với FakeBridgeAgent', () => {
  it('nối + poll ghi ảnh input (verify qua client.tagsRead); RUN không lên vì fake không tự scan', async () => {
    const { client, db, adapter } = await makeHarness({ config: makeConfig({ sync: 'realtime' }) });
    await waitForRealtime(adapter, () => adapter.getDiagnostics().state === 'RUN');
    expect(diagInfo(adapter).sync).toBe('realtime');
    setBool(db, 'IN_START', true);
    // Poll/flush ghi ảnh → fake thấy %I0.0 = 1 (đọc qua tags.read của agent).
    let seen = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 5000) {
      const vals = await client.tagsRead('PLC1', ['IN_START']);
      if (vals.get('IN_START') === true) {
        seen = true;
        break;
      }
      await sleep(10);
    }
    expect(seen).toBe(true);
    // Fake chỉ scan khi nhận step frame nên ở realtime RUN vẫn 0 — giới hạn
    // của fake, không phải lỗi adapter (agent thật P5.4 scan theo thời gian).
    expect(getBool(db, 'RUN')).toBe(false);
  });
});

describe('scaled + setTimeScale (stub)', () => {
  it('PSA-W030: |virtualTime − simTime| > 200ms → cảnh báo 1 lần (edge-triggered)', async () => {
    const { stub, adapter, diags } = await makeStubHarness({
      config: makeConfig({ sync: 'scaled' }),
    });
    stub.virtualTimeNs = 5_000_000_000n;
    await waitForRealtime(adapter, () => adapter.getDiagnostics().state === 'RUN');
    await waitForRealtime(adapter, () => diags.some((d) => d.code === 'PSA-W030'), 5000);
    expect(diagInfo(adapter).driftMs).toBeGreaterThan(200);
    const countBefore = diags.filter((d) => d.code === 'PSA-W030').length;
    await sleep(1200);
    expect(diags.filter((d) => d.code === 'PSA-W030').length).toBe(countBefore);
  });

  it('setTimeScale: trước nối → gửi lúc nối; sau nối → gửi ngay; kẹp vào maxFactor', async () => {
    const { stub, adapter } = await makeStubHarness({
      config: makeConfig({ sync: 'scaled' }),
    });
    adapter.setTimeScale(2);
    await waitForRealtime(adapter, () => adapter.getDiagnostics().state === 'RUN');
    expect(stub.scaleFactors).toContain(2);
    adapter.setTimeScale(4);
    await waitFor(() => stub.scaleFactors.includes(4));
    expect(diagInfo(adapter).scaleFactor).toBe(4);
    adapter.setTimeScale(100);
    await waitFor(() => stub.scaleFactors.includes(20));
    expect(diagInfo(adapter).scaleFactor).toBe(20);
  });

  it('realtime khóa 1×: setTimeScale không gửi thêm (chỉ scale=1 lúc nối)', async () => {
    const { stub, adapter } = await makeStubHarness({
      config: makeConfig({ sync: 'realtime' }),
    });
    await waitForRealtime(adapter, () => adapter.getDiagnostics().state === 'RUN');
    expect(stub.scaleFactors).toEqual([1]);
    adapter.setTimeScale(2);
    await sleep(100);
    expect(stub.scaleFactors).toEqual([1]);
  });
});

describe('mất kết nối / nối lại (stub, realtime)', () => {
  it('poll lỗi → COM-I001 + DISCONNECTED; hết lỗi → nối lại thật (adopt) → RUN', async () => {
    const { stub, adapter, diags } = await makeStubHarness({
      config: makeConfig({
        sync: 'realtime',
        timeouts: { connectMs: 300, commandMs: 2000, stepMs: 2000 },
      }),
    });
    await waitForRealtime(adapter, () => adapter.getDiagnostics().state === 'RUN');
    const connectsBefore = stub.connectCalls;
    // exchange lỗi → poll fail; state lỗi → nối lại cũng fail → DISCONNECTED ổn định.
    stub.failExchange = true;
    stub.failState = true;
    await waitFor(
      () => diags.some((d) => d.code === 'COM-I001' && d.message.includes('mất kết nối')),
      5000,
    );
    expect(adapter.getDiagnostics().state).toBe('DISCONNECTED');
    stub.failExchange = false;
    stub.failState = false;
    await waitForRealtime(adapter, () => adapter.getDiagnostics().state === 'RUN', 5000);
    expect(stub.connectCalls).toBeGreaterThan(connectsBefore);
    // Nối lại adopt instance đã có (không create trùng).
    expect(stub.instanceCreated).toBe(true);
  });
});

describe('plcsimAdapterExtension — factory qua createSimulation', () => {
  function makeProject(controllers: ControllerDef[], tags: TagDef[] = FAKE_TAGS): SimulationProject {
    const config: ProjectConfig = {
      schemaVersion: 1,
      name: 'Plcsim Adapter Factory',
      language: 'vi',
      seed: 1,
      simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
      files: { tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/', plant: 'plant/equipment.yaml' },
      controllers,
    };
    return { config, tags, catalog: createTagCatalog(tags), diagnostics: [] };
  }

  it("endpoint đúng + config lockstep → PlcsimAdapter, kind 'external', asyncStep", async () => {
    const agent = new FakeBridgeAgent({ secret: SECRET });
    agents.push(agent);
    const port = await agent.listen(0);
    const def: ControllerDef = {
      id: 'PLC1',
      mode: 'external',
      adapter: 'plcsim-advanced',
      endpoint: `tcp://127.0.0.1:${String(port)}`,
      config: { sync: 'lockstep', instance: { name: 'PLC1', mode: 'create' } },
    };
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [plcsimAdapterExtension()],
    });
    expect(bundle.controllers).toHaveLength(1);
    const adapter = bundle.controllers[0] as PlcsimAdapter;
    expect(adapter).toBeInstanceOf(PlcsimAdapter);
    expect(adapter.kind).toBe('external');
    expect(adapter.asyncStep).toBe(true);
    adapters.push(adapter);
  });

  it('endpoint sai → SIM-E001, controller bị bỏ qua (OQ-025)', async () => {
    const def: ControllerDef = {
      id: 'PLC1',
      mode: 'external',
      adapter: 'plcsim-advanced',
      endpoint: 'http://localhost:4850',
      config: {},
    };
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [plcsimAdapterExtension()],
    });
    expect(bundle.controllers).toHaveLength(0);
    expect(bundle.diagnostics.some((d) => d.code === 'SIM-E001' && d.message.includes('COM-E001'))).toBe(true);
  });

  it('config sai (sync lạ) → SIM-E001', async () => {
    const def: ControllerDef = {
      id: 'PLC1',
      mode: 'external',
      adapter: 'plcsim-advanced',
      endpoint: 'tcp://127.0.0.1:4850',
      config: { sync: 'warp' },
    };
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [plcsimAdapterExtension()],
    });
    expect(bundle.controllers).toHaveLength(0);
    expect(bundle.diagnostics.some((d) => d.code === 'SIM-E001')).toBe(true);
  });

  it('tokenEnv đặt nhưng biến môi trường thiếu → SIM-E001 (fail-loud)', async () => {
    const def: ControllerDef = {
      id: 'PLC1',
      mode: 'external',
      adapter: 'plcsim-advanced',
      endpoint: 'tcp://127.0.0.1:4850',
      config: { tokenEnv: 'VCS_PLC_TOKEN_TEST_MISSING' },
    };
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [plcsimAdapterExtension()],
    });
    expect(bundle.controllers).toHaveLength(0);
    expect(bundle.diagnostics.some((d) => d.code === 'SIM-E001' && d.message.includes('VCS_PLC_TOKEN_TEST_MISSING'))).toBe(true);
  });

  it('tokenEnv có biến môi trường → controller dựng được', async () => {
    process.env['VCS_PLC_TOKEN_TEST'] = SECRET;
    try {
      const def: ControllerDef = {
        id: 'PLC1',
        mode: 'external',
        adapter: 'plcsim-advanced',
        endpoint: 'tcp://127.0.0.1:4850',
        config: { tokenEnv: 'VCS_PLC_TOKEN_TEST' },
      };
      const bundle = await createSimulation(makeProject([def]), {
        extensions: [plcsimAdapterExtension()],
      });
      expect(bundle.controllers).toHaveLength(1);
      adapters.push(bundle.controllers[0] as PlcsimAdapter);
    } finally {
      delete process.env['VCS_PLC_TOKEN_TEST'];
    }
  });
});

