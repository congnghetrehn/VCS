// Script đo hiệu năng M3 §13 cho gói nghiệm thu G3 (không phải test suite).
// Chạy:
//   NODE_OPTIONS=--expose-gc node node_modules/tsx/dist/cli.mjs scripts/g3-measure-perf.ts [--out <dir>] [--demo-results <results.json>]
// `--expose-gc` để đo heap TraceStore chính xác (gc trước/sau); thiếu gc thì
// đo heapUsed thô và ghi rõ `gc: false` trong kết quả.
//
// Đo 3 phần, mỗi phần ghi phương pháp + số đo (không bịa ngưỡng):
//   (a) eval/s: monitor `within` trên biểu thức đơn giản `RUN_FB == true`
//       (stub host trả false mãi → monitor không bao giờ quyết định; mỗi bước
//       = 1 lần evaluateEndOfStep + 1 lần commit, đúng việc executor làm mỗi
//       bước cho mỗi kỳ vọng đã arm — xem packages/testing/src/exec/executor.ts:1142).
//       Đây là chi phí ĐÁNH GIÁ kỳ vọng, không gồm bước plant/PLC (đo riêng
//       bằng `pnpm bench`: plant/closed-loop bước/s).
//   (b) report 200 test × 4 biểu đồ: thời gian buildReportHtml (median 3 lần)
//       + kích thước HTML (byte) + thời gian `vcs report build` CLI end-to-end.
//   (c) TraceStore: heap cho 100k và 2M sự kiện (1 tag bật/tắt mỗi bước) +
//       trace lớn nhất trong results.json demo (nếu có --demo-results).

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  buildReportHtml,
  compileExpr,
  createMapResolver,
  createMonitor,
  computeResultsHash,
  TraceStore,
  validateRunResult,
  type CompiledExpr,
  type RunResult,
  type TestHost,
  type TestResult,
} from '@vcs/testing';

const execFileAsync = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TSX = join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const CLI = join(ROOT, 'apps', 'cli', 'src', 'index.ts');

function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] as number;
}

function sha64(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

function gcIfAvailable(): boolean {
  const g = (globalThis as { gc?: () => void }).gc;
  if (typeof g === 'function') {
    g();
    return true;
  }
  return false;
}

/** Host giả tối thiểu cho đo monitor (theo mẫu ScriptedHost ở executor-property.test.ts). */
class StubHost {
  readRef(): boolean {
    return false; // RUN_FB == false mãi → monitor `within` không bao giờ quyết định.
  }

  evaluate(compiled: CompiledExpr, nowMs: number): boolean {
    const values = compiled.refs.map(() => this.readRef());
    return compiled.evaluate({ nowMs, values }) as boolean;
  }

  commit(compiled: CompiledExpr, nowMs: number): void {
    compiled.commit(nowMs);
  }

  asTestHost(): TestHost {
    return this as unknown as TestHost;
  }
}

function mustCompile(expr: string): CompiledExpr {
  const resolver = createMapResolver({
    tags: { RUN_FB: { type: 'bool', area: 'I' } },
    roles: {},
    obs: {},
  });
  const r = compileExpr(expr, resolver);
  if (!r.ok) throw new Error(`không biên dịch được '${expr}'`);
  return r.compiled;
}

/** (a) eval/s — 1 kỳ vọng đơn giản × 1 bước.
 * Đo theo thời gian (mỗi lần chạy 2 s wall, đếm số bước hoàn thành) thay vì
 * đếm bước cố định — tránh nhiễu GC/JIT khi mỗi lần chỉ kéo dài ~0,05 s.
 * Lần 0 là warmup (JIT), không tính; median 5 lần sau. */
function measureEvalPerSec(): { evalPerSecMedian: number; evalPerSecRuns: number[]; evalPerSecMin: number } {
  const compiled = mustCompile('RUN_FB == true');
  const host = new StubHost();
  const runs: number[] = [];
  for (let rep = 0; rep < 6; rep++) {
    const monitor = createMonitor(
      { id: 'M1', kind: 'within', expr: 'RUN_FB == true', compiled, withinMs: 1_000_000_000 },
      0,
    );
    let n = 0;
    const t0 = performance.now();
    let now = t0;
    while (now - t0 < 2000) {
      const outcome = monitor.evaluateEndOfStep(n * 10, host.asTestHost());
      if (outcome !== undefined) throw new Error(`monitor quyết định sớm ở bước ${String(n)} — phép đo vô hiệu`);
      host.commit(compiled, n * 10);
      n++;
      if (n % 1024 === 0) now = performance.now();
    }
    const wallSec = (performance.now() - t0) / 1000;
    if (rep > 0) runs.push(n / wallSec);
  }
  return {
    evalPerSecMedian: Math.round(median(runs)),
    evalPerSecRuns: runs.map((x) => Math.round(x)),
    evalPerSecMin: Math.round(Math.min(...runs)),
  };
}

/** (c) TraceStore — heap cho N sự kiện (1 tag bật/tắt mỗi bước). */
function measureTraceHeap(
  events: number,
): {
  events: number;
  heapMB: number;
  bytesPerEvent: number;
  gc: boolean;
  truncated: boolean;
  dropped: number;
  warnings: string[];
} {
  const store = new TraceStore({ tags: ['T1'] });
  let v = false;
  const gc = gcIfAvailable();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < events; i++) {
    v = !v;
    const cur = v;
    store.recordStep(i * 10, () => cur, () => undefined);
  }
  gcIfAvailable();
  const after = process.memoryUsage().heapUsed;
  const data = store.data();
  const heapMB = (after - before) / 1024 / 1024;
  return {
    events,
    heapMB: Math.round(heapMB * 100) / 100,
    bytesPerEvent: Math.round(((after - before) / events) * 10) / 10,
    gc,
    truncated: data.truncated,
    dropped: data.dropped,
    warnings: store.warnings().map((w) => w.code),
  };
}

