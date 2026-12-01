// Test macro — @vcs/testing (M3 §3.3, P3.2).
// Expand thuần (macros.ts) + qua loader (loadTestFile) với std thật.

import { describe, expect, it } from 'vitest';
import type { Diagnostic } from '@vcs/schemas';
import { loadTestFile, readStdMacros } from './load.js';
import { expandSteps, type MacroExpandContext } from './macros.js';
import type { MacroDef } from './schema.js';

function def(params: string[], steps: unknown[], defaults?: Record<string, unknown>): MacroDef {
  return { params, defaults: defaults ?? {}, steps };
}

const CTX: MacroExpandContext = {
  file: 't.test.yaml',
  locate: () => undefined,
};

function expand(
  steps: unknown[],
  fileMacros: Map<string, MacroDef>,
  stdMacros = new Map<string, MacroDef>(),
) {
  return expandSteps(steps, fileMacros, stdMacros, CTX, ['tests', 0, 'steps']);
}

function codes(diagnostics: Diagnostic[]): string[] {
  return diagnostics.map((d) => d.code);
}

const STD_TEXT = `pressStart:
  params: [eq]
  steps:
    - pulse: { tag: "START_\${eq}", ms: 200 }
`;

describe('expand macro cơ bản', () => {
  it('macro người dùng expand + thay tham số', () => {
    const macros = new Map([
      ['blink', def(['eq', 'n'], [{ set: { 'LED_${eq}': true } }, { log: 'nháy ${n} lần' }])],
    ]);
    const r = expand(
      [{ run: { macro: 'blink', args: { eq: 'M1', n: 3 } } }],
      macros,
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.steps).toEqual([{ set: { LED_M1: true } }, { log: 'nháy 3 lần' }]);
  });

  it('dùng defaults khi arg vắng; arg truyền ghi đè defaults', () => {
    const macros = new Map([
      ['waitFor', def(['eq', 'timeout'], [{ wait: { until: '$${eq}.runFb == true', timeout: '${timeout}' } }], { timeout: '10s' })],
    ]);
    const withDefault = expand(
      [{ run: { macro: 'waitFor', args: { eq: 'M1' } } }],
      macros,
    );
    expect(withDefault.diagnostics).toEqual([]);
    expect(withDefault.steps).toEqual([
      { wait: { until: '$M1.runFb == true', timeout: '10s' } },
    ]);
    const overridden = expand(
      [{ run: { macro: 'waitFor', args: { eq: 'M1', timeout: '5s' } } }],
      macros,
    );
    expect(overridden.steps).toEqual([
      { wait: { until: '$M1.runFb == true', timeout: '5s' } },
    ]);
  });

  it('thiếu tham số bắt buộc → TS-E020', () => {
    const macros = new Map([['m', def(['a', 'b'], [{ log: '${a}-${b}' }])]]);
    const r = expand([{ run: { macro: 'm', args: { a: 'x' } } }], macros);
    expect(codes(r.diagnostics)).toContain('TS-E020');
    expect(r.diagnostics[0]?.message).toContain("'b'");
  });

  it('tham số thừa → TS-E020; placeholder còn sót → TS-E020', () => {
    const macros = new Map([['m', def(['a'], [{ log: 'ok' }])]]);
    const extra = expand([{ run: { macro: 'm', args: { a: 'x', z: 1 } } }], macros);
    expect(codes(extra.diagnostics)).toContain('TS-E020');
    const macros2 = new Map([['m', def(['a'], [{ log: 'dùng ${b} chưa khai báo' }])]]);
    const leftover = expand([{ run: { macro: 'm', args: { a: 'x' } } }], macros2);
    expect(codes(leftover.diagnostics)).toContain('TS-E020');
    expect(leftover.diagnostics[0]?.message).toContain('${b}');
  });

  it('macro không tồn tại → TS-E006; gợi ý tên gần đúng', () => {
    const macros = new Map([['pressStart', def(['eq'], [])]]);
    const r = expand([{ run: { macro: 'pressStrt', args: { eq: 'M1' } } }], macros);
    expect(codes(r.diagnostics)).toContain('TS-E006');
    expect(r.diagnostics[0]?.message).toContain("macro 'pressStrt' không tồn tại");
    expect(r.diagnostics[0]?.message).toContain('pressStart');
  });

  it('bước run sai dạng → TS-E006', () => {
    const r = expand([{ run: 123 }], new Map());
    expect(codes(r.diagnostics)).toContain('TS-E006');
  });

  it("dạng chuỗi 'macro arg1 arg2': gán vị trí theo params", () => {
    const macros = new Map([
      ['two', def(['a', 'b'], [{ log: '${a}/${b}' }])],
    ]);
    const r = expand([{ run: 'two hello world' }], macros);
    expect(r.diagnostics).toEqual([]);
    expect(r.steps).toEqual([{ log: 'hello/world' }]);
    const tooMany = expand([{ run: 'two a b c' }], macros);
    expect(codes(tooMany.diagnostics)).toContain('TS-E020');
  });

  it('tên trần ưu tiên macro của file hơn std', () => {
    const file = new Map([['pressStart', def(['eq'], [{ log: 'file-press ${eq}' }])]]);
    const std = new Map([['pressStart', def(['eq'], [{ log: 'std-press ${eq}' }])]]);
    const bare = expand([{ run: { macro: 'pressStart', args: { eq: 'M1' } } }], file, std);
    expect(bare.steps).toEqual([{ log: 'file-press M1' }]);
    const prefixed = expand(
      [{ run: { macro: 'std.pressStart', args: { eq: 'M1' } } }],
      file,
      std,
    );
    expect(prefixed.steps).toEqual([{ log: 'std-press M1' }]);
  });
});

