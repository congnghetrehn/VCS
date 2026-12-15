// Bench S7 server — M5 §14 (P5.9a, docs/plans/P5.9-plan.md §3 mục 10,
// §4 Bench). Chạy: `pnpm bench` (bước s7) hoặc trực tiếp bằng tsx.
// Ngưỡng §14 (không hạ):
//   1. Đọc 480 byte ≤ 2 ms — một ReadVar item BYTE 480 byte vùng M qua
//      S7TcpClient thật → S7TcpServer thật (TCP loopback, cổng 0), trung
//      vị RTT (p95 chỉ in). PDU đàm phán 960 (S7_MAX_PDU, cả hai phía) để
//      480 byte vừa MỘT request/response; với PDU 480 response không chứa
//      nổi 480 byte dữ liệu + header nên spec buộc hiểu theo PDU lớn.
//      Cả 480 byte đều phủ bởi tag thật (120 tag DInt %MD0..%MD476) nên
//      server phải đọc live qua TagBroker + encode từng byte, không đọc
//      image thô toàn 0.
//   2. 200 yêu cầu/giây ổn định — chạy tuần tự liên tục (back-to-back,
//      cùng item 480 byte) trong 5 s: tốc độ hoàn thành ≥ 200 req/s và
//      0 lỗi. Đây là cận dưới mạnh hơn nhịp ép 200/s (server chứng minh
//      duy trì được ≥ 200/s suốt cửa sổ, không chỉ theo kịp nhịp đặt).
// Fixture broker theo mẫu packages/comms/src/s7/server.test.ts:
// TagBroker trên SimulationBundle + StubController introspectable cho M.
// Đo có warm-up, lấy trung vị. Kết quả hợp nhất vào `bench/results.json`
// dạng lồng {thresholds, results, pass} như softplc/tagdb (không theo
// dạng phẳng của opcua). Exit ≠ 0 khi FAIL.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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
import {
  S7TcpClient,
  S7TcpServer,
  buildS7Mapping,
  s7ReadItemBytes,
  type S7ServerRuntimeConfig,
} from '@vcs/comms';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'bench', 'results.json');

const READ_BYTES = 480;
const THRESHOLD_READ_MEDIAN_MS = 2;
const THRESHOLD_REQUESTS_PER_SEC = 200;
const PDU_SIZE = 960;
const READ_WARMUP = 100;
const READ_SAMPLES = 500;
const SUSTAINED_MS = 5000;

/** Controller stub introspectable: M sống trong map (như s7/server.test.ts). */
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

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] as number;
}

function p95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] as number;
}

/** 120 tag DInt phủ kín %MD0..%MD476 (= 480 byte) + 1 cặp I/Q cho TagDB. */
function makeDefs(): TagDef[] {
  const defs: TagDef[] = [
    {
      name: 'DI_Bench',
      type: 'Bool',
      area: 'I',
      address: '%I0.0',
      controller: 'PLC1',
      signal: { kind: 'DI' },
      initial: true,
    },
    {
      name: 'DO_Bench',
      type: 'Bool',
      area: 'Q',
      address: '%Q0.0',
      controller: 'PLC1',
      signal: { kind: 'DO' },
      initial: false,
    },
  ];
  for (let i = 0; i < READ_BYTES / 4; i++) {
    defs.push({
      name: `M_Bench_${String(i).padStart(3, '0')}`,
      type: 'DInt',
      area: 'M',
      address: `%MD${String(i * 4)}`,
      controller: 'PLC1',
    });
  }
  return defs;
}

function makeBroker(ds: TagDef[]): { broker: TagBroker; stub: StubController } {
  const clock = new ManualClock();
  const tags = new TagDB(
    ds.filter((d) => d.area === 'I' || d.area === 'Q'),
    clock,
  );
  const io = new TagDbIoBus(tags);
  const sim = new SimulationOrchestrator(tags, clock, io, { stepMs: 10, seed: 1 });
  const config: ProjectConfig = {
    schemaVersion: 1,
    name: 'S7 Bench Fixture',
    language: 'vi',
    seed: 1,
    simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
    files: {
      tags: 'tags/tags.yaml',
      comms: 'comms/comms.yaml',
      hmi: 'hmi/',
      plant: 'plant/equipment.yaml',
    },
    controllers: [{ id: 'PLC1', mode: 'builtin', vendor: 'demo', model: 'stub', config: {} }],
  };
  const project: SimulationProject = {
    config,
    tags: ds,
    catalog: createTagCatalog(ds),
    diagnostics: [],
  };
  const stub = new StubController();
  for (let i = 0; i < READ_BYTES / 4; i++) {
    // Giá trị tất định khác 0 từng tag: byte đọc về kiểm được là dữ liệu thật.
    stub.mem.set(`M_Bench_${String(i).padStart(3, '0')}`, 0x01020304 + i);
  }
  const bundle: SimulationBundle = {
    sim,
    tags,
    clock,
    io,
    project,
    controllers: [stub],
    diagnostics: [],
  };
  const broker = new TagBroker(bundle, { now: () => Date.now() });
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
  return { broker, stub };
}

interface S7BenchResult {
  readMedianMs: number;
  readP95Ms: number;
  sustainedRequests: number;
  sustainedErrors: number;
  requestsPerSec: number;
}