/** (b) RunResult tổng hợp: 200 test × 4 kỳ vọng (mỗi kỳ vọng 1 biểu đồ). */
function makePerfRun(): RunResult {
  const tests: TestResult[] = [];
  for (let i = 0; i < 200; i++) {
    const id = `PERF-${String(i + 1).padStart(3, '0')}`;
    const events: { t: number; ref: string; value: boolean }[] = [];
    for (let k = 0; k <= 10; k++) {
      events.push({ t: k * 200, ref: 'RUN_FB', value: k % 2 === 0 });
      events.push({ t: k * 200, ref: 'RUN_CMD', value: k % 2 === 1 });
    }
    tests.push({
      id,
      title: `Perf test ${String(i + 1)}`,
      suite: 'perf',
      status: 'PASS',
      requirement: [],
      tags: [],
      seed: 1,
      startSimMs: 1000,
      endSimMs: 3000,
      simDurationMs: 2000,
      wallMs: 10,
      steps: [
        { t: 0, kind: 'expect', summary: 'expect 1', ok: true },
        { t: 2000, kind: 'expect', summary: 'expect 4', ok: true },
      ],
      expectations: [1, 2, 3, 4].map((n) => ({
        id: `${id}#${String(n)}`,
        kind: 'within' as const,
        expr: 'RUN_FB == true',
        status: 'pass' as const,
        armedAtMs: 0,
        resolvedAtMs: 1000,
        deadlineMs: 2000,
        timeToMs: 1000,
        observed: [
          { ref: 'RUN_FB', value: true, atMs: 1000 },
          { ref: 'RUN_CMD', value: false, atMs: 1000 },
        ],
        window: [0, 2000] as [number, number],
      })),
      trace: { events, truncated: false, dropped: 0, limit: 2000000 },
      hash: sha64(id),
    });
  }
  return {
    schema: 'vcs-test-results/1',
    meta: {
      project: 'perf-200',
      vcsVersion: '0.1.0',
      schemaVersion: 'vcs-test-results/1',
      runAtUtc: '2026-01-01T00:00:00.000Z',
      timezone: 'UTC',
      machine: { os: 'linux', node: process.version, cpu: process.arch },
      seed: 1,
      sim: { stepMs: 10, plcScanMs: 10, timeScale: 'max' },
      negativeChecks: 'scoped',
      lang: 'vi',
    },
    summary: {
      total: 200,
      pass: 200,
      fail: 0,
      error: 0,
      skip: 0,
      unbound: 0,
      notRun: 0,
      simMs: 400000,
      wallMs: 2000,
    },
    tests,
    unbound: [],
    warnings: [],
    resultsHash: computeResultsHash(tests),
  };
}