describe('đệ quy và độ sâu', () => {
  it('macro tự gọi mình → TS-E021', () => {
    const macros = new Map([
      ['a', def(['x'], [{ run: { macro: 'a', args: { x: '${x}' } } }])],
    ]);
    const r = expand([{ run: { macro: 'a', args: { x: '1' } } }], macros);
    expect(codes(r.diagnostics)).toContain('TS-E021');
  });

  it('đệ quy gián tiếp A → B → A → TS-E021', () => {
    const macros = new Map([
      ['a', def([], [{ run: { macro: 'b', args: {} } }])],
      ['b', def([], [{ run: { macro: 'a', args: {} } }])],
    ]);
    const r = expand([{ run: { macro: 'a', args: {} } }], macros);
    expect(codes(r.diagnostics)).toContain('TS-E021');
    expect(r.diagnostics[0]?.message).toContain('a → b → a');
  });

  it('chuỗi 9 macro lồng nhau vượt sâu 8 → TS-E021', () => {
    const macros = new Map<string, MacroDef>();
    for (let i = 1; i <= 9; i += 1) {
      macros.set(
        `m${String(i)}`,
        i === 9
          ? def([], [{ log: 'đáy' }])
          : def([], [{ run: { macro: `m${String(i + 1)}`, args: {} } }]),
      );
    }
    const r = expand([{ run: { macro: 'm1', args: {} } }], macros);
    expect(codes(r.diagnostics)).toContain('TS-E021');
    expect(r.steps).toEqual([]);
  });

  it('chuỗi 8 macro lồng nhau vừa đủ sâu 8 → expand được', () => {
    const macros = new Map<string, MacroDef>();
    for (let i = 1; i <= 8; i += 1) {
      macros.set(
        `m${String(i)}`,
        i === 8
          ? def([], [{ log: 'đáy' }])
          : def([], [{ run: { macro: `m${String(i + 1)}`, args: {} } }]),
      );
    }
    const r = expand([{ run: { macro: 'm1', args: {} } }], macros);
    expect(r.diagnostics).toEqual([]);
    expect(r.steps).toEqual([{ log: 'đáy' }]);
  });
});

