// Test OpcuaAdapter + extension factory — @vcs/comms (M4 §8 + §9, P4.5).
// Harness chính: FakePlcOpcua thật (FB_Motor) + OPCUAClient thật + TagDB
// phía sim. Timer thật (poll/write/publish 10ms); scan của fake PLC do test
// điều khiển qua waitForLoop (adapter.step + fake.scan mỗi vòng).
import { describe, expect, it, afterEach } from 'vitest';
import { DataType } from 'node-opcua';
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
import { OpcuaAdapter, opcuaAdapterConfigSchema, parseOpcuaEndpoint } from './adapter.js';
import { opcuaDataType } from './mapping.js';
import { s71500NodeId, vcsNodeId } from './nodeid.js';
import { FakePlcOpcua, FAKE_PLC_MOTOR_TAGS } from './fake-plc-opcua.js';
import { opcuaAdapterExtension } from '../external/extension.js';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// Test mạng OPC UA thật (server/client + PKI) đo 1,5–4,6 s/test khi chạy
// song song 3 file trên VM 1,5 CPU (2026-12-17) — trần mặc định 5 s của
// Vitest nằm ngay trong dải đo thật nên đỏ theo tải (họ OQ-055). Trần
// 30 s chỉ là giới hạn treo; điều kiện chờ vẫn phải đạt và waitFor báo
// giá trị cuối khi hết hạn, không retry/skip.
const NETWORK_TEST_TIMEOUT_MS = 30_000;
const WAIT_TIMEOUT_MS = 20_000;

function adapterSnapshot(adapter: OpcuaAdapter): string {
  const d = adapter.getDiagnostics();
  return `state=${adapter.state} diagnostics=${JSON.stringify(d.info ?? {})}`;
}

async function waitFor(
  fn: () => boolean,
  adapter: OpcuaAdapter,
  timeoutMs = WAIT_TIMEOUT_MS,
  label = 'điều kiện',
): Promise<void> {
  const t0 = Date.now();
  let T = 0;
  while (!fn()) {
    T += 10;
    await adapter.step(T, 10);
    if (Date.now() - t0 > timeoutMs) {
      throw new Error(`waitFor timeout sau ${String(timeoutMs)} ms chờ ${label}; cuối: ${adapterSnapshot(adapter)}`);
    }
    await sleep(5);
  }
}

/** waitFor + điều khiển scan của fake PLC mỗi vòng (vòng kín đầy đủ). */
async function waitForLoop(
  fn: () => boolean,
  adapter: OpcuaAdapter,
  fake: FakePlcOpcua,
  timeoutMs = WAIT_TIMEOUT_MS,
  label = 'điều kiện vòng kín',
): Promise<void> {
  const t0 = Date.now();
  let T = 0;
  while (!fn()) {
    T += 10;
    await adapter.step(T, 10);
    fake.scan(T, 10);
    if (Date.now() - t0 > timeoutMs) {
      throw new Error(`waitForLoop timeout sau ${String(timeoutMs)} ms chờ ${label}; cuối: ${adapterSnapshot(adapter)}`);
    }
    await sleep(5);
  }
}

/**
 * Lái adapter qua N chu kỳ step + nhường event loop — dùng cho assert phủ
 * định (không ghi/không thử lại): sleep cố định không lái step thì tag đổi
 * chưa từng được adapter nhìn thấy, assert không chứng minh gì.
 */
async function driveSteps(adapter: OpcuaAdapter, cycles = 30): Promise<void> {
  for (let i = 1; i <= cycles; i++) {
    await adapter.step(i * 10, 10);
    await sleep(5);
  }
}

interface Harness {
  fake: FakePlcOpcua;
  endpoint: string;
  db: TagDB;
  adapter: OpcuaAdapter;
  diags: Diagnostic[];
}

const adapters: OpcuaAdapter[] = [];
const fakes: FakePlcOpcua[] = [];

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
  delete process.env['VCS_FAKE_PLC_PWD'];
});

function defaultNodeIds(tags: TagDef[] = FAKE_PLC_MOTOR_TAGS): Map<string, string> {
  return new Map(tags.map((t) => [t.name, s71500NodeId(3, t.name)]));
}