/** (d) Chi phí 1 lần recordStep (ns/lần) — cận trên cho overhead trace (§13: ≤15%). */
function measureRecordStepNs(): { nsPerCallMedian: number; nsPerCallRuns: number[] } {
  const runs: number[] = [];
  for (let rep = 0; rep < 5; rep++) {
    const store = new TraceStore({ tags: ['T1'] });
    let v = false;
    const n = 200_000;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      v = !v;
      const cur = v;
      store.recordStep(i * 10, () => cur, () => undefined);
    }
    const nsPerCall = ((performance.now() - t0) * 1_000_000) / n;
    runs.push(nsPerCall);
  }
  return { nsPerCallMedian: Math.round(median(runs)), nsPerCallRuns: runs.map((x) => Math.round(x)) };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf('--out');
  const outDir = resolve(outIdx >= 0 ? (args[outIdx + 1] as string) : join(ROOT, '.cache', 'g3-perf'));
  const demoIdx = args.indexOf('--demo-results');
  const demoResultsPath = demoIdx >= 0 ? resolve(args[demoIdx + 1] as string) : undefined;
  await mkdir(outDir, { recursive: true });

  // (a) eval/s.
  const evalRes = measureEvalPerSec();
  console.log(`(a) eval/s: ${String(evalRes.evalPerSecMedian)} (median 5 lần × 2 s; các lần: ${evalRes.evalPerSecRuns.join(', ')}; min: ${String(evalRes.evalPerSecMin)})`);

  // (b) report 200 test.
  const run = makePerfRun();
  const validated = validateRunResult(JSON.parse(JSON.stringify(run)) as unknown);
  if (!validated.ok) throw new Error(`RunResult tổng hợp không hợp lệ: ${validated.errors.join('; ')}`);
  const reportTimes: number[] = [];
  let html = '';
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    html = buildReportHtml(run);
    reportTimes.push((performance.now() - t0) / 1000);
  }
  const htmlBytes = Buffer.byteLength(html, 'utf8');
  console.log(
    `(b) report 200 test × 4 biểu đồ: buildReportHtml median ${median(reportTimes).toFixed(2)} s (các lần: ${reportTimes.map((x) => x.toFixed(2)).join(', ')}); HTML ${(htmlBytes / 1024 / 1024).toFixed(2)} MB (${String(htmlBytes)} byte)`,
  );
  const resultsPath = join(outDir, 'results-200.json');
  const htmlPath = join(outDir, 'report-200.html');
  await writeFile(resultsPath, JSON.stringify(run, null, 2), 'utf8');
  await writeFile(htmlPath, html, 'utf8');
  const cliT0 = performance.now();
  await execFileAsync(`"${process.execPath}" "${TSX}" "${CLI}" report build "${resultsPath}" --out "${join(outDir, 'report-200-cli.html')}"`, { shell: true });
  const cliSec = (performance.now() - cliT0) / 1000;
  console.log(`(b) vcs report build CLI end-to-end: ${cliSec.toFixed(2)} s`);

  // (c) TraceStore.
  const trace100k = measureTraceHeap(100_000);
  console.log(`(c) TraceStore 100k sự kiện: heap ${String(trace100k.heapMB)} MB (${String(trace100k.bytesPerEvent)} byte/sự kiện, gc=${String(trace100k.gc)})`);
  const trace2m = measureTraceHeap(2_000_000);
  console.log(
    `(c) TraceStore 2M sự kiện: heap ${String(trace2m.heapMB)} MB (${String(trace2m.bytesPerEvent)} byte/sự kiện, gc=${String(trace2m.gc)}, truncated=${String(trace2m.truncated)}, dropped=${String(trace2m.dropped)})`,
  );
  const trace2mPlus = measureTraceHeap(2_000_100);
  console.log(
    `(c) TraceStore 2M+100 sự kiện: truncated=${String(trace2mPlus.truncated)}, dropped=${String(trace2mPlus.dropped)}, warnings=${trace2mPlus.warnings.join(',')} (cap cứng 2M + TS-W030)`,
  );

  // (c2) trace lớn nhất trong results.json demo (nếu có).
  let demoTrace: { maxEvents: number; maxJsonBytes: number; testId: string } | undefined;
  if (demoResultsPath !== undefined) {
    const demo = JSON.parse(await readFile(demoResultsPath, 'utf8')) as RunResult;
    let maxEvents = 0;
    let maxJsonBytes = 0;
    let testId = '';
    for (const t of demo.tests) {
      const n = t.trace.events.length;
      const b = Buffer.byteLength(JSON.stringify(t.trace), 'utf8');
      if (n > maxEvents) {
        maxEvents = n;
        maxJsonBytes = b;
        testId = t.id;
      }
    }
    demoTrace = { maxEvents, maxJsonBytes, testId };
    console.log(`(c) demo trace lớn nhất: ${testId} — ${String(maxEvents)} sự kiện, ${String(maxJsonBytes)} byte JSON`);
  }

  const recordStep = measureRecordStepNs();
  console.log(`(d) recordStep: ${String(recordStep.nsPerCallMedian)} ns/lần (median 5 lần × 200k; các lần: ${recordStep.nsPerCallRuns.join(', ')})`);

  const out = {
    recordStepNsPerCall: recordStep,
    measuredAtUtc: new Date().toISOString(),
    node: process.version,
    gcAvailable: gcIfAvailable(),
    evalPerSec: evalRes,
    report200: {
      buildHtmlSecMedian: Math.round(median(reportTimes) * 100) / 100,
      buildHtmlSecRuns: reportTimes.map((x) => Math.round(x * 100) / 100),
      htmlBytes,
      htmlMB: Math.round((htmlBytes / 1024 / 1024) * 100) / 100,
      cliBuildSec: Math.round(cliSec * 100) / 100,
    },
    traceStore: {
      trace100k,
      trace2m,
      trace2mPlusTruncated: trace2mPlus.truncated,
      trace2mPlusDropped: trace2mPlus.dropped,
      trace2mPlusWarnings: trace2mPlus.warnings,
    },
    demoTrace,
  };
  await writeFile(join(outDir, 'g3-perf.json'), JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log(`đã ghi ${join(outDir, 'g3-perf.json')}`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
