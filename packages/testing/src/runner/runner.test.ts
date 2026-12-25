// Test TestRunner — @vcs/testing (M3 §3.4 + §11.1, P3.4).
// Chạy trên sim testkit motor-interlock (fake PLC + model motor_dol thật).

import { describe, expect, it } from 'vitest';

import type { TestResult } from '../exec/types.js';
import { makeMotorInterlockSim } from '../exec/testkit.js';
import { loadTestFile, type TestProgram } from '../dsl/load.js';
import { computeProjectHash, computeResultsHash, computeTestHash } from './hash.js';
import { TestRunner, syntheticTestResult } from './runner.js';
import type { SimulationFactory, TestRunnerMetaInput } from './types.js';

function loadProgram(yaml: string, file: string): TestProgram {
  const loaded = loadTestFile(yaml, file);
  if (loaded.program === undefined) {
    throw new Error(
      `YAML không nạp được (${file}): ${loaded.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; ')}`,
    );
  }
  return loaded.program;
}

/** Một file suite từ các mục test (dạng `- id: ...`). */
function suiteYaml(suite: string, items: string[]): string {
  return `suite: ${suite}\ntests:\n${items.join('')}`;
}

function makeFactory(counter?: { calls: number }): SimulationFactory {
  return {
    name: 'testkit-motor',
    createHost: async () => {
      if (counter !== undefined) counter.calls += 1;
      return (await makeMotorInterlockSim()).host;
    },
  };
}

const FIXED_WALL = 1_700_000_000_000;

function makeRunner(
  factory: SimulationFactory,
  metaPatch: Partial<TestRunnerMetaInput> = {},
  requirements?: { id: string; title?: string; source?: string }[],
): TestRunner {
  return new TestRunner({
    factory,
    meta: {
      project: 'motor-interlock',
      vcsVersion: '0.1.0',
      seed: 1,
      sim: { stepMs: 10, plcScanMs: 10, timeScale: 'max' },
      lang: 'vi',
      ...metaPatch,
    },
    wallNow: () => FIXED_WALL,
    requirements,
  });
}

const PASS_ITEM = `  - id: T_start_ok
    title: Khởi động bình thường
    requirement: [FAT-1.1]
    tags: [smoke]
    setup:
      - set: { STOP_OK: true, PERM: true }
    steps:
      - pulse: { tag: START_PB, ms: 100 }
      - wait: { until: "RUN_FB == true", timeout: 2s }
      - expect:
          - assert: "RUN_CMD == true"
`;

const FAIL_ITEM = `  - id: T_no_start
    title: Không khởi động thì RUN_CMD phải về 0
    requirement: [FAT-1.2]
    steps:
      - expect:
          - assert: "RUN_CMD == true"
`;

const SKIP_ITEM = `  - id: T_skipped
    title: Test bỏ qua
    skip: "chưa có dữ liệu thật"
    steps: []
`;

