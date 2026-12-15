// Bench OPC UA server — M4 §14 + AMENDMENTS E3 (P4.4). Chạy: `pnpm bench`
// (bước opcua, sau closedloop) hoặc trực tiếp bằng tsx. Đo pull-sampling
// TRƯỚC (E3): nếu pull không đạt ngưỡng thì fallback push cho I/Q + ADR,
// không hạ ngưỡng lặng lẽ.
//
// Đo (sim 1×, bước 10 ms, project ~2000 tag; server + client cùng process
// bench — CPU quy cho OPC UA = chênh lệch so với baseline sim-only, vì
// client cũng nằm trong cùng process nên chênh lệch là cận TRÊN của chi phí
// server thật):
//   1. startup5000Ms — start() với 5000 node ≤ 5000 ms (§14).
//   2. cpuDeltaPct — CPU quy cho OPC UA (2000 monitored item @100 ms,
//      sim chạy 1×) ≤ 25% một core (§14).
//   3. notifications — số datachange nhận được ≥ 2000 (mỗi item ít nhất
//      giá trị khởi đầu; chứng tỏ subscription giao đủ).
//   4. writeLatencyMedianMs — ghi từ client → tag hiệu lực (broker.read
//      thấy giá trị mới) khi sim đang chạy, trung vị ≤ stepMs + 20 ms (§14).
//   5. driftMs — sim time so với wall sau ~10 s chạy 1× ≤ 50 ms (§14);
//      vòng chạy dùng Pacer (đuổi kịp như SimulationService), không phải
//      setInterval naiv (trễ tích lũy làm drift giả); cửa sổ đo bắt đầu
//      sau 2 s settle (monitorItems chặn event loop làm sim tụt rồi đuổi
//      kịp — không settle, drift đo được −60 ms giả, xem OQ-414 điểm 23).
// latencyP95Ms của notification chỉ in (không có ngưỡng trong spec).
// Ghi `bench/results.json` (file sinh, không commit). Exit ≠ 0 khi FAIL.

import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { performance } from 'node:perf_hooks';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AttributeIds,
  DataType,
  OPCUAClient,
  TimestampsToReturn,
  Variant,
  type ClientSession,
  type ClientSubscription,
} from 'node-opcua';
import { createTagCatalog, type ProjectConfig, type TagDef, type TagValue } from '@vcs/schemas';
import {
  ManualClock,
  Pacer,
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
  type TagHandle,
} from '@vcs/kernel';
import { defaultOpcUaServerConfig, OpcUaServer, type OpcUaServerConfig } from '@vcs/comms';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'bench', 'results.json');

const STEP_MS = 10;
const MONITORED_N = 2000;
const STARTUP_N = 5000;
const SAMPLING_MS = 100;
const BASELINE_MS = 3000;
const SETTLE_MS = 2000;
const RUN_MS = 10000;
const THRESHOLD_STARTUP_MS = 5000;
const THRESHOLD_CPU_PCT = 25;
const THRESHOLD_WRITE_MS = STEP_MS + 20;
const THRESHOLD_DRIFT_MS = 50;
const TICK_MS = 5;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] as number;
}

function p95(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] as number;
}

/** Controller stub introspectable: M/DB sống trong map (như test tích hợp). */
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

/** Sinh n tag: 35% I Bool, 35% Q Bool, 20% I Int, 10% M DInt + 1 tag ghi W_Probe. */
function makeDefs(n: number): TagDef[] {
  const defs: TagDef[] = [];
  const nIBool = Math.floor(n * 0.35);
  const nQBool = Math.floor(n * 0.35);
  const nIInt = Math.floor(n * 0.2);
  const nM = n - nIBool - nQBool - nIInt;
  for (let i = 0; i < nIBool; i++) {
    defs.push({
      name: `DI_${String(i).padStart(4, '0')}`,
      type: 'Bool',
      area: 'I',
      address: `%I${String(Math.floor(i / 8))}.${String(i % 8)}`,
      controller: 'PLC1',
      signal: { kind: 'DI' },
      initial: i % 2 === 0,
    });
  }
  for (let i = 0; i < nQBool; i++) {
    defs.push({
      name: `DO_${String(i).padStart(4, '0')}`,
      type: 'Bool',
      area: 'Q',
      address: `%Q${String(Math.floor(i / 8))}.${String(i % 8)}`,
      controller: 'PLC1',
      signal: { kind: 'DO' },
      initial: false,
    });
  }
  for (let i = 0; i < nIInt; i++) {
    defs.push({
      name: `AI_${String(i).padStart(4, '0')}`,
      type: 'Int',
      area: 'I',
      address: `%IW${String(64 + i * 2)}`,
      controller: 'PLC1',
      signal: { kind: 'AI' },
      initial: i,
    });
  }
  for (let i = 0; i < nM; i++) {
    defs.push({ name: `M_${String(i).padStart(4, '0')}`, type: 'DInt', area: 'M', address: `%MD${String(i * 4)}`, controller: 'PLC1' });
  }
  defs.push({ name: 'W_Probe', type: 'Int', area: 'I', address: '%IW9000', controller: 'PLC1', initial: 0 });
  return defs;
}