describe('tham số danh sách (fan-out)', () => {
  it('một tham số danh sách nhân bản bước theo từng phần tử', () => {
    const macros = new Map([
      [
        'greetAll',
        def(['names'], [{ log: 'chào ${names}' }]),
      ],
    ]);
    const r = expand(
      [{ run: { macro: 'greetAll', args: { names: ['A', 'B', 'C'] } } }],
      macros,
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.steps).toEqual([{ log: 'chào A' }, { log: 'chào B' }, { log: 'chào C' }]);
  });

  it('cùng tham số danh sách dùng 2 lần trong một bước vẫn nhân bản đúng', () => {
    const macros = new Map([
      ['twice', def(['names'], [{ log: '${names} rồi ${names}' }])],
    ]);
    const r = expand(
      [{ run: { macro: 'twice', args: { names: ['A', 'B'] } } }],
      macros,
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.steps).toEqual([{ log: 'A rồi A' }, { log: 'B rồi B' }]);
  });

  it('2 tham số danh sách khác nhau trong một bước → TS-E020', () => {
    const macros = new Map([
      ['pair', def(['xs', 'ys'], [{ log: '${xs}/${ys}' }])],
    ]);
    const r = expand(
      [{ run: { macro: 'pair', args: { xs: ['A'], ys: ['B'] } } }],
      macros,
    );
    expect(codes(r.diagnostics)).toContain('TS-E020');
  });

  it('danh sách rỗng → không sinh bước', () => {
    const macros = new Map([['greetAll', def(['names'], [{ log: 'chào ${names}' }])]]);
    const r = expand(
      [{ run: { macro: 'greetAll', args: { names: [] } } }],
      macros,
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.steps).toEqual([]);
  });
});

describe('thư viện std thật', () => {
  it('std/macros.yaml có đủ 6 macro chuẩn', () => {
    const std = readStdMacros();
    expect([...std.keys()].sort()).toEqual([
      'pressStart',
      'pressStop',
      'resetFault',
      'startAll',
      'startEquipment',
      'stopEquipment',
    ]);
  });

  it('std.pressStart → pulse START_<EQ> 200 ms', () => {
    const std = readStdMacros();
    const r = expand(
      [{ run: { macro: 'std.pressStart', args: { eq: 'M1' } } }],
      new Map(),
      std,
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.steps).toEqual([{ pulse: { tag: 'START_M1', ms: 200 } }]);
  });

  it('std.startEquipment → pulse + wait $EQ.runFb (dùng timeout mặc định 10s)', () => {
    const std = readStdMacros();
    const r = expand(
      [{ run: { macro: 'std.startEquipment', args: { eq: 'CR01' } } }],
      new Map(),
      std,
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.steps).toEqual([
      { pulse: { tag: 'START_CR01', ms: 200 } },
      { wait: { until: '$CR01.runFb == true', timeout: '10s' } },
    ]);
  });

  it('std.startAll fan-out theo order: 2 thiết bị → 4 bước', () => {
    const std = readStdMacros();
    const r = expand(
      [
        {
          run: { macro: 'std.startAll', args: { order: ['FN01', 'OP01'] } },
        },
      ],
      new Map(),
      std,
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.steps).toEqual([
      { pulse: { tag: 'START_FN01', ms: 200 } },
      { wait: { until: '$FN01.runFb == true', timeout: '10s' } },
      { pulse: { tag: 'START_OP01', ms: 200 } },
      { wait: { until: '$OP01.runFb == true', timeout: '10s' } },
    ]);
  });

  it('qua loader: file dùng std.startAll nạp được, timeout đổi về ms', () => {
    const r = loadTestFile(
      `suite: s
tests:
  - id: T1
    steps:
      - run: { macro: std.startAll, args: { order: [FN01, OP01] } }
`,
      's.test.yaml',
    );
    expect(r.diagnostics).toEqual([]);
    const steps = r.program?.tests[0]?.steps;
    expect(steps).toHaveLength(4);
    expect(steps?.[1]).toEqual({
      wait: { until: '$FN01.runFb == true', timeout: 10000 },
    });
  });

  it('qua loader: macro đệ quy trong file → TS-E021; macro lạ → TS-E006', () => {
    const rec = loadTestFile(
      `suite: s
macros:
  loop:
    params: []
    steps:
      - run: { macro: loop, args: {} }
tests:
  - id: T1
    steps:
      - run: { macro: loop, args: {} }
`,
      's.test.yaml',
      { stdMacrosText: STD_TEXT },
    );
    expect(codes(rec.diagnostics)).toContain('TS-E021');
    const unknown = loadTestFile(
      `suite: s
tests:
  - id: T1
    steps:
      - run: { macro: std.pressStrt, args: { eq: M1 } }
`,
      's.test.yaml',
      { stdMacrosText: STD_TEXT },
    );
    expect(codes(unknown.diagnostics)).toContain('TS-E006');
    expect(unknown.diagnostics[0]?.message).toContain('std.pressStart');
  });
});