describe('TestRunner — chạy suite', () => {
  it('chạy PASS + FAIL: tóm tắt đúng, hash ổn định giữa 2 lần chạy', async () => {
    const p1 = loadProgram(suiteYaml('s1', [PASS_ITEM]), 'a.test.yaml');
    const p2 = loadProgram(suiteYaml('s2', [FAIL_ITEM]), 'b.test.yaml');
    const r1 = await makeRunner(makeFactory()).runSuiteAsync([p1, p2]);
    const r2 = await makeRunner(makeFactory()).runSuiteAsync([p1, p2]);
    expect(r1.summary).toMatchObject({ total: 2, pass: 1, fail: 1, error: 0, skip: 0 });
    // Kết quả ra sắp theo (suite, id).
    expect(r1.tests.map((t) => `${t.id}:${t.status}`)).toEqual([
      'T_start_ok:PASS',
      'T_no_start:FAIL',
    ]);
    expect(r1.resultsHash).toBe(r2.resultsHash);
    expect(r1.resultsHash).toBe(computeResultsHash(r1.tests));
    expect(r1.schema).toBe('vcs-test-results/1');
    expect(r1.meta.runAtUtc).toBe(new Date(FIXED_WALL).toISOString());
    expect(r1.meta.negativeChecks).toBe('scoped');
    expect(r1.unbound).toEqual([]);
    expect(r1.warnings).toEqual([]);
    for (const t of r1.tests) {
      expect(t.wallMs).toBe(0);
      expect(t.hash).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('chỉ tạo host 1 lần cho cả lần chạy (2 file)', async () => {
    const counter = { calls: 0 };
    const p1 = loadProgram(suiteYaml('s1', [PASS_ITEM]), 'a.test.yaml');
    const p2 = loadProgram(suiteYaml('s2', [FAIL_ITEM]), 'b.test.yaml');
    await makeRunner(makeFactory(counter)).runSuiteAsync([p1, p2]);
    expect(counter.calls).toBe(1);
  });

  it('SKIP: executor trả SKIP, không chạy sim', async () => {
    const p = loadProgram(suiteYaml('s', [SKIP_ITEM]), 's.test.yaml');
    const r = await makeRunner(makeFactory()).runSuiteAsync([p]);
    expect(r.summary).toMatchObject({ total: 1, skip: 1 });
    expect(r.tests[0]?.status).toBe('SKIP');
    expect(r.tests[0]?.simDurationMs).toBe(0);
  });

  it('lọc theo tag / grep / requirement', async () => {
    const p = loadProgram(suiteYaml('s', [PASS_ITEM, FAIL_ITEM]), 's.test.yaml');
    const byTag = await makeRunner(makeFactory()).runSuiteAsync([p], { tag: 'smoke' });
    expect(byTag.tests.map((t) => t.id)).toEqual(['T_start_ok']);
    const byGrep = await makeRunner(makeFactory()).runSuiteAsync([p], { grep: 'no_start' });
    expect(byGrep.tests.map((t) => t.id)).toEqual(['T_no_start']);
    const byReq = await makeRunner(makeFactory()).runSuiteAsync([p], { requirement: 'FAT-1.2' });
    expect(byReq.tests.map((t) => t.id)).toEqual(['T_no_start']);
  });

  it('only: true → chỉ chạy test có only', async () => {
    const onlyItem = `  - id: T_only_one
    only: true
    steps:
      - expect:
          - assert: "STOP_OK == true"
`;
    const p = loadProgram(suiteYaml('s', [PASS_ITEM, FAIL_ITEM, onlyItem]), 's.test.yaml');
    const r = await makeRunner(makeFactory()).runSuiteAsync([p]);
    expect(r.tests.map((t) => t.id)).toEqual(['T_only_one']);
  });

  it('fail-fast: dừng sau FAIL đầu, test sau → NOT_RUN', async () => {
    const p = loadProgram(suiteYaml('s', [FAIL_ITEM, PASS_ITEM]), 's.test.yaml');
    const r = await makeRunner(makeFactory()).runSuiteAsync([p], { failFast: true });
    expect(r.tests.map((t) => `${t.id}:${t.status}`)).toEqual([
      'T_no_start:FAIL',
      'T_start_ok:NOT_RUN',
    ]);
    expect(r.summary).toMatchObject({ total: 2, fail: 1, notRun: 1 });
  });

  it('trùng id xuyên file → test sau ERROR TS-E003, test đầu vẫn chạy', async () => {
    const p1 = loadProgram(suiteYaml('s1', [PASS_ITEM]), 'a.test.yaml');
    const p2 = loadProgram(suiteYaml('s2', [PASS_ITEM]), 'b.test.yaml');
    const r = await makeRunner(makeFactory()).runSuiteAsync([p1, p2]);
    expect(r.tests.map((t) => `${t.id}:${t.status}`)).toEqual([
      'T_start_ok:PASS',
      'T_start_ok:ERROR',
    ]);
    expect(r.tests[1]?.error?.code).toBe('TS-E003');
    expect(r.tests[1]?.error?.message).toContain('s1');
    expect(r.summary).toMatchObject({ total: 2, pass: 1, error: 1 });
  });

  it('generated + role chưa gán (TS-E002) → UNBOUND có lý do; tay thì ERROR', async () => {
    const genItem = `  - id: T_gen_unbound
    generated: { source: ce, matrix: ce, row: 1, hash: abc }
    steps:
      - expect:
          - assert: "$M01.badRole == true"
`;
    const manualItem = `  - id: T_manual_badrole
    steps:
      - expect:
          - assert: "$M01.badRole == true"
`;
    const p = loadProgram(suiteYaml('s', [genItem, manualItem]), 's.test.yaml');
    const r = await makeRunner(makeFactory()).runSuiteAsync([p]);
    const gen = r.tests.find((t) => t.id === 'T_gen_unbound');
    const manual = r.tests.find((t) => t.id === 'T_manual_badrole');
    expect(gen?.status).toBe('UNBOUND');
    expect(gen?.error?.code).toBe('TS-E002');
    expect(r.unbound).toHaveLength(1);
    expect(r.unbound[0]?.id).toBe('T_gen_unbound');
    expect(r.unbound[0]?.reason).toContain('badRole');
    expect(manual?.status).toBe('ERROR');
    expect(manual?.error?.code).toBe('TS-E002');
    expect(r.summary).toMatchObject({ unbound: 1, error: 1 });
    // Hash của UNBOUND tính lại theo status mới (không còn là hash ERROR).
    expect(gen?.hash).toBe(
      computeTestHash(gen?.id ?? '', 'UNBOUND', gen?.expectations ?? [], gen?.steps ?? []),
    );
  });

  it('lọc onlyGenerated / onlyManual', async () => {
    const genItem = `  - id: T_gen
    generated: { source: ce, matrix: ce, row: 1, hash: abc }
    steps:
      - expect:
          - assert: "STOP_OK == false"
`;
    const p = loadProgram(suiteYaml('s', [PASS_ITEM, genItem]), 's.test.yaml');
    const gen = await makeRunner(makeFactory()).runSuiteAsync([p], { onlyGenerated: true });
    expect(gen.tests.map((t) => t.id)).toEqual(['T_gen']);
    const manual = await makeRunner(makeFactory()).runSuiteAsync([p], { onlyManual: true });
    expect(manual.tests.map((t) => t.id)).toEqual(['T_start_ok']);
  });

  it('seed ghi đè qua selection (meta), seed sim do factory quyết', async () => {
    const p = loadProgram(suiteYaml('s', [PASS_ITEM]), 's.test.yaml');
    const r = await makeRunner(makeFactory()).runSuiteAsync([p], { seed: 42 });
    expect(r.meta.seed).toBe(42);
    expect(r.tests[0]?.seed).toBe(1); // testkit sim cố định seed 1 (factory test)
  });

  it('onProgress (B67): gọi sau mỗi test đã chạy, đúng thứ tự, hash không đổi', async () => {
    const p1 = loadProgram(suiteYaml('s1', [PASS_ITEM]), 'a.test.yaml');
    const p2 = loadProgram(suiteYaml('s2', [FAIL_ITEM]), 'b.test.yaml');
    const seen: Array<{ done: number; total: number; lastId: string; lastStatus: string }> = [];
    const withHook = new TestRunner({
      factory: makeFactory(),
      meta: {
        project: 'motor-interlock',
        vcsVersion: '0.1.0',
        seed: 1,
        sim: { stepMs: 10, plcScanMs: 10, timeScale: 'max' },
        lang: 'vi',
      },
      wallNow: () => FIXED_WALL,
      onProgress: (p) => {
        seen.push({ done: p.done, total: p.total, lastId: p.lastId, lastStatus: p.lastStatus });
      },
    });
    const rHook = await withHook.runSuiteAsync([p1, p2]);
    expect(seen).toEqual([
      { done: 1, total: 2, lastId: 'T_start_ok', lastStatus: 'PASS' },
      { done: 2, total: 2, lastId: 'T_no_start', lastStatus: 'FAIL' },
    ]);
    // TC-P38-3: hook chỉ quan sát — kết quả + hash y hệt lần chạy không hook.
    const rPlain = await makeRunner(makeFactory()).runSuiteAsync([p1, p2]);
    expect(rHook.resultsHash).toBe(rPlain.resultsHash);
    expect(rHook.tests.map((t) => `${t.id}:${t.status}`)).toEqual(
      rPlain.tests.map((t) => `${t.id}:${t.status}`),
    );
  });

  it('onProgress (B67): fail-fast — NOT_RUN sau điểm dừng vẫn báo đủ total', async () => {
    const p = loadProgram(suiteYaml('s', [FAIL_ITEM, PASS_ITEM]), 's.test.yaml');
    const seen: Array<{ done: number; total: number; lastId: string; lastStatus: string }> = [];
    const runner = new TestRunner({
      factory: makeFactory(),
      meta: {
        project: 'motor-interlock',
        vcsVersion: '0.1.0',
        seed: 1,
        sim: { stepMs: 10, plcScanMs: 10, timeScale: 'max' },
        lang: 'vi',
      },
      wallNow: () => FIXED_WALL,
      onProgress: (p) => {
        seen.push({ done: p.done, total: p.total, lastId: p.lastId, lastStatus: p.lastStatus });
      },
    });
    await runner.runSuiteAsync([p], { failFast: true });
    expect(seen).toEqual([
      { done: 1, total: 2, lastId: 'T_no_start', lastStatus: 'FAIL' },
      { done: 2, total: 2, lastId: 'T_start_ok', lastStatus: 'NOT_RUN' },
    ]);
  });

  it('preMade (file không nạp được) đi vào tóm tắt + hash', async () => {
    const pre: TestResult = syntheticTestResult({
      id: 'load:tests/bad.test.yaml',
      suite: 'load',
      status: 'ERROR',
      seed: 1,
      error: { code: 'TS-E006', message: 'YAML lỗi cú pháp' },
    });
    const r = await makeRunner(makeFactory()).runSuiteAsync([], {}, [pre]);
    expect(r.summary).toMatchObject({ total: 1, error: 1 });
    expect(r.tests[0]?.id).toBe('load:tests/bad.test.yaml');
    expect(r.resultsHash).toBe(computeResultsHash(r.tests));
  });
});

describe('TestRunner — requirement', () => {
  const REQS = [
    { id: 'FAT-1.1', title: 'Khởi động', source: 'FAT-01' },
    { id: 'FAT-1.9', title: 'Chưa có test', source: 'FAT-09' },
  ];

  it('truy vết covered / NOT COVERED + cảnh báo TS-W020 cho requirement lạ', async () => {
    const unknownReqItem = `  - id: T_unknown_req
    requirement: [FAT-9.9]
    steps:
      - expect:
          - assert: "STOP_OK == false"
`;
    const p = loadProgram(
      suiteYaml('s', [PASS_ITEM, FAIL_ITEM, unknownReqItem]),
      's.test.yaml',
    );
    const r = await makeRunner(makeFactory(), {}, REQS).runSuiteAsync([p]);
    expect(r.requirements).toEqual([
      {
        id: 'FAT-1.1',
        title: 'Khởi động',
        source: 'FAT-01',
        tests: [{ id: 'T_start_ok', status: 'PASS' }],
        covered: true,
      },
      { id: 'FAT-1.2', tests: [{ id: 'T_no_start', status: 'FAIL' }], covered: false },
      { id: 'FAT-1.9', title: 'Chưa có test', source: 'FAT-09', tests: [], covered: false },
      { id: 'FAT-9.9', tests: [{ id: 'T_unknown_req', status: 'PASS' }], covered: false },
    ]);
    expect(r.warnings).toHaveLength(2);
    expect(r.warnings.map((w) => w.code)).toEqual(['TS-W020', 'TS-W020']);
    expect(r.warnings[0]?.message).toContain('FAT-1.2');
    expect(r.warnings[1]?.message).toContain('FAT-9.9');
  });
});

describe('hash helpers', () => {
  it('computeProjectHash: ổn định theo thứ tự file + chuẩn hóa CRLF/BOM', () => {
    const a = [
      { path: 'b.yaml', content: 'x: 1\r\n' },
      { path: 'a.yaml', content: '\uFEFFy: 2\n' },
    ];
    const b = [
      { path: 'a.yaml', content: 'y: 2\n' },
      { path: 'b.yaml', content: 'x: 1\n' },
    ];
    expect(computeProjectHash(a)).toBe(computeProjectHash(b));
    expect(computeProjectHash(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(computeProjectHash([{ path: 'a.yaml', content: 'y: 3\n' }])).not.toBe(
      computeProjectHash(a),
    );
  });

  it('computeTestHash khớp hash của executor cho kết quả rỗng (SKIP)', async () => {
    const p = loadProgram(suiteYaml('s', [SKIP_ITEM]), 's.test.yaml');
    const r = await makeRunner(makeFactory()).runSuiteAsync([p]);
    const skip = r.tests[0];
    expect(skip).toBeDefined();
    expect(skip?.hash).toBe(
      computeTestHash(skip?.id ?? '', 'SKIP', skip?.expectations ?? [], skip?.steps ?? []),
    );
  });
});

describe('TestRunner — dispose factory (OQ-413 điểm 14)', () => {
  it('gọi dispose sau khi chạy xong để dừng adapter ngoài', async () => {
    let disposed = 0;
    const base = makeFactory();
    const factory: SimulationFactory = {
      ...base,
      dispose: () => {
        disposed += 1;
        return Promise.resolve();
      },
    };
    const p = loadProgram(suiteYaml('s', [PASS_ITEM]), 's.test.yaml');
    const r = await makeRunner(factory).runSuiteAsync([p]);
    expect(r.summary.pass).toBe(1);
    expect(disposed).toBe(1);
  });

  it('vẫn gọi dispose khi createHost ném lỗi', async () => {
    let disposed = 0;
    const factory: SimulationFactory = {
      name: 'boom',
      createHost: () => Promise.reject(new Error('không tạo được host')),
      dispose: () => {
        disposed += 1;
        return Promise.resolve();
      },
    };
    const p = loadProgram(suiteYaml('s', [PASS_ITEM]), 's.test.yaml');
    await expect(makeRunner(factory).runSuiteAsync([p])).rejects.toThrow('không tạo được host');
    expect(disposed).toBe(1);
  });
});

describe('AbortSignal (P6.0.2 JobService)', () => {
  function runnerWith(opts: {
    signal?: AbortSignal;
    onProgress?: (p: { done: number }) => void;
  }): TestRunner {
    return new TestRunner({
      factory: makeFactory(),
      meta: {
        project: 'motor-interlock',
        vcsVersion: '0.1.0',
        seed: 1,
        sim: { stepMs: 10, plcScanMs: 10, timeScale: 'max' },
        lang: 'vi',
      },
      wallNow: () => FIXED_WALL,
      ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
      ...(opts.onProgress !== undefined ? { onProgress: opts.onProgress } : {}),
    });
  }

  it('abort trước khi chạy: mọi test NOT_RUN, không tạo host chạy test nào', async () => {
    const ctl = new AbortController();
    ctl.abort();
    const p = loadProgram(suiteYaml('s1', [PASS_ITEM, PASS_ITEM.replace('T_start_ok', 'T_b')]), 's1.yaml');
    const r = await runnerWith({ signal: ctl.signal }).runSuiteAsync([p]);
    expect(r.tests.map((x) => x.status)).toEqual(['NOT_RUN', 'NOT_RUN']);
    expect(r.summary.notRun).toBe(2);
  });

  it('abort giữa suite qua onProgress: test đã xong giữ kết quả, còn lại NOT_RUN', async () => {
    const ctl = new AbortController();
    const items = [PASS_ITEM, PASS_ITEM.replace('T_start_ok', 'T_b'), PASS_ITEM.replace('T_start_ok', 'T_c')];
    const p = loadProgram(suiteYaml('s1', items), 's1.yaml');
    const r = await runnerWith({
      signal: ctl.signal,
      onProgress: (prog) => {
        if (prog.done === 1) ctl.abort();
      },
    }).runSuiteAsync([p]);
    const byId = new Map(r.tests.map((x) => [x.id, x.status]));
    expect(byId.get('T_start_ok')).toBe('PASS');
    expect(byId.get('T_b')).toBe('NOT_RUN');
    expect(byId.get('T_c')).toBe('NOT_RUN');
  });

  it('signal không abort → hash y hệt không truyền signal', async () => {
    const p = loadProgram(suiteYaml('s1', [PASS_ITEM]), 's1.yaml');
    const plain = await runnerWith({}).runSuiteAsync([p]);
    const withSignal = await runnerWith({ signal: new AbortController().signal }).runSuiteAsync([p]);
    expect(withSignal.resultsHash).toBe(plain.resultsHash);
    expect(withSignal.tests[0]?.status).toBe('PASS');
  });

  it('hủy suite nhiều test ngắn hoàn tất <= 2s (đo thật)', async () => {
    const ctl = new AbortController();
    const items = Array.from({ length: 20 }, (_, i) =>
      PASS_ITEM.replace('T_start_ok', `T_${String(i)}`),
    );
    const p = loadProgram(suiteYaml('s1', items), 's1.yaml');
    const start = Date.now();
    const r = await runnerWith({
      signal: ctl.signal,
      onProgress: (prog) => {
        if (prog.done === 2) ctl.abort();
      },
    }).runSuiteAsync([p]);
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThanOrEqual(2000);
    expect(r.summary.notRun).toBe(18);
  });
});