interface BenchCtx {
  broker: TagBroker;
  server: OpcUaServer;
  sim: SimulationOrchestrator;
  tags: TagDB;
  stub: StubController;
  projectDir: string;
  ioDefs: TagDef[];
  mDefs: TagDef[];
  running: { v: boolean };
}

async function buildCtx(n: number, serverId: string): Promise<BenchCtx> {
  const ds = makeDefs(n);
  const projectDir = await fs.mkdtemp(join(tmpdir(), 'vcs-opcua-bench-'));
  const clock = new ManualClock();
  const ioDefs = ds.filter((d) => d.area === 'I' || d.area === 'Q');
  const mDefs = ds.filter((d) => d.area === 'M');
  const tags = new TagDB(ioDefs, clock);
  const io = new TagDbIoBus(tags);
  const sim = new SimulationOrchestrator(tags, clock, io, { stepMs: STEP_MS, seed: 1 });
  const config: ProjectConfig = {
    schemaVersion: 1,
    name: 'OPC UA Bench Fixture',
    language: 'vi',
    seed: 1,
    simulation: { stepMs: STEP_MS, plcScanMs: STEP_MS, timeScale: 1, retentiveMBytes: 0 },
    files: { tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/', plant: 'plant/equipment.yaml' },
    controllers: [{ id: 'PLC1', mode: 'builtin', vendor: 'demo', model: 'stub', config: {} }],
  };
  const project: SimulationProject = { config, tags: ds, catalog: createTagCatalog(ds), diagnostics: [] };
  const stub = new StubController();
  for (const d of mDefs) stub.mem.set(d.name, 0);
  const bundle: SimulationBundle = { sim, tags, clock, io, project, controllers: [stub], diagnostics: [] };
  const broker = new TagBroker(bundle, { now: () => Date.now() });
  const running = { v: false };
  const hooks: BrokerHooks = {
    post: (cmd) => {
      sim.post(cmd);
    },
    applyIfIdle: () => {
      sim.applyInbox();
      tags.flush();
    },
    isRunning: () => running.v,
  };
  broker.attach(hooks);
  const cfg: OpcUaServerConfig = { ...defaultOpcUaServerConfig(serverId, 'PLC1'), port: 0 };
  const server = new OpcUaServer({ broker, config: cfg, projectDir, tagDefs: ds });
  return { broker, server, sim, tags, stub, projectDir, ioDefs, mDefs, running };
}

/** % một core trong cửa sổ: cpuUsage delta / wall delta. */
function cpuPct(startCpu: NodeJS.CpuUsage, startWallMs: number): number {
  const d = process.cpuUsage(startCpu);
  const wallUs = (performance.now() - startWallMs) * 1000;
  return ((d.user + d.system) / wallUs) * 100;
}

async function main(): Promise<void> {
  const failures: string[] = [];
  const results: Record<string, number> = {};

  // 1. Startup với 5000 node.
  const ctx5k = await buildCtx(STARTUP_N, 'opcua-bench-5k');
  const t0 = performance.now();
  await ctx5k.server.start();
  const startupMs = performance.now() - t0;
  results.opcuaStartup5000Ms = Math.round(startupMs * 10) / 10;
  console.log(`opcua startup 5000 nodes: ${String(results.opcuaStartup5000Ms)} ms (ngưỡng ≤ ${String(THRESHOLD_STARTUP_MS)})`);
  if (startupMs > THRESHOLD_STARTUP_MS) failures.push(`startup ${startupMs.toFixed(0)} ms > ${String(THRESHOLD_STARTUP_MS)}`);
  await ctx5k.server.stop();
  await fs.rm(ctx5k.projectDir, { recursive: true, force: true });

  // 2. Vòng chạy 2000 monitored item.
  const ctx = await buildCtx(MONITORED_N, 'opcua-bench-2k');
  await ctx.server.start();
  const pacer = new Pacer(() => Date.now(), { timeScale: 1 });
  const ioCount = ctx.ioDefs.length;
  const handles = Array.from({ length: ioCount }, (_, i) => i as TagHandle);
  // Probe: AI_0000 (Int đầu tiên) — tăng mỗi bước, đo latency notification.
  const probeIdx = ctx.ioDefs.findIndex((d) => d.type === 'Int');
  let probeValue = ctx.ioDefs[probeIdx]?.initial as number;
  let probeChangeWall = 0;
  let laggingTicks = 0;
  const latencies: number[] = [];
  let notifications = 0;
  let tick = 0;
  const rotate = (): void => {
    tick++;
    // Mỗi bước đổi 20 tag I/Q (xoay vòng) + tăng probe.
    for (let k = 0; k < 20; k++) {
      const h = handles[(tick * 20 + k) % ioCount] as TagHandle;
      const def = ctx.ioDefs[(tick * 20 + k) % ioCount] as TagDef;
      if (def.type === 'Bool') ctx.tags.set(h, tick % 2 === 0);
      else ctx.tags.set(h, tick % 1000);
    }
    probeValue += 1;
    ctx.tags.set(handles[probeIdx] as TagHandle, probeValue);
    probeChangeWall = Date.now();
  };
  const drive = (): void => {
    const { steps, lagging } = pacer.plan(ctx.sim.simTimeMs, STEP_MS);
    if (lagging) laggingTicks++;
    for (let i = 0; i < steps; i++) {
      rotate();
      ctx.sim.stepOnce();
    }
  };

  // Dọn trong finally: lỗi giữa chừng (vd monitorItems) cũng phải dừng
  // interval + đóng client/server, nếu không process treo.
  let timer: NodeJS.Timeout | undefined;
  let client: OPCUAClient | undefined;
  let session: ClientSession | undefined;
  let sub: ClientSubscription | undefined;
  try {
    ctx.running.v = true;
    pacer.start(ctx.sim.simTimeMs);
    timer = setInterval(drive, TICK_MS);

  // Baseline CPU: sim chạy, chưa có subscription.
  const baseCpu = process.cpuUsage();
  const baseWall = performance.now();
  await sleep(BASELINE_MS);
  const baselineCpuPct = cpuPct(baseCpu, baseWall);
  console.log(`opcua baseline CPU (sim-only, ${String(BASELINE_MS)} ms): ${baselineCpuPct.toFixed(2)}% một core`);

  // Subscription 2000 item @100 ms.
  const client0 = OPCUAClient.create({ endpointMustExist: false });
  client = client0;
  await client0.connect(ctx.server.endpointUrl as string);
  const session0: ClientSession = await client0.createSession();
  session = session0;
  const sub0: ClientSubscription = await session0.createSubscription2({
    requestedPublishingInterval: SAMPLING_MS,
    requestedLifetimeCount: 100,
    requestedMaxKeepAliveCount: 10,
    maxNotificationsPerPublish: 0,
    publishingEnabled: true,
    priority: 10,
  });
  const monitoredDefs = [...ctx.ioDefs, ...ctx.mDefs].filter((d) => d.name !== 'W_Probe');
  const nodeIds = monitoredDefs
    .map((d) => ctx.server.getNodeId(d.name))
    .filter((s): s is string => s !== undefined)
    .map((s) => ({ nodeId: s, attributeId: AttributeIds.Value }));
  if (nodeIds.length !== MONITORED_N) throw new Error(`bench: mong đợi ${String(MONITORED_N)} nodeId, có ${String(nodeIds.length)}`);
  sub = sub0;
  const group = await sub0.monitorItems(
    nodeIds,
    { samplingInterval: SAMPLING_MS, queueSize: 10, discardOldest: true },
    TimestampsToReturn.Both,
  );
  // Group emit 'changed' kèm index trong monitoredDefs (probeIdx không đổi
  // khi loại W_Probe vì W_Probe là phần tử cuối ioDefs).
  group.on('changed', (_item, _dv, index) => {
    notifications++;
    if (index === probeIdx) latencies.push(Date.now() - probeChangeWall);
  });

  // Settle: monitorItems 2000 item chặn event loop ~1–2 s → sim tụt lại
  // ở đầu cửa sổ rồi đuổi kịp trong cửa sổ đo, làm drift đo được âm giả
  // tới −60 ms (đo được 2026-12-02: −10/−20/−50/−60 không ổn định).
  // Chờ sim đuổi kịp mốc Pacer rồi mới bắt đầu cửa sổ đo — drift đo sau
  // đó mới là tải steady-state của sampling (§14: sim không trôi > 50 ms).
  await sleep(SETTLE_MS);
  laggingTicks = 0;

  const simStart = ctx.sim.simTimeMs;
  const wallStart = Date.now();
  const runCpu = process.cpuUsage();
  const runWall = performance.now();
  await sleep(RUN_MS);
  const totalCpuPct = cpuPct(runCpu, runWall);
  const cpuDeltaPct = Math.max(0, totalCpuPct - baselineCpuPct);
  const wallElapsed = Date.now() - wallStart;
  const simAdvanced = ctx.sim.simTimeMs - simStart;
  const driftMs = wallElapsed - simAdvanced;
  results.opcuaMonitored2000CpuDeltaPct = Math.round(cpuDeltaPct * 100) / 100;
  results.opcuaMonitored2000CpuTotalPct = Math.round(totalCpuPct * 100) / 100;
  results.opcuaMonitored2000Notifications = notifications;
  results.opcuaMonitored2000LatencyP95Ms = Math.round(p95(latencies) * 10) / 10;
  results.opcuaDriftMs = Math.round(driftMs * 10) / 10;
  console.log(`opcua 2000 monitored @100ms: CPU tổng ${totalCpuPct.toFixed(2)}%, delta OPC UA ${cpuDeltaPct.toFixed(2)}% (ngưỡng ≤ ${String(THRESHOLD_CPU_PCT)}%)`);
  console.log(`opcua notifications nhận: ${String(notifications)} (ngưỡng ≥ ${String(MONITORED_N)}); latency probe p95: ${String(results.opcuaMonitored2000LatencyP95Ms)} ms (chỉ in)`);
  console.log(`opcua drift sim-vs-wall sau ${(RUN_MS / 1000).toFixed(0)}s: ${driftMs.toFixed(1)} ms (ngưỡng ≤ ${String(THRESHOLD_DRIFT_MS)} ms; laggingTicks=${String(laggingTicks)})`);
  if (cpuDeltaPct > THRESHOLD_CPU_PCT) failures.push(`CPU delta ${cpuDeltaPct.toFixed(2)}% > ${String(THRESHOLD_CPU_PCT)}%`);
  if (notifications < MONITORED_N) failures.push(`notifications ${String(notifications)} < ${String(MONITORED_N)}`);
  if (Math.abs(driftMs) > THRESHOLD_DRIFT_MS) failures.push(`drift ${driftMs.toFixed(1)} ms > ${String(THRESHOLD_DRIFT_MS)} ms`);

  // 3. Write latency khi sim đang chạy (ghi W_Probe, chờ broker.read thấy).
  const writeLatencies: number[] = [];
  for (let i = 0; i < 20; i++) {
    const v = 1000 + i;
    const w0 = Date.now();
    const rc = await session0.write({
      nodeId: ctx.server.getNodeId('W_Probe') as string,
      attributeId: AttributeIds.Value,
      value: { value: new Variant({ dataType: DataType.Int16, value: v }) },
    });
    if (rc.value !== 0) throw new Error(`bench: write W_Probe trả ${String(rc.value)}, mong đợi Good`);
    for (;;) {
      if (ctx.broker.read('W_Probe').value === v) break;
      if (Date.now() - w0 > 500) throw new Error('bench: write W_Probe không hiệu lực sau 500 ms');
      await sleep(1);
    }
    writeLatencies.push(Date.now() - w0);
  }
  const writeMedian = median(writeLatencies);
  results.opcuaWriteLatencyMedianMs = Math.round(writeMedian * 10) / 10;
  console.log(`opcua write latency (trung vị 20 lần): ${writeMedian.toFixed(1)} ms (ngưỡng ≤ ${String(THRESHOLD_WRITE_MS)} ms)`);
  if (writeMedian > THRESHOLD_WRITE_MS) failures.push(`write latency ${writeMedian.toFixed(1)} ms > ${String(THRESHOLD_WRITE_MS)} ms`);

  } finally {
    if (timer !== undefined) clearInterval(timer);
    ctx.running.v = false;
    if (sub !== undefined) await sub.terminate().catch(() => undefined);
    if (session !== undefined) await session.close().catch(() => undefined);
    if (client !== undefined) await client.disconnect().catch(() => undefined);
    await ctx.server.stop();
    await fs.rm(ctx.projectDir, { recursive: true, force: true });
  }

  // Ghi results.json (hợp nhất như các bench khác).
  let prev: Record<string, unknown> = {};
  try {
    prev = JSON.parse(await fs.readFile(OUT, 'utf8')) as Record<string, unknown>;
  } catch {
    prev = {};
  }
  await fs.writeFile(OUT, JSON.stringify({ ...prev, ...results }, null, 2) + '\n');
  console.log(`opcua bench: ${failures.length === 0 ? 'PASS' : `FAIL — ${failures.join('; ')}`}`);
  if (failures.length > 0) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error('opcua bench: lỗi', err);
  process.exit(1);
});