function defaultExpectedTypes(tags: TagDef[] = FAKE_PLC_MOTOR_TAGS): Map<string, DataType> {
  return new Map(tags.map((t) => [t.name, opcuaDataType(t.type)]));
}

async function makeHarness(opts?: {
  onDisconnect?: 'hold' | 'zero';
  nodeIds?: Map<string, string>;
  expectedTypes?: Map<string, DataType>;
  endpoint?: string;
  secure?: boolean;
  auth?: { type: 'anonymous' } | { type: 'username'; user: string; password: string };
  tags?: TagDef[];
  autoTrustServer?: boolean;
  certificateFolder?: string;
}): Promise<Harness> {
  const tags = opts?.tags ?? FAKE_PLC_MOTOR_TAGS;
  const fake = new FakePlcOpcua();
  fakes.push(fake);
  const endpoint = await fake.start(opts?.secure === true ? { secure: true } : undefined);
  // TagDB chỉ chứa tag I/Q (M0 §6.2) — tag M/DB chỉ sống trong catalog/mapping.
  const db = new TagDB(
    tags.filter((t) => t.area === 'I' || t.area === 'Q'),
    new ManualClock(),
  );
  const io = new TagDbIoBus(db);
  const diags: Diagnostic[] = [];
  const adapter = new OpcuaAdapter('PLC2', {
    endpoint: opts?.endpoint ?? endpoint,
    nodeIds: opts?.nodeIds ?? defaultNodeIds(tags),
    expectedTypes: opts?.expectedTypes ?? defaultExpectedTypes(tags),
    tagAreas: new Map(tags.map((t) => [t.name, t.area])),
    tagTypes: new Map(tags.map((t) => [t.name, t.type])),
    nodeIdScheme: 's7-1500',
    namespaceIndex: 3,
    pollMs: 10,
    writeBatchMs: 10,
    publishingIntervalMs: 10,
    onDisconnect: opts?.onDisconnect ?? 'hold',
    onDiagnostic: (d) => {
      diags.push(d);
    },
    ...(opts?.auth !== undefined ? { auth: opts.auth } : {}),
    // Fake secure chỉ mở SignAndEncrypt (xem fake-plc-opcua.ts) — adapter
    // phải xin đúng mode, mặc định None không khớp endpoint.
    ...(opts?.secure === true ? { securityMode: 'SignAndEncrypt' as const } : {}),
    ...(opts?.autoTrustServer === true ? { autoTrustServer: true } : {}),
    ...(opts?.certificateFolder !== undefined ? { certificateFolder: opts.certificateFolder } : {}),
  });
  adapters.push(adapter);
  const cfg: ControllerConfig = {
    id: 'PLC2',
    def: { id: 'PLC2', mode: 'external', adapter: 'opcua', endpoint, config: {} },
    stepMs: 10,
    scanPeriodMs: 10,
    tags,
  };
  await adapter.init(cfg, io);
  return { fake, endpoint, db, adapter, diags };
}

function setBool(db: TagDB, name: string, v: boolean): void {
  db.set(db.handle(name) as TagHandle, v, 'test');
}

describe('parseOpcuaEndpoint', () => {
  it('opc.tcp://host:port[/path] hợp lệ → {host, port}', () => {
    expect(parseOpcuaEndpoint('opc.tcp://127.0.0.1:4840')).toEqual({ host: '127.0.0.1', port: 4840 });
    expect(parseOpcuaEndpoint('opc.tcp://plc-1:4840/vcs')).toEqual({ host: 'plc-1', port: 4840 });
  });

  it('sai dạng → ném COM-E001', () => {
    for (const bad of [
      '127.0.0.1:4840',
      'tcp://127.0.0.1:4840',
      'http://127.0.0.1:4840',
      'opc.tcp://host:0',
      'opc.tcp://host:70000',
      'opc.tcp://host:abc',
      'opc.tcp://:4840',
    ]) {
      expect(() => parseOpcuaEndpoint(bad)).toThrow(/COM-E001/);
    }
  });
});