async function benchS7(): Promise<S7BenchResult> {
  const ds = makeDefs();
  const { broker } = makeBroker(ds);
  const config: S7ServerRuntimeConfig = {
    id: 's7-bench',
    controller: 'PLC1',
    host: '127.0.0.1',
    port: 0,
    rackSlot: [[0, 1]],
    unmapped: 'store',
    limits: { maxConnections: 8, pduSize: PDU_SIZE },
  };
  const built = buildS7Mapping(broker.list(), config.id, config.controller);
  if (!built.ok) {
    throw new Error(`bench s7: mapping lỗi: ${built.diagnostics.map((d) => d.message).join('; ')}`);
  }
  if (built.mapping.imageSizes.M !== READ_BYTES) {
    throw new Error(
      `bench s7: image M ${String(built.mapping.imageSizes.M)} byte, cần đúng ${String(READ_BYTES)} — fixture bench sai`,
    );
  }
  const server = new S7TcpServer({ broker, mapping: built.mapping, config });
  const port = await server.start();
  const client = new S7TcpClient({
    host: '127.0.0.1',
    port,
    rack: 0,
    slot: 1,
    requestedPdu: PDU_SIZE,
  });
  const item = s7ReadItemBytes('M', 0, 0, READ_BYTES);
  const readOnce = async (): Promise<void> => {
    const res = await client.readVar([item]);
    const first = res[0];
    if (first === undefined || first.data.length !== READ_BYTES) {
      throw new Error(
        `bench s7: đọc trả ${String(first?.data.length ?? 0)} byte, cần ${String(READ_BYTES)} (returnCode ${String(first?.returnCode ?? -1)})`,
      );
    }
    // Byte đầu của M_Bench_0 = 0x01 (BE của 0x01020304): dữ liệu live thật.
    if (first.data[0] !== 0x01 || first.data[3] !== 0x04) {
      throw new Error('bench s7: byte đầu đọc về không khớp giá trị tag đã đặt (0x01020304 BE)');
    }
  };
  try {
    await client.connect();
    if (client.pduSize !== PDU_SIZE) {
      throw new Error(
        `bench s7: PDU đàm phán ${String(client.pduSize)}, cần ${String(PDU_SIZE)} để đọc ${String(READ_BYTES)} byte một request`,
      );
    }
    for (let i = 0; i < READ_WARMUP; i++) await readOnce();
    const samples: number[] = [];
    for (let i = 0; i < READ_SAMPLES; i++) {
      const t0 = performance.now();
      await readOnce();
      samples.push(performance.now() - t0);
    }
    // Ổn định: tuần tự liên tục trong cửa sổ SUSTAINED_MS, đếm hoàn thành + lỗi.
    let sustainedRequests = 0;
    let sustainedErrors = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < SUSTAINED_MS) {
      try {
        await readOnce();
        sustainedRequests++;
      } catch {
        sustainedErrors++;
      }
    }
    const elapsedSec = (performance.now() - t0) / 1000;
    return {
      readMedianMs: median(samples),
      readP95Ms: p95(samples),
      sustainedRequests,
      sustainedErrors,
      requestsPerSec: sustainedRequests / elapsedSec,
    };
  } finally {
    await client.disconnect();
    await server.stop();
  }
}

async function main(): Promise<void> {
  const r = await benchS7();
  const readPass = r.readMedianMs <= THRESHOLD_READ_MEDIAN_MS;
  const ratePass = r.requestsPerSec >= THRESHOLD_REQUESTS_PER_SEC && r.sustainedErrors === 0;

  console.log('bench s7 (M5 §14) — S7TcpServer + S7TcpClient loopback, trung vị, có warm-up:');
  console.log(
    `  đọc ${String(READ_BYTES)} byte (1 ReadVar, PDU ${String(PDU_SIZE)}): ` +
      `trung vị ${r.readMedianMs.toFixed(3)} ms (ngưỡng ≤ ${String(THRESHOLD_READ_MEDIAN_MS)} ms) ` +
      `${readPass ? 'PASS' : 'FAIL'}; p95 ${r.readP95Ms.toFixed(3)} ms (chỉ in)`,
  );
  console.log(
    `  ổn định ${String(SUSTAINED_MS / 1000)} s tuần tự: ${String(r.sustainedRequests)} yêu cầu, ` +
      `${Math.round(r.requestsPerSec).toLocaleString('en-US')} req/s ` +
      `(ngưỡng ≥ ${String(THRESHOLD_REQUESTS_PER_SEC)} req/s), lỗi ${String(r.sustainedErrors)} ${ratePass ? 'PASS' : 'FAIL'}`,
  );

  let prev: Record<string, unknown> = {};
  if (existsSync(OUT)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(OUT, 'utf8'));
      if (typeof parsed === 'object' && parsed !== null) prev = parsed as Record<string, unknown>;
    } catch {
      prev = {};
    }
  }
  const merged = {
    ...prev,
    thresholds: {
      ...((prev['thresholds'] as Record<string, unknown> | undefined) ?? {}),
      s7Read480MedianMs: THRESHOLD_READ_MEDIAN_MS,
      s7RequestsPerSec: THRESHOLD_REQUESTS_PER_SEC,
    },
    results: {
      ...((prev['results'] as Record<string, unknown> | undefined) ?? {}),
      s7Read480MedianMs: Number(r.readMedianMs.toFixed(3)),
      s7Read480P95Ms: Number(r.readP95Ms.toFixed(3)),
      s7RequestsPerSec: Math.round(r.requestsPerSec),
      s7SustainedRequests: r.sustainedRequests,
      s7SustainedErrors: r.sustainedErrors,
    },
    pass: {
      ...((prev['pass'] as Record<string, unknown> | undefined) ?? {}),
      s7: readPass && ratePass,
    },
  };
  writeFileSync(OUT, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  if (!readPass || !ratePass) {
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  console.error('s7 bench: lỗi', err);
  process.exit(1);
});
