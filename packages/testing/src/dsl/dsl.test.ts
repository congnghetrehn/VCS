// Test DSL + loader — @vcs/testing (M3 §3, P3.2).
// Mọi kỳ vọng số đều tính tay từ spec, không sao chép từ implementation.

import { describe, expect, it } from 'vitest';
import type { Diagnostic } from '@vcs/schemas';
import { loadTestFile } from './load.js';
import { testFileJsonSchema } from './schema.js';

const STD_EMPTY = '{}\n';

function load(
  text: string,
  opts?: { ci?: boolean; stepMs?: number; file?: string },
) {
  return loadTestFile(text, opts?.file ?? 'crusher-line.test.yaml', {
    stdMacrosText: STD_EMPTY,
    ci: opts?.ci,
    stepMs: opts?.stepMs,
  });
}

function codes(r: { diagnostics: Diagnostic[] }): string[] {
  return r.diagnostics.map((d) => d.code);
}

const MINIMAL_SUITE = `suite: crusher-line
tests:
  - id: T1
    steps:
      - log: "hello"
`;

describe('dạng file', () => {
  it('dạng suite tối thiểu nạp được + defaults', () => {
    const r = load(MINIMAL_SUITE);
    expect(r.diagnostics).toEqual([]);
    expect(r.program?.suite).toBe('crusher-line');
    const t = r.program?.tests[0];
    expect(t?.id).toBe('T1');
    expect(t?.isolation).toBe('baseline');
    expect(t?.requirement).toEqual([]);
    expect(t?.tags).toEqual([]);
    expect(t?.setup).toEqual([]);
    expect(t?.teardown).toEqual([]);
    expect(t?.only).toBe(false);
    expect(r.program?.config.defaults.responseWindowMs).toBe(2000);
    expect(r.program?.config.defaults.toleranceMs).toBe(500);
    expect(r.program?.config.defaults.maxSimTimeMs).toBe(600000);
    expect(r.program?.config.defaults.maxWallTimeMs).toBe(60000);
    expect(r.program?.config.baseline.warmupMs).toBe(1000);
    expect(r.program?.config.trace.sampleObservablesMs).toBe(100);
    expect(r.program?.config.trace.tags).toEqual([]);
  });

  it('dạng một test ở gốc: suite lấy theo tên file', () => {
    const r = load(`id: T1
steps:
  - log: "x"
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.program?.suite).toBe('crusher-line');
    expect(r.program?.tests).toHaveLength(1);
    expect(r.program?.tests[0]?.id).toBe('T1');
  });

  it('dạng một test ở gốc với .yaml (không .test.yaml)', () => {
    const r = load(
      `id: T1
steps: []
`,
      { file: 'motor-check.yaml' },
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.program?.suite).toBe('motor-check');
  });

  it('vừa có tests vừa có id ở gốc → TS-E006', () => {
    const r = load(`suite: s
id: T1
tests:
  - id: T1
    steps: []
`);
    expect(codes(r)).toContain('TS-E006');
    expect(r.program).toBeUndefined();
  });

  it('không có tests lẫn id → TS-E006', () => {
    const r = load(`suite: s
description: "trống"
`);
    expect(codes(r)).toContain('TS-E006');
    expect(r.program).toBeUndefined();
  });

  it("dạng một test ở gốc kèm khóa suite → TS-E006", () => {
    const r = load(`suite: s
id: T1
steps: []
`);
    expect(codes(r)).toContain('TS-E006');
  });

  it('file rỗng → TS-E006', () => {
    const r = load('');
    expect(codes(r)).toContain('TS-E006');
    expect(r.program).toBeUndefined();
  });

  it('YAML sai cú pháp → TS-E006 có dòng/cột', () => {
    const r = load(`suite: s
tests: [unclosed
`);
    expect(codes(r)).toContain('TS-E006');
    const d = r.diagnostics[0];
    expect(d?.line).toBeGreaterThanOrEqual(1);
    expect(d?.col).toBeGreaterThanOrEqual(1);
  });

  it('khóa lạ trong test → TS-E006 (strict)', () => {
    const r = load(`suite: s
tests:
  - id: T1
    stepz: []
`);
    expect(codes(r)).toContain('TS-E006');
  });

  it('khóa lạ ở gốc → TS-E006 (strict)', () => {
    const r = load(`suite: s
bogus: 1
tests:
  - id: T1
    steps: []
`);
    expect(codes(r)).toContain('TS-E006');
  });
});

describe('id / skip / only', () => {
  it('trùng id trong file → TS-E003 + related trỏ lần dùng đầu', () => {
    const r = load(`suite: s
tests:
  - id: T1
    steps: []
  - id: T2
    steps: []
  - id: T1
    steps: []
`);
    expect(codes(r)).toContain('TS-E003');
    const d = r.diagnostics.find((x) => x.code === 'TS-E003');
    expect(d?.related).toHaveLength(1);
    expect(d?.related?.[0]?.line).toBe(3); // id T1 đầu ở dòng 3
    expect(d?.line).toBe(7); // id T1 trùng ở dòng 7
    expect(r.program).toBeUndefined();
  });

  it('id sai ký tự → TS-E006', () => {
    const r = load(`suite: s
tests:
  - id: "bad id!"
    steps: []
`);
    expect(codes(r)).toContain('TS-E006');
  });

  it('skip cần lý do: chuỗi rỗng → TS-E006; có lý do → nạp được', () => {
    const bad = load(`suite: s
tests:
  - id: T1
    skip: ""
    steps: []
`);
    expect(codes(bad)).toContain('TS-E006');
    const ok = load(`suite: s
tests:
  - id: T1
    skip: "chờ PLC thật"
    steps: []
`);
    expect(ok.diagnostics).toEqual([]);
    expect(ok.program?.tests[0]?.skip).toBe('chờ PLC thật');
  });

  it('only: true nạp được khi không CI, lỗi TS-E004 khi CI', () => {
    const text = `suite: s
tests:
  - id: T1
    only: true
    steps: []
`;
    const local = load(text);
    expect(local.diagnostics).toEqual([]);
    expect(local.program?.tests[0]?.only).toBe(true);
    const ci = load(text, { ci: true });
    expect(codes(ci)).toContain('TS-E004');
    expect(ci.program).toBeUndefined();
  });
});

describe('thời lượng', () => {
  it("'3s' → 3000 ms; số 500 → 500 ms; '1m30s' → 90000 ms", () => {
    const r = load(`suite: s
tests:
  - id: T1
    steps:
      - wait: 3s
      - wait: 500
      - wait: 1m30s
`);
    expect(r.diagnostics).toEqual([]);
    const steps = r.program?.tests[0]?.steps;
    expect(steps?.[0]).toEqual({ wait: 3000 });
    expect(steps?.[1]).toEqual({ wait: 500 });
    expect(steps?.[2]).toEqual({ wait: 90000 });
  });

  it("thời lượng sai '3x' → TS-E006; âm '-5s' → TS-E006", () => {
    const bad = load(`suite: s
tests:
  - id: T1
    steps:
      - wait: 3x
`);
    expect(codes(bad)).toContain('TS-E006');
    const neg = load(`suite: s
tests:
  - id: T1
    steps:
      - wait: -5s
`);
    expect(codes(neg)).toContain('TS-E006');
  });

  it('TS-W010: 2505 ms không chia hết stepMs 10 → cảnh báo nhưng vẫn nạp được', () => {
    const r = load(`suite: s
tests:
  - id: T1
    steps:
      - wait: 2505
`);
    expect(codes(r)).toContain('TS-W010');
    expect(r.program).toBeDefined();
    expect(r.program?.tests[0]?.steps[0]).toEqual({ wait: 2505 });
  });

  it('TS-W010: 2500 ms chia hết → không cảnh báo; stepMs 5 thì 25 ms cũng hết cảnh báo', () => {
    const ok = load(`suite: s
tests:
  - id: T1
    steps:
      - wait: 2500
`);
    expect(codes(ok)).not.toContain('TS-W010');
    const custom = load(
      `suite: s
tests:
  - id: T1
    steps:
      - wait: 25
`,
      { stepMs: 5 },
    );
    expect(codes(custom)).not.toContain('TS-W010');
  });

  it('TS-W010 áp cho timeout của wait-until', () => {
    const r = load(`suite: s
tests:
  - id: T1
    steps:
      - wait: { until: "$M1.runFb == true", timeout: 1005 }
`);
    expect(codes(r)).toContain('TS-W010');
    expect(r.program).toBeDefined();
  });
});

describe('bước và kỳ vọng', () => {
  it('within + assert + notBefore: đổi về ms', () => {
    const r = load(`suite: s
tests:
  - id: T1
    steps:
      - log: "go"
    expect:
      - within: 5500
        assert: "$AF01.runCmd == false"
        notBefore: 4500
`);
    expect(r.diagnostics).toEqual([]);
    const e = r.program?.tests[0]?.expect[0];
    expect(e).toMatchObject({ within: 5500, assert: '$AF01.runCmd == false', notBefore: 4500 });
  });

  it('id kỳ vọng tự sinh <testId>#<n>', () => {
    const r = load(`suite: s
tests:
  - id: T1
    steps: []
    expect:
      - assert: "$M1.runFb == true"
      - never: "$M1.fault == true"
`);
    expect(r.diagnostics).toEqual([]);
    const es = r.program?.tests[0]?.expect;
    expect(es?.[0]?.id).toBe('T1#1');
    expect(es?.[1]?.id).toBe('T1#2');
  });

  it('stableFor / never / ordered nạp được', () => {
    const r = load(`suite: s
tests:
  - id: T1
    steps: []
    expect:
      - stableFor: { assert: "$M1.runFb == true", duration: 2s, within: 5s }
      - never: "$M1.fault == true"
        for: 10s
      - ordered: { events: ["$A.x == true", "$B.x == true"], within: 20s, strict: true }
`);
    expect(r.diagnostics).toEqual([]);
    const es = r.program?.tests[0]?.expect;
    expect(es).toHaveLength(3);
    expect(es?.[0]).toMatchObject({ stableFor: { assert: '$M1.runFb == true', duration: 2000, within: 5000 } });
    expect(es?.[1]).toMatchObject({ never: '$M1.fault == true', for: 10000 });
    expect(es?.[2]).toMatchObject({ ordered: { events: ['$A.x == true', '$B.x == true'], within: 20000, strict: true } });
  });

  it('inject: fault+preset cùng lúc → TS-E006; signal thiếu type → TS-E006', () => {
    const both = load(`suite: s
tests:
  - id: T1
    steps:
      - inject: { equipment: M1, fault: overload, preset: noRunFeedback }
`);
    expect(codes(both)).toContain('TS-E006');
    const noType = load(`suite: s
tests:
  - id: T1
    steps:
      - inject: { equipment: M1, signal: level }
`);
    expect(codes(noType)).toContain('TS-E006');
    const ok = load(`suite: s
tests:
  - id: T1
    steps:
      - inject: { equipment: M1, fault: overload }
      - inject: { equipment: PS01, signal: level, type: high }
`);
    expect(ok.diagnostics).toEqual([]);
  });

  it('source: thiếu cả value/spec → TS-E006; cả hai → TS-E006', () => {
    const neither = load(`suite: s
tests:
  - id: T1
    steps:
      - source: { equipment: PS01 }
`);
    expect(codes(neither)).toContain('TS-E006');
    const both = load(`suite: s
tests:
  - id: T1
    steps:
      - source: { equipment: PS01, value: true, spec: { x: 1 } }
`);
    expect(codes(both)).toContain('TS-E006');
    const ok = load(`suite: s
tests:
  - id: T1
    steps:
      - source: { equipment: PS01, value: true }
      - source: { equipment: BIN01, spec: { level: 80 } }
`);
    expect(ok.diagnostics).toEqual([]);
  });

  it('checkpoint/restore dạng chuỗi và object; controller action sai → TS-E006', () => {
    const ok = load(`suite: s
tests:
  - id: T1
    steps:
      - checkpoint: before
      - checkpoint: { name: after }
      - restore: before
      - controller: { action: reset }
`);
    expect(ok.diagnostics).toEqual([]);
    expect(ok.program?.tests[0]?.steps[0]).toEqual({ checkpoint: 'before' });
    expect(ok.program?.tests[0]?.steps[1]).toEqual({ checkpoint: { name: 'after' } });
    const bad = load(`suite: s
tests:
  - id: T1
    steps:
      - controller: { action: pause }
`);
    expect(codes(bad)).toContain('TS-E006');
  });

  it('pulse ms đổi về ms; set/source dạng "= expr" hợp lệ', () => {
    const r = load(`suite: s
tests:
  - id: T1
    steps:
      - pulse: { tag: START_M1, ms: 200 }
      - set: { ESTOP_OK: "= $M1.runFb == true" }
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.program?.tests[0]?.steps[0]).toEqual({
      pulse: { tag: 'START_M1', ms: 200 },
    });
  });
});

describe('kiểm cú pháp biểu thức lúc load', () => {
  it("assert sai cú pháp → TS-E006 (chỉ cú pháp, chưa resolve tag)", () => {
    const r = load(`suite: s
tests:
  - id: T1
    steps: []
    expect:
      - assert: "$M1.runFb =="
`);
    expect(codes(r)).toContain('TS-E006');
    expect(r.program).toBeUndefined();
  });

  it('wait.until sai cú pháp → TS-E006', () => {
    const r = load(`suite: s
tests:
  - id: T1
    steps:
      - wait: { until: "not (", timeout: 5s }
`);
    expect(codes(r)).toContain('TS-E006');
  });

  it("set dạng '= ...' sai cú pháp → TS-E006; tag chưa biết vẫn qua (resolve ở P3.3)", () => {
    const bad = load(`suite: s
tests:
  - id: T1
    steps:
      - set: { X: "= 1 +" }
`);
    expect(codes(bad)).toContain('TS-E006');
    const ok = load(`suite: s
tests:
  - id: T1
    steps:
      - set: { UNKNOWN_TAG: "= $NOPE.role == true" }
`);
    expect(ok.diagnostics).toEqual([]);
  });

  it('ordered event sai cú pháp → TS-E006', () => {
    const r = load(`suite: s
tests:
  - id: T1
    steps: []
    expect:
      - ordered: { events: ["$A.x == true", "((("], within: 20s }
`);
    expect(codes(r)).toContain('TS-E006');
  });
});

describe('config và generated', () => {
  it('config ghi đè defaults; isolation none', () => {
    const r = load(`suite: s
config:
  baseline: { warmupMs: 0 }
  defaults: { toleranceMs: 250 }
  trace: { tags: ["*_RUN_CMD"], sampleObservablesMs: 50 }
tests:
  - id: T1
    isolation: none
    steps: []
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.program?.config.baseline.warmupMs).toBe(0);
    expect(r.program?.config.defaults.toleranceMs).toBe(250);
    expect(r.program?.config.defaults.responseWindowMs).toBe(2000);
    expect(r.program?.config.trace.tags).toEqual(['*_RUN_CMD']);
    expect(r.program?.config.trace.sampleObservablesMs).toBe(50);
    expect(r.program?.tests[0]?.isolation).toBe('none');
  });

  it('generated (C&E) nạp được', () => {
    const r = load(`suite: s
tests:
  - id: T1
    generated: { source: ce, matrix: "io/CE_matrix.xlsx", row: 12, hash: "abc" }
    steps: []
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.program?.tests[0]?.generated).toEqual({
      source: 'ce',
      matrix: 'io/CE_matrix.xlsx',
      row: 12,
      hash: 'abc',
    });
  });

  it('macro def: defaults cho param không khai báo → TS-E006', () => {
    const r = load(`suite: s
macros:
  m:
    params: [a]
    defaults: { b: 1 }
    steps: []
tests:
  - id: T1
    steps: []
`);
    expect(codes(r)).toContain('TS-E006');
  });
});

describe('JSON Schema cho editor', () => {
  it('testFileJsonSchema hợp lệ: object, required suite+tests, id là string có pattern', () => {
    const s = testFileJsonSchema as unknown as Record<string, unknown>;
    expect(s['type']).toBe('object');
    expect(s['$schema']).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(s['required']).toEqual(expect.arrayContaining(['suite', 'tests']));
    const props = s['properties'] as Record<string, Record<string, unknown>>;
    expect(props['suite']?.['type']).toBe('string');
    const tests = props['tests'] as Record<string, unknown>;
    expect(tests['type']).toBe('array');
    const testItem = tests['items'] as Record<string, Record<string, unknown>>;
    const testProps = testItem['properties'] as Record<string, Record<string, unknown>>;
    expect(testProps['id']?.['type']).toBe('string');
    expect(testProps['id']?.['pattern']).toBe('^[A-Za-z0-9_.-]+$');
  });
});