describe('opcuaAdapterConfigSchema', () => {
  it('mặc định theo §8.1', () => {
    const cfg = opcuaAdapterConfigSchema.parse({});
    expect(cfg).toMatchObject({
      securityMode: 'None',
      securityPolicy: 'Basic256Sha256',
      nodeIdScheme: 's7-1500',
      publishingIntervalMs: 50,
      writeBatchMs: 20,
      connectTimeoutMs: 5000,
      onDisconnect: 'hold',
      pollMs: 50,
      autoTrustServer: false,
    });
    expect(cfg.auth).toEqual({ type: 'anonymous' });
    expect(cfg.reconnect).toEqual({ initialMs: 500, maxMs: 10000 });
    expect(cfg.namespaceIndex).toBeUndefined();
  });

  it('từ chối giá trị ngoài khoảng', () => {
    for (const bad of [
      { securityMode: 'SignAndEncryptBad' },
      { securityPolicy: 'Basic128Rsa15' },
      { nodeIdScheme: 'siemens' },
      { namespaceIndex: 1 },
      { publishingIntervalMs: 0 },
      { writeBatchMs: 0 },
      { connectTimeoutMs: 0 },
      { reconnect: { initialMs: 0, maxMs: 100 } },
      { onDisconnect: 'ignore' },
      { pollMs: 0 },
      { auth: { type: 'username', user: '', passwordEnv: 'X' } },
    ]) {
      expect(opcuaAdapterConfigSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe('sơ đồ nodeId (tái dùng P4.4)', () => {
  it('s7-1500: START_PB → ns=3;s="START_PB"; DB_Motor.M01.Start → 3 đoạn trích dẫn', () => {
    expect(s71500NodeId(3, 'START_PB')).toBe('ns=3;s="START_PB"');
    expect(s71500NodeId(3, 'DB_Motor.M01.Start')).toBe('ns=3;s="DB_Motor"."M01"."Start"');
  });

  it('vcs: ns=2;s=PLC2.START_PB', () => {
    expect(vcsNodeId(2, 'PLC2', 'START_PB')).toBe('ns=2;s=PLC2.START_PB');
  });
});

describe('OpcuaAdapter — vòng kín với FakePlcOpcua', { timeout: NETWORK_TEST_TIMEOUT_MS }, () => {
  it('nối thành công: state CONNECTED, diagnostics RUN + endpoint + rtt, 8 node đã map', async () => {
    const h = await makeHarness();
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    // Đồng bộ I ban đầu là ghi mạng bất đồng bộ sau khi state đã flip
    // CONNECTED — chờ flush xong mới assert dirtyCount.
    await waitFor(
      () => {
        const info = h.adapter.getDiagnostics().info;
        return info?.['dirtyCount'] === 0 && info['rttMsAvg'] !== null && info['rttMsAvg'] !== undefined;
      },
      h.adapter,
      WAIT_TIMEOUT_MS,
      'dirtyCount=0 + rttMsAvg sau đồng bộ I ban đầu',
    );
    expect(h.adapter.mappedNodeCount).toBe(8);
    const d = h.adapter.getDiagnostics();
    expect(d.state).toBe('RUN');
    expect(d.info?.['endpoint']).toBe(h.endpoint);
    expect(d.info?.['missingNodes']).toEqual([]);
    expect(d.info?.['dirtyCount']).toBe(0);
  });

  it('khởi động: I sang PLC (ghi theo lô) → FB_Motor seal → RUN_CMD về sim (subscription) + quality good', async () => {
    const h = await makeHarness();
    setBool(h.db, 'STOP_OK', true);
    setBool(h.db, 'PERM', true);
    setBool(h.db, 'OVL_OK', true);
    setBool(h.db, 'RUN_FB', true);
    setBool(h.db, 'START_PB', true);
    await waitForLoop(
      () => h.db.read('RUN_CMD').value === true && h.fake.readInput('RUN_FB') === true,
      h.adapter,
      h.fake,
      WAIT_TIMEOUT_MS,
      'RUN_CMD=true + RUN_FB sang fake',
    );
    expect(h.db.read('RUN_CMD').quality).toBe('good');
    // Bằng chứng ghi đã sang PLC: input image phía fake nhận đúng.
    expect(h.fake.readInput('START_PB')).toBe(true);
    expect(h.fake.readInput('STOP_OK')).toBe(true);
    expect(h.fake.readInput('RUN_FB')).toBe(true);
    // Dừng: STOP_OK false → seal nhả → RUN_CMD false.
    setBool(h.db, 'STOP_OK', false);
    await waitForLoop(() => h.db.read('RUN_CMD').value === false, h.adapter, h.fake);
  });

  it('ghi theo lô: đổi nhiều I cùng lúc → fake nhận đủ trong một đợt', async () => {
    const h = await makeHarness();
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    setBool(h.db, 'STOP_OK', true);
    setBool(h.db, 'PERM', true);
    setBool(h.db, 'OVL_OK', true);
    // Fake nhận ghi phía server trước khi client ghi hoàn thành/cập nhật
    // diagnostics — chờ cả 3 input + dirtyCount về 0 + rtt/lastWrite có
    // giá trị rồi mới assert (chữ ký flake OQ-055: rttMsAvg null/dirty=3).
    await waitFor(
      () => {
        const info = h.adapter.getDiagnostics().info;
        return (
          h.fake.readInput('STOP_OK') === true &&
          h.fake.readInput('PERM') === true &&
          h.fake.readInput('OVL_OK') === true &&
          info?.['dirtyCount'] === 0 &&
          info['rttMsAvg'] !== null &&
          info['rttMsAvg'] !== undefined &&
          info['lastWriteAgeMs'] !== null &&
          info['lastWriteAgeMs'] !== undefined
        );
      },
      h.adapter,
      WAIT_TIMEOUT_MS,
      'fake nhận STOP_OK/PERM/OVL_OK + diagnostics dirtyCount=0/rtt/lastWrite',
    );
    expect(h.fake.readInput('OVL_OK')).toBe(true);
    // Diagnostics sau ghi: có rtt đo được, dirtyCount về 0.
    const d = h.adapter.getDiagnostics();
    expect(d.info?.['rttMsAvg']).not.toBeNull();
    expect(d.info?.['lastWriteAgeMs']).not.toBeNull();
    expect(d.info?.['dirtyCount']).toBe(0);
  });

  it("COM-W010: node không tồn tại → cảnh báo + missingNodes, tag khác vẫn chạy", async () => {
    const nodeIds = defaultNodeIds();
    nodeIds.set('START_PB', 'ns=3;s="KHONG_CO_TAG_NAY"');
    const h = await makeHarness({ nodeIds });
    await waitFor(
      () =>
        h.adapter.state === 'CONNECTED' &&
        h.diags.some((d) => d.code === 'COM-W010' && d.message.includes('KHONG_CO_TAG_NAY')),
      h.adapter,
      WAIT_TIMEOUT_MS,
      'CONNECTED + COM-W010 node thiếu',
    );
    expect(h.adapter.getDiagnostics().info?.['missingNodes']).toContain('ns=3;s="KHONG_CO_TAG_NAY"');
    // Tag khác vẫn trao đổi được: STOP_OK sang PLC.
    setBool(h.db, 'STOP_OK', true);
    await waitFor(() => h.fake.readInput('STOP_OK') === true, h.adapter);
    expect(h.fake.readInput('START_PB')).toBe(false);
  });

  it("COM-W011: kiểu node không tương thích (dataType? Int32 cho tag Bool) → loại node", async () => {
    const expectedTypes = defaultExpectedTypes();
    expectedTypes.set('START_PB', DataType.Int32);
    const h = await makeHarness({ expectedTypes });
    await waitFor(
      () =>
        h.adapter.state === 'CONNECTED' &&
        h.diags.some((d) => d.code === 'COM-W011' && d.message.includes('START_PB')),
      h.adapter,
      WAIT_TIMEOUT_MS,
      'CONNECTED + COM-W011 kiểu node',
    );
    expect(h.adapter.mappedNodeCount).toBe(7);
    setBool(h.db, 'START_PB', true);
    await driveSteps(h.adapter);
    expect(h.fake.readInput('START_PB')).toBe(false);
  });

  it("COM-W011 + chặn ghi: tag I map vào node chỉ đọc (RUN_CMD) → BadNotWritable, quality 'bad', không thử lại", async () => {
    const nodeIds = defaultNodeIds();
    nodeIds.set('START_PB', 'ns=3;s="RUN_CMD"');
    const h = await makeHarness({ nodeIds });
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    setBool(h.db, 'START_PB', true);
    await waitFor(() => h.diags.some((d) => d.code === 'COM-W011' && d.message.includes('START_PB')), h.adapter);
    expect(h.adapter.writeBlockedTags).toContain('START_PB');
    expect(h.db.read('START_PB').quality).toBe('bad');
    // Đổi lại giá trị — tag vẫn bị chặn (không thử lại tới khi nối lại).
    const before = h.diags.filter((d) => d.code === 'COM-W011').length;
    setBool(h.db, 'START_PB', false);
    setBool(h.db, 'START_PB', true);
    await driveSteps(h.adapter);
    expect(h.diags.filter((d) => d.code === 'COM-W011').length).toBe(before);
    expect(h.adapter.writeBlockedTags).toContain('START_PB');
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

  it("onDisconnect hold: fake PLC dừng → RUN_CMD giữ giá trị, quality 'uncertain' (khung P4.3, lệch §8.2.5 — xem OQ-415)", async () => {
    const h = await makeHarness({ onDisconnect: 'hold' });
    setBool(h.db, 'STOP_OK', true);
    setBool(h.db, 'PERM', true);
    setBool(h.db, 'OVL_OK', true);
    setBool(h.db, 'RUN_FB', true);
    setBool(h.db, 'START_PB', true);
    await waitForLoop(() => h.db.read('RUN_CMD').value === true, h.adapter, h.fake);
    await h.fake.stop();
    await waitFor(() => h.diags.some((d) => d.code === 'COM-I001'), h.adapter);
    await waitFor(
      () => h.db.read('RUN_CMD').value === true && h.db.read('RUN_CMD').quality === 'uncertain',
      h.adapter,
    );
  });

  it('stop() rồi start() lại → nối lại + ghi lại toàn bộ I đã đổi trong lúc dừng', async () => {
    const h = await makeHarness();
    setBool(h.db, 'STOP_OK', true);
    setBool(h.db, 'PERM', true);
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    await waitFor(() => h.fake.readInput('STOP_OK') === true, h.adapter);
    await h.adapter.stop();
    expect(h.adapter.state).toBe('STOP');
    // Đổi I trong lúc adapter dừng, rồi start lại (step không tự start lại
    // sau stop() — khung chỉ tự start ở step() đầu tiên).
    setBool(h.db, 'OVL_OK', true);
    h.adapter.start();
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    await waitFor(() => h.fake.readInput('OVL_OK') === true, h.adapter);
  });

  it('mất kết nối (fake dừng) → fake chạy lại cùng port → adapter tự nối lại + đồng bộ lại I', async () => {
    const h = await makeHarness();
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    setBool(h.db, 'STOP_OK', true);
    await waitFor(() => h.fake.readInput('STOP_OK') === true, h.adapter);
    const port = h.fake.port;
    await h.fake.stop();
    await waitFor(() => h.adapter.state === 'DISCONNECTED', h.adapter, 15_000, 'DISCONNECTED sau khi fake dừng');
    // I đổi trong lúc mất kết nối — adapter phải ghi lại toàn bộ khi nối lại.
    setBool(h.db, 'PERM', true);
    const fake2 = new FakePlcOpcua();
    fakes.push(fake2);
    const endpoint2 = await fake2.start({ port });
    expect(endpoint2).toBe(h.endpoint);
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter, 15_000, 'CONNECTED lại sau reconnect');
    await waitFor(
      () => fake2.readInput('PERM') === true && fake2.readInput('STOP_OK') === true,
      h.adapter,
      15_000,
      'fake2 nhận PERM + STOP_OK sau reconnect',
    );
    expect(fake2.readInput('STOP_OK')).toBe(true);
  }, 60_000);

  it('endpoint không tới được: init vẫn thành công, state CONNECTING (chưa từng nối), Q quality bad', async () => {
    const h = await makeHarness({ endpoint: 'opc.tcp://127.0.0.1:1' });
    // step() tự start vòng nền; adapter chưa từng CONNECTED ở lại CONNECTING
    // và thử lại theo backoff (DISCONNECTED chỉ khi mất kết nối đã có).
    await waitFor(() => h.adapter.state === 'CONNECTING', h.adapter, WAIT_TIMEOUT_MS, 'adapter start vòng nền');
    for (let i = 1; i <= 60; i++) {
      await h.adapter.step(i * 10, 10);
      expect(h.adapter.state).not.toBe('CONNECTED');
      await sleep(5);
    }
    expect(h.adapter.state).toBe('CONNECTING');
    expect(h.db.read('RUN_CMD').quality).toBe('bad');
    expect(h.adapter.getDiagnostics().info?.['endpoint']).toBe('opc.tcp://127.0.0.1:1');
  });

  it("stop() idempotent + ngắt client (state STOP, gọi lại không ném)", async () => {
    const h = await makeHarness();
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    await h.adapter.stop();
    expect(h.adapter.state).toBe('STOP');
    await h.adapter.stop();
    expect(h.adapter.state).toBe('STOP');
  });

  it("tag M/DB trong mapping → COM-W010 + bỏ qua (khung chỉ trao đổi I/Q)", async () => {
    const tags: TagDef[] = [
      ...FAKE_PLC_MOTOR_TAGS,
      { name: 'M_Counter', type: 'DInt', area: 'M', address: '%MW2', controller: 'PLC2' },
    ];
    const nodeIds = defaultNodeIds(tags);
    nodeIds.set('M_Counter', 'ns=3;s="M_Counter"');
    const h = await makeHarness({ tags, nodeIds });
    expect(h.diags.some((d) => d.code === 'COM-W010' && d.message.includes('M_Counter'))).toBe(true);
    await waitFor(() => h.adapter.state === 'CONNECTED', h.adapter);
    expect(h.adapter.mappedNodeCount).toBe(8);
  });

  it('xác thực username: mật khẩu đúng → CONNECTED; sai → DISCONNECTED', async () => {
    process.env['VCS_FAKE_PLC_PWD'] = 'fake-secret';
    const good = await makeHarness({
      secure: true,
      auth: { type: 'username', user: 'scada', password: 'fake-secret' },
      autoTrustServer: true,
    });
    await waitFor(() => good.adapter.state === 'CONNECTED', good.adapter, 15_000, 'CONNECTED với mật khẩu đúng');
    expect(good.adapter.getDiagnostics().state).toBe('RUN');
    const bad = await makeHarness({
      secure: true,
      auth: { type: 'username', user: 'scada', password: 'sai-mat-khau' },
      autoTrustServer: true,
    });
    // Nối thất bại (sai mật khẩu) → không bao giờ CONNECTED; init vẫn thành công.
    // Khung chỉ set DISCONNECTED khi mất kết nối từ CONNECTED, nên adapter
    // chưa từng nối được ở lại CONNECTING (thử lại theo backoff).
    let T = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 5000) {
      T += 10;
      await bad.adapter.step(T, 10);
      expect(bad.adapter.state).not.toBe('CONNECTED');
      await sleep(5);
    }
    expect(bad.adapter.state).toBe('CONNECTING');
    expect(bad.db.read('RUN_CMD').quality).toBe('bad');
  }, 60_000);
});

describe('opcuaAdapterExtension — factory qua createSimulation', { timeout: NETWORK_TEST_TIMEOUT_MS }, () => {
  function makeProject(controllers: ControllerDef[], tags: TagDef[] = FAKE_PLC_MOTOR_TAGS): SimulationProject {
    const config: ProjectConfig = {
      schemaVersion: 1,
      name: 'OPC UA Adapter Factory',
      language: 'vi',
      seed: 1,
      simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
      files: { tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/', plant: 'plant/equipment.yaml' },
      controllers,
    };
    return { config, tags, catalog: createTagCatalog(tags), diagnostics: [] };
  }

  it("endpoint đúng → controller OpcuaAdapter, kind 'external'", async () => {
    const fake = new FakePlcOpcua();
    fakes.push(fake);
    const endpoint = await fake.start();
    const def: ControllerDef = {
      id: 'PLC2',
      mode: 'external',
      adapter: 'opcua',
      endpoint,
      config: {},
    };
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [opcuaAdapterExtension()],
    });
    expect(bundle.controllers).toHaveLength(1);
    const adapter = bundle.controllers[0] as OpcuaAdapter;
    expect(adapter).toBeInstanceOf(OpcuaAdapter);
    expect(adapter.kind).toBe('external');
    adapters.push(adapter);
  });

  it('endpoint sai → SIM-E001, controller bị bỏ qua (OQ-025)', async () => {
    const def: ControllerDef = {
      id: 'PLC2',
      mode: 'external',
      adapter: 'opcua',
      endpoint: 'tcp://localhost:4840',
      config: {},
    };
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [opcuaAdapterExtension()],
    });
    expect(bundle.controllers).toHaveLength(0);
    expect(bundle.diagnostics.some((d) => d.code === 'SIM-E001' && d.message.includes('COM-E001'))).toBe(true);
  });

  it('file mapping YAML: ghi đè nodeId của START_PB + explicit chỉ dùng file', async () => {
    const fake = new FakePlcOpcua();
    fakes.push(fake);
    const endpoint = await fake.start();
    const def: ControllerDef = {
      id: 'PLC2',
      mode: 'external',
      adapter: 'opcua',
      endpoint,
      config: { mapping: 'comms/plc2-opcua-map.yaml', nodeIdScheme: 'explicit' },
    };
    const yaml = 'map:\n  - tag: RUN_CMD\n    nodeId: \'ns=3;s="RUN_CMD"\'\n';
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [
        opcuaAdapterExtension({
          projectDir: '/proj',
          readFile: (p) => {
            expect(p).toBe('/proj/comms/plc2-opcua-map.yaml');
            return Promise.resolve(yaml);
          },
        }),
      ],
    });
    expect(bundle.controllers).toHaveLength(1);
    const adapter = bundle.controllers[0] as OpcuaAdapter;
    adapters.push(adapter);
    // explicit + chỉ 1 tag trong file → chỉ RUN_CMD được map (1 node sau khi nối).
    await waitFor(() => adapter.state === 'CONNECTED', adapter, WAIT_TIMEOUT_MS, 'adapter explicit CONNECTED');
    expect(adapter.mappedNodeCount).toBe(1);
  });

  it('khai mapping nhưng không có projectDir → SIM-E001', async () => {
    const def: ControllerDef = {
      id: 'PLC2',
      mode: 'external',
      adapter: 'opcua',
      endpoint: 'opc.tcp://127.0.0.1:4840',
      config: { mapping: 'comms/plc2-opcua-map.yaml' },
    };
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [opcuaAdapterExtension()],
    });
    expect(bundle.controllers).toHaveLength(0);
    expect(bundle.diagnostics.some((d) => d.code === 'SIM-E001')).toBe(true);
  });

  it('username thiếu biến môi trường → SIM-E001 (fail-loud)', async () => {
    delete process.env['VCS_PLC2_PWD'];
    const def: ControllerDef = {
      id: 'PLC2',
      mode: 'external',
      adapter: 'opcua',
      endpoint: 'opc.tcp://127.0.0.1:4840',
      config: { auth: { type: 'username', user: 'scada', passwordEnv: 'VCS_PLC2_PWD' } },
    };
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [opcuaAdapterExtension()],
    });
    expect(bundle.controllers).toHaveLength(0);
    expect(bundle.diagnostics.some((d) => d.code === 'SIM-E001' && d.message.includes('VCS_PLC2_PWD'))).toBe(true);
  });

  it('mapping nhắc tag lạ → SIM-E001', async () => {
    const fake = new FakePlcOpcua();
    fakes.push(fake);
    const endpoint = await fake.start();
    const def: ControllerDef = {
      id: 'PLC2',
      mode: 'external',
      adapter: 'opcua',
      endpoint,
      config: { mapping: 'comms/plc2-opcua-map.yaml' },
    };
    const yaml = 'map:\n  - tag: KHONG_CO_TAG\n    nodeId: \'ns=3;s="X"\'\n';
    const bundle = await createSimulation(makeProject([def]), {
      extensions: [
        opcuaAdapterExtension({
          projectDir: '/proj',
          readFile: () => Promise.resolve(yaml),
        }),
      ],
    });
    expect(bundle.controllers).toHaveLength(0);
    expect(bundle.diagnostics.some((d) => d.code === 'SIM-E001')).toBe(true);
  });
});
